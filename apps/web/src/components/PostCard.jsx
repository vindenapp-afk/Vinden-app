import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Text } from '@radix-ui/themes'
import { MessageSquare, Bookmark, FolderOpen, BriefcaseBusiness } from 'lucide-react'
import PostOptionsMenu from './PostOptionsMenu.jsx'
import Avatar from './Avatar.jsx'

const TYPE_LABEL = { work: { label: 'Work', icon: FolderOpen }, job: { label: 'Job', icon: BriefcaseBusiness } }

/**
 * Work or job card. Flat and dense: 40px avatar, one-line author meta, body
 * clamped to three lines, and a compact action row (comment, save). Cards are separated by hairlines by
 * the `.feed-card` class rather than floating on shadows.
 */
export default function PostCard({
  post,
  isOwn,
  onOpen,
  onOpenComments,
  onDelete,
  onOpenProfile,
  onSave,
  onShare,
  onReport,
  onMute,
}) {
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState(false)

  const profileId = post.authorUsername
  const text = post.text || post.summary || ''
  const type = TYPE_LABEL[post.postType]

  const openProfile = (e) => {
    e.stopPropagation()
    if (!profileId) return
    if (onOpenProfile) onOpenProfile(profileId)
    else navigate(`/profile/${profileId}`)
  }

  return (
    <article className="feed-card tap-target" onClick={() => onOpen?.(post.id)}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <button type="button" onClick={openProfile} aria-label={`Open ${post.name}'s profile`} style={{ border: 0, padding: 0, background: 'none', cursor: 'pointer', borderRadius: '50%' }}>
          <Avatar src={post.avatarUrl} name={post.name} id={post.authorId} size={40} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
            <button type="button" onClick={openProfile} style={{ border: 0, padding: 0, background: 'none', cursor: 'pointer', font: 'inherit', minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                {post.name}
              </Text>
            </button>
            <Text size="1" className="muted" style={{ flexShrink: 0 }}>· {post.time}</Text>
          </div>
          {post.role && (
            <Text as="div" size="1" className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {post.role}
            </Text>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          <PostOptionsMenu
            contextLabel={post.name ? `post by ${post.name}` : undefined}
            isOwn={isOwn}
            saved={post.isSaved}
            onDelete={() => onDelete?.(post.id)}
            onSave={() => onSave?.(post.id)}
            onShare={() => onShare?.(post.id)}
            onReport={() => onReport?.(post.id)}
            onMute={() => onMute?.(post.id)}
            linkPath={`/work/${post.id}`}
          />
        </div>
      </div>

      <div style={{ marginTop: 8 }}>
        {type && (
          <span className="feed-card-type" style={{ marginBottom: 4 }}>
            <type.icon size={12} aria-hidden="true" /> {type.label}
          </span>
        )}
        {post.title && (
          <Text as="div" size="3" weight="bold" style={{ color: 'var(--ink)', marginBottom: 2, letterSpacing: '-0.01em' }}>
            {post.title}
          </Text>
        )}
        {text && (
          <Text
            as="p"
            size="2"
            style={{
              margin: 0,
              color: 'var(--ink-2)',
              lineHeight: 1.5,
              display: expanded ? 'block' : '-webkit-box',
              WebkitLineClamp: expanded ? 'unset' : 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              overflowWrap: 'anywhere',
              whiteSpace: 'pre-wrap',
            }}
          >
            {text}
          </Text>
        )}
        {!expanded && text.length > 220 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setExpanded(true)
            }}
            style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', font: 'inherit', fontSize: 13, color: 'var(--ink-3)', fontWeight: 500 }}
          >
            …see more
          </button>
        )}
      </div>

      <div className="feed-card-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="feed-action" onClick={() => onOpenComments?.(post.id)} aria-label={`Comments, ${post.comments}`}>
          <MessageSquare size={15} aria-hidden="true" /> {post.comments > 0 ? post.comments : 'Comment'}
        </button>
        <button
          type="button"
          className="feed-action"
          aria-pressed={!!post.isSaved}
          aria-label={post.isSaved ? 'Unsave' : 'Save'}
          disabled={!onSave}
          onClick={() => onSave?.(post.id)}
        >
          <Bookmark size={15} aria-hidden="true" fill={post.isSaved ? 'currentColor' : 'none'} /> {post.isSaved ? 'Saved' : 'Save'}
        </button>
      </div>
    </article>
  )
}
