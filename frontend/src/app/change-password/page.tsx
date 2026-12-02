"use client"

import type React from "react"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, KeyRound, Loader } from "lucide-react"
import { useAuth } from "@/app/auth-context"
import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getErrorMessage } from "@/lib/api-client"

/**
 * Forced password change for the seeded local admin (admin / admin).
 * Reached only while the profile reports must_change_password; see
 * openspec change local-default-admin.
 */
export default function ChangePasswordPage() {
  const { user, isLoading, changePassword, login } = useAuth()
  const router = useRouter()
  const [oldPassword, setOldPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (isLoading) return
    if (!user) router.push("/login")
    else if (!user.must_change_password) router.push("/dashboard")
  }, [user, isLoading, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    // Mirrors the backend rule (PasswordUpdate): 6-128 chars, one uppercase, one digit
    if (newPassword.length < 6 || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError("Use at least 6 characters, including one uppercase letter and one number")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match")
      return
    }
    if (!user) return

    setSaving(true)
    try {
      await changePassword(oldPassword, newPassword)
      // Log in again so the new token no longer carries the pending-change claim
      await login(user.email, newPassword)
      router.push("/dashboard")
    } catch (err) {
      setError(getErrorMessage(err, "Could not change the password"))
    } finally {
      setSaving(false)
    }
  }

  if (isLoading || !user?.must_change_password) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-primary border-r-2 border-accent"></div>
      </div>
    )
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-14">
        <div className="flex flex-col gap-2">
          <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
            <KeyRound size={14} aria-hidden="true" />
            First login
          </span>
          <h1 className="text-4xl font-extrabold leading-[1.06] tracking-tight text-foreground">
            Set your own password,
            <span className="block text-primary">just this once.</span>
          </h1>
          <p className="text-muted-foreground">
            You signed in with the default admin password. Choose a new one to continue.
            This only happens once.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error && (
            <div role="alert" className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle size={16} aria-hidden="true" />
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="cp-old">Current password</Label>
            <Input
              id="cp-old"
              type="password"
              autoComplete="current-password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              disabled={saving}
              required
              className="h-12 bg-card text-base"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cp-new">New password</Label>
            <Input
              id="cp-new"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={saving}
              required
              aria-describedby="cp-new-hint"
              className="h-12 bg-card text-base"
            />
            <p id="cp-new-hint" className="text-xs text-muted-foreground">
              At least 6 characters, with one uppercase letter and one number.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cp-confirm">Confirm new password</Label>
            <Input
              id="cp-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={saving}
              required
              className="h-12 bg-card text-base"
            />
          </div>

          <Button type="submit" size="lg" disabled={saving} className="h-12 gap-2 text-base font-semibold">
            {saving ? (
              <>
                <Loader size={16} className="animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : (
              "Save and continue"
            )}
          </Button>
        </form>
      </main>
    </>
  )
}
