import type { CSSProperties } from "react"

/**
 * Shared schedule helpers for the internal views (generator, results, saved/shared, courses).
 * Results carry exact meetings (`blocks`) plus a weekly grid whose hours and days
 * come from the response; the default window is 07:00–19:00, Monday–Saturday.
 */

/** Default window shown when nothing needs more (and used by the free-time grid). */
export const FIRST_HOUR = 7
export const HOURS = Array.from({ length: 12 }, (_, i) => FIRST_HOUR + i)
/** Every hour of the day (free time can block any of them). */
export const ALL_HOURS = Array.from({ length: 24 }, (_, i) => i)

/** Lowercase keys sent to /generate-schedules (freetime) and used by the backend. */
export const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

/** Day name (any case, as the backend returns it) → column index, or -1. */
export function dayIndex(day?: string | null): number {
  if (!day) return -1
  return DAY_NAMES.findIndex((d) => d.toLowerCase() === day.toLowerCase())
}

/** Five chart slots, then cycle. Colors are theme tokens, so every theme keeps working. */
export function courseColor(index: number): string {
  return `var(--chart-${(((index % 5) + 5) % 5) + 1})`
}

/** Block tint used by the landing hero and the auth week preview. */
export function tint(color: string, pct = 22): string {
  return `color-mix(in oklab, ${color} ${pct}%, var(--card))`
}

/** Tinted surface + colored left border: the AgendaU class block. */
export function blockStyle(color: string, pct = 22): CSSProperties {
  return { background: tint(color, pct), borderLeft: `3px solid ${color}` }
}

/** "07:00:00" → "07:00"; leaves "07:00" intact. */
export const fmtTime = (t?: string | null) => (t ? t.slice(0, 5) : "")

/** Hour of an "HH:MM" string as a number ("07:30" → 7). */
export const hourOf = (t: string) => Number.parseInt(t.split(":")[0] ?? "", 10)

/** "HH:MM[:SS]" → minutes since midnight, or NaN. */
export function minutesOf(t?: string | null): number {
  if (!t) return Number.NaN
  const [h, m] = t.split(":")
  return Number.parseInt(h ?? "", 10) * 60 + Number.parseInt(m ?? "0", 10)
}

