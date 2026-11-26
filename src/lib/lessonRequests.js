import { useCallback, useState } from 'react'
import { supabase } from './supabase.js'
import { useLiveRefresh } from './liveRefresh.js'

// Pending private lesson requests for admins and coaches. Row-level security
// decides which requests each person can see, so a coach only counts their own.
export function usePendingLessonRequestCount(enabled) {
  const [count, setCount] = useState(null)

  const refresh = useCallback(async () => {
    if (!enabled) return
    const { count: pending, error } = await supabase
      .from('private_lesson_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
    if (error) {
      console.error('Could not check lesson requests:', error.message)
      return
    }
    setCount(pending || 0)
  }, [enabled])

  useLiveRefresh(refresh, {
    enabled,
    channelName: 'lesson-requests-pending',
    tables: ['private_lesson_requests'],
  })

  // "loaded" turns true after the first successful check.
  const loaded = enabled && count !== null
  return { count: loaded ? count : 0, loaded, refresh }
}
