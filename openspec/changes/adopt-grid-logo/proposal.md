## Why

The app's brand mark is a placeholder: a solid `bg-primary` square with the letter "A" in `navbar.tsx`. The landing-concepts exploration produced a mark the owner wants to adopt — a 2×2 grid of rounded cells with the top-left cell in the primary indigo and the bottom-right in emerald. It reads as "a schedule grid with two slots filled", which is exactly what AgendaU does. Separately, `layout.tsx` declares favicon files (`/icon.svg`, `/icon-light-32x32.png`, `/icon-dark-32x32.png`, `/apple-icon.png`) that do not exist in `frontend/public/`, so the browser tab falls back to the default `favicon.ico`. Adopting the new mark is the right moment to fix that too.

## What Changes

- Add a reusable `Logo` / `LogoMark` component in `frontend/src/components/` that renders the 2×2 grid mark (and optionally the "AgendaU" wordmark next to it).
- Replace the "A" placeholder square in `navbar.tsx` with the new mark. The link, its `aria-label`, and hover behavior stay the same.
- The mark is themed through existing CSS custom properties so it works in light, dark, and high-contrast themes (see `design.md`).
- Add a static SVG version of the mark as `frontend/src/app/icon.svg` (Next.js file-based metadata) and an `apple-icon.png`, and remove the dangling `icons` entries in `layout.tsx` that point to non-existent files.
- Out of scope: redesigning the navbar, changing the wordmark typography, adding the logo to other pages (login/signup currently render the navbar, so they get it for free), and generating social/OG images.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. This is a visual branding change with no effect on any documented requirement in `openspec/specs/`. `.openspec.yaml` sets `skip_specs: true`.

## Impact

- **Frontend only**: new `frontend/src/components/logo.tsx`; edits to `frontend/src/components/navbar.tsx` and `frontend/src/app/layout.tsx`; new `frontend/src/app/icon.svg` and `frontend/src/app/apple-icon.png`; `frontend/src/app/favicon.ico` replaced or removed.
- **No backend, database, API, or dependency changes.**
- Source of the design: `agendau-landing-options.html` (`.logo-mark`, lines 31–35) from the landing exploration.
