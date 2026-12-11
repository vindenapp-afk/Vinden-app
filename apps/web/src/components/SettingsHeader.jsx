import { X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { goBack } from '../utils/goBack.js'

export default function SettingsHeader({ title, children }) {
  const navigate = useNavigate()
  return <header className="settings-reference-header">
    <button type="button" aria-label="Back" onClick={() => goBack(navigate)}><X size={24} /></button>
    <h1>{title}</h1><div>{children}</div>
  </header>
}
