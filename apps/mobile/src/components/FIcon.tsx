import Svg, { Path } from "react-native-svg";
import { memo } from "react";
import {
  FIGMA_ICONS,
  FIGMA_ICON_VIEWBOXES,
  type FigmaIconName,
  type FigmaIconPath,
} from "./figmaIcons.generated";

/**
 * Icon from the Figma icon export (24×24 paths; Duotone variants carry per-path
 * opacity). Tinted with a single colour. The generator script was removed on 24 Oct 2026; see git history for docs/design/tools/gen-figma-icons.js.
 */
export const FIcon = memo(function FIcon({
  name,
  size = 24,
  color = "#1c2024",
}: {
  name: FigmaIconName;
  size?: number;
  color?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      style={{ flexShrink: 0 }}
      viewBox={FIGMA_ICON_VIEWBOXES[name]}
      fill="none"
    >
      {(FIGMA_ICONS[name] as readonly FigmaIconPath[]).map((p, i) => (
        <Path
          key={i}
          d={p.d}
          fill={color}
          opacity={p.o ?? 1}
          fillRule={p.eo ? "evenodd" : undefined}
        />
      ))}
    </Svg>
  );
});
