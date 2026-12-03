"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/app/auth-context"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { Button } from "@/components/ui/button"
import { AlertCircle, Loader, Trash2 } from "lucide-react"

interface UserItem {
  id: number
  name: string
  email: string
  role: "creator" | "viewer"
}

export default function AdminUsersPage() {
  const { user, authDisabled } = useAuth()
  const router = useRouter()
  const [users, setUsers] = useState<UserItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [actionLoading, setActionLoading] = useState<number | null>(null)

  // Redirect viewers away from this page. In no-auth mode there is a single
  // local profile, so user management has no purpose there either.
  useEffect(() => {
    if (authDisabled || (user && user.role !== "creator")) {
      router.push("/dashboard")
    }
  }, [user, authDisabled, router])

  // Fetch without touching loading/error state synchronously, so it is safe to call from an effect
  // (loading starts as true and error as "" on mount).
  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch(getApiUrl("/auth/users"), {
        headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
      })
      if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't load the user list."))
      const data: UserItem[] = await response.json()
      setUsers(data)
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't load the user list."))
    } finally {
      setLoading(false)
    }
  }, [])

  // Refresh after a mutation: show the spinner and clear previous errors first
  const fetchUsers = async () => {
    setLoading(true)
    setError("")
    await loadUsers()
  }

  useEffect(() => {
    if (user?.role === "creator" && !authDisabled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch; setState only runs after the awaited request
      loadUsers()
    }
  }, [user, authDisabled, loadUsers])

  const handleToggleRole = async (targetUser: UserItem) => {
    const newRole = targetUser.role === "viewer" ? "creator" : "viewer"
    setActionLoading(targetUser.id)
    setError("")
    try {
      const response = await fetch(getApiUrl(`/auth/users/${targetUser.id}/role`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify({ role: newRole }),
      })
      if (!response.ok) {
        throw new Error(await apiErrorMessage(response, "Couldn't change the role."))
      }
      await fetchUsers()
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't change the role."))
    } finally {
      setActionLoading(null)
    }
  }

  const handleDeleteUser = async (targetUser: UserItem) => {
    if (!confirm(`Delete ${targetUser.name} (${targetUser.email})? This action is irreversible.`)) return
    setActionLoading(targetUser.id)
    setError("")
    try {
      const response = await fetch(getApiUrl(`/auth/users/${targetUser.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
      })
      if (!response.ok && response.status !== 204) {
        throw new Error(await apiErrorMessage(response, "Couldn't delete the user."))
      }
      await fetchUsers()
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the user."))
    } finally {
      setActionLoading(null)
    }
  }

  const primaryAdminId = users.length > 0 ? users[0].id : null

  return (
    <AppShell width="medium">
      <PageHeader
        eyebrow="Admin"
        title="Who can"
        accent="edit the catalog."
        description="Creators manage courses; viewers build and save schedules."
      />

      {error && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </Notice>
      )}

      <Panel title="Users" meta={loading ? undefined : users.length}>
              {loading ? (
                <PageLoader label="Loading users…" />
              ) : (
                <div className="divide-y divide-border">
                  {users.map((u) => {
                    const isPrimaryAdmin = u.id === primaryAdminId
                    const isCurrentUser = user?.id === String(u.id)
                    const isActioning = actionLoading === u.id

                    return (
                      <div
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5"
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-foreground truncate">{u.name}</span>
                            {isPrimaryAdmin && (
                              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[0.6875rem] text-primary">
                                Primary Admin
                              </span>
                            )}
                            {isCurrentUser && (
                              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[0.6875rem] text-primary">
                                You
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                u.role === "creator"
                                  ? "bg-primary/10 text-primary border border-primary/25 font-semibold"
                                  : "bg-muted text-muted-foreground border border-border"
                              }`}
                            >
                              {u.role === "creator" ? "Creator" : "Viewer"}
                            </span>
                          </div>
                          <span className="truncate font-mono text-xs text-muted-foreground">{u.email}</span>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {!isPrimaryAdmin && !isCurrentUser && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isActioning}
                                onClick={() => handleToggleRole(u)}
                                className="text-sm"
                              >
                                {isActioning ? (
                                  <Loader size={14} className="animate-spin" />
                                ) : u.role === "viewer" ? (
                                  "Make Creator"
                                ) : (
                                  "Make Viewer"
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isActioning}
                                onClick={() => handleDeleteUser(u)}
                                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                aria-label={`Delete ${u.name}`}
                              >
                                <Trash2 size={15} />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}

                  {users.length === 0 && !loading && (
                    <div className="py-12 text-center text-sm text-muted-foreground">No registered users</div>
                  )}
                </div>
              )}
      </Panel>
    </AppShell>
  )
}
