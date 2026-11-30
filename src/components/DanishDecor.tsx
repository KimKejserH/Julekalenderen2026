import React from 'react';

export function JulehjerteMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M16 28.5C16 28.5 5 20.6 5 12.2C5 8.1 8.1 5 11.8 5C13.9 5 15.3 6.1 16 7.4C16.7 6.1 18.1 5 20.2 5C23.9 5 27 8.1 27 12.2C27 20.6 16 28.5 16 28.5Z"
        fill="#A61C24"
      />
      <path
        d="M16 7.4C16.7 6.1 18.1 5 20.2 5C23.9 5 27 8.1 27 12.2C27 16.5 22.8 21.1 19.3 24.4L16 21.1L19.5 17.6L16 14.1L19.5 10.6L16 7.4Z"
        fill="#FFFDF9"
      />
      <path
        d="M12.5 10.6L16 14.1L12.5 17.6L16 21.1L12.7 24.4C14.1 26.2 16 28.5 16 28.5L19.3 24.4"
        stroke="#FFFDF9"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13 5.2C13 3.3 14.3 2 16 2C17.7 2 19 3.3 19 5.2"
        stroke="#C6923A"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SpruceDivider() {
  return (
    <div className="flex items-center justify-center gap-4 my-4" aria-hidden="true">
      <div className="h-px flex-1 bg-[#F2C964]/45" />
      <div className="w-8 h-8 rounded-full bg-[#FFFDF9]/95 border border-[#F2C964] flex items-center justify-center shadow-sm">
        <JulehjerteMark className="w-5 h-5" />
      </div>
      <div className="h-px flex-1 bg-[#F2C964]/45" />
    </div>
  );
}
