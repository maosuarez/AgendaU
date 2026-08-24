"use client"

import React, { useState } from "react"
import { ChevronLeft, ChevronRight, FileSpreadsheet, Clock, ArrowLeft, Save, Share2, List, RefreshCw } from "lucide-react"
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
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { getApiUrl } from "@/lib/api-client"

interface CourseSchedule {
  day: string
  start_time: string
  end_time: string
  location?: string
}

interface CourseInfo {
  subject: string
  code: number
  teacher_name: string
  schedules: CourseSchedule[]
}

interface ScheduleResponse {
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
}

/**
 * Color palette for courses.
 *
 * Uses color-mix() with the theme's chart variables → automatically adapts
 * to light and dark modes. Text always uses --foreground (maximum contrast).
 *
 * Indices 0-4 map to --chart-1…5, then cycle.
 */
function subjectCellStyle(subjectIndex: number): React.CSSProperties {
  const slot = (subjectIndex % 5) + 1
  return {
    borderLeftWidth: '3px',
    borderLeftStyle: 'solid',
    borderLeftColor: `var(--chart-${slot})`,
    backgroundColor: `color-mix(in srgb, var(--chart-${slot}) 12%, var(--card))`,
  }
}

function subjectLegendStyle(subjectIndex: number): React.CSSProperties {
  const slot = (subjectIndex % 5) + 1
  return {
    borderLeftWidth: '4px',
    borderLeftStyle: 'solid',
    borderLeftColor: `var(--chart-${slot})`,
    backgroundColor: `color-mix(in srgb, var(--chart-${slot}) 8%, var(--card))`,
  }
}

function subjectBadgeStyle(subjectIndex: number): React.CSSProperties {
  const slot = (subjectIndex % 5) + 1
  return {
    backgroundColor: `color-mix(in srgb, var(--chart-${slot}) 20%, var(--card))`,
    color: `var(--chart-${slot})`,
  }
}

// Map of column index (0-5) → Spanish day names (as received from backend)
const COL_TO_DAY_ES: Record<number, string[]> = {
  0: ["Monday", "Monday"],
  1: ["Tuesday", "Tuesday"],
  2: ["Wednesday", "Wednesday", "Wednesday"],
  3: ["Thursday", "Thursday"],
  4: ["Friday", "Friday"],
  5: ["Saturday", "Saturday", "Saturday"],
}

// Map of day strings to English display names
const DAY_DISPLAY_MAP: Record<string, string> = {
  Monday: "Monday",
  Tuesday: "Tuesday",
  Wednesday: "Wednesday",
  Wednesday: "Wednesday",
  Thursday: "Thursday",
  Friday: "Friday",
  Saturday: "Saturday",
  Saturday: "Saturday",
}

