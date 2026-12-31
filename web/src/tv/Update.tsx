import { useEffect, useState, useSyncExternalStore } from 'react';
import { CheckButton } from '../components/Update.tsx';
import { say } from './focus.ts';
import { onTv, type UpdateEvent } from './native.ts';
import { newer } from '../../../shared/update.ts';

const EVERY = 60 * 60_000;
const MESSAGES: Partial<Record<UpdateEvent['state'], string>> = {
  permission: 'Allow IPTV Player to install apps, then choose Update again. If the setting did not open, it is under Settings → My Fire TV → Developer options → Install unknown apps.',
  key: 'This version cannot install over the one on this TV. Uninstall IPTV Player, then get it again with Downloader at is.gd/kolbtv. You will need to add your account again.',
  failed: 'The update did not work. Check the internet connection and try again. You can also install it with Downloader at is.gd/kolbtv.',
};

interface Found { version: string | null; percent: number | null }
let found: Found = { version: null, percent: null };
const watchers = new Set<() => void>();
const set = (part: Partial<Found>) => { found = { ...found, ...part }; watchers.forEach((w) => w()); };
const useFound = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => found);

let checked = -EVERY;
/** Whether there was an answer. */
async function check(): Promise<boolean> {
  checked = performance.now();
  const release = await fetch('/native/update').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!release) { checked -= EVERY - 5 * 60_000; return false; } // Again in five minutes.
  set({ version: newer(release, window.Tv.version(), () => 'IPTV-Player-FireTV.apk')?.version ?? null });
  return true;
}

/** Several versions can come out while the app stays open, so the newest is looked up again before anything is fetched. */
async function install() {
  const { version, percent } = found;
  if (!version || percent !== null) return;
  set({ percent: 0 });
  await check();
  if (!found.version) set({ version }); // As before, should the answer make no sense.
  set({ percent: null });
  window.Tv.update(found.version!);
}

/** In the menu, only while there is a newer version. */
export function Update() {
  useEffect(() => {
    const look = () => { if (performance.now() - checked >= EVERY) void check(); };
    look();
    const timer = setInterval(look, 60_000);
    const stop = onTv((e) => {
      if (e.type === 'wake') look(); // The TV may have slept for days.
      if (e.type !== 'update') return;
      set({ percent: e.state === 'downloading' ? e.percent : null });
      const message = MESSAGES[e.state];
      if (message) say(message);
    });
    return () => { clearInterval(timer); stop(); };
  }, []);
  return <UpdateButton />;
}

function UpdateButton() {
  const { version, percent } = useFound();
  if (!version) return null;
  // Not disabled while busy: that would lose the remote's place. The Android side ignores a second press.
  return (
    <button type="button" className="update" aria-busy={percent !== null} onClick={() => void install()}>
      {percent === null ? `Update to ${version}` : `Downloading ${percent}%`}
    </button>
  );
}

/** For the Settings page: looks for a newer version when asked, and says what came of it. */
export function UpdateCheck() {
  const { version } = useFound();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'none' | 'failed' | null>(null);
  if (version) return <div><UpdateButton /></div>;
  return (
    <CheckButton busy={busy} result={result} onCheck={() => {
      setBusy(true);
      void check().then((ok) => { setResult(ok ? 'none' : 'failed'); setBusy(false); });
    }} />
  );
}
