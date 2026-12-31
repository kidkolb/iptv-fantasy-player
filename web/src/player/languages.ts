// The languages a movie or channel can be heard in. HLS has its own list; for files the desktop app's browser gives one.
import { useEffect, useState, type RefObject } from 'react';

export interface Language { name: string; code: string; on: boolean }
interface Source { list(): Language[]; choose(i: number): void }
const KEY = 'audio-language';
const sources = new WeakMap<HTMLVideoElement, Source>();
const names = new Intl.DisplayNames(undefined, { type: 'language', fallback: 'none' });

/** "English", or whatever the provider calls it. */
export function nameOf(code: string, label: string, i: number): string {
  if (/handler$/i.test(label)) label = ''; // Left there by the program that made the file.
  let known: string | undefined;
  try { known = code && code !== 'und' ? names.of(code) : undefined; } catch { /* Not a language code. */ }
  return known && label && !label.toLowerCase().includes(known.toLowerCase()) ? `${known} (${label})` : label || known || `Track ${i + 1}`;
}

interface FileTrack { enabled: boolean; label: string; language: string }
interface FileTracks extends EventTarget { length: number; [i: number]: FileTrack }
const ofFile = (video: HTMLVideoElement): Source | null => {
  const tracks = (video as { audioTracks?: FileTracks }).audioTracks;
  if (!tracks) return null;
  const all = () => Array.from({ length: tracks.length }, (_, i) => tracks[i]!);
  return {
    list: () => all().map((t, i) => ({ name: nameOf(t.language, t.label, i), code: t.language, on: t.enabled })),
    choose: (n) => all().forEach((t, i) => { t.enabled = i === n; }),
  };
};

/** Used by attach() for a source that keeps its own list. Without one, back to the browser's. */
export function setLanguages(video: HTMLVideoElement, source: Source | null) {
  if (source) sources.set(video, source); else sources.delete(video);
  tell(video);
}
export const tell = (video: HTMLVideoElement) => video.dispatchEvent(new Event('languages'));

export function useLanguages(ref: RefObject<HTMLVideoElement | null>) {
  const [list, setList] = useState<Language[]>([]);
  useEffect(() => {
    const video = ref.current!;
    const source = () => sources.get(video) ?? ofFile(video);
    const update = () => setList(source()?.list() ?? []);
    // The one chosen last time, where there is one.
    const loaded = () => {
      const wanted = localStorage.getItem(KEY), all = source()?.list() ?? [], i = all.findIndex((l) => l.code === wanted);
      if (wanted && i >= 0 && !all[i]!.on) source()!.choose(i);
      update();
    };
    const on: [string, () => void][] = [['languages', update], ['emptied', update], ['loadedmetadata', loaded]];
    for (const [type, f] of on) video.addEventListener(type, f);
    return () => { for (const [type, f] of on) video.removeEventListener(type, f); };
  }, [ref]);
  const choose = (i: number) => {
    const video = ref.current!;
    if (list[i]?.code) localStorage.setItem(KEY, list[i].code);
    (sources.get(video) ?? ofFile(video))?.choose(i);
    tell(video);
  };
  return { list, choose };
}
