import { getApiUrl, apiErrorMessage } from "@/lib/api-client"
import type { MyWeek } from "@/lib/my-week"

/** Response types of POST /catalog/fit (openspec change add-fit-filter). */
export type Verdict = "fits" | "conflicts" | "pending"

export interface Clash {
  reason: "selected" | "blocked"
  day: string
  start_time: string
  end_time: string
  code: number | null
  subject: string | null
  component: string | null
  with_day: string
  with_start_time: string
  with_end_time: string
}

export interface FitBlock {
  day: string | null
  start_time: string | null
  end_time: string | null
  start_date: string | null
  end_date: string | null
  location: string | null
}

export interface GroupFit {
  course_id: number
  code: number
  section: string | null
  component: string | null
  teacher_name: string | null
  selected: boolean
  verdict: Verdict
  clashes: Clash[]
  schedules: FitBlock[]
}

export interface SubjectFit {
  subject_id: number
  subject: string
  catalog_code: string | null
  selected: boolean
  verdict: Verdict
  groups: GroupFit[]
  /** Where the topic search matched (only with `search`). */
  reasons?: string[] | null
}

export interface SelectedGroupFit {
  code: number
  found: boolean
  subject: string | null
  subject_id: number | null
  catalog_code: string | null
  component: string | null
  section: string | null
  verdict: Verdict | null
  clashes: Clash[]
}

export interface FitResponse {
  term: string
  total: number
  page: number
  page_size: number
  selection: SelectedGroupFit[]
  subjects: SubjectFit[]
}

export interface FitQuery {
  term?: string | null
  subject_ids?: number[]
  q?: string
  /** Ranked topic search (add-topic-search); replaces `q`. */
  search?: { q?: string; area?: string; attribute?: string; credits?: number }
  only_fitting?: boolean
  include_pending?: boolean
  page?: number
  page_size?: number
}

/** Asks the backend which subjects/groups fit around `week`. Throws an Error with a readable message. */
export async function fetchFit(week: MyWeek, query: FitQuery, signal?: AbortSignal): Promise<FitResponse> {
  const response = await fetch(getApiUrl("/catalog/fit"), {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("authToken")}`,
    },
    body: JSON.stringify({
      ...query,
      term: query.term ?? undefined,
      selected_codes: week.groups.map((g) => g.code),
      freetime: week.freetime,
    }),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, "Couldn't check what fits your week."))
  return response.json()
}

const short = (day: string) => day.slice(0, 3)

/** "Clashes with Physics 2001 (Mon 08:00–10:00)" / "Overlaps your free time (Mon 10:00–11:00)". */
export function clashText(c: Clash): string {
  const when = `${short(c.day)} ${c.start_time}–${c.end_time}`
  if (c.reason === "blocked") return `Overlaps your free time (${when})`
  const what = [c.subject, c.component, c.code].filter(Boolean).join(" ")
  return `Clashes with ${what} (${when})`
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  fits: "Fits",
  conflicts: "Clashes",
  pending: "Time TBD",
}
