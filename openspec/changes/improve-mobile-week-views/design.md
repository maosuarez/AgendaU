## Context

Results, free-time and landing week grids were designed desktop-first. On a 360px phone a Mon–Sat column is ~45px wide, which only fits an abbreviation.

## Decisions

- **Trim rows to the used hour range (all sizes).** A 12-row grid where only 2 rows are used wastes space on desktop too. The hour labels make the range obvious. Alternative (keep full range, shrink empty rows) was rejected: it needs per-row sizing and still shows empty rows.
- **Hide empty days only below `sm`.** On wider screens seeing the free days is useful and there is room. Detected with `matchMedia` through `useSyncExternalStore` (server snapshot = wide, so SSR/first paint matches desktop; the results view is client-only anyway).
- **Container queries instead of breakpoints for block content.** A block's width depends on the number of visible days, not on the viewport. `@container` on each block lets 2-day and 6-day schedules on the same phone pick the right label.
- **Details dialog below `lg` only.** On `lg+` the legend with code/professor/rooms sits next to the grid, so highlight is enough. Below `lg` the legend is below the fold; a dialog shows the info where the user tapped. Uses the existing `ui/dialog` (no new primitive). The tap also selects the subject so the highlight state stays consistent when the dialog closes.
- **Landing code split.** Splitting "PHYS101" into letters and digits fits a ~30px block without truncation; abbreviating names ("P I") was less informative.

## Risks

- Very long subject names in medium-width blocks: clamped to 3 lines with `break-words`; the dialog shows the full name.
