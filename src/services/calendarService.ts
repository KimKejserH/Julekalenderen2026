import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_CONFIG_BASE,
  DEFAULT_DOOR_TEMPLATES,
  DEFAULT_FORKERT_IMG,
  DEFAULT_RIGTIG_IMG,
} from '../data/defaultDoors';
import type {
  CalendarBackupPlan,
  CalendarConfig,
  CalendarDoor,
  DoorAudio,
  DoorBlock,
  DoorProgress,
  GalleryItem,
  StoryBlock,
} from '../types/calendar';
import {
  CALENDAR_ID,
  doorIdFromDay,
  sanitizeDoorPayload,
  userProgressDocId,
} from '../utils/dateLock';
import { sanitizeImageValue } from '../utils/imageHelper';
import { sanitizeAudioValue } from '../utils/audioHelper';

export async function initializeDefaultCalendar(user: User): Promise<void> {
  const exactEmail = (user.email ?? '').trim();
  const lowerEmail = exactEmail.toLowerCase();
  const allowedEmails = Array.from(
    new Set([exactEmail, lowerEmail].filter(Boolean))
  ).slice(0, 10);
  const calendarRef = doc(db, 'calendars', CALENDAR_ID);

  try {
    // 1. Create parent calendar document FIRST so subcollection security rules
    //    using exists()/get() on /calendars/jul2026 succeed when writing doors.
    await setDoc(calendarRef, {
      ...DEFAULT_CONFIG_BASE,
      ownerUid: user.uid,
      ownerEmail: exactEmail,
      allowedEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Write all 24 default doors in a batch
    const batch = writeBatch(db);
    for (const template of DEFAULT_DOOR_TEMPLATES) {
      const doorRef = doc(db, 'calendars', CALENDAR_ID, 'doors', doorIdFromDay(template.day));
      const cleanDoor = sanitizeDoorPayload({
        ...template,
        ownerUid: user.uid,
        allowedEmails,
      });
      batch.set(doorRef, {
        ...cleanDoor,
        updatedAt: serverTimestamp(),
      });
    }

    const publicRef = doc(db, 'publicFrontpages', CALENDAR_ID);
    batch.set(publicRef, {
      title: DEFAULT_CONFIG_BASE.title,
      subtitle: DEFAULT_CONFIG_BASE.subtitle,
      heroImage: sanitizeImageValue(DEFAULT_CONFIG_BASE.heroImage),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `calendars/${CALENDAR_ID}`);
  }
}

export async function saveCalendarConfig(
  config: CalendarConfig,
  updates: Partial<
    Pick<
      CalendarConfig,
      | 'title'
      | 'subtitle'
      | 'recipientName'
      | 'helperName'
      | 'doorsHeading'
      | 'doorsSubheading'
      | 'storyTitle'
      | 'storyIntro'
      | 'heroImage'
      | 'defaultGiftImage'
      | 'defaultRavenImage'
      | 'defaultCorrectImage'
      | 'defaultWrongImage'
      | 'dailyLockMode'
      | 'allowedEmails'
    >
  >
): Promise<void> {
  const calendarRef = doc(db, 'calendars', CALENDAR_ID);
  const nextAllowed = Array.from(
    new Set(
      [
        config.ownerEmail,
        config.ownerEmail.toLowerCase(),
        ...(updates.allowedEmails ?? config.allowedEmails),
      ]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);

  const sanitizeImg = (val: string | undefined): string => {
    const trimmed = (val ?? '').trim().slice(0, 200000);
    if (
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('/')
    ) {
      return trimmed;
    }
    return '';
  };

  const prevAllowedSorted = [...config.allowedEmails].map((e) => e.trim().toLowerCase()).sort().join(',');
  const nextAllowedSorted = [...nextAllowed].sort().join(',');
  const allowedEmailsChanged =
    updates.allowedEmails !== undefined && prevAllowedSorted !== nextAllowedSorted;

  const nextTitle =
    (updates.title ?? config.title).trim().slice(0, 100) || 'Drillenissen på Dyrlægerækken';
  const nextSubtitle =
    (updates.subtitle ?? config.subtitle).trim().slice(0, 1200) || config.subtitle;
  const nextHeroImage = sanitizeImg(updates.heroImage ?? config.heroImage);

  try {
    const batch = writeBatch(db);
    batch.update(calendarRef, {
      title: nextTitle,
      subtitle: nextSubtitle,
      recipientName:
        (updates.recipientName ?? config.recipientName).trim().slice(0, 60) || 'Mette Mi',
      helperName: (updates.helperName ?? config.helperName).trim().slice(0, 60) || 'Raven',
      doorsHeading: (updates.doorsHeading ?? config.doorsHeading ?? '').trim().slice(0, 100),
      doorsSubheading: (updates.doorsSubheading ?? config.doorsSubheading ?? '')
        .trim()
        .slice(0, 160),
      storyTitle: (updates.storyTitle ?? config.storyTitle ?? 'Historien om Rudolfus')
        .trim()
        .slice(0, 100),
      storyIntro: (updates.storyIntro ?? config.storyIntro ?? '').trim().slice(0, 1200),
      heroImage: nextHeroImage,
      defaultGiftImage: sanitizeImg(updates.defaultGiftImage ?? config.defaultGiftImage),
      defaultRavenImage: sanitizeImg(updates.defaultRavenImage ?? config.defaultRavenImage),
      defaultCorrectImage: sanitizeImg(updates.defaultCorrectImage ?? config.defaultCorrectImage),
      defaultWrongImage: sanitizeImg(updates.defaultWrongImage ?? config.defaultWrongImage),
      dailyLockMode: updates.dailyLockMode ?? config.dailyLockMode,
      allowedEmails: nextAllowed,
      updatedAt: serverTimestamp(),
    });

    const publicRef = doc(db, 'publicFrontpages', CALENDAR_ID);
    batch.set(publicRef, {
      title: nextTitle,
      subtitle: nextSubtitle,
      heroImage: nextHeroImage,
      updatedAt: serverTimestamp(),
    });

    if (allowedEmailsChanged) {
      const doorsSnap = await getDocs(collection(db, 'calendars', CALENDAR_ID, 'doors'));
      doorsSnap.forEach((d) => {
        batch.update(d.ref, {
          allowedEmails: nextAllowed,
          updatedAt: serverTimestamp(),
        });
      });

      const progressSnap = await getDocs(collection(db, 'calendars', CALENDAR_ID, 'progress'));
      progressSnap.forEach((p) => {
        batch.update(p.ref, {
          allowedEmails: nextAllowed,
          updatedAt: serverTimestamp(),
        });
      });

      const userProgressSnap = await getDocs(
        collection(db, 'calendars', CALENDAR_ID, 'userProgress')
      );
      userProgressSnap.forEach((p) => {
        batch.update(p.ref, {
          allowedEmails: nextAllowed,
          updatedAt: serverTimestamp(),
        });
      });

      const storySnap = await getDocs(collection(db, 'calendars', CALENDAR_ID, 'storyBlocks'));
      storySnap.forEach((s) => {
        batch.update(s.ref, {
          allowedEmails: nextAllowed,
          updatedAt: serverTimestamp(),
        });
      });

      const doorBlocksSnap = await getDocs(
        collection(db, 'calendars', CALENDAR_ID, 'doorBlocks')
      );
      doorBlocksSnap.forEach((b) => {
        batch.update(b.ref, {
          allowedEmails: nextAllowed,
          updatedAt: serverTimestamp(),
        });
      });

      const gallerySnap = await getDocs(collection(db, 'calendars', CALENDAR_ID, 'galleryItems'));
      gallerySnap.forEach((g) => {
        batch.update(g.ref, {
          allowedEmails: nextAllowed,
          updatedAt: serverTimestamp(),
        });
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `calendars/${CALENDAR_ID}`);
  }
}

export async function saveStory(params: {
  config: CalendarConfig;
  storyTitle: string;
  storyIntro: string;
  blocks: Array<Pick<StoryBlock, 'id' | 'heading' | 'text' | 'image'>>;
  existingBlockIds: string[];
}): Promise<void> {
  const { config, storyTitle, storyIntro, blocks, existingBlockIds } = params;
  const calendarRef = doc(db, 'calendars', CALENDAR_ID);
  const nextAllowed = Array.from(
    new Set(
      [
        config.ownerEmail,
        config.ownerEmail.toLowerCase(),
        ...config.allowedEmails,
      ]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);

  const keptIds = new Set<string>();
  try {
    const batch = writeBatch(db);
    batch.update(calendarRef, {
      storyTitle: storyTitle.trim().slice(0, 100) || 'Historien om Rudolfus',
      storyIntro: storyIntro.trim().slice(0, 1200),
      updatedAt: serverTimestamp(),
    });

    blocks.slice(0, 100).forEach((block, index) => {
      const safeId = block.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `block_${index + 1}`;
      keptIds.add(safeId);
      const blockRef = doc(db, 'calendars', CALENDAR_ID, 'storyBlocks', safeId);
      batch.set(blockRef, {
        order: index,
        heading: block.heading.trim().slice(0, 120),
        text: block.text.trim().slice(0, 4000),
        image: sanitizeImageValue(block.image),
        ownerUid: config.ownerUid,
        allowedEmails: nextAllowed,
        updatedAt: serverTimestamp(),
      });
    });

    existingBlockIds.forEach((oldId) => {
      if (!keptIds.has(oldId)) {
        const oldRef = doc(db, 'calendars', CALENDAR_ID, 'storyBlocks', oldId);
        batch.delete(oldRef);
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `calendars/${CALENDAR_ID}/storyBlocks`);
  }
}

export async function saveDoorBlocks(params: {
  config: CalendarConfig;
  day: number;
  blocks: Array<Pick<DoorBlock, 'id' | 'heading' | 'text' | 'image'>>;
  existingBlockIds: string[];
}): Promise<void> {
  const { config, day, blocks, existingBlockIds } = params;
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  const dayPrefix = `d${String(safeDay).padStart(2, '0')}_`;
  const nextAllowed = Array.from(
    new Set(
      [
        config.ownerEmail,
        config.ownerEmail.toLowerCase(),
        ...config.allowedEmails,
      ]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);

  const keptIds = new Set<string>();
  const cleanExisting = new Set(existingBlockIds);
  try {
    const batch = writeBatch(db);

    blocks.slice(0, 100).forEach((block, index) => {
      const sanitizedRaw = block.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const baseId =
        sanitizedRaw && cleanExisting.has(sanitizedRaw)
          ? sanitizedRaw
          : sanitizedRaw && sanitizedRaw.startsWith(dayPrefix)
            ? sanitizedRaw.slice(0, 128)
            : `${dayPrefix}${sanitizedRaw || `block_${Date.now()}_${index + 1}`}`.slice(0, 128);
      keptIds.add(baseId);
      const blockRef = doc(db, 'calendars', CALENDAR_ID, 'doorBlocks', baseId);
      batch.set(blockRef, {
        day: safeDay,
        order: index,
        heading: block.heading.trim().slice(0, 120),
        text: block.text.trim().slice(0, 4000),
        image: sanitizeImageValue(block.image),
        ownerUid: config.ownerUid,
        allowedEmails: nextAllowed,
        updatedAt: serverTimestamp(),
      });
    });

    existingBlockIds.forEach((oldId) => {
      if (!keptIds.has(oldId)) {
        const oldRef = doc(db, 'calendars', CALENDAR_ID, 'doorBlocks', oldId);
        batch.delete(oldRef);
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `calendars/${CALENDAR_ID}/doorBlocks`);
  }
}

export async function addGalleryItems(params: {
  config: CalendarConfig;
  items: Array<{ image: string; caption?: string }>;
  startOrder: number;
}): Promise<void> {
  const { config, items, startOrder } = params;
  const nextAllowed = Array.from(
    new Set(
      [
        config.ownerEmail,
        config.ownerEmail.toLowerCase(),
        ...config.allowedEmails,
      ]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);

  const validItems = items
    .map((it) => ({
      image: sanitizeImageValue(it.image),
      caption: (it.caption ?? '').trim().slice(0, 200),
    }))
    .filter((it) => it.image.length > 0);

  if (validItems.length === 0) return;

  try {
    const batch = writeBatch(db);
    validItems.forEach((item, idx) => {
      const id = `gal_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`;
      const ref = doc(db, 'calendars', CALENDAR_ID, 'galleryItems', id);
      const order = Math.min(500, Math.max(0, startOrder + idx));
      batch.set(ref, {
        order,
        image: item.image,
        caption: item.caption,
        ownerUid: config.ownerUid,
        allowedEmails: nextAllowed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `calendars/${CALENDAR_ID}/galleryItems`);
  }
}

export async function updateGalleryItemCaption(
  item: GalleryItem,
  caption: string
): Promise<void> {
  const ref = doc(db, 'calendars', CALENDAR_ID, 'galleryItems', item.id);
  try {
    await updateDoc(ref, {
      caption: caption.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `calendars/${CALENDAR_ID}/galleryItems/${item.id}`
    );
  }
}

export async function deleteGalleryItem(itemId: string): Promise<void> {
  const ref = doc(db, 'calendars', CALENDAR_ID, 'galleryItems', itemId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `calendars/${CALENDAR_ID}/galleryItems/${itemId}`
    );
  }
}

export async function syncPublicFrontpage(frontpage: {
  title: string;
  subtitle: string;
  heroImage?: string;
}): Promise<void> {
  const publicRef = doc(db, 'publicFrontpages', CALENDAR_ID);
  try {
    await setDoc(publicRef, {
      title: frontpage.title.trim().slice(0, 100) || 'Drillenissen på Dyrlægerækken',
      subtitle: frontpage.subtitle.trim().slice(0, 1200) || 'Drillenissens julekalender',
      heroImage: sanitizeImageValue(frontpage.heroImage),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicFrontpages/${CALENDAR_ID}`);
  }
}

export async function saveCalendarDoor(
  door: Omit<CalendarDoor, 'updatedAt'>
): Promise<void> {
  const doorId = doorIdFromDay(door.day);
  const doorRef = doc(db, 'calendars', CALENDAR_ID, 'doors', doorId);
  const sanitized = sanitizeDoorPayload(door);

  try {
    await setDoc(doorRef, {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `calendars/${CALENDAR_ID}/doors/${doorId}`
    );
  }
}

export async function getDoorAudio(day: number): Promise<DoorAudio | null> {
  const doorId = doorIdFromDay(day);
  const audioRef = doc(db, 'calendars', CALENDAR_ID, 'doorAudio', doorId);
  try {
    const snap = await getDoc(audioRef);
    if (!snap.exists()) return null;
    return snap.data() as DoorAudio;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `calendars/${CALENDAR_ID}/doorAudio/${doorId}`
    );
  }
}

export async function saveDoorAudio(params: {
  day: number;
  audioData: string;
  fileName: string;
  ownerUid: string;
}): Promise<void> {
  const { day, audioData, fileName, ownerUid } = params;
  const doorId = doorIdFromDay(day);
  const audioRef = doc(db, 'calendars', CALENDAR_ID, 'doorAudio', doorId);
  const cleanAudio = sanitizeAudioValue(audioData);
  if (!cleanAudio) {
    throw new Error('Ugyldig lydfil eller lyd-link.');
  }
  const cleanName = fileName.trim().slice(0, 160);

  try {
    await setDoc(audioRef, {
      day: Math.min(24, Math.max(1, Math.round(day))),
      audioData: cleanAudio,
      fileName: cleanName,
      ownerUid: ownerUid.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `calendars/${CALENDAR_ID}/doorAudio/${doorId}`
    );
  }
}

export async function deleteDoorAudio(day: number): Promise<void> {
  const doorId = doorIdFromDay(day);
  const audioRef = doc(db, 'calendars', CALENDAR_ID, 'doorAudio', doorId);
  try {
    await deleteDoc(audioRef);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `calendars/${CALENDAR_ID}/doorAudio/${doorId}`
    );
  }
}

export async function copyCalendarDoor(params: {
  config: CalendarConfig;
  sourceDoor: Omit<CalendarDoor, 'updatedAt'>;
  sourceAudioData?: string;
  sourceAudioName?: string;
  sourceBlocks?: Array<Pick<DoorBlock, 'id' | 'heading' | 'text' | 'image'>>;
  targetDay: number;
  targetOwnerUid: string;
  allowedEmails: string[];
  targetHasExistingAudio?: boolean;
  targetExistingBlockIds?: string[];
}): Promise<{ copiedAudio: boolean; audioData: string; audioName: string }> {
  const {
    config,
    sourceDoor,
    sourceAudioData,
    sourceAudioName,
    sourceBlocks,
    targetDay,
    targetOwnerUid,
    allowedEmails,
    targetHasExistingAudio,
    targetExistingBlockIds = [],
  } = params;

  const needsAudio =
    sourceDoor.taskType === 'guess_sound' ||
    Boolean(sourceDoor.taskAudioName?.trim()) ||
    Boolean(sourceAudioData?.trim());

  let resolvedAudioData = (sourceAudioData ?? '').trim();
  let resolvedAudioName = (sourceAudioName ?? sourceDoor.taskAudioName ?? '').trim();
  let copiedAudio = false;

  if (needsAudio) {
    if (!resolvedAudioData) {
      const existingAudio = await getDoorAudio(sourceDoor.day);
      if (existingAudio) {
        resolvedAudioData = existingAudio.audioData.trim();
        resolvedAudioName = (existingAudio.fileName || resolvedAudioName).trim();
      }
    }

    if (sourceDoor.taskType === 'guess_sound' && !resolvedAudioData) {
      throw new Error(
        `Låge ${sourceDoor.day} er af typen "Gæt en lyd", men mangler en lydfil. Gem eller upload en lyd på låge ${sourceDoor.day} først.`
      );
    }

    if (resolvedAudioData) {
      const finalAudioName = resolvedAudioName || 'Lydfil';
      await saveDoorAudio({
        day: targetDay,
        audioData: resolvedAudioData,
        fileName: finalAudioName,
        ownerUid: targetOwnerUid,
      });
      resolvedAudioName = finalAudioName;
      copiedAudio = true;
    } else if (targetHasExistingAudio) {
      await deleteDoorAudio(targetDay);
    }
  } else if (targetHasExistingAudio) {
    await deleteDoorAudio(targetDay);
  }

  if (sourceDoor.taskType === 'text_images') {
    const blocksToCopy = (sourceBlocks ?? []).map((b, idx) => ({
      id: `d${String(targetDay).padStart(2, '0')}_cp_${Date.now()}_${idx + 1}`,
      heading: b.heading,
      text: b.text,
      image: b.image,
    }));
    await saveDoorBlocks({
      config: { ...config, ownerUid: targetOwnerUid, allowedEmails },
      day: targetDay,
      blocks: blocksToCopy,
      existingBlockIds: targetExistingBlockIds,
    });
  } else if (targetExistingBlockIds.length > 0) {
    await saveDoorBlocks({
      config: { ...config, ownerUid: targetOwnerUid, allowedEmails },
      day: targetDay,
      blocks: [],
      existingBlockIds: targetExistingBlockIds,
    });
  }

  await saveCalendarDoor({
    ...sourceDoor,
    day: targetDay,
    taskAudioName: copiedAudio ? resolvedAudioName : '',
    ownerUid: targetOwnerUid,
    allowedEmails,
  });

  return {
    copiedAudio,
    audioData: copiedAudio ? resolvedAudioData : '',
    audioName: copiedAudio ? resolvedAudioName : '',
  };
}

export async function backfillDoorFeedbackImages(params: {
  config: CalendarConfig;
  doors: CalendarDoor[];
}): Promise<void> {
  const { config, doors } = params;
  const needsConfigBackfill =
    config.defaultCorrectImage === undefined || config.defaultWrongImage === undefined;
  const doorsNeedingBackfill = doors.filter(
    (d) => d.correctImage === undefined || d.wrongImage === undefined
  );

  if (!needsConfigBackfill && doorsNeedingBackfill.length === 0) return;

  try {
    const batch = writeBatch(db);
    if (needsConfigBackfill) {
      batch.update(doc(db, 'calendars', CALENDAR_ID), {
        ...(!config.defaultCorrectImage
          ? { defaultCorrectImage: DEFAULT_RIGTIG_IMG }
          : {}),
        ...(config.defaultWrongImage === undefined
          ? { defaultWrongImage: DEFAULT_FORKERT_IMG }
          : {}),
        updatedAt: serverTimestamp(),
      });
    }

    for (const door of doorsNeedingBackfill) {
      const doorRef = doc(db, 'calendars', CALENDAR_ID, 'doors', doorIdFromDay(door.day));
      const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (door.correctImage === undefined || (door.wrongImage === undefined && !door.correctImage)) {
        patch.correctImage = DEFAULT_RIGTIG_IMG;
      }
      if (door.wrongImage === undefined) {
        patch.wrongImage = DEFAULT_FORKERT_IMG;
      }
      batch.update(doorRef, patch);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `calendars/${CALENDAR_ID}/doors`);
  }
}

export async function recordRavenHelper(params: {
  day: number;
  user: User;
  config: CalendarConfig;
  existingProgress?: DoorProgress;
  effectiveDateKey: string;
}): Promise<void> {
  const { day, user, config, existingProgress, effectiveDateKey } = params;
  const progressId = userProgressDocId(user.uid, day);
  const progressRef = doc(db, 'calendars', CALENDAR_ID, 'userProgress', progressId);
  const nextAllowed = Array.from(
    new Set(
      [config.ownerEmail, config.ownerEmail.toLowerCase(), ...config.allowedEmails]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);

  try {
    if (!existingProgress || !existingProgress.uid) {
      await setDoc(progressRef, {
        uid: user.uid,
        day,
        solved: Boolean(existingProgress?.solved),
        ravenHelped: true,
        openedDateKey: existingProgress?.openedDateKey || effectiveDateKey,
        solvedByUid: user.uid,
        ownerUid: config.ownerUid,
        allowedEmails: nextAllowed,
        solvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!existingProgress.ravenHelped) {
      await updateDoc(progressRef, {
        ravenHelped: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `calendars/${CALENDAR_ID}/userProgress/${progressId}`
    );
  }
}

export async function markDoorSolved(params: {
  day: number;
  user: User;
  config: CalendarConfig;
  existingProgress?: DoorProgress;
  effectiveDateKey: string;
  ravenHelped: boolean;
}): Promise<void> {
  const { day, user, config, existingProgress, effectiveDateKey, ravenHelped } = params;
  const progressId = userProgressDocId(user.uid, day);
  const progressRef = doc(db, 'calendars', CALENDAR_ID, 'userProgress', progressId);
  const nextAllowed = Array.from(
    new Set(
      [config.ownerEmail, config.ownerEmail.toLowerCase(), ...config.allowedEmails]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);

  try {
    if (!existingProgress || !existingProgress.uid) {
      await setDoc(progressRef, {
        uid: user.uid,
        day,
        solved: true,
        ravenHelped: Boolean(existingProgress?.ravenHelped || ravenHelped),
        openedDateKey: effectiveDateKey,
        solvedByUid: user.uid,
        ownerUid: config.ownerUid,
        allowedEmails: nextAllowed,
        solvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!existingProgress.solved) {
      await updateDoc(progressRef, {
        solved: true,
        ravenHelped: existingProgress.ravenHelped || ravenHelped,
        openedDateKey: effectiveDateKey,
        solvedByUid: user.uid,
        solvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `calendars/${CALENDAR_ID}/userProgress/${progressId}`
    );
  }
}

export async function resetAllProgress(): Promise<void> {
  const path = `calendars/${CALENDAR_ID}/userProgress`;
  try {
    const userProgressSnap = await getDocs(
      collection(db, 'calendars', CALENDAR_ID, 'userProgress')
    );
    for (const item of userProgressSnap.docs) {
      await deleteDoc(item.ref);
    }

    const legacyProgressSnap = await getDocs(
      collection(db, 'calendars', CALENDAR_ID, 'progress')
    );
    for (const item of legacyProgressSnap.docs) {
      await deleteDoc(item.ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function markUserStartedCalendar(params: {
  user: User;
  config: CalendarConfig;
}): Promise<void> {
  const { user, config } = params;
  const stateRef = doc(db, 'calendars', CALENDAR_ID, 'userStates', user.uid);
  try {
    await setDoc(
      stateRef,
      {
        uid: user.uid,
        hasStartedCalendar: true,
        ownerUid: config.ownerUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `calendars/${CALENDAR_ID}/userStates/${user.uid}`
    );
  }
}

export async function importBackupPlan(
  plan: CalendarBackupPlan,
  user: User,
  existingConfig?: CalendarConfig | null
): Promise<void> {
  const exactEmail = (user.email ?? '').trim();
  const lowerEmail = exactEmail.toLowerCase();
  const allowedEmails = Array.from(
    new Set(
      [exactEmail, lowerEmail, ...(plan.config.allowedEmails ?? [])]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 10);
  const ownerUid = existingConfig?.ownerUid ?? user.uid;
  const ownerEmail = existingConfig?.ownerEmail ?? exactEmail;

  try {
    const calendarRef = doc(db, 'calendars', CALENDAR_ID);
    if (existingConfig) {
      await updateDoc(calendarRef, {
        title: (plan.config.title || 'Drillenissen på Dyrlægerækken').slice(0, 100),
        subtitle: (plan.config.subtitle || '').slice(0, 1200),
        recipientName: (plan.config.recipientName || 'Mette Mi').slice(0, 60),
        helperName: (plan.config.helperName || 'Raven').slice(0, 60),
        doorsHeading: (plan.config.doorsHeading ?? '').slice(0, 100),
        doorsSubheading: (plan.config.doorsSubheading ?? '').slice(0, 160),
        heroImage: sanitizeImageValue(plan.config.heroImage),
        defaultGiftImage: sanitizeImageValue(plan.config.defaultGiftImage),
        defaultRavenImage: sanitizeImageValue(plan.config.defaultRavenImage),
        defaultCorrectImage: sanitizeImageValue(plan.config.defaultCorrectImage),
        defaultWrongImage: sanitizeImageValue(plan.config.defaultWrongImage),
        dailyLockMode: plan.config.dailyLockMode === 'catch_up' ? 'catch_up' : 'strict_daily',
        allowedEmails,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(calendarRef, {
        title: (plan.config.title || 'Drillenissen på Dyrlægerækken').slice(0, 100),
        subtitle: (plan.config.subtitle || '').slice(0, 1200),
        recipientName: (plan.config.recipientName || 'Mette Mi').slice(0, 60),
        helperName: (plan.config.helperName || 'Raven').slice(0, 60),
        doorsHeading: (plan.config.doorsHeading ?? '').slice(0, 100),
        doorsSubheading: (plan.config.doorsSubheading ?? '').slice(0, 160),
        heroImage: sanitizeImageValue(plan.config.heroImage),
        defaultGiftImage: sanitizeImageValue(plan.config.defaultGiftImage),
        defaultRavenImage: sanitizeImageValue(plan.config.defaultRavenImage),
        defaultCorrectImage: sanitizeImageValue(plan.config.defaultCorrectImage),
        defaultWrongImage: sanitizeImageValue(plan.config.defaultWrongImage),
        dailyLockMode: plan.config.dailyLockMode === 'catch_up' ? 'catch_up' : 'strict_daily',
        ownerUid,
        ownerEmail,
        allowedEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'publicFrontpages', CALENDAR_ID), {
      title: (plan.config.title || 'Drillenissen på Dyrlægerækken').slice(0, 100),
      subtitle: (plan.config.subtitle || 'Drillenissens julekalender').slice(0, 1200),
      heroImage: sanitizeImageValue(plan.config.heroImage),
      updatedAt: serverTimestamp(),
    });
    for (const doorItem of plan.doors.slice(0, 24)) {
      const cleanDoor = sanitizeDoorPayload({
        ...doorItem,
        ownerUid,
        allowedEmails,
      });
      const doorRef = doc(db, 'calendars', CALENDAR_ID, 'doors', doorIdFromDay(cleanDoor.day));
      batch.set(doorRef, {
        ...cleanDoor,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `calendars/${CALENDAR_ID}`);
  }
}
