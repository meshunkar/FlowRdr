import type { ChunkViewMode, ChunkedPassage, GrammarRole, PauseType, ThoughtGroup } from '../types';
import { healWordBreaks } from './tts';

const CONNECTORS = new Set([
  'and', 'but', 'or', 'nor', 'for', 'yet', 'so', 'because', 'although', 'though',
  'while', 'when', 'where', 'if', 'unless', 'until', 'before', 'after', 'since',
  'that', 'which', 'who', 'whom', 'whose', 'however', 'therefore', 'meanwhile',
]);

const PREPOSITIONS = new Set([
  'in', 'on', 'at', 'to', 'with', 'from', 'into', 'over', 'under', 'through',
  'between', 'among', 'across', 'behind', 'beyond', 'during', 'without', 'within',
  'about', 'around', 'against', 'toward', 'towards', 'upon', 'of', 'by',
]);

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'for', 'by', 'with', 'as', 'it', 'its', 'he',
  'she', 'they', 'we', 'you', 'i', 'me', 'him', 'her', 'us', 'them', 'my',
  'your', 'his', 'our', 'their', 'this', 'that', 'these', 'those', 'and', 'but', 'or',
]);

function inferRole(words: string[]): GrammarRole {
  const first = words[0]?.toLowerCase().replace(/[^a-z'’-]/g, '').replace(/’/g, "'") ?? '';
  if (CONNECTORS.has(first)) return 'connector';
  if (PREPOSITIONS.has(first)) return 'modifier';
  if (words.some((w) => /^(is|are|was|were|have|has|had|can|could|will|would|should|must|may)$/i.test(w))) {
    return 'verb';
  }
  if (words.length <= 3) return 'subject';
  return 'clause';
}

function pickStressWords(words: string[]): string[] {
  const candidates = words
    .map((w) => w.replace(/^[^a-zA-Z0-9'’-]+|[^a-zA-Z0-9'’-]+$/g, ''))
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w.toLowerCase().replace(/’/g, "'")));
  if (candidates.length === 0) return [];
  return candidates.slice(0, 1);
}

/**
 * Lightweight deterministic rule-based phrase chunker used ONLY for instant
 * offline/manual previews. Primary prosody analysis runs through Gemini API.
 */
export function buildBasicChunks(
  text: string,
  chapterKey: string,
  mode: ChunkViewMode = 'native',
  source: 'offline' | 'manual' = 'offline'
): ChunkedPassage {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const groups: ThoughtGroup[] = [];
  let counter = 0;

  paragraphs.forEach((paragraph, paragraphIndex) => {
    const healedParagraph = healWordBreaks(paragraph);
    const tokens = healedParagraph.split(/\s+/).filter(Boolean);
    let buffer: string[] = [];

    const flush = (pause: PauseType) => {
      if (buffer.length === 0) return;
      const chunkText = buffer.join(' ');
      groups.push({
        id: `local-${paragraphIndex}-${counter++}`,
        text: chunkText,
        paragraphIndex,
        role: inferRole(buffer),
        pause,
        stressWords: mode === 'native' ? pickStressWords(buffer) : [],
        linking: [],
        note: '',
      });
      buffer = [];
    };

    tokens.forEach((token, idx) => {
      const clean = token.toLowerCase().replace(/[^a-z'’-]/g, '').replace(/’/g, "'");
      const nextIsBoundary = buffer.length >= 3 && (CONNECTORS.has(clean) || PREPOSITIONS.has(clean));
      if (nextIsBoundary) {
        flush('none');
      }

      buffer.push(token);

      const endsSentence = /[.!?]["')\]]*$/.test(token);
      const endsClause = /[,;:—–]["')\]]*$/.test(token);
      const isLastToken = idx === tokens.length - 1;

      if (endsSentence) {
        flush('full');
      } else if (endsClause) {
        flush('short');
      } else if (buffer.length >= (mode === 'simple' ? 5 : 6)) {
        flush('none');
      } else if (isLastToken) {
        flush('full');
      }
    });
  });

  return {
    chapterKey,
    mode,
    summary:
      source === 'offline'
        ? 'Basic phrasing applied offline. Click "Analyze Prosody" when online for full stress and linking cues.'
        : 'Custom manual phrasing.',
    groups,
    source,
    updatedAt: Date.now(),
  };
}

/**
 * Reconstruct simple grouping from an existing native passage (for instant Dual View).
 */
export function deriveSimpleView(passage: ChunkedPassage): ChunkedPassage {
  const simplified: ThoughtGroup[] = passage.groups.map((g, i) => ({
    ...g,
    id: `simple-${i}-${g.id}`,
    stressWords: [],
    linking: [],
    note: '',
  }));

  return {
    chapterKey: passage.chapterKey,
    mode: 'simple',
    summary: 'Clean thought-group phrasing without stress or linking cues.',
    groups: simplified,
    source: passage.source,
    updatedAt: passage.updatedAt,
  };
}
