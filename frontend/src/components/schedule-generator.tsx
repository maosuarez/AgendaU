"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { AlertCircle, Plus, X, Loader, Pencil, Check, ArrowRight, History } from "lucide-react"
import { MultiSelect } from "@/components/multi-select"
import { SubjectSearch } from "@/components/subject-search"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { ScheduleDisplay, type ScheduleResponse } from "@/components/schedule-display"
import { FreeTimeGrid, type FreeTime } from "@/components/free-time-grid"
import { PageHeader } from "@/components/app/page-header"
import { useActiveTerm } from "@/lib/terms"
import { Notice, Panel } from "@/components/app/panel"
import { courseColor, HOURS } from "@/lib/schedule"

interface CoursePreference {
  id: string
  subject: string
  teachers: string[]
  codes: string[]
  availableTeachers?: string[]
  availableCodes?: string[]
}

interface SelectionDraft {
  courses: CoursePreference[]
  freeTime: FreeTime
}

// Request shape of /generate-schedules: subject -> chosen professors and codes
type PreferencesPayload = Record<string, { profesores: string[]; codes: number[] }>

// Restore the selection draft (courses + free hours) saved by a previous session.
// Safe to read localStorage here: this component only renders client-side, behind ProtectedRoute.
function loadSelectionDraft(): SelectionDraft {
  try {
    const draft = localStorage.getItem("scheduleDraft_v2")
    if (draft) {
      const parsed = JSON.parse(draft)
      if (parsed && Array.isArray(parsed.courses) && parsed.courses.length > 0) {
        const freeTime = parsed.freeTime && typeof parsed.freeTime === "object" ? parsed.freeTime : {}
        // Drafts saved before duplicates were blocked may repeat a subject: keep the first one
        const seen = new Set<string>()
        const courses = (parsed.courses as CoursePreference[]).filter((c) => {
          if (!c.subject) return true
          if (seen.has(c.subject)) return false
          seen.add(c.subject)
          return true
        })
        return { courses, freeTime }
      }
    }
  } catch {
    localStorage.removeItem("scheduleDraft_v2")
  }
  return { courses: [{ id: Date.now().toString(), subject: "", teachers: [], codes: [] }], freeTime: {} }
}

