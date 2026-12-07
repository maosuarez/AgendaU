import type React from "react"
import { cn } from "@/lib/utils"

/** Mono eyebrow with a small square, as on the landing hero and auth pages. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary", className)}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-[2px] bg-current" />
      <span className="truncate">{children}</span>
    </span>
  )
}

/**
 * Page title in the AgendaU voice: mono eyebrow, extrabold tight heading with an
 * optional primary-colored accent. Kept compact so workspaces still fit one screen.
 */
export function PageHeader({
  eyebrow,
  title,
  accent,
  description,
  actions,
  className,
}: {
  eyebrow?: React.ReactNode
  title: React.ReactNode
  accent?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}>
      <div className="flex min-w-0 flex-col gap-2">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h1 className="text-balance text-2xl font-extrabold leading-[1.05] tracking-tight text-foreground sm:text-[2.25rem]">
          {title}
          {accent && <span className="text-primary"> {accent}</span>}
        </h1>
        {/* Desktop-only: on a phone the title says enough and every line counts */}
        {description && <p className="hidden max-w-2xl text-sm text-muted-foreground sm:block sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
