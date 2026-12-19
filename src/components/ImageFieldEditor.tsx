import React, { useRef, useState } from 'react';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { compressImageFile } from '../utils/imageHelper';

interface ImageFieldEditorProps {
  label: string;
  helperText?: string;
  value: string;
  fallbackPreviewSrc?: string;
  onChange: (nextValue: string) => void;
}

export function ImageFieldEditor({
  label,
  helperText,
  value,
  fallbackPreviewSrc,
  onChange,
}: ImageFieldEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewSrc = value || fallbackPreviewSrc || '';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      onChange(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunne ikke behandle billedet.');
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="bg-[#FFFDF9] border border-[#E4D9C8] rounded-2xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-[#143326]">{label}</div>
          {helperText && (
            <p className="text-sm text-[#6B5A50] mt-0.5 leading-relaxed">{helperText}</p>
          )}
        </div>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setError(null);
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E4D9C8] text-sm font-medium text-[#574942] hover:text-[#A61C24] hover:border-[#A61C24] flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Nulstil</span>
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        {previewSrc ? (
          <div className="w-24 h-24 rounded-xl overflow-hidden border border-[#E4D9C8] bg-[#F8F4EC] flex items-center justify-center shrink-0">
            <img
              src={previewSrc}
              alt={label}
              referrerPolicy="no-referrer"
              className="h-full w-auto max-w-none shrink-0"
            />
          </div>
        ) : (
          <div className="w-24 h-24 rounded-xl border border-dashed border-[#E4D9C8] bg-[#F8F4EC] flex items-center justify-center text-xs text-[#8E7D72] shrink-0">
            Intet billede
          </div>
        )}

        <div className="flex-1 min-w-0 w-full space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] max-w-full px-4 py-2 rounded-xl bg-[#143326] text-[#FFFDF9] text-sm font-semibold hover:bg-[#1E4635] disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {processing ? 'Behandler billede...' : 'Upload billede'}
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <input
            type="text"
            value={value.startsWith('data:image/') ? '' : value}
            onChange={(e) => {
              setError(null);
              onChange(e.target.value);
            }}
            placeholder={
              value.startsWith('data:image/')
                ? 'Eget billede uploadet (klar til at gemme)'
                : 'Eller indsæt billed-URL (https://...)'
            }
            className="w-full min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-sm text-[#221A17] placeholder:text-[#8E7D72]"
          />
          {value.trim() &&
            !value.trim().startsWith('data:image/') &&
            !value.trim().startsWith('https://') &&
            !value.trim().startsWith('http://') &&
            !value.trim().startsWith('/') && (
              <p className="text-xs text-[#A61C24]">
                Billed-linket skal starte med https:// eller http:// for at blive gemt.
              </p>
            )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[#A61C24]">
          {error}
        </p>
      )}
    </div>
  );
}
