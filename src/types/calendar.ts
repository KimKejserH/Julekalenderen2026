export type TaskType =
  | 'riddle'
  | 'quiz'
  | 'word_order'
  | 'fill_blank'
  | 'anagram'
  | 'true_false'
  | 'hunt'
  | 'kindness'
  | 'guess_sound'
  | 'text_images';

export type DailyLockMode = 'strict_daily' | 'catch_up';

export interface CalendarConfig {
  title: string;
  subtitle: string;
  recipientName: string;
  helperName: string;
  doorsHeading?: string;
  doorsSubheading?: string;
  storyTitle?: string;
  storyIntro?: string;
  heroImage?: string;
  defaultGiftImage?: string;
  defaultRavenImage?: string;
  defaultCorrectImage?: string;
  defaultWrongImage?: string;
  dailyLockMode: DailyLockMode;
  ownerUid: string;
  ownerEmail: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoryBlock {
  id: string;
  order: number;
  heading: string;
  text: string;
  image: string;
  ownerUid: string;
  allowedEmails: string[];
  updatedAt?: unknown;
}

export interface DoorBlock {
  id: string;
  day: number;
  order: number;
  heading: string;
  text: string;
  image: string;
  ownerUid: string;
  allowedEmails: string[];
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  order: number;
  image: string;
  caption: string;
  ownerUid: string;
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
  correctImage?: string;
  wrongImage?: string;
  nisseImage?: string;
  taskAudioName?: string;
  ownerUid: string;
  allowedEmails: string[];
  updatedAt?: unknown;
}

export interface DoorAudio {
  day: number;
  audioData: string;
  fileName: string;
  ownerUid: string;
  updatedAt?: unknown;
}

export interface DoorProgress {
  uid?: string;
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
