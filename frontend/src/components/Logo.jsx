import hatchLogo from '../assets/hatch-logo.png'

// The same bundled reference asset as Expo; no remote fetch or icon font.
export default function Logo({ size = 65 }) {
  return <img src={hatchLogo} alt="Hatch" width={size} height={size} decoding="sync" style={{ objectFit: 'contain', flexShrink: 0 }} />
}
