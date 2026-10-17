import { loadProjectEnv } from '@expo/env'

loadProjectEnv(process.cwd(), { mode: 'production', force: true, silent: true })

const requiredUrls = [
  'EXPO_PUBLIC_API_URL',
  'EXPO_PUBLIC_WS_URL',
  'EXPO_PUBLIC_PRIVACY_POLICY_URL',
  'EXPO_PUBLIC_TERMS_URL',
  'EXPO_PUBLIC_ACCOUNT_DELETION_URL',
]

const failures = []

for (const name of requiredUrls) {
  const value = process.env[name]?.trim()
  if (!value) {
    failures.push(`${name} is required`)
    continue
  }

  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') failures.push(`${name} must use https`)
    if (url.username || url.password) failures.push(`${name} must not contain credentials`)
    if (url.hostname === 'example.com' || url.hostname.endsWith('.example.com')) failures.push(`${name} must not be a placeholder`)
    if (['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname)) {
      failures.push(`${name} must not point to a local development server`)
    }
  } catch {
    failures.push(`${name} must be a valid URL`)
  }
}

const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim()
if (supportEmail?.endsWith('@example.com')) failures.push('EXPO_PUBLIC_SUPPORT_EMAIL must not be a placeholder')
if (!supportEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
  failures.push('EXPO_PUBLIC_SUPPORT_EMAIL must be a valid email address')
}

if (process.env.EXPO_PUBLIC_DEV_TOKEN?.trim()) {
  failures.push('EXPO_PUBLIC_DEV_TOKEN must be empty for a production build')
}

if (failures.length) {
  console.error('Release configuration is incomplete:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Release environment is valid.')
