import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'

const STAFF_ROLES = ['admin', 'coach']

export function normalizeRoles(roles) {
  return Array.isArray(roles)
    ? roles.map((role) => String(role).trim().toLowerCase()).filter(Boolean)
    : []
}

// The assignments RPC returns one row per account/athlete link (or one row with
// no link for an account that has none). Split it into accounts and links.
export function groupAssignmentRows(rows = []) {
  const accountMap = new Map()
  const links = []

  rows.forEach((row) => {
    if (!accountMap.has(row.account_id)) {
      accountMap.set(row.account_id, {
        id: row.account_id,
        email: row.email,
        display_name: row.display_name,
        roles: row.roles || [],
      })
    }
    if (row.link_id) links.push(row)
  })

  return { accounts: [...accountMap.values()], links }
}

// An account "needs a link" when it has no athlete attached and isn't a staff
// login. Admins and coaches often have no athlete of their own, so they never count.
export function accountNeedsLink(account, links) {
  const roles = normalizeRoles(account.roles)
  if (roles.some((role) => STAFF_ROLES.includes(role))) return false
  return !links.some((link) => link.account_id === account.id)
}

// How many accounts are waiting to be linked to an athlete. Admin only.
export function useUnlinkedAccountCount(enabled) {
  const [count, setCount] = useState(0)

  const refresh = useCallback(async () => {
    if (!enabled) return
    const { data, error } = await supabase.rpc('admin_get_account_member_assignments')
    if (error) {
      console.error('Could not check account links:', error.message)
      return
    }
    const { accounts, links } = groupAssignmentRows(data || [])
    setCount(accounts.filter((account) => accountNeedsLink(account, links)).length)
  }, [enabled])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { count: enabled ? count : 0, refresh }
}
