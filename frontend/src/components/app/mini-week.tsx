import { cn } from "@/lib/utils"
import { tint } from "@/lib/schedule"

/**
 * A tiny Mon–Sat week: one square per hour, tinted with the course color.
 * Decorative (aria-hidden); the caller provides the accessible text.
 */
export function MiniWeek({
  matrix,
  colorOf,
  className,
  cellClassName,
}: {
  /** rows = hours, cols = days; empty string = free */
  matrix: string[][]
  colorOf: (cell: string) => string | null
  className?: string
  cellClassName?: string
}) {
  const cols = matrix[0]?.length || 6
  return (
    <div
      aria-hidden="true"
      className={cn("grid gap-[2px] rounded-md bg-background/60 p-1", className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {matrix.flatMap((row, r) =>
        row.map((cell, c) => {
          const color = cell ? colorOf(cell) : null
          return (
            <span
              key={`${r}-${c}`}
              className={cn("h-1.5 rounded-[1.5px] bg-muted", cellClassName)}
              style={color ? { background: tint(color, 75) } : undefined}
            />
          )
        }),
      )}
    </div>
  )
}
