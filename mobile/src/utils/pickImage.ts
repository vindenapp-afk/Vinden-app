import * as ImagePicker from 'expo-image-picker'

export type PickedImage = {
  /** Local URI — usable directly as an <Image> source for an optimistic preview. */
  uri: string
  /** Blob ready for `@hatch/api`'s `uploadMedia` / `useMediaUpload`. */
  blob: Blob & { type: string; size: number }
}

/**
 * Open the system photo library and return the chosen image as a Blob, or
 * null if the user cancelled or denied access. Native counterpart of the web
 * app's hidden `<input type="file" accept="image/*">`.
 */
export async function pickImage(options: { aspect?: [number, number]; source?: 'library' | 'camera' } = {}): Promise<PickedImage | null> {
  const camera = options.source === 'camera'
  const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!permission.granted) throw new Error(camera ? 'Allow camera access in Settings to take a picture.' : 'Allow photo access in Settings to choose a picture.')

  const launch = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync
  const result = await launch({
    mediaTypes: ['images'],
    allowsEditing: !!options.aspect,
    aspect: options.aspect,
    quality: 0.85,
  })
  if (result.canceled || !result.assets?.[0]) return null

  const asset = result.assets[0]
  const blob = await (await fetch(asset.uri)).blob()
  // Some pickers hand back an empty/octet-stream type; the presign needs a real one.
  const type = blob.type && blob.type !== 'application/octet-stream' ? blob.type : (asset.mimeType ?? 'image/jpeg')
  return { uri: asset.uri, blob: blob.slice(0, blob.size, type) }
}
