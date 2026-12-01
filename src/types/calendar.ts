export type TaskType =
  | 'riddle'
  | 'quiz'
  | 'word_order'
  | 'fill_blank'
  | 'anagram'
  | 'true_false'
  | 'hunt'
  | 'kindness';

export type DailyLockMode = 'strict_daily' | 'catch_up';

export interface CalendarConfig {
  title: string;
  subtitle: string;
  recipientName: string;
  helperName: string;
  doorsHeading?: string;
  doorsSubheading?: string;
  heroImage?: string;
  defaultGiftImage?: string;
  defaultRavenImage?: string;
  dailyLockMode: DailyLockMode;
  ownerUid: string;
  ownerEmail: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicFrontpage {
  title: string;
  subtitle: string;
  heroImage: string;
  updatedAt?: unknown;
}

export interface CalendarDoor {
  day: number;
  title: string;
  nisseMessage: string;
  taskType: TaskType;
  prompt: string;
  acceptedAnswers: string[];
  quizOptions: string[];
  correctOptionIndex: number;
  hint: string;
  ravenTask: string;
  ravenButtonLabel: string;
  hidingSpot: string;
  giftNote: string;
  taskImage?: string;
  revealImage?: string;
  ownerUid: string;
  allowedEmails: string[];
  updatedAt?: unknown;
}

export interface DoorProgress {
  day: number;
  solved: boolean;
  ravenHelped: boolean;
  openedDateKey: string;
  solvedByUid: string;
  ownerUid: string;
  allowedEmails: string[];
  solvedAt?: unknown;
  updatedAt?: unknown;
}

export interface CalendarBackupPlan {
  version: number;
  exportedAt: string;
  config: Omit<CalendarConfig, 'createdAt' | 'updatedAt' | 'ownerUid' | 'ownerEmail'>;
  doors: Array<Omit<CalendarDoor, 'ownerUid' | 'allowedEmails' | 'updatedAt'>>;
}
