import '@fontsource-variable/archivo';
import './styles.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { queryClient } from './api.ts';
import { Galaxy } from './components/Galaxy.tsx';
import { Update } from './components/Update.tsx';
import { App, MenuExtra } from './App.tsx';
import { expectVisitors } from './visitors.ts';

expectVisitors();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Galaxy />
      <MenuExtra value={<Update />}>
        <App />
      </MenuExtra>
    </QueryClientProvider>
  </StrictMode>,
);
