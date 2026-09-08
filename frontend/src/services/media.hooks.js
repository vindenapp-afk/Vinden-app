import { useMutation } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { uploadMedia } from './media.js'

/**
 * Upload a picked file to storage. `mutateAsync({ file, kind })` resolves to
 * `{ mediaId, cdnUrl }`. Used by the composer, avatar/cover editors, etc.
 */
export function useMediaUpload() {
  const client = useApi()
  return useMutation({
    mutationFn: ({ file, kind = 'post_media' }) => uploadMedia(client, file, kind),
  })
}
