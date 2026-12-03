"use client"

import { useEffect, useState, type CSSProperties } from "react"
import { cn } from "@/lib/utils"

/**
 * Animated hero calendar for the landing page.
 *
 * Mirrors the backend's ScheduleGenerator model: a 12×6 matrix
 * (rows = hours 7–18, cols = Mon–Sat). Class blocks fly into the week one
 * course at a time; one deliberately lands on a clash, gets rejected, and
 * glides to a valid section. Purely decorative — no API calls.
 */

type Slot = [day: number, hour: number, length: number]
type Course = { code: string; name: string; color: string; sections: Slot[][] }

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const HOURS = Array.from({ length: 12 }, (_, i) => 7 + i)

export const DEMO_COURSES: Course[] = [
  { code: "MATH201", name: "Calculus II", color: "var(--chart-1)", sections: [[[0, 7, 2], [2, 7, 2]], [[1, 9, 2], [3, 9, 2]], [[0, 14, 2], [4, 14, 2]]] },
  { code: "PHYS101", name: "Physics I", color: "var(--chart-2)", sections: [[[1, 7, 2], [3, 7, 2]], [[0, 10, 2], [2, 10, 2]], [[1, 14, 2], [3, 14, 2]]] },
  { code: "CS110", name: "Programming", color: "var(--chart-3)", sections: [[[0, 9, 2], [4, 9, 1]], [[2, 12, 3]], [[1, 11, 2], [4, 11, 2]]] },
  { code: "ECON120", name: "Microeconomics", color: "var(--chart-4)", sections: [[[2, 9, 2], [4, 7, 2]], [[3, 11, 2], [5, 8, 2]], [[0, 16, 2], [2, 16, 2]]] },
  { code: "ART150", name: "Art History", color: "var(--chart-5)", sections: [[[3, 14, 3]], [[5, 10, 3]], [[4, 16, 2]]] },
]

type Matrix = number[][]
const emptyMatrix = (): Matrix => Array.from({ length: 12 }, () => Array(6).fill(0))
function matrixOf(slots: Slot[]): Matrix {
  const m = emptyMatrix()
  for (const [d, h, l] of slots) for (let i = 0; i < l; i++) m[h - 7 + i][d] = 1
  return m
}
const clash = (a: Matrix, b: Matrix) => a.some((row, r) => row.some((v, c) => v && b[r][c]))
const merge = (a: Matrix, b: Matrix) => a.map((row, r) => row.map((v, c) => v || b[r][c]))

/** Every conflict-free combination (section index per course). */
function allCombinations(): number[][] {
  const out: number[][] = []
  const rec = (i: number, acc: Matrix, pick: number[]) => {
    if (i === DEMO_COURSES.length) return void out.push([...pick])
    DEMO_COURSES[i].sections.forEach((s, si) => {
      const m = matrixOf(s)
      if (!clash(acc, m)) rec(i + 1, merge(acc, m), [...pick, si])
    })
  }
  rec(0, emptyMatrix(), [])
  return out
}

export const DEMO_COMBINATIONS = allCombinations()

type BlockState = "enter" | "placed" | "conflict" | "leave"
type Block = { id: string; ci: number; sec: number; slot: Slot; state: BlockState; from: string; delay: number }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A complete schedule, used for SSR, the first frame, and reduced motion. */
function staticSchedule(): Block[] {
  return DEMO_COMBINATIONS[0].flatMap((sec, ci) =>
    DEMO_COURSES[ci].sections[sec].map((slot, k) => ({
      id: `s${ci}-${k}`, ci, sec, slot, state: "placed" as const, from: "none", delay: 0,
    })),
  )
}

function randomOffset() {
  const a = Math.random() * Math.PI * 2
  const rot = (Math.random() - 0.5) * 50
  return `translate(${Math.cos(a) * 420}px, ${Math.sin(a) * 320 - 80}px) rotate(${rot}deg) scale(1.15)`
}

function blockStyle(b: Block): CSSProperties {
  const [d, h, l] = b.slot
  const color = DEMO_COURSES[b.ci].color
  return {
    left: `calc(${(d * 100) / 6}% + 3px)`,
    width: `calc(${100 / 6}% - 6px)`,
    top: `calc(${((h - 7) * 100) / 12}% + 2px)`,
    height: `calc(${(l * 100) / 12}% - 4px)`,
    background: `color-mix(in oklab, ${color} 22%, var(--card))`,
    borderLeft: `3px solid ${color}`,
    transform: b.state === "enter" ? b.from : "none",
    opacity: b.state === "enter" || b.state === "leave" ? 0 : 1,
    transitionDelay: `${b.delay}ms`,
  }
}

