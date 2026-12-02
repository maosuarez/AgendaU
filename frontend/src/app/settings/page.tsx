"use client"

import { useState } from 'react'
import { useSettings } from '@/app/settings-context'
import type { ColorScheme } from '@/types/settings'
import { COLOR_SCHEMES } from '@/config/color-schemes'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Palette, Type, Layout, Accessibility,
  RotateCcw, Check, Sun, Moon, Monitor,
} from 'lucide-react'
import { AppShell } from '@/components/app/app-shell'
import { PageHeader } from '@/components/app/page-header'
import { Panel } from '@/components/app/panel'

export default function SettingsPage() {
  const { settings, updateSettings, resetSettings } = useSettings()
  const [saved, setSaved] = useState(false)

  const handleSave = () => {
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <AppShell protect={false}>
      <PageHeader
        eyebrow="Preferences"
        title="Make it"
        accent="yours."
        description="Changes apply right away and are kept on this device."
        actions={
          <>
            <Button
              onClick={resetSettings}
              variant="outline"
              className="gap-2"
            >
              <RotateCcw size={15} aria-hidden="true" />
              Reset
            </Button>
            <Button onClick={handleSave} className="min-w-[140px] gap-2 font-semibold" aria-live="polite">
              {saved ? <Check size={15} aria-hidden="true" /> : null}
              {saved ? 'Saved' : 'Save changes'}
            </Button>
          </>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
      <Panel title="Appearance" bodyClassName="flex flex-col gap-6 p-4 sm:p-5">

        {/* ── Theme Mode ── */}
        <section aria-labelledby="theme-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <Sun size={18} className="text-muted-foreground" aria-hidden="true" />
            <h3 id="theme-heading" className="text-sm font-semibold">Theme</h3>
          </div>

          <div className="flex gap-2 flex-wrap" role="radiogroup" aria-labelledby="theme-heading">
            {([
              { value: 'light',  label: 'Light',   icon: <Sun size={15} /> },
              { value: 'dark',   label: 'Dark',  icon: <Moon size={15} /> },
              { value: 'system', label: 'System', icon: <Monitor size={15} /> },
            ] as const).map(({ value, label, icon }) => (
              <button
                key={value}
                role="radio"
                aria-checked={settings.themeMode === value}
                onClick={() => updateSettings({ themeMode: value })}
                className={`
                  inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium
                  border transition-colors
                  ${settings.themeMode === value
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-foreground border-border hover:bg-muted'
                  }
                `}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* ── Color Scheme ── */}
        <section aria-labelledby="color-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <Palette size={18} className="text-muted-foreground" aria-hidden="true" />
            <h3 id="color-heading" className="text-sm font-semibold">Accent color</h3>
          </div>
          <p className="text-sm text-muted-foreground -mt-2">
            Change the color of buttons, links, and interactive elements.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" role="radiogroup" aria-labelledby="color-heading">
            {Object.entries(COLOR_SCHEMES).map(([key, scheme]) => {
              const isSelected = settings.colorScheme === key
              return (
                <button
                  key={key}
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => updateSettings({ colorScheme: key as ColorScheme })}
                  className={`
                    relative p-3 rounded-lg border-2 text-left transition-all
                    ${isSelected
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-card hover:border-primary/40'
                    }
                  `}
                >
                  {/* Swatches */}
                  <div className="flex gap-1 mb-3">
                    {scheme.swatches.map((color, i) => (
                      <div
                        key={i}
                        className="h-5 flex-1 rounded-sm"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>

                  <p className="text-sm font-medium text-foreground">{scheme.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{scheme.description}</p>

                  {isSelected && (
                    <div className="absolute top-3 right-3 text-primary" aria-label="Selected">
                      <Check size={14} strokeWidth={2.5} />
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </section>

      </Panel>
      </div>

      <div className="flex flex-col gap-5">
      <Panel title="Display and accessibility" bodyClassName="flex flex-col gap-6 p-4 sm:p-5">
        {/* ── Typography and Density ── */}
        <section aria-labelledby="display-heading" className="space-y-6">
          <div className="flex items-center gap-2">
            <Type size={18} className="text-muted-foreground" aria-hidden="true" />
            <h3 id="display-heading" className="text-sm font-semibold">Text and density</h3>
          </div>

          {/* Font size */}
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Font size</Label>
            <div className="flex gap-2 flex-wrap" role="radiogroup">
              {([
                { value: 'small',  label: 'Small', size: 'text-xs' },
                { value: 'medium', label: 'Medium',  size: 'text-sm' },
                { value: 'large',  label: 'Large',  size: 'text-base' },
              ] as const).map(({ value, label, size }) => (
                <button
                  key={value}
                  role="radio"
                  aria-checked={settings.fontSize === value}
                  onClick={() => updateSettings({ fontSize: value })}
                  className={`
                    px-4 py-2 rounded-md border transition-colors
                    ${settings.fontSize === value
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-foreground border-border hover:bg-muted'
                    }
                  `}
                >
                  <span className={size}>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Density */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Layout size={14} className="text-muted-foreground" />
              <Label className="text-sm text-foreground">Interface density</Label>
            </div>
            <div className="flex gap-2 flex-wrap" role="radiogroup">
              {([
                { value: 'compact',     label: 'Compact',   hint: 'More content' },
                { value: 'comfortable', label: 'Comfortable',     hint: 'Balanced' },
                { value: 'spacious',    label: 'Spacious',  hint: 'More breathing room' },
              ] as const).map(({ value, label }) => (
                <button
                  key={value}
                  role="radio"
                  aria-checked={settings.density === value}
                  onClick={() => updateSettings({ density: value })}
                  className={`
                    px-4 py-2 rounded-md border text-sm transition-colors
                    ${settings.density === value
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-foreground border-border hover:bg-muted'
                    }
                  `}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ── Accessibility ── */}
        <section aria-labelledby="a11y-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <Accessibility size={18} className="text-muted-foreground" aria-hidden="true" />
            <h3 id="a11y-heading" className="text-sm font-semibold">Accessibility</h3>
          </div>

          <div className="space-y-2">
            {([
              {
                key:     'showAnimations',
                label:   'Animations and transitions',
                desc:    'Smooth effects when navigating between sections',
                checked: settings.showAnimations,
                onChange:(v: boolean) => updateSettings({ showAnimations: v }),
              },
              {
                key:     'reducedMotion',
                label:   'Reduced motion',
                desc:    'Disables all animations (takes priority over above)',
                checked: settings.reducedMotion,
                onChange:(v: boolean) => updateSettings({ reducedMotion: v }),
              },
              {
                key:     'highContrast',
                label:   'High contrast',
                desc:    'Drastically improves text and border visibility',
                checked: settings.highContrast,
                onChange:(v: boolean) => updateSettings({ highContrast: v }),
              },
            ] as const).map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3"
              >
                <div className="pr-4">
                  <Label htmlFor={`toggle-${item.key}`} className="text-sm font-medium cursor-pointer">
                    {item.label}
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                </div>
                <Switch
                  id={`toggle-${item.key}`}
                  checked={item.checked}
                  onCheckedChange={item.onChange}
                  aria-label={item.label}
                />
              </div>
            ))}
          </div>
        </section>

      </Panel>
      </div>
      </div>
    </AppShell>
  )
}
