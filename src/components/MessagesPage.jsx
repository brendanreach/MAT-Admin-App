import { MessageCircle, MessagesSquare } from 'lucide-react'
import { useState } from 'react'
import DirectMessages from './DirectMessages.jsx'
import DiscussionsPage from './DiscussionsPage.jsx'
import './MessagesPage.css'
import './DirectMessages.css'

function CountBadge({ count, label }) {
  if (!count) return null
  return (
    <span className="mat-unread-badge" aria-label={`${count} ${label}`}>
      {count > 99 ? '99+' : count}
    </span>
  )
}

export default function MessagesPage({
  accountId,
  roles = [],
  unreadDirectCount = 0,
  unreadDiscussionCount = 0,
  unreadTopicIds,
  onReadStateChanged,
  onDiscussionReadStateChanged,
}) {
  // Open straight to Direct Messages when a private message is waiting.
  const [section, setSection] = useState(
    unreadDirectCount > 0 && unreadDiscussionCount === 0 ? 'direct' : 'discussions',
  )

  return (
    <div className="mat-messaging-shell">
      <div className="mat-messaging-section-tabs" role="tablist" aria-label="Messages sections">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'discussions'}
          className={section === 'discussions' ? 'active' : ''}
          onClick={() => setSection('discussions')}
        >
          <MessagesSquare size={18} />
          Discussions
          <CountBadge count={unreadDiscussionCount} label="discussions with new posts" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'direct'}
          className={section === 'direct' ? 'active' : ''}
          onClick={() => setSection('direct')}
        >
          <MessageCircle size={18} />
          Direct Messages
          <CountBadge count={unreadDirectCount} label="unread" />
        </button>
      </div>

      {section === 'discussions' ? (
        <DiscussionsPage
          accountId={accountId}
          roles={roles}
          unreadTopicIds={unreadTopicIds}
          onReadStateChanged={onDiscussionReadStateChanged}
        />
      ) : (
        <DirectMessages
          accountId={accountId}
          roles={roles}
          onReadStateChanged={onReadStateChanged}
        />
      )}
    </div>
  )
}
