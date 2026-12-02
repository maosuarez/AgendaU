"use client"

import { useState, useRef, useEffect, useId } from "react"
import { Input } from "@/components/ui/input"
import { Loader } from "lucide-react"

interface AutocompleteInputProps {
  id?: string
  value: string
  onChange: (value: string) => void
  /** Receives current text and returns suggestions to display */
  fetchSuggestions: (query: string) => Promise<string[]>
  placeholder?: string
  maxLength?: number
  className?: string
  disabled?: boolean
}

/**
 * Input with dropdown suggestions fetched from backend.
 * Only calls backend when value has at least 1 character.
 * Includes 250 ms debounce.
 */
export function AutocompleteInput({
  id,
  value,
  onChange,
  fetchSuggestions,
  placeholder,
  maxLength,
  className,
  disabled,
}: AutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [loading, setLoading]         = useState(false)
  const [open, setOpen]               = useState(false)
  const debounceRef                   = useRef<number | null>(null)
  const containerRef                  = useRef<HTMLDivElement>(null)
  const listboxId                     = useId()

  // Fetch with debounce whenever value changes
  useEffect(() => {
    if (debounceRef.current !== null) clearTimeout(debounceRef.current)

    // `value` is a controlled prop that the parent can change from anywhere, so the
    // loading/suggestion reset cannot move into an event handler; it is a debounce
    // synchronizing with an external request, which is what effects are for.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!value.trim()) {
      setSuggestions([])
      setLoading(false)
      setOpen(false)
      return
    }

    setLoading(true)
    /* eslint-enable react-hooks/set-state-in-effect */

    debounceRef.current = window.setTimeout(async () => {
      try {
        const results = await fetchSuggestions(value.trim())
        // Exclude exact typed value so redundant suggestion is not shown
        const filtered = results.filter(
          (s) => s.toLowerCase() !== value.trim().toLowerCase()
        )
        setSuggestions(filtered)
        setOpen(filtered.length > 0)
      } catch {
        setSuggestions([])
        setOpen(false)
      } finally {
        setLoading(false)
      }
    }, 250)

    return () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current)
    }
    // fetchSuggestions intentionally omitted — stable by design (re-running on identity change would refetch every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const handleSelect = (suggestion: string) => {
    onChange(suggestion)
    setSuggestions([])
    setOpen(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false)
    }
    if (e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault()
      containerRef.current?.querySelector<HTMLButtonElement>('[role="option"]')?.focus()
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (suggestions.length > 0) setOpen(true) }}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          className={`${className ?? ""} ${loading ? "pr-9" : ""}`.trim()}
          aria-autocomplete="list"
          aria-controls={open ? listboxId : undefined}
          aria-expanded={open}
        />
        {loading && (
          <Loader
            size={15}
            className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground pointer-events-none"
            aria-label="Searching…"
          />
        )}
      </div>

      {open && suggestions.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-md z-50 max-h-48 overflow-y-auto"
        >
          {suggestions.map((suggestion, index) => (
            <button
              key={index}
              type="button"
              role="option"
              aria-selected="false"
              onClick={() => handleSelect(suggestion)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false)
              }}
              className="
                w-full text-left px-3 py-2 text-sm text-foreground
                hover:bg-muted transition-colors
                border-b border-border last:border-0
                focus-visible:outline-none focus-visible:bg-muted
              "
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
