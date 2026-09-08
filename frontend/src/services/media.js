/**
 * Direct-to-S3 media upload. Mirrors the backend contract:
 *   POST /media/presign { kind, contentType, byteSize } → { mediaId, uploadUrl, cdnUrl }
 *   PUT  <uploadUrl>  (raw bytes, Content-Type must match the presign)
 *   POST /media/:id/complete → server re-validates, marks the asset `ready`
 *
 * Ported from the Expo app's `lib/media.ts`; the browser sends a `File`/`Blob`
 * body via `client.putBinary` instead of expo-file-system's uploader.
 *
 * `client` is the object from `useApi()`.
 */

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

/**
 * presign → PUT → complete. Returns `{ mediaId, cdnUrl }`.
 * `file` is a browser File/Blob (from an <input type="file"> change event).
 */
export async function uploadMedia(client, file, kind = 'post_media') {
  const contentType = file.type || 'application/octet-stream'
  const byteSize = file.size
  if (!byteSize) throw new Error('The selected file is empty or unreadable.')

  const { mediaId, uploadUrl } = await client.post('/media/presign', {
    kind,
    contentType,
    byteSize,
  })

  await client.putBinary(uploadUrl, file, contentType)
  const done = await client.post(`/media/${mediaId}/complete`, {})
  return { mediaId, cdnUrl: done?.cdnUrl ?? null }
}
