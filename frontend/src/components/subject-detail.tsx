"use client"

import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, ExternalLink, Pencil } from "lucide-react"
import { PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
import { AppDialog } from "@/components/app/app-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/app/auth-context"
import { getErrorMessage } from "@/lib/api-client"
import {
  DESCRIPTION_MAX,
  fetchSubject,
  KEYWORD_MAX,
  KEYWORDS_MAX,
  saveCuration,
  SOURCE_LABEL,
  type SubjectDetail,
  type ValueSource,
} from "@/lib/subjects"
import { cn } from "@/lib/utils"

const UNKNOWN = "Not available"

type Variant = "page" | "dialog"

function SourceTag({ source }: { source: ValueSource | null }) {
  if (!source) return null
  return (
    <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wide text-muted-foreground">
      {SOURCE_LABEL[source]}
    </span>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-foreground">{children}</dd>
    </div>
  )
}

/** A Panel on the page; a flat titled block inside a dialog (no cards inside a sheet). */
function Section({
  variant,
  title,
  meta,
  actions,
  note,
  children,
}: {
  variant: Variant
  title: string
  meta?: ReactNode
  actions?: ReactNode
  /** Short note shown under the title (also on phones). */
  note?: string
  children: ReactNode
}) {
  if (variant === "page") {
    return (
      <Panel title={title} meta={meta} actions={actions}>
        {note && <p className="px-4 pt-3 text-xs text-muted-foreground sm:px-5">{note}</p>}
        <div className="p-4 sm:p-5">{children}</div>
      </Panel>
    )
  }
  return (
    <section className="flex flex-col gap-2 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-baseline gap-2 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">
          {title}
          {meta && <span>{meta}</span>}
        </h3>
        {actions}
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {children}
    </section>
  )
}

function codesOf(subject: SubjectDetail): string | null {
  if (subject.catalog_codes && subject.catalog_codes.length > 0) return subject.catalog_codes.join(" · ")
  return subject.catalog_code ?? null
}

/**
 * Loads and shows one subject: overview, description, keywords and prerequisites, plus the
 * creator's curation form. Hosted by the `/subjects/[id]` page and by `SubjectDialog`.
 */
export function SubjectDetailView({
  id,
  variant,
  onOpenSubject,
  onLoaded,
}: {
  id: number
  variant: Variant
  /** Dialog: open a prerequisite in place instead of navigating. */
  onOpenSubject?: (id: number, name: string) => void
  onLoaded?: (subject: SubjectDetail) => void
}) {
  const { user } = useAuth()
  const validId = Number.isInteger(id) && id >= 1
  const [state, setState] = useState<{ id: number; subject: SubjectDetail | null; error: string | null }>({
    id,
    subject: null,
    error: null,
  })
  const [editing, setEditing] = useState(false)
  // A new id starts from a clean slate (render-time reset, no effect needed)
  if (state.id !== id) {
    setState({ id, subject: null, error: null })
    setEditing(false)
  }
  const subject = state.subject
  const error = validId ? state.error : "This subject doesn't exist."

  useEffect(() => {
    if (!validId) return
    const controller = new AbortController()
    fetchSubject(id, controller.signal)
      .then((s) => {
        setState({ id, subject: s, error: null })
        onLoaded?.(s)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setState({ id, subject: null, error: getErrorMessage(e, "Couldn't load this subject.") })
      })
    return () => controller.abort()
    // onLoaded is a callback from the host; reloading on its identity would refetch every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, validId])

  if (error) return <Notice>{error}</Notice>
  if (!subject) return <PageLoader label="Loading subject…" />

  const canEdit = user?.role === "creator" && !editing
  const editButton = canEdit ? (
    <Button variant="outline" size="sm" onClick={() => setEditing(true)} className="gap-1.5">
      <Pencil className="size-4" aria-hidden="true" />
      <span className="sm:hidden">Edit</span>
      <span className="hidden sm:inline">Edit description and keywords</span>
    </Button>
  ) : undefined

  const areaLabel = subject.area ? subject.area.name ?? subject.area.code : null

  return (
    <div className={cn("flex flex-col", variant === "page" ? "gap-5" : "gap-4")}>
      {variant === "page" && (
        <PageHeader
          eyebrow={codesOf(subject) ?? "Subject"}
          title={subject.name}
          description={areaLabel ?? undefined}
          actions={editButton}
        />
      )}

      <Section variant={variant} title="Overview" actions={variant === "dialog" ? editButton : undefined}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Fact label="Credits">{subject.credits ?? <span className="text-muted-foreground">{UNKNOWN}</span>}</Fact>
          <Fact label="Area">
            {subject.area ? (
              variant === "page" ? (
                <Link className="text-primary underline-offset-4 hover:underline" href={`/explore?area=${encodeURIComponent(subject.area.code)}`}>
                  {areaLabel}
                </Link>
              ) : (
                areaLabel
              )
            ) : (
              <span className="text-muted-foreground">{UNKNOWN}</span>
            )}
          </Fact>
          <div className="col-span-2 sm:col-span-1">
            <Fact label="Attributes">
              {subject.attributes.length ? subject.attributes.join(" · ") : <span className="text-muted-foreground">{UNKNOWN}</span>}
            </Fact>
          </div>
        </dl>
      </Section>

      {editing ? (
        <CurationForm
          subject={subject}
          variant={variant}
          onCancel={() => setEditing(false)}
          onSaved={(next) => {
            setState({ id, subject: next, error: null })
            setEditing(false)
          }}
        />
      ) : (
        <>
          <Section variant={variant} title="Description" actions={<SourceTag source={subject.description_source} />}>
            <p className={cn("whitespace-pre-line break-words text-sm", !subject.description && "text-muted-foreground")}>
              {subject.description ?? "No description published yet."}
            </p>
          </Section>
          <Section variant={variant} title="Keywords" meta={subject.keywords.length || undefined}>
            <div className="flex flex-wrap gap-2">
              {subject.keywords.length === 0 && <p className="text-sm text-muted-foreground">No keywords yet.</p>}
              {subject.keywords.map((k) => (
                <span
                  key={k.keyword}
                  title={SOURCE_LABEL[k.source]}
                  className={cn(
                    "max-w-full truncate rounded-full border px-2.5 py-1 text-xs",
                    k.source === "suggested" ? "border-dashed border-border text-muted-foreground" : "border-primary/30 bg-primary/10 text-foreground",
                  )}
                >
                  {k.keyword}
                </span>
              ))}
            </div>
          </Section>
        </>
      )}

      <Section variant={variant} title="Prerequisites" note="For information only: they never block choosing this subject.">
        <div className="flex flex-col gap-2 text-sm">
          {!subject.prerequisites && <p className="text-muted-foreground">None published.</p>}
          {subject.prerequisites?.text && <p className="break-words">{subject.prerequisites.text}</p>}
          {subject.prerequisites && subject.prerequisites.links.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {subject.prerequisites.links.map((l) => {
                const label = (
                  <>
                    <span className="truncate">{l.name}</span>
                    {l.catalog_code && <span className="shrink-0 font-mono text-xs text-muted-foreground">{l.catalog_code}</span>}
                  </>
                )
                const cls =
                  "inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                return (
                  <li key={l.subject_id} className="min-w-0 max-w-full">
                    {onOpenSubject ? (
                      <button type="button" onClick={() => onOpenSubject(l.subject_id, l.name)} className={cls}>
                        {label}
                      </button>
                    ) : (
                      <Link href={`/subjects/${l.subject_id}`} className={cls}>
                        {label}
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Section>
    </div>
  )
}

function CurationForm({
  subject,
  variant,
  onCancel,
  onSaved,
}: {
  subject: SubjectDetail
  variant: Variant
  onCancel: () => void
  onSaved: (s: SubjectDetail) => void
}) {
  const [description, setDescription] = useState(subject.description_source === "manual" ? subject.description ?? "" : "")
  const [keywords, setKeywords] = useState(subject.keywords.map((k) => k.keyword).join(", "))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const list = keywords.split(",").map((k) => k.trim()).filter(Boolean)
  const tooMany = list.length > KEYWORDS_MAX
  const tooLong = list.find((k) => k.length > KEYWORD_MAX)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (tooMany || tooLong) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await saveCuration(subject.id, { description: description.trim() || null, keywords: list }))
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save your changes."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section variant={variant} title="Edit description and keywords" note="Kept when a new catalog is published.">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            rows={6}
            maxLength={DESCRIPTION_MAX}
            value={description}
            placeholder={subject.description ?? "Describe what students learn in this subject."}
            onChange={(e) => setDescription(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Empty = catalog description.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="keywords">Keywords</Label>
          <Input id="keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="data, statistics, programming" />
          <p className={cn("text-xs", tooMany || tooLong ? "text-destructive" : "text-muted-foreground")}>
            {tooMany
              ? `At most ${KEYWORDS_MAX} keywords.`
              : tooLong
                ? `"${tooLong.slice(0, 20)}…" is longer than ${KEYWORD_MAX} characters.`
                : `Comma-separated · ${list.length}/${KEYWORDS_MAX}`}
          </p>
        </div>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || tooMany || Boolean(tooLong)}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Section>
  )
}

/**
 * Subject details in a dialog, so opening a subject never loses the place in the list.
 * Prerequisites open inside the same dialog; "Back" returns to the previous subject.
 * Controlled by `subject` (null = closed).
 */
export function SubjectDialog({
  subject,
  onClose,
}: {
  subject: { id: number; name: string } | null
  onClose: () => void
}) {
  // History inside the dialog: the subject that opened it, then any prerequisites followed
  const [stack, setStack] = useState<{ id: number; name: string }[]>(subject ? [subject] : [])
  const [openedWith, setOpenedWith] = useState(subject?.id ?? null)
  const [codes, setCodes] = useState<Record<number, string | null>>({})
  if ((subject?.id ?? null) !== openedWith) {
    setOpenedWith(subject?.id ?? null)
    setStack(subject ? [subject] : [])
  }
  const current = stack[stack.length - 1]

  return (
    <AppDialog
      open={subject !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={current?.name ?? "Subject"}
      description={current ? codes[current.id] ?? undefined : undefined}
      headerStart={
        stack.length > 1 ? (
          <button
            type="button"
            onClick={() => setStack((s) => s.slice(0, -1))}
            className="-ml-1.5 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Back to ${stack[stack.length - 2].name}`}
            title="Back"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        ) : undefined
      }
      headerActions={
        current ? (
          <Link
            href={`/subjects/${current.id}`}
            className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Open as a page"
            title="Open as a page"
          >
            <ExternalLink size={16} aria-hidden="true" />
          </Link>
        ) : undefined
      }
    >
      {current && (
        <SubjectDetailView
          key={current.id}
          id={current.id}
          variant="dialog"
          onOpenSubject={(id, name) => setStack((s) => [...s, { id, name }])}
          onLoaded={(s) => {
            setCodes((c) => ({ ...c, [s.id]: codesOf(s) }))
            // The opener may only know a short name; show the catalog's
            setStack((st) => st.map((x) => (x.id === s.id ? { ...x, name: s.name } : x)))
          }}
        />
      )}
    </AppDialog>
  )
}
