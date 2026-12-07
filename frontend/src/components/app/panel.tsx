import type React from "react"
import { useId } from "react"
import { cn } from "@/lib/utils"

/**
 * Card surface used by every internal view. A flex column with `min-h-0`, so inside a
 * fit-to-viewport layout the body can scroll while the header and footer stay put.
 */
export function Panel({
  title,
  meta,
  description,
  actions,
  footer,
  children,
  className,
  bodyClassName,
  footerClassName,
}: {
  title?: React.ReactNode
  /** Small mono text beside the title (counts, status). */
  meta?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
  footerClassName?: string
}) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn("flex min-h-0 min-w-0 flex-col rounded-2xl border border-border bg-card text-card-foreground shadow-sm", className)}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-4 py-3 sm:px-5">
          {/* basis-48: when title + actions don't fit, the actions wrap below instead of squeezing the title */}
          <div className="min-w-0 flex-1 basis-48">
            {title && (
              <h2 id={headingId} className="flex min-w-0 items-baseline gap-2 text-sm font-semibold text-foreground">
                <span className="truncate">{title}</span>
                {meta && <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">{meta}</span>}
              </h2>
            )}
            {/* Helper text is desktop-only: on a phone it wraps to several lines and pushes the content down */}
            {description && <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{description}</p>}
          </div>
          {actions && <div className="flex min-w-0 max-w-full items-center gap-1.5">{actions}</div>}
        </div>
      )}
      <div className={cn("min-h-0 min-w-0 flex-1", bodyClassName)}>{children}</div>
      {footer && <div className={cn("border-t border-border px-4 py-3 sm:px-5", footerClassName)}>{footer}</div>}
    </section>
  )
}

/** Inline error/success banner with the same look everywhere. */
export function Notice({
  tone = "error",
  children,
  className,
}: {
  tone?: "error" | "success" | "info"
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3.5 py-2.5 text-sm",
        tone === "error" && "border-destructive/30 bg-destructive/10 text-destructive",
        tone === "success" && "border-chart-3/30 bg-chart-3/10 text-foreground",
        tone === "info" && "border-border bg-muted text-foreground",
        className,
      )}
    >
      {children}
    </div>
  )
}
