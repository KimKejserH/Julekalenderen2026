import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { ADMIN_CODE } from '../utils/dateLock';

interface AdminCodeModalProps {
  open: boolean;
  onClose: () => void;
  onUnlock: () => void;
}

export function AdminCodeModal({ open, onClose, onUnlock }: AdminCodeModalProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim() === ADMIN_CODE) {
      setCode('');
      setError(null);
      onUnlock();
    } else {
      setError('Forkert nisse-kode. Prøv igen.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#143326]/60 backdrop-blur-xs px-safe py-3 sm:p-4 overflow-y-auto overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-code-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-[92dvh] overflow-y-auto overflow-x-hidden bg-[#FFFDF9] border border-[#E4D9C8] rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#A61C24]">
              <KeyRound className="w-4 h-4" />
              <span>Test & Opsætning</span>
            </div>
            <h2
              id="admin-code-title"
              className="font-display text-2xl font-semibold text-[#143326]"
            >
              Åbn Nisseværkstedet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Luk"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#E4D9C8] text-[#221A17] hover:bg-[#F8F4EC] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-base text-[#574942] leading-relaxed">
          Indtast admin-koden for at konfigurere de 24 låger, ændre gemmesteder eller teste kalenderen.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-code-input"
              className="block text-sm font-medium text-[#574942] mb-1.5"
            >
              Admin-kode
            </label>
            <input
              id="admin-code-input"
              type="password"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Indtast kode..."
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#F8F4EC] border border-[#E4D9C8] text-base text-[#221A17] focus:outline-none focus:border-[#A61C24]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#A61C24]">
              {error}
            </p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] px-4 py-3 rounded-xl border border-[#E4D9C8] text-base font-medium text-[#221A17] hover:bg-[#F8F4EC] cursor-pointer"
            >
              Annuller
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#143326] text-[#FFFDF9] text-base font-semibold hover:bg-[#1E4635] cursor-pointer"
            >
              Lås op
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
