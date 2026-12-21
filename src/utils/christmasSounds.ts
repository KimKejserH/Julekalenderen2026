const SOUND_STORAGE_KEY = 'drillenissen_sound_enabled_v1';
const WELCOME_TRACK_URL =
  '/assets/aistudio/bombinsound-christmas-holiday-fun-logo-version-fairytale-moment-637723_98a70ec9.mp3';
const STORY_TRACK_URL =
  '/assets/aistudio/wings_of_freedom-christmas-piano-and-violin-643502_9aae61a3.mp3';
const CORRECT_TRACK_URL =
  '/assets/aistudio/alex-morgan-merry-christmas-545481_1047c7ad.mp3';
const WRONG_TRACK_URL =
  '/assets/aistudio/universfield-fail-trumpet-144746_674197c4.mp3';

let sharedCtx: AudioContext | null = null;
let masterBus: GainNode | null = null;
let welcomeAudio: HTMLAudioElement | null = null;
let welcomePlayPromise: Promise<boolean> | null = null;
let welcomePlayedThisSession = false;
let welcomeSessionId = 0;
let welcomeBufferPromise: Promise<AudioBuffer | null> | null = null;
let welcomeBufferSource: AudioBufferSourceNode | null = null;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

export function isSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function getOrCreateContext(): AudioContext | null {
  const Ctx = getAudioContextClass();
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctx();
    masterBus = null;
  }
  return sharedCtx;
}

export function getSharedAudioContext(): AudioContext | null {
  return getOrCreateContext();
}

/**
 * Shared warm room bus: dry signal + soft lowpass-filtered Christmas room echo.
 * This removes the dry "arcade/pinball" harshness and gives a cozy music-box / living-room feel.
 */
function getWarmBus(ctx: AudioContext): AudioNode {
  if (masterBus) return masterBus;

  const input = ctx.createGain();
  input.gain.value = 0.85;

  const warmthFilter = ctx.createBiquadFilter();
  warmthFilter.type = 'lowpass';
  warmthFilter.frequency.value = 3400;
  warmthFilter.Q.value = 0.5;

  // Gentle warm delay echo (165ms + damped feedback)
  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.165;

  const echoFilter = ctx.createBiquadFilter();
  echoFilter.type = 'lowpass';
  echoFilter.frequency.value = 1600;

  const feedback = ctx.createGain();
  feedback.gain.value = 0.24;

  const wetGain = ctx.createGain();
  wetGain.gain.value = 0.28;

  input.connect(warmthFilter);
  warmthFilter.connect(ctx.destination);

  warmthFilter.connect(delay);
  delay.connect(echoFilter);
  echoFilter.connect(feedback);
  feedback.connect(delay);
  echoFilter.connect(wetGain);
  wetGain.connect(ctx.destination);

  masterBus = input;
  return input;
}

export function unlockChristmasAudio(): void {
  try {
    const ctx = getOrCreateContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    // Prime a 1-sample silent buffer so iOS/macOS Safari unlocks hardware audio synchronously inside user gestures
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio unlock errors
  }
}

/**
 * Warm celesta / wooden music-box note with soft attack, gentle chorus detune, and natural decay.
 */
function playMusicBoxNote(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number = 0.12
): void {
  const bus = getWarmBus(ctx);
  const t0 = ctx.currentTime + startOffset;

  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  const subOsc = ctx.createOscillator();

  oscA.type = 'sine';
  oscA.frequency.setValueAtTime(freq, t0);
  oscA.detune.setValueAtTime(-3.5, t0);

  oscB.type = 'sine';
  oscB.frequency.setValueAtTime(freq, t0);
  oscB.detune.setValueAtTime(3.5, t0);

  // Soft octave shimmer only at the very start of the strike
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(freq * 2, t0);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.0001, t0);
  subGain.gain.linearRampToValueAtTime(0.14, t0 + 0.015);
  subGain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.28, duration * 0.45));

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(volume, t0 + 0.028);
  env.gain.exponentialRampToValueAtTime(volume * 0.4, t0 + duration * 0.35);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  oscA.connect(env);
  oscB.connect(env);
  subOsc.connect(subGain);
  subGain.connect(env);
  env.connect(bus);

  oscA.start(t0);
  oscB.start(t0);
  subOsc.start(t0);
  oscA.stop(t0 + duration + 0.04);
  oscB.stop(t0 + duration + 0.04);
  subOsc.stop(t0 + duration + 0.04);
}

/**
 * Warm sustained chime/pad tone for cozy Christmas chords underneath a melody.
 */
function playWarmPadTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number = 0.045
): void {
  const bus = getWarmBus(ctx);
  const t0 = ctx.currentTime + startOffset;

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t0);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(volume, t0 + 0.09);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(env);
  env.connect(bus);

  osc.start(t0);
  osc.stop(t0 + duration + 0.04);
}

