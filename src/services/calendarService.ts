import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DEFAULT_CONFIG_BASE, DEFAULT_DOOR_TEMPLATES } from '../data/defaultDoors';
import type {
  CalendarBackupPlan,
  CalendarConfig,
  CalendarDoor,
  DoorProgress,
} from '../types/calendar';
import { CALENDAR_ID, doorIdFromDay, sanitizeDoorPayload } from '../utils/dateLock';
import { sanitizeImageValue } from '../utils/imageHelper';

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
      | 'heroImage'
      | 'defaultGiftImage'
      | 'defaultRavenImage'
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
      heroImage: nextHeroImage,
      defaultGiftImage: sanitizeImg(updates.defaultGiftImage ?? config.defaultGiftImage),
      defaultRavenImage: sanitizeImg(updates.defaultRavenImage ?? config.defaultRavenImage),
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
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `calendars/${CALENDAR_ID}`);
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

export async function recordRavenHelper(params: {
  day: number;
  user: User;
  config: CalendarConfig;
  existingProgress?: DoorProgress;
  effectiveDateKey: string;
}): Promise<void> {
  const { day, user, config, existingProgress, effectiveDateKey } = params;
  const doorId = doorIdFromDay(day);
  const progressRef = doc(db, 'calendars', CALENDAR_ID, 'progress', doorId);

  try {
    if (!existingProgress) {
      await setDoc(progressRef, {
        day,
        solved: false,
        ravenHelped: true,
        openedDateKey: effectiveDateKey,
        solvedByUid: user.uid,
        ownerUid: config.ownerUid,
        allowedEmails: config.allowedEmails,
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
      `calendars/${CALENDAR_ID}/progress/${doorId}`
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
  const doorId = doorIdFromDay(day);
  const progressRef = doc(db, 'calendars', CALENDAR_ID, 'progress', doorId);

  try {
    if (!existingProgress) {
      await setDoc(progressRef, {
        day,
        solved: true,
        ravenHelped,
        openedDateKey: effectiveDateKey,
        solvedByUid: user.uid,
        ownerUid: config.ownerUid,
        allowedEmails: config.allowedEmails,
        solvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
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
      `calendars/${CALENDAR_ID}/progress/${doorId}`
    );
  }
}

export async function resetAllProgress(): Promise<void> {
  const path = `calendars/${CALENDAR_ID}/progress`;
  try {
    const snap = await getDocs(collection(db, 'calendars', CALENDAR_ID, 'progress'));
    for (const item of snap.docs) {
      await deleteDoc(item.ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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
