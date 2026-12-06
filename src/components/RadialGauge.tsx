import React from 'react';

interface RadialGaugeProps {
  value: number;
  min?: number;
  max: number;
  label: string;
  displayValue: string;
  unit?: string;
  size?: number;
  accent?: 'crimson' | 'white';
}

export const RadialGauge: React.FC<RadialGaugeProps> = ({
  value,
  min = 0,
  max,
  label,
  displayValue,
  unit,
  size = 96,
  accent = 'crimson',
}) => {
  const clamped = Math.max(min, Math.min(max, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;

  const r = 38;
  const cx = 50;
  const cy = 50;
  // 240-degree Tesla/BYD cockpit sweep (-210deg to +30deg)
  const circumference = 2 * Math.PI * r;
  const arcLen = circumference * (240 / 360);
  const filledLen = arcLen * ratio;

  return (
    <div
      style={{ width: size, height: size }}
      className="relative flex flex-col items-center justify-center shrink-0"
    >
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-[210deg]" aria-hidden="true">
        <defs>
          <linearGradient id={`gauge-grad-${accent}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop
              offset="0%"
              stopColor={accent === 'crimson' ? '#EF233C' : 'var(--lv-gauge-mono-start)'}
            />
            <stop
              offset="100%"
              stopColor={accent === 'crimson' ? '#FF5E74' : 'var(--lv-gauge-mono-end)'}
            />
          </linearGradient>
        </defs>
        {/* Background track */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--lv-track)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${arcLen} ${circumference}`}
        />
        {/* Active arc */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={`url(#gauge-grad-${accent})`}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${filledLen} ${circumference}`}
          className="transition-all duration-300"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center pt-1 text-center pointer-events-none">
        <span className="text-[17px] font-mono font-bold lv-text leading-none tabular-nums">
          {displayValue}
        </span>
        {unit && (
          <span className="text-[9px] font-mono lv-muted mt-0.5 uppercase">
            {unit}
          </span>
        )}
        <span className="text-[8px] font-medium lv-muted mt-1 tracking-wide uppercase">
          {label}
        </span>
      </div>
    </div>
  );
};
