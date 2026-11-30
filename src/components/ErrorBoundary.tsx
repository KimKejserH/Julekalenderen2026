import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Ukendt fejl' };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Noget gik galt med forbindelsen til julekalenderen.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly =
          'Din Google-konto har ikke adgang til denne kalender endnu. Bed Kim om at tilføje din e-mail i Nisseværkstedet.';
      }

      return (
        <div className="min-h-dvh bg-[#F8F4EC] text-[#221A17] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FFFDF9] border border-[#E4D9C8] rounded-3xl p-8 text-center shadow-sm">
            <h1 className="font-display text-2xl font-semibold text-[#143326] mb-3">
              Ups — Drillenissen snublede!
            </h1>
            <p className="text-sm leading-relaxed text-[#574942] mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#A61C24] text-white font-medium text-sm hover:bg-[#8C151C] transition-colors cursor-pointer"
            >
              Prøv igen
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
