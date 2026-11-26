import './RosterPage.css'
import { lazy, Suspense, useCallback, useMemo, useState } from 'react'

import { ChevronRight, Link2, Pencil, Plus, Search, UserPlus } from 'lucide-react'

import AthleteForm from './AthleteForm.jsx'
import AthleteProfileModal from './AthleteProfileModal.jsx'

import { getCompetitionAge } from '../lib/age.js'
import { useUnlinkedAccountCount } from '../lib/accountLinks.js'

// Only downloaded when an admin opens it.
const AccountLinksModal = lazy(() => import('./AccountLinksModal.jsx'))

const BELT_CLASSES = {
  yellow: 'mat-belt-yellow',
  green: 'mat-belt-green',
  blue: 'mat-belt-blue',
  red: 'mat-belt-red',
  black: 'mat-belt-black',
}

const DISCIPLINES = [
  { key: 'poomsae', label: 'Poomsae', className: 'mat-poomsae' },
  { key: 'sparring', label: 'Sparring', className: 'mat-sparring' },
  { key: 'breaking', label: 'Breaking', className: 'mat-breaking' },
]

const STATUS_FILTERS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'all', label: 'All' },
]

function getBeltClass(beltRank) {
  return BELT_CLASSES[beltRank?.toLowerCase()] || 'mat-belt-white'
}

function BeltPill({ member }) {
  return (
    <span className={`mat-pill mat-belt ${getBeltClass(member.belt_rank)}`}>
      {member.belt_rank || 'White'}
    </span>
  )
}

function Disciplines({ member }) {
  const selected = DISCIPLINES.filter((discipline) => member[discipline.key])

  if (selected.length === 0) {
    return <span className="mat-roster-none">None</span>
  }

  return (
    <span className="mat-discipline-list">
      {selected.map((discipline) => (
        <span key={discipline.key} className={`mat-pill ${discipline.className}`}>
          {discipline.label}
        </span>
      ))}
    </span>
  )
}

