"use client"

import { useCallback, useMemo, useSyncExternalStore } from "react"

/**
 * Single-state working week ("My week") per academic term.
 *
 * The student's Generator courses (with optional professor/section filters) and
 * blocked free-time hours form one unified state stored on this device and shared
 * across Generate, Explore, and Courses.
 */

export interface GeneratorCourse {
  id: string
  subject: string
  catalogCode?: string | null
  credits?: number | null
  teachers: string[]
  codes: string[]
  availableTeachers?: string[]
  availableCodes?: string[]
}

export interface MyWeek {
  courses: GeneratorCourse[]
  /** English weekday (lowercase) → blocked hours 0–23 */
  freetime: Record<string, number[]>
}

export const MAX_WEEK_COURSES = 12

const STORAGE_KEY = "agendau.week.v2"
const LEGACY_DRAFT_KEY = "scheduleDraft_v2"
const LEGACY_WEEK_KEY = "agendau.myWeek.v1"
const CHANGE_EVENT = "agendau:my-week"
const EMPTY: MyWeek = { courses: [], freetime: {} }

export interface SubjectSeed {
  subject: string
  catalogCode?: string | null
  credits?: number | null
}

/**
 * Deduplicate subject entries by normalized name (multi-component schedules
 * hold one item per component) and build clean GeneratorCourse cards.
 */
export function buildGeneratorCourses(items: ReadonlyArray<SubjectSeed>): GeneratorCourse[] {
  const seen = new Set<string>()
  const result: GeneratorCourse[] = []
  const stamp = Date.now()
  for (const item of items) {
    const subject = (item.subject ?? "").trim()
    if (!subject) continue
    const key = normalizeSubjectKey(subject)
    if (seen.has(key)) continue
    seen.add(key)
    result.push({
      id: `${stamp}-${result.length}-${Math.random().toString(36).slice(2, 6)}`,
      subject,
      catalogCode: item.catalogCode ?? null,
      ...(item.credits !== undefined ? { credits: item.credits } : {}),
      teachers: [],
      codes: [],
    })
    if (result.length >= MAX_WEEK_COURSES) break
  }
  return result
}

export function normalizeSubjectKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
}

