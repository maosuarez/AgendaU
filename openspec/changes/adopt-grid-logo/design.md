## Context

See proposal.md for motivation. The design reference is the `.logo-mark` in the landing exploration (`agendau-landing-options.html`, lines 31–35):

- 32×32 tile, `border-radius: 8px`, 1px border, 5px padding, background `#1B2440`.
- 2×2 grid of cells with a 3px gap, cell radius 2px.
- Cell 1 (top-left) = primary indigo `#818CF8`; cell 4 (bottom-right) = emerald `#34D399`; cells 2–3 = muted line color `#26355A`.

That reference was drawn only for a dark background. The app has three themes, all driven by CSS custom properties in `frontend/src/app/globals.css`: light (`:root`), dark (`.dark`), and high contrast (`.high-contrast`). The navbar placeholder already uses `bg-primary`, so it follows the theme. `layout.tsx` declares four icon files that are not in `public/`.

## Goals / Non-Goals

**Goals:**
- One source of geometry for the mark, used by both the navbar and the favicon.
- The mark stays legible in light, dark, and high-contrast themes.
- The favicon actually resolves (no 404s for declared icons).

**Non-Goals:**
- Animating the mark (the landing hero has its own animation; the logo stays static).
- A full brand kit (OG images, PWA manifest icons, SVG wordmark).

## Decisions

**1. Inline SVG component, not CSS-grid `<div>`s.**
`frontend/src/components/logo.tsx` exports `LogoMark` (the tile) and `Logo` (tile + "AgendaU" text). The tile is an SVG with `viewBox="0 0 32 32"`: a rounded `rect` (rx 8) and four rounded cell `rect`s (rx 2) laid out at the reference's 5px padding / 3px gap (cells ≈9.5px square). The same geometry is copied into the static `icon.svg`.
*Alternative:* port the `<div>` grid with Tailwind classes. Rejected: it can't be reused as a favicon, and sub-pixel gaps render unevenly at small sizes. SVG scales cleanly and accepts a `size` prop.

**2. In-app colors come from theme tokens; only the favicon uses fixed hex values.**
- Tile background → `var(--muted)`, tile stroke → `var(--border)`.
- Idle cells (2, 3) → `var(--border)`.
- Cell 1 → `var(--primary)` (indigo-600 light, indigo-400 dark, yellow in high contrast).
- Cell 4 → `var(--chart-3)` (emerald-600 light, `#34D399` dark — the exact reference color).

In dark mode this matches the reference almost exactly. In light mode the tile turns into a light surface instead of a dark navy square on a white navbar, which fits the rest of the light UI better.
*Alternative:* hard-code the reference's dark colors everywhere. Rejected: a dark navy tile in the light navbar and a non-yellow primary in high contrast would clash with the theme system the settings page controls.

**3. Favicon via Next.js file-based metadata.**
- Add `frontend/src/app/icon.svg`. It uses the reference's fixed dark palette (`#1B2440` tile, `#818CF8`, `#34D399`, `#26355A`), because a favicon can't read the app's CSS variables. A dark tile with bright cells reads well on both light and dark browser tab strips.
- Add `frontend/src/app/apple-icon.tsx` that renders the same mark with `ImageResponse` from `next/og` (180×180). This means no binary PNG to generate and commit, and no new tooling.
- Remove the `icons` block from `metadata` in `layout.tsx`, since Next.js wires up `icon.svg` / `apple-icon` automatically.
- Delete `frontend/src/app/favicon.ico` (the default Next.js icon) so it doesn't compete with `icon.svg`.
*Alternative:* hand-make the PNG files the current metadata points to. Rejected: more binary assets to keep in sync with no benefit over file conventions.

**4. Accessibility.**
`LogoMark` is decorative (`aria-hidden="true"`, `focusable="false"`). The navbar `<Link>` keeps its existing `aria-label="AgendaU — go to home"` and the visible "AgendaU" text.

## Risks / Trade-offs

- [`.high-contrast` does not override `--chart-3`, so cell 4 falls back to the light `#059669` on a black tile] → Check it visually. If the contrast is too low, add a `--chart-3` override to `.high-contrast` or use `var(--foreground)` for cell 4 in that theme. This is a small CSS tweak, not a change of approach.
- [In light mode, idle cells on `--border` over a `--muted` tile may be faint] → Acceptable: those cells are meant to read as empty slots. If they disappear, use a slightly stronger token.
- [Browsers cache favicons aggressively] → Verify in a private window or after a hard refresh.
- [Removing `favicon.ico` drops the icon for very old clients that ignore SVG favicons] → Acceptable for this audience (current browsers). The `.ico` can be regenerated from the SVG later if needed.

## Migration Plan

Frontend-only and purely visual. Deploying is a normal frontend release. To roll back, revert the commit (the old placeholder and metadata come back together).
