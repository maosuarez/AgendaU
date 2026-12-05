"use client"

import type React from "react"

import { useState, useEffect, useCallback } from "react"
import { useAuth } from "@/app/auth-context"
import { useRouter } from "next/navigation"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AlertCircle, Check, Loader, Trash2, ChevronLeft, ChevronRight, Lock, User as UserIcon } from "lucide-react"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { StudyPlan } from "@/components/profile/study-plan"
import { cn } from "@/lib/utils"

export default function ProfilePage() {
  const { user, updateProfile, changePassword, deleteAccount, authDisabled } = useAuth()
  const router = useRouter()
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState("")
  const [profileSuccess, setProfileSuccess] = useState("")

  const [passwordLoading, setPasswordLoading] = useState(false)
  const [passwordError, setPasswordError] = useState("")
  const [passwordSuccess, setPasswordSuccess] = useState("")

  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState("")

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
    setProfileError("")
    setProfileSuccess("")
    setProfileLoading(true)

    try {
      await updateProfile({ name, email, bio })
      setProfileSuccess("Profile updated successfully")
    } catch (err) {
      setProfileError(getErrorMessage(err, "Couldn't update your profile."))
    } finally {
      setProfileLoading(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPasswordError("")
    setPasswordSuccess("")

    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match")
      return
    }

    if (newPassword.length < 6) {
      setPasswordError("Password must be at least 6 characters")
      return
    }

    setPasswordLoading(true)

    try {
      await changePassword(oldPassword, newPassword)
      setPasswordSuccess("Password changed successfully")
      setOldPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch (err) {
      setPasswordError(getErrorMessage(err, "Couldn't change your password."))
    } finally {
      setPasswordLoading(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!confirm("Are you sure? This action cannot be undone.")) return
    setDeleteError("")
    setDeleteLoading(true)
    try {
      await deleteAccount()
      router.push("/")
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Couldn't delete your account."))
      setDeleteLoading(false)
    }
  }

  return (
    <AppShell width="wide">
      <PageHeader
        eyebrow="Account & Curriculum"
        title={user?.name ? <>Hi, {user.name.split(" ")[0]}.</> : "Your profile."}
        accent="Everything in one place."
        description="Manage your personal details, track your study plan progress, update security, and review your comments."
      />

      <div className="flex flex-col gap-6">
        {/* ── Top Row: Details + Password (full width single-card when authDisabled) ── */}
        <div className={cn("grid items-start gap-5", !authDisabled && "lg:grid-cols-2")}>
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <UserIcon size={15} className="text-muted-foreground" aria-hidden="true" />
                Account details
              </span>
            }
            description="Your display name, email, and bio."
            bodyClassName="flex flex-col gap-4 p-4 sm:p-5"
          >
            {profileError && (
              <Notice>
                <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                {profileError}
              </Notice>
            )}
            {profileSuccess && (
              <Notice tone="success">
                <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-chart-3" />
                {profileSuccess}
              </Notice>
            )}
            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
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
              </div>

              <div>
                <Label htmlFor="pf-bio">
                  Bio <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="pf-bio"
                  type="text"
                  placeholder="Tell us about yourself"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1.5 bg-background"
                />
              </div>

              <Button type="submit" disabled={profileLoading} className="font-semibold">
                {profileLoading ? (
                  <>
                    <Loader size={16} className="mr-2 animate-spin" />
                    Saving…
                  </>
                ) : (
                  "Save changes"
                )}
              </Button>
            </form>
          </Panel>

          {!authDisabled && (
            <Panel
              title={
                <span className="inline-flex items-center gap-2">
                  <Lock size={15} className="text-muted-foreground" aria-hidden="true" />
                  Password & security
                </span>
              }
              description="Update the password used to sign in."
              bodyClassName="flex flex-col gap-4 p-4 sm:p-5"
            >
              {passwordError && (
                <Notice>
                  <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                  {passwordError}
                </Notice>
              )}
              {passwordSuccess && (
                <Notice tone="success">
                  <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-chart-3" />
                  {passwordSuccess}
                </Notice>
              )}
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

                <div className="grid gap-4 sm:grid-cols-2">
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
                </div>

                <Button type="submit" disabled={passwordLoading} className="font-semibold">
                  {passwordLoading ? (
                    <>
                      <Loader size={16} className="mr-2 animate-spin" />
                      Changing…
                    </>
                  ) : (
                    "Change password"
                  )}
                </Button>
              </form>
            </Panel>
          )}
        </div>

        {/* ── Full-Width Study Plan Section ── */}
        <Panel
          title="Study plan"
          description="Select your program's study plan and check off passed courses. Electives mode excludes subjects from this plan."
          bodyClassName="p-4 sm:p-5"
        >
          <StudyPlan />
        </Panel>

        {/* ── Bottom Row: My Comments + Danger Zone ── */}
        <div className={cn("grid items-start gap-5", !authDisabled && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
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
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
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
                <div className="grid gap-3 md:grid-cols-2">
                  {myComments.comments.map((comment) => (
                    <div
                      key={comment.id}
                      className="rounded-lg p-3.5"
                      style={{
                        background: "color-mix(in oklab, var(--primary) 6%, var(--card))",
                        borderLeft: "3px solid var(--primary)",
                      }}
                    >
                      <div className="mb-2 flex items-start justify-between gap-2">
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
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                        {comment.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {myComments && myCommentsTotalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border pt-3">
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

          {!authDisabled && (
            <Panel
              title={
                <span className="inline-flex items-center gap-2 text-destructive">
                  <Trash2 size={15} aria-hidden="true" />
                  Danger zone
                </span>
              }
              description="Permanent account actions."
              bodyClassName="flex flex-col gap-4 p-4 sm:p-5"
            >
              {deleteError && (
                <Notice>
                  <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                  {deleteError}
                </Notice>
              )}
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                <p className="mb-4 text-sm text-foreground/80">
                  Deleting your account is permanent. Your profile, study plan, saved schedules, and comments will be erased.
                </p>
                <Button
                  onClick={handleDeleteAccount}
                  disabled={deleteLoading}
                  className="w-full bg-destructive font-semibold text-white hover:bg-destructive/90"
                >
                  {deleteLoading ? (
                    <>
                      <Loader size={16} className="mr-2 animate-spin" />
                      Deleting…
                    </>
                  ) : (
                    "Delete my account permanently"
                  )}
                </Button>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </AppShell>
  )
}
