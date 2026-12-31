import './polyfills.ts';
import '@fontsource-variable/archivo';
import '../styles.css';
import './tv.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { FANTASY_URL } from '../../../shared/links.ts';
import { App } from '../App.tsx';
import { Updates } from '../updates.ts';
import { queryClient, useLocal } from '../api.ts';
import { Galaxy } from '../components/Galaxy.tsx';
import { expectVisitors } from '../visitors.ts';
import { startRemote } from './focus.ts';
import { startBackend } from './backend.ts';
import { Multiview } from './Multiview.tsx';
import { Update, UpdateCheck } from './Update.tsx';

useLocal(startBackend());
startRemote();
expectVisitors();

// There is no other browser window on a TV: ESPN opens over the app, and nothing else may leave it.
window.open = (url) => { if (String(url) === FANTASY_URL) window.Tv.espn(); return null; };
document.addEventListener('click', (e) => {
  const link = (e.target as Element).closest('a[target=_blank]');
  if (!link) return;
  e.preventDefault();
  window.open(link.getAttribute('href')!);
}, true);

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Galaxy />
    <Updates value={{ menu: <Update />, settings: <UpdateCheck /> }}>
      <App />
      <Multiview />
    </Updates>
  </QueryClientProvider>,
);
