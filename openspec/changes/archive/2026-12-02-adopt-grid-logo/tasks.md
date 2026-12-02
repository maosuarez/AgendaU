# Tasks

## 1. Logo component

- [x] 1.1 Create `frontend/src/components/logo.tsx` exporting `LogoMark` (SVG, `viewBox="0 0 32 32"`, tile rx 8, four rx 2 cells at 5px padding / 3px gap, `size` prop, `aria-hidden`, `focusable="false"`) and `Logo` (mark + "AgendaU" text), colored with `var(--muted)`, `var(--border)`, `var(--primary)`, and `var(--chart-3)` as described in design.md decision 2. Verify `npm run lint` and `npx tsc --noEmit` pass in `frontend/`.

## 2. Navbar

- [x] 2.1 In `frontend/src/components/navbar.tsx`, replace the `bg-primary` "A" square with `<LogoMark />`, keeping the `<Link>`, its `aria-label`, the "AgendaU" text, and its hover style unchanged. Verify in `npm run dev` that the navbar shows the grid mark on `/`, `/login`, and `/dashboard`, and that keyboard focus on the logo link still shows the focus ring.
- [x] 2.2 Switch the theme in `/settings` between light, dark, and high contrast, and verify all four cells are visible in each. If cell 4 is too faint in high contrast, add a `--chart-3` override to `.high-contrast` in `globals.css` (design.md, Risks) and check again.

## 3. Favicon and app icons

- [x] 3.1 Add `frontend/src/app/icon.svg` with the same geometry and the reference's fixed dark palette (`#1B2440`, `#26355A`, `#818CF8`, `#34D399`). Verify it renders correctly when opened directly in a browser.
- [x] 3.2 Add `frontend/src/app/apple-icon.tsx` that renders the mark at 180×180 with `ImageResponse` from `next/og`. Verify `GET /apple-icon` returns a PNG showing the mark in `npm run dev`.
- [x] 3.3 Remove the `icons` block from `metadata` in `frontend/src/app/layout.tsx` and delete `frontend/src/app/favicon.ico`. Verify the page `<head>` links to `/icon.svg` and `/apple-icon`, that the network tab shows no 404s for icon files, and that the browser tab shows the new mark (use a private window to avoid favicon caching).

## 4. Integration check

- [x] 4.1 Run `npm run lint` and `npm run build` in `frontend/` and verify both succeed. The build output should list `/icon.svg` and `/apple-icon` routes.