/** Minutes → "HH:MM". */
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "2027-01-25" → "25 Jan" (no time zone shifts: the date is parsed by hand). */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-")
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m}`
}

/** "25 Jan – 20 Mar", or "" when the meeting spans the whole term. */
export function dateRange(start?: string | null, end?: string | null): string {
  if (!start || !end) return ""
  return `${shortDate(start)} – ${shortDate(end)}`
}

const MINOR_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "of", "and", "the", "to"])

/**
 * Short label for narrow week columns: initials of the significant words plus a
 * trailing number/roman numeral ("Álgebra Lineal II" → "ÁL II", "Gestión de Proyectos" → "GP").
 */
export function abbreviate(subject: string): string {
  const words = subject.trim().split(/\s+/).filter(Boolean)
  let suffix = ""
  const last = words[words.length - 1] ?? ""
  // Trailing roman numeral, number or single capital letter ("Seminario A" → "S A")
  if (words.length > 1 && (/^([IVXLC]+|\d+)$/i.test(last) || /^[A-Z]$/.test(last))) {
    suffix = ` ${last.toUpperCase()}`
    words.pop()
  }
  const significant = words.filter((w) => !MINOR_WORDS.has(w.toLowerCase()))
  const initials = (significant.length ? significant : words).map((w) => w[0]?.toUpperCase() ?? "").join("").slice(0, 3)
  return initials + suffix
}

export interface CourseLike {
  subject: string
  code: number
  credits?: number | null
}

export interface CreditsSummary {
  total: number
  partial: boolean
  missingCount: number
  label: string
}

function normalizeSubjectName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
}

/**
 * Sum known subject credits once per subject (multi-component subjects such as
 * LEC + LAB share one subject credit count). Returns null when no credits are known.
 */
export function summarizeCredits(
  items: ReadonlyArray<{ subject: string; credits?: number | null }>,
  fallbackTotal?: number | null,
): CreditsSummary | null {
  const bySubject = new Map<string, number | null>()
  for (const item of items) {
    const key = normalizeSubjectName(item.subject || "")
    if (!key) continue
    const credits = typeof item.credits === "number" ? item.credits : null
    if (!bySubject.has(key) || (bySubject.get(key) === null && credits !== null)) {
      bySubject.set(key, credits)
    }
  }

  let total = 0
  let knownCount = 0
  let missingCount = 0
  for (const credits of bySubject.values()) {
    if (credits !== null) {
      total += credits
      knownCount += 1
    } else {
      missingCount += 1
    }
  }

  if (knownCount === 0) {
    if (typeof fallbackTotal === "number") {
      return { total: fallbackTotal, partial: false, missingCount: 0, label: `${fallbackTotal} cr` }
    }
    return null
  }

  const partial = missingCount > 0
  return {
    total,
    partial,
    missingCount,
    label: partial ? `${total}+ cr` : `${total} cr`,
  }
}

export function scheduleCreditsSummary(schedule: {
  courses?: ReadonlyArray<{ subject: string; credits?: number | null }>
  total_credits?: number | null
}): CreditsSummary | null {
  const courses = Array.isArray(schedule?.courses) ? schedule.courses : []
  return summarizeCredits(courses, schedule?.total_credits)
}

/** The course a matrix cell belongs to (cells hold the subject name or the code). */
export function matchCourse<T extends CourseLike>(cell: string, courses: T[]): T | null {
  if (!cell) return null
  return courses.find((c) => cell.includes(c.subject) || cell.includes(String(c.code))) ?? null
}

/**
 * Stable subject → color index across many generated options: the order in which
 * subjects first appear. Keeps "Calculus" the same color while paging.
 */
export function subjectColorIndex(options: { courses: CourseLike[] }[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const option of options) {
    for (const course of option.courses ?? []) {
      if (!map.has(course.subject)) map.set(course.subject, map.size)
    }
  }
  return map
}

export interface Run {
  col: number
  /** Row index of the first hour (0 = 7:00). */
  start: number
  length: number
  cell: string
}

/** Merge consecutive identical non-empty cells of each column into one run. */
export function columnRuns(matrix: string[][]): Run[] {
  const runs: Run[] = []
  const cols = matrix[0]?.length ?? 0
  for (let col = 0; col < cols; col++) {
    let row = 0
    while (row < matrix.length) {
      const cell = matrix[row]?.[col] ?? ""
      if (!cell) {
        row++
        continue
      }
      let end = row + 1
      while (end < matrix.length && matrix[end]?.[col] === cell) end++
      runs.push({ col, start: row, length: end - row, cell })
      row = end
    }
  }
  return runs
}

// ── Week layout: exact blocks, or the stored grid for older schedules ──────────

export interface ScheduleSlot {
  day?: string | null
  start_time?: string | null
  end_time?: string | null
  start_date?: string | null
  end_date?: string | null
  location?: string | null
}

export interface ScheduleBlockLike extends ScheduleSlot {
  course_code: number
  subject: string
  component?: string | null
}

export interface WeekSource {
  courses: CourseLike[]
  blocks?: ScheduleBlockLike[]
  schedule_matrix: string[][]
  hour_labels: string[]
  day_labels: string[]
}

export interface WeekItem {
  /** Column index into `days`. */
  col: number
  start: number
  end: number
  subject: string
  code: number | null
  component?: string | null
  location?: string | null
  /** Date ranges of the meetings merged into this item ("" = whole term). */
  dates: string[]
  /** Side-by-side position when items overlap in a column (different weeks). */
  lane: number
  lanes: number
}

export interface WeekLayout {
  days: string[]
  /** First and last (exclusive) hour of the grid. */
  firstHour: number
  endHour: number
  items: WeekItem[]
  /** True when drawn from the stored grid (schedules saved before exact blocks). */
  fromGrid: boolean
}

function assignLanes(items: WeekItem[]): WeekItem[] {
  const byCol = new Map<number, WeekItem[]>()
  for (const it of items) byCol.set(it.col, [...(byCol.get(it.col) ?? []), it])
  for (const colItems of byCol.values()) {
    colItems.sort((a, b) => a.start - b.start || b.end - a.end)
    let cluster: WeekItem[] = []
    let clusterEnd = -1
    const flush = () => {
      const laneEnds: number[] = []
      for (const it of cluster) {
        let lane = laneEnds.findIndex((e) => e <= it.start)
        if (lane === -1) lane = laneEnds.length
        laneEnds[lane] = it.end
        it.lane = lane
      }
      for (const it of cluster) it.lanes = laneEnds.length
    }
    for (const it of colItems) {
      if (it.start >= clusterEnd && cluster.length) {
        flush()
        cluster = []
      }
      cluster.push(it)
      clusterEnd = Math.max(clusterEnd, it.end)
    }
    if (cluster.length) flush()
  }
  return items
}

/**
 * Where every class goes in the week. Uses `blocks` (exact times and dates) when
 * the response has them; older saved schedules only have the hourly grid.
 */
export function weekLayout(source: WeekSource): WeekLayout {
  const labelHours = (source.hour_labels ?? []).map(hourOf).filter((h) => !Number.isNaN(h))
  const blocks = Array.isArray(source.blocks) ? source.blocks : []

  if (blocks.length > 0) {
    const days = [...(source.day_labels ?? DAY_NAMES.slice(0, 6))]
    const merged = new Map<string, WeekItem>()
    for (const b of blocks) {
      const start = minutesOf(b.start_time)
      const end = minutesOf(b.end_time)
      let col = days.findIndex((d) => d.toLowerCase() === (b.day ?? "").toLowerCase())
      if (col === -1) {
        const idx = dayIndex(b.day)
        if (idx === -1 || Number.isNaN(start) || Number.isNaN(end)) continue
        while (days.length <= idx) days.push(DAY_NAMES[days.length])
        col = idx
      }
      const key = `${col}|${start}|${end}|${b.course_code}|${b.component ?? ""}`
      const dates = dateRange(b.start_date, b.end_date)
      const prev = merged.get(key)
      if (prev) {
        prev.dates.push(dates)
        if (!prev.location && b.location) prev.location = b.location
      } else {
        merged.set(key, {
          col, start, end, subject: b.subject, code: b.course_code, component: b.component,
          location: b.location, dates: [dates], lane: 0, lanes: 1,
        })
      }
    }
    const items = assignLanes([...merged.values()])
    const firstHour = Math.min(labelHours[0] ?? FIRST_HOUR, ...items.map((i) => Math.floor(i.start / 60)))
    const endHour = Math.max((labelHours[labelHours.length - 1] ?? FIRST_HOUR + 11) + 1, ...items.map((i) => Math.ceil(i.end / 60)))
    return { days, firstHour, endHour, items, fromGrid: false }
  }

  // Older schedules: one item per run of identical hourly cells.
  const matrix = Array.isArray(source.schedule_matrix) ? source.schedule_matrix : []
  const firstHour = labelHours[0] ?? FIRST_HOUR
  const items: WeekItem[] = columnRuns(matrix).map((run) => {
    const course = matchCourse(run.cell, source.courses ?? [])
    const hour = hourOf(source.hour_labels?.[run.start] ?? "")
    const startHour = Number.isNaN(hour) ? firstHour + run.start : hour
    return {
      col: run.col, start: startHour * 60, end: (startHour + run.length) * 60,
      subject: course?.subject ?? run.cell, code: course?.code ?? null,
      dates: [""], lane: 0, lanes: 1,
    }
  })
  return {
    days: [...(source.day_labels ?? DAY_NAMES.slice(0, 6))],
    firstHour,
    endHour: firstHour + Math.max(matrix.length, labelHours.length),
    items,
    fromGrid: true,
  }
}
