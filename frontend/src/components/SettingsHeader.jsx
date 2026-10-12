import { X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

export default function SettingsHeader({ title, children }) {
  const navigate = useNavigate()
  return <header className="settings-reference-header">
    <button type="button" aria-label="Back" onClick={() => navigate(-1)}><X size={24} /></button>
    <h1>{title}</h1><div>{children}</div>
  </header>
}
