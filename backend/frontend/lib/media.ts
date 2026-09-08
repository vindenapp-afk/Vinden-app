/**
 * Direct-to-S3 media upload for posts. Mirrors the backend contract:
 * presign → PUT bytes straight to storage (never through the API) → complete
 * (server re-validates and marks the asset `ready`). Returns the media id to
 * attach to a post's `mediaIds`.
 *
 * The upload uses expo-file-system's `uploadAsync` (BINARY_CONTENT), which streams
 * the file straight from disk. React Native's fetch can't send a Blob/ArrayBuffer
 * body ("ArrayBuffer not supported"), so a fetch-based PUT does not work here.
 */
import { useCallback } from 'react';
import { uploadAsync, getInfoAsync, FileSystemUploadType } from 'expo-file-system/legacy';
// New (SDK 54+) API — used for documents only, see uploadDocument.
import { File, UploadType } from 'expo-file-system';
import { useApiClient } from './api';

export type PickedImage = {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
};

export type UploadKind =
  | 'post_media'
  | 'avatar'
  | 'community_icon'
  | 'community_cover'
  | 'event_poster'
  | 'resume'
  | 'chat_document';

/** A picked file of any type (image or document) — mirrors both picker result shapes. */
export type PickedFile = {
  uri: string;
  mimeType?: string | null;
  size?: number | null;
};

function guessContentType(uri: string): string {
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    default:
      return 'image/jpeg';
  }
}

export function useMediaUpload() {
  const { post } = useApiClient();

  const uploadPostImage = useCallback(
    async (image: PickedImage, kind: UploadKind = 'post_media'): Promise<string> => {
      const contentType = image.mimeType || guessContentType(image.uri);

      // presign requires a positive byteSize. Prefer the picker's value; else stat the file.
      let byteSize = image.fileSize ?? 0;
      if (!byteSize) {
        const info = await getInfoAsync(image.uri);
        byteSize = info.exists ? info.size : 0;
      }
      if (!byteSize) throw new Error('Could not read the selected image.');

      // 1. Presign — reserves the asset row and returns the upload target.
      const { mediaId, uploadUrl } = await post('/media/presign', {
        kind,
        contentType,
        byteSize,
      });

      // 2. Stream the file straight to storage. Content-Type must match the presign
      //    so the server's headObject re-validation in step 3 passes.
      const res = await uploadAsync(uploadUrl, image.uri, {
        httpMethod: 'PUT',
        uploadType: FileSystemUploadType.BINARY_CONTENT,
        headers: { 'Content-Type': contentType },
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Image upload failed (HTTP ${res.status}).`);
      }

      // 3. Complete — flips the asset to `ready` so it can be attached.
      await post(`/media/${mediaId}/complete`);

      return mediaId;
    },
    [post],
  );

  /**
   * Same presign → PUT → complete dance for non-image assets (résumés). The
   * server re-validates content type against the kind's allowlist on complete,
   * so the type sent here must be the file's real type, not a guess.
   */
  /**
   * Documents (résumés) go through the NEW expo-file-system `File` API, not the
   * legacy `uploadAsync` the image path uses.
   *
   * expo-document-picker writes to `<app>/cache/DocumentPicker/<uuid>.<ext>`.
   * Under Expo Go that lives in the shared Expo Go cache, OUTSIDE the
   * per-experience directory the legacy FileSystem is scoped to — so legacy
   * reads of it (upload AND copy) fail with:
   *   java.io.IOException: Location 'file:///…/cache/DocumentPicker/….pdf' isn't readable
   * The new API has no such scoping, so it reads the picked file directly.
   *
   * The image path deliberately still uses legacy `uploadAsync`: it works today,
   * and its picker writes somewhere legacy can read.
   */
  const uploadDocument = useCallback(
    async (file: PickedFile, kind: UploadKind): Promise<string> => {
      const contentType = file.mimeType || 'application/pdf';
      const src = new File(file.uri);

      // Presign is rejected server-side unless byteSize is positive and true.
      const byteSize = file.size ?? src.size ?? 0;
      if (!byteSize) throw new Error('Could not read the selected file.');

      const { mediaId, uploadUrl } = await post('/media/presign', { kind, contentType, byteSize });

      // Content-Type must match the presign exactly — the server re-validates it
      // with headObject on complete and rejects a mismatch.
      const res = await src.upload(uploadUrl, {
        httpMethod: 'PUT',
        uploadType: UploadType.BINARY_CONTENT,
        headers: { 'Content-Type': contentType },
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Upload failed (HTTP ${res.status}).`);
      }

      await post(`/media/${mediaId}/complete`);
      return mediaId;
    },
    [post],
  );

  return { uploadPostImage, uploadDocument };
}
