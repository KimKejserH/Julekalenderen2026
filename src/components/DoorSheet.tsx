import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  Check,
  Edit3,
  Gift,
  HelpCircle,
  Lock,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import type { CalendarDoor, DoorBlock, DoorProgress } from '../types/calendar';
import type { DoorAvailability } from '../utils/dateLock';
import {
  normalizeAnswer,
  scrambleLettersDeterministically,
  scrambleWordsDeterministically,
} from '../utils/dateLock';
import { getDoorAudio } from '../services/calendarService';
import { audioSourceToPlayableUrl } from '../utils/audioHelper';
import {
  getDoorAudioStatus,
  isDoorAudioActiveForDay,
  playPreloadedDoorAudio,
  stopDoorAudioPlayback,
  subscribeDoorAudio,
  type DoorAudioStatus,
} from '../utils/doorAudioCache';
import { JulehjerteMark } from './DanishDecor';
import {
  playCorrectAnswerSound,
  playSoftSparkleSound,
  playTileTapSound,
  playWrongAnswerSound,
  preloadCorrectAnswerSound,
  preloadWrongAnswerSound,
  stopChristmasWelcomeSound,
  stopStoryMusic,
  unlockChristmasAudio,
} from '../utils/christmasSounds';

interface DoorSheetProps {
  door: CalendarDoor | null;
  doorBlocks?: DoorBlock[];
  availability: DoorAvailability | null;
  progress?: DoorProgress;
  recipientName: string;
  helperName: string;
  defaultGiftImage?: string;
  defaultCorrectImage?: string;
  defaultWrongImage?: string;
  isAdminUnlocked?: boolean;
  soundEnabled?: boolean;
  onEditDoor?: (day: number) => void;
  onResetTestDoor?: (day: number) => void;
  onRestartDoor?: (day: number) => void;
  onClose: () => void;
  onSolveDoor: (day: number, ravenHelped: boolean) => Promise<void>;
}

const RIGTIG_IMG = '/assets/aistudio/rigtig_8cf60b45.jpg';
const FORKERT_IMG = '/assets/aistudio/forkert_49f6b076.jpg';
const GIFT_IMG = '/src/assets/images/gift_reveal_box_1795881069943.jpg';

const TASK_TYPE_LABELS: Record<CalendarDoor['taskType'], string> = {
  riddle: 'Nisse-gåde',
  quiz: 'Jule-quiz',
  word_order: 'Ord-puslespil',
  fill_blank: 'Udfyld ordet',
  anagram: 'Bogstav-rod',
  true_false: 'Sandt eller falsk',
  hunt: 'Skattejagt i hjemmet',
  kindness: 'Hygge-opgave',
  guess_sound: 'Gæt en lyd',
  text_images: 'Tekst & billeder',
};

