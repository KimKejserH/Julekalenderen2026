import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Edit3,
  KeyRound,
  Lock,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  CalendarBackupPlan,
  CalendarConfig,
  CalendarDoor,
  DoorProgress,
} from '../types/calendar';
import { importBackupPlan } from '../services/calendarService';

interface PlanViewProps {
  user: User;
  config: CalendarConfig;
  doors: CalendarDoor[];
  progressMap: Record<number, DoorProgress>;
  isAdminUnlocked: boolean;
  onRequestAdminUnlock: () => void;
  onEditDoor: (day: number) => void;
  onBackToCalendar: () => void;
}

const TASK_LABELS: Record<CalendarDoor['taskType'], string> = {
  riddle: 'Gåde',
  quiz: 'Quiz',
  word_order: 'Ord-puslespil',
  fill_blank: 'Udfyld ordet',
  anagram: 'Bogstav-rod',
  true_false: 'Sandt eller falsk',
  hunt: 'Skattejagt',
  kindness: 'Hygge-opgave',
  guess_sound: 'Gæt en lyd',
  text_images: 'Tekst & billeder',
};

export function PlanView({
  user,
  config,
  doors,
  progressMap,
  isAdminUnlocked,
  onRequestAdminUnlock,
  onEditDoor,
  onBackToCalendar,
}: PlanViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const solvedCount = doors.filter((d) => progressMap[d.day]?.solved).length;

  const handleExportPlan = () => {
    const payload: CalendarBackupPlan = {
      version: 1,
      exportedAt: new Date().toISOString(),
      config: {
        title: config.title,
        subtitle: config.subtitle,
        recipientName: config.recipientName,
        helperName: config.helperName,
        doorsHeading: config.doorsHeading ?? '',
        doorsSubheading: config.doorsSubheading ?? '',
        heroImage: config.heroImage ?? '',
        defaultGiftImage: config.defaultGiftImage ?? '',
        defaultRavenImage: config.defaultRavenImage ?? '',
        defaultCorrectImage: config.defaultCorrectImage ?? '',
        defaultWrongImage: config.defaultWrongImage ?? '',
        dailyLockMode: config.dailyLockMode,
        allowedEmails: config.allowedEmails,
      },
      doors: doors.map(({ ownerUid: _o, allowedEmails: _a, updatedAt: _u, ...rest }) => rest),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'julekalender-plan-2026.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMessage('Planen er downloadet som julekalender-plan-2026.json.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as CalendarBackupPlan;
      if (!parsed || !Array.isArray(parsed.doors) || !parsed.config) {
        setStatusMessage('Ugyldig JSON-fil: Mangler config eller doors.');
        return;
      }
      await importBackupPlan(parsed, user, config);
      setStatusMessage('Planen er importeret og gemt i Firebase-databasen!');
    } catch {
      setStatusMessage('Kunne ikke læse JSON-filen. Tjek formatet.');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-safe py-6 sm:py-8 space-y-6 overflow-x-clip text-[#221A17]">
      {/* Header row */}
      <div className="bg-[#FFFDF9] border-2 border-[#F2C964]/75 rounded-3xl p-5 sm:p-7 flex flex-col md:flex-row md:items-end justify-between gap-4 shadow-lg">
        <div className="space-y-2 min-w-0">
          <button
            type="button"
            onClick={onBackToCalendar}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#C91D24] hover:underline min-h-[44px] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Tilbage til julekalenderen</span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] text-balance break-words">
            December-plan & Backup
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-[#6B5A50]">
            <span className="font-mono-tabular font-semibold text-[#143326]">
              {doors.length}/24 låger klar
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{solvedCount} fundet</span>
            <span aria-hidden="true">·</span>
            <span>Gemmes live i Firebase Firestore</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isAdminUnlocked ? (
            <button
              type="button"
              onClick={onRequestAdminUnlock}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-sm font-semibold hover:bg-[#B51A22] flex items-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>Lås gemmesteder op (jul2026)</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleExportPlan}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-[#221A17] text-sm font-semibold hover:border-[#C6923A] flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Eksporter JSON</span>
              </button>

              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D6242C] text-white text-sm font-semibold hover:bg-[#B51A22] disabled:opacity-60 flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>{importing ? 'Importerer...' : 'Importer JSON'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className="text-base text-[#143326] bg-[#FDF4DC] border-2 border-[#F2C964] rounded-xl px-4 py-3 break-words shadow-sm">
          {statusMessage}
        </div>
      )}

      {!isAdminUnlocked && (
        <div className="bg-[#FFFDF9] border border-[#E4D9C8] rounded-2xl p-5 flex items-start gap-3">
          <Lock className="w-5 h-5 text-[#A61C24] shrink-0 mt-0.5" />
          <p className="text-base text-[#574942] leading-relaxed">
            Hemmelige gave-gemmesteder og eksport er skjult, så {config.recipientName} ikke ved et uheld ser svarene. Indtast admin-koden i Nisseværkstedet for at se og redigere hele planen.
          </p>
        </div>
      )}

      {/* 24-day Planning Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {doors.map((door) => {
          const solved = Boolean(progressMap[door.day]?.solved);
          return (
            <article
              key={door.day}
              className="min-w-0 bg-[#FFFDF9] border border-[#E4D9C8] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6B5A50]">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-semibold text-[#A61C24]">
                      {door.day}. dec
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{TASK_LABELS[door.taskType]}</span>
                  </div>
                  {solved && (
                    <span className="inline-flex items-center gap-1 text-[#143326] font-semibold">
                      <Check className="w-4 h-4" />
                      Fundet
                    </span>
                  )}
                </div>

                <h2 className="font-display text-xl font-semibold text-[#143326] break-words">
                  {door.title}
                </h2>

                <p className="text-sm leading-relaxed text-[#574942] line-clamp-3 whitespace-pre-wrap break-words">
                  {door.taskType === 'text_images'
                    ? door.nisseMessage || door.prompt || door.giftNote || 'Ren tekst- og billedlåge'
                    : door.prompt}
                </p>
              </div>

              <div className="pt-3 border-t border-[#E4D9C8] flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 text-sm">
                  {door.taskType === 'text_images' ? (
                    <span className="text-[#6B5A50] block truncate">Ingen opgave (tekst & billeder)</span>
                  ) : isAdminUnlocked ? (
                    <span className="text-[#143326] font-medium block truncate">
                      Gemmested: {door.hidingSpot}
                    </span>
                  ) : (
                    <span className="text-[#8E7D72]">Gemmested skjult</span>
                  )}
                </div>

                {isAdminUnlocked && (
                  <button
                    type="button"
                    onClick={() => onEditDoor(door.day)}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg bg-[#F8F4EC] border border-[#E4D9C8] text-sm font-semibold text-[#143326] hover:border-[#A61C24] flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Redigér</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