// Restore the schedules generated in the previous session, if any (shown as a banner)
function loadSavedSchedulesBanner(): ScheduleResponse[] | null {
  try {
    const saved = localStorage.getItem("lastGeneratedSchedules_v2")
    if (saved) {
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch {
    localStorage.removeItem("lastGeneratedSchedules_v2")
  }
  return null
}

export function ScheduleGenerator() {
  const activeTerm = useActiveTerm()
  const [initialDraft] = useState(loadSelectionDraft)
  const [courses, setCourses] = useState<CoursePreference[]>(initialDraft.courses)
  const [freeTime, setFreeTime] = useState<FreeTime>(initialDraft.freeTime)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [generatedSchedules, setGeneratedSchedules] = useState<ScheduleResponse[]>([])
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null)
  const [showingScheduleDisplay, setShowingScheduleDisplay] = useState(false)
  const [savedSchedulesBanner, setSavedSchedulesBanner] = useState<ScheduleResponse[] | null>(
    loadSavedSchedulesBanner
  )

  // Persist selection draft whenever it changes.
  useEffect(() => {
    try {
      if (courses.length > 0) {
        localStorage.setItem("scheduleDraft_v2", JSON.stringify({ courses, freeTime }))
      }
    } catch {
      // Silently ignore write errors (e.g. private mode / quota exceeded)
    }
  }, [courses, freeTime])

  useEffect(() => {
    if (generatedSchedules.length > 0) {
      try {
        localStorage.setItem("lastGeneratedSchedules_v2", JSON.stringify(generatedSchedules))
      } catch {
        // Silently ignore write errors
      }
    }
  }, [generatedSchedules])

  // courseId is the card whose search was used (an empty new card or one being changed)
  const handleSubjectSelect = async (courseId: string, subject: string) => {
    if (courses.some((c) => c.id !== courseId && c.subject === subject)) {
      setError(`${subject} is already in your courses.`)
      return
    }

    try {
      const [codesResponse, teachersResponse] = await Promise.all([
        fetch(getApiUrl(`/courses/search/codes?subject=${encodeURIComponent(subject)}`), {
          headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
        }),
        fetch(getApiUrl(`/courses/search/teachers?subject=${encodeURIComponent(subject)}`), {
          headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
        }),
      ])

      const failed = !codesResponse.ok ? codesResponse : !teachersResponse.ok ? teachersResponse : null
      if (failed) {
        throw new Error(await apiErrorMessage(failed, `Couldn't load the codes and professors for ${subject}.`))
      }

      const codesData    = await codesResponse.json()
      const teachersData = await teachersResponse.json()

      const codesList   = Array.isArray(codesData)    ? codesData.map(item => item.code)          : []
      const teachersList= Array.isArray(teachersData) ? teachersData.map(item => item.full_name)  : []

      if (codesList.length === 0 || teachersList.length === 0) {
        setError(`No ${codesList.length === 0 ? "codes" : "professors"} found for this course`)
        return
      }

      setCourses((prevCourses) => {
        // Re-check against the latest state: another card may have taken it while the fetch ran
        if (prevCourses.some((c) => c.id !== courseId && c.subject === subject)) return prevCourses
        const existingIndex = prevCourses.findIndex((c) => c.id === courseId)
        const newCourse: CoursePreference = {
          id: courseId,
          subject,
          teachers: [],
          codes: [],
          availableTeachers: teachersList,
          availableCodes: codesList,
        }

        if (existingIndex >= 0) {
          const updated = [...prevCourses]
          updated[existingIndex] = { ...updated[existingIndex], ...newCourse }
          return updated
        }
        return [...prevCourses, newCourse]
      })

      setEditingCourseId(null)
      setError("")
    } catch (err) {
      setError(getErrorMessage(err, `Couldn't load the codes and professors for ${subject}.`))
    }
  }

  const addCourse = () => {
    setCourses([...courses, { id: Date.now().toString(), subject: "", teachers: [], codes: [] }])
  }

  const removeCourse = (id: string) => {
    setCourses(courses.filter((c) => c.id !== id))
    if (editingCourseId === id) setEditingCourseId(null)
  }

  const updateCourse = (id: string, field: string, value: string | (string | number)[]) => {
    setCourses(courses.map((c) => c.id === id ? { ...c, [field]: value } : c))
  }

  const handleGenerateSchedule = async () => {
    setError("")
    setLoading(true)

    try {
      const payload = {
        preferencias: courses.reduce((acc, course) => {
          if (course.subject) {
            acc[course.subject] = {
              profesores: course.teachers,
              codes: course.codes.map((c) => Number.parseInt(c as string)),
            }
          }
          return acc
        }, {} as PreferencesPayload),
        freetime: freeTime,
      }

      const response = await fetch(getApiUrl("/generate-schedules"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        // 400 names the course with no matching section; 422 lists the invalid fields
        setError(await apiErrorMessage(response, "Couldn't generate schedules.", {
          404: "No conflict-free combination fits these choices. Try fewer restrictions (professors, codes or free time).",
        }))
        return
      }

      const data = await response.json()
      setGeneratedSchedules(Array.isArray(data) ? data : [data])
      setShowingScheduleDisplay(true)
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't generate schedules."))
    } finally {
      setLoading(false)
    }
  }

  const handleGenerateMore = async () => {
    setError("")
    setLoading(true)
    try {
      const payload = {
        preferencias: courses.reduce((acc, course) => {
          if (course.subject) {
            acc[course.subject] = {
              profesores: course.teachers,
              codes: course.codes.map((c) => Number.parseInt(c as string)),
            }
          }
          return acc
        }, {} as PreferencesPayload),
        freetime: freeTime,
      }

      const response = await fetch(getApiUrl("/generate-schedules"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        setError(await apiErrorMessage(response, "Couldn't generate more schedules.", {
          404: "There are no more combinations for these choices.",
        }))
        return
      }

      const data = await response.json()
      const newSchedules = Array.isArray(data) ? data : [data]
      setGeneratedSchedules((prev) => [...prev, ...newSchedules])
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't generate schedules."))
    } finally {
      setLoading(false)
    }
  }


  const chosenCourses = courses.filter((c) => c.subject)
  const blockedHours = Object.values(freeTime).reduce(
    (n, hours) => n + hours.filter((h) => HOURS.includes(h)).length,
    0,
  )
  const canGenerate = chosenCourses.length > 0 && !loading

  if (showingScheduleDisplay && generatedSchedules.length > 0) {
    return (
      <ScheduleDisplay
        schedules={generatedSchedules}
        onBack={() => {
          setShowingScheduleDisplay(false)
          setGeneratedSchedules([])
          localStorage.removeItem("lastGeneratedSchedules_v2")
          setSavedSchedulesBanner(null)
        }}
        onGenerateMore={handleGenerateMore}
        generatingMore={loading}
        error={error}
      />
    )
  }

  // Summary + the one primary action. Rendered in the courses panel footer (lg+)
  // and in a sticky bottom bar (mobile), so it is always on screen.
  const generateBar = (
    <div className="flex items-center gap-3">
      <p className="min-w-0 flex-1 font-mono text-xs text-muted-foreground">
        {chosenCourses.length === 0 ? (
          "Add at least one course"
        ) : (
          <>
            {chosenCourses.length} {chosenCourses.length === 1 ? "course" : "courses"}
            <span aria-hidden="true"> · </span>
            {blockedHours} h free
          </>
        )}
      </p>
      <Button onClick={handleGenerateSchedule} disabled={!canGenerate} size="lg" className="h-11 gap-2 px-5 font-semibold">
        {loading ? (
          <>
            <Loader size={16} className="animate-spin" aria-hidden="true" />
            Generating…
          </>
        ) : (
          <>
            Generate schedules
            <ArrowRight size={16} aria-hidden="true" />
          </>
        )}
      </Button>
    </div>
  )

  return (
    <>
      <PageHeader
        eyebrow={activeTerm ? `Schedule generator · Term ${activeTerm}` : "Schedule generator"}
        title="Pick your courses,"
        accent="keep your hours free."
        actions={
          savedSchedulesBanner && (
            <div className="flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-3 pr-1 text-sm">
              <History size={14} aria-hidden="true" className="text-primary" />
              <span className="text-muted-foreground">Last results saved</span>
              <Button
                size="sm"
                className="h-7 rounded-full px-3"
                onClick={() => {
                  setGeneratedSchedules(savedSchedulesBanner)
                  setShowingScheduleDisplay(true)
                  setSavedSchedulesBanner(null)
                }}
              >
                Open
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                className="size-7 rounded-full"
                aria-label="Discard last results"
                title="Discard"
                onClick={() => {
                  localStorage.removeItem("lastGeneratedSchedules_v2")
                  setSavedSchedulesBanner(null)
                }}
              >
                <X size={14} aria-hidden="true" />
              </Button>
            </div>
          )
        }
      />

      {error && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </Notice>
      )}

      <div className="grid gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(340px,5fr)_minmax(0,7fr)]">
        {/* ── Courses ── */}
        <Panel
          title="Your courses"
          meta={chosenCourses.length > 0 ? chosenCourses.length : undefined}
          description="Leave sections or professors empty to accept any."
          actions={
            <Button variant="outline" size="sm" onClick={addCourse} className="gap-1.5">
              <Plus size={14} aria-hidden="true" />
              Add course
            </Button>
          }
          footer={generateBar}
          footerClassName="hidden lg:block"
          bodyClassName="flex flex-col gap-3 p-3 sm:p-4 lg:overflow-y-auto"
        >
          {courses.map((course) => {
            const colorIdx = chosenCourses.findIndex((c) => c.id === course.id)
            const color = colorIdx >= 0 ? courseColor(colorIdx) : "var(--border)"
            const editing = editingCourseId === course.id || !course.subject
            return (
              <article
                key={course.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3"
                style={{ borderLeft: `3px solid ${color}` }}
              >
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                    {course.subject || <span className="text-muted-foreground">New course</span>}
                  </h3>
                  {course.subject && (
                    <button
                      onClick={() => setEditingCourseId(editingCourseId === course.id ? null : course.id)}
                      className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={editingCourseId === course.id ? `Keep ${course.subject}` : `Change ${course.subject}`}
                      title={editingCourseId === course.id ? "Keep this course" : "Change course"}
                    >
                      {editingCourseId === course.id ? <Check size={15} /> : <Pencil size={15} />}
                    </button>
                  )}
                  {courses.length > 1 && (
                    <button
                      onClick={() => removeCourse(course.id)}
                      className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Remove ${course.subject || "course"}`}
                      title="Remove"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                {editing && (
                  <SubjectSearch
                    onSelectSubject={(subject) => handleSubjectSelect(course.id, subject)}
                    excludedSubjects={chosenCourses.filter((c) => c.id !== course.id).map((c) => c.subject)}
                    disabled={false}
                  />
                )}

                {!editing && (course.availableCodes?.length || course.availableTeachers?.length) ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    {course.availableCodes && course.availableCodes.length > 0 && (
                      <MultiSelect
                        label="Sections"
                        placeholder="Any section"
                        options={course.availableCodes.map((c) => c.toString())}
                        selected={course.codes}
                        onChange={(codes) => updateCourse(course.id, "codes", codes)}
                      />
                    )}
                    {course.availableTeachers && course.availableTeachers.length > 0 && (
                      <MultiSelect
                        label="Professors"
                        placeholder="Any professor"
                        options={course.availableTeachers}
                        selected={course.teachers}
                        onChange={(teachers) => updateCourse(course.id, "teachers", teachers)}
                      />
                    )}
                  </div>
                ) : null}
              </article>
            )
          })}

          <button
            onClick={addCourse}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border font-mono text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={14} aria-hidden="true" />
            drop another course here
          </button>
        </Panel>

        {/* ── Free time ── */}
        <FreeTimeGrid value={freeTime} onChange={setFreeTime} className="lg:min-h-0" />
      </div>

      {/* Mobile: the primary action stays on screen */}
      <div aria-hidden="true" className="h-16 lg:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm lg:hidden">
        {generateBar}
      </div>
    </>
  )
}
