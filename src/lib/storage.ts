import { get, set } from 'idb-keyval';
import type {
  ChunkedPassage,
  LibraryBook,
  ReaderBookmark,
  ReaderSettings,
  ReadingHistoryItem,
  SavedWord,
  WorldVaultItem,
} from '../types';

const KEYS = {
  BOOKS: 'flowread:books:v1',
  CHUNKS: 'flowread:chunks:v1',
  VAULT: 'flowread:vault:v1',
  WORLD_VAULT: 'flowread:worldVault:v1',
  BOOKMARKS: 'flowread:bookmarks:v1',
  HISTORY: 'flowread:history:v1',
  SETTINGS: 'flowread:settings:v1',
  ACTIVE_BOOK: 'flowread:activeBook:v1',
};

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'light',
  visualStyle: 'underline',
  underlinePattern: 'solid',
  fontFamily: 'serif',
  fontSize: 21,
  lineSpacing: 1.95,
  viewMode: 'native',
  focusDimming: false,
  showStress: true,
  showLinking: true,
  showNotes: false,
  wpm: 190,
  shadowPauseEnabled: false,
  shadowPauseRatio: 1.2,
  speechRate: 0.95,
  speechPitch: 1.0,
  includeNepaliGloss: true,
  preferredVoiceURI: '',
  readingLayout: 'scroll',
  pageSpread: 'spread',
  smoothScroll: true,
};

async function safeGet<T>(key: string, fallback: T): Promise<T> {
  try {
    const val = await get<T>(key);
    if (val !== undefined && val !== null) return val;
  } catch {
    // Fallback to localStorage below
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

async function safeSet<T>(key: string, value: T): Promise<void> {
  try {
    await set(key, value);
    return;
  } catch {
    // Fallback to localStorage
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota reached or disabled
  }
}

export function loadSettingsSync(): ReaderSettings {
  try {
    const raw = window.localStorage.getItem(KEYS.SETTINGS);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ReaderSettings>) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export async function saveSettings(settings: ReaderSettings): Promise<void> {
  try {
    window.localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // ignore
  }
  await safeSet(KEYS.SETTINGS, settings);
}

export async function loadBooks(): Promise<LibraryBook[]> {
  return safeGet<LibraryBook[]>(KEYS.BOOKS, []);
}

export async function saveBooks(books: LibraryBook[]): Promise<void> {
  await safeSet(KEYS.BOOKS, books);
}

export async function loadChunkCache(): Promise<Record<string, ChunkedPassage>> {
  return safeGet<Record<string, ChunkedPassage>>(KEYS.CHUNKS, {});
}

export async function saveChunkCache(cache: Record<string, ChunkedPassage>): Promise<void> {
  await safeSet(KEYS.CHUNKS, cache);
}

export async function loadVault(): Promise<SavedWord[]> {
  return safeGet<SavedWord[]>(KEYS.VAULT, []);
}

export async function saveVault(words: SavedWord[]): Promise<void> {
  await safeSet(KEYS.VAULT, words);
}

export const INITIAL_WORLD_VAULT_ITEMS: WorldVaultItem[] = [
  {
    id: 'wv-seed-flow-state',
    category: 'concept',
    title: 'Flow State Mechanics',
    content: 'Reading in natural thought groups reduces regression eye jumps and lets comprehension stay synchronized with rhythm.',
    sourceTitle: 'FlowRdr Guide',
    pinned: true,
    createdAt: 1700000002000,
  },
  {
    id: 'wv-seed-deep-focus',
    category: 'note',
    title: 'Deep Focus Insights',
    content: 'Gentle continuous pacing paired with dim peripheral phrasing helps maintain calm, sustained attention across long chapters.',
    sourceTitle: 'FlowRdr Guide',
    pinned: true,
    createdAt: 1700000001000,
  },
];

export async function loadWorldVault(): Promise<WorldVaultItem[]> {
  try {
    const val = await get<WorldVaultItem[]>(KEYS.WORLD_VAULT);
    if (val !== undefined && val !== null) return val;
  } catch {
    // Fallback to localStorage below
  }
  try {
    const raw = window.localStorage.getItem(KEYS.WORLD_VAULT);
    if (raw) return JSON.parse(raw) as WorldVaultItem[];
  } catch {
    // Ignore storage errors
  }
  return INITIAL_WORLD_VAULT_ITEMS;
}

export async function saveWorldVault(items: WorldVaultItem[]): Promise<void> {
  await safeSet(KEYS.WORLD_VAULT, items);
}

export async function loadBookmarks(): Promise<ReaderBookmark[]> {
  return safeGet<ReaderBookmark[]>(KEYS.BOOKMARKS, []);
}

export async function saveBookmarks(bookmarks: ReaderBookmark[]): Promise<void> {
  await safeSet(KEYS.BOOKMARKS, bookmarks);
}

export async function loadHistory(): Promise<ReadingHistoryItem[]> {
  return safeGet<ReadingHistoryItem[]>(KEYS.HISTORY, []);
}

export async function saveHistory(history: ReadingHistoryItem[]): Promise<void> {
  await safeSet(KEYS.HISTORY, history.slice(0, 30));
}

export function loadActiveBookId(): string | null {
  try {
    return window.localStorage.getItem(KEYS.ACTIVE_BOOK);
  } catch {
    return null;
  }
}

export function saveActiveBookId(bookId: string): void {
  try {
    window.localStorage.setItem(KEYS.ACTIVE_BOOK, bookId);
  } catch {
    // ignore
  }
}
