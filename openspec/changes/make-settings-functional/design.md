## Context

Settings are stored in `localStorage["userSettings"]` and applied to `<html>` by `SettingsProvider`. Tailwind v4 is used; all spacing derives from the `--spacing` variable and all `rem` sizes from the root font size.

## Decisions

**1. One apply function, shared with a pre-paint script.** `lib/apply-settings.ts` exports `applySettings(settings, schemes)`, self-contained (no outer references). `layout.tsx` inlines `(${applySettings.toString()})(merged, schemes)` in a `<script>` in `<head>`, and `SettingsProvider` calls the same function. Alternative (duplicate logic in a hand-written string) rejected: it drifts. `<html>` gets `suppressHydrationWarning` because the script changes its class/style before React hydrates.

**2. Font size = root `font-size`.** `html { font-size }` is set inline (14/16/18px). Every rem-based utility scales. `text-[Npx]` utilities are converted to `rem` (same size at 16px).

**3. Density = Tailwind `--spacing`.** Setting `--spacing` to `0.2rem` / `0.25rem` / `0.3rem` scales every `p-*`, `m-*`, `gap-*`, `h-*`, `w-*`, `size-*` utility. Trade-off: icon sizes and fixed widths expressed with the scale also change slightly (about 20%). Accepted: simplest way to make density visible everywhere with no per-component work.

**4. Motion = `.no-motion` class.** Set when `reducedMotion || !showAnimations`. CSS disables `animation` and `transition` durations with `!important`. Reduced motion has priority because it always sets the class. The `prefers-reduced-motion: reduce` media rule stays, so OS users keep the safe default. The default stored value for `reducedMotion` stays `false` (no hidden state).

**5. High contrast = class on top of theme, not a replacement.** `.high-contrast` (light) and `.dark.high-contrast` override surfaces, borders, muted text and ring only. Accent tokens remain inline, so the chosen accent is kept. Tailwind's `border` is a fixed 1px, so HC raises contrast by color (black/white borders) and a 3px focus outline instead of changing widths.

**6. Accent derives surfaces.** In `:root`/`.dark`, `--secondary`, `--accent` and `--sidebar-primary` are `color-mix` of `--primary`. Inline accent tokens are only `primary`, `primary-foreground`, `ring`, `chart-*`.

**7. Save button removed.** Persistence is immediate; a button that only flashes "Saved" is dishonest. Reset stays. A short note under the header says changes are saved automatically on this device.

## Risks / Trade-offs

- [Density scales icons/widths] → see 3; ±20% is within what users expect from "density".
- [Inline script runs `toString()` of a function] → the function is self-contained and plain JS after compile; verified in the build output.
- [Fixed-height layouts (`lg:h-[calc(100dvh-...)]`) with larger text/density] → panels already scroll internally.
