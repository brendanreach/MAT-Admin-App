-- ============================================================
-- MAT Admin App
-- Discussions: General chat, images and automatic posts
--
-- Purpose:
-- 1. Adds a "General" team chat that every approved account can
--    post in. It is a discussion topic flagged is_general.
-- 2. Lets discussions carry a custom image (new private
--    discussion-images storage bucket).
-- 3. When a tournament or calendar event (training, testing,
--    seminar, team event, other) is added, automatically:
--      - creates a discussion to go with it (tournaments reuse
--        their poster as the image), and
--      - posts an announcement in the General chat that links
--        to that discussion.
--    "Deadline" and "Closed" calendar entries are skipped.
--
-- Run once in the Supabase SQL editor, after home-carousel.sql
-- and coach-access.sql (it reuses has_approved_role(), is_admin()
-- and is_coach()). The whole script runs in one transaction, so
-- if any step fails nothing is changed. It is safe to run again.
--
-- Automatic posts never block saving a tournament or event: if
-- one cannot be created, a warning is logged and the save still
-- goes through.
-- ============================================================

begin;


-- ============================================================
-- 0. SANITY CHECK
-- Fails early if the helpers or the discussion tables are
-- missing.
-- ============================================================

do $$
begin
    perform public.is_admin();
    perform public.is_coach();
    perform public.has_approved_role();
    perform 1 from public.discussion_topics limit 1;
    perform 1 from public.discussion_comments limit 1;
    perform 1 from public.discussion_categories limit 1;
end
$$;


-- ============================================================
-- 1. NEW COLUMNS
--
-- discussion_topics
--   is_general        - the one team-wide General chat
--   image_path        - custom image in the discussion-images bucket
--   tournament_id     - set on discussions created for a tournament
--                       (the app shows the tournament poster)
--   calendar_event_id - set on discussions created for an event
--
-- discussion_comments
--   is_announcement   - automatic post in the General chat
--   linked_topic_id   - the discussion an announcement points to
-- ============================================================

alter table public.discussion_topics
    add column if not exists is_general boolean not null default false,
    add column if not exists image_path text;

alter table public.discussion_comments
    add column if not exists is_announcement boolean not null default false;

-- The link columns copy the id types of the tables they point
-- to (uuid, bigint, ...), whatever those are.
do $$
declare
    v_link record;
    v_type text;
begin
    for v_link in
        select *
        from (values
            ('discussion_topics', 'tournament_id', 'public.tournaments'),
            ('discussion_topics', 'calendar_event_id', 'public.calendar_events'),
            ('discussion_comments', 'linked_topic_id', 'public.discussion_topics')
        ) as l(target_table, column_name, source_table)
    loop
        select format_type(a.atttypid, a.atttypmod) into v_type
        from pg_attribute a
        where a.attrelid = v_link.source_table::regclass
          and a.attname = 'id';

        execute format(
            'alter table public.%I add column if not exists %I %s',
            v_link.target_table, v_link.column_name, v_type
        );
    end loop;
end
$$;

-- Only one General chat.
create unique index if not exists discussion_topics_one_general
    on public.discussion_topics (is_general)
    where is_general;

-- One automatic discussion per tournament / event.
create unique index if not exists discussion_topics_one_per_tournament
    on public.discussion_topics (tournament_id)
    where tournament_id is not null;

create unique index if not exists discussion_topics_one_per_calendar_event
    on public.discussion_topics (calendar_event_id)
    where calendar_event_id is not null;


-- ============================================================
-- 2. CATEGORIES
-- Adds General, Tournaments and Training if they don't exist
-- (matched by name, ignoring case).
-- ============================================================

insert into public.discussion_categories (name, display_order, is_active)
select v.name, v.display_order, true
from (values ('General', 0), ('Tournaments', 10), ('Training', 20)) as v(name, display_order)
where not exists (
    select 1
    from public.discussion_categories c
    where lower(trim(c.name)) = lower(v.name)
);


-- ============================================================
-- 3. GENERAL CHAT TOPIC
-- Created by the first admin account. Pinned and never locked.
-- ============================================================

do $$
declare
    v_admin uuid;
    v_category public.discussion_categories.id%type;
begin
    if exists (select 1 from public.discussion_topics where is_general) then
        return;
    end if;

    select p.id into v_admin
    from public.account_profiles p
    cross join lateral unnest(p.roles) as r(role)
    where lower(trim(r.role)) = 'admin'
    limit 1;

    if v_admin is null then
        raise exception 'No admin account found to own the General chat.';
    end if;

    select id into v_category
    from public.discussion_categories
    where lower(trim(name)) = 'general'
    limit 1;

    insert into public.discussion_topics
        (title, body, category_id, is_pinned, is_general, created_by)
    values (
        'General Chat',
        'The team-wide chat. Say hello, ask questions and keep up with new tournaments and events.',
        v_category,
        true,
        true,
        v_admin
    );
end
$$;


-- ============================================================
-- 4. GENERAL CHAT ACCESS
-- Any approved account can read and post in the General chat.
-- These policies only add access; existing discussion policies
-- are left unchanged.
-- ============================================================

