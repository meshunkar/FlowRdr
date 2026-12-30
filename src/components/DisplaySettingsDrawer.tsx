import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { FontChoice, ReaderSettings, ThemeMode, UnderlinePattern, VisualStyle } from '../types';

interface DisplaySettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ReaderSettings;
  onUpdate: (patch: Partial<ReaderSettings>) => void;
}

export function DisplaySettingsDrawer({
  isOpen,
  onClose,
  settings,
  onUpdate,
}: DisplaySettingsDrawerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!isOpen) return null;

  const visualStyles: Array<{ id: VisualStyle; label: string; desc: string }> = [
    { id: 'underline', label: 'Underline', desc: 'Book-like lines' },
    { id: 'highlight', label: 'Soft Tint', desc: 'Pastel washes' },
    { id: 'symbols', label: 'Symbols', desc: '/ and // only' },
  ];

  const underlinePatterns: Array<{ id: UnderlinePattern; label: string }> = [
    { id: 'solid', label: 'Solid' },
    { id: 'dashed', label: 'Dashed' },
    { id: 'wavy', label: 'Wavy' },
    { id: 'role', label: 'By Role' },
  ];

  const fonts: Array<{ id: FontChoice; label: string; className: string }> = [
    { id: 'serif', label: 'Serif', className: 'font-reading-serif' },
    { id: 'sans', label: 'Sans', className: 'font-reading-sans' },
    { id: 'dyslexia', label: 'Lexend', className: 'font-reading-dyslexia' },
  ];

  const themes: Array<{ id: ThemeMode; label: string; swatch: string; ink: string }> = [
    { id: 'light', label: 'Light', swatch: '#fafaf9', ink: '#1c1917' },
    { id: 'sepia', label: 'Sepia', swatch: '#f2ebe0', ink: '#2c2219' },
    { id: 'dark', label: 'Dark', swatch: '#14171c', ink: '#e7e9ee' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      role="dialog"
      aria-modal="true"
      aria-label="Reading display settings"
    >
      <div
        className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border p-5 shadow-xl sm:w-[360px] sm:rounded-xl"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border)',
          color: 'var(--fr-ink)',
        }}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1 w-10 rounded-full sm:hidden"
          style={{ backgroundColor: 'var(--fr-border-strong)' }}
        />

        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Reading Display</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center rounded-lg transition-colors"
            style={{ color: 'var(--fr-muted)' }}
            aria-label="Close display settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Reading Layout Switcher (Scroll vs Paged) */}
        <section className="mb-5">
          <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Reading Layout
          </p>
          <div
            className="grid grid-cols-2 gap-1 rounded-lg p-1"
            style={{ backgroundColor: 'var(--fr-surface-alt)' }}
          >
            {[
              { id: 'scroll' as const, label: 'Scroll', desc: 'Continuous page' },
              { id: 'paged' as const, label: 'Paged', desc: 'Book page flip' },
            ].map((item) => {
              const active = (settings.readingLayout ?? 'scroll') === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdate({ readingLayout: item.id })}
                  className="cursor-pointer rounded-md px-2 py-2 text-center transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--fr-surface)' : 'transparent',
                    color: active ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <span className="block text-xs font-semibold whitespace-nowrap">{item.label}</span>
                  <span className="mt-0.5 block text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                    {item.desc}
                  </span>
                </button>
              );
            })}
          </div>

          {(settings.readingLayout ?? 'scroll') === 'paged' && (
            <label className="mt-2.5 flex min-h-[34px] cursor-pointer items-center justify-between gap-3 text-xs">
              <span style={{ color: 'var(--fr-ink-secondary)' }}>
                Two-page spread on wide screens
              </span>
              <input
                type="checkbox"
                checked={(settings.pageSpread ?? 'spread') === 'spread'}
                onChange={(e) =>
                  onUpdate({ pageSpread: e.target.checked ? 'spread' : 'single' })
                }
                className="h-4 w-4 cursor-pointer accent-[#1e4068]"
              />
            </label>
          )}
        </section>

        {/* Visual Style Switcher */}
        <section className="mb-5">
          <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Thought-Group Style
          </p>
          <div
            className="grid grid-cols-3 gap-1 rounded-lg p-1"
            style={{ backgroundColor: 'var(--fr-surface-alt)' }}
          >
            {visualStyles.map((item) => {
              const active = settings.visualStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdate({ visualStyle: item.id })}
                  className="cursor-pointer rounded-md px-2 py-2 text-center transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--fr-surface)' : 'transparent',
                    color: active ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <span className="block text-xs font-semibold whitespace-nowrap">{item.label}</span>
                  <span className="mt-0.5 block text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                    {item.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Underline Pattern (when underline style active) */}
        {settings.visualStyle === 'underline' && (
          <section className="mb-5">
            <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              Underline Pattern
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {underlinePatterns.map((p) => {
                const active = settings.underlinePattern === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onUpdate({ underlinePattern: p.id })}
                    className="min-h-[38px] cursor-pointer rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
                    style={{
                      borderColor: active ? 'var(--fr-accent)' : 'var(--fr-border)',
                      backgroundColor: active ? 'var(--fr-accent-soft)' : 'transparent',
                      color: active ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Prosody Cues */}
        <section className="mb-5 space-y-2 border-t pt-4" style={{ borderColor: 'var(--fr-border)' }}>
          <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Prosody &amp; Focus Cues
          </p>
          {[
            {
              label: 'Stress cues on key words',
              checked: settings.showStress,
              onChange: (val: boolean) => onUpdate({ showStress: val }),
            },
            {
              label: 'Linking & reduction hints',
              checked: settings.showLinking,
              onChange: (val: boolean) => onUpdate({ showLinking: val }),
            },
            {
              label: 'Show brief phrasing notes',
              checked: settings.showNotes,
              onChange: (val: boolean) => onUpdate({ showNotes: val }),
            },
            {
              label: 'Focus dimming on unread text',
              checked: settings.focusDimming,
              onChange: (val: boolean) => onUpdate({ focusDimming: val }),
            },
            {
              label: 'Include Nepali gloss in Vault',
              checked: settings.includeNepaliGloss,
              onChange: (val: boolean) => onUpdate({ includeNepaliGloss: val }),
            },
          ].map((toggle) => (
            <label
              key={toggle.label}
              className="flex min-h-[36px] cursor-pointer items-center justify-between gap-3 text-sm"
            >
              <span style={{ color: 'var(--fr-ink-secondary)' }}>{toggle.label}</span>
              <input
                type="checkbox"
                checked={toggle.checked}
                onChange={(e) => toggle.onChange(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-[#1e4068]"
              />
            </label>
          ))}
        </section>

        {/* Theme */}
        <section className="mb-5 border-t pt-4" style={{ borderColor: 'var(--fr-border)' }}>
          <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Paper Theme
          </p>
          <div className="grid grid-cols-3 gap-2">
            {themes.map((t) => {
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdate({ theme: t.id })}
                  className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: t.swatch,
                    color: t.ink,
                    borderColor: active ? 'var(--fr-accent)' : 'var(--fr-border-strong)',
                    boxShadow: active ? '0 0 0 1px var(--fr-accent)' : 'none',
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Typography */}
        <section className="mb-5 border-t pt-4" style={{ borderColor: 'var(--fr-border)' }}>
          <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Font Family
          </p>
          <div className="grid grid-cols-3 gap-2">
            {fonts.map((f) => {
              const active = settings.fontFamily === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdate({ fontFamily: f.id })}
                  className={`min-h-[42px] cursor-pointer rounded-lg border text-sm font-medium transition-colors ${f.className}`}
                  style={{
                    borderColor: active ? 'var(--fr-accent)' : 'var(--fr-border)',
                    backgroundColor: active ? 'var(--fr-accent-soft)' : 'transparent',
                    color: active ? 'var(--fr-accent)' : 'var(--fr-ink)',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="fr-font-size" style={{ color: 'var(--fr-muted)' }}>
                  Text Size
                </label>
                <span className="font-mono-num font-medium">{settings.fontSize}px</span>
              </div>
              <input
                id="fr-font-size"
                type="range"
                min={16}
                max={30}
                step={1}
                value={settings.fontSize}
                onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
                className="fr-range w-full"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="fr-line-spacing" style={{ color: 'var(--fr-muted)' }}>
                  Line Spacing
                </label>
                <span className="font-mono-num font-medium">{settings.lineSpacing.toFixed(2)}</span>
              </div>
              <input
                id="fr-line-spacing"
                type="range"
                min={1.55}
                max={2.45}
                step={0.05}
                value={settings.lineSpacing}
                onChange={(e) => onUpdate({ lineSpacing: Number(e.target.value) })}
                className="fr-range w-full"
              />
            </div>
          </div>
        </section>

        {/* PWA Install Prompt inside Settings */}
        {!isInstalled && (isInstallable || isIOS) && (
          <section className="border-t pt-4" style={{ borderColor: 'var(--fr-border)' }}>
            {isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
                style={{
                  backgroundColor: 'var(--fr-accent)',
                  color: 'var(--fr-accent-ink)',
                }}
              >
                <Download className="h-4 w-4" />
                Install FlowRdr App
              </button>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors"
                  style={{
                    borderColor: 'var(--fr-border-strong)',
                    color: 'var(--fr-ink)',
                  }}
                >
                  <Download className="h-4 w-4" />
                  Install on iPhone or iPad
                </button>
                {showIOSGuide && (
                  <p
                    className="mt-2 rounded-lg p-3 text-xs leading-relaxed"
                    style={{
                      backgroundColor: 'var(--fr-surface-alt)',
                      color: 'var(--fr-ink-secondary)',
                    }}
                  >
                    Tap the <strong>Share</strong> button in Safari, then choose{' '}
                    <strong>Add to Home Screen</strong> to read offline like an app.
                  </p>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
