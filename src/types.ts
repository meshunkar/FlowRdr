export type ThemeMode = 'light' | 'sepia' | 'dark';

export type VisualStyle = 'underline' | 'highlight' | 'symbols';

export type UnderlinePattern = 'solid' | 'dashed' | 'wavy' | 'role';

export type FontChoice = 'serif' | 'sans' | 'dyslexia';

export type ChunkViewMode = 'native' | 'simple';

export type ReadingLayout = 'scroll' | 'paged';

export type PageSpread = 'single' | 'spread';

export type GrammarRole =
  | 'subject'
  | 'verb'
  | 'object'
  | 'modifier'
  | 'connector'
  | 'clause';

export type PauseType = 'none' | 'short' | 'full';

export interface LinkingHint {
  from: string;
  to: string;
  hint: string;
}

export interface ThoughtGroup {
  id: string;
  text: string;
  paragraphIndex: number;
  role: GrammarRole;
  pause: PauseType;
  stressWords: string[];
  linking: LinkingHint[];
  note?: string;
}

export interface ChunkedPassage {
  chapterKey: string;
  mode: ChunkViewMode;
  summary: string;
  groups: ThoughtGroup[];
  source: 'gemini' | 'preloaded' | 'offline' | 'manual';
  updatedAt: number;
}

export interface BookChapter {
  id: string;
  title: string;
  content: string;
}

export type BookCategory =
  | 'Short Story'
  | 'Essay'
  | 'Speech'
  | 'Classic Fiction'
  | 'Fiction'
  | 'Science'
  | 'History'
  | 'Philosophy'
  | 'Poetry'
  | 'Adventure'
  | 'Imported';

export type ReadingLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface GutendexBook {
  id: number;
  gutenbergId?: string | null;
  iaId?: string | null;
  title: string;
  author: string;
  year?: string;
  subjects: string[];
  bookshelves: string[];
  downloadCount: number;
  coverUrl: string | null;
  textUrl: string | null;
  gutenbergUrl: string;
  source?: string;
}

export interface LibraryBook {
  id: string;
  title: string;
  author: string;
  year?: string;
  category: BookCategory;
  level: ReadingLevel;
  description: string;
  coverImage?: string;
  coverTone?: string;
  gutenbergId?: string;
  externalUrl?: string;
  chapters: BookChapter[];
  wordCount: number;
  isOfflineSaved: boolean;
  isImported?: boolean;
  sourceFormat?: 'paste' | 'txt' | 'md' | 'pdf' | 'epub' | 'catalog';
  lastChapterIndex: number;
  lastGroupIndex: number;
  lastReadAt?: number;
  createdAt: number;
  preloadedChunks?: Record<string, { native: ChunkedPassage; simple?: ChunkedPassage }>;
}

export type WordStatus = 'reviewing' | 'learned';

export interface SavedWord {
  id: string;
  word: string;
  partOfSpeech: string;
  pronunciation: string;
  meaning: string;
  nepaliGloss: string;
  example: string;
  contextSentence: string;
  sourceTitle: string;
  tags: string[];
  status: WordStatus;
  savedAt: number;
  cardPalette: number;
}

export interface ReaderSettings {
  theme: ThemeMode;
  visualStyle: VisualStyle;
  underlinePattern: UnderlinePattern;
  fontFamily: FontChoice;
  fontSize: number; // px, 16..30
  lineSpacing: number; // 1.5..2.5
  viewMode: ChunkViewMode;
  focusDimming: boolean;
  showStress: boolean;
  showLinking: boolean;
  showNotes: boolean;
  wpm: number; // 80..450
  shadowPauseEnabled: boolean;
  shadowPauseRatio: number; // multiplier 0.8..1.8 of spoken phrase duration
  speechRate: number; // 0.65..1.35
  speechPitch?: number; // 0.75..1.25
  includeNepaliGloss: boolean;
  preferredVoiceURI: string;
  readingLayout?: ReadingLayout;
  pageSpread?: PageSpread;
  smoothScroll?: boolean;
}

export type WorldVaultCategory = 'quote' | 'note' | 'term' | 'concept';

export interface WorldVaultItem {
  id: string;
  category: WorldVaultCategory;
  title: string;
  content: string;
  sourceTitle?: string;
  bookId?: string;
  chapterIndex?: number;
  groupIndex?: number;
  pinned?: boolean;
  createdAt: number;
}

export interface ReaderBookmark {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  groupIndex: number;
  snippet: string;
  createdAt: number;
}

export interface ReadingHistoryItem {
  bookId: string;
  title: string;
  author: string;
  chapterTitle: string;
  chapterIndex: number;
  groupIndex: number;
  readAt: number;
  percentComplete: number;
}

export type AppTab = 'reader' | 'library' | 'vault' | 'drills' | 'analytics' | 'import';
