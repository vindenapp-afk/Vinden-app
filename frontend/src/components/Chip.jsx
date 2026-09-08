import { Badge } from '@radix-ui/themes'

export default function Chip({ label, selected, onClick }) {
  return (
    <Badge
      size="2"
      variant={selected ? 'solid' : 'soft'}
      color={selected ? 'indigo' : 'gray'}
      radius="full"
      className={onClick ? 'tap-target' : undefined}
      onClick={onClick}
      aria-pressed={onClick ? selected : undefined}
      style={{ padding: '6px 12px', fontSize: 13 }}
    >
      {label}
    </Badge>
  )
}
