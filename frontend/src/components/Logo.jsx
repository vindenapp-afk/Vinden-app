import horizon from '../assets/brand/vinden-horizon.svg'

// Web uses Horizon; Expo uses the Sunrise artwork from the approved pitch.
export default function Logo({ size = 65, wordmark = false }) {
  return <span className={`vinden-logo${wordmark ? ' vinden-logo-lockup' : ''}`}>
    <img src={horizon} alt={wordmark ? '' : 'Vinden'} width={size} height={size} decoding="sync" />
    {wordmark && <span>vinden</span>}
  </span>
}
