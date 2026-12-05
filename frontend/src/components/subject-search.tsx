"use client"

import { useState, useRef, useEffect, useId } from "react"
import { Input } from "@/components/ui/input"
import { Loader, AlertCircle } from "lucide-react"
import { apiErrorMessage, getApiUrl, getErrorMessage } from "@/lib/api-client"
import { normalizeSubjectKey } from "@/lib/my-week"

interface SubjectHit {
  subject: string
  catalog_code: string | null
  credits: number | null
}

interface SubjectSearchProps {
  // catalogCode tells apart catalog subjects that share a name
  onSelectSubject: (subject: string, catalogCode: string | null, credits: number | null) => void
  disabled?: boolean
  // Subjects already chosen in another card: listed but not selectable, so a course can't be picked twice
  excludedSubjects?: string[]
}

export function SubjectSearch({ onSelectSubject, disabled, excludedSubjects = [] }: SubjectSearchProps) {
  const [searchTerm, setSearchTerm]   = useState("")
  const [suggestions, setSuggestions] = useState<SubjectHit[]>([])
  const [loading, setLoading]         = useState(false)
  const [error, setError]             = useState("")
  const debounceTimerRef              = useRef<number | null>(null)
  const containerRef                  = useRef<HTMLDivElement>(null)
  const inputId                       = useId()
  const listboxId                     = useId()
  const errorId                       = useId()

  // Single entry point for changing the term: resets the derived UI state in the event
  // handler (not in the effect below), so the effect only schedules the debounced search.
  const updateSearchTerm = (term: string) => {
    setSearchTerm(term)
    setError("")
    if (term.trim()) {
      setLoading(true)
    } else {
      setSuggestions([])
      setLoading(false)
    }
  }

  // Search debounce
  useEffect(() => {
    if (!searchTerm.trim()) return

    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current)
    }

    debounceTimerRef.current = window.setTimeout(async () => {
      try {
        const response = await fetch(
          getApiUrl(`/courses/search/subjects?query=${encodeURIComponent(searchTerm)}`),
          { headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` } }
        )

        if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't search courses."))

        const data = await response.json()
        const subjectList: SubjectHit[] = Array.isArray(data)
          ? data.map((item) => ({
              subject: item.subject,
              catalog_code: item.catalog_code ?? null,
              credits: typeof item.credits === "number" ? item.credits : null,
            }))
          : []

        setSuggestions(subjectList)

        if (subjectList.length === 0) {
          setError(`No course starts with "${searchTerm.trim()}".`)
        }
      } catch (err) {
        setError(getErrorMessage(err, "Couldn't search courses."))
        setSuggestions([])
      } finally {
        setLoading(false)
      }
    }, 250)

    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current)
      }
    }
  }, [searchTerm])

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setSuggestions([])
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const excludedKeys = new Set(excludedSubjects.map(normalizeSubjectKey))

  const handleSelectSubject = (hit: SubjectHit) => {
    if (excludedKeys.has(normalizeSubjectKey(hit.subject))) return
    updateSearchTerm("")
    onSelectSubject(hit.subject, hit.catalog_code, hit.credits)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      updateSearchTerm("")
    }
    if (e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault()
      // Focus on first item in listbox
      const firstBtn = containerRef.current?.querySelector<HTMLButtonElement>('[role="option"]')
      firstBtn?.focus()
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Input
          id={inputId}
          type="text"
          placeholder="Type the course name…"
          value={searchTerm}
          onChange={(e) => updateSearchTerm(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          aria-label="Search course"
          aria-autocomplete="list"
          aria-controls={suggestions.length > 0 ? listboxId : undefined}
          aria-expanded={suggestions.length > 0}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className="pr-9"
        />
        {loading && (
          <Loader
            size={15}
            className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
            aria-label="Searching…"
          />
        )}
      </div>

      {/* Inline error */}
      {error && (
        <div
          id={errorId}
          role="alert"
          className="flex items-center gap-2 mt-1.5 px-3 py-2 bg-destructive/8 border border-destructive/30 rounded-md text-destructive text-xs"
        >
          <AlertCircle size={13} aria-hidden="true" className="shrink-0" />
          {error}
        </div>
      )}

      {/* Suggestions */}
      {suggestions.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Suggested courses"
          className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-md z-50 max-h-48 overflow-y-auto"
        >
          {suggestions.map((hit, index) => {
            const alreadyAdded = excludedKeys.has(normalizeSubjectKey(hit.subject))
            return (
            <button
              key={index}
              type="button"
              role="option"
              aria-selected="false"
              aria-disabled={alreadyAdded}
              disabled={alreadyAdded}
              title={alreadyAdded ? "Already in your courses" : undefined}
              onClick={() => handleSelectSubject(hit)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSuggestions([])
                  setSearchTerm("")
                }
              }}
              className="
                w-full text-left px-3 py-2 text-sm text-foreground font-medium
                hover:bg-muted transition-colors
                border-b border-border last:border-0
                focus-visible:outline-none focus-visible:bg-muted
                disabled:cursor-not-allowed disabled:text-muted-foreground disabled:hover:bg-transparent
                flex items-center justify-between gap-2
              "
            >
              <span className="min-w-0">
                {hit.subject}
              </span>
              <span className="flex shrink-0 items-center gap-2 font-mono text-[0.6875rem] font-normal text-muted-foreground">
                {hit.credits !== null && <span>{hit.credits} cr</span>}
                {alreadyAdded && <span>already added</span>}
              </span>
            </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
