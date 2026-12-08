"use client"

import { useEffect, useMemo, useState } from "react"
import { AlertCircle, Check, Loader, Plus, Search, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Notice } from "@/components/app/panel"
import { CatalogSubjectSearch, type PickedSubject } from "@/components/catalog-subject-search"
import { getErrorMessage } from "@/lib/api-client"
import { foldText } from "@/lib/text"
import { cn } from "@/lib/utils"
import {
  clearMyCurriculum,
  EXTRA_MAX,
  fetchCurricula,
  fetchCurriculum,
  fetchMyCurriculum,
  saveMyCurriculum,
  type Curriculum,
  type CurriculumItem,
  type CurriculumSummary,
  type ExtraSubject,
} from "@/lib/curricula"

const SELECT_CLS = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
const KIND_LABEL: Record<CurriculumItem["kind"], string | null> = { subject: null, elective: "Elective", emphasis: "Emphasis" }

const planId = (p: { program_code: string; version: string }) => `${p.program_code}\u0000${p.version}`
const extrasKey = (list: ExtraSubject[]) => JSON.stringify(list.map((e) => [e.catalog_code, e.slot_key]))

/**
 * The user's study plan, saved to their profile (openspec add-profile-curriculum):
 * choose a plan, mark passed items and see credit progress. Elective and emphasis
 * slots can name the subject taken, and passed subjects outside the plan can be
 * added (openspec study-plan-admin-and-passed-subjects).
 */
