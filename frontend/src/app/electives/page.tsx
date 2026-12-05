"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { AppShell, PageLoader } from "@/components/app/app-shell"

/** Redirects the legacy /electives route into the unified Explore & Electives view. */
export default function ElectivesRedirectPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace("/explore?mode=electives")
  }, [router])

  return (
    <AppShell>
      <PageLoader label="Opening electives…" />
    </AppShell>
  )
}
