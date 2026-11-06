import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Text, Button } from '@radix-ui/themes'
import { MessageSquare, Repeat2, FolderOpen, BriefcaseBusiness, UserPlus, Check } from 'lucide-react'
import PostOptionsMenu from './PostOptionsMenu.jsx'
import ReactionPicker from './ReactionPicker.jsx'
import Avatar from './Avatar.jsx'

const TYPE_LABEL = { work: { label: 'Work', icon: FolderOpen }, job: { label: 'Job', icon: BriefcaseBusiness } }

/**
 * Feed card. Flat and dense: 40px avatar, one-line author meta, body clamped to
 * three lines, and a compact action row. Cards are separated by hairlines by
 * the `.feed-card` class rather than floating on shadows.
 */
export default function PostCard({
  post,
  isOwn,
  onOpen,
  onOpenComments,
  onReact,
  onDelete,
  onOpenProfile,
  onSave,
  onShare,
  onReport,
  onMute,
  onConnect,
  connecting,
  onRepost,
}) {
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)

  const profileId = post.authorUsername
  const text = post.text || post.summary || ''
  const type = TYPE_LABEL[post.postType]
  const canConnect = !isOwn && post.authorId && onConnect && post.connectionState !== 'accepted'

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
          {canConnect && (
            <Button
              size="1"
              variant={post.connectionState === 'none' ? 'soft' : 'outline'}
              color="gray"
              disabled={connecting || post.connectionState !== 'none'}
              onClick={(e) => {
                e.stopPropagation()
                onConnect(post.authorId)
              }}
            >
              {post.connectionState === 'none' ? <><UserPlus size={13} /> Connect</> : <><Check size={13} /> Pending</>}
            </Button>
          )}
          <PostOptionsMenu
            contextLabel={post.name ? `post by ${post.name}` : undefined}
            isOwn={isOwn}
            saved={post.isSaved}
            onDelete={() => onDelete?.(post.id)}
            onSave={() => onSave?.(post.id)}
            onShare={() => onShare?.(post.id)}
            onReport={() => onReport?.(post.id)}
            onMute={() => onMute?.(post.id)}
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

      {post.image && (
        <div style={{ marginTop: 10, borderRadius: 'var(--r-2)', overflow: 'hidden', background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
          {imageFailed ? (
            <Text as="p" size="2" align="center" style={{ padding: 16 }}>
              Image unavailable{' '}
              <button type="button" onClick={(e) => { e.stopPropagation(); setImageFailed(false) }}>Try again</button>
            </Text>
          ) : (
            <img src={post.image} alt="Post attachment" loading="lazy" onError={() => setImageFailed(true)} style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain' }} />
          )}
        </div>
      )}

      <div className="feed-card-actions" onClick={(e) => e.stopPropagation()}>
        <ReactionPicker reaction={post.reaction} count={post.likes} onChange={(key) => onReact?.(post.id, key)} size={15} />
        <button type="button" className="feed-action" onClick={() => onOpenComments?.(post.id)} aria-label={`Comments, ${post.comments}`}>
          <MessageSquare size={15} aria-hidden="true" /> {post.comments > 0 ? post.comments : 'Comment'}
        </button>
        <button
          type="button"
          className="feed-action"
          aria-pressed={!!post.isReposted}
          aria-label={post.isReposted ? 'Undo repost' : 'Repost'}
          disabled={!onRepost}
          onClick={() => onRepost?.(post.id)}
        >
          <Repeat2 size={16} aria-hidden="true" /> {post.reposts > 0 ? post.reposts : 'Repost'}
        </button>
      </div>
    </article>
  )
}
