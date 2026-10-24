import { useParams } from 'react-router-dom'
import ComingSoonScreen from '../app/ComingSoonScreen.jsx'

const TITLES = {
  advanced: 'Advanced',
}

// Every other Settings destination has its own screen registered in App.jsx;
// "Advanced" stays on this fallback until it has a design.
export default function SettingsSubScreen() {
  const { section } = useParams()
  const title = TITLES[section] || 'Settings'
  return <ComingSoonScreen title={title} description="This settings page isn't available yet. Check back soon." withBack />
}