drop policy if exists "discussion_comments_general_insert" on public.discussion_comments;

create policy "discussion_comments_general_insert"
    on public.discussion_comments
    for insert
    to authenticated
    with check (
        public.has_approved_role()
        and created_by = auth.uid()
        and is_announcement = false
        and exists (
            select 1
            from public.discussion_topics t
            where t.id = topic_id
              and t.is_general
              and not coalesce(t.is_locked, false)
        )
    );

-- Members can't fake an announcement in any discussion.
create or replace function public.mat_block_fake_announcements()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    -- Edits keep whatever the comment already was.
    if tg_op = 'UPDATE' then
        new.is_announcement := old.is_announcement;
        new.linked_topic_id := old.linked_topic_id;
        return new;
    end if;

    if new.is_announcement and current_setting('mat.allow_announcement', true) is distinct from 'on' then
        new.is_announcement := false;
        new.linked_topic_id := null;
    end if;
    return new;
end;
$$;

drop trigger if exists mat_block_fake_announcements on public.discussion_comments;

create trigger mat_block_fake_announcements
    before insert or update on public.discussion_comments
    for each row
    execute function public.mat_block_fake_announcements();


-- ============================================================
-- 5. KEEP "LAST ACTIVITY" CURRENT
-- New comments move their discussion to the top of the list.
-- ============================================================

create or replace function public.mat_touch_discussion_topic()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.discussion_topics
    set last_activity_at = greatest(coalesce(last_activity_at, new.created_at), new.created_at)
    where id = new.topic_id;
    return new;
end;
$$;

revoke all on function public.mat_touch_discussion_topic() from public, anon, authenticated;

drop trigger if exists mat_touch_discussion_topic on public.discussion_comments;

create trigger mat_touch_discussion_topic
    after insert on public.discussion_comments
    for each row
    execute function public.mat_touch_discussion_topic();


-- ============================================================
-- 6. DISCUSSION IMAGES BUCKET
-- 5 MB limit; the app compresses images before upload.
-- Approved accounts can view. Admins and coaches can upload,
-- replace or remove.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'discussion-images',
    'discussion-images',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "discussion_images_select" on storage.objects;
drop policy if exists "discussion_images_staff_insert" on storage.objects;
drop policy if exists "discussion_images_staff_update" on storage.objects;
drop policy if exists "discussion_images_staff_delete" on storage.objects;

create policy "discussion_images_select"
    on storage.objects
    for select
    to authenticated
    using (
        bucket_id = 'discussion-images'
        and public.has_approved_role()
    );

create policy "discussion_images_staff_insert"
    on storage.objects
    for insert
    to authenticated
    with check (
        bucket_id = 'discussion-images'
        and (public.is_admin() or public.is_coach())
    );

create policy "discussion_images_staff_update"
    on storage.objects
    for update
    to authenticated
    using (
        bucket_id = 'discussion-images'
        and (public.is_admin() or public.is_coach())
    )
    with check (
        bucket_id = 'discussion-images'
        and (public.is_admin() or public.is_coach())
    );

create policy "discussion_images_staff_delete"
    on storage.objects
    for delete
    to authenticated
    using (
        bucket_id = 'discussion-images'
        and (public.is_admin() or public.is_coach())
    );


-- ============================================================
-- 7. AUTOMATIC POSTS
-- ============================================================

-- Creates a discussion and a General chat announcement linking
-- to it. Returns the new discussion's id, or null if skipped.
create or replace function public.mat_post_auto_discussion(
    p_title text,
    p_body text,
    p_category_name text,
    p_announcement text,
    p_tournament_id public.tournaments.id%type,
    p_calendar_event_id public.calendar_events.id%type
)
returns public.discussion_topics.id%type
language plpgsql
security definer
set search_path = public
as $$
declare
    v_author uuid := auth.uid();
    v_category public.discussion_categories.id%type;
    v_topic public.discussion_topics.id%type;
    v_general public.discussion_topics.id%type;
begin
    -- Fall back to an admin when the row was added outside the app
    -- (for example from the SQL editor).
    if v_author is null then
        select p.id into v_author
        from public.account_profiles p
        cross join lateral unnest(p.roles) as r(role)
        where lower(trim(r.role)) = 'admin'
        limit 1;
    end if;

    if v_author is null then
        return null;
    end if;

    select id into v_category
    from public.discussion_categories
    where lower(trim(name)) = lower(p_category_name)
    limit 1;

    insert into public.discussion_topics
        (title, body, category_id, created_by, tournament_id, calendar_event_id)
    values
        (p_title, p_body, v_category, v_author, p_tournament_id, p_calendar_event_id)
    returning id into v_topic;

    select id into v_general
    from public.discussion_topics
    where is_general
    limit 1;

    if v_general is not null then
        perform set_config('mat.allow_announcement', 'on', true);

        insert into public.discussion_comments
            (topic_id, created_by, body, is_announcement, linked_topic_id)
        values
            (v_general, v_author, p_announcement, true, v_topic);

        perform set_config('mat.allow_announcement', 'off', true);
    end if;

    return v_topic;
