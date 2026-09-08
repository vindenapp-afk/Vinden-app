// Throughout this app, a `.tap-target` className marks a div/span/Flex/Box
// that behaves like a button or link but isn't one — a shortcut used ~100
// times across the codebase (card titles, filter chips, sheet rows, icon-
// only affordances) instead of wrapping everything in <button>/<a>. Left
// alone, every one of those is invisible to a keyboard or screen-reader
// user: no tab stop, no announced role, no Enter/Space activation.
//
// Rewriting every call site to a real <button> would touch ~50 files for a
// purely mechanical change, and would risk subtly breaking layouts built
// around Flex/Box/Text semantics. Instead, this retrofits the missing
// keyboard semantics in one place, at runtime: any element carrying
// `.tap-target` gets a tab stop and an accessible role (unless it already
// has one — e.g. it's already a real button), and Enter/Space triggers the
// same onClick a mouse click would. Visual appearance is untouched; the
// only visible change is a focus ring, added in index.css, that shows up
// solely for keyboard users (:focus-visible).
// Real interactive elements/roles that must never end up nested inside
// another element carrying role="button" (or similar) — ARIA disallows it,
// and it's exactly what a card like PostCard runs into: the whole card is a
// `.tap-target` (open the post) that also contains a real Follow <button>,
// a dropdown-menu trigger, its own reaction picker, and a couple of inner
// `.tap-target`s (Read more, comment count).
const NESTED_INTERACTIVE_SELECTOR =
  '.tap-target, a[href], button, input, select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="tab"], [role="option"], [contenteditable="true"]'

function patchElement(el) {
  if (!(el instanceof HTMLElement)) return
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'INPUT') return
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0')
  // Still make it a keyboard focus stop (Enter/Space below still fires its
  // onClick, same as clicking its background) — it just doesn't also claim
  // an interactive role when it wraps other, separately-interactive
  // controls, since a screen reader can't sensibly announce a "button"
  // that itself contains other buttons/links.
  if (!el.hasAttribute('role') && !el.querySelector(NESTED_INTERACTIVE_SELECTOR)) {
    el.setAttribute('role', 'button')
  }
}

function patchAll(root) {
  root.querySelectorAll('.tap-target').forEach(patchElement)
}

function handleKeydown(e) {
  const target = e.target
  if (!(target instanceof HTMLElement)) return
  if (!target.classList.contains('tap-target')) return
  if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return
  // Space also scrolls the page by default — suppress that only when it's
  // actually activating a tap-target, so normal scrolling elsewhere is untouched.
  e.preventDefault()
  target.click()
}

// Call once, at app startup. Returns a cleanup function (mainly useful for
// hot-reload / tests — the app itself calls this exactly once and never
// tears it down).
export function initTapTargetSupport(root = document.body) {
  patchAll(root)

  document.addEventListener('keydown', handleKeydown)

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return
        if (node.classList?.contains('tap-target')) patchElement(node)
        node.querySelectorAll?.('.tap-target').forEach(patchElement)
      })
    }
  })
  observer.observe(root, { childList: true, subtree: true })

  return () => {
    document.removeEventListener('keydown', handleKeydown)
    observer.disconnect()
  }
}
