import { getApiUrl, apiErrorMessage } from "@/lib/api-client"

/** GET /subjects/{id} (openspec change add-course-metadata). `null` = unknown. */
export type ValueSource = "catalog" | "manual" | "suggested"

export interface SubjectDetail {
  id: number
  name: string
  catalog_code: string | null
  catalog_codes?: string[]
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

// --- Topic search (openspec change add-topic-search) -----------------------

export type MatchField = "name" | "keyword" | "area" | "attribute" | "description"

export const MATCH_LABEL: Record<MatchField, string> = {
  name: "Name",
  keyword: "Keyword",
  area: "Area",
  attribute: "Attribute",
  description: "Description",
}

export interface SearchItem {
  subject_id: number
  name: string
  catalog_code: string | null
  area: { code: string; name: string | null } | null
  credits: number | null
  attributes: string[]
  description: string | null
  group_count: number
  score: number
  reasons: MatchField[]
}

export interface SearchResponse {
  term: string
  total: number
  page: number
  page_size: number
  items: SearchItem[]
  facets: { attributes: { name: string; count: number }[]; credits: number[] }
}

export interface AreaCount {
  code: string
  name: string | null
  count: number
}

export interface TopicFilter {
  q?: string
  area?: string
  attribute?: string
  credits?: number
}

/** Backend limits of GET /subjects/search. */
export const SEARCH_QUERY_MAX = 100

export async function searchSubjects(
  filter: TopicFilter & { term?: string | null; page?: number; page_size?: number },
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filter)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value))
  }
  const response = await fetch(getApiUrl(`/subjects/search?${params}`), { signal })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't search subjects."))
  return response.json()
}

export async function fetchAreas(term?: string | null, signal?: AbortSignal): Promise<AreaCount[]> {
  const response = await fetch(getApiUrl(`/areas${term ? `?term=${encodeURIComponent(term)}` : ""}`), { signal })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't load the areas."))
  return (await response.json()).areas
}

export interface SuggestionReport {
  subjects_updated: number
  keywords_added: number
  descriptions_set: number
  keywords_over_limit: number
  unknown_codes: string[]
}

/** Creator import of a reviewed suggestion file (JSON text). */
export async function importSuggestions(fileText: string): Promise<SuggestionReport> {
  let body: unknown
  try {
    body = JSON.parse(fileText)
  } catch {
    throw new Error("The file is not valid JSON.")
  }
  const response = await fetch(getApiUrl("/subjects/suggestions"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't import the suggestions."))
  return response.json()
}
