"use client"

import { Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react"
import Link from "next/link"
import { SubjectDialog } from "@/components/subject-detail"
import { CatalogSubjectSearch } from "@/components/catalog-subject-search"
import { AppDialog } from "@/components/app/app-dialog"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BookOpen,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  FolderOpen,
  Layers,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { EmptyState } from "@/components/app/empty-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useAuth } from "@/app/auth-context"
import { getErrorMessage } from "@/lib/api-client"
import { useActiveTerm } from "@/lib/terms"
import { MAX_WEEK_COURSES, useMyWeek, weekIsSet } from "@/lib/my-week"
import { fetchFit, VERDICT_LABEL, type Verdict } from "@/lib/fit"
import {
  fetchAreas,
  importSuggestions,
  MATCH_LABEL,
  SEARCH_QUERY_MAX,
  searchSubjects,
  type AreaCount,
  type MatchField,
  type SearchResponse,
  type SuggestionReport,
} from "@/lib/subjects"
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
import { usePlanPassedCodes } from "@/lib/curricula"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 20
const SELECT_CLS = "h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm"

type ExploreMode = "browse" | "electives"
type ElectiveTab = "recommended" | "combinations"

interface Row {
  subject_id: number
  name: string
  catalog_code: string | null
  area: string | null
  credits: number | null
  description: string | null
  reasons: MatchField[]
  verdict?: Verdict
}

interface Results {
  total: number
  rows: Row[]
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}

function slot(s: { day: string | null; start_time: string | null; end_time: string | null }) {
  return s.day && s.start_time && s.end_time ? `${s.day.slice(0, 3)} ${s.start_time}–${s.end_time}` : "Time TBD"
}

export default function ExplorePage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        <ExploreWorkspace />
      </Suspense>
    </AppShell>
  )
}

