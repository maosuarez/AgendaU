"use client"

import { Suspense, useEffect, useRef, useState, type ChangeEvent } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ChevronLeft, ChevronRight, Search, Upload, X } from "lucide-react"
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
import { useMyWeek, weekIsSet } from "@/lib/my-week"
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
import { cn } from "@/lib/utils"

const PAGE_SIZE = 20
const SELECT_CLS = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm"

/** One result row, from the plain search or from the fit-filtered search. */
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

export default function ExplorePage() {
  return (
    <AppShell fit>
      <Suspense fallback={<PageLoader />}>
        <Explore />
      </Suspense>
    </AppShell>
  )
}

function Explore() {
  const params = useSearchParams()
  const { user } = useAuth()
  const term = useActiveTerm()
  const myWeek = useMyWeek(term)

  const [query, setQuery] = useState(params.get("q") ?? "")
  const [area, setArea] = useState(params.get("area") ?? "")
  const [attribute, setAttribute] = useState("")
  const [credits, setCredits] = useState("")
  const [onlyFits, setOnlyFits] = useState(false)
  const [page, setPage] = useState(1)

  const [areas, setAreas] = useState<AreaCount[]>([])
  const [facets, setFacets] = useState<SearchResponse["facets"]>({ attributes: [], credits: [] })
  const [results, setResults] = useState<Results | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const q = useDebounced(query.trim(), 300)
  const weekKey = JSON.stringify(myWeek.week)

  useEffect(() => {
    const controller = new AbortController()
    fetchAreas(undefined, controller.signal).then(setAreas).catch(() => {
      // The area list only helps browsing; search still works without it.
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (onlyFits && !myWeek.ready) return
    const controller = new AbortController()
    const filter = {
      q: q || undefined,
      area: area || undefined,
      attribute: attribute || undefined,
      credits: credits ? Number(credits) : undefined,
    }
    const request: Promise<Results> = onlyFits
      ? fetchFit(myWeek.week, { search: filter, only_fitting: true, page, page_size: PAGE_SIZE }, controller.signal).then((data) => ({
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
        }))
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
    // weekKey stands for myWeek.week (a new object on every storage change)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, area, attribute, credits, onlyFits, page, weekKey, myWeek.ready])

  // Any filter change starts again from the first page.
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }

  const filtersActive = Boolean(query || area || attribute || credits)
  const pages = results ? Math.max(1, Math.ceil(results.total / PAGE_SIZE)) : 1

  return (
    <>
      <PageHeader
        eyebrow={term ? `Term ${term}` : "Catalog"}
        title="Explore"
        accent="subjects"
        description="Find subjects by theme, area or attribute, even when you don't know their names."
        actions={user?.role === "creator" ? <SuggestionImport /> : undefined}
      />

      <div className="grid gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-5 lg:min-h-0">
          <Panel title="Filters" className="shrink-0">
            <div className="flex flex-col gap-4 p-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="explore-q">Theme or name</Label>
                <div className="relative">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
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
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="explore-area">Area</Label>
                <select id="explore-area" className={SELECT_CLS} value={area} onChange={(e) => resetPage(setArea)(e.target.value)}>
                  <option value="">All areas</option>
                  {areas.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.name ?? a.code} ({a.count})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="explore-attribute">Attribute</Label>
                  <select id="explore-attribute" className={SELECT_CLS} value={attribute} onChange={(e) => resetPage(setAttribute)(e.target.value)}>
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
                  <select id="explore-credits" className={SELECT_CLS} value={credits} onChange={(e) => resetPage(setCredits)(e.target.value)}>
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
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="explore-fits">Only what fits my week</Label>
                  <span className="text-xs text-muted-foreground">
                    {weekIsSet(myWeek.week) ? "Around the sections and free time in My week." : "My week is empty: every scheduled subject fits."}
                  </span>
                </div>
                <Switch id="explore-fits" checked={onlyFits} onCheckedChange={resetPage(setOnlyFits)} />
              </div>
              {filtersActive && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    setQuery("")
                    setArea("")
                    setAttribute("")
                    setCredits("")
                    setPage(1)
                  }}
                >
                  <X className="size-4" aria-hidden="true" /> Clear filters
                </Button>
              )}
            </div>
          </Panel>

          {areas.length > 0 && (
            <Panel title="Browse areas" meta={areas.length} className="hidden lg:flex lg:flex-1" bodyClassName="overflow-y-auto">
              <ul className="flex flex-col py-1">
                {areas.map((a) => (
                  <li key={a.code}>
                    <button
                      type="button"
                      onClick={() => resetPage(setArea)(a.code === area ? "" : a.code)}
                      aria-pressed={a.code === area}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-4 py-1.5 text-left text-sm hover:bg-muted/50",
                        a.code === area && "bg-primary/10 text-primary",
                      )}
                    >
                      <span className="truncate">{a.name ?? a.code}</span>
                      <span className="font-mono text-xs text-muted-foreground">{a.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <Panel
          title="Subjects"
          bodyClassName="lg:overflow-y-auto"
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
                <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>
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
                  ? "Try fewer words, a broader area or another attribute. Subjects without the data a filter needs are left out."
                  : "This term has no offered subjects yet."
              }
            />
          ) : (
            <ul aria-busy={loading} className={cn("divide-y divide-border", loading && "opacity-60")}>
              {results.rows.map((r) => (
                <li key={r.subject_id}>
                  <Link
                    href={`/subjects/${r.subject_id}`}
                    className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{r.name}</span>
                      {r.catalog_code && <span className="font-mono text-xs text-muted-foreground">{r.catalog_code}</span>}
                      {r.verdict && (
                        <span className="rounded-full border border-chart-3/40 bg-chart-3/15 px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wide">
                          {VERDICT_LABEL[r.verdict]}
                        </span>
                      )}
                    </span>
                    {(r.area || r.credits !== null) && (
                      <span className="text-xs text-muted-foreground">
                        {[r.area, r.credits !== null ? `${r.credits} credits` : null].filter(Boolean).join(" · ")}
                      </span>
                    )}
                    {r.description && <span className="line-clamp-2 text-sm text-muted-foreground">{r.description}</span>}
                    {r.reasons.length > 0 && (
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        Matched in
                        {r.reasons.map((reason) => (
                          <span key={reason} className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[0.625rem] uppercase">
                            {MATCH_LABEL[reason] ?? reason}
                          </span>
                        ))}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}

/** Creator import of an offline suggestion file (openspec add-topic-search, decision 3). */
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
        <Upload className="size-4" aria-hidden="true" /> {busy ? "Importing…" : "Import keyword suggestions"}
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
