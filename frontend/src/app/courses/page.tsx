"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { AppDialog } from "@/components/app/app-dialog"
import { SubjectDialog } from "@/components/subject-detail"
import { useMediaQuery } from "@/lib/use-media-query"
import { AppShell } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { EmptyState } from "@/components/app/empty-state"
import { MiniWeek } from "@/components/app/mini-week"
import { blockStyle, dateRange, dayIndex, DAY_NAMES, FIRST_HOUR, minutesOf } from "@/lib/schedule"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AlertCircle, Plus, Trash2, Pencil, Search, X, Clock, Upload, MapPin, ChevronRight, CalendarPlus, CalendarCheck } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { CommentSection } from "@/components/comment-section"
import { AutocompleteInput } from "@/components/autocomplete-input"
import { Textarea } from "@/components/ui/textarea"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { useActiveTerm } from "@/lib/terms"
import { MAX_WEEK_COURSES, useMyWeek, weekIsSet } from "@/lib/my-week"
import { clashText, fetchFit, VERDICT_LABEL, type FitResponse, type GroupFit, type SubjectFit, type Verdict } from "@/lib/fit"

interface Schedule {
  /** null for catalog meetings still "to be determined" */
  day: string | null
  start_time: string | null
  end_time: string | null
  location?: string | null
  /** Optional date range (YYYY-MM-DD); both or neither. Absent = whole term. */
  start_date?: string | null
  end_date?: string | null
}

interface Course {
  id: number
  subject: string
  subject_id?: number | null
  catalog_code?: string | null
  code: number
  // Null for imported groups without an assigned instructor.
  teacher_full_name: string | null
  schedules: Schedule[]
  term?: string | null
  section?: string | null
  component?: string | null
}

interface CoursePage {
  term: string
  total: number
  page: number
  page_size: number
  items: Course[]
}

/** Sections per page of the catalog listing (backend maximum: 100). */
const PAGE_SIZE = 50
/** Subjects per page when listing only what fits (backend maximum: 100). */
const FIT_PAGE_SIZE = 25
// Shown for imported groups without an assigned instructor.
const NO_INSTRUCTOR = "Instructor to be announced"

interface FitState {
  subjects: Map<number, SubjectFit>
  groups: Map<number, GroupFit>
}

function toFitState(data: FitResponse): FitState {
  return {
    subjects: new Map(data.subjects.map((s) => [s.subject_id, s])),
    groups: new Map(data.subjects.flatMap((s) => s.groups.map((g) => [g.code, g] as const))),
  }
}

/** A group from /catalog/fit as a catalog row. */
function fitGroupToCourse(s: SubjectFit, g: GroupFit, term: string): Course {
  return {
    id: g.course_id,
    subject: s.subject,
    subject_id: s.subject_id,
    catalog_code: s.catalog_code,
    code: g.code,
    teacher_full_name: g.teacher_name ?? null,
    schedules: g.schedules,
    term,
    section: g.section,
    component: g.component,
  }
}

const VERDICT_CLASS: Record<Verdict, string> = {
  fits: "border-chart-3/40 bg-chart-3/15 text-foreground",
  conflicts: "border-destructive/30 bg-destructive/10 text-destructive",
  pending: "border-border bg-muted text-muted-foreground",
}

function VerdictBadge({ verdict, title }: { verdict: Verdict; title?: string }) {
  return (
    <span
      title={title}
      className={cn("shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wide", VERDICT_CLASS[verdict])}
    >
      {VERDICT_LABEL[verdict]}
    </span>
  )
}

/** Truncates "HH:MM:SS" → "HH:MM"; leaves "HH:MM" intact */
const fmtTime = (t?: string | null) => (t ? t.slice(0, 5) : "")

/** "Mon 07:00–09:00", or "To be determined" for meetings without day or time. */
function slotText(s: Schedule, short = false): string {
  if (!s.day || !s.start_time || !s.end_time) return "To be determined"
  return `${short ? s.day.slice(0, 3) : s.day} ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}`
}

/** Grouping key for a subject: case- and whitespace-insensitive. */
const groupKeyOf = (subject: string) => subject.trim().replace(/\s+/g, " ").toLocaleUpperCase()

/** Hourly grid (at least 7:00–19:00 × Mon–Sat, growing to fit) with the course's slots marked. */
function courseMatrix(course: Course): string[][] {
  const slots = course.schedules
    .map((s) => ({ col: dayIndex(s.day), start: minutesOf(s.start_time), end: minutesOf(s.end_time) }))
    .filter((s) => s.col >= 0 && !Number.isNaN(s.start) && !Number.isNaN(s.end))
  const first = Math.min(FIRST_HOUR, ...slots.map((s) => Math.floor(s.start / 60)))
  const last = Math.max(FIRST_HOUR + 12, ...slots.map((s) => Math.ceil(s.end / 60)))
  const days = Math.max(6, ...slots.map((s) => s.col + 1))
  const m = Array.from({ length: last - first }, () => Array<string>(days).fill(""))
  for (const s of slots) {
    for (let h = Math.floor(s.start / 60); h < Math.ceil(s.end / 60); h++) m[h - first][s.col] = "x"
  }
  return m
}

