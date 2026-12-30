import {
  AudioWaveform,
  Bookmark,
  BookmarkPlus,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  List,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Quote,
  RotateCcw,
  ScrollText,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  computePageSlicesFromMetrics,
  findPageIndexForGroup,
  groupSliceIntoParagraphs,
  type PageParagraph,
  type PageSlice,
} from '../lib/paginate';
import { countWords } from '../lib/textExtract';
import {
  clampSpeechPitch,
  clampSpeechRate,
  normalizeForSpeech,
  rankEnglishVoices,
  resolveSpeechVoice,
  type RankedVoice,
} from '../lib/tts';
import type {
  ChunkedPassage,
  GrammarRole,
  LibraryBook,
  ReaderBookmark,
  ReaderSettings,
  ThoughtGroup,
  WorldVaultCategory,
} from '../types';
import { ChunkEditorModal } from './ChunkEditorModal';

interface ReaderViewProps {
  book: LibraryBook;
  chapterIndex: number;
  onChapterChange: (nextIndex: number) => void;
  passage: ChunkedPassage;
  isAnalyzing: boolean;
  analyzeError: string | null;
  onAnalyzeWithGemini: (mode: 'native' | 'simple') => void;
  onSaveManualChunks: (groups: ThoughtGroup[]) => void;
  settings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  activeGroupIndex: number;
  onActiveGroupChange: (index: number) => void;
  onSaveWordTrigger: (word: string, contextSentence: string) => void;
  onOpenDisplay?: () => void;
  onSaveToWorldVault?: (payload: {
    category: WorldVaultCategory;
    content: string;
    title?: string;
    groupIndex?: number;
  }) => void;
  bookmarks?: ReaderBookmark[];
  onToggleBookmark?: (snippet: string, groupIndex: number) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  onJumpToBookmark?: (bookmark: ReaderBookmark) => void;
}

const ROLE_UNDERLINE_COLOR: Record<GrammarRole, string> = {
  subject: 'var(--fr-role-subject-u)',
  verb: 'var(--fr-role-verb-u)',
  object: 'var(--fr-role-object-u)',
  modifier: 'var(--fr-role-modifier-u)',
  connector: 'var(--fr-role-connector-u)',
  clause: 'var(--fr-role-clause-u)',
};

const ROLE_BG_COLOR: Record<GrammarRole, string> = {
  subject: 'var(--fr-role-subject-bg)',
  verb: 'var(--fr-role-verb-bg)',
  object: 'var(--fr-role-object-bg)',
  modifier: 'var(--fr-role-modifier-bg)',
  connector: 'var(--fr-role-connector-bg)',
  clause: 'var(--fr-role-clause-bg)',
};

const ROLE_LABEL: Record<GrammarRole, string> = {
  subject: 'Subject',
  verb: 'Action / Verb',
  object: 'Object',
  modifier: 'Detail / Phrase',
  connector: 'Connector',
  clause: 'Clause',
};

const UNBREAKABLE_WORD_RE = /[A-Za-z]['’‘-][A-Za-z]|[A-Za-z]s['’](?=$|[.,!?;:\s])/;

function renderTextWithStress(
  text: string,
  stressWords: string[],
  showStress: boolean,
  isNative: boolean
) {
  const normalizedStress =
    showStress && isNative && stressWords.length > 0
      ? new Set(
          stressWords
            .map((w) => w.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9'-]/g, ''))
            .filter(Boolean)
        )
      : null;

  const hasStress = normalizedStress !== null && normalizedStress.size > 0;
  const hasUnbreakable = UNBREAKABLE_WORD_RE.test(text);

  if (!hasStress && !hasUnbreakable) {
    return text;
  }

  const parts = text.split(/(\s+)/);
  return parts.map((part, idx) => {
    if (/^\s+$/.test(part)) return part;

    const stripped = part
      .toLowerCase()
      .replace(/’/g, "'")
      .replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, '');
    const isStressed = Boolean(normalizedStress && normalizedStress.has(stripped));
    const keepTogether = UNBREAKABLE_WORD_RE.test(part);

    if (!isStressed && !keepTogether) {
      return part;
    }

    return (
      <span
        key={idx}
        className={`${isStressed ? 'font-semibold ' : ''}${keepTogether ? 'whitespace-nowrap' : ''}`.trim()}
        style={isStressed ? { color: 'var(--fr-stress)' } : undefined}
      >
        {part}
      </span>
    );
  });
}

