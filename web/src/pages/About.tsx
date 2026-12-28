import { useQuery } from '@tanstack/react-query';
import { Fragment, useState, type ReactNode } from 'react';
import { APP_VERSION, NOTICES_URL } from '../../../shared/edition.ts';
import { Donate } from '../components/Donate.tsx';
import { useSession } from '../api.ts';
import { TV } from '../tv/mode.ts';
import privacy from '../legal/privacy.md?raw';
import terms from '../legal/terms.md?raw';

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
      <h1>About IPTV Player</h1>
      <p>Version {APP_VERSION}. A free player for TV subscriptions you already have. It includes no channels of its own.</p>
      <Donate />
      <section id="privacy"><h2>Privacy policy</h2><Text source={privacy} /></section>
      <section id="terms"><h2>Terms of use</h2><Text source={terms} /></section>
      <section>
        <h2>Open-source licenses</h2>
        <details onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>Show licenses</summary>
          {licenses.isError ? <p role="alert">{licenses.error.message}</p> : <pre tabIndex={0}>{licenses.data ?? 'Loading…'}</pre>}
        </details>
        {desktop && !TV && <button type="button" onClick={() => window.open(NOTICES_URL)}>Browser engine licenses</button>}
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
