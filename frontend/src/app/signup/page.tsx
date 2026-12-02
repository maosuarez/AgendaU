"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { useAuth } from "@/app/auth-context"
import { getErrorMessage } from "@/lib/api-client"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { AlertCircle, ArrowRight, Check, Loader, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AuthHeading, AuthLayout, AuthSwitch } from "@/components/auth/auth-layout"
import { WeekPreview, type StatusTone } from "@/components/auth/week-preview"
import { cn } from "@/lib/utils"

/*
 * Signup wizard: name → email → password → about you (optional).
 * Each completed step drops a block into the week preview; the account is created at the end.
 * Client checks mirror backend ProfileCreate; the backend stays the authority.
 */

const STEPS = 4
const FINISHED = 4
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function nameError(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return null
  if (trimmed.length > 100) return "Use at most 100 characters."
  if (trimmed.split(/\s+/).some((w) => w.length >= 20)) return "Each word must be under 20 characters."
  return null
}

function passwordRules(pw: string) {
  return [
    { label: "6+ chars", ok: pw.length >= 6 && pw.length <= 128 },
    { label: "uppercase", ok: /[A-Z]/.test(pw) },
    { label: "number", ok: /\d/.test(pw) },
  ]
}

export default function SignupPage() {
  const [step, setStep] = useState(0)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [bio, setBio] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { signup, user, authDisabled } = useAuth()
  const router = useRouter()

  useEffect(() => {
    // In no-auth mode there is nothing to sign up for: go straight to the dashboard
    if (user || authDisabled) {
      router.push("/dashboard")
    }
  }, [user, authDisabled, router])

  // Move focus to the new field whenever the step changes
  useEffect(() => {
    if (step < FINISHED) inputRef.current?.focus()
  }, [step])

  const first = name.trim().split(/\s+/)[0] || "you"
  const rules = passwordRules(password)
  const passwordOk = rules.every((r) => r.ok)
  const passwordClash = step === 2 && password.length > 0 && !passwordOk
  const stepValid = [
    name.trim().length > 0 && !nameError(name),
    EMAIL_RE.test(email.trim()),
    passwordOk,
    bio.length <= 255,
  ]

  const createAccount = async (about: string) => {
    setError("")
    setLoading(true)
    setStep(FINISHED)
    try {
      await signup(email.trim(), password, name.trim(), about.trim() || undefined)
      router.push("/dashboard")
    } catch (err) {
      const message = getErrorMessage(err, "Couldn't create your account. Try again.")
      if (/already registered/i.test(message)) {
        setStep(1)
        setError("That email already has an account. Use another one or log in.")
      } else {
        // Specific reason from the server (invalid field, no connection, server down…)
        setStep(3)
        setError(message)
      }
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || step >= FINISHED || !stepValid[step]) return
    setError("")
    if (step === STEPS - 1) createAccount(bio)
    else setStep(step + 1)
  }

  const skipAbout = () => {
    setBio("")
    createAccount("")
  }

  const statuses = [
    "placing you on Monday…",
    "Tuesday is next…",
    passwordClash ? "password clashes · fix it to place" : "Wednesday, locked & loaded…",
    "one free slot left…",
    "schedule ready · 0 conflicts",
  ]
  const tone: StatusTone = step === FINISHED ? "ok" : passwordClash ? "error" : "busy"

  const headings = [
    { title: "First, what should", accent: "we call you?", hint: "It goes on Monday morning, your first block of the week." },
    { title: `Nice to meet you, ${first}.`, accent: "Where do we reach you?", hint: "Your university email works best. That’s Tuesday sorted." },
    { title: "Lock it in", accent: "with a password.", hint: "A weak one clashes. Watch Wednesday until it fits." },
    { title: "Last one, and", accent: "it’s an elective.", hint: "A line about you: career, semester, anything. Skip it if you like." },
    { title: "Schedule ready,", accent: "zero conflicts.", hint: "Creating your account…" },
  ]
  const h = headings[step]

  const fieldClass = "h-12 bg-card text-base"

  return (
    <AuthLayout
      preview={
        <WeekPreview
          mode="signup"
          step={step}
          passwordClash={passwordClash}
          aboutFilled={bio.trim().length > 0}
          status={statuses[step]}
          tone={tone}
        />
      }
    >
      <AuthSwitch active="signup" />

      <div className="flex items-center gap-2.5">
        {Array.from({ length: STEPS }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={cn(
              "h-2 rounded-full transition-all duration-300",
              i === step ? "w-7 bg-primary" : "w-2",
              i < step ? "bg-chart-3" : i > step && "bg-border",
            )}
          />
        ))}
        <span className="font-mono text-xs text-muted-foreground" aria-live="polite">
          {step === FINISHED ? "done" : `step ${step + 1} of ${STEPS}`}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <AuthHeading title={h.title} accent={h.accent} accentClassName={step === FINISHED ? "text-chart-3" : "text-primary"} />
        <p className="text-base text-muted-foreground">{h.hint}</p>
      </div>

      {error && (
        <div role="alert" className="flex max-w-md items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle size={16} aria-hidden="true" className="shrink-0" />
          {error}
        </div>
      )}

      {step === FINISHED ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader size={16} className="animate-spin" aria-hidden="true" />
          Setting up your week…
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex max-w-md flex-col gap-4" noValidate>
          {step === 0 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="signup-name">Your name</Label>
              <Input
                ref={inputRef}
                id="signup-name"
                autoComplete="name"
                placeholder="María Gómez"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!nameError(name)}
                aria-describedby="signup-name-error"
                className={fieldClass}
              />
              <p id="signup-name-error" className="min-h-5 text-sm text-destructive">{nameError(name)}</p>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="signup-email">Email</Label>
              <Input
                ref={inputRef}
                id="signup-email"
                type="email"
                autoComplete="email"
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={fieldClass}
              />
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="signup-password">Password</Label>
                <Input
                  ref={inputRef}
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={passwordClash}
                  aria-describedby="signup-password-rules"
                  className={fieldClass}
                />
              </div>
              <ul id="signup-password-rules" aria-label="Password requirements" className="flex flex-wrap gap-2">
                {rules.map((r) => (
                  <li
                    key={r.label}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-medium",
                      r.ok
                        ? "bg-chart-3/15 text-foreground"
                        : password
                          ? "bg-destructive/10 text-destructive"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    {r.ok ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : <X size={12} strokeWidth={3} aria-hidden="true" />}
                    {r.label}
                    <span className="sr-only">{r.ok ? "(met)" : "(missing)"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="signup-bio">
                About you <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                ref={inputRef}
                id="signup-bio"
                placeholder="Systems Engineering, 4th semester"
                maxLength={255}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className={fieldClass}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {step > 0 && (
              <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => { setError(""); setStep(step - 1) }}>
                Back
              </Button>
            )}
            <Button type="submit" size="lg" disabled={!stepValid[step]} className="h-12 gap-2 px-6 text-base font-semibold">
              {step === STEPS - 1 ? "Finish my week" : "Drop it in"}
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
            {step === 3 && (
              <Button type="button" variant="ghost" size="lg" className="h-12 text-primary" onClick={skipAbout}>
                Skip
              </Button>
            )}
          </div>
        </form>
      )}

      <p className="text-sm text-muted-foreground">
        Already have a week?{" "}
        <Link href="/login" className="font-semibold text-primary hover:text-primary/80">
          Log in
        </Link>
      </p>
    </AuthLayout>
  )
}
