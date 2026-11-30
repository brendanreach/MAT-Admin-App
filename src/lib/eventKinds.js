import { CalendarDays, Dumbbell, GraduationCap, Tent, Trophy } from 'lucide-react'

// What kind of sign-up event a row in the tournaments table is. Tournaments
// are competitions with results and medals; the others are sign-up events
// (seminars, trainings, camps) that use the same registration flow.
export const EVENT_KINDS = [
  {
    value: 'tournament',
    label: 'Tournament',
    plural: 'Tournaments',
    icon: Trophy,
    competition: true,
  },
  { value: 'seminar', label: 'Seminar', plural: 'Seminars', icon: GraduationCap },
  { value: 'training', label: 'Training', plural: 'Trainings', icon: Dumbbell },
  { value: 'camp', label: 'Camp', plural: 'Camps', icon: Tent },
  { value: 'other', label: 'Event', plural: 'Other events', icon: CalendarDays },
]

// Rows saved before the event type existed are tournaments.
export function getEventKind(tournament) {
  return (
    EVENT_KINDS.find((kind) => kind.value === (tournament?.event_kind || 'tournament')) ||
    EVENT_KINDS[0]
  )
}

export function isCompetition(tournament) {
  return Boolean(getEventKind(tournament).competition)
}

// Filter buttons: "All" plus each kind that appears in the list.
export function kindFilterOptions(tournaments) {
  const present = new Set((tournaments || []).map((item) => getEventKind(item).value))
  return EVENT_KINDS.filter((kind) => present.has(kind.value))
}
