"use client"

import type { CSSProperties } from "react"
import { Check, Minus, X } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Decorative week (Mon–Sat × 7–14) shown beside the login and signup forms.
 * Signup: every completed wizard step drops a minimal block (icon + fixed label) into the week.
 * Blocks never show user-typed text, so long names or emails cannot overflow them.
 * See openspec change redesign-auth-pages.
 */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const HOURS = Array.from({ length: 8 }, (_, i) => 7 + i)
const FIRST_HOUR = 7
const ROWS = HOURS.length

type Slot = { day: number; hour: number; length: number }

/** Where each signup step lands: name, email, password, about. */
const STEP_SLOTS: { slot: Slot; color: string; label: string }[] = [
  { slot: { day: 0, hour: 8, length: 2 }, color: "var(--chart-1)", label: "Name" },
  { slot: { day: 1, hour: 10, length: 2 }, color: "var(--chart-2)", label: "Email" },
  { slot: { day: 2, hour: 7, length: 2 }, color: "var(--chart-3)", label: "Locked" },
  { slot: { day: 3, hour: 11, length: 2 }, color: "var(--chart-4)", label: "About" },
]

/** A dimmed sample week for the login page. */
const SAMPLE_WEEK: { slot: Slot; color: string }[] = [
  { slot: { day: 0, hour: 7, length: 2 }, color: "var(--chart-1)" },
  { slot: { day: 2, hour: 7, length: 2 }, color: "var(--chart-1)" },
  { slot: { day: 1, hour: 10, length: 2 }, color: "var(--chart-2)" },
  { slot: { day: 3, hour: 10, length: 2 }, color: "var(--chart-2)" },
  { slot: { day: 4, hour: 8, length: 3 }, color: "var(--chart-3)" },
  { slot: { day: 5, hour: 12, length: 2 }, color: "var(--chart-4)" },
]

function position({ day, hour, length }: Slot): CSSProperties {
  return {
    left: `calc(${(day * 100) / 6}% + 3px)`,
    width: `calc(${100 / 6}% - 6px)`,
    top: `calc(${((hour - FIRST_HOUR) * 100) / ROWS}% + 2px)`,
    height: `calc(${(length * 100) / ROWS}% - 4px)`,
  }
}

const tint = (color: string, pct = 22) => `color-mix(in oklab, ${color} ${pct}%, var(--card))`

type BlockProps = {
  slot: Slot
  color: string
  label: string
  icon: "check" | "clash" | "free"
  className?: string
}

function Block({ slot, color, label, icon, className }: BlockProps) {
  const Icon = icon === "check" ? Check : icon === "clash" ? X : Minus
  return (
    <div
      style={{ ...position(slot), background: tint(color), borderLeft: `3px solid ${color}` }}
      className={cn(
        "absolute flex flex-col items-center justify-center gap-1.5 rounded-lg shadow-md",
        className,
      )}
    >
      <span
        className="flex size-[22px] items-center justify-center rounded-full"
        style={{ background: color, color: "var(--card)" }}
      >
        <Icon size={13} strokeWidth={3} />
      </span>
      <span className="font-mono text-[0.6875rem] font-semibold text-foreground">{label}</span>
    </div>
  )
}

export type StatusTone = "busy" | "ok" | "error"

type WeekPreviewProps =
  | { mode: "login"; status: string; tone: StatusTone; className?: string }
  | {
      mode: "signup"
      /** Current wizard step, 0–3; 4 = finished. */
      step: number
      /** The password step has input that does not pass the strength rule yet. */
      passwordClash: boolean
      /** The optional "about you" step was filled in (vs skipped). */
      aboutFilled: boolean
      status: string
      tone: StatusTone
      className?: string
    }

export function WeekPreview(props: WeekPreviewProps) {
  const toneColor =
    props.tone === "ok" ? "var(--chart-3)" : props.tone === "error" ? "var(--destructive)" : "var(--chart-4)"

  return (
    <div aria-hidden="true" className={cn("relative", props.className)}>
      <div
        className="absolute -inset-[8%] -z-10 blur-3xl"
        style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--primary) 18%, transparent), transparent)" }}
      />

      <div className="rounded-2xl border border-border bg-card p-3.5 shadow-2xl">
        <div className="grid grid-cols-[38px_repeat(6,1fr)] pb-2 font-mono text-[0.6875rem] text-muted-foreground">
          <span />
          {DAYS.map((d) => (
            <span key={d} className="text-center">{d}</span>
          ))}
        </div>

        <div className="grid h-[440px] grid-cols-[38px_1fr]">
          <div className="grid grid-rows-[repeat(8,1fr)] font-mono text-[0.625rem] text-muted-foreground">
            {HOURS.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>

          <div className="relative grid grid-cols-6 grid-rows-[repeat(8,1fr)] border-l border-t border-border/60">
            {Array.from({ length: 6 * ROWS }, (_, i) => (
              <div key={i} className="border-b border-r border-border/60" />
            ))}

            {props.mode === "login" &&
              SAMPLE_WEEK.map(({ slot, color }, i) => (
                <div
                  key={i}
                  className="absolute rounded-lg opacity-55"
                  style={{ ...position(slot), background: tint(color), borderLeft: `3px solid ${color}` }}
                />
              ))}

            {props.mode === "signup" &&
              STEP_SLOTS.map(({ slot, color, label }, i) => {
                const { step, passwordClash, aboutFilled } = props
                // Current step: a dashed target, or the clash block while the password fails
                if (i === step) {
                  if (i === 2 && passwordClash) {
                    return (
                      <Block
                        key={`clash-${i}`}
                        slot={slot}
                        color="var(--destructive)"
                        label="Clash"
                        icon="clash"
                        className="auth-block-clash"
                      />
                    )
                  }
                  return (
                    <div
                      key={`ghost-${i}`}
                      className="absolute flex items-center justify-center rounded-lg border-2 border-dashed font-mono text-[0.625rem]"
                      style={{ ...position(slot), borderColor: `color-mix(in oklab, ${color} 55%, transparent)`, color: "var(--muted-foreground)" }}
                    >
                      {i === 3 ? "elective" : "drop here"}
                    </div>
                  )
                }
                if (i > step) return null
                if (i === 3 && !aboutFilled) {
                  return <Block key={`b-${i}`} slot={slot} color="var(--muted-foreground)" label="Free" icon="free" className="auth-block-drop" />
                }
                return <Block key={`b-${i}`} slot={slot} color={color} label={label} icon="check" className="auth-block-drop" />
              })}
          </div>
        </div>
      </div>

      <div className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-background px-3.5 py-1.5 font-mono text-xs text-foreground shadow-lg">
        <span className="size-[7px] rounded-full" style={{ background: toneColor, boxShadow: `0 0 10px ${toneColor}` }} />
        {props.status}
      </div>
    </div>
  )
}
