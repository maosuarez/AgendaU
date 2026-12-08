"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  Check,
  ChevronDown,
  Download,
  FilePlus2,
  Loader,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { useAuth } from "@/app/auth-context"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { EmptyState } from "@/components/app/empty-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { getErrorMessage } from "@/lib/api-client"
import { foldText } from "@/lib/text"
import { cn } from "@/lib/utils"
import {
  deleteCurriculum,
  fetchCurricula,
  fetchCurriculum,
  saveCurriculum,
  toCurriculumIn,
  type CurriculumImportReport,
  type CurriculumIn,
  type CurriculumItem,
  type CurriculumSummary,
} from "@/lib/curricula"

/**
 * Creator editor for study plans (openspec study-plan-admin-and-passed-subjects).
 * Saves through PUT /curricula/{code}/{version}, the same rules as a file import.
 */

// Backend limits (app/schemas/curriculum.py)
const SEMESTERS_MAX = 20
const ITEMS_MAX = 40
const CREDITS_MAX = 60

const SELECT_CLS = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
const KIND_OPTIONS: { value: CurriculumItem["kind"]; label: string }[] = [
  { value: "subject", label: "Required subject" },
  { value: "elective", label: "Elective slot" },
  { value: "emphasis", label: "Emphasis slot" },
]

// ── Editor state: items get a local id so references survive renames ─────────

interface DraftItem {
  uid: string
  name: string
  credits: string
  kind: CurriculumItem["kind"]
  category: string
  catalog_code: string
  prerequisites: string[] // uids
  corequisites: string[] // uids
  requirement: string
}

interface DraftSemester {
  uid: string
  number: string
  credit_limit: string // "" = sum of its items
  items: DraftItem[]
}

interface Draft {
  program_code: string
  program_name: string
  version: string
  effective_from: string
  total_credits: string
  notes: string
  semesters: DraftSemester[]
}

let uidSeq = 0
const uid = () => `u${++uidSeq}`
const nameKey = (name: string) => foldText(name).split(/\s+/).filter(Boolean).join(" ")
const toInt = (v: string): number | null => (v.trim() === "" || !/^\d+$/.test(v.trim()) ? null : Number(v.trim()))

const emptyItem = (): DraftItem => ({
  uid: uid(),
  name: "",
  credits: "3",
  kind: "subject",
  category: "",
  catalog_code: "",
  prerequisites: [],
  corequisites: [],
  requirement: "",
})

const emptySemester = (number: number): DraftSemester => ({ uid: uid(), number: String(number), credit_limit: "", items: [emptyItem()] })

const emptyDraft = (): Draft => ({
  program_code: "",
  program_name: "",
  version: "",
  effective_from: "",
  total_credits: "",
  notes: "",
  semesters: [emptySemester(1)],
})

/** A plan file (or stored plan) into editor state; returns names that matched no item. */
function fromFile(file: CurriculumIn): { draft: Draft; unresolved: string[] } {
  const semesters: DraftSemester[] = (file.semesters ?? []).map((s) => ({
    uid: uid(),
    number: String(s.number ?? ""),
    credit_limit: s.credit_limit === null || s.credit_limit === undefined ? "" : String(s.credit_limit),
    items: (s.items ?? []).map((i) => ({
      uid: uid(),
      name: i.name ?? "",
      credits: String(i.credits ?? 0),
      kind: i.kind ?? "subject",
      category: i.category ?? "",
      catalog_code: i.catalog_code ?? "",
      prerequisites: [],
      corequisites: [],
      requirement: i.requirement ?? "",
    })),
  }))
  const byName = new Map<string, string[]>()
  semesters.forEach((s) => s.items.forEach((i) => byName.set(nameKey(i.name), [...(byName.get(nameKey(i.name)) ?? []), i.uid])))
  const unresolved: string[] = []
  const resolve = (names: string[] | undefined) =>
    (names ?? []).flatMap((n) => {
      const hits = byName.get(nameKey(n)) ?? []
      if (hits.length !== 1) {
        unresolved.push(n)
        return []
      }
      return hits
    })
  ;(file.semesters ?? []).forEach((s, si) =>
    (s.items ?? []).forEach((i, ii) => {
      semesters[si].items[ii].prerequisites = resolve(i.prerequisites)
      semesters[si].items[ii].corequisites = resolve(i.corequisites)
    }),
  )
  return {
    draft: {
      program_code: file.program_code ?? "",
      program_name: file.program_name ?? "",
      version: file.version ?? "",
      effective_from: file.effective_from ?? "",
      total_credits: file.total_credits === null || file.total_credits === undefined ? "" : String(file.total_credits),
      notes: file.notes ?? "",
      semesters: semesters.length ? semesters : [emptySemester(1)],
    },
    unresolved: [...new Set(unresolved)],
  }
}

