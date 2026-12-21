import { getDoorAudio } from '../services/calendarService';
import { audioDataToArrayBuffer, audioSourceToPlayableUrl } from './audioHelper';
import { getSharedAudioContext, isSoundEnabled } from './christmasSounds';

export interface DoorAudioStatus {
  loading: boolean;
  ready: boolean;
  playing: boolean;
  fileName: string;
  error: string | null;
}

interface CachedEntry {
  cacheKey: string;
  audioData: string;
  fileName: string;
  objectUrl: string;
  isObjectUrl: boolean;
  audio: HTMLAudioElement;
  audioBuffer: AudioBuffer | null;
  decodePromise: Promise<AudioBuffer | null> | null;
}

const cache = new Map<number, CachedEntry>();
const inFlight = new Map<number, { cacheKey: string; promise: Promise<CachedEntry | null> }>();
const listeners = new Set<() => void>();

let activeDay: number | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeBufferGain: GainNode | null = null;
let activeSessionId = 0;
let isPlayingActive = false;
let activeError: string | null = null;

function notify(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeDoorAudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isDoorAudioActiveForDay(day: number | null | undefined): boolean {
  if (!day) return false;
  return activeDay === day && !activeError;
}

export function getDoorAudioStatus(day: number | null | undefined): DoorAudioStatus {
  if (!day) {
    return { loading: false, ready: false, playing: false, fileName: '', error: null };
  }
  const entry = cache.get(day);
  const loading = inFlight.has(day) && !entry;
  return {
    loading,
    ready: Boolean(entry),
    playing: activeDay === day && isPlayingActive,
    fileName: entry?.fileName ?? '',
    error: activeDay === day ? activeError : null,
  };
}

function revokeEntry(entry: CachedEntry): void {
  try {
    entry.audio.pause();
    entry.audio.src = '';
  } catch {
    // Ignore cleanup errors
  }
  if (entry.isObjectUrl && entry.objectUrl) {
    try {
      URL.revokeObjectURL(entry.objectUrl);
    } catch {
      // Ignore revoke errors
    }
  }
}

function decodeEntryBuffer(entry: CachedEntry): Promise<AudioBuffer | null> {
  if (entry.audioBuffer) return Promise.resolve(entry.audioBuffer);
  if (entry.decodePromise) return entry.decodePromise;

  const ctx = getSharedAudioContext();
  if (!ctx) return Promise.resolve(null);

  const directBuf = audioDataToArrayBuffer(entry.audioData);
  const bufferPromise: Promise<ArrayBuffer> = directBuf
    ? Promise.resolve(directBuf)
    : fetch(entry.objectUrl).then((res) => {
        if (!res.ok) throw new Error('Failed to read audio');
        return res.arrayBuffer();
      });

  const p = bufferPromise
    .then((buf) => ctx.decodeAudioData(buf.slice(0)))
    .then((decoded) => {
      entry.audioBuffer = decoded;
      return decoded;
    })
    .catch(() => {
      entry.decodePromise = null;
      return null;
    });

  entry.decodePromise = p;
  return p;
}

function startWebAudioLoop(
  day: number,
  ctx: AudioContext,
  buffer: AudioBuffer,
  mySessionId: number
): boolean {
  if (mySessionId !== activeSessionId) return false;
  try {
    const gain = ctx.createGain();
    gain.gain.value = 0.82;
    gain.connect(ctx.destination);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    source.connect(gain);
    source.onended = () => {
      // Only fires when explicitly stopped via stopDoorAudioPlayback() because loop = true.
      if (activeBufferSource === source) {
        activeBufferSource = null;
        if (activeBufferGain) {
          try {
            activeBufferGain.disconnect();
          } catch {
            // Ignore disconnect errors
          }
          activeBufferGain = null;
        }
      }
    };
    source.start(0);
    activeBufferSource = source;
    activeBufferGain = gain;
    isPlayingActive = true;
    activeError = null;
    notify();
    return true;
  } catch {
    return false;
  }
}

function buildCacheEntry(
  day: number,
  cacheKey: string,
  audioData: string,
  fileName: string
): CachedEntry {
  const playable = audioSourceToPlayableUrl(audioData);
  const audio = new Audio(playable.url);
  audio.preload = 'auto';
  audio.loop = true;
  audio.volume = 0.82;
  audio.setAttribute('playsinline', 'true');

  const entry: CachedEntry = {
    cacheKey,
    audioData,
    fileName,
    objectUrl: playable.url,
    isObjectUrl: playable.isObjectUrl,
    audio,
    audioBuffer: null,
    decodePromise: null,
  };

  audio.onended = () => {
    // Safety net for browsers/blob URLs that fire ended despite loop=true.
    if (activeDay !== day || !isPlayingActive) return;

    const ctx = getSharedAudioContext();
    if (entry.audioBuffer && ctx && ctx.state === 'running') {
      const currentSession = activeSessionId;
      if (startWebAudioLoop(day, ctx, entry.audioBuffer, currentSession)) {
        return;
      }
    }

    try {
      audio.loop = true;
      audio.currentTime = 0;
      const retry = audio.play();
      if (retry) {
        retry.catch(() => {
          if (activeDay === day) {
            isPlayingActive = false;
            activeError = 'Tryk på knappen for at fortsætte afspilningen.';
            notify();
          }
        });
      }
    } catch {
      if (activeDay === day) {
        isPlayingActive = false;
        activeError = 'Tryk på knappen for at fortsætte afspilningen.';
        notify();
      }
    }
  };

  audio.onerror = () => {
    if (activeDay === day && !activeBufferSource) {
      isPlayingActive = false;
      activeError = 'Kunne ikke afspille lydfilen på denne enhed.';
      notify();
    }
  };

  try {
    audio.load();
  } catch {
    // Ignore preload errors
  }

  // Decode right away into Web Audio so looping is gapless & rock-solid across browsers
  void decodeEntryBuffer(entry);

  return entry;
}

/**
 * Preloads the doorAudio document for a given day (e.g. text_images doors) right after calendar load.
 * Reuses cached audio if cacheKey (taskAudioName + updatedAt) matches.
 */
export function preloadDoorAudio(day: number, cacheKey: string): Promise<CachedEntry | null> {
  const existing = cache.get(day);
  if (existing && existing.cacheKey === cacheKey) {
    return Promise.resolve(existing);
  }

  const pending = inFlight.get(day);
  if (pending && pending.cacheKey === cacheKey) {
    return pending.promise;
  }

  const promise = getDoorAudio(day)
    .then((audioDoc) => {
      if (!audioDoc?.audioData?.trim()) {
        if (existing) {
          revokeEntry(existing);
          cache.delete(day);
        }
        return null;
      }

      const nextEntry = buildCacheEntry(
        day,
        cacheKey,
        audioDoc.audioData.trim(),
        audioDoc.fileName || ''
      );

      const current = cache.get(day);
      if (current) {
        if (activeDay === day) {
          stopDoorAudioPlayback();
        }
        revokeEntry(current);
      }
      cache.set(day, nextEntry);
      return nextEntry;
    })
    .catch(() => null)
    .finally(() => {
      const currentPending = inFlight.get(day);
      if (currentPending && currentPending.cacheKey === cacheKey) {
        inFlight.delete(day);
      }
      notify();
    });

  inFlight.set(day, { cacheKey, promise });
  notify();
  return promise;
}

export function stopDoorAudioPlayback(): void {
  activeSessionId++;
  if (activeBufferSource) {
    try {
      activeBufferSource.stop();
    } catch {
      // Ignore already-stopped source
    }
    try {
      activeBufferSource.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeBufferSource = null;
  }
  if (activeBufferGain) {
    try {
      activeBufferGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeBufferGain = null;
  }

  if (activeDay !== null) {
    const entry = cache.get(activeDay);
    if (entry) {
      try {
        entry.audio.pause();
        entry.audio.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
    }
  }

  const hadChange = isPlayingActive || activeDay !== null || activeError !== null;
  isPlayingActive = false;
  activeDay = null;
  activeError = null;
  if (hadChange) notify();
}

/**
 * Plays preloaded door audio for `day` in a continuous loop until stopped or door is closed.
 * Prefers Web Audio API AudioBufferSourceNode (gapless, rock-solid looping on Safari & Chrome),
 * with HTMLAudioElement loop=true as fallback for streaming external URLs or locked contexts.
 */
export function playPreloadedDoorAudio(
  day: number,
  options?: { ignoreMute?: boolean; cacheKey?: string }
): Promise<boolean> {
  if (!options?.ignoreMute && !isSoundEnabled()) {
    return Promise.resolve(false);
  }

  stopDoorAudioPlayback();
  const mySessionId = ++activeSessionId;
  activeDay = day;
  activeError = null;

  const startEntry = async (entry: CachedEntry): Promise<boolean> => {
    if (mySessionId !== activeSessionId) return false;
    if (!options?.ignoreMute && !isSoundEnabled()) return false;

    const ctx = getSharedAudioContext();

    // 1. Prefer Web Audio looping for uploaded data:audio files (gapless & immune to blob loop bugs)
    if (ctx && entry.audioData.startsWith('data:audio/')) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
      } catch {
        // Ignore resume failure and fall through to HTMLAudioElement
      }

      if (mySessionId !== activeSessionId) return false;
      if (!options?.ignoreMute && !isSoundEnabled()) return false;

      if (ctx.state === 'running') {
        const buffer = entry.audioBuffer ?? (await decodeEntryBuffer(entry));
        if (mySessionId !== activeSessionId) return false;
        if (!options?.ignoreMute && !isSoundEnabled()) return false;
        if (buffer && ctx.state === 'running') {
          if (startWebAudioLoop(day, ctx, buffer, mySessionId)) {
            return true;
          }
        }
      }
    }

    // 2. Fallback (or streaming external URL): HTMLAudioElement with loop=true
    try {
      entry.audio.loop = true;
      entry.audio.currentTime = 0;
      const playPromise = entry.audio.play();
      isPlayingActive = true;
      notify();
      if (playPromise) {
        await playPromise;
      }
      if (mySessionId !== activeSessionId) {
        try {
          entry.audio.pause();
          entry.audio.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
        return false;
      }
      return true;
    } catch {
      if (mySessionId === activeSessionId) {
        isPlayingActive = false;
        activeError = 'Tryk på knappen for at afspille lyden.';
        notify();
      }
      return false;
    }
  };

  const cached = cache.get(day);
  if (cached && (!options?.cacheKey || cached.cacheKey === options.cacheKey)) {
    return startEntry(cached);
  }

  // Not yet cached — fetch and play once ready
  return preloadDoorAudio(day, options?.cacheKey ?? `day_${day}`).then((entry) => {
    if (!entry || mySessionId !== activeSessionId) return false;
    return startEntry(entry);
  });
}

export function invalidateDoorAudioCache(day: number): void {
  if (activeDay === day) {
    stopDoorAudioPlayback();
  }
  const existing = cache.get(day);
  if (existing) {
    revokeEntry(existing);
    cache.delete(day);
  }
  inFlight.delete(day);
  notify();
}

export function clearDoorAudioCache(): void {
  stopDoorAudioPlayback();
  cache.forEach((entry) => revokeEntry(entry));
  cache.clear();
  inFlight.clear();
  notify();
}
