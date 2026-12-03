"use client"

import React, { useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, FileSpreadsheet, Clock, ArrowLeft, Save, Share2, RefreshCw, Loader, MapPin, CalendarDays, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog"
import { Eyebrow } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { MiniWeek } from "@/components/app/mini-week"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { useMediaQuery } from "@/lib/use-media-query"
import { abbreviate, blockStyle, columnRuns, courseColor, dayIndex, fmtTime, hourOf, matchCourse, subjectColorIndex, tint } from "@/lib/schedule"
import { cn } from "@/lib/utils"

interface CourseSchedule {
  day: string
  start_time: string
  end_time: string
  location?: string
}

export interface CourseInfo {
  subject: string
  code: number
  teacher_name: string
  schedules: CourseSchedule[]
}

export interface ScheduleResponse {
  schedule_number: number
  courses: CourseInfo[]
  schedule_matrix: string[][]
  hour_labels: string[]
  day_labels: string[]
}

interface ScheduleDisplayProps {
  schedules: ScheduleResponse[]
  onBack: () => void
  onGenerateMore?: () => void
  /** A "generate more" request is running. */
  generatingMore?: boolean
  /** Error from the parent (e.g. generate more failed). */
  error?: string
  /** Eyebrow text, e.g. the saved schedule's name or who shared it. */
  context?: React.ReactNode
  /** Extra line under the title (e.g. the share message). */
  note?: React.ReactNode
  backLabel?: string
}

interface ClassDetail {
  subject: string
  course: CourseInfo | null
  color: string
  day: string
  startHour: number
  endHour: number
}

// Day names as the backend sends them → English display names (kept for the Excel export)
const DAY_DISPLAY_MAP: Record<string, string> = {
  Monday: "Monday",
  Tuesday: "Tuesday",
  Wednesday: "Wednesday",
  Thursday: "Thursday",
  Friday: "Friday",
  Saturday: "Saturday",
}

export function ScheduleDisplay({
  schedules,
  onBack,
  onGenerateMore,
  generatingMore = false,
  error,
  context,
  note,
  backLabel = "Back",
}: ScheduleDisplayProps) {
  const [currentScheduleIndex, setCurrentScheduleIndex] = useState(0)
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null)
  // Class tapped below lg: its details open in a dialog (the legend is below the fold there)
  const [detail, setDetail] = useState<ClassDetail | null>(null)
  // Phones hide days without classes; below lg a tap opens the details dialog
  const isPhone = useMediaQuery("(max-width: 639px)")
  const belowLg = useMediaQuery("(max-width: 1023px)")

  // ── State: save schedule ───────────────────────────────────────────────
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [saveName, setSaveName] = useState("")
  const [saveLoading, setSaveLoading] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [saveSuccess, setSaveSuccess] = useState(false)

  // ── State: share schedule ─────────────────────────────────────────────
  const [shareDialogOpen, setShareDialogOpen] = useState(false)
  const [shareEmail, setShareEmail] = useState("")
  const [shareMessage, setShareMessage] = useState("")
  const [shareLoading, setShareLoading] = useState(false)
  const [shareError, setShareError] = useState("")
  const [shareSuccess, setShareSuccess] = useState(false)

  // Stable colors across options: "Calculus" keeps its color while paging
  const colorIndex = useMemo(() => subjectColorIndex(schedules), [schedules])
  const colorOfSubject = (subject: string) => courseColor(colorIndex.get(subject) ?? 0)

  const total = schedules.length
  const goTo = (index: number) => {
    setCurrentScheduleIndex(((index % total) + total) % total)
    setSelectedSubject(null)
  }

  // ←/→ page through options (not while typing or with a dialog open)
  useEffect(() => {
    if (total < 2) return
    const onKey = (e: KeyboardEvent) => {
      if (saveDialogOpen || shareDialogOpen || detail || e.altKey || e.ctrlKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return
      if (e.key === "ArrowRight") setCurrentScheduleIndex((i) => (i + 1) % total)
      else if (e.key === "ArrowLeft") setCurrentScheduleIndex((i) => (i - 1 + total) % total)
      else return
      setSelectedSubject(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [total, saveDialogOpen, shareDialogOpen, detail])

  if (total === 0) return null

  // Clamp: the list can shrink (e.g. parent replaces it)
  const currentSchedule = schedules[Math.min(currentScheduleIndex, total - 1)]
  const { schedule_matrix, hour_labels, day_labels, courses } = currentSchedule

  const invalidShape =
    !Array.isArray(schedule_matrix) ||
    !Array.isArray(hour_labels) ||
    !Array.isArray(day_labels) ||
    !Array.isArray(courses)

  if (invalidShape) {
    return (
      <Notice>
        <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        This schedule has an invalid structure. Go back and try again.
      </Notice>
    )
  }

  // Map: course name → index (Excel colors)
  const subjectIndexMap = new Map<string, number>()
  courses.forEach((course, idx) => {
    subjectIndexMap.set(course.subject, idx)
  })

  const getCourseInfo = (cellContent: string): CourseInfo | null => matchCourse(cellContent, courses)

  // ── Export to Excel ──────────────────────────────────────────────────────
  const getSubjectHexColor = (subject: string): string => {
    const EXCEL_COLORS = ['#C7D2FE', '#A7F3D0', '#FDE68A', '#BAE6FD', '#FECDD3']
    const idx = subjectIndexMap.get(subject) ?? 0
    return EXCEL_COLORS[idx % EXCEL_COLORS.length]
  }

  const exportToExcel = () => {
    let html = `
      <html xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head>
        <meta charset="UTF-8">
        <style>
          table { border-collapse: collapse; width: 100%; font-family: Arial, sans-serif; }
          th, td { border: 1px solid #CBD5E1; padding: 8px 12px; text-align: center; font-size: 12px; }
          th { background: #4F46E5; color: #fff; font-weight: 600; }
          td.hour { font-weight: 600; color: #374151; background: #F3F4F6; }
          td.empty { background: #FAFAFA; color: #9CA3AF; }
        </style>
      </head>
      <body>
        <h2 style="font-family:Arial;color:#111827;">Schedule — Option ${currentSchedule.schedule_number}</h2>
        <table>
          <thead>
            <tr>
              <th>Hour</th>
              ${day_labels.map(d => `<th>${DAY_DISPLAY_MAP[d] ?? d}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
    `

    schedule_matrix.forEach((row, rowIdx) => {
      html += "<tr>"
      html += `<td class="hour">${hour_labels[rowIdx]}</td>`
      row.forEach((cell) => {
        const course = getCourseInfo(cell)
        if (!cell || cell === "") {
          html += `<td class="empty">—</td>`
        } else {
          const bg = course ? getSubjectHexColor(course.subject) : "#EEF2FF"
          html += `<td style="background:${bg}">${cell}</td>`
        }
      })
      html += "</tr>"
    })

    html += `
          </tbody>
        </table>
        <br>
        <h3 style="font-family:Arial;color:#111827;">Course details</h3>
        <table>
          <thead>
            <tr><th>Course</th><th>Code</th><th>Professor</th><th>Location</th></tr>
          </thead>
          <tbody>
            ${courses.map(c => `
              <tr>
                <td>${c.subject}</td>
                <td>${c.code}</td>
                <td>${c.teacher_name}</td>
                <td>${c.schedules.map(s => s.location).filter(Boolean).join(' / ')}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </body></html>
    `

    const blob = new Blob([html], { type: "application/vnd.ms-excel" })
    const url  = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href     = url
    link.download = `Schedule_Option_${currentSchedule.schedule_number}.xls`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // ── Save schedule ───────────────────────────────────────────────────────
  const handleSaveSchedule = async () => {
    if (!saveName.trim()) {
      setSaveError("Enter a name for the schedule")
      return
    }
    setSaveLoading(true)
    setSaveError("")
    try {
      const response = await fetch(getApiUrl("/saved-schedules"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify({
          name: saveName.trim(),
          schedule_data: currentSchedule,
        }),
      })
      if (!response.ok) {
        setSaveError(await apiErrorMessage(response, "Couldn't save the schedule."))
        return
      }
      setSaveSuccess(true)
      setTimeout(() => {
        setSaveDialogOpen(false)
        setSaveSuccess(false)
        setSaveName("")
      }, 1200)
    } catch (err) {
      setSaveError(getErrorMessage(err, "Couldn't save the schedule."))
    } finally {
      setSaveLoading(false)
    }
  }

  // ── Share schedule ─────────────────────────────────────────────────────
  const handleShareSchedule = async () => {
    if (!shareEmail.trim()) {
      setShareError("Enter the recipient's email address")
      return
    }
    setShareLoading(true)
    setShareError("")
    try {
      const response = await fetch(getApiUrl("/shared-schedules"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify({
          recipient_email: shareEmail.trim(),
          schedule_data: currentSchedule,
          message: shareMessage.trim() || null,
        }),
      })
      if (!response.ok) {
        // 404/400 carry the backend's reason (unknown recipient, sharing with yourself)
        setShareError(await apiErrorMessage(response, "Couldn't share the schedule."))
        return
      }
      setShareSuccess(true)
      setTimeout(() => {
        setShareDialogOpen(false)
        setShareSuccess(false)
        setShareEmail("")
        setShareMessage("")
      }, 1200)
    } catch (err) {
      setShareError(getErrorMessage(err, "Couldn't share the schedule."))
    } finally {
      setShareLoading(false)
    }
  }

  // ── Summary ──────────────────────────────────────────────────────────
  const allSlots = courses.flatMap((c) => c.schedules)
  const uniqueDays = new Set(allSlots.map((s) => s.day.toLowerCase())).size
  const allTimes = allSlots.flatMap((s) => [fmtTime(s.start_time), fmtTime(s.end_time)])
  const earliestTime = allTimes.length > 0 ? allTimes.reduce((a, b) => (a < b ? a : b)) : null
  const latestTime = allTimes.length > 0 ? allTimes.reduce((a, b) => (a > b ? a : b)) : null

  const runs = columnRuns(schedule_matrix)
  const busyCols = new Set(runs.map((r) => r.col))
  // Only draw the hours this option uses (first class → last class); empty options keep every hour
  const firstRow = runs.length > 0 ? Math.min(...runs.map((r) => r.start)) : 0
  const lastRow = runs.length > 0 ? Math.max(...runs.map((r) => r.start + r.length)) : hour_labels.length
  const visibleRows = hour_labels.slice(firstRow, lastRow)
  // On phones, days without classes give their width to the others
  const visibleCols = day_labels
    .map((_, c) => c)
    .filter((c) => !isPhone || busyCols.size === 0 || busyCols.has(c))
  const colPosition = new Map(visibleCols.map((c, i) => [c, i + 2]))
  const optionNumber = Math.min(currentScheduleIndex, total - 1) + 1

  const openSave = () => { setSaveDialogOpen(true); setSaveName(""); setSaveError(""); setSaveSuccess(false) }
  const openShare = () => { setShareDialogOpen(true); setShareEmail(""); setShareMessage(""); setShareError(""); setShareSuccess(false) }
  const toggleSubject = (subject: string) => setSelectedSubject((s) => (s === subject ? null : subject))

  return (
    <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 gap-1.5 text-muted-foreground hover:text-foreground">
          <ArrowLeft size={15} aria-hidden="true" />
          {backLabel}
        </Button>

        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <Eyebrow className="max-w-[60vw] truncate sm:max-w-md">{context ?? "Generated schedules"}</Eyebrow>
            <h1 className="flex items-baseline gap-2 text-2xl font-extrabold tracking-tight text-foreground">
              Option {optionNumber}
              {total > 1 && <span className="font-mono text-sm font-medium text-muted-foreground">of {total}</span>}
            </h1>
          </div>
          {total > 1 && (
            <div className="flex items-center gap-1" role="group" aria-label="Browse options">
              <Button variant="outline" size="icon" onClick={() => goTo(currentScheduleIndex - 1)} aria-label="Previous option" title="Previous (←)">
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <Button variant="outline" size="icon" onClick={() => goTo(currentScheduleIndex + 1)} aria-label="Next option" title="Next (→)">
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1">
            <CalendarDays size={12} aria-hidden="true" />
            {uniqueDays} {uniqueDays === 1 ? "day" : "days"}
          </span>
          {earliestTime && latestTime && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1">
              <Clock size={12} aria-hidden="true" />
              {earliestTime}–{latestTime}
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {onGenerateMore && (
            <Button variant="ghost" size="sm" onClick={onGenerateMore} disabled={generatingMore} className="gap-1.5" title="Generate more options">
              {generatingMore ? <Loader size={15} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
              <span className="hidden xl:inline">More options</span>
              <span className="sr-only xl:hidden">Generate more options</span>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={exportToExcel} className="gap-1.5" title="Export to Excel">
            <FileSpreadsheet size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Excel</span>
            <span className="sr-only sm:hidden">Export to Excel</span>
          </Button>
          <Button variant="outline" size="sm" onClick={openShare} className="gap-1.5" title="Share with another user">
            <Share2 size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Share</span>
            <span className="sr-only sm:hidden">Share</span>
          </Button>
          <Button size="sm" onClick={openSave} className="gap-1.5 px-4 font-semibold">
            <Save size={15} aria-hidden="true" />
            Save
          </Button>
        </div>
      </div>

      {note && <p className="-mt-2 text-sm text-muted-foreground">{note}</p>}

      {error && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </Notice>
      )}

      <div className="grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        {/* ── Week ── */}
        <Panel bodyClassName="flex flex-col p-2 sm:p-4 lg:overflow-auto">
          <div
            role="group"
            aria-label={`Week view of option ${optionNumber}`}
            className="grid flex-1 gap-x-1 [--row-min:3.5rem] sm:[--row-min:2.75rem]"
            style={{
              gridTemplateColumns: `2.25rem repeat(${visibleCols.length}, minmax(0, 1fr))`,
              gridTemplateRows: `auto repeat(${visibleRows.length}, minmax(var(--row-min), 1fr))`,
            }}
          >
            <span aria-hidden="true" />
            {visibleCols.map((c) => day_labels[c]).map((day, i) => (
              <span
                key={day}
                className={cn(
                  "pb-2 text-center font-mono text-xs",
                  busyCols.has(visibleCols[i]) ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                <span className="sm:hidden">{(DAY_DISPLAY_MAP[day] ?? day).slice(0, 3)}</span>
                <span className="hidden sm:inline">{DAY_DISPLAY_MAP[day] ?? day}</span>
              </span>
            ))}

            {/* Hour labels and grid lines */}
            {visibleRows.map((label, r) => (
              <React.Fragment key={`h-${r}`}>
                <span
                  aria-hidden="true"
                  className="-translate-y-1.5 pr-1 text-right font-mono text-xs leading-none text-muted-foreground"
                  style={{ gridRow: r + 2, gridColumn: 1 }}
                >
                  {label}
                </span>
                {visibleCols.map((c, i) => (
                  <span
                    key={`l-${r}-${c}`}
                    aria-hidden="true"
                    className="border-t border-border/50"
                    style={{ gridRow: r + 2, gridColumn: i + 2 }}
                  />
                ))}
              </React.Fragment>
            ))}

            {/* Class blocks: one per run of consecutive hours */}
            {runs.map((run) => {
              const column = colPosition.get(run.col)
              if (column === undefined) return null
              const course = getCourseInfo(run.cell)
              const subject = course?.subject ?? run.cell
              const color = colorOfSubject(subject)
              const startHour = hourOf(hour_labels[run.start] ?? "") || 7 + run.start
              const endHour = startHour + run.length
              const slot = course?.schedules.find(
                (s) => dayIndex(s.day) === run.col && hourOf(fmtTime(s.start_time)) === startHour,
              )
              const location = slot?.location ?? course?.schedules[0]?.location
              const selected = selectedSubject === subject
              const dimmed = selectedSubject !== null && !selected
              return (
                <button
                  key={`${run.col}-${run.start}`}
                  type="button"
                  onClick={() => {
                    if (!belowLg) return toggleSubject(subject)
                    setSelectedSubject(subject)
                    setDetail({ subject, course, color, day: day_labels[run.col], startHour, endHour })
                  }}
                  aria-pressed={selected}
                  aria-haspopup={belowLg ? "dialog" : undefined}
                  aria-label={`${subject}, ${DAY_DISPLAY_MAP[day_labels[run.col]] ?? day_labels[run.col]} ${startHour}:00 to ${endHour}:00${location ? `, ${location}` : ""}`}
                  title={[subject, course ? `Code ${course.code} · ${course.teacher_name}` : null, location].filter(Boolean).join("\n")}
                  className={cn(
                    "@container relative z-10 m-[2px] flex min-w-0 flex-col items-start overflow-hidden rounded-md p-1 text-left shadow-sm transition-[opacity,box-shadow] sm:p-2",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected && "ring-2 ring-primary",
                    dimmed && "opacity-40",
                  )}
                  style={{ ...blockStyle(color, selected ? 34 : 24), gridRow: `${run.start - firstRow + 2} / span ${run.length}`, gridColumn: column }}
                >
                  {/* What a block shows depends on its own width (container queries), not the viewport:
                      narrow → abbreviation + "13–15"; wider → full name + "13:00–15:00"; wide → + room */}
                  <span aria-hidden="true" className="font-mono text-[0.6875rem] font-bold leading-tight text-foreground @min-[4.5rem]:hidden">
                    {abbreviate(subject)}
                  </span>
                  <span aria-hidden="true" className="hidden max-w-full text-xs font-semibold leading-tight text-foreground [overflow-wrap:anywhere] @min-[4.5rem]:line-clamp-3 sm:text-[0.8125rem]">
                    {subject}
                  </span>
                  <span aria-hidden="true" className="mt-0.5 font-mono text-[0.625rem] leading-tight text-muted-foreground @min-[4.5rem]:text-[0.6875rem]">
                    <span className="@min-[6rem]:hidden">{startHour}–{endHour}</span>
                    <span className="hidden @min-[6rem]:inline">{startHour}:00–{endHour}:00</span>
                  </span>
                  {location && run.length > 1 && (
                    <span aria-hidden="true" className="mt-auto hidden max-w-full truncate text-[0.6875rem] text-muted-foreground @min-[7rem]:block">{location}</span>
                  )}
                </button>
              )
            })}
          </div>
        </Panel>

        {/* ── Side: legend + all options ── */}
        <aside className="flex flex-col gap-4 lg:min-h-0">
          <Panel
            title="Courses"
            meta={courses.length}
            description={belowLg ? "Tap a class in the week to see its details." : "Tap a course or a class to highlight it."}
            className="lg:min-h-0 lg:flex-1"
            bodyClassName="flex flex-col gap-1.5 p-2 lg:overflow-y-auto"
          >
            {courses.map((course) => {
              const color = colorOfSubject(course.subject)
              const selected = selectedSubject === course.subject
              return (
                <button
                  key={`${course.subject}-${course.code}`}
                  type="button"
                  onClick={() => toggleSubject(course.subject)}
                  aria-pressed={selected}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected ? "border-primary/60" : "border-transparent hover:border-border",
                  )}
                  style={{ background: tint(color, selected ? 18 : 9), borderLeft: `3px solid ${color}` }}
                >
                  <span className="flex items-baseline gap-2 text-sm font-semibold leading-snug text-foreground">
                    <span aria-hidden="true" className="font-mono text-[0.6875rem] font-bold sm:hidden" style={{ color }}>
                      {abbreviate(course.subject)}
                    </span>
                    {course.subject}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold" style={{ background: tint(color, 30), color: "var(--foreground)" }}>
                      {course.code}
                    </span>
                    <span className="truncate">{course.teacher_name}</span>
                  </span>
                  <span className="flex flex-col gap-0.5 font-mono text-[0.6875rem] text-muted-foreground">
                    {course.schedules.map((s, i) => (
                      <span key={i} className="flex min-w-0 items-center gap-1">
                        <span className="shrink-0">{(DAY_DISPLAY_MAP[s.day] ?? s.day).slice(0, 3)} {fmtTime(s.start_time)}–{fmtTime(s.end_time)}</span>
                        {s.location && (
                          <span className="flex min-w-0 items-center gap-0.5 font-sans">
                            <MapPin size={10} aria-hidden="true" className="shrink-0" />
                            <span className="truncate">{s.location}</span>
                          </span>
                        )}
                      </span>
                    ))}
                  </span>
                </button>
              )
            })}
          </Panel>

          {total > 1 && (
            <Panel
              title="All options"
              meta={total}
              className="lg:max-h-[42%]"
              bodyClassName="p-2.5 lg:overflow-y-auto"
            >
              <ol className="grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-4">
                {schedules.map((option, k) => {
                  const current = k === optionNumber - 1
                  const optCourses = Array.isArray(option.courses) ? option.courses : []
                  return (
                    <li key={k}>
                      <button
                        type="button"
                        onClick={() => goTo(k)}
                        aria-label={`Option ${k + 1}`}
                        aria-current={current ? "true" : undefined}
                        className={cn(
                          "flex w-full flex-col gap-1 rounded-lg border p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          current ? "border-primary bg-primary/10" : "border-border hover:border-primary/50",
                        )}
                      >
                        <MiniWeek
                          matrix={Array.isArray(option.schedule_matrix) ? option.schedule_matrix : []}
                          colorOf={(cell) => {
                            const c = matchCourse(cell, optCourses)
                            return colorOfSubject(c?.subject ?? cell)
                          }}
                          className="p-0.5"
                        />
                        <span className={cn("font-mono text-[0.625rem]", current ? "font-semibold text-primary" : "text-muted-foreground")}>
                          #{k + 1}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </Panel>
          )}
        </aside>
      </div>

      {/* ── Dialog: class details (below lg) ── */}
      <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null) }}>
        <DialogContent className="max-w-sm">
          {detail && (
            <>
              <DialogHeader className="text-left">
                <div aria-hidden="true" className="h-1 w-10 rounded-full" style={{ background: detail.color }} />
                <DialogTitle className="text-lg leading-snug">{detail.subject}</DialogTitle>
                <DialogDescription>
                  {DAY_DISPLAY_MAP[detail.day] ?? detail.day} · {detail.startHour}:00–{detail.endHour}:00
                </DialogDescription>
              </DialogHeader>
              {detail.course && (
                <div className="flex flex-col gap-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold" style={{ background: tint(detail.color, 30) }}>
                      {detail.course.code}
                    </span>
                    <span className="min-w-0 text-foreground">{detail.course.teacher_name}</span>
                  </div>
                  <ul className="flex flex-col gap-1.5" aria-label="Sessions">
                    {detail.course.schedules.map((s, i) => {
                      const current =
                        dayIndex(s.day) === dayIndex(detail.day) && hourOf(fmtTime(s.start_time)) === detail.startHour
                      return (
                        <li
                          key={i}
                          aria-current={current ? "true" : undefined}
                          className={cn(
                            "flex flex-col gap-0.5 rounded-lg border px-3 py-2",
                            current ? "border-primary/60 bg-primary/5" : "border-border",
                          )}
                        >
                          <span className="font-mono text-xs text-foreground">
                            {DAY_DISPLAY_MAP[s.day] ?? s.day} {fmtTime(s.start_time)}–{fmtTime(s.end_time)}
                          </span>
                          {s.location && (
                            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                              <MapPin size={12} aria-hidden="true" className="shrink-0" />
                              <span className="min-w-0 [overflow-wrap:anywhere]">{s.location}</span>
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Save schedule ── */}
      <Dialog open={saveDialogOpen} onOpenChange={(open) => { setSaveDialogOpen(open); if (!open) { setSaveError(""); setSaveSuccess(false) } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Save schedule</DialogTitle>
            <DialogDescription>
              Enter a name to identify this schedule in your profile.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="save-name">Name</Label>
              <Input
                id="save-name"
                placeholder="e.g. Semester 1 Schedule"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleSaveSchedule() }}
                disabled={saveLoading || saveSuccess}
              />
            </div>
            {saveError && (
              <p className="text-sm text-destructive">{saveError}</p>
            )}
            {saveSuccess && (
              <p className="text-sm text-primary">Schedule saved successfully!</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveDialogOpen(false)} disabled={saveLoading} className="hover:bg-primary/10 hover:text-primary">
              Cancel
            </Button>
            <Button onClick={handleSaveSchedule} disabled={saveLoading || saveSuccess} className="bg-primary hover:bg-primary/90 text-primary-foreground">
              {saveLoading ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Share schedule ── */}
      <Dialog open={shareDialogOpen} onOpenChange={(open) => { setShareDialogOpen(open); if (!open) { setShareError(""); setShareSuccess(false) } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Share schedule</DialogTitle>
            <DialogDescription>
              Enter the email of the user you want to share this schedule with.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="share-email">Recipient email</Label>
              <Input
                id="share-email"
                type="email"
                placeholder="user@example.com"
                value={shareEmail}
                onChange={(e) => setShareEmail(e.target.value)}
                disabled={shareLoading || shareSuccess}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="share-message">Message (optional)</Label>
              <Textarea
                id="share-message"
                placeholder="Write an optional message…"
                value={shareMessage}
                onChange={(e) => setShareMessage(e.target.value)}
                disabled={shareLoading || shareSuccess}
                rows={3}
              />
            </div>
            {shareError && (
              <p className="text-sm text-destructive">{shareError}</p>
            )}
            {shareSuccess && (
              <p className="text-sm text-primary">Schedule shared successfully!</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShareDialogOpen(false)} disabled={shareLoading} className="hover:bg-primary/10 hover:text-primary">
              Cancel
            </Button>
            <Button onClick={handleShareSchedule} disabled={shareLoading || shareSuccess} className="bg-primary hover:bg-primary/90 text-primary-foreground">
              {shareLoading ? "Sending…" : "Share"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  )
}
