"use client"

import { useCallback, useMemo, useSyncExternalStore } from "react"

/**
 * "My week": the groups a student already counts on plus the hours they keep
 * free, stored on this device per academic term (openspec change add-fit-filter).
 * Nothing is sent to the server except when asking for fit verdicts or
 * generating schedules.
 */

export interface WeekGroup {
  code: number
  subject: string
  subject_id?: number | null
  catalog_code?: string | null
  component?: string | null
  section?: string | null
}

export interface MyWeek {
  groups: WeekGroup[]
  /** English weekday (lowercase) → blocked hours 0–23 */
  freetime: Record<string, number[]>
}

/** Fit requests accept at most this many selected groups. */
export const MY_WEEK_MAX_GROUPS = 20

const STORAGE_KEY = "agendau.myWeek.v1"
const CHANGE_EVENT = "agendau:my-week"
const EMPTY: MyWeek = { groups: [], freetime: {} }

function parseAll(raw: string | null): Record<string, MyWeek> {
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

function readAll(): Record<string, MyWeek> {
  return parseAll(localStorage.getItem(STORAGE_KEY))
}

function weekOf(all: Record<string, MyWeek>, term: string): MyWeek {
  const week = all[term]
  if (!week) return EMPTY
  return {
    groups: Array.isArray(week.groups) ? week.groups.filter((g) => Number.isInteger(g?.code)) : [],
    freetime: week.freetime && typeof week.freetime === "object" ? week.freetime : {},
  }
}

function readWeek(term: string): MyWeek {
  return weekOf(readAll(), term)
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

function writeWeek(term: string, week: MyWeek) {
  try {
    const all = readAll()
    all[term] = week
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // Private mode / quota: the selection then lasts only for this page view
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** True when the week has anything that can make an option not fit. */
export function weekIsSet(week: MyWeek): boolean {
  return week.groups.length > 0 || Object.values(week.freetime).some((h) => h.length > 0)
}

/** The selection for `term` (null until the term is known), kept in sync across tabs and components. */
export function useMyWeek(term: string | null) {
  // The stored string is the snapshot: stable while unchanged, so no extra renders.
  // (If storage is unavailable, changes are not kept and the UI stays as it was.)
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE_KEY) ?? "",
    () => "",
  )
  const week = useMemo(() => (term ? weekOf(parseAll(raw), term) : EMPTY), [raw, term])

  const update = useCallback(
    (change: (current: MyWeek) => MyWeek) => {
      if (!term) return
      writeWeek(term, change(readWeek(term)))
    },
    [term],
  )

  const has = useCallback((code: number) => week.groups.some((g) => g.code === code), [week])

  /** Adds a group (replacing another group of the same subject and component). */
  const add = useCallback(
    (group: WeekGroup) =>
      update((w) => {
        const others = w.groups.filter(
          (g) =>
            g.code !== group.code &&
            !(g.subject === group.subject && (g.catalog_code ?? null) === (group.catalog_code ?? null) && (g.component ?? "") === (group.component ?? "")),
        )
        if (others.length >= MY_WEEK_MAX_GROUPS) return w
        return { ...w, groups: [...others, group] }
      }),
    [update],
  )
  const remove = useCallback((code: number) => update((w) => ({ ...w, groups: w.groups.filter((g) => g.code !== code) })), [update])
  const clearGroups = useCallback(() => update((w) => ({ ...w, groups: [] })), [update])
  const setFreetime = useCallback(
    (next: Record<string, number[]> | ((prev: Record<string, number[]>) => Record<string, number[]>)) =>
      update((w) => ({ ...w, freetime: typeof next === "function" ? next(w.freetime) : next })),
    [update],
  )

  return { week, has, add, remove, clearGroups, setFreetime, ready: term !== null }
}
