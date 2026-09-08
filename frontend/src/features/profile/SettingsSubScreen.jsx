import { useParams } from 'react-router-dom'
import ComingSoonScreen from '../app/ComingSoonScreen.jsx'

const TITLES = {
  advanced: 'Advanced',
}

// Every other Settings destination now has its own dedicated screen and
// route registered in App.jsx. "Advanced" stays on this generic fallback
// because Figma itself shows that frame as "Not Decided yet" — there's no
// real design to build against yet.
export default function SettingsSubScreen() {
  const { section } = useParams()
  const title = TITLES[section] || 'Settings'
  return <ComingSoonScreen title={title} description="This settings page hasn't been built out yet — it exists as its own screen in Figma." withBack />
}