function parseStore(raw: string | null): Record<string, MyWeek> {
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

function sanitizeWeek(raw: unknown): MyWeek {
  if (!raw || typeof raw !== "object") return EMPTY
  const obj = raw as { courses?: unknown; freetime?: unknown }
  const seen = new Set<string>()
  const courses: GeneratorCourse[] = []
  if (Array.isArray(obj.courses)) {
    for (const c of obj.courses) {
      if (!c || typeof c !== "object") continue
      const item = c as Partial<GeneratorCourse>
      const subj = typeof item.subject === "string" ? item.subject : ""
      if (subj) {
        const key = normalizeSubjectKey(subj)
        if (seen.has(key)) continue
        seen.add(key)
      }
      courses.push({
        id: typeof item.id === "string" && item.id ? item.id : `${Date.now()}-${courses.length}`,
        subject: subj,
        catalogCode: typeof item.catalogCode === "string" ? item.catalogCode : null,
        ...(typeof item.credits === "number" || item.credits === null ? { credits: item.credits } : {}),
        teachers: Array.isArray(item.teachers) ? item.teachers.filter((t): t is string => typeof t === "string") : [],
        codes: Array.isArray(item.codes) ? item.codes.map(String) : [],
        ...(Array.isArray(item.availableTeachers) ? { availableTeachers: item.availableTeachers } : {}),
        ...(Array.isArray(item.availableCodes) ? { availableCodes: item.availableCodes.map(String) } : {}),
      })
    }
  }
  const freetime = obj.freetime && typeof obj.freetime === "object" ? (obj.freetime as Record<string, number[]>) : {}
  return { courses: courses.slice(0, MAX_WEEK_COURSES), freetime }
}

/** One-time migration from legacy `scheduleDraft_v2` + `agendau.myWeek.v1` into `agendau.week.v2`. */
function migrateLegacy(term: string): MyWeek | null {
  try {
    const draftRaw = localStorage.getItem(LEGACY_DRAFT_KEY)
    const legacyWeekRaw = localStorage.getItem(LEGACY_WEEK_KEY)
    if (!draftRaw && !legacyWeekRaw) return null

    const courses: GeneratorCourse[] = []
    const byKey = new Map<string, GeneratorCourse>()
    let freetime: Record<string, number[]> = {}

    if (draftRaw) {
      const draft = JSON.parse(draftRaw) as { courses?: unknown[]; freeTime?: Record<string, number[]> }
      if (draft?.freeTime && typeof draft.freeTime === "object") {
        freetime = draft.freeTime
      }
      if (Array.isArray(draft?.courses)) {
        for (const c of sanitizeWeek({ courses: draft.courses }).courses) {
          courses.push(c)
          if (c.subject) byKey.set(normalizeSubjectKey(c.subject), c)
        }
      }
    }

    if (legacyWeekRaw) {
      const all = parseStore(legacyWeekRaw) as Record<string, { groups?: { code: number; subject: string; catalog_code?: string | null }[]; freetime?: Record<string, number[]> }>
      const termData = all[term]
      if (termData) {
        if (termData.freetime && Object.keys(termData.freetime).length > 0) {
          freetime = termData.freetime
        }
        if (Array.isArray(termData.groups)) {
          for (const g of termData.groups) {
            if (!g?.subject || !Number.isInteger(g.code)) continue
            const key = normalizeSubjectKey(g.subject)
            const existing = byKey.get(key)
            if (existing) {
              const codeStr = String(g.code)
              if (!existing.codes.includes(codeStr)) existing.codes.push(codeStr)
            } else if (courses.length < MAX_WEEK_COURSES) {
              const created: GeneratorCourse = {
                id: `migrated-${key}`,
                subject: g.subject,
                catalogCode: g.catalog_code ?? null,
                teachers: [],
                codes: [String(g.code)],
              }
              courses.push(created)
              byKey.set(key, created)
            }
          }
        }
      }
    }

    const migrated = { courses: courses.slice(0, MAX_WEEK_COURSES), freetime }
    const store = parseStore(localStorage.getItem(STORAGE_KEY))
    store[term] = migrated
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    localStorage.removeItem(LEGACY_DRAFT_KEY)
    localStorage.removeItem(LEGACY_WEEK_KEY)
    return migrated
  } catch {
    return null
  }
}

function readWeek(term: string): MyWeek {
  const store = parseStore(localStorage.getItem(STORAGE_KEY))
  if (store[term]) return sanitizeWeek(store[term])
  return migrateLegacy(term) ?? EMPTY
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
    const store = parseStore(localStorage.getItem(STORAGE_KEY))
    store[term] = week
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Private mode / quota: the selection lasts for this page view only
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** True when the week has any chosen courses or blocked hours. */
export function weekIsSet(week: MyWeek): boolean {
  return week.courses.some((c) => Boolean(c.subject.trim())) || Object.values(week.freetime).some((h) => h.length > 0)
}

/** Payload sent to `/catalog/fit` and `/electives/*`. */
export function toFitCourses(week: MyWeek) {
  return week.courses
    .filter((c) => c.subject.trim().length > 0)
    .map((c) => ({
      subject: c.subject,
      profesores: c.teachers,
      codes: c.codes.map((x) => Number.parseInt(x, 10)).filter((n) => Number.isInteger(n)),
    }))
}

/** Single-state Generator/week selection for `term`, synced across pages and tabs. */
export function useMyWeek(term: string | null) {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE_KEY) ?? "",
    () => "",
  )

  const week = useMemo(() => {
    if (!term) return EMPTY
    const store = parseStore(raw)
    if (store[term]) return sanitizeWeek(store[term])
    // Fallback to legacy without writing during render
    return EMPTY
  }, [raw, term])

  const update = useCallback(
    (change: (current: MyWeek) => MyWeek) => {
      if (!term) return
      writeWeek(term, change(readWeek(term)))
    },
    [term],
  )

  const ensureMigrated = useCallback(() => {
    if (!term) return
    const store = parseStore(localStorage.getItem(STORAGE_KEY))
    if (!store[term]) {
      const migrated = migrateLegacy(term)
      if (migrated) window.dispatchEvent(new Event(CHANGE_EVENT))
    }
  }, [term])

  const hasSubject = useCallback(
    (subject: string) => {
      const key = normalizeSubjectKey(subject)
      return week.courses.some((c) => c.subject && normalizeSubjectKey(c.subject) === key)
    },
    [week.courses],
  )

  const hasCode = useCallback(
    (subject: string, code: number) => {
      const key = normalizeSubjectKey(subject)
      const course = week.courses.find((c) => c.subject && normalizeSubjectKey(c.subject) === key)
      return Boolean(course && course.codes.includes(String(code)))
    },
    [week.courses],
  )

  const addSubject = useCallback(
    (
      subject: string,
      opts?: {
        catalogCode?: string | null
        credits?: number | null
        codes?: number[]
        availableCodes?: string[]
        availableTeachers?: string[]
      },
    ) => {
      update((w) => {
        const key = normalizeSubjectKey(subject)
        const existingIdx = w.courses.findIndex((c) => c.subject && normalizeSubjectKey(c.subject) === key)
        const newCodes = (opts?.codes ?? []).map(String)
        if (existingIdx >= 0) {
          const prev = w.courses[existingIdx]
          const mergedCodes = newCodes.length > 0 ? [...new Set([...prev.codes, ...newCodes])] : prev.codes
          const nextCredits = prev.credits === undefined && opts?.credits !== undefined ? opts.credits : prev.credits
          if (mergedCodes === prev.codes && nextCredits === prev.credits) return w
          const nextCourses = [...w.courses]
          nextCourses[existingIdx] = {
            ...prev,
            codes: mergedCodes,
            ...(nextCredits !== undefined ? { credits: nextCredits } : {}),
          }
          return { ...w, courses: nextCourses }
        }
        const activeCount = w.courses.filter((c) => c.subject.trim().length > 0).length
        if (activeCount >= MAX_WEEK_COURSES) return w
        const created: GeneratorCourse = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          subject,
          catalogCode: opts?.catalogCode ?? null,
          ...(opts?.credits !== undefined ? { credits: opts.credits } : {}),
          teachers: [],
          codes: newCodes,
          ...(opts?.availableCodes ? { availableCodes: opts.availableCodes } : {}),
          ...(opts?.availableTeachers ? { availableTeachers: opts.availableTeachers } : {}),
        }
        return { ...w, courses: [...w.courses, created] }
      })
    },
    [update],
  )

  const toggleSection = useCallback(
    (subject: string, code: number, catalogCode?: string | null) => {
      update((w) => {
        const key = normalizeSubjectKey(subject)
        const codeStr = String(code)
        const idx = w.courses.findIndex((c) => c.subject && normalizeSubjectKey(c.subject) === key)
        if (idx === -1) {
          const activeCount = w.courses.filter((c) => c.subject.trim().length > 0).length
          if (activeCount >= MAX_WEEK_COURSES) return w
          return {
            ...w,
            courses: [
              ...w.courses,
              {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                subject,
                catalogCode: catalogCode ?? null,
                teachers: [],
                codes: [codeStr],
              },
            ],
          }
        }
        const prev = w.courses[idx]
        if (prev.codes.includes(codeStr)) {
          const remaining = prev.codes.filter((c) => c !== codeStr)
          if (remaining.length === 0) {
            return { ...w, courses: w.courses.filter((_, i) => i !== idx) }
          }
          const nextCourses = [...w.courses]
          nextCourses[idx] = { ...prev, codes: remaining }
          return { ...w, courses: nextCourses }
        }
        const nextCourses = [...w.courses]
        nextCourses[idx] = { ...prev, codes: [...prev.codes, codeStr] }
        return { ...w, courses: nextCourses }
      })
    },
    [update],
  )

  const removeSubject = useCallback(
    (subject: string) => {
      const key = normalizeSubjectKey(subject)
      update((w) => ({
        ...w,
        courses: w.courses.filter((c) => !c.subject || normalizeSubjectKey(c.subject) !== key),
      }))
    },
    [update],
  )

  const setCourses = useCallback(
    (next: GeneratorCourse[] | ((prev: GeneratorCourse[]) => GeneratorCourse[])) => {
      update((w) => ({
        ...w,
        courses: typeof next === "function" ? next(w.courses) : next,
      }))
    },
    [update],
  )

  const clearCourses = useCallback(() => update((w) => ({ ...w, courses: [] })), [update])

  const loadSubjects = useCallback(
    (items: ReadonlyArray<SubjectSeed>, mode: "replace" | "merge") => {
      const incoming = buildGeneratorCourses(items)
      update((w) => {
        if (mode === "replace") {
          return { ...w, courses: incoming }
        }
        const existing = w.courses.filter((c) => c.subject.trim().length > 0)
        const existingKeys = new Set(existing.map((c) => normalizeSubjectKey(c.subject)))
        const extras = incoming.filter((c) => !existingKeys.has(normalizeSubjectKey(c.subject)))
        return { ...w, courses: [...existing, ...extras].slice(0, MAX_WEEK_COURSES) }
      })
    },
    [update],
  )

  const setFreetime = useCallback(
    (next: Record<string, number[]> | ((prev: Record<string, number[]>) => Record<string, number[]>)) =>
      update((w) => ({ ...w, freetime: typeof next === "function" ? next(w.freetime) : next })),
    [update],
  )

  return {
    week,
    ready: term !== null,
    ensureMigrated,
    hasSubject,
    hasCode,
    addSubject,
    toggleSection,
    removeSubject,
    setCourses,
    clearCourses,
    loadSubjects,
    setFreetime,
  }
}
