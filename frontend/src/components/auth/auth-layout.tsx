"use client"

import type React from "react"
import Link from "next/link"
import { Navbar } from "@/components/navbar"
import { cn } from "@/lib/utils"

/**
 * Shared shell for /login and /signup: form column on the left, the decorative
 * week preview on the right (hidden below lg). See openspec change redesign-auth-pages.
 */
export function AuthLayout({ preview, children }: { preview: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="min-h-[calc(100vh-3.5rem)] overflow-x-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-24 pt-10 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:px-8 lg:pt-14">
          <section className="flex flex-col gap-6">{children}</section>
          <div className="hidden lg:block">{preview}</div>
        </div>
      </main>
    </>
  )
}

/** Segmented "Log in / Sign up" switch; each side is a real link to its route. */
export function AuthSwitch({ active }: { active: "login" | "signup" }) {
  const item = (href: string, label: string, isActive: boolean) => (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex min-h-10 items-center rounded-md px-4 text-sm font-semibold transition-colors",
        isActive ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  )
  return (
    <nav aria-label="Account" className="inline-flex gap-1 self-start rounded-lg bg-muted p-1">
      {item("/login", "Log in", active === "login")}
      {item("/signup", "Sign up", active === "signup")}
    </nav>
  )
}

/** Mono eyebrow + big two-line heading, matching the landing hero. */
export function AuthHeading({
  eyebrow,
  title,
  accent,
  accentClassName = "text-primary",
}: {
  eyebrow?: React.ReactNode
  title: React.ReactNode
  accent: React.ReactNode
  accentClassName?: string
}) {
  return (
    <div className="flex flex-col gap-3">
      {eyebrow}
      <h1 className="text-4xl font-extrabold leading-[1.06] tracking-tight text-foreground sm:text-[2.75rem]">
        <span className="break-words">{title}</span>
        <span className={cn("block", accentClassName)}>{accent}</span>
      </h1>
    </div>
  )
}
