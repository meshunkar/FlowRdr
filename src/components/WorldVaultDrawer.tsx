import {
  BookMarked,
  Check,
  Copy,
  Lightbulb,
  NotebookPen,
  Plus,
  Quote,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { WorldVaultCategory, WorldVaultItem } from '../types';

export interface WorldVaultPrefill {
  category?: WorldVaultCategory;
  title?: string;
  content?: string;
  sourceTitle?: string;
  bookId?: string;
  chapterIndex?: number;
  groupIndex?: number;
}

interface WorldVaultDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: WorldVaultItem[];
  onAddItem: (item: WorldVaultItem) => void;
  onDeleteItem: (id: string) => void;
  prefill?: WorldVaultPrefill | null;
  activeBookTitle?: string;
  activeBookId?: string;
  activeChapterIndex?: number;
  activeGroupIndex?: number;
}

const CATEGORIES: Array<{
  id: WorldVaultCategory;
  label: string;
  shortLabel: string;
  icon: typeof Quote;
  placeholderTitle: string;
  placeholderContent: string;
}> = [
  {
    id: 'quote',
    label: 'Saved Quotes',
    shortLabel: 'Quotes',
    icon: Quote,
    placeholderTitle: 'Short label or speaker (optional)',
    placeholderContent: 'Paste or type a memorable passage…',
  },
  {
    id: 'note',
    label: 'Notes',
    shortLabel: 'Notes',
    icon: NotebookPen,
    placeholderTitle: 'Note heading',
    placeholderContent: 'Write your reflection, question, or takeaway…',
  },
  {
    id: 'term',
    label: 'Key Terms',
    shortLabel: 'Terms',
    icon: BookMarked,
    placeholderTitle: 'Key term',
    placeholderContent: 'Definition or how it appears in context…',
  },
  {
    id: 'concept',
    label: 'World Concepts',
    shortLabel: 'Concepts',
    icon: Lightbulb,
    placeholderTitle: 'Concept, place, or motif',
    placeholderContent: 'Describe the idea, theme, or relationship…',
  },
];

