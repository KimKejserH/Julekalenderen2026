import type { CalendarDoor, DailyLockMode, DoorProgress } from '../types/calendar';

export const ADMIN_CODE = 'jul2026';
export const CALENDAR_ID = 'jul2026';
export const BOOTSTRAP_ADMIN_EMAIL = 'kimkejserh@gmail.com';

export function doorIdFromDay(day: number): string {
  return `day_${String(day).padStart(2, '0')}`;
}

export function getCopenhagenDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  dateKey: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Copenhagen',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '11');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '28');
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, dateKey };
}

export function getCurrentVisibleDoorDay(date: Date = new Date()): number {
  const real = getCopenhagenDateParts(date);
  if (real.year < 2026 || (real.year === 2026 && real.month < 12)) {
    return 1;
  }
  if (real.year === 2026 && real.month === 12) {
    return Math.min(24, Math.max(1, real.day));
  }
  return 24;
}

export interface DoorAvailability {
  canOpen: boolean;
  status: 'solved' | 'available' | 'locked_future' | 'locked_daily_limit';
  reason: string;
}

export function getDoorAvailability(params: {
  day: number;
  dailyLockMode: DailyLockMode;
  progressMap: Record<number, DoorProgress>;
  simulatedDay: number | null; // null = real Copenhagen time, 1..24 = simulated Dec day, 99 = unlock all preview
}): DoorAvailability {
  const { day, dailyLockMode, progressMap, simulatedDay } = params;
  const progress = progressMap[day];

  if (progress?.solved) {
    return {
      canOpen: true,
      status: 'solved',
      reason: 'Gave fundet',
    };
  }

  // Admin preview unlock all
  if (simulatedDay === 99) {
    return {
      canOpen: true,
      status: 'available',
      reason: 'Klar i test-tilstand',
    };
  }

  const real = getCopenhagenDateParts();
  let effectiveDecDay = 0;
  let effectiveDateKey = real.dateKey;

  if (simulatedDay !== null && simulatedDay >= 1 && simulatedDay <= 24) {
    effectiveDecDay = simulatedDay;
    effectiveDateKey = `2026-12-${String(simulatedDay).padStart(2, '0')}`;
  } else {
    if (real.year > 2026) {
      effectiveDecDay = 24;
    } else if (real.year === 2026 && real.month === 12) {
      effectiveDecDay = Math.min(24, real.day);
    } else {
      effectiveDecDay = 0;
    }
  }

  if (day > effectiveDecDay) {
    return {
      canOpen: false,
      status: 'locked_future',
      reason:
        effectiveDecDay === 0
          ? `Drillenissen varmer op — lågen åbner ${day}. december`
          : `Drillenissen vogter stadig denne låge til ${day}. december`,
    };
  }

  // Enforce max 1 new door solved per day if strict_daily is active
  if (dailyLockMode === 'strict_daily') {
    const solvedToday = Object.values(progressMap).some(
      (item) => item.solved && item.openedDateKey === effectiveDateKey && item.day !== day
    );
    if (solvedToday) {
      return {
        canOpen: false,
        status: 'locked_daily_limit',
        reason: 'I har allerede åbnet dagens låge i dag — næste låge venter i morgen',
      };
    }
  }

  return {
    canOpen: true,
    status: 'available',
    reason: day === effectiveDecDay ? 'Klar i dag' : 'Klar til at åbne',
  };
}

export function getEffectiveDateKey(simulatedDay: number | null): string {
  if (simulatedDay !== null && simulatedDay >= 1 && simulatedDay <= 24) {
    return `2026-12-${String(simulatedDay).padStart(2, '0')}`;
  }
  if (simulatedDay === 99) {
    return '2026-12-24';
  }
  return getCopenhagenDateParts().dateKey;
}

export function normalizeAnswer(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[.,!?'"():;]/g, '')
    .replace(/\s+/g, ' ');
}

export function sanitizeDoorPayload(
  door: Omit<CalendarDoor, 'updatedAt'>
): Omit<CalendarDoor, 'updatedAt'> {
  const sanitizeImg = (raw: string | undefined): string => {
    const trimmed = (raw ?? '').trim().slice(0, 200000);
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

  return {
    day: Math.min(24, Math.max(1, Math.round(door.day))),
    title: door.title.trim().slice(0, 100) || `Låge ${door.day}`,
    nisseMessage: door.nisseMessage.trim().slice(0, 1200) || 'Hilsen Drillenissen!',
    taskType: door.taskType,
    prompt: door.prompt.trim().slice(0, 1200) || 'Løs dagens nisseopgave!',
    acceptedAnswers: door.acceptedAnswers
      .map((a) => a.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 10),
    quizOptions: door.quizOptions
      .map((o) => o.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 6),
    correctOptionIndex: Math.min(5, Math.max(0, Math.round(door.correctOptionIndex))),
    hint: door.hint.trim().slice(0, 600),
    ravenTask: door.ravenTask.trim().slice(0, 300) || 'Giv mor et stort julekram!',
    ravenButtonLabel: door.ravenButtonLabel.trim().slice(0, 80) || 'Raven har hjulpet!',
    hidingSpot: door.hidingSpot.trim().slice(0, 1000) || 'Kig i skabet i entreen!',
    giftNote: door.giftNote.trim().slice(0, 600),
    taskImage: sanitizeImg(door.taskImage),
    revealImage: sanitizeImg(door.revealImage),
    ownerUid: door.ownerUid.slice(0, 128),
    allowedEmails: door.allowedEmails
      .map((e) => e.trim().toLowerCase().slice(0, 128))
      .filter(Boolean)
      .slice(0, 10),
  };
}