export function ReaderView({
  book,
  chapterIndex,
  onChapterChange,
  passage,
  isAnalyzing,
  analyzeError,
  onAnalyzeWithGemini,
  onSaveManualChunks,
  settings,
  onUpdateSettings,
  activeGroupIndex,
  onActiveGroupChange,
  onSaveWordTrigger,
  onOpenDisplay,
  onSaveToWorldVault,
  bookmarks = [],
  onToggleBookmark,
  onDeleteBookmark,
  onJumpToBookmark,
}: ReaderViewProps) {
  const chapter = book.chapters[chapterIndex] ?? book.chapters[0];
  const groups = passage.groups;
  const safeIndex = Math.min(Math.max(0, activeGroupIndex), Math.max(0, groups.length - 1));
  const activeGroup = groups[safeIndex];

  const [isPacing, setIsPacing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isShadowWaiting, setIsShadowWaiting] = useState(false);
  const [voices, setVoices] = useState<RankedVoice[]>([]);
  const [showEditor, setShowEditor] = useState(false);
  const [selectionBubble, setSelectionBubble] = useState<{
    text: string;
    context: string;
    x: number;
    y: number;
  } | null>(null);
  const [showAudioOptions, setShowAudioOptions] = useState(false);
  const [isFollowingActive, setIsFollowingActive] = useState(true);
  const [showTocPopover, setShowTocPopover] = useState(false);
  const [showBookmarkPopover, setShowBookmarkPopover] = useState(false);

  const smoothScrollEnabled = settings.smoothScroll ?? true;
  const isPaged = (settings.readingLayout ?? 'scroll') === 'paged';
  const wantsSpread = (settings.pageSpread ?? 'spread') === 'spread';
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));
  const [measuredShellWidth, setMeasuredShellWidth] = useState<number>(0);
  const [pages, setPages] = useState<PageSlice[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(0);

  const readerContainerRef = useRef<HTMLDivElement>(null);
  const pageMeasurerRef = useRef<HTMLDivElement | null>(null);
  const activeGroupRef = useRef<HTMLSpanElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const speakingCancelledRef = useRef(false);
  const shadowTimerRef = useRef<number | null>(null);
  const isPacingRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const isPagedRef = useRef(isPaged);
  const showEditorRef = useRef(showEditor);
  const safeIndexRef = useRef(safeIndex);
  const isFollowingActiveRef = useRef(isFollowingActive);
  const lastUserScrollAtRef = useRef(0);
  const programmaticUntilRef = useRef(0);
  const forceNextScrollRef = useRef(false);
  const scrollRafRef = useRef<number | null>(null);
  const scrollTargetYRef = useRef<number | null>(null);
  const scrollPosRef = useRef(0);
  const lastRafTimeRef = useRef(0);
  const scrollLambdaRef = useRef(3.6);

  const USER_SCROLL_GRACE_MS = 3500;

  useEffect(() => {
    isPacingRef.current = isPacing;
  }, [isPacing]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isPagedRef.current = isPaged;
  }, [isPaged]);

  useEffect(() => {
    showEditorRef.current = showEditor;
  }, [showEditor]);

  useEffect(() => {
    safeIndexRef.current = safeIndex;
  }, [safeIndex]);

  useEffect(() => {
    isFollowingActiveRef.current = isFollowingActive;
  }, [isFollowingActive]);

  // Track viewport size for responsive single-page / two-page spread sizing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Track reader card width via ResizeObserver for accurate page breaks
  useEffect(() => {
    const el = readerContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => setMeasuredShellWidth(el.clientWidth);
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPaged, wantsSpread, viewportSize.width]);

  const stopSpeech = useCallback(() => {
    speakingCancelledRef.current = true;
    if (shadowTimerRef.current !== null) {
      window.clearTimeout(shadowTimerRef.current);
      shadowTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsShadowWaiting(false);
  }, []);

  // Load and rank browser voices (prioritizing natural/enhanced/neural English voices)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const populate = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(rankEnglishVoices(list));
    };
    populate();
    window.speechSynthesis.addEventListener('voiceschanged', populate);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', populate);
      stopSpeech();
    };
  }, [stopSpeech]);

  const cancelSmoothScroll = useCallback(() => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    scrollTargetYRef.current = null;
    lastRafTimeRef.current = 0;
  }, []);

  // Stop speech, pacing & smooth scroll when chapter changes
  useEffect(() => {
    setIsPacing(false);
    stopSpeech();
    cancelSmoothScroll();
    setIsFollowingActive(true);
    setCurrentPage(0);
    lastUserScrollAtRef.current = 0;
  }, [book.id, chapterIndex, stopSpeech, cancelSmoothScroll]);

  // Cancel any pending smooth scroll on unmount or layout switch
  useEffect(() => {
    if (isPaged) cancelSmoothScroll();
    return () => cancelSmoothScroll();
  }, [isPaged, cancelSmoothScroll]);

  // Group thought groups into paragraphs
  const paragraphs = useMemo(() => {
    const map = new Map<number, Array<{ group: ThoughtGroup; globalIndex: number }>>();
    groups.forEach((group, globalIndex) => {
      const list = map.get(group.paragraphIndex) ?? [];
      list.push({ group, globalIndex });
      map.set(group.paragraphIndex, list);
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [groups]);

  // Responsive single-page / two-page spread geometry
  const isSpread = isPaged && wantsSpread && viewportSize.width >= 1024;
  const pageMetricsConfig = useMemo(() => {
    const fallbackWidth = isSpread
      ? Math.min(1080, viewportSize.width - 48)
      : Math.min(820, viewportSize.width - 32);
    const innerWidth = measuredShellWidth > 200 ? measuredShellWidth : fallbackWidth;

    const columnWidth = isSpread
      ? Math.max(260, Math.floor((innerWidth - 96 - 48) / 2))
      : viewportSize.width < 640
        ? Math.max(220, innerWidth - 40)
        : Math.min(700, Math.max(260, innerWidth - 88));

    const columnHeight =
      viewportSize.width < 768
        ? Math.max(280, Math.min(540, viewportSize.height - 265))
        : Math.max(360, Math.min(590, viewportSize.height - 285));

    return { columnWidth, columnHeight };
  }, [isSpread, measuredShellWidth, viewportSize.height, viewportSize.width]);

  // Measure real rendered thought-group heights to break pages cleanly without splitting phrases
  useLayoutEffect(() => {
    if (!isPaged) return;
    const container = pageMeasurerRef.current;
    if (!container || groups.length === 0) {
      setPages(groups.length > 0 ? [{ startIndex: 0, endIndex: groups.length - 1 }] : []);
      return;
    }

    const containerTop = container.getBoundingClientRect().top;
    const nodes = container.querySelectorAll<HTMLElement>('[data-measure-idx]');
    const metrics = Array.from(nodes).map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        globalIndex: Number(node.dataset.measureIdx || '0'),
        top: rect.top - containerTop,
        bottom: rect.bottom - containerTop,
      };
    });

    const nextPages = computePageSlicesFromMetrics(metrics, pageMetricsConfig.columnHeight);
    setPages(nextPages);
    setCurrentPage((prev) => {
      // Keep the user anchored on the exact chunk when resizing or switching layouts
      const target = findPageIndexForGroup(nextPages, safeIndexRef.current);
      if (isFollowingActiveRef.current || prev >= nextPages.length) {
        return isSpread ? Math.floor(target / 2) * 2 : target;
      }
      return prev;
    });
  }, [
    isPaged,
    isSpread,
    groups,
    pageMetricsConfig.columnWidth,
    pageMetricsConfig.columnHeight,
    settings.fontFamily,
    settings.fontSize,
    settings.lineSpacing,
    settings.visualStyle,
    settings.underlinePattern,
    settings.showNotes,
    settings.showLinking,
    settings.showStress,
    settings.viewMode,
  ]);

  const totalPages = Math.max(1, pages.length);
  const clampedPage = Math.min(currentPage, totalPages - 1);
  const activeSpreadStart = isSpread ? Math.floor(clampedPage / 2) * 2 : clampedPage;
  const canPrevPage = activeSpreadStart > 0;
  const canNextPage = isSpread ? activeSpreadStart + 2 < totalPages : activeSpreadStart + 1 < totalPages;

  const leftPageSlice: PageSlice = pages[activeSpreadStart] ?? {
    startIndex: 0,
    endIndex: Math.max(0, groups.length - 1),
  };
  const rightPageSlice: PageSlice | null =
    isSpread && activeSpreadStart + 1 < totalPages ? pages[activeSpreadStart + 1] : null;

  const leftParagraphs = useMemo(
    () => groupSliceIntoParagraphs(groups, leftPageSlice),
    [groups, leftPageSlice]
  );
  const rightParagraphs = useMemo(
    () => (rightPageSlice ? groupSliceIntoParagraphs(groups, rightPageSlice) : []),
    [groups, rightPageSlice]
  );

  const flipToPage = useCallback(
    (nextIndex: number, isManual: boolean) => {
      const maxStart = Math.max(0, totalPages - 1);
      const bounded = Math.min(Math.max(0, nextIndex), maxStart);
      const aligned = isSpread ? Math.floor(bounded / 2) * 2 : bounded;
      if (isManual && (isPacingRef.current || isSpeakingRef.current)) {
        setIsFollowingActive(false);
      }
      setCurrentPage(aligned);
    },
    [isSpread, totalPages]
  );

  const goPrevPage = useCallback(() => {
    if (!canPrevPage) return;
    flipToPage(activeSpreadStart - (isSpread ? 2 : 1), true);
  }, [activeSpreadStart, canPrevPage, flipToPage, isSpread]);

  const goNextPage = useCallback(() => {
    if (!canNextPage) return;
    flipToPage(activeSpreadStart + (isSpread ? 2 : 1), true);
  }, [activeSpreadStart, canNextPage, flipToPage, isSpread]);

  // Flow Pacer timer
  useEffect(() => {
    if (!isPacing || isSpeaking || groups.length === 0) return;
    const curr = groups[safeIndex];
    if (!curr) {
      setIsPacing(false);
      return;
    }
    const words = Math.max(1, countWords(curr.text));
    const baseMs = (words / settings.wpm) * 60000;
    const pauseBonus = curr.pause === 'full' ? 460 : curr.pause === 'short' ? 220 : 60;
    const duration = Math.max(380, baseMs + pauseBonus);

    const id = window.setTimeout(() => {
      if (safeIndex < groups.length - 1) {
        onActiveGroupChange(safeIndex + 1);
      } else {
        setIsPacing(false);
      }
    }, duration);

    return () => window.clearTimeout(id);
  }, [isPacing, isSpeaking, safeIndex, groups, settings.wpm, onActiveGroupChange]);

  // Smoothly interpolate scroll position via requestAnimationFrame for steady, non-jumpy gliding
  const smoothScrollToY = useCallback((targetY: number, isJump: boolean) => {
    if (typeof window === 'undefined') return;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const clampedTarget = Math.max(0, Math.min(maxScroll, targetY));

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      cancelSmoothScroll();
      programmaticUntilRef.current = Date.now() + 180;
      window.scrollTo({ top: clampedTarget, behavior: 'auto' });
      return;
    }

    scrollTargetYRef.current = clampedTarget;
    scrollLambdaRef.current = isJump ? 5.8 : 3.6;

    if (scrollRafRef.current !== null) {
      return; // Loop already running — seamlessly glides to the updated target without restarting
    }

    scrollPosRef.current = window.scrollY;
    lastRafTimeRef.current = performance.now();

    const step = (now: number) => {
      const target = scrollTargetYRef.current;
      if (target === null) {
        scrollRafRef.current = null;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastRafTimeRef.current) / 1000));
      lastRafTimeRef.current = now;

      const current = scrollPosRef.current;
      const diff = target - current;

      if (Math.abs(diff) < 0.75) {
        programmaticUntilRef.current = Date.now() + 180;
        window.scrollTo({ top: target, behavior: 'auto' });
        scrollPosRef.current = target;
        scrollTargetYRef.current = null;
        scrollRafRef.current = null;
        return;
      }

      const alpha = 1 - Math.exp(-scrollLambdaRef.current * dt);
      const nextY = current + diff * alpha;
      scrollPosRef.current = nextY;
      programmaticUntilRef.current = Date.now() + 180;
      window.scrollTo({ top: nextY, behavior: 'auto' });
      scrollRafRef.current = window.requestAnimationFrame(step);
    };

    scrollRafRef.current = window.requestAnimationFrame(step);
  }, [cancelSmoothScroll]);

  // Keep active thought group gliding comfortably in the upper-middle reading sweet spot
  const scrollToActiveGroup = useCallback((alwaysCenter: boolean) => {
    const el = activeGroupRef.current;
    if (!el || typeof window === 'undefined') return;

    const rect = el.getBoundingClientRect();
    const isMobile = window.innerWidth < 768;
    const topSafe = isMobile ? 76 : 86;
    const bottomSafe = window.innerHeight - (isMobile ? 168 : 112);
    const bandHeight = Math.max(120, bottomSafe - topSafe);

    // Comfortable anchor sits ~38% down the unobstructed reading area
    const anchorY = topSafe + bandHeight * 0.38;
    const elCenterY = rect.top + rect.height / 2;
    const delta = elCenterY - anchorY;

    // Dead zone avoids micro-jitter when moving across phrases on the same line
    const deadZone = isMobile ? 36 : 44;
    if (!alwaysCenter && Math.abs(delta) < deadZone) {
      return;
    }

    const baseScrollY =
      scrollRafRef.current !== null ? scrollPosRef.current : window.scrollY;
    const targetScrollTop = Math.max(0, window.scrollY + delta);
    if (Math.abs(targetScrollTop - baseScrollY) < 4) return;

    smoothScrollToY(targetScrollTop, alwaysCenter);
  }, [smoothScrollToY]);

  // Detect manual user scrolling (Scroll mode) and Arrow/Page keys (Paged mode)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const markUserScroll = () => {
      if (isPagedRef.current) return;
      cancelSmoothScroll();
      programmaticUntilRef.current = 0;
      lastUserScrollAtRef.current = Date.now();
      if (isPacingRef.current || isSpeakingRef.current) {
        setIsFollowingActive(false);
      }
    };

    const handleScroll = () => {
      if (isPagedRef.current) return;
      if (Date.now() < programmaticUntilRef.current) return;
      cancelSmoothScroll();
      lastUserScrollAtRef.current = Date.now();
      if (isPacingRef.current || isSpeakingRef.current) {
        setIsFollowingActive(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (showEditorRef.current) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        tag === 'button' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (isPagedRef.current) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          goNextPage();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          goPrevPage();
        }
        return;
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown' ||
        e.key === 'Home' ||
        e.key === 'End' ||
        e.key === ' '
      ) {
        markUserScroll();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (isPagedRef.current) return;
      // Detect clicks near the native vertical scrollbar edge
      if (e.clientX >= window.innerWidth - 22) {
        cancelSmoothScroll();
        programmaticUntilRef.current = 0;
      }
    };

    window.addEventListener('wheel', markUserScroll, { passive: true });
    window.addEventListener('touchmove', markUserScroll, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });

    return () => {
      window.removeEventListener('wheel', markUserScroll);
      window.removeEventListener('touchmove', markUserScroll);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [goNextPage, goPrevPage, cancelSmoothScroll]);

  // Auto-follow active chunk: auto-scroll in Scroll mode, auto-turn page in Paged mode
  useEffect(() => {
    if (isPaged) {
      if (pages.length === 0) return;
      if (forceNextScrollRef.current) {
        forceNextScrollRef.current = false;
        const target = findPageIndexForGroup(pages, safeIndex);
        flipToPage(target, false);
        return;
      }
      if ((isPacing || isSpeaking) && isFollowingActive) {
        const target = findPageIndexForGroup(pages, safeIndex);
        const aligned = isSpread ? Math.floor(target / 2) * 2 : target;
        if (aligned !== activeSpreadStart) {
          setCurrentPage(aligned);
        }
      }
      return;
    }

    if (!activeGroupRef.current) return;

    if (forceNextScrollRef.current) {
      forceNextScrollRef.current = false;
      scrollToActiveGroup(true);
      return;
    }

    if (
      smoothScrollEnabled &&
      (isPacing || isSpeaking) &&
      isFollowingActive &&
      Date.now() - lastUserScrollAtRef.current >= USER_SCROLL_GRACE_MS
    ) {
      scrollToActiveGroup(false);
    }
  }, [
    safeIndex,
    isPacing,
    isSpeaking,
    isFollowingActive,
    smoothScrollEnabled,
    isPaged,
    isSpread,
    pages,
    activeSpreadStart,
    flipToPage,
    scrollToActiveGroup,
  ]);

  // Sequential Read-Aloud / Shadowing TTS
  const speakFromIndex = useCallback(
    (startIndex: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const target = groups[startIndex];
      if (!target) {
        setIsSpeaking(false);
        setIsShadowWaiting(false);
        return;
      }

      onActiveGroupChange(startIndex);
      setIsShadowWaiting(false);

      const spokenText = normalizeForSpeech(target.text);
      if (!spokenText) {
        if (startIndex < groups.length - 1) {
          shadowTimerRef.current = window.setTimeout(() => {
            if (!speakingCancelledRef.current) speakFromIndex(startIndex + 1);
          }, 80);
        } else {
          setIsSpeaking(false);
        }
        return;
      }

      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = clampSpeechRate(settings.speechRate);
      utterance.pitch = clampSpeechPitch(settings.speechPitch);
      const chosen = resolveSpeechVoice(voices, settings.preferredVoiceURI);
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang || 'en-US';
      } else {
        utterance.lang = 'en-US';
      }

      const startedAt = performance.now();

      utterance.onend = () => {
        if (speakingCancelledRef.current) return;
        const elapsedMs = Math.max(700, performance.now() - startedAt);
        const isLast = startIndex >= groups.length - 1;

        if (settings.shadowPauseEnabled) {
          setIsShadowWaiting(true);
          const waitMs = Math.min(5500, Math.round(elapsedMs * settings.shadowPauseRatio));
          shadowTimerRef.current = window.setTimeout(() => {
            if (speakingCancelledRef.current) return;
            setIsShadowWaiting(false);
            if (!isLast) {
              speakFromIndex(startIndex + 1);
            } else {
              setIsSpeaking(false);
            }
          }, waitMs);
        } else {
          const naturalGap = target.pause === 'full' ? 420 : target.pause === 'short' ? 180 : 60;
          shadowTimerRef.current = window.setTimeout(() => {
            if (speakingCancelledRef.current) return;
            if (!isLast) {
              speakFromIndex(startIndex + 1);
            } else {
              setIsSpeaking(false);
            }
          }, naturalGap);
        }
      };

      utterance.onerror = () => {
        if (!speakingCancelledRef.current) {
          setIsSpeaking(false);
          setIsShadowWaiting(false);
        }
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
        setIsShadowWaiting(false);
      }
    },
    [
      groups,
      onActiveGroupChange,
      settings.preferredVoiceURI,
      settings.shadowPauseEnabled,
      settings.shadowPauseRatio,
      settings.speechPitch,
      settings.speechRate,
      voices,
    ]
  );

  function toggleListen() {
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    setIsPacing(false);
    setIsFollowingActive(true);
    lastUserScrollAtRef.current = 0;
    forceNextScrollRef.current = true;
    speakingCancelledRef.current = false;
    setIsSpeaking(true);
    window.speechSynthesis?.cancel();
    speakFromIndex(safeIndex);
  }

  function togglePacer() {
    if (isSpeaking) stopSpeech();
    setIsPacing((prev) => {
      const next = !prev;
      if (next) {
        setIsFollowingActive(true);
        lastUserScrollAtRef.current = 0;
        forceNextScrollRef.current = true;
      } else {
        cancelSmoothScroll();
      }
      return next;
    });
  }

  function handleLayoutSwitch(nextLayout: 'scroll' | 'paged') {
    if (nextLayout === (settings.readingLayout ?? 'scroll')) return;
    setIsFollowingActive(true);
    lastUserScrollAtRef.current = 0;
    forceNextScrollRef.current = true;
    onUpdateSettings({ readingLayout: nextLayout });
  }

  function handlePagedTouchStart(e: React.TouchEvent) {
    if (!isPaged || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  }

  function handlePagedTouchEnd(e: React.TouchEvent) {
    if (!isPaged || !touchStartRef.current) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      setTimeout(handleTextSelection, 60);
      return;
    }
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const elapsed = Date.now() - start.time;
    if (elapsed < 600 && Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goNextPage();
      else goPrevPage();
    } else {
      setTimeout(handleTextSelection, 60);
    }
  }

  function speakSinglePhrase(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    stopSpeech();
    const spokenText = normalizeForSpeech(text);
    if (!spokenText) return;
    const u = new SpeechSynthesisUtterance(spokenText);
    u.rate = clampSpeechRate(settings.speechRate);
    u.pitch = clampSpeechPitch(settings.speechPitch);
    const chosen = resolveSpeechVoice(voices, settings.preferredVoiceURI);
    if (chosen) {
      u.voice = chosen;
      u.lang = chosen.lang || 'en-US';
    } else {
      u.lang = 'en-US';
    }
    try {
      window.speechSynthesis.speak(u);
    } catch {
      // Safe fallback if speech synthesis is unavailable
    }
  }

  // Handle text selection for "Save to Word Gallery"
  function handleTextSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setSelectionBubble(null);
      return;
    }
    const raw = sel.toString().replace(/\s+/g, ' ').trim();
    if (!raw || raw.length > 80) {
      setSelectionBubble(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;

    // Extract context sentence from active group or chapter text
    const containerText = range.commonAncestorContainer.textContent || activeGroup?.text || '';
    const context = containerText.length > 20 ? containerText.trim() : activeGroup?.text || '';

    setSelectionBubble({
      text: raw.replace(/^["'“”‘’()[\],.:;!?]+|["'“”‘’()[\],.:;!?]+$/g, ''),
      context: context.slice(0, 280),
      x: Math.min(window.innerWidth - 110, Math.max(110, rect.left + rect.width / 2)),
      y: Math.max(58, rect.top - 48),
    });
  }

  const fontClass =
    settings.fontFamily === 'sans'
      ? 'font-reading-sans'
      : settings.fontFamily === 'dyslexia'
        ? 'font-reading-dyslexia'
        : 'font-reading-serif';

  const isNative = settings.viewMode === 'native';
  const progressPct = groups.length > 0 ? Math.round(((safeIndex + 1) / groups.length) * 100) : 0;
  const chapterWordCount = countWords(chapter?.content || '');
  const remainingWords = useMemo(() => {
    let total = 0;
    for (let i = safeIndex + 1; i < groups.length; i += 1) {
      total += countWords(groups[i].text);
    }
    return total;
  }, [groups, safeIndex]);
  const minutesRemaining =
    remainingWords <= 0
      ? 0
      : Math.max(1, Math.ceil(remainingWords / Math.max(80, settings.wpm)));
  const bookBookmarks = useMemo(
    () => bookmarks.filter((b) => b.bookId === book.id),
    [bookmarks, book.id]
  );
  const isCurrentBookmarked = useMemo(
    () =>
      bookBookmarks.some(
        (b) => b.chapterIndex === chapterIndex && b.groupIndex === safeIndex
      ),
    [bookBookmarks, chapterIndex, safeIndex]
  );

  function cycleTheme() {
    const nextTheme =
      settings.theme === 'dark' ? 'sepia' : settings.theme === 'sepia' ? 'light' : 'dark';
    onUpdateSettings({ theme: nextTheme });
  }

  function stepWpm(delta: number) {
    const next = Math.min(420, Math.max(80, settings.wpm + delta));
    onUpdateSettings({ wpm: next });
  }

  function getGroupStyle(group: ThoughtGroup, isActive: boolean) {
    const base: React.CSSProperties = {};

    if (settings.visualStyle === 'highlight') {
      base.backgroundColor = isActive ? 'var(--fr-active-group)' : ROLE_BG_COLOR[group.role];
      base.padding = '2px 5px';
      base.boxDecorationBreak = 'clone';
    } else if (settings.visualStyle === 'underline') {
      if (settings.underlinePattern === 'role') {
        base.textDecorationColor = isActive ? 'var(--fr-underline-active)' : ROLE_UNDERLINE_COLOR[group.role];
      } else {
        base.textDecorationColor = isActive ? 'var(--fr-underline-active)' : 'var(--fr-underline-base)';
      }
      if (isActive) {
        base.backgroundColor = 'var(--fr-active-group)';
        base.padding = '1px 3px';
      }
    } else if (settings.visualStyle === 'symbols' && isActive) {
      base.backgroundColor = 'var(--fr-active-group)';
      base.padding = '1px 3px';
    }

    return base;
  }

  function getGroupClassName(isActive: boolean, isDimmed: boolean) {
    const classes = ['tg-unit', 'cursor-pointer'];
    if (settings.visualStyle === 'underline') {
      if (settings.underlinePattern === 'dashed') classes.push('tg-underline-dashed');
      else if (settings.underlinePattern === 'wavy') classes.push('tg-underline-wavy');
      else classes.push('tg-underline-solid');
    }
    if (isDimmed && !isActive) classes.push('tg-dimmed');
    return classes.join(' ');
  }

  const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;

  function renderParagraphBlocks(blockList: PageParagraph[]) {
    return blockList.map(({ pIdx, items }) => (
      <p key={pIdx} className="m-0">
        {items.map(({ group, globalIndex }) => {
          const isActive = globalIndex === safeIndex;
          const isDimmed =
            settings.focusDimming &&
            !isActive &&
            globalIndex !== safeIndex - 1 &&
            globalIndex !== safeIndex + 1;
          const showLinkingLine =
            isNative &&
            settings.showLinking &&
            group.linking.length > 0 &&
            settings.visualStyle !== 'symbols';
          const showInlineNote = isNative && settings.showNotes && Boolean(group.note);

          return (
            <span key={group.id} className="inline">
              <span
                ref={isActive ? activeGroupRef : null}
                role="button"
                tabIndex={0}
                onClick={() => onActiveGroupChange(globalIndex)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onActiveGroupChange(globalIndex);
                  }
                }}
                className={getGroupClassName(isActive, isDimmed)}
                style={getGroupStyle(group, isActive)}
                title={
                  isNative && group.linking.length > 0
                    ? `Linking: ${group.linking.map((l) => l.hint).join(', ')}`
                    : group.note || undefined
                }
              >
                {renderTextWithStress(
                  group.text,
                  group.stressWords,
                  settings.showStress,
                  isNative
                )}
                {showLinkingLine && (
                  <sup
                    className="ml-0.5 text-[0.5em] font-medium select-none"
                    style={{ color: 'var(--fr-linking)' }}
                    aria-label="Contains linking hint"
                  >
                    ◡
                  </sup>
                )}
              </span>

              {showInlineNote && (
                <span
                  className="ml-1 text-[0.58em] italic select-none"
                  style={{ color: 'var(--fr-muted)' }}
                >
                  [{group.note}]
                </span>
              )}

              {/* Pause markers: / for short breath, // for full stop */}
              {group.pause === 'short' && (
                <span
                  className="mx-1.5 font-mono-num text-[0.78em] font-normal select-none"
                  style={{ color: 'var(--fr-pause)' }}
                  aria-label="short pause"
                >
                  /
                </span>
              )}
              {group.pause === 'full' && (
                <span
                  className="mx-2 font-mono-num text-[0.78em] font-normal select-none"
                  style={{ color: 'var(--fr-pause)' }}
                  aria-label="full pause"
                >
                  //
                </span>
              )}
              {group.pause === 'none' && ' '}
            </span>
          );
        })}
      </p>
    ));
  }

  return (
    <div
      className={`relative mx-auto px-4 pt-6 pb-48 sm:px-6 sm:pt-10 md:pb-32 ${
        isSpread ? 'max-w-6xl' : 'max-w-4xl'
      }`}
    >
      {/* Gentle top & bottom reading viewport fade masks (Scroll mode only) */}
      {!isPaged && (
        <>
          <div
            aria-hidden="true"
            className="fr-fade-top pointer-events-none fixed top-14 right-0 left-0 z-10 h-10 md:top-[60px] md:h-12"
          />
          <div
            aria-hidden="true"
            className="fr-fade-bottom pointer-events-none fixed right-0 bottom-[calc(112px+max(0.375rem,env(safe-area-inset-bottom)))] left-0 z-10 h-14 md:bottom-[72px] md:h-20"
          />
        </>
      )}

      {/* Minimal Floating Left Rail (TOC, Aa Typography, Theme/Brightness, Bookmarks) */}
      <aside
        aria-label="Reader quick rail"
        className="fixed top-1/2 left-4 z-20 hidden -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border p-1.5 shadow-md backdrop-blur-md lg:flex xl:left-6"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--fr-dock) 94%, transparent)',
          borderColor: 'var(--fr-border)',
        }}
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowTocPopover((v) => !v);
              setShowBookmarkPopover(false);
            }}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition-colors"
            style={{
              backgroundColor: showTocPopover ? 'var(--fr-accent-soft)' : 'transparent',
              color: showTocPopover ? 'var(--fr-accent)' : 'var(--fr-muted)',
            }}
            aria-label="Table of contents"
            title="Table of contents"
            aria-expanded={showTocPopover}
          >
            <List className="h-4 w-4" aria-hidden="true" />
          </button>

          {showTocPopover && (
            <div
              className="absolute top-0 left-12 w-64 rounded-xl border p-2.5 shadow-2xl"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border-strong)',
              }}
            >
              <div className="mb-2 flex items-center justify-between px-1.5">
                <span className="text-xs font-semibold" style={{ color: 'var(--fr-ink)' }}>
                  Chapters
                </span>
                <button
                  type="button"
                  onClick={() => setShowTocPopover(false)}
                  className="cursor-pointer rounded p-0.5"
                  style={{ color: 'var(--fr-muted)' }}
                  aria-label="Close chapters"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <ul className="max-h-72 space-y-0.5 overflow-y-auto">
                {book.chapters.map((ch, idx) => {
                  const active = idx === chapterIndex;
                  return (
                    <li key={ch.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onChapterChange(idx);
                          setShowTocPopover(false);
                        }}
                        className="w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--fr-accent-soft)' : 'transparent',
                          color: active ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                        }}
                      >
                        <span className="font-mono-num mr-1.5 opacity-65">{idx + 1}.</span>
                        {ch.title}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setShowTocPopover(false);
            setShowBookmarkPopover(false);
            onOpenDisplay?.();
          }}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-xs font-semibold transition-colors"
          style={{ color: 'var(--fr-muted)' }}
          aria-label="Typography settings"
          title="Typography & spacing"
        >
          Aa
        </button>

        <button
          type="button"
          onClick={cycleTheme}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition-colors"
          style={{ color: 'var(--fr-muted)' }}
          aria-label={`Switch theme (current: ${settings.theme})`}
          title={`Theme: ${settings.theme} (click to cycle)`}
        >
          {settings.theme === 'dark' ? (
            <Moon className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Sun className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowBookmarkPopover((v) => !v);
              setShowTocPopover(false);
            }}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition-colors"
            style={{
              backgroundColor:
                showBookmarkPopover || isCurrentBookmarked
                  ? 'var(--fr-accent-soft)'
                  : 'transparent',
              color:
                showBookmarkPopover || isCurrentBookmarked
                  ? 'var(--fr-accent)'
                  : 'var(--fr-muted)',
            }}
            aria-label="Bookmarks"
            title="Bookmarks"
            aria-expanded={showBookmarkPopover}
          >
            <Bookmark
              className="h-4 w-4"
              fill={isCurrentBookmarked ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>

          {showBookmarkPopover && (
            <div
              className="absolute top-0 left-12 w-72 rounded-xl border p-3 shadow-2xl"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border-strong)',
              }}
            >
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--fr-ink)' }}>
                  Bookmarks
                </span>
                <button
                  type="button"
                  onClick={() => setShowBookmarkPopover(false)}
                  className="cursor-pointer rounded p-0.5"
                  style={{ color: 'var(--fr-muted)' }}
                  aria-label="Close bookmarks"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {onToggleBookmark && activeGroup && (
                <button
                  type="button"
                  onClick={() => onToggleBookmark(activeGroup.text, safeIndex)}
                  className="mb-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: isCurrentBookmarked
                      ? 'var(--fr-surface-alt)'
                      : 'var(--fr-accent)',
                    color: isCurrentBookmarked ? 'var(--fr-ink)' : 'var(--fr-accent-ink)',
                  }}
                >
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  {isCurrentBookmarked ? 'Remove Current Bookmark' : 'Bookmark This Phrase'}
                </button>
              )}

              {bookBookmarks.length === 0 ? (
                <p className="py-2 text-center text-xs" style={{ color: 'var(--fr-muted)' }}>
                  No bookmarks in this book yet.
                </p>
              ) : (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto">
                  {bookBookmarks.map((bm) => (
                    <li
                      key={bm.id}
                      className="flex items-start gap-1 rounded-lg border p-2"
                      style={{
                        backgroundColor: 'var(--fr-canvas)',
                        borderColor: 'var(--fr-border)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToBookmark?.(bm);
                          setShowBookmarkPopover(false);
                        }}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <p className="text-[11px] font-medium" style={{ color: 'var(--fr-accent)' }}>
                          Ch. {bm.chapterIndex + 1} · Group {bm.groupIndex + 1}
                        </p>
                        <p
                          className="mt-0.5 line-clamp-2 font-reading-serif text-xs"
                          style={{ color: 'var(--fr-ink-secondary)' }}
                        >
                          “{bm.snippet}”
                        </p>
                      </button>
                      {onDeleteBookmark && (
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          className="cursor-pointer rounded p-1 opacity-70 hover:opacity-100"
                          style={{ color: 'var(--fr-muted)' }}
                          aria-label="Delete bookmark"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </aside>
      {/* Compact Chapter & Title Header */}
      <div className="mb-6">
        <div
          className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
          style={{ color: 'var(--fr-muted)' }}
        >
          <span>{book.author}</span>
          <span aria-hidden="true">·</span>
          <span>
            {book.chapters.length > 1
              ? `Chapter ${chapterIndex + 1} of ${book.chapters.length}`
              : book.category}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{chapterWordCount.toLocaleString()} words</span>
          <span aria-hidden="true">·</span>
          <span>
            {passage.source === 'gemini'
              ? 'Gemini Prosody'
              : passage.source === 'manual'
                ? 'Custom Edited'
                : passage.source === 'preloaded'
                  ? 'Guided Prosody'
                  : 'Basic Offline Grouping'}
          </span>
        </div>

        <h1
          className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
          style={{ color: 'var(--fr-ink)', textWrap: 'balance' }}
        >
          {book.title}
        </h1>

        {book.chapters.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={chapterIndex <= 0}
              onClick={() => onChapterChange(chapterIndex - 1)}
              className="flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg border disabled:opacity-35"
              style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-ink-secondary)' }}
              aria-label="Previous chapter"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              value={chapterIndex}
              onChange={(e) => onChapterChange(Number(e.target.value))}
              aria-label="Select chapter or page"
              className="min-h-[36px] max-w-[260px] rounded-lg border px-3 text-xs font-medium sm:max-w-sm"
              style={{
                backgroundColor: 'var(--fr-surface)',
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink)',
              }}
            >
              {book.chapters.map((ch, idx) => (
                <option key={ch.id} value={idx}>
                  {idx + 1}. {ch.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={chapterIndex >= book.chapters.length - 1}
              onClick={() => onChapterChange(chapterIndex + 1)}
              className="flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg border disabled:opacity-35"
              style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-ink-secondary)' }}
              aria-label="Next chapter"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Inline Workspace Toolbar */}
      <div
        className="mb-6 flex flex-wrap items-center justify-between gap-2.5 border-y py-3"
        style={{ borderColor: 'var(--fr-border)' }}
      >
        {/* Left Group: Native Flow, Simple & Focus */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1 rounded-lg p-1"
            style={{ backgroundColor: 'var(--fr-surface-alt)' }}
            role="group"
            aria-label="Chunking mode"
          >
            <button
              type="button"
              aria-pressed={isNative}
              onClick={() => onUpdateSettings({ viewMode: 'native' })}
              className="min-h-[34px] cursor-pointer rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                backgroundColor: isNative ? 'var(--fr-surface)' : 'transparent',
                color: isNative ? 'var(--fr-accent)' : 'var(--fr-muted)',
                boxShadow: isNative ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              Native Flow
            </button>
            <button
              type="button"
              aria-pressed={!isNative}
              onClick={() => onUpdateSettings({ viewMode: 'simple' })}
              className="min-h-[34px] cursor-pointer rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                backgroundColor: !isNative ? 'var(--fr-surface)' : 'transparent',
                color: !isNative ? 'var(--fr-accent)' : 'var(--fr-muted)',
                boxShadow: !isNative ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              Simple
            </button>
          </div>

          <button
            type="button"
            onClick={() => onUpdateSettings({ focusDimming: !settings.focusDimming })}
            className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap"
            style={{
              backgroundColor: settings.focusDimming ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
              borderColor: settings.focusDimming ? 'var(--fr-accent)' : 'var(--fr-border)',
              color: settings.focusDimming ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
            }}
            aria-pressed={settings.focusDimming}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Focus
          </button>
        </div>

        {/* Right Group: Scroll / Paged & Analyze Prosody */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1 rounded-lg p-1"
            style={{ backgroundColor: 'var(--fr-surface-alt)' }}
            role="group"
            aria-label="Reading layout"
          >
            <button
              type="button"
              aria-pressed={!isPaged}
              onClick={() => handleLayoutSwitch('scroll')}
              className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                backgroundColor: !isPaged ? 'var(--fr-surface)' : 'transparent',
                color: !isPaged ? 'var(--fr-accent)' : 'var(--fr-muted)',
                boxShadow: !isPaged ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
              Scroll
            </button>
            <button
              type="button"
              aria-pressed={isPaged}
              onClick={() => handleLayoutSwitch('paged')}
              className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                backgroundColor: isPaged ? 'var(--fr-surface)' : 'transparent',
                color: isPaged ? 'var(--fr-accent)' : 'var(--fr-muted)',
                boxShadow: isPaged ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Paged
            </button>
          </div>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => onAnalyzeWithGemini(settings.viewMode)}
            className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fr-accent)',
              color: 'var(--fr-accent-ink)',
            }}
          >
            <AudioWaveform className="h-3.5 w-3.5" aria-hidden="true" />
            {isAnalyzing ? 'Analyzing…' : 'Analyze Prosody'}
          </button>
        </div>
      </div>

      {/* Inline error notice if Gemini fails */}
      {analyzeError && (
        <div
          role="alert"
          className="mb-5 rounded-lg border px-4 py-3 text-sm"
          style={{
            borderColor: 'var(--fr-border-strong)',
            backgroundColor: 'var(--fr-surface-alt)',
            color: 'var(--fr-ink)',
          }}
        >
          {analyzeError}
        </div>
      )}

      {/* Calm summary tip */}
      {passage.summary && (
        <p
          className="mb-6 text-sm italic"
          style={{ color: 'var(--fr-muted)' }}
        >
          {passage.summary}
        </p>
      )}

      {/* Hidden layout measurer for exact chunk-safe pagination in Paged mode */}
      {isPaged && (
        <div
          ref={pageMeasurerRef}
          aria-hidden="true"
          className={`pointer-events-none fixed top-0 left-[-9999px] space-y-5 ${fontClass}`}
          style={{
            width: `${pageMetricsConfig.columnWidth}px`,
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineSpacing,
            visibility: 'hidden',
          }}
        >
          {paragraphs.map(([pIdx, items]) => (
            <p key={pIdx} className="m-0">
              {items.map(({ group, globalIndex }) => {
                const showLinkingLine =
                  isNative &&
                  settings.showLinking &&
                  group.linking.length > 0 &&
                  settings.visualStyle !== 'symbols';
                const showInlineNote = isNative && settings.showNotes && Boolean(group.note);
                return (
                  <span key={group.id} data-measure-idx={globalIndex} className="inline">
                    <span
                      className={getGroupClassName(false, false)}
                      style={
                        settings.visualStyle === 'highlight'
                          ? { padding: '2px 5px', boxDecorationBreak: 'clone' }
                          : { padding: '1px 3px' }
                      }
                    >
                      {renderTextWithStress(
                        group.text,
                        group.stressWords,
                        settings.showStress,
                        isNative
                      )}
                      {showLinkingLine && (
                        <sup className="ml-0.5 text-[0.5em] font-medium">◡</sup>
                      )}
                    </span>
                    {showInlineNote && (
                      <span className="ml-1 text-[0.58em] italic">[{group.note}]</span>
                    )}
                    {group.pause === 'short' && (
                      <span className="mx-1.5 font-mono-num text-[0.78em]">/</span>
                    )}
                    {group.pause === 'full' && (
                      <span className="mx-2 font-mono-num text-[0.78em]">//</span>
                    )}
                    {group.pause === 'none' && ' '}
                  </span>
                );
              })}
            </p>
          ))}
        </div>
      )}

      {/* Book Reading Canvas: Scroll Mode or Paginated / Two-Page Spread Mode */}
      {isPaged ? (
        <article
          ref={readerContainerRef}
          onMouseUp={handleTextSelection}
          onTouchStart={handlePagedTouchStart}
          onTouchEnd={handlePagedTouchEnd}
          className={`relative overflow-hidden rounded-xl border ${fontClass}`}
          style={{
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border)',
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineSpacing,
            color: 'var(--fr-ink)',
          }}
        >
          {/* Left / Right subtle gutter tap zones for one-tap page turning */}
          <button
            type="button"
            disabled={!canPrevPage}
            onClick={goPrevPage}
            aria-label="Previous page"
            className="absolute top-0 bottom-14 left-0 z-10 w-7 cursor-pointer bg-transparent disabled:pointer-events-none sm:w-10"
          />
          <button
            type="button"
            disabled={!canNextPage}
            onClick={goNextPage}
            aria-label="Next page"
            className="absolute top-0 right-0 bottom-14 z-10 w-7 cursor-pointer bg-transparent disabled:pointer-events-none sm:w-10"
          />

          <div
            key={`${chapterIndex}-${activeSpreadStart}-${isSpread ? 'spread' : 'single'}`}
            className={`grid px-6 py-7 sm:px-11 sm:py-9 ${
              isSpread ? 'grid-cols-2 gap-12' : 'grid-cols-1'
            }`}
            style={{ minHeight: `${pageMetricsConfig.columnHeight + 56}px` }}
          >
            {/* Single / Left Page */}
            <div className="mx-auto w-full max-w-[66ch] space-y-5">
              {renderParagraphBlocks(
                leftParagraphs.map((p) => ({ pIdx: p.pIdx, items: p.items }))
              )}
            </div>

            {/* Right Page (wide screens two-page spread) */}
            {isSpread && (
              <div
                className="relative mx-auto w-full max-w-[66ch] space-y-5 border-l pl-10"
                style={{ borderColor: 'var(--fr-border)' }}
              >
                {rightParagraphs.length > 0 ? (
                  renderParagraphBlocks(
                    rightParagraphs.map((p) => ({ pIdx: p.pIdx, items: p.items }))
                  )
                ) : (
                  <div
                    className="flex h-full items-center justify-center font-reading-sans text-xs italic"
                    style={{ color: 'var(--fr-muted)' }}
                  >
                    End of {book.chapters.length > 1 ? `Chapter ${chapterIndex + 1}` : 'passage'}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Clean Page Flip Footer Bar */}
          <div
            className="flex items-center justify-between gap-3 border-t px-4 py-3 font-reading-sans text-xs sm:px-8"
            style={{
              borderColor: 'var(--fr-border)',
              backgroundColor: 'var(--fr-canvas)',
              color: 'var(--fr-muted)',
            }}
          >
            {canPrevPage ? (
              <button
                type="button"
                onClick={goPrevPage}
                className="flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
            ) : chapterIndex > 0 ? (
              <button
                type="button"
                onClick={() => onChapterChange(chapterIndex - 1)}
                className="flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev Ch.
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex min-h-[38px] items-center gap-1 rounded-lg border px-3 text-xs font-medium opacity-35 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
            )}

            <div className="flex flex-1 flex-col items-center gap-1.5 px-2">
              <span className="font-mono-num text-xs font-medium" style={{ color: 'var(--fr-ink-secondary)' }}>
                {isSpread && rightPageSlice
                  ? `Pages ${activeSpreadStart + 1}–${activeSpreadStart + 2} of ${totalPages}`
                  : `Page ${activeSpreadStart + 1} of ${totalPages}`}
              </span>
              <div
                className="h-1 w-full max-w-[180px] overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--fr-surface-alt)' }}
                aria-hidden="true"
              >
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${Math.round(
                      (((isSpread && rightPageSlice ? activeSpreadStart + 2 : activeSpreadStart + 1) /
                        totalPages) *
                        100)
                    )}%`,
                    backgroundColor: 'var(--fr-accent)',
                  }}
                />
              </div>
            </div>

            {canNextPage ? (
              <button
                type="button"
                onClick={goNextPage}
                className="flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : chapterIndex < book.chapters.length - 1 ? (
              <button
                type="button"
                onClick={() => onChapterChange(chapterIndex + 1)}
                className="flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--fr-accent)',
                  color: 'var(--fr-accent-ink)',
                }}
              >
                Next Ch.
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex min-h-[38px] items-center gap-1 rounded-lg border px-3 text-xs font-medium opacity-35 whitespace-nowrap"
                style={{
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                End
              </button>
            )}
          </div>
        </article>
      ) : (
        <article
          ref={readerContainerRef}
          onMouseUp={handleTextSelection}
          onTouchEnd={() => setTimeout(handleTextSelection, 60)}
          className={`rounded-2xl border px-5 py-7 shadow-[0_6px_28px_rgba(31,36,33,0.05)] sm:px-10 sm:py-12 ${fontClass}`}
          style={{
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border)',
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineSpacing,
            color: 'var(--fr-ink)',
          }}
        >
          <div className="mx-auto max-w-[66ch] space-y-6">
            {renderParagraphBlocks(paragraphs.map(([pIdx, items]) => ({ pIdx, items })))}
          </div>

          {/* Quiet inline key for symbols */}
          <div
            className="mx-auto mt-10 flex max-w-[66ch] flex-wrap items-center gap-x-4 gap-y-1 border-t pt-4 font-reading-sans text-xs"
            style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-muted)' }}
          >
            <span>/ short breath</span>
            <span>// full stop</span>
            {isNative && settings.showLinking && (
              <span style={{ color: 'var(--fr-linking)' }}>◡ linked speech</span>
            )}
            <span className="ml-auto">Select any word to save to your Vault</span>
          </div>
        </article>
      )}

      {/* Active Thought-Group Prosody Guide */}
      {activeGroup && (
        <div
          className="mt-4 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border)',
          }}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 text-xs" style={{ color: 'var(--fr-muted)' }}>
              <span className="font-mono-num">
                Group {safeIndex + 1} / {groups.length}
              </span>
              <span aria-hidden="true">·</span>
              <span>{ROLE_LABEL[activeGroup.role]}</span>
              {activeGroup.pause !== 'none' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activeGroup.pause === 'full' ? 'Full pause (//)' : 'Short breath (/)'}</span>
                </>
              )}
              {isShadowWaiting && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold" style={{ color: 'var(--fr-accent)' }}>
                    Your turn — repeat out loud
                  </span>
                </>
              )}
            </div>

            <p className="font-reading-serif text-base font-medium" style={{ color: 'var(--fr-ink)' }}>
              “{activeGroup.text}”
            </p>

            {isNative && activeGroup.linking.length > 0 && settings.showLinking && (
              <p className="text-xs" style={{ color: 'var(--fr-linking)' }}>
                Flow: {activeGroup.linking.map((l) => l.hint).join(' · ')}
              </p>
            )}
            {isNative && activeGroup.note && (
              <p className="text-xs" style={{ color: 'var(--fr-muted)' }}>
                Tip: {activeGroup.note}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasSpeech && (
              <button
                type="button"
                onClick={() => speakSinglePhrase(activeGroup.text)}
                className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hear phrase
              </button>
            )}
            {onSaveToWorldVault && (
              <button
                type="button"
                onClick={() =>
                  onSaveToWorldVault({
                    category: 'quote',
                    content: activeGroup.text,
                    groupIndex: safeIndex,
                  })
                }
                className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  borderColor: 'var(--fr-border)',
                  color: 'var(--fr-ink-secondary)',
                }}
                title="Save phrase to World Vault"
              >
                <Quote className="h-3.5 w-3.5" aria-hidden="true" />
                Save quote
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const candidate = activeGroup.stressWords[0] || activeGroup.text.split(/\s+/)[0] || activeGroup.text;
                onSaveWordTrigger(candidate, activeGroup.text);
              }}
              className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
              style={{
                borderColor: 'var(--fr-border)',
                color: 'var(--fr-ink-secondary)',
              }}
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Save word
            </button>
          </div>
        </div>
      )}

      {/* Centered Floating Bottom Flow Pacer Dock (NO side step/skip arrows) */}
      <div className="pointer-events-none fixed right-0 bottom-[calc(54px+max(0.375rem,env(safe-area-inset-bottom)))] left-0 z-30 md:bottom-4 md:px-6">
        <section
          aria-label="Flow pacer and shadowing controls"
          className="pointer-events-auto relative mx-auto max-w-[960px] rounded-2xl border shadow-lg backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--fr-dock) 95%, transparent)',
            borderColor: 'var(--fr-border-strong)',
          }}
        >
          {/* Expandable Audio, Shadowing & Restart Panel (opens upward above bottom dock) */}
          {showAudioOptions && (
            <div
              className="border-b px-4 py-3.5"
              style={{ borderColor: 'var(--fr-border)' }}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeech();
                      setIsPacing(false);
                      setIsFollowingActive(true);
                      lastUserScrollAtRef.current = 0;
                      forceNextScrollRef.current = true;
                      onActiveGroupChange(0);
                    }}
                    className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border)',
                      color: 'var(--fr-ink-secondary)',
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restart
                  </button>

                  {!isPaged && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !smoothScrollEnabled;
                        if (!next) cancelSmoothScroll();
                        onUpdateSettings({ smoothScroll: next });
                      }}
                      className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap md:hidden"
                      style={{
                        borderColor: smoothScrollEnabled ? 'var(--fr-accent)' : 'var(--fr-border)',
                        backgroundColor: smoothScrollEnabled ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
                        color: smoothScrollEnabled ? 'var(--fr-stress)' : 'var(--fr-muted)',
                      }}
                      aria-pressed={smoothScrollEnabled}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: smoothScrollEnabled ? 'var(--fr-accent)' : 'var(--fr-border-strong)',
                        }}
                        aria-hidden="true"
                      />
                      Smooth Scroll: {smoothScrollEnabled ? 'ON' : 'OFF'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAudioOptions(false)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md"
                  style={{ color: 'var(--fr-muted)' }}
                  aria-label="Close pacer options"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {hasSpeech && (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                    <span style={{ color: 'var(--fr-ink-secondary)' }}>
                      Shadowing pause
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.shadowPauseEnabled}
                      onChange={(e) => onUpdateSettings({ shadowPauseEnabled: e.target.checked })}
                      className="h-4 w-4 cursor-pointer"
                      style={{ accentColor: 'var(--fr-accent)' }}
                    />
                  </label>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label htmlFor="fr-rate" style={{ color: 'var(--fr-muted)' }}>
                        Speech Speed
                      </label>
                      <span className="font-mono-num">
                        {clampSpeechRate(settings.speechRate).toFixed(2)}x
                      </span>
                    </div>
                    <input
                      id="fr-rate"
                      type="range"
                      min={0.65}
                      max={1.35}
                      step={0.05}
                      value={clampSpeechRate(settings.speechRate)}
                      onChange={(e) => onUpdateSettings({ speechRate: Number(e.target.value) })}
                      className="fr-range w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label htmlFor="fr-pitch" style={{ color: 'var(--fr-muted)' }}>
                        Pitch
                      </label>
                      <span className="font-mono-num">
                        {clampSpeechPitch(settings.speechPitch).toFixed(2)}x
                      </span>
                    </div>
                    <input
                      id="fr-pitch"
                      type="range"
                      min={0.75}
                      max={1.25}
                      step={0.05}
                      value={clampSpeechPitch(settings.speechPitch)}
                      onChange={(e) => onUpdateSettings({ speechPitch: Number(e.target.value) })}
                      className="fr-range w-full"
                    />
                  </div>

                  <div>
                    <label htmlFor="fr-voice" className="mb-1 block text-xs" style={{ color: 'var(--fr-muted)' }}>
                      Voice
                    </label>
                    <select
                      id="fr-voice"
                      value={settings.preferredVoiceURI}
                      onChange={(e) => onUpdateSettings({ preferredVoiceURI: e.target.value })}
                      className="w-full rounded-md border px-2 py-1.5 text-xs"
                      style={{
                        backgroundColor: 'var(--fr-surface)',
                        borderColor: 'var(--fr-border)',
                        color: 'var(--fr-ink)',
                      }}
                    >
                      <option value="">
                        {voices[0]
                          ? `Best available (${voices[0].voice.name})`
                          : 'System default English'}
                      </option>
                      {voices.map((item) => (
                        <option key={item.voice.voiceURI} value={item.voice.voiceURI}>
                          {item.displayLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Main Pacer Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 sm:gap-2.5 sm:px-3.5">
            {/* Primary Controls: Pace, Listen / Shadow, Speaker */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={togglePacer}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 sm:px-3.5"
                style={{
                  backgroundColor: 'var(--fr-accent)',
                  color: 'var(--fr-accent-ink)',
                }}
                aria-pressed={isPacing}
                aria-label={isPacing ? 'Pause Flow Pacer' : 'Start Flow Pacer'}
              >
                {isPacing ? (
                  <Pause className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
                )}
                <span>{isPacing ? 'Pause' : 'Pace'}</span>
              </button>

              {hasSpeech && (
                <button
                  type="button"
                  onClick={toggleListen}
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:px-3"
                  style={{
                    backgroundColor: isSpeaking ? 'var(--fr-accent)' : 'var(--fr-surface)',
                    borderColor: isSpeaking ? 'var(--fr-accent)' : 'var(--fr-border-strong)',
                    color: isSpeaking ? 'var(--fr-accent-ink)' : 'var(--fr-ink)',
                  }}
                  aria-pressed={isSpeaking}
                  aria-label={isSpeaking ? 'Stop listening and shadowing' : 'Listen and shadow'}
                  title={isSpeaking ? 'Stop Listen / Shadow' : 'Listen / Shadow'}
                >
                  {isSpeaking ? (
                    <Square className="h-3 w-3" fill="currentColor" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="sm:hidden">{isSpeaking ? 'Stop' : 'Listen'}</span>
                  <span className="hidden sm:inline">
                    {isSpeaking ? 'Stop Listen' : 'Listen / Shadow'}
                  </span>
                </button>
              )}
            </div>

            {/* Right-aligned Utility Icons on Mobile / Trailing Group on Desktop */}
            <div className="flex items-center gap-1.5 sm:order-3 sm:gap-2 shrink-0">
              {!isPaged && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !smoothScrollEnabled;
                    if (!next) cancelSmoothScroll();
                    onUpdateSettings({ smoothScroll: next });
                  }}
                  className="hidden h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 md:flex"
                  style={{
                    backgroundColor: smoothScrollEnabled ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
                    borderColor: smoothScrollEnabled ? 'var(--fr-accent)' : 'var(--fr-border)',
                    color: smoothScrollEnabled ? 'var(--fr-stress)' : 'var(--fr-muted)',
                  }}
                  aria-pressed={smoothScrollEnabled}
                  aria-label="Toggle smooth scroll"
                  title={smoothScrollEnabled ? 'Smooth Scroll: ON' : 'Smooth Scroll: OFF'}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: smoothScrollEnabled ? 'var(--fr-accent)' : 'var(--fr-border-strong)',
                    }}
                    aria-hidden="true"
                  />
                  <span className="hidden lg:inline">
                    Smooth: {smoothScrollEnabled ? 'ON' : 'OFF'}
                  </span>
                  <span className="lg:hidden">Smooth</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAudioOptions((v) => !v)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-colors shrink-0"
                style={{
                  borderColor: showAudioOptions ? 'var(--fr-accent)' : 'var(--fr-border)',
                  backgroundColor: showAudioOptions ? 'var(--fr-accent-soft)' : 'var(--fr-surface)',
                  color: showAudioOptions ? 'var(--fr-accent)' : 'var(--fr-ink-secondary)',
                }}
                aria-expanded={showAudioOptions}
                aria-label="Audio, shadowing, and restart options"
                title="Voice & pacing options"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* WPM (- / +) & Progress Scrubber */}
            <div className="flex w-full items-center gap-2 sm:order-2 sm:w-auto sm:min-w-0 sm:flex-1">
              <div
                className="flex items-center rounded-full border p-0.5 shrink-0"
                style={{
                  backgroundColor: 'var(--fr-surface)',
                  borderColor: 'var(--fr-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => stepWpm(-10)}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors"
                  style={{ color: 'var(--fr-ink-secondary)' }}
                  aria-label="Decrease reading speed by 10 WPM"
                  title="Slower (-10 WPM)"
                >
                  <Minus className="h-3 w-3" aria-hidden="true" />
                </button>
                <span
                  className="font-mono-num min-w-[44px] text-center text-[11px] font-semibold whitespace-nowrap"
                  style={{ color: 'var(--fr-ink)' }}
                >
                  {settings.wpm}
                  <span className="hidden text-[10px] font-normal xl:inline" style={{ color: 'var(--fr-muted)' }}>
                    {' '}WPM
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => stepWpm(10)}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors"
                  style={{ color: 'var(--fr-ink-secondary)' }}
                  aria-label="Increase reading speed by 10 WPM"
                  title="Faster (+10 WPM)"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              <label htmlFor="fr-progress-scrubber" className="sr-only">
                Reading progress
              </label>
              <input
                id="fr-progress-scrubber"
                type="range"
                min={0}
                max={Math.max(0, groups.length - 1)}
                step={1}
                value={safeIndex}
                onChange={(e) => {
                  const nextIdx = Number(e.target.value);
                  lastUserScrollAtRef.current = 0;
                  forceNextScrollRef.current = true;
                  setIsFollowingActive(true);
                  onActiveGroupChange(nextIdx);
                }}
                className="fr-range flex-1 min-w-[56px]"
              />

              <span
                className="font-mono-num shrink-0 text-[11px] font-medium whitespace-nowrap"
                style={{ color: 'var(--fr-muted)' }}
                aria-live="polite"
              >
                <span style={{ color: 'var(--fr-ink)' }}>{progressPct}%</span>
                <span className="hidden sm:inline">
                  {' · '}
                  {minutesRemaining === 0 ? 'Done' : `${minutesRemaining}m`}
                </span>
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Floating Selection Popover */}
      {selectionBubble && (
        <div
          className="fixed z-50 flex -translate-x-1/2 items-center gap-1 rounded-xl border p-1 shadow-xl"
          style={{
            left: `${selectionBubble.x}px`,
            top: `${selectionBubble.y}px`,
            backgroundColor: 'var(--fr-surface)',
            borderColor: 'var(--fr-border-strong)',
          }}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onSaveWordTrigger(selectionBubble.text, selectionBubble.context);
              setSelectionBubble(null);
              window.getSelection()?.removeAllRanges();
            }}
            className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fr-accent)',
              color: 'var(--fr-accent-ink)',
            }}
          >
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Save Word
          </button>
          {onSaveToWorldVault && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSaveToWorldVault({
                  category: selectionBubble.text.split(/\s+/).length > 4 ? 'quote' : 'term',
                  title:
                    selectionBubble.text.split(/\s+/).length <= 4
                      ? selectionBubble.text
                      : undefined,
                  content:
                    selectionBubble.text.split(/\s+/).length > 4
                      ? selectionBubble.text
                      : selectionBubble.context,
                  groupIndex: safeIndex,
                });
                setSelectionBubble(null);
                window.getSelection()?.removeAllRanges();
              }}
              className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
              style={{
                color: 'var(--fr-ink)',
              }}
            >
              <Quote className="h-3.5 w-3.5" aria-hidden="true" />
              Vault
            </button>
          )}
        </div>
      )}

      <ChunkEditorModal
        isOpen={showEditor}
        onClose={() => setShowEditor(false)}
        groups={groups}
        onSave={onSaveManualChunks}
      />
    </div>
  );
}
