"use client"

import { useEffect, useState } from "react"
import { getApiUrl } from "@/lib/api-client"

/** Code of the active academic term (e.g. "2027-1"), or null while loading / if none. */
export function useActiveTerm(): string | null {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch(getApiUrl("/terms"))
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { active: string | null } | null) => {
        if (!cancelled && body) setActive(body.active)
      })
      .catch(() => {
        // The term label is informative only; reads already default to the active term.
      })
    return () => {
      cancelled = true
    }
  }, [])
  return active
}
