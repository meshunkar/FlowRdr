import JSZip from 'jszip';
import type { BookChapter } from '../types';
import { healWordBreaks } from './tts';

export interface ExtractionResult {
  title: string;
  author: string;
  format: 'paste' | 'txt' | 'md' | 'pdf' | 'epub';
  chapters: BookChapter[];
  wordCount: number;
  cleanedNotes: string[];
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Clean extracted plain text by normalizing line breaks, removing standalone
 * page numbers, collapsing repeated whitespace, and reflowing broken lines.
 */
export function cleanExtractedText(raw: string): { text: string; notes: string[] } {
  const notes: string[] = [];
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\u00a0/g, ' ');

  // Remove hyphenation split across line breaks ("read-\ning" -> "reading")
  const hyphenCount = (text.match(/[a-zA-Z]-\n[a-zA-Z]/g) || []).length;
  if (hyphenCount > 0) {
    text = text.replace(/([a-zA-Z])-\n([a-zA-Z])/g, '$1$2');
    notes.push(`Joined ${hyphenCount} hyphenated line breaks`);
  }

  const lines = text.split('\n');
  let removedPageNumbers = 0;

  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    // Strip obvious standalone page markers: "12", "- 12 -", "Page 4 of 12", "[3]"
    if (
      /^\d{1,4}$/.test(trimmed) ||
      /^[-—–]\s*\d{1,4}\s*[-—–]$/.test(trimmed) ||
      /^\[\d{1,4}\]$/.test(trimmed) ||
      /^page\s+\d{1,4}(?:\s+of\s+\d{1,4})?$/i.test(trimmed)
    ) {
      removedPageNumbers++;
      return false;
    }
    return true;
  });

  if (removedPageNumbers > 0) {
    notes.push(`Removed ${removedPageNumbers} page number line${removedPageNumbers === 1 ? '' : 's'}`);
  }

  // Detect lines that repeat identically 3+ times (running headers/footers)
  const lineFreq = new Map<string, number>();
  for (const l of filtered) {
    const t = l.trim();
    if (t.length >= 4 && t.length <= 75 && !/[.!?]$/.test(t)) {
      lineFreq.set(t, (lineFreq.get(t) ?? 0) + 1);
    }
  }
  const repeatedHeaders = new Set(
    Array.from(lineFreq.entries())
      .filter(([, count]) => count >= 3)
      .map(([line]) => line)
  );
  let headerRemoved = 0;
  const withoutHeaders = filtered.filter((l) => {
    const t = l.trim();
    if (repeatedHeaders.has(t)) {
      headerRemoved++;
      return false;
    }
    return true;
  });
  if (headerRemoved > 0) {
    notes.push(`Stripped ${headerRemoved} repeated header/footer line${headerRemoved === 1 ? '' : 's'}`);
  }

  // Join single line breaks inside paragraphs while preserving blank-line breaks
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of withoutHeaders) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.length > 0) {
        paragraphs.push(current.join(' ').replace(/\s+/g, ' ').trim());
        current = [];
      }
    } else {
      current.push(trimmed);
    }
  }
  if (current.length > 0) {
    paragraphs.push(current.join(' ').replace(/\s+/g, ' ').trim());
  }

  const final = paragraphs.map((p) => healWordBreaks(p)).join('\n\n').trim();
  if (paragraphs.length > 0 && raw.includes('\n')) {
    notes.push(`Organized into ${paragraphs.length} clean paragraph${paragraphs.length === 1 ? '' : 's'}`);
  }
  return { text: final, notes };
}

function stripMarkdownSyntax(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*_]{3,}\s*$/gm, '');
}

/**
 * Split long plain text into readable chapters/pages (~700 words per page if no chapter headings).
 */
