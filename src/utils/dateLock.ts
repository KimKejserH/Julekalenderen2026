import type { CalendarDoor, DailyLockMode, DoorProgress } from '../types/calendar';

export const ADMIN_CODE = 'jul2026';
export const CALENDAR_ID = 'jul2026';
export const BOOTSTRAP_ADMIN_EMAIL = 'kimkejserh@gmail.com';

export function doorIdFromDay(day: number): string {
  return `day_${String(day).padStart(2, '0')}`;
}

export function userProgressDocId(uid: string, day: number): string {
  return `${uid}_${doorIdFromDay(day)}`;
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

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = Math.abs(seed) + 137;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function scrambleWordsDeterministically(sentence: string, seed: number): string[] {
  const words = sentence
    .trim()
    .replace(/[.,!?;:]+$/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length <= 1) return words;

  let shuffled = seededShuffle(words, seed);
  const originalLower = words.map((w) => w.toLowerCase()).join(' ');
  const shuffledLower = shuffled.map((w) => w.toLowerCase()).join(' ');
  if (shuffledLower === originalLower) {
    shuffled = [...words.slice(1), words[0]];
  }
  return shuffled;
}

export function scrambleWordsThoroughly(
  sentence: string,
  previousOrder?: string[]
): string[] {
  const words = sentence
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[.,!?;:]+|[.,!?;:]+$/g, ''))
    .filter(Boolean)
    .slice(0, 20);

  if (words.length <= 1) return words;

  const originalLower = words.map((w) => w.toLowerCase()).join(' ');
  const prevLower = previousOrder?.map((w) => w.toLowerCase()).join(' ') ?? '';

  if (words.length === 2) {
    return [words[1], words[0]];
  }

  const indexed = words.map((word, idx) => ({ word, idx }));
  let best = indexed.map((item) => item.word);
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < 30; attempt++) {
    const candidate = [...indexed];
    for (let i = candidate.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = candidate[i];
      candidate[i] = candidate[j];
      candidate[j] = tmp;
    }

    const candidateLower = candidate.map((c) => c.word.toLowerCase()).join(' ');
    if (candidateLower === originalLower) continue;

    let penalty = 0;
    if (prevLower && candidateLower === prevLower) {
      penalty += 50;
    }
    for (let i = 0; i < candidate.length; i++) {
      if (candidate[i].idx === i) penalty += 10;
      if (i > 0 && candidate[i].idx === candidate[i - 1].idx + 1) penalty += 6;
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      best = candidate.map((c) => c.word);
      if (penalty === 0) break;
    }
  }

  if (best.map((w) => w.toLowerCase()).join(' ') === originalLower) {
    return [...words.slice(1), words[0]];
  }

  return best;
}

export function scrambleLettersDeterministically(word: string, seed: number): string[] {
  const chars = Array.from(word.trim().toUpperCase().replace(/\s+/g, ''));
  if (chars.length <= 1) return chars;

  let shuffled = seededShuffle(chars, seed);
  if (shuffled.join('') === chars.join('')) {
    shuffled = [...chars.slice(1), chars[0]];
  }
  return shuffled;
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

  const isTextImages = door.taskType === 'text_images';

  return {
    day: Math.min(24, Math.max(1, Math.round(door.day))),
    title: door.title.trim().slice(0, 100) || `Låge ${door.day}`,
    nisseMessage: isTextImages
      ? door.nisseMessage.trim().slice(0, 1200)
      : door.nisseMessage.trim().slice(0, 1200) || 'Hilsen Drillenissen!',
    taskType: door.taskType,
    prompt: isTextImages
      ? door.prompt.trim().slice(0, 1200)
      : door.prompt.trim().slice(0, 1200) || 'Løs dagens nisseopgave!',
    acceptedAnswers: isTextImages
      ? []
      : door.acceptedAnswers
          .map((a) => a.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 10),
    quizOptions: isTextImages
      ? []
      : door.quizOptions
          .map((o) => o.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 20),
    correctOptionIndex: isTextImages
      ? 0
      : Math.min(5, Math.max(0, Math.round(door.correctOptionIndex))),
    hint: isTextImages ? '' : door.hint.trim().slice(0, 600),
    ravenTask: door.ravenTask.trim().slice(0, 300) || 'Giv mor et stort julekram!',
    ravenButtonLabel: door.ravenButtonLabel.trim().slice(0, 80) || 'Raven har hjulpet!',
    hidingSpot: isTextImages
      ? ''
      : door.hidingSpot.trim().slice(0, 1000) || 'Kig i skabet i entreen!',
    giftNote: door.giftNote.trim().slice(0, 600),
    taskImage: sanitizeImg(door.taskImage),
    revealImage: sanitizeImg(door.revealImage),
    correctImage: sanitizeImg(door.correctImage),
    wrongImage: sanitizeImg(door.wrongImage),
    nisseImage: sanitizeImg(door.nisseImage),
    taskAudioName: (door.taskAudioName ?? '').trim().slice(0, 160),
    ownerUid: door.ownerUid.slice(0, 128),
    allowedEmails: door.allowedEmails
      .map((e) => e.trim().toLowerCase().slice(0, 128))
      .filter(Boolean)
      .slice(0, 10),
  };
}
