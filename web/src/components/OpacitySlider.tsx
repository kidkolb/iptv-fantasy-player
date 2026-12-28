import { useEffect, useRef, useState } from 'react';
import { useFantasy, usePreviewFantasy, useSaveFantasy } from '../fantasy.ts';

/** Changes the scoreboard at once and saves when the slider rests. */
export function OpacitySlider({ label }: { label: string }) {
  const saved = useFantasy().data?.opacity ?? 100;
  const preview = usePreviewFantasy();
  const { mutate } = useSaveFantasy();
  const [value, setValue] = useState<number | null>(null);
  const latest = useRef(mutate);
  latest.current = mutate;
  useEffect(() => {
    if (value === null) return;
    const t = setTimeout(() => {
      latest.current({ opacity: value });
      setValue(null);
    }, 400);
    return () => clearTimeout(t);
  }, [value]);
  const shown = value ?? saved;
  return (
    <label className="opacity">
      <span>{label}</span>
      <input type="range" min={0} max={100} step={5} value={shown} aria-valuetext={`${shown}%`}
        onChange={(e) => { const n = Number(e.target.value); setValue(n); preview({ opacity: n }); }} />
      <output>{shown}%</output>
    </label>
  );
}
