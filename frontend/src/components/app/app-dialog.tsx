"use client"

import type React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Dialog for details and forms that must not take the user away from where they were.
 * Below `sm` it is a bottom sheet (full width, at most 90% of the screen tall); from `sm`
 * a centered card. The header and footer stay put and only the body scrolls, so it is
 * never taller than the screen.
 */
export function AppDialog({
  open,
  onOpenChange,
  title,
  description,
  headerStart,
  headerActions,
  footer,
  children,
  size = "md",
  bodyClassName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  /** Short subtitle (one line; truncated). */
  description?: React.ReactNode
  /** Rendered before the title, e.g. a back button. */
  headerStart?: React.ReactNode
  /** Rendered before the close button. */
  headerActions?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  size?: "sm" | "md" | "lg"
  bodyClassName?: string
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className={cn(
            "fixed z-50 flex flex-col border border-border bg-background text-foreground shadow-xl outline-none",
            // Phone: bottom sheet
            "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom duration-200",
            // sm+: centered card
            "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[85dvh] sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:pb-0",
            "sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:fade-in-0 sm:data-[state=closed]:fade-out-0",
            size === "sm" && "sm:max-w-md",
            size === "md" && "sm:max-w-xl",
            size === "lg" && "sm:max-w-3xl",
          )}
        >
          {/* Grab handle: tells a phone user this is a sheet */}
          <span aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" />
          <div className="flex shrink-0 items-start gap-2 border-b border-border px-4 py-3 sm:px-5">
            {headerStart}
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="line-clamp-2 break-words text-base font-semibold leading-tight">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">Details</DialogPrimitive.Description>
              )}
            </div>
            {headerActions}
            <DialogPrimitive.Close
              className="-mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close"
            >
              <X size={18} aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>
          <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", bodyClassName ?? "p-4 sm:p-5")}>{children}</div>
          {footer && <div className="shrink-0 border-t border-border px-4 py-3 sm:px-5">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
