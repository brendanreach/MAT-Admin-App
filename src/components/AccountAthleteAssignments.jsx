import { Link2, Search, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { accountNeedsLink, groupAssignmentRows, normalizeRoles } from '../lib/accountLinks.js'
import AthletePicker from './AthletePicker.jsx'
import './AccountAthleteAssignments.css'

export default function AccountAthleteAssignments({ members = [], onChanged, embedded = false }) {
  const [accounts, setAccounts] = useState([])
  const [links, setLinks] = useState([])
  const [accountId, setAccountId] = useState('')
  const [memberId, setMemberId] = useState('')
  const [relationshipType, setRelationshipType] = useState('self')
  const [search, setSearch] = useState('')
  const [listFilter, setListFilter] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const formRef = useRef(null)

  const loadAssignments = useCallback(async () => {
    setLoading(true)
    setMessage('')
    const { data, error } = await supabase.rpc('admin_get_account_member_assignments')
    if (error) {
      setMessage(error.message)
      setLoading(false)
      return
    }
    const grouped = groupAssignmentRows(data || [])
    setAccounts(grouped.accounts)
    setLinks(grouped.links)
    setLoading(false)
  }, [])

  useEffect(() => {
    loadAssignments()
  }, [loadAssignments])

  async function assignAccount(event) {
    event.preventDefault()
    if (!accountId) return setMessage('Choose an account to link.')
    if (!memberId) return setMessage('Choose an athlete to link.')
    setSaving(true)
    setMessage('')
    const { error } = await supabase.rpc('admin_assign_account_to_member', {
      requested_account_id: accountId,
      requested_member_id: memberId,
      requested_relationship_type: relationshipType,
    })
    setSaving(false)
    if (error) return setMessage(error.message)
    setMemberId('')
    setMessage(
      'Account linked successfully. The user should sign out and back in to refresh access.',
    )
    await loadAssignments()
    await onChanged?.()
  }

  async function removeLink(linkId) {
    if (!window.confirm('Remove this account-to-athlete link?')) return
    setSaving(true)
    const { error } = await supabase.rpc('admin_remove_account_member_assignment', {
      requested_link_id: linkId,
    })
    setSaving(false)
    if (error) return setMessage(error.message)
    await loadAssignments()
    await onChanged?.()
  }

  function startLinking(account) {
    setAccountId(account.id)
    setMemberId('')
    setMessage('')
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const memberMap = useMemo(() => new Map(members.map((member) => [member.id, member])), [members])

  // Athletes already linked to the chosen account can't be linked twice.
  const linkedMemberIds = useMemo(
    () => links.filter((link) => link.account_id === accountId).map((link) => link.member_id),
    [links, accountId],
  )

  const needsLinkIds = useMemo(
    () =>
      new Set(
        accounts.filter((account) => accountNeedsLink(account, links)).map((account) => account.id),
      ),
    [accounts, links],
  )

  // Until the admin picks a filter, open on the accounts that need attention.
  const activeFilter = listFilter ?? (needsLinkIds.size > 0 ? 'needs-link' : 'all')

  const visibleAccounts = useMemo(() => {
    const query = search.trim().toLowerCase()
    return accounts.filter((account) => {
      if (activeFilter === 'needs-link' && !needsLinkIds.has(account.id)) return false
      if (!query) return true
      return `${account.display_name || ''} ${account.email || ''}`.toLowerCase().includes(query)
    })
  }, [accounts, search, activeFilter, needsLinkIds])

  return (
    <section
      className={`mat-account-assignment-panel${embedded ? ' mat-account-assignment-embedded' : ''}`}
    >
      {!embedded && (
        <header className="mat-account-assignment-header">
          <div className="mat-account-assignment-icon">
            <Link2 size={22} />
          </div>
          <div>
            <span>Account administration</span>
            <h2>Link Accounts to Athletes</h2>
            <p>
              Keep the account UUID unchanged. Create a link between the login account and the
              athlete record instead.
            </p>
          </div>
        </header>
      )}

      {message && <div className="mat-account-assignment-message">{message}</div>}

      <form ref={formRef} className="mat-account-assignment-form" onSubmit={assignAccount}>
        <label>
          Account
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
            <option value="">Select an account...</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.display_name || account.email} ({account.email})
              </option>
            ))}
          </select>
        </label>
        <div className="mat-account-assignment-field">
          Athlete profile
          <AthletePicker
            members={members}
            value={memberId}
            onChange={setMemberId}
            disabledIds={linkedMemberIds}
          />
        </div>
        <label>
          Relationship
          <select
            value={relationshipType}
            onChange={(event) => setRelationshipType(event.target.value)}
          >
            <option value="self">Self / athlete account</option>
            <option value="parent">Parent or guardian</option>
          </select>
        </label>
        <button type="submit" className="mat-primary-button" disabled={saving}>
          <ShieldCheck size={18} />
          {saving ? 'Linking...' : 'Link Account'}
        </button>
      </form>

      <div className="mat-account-assignment-tools">
        <div className="mat-segmented" role="group" aria-label="Show accounts">
          <button
            type="button"
            aria-pressed={activeFilter === 'needs-link'}
            onClick={() => setListFilter('needs-link')}
          >
            Needs a link <span>{needsLinkIds.size}</span>
          </button>
          <button
            type="button"
            aria-pressed={activeFilter === 'all'}
            onClick={() => setListFilter('all')}
          >
            All accounts <span>{accounts.length}</span>
          </button>
        </div>

        <div className="mat-account-assignment-search">
          <Search size={18} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search accounts..."
          />
        </div>
      </div>

      {loading ? (
        <div className="mat-account-assignment-empty">Loading account links...</div>
      ) : visibleAccounts.length === 0 ? (
        <div className="mat-account-assignment-empty">
          {accounts.length === 0
            ? 'No accounts found.'
            : activeFilter === 'needs-link' && !search
              ? 'Every account is linked. Nothing to do here.'
              : 'No accounts match your search.'}
        </div>
      ) : (
        <div className="mat-account-assignment-list">
          {visibleAccounts.map((account) => {
            const accountLinks = links.filter((link) => link.account_id === account.id)
            return (
              <article key={account.id} className="mat-account-assignment-card">
                <div className="mat-account-assignment-account">
                  <div className="mat-account-assignment-avatar">
                    <UserRound size={19} />
                  </div>
                  <div>
                    <strong>{account.display_name || account.email}</strong>
                    <span>{account.email}</span>
                    <small>{normalizeRoles(account.roles).join(' + ') || 'Pending approval'}</small>
                  </div>
                </div>
                <div className="mat-account-assignment-links">
                  {accountLinks.length === 0 ? (
                    <div className="mat-account-assignment-unlinked-row">
                      <span className="mat-account-assignment-unlinked">
                        No athlete profile linked
                      </span>
                      <button
                        type="button"
                        className="mat-secondary-button"
                        onClick={() => startLinking(account)}
                      >
                        <Link2 size={15} />
                        Link athlete
                      </button>
                    </div>
                  ) : (
                    accountLinks.map((link) => {
                      const member = memberMap.get(link.member_id)
                      return (
                        <div key={link.link_id}>
                          <span>
                            <strong>
                              {member
                                ? `${member.first_name} ${member.last_name}`
                                : link.member_name || 'Athlete'}
                            </strong>
                            <small>{link.relationship_type}</small>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeLink(link.link_id)}
                            disabled={saving}
                            aria-label="Remove link"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      )
                    })
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
