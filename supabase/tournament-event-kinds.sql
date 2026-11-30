-- ============================================================
-- MAT Admin App
-- Tournament event types
--
-- Purpose:
-- Rows in the tournaments table can now be different kinds of
-- sign-up event, not just tournaments:
--   tournament - a competition (results, medals, Trophy Case)
--   seminar    - a seminar or clinic
--   training   - a special training session
--   camp       - a camp
--   other      - any other sign-up event
-- All kinds keep the same registration flow. Only tournaments
-- count towards athletes' competition history and results.
--
-- Also updates the automatic discussion for new rows so it says
-- "New seminar added", files trainings/seminars/camps under the
-- Training category, and so on.
--
-- Run once in the Supabase SQL editor, after
-- discussions-general-chat.sql. The whole script runs in one
-- transaction, so if any step fails nothing is changed. It is
-- safe to run again. Existing rows stay tournaments.
-- ============================================================

begin;


-- ============================================================
-- 1. EVENT TYPE COLUMN
-- ============================================================

alter table public.tournaments
    add column if not exists event_kind text not null default 'tournament';

alter table public.tournaments
    drop constraint if exists tournaments_event_kind_check;

alter table public.tournaments
    add constraint tournaments_event_kind_check
    check (event_kind in ('tournament', 'seminar', 'training', 'camp', 'other'));


-- ============================================================
-- 2. AUTOMATIC DISCUSSION WORDING
-- Same function as in discussions-general-chat.sql (kept in
-- step), aware of the event type.
-- ============================================================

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

commit;


-- ============================================================
-- END OF TOURNAMENT EVENT TYPES SCRIPT
-- ============================================================
