import { useSyncExternalStore } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Game } from '../../shared/fantasy.ts';
import type { Item } from '../../shared/types.ts';
import { TV } from './tv/mode.ts';
import { api, queryClient, useAccounts, useSession } from './api.ts';

// Going from a fantasy player to the channel with the game, in the Windows app.

export const useDesktop = () => (useSession().data?.desktop ?? false) && !TV;

export interface Found { channel: Item; sure: boolean }
export const channelsQuery = (accountId: string, gameId: string) => ({
  queryKey: ['item', accountId, 'game', gameId],
  queryFn: () => api<Found[]>(`/accounts/${accountId}/games/${gameId}`),
  staleTime: 5 * 60_000,
});

// Channels the user chose for a game win over the app's own guess.
const CHOSEN = 'game-channels';
type Chosen = [key: string, channelId: string][];
const load = (): Chosen => { try { return JSON.parse(localStorage.getItem(CHOSEN) ?? '[]'); } catch { return []; } };
export const chosenFor = (accountId: string, gameId: string) => load().find(([k]) => k === `${accountId} ${gameId}`)?.[1] ?? null;
export function choose(accountId: string, gameId: string, channelId: string) {
  const key = `${accountId} ${gameId}`;
  localStorage.setItem(CHOSEN, JSON.stringify([[key, channelId], ...load().filter(([k]) => k !== key)].slice(0, 60)));
}

export interface PickRequest { accountId: string; game: Game; done: (channelId: string) => void }
let pick: PickRequest | null = null;
const listeners = new Set<() => void>();
export const setPick = (next: PickRequest | null) => { pick = next; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const usePick = () => useSyncExternalStore(subscribe, () => pick);

/** The account whose channels are in use: the open one, or else the last one. */
export function useCurrentAccount(): string | null {
  const accounts = useAccounts().data ?? [];
  const { accountId } = useParams();
  return accountId ?? accounts.find((a) => a.id === localStorage.getItem('last-account'))?.id ?? accounts[0]?.id ?? null;
}

/** Multiview takes over switching to a game it already shows. */
let onScreen: ((gameId: string) => boolean) | null = null;
export const setOnScreen = (f: typeof onScreen) => { onScreen = f; };

export const channelHref = (accountId: string, channelId: string, gameId: string) => `/a/${accountId}/live?ch=${channelId}&game=${gameId}`;

/** Opens the channel with a game, asking only when it cannot tell which one that is. */
export function useWatchGame() {
  const accountId = useCurrentAccount();
  const navigate = useNavigate();
  return async (game: Game) => {
    if (onScreen?.(game.id)) return;
    if (!accountId) return void navigate('/accounts');
    const go = (channelId: string) => void navigate(channelHref(accountId, channelId, game.id));
    const chosen = chosenFor(accountId, game.id);
    if (chosen) return go(chosen);
    const asked: PickRequest = { accountId, game, done: go };
    setPick(asked);
    const found = await queryClient.fetchQuery(channelsQuery(accountId, game.id)).catch(() => []);
    if (pick !== asked || !found[0]?.sure) return; // Closed meanwhile, or the user has to choose.
    setPick(null);
    go(found[0].channel.id);
  };
}
