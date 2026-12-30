import { ArrowRight, BookOpen, Bookmark, Clock, Layers } from 'lucide-react';
import { useMemo } from 'react';
import type {
  LibraryBook,
  ReaderBookmark,
  ReadingHistoryItem,
  SavedWord,
  WorldVaultCategory,
  WorldVaultItem,
} from '../types';

interface AnalyticsViewProps {
  books: LibraryBook[];
  history: ReadingHistoryItem[];
  vault: SavedWord[];
  worldVault: WorldVaultItem[];
  bookmarks: ReaderBookmark[];
  currentWpm: number;
  onResumeBook: (bookId: string, chapterIndex?: number, groupIndex?: number) => void;
  onOpenWorldVault: () => void;
}

const WORLD_CATEGORY_LABEL: Record<WorldVaultCategory, string> = {
  quote: 'Saved Quotes',
  note: 'Notes',
  term: 'Key Terms',
  concept: 'World Concepts',
};

export function AnalyticsView({
  books,
  history,
  vault,
  worldVault,
  bookmarks,
  currentWpm,
  onResumeBook,
  onOpenWorldVault,
}: AnalyticsViewProps) {
  const stats = useMemo(() => {
    const historyByBook = new Map<string, ReadingHistoryItem>();
    for (const h of history) {
      const prev = historyByBook.get(h.bookId);
      if (!prev || h.readAt > prev.readAt) historyByBook.set(h.bookId, h);
    }

    let estimatedWordsRead = 0;
    let startedCount = 0;
    let completedCount = 0;

    const bookRows = books
      .map((book) => {
        const hist = historyByBook.get(book.id);
        const chapterFraction =
          book.chapters.length > 0 ? Math.min(1, (book.lastChapterIndex + 1) / book.chapters.length) : 0;
        const pct = hist
          ? Math.max(0, Math.min(100, Math.round(hist.percentComplete)))
          : book.lastGroupIndex > 0 || book.lastChapterIndex > 0
            ? Math.max(1, Math.round(chapterFraction * 100))
            : 0;
        const wordsRead = Math.round((book.wordCount * pct) / 100);
        if (pct > 0 || book.lastReadAt) startedCount += 1;
        if (pct >= 100) completedCount += 1;
        estimatedWordsRead += wordsRead;

        return {
          book,
          pct,
          wordsRead,
          lastReadAt: hist?.readAt ?? book.lastReadAt ?? 0,
          chapterTitle: hist?.chapterTitle ?? book.chapters[book.lastChapterIndex]?.title ?? 'Chapter 1',
        };
      })
      .sort((a, b) => b.lastReadAt - a.lastReadAt || b.pct - a.pct);

    const learnedWords = vault.filter((w) => w.status === 'learned').length;
    const reviewingWords = vault.length - learnedWords;
    const estMinutesRead = currentWpm > 0 ? Math.round(estimatedWordsRead / currentWpm) : 0;

    const categoryCounts: Record<WorldVaultCategory, number> = {
      quote: 0,
      note: 0,
      term: 0,
      concept: 0,
    };
    for (const item of worldVault) {
      categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
    }

    return {
      estimatedWordsRead,
      estMinutesRead,
      startedCount,
      completedCount,
      bookRows,
      learnedWords,
      reviewingWords,
      categoryCounts,
    };
  }, [books, history, vault, worldVault, currentWpm]);

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-28 sm:px-6 sm:pt-10 md:pb-16">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1
            className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
            style={{ color: 'var(--fr-ink)' }}
          >
            Reading Analytics
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--fr-muted)' }}>
            Progress calculated strictly from your local library, pacer pace, and saved vaults.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWorldVault}
          className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium whitespace-nowrap"
          style={{
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border)',
            color: 'var(--fr-ink)',
          }}
        >
          <Layers className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
          Open World Vault
        </button>
      </div>

      {/* Primary real metrics */}
      <div className="mb-8 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div
          className="rounded-xl border p-4"
          style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
        >
          <p className="text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Estimated Words Read
          </p>
          <p className="font-mono-num mt-2 text-2xl font-semibold" style={{ color: 'var(--fr-ink)' }}>
            {stats.estimatedWordsRead.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--fr-muted)' }}>
            {stats.estMinutesRead > 0 ? `~${stats.estMinutesRead} min at ${currentWpm} WPM` : 'Start reading to track'}
          </p>
        </div>

        <div
          className="rounded-xl border p-4"
          style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
        >
          <p className="text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Books Started
          </p>
          <p className="font-mono-num mt-2 text-2xl font-semibold" style={{ color: 'var(--fr-ink)' }}>
            {stats.startedCount}
            <span className="ml-1 text-sm font-normal" style={{ color: 'var(--fr-muted)' }}>
              / {books.length}
            </span>
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--fr-muted)' }}>
            {stats.completedCount} completed
          </p>
        </div>

        <div
          className="rounded-xl border p-4"
          style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
        >
          <p className="text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Current Pacer Pace
          </p>
          <p className="font-mono-num mt-2 text-2xl font-semibold" style={{ color: 'var(--fr-accent)' }}>
            {currentWpm}
            <span className="ml-1 text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              WPM
            </span>
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--fr-muted)' }}>
            {bookmarks.length} saved bookmark{bookmarks.length === 1 ? '' : 's'}
          </p>
        </div>

        <div
          className="rounded-xl border p-4"
          style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
        >
          <p className="text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
            Vault Entries
          </p>
          <p className="font-mono-num mt-2 text-2xl font-semibold" style={{ color: 'var(--fr-ink)' }}>
            {vault.length + worldVault.length}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--fr-muted)' }}>
            {vault.length} words · {worldVault.length} world notes
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Book reading progress */}
        <section
          className="rounded-xl border p-5 lg:col-span-2"
          style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
              <BookOpen className="h-4 w-4" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
              Library Progress
            </h2>
            <span className="font-mono-num text-xs" style={{ color: 'var(--fr-muted)' }}>
              {books.length} title{books.length === 1 ? '' : 's'}
            </span>
          </div>

          <ul className="divide-y" style={{ borderColor: 'var(--fr-border)' }}>
            {stats.bookRows.slice(0, 8).map(({ book, pct, wordsRead, chapterTitle }) => (
              <li
                key={book.id}
                className="flex flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                style={{ borderColor: 'var(--fr-border)' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-medium" style={{ color: 'var(--fr-ink)' }}>
                      {book.title}
                    </p>
                    <span className="font-mono-num shrink-0 text-xs" style={{ color: 'var(--fr-accent)' }}>
                      {pct}%
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--fr-muted)' }}>
                    {book.author} · {chapterTitle} · {wordsRead.toLocaleString()} / {book.wordCount.toLocaleString()} words
                  </p>
                  <div
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--fr-surface-alt)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: 'var(--fr-accent)',
                      }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onResumeBook(book.id, book.lastChapterIndex, book.lastGroupIndex)}
                  className="flex min-h-[34px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                  style={{
                    borderColor: 'var(--fr-border)',
                    color: 'var(--fr-ink-secondary)',
                  }}
                >
                  {pct > 0 ? 'Resume' : 'Read'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Right column: Vocabulary & World Vault breakdown + Bookmarks */}
        <div className="space-y-6">
          <section
            className="rounded-xl border p-5"
            style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
          >
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
              <Clock className="h-4 w-4" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
              Vocabulary Mastery
            </h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--fr-muted)' }}>Learned</span>
                <span className="font-mono-num font-medium" style={{ color: 'var(--fr-ink)' }}>
                  {stats.learnedWords}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--fr-muted)' }}>Reviewing</span>
                <span className="font-mono-num font-medium" style={{ color: 'var(--fr-ink)' }}>
                  {stats.reviewingWords}
                </span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--fr-surface-alt)' }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${vault.length > 0 ? Math.round((stats.learnedWords / vault.length) * 100) : 0}%`,
                    backgroundColor: 'var(--fr-accent)',
                  }}
                />
              </div>
            </div>

            <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--fr-border)' }}>
              <h3 className="mb-2.5 text-xs font-semibold" style={{ color: 'var(--fr-ink-secondary)' }}>
                World Vault Breakdown
              </h3>
              <dl className="space-y-2 text-xs">
                {(['quote', 'note', 'term', 'concept'] as WorldVaultCategory[]).map((cat) => (
                  <div key={cat} className="flex items-center justify-between">
                    <dt style={{ color: 'var(--fr-muted)' }}>{WORLD_CATEGORY_LABEL[cat]}</dt>
                    <dd className="font-mono-num font-medium" style={{ color: 'var(--fr-ink)' }}>
                      {stats.categoryCounts[cat]}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section
            className="rounded-xl border p-5"
            style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
          >
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
              <Bookmark className="h-4 w-4" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
              Recent Bookmarks
            </h2>
            {bookmarks.length === 0 ? (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--fr-muted)' }}>
                Use the bookmark icon in the reader rail to pin moments worth revisiting.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {bookmarks.slice(0, 5).map((bm) => (
                  <li key={bm.id}>
                    <button
                      type="button"
                      onClick={() => onResumeBook(bm.bookId, bm.chapterIndex, bm.groupIndex)}
                      className="w-full cursor-pointer rounded-lg border p-2.5 text-left transition-colors"
                      style={{
                        backgroundColor: 'var(--fr-canvas)',
                        borderColor: 'var(--fr-border)',
                      }}
                    >
                      <p className="truncate text-xs font-medium" style={{ color: 'var(--fr-accent)' }}>
                        {bm.bookTitle} · Ch. {bm.chapterIndex + 1}
                      </p>
                      <p className="mt-0.5 line-clamp-2 font-reading-serif text-xs" style={{ color: 'var(--fr-ink-secondary)' }}>
                        “{bm.snippet}”
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
