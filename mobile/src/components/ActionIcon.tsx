import Svg, { Path } from "react-native-svg";
export type ActionIconName =
  | "send"
  | "share"
  | "save"
  | "link"
  | "mute"
  | "seeless"
  | "report"
  | "disconnect"
  | "edit"
  | "delete"
  | "heart";
const paths: Record<ActionIconName, string> = {
  send: "M22 2 9 15M22 2l-8 20-5-7-7-5 20-8Z",
  share: "M12 16V3m-4 4 4-4 4 4M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8",
  save: "M6 3h12v18l-6-4-6 4V3Z",
  link: "m10 13 4-4m-6 6-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 3 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0",
  mute: "m3 3 18 18M9 5a4 4 0 0 1 7 3v4l2 4M6 8v5l-2 4h11m-5 3h4",
  seeless: "M3 12h18",
  report: "M5 22V3m0 1h13l-3 4 3 4H5",
  disconnect:
    "m3 3 18 18M8 8a4 4 0 0 0 6 6m-3-9a4 4 0 0 1 6 6M3 20a8 8 0 0 1 10-5m4 1a8 8 0 0 1 4 4",
  edit: "m15 4 5 5M4 20l1-5L17 3a2 2 0 0 1 4 4L9 19l-5 1Z",
  delete: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  heart:
    "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z",
};
export const ACTION_ICON_NAMES = Object.keys(paths) as ActionIconName[];
/** Inline paths: no image download or icon-font loading dependency. */
export function ActionIcon({
  name,
  size = 24,
  color = "#3558d5",
  filled = false,
}: {
  name: ActionIconName;
  size?: number;
  color?: string;
  filled?: boolean;
}) {
  return (
    <Svg
      width={size}
      height={size}
      style={{ flexShrink: 0 }}
      viewBox="0 0 24 24"
      accessibilityLabel={name + " icon"}
    >
      <Path
        d={paths[name]}
        fill={filled ? color : "none"}
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
