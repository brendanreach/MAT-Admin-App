// Remembers whether the athlete tutorial should open by itself.
//
// - "Don't show this again" is saved on this device (localStorage), per account.
// - Closing it any other way only hides it until the next time the app is opened
//   (sessionStorage), so it isn't nagging on every page refresh.
//
// Storage can be unavailable (private browsing, blocked site data); the tutorial
// then simply behaves as if nothing was saved.

const hiddenKey = (accountId) => `mat-tutorial-hidden-${accountId}`
const seenKey = (accountId) => `mat-tutorial-seen-${accountId}`

function read(storage, key) {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function write(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
  } catch {
    // Remembering the choice is a convenience only.
  }
}

export function shouldAutoOpenTutorial(accountId) {
  if (!accountId) return false
  return !read(localStorage, hiddenKey(accountId)) && !read(sessionStorage, seenKey(accountId))
}

export function markTutorialSeen(accountId) {
  if (accountId) write(sessionStorage, seenKey(accountId), '1')
}

export function isTutorialHidden(accountId) {
  return Boolean(accountId && read(localStorage, hiddenKey(accountId)))
}

export function setTutorialHidden(accountId, hidden) {
  if (accountId) write(localStorage, hiddenKey(accountId), hidden ? '1' : null)
}
