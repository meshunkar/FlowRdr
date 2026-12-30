import { BookOpenText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { safeFetchJson } from '../lib/safeFetchJson';
import type { SavedWord } from '../types';

interface SaveWordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (word: SavedWord) => void;
  initialWord?: string;
  contextSentence?: string;
  sourceTitle?: string;
  includeNepaliGloss: boolean;
  editingWord?: SavedWord | null;
}

export function SaveWordModal({
  isOpen,
  onClose,
  onSave,
  initialWord = '',
  contextSentence = '',
  sourceTitle = '',
  includeNepaliGloss,
  editingWord = null,
}: SaveWordModalProps) {
  const [word, setWord] = useState(initialWord);
  const [partOfSpeech, setPartOfSpeech] = useState('');
  const [pronunciation, setPronunciation] = useState('');
  const [meaning, setMeaning] = useState('');
  const [nepaliGloss, setNepaliGloss] = useState('');
  const [example, setExample] = useState('');
  const [context, setContext] = useState(contextSentence);
  const [tagsText, setTagsText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingWord) {
      setWord(editingWord.word);
      setPartOfSpeech(editingWord.partOfSpeech);
      setPronunciation(editingWord.pronunciation);
      setMeaning(editingWord.meaning);
      setNepaliGloss(editingWord.nepaliGloss);
      setExample(editingWord.example);
      setContext(editingWord.contextSentence);
      setTagsText(editingWord.tags.join(', '));
      setError(null);
      return;
    }

    setWord(initialWord);
    setPartOfSpeech('');
    setPronunciation('');
    setMeaning('');
    setNepaliGloss('');
    setExample('');
    setContext(contextSentence);
    setTagsText('');
    setError(null);

    if (initialWord.trim()) {
      void fetchDefinition(initialWord.trim(), contextSentence);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialWord, contextSentence, editingWord]);

  async function fetchDefinition(targetWord: string, targetContext: string) {
    if (!targetWord) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await safeFetchJson<{
        partOfSpeech?: string;
        pronunciation?: string;
        meaning?: string;
        nepaliGloss?: string;
        example?: string;
        tags?: string[];
      }>(
        '/api/define',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            word: targetWord,
            context: targetContext,
            includeNepali: includeNepaliGloss,
          }),
        },
        'dictionary service'
      );
      setPartOfSpeech(data.partOfSpeech || '');
      setPronunciation(data.pronunciation || '');
      setMeaning(data.meaning || '');
      setNepaliGloss(data.nepaliGloss || '');
      setExample(data.example || '');
      if (Array.isArray(data.tags) && data.tags.length > 0) {
        setTagsText(data.tags.join(', '));
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? `${err.message} You can type a personal meaning below.`
          : 'You appear offline. Type a personal meaning below to save this word locally.';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }

  if (!isOpen) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanWord = word.trim();
    if (!cleanWord) {
      setError('Please enter a word or short phrase.');
      return;
    }
    const tags = tagsText
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 5);

    const saved: SavedWord = {
      id: editingWord?.id ?? `word-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      word: cleanWord,
      partOfSpeech: partOfSpeech.trim(),
      pronunciation: pronunciation.trim(),
      meaning: meaning.trim() || 'Saved for review',
      nepaliGloss: nepaliGloss.trim(),
      example: example.trim(),
      contextSentence: context.trim(),
      sourceTitle: editingWord?.sourceTitle ?? (sourceTitle || 'Personal Reading'),
      tags,
      status: editingWord?.status ?? 'reviewing',
      savedAt: editingWord?.savedAt ?? Date.now(),
      cardPalette: editingWord?.cardPalette ?? Math.floor(Math.random() * 4),
    };
    onSave(saved);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingWord ? 'Edit saved word' : 'Save to Word Vault'}
    >
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border p-5 shadow-xl sm:max-w-lg sm:rounded-xl sm:p-6"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border)',
          color: 'var(--fr-ink)',
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">
            {editingWord ? 'Edit Word Entry' : 'Save to Word Vault'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center rounded-lg"
            style={{ color: 'var(--fr-muted)' }}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex-1">
              <label htmlFor="vault-word" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
                Word or phrase
              </label>
              <input
                id="vault-word"
                type="text"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                placeholder="e.g., quiet composure"
                className="w-full rounded-lg border px-3 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--fr-canvas)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink)',
                }}
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={isLoading || !word.trim()}
                onClick={() => void fetchDefinition(word.trim(), context)}
                className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 sm:w-auto whitespace-nowrap"
                style={{
                  borderColor: 'var(--fr-accent)',
                  color: 'var(--fr-accent)',
                  backgroundColor: 'var(--fr-accent-soft)',
                }}
              >
                <BookOpenText className="h-3.5 w-3.5" aria-hidden="true" />
                {isLoading ? 'Looking up…' : 'Auto-define'}
              </button>
            </div>
          </div>

          {error && (
            <p
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--fr-border-strong)',
                backgroundColor: 'var(--fr-surface-alt)',
                color: 'var(--fr-ink-secondary)',
              }}
            >
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="vault-pos" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
                Part of speech
              </label>
              <input
                id="vault-pos"
                type="text"
                value={partOfSpeech}
                onChange={(e) => setPartOfSpeech(e.target.value)}
                placeholder="noun, verb, phrase"
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'var(--fr-canvas)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink)',
                }}
              />
            </div>
            <div>
              <label htmlFor="vault-pron" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
                Stress guide
              </label>
              <input
                id="vault-pron"
                type="text"
                value={pronunciation}
                onChange={(e) => setPronunciation(e.target.value)}
                placeholder="KAY-duns"
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'var(--fr-canvas)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink)',
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="vault-meaning" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              Simple meaning
            </label>
            <textarea
              id="vault-meaning"
              rows={2}
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder={isLoading ? 'Generating clear definition…' : 'Plain-English meaning'}
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--fr-canvas)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="vault-nepali" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              Nepali / simple gloss (optional)
            </label>
            <input
              id="vault-nepali"
              type="text"
              value={nepaliGloss}
              onChange={(e) => setNepaliGloss(e.target.value)}
              placeholder="e.g., लय / ताल (lay / taal)"
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--fr-canvas)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="vault-context" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              Source context sentence
            </label>
            <textarea
              id="vault-context"
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Sentence where you found this word"
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--fr-canvas)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="vault-tags" className="mb-1 block text-xs font-medium" style={{ color: 'var(--fr-muted)' }}>
              Tags (comma separated)
            </label>
            <input
              id="vault-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="fluency, speech, story"
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--fr-canvas)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            />
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] cursor-pointer rounded-lg border px-4 text-sm font-medium"
            style={{
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink-secondary)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[42px] cursor-pointer rounded-lg px-5 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--fr-accent)',
              color: 'var(--fr-accent-ink)',
            }}
          >
            {editingWord ? 'Save Changes' : 'Save to Vault'}
          </button>
        </div>
      </form>
    </div>
  );
}
