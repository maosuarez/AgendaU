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

/** A passed catalog subject that is not a plan item, optionally filling an elective/emphasis slot. */
export interface ExtraSubject {
  catalog_code: string
  name: string
  slot_key: string | null
}

export interface MyCurriculum {
  program_code: string
  version: string
  available: boolean
  passed_keys: string[]
  extra_subjects: ExtraSubject[]
  updated_at: string | null
}

/** Backend limit on extra passed subjects. */
export const EXTRA_MAX = 60

// ── Plan files (creator editor; same shape as the import file) ──────────────

export interface CurriculumItemIn {
  name: string
  credits: number
  kind: CurriculumItem["kind"]
  category?: string | null
  catalog_code?: string | null
  prerequisites: string[]
  corequisites: string[]
  requirement?: string | null
}

export interface CurriculumSemesterIn {
  number: number
  credit_limit: number | null
  items: CurriculumItemIn[]
}

export interface CurriculumIn {
  program_code: string
  program_name: string
  version: string
  effective_from: string | null
  total_credits: number | null
  notes: string | null
  semesters: CurriculumSemesterIn[]
}

export interface CurriculumImportReport {
  curriculum: CurriculumSummary
  items: number
  matched: number
  unmatched: { semester: number; name: string; catalog_code: string | null }[]
  ambiguous: { semester: number; name: string; catalog_code: string | null }[]
  declared_total: number | null
  computed_total: number
}

/** A stored plan as an editable file (prerequisite ids back to names). */
export function toCurriculumIn(plan: Curriculum): CurriculumIn {
  return {
    program_code: plan.program_code,
    program_name: plan.program_name,
    version: plan.version,
    effective_from: plan.effective_from,
    total_credits: plan.total_credits,
    notes: plan.notes,
    semesters: plan.semesters.map((s) => ({
      number: s.number,
      credit_limit: s.credit_limit,
      items: s.items.map((i) => ({
        name: i.name,
        credits: i.credits,
        kind: i.kind,
        category: i.category,
        catalog_code: i.catalog_code,
        prerequisites: i.prerequisites.map((p) => p.name),
        corequisites: i.corequisites.map((p) => p.name),
        requirement: i.requirement,
      })),
    })),
  }
}

const planPath = (programCode: string, version: string) =>
  `/curricula/${encodeURIComponent(programCode)}/${encodeURIComponent(version)}`

export async function saveCurriculum(body: CurriculumIn): Promise<CurriculumImportReport> {
  const response = await fetch(getApiUrl(planPath(body.program_code, body.version)), {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't save the study plan."))
  return response.json()
}

export async function deleteCurriculum(programCode: string, version: string): Promise<void> {
  const response = await fetch(getApiUrl(planPath(programCode, version)), { method: "DELETE", headers: authHeaders() })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't delete the study plan."))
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

export async function saveMyCurriculum(
  programCode: string,
  version: string,
  passedKeys: string[],
  extraSubjects: ExtraSubject[] = [],
): Promise<MyCurriculum> {
  const response = await fetch(getApiUrl("/me/curriculum"), {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      program_code: programCode,
      version,
      passed_keys: passedKeys,
      extra_subjects: extraSubjects.map((e) => ({ catalog_code: e.catalog_code, slot_key: e.slot_key })),
    }),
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
 * Catalog codes passed in the study plan saved to the signed-in user's profile,
 * plus the extra passed subjects recorded there; empty when there is none or it
 * cannot be loaded (informative only).
 */
export function usePlanPassedCodes(): string[] {
  const [codes, setCodes] = useState<string[]>([])
  useEffect(() => {
    const controller = new AbortController()
    fetchMyCurriculum(controller.signal)
      .then(async (mine) => {
        if (!mine) return
        const extra = (mine.extra_subjects ?? []).map((e) => e.catalog_code)
        if (!mine.available || mine.passed_keys.length === 0) {
          setCodes(extra)
          return
        }
        const plan = await fetchCurriculum(mine.program_code, mine.version, controller.signal)
        setCodes([...new Set([...passedCatalogCodes(plan, mine.passed_keys), ...extra])])
      })
      .catch(() => {
        // the explorer works without it
      })
    return () => controller.abort()
  }, [])
  return codes
}
