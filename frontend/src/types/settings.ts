export type ThemeMode = 'light' | 'dark' | 'system'

/** Color scheme keys available in color-schemes.ts */
export type ColorScheme = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet'

export type FontSize = 'small' | 'medium' | 'large'
export type Density  = 'compact' | 'comfortable' | 'spacious'

export interface UserSettings {
  // Appearance
  themeMode:    ThemeMode
  colorScheme:  ColorScheme
  fontSize:     FontSize
  density:      Density

  // UI Preferences
  showAnimations: boolean
  reducedMotion:  boolean
  highContrast:   boolean

  // Features
  autoSaveSchedules: boolean
  defaultPageSize:   number
  language: 'es' | 'en'
}

export const DEFAULT_SETTINGS: UserSettings = {
  themeMode:    'system',
  colorScheme:  'indigo',   // default indigo — professional
  fontSize:     'medium',
  density:      'comfortable',
  showAnimations:    true,
  reducedMotion:     false,
  highContrast:      false,
  autoSaveSchedules: true,
  defaultPageSize:   10,
  language:          'es',
}
