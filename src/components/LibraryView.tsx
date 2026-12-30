import {
  BookOpen,
  Check,
  CloudDownload,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchOpenLibraryCatalogDirect } from '../lib/directCatalogFallback';
import { safeFetchJson } from '../lib/safeFetchJson';
import type {
  BookCategory,
  GutendexBook,
  LibraryBook,
  ReadingHistoryItem,
  ReadingLevel,
} from '../types';

interface LibraryViewProps {
  books: LibraryBook[];
  history: ReadingHistoryItem[];
  activeBookId: string;
  onOpenBook: (bookId: string, chapterIndex?: number) => void;
  onDownloadOffline: (book: LibraryBook) => Promise<void>;
  onSaveGutendexBook: (gBook: GutendexBook, openAfter?: boolean) => Promise<LibraryBook>;
  onDeleteBook: (bookId: string) => void;
}

type LibraryTab = 'browse' | 'saved';

const TOPIC_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'fiction', label: 'Fiction' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'science', label: 'Science' },
  { id: 'philosophy', label: 'Philosophy' },
  { id: 'short stories', label: 'Short Stories' },
  { id: 'history', label: 'History' },
  { id: 'poetry', label: 'Poetry' },
];

const SAVED_CATEGORIES: Array<BookCategory | 'All'> = [
  'All',
  'Short Story',
  'Essay',
  'Speech',
  'Classic Fiction',
  'Fiction',
  'Science',
  'History',
  'Philosophy',
  'Poetry',
  'Adventure',
  'Imported',
];

const SAVED_LEVELS: Array<ReadingLevel | 'All'> = ['All', 'Beginner', 'Intermediate', 'Advanced'];

const PAGE_STEP = 16;

const COVER_TONES = ['#1E4068', '#284B44', '#4B3F35', '#3B3B58', '#2C4A5E', '#46394A'];

function toneForId(id: number): string {
  return COVER_TONES[Math.abs(id) % COVER_TONES.length];
}

function formatDownloads(count: number, source?: string): string {
  const unit = source === 'openlibrary' ? 'editions' : 'downloads';
  if (count >= 1000) return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k ${unit}`;
  if (count > 0) return `${count} ${unit}`;
  return 'Public domain';
}

function primarySubjectLabel(book: GutendexBook): string {
  const raw = book.bookshelves[0] || book.subjects[0] || 'Classic';
  return raw
    .replace(/^Category:\s*/i, '')
    .replace(/^Browsing:\s*/i, '')
    .split('--')[0]
    .trim()
    .slice(0, 28);
}

function CatalogCover({
  book,
  onClick,
}: {
  book: GutendexBook;
  onClick: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const tone = toneForId(book.id);
  const showImage = Boolean(book.coverUrl) && !imgFailed;

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative aspect-[3/4] w-full cursor-pointer overflow-hidden text-left"
      style={{ backgroundColor: tone }}
      aria-label={`Preview or open ${book.title}`}
    >
      {showImage ? (
        <img
          src={book.coverUrl!}
          alt={`Cover of ${book.title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col justify-between p-5"
          style={{
            background: `linear-gradient(155deg, ${tone}, #121a24)`,
            color: '#F5F2EB',
          }}
        >
          <span className="text-[11px] opacity-80">{primarySubjectLabel(book)}</span>
          <div>
            <p className="font-display line-clamp-4 text-lg leading-snug font-semibold">
              {book.title}
            </p>
            <p className="mt-2 line-clamp-2 text-xs opacity-80">{book.author}</p>
          </div>
          <svg
            viewBox="0 0 120 12"
            className="h-3 w-full opacity-50"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M0 6 H38 M44 6 H76 M82 6 H120"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}
    </button>
  );
}

