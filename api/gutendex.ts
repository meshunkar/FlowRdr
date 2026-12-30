/**
 * Public-domain book catalog endpoint (/api/gutendex).
 * Works both as a standalone Vercel Serverless Function and as a shared handler
 * mounted by the local Express server (server.ts).
 */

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

export interface CatalogResult {
  status: number;
  body: Record<string, unknown>;
  cacheControl?: string;
}

const ALLOWED_CATALOG_HOSTS = new Set(['openlibrary.org', 'gutendex.com', 'www.gutendex.com']);
const MAX_CATALOG_BYTES = 2 * 1024 * 1024;
const CACHE_TTL_MS = 5 * 60 * 1000;

const catalogCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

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

function snippetOf(raw: string, maxLen = 180): string {
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (!compact) return '(empty body)';
  return compact.length > maxLen ? `${compact.slice(0, maxLen)}…` : compact;
}

function validateCatalogUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_CATALOG_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function readStreamWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentLength = Number(response.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    throw new Error('Catalog response exceeded size limit.');
  }

  const reader = response.body?.getReader();
  if (!reader) return await response.text();

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Catalog response exceeded size limit.');
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

async function fetchUpstreamJson<T>(initialUrl: string): Promise<T> {
  let currentUrl = initialUrl;
  for (let hops = 0; hops < 4; hops++) {
    const safeUrl = validateCatalogUrl(currentUrl);
    if (!safeUrl) {
      throw new Error('Blocked unsupported catalog URL.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    let response: Response;
    try {
      response = await fetch(safeUrl.toString(), {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'FlowRdr/1.0 (Reading Fluency Reader)',
          Accept: 'application/json',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc) throw new Error('Catalog redirect missing target location.');
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }

    const contentType = response.headers.get('content-type') || '';
    const rawBody = await readStreamWithLimit(response, MAX_CATALOG_BYTES);

    if (!response.ok) {
      console.error('[api/gutendex] Upstream error response', {
        url: safeUrl.toString(),
        status: response.status,
        contentType: contentType || '(missing)',
        snippet: snippetOf(rawBody),
      });
      throw new Error(`Book catalog returned HTTP ${response.status}.`);
    }

    if (!contentType.toLowerCase().includes('application/json')) {
      console.error('[api/gutendex] Upstream returned non-JSON body', {
        url: safeUrl.toString(),
        status: response.status,
        contentType: contentType || '(missing)',
        snippet: snippetOf(rawBody),
      });
      throw new Error('Book catalog returned an unexpected non-JSON page. Please try again shortly.');
    }

    try {
      return JSON.parse(rawBody) as T;
    } catch {
      console.error('[api/gutendex] Upstream returned invalid JSON', {
        url: safeUrl.toString(),
        status: response.status,
        contentType,
        snippet: snippetOf(rawBody),
      });
      throw new Error('Book catalog returned unreadable JSON. Please try again shortly.');
    }
  }
  throw new Error('Too many redirects from book catalog.');
}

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

function mapOpenLibraryDoc(doc: OpenLibraryDoc, genreLabel?: string) {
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

async function queryOpenLibrary(options: {
  q?: string;
  subject?: string;
  page: number;
  limit: number;
  sortByEditions?: boolean;
}): Promise<{ numFound: number; docs: OpenLibraryDoc[] }> {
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

  const payload = await fetchUpstreamJson<{
    numFound?: number;
    docs?: OpenLibraryDoc[];
  }>(apiUrl.toString());

  return {
    numFound: typeof payload.numFound === 'number' ? payload.numFound : 0,
    docs: Array.isArray(payload.docs) ? payload.docs : [],
  };
}

export async function loadGutendexCatalog(query: {
  search?: string;
  topic?: string;
  page?: string | number;
}): Promise<CatalogResult> {
  try {
    const search = typeof query.search === 'string' ? query.search.trim().slice(0, 120) : '';
    const topic = typeof query.topic === 'string' ? query.topic.trim().toLowerCase().slice(0, 60) : '';
    const rawPage = Number(query.page ?? 1);
    const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 200 ? rawPage : 1;

    const effectiveTopic = topic && topic !== 'all' ? topic : 'all';
    const cacheKey = `ol-v2|${page}|${effectiveTopic}|${search.toLowerCase()}`;
    const cached = catalogCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        status: 200,
        body: cached.payload,
        cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
      };
    }

    let responseBody: Record<string, unknown>;

    if (search) {
      const limit = 32;
      const { numFound, docs } = await queryOpenLibrary({
        q: search,
        subject: effectiveTopic !== 'all' ? effectiveTopic.replace(/\s+/g, '_') : undefined,
        page,
        limit,
        sortByEditions: false,
      });

      const books = docs
        .filter((doc) => {
          const title = (doc.title || '').trim();
          return Boolean(title) && !LEGAL_TITLE_RE.test(title) && Array.isArray(doc.ia) && doc.ia.length > 0;
        })
        .map((doc) =>
          mapOpenLibraryDoc(
            doc,
            effectiveTopic !== 'all' ? CURATED_TOPICS[effectiveTopic]?.label || effectiveTopic : undefined
          )
        );

      responseBody = {
        count: numFound || books.length,
        page,
        hasNext: page * limit < numFound && books.length > 0,
        books,
        source: 'openlibrary',
      };
    } else if (effectiveTopic === 'all') {
      const perBucketLimit = 14;
      const settled = await Promise.allSettled(
        DEFAULT_MIX_KEYS.map((key) => {
          const cfg = CURATED_TOPICS[key];
          return queryOpenLibrary({
            q: cfg.query,
            subject: cfg.subject,
            page,
            limit: perBucketLimit,
          }).then((result) => ({ key, label: cfg.label, ...result }));
        })
      );

      const buckets: Array<{
        label: string;
        numFound: number;
        items: ReturnType<typeof mapOpenLibraryDoc>[];
      }> = [];
      let totalFound = 0;

      for (const entry of settled) {
        if (entry.status !== 'fulfilled') continue;
        const cleanItems = entry.value.docs
          .filter(isCleanBrowseDoc)
          .map((doc) => mapOpenLibraryDoc(doc, entry.value.label));
        totalFound += entry.value.numFound;
        buckets.push({
          label: entry.value.label,
          numFound: entry.value.numFound,
          items: cleanItems,
        });
      }

      if (buckets.length === 0) {
        throw new Error('Unable to load the public-domain catalog right now.');
      }

      const seenIds = new Set<number>();
      const seenTitles = new Set<string>();
      const authorCounts = new Map<string, number>();
      const interleaved: ReturnType<typeof mapOpenLibraryDoc>[] = [];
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

      responseBody = {
        count: totalFound || interleaved.length,
        page,
        hasNext: buckets.some((b) => page * perBucketLimit < b.numFound) && interleaved.length > 0,
        books: interleaved,
        source: 'openlibrary',
        curatedMix: true,
      };
    } else {
      const limit = 40;
      const cfg = CURATED_TOPICS[effectiveTopic];
      const { numFound, docs } = await queryOpenLibrary({
        q: cfg?.query,
        subject: cfg ? cfg.subject : effectiveTopic.replace(/\s+/g, '_'),
        page,
        limit,
      });

      const seenTitles = new Set<string>();
      const books = docs
        .filter(isCleanBrowseDoc)
        .map((doc) => mapOpenLibraryDoc(doc, cfg?.label || effectiveTopic))
        .filter((item) => {
          const key = normalizeTitleKey(item.title);
          if (key && seenTitles.has(key)) return false;
          if (key) seenTitles.add(key);
          return true;
        });

      responseBody = {
        count: numFound || books.length,
        page,
        hasNext: page * limit < numFound && books.length > 0,
        books,
        source: 'openlibrary',
      };
    }

    if (catalogCache.size > 60) {
      const oldestKey = catalogCache.keys().next().value;
      if (oldestKey) catalogCache.delete(oldestKey);
    }
    catalogCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: responseBody });

    return {
      status: 200,
      body: responseBody,
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to load the public-domain catalog right now.';
    return {
      status: 502,
      body: { error: message },
      cacheControl: 'no-store',
    };
  }
}

function jsonResponse(status: number, body: Record<string, unknown>, cacheControl?: string): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  };
  if (cacheControl) {
    headers['Cache-Control'] = cacheControl;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: 'GET, OPTIONS',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const result = await loadGutendexCatalog({
    search: url.searchParams.get('search') ?? '',
    topic: url.searchParams.get('topic') ?? '',
    page: url.searchParams.get('page') ?? '1',
  });
  return jsonResponse(result.status, result.body, result.cacheControl);
}
