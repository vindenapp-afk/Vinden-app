import { useEffect, useRef } from 'react'
import { Box } from '@radix-ui/themes'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Lightweight modal bottom sheet used for the "+ Add New" action menu, the
// "Choose Where to Post" audience picker, and every other BottomSheet-based
// picker across the app (Vouch, Invite, Filter, image/attachment pickers,
// etc). Covers just the phone frame (`.app-screen` is position:relative)
// rather than the whole browser window.
//
// Accessibility: exposed as a real dialog (role="dialog" + aria-modal),
// closes on Escape, moves focus into the sheet when it opens, and returns
// focus to whatever triggered it when it closes — so a keyboard user isn't
// dropped back at the top of the page, and a screen reader announces this
// as a dialog rather than silent floating content.
export default function BottomSheet({ open, onClose, children, maxHeight = '82%', label }) {
  const panelRef = useRef(null)
  const previouslyFocused = useRef(null)

  useEffect(() => {
    if (!open) return undefined

    previouslyFocused.current = document.activeElement

    const focusable = panelRef.current?.querySelectorAll(FOCUSABLE_SELECTOR)
    ;(focusable?.[0] || panelRef.current)?.focus()

    const handleKeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose?.()
        return
      }
      if (e.key !== 'Tab') return
      const nodes = panelRef.current?.querySelectorAll(FOCUSABLE_SELECTOR)
      if (!nodes || nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeydown)
    return () => {
      document.removeEventListener('keydown', handleKeydown)
      previouslyFocused.current?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <Box
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 60,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-end',
      }}
    >
      <Box
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: 430,
          background: 'var(--color-panel-solid)',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          padding: '12px 20px 28px',
          maxHeight,
          overflowY: 'auto',
          outline: 'none',
        }}
      >
        <Box style={{ width: 40, height: 4, borderRadius: 999, background: 'var(--gray-6)', margin: '0 auto 16px' }} />
        {children}
      </Box>
    </Box>
  )
}
