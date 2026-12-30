/**
 * Safe public-domain plain-text endpoint (/api/gutenberg).
 * Works both as a standalone Vercel Serverless Function and as a shared handler
 * mounted by the local Express server (server.ts).
 */

export interface BookTextResult {
  status: number;
  body: Record<string, unknown>;
  cacheControl?: string;
}

const ALLOWED_BOOK_HOSTS = new Set([
  'www.gutenberg.org',
  'gutenberg.org',
  'www.gutendex.com',
  'gutendex.com',
  'openlibrary.org',
  'archive.org',
]);
const ARCHIVE_SUBDOMAIN_RE = /^[a-z0-9-]+\.(?:ca|us)\.archive\.org$/i;
const MAX_BOOK_BYTES = 5 * 1024 * 1024;

function snippetOf(raw: string, maxLen = 180): string {
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (!compact) return '(empty body)';
  return compact.length > maxLen ? `${compact.slice(0, maxLen)}…` : compact;
}

function validateAllowedBookUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_BOOK_HOSTS.has(host) && !ARCHIVE_SUBDOMAIN_RE.test(host)) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

function stripGutenbergBoilerplate(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const startMatch = text.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^*]*\*\*\*/i);
  if (startMatch && startMatch.index !== undefined) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = text.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^*]*\*\*\*/i);
  if (endMatch && endMatch.index !== undefined) {
    text = text.slice(0, endMatch.index);
  }

  return text
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s+|\s+$/g, '')
    .trim();
}

function looksLikeHtml(contentType: string, body: string): boolean {
  if (contentType.toLowerCase().includes('text/html')) return true;
  const start = body.trimStart().slice(0, 120).toLowerCase();
  return start.startsWith('<!doctype html') || start.startsWith('<html');
}

async function fetchAllowedBookText(initialUrl: string): Promise<string> {
  let currentUrl = initialUrl;
  for (let hops = 0; hops < 4; hops++) {
    const safeUrl = validateAllowedBookUrl(currentUrl);
    if (!safeUrl) {
      throw new Error('Only trusted HTTPS Project Gutenberg or Archive.org links are supported.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let response: Response;
    try {
      response = await fetch(safeUrl.toString(), {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'FlowRdr/1.0 (Reading Fluency Reader)',
          Accept: 'text/plain, text/*;q=0.9',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc) throw new Error('Redirect missing target URL.');
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }

    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      throw new Error(`Book source returned status ${response.status}.`);
    }

    if (contentType.toLowerCase().includes('text/html')) {
      console.error('[api/gutenberg] Book source returned HTML instead of plain text', {
        url: safeUrl.toString(),
        status: response.status,
        contentType,
      });
      throw new Error('Book source returned an HTML page instead of plain text.');
    }

    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_BOOK_BYTES) {
      throw new Error('File is too large to fetch in one request.');
    }

    const reader = response.body?.getReader();
    let decoded = '';
    if (!reader) {
      decoded = await response.text();
    } else {
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > MAX_BOOK_BYTES) {
            await reader.cancel();
            throw new Error('Download exceeded the size limit.');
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
      decoded = new TextDecoder('utf-8', { fatal: false }).decode(combined);
    }

    if (looksLikeHtml(contentType, decoded)) {
      console.error('[api/gutenberg] Book body looks like HTML', {
        url: safeUrl.toString(),
        status: response.status,
        contentType: contentType || '(missing)',
        snippet: snippetOf(decoded),
      });
      throw new Error('Book source returned an HTML page instead of plain text.');
    }

    return decoded;
  }
  throw new Error('Too many redirects from book source.');
}

export async function loadGutenbergText(query: {
  id?: string;
  ia?: string;
  url?: string;
}): Promise<BookTextResult> {
  try {
    const gutenbergId = typeof query.id === 'string' ? query.id.trim() : '';
    const iaId = typeof query.ia === 'string' ? query.ia.trim() : '';
    const explicitUrl = typeof query.url === 'string' ? query.url.trim() : '';

    const validGutId = /^\d{1,7}$/.test(gutenbergId);
    const validIaId = /^[a-zA-Z0-9._-]{3,120}$/.test(iaId);

    if (!validGutId && !validIaId) {
      return {
        status: 400,
        body: { error: 'Invalid book identifier.' },
        cacheControl: 'no-store',
      };
    }

    const candidateUrls: string[] = [];
    if (explicitUrl && validateAllowedBookUrl(explicitUrl)) {
      candidateUrls.push(explicitUrl);
    }
    if (validGutId) {
      candidateUrls.push(
        `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.txt`,
        `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}-0.txt`,
        `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}.txt`
      );
    }
    if (validIaId) {
      candidateUrls.push(
        `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(iaId)}_djvu.txt`
      );
      if (validGutId) {
        candidateUrls.push(
          `https://archive.org/download/${encodeURIComponent(iaId)}/${gutenbergId}-8.txt`,
          `https://archive.org/download/${encodeURIComponent(iaId)}/${gutenbergId}-0.txt`,
          `https://archive.org/download/${encodeURIComponent(iaId)}/${gutenbergId}.txt`
        );
      }
    }

    let lastErr: Error | null = null;
    const deadlineAt = Date.now() + 8500;
    for (const candidate of candidateUrls) {
      if (Date.now() >= deadlineAt) {
        lastErr = lastErr ?? new Error('Book download timed out. Please try again or download directly from Project Gutenberg.');
        break;
      }
      try {
        const raw = await fetchAllowedBookText(candidate);
        const cleaned = stripGutenbergBoilerplate(raw);
        if (cleaned.length > 200) {
          return {
            status: 200,
            body: {
              id: validGutId ? gutenbergId : iaId,
              sourceUrl: validGutId
                ? `https://www.gutenberg.org/ebooks/${gutenbergId}`
                : `https://archive.org/details/${encodeURIComponent(iaId)}`,
              text: cleaned,
              length: cleaned.length,
            },
            cacheControl: 'public, s-maxage=3600, stale-while-revalidate=86400',
          };
        }
      } catch (e) {
        lastErr = e instanceof Error ? e : new Error('Download failed');
      }
    }

    return {
      status: 502,
      body: {
        error: lastErr?.message || 'Plain text is not available directly for this edition.',
      },
      cacheControl: 'no-store',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to download book.';
    return {
      status: 500,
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
  const result = await loadGutenbergText({
    id: url.searchParams.get('id') ?? '',
    ia: url.searchParams.get('ia') ?? '',
    url: url.searchParams.get('url') ?? '',
  });
  return jsonResponse(result.status, result.body, result.cacheControl);
}