export function splitIntoChapters(text: string, fallbackTitle = 'Section'): BookChapter[] {
  const headingRegex = /^(?:#{1,2}\s+.+|(?:CHAPTER|Chapter|PART|Part|BOOK|Book)\s+(?:[IVXLCDM]+|\d+|[A-Z][a-z]+).*)$/m;

  const lines = text.split('\n');
  const sections: BookChapter[] = [];
  let currentTitle = '';
  let currentLines: string[] = [];
  let foundHeadings = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    const isHeading =
      trimmed.length > 0 &&
      trimmed.length <= 90 &&
      (trimmed.startsWith('# ') ||
        trimmed.startsWith('## ') ||
        /^(?:CHAPTER|Chapter|PART|Part|BOOK|Book)\s+(?:[IVXLCDM]+|\d+)\b/.test(trimmed));

    if (isHeading && (currentLines.join('\n').trim().length > 100 || foundHeadings > 0)) {
      const body = currentLines.join('\n').trim();
      if (body) {
        sections.push({
          id: `ch-${sections.length + 1}`,
          title: currentTitle || `${fallbackTitle} ${sections.length + 1}`,
          content: body,
        });
      }
      currentTitle = trimmed.replace(/^#{1,3}\s+/, '').trim();
      currentLines = [];
      foundHeadings++;
    } else if (isHeading && !currentTitle) {
      currentTitle = trimmed.replace(/^#{1,3}\s+/, '').trim();
      foundHeadings++;
    } else {
      currentLines.push(line);
    }
  }

  const remaining = currentLines.join('\n').trim();
  if (remaining) {
    sections.push({
      id: `ch-${sections.length + 1}`,
      title: currentTitle || (sections.length === 0 ? 'Full Text' : `${fallbackTitle} ${sections.length + 1}`),
      content: remaining,
    });
  }

  // If no explicit headings and long text, paginate gently (~650 words per page)
  if (!headingRegex.test(text) && sections.length === 1 && countWords(sections[0].content) > 800) {
    const paragraphs = sections[0].content.split(/\n{2,}/).filter(Boolean);
    const pages: BookChapter[] = [];
    let buf: string[] = [];
    let bufWords = 0;
    const TARGET = 600;

    for (const p of paragraphs) {
      const wc = countWords(p);
      if (buf.length > 0 && bufWords + wc > TARGET) {
        pages.push({
          id: `pg-${pages.length + 1}`,
          title: `Page ${pages.length + 1}`,
          content: buf.join('\n\n'),
        });
        buf = [];
        bufWords = 0;
      }
      buf.push(p);
      bufWords += wc;
    }
    if (buf.length > 0) {
      pages.push({
        id: `pg-${pages.length + 1}`,
        title: `Page ${pages.length + 1}`,
        content: buf.join('\n\n'),
      });
    }
    return pages;
  }

  return sections.length > 0
    ? sections
    : [{ id: 'ch-1', title: 'Full Text', content: text.trim() }];
}

function htmlToCleanText(html: string): { title: string; text: string } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, nav, svg, head').forEach((el) => el.remove());

  const h1 = doc.querySelector('h1, h2');
  const title = h1?.textContent?.trim() || '';

  const blockTags = doc.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, div');
  const paragraphs: string[] = [];
  if (blockTags.length > 0) {
    doc.body.querySelectorAll('p, h1, h2, h3, h4, blockquote').forEach((el) => {
      const txt = el.textContent?.replace(/\s+/g, ' ').trim();
      if (txt && txt.length > 1) paragraphs.push(txt);
    });
  }
  const fallback = doc.body.textContent?.replace(/\s+/g, ' ').trim() || '';
  const text = paragraphs.length > 0 ? paragraphs.join('\n\n') : fallback;
  return { title, text };
}

export async function extractFromFile(file: File): Promise<ExtractionResult> {
  const lower = file.name.toLowerCase();
  const baseTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Book';

  if (lower.endsWith('.txt')) {
    const raw = await file.text();
    const { text, notes } = cleanExtractedText(raw);
    const chapters = splitIntoChapters(text, 'Part');
    return {
      title: baseTitle,
      author: 'Local File',
      format: 'txt',
      chapters,
      wordCount: countWords(text),
      cleanedNotes: notes,
    };
  }

  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    const raw = await file.text();
    const stripped = stripMarkdownSyntax(raw);
    const { text, notes } = cleanExtractedText(stripped);
    const chapters = splitIntoChapters(text, 'Section');
    return {
      title: baseTitle,
      author: 'Markdown Document',
      format: 'md',
      chapters,
      wordCount: countWords(text),
      cleanedNotes: ['Removed Markdown formatting markers', ...notes],
    };
  }

  if (lower.endsWith('.pdf')) {
    const pdfjsLib = await import('pdfjs-dist');
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const rawPages: string[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let lastY: number | null = null;
      let currentLine = '';

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          // Larger vertical jump indicates paragraph break
          if (Math.abs(y - lastY) > 18) lines.push('');
          currentLine = item.str;
        } else {
          const prevChar = currentLine.slice(-1);
          const nextChar = item.str.slice(0, 1);
          const needsSpace =
            currentLine.length > 0 &&
            prevChar !== ' ' &&
            nextChar !== ' ' &&
            !/['’‘\-(\[]/.test(prevChar) &&
            !/['’‘.,!?;:)\]\-]/.test(nextChar);
          currentLine += (needsSpace ? ' ' : '') + item.str;
        }
        lastY = y;
      }
      if (currentLine.trim()) lines.push(currentLine.trim());
      rawPages.push(lines.join('\n'));
    }

    const joined = rawPages.join('\n\n---PAGEBREAK---\n\n');
    const { text: cleanedWhole, notes } = cleanExtractedText(joined.replace(/---PAGEBREAK---/g, ''));

    // Build page-by-page chapters if PDF has multiple readable pages
    const pageChapters: BookChapter[] = [];
    if (pdf.numPages > 1) {
      rawPages.forEach((rawPg, i) => {
        const { text } = cleanExtractedText(rawPg);
        if (text.length > 20) {
          pageChapters.push({
            id: `pdf-p-${i + 1}`,
            title: `Page ${i + 1}`,
            content: text,
          });
        }
      });
    }

    const chapters = pageChapters.length > 0 ? pageChapters : splitIntoChapters(cleanedWhole, 'Page');
    return {
      title: baseTitle,
      author: 'PDF Document',
      format: 'pdf',
      chapters,
      wordCount: chapters.reduce((acc, ch) => acc + countWords(ch.content), 0),
      cleanedNotes: [`Extracted ${pdf.numPages} PDF page${pdf.numPages === 1 ? '' : 's'}`, ...notes],
    };
  }

  if (lower.endsWith('.epub')) {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    if (!containerXml) {
      throw new Error('Could not find container.xml inside this EPUB file.');
    }

    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const rootfilePath = containerDoc.querySelector('rootfile')?.getAttribute('full-path');
    if (!rootfilePath) {
      throw new Error('Invalid EPUB manifest structure.');
    }

    const opfXml = await zip.file(rootfilePath)?.async('string');
    if (!opfXml) {
      throw new Error('Could not read EPUB package file.');
    }

    const opfDir = rootfilePath.includes('/') ? rootfilePath.slice(0, rootfilePath.lastIndexOf('/') + 1) : '';
    const opfDoc = parser.parseFromString(opfXml, 'application/xml');

    const title =
      opfDoc.querySelector('title, dc\\:title')?.textContent?.trim() || baseTitle;
    const author =
      opfDoc.querySelector('creator, dc\\:creator')?.textContent?.trim() || 'EPUB Author';

    const manifest = new Map<string, { href: string; mediaType: string }>();
    opfDoc.querySelectorAll('manifest > item').forEach((item) => {
      const id = item.getAttribute('id');
      const href = item.getAttribute('href');
      const mediaType = item.getAttribute('media-type') || '';
      if (id && href) manifest.set(id, { href, mediaType });
    });

    const spineIds = Array.from(opfDoc.querySelectorAll('spine > itemref'))
      .map((ref) => ref.getAttribute('idref'))
      .filter((id): id is string => Boolean(id));

    const chapters: BookChapter[] = [];
    for (const id of spineIds) {
      const entry = manifest.get(id);
      if (!entry) continue;
      if (!/xhtml|html|xml/i.test(entry.mediaType) && !/\.x?html?$/i.test(entry.href)) continue;

      const resolvedPath = decodeURIComponent(opfDir + entry.href).replace(/\/+/g, '/');
      const htmlContent =
        (await zip.file(resolvedPath)?.async('string')) ||
        (await zip.file(entry.href)?.async('string'));
      if (!htmlContent) continue;

      const { title: chTitle, text } = htmlToCleanText(htmlContent);
      if (countWords(text) >= 15) {
        chapters.push({
          id: `epub-${chapters.length + 1}`,
          title: chTitle && chTitle.length <= 70 ? chTitle : `Chapter ${chapters.length + 1}`,
          content: text,
        });
      }
    }

    if (chapters.length === 0) {
      throw new Error('No readable text chapters were found inside this EPUB.');
    }

    return {
      title,
      author,
      format: 'epub',
      chapters,
      wordCount: chapters.reduce((acc, ch) => acc + countWords(ch.content), 0),
      cleanedNotes: [`Extracted ${chapters.length} chapter${chapters.length === 1 ? '' : 's'} from EPUB`],
    };
  }

  throw new Error('Unsupported file type. Please choose a PDF, TXT, MD, or EPUB file.');
}
