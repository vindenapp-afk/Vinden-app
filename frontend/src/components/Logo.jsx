// Approximation of the gradient brand mark seen at the top of the auth
// screens (a colorful abstract droplet). Exact vector wasn't recoverable
// while the Figma MCP asset-export tool was rate-limited, so this is a
// faithful stand-in built with the same warm gradient palette.
export default function Logo({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      <defs>
        <linearGradient id="hatch-logo-grad" x1="4" y1="2" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="45%" stopColor="#EC4899" />
          <stop offset="75%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#FACC15" />
        </linearGradient>
      </defs>
      <path
        d="M22 2C22 2 8 16.5 8 27C8 34.7 14.3 41 22 41C29.7 41 36 34.7 36 27C36 16.5 22 2 22 2Z"
        fill="url(#hatch-logo-grad)"
      />
      <ellipse cx="17" cy="24" rx="4" ry="6" fill="white" fillOpacity="0.35" />
    </svg>
  )
}
