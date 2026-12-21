const MAX_AUDIO_CHARS = 900_000;
const RAW_DIRECT_BYTES_LIMIT = 630_000;

const SAFE_DIRECT_MIME_PREFIXES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
];

export function sanitizeAudioValue(value: string | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.length > 920_000) {
    return '';
  }
  if (
    trimmed.startsWith('data:audio/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return '';
}

function guessAudioMimeFromFile(file: File): string {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('audio/')) return type;
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.mp3')) return 'audio/mpeg';
  if (lowerName.endsWith('.wav')) return 'audio/wav';
  if (lowerName.endsWith('.m4a')) return 'audio/mp4';
  if (lowerName.endsWith('.aac')) return 'audio/aac';
  if (lowerName.endsWith('.ogg')) return 'audio/ogg';
  if (lowerName.endsWith('.webm')) return 'audio/webm';
  return '';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

function mixDownToMono(decoded: AudioBuffer, maxSeconds: number): AudioBuffer | { samples: Float32Array; sampleRate: number } {
  const frameCount = Math.min(decoded.length, Math.floor(decoded.sampleRate * maxSeconds));
  const mono = new Float32Array(frameCount);
  const channels = decoded.numberOfChannels;
  for (let ch = 0; ch < channels; ch++) {
    const channelData = decoded.getChannelData(ch);
    for (let i = 0; i < frameCount; i++) {
      mono[i] += channelData[i] / channels;
    }
  }
  return { samples: mono, sampleRate: decoded.sampleRate };
}

async function resampleMono(
  samples: Float32Array,
  sourceRate: number,
  targetRate: number
): Promise<Float32Array> {
  if (sourceRate === targetRate) return samples;
  const targetLength = Math.max(1, Math.round((samples.length * targetRate) / sourceRate));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (OfflineCtx) {
    const offline = new OfflineCtx(1, targetLength, targetRate);
    const srcBuffer = offline.createBuffer(1, samples.length, sourceRate);
    srcBuffer.getChannelData(0).set(samples);
    const source = offline.createBufferSource();
    source.buffer = srcBuffer;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  }

  // Linear interpolation fallback
  const out = new Float32Array(targetLength);
  const ratio = sourceRate / targetRate;
  for (let i = 0; i < targetLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[idx] ?? 0;
    const b = samples[Math.min(samples.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export async function processAudioFile(file: File): Promise<{
  dataUrl: string;
  fileName: string;
}> {
  const mime = guessAudioMimeFromFile(file);
  const fileName = file.name.trim().slice(0, 160) || 'lydfil.mp3';
  const rawBuffer = await file.arrayBuffer();

  // Keep original audio intact if it is already compact and browser-friendly
  if (
    file.size <= RAW_DIRECT_BYTES_LIMIT &&
    mime &&
    SAFE_DIRECT_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))
  ) {
    const base64 = arrayBufferToBase64(rawBuffer);
    const dataUrl = `data:${mime};base64,${base64}`;
    if (dataUrl.length <= MAX_AUDIO_CHARS) {
      return { dataUrl, fileName };
    }
  }

  // Otherwise decode and compress to mono WAV so large files / voice memos fit cleanly
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) {
    throw new Error('Browseren understøtter ikke lydbehandling. Prøv en mindre MP3-fil.');
  }

  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
    const attempts: Array<{ maxSeconds: number; sampleRate: number }> = [
      { maxSeconds: 20, sampleRate: 22050 },
      { maxSeconds: 18, sampleRate: 16000 },
      { maxSeconds: 16, sampleRate: 12000 },
      { maxSeconds: 15, sampleRate: 8000 },
    ];

    for (const attempt of attempts) {
      const { samples, sampleRate } = mixDownToMono(decoded, attempt.maxSeconds) as {
        samples: Float32Array;
        sampleRate: number;
      };
      const targetRate = Math.min(sampleRate, attempt.sampleRate);
      const resampled = await resampleMono(samples, sampleRate, targetRate);
      const wavBuffer = encodeMonoWav(resampled, targetRate);
      const dataUrl = `data:audio/wav;base64,${arrayBufferToBase64(wavBuffer)}`;
      if (dataUrl.length <= MAX_AUDIO_CHARS) {
        return { dataUrl, fileName };
      }
    }
  } catch {
    throw new Error(
      'Kunne ikke indlæse lydfilen. Brug venligst en gyldig MP3-, WAV- eller M4A-fil.'
    );
  } finally {
    try {
      await ctx.close();
    } catch {
      // Ignore context close errors
    }
  }

  throw new Error(
    'Lydfilen er desværre for lang til at gemme direkte. Brug et kortere klip (op til ca. 15–20 sekunder).'
  );
}

/**
 * Synchronously converts a data:audio/... URL to a Blob object URL so iOS Safari
 * can call audio.play() inside the same user click gesture without async delay.
 */
export function audioSourceToPlayableUrl(source: string): {
  url: string;
  isObjectUrl: boolean;
} {
  const clean = source.trim();
  if (!clean.startsWith('data:audio/')) {
    return { url: clean, isObjectUrl: false };
  }
  const commaIdx = clean.indexOf(',');
  if (commaIdx === -1) {
    return { url: clean, isObjectUrl: false };
  }
  const header = clean.slice(5, commaIdx); // e.g. audio/mpeg;base64
  const mime = header.split(';')[0] || 'audio/mpeg';
  const payload = clean.slice(commaIdx + 1);
  if (!header.includes(';base64')) {
    const blob = new Blob([decodeURIComponent(payload)], { type: mime });
    return { url: URL.createObjectURL(blob), isObjectUrl: true };
  }
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mime });
  return { url: URL.createObjectURL(blob), isObjectUrl: true };
}

/**
 * Decodes a data:audio/... URL directly into an ArrayBuffer for Web Audio decoding
 * without needing fetch() on a blob URL.
 */
export function audioDataToArrayBuffer(source: string): ArrayBuffer | null {
  const clean = source.trim();
  if (!clean.startsWith('data:audio/')) return null;
  const commaIdx = clean.indexOf(',');
  if (commaIdx === -1) return null;
  const header = clean.slice(5, commaIdx);
  const payload = clean.slice(commaIdx + 1);
  if (!header.includes(';base64')) {
    const decoded = decodeURIComponent(payload);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      bytes[i] = decoded.charCodeAt(i);
    }
    return bytes.buffer;
  }
  try {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}
