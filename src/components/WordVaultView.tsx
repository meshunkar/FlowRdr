import {
  Check,
  Download,
  LayoutGrid,
  List,
  PencilLine,
  Plus,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  exportVaultAsCSV,
  exportVaultAsJSON,
  exportVaultAsMarkdown,
} from '../lib/exportVault';
import { normalizeForSpeech } from '../lib/tts';
import type { SavedWord, WordStatus } from '../types';

interface WordVaultViewProps {
  words: SavedWord[];
  onAddNew: () => void;
  onEditWord: (word: SavedWord) => void;
  onToggleStatus: (id: string) => void;
  onDeleteWord: (id: string) => void;
}

const CARD_PALETTES = [
  { bg: 'linear-gradient(150deg, #1E4068 0%, #2C537E 100%)', fg: '#F8F6F1' },
  { bg: 'linear-gradient(150deg, #284B44 0%, #3A675D 100%)', fg: '#F6F5F0' },
  { bg: 'linear-gradient(150deg, #4B3F35 0%, #665649 100%)', fg: '#F8F4EE' },
  { bg: 'linear-gradient(150deg, #3B3B58 0%, #525175 100%)', fg: '#F7F6FA' },
];

export function WordVaultView({
  words,
  onAddNew,
  onEditWord,
  onToggleStatus,
  onDeleteWord,
}: WordVaultViewProps) {
  const [viewMode, setViewMode] = useState<'gallery' | 'list'>('gallery');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WordStatus>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [showExportMenu, setShowExportMenu] = useState(false);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    words.forEach((w) => w.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [words]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return words
      .filter((w) => {
        if (statusFilter !== 'all' && w.status !== statusFilter) return false;
        if (tagFilter !== 'all' && !w.tags.includes(tagFilter)) return false;
        if (q) {
          const hay = `${w.word} ${w.meaning} ${w.nepaliGloss} ${w.contextSentence} ${w.sourceTitle} ${w.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.savedAt - a.savedAt);
  }, [words, query, statusFilter, tagFilter]);

  function speakWord(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const spoken = normalizeForSpeech(text);
    if (!spoken) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(spoken);
    u.rate = 0.92;
    u.lang = 'en-US';
    try {
      window.speechSynthesis.speak(u);
    } catch {
      // Safe fallback
    }
  }

  const learnedCount = words.filter((w) => w.status === 'learned').length;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 sm:pt-10 md:pb-16">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1
            className="font-display text-3xl font-semibold tracking-tight"
            style={{ color: 'var(--fr-ink)', textWrap: 'balance' }}
          >
            Personal Word Vault
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--fr-muted)' }}>
            {words.length} saved · {learnedCount} learned · stored privately on your device
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              disabled={words.length === 0}
              onClick={() => setShowExportMenu((v) => !v)}
              className="flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export
            </button>

            {showExportMenu && (
              <div
                className="absolute right-0 z-20 mt-1.5 w-44 rounded-lg border p-1 shadow-lg"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    exportVaultAsJSON(filtered);
                    setShowExportMenu(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-medium"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Download JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportVaultAsCSV(filtered);
                    setShowExportMenu(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-medium"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportVaultAsMarkdown(filtered);
                    setShowExportMenu(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-medium"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Download Markdown
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onAddNew}
            className="flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fr-accent)',
              color: 'var(--fr-accent-ink)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Word
          </button>
        </div>
      </div>

      {/* Search, Filters & View Switcher */}
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--fr-muted)' }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search words, meanings, or sources…"
            aria-label="Search word vault"
            className="min-h-[42px] w-full rounded-lg border py-2 pr-3 pl-10 text-sm"
            style={{
              backgroundColor: 'var(--fr-surface)',
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status filter */}
          <div
            className="flex items-center gap-1 rounded-lg p-1"
            style={{ backgroundColor: 'var(--fr-surface-alt)' }}
          >
            {(['all', 'reviewing', 'learned'] as const).map((s) => {
              const active = statusFilter === s;
              const label = s === 'all' ? 'All' : s === 'reviewing' ? 'Reviewing' : 'Learned';
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className="min-h-[34px] cursor-pointer rounded-md px-3 text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--fr-surface)' : 'transparent',
                    color: active ? 'var(--fr-accent)' : 'var(--fr-muted)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {allTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label="Filter by tag"
              className="min-h-[40px] rounded-lg border px-2.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            >
              <option value="all">All tags</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}

          {/* Gallery / List toggle */}
          <div
            className="flex items-center gap-1 rounded-lg p-1"
            style={{ backgroundColor: 'var(--fr-surface-alt)' }}
            role="group"
            aria-label="View format"
          >
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              className="flex min-h-[34px] cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs font-medium"
              style={{
                backgroundColor: viewMode === 'gallery' ? 'var(--fr-surface)' : 'transparent',
                color: viewMode === 'gallery' ? 'var(--fr-accent)' : 'var(--fr-muted)',
              }}
              aria-label="Visual gallery view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Gallery</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="flex min-h-[34px] cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs font-medium"
              style={{
                backgroundColor: viewMode === 'list' ? 'var(--fr-surface)' : 'transparent',
                color: viewMode === 'list' ? 'var(--fr-accent)' : 'var(--fr-muted)',
              }}
              aria-label="List view"
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div
          className="rounded-xl border px-6 py-14 text-center"
          style={{ borderColor: 'var(--fr-border)', backgroundColor: 'var(--fr-surface)' }}
        >
          <p className="font-display text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
            {words.length === 0 ? 'Your Word Vault is ready' : 'No matching words found'}
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--fr-muted)' }}>
            {words.length === 0
              ? 'Select any word while reading to save its meaning, Nepali gloss, and source sentence.'
              : 'Try clearing your search or status filter.'}
          </p>
        </div>
      ) : viewMode === 'gallery' ? (
        /* Visual Gallery View */
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const palette = CARD_PALETTES[item.cardPalette % CARD_PALETTES.length];
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                }}
              >
                {/* Stylized Typographic Visual Card Header */}
                <div
                  className="relative flex min-h-[148px] flex-col justify-between p-5"
                  style={{ background: palette.bg, color: palette.fg }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs opacity-80">
                      {item.partOfSpeech || 'expression'}
                      {item.pronunciation ? ` · ${item.pronunciation}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakWord(item.word)}
                      className="flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-full bg-white/15 transition-colors hover:bg-white/25"
                      aria-label={`Pronounce ${item.word}`}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div>
                    <h2 className="font-display text-2xl font-semibold leading-tight">
                      {item.word}
                    </h2>
                    {item.nepaliGloss && (
                      <p className="mt-1.5 text-sm opacity-90">{item.nepaliGloss}</p>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--fr-ink)' }}>
                    {item.meaning}
                  </p>

                  {item.contextSentence && (
                    <p
                      className="mt-3 font-reading-serif text-xs italic leading-relaxed"
                      style={{ color: 'var(--fr-muted)' }}
                    >
                      “{item.contextSentence}”
                    </p>
                  )}

                  <div
                    className="mt-auto pt-4 text-xs"
                    style={{ color: 'var(--fr-muted)' }}
                  >
                    <div className="flex flex-wrap items-center gap-x-1.5">
                      <span>{item.sourceTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(item.savedAt).toLocaleDateString()}</span>
                      {item.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.tags.join(', ')}</span>
                        </>
                      )}
                    </div>

                    <div
                      className="mt-3 flex items-center justify-between gap-2 border-t pt-3"
                      style={{ borderColor: 'var(--fr-border)' }}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleStatus(item.id)}
                        className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
                        style={{
                          borderColor: item.status === 'learned' ? 'var(--fr-accent)' : 'var(--fr-border)',
                          backgroundColor: item.status === 'learned' ? 'var(--fr-accent-soft)' : 'transparent',
                          color: item.status === 'learned' ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                        }}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {item.status === 'learned' ? 'Learned' : 'Mark learned'}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditWord(item)}
                          className="flex min-h-[34px] min-w-[34px] cursor-pointer items-center justify-center rounded-lg"
                          style={{ color: 'var(--fr-muted)' }}
                          aria-label={`Edit ${item.word}`}
                        >
                          <PencilLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWord(item.id)}
                          className="flex min-h-[34px] min-w-[34px] cursor-pointer items-center justify-center rounded-lg"
                          style={{ color: 'var(--fr-muted)' }}
                          aria-label={`Delete ${item.word}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* List View */
        <div
          className="divide-y rounded-xl border"
          style={{
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border)',
          }}
        >
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
              style={{ borderColor: 'var(--fr-border)' }}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="font-display text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
                    {item.word}
                  </span>
                  {item.partOfSpeech && (
                    <span className="text-xs" style={{ color: 'var(--fr-muted)' }}>
                      {item.partOfSpeech}
                    </span>
                  )}
                  {item.nepaliGloss && (
                    <span className="text-xs font-medium" style={{ color: 'var(--fr-accent)' }}>
                      {item.nepaliGloss}
                    </span>
                  )}
                </div>

                <p className="text-sm" style={{ color: 'var(--fr-ink-secondary)' }}>
                  {item.meaning}
                </p>

                {item.contextSentence && (
                  <p className="font-reading-serif text-xs italic" style={{ color: 'var(--fr-muted)' }}>
                    “{item.contextSentence}”
                  </p>
                )}

                <p className="text-xs" style={{ color: 'var(--fr-muted)' }}>
                  {item.status === 'learned' ? 'Learned' : 'Reviewing'} · {item.sourceTitle} ·{' '}
                  {new Date(item.savedAt).toLocaleDateString()}
                  {item.tags.length > 0 ? ` · ${item.tags.join(', ')}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => speakWord(item.word)}
                  className="flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg border"
                  style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-ink-secondary)' }}
                  aria-label={`Pronounce ${item.word}`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStatus(item.id)}
                  className="min-h-[36px] cursor-pointer rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                  style={{
                    borderColor: item.status === 'learned' ? 'var(--fr-accent)' : 'var(--fr-border)',
                    color: item.status === 'learned' ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                  }}
                >
                  {item.status === 'learned' ? 'Learned' : 'Review'}
                </button>
                <button
                  type="button"
                  onClick={() => onEditWord(item)}
                  className="flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg border"
                  style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-muted)' }}
                  aria-label={`Edit ${item.word}`}
                >
                  <PencilLine className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteWord(item.id)}
                  className="flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg border"
                  style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-muted)' }}
                  aria-label={`Delete ${item.word}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
