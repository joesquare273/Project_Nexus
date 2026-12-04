// A board to look at during development, without signing in: a Commander
// game with the precons (?players=2-4, ?turns=N, ?seed=N) played on by the AI
// for every seat, then shown on the usual board. Only the development server
// serves it (npm run dev, then /preview.html); the built app doesn't include it.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FIN_PRECONS } from '@nexus/cards';
import { basicAi } from '@nexus/bots';
import { GameSession, YOU } from './game/session.ts';
import { Game } from './components/Game.tsx';
import './fonts.ts';
import './styles.css';

const params = new URLSearchParams(location.search);
const players = Math.min(4, Math.max(2, Number(params.get('players') ?? 4)));
const turns = Number(params.get('turns') ?? 6);
const seed = Number(params.get('seed') ?? 7);
const session = new GameSession({ format: 'commander', deck: 'RW', precon: FIN_PRECONS[0]!.name, opponents: players - 1, seed, bot: 'ai' });
const me = basicAi(seed);
for (let guard = 0; guard < 4000 && session.state.turnNumber <= turns && session.state.pending.kind !== 'gameOver'; guard++) {
  const s = session.state;
  if ('player' in s.pending && s.pending.player === YOU) {
    const error = session.submit([me(s, session.legal())]);
    if (error) break;
  } else session.advance();
}

// ?crowd=N: N more permanents from each library onto each battlefield (lands and nonlands), to see a full board.
const crowd = Number(params.get('crowd') ?? 0);
if (crowd > 0) {
  const s = session.state;
  for (const pid of s.turnOrder) {
    const p = s.players[pid]!;
    for (const id of p.library.splice(0, crowd)) {
      const c = s.cards[id]!;
      c.zone = 'battlefield';
      c.summoningSick = false;
      p.battlefield.push(id);
    }
  }
}

// ?tokens=N: you get N ready Soldier tokens and three Treasures (token stacks).
const tokens = Number(params.get('tokens') ?? 0);
if (tokens > 0) {
  const s = session.state;
  const make = (defId: string) => {
    const id = `t${s.nextId++}`;
    s.cards[id] = { id, defId, owner: YOU, controller: YOU, zone: 'battlefield', tapped: false, summoningSick: false, damage: 0, deathtouched: false, isToken: true };
    s.players[YOU]!.battlefield.push(id);
  };
  for (let i = 0; i < tokens; i++) make('soldier-token');
  for (let i = 0; i < 3; i++) make('treasure-token');
}

// ?control=1: you control the next opponent's turn (The Dominion Bracelet), to see that board.
if (params.get('control')) {
  for (let guard = 0; guard < 400 && session.state.activePlayer === YOU; guard++) {
    const s = session.state;
    if ('player' in s.pending && s.pending.player === YOU) session.submit([me(s, session.legal())]);
    else session.advance();
  }
  const s = session.state;
  s.turnControl = [{ player: s.activePlayer, by: YOU, turn: s.turnNumber }];
}

// ?over=win|loss|none: the game ends there, to see the reward screen (with sample rewards, or none).
const over = params.get('over');
if (over) {
  const s = session.state;
  s.winner = over === 'loss' ? s.turnOrder.find((p) => p !== YOU)! : YOU;
  s.pending = { kind: 'gameOver' } as typeof s.pending;
  if (over !== 'none') {
    session.rewards = over === 'win'
      ? { lines: [{ label: 'Game against the computer', amount: 75 }, { label: 'Win bonus', amount: 50 }, { label: 'Your first win', amount: 500 }, { label: 'Daily quest: Win a game', amount: 300 }], balance: 6025 }
      : { lines: [{ label: 'Game against the computer', amount: 75 }], balance: 5175 };
  }
}

// ?pick=<card id>[&x=N]: on your next main phase, that card is put into your hand with plenty of mana and
// cast (its first legal way, with X = N if given), stopping at its choice: to see a "choose from your
// library" interface (Sleight of Hand, Stargaze). &stopAt=<purpose> plays on to a later choice.
const pick = params.get('pick');
if (pick) {
  const mine = () => { const s = session.state; return 'player' in s.pending && s.pending.player === YOU; };
  for (let guard = 0; guard < 2000; guard++) {
    const s = session.state;
    if (s.pending.kind === 'priority' && mine() && s.activePlayer === YOU && (s.step === 'main1' || s.step === 'main2') && s.stack.length === 0) break;
    if (s.pending.kind === 'gameOver') break;
    if (mine()) session.submit([me(s, session.legal())]);
    else session.advance();
  }
  const s = session.state;
  const id = `t${s.nextId++}`;
  s.cards[id] = { id, defId: pick, owner: YOU, controller: YOU, zone: 'hand', tapped: false, summoningSick: false, damage: 0, deathtouched: false };
  s.players[YOU]!.hand.push(id);
  s.players[YOU]!.manaPool = { W: 5, U: 5, B: 5, R: 5, G: 5, C: 10 };
  // &x=N: cast it with X = N (Stargaze).
  const pickX = params.get('x') === null ? undefined : Number(params.get('x'));
  const castIt = session.legal().find((a) => a.type === 'CastSpell' && a.card === id && (pickX === undefined || a.x === pickX));
  if (castIt) {
    session.submit([castIt]);
    for (let guard = 0; guard < 50 && !(mine() && session.state.pending.kind !== 'priority'); guard++) {
      if (mine()) session.submit([{ type: 'PassPriority', player: YOU }]);
      else session.advance();
    }
  }
  // &stopAt=<purpose>: play on (your decisions made for you) until you're choosing cards for that purpose
  // (Sylvan Library's "drawnThisTurn" on your next draw step).
  const stopAt = params.get('stopAt');
  if (stopAt) {
    for (let guard = 0; guard < 3000; guard++) {
      const now = session.state;
      if (now.pending.kind === 'gameOver') break;
      if (mine() && now.pending.kind === 'chooseCards' && now.pending.purpose === stopAt) break;
      if (mine()) session.submit([me(now, session.legal())]);
      else session.advance();
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game session={session} onQuit={() => location.reload()} />
  </StrictMode>,
);
