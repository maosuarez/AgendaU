"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Send, Trash2, Loader, MessageSquare, ChevronLeft, ChevronRight, Pencil, Eraser } from "lucide-react"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"

interface Comment {
  id: number
  content: string
  profile_id: number
  course_id: number
  created_at: string
  author_name: string | null
  author_email: string | null
}

interface CommentListResponse {
  total: number
  page: number
  page_size: number
  comments: Comment[]
}

interface CommentSectionProps {
  courseId: string
}

export function CommentSection({ courseId }: CommentSectionProps) {
  const [commentsData, setCommentsData] = useState<CommentListResponse | null>(null)
  const [newComment, setNewComment] = useState("")
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [currentPage, setCurrentPage] = useState(1)
  const [currentUserId, setCurrentUserId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editContent, setEditContent] = useState("")
  const [editError, setEditError] = useState("")
  const [editSubmitting, setEditSubmitting] = useState(false)
  const pageSize = 10

  const fetchCurrentUser = async () => {
    try {
      const token = localStorage.getItem("authToken")
      if (!token) return

      const response = await fetch(getApiUrl("/auth/profile"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
      if (response.ok) {
        const profile = await response.json()
        setCurrentUserId(profile.id)
      }
    } catch (err) {
      console.error("Error fetching user profile:", err)
    }
  }

  // Fetch without setting loading/error synchronously, so it is safe to call from an effect
  // (loading starts as true; page changes set it in handlePageChange).
  const loadComments = async (page: number) => {
    try {
      const response = await fetch(
        getApiUrl(`/comments/?course_id=${courseId}&page=${page}&page_size=${pageSize}`)
      )

      if (response.ok) {
        const data: CommentListResponse = await response.json()
        setCommentsData(data)
      } else {
        setError(await apiErrorMessage(response, "Couldn't load the comments."))
      }
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't load the comments."))
      console.error("Failed to fetch comments:", err)
    } finally {
      setLoading(false)
    }
  }

  // Reload with spinner and cleared error (after post/delete)
  const fetchComments = async (page: number) => {
    setLoading(true)
    setError("")
    await loadComments(page)
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch for the current course/page; setState only runs after the awaited request
    loadComments(currentPage)
    // loadComments is recreated every render; re-fetch only when the course or page changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, currentPage])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- profile fetch on mount; setState only runs after the awaited request
    fetchCurrentUser()
  }, [])

  const handleAddComment = async () => {
    if (!newComment.trim()) return
    if (newComment.length > 500) {
      setError("Comment cannot exceed 500 characters")
      return
    }

    try {
      setSubmitting(true)
      setError("")
      
      const token = localStorage.getItem("authToken")
      if (!token) {
        setError("You must be logged in to comment")
        return
      }

      const response = await fetch(getApiUrl("/comments"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          content: newComment.trim(),
          course_id: parseInt(courseId),
        }),
      })

      if (response.ok) {
        setNewComment("")
        // Reload first page to view new comment
        setCurrentPage(1)
        await fetchComments(1)
      } else {
        setError(await apiErrorMessage(response, "Couldn't post your comment."))
      }
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't post your comment."))
      console.error("Failed to add comment:", err)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteComment = async (commentId: number) => {
    if (!confirm("Delete this comment?")) return

    try {
      const token = localStorage.getItem("authToken")
      if (!token) {
        setError("You must be logged in to delete comments")
        return
      }

      const response = await fetch(getApiUrl(`/comments/${commentId}`), {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
      
      if (response.ok) {
        // Reload current page
        await fetchComments(currentPage)
      } else {
        setError(await apiErrorMessage(response, "Couldn't delete the comment.", {
          403: "You can only delete your own comments.",
        }))
      }
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the comment."))
      console.error("Failed to delete comment:", err)
    }
  }

  const handleEditComment = async (commentId: number) => {
    if (editContent.length > 500) {
      setEditError("Comment cannot exceed 500 characters")
      return
    }
    if (!editContent.trim()) return

    try {
      setEditSubmitting(true)
      setEditError("")

      const token = localStorage.getItem("authToken")
      if (!token) {
        setEditError("You must be logged in to edit comments")
        return
      }

      const response = await fetch(getApiUrl(`/comments/${commentId}`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content: editContent.trim() }),
      })

      if (response.ok) {
        const updated = await response.json()
        setCommentsData((prev) => {
          if (!prev) return prev
          return {
            ...prev,
            comments: prev.comments.map((c) => (c.id === commentId ? updated : c)),
          }
        })
        setEditingId(null)
        setEditContent("")
      } else {
        setEditError(await apiErrorMessage(response, "Couldn't save your edit.", {
          403: "You can only edit your own comments.",
        }))
      }
    } catch (err) {
      setEditError(getErrorMessage(err, "Couldn't save your edit."))
      console.error("Failed to edit comment:", err)
    } finally {
      setEditSubmitting(false)
    }
  }

  const handleDeleteAllMyComments = async () => {
    if (!confirm("Delete all your comments across all courses? This action cannot be undone.")) return

    try {
      const token = localStorage.getItem("authToken")
      if (!token) {
        setError("You must be logged in to delete comments")
        return
      }

      const response = await fetch(getApiUrl("/comments/me/all"), {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        setCurrentPage(1)
        await fetchComments(1)
      } else {
        setError(await apiErrorMessage(response, "Couldn't delete your comments."))
      }
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete your comments."))
      console.error("Failed to delete all comments:", err)
    }
  }

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && commentsData && newPage <= Math.ceil(commentsData.total / pageSize)) {
      setLoading(true)
      setCurrentPage(newPage)
    }
  }

  const totalPages = commentsData ? Math.ceil(commentsData.total / pageSize) : 0
  const comments = commentsData?.comments || []

  return (
    <div className="flex flex-col h-full space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-bold text-foreground flex items-center gap-2">
          <MessageSquare size={20} />
          Comments
        </h3>
        <div className="flex items-center gap-3">
          {commentsData && (
            <span className="text-sm text-foreground/60">
              {commentsData.total} {commentsData.total === 1 ? "comment" : "comments"}
            </span>
          )}
          {currentUserId !== null && (
            <button
              onClick={handleDeleteAllMyComments}
              title="Delete all my comments"
              aria-label="Delete all my comments"
              className="p-1.5 rounded-md text-destructive/60 hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <Eraser size={16} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
          {error}
        </div>
      )}

      {/* Add Comment */}
      <div className="space-y-2">
        <Textarea
          placeholder="Write a comment... (maximum 500 characters)"
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          maxLength={500}
          className="bg-background border-primary/30 text-sm min-h-[80px] resize-none"
        />
        <div className="flex justify-between items-center">
          <span className="text-xs text-foreground/50">
            {newComment.length}/500 characters
          </span>
          <Button
            onClick={handleAddComment}
            disabled={submitting || !newComment.trim()}
            size="sm"
            className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            {submitting ? (
              <>
                <Loader size={14} className="animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send size={14} />
                Comment
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Comments List */}
      <div className="flex-1 overflow-y-auto space-y-3 min-h-0">
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-primary"></div>
          </div>
        ) : comments.length === 0 ? (
          <div className="text-center text-foreground/60 text-sm py-8 px-4 bg-background/30 rounded-lg border border-dashed border-primary/20 space-y-1">
            <p>No comments yet.</p>
            <p>Be the first to comment!</p>
          </div>
        ) : (
          comments.map((comment) => (
            <div
              key={comment.id}
              className="p-4 bg-background/50 rounded-lg border border-primary/10 hover:border-primary/30 transition-colors"
            >
              <div className="flex justify-between items-start gap-2 mb-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-primary text-sm">
                      {comment.author_name || "User"}
                    </span>
                    {comment.author_email && (
                      <span className="text-xs text-foreground/40">
                        ({comment.author_email})
                      </span>
                    )}
                  </div>
                  <span className="text-foreground/40 text-xs">
                    {new Date(comment.created_at).toLocaleString("en-US", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                {currentUserId === comment.profile_id && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingId(comment.id)
                        setEditContent(comment.content)
                        setEditError("")
                      }}
                      className="text-primary/60 hover:bg-primary/10 p-1.5 rounded transition-colors"
                      title="Edit comment"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => handleDeleteComment(comment.id)}
                      className="text-destructive hover:bg-destructive/10 p-1.5 rounded transition-colors"
                      title="Delete comment"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              {editingId === comment.id ? (
                <div className="space-y-2 mt-2">
                  {editError && (
                    <p className="text-destructive text-xs">{editError}</p>
                  )}
                  <Textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    maxLength={500}
                    className="bg-background border-primary/30 text-sm min-h-[80px] resize-none"
                  />
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-foreground/50">
                      {editContent.length}/500 characters
                    </span>
                    <div className="flex gap-2">
                      <Button
                        onClick={() => {
                          setEditingId(null)
                          setEditContent("")
                          setEditError("")
                        }}
                        size="sm"
                        variant="outline"
                        disabled={editSubmitting}
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={() => handleEditComment(comment.id)}
                        size="sm"
                        disabled={editSubmitting || !editContent.trim()}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground"
                      >
                        {editSubmitting ? (
                          <Loader size={14} className="animate-spin" />
                        ) : (
                          "Save"
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-foreground/90 text-sm leading-relaxed whitespace-pre-wrap">
                  {comment.content}
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {commentsData && totalPages > 1 && (
        <div className="flex items-center justify-between pt-3 border-t border-primary/20">
          <span className="text-xs text-foreground/60">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              size="sm"
              variant="outline"
              className="gap-1"
            >
              <ChevronLeft size={14} />
              Previous
            </Button>
            <Button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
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
  )
}