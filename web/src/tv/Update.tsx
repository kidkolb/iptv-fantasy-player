import { useEffect, useState } from 'react';
import { say } from './focus.ts';
import { onTv, type UpdateEvent } from './native.ts';
import { newer } from '../../../shared/update.ts';

const EVERY = 6 * 60 * 60_000;
const MESSAGES: Partial<Record<UpdateEvent['state'], string>> = {
  permission: 'Allow IPTV Player to install apps, then choose Update again. If the setting did not open, it is under Settings → My Fire TV → Developer options → Install unknown apps.',
  key: 'This version cannot install over the one on this TV. Uninstall IPTV Player, then get it again with Downloader at is.gd/kolbtv. You will need to add your account again.',
  failed: 'The update did not work. Check the internet connection and try again. You can also install it with Downloader at is.gd/kolbtv.',
};

/** In the menu, only while there is a newer version. */
export function Update() {
  const [version, setVersion] = useState<string | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  useEffect(() => {
    let checked = -EVERY;
    const check = async () => {
      if (performance.now() - checked < EVERY) return;
      checked = performance.now();
      // Without an answer there is simply no button. The next check may work.
      const release = await fetch('/native/update').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      setVersion(newer(release, window.Tv.version(), () => 'IPTV-Player-FireTV.apk')?.version ?? null);
    };
    void check();
    const timer = setInterval(check, 60_000);
    const stop = onTv((e) => {
      if (e.type !== 'update') return;
      setPercent(e.state === 'downloading' ? e.percent : null);
      const message = MESSAGES[e.state];
      if (message) say(message);
    });
    return () => { clearInterval(timer); stop(); };
  }, []);
  if (!version) return null;
  // Not disabled while busy: that would lose the remote's place. The Android side ignores a second press.
  return (
    <button type="button" className="update" aria-busy={percent !== null} onClick={() => window.Tv.update(version)}>
      {percent === null ? `Update to ${version}` : `Downloading ${percent}%`}
    </button>
  );
}
