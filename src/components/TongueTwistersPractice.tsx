import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeForSpeech, rankEnglishVoices, resolveSpeechVoice } from '../lib/tts';

export type TongueTwisterCategory =
  | 'All'
  | 'S / SH'
  | 'P / B'
  | 'R / L'
  | 'TH'
  | 'K / G'
  | 'T / D'
  | 'F / V';

export type TongueTwisterDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface TongueTwisterItem {
  id: string;
  text: string;
  category: Exclude<TongueTwisterCategory, 'All'>;
  targetSound: string;
  difficulty: TongueTwisterDifficulty;
  tip: string;
  isCustom?: boolean;
}

export interface WordDiffToken {
  word: string;
  matched: boolean;
}

export interface DrillResult {
  twisterId: string;
  transcript: string;
  elapsedSeconds: number;
  spokenWords: number;
  wpm: number;
  accuracy: number;
  pointsEarned: number;
  isNewBest: boolean;
  leveledUp: boolean;
  newLevel: number;
  wordDiff: WordDiffToken[];
}

export interface BestTwisterScore {
  accuracy: number;
  wpm: number;
  points: number;
}

export interface DrillProgressState {
  totalPoints: number;
  dailyStreak: number;
  lastPracticeDate: string | null;
  completedIds: string[];
  bestScores: Record<string, BestTwisterScore>;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

interface TongueTwistersPracticeProps {
  preferredVoiceURI?: string;
}

const STORAGE_KEY = 'flowrdr:drills:v1';
const CUSTOM_STORAGE_KEY = 'flowrdr:drills:custom:v1';
const XP_PER_LEVEL = 250;

const CATEGORIES: TongueTwisterCategory[] = [
  'All',
  'S / SH',
  'P / B',
  'R / L',
  'TH',
  'K / G',
  'T / D',
  'F / V',
];

const PHONETIC_CATEGORIES: Array<Exclude<TongueTwisterCategory, 'All'>> = [
  'S / SH',
  'P / B',
  'R / L',
  'TH',
  'K / G',
  'T / D',
  'F / V',
];

const CATEGORY_DEFAULT_SOUNDS: Record<Exclude<TongueTwisterCategory, 'All'>, string> = {
  'S / SH': '/s/ · /ʃ/',
  'P / B': '/p/ · /b/',
  'R / L': '/r/ · /l/',
  TH: '/θ/ · /ð/',
  'K / G': '/k/ · /g/',
  'T / D': '/t/ · /d/',
  'F / V': '/f/ · /v/',
};

const MODEL_SPEEDS: Array<{ rate: number; label: string }> = [
  { rate: 0.75, label: '0.75x Slow' },
  { rate: 1.0, label: '1.0x Normal' },
  { rate: 1.25, label: '1.25x Fast' },
];

const DIFFICULTY_MULTIPLIER: Record<TongueTwisterDifficulty, number> = {
  Easy: 1.0,
  Medium: 1.35,
  Hard: 1.75,
};

const TONGUE_TWISTERS: TongueTwisterItem[] = [
  // S / SH (15)
  {
    id: 's-sh-1',
    text: 'She sells seashells by the seashore.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Easy',
    tip: 'Keep your tongue tip slightly behind your teeth for /s/, and pull it back with rounded lips for /ʃ/.',
  },
  {
    id: 's-sh-2',
    text: 'Six sleek swans swam swiftly southwards.',
    category: 'S / SH',
    targetSound: '/s/ · /sw/',
    difficulty: 'Medium',
    tip: 'Link the consonant clusters cleanly without inserting an extra vowel between /s/ and /w/.',
  },
  {
    id: 's-sh-3',
    text: 'Sure, Sarah sees six shy sheep shivering softly on the shore.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Hard',
    tip: 'Pause slightly after "Sure" and reset your lip shape deliberately before each /ʃ/ word.',
  },
  {
    id: 's-sh-4',
    text: 'Seven slick slimy snakes slowly sliding southward.',
    category: 'S / SH',
    targetSound: '/s/ · /sl/',
    difficulty: 'Medium',
    tip: 'Release /s/ directly into the crisp alveolar /l/ contact without widening your jaw.',
  },
  {
    id: 's-sh-5',
    text: 'Short shells shone brightly beside seven silver ships.',
    category: 'S / SH',
    targetSound: '/ʃ/ · /s/',
    difficulty: 'Medium',
    tip: 'Keep lips gently rounded for "short", "shells", "shone", and "ships", then flatten for "silver".',
  },
  {
    id: 's-sh-6',
    text: 'Susie shines shoes and socks in a sunny shoe shop.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Easy',
    tip: 'Let air hiss softly down the center of the tongue on /s/ and broaden the tongue tip for /ʃ/.',
  },
  {
    id: 's-sh-7',
    text: 'Sam’s shop stocks short spotted socks.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/ · /sp/',
    difficulty: 'Easy',
    tip: 'Hold a light continuous breath so the final /s/ endings stay audible.',
  },
  {
    id: 's-sh-8',
    text: 'Sixth sick sheikh’s sixth sheep’s sick.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/ · /ksθ/',
    difficulty: 'Hard',
    tip: 'Break "sixth" cleanly into /sɪksθ/ before gliding into each next sibilant slowly.',
  },
  {
    id: 's-sh-9',
    text: 'Shiny seashells shimmer silently under shallow summer streams.',
    category: 'S / SH',
    targetSound: '/ʃ/ · /s/',
    difficulty: 'Hard',
    tip: 'Keep your tongue relaxed between transitions so /ʃ/ never drifts into a whistling /s/.',
  },
  {
    id: 's-sh-10',
    text: 'Slowly drifting sailboats slip past silent sandy shores.',
    category: 'S / SH',
    targetSound: '/s/ · /sl/ · /ʃ/',
    difficulty: 'Medium',
    tip: 'Separate each initial /s/ cluster sharply to keep rhythm steady across the line.',
  },
  {
    id: 's-sh-11',
    text: 'Should sleepy sailors share spicy soup on chilly ships?',
    category: 'S / SH',
    targetSound: '/ʃ/ · /s/',
    difficulty: 'Medium',
    tip: 'Feel the difference between flat smiles on "sleepy/spicy" and rounded lips on "should/share/ships".',
  },
  {
    id: 's-sh-12',
    text: 'Silly Sally swiftly shooed seven silly sheep.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Easy',
    tip: 'Stress the vowel peaks in "Sally", "shooed", and "sheep" to avoid slurring the sibilants.',
  },
  {
    id: 's-sh-13',
    text: 'Soft snow settles silently on shadowy slate shingles.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Medium',
    tip: 'Keep airflow gentle and consistent across "settles", "silently", "shadowy", and "shingles".',
  },
  {
    id: 's-sh-14',
    text: 'Selfish shellfish swiftly sink beside shifting sea shadows.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Hard',
    tip: 'Articulate both syllables in "selfish" and "shellfish" distinctly before speeding up.',
  },
  {
    id: 's-sh-15',
    text: 'Six sharp shears swiftly snip soft satin sheets.',
    category: 'S / SH',
    targetSound: '/s/ · /ʃ/',
    difficulty: 'Hard',
    tip: 'Anchor each /s/ behind the teeth and pull the tongue slightly back on "sharp", "shears", and "sheets".',
  },

  // P / B (15)
  {
    id: 'p-b-1',
    text: 'Peter Piper picked a peck of pickled peppers.',
    category: 'P / B',
    targetSound: '/p/ · /k/',
    difficulty: 'Medium',
    tip: 'Release a crisp puff of air on every initial /p/ without letting the jaw tense up.',
  },
  {
    id: 'p-b-2',
    text: 'Betty Botter bought some butter, but she said the butter is bitter.',
    category: 'P / B',
    targetSound: '/b/ · /t/',
    difficulty: 'Medium',
    tip: 'Voice each /b/ gently with relaxed lips and separate the short vowel contrast in "Botter", "butter", and "bitter".',
  },
  {
    id: 'p-b-3',
    text: 'A big black bug bit a big black bear and made the big black bear bleed blood.',
    category: 'P / B',
    targetSound: '/b/ · /bl/',
    difficulty: 'Hard',
    tip: 'Keep the rhythm bouncy on stressed words ("big", "black", "bug") so the lip closures stay crisp.',
  },
  {
    id: 'p-b-4',
    text: 'Busy bakers bake bright brown berry breads.',
    category: 'P / B',
    targetSound: '/b/ · /br/',
    difficulty: 'Easy',
    tip: 'Use light lip contact for each /b/ and avoid puffing extra air before "bright" and "brown".',
  },
  {
    id: 'p-b-5',
    text: 'Paul packed plenty of purple plums into paper bags.',
    category: 'P / B',
    targetSound: '/p/ · /b/',
    difficulty: 'Easy',
    tip: 'Make initial /p/ aspirated with a soft pop of breath, and turn voice on for "bags".',
  },
  {
    id: 'p-b-6',
    text: 'Brave puppies bounce past bright blue benches.',
    category: 'P / B',
    targetSound: '/b/ · /p/',
    difficulty: 'Easy',
    tip: 'Alternate briskly between unvoiced /p/ in "puppies/past" and voiced /b/ in "brave/bounce/blue".',
  },
  {
    id: 'p-b-7',
    text: 'Polly’s proud peacock paraded past plump pink peaches.',
    category: 'P / B',
    targetSound: '/p/ · /pr/ · /pl/',
    difficulty: 'Medium',
    tip: 'Keep lip closure firm yet effortless so rapid /p/ clusters do not run out of breath.',
  },
  {
    id: 'p-b-8',
    text: 'Big blue bubbles bobbed briefly by Betty’s patio.',
    category: 'P / B',
    targetSound: '/b/ · /p/',
    difficulty: 'Medium',
    tip: 'Tap the vocal folds early on /b/ and snap cleanly into the crisp voiceless /p/ on "patio".',
  },
  {
    id: 'p-b-9',
    text: 'Proper copper coffee pots produce pure boiling brews.',
    category: 'P / B',
    targetSound: '/p/ · /b/',
    difficulty: 'Medium',
    tip: 'Do not clip the final /p/ in "copper" or blend the "pr-" onset into "puh-roper".',
  },
  {
    id: 'p-b-10',
    text: 'Black background, brown background, bright purple background.',
    category: 'P / B',
    targetSound: '/b/ · /p/',
    difficulty: 'Medium',
    tip: 'Release the /k/ in "background" cleanly before closing the lips for the next word.',
  },
  {
    id: 'p-b-11',
    text: 'Bouncing baby badgers boldly borrowed Ben’s best boots.',
    category: 'P / B',
    targetSound: '/b/',
    difficulty: 'Medium',
    tip: 'Let your jaw float loosely and move almost entirely with quick lip closures.',
  },
  {
    id: 'p-b-12',
    text: 'Please pay Paul promptly for peeling plump pickled pears.',
    category: 'P / B',
    targetSound: '/p/ · /pl/ · /pr/',
    difficulty: 'Hard',
    tip: 'Pace your breath on "promptly" so every consonant inside /prɑmptli/ stays distinct.',
  },
  {
    id: 'p-b-13',
    text: 'Betty’s bold brother balanced piles of brittle paper plates.',
    category: 'P / B',
    targetSound: '/b/ · /p/',
    difficulty: 'Hard',
    tip: 'Exaggerate the air puff on "piles", "paper", and "plates" compared with voiced "Betty’s/bold/brother".',
  },
  {
    id: 'p-b-14',
    text: 'Passionate pianists practice brisk passages before public performances.',
    category: 'P / B',
    targetSound: '/p/ · /b/',
    difficulty: 'Hard',
    tip: 'Keep a steady metronomic beat across the longer words to prevent skipping middle syllables.',
  },
  {
    id: 'p-b-15',
    text: 'Bob’s big pepper pot poured pepper beside Becky’s blue bowl.',
    category: 'P / B',
    targetSound: '/b/ · /p/',
    difficulty: 'Hard',
    tip: 'Watch the rapid switch between "pot/poured/pepper" and "beside/Becky’s/blue/bowl".',
  },

  // R / L (15)
  {
    id: 'r-l-1',
    text: 'Red lorry, yellow lorry, red lorry, yellow lorry.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Easy',
    tip: 'Touch the tongue tip firmly behind the top teeth for /l/; curl or bunch it back without touching for /r/.',
  },
  {
    id: 'r-l-2',
    text: 'Truly rural roads really require reliable lights.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Hard',
    tip: 'Slow down on "truly rural" and exaggerate the lip rounding on /r/ before releasing into /l/.',
  },
  {
    id: 'r-l-3',
    text: 'Larry rarely loses little leather luggage.',
    category: 'R / L',
    targetSound: '/l/ · /r/',
    difficulty: 'Medium',
    tip: 'Keep your jaw steady and let only the tongue tip alternate between the alveolar ridge and back.',
  },
  {
    id: 'r-l-4',
    text: 'Round and round the rugged rock the ragged rascal ran.',
    category: 'R / L',
    targetSound: '/r/',
    difficulty: 'Easy',
    tip: 'Round your lips lightly before every /r/ without letting your tongue tip strike the roof of the mouth.',
  },
  {
    id: 'r-l-5',
    text: 'Lucky Laura likes lemon lollipops.',
    category: 'R / L',
    targetSound: '/l/ · /r/',
    difficulty: 'Easy',
    tip: 'Tap the upper gum ridge crisply for every /l/ and relax slightly for the medial /r/ in "Laura".',
  },
  {
    id: 'r-l-6',
    text: 'Brightly lit lanterns line narrow rural lanes.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Medium',
    tip: 'Pause a hair between "narrow" and "rural" so your tongue resets smoothly into the /r/ curl.',
  },
  {
    id: 'r-l-7',
    text: 'Rory’s royal rabbit raced rapidly around lush lilies.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Medium',
    tip: 'Keep the final syllables clear on "royal", "rapidly", and "lilies" as you accelerate.',
  },
  {
    id: 'r-l-8',
    text: 'Little red robins regularly rest on low laurel limbs.',
    category: 'R / L',
    targetSound: '/l/ · /r/',
    difficulty: 'Hard',
    tip: 'Feel the bright tongue-tip contact on "little/low/laurel/limbs" versus retracted /r/ on "red/robins/rest".',
  },
  {
    id: 'r-l-9',
    text: 'Rolling rivers reflect lovely golden lantern light.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Medium',
    tip: 'Release the final /l/ in "reflect" and "golden" clearly before hitting "lantern light".',
  },
  {
    id: 'r-l-10',
    text: 'Early morning learners loudly read long literary lyrics.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Hard',
    tip: 'Slow down slightly across "literary lyrics" so every /r/ and /l/ gets its full vowel transition.',
  },
  {
    id: 'r-l-11',
    text: 'Ruby really loves riding lively roller coasters.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Easy',
    tip: 'Exaggerate the open smile for /l/ in "loves/lively" and rounded cheeks for /r/ in "Ruby/riding/roller".',
  },
  {
    id: 'r-l-12',
    text: 'Rarely do loyal runners linger along muddy river rails.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Medium',
    tip: 'Link vowels smoothly and keep the tongue tip agile between "linger", "along", and "rails".',
  },
  {
    id: 'r-l-13',
    text: 'Clara carefully cleared colorful glass bottles from the library rail.',
    category: 'R / L',
    targetSound: '/l/ · /r/',
    difficulty: 'Hard',
    tip: 'Pronounce "carefully" and "library" with full syllable clarity instead of dropping the middle /r/.',
  },
  {
    id: 'r-l-14',
    text: 'Three royal lorries rattled rapidly down narrow rocky lanes.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Hard',
    tip: 'Hold a consistent tempo through "lorries rattled rapidly" without flattening /r/ into /w/.',
  },
  {
    id: 'r-l-15',
    text: 'Real rock rollers rarely lose rhythm on long lively lines.',
    category: 'R / L',
    targetSound: '/r/ · /l/',
    difficulty: 'Medium',
    tip: 'Keep your breath steady from "rollers" through "rhythm" so the tongue stays light and bouncy.',
  },

  // TH (15)
  {
    id: 'th-1',
    text: 'I thought a thought, but the thought I thought was not the thought I thought I thought.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Hard',
    tip: 'Rest the tongue tip lightly between your teeth for unvoiced /θ/ ("thought") and add gentle voice for /ð/ ("the").',
  },
  {
    id: 'th-2',
    text: 'Thirty-three thieves thought they thrilled the throne throughout Thursday.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Hard',
    tip: 'Exhale steadily across the tongue tip rather than replacing /θ/ with /t/ or /f/.',
  },
  {
    id: 'th-3',
    text: 'These thousand tricky things thrill thoughtful thinkers.',
    category: 'TH',
    targetSound: '/ð/ · /θ/',
    difficulty: 'Medium',
    tip: 'Contrast the voiced vibration in "these" with the airy whisper of "thousand" and "thinkers".',
  },
  {
    id: 'th-4',
    text: 'The thirty-three thankful authors thought through their thesis.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Hard',
    tip: 'Slide the tongue quickly back after "the/their" and keep "thought through" airy and smooth.',
  },
  {
    id: 'th-5',
    text: 'Father and mother bathed together in the warm weather.',
    category: 'TH',
    targetSound: '/ð/',
    difficulty: 'Easy',
    tip: 'Every "th" here is voiced /ð/ — feel a gentle tickle on the tongue tip with continuous voicing.',
  },
  {
    id: 'th-6',
    text: 'Theo threw three thick thistles through the hedge.',
    category: 'TH',
    targetSound: '/θ/ · /θr/',
    difficulty: 'Medium',
    tip: 'Pull the tongue straight back from between your teeth directly into the /r/ curl on "threw/three/through".',
  },
  {
    id: 'th-7',
    text: 'Those thin feathers flutter smoothly through the breeze.',
    category: 'TH',
    targetSound: '/ð/ · /θ/',
    difficulty: 'Easy',
    tip: 'Use relaxed air for "thin/through" and keep vocal cords buzzing for "those/feathers/smoothly/the".',
  },
  {
    id: 'th-8',
    text: 'Whether the weather be fine or whether the weather be cold, we weather the weather.',
    category: 'TH',
    targetSound: '/ð/ · /w/',
    difficulty: 'Medium',
    tip: 'Keep "whether" and "weather" crisp with rhythmic stress on the first syllable of each.',
  },
  {
    id: 'th-9',
    text: 'Three thoughtful athletes thanked both brothers after the marathon.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Hard',
    tip: 'Finish the final /θ/ cleanly on "both" before tapping the voiced /ð/ in "brothers".',
  },
  {
    id: 'th-10',
    text: 'Thick leather boots thrive through thorny forest paths.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Medium',
    tip: 'Avoid rushing "paths" — let the tongue tip reach between the teeth before adding the final /z/ or /s/.',
  },
  {
    id: 'th-11',
    text: 'Ruth’s youthfulness thrilled three theater critics Thursday.',
    category: 'TH',
    targetSound: '/θ/',
    difficulty: 'Hard',
    tip: 'Pause slightly on "Ruth’s" to separate /θ/ and /s/ cleanly without letting them collapse.',
  },
  {
    id: 'th-12',
    text: 'This thing, that thing, those three things together.',
    category: 'TH',
    targetSound: '/ð/ · /θ/',
    difficulty: 'Easy',
    tip: 'Notice the voiced buzz on "this/that/those/together" versus the breathy puff on "thing/three".',
  },
  {
    id: 'th-13',
    text: 'Arthur thoroughly thought through the thorny arithmetic theory.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Hard',
    tip: 'Stress the strong vowels ("Arthur", "thoroughly", "theory") to keep the sentence flowing smoothly.',
  },
  {
    id: 'th-14',
    text: 'Both thoughtful mothers gathered thermal blankets for their trip.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Medium',
    tip: 'Alternate effortlessly between breathy /θ/ ("both/thoughtful/thermal") and voiced /ð/ ("mothers/gathered/their").',
  },
  {
    id: 'th-15',
    text: 'Thousandth thriving thinker thanked the third enthusiastic theater troupe.',
    category: 'TH',
    targetSound: '/θ/ · /ð/',
    difficulty: 'Hard',
    tip: 'Take a calm breath before starting so the consonant clusters stay crisp without straining.',
  },

  // K / G (14)
  {
    id: 'k-g-1',
    text: 'Clean clams crammed in clean cans.',
    category: 'K / G',
    targetSound: '/k/ · /kl/ · /kr/',
    difficulty: 'Easy',
    tip: 'Pop the back of the tongue crisply off the soft palate on every /k/ before gliding into /l/ or /r/.',
  },
  {
    id: 'k-g-2',
    text: 'Green glass globes glow greenly.',
    category: 'K / G',
    targetSound: '/g/ · /gl/ · /gr/',
    difficulty: 'Medium',
    tip: 'Keep vocal cords humming on /g/ and make each "gl-" / "gr-" transition smooth and unhurried.',
  },
  {
    id: 'k-g-3',
    text: 'Quick gray kangaroos quickly kick crisp green cucumbers.',
    category: 'K / G',
    targetSound: '/k/ · /g/ · /kw/',
    difficulty: 'Hard',
    tip: 'Maintain light breath support so rapid back-of-tongue stops never feel heavy or rushed.',
  },
  {
    id: 'k-g-4',
    text: 'Cooks quietly bake crisp golden cookies.',
    category: 'K / G',
    targetSound: '/k/ · /g/',
    difficulty: 'Easy',
    tip: 'Release the /k/ bursts softly and let "golden" stay smoothly voiced.',
  },
  {
    id: 'k-g-5',
    text: 'Good giggling geese glide gracefully across cool creeks.',
    category: 'K / G',
    targetSound: '/g/ · /k/',
    difficulty: 'Medium',
    tip: 'Contrast the warm buzz of /g/ in "good/giggling/geese" with crisp unvoiced /k/ in "across/cool/creeks".',
  },
  {
    id: 'k-g-6',
    text: 'A clever kitten caught a quick green cricket.',
    category: 'K / G',
    targetSound: '/k/ · /g/',
    difficulty: 'Easy',
    tip: 'Tap the back of the tongue lightly against the soft palate — avoid pushing from the throat.',
  },
  {
    id: 'k-g-7',
    text: 'Kate’s curious goat climbed grand rocky cliffs.',
    category: 'K / G',
    targetSound: '/k/ · /g/',
    difficulty: 'Medium',
    tip: 'Separate "grand" and "rocky" so the final /d/ doesn’t blur into /r/.',
  },
  {
    id: 'k-g-8',
    text: 'Grumpy gargoyles guard great glittering gates.',
    category: 'K / G',
    targetSound: '/g/ · /gr/ · /gl/',
    difficulty: 'Medium',
    tip: 'Give both syllables of "gargoyles" full rhythm before jumping into "guard great".',
  },
  {
    id: 'k-g-9',
    text: 'Careless cooks crack crooked golden gourds in kitchens.',
    category: 'K / G',
    targetSound: '/k/ · /g/',
    difficulty: 'Hard',
    tip: 'Keep the vowel contrast distinct across "crack", "crooked", and "gourds".',
  },
  {
    id: 'k-g-10',
    text: 'Critical critics quickly critique quirky comic kings.',
    category: 'K / G',
    targetSound: '/k/ · /kw/ · /kr/',
    difficulty: 'Hard',
    tip: 'Round lips sharply on "quickly/quirky" while keeping every /k/ crisp and airy.',
  },
  {
    id: 'k-g-11',
    text: 'Gorgeous gray geese gracefully gather crisp green grain.',
    category: 'K / G',
    targetSound: '/g/ · /k/',
    difficulty: 'Hard',
    tip: 'Stay relaxed through the middle of the line so voiced /g/ does not harden into /k/.',
  },
  {
    id: 'k-g-12',
    text: 'Kevin’s glowing kite caught gusts over calm gardens.',
    category: 'K / G',
    targetSound: '/k/ · /g/',
    difficulty: 'Easy',
    tip: 'Feel the soft burst of air on "Kevin’s/kite/caught/calm" versus voiced vibration in "glowing/gusts/gardens".',
  },
  {
    id: 'k-g-13',
    text: 'Clockwork crows caw clearly above rugged granite peaks.',
    category: 'K / G',
    targetSound: '/k/ · /g/',
    difficulty: 'Medium',
    tip: 'Articulate both /k/ sounds inside "clockwork" cleanly without pausing.',
  },
  {
    id: 'k-g-14',
    text: 'Galloping gray colts kick glistening pebbles across quiet creeks.',
    category: 'K / G',
    targetSound: '/g/ · /k/',
    difficulty: 'Hard',
    tip: 'Keep your jaw quiet and let the back of the tongue do quick, effortless taps.',
  },

  // T / D (13)
  {
    id: 't-d-1',
    text: 'Two tiny timid toads trying to trot to Tarrytown.',
    category: 'T / D',
    targetSound: '/t/ · /d/',
    difficulty: 'Easy',
    tip: 'Tap the very tip of your tongue lightly behind your upper teeth — avoid heavy jaw movement.',
  },
  {
    id: 't-d-2',
    text: 'Denise sees the fleece, Denise sees the fleas, at least Denise could sneeze.',
    category: 'T / D',
    targetSound: '/d/ · /t/ · /z/',
    difficulty: 'Medium',
    tip: 'Keep final /s/ voiceless in "fleece" and voiced /z/ buzzing slightly in "fleas" and "sneeze".',
  },
  {
    id: 't-d-3',
    text: 'Double bubble gum bubbles double when determined dancers tap twice.',
    category: 'T / D',
    targetSound: '/d/ · /t/ · /b/',
    difficulty: 'Hard',
    tip: 'Hold a steady beat on each stressed syllable to prevent dropping the crisp final /d/ and /t/.',
  },
  {
    id: 't-d-4',
    text: 'Ten tired turtles tiptoed toward tall dusty dunes.',
    category: 'T / D',
    targetSound: '/t/ · /d/',
    difficulty: 'Easy',
    tip: 'Use a gentle whisper of air on every /t/ and voice softly on "dusty dunes".',
  },
  {
    id: 't-d-5',
    text: 'Daring dragons dance down darkened dungeon doors.',
    category: 'T / D',
    targetSound: '/d/',
    difficulty: 'Easy',
    tip: 'Keep the tongue tip light against the ridge behind your top teeth so each /d/ stays agile.',
  },
  {
    id: 't-d-6',
    text: 'Twelve twinkling torches trimmed tall timber tents.',
    category: 'T / D',
    targetSound: '/t/ · /tw/ · /tr/',
    difficulty: 'Medium',
    tip: 'Release the /t/ in "twelve" and "twinkling" with crisp rounded lips into /w/.',
  },
  {
    id: 't-d-7',
    text: 'Did Doug dig two deep ditches during Tuesday’s drizzle?',
    category: 'T / D',
    targetSound: '/d/ · /t/',
    difficulty: 'Medium',
    tip: 'Watch the final consonants in "did/dig/deep" so they remain distinct and unblended.',
  },
  {
    id: 't-d-8',
    text: 'Toby’s dad taught two delighted toddlers to tap dance.',
    category: 'T / D',
    targetSound: '/t/ · /d/',
    difficulty: 'Medium',
    tip: 'Don’t swallow the middle /d/ of "toddlers" or the final /t/ in "taught".',
  },
  {
    id: 't-d-9',
    text: 'Timid detectives diligently tracked tangled dusty trails.',
    category: 'T / D',
    targetSound: '/t/ · /d/',
    difficulty: 'Hard',
    tip: 'Keep each syllable crisp inside "detectives" and "diligently" before speeding up.',
  },
  {
    id: 't-d-10',
    text: 'Determined drummers tapped tidy dotted rhythms till dawn.',
    category: 'T / D',
    targetSound: '/d/ · /t/',
    difficulty: 'Hard',
    tip: 'Use rhythmic accents on the first syllable of each word to stay synchronized.',
  },
  {
    id: 't-d-11',
    text: 'Todd toasted twelve tasty toasted tarts today.',
    category: 'T / D',
    targetSound: '/t/ · /d/',
    difficulty: 'Medium',
    tip: 'Let final /t/ endings pop softly instead of trailing off on "toasted" and "tarts".',
  },
  {
    id: 't-d-12',
    text: 'Dan’s dedicated dogs dashed directly toward tall dark docks.',
    category: 'T / D',
    targetSound: '/d/ · /t/',
    difficulty: 'Hard',
    tip: 'Articulate both syllables cleanly in "directly" and avoid dropping the /d/ in "toward".',
  },
  {
    id: 't-d-13',
    text: 'Tightly twisted twines tie two sturdy timber doors.',
    category: 'T / D',
    targetSound: '/t/ · /d/',
    difficulty: 'Hard',
    tip: 'Keep the tongue tip snapping crisply between the vowel sounds without tensing the neck.',
  },

  // F / V (13)
  {
    id: 'f-v-1',
    text: 'Fresh fried fish, fish fresh fried, fried fish fresh, fish fried fresh.',
    category: 'F / V',
    targetSound: '/f/ · /fr/',
    difficulty: 'Medium',
    tip: 'Lightly graze your lower lip against your upper front teeth so air flows evenly through every /f/.',
  },
  {
    id: 'f-v-2',
    text: 'Five frantic frogs fled from fifty fierce fishes.',
    category: 'F / V',
    targetSound: '/f/ · /fr/',
    difficulty: 'Easy',
    tip: 'Keep the lip-to-teeth contact gentle and bounce swiftly from the vowel into the next consonant.',
  },
  {
    id: 'f-v-3',
    text: 'Very vivid velvet vests vanish very swiftly in five foggy valleys.',
    category: 'F / V',
    targetSound: '/v/ · /f/',
    difficulty: 'Hard',
    tip: 'Use the exact same mouth shape for /v/ and /f/, turning your vocal vibration on for /v/ and off for /f/.',
  },
  {
    id: 'f-v-4',
    text: 'Victor’s velvet van veered swiftly past five farm fences.',
    category: 'F / V',
    targetSound: '/v/ · /f/',
    difficulty: 'Medium',
    tip: 'Feel your lower lip hum gently on "Victor’s/velvet/van/veered", then switch to airy /f/ on "five/farm/fences".',
  },
  {
    id: 'f-v-5',
    text: 'Four friendly foxes found fresh figs in the valley.',
    category: 'F / V',
    targetSound: '/f/ · /v/',
    difficulty: 'Easy',
    tip: 'Keep breath steady and light without biting hard on the lower lip.',
  },
  {
    id: 'f-v-6',
    text: 'Vivian’s favorite violets flourish vividly in fine fertile soil.',
    category: 'F / V',
    targetSound: '/v/ · /f/',
    difficulty: 'Hard',
    tip: 'Slow down across "favorite violets flourish vividly" to keep every /v/ and /f/ crisp.',
  },
  {
    id: 'f-v-7',
    text: 'Fearless firefighters fought fierce fires Friday.',
    category: 'F / V',
    targetSound: '/f/ · /fr/',
    difficulty: 'Medium',
    tip: 'Release the /f/ smoothly into the diphthongs in "firefighters" and "fierce fires".',
  },
  {
    id: 'f-v-8',
    text: 'Five brave divers ventured far into vast foaming waves.',
    category: 'F / V',
    targetSound: '/v/ · /f/',
    difficulty: 'Medium',
    tip: 'Keep voice flowing across "brave divers ventured" and sharpen the air puff on "far/foaming".',
  },
  {
    id: 'f-v-9',
    text: 'Fluffy velvet scarves flutter softly over frosty vines.',
    category: 'F / V',
    targetSound: '/f/ · /v/',
    difficulty: 'Medium',
    tip: 'Pay special attention to the final /v/ + /z/ in "scarves" and "vines".',
  },
  {
    id: 'f-v-10',
    text: 'Fickle fiddler frogs fiddle furiously for five clever foxes.',
    category: 'F / V',
    targetSound: '/f/ · /v/',
    difficulty: 'Hard',
    tip: 'Keep the rhythm light and clipped on "fickle fiddler" so the middle /l/ stays clear.',
  },
  {
    id: 'f-v-11',
    text: 'Valerie’s vibrant violin vibrates softly through evening fog.',
    category: 'F / V',
    targetSound: '/v/ · /f/',
    difficulty: 'Hard',
    tip: 'Hold gentle vibration through the initial /v/s and exhale crisply on "softly" and "fog".',
  },
  {
    id: 'f-v-12',
    text: 'Funny fawns frolic freely across verdant fields.',
    category: 'F / V',
    targetSound: '/f/ · /v/',
    difficulty: 'Easy',
    tip: 'Notice the contrast between effortless airflow on "funny/fawns/frolic" and the voiced hum of "verdant".',
  },
  {
    id: 'f-v-13',
    text: 'Forty-five ferocious falcons flew swiftly over five foggy fjords.',
    category: 'F / V',
    targetSound: '/f/ · /v/',
    difficulty: 'Hard',
    tip: 'Pronounce "fjords" cleanly as /fjɔːrdz/ and maintain consistent lip-to-teeth tension throughout.',
  },
];

const DEFAULT_PROGRESS: DrillProgressState = {
  totalPoints: 0,
  dailyStreak: 0,
  lastPracticeDate: null,
  completedIds: [],
  bestScores: {},
};

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadProgress(): DrillProgressState {
  if (typeof window === 'undefined') return DEFAULT_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<DrillProgressState>;
    return {
      totalPoints: typeof parsed.totalPoints === 'number' ? parsed.totalPoints : 0,
      dailyStreak: typeof parsed.dailyStreak === 'number' ? parsed.dailyStreak : 0,
      lastPracticeDate:
        typeof parsed.lastPracticeDate === 'string' ? parsed.lastPracticeDate : null,
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
      bestScores:
        parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function saveProgress(state: DrillProgressState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/storage errors
  }
}

function loadCustomTwisters(): TongueTwisterItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is TongueTwisterItem => {
        if (!entry || typeof entry !== 'object') return false;
        const obj = entry as Partial<TongueTwisterItem>;
        return (
          typeof obj.id === 'string' &&
          typeof obj.text === 'string' &&
          obj.text.trim().length > 0 &&
          typeof obj.category === 'string' &&
          PHONETIC_CATEGORIES.includes(obj.category as Exclude<TongueTwisterCategory, 'All'>) &&
          (obj.difficulty === 'Easy' || obj.difficulty === 'Medium' || obj.difficulty === 'Hard') &&
          typeof obj.tip === 'string'
        );
      })
      .map((entry) => ({
        ...entry,
        targetSound:
          typeof entry.targetSound === 'string' && entry.targetSound.trim().length > 0
            ? entry.targetSound
            : CATEGORY_DEFAULT_SOUNDS[entry.category],
        isCustom: true,
      }));
  } catch {
    return [];
  }
}

