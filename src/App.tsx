import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  BookOpen,
  Calendar,
  Check,
  ClipboardList,
  Edit3,
  Images,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import { DEFAULT_CONFIG_BASE, DEFAULT_DOOR_TEMPLATES } from './data/defaultDoors';
import type {
  CalendarConfig,
  CalendarDoor,
  DoorBlock,
  DoorProgress,
  GalleryItem,
  PublicFrontpage,
  StoryBlock,
} from './types/calendar';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  CALENDAR_ID,
  getCopenhagenDateParts,
  getCurrentVisibleDoorDay,
  getDoorAvailability,
  getEffectiveDateKey,
} from './utils/dateLock';
import {
  backfillDoorFeedbackImages,
  initializeDefaultCalendar,
  markDoorSolved,
  markUserStartedCalendar,
  saveCalendarConfig,
  syncPublicFrontpage,
} from './services/calendarService';
import { JulehjerteMark, SpruceDivider } from './components/DanishDecor';
import { DoorSheet } from './components/DoorSheet';
import { AdminCodeModal } from './components/AdminCodeModal';
import { AdminDrawer, type AdminTab } from './components/AdminDrawer';
import { PlanView } from './components/PlanView';
import { Snowfall } from './components/Snowfall';
import { StoryView } from './components/StoryView';
import { GalleryView } from './components/GalleryView';
import {
  hasPlayedWelcomeSound,
  isSoundEnabled,
  markWelcomeSoundHandled,
  playChristmasWelcomeSound,
  playDoorLockedSound,
  playDoorOpenSound,
  playSoftSparkleSound,
  preloadChristmasWelcomeSound,
  resetWelcomeSoundForSession,
  setSoundEnabled,
  startStoryMusic,
  stopChristmasWelcomeSound,
  stopStoryMusic,
  unlockChristmasAudio,
} from './utils/christmasSounds';
import {
  clearDoorAudioCache,
  playPreloadedDoorAudio,
  preloadDoorAudio,
  stopDoorAudioPlayback,
} from './utils/doorAudioCache';

const HERO_IMG = '/src/assets/images/hero_drillenisse_1795881068539.jpg';
const FRONTPAGE_CACHE_KEY = 'drillenissen_frontpage_cache_v1';
const STARTED_CALENDAR_KEY_PREFIX = 'drillenissen_started_calendar_v1_';
const RESTARTED_DOORS_KEY_PREFIX = 'drillenissen_restarted_doors_v1_';
const APP_VERSION = '1.12';

