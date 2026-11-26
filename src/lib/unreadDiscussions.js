import { useCallback, useState } from 'react'
import { supabase } from './supabase.js'
import { useLiveRefresh } from './liveRefresh.js'

// Only recent activity counts as "new", so a brand-new account isn't greeted
// with every old topic marked unread.
const LOOKBACK_DAYS = 14

const EMPTY = new Set()

// Discussion topics with posts or comments from someone else since this
// account last opened them.
export function useUnreadDiscussions(accountId) {
  const [state, setState] = useState({ accountId: null, ids: EMPTY })

  const refresh = useCallback(async () => {
    if (!accountId) return

    const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString()

    const [topicsResult, commentsResult, readsResult] = await Promise.all([
      supabase
        .from('discussion_topics')
        .select('id, created_at')
        .eq('is_archived', false)
        .neq('created_by', accountId)
        .gte('created_at', since),
      supabase
        .from('discussion_comments')
        .select('topic_id, created_at, discussion_topics!inner(is_archived)')
        .eq('discussion_topics.is_archived', false)
        .neq('created_by', accountId)
        .is('deleted_at', null)
        .gte('created_at', since),
      supabase
        .from('discussion_reads')
        .select('topic_id, last_read_at')
        .eq('account_id', accountId),
    ])

    const error = topicsResult.error || commentsResult.error || readsResult.error
    if (error) {
      console.error('Could not check for new discussion posts:', error.message)
      return
    }

    // Newest activity by someone else, per topic.
    const latestActivity = new Map()
    const noteActivity = (topicId, createdAt) => {
      if (!latestActivity.has(topicId) || createdAt > latestActivity.get(topicId)) {
        latestActivity.set(topicId, createdAt)
      }
    }
    ;(topicsResult.data || []).forEach((topic) => noteActivity(topic.id, topic.created_at))
    ;(commentsResult.data || []).forEach((comment) =>
      noteActivity(comment.topic_id, comment.created_at),
    )

    const lastRead = new Map(
      (readsResult.data || []).map((read) => [read.topic_id, read.last_read_at]),
    )

    const unread = new Set()
    latestActivity.forEach((activityAt, topicId) => {
      const readAt = lastRead.get(topicId)
      if (!readAt || new Date(activityAt) > new Date(readAt)) unread.add(topicId)
    })

    setState({ accountId, ids: unread })
  }, [accountId])

  useLiveRefresh(refresh, {
    enabled: Boolean(accountId),
    channelName: `discussion-unread-${accountId}`,
    tables: ['discussion_topics', 'discussion_comments'],
  })

  // "loaded" turns true after the first successful check for this account.
  const loaded = Boolean(accountId) && state.accountId === accountId
  const ids = loaded ? state.ids : EMPTY
  return { count: ids.size, unreadTopicIds: ids, loaded, refresh }
}
