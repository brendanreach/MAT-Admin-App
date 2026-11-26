import { useEffect } from 'react'
import { supabase } from './supabase.js'

// Safety net in case a live update is missed (e.g. the phone was asleep).
const REFRESH_INTERVAL_MS = 60 * 1000

// Runs `refresh` now, whenever one of `tables` changes, when the app regains
// focus, and on a slow background timer while the app is visible.
export function useLiveRefresh(refresh, { enabled, channelName, tables }) {
  const tableKey = tables.join(',')

  useEffect(() => {
    if (!enabled) return undefined

    refresh()

    let channel = supabase.channel(channelName)
    tableKey.split(',').forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, refresh)
    })
    channel.subscribe()

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const interval = window.setInterval(refreshWhenVisible, REFRESH_INTERVAL_MS)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refresh)

    return () => {
      supabase.removeChannel(channel)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refresh)
    }
  }, [enabled, channelName, tableKey, refresh])
}