function readRestartedDoorsCache(uid: string): Record<number, boolean> {
  try {
    const raw = window.localStorage.getItem(`${RESTARTED_DOORS_KEY_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<number, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const day = Number(k);
      if (Number.isInteger(day) && day >= 1 && day <= 24 && v === true) {
        out[day] = true;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeRestartedDoorsCache(uid: string, map: Record<number, boolean>): void {
  try {
    window.localStorage.setItem(`${RESTARTED_DOORS_KEY_PREFIX}${uid}`, JSON.stringify(map));
  } catch {
    // Ignore localStorage access errors
  }
}

function readStartedCalendarCache(uid: string): boolean {
  try {
    return window.localStorage.getItem(`${STARTED_CALENDAR_KEY_PREFIX}${uid}`) === 'true';
  } catch {
    return false;
  }
}

function writeStartedCalendarCache(uid: string): void {
  try {
    window.localStorage.setItem(`${STARTED_CALENDAR_KEY_PREFIX}${uid}`, 'true');
  } catch {
    // Ignore localStorage access errors
  }
}

function readFrontpageCache(): PublicFrontpage | null {
  try {
    const raw = window.localStorage.getItem(FRONTPAGE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicFrontpage>;
    if (typeof parsed.title === 'string' && typeof parsed.subtitle === 'string') {
      return {
        title: parsed.title,
        subtitle: parsed.subtitle,
        heroImage: typeof parsed.heroImage === 'string' ? parsed.heroImage : '',
      };
    }
  } catch {
    // Ignore localStorage access errors
  }
  return null;
}

function writeFrontpageCache(frontpage: PublicFrontpage): void {
  try {
    window.localStorage.setItem(
      FRONTPAGE_CACHE_KEY,
      JSON.stringify({
        title: frontpage.title,
        subtitle: frontpage.subtitle,
        heroImage: frontpage.heroImage,
      })
    );
  } catch {
    // Ignore quota/storage errors
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [config, setConfig] = useState<CalendarConfig | null>(null);
  const [configMissing, setConfigMissing] = useState(false);
  const [initializingCalendar, setInitializingCalendar] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const hasAttemptedInitRef = React.useRef(false);
  const hasSyncedDec1Ref = React.useRef(false);
  const hasSyncedFeedbackImgsRef = React.useRef(false);
  const [doors, setDoors] = useState<CalendarDoor[]>([]);
  const [doorBlocks, setDoorBlocks] = useState<DoorBlock[]>([]);
  const [storyBlocks, setStoryBlocks] = useState<StoryBlock[]>([]);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [userProgressMap, setUserProgressMap] = useState<Record<number, DoorProgress>>({});
  const [legacyProgressMap, setLegacyProgressMap] = useState<Record<number, DoorProgress>>({});
  const [userProgressLoaded, setUserProgressLoaded] = useState(false);
  const [legacyProgressLoaded, setLegacyProgressLoaded] = useState(false);
  const [hasStartedCalendar, setHasStartedCalendar] = useState(false);
  const [userStateLoaded, setUserStateLoaded] = useState(false);
  const progressMap = useMemo(
    () => ({ ...legacyProgressMap, ...userProgressMap }),
    [legacyProgressMap, userProgressMap]
  );
  const [accessDenied, setAccessDenied] = useState(false);

  const [route, setRoute] = useState<'calendar' | 'plan' | 'story' | 'gallery'>(() => {
    if (window.location.pathname === '/plan') return 'plan';
    if (window.location.pathname === '/historie') return 'story';
    if (window.location.pathname === '/galleri') return 'gallery';
    return 'calendar';
  });
  const [activeDoorDay, setActiveDoorDay] = useState<number | null>(null);

  // Admin & Test state
  const [adminCodeModalOpen, setAdminCodeModalOpen] = useState(false);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [pendingStoryEditAfterUnlock, setPendingStoryEditAfterUnlock] = useState(false);
  const [autoOpenStoryEditor, setAutoOpenStoryEditor] = useState(false);
  const [pendingGalleryManageAfterUnlock, setPendingGalleryManageAfterUnlock] = useState(false);
  const [adminEditDay, setAdminEditDay] = useState<number>(1);
  const [adminTab, setAdminTab] = useState<AdminTab>('doors');
  const [simulatedDay, setSimulatedDay] = useState<number | null>(null);
  const [testProgressMap, setTestProgressMap] = useState<Record<number, DoorProgress>>({});
  const [heroImgError, setHeroImgError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPastDoors, setShowPastDoors] = useState(false);
  const [restartedDoors, setRestartedDoors] = useState<Record<number, boolean>>({});
  const [danishClockTick, setDanishClockTick] = useState(() => Date.now());
  const [publicFrontpage, setPublicFrontpage] = useState<PublicFrontpage | null>(() =>
    readFrontpageCache()
  );
  const [publicFrontpageLoaded, setPublicFrontpageLoaded] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const lastSyncedPublicSignatureRef = React.useRef<string>('');

  useEffect(() => {
    setHeroImgError(false);
  }, [config?.heroImage, publicFrontpage?.heroImage]);

  useEffect(() => {
    if (!user) {
      setRestartedDoors({});
      setShowPastDoors(false);
      return;
    }
    setRestartedDoors(readRestartedDoorsCache(user.uid));
  }, [user?.uid]);

  const introCheckReady =
    Boolean(user && readStartedCalendarCache(user.uid)) ||
    hasStartedCalendar ||
    (userStateLoaded && userProgressLoaded && legacyProgressLoaded);

  const isCalendarDoorView = Boolean(
    authReady && user && config && !accessDenied && introCheckReady && route === 'calendar'
  );

  // Play the festive Christmas intro track once logged into the calendar and viewing the doors (not on the signed-out frontpage)
  useEffect(() => {
    if (!isCalendarDoorView || !soundOn || hasPlayedWelcomeSound()) {
      return;
    }

    let cancelled = false;
    let gestureHandler: ((e: Event) => void) | null = null;

    const removeGesture = () => {
      if (!gestureHandler) return;
      window.removeEventListener('pointerdown', gestureHandler);
      window.removeEventListener('keydown', gestureHandler);
      gestureHandler = null;
    };

    const tryPlayWelcome = async () => {
      if (
        cancelled ||
        hasPlayedWelcomeSound() ||
        !isSoundEnabled() ||
        window.location.pathname === '/historie'
      ) {
        return;
      }
      const started = await playChristmasWelcomeSound();
      if (cancelled) return;
      if (started) {
        removeGesture();
      } else if (!gestureHandler) {
        gestureHandler = (e: Event) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest?.('[data-sound-toggle="true"]')) {
            return;
          }
          unlockChristmasAudio();
          void tryPlayWelcome();
        };
        window.addEventListener('pointerdown', gestureHandler, { once: true });
        window.addEventListener('keydown', gestureHandler, { once: true });
      }
    };

    void tryPlayWelcome();

    return () => {
      cancelled = true;
      removeGesture();
    };
  }, [isCalendarDoorView, soundOn]);

  // Live public frontpage listener so sign-in page always matches the calendar frontpage
  useEffect(() => {
    const unsubPublic = onSnapshot(
      doc(db, 'publicFrontpages', CALENDAR_ID),
      (snap) => {
        setPublicFrontpageLoaded(true);
        if (!snap.exists()) return;
        const data = snap.data() as PublicFrontpage;
        const nextFrontpage: PublicFrontpage = {
          title: data.title || DEFAULT_CONFIG_BASE.title,
          subtitle: data.subtitle || DEFAULT_CONFIG_BASE.subtitle,
          heroImage: data.heroImage || '',
        };
        setPublicFrontpage(nextFrontpage);
        writeFrontpageCache(nextFrontpage);
      },
      () => {
        // Non-fatal fallback to cache/default if offline or rules pending
        setPublicFrontpageLoaded(true);
      }
    );
    return () => unsubPublic();
  }, []);

  // Keep Danish time (Europe/Copenhagen) fresh across midnight / app resume on iPhone Safari
  useEffect(() => {
    const refreshClock = () => setDanishClockTick(Date.now());
    const interval = window.setInterval(refreshClock, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshClock();
    };
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Close burger menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Sync browser back/forward navigation for /, /historie, /galleri and /plan
  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === '/plan') {
        stopStoryMusic();
        setRoute('plan');
      } else if (window.location.pathname === '/historie') {
        markWelcomeSoundHandled();
        setRoute('story');
      } else if (window.location.pathname === '/galleri') {
        stopStoryMusic();
        setRoute('gallery');
      } else {
        stopStoryMusic();
        setRoute('calendar');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const completeOnboardingToCalendar = () => {
    if (user) {
      writeStartedCalendarCache(user.uid);
      setHasStartedCalendar(true);
      if (config) {
        void markUserStartedCalendar({ user, config }).catch(() => {
          // Non-fatal; localStorage cache already preserves started state
        });
      }
    }
    if (soundOn) {
      unlockChristmasAudio();
    }
    navigateTo('calendar');
  };

  const navigateTo = (target: 'calendar' | 'plan' | 'story' | 'gallery') => {
    if (target === 'calendar' && user && !hasStartedCalendar) {
      writeStartedCalendarCache(user.uid);
      setHasStartedCalendar(true);
      if (config) {
        void markUserStartedCalendar({ user, config }).catch(() => {
          // Non-fatal
        });
      }
    }
    const targetPath =
      target === 'plan'
        ? '/plan'
        : target === 'story'
          ? '/historie'
          : target === 'gallery'
            ? '/galleri'
            : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(target);
    setMobileMenuOpen(false);
    if (target === 'story') {
      markWelcomeSoundHandled();
      stopChristmasWelcomeSound();
      if (soundOn) {
        unlockChristmasAudio();
        void startStoryMusic();
      }
    } else {
      stopStoryMusic();
      if (target === 'gallery') {
        playSoftSparkleSound();
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAccessDenied(false);
      setInitError(null);
      hasAttemptedInitRef.current = false;
      if (!nextUser) {
        resetWelcomeSoundForSession();
        stopStoryMusic();
        clearDoorAudioCache();
        setConfig(null);
        setDoors([]);
        setDoorBlocks([]);
        setStoryBlocks([]);
        setGalleryItems([]);
        setUserProgressMap({});
        setLegacyProgressMap({});
        setUserProgressLoaded(false);
        setLegacyProgressLoaded(false);
        setHasStartedCalendar(false);
        setUserStateLoaded(false);
        setConfigMissing(false);
        setIsAdminUnlocked(false);
        setAdminDrawerOpen(false);
        setPendingStoryEditAfterUnlock(false);
        setAutoOpenStoryEditor(false);
        setPendingGalleryManageAfterUnlock(false);
        setSimulatedDay(null);
      } else {
        const cachedStarted = readStartedCalendarCache(nextUser.uid);
        setHasStartedCalendar(cachedStarted);
        setUserStateLoaded(false);
        setUserProgressLoaded(false);
        setLegacyProgressLoaded(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const runInitializeCalendar = async (targetUser: User) => {
    setInitializingCalendar(true);
    setInitError(null);
    try {
      await initializeDefaultCalendar(targetUser);
    } catch (err) {
      setInitError(
        err instanceof Error ? err.message : 'Kunne ikke oprette kalenderen i databasen.'
      );
    } finally {
      setInitializingCalendar(false);
    }
  };

  // Firestore listeners
  useEffect(() => {
    if (!authReady || !user) return;
    const userEmail = (user.email ?? '').toLowerCase();
    const isBootstrapAdmin = userEmail === BOOTSTRAP_ADMIN_EMAIL;
    const configPath = `calendars/${CALENDAR_ID}`;

    const unsubConfig = onSnapshot(
      doc(db, 'calendars', CALENDAR_ID),
      (snap) => {
        if (!snap.exists()) {
          setConfig(null);
          setConfigMissing(true);
          if (isBootstrapAdmin && !hasAttemptedInitRef.current) {
            hasAttemptedInitRef.current = true;
            void runInitializeCalendar(user);
          }
          return;
        }
        setConfigMissing(false);
        setAccessDenied(false);
        setInitError(null);
        setConfig(snap.data() as CalendarConfig);
      },
      (error) => {
        if (
          error instanceof Error &&
          error.message.includes('Missing or insufficient permissions')
        ) {
          setAccessDenied(true);
          return;
        }
        handleFirestoreError(error, OperationType.GET, configPath);
      }
    );

    return () => unsubConfig();
  }, [authReady, user]);

  const copenhagenToday = useMemo(
    () => getCopenhagenDateParts(new Date(danishClockTick)),
    [danishClockTick]
  );

  const isGalleryDateUnlocked =
    copenhagenToday.year > 2026 ||
    (copenhagenToday.year === 2026 && copenhagenToday.month === 12 && copenhagenToday.day >= 20);
  const isGalleryLocked = !isAdminUnlocked && !isGalleryDateUnlocked;

  useEffect(() => {
    if (!authReady || !user || !config) return;
    const userEmail = (user.email ?? '').toLowerCase();
    const doorsPath = `calendars/${CALENDAR_ID}/doors`;
    const userProgressPath = `calendars/${CALENDAR_ID}/userProgress`;
    const legacyProgressPath = `calendars/${CALENDAR_ID}/progress`;
    const userStatePath = `calendars/${CALENDAR_ID}/userStates/${user.uid}`;
    const storyPath = `calendars/${CALENDAR_ID}/storyBlocks`;
    const doorBlocksPath = `calendars/${CALENDAR_ID}/doorBlocks`;

    const doorsQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'doors'),
      where('allowedEmails', 'array-contains', userEmail)
    );

    const userProgressQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'userProgress'),
      where('uid', '==', user.uid)
    );

    const legacyProgressQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'progress'),
      where('solvedByUid', '==', user.uid)
    );

    const storyQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'storyBlocks'),
      where('allowedEmails', 'array-contains', userEmail)
    );

    const doorBlocksQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'doorBlocks'),
      where('allowedEmails', 'array-contains', userEmail)
    );

    const unsubDoors = onSnapshot(
      doorsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CalendarDoor)
          .sort((a, b) => a.day - b.day);
        setDoors(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, doorsPath);
      }
    );

    const unsubUserProgress = onSnapshot(
      userProgressQuery,
      (snap) => {
        const nextMap: Record<number, DoorProgress> = {};
        snap.docs.forEach((d) => {
          const item = d.data() as DoorProgress;
          nextMap[item.day] = item;
        });
        setUserProgressMap(nextMap);
        setUserProgressLoaded(true);
      },
      (error) => {
        setUserProgressLoaded(true);
        handleFirestoreError(error, OperationType.LIST, userProgressPath);
      }
    );

    const unsubLegacyProgress = onSnapshot(
      legacyProgressQuery,
      (snap) => {
        const nextMap: Record<number, DoorProgress> = {};
        snap.docs.forEach((d) => {
          const item = d.data() as DoorProgress;
          if (item.solvedByUid === user.uid) {
            nextMap[item.day] = item;
          }
        });
        setLegacyProgressMap(nextMap);
        setLegacyProgressLoaded(true);
      },
      (error) => {
        setLegacyProgressLoaded(true);
        handleFirestoreError(error, OperationType.LIST, legacyProgressPath);
      }
    );

    const unsubUserState = onSnapshot(
      doc(db, 'calendars', CALENDAR_ID, 'userStates', user.uid),
      (snap) => {
        if (snap.exists() && Boolean(snap.data()?.hasStartedCalendar)) {
          writeStartedCalendarCache(user.uid);
          setHasStartedCalendar(true);
        }
        setUserStateLoaded(true);
      },
      (error) => {
        setUserStateLoaded(true);
        handleFirestoreError(error, OperationType.GET, userStatePath);
      }
    );

    const unsubStory = onSnapshot(
      storyQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<StoryBlock, 'id'>), id: d.id }))
          .sort((a, b) => a.order - b.order);
        setStoryBlocks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, storyPath);
      }
    );

    const unsubDoorBlocks = onSnapshot(
      doorBlocksQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<DoorBlock, 'id'>), id: d.id }))
          .sort((a, b) => a.day - b.day || a.order - b.order);
        setDoorBlocks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, doorBlocksPath);
      }
    );

    return () => {
      unsubDoors();
      unsubUserProgress();
      unsubLegacyProgress();
      unsubUserState();
      unsubStory();
      unsubDoorBlocks();
    };
  }, [authReady, user, config]);

  // First-time login redirect: send new users to Historien om Rudolfus before showing the calendar doors
  useEffect(() => {
    if (!authReady || !user || !config || accessDenied) return;
    if (!userStateLoaded || !userProgressLoaded || !legacyProgressLoaded) return;

    const alreadySolvedSomething = Object.keys(progressMap).length > 0;
    if (hasStartedCalendar || readStartedCalendarCache(user.uid) || alreadySolvedSomething) {
      if (!hasStartedCalendar) {
        writeStartedCalendarCache(user.uid);
        setHasStartedCalendar(true);
        void markUserStartedCalendar({ user, config }).catch(() => {
          // Non-fatal
        });
      }
      return;
    }

    if (route === 'calendar') {
      if (window.location.pathname !== '/historie') {
        window.history.replaceState({}, '', '/historie');
      }
      setRoute('story');
    }
  }, [
    authReady,
    user,
    config,
    accessDenied,
    userStateLoaded,
    userProgressLoaded,
    legacyProgressLoaded,
    hasStartedCalendar,
    progressMap,
    route,
  ]);

  // Separate gallery listener: only fetch gallery items when Nisseværksted is unlocked or from Dec 20 onward
  useEffect(() => {
    if (!authReady || !user || !config || isGalleryLocked) {
      setGalleryItems([]);
      return;
    }
    const userEmail = (user.email ?? '').toLowerCase();
    const galleryPath = `calendars/${CALENDAR_ID}/galleryItems`;
    const galleryQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'galleryItems'),
      where('allowedEmails', 'array-contains', userEmail)
    );

    const unsubGallery = onSnapshot(
      galleryQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<GalleryItem, 'id'>), id: d.id }))
          .sort((a, b) => a.order - b.order);
        setGalleryItems(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, galleryPath);
      }
    );

    return () => unsubGallery();
  }, [authReady, user, config, isGalleryLocked]);

  // Keep browser cache & publicFrontpages/jul2026 in sync with authenticated config
  useEffect(() => {
    if (!config) return;
    const configHero = config.heroImage ?? '';
    writeFrontpageCache({
      title: config.title,
      subtitle: config.subtitle,
      heroImage: configHero,
    });

    if (!authReady || !user || !publicFrontpageLoaded) return;
    const isOwnerOrAdmin =
      user.uid === config.ownerUid ||
      (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    if (!isOwnerOrAdmin) return;

    const currentPublicTitle = publicFrontpage?.title ?? '';
    const currentPublicSubtitle = publicFrontpage?.subtitle ?? '';
    const currentPublicHero = publicFrontpage?.heroImage ?? '';
    const needsPublicSync =
      currentPublicTitle !== config.title ||
      currentPublicSubtitle !== config.subtitle ||
      currentPublicHero !== configHero;

    const signature = `${config.title}::${config.subtitle}::${configHero}`;
    if (!needsPublicSync || lastSyncedPublicSignatureRef.current === signature) {
      return;
    }

    lastSyncedPublicSignatureRef.current = signature;
    void syncPublicFrontpage({
      title: config.title,
      subtitle: config.subtitle,
      heroImage: configHero,
    }).catch(() => {
      // Ignore non-fatal background sync error
    });
  }, [authReady, user, config, publicFrontpageLoaded, publicFrontpage]);

  // One-time upgrade for untouched starter title & subtitle in Firestore (never overwrites any doors)
  useEffect(() => {
    if (!authReady || !user || !config || hasSyncedDec1Ref.current) {
      return;
    }
    const isOwnerOrAdmin =
      user.uid === config.ownerUid ||
      (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    if (!isOwnerOrAdmin) return;

    const needsTitleUpdate = config.title === 'Drillenissen på spil';
    const needsSubtitleUpdate =
      config.subtitle ===
        'Drillenissen har gemt mors gaver! Kan Mette Mi og Raven mon sammen finde dem?' ||
      config.subtitle ===
        'Drillenissen giver mor gaver, men har gemt dem rundt omkring i huset! Løs dagens opgave sammen med Raven for at få en ledetråd til, hvor pakken gemmer sig.';

    hasSyncedDec1Ref.current = true;
    if (!needsTitleUpdate && !needsSubtitleUpdate) return;

    void (async () => {
      try {
        await saveCalendarConfig(config, {
          ...(needsTitleUpdate ? { title: DEFAULT_CONFIG_BASE.title } : {}),
          ...(needsSubtitleUpdate ? { subtitle: DEFAULT_CONFIG_BASE.subtitle } : {}),
        });
      } catch {
        // Ignore non-fatal background sync error
      }
    })();
  }, [authReady, user, config]);

  // One-time backfill of rigtig/forkert images only on doors/config where fields are undefined
  useEffect(() => {
    if (!authReady || !user || !config || doors.length === 0 || hasSyncedFeedbackImgsRef.current) {
      return;
    }
    const isOwner =
      user.uid === config.ownerUid ||
      (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    if (!isOwner) return;

    hasSyncedFeedbackImgsRef.current = true;
    void backfillDoorFeedbackImages({ config, doors }).catch(() => {
      // Ignore non-fatal background sync error
    });
  }, [authReady, user, config, doors]);

  const handleGoogleSignIn = async () => {
    unlockChristmasAudio();
    preloadChristmasWelcomeSound();
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Kunne ikke logge ind med Google.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError('Login blev afbrudt eller blokeret. Prøv igen.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setMobileMenuOpen(false);
    setIsAdminUnlocked(false);
    setAdminDrawerOpen(false);
    setSimulatedDay(null);
    setTestProgressMap({});
    await signOut(auth);
  };

  const handleAdminLogout = () => {
    setMobileMenuOpen(false);
    setIsAdminUnlocked(false);
    setAdminDrawerOpen(false);
    setSimulatedDay(null);
    setTestProgressMap({});
  };

  const effectiveProgressMap = useMemo(() => {
    if (isAdminUnlocked) return testProgressMap;
    const next: Record<number, DoorProgress> = { ...progressMap };
    for (const [dayKey, isRestarted] of Object.entries(restartedDoors)) {
      if (isRestarted) {
        const dayNum = Number(dayKey);
        if (next[dayNum]?.solved) {
          delete next[dayNum];
        }
      }
    }
    return next;
  }, [isAdminUnlocked, testProgressMap, progressMap, restartedDoors]);

  const effectiveDoors = useMemo<CalendarDoor[]>(() => {
    if (doors.length > 0) return doors;
    if (!config || !user) return [];
    return DEFAULT_DOOR_TEMPLATES.map((t) => ({
      ...t,
      ownerUid: config.ownerUid,
      allowedEmails: config.allowedEmails,
    }));
  }, [doors, config, user]);

  const currentVisibleDoorDay = useMemo(
    () => getCurrentVisibleDoorDay(new Date(danishClockTick)),
    [danishClockTick]
  );

  const effectiveLayoutDay =
    isAdminUnlocked && simulatedDay !== null && simulatedDay >= 1 && simulatedDay <= 24
      ? simulatedDay
      : copenhagenToday.year > 2026
        ? 24
        : copenhagenToday.year === 2026 && copenhagenToday.month === 12
          ? copenhagenToday.day
          : 0;
  const showDoorsAboveHero = effectiveLayoutDay >= 2;

  const availabilities = useMemo(() => {
    const map: Record<number, ReturnType<typeof getDoorAvailability>> = {};
    const lockMode = config?.dailyLockMode ?? 'strict_daily';
    for (let day = 1; day <= 24; day++) {
      const base = getDoorAvailability({
        day,
        dailyLockMode: lockMode,
        progressMap: effectiveProgressMap,
        simulatedDay: isAdminUnlocked ? simulatedDay : null,
      });
      if (!isAdminUnlocked && restartedDoors[day] && progressMap[day]?.solved) {
        map[day] = {
          canOpen: true,
          status: 'available',
          reason: 'Prøver lågen forfra',
        };
      } else {
        map[day] = base;
      }
    }
    return map;
  }, [
    config?.dailyLockMode,
    effectiveProgressMap,
    progressMap,
    restartedDoors,
    isAdminUnlocked,
    simulatedDay,
    danishClockTick,
  ]);

  const visibleDoors = useMemo(() => {
    if (isAdminUnlocked) return effectiveDoors;
    if (showPastDoors) {
      return effectiveDoors.filter((d) => d.day <= currentVisibleDoorDay);
    }
    return effectiveDoors.filter((d) => d.day === currentVisibleDoorDay);
  }, [effectiveDoors, isAdminUnlocked, showPastDoors, currentVisibleDoorDay]);

  const activeDoor = useMemo(
    () => effectiveDoors.find((d) => d.day === activeDoorDay) ?? null,
    [effectiveDoors, activeDoorDay]
  );

  const isOwnerOrAdmin = Boolean(
    user &&
      config &&
      (user.uid === config.ownerUid ||
        (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL)
  );

  // Preload audio for openable text_images doors as soon as the calendar loads so playback is instant on open
  useEffect(() => {
    if (!authReady || !user || !config || effectiveDoors.length === 0) return;
    effectiveDoors.forEach((door) => {
      const audioName = door.taskAudioName?.trim();
      if (door.taskType !== 'text_images' || !audioName) return;
      if (!isAdminUnlocked && door.day > currentVisibleDoorDay) return;
      const cacheKey = `${audioName}::${String(door.updatedAt ?? '')}`;
      void preloadDoorAudio(door.day, cacheKey);
    });
  }, [authReady, user, config, effectiveDoors, isAdminUnlocked, currentVisibleDoorDay]);

  const handleOpenDoor = (door: CalendarDoor) => {
    const availability = availabilities[door.day];
    const isSolved = availability?.status === 'solved';
    if (
      availability?.canOpen &&
      door.taskType === 'text_images' &&
      door.taskAudioName?.trim()
    ) {
      markWelcomeSoundHandled();
      stopChristmasWelcomeSound();
      stopStoryMusic();
      if (soundOn) {
        unlockChristmasAudio();
        const cacheKey = `${door.taskAudioName.trim()}::${String(door.updatedAt ?? '')}`;
        void playPreloadedDoorAudio(door.day, { cacheKey });
      }
    } else if (availability?.canOpen || isSolved) {
      playDoorOpenSound();
    } else {
      playDoorLockedSound();
    }
    setActiveDoorDay(door.day);
  };

  // Loading state
  if (!authReady) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-safe py-6 overflow-x-clip">
        <div className="text-center space-y-3 bg-[#FFFDF9] text-[#221A17] border-2 border-[#F2C964]/80 rounded-3xl px-8 py-6 shadow-xl">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <p className="text-base text-[#574942]">Vækker Drillenissen...</p>
        </div>
      </div>
    );
  }

  // Signed-out Storybook Welcome Gate (matches post-login frontpage hero image & text)
  if (!user) {
    const preLoginTitle = publicFrontpage?.title || DEFAULT_CONFIG_BASE.title;
    const preLoginSubtitle = publicFrontpage?.subtitle || DEFAULT_CONFIG_BASE.subtitle;
    const preLoginHeroImg = publicFrontpage?.heroImage || HERO_IMG;

    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-dvh text-[#FFFDF9] flex flex-col justify-between overflow-x-clip">
          <Snowfall />
          <main className="max-w-6xl mx-auto w-full px-safe py-5 sm:py-10 flex-1 flex items-center">
            <div className="w-full grid grid-cols-1 lg:grid-cols-12 landscape-hero-grid gap-4 sm:gap-6 items-stretch min-w-0">
              <div className="lg:col-span-7 landscape-hero-media overflow-hidden rounded-3xl border-2 border-[#F2C964]/80 bg-[#C41B22] h-48 sm:h-auto sm:min-h-[280px] shadow-xl">
                {!heroImgError ? (
                  <img
                    src={preLoginHeroImg}
                    alt="Drillenissen har gemt mors gaver"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-6 text-[#FFFDF9]">
                    <JulehjerteMark className="w-12 h-12" />
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 landscape-hero-copy bg-[#FFFDF9] text-[#221A17] border-2 border-[#F2C964]/80 rounded-3xl p-5 sm:p-8 flex flex-col justify-between gap-4 sm:gap-5 min-w-0 shadow-xl">
                <div className="space-y-2.5 sm:space-y-3">
                  <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] leading-tight text-balance break-words">
                    {preLoginTitle}
                  </h1>

                  <p className="text-base sm:text-[17px] leading-relaxed text-[#4A3B34] whitespace-pre-wrap break-words">
                    {preLoginSubtitle}
                  </p>
                </div>

                <div className="space-y-2.5 sm:space-y-3">
                  {authError && (
                    <div
                      role="alert"
                      className="text-sm text-[#B91C22] bg-[#D6242C]/10 border border-[#D6242C]/30 rounded-xl px-4 py-3 break-words"
                    >
                      {authError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleGoogleSignIn}
                    className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] disabled:opacity-60 transition-colors cursor-pointer shadow-md"
                  >
                    {signingIn ? 'Åbner...' : 'Åbn julekalenderen med Google'}
                  </button>

                  <p className="text-sm text-[#6B5A50] leading-relaxed">
                    Safari husker dit login, så du nemt kan åbne én ny låge hver dag i december.
                  </p>
                </div>
              </div>
            </div>
          </main>
        </div>
      </MotionConfig>
    );
  }

  // Signed in, but user email not added yet or calendar not created yet
  if (accessDenied || (!config && configMissing)) {
    const isBootstrapAdmin = (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    return (
      <div className="min-h-dvh text-[#221A17] flex items-center justify-center px-safe py-4 overflow-x-clip">
        <div className="max-w-md w-full bg-[#FFFDF9] border-2 border-[#F2C964]/80 rounded-3xl p-6 sm:p-8 text-center space-y-4 sm:space-y-5 max-h-[94dvh] overflow-y-auto shadow-xl">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#B91C22]">
            {isBootstrapAdmin
              ? 'Gør Drillenissen klar'
              : 'Nissen venter på din invitation'}
          </h1>
          <p className="text-base leading-relaxed text-[#574942]">
            {isBootstrapAdmin
              ? 'Tryk nedenfor for at oprette kalenderen med 24 danske nisse-låger til Mette Mi og Raven.'
              : `Du er logget ind som ${user.email}, men denne e-mail er endnu ikke tilføjet til kalenderen. Bed Kim om at tilføje din e-mail i Nisseværkstedet.`}
          </p>
          {initError && (
            <div
              role="alert"
              className="text-sm text-left text-[#B91C22] bg-[#D6242C]/10 border border-[#D6242C]/30 rounded-xl px-4 py-3 break-words"
            >
              {initError}
            </div>
          )}
          <div className="flex flex-col gap-3">
            {isBootstrapAdmin && (
              <button
                type="button"
                disabled={initializingCalendar}
                onClick={() => void runInitializeCalendar(user)}
                className="min-h-[50px] px-6 py-3 rounded-xl bg-[#D6242C] text-white text-base font-semibold hover:bg-[#B51A22] disabled:opacity-60 cursor-pointer"
              >
                {initializingCalendar
                  ? 'Opretter 24 låger...'
                  : 'Opret 24 danske nisse-låger'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleGoogleSignOut()}
              className="min-h-[46px] px-5 py-2.5 rounded-xl border border-[#E4D9C8] text-base font-medium text-[#221A17] hover:bg-[#F8F4EC] cursor-pointer"
            >
              Skift Google-konto
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Waiting for config snapshot (or checking first-login story state before showing doors)
  if (!config || (route === 'calendar' && !introCheckReady)) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-safe py-6 overflow-x-clip">
        <div className="text-center space-y-3 bg-[#FFFDF9] text-[#221A17] border-2 border-[#F2C964]/80 rounded-3xl px-8 py-6 shadow-xl">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <p className="text-base text-[#574942]">Henter Drillenissens låger...</p>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh text-[#FFFDF9] flex flex-col overflow-x-clip">
        <Snowfall />
        {/* Sticky Top Bar with Burger Menu */}
        <header className="sticky landscape-unstick top-0 z-30 h-14 w-full max-w-full overflow-hidden bg-[#C41B22]/95 backdrop-blur-md border-b-2 border-[#F2C964]/85 shadow-md">
          <div className="max-w-6xl mx-auto w-full h-full px-safe flex items-center justify-between gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigateTo('calendar')}
              className="min-w-0 flex-1 overflow-hidden flex items-center gap-2 font-display text-lg sm:text-xl font-semibold text-[#FFFDF9] text-left cursor-pointer"
            >
              <span className="w-7 h-7 rounded-full bg-[#FFFDF9] border border-[#F2C964] flex items-center justify-center shrink-0">
                <JulehjerteMark className="w-4 h-4" />
              </span>
              <span className="block truncate">{config.title}</span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-sound-toggle="true"
                onClick={() => {
                  const next = !soundOn;
                  setSoundEnabled(next);
                  setSoundOn(next);
                  if (next) {
                    unlockChristmasAudio();
                    markWelcomeSoundHandled();
                    if (route !== 'story') {
                      playSoftSparkleSound();
                    }
                  } else {
                    stopChristmasWelcomeSound();
                    stopStoryMusic();
                    stopDoorAudioPlayback();
                  }
                }}
                aria-label={soundOn ? 'Slå julelyde fra' : 'Slå julelyde til'}
                title={soundOn ? 'Julelyde til (tryk for lydløs)' : 'Julelyde fra (tryk for lyd)'}
                className="min-h-[42px] min-w-[42px] px-2.5 py-2 rounded-xl border border-[#F2C964]/85 bg-[#9E1218] text-[#FFFDF9] hover:bg-[#840D12] transition-colors flex items-center justify-center cursor-pointer"
              >
                {soundOn ? (
                  <Volume2 className="w-5 h-5 shrink-0" />
                ) : (
                  <VolumeX className="w-5 h-5 shrink-0 opacity-75" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? 'Luk menu' : 'Åbn menu'}
                aria-expanded={mobileMenuOpen}
                className="shrink-0 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#F2C964]/85 bg-[#9E1218] text-[#FFFDF9] hover:bg-[#840D12] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <X className="w-5 h-5 shrink-0" />
                ) : (
                  <Menu className="w-5 h-5 shrink-0" />
                )}
                <span className="text-sm font-semibold">Menu</span>
              </button>
            </div>
          </div>
        </header>

        {/* Burger Menu Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 flex justify-end bg-[#091A30]/70 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Hovedmenu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <nav
              aria-label="Navigation"
              className="w-full max-w-xs h-full bg-[#FFFDF9] text-[#221A17] border-l-2 border-[#F2C964] shadow-2xl flex flex-col overflow-y-auto overflow-x-hidden pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3.5 border-b border-[#F2C964]/70 flex items-center justify-between gap-3 bg-[#C41B22] text-[#FFFDF9] shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-[#FFFDF9] flex items-center justify-center shrink-0">
                    <JulehjerteMark className="w-4 h-4" />
                  </span>
                  <span className="font-display text-lg font-semibold truncate">
                    Menu
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Luk menu"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/35 text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 flex-1 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowPastDoors(false);
                    navigateTo('calendar');
                  }}
                  className={`w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                    route === 'calendar' && !showPastDoors
                      ? 'bg-[#143326] text-[#FFFDF9]'
                      : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                  }`}
                >
                  <Calendar className="w-5 h-5 shrink-0" />
                  <span>{isAdminUnlocked ? 'Kalender (24 låger)' : `Dagens låge (${currentVisibleDoorDay}. dec)`}</span>
                </button>

                {!isAdminUnlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      if (route !== 'calendar') {
                        setShowPastDoors(true);
                        navigateTo('calendar');
                      } else {
                        setShowPastDoors((prev) => !prev);
                        setMobileMenuOpen(false);
                      }
                    }}
                    className={`w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                      route === 'calendar' && showPastDoors
                        ? 'bg-[#143326] text-[#FFFDF9]'
                        : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                    }`}
                  >
                    <LayoutGrid className="w-5 h-5 shrink-0" />
                    <span className="leading-snug">
                      {route === 'calendar' && showPastDoors
                        ? `Vis kun dagens låge (${currentVisibleDoorDay}. dec)`
                        : currentVisibleDoorDay > 1
                          ? `Se alle låger til i dag (1.–${currentVisibleDoorDay}. dec)`
                          : 'Se alle låger til i dag (1. dec)'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigateTo('story')}
                  className={`w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                    route === 'story'
                      ? 'bg-[#143326] text-[#FFFDF9]'
                      : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                  }`}
                >
                  <BookOpen className="w-5 h-5 shrink-0" />
                  <span>Historien om Rudolfus</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('gallery')}
                  className={`w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    route === 'gallery'
                      ? 'bg-[#143326] text-[#FFFDF9]'
                      : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Images className="w-5 h-5 shrink-0" />
                    <span className="truncate">Galleri</span>
                  </span>
                  {isGalleryLocked && (
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                        route === 'gallery'
                          ? 'bg-white/15 text-[#FFFDF9]'
                          : 'bg-[#E2E8F0] text-[#475569]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>20. dec</span>
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('plan')}
                  className={`w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                    route === 'plan'
                      ? 'bg-[#143326] text-[#FFFDF9]'
                      : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                  }`}
                >
                  <ClipboardList className="w-5 h-5 shrink-0" />
                  <span>Plan & Backup</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (isAdminUnlocked) {
                      setAdminDrawerOpen(true);
                    } else {
                      setAdminCodeModalOpen(true);
                    }
                  }}
                  className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold bg-[#F3E7CF]/65 border border-[#C6923A]/60 text-[#143326] hover:bg-[#F3E7CF] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <KeyRound className="w-5 h-5 text-[#A61C24] shrink-0" />
                    <span className="truncate">
                      {isAdminUnlocked ? 'Nisseværksted' : 'Test / Nisseværksted'}
                    </span>
                  </span>
                  {isAdminUnlocked && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[#143326] text-[#FFFDF9] shrink-0">
                      Åben
                    </span>
                  )}
                </button>

                {isAdminUnlocked && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setAdminTab('content');
                        setAdminDrawerOpen(true);
                      }}
                      className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-medium bg-[#F8F4EC] border border-[#E4D9C8] text-[#143326] hover:border-[#A61C24] flex items-center gap-3 cursor-pointer"
                    >
                      <Edit3 className="w-5 h-5 shrink-0" />
                      <span>Redigér forside & billeder</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAdminLogout}
                      className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base font-semibold bg-[#A61C24] text-white hover:bg-[#8C151C] flex items-center gap-3 cursor-pointer"
                    >
                      <LogOut className="w-5 h-5 shrink-0" />
                      <span>Log ud af Nisseværksted</span>
                    </button>
                  </>
                )}
              </div>

              <div className="p-4 border-t border-[#E4D9C8] space-y-2.5 bg-[#F8F4EC]/70">
                <div className="text-sm text-[#6B5A50] break-all">
                  Logget ind som {user.email}
                </div>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] text-sm font-semibold text-[#A61C24] hover:border-[#A61C24] text-center cursor-pointer"
                >
                  Skift Google-konto
                </button>
                <div className="pt-1 text-center text-xs font-mono-tabular text-[#8C7A6E]">
                  Version {APP_VERSION}
                </div>
              </div>
            </nav>
          </div>
        )}

        {/* Active Test Mode Banner (only visible when admin is unlocked) */}
        {isAdminUnlocked && (
          <div className="bg-[#143326] text-[#FFFDF9] border-b border-[#1E4635]">
            <div className="max-w-6xl mx-auto px-safe py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <span className="font-semibold text-[#F3E7CF]">Test-tilstand aktiv</span>
                <span aria-hidden="true">·</span>
                <span className="break-words">
                  {simulatedDay === 99
                    ? 'Alle 24 låger åbne (prøvespil gemmes ikke for Mette)'
                    : simulatedDay
                      ? `Simulerer ${simulatedDay}. dec (prøvespil gemmes ikke for Mette)`
                      : `Rigtig tid (${copenhagenToday.dateKey})`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAdminDrawerOpen(true)}
                  className="underline hover:text-[#F3E7CF] min-h-[36px] px-1 cursor-pointer whitespace-nowrap"
                >
                  Åbn opsætning
                </button>
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  className="px-3 py-1.5 rounded-lg bg-[#A61C24] text-white font-semibold hover:bg-[#8C151C] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Log ud</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1">
          {route === 'plan' ? (
            <PlanView
              user={user}
              config={config}
              doors={effectiveDoors}
              progressMap={progressMap}
              isAdminUnlocked={isAdminUnlocked}
              onRequestAdminUnlock={() => setAdminCodeModalOpen(true)}
              onEditDoor={(day) => {
                setAdminEditDay(day);
                setAdminDrawerOpen(true);
              }}
              onBackToCalendar={() => navigateTo('calendar')}
            />
          ) : route === 'story' ? (
            <StoryView
              config={config}
              storyBlocks={storyBlocks}
              isAdminUnlocked={isAdminUnlocked}
              isOwnerOrAdmin={isOwnerOrAdmin}
              soundEnabled={soundOn}
              onEnableSound={() => {
                setSoundEnabled(true);
                setSoundOn(true);
              }}
              autoOpenEditor={autoOpenStoryEditor}
              onAutoOpenConsumed={() => setAutoOpenStoryEditor(false)}
              onRequestAdminUnlockForStory={() => {
                setPendingStoryEditAfterUnlock(true);
                setAdminCodeModalOpen(true);
              }}
              onBackToCalendar={completeOnboardingToCalendar}
              onStartCalendar={completeOnboardingToCalendar}
            />
          ) : route === 'gallery' ? (
            <GalleryView
              config={config}
              doors={isGalleryLocked ? [] : effectiveDoors}
              doorBlocks={isGalleryLocked ? [] : doorBlocks}
              storyBlocks={isGalleryLocked ? [] : storyBlocks}
              galleryItems={isGalleryLocked ? [] : galleryItems}
              progressMap={progressMap}
              currentVisibleDoorDay={currentVisibleDoorDay}
              isLocked={isGalleryLocked}
              isAdminUnlocked={isAdminUnlocked}
              isOwnerOrAdmin={isOwnerOrAdmin}
              onOpenWorkshop={() => {
                setAdminTab('doors');
                setAdminDrawerOpen(true);
              }}
              onRequestAdminUnlockForGallery={() => {
                setPendingGalleryManageAfterUnlock(true);
                setAdminCodeModalOpen(true);
              }}
              onBackToCalendar={() => navigateTo('calendar')}
            />
          ) : (() => {
            const heroSection = (
              <motion.section
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="grid grid-cols-1 lg:grid-cols-12 landscape-hero-grid gap-4 sm:gap-6 items-stretch min-w-0"
              >
                <div className="lg:col-span-7 landscape-hero-media overflow-hidden rounded-3xl border-2 border-[#F2C964]/80 bg-[#C41B22] h-48 sm:h-auto sm:min-h-[280px] shadow-xl">
                  {!heroImgError ? (
                    <img
                      src={config.heroImage || HERO_IMG}
                      alt="Drillenissen har gemt mors gaver"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-[#FFFDF9]">
                      <JulehjerteMark className="w-12 h-12" />
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 landscape-hero-copy bg-[#FFFDF9] text-[#221A17] border-2 border-[#F2C964]/80 rounded-3xl p-5 sm:p-8 flex flex-col justify-between gap-4 sm:gap-5 min-w-0 shadow-xl">
                  <div className="space-y-2.5 sm:space-y-3">
                    <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#B91C22] leading-tight text-balance break-words">
                      {config.title}
                    </h1>

                    <p className="text-base sm:text-[17px] leading-relaxed text-[#4A3B34] whitespace-pre-wrap break-words">
                      {config.subtitle}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => navigateTo('story')}
                      className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#D6242C] text-[#FFFDF9] text-base font-semibold hover:bg-[#B51A22] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <BookOpen className="w-5 h-5 shrink-0" />
                      <span>Hør historien om Rudolfus</span>
                    </button>

                    {isAdminUnlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdminTab('content');
                          setAdminDrawerOpen(true);
                        }}
                        className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#E4D9C8] text-sm font-semibold text-[#143326] hover:border-[#D6242C] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4 shrink-0" />
                        <span className="truncate">Redigér forsidetekster og billeder</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.section>
            );

            const showDoorGrid = isAdminUnlocked || showPastDoors;

            const doorsSection = (
              <section
                aria-label={
                  isAdminUnlocked
                    ? 'De 24 julekalender-låger'
                    : showPastDoors
                      ? `Julekalender-låger fra 1. til ${currentVisibleDoorDay}. december`
                      : 'Dagens julekalender-låge'
                }
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFDF9] drop-shadow-xs break-words">
                    {isAdminUnlocked
                      ? config.doorsHeading || 'December-lågerne'
                      : showPastDoors
                        ? currentVisibleDoorDay > 1
                          ? `Låger til og med ${currentVisibleDoorDay}. december`
                          : '1. december'
                        : 'Dagens låge'}
                  </h2>
                  {isAdminUnlocked ? (
                    <span className="text-sm text-[#F3E7CF]">
                      {config.doorsSubheading || 'Tryk på en låge for at se dagens opgave'}
                    </span>
                  ) : showPastDoors ? (
                    <button
                      type="button"
                      onClick={() => setShowPastDoors(false)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9]/15 border border-[#F2C964]/70 text-sm font-semibold text-[#FFFDF9] hover:bg-[#FFFDF9]/25 transition-colors cursor-pointer"
                    >
                      Vis kun dagens låge ({currentVisibleDoorDay}. dec)
                    </button>
                  ) : null}
                </div>

                {showDoorGrid ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 landscape-door-grid gap-2.5 sm:gap-4">
                    {visibleDoors.map((door) => {
                      const availability = availabilities[door.day];
                      const isSolved = availability?.status === 'solved';
                      const isAvailable = availability?.status === 'available';

                      return (
                        <button
                          key={door.day}
                          type="button"
                          onClick={() => handleOpenDoor(door)}
                          aria-label={`Låge ${door.day}: ${availability?.reason ?? ''}`}
                          className={`group relative w-full min-w-0 overflow-hidden min-h-[112px] sm:min-h-[128px] landscape-door-card rounded-2xl p-2.5 sm:p-3 flex flex-col items-center justify-between transition-transform duration-150 active:scale-[0.97] cursor-pointer shadow-lg ${
                            isSolved
                              ? 'bg-gradient-to-br from-[#174D35] to-[#0F3524] text-[#FFFDF9] border-2 border-[#F2C964]'
                              : isAvailable
                                ? 'bg-gradient-to-br from-[#DE262E] via-[#C41B22] to-[#981219] text-[#FFFDF9] border-2 border-[#F2C964] hover:brightness-105'
                                : 'bg-gradient-to-br from-[#64748B] via-[#475569] to-[#334155] text-[#F1F5F9] border border-[#CBD5E1]/40'
                          }`}
                        >
                          <div className="w-full flex items-center justify-end">
                            {isSolved ? (
                              <Check className="w-4 h-4 text-[#F2C964] shrink-0" />
                            ) : isAvailable ? (
                              <JulehjerteMark className="w-4 h-4 shrink-0" />
                            ) : (
                              <Lock className="w-4 h-4 text-[#CBD5E1] shrink-0" />
                            )}
                          </div>

                          <div
                            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 flex items-center justify-center ${
                              isSolved || isAvailable
                                ? 'border-[#F4CE6A] bg-black/15'
                                : 'border-[#CBD5E1]/60 bg-black/20'
                            }`}
                          >
                            <span
                              className={`font-mono-tabular text-2xl sm:text-3xl font-bold leading-none ${
                                isSolved || isAvailable ? 'text-[#FDE49B]' : 'text-[#F1F5F9]'
                              }`}
                            >
                              {door.day}
                            </span>
                          </div>

                          <div className="w-full text-center text-xs sm:text-sm font-semibold truncate">
                            {isSolved
                              ? 'Fundet'
                              : !isAdminUnlocked && door.day === currentVisibleDoorDay
                                ? `${door.day}. dec · I dag`
                                : `${door.day}. dec`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="w-full">
                    {visibleDoors.map((door) => {
                      const availability = availabilities[door.day];
                      const isSolved = availability?.status === 'solved';
                      const isAvailable = availability?.status === 'available';
                      const isLocked = !isSolved && !isAvailable;

                      return (
                        <button
                          key={door.day}
                          type="button"
                          onClick={() => handleOpenDoor(door)}
                          aria-label={`Låge ${door.day}: ${availability?.reason ?? ''}`}
                          className={`group relative w-full min-w-0 overflow-hidden min-h-[280px] sm:min-h-[320px] rounded-3xl p-6 sm:p-8 grid grid-rows-[1fr_auto_1fr] gap-3 transition-transform duration-150 active:scale-[0.985] cursor-pointer shadow-2xl ${
                            isSolved
                              ? 'bg-gradient-to-br from-[#174D35] via-[#123E2B] to-[#0C2C1E] text-[#FFFDF9] border-2 border-[#F2C964]'
                              : isAvailable
                                ? 'bg-gradient-to-br from-[#E12830] via-[#C61B22] to-[#981219] text-[#FFFDF9] border-2 border-[#F2C964] hover:brightness-105'
                                : 'bg-gradient-to-br from-[#64748B] via-[#475569] to-[#334155] text-[#F1F5F9] border-2 border-[#CBD5E1]/45'
                          }`}
                        >
                          {/* Decorative inner frame */}
                          <div
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-2.5 rounded-2xl border ${
                              isLocked ? 'border-[#CBD5E1]/30' : 'border-[#F2C964]/45'
                            }`}
                          />

                          {/* Top area: status row + door heading centered above the door number */}
                          <div className="relative z-10 w-full flex flex-col justify-between gap-2 min-w-0">
                            <div className="w-full flex items-center justify-between">
                              <span
                                className={`text-sm sm:text-base font-semibold uppercase tracking-wider ${
                                  isLocked ? 'text-[#E2E8F0]' : 'text-[#FDE49B]'
                                }`}
                              >
                                {door.day}. december
                              </span>
                              {isSolved ? (
                                <Check className="w-5 h-5 text-[#F2C964] shrink-0" />
                              ) : isAvailable ? (
                                <span className="w-7 h-7 rounded-full bg-[#FFFDF9] border border-[#F2C964] flex items-center justify-center shrink-0">
                                  <JulehjerteMark className="w-4 h-4" />
                                </span>
                              ) : (
                                <Lock className="w-5 h-5 text-[#E2E8F0] shrink-0" />
                              )}
                            </div>

                            <div className="w-full text-center px-2 pt-1">
                              <div className="text-xl sm:text-3xl font-display font-semibold text-[#FFFDF9] leading-tight text-balance break-words">
                                {isLocked ? `Åbner ${door.day}. december` : door.title}
                              </div>
                            </div>
                          </div>

                          {/* Centered medallion with big door number */}
                          <div className="relative z-10 flex items-center justify-center py-1">
                            <div
                              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full border-[3px] shadow-inner flex items-center justify-center ${
                                isLocked
                                  ? 'border-[#CBD5E1]/65 bg-black/20'
                                  : 'border-[#F4CE6A] bg-[#840F15]/45'
                              }`}
                            >
                              <span
                                className={`font-mono-tabular text-5xl sm:text-6xl font-bold leading-none drop-shadow-xs ${
                                  isLocked ? 'text-[#F8FAFC]' : 'text-[#FDE49B]'
                                }`}
                              >
                                {door.day}
                              </span>
                            </div>
                          </div>

                          {/* Bottom instruction (no "Klar nu") */}
                          <div className="relative z-10 self-end text-center space-y-1 max-w-full min-w-0">
                            <div
                              className={`text-sm sm:text-base font-medium ${
                                isLocked ? 'text-[#E2E8F0]' : 'text-[#FDE49B]/95'
                              }`}
                            >
                              {isSolved
                                ? 'Fundet · Tryk for at se dagens ledetråd igen'
                                : isAvailable
                                  ? door.taskType === 'text_images'
                                    ? 'Tryk for at se tekst og billeder'
                                    : 'Tryk for at åbne dagens låge'
                                  : 'Drillenissen holder lågen lukket til midnat'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );

            return (
              <div className="max-w-6xl mx-auto w-full px-safe py-4 sm:py-8 space-y-6 sm:space-y-8 overflow-x-clip">
                {showDoorsAboveHero ? (
                  <>
                    {doorsSection}
                    <SpruceDivider />
                    {heroSection}
                  </>
                ) : (
                  <>
                    {heroSection}
                    <SpruceDivider />
                    {doorsSection}
                  </>
                )}
              </div>
            );
          })()}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-[#F2C964]/35 bg-[#091A30]/85 py-5 sm:py-6 mt-8">
          <div className="max-w-6xl mx-auto px-safe flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4 text-sm text-[#F3E7CF]">
            <span className="break-words">
              {config.title} · {config.recipientName} & {config.helperName} · 2026
            </span>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (isAdminUnlocked) {
                    setAdminDrawerOpen(true);
                  } else {
                    setAdminCodeModalOpen(true);
                  }
                }}
                className="hover:text-[#F2C964] min-h-[42px] cursor-pointer whitespace-nowrap"
              >
                {isAdminUnlocked ? 'Nisseværksted' : 'Test / Nisseværksted'}
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleSignOut()}
                className="hover:text-[#F2C964] min-h-[42px] cursor-pointer text-left max-w-full truncate"
              >
                Skift konto ({user.email})
              </button>
            </div>
          </div>
        </footer>

        {/* Door Bottom Sheet */}
        <DoorSheet
          door={activeDoor}
          doorBlocks={
            activeDoorDay ? doorBlocks.filter((b) => b.day === activeDoorDay) : undefined
          }
          availability={activeDoorDay ? availabilities[activeDoorDay] : null}
          progress={activeDoorDay ? effectiveProgressMap[activeDoorDay] : undefined}
          recipientName={config.recipientName}
          helperName={config.helperName}
          defaultGiftImage={config.defaultGiftImage}
          defaultCorrectImage={config.defaultCorrectImage}
          defaultWrongImage={config.defaultWrongImage}
          isAdminUnlocked={isAdminUnlocked}
          soundEnabled={soundOn}
          onEditDoor={(day) => {
            setAdminEditDay(day);
            setAdminTab('doors');
            setAdminDrawerOpen(true);
          }}
          onResetTestDoor={(day) => {
            setTestProgressMap((prev) => {
              const next = { ...prev };
              delete next[day];
              return next;
            });
          }}
          onRestartDoor={(day) => {
            setRestartedDoors((prev) => {
              const next = { ...prev, [day]: true };
              writeRestartedDoorsCache(user.uid, next);
              return next;
            });
          }}
          onClose={() => {
            stopDoorAudioPlayback();
            setActiveDoorDay(null);
          }}
          onSolveDoor={async (day, ravenHelped) => {
            const effectiveDateKey = getEffectiveDateKey(isAdminUnlocked ? simulatedDay : null);
            if (isAdminUnlocked) {
              setTestProgressMap((prev) => ({
                ...prev,
                [day]: {
                  day,
                  solved: true,
                  ravenHelped: Boolean(prev[day]?.ravenHelped || ravenHelped),
                  openedDateKey: effectiveDateKey,
                  solvedByUid: user.uid,
                  ownerUid: config.ownerUid,
                  allowedEmails: config.allowedEmails,
                },
              }));
              return;
            }
            if (restartedDoors[day]) {
              setRestartedDoors((prev) => {
                const next = { ...prev };
                delete next[day];
                writeRestartedDoorsCache(user.uid, next);
                return next;
              });
            }
            if (!progressMap[day]?.solved) {
              await markDoorSolved({
                day,
                user,
                config,
                existingProgress: userProgressMap[day] ?? legacyProgressMap[day],
                effectiveDateKey,
                ravenHelped: Boolean(progressMap[day]?.ravenHelped || ravenHelped),
              });
            }
          }}
        />

        {/* Admin Code Modal ("Jul2026") */}
        <AdminCodeModal
          open={adminCodeModalOpen}
          onClose={() => {
            setPendingStoryEditAfterUnlock(false);
            setPendingGalleryManageAfterUnlock(false);
            setAdminCodeModalOpen(false);
          }}
          onUnlock={() => {
            setIsAdminUnlocked(true);
            setSimulatedDay(99);
            setTestProgressMap({});
            setAdminCodeModalOpen(false);
            if (pendingStoryEditAfterUnlock) {
              setPendingStoryEditAfterUnlock(false);
              setAutoOpenStoryEditor(true);
            } else if (pendingGalleryManageAfterUnlock) {
              setPendingGalleryManageAfterUnlock(false);
            } else {
              setAdminDrawerOpen(true);
            }
          }}
        />

        {/* Admin Configuration & Test Drawer */}
        <AdminDrawer
          open={adminDrawerOpen}
          onClose={() => setAdminDrawerOpen(false)}
          onLogoutAdmin={handleAdminLogout}
          config={config}
          doors={effectiveDoors}
          doorBlocks={doorBlocks}
          simulatedDay={simulatedDay}
          onChangeSimulatedDay={setSimulatedDay}
          initialDayToEdit={adminEditDay}
          initialTab={adminTab}
          onNavigateToPlan={() => navigateTo('plan')}
          onResetTestSandbox={() => setTestProgressMap({})}
        />
      </div>
    </MotionConfig>
  );
}
