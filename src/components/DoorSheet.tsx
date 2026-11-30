import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Check,
  Edit3,
  Gift,
  HelpCircle,
  Lock,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import type { CalendarDoor, DoorProgress } from '../types/calendar';
import type { DoorAvailability } from '../utils/dateLock';
import { normalizeAnswer } from '../utils/dateLock';
import { JulehjerteMark } from './DanishDecor';

interface DoorSheetProps {
  door: CalendarDoor | null;
  availability: DoorAvailability | null;
  progress?: DoorProgress;
  recipientName: string;
  helperName: string;
  defaultGiftImage?: string;
  defaultRavenImage?: string;
  isAdminUnlocked?: boolean;
  onEditDoor?: (day: number) => void;
  onResetTestDoor?: (day: number) => void;
  onClose: () => void;
  onRavenHelp: (day: number) => Promise<void>;
  onSolveDoor: (day: number, ravenHelped: boolean) => Promise<void>;
}

const GIFT_IMG = '/src/assets/images/gift_reveal_box_1795881069943.jpg';
const RAVEN_IMG = '/src/assets/images/raven_helper_nisse_1795881069748.jpg';

const TASK_TYPE_LABELS: Record<CalendarDoor['taskType'], string> = {
  riddle: 'Nisse-gåde',
  quiz: 'Jule-quiz',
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
  defaultRavenImage,
  isAdminUnlocked = false,
  onEditDoor,
  onResetTestDoor,
  onClose,
  onRavenHelp,
  onSolveDoor,
}: DoorSheetProps) {
  const [riddleInput, setRiddleInput] = useState('');
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [ravenLocalHelped, setRavenLocalHelped] = useState(false);
  const [showExactSpot, setShowExactSpot] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [giftImgError, setGiftImgError] = useState(false);
  const [ravenImgError, setRavenImgError] = useState(false);
  const [taskImgError, setTaskImgError] = useState(false);

  useEffect(() => {
    setRiddleInput('');
    setSelectedQuizIdx(null);
    setFeedback(null);
    setShowHint(Boolean(progress?.ravenHelped));
    setRavenLocalHelped(Boolean(progress?.ravenHelped));
    setShowExactSpot(false);
    setSubmitting(false);
    setGiftImgError(false);
    setRavenImgError(false);
    setTaskImgError(false);
  }, [door?.day, door?.revealImage, door?.taskImage, progress?.ravenHelped]);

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
  const ravenHelped = Boolean(progress?.ravenHelped || ravenLocalHelped);
  const effectiveGiftImg = door.revealImage || defaultGiftImage || GIFT_IMG;
  const effectiveRavenImg = defaultRavenImage || RAVEN_IMG;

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

  const handleRavenTap = async () => {
    setRavenLocalHelped(true);
    setShowHint(true);
    try {
      confetti({
        particleCount: 28,
        spread: 50,
        origin: { y: 0.75 },
        colors: ['#C6923A', '#A61C24', '#FFFDF9'],
      });
    } catch {
      // Ignore
    }
    await onRavenHelp(door.day);
  };

  const handleAttemptSolve = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting || isSolved) return;

    if (door.taskType === 'riddle') {
      const cleanGuess = normalizeAnswer(riddleInput);
      if (!cleanGuess) {
        setFeedback('Skriv et lille gæt i feltet først.');
        return;
      }
      const valid = door.acceptedAnswers.some(
        (ans) => normalizeAnswer(ans) === cleanGuess
      );
      if (!valid) {
        setFeedback(
          `Ikke helt rigtigt endnu — spørg ${helperName} om hjælp eller brug ledetråden!`
        );
        return;
      }
    }

    if (door.taskType === 'quiz') {
      if (selectedQuizIdx === null) {
        setFeedback('Vælg et af svarene nedenfor først.');
        return;
      }
      if (selectedQuizIdx !== door.correctOptionIndex) {
        setFeedback(
          'Nissen fniser! Det var ikke det rigtige svar — prøv et andet valg.'
        );
        return;
      }
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await onSolveDoor(door.day, ravenHelped);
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
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B5A50]">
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
              className="font-display text-lg sm:text-2xl font-semibold text-[#143326] truncate mt-0.5"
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
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E4D9C8] text-xs font-semibold text-[#143326] hover:border-[#A61C24] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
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
                <h3 className="font-display text-xl font-semibold text-[#143326]">
                  {availability.status === 'locked_daily_limit'
                    ? 'Én låge ad gangen!'
                    : 'Drillenissen holder vagt'}
                </h3>
                <p className="text-sm leading-relaxed text-[#574942] max-w-sm mx-auto">
                  {availability.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-medium hover:bg-[#1E4635] transition-colors cursor-pointer"
              >
                Tilbage til kalenderen
              </button>
            </div>
          ) : (
            <>
              {/* Drillenissen greeting */}
              <div className="bg-[#F8F4EC] border border-[#E4D9C8] rounded-2xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#A61C24]">
                  <JulehjerteMark className="w-4 h-4 shrink-0" />
                  <span>Besked fra Drillenissen til {recipientName}</span>
                </div>
                <p className="text-base leading-relaxed text-[#221A17]">
                  “{door.nisseMessage}”
                </p>
              </div>

              {/* Solved state: Reveal Hiding Spot */}
              {isSolved ? (
                <div className="space-y-5">
                  <div className="overflow-hidden rounded-2xl border border-[#C6923A] bg-[#FFFDF9]">
                    {!giftImgError ? (
                      <img
                        src={effectiveGiftImg}
                        alt="Dagens kalendergave fra Drillenissen"
                        referrerPolicy="no-referrer"
                        onError={() => setGiftImgError(true)}
                        className="w-full h-44 sm:h-52 landscape-sheet-media object-cover"
                      />
                    ) : (
                      <div className="w-full h-36 bg-[#143326] flex items-center justify-center text-[#FFFDF9] gap-3">
                        <Gift className="w-7 h-7 text-[#C6923A]" />
                        <span className="font-display text-lg">Dagens gave er fundet</span>
                      </div>
                    )}

                    <div className="p-5 sm:p-6 space-y-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#143326]">
                        <Check className="w-4 h-4 text-[#143326]" />
                        <span>Opgaven er løst — her har Drillenissen gemt gaven</span>
                      </div>

                      {(() => {
                        const rawSpot = door.hidingSpot.trim();
                        const spotMatch = rawSpot.match(
                          /^Ledetråd:\s*([\s\S]*?)\n+Gemmested:\s*([\s\S]+)$/i
                        );
                        if (spotMatch) {
                          const clueText = spotMatch[1].trim();
                          const exactSpot = spotMatch[2].trim();
                          return (
                            <div className="bg-[#F3E7CF]/55 border border-[#C6923A]/60 rounded-xl p-4 space-y-3">
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2 text-xs font-semibold text-[#7A5416]">
                                  <MapPin className="w-4 h-4 shrink-0" />
                                  <span>Nissens ledetråd til gemmestedet</span>
                                </div>
                                <p className="font-display text-lg sm:text-xl font-semibold text-[#143326] leading-snug whitespace-pre-line">
                                  {clueText}
                                </p>
                              </div>

                              <div className="pt-2 border-t border-[#C6923A]/35">
                                {!showExactSpot ? (
                                  <button
                                    type="button"
                                    onClick={() => setShowExactSpot(true)}
                                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#FFFDF9] border border-[#C6923A] text-xs font-semibold text-[#7A5416] hover:bg-[#F8F4EC] cursor-pointer"
                                  >
                                    Kan I ikke finde den? Vis præcist gemmested
                                  </button>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="text-[11px] font-semibold text-[#7A5416]">
                                      Præcist gemmested
                                    </div>
                                    <p className="font-display text-base sm:text-lg font-semibold text-[#143326]">
                                      {exactSpot}
                                    </p>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="bg-[#F3E7CF]/55 border border-[#C6923A]/60 rounded-xl p-4 space-y-1.5">
                            <div className="flex items-center gap-2 text-xs font-semibold text-[#7A5416]">
                              <MapPin className="w-4 h-4 shrink-0" />
                              <span>Gavens gemmested</span>
                            </div>
                            <p className="font-display text-lg sm:text-xl font-semibold text-[#143326] leading-snug whitespace-pre-line">
                              {door.hidingSpot}
                            </p>
                          </div>
                        );
                      })()}

                      {door.giftNote ? (
                        <p className="text-sm font-medium leading-relaxed text-[#143326] bg-[#F8F4EC] border border-[#E4D9C8] rounded-xl px-4 py-3 whitespace-pre-line">
                          {door.giftNote}
                        </p>
                      ) : null}

                      {ravenHelped ? (
                        <div className="flex items-center gap-2 text-xs text-[#7A5416] pt-1">
                          <Sparkles className="w-4 h-4 shrink-0" />
                          <span>{helperName} hjalp mor med at afsløre Drillenissen</span>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] transition-colors cursor-pointer"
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
                          setShowHint(false);
                          setRavenLocalHelped(false);
                          onResetTestDoor(door.day);
                        }}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E4D9C8] bg-[#F8F4EC] text-xs font-semibold text-[#143326] hover:border-[#A61C24] transition-colors cursor-pointer"
                      >
                        Prøv låge {door.day} forfra (nulstil test)
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* Unsolved state: Task + Raven Helper */
                <div className="space-y-6">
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

                  {/* Raven Helper Corner */}
                  <div className="bg-[#F3E7CF]/45 border border-[#C6923A]/50 rounded-2xl p-4 sm:p-5">
                    <div className="flex items-start gap-4">
                      {!ravenImgError ? (
                        <img
                          src={effectiveRavenImg}
                          alt={`Hjælperbillede til ${helperName}`}
                          referrerPolicy="no-referrer"
                          onError={() => setRavenImgError(true)}
                          className="w-16 h-16 rounded-xl object-cover border border-[#E4D9C8] shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-[#C6923A]/20 flex items-center justify-center shrink-0">
                          <Sparkles className="w-6 h-6 text-[#7A5416]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="text-xs font-semibold text-[#7A5416]">
                          {helperName}s hjælpe-hjørne (3 år)
                        </div>
                        <p className="text-sm leading-relaxed text-[#221A17]">
                          {door.ravenTask}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={handleRavenTap}
                        className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                          ravenHelped
                            ? 'bg-[#143326] text-[#FFFDF9]'
                            : 'bg-[#FFFDF9] border border-[#C6923A] text-[#7A5416] hover:bg-[#F3E7CF]'
                        }`}
                      >
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>
                          {ravenHelped
                            ? `${helperName} har hjulpet! Nissestøv aktiveret`
                            : door.ravenButtonLabel}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Main Task Area */}
                  <form onSubmit={handleAttemptSolve} className="space-y-4">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#6B5A50]">
                        Dagens opgave for at finde gemmestedet
                      </div>
                      <p className="font-display text-lg sm:text-xl font-medium text-[#143326] leading-snug">
                        {door.prompt}
                      </p>
                    </div>

                    {door.taskType === 'riddle' && (
                      <div className="space-y-2">
                        <label
                          htmlFor="riddle-answer"
                          className="block text-xs font-medium text-[#574942]"
                        >
                          Skriv jeres svar her
                        </label>
                        <input
                          id="riddle-answer"
                          type="text"
                          value={riddleInput}
                          onChange={(e) => {
                            setRiddleInput(e.target.value);
                            if (feedback) setFeedback(null);
                          }}
                          placeholder="Skriv svaret..."
                          autoComplete="off"
                          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-[#221A17] placeholder:text-[#8E7D72] focus:outline-none focus:border-[#A61C24]"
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
                                setSelectedQuizIdx(idx);
                                if (feedback) setFeedback(null);
                              }}
                              className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-left text-sm font-medium border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                selected
                                  ? 'bg-[#143326] text-[#FFFDF9] border-[#143326]'
                                  : 'bg-[#F8F4EC] text-[#221A17] border-[#E4D9C8] hover:border-[#C6923A]'
                              }`}
                            >
                              <span>{option}</span>
                              {selected && <Check className="w-4 h-4 shrink-0" />}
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
                            onClick={() => setShowHint(true)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7A5416] hover:underline min-h-[44px] cursor-pointer"
                          >
                            <HelpCircle className="w-4 h-4" />
                            <span>Brug for et lille nisse-hint?</span>
                          </button>
                        ) : door.hint ? (
                          <div className="text-xs leading-relaxed text-[#7A5416] bg-[#F3E7CF]/40 border border-[#E4D9C8] rounded-xl px-4 py-3">
                            <span className="font-semibold">Hint fra Nissen: </span>
                            {door.hint}
                          </div>
                        ) : null}
                      </div>
                    )}

                    {feedback && (
                      <div
                        role="alert"
                        className="text-sm text-[#A61C24] bg-[#A61C24]/8 border border-[#A61C24]/25 rounded-xl px-4 py-3"
                      >
                        {feedback}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[50px] px-6 py-3.5 rounded-xl bg-[#A61C24] text-[#FFFDF9] text-sm font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Gift className="w-4 h-4 shrink-0" />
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
