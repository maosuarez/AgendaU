"use client"

import type React from "react"
import { Loader, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MiniWeek } from "@/components/app/mini-week"
import type { ScheduleResponse } from "@/components/schedule-display"
import { courseColor, matchCourse, scheduleCreditsSummary, subjectColorIndex } from "@/lib/schedule"

/** A saved or shared schedule: mini week thumbnail, title, details, open + delete. */
export function ScheduleCard({
  schedule,
  title,
  subtitle,
  children,
  onOpen,
  onDelete,
  deleting,
  deleteLabel,
}: {
  schedule: ScheduleResponse
  title: React.ReactNode
  subtitle?: React.ReactNode
  children?: React.ReactNode
  onOpen: () => void
  onDelete: () => void
  deleting: boolean
  deleteLabel: string
}) {
  const courses = Array.isArray(schedule?.courses) ? schedule.courses : []
  const matrix = Array.isArray(schedule?.schedule_matrix) ? schedule.schedule_matrix : []
  const colors = subjectColorIndex([{ courses }])
  const days = new Set(courses.flatMap((c) => c.schedules.flatMap((s) => (s.day ? [s.day.toLowerCase()] : [])))).size
  const creditsSummary = scheduleCreditsSummary(schedule)

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-colors hover:border-primary/50">
      <button
        type="button"
        onClick={onOpen}
        className="flex flex-1 flex-col gap-3 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <MiniWeek
          matrix={matrix}
          colorOf={(cell) => {
            const c = matchCourse(cell, courses)
            return c ? courseColor(colors.get(c.subject) ?? 0) : "var(--primary)"
          }}
          cellClassName="h-2"
          className="w-full border border-border/60 p-1.5"
        />
        <div className="flex min-w-0 flex-col gap-1 px-1">
          <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          <p className="font-mono text-[0.6875rem] text-muted-foreground">
            {courses.length} {courses.length === 1 ? "course" : "courses"}
            {creditsSummary ? ` · ${creditsSummary.label}` : ""} · {days} {days === 1 ? "day" : "days"}
          </p>
          {children}
        </div>
      </button>
      <div className="flex items-center justify-between border-t border-border px-3 py-2">
        {/* Duplicate of the card button for pointer users; kept out of the tab order */}
        <button
          type="button"
          onClick={onOpen}
          tabIndex={-1}
          aria-hidden="true"
          className="rounded-md px-1 text-sm font-semibold text-primary hover:text-primary/80"
        >
          Open week
        </button>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          disabled={deleting}
          onClick={onDelete}
          aria-label={deleteLabel}
          title="Delete"
        >
          {deleting ? <Loader size={15} className="animate-spin" aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
        </Button>
      </div>
    </article>
  )
}
