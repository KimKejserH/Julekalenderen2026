import React, { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, RotateCcw, Upload } from 'lucide-react';
import { audioSourceToPlayableUrl, processAudioFile } from '../utils/audioHelper';

interface AudioFieldEditorProps {
  label: string;
  helperText?: string;
  audioData: string;
  fileName: string;
  loading?: boolean;
  loop?: boolean;
  onChange: (nextAudioData: string, nextFileName: string) => void;
}

export function AudioFieldEditor({
  label,
  helperText,
  audioData,
  fileName,
  loading = false,
  loop = false,
  onChange,
}: AudioFieldEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopPreview = () => {
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
      audioElRef.current = null;
    }
    setPlaying(false);
  };

  useEffect(() => {
    stopPreview();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    return () => {
      stopPreview();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [audioData]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopPreview();
    setProcessing(true);
    setError(null);
    try {
      const processed = await processAudioFile(file);
      onChange(processed.dataUrl, processed.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunne ikke behandle lydfilen.');
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTogglePreview = () => {
    if (!audioData.trim()) return;
    if (playing) {
      stopPreview();
      return;
    }

    setError(null);
    try {
      if (!audioElRef.current) {
        const playable = audioSourceToPlayableUrl(audioData);
        if (playable.isObjectUrl) {
          if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current);
          }
          objectUrlRef.current = playable.url;
        }
        const el = new Audio(playable.url);
        el.loop = loop;
        el.setAttribute('playsinline', 'true');
        el.onended = () => {
          if (loop) {
            try {
              el.currentTime = 0;
              void el.play().catch(() => setPlaying(false));
              return;
            } catch {
              // Fall through to stop
            }
          }
          setPlaying(false);
        };
        el.onerror = () => {
          setPlaying(false);
          setError('Kunne ikke afspille denne lydfil i browseren.');
        };
        audioElRef.current = el;
      }
      audioElRef.current.loop = loop;
      audioElRef.current.currentTime = 0;
      const playPromise = audioElRef.current.play();
      setPlaying(true);
      if (playPromise) {
        playPromise.catch(() => {
          setPlaying(false);
          setError('Afspilning blev blokeret af browseren. Prøv igen.');
        });
      }
    } catch {
      setPlaying(false);
      setError('Kunne ikke afspille lydfilen.');
    }
  };

  const isDataAudio = audioData.startsWith('data:audio/');

  return (
    <div className="bg-[#FFFDF9] border border-[#E4D9C8] rounded-2xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-[#143326]">{label}</div>
          {helperText && (
            <p className="text-sm text-[#6B5A50] mt-0.5 leading-relaxed">{helperText}</p>
          )}
        </div>
        {audioData && (
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onChange('', '');
              setError(null);
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E4D9C8] text-sm font-medium text-[#574942] hover:text-[#A61C24] hover:border-[#A61C24] flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Fjern</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={processing || loading}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
        >
          <Upload className="w-4 h-4 shrink-0" />
          <span>
            {loading
              ? 'Henter lydfil...'
              : processing
                ? 'Behandler lydfil...'
                : audioData
                  ? 'Skift lydfil'
                  : 'Upload lydfil'}
          </span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
          onChange={handleFileChange}
          className="hidden"
        />

        {audioData && (
          <button
            type="button"
            onClick={handleTogglePreview}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FDF4DC] border border-[#F2C964] text-[#143326] text-sm font-semibold hover:bg-[#F3E7CF] inline-flex items-center gap-2 cursor-pointer"
          >
            {playing ? (
              <>
                <Pause className="w-4 h-4 text-[#A61C24] shrink-0" />
                <span>Stop prøveafspilning</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 text-[#A61C24] shrink-0" />
                <span>Hør lyden</span>
              </>
            )}
          </button>
        )}
      </div>

      {audioData ? (
        <div className="flex items-center gap-2 text-sm text-[#143326] bg-[#F8F4EC] border border-[#E4D9C8] rounded-xl px-3.5 py-2.5">
          <Music className="w-4 h-4 text-[#A61C24] shrink-0" />
          <span className="truncate font-medium">
            {fileName || (isDataAudio ? 'Uploadet lydfil (klar til at gemme)' : audioData)}
          </span>
        </div>
      ) : (
        <div className="text-xs text-[#6B5A50]">
          Understøtter MP3, WAV, M4A og lydoptagelser (op til ca. 15–20 sek. komprimeres automatisk).
        </div>
      )}

      <input
        type="text"
        value={isDataAudio ? '' : audioData}
        onChange={(e) => {
          setError(null);
          const next = e.target.value;
          onChange(next, next.trim() ? fileName || 'Ekstern lydfil' : '');
        }}
        placeholder={
          isDataAudio
            ? 'Egen lydfil uploadet (klar til at gemme)'
            : 'Eller indsæt lyd-URL (https://...)'
        }
        className="w-full min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-sm text-[#221A17] placeholder:text-[#8E7D72]"
      />

      {audioData.trim() &&
        !isDataAudio &&
        !audioData.trim().startsWith('https://') &&
        !audioData.trim().startsWith('http://') &&
        !audioData.trim().startsWith('/') && (
          <p className="text-xs text-[#A61C24]">
            Lyd-linket skal starte med https:// eller http:// for at blive gemt.
          </p>
        )}

      {error && (
        <p role="alert" className="text-sm text-[#A61C24]">
          {error}
        </p>
      )}
    </div>
  );
}
