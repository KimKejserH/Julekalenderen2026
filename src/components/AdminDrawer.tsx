import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Copy,
  Image as ImageIcon,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Shuffle,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CalendarConfig,
  CalendarDoor,
  DailyLockMode,
  DoorBlock,
  TaskType,
} from '../types/calendar';
import {
  copyCalendarDoor,
  deleteDoorAudio,
  getDoorAudio,
  resetAllProgress,
  saveCalendarConfig,
  saveCalendarDoor,
  saveDoorAudio,
  saveDoorBlocks,
} from '../services/calendarService';
import {
  scrambleLettersDeterministically,
  scrambleWordsDeterministically,
  scrambleWordsThoroughly,
} from '../utils/dateLock';
import { DEFAULT_FORKERT_IMG, DEFAULT_RIGTIG_IMG } from '../data/defaultDoors';
import { AudioFieldEditor } from './AudioFieldEditor';
import { ImageFieldEditor } from './ImageFieldEditor';
import { invalidateDoorAudioCache } from '../utils/doorAudioCache';

const DEFAULT_HERO_IMG = '/src/assets/images/hero_drillenisse_1795881068539.jpg';
const DEFAULT_GIFT_IMG = '/src/assets/images/gift_reveal_box_1795881069943.jpg';
const DEFAULT_RAVEN_IMG = '/src/assets/images/raven_helper_nisse_1795881069748.jpg';

export type AdminTab = 'doors' | 'content' | 'settings';

interface DraftDoorBlock {
  id: string;
  heading: string;
  text: string;
  image: string;
}

