// Labels for "Your games" on the Home page: your tables and draft events that
// are still running (GET /api/live), so you can go back to one in a click.

import type { RunningGame } from '@nexus/server/protocol';

/** "Commander table", "60-card table", "Final Fantasy draft". */
export function runningTitle(g: RunningGame): string {
  if (g.kind === 'event') return `${g.setName ?? 'Booster'} draft`;
  return g.format === 'constructed' ? '60-card table' : 'Commander table';
}

/** "with Ann and Chocobo Bot". */
export function runningWith(g: RunningGame): string {
  if (!g.others.length) return '';
  const names = g.others.length === 1 ? g.others[0]! : `${g.others.slice(0, -1).join(', ')} and ${g.others.at(-1)!}`;
  return `with ${names}`;
}

/** Where it stands, and whether it waits on you: "Turn 7 · your move", "Deckbuilding · finish your deck". */
export function runningStatus(g: RunningGame): string {
  if (g.phase === 'finished') return g.kind === 'event' ? 'Finished · see the results' : 'Finished';
  if (g.kind === 'table') return `Turn ${g.turn ?? 1} · ${g.yourMove ? 'your move' : 'waiting on another player'}`;
  if (g.phase === 'drafting') return g.yourMove ? 'Drafting · your pick' : 'Drafting';
  if (g.phase === 'building') return g.yourMove ? 'Deckbuilding · finish your deck' : 'Deckbuilding · waiting on the others';
  const round = g.round && g.rounds ? `Round ${g.round} of ${g.rounds}` : 'Playing';
  return g.yourMove ? `${round} · your move` : round;
}

/** "just now", "5 min ago", "2 h ago", "3 days ago". */
export function runningSince(updatedAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - updatedAt) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}