export function StudyPlan() {
  const [plans, setPlans] = useState<CurriculumSummary[] | null>(null)
  const [selected, setSelected] = useState("") // planId of the chosen plan
  const [planQuery, setPlanQuery] = useState("") // narrows the plan options
  const [saved, setSaved] = useState<{ id: string; passed: string[]; extras: string } | null>(null)
  const [extras, setExtras] = useState<ExtraSubject[]>([])
  const [pickingSlot, setPickingSlot] = useState<string | null>(null) // slot key whose subject is being chosen
  const [unavailable, setUnavailable] = useState<string | null>(null) // chosen plan no longer stored
  const [plan, setPlan] = useState<Curriculum | null>(null)
  const [passed, setPassed] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  // Stored plans and the user's choice
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([fetchCurricula(controller.signal), fetchMyCurriculum(controller.signal)])
      .then(([all, mine]) => {
        setPlans(all)
        if (mine) {
          const id = planId(mine)
          if (mine.available) {
            setSelected(id)
            setPassed(new Set(mine.passed_keys))
            setExtras(mine.extra_subjects ?? [])
            setSaved({ id, passed: mine.passed_keys, extras: extrasKey(mine.extra_subjects ?? []) })
          } else {
            setUnavailable(`${mine.program_code} ${mine.version}`)
            setLoading(false)
          }
        } else {
          setLoading(false)
        }
      })
      .catch((e) => {
        if (controller.signal.aborted) return
        setError(getErrorMessage(e, "Couldn't load the study plans."))
        setLoading(false)
      })
    return () => controller.abort()
  }, [])

  // The chosen plan in full
  useEffect(() => {
    if (!selected) return
    const [code, version] = selected.split("\u0000")
    const controller = new AbortController()
    fetchCurriculum(code, version, controller.signal)
      .then((p) => {
        setPlan(p)
        setError("")
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(getErrorMessage(e, "Couldn't load the study plan."))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [selected])

  // Every word must appear in the plan's name, code or version (accents ignored); the chosen plan always stays listed
  const planOptions = useMemo(() => {
    const words = foldText(planQuery).split(/\s+/).filter(Boolean)
    if (!plans || words.length === 0) return plans ?? []
    return plans.filter((p) => {
      if (planId(p) === selected) return true
      const haystack = foldText(`${p.program_name} ${p.program_code} ${p.version}`)
      return words.every((w) => haystack.includes(w))
    })
  }, [plans, planQuery, selected])
  const planMatches = planOptions.filter((p) => planId(p) !== selected).length

  const items = useMemo(() => plan?.semesters.flatMap((s) => s.items) ?? [], [plan])
  const validKeys = useMemo(() => new Set(items.map((i) => i.key)), [items])
  const passedInPlan = [...passed].filter((k) => validKeys.has(k))
  const total = items.reduce((n, i) => n + i.credits, 0)
  const done = items.filter((i) => passed.has(i.key)).reduce((n, i) => n + i.credits, 0)
  const planCodes = useMemo(() => items.flatMap((i) => (i.catalog_code ? [i.catalog_code] : [])), [items])
  const slots = useMemo(() => items.filter((i) => i.kind !== "subject"), [items])
  const bySlot = new Map(extras.filter((e) => e.slot_key).map((e) => [e.slot_key as string, e]))
  const dirty =
    !!plan &&
    (saved?.id !== selected ||
      passedInPlan.length !== saved.passed.length ||
      passedInPlan.some((k) => !saved.passed.includes(k)) ||
      extrasKey(extras) !== saved.extras)

  const choose = (id: string) => {
    setSuccess("")
    setPlan(null)
    setSelected(id)
    if (id) setLoading(true)
  }

  const toggle = (key: string) => {
    setSuccess("")
    setPassed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  /** Records a passed subject outside the plan, optionally filling a slot (which then counts as passed). */
  const addExtra = (subject: PickedSubject, slotKey: string | null) => {
    setSuccess("")
    setExtras((prev) => {
      const rest = prev
        .filter((e) => e.catalog_code !== subject.catalog_code)
        .map((e) => (slotKey && e.slot_key === slotKey ? { ...e, slot_key: null } : e))
      return rest.length >= EXTRA_MAX ? prev : [...rest, { ...subject, slot_key: slotKey }]
    })
    if (slotKey) setPassed((prev) => new Set(prev).add(slotKey))
    setPickingSlot(null)
  }

  const setExtraSlot = (code: string, slotKey: string | null) => {
    setSuccess("")
    setExtras((prev) =>
      prev.map((e) =>
        e.catalog_code === code ? { ...e, slot_key: slotKey } : slotKey && e.slot_key === slotKey ? { ...e, slot_key: null } : e,
      ),
    )
    if (slotKey) setPassed((prev) => new Set(prev).add(slotKey))
  }

  const removeExtra = (code: string) => {
    setSuccess("")
    setExtras((prev) => prev.filter((e) => e.catalog_code !== code))
  }

  const save = async () => {
    if (!plan) return
    setSaving(true)
    setError("")
    try {
      const result = await saveMyCurriculum(plan.program_code, plan.version, passedInPlan, extras)
      setSaved({ id: planId(result), passed: result.passed_keys, extras: extrasKey(result.extra_subjects) })
      setPassed(new Set(result.passed_keys))
      setExtras(result.extra_subjects)
      setUnavailable(null)
      setSuccess("Study plan saved to your profile.")
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't save your study plan."))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!confirm("Remove the study plan and passed subjects from your profile?")) return
    setSaving(true)
    setError("")
    try {
      await clearMyCurriculum()
      setSaved(null)
      setSelected("")
      setPlan(null)
      setPassed(new Set())
      setExtras([])
      setUnavailable(null)
      setSuccess("Study plan removed from your profile.")
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't remove your study plan."))
    } finally {
      setSaving(false)
    }
  }

  const nameOf = new Map(items.map((i) => [i.id, i]))

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </Notice>
      )}
      {success && (
        <Notice tone="success">
          <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-chart-3" />
          {success}
        </Notice>
      )}
      {unavailable && (
        <Notice>
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          Your saved plan ({unavailable}) is no longer available. Choose another one.
        </Notice>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sp-plan">Study plan</Label>
        {plans && plans.length > 1 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={planQuery}
              onChange={(e) => setPlanQuery(e.target.value)}
              placeholder="Search by program, code or version…"
              aria-label="Search study plans"
              aria-controls="sp-plan"
              disabled={saving}
              className="pl-8"
            />
          </div>
        )}
        <select
          id="sp-plan"
          className={SELECT_CLS}
          value={selected}
          disabled={plans === null || saving}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">
            {plans && plans.length === 0
              ? "No study plans loaded yet"
              : planQuery.trim() && planMatches === 0
                ? "No plans match your search"
                : planQuery.trim()
                  ? `Choose your plan… (${planMatches} match${planMatches === 1 ? "" : "es"})`
                  : "Choose your plan…"}
          </option>
          {planOptions.map((p) => (
            <option key={planId(p)} value={planId(p)}>
              {p.program_name} · {p.version}
            </option>
          ))}
        </select>
        <p className="hidden text-xs text-muted-foreground sm:block">
          Saved to your account, so it follows you on any device. Only the subjects you mark as passed are stored, never grades.
        </p>
      </div>

      {loading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader size={14} className="animate-spin" aria-hidden="true" /> Loading…
        </p>
      )}

      {plan && !loading && (
        <>
          <div className="rounded-xl border border-border bg-background/60 p-3">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold">
                {done} / {total} credits passed
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {total > 0 ? Math.round((done / total) * 100) : 0}%
              </span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Credits passed"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={done}
            >
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
            </div>
            {plan.total_credits !== null && plan.total_credits !== total && (
              <p className="mt-2 text-xs text-muted-foreground">The plan document declares {plan.total_credits} credits.</p>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {plan.semesters.map((s) => {
              const semDone = s.items.filter((i) => passed.has(i.key)).reduce((n, i) => n + i.credits, 0)
              return (
                <section key={s.number} className="rounded-xl border border-border bg-background/60" aria-label={`Semester ${s.number}`}>
                  <header className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2">
                    <h3 className="text-sm font-semibold">Semester {s.number}</h3>
                    <span className="font-mono text-xs text-muted-foreground">
                      {semDone}/{s.credits} cr · max {s.credit_limit}
                    </span>
                  </header>
                  <ul className="divide-y divide-border">
                    {s.items.map((i) => {
                      const checked = passed.has(i.key)
                      const missing = i.prerequisites.filter((p) => {
                        const item = nameOf.get(p.id)
                        return item ? !passed.has(item.key) : false
                      })
                      return (
                        <li key={i.id} className="hover:bg-muted/50">
                          <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 shrink-0 accent-primary"
                              checked={checked}
                              onChange={() => toggle(i.key)}
                            />
                            <span className="min-w-0 flex-1">
                              <span className={cn("text-sm", checked && "text-muted-foreground line-through")}>{i.name}</span>
                              {KIND_LABEL[i.kind] && (
                                <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
                                  {KIND_LABEL[i.kind]}
                                </span>
                              )}
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {[i.catalog_code, i.category].filter(Boolean).join(" · ")}
                              </span>
                              {i.prerequisites.length > 0 && (
                                <span className={cn("block text-xs", missing.length > 0 && !checked ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                                  Requires {i.prerequisites.map((p) => p.name).join(", ")}
                                </span>
                              )}
                              {i.corequisites.length > 0 && (
                                <span className="block text-xs text-muted-foreground">
                                  Together with {i.corequisites.map((p) => p.name).join(", ")}
                                </span>
                              )}
                              {i.requirement && <span className="block text-xs text-muted-foreground">{i.requirement}</span>}
                            </span>
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">{i.credits} cr</span>
                          </label>
                          {i.kind !== "subject" && (
                            <SlotSubject
                              slotKey={i.key}
                              taken={bySlot.get(i.key) ?? null}
                              picking={pickingSlot === i.key}
                              exclude={[...planCodes, ...extras.map((e) => e.catalog_code)]}
                              onStart={() => setPickingSlot(i.key)}
                              onCancel={() => setPickingSlot(null)}
                              onPick={(sub) => addExtra(sub, i.key)}
                              onClear={() => setExtraSlot(bySlot.get(i.key)!.catalog_code, null)}
                            />
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>

          <section className="rounded-xl border border-border bg-background/60 p-3" aria-labelledby="sp-extra-title">
            <h3 id="sp-extra-title" className="text-sm font-semibold">
              Other passed subjects
            </h3>
            <p className="mb-2 text-xs text-muted-foreground">
              Subjects you passed that this plan does not list (for example from another plan version). Assign one to an
              elective or emphasis slot to count its credits. They are never recommended to you again.
            </p>
            <CatalogSubjectSearch
              id="sp-extra"
              placeholder="Search a subject you passed…"
              exclude={[...planCodes, ...extras.map((e) => e.catalog_code)]}
              disabled={extras.length >= EXTRA_MAX}
              onPick={(sub) => addExtra(sub, null)}
            />
            {extras.length > 0 && (
              <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                {extras.map((e) => (
                  <li key={e.catalog_code} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {e.name} <span className="font-mono text-xs text-muted-foreground">{e.catalog_code}</span>
                    </span>
                    {slots.length > 0 && (
                      <select
                        aria-label={`Slot filled by ${e.name}`}
                        className="h-8 max-w-[14rem] rounded-md border border-border bg-background px-1.5 text-xs"
                        value={e.slot_key && slots.some((sl) => sl.key === e.slot_key) ? e.slot_key : ""}
                        onChange={(ev) => setExtraSlot(e.catalog_code, ev.target.value || null)}
                      >
                        <option value="">No slot</option>
                        {slots.map((sl) => (
                          <option key={sl.key} value={sl.key}>
                            {sl.name} · sem. {plan.semesters.find((sem) => sem.items.some((it) => it.key === sl.key))?.number}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${e.name}`}
                      onClick={() => removeExtra(e.catalog_code)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={!plan || !dirty || saving} className="font-semibold">
          {saving ? (
            <>
              <Loader size={16} className="mr-2 animate-spin" /> Saving…
            </>
          ) : saved && !dirty ? (
            "Saved"
          ) : (
            "Save study plan"
          )}
        </Button>
        {(saved || unavailable) && (
          <Button variant="ghost" onClick={remove} disabled={saving} className="text-destructive hover:text-destructive">
            <Trash2 className="size-4" aria-hidden="true" /> Remove from profile
          </Button>
        )}
      </div>
    </div>
  )
}

/** The subject taken for an elective or emphasis slot, or a control to choose it. */
function SlotSubject({
  slotKey,
  taken,
  picking,
  exclude,
  onStart,
  onCancel,
  onPick,
  onClear,
}: {
  slotKey: string
  taken: ExtraSubject | null
  picking: boolean
  exclude: string[]
  onStart: () => void
  onCancel: () => void
  onPick: (s: PickedSubject) => void
  onClear: () => void
}) {
  if (taken) {
    return (
      <div className="flex items-center gap-1.5 px-3 pb-2 pl-9 text-xs">
        <span className="min-w-0 truncate rounded bg-primary/10 px-1.5 py-0.5 text-primary">Taken: {taken.name}</span>
        <button
          type="button"
          aria-label={`Clear the subject of this slot (${taken.name})`}
          onClick={onClear}
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      </div>
    )
  }
  if (picking) {
    return (
      <div className="flex flex-col gap-1 px-3 pb-2 pl-9">
        <CatalogSubjectSearch id={`slot-${slotKey}`} placeholder="Which subject did you take?" exclude={exclude} onPick={onPick} />
        <button type="button" onClick={onCancel} className="self-start text-xs text-muted-foreground hover:underline">
          Cancel
        </button>
      </div>
    )
  }
  return (
    <div className="px-3 pb-2 pl-9">
      <button type="button" onClick={onStart} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
        <Plus className="size-3" aria-hidden="true" /> Choose the subject you took (optional)
      </button>
    </div>
  )
}
