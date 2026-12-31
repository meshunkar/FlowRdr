/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { DisplaySettingsDrawer } from './components/DisplaySettingsDrawer';
import { Header } from './components/Header';
import { ImportView } from './components/ImportView';
import { LibraryView } from './components/LibraryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ReaderView } from './components/ReaderView';
import { SaveWordModal } from './components/SaveWordModal';
import { TongueTwistersPractice } from './components/TongueTwistersPractice';
import { WordVaultView } from './components/WordVaultView';
import { WorldVaultDrawer, type WorldVaultPrefill } from './components/WorldVaultDrawer';
import { buildBasicChunks, deriveSimpleView } from './lib/localChunker';
import { safeFetchJson } from './lib/safeFetchJson';
import { CATALOG_BOOKS, INITIAL_VAULT_WORDS } from './lib/sampleLibrary';
import {
  DEFAULT_SETTINGS,
  loadActiveBookId,
  loadBookmarks,
  loadBooks,
  loadChunkCache,
  loadHistory,
  loadSettingsSync,
  loadVault,
  loadWorldVault,
  saveActiveBookId,
  saveBookmarks,
  saveBooks,
  saveChunkCache,
  saveHistory,
  saveSettings,
  saveVault,
  saveWorldVault,
} from './lib/storage';
import { cleanExtractedText, countWords, splitIntoChapters } from './lib/textExtract';
import type {
  AppTab,
  BookCategory,
  ChunkedPassage,
  GutendexBook,
  LibraryBook,
  ReaderBookmark,
  ReaderSettings,
  ReadingHistoryItem,
  SavedWord,
  ThoughtGroup,
  WorldVaultItem,
} from './types';

const GUTENDEX_TONES = ['#1E4068', '#284B44', '#4B3F35', '#3B3B58', '#2C4A5E', '#46394A'];

function inferCategoryFromGutendex(gBook: GutendexBook): BookCategory {
  const hay = [...gBook.bookshelves, ...gBook.subjects].join(' ').toLowerCase();
  if (hay.includes('short stor')) return 'Short Story';
  if (hay.includes('philosophy')) return 'Philosophy';
  if (hay.includes('science') || hay.includes('biology') || hay.includes('physics')) return 'Science';
  if (hay.includes('history')) return 'History';
  if (hay.includes('poetry') || hay.includes('poems')) return 'Poetry';
  if (hay.includes('adventure')) return 'Adventure';
  if (hay.includes('essay')) return 'Essay';
  return 'Fiction';
}

