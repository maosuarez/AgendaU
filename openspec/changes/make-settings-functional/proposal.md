## Why

The Settings page ("Make it yours.") promises seven options, but several do nothing or only half work. Audit of `frontend/src/app/settings-context.tsx`, `globals.css` and `settings/page.tsx`:

- **Font size** writes `--base-font-size` and only `body` reads it. Tailwind sizes are `rem`, which follow the `<html>` size, so almost no text changes. Arbitrary sizes such as `text-[11px]` never scale.
- **Density** writes `--spacing-unit`, which nothing reads. No padding, gap or row height changes.
- **Animations toggle** writes `--animation-duration`, which nothing reads. Transitions and animations keep running.
- **Reduced motion** has the same problem; only the OS-level media query in `globals.css` works.
- **High contrast** toggles a `.high-contrast` class, but the accent tokens are written as inline styles on `<html>`, which beat the class, so the accent stays and the "yellow" primary never applies. The class forces a black theme, so light high contrast does not exist. Borders stay 1px and the focus ring stays 2px.
- **Accent color** only sets `primary`, `ring` and `chart-*`. `secondary`, `accent` (hover/selected surfaces) and `sidebar-primary` stay indigo/emerald. Light Emerald (`#059669`) and Sky (`#0284C7`) are documented as AA with white text but measure 3.8:1 and 4.1:1.
- **Theme / accent flash**: settings are applied in a `useEffect` after hydration, so a dark or non-default-accent user sees a flash of the light/indigo theme on every load.
- **Save changes** button does nothing but flash "Saved": every change is already persisted on click. The label is misleading.

## What Changes

- Add an inline pre-paint script in `app/layout.tsx` that applies the stored settings to `<html>` before first paint. The same self-contained function is used by `SettingsProvider`, so there is one implementation.
- Font size: set the root `font-size` (14 / 16 / 18 px) and convert `text-[Npx]` utilities to `rem` so everything scales.
- Density: scale Tailwind's `--spacing` base (0.8x / 1x / 1.2x) so padding, gaps, and row heights change app-wide.
- Motion: a `.no-motion` class on `<html>` (set by Animations off or Reduced motion) disables transitions and animations. Reduced motion wins; the OS `prefers-reduced-motion` query keeps applying.
- High contrast: a real theme in both light and dark, honoring the chosen accent, with black/white borders, stronger foreground and muted text, and a thicker focus ring.
- Accent: derive `secondary`, `accent` and `sidebar-primary` from `--primary` with `color-mix`; fix Emerald and Sky light values to reach AA with white text.
- Settings page: remove the misleading Save button; keep Reset; state that changes are saved automatically.

## Capabilities

### New Capabilities
- `user-preferences`: appearance and accessibility preferences (theme, accent, font size, density, motion, contrast), their persistence and application.

### Modified Capabilities
- None.

## Impact

- Frontend only: `app/layout.tsx`, `app/globals.css`, `app/settings-context.tsx`, `app/settings/page.tsx`, `config/color-schemes.ts`, new `lib/apply-settings.ts`, and class swaps `text-[Npx]` to `rem` in several components (including `courses/page.tsx`, class tokens only).
- No backend, API, storage format (`userSettings` key) or dependency changes.
