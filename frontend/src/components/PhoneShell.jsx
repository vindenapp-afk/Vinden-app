import { useInRouterContext } from 'react-router-dom'
import AppTopBar from './AppTopBar.jsx'

/**
 * App shell. Phone widths get a full-bleed screen with the screen's own
 * header and the bottom tab bar (`footer`). From 768px the signed-in app gets
 * the top bar and a centred content column, plus an optional right `rail`
 * from 1024px.
 *
 * The name is historical (it used to draw a device frame); every screen uses it.
 */
export default function PhoneShell({ children, scroll = true, footer = null, rail = null }) {
  const signedIn = useInRouterContext()
  const screen = (
    <div className="app-screen">
      <main className={scroll ? 'app-screen-scroll' : 'app-screen-body'} style={{ display: 'flex', flexDirection: 'column' }}>
        {children}
      </main>
      {footer && <footer>{footer}</footer>}
    </div>
  )
  if (!signedIn) return <div className="app-viewport">{screen}</div>
  return (
    <div className="app-viewport app-viewport-signed-in">
      <AppTopBar />
      <div className={`app-frame${rail ? ' has-rail' : ''}`}>
        {screen}
        {rail && <aside className="app-rail" aria-label="More">{rail}</aside>}
      </div>
    </div>
  )
}
