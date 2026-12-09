import { describe, expect, it } from 'vitest';
import {
  FREE_FOR_ALL,
  createGame,
  filterEventsFor,
  getLegalActions,
  type GameEvent,
  type GameState,
} from '../src/index.ts';
import { DEFS, act, eventsOf, playerIds, rejected } from './helpers.ts';

/** A game with mulligans on. Libraries mix two lands so a new hand really is new. */
function mulliganGame(n: number, seed = 3): { state: GameState; events: GameEvent[] } {
  return createGame({
    format: FREE_FOR_ALL,
    cardDefs: DEFS,
    seed,
    players: playerIds(n).map((id) => ({ id, deck: [...Array(20).fill('island'), ...Array(20).fill('mountain')] })),
    skipDeckValidation: true,
    mulligans: true,
  });
}

const totalCards = (s: GameState, pid: string) => s.players[pid]!.hand.length + s.players[pid]!.library.length;

/** Players in the order they decide: the starting player first, then around the table. */
function decisionOrder(s: GameState): string[] {
  const i = s.turnOrder.indexOf(s.activePlayer);
  return [...s.turnOrder.slice(i), ...s.turnOrder.slice(0, i)];
}

/** Everyone after the deciding player keeps, finishing the round. */
function othersKeep(s: GameState, me: string): GameState {
  while (s.pending.kind === 'mulligan' && s.pending.player !== me) s = act(s, { type: 'Mulligan', player: s.pending.player, keep: true }).state;
  return s;
}

describe.each([2, 3, 4])('mulligans with %i players', (n) => {
  it('waits for opening hands before turn 1', () => {
    const { state, events } = mulliganGame(n);
    expect(state.pending).toEqual({ kind: 'mulligan', player: state.activePlayer, taken: 0, queue: decisionOrder(state).slice(1), takenBy: {}, mulliganing: [] });
    expect(state.step).toBe('untap');
    expect(eventsOf(events, 'TurnChanged')).toHaveLength(0);
    for (const pid of state.turnOrder) expect(state.players[pid]!.hand).toHaveLength(7);
  });

  it('asks each player in turn order, then starts the first turn', () => {
    let s = mulliganGame(n).state;
    const asked: string[] = [];
    let started: GameEvent[] = [];
    while (s.pending.kind === 'mulligan') {
      asked.push(s.pending.player);
      const r = act(s, { type: 'Mulligan', player: s.pending.player, keep: true });
      s = r.state;
      started = r.events;
    }
    expect(asked).toEqual(decisionOrder(s));
    expect(eventsOf(started, 'TurnChanged')).toEqual([{ type: 'TurnChanged', activePlayer: asked[0], turnNumber: 1 }]);
    expect(s.pending).toMatchObject({ kind: 'priority', player: asked[0] });
    expect(s.step).toBe('upkeep');
  });

  it('a mulligan waits until everyone has declared, then shuffles the hand away and draws a new seven (rule 103.5)', () => {
    const s = mulliganGame(n).state;
    const me = s.activePlayer;
    const before = totalCards(s, me);
    const hand = [...s.players[me]!.hand];
    const r = act(s, { type: 'Mulligan', player: me, keep: false });
    // Declared, not taken yet: the next player decides, and my hand is still the same.
    expect(r.state.players[me]!.hand).toEqual(hand);
    expect(r.state.pending).toMatchObject({ kind: 'mulligan', player: decisionOrder(s)[1], mulliganing: [me] });
    expect(eventsOf(r.events, 'MulliganDeclared')).toEqual([{ type: 'MulliganDeclared', player: me }]);
    expect(eventsOf(r.events, 'Mulliganed')).toEqual([]);
    let after = r.state;
    const events: GameEvent[] = [];
    while (after.pending.kind === 'mulligan' && after.pending.player !== me) {
      const step = act(after, { type: 'Mulligan', player: after.pending.player, keep: true });
      events.push(...step.events);
      after = step.state;
    }
    expect(eventsOf(events, 'Mulliganed')).toEqual([{ type: 'Mulliganed', player: me, taken: 1 }]);
    expect(after.players[me]!.hand).toHaveLength(7);
    expect(totalCards(after, me)).toBe(before);
  });

  it(n === 2 ? 'every mulligan costs a card in a duel: right after the new draw' : 'the first mulligan is free in multiplayer', () => {
    let s = mulliganGame(n).state;
    const me = s.activePlayer;
    s = othersKeep(act(s, { type: 'Mulligan', player: me, keep: false }).state, me);
    if (n === 2) {
      expect(s.pending).toMatchObject({ kind: 'bottomCards', player: me, count: 1 });
      s = act(s, { type: 'BottomCards', player: me, cards: [s.players[me]!.hand[0]!] }).state;
    }
    // Then I decide again, alone: the others have kept.
    expect(s.pending).toMatchObject({ kind: 'mulligan', player: me, taken: 1, queue: [] });
    expect(s.players[me]!.hand).toHaveLength(n === 2 ? 6 : 7);
    const r = act(s, { type: 'Mulligan', player: me, keep: true });
    expect(eventsOf(r.events, 'HandKept')).toEqual([{ type: 'HandKept', player: me, taken: 1 }]);
    expect(r.state.pending).toMatchObject({ kind: 'priority' });
  });
});

