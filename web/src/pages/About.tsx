import { useQuery } from '@tanstack/react-query';
import { Fragment, useState, type ReactNode } from 'react';
import { APP_NAME, APP_VERSION, NOTICES_URL, STORE } from '../../../shared/edition.ts';
import { useSession } from '../api.ts';
import privacy from '../legal/privacy.md?raw';
import terms from '../legal/terms.md?raw';

const ESPN = `

## Fantasy football

This is the one exception to the above. If you link an ESPN league, or pick players yourself, the app asks ESPN for scores and lineups. You sign in on ESPN's own page. The app never sees your password; ESPN's sign-in cookies are kept on this device and sent only to ESPN. ESPN can see your IP address, and its own privacy policy applies. Unlink the league on the Fantasy page to stop this. This feature is not made or endorsed by ESPN.`;

export function About() {
  const desktop = useSession().data?.desktop;
  const [open, setOpen] = useState(false);
  const licenses = useQuery({
    queryKey: ['licenses'],
    enabled: open,
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch('/licenses.txt');
      if (!res.ok || !res.headers.get('content-type')?.startsWith('text/plain')) throw new Error('The license list could not be loaded.');
      return res.text();
    },
  });
  return (
    <main className="page narrow about">
      <h1>About {APP_NAME}</h1>
      <p>Version {APP_VERSION}. A free player for TV subscriptions you already have. It includes no channels of its own.</p>
      <section id="privacy"><h2>Privacy policy</h2><Text source={STORE ? privacy : privacy + ESPN} /></section>
      <section id="terms"><h2>Terms of use</h2><Text source={terms} /></section>
      <section>
        <h2>Open-source licenses</h2>
        <details onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>Show licenses</summary>
          {licenses.isError ? <p role="alert">{licenses.error.message}</p> : <pre tabIndex={0}>{licenses.data ?? 'Loading…'}</pre>}
        </details>
        {desktop && <button type="button" onClick={() => window.open(NOTICES_URL)}>Browser engine licenses</button>}
      </section>
    </main>
  );
}

/** Just enough Markdown for our own legal texts: headings, bullets, paragraphs and bold. */
function Text({ source }: { source: string }) {
  return source.trim().split(/\n\n+/).map((block, i) => {
    if (block.startsWith('## ')) return <h3 key={i}>{block.slice(3)}</h3>;
    if (block.startsWith('- ')) return <ul key={i}>{block.split('\n').map((line) => <li key={line}>{bold(line.slice(2))}</li>)}</ul>;
    return <p key={i}>{bold(block)}</p>;
  });
}
const bold = (text: string): ReactNode => text.split('**').map((part, i) => <Fragment key={i}>{i % 2 ? <strong>{part}</strong> : part}</Fragment>);
