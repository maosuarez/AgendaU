"use client"

import { useAuth } from "@/app/auth-context"
import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { ScheduleDrop, DEMO_COMBINATIONS } from "@/components/landing/schedule-drop"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { ArrowRight } from "lucide-react"

const STATS = [
  { value: "0", label: "conflicts, ever" },
  { value: String(DEMO_COMBINATIONS.length), label: "valid schedules in this demo" },
  { value: ".xlsx", label: "one-click export" },
]

export default function Home() {
  const { user } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (user) {
      router.push("/dashboard")
    }
  }, [user, router])

  return (
    <>
      <Navbar />
      <main className="min-h-[calc(100vh-3.5rem)] overflow-x-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 pb-24 pt-12 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:px-8 lg:pt-16">

          {/* Value proposition */}
          <div>
            <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
              <span aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
              Schedule generator for students
            </span>

            <h1 className="mt-5 text-5xl font-extrabold leading-[1.02] tracking-tight text-foreground sm:text-6xl lg:text-[4.25rem]">
              Your classes,
              <span className="block text-primary">already in place.</span>
            </h1>

            <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
              Pick your courses, professors and free hours. AgendaU drops every
              section into your week, rejects every clash, and keeps only the
              schedules that fit.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/signup">
                <Button size="lg" className="w-full gap-2 px-6 sm:w-auto">
                  Build my schedule
                  <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="outline" className="w-full px-6 sm:w-auto">
                  Log in
                </Button>
              </Link>
            </div>

            <dl className="mt-11 flex flex-wrap gap-x-8 gap-y-4 border-t border-border pt-7">
              {STATS.map((s) => (
                <div key={s.label} className="flex flex-col-reverse">
                  <dt className="text-sm text-muted-foreground">{s.label}</dt>
                  <dd className="text-2xl font-bold tracking-tight text-foreground">{s.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* The DNA: classes moving into a calendar */}
          <ScheduleDrop className="mx-auto w-full max-w-xl lg:max-w-none" />
        </div>
      </main>
    </>
  )
}
