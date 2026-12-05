"use client"

import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, Pencil } from "lucide-react"
import { AppShell, PageLoader } from "@/components/app/app-shell"
import { PageHeader } from "@/components/app/page-header"
import { Notice, Panel } from "@/components/app/panel"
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

function SourceTag({ source }: { source: ValueSource | null }) {
  if (!source) return null
  return (
    <span className="rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wide text-muted-foreground">
      {SOURCE_LABEL[source]}
    </span>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  )
}

export default function SubjectPage() {
  const params = useParams<{ id: string }>()
  const id = Number.parseInt(params.id, 10)
  const { user } = useAuth()
  const validId = Number.isInteger(id) && id >= 1
  const [subject, setSubject] = useState<SubjectDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const error = validId ? loadError : "This subject doesn't exist."

  useEffect(() => {
    if (!validId) return
    const controller = new AbortController()
    fetchSubject(id, controller.signal)
      .then(setSubject)
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(getErrorMessage(e, "Couldn't load this subject."))
      })
    return () => controller.abort()
  }, [id, validId])

  return (
    <AppShell width="medium">
      <Link href="/explore" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Explore subjects
      </Link>
      {error && <Notice>{error}</Notice>}
      {!error && !subject && <PageLoader label="Loading subject…" />}
      {subject && (
        <>
          <PageHeader
            eyebrow={
              subject.catalog_codes && subject.catalog_codes.length > 0
                ? subject.catalog_codes.join(" · ")
                : subject.catalog_code ?? "Subject"
            }
            title={subject.name}
            description={subject.area ? subject.area.name ?? subject.area.code : undefined}
            actions={
              user?.role === "creator" && !editing ? (
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="size-4" aria-hidden="true" /> Edit description and keywords
                </Button>
              ) : undefined
            }
          />

          <Panel title="Overview">
            <dl className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3 sm:p-5">
              <Fact label="Credits">{subject.credits ?? <span className="text-muted-foreground">{UNKNOWN}</span>}</Fact>
              <Fact label="Area">
                {subject.area ? (
                  <Link className="text-primary underline-offset-4 hover:underline" href={`/explore?area=${encodeURIComponent(subject.area.code)}`}>
                    {subject.area.name ?? subject.area.code}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">{UNKNOWN}</span>
                )}
              </Fact>
              <Fact label="Attributes">
                {subject.attributes.length ? subject.attributes.join(" · ") : <span className="text-muted-foreground">{UNKNOWN}</span>}
              </Fact>
            </dl>
          </Panel>

          {editing ? (
            <CurationForm
              subject={subject}
              onCancel={() => setEditing(false)}
              onSaved={(next) => {
                setSubject(next)
                setEditing(false)
              }}
            />
          ) : (
            <>
              <Panel title="Description" actions={<SourceTag source={subject.description_source} />}>
                <p className={cn("whitespace-pre-line p-4 text-sm sm:p-5", !subject.description && "text-muted-foreground")}>
                  {subject.description ?? "No description has been published for this subject yet."}
                </p>
              </Panel>
              <Panel title="Keywords" meta={subject.keywords.length || undefined}>
                <div className="flex flex-wrap gap-2 p-4 sm:p-5">
                  {subject.keywords.length === 0 && <p className="text-sm text-muted-foreground">No keywords yet.</p>}
                  {subject.keywords.map((k) => (
                    <span
                      key={k.keyword}
                      title={SOURCE_LABEL[k.source]}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs",
                        k.source === "suggested" ? "border-dashed border-border text-muted-foreground" : "border-primary/30 bg-primary/10 text-foreground",
                      )}
                    >
                      {k.keyword}
                    </span>
                  ))}
                </div>
              </Panel>
            </>
          )}

          <Panel title="Prerequisites" description="Shown for information only: they never block choosing this subject or generating schedules.">
            <div className="flex flex-col gap-2 p-4 text-sm sm:p-5">
              {!subject.prerequisites && <p className="text-muted-foreground">None published.</p>}
              {subject.prerequisites?.text && <p>{subject.prerequisites.text}</p>}
              {subject.prerequisites && subject.prerequisites.links.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {subject.prerequisites.links.map((l) => (
                    <li key={l.subject_id}>
                      <Link href={`/subjects/${l.subject_id}`} className="text-primary underline-offset-4 hover:underline">
                        {l.name}
                        {l.catalog_code && <span className="ml-1 font-mono text-xs text-muted-foreground">{l.catalog_code}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </>
      )}
    </AppShell>
  )
}

function CurationForm({
  subject,
  onCancel,
  onSaved,
}: {
  subject: SubjectDetail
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
    <Panel title="Edit description and keywords" description="Your edits are kept when a new catalog is published.">
      <form onSubmit={submit} className="flex flex-col gap-4 p-4 sm:p-5">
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
          <p className="text-xs text-muted-foreground">Leave empty to use the catalog description.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="keywords">Keywords</Label>
          <Input id="keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="data, statistics, programming" />
          <p className={cn("text-xs", tooMany || tooLong ? "text-destructive" : "text-muted-foreground")}>
            {tooMany
              ? `At most ${KEYWORDS_MAX} keywords.`
              : tooLong
                ? `"${tooLong.slice(0, 20)}…" is longer than ${KEYWORD_MAX} characters.`
                : `Separate with commas · ${list.length}/${KEYWORDS_MAX}`}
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
    </Panel>
  )
}
