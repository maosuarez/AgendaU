# Tasks

## 1. Foundation

- [x] 1.1 Load Geist / Geist Mono with `next/font/google` in `app/layout.tsx`; point `--font-sans` / `--font-mono` at the font variables with a sans fallback.
- [x] 1.2 Add `components/app/` building blocks: `AppShell` (with `fit`), `PageHeader`, `Panel`, `MiniWeek`, `EmptyState`, shared course color helpers.
- [x] 1.3 Rewrite `components/navbar.tsx`: Generate/Saved/Shared/Courses/Users links + account menu (Profile, Settings, Log out); mobile menu grouped the same way.

## 2. Workspaces

- [x] 2.1 Generator: fit layout, course panel with always-visible Generate footer (sticky bar on mobile), free-time week grid (click, drag, day toggle, clear). Payload unchanged.
- [x] 2.2 Results: fit layout, compact toolbar, merged blocks, legend with selection, "All options" thumbnails, ←/→ navigation, mobile layout. Save/share/export behavior unchanged.
- [x] 2.3 Courses: master–detail fit layout, compact rows, detail panel with mini week and comments, form in the right panel.

## 3. Other views

- [x] 3.1 Saved and Shared: thumbnail cards, empty states, open in the new results view.
- [x] 3.2 Profile, Settings (two columns on `lg+`), Users, Change password: new header/panel styles.

## 4. Verification

- [x] 4.1 `npm run lint` and `npx tsc --noEmit` pass in `frontend/`.
- [x] 4.2 `npm run build` succeeds.
- [x] 4.3 Manual check (local next dev + uvicorn, Playwright): generator and results fit a 1366×768 and 1920×1080 viewport without page scroll; 375px phone has no horizontal scroll; light, dark and high-contrast themes.
