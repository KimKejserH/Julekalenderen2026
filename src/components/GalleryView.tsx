import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Images,
  KeyRound,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CalendarConfig,
  CalendarDoor,
  DoorBlock,
  DoorProgress,
  GalleryItem,
  StoryBlock,
} from '../types/calendar';
import { DEFAULT_FORKERT_IMG, DEFAULT_RIGTIG_IMG } from '../data/defaultDoors';
import { deleteGalleryItem } from '../services/calendarService';
import { JulehjerteMark } from './DanishDecor';

interface GalleryDisplayItem {
  id: string;
  image: string;
  caption: string;
  legacyItemId?: string;
}

interface GalleryViewProps {
  config: CalendarConfig;
  doors: CalendarDoor[];
  doorBlocks: DoorBlock[];
  storyBlocks: StoryBlock[];
  galleryItems: GalleryItem[];
  progressMap: Record<number, DoorProgress>;
  currentVisibleDoorDay: number;
  isLocked: boolean;
  isAdminUnlocked: boolean;
  isOwnerOrAdmin: boolean;
  onOpenWorkshop?: () => void;
  onRequestAdminUnlockForGallery: () => void;
  onBackToCalendar: () => void;
}

export function GalleryView({
  config,
  doors,
  doorBlocks,
  storyBlocks,
  galleryItems,
  progressMap,
  currentVisibleDoorDay,
  isLocked,
  isAdminUnlocked,
  isOwnerOrAdmin,
  onOpenWorkshop,
  onRequestAdminUnlockForGallery,
  onBackToCalendar,
}: GalleryViewProps) {
  const touchStartXRef = useRef<number | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const displayItems = useMemo<GalleryDisplayItem[]>(() => {
    if (isLocked) return [];

    const items: GalleryDisplayItem[] = [];
    const seenImages = new Set<string>();
    const stockDefaultImages = new Set<string>([
      DEFAULT_RIGTIG_IMG,
      DEFAULT_FORKERT_IMG,
    ]);

    const addImage = (
      id: string,
      rawImage: string | undefined,
      caption: string,
      options?: { allowStockDefault?: boolean; legacyItemId?: string }
    ) => {
      const clean = (rawImage ?? '').trim();
      if (!clean) return;
      if (!options?.allowStockDefault && stockDefaultImages.has(clean)) return;
      if (seenImages.has(clean)) return;
      seenImages.add(clean);
      items.push({
        id,
        image: clean,
        caption,
        legacyItemId: options?.legacyItemId,
      });
    };

    // 1. Frontpage hero image (if uploaded/custom)
    addImage('config-hero', config.heroImage, 'Forsidebillede');

    // 2. Story blocks in order
    const sortedStory = [...storyBlocks].sort((a, b) => a.order - b.order);
    sortedStory.forEach((block, idx) => {
      addImage(
        `story-${block.id || idx}`,
        block.image,
        block.heading.trim()
          ? `Historien · ${block.heading.trim()}`
          : 'Historien om Rudolfus'
      );
    });

    // 3. Doors 1-24 in chronological order
    const sortedDoors = [...doors].sort((a, b) => a.day - b.day);
    sortedDoors.forEach((door) => {
      if (!isAdminUnlocked && door.day > currentVisibleDoorDay) {
        return;
      }

      const baseLabel = `Låge ${door.day} · ${door.title}`;
      if (door.taskType === 'text_images') {
        const blocksForDoor = doorBlocks
          .filter((b) => b.day === door.day)
          .sort((a, b) => a.order - b.order);
        blocksForDoor.forEach((block, idx) => {
          addImage(
            `door-${door.day}-block-${block.id || idx}`,
            block.image,
            block.heading.trim()
              ? `Låge ${door.day} · ${block.heading.trim()}`
              : baseLabel
          );
        });
        addImage(`door-${door.day}-nisse`, door.nisseImage, baseLabel);
        addImage(`door-${door.day}-task`, door.taskImage, baseLabel);
        addImage(`door-${door.day}-reveal`, door.revealImage, baseLabel);
        addImage(`door-${door.day}-correct`, door.correctImage, baseLabel);
        addImage(`door-${door.day}-wrong`, door.wrongImage, baseLabel);
        return;
      }

      addImage(`door-${door.day}-nisse`, door.nisseImage, `${baseLabel} (Hilsen)`);
      addImage(`door-${door.day}-task`, door.taskImage, `${baseLabel} (Opgave)`);

      const canShowRevealAndFeedback =
        isAdminUnlocked ||
        door.day < currentVisibleDoorDay ||
        Boolean(progressMap[door.day]?.solved);

      if (canShowRevealAndFeedback) {
        addImage(
          `door-${door.day}-reveal`,
          door.revealImage,
          `${baseLabel} (Gave & gemmested)`
        );
        addImage(`door-${door.day}-correct`, door.correctImage, baseLabel);
        addImage(`door-${door.day}-wrong`, door.wrongImage, baseLabel);
      }
    });

    // 4. General calendar images (if uploaded/custom)
    addImage(
      'config-default-gift',
      config.defaultGiftImage,
      'Standard gavebillede'
    );
    addImage(
      'config-default-raven',
      config.defaultRavenImage,
      `${config.helperName || 'Raven'}s hjælpebillede`
    );
    addImage(
      'config-default-correct',
      config.defaultCorrectImage,
      'Standard rigtigt gættet-billede'
    );
    addImage(
      'config-default-wrong',
      config.defaultWrongImage,
      'Standard forkert gæt-billede'
    );

    // 5. Any previously stored manual gallery items (deduplicated)
    const sortedLegacy = [...galleryItems].sort((a, b) => a.order - b.order);
    sortedLegacy.forEach((item) => {
      addImage(
        `legacy-${item.id}`,
        item.image,
        item.caption.trim() || 'Julebillede',
        { allowStockDefault: true, legacyItemId: item.id }
      );
    });

    return items;
  }, [
    isLocked,
    config,
    storyBlocks,
    doors,
    doorBlocks,
    galleryItems,
    isAdminUnlocked,
    currentVisibleDoorDay,
    progressMap,
  ]);

  // Clamp or close lightbox if items change
  useEffect(() => {
    if (lightboxIndex === null) return;
    if (displayItems.length === 0) {
      setLightboxIndex(null);
    } else if (lightboxIndex >= displayItems.length) {
      setLightboxIndex(displayItems.length - 1);
    }
  }, [displayItems.length, lightboxIndex]);

  // Keyboard navigation in slideshow
  useEffect(() => {
    if (lightboxIndex === null || displayItems.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev + 1) % displayItems.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev - 1 + displayItems.length) % displayItems.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, displayItems.length]);

  const handleDeleteLegacyItem = async (itemId: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteGalleryItem(itemId);
      setNotice('Det tidligere galleri-billede er fjernet.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kunne ikke slette billedet.'
      );
    }
  };

  const goPrev = () => {
    if (displayItems.length === 0) return;
    setLightboxIndex((prev) =>
      prev === null ? 0 : (prev - 1 + displayItems.length) % displayItems.length
    );
  };

  const goNext = () => {
    if (displayItems.length === 0) return;
    setLightboxIndex((prev) =>
      prev === null ? 0 : (prev + 1) % displayItems.length
    );
  };

  const activeSlide =
    lightboxIndex !== null && displayItems[lightboxIndex]
      ? displayItems[lightboxIndex]
      : null;

  return (
    <section className="max-w-6xl mx-auto px-safe py-6 sm:py-8 space-y-6 overflow-x-clip text-[#221A17]">
      {/* Header Card */}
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

          {(isAdminUnlocked || isOwnerOrAdmin) && (
            <button
              type="button"
              onClick={() => {
                if (!isAdminUnlocked) {
                  onRequestAdminUnlockForGallery();
                } else {
                  onOpenWorkshop?.();
                }
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] inline-flex items-center gap-2 cursor-pointer"
            >
              {isAdminUnlocked ? (
                <>
                  <Edit3 className="w-4 h-4 shrink-0" />
                  <span>Redigér låger & billeder</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>Åbn galleri (Nisseværksted)</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
          <Images className="w-4 h-4 shrink-0" />
          <span>Julegalleri</span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-1">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] leading-tight">
              Galleri
            </h1>
            {!isLocked && (
              <p className="text-sm sm:text-base text-[#574942]">
                Alle billeder fra lågerne, historien og forsiden samles automatisk her.
              </p>
            )}
          </div>
          {isLocked ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#64748B]">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Låst indtil 20. december</span>
            </span>
          ) : (
            displayItems.length > 0 && (
              <span className="text-sm font-medium text-[#6B5A50]">
                {displayItems.length}{' '}
                {displayItems.length === 1 ? 'billede' : 'billeder'} · Tryk på et
                billede for slideshow
              </span>
            )
          )}
        </div>
      </div>

      {isLocked ? (
        <div className="bg-gradient-to-br from-[#64748B] via-[#475569] to-[#334155] text-[#F1F5F9] border-2 border-[#CBD5E1]/50 rounded-3xl p-6 sm:p-10 text-center space-y-5 shadow-xl">
          <div className="w-16 h-16 mx-auto rounded-full border-2 border-[#CBD5E1]/60 bg-black/20 flex items-center justify-center">
            <Lock className="w-8 h-8 text-[#F8FAFC]" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFDF9]">
              Galleriet åbner den 20. december
            </h2>
            <p className="text-base text-[#E2E8F0] max-w-md mx-auto leading-relaxed">
              Drillenissen holder alle julebillederne hemmelige lidt endnu. Kom tilbage den 20. december – eller log ind i Nisseværkstedet.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToCalendar}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#FFFDF9] text-[#221A17] text-base font-semibold hover:bg-[#F8F4EC] inline-flex items-center gap-2 cursor-pointer shadow-md"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Tilbage til julekalenderen</span>
            </button>
            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={onRequestAdminUnlockForGallery}
                className="min-h-[48px] px-5 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] border border-[#F2C964]/70 text-base font-semibold hover:bg-[#1E4635] inline-flex items-center gap-2 cursor-pointer shadow-md"
              >
                <KeyRound className="w-5 h-5" />
                <span>Log ind i Nisseværkstedet</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {notice && (
            <div className="flex items-center gap-2 text-base font-medium text-[#143326] bg-[#FDF4DC] border-2 border-[#F2C964] rounded-2xl px-4 py-3 shadow-sm">
              <Check className="w-5 h-5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 text-base font-medium text-[#A61C24] bg-[#FFFDF9] border-2 border-[#A61C24]/45 rounded-2xl px-4 py-3 shadow-sm break-words"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Gallery Mesh */}
          {displayItems.length > 0 ? (
            <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-4 sm:p-6 shadow-xl">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                {displayItems.map((item, idx) => (
                  <div key={item.id} className="flex flex-col gap-2 min-w-0">
                    <div className="relative group rounded-2xl overflow-hidden border-2 border-[#F2C964]/70 bg-[#FAF4E8] shadow-sm flex flex-col">
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        aria-label={
                          item.caption
                            ? `Åbn billede ${idx + 1}: ${item.caption}`
                            : `Åbn billede ${idx + 1} i slideshow`
                        }
                        className="w-full text-left block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D6242C]"
                      >
                        <span className="w-full aspect-[4/5] flex items-center justify-center overflow-hidden bg-[#FAF4E8]">
                          <img
                            src={item.image}
                            alt={item.caption || `Galleri-billede ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="h-full w-auto max-w-none shrink-0 transition-transform duration-200 group-hover:scale-105"
                          />
                        </span>
                        {item.caption && (
                          <span className="block px-2.5 py-2 bg-[#FFFDF9] border-t border-[#F2C964]/45 text-xs sm:text-sm font-medium text-[#221A17] truncate">
                            {item.caption}
                          </span>
                        )}
                      </button>

                      {isAdminUnlocked && item.legacyItemId && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteLegacyItem(item.legacyItemId!)}
                          aria-label={`Fjern gammelt galleribillede ${idx + 1}`}
                          title="Fjern manuelt uploadet galleribillede"
                          className="absolute top-2 right-2 min-h-[36px] min-w-[36px] rounded-xl bg-[#A61C24] text-white border border-white/40 shadow-md flex items-center justify-center hover:bg-[#8C151C] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-6 sm:p-10 text-center space-y-4 shadow-xl">
              <JulehjerteMark className="w-10 h-10 mx-auto" />
              <h2 className="font-display text-2xl font-semibold text-[#143326]">
                Ingen uploadede billeder i galleriet endnu
              </h2>
              <p className="text-base text-[#574942] max-w-md mx-auto leading-relaxed">
                {isAdminUnlocked || isOwnerOrAdmin
                  ? 'Billeder, du uploader på lågerne, i historien eller på forsiden, bliver automatisk vist her.'
                  : 'Her kommer alle de hyggelige julebilleder fra lågerne og historien, når de åbner.'}
              </p>
              {(isAdminUnlocked || isOwnerOrAdmin) && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isAdminUnlocked) {
                      onRequestAdminUnlockForGallery();
                    } else {
                      onOpenWorkshop?.();
                    }
                  }}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] inline-flex items-center gap-2 cursor-pointer shadow-md"
                >
                  <Edit3 className="w-5 h-5" />
                  <span>Redigér låger i Nisseværkstedet</span>
                </button>
              )}
            </div>
          )}

          {/* Fullscreen Slideshow Lightbox */}
          {activeSlide && lightboxIndex !== null && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Galleri slideshow"
              className="fixed inset-0 z-50 bg-[#091A30]/95 backdrop-blur-sm flex flex-col justify-between p-3 sm:p-6 overflow-hidden"
              onClick={() => setLightboxIndex(null)}
              onTouchStart={(e) => {
                touchStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startX = touchStartXRef.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                touchStartXRef.current = null;
                if (startX === null || endX === null) return;
                const delta = endX - startX;
                if (Math.abs(delta) > 45) {
                  if (delta < 0) goNext();
                  else goPrev();
                }
              }}
            >
              {/* Top bar */}
              <div
                className="flex items-center justify-between gap-3 text-[#FFFDF9] shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="min-w-0 flex items-center gap-3">
                  <span className="font-mono-tabular text-sm sm:text-base font-semibold px-3 py-1 rounded-full bg-white/15 border border-white/25 shrink-0">
                    {lightboxIndex + 1} / {displayItems.length}
                  </span>
                  {activeSlide.caption && (
                    <span className="text-sm sm:text-base text-[#F3E7CF] truncate">
                      {activeSlide.caption}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Luk slideshow"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 border border-white/25 text-[#FFFDF9] hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Main Slide + Prev/Next arrows */}
              <div
                className="relative flex-1 min-h-0 flex items-center justify-center gap-2 sm:gap-4 py-3"
                onClick={(e) => e.stopPropagation()}
              >
                {displayItems.length > 1 && (
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Forrige billede"
                    className="min-h-[48px] min-w-[44px] sm:min-w-[52px] rounded-2xl bg-white/15 border border-white/25 text-[#FFFDF9] hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                )}

                <div className="flex-1 min-w-0 h-full flex flex-col items-center justify-center">
                  <img
                    src={activeSlide.image}
                    alt={activeSlide.caption || `Billede ${lightboxIndex + 1}`}
                    referrerPolicy="no-referrer"
                    className="max-h-[70dvh] max-w-full w-auto h-auto object-contain rounded-2xl shadow-2xl select-none"
                  />
                  {activeSlide.caption && (
                    <p className="mt-2.5 text-center text-sm sm:text-base text-[#FFFDF9] max-w-xl break-words">
                      {activeSlide.caption}
                    </p>
                  )}
                </div>

                {displayItems.length > 1 && (
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Næste billede"
                    className="min-h-[48px] min-w-[44px] sm:min-w-[52px] rounded-2xl bg-white/15 border border-white/25 text-[#FFFDF9] hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                )}
              </div>

              {/* Thumbnail Strip */}
              {displayItems.length > 1 && (
                <div
                  className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto py-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {displayItems.map((thumb, idx) => {
                    const active = idx === lightboxIndex;
                    return (
                      <button
                        key={thumb.id}
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        aria-label={`Vis billede ${idx + 1}`}
                        className={`w-14 h-14 rounded-xl overflow-hidden bg-[#091A30] shrink-0 transition-transform cursor-pointer ${
                          active
                            ? 'border-2 border-[#F2C964] scale-105 shadow-md'
                            : 'border border-white/25 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <span className="w-full h-full flex items-center justify-center overflow-hidden">
                          <img
                            src={thumb.image}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-full w-auto max-w-none shrink-0"
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
