"use client"

import type React from "react"
import { Navbar } from "@/components/navbar"
import { ProtectedRoute } from "@/components/protected-route"
import { cn } from "@/lib/utils"

/**
 * Layout for every internal view: navbar + main content.
 *
 * `fit`: on lg+ the page is exactly one viewport tall and scrolling moves into the
 * panels (children should be `min-h-0` flex items). Below lg the page scrolls normally,
 * because nested scroll regions on a phone fight the page scroll.
 */
export function AppShell({
  children,
  fit = false,
  protect = true,
  width = "wide",
  className,
}: {
  children: React.ReactNode
  fit?: boolean
  /** Wrap in ProtectedRoute (default). Settings is reachable without an account. */
  protect?: boolean
  width?: "wide" | "medium" | "narrow"
  className?: string
}) {
  const content = (
    <>
      <Navbar />
      <main
        id="main"
        className={cn(
          "flex flex-col",
          // 3.5rem navbar + its 1px bottom border
          fit ? "min-h-[calc(100dvh-3.5rem-1px)] lg:h-[calc(100dvh-3.5rem-1px)] lg:min-h-0 lg:overflow-hidden" : "min-h-[calc(100dvh-3.5rem-1px)]",
        )}
      >
        <div
          className={cn(
            "mx-auto flex w-full flex-1 flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-6",
            width === "wide" && "max-w-[1600px]",
            width === "medium" && "max-w-5xl",
            width === "narrow" && "max-w-3xl",
            fit && "lg:min-h-0",
            className,
          )}
        >
          {children}
        </div>
      </main>
    </>
  )
  return protect ? <ProtectedRoute>{content}</ProtectedRoute> : content
}

/** Centered loader that keeps the product's look (a pulsing block). */
export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-sm text-muted-foreground">
      <span aria-hidden="true" className="size-8 animate-pulse rounded-lg" style={{ background: "color-mix(in oklab, var(--primary) 30%, var(--card))", borderLeft: "3px solid var(--primary)" }} />
      <span className="font-mono text-xs">{label}</span>
    </div>
  )
}
