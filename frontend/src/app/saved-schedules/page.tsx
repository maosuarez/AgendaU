"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AlertCircle, ArrowRight } from "lucide-react"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice } from "@/components/app/panel"
import { EmptyState } from "@/components/app/empty-state"
import { ScheduleCard } from "@/components/app/schedule-card"
import { ScheduleDisplay, type ScheduleResponse } from "@/components/schedule-display"
import { Button } from "@/components/ui/button"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"

interface SavedScheduleItem {
  id: number
  name: string
  schedule_data: ScheduleResponse
  created_at: string
}

export default function SavedSchedulesPage() {
  const [items, setItems] = useState<SavedScheduleItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [viewingSchedule, setViewingSchedule] = useState<SavedScheduleItem | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  // loading starts as true and error as "", so no state is set synchronously on mount
  const fetchSaved = async () => {
    try {
      const response = await fetch(getApiUrl("/saved-schedules"), {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (!response.ok) {
        setError(await apiErrorMessage(response, "Couldn't load your saved schedules."))
        return
      }
      const data = await response.json()
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't load your saved schedules."))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch; setState only runs after the awaited request
    fetchSaved()
  }, [])

  const handleDelete = async (id: number) => {
    setDeletingId(id)
    setError("")
    try {
      const response = await fetch(getApiUrl(`/saved-schedules/${id}`), {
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
          backLabel="Saved"
          context={<>Saved · {viewingSchedule.name}</>}
          canLoadInGenerator
        />
      </AppShell>
    )
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Your library"
        title="Saved"
        accent="schedules."
        description="The weeks you kept from the generator."
        actions={
          <Link href="/dashboard">
            <Button variant="outline" className="gap-2">
              Generate new
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </Link>
        }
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
          title="No saved schedules yet"
          description={<>Generate options and press &ldquo;Save&rdquo; on the one you like.</>}
          action={
            <Link href="/dashboard">
              <Button className="gap-2">
                Build my week
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </Link>
          }
        />
      )}

      {!loading && items.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <ScheduleCard
              key={item.id}
              schedule={item.schedule_data}
              title={item.name}
              subtitle={`Saved ${formatDate(item.created_at)}`}
              onOpen={() => setViewingSchedule(item)}
              onDelete={() => handleDelete(item.id)}
              deleting={deletingId === item.id}
              deleteLabel={`Delete saved schedule ${item.name}`}
            />
          ))}
        </div>
      )}
    </AppShell>
  )
}
