import { FileText, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { SAMPLE_PASSAGES } from '../lib/sampleLibrary';
import {
  cleanExtractedText,
  countWords,
  extractFromFile,
  splitIntoChapters,
  type ExtractionResult,
} from '../lib/textExtract';
import type { LibraryBook } from '../types';

interface ImportViewProps {
  onImportBook: (book: LibraryBook) => void;
}

export function ImportView({ onImportBook }: ImportViewProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [rawText, setRawText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ExtractionResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  async function processFile(file: File) {
    setIsExtracting(true);
    setError(null);
    setPreview(null);
    try {
      const result = await extractFromFile(file);
      setPreview(result);
      setTitle(result.title);
      setAuthor(result.author);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract text from this file.');
    } finally {
      setIsExtracting(false);
    }
  }

  function handleOpenPreview() {
    if (!preview) return;
    const book: LibraryBook = {
      id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || preview.title,
      author: author.trim() || preview.author,
      category: 'Imported',
      level: 'Intermediate',
      description: `Imported ${preview.format.toUpperCase()} document · ${preview.chapters.length} section${preview.chapters.length === 1 ? '' : 's'}.`,
      coverTone: '#2E435A',
      chapters: preview.chapters,
      wordCount: preview.wordCount,
      isOfflineSaved: true,
      isImported: true,
      sourceFormat: preview.format,
      lastChapterIndex: 0,
      lastGroupIndex: 0,
      lastReadAt: Date.now(),
      createdAt: Date.now(),
    };
    onImportBook(book);
  }

  function handleOpenPasted() {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setError('Please paste some text or choose a sample paragraph first.');
      return;
    }
    setError(null);
    const { text } = cleanExtractedText(trimmed);
    const chapters = splitIntoChapters(text, 'Page');
    const book: LibraryBook = {
      id: `paste-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || text.split(/\s+/).slice(0, 6).join(' ') + (countWords(text) > 6 ? '…' : ''),
      author: author.trim() || 'Pasted Text',
      category: 'Imported',
      level: 'Intermediate',
      description: 'Saved locally from pasted text.',
      coverTone: '#1E4068',
      chapters,
      wordCount: countWords(text),
      isOfflineSaved: true,
      isImported: true,
      sourceFormat: 'paste',
      lastChapterIndex: 0,
      lastGroupIndex: 0,
      lastReadAt: Date.now(),
      createdAt: Date.now(),
    };
    onImportBook(book);
  }

  function handleCleanPaste() {
    if (!rawText.trim()) return;
    const { text } = cleanExtractedText(rawText);
    setRawText(text);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-28 sm:px-6 sm:pt-10 md:pb-16">
      <div className="mb-8">
        <h1
          className="font-display text-3xl font-semibold tracking-tight"
          style={{ color: 'var(--fr-ink)', textWrap: 'balance' }}
        >
          Import Text or Books
        </h1>
        <p className="mt-1.5 max-w-xl text-sm" style={{ color: 'var(--fr-muted)' }}>
          Paste any article or drop a PDF, TXT, Markdown, or EPUB file. Extraction happens directly in your browser — page numbers, extra line breaks, and repeated headers are cleaned automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Paste & File Import */}
        <div className="space-y-6 lg:col-span-7">
          {/* File Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processFile(file);
            }}
            className="rounded-xl border border-dashed p-6 text-center transition-colors sm:p-8"
            style={{
              borderColor: isDragging ? 'var(--fr-accent)' : 'var(--fr-border-strong)',
              backgroundColor: isDragging ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
            }}
          >
            <Upload
              className="mx-auto h-7 w-7"
              style={{ color: 'var(--fr-accent)' }}
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
              {isExtracting ? 'Extracting clean text…' : 'Drop PDF, EPUB, TXT, or MD file here'}
            </p>
            <p className="mt-1 text-xs" style={{ color: 'var(--fr-muted)' }}>
              Processed privately on your device · Saved offline automatically
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.epub,.txt,.md,.markdown,text/plain,application/pdf,application/epub+zip"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void processFile(f);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={isExtracting}
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 min-h-[42px] cursor-pointer rounded-lg border px-4 text-xs font-semibold transition-colors disabled:opacity-50"
              style={{
                borderColor: 'var(--fr-border-strong)',
                backgroundColor: 'var(--fr-canvas)',
                color: 'var(--fr-ink)',
              }}
            >
              Choose File
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border px-4 py-3 text-sm"
              style={{
                borderColor: 'var(--fr-border-strong)',
                backgroundColor: 'var(--fr-surface-alt)',
                color: 'var(--fr-ink)',
              }}
            >
              {error}
            </div>
          )}

          {/* Extracted File Preview */}
          {preview && (
            <div
              className="rounded-xl border p-5"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-accent)',
              }}
            >
              <div className="flex items-start gap-3">
                <FileText className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium" style={{ color: 'var(--fr-accent)' }}>
                    Ready to read · {preview.format.toUpperCase()} · {preview.chapters.length} section{preview.chapters.length === 1 ? '' : 's'} · {preview.wordCount.toLocaleString()} words
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Title"
                      aria-label="Imported title"
                      className="rounded-lg border px-3 py-2 text-sm"
                      style={{
                        backgroundColor: 'var(--fr-canvas)',
                        borderColor: 'var(--fr-border)',
                        color: 'var(--fr-ink)',
                      }}
                    />
                    <input
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Author"
                      aria-label="Imported author"
                      className="rounded-lg border px-3 py-2 text-sm"
                      style={{
                        backgroundColor: 'var(--fr-canvas)',
                        borderColor: 'var(--fr-border)',
                        color: 'var(--fr-ink)',
                      }}
                    />
                  </div>
                  {preview.cleanedNotes.length > 0 && (
                    <p className="mt-2.5 text-xs" style={{ color: 'var(--fr-muted)' }}>
                      {preview.cleanedNotes.join(' · ')}
                    </p>
                  )}
                  <p
                    className="mt-3 line-clamp-3 rounded-lg p-3 font-reading-serif text-xs leading-relaxed"
                    style={{
                      backgroundColor: 'var(--fr-canvas)',
                      color: 'var(--fr-ink-secondary)',
                    }}
                  >
                    {preview.chapters[0]?.content}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenPreview}
                      className="min-h-[42px] cursor-pointer rounded-lg px-5 text-sm font-semibold"
                      style={{
                        backgroundColor: 'var(--fr-accent)',
                        color: 'var(--fr-accent-ink)',
                      }}
                    >
                      Open in Reader
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      className="min-h-[42px] cursor-pointer rounded-lg border px-4 text-xs font-medium"
                      style={{
                        borderColor: 'var(--fr-border)',
                        color: 'var(--fr-ink-secondary)',
                      }}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Direct Text Paste */}
          <div
            className="rounded-xl border p-5"
            style={{
              backgroundColor: 'var(--fr-surface)',
              borderColor: 'var(--fr-border)',
            }}
          >
            <h2 className="font-display mb-3 text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
              Paste Text Directly
            </h2>

            <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Optional title"
                aria-label="Passage title"
                className="rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'var(--fr-canvas)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink)',
                }}
              />
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Optional author or source"
                aria-label="Passage author"
                className="rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'var(--fr-canvas)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink)',
                }}
              />
            </div>

            <textarea
              rows={8}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste any paragraph, essay, speech, or chapter here…"
              aria-label="Text to read"
              className="w-full rounded-lg border p-3.5 text-sm leading-relaxed"
              style={{
                backgroundColor: 'var(--fr-canvas)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono-num text-xs" style={{ color: 'var(--fr-muted)' }}>
                {countWords(rawText).toLocaleString()} words
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!rawText.trim()}
                  onClick={handleCleanPaste}
                  className="min-h-[40px] cursor-pointer rounded-lg border px-3.5 text-xs font-medium disabled:opacity-40"
                  style={{
                    borderColor: 'var(--fr-border)',
                    color: 'var(--fr-ink-secondary)',
                  }}
                >
                  Clean Spacing
                </button>
                <button
                  type="button"
                  onClick={handleOpenPasted}
                  className="min-h-[40px] cursor-pointer rounded-lg px-5 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--fr-accent)',
                    color: 'var(--fr-accent-ink)',
                  }}
                >
                  Open in Reader
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: 3 Pre-loaded Sample Paragraphs */}
        <aside className="lg:col-span-5">
          <h2 className="font-display mb-3 text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
            Try a Sample Passage
          </h2>
          <p className="mb-4 text-xs leading-relaxed" style={{ color: 'var(--fr-muted)' }}>
            Load one of these practice paragraphs to experience natural phrasing right away.
          </p>

          <div className="space-y-3">
            {SAMPLE_PASSAGES.map((sample) => (
              <div
                key={sample.id}
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                }}
              >
                <div className="mb-1 flex items-center gap-2 text-xs" style={{ color: 'var(--fr-muted)' }}>
                  <span>{sample.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>{sample.author}</span>
                </div>
                <h3 className="font-display text-base font-semibold" style={{ color: 'var(--fr-ink)' }}>
                  {sample.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--fr-ink-secondary)' }}>
                  {sample.summary}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTitle(sample.title);
                      setAuthor(sample.author);
                      setRawText(sample.text);
                    }}
                    className="min-h-[36px] cursor-pointer rounded-lg border px-3 text-xs font-medium"
                    style={{
                      borderColor: 'var(--fr-border)',
                      color: 'var(--fr-ink-secondary)',
                    }}
                  >
                    Load into Editor
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onImportBook({
                        id: `sample-${sample.id}-${Date.now()}`,
                        title: sample.title,
                        author: sample.author,
                        category: 'Essay',
                        level: sample.level,
                        description: sample.summary,
                        coverTone: '#1E4068',
                        chapters: [{ id: 'ch-1', title: sample.title, content: sample.text }],
                        wordCount: countWords(sample.text),
                        isOfflineSaved: true,
                        isImported: true,
                        sourceFormat: 'paste',
                        lastChapterIndex: 0,
                        lastGroupIndex: 0,
                        lastReadAt: Date.now(),
                        createdAt: Date.now(),
                      })
                    }
                    className="min-h-[36px] cursor-pointer text-xs font-semibold underline underline-offset-4"
                    style={{ color: 'var(--fr-accent)' }}
                  >
                    Read now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