describe('everyone declares, then all mulligans happen at once (rule 103.5)', () => {
  it('two players who declare a mulligan take it together, then declare again in turn order', () => {
    let s = mulliganGame(3).state;
    const [first, second, third] = decisionOrder(s);
    s = act(s, { type: 'Mulligan', player: first!, keep: false }).state;
    s = act(s, { type: 'Mulligan', player: second!, keep: false }).state;
    expect(s.pending).toMatchObject({ kind: 'mulligan', player: third, mulliganing: [first, second] });
    const r = act(s, { type: 'Mulligan', player: third!, keep: true });
    expect(eventsOf(r.events, 'Mulliganed')).toEqual([
      { type: 'Mulliganed', player: first, taken: 1 },
      { type: 'Mulliganed', player: second, taken: 1 },
    ]);
    // Both new hands are drawn after both old ones are shuffled away.
    const moves = r.events.filter((e) => e.type === 'LibraryShuffled' || e.type === 'Mulliganed').map((e) => e.type);
    expect(moves).toEqual(['LibraryShuffled', 'LibraryShuffled', 'Mulliganed', 'Mulliganed']);
    // The first is free with three players, so no bottoming: the next round asks the first, then the second.
    s = r.state;
    expect(s.pending).toMatchObject({ kind: 'mulligan', player: first, taken: 1, queue: [second], mulliganing: [] });
    s = act(s, { type: 'Mulligan', player: first!, keep: true }).state;
    s = act(s, { type: 'Mulligan', player: second!, keep: false }).state;
    // The second mulligan costs a card: put on the bottom at once, then decide again.
    expect(s.pending).toMatchObject({ kind: 'bottomCards', player: second, count: 1 });
    s = act(s, { type: 'BottomCards', player: second!, cards: [s.players[second!]!.hand[0]!] }).state;
    expect(s.pending).toMatchObject({ kind: 'mulligan', player: second, taken: 2 });
    s = act(s, { type: 'Mulligan', player: second!, keep: true }).state;
    expect(s.players[second!]!.hand).toHaveLength(6);
    expect(s.pending.kind).toBe('priority');
  });

  it('a player who concedes while putting cards on the bottom is skipped', () => {
    let s = mulliganGame(3).state;
    const [first, second, third] = decisionOrder(s);
    for (const p of [first, second]) s = act(s, { type: 'Mulligan', player: p!, keep: false }).state;
    s = act(s, { type: 'Mulligan', player: third!, keep: true }).state;
    for (const p of [first, second]) s = act(s, { type: 'Mulligan', player: p!, keep: false }).state;
    expect(s.pending).toMatchObject({ kind: 'bottomCards', player: first, queue: [second] });
    s = act(s, { type: 'Concede', player: first! }).state;
    expect(s.pending).toMatchObject({ kind: 'bottomCards', player: second, count: 1 });
  });
});

describe('putting cards on the bottom', () => {
  /** P-active took two mulligans in a duel: one card on the bottom after the first, then two after the second. */
  function bottoming() {
    let s = mulliganGame(2).state;
    const me = s.activePlayer;
    s = othersKeep(act(s, { type: 'Mulligan', player: me, keep: false }).state, me);
    s = act(s, { type: 'BottomCards', player: me, cards: [s.players[me]!.hand[0]!] }).state;
    s = act(s, { type: 'Mulligan', player: me, keep: false }).state;
    expect(s.pending).toMatchObject({ kind: 'bottomCards', player: me, count: 2 });
    return { s, me };
  }

  it('puts the chosen cards on the bottom, in order, then the player decides again', () => {
    const { s, me } = bottoming();
    const [a, b] = s.players[me]!.hand;
    const r = act(s, { type: 'BottomCards', player: me, cards: [a!, b!] });
    const p = r.state.players[me]!;
    expect(p.hand).toHaveLength(5);
    expect(p.library.slice(-2)).toEqual([a, b]);
    expect(r.state.pending).toMatchObject({ kind: 'mulligan', player: me, taken: 2 });
  });

  it('rejects the wrong number of cards, repeats, and cards not in hand', () => {
    const { s, me } = bottoming();
    const [a, b] = s.players[me]!.hand;
    expect(rejected(s, { type: 'BottomCards', player: me, cards: [a!] })).toMatch(/exactly 2/);
    expect(rejected(s, { type: 'BottomCards', player: me, cards: [a!, a!] })).toMatch(/different cards/);
    const notMine = s.players[me]!.library[0]!;
    expect(rejected(s, { type: 'BottomCards', player: me, cards: [a!, notMine] })).toMatch(/different cards/);
    expect(rejected(s, { type: 'BottomCards', player: me, cards: [a!, b!, s.players[me]!.hand[2]!] })).toMatch(/exactly 2/);
  });

  it('offers legal bottom choices that the engine accepts', () => {
    const { s } = bottoming();
    const legal = getLegalActions(s);
    expect(legal.length).toBeGreaterThan(0);
    for (const a of legal) expect(act(s, a).state).toBeTruthy();
  });
});