export function DoorSheet({
  door,
  doorBlocks = [],
  availability,
  progress,
  recipientName,
  helperName,
  defaultGiftImage,
  defaultCorrectImage,
  defaultWrongImage,
  isAdminUnlocked = false,
  soundEnabled = true,
  onEditDoor,
  onResetTestDoor,
  onRestartDoor,
  onClose,
  onSolveDoor,
}: DoorSheetProps) {
  const [riddleInput, setRiddleInput] = useState('');
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [hasWrongGuess, setHasWrongGuess] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showExactSpot, setShowExactSpot] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [giftImgError, setGiftImgError] = useState(false);
  const [correctImgError, setCorrectImgError] = useState(false);
  const [wrongImgError, setWrongImgError] = useState(false);
  const [taskImgError, setTaskImgError] = useState(false);
  const [nisseImgError, setNisseImgError] = useState(false);
  const [extraImg4Error, setExtraImg4Error] = useState(false);
  const [extraImg5Error, setExtraImg5Error] = useState(false);
  const [blockImgErrors, setBlockImgErrors] = useState<Record<string, boolean>>({});
  const [soundAudioData, setSoundAudioData] = useState<string | null>(null);
  const [loadingSound, setLoadingSound] = useState(false);
  const [soundLoadError, setSoundLoadError] = useState<string | null>(null);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [soundPlayError, setSoundPlayError] = useState<string | null>(null);
  const [textAudioStatus, setTextAudioStatus] = useState<DoorAudioStatus>(() =>
    getDoorAudioStatus(door?.day)
  );
  const sheetScrollRef = useRef<HTMLDivElement | null>(null);
  const puzzleAudioElRef = useRef<HTMLAudioElement | null>(null);
  const puzzleObjectUrlRef = useRef<string | null>(null);

  const stopPuzzleAudio = () => {
    if (puzzleAudioElRef.current) {
      try {
        puzzleAudioElRef.current.pause();
        puzzleAudioElRef.current.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
    }
    setSoundPlaying(false);
  };

  useEffect(() => {
    setRiddleInput('');
    setSelectedQuizIdx(null);
    setFeedback(null);
    setHasWrongGuess(false);
    setShowHint(false);
    setShowExactSpot(false);
    setSubmitting(false);
    setGiftImgError(false);
    setCorrectImgError(false);
    setWrongImgError(false);
    setTaskImgError(false);
    setNisseImgError(false);
    setExtraImg4Error(false);
    setExtraImg5Error(false);
    setBlockImgErrors({});
    stopPuzzleAudio();
    if (door?.day && !progress?.solved && door.taskType !== 'text_images') {
      preloadCorrectAnswerSound();
      preloadWrongAnswerSound();
    }
  }, [
    door?.day,
    door?.revealImage,
    door?.taskImage,
    door?.correctImage,
    door?.wrongImage,
    door?.nisseImage,
    defaultCorrectImage,
    defaultWrongImage,
  ]);

  useEffect(() => {
    stopPuzzleAudio();
    if (puzzleObjectUrlRef.current) {
      URL.revokeObjectURL(puzzleObjectUrlRef.current);
      puzzleObjectUrlRef.current = null;
    }
    puzzleAudioElRef.current = null;
    setSoundAudioData(null);
    setSoundLoadError(null);
    setSoundPlayError(null);

    if (!door || door.taskType !== 'guess_sound' || progress?.solved) {
      setLoadingSound(false);
      return;
    }

    let cancelled = false;
    setLoadingSound(true);
    void getDoorAudio(door.day)
      .then((audioDoc) => {
        if (cancelled) return;
        const raw = audioDoc?.audioData?.trim() || '';
        if (!raw) {
          setSoundAudioData(null);
          return;
        }
        setSoundAudioData(raw);
        const playable = audioSourceToPlayableUrl(raw);
        if (playable.isObjectUrl) {
          puzzleObjectUrlRef.current = playable.url;
        }
        const el = new Audio(playable.url);
        el.preload = 'auto';
        el.setAttribute('playsinline', 'true');
        el.onended = () => setSoundPlaying(false);
        el.onerror = () => {
          setSoundPlaying(false);
          setSoundPlayError('Kunne ikke afspille lydfilen på denne enhed.');
        };
        puzzleAudioElRef.current = el;
      })
      .catch(() => {
        if (!cancelled) {
          setSoundLoadError('Kunne ikke hente lydfilen fra databasen.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSound(false);
      });

    return () => {
      cancelled = true;
      stopPuzzleAudio();
      if (puzzleObjectUrlRef.current) {
        URL.revokeObjectURL(puzzleObjectUrlRef.current);
        puzzleObjectUrlRef.current = null;
      }
      puzzleAudioElRef.current = null;
    };
  }, [door?.day, door?.taskType, door?.taskAudioName, progress?.solved]);

  useEffect(() => {
    if (!door) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [door, onClose]);

  useEffect(() => {
    setTextAudioStatus(getDoorAudioStatus(door?.day));
    if (!door) return;
    return subscribeDoorAudio(() => {
      setTextAudioStatus(getDoorAudioStatus(door.day));
    });
  }, [door?.day]);

  useEffect(() => {
    if (!door || door.taskType !== 'text_images' || !door.taskAudioName?.trim()) {
      return;
    }
    if (!availability?.canOpen) return;

    if (soundEnabled && !isDoorAudioActiveForDay(door.day)) {
      const cacheKey = `${door.taskAudioName.trim()}::${String(door.updatedAt ?? '')}`;
      void playPreloadedDoorAudio(door.day, { cacheKey });
    }

    return () => {
      stopDoorAudioPlayback();
    };
  }, [door?.day, door?.taskType, door?.taskAudioName, availability?.canOpen, soundEnabled]);

  if (!door || !availability) return null;

  const isTextImagesDoor = door.taskType === 'text_images';
  const isSolved = !isTextImagesDoor && Boolean(progress?.solved);
  const effectiveRightImg = door.revealImage || defaultGiftImage || GIFT_IMG;
  const effectiveCorrectImg = (
    door.correctImage !== undefined
      ? door.correctImage
      : defaultCorrectImage !== undefined
        ? defaultCorrectImage
        : RIGTIG_IMG
  ).trim();
  const effectiveWrongImg = (
    door.wrongImage !== undefined
      ? door.wrongImage
      : defaultWrongImage !== undefined
        ? defaultWrongImage
        : FORKERT_IMG
  ).trim();

  const scrollSheetToTop = () => {
    try {
      sheetScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // Ignore smooth scroll errors
    }
  };

  const fireChristmasConfetti = () => {
    try {
      confetti({
        particleCount: 70,
        spread: 68,
        origin: { y: 0.7 },
        colors: ['#A61C24', '#143326', '#C6923A', '#FFFDF9'],
      });
    } catch {
      // Ignore confetti errors in reduced environments
    }
  };

  const isTextTask =
    door.taskType === 'riddle' ||
    door.taskType === 'word_order' ||
    door.taskType === 'fill_blank' ||
    door.taskType === 'anagram';

  const isChoiceTask =
    door.taskType === 'quiz' ||
    door.taskType === 'true_false' ||
    door.taskType === 'guess_sound';

  const handleTogglePuzzleSound = () => {
    if (!puzzleAudioElRef.current) return;
    if (soundPlaying) {
      stopPuzzleAudio();
      return;
    }

    stopChristmasWelcomeSound();
    stopStoryMusic();
    unlockChristmasAudio();
    setSoundPlayError(null);

    try {
      puzzleAudioElRef.current.currentTime = 0;
      const playPromise = puzzleAudioElRef.current.play();
      setSoundPlaying(true);
      if (playPromise) {
        playPromise.catch(() => {
          setSoundPlaying(false);
          setSoundPlayError('Afspilning blev blokeret af browseren — tryk på knappen igen.');
        });
      }
    } catch {
      setSoundPlaying(false);
      setSoundPlayError('Kunne ikke afspille lydfilen.');
    }
  };

  const scrambledWords =
    door.taskType === 'word_order'
      ? door.quizOptions.length > 0
        ? door.quizOptions
        : scrambleWordsDeterministically(door.acceptedAnswers[0] ?? '', door.day * 31 + 7)
      : [];

  const scrambledLetters =
    door.taskType === 'anagram'
      ? door.quizOptions[0]?.trim()
        ? door.quizOptions[0].includes(' ')
          ? door.quizOptions[0].trim().toUpperCase().split(/\s+/)
          : Array.from(door.quizOptions[0].trim().toUpperCase())
        : scrambleLettersDeterministically(door.acceptedAnswers[0] ?? '', door.day * 19 + 3)
      : [];

  const trueFalseOptions =
    door.quizOptions.length >= 2 ? door.quizOptions.slice(0, 2) : ['Sandt', 'Falsk'];

  const handleAttemptSolve = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting || isSolved) return;
    unlockChristmasAudio();

    if (isTextTask) {
      const cleanGuess = normalizeAnswer(riddleInput);
      if (!cleanGuess) {
        setFeedback(
          door.taskType === 'word_order'
            ? 'Skriv sætningen i den rigtige rækkefølge først.'
            : door.taskType === 'fill_blank'
              ? 'Skriv det manglende ord i feltet først.'
              : door.taskType === 'anagram'
                ? 'Skriv det rigtige ord i feltet først.'
                : 'Skriv et lille gæt i feltet først.'
        );
        return;
      }
      const valid = door.acceptedAnswers.some(
        (ans) => normalizeAnswer(ans) === cleanGuess
      );
      if (!valid) {
        setHasWrongGuess(true);
        setWrongImgError(false);
        setFeedback('Nej nej nej, det er ikke rigtigt gættet! Prøv igen eller brug et hint.');
        playWrongAnswerSound();
        scrollSheetToTop();
        return;
      }
    }

    if (isChoiceTask) {
      if (selectedQuizIdx === null) {
        setFeedback('Vælg et af svarene nedenfor først.');
        return;
      }
      if (selectedQuizIdx !== door.correctOptionIndex) {
        setHasWrongGuess(true);
        setWrongImgError(false);
        setFeedback('Nej nej nej, det er ikke rigtigt gættet! Prøv et andet svar eller brug et hint.');
        playWrongAnswerSound();
        scrollSheetToTop();
        return;
      }
    }

    setSubmitting(true);
    setFeedback(null);
    stopPuzzleAudio();
    try {
      await onSolveDoor(door.day, Boolean(progress?.ravenHelped));
      setHasWrongGuess(false);
      scrollSheetToTop();
      playCorrectAnswerSound();
      fireChristmasConfetti();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#143326]/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="door-sheet-title"
      onClick={onClose}
    >
      <div
        ref={sheetScrollRef}
        className="w-full sm:max-w-xl md:max-w-2xl max-h-[94dvh] overflow-y-auto overflow-x-hidden bg-[#FFFDF9] text-[#221A17] rounded-t-3xl sm:rounded-3xl border border-[#E4D9C8] shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile portrait bottom-sheet drag handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
          <div className="w-10 h-1.5 rounded-full bg-[#E4D9C8]" />
        </div>

        {/* Sticky top header inside sheet */}
        <div className="sticky top-0 z-10 bg-[#FFFDF9]/95 backdrop-blur-sm px-4 sm:px-6 py-3 sm:py-4 border-b border-[#E4D9C8] flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#6B5A50]">
              <span className="font-mono-tabular font-semibold text-[#A61C24]">
                Låge {door.day}
              </span>
              <span aria-hidden="true">·</span>
              <span>{door.day}. december</span>
              <span aria-hidden="true">·</span>
              <span>{TASK_TYPE_LABELS[door.taskType]}</span>
            </div>
            <h2
              id="door-sheet-title"
              className="font-display text-xl sm:text-2xl font-semibold text-[#143326] truncate mt-0.5"
            >
              {door.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdminUnlocked && onEditDoor && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditDoor(door.day);
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E4D9C8] text-sm font-semibold text-[#143326] hover:border-[#A61C24] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4" />
                <span>Redigér</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Luk låge"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#E4D9C8] text-[#221A17] hover:bg-[#F8F4EC] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
          {/* Locked state */}
          {!availability.canOpen && !isSolved ? (
            <div className="bg-[#F8F4EC] border border-[#E4D9C8] rounded-2xl p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#143326] text-[#FFFDF9] flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-semibold text-[#143326]">
                  {availability.status === 'locked_daily_limit'
                    ? 'Én låge ad gangen!'
                    : 'Drillenissen holder vagt'}
                </h3>
                <p className="text-base leading-relaxed text-[#574942] max-w-sm mx-auto">
                  {availability.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-base font-medium hover:bg-[#1E4635] transition-colors cursor-pointer"
              >
                Tilbage til kalenderen
              </button>
            </div>
          ) : isTextImagesDoor ? (
            (() => {
              const sortedDynamicBlocks = doorBlocks
                .filter((b) => b.day === door.day)
                .sort((a, b) => a.order - b.order)
                .filter(
                  (b) => b.heading.trim() || b.text.trim() || b.image.trim()
                );

              const extraImg4 = (door.correctImage ?? '').trim();
              const extraImg5 = (door.wrongImage ?? '').trim();
              const showExtraImg4 =
                Boolean(extraImg4) && extraImg4 !== RIGTIG_IMG && !extraImg4Error;
              const showExtraImg5 =
                Boolean(extraImg5) && extraImg5 !== FORKERT_IMG && !extraImg5Error;

              const blocks: Array<{
                key: string;
                heading: string;
                text: string;
                image: string;
                alt: string;
                onError: () => void;
              }> = [];

              if (sortedDynamicBlocks.length > 0) {
                sortedDynamicBlocks.forEach((b, idx) => {
                  const showImg = Boolean(b.image.trim()) && !blockImgErrors[b.id];
                  if (!b.heading.trim() && !b.text.trim() && !showImg) return;
                  blocks.push({
                    key: b.id || `block-${idx}`,
                    heading: b.heading.trim(),
                    text: b.text.trim(),
                    image: showImg ? b.image.trim() : '',
                    alt: b.heading.trim() || `Billede ${idx + 1} til låge ${door.day}`,
                    onError: () =>
                      setBlockImgErrors((prev) => ({ ...prev, [b.id]: true })),
                  });
                });
              } else {
                if (door.nisseMessage.trim() || (door.nisseImage && !nisseImgError)) {
                  blocks.push({
                    key: 'section-1',
                    heading: '',
                    text: door.nisseMessage.trim(),
                    image: door.nisseImage && !nisseImgError ? door.nisseImage : '',
                    alt: `Billede 1 til låge ${door.day}`,
                    onError: () => setNisseImgError(true),
                  });
                }

                if (door.prompt.trim() || (door.taskImage && !taskImgError)) {
                  blocks.push({
                    key: 'section-2',
                    heading: '',
                    text: door.prompt.trim(),
                    image: door.taskImage && !taskImgError ? door.taskImage : '',
                    alt: `Billede 2 til låge ${door.day}`,
                    onError: () => setTaskImgError(true),
                  });
                }

                if (door.giftNote.trim() || (door.revealImage && !giftImgError)) {
                  blocks.push({
                    key: 'section-3',
                    heading: '',
                    text: door.giftNote.trim(),
                    image: door.revealImage && !giftImgError ? door.revealImage : '',
                    alt: `Billede 3 til låge ${door.day}`,
                    onError: () => setGiftImgError(true),
                  });
                }

                if (showExtraImg4) {
                  blocks.push({
                    key: 'section-4',
                    heading: '',
                    text: '',
                    image: extraImg4,
                    alt: `Billede 4 til låge ${door.day}`,
                    onError: () => setExtraImg4Error(true),
                  });
                }

                if (showExtraImg5) {
                  blocks.push({
                    key: 'section-5',
                    heading: '',
                    text: '',
                    image: extraImg5,
                    alt: `Billede 5 til låge ${door.day}`,
                    onError: () => setExtraImg5Error(true),
                  });
                }
              }

              const hasTextAudio = Boolean(door.taskAudioName?.trim());
              const textAudioCacheKey = hasTextAudio
                ? `${door.taskAudioName!.trim()}::${String(door.updatedAt ?? '')}`
                : '';

              return (
                <div className="space-y-5">
                  {hasTextAudio && (
                    <div className="bg-[#FDF4DC]/80 border-2 border-[#F2C964] rounded-2xl p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#7A5416] min-w-0">
                          <Volume2 className="w-4 h-4 text-[#A61C24] shrink-0" />
                          <span className="truncate">
                            {textAudioStatus.fileName || door.taskAudioName || 'Lyd til lågen'}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={textAudioStatus.loading}
                          onClick={() => {
                            if (textAudioStatus.playing) {
                              stopDoorAudioPlayback();
                              return;
                            }
                            stopChristmasWelcomeSound();
                            stopStoryMusic();
                            unlockChristmasAudio();
                            void playPreloadedDoorAudio(door.day, {
                              ignoreMute: true,
                              cacheKey: textAudioCacheKey,
                            });
                          }}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shrink-0 ${
                            textAudioStatus.playing
                              ? 'bg-[#143326] text-[#FFFDF9] hover:bg-[#1E4635]'
                              : 'bg-[#D6242C] text-[#FFFDF9] hover:bg-[#B51A22]'
                          }`}
                        >
                          {textAudioStatus.playing ? (
                            <>
                              <Pause className="w-4 h-4 shrink-0" />
                              <span>Stop lyden</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4 shrink-0" />
                              <span>
                                {textAudioStatus.loading ? 'Henter lyd...' : 'Afspil lyden'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                      {textAudioStatus.error && (
                        <p className="text-xs text-[#A61C24]">{textAudioStatus.error}</p>
                      )}
                    </div>
                  )}

                  {blocks.length > 0 ? (
                    blocks.map((block) => (
                      <div
                        key={block.key}
                        className="overflow-hidden rounded-2xl border border-[#E4D9C8] bg-[#F8F4EC]"
                      >
                        {block.image && (
                          <img
                            src={block.image}
                            alt={block.alt}
                            referrerPolicy="no-referrer"
                            onError={block.onError}
                            className="w-full h-auto block"
                          />
                        )}
                        {(block.heading || block.text) && (
                          <div className="p-5 space-y-2">
                            {block.heading && (
                              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#143326] leading-snug break-words">
                                {block.heading}
                              </h3>
                            )}
                            {block.text && (
                              <p className="text-[17px] sm:text-lg leading-relaxed text-[#221A17] whitespace-pre-wrap break-words">
                                {block.text}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[#E4D9C8] bg-[#F8F4EC] p-6 text-center text-base text-[#574942]">
                      Der er ikke tilføjet tekst eller billeder til denne låge endnu.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-base font-semibold hover:bg-[#1E4635] transition-colors cursor-pointer"
                  >
                    Luk låge
                  </button>
                </div>
              );
            })()
          ) : (
            <>
              {/* Top contextual nisse response: Celebratory on solved, playful wrong-guess card on error, or initial greeting */}
              {isSolved ? (
                <div className="overflow-hidden rounded-2xl border border-[#143326]/25 bg-[#143326]/8">
                  {effectiveCorrectImg && !correctImgError && (
                    <img
                      src={effectiveCorrectImg}
                      alt="Rigtigt gættet!"
                      referrerPolicy="no-referrer"
                      onError={() => setCorrectImgError(true)}
                      className="w-full h-auto block"
                    />
                  )}
                  <div className="p-5 space-y-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#143326]">
                      <Check className="w-4 h-4 shrink-0 text-[#143326]" />
                      <span>Rigtigt gættet!</span>
                    </div>
                    <p className="text-[17px] sm:text-lg font-medium leading-relaxed text-[#143326]">
                      “Jaa! I gættede det! Hvor er I gode. Her er ledetråden.”
                    </p>
                  </div>
                </div>
              ) : hasWrongGuess ? (
                <div className="overflow-hidden rounded-2xl border border-[#A61C24]/35 bg-[#A61C24]/5">
                  {effectiveWrongImg && !wrongImgError && (
                    <img
                      src={effectiveWrongImg}
                      alt="Drillenissen ryster på hovedet med tommelfingeren nedad"
                      referrerPolicy="no-referrer"
                      onError={() => setWrongImgError(true)}
                      className="w-full h-auto block"
                    />
                  )}
                  <div className="p-5 space-y-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
                      <JulehjerteMark className="w-4 h-4 shrink-0" />
                      <span>Nissen driller lidt</span>
                    </div>
                    <p className="text-[17px] sm:text-lg font-medium leading-relaxed text-[#7F131A]">
                      “Nej nej nej, det er ikke rigtigt gættet! Skal I bruge et hint?”
                    </p>
                  </div>
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-[#E4D9C8] bg-[#F8F4EC]">
                  {door.nisseImage && !nisseImgError && (
                    <img
                      src={door.nisseImage}
                      alt={`Billede til Drillenissens hilsen til ${recipientName}`}
                      referrerPolicy="no-referrer"
                      onError={() => setNisseImgError(true)}
                      className="w-full h-auto block"
                    />
                  )}
                  <div className="p-5 space-y-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
                      <JulehjerteMark className="w-4 h-4 shrink-0" />
                      <span>Besked fra Drillenissen til {recipientName}</span>
                    </div>
                    <p className="text-[17px] sm:text-lg leading-relaxed text-[#221A17] whitespace-pre-wrap break-words">
                      “{door.nisseMessage}”
                    </p>
                  </div>
                </div>
              )}

              {/* Solved state: Reveal Hiding Spot */}
              {isSolved ? (
                <div className="space-y-5">
                  <div className="overflow-hidden rounded-2xl border border-[#C6923A] bg-[#FFFDF9]">
                    {!giftImgError ? (
                      <img
                        src={effectiveRightImg}
                        alt="Dagens gave og ledetråd"
                        referrerPolicy="no-referrer"
                        onError={() => setGiftImgError(true)}
                        className="w-full h-auto block"
                      />
                    ) : (
                      <div className="w-full h-36 bg-[#143326] flex items-center justify-center text-[#FFFDF9] gap-3">
                        <Gift className="w-7 h-7 text-[#C6923A]" />
                        <span className="font-display text-lg">Dagens gave er fundet</span>
                      </div>
                    )}

                    <div className="p-5 sm:p-6 space-y-4">

                      {(() => {
                        const rawSpot = door.hidingSpot.trim();
                        const spotMatch = rawSpot.match(
                          /^Ledetråd:\s*([\s\S]*?)\n+Gemmested:\s*([\s\S]+)$/i
                        );
                        if (spotMatch) {
                          const clueText = spotMatch[1].trim();
                          const exactSpot = spotMatch[2].trim();
                          return (
                            <>
                              <div className="bg-[#F3E7CF]/55 border border-[#C6923A]/60 rounded-xl p-4 space-y-1.5">
                                <div className="flex items-center gap-2 text-sm font-semibold text-[#7A5416]">
                                  <MapPin className="w-4 h-4 shrink-0" />
                                  <span>Ledetråd</span>
                                </div>
                                <p className="font-display text-xl sm:text-2xl font-semibold text-[#143326] leading-snug whitespace-pre-wrap break-words">
                                  {clueText}
                                </p>
                              </div>

                              {door.giftNote ? (
                                <p className="text-base font-medium leading-relaxed text-[#143326] bg-[#F8F4EC] border border-[#E4D9C8] rounded-xl px-4 py-3 whitespace-pre-wrap break-words">
                                  {door.giftNote}
                                </p>
                              ) : null}

                              <div className="rounded-xl border border-dashed border-[#A61C24]/45 bg-[#A61C24]/5 px-4 py-3 space-y-2">
                                {!showExactSpot ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 text-sm font-semibold text-[#A61C24]">
                                      <AlertTriangle className="w-4 h-4 shrink-0" />
                                      <span>Advarsel: Det er snyd at trykke på linket nedenfor!</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setShowExactSpot(true)}
                                      className="text-base font-semibold text-[#A61C24] underline underline-offset-4 hover:text-[#8C151C] py-1 cursor-pointer"
                                    >
                                      Gemmestedet
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 text-sm font-semibold text-[#A61C24]">
                                      <AlertTriangle className="w-4 h-4 shrink-0" />
                                      <span>Snyde-afsløring! Gaven er gemt her:</span>
                                    </div>
                                    <p className="font-display text-lg sm:text-xl font-semibold text-[#143326] whitespace-pre-wrap break-words">
                                      {exactSpot}
                                    </p>
                                  </div>
                                )}
                              </div>
                            </>
                          );
                        }
                        return (
                          <>
                            <div className="bg-[#F3E7CF]/55 border border-[#C6923A]/60 rounded-xl p-4 space-y-1.5">
                              <div className="flex items-center gap-2 text-sm font-semibold text-[#7A5416]">
                                <MapPin className="w-4 h-4 shrink-0" />
                                <span>Ledetråd</span>
                              </div>
                              <p className="font-display text-xl sm:text-2xl font-semibold text-[#143326] leading-snug whitespace-pre-wrap break-words">
                                {door.hidingSpot}
                              </p>
                            </div>

                            {door.giftNote ? (
                              <p className="text-base font-medium leading-relaxed text-[#143326] bg-[#F8F4EC] border border-[#E4D9C8] rounded-xl px-4 py-3 whitespace-pre-wrap break-words">
                                {door.giftNote}
                              </p>
                            ) : null}
                          </>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-base font-semibold hover:bg-[#1E4635] transition-colors cursor-pointer"
                    >
                      Luk og find gaven
                    </button>

                    {(onRestartDoor || (isAdminUnlocked && onResetTestDoor)) && (
                      <button
                        type="button"
                        onClick={() => {
                          unlockChristmasAudio();
                          preloadCorrectAnswerSound();
                          preloadWrongAnswerSound();
                          setRiddleInput('');
                          setSelectedQuizIdx(null);
                          setFeedback(null);
                          setHasWrongGuess(false);
                          setWrongImgError(false);
                          setShowHint(false);
                          setShowExactSpot(false);
                          scrollSheetToTop();
                          if (isAdminUnlocked && onResetTestDoor) {
                            onResetTestDoor(door.day);
                          } else {
                            onRestartDoor?.(door.day);
                          }
                        }}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#E4D9C8] bg-[#F8F4EC] text-sm font-semibold text-[#143326] hover:border-[#A61C24] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4 shrink-0" />
                        <span>
                          {isAdminUnlocked ? 'Start forfra (nulstil test)' : 'Start forfra'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* Unsolved state: Direct to task */
                <div className="space-y-5">
                  {/* Optional custom task image */}
                  {door.taskImage && !taskImgError ? (
                    <div className="overflow-hidden rounded-2xl border border-[#E4D9C8] bg-[#F8F4EC]">
                      <img
                        src={door.taskImage}
                        alt={`Billede til låge ${door.day}`}
                        referrerPolicy="no-referrer"
                        onError={() => setTaskImgError(true)}
                        className="w-full h-auto block"
                      />
                    </div>
                  ) : null}

                  {/* Main Task Area */}
                  <form onSubmit={handleAttemptSolve} className="space-y-4">
                    <div className="space-y-2">
                      <div className="text-sm font-semibold text-[#6B5A50]">
                        Dagens opgave ({helperName} hjælper mor)
                      </div>
                      {door.taskType === 'fill_blank' && /_{3,}/.test(door.prompt) ? (
                        <p className="font-display text-xl sm:text-2xl font-medium text-[#143326] leading-relaxed whitespace-pre-wrap break-words">
                          {door.prompt.split(/(_{3,})/g).map((part, idx) =>
                            /^_{3,}$/.test(part) ? (
                              <span
                                key={idx}
                                className="inline-block min-w-[90px] px-2.5 py-0.5 mx-1 rounded-lg border-2 border-dashed border-[#C6923A] bg-[#FDF4DC] text-[#A61C24] font-semibold text-center align-baseline"
                              >
                                {riddleInput.trim() || '_____'}
                              </span>
                            ) : (
                              <React.Fragment key={idx}>{part}</React.Fragment>
                            )
                          )}
                        </p>
                      ) : (
                        <p className="font-display text-xl sm:text-2xl font-medium text-[#143326] leading-snug whitespace-pre-wrap break-words">
                          {door.prompt}
                        </p>
                      )}
                    </div>

                    {door.taskType === 'word_order' && scrambledWords.length > 0 && (
                      <div className="bg-[#FDF4DC]/75 border-2 border-[#F2C964] rounded-2xl p-4 space-y-2.5">
                        <div className="text-sm font-semibold text-[#7A5416]">
                          Ord i forkert rækkefølge (tryk på ordene eller skriv selv):
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {scrambledWords.map((word, idx) => (
                            <button
                              key={`${word}-${idx}`}
                              type="button"
                              onClick={() => {
                                playTileTapSound();
                                setRiddleInput((prev) =>
                                  prev.trim() ? `${prev.trim()} ${word}` : word
                                );
                                if (feedback) setFeedback(null);
                              }}
                              className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border-2 border-[#F2C964] text-[#143326] font-display text-lg font-semibold hover:bg-[#F3E7CF] active:scale-[0.97] transition-transform cursor-pointer shadow-xs"
                            >
                              {word}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {door.taskType === 'anagram' && scrambledLetters.length > 0 && (
                      <div className="bg-[#FDF4DC]/75 border-2 border-[#F2C964] rounded-2xl p-4 space-y-2.5">
                        <div className="text-sm font-semibold text-[#7A5416]">
                          Blandede bogstaver — hvilket ord gemmer sig her?
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {scrambledLetters.map((letter, idx) => (
                            <span
                              key={`${letter}-${idx}`}
                              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#C41B22] border-2 border-[#F2C964] text-[#FFFDF9] font-display text-xl sm:text-2xl font-bold flex items-center justify-center shadow-sm"
                            >
                              {letter}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {isTextTask && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="riddle-answer"
                            className="block text-sm font-medium text-[#574942]"
                          >
                            {door.taskType === 'word_order'
                              ? 'Skriv sætningen i den rigtige rækkefølge'
                              : door.taskType === 'fill_blank'
                                ? 'Skriv det manglende ord'
                                : door.taskType === 'anagram'
                                  ? 'Skriv det rigtige ord'
                                  : 'Skriv jeres svar her'}
                          </label>
                          {riddleInput && (
                            <button
                              type="button"
                              onClick={() => {
                                setRiddleInput('');
                                if (feedback) setFeedback(null);
                              }}
                              className="text-sm font-semibold text-[#A61C24] hover:underline cursor-pointer"
                            >
                              Ryd
                            </button>
                          )}
                        </div>
                        <input
                          id="riddle-answer"
                          type="text"
                          value={riddleInput}
                          onChange={(e) => {
                            setRiddleInput(e.target.value);
                            if (feedback) setFeedback(null);
                          }}
                          placeholder={
                            door.taskType === 'word_order'
                              ? 'Skriv hele sætningen her...'
                              : door.taskType === 'fill_blank'
                                ? 'Skriv det manglende ord...'
                                : door.taskType === 'anagram'
                                  ? 'Skriv det rigtige ord...'
                                  : 'Skriv svaret...'
                          }
                          autoComplete="off"
                          className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base text-[#221A17] placeholder:text-[#8E7D72] focus:outline-none focus:border-[#A61C24]"
                        />
                      </div>
                    )}

                    {door.taskType === 'quiz' && (
                      <div className="space-y-2.5">
                        {door.quizOptions.map((option, idx) => {
                          const selected = selectedQuizIdx === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                playTileTapSound();
                                setSelectedQuizIdx(idx);
                                if (feedback) setFeedback(null);
                              }}
                              className={`w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-medium border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                selected
                                  ? 'bg-[#143326] text-[#FFFDF9] border-[#143326]'
                                  : 'bg-[#F8F4EC] text-[#221A17] border-[#E4D9C8] hover:border-[#C6923A]'
                              }`}
                            >
                              <span>{option}</span>
                              {selected && <Check className="w-5 h-5 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {door.taskType === 'true_false' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {trueFalseOptions.map((option, idx) => {
                          const selected = selectedQuizIdx === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                playTileTapSound();
                                setSelectedQuizIdx(idx);
                                if (feedback) setFeedback(null);
                              }}
                              className={`w-full min-h-[56px] px-5 py-3.5 rounded-xl text-center text-lg font-display font-semibold border-2 transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                                selected
                                  ? 'bg-[#143326] text-[#FFFDF9] border-[#F2C964]'
                                  : 'bg-[#F8F4EC] text-[#221A17] border-[#E4D9C8] hover:border-[#C6923A]'
                              }`}
                            >
                              <span>{option}</span>
                              {selected && <Check className="w-5 h-5 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {door.taskType === 'guess_sound' && (
                      <div className="space-y-4">
                        <div className="bg-[#FDF4DC]/80 border-2 border-[#F2C964] rounded-2xl p-4 sm:p-5 space-y-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-[#7A5416]">
                            <Volume2 className="w-4 h-4 text-[#A61C24] shrink-0" />
                            <span>Lyt til nissens lyd og vælg det rigtige svar</span>
                          </div>

                          {loadingSound ? (
                            <div className="min-h-[54px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] flex items-center justify-center text-sm font-medium text-[#6B5A50]">
                              Henter lydfil...
                            </div>
                          ) : soundLoadError || !soundAudioData ? (
                            <div className="rounded-xl bg-[#FFFDF9] border border-[#A61C24]/30 px-4 py-3 text-sm text-[#A61C24]">
                              {soundLoadError ||
                                'Der er ikke uploadet nogen lydfil til denne låge endnu.'}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={handleTogglePuzzleSound}
                              className={`w-full min-h-[56px] px-5 py-3.5 rounded-xl text-[#FFFDF9] font-display text-lg sm:text-xl font-semibold transition-all flex items-center justify-center gap-2.5 cursor-pointer shadow-md ${
                                soundPlaying
                                  ? 'bg-[#143326] hover:bg-[#1E4635]'
                                  : 'bg-[#D6242C] hover:bg-[#B51A22] active:scale-[0.99]'
                              }`}
                            >
                              {soundPlaying ? (
                                <>
                                  <Pause className="w-5 h-5 shrink-0" />
                                  <span>Lyden spiller · Tryk for at stoppe</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-5 h-5 shrink-0" />
                                  <span>Afspil lyden</span>
                                </>
                              )}
                            </button>
                          )}

                          {soundPlayError && (
                            <p role="alert" className="text-sm text-[#A61C24]">
                              {soundPlayError}
                            </p>
                          )}
                        </div>

                        <div className="space-y-2.5">
                          {door.quizOptions.slice(0, 3).map((option, idx) => {
                            const selected = selectedQuizIdx === idx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  playTileTapSound();
                                  setSelectedQuizIdx(idx);
                                  if (feedback) setFeedback(null);
                                }}
                                className={`w-full min-h-[54px] px-4 py-3 rounded-xl text-left text-base font-medium border-2 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                  selected
                                    ? 'bg-[#143326] text-[#FFFDF9] border-[#F2C964]'
                                    : 'bg-[#F8F4EC] text-[#221A17] border-[#E4D9C8] hover:border-[#C6923A]'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className={`w-7 h-7 rounded-lg font-mono-tabular text-sm font-semibold flex items-center justify-center shrink-0 ${
                                      selected
                                        ? 'bg-[#F2C964] text-[#143326]'
                                        : 'bg-[#FFFDF9] border border-[#E4D9C8] text-[#6B5A50]'
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span className="break-words">{option}</span>
                                </div>
                                {selected && <Check className="w-5 h-5 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(door.hint || showHint) && (
                      <div className="pt-1">
                        {!showHint ? (
                          <button
                            type="button"
                            onClick={() => {
                              playSoftSparkleSound();
                              setShowHint(true);
                            }}
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7A5416] hover:underline min-h-[44px] cursor-pointer"
                          >
                            <HelpCircle className="w-4 h-4" />
                            <span>Brug for et lille nisse-hint?</span>
                          </button>
                        ) : door.hint ? (
                          <div className="text-sm leading-relaxed text-[#7A5416] bg-[#F3E7CF]/40 border border-[#E4D9C8] rounded-xl px-4 py-3 whitespace-pre-wrap break-words">
                            <span className="font-semibold">Hint fra Nissen: </span>
                            {door.hint}
                          </div>
                        ) : null}
                      </div>
                    )}

                    {feedback && (
                      <div
                        role="alert"
                        className="text-base text-[#A61C24] bg-[#A61C24]/8 border border-[#A61C24]/25 rounded-xl px-4 py-3"
                      >
                        {feedback}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[52px] px-6 py-3.5 rounded-xl bg-[#A61C24] text-[#FFFDF9] text-base font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Gift className="w-5 h-5 shrink-0" />
                      <span>
                        {submitting
                          ? 'Drillenissen tjekker...'
                          : door.taskType === 'hunt' || door.taskType === 'kindness'
                            ? 'Vi har klaret opgaven — vis gemmestedet!'
                            : 'Lås gemmestedet op'}
                      </span>
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