function SavedBookCover({
  book,
  onClick,
}: {
  book: LibraryBook;
  onClick: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(book.coverImage) && !imgFailed;

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative aspect-[3/4] w-full cursor-pointer overflow-hidden text-left"
      style={{ backgroundColor: book.coverTone || '#243447' }}
      aria-label={`Open ${book.title}`}
    >
      {showImage ? (
        <img
          src={book.coverImage!}
          alt={`Book cover for ${book.title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col justify-between p-5"
          style={{
            background: `linear-gradient(155deg, ${book.coverTone || '#1E4068'}, #121a24)`,
            color: '#F5F2EB',
          }}
        >
          <span className="text-[11px] opacity-80">
            {book.category} · {book.year || 'Offline'}
          </span>
          <div>
            <p className="font-display line-clamp-4 text-xl leading-snug font-semibold">
              {book.title}
            </p>
            <p className="mt-2 line-clamp-1 text-xs opacity-80">{book.author}</p>
          </div>
          <svg
            viewBox="0 0 120 12"
            className="h-3 w-full opacity-50"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M0 6 H38 M44 6 H76 M82 6 H120"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}
    </button>
  );
}

export function LibraryView({
  books,
  history,
  activeBookId,
  onOpenBook,
  onDownloadOffline,
  onSaveGutendexBook,
  onDeleteBook,
}: LibraryViewProps) {
  const [activeTab, setActiveTab] = useState<LibraryTab>('browse');

  // Gutendex catalog state
  const [catalogQuery, setCatalogQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [catalogPool, setCatalogPool] = useState<GutendexBook[]>([]);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_STEP);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [hasNextPage, setHasNextPage] = useState<boolean>(false);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [savingCatalogId, setSavingCatalogId] = useState<number | null>(null);
  const [catalogNotice, setCatalogNotice] = useState<{ text: string; isError?: boolean; gutenbergUrl?: string } | null>(null);

  // My Saved Books state
  const [savedQuery, setSavedQuery] = useState('');
  const [savedCategory, setSavedCategory] = useState<BookCategory | 'All'>('All');
  const [savedLevel, setSavedLevel] = useState<ReadingLevel | 'All'>('All');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const savedBooks = useMemo(
    () => books.filter((b) => b.isOfflineSaved || b.isImported),
    [books]
  );

  // Lookup helper for saved public-domain books by Gutenberg ID or Open Library ID
  const findSavedMatch = useCallback(
    (gBook: GutendexBook): LibraryBook | undefined => {
      const gutId = gBook.gutenbergId ? String(gBook.gutenbergId) : '';
      const stableId = gutId ? `gutendex-${gutId}` : `ol-${gBook.id}`;
      return books.find(
        (b) =>
          b.isOfflineSaved &&
          (b.id === stableId || (gutId && String(b.gutenbergId) === gutId))
      );
    },
    [books]
  );

  const resumeBook = useMemo(() => {
    const withProgress = books
      .filter((b) => b.lastReadAt)
      .sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
    return withProgress[0] || books.find((b) => b.id === activeBookId) || null;
  }, [books, activeBookId]);

  const fetchCatalogPage = useCallback(
    async (page: number, search: string, topic: string, append: boolean) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingCatalog(true);
        setCatalogError(null);
      }

      try {
        const params = new URLSearchParams({ page: String(page) });
        if (search.trim()) params.set('search', search.trim());
        if (topic && topic !== 'all') params.set('topic', topic);

        let incoming: GutendexBook[] = [];
        let nextTotalCount = 0;
        let nextHasNext = false;

        try {
          const data = await safeFetchJson<{
            books?: GutendexBook[];
            count?: number;
            hasNext?: boolean;
            error?: string;
          }>(`/api/gutendex?${params.toString()}`, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });

          incoming = Array.isArray(data.books) ? data.books : [];
          nextTotalCount = typeof data.count === 'number' ? data.count : incoming.length;
          nextHasNext = Boolean(data.hasNext);
        } catch (proxyErr) {
          if ((proxyErr as { name?: string })?.name === 'AbortError') throw proxyErr;
          // Graceful fallback: query Open Library directly (CORS-enabled JSON API)
          // when /api/gutendex is unavailable, timed out, or returning HTML on a static/unrouted deploy.
          const fallback = await fetchOpenLibraryCatalogDirect(
            { page, search, topic },
            controller.signal
          );
          incoming = fallback.books;
          nextTotalCount = fallback.count;
          nextHasNext = fallback.hasNext;
        }

        setTotalCount(nextTotalCount);
        setCurrentPage(page);
        setHasNextPage(nextHasNext);

        if (append) {
          setCatalogPool((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            const uniqueNew = incoming.filter((x) => !seen.has(x.id));
            return [...prev, ...uniqueNew];
          });
          setVisibleCount((prev) => prev + PAGE_STEP);
        } else {
          setCatalogPool(incoming);
          setVisibleCount(PAGE_STEP);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to connect to the free book catalog. You can still read your saved books offline.';
        setCatalogError(msg);
      } finally {
        setIsLoadingCatalog(false);
        setIsLoadingMore(false);
      }
    },
    []
  );

  // Initial load + reload on topic or submitted search change
  useEffect(() => {
    void fetchCatalogPage(1, submittedQuery, selectedTopic, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchCatalogPage, submittedQuery, selectedTopic]);

  async function handleLoadMore() {
    // Serve buffered items from the current 32-item Gutendex page instantly first
    if (visibleCount < catalogPool.length) {
      setVisibleCount((prev) => prev + PAGE_STEP);
      return;
    }
    if (hasNextPage && !isLoadingMore) {
      await fetchCatalogPage(currentPage + 1, submittedQuery, selectedTopic, true);
    }
  }

  async function handleDownloadCatalogBook(gBook: GutendexBook, openAfter: boolean) {
    const existing = findSavedMatch(gBook);
    if (existing && openAfter) {
      onOpenBook(existing.id, existing.lastChapterIndex);
      return;
    }

    setSavingCatalogId(gBook.id);
    setCatalogNotice(null);
    try {
      const saved = await onSaveGutendexBook(gBook, openAfter);
      if (!openAfter) {
        setCatalogNotice({
          text: `Saved "${saved.title}" (${saved.wordCount.toLocaleString()} words) to My Saved Books for offline reading.`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not download plain text directly for this title.';
      setCatalogNotice({
        text: `${msg} You can open the book page directly on Project Gutenberg or download a TXT/EPUB file and import it.`,
        isError: true,
        gutenbergUrl: gBook.gutenbergUrl,
      });
    } finally {
      setSavingCatalogId(null);
    }
  }

  async function handleRefreshSavedBook(book: LibraryBook) {
    setDownloadingId(book.id);
    setSavedNotice(null);
    try {
      await onDownloadOffline(book);
      setSavedNotice(`Updated "${book.title}" for offline reading.`);
    } catch (err) {
      setSavedNotice(
        err instanceof Error
          ? err.message
          : `Saved built-in offline edition of "${book.title}".`
      );
    } finally {
      setDownloadingId(null);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = catalogQuery.trim();
    if (trimmed && selectedTopic !== 'all') {
      // Search across the entire public-domain catalog so a prior genre chip never hides matches
      setSelectedTopic('all');
    }
    setSubmittedQuery(trimmed);
  }

  function handleSelectTopic(topicId: string) {
    setSelectedTopic(topicId);
    if (submittedQuery || catalogQuery.trim()) {
      setCatalogQuery('');
      setSubmittedQuery('');
    }
  }

  const visibleCatalog = useMemo(
    () => catalogPool.slice(0, visibleCount),
    [catalogPool, visibleCount]
  );

  const canLoadMore = visibleCount < catalogPool.length || hasNextPage;

  const filteredSaved = useMemo(() => {
    const q = savedQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (!b.isOfflineSaved && !b.isImported) return false;
      if (savedCategory !== 'All' && b.category !== savedCategory) return false;
      if (savedLevel !== 'All' && b.level !== savedLevel) return false;
      if (q) {
        const hay = `${b.title} ${b.author} ${b.description} ${b.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [books, savedQuery, savedCategory, savedLevel]);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 sm:pt-10 md:pb-16">
      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1
            className="font-display text-3xl font-semibold tracking-tight"
            style={{ color: 'var(--fr-ink)', textWrap: 'balance' }}
          >
            Free Books Library
          </h1>
          <p className="mt-1.5 max-w-xl text-sm" style={{ color: 'var(--fr-muted)' }}>
            Explore over a million free public-domain books via Open Library and Project Gutenberg, save any title offline in one tap, and read inside FlowRdr.
          </p>
        </div>

        {/* Clean Segmented Tabs */}
        <div
          className="inline-flex items-center gap-1 rounded-lg p-1 self-start sm:self-auto"
          style={{ backgroundColor: 'var(--fr-surface-alt)' }}
          role="tablist"
          aria-label="Library sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'browse'}
            onClick={() => setActiveTab('browse')}
            className="min-h-[38px] cursor-pointer rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: activeTab === 'browse' ? 'var(--fr-surface)' : 'transparent',
              color: activeTab === 'browse' ? 'var(--fr-accent)' : 'var(--fr-muted)',
              boxShadow: activeTab === 'browse' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            }}
          >
            Browse Catalog
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'saved'}
            onClick={() => setActiveTab('saved')}
            className="min-h-[38px] cursor-pointer rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: activeTab === 'saved' ? 'var(--fr-surface)' : 'transparent',
              color: activeTab === 'saved' ? 'var(--fr-accent)' : 'var(--fr-muted)',
              boxShadow: activeTab === 'saved' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            }}
          >
            My Saved Books
            <span className="font-mono-num ml-1.5 opacity-75">{savedBooks.length}</span>
          </button>
        </div>
      </div>

      {/* Resume Reading Anchor */}
      {resumeBook && (
        <div
          className="mb-8 flex flex-col justify-between gap-4 rounded-xl border p-5 sm:flex-row sm:items-center"
          style={{
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border)',
          }}
        >
          <div className="min-w-0">
            <p className="text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              Continue reading · {resumeBook.author}
              {resumeBook.chapters.length > 1
                ? ` · Chapter ${resumeBook.lastChapterIndex + 1} of ${resumeBook.chapters.length}`
                : ''}
            </p>
            <h2 className="font-display mt-1 text-xl font-semibold" style={{ color: 'var(--fr-ink)' }}>
              {resumeBook.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenBook(resumeBook.id, resumeBook.lastChapterIndex)}
            className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--fr-accent)',
              color: 'var(--fr-accent-ink)',
            }}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Resume Reading
          </button>
        </div>
      )}

      {/* ==================== TAB 1: BROWSE CATALOG (GUTENDEX) ==================== */}
      {activeTab === 'browse' && (
        <div>
          {/* Search Bar & Topic Filters */}
          <div className="mb-6 space-y-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <form onSubmit={handleSearchSubmit} className="flex w-full gap-2 md:max-w-lg">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--fr-muted)' }}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={catalogQuery}
                    onChange={(e) => {
                      setCatalogQuery(e.target.value);
                      if (!e.target.value.trim() && submittedQuery) {
                        setSubmittedQuery('');
                      }
                    }}
                    placeholder="Search any title or author (e.g., Austen, Darwin, Plato)…"
                    aria-label="Search free public-domain catalog by title or author"
                    className="min-h-[42px] w-full rounded-lg border py-2 pr-9 pl-10 text-sm"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border)',
                      color: 'var(--fr-ink)',
                    }}
                  />
                  {catalogQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setCatalogQuery('');
                        setSubmittedQuery('');
                      }}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer p-1"
                      style={{ color: 'var(--fr-muted)' }}
                      aria-label="Clear search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] cursor-pointer rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                  style={{
                    backgroundColor: 'var(--fr-accent)',
                    color: 'var(--fr-accent-ink)',
                  }}
                >
                  Search
                </button>
              </form>

              <p className="font-mono-num text-xs whitespace-nowrap" style={{ color: 'var(--fr-muted)' }}>
                {isLoadingCatalog
                  ? 'Loading books…'
                  : submittedQuery
                    ? totalCount > 0
                      ? `${totalCount.toLocaleString()} results for “${submittedQuery}”`
                      : `No results for “${submittedQuery}”`
                    : selectedTopic === 'all'
                      ? 'Curated mix · classics, science, philosophy & stories'
                      : totalCount > 0
                        ? `${totalCount.toLocaleString()} titles`
                        : 'No results'}
              </p>
            </div>

            {/* Category / Genre Filter Chips */}
            <div
              role="group"
              aria-label="Filter books by genre"
              className="flex flex-wrap items-center gap-2 pb-1"
            >
              {TOPIC_FILTERS.map((topic) => {
                const active = selectedTopic === topic.id && !submittedQuery;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectTopic(topic.id)}
                    className="min-h-[36px] cursor-pointer rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: active ? 'var(--fr-accent)' : 'var(--fr-surface)',
                      borderColor: active ? 'var(--fr-accent)' : 'var(--fr-border)',
                      color: active ? 'var(--fr-accent-ink)' : 'var(--fr-ink-secondary)',
                    }}
                  >
                    {topic.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Notice (Save success or graceful download fallback) */}
          {catalogNotice && (
            <div
              role={catalogNotice.isError ? 'alert' : 'status'}
              className="mb-6 flex flex-col gap-2 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              style={{
                borderColor: 'var(--fr-border-strong)',
                backgroundColor: 'var(--fr-surface-alt)',
                color: 'var(--fr-ink)',
              }}
            >
              <span>{catalogNotice.text}</span>
              <div className="flex items-center gap-3 shrink-0">
                {catalogNotice.gutenbergUrl ? (
                  <a
                    href={catalogNotice.gutenbergUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold underline underline-offset-4 whitespace-nowrap"
                    style={{ color: 'var(--fr-accent)' }}
                  >
                    Open on Gutenberg
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('saved')}
                    className="cursor-pointer text-xs font-semibold underline underline-offset-4 whitespace-nowrap"
                    style={{ color: 'var(--fr-accent)' }}
                  >
                    View Saved Books
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Catalog Error State */}
          {catalogError && !isLoadingCatalog && (
            <div
              role="alert"
              className="mb-6 rounded-xl border px-6 py-10 text-center"
              style={{
                borderColor: 'var(--fr-border)',
                backgroundColor: 'var(--fr-surface)',
              }}
            >
              <p className="font-display text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
                Could not reach the online catalog
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed" style={{ color: 'var(--fr-muted)' }}>
                {catalogError} Your downloaded and built-in classics are still ready offline in My Saved Books.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void fetchCatalogPage(1, submittedQuery, selectedTopic, false)}
                  className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-4 text-xs font-semibold"
                  style={{
                    borderColor: 'var(--fr-border-strong)',
                    color: 'var(--fr-ink)',
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('saved')}
                  className="min-h-[40px] cursor-pointer rounded-lg px-4 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--fr-accent)',
                    color: 'var(--fr-accent-ink)',
                  }}
                >
                  Go to My Saved Books
                </button>
              </div>
            </div>
          )}

          {/* Loading Skeleton */}
          {isLoadingCatalog && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-xl border"
                  style={{
                    borderColor: 'var(--fr-border)',
                    backgroundColor: 'var(--fr-surface)',
                  }}
                >
                  <div
                    className="aspect-[3/4] w-full animate-pulse"
                    style={{ backgroundColor: 'var(--fr-surface-alt)' }}
                  />
                  <div className="space-y-2 p-4">
                    <div
                      className="h-3 w-1/2 animate-pulse rounded"
                      style={{ backgroundColor: 'var(--fr-surface-alt)' }}
                    />
                    <div
                      className="h-4 w-4/5 animate-pulse rounded"
                      style={{ backgroundColor: 'var(--fr-surface-alt)' }}
                    />
                    <div
                      className="h-3 w-2/3 animate-pulse rounded"
                      style={{ backgroundColor: 'var(--fr-surface-alt)' }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoadingCatalog && !catalogError && visibleCatalog.length === 0 && (
            <div
              className="rounded-xl border px-6 py-12 text-center"
              style={{
                borderColor: 'var(--fr-border)',
                backgroundColor: 'var(--fr-surface)',
              }}
            >
              <p className="text-sm font-medium" style={{ color: 'var(--fr-ink)' }}>
                No public-domain books matched your search.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCatalogQuery('');
                  setSubmittedQuery('');
                  setSelectedTopic('all');
                }}
                className="mt-3 cursor-pointer text-xs font-semibold underline underline-offset-4"
                style={{ color: 'var(--fr-accent)' }}
              >
                Reset search &amp; topics
              </button>
            </div>
          )}

          {/* Book Grid */}
          {!isLoadingCatalog && visibleCatalog.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {visibleCatalog.map((gBook) => {
                  const savedBook = findSavedMatch(gBook);
                  const isSaving = savingCatalogId === gBook.id;

                  return (
                    <article
                      key={gBook.id}
                      className="flex flex-col overflow-hidden rounded-xl border"
                      style={{
                        backgroundColor: 'var(--fr-surface)',
                        borderColor: 'var(--fr-border)',
                      }}
                    >
                      <CatalogCover
                        book={gBook}
                        onClick={() => {
                          if (savedBook) {
                            onOpenBook(savedBook.id, savedBook.lastChapterIndex);
                          } else {
                            void handleDownloadCatalogBook(gBook, true);
                          }
                        }}
                      />

                      <div className="flex flex-1 flex-col p-4">
                        <div
                          className="mb-1 flex flex-wrap items-center gap-x-1.5 text-xs"
                          style={{ color: 'var(--fr-muted)' }}
                        >
                          <span className="truncate">{primarySubjectLabel(gBook)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num whitespace-nowrap">
                            {formatDownloads(gBook.downloadCount, gBook.source)}
                          </span>
                          {savedBook && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span style={{ color: 'var(--fr-accent)' }}>Saved</span>
                            </>
                          )}
                        </div>

                        <h3
                          className="font-display line-clamp-2 text-base font-semibold leading-snug"
                          style={{ color: 'var(--fr-ink)' }}
                        >
                          {gBook.title}
                        </h3>
                        <p className="mt-0.5 line-clamp-1 text-xs" style={{ color: 'var(--fr-muted)' }}>
                          {gBook.author}
                        </p>

                        <div className="mt-auto flex items-center gap-2 pt-4">
                          {savedBook ? (
                            <button
                              type="button"
                              onClick={() => onOpenBook(savedBook.id, savedBook.lastChapterIndex)}
                              className="flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--fr-accent)',
                                color: 'var(--fr-accent-ink)',
                              }}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Open in Reader
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleDownloadCatalogBook(gBook, false)}
                              className="flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--fr-accent)',
                                color: 'var(--fr-accent-ink)',
                              }}
                            >
                              <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
                              {isSaving ? 'Downloading…' : 'Download / Save'}
                            </button>
                          )}

                          <a
                            href={gBook.gutenbergUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="View on Project Gutenberg"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border"
                            style={{
                              borderColor: 'var(--fr-border)',
                              color: 'var(--fr-muted)',
                            }}
                            aria-label={`View ${gBook.title} on Project Gutenberg`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Pagination / Load More */}
              {canLoadMore && (
                <div className="mt-10 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoadingMore}
                    onClick={() => void handleLoadMore()}
                    className="min-h-[44px] cursor-pointer rounded-lg border px-6 text-sm font-semibold transition-colors disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border-strong)',
                      color: 'var(--fr-ink)',
                    }}
                  >
                    {isLoadingMore ? 'Loading more books…' : 'Load More Books'}
                  </button>
                  <p className="font-mono-num text-xs" style={{ color: 'var(--fr-muted)' }}>
                    Showing {visibleCatalog.length} of {totalCount.toLocaleString()}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 2: MY SAVED BOOKS ==================== */}
      {activeTab === 'saved' && (
        <div>
          <div className="mb-6 space-y-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="relative w-full md:max-w-sm">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--fr-muted)' }}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={savedQuery}
                  onChange={(e) => setSavedQuery(e.target.value)}
                  placeholder="Filter your saved books…"
                  aria-label="Search saved books"
                  className="min-h-[42px] w-full rounded-lg border py-2 pr-3 pl-10 text-sm"
                  style={{
                    backgroundColor: 'var(--fr-surface)',
                    borderColor: 'var(--fr-border)',
                    color: 'var(--fr-ink)',
                  }}
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {SAVED_LEVELS.map((lvl) => {
                  const active = savedLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSavedLevel(lvl)}
                      className="min-h-[36px] cursor-pointer rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      style={{
                        borderColor: active ? 'var(--fr-accent)' : 'var(--fr-border)',
                        backgroundColor: active ? 'var(--fr-accent-soft)' : 'transparent',
                        color: active ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                      }}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {SAVED_CATEGORIES.filter(
                (cat) => cat === 'All' || savedBooks.some((b) => b.category === cat)
              ).map((cat) => {
                const active = savedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSavedCategory(cat)}
                    className="min-h-[36px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: active ? 'var(--fr-surface-alt)' : 'transparent',
                      color: active ? 'var(--fr-ink)' : 'var(--fr-muted)',
                      borderBottom: active ? '2px solid var(--fr-accent)' : '2px solid transparent',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {savedNotice && (
            <div
              role="status"
              className="mb-6 rounded-lg border px-4 py-2.5 text-sm"
              style={{
                borderColor: 'var(--fr-border-strong)',
                backgroundColor: 'var(--fr-surface-alt)',
                color: 'var(--fr-ink)',
              }}
            >
              {savedNotice}
            </div>
          )}

          {filteredSaved.length === 0 ? (
            <div
              className="rounded-xl border px-6 py-12 text-center"
              style={{ borderColor: 'var(--fr-border)', backgroundColor: 'var(--fr-surface)' }}
            >
              <p className="text-sm font-medium" style={{ color: 'var(--fr-ink)' }}>
                No saved books match your filters.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className="mt-3 cursor-pointer text-xs font-semibold underline underline-offset-4"
                style={{ color: 'var(--fr-accent)' }}
              >
                Browse Free Catalog
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {filteredSaved.map((book) => {
                const isDownloading = downloadingId === book.id;
                const canRemove = Boolean(book.isImported) || !book.id.startsWith('catalog-');
                return (
                  <article
                    key={book.id}
                    className="flex flex-col overflow-hidden rounded-xl border"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border)',
                    }}
                  >
                    <SavedBookCover
                      book={book}
                      onClick={() => onOpenBook(book.id, book.lastChapterIndex)}
                    />

                    <div className="flex flex-1 flex-col p-4">
                      <div
                        className="mb-1 flex flex-wrap items-center gap-x-1.5 text-xs"
                        style={{ color: 'var(--fr-muted)' }}
                      >
                        <span>{book.level}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{book.wordCount.toLocaleString()} w</span>
                        <span aria-hidden="true">·</span>
                        <span style={{ color: 'var(--fr-accent)' }}>Offline</span>
                      </div>

                      <h3
                        className="font-display line-clamp-2 text-base font-semibold leading-snug"
                        style={{ color: 'var(--fr-ink)' }}
                      >
                        {book.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-1 text-xs" style={{ color: 'var(--fr-muted)' }}>
                        {book.author}
                      </p>
                      <p
                        className="mt-2 line-clamp-2 flex-1 text-xs leading-relaxed"
                        style={{ color: 'var(--fr-ink-secondary)' }}
                      >
                        {book.description}
                      </p>

                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.id, book.lastChapterIndex)}
                          className="min-h-[38px] flex-1 cursor-pointer rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--fr-accent)',
                            color: 'var(--fr-accent-ink)',
                          }}
                        >
                          Open
                        </button>

                        {book.gutenbergId && !canRemove && (
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => void handleRefreshSavedBook(book)}
                            title="Fetch full Project Gutenberg text"
                            className="flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center rounded-lg border disabled:opacity-50"
                            style={{
                              borderColor: 'var(--fr-border)',
                              color: 'var(--fr-ink-secondary)',
                            }}
                            aria-label={`Refresh ${book.title} from Project Gutenberg`}
                          >
                            {isDownloading ? (
                              <span className="font-mono-num text-[10px]">…</span>
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}

                        {book.externalUrl && (
                          <a
                            href={book.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="View source on Project Gutenberg"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border"
                            style={{
                              borderColor: 'var(--fr-border)',
                              color: 'var(--fr-muted)',
                            }}
                            aria-label={`View ${book.title} on Project Gutenberg`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}

                        {canRemove && (
                          <button
                            type="button"
                            onClick={() => onDeleteBook(book.id)}
                            title="Remove saved book"
                            className="flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center rounded-lg border"
                            style={{
                              borderColor: 'var(--fr-border)',
                              color: 'var(--fr-muted)',
                            }}
                            aria-label={`Remove ${book.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Reading History */}
          {history.length > 0 && (
            <section className="mt-12 border-t pt-8" style={{ borderColor: 'var(--fr-border)' }}>
              <h2 className="font-display mb-4 text-xl font-semibold" style={{ color: 'var(--fr-ink)' }}>
                Recent Reading History
              </h2>
              <div className="divide-y" style={{ borderColor: 'var(--fr-border)' }}>
                {history.slice(0, 6).map((item) => (
                  <button
                    key={`${item.bookId}-${item.chapterIndex}`}
                    type="button"
                    onClick={() => onOpenBook(item.bookId, item.chapterIndex)}
                    className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 py-3 text-left transition-colors"
                    style={{ borderColor: 'var(--fr-border)' }}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
                        {item.title}
                      </p>
                      <p className="truncate text-xs" style={{ color: 'var(--fr-muted)' }}>
                        {item.author} · {item.chapterTitle}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono-num text-xs font-medium" style={{ color: 'var(--fr-accent)' }}>
                        {item.percentComplete}%
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                        {new Date(item.readAt).toLocaleDateString()}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
