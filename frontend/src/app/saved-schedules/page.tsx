"use client"

import { useEffect, useState } from "react"
import { Navbar } from "@/components/navbar"
import { ProtectedRoute } from "@/components/protected-route"
import { ScheduleDisplay } from "@/components/schedule-display"
import { Button } from "@/components/ui/button"
import { getApiUrl } from "@/lib/api-client"
import { Trash2, CalendarDays } from "lucide-react"

interface SavedScheduleItem {
  id: number
  name: string
  schedule_data: any
  created_at: string
}

export default function SavedSchedulesPage() {
  const [items, setItems] = useState<SavedScheduleItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [viewingSchedule, setViewingSchedule] = useState<SavedScheduleItem | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const fetchSaved = async () => {
    setLoading(true)
    setError("")
    try {
      const response = await fetch(getApiUrl("/saved-schedules"), {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (!response.ok) {
        setError("Error al cargar tus horarios guardados.")
        return
      }
      const data = await response.json()
      setItems(Array.isArray(data) ? data : [])
    } catch {
      setError("Sin conexión. Verifica tu internet e intenta de nuevo.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSaved()
  }, [])

  const handleDelete = async (id: number) => {
    setDeletingId(id)
    try {
      const response = await fetch(getApiUrl(`/saved-schedules/${id}`), {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (response.ok) {
        setItems((prev) => prev.filter((item) => item.id !== id))
      }
    } catch {
      // Ignorar errores silenciosamente
    } finally {
      setDeletingId(null)
    }
  }

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString("es-ES", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    } catch {
      return dateStr
    }
  }

  if (viewingSchedule) {
    return (
      <ProtectedRoute>
        <Navbar />
        <main className="min-h-screen max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <p className="text-sm text-muted-foreground mb-4">
            Horario guardado:{" "}
            <span className="font-medium text-foreground">{viewingSchedule.name}</span>
          </p>
          <ScheduleDisplay
            schedules={[viewingSchedule.schedule_data]}
            onBack={() => setViewingSchedule(null)}
          />
        </main>
      </ProtectedRoute>
    )
  }

  return (
    <ProtectedRoute>
      <Navbar />
      <main className="min-h-screen max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground mb-1">Mis horarios guardados</h1>
          <p className="text-muted-foreground">
            Los horarios que has guardado desde el generador.
          </p>
        </div>

        {loading && (
          <p className="text-sm text-muted-foreground">Cargando horarios…</p>
        )}

        {error && (
          <div role="alert" className="px-4 py-3 bg-destructive/8 border border-destructive/30 rounded-lg text-destructive text-sm">
            {error}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
            <CalendarDays size={40} className="text-muted-foreground" aria-hidden="true" />
            <p className="text-muted-foreground text-sm">
              Aún no has guardado ningún horario. Genera uno y pulsa &ldquo;Guardar&rdquo;.
            </p>
          </div>
        )}

        {!loading && items.length > 0 && (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-card border border-border rounded-xl"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {item.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Guardado el {formatDate(item.created_at)}
                  </p>
                </div>

                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setViewingSchedule(item)}
                    className="hover:bg-primary/10 hover:text-primary hover:border-primary/40"
                  >
                    Ver horario
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    aria-label="Eliminar horario guardado"
                  >
                    <Trash2 size={15} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </ProtectedRoute>
  )
}