/** Editor state into the plan file the API takes. */
function toFile(d: Draft): CurriculumIn {
  const names = new Map(d.semesters.flatMap((s) => s.items.map((i) => [i.uid, i.name.trim()] as const)))
  const refs = (uids: string[]) => uids.map((u) => names.get(u)).filter((n): n is string => !!n)
  return {
    program_code: d.program_code.trim(),
    program_name: d.program_name.trim(),
    version: d.version.trim(),
    effective_from: d.effective_from.trim() || null,
    total_credits: toInt(d.total_credits),
    notes: d.notes.trim() || null,
    semesters: d.semesters.map((s) => ({
      number: toInt(s.number) ?? 0,
      credit_limit: toInt(s.credit_limit),
      items: s.items.map((i) => ({
        name: i.name.trim(),
        credits: toInt(i.credits) ?? 0,
        kind: i.kind,
        category: i.category.trim() || null,
        catalog_code: i.catalog_code.trim() || null,
        prerequisites: refs(i.prerequisites),
        corequisites: refs(i.corequisites),
        requirement: i.requirement.trim() || null,
      })),
    })),
  }
}

/** Problems the server would reject, shown before saving. */
function draftProblems(d: Draft): string[] {
  const out: string[] = []
  if (!d.program_code.trim()) out.push("Program code is required.")
  if (!d.program_name.trim()) out.push("Program name is required.")
  if (!d.version.trim()) out.push("Version is required.")
  if (d.total_credits.trim() && toInt(d.total_credits) === null) out.push("Declared total credits must be a whole number.")
  const numbers = new Set<number>()
  const seenNames = new Map<string, number>()
  d.semesters.forEach((s) => s.items.forEach((i) => seenNames.set(nameKey(i.name), (seenNames.get(nameKey(i.name)) ?? 0) + 1)))
  const referenced = new Set(d.semesters.flatMap((s) => s.items.flatMap((i) => [...i.prerequisites, ...i.corequisites])))
  d.semesters.forEach((s, si) => {
    const n = toInt(s.number)
    const label = `Semester ${s.number || si + 1}`
    if (n === null || n < 1 || n > SEMESTERS_MAX) out.push(`${label}: number must be between 1 and ${SEMESTERS_MAX}.`)
    else if (numbers.has(n)) out.push(`${label} appears more than once.`)
    else numbers.add(n)
    if (s.items.length === 0) out.push(`${label} has no items.`)
    const sum = s.items.reduce((acc, i) => acc + (toInt(i.credits) ?? 0), 0)
    const limit = toInt(s.credit_limit)
    if (s.credit_limit.trim() && limit === null) out.push(`${label}: credit limit must be a whole number.`)
    if (limit !== null && sum > limit) out.push(`${label}: items add up to ${sum} credits, over its limit of ${limit}.`)
    s.items.forEach((i) => {
      if (!i.name.trim()) out.push(`${label}: an item has no name.`)
      const c = toInt(i.credits)
      if (c === null || c > CREDITS_MAX) out.push(`${label}, '${i.name || "item"}': credits must be 0–${CREDITS_MAX}.`)
      if (referenced.has(i.uid) && (seenNames.get(nameKey(i.name)) ?? 0) > 1)
        out.push(`'${i.name}' is used as a requirement but its name is not unique in the plan.`)
    })
  })
  return [...new Set(out)]
}

export default function StudyPlansAdminPage() {
  return (
    <AppShell>
      <StudyPlansAdmin />
    </AppShell>
  )
}

