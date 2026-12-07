"use client"

import { useEffect, useState } from "react"
import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { searchSubjects, type SearchItem } from "@/lib/subjects"

export interface PickedSubject {
  catalog_code: string
  name: string
}

/**
 * Search box over the subject catalog that lists a few hits with a catalog code;
 * picking one calls `onPick` and clears the box.
 */
export function CatalogSubjectSearch({
  id,
  placeholder = "Search a subject…",
  onPick,
  exclude = [],
  disabled = false,
}: {
  id?: string
  placeholder?: string
  onPick: (s: PickedSubject) => void
  /** Catalog codes not offered as hits (already chosen). */
  exclude?: string[]
  disabled?: boolean
}) {
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<SearchItem[]>([])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchSubjects({ q, page_size: 6 }, controller.signal)
        .then((r) => setHits(r.items.filter((i) => i.catalog_code)))
        .catch(() => setHits([]))
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const shown = query.trim().length < 2 ? [] : hits.filter((h) => !exclude.includes(h.catalog_code as string))

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={id}
          className="pl-8"
          placeholder={placeholder}
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {shown.length > 0 && (
        <ul className="rounded-md border border-border bg-card">
          {shown.map((h) => (
            <li key={h.subject_id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-muted/50"
                onClick={() => {
                  onPick({ catalog_code: h.catalog_code as string, name: h.name })
                  setQuery("")
                }}
              >
                <span className="truncate">{h.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{h.catalog_code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
