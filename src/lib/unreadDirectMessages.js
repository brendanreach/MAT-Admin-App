import { useCallback, useState } from 'react'
import { supabase } from './supabase.js'
import { useLiveRefresh } from './liveRefresh.js'

// Total unread direct messages for the signed-in account, kept current with
// live updates, a refresh when the app regains focus, and a slow background check.
export function useUnreadDirectMessages(accountId) {
  const [state, setState] = useState({ accountId: null, count: 0 })

  const refresh = useCallback(async () => {
    if (!accountId) return
    const { data, error } = await supabase.rpc('get_my_direct_conversations')
    if (error) {
      console.error('Could not check for unread messages:', error.message)
      return
    }
    const count = (data || []).reduce((total, item) => total + (Number(item.unread_count) || 0), 0)
    setState({ accountId, count })
  }, [accountId])

  useLiveRefresh(refresh, {
    enabled: Boolean(accountId),
    channelName: `direct-message-unread-${accountId}`,
    tables: ['direct_messages'],
  })

  // "loaded" turns true after the first successful check for this account.
  const loaded = Boolean(accountId) && state.accountId === accountId
  return { count: loaded ? state.count : 0, loaded, refresh }
}