export function ScheduleDisplay({ schedules, onBack, onGenerateMore }: ScheduleDisplayProps) {
  const [currentScheduleIndex, setCurrentScheduleIndex] = useState(0)
  const [expandedCell, setExpandedCell] = useState<string | null>(null)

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

  // ── State: courses drawer ────────────────────────────────────────────
  const [subjectSheetOpen, setSubjectSheetOpen] = useState(false)

  if (schedules.length === 0) return null

  const currentSchedule = schedules[currentScheduleIndex]
  const { schedule_matrix, hour_labels, day_labels, courses } = currentSchedule

  const invalidShape =
    !Array.isArray(schedule_matrix) ||
    !Array.isArray(hour_labels) ||
    !Array.isArray(day_labels) ||
    !Array.isArray(courses)

  if (invalidShape) {
    return (
      <div role="alert" className="p-6 text-center text-destructive text-sm">
        Error: invalid schedule structure. Please go back and try again.
      </div>
    )
  }

  // Map: course name → index (for consistent color)
  const subjectIndexMap = new Map<string, number>()
  courses.forEach((course, idx) => {
    subjectIndexMap.set(course.subject, idx)
  })

  const getCourseInfo = (cellContent: string): CourseInfo | null => {
    if (!cellContent) return null
    return courses.find((c) =>
      cellContent.includes(c.subject) || cellContent.includes(c.code.toString())
    ) ?? null
  }

  const goToPreviousSchedule = () => {
    setCurrentScheduleIndex((prev) => (prev === 0 ? schedules.length - 1 : prev - 1))
    setExpandedCell(null)
  }

  const goToNextSchedule = () => {
    setCurrentScheduleIndex((prev) => (prev === schedules.length - 1 ? 0 : prev + 1))
    setExpandedCell(null)
  }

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
        if (response.status === 401) setSaveError("Your session has expired. Please log in again.")
        else setSaveError("Error saving. Please try again.")
        return
      }
      setSaveSuccess(true)
      setTimeout(() => {
        setSaveDialogOpen(false)
        setSaveSuccess(false)
        setSaveName("")
      }, 1200)
    } catch {
      setSaveError("No connection. Check your internet and try again.")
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
        if (response.status === 401) setShareError("Your session has expired. Please log in again.")
        else if (response.status === 404) setShareError("No user was found with that email address.")
        else if (response.status === 400) setShareError("You cannot share a schedule with yourself.")
        else setShareError("Error sharing. Please try again.")
        return
      }
      setShareSuccess(true)
      setTimeout(() => {
        setShareDialogOpen(false)
        setShareSuccess(false)
        setShareEmail("")
        setShareMessage("")
      }, 1200)
    } catch {
      setShareError("No connection. Check your internet and try again.")
    } finally {
      setShareLoading(false)
    }
  }

  // ── Grid cell ────────────────────────────────────────────────────────
  const renderCell = (cellContent: string, rowIdx: number, colIdx: number) => {
    const cellKey    = `${rowIdx}-${colIdx}`
    const courseInfo = getCourseInfo(cellContent)
    const isExpanded = expandedCell === cellKey
    const subjectIdx = courseInfo ? (subjectIndexMap.get(courseInfo.subject) ?? 0) : -1
    const isEmpty    = !cellContent || cellContent === ""

    // Find location for the schedule that matches this day and hour
    let locationForCell: string | undefined
    if (courseInfo) {
      const dayNames = COL_TO_DAY_ES[colIdx] || []
      const hourLabel = hour_labels[rowIdx] // e.g. "7:00"
      const hourPrefix = hourLabel?.split(":")[0] // e.g. "7"
      const matchingSchedule = courseInfo.schedules.find((s) => {
        if (!dayNames.includes(s.day)) return false
        // start_time comes as "07:00" or "7:00" — compare only the hour
        const startHour = s.start_time?.split(":")[0]?.replace(/^0/, "")
        return startHour === hourPrefix
      })
      locationForCell = matchingSchedule?.location ?? courseInfo.schedules[0]?.location
    }

    return (
      <div
        key={cellKey}
        onClick={() => !isEmpty && setExpandedCell(isExpanded ? null : cellKey)}
        role={isEmpty ? undefined : "button"}
        tabIndex={isEmpty ? undefined : 0}
        onKeyDown={(e) => {
          if (!isEmpty && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            setExpandedCell(isExpanded ? null : cellKey)
          }
        }}
        aria-expanded={isEmpty ? undefined : isExpanded}
        aria-label={courseInfo ? `${courseInfo.subject}, code ${courseInfo.code}` : undefined}
        className={`
          h-full p-2 rounded-md transition-colors
          ${isEmpty
            ? "bg-muted/40"
            : "cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          }
          ${isExpanded ? "ring-2 ring-primary" : ""}
        `}
        style={courseInfo ? subjectCellStyle(subjectIdx) : undefined}
      >
        {courseInfo && (
          <div className="space-y-0.5">
            {/* Course name — always visible */}
            <p className="text-xs font-semibold text-foreground leading-snug line-clamp-2">
              {cellContent}
            </p>

            {/* Room/location — always visible when present, small text */}
            {locationForCell && (
              <p className="text-[10px] text-muted-foreground truncate leading-tight">
                {locationForCell}
              </p>
            )}

            {/* Additional details — only when expanded */}
            {isExpanded && (
              <div className="text-xs text-muted-foreground space-y-0.5 mt-2 pt-2 border-t border-border">
                <p>Code: {courseInfo.code}</p>
                <p className="truncate">Prof: {courseInfo.teacher_name}</p>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  // ── Summary chips ──────────────────────────────────────────────────────
  const allSlots      = currentSchedule.courses.flatMap((c) => c.schedules)
  const uniqueDays    = new Set(allSlots.map((s) => s.day)).size
  const allTimes      = allSlots.flatMap((s) => [s.start_time, s.end_time])
  const earliestTime  = allTimes.length > 0 ? allTimes.reduce((a, b) => (a < b ? a : b)) : null
  const latestTime    = allTimes.length > 0 ? allTimes.reduce((a, b) => (a > b ? a : b)) : null

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-5 surface-elevated">

      {/* ── Header ── */}
      <div className="flex flex-wrap justify-between items-start gap-3">
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-foreground">Generated schedules</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              Option {currentScheduleIndex + 1} of {schedules.length}
            </span>

            {/* Summary chips */}
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-secondary text-secondary-foreground rounded-full"
              aria-label={`${uniqueDays} class days`}
            >
              {uniqueDays} {uniqueDays === 1 ? "day" : "days"}
            </span>
            {earliestTime && latestTime && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-secondary text-secondary-foreground rounded-full"
                aria-label={`Schedule from ${earliestTime} to ${latestTime}`}
              >
                <Clock size={11} aria-hidden="true" />
                {earliestTime} – {latestTime}
              </span>
            )}
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* ← Back — always first and visible */}
          <Button
            onClick={onBack}
            size="sm"
            className="gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Back
          </Button>

          {schedules.length > 1 && (
            <>
              <Button
                onClick={goToPreviousSchedule}
                variant="outline"
                size="sm"
                className="gap-1 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
                aria-label="Previous option"
              >
                <ChevronLeft size={15} aria-hidden="true" />
                Previous
              </Button>
              <Button
                onClick={goToNextSchedule}
                variant="outline"
                size="sm"
                className="gap-1 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
                aria-label="Next option"
              >
                Next
                <ChevronRight size={15} aria-hidden="true" />
              </Button>
            </>
          )}

          {/* View courses in drawer */}
          <Button
            onClick={() => setSubjectSheetOpen(true)}
            variant="outline"
            size="sm"
            className="gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
            aria-label="View courses in this schedule"
          >
            <List size={15} aria-hidden="true" />
            View courses
          </Button>

          {/* Save schedule */}
          <Button
            onClick={() => { setSaveDialogOpen(true); setSaveName(""); setSaveError(""); setSaveSuccess(false) }}
            variant="outline"
            size="sm"
            className="gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
          >
            <Save size={15} aria-hidden="true" />
            Save
          </Button>

          {/* Share schedule */}
          <Button
            onClick={() => { setShareDialogOpen(true); setShareEmail(""); setShareMessage(""); setShareError(""); setShareSuccess(false) }}
            variant="outline"
            size="sm"
            className="gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
          >
            <Share2 size={15} aria-hidden="true" />
            Share
          </Button>

          <Button
            onClick={exportToExcel}
            variant="outline"
            size="sm"
            className="gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
          >
            <FileSpreadsheet size={15} aria-hidden="true" />
            Export Excel
          </Button>

          {/* Generate more options */}
          {onGenerateMore && (
            <Button
              onClick={onGenerateMore}
              variant="outline"
              size="sm"
              className="gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40"
            >
              <RefreshCw size={15} aria-hidden="true" />
              Generate more
            </Button>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Click any class to see code and professor.
      </p>

      {/* ── Schedule grid ── */}
      <div className="overflow-x-auto overflow-y-visible" role="region" aria-label="Schedule table">
        <div className="inline-block min-w-full">
          <div
            className="grid gap-1"
            style={{
              gridTemplateColumns: `72px repeat(${day_labels.length}, minmax(110px, 1fr))`,
            }}
          >
            {/* Day headers */}
            <div /> {/* empty corner */}
            {day_labels.map((day, idx) => (
              <div
                key={idx}
                className="py-1.5 px-2 bg-muted rounded-md text-center text-xs font-semibold text-foreground"
              >
                {DAY_DISPLAY_MAP[day] ?? day}
              </div>
            ))}

            {/* Rows — each row wrapped in React.Fragment with key to avoid warning */}
            {schedule_matrix.map((row, rowIdx) => (
              <React.Fragment key={`row-${rowIdx}`}>
                {/* Hour label */}
                <div
                  className="py-1.5 px-2 bg-muted rounded-md text-center text-xs font-medium text-muted-foreground flex items-center justify-center"
                >
                  {hour_labels[rowIdx]}
                </div>

                {/* Cells */}
                {row.map((cell, colIdx) => (
                  <div key={`cell-${rowIdx}-${colIdx}`} className="min-h-[64px]">
                    {renderCell(cell, rowIdx, colIdx)}
                  </div>
                ))}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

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

      {/* ── Sheet: Courses in this option ── */}
      <Sheet open={subjectSheetOpen} onOpenChange={setSubjectSheetOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Courses in this option</SheetTitle>
            <SheetDescription>
              Option {currentScheduleIndex + 1} — {courses.length} {courses.length === 1 ? "course" : "courses"}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-3 mt-2">
            {courses.map((course, idx) => (
              <div
                key={idx}
                className="px-3 py-2.5 rounded-lg border border-border space-y-0.5"
                style={subjectLegendStyle(idx)}
              >
                <p className="text-sm font-semibold text-foreground leading-snug">
                  {course.subject}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span
                    className="inline-block px-1.5 py-0.5 rounded text-xs font-mono font-bold mr-1.5"
                    style={subjectBadgeStyle(idx)}
                  >
                    {course.code}
                  </span>
                  {course.teacher_name}
                </p>
                {course.schedules.map((s, si) => (
                  <p key={si} className="text-xs text-muted-foreground">
                    {DAY_DISPLAY_MAP[s.day] ?? s.day} {s.start_time}–{s.end_time}
                    {s.location && <span className="ml-1 text-foreground/70">· {s.location}</span>}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

    </div>
  )
}