/**
 * Realistic metallic sleigh-bell jingle using inharmonic brass bell partials (not noise/arcade).
 */
function playSleighJingle(
  ctx: AudioContext,
  startOffset: number,
  shakes: number = 3,
  volume: number = 0.032
): void {
  // Directly to destination via a highpass so sleigh bells stay crisp and metallic
  const partials = [2637, 3520, 4698, 5980];

  for (let s = 0; s < shakes; s++) {
    const t0 = ctx.currentTime + startOffset + s * 0.065;
    partials.forEach((baseFreq, pIdx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      // Slight pitch variation per jingle ball
      osc.frequency.setValueAtTime(baseFreq * (1 + (s % 2 === 0 ? 0.015 : -0.012)), t0);

      const gain = ctx.createGain();
      const partialVol = volume / (1 + pIdx * 0.55);
      const decay = 0.14 - pIdx * 0.018;

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(partialVol, t0 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t0);
      osc.stop(t0 + decay + 0.02);
    });
  }
}

/**
 * Warm muted wooden knock (for locked doors / gentle tap).
 */
function playWoodenKnock(
  ctx: AudioContext,
  startOffset: number,
  pitch: number = 145,
  volume: number = 0.14
): void {
  const t0 = ctx.currentTime + startOffset;

  const bodyOsc = ctx.createOscillator();
  bodyOsc.type = 'sine';
  bodyOsc.frequency.setValueAtTime(pitch, t0);
  bodyOsc.frequency.exponentialRampToValueAtTime(pitch * 0.52, t0 + 0.065);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(380, t0);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);

  bodyOsc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  bodyOsc.start(t0);
  bodyOsc.stop(t0 + 0.11);
}

async function withReadyAudio(fn: (ctx: AudioContext) => void): Promise<void> {
  if (!isSoundEnabled()) return;
  try {
    const ctx = getOrCreateContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return;
    fn(ctx);
  } catch {
    // Ignore browser audio errors cleanly
  }
}

function getOrCreateWelcomeAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!welcomeAudio) {
    const audio = new Audio(WELCOME_TRACK_URL);
    audio.preload = 'auto';
    audio.loop = false;
    audio.volume = 0.65;
    audio.setAttribute('playsinline', 'true');
    welcomeAudio = audio;
  }
  return welcomeAudio;
}

function loadWelcomeAudioBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (!welcomeBufferPromise) {
    welcomeBufferPromise = fetch(WELCOME_TRACK_URL)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch welcome track');
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .catch(() => {
        welcomeBufferPromise = null;
        return null;
      });
  }
  return welcomeBufferPromise;
}

export function preloadChristmasWelcomeSound(): void {
  if (!isSoundEnabled() || welcomePlayedThisSession) return;
  const audio = getOrCreateWelcomeAudio();
  if (audio) {
    try {
      audio.load();
    } catch {
      // Ignore preload errors
    }
  }
  const ctx = getOrCreateContext();
  if (ctx) {
    void loadWelcomeAudioBuffer(ctx);
  }
}

export function stopChristmasWelcomeSound(): void {
  welcomeSessionId++;
  if (welcomeBufferSource) {
    try {
      welcomeBufferSource.stop();
    } catch {
      // Ignore already-stopped source
    }
    try {
      welcomeBufferSource.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    welcomeBufferSource = null;
  }
  if (!welcomeAudio) return;
  try {
    welcomeAudio.pause();
    welcomeAudio.currentTime = 0;
  } catch {
    // Ignore pause errors
  }
}

export function resetWelcomeSoundForSession(): void {
  stopChristmasWelcomeSound();
  welcomePlayedThisSession = false;
  welcomePlayPromise = null;
}

/**
 * Plays the fairytale Christmas intro MP3 once the user is inside the calendar.
 * Returns true if playback started, or false if blocked by browser autoplay policy (awaiting user gesture).
 */
export function playChristmasWelcomeSound(force: boolean = false): Promise<boolean> {
  if (!isSoundEnabled()) return Promise.resolve(false);
  if (!force && welcomePlayedThisSession) return Promise.resolve(true);
  if (!force && welcomePlayPromise) return welcomePlayPromise;

  const audio = getOrCreateWelcomeAudio();
  if (!audio) return Promise.resolve(false);

  const mySessionId = ++welcomeSessionId;

  if (force) {
    if (welcomeBufferSource) {
      try {
        welcomeBufferSource.stop();
      } catch {
        // Ignore already-stopped source
      }
      welcomeBufferSource = null;
    }
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek errors before metadata loads
    }
  }

  const attempt = audio
    .play()
    .then(() => {
      if (mySessionId !== welcomeSessionId || !isSoundEnabled()) {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
        return false;
      }
      welcomePlayedThisSession = true;
      return true;
    })
    .catch(async () => {
      // If HTMLAudioElement was blocked because sign-in took >1s on Safari, use the already-unlocked Web Audio context
      if (
        mySessionId !== welcomeSessionId ||
        !isSoundEnabled() ||
        (!force && welcomePlayedThisSession)
      ) {
        return false;
      }
      const ctx = sharedCtx;
      if (!ctx || ctx.state !== 'running') {
        return false;
      }
      const buffer = await loadWelcomeAudioBuffer(ctx);
      if (
        !buffer ||
        mySessionId !== welcomeSessionId ||
        !isSoundEnabled() ||
        (!force && welcomePlayedThisSession) ||
        ctx.state !== 'running'
      ) {
        return false;
      }
      try {
        const gain = ctx.createGain();
        gain.gain.value = 0.65;
        gain.connect(ctx.destination);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.onended = () => {
          if (welcomeBufferSource === source) {
            welcomeBufferSource = null;
          }
          try {
            gain.disconnect();
          } catch {
            // Ignore disconnect errors
          }
        };
        source.start(0);
        welcomeBufferSource = source;
        welcomePlayedThisSession = true;
        return true;
      } catch {
        return false;
      }
    })
    .finally(() => {
      welcomePlayPromise = null;
    });

  welcomePlayPromise = attempt;
  return attempt;
}

