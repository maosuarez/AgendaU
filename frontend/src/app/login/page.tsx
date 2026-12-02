"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { useAuth } from "@/app/auth-context"
import { getErrorMessage } from "@/lib/api-client"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { AlertCircle, ArrowRight, Loader } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AuthHeading, AuthLayout, AuthSwitch } from "@/components/auth/auth-layout"
import { WeekPreview } from "@/components/auth/week-preview"

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const { login, user, authDisabled } = useAuth()
  const router = useRouter()

  useEffect(() => {
    // In no-auth mode there is nothing to log into: go straight to the dashboard
    if (user?.must_change_password) {
      router.push("/change-password")
    } else if (user || authDisabled) {
      router.push("/dashboard")
    }
  }, [user, authDisabled, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setLoading(true)

    try {
      // The effect above routes to /dashboard (or /change-password) once the user loads
      await login(email, password)
    } catch (err) {
      // auth-context already turned the response into a user-facing message
      setError(getErrorMessage(err, "Couldn't log you in. Try again."))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout preview={<WeekPreview mode="login" status="your week is waiting" tone="ok" />}>
      <AuthSwitch active="login" />

      <AuthHeading
        eyebrow={
          <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
            <span aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
            Welcome back
          </span>
        }
        title="Your week"
        accent="is right where you left it."
      />

      <form onSubmit={handleSubmit} className="flex max-w-md flex-col gap-4">
        {error && (
          <div role="alert" className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle size={16} aria-hidden="true" />
            {error}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="text"
            inputMode="email"
            autoComplete="username"
            placeholder="you@university.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            required
            className="h-12 bg-card text-base"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="login-password">Password</Label>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            required
            className="h-12 bg-card text-base"
          />
        </div>

        <Button type="submit" size="lg" disabled={loading} className="h-12 gap-2 text-base font-semibold">
          {loading ? (
            <>
              <Loader size={16} className="animate-spin" aria-hidden="true" />
              Opening your week…
            </>
          ) : (
            <>
              Open my week
              <ArrowRight size={16} aria-hidden="true" />
            </>
          )}
        </Button>

        <p className="text-sm text-muted-foreground">
          New here?{" "}
          <Link href="/signup" className="font-semibold text-primary hover:text-primary/80">
            Build your first schedule
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}
