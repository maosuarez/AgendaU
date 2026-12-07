"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { AppShell } from "@/components/app/app-shell"
import { SubjectDetailView } from "@/components/subject-detail"

/** Deep link to a subject. In the app, subjects open in `SubjectDialog` instead. */
export default function SubjectPage() {
  const params = useParams<{ id: string }>()
  const id = Number.parseInt(params.id, 10)

  return (
    <AppShell width="medium">
      <Link href="/explore" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Explore subjects
      </Link>
      <SubjectDetailView id={id} variant="page" />
    </AppShell>
  )
}