function saveCustomTwisters(items: TongueTwisterItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota/storage errors
  }
}

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function tokenizeWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => normalizeWord(w).length > 0);
}

/**
 * Computes word-level LCS alignment between target phrase and spoken transcript.
 * Returns per-word match highlights and overall accuracy percentage.
 */
function scoreTranscript(
  targetText: string,
  spokenText: string
): { wordDiff: WordDiffToken[]; accuracy: number; spokenWords: number } {
  const targetTokens = tokenizeWords(targetText);
  const spokenTokens = tokenizeWords(spokenText);

  const normTarget = targetTokens.map(normalizeWord);
  const normSpoken = spokenTokens.map(normalizeWord);

  const n = normTarget.length;
  const m = normSpoken.length;

  if (n === 0) {
    return { wordDiff: [], accuracy: 0, spokenWords: m };
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array<number>(m + 1).fill(0)
  );

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      if (normTarget[i - 1] === normSpoken[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  const matchedFlags = new Array<boolean>(n).fill(false);
  let i = n;
  let j = m;
  let matchedCount = 0;

  while (i > 0 && j > 0) {
    if (normTarget[i - 1] === normSpoken[j - 1]) {
      matchedFlags[i - 1] = true;
      matchedCount += 1;
      i -= 1;
      j -= 1;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i -= 1;
    } else {
      j -= 1;
    }
  }

  const wordDiff: WordDiffToken[] = targetTokens.map((word, idx) => ({
    word,
    matched: matchedFlags[idx],
  }));

  const accuracy = Math.round((matchedCount / n) * 100);
  return { wordDiff, accuracy, spokenWords: m };
}

function calculatePoints(
  accuracy: number,
  wpm: number,
  difficulty: TongueTwisterDifficulty,
  spokenWords: number
): number {
  if (spokenWords < 2 || accuracy < 20) return 0;
  const accuracyBase = accuracy * 0.65;
  const speedBonus = Math.min(200, Math.max(0, wpm)) * 0.18;
  const multiplier = DIFFICULTY_MULTIPLIER[difficulty];
  return Math.max(5, Math.round((accuracyBase + speedBonus) * multiplier));
}

function getLevelFromPoints(points: number): number {
  return Math.floor(points / XP_PER_LEVEL) + 1;
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

function formatSeconds(sec: number): string {
  return `${sec.toFixed(1)}s`;
}

export function TongueTwistersPractice({ preferredVoiceURI = '' }: TongueTwistersPracticeProps) {
  const [selectedCategory, setSelectedCategory] = useState<TongueTwisterCategory>('All');
  const [customTwisters, setCustomTwisters] = useState<TongueTwisterItem[]>(() =>
    loadCustomTwisters()
  );
  const [currentId, setCurrentId] = useState<string>(TONGUE_TWISTERS[0].id);
  const [progress, setProgress] = useState<DrillProgressState>(() => loadProgress());

  // Custom submission modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const [customCategory, setCustomCategory] =
    useState<Exclude<TongueTwisterCategory, 'All'>>('S / SH');
  const [customDifficulty, setCustomDifficulty] = useState<TongueTwisterDifficulty>('Medium');
  const [customTargetSound, setCustomTargetSound] = useState('');
  const [customTip, setCustomTip] = useState('');
  const [customFormError, setCustomFormError] = useState<string | null>(null);

  // Speech Recognition state
  const [isListening, setIsListening] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<DrillResult | null>(null);

  // Model TTS state
  const [modelRate, setModelRate] = useState<number>(1.0);
  const [isModelPlaying, setIsModelPlaying] = useState(false);

  // MediaRecorder state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [recordingMime, setRecordingMime] = useState<string>('audio/webm');
  const [recordingError, setRecordingError] = useState<string | null>(null);

  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const recorderSupported =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const allTwisters = useMemo(
    () => [...customTwisters, ...TONGUE_TWISTERS],
    [customTwisters]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<TongueTwisterCategory, number> = {
      All: allTwisters.length,
      'S / SH': 0,
      'P / B': 0,
      'R / L': 0,
      TH: 0,
      'K / G': 0,
      'T / D': 0,
      'F / V': 0,
    };
    for (const item of allTwisters) {
      counts[item.category] += 1;
    }
    return counts;
  }, [allTwisters]);

  const filteredList = useMemo(() => {
    if (selectedCategory === 'All') return allTwisters;
    return allTwisters.filter((item) => item.category === selectedCategory);
  }, [allTwisters, selectedCategory]);

  const currentIndex = useMemo(() => {
    const idx = filteredList.findIndex((item) => item.id === currentId);
    return idx >= 0 ? idx : 0;
  }, [filteredList, currentId]);

  const currentItem = filteredList[currentIndex] ?? allTwisters[0] ?? TONGUE_TWISTERS[0];
  const bestForCurrent = progress.bestScores[currentItem.id];

  // Refs for cleanup and accurate timing
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const startTimeRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingUrlRef = useRef<string | null>(null);
  const currentItemRef = useRef(currentItem);
  const finalizedThisRunRef = useRef(false);

  useEffect(() => {
    currentItemRef.current = currentItem;
  }, [currentItem]);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    saveCustomTwisters(customTwisters);
  }, [customTwisters]);

  useEffect(() => {
    if (!isAddModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAddModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAddModalOpen]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopModelAudio = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore TTS cancel errors
      }
    }
    setIsModelPlaying(false);
  }, []);

  const stopMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const clearRecordingUrl = useCallback(() => {
    if (recordingUrlRef.current) {
      URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;
    }
    setRecordingUrl(null);
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    stopMediaStream();
    setIsRecording(false);
  }, [stopMediaStream]);

  const finalizeSpeechAttempt = useCallback(
    (item: TongueTwisterItem, rawTranscript: string, durationSec: number) => {
      if (finalizedThisRunRef.current) return;
      finalizedThisRunRef.current = true;

      const cleanedTranscript = rawTranscript.trim();
      const safeDuration = Math.max(0.5, durationSec);
      const { wordDiff, accuracy, spokenWords } = scoreTranscript(item.text, cleanedTranscript);
      const wpm = spokenWords > 0 ? Math.round((spokenWords / safeDuration) * 60) : 0;
      const pointsEarned = calculatePoints(accuracy, wpm, item.difficulty, spokenWords);

      const prevLevel = getLevelFromPoints(progress.totalPoints);
      let isNewBest = false;
      let leveledUp = false;
      let newLevel = prevLevel;

      if (pointsEarned > 0) {
        const today = getTodayKey();
        const yesterday = getYesterdayKey();
        let nextStreak = progress.dailyStreak;
        if (progress.lastPracticeDate === today) {
          nextStreak = Math.max(1, progress.dailyStreak);
        } else if (progress.lastPracticeDate === yesterday) {
          nextStreak = progress.dailyStreak + 1;
        } else {
          nextStreak = 1;
        }

        const nextPoints = progress.totalPoints + pointsEarned;
        newLevel = getLevelFromPoints(nextPoints);
        leveledUp = newLevel > prevLevel;

        const existingBest = progress.bestScores[item.id];
        isNewBest =
          !existingBest ||
          pointsEarned > existingBest.points ||
          (pointsEarned === existingBest.points && accuracy > existingBest.accuracy);

        const updatedBest: BestTwisterScore =
          !existingBest || pointsEarned > existingBest.points || accuracy > existingBest.accuracy
            ? {
                accuracy: Math.max(existingBest?.accuracy ?? 0, accuracy),
                wpm: Math.max(existingBest?.wpm ?? 0, wpm),
                points: Math.max(existingBest?.points ?? 0, pointsEarned),
              }
            : existingBest;

        const completedIds = progress.completedIds.includes(item.id)
          ? progress.completedIds
          : [...progress.completedIds, item.id];

        setProgress({
          totalPoints: nextPoints,
          dailyStreak: nextStreak,
          lastPracticeDate: today,
          completedIds,
          bestScores: {
            ...progress.bestScores,
            [item.id]: updatedBest,
          },
        });
      }

      setLastResult({
        twisterId: item.id,
        transcript: cleanedTranscript,
        elapsedSeconds: safeDuration,
        spokenWords,
        wpm,
        accuracy,
        pointsEarned,
        isNewBest,
        leveledUp,
        newLevel,
        wordDiff,
      });
    },
    [progress]
  );

  const stopSpeechRecognition = useCallback(
    (skipScore = false) => {
      clearTimer();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          if (skipScore) rec.abort();
          else rec.stop();
        } catch {
          // Ignore stop errors
        }
      }

      const elapsed =
        startTimeRef.current !== null ? (performance.now() - startTimeRef.current) / 1000 : 0;
      startTimeRef.current = null;
      setIsListening(false);

      if (!skipScore) {
        const combined = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
        if (combined.length > 0 || elapsed >= 0.6) {
          setElapsedSeconds(elapsed);
          finalizeSpeechAttempt(currentItemRef.current, combined, elapsed);
        }
      }
    },
    [clearTimer, finalizeSpeechAttempt]
  );

  const resetForItemChange = useCallback(() => {
    stopSpeechRecognition(true);
    stopModelAudio();
    stopRecording();
    clearRecordingUrl();
    setLiveTranscript('');
    setElapsedSeconds(0);
    setRecognitionError(null);
    setRecordingError(null);
    setLastResult(null);
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    finalizedThisRunRef.current = false;
  }, [clearRecordingUrl, stopModelAudio, stopRecording, stopSpeechRecognition]);

  // Clean up streams, timers, TTS, and object URLs on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      const rec = recognitionRef.current;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          // Ignore
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore
        }
      }
      stopMediaStream();
      if (recordingUrlRef.current) {
        URL.revokeObjectURL(recordingUrlRef.current);
      }
    };
  }, [clearTimer, stopMediaStream]);

  // Ensure selected category keeps a valid current item
  const handleSelectCategory = (category: TongueTwisterCategory) => {
    setSelectedCategory(category);
    const nextList =
      category === 'All'
        ? allTwisters
        : allTwisters.filter((item) => item.category === category);
    if (!nextList.some((item) => item.id === currentId) && nextList[0]) {
      resetForItemChange();
      setCurrentId(nextList[0].id);
    }
  };

  const openAddModal = () => {
    setCustomText('');
    setCustomCategory(selectedCategory === 'All' ? 'S / SH' : selectedCategory);
    setCustomDifficulty('Medium');
    setCustomTargetSound('');
    setCustomTip('');
    setCustomFormError(null);
    setIsAddModalOpen(true);
  };

  const handleSubmitCustomTwister = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedText = customText.trim();
    const wordCount = tokenizeWords(cleanedText).length;
    if (cleanedText.length < 8 || wordCount < 2) {
      setCustomFormError('Enter a tongue twister phrase with at least two words.');
      return;
    }

    const cleanedTip =
      customTip.trim() ||
      `Keep your articulation relaxed and repeat the ${customCategory} contrast clearly before speeding up.`;

    const newItem: TongueTwisterItem = {
      id: `custom-${Date.now()}`,
      text: cleanedText,
      category: customCategory,
      targetSound: customTargetSound.trim() || CATEGORY_DEFAULT_SOUNDS[customCategory],
      difficulty: customDifficulty,
      tip: cleanedTip,
      isCustom: true,
    };

    resetForItemChange();
    setCustomTwisters((prev) => [newItem, ...prev]);
    setSelectedCategory(customCategory);
    setCurrentId(newItem.id);
    setIsAddModalOpen(false);
  };

  const handleDeleteCustomTwister = (id: string) => {
    resetForItemChange();
    const remainingCustom = customTwisters.filter((item) => item.id !== id);
    const nextAll = [...remainingCustom, ...TONGUE_TWISTERS];
    const nextFiltered =
      selectedCategory === 'All'
        ? nextAll
        : nextAll.filter((item) => item.category === selectedCategory);
    setCustomTwisters(remainingCustom);
    if (nextFiltered[0]) {
      setCurrentId(nextFiltered[0].id);
    } else if (nextAll[0]) {
      setSelectedCategory('All');
      setCurrentId(nextAll[0].id);
    }
  };

  const navigateTo = (targetIndex: number) => {
    if (filteredList.length === 0) return;
    const wrapped = (targetIndex + filteredList.length) % filteredList.length;
    resetForItemChange();
    setCurrentId(filteredList[wrapped].id);
  };

  const handleRandom = () => {
    if (filteredList.length <= 1) return;
    let nextIdx = currentIndex;
    while (nextIdx === currentIndex) {
      nextIdx = Math.floor(Math.random() * filteredList.length);
    }
    navigateTo(nextIdx);
  };

  const handleStartSpeaking = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setRecognitionError(
        'Speech recognition is not supported in this browser. Try Chrome or Edge, or use Voice Recording below.'
      );
      return;
    }

    stopModelAudio();
    setRecognitionError(null);
    setLastResult(null);
    setLiveTranscript('');
    setElapsedSeconds(0);
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    finalizedThisRunRef.current = false;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalText = finalTranscriptRef.current;

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const phrase = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalText = `${finalText} ${phrase}`.trim();
        } else {
          interim = `${interim} ${phrase}`.trim();
        }
      }

      finalTranscriptRef.current = finalText;
      interimTranscriptRef.current = interim;
      setLiveTranscript(`${finalText} ${interim}`.trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'no-speech') {
        setRecognitionError('No speech detected yet — speak clearly near your microphone.');
      } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setRecognitionError(
          'Microphone permission was denied. Allow microphone access in your browser settings to track speed and accuracy.'
        );
      } else if (event.error !== 'aborted') {
        setRecognitionError(`Speech recognition error (${event.error}). Please try again.`);
      }
      clearTimer();
      setIsListening(false);
    };

    recognition.onend = () => {
      clearTimer();
      const elapsed =
        startTimeRef.current !== null ? (performance.now() - startTimeRef.current) / 1000 : 0;
      startTimeRef.current = null;
      recognitionRef.current = null;
      setIsListening(false);
      const combined = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
      if (!finalizedThisRunRef.current && combined.length > 0) {
        setElapsedSeconds(elapsed);
        finalizeSpeechAttempt(currentItemRef.current, combined, elapsed);
      }
    };

    try {
      recognitionRef.current = recognition;
      startTimeRef.current = performance.now();
      setIsListening(true);
      timerRef.current = window.setInterval(() => {
        if (startTimeRef.current !== null) {
          setElapsedSeconds((performance.now() - startTimeRef.current) / 1000);
        }
      }, 100);
      recognition.start();
    } catch {
      clearTimer();
      startTimeRef.current = null;
      setIsListening(false);
      setRecognitionError('Could not start speech recognition. Please try again.');
    }
  };

  const handleToggleModelAudio = () => {
    if (!ttsSupported) return;
    if (isModelPlaying) {
      stopModelAudio();
      return;
    }

    stopSpeechRecognition(true);
    window.speechSynthesis.cancel();

    const spoken = normalizeForSpeech(currentItem.text);
    const utterance = new SpeechSynthesisUtterance(spoken);
    const ranked = rankEnglishVoices(window.speechSynthesis.getVoices());
    const chosenVoice = resolveSpeechVoice(ranked, preferredVoiceURI);
    if (chosenVoice) utterance.voice = chosenVoice;
    utterance.lang = chosenVoice?.lang || 'en-US';
    utterance.rate = modelRate;

    utterance.onend = () => setIsModelPlaying(false);
    utterance.onerror = () => setIsModelPlaying(false);

    setIsModelPlaying(true);
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsModelPlaying(false);
    }
  };

  const handleStartRecording = async () => {
    if (!recorderSupported) {
      setRecordingError('Voice recording is not supported in this browser.');
      return;
    }

    stopModelAudio();
    setRecordingError(null);
    clearRecordingUrl();
    recordedChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const finalMime = recorder.mimeType || preferredMime || 'audio/webm';
      setRecordingMime(finalMime);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: finalMime });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          recordingUrlRef.current = url;
          setRecordingUrl(url);
        }
        stopMediaStream();
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      stopMediaStream();
      setIsRecording(false);
      setRecordingError(
        'Could not access your microphone. Please check permissions and try again.'
      );
    }
  };

  const currentLevel = getLevelFromPoints(progress.totalPoints);
  const xpInCurrentLevel = progress.totalPoints % XP_PER_LEVEL;
  const levelProgressPct = Math.round((xpInCurrentLevel / XP_PER_LEVEL) * 100);
  const downloadExtension = recordingMime.includes('mp4') ? 'm4a' : 'webm';

  const difficultyStyle: Record<TongueTwisterDifficulty, React.CSSProperties> = {
    Easy: {
      backgroundColor: 'rgba(45, 106, 98, 0.12)',
      color: 'var(--fr-linking)',
    },
    Medium: {
      backgroundColor: 'var(--fr-accent-soft)',
      color: 'var(--fr-stress)',
    },
    Hard: {
      backgroundColor: 'rgba(180, 62, 54, 0.12)',
      color: '#a33830',
    },
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pt-6 pb-28 sm:px-6 sm:pt-10 md:pb-16">
      {/* Header & Gamification Summary Bar */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
            style={{ color: 'var(--fr-ink)', textWrap: 'balance' }}
          >
            Tongue Twisters
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--fr-muted)' }}>
            {allTwisters.length} curated articulation drills with live speed and accuracy feedback.
          </p>
        </div>

        {/* Streak, Level & Custom Submission Action */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 text-xs font-medium" style={{ color: 'var(--fr-ink)' }}>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Flame className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
              <span className="font-mono-num font-semibold">{progress.dailyStreak}</span>
              <span style={{ color: 'var(--fr-muted)' }}>day streak</span>
            </span>
            <span aria-hidden="true" style={{ color: 'var(--fr-border-strong)' }}>
              ·
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Trophy className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
              <span className="font-mono-num font-semibold">Level {currentLevel}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--fr-surface)',
              borderColor: 'var(--fr-border-strong)',
              color: 'var(--fr-ink)',
            }}
          >
            <Plus className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
            Add Custom Twister
          </button>
        </div>
      </div>

      {/* Progress & Stats Strip */}
      <section
        aria-label="Practice progress"
        className="mb-6 rounded-2xl border p-4 shadow-sm sm:p-5"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border)',
        }}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-semibold" style={{ color: 'var(--fr-ink)' }}>
              Level {currentLevel} Progress
            </span>
            <span className="font-mono-num" style={{ color: 'var(--fr-muted)' }}>
              {xpInCurrentLevel} / {XP_PER_LEVEL} XP
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono-num" style={{ color: 'var(--fr-muted)' }}>
            <span>
              <strong style={{ color: 'var(--fr-ink)' }}>{progress.totalPoints.toLocaleString()}</strong> pts
            </span>
            <span>
              <strong style={{ color: 'var(--fr-ink)' }}>
                {progress.completedIds.length}
              </strong>{' '}
              / {allTwisters.length} completed
            </span>
          </div>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--fr-surface-alt)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${levelProgressPct}%`,
              backgroundColor: 'var(--fr-accent)',
            }}
          />
        </div>
      </section>

      {/* Phonetic Sound Category Filter Controls */}
      <div
        role="group"
        aria-label="Phonetic sound categories"
        className="mb-5 flex flex-wrap items-center gap-1.5"
      >
        {CATEGORIES.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectCategory(category)}
              className="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
              style={{
                backgroundColor: active ? 'var(--fr-accent)' : 'var(--fr-surface)',
                borderColor: active ? 'var(--fr-accent)' : 'var(--fr-border)',
                color: active ? 'var(--fr-accent-ink)' : 'var(--fr-ink-secondary)',
              }}
            >
              <span>{category}</span>
              <span
                className="font-mono-num text-[11px]"
                style={{ opacity: active ? 0.85 : 0.65 }}
              >
                {categoryCounts[category]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Drill Card */}
      <article
        className="rounded-2xl border p-5 shadow-[0_6px_28px_rgba(31,36,33,0.05)] sm:p-8"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border)',
        }}
      >
        {/* Top Metadata Row — clean unboxed typography */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2" style={{ color: 'var(--fr-muted)' }}>
            <span className="font-semibold" style={{ color: 'var(--fr-ink)' }}>
              {currentItem.category}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{currentItem.targetSound}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium" style={{ color: difficultyStyle[currentItem.difficulty].color }}>
              {currentItem.difficulty}
            </span>
            {currentItem.isCustom && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium" style={{ color: 'var(--fr-accent)' }}>
                  Custom
                </span>
              </>
            )}
            {progress.completedIds.includes(currentItem.id) && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className="inline-flex items-center gap-1 font-medium"
                  style={{ color: 'var(--fr-linking)' }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Completed
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {currentItem.isCustom && (
              <button
                type="button"
                onClick={() => handleDeleteCustomTwister(currentItem.id)}
                className="flex cursor-pointer items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
                style={{ color: '#a3322b' }}
                title="Delete custom tongue twister"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
            <span className="font-mono-num" style={{ color: 'var(--fr-muted)' }}>
              {currentIndex + 1} / {filteredList.length}
            </span>
          </div>
        </div>

        {/* Tongue Twister Target Text (with green/red word highlights after scoring) */}
        <div className="my-6">
          {lastResult && lastResult.twisterId === currentItem.id && lastResult.wordDiff.length > 0 ? (
            <p
              className="font-reading-serif text-2xl leading-relaxed font-medium sm:text-3xl"
              style={{ color: 'var(--fr-ink)' }}
            >
              {lastResult.wordDiff.map((token, idx) => (
                <span
                  key={`${token.word}-${idx}`}
                  className="mr-2 mb-1 inline-block rounded-md px-1.5 py-0.5 transition-colors"
                  style={
                    token.matched
                      ? {
                          backgroundColor: 'rgba(34, 139, 87, 0.14)',
                          color: '#1f6f47',
                        }
                      : {
                          backgroundColor: 'rgba(196, 62, 54, 0.13)',
                          color: '#a3322b',
                          textDecoration: 'underline',
                          textDecorationColor: 'rgba(163, 50, 43, 0.45)',
                          textUnderlineOffset: '4px',
                        }
                  }
                >
                  {token.word}
                </span>
              ))}
            </p>
          ) : (
            <p
              className="font-reading-serif text-2xl leading-relaxed font-medium sm:text-3xl"
              style={{ color: 'var(--fr-ink)' }}
            >
              “{currentItem.text}”
            </p>
          )}
        </div>

        {/* Pronunciation Tip */}
        <div
          className="mb-6 rounded-xl border px-4 py-3 text-xs leading-relaxed sm:text-sm"
          style={{
            backgroundColor: 'var(--fr-surface-alt)',
            borderColor: 'var(--fr-border)',
            color: 'var(--fr-ink-secondary)',
          }}
        >
          <span className="font-semibold" style={{ color: 'var(--fr-ink)' }}>
            Tip:{' '}
          </span>
          {currentItem.tip}
        </div>

        {/* Personal Best Row */}
        {bestForCurrent && (
          <div
            className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
            style={{ color: 'var(--fr-muted)' }}
          >
            <span className="flex items-center gap-1 font-medium" style={{ color: 'var(--fr-accent)' }}>
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              Best:
            </span>
            <span className="font-mono-num">{bestForCurrent.accuracy}% accuracy</span>
            <span className="font-mono-num">{bestForCurrent.wpm} WPM</span>
            <span className="font-mono-num">+{bestForCurrent.points} pts</span>
          </div>
        )}

        {/* Primary Action Controls: Speech Tracker + Model TTS */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={isListening ? () => stopSpeechRecognition(false) : handleStartSpeaking}
              disabled={!speechSupported && !isListening}
              className="flex h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 whitespace-nowrap sm:text-sm"
              style={{
                backgroundColor: isListening ? '#a3322b' : 'var(--fr-accent)',
                color: '#faf7f2',
              }}
              aria-pressed={isListening}
            >
              {isListening ? (
                <>
                  <Square className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
                  <span>Stop ({formatSeconds(elapsedSeconds)})</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Start Speaking</span>
                </>
              )}
            </button>

            {(liveTranscript || lastResult) && !isListening && (
              <button
                type="button"
                onClick={() => {
                  setLiveTranscript('');
                  setElapsedSeconds(0);
                  setLastResult(null);
                  setRecognitionError(null);
                }}
                className="flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>

          {/* Model Audio Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!ttsSupported}
              onClick={handleToggleModelAudio}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
              style={{
                backgroundColor: isModelPlaying ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
                borderColor: isModelPlaying ? 'var(--fr-accent)' : 'var(--fr-border-strong)',
                color: isModelPlaying ? 'var(--fr-stress)' : 'var(--fr-ink)',
              }}
            >
              {isModelPlaying ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isModelPlaying ? 'Stop Audio' : 'Listen Model'}</span>
            </button>

            <div
              className="flex items-center rounded-full border p-0.5"
              style={{
                backgroundColor: 'var(--fr-surface-alt)',
                borderColor: 'var(--fr-border)',
              }}
              role="group"
              aria-label="Model playback speed"
            >
              {MODEL_SPEEDS.map((opt) => {
                const active = modelRate === opt.rate;
                return (
                  <button
                    key={opt.rate}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setModelRate(opt.rate)}
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--fr-surface)' : 'transparent',
                      color: active ? 'var(--fr-accent)' : 'var(--fr-muted)',
                    }}
                    title={opt.label}
                  >
                    {opt.rate.toFixed(opt.rate === 1 ? 1 : 2)}x
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fallback notice for unsupported SpeechRecognition */}
        {!speechSupported && (
          <div
            className="mt-4 rounded-xl border px-4 py-3 text-xs"
            style={{
              backgroundColor: 'var(--fr-surface-alt)',
              borderColor: 'var(--fr-border-strong)',
              color: 'var(--fr-ink-secondary)',
            }}
          >
            Live speech speed and accuracy tracking uses the Web Speech API, which is not supported in this browser. Switch to Chrome or Edge for live scoring — model audio playback and voice recording still work right here.
          </div>
        )}

        {recognitionError && (
          <p
            role="alert"
            className="mt-3 text-xs font-medium"
            style={{ color: '#a3322b' }}
          >
            {recognitionError}
          </p>
        )}

        {/* Live Transcript while speaking */}
        {(isListening || liveTranscript) && !lastResult && (
          <div
            className="mt-5 rounded-xl border p-4"
            style={{
              backgroundColor: 'var(--fr-canvas)',
              borderColor: isListening ? 'var(--fr-accent)' : 'var(--fr-border)',
            }}
          >
            <div className="mb-1.5 flex items-center justify-between text-[11px]" style={{ color: 'var(--fr-muted)' }}>
              <span className="font-semibold uppercase tracking-wide">
                {isListening ? 'Live Transcript' : 'Captured Transcript'}
              </span>
              <span className="font-mono-num">{formatSeconds(elapsedSeconds)}</span>
            </div>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--fr-ink)' }}>
              {liveTranscript || 'Listening… start reading the tongue twister aloud.'}
            </p>
          </div>
        )}

        {/* Scoring & Celebratory Feedback Card */}
        {lastResult && lastResult.twisterId === currentItem.id && (
          <div
            className="mt-5 rounded-xl border p-4 sm:p-5"
            style={{
              backgroundColor: lastResult.isNewBest ? 'var(--fr-accent-soft)' : 'var(--fr-canvas)',
              borderColor: lastResult.isNewBest ? 'var(--fr-accent)' : 'var(--fr-border)',
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {(lastResult.isNewBest || lastResult.leveledUp) && (
                  <Sparkles className="h-4 w-4" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
                )}
                <h2 className="text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
                  {lastResult.leveledUp
                    ? `Level Up! Welcome to Level ${lastResult.newLevel}`
                    : lastResult.isNewBest
                      ? 'New Personal Best!'
                      : 'Drill Complete'}
                </h2>
              </div>

              {lastResult.pointsEarned > 0 && (
                <span
                  className="font-mono-num rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--fr-accent)',
                    color: 'var(--fr-accent-ink)',
                  }}
                >
                  +{lastResult.pointsEarned} pts
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div
                className="rounded-lg border px-3 py-2.5 text-center"
                style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
              >
                <p className="text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                  Speed
                </p>
                <p className="font-mono-num mt-0.5 text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
                  {lastResult.wpm}{' '}
                  <span className="text-[11px] font-normal" style={{ color: 'var(--fr-muted)' }}>
                    WPM
                  </span>
                </p>
              </div>
              <div
                className="rounded-lg border px-3 py-2.5 text-center"
                style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
              >
                <p className="text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                  Accuracy
                </p>
                <p
                  className="font-mono-num mt-0.5 text-lg font-semibold"
                  style={{
                    color: lastResult.accuracy >= 80 ? '#1f6f47' : 'var(--fr-accent)',
                  }}
                >
                  {lastResult.accuracy}%
                </p>
              </div>
              <div
                className="rounded-lg border px-3 py-2.5 text-center"
                style={{ backgroundColor: 'var(--fr-surface)', borderColor: 'var(--fr-border)' }}
              >
                <p className="text-[11px]" style={{ color: 'var(--fr-muted)' }}>
                  Time
                </p>
                <p className="font-mono-num mt-0.5 text-lg font-semibold" style={{ color: 'var(--fr-ink)' }}>
                  {formatSeconds(lastResult.elapsedSeconds)}
                </p>
              </div>
            </div>

            {lastResult.transcript && (
              <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--fr-muted)' }}>
                <strong style={{ color: 'var(--fr-ink-secondary)' }}>Heard:</strong> “
                {lastResult.transcript}”
              </p>
            )}
          </div>
        )}

        {/* Navigation Footer: Previous / Random / Next */}
        <div
          className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4"
          style={{ borderColor: 'var(--fr-border)' }}
        >
          <button
            type="button"
            onClick={() => navigateTo(currentIndex - 1)}
            disabled={filteredList.length <= 1}
            className="flex h-9 cursor-pointer items-center gap-1 rounded-full border px-3.5 text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fr-surface)',
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink-secondary)',
            }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>

          <button
            type="button"
            onClick={handleRandom}
            disabled={filteredList.length <= 1}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fr-surface-alt)',
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink)',
            }}
          >
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            Random
          </button>

          <button
            type="button"
            onClick={() => navigateTo(currentIndex + 1)}
            disabled={filteredList.length <= 1}
            className="flex h-9 cursor-pointer items-center gap-1 rounded-full border px-3.5 text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fr-surface)',
              borderColor: 'var(--fr-border)',
              color: 'var(--fr-ink-secondary)',
            }}
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </article>

      {/* Voice Recorder & Self-Review Section */}
      <section
        aria-label="Voice recording and playback"
        className="mt-5 rounded-2xl border p-5 shadow-sm"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border)',
        }}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--fr-ink)' }}>
              Voice Recording &amp; Playback
            </h2>
            <p className="text-xs" style={{ color: 'var(--fr-muted)' }}>
              Record your take, listen back, and compare against the model audio.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: '#a3322b',
                  color: '#faf7f2',
                }}
              >
                <Square className="h-3 w-3" fill="currentColor" aria-hidden="true" />
                Stop Recording
              </button>
            ) : (
              <button
                type="button"
                disabled={!recorderSupported}
                onClick={() => void handleStartRecording()}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface-alt)',
                  borderColor: 'var(--fr-border-strong)',
                  color: 'var(--fr-ink)',
                }}
              >
                {recorderSupported ? (
                  <Mic className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {recordingUrl ? 'Re-record' : 'Record Voice'}
              </button>
            )}
          </div>
        </div>

        {recordingError && (
          <p role="alert" className="mb-3 text-xs font-medium" style={{ color: '#a3322b' }}>
            {recordingError}
          </p>
        )}

        {recordingUrl ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <audio controls src={recordingUrl} className="h-10 w-full flex-1" />
            <a
              href={recordingUrl}
              download={`flowrdr-${currentItem.id}.${downloadExtension}`}
              className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 text-xs font-medium whitespace-nowrap"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink-secondary)',
              }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download
            </a>
          </div>
        ) : (
          <p className="text-xs" style={{ color: 'var(--fr-muted)' }}>
            {isRecording
              ? 'Recording in progress… click Stop Recording when finished.'
              : 'No recording captured for this tongue twister yet. Clips stay locally in your browser.'}
          </p>
        )}
      </section>

      {/* Add Custom Twister Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-custom-twister-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border p-5 shadow-xl sm:p-6"
            style={{
              backgroundColor: 'var(--fr-surface)',
              borderColor: 'var(--fr-border)',
            }}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="add-custom-twister-title"
                  className="font-display text-lg font-semibold"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Add Custom Twister
                </h2>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--fr-muted)' }}>
                  Saved locally and added right into the matching phonetic category.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close modal"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors shrink-0"
                style={{
                  backgroundColor: 'var(--fr-surface-alt)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomTwister} className="space-y-4">
              <div>
                <label
                  htmlFor="custom-twister-text"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Tongue twister phrase
                </label>
                <textarea
                  id="custom-twister-text"
                  rows={3}
                  required
                  value={customText}
                  onChange={(e) => {
                    setCustomText(e.target.value);
                    if (customFormError) setCustomFormError(null);
                  }}
                  placeholder="Example: Freshly fried flying fish flip freely."
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--fr-canvas)',
                    borderColor: 'var(--fr-border-strong)',
                    color: 'var(--fr-ink)',
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="custom-twister-category"
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--fr-ink)' }}
                  >
                    Phonetic category
                  </label>
                  <select
                    id="custom-twister-category"
                    value={customCategory}
                    onChange={(e) =>
                      setCustomCategory(e.target.value as Exclude<TongueTwisterCategory, 'All'>)
                    }
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--fr-canvas)',
                      borderColor: 'var(--fr-border-strong)',
                      color: 'var(--fr-ink)',
                    }}
                  >
                    {PHONETIC_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="custom-twister-difficulty"
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--fr-ink)' }}
                  >
                    Difficulty
                  </label>
                  <select
                    id="custom-twister-difficulty"
                    value={customDifficulty}
                    onChange={(e) =>
                      setCustomDifficulty(e.target.value as TongueTwisterDifficulty)
                    }
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--fr-canvas)',
                      borderColor: 'var(--fr-border-strong)',
                      color: 'var(--fr-ink)',
                    }}
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="custom-twister-sound"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Target phonetic sound (optional)
                </label>
                <input
                  id="custom-twister-sound"
                  type="text"
                  value={customTargetSound}
                  onChange={(e) => setCustomTargetSound(e.target.value)}
                  placeholder={CATEGORY_DEFAULT_SOUNDS[customCategory]}
                  className="w-full rounded-xl border px-3.5 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--fr-canvas)',
                    borderColor: 'var(--fr-border-strong)',
                    color: 'var(--fr-ink)',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="custom-twister-tip"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  Pronunciation tip (optional)
                </label>
                <textarea
                  id="custom-twister-tip"
                  rows={2}
                  value={customTip}
                  onChange={(e) => setCustomTip(e.target.value)}
                  placeholder="Share a quick tongue placement or pacing tip."
                  className="w-full rounded-xl border px-3.5 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--fr-canvas)',
                    borderColor: 'var(--fr-border-strong)',
                    color: 'var(--fr-ink)',
                  }}
                />
              </div>

              {customFormError && (
                <p role="alert" className="text-xs font-medium" style={{ color: '#a3322b' }}>
                  {customFormError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex h-9 cursor-pointer items-center rounded-full border px-4 text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--fr-surface)',
                    borderColor: 'var(--fr-border)',
                    color: 'var(--fr-ink-secondary)',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--fr-accent)',
                    color: 'var(--fr-accent-ink)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Twister
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