end;
$$;

revoke all on function public.mat_post_auto_discussion(
    text, text, text, text, public.tournaments.id%type, public.calendar_events.id%type
)
    from public, anon, authenticated;


create or replace function public.mat_tournament_auto_discussion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_when text;
    v_lines text[] := array[]::text[];
    v_no_event public.calendar_events.id%type;
    -- Read through jsonb so this works before and after
    -- tournament-event-kinds.sql adds the event_kind column.
    v_kind text := coalesce(nullif(to_jsonb(new) ->> 'event_kind', ''), 'tournament');
    v_label text;
begin
    v_label := case v_kind
        when 'seminar' then 'seminar'
        when 'training' then 'training'
        when 'camp' then 'camp'
        when 'other' then 'event'
        else 'tournament'
    end;

    v_when := to_char(new.event_date, 'FMMonth FMDD, YYYY');
    if new.end_date is not null and new.end_date <> new.event_date then
        v_when := v_when || ' – ' || to_char(new.end_date, 'FMMonth FMDD, YYYY');
    end if;

    v_lines := v_lines || ('📅 ' || v_when);
    if nullif(trim(new.location), '') is not null then
        v_lines := v_lines || ('📍 ' || new.location);
    end if;
    if new.registration_deadline is not null then
        v_lines := v_lines || ('⏰ Register by ' || to_char(new.registration_deadline, 'FMMonth FMDD, YYYY'));
    end if;
    v_lines := v_lines || ''::text
        || 'Use this discussion for questions, carpools and plans. Sign up from the Tournaments & Events page.'::text;

    begin
        perform public.mat_post_auto_discussion(
            new.name,
            array_to_string(v_lines, E'\n'),
            case
                when v_kind = 'tournament' then 'Tournaments'
                when v_kind in ('seminar', 'training', 'camp') then 'Training'
                else 'General'
            end,
            'New ' || v_label || ' added: ' || new.name || ' (' || v_when || ')',
            new.id,
            v_no_event
        );
    exception when others then
        raise warning 'Could not create the discussion for tournament %: %', new.id, sqlerrm;
    end;

    return new;
end;
$$;

revoke all on function public.mat_tournament_auto_discussion() from public, anon, authenticated;

drop trigger if exists mat_tournament_auto_discussion on public.tournaments;

create trigger mat_tournament_auto_discussion
    after insert on public.tournaments
    for each row
    execute function public.mat_tournament_auto_discussion();


create or replace function public.mat_calendar_event_auto_discussion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_type text := coalesce(nullif(trim(new.event_type), ''), 'Event');
    v_when text;
    v_lines text[] := array[]::text[];
    v_no_tournament public.tournaments.id%type;
begin
    if lower(v_type) in ('deadline', 'closed') then
        return new;
    end if;

    v_when := to_char(new.event_date, 'FMDay, FMMonth FMDD, YYYY');
    if new.end_date is not null and new.end_date <> new.event_date then
        v_when := v_when || ' – ' || to_char(new.end_date, 'FMMonth FMDD, YYYY');
    end if;

    v_lines := v_lines || ('📅 ' || v_when);
    if not coalesce(new.all_day, false) and new.start_time is not null then
        v_lines := v_lines || ('🕒 '
            || to_char(('2000-01-01 ' || new.start_time::text)::timestamp, 'FMHH12:MI AM')
            || coalesce(' – '
                || to_char(('2000-01-01 ' || new.end_time::text)::timestamp, 'FMHH12:MI AM'), ''));
    end if;
    if new.recurrence_type = 'weekly' then
        v_lines := v_lines || ('🔁 Every ' || trim(to_char(new.event_date, 'Day'))
            || coalesce(' until ' || to_char(new.recurrence_end_date, 'FMMonth FMDD, YYYY'), ''));
    end if;
    if nullif(trim(new.location), '') is not null then
        v_lines := v_lines || ('📍 ' || new.location);
    end if;
    if nullif(trim(new.notes), '') is not null then
        v_lines := v_lines || ''::text || new.notes;
    end if;

    begin
        perform public.mat_post_auto_discussion(
            new.title,
            array_to_string(v_lines, E'\n'),
            case when lower(v_type) = 'training' then 'Training' else 'General' end,
            'New ' || lower(v_type) || ' on the calendar: ' || new.title || ' (' || v_when || ')',
            v_no_tournament,
            new.id
        );
    exception when others then
        raise warning 'Could not create the discussion for calendar event %: %', new.id, sqlerrm;
    end;

    return new;
end;
$$;

revoke all on function public.mat_calendar_event_auto_discussion() from public, anon, authenticated;

drop trigger if exists mat_calendar_event_auto_discussion on public.calendar_events;

create trigger mat_calendar_event_auto_discussion
    after insert on public.calendar_events
    for each row
    execute function public.mat_calendar_event_auto_discussion();

commit;


-- ============================================================
-- END OF DISCUSSIONS GENERAL CHAT SCRIPT
-- ============================================================