export function ScheduleDrop({ className }: { className?: string }) {
  const [blocks, setBlocks] = useState<Block[]>(staticSchedule)
  const [status, setStatus] = useState({ text: "schedule ready · 0 conflicts", done: true })

  useEffect(() => {
    let alive = true
    const all = DEMO_COMBINATIONS

    // Reduced motion: keep the static, complete schedule from the initial state.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let uid = 0
    async function cycle() {
      await sleep(1500) // show the finished schedule briefly, then rebuild it
      while (alive) {
        setBlocks([])
        setStatus({ text: "placing classes…", done: false })
        const pick = all[Math.floor(Math.random() * all.length)]
        let occupied = emptyMatrix()

        for (let ci = 0; ci < DEMO_COURSES.length && alive; ci++) {
          const course = DEMO_COURSES[ci]
          const target = pick[ci]
          // On the 4th course, try a clashing section first to show the rejection.
          const bad =
            ci === 3 ? course.sections.findIndex((s, si) => si !== target && clash(occupied, matrixOf(s))) : -1
          const first = bad >= 0 ? bad : target

          const ids = course.sections[first].map(() => `b${uid++}`)
          setBlocks((prev) => [
            ...prev,
            ...course.sections[first].map((slot, k) => ({
              id: ids[k], ci, sec: first, slot, state: "enter" as const, from: randomOffset(), delay: k * 120,
            })),
          ])
          await sleep(40)
          setBlocks((prev) => prev.map((b) => (ids.includes(b.id) ? { ...b, state: "placed" } : b)))
          await sleep(900)
          if (!alive) return

          if (first !== target) {
            setBlocks((prev) => prev.map((b) => (ids.includes(b.id) ? { ...b, state: "conflict" } : b)))
            setStatus({ text: `${course.code} S${first + 1} clashes → trying S${target + 1}`, done: false })
            await sleep(1100)
            const good = course.sections[target]
            const extraIds = good.slice(ids.length).map(() => `b${uid++}`)
            setBlocks((prev) => [
              ...prev.map((b) => {
                const k = ids.indexOf(b.id)
                if (k < 0) return b
                return good[k]
                  ? { ...b, slot: good[k], sec: target, state: "placed" as const, delay: 0 }
                  : { ...b, state: "leave" as const, delay: 0 }
              }),
              ...good.slice(ids.length).map((slot, k) => ({
                id: extraIds[k], ci, sec: target, slot, state: "enter" as const, from: "scale(0.85)", delay: 0,
              })),
            ])
            await sleep(40)
            setBlocks((prev) => prev.map((b) => (extraIds.includes(b.id) ? { ...b, state: "placed" } : b)))
            await sleep(900)
            setBlocks((prev) => prev.filter((b) => b.state !== "leave"))
            setStatus({ text: "placing classes…", done: false })
          }
          occupied = merge(occupied, matrixOf(course.sections[target]))
        }
        if (!alive) return
        setStatus({ text: "schedule ready · 0 conflicts", done: true })
        await sleep(3200)
      }
    }
    cycle()
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className={cn("relative", className)}>
      <div
        aria-hidden="true"
        className="absolute -inset-[10%] -z-10 blur-3xl"
        style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--primary) 22%, transparent), transparent)" }}
      />

      <div
        role="img"
        aria-label="Animated weekly calendar: class sections drop into place, a clashing section is rejected, and a conflict-free schedule is completed."
        className="aspect-[1/1.02] rounded-2xl border border-border bg-card p-3.5 shadow-2xl"
      >
        <div className="grid grid-cols-[38px_repeat(6,1fr)] pb-2 font-mono text-[0.6875rem] text-muted-foreground">
          <span />
          {DAYS.map((d) => (
            <span key={d} className="text-center">{d}</span>
          ))}
        </div>

        <div className="grid h-[calc(100%-26px)] grid-cols-[38px_1fr]">
          <div className="grid grid-rows-[repeat(12,1fr)] font-mono text-[0.625rem] text-muted-foreground/80">
            {HOURS.map((h) => (
              <span key={h} className="-translate-y-1.5">{h}</span>
            ))}
          </div>

          <div className="relative grid grid-cols-6 grid-rows-[repeat(12,1fr)] border-l border-t border-border/60">
            {Array.from({ length: 72 }, (_, i) => (
              <div key={i} className="border-b border-r border-border/60" />
            ))}

            {blocks.map((b) => {
              const course = DEMO_COURSES[b.ci]
              return (
                <div
                  key={b.id}
                  style={blockStyle(b)}
                  className={cn(
                    "landing-block @container absolute overflow-hidden rounded-md px-1 py-1 text-[0.6875rem] font-semibold leading-tight text-foreground shadow-md sm:px-1.5",
                    b.state === "conflict" && "landing-block-conflict",
                  )}
                >
                  {/* Narrow blocks (phones): the code split over two lines, e.g. PHYS / 101 */}
                  <span className="flex flex-col font-mono text-[0.625rem] leading-tight @min-[4.5rem]:hidden">
                    <span>{course.code.replace(/\d+$/, "")}</span>
                    <span className="font-medium text-muted-foreground">{course.code.match(/\d+$/)?.[0]}</span>
                  </span>
                  <span className="hidden truncate @min-[4.5rem]:block">{course.name}</span>
                  <small className="hidden truncate font-mono text-[0.5938rem] font-medium text-muted-foreground @min-[4.5rem]:block">
                    {course.code} · S{b.sec + 1}
                  </small>
                  {b.state === "conflict" && (
                    <span className="absolute bottom-1 right-1 rounded-sm bg-destructive px-1 font-mono text-[0.5625rem] text-destructive-foreground">
                      ✕<span className="hidden @min-[4.5rem]:inline"> conflict</span>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div
        aria-live="polite"
        className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-background px-3.5 py-1.5 font-mono text-xs text-foreground shadow-lg"
      >
        <span
          aria-hidden="true"
          className={cn("size-[7px] rounded-full", status.done ? "bg-chart-3" : "bg-chart-4")}
          style={{ boxShadow: `0 0 10px var(${status.done ? "--chart-3" : "--chart-4"})` }}
        />
        {status.text}
      </div>
    </div>
  )
}
