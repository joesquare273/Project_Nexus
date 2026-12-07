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
// library" interface (Sleight of Hand, Stargaze). &stopAt=<purpose> plays on to a later choice;
// &activate=N puts it onto your battlefield and activates its ability N instead; &stock=1 adds cards
// to graveyards, battlefields and your hand first; &bait=1 casts a few spells first (something to counter);
// &hold=1 leaves the card in your hand; &field=<ids> and &yours=<ids> put cards onto the battlefield.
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
  let s = session.state;
  // &stock=1: every player gets a few cards in the graveyard and on the battlefield, and you some in hand,
  // so choices among them can be seen (graveyard and battlefield choices).
  if (params.get('stock')) {
    const add = (owner: string, defId: string, zone: 'graveyard' | 'battlefield' | 'hand' | 'library') => {
      if (!s.cardDefs[defId]) return;
      const cid = `t${s.nextId++}`;
      s.cards[cid] = { id: cid, defId, owner, controller: owner, zone, tapped: false, summoningSick: false, damage: 0, deathtouched: false };
      if (zone === 'library') s.players[owner]!.library.unshift(cid);
      else s.players[owner]![zone].push(cid);
    };
    for (const pid of s.turnOrder) {
      for (const d of ['rank-rat', 'sneering-shadewriter', 'giant-growth', 'burst-lightning', 'pyretic-ritual', 'shamanic-revelation', 'forest', 'tablet-of-discovery']) add(pid, d, 'graveyard');
      for (const d of ['rank-rat', 'sneering-shadewriter', 'slumbering-trudge', 'tablet-of-discovery', 'feral-appetite']) add(pid, d, 'battlefield');
    }
    for (const d of ['giant-growth', 'rank-rat', 'mountain']) add(YOU, d, 'hand');
  }
  // &field=<ids>: those cards go onto each opponent's battlefield; &yours=<ids>: onto yours (something to target).
  for (const [param, owners] of [['field', s.turnOrder.filter((pid) => pid !== YOU)], ['yours', [YOU]]] as const) {
    for (const d of params.get(param)?.split(',') ?? []) {
      for (const owner of owners) {
        if (!s.cardDefs[d]) continue;
        const cid = `t${s.nextId++}`;
        s.cards[cid] = { id: cid, defId: d, owner, controller: owner, zone: 'battlefield', tapped: false, summoningSick: false, damage: 0, deathtouched: false };
        s.players[owner]!.battlefield.push(cid);
      }
    }
  }
  const id = `t${s.nextId++}`;
  // &activate=N: the card goes onto your battlefield instead, and its activated ability N is activated.
  const activate = params.get('activate') === null ? undefined : Number(params.get('activate'));
  const zone = activate === undefined ? 'hand' : 'battlefield';
  s.cards[id] = { id, defId: pick, owner: YOU, controller: YOU, zone, tapped: false, summoningSick: false, damage: 0, deathtouched: false, ...(activate !== undefined && s.cardDefs[pick]?.types.includes('planeswalker') ? { namedCounters: { loyalty: 10 } } : {}) };
  if (zone === 'hand') s.players[YOU]!.hand.push(id);
  else s.players[YOU]!.battlefield.push(id);
  s.players[YOU]!.manaPool = { W: 5, U: 5, B: 5, R: 5, G: 5, C: 10 };
  // &bait=1 (or a list of card ids): you cast those spells first (the picked card already in hand, so you keep priority), so a counterspell
  // or "target spell" card has spells of several kinds on the stack to choose from.
  const bait = params.get('bait');
  if (bait) {
    // Your own spells aren't worth stopping for, so without this the session would pass and let them resolve.
    session.stopEverywhere = true;
    s.players[YOU]!.manaPool = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 20 };
    for (const d of bait === '1' ? ['sneering-shadewriter', 'giant-growth', 'burst-lightning'] : bait.split(',')) {
      s = session.state;
      if (!s.cardDefs[d]) continue;
      const bid = `t${s.nextId++}`;
      s.cards[bid] = { id: bid, defId: d, owner: YOU, controller: YOU, zone: 'hand', tapped: false, summoningSick: false, damage: 0, deathtouched: false };
      s.players[YOU]!.hand.push(bid);
      const cast = session.legal().find((a) => a.type === 'CastSpell' && a.card === bid);
      if (cast) session.submit([cast]);
      // Targets and other choices for the bait are made for you.
      for (let guard = 0; guard < 20 && mine() && session.state.pending.kind !== 'priority'; guard++) session.submit([me(session.state, session.legal())]);
    }
    s = session.state;
    s.players[YOU]!.manaPool = { W: 5, U: 5, B: 5, R: 5, G: 5, C: 10 };
  }
  // &x=N: cast it with X = N (Stargaze).
  const pickX = params.get('x') === null ? undefined : Number(params.get('x'));
  (window as unknown as { previewPick: string }).previewPick = id;
  const castIt = activate !== undefined
    ? session.legal().find((a) => a.type === 'ActivateAbility' && a.card === id && a.ability === activate)
    : session.legal().find((a) => a.type === 'CastSpell' && a.card === id && (pickX === undefined || a.x === pickX));
  // &hold=1: the card stays in your hand, to be cast by clicking it (its targeting as a player sees it).
  if (castIt && !params.get('hold')) {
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
