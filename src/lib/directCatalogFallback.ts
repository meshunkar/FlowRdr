/**
 * Direct browser fallback to Open Library Search API (which officially supports CORS `*`
 * and returns `application/json`). Only invoked if `/api/gutendex` is unavailable or returns
 * a non-JSON HTML error page (e.g., on static hosts or unrouted deployments).
 */
import type { GutendexBook } from '../types';
import { safeFetchJson } from './safeFetchJson';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  ia?: string[];
  cover_i?: number;
  subject?: string[];
  first_publish_year?: number;
  edition_count?: number;
}

interface CuratedTopicConfig {
  label: string;
  query?: string;
  subject?: string;
}

const CURATED_TOPICS: Record<string, CuratedTopicConfig> = {
  fiction: {
    label: 'Fiction',
    subject: 'classic_literature',
  },
  adventure: {
    label: 'Adventure',
    query: 'subject:("Adventure stories" OR "Sea stories")',
  },
  science: {
    label: 'Science',
    query:
      'author:("Charles Darwin" OR "H. G. Wells" OR "Jules Verne" OR "Michael Faraday" OR "Isaac Newton" OR "Albert Einstein" OR "Edwin Abbott Abbott" OR "Galileo Galilei" OR "Alfred Russel Wallace" OR "Johannes Kepler")',
  },
  philosophy: {
    label: 'Philosophy',
    query:
      'author:("Marcus Aurelius" OR "Plato" OR "Aristotle" OR "Seneca" OR "Epictetus" OR "John Stuart Mill" OR "Henry David Thoreau" OR "Ralph Waldo Emerson" OR "Voltaire" OR "Michel de Montaigne" OR "David Hume" OR "John Locke")',
  },
  'short stories': {
    label: 'Short Stories',
    query:
      'author:("Edgar Allan Poe" OR "Arthur Conan Doyle" OR "O. Henry" OR "Anton Chekhov" OR "Guy de Maupassant" OR "Jack London" OR "Washington Irving" OR "Rudyard Kipling" OR "G. K. Chesterton" OR "Ambrose Bierce")',
  },
  history: {
    label: 'History',
    query:
      'author:("Herodotus" OR "Thucydides" OR "Plutarch" OR "Edward Gibbon" OR "Tacitus" OR "Thomas Carlyle" OR "Frederick Douglass" OR "Booker T. Washington" OR "Alexis de Tocqueville" OR "W. E. B. Du Bois")',
  },
  poetry: {
    label: 'Poetry',
    query: 'subject:("English poetry" OR "American poetry")',
  },
};

const DEFAULT_MIX_KEYS = ['fiction', 'adventure', 'science', 'philosophy', 'short stories'];

const LEGAL_TITLE_RE =
  /^(laws,\s*etc|statutes|parliamentary|acts\s+of|report\s+of|treaties|journal\s+of|congressional\s+record)/i;
const SEASONAL_OR_RELIGIOUS_RE =
  /\b(christmas|xmas|noel|yuletide|santa\s+claus|advent\b|easter\b|thanksgiving|bible|holy\s+bible|testament|gospel|psalms?|hymnal|hymns?|sermons?|prayer\s*book|book\s+of\s+common\s+prayer|book\s+of\s+mormon|koran|quran|catechism|devotional|liturg\w*|scripture|theolog\w*|missal|breviary|saints?\s+lives|jesus\s+christ)\b/i;
const UNTRANSLATED_TITLE_RE =
  /^(le\s+tour\s+du\s+monde|la\s+poetica|il\s+principe|la\s+divina\s+commedia|der\s+proce|de\s+rerum\s+natura|don\s+quijote|i\s+malavoglia|les\s+misérables\s+ou|voyage\s+au\s+centre|vingt\s+mille\s+lieues|essais\b)/i;