describe('mulligan limits and edge cases', () => {
  it('stops offering mulligans once the whole hand would go to the bottom', () => {
    let s = mulliganGame(2).state;
    const me = s.activePlayer;
    for (let i = 0; i < 7; i++) {
      s = othersKeep(act(s, { type: 'Mulligan', player: me, keep: false }).state, me);
      expect(s.pending).toMatchObject({ kind: 'bottomCards', count: i + 1 });
      s = act(s, { type: 'BottomCards', player: me, cards: s.players[me]!.hand.slice(0, i + 1) }).state;
    }
    expect(s.players[me]!.hand).toHaveLength(0);
    expect(getLegalActions(s)).toEqual([{ type: 'Mulligan', player: me, keep: true }]);
    expect(rejected(s, { type: 'Mulligan', player: me, keep: false })).toMatch(/keep this hand/);
    s = act(s, { type: 'Mulligan', player: me, keep: true }).state;
    expect(s.pending.kind).toBe('priority');
  });

  it('only the deciding player can answer', () => {
    const s = mulliganGame(3).state;
    const other = decisionOrder(s)[1]!;
    expect(rejected(s, { type: 'Mulligan', player: other, keep: true })).toMatch(/not deciding/);
    expect(rejected(s, { type: 'PassPriority', player: s.activePlayer })).toMatch(/priority/);
  });

  it('skips a player who concedes while deciding', () => {
    const s = mulliganGame(3).state;
    const [first, second, third] = decisionOrder(s);
    const r = act(s, { type: 'Concede', player: first! });
    // The starting player left before turn 1, so the next seat goes first.
    expect(r.state.activePlayer).toBe(second);
    expect(r.state.pending).toMatchObject({ kind: 'mulligan', player: second, queue: [third] });
  });

  it('ends the game if a duel opponent concedes during mulligans', () => {
    const s = mulliganGame(2).state;
    const r = act(s, { type: 'Concede', player: decisionOrder(s)[1]! });
    expect(r.state.pending).toEqual({ kind: 'gameOver' });
    expect(r.state.winner).toBe(decisionOrder(s)[0]);
  });

  it('keeps the new hand and the bottomed cards hidden from other players', () => {
    let s = mulliganGame(2).state;
    const me = s.activePlayer;
    const other = decisionOrder(s)[1]!;
    const events: GameEvent[] = [];
    let r = act(s, { type: 'Mulligan', player: me, keep: false });
    events.push(...r.events);
    r = act(r.state, { type: 'Mulligan', player: other, keep: true });
    events.push(...r.events);
    const bottomed = r.state.players[me]!.hand[0]!;
    r = act(r.state, { type: 'BottomCards', player: me, cards: [bottomed] });
    events.push(...r.events);
    r = act(r.state, { type: 'Mulligan', player: me, keep: true });
    events.push(...r.events);
    s = r.state;
    const seen = JSON.stringify(filterEventsFor(events, other));
    for (const id of [...s.players[me]!.hand, bottomed]) expect(seen).not.toContain(`"${id}"`);
    expect(eventsOf(filterEventsFor(events, other), 'CardsBottomed')).toEqual([{ type: 'CardsBottomed', player: me, count: 1 }]);
  });

  it('is deterministic: the same seed and choices give the same game', () => {
    const play = () => {
      let s = mulliganGame(3, 11).state;
      while (s.pending.kind === 'mulligan' || s.pending.kind === 'bottomCards') {
        const p = s.pending;
        s =
          p.kind === 'mulligan'
            ? act(s, { type: 'Mulligan', player: p.player, keep: p.taken >= 2 }).state
            : act(s, { type: 'BottomCards', player: p.player, cards: s.players[p.player]!.hand.slice(0, p.count) }).state;
      }
      return s;
    };
    expect(play()).toEqual(play());
  });
});
