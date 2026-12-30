/**
 * Safe JSON fetch helper that verifies `response.ok` and checks that
 * `content-type` includes `application/json` before parsing JSON.
 * Prevents crashes when a server, proxy, or SPA fallback returns HTML instead of JSON.
 */

export interface SafeFetchJsonError extends Error {
  status?: number;
  url?: string;
  contentType?: string;
  isNonJson?: boolean;
}

export function extractTextSnippet(raw: string, maxLength = 180): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '(empty response body)';
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}…` : cleaned;
}

function makeError(
  message: string,
  meta: { status: number; url: string; contentType: string; isNonJson?: boolean }
): SafeFetchJsonError {
  const err = new Error(message) as SafeFetchJsonError;
  err.status = meta.status;
  err.url = meta.url;
  err.contentType = meta.contentType;
  if (meta.isNonJson) err.isNonJson = true;
  return err;
}

function looksLikeHtml(contentType: string, body: string): boolean {
  if (contentType.toLowerCase().includes('text/html')) return true;
  const start = body.trimStart().slice(0, 80).toLowerCase();
  return start.startsWith('<!doctype html') || start.startsWith('<html');
}

export async function safeFetchJson<T>(
  url: string,
  init?: RequestInit,
  serviceLabel = 'book service'
): Promise<T> {
  const response = await fetch(url, init);
  const contentType = response.headers.get('content-type') || '';
  const isJsonContentType = contentType.toLowerCase().includes('application/json');

  // If the endpoint did not return JSON (e.g., HTML 404 or SPA index.html fallback),
  // read the raw text safely, log diagnostic details, and raise a clear error.
  if (!isJsonContentType) {
    let rawText = '';
    try {
      rawText = await response.text();
    } catch {
      rawText = '';
    }
    const snippet = extractTextSnippet(rawText);
    console.error('[safeFetchJson] Expected JSON but received non-JSON response', {
      url: response.url || url,
      status: response.status,
      statusText: response.statusText,
      contentType: contentType || '(missing)',
      snippet,
    });

    if (looksLikeHtml(contentType, rawText)) {
      throw makeError(
        `The ${serviceLabel} returned an HTML page instead of JSON (HTTP ${response.status}). Check that the API route is deployed and reachable.`,
        { status: response.status, url: response.url || url, contentType, isNonJson: true }
      );
    }

    throw makeError(
      `The ${serviceLabel} returned an unexpected format instead of JSON (HTTP ${response.status}).`,
      { status: response.status, url: response.url || url, contentType, isNonJson: true }
    );
  }

  let rawJson = '';
  try {
    rawJson = await response.text();
  } catch {
    throw makeError(
      `Could not read the response from the ${serviceLabel} (HTTP ${response.status}).`,
      { status: response.status, url: response.url || url, contentType }
    );
  }

  let parsed: unknown;
  try {
    parsed = rawJson ? JSON.parse(rawJson) : null;
  } catch {
    const snippet = extractTextSnippet(rawJson);
    console.error('[safeFetchJson] Invalid JSON payload', {
      url: response.url || url,
      status: response.status,
      statusText: response.statusText,
      contentType,
      snippet,
    });
    throw makeError(
      `The ${serviceLabel} returned unreadable JSON (HTTP ${response.status}). Please try again shortly.`,
      { status: response.status, url: response.url || url, contentType, isNonJson: true }
    );
  }

  if (!response.ok) {
    const serverMessage =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : '';
    console.error('[safeFetchJson] Request failed with JSON error', {
      url: response.url || url,
      status: response.status,
      statusText: response.statusText,
      error: serverMessage || '(no error field)',
    });
    throw makeError(
      serverMessage || `Request failed with status ${response.status}.`,
      { status: response.status, url: response.url || url, contentType }
    );
  }

  return parsed as T;
}