export function WorldVaultDrawer({
  isOpen,
  onClose,
  items,
  onAddItem,
  onDeleteItem,
  prefill,
  activeBookTitle,
  activeBookId,
  activeChapterIndex,
  activeGroupIndex,
}: WorldVaultDrawerProps) {
  const [activeCategory, setActiveCategory] = useState<WorldVaultCategory>('quote');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (prefill) {
      if (prefill.category) setActiveCategory(prefill.category);
      setTitle(prefill.title ?? '');
      setContent(prefill.content ?? '');
    }
  }, [isOpen, prefill]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const counts = useMemo(() => {
    const map: Record<WorldVaultCategory, number> = {
      quote: 0,
      note: 0,
      term: 0,
      concept: 0,
    };
    for (const item of items) {
      map[item.category] = (map[item.category] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => item.category === activeCategory)
      .filter((item) => {
        if (!q) return true;
        return `${item.title} ${item.content} ${item.sourceTitle ?? ''}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [items, activeCategory, query]);

  if (!isOpen) return null;

  const meta = CATEGORIES.find((c) => c.id === activeCategory) ?? CATEGORIES[0];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedContent = content.trim();
    const trimmedTitle = title.trim();
    if (!trimmedContent && !trimmedTitle) return;

    const newItem: WorldVaultItem = {
      id: `wv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: activeCategory,
      title: trimmedTitle,
      content: trimmedContent || trimmedTitle,
      sourceTitle: prefill?.sourceTitle ?? activeBookTitle,
      bookId: prefill?.bookId ?? activeBookId,
      chapterIndex: prefill?.chapterIndex ?? activeChapterIndex,
      groupIndex: prefill?.groupIndex ?? activeGroupIndex,
      createdAt: Date.now(),
    };
    onAddItem(newItem);
    setTitle('');
    setContent('');
  }

  async function handleCopy(item: WorldVaultItem) {
    const text = item.title ? `${item.title}\n${item.content}` : item.content;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="World Vault"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className="relative flex h-full w-full max-w-md flex-col border-l shadow-2xl"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border-strong)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--fr-border)' }}
        >
          <div>
            <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
              World Vault
            </h2>
            <p className="text-xs" style={{ color: 'var(--fr-muted)' }}>
              Quotes, notes, key terms &amp; world concepts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors"
            style={{
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-muted)',
            }}
            aria-label="Close World Vault"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category tabs */}
        <div
          className="grid grid-cols-4 gap-1 border-b px-3 py-2"
          style={{ borderColor: 'var(--fr-border)', backgroundColor: 'var(--fr-canvas)' }}
          role="tablist"
          aria-label="World Vault categories"
        >
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveCategory(cat.id)}
                className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--fr-accent-soft)' : 'transparent',
                  color: active ? 'var(--fr-accent)' : 'var(--fr-muted)',
                }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {cat.shortLabel}
                  {counts[cat.id] > 0 && (
                    <span className="font-mono-num ml-1 opacity-75">{counts[cat.id]}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Compact Add Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-2.5 border-b px-5 py-4"
          style={{ borderColor: 'var(--fr-border)' }}
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={meta.placeholderTitle}
            className="w-full rounded-lg border px-3 py-2 text-xs outline-none transition-colors"
            style={{
              backgroundColor: 'var(--fr-canvas)',
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink)',
            }}
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={meta.placeholderContent}
            rows={2}
            className="w-full resize-none rounded-lg border px-3 py-2 text-xs leading-relaxed outline-none transition-colors"
            style={{
              backgroundColor: 'var(--fr-canvas)',
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink)',
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px]" style={{ color: 'var(--fr-muted)' }}>
              {activeBookTitle ? `Source: ${activeBookTitle}` : 'Saved locally'}
            </span>
            <button
              type="submit"
              disabled={!title.trim() && !content.trim()}
              className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity disabled:opacity-40 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--fr-accent)',
                color: 'var(--fr-accent-ink)',
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Save {meta.shortLabel.slice(0, -1)}
            </button>
          </div>
        </form>

        {/* Search & Items List */}
        <div className="flex min-h-0 flex-1 flex-col">
          {counts[activeCategory] > 3 && (
            <div className="px-5 pt-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${meta.label.toLowerCase()}…`}
                className="w-full rounded-lg border px-3 py-1.5 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--fr-canvas)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink)',
                }}
              />
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {filtered.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-10 text-center"
                style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-muted)' }}
              >
                <meta.icon className="mb-2 h-5 w-5 opacity-60" aria-hidden="true" />
                <p className="text-sm font-medium" style={{ color: 'var(--fr-ink-secondary)' }}>
                  No {meta.label.toLowerCase()} yet
                </p>
                <p className="mt-1 max-w-[24ch] text-xs">
                  Add one above or select any phrase in the reader to save it here.
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {filtered.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border p-3.5 transition-colors"
                    style={{
                      backgroundColor: 'var(--fr-canvas)',
                      borderColor: 'var(--fr-border)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        {item.title && (
                          <h3
                            className="text-xs font-semibold tracking-wide"
                            style={{ color: 'var(--fr-accent)' }}
                          >
                            {item.title}
                          </h3>
                        )}
                        <p
                          className={`text-sm leading-relaxed ${
                            item.category === 'quote' ? 'font-reading-serif italic' : ''
                          }`}
                          style={{ color: 'var(--fr-ink)' }}
                        >
                          {item.category === 'quote' ? `“${item.content}”` : item.content}
                        </p>
                        {item.sourceTitle && (
                          <p className="text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                            {item.sourceTitle}
                            {typeof item.chapterIndex === 'number'
                              ? ` · Ch. ${item.chapterIndex + 1}`
                              : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(item)}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors hover:opacity-100"
                          style={{ color: 'var(--fr-muted)' }}
                          aria-label="Copy entry"
                          title="Copy"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors"
                          style={{ color: 'var(--fr-muted)' }}
                          aria-label="Delete entry"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
