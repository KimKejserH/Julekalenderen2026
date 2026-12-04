import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  Edit3,
  Music,
  Pause,
  Play,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type { CalendarConfig, StoryBlock } from '../types/calendar';
import { saveStory } from '../services/calendarService';
import {
  isStoryMusicPlaying,
  startStoryMusic,
  stopStoryMusic,
  unlockChristmasAudio,
} from '../utils/christmasSounds';
import { JulehjerteMark } from './DanishDecor';
import { ImageFieldEditor } from './ImageFieldEditor';

interface StoryViewProps {
  config: CalendarConfig;
  storyBlocks: StoryBlock[];
  isAdminUnlocked: boolean;
  isOwnerOrAdmin: boolean;
  soundEnabled?: boolean;
  onEnableSound?: () => void;
  autoOpenEditor?: boolean;
  onAutoOpenConsumed?: () => void;
  onRequestAdminUnlockForStory: () => void;
  onBackToCalendar: () => void;
  onStartCalendar?: () => void;
}

interface DraftBlock {
  id: string;
  heading: string;
  text: string;
  image: string;
}

function makeBlockId(): string {
  return `story_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function StoryView({
  config,
  storyBlocks,
  isAdminUnlocked,
  isOwnerOrAdmin,
  soundEnabled = true,
  onEnableSound,
  autoOpenEditor = false,
  onAutoOpenConsumed,
  onRequestAdminUnlockForStory,
  onBackToCalendar,
  onStartCalendar,
}: StoryViewProps) {
  const [editing, setEditing] = useState(false);
  const [storyTitle, setStoryTitle] = useState(
    config.storyTitle || 'Historien om Rudolfus'
  );
  const [storyIntro, setStoryIntro] = useState(config.storyIntro ?? '');
  const [draftBlocks, setDraftBlocks] = useState<DraftBlock[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [musicPausedByUser, setMusicPausedByUser] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);

  // Play gentle instrumental Christmas music while reading the story
  useEffect(() => {
    if (editing || !soundEnabled || musicPausedByUser) {
      stopStoryMusic();
      setMusicPlaying(false);
      return;
    }

    let cancelled = false;
    let gestureHandler: ((e: Event) => void) | null = null;
    let stopTimer: number | null = null;

    const removeGesture = () => {
      if (!gestureHandler) return;
      window.removeEventListener('pointerdown', gestureHandler);
      window.removeEventListener('keydown', gestureHandler);
      gestureHandler = null;
    };

    const tryStart = async () => {
      if (isStoryMusicPlaying()) {
        setMusicPlaying(true);
        removeGesture();
        return;
      }
      const started = await startStoryMusic();
      if (cancelled) {
        if (started) stopStoryMusic();
        return;
      }
      setMusicPlaying(started);
      if (started) {
        removeGesture();
      } else if (!gestureHandler) {
        gestureHandler = (e: Event) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest?.('[data-story-music-btn="true"]')) {
            return;
          }
          unlockChristmasAudio();
          void tryStart();
        };
        window.addEventListener('pointerdown', gestureHandler, { once: true });
        window.addEventListener('keydown', gestureHandler, { once: true });
      }
    };

    void tryStart();

    return () => {
      cancelled = true;
      removeGesture();
      // Defer stop briefly so React StrictMode immediate remount keeps gesture-started audio alive
      stopTimer = window.setTimeout(() => {
        if (window.location.pathname !== '/historie') {
          stopStoryMusic();
        }
        stopTimer = null;
      }, 60);
      if (stopTimer === null) {
        stopStoryMusic();
      }
    };
  }, [editing, soundEnabled, musicPausedByUser]);

  const loadDraftFromProps = () => {
    setStoryTitle(config.storyTitle || 'Historien om Rudolfus');
    setStoryIntro(config.storyIntro ?? '');
    if (storyBlocks.length > 0) {
      setDraftBlocks(
        storyBlocks.map((b) => ({
          id: b.id,
          heading: b.heading,
          text: b.text,
          image: b.image,
        }))
      );
    } else {
      setDraftBlocks([
        {
          id: makeBlockId(),
          heading: '',
          text: '',
          image: '',
        },
      ]);
    }
  };

  useEffect(() => {
    if (!editing) {
      setStoryTitle(config.storyTitle || 'Historien om Rudolfus');
      setStoryIntro(config.storyIntro ?? '');
    }
  }, [config.storyTitle, config.storyIntro, editing]);

  useEffect(() => {
    if (autoOpenEditor && isAdminUnlocked) {
      loadDraftFromProps();
      setEditing(true);
      setSaveNotice(null);
      setSaveError(null);
      onAutoOpenConsumed?.();
    }
  }, [autoOpenEditor, isAdminUnlocked]);

  const handleStartEditing = () => {
    if (!isAdminUnlocked) {
      onRequestAdminUnlockForStory();
      return;
    }
    loadDraftFromProps();
    setSaveNotice(null);
    setSaveError(null);
    setEditing(true);
  };

  const handleAddBlock = () => {
    setDraftBlocks((prev) => [
      ...prev,
      {
        id: makeBlockId(),
        heading: '',
        text: '',
        image: '',
      },
    ]);
  };

  const handleMoveBlock = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= draftBlocks.length) return;
    setDraftBlocks((prev) => {
      const next = [...prev];
      const item = next[idx];
      next[idx] = next[target];
      next[target] = item;
      return next;
    });
  };

  const handleRemoveBlock = (idx: number) => {
    setDraftBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    setSaveError(null);
    try {
      const nonEmptyBlocks = draftBlocks.filter(
        (b) => b.heading.trim() || b.text.trim() || b.image.trim()
      );
      await saveStory({
        config,
        storyTitle,
        storyIntro,
        blocks: nonEmptyBlocks,
        existingBlockIds: storyBlocks.map((b) => b.id),
      });
      setEditing(false);
      setSaveNotice('Historien og billederne er gemt!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(
        `Kunne ikke gemme historien (${msg}). Tjek forbindelsen og prøv igen.`
      );
    } finally {
      setSaving(false);
    }
  };

  const displayTitle = config.storyTitle || 'Historien om Rudolfus';
  const displayIntro = config.storyIntro?.trim() ?? '';

  return (
    <section className="max-w-3xl mx-auto px-safe py-6 sm:py-8 space-y-5 overflow-x-clip text-[#221A17]">
      {saveNotice && (
        <div className="flex items-center gap-2 text-base font-medium text-[#143326] bg-[#FDF4DC] border-2 border-[#F2C964] rounded-2xl px-4 py-3 shadow-sm">
          <Check className="w-5 h-5 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex items-start gap-2 text-base font-medium text-[#A61C24] bg-[#FFFDF9] border-2 border-[#A61C24]/45 rounded-2xl px-4 py-3 shadow-sm break-words"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      {editing && isAdminUnlocked ? (
        <>
          <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-5 sm:p-8 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={onBackToCalendar}
                className="inline-flex items-center gap-2 text-sm sm:text-base font-semibold text-[#C91D24] hover:underline min-h-[44px] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Tilbage til julekalenderen</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setSaveError(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] inline-flex items-center gap-2 cursor-pointer"
              >
                <Edit3 className="w-4 h-4 shrink-0" />
                <span>Annuller redigering</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Redigér julefortælling</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] leading-tight text-balance break-words">
              {displayTitle}
            </h1>
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="text-base font-semibold text-[#143326]">
                Overskrift og indledning
              </div>

              <div>
                <label className="block text-sm font-medium text-[#574942] mb-1">
                  Sidens titel
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={storyTitle}
                  onChange={(e) => setStoryTitle(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-sm font-medium text-[#574942]">
                    Kort indledning (valgfri)
                  </label>
                  <span className="text-xs font-mono-tabular text-[#6B5A50]">
                    {storyIntro.length}/1200
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={1200}
                  value={storyIntro}
                  placeholder="F.eks.: Sæt jer godt til rette med en kop varm kakao og læs om, hvordan Rudolfus flyttede ind..."
                  onChange={(e) => setStoryIntro(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                />
              </div>
            </div>

            {/* Story Blocks Editor */}
            {draftBlocks.map((block, idx) => (
              <div
                key={block.id}
                className="bg-[#FFFDF9] border-2 border-[#F2C964]/75 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base font-display font-semibold text-[#143326]">
                    Afsnit {idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveBlock(idx, -1)}
                      aria-label="Flyt op"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[#E4D9C8] bg-[#F8F4EC] flex items-center justify-center text-[#143326] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftBlocks.length - 1}
                      onClick={() => handleMoveBlock(idx, 1)}
                      aria-label="Flyt ned"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[#E4D9C8] bg-[#F8F4EC] flex items-center justify-center text-[#143326] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlock(idx)}
                      aria-label="Slet afsnit"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[#A61C24]/30 bg-[#A61C24]/5 flex items-center justify-center text-[#A61C24] hover:bg-[#A61C24]/15 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <ImageFieldEditor
                  label={`Billede til afsnit ${idx + 1} (valgfrit)`}
                  helperText="Upload et billede fra telefonen/computeren eller indsæt et link."
                  value={block.image}
                  onChange={(val) =>
                    setDraftBlocks((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, image: val } : item))
                    )
                  }
                />

                <div>
                  <label className="block text-sm font-medium text-[#574942] mb-1">
                    Lille overskrift til afsnittet (valgfri)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={block.heading}
                    placeholder="F.eks.: Da Rudolfus pakkede sin lille kuffert"
                    onChange={(e) =>
                      setDraftBlocks((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, heading: e.target.value } : item
                        )
                      )
                    }
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-[#574942]">
                      Tekst til afsnittet
                    </label>
                    <span className="text-xs font-mono-tabular text-[#6B5A50]">
                      {block.text.length}/4000
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    maxLength={4000}
                    value={block.text}
                    placeholder="Skriv din søde nissehistorie her..."
                    onChange={(e) =>
                      setDraftBlocks((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, text: e.target.value } : item
                        )
                      )
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base leading-relaxed"
                  />
                </div>
              </div>
            ))}

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleAddBlock}
                className="min-h-[50px] px-5 py-3 rounded-xl bg-[#FDF4DC] border-2 border-[#F2C964] text-[#143326] text-base font-semibold hover:bg-[#F3E7CF] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-5 h-5" />
                <span>Tilføj nyt afsnit med tekst og billede</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[50px] px-6 py-3 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <Save className="w-5 h-5" />
                <span>{saving ? 'Gemmer historie...' : 'Gem historie'}</span>
              </button>
            </div>
          </form>
        </>
      ) : (
        <article className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-5 sm:p-9 space-y-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBackToCalendar}
              className="inline-flex items-center gap-2 text-sm sm:text-base font-semibold text-[#C91D24] hover:underline min-h-[44px] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Tilbage til julekalenderen</span>
            </button>

            {(isAdminUnlocked || isOwnerOrAdmin) && (
              <button
                type="button"
                onClick={handleStartEditing}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] inline-flex items-center gap-2 cursor-pointer"
              >
                <Edit3 className="w-4 h-4 shrink-0" />
                <span>
                  {isAdminUnlocked
                    ? 'Redigér historie & billeder'
                    : 'Redigér historie (Nisseværksted)'}
                </span>
              </button>
            )}
          </div>

          <header className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Julefortælling</span>
              </div>

              <button
                type="button"
                data-story-music-btn="true"
                onClick={() => {
                  if (!soundEnabled) {
                    onEnableSound?.();
                    setMusicPausedByUser(false);
                    unlockChristmasAudio();
                    void startStoryMusic().then((ok) => setMusicPlaying(ok));
                    return;
                  }
                  if (musicPausedByUser || !musicPlaying) {
                    setMusicPausedByUser(false);
                    unlockChristmasAudio();
                    void startStoryMusic().then((ok) => setMusicPlaying(ok));
                  } else {
                    setMusicPausedByUser(true);
                    stopStoryMusic();
                    setMusicPlaying(false);
                  }
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#FDF4DC] border border-[#F2C964] text-xs sm:text-sm font-semibold text-[#143326] hover:bg-[#F3E7CF] inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Music className="w-3.5 h-3.5 text-[#A61C24] shrink-0" />
                <span>
                  {!soundEnabled
                    ? 'Spil julemusik'
                    : musicPlaying
                      ? 'Julemusik spiller · Pause'
                      : 'Spil julemusik'}
                </span>
                {soundEnabled && musicPlaying ? (
                  <Pause className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Play className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] leading-tight text-balance break-words">
              {displayTitle}
            </h1>

            {displayIntro && (
              <p className="text-base sm:text-[18px] leading-relaxed text-[#3A2E28] whitespace-pre-wrap break-words pt-1">
                {displayIntro}
              </p>
            )}
          </header>

          {storyBlocks.length > 0 ? (
            <div className="space-y-6">
              {storyBlocks.map((block) => (
                <div key={block.id} className="space-y-4">
                  {block.image && (
                    <figure className="overflow-hidden rounded-2xl">
                      <img
                        src={block.image}
                        alt={block.heading || 'Billede fra historien om Rudolfus'}
                        referrerPolicy="no-referrer"
                        className="w-full h-auto max-h-[540px] object-contain mx-auto rounded-2xl"
                      />
                    </figure>
                  )}
                  {block.heading && (
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#143326] leading-snug break-words pt-1">
                      {block.heading}
                    </h2>
                  )}
                  {block.text && (
                    <p className="text-base sm:text-[18px] leading-relaxed text-[#3A2E28] whitespace-pre-wrap break-words">
                      {block.text}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="pt-4 pb-2 text-center space-y-4">
              <JulehjerteMark className="w-10 h-10 mx-auto" />
              <h2 className="font-display text-2xl font-semibold text-[#143326]">
                Rudolfus’ historie er på vej
              </h2>
              <p className="text-base text-[#574942] max-w-md mx-auto leading-relaxed">
                {isAdminUnlocked
                  ? 'Tryk på knappen nedenfor for at skrive den søde historie om Rudolfus og indsætte billeder.'
                  : 'Drillenissen er lige ved at finde de sidste billeder og ord frem til sin lille julehistorie.'}
              </p>
              {(isAdminUnlocked || isOwnerOrAdmin) && (
                <button
                  type="button"
                  onClick={handleStartEditing}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] inline-flex items-center gap-2 cursor-pointer shadow-md"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Skriv historie og indsæt billeder</span>
                </button>
              )}
            </div>
          )}
          <div className="pt-4 border-t border-[#E4D9C8]/80">
            <button
              type="button"
              onClick={onStartCalendar ?? onBackToCalendar}
              className="w-full min-h-[58px] px-6 py-4 rounded-2xl bg-[#D6242C] text-[#FFFDF9] text-lg sm:text-xl font-display font-semibold hover:bg-[#B51A22] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 cursor-pointer shadow-lg"
            >
              <JulehjerteMark className="w-5 h-5 shrink-0" />
              <span>Start julekalenderen</span>
            </button>
          </div>
        </article>
      )}
    </section>
  );
}
