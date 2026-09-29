import { useMutation } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { uploadMedia } from './media'

/**
 * Upload a picked file to storage. `mutateAsync({ file, kind })` resolves to
 * `{ mediaId, cdnUrl }`. Used by the composer, avatar/cover editors, etc.
 */
export function useMediaUpload() {
  const client = useApi()
  return useMutation({
    mutationFn: ({ file, kind = 'post_media' }: { file: Blob; kind?: string }) => uploadMedia(client, file, kind),
  })
}
