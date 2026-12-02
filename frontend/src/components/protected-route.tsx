"use client"

import type React from "react"

import { useAuth } from "@/app/auth-context"
import { useRouter } from "next/navigation"
import { useEffect } from "react"

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/login")
    } else if (user?.must_change_password) {
      // Default local admin: the default password must be replaced before anything else
      router.push("/change-password")
    }
  }, [user, isLoading, router])

  if (isLoading) {
    return (
      <div role="status" aria-label="Loading" className="min-h-screen flex items-center justify-center">
        <span
          aria-hidden="true"
          className="size-8 animate-pulse rounded-lg"
          style={{ background: "color-mix(in oklab, var(--primary) 30%, var(--card))", borderLeft: "3px solid var(--primary)" }}
        />
      </div>
    )
  }

  if (!user || user.must_change_password) {
    return null
  }

  return <>{children}</>
}
