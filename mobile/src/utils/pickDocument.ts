import * as DocumentPicker from 'expo-document-picker'

export type PickedDocument = {
  name: string
  blob: Blob & { type: string; size: number }
}

const RESUME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

/**
 * Open the system file picker for a résumé (PDF/Word) and return it as a Blob,
 * or null if cancelled. Native counterpart of the web `<input type="file">`.
 */
export async function pickResume(): Promise<PickedDocument | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: RESUME_TYPES, copyToCacheDirectory: true })
  if (result.canceled || !result.assets?.[0]) return null

  const asset = result.assets[0]
  const raw = await (await fetch(asset.uri)).blob()
  const type = asset.mimeType && asset.mimeType !== 'application/octet-stream' ? asset.mimeType : raw.type || 'application/pdf'
  return { name: asset.name, blob: Object.assign(raw.slice(0, raw.size, type), { type, size: raw.size }) }
}
