## Why

On a phone (~360px wide) the week views are hard to read. The owner reported it with screenshots:

1. **Results** (`ScheduleDisplay`): every class shows only a 2–3 letter abbreviation ("CV") in tiny type, with no time, room or professor. The grid always draws 7:00–18:00 and Mon–Sat, so a schedule with classes only on Tue/Thu 13–15 spends most of the screen on empty rows and empty columns. Tapping a class only highlights it; the details are in the legend further down the page.
2. **Free time** (`FreeTimeGrid`): day and hour labels are 10–11px.
3. **Landing demo** (`ScheduleDrop`): block labels are truncated to "Ph…", "Mi…".

## What Changes

- **Results week grid**
  - Rows cover only the hours the option uses (first class start → last class end), on every screen size. Empty schedules keep the full 7–18 range.
  - Below `sm`, columns for days without classes are hidden, so the remaining days get the width.
  - Class blocks are CSS container-query containers: what they show depends on their own width. Narrow → abbreviation + compact time ("13–15"); medium → full subject name (wrapped, up to 3 lines) + time; wide → plus room.
  - Larger text on mobile (labels 12px, block titles 12–13px) and taller rows.
  - Tapping a class below `lg` (where the legend is not beside the grid) opens a details dialog: subject, code, professor and every session with day, time and room, the tapped session marked. On `lg+` tapping keeps the current highlight behavior.
- **Free time grid**: 12px day/hour labels on mobile.
- **Landing demo**: narrow blocks show the course code split over two lines ("PHYS" / "101") instead of a truncated name; wide blocks keep name + code.
- Out of scope: backend, API, saved data, Excel export, desktop layout beyond the row trimming.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. Presentation only; requests and payloads are unchanged. `.openspec.yaml` sets `skip_specs: true`.

## Impact

- Frontend only: `components/schedule-display.tsx`, `components/free-time-grid.tsx`, `components/landing/schedule-drop.tsx`, `lib/schedule.ts` (small helpers).
- No new dependencies (Tailwind v4 has container queries built in; the dialog reuses `components/ui/dialog`).