export function markWelcomeSoundHandled(): void {
  welcomePlayedThisSession = true;
}

export function hasPlayedWelcomeSound(): boolean {
  return welcomePlayedThisSession;
}

/**
 * Opening a door: gentle sleigh bells followed by a warm two-note Christmas chime.
 */
export function playDoorOpenSound(): void {
  markWelcomeSoundHandled();
  void withReadyAudio((ctx) => {
    playSleighJingle(ctx, 0.01, 3, 0.028);
    playWarmPadTone(ctx, 261.63, 0.05, 0.9, 0.035);
    playMusicBoxNote(ctx, 523.25, 0.05, 0.65, 0.11); // C5
    playMusicBoxNote(ctx, 783.99, 0.22, 0.85, 0.12); // G5
  });
}

/**
 * Knocking on a locked wooden advent door ("tok-tok").
 */
export function playDoorLockedSound(): void {
  markWelcomeSoundHandled();
  void withReadyAudio((ctx) => {
    playWoodenKnock(ctx, 0.01, 145, 0.16);
    playWoodenKnock(ctx, 0.17, 132, 0.14);
  });
}

function createEffectPlayer(url: string, volume: number) {
  let audioEl: HTMLAudioElement | null = null;
  let bufferPromise: Promise<AudioBuffer | null> | null = null;

  const getOrCreateAudio = (): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!audioEl) {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.loop = false;
      audio.volume = volume;
      audio.setAttribute('playsinline', 'true');
      audioEl = audio;
    }
    return audioEl;
  };

  const loadBuffer = (ctx: AudioContext): Promise<AudioBuffer | null> => {
    if (!bufferPromise) {
      bufferPromise = fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error('Failed to fetch sound effect');
          return res.arrayBuffer();
        })
        .then((buf) => ctx.decodeAudioData(buf))
        .catch(() => {
          bufferPromise = null;
          return null;
        });
    }
    return bufferPromise;
  };

  const preload = (): void => {
    if (!isSoundEnabled()) return;
    const audio = getOrCreateAudio();
    if (audio) {
      try {
        audio.load();
      } catch {
        // Ignore preload errors
      }
    }
    const ctx = getOrCreateContext();
    if (ctx) {
      void loadBuffer(ctx);
    }
  };

  const play = (): void => {
    markWelcomeSoundHandled();
    if (!isSoundEnabled()) return;

    void (async () => {
      try {
        const ctx = getOrCreateContext();
        if (ctx) {
          if (ctx.state === 'suspended') {
            try {
              await ctx.resume();
            } catch {
              // Fall through to HTMLAudioElement fallback
            }
          }
          if (ctx.state === 'running') {
            const buffer = await loadBuffer(ctx);
            if (buffer && isSoundEnabled() && ctx.state === 'running') {
              const gain = ctx.createGain();
              gain.gain.value = volume;
              gain.connect(ctx.destination);

              const source = ctx.createBufferSource();
              source.buffer = buffer;
              source.connect(gain);
              source.onended = () => {
                try {
                  gain.disconnect();
                } catch {
                  // Ignore disconnect errors
                }
              };
              source.start(0);
              return;
            }
          }
        }

        const audio = getOrCreateAudio();
        if (!audio || !isSoundEnabled()) return;
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore seek errors
        }
        await audio.play();
      } catch {
        // Ignore browser audio errors cleanly
      }
    })();
  };

  return { preload, play };
}

