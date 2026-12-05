"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CalendarCheck, CalendarPlus, Search, Trash2, X } from "lucide-react"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { EmptyState } from "@/components/app/empty-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getErrorMessage } from "@/lib/api-client"
import { useActiveTerm } from "@/lib/terms"
import { MY_WEEK_MAX_GROUPS, useMyWeek } from "@/lib/my-week"
import { searchSubjects, type SearchItem } from "@/lib/subjects"
import {
  fetchCombinations,
  fetchPrograms,
  fetchRecommendations,
  INTERESTS_MAX,
  PASSED_MAX,
  useElectiveProfile,
  type CombinationResponse,
  type ProgramSummary,
  type Recommendation,
  type RecommendationResponse,
} from "@/lib/electives"
import { cn } from "@/lib/utils"
import { usePlanPassedCodes } from "@/lib/curricula"

const SELECT_CLS = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm"

function slot(s: { day: string | null; start_time: string | null; end_time: string | null }) {
  return s.day && s.start_time && s.end_time ? `${s.day.slice(0, 3)} ${s.start_time}–${s.end_time}` : "Time TBD"
}

export default function ElectivesPage() {
  const term = useActiveTerm()
  const myWeek = useMyWeek(term)
  const { profile, update, clear } = useElectiveProfile()

  const [programs, setPrograms] = useState<ProgramSummary[] | null>(null)
  const [results, setResults] = useState<RecommendationResponse | null>(null)
  const [page, setPage] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [combos, setCombos] = useState<CombinationResponse | null>(null)
  const [combosError, setCombosError] = useState<string | null>(null)
  const [combosLoading, setCombosLoading] = useState(false)
  const [interestsDraft, setInterestsDraft] = useState<string | null>(null)

  // Subjects passed in the study plan saved to the profile also count as passed
  const planPassed = usePlanPassedCodes()
  const extraPassed = planPassed.filter((code) => !profile.passed.some((p) => p.catalog_code === code))
  const requestProfile = extraPassed.length
    ? { ...profile, passed: [...profile.passed, ...extraPassed.map((code) => ({ catalog_code: code, name: code }))].slice(0, PASSED_MAX) }
    : profile

  const weekKey = JSON.stringify(myWeek.week)
  const profileKey = JSON.stringify(requestProfile)
  const program = programs?.find((p) => p.code === profile.program) ?? null

  useEffect(() => {
    const controller = new AbortController()
    fetchPrograms(controller.signal)
      .then(setPrograms)
      .catch(() => setPrograms([]))
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!myWeek.ready) return
    const controller = new AbortController()
    fetchRecommendations(requestProfile, myWeek.week, term, page, controller.signal)
      .then((r) => {
        setResults(r)
        setError(null)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(getErrorMessage(e, "Couldn't get recommendations."))
      })
    return () => controller.abort()
    // profileKey / weekKey stand for profile and myWeek.week
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey, weekKey, term, page, myWeek.ready])

  const set = (change: Parameters<typeof update>[0]) => {
    update(change)
    setPage(1)
    setCombos(null)
  }

  async function buildCombos() {
    if (!profile.missing_credits) return
    setCombosLoading(true)
    setCombosError(null)
    try {
      setCombos(await fetchCombinations(requestProfile, myWeek.week, term, Math.min(profile.missing_credits, 30)))
    } catch (e) {
      setCombosError(getErrorMessage(e, "Couldn't build combinations."))
    } finally {
      setCombosLoading(false)
    }
  }

  const inWeek = (r: Recommendation) => r.groups.length > 0 && r.groups.every((g) => myWeek.has(g.code))
  const room = MY_WEEK_MAX_GROUPS - myWeek.week.groups.length
  function addToWeek(subjects: Recommendation[]) {
    for (const r of subjects) {
      for (const g of r.groups) {
        myWeek.add({ code: g.code, subject: r.name, subject_id: r.subject_id, catalog_code: r.catalog_code, component: g.component, section: g.section })
      }
    }
  }

  return (
    <AppShell fit>
      <PageHeader
        eyebrow={term ? `Term ${term}` : "Electives"}
        title="Find"
        accent="electives"
        description="Electives that fit your week, ranked by what you like. What you enter here stays on this device."
      />

      <div className="grid gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Panel
          title="Your situation"
          description="Saved only in this browser."
          bodyClassName="lg:overflow-y-auto"
          footer={
            <Button variant="ghost" size="sm" onClick={clear} className="text-destructive hover:text-destructive">
              <Trash2 className="size-4" aria-hidden="true" /> Clear my data
            </Button>
          }
        >
          <div className="flex flex-col gap-4 p-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="el-program">Program</Label>
              <select
                id="el-program"
                className={SELECT_CLS}
                value={profile.program}
                disabled={programs !== null && programs.length === 0 && !profile.program}
                aria-describedby="el-program-hint"
                onChange={(e) => set((p) => ({ ...p, program: e.target.value, category: "" }))}
              >
                <option value="">{programs === null ? "Loading programs…" : programs.length === 0 ? "No program lists loaded yet" : "Any program (open search)"}</option>
                {(programs ?? []).map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              {program ? (
                <span id="el-program-hint" className="text-xs text-muted-foreground">
                  {program.version ? `${program.version} · ` : ""}list updated {new Date(program.imported_at).toLocaleDateString()}
                </span>
              ) : programs !== null && programs.length === 0 ? (
                <span id="el-program-hint" className="text-xs text-muted-foreground">
                  No program has an elective list yet, so the search covers every offered subject. A course administrator can load one.
                </span>
              ) : (
                <span id="el-program-hint" className="text-xs text-muted-foreground">
                  Choosing your program limits results to its elective list and unlocks its categories.
                </span>
              )}
            </div>
            {program && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="el-category">Category</Label>
                <select id="el-category" className={SELECT_CLS} value={profile.category} onChange={(e) => set((p) => ({ ...p, category: e.target.value }))}>
                  <option value="">All categories</option>
                  {program.categories.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                      {c.required_credits !== null ? ` (${c.required_credits} credits)` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="el-credits">Credits you still need</Label>
              <Input
                id="el-credits"
                type="number"
                min={0}
                max={300}
                inputMode="numeric"
                placeholder="e.g. 4"
                value={profile.missing_credits ?? ""}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value, 10)
                  set((p) => ({ ...p, missing_credits: Number.isInteger(n) && n >= 0 && n <= 300 ? n : null }))
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="el-interests">Interests</Label>
              <Input
                id="el-interests"
                maxLength={INTERESTS_MAX}
                placeholder="data, environment, music…"
                value={interestsDraft ?? profile.interests}
                onChange={(e) => setInterestsDraft(e.target.value)}
                onBlur={() => {
                  if (interestsDraft !== null) set((p) => ({ ...p, interests: interestsDraft }))
                  setInterestsDraft(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur()
                }}
              />
            </div>
            {extraPassed.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {extraPassed.length} passed {extraPassed.length === 1 ? "subject" : "subjects"} from{" "}
                <Link href="/profile" className="text-primary underline-offset-4 hover:underline">your study plan</Link> also excluded.
              </p>
            )}
            <PassedPicker
              passed={profile.passed}
              onAdd={(s) => set((p) => (p.passed.some((x) => x.catalog_code === s.catalog_code) || p.passed.length >= PASSED_MAX ? p : { ...p, passed: [...p.passed, s] }))}
              onRemove={(code) => set((p) => ({ ...p, passed: p.passed.filter((x) => x.catalog_code !== code) }))}
            />
          </div>
        </Panel>

        <div className="flex min-w-0 flex-col gap-5 lg:min-h-0">
          {results?.notice && <Notice tone="info">{results.notice}</Notice>}

          <Panel
            className="lg:min-h-[12rem] lg:flex-1"
            bodyClassName="lg:overflow-y-auto"
            title="Recommended"
            meta={results ? `${results.total} fit your week` : undefined}
            footer={
              results && results.total > results.page_size ? (
                <div className="flex items-center justify-between">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    Previous
                  </Button>
                  <span className="font-mono text-xs text-muted-foreground">
                    Page {page} of {Math.ceil(results.total / results.page_size)}
                  </span>
                  <Button variant="outline" size="sm" disabled={page * results.page_size >= results.total} onClick={() => setPage(page + 1)}>
                    Next
                  </Button>
                </div>
              ) : undefined
            }
          >
            {error ? (
              <div className="p-4">
                <Notice>{error}</Notice>
              </div>
            ) : !results ? (
              <PageLoader label="Finding electives…" />
            ) : results.items.length === 0 ? (
              <EmptyState
                title="No elective fits your week"
                description={`${results.excluded.conflicts} clash with your week${results.excluded.pending ? `, ${results.excluded.pending} have no time yet` : ""}${results.excluded.passed ? `, ${results.excluded.passed} you already passed` : ""}. Free up some hours in My week or try another category.`}
              />
            ) : (
              <ul className="divide-y divide-border">
                {results.items.map((r) => (
                  <RecommendationRow key={r.subject_id} r={r} added={inWeek(r)} disabled={r.groups.length > room} onAdd={() => addToWeek([r])} />
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            className="shrink-0 lg:max-h-[45%]"
            bodyClassName="lg:overflow-y-auto"
            title="Reach your missing credits"
            description="Sets of electives that fit together and with your week, at most 2 credits over."
            actions={
              <Button size="sm" onClick={buildCombos} disabled={!profile.missing_credits || combosLoading}>
                {combosLoading ? "Building…" : profile.missing_credits ? `Combine for ${Math.min(profile.missing_credits, 30)} credits` : "Enter the credits you need"}
              </Button>
            }
          >
            <div className="flex flex-col gap-3 p-4">
              {combosError && <Notice>{combosError}</Notice>}
              {!combos && !combosError && <p className="text-sm text-muted-foreground">Only subjects with known credits are combined.</p>}
              {combos && combos.proposals.length === 0 && (
                <p className="text-sm text-muted-foreground">No set of fitting electives reaches {combos.target_credits} credits.</p>
              )}
              {combos?.proposals.map((p, i) => {
                const groups = p.subjects.reduce((n, s) => n + s.groups.length, 0)
                const added = p.subjects.every(inWeek)
                return (
                  <div key={i} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {p.total_credits} credits · {p.subjects.length} {p.subjects.length === 1 ? "subject" : "subjects"}
                        <span className="ml-2 font-normal text-muted-foreground">
                          {p.new_days.length ? `adds ${p.new_days.join(", ")}` : "no extra days"}
                        </span>
                      </span>
                      <Button size="sm" variant="outline" disabled={added || groups > room} onClick={() => addToWeek(p.subjects)}>
                        {added ? <CalendarCheck className="size-4" aria-hidden="true" /> : <CalendarPlus className="size-4" aria-hidden="true" />}
                        {added ? "In my week" : "Add all to my week"}
                      </Button>
                    </div>
                    <ul className="mt-2 flex flex-col gap-1 text-sm">
                      {p.subjects.map((s) => (
                        <li key={s.subject_id} className="flex flex-wrap gap-x-2">
                          <Link href={`/subjects/${s.subject_id}`} className="text-primary underline-offset-4 hover:underline">
                            {s.name}
                          </Link>
                          <span className="text-muted-foreground">
                            {s.credits} cr · {s.groups.map((g) => `${g.code} ${g.schedules.map(slot).join(", ")}`).join(" · ")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
              {combos?.truncated && <p className="text-xs text-muted-foreground">Showing the best sets found within the search limits.</p>}
              {(combos || results) && (
                <p className="text-xs text-muted-foreground">
                  Added sections go to <Link href="/dashboard" className="underline underline-offset-4">My week</Link>, so the generator keeps them.
                </p>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  )
}

function RecommendationRow({ r, added, disabled, onAdd }: { r: Recommendation; added: boolean; disabled: boolean; onAdd: () => void }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-baseline gap-2">
          <Link href={`/subjects/${r.subject_id}`} className="font-semibold text-foreground underline-offset-4 hover:underline">
            {r.name}
          </Link>
          {r.catalog_code && <span className="font-mono text-xs text-muted-foreground">{r.catalog_code}</span>}
        </span>
        <ul className="flex flex-wrap gap-1.5">
          {r.reasons.map((reason) => (
            <li key={reason} className="rounded border border-border bg-muted px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
              {reason}
            </li>
          ))}
        </ul>
        <span className="text-xs text-muted-foreground">
          {r.groups.map((g) => `${g.component ?? "Section"} ${g.code}: ${g.schedules.map(slot).join(", ") || "Time TBD"}`).join(" · ")}
        </span>
        {r.prerequisites && <span className="text-xs text-muted-foreground">Prerequisite: {r.prerequisites}</span>}
      </div>
      <Button size="sm" variant={added ? "outline" : "default"} disabled={added || disabled} onClick={onAdd} className="shrink-0 self-start">
        {added ? <CalendarCheck className="size-4" aria-hidden="true" /> : <CalendarPlus className="size-4" aria-hidden="true" />}
        {added ? "In my week" : "Add to my week"}
      </Button>
    </li>
  )
}

/** Marks subjects already passed (by catalog code), searching the catalog. */
function PassedPicker({
  passed,
  onAdd,
  onRemove,
}: {
  passed: { catalog_code: string; name: string }[]
  onAdd: (s: { catalog_code: string; name: string }) => void
  onRemove: (code: string) => void
}) {
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<SearchItem[]>([])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return
    const controller = new AbortController()
    const id = setTimeout(() => {
      searchSubjects({ q, page_size: 6 }, controller.signal)
        .then((r) => setHits(r.items.filter((i) => i.catalog_code)))
        .catch(() => setHits([]))
    }, 250)
    return () => {
      clearTimeout(id)
      controller.abort()
    }
  }, [query])

  const shown = query.trim().length < 2 ? [] : hits

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="el-passed">Subjects you already passed</Label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id="el-passed" className="pl-8" placeholder="Search to add…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {shown.length > 0 && (
        <ul className="rounded-md border border-border">
          {shown.map((h) => (
            <li key={h.subject_id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-muted/50"
                onClick={() => {
                  onAdd({ catalog_code: h.catalog_code as string, name: h.name })
                  setQuery("")
                }}
              >
                <span className="truncate">{h.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{h.catalog_code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {passed.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {passed.map((p) => (
            <li key={p.catalog_code} className={cn("flex items-center gap-1 rounded-full border border-border bg-muted py-0.5 pl-2.5 pr-1 text-xs")}>
              {p.name}
              <button type="button" aria-label={`Remove ${p.name}`} onClick={() => onRemove(p.catalog_code)} className="rounded-full p-0.5 hover:bg-background">
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Only which subjects, never grades.</p>
    </div>
  )
}