function ExploreWorkspace() {
  const router = useRouter()
  const params = useSearchParams()
  const { user } = useAuth()
  const term = useActiveTerm()
  const myWeek = useMyWeek(term)

  useEffect(() => {
    myWeek.ensureMigrated()
  }, [myWeek])

  const mode: ExploreMode = params.get("mode") === "electives" ? "electives" : "browse"

  const switchMode = (next: ExploreMode) => {
    const nextParams = new URLSearchParams(params.toString())
    if (next === "electives") nextParams.set("mode", "electives")
    else nextParams.delete("mode")
    const qs = nextParams.toString()
    router.replace(qs ? `/explore?${qs}` : "/explore", { scroll: false })
  }

  // ── Browse state ──────────────────────────────────────────────────────────
  const [query, setQuery] = useState(params.get("q") ?? "")
  const [area, setArea] = useState(params.get("area") ?? "")
  const [attribute, setAttribute] = useState("")
  const [credits, setCredits] = useState("")
  const [onlyFits, setOnlyFits] = useState(false)
  const [page, setPage] = useState(1)
  const [areaModalOpen, setAreaModalOpen] = useState(false)
  // Phones: filters beyond the search box collapse so results start on the first screen
  const [filtersOpen, setFiltersOpen] = useState(false)
  // Subject details open in a dialog: the list, its filters and scroll position stay put
  const [openSubject, setOpenSubject] = useState<{ id: number; name: string } | null>(null)

  const [areas, setAreas] = useState<AreaCount[]>([])
  const [facets, setFacets] = useState<SearchResponse["facets"]>({ attributes: [], credits: [] })
  const [results, setResults] = useState<Results | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // ── Electives state ───────────────────────────────────────────────────────
  const { profile, update: updateElectiveProfile, clear: clearElectiveProfile } = useElectiveProfile()
  const [programs, setPrograms] = useState<ProgramSummary[] | null>(null)
  const [electiveResults, setElectiveResults] = useState<RecommendationResponse | null>(null)
  const [electivePage, setElectivePage] = useState(1)
  const [electiveError, setElectiveError] = useState<string | null>(null)
  const [electiveLoading, setElectiveLoading] = useState(false)
  const [electiveTab, setElectiveTab] = useState<ElectiveTab>("recommended")
  const [combos, setCombos] = useState<CombinationResponse | null>(null)
  const [combosError, setCombosError] = useState<string | null>(null)
  const [combosLoading, setCombosLoading] = useState(false)
  const [interestsDraft, setInterestsDraft] = useState<string | null>(null)
  // Electives: off lists clashing/unscheduled electives too, after the fitting ones
  const [electiveOnlyFits, setElectiveOnlyFits] = useState(false)

  const planPassed = usePlanPassedCodes()
  const extraPassed = planPassed.filter((code) => !profile.passed.some((p) => p.catalog_code === code))
  const requestProfile = extraPassed.length
    ? {
        ...profile,
        passed: [...profile.passed, ...extraPassed.map((code) => ({ catalog_code: code, name: code }))].slice(
          0,
          PASSED_MAX,
        ),
      }
    : profile

  // Passed on the device, in the profile's study plan or as extra passed subjects: struck through in the list
  const passedCodes = useMemo(
    () => new Set([...profile.passed.map((p) => p.catalog_code), ...planPassed]),
    [profile.passed, planPassed],
  )

  const q = useDebounced(query.trim(), 300)
  const weekKey = JSON.stringify(myWeek.week)
  const profileKey = JSON.stringify(requestProfile)

  useEffect(() => {
    const controller = new AbortController()
    fetchAreas(undefined, controller.signal)
      .then(setAreas)
      .catch(() => {
        // Area counts help browsing; search works without them.
      })
    fetchPrograms(controller.signal)
      .then(setPrograms)
      .catch(() => setPrograms([]))
    return () => controller.abort()
  }, [])

  // Browse search request
  useEffect(() => {
    if (mode !== "browse") return
    if (onlyFits && !myWeek.ready) return
    const controller = new AbortController()
    const filter = {
      q: q || undefined,
      area: area || undefined,
      attribute: attribute || undefined,
      credits: credits ? Number(credits) : undefined,
    }
    const request: Promise<Results> = onlyFits
      ? fetchFit(myWeek.week, { search: filter, only_fitting: true, page, page_size: PAGE_SIZE }, controller.signal).then(
          (data) => ({
            total: data.total,
            rows: data.subjects.map((s) => ({
              subject_id: s.subject_id,
              name: s.subject,
              catalog_code: s.catalog_code,
              area: null,
              credits: null,
              description: null,
              reasons: (s.reasons ?? []) as MatchField[],
              verdict: s.verdict,
            })),
          }),
        )
      : searchSubjects({ ...filter, page, page_size: PAGE_SIZE }, controller.signal).then((data) => {
          setFacets(data.facets)
          return {
            total: data.total,
            rows: data.items.map((i) => ({
              subject_id: i.subject_id,
              name: i.name,
              catalog_code: i.catalog_code,
              area: i.area ? i.area.name ?? i.area.code : null,
              credits: i.credits,
              description: i.description,
              reasons: i.reasons,
            })),
          }
        })
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag for the request started here
    setLoading(true)
    request
      .then((r) => {
        setResults(r)
        setError(null)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(getErrorMessage(e, "Couldn't search subjects."))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, q, area, attribute, credits, onlyFits, page, weekKey, myWeek.ready])

  // Electives recommendations request
  useEffect(() => {
    if (mode !== "electives" || !myWeek.ready) return
    const controller = new AbortController()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag for the request started here
    setElectiveLoading(true)
    fetchRecommendations(requestProfile, myWeek.week, term, electivePage, controller.signal, electiveOnlyFits)
      .then((r) => {
        setElectiveResults(r)
        setElectiveError(null)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setElectiveError(getErrorMessage(e, "Couldn't get recommendations."))
      })
      .finally(() => {
        if (!controller.signal.aborted) setElectiveLoading(false)
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, profileKey, weekKey, term, electivePage, myWeek.ready, electiveOnlyFits])

  const resetPage =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setPage(1)
    }

  const setElective = (change: Parameters<typeof updateElectiveProfile>[0]) => {
    updateElectiveProfile(change)
    setElectivePage(1)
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

  const activeCoursesCount = myWeek.week.courses.filter((c) => c.subject.trim().length > 0).length
  const weekFull = activeCoursesCount >= MAX_WEEK_COURSES
  const selectedAreaObj = useMemo(() => areas.find((a) => a.code === area) ?? null, [areas, area])
  const selectedProgram = programs?.find((p) => p.code === profile.program) ?? null

  const filtersActive = Boolean(query || area || attribute || credits || onlyFits)
  const activeExtraFilters = [area, attribute, credits, onlyFits].filter(Boolean).length
  const pages = results ? Math.max(1, Math.ceil(results.total / PAGE_SIZE)) : 1

  const addRecommendationToWeek = (subjects: Recommendation[]) => {
    for (const r of subjects) {
      myWeek.addSubject(r.name, {
        catalogCode: r.catalog_code,
        credits: r.credits,
        codes: r.groups.map((g) => g.code),
      })
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={term ? `Catalog · Term ${term}` : "Catalog"}
        title="Explore"
        accent={mode === "electives" ? "electives." : "subjects."}
        description={
          mode === "electives"
            ? "Prerequisite-free subjects outside your study plan, checked against your current week."
            : "Find subjects by theme, area, or attribute and add them directly to your generator week."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {user?.role === "creator" && mode === "browse" && <SuggestionImport />}
            <div role="tablist" aria-label="Discovery mode" className="inline-flex rounded-lg border border-border bg-muted p-1">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "browse"}
                onClick={() => switchMode("browse")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                  mode === "browse" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Compass className="size-3.5" aria-hidden="true" />
                All subjects
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "electives"}
                onClick={() => switchMode("electives")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                  mode === "electives" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                Electives
              </button>
            </div>
          </div>
        }
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
        {/* ── Single Filter / Context Panel ── */}
        <Panel
          title={mode === "browse" ? "Filters" : "Elective preferences"}
          description={
            mode === "browse"
              ? `${activeCoursesCount} ${activeCoursesCount === 1 ? "course" : "courses"} in your week`
              : "Stored only on this device."
          }
          className="lg:sticky lg:top-20"
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-controls="explore-more-filters"
              className="gap-1.5 lg:hidden"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              {filtersOpen ? "Less" : "More"}
              {mode === "browse" && activeExtraFilters > 0 && (
                <span className="rounded-full bg-primary px-1.5 font-mono text-[0.625rem] text-primary-foreground">{activeExtraFilters}</span>
              )}
            </Button>
          }
          footerClassName={filtersOpen ? undefined : "hidden lg:block"}
          footer={
            mode === "browse" ? (
              filtersActive ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("")
                    setArea("")
                    setAttribute("")
                    setCredits("")
                    setOnlyFits(false)
                    setPage(1)
                  }}
                >
                  <X className="size-4" aria-hidden="true" /> Clear filters
                </Button>
              ) : undefined
            ) : (
              <Button variant="ghost" size="sm" onClick={clearElectiveProfile} className="text-destructive hover:text-destructive">
                <Trash2 className="size-4" aria-hidden="true" /> Reset elective preferences
              </Button>
            )
          }
        >
          {mode === "browse" ? (
            <div className="flex flex-col gap-4 p-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="explore-q">Theme, name, or code</Label>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="explore-q"
                    value={query}
                    maxLength={SEARCH_QUERY_MAX}
                    placeholder="data, environment, negotiation…"
                    className="pl-8"
                    onChange={(e) => resetPage(setQuery)(e.target.value)}
                  />
                </div>
              </div>

              <div id="explore-more-filters" className={cn("flex-col gap-4", filtersOpen ? "flex" : "hidden lg:flex")}>
              <div className="flex flex-col gap-1.5">
                <Label>Area</Label>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAreaModalOpen(true)}
                    className="h-9 min-w-0 flex-1 justify-between px-3 text-left font-normal"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FolderOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate">
                        {selectedAreaObj
                          ? `${selectedAreaObj.name ?? selectedAreaObj.code} (${selectedAreaObj.count})`
                          : areas.length > 0
                            ? `All areas (${areas.length})`
                            : "All areas"}
                      </span>
                    </span>
                    <span className="ml-2 shrink-0 font-mono text-[0.6875rem] text-primary">Browse</span>
                  </Button>
                  {area && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => resetPage(setArea)("")}
                      aria-label="Clear area filter"
                      title="Clear area"
                      className="size-9 shrink-0"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="explore-attribute">Attribute</Label>
                  <select
                    id="explore-attribute"
                    className={SELECT_CLS}
                    value={attribute}
                    onChange={(e) => resetPage(setAttribute)(e.target.value)}
                  >
                    <option value="">Any</option>
                    {facets.attributes.map((a) => (
                      <option key={a.name} value={a.name}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="explore-credits">Credits</Label>
                  <select
                    id="explore-credits"
                    className={SELECT_CLS}
                    value={credits}
                    onChange={(e) => resetPage(setCredits)(e.target.value)}
                  >
                    <option value="">Any</option>
                    {facets.credits.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Label htmlFor="explore-fits">Only what fits my week</Label>
                  <span className="hidden text-xs text-muted-foreground sm:block">
                    {weekIsSet(myWeek.week)
                      ? "Checks compatibility with your Generator courses and free hours."
                      : "Your week is empty: every scheduled subject fits."}
                  </span>
                </div>
                <Switch id="explore-fits" checked={onlyFits} onCheckedChange={resetPage(setOnlyFits)} />
              </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4 p-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="el-interests">Interests</Label>
                <Input
                  id="el-interests"
                  maxLength={INTERESTS_MAX}
                  placeholder="data, environment, music…"
                  value={interestsDraft ?? profile.interests}
                  onChange={(e) => setInterestsDraft(e.target.value)}
                  onBlur={() => {
                    if (interestsDraft !== null) setElective((p) => ({ ...p, interests: interestsDraft }))
                    setInterestsDraft(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur()
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <Label htmlFor="el-only-fits" className="cursor-pointer text-sm">
                  Only what fits my week
                </Label>
                <Switch
                  id="el-only-fits"
                  checked={electiveOnlyFits}
                  onCheckedChange={(v) => {
                    setElectiveOnlyFits(v)
                    setElectivePage(1)
                  }}
                />
              </div>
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
                    setElective((p) => ({
                      ...p,
                      missing_credits: Number.isInteger(n) && n >= 0 && n <= 300 ? n : null,
                    }))
                  }}
                />
              </div>

              <div id="explore-more-filters" className={cn("flex-col gap-4", filtersOpen ? "flex" : "hidden lg:flex")}>
              {programs && programs.length > 0 && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="el-program">Curated elective list (optional)</Label>
                    <select
                      id="el-program"
                      className={SELECT_CLS}
                      value={profile.program}
                      onChange={(e) => setElective((p) => ({ ...p, program: e.target.value, category: "" }))}
                    >
                      <option value="">Open (use my study plan, no prerequisites)</option>
                      {programs.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedProgram && (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="el-category">Category</Label>
                      <select
                        id="el-category"
                        className={SELECT_CLS}
                        value={profile.category}
                        onChange={(e) => setElective((p) => ({ ...p, category: e.target.value }))}
                      >
                        <option value="">All categories</option>
                        {selectedProgram.categories.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                            {c.required_credits !== null ? ` (${c.required_credits} cr)` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {extraPassed.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {extraPassed.length} passed {extraPassed.length === 1 ? "subject" : "subjects"} from{" "}
                  <Link href="/profile" className="text-primary underline-offset-4 hover:underline">
                    your study plan
                  </Link>{" "}
                  excluded automatically.
                </p>
              )}

              <PassedPicker
                passed={profile.passed}
                onAdd={(s) =>
                  setElective((p) =>
                    p.passed.some((x) => x.catalog_code === s.catalog_code) || p.passed.length >= PASSED_MAX
                      ? p
                      : { ...p, passed: [...p.passed, s] },
                  )
                }
                onRemove={(code) =>
                  setElective((p) => ({ ...p, passed: p.passed.filter((x) => x.catalog_code !== code) }))
                }
              />
              </div>
            </div>
          )}
        </Panel>

        {/* ── Main Content Column (natural scroll, no cramped nested boxes) ── */}
        <div className="flex min-w-0 flex-col gap-5">
          {mode === "browse" ? (
            <Panel
              title="Subjects"
              meta={results ? `${results.total} found` : undefined}
              footer={
                results && pages > 1 ? (
                  <div className="flex items-center justify-between gap-2">
                    <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                      <ChevronLeft className="size-4" aria-hidden="true" /> Previous
                    </Button>
                    <span className="font-mono text-xs text-muted-foreground">
                      Page {page} of {pages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= pages || loading}
                      onClick={() => setPage(page + 1)}
                    >
                      Next <ChevronRight className="size-4" aria-hidden="true" />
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
                <PageLoader label="Searching…" />
              ) : results.rows.length === 0 ? (
                <EmptyState
                  title={onlyFits ? "Nothing that matches fits your week" : "No subjects match"}
                  description={
                    filtersActive
                      ? "Try fewer words, a broader area, or another attribute. Subjects lacking the data a filter needs are omitted."
                      : "This term has no offered subjects yet."
                  }
                />
              ) : (
                <ul aria-busy={loading} className={cn("divide-y divide-border", loading && "opacity-60")}>
                  {results.rows.map((r) => {
                    const inWeek = myWeek.hasSubject(r.name)
                    const isPassed = !!r.catalog_code && passedCodes.has(r.catalog_code)
                    return (
                      <li
                        key={r.subject_id}
                        className="flex items-start gap-2 px-3 py-2.5 transition-colors hover:bg-muted/35 sm:gap-3 sm:px-5 sm:py-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenSubject({ id: r.subject_id, name: r.name })}
                          aria-haspopup="dialog"
                          className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-1"
                        >
                          {/* Phone: one line of name, one line of mono meta */}
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "truncate font-semibold text-foreground underline-offset-4 hover:underline sm:whitespace-normal",
                                isPassed && "text-muted-foreground line-through decoration-2",
                              )}
                              title={isPassed ? `${r.name} (passed)` : r.name}
                            >
                              {r.name}
                            </span>
                            {isPassed && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wide text-muted-foreground">
                                <Check className="size-3" aria-hidden="true" />
                                Passed
                              </span>
                            )}
                            {r.verdict && (
                              <span className="shrink-0 rounded-full border border-chart-3/40 bg-chart-3/15 px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wide">
                                {VERDICT_LABEL[r.verdict]}
                              </span>
                            )}
                          </span>
                          {(r.catalog_code || r.area || r.credits !== null) && (
                            <span className="truncate font-mono text-xs text-muted-foreground">
                              {[r.catalog_code, r.credits !== null ? `${r.credits} cr` : null, r.area].filter(Boolean).join(" · ")}
                            </span>
                          )}
                          {r.description && (
                            <span className="hidden text-sm text-muted-foreground sm:line-clamp-2">{r.description}</span>
                          )}
                          {r.reasons.length > 0 && (
                            <span className="hidden flex-wrap items-center gap-1.5 text-xs text-muted-foreground sm:flex">
                              Matched in
                              {r.reasons.map((reason) => (
                                <span
                                  key={reason}
                                  className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[0.625rem] uppercase"
                                >
                                  {MATCH_LABEL[reason] ?? reason}
                                </span>
                              ))}
                            </span>
                          )}
                        </button>
                        <Button
                          type="button"
                          size="sm"
                          variant={inWeek ? "outline" : "secondary"}
                          aria-label={inWeek ? `Remove ${r.name} from my week` : `Add ${r.name} to my week`}
                          title={inWeek ? "In my week (tap to remove)" : "Add to week"}
                          disabled={!myWeek.ready || (!inWeek && weekFull)}
                          onClick={() =>
                            inWeek
                              ? myWeek.removeSubject(r.name)
                              : myWeek.addSubject(r.name, { catalogCode: r.catalog_code, credits: r.credits })
                          }
                          className={cn("size-9 shrink-0 self-center p-0 sm:size-auto sm:self-start sm:px-3", inWeek && "border-primary/40 text-primary")}
                        >
                          {inWeek ? (
                            <>
                              <CalendarCheck className="size-4" aria-hidden="true" />
                              <span className="hidden sm:inline">In my week</span>
                            </>
                          ) : (
                            <>
                              <CalendarPlus className="size-4" aria-hidden="true" />
                              <span className="hidden sm:inline">Add to week</span>
                            </>
                          )}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Panel>
          ) : (
            <>
              {/* Active Study Plan & Eligibility Notice */}
              {electiveResults && (
                <Notice tone="info" className="items-center justify-between">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <BookOpen className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      {electiveResults.study_plan ? (
                        <span className="truncate text-xs font-semibold uppercase tracking-wide text-primary">
                          Study plan active: {electiveResults.study_plan}
                        </span>
                      ) : (
                        <span className="truncate sm:hidden">No study plan set</span>
                      )}
                      {/* The server's explanation is a paragraph: desktop only */}
                      <span className="hidden sm:inline">{electiveResults.notice}</span>
                    </div>
                  </div>
                  {!electiveResults.study_plan && !electiveResults.program && (
                    <Link
                      href="/profile"
                      className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground hover:border-primary/50"
                    >
                      Set plan<span className="hidden sm:inline"> in Profile</span>
                    </Link>
                  )}
                </Notice>
              )}

              {/* Sub-navigation between Recommendations and Credit Combinations (eliminates nested scrolling) */}
              <Panel
                title={electiveTab === "recommended" ? "Recommended electives" : "Build credit combinations"}
                meta={
                  electiveTab === "recommended" && electiveResults
                    ? electiveOnlyFits
                      ? `${electiveResults.total} fit your week`
                      : `${electiveResults.total} eligible`
                    : combos
                      ? `${combos.proposals.length} options`
                      : undefined
                }
                actions={
                  <div role="tablist" aria-label="Elective tools" className="inline-flex rounded-lg bg-muted p-1">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={electiveTab === "recommended"}
                      onClick={() => setElectiveTab("recommended")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                        electiveTab === "recommended"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      Individual
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={electiveTab === "combinations"}
                      onClick={() => setElectiveTab("combinations")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                        electiveTab === "combinations"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Layers className="size-3.5" aria-hidden="true" />
                      Credit bundles
                    </button>
                  </div>
                }
                footer={
                  electiveTab === "recommended" && electiveResults && electiveResults.total > electiveResults.page_size ? (
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={electivePage <= 1 || electiveLoading}
                        onClick={() => setElectivePage(electivePage - 1)}
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" /> Previous
                      </Button>
                      <span className="font-mono text-xs text-muted-foreground">
                        Page {electivePage} of {Math.ceil(electiveResults.total / electiveResults.page_size)}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={electivePage * electiveResults.page_size >= electiveResults.total || electiveLoading}
                        onClick={() => setElectivePage(electivePage + 1)}
                      >
                        Next <ChevronRight className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : undefined
                }
              >
                {electiveTab === "recommended" ? (
                  electiveError ? (
                    <div className="p-4">
                      <Notice>{electiveError}</Notice>
                    </div>
                  ) : !electiveResults ? (
                    <PageLoader label="Finding electives…" />
                  ) : electiveResults.items.length === 0 ? (
                    <EmptyState
                      title={electiveOnlyFits ? "No eligible elective fits your week" : "No eligible electives"}
                      description={`${electiveResults.excluded.conflicts} clash with your week${electiveResults.excluded.pending ? `, ${electiveResults.excluded.pending} have no time yet` : ""}${electiveResults.excluded.passed ? `, ${electiveResults.excluded.passed} already passed` : ""}. Free up some hours in Generate or adjust your preferences.`}
                    />
                  ) : (
                    <ul aria-busy={electiveLoading} className={cn("divide-y divide-border", electiveLoading && "opacity-60")}>
                      {electiveResults.items.map((r) => {
                        const inWeek = myWeek.hasSubject(r.name)
                        return (
                          <RecommendationRow
                            key={r.subject_id}
                            r={r}
                            onOpen={() => setOpenSubject({ id: r.subject_id, name: r.name })}
                            added={inWeek}
                            disabled={!myWeek.ready || (!inWeek && weekFull)}
                            onToggle={() =>
                              inWeek ? myWeek.removeSubject(r.name) : addRecommendationToWeek([r])
                            }
                          />
                        )
                      })}
                    </ul>
                  )
                ) : (
                  <div className="flex flex-col gap-4 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">Reach your missing credits</p>
                        <p className="hidden text-xs text-muted-foreground sm:block">
                          Finds conflict-free sets of electives totaling your target credits (up to +2 credits over), using subjects with known credits.
                        </p>
                      </div>
                      <Button size="sm" onClick={buildCombos} disabled={!profile.missing_credits || combosLoading}>
                        {combosLoading
                          ? "Building…"
                          : profile.missing_credits
                            ? `Combine for ${Math.min(profile.missing_credits, 30)} credits`
                            : "Enter missing credits on the left"}
                      </Button>
                    </div>

                    {combosError && <Notice>{combosError}</Notice>}
                    {!combos && !combosError && (
                      <p className="text-sm text-muted-foreground">
                        {profile.missing_credits
                          ? `Click "Combine for ${Math.min(profile.missing_credits, 30)} credits" to generate conflict-free bundles.`
                          : "Enter the credits you still need in the left panel first."}
                      </p>
                    )}
                    {combos && combos.proposals.length === 0 && (
                      <EmptyState
                        title={`No set reaches ${combos.target_credits} credits`}
                        description="Try freeing more hours in your Generator schedule or adjusting your target credits."
                      />
                    )}
                    {combos && combos.proposals.length > 0 && (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {combos.proposals.map((p, i) => {
                          const allAdded = p.subjects.every((s) => myWeek.hasSubject(s.name))
                          const neededSlots = p.subjects.filter((s) => !myWeek.hasSubject(s.name)).length
                          const cantFitSlots = activeCoursesCount + neededSlots > MAX_WEEK_COURSES
                          return (
                            <article key={i} className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-semibold">
                                  {p.total_credits} credits · {p.subjects.length}{" "}
                                  {p.subjects.length === 1 ? "subject" : "subjects"}
                                </span>
                                <span className="font-mono text-xs text-muted-foreground">
                                  {p.new_days.length ? `+ ${p.new_days.join(", ")}` : "No extra days"}
                                </span>
                              </div>
                              <ul className="flex flex-col gap-2 text-sm">
                                {p.subjects.map((s) => (
                                  <li key={s.subject_id} className="rounded-lg border border-border/70 bg-card px-3 py-2">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setOpenSubject({ id: s.subject_id, name: s.name })}
                                        aria-haspopup="dialog"
                                        className="min-w-0 truncate text-left font-medium text-primary underline-offset-4 hover:underline"
                                        title={s.name}
                                      >
                                        {s.name}
                                      </button>
                                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                                        {s.credits} cr
                                      </span>
                                    </div>
                                    <p className="mt-0.5 truncate text-xs text-muted-foreground sm:whitespace-normal">
                                      {s.groups.map((g) => `${g.code} (${g.schedules.map(slot).join(", ")})`).join(" · ")}
                                    </p>
                                  </li>
                                ))}
                              </ul>
                              <Button
                                size="sm"
                                variant={allAdded ? "outline" : "default"}
                                disabled={allAdded || cantFitSlots || !myWeek.ready}
                                onClick={() => addRecommendationToWeek(p.subjects)}
                                className="mt-auto self-start"
                              >
                                {allAdded ? (
                                  <>
                                    <CalendarCheck className="size-4" aria-hidden="true" /> In my week
                                  </>
                                ) : (
                                  <>
                                    <CalendarPlus className="size-4" aria-hidden="true" /> Add bundle to my week
                                  </>
                                )}
                              </Button>
                            </article>
                          )
                        })}
                      </div>
                    )}
                    {combos?.truncated && (
                      <p className="text-xs text-muted-foreground">
                        Showing the best bundles found within the search limits.
                      </p>
                    )}
                  </div>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>

      <SubjectDialog subject={openSubject} onClose={() => setOpenSubject(null)} />

      {/* ── Rich Area Selection Modal ── */}
      <AreaBrowserDialog
        open={areaModalOpen}
        onOpenChange={setAreaModalOpen}
        areas={areas}
        selectedCode={area}
        onSelect={(code) => {
          resetPage(setArea)(code)
          setAreaModalOpen(false)
        }}
      />
    </>
  )
}

function AreaBrowserDialog({
  open,
  onOpenChange,
  areas,
  selectedCode,
  onSelect,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  areas: AreaCount[]
  selectedCode: string
  onSelect: (code: string) => void
}) {
  const [filter, setFilter] = useState("")
  const needle = filter.trim().toLowerCase()
  const filtered = useMemo(
    () =>
      needle
        ? areas.filter(
            (a) =>
              a.code.toLowerCase().includes(needle) ||
              (a.name && a.name.toLowerCase().includes(needle)),
          )
        : areas,
    [areas, needle],
  )
  const totalSubjects = useMemo(() => areas.reduce((n, a) => n + a.count, 0), [areas])

  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Subject areas"
      description={`${areas.length} areas · ${totalSubjects} subjects`}
      bodyClassName="flex min-h-0 flex-col gap-3 p-4 sm:p-5"
    >
          <div className="relative shrink-0">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              placeholder="Filter areas by name or code…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="pl-9"
            />
          </div>

          <div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {!needle && (
                <button
                  type="button"
                  onClick={() => onSelect("")}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors sm:col-span-2",
                    selectedCode === ""
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
                  )}
                >
                  <p className="min-w-0 truncate text-sm font-semibold">All areas</p>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
                      {totalSubjects}
                    </span>
                    {selectedCode === "" && <Check className="size-4 text-primary" aria-hidden="true" />}
                  </div>
                </button>
              )}

              {filtered.map((a) => {
                const active = a.code === selectedCode
                return (
                  <button
                    key={a.code}
                    type="button"
                    onClick={() => onSelect(active ? "" : a.code)}
                    className={cn(
                      "flex items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{a.name ?? a.code}</p>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {a.code} · {a.count} {a.count === 1 ? "subject" : "subjects"}
                      </p>
                    </div>
                    {active && <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                )
              })}

              {filtered.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground sm:col-span-2">
                  No areas match &ldquo;{filter}&rdquo;.
                </p>
              )}
            </div>
          </div>
    </AppDialog>
  )
}

function RecommendationRow({
  r,
  added,
  disabled,
  onToggle,
  onOpen,
}: {
  r: Recommendation
  added: boolean
  disabled: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  return (
    <li className="flex items-start gap-2 px-3 py-2.5 transition-colors hover:bg-muted/35 sm:gap-3 sm:px-5 sm:py-3.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:gap-1.5">
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          title={r.name}
          className="min-w-0 truncate rounded-md text-left font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:whitespace-normal"
        >
          {r.name}
        </button>
        <span className="flex min-w-0 items-center gap-2">
          {r.verdict && r.verdict !== "fits" && (
            <span
              className={cn(
                "shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wide",
                r.verdict === "conflicts"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
              )}
            >
              {VERDICT_LABEL[r.verdict]}
            </span>
          )}
          <span className="truncate font-mono text-xs text-muted-foreground">
            {[r.catalog_code, r.credits !== null ? `${r.credits} cr` : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <ul className="hidden flex-wrap gap-1.5 sm:flex">
          {r.reasons.map((reason) => (
            <li key={reason} className="rounded border border-border bg-muted px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
              {reason}
            </li>
          ))}
        </ul>
        <span className="truncate text-xs text-muted-foreground sm:whitespace-normal">
          {r.groups
            .map((g) => `${g.component ?? "Section"} ${g.code}: ${g.schedules.map(slot).join(", ") || "Time TBD"}`)
            .join(" · ")}
        </span>
      </div>
      <Button
        size="sm"
        variant={added ? "outline" : "default"}
        disabled={disabled}
        onClick={onToggle}
        aria-label={added ? `Remove ${r.name} from my week` : `Add ${r.name} to my week`}
        title={added ? "In my week (tap to remove)" : "Add to week"}
        className={cn("size-9 shrink-0 self-center p-0 sm:size-auto sm:self-start sm:px-3", added && "border-primary/40 text-primary")}
      >
        {added ? <CalendarCheck className="size-4" aria-hidden="true" /> : <CalendarPlus className="size-4" aria-hidden="true" />}
        <span className="hidden sm:inline">{added ? "In my week" : "Add to week"}</span>
      </Button>
    </li>
  )
}

function PassedPicker({
  passed,
  onAdd,
  onRemove,
}: {
  passed: { catalog_code: string; name: string }[]
  onAdd: (s: { catalog_code: string; name: string }) => void
  onRemove: (code: string) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="el-passed">Extra passed subjects</Label>
      <CatalogSubjectSearch
        id="el-passed"
        placeholder="Search to exclude…"
        exclude={passed.map((p) => p.catalog_code)}
        onPick={onAdd}
      />
      {passed.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {passed.map((p) => (
            <li key={p.catalog_code} className="flex items-center gap-1 rounded-full border border-border bg-muted py-0.5 pl-2.5 pr-1 text-xs">
              {p.name}
              <button type="button" aria-label={`Remove ${p.name}`} onClick={() => onRemove(p.catalog_code)} className="rounded-full p-0.5 hover:bg-background">
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Kept on this device. To keep them on your account, add them to{" "}
        <Link href="/profile" className="text-primary underline-offset-4 hover:underline">
          your study plan
        </Link>
        . Only which subjects, never grades.
      </p>
    </div>
  )
}

function SuggestionImport() {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<SuggestionReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setBusy(true)
    setError(null)
    setReport(null)
    try {
      setReport(await importSuggestions(await file.text()))
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't import the suggestions."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        <Upload className="size-4" aria-hidden="true" /> {busy ? "Importing…" : "Import keywords"}
      </Button>
      {error && <Notice className="max-w-sm">{error}</Notice>}
      {report && (
        <Notice tone="success" className="max-w-sm">
          <span>
            {report.keywords_added} keywords and {report.descriptions_set} descriptions added to {report.subjects_updated} subjects
            {report.keywords_over_limit > 0 && `; ${report.keywords_over_limit} keywords skipped (30 per subject)`}
            {report.unknown_codes.length > 0 && `; unknown codes: ${report.unknown_codes.slice(0, 5).join(", ")}${report.unknown_codes.length > 5 ? "…" : ""}`}
            . Manual edits were kept.
          </span>
        </Notice>
      )}
    </div>
  )
}
