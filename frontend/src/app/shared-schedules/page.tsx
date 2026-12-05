"use client"

import { useEffect, useState } from "react"
import { AlertCircle } from "lucide-react"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice } from "@/components/app/panel"
import { EmptyState } from "@/components/app/empty-state"
import { ScheduleCard } from "@/components/app/schedule-card"
import { ScheduleDisplay, type ScheduleResponse } from "@/components/schedule-display"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"

interface SharedScheduleItem {
  id: number
  sender_name: string
  sender_email: string
  schedule_data: ScheduleResponse
  message: string | null
  created_at: string
}

export default function SharedSchedulesPage() {
  const [items, setItems] = useState<SharedScheduleItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [viewingSchedule, setViewingSchedule] = useState<SharedScheduleItem | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  // loading starts as true and error as "", so no state is set synchronously on mount
  const fetchShared = async () => {
    try {
      const response = await fetch(getApiUrl("/shared-schedules/received"), {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (!response.ok) {
        setError(await apiErrorMessage(response, "Couldn't load the schedules shared with you."))
        return
      }
      const data = await response.json()
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't load the schedules shared with you."))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch; setState only runs after the awaited request
    fetchShared()
  }, [])

  const handleDelete = async (id: number) => {
    setDeletingId(id)
    setError("")
    try {
      const response = await fetch(getApiUrl(`/shared-schedules/${id}`), {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (response.ok) {
        setItems((prev) => prev.filter((item) => item.id !== id))
      } else {
        setError(await apiErrorMessage(response, "Couldn't delete the schedule."))
      }
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the schedule."))
    } finally {
      setDeletingId(null)
    }
  }

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString("en-US", {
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
      <AppShell fit>
        <ScheduleDisplay
          schedules={[viewingSchedule.schedule_data]}
          onBack={() => setViewingSchedule(null)}
          backLabel="Shared"
          context={<>From {viewingSchedule.sender_name}</>}
          note={viewingSchedule.message ? <>&ldquo;{viewingSchedule.message}&rdquo;</> : undefined}
          canLoadInGenerator
        />
      </AppShell>
    )
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Inbox"
        title="Shared"
        accent="with you."
        description="Weeks other students sent you."
      />

      {error && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </Notice>
      )}

      {loading && <PageLoader label="Loading schedules…" />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          className="rounded-2xl border border-dashed border-border"
          title="Nothing shared with you yet"
          description="When someone shares a schedule with your email, it shows up here."
        />
      )}

      {!loading && items.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <ScheduleCard
              key={item.id}
              schedule={item.schedule_data}
              title={`From ${item.sender_name}`}
              subtitle={`${item.sender_email} · ${formatDate(item.created_at)}`}
              onOpen={() => setViewingSchedule(item)}
              onDelete={() => handleDelete(item.id)}
              deleting={deletingId === item.id}
              deleteLabel={`Delete schedule shared by ${item.sender_name}`}
            >
              {item.message && (
                <p className="line-clamp-2 text-xs italic text-foreground/80">&ldquo;{item.message}&rdquo;</p>
              )}
            </ScheduleCard>
          ))}
        </div>
      )}
    </AppShell>
  )
}
