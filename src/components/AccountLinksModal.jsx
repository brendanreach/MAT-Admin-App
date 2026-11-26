import { useEffect } from 'react'
import AccountAthleteAssignments from './AccountAthleteAssignments.jsx'

// Account-to-athlete linking, opened from the roster only when it's needed.
export default function AccountLinksModal({ members, onChanged, onClose }) {
  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    // Keep the roster behind the modal from scrolling on phones.
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  return (
    <div
      className="mat-modal-backdrop mat-account-links-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="mat-modal mat-account-links-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mat-account-links-title"
      >
        <div className="mat-modal-header">
          <div>
            <h2 id="mat-account-links-title" className="mat-modal-title">
              Account Links
            </h2>
            <p className="mat-account-links-subtitle">
              Connect each login to the athlete it belongs to.
            </p>
          </div>

          <button type="button" className="mat-close-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <AccountAthleteAssignments members={members} onChanged={onChanged} embedded />
      </div>
    </div>
  )
}
