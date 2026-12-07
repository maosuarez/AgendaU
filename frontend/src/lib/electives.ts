"use client"

import { useCallback, useMemo, useSyncExternalStore } from "react"
import { getApiUrl, apiErrorMessage } from "@/lib/api-client"
import { toFitCourses, type MyWeek } from "@/lib/my-week"
import type { FitBlock } from "@/lib/fit"

/**
 * Elective explorer (openspec change add-elective-explorer).
 *
 * The student's context (program, passed subjects, missing credits, interests)
 * lives only on this device. It is sent in the body of a recommendation
 * request and the server neither stores nor logs it. Grades are never asked.
 */

export interface PassedSubject {
  catalog_code: string
  name: string
}

export interface ElectiveProfile {
  program: string
  category: string
  passed: PassedSubject[]
  interests: string
  missing_credits: number | null
}

export interface ProgramSummary {
  code: string
  name: string
  version: string | null
  imported_at: string
  categories: { name: string; required_credits: number | null; count: number }[]
}

export interface SuggestedGroup {
  course_id: number
  code: number
  component: string | null
  section: string | null
  teacher_name: string | null
  schedules: FitBlock[]
}

export interface Recommendation {
  subject_id: number
  name: string
  catalog_code: string | null
  credits: number | null
  categories: string[]
  prerequisites: string | null
  theme_score: number
  new_days: string[]
  reasons: string[]
  /** "fits" unless non-fitting electives were requested (only_fitting: false). */
  verdict?: "fits" | "conflicts" | "pending"
  groups: SuggestedGroup[]
}

interface ProgramInfo {
  code: string
  name: string
  version: string | null
  imported_at: string
}

export interface RecommendationResponse {
  term: string
  program: ProgramInfo | null
  study_plan?: string | null
  open_mode: boolean
  notice: string | null
  total: number
  page: number
  page_size: number
  excluded: { conflicts: number; pending: number; passed: number }
  items: Recommendation[]
}

export interface CombinationResponse {
  term: string
  program: ProgramInfo | null
  study_plan?: string | null
  open_mode: boolean
  notice: string | null
  target_credits: number
  truncated: boolean
  proposals: { total_credits: number; new_days: string[]; subjects: Recommendation[] }[]
}

/** Backend limits. */
export const PASSED_MAX = 300
export const INTERESTS_MAX = 100

const STORAGE_KEY = "agendau.electives.v1"
const CHANGE_EVENT = "agendau:electives"
export const EMPTY_PROFILE: ElectiveProfile = { program: "", category: "", passed: [], interests: "", missing_credits: null }

function parse(raw: string): ElectiveProfile {
  try {
    const p = raw ? JSON.parse(raw) : {}
    return {
      program: typeof p.program === "string" ? p.program : "",
      category: typeof p.category === "string" ? p.category : "",
      passed: Array.isArray(p.passed)
        ? p.passed.filter((s: PassedSubject) => typeof s?.catalog_code === "string" && typeof s?.name === "string").slice(0, PASSED_MAX)
        : [],
      interests: typeof p.interests === "string" ? p.interests.slice(0, INTERESTS_MAX) : "",
      missing_credits: Number.isInteger(p.missing_credits) ? p.missing_credits : null,
    }
  } catch {
    return EMPTY_PROFILE
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

/** The student's elective profile, stored on this device only. */
export function useElectiveProfile() {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(STORAGE_KEY) ?? "", () => "")
  const profile = useMemo(() => parse(raw), [raw])

  const update = useCallback((change: (p: ElectiveProfile) => ElectiveProfile) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(change(parse(localStorage.getItem(STORAGE_KEY) ?? ""))))
    } catch {
      // Private mode / quota: nothing is kept, the page keeps working.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])

  /** Forgets everything this page stored on the device. */
  const clear = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // nothing stored
    }
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])

  return { profile, update, clear }
}

function requestBody(profile: ElectiveProfile, week: MyWeek, term: string | null) {
  return {
    term: term ?? undefined,
    program: profile.program || undefined,
    category: profile.category || undefined,
    passed_codes: profile.passed.map((p) => p.catalog_code),
    interests: profile.interests.trim() || undefined,
    missing_credits: profile.missing_credits ?? undefined,
    courses: toFitCourses(week),
    freetime: week.freetime,
  }
}

async function post<T>(path: string, body: unknown, fallback: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(getApiUrl(path), {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, fallback))
  return response.json()
}

export function fetchRecommendations(
  profile: ElectiveProfile,
  week: MyWeek,
  term: string | null,
  page: number,
  signal?: AbortSignal,
  onlyFitting = true,
): Promise<RecommendationResponse> {
  return post(
    "/electives/recommend",
    { ...requestBody(profile, week, term), only_fitting: onlyFitting, page, page_size: 20 },
    "Couldn't get recommendations.",
    signal,
  )
}

export function fetchCombinations(
  profile: ElectiveProfile,
  week: MyWeek,
  term: string | null,
  target: number,
  signal?: AbortSignal,
): Promise<CombinationResponse> {
  return post("/electives/combinations", { ...requestBody(profile, week, term), target_credits: target }, "Couldn't build combinations.", signal)
}

export async function fetchPrograms(signal?: AbortSignal): Promise<ProgramSummary[]> {
  const response = await fetch(getApiUrl("/programs"), { signal })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't load the programs."))
  return response.json()
}
