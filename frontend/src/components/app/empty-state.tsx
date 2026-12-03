import type React from "react"
import { cn } from "@/lib/utils"

/**
 * Empty state in the product's language: a small empty week with a dashed
 * "drop here" slot, a title, a hint and an optional action.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 px-6 py-12 text-center", className)}>
      <div aria-hidden="true" className="relative grid w-40 grid-cols-6 grid-rows-4 border-l border-t border-border/70">
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} className="h-5 border-b border-r border-border/70" />
        ))}
        <span
          className="absolute flex items-center justify-center rounded-md border-2 border-dashed border-primary/50 font-mono text-[0.5625rem] text-muted-foreground"
          style={{ left: "calc(33.33% + 2px)", width: "calc(33.33% - 4px)", top: "calc(25% + 2px)", height: "calc(50% - 4px)" }}
        >
          drop here
        </span>
      </div>
      <div className="flex max-w-sm flex-col gap-1">
        <p className="font-semibold text-foreground">{title}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}
