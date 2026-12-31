import {
  BarChart3,
  Bookmark,
  BookOpen,
  Library,
  Loader2,
  Mic,
  Settings,
  Upload,
  Waves,
} from 'lucide-react';
import type { AppTab } from '../types';

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onOpenDisplay: () => void;
  vaultCount: number;
  worldVaultCount: number;
  isAnalyzing: boolean;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof BookOpen }> = [
  { id: 'reader', label: 'Reader', shortLabel: 'Reader', icon: BookOpen },
  { id: 'library', label: 'Library', shortLabel: 'Library', icon: Library },
  { id: 'vault', label: 'World Vault', shortLabel: 'Vault', icon: Bookmark },
  { id: 'drills', label: 'Tongue Twisters', shortLabel: 'Twisters', icon: Mic },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3 },
];

export function Header({
  activeTab,
  onTabChange,
  onOpenDisplay,
  vaultCount,
  worldVaultCount,
  isAnalyzing,
}: HeaderProps) {
  const combinedVaultCount = vaultCount + worldVaultCount;

  return (
    <>
      {/* Top Bar: warm alabaster editorial header */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--fr-canvas) 92%, transparent)',
          borderColor: 'var(--fr-border)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 md:h-15">
          {/* Left: FlowRdr wave icon + wordmark */}
          <button
            type="button"
            onClick={() => onTabChange('reader')}
            className="flex cursor-pointer items-center gap-2 whitespace-nowrap shrink-0"
            style={{ color: 'var(--fr-ink)' }}
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg"
              style={{
                backgroundColor: 'var(--fr-accent-soft)',
                color: 'var(--fr-accent)',
              }}
              aria-hidden="true"
            >
              <Waves className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight text-[#1F2421] sm:text-xl">
              FlowRdr
            </span>
          </button>

          {/* Center: Reader, Library, World Vault, Analytics with icons */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-full border p-1 md:flex"
            style={{
              backgroundColor: 'var(--fr-surface-alt)',
              borderColor: 'var(--fr-border)',
            }}
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 lg:text-[13px]"
                  style={{
                    backgroundColor: isActive ? 'var(--fr-surface)' : 'transparent',
                    color: isActive ? 'var(--fr-ink)' : 'var(--fr-muted)',
                    boxShadow: isActive ? '0 1px 2px rgba(31,36,33,0.08)' : 'none',
                  }}
                >
                  <Icon
                    className="h-3.5 w-3.5"
                    style={{ color: isActive ? 'var(--fr-accent)' : 'currentColor' }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                  {item.id === 'vault' && combinedVaultCount > 0 && (
                    <span
                      className="font-mono-num ml-0.5 text-[11px] opacity-70"
                      style={{ color: isActive ? 'var(--fr-accent)' : 'var(--fr-muted)' }}
                    >
                      {combinedVaultCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Status pill + minimal action/settings controls */}
          <div className="flex items-center gap-1.5 shrink-0 sm:gap-2">
            <span
              role="status"
              aria-live="polite"
              className="hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap lg:flex"
              style={{
                backgroundColor: isAnalyzing ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
                borderColor: isAnalyzing ? 'var(--fr-accent)' : 'var(--fr-border)',
                color: isAnalyzing ? 'var(--fr-accent)' : 'var(--fr-muted)',
              }}
            >
              {isAnalyzing ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--fr-accent)' }}
                />
              )}
              <span>{isAnalyzing ? 'Analyzing document...' : 'Prosody ready'}</span>
            </span>

            <button
              type="button"
              onClick={() => onTabChange('import')}
              className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border transition-colors shrink-0"
              style={{
                backgroundColor: activeTab === 'import' ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
                borderColor: activeTab === 'import' ? 'var(--fr-accent)' : 'var(--fr-border)',
                color: activeTab === 'import' ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
              }}
              aria-label="Import or upload document"
              title="Import document"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onOpenDisplay}
              className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border transition-colors shrink-0"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink-secondary)',
              }}
              aria-label="Display and reading settings"
              title="Settings"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t backdrop-blur-md pb-safe md:hidden"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--fr-surface) 95%, transparent)',
          borderColor: 'var(--fr-border)',
        }}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className="flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-0.5 transition-colors"
              style={{ color: isActive ? 'var(--fr-accent)' : 'var(--fr-muted)' }}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.2 : 1.7} aria-hidden="true" />
              <span className="text-[11px] font-medium whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
