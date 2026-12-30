/**
 * Text-to-Speech normalization, contraction healing, and voice ranking helpers.
 * Preserves apostrophes and hyphens while removing FlowRdr visual prosody markers
 * so browser speechSynthesis reads phrases smoothly and naturally.
 */

const NEGATIVE_CONTRACTION_STEMS =
  'can|don|won|shouldn|wouldn|couldn|didn|doesn|isn|aren|wasn|weren|hasn|haven|hadn|mustn|needn|ain|shan|daren|mightn|oughtn';

const NEGATIVE_CONTRACTION_RE = new RegExp(
  `\\b(${NEGATIVE_CONTRACTION_STEMS})\\s*['’‘ʼ´]\\s*(t)\\b`,
  'gi'
);

const SUFFIX_CONTRACTION_RE =
  /\b([A-Za-z]+)\s*['’‘ʼ´]\s*(s|re|ve|ll|d|m)\b/gi;

const BROKEN_HYPHEN_RE = /\b([A-Za-z]{2,})\s+-\s+([A-Za-z]{2,})\b/g;

const POSSESSIVE_PLURAL_RE = /\b([A-Za-z]+s)\s+['’‘ʼ´](?=\s|[.,!?;:]|$)/g;

const NATURAL_VOICE_KEYWORDS = [
  'natural',
  'neural',
  'enhanced',
  'premium',
  'wavenet',
  'studio',
  'multilingual',
  'online',
  'google us english',
  'google uk english',
  'aria',
  'jenny',
  'guy',
  'ava',
  'andrew',
  'emma',
  'brian',
  'sonia',
  'ryan',
  'libby',
  'natasha',
  'samantha',
  'daniel',
  'serena',
  'oliver',
  'karen',
  'moira',
  'tessa',
];

const ROBOTIC_VOICE_KEYWORDS = [
  'espeak',
  'compact',
  'novelty',
  'albert',
  'bad news',
  'bahh',
  'bells',
  'boing',
  'bubbles',
  'cellos',
  'deranged',
  'good news',
  'hysterical',
  'jester',
  'organ',
  'ralph',
  'superstar',
  'trinoids',
  'whisper',
  'zarvox',
  'fred',
];

export interface RankedVoice {
  voice: SpeechSynthesisVoice;
  score: number;
  qualityLabel: '' | 'Natural' | 'Enhanced';
  displayLabel: string;
}

/**
 * Rejoins contractions, possessives, and compound hyphenated words that were
 * accidentally separated by PDF/text extraction spaces (e.g., "shouldn ’ t" -> "shouldn’t",
 * "well - known" -> "well-known"), preserving original apostrophe style or straight apostrophe.
 */
export function healWordBreaks(text: string): string {
  if (!text) return '';
  return text
    .replace(NEGATIVE_CONTRACTION_RE, (_m, stem: string, suffix: string) => `${stem}'${suffix}`)
    .replace(SUFFIX_CONTRACTION_RE, (_m, stem: string, suffix: string) => `${stem}'${suffix}`)
    .replace(POSSESSIVE_PLURAL_RE, (_m, word: string) => `${word}'`)
    .replace(BROKEN_HYPHEN_RE, '$1-$2');
}

/**
 * Cleans a thought-group chunk or word right before passing it to SpeechSynthesisUtterance.
 * - Normalizes smart apostrophes (`’` -> `'`) so contractions stay intact
 * - Strips FlowRdr pause markers (`/`, `//`), linking curves (`◡`), and formatting noise
 * - Keeps sentence punctuation (`.`, `,`, `?`, `!`, `:`, `;`), apostrophes, and hyphens intact
 */
export function normalizeForSpeech(raw: string): string {
  if (!raw) return '';

  let text = raw
    // Normalize smart/curly apostrophes & prime marks to ASCII apostrophe
    .replace(/[\u2018\u2019\u201B\u02BC\u2032\u00B4`]/g, "'")
    // Normalize smart double quotes
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    // Normalize non-breaking spaces and zero-width chars
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ');

  // Heal any broken contractions/possessives/compound hyphens
  text = healWordBreaks(text);

  // Strip bracketed inline prosody notes like [Rising pitch]
  text = text.replace(/\[[^\]]*\]/g, ' ');

  // Strip FlowRdr pause markers and decorative/formatting symbols
  text = text
    .replace(/\/\/+/g, ' ') // double slash full pause
    .replace(/\s+\/\s+/g, ' ') // spaced single slash short pause
    .replace(/\/+/g, ' ') // remaining slashes
    .replace(/[◡◠^~*_#|•·]/g, ' ');

  // Convert em/en dashes to natural comma pause
  text = text.replace(/\s*[—–]\s*/g, ', ');

  // Remove double quotation marks so voices don't spell out quotes
  text = text.replace(/"/g, '');

  // Strip stray leading/trailing single quotes used as quotation marks, while keeping
  // word-internal apostrophes (don't, shouldn't, it's) and plural possessives (readers')
  text = text.replace(/(^|[\s([,])'+(?=\S)/g, '$1');
  text = text.replace(/(?<![A-Za-z]s)'+(?=$|[\s.,!?;:)\]])/g, '');

  // Normalize ellipsis & stray spaces before punctuation
  text = text
    .replace(/…/g, '...')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

export function clampSpeechRate(rate: number | undefined): number {
  if (typeof rate !== 'number' || Number.isNaN(rate)) return 0.95;
  return Math.min(1.35, Math.max(0.65, rate));
}

export function clampSpeechPitch(pitch: number | undefined): number {
  if (typeof pitch !== 'number' || Number.isNaN(pitch)) return 1.0;
  return Math.min(1.25, Math.max(0.75, pitch));
}

/**
 * Scores and sorts browser SpeechSynthesis voices so natural, neural, and enhanced
 * English voices appear first, with safe fallback to any available English/system voices.
 */
export function rankEnglishVoices(voices: SpeechSynthesisVoice[]): RankedVoice[] {
  if (!Array.isArray(voices) || voices.length === 0) return [];

  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : voices;

  return pool
    .map((voice): RankedVoice => {
      const nameLower = voice.name.toLowerCase();
      const langLower = voice.lang.toLowerCase();
      let score = 0;
      let qualityLabel: '' | 'Natural' | 'Enhanced' = '';

      if (nameLower.includes('neural') || nameLower.includes('natural') || nameLower.includes('wavenet')) {
        score += 120;
        qualityLabel = 'Natural';
      } else if (nameLower.includes('enhanced') || nameLower.includes('premium') || nameLower.includes('studio')) {
        score += 105;
        qualityLabel = 'Enhanced';
      } else if (NATURAL_VOICE_KEYWORDS.some((kw) => nameLower.includes(kw))) {
        score += 65;
        if (nameLower.includes('online') || nameLower.includes('google')) {
          qualityLabel = 'Enhanced';
        }
      }

      if (!voice.localService) score += 25;
      if (langLower === 'en-us' || langLower === 'en-gb') score += 22;
      else if (langLower === 'en-au' || langLower === 'en-ca' || langLower === 'en-ie' || langLower === 'en-nz') score += 14;
      else if (langLower.startsWith('en')) score += 6;

      if (voice.default) score += 8;

      if (ROBOTIC_VOICE_KEYWORDS.some((kw) => nameLower.includes(kw))) {
        score -= 80;
        qualityLabel = '';
      }

      const tag = qualityLabel ? ` · ${qualityLabel}` : '';
      const displayLabel = `${voice.name} (${voice.lang})${tag}`;

      return { voice, score, qualityLabel, displayLabel };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.voice.name.localeCompare(b.voice.name);
    });
}

/**
 * Resolves the user's preferred voice safely, falling back to the top-ranked English
 * voice or undefined (letting the browser pick its default voice).
 */
export function resolveSpeechVoice(
  rankedVoices: RankedVoice[],
  preferredVoiceURI: string
): SpeechSynthesisVoice | undefined {
  if (preferredVoiceURI) {
    const exact = rankedVoices.find((item) => item.voice.voiceURI === preferredVoiceURI);
    if (exact) return exact.voice;
  }
  return rankedVoices[0]?.voice;
}
