## Why

On a phone (~360–390px) no internal view is really usable. The owner reported:

1. **Widths break.** In the generator, a course with a long name makes the course cards, the selectors and the free-time grid wider than the screen and the navbar; the fixed "Generate" bar stretches with them. The course catalog does the same. Root cause: CSS grids with an implicit `auto` column (and flex rows without `min-w-0`) size themselves to the longest `nowrap`/`truncate` text inside.
2. **Too much text.** Long descriptions, helper sentences and labels wrap to two or more lines on a phone. On mobile every line counts: a control or a row that wraps is a failure.
3. **The hamburger menu misbehaves.** It opens inline inside the sticky navbar, pushes the page, does not close on an outside tap or on navigation by back button, has no scroll lock and can be taller than the screen. Between 768 and 1024px the desktop links do not fit either.
4. **Details navigate away.** Opening a subject (from Explore, the catalog or a prerequisite) goes to `/subjects/[id]`; coming back loses the scroll position, the filters and the page of results. Selecting a section in the catalog scrolls to a panel below the list.

## What Changes

- **Width safety everywhere**: every page grid declares `grid-cols-1` (`minmax(0,1fr)`) below its breakpoint and flex children that hold text get `min-w-0`; long names truncate to one line with the full text in `title`. A Playwright audit at 360/375/414px reports no element wider than the viewport on any route.
- **Mobile copy diet**: `Panel` and `PageHeader` descriptions are hidden below `sm`; helper sentences move to `title`/dialogs; status lines and buttons use short labels on mobile ("3 · 9 cr · 2 h" / "Generate"). Rows show one line of name plus one line of mono meta.
- **Navbar**: the mobile menu becomes a right-side drawer (Radix dialog: overlay, focus trap, scroll lock, closes on outside tap, Esc and route change). The drawer is used below `lg`; desktop links show from `lg`.
- **Dialogs instead of navigation**: a shared `AppDialog` (bottom sheet on phones, centered card on `sm+`, scrollable body, never taller than the screen). Subject details open in it from Explore (subjects, electives, bundles) and the catalog; prerequisites open inside the same dialog with a back step. `/subjects/[id]` stays as a deep link and reuses the same content component. In the catalog below `lg`, the section detail and the create/edit form open in the dialog instead of a panel below the list.
- **Explore on mobile**: search stays visible; the rest of the filters collapse behind a "Filters" button with an active-filter count. Result rows: one-line name, mono meta line, icon add button; description only from `sm`.
- **Generator on mobile**: course cards with one-line name and a meta line; compact last-results chip.
- Out of scope: backend, API, payloads, stored data, desktop layout (beyond the navbar breakpoint).

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. Presentation only; requests, payloads and stored data are unchanged. `.openspec.yaml` sets `skip_specs: true`.

## Impact

- Frontend only: `components/navbar.tsx`, `components/app/*` (new `app-dialog.tsx`, `panel.tsx`, `page-header.tsx`), new `components/subject-detail.tsx`, `components/schedule-generator.tsx`, `components/multi-select.tsx`, `app/explore/page.tsx`, `app/courses/page.tsx`, `app/subjects/[id]/page.tsx`, and width/copy fixes in the remaining views.
- No new dependencies (`@radix-ui/react-dialog` is already used by `components/ui/dialog` and `sheet`).
