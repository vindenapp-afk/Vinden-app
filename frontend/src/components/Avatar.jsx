import { useState } from 'react'
import { avatarColorFor } from '../services/feed.js'

function initials(name) {
  return (
    String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((s) => s[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  )
}

/**
 * Round avatar: the photo when it loads, otherwise initials on a colour derived
 * from the id. Accepts a `user` object or explicit `src`/`name`/`id`.
 */
export default function Avatar({ user, src, name, id, size = 40, square = false }) {
  const url = src ?? user?.avatarUrl ?? null
  const label = name ?? ([user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.username || user?.name)
  const [failed, setFailed] = useState(null)
  const showImage = url && failed !== url
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: square ? 'var(--r-2)' : '50%',
        background: showImage ? 'var(--gray-3)' : avatarColorFor(id ?? user?.id ?? label ?? ''),
        fontSize: Math.max(10, Math.round(size * 0.38)),
      }}
    >
      {showImage ? <img src={url} alt="" onError={() => setFailed(url)} /> : initials(label)}
    </span>
  )
}
