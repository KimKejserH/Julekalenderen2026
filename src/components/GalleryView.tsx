import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Images,
  KeyRound,
  Link2,
  Lock,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { CalendarConfig, GalleryItem } from '../types/calendar';
import {
  addGalleryItems,
  deleteGalleryItem,
  updateGalleryItemCaption,
} from '../services/calendarService';
import { compressImageFile } from '../utils/imageHelper';
import { JulehjerteMark } from './DanishDecor';

interface GalleryViewProps {
  config: CalendarConfig;
  galleryItems: GalleryItem[];
  isLocked: boolean;
  isAdminUnlocked: boolean;
  isOwnerOrAdmin: boolean;
  autoOpenUploader?: boolean;
  onAutoOpenConsumed?: () => void;
  onRequestAdminUnlockForGallery: () => void;
  onBackToCalendar: () => void;
}

export function GalleryView({
  config,
  galleryItems,
  isLocked,
  isAdminUnlocked,
  isOwnerOrAdmin,
  autoOpenUploader = false,
  onAutoOpenConsumed,
  onRequestAdminUnlockForGallery,
  onBackToCalendar,
}: GalleryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const [managing, setManaging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    if (autoOpenUploader && isAdminUnlocked) {
      setManaging(true);
      onAutoOpenConsumed?.();
    }
  }, [autoOpenUploader, isAdminUnlocked, onAutoOpenConsumed]);

  useEffect(() => {
    const nextDrafts: Record<string, string> = {};
    galleryItems.forEach((item) => {
      nextDrafts[item.id] = item.caption;
    });
    setCaptionDrafts(nextDrafts);
  }, [galleryItems]);

  // Clamp or close lightbox if items are removed
  useEffect(() => {
    if (lightboxIndex === null) return;
    if (galleryItems.length === 0) {
      setLightboxIndex(null);
    } else if (lightboxIndex >= galleryItems.length) {
      setLightboxIndex(galleryItems.length - 1);
    }
  }, [galleryItems.length, lightboxIndex]);

  // Keyboard navigation in slideshow
  useEffect(() => {
    if (lightboxIndex === null || galleryItems.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev + 1) % galleryItems.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev - 1 + galleryItems.length) % galleryItems.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, galleryItems.length]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    setUploading(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const compressedItems: Array<{ image: string; caption: string }> = [];
      for (const file of files) {
        const dataUrl = await compressImageFile(file);
        compressedItems.push({ image: dataUrl, caption: '' });
      }

      const maxOrder = galleryItems.reduce(
        (max, item) => Math.max(max, item.order),
        -1
      );
      let nextOrder = maxOrder + 1;

      // Upload in chunks of 5 to stay well under Firestore single-batch limits
      for (let i = 0; i < compressedItems.length; i += 5) {
        const chunk = compressedItems.slice(i, i + 5);
        await addGalleryItems({
          config,
          items: chunk,
          startOrder: nextOrder,
        });
        nextOrder += chunk.length;
      }

      setNotice(
        compressedItems.length === 1
          ? '1 billede er uploadet til galleriet!'
          : `${compressedItems.length} billeder er uploadet til galleriet!`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Kunne ikke uploade billederne. Prøv igen.'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (
      !trimmed.startsWith('https://') &&
      !trimmed.startsWith('http://') &&
      !trimmed.startsWith('/')
    ) {
      setErrorMsg('Billed-linket skal starte med https:// eller http://');
      return;
    }

    setUploading(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const maxOrder = galleryItems.reduce(
        (max, item) => Math.max(max, item.order),
        -1
      );
      await addGalleryItems({
        config,
        items: [{ image: trimmed, caption: '' }],
        startOrder: maxOrder + 1,
      });
      setUrlInput('');
      setNotice('Billedet er tilføjet til galleriet!');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kunne ikke gemme billedet.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSaveCaption = async (item: GalleryItem) => {
    const nextCaption = captionDrafts[item.id] ?? '';
    if (nextCaption.trim() === item.caption.trim()) return;
    setErrorMsg(null);
    try {
      await updateGalleryItemCaption(item, nextCaption);
      setNotice('Billedtekst er gemt.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kunne ikke gemme billedteksten.'
      );
    }
  };

  const handleDelete = async (itemId: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteGalleryItem(itemId);
      setNotice('Billedet er fjernet fra galleriet.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kunne ikke slette billedet.'
      );
    }
  };

  const goPrev = () => {
    if (galleryItems.length === 0) return;
    setLightboxIndex((prev) =>
      prev === null ? 0 : (prev - 1 + galleryItems.length) % galleryItems.length
    );
  };

  const goNext = () => {
    if (galleryItems.length === 0) return;
    setLightboxIndex((prev) =>
      prev === null ? 0 : (prev + 1) % galleryItems.length
    );
  };

  const activeSlide =
    lightboxIndex !== null && galleryItems[lightboxIndex]
      ? galleryItems[lightboxIndex]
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
                  setManaging((prev) => !prev);
                }
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] inline-flex items-center gap-2 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>
                {!isAdminUnlocked
                  ? 'Upload billeder (Nisseværksted)'
                  : managing
                    ? 'Færdig med redigering'
                    : 'Upload & administrér billeder'}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
          <Images className="w-4 h-4 shrink-0" />
          <span>Julegalleri</span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] leading-tight">
            Galleri
          </h1>
          {isLocked ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#64748B]">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Låst indtil 20. december</span>
            </span>
          ) : (
            galleryItems.length > 0 && (
              <span className="text-sm font-medium text-[#6B5A50]">
                {galleryItems.length}{' '}
                {galleryItems.length === 1 ? 'billede' : 'billeder'} · Tryk på et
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

      {/* Upload & Manage Panel (visible for unlocked admin) */}
      {isAdminUnlocked && managing && (
        <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#143326]">
                Upload billeder til galleriet
              </h2>
              <p className="text-sm text-[#574942] mt-0.5">
                Du kan vælge ét eller flere billeder på én gang fra telefon eller computer.
              </p>
            </div>

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer shadow-md"
            >
              <ImagePlus className="w-5 h-5 shrink-0" />
              <span>{uploading ? 'Uploader...' : 'Vælg billeder og upload'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
            />
          </div>

          <form onSubmit={handleAddUrl} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <div className="relative flex-1 min-w-0">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Eller indsæt et billed-link (https://...)"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
              />
            </div>
            <button
              type="submit"
              disabled={uploading || !urlInput.trim()}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Link2 className="w-4 h-4" />
              <span>Tilføj link</span>
            </button>
          </form>
        </div>
      )}

      {/* Gallery Mesh */}
      {galleryItems.length > 0 ? (
        <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-4 sm:p-6 shadow-xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
            {galleryItems.map((item, idx) => (
              <div key={item.id} className="flex flex-col gap-2 min-w-0">
                <div className="relative group aspect-square rounded-2xl overflow-hidden border-2 border-[#F2C964]/70 bg-[#FAF4E8] shadow-sm">
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    aria-label={
                      item.caption
                        ? `Åbn billede ${idx + 1}: ${item.caption}`
                        : `Åbn billede ${idx + 1} i slideshow`
                    }
                    className="w-full h-full block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D6242C]"
                  >
                    <img
                      src={item.image}
                      alt={item.caption || `Galleri-billede ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    {item.caption && (
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2.5 py-2 text-left">
                        <span className="block text-xs sm:text-sm font-medium text-[#FFFDF9] truncate">
                          {item.caption}
                        </span>
                      </div>
                    )}
                  </button>

                  {isAdminUnlocked && managing && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      aria-label={`Slet billede ${idx + 1}`}
                      className="absolute top-2 right-2 min-h-[38px] min-w-[38px] rounded-xl bg-[#A61C24] text-white border border-white/40 shadow-md flex items-center justify-center hover:bg-[#8C151C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {isAdminUnlocked && managing && (
                  <input
                    type="text"
                    maxLength={200}
                    value={captionDrafts[item.id] ?? ''}
                    placeholder="Valgfri billedtekst..."
                    onChange={(e) =>
                      setCaptionDrafts((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    onBlur={() => void handleSaveCaption(item)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-sm text-[#221A17]"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-6 sm:p-10 text-center space-y-4 shadow-xl">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <h2 className="font-display text-2xl font-semibold text-[#143326]">
            Ingen billeder i galleriet endnu
          </h2>
          <p className="text-base text-[#574942] max-w-md mx-auto leading-relaxed">
            {isAdminUnlocked || isOwnerOrAdmin
              ? 'Tryk på knappen nedenfor for at uploade dine første julebilleder til galleriet.'
              : 'Her kommer alle de hyggelige julebilleder, når Drillenissen har lagt dem ind.'}
          </p>
          {(isAdminUnlocked || isOwnerOrAdmin) && (
            <button
              type="button"
              onClick={() => {
                if (!isAdminUnlocked) {
                  onRequestAdminUnlockForGallery();
                } else {
                  setManaging(true);
                }
              }}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] inline-flex items-center gap-2 cursor-pointer shadow-md"
            >
              <ImagePlus className="w-5 h-5" />
              <span>Upload billeder til galleriet</span>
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
                {lightboxIndex + 1} / {galleryItems.length}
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
            {galleryItems.length > 1 && (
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

            {galleryItems.length > 1 && (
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
          {galleryItems.length > 1 && (
            <div
              className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto py-1 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {galleryItems.map((thumb, idx) => {
                const active = idx === lightboxIndex;
                return (
                  <button
                    key={thumb.id}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    aria-label={`Vis billede ${idx + 1}`}
                    className={`w-14 h-14 rounded-xl overflow-hidden shrink-0 transition-transform cursor-pointer ${
                      active
                        ? 'border-2 border-[#F2C964] scale-105 shadow-md'
                        : 'border border-white/25 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={thumb.image}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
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