const correctAnswerPlayer = createEffectPlayer(CORRECT_TRACK_URL, 0.72);
const wrongAnswerPlayer = createEffectPlayer(WRONG_TRACK_URL, 0.65);

export function preloadCorrectAnswerSound(): void {
  correctAnswerPlayer.preload();
}

export function preloadWrongAnswerSound(): void {
  wrongAnswerPlayer.preload();
}

/**
 * Correct answer: uploaded Merry Christmas chime MP3.
 */
export function playCorrectAnswerSound(): void {
  correctAnswerPlayer.play();
}

/**
 * Wrong guess: uploaded fail trumpet MP3.
 */
export function playWrongAnswerSound(): void {
  wrongAnswerPlayer.play();
}

/**
 * Delicate sleigh-bell sparkle when opening Story, Gallery, or a hint.
 */
export function playSoftSparkleSound(): void {
  void withReadyAudio((ctx) => {
    playSleighJingle(ctx, 0.01, 2, 0.024);
    playMusicBoxNote(ctx, 783.99, 0.04, 0.48, 0.075);
  });
}

/**
 * Subtle soft wooden tap when picking a word chip or quiz option.
 */
export function playTileTapSound(): void {
  void withReadyAudio((ctx) => {
    playWoodenKnock(ctx, 0.005, 290, 0.055);
  });
}

// --- Instrumental Christmas Story Music (Piano & Violin MP3) ---

let storySessionId = 0;
let storyAudio: HTMLAudioElement | null = null;
let storyBufferPromise: Promise<AudioBuffer | null> | null = null;
let storyBufferSource: AudioBufferSourceNode | null = null;
let storyBufferGain: GainNode | null = null;
let storyCurrentlyPlaying = false;
let inFlightStoryStart: Promise<boolean> | null = null;

function getOrCreateStoryAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!storyAudio) {
    const audio = new Audio(STORY_TRACK_URL);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = 0.48;
    audio.setAttribute('playsinline', 'true');
    storyAudio = audio;
  }
  return storyAudio;
}

function loadStoryAudioBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (!storyBufferPromise) {
    storyBufferPromise = fetch(STORY_TRACK_URL)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch story track');
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .catch(() => {
        storyBufferPromise = null;
        return null;
      });
  }
  return storyBufferPromise;
}

export function stopStoryMusic(): void {
  storySessionId++;
  storyCurrentlyPlaying = false;
  inFlightStoryStart = null;

  if (storyAudio) {
    try {
      storyAudio.pause();
      storyAudio.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  if (storyBufferSource) {
    try {
      storyBufferSource.stop();
    } catch {
      // Ignore already-stopped source
    }
    try {
      storyBufferSource.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    storyBufferSource = null;
  }

  if (storyBufferGain) {
    try {
      storyBufferGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    storyBufferGain = null;
  }
}

export function isStoryMusicPlaying(): boolean {
  return storyCurrentlyPlaying;
}

/**
 * Plays the looping Christmas piano & violin track while reading the story.
 * Resolves true if audio actually started playing, false if blocked (e.g. awaiting gesture) or muted.
 */
export function startStoryMusic(): Promise<boolean> {
  if (!isSoundEnabled()) {
    stopStoryMusic();
    return Promise.resolve(false);
  }

  if (storyCurrentlyPlaying) {
    return Promise.resolve(true);
  }
  if (inFlightStoryStart) {
    return inFlightStoryStart;
  }

  stopStoryMusic();
  const mySessionId = ++storySessionId;

  const run = async (): Promise<boolean> => {
    try {
      const audio = getOrCreateStoryAudio();
      if (audio) {
        try {
          await audio.play();
          if (mySessionId !== storySessionId || !isSoundEnabled()) {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch {
              // Ignore pause errors
            }
            return false;
          }
          storyCurrentlyPlaying = true;
          return true;
        } catch {
          // Fall through to unlocked Web Audio buffer playback if available
        }
      }

      if (mySessionId !== storySessionId || !isSoundEnabled()) {
        return false;
      }

      const ctx = sharedCtx;
      if (!ctx || ctx.state !== 'running') {
        return false;
      }

      const buffer = await loadStoryAudioBuffer(ctx);
      if (
        !buffer ||
        mySessionId !== storySessionId ||
        !isSoundEnabled() ||
        ctx.state !== 'running'
      ) {
        return false;
      }

      const gain = ctx.createGain();
      gain.gain.value = 0.48;
      gain.connect(ctx.destination);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start(0);

      storyBufferGain = gain;
      storyBufferSource = source;
      storyCurrentlyPlaying = true;
      return true;
    } catch {
      storyCurrentlyPlaying = false;
      return false;
    } finally {
      if (mySessionId === storySessionId) {
        inFlightStoryStart = null;
      }
    }
  };

  inFlightStoryStart = run();
  return inFlightStoryStart;
}

