import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const candidates = [
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
  join(homedir(), 'AppData', 'Local', 'Android', 'Sdk'),
].filter(Boolean)

const sdk = candidates.map((candidate) => resolve(candidate)).find(existsSync)
if (!sdk) {
  console.error('Android SDK not found. Install it with Android Studio or set ANDROID_HOME.')
  process.exit(1)
}

const propertyPath = join(process.cwd(), 'android', 'local.properties')
writeFileSync(propertyPath, `sdk.dir=${sdk.replaceAll('\\', '/')}\n`)
console.log(`Configured Android SDK: ${sdk}`)
