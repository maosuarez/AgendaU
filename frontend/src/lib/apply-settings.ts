import type { UserSettings } from '@/types/settings'
import type { ColorSchemeDefinition } from '@/config/color-schemes'

/**
 * Applies the user's settings to <html>.
 *
 * MUST stay self-contained (no references to imports or module scope): layout.tsx
 * inlines `applySettings.toString()` in a pre-paint <script> so the first frame already
 * has the right theme, and SettingsProvider calls the very same function afterwards.
 * Types are erased at compile time, so only plain JS ends up in the script.
 */
export function applySettings(
  settings: UserSettings,
  schemes: Record<string, ColorSchemeDefinition>,
) {
  const root = document.documentElement

  // Theme mode: controls surfaces through the .dark class
  const isDark =
    settings.themeMode === 'dark' ||
    (settings.themeMode === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.classList.toggle('dark', isDark)

  // Accent: brand tokens only; surfaces derive from --primary in globals.css
  const scheme = schemes[settings.colorScheme] || schemes['indigo']
  const brand = isDark ? scheme.darkColors : scheme.colors
  for (const key in brand) {
    root.style.setProperty('--' + key, (brand as unknown as Record<string, string>)[key])
  }

  // Font size: rem-based Tailwind sizes follow the root font size
  const fontPx: Record<string, string> = { small: '14px', medium: '16px', large: '18px' }
  root.style.fontSize = fontPx[settings.fontSize] || '16px'

  // Density: Tailwind v4 derives every spacing utility from --spacing
  const spacing: Record<string, string> = {
    compact: '0.2rem',
    comfortable: '0.25rem',
    spacious: '0.3rem',
  }
  root.style.setProperty('--spacing', spacing[settings.density] || '0.25rem')

  // Motion: reduced motion wins, but either one disables animations
  root.classList.toggle('no-motion', settings.reducedMotion || !settings.showAnimations)

  root.classList.toggle('high-contrast', settings.highContrast)
}
