## Context

See proposal.md. The visual reference is the landing hero (`components/landing/schedule-drop.tsx`) and the auth week preview (`components/auth/week-preview.tsx`): a 6-column week with thin grid lines, blocks tinted with `color-mix(in oklab, var(--chart-N) 22%, var(--card))` and a 3px left border in the same color, mono labels for days/hours/codes, mono eyebrow with a small square, `font-extrabold tracking-tight` headings with a primary second line.

## Decisions

**1. Fit-to-viewport only where content is bounded, and only on `lg+`.** Workspaces (generator, results, courses) use `AppShell fit`: `main` is `lg:h-[calc(100dvh-3.5rem)]` with `min-h-0` flex children, and long lists scroll inside their panel. Below `lg` the page scrolls normally: nested scroll regions on a phone fight the page scroll. List pages (saved, shared, users, profile, settings) keep normal document flow; they fit on one screen when short and grow when long.

**2. The week is the primary control.** Free time is edited on the same Mon–Sat grid the results use. Cells are `<button aria-pressed>` so keyboard and screen readers keep working; drag-to-paint is a pointer shortcut on top (pointerdown decides block/unblock, pointerenter applies it), not the only way. Day headers toggle the whole day. Rows are 7–18, the same 12 rows as `create_freetime_matrix` and the results grid; an old draft holding 19 is still sent and still ignored by the backend.

**3. Merge runs, not hours.** The results grid places one block per run of consecutive identical cells in a column (`grid-row: start / span n`). The backend matrix is unchanged; this is presentation only.

**4. Stable colors across options.** Course colors come from the order subjects first appear across all generated options, not their index inside one option, so "Calculus" keeps its color while paging and in the thumbnails. Five chart slots, then cycle.

**5. One primary action per screen.** Generator: "Generate schedules". Results: "Save". Courses: "New course". Everything else is outline/ghost; icon-only buttons have `aria-label` and a `title`.

**6. Theme tokens only.** No hex values in components (the Excel export keeps its own fixed palette, since it leaves the app). Light, dark, high-contrast and the accent-color setting keep working.

**7. No new UI primitives in `components/ui/`.** The account menu composes `@radix-ui/react-dropdown-menu` directly in the navbar.

## Risks / Trade-offs

- [Very small laptop heights (< 640px) squeeze the fit layouts] → Grid rows have a minimum height and the grid region falls back to `overflow-auto`.
- [6 columns on a 360px phone are narrow] → Short day names, two-line clamp for course names, 44px rows; full details live in the legend below the grid.
- [Google Fonts download at build time] → Standard `next/font` behavior; the font is self-hosted in the build output afterwards. Fallback stack is system sans, never serif.
