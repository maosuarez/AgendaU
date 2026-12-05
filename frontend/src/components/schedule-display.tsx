"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, FileSpreadsheet, Clock, ArrowLeft, Save, Share2, RefreshCw, Loader, MapPin, CalendarDays, AlertCircle, Info, BookOpen, CalendarPlus } from "lucide-react"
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
import { MAX_WEEK_COURSES, normalizeSubjectKey, useMyWeek } from "@/lib/my-week"
import { useActiveTerm } from "@/lib/terms"
import { useMediaQuery } from "@/lib/use-media-query"
import {
  abbreviate,
  blockStyle,
  courseColor,
  dateRange,
  fmtTime,
  hhmm,
  matchCourse,
  minutesOf,
  scheduleCreditsSummary,
  subjectColorIndex,
  tint,
  weekLayout,
  type WeekItem,
} from "@/lib/schedule"
import { cn } from "@/lib/utils"

interface CourseSchedule {
  /** null for meetings still "to be determined" */
  day: string | null
  start_time: string | null
  end_time: string | null
  start_date?: string | null
  end_date?: string | null
  location?: string | null
  instructors?: string[]
}

export interface CourseInfo {
  subject: string
  code: number
  teacher_name: string | null
  section?: string | null
  component?: string | null
  catalog_code?: string | null
  credits?: number | null
  pending_schedule?: boolean
  schedules: CourseSchedule[]
}

export interface ScheduleBlock {
  course_code: number
  subject: string
  component?: string | null
  day: string
  start_time: string
  end_time: string
  start_date?: string | null
  end_date?: string | null
  location?: string | null
}

/** A generated option. Schedules saved before exact blocks have no `blocks`/`notices`. */
export interface ScheduleResponse {
  schedule_number: number
  courses: CourseInfo[]
  total_credits?: number | null
  blocks?: ScheduleBlock[]
  schedule_matrix: string[][]
  hour_labels: string[]
  day_labels: string[]
  notices?: string[]
}

/** Rows per hour in the week grid (15-minute precision). */
const ROWS_PER_HOUR = 4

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
  /** Show an action to load this schedule's subjects into the generator. */
  canLoadInGenerator?: boolean
}

interface ClassDetail {
  subject: string
  course: CourseInfo | null
  color: string
  day: string
  item: WeekItem
}

/** "Mon 09:00–10:30" style line for a stored meeting, or "To be determined". */
function slotLabel(s: CourseSchedule, short = false): string {
  if (!s.day || !s.start_time || !s.end_time) return "To be determined"
  const day = DAY_DISPLAY_MAP[s.day] ?? s.day
  return `${short ? day.slice(0, 3) : day} ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}`
}