const NON_LATIN_SCRIPT_RE =
  /[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;

function isCleanBrowseDoc(doc: OpenLibraryDoc): boolean {
  const title = (doc.title || '').trim();
  if (!title || LEGAL_TITLE_RE.test(title)) return false;
  if (!Array.isArray(doc.ia) || doc.ia.length === 0) return false;
  if (SEASONAL_OR_RELIGIOUS_RE.test(title)) return false;
  if (UNTRANSLATED_TITLE_RE.test(title)) return false;
  if (!/[A-Za-z]{2,}/.test(title) || NON_LATIN_SCRIPT_RE.test(title)) return false;
  return true;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mapDoc(doc: OpenLibraryDoc, genreLabel?: string): GutendexBook {
  const iaList = doc.ia ?? [];
  const gutTag = iaList.find((x) => /^\w+\d{1,6}gut$/i.test(x));
  const gutMatch = gutTag?.match(/(\d{1,6})gut$/i);
  const gutenbergId = gutMatch ? gutMatch[1] : null;
  const cleanIa =
    iaList.find(
      (x) =>
        /^[a-zA-Z0-9._-]+$/.test(x) &&
        !x.startsWith('bwb_') &&
        !x.startsWith('isbn_') &&
        !x.includes('librivox')
    ) || null;

  const olKey = doc.key || '';
  const numericId = gutenbergId
    ? Number(gutenbergId)
    : Math.abs(
        (olKey || doc.title || '')
          .split('')
          .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
      );

  const coverUrl =
    typeof doc.cover_i === 'number' && doc.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
      : null;

  return {
    id: numericId,
    gutenbergId,
    iaId: cleanIa,
    title: (doc.title || 'Untitled').trim(),
    author:
      Array.isArray(doc.author_name) && doc.author_name.length > 0
        ? doc.author_name.slice(0, 2).join(', ')
        : 'Unknown Author',
    year: typeof doc.first_publish_year === 'number' ? String(doc.first_publish_year) : '',
    subjects: Array.isArray(doc.subject) ? doc.subject.slice(0, 5) : [],
    bookshelves: genreLabel ? [genreLabel] : [],
    downloadCount: typeof doc.edition_count === 'number' ? doc.edition_count : 0,
    coverUrl,
    textUrl: gutenbergId
      ? `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.txt`
      : null,
    gutenbergUrl: gutenbergId
      ? `https://www.gutenberg.org/ebooks/${gutenbergId}`
      : `https://openlibrary.org${olKey}`,
    source: 'openlibrary',
  };
}

async function queryDirect(
  options: { q?: string; subject?: string; page: number; limit: number; sortByEditions?: boolean },
  signal?: AbortSignal
): Promise<{ numFound: number; docs: OpenLibraryDoc[] }> {
  const apiUrl = new URL('https://openlibrary.org/search.json');
  apiUrl.searchParams.set('ebook_access', 'public');
  apiUrl.searchParams.set('language', 'eng');
  if (options.q) apiUrl.searchParams.set('q', options.q);
  if (options.subject) apiUrl.searchParams.set('subject', options.subject);
  if (options.sortByEditions !== false) apiUrl.searchParams.set('sort', 'editions');
  apiUrl.searchParams.set('page', String(options.page));
  apiUrl.searchParams.set('limit', String(options.limit));
  apiUrl.searchParams.set(
    'fields',
    'key,title,author_name,ia,cover_i,subject,first_publish_year,edition_count'
  );

  const payload = await safeFetchJson<{ numFound?: number; docs?: OpenLibraryDoc[] }>(
    apiUrl.toString(),
    { signal, headers: { Accept: 'application/json' } }
  );

  return {
    numFound: typeof payload.numFound === 'number' ? payload.numFound : 0,
    docs: Array.isArray(payload.docs) ? payload.docs : [],
  };
}

export async function fetchOpenLibraryCatalogDirect(
  params: { page: number; search: string; topic: string },
  signal?: AbortSignal
): Promise<{ books: GutendexBook[]; count: number; hasNext: boolean }> {
  const search = params.search.trim().slice(0, 120);
  const topic = params.topic.trim().toLowerCase().slice(0, 60);
  const effectiveTopic = topic && topic !== 'all' ? topic : 'all';
  const page = Math.max(1, Math.min(200, Math.floor(params.page) || 1));

  if (search) {
    const limit = 32;
    const { numFound, docs } = await queryDirect(
      {
        q: search,
        subject: effectiveTopic !== 'all' ? effectiveTopic.replace(/\s+/g, '_') : undefined,
        page,
        limit,
        sortByEditions: false,
      },
      signal
    );
    const books = docs
      .filter((doc) => {
        const title = (doc.title || '').trim();
        return Boolean(title) && !LEGAL_TITLE_RE.test(title) && Array.isArray(doc.ia) && doc.ia.length > 0;
      })
      .map((doc) =>
        mapDoc(
          doc,
          effectiveTopic !== 'all' ? CURATED_TOPICS[effectiveTopic]?.label || effectiveTopic : undefined
        )
      );
    return {
      books,
      count: numFound || books.length,
      hasNext: page * limit < numFound && books.length > 0,
    };
  }

  if (effectiveTopic === 'all') {
    const perBucketLimit = 14;
    const settled = await Promise.allSettled(
      DEFAULT_MIX_KEYS.map((key) => {
        const cfg = CURATED_TOPICS[key];
        return queryDirect(
          { q: cfg.query, subject: cfg.subject, page, limit: perBucketLimit },
          signal
        ).then((result) => ({ label: cfg.label, ...result }));
      })
    );

    const buckets: Array<{ label: string; numFound: number; items: GutendexBook[] }> = [];
    let totalFound = 0;

    for (const entry of settled) {
      if (entry.status !== 'fulfilled') continue;
      const cleanItems = entry.value.docs
        .filter(isCleanBrowseDoc)
        .map((doc) => mapDoc(doc, entry.value.label));
      totalFound += entry.value.numFound;
      buckets.push({ label: entry.value.label, numFound: entry.value.numFound, items: cleanItems });
    }

    if (buckets.length === 0) {
      throw new Error('Could not reach the free book catalog right now.');
    }

    const seenIds = new Set<number>();
    const seenTitles = new Set<string>();
    const authorCounts = new Map<string, number>();
    const interleaved: GutendexBook[] = [];
    const maxLen = Math.max(...buckets.map((b) => b.items.length));

    for (let i = 0; i < maxLen; i++) {
      for (const bucket of buckets) {
        const item = bucket.items[i];
        if (!item) continue;
        const titleKey = normalizeTitleKey(item.title);
        const authorKey = item.author.toLowerCase();
        if (seenIds.has(item.id) || (titleKey && seenTitles.has(titleKey))) continue;
        if ((authorCounts.get(authorKey) ?? 0) >= 2 && interleaved.length < 24) continue;
        seenIds.add(item.id);
        if (titleKey) seenTitles.add(titleKey);
        authorCounts.set(authorKey, (authorCounts.get(authorKey) ?? 0) + 1);
        interleaved.push(item);
      }
    }

    return {
      books: interleaved,
      count: totalFound || interleaved.length,
      hasNext: buckets.some((b) => page * perBucketLimit < b.numFound) && interleaved.length > 0,
    };
  }

  const limit = 40;
  const cfg = CURATED_TOPICS[effectiveTopic];
  const { numFound, docs } = await queryDirect(
    {
      q: cfg?.query,
      subject: cfg ? cfg.subject : effectiveTopic.replace(/\s+/g, '_'),
      page,
      limit,
    },
    signal
  );

  const seenTitles = new Set<string>();
  const books = docs
    .filter(isCleanBrowseDoc)
    .map((doc) => mapDoc(doc, cfg?.label || effectiveTopic))
    .filter((item) => {
      const key = normalizeTitleKey(item.title);
      if (key && seenTitles.has(key)) return false;
      if (key) seenTitles.add(key);
      return true;
    });

  return {
    books,
    count: numFound || books.length,
    hasNext: page * limit < numFound && books.length > 0,
  };
}
