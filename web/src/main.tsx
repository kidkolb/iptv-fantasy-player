import '@fontsource-variable/archivo';
import './styles.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { queryClient } from './api.ts';
import { Galaxy } from './components/Galaxy.tsx';
import { Update, UpdateCheck } from './components/Update.tsx';
import { App } from './App.tsx';
import { Updates } from './updates.ts';
import { expectVisitors } from './visitors.ts';

expectVisitors();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Galaxy />
      <Updates value={{ menu: <Update />, settings: <UpdateCheck /> }}>
        <App />
      </Updates>
    </QueryClientProvider>
  </StrictMode>,
);