// Day names as the backend sends them → English display names (kept for the Excel export)
const DAY_DISPLAY_MAP: Record<string, string> = {
  Monday: "Monday",
  Tuesday: "Tuesday",
  Wednesday: "Wednesday",
  Thursday: "Thursday",
  Friday: "Friday",
  Saturday: "Saturday",
  Sunday: "Sunday",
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
  canLoadInGenerator = false,
}: ScheduleDisplayProps) {
  const router = useRouter()
  const activeTerm = useActiveTerm()
  const myWeek = useMyWeek(activeTerm)
  const [currentScheduleIndex, setCurrentScheduleIndex] = useState(0)
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null)
  // Class tapped below lg: its details open in a dialog (the legend is below the fold there)
  const [detail, setDetail] = useState<ClassDetail | null>(null)
  const [loadDialogOpen, setLoadDialogOpen] = useState(false)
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
      if (saveDialogOpen || shareDialogOpen || loadDialogOpen || detail || e.altKey || e.ctrlKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return
      if (e.key === "ArrowRight") setCurrentScheduleIndex((i) => (i + 1) % total)
      else if (e.key === "ArrowLeft") setCurrentScheduleIndex((i) => (i - 1 + total) % total)
      else return
      setSelectedSubject(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [total, saveDialogOpen, shareDialogOpen, loadDialogOpen, detail])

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
        <h2 style="font-family:Arial;color:#111827;">Schedule — Option ${currentSchedule.schedule_number}${creditsSummary ? ` (${creditsSummary.total}${creditsSummary.partial ? "+" : ""} credits)` : ""}</h2>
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
            <tr><th>Course</th><th>Code</th><th>Credits</th><th>Professor</th><th>Location</th></tr>
          </thead>
          <tbody>
            ${courses.map(c => `
              <tr>
                <td>${c.subject}</td>
                <td>${c.code}</td>
                <td>${c.credits ?? "—"}</td>
                <td>${c.teacher_name ?? "—"}</td>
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
  const allSlots = courses.flatMap((c) => c.schedules).filter((s) => s.day && s.start_time && s.end_time)
  const uniqueDays = new Set(allSlots.map((s) => (s.day as string).toLowerCase())).size
  const allTimes = allSlots.flatMap((s) => [fmtTime(s.start_time), fmtTime(s.end_time)])
  const earliestTime = allTimes.length > 0 ? allTimes.reduce((a, b) => (a < b ? a : b)) : null
  const latestTime = allTimes.length > 0 ? allTimes.reduce((a, b) => (a > b ? a : b)) : null
  const notices = Array.isArray(currentSchedule.notices) ? currentSchedule.notices : []
  const creditsSummary = scheduleCreditsSummary(currentSchedule)
  const creditsTitle = creditsSummary?.partial
    ? `Known credits only (${creditsSummary.missingCount} ${creditsSummary.missingCount === 1 ? "course has" : "courses have"} unknown credits)`
    : undefined

  const layout = weekLayout(currentSchedule)
  const items = layout.items
  const busyCols = new Set(items.map((r) => r.col))
  // Only draw the hours this option uses (first class → last class); empty options keep every hour
  const firstHour = items.length > 0 ? Math.min(...items.map((i) => Math.floor(i.start / 60))) : layout.firstHour
  const endHour = items.length > 0 ? Math.max(...items.map((i) => Math.ceil(i.end / 60))) : layout.endHour
  const visibleHours = Array.from({ length: Math.max(0, endHour - firstHour) }, (_, i) => firstHour + i)
  const rowOf = (min: number) => Math.floor((min - firstHour * 60) / (60 / ROWS_PER_HOUR)) + 2
  // On phones, days without classes give their width to the others
  const visibleCols = layout.days
    .map((_, c) => c)
    .filter((c) => !isPhone || busyCols.size === 0 || busyCols.has(c))
  const colPosition = new Map(visibleCols.map((c, i) => [c, i + 2]))
  const optionNumber = Math.min(currentScheduleIndex, total - 1) + 1
  const courseOfItem = (item: WeekItem): CourseInfo | null =>
    (item.code !== null ? courses.find((c) => c.code === item.code) : null) ?? matchCourse(item.subject, courses)
  const itemTimes = (item: WeekItem) => `${hhmm(item.start)}–${hhmm(item.end)}`
  const itemDates = (item: WeekItem) => item.dates.filter(Boolean).join(", ")

  const openSave = () => { setSaveDialogOpen(true); setSaveName(""); setSaveError(""); setSaveSuccess(false) }
  const openShare = () => { setShareDialogOpen(true); setShareEmail(""); setShareMessage(""); setShareError(""); setShareSuccess(false) }
  const toggleSubject = (subject: string) => setSelectedSubject((s) => (s === subject ? null : subject))

  const seenSubjects = new Set<string>()
  const uniqueSeeds = courses
    .filter((c) => {
      const key = normalizeSubjectKey(c.subject || "")
      if (!key || seenSubjects.has(key)) return false
      seenSubjects.add(key)
      return true
    })
    .map((c) => ({
      subject: c.subject,
      catalogCode: c.catalog_code ?? null,
      credits: c.credits,
    }))
    .slice(0, MAX_WEEK_COURSES)
  const existingGeneratorCourses = myWeek.week.courses.filter((c) => c.subject.trim().length > 0)
  const applyGeneratorLoad = (mode: "replace" | "merge") => {
    myWeek.loadSubjects(uniqueSeeds, mode)
    setLoadDialogOpen(false)
    router.push("/dashboard")
  }
  const handleUseInGenerator = () => {
    if (!myWeek.ready || uniqueSeeds.length === 0) return
    if (existingGeneratorCourses.length === 0) {
      applyGeneratorLoad("replace")
    } else {
      setLoadDialogOpen(true)
    }
  }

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
          {creditsSummary && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1"
              title={creditsTitle}
            >
              <BookOpen size={12} aria-hidden="true" />
              {creditsSummary.total}{creditsSummary.partial ? "+" : ""} {creditsSummary.total === 1 && !creditsSummary.partial ? "credit" : "credits"}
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
          {canLoadInGenerator && uniqueSeeds.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleUseInGenerator}
              disabled={!myWeek.ready}
              className="gap-1.5"
              title="Load these courses into the schedule generator"
            >
              <CalendarPlus size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Use in generator</span>
              <span className="sr-only sm:hidden">Use in generator</span>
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

      {notices.length > 0 && (
        <Notice tone="info">
          <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
          <ul className="flex flex-col gap-1" aria-label="Notices">
            {notices.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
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
              gridTemplateColumns: `2.75rem repeat(${visibleCols.length}, minmax(0, 1fr))`,
              gridTemplateRows: `auto repeat(${visibleHours.length * ROWS_PER_HOUR}, minmax(calc(var(--row-min) / ${ROWS_PER_HOUR}), 1fr))`,
            }}
          >
            <span aria-hidden="true" />
            {visibleCols.map((c) => layout.days[c]).map((day, i) => (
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
            {visibleHours.map((hour, r) => (
              <React.Fragment key={`h-${hour}`}>
                <span
                  aria-hidden="true"
                  className="-translate-y-1.5 pr-1 text-right font-mono text-xs leading-none text-muted-foreground"
                  style={{ gridRow: `${r * ROWS_PER_HOUR + 2} / span ${ROWS_PER_HOUR}`, gridColumn: 1 }}
                >
                  {hour}:00
                </span>
                {visibleCols.map((c, i) => (
                  <span
                    key={`l-${hour}-${c}`}
                    aria-hidden="true"
                    className="border-t border-border/50"
                    style={{ gridRow: `${r * ROWS_PER_HOUR + 2} / span ${ROWS_PER_HOUR}`, gridColumn: i + 2 }}
                  />
                ))}
              </React.Fragment>
            ))}

            {/* Class blocks, placed at their exact times (15-minute rows) */}
            {items.map((item) => {
              const column = colPosition.get(item.col)
              if (column === undefined) return null
              const course = courseOfItem(item)
              const subject = course?.subject ?? item.subject
              const color = colorOfSubject(subject)
              const location = item.location ?? course?.schedules.find((s) => s.location)?.location ?? undefined
              const dates = itemDates(item)
              const rowStart = rowOf(item.start)
              const rowEnd = Math.max(rowStart + 1, Math.ceil((item.end - firstHour * 60) / (60 / ROWS_PER_HOUR)) + 2)
              const selected = selectedSubject === subject
              const dimmed = selectedSubject !== null && !selected
              const dayName = DAY_DISPLAY_MAP[layout.days[item.col]] ?? layout.days[item.col]
              return (
                <button
                  key={`${item.col}-${item.start}-${item.code}-${item.component ?? ""}-${item.lane}`}
                  type="button"
                  onClick={() => {
                    if (!belowLg) return toggleSubject(subject)
                    setSelectedSubject(subject)
                    setDetail({ subject, course, color, day: layout.days[item.col], item })
                  }}
                  aria-pressed={selected}
                  aria-haspopup={belowLg ? "dialog" : undefined}
                  aria-label={`${subject}${item.component ? ` ${item.component}` : ""}, ${dayName} ${itemTimes(item)}${dates ? `, ${dates}` : ""}${location ? `, ${location}` : ""}`}
                  title={[
                    subject + (item.component ? ` · ${item.component}` : ""),
                    course ? `Code ${course.code}${course.teacher_name ? ` · ${course.teacher_name}` : ""}` : null,
                    itemTimes(item),
                    dates,
                    location,
                  ].filter(Boolean).join("\n")}
                  className={cn(
                    "@container relative z-10 my-[2px] flex min-w-0 flex-col items-start justify-self-start overflow-hidden rounded-md p-1 text-left shadow-sm transition-[opacity,box-shadow] sm:p-2",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected && "ring-2 ring-primary",
                    dimmed && "opacity-40",
                  )}
                  style={{
                    ...blockStyle(color, selected ? 34 : 24),
                    gridRow: `${rowStart} / ${rowEnd}`,
                    gridColumn: column,
                    // Meetings of different weeks can share a time: draw them side by side
                    width: `calc(100% / ${item.lanes} - 4px)`,
                    marginLeft: `calc(100% * ${item.lane} / ${item.lanes} + 2px)`,
                  }}
                >
                  {/* Week blocks show only the subject name; full details live in the side panel and dialog. */}
                  <span aria-hidden="true" className="font-mono text-[0.6875rem] font-bold leading-tight text-foreground @min-[4.5rem]:hidden">
                    {abbreviate(subject)}
                  </span>
                  <span aria-hidden="true" className="hidden max-w-full text-xs font-semibold leading-tight text-foreground [overflow-wrap:anywhere] @min-[4.5rem]:line-clamp-4 sm:text-[0.8125rem]">
                    {subject}
                  </span>
                </button>
              )
            })}
          </div>
          {layout.fromGrid && (
            <p className="px-1 pt-2 text-xs text-muted-foreground">Saved before exact times were available: shown by whole hours.</p>
          )}
        </Panel>

        {/* ── Side: legend + all options ── */}
        <aside className="flex flex-col gap-4 lg:min-h-0">
          <Panel
            title="Courses"
            meta={
              creditsSummary ? (
                <span title={creditsTitle}>
                  {courses.length} · {creditsSummary.label}
                </span>
              ) : (
                courses.length
              )
            }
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
                    {course.component && <span className="shrink-0 font-mono text-[0.6875rem]">{course.component}</span>}
                    {course.credits != null && <span className="shrink-0 font-mono text-[0.6875rem]">{course.credits} cr</span>}
                    <span className="truncate">{course.teacher_name ?? "Instructor to be announced"}</span>
                  </span>
                  {course.pending_schedule && (
                    <span className="font-mono text-[0.6875rem] font-semibold text-foreground">Some meetings: time to be determined</span>
                  )}
                  <span className="flex flex-col gap-0.5 font-mono text-[0.6875rem] text-muted-foreground">
                    {course.schedules.map((s, i) => (
                      <span key={i} className="flex min-w-0 flex-wrap items-center gap-x-1">
                        <span className="shrink-0">{slotLabel(s, true)}</span>
                        {dateRange(s.start_date, s.end_date) && (
                          <span className="shrink-0">· {dateRange(s.start_date, s.end_date)}</span>
                        )}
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
                  {DAY_DISPLAY_MAP[detail.day] ?? detail.day} · {itemTimes(detail.item)}
                  {itemDates(detail.item) && ` · ${itemDates(detail.item)}`}
                </DialogDescription>
              </DialogHeader>
              {detail.course && (
                <div className="flex flex-col gap-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold" style={{ background: tint(detail.color, 30) }}>
                      {detail.course.code}
                    </span>
                    {detail.course.credits != null && (
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{detail.course.credits} cr</span>
                    )}
                    <span className="min-w-0 text-foreground">{detail.course.teacher_name ?? "Instructor to be announced"}</span>
                  </div>
                  <ul className="flex flex-col gap-1.5" aria-label="Sessions">
                    {detail.course.schedules.map((s, i) => {
                      const current =
                        (s.day ?? "").toLowerCase() === detail.day.toLowerCase() && minutesOf(s.start_time) === detail.item.start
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
                            {slotLabel(s)}
                            {dateRange(s.start_date, s.end_date) && ` · ${dateRange(s.start_date, s.end_date)}`}
                          </span>
                          {s.instructors && s.instructors.length > 0 && (
                            <span className="text-xs text-muted-foreground">{s.instructors.join(", ")}</span>
                          )}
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

      {/* ── Dialog: Load courses into generator ── */}
      <Dialog open={loadDialogOpen} onOpenChange={setLoadDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Load courses into generator</DialogTitle>
            <DialogDescription>
              You already have {existingGeneratorCourses.length}{" "}
              {existingGeneratorCourses.length === 1 ? "course" : "courses"} in your generator. Do you want to replace{" "}
              {existingGeneratorCourses.length === 1 ? "it" : "them"} with only the {uniqueSeeds.length}{" "}
              {uniqueSeeds.length === 1 ? "subject" : "subjects"} from this schedule, or add the missing ones?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button variant="ghost" onClick={() => setLoadDialogOpen(false)} className="sm:mr-auto">
              Cancel
            </Button>
            <Button variant="outline" onClick={() => applyGeneratorLoad("merge")}>
              Add to existing
            </Button>
            <Button onClick={() => applyGeneratorLoad("replace")}>
              Replace courses
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  )
}
