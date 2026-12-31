import { useState } from 'react';

/** A team's picture. Without one, the space stays for the sake of the column, unless the styles say otherwise. */
export function Logo({ src }: { src: string | null | undefined }) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = src && src !== failed ? src : null;
  return <span className={`team-logo ${shown ? '' : 'none'}`}>{shown && <img key={shown} src={shown} alt="" onError={() => setFailed(shown)} />}</span>;
}