function RosterPage({
  members,
  tournaments,
  allTournamentEntries,
  tournamentResults,
  onMembersChanged,
  onAccountLinksChanged,
  canEdit = true,
  canManageAccounts = false,
}) {
  const [searchTerm, setSearchTerm] = useState('')

  const [statusFilter, setStatusFilter] = useState('active')

  const [showForm, setShowForm] = useState(false)

  const [editingMember, setEditingMember] = useState(null)

  const [profileMember, setProfileMember] = useState(null)

  const [showAccountLinks, setShowAccountLinks] = useState(false)

  const { count: unlinkedAccountCount, refresh: refreshUnlinkedAccounts } =
    useUnlinkedAccountCount(canManageAccounts)

  const statusCounts = useMemo(() => {
    const active = members.filter((member) => member.is_active).length
    return { active, inactive: members.length - active, all: members.length }
  }, [members])

  const blackBeltCount = useMemo(
    () =>
      members.filter((member) => member.is_active && member.belt_rank?.toLowerCase() === 'black')
        .length,
    [members],
  )

  const filteredMembers = useMemo(() => {
    const search = searchTerm.trim().toLowerCase()

    return members.filter((member) => {
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && member.is_active) ||
        (statusFilter === 'inactive' && !member.is_active)

      if (!matchesStatus) return false
      if (!search) return true

      const haystack = [
        `${member.first_name} ${member.last_name}`,
        member.belt_rank || 'white',
        ...DISCIPLINES.filter((discipline) => member[discipline.key]).map((d) => d.key),
      ]
        .join(' ')
        .toLowerCase()

      return haystack.includes(search)
    })
  }, [members, searchTerm, statusFilter])

  const showStatusColumn = statusFilter === 'all'

  function openAdd() {
    setEditingMember(null)
    setShowForm(true)
  }

  function openEdit(member) {
    setEditingMember(member)
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingMember(null)
  }

  const closeAccountLinks = useCallback(() => {
    setShowAccountLinks(false)
    refreshUnlinkedAccounts()
  }, [refreshUnlinkedAccounts])

  async function handleAccountLinksChanged() {
    await Promise.all([refreshUnlinkedAccounts(), onAccountLinksChanged?.()])
  }

  return (
    <div className="mat-page mat-roster-page">
      <header className="mat-roster-header">
        <div>
          <div className="mat-eyebrow">Michigan Academy of Taekwondo</div>

          <h1 className="mat-page-title">Team Roster</h1>

          <p className="mat-roster-summary">
            <strong>{statusCounts.active}</strong> active
            <span aria-hidden="true">·</span>
            <strong>{statusCounts.inactive}</strong> inactive
            <span aria-hidden="true">·</span>
            <strong>{blackBeltCount}</strong> black {blackBeltCount === 1 ? 'belt' : 'belts'}
          </p>
        </div>

        {(canEdit || canManageAccounts) && (
          <div className="mat-roster-header-actions">
            {canManageAccounts && unlinkedAccountCount === 0 && (
              <button
                type="button"
                className="mat-roster-quiet-button"
                onClick={() => setShowAccountLinks(true)}
              >
                <Link2 size={16} />
                Account links
              </button>
            )}

            {canEdit && (
              <button type="button" className="mat-primary-button" onClick={openAdd}>
                <Plus size={19} />
                Add Athlete
              </button>
            )}
          </div>
        )}
      </header>

      {canManageAccounts && unlinkedAccountCount > 0 && (
        <div className="mat-roster-notice" role="status">
          <UserPlus size={20} />

          <p>
            <strong>
              {unlinkedAccountCount} new {unlinkedAccountCount === 1 ? 'account' : 'accounts'}
            </strong>{' '}
            {unlinkedAccountCount === 1 ? "isn't" : "aren't"} linked to an athlete yet.
          </p>

          <button
            type="button"
            className="mat-secondary-button"
            onClick={() => setShowAccountLinks(true)}
          >
            Link now
          </button>
        </div>
      )}

      <section className="mat-panel">
        <div className="mat-roster-toolbar">
          <label className="mat-roster-search">
            <Search size={18} aria-hidden="true" />

            <input
              type="search"
              placeholder="Search name, belt, or discipline"
              aria-label="Search athletes"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </label>

          <div className="mat-segmented" role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={statusFilter === filter.value}
                onClick={() => setStatusFilter(filter.value)}
              >
                {filter.label} <span>{statusCounts[filter.value]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Desktop and tablet */}
        <div className="mat-roster-desktop">
          <table className="mat-roster-table">
            <thead>
              <tr>
                <th>Athlete</th>
                <th>Age</th>
                <th>Belt</th>
                <th>Disciplines</th>
                {showStatusColumn && <th>Status</th>}
                <th aria-label="Actions" />
              </tr>
            </thead>

            <tbody>
              {filteredMembers.map((member) => (
                <tr
                  key={member.id}
                  className={showStatusColumn && !member.is_active ? 'inactive' : ''}
                  onClick={() => setProfileMember(member)}
                >
                  <td>
                    <button
                      type="button"
                      className="mat-roster-name"
                      onClick={(event) => {
                        event.stopPropagation()
                        setProfileMember(member)
                      }}
                    >
                      {member.first_name} {member.last_name}
                    </button>
                  </td>

                  <td>{getCompetitionAge(member.birthdate)}</td>

                  <td>
                    <BeltPill member={member} />
                  </td>

                  <td>
                    <Disciplines member={member} />
                  </td>

                  {showStatusColumn && (
                    <td>
                      <span
                        className={`mat-pill ${
                          member.is_active ? 'mat-active-pill' : 'mat-inactive-pill'
                        }`}
                      >
                        {member.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  )}

                  <td className="mat-roster-row-actions">
                    {canEdit ? (
                      <button
                        type="button"
                        className="mat-roster-icon-button"
                        aria-label={`Edit ${member.first_name} ${member.last_name}`}
                        title="Edit athlete"
                        onClick={(event) => {
                          event.stopPropagation()
                          openEdit(member)
                        }}
                      >
                        <Pencil size={16} />
                      </button>
                    ) : (
                      <ChevronRight size={18} className="mat-roster-chevron" aria-hidden="true" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phones: one compact row per athlete; tap to open the profile. */}
        <ul className="mat-roster-mobile">
          {filteredMembers.map((member) => (
            <li key={member.id} className={showStatusColumn && !member.is_active ? 'inactive' : ''}>
              <button
                type="button"
                className="mat-roster-mobile-main"
                onClick={() => setProfileMember(member)}
              >
                <span className="mat-roster-mobile-top">
                  <span className="mat-roster-mobile-name">
                    {member.first_name} {member.last_name}
                  </span>
                  <BeltPill member={member} />
                </span>

                <span className="mat-roster-mobile-bottom">
                  <span className="mat-roster-mobile-age">
                    Age {getCompetitionAge(member.birthdate)}
                  </span>
                  {showStatusColumn && !member.is_active && (
                    <span className="mat-pill mat-inactive-pill">Inactive</span>
                  )}
                  <Disciplines member={member} />
                </span>
              </button>

              {canEdit ? (
                <button
                  type="button"
                  className="mat-roster-icon-button"
                  aria-label={`Edit ${member.first_name} ${member.last_name}`}
                  onClick={() => openEdit(member)}
                >
                  <Pencil size={17} />
                </button>
              ) : (
                <ChevronRight size={18} className="mat-roster-chevron" aria-hidden="true" />
              )}
            </li>
          ))}
        </ul>

        {filteredMembers.length === 0 && (
          <div className="mat-roster-empty">
            {searchTerm ? 'No athletes match your search.' : 'No athletes in this list.'}
          </div>
        )}
      </section>

      {showForm && (
        <AthleteForm editingMember={editingMember} onClose={closeForm} onSaved={onMembersChanged} />
      )}

      {profileMember && (
        <AthleteProfileModal
          member={profileMember}
          tournaments={tournaments || []}
          allTournamentEntries={allTournamentEntries || []}
          tournamentResults={tournamentResults || []}
          onMembersChanged={onMembersChanged}
          onClose={() => setProfileMember(null)}
        />
      )}

      {showAccountLinks && (
        <Suspense fallback={null}>
          <AccountLinksModal
            members={members}
            onChanged={handleAccountLinksChanged}
            onClose={closeAccountLinks}
          />
        </Suspense>
      )}
    </div>
  )
}

export default RosterPage
