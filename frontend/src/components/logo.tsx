interface LogoMarkProps {
  size?: number
  className?: string
}

// Cell origin offsets: 5px tile padding, 9.5px cells, 3px gap (see openspec change adopt-grid-logo)
const CELL = 9.5
const NEAR = 5
const FAR = 17.5

/**
 * The AgendaU mark: a 2x2 grid with two filled slots (top-left primary, bottom-right emerald).
 * Colors come from theme tokens so it follows light, dark and high-contrast themes.
 * Decorative: the surrounding link/text provides the accessible name.
 */
export function LogoMark({ size = 32, className }: LogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="var(--muted)" stroke="var(--border)" />
      <rect x={NEAR} y={NEAR} width={CELL} height={CELL} rx="2" fill="var(--primary)" />
      <rect x={FAR} y={NEAR} width={CELL} height={CELL} rx="2" fill="var(--border)" />
      <rect x={NEAR} y={FAR} width={CELL} height={CELL} rx="2" fill="var(--border)" />
      <rect x={FAR} y={FAR} width={CELL} height={CELL} rx="2" fill="var(--chart-3)" />
    </svg>
  )
}

/** Mark plus the "AgendaU" wordmark. */
export function Logo({ size = 32, className }: LogoMarkProps) {
  return (
    <span className={`flex items-center gap-2 ${className ?? ""}`.trim()}>
      <LogoMark size={size} />
      <span className="font-semibold text-base text-foreground">AgendaU</span>
    </span>
  )
}
