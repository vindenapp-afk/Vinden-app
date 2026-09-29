/**
 * Direct-to-S3 media upload. Mirrors the backend contract:
 *   POST /media/presign { kind, contentType, byteSize } → { mediaId, uploadUrl, cdnUrl }
 *   PUT  <uploadUrl>  (raw bytes, Content-Type must match the presign)
 *   POST /media/:id/complete → server re-validates, marks the asset `ready`
 *
 * `client` is the object from `useApi()`. `file` is a Blob — a browser
 * File/Blob (from an <input type="file"> change event) on web, or one built
 * from an `expo-image-picker`/`expo-document-picker` asset URI via
 * `await (await fetch(uri)).blob()` on React Native.
 */
import type { ApiClient } from './client'

export const MEDIA_KINDS = {
  avatar: 'avatar',
  cover: 'cover_image',
  post: 'post_media',
  eventPoster: 'event_poster',
  companyLogo: 'company_logo',
  companyBanner: 'company_banner',
  communityIcon: 'community_icon',
  communityCover: 'community_cover',
  chatImage: 'chat_image',
  resume: 'resume',
}

/** presign → PUT → complete. Returns `{ mediaId, cdnUrl }`. */
export async function uploadMedia(client: ApiClient, file: Blob & { type?: string; size?: number }, kind = 'post_media') {
  const contentType = file.type || 'application/octet-stream'
  const byteSize = file.size
  if (!byteSize) throw new Error('The selected file is empty or unreadable.')

  const { mediaId, uploadUrl } = await client.post('/media/presign', { kind, contentType, byteSize })

  await client.putBinary(uploadUrl, file, contentType)
  const done = await client.post(`/media/${mediaId}/complete`, {})
  return { mediaId, cdnUrl: done?.cdnUrl ?? null }
}
