/**
 * OnboardingContext — shared wizard state for the multi-step onboarding flow.
 *
 * Accumulates the draft across steps (name → avatar → …) so the single
 * `PUT /onboarding/profile-base` call (firstName + lastName + avatarUrl together) can
 * fire from the avatar step, per the API contract (api_guide/stage-2.md).
 *
 * Avatar upload routes through the media flow (presign → direct S3 PUT → complete) to
 * produce a real `cdnUrl`, since the contract's `avatarMediaId` is a documented no-op and
 * only `avatarUrl` is persisted.
 *
 * The S3 PUT streams the picked file directly via expo-file-system's File.upload
 * (UploadType.BINARY_CONTENT) — NOT a Blob built from the file:// URI, which RN
 * cannot create (throws "Creating blobs from 'ArrayBuffer'… are not supported").
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { File, UploadType } from 'expo-file-system';
import { useApiClient } from '@/lib/api';

export type PickedImage = { uri: string; mimeType?: string; fileSize?: number };
export type Role = 'student' | 'founder' | 'professional' | 'freelancer';

type OnboardingContextValue = {
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  roles: Role[];
  setFirstName: (v: string) => void;
  setLastName: (v: string) => void;
  setAvatarUrl: (v?: string) => void;
  setRoles: React.Dispatch<React.SetStateAction<Role[]>>;
  /** Given a just-completed role, the next selected role to fill (or null → interests). */
  nextRole: (after: Role) => Role | null;
  /** Uploads an image via the media flow; returns + stores the resulting cdnUrl. */
  uploadAvatar: (asset: PickedImage) => Promise<string>;
  /** Submits name (+ optional avatar) to profile-base; returns the API response. */
  submitProfileBase: () => Promise<{ nextStep: number | string }>;
  /** Submits the chosen role (discriminated payload) to /onboarding/role. */
  submitRole: (payload: Record<string, unknown>) => Promise<{ nextStep: number | string }>;
  /** Submits selected interest topics (or a skip) to /onboarding/interests. */
  submitInterests: (topics: string[], skipped?: boolean) => Promise<{ nextStep: number | string }>;
  /** Joins the selected communities via /onboarding/communities. */
  submitCommunities: (communityIds: string[]) => Promise<{ nextStep: number | string }>;
  /** Finalizes onboarding via /onboarding/complete. */
  submitComplete: () => Promise<{ nextStep: number | string }>;
};

const Ctx = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({ children }: { children: React.ReactNode }) {
  const api = useApiClient();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [roles, setRoles] = useState<Role[]>([]);
  const nextRole = useCallback(
    (after: Role): Role | null => {
      const i = roles.indexOf(after);
      return i >= 0 && i + 1 < roles.length ? roles[i + 1] : null;
    },
    [roles],
  );

  const uploadAvatar = useCallback(
    async (asset: PickedImage) => {
      const contentType = asset.mimeType ?? 'image/jpeg';
      // 1. Ask the backend for a presigned S3 URL (creates a pending MediaAsset).
      const presign = await api.post('/media/presign', {
        kind: 'avatar',
        contentType,
        byteSize: asset.fileSize ?? 0,
      });
      // 2. PUT the raw bytes straight to S3 — NOT through the Hatch API.
      // Stream the picked file directly via expo-file-system. Do NOT build a
      // Blob from the file:// URI (`fetch(uri).blob()`): React Native's Blob
      // can't be created from ArrayBuffer/-View and throws at runtime.
      console.log('[upload] presign URL:', presign.uploadUrl);
      console.log('[upload] file URI:', asset.uri, 'contentType:', contentType);
      const putRes = await new File(asset.uri).upload(presign.uploadUrl, {
        httpMethod: 'PUT',
        uploadType: UploadType.BINARY_CONTENT,
        headers: { 'Content-Type': contentType },
      });
      console.log('[upload] S3 PUT status:', putRes.status, 'body:', putRes.body);
      if (putRes.status < 200 || putRes.status >= 300) {
        throw new Error(`Avatar upload to storage failed (status ${putRes.status}): ${putRes.body}`);
      }
      // 3. Tell the backend the upload finished; it verifies + returns the stable cdnUrl.
      const done = await api.post(`/media/${presign.mediaId}/complete`);
      const url: string = done?.cdnUrl ?? presign.cdnUrl;
      console.log('[upload] avatar cdnUrl:', url);
      setAvatarUrl(url);
      return url;
    },
    [api],
  );

  const submitProfileBase = useCallback(async () => {
    const body: Record<string, unknown> = { firstName: firstName.trim() };
    if (lastName.trim()) body.lastName = lastName.trim();
    if (avatarUrl) body.avatarUrl = avatarUrl;
    return api.put('/onboarding/profile-base', body);
  }, [api, firstName, lastName, avatarUrl]);

  const submitRole = useCallback(
    (payload: Record<string, unknown>) => api.post('/onboarding/role', payload),
    [api],
  );

  const submitInterests = useCallback(
    (topics: string[], skipped?: boolean) =>
      api.post('/onboarding/interests', skipped ? { skipped: true } : { topics }),
    [api],
  );

  const submitCommunities = useCallback(
    (communityIds: string[]) => api.post('/onboarding/communities', { communityIds }),
    [api],
  );

  const submitComplete = useCallback(() => api.post('/onboarding/complete'), [api]);

  const value = useMemo(
    () => ({
      firstName,
      lastName,
      avatarUrl,
      roles,
      setFirstName,
      setLastName,
      setAvatarUrl,
      setRoles,
      nextRole,
      uploadAvatar,
      submitProfileBase,
      submitRole,
      submitInterests,
      submitCommunities,
      submitComplete,
    }),
    [
      firstName,
      lastName,
      avatarUrl,
      roles,
      nextRole,
      uploadAvatar,
      submitProfileBase,
      submitRole,
      submitInterests,
      submitCommunities,
      submitComplete,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOnboarding() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOnboarding must be used within an OnboardingProvider');
  return v;
}