function mergeCatalogWithSaved(saved: LibraryBook[]): LibraryBook[] {
  const byId = new Map<string, LibraryBook>();
  for (const cat of CATALOG_BOOKS) {
    byId.set(cat.id, cat);
  }
  for (const b of saved) {
    const existing = byId.get(b.id);
    if (existing) {
      // Preserve fresh generated cover paths and updated metadata while keeping user progress and downloaded text
      byId.set(b.id, {
        ...existing,
        ...b,
        coverImage: existing.coverImage ?? b.coverImage,
        coverTone: existing.coverTone ?? b.coverTone,
        preloadedChunks: existing.preloadedChunks,
      });
    } else {
      byId.set(b.id, b);
    }
  }
  return Array.from(byId.values());
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('reader');
  const [settings, setSettings] = useState<ReaderSettings>(() => loadSettingsSync());
  const [books, setBooks] = useState<LibraryBook[]>(CATALOG_BOOKS);
  const [chunkCache, setChunkCache] = useState<Record<string, ChunkedPassage>>({});
  const [vault, setVault] = useState<SavedWord[]>([]);
  const [worldVault, setWorldVault] = useState<WorldVaultItem[]>([]);
  const [bookmarks, setBookmarks] = useState<ReaderBookmark[]>([]);
  const [history, setHistory] = useState<ReadingHistoryItem[]>([]);
  const [activeBookId, setActiveBookId] = useState<string>(() => loadActiveBookId() || CATALOG_BOOKS[0].id);
  const [chapterIndex, setChapterIndex] = useState<number>(0);
  const [activeGroupIndex, setActiveGroupIndex] = useState<number>(0);
  const [hydrated, setHydrated] = useState(false);

  const [displayOpen, setDisplayOpen] = useState(false);
  const [worldVaultOpen, setWorldVaultOpen] = useState(false);
  const [worldVaultPrefill, setWorldVaultPrefill] = useState<WorldVaultPrefill | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Word Vault modal state
  const [wordModalOpen, setWordModalOpen] = useState(false);
  const [modalInitialWord, setModalInitialWord] = useState('');
  const [modalContext, setModalContext] = useState('');
  const [editingWord, setEditingWord] = useState<SavedWord | null>(null);

  // Sync theme classes onto <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'sepia');
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else if (settings.theme === 'sepia') {
      root.classList.add('sepia');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'dark' ? '#0f1216' : settings.theme === 'sepia' ? '#F2EBE0' : '#FAF7F2'
      );
    }
  }, [settings.theme]);

  // Hydrate local-first IndexedDB state on mount
  useEffect(() => {
    let alive = true;
    async function hydrate() {
      const [storedBooks, storedChunks, storedVault, storedWorldVault, storedBookmarks, storedHistory] =
        await Promise.all([
          loadBooks(),
          loadChunkCache(),
          loadVault(),
          loadWorldVault(),
          loadBookmarks(),
          loadHistory(),
        ]);
      if (!alive) return;

      const merged = mergeCatalogWithSaved(storedBooks);
      setBooks(merged);
      setChunkCache(storedChunks);
      setVault(storedVault.length > 0 ? storedVault : INITIAL_VAULT_WORDS);
      setWorldVault(storedWorldVault);
      setBookmarks(storedBookmarks);
      setHistory(storedHistory);

      const savedId = loadActiveBookId();
      const targetBook = merged.find((b) => b.id === savedId) ?? merged[0];
      if (targetBook) {
        setActiveBookId(targetBook.id);
        setChapterIndex(Math.min(targetBook.lastChapterIndex, Math.max(0, targetBook.chapters.length - 1)));
        setActiveGroupIndex(targetBook.lastGroupIndex || 0);
      }
      setHydrated(true);
    }
    void hydrate();
    return () => {
      alive = false;
    };
  }, []);

  // Persist changes locally
  useEffect(() => {
    if (!hydrated) return;
    void saveSettings(settings);
  }, [settings, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveBooks(books);
  }, [books, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveChunkCache(chunkCache);
  }, [chunkCache, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveVault(vault);
  }, [vault, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveWorldVault(worldVault);
  }, [worldVault, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveBookmarks(bookmarks);
  }, [bookmarks, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveHistory(history);
  }, [history, hydrated]);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? books[0] ?? CATALOG_BOOKS[0],
    [books, activeBookId]
  );

  const activeChapter = activeBook.chapters[chapterIndex] ?? activeBook.chapters[0];
  const nativeCacheKey = `${activeBook.id}:${activeChapter.id}:native`;
  const simpleCacheKey = `${activeBook.id}:${activeChapter.id}:simple`;

  const activePassage: ChunkedPassage = useMemo(() => {
    const preloadedNative = activeBook.preloadedChunks?.[activeChapter.id]?.native;
    if (settings.viewMode === 'simple') {
      const cachedSimple = chunkCache[simpleCacheKey];
      if (cachedSimple) return cachedSimple;
      const baseNative = chunkCache[nativeCacheKey] || preloadedNative;
      if (baseNative) return deriveSimpleView(baseNative);
      return buildBasicChunks(activeChapter.content, simpleCacheKey, 'simple', 'offline');
    }

    const cachedNative = chunkCache[nativeCacheKey];
    if (cachedNative) return cachedNative;
    if (preloadedNative) return preloadedNative;
    return buildBasicChunks(activeChapter.content, nativeCacheKey, 'native', 'offline');
  }, [activeBook, activeChapter, chunkCache, nativeCacheKey, simpleCacheKey, settings.viewMode]);

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => ({ ...DEFAULT_SETTINGS, ...prev, ...patch }));
  }, []);

  const recordProgress = useCallback(
    (bookId: string, chIdx: number, grpIdx: number, totalGroups: number) => {
      const now = Date.now();
      setBooks((prev) =>
        prev.map((b) =>
          b.id === bookId
            ? { ...b, lastChapterIndex: chIdx, lastGroupIndex: grpIdx, lastReadAt: now }
            : b
        )
      );
      const bookObj = books.find((b) => b.id === bookId);
      const chObj = bookObj?.chapters[chIdx];
      if (bookObj && chObj) {
        const chapterWeight = 1 / Math.max(1, bookObj.chapters.length);
        const inside = totalGroups > 0 ? (grpIdx + 1) / totalGroups : 0;
        const pct = Math.min(100, Math.round((chIdx * chapterWeight + inside * chapterWeight) * 100));
        setHistory((prev) => {
          const rest = prev.filter((item) => item.bookId !== bookId);
          return [
            {
              bookId,
              title: bookObj.title,
              author: bookObj.author,
              chapterTitle: chObj.title,
              chapterIndex: chIdx,
              groupIndex: grpIdx,
              readAt: now,
              percentComplete: pct,
            },
            ...rest,
          ].slice(0, 20);
        });
      }
    },
    [books]
  );

  const handleOpenBook = useCallback(
    (bookId: string, targetChapter = 0) => {
      const found = books.find((b) => b.id === bookId);
      if (!found) return;
      const safeCh = Math.min(Math.max(0, targetChapter), Math.max(0, found.chapters.length - 1));
      setActiveBookId(bookId);
      saveActiveBookId(bookId);
      setChapterIndex(safeCh);
      setActiveGroupIndex(safeCh === found.lastChapterIndex ? found.lastGroupIndex : 0);
      setAnalyzeError(null);
      setActiveTab('reader');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [books]
  );

  const handleImportBook = useCallback((newBook: LibraryBook) => {
    setBooks((prev) => [newBook, ...prev]);
    setActiveBookId(newBook.id);
    saveActiveBookId(newBook.id);
    setChapterIndex(0);
    setActiveGroupIndex(0);
    setAnalyzeError(null);
    setActiveTab('reader');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAnalyzeWithGemini = useCallback(
    async (mode: 'native' | 'simple') => {
      setIsAnalyzing(true);
      setAnalyzeError(null);
      try {
        const textToAnalyze = activeChapter.content.slice(0, 11800);
        const data = await safeFetchJson<{
          summary?: string;
          groups?: ThoughtGroup[];
          error?: string;
        }>(
          '/api/chunk',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ text: textToAnalyze, mode }),
          },
          'prosody analysis service'
        );

        if (!Array.isArray(data.groups) || data.groups.length === 0) {
          setAnalyzeError(
            'No thought groups were returned for this passage. Continuing with offline phrasing.'
          );
          return;
        }

        const key = `${activeBook.id}:${activeChapter.id}:${mode}`;
        const passage: ChunkedPassage = {
          chapterKey: key,
          mode,
          summary: data.summary || '',
          groups: data.groups,
          source: 'gemini',
          updatedAt: Date.now(),
        };
        setChunkCache((prev) => ({ ...prev, [key]: passage }));
        setActiveGroupIndex(0);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to reach the prosody analysis service right now.';
        setAnalyzeError(
          `${msg} You can continue reading with offline phrasing or retry shortly.`
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [activeBook.id, activeChapter]
  );

  const handleSaveManualChunks = useCallback(
    (updatedGroups: ThoughtGroup[]) => {
      const key = settings.viewMode === 'simple' ? simpleCacheKey : nativeCacheKey;
      const updated: ChunkedPassage = {
        ...activePassage,
        chapterKey: key,
        groups: updatedGroups,
        source: 'manual',
        updatedAt: Date.now(),
      };
      setChunkCache((prev) => ({ ...prev, [key]: updated }));
      if (activeGroupIndex >= updatedGroups.length) {
        setActiveGroupIndex(Math.max(0, updatedGroups.length - 1));
      }
    },
    [activeGroupIndex, activePassage, nativeCacheKey, settings.viewMode, simpleCacheKey]
  );

  const handleDownloadOffline = useCallback(async (book: LibraryBook) => {
    if (book.gutenbergId) {
      try {
        const data = await safeFetchJson<{ text?: string; error?: string }>(
          `/api/gutenberg?id=${encodeURIComponent(book.gutenbergId)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (typeof data.text === 'string' && data.text.length > 300) {
          const { text } = cleanExtractedText(data.text);
          const chapters = splitIntoChapters(text, 'Part').slice(0, 40);
          const wordCount = chapters.reduce((s, ch) => s + countWords(ch.content), 0);
          setBooks((prev) =>
            prev.map((b) =>
              b.id === book.id ? { ...b, chapters, wordCount, isOfflineSaved: true } : b
            )
          );
          return;
        }
      } catch {
        // Graceful fallback to saving built-in curated chapters offline
      }
    }
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, isOfflineSaved: true } : b))
    );
    if (book.gutenbergId) {
      throw new Error(
        `Project Gutenberg could not be reached right now — saved the built-in offline chapters of "${book.title}".`
      );
    }
  }, []);

  const handleSaveGutendexBook = useCallback(
    async (gBook: GutendexBook, openAfter = false): Promise<LibraryBook> => {
      const targetGutId = gBook.gutenbergId || '';
      const stableId = targetGutId ? `gutendex-${targetGutId}` : `ol-${gBook.id}`;
      const existing = books.find(
        (b) =>
          (b.id === stableId ||
            (targetGutId && String(b.gutenbergId) === targetGutId)) &&
          b.isOfflineSaved
      );
      if (existing) {
        if (openAfter) {
          setActiveBookId(existing.id);
          saveActiveBookId(existing.id);
          setChapterIndex(existing.lastChapterIndex || 0);
          setActiveGroupIndex(existing.lastGroupIndex || 0);
          setAnalyzeError(null);
          setActiveTab('reader');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return existing;
      }

      const params = new URLSearchParams();
      if (targetGutId) params.set('id', targetGutId);
      if (gBook.iaId) params.set('ia', gBook.iaId);
      if (gBook.textUrl) params.set('url', gBook.textUrl);

      const data = await safeFetchJson<{ text?: string; error?: string }>(
        `/api/gutenberg?${params.toString()}`,
        { headers: { Accept: 'application/json' } }
      );
      if (typeof data.text !== 'string' || data.text.length < 200) {
        throw new Error(data?.error || `Could not download "${gBook.title}".`);
      }

      const { text } = cleanExtractedText(data.text);
      const chapters = splitIntoChapters(text, 'Part').slice(0, 60);
      const wordCount = chapters.reduce((s, ch) => s + countWords(ch.content), 0);

      const newBook: LibraryBook = {
        id: stableId,
        title: gBook.title,
        author: gBook.author,
        year: gBook.year || 'Public Domain',
        category: inferCategoryFromGutendex(gBook),
        level: wordCount > 25000 ? 'Advanced' : wordCount > 5000 ? 'Intermediate' : 'Beginner',
        description:
          gBook.subjects.slice(0, 2).join(' · ') || 'Downloaded from the public-domain catalog.',
        coverImage: gBook.coverUrl || undefined,
        coverTone: GUTENDEX_TONES[Math.abs(gBook.id) % GUTENDEX_TONES.length],
        gutenbergId: targetGutId || undefined,
        externalUrl: gBook.gutenbergUrl,
        chapters,
        wordCount,
        isOfflineSaved: true,
        sourceFormat: 'catalog',
        lastChapterIndex: 0,
        lastGroupIndex: 0,
        lastReadAt: openAfter ? Date.now() : undefined,
        createdAt: Date.now(),
      };

      setBooks((prev) => {
        const filtered = prev.filter((b) => b.id !== newBook.id);
        return [newBook, ...filtered];
      });

      if (openAfter) {
        setActiveBookId(newBook.id);
        saveActiveBookId(newBook.id);
        setChapterIndex(0);
        setActiveGroupIndex(0);
        setAnalyzeError(null);
        setActiveTab('reader');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      return newBook;
    },
    [books]
  );

  const handleDeleteBook = useCallback(
    (bookId: string) => {
      setBooks((prev) => {
        const next = prev.filter((b) => b.id !== bookId);
        if (activeBookId === bookId && next[0]) {
          setActiveBookId(next[0].id);
          saveActiveBookId(next[0].id);
          setChapterIndex(0);
          setActiveGroupIndex(0);
        }
        return next;
      });
    },
    [activeBookId]
  );

  const handleSaveWord = useCallback((saved: SavedWord) => {
    setVault((prev) => {
      const idx = prev.findIndex((w) => w.id === saved.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [saved, ...prev];
    });
  }, []);

  const handleToggleBookmark = useCallback(
    (snippet: string, groupIdx: number) => {
      setBookmarks((prev) => {
        const existing = prev.find(
          (b) =>
            b.bookId === activeBook.id &&
            b.chapterIndex === chapterIndex &&
            b.groupIndex === groupIdx
        );
        if (existing) {
          return prev.filter((b) => b.id !== existing.id);
        }
        const newBookmark: ReaderBookmark = {
          id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          bookId: activeBook.id,
          bookTitle: activeBook.title,
          chapterIndex,
          chapterTitle: activeChapter.title,
          groupIndex: groupIdx,
          snippet: snippet.slice(0, 180),
          createdAt: Date.now(),
        };
        return [newBookmark, ...prev];
      });
    },
    [activeBook.id, activeBook.title, chapterIndex, activeChapter.title]
  );

  const handleJumpToBookmark = useCallback((bookmark: ReaderBookmark) => {
    setActiveBookId(bookmark.bookId);
    saveActiveBookId(bookmark.bookId);
    setChapterIndex(bookmark.chapterIndex);
    setActiveGroupIndex(bookmark.groupIndex);
    setAnalyzeError(null);
    setActiveTab('reader');
  }, []);

  const handleResumeBook = useCallback(
    (bookId: string, nextChapter = 0, nextGroup = 0) => {
      const target = books.find((b) => b.id === bookId);
      if (!target) return;
      const safeChap = Math.min(nextChapter, Math.max(0, target.chapters.length - 1));
      setActiveBookId(bookId);
      saveActiveBookId(bookId);
      setChapterIndex(safeChap);
      setActiveGroupIndex(Math.max(0, nextGroup));
      setAnalyzeError(null);
      setActiveTab('reader');
    },
    [books]
  );

  return (
    <div
      className="min-h-screen transition-colors"
      style={{ backgroundColor: 'var(--fr-canvas)', color: 'var(--fr-ink)' }}
    >
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenDisplay={() => setDisplayOpen(true)}
        vaultCount={vault.length}
        worldVaultCount={worldVault.length}
        isAnalyzing={isAnalyzing}
      />

      <main>
        {activeTab === 'reader' && (
          <ReaderView
            book={activeBook}
            chapterIndex={chapterIndex}
            onChapterChange={(nextIdx) => {
              setChapterIndex(nextIdx);
              setActiveGroupIndex(0);
              setAnalyzeError(null);
              recordProgress(activeBook.id, nextIdx, 0, activePassage.groups.length);
            }}
            passage={activePassage}
            isAnalyzing={isAnalyzing}
            analyzeError={analyzeError}
            onAnalyzeWithGemini={(mode) => void handleAnalyzeWithGemini(mode)}
            onSaveManualChunks={handleSaveManualChunks}
            settings={settings}
            onUpdateSettings={updateSettings}
            activeGroupIndex={activeGroupIndex}
            onActiveGroupChange={(idx) => {
              setActiveGroupIndex(idx);
              recordProgress(activeBook.id, chapterIndex, idx, activePassage.groups.length);
            }}
            onSaveWordTrigger={(word, ctx) => {
              setEditingWord(null);
              setModalInitialWord(word);
              setModalContext(ctx);
              setWordModalOpen(true);
            }}
            onOpenDisplay={() => setDisplayOpen(true)}
            onSaveToWorldVault={(payload) => {
              setWorldVaultPrefill({
                ...payload,
                sourceTitle: activeBook.title,
                bookId: activeBook.id,
                chapterIndex,
              });
              setWorldVaultOpen(true);
            }}
            bookmarks={bookmarks}
            onToggleBookmark={handleToggleBookmark}
            onDeleteBookmark={(id) =>
              setBookmarks((prev) => prev.filter((b) => b.id !== id))
            }
            onJumpToBookmark={handleJumpToBookmark}
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            books={books}
            history={history}
            activeBookId={activeBook.id}
            onOpenBook={handleOpenBook}
            onDownloadOffline={handleDownloadOffline}
            onSaveGutendexBook={handleSaveGutendexBook}
            onDeleteBook={handleDeleteBook}
          />
        )}

        {activeTab === 'vault' && (
          <div className="space-y-4">
            <div className="mx-auto flex max-w-6xl items-center justify-end px-4 pt-4 sm:px-6">
              <button
                type="button"
                onClick={() => {
                  setWorldVaultPrefill(null);
                  setWorldVaultOpen(true);
                }}
                className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-accent)',
                }}
              >
                Open Quotes &amp; Notes Drawer ({worldVault.length})
              </button>
            </div>
            <WordVaultView
              words={vault}
              onAddNew={() => {
                setEditingWord(null);
                setModalInitialWord('');
                setModalContext('');
                setWordModalOpen(true);
              }}
              onEditWord={(w) => {
                setEditingWord(w);
                setModalInitialWord(w.word);
                setModalContext(w.contextSentence);
                setWordModalOpen(true);
              }}
              onToggleStatus={(id) =>
                setVault((prev) =>
                  prev.map((w) =>
                    w.id === id
                      ? { ...w, status: w.status === 'learned' ? 'reviewing' : 'learned' }
                      : w
                  )
                )
              }
              onDeleteWord={(id) =>
                setVault((prev) => prev.filter((w) => w.id !== id))
              }
            />
          </div>
        )}

        {activeTab === 'drills' && (
          <TongueTwistersPractice preferredVoiceURI={settings.preferredVoiceURI} />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            books={books}
            history={history}
            vault={vault}
            worldVault={worldVault}
            bookmarks={bookmarks}
            currentWpm={settings.wpm}
            onResumeBook={handleResumeBook}
            onOpenWorldVault={() => {
              setWorldVaultPrefill(null);
              setWorldVaultOpen(true);
            }}
          />
        )}

        {activeTab === 'import' && <ImportView onImportBook={handleImportBook} />}
      </main>

      <WorldVaultDrawer
        isOpen={worldVaultOpen}
        onClose={() => setWorldVaultOpen(false)}
        items={worldVault}
        onAddItem={(item) => setWorldVault((prev) => [item, ...prev])}
        onDeleteItem={(id) => setWorldVault((prev) => prev.filter((i) => i.id !== id))}
        prefill={worldVaultPrefill}
        activeBookTitle={activeBook.title}
        activeBookId={activeBook.id}
        activeChapterIndex={chapterIndex}
        activeGroupIndex={activeGroupIndex}
      />

      <DisplaySettingsDrawer
        isOpen={displayOpen}
        onClose={() => setDisplayOpen(false)}
        settings={settings}
        onUpdate={updateSettings}
      />

      <SaveWordModal
        isOpen={wordModalOpen}
        onClose={() => setWordModalOpen(false)}
        onSave={handleSaveWord}
        initialWord={modalInitialWord}
        contextSentence={modalContext}
        sourceTitle={activeBook.title}
        includeNepaliGloss={settings.includeNepaliGloss}
        editingWord={editingWord}
      />

      <OfflineIndicator />
    </div>
  );
}
