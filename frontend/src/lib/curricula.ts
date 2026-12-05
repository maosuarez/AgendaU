import { useEffect, useState } from "react"
import { apiErrorMessage, getApiUrl } from "@/lib/api-client"

// Study plans (openspec add-curricula) and the user's own plan (add-profile-curriculum)

export interface CurriculumSummary {
  program_code: string
  program_name: string
  version: string
  effective_from: string | null
  total_credits: number | null
  computed_credits: number
  semester_count: number
}

export interface CurriculumItem {
  id: number
  key: string
  name: string
  kind: "subject" | "elective" | "emphasis"
  credits: number
  category: string | null
  catalog_code: string | null
  requirement: string | null
  prerequisites: { id: number; name: string }[]
  corequisites: { id: number; name: string }[]
}

export interface CurriculumSemester {
  number: number
  credit_limit: number
  credits: number
  items: CurriculumItem[]
}

export interface Curriculum extends CurriculumSummary {
  notes: string | null
  semesters: CurriculumSemester[]
}

export interface MyCurriculum {
  program_code: string
  version: string
  available: boolean
  passed_keys: string[]
  updated_at: string | null
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem("authToken")
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function fetchCurricula(signal?: AbortSignal): Promise<CurriculumSummary[]> {
  const response = await fetch(getApiUrl("/curricula"), { signal })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't load the study plans."))
  return response.json()
}

export async function fetchCurriculum(programCode: string, version: string, signal?: AbortSignal): Promise<Curriculum> {
  const path = `/curricula/${encodeURIComponent(programCode)}/${encodeURIComponent(version)}`
  const response = await fetch(getApiUrl(path), { signal })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't load the study plan."))
  return response.json()
}

export async function fetchMyCurriculum(signal?: AbortSignal): Promise<MyCurriculum | null> {
  const response = await fetch(getApiUrl("/me/curriculum"), { signal, headers: authHeaders() })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't load your study plan."))
  return response.json()
}

export async function saveMyCurriculum(programCode: string, version: string, passedKeys: string[]): Promise<MyCurriculum> {
  const response = await fetch(getApiUrl("/me/curriculum"), {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ program_code: programCode, version, passed_keys: passedKeys }),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't save your study plan."))
  return response.json()
}

export async function clearMyCurriculum(): Promise<void> {
  const response = await fetch(getApiUrl("/me/curriculum"), { method: "DELETE", headers: authHeaders() })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't remove your study plan."))
}

/** Catalog codes of the passed items of a plan (used by the elective explorer). */
export function passedCatalogCodes(plan: Curriculum, passedKeys: string[]): string[] {
  const passed = new Set(passedKeys)
  return plan.semesters.flatMap((s) => s.items).filter((i) => i.catalog_code && passed.has(i.key)).map((i) => i.catalog_code as string)
}

/**
 * Catalog codes passed in the study plan saved to the signed-in user's profile;
 * empty when there is none or it cannot be loaded (informative only).
 */
export function usePlanPassedCodes(): string[] {
  const [codes, setCodes] = useState<string[]>([])
  useEffect(() => {
    const controller = new AbortController()
    fetchMyCurriculum(controller.signal)
      .then(async (mine) => {
        if (!mine || !mine.available || mine.passed_keys.length === 0) return
        const plan = await fetchCurriculum(mine.program_code, mine.version, controller.signal)
        setCodes(passedCatalogCodes(plan, mine.passed_keys))
      })
      .catch(() => {
        // the explorer works without it
      })
    return () => controller.abort()
  }, [])
  return codes
}