export default function CoursesPage() {
  const [courses, setCourses] = useState<Course[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [showForm, setShowForm] = useState(false)
  const [editingCourse, setEditingCourse] = useState<Course | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null)
  const [showBulk, setShowBulk] = useState(false)
  const [bulkText, setBulkText] = useState("")
  const [bulkLoading, setBulkLoading] = useState(false)
  const [bulkResult, setBulkResult] = useState<{
    created_count: number
    error_count: number
    errors: { index: number; code: number | null; detail: string }[]
  } | null>(null)
  const [bulkParseError, setBulkParseError] = useState("")
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set())
  const [collapsedSole, setCollapsedSole] = useState<string | null>(null)
  // lg+: detail and form in the right panel. Below: in a dialog, so the list keeps its place
  const isDesktop = useMediaQuery("(min-width: 1024px)")
  const [openSubject, setOpenSubject] = useState<{ id: number; name: string } | null>(null)

  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [reloadKey, setReloadKey] = useState(0)
  const activeTerm = useActiveTerm()
  const requestRef = useRef(0)
  // "My week" (add-fit-filter): verdicts for the listed subjects and the "only what fits" filter
  const myWeek = useMyWeek(activeTerm)
  const weekKey = JSON.stringify(myWeek.week)
  const [onlyFitting, setOnlyFitting] = useState(false)
  const [includePending, setIncludePending] = useState(false)
  const [fit, setFit] = useState<FitState | null>(null)
  const [fitError, setFitError] = useState("")

  // Search runs on the server; wait for a pause in typing and restart at page 1.
  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(id)
  }, [searchTerm])

  // Fetch one page of the active term. Only the latest request may update state.
  // With "only what fits" the page comes from /catalog/fit (filtered before paginating);
  // otherwise from /courses, plus the verdicts of its subjects when "My week" is set.
  useEffect(() => {
    if (onlyFitting && !activeTerm) return
    const requestId = ++requestRef.current
    const week = JSON.parse(weekKey)
    const load = async () => {
      setLoading(true)
      setError("")
      setFitError("")
      try {
        if (onlyFitting && activeTerm) {
          const data = await fetchFit(week, {
            term: activeTerm,
            q: debouncedSearch || undefined,
            only_fitting: true,
            include_pending: includePending,
            page,
            page_size: FIT_PAGE_SIZE,
          })
          if (requestId !== requestRef.current) return
          setCourses(data.subjects.flatMap((s) => s.groups.map((g) => fitGroupToCourse(s, g, activeTerm))))
          setTotal(data.total)
          setFit(toFitState(data))
          return
        }
        const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) })
        if (debouncedSearch) params.set("q", debouncedSearch)
        const response = await fetch(getApiUrl(`/courses?${params}`))
        if (requestId !== requestRef.current) return
        if (!response.ok) {
          setError(await apiErrorMessage(response, "Couldn't load the course list."))
          return
        }
        const data: CoursePage = await response.json()
        setCourses(data.items)
        setTotal(data.total)
        const subjectIds = [...new Set(data.items.map((c) => c.subject_id).filter((id): id is number => typeof id === "number"))]
        if (!weekIsSet(week) || subjectIds.length === 0) {
          setFit(null)
          return
        }
        try {
          const verdicts = await fetchFit(week, { term: activeTerm, subject_ids: subjectIds.slice(0, 50) })
          if (requestId === requestRef.current) setFit(toFitState(verdicts))
        } catch (err) {
          // The listing still works without verdicts
          if (requestId === requestRef.current) {
            setFit(null)
            setFitError(getErrorMessage(err, "Couldn't check what fits your week."))
          }
        }
      } catch (err) {
        if (requestId !== requestRef.current) return
        setError(getErrorMessage(err, "Couldn't load the course list."))
        console.error(err)
      } finally {
        if (requestId === requestRef.current) setLoading(false)
      }
    }
    load()
  }, [page, debouncedSearch, reloadKey, onlyFitting, includePending, weekKey, activeTerm])

  // Reload the current page (after create/edit/delete/import)
  const fetchCourses = () => setReloadKey((k) => k + 1)

  const pageSize = onlyFitting ? FIT_PAGE_SIZE : PAGE_SIZE
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const unit = onlyFitting ? (total === 1 ? "subject" : "subjects") : total === 1 ? "section" : "sections"
  const activeWeekCourses = myWeek.week.courses.filter((c) => c.subject.trim().length > 0)
  const blockedHours = Object.values(myWeek.week.freetime).reduce((n, h) => n + h.length, 0)
  const toggleWeek = (course: Course) => {
    myWeek.toggleSection(course.subject, course.code, course.catalog_code ?? null)
  }

  const handleBulkImport = async () => {
    setBulkParseError("")
    setBulkResult(null)
    let parsed
    try {
      parsed = parseBulkText(bulkText)
    } catch (e) {
      setBulkParseError(e instanceof Error ? e.message : "Invalid format")
      return
    }
    if (parsed.length === 0) {
      setBulkParseError("No valid rows to import.")
      return
    }
    try {
      setBulkLoading(true)
      const response = await fetch(getApiUrl("/courses/bulk"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify(parsed),
      })
      if (!response.ok) {
        setBulkParseError(await apiErrorMessage(response, "Couldn't import the courses.", {
          403: "Only creators can import courses.",
        }))
        return
      }
      const result = await response.json()
      setBulkResult(result)
      if (result.created_count > 0) fetchCourses()
    } catch (err) {
      setBulkParseError(getErrorMessage(err, "Couldn't import the courses."))
    } finally {
      setBulkLoading(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this course?")) return

    try {
      const response = await fetch(getApiUrl(`/courses/${id}`), {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (response.ok) {
        if (selectedCourse?.id === id) setSelectedCourse(null)
        fetchCourses()
      } else {
        setError(await apiErrorMessage(response, "Couldn't delete the course.", {
          403: "Only creators can delete courses.",
        }))
      }
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the course."))
      console.error(err)
    }
  }

  // The server already filtered by the search text.
  const filteredCourses = courses

  // Sections grouped by subject (case/space-insensitive), groups and sections sorted.
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; subject: string; courses: Course[] }>()
    for (const course of filteredCourses) {
      const key = groupKeyOf(course.subject)
      const group = map.get(key) ?? { key, subject: course.subject.trim(), courses: [] }
      group.courses.push(course)
      map.set(key, group)
    }
    return [...map.values()]
      .map((g) => ({ ...g, courses: g.courses.sort((a, b) => a.code - b.code) }))
      .sort((a, b) => a.subject.localeCompare(b.subject))
  }, [filteredCourses])

  const searching = searchTerm.trim() !== ""
  // A search or the fit filter that leaves a single subject shows its sections right away.
  const soleGroup = (searching || onlyFitting) && groups.length === 1 ? groups[0].key : null
  const isExpanded = (key: string) => openGroups.has(key) || (key === soleGroup && collapsedSole !== key)
  const toggleGroup = (key: string) => {
    const collapse = isExpanded(key)
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (collapse) next.delete(key)
      else next.add(key)
      return next
    })
    setCollapsedSole(collapse && key === soleGroup ? key : null)
  }

  const selectCourse = (course: Course) => {
    setSelectedCourse(course)
    // Keep its group open once the search is cleared
    setOpenGroups((prev) => new Set(prev).add(groupKeyOf(course.subject)))
    setShowForm(false)
  }

  const openForm = (course: Course | null) => {
    setEditingCourse(course)
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditingCourse(null)
  }

  const courseForm = (
    <CourseFormComponent
      key={editingCourse?.id ?? "new"}
      course={editingCourse}
      onSave={() => {
        closeForm()
        fetchCourses()
      }}
      onCancel={closeForm}
      onError={setError}
    />
  )

  return (
    <AppShell fit>
      <PageHeader
        eyebrow={activeTerm ? `Catalog · Term ${activeTerm}` : "Catalog"}
        title="Course"
        accent="management."
        description="Every section students can drop into their week."
        actions={
          <>
            <Button
              onClick={() => {
                setBulkResult(null)
                setBulkParseError("")
                setShowBulk(true)
              }}
              variant="outline"
              className="gap-2"
            >
              <Upload size={16} aria-hidden="true" />
              Import
            </Button>
            <Button onClick={() => openForm(null)} className="gap-2 font-semibold">
              <Plus size={16} aria-hidden="true" />
              New course
            </Button>
          </>
        }
      />

      {error && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(380px,0.8fr)]">
        {/* ── List ── */}
        <Panel
          title="Sections"
          meta={loading ? undefined : `${total} ${unit}${onlyFitting ? " fit" : searching ? " found" : ""}${pageCount > 1 ? ` · page ${page} of ${pageCount}` : ""}`}
          actions={
            <div className="relative w-full sm:w-72">
              <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Course, code or professor…"
                aria-label="Search courses"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 bg-background pl-9"
              />
            </div>
          }
          bodyClassName="lg:overflow-y-auto"
        >
          {/* ── My week: selection, blocked hours and the fit filter ── */}
          <div className="flex flex-col gap-2 border-b border-border px-3 py-2.5 sm:px-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex items-center gap-2">
                <Switch
                  id="only-fitting"
                  checked={onlyFitting}
                  onCheckedChange={(v) => {
                    setOnlyFitting(v)
                    setPage(1)
                  }}
                  disabled={!activeTerm}
                />
                <Label htmlFor="only-fitting" className="text-sm font-medium">Fits my week</Label>
              </div>
              {onlyFitting && (
                <div className="flex items-center gap-2">
                  <Switch
                    id="include-pending"
                    checked={includePending}
                    onCheckedChange={(v) => {
                      setIncludePending(v)
                      setPage(1)
                    }}
                  />
                  <Label htmlFor="include-pending" className="text-sm text-muted-foreground">Include time TBD</Label>
                </div>
              )}
              <span className="ml-auto hidden font-mono text-xs text-muted-foreground sm:inline">
                My week: {activeWeekCourses.length} {activeWeekCourses.length === 1 ? "course" : "courses"} · {blockedHours} h kept free
              </span>
            </div>
            {activeWeekCourses.length > 0 && (
              <ul className="flex flex-wrap items-center gap-1.5" aria-label="My week">
                {activeWeekCourses.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 py-0.5 pl-2.5 pr-1 text-xs text-foreground"
                  >
                    <span className="max-w-36 truncate font-medium sm:max-w-44">{c.subject}</span>
                    {c.codes.length > 0 && (
                      <span className="font-mono text-[0.625rem] text-muted-foreground">
                        {c.codes.length === 1 ? c.codes[0] : `${c.codes.length} sec`}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => myWeek.removeSubject(c.subject)}
                      aria-label={`Remove ${c.subject} from my week`}
                      className="rounded-full p-0.5 hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
                <li>
                  <Button variant="ghost" size="sm" onClick={myWeek.clearCourses} className="h-6 px-2 text-xs text-muted-foreground">
                    Clear
                  </Button>
                </li>
              </ul>
            )}
            {fitError && <p className="text-xs text-destructive">{fitError}</p>}
          </div>
          {loading ? (
            <ul aria-hidden="true" className="divide-y divide-border">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex flex-col gap-2 px-4 py-3">
                  <span className="skeleton h-4 w-1/3 rounded" />
                  <span className="skeleton h-3 w-1/4 rounded" />
                </li>
              ))}
            </ul>
          ) : filteredCourses.length === 0 ? (
            <EmptyState
              title={onlyFitting ? "Nothing fits your week" : searchTerm ? "No course matches that search" : "No courses yet"}
              description={
                onlyFitting
                  ? "Remove a group from My week, free some hours or include subjects whose time is still TBD."
                  : searchTerm ? "Try the course name, its code or the professor." : "Create one or import many at once."
              }
              action={
                !searchTerm && !onlyFitting && (
                  <Button onClick={() => openForm(null)} className="gap-2">
                    <Plus size={16} aria-hidden="true" />
                    New course
                  </Button>
                )
              }
            />
          ) : (
            <ul className="divide-y divide-border">
              {groups.map((group) => {
                const expanded = isExpanded(group.key)
                const subjectId = group.courses[0]?.subject_id
                const subjectFit = typeof subjectId === "number" ? fit?.subjects.get(subjectId) : undefined
                const panelId = `group-${group.key.replace(/[^A-Z0-9]+/gi, "-")}`
                return (
                  <li key={group.key}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default sm:px-4"
                    >
                      <ChevronRight
                        size={15}
                        aria-hidden="true"
                        className={cn("shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")}
                      />
                      <span className="min-w-0 truncate text-sm font-semibold text-foreground" title={group.subject}>{group.subject}</span>
                      {subjectFit && (
                        <VerdictBadge
                          verdict={subjectFit.verdict}
                          title={subjectFit.verdict === "fits" ? "A section of every component fits your week" : subjectFit.verdict === "pending" ? "Fits only with sections whose time is still TBD" : "No combination of its sections fits your week"}
                        />
                      )}
                      <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground">
                        {group.courses.length}<span className="hidden sm:inline"> {group.courses.length === 1 ? "section" : "sections"}</span>
                      </span>
                    </button>
                    {expanded && (
                      <ul id={panelId} className="divide-y divide-border border-t border-border bg-muted/20">
                        {group.courses.map((course) => {
                          const selected = selectedCourse?.id === course.id && !showForm
                          const groupFit = fit?.groups.get(course.code)
                          const inWeek = myWeek.hasCode(course.subject, course.code)
                          const subjectInWeek = myWeek.hasSubject(course.subject)
                          const weekFull = !subjectInWeek && activeWeekCourses.length >= MAX_WEEK_COURSES
                          return (
                            <li
                              key={course.id}
                              className={cn("flex items-center gap-2 py-2.5 pl-8 pr-3 transition-colors sm:pl-10 sm:pr-4", selected ? "bg-primary/10" : "hover:bg-muted/50")}
                              style={selected ? { boxShadow: "inset 3px 0 0 var(--primary)" } : undefined}
                            >
                              <button
                                type="button"
                                onClick={() => selectCourse(course)}
                                aria-current={selected ? "true" : undefined}
                                aria-label={`${course.subject} ${course.code}, ${course.teacher_full_name ?? NO_INSTRUCTOR}`}
                                className="flex min-w-0 flex-1 flex-col gap-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold text-primary">
                                    {course.code}
                                  </span>
                                  <span className="truncate text-xs text-muted-foreground">{course.teacher_full_name ?? NO_INSTRUCTOR}</span>
                                  {groupFit && <VerdictBadge verdict={groupFit.verdict} />}
                                </span>
                                <span className="flex flex-wrap gap-1">
                                  {course.schedules.slice(0, 4).map((schedule, idx) => (
                                    <span key={idx} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-foreground/80">
                                      {slotText(schedule, true)}
                                    </span>
                                  ))}
                                  {course.schedules.length > 4 && (
                                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-foreground/80">
                                      +{course.schedules.length - 4}
                                    </span>
                                  )}
                                </span>
                                {groupFit?.verdict === "conflicts" && groupFit.clashes[0] && (
                                  <span className="text-xs text-destructive">
                                    {clashText(groupFit.clashes[0])}
                                    {groupFit.clashes.length > 1 && ` (+${groupFit.clashes.length - 1} more)`}
                                  </span>
                                )}
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => toggleWeek(course)}
                                  disabled={!myWeek.ready || weekFull}
                                  aria-pressed={inWeek}
                                  aria-label={`${inWeek ? "Remove" : "Add"} ${course.subject} ${course.code} ${inWeek ? "from" : "to"} my week`}
                                  title={weekFull ? `My week holds at most ${MAX_WEEK_COURSES} courses` : inWeek ? "In my week (click to remove)" : "Add section to my week"}
                                  className={inWeek ? "text-primary" : "text-muted-foreground hover:text-primary"}
                                >
                                  {inWeek ? <CalendarCheck size={15} aria-hidden="true" /> : <CalendarPlus size={15} aria-hidden="true" />}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openForm(course)}
                                  aria-label={`Edit ${course.subject} ${course.code}`}
                                  title="Edit"
                                  className="text-muted-foreground hover:text-primary"
                                >
                                  <Pencil size={15} aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDelete(course.id)}
                                  aria-label={`Delete ${course.subject} ${course.code}`}
                                  title="Delete"
                                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                >
                                  <Trash2 size={15} aria-hidden="true" />
                                </Button>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {pageCount > 1 && (
            <nav aria-label="Course pages" className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 sm:px-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={loading || page <= 1}
              >
                Previous
              </Button>
              <span className="font-mono text-xs text-muted-foreground" aria-live="polite">
                Page {page} of {pageCount}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                disabled={loading || page >= pageCount}
              >
                Next
              </Button>
            </nav>
          )}
        </Panel>

        {/* ── Detail / form (lg+: right panel) ── */}
        {isDesktop && (
          <div className="flex flex-col lg:min-h-0">
            {showForm ? (
              <Panel
                title={editingCourse ? "Edit course" : "New course"}
                meta={editingCourse ? editingCourse.code : undefined}
                actions={
                  <Button variant="ghost" size="icon" onClick={closeForm} aria-label="Close form" title="Close">
                    <X size={16} aria-hidden="true" />
                  </Button>
                }
                className="lg:flex-1"
                bodyClassName="p-4 sm:p-5 lg:overflow-y-auto"
              >
                {courseForm}
              </Panel>
            ) : selectedCourse ? (
              <Panel
                title={selectedCourse.subject}
                meta={selectedCourse.code}
                actions={
                  <Button variant="outline" size="sm" onClick={() => openForm(selectedCourse)} className="gap-1.5">
                    <Pencil size={14} aria-hidden="true" />
                    Edit
                  </Button>
                }
                className="lg:flex-1"
                bodyClassName="flex flex-col gap-5 p-4 sm:p-5 lg:overflow-y-auto"
              >
                <CourseDetail course={selectedCourse} onOpenSubject={setOpenSubject} />
              </Panel>
            ) : (
              <Panel className="lg:flex-1" bodyClassName="flex items-center justify-center">
                <EmptyState
                  title="Pick a section"
                  description="Its weekly slots and the students' comments show up here."
                />
              </Panel>
            )}
          </div>
        )}
      </div>

      {/* ── Detail / form below lg: a dialog over the list ── */}
      {!isDesktop && (
        <AppDialog
          open={showForm || selectedCourse !== null}
          onOpenChange={(open) => {
            if (open) return
            if (showForm) closeForm()
            else setSelectedCourse(null)
          }}
          title={showForm ? (editingCourse ? "Edit course" : "New course") : selectedCourse?.subject ?? ""}
          description={showForm ? (editingCourse ? `Code ${editingCourse.code}` : undefined) : selectedCourse ? `Code ${selectedCourse.code}` : undefined}
          headerActions={
            !showForm && selectedCourse ? (
              <Button variant="outline" size="sm" onClick={() => openForm(selectedCourse)} className="gap-1.5">
                <Pencil size={14} aria-hidden="true" />
                Edit
              </Button>
            ) : undefined
          }
          bodyClassName="flex flex-col gap-5 p-4 sm:p-5"
        >
          {showForm ? courseForm : selectedCourse ? <CourseDetail course={selectedCourse} onOpenSubject={setOpenSubject} /> : null}
        </AppDialog>
      )}

      <SubjectDialog subject={openSubject} onClose={() => setOpenSubject(null)} />

      {/* ── Modal: Bulk import ── */}
      <AppDialog
        open={showBulk}
        onOpenChange={setShowBulk}
        size="lg"
        title="Bulk import courses"
        description="One line per course"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowBulk(false)} disabled={bulkLoading}>
              Close
            </Button>
            <Button onClick={handleBulkImport} disabled={bulkLoading || !bulkText.trim()}>
              {bulkLoading ? "Importing…" : "Import"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <code className="block overflow-x-auto whitespace-nowrap rounded bg-muted p-2 text-xs text-foreground">
            COURSE | CODE | PROFESSOR | DAY HH:MM-HH:MM, DAY HH:MM-HH:MM | ROOM, ROOM
          </code>
          <p className="text-xs text-muted-foreground">Days: full name or 3-letter abbreviation. Rooms optional.</p>
          <Textarea
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            rows={8}
            placeholder={"CALCULUS I | 1001 | John Doe | Monday 07:00-09:00, Wednesday 07:00-09:00 | Room 101, Room 101\nPHYSICS I | 2002 | Jane Smith | TUE 10:00-12:00 | Lab 3"}
            className="bg-background font-mono text-xs"
            disabled={bulkLoading}
          />

          {bulkParseError && (
            <div role="alert" className="rounded border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {bulkParseError}
            </div>
          )}

          {bulkResult && (
            <div className="space-y-1 rounded bg-muted px-3 py-2 text-sm">
              <p className="font-medium text-foreground">
                {bulkResult.created_count} created, {bulkResult.error_count} with error
              </p>
              {bulkResult.errors.length > 0 && (
                <ul className="max-h-32 space-y-0.5 overflow-y-auto text-xs text-destructive">
                  {bulkResult.errors.map((e, i) => (
                    <li key={i}>
                      Row {e.index + 1}{e.code ? ` (code ${e.code})` : ""}: {e.detail}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </AppDialog>
    </AppShell>
  )
}

// Autocomplete functions for the form
/** A section's professor, week thumbnail, slots and comments (right panel on lg+, dialog below). */
function CourseDetail({
  course,
  onOpenSubject,
}: {
  course: Course
  onOpenSubject: (s: { id: number; name: string }) => void
}) {
  return (
    <>
      <p className="flex min-w-0 items-center justify-between gap-2 text-sm text-muted-foreground">
        <span className="min-w-0 truncate" title={course.teacher_full_name ?? NO_INSTRUCTOR}>
          {course.teacher_full_name ?? NO_INSTRUCTOR}
        </span>
        {typeof course.subject_id === "number" && (
          <button
            type="button"
            onClick={() => onOpenSubject({ id: course.subject_id as number, name: course.subject })}
            aria-haspopup="dialog"
            className="shrink-0 text-primary underline-offset-4 hover:underline"
          >
            About this subject
          </button>
        )}
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <div>
          <p className="mb-1.5 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">Week</p>
          <MiniWeek
            matrix={courseMatrix(course)}
            colorOf={() => "var(--primary)"}
            cellClassName="h-2.5"
            className="max-w-[12rem] border border-border"
          />
        </div>
        <div className="min-w-0">
          <p className="mb-1.5 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">Schedule</p>
          <ul className="flex flex-col gap-1.5">
            {course.schedules.map((schedule, idx) => (
              <li
                key={idx}
                className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-2.5 py-1.5 text-sm"
                style={blockStyle("var(--primary)", 10)}
              >
                <span className="font-medium text-foreground">{schedule.day ?? "To be determined"}</span>
                {schedule.start_time && schedule.end_time && (
                  <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                    <Clock size={12} aria-hidden="true" />
                    {fmtTime(schedule.start_time)}–{fmtTime(schedule.end_time)}
                  </span>
                )}
                {dateRange(schedule.start_date, schedule.end_date) && (
                  <span className="font-mono text-xs text-muted-foreground">{dateRange(schedule.start_date, schedule.end_date)}</span>
                )}
                {schedule.location && (
                  <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    <MapPin size={12} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">{schedule.location}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-border pt-4">
        <CommentSection courseId={course.id.toString()} />
      </div>
    </>
  )
}

async function fetchSubjectSuggestions(query: string): Promise<string[]> {
  try {
    const res = await fetch(getApiUrl(`/courses/search/subjects?query=${encodeURIComponent(query)}`))
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data.map((d: { subject: string }) => d.subject) : []
  } catch {
    return []
  }
}

async function fetchTeacherSuggestions(query: string): Promise<string[]> {
  try {
    const res = await fetch(getApiUrl(`/courses/search/teacher-names?query=${encodeURIComponent(query)}`))
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data.map((d: { full_name: string }) => d.full_name) : []
  } catch {
    return []
  }
}

async function fetchLocationSuggestions(query: string): Promise<string[]> {
  try {
    const res = await fetch(getApiUrl(`/courses/search/locations?query=${encodeURIComponent(query)}`))
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data.map((d: { location: string }) => d.location) : []
  } catch {
    return []
  }
}

// ── Bulk import parser ──────────────────────────────────────────
// Format per line:
//   COURSE | CODE | PROFESSOR | DAY HH:MM-HH:MM, DAY HH:MM-HH:MM | ROOM, ROOM
// Day accepts full name (Monday/Monday…) or abbreviation (MON, MON, TUE, TUE…).
// Room column is optional; if provided, must have one room per slot.
const BULK_DAY_MAP: Record<string, string> = {
  lun: "Monday", lunes: "Monday", mon: "Monday", monday: "Monday",
  mar: "Tuesday", mart: "Tuesday", martes: "Tuesday", tue: "Tuesday", tuesday: "Tuesday",
  mie: "Wednesday", mier: "Wednesday", mierc: "Wednesday", miercoles: "Wednesday", miércoles: "Wednesday", wed: "Wednesday", wednesday: "Wednesday",
  jue: "Thursday", jueves: "Thursday", thu: "Thursday", thur: "Thursday", thursday: "Thursday",
  vie: "Friday", viernes: "Friday", fri: "Friday", friday: "Friday",
  sab: "Saturday", sáb: "Saturday", sabado: "Saturday", sábado: "Saturday", sat: "Saturday", saturday: "Saturday",
  dom: "Sunday", domingo: "Sunday", sun: "Sunday", sunday: "Sunday",
}

interface ParsedSchedule {
  day: string
  start_time: string
  end_time: string
  location?: string
}
interface ParsedCourse {
  subject: string
  code: number
  teacher_name: string
  schedules: ParsedSchedule[]
}

function parseBulkText(text: string): ParsedCourse[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean)
  const courses: ParsedCourse[] = []

  lines.forEach((line, i) => {
    const ln = i + 1
    const parts = line.split("|").map((p) => p.trim())
    if (parts.length < 4) {
      throw new Error(`Line ${ln}: missing fields. Use: COURSE | CODE | PROFESSOR | DAY HH:MM-HH:MM | ROOM`)
    }
    const [subject, codeRaw, teacher, slotsRaw, locationsRaw] = parts
    if (!subject) throw new Error(`Line ${ln}: course is empty.`)
    const code = Number.parseInt(codeRaw)
    if (!Number.isInteger(code)) throw new Error(`Line ${ln}: invalid code '${codeRaw}'.`)
    if (!teacher) throw new Error(`Line ${ln}: professor is empty.`)

    const slotTokens = slotsRaw.split(",").map((s) => s.trim()).filter(Boolean)
    if (slotTokens.length === 0) throw new Error(`Line ${ln}: no time slots.`)
    const locationTokens = (locationsRaw || "").split(",").map((s) => s.trim())

    const schedules: ParsedSchedule[] = slotTokens.map((tok, si) => {
      // "DAY HH:MM-HH:MM"
      const m = tok.match(/^(\S+)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/)
      if (!m) throw new Error(`Line ${ln}: invalid time slot '${tok}'. Use 'Day HH:MM-HH:MM'.`)
      const dayKey = m[1].toLowerCase()
      const day = BULK_DAY_MAP[dayKey]
      if (!day) throw new Error(`Line ${ln}: unknown day '${m[1]}'.`)
      const pad = (t: string) => (t.length === 4 ? "0" + t : t)
      const loc = locationTokens[si] || locationTokens[0] || undefined
      return { day, start_time: pad(m[2]), end_time: pad(m[3]), location: loc || undefined }
    })

    courses.push({ subject, code, teacher_name: teacher, schedules })
  })

  return courses
}

// Integrated form component
function CourseFormComponent({
  course,
  onSave,
  onCancel,
  onError,
}: {
  course: Course | null
  onSave: () => void
  onCancel: () => void
  onError: (error: string) => void
}) {
  const [formData, setFormData] = useState({
    subject: course?.subject || "",
    code: course?.code?.toString() || "",
    // Backend returns teacher_full_name; PUT/POST payload uses teacher_name
    teacher_name: course?.teacher_full_name || "",
  })
  const [schedules, setSchedules] = useState<Schedule[]>(
    course?.schedules?.length
      ? course.schedules.map((s) => ({ ...s, start_time: fmtTime(s.start_time), end_time: fmtTime(s.end_time) }))
      : [{ day: "Monday", start_time: "08:00", end_time: "10:00" }]
  )
  const [saving, setSaving] = useState(false)

  const handleSubmit = async () => {
    // Basic validations
    if (!formData.subject.trim() || formData.subject.length > 100) {
      onError("Course name must be between 1 and 100 characters")
      return
    }
    if (!formData.code || parseInt(formData.code) <= 0) {
      onError("Code must be a positive number")
      return
    }
    if (!formData.teacher_name.trim() || formData.teacher_name.length > 100) {
      onError("Professor name must be between 1 and 100 characters")
      return
    }
    if (schedules.length === 0 || schedules.length > 10) {
      onError("Must have between 1 and 10 schedules")
      return
    }

    if (schedules.some((s) => !s.day || !s.start_time || !s.end_time)) {
      onError("Every slot needs a day, a start time and an end time")
      return
    }
    if (schedules.some((s) => fmtTime(s.end_time) <= fmtTime(s.start_time))) {
      onError("Each slot must end after it starts")
      return
    }
    if (schedules.some((s) => !s.start_date !== !s.end_date)) {
      onError("Give both dates of a slot, or neither (whole term)")
      return
    }
    if (schedules.some((s) => s.start_date && s.end_date && s.end_date < s.start_date)) {
      onError("A slot's end date cannot be before its start date")
      return
    }

    // Deduplicate identical schedules (same day, times and dates); empty dates mean the whole term
    const normalized = schedules.map((s) => ({
      ...s,
      start_time: fmtTime(s.start_time),
      end_time: fmtTime(s.end_time),
      start_date: s.start_date || null,
      end_date: s.end_date || null,
    }))
    const dedupedSchedules = normalized.filter((s, index, arr) =>
      arr.findIndex(
        (x) => x.day === s.day && x.start_time === s.start_time && x.end_time === s.end_time &&
          x.start_date === s.start_date && x.end_date === s.end_date
      ) === index
    )

    try {
      setSaving(true)
      onError("")

      const payload = {
        subject: formData.subject.trim(),
        code: parseInt(formData.code),
        teacher_name: formData.teacher_name.trim(),
        schedules: dedupedSchedules,
      }

      const url = course ? getApiUrl(`/courses/${course.id}`) : getApiUrl("/courses")
      const method = course ? "PUT" : "POST"

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify(payload),
      })

      if (response.ok) {
        onSave()
      } else {
        onError(await apiErrorMessage(response, "Couldn't save the course.", {
          403: "Only creators can create or edit courses.",
        }))
      }
    } catch (err) {
      onError(getErrorMessage(err, "Couldn't save the course."))
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  const addSchedule = () => {
    if (schedules.length < 10) {
      setSchedules([...schedules, { day: "Monday", start_time: "08:00", end_time: "10:00" }])
    }
  }

  const removeSchedule = (index: number) => {
    if (schedules.length > 1) {
      setSchedules(schedules.filter((_, i) => i !== index))
    }
  }

  const updateSchedule = (index: number, field: keyof Schedule, value: string) => {
    const updated = [...schedules]
    updated[index] = { ...updated[index], [field]: value }
    setSchedules(updated)
  }

  return (
    <div className="flex flex-col gap-5">

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="subject">Course *</Label>
          <AutocompleteInput
            id="subject"
            value={formData.subject}
            onChange={(v) => setFormData({ ...formData, subject: v })}
            fetchSuggestions={fetchSubjectSuggestions}
            placeholder="e.g. Calculus I"
            maxLength={100}
            className="bg-background"
          />
        </div>

        <div>
          <Label htmlFor="code">Code *</Label>
          <Input
            id="code"
            type="number"
            value={formData.code}
            onChange={(e) => setFormData({ ...formData, code: e.target.value })}
            placeholder="e.g. 1001"
            min="1"
            className="bg-background"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="teacher">Professor *</Label>
        <AutocompleteInput
          id="teacher"
          value={formData.teacher_name}
          onChange={(v) => setFormData({ ...formData, teacher_name: v })}
          fetchSuggestions={fetchTeacherSuggestions}
          placeholder="e.g. Dr. John Doe"
          maxLength={100}
          className="bg-background"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <Label>
            Schedule <span className="font-mono text-xs font-normal text-muted-foreground">{schedules.length}/10</span>
          </Label>
          <Button
            onClick={addSchedule}
            disabled={schedules.length >= 10}
            size="sm"
            variant="outline"
            className="gap-1"
          >
            <Plus size={14} />
            Add
          </Button>
        </div>

        <div className="space-y-3">
          {schedules.map((schedule, index) => (
            <div key={index} className="space-y-2 rounded-lg p-3" style={blockStyle("var(--primary)", 8)}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">Slot {index + 1}</span>
                <Button
                  onClick={() => removeSchedule(index)}
                  disabled={schedules.length === 1}
                  size="sm"
                  variant="ghost"
                  className="h-8 text-destructive hover:bg-destructive/10"
                  aria-label={`Remove slot ${index + 1}`}
                  title="Remove slot"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </div>
              {/* Day, start, end: day takes a full row on phones */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <Label className="text-xs">Day</Label>
                  <select
                    value={schedule.day ?? ""}
                    onChange={(e) => updateSchedule(index, "day", e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                  >
                    {!schedule.day && <option value="" disabled>To be determined</option>}
                    {DAY_NAMES.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <Label className="text-xs">Start</Label>
                  <Input
                    type="time"
                    value={schedule.start_time ?? ""}
                    onChange={(e) => updateSchedule(index, "start_time", e.target.value)}
                    className="bg-background mt-1"
                  />
                </div>

                <div className="min-w-0">
                  <Label className="text-xs">End</Label>
                  <Input
                    type="time"
                    value={schedule.end_time ?? ""}
                    onChange={(e) => updateSchedule(index, "end_time", e.target.value)}
                    className="bg-background mt-1"
                  />
                </div>
              </div>

              {/* Dates (optional): a block that meets only part of the term */}
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <Label className="text-xs">From</Label>
                  <Input
                    type="date"
                    value={schedule.start_date ?? ""}
                    onChange={(e) => updateSchedule(index, "start_date", e.target.value)}
                    className="bg-background mt-1 h-8 text-sm"
                  />
                </div>
                <div className="min-w-0">
                  <Label className="text-xs">Until</Label>
                  <Input
                    type="date"
                    value={schedule.end_date ?? ""}
                    onChange={(e) => updateSchedule(index, "end_date", e.target.value)}
                    className="bg-background mt-1 h-8 text-sm"
                  />
                </div>
              </div>

              {/* Secondary row: room (optional) */}
              <div>
                <Label className="text-xs">Room (optional)</Label>
                <AutocompleteInput
                  value={schedule.location || ""}
                  onChange={(v) => updateSchedule(index, "location", v)}
                  fetchSuggestions={fetchLocationSuggestions}
                  placeholder="e.g. Room 101"
                  maxLength={200}
                  className="bg-background h-8 text-sm mt-1"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-3 border-t border-border pt-4">
        <Button onClick={onCancel} variant="outline" className="flex-1">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={saving} className="flex-1 font-semibold">
          {saving ? "Saving…" : course ? "Save changes" : "Create course"}
        </Button>
      </div>
    </div>
  )
}
