import { createElement } from 'react'
import { getEventKind } from '../lib/eventKinds.js'

// Small coloured label ("Seminar", "Camp", ...) shown on cards and list rows.
export default function EventKindBadge({ tournament, className = '' }) {
  const kind = getEventKind(tournament)
  return (
    <span className={`mat-event-kind mat-event-kind-${kind.value} ${className}`.trim()}>
      {createElement(kind.icon, { size: 13, 'aria-hidden': true })}
      {kind.label}
    </span>
  )
}
