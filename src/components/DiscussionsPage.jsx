import {
  Archive,
  Bell,
  BellOff,
  CalendarDays,
  ChevronRight,
  Dumbbell,
  Hash,
  Heart,
  ImagePlus,
  List,
  Lock,
  Megaphone,
  MessageCircle,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { useLiveRefresh } from '../lib/liveRefresh.js'
import {
  DISCUSSIONS_SETUP_HINT,
  attachTopicImages,
  avatarColor,
  clockTime,
  compressDiscussionImage,
  dayLabel,
  initials,
  removeDiscussionImage,
  shortTime,
  uploadDiscussionImage,
} from '../lib/discussions.js'
import './MessagesPage.css'
import './DiscussionsPage.css'

const EMPTY_TOPIC = { title: '', body: '', category_id: '', is_pinned: false }

// Messages from the same person within this gap share one header.
const GROUP_GAP_MS = 5 * 60 * 1000

function formatTimestamp(value) {
  if (!value) return ''
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function topicIcon(topic, categoryName = '', size = 20) {
  if (topic.is_general) return <Users size={size} />
  if (topic.tournament_id) return <Trophy size={size} />
  if (topic.calendar_event_id) {
    return /training/i.test(categoryName) ? <Dumbbell size={size} /> : <CalendarDays size={size} />
  }
  if (topic.is_pinned) return <Pin size={size} />
  return <Hash size={size} />
}

function Avatar({ name, seed, size = 36 }) {
  return (
    <span
      className="mat-chat-avatar"
      style={{ width: size, height: size, background: avatarColor(seed || name) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  )
}

function TopicThumb({ topic, categoryName }) {
  return (
    <span className={`mat-discuss-thumb${topic.is_general ? ' is-general' : ''}`}>
      {topic.image_url && !topic.is_general ? (
        <img src={topic.image_url} alt="" loading="lazy" />
      ) : (
        topicIcon(topic, categoryName)
      )}
    </span>
  )
}

export default function DiscussionsPage({
  accountId,
  roles = [],
  unreadTopicIds,
  onReadStateChanged,
}) {
  const isAdmin = roles.map((role) => String(role).toLowerCase()).includes('admin')
  const [categories, setCategories] = useState([])
  const [topics, setTopics] = useState([])
  const [thread, setThread] = useState({ topicId: '', comments: [] })
  const [profiles, setProfiles] = useState({})
  const [selectedTopicId, setSelectedTopicId] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [editingCommentId, setEditingCommentId] = useState('')
  const [topicForm, setTopicForm] = useState(EMPTY_TOPIC)
  const [topicImage, setTopicImage] = useState(null)
  const [showTopicForm, setShowTopicForm] = useState(false)
  const [following, setFollowing] = useState({ topicId: '', value: false })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [message, setMessage] = useState('')
  const threadRef = useRef(null)
  const composerRef = useRef(null)
  const formImageInputRef = useRef(null)
  const heroImageInputRef = useRef(null)

  const categoryName = useCallback(
    (categoryId) => categories.find((item) => item.id === categoryId)?.name || 'General',
    [categories],
  )

  const loadBoard = useCallback(async () => {
    const [categoriesResult, topicsResult, profilesResult] = await Promise.all([
      supabase
        .from('discussion_categories')
        .select('*')
        .eq('is_active', true)
        .order('display_order'),
      supabase
        .from('discussion_topics')
        .select('*, discussion_comments(count)')
        .eq('is_archived', false)
        .order('is_pinned', { ascending: false })
        .order('last_activity_at', { ascending: false }),
      supabase.rpc('get_discussion_profiles'),
    ])
    const error = categoriesResult.error || topicsResult.error || profilesResult.error
    if (error) setMessage(error.message)
    setCategories(categoriesResult.data || [])
    setTopics(await attachTopicImages(topicsResult.data || []))
    setProfiles(
      Object.fromEntries(
        (profilesResult.data || []).map((profile) => [profile.account_id, profile.display_name]),
      ),
    )
    setLoading(false)
  }, [])

  useLiveRefresh(loadBoard, {
    enabled: Boolean(accountId),
    channelName: `discussion-board-${accountId}`,
    tables: ['discussion_topics'],
  })

  const generalTopic = topics.find((topic) => topic.is_general)
  const activeTopicId = selectedTopicId || generalTopic?.id || topics[0]?.id || ''
  const activeTopic = topics.find((topic) => topic.id === activeTopicId)
  const topicsById = useMemo(
    () => Object.fromEntries(topics.map((topic) => [topic.id, topic])),
    [topics],
  )

  const loadThread = useCallback(async () => {
    if (!activeTopicId) return
    const { data, error } = await supabase
      .from('discussion_comments')
      .select('*, discussion_reactions(id, reaction, account_id)')
      .eq('topic_id', activeTopicId)
      .is('deleted_at', null)
      .order('created_at')
    if (error) return setMessage(error.message)
    setThread({ topicId: activeTopicId, comments: data || [] })
    await supabase.from('discussion_reads').upsert({
      topic_id: activeTopicId,
      account_id: accountId,
      last_read_at: new Date().toISOString(),
    })
    onReadStateChanged?.()
  }, [activeTopicId, accountId, onReadStateChanged])

  useLiveRefresh(loadThread, {
    enabled: Boolean(accountId && activeTopicId),
    channelName: `discussion-thread-${activeTopicId}`,
    tables: ['discussion_comments', 'discussion_reactions'],
  })

  useEffect(() => {
    if (!activeTopicId || activeTopic?.is_general) return undefined
    let active = true
    supabase
      .from('discussion_follows')
      .select('topic_id')
      .eq('topic_id', activeTopicId)
      .eq('account_id', accountId)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setFollowing({ topicId: activeTopicId, value: Boolean(data) })
      })
    return () => {
      active = false
    }
  }, [activeTopicId, activeTopic?.is_general, accountId])

  const comments = thread.topicId === activeTopicId ? thread.comments : []
  const isFollowing = following.topicId === activeTopicId && following.value

  // The General chat opens at the newest message; other discussions open at
  // the top so their image and opening post are seen first. New messages
  // that arrive afterwards scroll into view in both.
  const scrolledRef = useRef({ topicId: '', count: 0 })
  useEffect(() => {
    const element = threadRef.current
    if (!element || !thread.topicId) return
    const last = scrolledRef.current
    if (thread.topicId !== last.topicId) {
      element.scrollTop = topicsById[thread.topicId]?.is_general ? element.scrollHeight : 0
    } else if (thread.comments.length > last.count) {
      element.scrollTop = element.scrollHeight
    }
    scrolledRef.current = { topicId: thread.topicId, count: thread.comments.length }
  }, [thread, topicsById])

  const visibleTopics = useMemo(() => {
    const query = search.trim().toLowerCase()
    return topics.filter((topic) => {
      if (topic.is_general) return false
      const categoryMatch = categoryFilter === 'all' || topic.category_id === categoryFilter
      const searchMatch = !query || `${topic.title} ${topic.body}`.toLowerCase().includes(query)
      return categoryMatch && searchMatch
    })
  }, [topics, categoryFilter, search])

  function selectTopic(topicId) {
    setSelectedTopicId(topicId)
    setListOpen(false)
    setDraft('')
    setEditingCommentId('')
    setMessage('')
  }

  // ---------- Topic form ----------

  useEffect(() => {
    if (!topicImage) return undefined
    return () => URL.revokeObjectURL(topicImage.previewUrl)
  }, [topicImage])

  async function chooseFormImage(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImageBusy(true)
    try {
      const { blob } = await compressDiscussionImage(file)
      setTopicImage({ blob, previewUrl: URL.createObjectURL(blob) })
    } catch (error) {
      setMessage(error.message)
    }
    setImageBusy(false)
  }

  function closeTopicForm() {
    setShowTopicForm(false)
    setTopicForm(EMPTY_TOPIC)
    setTopicImage(null)
  }

  async function saveTopic(event) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    let imagePath = null
    if (topicImage) {
      try {
        imagePath = await uploadDiscussionImage(topicImage.blob)
      } catch (error) {
        setSaving(false)
        return setMessage(error.message)
      }
    }
    const payload = {
      ...topicForm,
      title: topicForm.title.trim(),
      body: topicForm.body.trim(),
      created_by: accountId,
      // Only sent when used, so topics still save before the database update.
      ...(imagePath ? { image_path: imagePath } : {}),
    }
    const { data, error } = await supabase
      .from('discussion_topics')
      .insert([payload])
      .select()
      .single()
    setSaving(false)
    if (error) {
      await removeDiscussionImage(imagePath)
      return setMessage(/image_path/.test(error.message) ? DISCUSSIONS_SETUP_HINT : error.message)
    }
    closeTopicForm()
    await loadBoard()
    if (data?.id) selectTopic(data.id)
  }

  // ---------- Admin topic actions ----------

  async function updateTopic(changes) {
    const { error } = await supabase
      .from('discussion_topics')
      .update(changes)
      .eq('id', activeTopicId)
    if (error) {
      setMessage(/image_path/.test(error.message) ? DISCUSSIONS_SETUP_HINT : error.message)
      return false
    }
    await loadBoard()
    return true
  }

  async function changeTopicImage(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !activeTopic) return
    setImageBusy(true)
    setMessage('')
    try {
      const { blob } = await compressDiscussionImage(file)
      const path = await uploadDiscussionImage(blob)
      const oldPath = activeTopic.image_path
      if (await updateTopic({ image_path: path })) await removeDiscussionImage(oldPath)
      else await removeDiscussionImage(path)
    } catch (error) {
      setMessage(error.message)
    }
    setImageBusy(false)
  }

  async function removeTopicImage() {
    if (!activeTopic?.image_path) return
    if (!window.confirm('Remove this discussion image?')) return
    const oldPath = activeTopic.image_path
    if (await updateTopic({ image_path: null })) await removeDiscussionImage(oldPath)
  }

  async function archiveTopic() {
    if (!window.confirm('Archive this discussion? It will be hidden from everyone.')) return
    if (await updateTopic({ is_archived: true })) setSelectedTopicId('')
  }

  // ---------- Messages ----------

  async function sendMessage(event) {
    event?.preventDefault()
    const body = draft.trim()
    if (!body || !activeTopicId) return
    setSaving(true)
    const request = editingCommentId
      ? supabase
          .from('discussion_comments')
          .update({ body, is_edited: true, updated_at: new Date().toISOString() })
          .eq('id', editingCommentId)
      : supabase
          .from('discussion_comments')
          .insert([{ topic_id: activeTopicId, created_by: accountId, body }])
    const { error } = await request
    setSaving(false)
    if (error) {
      return setMessage(
        activeTopic?.is_general && /row-level security/i.test(error.message)
          ? `Your message could not be posted. ${DISCUSSIONS_SETUP_HINT}`
          : error.message,
      )
    }
    setDraft('')
    setEditingCommentId('')
    await Promise.all([loadThread(), loadBoard()])
    composerRef.current?.focus()
  }

  function handleComposerKey(event) {
    const touch = window.matchMedia?.('(pointer: coarse)').matches
    if (event.key === 'Enter' && !event.shiftKey && !touch) {
      event.preventDefault()
      sendMessage()
    }
    if (event.key === 'Escape' && editingCommentId) {
      setEditingCommentId('')
      setDraft('')
    }
  }

  async function deleteComment(commentId) {
    if (!window.confirm('Remove this message?')) return
    const { error } = await supabase
      .from('discussion_comments')
      .update({ deleted_at: new Date().toISOString(), deleted_by: accountId })
      .eq('id', commentId)
    if (error) return setMessage(error.message)
    await loadThread()
  }

  async function toggleReaction(comment) {
    const existing = (comment.discussion_reactions || []).find(
      (reaction) => reaction.account_id === accountId && reaction.reaction === 'like',
    )
    const { error } = existing
      ? await supabase.from('discussion_reactions').delete().eq('id', existing.id)
      : await supabase
          .from('discussion_reactions')
          .insert([{ comment_id: comment.id, account_id: accountId, reaction: 'like' }])
    if (error) return setMessage(error.message)
    await loadThread()
  }

  async function toggleFollow() {
    const { error } = isFollowing
      ? await supabase
          .from('discussion_follows')
          .delete()
          .eq('topic_id', activeTopicId)
          .eq('account_id', accountId)
      : await supabase
          .from('discussion_follows')
          .insert([{ topic_id: activeTopicId, account_id: accountId }])
    if (error) return setMessage(error.message)
    setFollowing({ topicId: activeTopicId, value: !isFollowing })
  }

  // ---------- Rendering ----------

  const nameOf = (id) => profiles[id] || 'Team member'

  function renderSidebarItem(topic) {
    const count = topic.discussion_comments?.[0]?.count || 0
    const isNew = unreadTopicIds?.has(topic.id)
    const active = topic.id === activeTopicId
    return (
      <button
        type="button"
        key={topic.id}
        className={`mat-discuss-item${active ? ' active' : ''}${isNew ? ' is-new' : ''}${
          topic.is_general ? ' is-general' : ''
        }`}
        aria-current={active ? 'true' : undefined}
        onClick={() => selectTopic(topic.id)}
      >
        <TopicThumb topic={topic} categoryName={categoryName(topic.category_id)} />
        <span className="mat-discuss-item-copy">
          <span className="mat-discuss-item-title">
            <strong>{topic.is_general ? 'General Chat' : topic.title}</strong>
            <time>{shortTime(topic.last_activity_at)}</time>
          </span>
          <span className="mat-discuss-item-meta">
            {topic.is_general ? (
              'Everyone on the team'
            ) : (
              <>
                {topic.is_locked && <Lock size={12} />}
                {categoryName(topic.category_id)} · {count} {count === 1 ? 'message' : 'messages'}
              </>
            )}
          </span>
        </span>
        {isNew && <span className="mat-discuss-dot" aria-label="New messages" />}
      </button>
    )
  }

  function renderComment(comment, index) {
    const previous = comments[index - 1]
    const created = new Date(comment.created_at)
    const newDay =
      !previous || new Date(previous.created_at).toDateString() !== created.toDateString()
    const separator = newDay ? (
      <div className="mat-chat-day" role="separator">
        <span>{dayLabel(comment.created_at)}</span>
      </div>
    ) : null

    if (comment.is_announcement) {
      const linked = topicsById[comment.linked_topic_id]
      const linkedIcon = linked ? (
        topicIcon(linked, categoryName(linked.category_id), 26)
      ) : (
        <Megaphone size={26} />
      )
      return (
        <Fragment key={comment.id}>
          {separator}
          <article className="mat-chat-announcement">
            <div className="mat-chat-announcement-media">
              {linked?.image_url ? <img src={linked.image_url} alt="" /> : linkedIcon}
            </div>
            <div className="mat-chat-announcement-copy">
              <span>
                <Megaphone size={13} /> Announcement · {clockTime(comment.created_at)}
              </span>
              <strong>{comment.body}</strong>
              {linked && (
                <button type="button" onClick={() => selectTopic(linked.id)}>
                  Open discussion <ChevronRight size={15} />
                </button>
              )}
            </div>
          </article>
        </Fragment>
      )
    }

    const grouped =
      !newDay &&
      previous &&
      !previous.is_announcement &&
      previous.created_by === comment.created_by &&
      created - new Date(previous.created_at) < GROUP_GAP_MS
    const own = comment.created_by === accountId
    const likes = (comment.discussion_reactions || []).filter((r) => r.reaction === 'like')
    const liked = likes.some((reaction) => reaction.account_id === accountId)
    const name = nameOf(comment.created_by)

    return (
      <Fragment key={comment.id}>
        {separator}
        <div
          className={`mat-chat-row${own ? ' own' : ''}${grouped ? ' grouped' : ''}${
            editingCommentId === comment.id ? ' editing' : ''
          }`}
        >
          {!own &&
            (grouped ? (
              <span className="mat-chat-avatar-spacer" />
            ) : (
              <Avatar name={name} seed={comment.created_by} />
            ))}
          <div className="mat-chat-message">
            {!grouped && (
              <div className="mat-chat-meta">
                {!own && <strong>{name}</strong>}
                <time dateTime={comment.created_at} title={formatTimestamp(comment.created_at)}>
                  {clockTime(comment.created_at)}
                </time>
              </div>
            )}
            <div className="mat-chat-bubble">
              {comment.body}
              {comment.is_edited && <em> (edited)</em>}
            </div>
            <div className="mat-chat-actions">
              <button
                type="button"
                className={`mat-chat-like${liked ? ' active' : ''}${likes.length ? ' has-likes' : ''}`}
                onClick={() => toggleReaction(comment)}
                aria-label={liked ? 'Unlike' : 'Like'}
              >
                <Heart size={13} fill={liked ? 'currentColor' : 'none'} />
                {likes.length > 0 && likes.length}
              </button>
              {own && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommentId(comment.id)
                    setDraft(comment.body)
                    composerRef.current?.focus()
                  }}
                >
                  <Pencil size={13} /> Edit
                </button>
              )}
              {(own || isAdmin) && (
                <button type="button" onClick={() => deleteComment(comment.id)}>
                  <Trash2 size={13} /> Remove
                </button>
              )}
            </div>
          </div>
        </div>
      </Fragment>
    )
  }

  function renderTopicHeader() {
    if (!activeTopic) return null
    if (activeTopic.is_general) {
      return (
        <header className="mat-chat-general-header">
          <span className="mat-discuss-thumb is-general">
            <Users size={22} />
          </span>
          <div>
            <h2>General Chat</h2>
            <p>Team-wide chat. New tournaments and events are announced here.</p>
          </div>
        </header>
      )
    }

    return (
      <article className="mat-topic-banner">
        {activeTopic.image_url && (
          <div
            className="mat-topic-banner-media"
            style={{ '--banner-image': `url("${activeTopic.image_url}")` }}
          >
            <img src={activeTopic.image_url} alt="" />
          </div>
        )}
        <div className="mat-topic-banner-body">
          <div className="mat-topic-banner-top">
            <div>
              <span className="mat-topic-banner-category">
                {categoryName(activeTopic.category_id)}
                {activeTopic.is_pinned && (
                  <>
                    {' '}
                    · <Pin size={12} /> Pinned
                  </>
                )}
                {activeTopic.is_locked && (
                  <>
                    {' '}
                    · <Lock size={12} /> Locked
                  </>
                )}
              </span>
              <h2>{activeTopic.title}</h2>
            </div>
            <button type="button" className="mat-follow-button" onClick={toggleFollow}>
              {isFollowing ? <BellOff size={16} /> : <Bell size={16} />}
              {isFollowing ? 'Unfollow' : 'Follow'}
            </button>
          </div>
          {activeTopic.body && <p>{activeTopic.body}</p>}
          <small>
            Posted by {nameOf(activeTopic.created_by)} · {formatTimestamp(activeTopic.created_at)}
          </small>
          {isAdmin && (
            <div className="mat-topic-admin-actions">
              <input
                ref={heroImageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={changeTopicImage}
              />
              <button
                type="button"
                onClick={() => heroImageInputRef.current?.click()}
                disabled={imageBusy}
              >
                <ImagePlus size={15} />
                {imageBusy ? 'Uploading...' : activeTopic.image_url ? 'Change image' : 'Add image'}
              </button>
              {activeTopic.image_path && (
                <button type="button" onClick={removeTopicImage}>
                  <X size={15} /> Remove image
                </button>
              )}
              <button
                type="button"
                onClick={() => updateTopic({ is_pinned: !activeTopic.is_pinned })}
              >
                <Pin size={15} />
                {activeTopic.is_pinned ? 'Unpin' : 'Pin'}
              </button>
              <button
                type="button"
                onClick={() => updateTopic({ is_locked: !activeTopic.is_locked })}
              >
                <Lock size={15} />
                {activeTopic.is_locked ? 'Unlock' : 'Lock'}
              </button>
              <button type="button" onClick={archiveTopic}>
                <Archive size={15} /> Archive
              </button>
            </div>
          )}
        </div>
      </article>
    )
  }

  if (loading)
    return (
      <main className="mat-page mat-messages-page">
        <div className="mat-messages-empty">Loading messages...</div>
      </main>
    )

  const showList = listOpen || !activeTopic

  return (
    <main className="mat-page mat-messages-page">
      <header className="mat-messages-header">
        <div>
          <div className="mat-eyebrow">Team Communication</div>
          <h1 className="mat-page-title">Messages</h1>
          <p className="mat-page-description">
            Chat with the team, plan for tournaments and keep up with what&apos;s new.
          </p>
        </div>
        {isAdmin && (
          <button
            className="mat-primary-button"
            type="button"
            onClick={() => setShowTopicForm(true)}
          >
            <Plus size={18} /> New Topic
          </button>
        )}
      </header>

      {message && (
        <div className="mat-error" role="alert">
          {message}
        </div>
      )}

      <div className={`mat-discuss-layout${showList ? ' list-open' : ''}`}>
        <aside className="mat-discuss-sidebar" aria-label="Discussions">
          {generalTopic ? (
            <div className="mat-discuss-general">{renderSidebarItem(generalTopic)}</div>
          ) : (
            isAdmin && (
              <div className="mat-discuss-setup">
                <Users size={18} />
                <span>
                  To turn on the General chat, run supabase/discussions-general-chat.sql in the
                  Supabase SQL editor.
                </span>
              </div>
            )
          )}

          <div className="mat-discuss-tools">
            <div className="mat-messages-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search discussions"
                aria-label="Search discussions"
              />
            </div>
            <div className="mat-discuss-chips">
              <button
                type="button"
                className={categoryFilter === 'all' ? 'active' : ''}
                onClick={() => setCategoryFilter('all')}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  type="button"
                  key={category.id}
                  className={categoryFilter === category.id ? 'active' : ''}
                  onClick={() => setCategoryFilter(category.id)}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </div>

          <div className="mat-discuss-list-label">Discussions</div>
          <nav className="mat-discuss-list">
            {visibleTopics.length === 0 ? (
              <div className="mat-discuss-list-empty">
                <MessageCircle size={26} />
                <span>No discussions found.</span>
              </div>
            ) : (
              visibleTopics.map(renderSidebarItem)
            )}
          </nav>
        </aside>

        <section className="mat-discuss-pane" aria-label={activeTopic?.title || 'Discussion'}>
          {activeTopic ? (
            <>
              <button
                type="button"
                className="mat-discuss-switcher"
                onClick={() => setListOpen(true)}
              >
                <List size={18} />
                <span>
                  <small>Discussions</small>
                  <strong>{activeTopic.is_general ? 'General Chat' : activeTopic.title}</strong>
                </span>
                {unreadTopicIds?.size > (unreadTopicIds?.has(activeTopicId) ? 1 : 0) && (
                  <span className="mat-discuss-dot" aria-label="Other discussions have news" />
                )}
                <ChevronRight size={18} />
              </button>

              <div className="mat-chat-scroll" ref={threadRef}>
                {renderTopicHeader()}
                <div className="mat-chat-thread">
                  {comments.length === 0 ? (
                    <div className="mat-chat-empty">
                      <MessageCircle size={30} />
                      <strong>No messages yet</strong>
                      <span>Start the conversation below.</span>
                    </div>
                  ) : (
                    comments.map(renderComment)
                  )}
                </div>
              </div>

              {activeTopic.is_locked ? (
                <div className="mat-topic-locked">
                  <Lock size={18} /> This discussion is locked.
                </div>
              ) : (
                <form className="mat-chat-composer" onSubmit={sendMessage}>
                  {editingCommentId && (
                    <div className="mat-chat-editing">
                      <Pencil size={14} /> Editing your message
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCommentId('')
                          setDraft('')
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <div className="mat-chat-composer-row">
                    <textarea
                      ref={composerRef}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={handleComposerKey}
                      placeholder={
                        activeTopic.is_general
                          ? 'Message the whole team...'
                          : `Reply to ${activeTopic.title}...`
                      }
                      rows={1}
                      aria-label="Message"
                    />
                    <button
                      type="submit"
                      className="mat-chat-send"
                      disabled={saving || !draft.trim()}
                      aria-label={editingCommentId ? 'Save edit' : 'Send message'}
                    >
                      <Send size={18} />
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="mat-messages-empty">
              <MessageCircle size={34} />
              <strong>No discussions yet</strong>
            </div>
          )}
        </section>
      </div>

      {showTopicForm && (
        <div className="mat-modal-backdrop">
          <form className="mat-message-modal" onSubmit={saveTopic}>
            <header>
              <div>
                <div className="mat-eyebrow">Admin Topic</div>
                <h2>Create Discussion</h2>
              </div>
              <button type="button" onClick={closeTopicForm} aria-label="Close">
                <X size={22} />
              </button>
            </header>
            <div className="mat-message-modal-body">
              <div className="mat-topic-image-field">
                <span>Image (optional)</span>
                {topicImage ? (
                  <div className="mat-topic-image-preview">
                    <img src={topicImage.previewUrl} alt="Discussion image preview" />
                    <button type="button" onClick={() => setTopicImage(null)}>
                      <X size={15} /> Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mat-topic-image-drop"
                    onClick={() => formImageInputRef.current?.click()}
                    disabled={imageBusy}
                  >
                    <ImagePlus size={24} />
                    <strong>{imageBusy ? 'Preparing image...' : 'Add a cover image'}</strong>
                    <small>JPG, PNG or WebP. Large photos are shrunk automatically.</small>
                  </button>
                )}
                <input
                  ref={formImageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={chooseFormImage}
                />
              </div>
              <label>
                Category
                <select
                  value={topicForm.category_id}
                  onChange={(event) =>
                    setTopicForm({ ...topicForm, category_id: event.target.value })
                  }
                  required
                >
                  <option value="">Select a category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Topic title
                <input
                  value={topicForm.title}
                  onChange={(event) => setTopicForm({ ...topicForm, title: event.target.value })}
                  required
                />
              </label>
              <label>
                Opening message
                <textarea
                  rows="6"
                  value={topicForm.body}
                  onChange={(event) => setTopicForm({ ...topicForm, body: event.target.value })}
                  required
                />
              </label>
              <label className="mat-message-checkbox">
                <input
                  type="checkbox"
                  checked={topicForm.is_pinned}
                  onChange={(event) =>
                    setTopicForm({ ...topicForm, is_pinned: event.target.checked })
                  }
                />{' '}
                Pin this topic
              </label>
            </div>
            <footer>
              <button type="button" className="mat-secondary-button" onClick={closeTopicForm}>
                Cancel
              </button>
              <button type="submit" className="mat-primary-button" disabled={saving || imageBusy}>
                {saving ? 'Creating...' : 'Create Topic'}
              </button>
            </footer>
          </form>
        </div>
      )}
    </main>
  )
}
