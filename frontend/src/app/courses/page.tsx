"use client"

import { useState, useEffect } from "react"
import { Navbar } from "@/components/navbar"
import { ProtectedRoute } from "@/components/protected-route"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AlertCircle, Plus, Trash2, Edit2, Search, X, Calendar, Clock, Upload } from "lucide-react"
import { CommentSection } from "@/components/comment-section"
import { AutocompleteInput } from "@/components/autocomplete-input"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { getApiUrl } from "@/lib/api-client"

interface Schedule {
  day: string
  start_time: string
  end_time: string
  location?: string
}

interface Course {
  id: number
  subject: string
  code: number
  teacher_full_name: string
  schedules: Schedule[]
}

// El backend devuelve días en español sin tilde (Lunes, Miercoles, Sabado).
// Este mapa añade la tilde donde corresponde para la visualización.
/** Trunca "HH:MM:SS" → "HH:MM"; deja "HH:MM" intacto */
const fmtTime = (t: string) => (t ? t.slice(0, 5) : t)

const DAY_LABELS: Record<string, string> = {
  Lunes: "Lunes",
  Martes: "Martes",
  Miercoles: "Miércoles",
  Jueves: "Jueves",
  Viernes: "Viernes",
  Sabado: "Sábado",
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

  const handleBulkImport = async () => {
    setBulkParseError("")
    setBulkResult(null)
    let parsed
    try {
      parsed = parseBulkText(bulkText)
    } catch (e) {
      setBulkParseError(e instanceof Error ? e.message : "Formato inválido")
      return
    }
    if (parsed.length === 0) {
      setBulkParseError("No hay filas válidas para importar.")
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
      if (response.status === 401 || response.status === 403) {
        setBulkParseError("No tienes permisos para importar. Inicia sesión como creator.")
        return
      }
      if (!response.ok) {
        const err = await response.json().catch(() => null)
        setBulkParseError(err?.detail || "Error al importar cursos.")
        return
      }
      const result = await response.json()
      setBulkResult(result)
      if (result.created_count > 0) fetchCourses()
    } catch {
      setBulkParseError("Error de conexión al importar cursos.")
    } finally {
      setBulkLoading(false)
    }
  }

  useEffect(() => {
    fetchCourses()
  }, [])

  const fetchCourses = async () => {
    try {
      setLoading(true)
      setError("")
      const response = await fetch(getApiUrl("/courses/all"))
      if (response.ok) {
        const data = await response.json()
        setCourses(data)
      } else {
        setError("Error al cargar cursos")
      }
    } catch (err) {
      setError("Error de conexión al cargar cursos")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm("¿Eliminar este curso?")) return

    try {
      const response = await fetch(getApiUrl(`/courses/${id}`), {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (response.ok) {
        setCourses(courses.filter((c) => c.id !== id))
        if (selectedCourse?.id === id) setSelectedCourse(null)
      } else {
        setError("Error al eliminar curso")
      }
    } catch (err) {
      setError("Error de conexión al eliminar curso")
      console.error(err)
    }
  }

  const filteredCourses = courses.filter(
    (course) =>
      course.subject.toLowerCase().includes(searchTerm.toLowerCase()) ||
      course.code.toString().includes(searchTerm) ||
      (course.teacher_full_name ?? "").toLowerCase().includes(searchTerm.toLowerCase()),
  )

  if (loading) {
    return (
      <ProtectedRoute>
        <Navbar />
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-primary border-r-2 border-accent"></div>
        </div>
      </ProtectedRoute>
    )
  }

  return (
    <ProtectedRoute>
      <Navbar />
      <main className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground mb-1">
              Gestión de Cursos
            </h1>
            <p className="text-muted-foreground">Crea y administra tus cursos disponibles</p>
          </div>

          {error && (
            <div className="flex items-center gap-3 p-4 mb-6 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive">
              <AlertCircle size={20} />
              {error}
            </div>
          )}

          <div className="grid lg:grid-cols-3 gap-6 items-start">
            {/* Courses List */}
            <div className="lg:col-span-2">
              <div className="bg-card border border-border rounded-2xl p-6">
                  <div className="flex gap-3 mb-6">
                    <div className="flex-1 relative">
                      <Search size={18} className="absolute left-3 top-3 text-foreground/40" />
                      <Input
                        placeholder="Buscar por materia, código o profesor..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="bg-background border-primary/30 pl-10"
                      />
                    </div>
                    <Button
                      onClick={() => {
                        setBulkResult(null)
                        setBulkParseError("")
                        setShowBulk(true)
                      }}
                      variant="outline"
                      className="gap-2"
                    >
                      <Upload size={18} />
                      Importar
                    </Button>
                    <Button
                      onClick={() => {
                        setEditingCourse(null)
                        setShowForm(true)
                      }}
                      className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground"
                    >
                      <Plus size={18} />
                      Nuevo Curso
                    </Button>
                  </div>

                  {showForm && (
                    <CourseFormComponent
                      course={editingCourse}
                      onSave={() => {
                        setShowForm(false)
                        setEditingCourse(null)
                        fetchCourses()
                      }}
                      onCancel={() => {
                        setShowForm(false)
                        setEditingCourse(null)
                      }}
                      onError={setError}
                    />
                  )}

                  {!showForm && (
                    <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                      {filteredCourses.length === 0 ? (
                        <div className="text-center py-8 text-foreground/60">
                          {searchTerm ? "No se encontraron cursos" : "No hay cursos disponibles"}
                        </div>
                      ) : (
                        filteredCourses.map((course) => (
                          <div
                            key={course.id}
                            onClick={() => setSelectedCourse(course)}
                            className={`p-4 border rounded-lg cursor-pointer transition-all ${
                              selectedCourse?.id === course.id
                                ? "bg-primary/10 border-primary shadow-lg"
                                : "bg-background/50 border-primary/20 hover:border-primary hover:shadow-md"
                            }`}
                          >
                            <div className="flex justify-between items-start mb-3">
                              <div className="flex-1">
                                <h3 className="font-bold text-lg text-foreground">{course.subject}</h3>
                                <p className="text-sm text-foreground/60 mt-1">{course.teacher_full_name}</p>
                              </div>
                              <span className="bg-primary/15 text-primary px-3 py-1 rounded-full text-sm font-semibold font-mono">
                                {course.code}
                              </span>
                            </div>

                            {/* Horarios preview */}
                            <div className="mb-3 flex flex-wrap gap-1">
                              {course.schedules.slice(0, 3).map((schedule, idx) => (
                                <span
                                  key={idx}
                                  className="text-xs bg-muted text-foreground/75 px-2 py-1 rounded"
                                >
                                  {DAY_LABELS[schedule.day] ?? schedule.day}{" "}
                                  {fmtTime(schedule.start_time)}–{fmtTime(schedule.end_time)}
                                </span>
                              ))}
                              {course.schedules.length > 3 && (
                                <span className="text-xs bg-muted text-foreground/75 px-2 py-1 rounded">
                                  +{course.schedules.length - 3} más
                                </span>
                              )}
                            </div>

                            <div className="flex gap-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setEditingCourse(course)
                                  setShowForm(true)
                                }}
                                className="flex-1 px-3 py-2 bg-muted text-foreground hover:bg-primary/10 hover:text-primary rounded text-sm font-medium transition-colors flex items-center justify-center gap-1"
                              >
                                <Edit2 size={14} />
                                Editar
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleDelete(course.id)
                                }}
                                className="flex-1 px-3 py-2 bg-destructive/10 text-destructive hover:bg-destructive/20 rounded text-sm font-medium transition-colors flex items-center justify-center gap-1"
                              >
                                <Trash2 size={14} />
                                Eliminar
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
              </div>
            </div>

            {/* Course Details & Comments — sticky para que permanezca visible al hacer scroll */}
            {selectedCourse && !showForm && (
              <div className="sticky top-8 self-start">
                <div className="bg-card border border-border rounded-2xl p-6">
                  <div className="mb-6">
                    <h2 className="text-xl font-bold text-foreground mb-1">{selectedCourse.subject}</h2>
                    <p className="text-sm text-foreground/60">{selectedCourse.teacher_full_name}</p>
                    <span className="inline-block mt-2 bg-primary/15 text-primary px-3 py-1 rounded-full text-sm font-semibold font-mono">
                      Código: {selectedCourse.code}
                    </span>
                  </div>

                  <div className="mb-6">
                    <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                      <Calendar size={16} />
                      Horarios
                    </h3>
                    <div className="space-y-2">
                      {selectedCourse.schedules.map((schedule, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-3 bg-muted/50 border border-border rounded-lg"
                        >
                          <div className="flex-1">
                            <p className="font-medium text-sm text-foreground">
                              {DAY_LABELS[schedule.day] ?? schedule.day}
                            </p>
                            <p className="text-xs text-foreground/60 flex items-center gap-1 mt-1">
                              <Clock size={12} />
                              {fmtTime(schedule.start_time)} – {fmtTime(schedule.end_time)}
                            </p>
                            {schedule.location && (
                              <p className="text-xs text-foreground/50 mt-1">📍 {schedule.location}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <CommentSection courseId={selectedCourse.id.toString()} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Modal: Importación masiva ── */}
        <Dialog open={showBulk} onOpenChange={setShowBulk}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Importar cursos en masa</DialogTitle>
              <DialogDescription>
                Pega una línea por curso con el formato:
                <code className="block mt-2 p-2 bg-muted rounded text-xs text-foreground">
                  MATERIA | CODIGO | PROFESOR | DIA HH:MM-HH:MM, DIA HH:MM-HH:MM | SALON, SALON
                </code>
                Día acepta nombre (Lunes) o abreviatura (LUN, MART…). Salones opcionales.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-1">
              <Textarea
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                rows={8}
                placeholder={"CALCULO I | 1001 | Juan Perez | Lunes 07:00-09:00, Miercoles 07:00-09:00 | Aula 101, Aula 101\nFISICA I | 2002 | Ana Gomez | MART 10:00-12:00 | Lab 3"}
                className="font-mono text-xs bg-background"
                disabled={bulkLoading}
              />

              {bulkParseError && (
                <div role="alert" className="px-3 py-2 bg-destructive/10 border border-destructive/30 rounded text-destructive text-sm">
                  {bulkParseError}
                </div>
              )}

              {bulkResult && (
                <div className="px-3 py-2 bg-muted rounded text-sm space-y-1">
                  <p className="font-medium text-foreground">
                    {bulkResult.created_count} creado(s), {bulkResult.error_count} con error
                  </p>
                  {bulkResult.errors.length > 0 && (
                    <ul className="text-xs text-destructive space-y-0.5 max-h-32 overflow-y-auto">
                      {bulkResult.errors.map((e, i) => (
                        <li key={i}>
                          Fila {e.index + 1}{e.code ? ` (cód. ${e.code})` : ""}: {e.detail}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setShowBulk(false)} disabled={bulkLoading}>
                Cerrar
              </Button>
              <Button
                onClick={handleBulkImport}
                disabled={bulkLoading || !bulkText.trim()}
                className="bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                {bulkLoading ? "Importando…" : "Importar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </ProtectedRoute>
  )
}

// Funciones de autocompletado para el formulario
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

// ── Parser de importación masiva ──────────────────────────────────────────
// Formato por línea:
//   MATERIA | CODIGO | PROFESOR | DIA HH:MM-HH:MM, DIA HH:MM-HH:MM | SALON, SALON
// El día acepta nombre completo (Lunes…) o abreviatura del seed (LUN, MART…).
// La columna de salones es opcional; si se da, debe tener un salón por franja.
const BULK_DAY_MAP: Record<string, string> = {
  lun: "Lunes", lunes: "Lunes",
  mar: "Martes", mart: "Martes", martes: "Martes",
  mie: "Miercoles", mier: "Miercoles", mierc: "Miercoles", miercoles: "Miercoles", miércoles: "Miercoles",
  jue: "Jueves", jueves: "Jueves",
  vie: "Viernes", viernes: "Viernes",
  sab: "Sabado", sáb: "Sabado", sabado: "Sabado", sábado: "Sabado",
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
      throw new Error(`Línea ${ln}: faltan campos. Usa: MATERIA | CODIGO | PROFESOR | DIA HH:MM-HH:MM | SALON`)
    }
    const [subject, codeRaw, teacher, slotsRaw, locationsRaw] = parts
    if (!subject) throw new Error(`Línea ${ln}: materia vacía.`)
    const code = Number.parseInt(codeRaw)
    if (!Number.isInteger(code)) throw new Error(`Línea ${ln}: código inválido '${codeRaw}'.`)
    if (!teacher) throw new Error(`Línea ${ln}: profesor vacío.`)

    const slotTokens = slotsRaw.split(",").map((s) => s.trim()).filter(Boolean)
    if (slotTokens.length === 0) throw new Error(`Línea ${ln}: sin franjas horarias.`)
    const locationTokens = (locationsRaw || "").split(",").map((s) => s.trim())

    const schedules: ParsedSchedule[] = slotTokens.map((tok, si) => {
      // "DIA HH:MM-HH:MM"
      const m = tok.match(/^(\S+)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/)
      if (!m) throw new Error(`Línea ${ln}: franja inválida '${tok}'. Usa 'Dia HH:MM-HH:MM'.`)
      const dayKey = m[1].toLowerCase()
      const day = BULK_DAY_MAP[dayKey]
      if (!day) throw new Error(`Línea ${ln}: día desconocido '${m[1]}'.`)
      const pad = (t: string) => (t.length === 4 ? "0" + t : t)
      const loc = locationTokens[si] || locationTokens[0] || undefined
      return { day, start_time: pad(m[2]), end_time: pad(m[3]), location: loc || undefined }
    })

    courses.push({ subject, code, teacher_name: teacher, schedules })
  })

  return courses
}

// Componente de formulario integrado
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
    // El back devuelve teacher_full_name; el payload de PUT/POST usa teacher_name
    teacher_name: course?.teacher_full_name || "",
  })
  const [schedules, setSchedules] = useState<Schedule[]>(
    course?.schedules?.length
      ? course.schedules
      : [{ day: "Lunes", start_time: "08:00", end_time: "10:00" }]
  )
  const [saving, setSaving] = useState(false)

  const handleSubmit = async () => {
    // Validaciones básicas
    if (!formData.subject.trim() || formData.subject.length > 100) {
      onError("La materia debe tener entre 1 y 100 caracteres")
      return
    }
    if (!formData.code || parseInt(formData.code) <= 0) {
      onError("El código debe ser un número positivo")
      return
    }
    if (!formData.teacher_name.trim() || formData.teacher_name.length > 100) {
      onError("El nombre del profesor debe tener entre 1 y 100 caracteres")
      return
    }
    if (schedules.length === 0 || schedules.length > 10) {
      onError("Debe haber entre 1 y 10 horarios")
      return
    }

    // Deduplicar horarios idénticos (mismo día + hora inicio + hora fin)
    const dedupedSchedules = schedules.filter((s, index, arr) =>
      arr.findIndex(
        (x) => x.day === s.day && x.start_time === s.start_time && x.end_time === s.end_time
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
      } else if (response.status === 401 || response.status === 403) {
        onError("No tienes permisos para esta acción. Inicia sesión como creator.")
      } else {
        const errorData = await response.json()
        onError(errorData.detail || "Error al guardar el curso")
      }
    } catch (err) {
      onError("Error de conexión al guardar el curso")
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  const addSchedule = () => {
    if (schedules.length < 10) {
      setSchedules([...schedules, { day: "Lunes", start_time: "08:00", end_time: "10:00" }])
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
    <div className="space-y-6 bg-background/50 p-6 rounded-lg border border-primary/20">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-foreground">
          {course ? "Editar Curso" : "Nuevo Curso"}
        </h3>
        <button onClick={onCancel} className="text-foreground/60 hover:text-foreground">
          <X size={20} />
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="subject">Materia *</Label>
          <AutocompleteInput
            id="subject"
            value={formData.subject}
            onChange={(v) => setFormData({ ...formData, subject: v })}
            fetchSuggestions={fetchSubjectSuggestions}
            placeholder="Ej: Cálculo I"
            maxLength={100}
            className="bg-background"
          />
        </div>

        <div>
          <Label htmlFor="code">Código *</Label>
          <Input
            id="code"
            type="number"
            value={formData.code}
            onChange={(e) => setFormData({ ...formData, code: e.target.value })}
            placeholder="Ej: 1001"
            min="1"
            className="bg-background"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="teacher">Profesor *</Label>
        <AutocompleteInput
          id="teacher"
          value={formData.teacher_name}
          onChange={(v) => setFormData({ ...formData, teacher_name: v })}
          fetchSuggestions={fetchTeacherSuggestions}
          placeholder="Ej: Dr. Juan Pérez"
          maxLength={100}
          className="bg-background"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <Label>Horarios * (mínimo 1, máximo 10)</Label>
          <Button
            onClick={addSchedule}
            disabled={schedules.length >= 10}
            size="sm"
            variant="outline"
            className="gap-1"
          >
            <Plus size={14} />
            Agregar
          </Button>
        </div>

        <div className="space-y-3">
          {schedules.map((schedule, index) => (
            <div key={index} className="p-3 bg-card border border-primary/10 rounded-lg space-y-2">
              {/* Fila principal: día, hora inicio, hora fin, eliminar */}
              <div className="flex gap-2">
                <div className="flex-1">
                  <Label className="text-xs">Día</Label>
                  <select
                    value={schedule.day}
                    onChange={(e) => updateSchedule(index, "day", e.target.value)}
                    className="w-full p-2 text-sm bg-background border border-primary/20 rounded mt-1"
                  >
                    <option value="Lunes">Lunes</option>
                    <option value="Martes">Martes</option>
                    <option value="Miercoles">Miércoles</option>
                    <option value="Jueves">Jueves</option>
                    <option value="Viernes">Viernes</option>
                    <option value="Sabado">Sábado</option>
                  </select>
                </div>

                <div className="flex-1">
                  <Label className="text-xs">Hora inicio</Label>
                  <Input
                    type="time"
                    value={schedule.start_time}
                    onChange={(e) => updateSchedule(index, "start_time", e.target.value)}
                    className="bg-background mt-1"
                  />
                </div>

                <div className="flex-1">
                  <Label className="text-xs">Hora fin</Label>
                  <Input
                    type="time"
                    value={schedule.end_time}
                    onChange={(e) => updateSchedule(index, "end_time", e.target.value)}
                    className="bg-background mt-1"
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    onClick={() => removeSchedule(index)}
                    disabled={schedules.length === 1}
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>

              {/* Fila secundaria: salón (opcional) */}
              <div>
                <Label className="text-xs">Salón (opcional)</Label>
                <AutocompleteInput
                  value={schedule.location || ""}
                  onChange={(v) => updateSchedule(index, "location", v)}
                  fetchSuggestions={fetchLocationSuggestions}
                  placeholder="Ej: Aula 101"
                  maxLength={200}
                  className="bg-background h-8 text-sm mt-1"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-3">
        <Button onClick={handleSubmit} disabled={saving} className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground">
          {saving ? "Guardando..." : course ? "Actualizar" : "Crear Curso"}
        </Button>
        <Button onClick={onCancel} variant="outline" className="flex-1">
          Cancelar
        </Button>
      </div>
    </div>
  )
}
