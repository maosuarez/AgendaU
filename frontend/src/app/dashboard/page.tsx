"use client"

import { AppShell } from "@/components/app/app-shell"
import { ScheduleGenerator } from "@/components/schedule-generator"

export default function DashboardPage() {
  return (
    <AppShell fit>
      <ScheduleGenerator />
    </AppShell>
  )
}
