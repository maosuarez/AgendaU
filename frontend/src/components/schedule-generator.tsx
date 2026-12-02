"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { AlertCircle, Plus, X, Loader, Edit2, Check } from "lucide-react"
import { MultiSelect } from "@/components/multi-select"
import { SubjectSearch } from "@/components/subject-search"
import { getApiUrl } from "@/lib/api-client"
import { ScheduleDisplay, type ScheduleResponse } from "@/components/schedule-display"

interface CoursePreference {
  id: string
  subject: string
  teachers: string[]
  codes: string[]
  availableTeachers?: string[]
  availableCodes?: string[]
}

interface FreeTime {
  [key: string]: number[]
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
        return { courses: parsed.courses, freeTime }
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

const DAYS_OF_WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const DAY_LABELS: { [key: string]: string } = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
}

export function ScheduleGenerator() {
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

  const handleSubjectSelect = async (subject: string) => {
    const courseId = editingCourseId || `new-${Date.now()}`

    try {
      const [codesResponse, teachersResponse] = await Promise.all([
        fetch(getApiUrl(`/courses/search/codes?subject=${encodeURIComponent(subject)}`), {
          headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
        }),
        fetch(getApiUrl(`/courses/search/teachers?subject=${encodeURIComponent(subject)}`), {
          headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
        }),
      ])

      if (!codesResponse.ok || !teachersResponse.ok) {
        throw new Error("Error fetching codes or teachers")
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
      if (err instanceof TypeError) {
        setError("No connection. Check your internet and try again.")
      } else {
        setError("Error loading codes and professors. Try again.")
      }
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

  const toggleFreeTime = (day: string, hour: number) => {
    setFreeTime((prev) => {
      const dayFreeTime = prev[day] || []
      return dayFreeTime.includes(hour)
        ? { ...prev, [day]: dayFreeTime.filter((h) => h !== hour) }
        : { ...prev, [day]: [...dayFreeTime, hour].sort((a, b) => a - b) }
    })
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
        if (response.status === 401)      setError("Your session has expired. Please log in again.")
        else if (response.status === 404) setError("No combinations found. Try with fewer restrictions.")
        else if (response.status === 422) setError("The submitted data is invalid. Check your selections.")
        else if (response.status >= 500)  setError("The server is not available. Please try again later.")
        else                              setError("Error generating schedules. Try again.")
        setLoading(false)
        return
      }

      const data = await response.json()
      setGeneratedSchedules(Array.isArray(data) ? data : [data])
      setShowingScheduleDisplay(true)
    } catch (err) {
      setError(err instanceof TypeError
        ? "No connection. Check your internet and try again."
        : "Error generating schedules. Try again."
      )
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
        if (response.status === 401)      setError("Your session has expired. Please log in again.")
        else if (response.status === 404) setError("No more combinations found.")
        else                              setError("Error generating more schedules. Try again.")
        return
      }

      const data = await response.json()
      const newSchedules = Array.isArray(data) ? data : [data]
      setGeneratedSchedules((prev) => [...prev, ...newSchedules])
    } catch (err) {
      setError(err instanceof TypeError
        ? "No connection. Check your internet and try again."
        : "Error generating schedules. Try again."
      )
    } finally {
      setLoading(false)
    }
  }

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
      />
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

      {/* Previous session banner */}
      {savedSchedulesBanner && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-secondary border border-border rounded-lg"
        >
          <p className="text-sm text-secondary-foreground font-medium">
            You have a saved schedule from your previous session
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                setGeneratedSchedules(savedSchedulesBanner)
                setShowingScheduleDisplay(true)
                setSavedSchedulesBanner(null)
              }}
            >
              View schedule
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                localStorage.removeItem("lastGeneratedSchedules_v2")
                setSavedSchedulesBanner(null)
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">AgendaU</h1>
        <p className="text-muted-foreground mt-1">
          Add your courses and block the hours when you don&apos;t want to have class.
        </p>
      </div>

      {/* Global error */}
      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 px-4 py-3 bg-destructive/8 border border-destructive/30 rounded-lg text-destructive text-sm"
        >
          <AlertCircle size={16} aria-hidden="true" className="shrink-0" />
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">

        {/* ── Left column: Courses ── */}
        <section aria-labelledby="courses-heading" className="bg-card border border-border rounded-xl p-5 space-y-5 surface-elevated">
          <h2 id="courses-heading" className="text-base font-semibold text-foreground">
            Your courses
          </h2>

          <div className="space-y-3">
            {courses.map((course) => (
              <div
                key={course.id}
                className="p-4 border border-border rounded-lg space-y-3 bg-background"
              >
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-foreground">
                    {course.subject || "New course"}
                  </span>
                  <div className="flex gap-1">
                    {course.subject && (
                      <button
                        onClick={() => editingCourseId === course.id
                          ? setEditingCourseId(null)
                          : setEditingCourseId(course.id)
                        }
                        className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
                        aria-label={editingCourseId === course.id ? "Confirm" : `Edit ${course.subject}`}
                      >
                        {editingCourseId === course.id
                          ? <Check size={15} />
                          : <Edit2 size={15} />
                        }
                      </button>
                    )}
                    {courses.length > 1 && (
                      <button
                        onClick={() => removeCourse(course.id)}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/8 transition-colors"
                        aria-label={`Delete ${course.subject || "course"}`}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Course selection */}
                {(editingCourseId === course.id || !course.subject) ? (
                  <SubjectSearch
                    onSelectSubject={handleSubjectSelect}
                    disabled={false}
                  />
                ) : (
                  <div className="px-3 py-2 bg-secondary rounded-md">
                    <p className="text-sm font-medium text-secondary-foreground">
                      {course.subject}
                    </p>
                  </div>
                )}

                {/* Section and professor selectors */}
                {course.availableCodes && course.availableCodes.length > 0 && (
                  <MultiSelect
                    label="Sections"
                    options={course.availableCodes.map((c) => c.toString())}
                    selected={course.codes}
                    onChange={(codes) => updateCourse(course.id, "codes", codes)}
                  />
                )}

                {course.availableTeachers && course.availableTeachers.length > 0 && (
                  <MultiSelect
                    label="Preferred professors"
                    options={course.availableTeachers}
                    selected={course.teachers}
                    onChange={(teachers) => updateCourse(course.id, "teachers", teachers)}
                  />
                )}
              </div>
            ))}
          </div>

          <Button
            onClick={addCourse}
            variant="outline"
            className="w-full gap-2"
          >
            <Plus size={16} aria-hidden="true" />
            Add course
          </Button>

          <Button
            onClick={handleGenerateSchedule}
            disabled={loading}
            className="w-full gap-2 font-semibold"
            size="lg"
          >
            {loading
              ? <><Loader size={16} className="animate-spin" aria-hidden="true" /> Generating…</>
              : "Generate schedule"
            }
          </Button>
        </section>

        {/* ── Right column: Free time ── */}
        <section aria-labelledby="freetime-heading" className="bg-card border border-border rounded-xl p-5 space-y-4 surface-elevated">
          <div>
            <h2 id="freetime-heading" className="text-base font-semibold text-foreground">
              Free hours you want
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Select the hours where you do not want to have any class.
            </p>
          </div>

          <div className="space-y-4 max-h-[480px] overflow-y-auto pr-1">
            {DAYS_OF_WEEK.map((day) => {
              const selectedCount = (freeTime[day] || []).length
              return (
                <fieldset key={day}>
                  <legend className="text-sm font-medium text-foreground mb-2 flex items-center gap-2">
                    {DAY_LABELS[day]}
                    {selectedCount > 0 && (
                      <span className="text-xs text-muted-foreground font-normal">
                        ({selectedCount} {selectedCount === 1 ? "hour" : "hours"})
                      </span>
                    )}
                  </legend>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Array.from({ length: 12 }, (_, i) => i + 8).map((hour) => {
                      const isFree = freeTime[day]?.includes(hour) ?? false
                      return (
                        <button
                          key={hour}
                          onClick={() => toggleFreeTime(day, hour)}
                          aria-pressed={isFree}
                          aria-label={`${DAY_LABELS[day]} ${hour}:00${isFree ? " — free" : ""}`}
                          className={`
                            h-9 rounded-md text-sm font-medium transition-colors
                            ${isFree
                              ? "bg-primary text-primary-foreground"
                              : "bg-background border border-border text-foreground hover:bg-muted hover:border-primary/50"
                            }
                          `}
                        >
                          {hour}h
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )
            })}
          </div>
        </section>

      </div>
    </div>
  )
}
