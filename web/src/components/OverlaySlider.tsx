import { useEffect, useRef, useState } from 'react';
import { useFantasy, usePreviewFantasy, useSaveFantasy } from '../fantasy.ts';

const RANGE = { opacity: [0, 100], size: [50, 150] } as const;

/** Changes the scoreboard and lineups at once and saves when the slider rests. */
export function OverlaySlider({ of, label }: { of: keyof typeof RANGE; label: string }) {
  const saved = useFantasy().data?.[of] ?? 100;
  const [min, max] = RANGE[of];
  const preview = usePreviewFantasy();
  const { mutate } = useSaveFantasy();
  const [value, setValue] = useState<number | null>(null);
  const latest = useRef(mutate);
  latest.current = mutate;
  useEffect(() => {
    if (value === null) return;
    const t = setTimeout(() => {
      latest.current({ [of]: value });
      setValue(null);
    }, 400);
    return () => clearTimeout(t);
  }, [value, of]);
  const shown = value ?? saved;
  return (
    <label className="opacity">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={5} value={shown} aria-valuetext={`${shown}%`}
        onChange={(e) => { const n = Number(e.target.value); setValue(n); preview({ [of]: n }); }} />
      <output>{shown}%</output>
    </label>
  );
}
