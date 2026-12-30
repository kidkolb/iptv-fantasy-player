import { createContext, type ReactNode } from 'react';

/** The installed apps update themselves, each in its own way: a button for the menu, and what the Settings page shows. */
export const Updates = createContext<{ menu: ReactNode; settings: ReactNode }>({ menu: null, settings: null });