function StudyPlansAdmin() {
  const { user } = useAuth()
  const router = useRouter()
  const [plans, setPlans] = useState<CurriculumSummary[] | null>(null)
  const [listError, setListError] = useState("")
  const [query, setQuery] = useState("")
  const [draft, setDraft] = useState<Draft | null>(null)
  const [original, setOriginal] = useState<{ program_code: string; version: string } | null>(null) // plan being edited
  const [busy, setBusy] = useState<string | null>(null) // what is in progress
  const [error, setError] = useState("")
  const [warning, setWarning] = useState("")
  const [report, setReport] = useState<CurriculumImportReport | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (user && user.role !== "creator") router.push("/dashboard")
  }, [user, router])

  const loadPlans = useCallback(async () => {
    try {
      setPlans(await fetchCurricula())
      setListError("")
    } catch (e) {
      setListError(getErrorMessage(e, "Couldn't load the study plans."))
      setPlans([])
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch; setState only runs after the awaited request
    if (user?.role === "creator") loadPlans()
  }, [user, loadPlans])

  const openDraft = (next: Draft, from: { program_code: string; version: string } | null, note = "") => {
    setDraft(next)
    setOriginal(from)
    setError("")
    setReport(null)
    setWarning(note)
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const editPlan = async (p: CurriculumSummary) => {
    setBusy(`load:${p.program_code}:${p.version}`)
    try {
      const full = await fetchCurriculum(p.program_code, p.version)
      const { draft: d, unresolved } = fromFile(toCurriculumIn(full))
      openDraft(d, { program_code: p.program_code, version: p.version }, unresolved.length ? `Requirements not linked: ${unresolved.join(", ")}` : "")
    } catch (e) {
      setListError(getErrorMessage(e, "Couldn't load the study plan."))
    } finally {
      setBusy(null)
    }
  }

  const removePlan = async (p: CurriculumSummary) => {
    if (!confirm(`Delete ${p.program_name} · ${p.version}? Students who chose it will see it as unavailable.`)) return
    setBusy(`delete:${p.program_code}:${p.version}`)
    try {
      await deleteCurriculum(p.program_code, p.version)
      if (original && original.program_code === p.program_code && original.version === p.version) setOriginal(null)
      await loadPlans()
    } catch (e) {
      setListError(getErrorMessage(e, "Couldn't delete the study plan."))
    } finally {
      setBusy(null)
    }
  }

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text()) as CurriculumIn
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.semesters)) throw new Error("bad")
      const { draft: d, unresolved } = fromFile(parsed)
      const existing = plans?.find((p) => p.program_code === d.program_code.trim() && p.version === d.version.trim())
      openDraft(
        d,
        existing ? { program_code: existing.program_code, version: existing.version } : null,
        [
          "File loaded into the form. Review it and save to store it.",
          unresolved.length ? `Requirements that match no single item were left out: ${unresolved.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      )
    } catch {
      setListError("That file is not a study plan JSON (see the format in the docs).")
    }
  }

  const save = async () => {
    if (!draft) return
    const problems = draftProblems(draft)
    if (problems.length) {
      setError(problems.slice(0, 6).join(" ") + (problems.length > 6 ? ` (and ${problems.length - 6} more)` : ""))
      return
    }
    const file = toFile(draft)
    const exists = plans?.some((p) => p.program_code === file.program_code && p.version === file.version)
    const isSame = original && original.program_code === file.program_code && original.version === file.version
    if (exists && !isSame && !confirm(`${file.program_code} · ${file.version} already exists. Replace it?`)) return
    setBusy("save")
    setError("")
    setReport(null)
    try {
      const r = await saveCurriculum(file)
      setReport(r)
      setOriginal({ program_code: file.program_code, version: file.version })
      setWarning(
        original && !isSame
          ? `Saved as a new plan. ${original.program_code} · ${original.version} is still stored; delete it from the list if it is no longer needed.`
          : "",
      )
      await loadPlans()
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't save the study plan."))
    } finally {
      setBusy(null)
    }
  }

  const downloadJson = () => {
    if (!draft) return
    const file = toFile(draft)
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `${file.program_code || "plan"}-${file.version || "draft"}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // Every word of the query must appear in the plan's name, code, version or start date (accents ignored)
  const visiblePlans = useMemo(() => {
    const words = foldText(query).split(/\s+/).filter(Boolean)
    if (!plans || words.length === 0) return plans
    return plans.filter((p) => {
      const haystack = foldText([p.program_name, p.program_code, p.version, p.effective_from ?? ""].join(" "))
      return words.every((w) => haystack.includes(w))
    })
  }, [plans, query])

  if (!user || user.role !== "creator") return <PageLoader />

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Study"
        accent="plans."
        description="Add and maintain each program's study plan: semesters, credit limits, subjects and requirements."
        actions={
          <div className="flex flex-wrap gap-2">
            <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={importFile} />
            <Button variant="outline" onClick={() => fileInput.current?.click()}>
              <Upload className="size-4" aria-hidden="true" /> Import JSON
            </Button>
            <Button onClick={() => openDraft(emptyDraft(), null)}>
              <FilePlus2 className="size-4" aria-hidden="true" /> New plan
            </Button>
          </div>
        }
      />

      <div className="flex flex-col gap-5">
        <Panel
          title="Stored plans"
          meta={plans && visiblePlans ? (visiblePlans.length === plans.length ? `${plans.length}` : `${visiblePlans.length} / ${plans.length}`) : undefined}
        >
          {plans && plans.length > 0 && (
            <div className="border-b border-border px-4 py-3 sm:px-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter by program, code or version…"
                  aria-label="Filter study plans"
                  className="pl-8"
                />
              </div>
            </div>
          )}
          {listError && (
            <div className="p-4 pb-0">
              <Notice>
                <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                {listError}
              </Notice>
            </div>
          )}
          {plans === null ? (
            <PageLoader label="Loading plans…" />
          ) : plans.length === 0 ? (
            <EmptyState title="No study plans yet" description="Create one with “New plan” or import a JSON file." />
          ) : visiblePlans && visiblePlans.length === 0 ? (
            <EmptyState
              title="No plans match"
              description={`Nothing matches “${query.trim()}”.`}
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  <X className="size-4" aria-hidden="true" /> Clear filter
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border">
              {(visiblePlans ?? plans).map((p) => {
                const id = `${p.program_code}:${p.version}`
                const editing = original?.program_code === p.program_code && original?.version === p.version && !!draft
                return (
                  <li key={id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5", editing && "bg-primary/5")}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {p.program_name} <span className="font-normal text-muted-foreground">· {p.version}</span>
                      </p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {[
                          p.program_code,
                          `${p.semester_count} sem.`,
                          `${p.computed_credits} cr${p.total_credits !== null && p.total_credits !== p.computed_credits ? ` (declares ${p.total_credits})` : ""}`,
                          p.effective_from ? `from ${p.effective_from}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" disabled={!!busy} onClick={() => editPlan(p)}>
                        {busy === `load:${id}` ? <Loader className="size-4 animate-spin" aria-hidden="true" /> : <Pencil className="size-4" aria-hidden="true" />}
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!!busy}
                        onClick={() => removePlan(p)}
                        aria-label={`Delete ${p.program_name} ${p.version}`}
                        className="text-destructive hover:text-destructive"
                      >
                        {busy === `delete:${id}` ? <Loader className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>

        {draft && (
          <div ref={editorRef} className="scroll-mt-20">
            <PlanEditor
              draft={draft}
              setDraft={setDraft}
              editing={original}
              busy={busy === "save"}
              error={error}
              warning={warning}
              report={report}
              onSave={save}
              onDownload={downloadJson}
              onClose={() => {
                setDraft(null)
                setOriginal(null)
                setReport(null)
                setError("")
                setWarning("")
              }}
            />
          </div>
        )}
      </div>
    </>
  )
}

function PlanEditor({
  draft,
  setDraft,
  editing,
  busy,
  error,
  warning,
  report,
  onSave,
  onDownload,
  onClose,
}: {
  draft: Draft
  setDraft: (update: (d: Draft | null) => Draft | null) => void
  editing: { program_code: string; version: string } | null
  busy: boolean
  error: string
  warning: string
  report: CurriculumImportReport | null
  onSave: () => void
  onDownload: () => void
  onClose: () => void
}) {
  const update = (change: (d: Draft) => Draft) => setDraft((d) => (d ? change(d) : d))
  const setField = (field: keyof Omit<Draft, "semesters">, value: string) => update((d) => ({ ...d, [field]: value }))
  const setSemester = (sUid: string, change: (s: DraftSemester) => DraftSemester) =>
    update((d) => ({ ...d, semesters: d.semesters.map((s) => (s.uid === sUid ? change(s) : s)) }))
  const setItem = (sUid: string, iUid: string, change: (i: DraftItem) => DraftItem) =>
    setSemester(sUid, (s) => ({ ...s, items: s.items.map((i) => (i.uid === iUid ? change(i) : i)) }))
  const removeItem = (sUid: string, iUid: string) =>
    update((d) => ({
      ...d,
      semesters: d.semesters.map((s) => ({
        ...s,
        items: (s.uid === sUid ? s.items.filter((i) => i.uid !== iUid) : s.items).map((i) => ({
          ...i,
          prerequisites: i.prerequisites.filter((u) => u !== iUid),
          corequisites: i.corequisites.filter((u) => u !== iUid),
        })),
      })),
    }))
  const removeSemester = (sUid: string) =>
    update((d) => {
      const gone = new Set(d.semesters.find((s) => s.uid === sUid)?.items.map((i) => i.uid) ?? [])
      return {
        ...d,
        semesters: d.semesters
          .filter((s) => s.uid !== sUid)
          .map((s) => ({
            ...s,
            items: s.items.map((i) => ({
              ...i,
              prerequisites: i.prerequisites.filter((u) => !gone.has(u)),
              corequisites: i.corequisites.filter((u) => !gone.has(u)),
            })),
          })),
      }
    })

  const computed = draft.semesters.reduce((n, s) => n + s.items.reduce((m, i) => m + (toInt(i.credits) ?? 0), 0), 0)
  const declared = toInt(draft.total_credits)
  const allItems = useMemo(
    () => draft.semesters.flatMap((s) => s.items.map((i) => ({ ...i, semester: toInt(s.number) }))),
    [draft.semesters],
  )
  const renamed = editing && (editing.program_code !== draft.program_code.trim() || editing.version !== draft.version.trim())

  return (
    <Panel
      title={editing ? `Edit ${editing.program_code} · ${editing.version}` : "New study plan"}
      meta={`${computed} cr`}
      actions={
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close editor">
          <X className="size-4" aria-hidden="true" />
        </Button>
      }
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onSave} disabled={busy} className="font-semibold">
            {busy ? <Loader className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
            {busy ? "Saving…" : "Save plan"}
          </Button>
          <Button variant="outline" onClick={onDownload}>
            <Download className="size-4" aria-hidden="true" /> Download JSON
          </Button>
          <span className="text-xs text-muted-foreground">Saving replaces the stored plan with this program code and version.</span>
        </div>
      }
    >
      <div className="flex flex-col gap-5 p-4 sm:p-5">
        {warning && <Notice tone="info">{warning}</Notice>}
        {error && (
          <Notice>
            <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {error}
          </Notice>
        )}
        {report && <ReportView report={report} />}

        {/* ── Plan details ── */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="sp-code" label="Program code" value={draft.program_code} onChange={(v) => setField("program_code", v)} placeholder="ENG-INF" maxLength={40} />
          <Field id="sp-name" label="Program name" value={draft.program_name} onChange={(v) => setField("program_name", v)} placeholder="Informatics Engineering" maxLength={200} className="lg:col-span-2" />
          <Field id="sp-version" label="Plan version" value={draft.version} onChange={(v) => setField("version", v)} placeholder="2025-1" maxLength={40} />
          <Field id="sp-from" label="Effective from (date or term)" value={draft.effective_from} onChange={(v) => setField("effective_from", v)} placeholder="2025-1 or 2025-01-20" maxLength={40} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sp-total">Total credits of the program</Label>
            <Input id="sp-total" inputMode="numeric" value={draft.total_credits} onChange={(e) => setField("total_credits", e.target.value)} placeholder={`${computed} (computed)`} />
            <span className={cn("text-xs", declared !== null && declared !== computed ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
              Items add up to {computed} credits{declared !== null && declared !== computed ? `; declared ${declared}` : ""}.
            </span>
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3">
            <Label htmlFor="sp-notes">Notes (optional)</Label>
            <Textarea id="sp-notes" rows={2} maxLength={2000} value={draft.notes} onChange={(e) => setField("notes", e.target.value)} />
          </div>
        </div>
        {renamed && (
          <Notice tone="info">
            Changing the program code or version saves a new plan; {editing!.program_code} · {editing!.version} stays stored until you delete it.
          </Notice>
        )}

        {/* ── Semesters ── */}
        <div className="flex flex-col gap-4">
          {draft.semesters.map((s) => {
            const sum = s.items.reduce((n, i) => n + (toInt(i.credits) ?? 0), 0)
            const limit = toInt(s.credit_limit)
            const over = limit !== null && sum > limit
            const number = toInt(s.number)
            return (
              <section key={s.uid} className={cn("rounded-xl border bg-background/60", over ? "border-destructive/60" : "border-border")}>
                <header className="flex flex-wrap items-end gap-3 border-b border-border px-3 py-2.5">
                  <div className="flex w-20 flex-col gap-1">
                    <Label htmlFor={`sem-n-${s.uid}`} className="text-xs">Semester</Label>
                    <Input id={`sem-n-${s.uid}`} inputMode="numeric" value={s.number} onChange={(e) => setSemester(s.uid, (x) => ({ ...x, number: e.target.value }))} className="h-8" />
                  </div>
                  <div className="flex w-32 flex-col gap-1">
                    <Label htmlFor={`sem-l-${s.uid}`} className="text-xs">Credit limit</Label>
                    <Input id={`sem-l-${s.uid}`} inputMode="numeric" value={s.credit_limit} placeholder={`${sum} (sum)`} onChange={(e) => setSemester(s.uid, (x) => ({ ...x, credit_limit: e.target.value }))} className="h-8" />
                  </div>
                  <span className={cn("pb-1.5 font-mono text-xs", over ? "font-semibold text-destructive" : "text-muted-foreground")}>
                    {sum} / {limit ?? sum} cr{over ? " · over the limit" : ""}
                  </span>
                  <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" disabled={draft.semesters.length <= 1} onClick={() => removeSemester(s.uid)}>
                    <Trash2 className="size-4" aria-hidden="true" /> <span className="hidden sm:inline">Remove semester</span>
                  </Button>
                </header>
                <ul className="divide-y divide-border">
                  {s.items.map((i) => (
                    <ItemEditor
                      key={i.uid}
                      item={i}
                      semester={number}
                      candidates={allItems.filter((o) => o.uid !== i.uid && o.name.trim())}
                      onChange={(change) => setItem(s.uid, i.uid, change)}
                      onRemove={s.items.length > 1 ? () => removeItem(s.uid, i.uid) : undefined}
                    />
                  ))}
                </ul>
                <div className="px-3 py-2">
                  <Button size="sm" variant="outline" disabled={s.items.length >= ITEMS_MAX} onClick={() => setSemester(s.uid, (x) => ({ ...x, items: [...x.items, emptyItem()] }))}>
                    <Plus className="size-4" aria-hidden="true" /> Add subject
                  </Button>
                </div>
              </section>
            )
          })}
          <Button
            variant="outline"
            className="self-start"
            disabled={draft.semesters.length >= SEMESTERS_MAX}
            onClick={() =>
              update((d) => ({
                ...d,
                semesters: [...d.semesters, emptySemester(Math.max(0, ...d.semesters.map((s) => toInt(s.number) ?? 0)) + 1)],
              }))
            }
          >
            <Plus className="size-4" aria-hidden="true" /> Add semester
          </Button>
        </div>
      </div>
    </Panel>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  className,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  maxLength?: number
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function ItemEditor({
  item,
  semester,
  candidates,
  onChange,
  onRemove,
}: {
  item: DraftItem
  semester: number | null
  candidates: (DraftItem & { semester: number | null })[]
  onChange: (change: (i: DraftItem) => DraftItem) => void
  onRemove?: () => void
}) {
  const [open, setOpen] = useState(item.prerequisites.length + item.corequisites.length > 0 || !!item.requirement)
  const nameOf = new Map(candidates.map((c) => [c.uid, c.name]))
  const preOptions = candidates.filter((c) => semester !== null && c.semester !== null && c.semester < semester && !item.prerequisites.includes(c.uid))
  const coOptions = candidates.filter((c) => semester !== null && c.semester !== null && c.semester <= semester && !item.corequisites.includes(c.uid))
  const reqCount = item.prerequisites.length + item.corequisites.length + (item.requirement ? 1 : 0)

  return (
    <li className="flex flex-col gap-2 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <Input
          aria-label="Subject name"
          placeholder="Subject name"
          value={item.name}
          maxLength={200}
          onChange={(e) => onChange((i) => ({ ...i, name: e.target.value }))}
          className="h-9 min-w-0 flex-1"
        />
        <Input
          aria-label="Credits"
          inputMode="numeric"
          value={item.credits}
          onChange={(e) => onChange((i) => ({ ...i, credits: e.target.value }))}
          className="h-9 w-16 text-center"
        />
        <span className="hidden pt-2 text-xs text-muted-foreground sm:inline">cr</span>
        <Button size="sm" variant="ghost" aria-label={`Remove ${item.name || "subject"}`} disabled={!onRemove} onClick={onRemove} className="size-9 shrink-0 p-0 text-muted-foreground hover:text-destructive">
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <select aria-label="Kind" className={SELECT_CLS} value={item.kind} onChange={(e) => onChange((i) => ({ ...i, kind: e.target.value as DraftItem["kind"] }))}>
          {KIND_OPTIONS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        <Input
          aria-label="Catalog code"
          placeholder={item.kind === "subject" ? "Catalog code (else matched by name)" : "Catalog code (optional)"}
          value={item.catalog_code}
          maxLength={40}
          onChange={(e) => onChange((i) => ({ ...i, catalog_code: e.target.value }))}
          className="h-9"
        />
        <Input aria-label="Category" placeholder="Category (optional)" value={item.category} maxLength={60} onChange={(e) => onChange((i) => ({ ...i, category: e.target.value }))} className="h-9" />
      </div>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-foreground">
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden="true" />
        Requirements{reqCount ? ` (${reqCount})` : ""}
      </button>
      {open && (
        <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-2.5">
          <RefPicker
            label="Prerequisites (earlier semesters)"
            selected={item.prerequisites}
            nameOf={nameOf}
            options={preOptions}
            onAdd={(u) => onChange((i) => ({ ...i, prerequisites: [...i.prerequisites, u] }))}
            onRemove={(u) => onChange((i) => ({ ...i, prerequisites: i.prerequisites.filter((x) => x !== u) }))}
          />
          <RefPicker
            label="Corequisites (same or earlier semester)"
            selected={item.corequisites}
            nameOf={nameOf}
            options={coOptions}
            onAdd={(u) => onChange((i) => ({ ...i, corequisites: [...i.corequisites, u] }))}
            onRemove={(u) => onChange((i) => ({ ...i, corequisites: i.corequisites.filter((x) => x !== u) }))}
          />
          <Input
            aria-label="Other requirement"
            placeholder="Other requirement, e.g. 60% of credits approved"
            value={item.requirement}
            maxLength={500}
            onChange={(e) => onChange((i) => ({ ...i, requirement: e.target.value }))}
            className="h-9 bg-background"
          />
        </div>
      )}
    </li>
  )
}

function RefPicker({
  label,
  selected,
  nameOf,
  options,
  onAdd,
  onRemove,
}: {
  label: string
  selected: string[]
  nameOf: Map<string, string>
  options: (DraftItem & { semester: number | null })[]
  onAdd: (uid: string) => void
  onRemove: (uid: string) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {selected.map((u) => (
          <span key={u} className="inline-flex items-center gap-1 rounded-full border border-border bg-background py-0.5 pl-2 pr-1 text-xs">
            {nameOf.get(u) || "(unnamed)"}
            <button type="button" aria-label={`Remove ${nameOf.get(u)}`} onClick={() => onRemove(u)} className="rounded-full p-0.5 hover:bg-muted">
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        {options.length > 0 && selected.length < 10 && (
          <select
            aria-label={`Add to ${label}`}
            className="h-7 rounded-md border border-border bg-background px-1.5 text-xs"
            value=""
            onChange={(e) => e.target.value && onAdd(e.target.value)}
          >
            <option value="">Add…</option>
            {options.map((o) => (
              <option key={o.uid} value={o.uid}>
                {o.name} · sem. {o.semester}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  )
}

function ReportView({ report }: { report: CurriculumImportReport }) {
  const gaps = [...report.unmatched.map((u) => ({ ...u, why: "not in the catalog" })), ...report.ambiguous.map((u) => ({ ...u, why: "several catalog subjects share this name" }))]
  return (
    <Notice tone="success" className="flex-col gap-1.5">
      <span className="flex items-center gap-2 font-semibold">
        <Check size={16} aria-hidden="true" className="text-chart-3" />
        Saved {report.curriculum.program_name} · {report.curriculum.version}: {report.items} items, {report.matched} matched to the catalog.
      </span>
      {report.declared_total !== null && report.declared_total !== report.computed_total && (
        <span className="text-xs">
          Declared total {report.declared_total} credits; items add up to {report.computed_total}.
        </span>
      )}
      {gaps.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer">{gaps.length} required subjects without a catalog match (stored anyway)</summary>
          <ul className="mt-1 list-disc pl-5">
            {gaps.map((g, n) => (
              <li key={n}>
                Semester {g.semester}: {g.name}
                {g.catalog_code ? ` (${g.catalog_code})` : ""} — {g.why}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Notice>
  )
}