function makeDoorBlockId(day: number): string {
  return `d${String(day).padStart(2, '0')}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function buildLegacyTextImageBlocks(door: CalendarDoor): DraftDoorBlock[] {
  const list: DraftDoorBlock[] = [];
  const pushIf = (suffix: string, text: string | undefined, image: string | undefined) => {
    const cleanText = (text ?? '').trim();
    const cleanImage = (image ?? '').trim();
    if (!cleanText && !cleanImage) return;
    list.push({
      id: `d${String(door.day).padStart(2, '0')}_legacy_${suffix}`,
      heading: '',
      text: cleanText,
      image: cleanImage,
    });
  };
  pushIf('1', door.nisseMessage, door.nisseImage);
  pushIf('2', door.prompt, door.taskImage);
  pushIf('3', door.giftNote, door.revealImage);
  if (door.correctImage && door.correctImage !== DEFAULT_RIGTIG_IMG) {
    pushIf('4', '', door.correctImage);
  }
  if (door.wrongImage && door.wrongImage !== DEFAULT_FORKERT_IMG) {
    pushIf('5', '', door.wrongImage);
  }
  return list;
}

interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
  onLogoutAdmin: () => void;
  config: CalendarConfig;
  doors: CalendarDoor[];
  doorBlocks: DoorBlock[];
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
  doorBlocks,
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
  const [hidingSpot, setHidingSpot] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [taskImage, setTaskImage] = useState('');
  const [revealImage, setRevealImage] = useState('');
  const [correctImage, setCorrectImage] = useState(DEFAULT_RIGTIG_IMG);
  const [wrongImage, setWrongImage] = useState(DEFAULT_FORKERT_IMG);
  const [nisseImage, setNisseImage] = useState('');
  const [guessOptions, setGuessOptions] = useState<[string, string, string]>(['', '', '']);
  const [taskAudioData, setTaskAudioData] = useState('');
  const [taskAudioName, setTaskAudioName] = useState('');
  const [taskAudioDirty, setTaskAudioDirty] = useState(false);
  const [loadingTaskAudio, setLoadingTaskAudio] = useState(false);
  const [hadExistingDoorAudio, setHadExistingDoorAudio] = useState(false);
  const [draftDoorBlocks, setDraftDoorBlocks] = useState<DraftDoorBlock[]>([]);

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
  const [cfgDefaultCorrectImage, setCfgDefaultCorrectImage] = useState(
    config.defaultCorrectImage ?? DEFAULT_RIGTIG_IMG
  );
  const [cfgDefaultWrongImage, setCfgDefaultWrongImage] = useState(
    config.defaultWrongImage ?? DEFAULT_FORKERT_IMG
  );

  // Settings & access state
  const [cfgLockMode, setCfgLockMode] = useState<DailyLockMode>(config.dailyLockMode);
  const [newEmail, setNewEmail] = useState('');
  const [allowedEmails, setAllowedEmails] = useState<string[]>(config.allowedEmails);

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isDoorDirty, setIsDoorDirty] = useState(false);
  const [manualWordOrderEdited, setManualWordOrderEdited] = useState(false);
  const [isConfigDirty, setIsConfigDirty] = useState(false);
  const [isSettingsDirty, setIsSettingsDirty] = useState(false);
  const [copyPanelOpen, setCopyPanelOpen] = useState(false);
  const [copyFromDay, setCopyFromDay] = useState<number>(initialDayToEdit);
  const [copyToDay, setCopyToDay] = useState<number>(
    initialDayToEdit === 24 ? 1 : initialDayToEdit + 1
  );
  const [copyingDoor, setCopyingDoor] = useState(false);

  const lastLoadedDoorKeyRef = useRef<string | null>(null);
  const wasOpenRef = useRef(false);
  const preserveFeedbackOnSwitchRef = useRef(false);

  const formatSaveError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('offline') || raw.includes('network')) {
      return 'Kunne ikke gemme, fordi enheden er offline. Tjek internetforbindelsen og prøv igen.';
    }
    if (raw.includes('Missing or insufficient permissions') || raw.includes('permission')) {
      return 'Kunne ikke gemme i databasen (manglende rettigheder eller ugyldigt felt). Prøv at logge ind igen.';
    }
    return `Der opstod en fejl under lagring, så ændringen blev ikke gemt: ${raw}`;
  };

  useEffect(() => {
    setSelectedDay(initialDayToEdit);
  }, [initialDayToEdit, open]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSaveNotice(null);
      setSaveError(null);
    } else {
      lastLoadedDoorKeyRef.current = null;
      wasOpenRef.current = false;
      preserveFeedbackOnSwitchRef.current = false;
      setIsDoorDirty(false);
      setIsConfigDirty(false);
      setIsSettingsDirty(false);
      setCopyPanelOpen(false);
    }
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;

    if (justOpened || !isConfigDirty) {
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
      setCfgDefaultCorrectImage(config.defaultCorrectImage ?? DEFAULT_RIGTIG_IMG);
      setCfgDefaultWrongImage(config.defaultWrongImage ?? DEFAULT_FORKERT_IMG);
      if (justOpened) setIsConfigDirty(false);
    }

    if (justOpened || !isSettingsDirty) {
      setCfgLockMode(config.dailyLockMode);
      setAllowedEmails(config.allowedEmails);
      if (justOpened) setIsSettingsDirty(false);
    }
  }, [config, open, isConfigDirty, isSettingsDirty]);

  useEffect(() => {
    if (!open) return;
    const found = doors.find((d) => d.day === selectedDay);
    if (!found) return;

    const loadKey = `${selectedDay}`;
    const switchedDay = lastLoadedDoorKeyRef.current !== loadKey;
    if (!switchedDay && isDoorDirty) {
      return;
    }

    lastLoadedDoorKeyRef.current = loadKey;
    setTitle(found.title);
    setNisseMessage(found.nisseMessage);
    setTaskType(found.taskType);
    setPrompt(found.prompt);
    setAcceptedAnswersText(found.acceptedAnswers.join(', '));
    setQuizOptionsText(found.quizOptions.join('\n'));
    setCorrectOptionIndex(found.correctOptionIndex);
    setHint(found.hint);
    setHidingSpot(found.hidingSpot);
    setGiftNote(found.giftNote);
    setTaskImage(found.taskImage ?? '');
    setRevealImage(found.revealImage ?? '');
    setCorrectImage(
      found.correctImage ?? (found.taskType === 'text_images' ? '' : DEFAULT_RIGTIG_IMG)
    );
    setWrongImage(
      found.wrongImage ?? (found.taskType === 'text_images' ? '' : DEFAULT_FORKERT_IMG)
    );
    setNisseImage(found.nisseImage ?? '');
    setGuessOptions([
      found.quizOptions[0] ?? '',
      found.quizOptions[1] ?? '',
      found.quizOptions[2] ?? '',
    ]);
    setTaskAudioName(found.taskAudioName ?? '');
    const savedBlocks = doorBlocks
      .filter((b) => b.day === selectedDay)
      .sort((a, b) => a.order - b.order);
    if (savedBlocks.length > 0) {
      setDraftDoorBlocks(
        savedBlocks.map((b) => ({
          id: b.id,
          heading: b.heading,
          text: b.text,
          image: b.image,
        }))
      );
    } else if (found.taskType === 'text_images') {
      const migrated = buildLegacyTextImageBlocks(found);
      setDraftDoorBlocks(
        migrated.length > 0
          ? migrated
          : [{ id: makeDoorBlockId(selectedDay), heading: '', text: '', image: '' }]
      );
    } else {
      setDraftDoorBlocks([]);
    }
    setIsDoorDirty(false);
    setManualWordOrderEdited(false);

    if (switchedDay) {
      if (!preserveFeedbackOnSwitchRef.current) {
        setTaskAudioData('');
        setTaskAudioDirty(false);
        setHadExistingDoorAudio(false);
        setSaveNotice(null);
        setSaveError(null);
      }
      preserveFeedbackOnSwitchRef.current = false;
    }
  }, [selectedDay, doors, doorBlocks, open, isDoorDirty]);

  useEffect(() => {
    if (!open) return;
    const found = doors.find((d) => d.day === selectedDay);
    if (
      !found ||
      (found.taskType !== 'guess_sound' &&
        found.taskType !== 'text_images' &&
        !found.taskAudioName)
    ) {
      setLoadingTaskAudio(false);
      return;
    }

    let cancelled = false;
    setLoadingTaskAudio(true);
    void getDoorAudio(selectedDay)
      .then((audioDoc) => {
        if (cancelled) return;
        if (audioDoc) {
          setHadExistingDoorAudio(true);
          if (!taskAudioDirty) {
            setTaskAudioData(audioDoc.audioData);
            setTaskAudioName(audioDoc.fileName || found.taskAudioName || '');
          }
        } else {
          setHadExistingDoorAudio(false);
        }
      })
      .catch(() => {
        // Non-fatal: admin can still re-upload audio
      })
      .finally(() => {
        if (!cancelled) setLoadingTaskAudio(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedDay]);

  if (!open) return null;

  const buildDoorDraftFromForm = (
    current: CalendarDoor
  ): { door: Omit<CalendarDoor, 'updatedAt'>; error?: string } => {
    const parsedAnswers = acceptedAnswersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let parsedOptions = quizOptionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (taskType === 'true_false') {
      parsedOptions = parsedOptions.length >= 2 ? parsedOptions.slice(0, 2) : ['Sandt', 'Falsk'];
    } else if (taskType === 'guess_sound') {
      if (!taskAudioData.trim()) {
        return {
          door: current,
          error:
            'Upload venligst en lydfil (eller indsæt et lyd-link) til Gæt en lyd, før du gemmer.',
        };
      }
      const cleanedGuess = guessOptions.map((o) => o.trim()).filter(Boolean);
      if (cleanedGuess.length < 3) {
        return {
          door: current,
          error: 'Udfyld alle 3 svarmuligheder til Gæt en lyd, før du gemmer.',
        };
      }
      parsedOptions = cleanedGuess.slice(0, 3);
    } else if (taskType === 'word_order') {
      const firstSentence = parsedAnswers[0] ?? '';
      const hasSingleLineSentence =
        parsedOptions.length === 1 && /\s/.test(parsedOptions[0]);
      const targetWordsSorted = firstSentence
        .trim()
        .split(/\s+/)
        .map((w) => w.replace(/^[.,!?;:]+|[.,!?;:]+$/g, '').toLowerCase())
        .filter(Boolean)
        .sort()
        .join('|');
      const currentWordsSorted = parsedOptions
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean)
        .sort()
        .join('|');

      if (
        firstSentence &&
        (parsedOptions.length === 0 ||
          hasSingleLineSentence ||
          (!manualWordOrderEdited && currentWordsSorted !== targetWordsSorted))
      ) {
        parsedOptions = scrambleWordsThoroughly(firstSentence);
      } else if (parsedOptions.length === 0 && firstSentence) {
        parsedOptions = scrambleWordsDeterministically(firstSentence, selectedDay * 31 + 7);
      }
    }

    const isTextImages = taskType === 'text_images';
    const maxOptionIdx =
      taskType === 'true_false'
        ? 1
        : taskType === 'guess_sound'
          ? 2
          : Math.max(0, parsedOptions.length - 1);

    const finalAudioName =
      taskType === 'guess_sound' || taskType === 'text_images'
        ? taskAudioName.trim() || (taskAudioData.trim() ? 'Lydfil' : '')
        : '';

    return {
      door: {
        day: selectedDay,
        title,
        nisseMessage: isTextImages ? '' : nisseMessage,
        taskType,
        prompt: isTextImages ? '' : prompt,
        acceptedAnswers: isTextImages ? [] : parsedAnswers,
        quizOptions: isTextImages ? [] : parsedOptions,
        correctOptionIndex: isTextImages
          ? 0
          : Math.min(Math.max(0, correctOptionIndex), maxOptionIdx),
        hint: isTextImages ? '' : hint,
        ravenTask: current.ravenTask || 'Hjælp mor med dagens opgave!',
        ravenButtonLabel: current.ravenButtonLabel || 'Hjælp aktiveret!',
        hidingSpot: isTextImages ? '' : hidingSpot,
        giftNote: isTextImages ? '' : giftNote,
        taskImage: isTextImages ? '' : taskImage,
        revealImage: isTextImages ? '' : revealImage,
        correctImage: isTextImages ? '' : correctImage,
        wrongImage: isTextImages ? '' : wrongImage,
        nisseImage: isTextImages ? '' : nisseImage,
        taskAudioName: finalAudioName,
        ownerUid: current.ownerUid,
        allowedEmails: config.allowedEmails,
      },
    };
  };

  const handleSaveDoor = async (e: React.FormEvent) => {
    e.preventDefault();
    const current = doors.find((d) => d.day === selectedDay);
    if (!current) return;

    setSaving(true);
    setSaveNotice(null);
    setSaveError(null);
    try {
      const { door: draftDoor, error: validationError } = buildDoorDraftFromForm(current);
      if (validationError) {
        setSaveError(validationError);
        setSaving(false);
        return;
      }

      if (taskAudioDirty) {
        if (taskAudioData.trim() && (draftDoor.taskType === 'guess_sound' || draftDoor.taskType === 'text_images')) {
          await saveDoorAudio({
            day: selectedDay,
            audioData: taskAudioData,
            fileName: draftDoor.taskAudioName || 'Lydfil',
            ownerUid: current.ownerUid,
          });
          setHadExistingDoorAudio(true);
          invalidateDoorAudioCache(selectedDay);
        } else if (hadExistingDoorAudio) {
          await deleteDoorAudio(selectedDay);
          setHadExistingDoorAudio(false);
          invalidateDoorAudioCache(selectedDay);
        }
        setTaskAudioDirty(false);
      } else if (
        hadExistingDoorAudio &&
        draftDoor.taskType !== 'guess_sound' &&
        draftDoor.taskType !== 'text_images'
      ) {
        await deleteDoorAudio(selectedDay);
        setHadExistingDoorAudio(false);
        invalidateDoorAudioCache(selectedDay);
      }

      const existingDayBlockIds = doorBlocks
        .filter((b) => b.day === selectedDay)
        .map((b) => b.id);

      if (draftDoor.taskType === 'text_images') {
        const nonEmptyBlocks = draftDoorBlocks.filter(
          (b) => b.heading.trim() || b.text.trim() || b.image.trim()
        );
        await saveDoorBlocks({
          config: { ...config, ownerUid: current.ownerUid },
          day: selectedDay,
          blocks: nonEmptyBlocks,
          existingBlockIds: existingDayBlockIds,
        });
      } else if (existingDayBlockIds.length > 0) {
        await saveDoorBlocks({
          config: { ...config, ownerUid: current.ownerUid },
          day: selectedDay,
          blocks: [],
          existingBlockIds: existingDayBlockIds,
        });
      }

      await saveCalendarDoor(draftDoor);
      setIsDoorDirty(false);
      setSaveNotice(`Låge ${selectedDay} (tekster, lyd og billeder) er gemt i databasen!`);
    } catch (err) {
      setSaveError(formatSaveError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyDoor = async () => {
    if (copyFromDay === copyToDay) {
      setSaveError('Vælg to forskellige låger for at kopiere indholdet.');
      return;
    }

    const sourceSaved = doors.find((d) => d.day === copyFromDay);
    const targetDoor = doors.find((d) => d.day === copyToDay);
    if (!sourceSaved || !targetDoor) return;

    setCopyingDoor(true);
    setSaveNotice(null);
    setSaveError(null);

    try {
      let sourceDoorToCopy: Omit<CalendarDoor, 'updatedAt'> = sourceSaved;
      let sourceAudioDataOverride: string | undefined;
      let sourceAudioNameOverride: string | undefined;
      let sourceBlocksToCopy: DraftDoorBlock[] = [];

      if (copyFromDay === selectedDay) {
        const { door: draftDoor, error: validationError } = buildDoorDraftFromForm(sourceSaved);
        if (validationError) {
          setSaveError(validationError);
          setCopyingDoor(false);
          return;
        }
        sourceDoorToCopy = draftDoor;
        sourceAudioDataOverride = taskAudioData;
        sourceAudioNameOverride = draftDoor.taskAudioName;
        if (draftDoor.taskType === 'text_images') {
          sourceBlocksToCopy = draftDoorBlocks.filter(
            (b) => b.heading.trim() || b.text.trim() || b.image.trim()
          );
        }
      } else if (sourceSaved.taskType === 'text_images') {
        const savedSourceBlocks = doorBlocks
          .filter((b) => b.day === copyFromDay)
          .sort((a, b) => a.order - b.order);
        sourceBlocksToCopy =
          savedSourceBlocks.length > 0
            ? savedSourceBlocks.map((b) => ({
                id: b.id,
                heading: b.heading,
                text: b.text,
                image: b.image,
              }))
            : buildLegacyTextImageBlocks(sourceSaved);
      }

      const targetExistingBlockIds = doorBlocks
        .filter((b) => b.day === copyToDay)
        .map((b) => b.id);

      const result = await copyCalendarDoor({
        config,
        sourceDoor: sourceDoorToCopy,
        sourceAudioData: sourceAudioDataOverride,
        sourceAudioName: sourceAudioNameOverride,
        sourceBlocks: sourceBlocksToCopy,
        targetDay: copyToDay,
        targetOwnerUid: targetDoor.ownerUid,
        allowedEmails: config.allowedEmails,
        targetHasExistingAudio:
          targetDoor.taskType === 'guess_sound' || Boolean(targetDoor.taskAudioName),
        targetExistingBlockIds,
      });

      setIsDoorDirty(false);
      setTaskAudioDirty(false);
      setTaskAudioData(result.audioData);
      setTaskAudioName(result.audioName);
      setHadExistingDoorAudio(result.copiedAudio);
      invalidateDoorAudioCache(copyToDay);
      setCopyPanelOpen(false);
      setSaveNotice(
        `Alt indhold fra låge ${copyFromDay} er kopieret og gemt på låge ${copyToDay}!`
      );

      if (copyToDay !== selectedDay) {
        preserveFeedbackOnSwitchRef.current = true;
        setSelectedDay(copyToDay);
      }
    } catch (err) {
      setSaveError(formatSaveError(err));
    } finally {
      setCopyingDoor(false);
    }
  };

  const handleSaveContentAndImages = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    setSaveError(null);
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
        defaultCorrectImage: cfgDefaultCorrectImage,
        defaultWrongImage: cfgDefaultWrongImage,
      });
      setIsConfigDirty(false);
      setSaveNotice('Forsidetekster og billeder er gemt i databasen!');
    } catch (err) {
      setSaveError(formatSaveError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    setSaveError(null);
    try {
      await saveCalendarConfig(config, {
        dailyLockMode: cfgLockMode,
        allowedEmails,
      });
      setIsSettingsDirty(false);
      setSaveNotice('Regler og adgang er gemt i databasen!');
    } catch (err) {
      setSaveError(formatSaveError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddEmail = () => {
    const clean = newEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return;
    if (!allowedEmails.includes(clean)) {
      setAllowedEmails([...allowedEmails, clean].slice(0, 10));
      setIsSettingsDirty(true);
      setSaveNotice(null);
    }
    setNewEmail('');
  };

  const handleRemoveEmail = (emailToRemove: string) => {
    if (emailToRemove.toLowerCase() === config.ownerEmail.toLowerCase()) return;
    setAllowedEmails(allowedEmails.filter((e) => e !== emailToRemove));
    setIsSettingsDirty(true);
    setSaveNotice(null);
  };

  const handleResetProgress = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setSaving(true);
    setSaveNotice(null);
    setSaveError(null);
    try {
      onResetTestSandbox?.();
      await resetAllProgress();
      setConfirmReset(false);
      setSaveNotice('Alle løste låger (både test og gemt fremskridt) er nulstillet.');
    } catch (err) {
      setSaveError(formatSaveError(err));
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
            <div className="text-xs sm:text-sm text-[#F3E7CF] truncate">
              Redigering & Test · Kode jul2026
            </div>
            <h2
              id="admin-drawer-title"
              className="font-display text-xl sm:text-2xl font-semibold truncate"
            >
              Nisseværksted
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLogoutAdmin}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#A61C24] text-white text-sm font-semibold hover:bg-[#8C151C] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
              <div className="flex items-center gap-2 text-sm font-semibold text-[#143326]">
                <Calendar className="w-4 h-4 text-[#A61C24] shrink-0" />
                <span>Test-tilstand (Dato-simulator)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToPlan();
                }}
                className="text-sm font-semibold text-[#A61C24] hover:underline min-h-[36px] cursor-pointer"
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
                className="w-full sm:flex-1 min-w-0 min-h-[46px] px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base text-[#221A17]"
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
                className={`min-h-[46px] px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                  confirmReset
                    ? 'bg-[#A61C24] text-white border-[#A61C24]'
                    : 'bg-[#FFFDF9] text-[#A61C24] border-[#E4D9C8] hover:border-[#A61C24]'
                }`}
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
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
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] transition-colors flex items-center justify-center gap-2 cursor-pointer"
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
              className={`min-h-[46px] px-3.5 py-2 text-sm sm:text-base font-semibold border-b-2 transition-colors cursor-pointer ${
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
              className={`min-h-[46px] px-3.5 py-2 text-sm sm:text-base font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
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
              className={`min-h-[46px] px-3.5 py-2 text-sm sm:text-base font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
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
          {saveError && (
            <div
              role="alert"
              className="flex items-start gap-2 text-sm font-medium text-[#A61C24] bg-[#A61C24]/10 border border-[#A61C24]/35 rounded-xl px-4 py-3 break-words"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          {saveNotice && (
            <div className="flex items-center gap-2 text-sm font-medium text-[#143326] bg-[#F3E7CF]/70 border border-[#C6923A] rounded-xl px-4 py-3">
              <Check className="w-4 h-4 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          {activeTab === 'doors' && (
            <form onSubmit={handleSaveDoor} className="space-y-5">
              {/* Day Selector Grid */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[#6B5A50]">
                    Vælg låge at redigere
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isDoorDirty && (
                      <span className="text-xs font-semibold text-[#A61C24] bg-[#A61C24]/10 px-2.5 py-0.5 rounded-md">
                        Ugemte ændringer i låge {selectedDay}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCopyPanelOpen((prev) => {
                          const next = !prev;
                          if (next) {
                            setCopyFromDay(selectedDay);
                            setCopyToDay(selectedDay === 24 ? 1 : selectedDay + 1);
                          }
                          return next;
                        });
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#C6923A]/80 bg-[#FDF4DC]/80 text-[#143326] text-xs sm:text-sm font-semibold hover:bg-[#FDF4DC] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#A61C24] shrink-0" />
                      <span>{copyPanelOpen ? 'Luk kopiér låge' : 'Kopiér låge til anden låge'}</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((dayNum) => {
                    const active = selectedDay === dayNum;
                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() => setSelectedDay(dayNum)}
                        className={`min-h-[44px] rounded-xl font-mono-tabular text-base font-semibold border transition-colors cursor-pointer ${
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

                {copyPanelOpen && (
                  <div className="bg-[#FDF4DC]/75 border border-[#C6923A]/75 rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#143326]">
                          <Copy className="w-4 h-4 text-[#A61C24] shrink-0" />
                          <span>Kopiér alt indhold fra én låge til en anden</span>
                        </div>
                        <p className="text-xs text-[#574942] mt-1 leading-relaxed">
                          Kopierer titel, hilsen, opgave, svarmuligheder, hint, gemmested, gave-note, alle billeder og evt. lydfil.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="copy-from-door"
                          className="block text-xs font-semibold text-[#574942] mb-1"
                        >
                          Kopiér fra låge
                        </label>
                        <select
                          id="copy-from-door"
                          value={copyFromDay}
                          onChange={(e) => {
                            setCopyFromDay(Number(e.target.value));
                            setSaveError(null);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm text-[#221A17]"
                        >
                          {doors.map((d) => (
                            <option key={d.day} value={d.day}>
                              Låge {d.day} · {d.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="copy-to-door"
                          className="block text-xs font-semibold text-[#574942] mb-1"
                        >
                          Læg ind på låge
                        </label>
                        <select
                          id="copy-to-door"
                          value={copyToDay}
                          onChange={(e) => {
                            setCopyToDay(Number(e.target.value));
                            setSaveError(null);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm text-[#221A17]"
                        >
                          {doors.map((d) => (
                            <option key={d.day} value={d.day}>
                              Låge {d.day} · {d.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {copyFromDay === copyToDay ? (
                      <p className="text-xs font-medium text-[#A61C24]">
                        Vælg to forskellige låger for at kopiere.
                      </p>
                    ) : (
                      <p className="text-xs text-[#574942]">
                        Overskriver indholdet på{' '}
                        <strong>
                          låge {copyToDay} (
                          {doors.find((d) => d.day === copyToDay)?.title || `Låge ${copyToDay}`})
                        </strong>{' '}
                        og gemmer med det samme.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleCopyDoor}
                        disabled={saving || copyingDoor || copyFromDay === copyToDay}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] disabled:opacity-55 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Copy className="w-4 h-4 shrink-0" />
                        <span>
                          {copyingDoor
                            ? 'Kopierer og gemmer...'
                            : `Kopiér låge ${copyFromDay} ind på låge ${copyToDay}`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCopyPanelOpen(false)}
                        disabled={copyingDoor}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-semibold text-[#574942] hover:border-[#C6923A] transition-colors cursor-pointer"
                      >
                        Annullér
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#574942] mb-1">
                    Titel på låge {selectedDay}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#574942] mb-1">
                    Opgavetype
                  </label>
                  <select
                    value={taskType}
                    onChange={(e) => {
                      const nextType = e.target.value as TaskType;
                      setTaskType(nextType);
                      if (nextType === 'true_false') {
                        const existingOpts = quizOptionsText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (existingOpts.length !== 2) {
                          setQuizOptionsText('Sandt\nFalsk');
                        }
                        if (correctOptionIndex > 1) {
                          setCorrectOptionIndex(0);
                        }
                      } else if (nextType === 'guess_sound') {
                        if (correctOptionIndex > 2) {
                          setCorrectOptionIndex(0);
                        }
                        if (!prompt.trim()) {
                          setPrompt('Lyt godt efter! Tryk på knappen for at høre lyden og gæt hvad det er.');
                        }
                      } else if (nextType === 'text_images') {
                        if (correctImage === DEFAULT_RIGTIG_IMG) setCorrectImage('');
                        if (wrongImage === DEFAULT_FORKERT_IMG) setWrongImage('');
                        if (draftDoorBlocks.length === 0) {
                          setDraftDoorBlocks([
                            { id: makeDoorBlockId(selectedDay), heading: '', text: '', image: '' },
                          ]);
                        }
                      } else if (taskType === 'text_images') {
                        if (!correctImage) setCorrectImage(DEFAULT_RIGTIG_IMG);
                        if (!wrongImage) setWrongImage(DEFAULT_FORKERT_IMG);
                      }
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                  >
                    <option value="text_images">Kun tekst og billeder (ingen opgave)</option>
                    <option value="riddle">Gåde med svarfelt</option>
                    <option value="word_order">Ord i forkert rækkefølge (skriv sætningen)</option>
                    <option value="fill_blank">Udfyld det manglende ord</option>
                    <option value="anagram">Bogstav-rod (gæt det blandede ord)</option>
                    <option value="quiz">Flervalgs-quiz</option>
                    <option value="guess_sound">Gæt en lyd</option>
                    <option value="true_false">Sandt eller falsk</option>
                    <option value="hunt">Skattejagt i hjemmet</option>
                    <option value="kindness">Kærlig hygge-opgave</option>
                  </select>
                </div>
              </div>

              {taskType === 'text_images' ? (
                <div className="space-y-4">
                  <div className="bg-[#FDF4DC]/65 border border-[#C6923A]/60 rounded-2xl p-4 text-sm text-[#574942] leading-relaxed">
                    Denne låge åbner direkte til ren tekst og billeder — ingen opgave, ingen hint og intet gemmested. Tilføj så mange afsnit du vil, flyt rundt på dem, og billederne vises altid i fuld højde.
                  </div>

                  <AudioFieldEditor
                    label={`Lydfil, der spiller når låge ${selectedDay} åbnes (valgfrit)`}
                    helperText="Filen indlæses automatisk, så snart kalenderen åbner, og gentages i loop, indtil man lukker lågen (eller trykker Stop)."
                    audioData={taskAudioData}
                    fileName={taskAudioName}
                    loading={loadingTaskAudio}
                    loop={true}
                    onChange={(nextData, nextName) => {
                      setTaskAudioData(nextData);
                      setTaskAudioName(nextName);
                      setTaskAudioDirty(true);
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                  />

                  {draftDoorBlocks.map((block, idx) => (
                    <div
                      key={block.id}
                      className="bg-[#F8F4EC] border border-[#E4D9C8] rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#143326]">
                          Afsnit {idx + 1}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              setDraftDoorBlocks((prev) => {
                                if (idx <= 0) return prev;
                                const next = [...prev];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                return next;
                              });
                              setIsDoorDirty(true);
                              setSaveNotice(null);
                              setSaveError(null);
                            }}
                            aria-label="Flyt afsnit op"
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-[#E4D9C8] bg-[#FFFDF9] flex items-center justify-center text-[#143326] hover:border-[#C6923A] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftDoorBlocks.length - 1}
                            onClick={() => {
                              setDraftDoorBlocks((prev) => {
                                if (idx >= prev.length - 1) return prev;
                                const next = [...prev];
                                [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                return next;
                              });
                              setIsDoorDirty(true);
                              setSaveNotice(null);
                              setSaveError(null);
                            }}
                            aria-label="Flyt afsnit ned"
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-[#E4D9C8] bg-[#FFFDF9] flex items-center justify-center text-[#143326] hover:border-[#C6923A] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftDoorBlocks((prev) => prev.filter((_, i) => i !== idx));
                              setIsDoorDirty(true);
                              setSaveNotice(null);
                              setSaveError(null);
                            }}
                            aria-label="Slet afsnit"
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-[#A61C24]/30 bg-[#A61C24]/5 flex items-center justify-center text-[#A61C24] hover:bg-[#A61C24]/15 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <ImageFieldEditor
                        label={`Billede til afsnit ${idx + 1} (valgfrit)`}
                        helperText="Vises i fuld højde på lågen."
                        value={block.image}
                        onChange={(val) => {
                          setDraftDoorBlocks((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, image: val } : item
                            )
                          );
                          setIsDoorDirty(true);
                          setSaveNotice(null);
                          setSaveError(null);
                        }}
                      />

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-sm font-medium text-[#574942]">
                            Overskrift til afsnittet (valgfri)
                          </label>
                          <span className="text-xs font-mono-tabular text-[#6B5A50]">
                            {block.heading.length}/120
                          </span>
                        </div>
                        <input
                          type="text"
                          maxLength={120}
                          value={block.heading}
                          placeholder="F.eks.: En hyggelig julehilsen"
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftDoorBlocks((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, heading: val } : item
                              )
                            );
                            setIsDoorDirty(true);
                            setSaveNotice(null);
                            setSaveError(null);
                          }}
                          className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-sm font-medium text-[#574942]">
                            Tekst til afsnittet (valgfri)
                          </label>
                          <span className="text-xs font-mono-tabular text-[#6B5A50]">
                            {block.text.length}/4000
                          </span>
                        </div>
                        <textarea
                          rows={4}
                          maxLength={4000}
                          value={block.text}
                          placeholder="Skriv din tekst her..."
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftDoorBlocks((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, text: val } : item
                              )
                            );
                            setIsDoorDirty(true);
                            setSaveNotice(null);
                            setSaveError(null);
                          }}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base leading-relaxed"
                        />
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    disabled={draftDoorBlocks.length >= 100}
                    onClick={() => {
                      setDraftDoorBlocks((prev) => [
                        ...prev,
                        {
                          id: makeDoorBlockId(selectedDay),
                          heading: '',
                          text: '',
                          image: '',
                        },
                      ]);
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#FDF4DC] border-2 border-[#F2C964] text-[#143326] text-base font-semibold hover:bg-[#F3E7CF] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                    <span>Tilføj nyt afsnit med tekst og billede</span>
                  </button>
                </div>
              ) : (
                <>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-sm font-medium text-[#574942]">
                    Drillenissens hilsen
                  </label>
                  <span className="text-xs font-mono-tabular text-[#6B5A50]">
                    {nisseMessage.length}/1200
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  maxLength={1200}
                  value={nisseMessage}
                  onChange={(e) => {
                    setNisseMessage(e.target.value);
                    setIsDoorDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                />
              </div>

              <ImageFieldEditor
                label={`Billede til Drillenissens hilsen på låge ${selectedDay} (valgfrit)`}
                helperText="Vises sammen med Drillenissens hilsen øverst på lågen. Hvis feltet er tomt, vises hilsenen uden billede."
                value={nisseImage}
                onChange={(val) => {
                  setNisseImage(val);
                  setIsDoorDirty(true);
                  setSaveNotice(null);
                  setSaveError(null);
                }}
              />

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-sm font-medium text-[#574942]">
                    Dagens opgave / spørgsmål
                  </label>
                  <span className="text-xs font-mono-tabular text-[#6B5A50]">
                    {prompt.length}/1200
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  maxLength={1200}
                  value={prompt}
                  placeholder={
                    taskType === 'word_order'
                      ? 'F.eks.: Sæt drillenissens blandede ord i den rigtige rækkefølge!'
                      : taskType === 'fill_blank'
                        ? 'F.eks.: På loftet sidder _____ med sin julegrød.'
                        : taskType === 'anagram'
                          ? 'F.eks.: Drillenissen har rodet bogstaverne sammen — hvilket ord er det?'
                          : taskType === 'true_false'
                            ? 'F.eks.: Sandt eller falsk: Drillenissen elsker kold agurkesuppe mere end risengrød.'
                            : taskType === 'guess_sound'
                              ? 'F.eks.: Lyt godt efter! Tryk på knappen og gæt hvad det er for en lyd.'
                              : undefined
                  }
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setIsDoorDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                />
                {taskType === 'fill_blank' && (
                  <p className="text-xs text-[#6B5A50] mt-1">
                    Tip: Skriv fem understregninger <code className="font-mono">_____</code> der hvor det manglende ord skal stå.
                  </p>
                )}
              </div>

              <ImageFieldEditor
                label={`Opgave-billede til låge ${selectedDay} (valgfrit)`}
                helperText="Vises sammen med dagens gåde eller skattejagt — f.eks. et billede af et drille-spor eller Raven."
                value={taskImage}
                onChange={(val) => {
                  setTaskImage(val);
                  setIsDoorDirty(true);
                  setSaveNotice(null);
                  setSaveError(null);
                }}
              />

              {(taskType === 'riddle' ||
                taskType === 'word_order' ||
                taskType === 'fill_blank' ||
                taskType === 'anagram') && (
                <div className="space-y-4">
                  {taskType === 'word_order' ? (
                    <div className="bg-[#FDF4DC]/65 border border-[#C6923A]/60 rounded-2xl p-4 space-y-3.5">
                      <div>
                        <label className="block text-sm font-semibold text-[#574942] mb-1.5">
                          Skriv den rigtige sætning på én linje
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={acceptedAnswersText}
                            placeholder="F.eks.: Drillenissen elsker varm risengrød"
                            onChange={(e) => {
                              setAcceptedAnswersText(e.target.value);
                              setIsDoorDirty(true);
                              setSaveNotice(null);
                              setSaveError(null);
                            }}
                            className="flex-1 min-w-0 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const fromAnswer = acceptedAnswersText.split(',')[0]?.trim() ?? '';
                              const currentLines = quizOptionsText
                                .split('\n')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              const fallbackSingleLine =
                                !fromAnswer &&
                                currentLines.length === 1 &&
                                /\s/.test(currentLines[0])
                                  ? currentLines[0]
                                  : '';
                              const sourceSentence = fromAnswer || fallbackSingleLine;
                              if (!sourceSentence) return;
                              if (fallbackSingleLine) {
                                setAcceptedAnswersText(fallbackSingleLine);
                              }
                              const scrambled = scrambleWordsThoroughly(
                                sourceSentence,
                                currentLines
                              );
                              setQuizOptionsText(scrambled.join('\n'));
                              setManualWordOrderEdited(false);
                              setIsDoorDirty(true);
                              setSaveNotice(null);
                              setSaveError(null);
                            }}
                            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-xs"
                          >
                            <Shuffle className="w-4 h-4" />
                            <span>Bland ord</span>
                          </button>
                        </div>
                        <p className="text-xs text-[#6B5A50] mt-1">
                          Skriv sætningen rigtigt herover og tryk på <strong>Bland ord</strong>. (Du kan evt. adskille flere godkendte svarsætninger med komma.)
                        </p>
                      </div>

                      {(() => {
                        const previewWords = quizOptionsText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (previewWords.length === 0) return null;
                        return (
                          <div className="space-y-1.5 pt-1">
                            <div className="text-xs font-semibold text-[#7A5416]">
                              Ordene man kan vælge imellem i kalenderen:
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {previewWords.map((word, idx) => (
                                <span
                                  key={`${word}-${idx}`}
                                  className="px-3 py-1 rounded-lg bg-[#FFFDF9] border border-[#F2C964] text-[#143326] font-display text-base font-semibold shadow-2xs"
                                >
                                  {word}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      <div>
                        <label className="block text-xs font-medium text-[#6B5A50] mb-1">
                          Blandede ord (ét ord pr. linje — rettes automatisk når du trykker Bland ord)
                        </label>
                        <textarea
                          rows={3}
                          value={quizOptionsText}
                          placeholder={'risengrød\nDrillenissen\nvarm\nelsker'}
                          onChange={(e) => {
                            setQuizOptionsText(e.target.value);
                            setManualWordOrderEdited(true);
                            setIsDoorDirty(true);
                            setSaveNotice(null);
                            setSaveError(null);
                          }}
                          className="w-full px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-sm font-medium text-[#574942] mb-1">
                        {taskType === 'fill_blank'
                          ? 'Det manglende ord (adskil evt. synonymer med komma)'
                          : taskType === 'anagram'
                            ? 'Det rigtige ord (adskil evt. synonymer med komma)'
                            : 'Godkendte svar (adskil med komma, f.eks. "juletræ, et juletræ")'}
                      </label>
                      <input
                        type="text"
                        value={acceptedAnswersText}
                        placeholder={
                          taskType === 'fill_blank'
                            ? 'F.eks.: nissen'
                            : taskType === 'anagram'
                              ? 'F.eks.: pebernødder'
                              : undefined
                        }
                        onChange={(e) => {
                          setAcceptedAnswersText(e.target.value);
                          setIsDoorDirty(true);
                          setSaveNotice(null);
                          setSaveError(null);
                        }}
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                      />
                    </div>
                  )}

                  {taskType === 'anagram' && (
                    <div className="bg-[#FDF4DC]/60 border border-[#C6923A]/50 rounded-2xl p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-sm font-medium text-[#574942]">
                          Blandede bogstaver (valgfrit — ellers blandes automatisk)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const firstWord = acceptedAnswersText
                              .split(',')[0]
                              ?.trim();
                            if (!firstWord) return;
                            const scrambled = scrambleLettersDeterministically(
                              firstWord,
                              selectedDay * 19 + Date.now() % 97
                            );
                            setQuizOptionsText(scrambled.join(' '));
                            setIsDoorDirty(true);
                            setSaveNotice(null);
                            setSaveError(null);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#143326] text-[#FFFDF9] text-xs font-semibold hover:bg-[#1E4635] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                          <span>Bland bogstaver</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        value={quizOptionsText.split('\n')[0] ?? ''}
                        placeholder="F.eks.: R E D Ø B N E P (eller lad stå tom)"
                        onChange={(e) => {
                          setQuizOptionsText(e.target.value);
                          setIsDoorDirty(true);
                          setSaveNotice(null);
                          setSaveError(null);
                        }}
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                      />
                    </div>
                  )}
                </div>
              )}

              {taskType === 'quiz' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-[#574942] mb-1">
                      Svarmuligheder (én pr. linje)
                    </label>
                    <textarea
                      rows={3}
                      value={quizOptionsText}
                      onChange={(e) => {
                        setQuizOptionsText(e.target.value);
                        setIsDoorDirty(true);
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#574942] mb-1">
                      Rigtigt valg (linje nr. fra 1)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={correctOptionIndex + 1}
                      onChange={(e) => {
                        setCorrectOptionIndex(Math.max(0, Number(e.target.value) - 1));
                        setIsDoorDirty(true);
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                    />
                  </div>
                </div>
              )}

              {taskType === 'true_false' && (
                <div className="bg-[#FDF4DC]/60 border border-[#C6923A]/50 rounded-2xl p-4 space-y-2.5">
                  <div className="text-sm font-medium text-[#574942]">
                    Hvad er det rigtige svar?
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { idx: 0, label: 'Sandt' },
                      { idx: 1, label: 'Falsk' },
                    ].map((opt) => {
                      const active = correctOptionIndex === opt.idx;
                      return (
                        <button
                          key={opt.idx}
                          type="button"
                          onClick={() => {
                            setCorrectOptionIndex(opt.idx);
                            if (quizOptionsText.split('\n').filter(Boolean).length !== 2) {
                              setQuizOptionsText('Sandt\nFalsk');
                            }
                            setIsDoorDirty(true);
                            setSaveNotice(null);
                            setSaveError(null);
                          }}
                          className={`min-h-[46px] px-4 py-2 rounded-xl font-semibold text-base border-2 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#143326] text-[#FFFDF9] border-[#143326]'
                              : 'bg-[#FFFDF9] text-[#221A17] border-[#E4D9C8] hover:border-[#C6923A]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {taskType === 'guess_sound' && (
                <div className="space-y-4">
                  <AudioFieldEditor
                    label={`Lydfil til låge ${selectedDay} (påkrævet til Gæt en lyd)`}
                    helperText="Upload den lyd som spillerne skal gætte, og afprøv den direkte her."
                    audioData={taskAudioData}
                    fileName={taskAudioName}
                    loading={loadingTaskAudio}
                    onChange={(nextData, nextName) => {
                      setTaskAudioData(nextData);
                      setTaskAudioName(nextName);
                      setTaskAudioDirty(true);
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                  />

                  <div className="bg-[#FDF4DC]/65 border border-[#C6923A]/60 rounded-2xl p-4 space-y-3">
                    <div className="text-sm font-semibold text-[#143326]">
                      3 svarmuligheder — markér hvilket svar der er rigtigt
                    </div>

                    {[0, 1, 2].map((idx) => {
                      const isCorrect = correctOptionIndex === idx;
                      return (
                        <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-[#143326] text-[#FFFDF9] font-mono-tabular text-sm font-semibold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              required
                              maxLength={120}
                              value={guessOptions[idx]}
                              placeholder={`Svarmulighed ${idx + 1}...`}
                              onChange={(e) => {
                                const next: [string, string, string] = [...guessOptions] as [
                                  string,
                                  string,
                                  string,
                                ];
                                next[idx] = e.target.value;
                                setGuessOptions(next);
                                setIsDoorDirty(true);
                                setSaveNotice(null);
                                setSaveError(null);
                              }}
                              className="flex-1 min-w-0 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setCorrectOptionIndex(idx);
                              setIsDoorDirty(true);
                              setSaveNotice(null);
                              setSaveError(null);
                            }}
                            className={`min-h-[46px] px-3.5 py-2 rounded-xl text-sm font-semibold border-2 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                              isCorrect
                                ? 'bg-[#143326] text-[#FFFDF9] border-[#143326]'
                                : 'bg-[#FFFDF9] text-[#574942] border-[#E4D9C8] hover:border-[#C6923A]'
                            }`}
                          >
                            {isCorrect && <Check className="w-4 h-4 shrink-0" />}
                            <span>{isCorrect ? 'Rigtigt svar' : 'Vælg som rigtigt'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#574942] mb-1">
                  Hjælpe-hint til selve opgaven (vises hvis de trykker på hint)
                </label>
                <input
                  type="text"
                  maxLength={600}
                  value={hint}
                  onChange={(e) => {
                    setHint(e.target.value);
                    setIsDoorDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                />
              </div>

              {/* Hiding spot reveal */}
              <div className="bg-[#143326]/5 border border-[#143326]/20 rounded-2xl p-4 space-y-3">
                <div className="text-sm font-semibold text-[#143326]">
                  Afsløring når opgaven er løst
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-[#574942]">
                      Ledetråd & gemmested (brug evt. "Ledetråd: ..." og på næste linje "Gemmested: ...")
                    </label>
                    <span className="text-xs font-mono-tabular text-[#6B5A50]">
                      {hidingSpot.length}/1000
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    maxLength={1000}
                    value={hidingSpot}
                    onChange={(e) => {
                      setHidingSpot(e.target.value);
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#574942] mb-1">
                    Dagens gave / kærlig note (f.eks. "Dagens gave: Skrabejulekalender")
                  </label>
                  <input
                    type="text"
                    maxLength={600}
                    value={giftNote}
                    onChange={(e) => {
                      setGiftNote(e.target.value);
                      setIsDoorDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                  />
                </div>

                <ImageFieldEditor
                  label={`Billede til "Rigtigt gættet!"-kassen til låge ${selectedDay} (valgfrit)`}
                  helperText='Vises sammen med teksten “Jaa! I gættede det! Hvor er I gode. Her er ledetråden.” Tryk på Nulstil for at vise kassen uden billede.'
                  value={correctImage}
                  onChange={(val) => {
                    setCorrectImage(val);
                    setIsDoorDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />

                <ImageFieldEditor
                  label={`Billede til "Forkert gæt!"-kassen til låge ${selectedDay} (valgfrit)`}
                  helperText='Vises sammen med “Nej nej nej, det er ikke rigtigt gættet! Skal I bruge et hint?” Tryk på Nulstil for at vise kassen uden billede.'
                  value={wrongImage}
                  onChange={(val) => {
                    setWrongImage(val);
                    setIsDoorDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />

                <ImageFieldEditor
                  label={`Eget gave- eller gemmestedsbillede til låge ${selectedDay} (valgfrit)`}
                  helperText="Erstatter standard gavebilledet, når dagens opgave er løst."
                  value={revealImage}
                  fallbackPreviewSrc={cfgDefaultGiftImage || DEFAULT_GIFT_IMG}
                  onChange={(val) => {
                    setRevealImage(val);
                    setIsDoorDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />
              </div>
                </>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-[#A61C24] text-white text-base font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-5 h-5" />
                <span>
                  {saving
                    ? 'Gemmer...'
                    : isDoorDirty
                      ? `Gem ændringer i låge ${selectedDay}`
                      : `Gem låge ${selectedDay}`}
                </span>
              </button>
            </form>
          )}

          {activeTab === 'content' && (
            <form onSubmit={handleSaveContentAndImages} className="space-y-5">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#574942] mb-1">
                    Kalenderens hovedtitel
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={cfgTitle}
                    onChange={(e) => {
                      setCfgTitle(e.target.value);
                      setIsConfigDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-[#574942]">
                      Undertitel / Nisse-historie på forsiden
                    </label>
                    <span className="text-xs font-mono-tabular text-[#6B5A50]">
                      {cfgSubtitle.length}/1200
                    </span>
                  </div>
                  <textarea
                    rows={7}
                    required
                    maxLength={1200}
                    value={cfgSubtitle}
                    onChange={(e) => {
                      setCfgSubtitle(e.target.value);
                      setIsConfigDirty(true);
                      setSaveNotice(null);
                      setSaveError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] leading-relaxed text-base"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#574942] mb-1">
                      Modtager (kone)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={cfgRecipient}
                      onChange={(e) => {
                        setCfgRecipient(e.target.value);
                        setIsConfigDirty(true);
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#574942] mb-1">
                      Hjælper (søn)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={cfgHelper}
                      onChange={(e) => {
                        setCfgHelper(e.target.value);
                        setIsConfigDirty(true);
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#574942] mb-1">
                      Overskrift over lågerne
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={cfgDoorsHeading}
                      onChange={(e) => {
                        setCfgDoorsHeading(e.target.value);
                        setIsConfigDirty(true);
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#574942] mb-1">
                      Hjælpetekst over lågerne
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={cfgDoorsSubheading}
                      onChange={(e) => {
                        setCfgDoorsSubheading(e.target.value);
                        setIsConfigDirty(true);
                        setSaveNotice(null);
                        setSaveError(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <div className="text-sm font-semibold text-[#143326]">
                  Kalenderens billeder (upload fra telefon eller indsæt link)
                </div>

                <ImageFieldEditor
                  label="Forsidebillede (Hero)"
                  helperText="Vises øverst på kalenderen for Mette Mi og Raven."
                  value={cfgHeroImage}
                  fallbackPreviewSrc={DEFAULT_HERO_IMG}
                  onChange={(val) => {
                    setCfgHeroImage(val);
                    setIsConfigDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />

                <ImageFieldEditor
                  label="Standard gave-afsløringsbillede"
                  helperText="Vises når en låge løses (medmindre lågen har sit eget billede)."
                  value={cfgDefaultGiftImage}
                  fallbackPreviewSrc={DEFAULT_GIFT_IMG}
                  onChange={(val) => {
                    setCfgDefaultGiftImage(val);
                    setIsConfigDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />

                <ImageFieldEditor
                  label='Standard-billede til "Rigtigt gættet!"-kassen (valgfrit)'
                  helperText='Vises sammen med “Jaa! I gættede det! Hvor er I gode. Her er ledetråden.” Tryk på Nulstil for at vise uden billede.'
                  value={cfgDefaultCorrectImage}
                  onChange={(val) => {
                    setCfgDefaultCorrectImage(val);
                    setIsConfigDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />

                <ImageFieldEditor
                  label='Standard-billede til "Forkert gæt!"-kassen (valgfrit)'
                  helperText='Vises sammen med “Nej nej nej, det er ikke rigtigt gættet! Skal I bruge et hint?” Tryk på Nulstil for at vise uden billede.'
                  value={cfgDefaultWrongImage}
                  onChange={(val) => {
                    setCfgDefaultWrongImage(val);
                    setIsConfigDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />

                <ImageFieldEditor
                  label={`${cfgHelper || 'Raven'}s hjælpe-billede`}
                  helperText={`Lille billede i ${cfgHelper || 'Raven'}s hjælpe-hjørne inde i lågerne.`}
                  value={cfgDefaultRavenImage}
                  fallbackPreviewSrc={DEFAULT_RAVEN_IMG}
                  onChange={(val) => {
                    setCfgDefaultRavenImage(val);
                    setIsConfigDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-[#A61C24] text-white text-base font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-5 h-5" />
                <span>
                  {saving
                    ? 'Gemmer...'
                    : isConfigDirty
                      ? 'Gem ændringer (forside & billeder)'
                      : 'Gem tekster og billeder'}
                </span>
              </button>
            </form>
          )}

          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-[#574942] mb-1">
                  Regel for daglige låger
                </label>
                <select
                  value={cfgLockMode}
                  onChange={(e) => {
                    setCfgLockMode(e.target.value as DailyLockMode);
                    setIsSettingsDirty(true);
                    setSaveNotice(null);
                    setSaveError(null);
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base"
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
                  <div className="text-sm font-semibold text-[#143326]">
                    Adgang til kalenderen (Google-konti)
                  </div>
                  <p className="text-sm text-[#574942] leading-relaxed">
                    Tilføj Google-emails her (f.eks. Mette Mi, mor eller veninde). Hver bruger har sin egen lågestatus og åbner og løser dagens låge hver for sig.
                  </p>
                </div>

                <div className="flex gap-2">
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="mette.mi@gmail.com"
                    className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-base"
                  />
                  <button
                    type="button"
                    onClick={handleAddEmail}
                    className="min-h-[46px] px-4 py-2 rounded-xl bg-[#143326] text-white text-sm font-semibold hover:bg-[#1E4635] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Tilføj</span>
                  </button>
                </div>

                <ul className="divide-y divide-[#E4D9C8]">
                  {allowedEmails.map((em) => (
                    <li
                      key={em}
                      className="py-2.5 flex items-center justify-between gap-2 text-base"
                    >
                      <span className="truncate">{em}</span>
                      {em.toLowerCase() !== config.ownerEmail.toLowerCase() ? (
                        <button
                          type="button"
                          onClick={() => handleRemoveEmail(em)}
                          aria-label={`Fjern ${em}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#A61C24] hover:bg-[#A61C24]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-sm text-[#6B5A50]">Ejer</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-base font-semibold hover:bg-[#1E4635] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-5 h-5" />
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
