"use client"

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { Eraser, Moon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Panel } from "@/components/app/panel"
import { ALL_HOURS, DAY_KEYS, DAY_NAMES, DAY_SHORT, HOURS } from "@/lib/schedule"
import { cn } from "@/lib/utils"

export type FreeTime = Record<string, number[]>

/** Blocked ("keep free") cell: hatched primary tint with the block's left border. */
const BLOCKED_STYLE = {
  background:
    "repeating-linear-gradient(135deg, color-mix(in oklab, var(--primary) 26%, var(--card)) 0 6px, color-mix(in oklab, var(--primary) 12%, var(--card)) 6px 12px)",
  borderLeft: "3px solid var(--primary)",
}

/**
 * Free time as a week (Monday–Sunday). Shows 7:00–19:00 by default; "All hours"
 * reveals the whole day, since classes can meet at any time.
 * Every cell is a toggle button (keyboard + screen readers). With a mouse you can also
 * drag across cells; the first cell decides whether the drag blocks or unblocks.
 * Day headers toggle the whole day.
 */
export function FreeTimeGrid({
  value,
  onChange,
  className,
}: {
  value: FreeTime
  onChange: Dispatch<SetStateAction<FreeTime>>
  className?: string
}) {
  const drag = useRef<{ block: boolean } | null>(null)
  const skipClick = useRef(false)

  useEffect(() => {
    const end = () => { drag.current = null }
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", end)
    return () => {
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", end)
    }
  }, [])

  const isBlocked = (day: string, hour: number) => value[day]?.includes(hour) ?? false
  const hasOutside = DAY_KEYS.some((d) => (value[d] ?? []).some((h) => !HOURS.includes(h)))
  const [allHours, setAllHours] = useState(hasOutside)
  // Hours blocked outside the default window stay visible
  const showAll = allHours || hasOutside
  const hours = showAll ? ALL_HOURS : HOURS

  const setCell = (day: string, hour: number, block: boolean) => {
    onChange((prev) => {
      const current = prev[day] ?? []
      const has = current.includes(hour)
      if (has === block) return prev
      const next = block ? [...current, hour].sort((a, b) => a - b) : current.filter((h) => h !== hour)
      return { ...prev, [day]: next }
    })
  }

  const toggleDay = (day: string) => {
    const allBlocked = hours.every((h) => isBlocked(day, h))
    onChange((prev) => {
      const outside = (prev[day] ?? []).filter((h) => !hours.includes(h))
      return { ...prev, [day]: allBlocked ? outside : [...outside, ...hours].sort((a, b) => a - b) }
    })
  }

  const total = DAY_KEYS.reduce((n, d) => n + (value[d]?.length ?? 0), 0)

  return (
    <Panel
      title="Free time"
      meta={total > 0 ? `${total} h blocked` : undefined}
      description="Click or drag over the hours you want free of classes."
      actions={
        <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setAllHours((v) => !v)}
          disabled={hasOutside}
          aria-pressed={showAll}
          title={hasOutside ? "Hours outside 7:00–19:00 are blocked" : undefined}
          className="gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <Moon size={14} aria-hidden="true" />
          {showAll ? "7:00–19:00" : "All hours"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange({})}
          disabled={total === 0}
          className="gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <Eraser size={14} aria-hidden="true" />
          Clear
        </Button>
        </div>
      }
      className={className}
      bodyClassName="flex flex-col p-3 sm:p-4 lg:overflow-auto"
    >
      <div
        role="group"
        aria-label="Free time by day and hour"
        className="grid flex-1 select-none gap-1 [--row-min:2.75rem] lg:[--row-min:1.5rem]"
        style={{
          gridTemplateColumns: `2.5rem repeat(${DAY_KEYS.length}, minmax(0, 1fr))`,
          gridTemplateRows: `auto repeat(${hours.length}, minmax(var(--row-min), 1fr))`,
        }}
      >
        <span aria-hidden="true" />
        {DAY_KEYS.map((day, d) => {
          const count = hours.filter((h) => isBlocked(day, h)).length
          const all = count === hours.length
          return (
            <button
              key={day}
              type="button"
              onClick={() => toggleDay(day)}
              aria-label={all ? `Unblock all of ${DAY_NAMES[d]}` : `Keep all of ${DAY_NAMES[d]} free`}
              title={all ? `Unblock ${DAY_NAMES[d]}` : `Keep ${DAY_NAMES[d]} free`}
              className={cn(
                "flex flex-col items-center rounded-md py-1 font-mono text-xs transition-colors sm:text-[0.6875rem] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                count > 0 ? "text-primary" : "text-muted-foreground",
              )}
            >
              <span className="sm:hidden">{DAY_SHORT[d]}</span>
              <span className="hidden sm:inline">{DAY_NAMES[d]}</span>
              <span aria-hidden="true" className={cn("text-[0.6875rem] opacity-80 sm:text-[0.625rem]", count === 0 && "invisible")}>{count}h</span>
            </button>
          )
        })}

        {hours.map((hour) => (
          <div key={hour} className="contents">
            <span aria-hidden="true" className="pr-1 pt-0.5 text-right font-mono text-xs leading-none text-muted-foreground sm:text-[0.6875rem]">
              {hour}:00
            </span>
            {DAY_KEYS.map((day, d) => {
              const blocked = isBlocked(day, hour)
              return (
                <button
                  key={`${day}-${hour}`}
                  type="button"
                  aria-pressed={blocked}
                  aria-label={`${DAY_NAMES[d]} ${hour}:00 to ${hour + 1}:00${blocked ? ", kept free" : ""}`}
                  onPointerDown={(e) => {
                    if (e.pointerType !== "mouse" || e.button !== 0) return
                    drag.current = { block: !blocked }
                    skipClick.current = true
                    setCell(day, hour, !blocked)
                  }}
                  onPointerEnter={() => {
                    if (drag.current) setCell(day, hour, drag.current.block)
                  }}
                  onClick={() => {
                    // The mouse already toggled on pointerdown; keyboard and touch toggle here
                    if (skipClick.current) {
                      skipClick.current = false
                      return
                    }
                    setCell(day, hour, !blocked)
                  }}
                  style={blocked ? BLOCKED_STYLE : undefined}
                  className={cn(
                    "flex items-center justify-center rounded-md font-mono text-[0.625rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    blocked
                      ? "font-semibold text-primary"
                      : "border border-border/60 text-transparent hover:border-primary/50 hover:bg-primary/5 hover:text-muted-foreground",
                  )}
                >
                  <span className="hidden sm:inline">{blocked ? "free" : "+"}</span>
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </Panel>
  )
}
