import { FIGMA_ICONS, FIGMA_ICON_VIEWBOXES } from './figmaIcons.generated.js'

// Share the exported reference paths with Expo instead of substituting glyphs.
export default function FIcon({ name, size = 24, color = 'currentColor' }) {
  return <svg width={size} height={size} viewBox={FIGMA_ICON_VIEWBOXES[name]} fill="none" aria-hidden="true" focusable="false">
    {FIGMA_ICONS[name].map((path, index) => <path key={index} d={path.d} fill={color} opacity={path.o ?? 1} fillRule={path.eo ? 'evenodd' : undefined} />)}
  </svg>
}
