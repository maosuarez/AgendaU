## Why

The landing page and the login/signup pages tell the product's story with one visual language: a Mon–Sat week grid, class blocks tinted with the chart colors and a colored left border, mono eyebrows, big tight headings with a primary-colored second line. The internal views (generator, results, course management, saved/shared, profile, settings, users) still use the old generic cards and do not look like the same product.

They also waste the screen. The owner reported three concrete problems:

1. **Generator** (`/dashboard`): the "Generate schedule" button sits under the course list, below the fold. The page shows two half-empty cards and waits for the user to scroll. Free hours are a long list of 72 buttons grouped by day instead of a week.
2. **Course management** (`/courses`): each course is a tall card with full-width Edit/Delete buttons, so only ~3 fit on screen; the detail panel sits below the fold.
3. **Results**: the week grid is taller than the screen, nine buttons crowd the header, every hour of a class is drawn as a separate block, and there is no way to see all options at once. Mobile was never considered.

On top of that, the `Geist` font declared in `globals.css` is never loaded, so every page falls back to the browser's serif font.

## What Changes

- **Load Geist and Geist Mono** with `next/font/google`, so every page uses the intended type.
- **Shared app building blocks** in `frontend/src/components/app/`: `AppShell` (navbar + protected route + main; a `fit` mode makes the page exactly one viewport tall on `lg+` and moves scrolling into the panels), `PageHeader` (mono eyebrow, extrabold title with optional primary accent line, actions slot), `Panel`, `MiniWeek` (a small Mon–Sat matrix thumbnail) and `EmptyState`.
- **Navbar**: a "Generate" link for the dashboard, primary links (Generate, Saved, Shared, Courses, Users) and an account menu (Profile, Settings, Log out) instead of nine buttons in a row.
- **Generator**: one-viewport workspace. Left panel: course list scrolls inside the panel, the "Generate" button is always visible in the panel footer (a sticky bottom bar on mobile). Right panel: free time as a real week grid (Mon–Sat × 7–18). The old list offered 8–19, but the backend only reads hours 7–18 (`hour - 7` into the 12-row matrix): blocking 19h did nothing and 7h could not be blocked. The grid now offers exactly the hours the backend uses. Click or drag to block hours, click a day header to block the whole day, "Clear" resets. Each course gets its chart color. The request payload shape does not change.
- **Results**: one-viewport view. Compact toolbar (Back, option navigator with ←/→ keys, summary chips, Save as the primary action, Share/Export/Generate more as secondary). Consecutive hours of the same class are merged into one block. Side panel with the course legend (click a class or a legend row to highlight it and see code, professor, rooms) and an "All options" grid of mini-week thumbnails to jump between options. On mobile the grid uses short day names and the legend and options follow below.
- **Course management**: master–detail in one viewport. Compact course rows with icon actions; the detail panel (mini week of the course's slots, schedule list, comments) and the create/edit form open in the right panel instead of replacing the list.
- **Saved / Shared**: cards with a mini-week thumbnail of each schedule; opening one uses the new results view with the schedule's name/sender as context.
- **Profile, Settings, Users, Change password**: new header and panel styles; Settings uses two columns on `lg+` so it fits on one screen.
- Out of scope: backend, API, data model, new features beyond the UI (no new endpoints, no change to what is saved or shared).

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. All requests (`/generate-schedules`, `/saved-schedules`, `/shared-schedules`, `/courses*`, comments) keep the payloads and behavior described in `openspec/specs/`. `.openspec.yaml` sets `skip_specs: true`.

## Impact

- **Frontend only**: `app/layout.tsx` (fonts), `globals.css` (font tokens, a few utilities), new `components/app/*`, rewritten `components/navbar.tsx`, `components/schedule-generator.tsx`, `components/schedule-display.tsx`, `app/courses/page.tsx`, `app/saved-schedules/page.tsx`, `app/shared-schedules/page.tsx`, restyled `app/profile`, `app/settings`, `app/admin/users`, `app/change-password`, `app/dashboard`.
- No backend, database, API or dependency changes (`next/font` ships with Next.js; `@radix-ui/react-dropdown-menu` is already a dependency).
