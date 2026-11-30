import React from 'react';

interface Snowflake {
  id: number;
  leftPct: number;
  sizePx: number;
  fallDurationSec: number;
  fallDelaySec: number;
  swayDurationSec: number;
  swayDelaySec: number;
  opacity: number;
}

const SNOWFLAKES: Snowflake[] = [
  { id: 1, leftPct: 3, sizePx: 6, fallDurationSec: 12, fallDelaySec: -2, swayDurationSec: 3.4, swayDelaySec: -1, opacity: 0.75 },
  { id: 2, leftPct: 7, sizePx: 4, fallDurationSec: 16, fallDelaySec: -9, swayDurationSec: 4.1, swayDelaySec: -2, opacity: 0.55 },
  { id: 3, leftPct: 11, sizePx: 8, fallDurationSec: 11, fallDelaySec: -5, swayDurationSec: 3.8, swayDelaySec: -0.5, opacity: 0.85 },
  { id: 4, leftPct: 15, sizePx: 5, fallDurationSec: 14, fallDelaySec: -11, swayDurationSec: 4.5, swayDelaySec: -3, opacity: 0.65 },
  { id: 5, leftPct: 19, sizePx: 7, fallDurationSec: 13, fallDelaySec: -3, swayDurationSec: 3.2, swayDelaySec: -1.4, opacity: 0.7 },
  { id: 6, leftPct: 23, sizePx: 4, fallDurationSec: 18, fallDelaySec: -14, swayDurationSec: 4.8, swayDelaySec: -2.2, opacity: 0.5 },
  { id: 7, leftPct: 27, sizePx: 9, fallDurationSec: 10, fallDelaySec: -6, swayDurationSec: 3.6, swayDelaySec: -0.8, opacity: 0.85 },
  { id: 8, leftPct: 31, sizePx: 5, fallDurationSec: 15, fallDelaySec: -1, swayDurationSec: 4.2, swayDelaySec: -2.6, opacity: 0.6 },
  { id: 9, leftPct: 35, sizePx: 7, fallDurationSec: 12.5, fallDelaySec: -8, swayDurationSec: 3.5, swayDelaySec: -1.2, opacity: 0.78 },
  { id: 10, leftPct: 39, sizePx: 4, fallDurationSec: 17, fallDelaySec: -13, swayDurationSec: 5.0, swayDelaySec: -3.1, opacity: 0.52 },
  { id: 11, leftPct: 43, sizePx: 6, fallDurationSec: 11.5, fallDelaySec: -4, swayDurationSec: 3.9, swayDelaySec: -0.4, opacity: 0.74 },
  { id: 12, leftPct: 47, sizePx: 8, fallDurationSec: 10.5, fallDelaySec: -7, swayDurationSec: 3.3, swayDelaySec: -2.0, opacity: 0.82 },
  { id: 13, leftPct: 51, sizePx: 5, fallDurationSec: 15.5, fallDelaySec: -12, swayDurationSec: 4.4, swayDelaySec: -1.6, opacity: 0.62 },
  { id: 14, leftPct: 55, sizePx: 7, fallDurationSec: 13.5, fallDelaySec: -2.5, swayDurationSec: 3.7, swayDelaySec: -2.8, opacity: 0.75 },
  { id: 15, leftPct: 59, sizePx: 4, fallDurationSec: 19, fallDelaySec: -15, swayDurationSec: 4.9, swayDelaySec: -0.9, opacity: 0.48 },
  { id: 16, leftPct: 63, sizePx: 8, fallDurationSec: 11.2, fallDelaySec: -6.5, swayDurationSec: 3.1, swayDelaySec: -1.8, opacity: 0.84 },
  { id: 17, leftPct: 67, sizePx: 5, fallDurationSec: 14.5, fallDelaySec: -10, swayDurationSec: 4.3, swayDelaySec: -2.4, opacity: 0.64 },
  { id: 18, leftPct: 71, sizePx: 6, fallDurationSec: 12.8, fallDelaySec: -3.5, swayDurationSec: 3.6, swayDelaySec: -0.7, opacity: 0.72 },
  { id: 19, leftPct: 75, sizePx: 9, fallDurationSec: 10.2, fallDelaySec: -8.5, swayDurationSec: 4.0, swayDelaySec: -3.3, opacity: 0.86 },
  { id: 20, leftPct: 79, sizePx: 4, fallDurationSec: 17.5, fallDelaySec: -14.5, swayDurationSec: 4.7, swayDelaySec: -1.5, opacity: 0.5 },
  { id: 21, leftPct: 83, sizePx: 6, fallDurationSec: 13.2, fallDelaySec: -4.5, swayDurationSec: 3.5, swayDelaySec: -2.1, opacity: 0.74 },
  { id: 22, leftPct: 87, sizePx: 7, fallDurationSec: 11.8, fallDelaySec: -9.5, swayDurationSec: 4.2, swayDelaySec: -0.3, opacity: 0.8 },
  { id: 23, leftPct: 91, sizePx: 5, fallDurationSec: 15.8, fallDelaySec: -1.5, swayDurationSec: 3.8, swayDelaySec: -2.7, opacity: 0.62 },
  { id: 24, leftPct: 95, sizePx: 7, fallDurationSec: 12.2, fallDelaySec: -7.5, swayDurationSec: 4.6, swayDelaySec: -1.1, opacity: 0.76 },
  { id: 25, leftPct: 13, sizePx: 5, fallDurationSec: 16.5, fallDelaySec: -12.5, swayDurationSec: 4.1, swayDelaySec: -2.5, opacity: 0.58 },
  { id: 26, leftPct: 49, sizePx: 6, fallDurationSec: 14.0, fallDelaySec: -5.5, swayDurationSec: 3.9, swayDelaySec: -1.9, opacity: 0.68 },
  { id: 27, leftPct: 73, sizePx: 5, fallDurationSec: 16.2, fallDelaySec: -11.5, swayDurationSec: 4.4, swayDelaySec: -0.6, opacity: 0.6 },
  { id: 28, leftPct: 89, sizePx: 4, fallDurationSec: 18.5, fallDelaySec: -6.0, swayDurationSec: 5.1, swayDelaySec: -3.0, opacity: 0.48 },
];

export function Snowfall() {
  return (
    <div
      aria-hidden="true"
      className="snowfall-layer fixed inset-0 z-20 pointer-events-none overflow-hidden select-none"
    >
      {SNOWFLAKES.map((flake) => (
        <div
          key={flake.id}
          className="snowflake-fall"
          style={{
            left: `${flake.leftPct}%`,
            animationDuration: `${flake.fallDurationSec}s`,
            animationDelay: `${flake.fallDelaySec}s`,
          }}
        >
          <span
            className="snowflake-sway"
            style={{
              width: `${flake.sizePx}px`,
              height: `${flake.sizePx}px`,
              opacity: flake.opacity,
              animationDuration: `${flake.swayDurationSec}s`,
              animationDelay: `${flake.swayDelaySec}s`,
            }}
          />
        </div>
      ))}
    </div>
  );
}
