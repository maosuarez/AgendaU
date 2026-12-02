import type { CSSProperties } from "react"

/**
 * Shared schedule helpers for the internal views (generator, results, saved/shared, courses).
 * Mirrors the backend model: a 12×6 matrix, rows = hours 7–18, cols = Mon–Sat.
 */

export const FIRST_HOUR = 7
export const HOURS = Array.from({ length: 12 }, (_, i) => FIRST_HOUR + i)

/** Lowercase keys sent to /generate-schedules (freetime) and used by the backend. */
export const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** Day name (any case, as the backend returns it) → column index, or -1. */
export function dayIndex(day: string): number {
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

const MINOR_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "of", "and", "the", "to"])

/**
 * Short label for narrow week columns: initials of the significant words plus a
 * trailing number/roman numeral ("Álgebra Lineal II" → "ÁL II", "Gestión de Proyectos" → "GP").
 */
export function abbreviate(subject: string): string {
  const words = subject.trim().split(/\s+/).filter(Boolean)
  let suffix = ""
  const last = words[words.length - 1] ?? ""
  if (words.length > 1 && /^([IVXLC]+|\d+)$/i.test(last)) {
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
