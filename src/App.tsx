import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  Calendar,
  Check,
  ClipboardList,
  Edit3,
  Gift,
  KeyRound,
  Lock,
  LogOut,
  Menu,
  Sparkles,
  X,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import { DEFAULT_CONFIG_BASE, DEFAULT_DOOR_TEMPLATES } from './data/defaultDoors';
import type { CalendarConfig, CalendarDoor, DoorProgress } from './types/calendar';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  CALENDAR_ID,
  getCopenhagenDateParts,
  getDoorAvailability,
  getEffectiveDateKey,
} from './utils/dateLock';
import {
  initializeDefaultCalendar,
  markDoorSolved,
  recordRavenHelper,
  saveCalendarConfig,
  saveCalendarDoor,
} from './services/calendarService';
import { JulehjerteMark, SpruceDivider } from './components/DanishDecor';
import { DoorSheet } from './components/DoorSheet';
import { AdminCodeModal } from './components/AdminCodeModal';
import { AdminDrawer, type AdminTab } from './components/AdminDrawer';
import { PlanView } from './components/PlanView';

const HERO_IMG = '/src/assets/images/hero_drillenisse_1795881068539.jpg';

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
  const [doors, setDoors] = useState<CalendarDoor[]>([]);
  const [progressMap, setProgressMap] = useState<Record<number, DoorProgress>>({});
  const [accessDenied, setAccessDenied] = useState(false);

  const [route, setRoute] = useState<'calendar' | 'plan'>(() =>
    window.location.pathname === '/plan' ? 'plan' : 'calendar'
  );
  const [activeDoorDay, setActiveDoorDay] = useState<number | null>(null);

  // Admin & Test state
  const [adminCodeModalOpen, setAdminCodeModalOpen] = useState(false);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [adminEditDay, setAdminEditDay] = useState<number>(1);
  const [adminTab, setAdminTab] = useState<AdminTab>('doors');
  const [simulatedDay, setSimulatedDay] = useState<number | null>(null);
  const [testProgressMap, setTestProgressMap] = useState<Record<number, DoorProgress>>({});
  const [heroImgError, setHeroImgError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setHeroImgError(false);
  }, [config?.heroImage]);

  // Close burger menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Sync browser back/forward navigation for / and /plan
  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname === '/plan' ? 'plan' : 'calendar');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (target: 'calendar' | 'plan') => {
    const targetPath = target === 'plan' ? '/plan' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(target);
    setMobileMenuOpen(false);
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
        setConfig(null);
        setDoors([]);
        setProgressMap({});
        setConfigMissing(false);
        setIsAdminUnlocked(false);
        setAdminDrawerOpen(false);
        setSimulatedDay(null);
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

  useEffect(() => {
    if (!authReady || !user || !config) return;
    const userEmail = (user.email ?? '').toLowerCase();
    const doorsPath = `calendars/${CALENDAR_ID}/doors`;
    const progressPath = `calendars/${CALENDAR_ID}/progress`;

    const doorsQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'doors'),
      where('allowedEmails', 'array-contains', userEmail)
    );

    const progressQuery = query(
      collection(db, 'calendars', CALENDAR_ID, 'progress'),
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

    const unsubProgress = onSnapshot(
      progressQuery,
      (snap) => {
        const nextMap: Record<number, DoorProgress> = {};
        snap.docs.forEach((d) => {
          const item = d.data() as DoorProgress;
          nextMap[item.day] = item;
        });
        setProgressMap(nextMap);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, progressPath);
      }
    );

    return () => {
      unsubDoors();
      unsubProgress();
    };
  }, [authReady, user, config]);

  // One-time upgrade for untouched initial Dec 1 & subtitle in Firestore
  useEffect(() => {
    if (!authReady || !user || !config || doors.length === 0 || hasSyncedDec1Ref.current) {
      return;
    }
    const isOwnerOrAdmin =
      user.uid === config.ownerUid ||
      (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    if (!isOwnerOrAdmin) return;

    const day1 = doors.find((d) => d.day === 1);
    const needsDay1Update = day1?.title === 'Nissens første drilleri';
    const needsSubtitleUpdate =
      config.subtitle ===
      'Drillenissen har gemt mors gaver! Kan Mette Mi og Raven mon sammen finde dem?';

    hasSyncedDec1Ref.current = true;
    if (!needsDay1Update && !needsSubtitleUpdate) return;

    void (async () => {
      try {
        if (needsDay1Update) {
          await saveCalendarDoor({
            ...DEFAULT_DOOR_TEMPLATES[0],
            ownerUid: config.ownerUid,
            allowedEmails: config.allowedEmails,
          });
        }
        if (needsSubtitleUpdate) {
          await saveCalendarConfig(config, {
            subtitle: DEFAULT_CONFIG_BASE.subtitle,
          });
        }
      } catch {
        // Ignore non-fatal background sync error
      }
    })();
  }, [authReady, user, config, doors]);

  const handleGoogleSignIn = async () => {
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

  const effectiveProgressMap = isAdminUnlocked ? testProgressMap : progressMap;

  const effectiveDoors = useMemo(() => {
    if (doors.length > 0) return doors;
    if (!config || !user) return [];
    return DEFAULT_DOOR_TEMPLATES.map((t) => ({
      ...t,
      ownerUid: config.ownerUid,
      allowedEmails: config.allowedEmails,
    }));
  }, [doors, config, user]);

  const availabilities = useMemo(() => {
    const map: Record<number, ReturnType<typeof getDoorAvailability>> = {};
    const lockMode = config?.dailyLockMode ?? 'strict_daily';
    for (let day = 1; day <= 24; day++) {
      map[day] = getDoorAvailability({
        day,
        dailyLockMode: lockMode,
        progressMap: effectiveProgressMap,
        simulatedDay: isAdminUnlocked ? simulatedDay : null,
      });
    }
    return map;
  }, [config?.dailyLockMode, effectiveProgressMap, isAdminUnlocked, simulatedDay]);

  const solvedCount = useMemo(
    () => Object.values(effectiveProgressMap).filter((p) => p.solved).length,
    [effectiveProgressMap]
  );

  const todayAvailableDay = useMemo(() => {
    for (let day = 1; day <= 24; day++) {
      if (availabilities[day]?.status === 'available') return day;
    }
    return null;
  }, [availabilities]);

  const activeDoor = useMemo(
    () => effectiveDoors.find((d) => d.day === activeDoorDay) ?? null,
    [effectiveDoors, activeDoorDay]
  );

  const copenhagenToday = getCopenhagenDateParts();

  // Loading state
  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F8F4EC] flex items-center justify-center px-safe py-6 overflow-x-clip">
        <div className="text-center space-y-3">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <p className="text-sm text-[#574942]">Vækker Drillenissen...</p>
        </div>
      </div>
    );
  }

  // Signed-out Storybook Welcome Gate
  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-dvh bg-[#F8F4EC] text-[#221A17] flex flex-col justify-between overflow-x-clip">
          <main className="max-w-5xl mx-auto w-full px-safe py-5 sm:py-12 flex-1 flex items-center">
            <div className="w-full grid grid-cols-1 lg:grid-cols-12 landscape-hero-grid gap-5 lg:gap-10 items-stretch min-w-0">
              <div className="lg:col-span-7 landscape-hero-media overflow-hidden rounded-3xl border border-[#E4D9C8] bg-[#143326] min-h-[200px] sm:min-h-[260px]">
                {!heroImgError ? (
                  <img
                    src={HERO_IMG}
                    alt="Drillenissen mellem danske julehjerter, gran og stearinlys"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[200px] flex flex-col items-center justify-center p-6 text-[#FFFDF9] gap-3">
                    <JulehjerteMark className="w-12 h-12" />
                    <span className="font-display text-2xl">Drillenissen på spil</span>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 landscape-hero-copy bg-[#FFFDF9] border border-[#E4D9C8] rounded-3xl p-5 sm:p-9 flex flex-col justify-between gap-4 sm:gap-6 min-w-0">
                <div className="space-y-3 sm:space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5A50]">
                    <JulehjerteMark className="w-4 h-4 shrink-0" />
                    <span>Julekalender 2026</span>
                    <span aria-hidden="true">·</span>
                    <span>1.–24. december</span>
                  </div>

                  <h1 className="font-display text-2xl sm:text-4xl font-semibold text-[#143326] leading-tight text-balance break-words">
                    Drillenissen på spil
                  </h1>

                  <p className="text-sm sm:text-base leading-relaxed text-[#574942]">
                    {DEFAULT_CONFIG_BASE.subtitle}
                  </p>
                </div>

                <div className="space-y-2.5 sm:space-y-3">
                  {authError && (
                    <div
                      role="alert"
                      className="text-xs text-[#A61C24] bg-[#A61C24]/8 border border-[#A61C24]/25 rounded-xl px-4 py-3 break-words"
                    >
                      {authError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleGoogleSignIn}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#A61C24] text-[#FFFDF9] text-sm font-semibold hover:bg-[#8C151C] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {signingIn ? 'Åbner...' : 'Åbn julekalenderen med Google'}
                  </button>

                  <p className="text-xs text-[#6B5A50] leading-relaxed">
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
      <div className="min-h-dvh bg-[#F8F4EC] text-[#221A17] flex items-center justify-center px-safe py-4 overflow-x-clip">
        <div className="max-w-md w-full bg-[#FFFDF9] border border-[#E4D9C8] rounded-3xl p-6 sm:p-8 text-center space-y-4 sm:space-y-5 max-h-[94dvh] overflow-y-auto">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <h1 className="font-display text-2xl font-semibold text-[#143326]">
            {isBootstrapAdmin
              ? 'Gør Drillenissen klar'
              : 'Nissen venter på din invitation'}
          </h1>
          <p className="text-sm leading-relaxed text-[#574942]">
            {isBootstrapAdmin
              ? 'Tryk nedenfor for at oprette kalenderen med 24 danske nisse-låger til Mette Mi og Raven.'
              : `Du er logget ind som ${user.email}, men denne e-mail er endnu ikke tilføjet til kalenderen. Bed Kim om at tilføje din e-mail i Nisseværkstedet.`}
          </p>
          {initError && (
            <div
              role="alert"
              className="text-xs text-left text-[#A61C24] bg-[#A61C24]/8 border border-[#A61C24]/25 rounded-xl px-4 py-3 break-words"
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
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#A61C24] text-white text-sm font-semibold hover:bg-[#8C151C] disabled:opacity-60 cursor-pointer"
              >
                {initializingCalendar
                  ? 'Opretter 24 låger...'
                  : 'Opret 24 danske nisse-låger'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleGoogleSignOut()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#E4D9C8] text-sm font-medium text-[#221A17] hover:bg-[#F8F4EC] cursor-pointer"
            >
              Skift Google-konto
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Waiting for config snapshot
  if (!config) {
    return (
      <div className="min-h-dvh bg-[#F8F4EC] flex items-center justify-center px-safe py-6 overflow-x-clip">
        <div className="text-center space-y-3">
          <JulehjerteMark className="w-10 h-10 mx-auto" />
          <p className="text-sm text-[#574942]">Henter Drillenissens låger...</p>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-[#F8F4EC] text-[#221A17] flex flex-col overflow-x-clip">
        {/* Sticky Top Bar with Burger Menu */}
        <header className="sticky landscape-unstick top-0 z-30 h-14 w-full max-w-full overflow-hidden bg-[#F8F4EC]/92 backdrop-blur-md border-b border-[#E4D9C8]">
          <div className="max-w-6xl mx-auto w-full h-full px-safe flex items-center justify-between gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigateTo('calendar')}
              className="min-w-0 flex-1 overflow-hidden flex items-center gap-2 font-display text-base sm:text-lg font-semibold text-[#143326] text-left cursor-pointer"
            >
              <JulehjerteMark className="w-5 h-5 shrink-0" />
              <span className="block truncate">{config.title}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Luk menu' : 'Åbn menu'}
              aria-expanded={mobileMenuOpen}
              className="shrink-0 min-h-[44px] px-3 py-2 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] text-[#143326] hover:border-[#A61C24] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 shrink-0" />
              ) : (
                <Menu className="w-5 h-5 shrink-0" />
              )}
              <span className="text-xs font-semibold">Menu</span>
            </button>
          </div>
        </header>

        {/* Burger Menu Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 flex justify-end bg-[#143326]/55 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Hovedmenu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <nav
              aria-label="Navigation"
              className="w-full max-w-xs h-full bg-[#FFFDF9] text-[#221A17] border-l border-[#E4D9C8] shadow-2xl flex flex-col overflow-y-auto overflow-x-hidden pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3.5 border-b border-[#E4D9C8] flex items-center justify-between gap-3 bg-[#143326] text-[#FFFDF9] shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <JulehjerteMark className="w-4 h-4 shrink-0" />
                  <span className="font-display text-base font-semibold truncate">
                    Menu
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Luk menu"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/25 text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 flex-1 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('calendar')}
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-left text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                    route === 'calendar'
                      ? 'bg-[#143326] text-[#FFFDF9]'
                      : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                  }`}
                >
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span>Kalender (24 låger)</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('plan')}
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-left text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                    route === 'plan'
                      ? 'bg-[#143326] text-[#FFFDF9]'
                      : 'bg-[#F8F4EC] text-[#221A17] hover:border-[#C6923A] border border-[#E4D9C8]'
                  }`}
                >
                  <ClipboardList className="w-4 h-4 shrink-0" />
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
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl text-left text-sm font-semibold bg-[#F3E7CF]/65 border border-[#C6923A]/60 text-[#143326] hover:bg-[#F3E7CF] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <KeyRound className="w-4 h-4 text-[#A61C24] shrink-0" />
                    <span className="truncate">
                      {isAdminUnlocked ? 'Nisseværksted' : 'Test / Nisseværksted'}
                    </span>
                  </span>
                  {isAdminUnlocked && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#143326] text-[#FFFDF9] shrink-0">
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
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl text-left text-sm font-medium bg-[#F8F4EC] border border-[#E4D9C8] text-[#143326] hover:border-[#A61C24] flex items-center gap-3 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4 shrink-0" />
                      <span>Redigér forside & billeder</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAdminLogout}
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl text-left text-sm font-semibold bg-[#A61C24] text-white hover:bg-[#8C151C] flex items-center gap-3 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>Log ud af Nisseværksted</span>
                    </button>
                  </>
                )}
              </div>

              <div className="p-4 border-t border-[#E4D9C8] space-y-2.5 bg-[#F8F4EC]/70">
                <div className="text-xs text-[#6B5A50] break-all">
                  Logget ind som {user.email}
                </div>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] text-xs font-semibold text-[#A61C24] hover:border-[#A61C24] text-center cursor-pointer"
                >
                  Skift Google-konto
                </button>
              </div>
            </nav>
          </div>
        )}

        {/* Active Test Mode Banner (only visible when admin is unlocked) */}
        {isAdminUnlocked && (
          <div className="bg-[#143326] text-[#FFFDF9] border-b border-[#1E4635]">
            <div className="max-w-6xl mx-auto px-safe py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs">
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
                  className="underline hover:text-[#F3E7CF] min-h-[32px] px-1 cursor-pointer whitespace-nowrap"
                >
                  Åbn opsætning
                </button>
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  className="px-3 py-1.5 rounded-lg bg-[#A61C24] text-white font-semibold hover:bg-[#8C151C] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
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
          ) : (
            <div className="max-w-6xl mx-auto w-full px-safe py-4 sm:py-8 space-y-6 sm:space-y-8 overflow-x-clip">
              {/* Hero Split */}
              <motion.section
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="grid grid-cols-1 lg:grid-cols-12 landscape-hero-grid gap-4 sm:gap-6 items-stretch min-w-0"
              >
                <div className="lg:col-span-7 landscape-hero-media overflow-hidden rounded-3xl border border-[#E4D9C8] bg-[#143326] h-48 sm:h-auto sm:min-h-[280px]">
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

                <div className="lg:col-span-5 landscape-hero-copy bg-[#FFFDF9] border border-[#E4D9C8] rounded-3xl p-5 sm:p-8 flex flex-col justify-between gap-4 sm:gap-5 min-w-0">
                  <div className="space-y-2.5 sm:space-y-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B5A50]">
                      <span>Til {config.recipientName}</span>
                      <span aria-hidden="true">·</span>
                      <span>Hjælper: {config.helperName} (3 år)</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular font-semibold text-[#143326]">
                        {solvedCount}/24 fundet
                      </span>
                    </div>

                    <h1 className="font-display text-2xl sm:text-4xl font-semibold text-[#143326] leading-tight text-balance break-words">
                      {config.title}
                    </h1>

                    <p className="text-sm sm:text-base leading-relaxed text-[#574942] break-words">
                      {config.subtitle}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {todayAvailableDay ? (
                      <button
                        type="button"
                        onClick={() => setActiveDoorDay(todayAvailableDay)}
                        className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#A61C24] text-[#FFFDF9] text-sm font-semibold hover:bg-[#8C151C] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Gift className="w-4 h-4 shrink-0" />
                        <span>Åbn låge {todayAvailableDay} i dag</span>
                      </button>
                    ) : (
                      <div className="bg-[#F8F4EC] border border-[#E4D9C8] rounded-xl px-4 py-3 text-xs leading-relaxed text-[#574942]">
                        {solvedCount === 24
                          ? 'Alle 24 gaver er fundet! Glædelig jul, Mette Mi og Raven.'
                          : copenhagenToday.month === 11
                            ? 'Drillenissen gør de første pakker klar til 1. december.'
                            : 'I har allerede klaret dagens låge — næste låge åbner i morgen.'}
                      </div>
                    )}

                    {isAdminUnlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdminTab('content');
                          setAdminDrawerOpen(true);
                        }}
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-[#E4D9C8] text-xs font-semibold text-[#143326] hover:border-[#A61C24] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Redigér forsidetekster og billeder</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.section>

              <SpruceDivider />

              {/* 24-Door Advent Grid */}
              <section aria-label="De 24 julekalender-låger" className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 sm:gap-4">
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#143326] break-words">
                    {config.doorsHeading || 'December-lågerne'}
                  </h2>
                  <span className="text-xs text-[#6B5A50]">
                    {config.doorsSubheading || 'Tryk på en låge for at se dagens opgave'}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 landscape-door-grid gap-2.5 sm:gap-4">
                  {effectiveDoors.map((door) => {
                    const availability = availabilities[door.day];
                    const isSolved = availability?.status === 'solved';
                    const isAvailable = availability?.status === 'available';

                    return (
                      <button
                        key={door.day}
                        type="button"
                        onClick={() => setActiveDoorDay(door.day)}
                        aria-label={`Låge ${door.day}: ${availability?.reason ?? ''}`}
                        className={`group relative w-full min-w-0 overflow-hidden min-h-[96px] sm:min-h-[120px] landscape-door-card rounded-2xl p-3 sm:p-3.5 text-left flex flex-col justify-between transition-transform duration-150 active:scale-[0.97] cursor-pointer ${
                          isSolved
                            ? 'bg-[#143326] text-[#FFFDF9] border border-[#143326]'
                            : isAvailable
                              ? 'bg-[#FFFDF9] text-[#143326] border-2 border-[#C6923A] shadow-sm hover:border-[#A61C24]'
                              : 'bg-[#F1E9DC] text-[#78685E] border border-[#E4D9C8] hover:border-[#C6923A]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="font-mono-tabular text-2xl sm:text-3xl font-semibold leading-none">
                            {door.day}
                          </span>

                          {isSolved ? (
                            <Check className="w-4 h-4 text-[#C6923A] shrink-0" />
                          ) : isAvailable ? (
                            <JulehjerteMark className="w-5 h-5 shrink-0" />
                          ) : (
                            <Lock className="w-4 h-4 opacity-70 shrink-0" />
                          )}
                        </div>

                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[11px] font-semibold truncate">
                            {isSolved
                              ? 'Fundet'
                              : isAvailable
                                ? 'Klar nu'
                                : `${door.day}. dec`}
                          </div>
                          {isSolved && effectiveProgressMap[door.day]?.ravenHelped && (
                            <div className="flex items-center gap-1 text-[10px] text-[#F3E7CF]">
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span className="truncate">{config.helperName}</span>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-[#E4D9C8] bg-[#FFFDF9]/70 py-5 sm:py-6 mt-8">
          <div className="max-w-6xl mx-auto px-safe flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4 text-xs text-[#6B5A50]">
            <span className="break-words">
              Drillenissen på spil · {config.recipientName} & {config.helperName} · 2026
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
                className="hover:text-[#143326] min-h-[40px] cursor-pointer whitespace-nowrap"
              >
                {isAdminUnlocked ? 'Nisseværksted' : 'Test / Nisseværksted'}
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleSignOut()}
                className="hover:text-[#A61C24] min-h-[40px] cursor-pointer text-left max-w-full truncate"
              >
                Skift konto ({user.email})
              </button>
            </div>
          </div>
        </footer>

        {/* Door Bottom Sheet */}
        <DoorSheet
          door={activeDoor}
          availability={activeDoorDay ? availabilities[activeDoorDay] : null}
          progress={activeDoorDay ? effectiveProgressMap[activeDoorDay] : undefined}
          recipientName={config.recipientName}
          helperName={config.helperName}
          defaultGiftImage={config.defaultGiftImage}
          defaultRavenImage={config.defaultRavenImage}
          isAdminUnlocked={isAdminUnlocked}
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
          onClose={() => setActiveDoorDay(null)}
          onRavenHelp={async (day) => {
            const effectiveDateKey = getEffectiveDateKey(isAdminUnlocked ? simulatedDay : null);
            if (isAdminUnlocked) {
              setTestProgressMap((prev) => ({
                ...prev,
                [day]: {
                  day,
                  solved: prev[day]?.solved ?? false,
                  ravenHelped: true,
                  openedDateKey: prev[day]?.openedDateKey ?? effectiveDateKey,
                  solvedByUid: user.uid,
                  ownerUid: config.ownerUid,
                  allowedEmails: config.allowedEmails,
                },
              }));
              return;
            }
            await recordRavenHelper({
              day,
              user,
              config,
              existingProgress: progressMap[day],
              effectiveDateKey,
            });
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
            await markDoorSolved({
              day,
              user,
              config,
              existingProgress: progressMap[day],
              effectiveDateKey,
              ravenHelped,
            });
          }}
        />

        {/* Admin Code Modal ("Jul2026") */}
        <AdminCodeModal
          open={adminCodeModalOpen}
          onClose={() => setAdminCodeModalOpen(false)}
          onUnlock={() => {
            setIsAdminUnlocked(true);
            setSimulatedDay(99);
            setTestProgressMap({});
            setAdminCodeModalOpen(false);
            setAdminDrawerOpen(true);
          }}
        />

        {/* Admin Configuration & Test Drawer */}
        <AdminDrawer
          open={adminDrawerOpen}
          onClose={() => setAdminDrawerOpen(false)}
          onLogoutAdmin={handleAdminLogout}
          config={config}
          doors={effectiveDoors}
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
