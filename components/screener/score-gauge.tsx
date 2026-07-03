"use client";

import { useEffect, useState } from "react";
import { animate, motion } from "motion/react";

const RING_COLOR: Record<string, string> = {
  strong_yes: "oklch(0.78 0.16 155)",
  yes: "oklch(0.8 0.15 150)",
  lean_no: "oklch(0.82 0.15 80)",
  no: "oklch(0.7 0.19 22)",
};

/** Animated circular score gauge: the ring draws in while the number counts up. */
export function ScoreGauge({
  score,
  verdict,
  size = 132,
}: {
  score: number;
  verdict: string;
  size?: number;
}) {
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const color = RING_COLOR[verdict] ?? RING_COLOR.lean_no;

  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const controls = animate(0, score, {
      duration: 1.1,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    return () => controls.stop();
  }, [score]);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div
        className="absolute inset-2 rounded-full opacity-30 blur-2xl"
        style={{ background: color }}
        aria-hidden
      />
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          stroke="color-mix(in oklch, var(--foreground) 12%, transparent)"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          stroke={color}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference - (score / 100) * circumference }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-4xl font-semibold tabular-nums">{display}</span>
        <span className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">/ 100 fit</span>
      </div>
    </div>
  );
}
