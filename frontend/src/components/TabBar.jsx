/**
 * Shared underline tabs. `tabs` is a list of strings or { id, label, icon };
 * `value` is the selected id. Keyboard: Left/Right move between tabs.
 */
export default function TabBar({ tabs, value, onChange, label = 'Sections', className = '', style }) {
  const items = tabs.map((t) => (typeof t === 'string' ? { id: t, label: t } : t))
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const i = items.findIndex((t) => t.id === value)
    const next = items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length]
    onChange(next.id)
    e.currentTarget.querySelector(`[data-tab="${CSS.escape(next.id)}"]`)?.focus()
  }
  return (
    <div className={`tabbar ${className}`} role="tablist" aria-label={label} onKeyDown={onKeyDown} style={style}>
      {items.map(({ id, label: text, icon: Icon, count }) => (
        <button
          key={id}
          type="button"
          role="tab"
          data-tab={id}
          aria-selected={value === id}
          tabIndex={value === id ? 0 : -1}
          onClick={() => onChange(id)}
        >
          {Icon && <Icon size={15} aria-hidden="true" />}
          {text}
          {count != null && <span className="tabbar-count">{count}</span>}
        </button>
      ))}
    </div>
  )
}
