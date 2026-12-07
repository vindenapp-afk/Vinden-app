/** Selectable filter chip (square, compact). Use inside a `.seg` row or alone. */
export default function Chip({ label, selected, onClick }) {
  if (!onClick) return <span className="chip" data-selected={selected || undefined}>{label}</span>
  return (
    <button type="button" className="chip" aria-pressed={!!selected} onClick={onClick}>
      {label}
    </button>
  )
}
