import { DONATE_URL } from '../../../shared/links.ts';
import { TV } from '../tv/mode.ts';

export function Donate() {
  const address = DONATE_URL.replace('https://', '');
  return (
    <section className="donate">
      <h2>Support this app</h2>
      <p>IPTV Player is free. If you like it, you can leave a tip with Cash App. Tips are optional and unlock nothing.</p>
      {TV ? <p>On your phone, go to <strong>{address}</strong></p> : (
        <>
          <div><a className="button" href={DONATE_URL} target="_blank" rel="noopener noreferrer">Donate with Cash App</a></div>
          <small className="muted">Opens {address} in your browser.</small>
        </>
      )}
    </section>
  );
}
