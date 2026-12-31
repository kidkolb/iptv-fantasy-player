import { useContext, useEffect } from 'react';
import { createBrowserRouter, Navigate, NavLink, Outlet, RouterProvider, ScrollRestoration, useLocation, useNavigate, useParams } from 'react-router';
import { useAccounts, useSession } from './api.ts';
import { FantasyPopups } from './components/FantasyPopups.tsx';
import { GamePicker } from './components/GamePicker.tsx';
import { RedZone } from './components/RedZone.tsx';
import { ErrorNotice, Loading } from './components/ui.tsx';
import { About } from './pages/About.tsx';
import { Settings } from './pages/Settings.tsx';
import { TV } from './tv/mode.ts';
import { Updates } from './updates.ts';
import { useDownloads } from './downloads.ts';
import { Downloads } from './pages/Downloads.tsx';
import { Fantasy } from './pages/Fantasy.tsx';
import { Library } from './pages/Library.tsx';
import { useCurrentAccount, useDesktop } from './games.ts';
import { Live } from './pages/Live.tsx';
import { SignIn } from './pages/SignIn.tsx';
import { Manage } from './pages/Manage.tsx';
import { Movie, Series } from './pages/Title.tsx';

const LAST = 'last-account'; // An opaque account id, not a credential.

function Shell() {
  const session = useSession();
  const desktop = useDesktop();
  if (session.isPending) return <Loading label="Loading…" />;
  if (session.isError) return <ErrorNotice error={session.error} retry={() => void session.refetch()} />;
  if (!session.data.user) return <SignIn registrationOpen={session.data.registrationOpen} />;
  return (
    <>
      <Header />
      <Outlet />
      <FantasyPopups />
      {desktop && <><RedZone /><GamePicker /></>}
      <ScrollRestoration />
    </>
  );
}

function Header() {
  const accounts = useAccounts().data ?? [];
  const { accountId } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = useCurrentAccount();
  const desktop = useDesktop();
  const downloads = useDownloads()?.length;
  const section = pathname.split('/')[3] ?? 'live';

  useEffect(() => {
    if (accountId) localStorage.setItem(LAST, accountId);
  }, [accountId]);

  // Over the sky the menu and the search box have no background of their own, until something moves beneath them.
  useEffect(() => {
    const mark = (e: Event) => {
      const box = e.target === document ? document.documentElement : e.target as HTMLElement;
      if (box === document.documentElement || box.matches('.channels')) box.toggleAttribute('data-scrolled', box.scrollTop > 4);
    };
    document.addEventListener('scroll', mark, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', mark, { capture: true });
  }, []);

  return (
    <header className="top">
      {current && (
        <nav className="main-nav" aria-label="Main">
          <NavLink to={`/a/${current}/live`}>Live TV</NavLink>
          <NavLink to={`/a/${current}/movies`}>Movies</NavLink>
          <NavLink to={`/a/${current}/series`}>Series</NavLink>
          {desktop && <NavLink to={`/a/${current}/multiview`}>Multiview</NavLink>}
        </nav>
      )}
      <div className="who">
        {useContext(Updates).menu}
        {accounts.length > 1 && current && (
          <select aria-label="Account" value={current} onChange={(e) => navigate(`/a/${e.target.value}/${section}`)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
        {!!downloads && <NavLink to="/downloads">Downloads</NavLink>}
        {(desktop || TV) && <NavLink to="/chess">Chess</NavLink>}
        <NavLink to="/fantasy">Fantasy</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </div>
    </header>
  );
}

/** Opens the last used account, or the add-account form when there is none. */
function Home() {
  const accounts = useAccounts();
  if (accounts.isPending) return <Loading label="Loading…" />;
  if (accounts.isError) return <ErrorNotice error={accounts.error} retry={() => void accounts.refetch()} />;
  const last = accounts.data.find((a) => a.id === localStorage.getItem(LAST)) ?? accounts.data[0];
  return <Navigate replace to={last ? `/a/${last.id}/live` : '/settings'} />;
}

/** Remounts pages when the account changes, so no state carries over between accounts. */
function AccountScope() {
  const { accountId } = useParams();
  return <Outlet key={accountId} />;
}

const router = createBrowserRouter([{
  element: <Shell />,
  errorElement: <ErrorNotice error={new Error('Something went wrong in the app.')} retry={() => location.assign('/')} />,
  children: [
    { path: '/', element: <Home /> },
    { path: '/settings', element: <Settings /> },
    { path: '/downloads', element: <Downloads /> },
    { path: '/about', element: <About /> },
    { path: '/chess', lazy: async () => ({ Component: (await import('./pages/Chess.tsx')).Chess }) },
    { path: '/fantasy', element: <Fantasy /> },
    {
      path: '/a/:accountId', element: <AccountScope />, children: [
        { index: true, element: <Navigate replace to="live" /> },
        { path: 'live', element: <Live /> },
        { path: 'multiview', lazy: async () => ({ Component: (await import('./pages/Multiview.tsx')).Multiview }) },
        { path: 'live/manage', element: <Manage key="live" kind="live" /> },
        { path: 'movies/manage', element: <Manage key="movies" kind="movies" /> },
        { path: 'series/manage', element: <Manage key="series" kind="series" /> },
        { path: 'movies', element: <Library key="movies" kind="movies" /> },
        { path: 'movies/:itemId', element: <Movie /> },
        { path: 'series', element: <Library key="series" kind="series" /> },
        { path: 'series/:itemId', element: <Series /> },
      ],
    },
    { path: '*', element: <Navigate replace to="/" /> },
  ],
}]);

export const App = () => <RouterProvider router={router} />;
