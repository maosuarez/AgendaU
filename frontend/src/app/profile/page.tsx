"use client"

import type React from "react"

import { useState, useEffect, useCallback } from "react"
import { useAuth } from "@/app/auth-context"
import { useRouter } from "next/navigation"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AlertCircle, Check, Loader, Trash2, ChevronLeft, ChevronRight } from "lucide-react"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { StudyPlan } from "@/components/profile/study-plan"

export default function ProfilePage() {
  const { user, updateProfile, changePassword, deleteAccount, authDisabled } = useAuth()
  const router = useRouter()
  const [tab, setTab] = useState<"profile" | "plan" | "security" | "delete">("profile")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  // Profile Form
  const [name, setName] = useState(user?.name || "")
  const [email, setEmail] = useState(user?.email || "")
  const [bio, setBio] = useState(user?.bio || "")

  // Password Form
  const [oldPassword, setOldPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")

  // My Comments
  interface MyComment {
    id: number
    content: string
    course_id: number
    created_at: string
  }
  interface MyCommentsResponse {
    total: number
    page: number
    page_size: number
    comments: MyComment[]
  }
  const [myComments, setMyComments] = useState<MyCommentsResponse | null>(null)
  const [myCommentsPage, setMyCommentsPage] = useState(1)
  const [myCommentsLoading, setMyCommentsLoading] = useState(true)
  const [myCommentsError, setMyCommentsError] = useState("")
  const myCommentsPageSize = 10

  // Re-sync the form when the user object changes (adjusting state during render, not in an effect)
  const [syncedUser, setSyncedUser] = useState(user)
  if (user && user !== syncedUser) {
    setSyncedUser(user)
    setName(user.name)
    setEmail(user.email)
    setBio(user.bio || "")
  }

  // Fetch without setting loading/error synchronously, so it is safe to call from an effect
  // (loading starts as true; page changes set it in the pagination handler).
  const loadMyComments = useCallback(async (page: number) => {
    try {
      const token = localStorage.getItem("authToken")
      if (!token) return

      const response = await fetch(
        getApiUrl(`/comments/me/all?page=${page}&page_size=${myCommentsPageSize}`),
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )

      if (response.ok) {
        const data: MyCommentsResponse = await response.json()
        setMyComments(data)
      } else {
        setMyCommentsError(await apiErrorMessage(response, "Couldn't load your comments."))
      }
    } catch (err) {
      setMyCommentsError(getErrorMessage(err, "Couldn't load your comments."))
      console.error("Failed to fetch my comments:", err)
    } finally {
      setMyCommentsLoading(false)
    }
  }, [])

  // Reload with spinner and cleared error (after delete)
  const fetchMyComments = async (page: number) => {
    setMyCommentsLoading(true)
    setMyCommentsError("")
    await loadMyComments(page)
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch; setState only runs after the awaited request
    loadMyComments(myCommentsPage)
  }, [myCommentsPage, loadMyComments])

  const changeMyCommentsPage = (compute: (page: number) => number) => {
    setMyCommentsLoading(true)
    setMyCommentsPage(compute)
  }

  const handleDeleteMyComment = async (commentId: number) => {
    if (!confirm("Delete this comment?")) return

    try {
      const token = localStorage.getItem("authToken")
      if (!token) return

      const response = await fetch(getApiUrl(`/comments/${commentId}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })

      if (response.ok) {
        await fetchMyComments(myCommentsPage)
      } else {
        setMyCommentsError(await apiErrorMessage(response, "Couldn't delete the comment."))
      }
    } catch (err) {
      setMyCommentsError(getErrorMessage(err, "Couldn't delete the comment."))
      console.error("Failed to delete comment:", err)
    }
  }

  const handleDeleteAllMyComments = async () => {
    if (!confirm("Delete all your comments? This action cannot be undone.")) return

    try {
      const token = localStorage.getItem("authToken")
      if (!token) return

      const response = await fetch(getApiUrl("/comments/me/all"), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })

      if (response.ok) {
        setMyCommentsPage(1)
        await fetchMyComments(1)
      } else {
        setMyCommentsError(await apiErrorMessage(response, "Couldn't delete your comments."))
      }
    } catch (err) {
      setMyCommentsError(getErrorMessage(err, "Couldn't delete your comments."))
      console.error("Failed to delete all comments:", err)
    }
  }

  const myCommentsTotalPages = myComments ? Math.ceil(myComments.total / myCommentsPageSize) : 0

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setSuccess("")
    setLoading(true)

    try {
      await updateProfile({ name, email, bio })
      setSuccess("Profile updated successfully")
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't update your profile."))
    } finally {
      setLoading(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setSuccess("")

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match")
      return
    }

    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters")
      return
    }

    setLoading(true)

    try {
      await changePassword(oldPassword, newPassword)
      setSuccess("Password changed successfully")
      setOldPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't change your password."))
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!confirm("Are you sure? This action cannot be undone.")) return
    setError("")
    setLoading(true)
    try {
      await deleteAccount()
      router.push("/")
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete your account."))
      setLoading(false)
    }
  }

  return (
    <AppShell width="medium">
      <PageHeader
        eyebrow="Account"
        title={user?.name ? <>Hi, {user.name.split(" ")[0]}.</> : "Your profile."}
        accent="This is you."
        description="Your details, study plan, password and the comments you have left on courses."
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Panel
            title="Account"
            // The study plan needs room: the panel takes the full width while it is shown
            className={cn(tab === "plan" && "lg:col-span-2")}
            actions={
              <div role="tablist" aria-label="Account sections" className="inline-flex gap-1 rounded-lg bg-muted p-1">
                  {/* No-auth mode has no password or account to manage */}
                  {(authDisabled ? (["profile", "plan"] as const) : (["profile", "plan", "security", "delete"] as const)).map((t) => (
                    <button
                      key={t}
                      role="tab"
                      aria-selected={tab === t}
                      onClick={() => setTab(t)}
                      className={cn(
                        "min-h-8 rounded-md px-3 text-xs font-semibold transition-colors",
                        tab === t ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                        t === "delete" && tab === t && "text-destructive",
                      )}
                    >
                      {t === "profile" ? "Details" : t === "plan" ? "Study plan" : t === "security" ? "Password" : "Delete"}
                    </button>
                  ))}
              </div>
            }
          >
              <div className="flex flex-col gap-4 p-4 sm:p-5">
                {error && (
                  <Notice>
                    <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                    {error}
                  </Notice>
                )}

                {success && (
                  <Notice tone="success">
                    <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-chart-3" />
                    {success}
                  </Notice>
                )}

                {/* Profile Tab */}
                {tab === "profile" && (
                  <form onSubmit={handleUpdateProfile} className="space-y-4">
                    <div>
                      <Label htmlFor="pf-name">Name</Label>
                      <Input
                        id="pf-name"
                        type="text"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="mt-1.5 bg-background"
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="pf-email">Email</Label>
                      <Input
                        id="pf-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1.5 bg-background"
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="pf-bio">Bio <span className="font-normal text-muted-foreground">(optional)</span></Label>
                      <Input
                        id="pf-bio"
                        type="text"
                        placeholder="Tell us about yourself"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        className="mt-1.5 bg-background"
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={loading}
                      className="w-full font-semibold"
                    >
                      {loading ? (
                        <>
                          <Loader size={16} className="animate-spin mr-2" />
                          Saving…
                        </>
                      ) : (
                        "Save changes"
                      )}
                    </Button>
                  </form>
                )}

                {/* Study plan Tab */}
                {tab === "plan" && <StudyPlan />}

                {/* Security Tab */}
                {tab === "security" && (
                  <form onSubmit={handleChangePassword} className="space-y-4">
                    <div>
                      <Label htmlFor="pf-old">Current password</Label>
                      <Input
                        id="pf-old"
                        type="password"
                        autoComplete="current-password"
                        placeholder="••••••••"
                        value={oldPassword}
                        onChange={(e) => setOldPassword(e.target.value)}
                        className="mt-1.5 bg-background"
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="pf-new">New password</Label>
                      <Input
                        id="pf-new"
                        type="password"
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="mt-1.5 bg-background"
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="pf-confirm">Confirm new password</Label>
                      <Input
                        id="pf-confirm"
                        type="password"
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="mt-1.5 bg-background"
                        required
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={loading}
                      className="w-full font-semibold"
                    >
                      {loading ? (
                        <>
                          <Loader size={16} className="animate-spin mr-2" />
                          Changing…
                        </>
                      ) : (
                        "Change password"
                      )}
                    </Button>
                  </form>
                )}

                {/* Delete Account Tab */}
                {tab === "delete" && (
                  <div className="space-y-4">
                    <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-lg">
                      <h3 className="font-semibold text-destructive mb-2 flex items-center gap-2">
                        <Trash2 size={16} aria-hidden="true" />
                        Danger zone
                      </h3>
                      <p className="text-foreground/70 text-sm mb-4">
                        Deleting your account is permanent. All your data will be erased.
                      </p>
                      <Button
                        onClick={handleDeleteAccount}
                        disabled={loading}
                        className="w-full bg-destructive font-semibold text-white hover:bg-destructive/90"
                      >
                        {loading ? (
                          <>
                            <Loader size={16} className="animate-spin mr-2" />
                            Deleting…
                          </>
                        ) : (
                          "Delete my account permanently"
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
          </Panel>

          <Panel
            title="My comments"
            meta={myComments ? myComments.total : undefined}
            actions={
              myComments && myComments.total > 0 && (
                <Button
                  onClick={handleDeleteAllMyComments}
                  size="sm"
                  variant="ghost"
                  className="text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  Delete all
                </Button>
              )
            }
          >
            <div className="flex flex-col gap-3 p-4 sm:p-5">

              {myCommentsError && (
                <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
                  {myCommentsError}
                </div>
              )}

              {myCommentsLoading ? (
                <PageLoader label="Loading comments…" />
              ) : !myComments || myComments.comments.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                  You haven&apos;t made any comments yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {myComments.comments.map((comment) => (
                    <div
                      key={comment.id}
                      className="rounded-lg p-3.5" style={{ background: "color-mix(in oklab, var(--primary) 6%, var(--card))", borderLeft: "3px solid var(--primary)" }}
                    >
                      <div className="flex justify-between items-start gap-2 mb-2">
                        <div className="flex-1">
                          <span className="font-mono text-xs font-semibold text-primary">
                            Course #{comment.course_id}
                          </span>
                          <p className="text-xs text-muted-foreground">
                            {new Date(comment.created_at).toLocaleString("en-US", {
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDeleteMyComment(comment.id)}
                          className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          title="Delete comment"
                          aria-label="Delete comment"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                      <p className="text-foreground/90 text-sm leading-relaxed whitespace-pre-wrap">
                        {comment.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {myComments && myCommentsTotalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-border">
                  <span className="font-mono text-xs text-muted-foreground">
                    Page {myCommentsPage} of {myCommentsTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => changeMyCommentsPage((p) => Math.max(1, p - 1))}
                      disabled={myCommentsPage === 1}
                      size="sm"
                      variant="outline"
                      className="gap-1"
                    >
                      <ChevronLeft size={14} />
                      Previous
                    </Button>
                    <Button
                      onClick={() => changeMyCommentsPage((p) => Math.min(myCommentsTotalPages, p + 1))}
                      disabled={myCommentsPage === myCommentsTotalPages}
                      size="sm"
                      variant="outline"
                      className="gap-1"
                    >
                      Next
                      <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
      </div>
    </AppShell>
  )
}
