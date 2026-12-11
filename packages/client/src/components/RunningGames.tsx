// "Your games" on the Home page: your Commander and 60-card tables and your
// draft events that are still running (GET /api/live), even after a long
// break or a server restart, each with a button that takes you back to your
// seat. The server lists only what every seat at the table can see.

import { useEffect, useState } from 'react';
import type { RunningGame } from '@nexus/server/protocol';
import { accessToken, useSession } from '../account/AccountBar.tsx';
import { eventLink } from '../draft/eventLink.ts';
import { runningSince, runningStatus, runningTitle, runningWith } from '../game/running.ts';

/** How often the list is checked again while it's on screen. */
const REFRESH_MS = 30_000;

export function RunningGames({ onRejoin }: { onRejoin: (game: RunningGame) => void }) {
  const [games, setGames] = useState<RunningGame[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const userId = useSession().session?.user.id;
  useEffect(() => {
    let live = true;
    setGames([]);
    if (!userId) return;
    const load = () =>
      void accessToken()
        .then(async (token) => {
          if (!token) return;
          const res = await fetch('/api/live', { headers: { Authorization: `Bearer ${token}` } });
          if (!res.ok || !live) return;
          const body = (await res.json()) as { games: RunningGame[] };
          if (live) {
            setGames(body.games);
            setNow(Date.now());
          }
        })
        .catch(() => {});
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    const onFocus = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [userId]);
  return <RunningGamesList games={games} now={now} onRejoin={onRejoin} />;
}

/** The list itself (nothing when you have no running games). */
export function RunningGamesList({ games, now, onRejoin }: { games: RunningGame[]; now: number; onRejoin: (game: RunningGame) => void }) {
  if (!games.length) return null;
  return (
    <section className="running-games" aria-label="Your games">
      <h2>Your games</h2>
      <ul>
        {games.map((g) => {
          const open = g.kind === 'event' && eventLink.view?.code === g.code;
          return (
            <li key={g.code} className={`running-game ${g.yourMove ? 'your-move' : ''} ${g.phase === 'finished' ? 'finished' : ''}`}>
              <span className="running-game-icon" aria-hidden="true">
                {g.kind === 'event' ? '❖' : '⚔'}
              </span>
              <div className="running-game-text">
                <div className="running-game-title">
                  {runningTitle(g)} <span className="running-game-code">{g.code}</span>
                </div>
                <div className="running-game-with">{runningWith(g)}</div>
                <div className="running-game-status">
                  <span className="running-game-state">{runningStatus(g)}</span> · last change {runningSince(g.updatedAt, now)}
                </div>
              </div>
              <button className={g.yourMove ? 'primary' : ''} onClick={() => onRejoin(g)}>
                {open ? 'Back to it' : g.phase === 'finished' ? 'View' : 'Rejoin'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
