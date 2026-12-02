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
  X,
} from 'lucide-react';
import type { CalendarDoor, DoorProgress } from '../types/calendar';
import type { DoorAvailability } from '../utils/dateLock';
import {
  normalizeAnswer,
  scrambleLettersDeterministically,
  scrambleWordsDeterministically,
} from '../utils/dateLock';
import { JulehjerteMark } from './DanishDecor';
import {
  playCorrectAnswerSound,
  playSoftSparkleSound,
  playTileTapSound,
  playWrongAnswerSound,
  preloadCorrectAnswerSound,
  preloadWrongAnswerSound,
  unlockChristmasAudio,
} from '../utils/christmasSounds';

interface DoorSheetProps {
  door: CalendarDoor | null;
  availability: DoorAvailability | null;
  progress?: DoorProgress;
  recipientName: string;
  helperName: string;
  defaultGiftImage?: string;
  defaultCorrectImage?: string;
  defaultWrongImage?: string;
  isAdminUnlocked?: boolean;
  onEditDoor?: (day: number) => void;
  onResetTestDoor?: (day: number) => void;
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
};

export function DoorSheet({
  door,
  availability,
  progress,
  recipientName,
  helperName,
  defaultGiftImage,
  defaultCorrectImage,
  defaultWrongImage,
  isAdminUnlocked = false,
  onEditDoor,
  onResetTestDoor,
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
  const sheetScrollRef = useRef<HTMLDivElement | null>(null);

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
    if (door?.day && !progress?.solved) {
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
    if (!door) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [door, onClose]);

  if (!door || !availability) return null;

  const isSolved = Boolean(progress?.solved);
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

  const isChoiceTask = door.taskType === 'quiz' || door.taskType === 'true_false';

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
                      className="w-full aspect-[4/3] max-h-[280px] landscape-sheet-media object-cover"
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
                      className="w-full aspect-[4/3] max-h-[280px] object-cover"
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

                    {isAdminUnlocked && onResetTestDoor && (
                      <button
                        type="button"
                        onClick={() => {
                          setRiddleInput('');
                          setSelectedQuizIdx(null);
                          setFeedback(null);
                          setHasWrongGuess(false);
                          setWrongImgError(false);
                          setShowHint(false);
                          setShowExactSpot(false);
                          onResetTestDoor(door.day);
                        }}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#E4D9C8] bg-[#F8F4EC] text-sm font-semibold text-[#143326] hover:border-[#A61C24] transition-colors cursor-pointer"
                      >
                        Prøv låge {door.day} forfra (nulstil test)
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
                        className="w-full max-h-48 sm:max-h-60 landscape-sheet-media object-cover"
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
