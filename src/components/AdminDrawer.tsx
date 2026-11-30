import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Image as ImageIcon,
  LogOut,
  RotateCcw,
  Save,
  Settings,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CalendarConfig,
  CalendarDoor,
  DailyLockMode,
  TaskType,
} from '../types/calendar';
import {
  saveCalendarConfig,
  saveCalendarDoor,
  resetAllProgress,
} from '../services/calendarService';
import { ImageFieldEditor } from './ImageFieldEditor';

const DEFAULT_HERO_IMG = '/src/assets/images/hero_drillenisse_1795881068539.jpg';
const DEFAULT_GIFT_IMG = '/src/assets/images/gift_reveal_box_1795881069943.jpg';
const DEFAULT_RAVEN_IMG = '/src/assets/images/raven_helper_nisse_1795881069748.jpg';

export type AdminTab = 'doors' | 'content' | 'settings';

interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
  onLogoutAdmin: () => void;
  config: CalendarConfig;
  doors: CalendarDoor[];
  simulatedDay: number | null;
  onChangeSimulatedDay: (day: number | null) => void;
  initialDayToEdit?: number;
  initialTab?: AdminTab;
  onNavigateToPlan: () => void;
  onResetTestSandbox?: () => void;
}

export function AdminDrawer({
  open,
  onClose,
  onLogoutAdmin,
  config,
  doors,
  simulatedDay,
  onChangeSimulatedDay,
  initialDayToEdit = 1,
  initialTab = 'doors',
  onNavigateToPlan,
  onResetTestSandbox,
}: AdminDrawerProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [selectedDay, setSelectedDay] = useState<number>(initialDayToEdit);

  // Door form state
  const [title, setTitle] = useState('');
  const [nisseMessage, setNisseMessage] = useState('');
  const [taskType, setTaskType] = useState<TaskType>('riddle');
  const [prompt, setPrompt] = useState('');
  const [acceptedAnswersText, setAcceptedAnswersText] = useState('');
  const [quizOptionsText, setQuizOptionsText] = useState('');
  const [correctOptionIndex, setCorrectOptionIndex] = useState(0);
  const [hint, setHint] = useState('');
  const [ravenTask, setRavenTask] = useState('');
  const [ravenButtonLabel, setRavenButtonLabel] = useState('');
  const [hidingSpot, setHidingSpot] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [taskImage, setTaskImage] = useState('');
  const [revealImage, setRevealImage] = useState('');

  // Global content & images form state
  const [cfgTitle, setCfgTitle] = useState(config.title);
  const [cfgSubtitle, setCfgSubtitle] = useState(config.subtitle);
  const [cfgRecipient, setCfgRecipient] = useState(config.recipientName);
  const [cfgHelper, setCfgHelper] = useState(config.helperName);
  const [cfgDoorsHeading, setCfgDoorsHeading] = useState(
    config.doorsHeading ?? 'December-lågerne'
  );
  const [cfgDoorsSubheading, setCfgDoorsSubheading] = useState(
    config.doorsSubheading ?? 'Tryk på en låge for at se dagens opgave'
  );
  const [cfgHeroImage, setCfgHeroImage] = useState(config.heroImage ?? '');
  const [cfgDefaultGiftImage, setCfgDefaultGiftImage] = useState(
    config.defaultGiftImage ?? ''
  );
  const [cfgDefaultRavenImage, setCfgDefaultRavenImage] = useState(
    config.defaultRavenImage ?? ''
  );

  // Settings & access state
  const [cfgLockMode, setCfgLockMode] = useState<DailyLockMode>(config.dailyLockMode);
  const [newEmail, setNewEmail] = useState('');
  const [allowedEmails, setAllowedEmails] = useState<string[]>(config.allowedEmails);

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setSelectedDay(initialDayToEdit);
  }, [initialDayToEdit, open]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSaveNotice(null);
    }
  }, [initialTab, open]);

  useEffect(() => {
    setCfgTitle(config.title);
    setCfgSubtitle(config.subtitle);
    setCfgRecipient(config.recipientName);
    setCfgHelper(config.helperName);
    setCfgDoorsHeading(config.doorsHeading ?? 'December-lågerne');
    setCfgDoorsSubheading(
      config.doorsSubheading ?? 'Tryk på en låge for at se dagens opgave'
    );
    setCfgHeroImage(config.heroImage ?? '');
    setCfgDefaultGiftImage(config.defaultGiftImage ?? '');
    setCfgDefaultRavenImage(config.defaultRavenImage ?? '');
    setCfgLockMode(config.dailyLockMode);
    setAllowedEmails(config.allowedEmails);
  }, [config]);

  useEffect(() => {
    const found = doors.find((d) => d.day === selectedDay);
    if (!found) return;
    setTitle(found.title);
    setNisseMessage(found.nisseMessage);
    setTaskType(found.taskType);
    setPrompt(found.prompt);
    setAcceptedAnswersText(found.acceptedAnswers.join(', '));
    setQuizOptionsText(found.quizOptions.join('\n'));
    setCorrectOptionIndex(found.correctOptionIndex);
    setHint(found.hint);
    setRavenTask(found.ravenTask);
    setRavenButtonLabel(found.ravenButtonLabel);
    setHidingSpot(found.hidingSpot);
    setGiftNote(found.giftNote);
    setTaskImage(found.taskImage ?? '');
    setRevealImage(found.revealImage ?? '');
    setSaveNotice(null);
  }, [selectedDay, doors]);

  if (!open) return null;

  const handleSaveDoor = async (e: React.FormEvent) => {
    e.preventDefault();
    const current = doors.find((d) => d.day === selectedDay);
    if (!current) return;

    setSaving(true);
    setSaveNotice(null);
    try {
      const parsedAnswers = acceptedAnswersText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedOptions = quizOptionsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      await saveCalendarDoor({
        day: selectedDay,
        title,
        nisseMessage,
        taskType,
        prompt,
        acceptedAnswers: parsedAnswers,
        quizOptions: parsedOptions,
        correctOptionIndex: Math.min(
          Math.max(0, correctOptionIndex),
          Math.max(0, parsedOptions.length - 1)
        ),
        hint,
        ravenTask,
        ravenButtonLabel,
        hidingSpot,
        giftNote,
        taskImage,
        revealImage,
        ownerUid: current.ownerUid,
        allowedEmails: config.allowedEmails,
      });
      setSaveNotice(`Låge ${selectedDay} (tekster og billeder) er gemt i skyen!`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContentAndImages = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    try {
      await saveCalendarConfig(config, {
        title: cfgTitle,
        subtitle: cfgSubtitle,
        recipientName: cfgRecipient,
        helperName: cfgHelper,
        doorsHeading: cfgDoorsHeading,
        doorsSubheading: cfgDoorsSubheading,
        heroImage: cfgHeroImage,
        defaultGiftImage: cfgDefaultGiftImage,
        defaultRavenImage: cfgDefaultRavenImage,
      });
      setSaveNotice('Forsidetekster og billeder er gemt i skyen!');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    try {
      await saveCalendarConfig(config, {
        dailyLockMode: cfgLockMode,
        allowedEmails,
      });
      setSaveNotice('Regler og adgang er gemt!');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEmail = () => {
    const clean = newEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return;
    if (!allowedEmails.includes(clean)) {
      setAllowedEmails([...allowedEmails, clean].slice(0, 10));
    }
    setNewEmail('');
  };

  const handleRemoveEmail = (emailToRemove: string) => {
    if (emailToRemove.toLowerCase() === config.ownerEmail.toLowerCase()) return;
    setAllowedEmails(allowedEmails.filter((e) => e !== emailToRemove));
  };

  const handleResetProgress = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setSaving(true);
    try {
      onResetTestSandbox?.();
      await resetAllProgress();
      setConfirmReset(false);
      setSaveNotice('Alle løste låger (både test og gemt fremskridt) er nulstillet.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#143326]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full bg-[#FFFDF9] text-[#221A17] border-l border-[#E4D9C8] shadow-2xl flex flex-col overflow-x-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#E4D9C8] flex items-center justify-between gap-3 bg-[#143326] text-[#FFFDF9] shrink-0">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] sm:text-xs text-[#F3E7CF] truncate">
              Redigering & Test · Kode Jul2026
            </div>
            <h2
              id="admin-drawer-title"
              className="font-display text-lg sm:text-xl font-semibold truncate"
            >
              Nisseværksted
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLogoutAdmin}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#A61C24] text-white text-xs font-semibold hover:bg-[#8C151C] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Log ud</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Luk Nisseværksted"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-white/25 text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable area containing Simulator + Tabs + Active Form */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden pb-safe">
          {/* Test Simulator Bar */}
          <div className="px-4 sm:px-5 py-3.5 bg-[#F8F4EC] border-b border-[#E4D9C8] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#143326]">
                <Calendar className="w-4 h-4 text-[#A61C24] shrink-0" />
                <span>Test-tilstand (Dato-simulator)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToPlan();
                }}
                className="text-xs font-semibold text-[#A61C24] hover:underline min-h-[36px] cursor-pointer"
              >
                Åbn samlet /plan-oversigt
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <select
                aria-label="Simulér dato i december"
                value={simulatedDay === null ? 'real' : String(simulatedDay)}
                onChange={(e) => {
                  const val = e.target.value;
                  onChangeSimulatedDay(val === 'real' ? null : Number(val));
                }}
                className="w-full sm:flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm text-[#221A17]"
              >
                <option value="99">Test alle 24 låger (lås alle op)</option>
                <option value="real">Rigtig dansk tid (låst før 1. dec)</option>
                {Array.from({ length: 24 }, (_, idx) => idx + 1).map((d) => (
                  <option key={d} value={String(d)}>
                    Simulér {d}. december 2026
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleResetProgress}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                  confirmReset
                    ? 'bg-[#A61C24] text-white border-[#A61C24]'
                    : 'bg-[#FFFDF9] text-[#A61C24] border-[#E4D9C8] hover:border-[#A61C24]'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {confirmReset ? 'Tryk igen for at nulstille alle' : 'Nulstil test-fremskridt'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onChangeSimulatedDay(99);
                onClose();
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#143326] text-[#FFFDF9] text-xs font-semibold hover:bg-[#1E4635] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Test spillet som Mette (gå til kalender med alle 24 låger åbne)</span>
            </button>
          </div>

          {/* Navigation Tabs (wraps cleanly, zero horizontal scroll) */}
          <div className="px-4 sm:px-5 pt-2 border-b border-[#E4D9C8] flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('doors');
                setSaveNotice(null);
              }}
              className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'doors'
                  ? 'border-[#A61C24] text-[#A61C24]'
                  : 'border-transparent text-[#6B5A50] hover:text-[#221A17]'
              }`}
            >
              Låger 1–24
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('content');
                setSaveNotice(null);
              }}
              className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'content'
                  ? 'border-[#A61C24] text-[#A61C24]'
                  : 'border-transparent text-[#6B5A50] hover:text-[#221A17]'
              }`}
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>Forside & Billeder</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setSaveNotice(null);
              }}
              className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'settings'
                  ? 'border-[#A61C24] text-[#A61C24]'
                  : 'border-transparent text-[#6B5A50] hover:text-[#221A17]'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Regler & Adgang</span>
            </button>
          </div>

          {/* Form Content */}
          <div className="p-4 sm:p-5 space-y-5">
          {saveNotice && (
            <div className="flex items-center gap-2 text-sm font-medium text-[#143326] bg-[#F3E7CF]/70 border border-[#C6923A] rounded-xl px-4 py-3">
              <Check className="w-4 h-4 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          {activeTab === 'doors' && (
            <form onSubmit={handleSaveDoor} className="space-y-5">
              {/* Day Selector Grid */}
              <div>
                <div className="text-xs font-semibold text-[#6B5A50] mb-2">
                  Vælg låge at redigere
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((dayNum) => {
                    const active = selectedDay === dayNum;
                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() => setSelectedDay(dayNum)}
                        className={`min-h-[44px] rounded-xl font-mono-tabular text-sm font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#A61C24] text-white border-[#A61C24]'
                            : 'bg-[#F8F4EC] text-[#221A17] border-[#E4D9C8] hover:border-[#C6923A]'
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Titel på låge {selectedDay}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Opgavetype
                  </label>
                  <select
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value as TaskType)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                  >
                    <option value="riddle">Gåde med svarfelt</option>
                    <option value="quiz">Flervalgs-quiz</option>
                    <option value="hunt">Skattejagt i hjemmet</option>
                    <option value="kindness">Kærlig hygge-opgave</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#574942] mb-1">
                  Drillenissens hilsen
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={400}
                  value={nisseMessage}
                  onChange={(e) => setNisseMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#574942] mb-1">
                  Dagens opgave / spørgsmål
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                />
              </div>

              <ImageFieldEditor
                label={`Opgave-billede til låge ${selectedDay} (valgfrit)`}
                helperText="Vises sammen med dagens gåde eller skattejagt — f.eks. et billede af et drille-spor eller Raven."
                value={taskImage}
                onChange={setTaskImage}
              />

              {taskType === 'riddle' && (
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Godkendte svar (adskil med komma, f.eks. "juletræ, et juletræ")
                  </label>
                  <input
                    type="text"
                    value={acceptedAnswersText}
                    onChange={(e) => setAcceptedAnswersText(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                  />
                </div>
              )}

              {taskType === 'quiz' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#574942] mb-1">
                      Svarmuligheder (én pr. linje)
                    </label>
                    <textarea
                      rows={3}
                      value={quizOptionsText}
                      onChange={(e) => setQuizOptionsText(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#574942] mb-1">
                      Rigtigt valg (linje nr. fra 1)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={correctOptionIndex + 1}
                      onChange={(e) =>
                        setCorrectOptionIndex(Math.max(0, Number(e.target.value) - 1))
                      }
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#574942] mb-1">
                  Hjælpe-hint til selve opgaven (vises hvis de trykker på hint)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                />
              </div>

              {/* Raven helper */}
              <div className="bg-[#F3E7CF]/45 border border-[#C6923A]/50 rounded-2xl p-4 space-y-3">
                <div className="text-xs font-semibold text-[#7A5416]">
                  {config.helperName}s hjælpe-mission (3 år)
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Opgave til {config.helperName}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={ravenTask}
                    onChange={(e) => setRavenTask(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Knaptekst for {config.helperName}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={ravenButtonLabel}
                    onChange={(e) => setRavenButtonLabel(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8]"
                  />
                </div>
              </div>

              {/* Hiding spot reveal */}
              <div className="bg-[#143326]/5 border border-[#143326]/20 rounded-2xl p-4 space-y-3">
                <div className="text-xs font-semibold text-[#143326]">
                  Afsløring når opgaven er løst
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Ledetråd & gemmested (brug evt. "Ledetråd: ..." og på næste linje "Gemmested: ...")
                  </label>
                  <textarea
                    rows={3}
                    required
                    maxLength={400}
                    value={hidingSpot}
                    onChange={(e) => setHidingSpot(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Dagens gave / kærlig note (f.eks. "Dagens gave: Skrabejulekalender")
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8]"
                  />
                </div>

                <ImageFieldEditor
                  label={`Eget gave- eller gemmestedsbillede til låge ${selectedDay} (valgfrit)`}
                  helperText="Erstatter standard gavebilledet, når dagens opgave er løst."
                  value={revealImage}
                  fallbackPreviewSrc={cfgDefaultGiftImage || DEFAULT_GIFT_IMG}
                  onChange={setRevealImage}
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#A61C24] text-white text-sm font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Gemmer...' : `Gem låge ${selectedDay}`}</span>
              </button>
            </form>
          )}

          {activeTab === 'content' && (
            <form onSubmit={handleSaveContentAndImages} className="space-y-5">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Kalenderens hovedtitel
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={cfgTitle}
                    onChange={(e) => setCfgTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#574942] mb-1">
                    Undertitel / Nisse-historie på forsiden
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={240}
                    value={cfgSubtitle}
                    onChange={(e) => setCfgSubtitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#574942] mb-1">
                      Modtager (kone)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={cfgRecipient}
                      onChange={(e) => setCfgRecipient(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#574942] mb-1">
                      Hjælper (søn)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={cfgHelper}
                      onChange={(e) => setCfgHelper(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#574942] mb-1">
                      Overskrift over lågerne
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={cfgDoorsHeading}
                      onChange={(e) => setCfgDoorsHeading(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#574942] mb-1">
                      Hjælpetekst over lågerne
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={cfgDoorsSubheading}
                      onChange={(e) => setCfgDoorsSubheading(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <div className="text-xs font-semibold text-[#143326]">
                  Kalenderens billeder (upload fra telefon eller indsæt link)
                </div>

                <ImageFieldEditor
                  label="Forsidebillede (Hero)"
                  helperText="Vises øverst på kalenderen for Mette Mi og Raven."
                  value={cfgHeroImage}
                  fallbackPreviewSrc={DEFAULT_HERO_IMG}
                  onChange={setCfgHeroImage}
                />

                <ImageFieldEditor
                  label="Standard gave-afsløringsbillede"
                  helperText="Vises når en låge løses (medmindre lågen har sit eget billede)."
                  value={cfgDefaultGiftImage}
                  fallbackPreviewSrc={DEFAULT_GIFT_IMG}
                  onChange={setCfgDefaultGiftImage}
                />

                <ImageFieldEditor
                  label={`${cfgHelper || 'Raven'}s hjælpe-billede`}
                  helperText={`Lille billede i ${cfgHelper || 'Raven'}s hjælpe-hjørne inde i lågerne.`}
                  value={cfgDefaultRavenImage}
                  fallbackPreviewSrc={DEFAULT_RAVEN_IMG}
                  onChange={setCfgDefaultRavenImage}
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#A61C24] text-white text-sm font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Gemmer...' : 'Gem tekster og billeder'}</span>
              </button>
            </form>
          )}

          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#574942] mb-1">
                  Regel for daglige låger
                </label>
                <select
                  value={cfgLockMode}
                  onChange={(e) => setCfgLockMode(e.target.value as DailyLockMode)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8]"
                >
                  <option value="strict_daily">
                    Streng: Maks. 1 ny låge løst pr. kalenderdag (anbefalet)
                  </option>
                  <option value="catch_up">
                    Fleksibel: Kan indhente glemte dage til og med i dag
                  </option>
                </select>
              </div>

              {/* Allowed Google Emails */}
              <div className="bg-[#F8F4EC] border border-[#E4D9C8] rounded-2xl p-4 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#143326]">
                    Adgang til kalenderen (Google-konti)
                  </div>
                  <p className="text-xs text-[#574942] leading-relaxed">
                    Tilføj Mette Mis Google-email her, så hun kan logge ind fra Safari på sin iPhone og gemme hendes gaver i skyen.
                  </p>
                </div>

                <div className="flex gap-2">
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="mette.mi@gmail.com"
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8]"
                  />
                  <button
                    type="button"
                    onClick={handleAddEmail}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-white text-xs font-semibold hover:bg-[#1E4635] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Tilføj</span>
                  </button>
                </div>

                <ul className="divide-y divide-[#E4D9C8]">
                  {allowedEmails.map((em) => (
                    <li
                      key={em}
                      className="py-2 flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="truncate">{em}</span>
                      {em.toLowerCase() !== config.ownerEmail.toLowerCase() ? (
                        <button
                          type="button"
                          onClick={() => handleRemoveEmail(em)}
                          aria-label={`Fjern ${em}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#A61C24] hover:bg-[#A61C24]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-xs text-[#6B5A50]">Ejer</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Gemmer...' : 'Gem regler og adgang'}</span>
              </button>
            </form>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
