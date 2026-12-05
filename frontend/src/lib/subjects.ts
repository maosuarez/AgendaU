import { getApiUrl, apiErrorMessage } from "@/lib/api-client"

/** GET /subjects/{id} (openspec change add-course-metadata). `null` = unknown. */
export type ValueSource = "catalog" | "manual" | "suggested"

export interface SubjectDetail {
  id: number
  name: string
  catalog_code: string | null
  career: string | null
  area: { code: string; name: string | null } | null
  credits: number | null
  description: string | null
  description_source: ValueSource | null
  attributes: string[]
  keywords: { keyword: string; source: ValueSource }[]
  prerequisites: { text: string | null; links: { subject_id: number; name: string; catalog_code: string | null }[] } | null
}

/** Creator edit limits (same as the backend). */
export const DESCRIPTION_MAX = 4000
export const KEYWORDS_MAX = 30
export const KEYWORD_MAX = 50

export const SOURCE_LABEL: Record<ValueSource, string> = {
  catalog: "From the catalog",
  manual: "Edited by a course admin",
  suggested: "Suggested, not yet reviewed",
}

export async function fetchSubject(id: number, signal?: AbortSignal): Promise<SubjectDetail> {
  const response = await fetch(getApiUrl(`/subjects/${id}`), { signal })
  if (!response.ok) {
    throw new Error(await apiErrorMessage(response, "Couldn't load this subject.", { 404: "This subject doesn't exist." }))
  }
  return response.json()
}

export async function saveCuration(
  id: number,
  body: { description?: string | null; keywords?: string[] },
): Promise<SubjectDetail> {
  const response = await fetch(getApiUrl(`/subjects/${id}/curation`), {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't save your changes."))
  return response.json()
}
