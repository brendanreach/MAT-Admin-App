import { Bell, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './ActivityToasts.css'

const TOAST_DURATION_MS = 7000

// Shows a short pop-up when one of the watched counts goes up while the app is
// open, e.g. a new direct message or a new lesson request.
//
// sources: [{ key, count, loaded, tab, message: (newItems) => string }]
// The first loaded value of each source is the baseline, so signing in never
// pops up a notification for things that were already waiting.
export default function ActivityToasts({ sources, activeTab, onNavigate }) {
  const [toasts, setToasts] = useState([])
  const previousCounts = useRef(new Map())
  const nextId = useRef(1)

  useEffect(() => {
    const newToasts = []

    sources.forEach((source) => {
      if (!source.loaded) {
        previousCounts.current.delete(source.key)
        return
      }

      const previous = previousCounts.current.get(source.key)
      previousCounts.current.set(source.key, source.count)

      if (previous === undefined || source.count <= previous) return
      // Already looking at that page, so the page itself shows what's new.
      if (source.tab === activeTab) return

      newToasts.push({
        id: nextId.current++,
        key: source.key,
        tab: source.tab,
        text: source.message(source.count - previous),
      })
    })

    if (newToasts.length > 0) {
      setToasts((current) => [
        ...current.filter((toast) => !newToasts.some((item) => item.key === toast.key)),
        ...newToasts,
      ])
    }
  }, [sources, activeTab])

  // Clear toasts for a page once the user opens it.
  useEffect(() => {
    setToasts((current) => {
      const remaining = current.filter((toast) => toast.tab !== activeTab)
      return remaining.length === current.length ? current : remaining
    })
  }, [activeTab])

  useEffect(() => {
    if (toasts.length === 0) return undefined
    const oldest = toasts[0]
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== oldest.id))
    }, TOAST_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [toasts])

  const dismiss = (id) => setToasts((current) => current.filter((toast) => toast.id !== id))

  if (toasts.length === 0) return null

  return (
    <div className="mat-activity-toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="mat-activity-toast">
          <Bell size={18} className="mat-activity-toast-icon" aria-hidden="true" />

          <span className="mat-activity-toast-text">{toast.text}</span>

          <button
            type="button"
            className="mat-activity-toast-view"
            onClick={() => {
              dismiss(toast.id)
              onNavigate(toast.tab)
            }}
          >
            View
          </button>

          <button
            type="button"
            className="mat-activity-toast-close"
            aria-label="Dismiss notification"
            onClick={() => dismiss(toast.id)}
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
