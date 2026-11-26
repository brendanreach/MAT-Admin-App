import { CalendarDays, Check, CheckCircle2, Clock3, RefreshCw, X, XCircle } from 'lucide-react'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { supabase } from '../lib/supabase.js'

import './AdminPrivateLessonRequests.css'

const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  denied: 'Denied',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const FILTERS = ['pending', 'approved', 'denied', 'completed', 'cancelled', 'all']

function formatDate(dateString) {
  if (!dateString) {
    return '—'
  }

  return new Date(`${dateString}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatTime(timeString) {
  if (!timeString) {
    return 'Flexible time'
  }

  const [hourValue, minuteValue] = timeString.split(':')

  const date = new Date()

  date.setHours(Number(hourValue), Number(minuteValue), 0, 0)

  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function AdminPrivateLessonRequests({ onChanged, refreshKey }) {
  const [requests, setRequests] = useState([])

  const [coaches, setCoaches] = useState([])

  const [members, setMembers] = useState([])

  const [loading, setLoading] = useState(true)

  const [message, setMessage] = useState('')

  const [selectedStatus, setSelectedStatus] = useState('pending')

  const [updatingId, setUpdatingId] = useState(null)

  const [notes, setNotes] = useState({})

  // `quiet` reloads in the background without the loading message.
  const loadData = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) {
      setLoading(true)
      setMessage('')
    }

    const [requestsResult, coachesResult, membersResult] = await Promise.all([
      supabase.from('private_lesson_requests').select('*').order('requested_date', {
        ascending: true,
      }),

      supabase.from('coaches').select('id, display_name').order('display_name', {
        ascending: true,
      }),

      supabase.from('members').select('id, first_name, last_name').order('last_name', {
        ascending: true,
      }),
    ])

    const error = requestsResult.error || coachesResult.error || membersResult.error

    if (error) {
      setMessage(error.message)
      setLoading(false)
      return
    }

    setRequests(requestsResult.data || [])

    setCoaches(coachesResult.data || [])

    setMembers(membersResult.data || [])

    // Keep any note the user is still typing; fill in the rest from the database.
    setNotes((current) => {
      const next = {}
      for (const request of requestsResult.data || []) {
        next[request.id] = current[request.id] ?? request.coach_note ?? ''
      }
      return next
    })

    setLoading(false)
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // A new request arrived elsewhere (the pending count changed): refresh quietly.
  const lastRefreshKey = useRef(refreshKey)
  useEffect(() => {
    if (lastRefreshKey.current === refreshKey) return
    lastRefreshKey.current = refreshKey
    loadData({ quiet: true })
  }, [refreshKey, loadData])

  async function updateStatus(request, nextStatus) {
    setUpdatingId(request.id)

    setMessage('')

    const { error } = await supabase.rpc('update_private_lesson_request_status', {
      requested_request_id: request.id,

      requested_status: nextStatus,

      requested_coach_note: notes[request.id] || null,
    })

    if (error) {
      setMessage(error.message)

      setUpdatingId(null)
      return
    }

    await loadData({ quiet: true })

    await onChanged?.()

    setUpdatingId(null)
  }

  const enrichedRequests = useMemo(() => {
    const coachMap = new Map(coaches.map((coach) => [coach.id, coach]))
    const memberMap = new Map(members.map((member) => [member.id, member]))

    return requests.map((request) => {
      const coach = coachMap.get(request.coach_id)

      const member = memberMap.get(request.member_id)

      return {
        ...request,
        coachName: coach?.display_name || 'Unknown coach',

        athleteName: member ? `${member.first_name} ${member.last_name}` : 'Unknown athlete',
      }
    })
  }, [requests, coaches, members])

  const statusCounts = useMemo(() => {
    const counts = { all: requests.length }
    for (const request of requests) {
      counts[request.status] = (counts[request.status] || 0) + 1
    }
    return counts
  }, [requests])

  const filteredRequests = useMemo(() => {
    if (selectedStatus === 'all') {
      return enrichedRequests
    }

    return enrichedRequests.filter((request) => request.status === selectedStatus)
  }, [enrichedRequests, selectedStatus])

  return (
    <section className="mat-lesson-requests">
      <header className="mat-lesson-requests-header">
        <div>
          <span className="mat-lesson-requests-eyebrow">Private Lessons</span>

          <h2>Lesson Requests</h2>

          <p>Review athlete lesson requests and update their status.</p>
        </div>

        <button
          type="button"
          className="mat-lesson-refresh"
          onClick={() => loadData()}
          disabled={loading}
          aria-label="Refresh lesson requests"
        >
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </header>

      {message && <div className="mat-error">{message}</div>}

      <div className="mat-lesson-filters" role="group" aria-label="Filter by status">
        {FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={selectedStatus === value}
            onClick={() => setSelectedStatus(value)}
          >
            {value === 'all' ? 'All' : STATUS_LABELS[value]}
            <span>{statusCounts[value] || 0}</span>
          </button>
        ))}
      </div>

      {loading && <div className="mat-lesson-empty">Loading lesson requests...</div>}

      {!loading && filteredRequests.length === 0 && (
        <div className="mat-lesson-empty">
          {selectedStatus === 'pending'
            ? 'No pending requests. You’re all caught up.'
            : 'No lesson requests in this category.'}
        </div>
      )}

      {!loading && filteredRequests.length > 0 && (
        <div className="mat-lesson-list">
          {filteredRequests.map((request) => {
            const isUpdating = updatingId === request.id

            return (
              <article key={request.id} className={`mat-lesson-card status-${request.status}`}>
                <div className="mat-lesson-card-top">
                  <div className="mat-lesson-who">
                    <strong>{request.athleteName}</strong>
                    <span>with {request.coachName}</span>
                  </div>

                  <span className={`mat-lesson-status status-${request.status}`}>
                    {STATUS_LABELS[request.status] || 'Pending'}
                  </span>
                </div>

                <div className="mat-lesson-when">
                  <span>
                    <CalendarDays size={16} aria-hidden="true" />
                    {formatDate(request.requested_date)}
                  </span>

                  <span>
                    <Clock3 size={16} aria-hidden="true" />
                    {formatTime(request.requested_time)}
                  </span>
                </div>

                {request.lesson_focus && (
                  <p className="mat-lesson-focus">
                    <strong>Focus:</strong> {request.lesson_focus}
                  </p>
                )}

                {request.athlete_note && (
                  <div className="mat-lesson-note">
                    <strong>Athlete note</strong>
                    <p>{request.athlete_note}</p>
                  </div>
                )}

                {request.status !== 'cancelled' && (
                  <label className="mat-lesson-coach-note">
                    <span>Coach / admin note</span>

                    <textarea
                      rows="2"
                      value={notes[request.id] || ''}
                      onChange={(event) =>
                        setNotes((current) => ({
                          ...current,

                          [request.id]: event.target.value,
                        }))
                      }
                      placeholder="Optional note for the athlete..."
                    />
                  </label>
                )}

                {request.status === 'pending' && (
                  <div className="mat-lesson-actions">
                    <button
                      type="button"
                      className="mat-lesson-approve"
                      disabled={isUpdating}
                      onClick={() => updateStatus(request, 'approved')}
                    >
                      <Check size={17} />
                      Approve
                    </button>

                    <button
                      type="button"
                      className="mat-lesson-deny"
                      disabled={isUpdating}
                      onClick={() => updateStatus(request, 'denied')}
                    >
                      <X size={17} />
                      Deny
                    </button>
                  </div>
                )}

                {request.status === 'approved' && (
                  <div className="mat-lesson-actions">
                    <button
                      type="button"
                      className="mat-lesson-approve"
                      disabled={isUpdating}
                      onClick={() => updateStatus(request, 'completed')}
                    >
                      <CheckCircle2 size={17} />
                      Mark completed
                    </button>

                    <button
                      type="button"
                      className="mat-lesson-deny"
                      disabled={isUpdating}
                      onClick={() => updateStatus(request, 'denied')}
                    >
                      <XCircle size={17} />
                      Deny
                    </button>
                  </div>
                )}

                {isUpdating && <div className="mat-lesson-updating">Updating...</div>}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

export default AdminPrivateLessonRequests
