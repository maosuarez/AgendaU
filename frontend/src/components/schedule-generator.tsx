"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { AlertCircle, Plus, X, Loader, Pencil, Check, ArrowRight, History } from "lucide-react"
import Link from "next/link"
import { MAX_WEEK_COURSES, normalizeSubjectKey, useMyWeek, type GeneratorCourse } from "@/lib/my-week"
import { MultiSelect } from "@/components/multi-select"
import { SubjectSearch } from "@/components/subject-search"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { ScheduleDisplay, type ScheduleResponse } from "@/components/schedule-display"
import { FreeTimeGrid, type FreeTime } from "@/components/free-time-grid"
import { PageHeader } from "@/components/app/page-header"
import { useActiveTerm } from "@/lib/terms"
import { Notice, Panel } from "@/components/app/panel"
import { courseColor, summarizeCredits } from "@/lib/schedule"

// Request shape of /generate-schedules: subject -> chosen professors and codes
type PreferencesPayload = Record<string, { profesores: string[]; codes: number[]; catalog_code?: string }>

function buildPreferences(courses: GeneratorCourse[]): PreferencesPayload {
  const prefs: PreferencesPayload = {}
  for (const course of courses) {
    if (!course.subject.trim()) continue
    prefs[course.subject] = {
      profesores: course.teachers,
      codes: course.codes.map((c) => Number.parseInt(c, 10)).filter((n) => Number.isInteger(n)),
      ...(course.catalogCode ? { catalog_code: course.catalogCode } : {}),
    }
  }
  return prefs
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

async function fetchSubjectOptions(subject: string): Promise<{ codes: string[]; teachers: string[] }> {
  const query = new URLSearchParams({ subject })
  const headers = { Authorization: `Bearer ${localStorage.getItem("authToken")}` }
  const [codesResponse, teachersResponse] = await Promise.all([
    fetch(getApiUrl(`/courses/search/codes?${query}`), { headers }),
    fetch(getApiUrl(`/courses/search/teachers?${query}`), { headers }),
  ])
  const failed = !codesResponse.ok ? codesResponse : !teachersResponse.ok ? teachersResponse : null
  if (failed) {
    throw new Error(await apiErrorMessage(failed, `Couldn't load the codes and professors for ${subject}.`))
  }
  const codesData = await codesResponse.json()
  const teachersData = await teachersResponse.json()
  const codes = Array.isArray(codesData) ? codesData.map((item) => String(item.code)) : []
  const teachers = Array.isArray(teachersData) ? teachersData.map((item) => item.full_name) : []
  return { codes, teachers }
}

async function fetchSubjectCredits(subject: string, catalogCode?: string | null): Promise<number | null> {
  const query = new URLSearchParams({ query: subject })
  const response = await fetch(getApiUrl(`/courses/search/subjects?${query}`), {
    headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
  })
  if (!response.ok) return null
  const data = await response.json()
  if (!Array.isArray(data)) return null
  const key = normalizeSubjectKey(subject)
  const hit =
    (catalogCode ? data.find((item) => item.catalog_code === catalogCode) : undefined) ??
    data.find((item) => typeof item.subject === "string" && normalizeSubjectKey(item.subject) === key)
  return typeof hit?.credits === "number" ? hit.credits : null
}

export function ScheduleGenerator() {
  const activeTerm = useActiveTerm()
  const myWeek = useMyWeek(activeTerm)
  const courses = myWeek.week.courses
  const freeTime: FreeTime = myWeek.week.freetime

  useEffect(() => {
    myWeek.ensureMigrated()
  }, [myWeek])

  // Hydrate availableCodes / availableTeachers / credits for cards added from Explore, Courses, or earlier sessions
  const hydratingRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!activeTerm) return
    const pending = courses.filter(
      (c) =>
        c.subject.trim() &&
        (c.availableCodes === undefined || c.credits === undefined) &&
        !hydratingRef.current.has(c.id),
    )
    if (pending.length === 0) return
    for (const c of pending) {
      hydratingRef.current.add(c.id)
      const needOptions = c.availableCodes === undefined
      const needCredits = c.credits === undefined
      Promise.all([
        needOptions ? fetchSubjectOptions(c.subject) : Promise.resolve(null),
        needCredits ? fetchSubjectCredits(c.subject, c.catalogCode) : Promise.resolve(undefined),
      ])
        .then(([options, credits]) => {
          myWeek.setCourses((prev) =>
            prev.map((item) =>
              item.id === c.id
                ? {
                    ...item,
                    ...(options
                      ? {
                          codes: item.codes.filter((code) => options.codes.includes(code)),
                          availableCodes: options.codes,
                          availableTeachers: options.teachers,
                        }
                      : {}),
                    ...(credits !== undefined ? { credits } : {}),
                  }
                : item,
            ),
          )
        })
        .catch(() => {
          // Keep card intact even if options fail to load temporarily
        })
        .finally(() => {
          hydratingRef.current.delete(c.id)
        })
    }
  }, [activeTerm, courses, myWeek])

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [generatedSchedules, setGeneratedSchedules] = useState<ScheduleResponse[]>([])
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null)
  const [showingScheduleDisplay, setShowingScheduleDisplay] = useState(false)
  const [savedSchedulesBanner, setSavedSchedulesBanner] = useState<ScheduleResponse[] | null>(
    loadSavedSchedulesBanner,
  )

  useEffect(() => {
    if (generatedSchedules.length > 0) {
      try {
        localStorage.setItem("lastGeneratedSchedules_v2", JSON.stringify(generatedSchedules))
      } catch {
        // Silently ignore write errors
      }
    }
  }, [generatedSchedules])

  const handleSubjectSelect = async (
    courseId: string,
    subject: string,
    catalogCode: string | null = null,
    credits: number | null = null,
  ): Promise<boolean> => {
    const key = normalizeSubjectKey(subject)
    if (courses.some((c) => c.id !== courseId && c.subject && normalizeSubjectKey(c.subject) === key)) {
      setError(`${subject} is already in your courses.`)
      return false
    }

    try {
      const { codes: codesList, teachers: teachersList } = await fetchSubjectOptions(subject)
      if (codesList.length === 0) {
        setError("No sections found for this course")
        return false
      }

      myWeek.setCourses((prevCourses) => {
        if (prevCourses.some((c) => c.id !== courseId && c.subject && normalizeSubjectKey(c.subject) === key)) {
          return prevCourses
        }
        const existingIndex = prevCourses.findIndex((c) => c.id === courseId)
        const newCourse: GeneratorCourse = {
          id: courseId,
          subject,
          catalogCode,
          credits,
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
      return true
    } catch (err) {
      setError(getErrorMessage(err, `Couldn't load the codes and professors for ${subject}.`))
      return false
    }
  }

  const addCourse = () => {
    if (!myWeek.ready || courses.length >= MAX_WEEK_COURSES) return
    myWeek.setCourses((prev) => [...prev, { id: Date.now().toString(), subject: "", teachers: [], codes: [] }])
  }

  const removeCourse = (id: string) => {
    myWeek.setCourses((prev) => prev.filter((c) => c.id !== id))
    if (editingCourseId === id) setEditingCourseId(null)
  }

  const updateCourse = (id: string, field: "teachers" | "codes", value: (string | number)[]) => {
    const normalized = value.map(String)
    myWeek.setCourses((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: normalized } : c)))
  }

  const handleGenerateSchedule = async () => {
    setError("")
    setLoading(true)

    try {
      const payload = {
        preferencias: buildPreferences(courses),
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
        setError(await apiErrorMessage(response, "Couldn't generate schedules.", {
          404: "No conflict-free combination fits these choices. Try fewer restrictions (professors, codes or free time).",
        }))
        return
      }

      const data = await response.json()
      setGeneratedSchedules(Array.isArray(data) ? data : [data])
      setShowingScheduleDisplay(true)
      // The results replace this view: start them from the top, not where the course list was scrolled
      window.scrollTo({ top: 0 })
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
        preferencias: buildPreferences(courses),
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

  const chosenCourses = courses.filter((c) => c.subject.trim())
  const chosenCredits = summarizeCredits(chosenCourses)
  const creditsTitle = chosenCredits?.partial
    ? `Known credits only (${chosenCredits.missingCount} ${chosenCredits.missingCount === 1 ? "course has" : "courses have"} unknown credits)`
    : undefined
  const blockedHours = Object.values(freeTime).reduce((n, hours) => n + hours.length, 0)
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

  const generateBar = (
    <div className="flex items-center gap-3">
      {/* One line on every screen: short labels on phones */}
      <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
        {chosenCourses.length === 0 ? (
          <>
            <span className="sm:hidden">No courses yet</span>
            <span className="hidden sm:inline">Add at least one course</span>
          </>
        ) : (
          <>
            {chosenCourses.length}
            <span className="hidden sm:inline"> {chosenCourses.length === 1 ? "course" : "courses"}</span>
            {chosenCredits && (
              <>
                <span aria-hidden="true"> · </span>
                <span title={creditsTitle}>{chosenCredits.label}</span>
              </>
            )}
            <span aria-hidden="true"> · </span>
            {blockedHours} h<span className="hidden sm:inline"> free</span>
          </>
        )}
      </p>
      <Button onClick={handleGenerateSchedule} disabled={!canGenerate} size="lg" className="h-11 shrink-0 gap-2 px-5 font-semibold">
        {loading ? (
          <>
            <Loader size={16} className="animate-spin" aria-hidden="true" />
            <span className="sm:hidden">Generating</span>
            <span className="hidden sm:inline">Generating…</span>
          </>
        ) : (
          <>
            <span>Generate<span className="hidden sm:inline"> schedules</span></span>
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
              <span className="text-muted-foreground">Last results<span className="hidden sm:inline"> saved</span></span>
              <Button
                size="sm"
                className="h-7 rounded-full px-3"
                onClick={() => {
                  setGeneratedSchedules(savedSchedulesBanner)
                  setShowingScheduleDisplay(true)
                  window.scrollTo({ top: 0 })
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

      <div className="grid grid-cols-1 gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(340px,5fr)_minmax(0,7fr)]">
        {/* ── Courses ── */}
        <Panel
          title="Your courses"
          meta={
            chosenCourses.length > 0
              ? chosenCredits
                ? <span title={creditsTitle}>{chosenCourses.length} · {chosenCredits.label}</span>
                : chosenCourses.length
              : undefined
          }
          description="Your active week across Generate and Explore. Leave sections or professors empty to accept any."
          actions={
            <Button variant="outline" size="sm" onClick={addCourse} disabled={!myWeek.ready || courses.length >= MAX_WEEK_COURSES} className="hidden gap-1.5 sm:inline-flex">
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
                className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background/60 p-3"
                style={{ borderLeft: `3px solid ${color}` }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {/* One line of name, one line of mono meta: never wraps on a phone */}
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-foreground" title={course.subject || undefined}>
                      {course.subject || <span className="text-muted-foreground">New course</span>}
                    </h3>
                    {(course.catalogCode || course.credits != null) && (
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {[course.catalogCode, course.credits != null ? `${course.credits} cr` : null].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  {course.subject && (
                    <button
                      onClick={() => setEditingCourseId(editingCourseId === course.id ? null : course.id)}
                      className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={editingCourseId === course.id ? `Keep ${course.subject}` : `Change ${course.subject}`}
                      title={editingCourseId === course.id ? "Keep this course" : "Change course"}
                    >
                      {editingCourseId === course.id ? <Check size={15} /> : <Pencil size={15} />}
                    </button>
                  )}
                  <button
                    onClick={() => removeCourse(course.id)}
                    className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Remove ${course.subject || "course"}`}
                    title="Remove"
                  >
                    <X size={15} />
                  </button>
                </div>

                {editing && (
                  <SubjectSearch
                    onSelectSubject={(subject, catalogCode, credits) => handleSubjectSelect(course.id, subject, catalogCode, credits)}
                    excludedSubjects={chosenCourses.filter((c) => c.id !== course.id).map((c) => c.subject)}
                    disabled={false}
                  />
                )}

                {!editing && (course.availableCodes?.length || course.availableTeachers?.length) ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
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

          {courses.length === 0 && (
            <p className="px-1 py-2 text-sm text-muted-foreground">
              No courses yet. Add the ones you want to take, or add subjects from{" "}
              <Link href="/explore" className="text-primary underline-offset-4 hover:underline">Explore</Link>.
            </p>
          )}
          <button
            onClick={addCourse}
            disabled={!myWeek.ready || courses.length >= MAX_WEEK_COURSES}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border font-mono text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <Plus size={14} aria-hidden="true" />
            {courses.length === 0 ? "Add a course" : "Add another course"}
          </button>
        </Panel>

        {/* ── Free time ── */}
        <FreeTimeGrid value={freeTime} onChange={myWeek.setFreetime} className="lg:min-h-0" />
      </div>

      {/* Mobile: the primary action stays on screen */}
      <div aria-hidden="true" className="h-16 lg:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm lg:hidden">
        {generateBar}
      </div>
    </>
  )
}
