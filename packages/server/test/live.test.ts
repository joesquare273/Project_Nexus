// Saving running games and draft events across server restarts (live.ts):
// when they're saved, holds between two servers, and a table, a draft and a
// draft game picked up by a new server exactly where the old one left them.
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { COMMANDER, FREE_FOR_ALL, applyAction, createGame, getLegalActions, type Action, type GameState } from '@nexus/engine';
import { CARD_DEFS, FIN_PRECONS, preconDeck, starterKitDeck } from '@nexus/cards';
import { basicAi } from '@nexus/bots';
import { aiDeck } from '@nexus/cards/limited';
import type { DraftCard } from '@nexus/cards/draft';
import { MemoryAccounts } from '../src/accounts.ts';
import { LiveSaves, MemoryLiveStore, packState, unpackState, type LiveStore, type LiveSummary } from '../src/live.ts';
import { Lobby, type Client } from '../src/rooms.ts';
import { startServer } from '../src/server.ts';
import { claimStarter } from '../src/starter.ts';
import type { EventView, ServerMessage, TableView } from '../src/protocol.ts';

const settle = () => new Promise((r) => setTimeout(r, 0));
async function until(check: () => boolean, what: string, tries = 20000) {
  for (let i = 0; i < tries; i++) {
    if (check()) return;
    await settle();
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** A browser on one server: its messages, and the latest table, event and game. */
function browser(lobby: Lobby) {
  const inbox: ServerMessage[] = [];
  const client: Client = lobby.connect({ send: (m) => inbox.push(structuredClone(m)) });
  const send = (m: object) => client.handle(JSON.stringify(m));
  const latest = <T extends ServerMessage['type']>(type: T) => [...inbox].reverse().find((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  const table = (): TableView | undefined => latest('table')?.table;
  const event = (): EventView | undefined => latest('event')?.event;
  const game = () => latest('update');
  const errors = () => inbox.filter((m): m is Extract<ServerMessage, { type: 'error' }> => m.type === 'error');
  return { inbox, client, send, table, event, game, errors };
}

let seq = 1;
/** The player's first legal move in their game (not conceding). */
async function move(b: ReturnType<typeof browser>): Promise<boolean> {
  const g = b.game();
  const action = g?.update.legal.find((a) => a.type !== 'Concede');
  if (!g || !action) return false;
  await b.send({ type: 'actions', seq: seq++, version: g.version, actions: [action] });
  return true;
}

/** Players with their free starter precon saved as a deck, sharing one account store across servers. */
async function players() {
  const accounts = new MemoryAccounts();
  const users = { joe: { id: 'u-joe', name: 'Joe' }, ann: { id: 'u-ann', name: 'Ann' } };
  const decks: Record<string, string> = {};
  for (const [key, u] of Object.entries(users)) {
    accounts.tokens.set(`tok-${key}`, u);
    const r = await claimStarter(accounts, u, FIN_PRECONS[Object.keys(users).indexOf(key)]!.name);
    decks[key] = r!.deck!.id;
  }
  return { accounts, decks };
}

/**
 * One server: its own Lobby on the shared accounts and saves. `running` stops
 * its timers when set to false (the process is gone).
 */
function server(accounts: MemoryAccounts, store: LiveStore, owner: string, extra: { claimWaitMs?: number; sleep?: (ms: number) => Promise<void>; now?: () => number } = {}) {
  const state = { running: true };
  const lobby = new Lobby({
    accounts,
    live: store,
    liveOptions: { owner, delayMs: 0, claimWaitMs: extra.claimWaitMs ?? 0, sleep: extra.sleep ?? (() => settle().then(() => undefined)) },
    events: {
      ...(extra.now ? { now: extra.now } : {}),
      schedule: (fn, ms) => {
        if (ms >= 10 * 60_000) return () => {};
        const t = setTimeout(() => state.running && fn(), 0);
        return () => clearTimeout(t);
      },
      botDelayMs: 0,
    },
  });
  return { lobby, state };
}

/** A real stop: no more timers, everything saved and let go. */
async function stop(s: ReturnType<typeof server>) {
  s.state.running = false;
  await s.lobby.live.close();
}

const NO_SUMMARY: LiveSummary = { phase: 'playing', seats: [], waitingOn: [] };
/** Something saved, with no seats in its summary. */
const item = (kind: 'table' | 'event', ref: string, data: () => unknown) => ({ kind, ref, data, summary: () => NO_SUMMARY });

/** Any value JSON can't keep as it is (Infinity, NaN, undefined in a list, a Map or Set, a function), by path. */
function notJson(value: unknown, path: string): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : path;
  if (typeof value === 'function' || typeof value === 'bigint' || typeof value === 'symbol') return path;
  if (value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (value[i] === undefined) return `${path}[${i}]`;
      const bad = notJson(value[i], `${path}[${i}]`);
      if (bad) return bad;
    }
    return null;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) return path;
  for (const [k, v] of Object.entries(value)) {
    const bad = notJson(v, `${path}.${k}`);
    if (bad) return bad;
  }
  return null;
}

describe('saves: when they are written, and who holds them', () => {
  it('a change is saved after a moment, several together; `now` at once; an ended one is deleted', async () => {
    const store = new MemoryLiveStore();
    let writes = 0;
    const save = store.save.bind(store);
    store.save = (s, o, l) => (writes++, save(s, o, l));
    const timers: (() => void)[] = [];
    const live = new LiveSaves(store, { owner: 'A', schedule: (fn) => (timers.push(fn), () => {}) });
    let n = 1;
    live.changed('C1', item('table', 'table-1', () => ({ n })));
    n = 2;
    live.changed('C1', item('table', 'table-1', () => ({ n })));
    expect(writes).toBe(0);
    expect(timers.length).toBe(1); // one save for both changes
    n = 3;
    timers[0]!();
    await settle();
    expect(writes).toBe(1);
    expect(store.rows.get('C1')).toMatchObject({ data: { n: 3 }, owner: 'A' }); // as it was when saved
    live.changed('D1', item('event', 'draft-1', () => ({ e: 1 })), true);
    await settle();
    expect(store.rows.get('D1')?.data).toEqual({ e: 1 });
    live.removed('C1');
    await settle();
    expect(store.rows.has('C1')).toBe(false);
    await live.close();
  });

  it('shutting down saves everything as it is, lets go of it, and saves nothing after', async () => {
    const store = new MemoryLiveStore();
    const live = new LiveSaves(store, { owner: 'A', schedule: () => () => {} });
    let n = 1;
    live.changed('C1', item('table', 'table-1', () => ({ n })));
    n = 5;
    await live.close();
    expect(store.rows.get('C1')).toMatchObject({ data: { n: 5 }, owner: null });
    live.changed('C1', item('table', 'table-1', () => ({ n: 9 })), true);
    live.removed('C1');
    await settle();
    expect(store.rows.get('C1')?.data).toEqual({ n: 5 });
    expect(live.closing).toBe(true);
  });

  it('two servers: one can\'t load or overwrite a save the other holds, until it lets go or its hold runs out', async () => {
    let clock = 1_000_000;
    const store = new MemoryLiveStore(() => clock);
    const a = new LiveSaves(store, { owner: 'A', leaseMs: 90_000 });
    const b = new LiveSaves(store, { owner: 'B', leaseMs: 90_000, claimWaitMs: 0 });
    a.changed('C1', item('table', 'table-1', () => ({ from: 'A' })), true);
    await settle();
    expect(await b.claim('C1')).toBe('held');
    expect(await store.save({ code: 'C1', kind: 'table', ref: 'table-1', data: { from: 'B' }, players: [], summary: NO_SUMMARY }, 'B', 90_000)).toBe(false);
    expect(await b.claim('nothing')).toBe('missing');
    // A stopped without letting go (a crash): after its hold runs out, B takes over.
    clock += 91_000;
    expect(await b.claim('C1')).toEqual({ kind: 'table', data: { from: 'A' } });
    expect(store.rows.get('C1')?.owner).toBe('B');
    // Now A's saves are refused.
    expect(await store.save({ code: 'C1', kind: 'table', ref: 'table-1', data: { from: 'A' }, players: [], summary: NO_SUMMARY }, 'A', 90_000)).toBe(false);
    // Saves nobody holds and nobody touched for three days are dropped.
    await b.close();
    clock += 3 * 24 * 60 * 60_000 + 1;
    expect(await a.expire()).toBe(1);
    expect(store.rows.size).toBe(0);
    await a.close();
  });

  it('a game state saved without its card definitions comes back the same, and plays on the same', () => {
    // Two Starter Kit duels and a Commander duel, saved partway through and continued from the save.
    const games = [
      { format: FREE_FOR_ALL, seed: 3, players: [{ id: 'P1', deck: starterKitDeck('RW') }, { id: 'P2', deck: starterKitDeck('UB') }] },
      { format: FREE_FOR_ALL, seed: 8, players: [{ id: 'P1', deck: starterKitDeck('UB') }, { id: 'P2', deck: starterKitDeck('RW') }] },
      { format: COMMANDER, seed: 5, players: FIN_PRECONS.slice(0, 2).map((p, i) => ({ id: `P${i + 1}`, ...preconDeck(p.name) })) },
    ];
    for (const setup of games) {
      let state = createGame({ ...setup, cardDefs: CARD_DEFS, mulligans: true }).state;
      const play = (s: GameState, steps: number, seed: number) => {
        const bots = { P1: basicAi(seed), P2: basicAi(seed + 1) } as Record<string, ReturnType<typeof basicAi>>;
        for (let i = 0; i < steps && s.pending.kind !== 'gameOver'; i++) {
          if (i % 20 === 0) expect(notJson(packState(s), 'state')).toBeNull();
          const who = (s.pending as { player: string }).player;
          const r = applyAction(s, bots[who]!(s, getLegalActions(s)) as Action);
          if (!r.ok) throw new Error(r.error);
          s = r.state;
        }
        return s;
      };
      state = play(state, 150, 1);
      const saved = JSON.parse(JSON.stringify(packState(state)));
      expect(JSON.stringify(saved).length).toBeLessThan(250_000); // the card definitions stay out
      const restored = unpackState(saved);
      expect(restored.cardDefs).toBe(CARD_DEFS);
      const a = play(state, 150, 7);
      const b = play(restored, 150, 7);
      expect(JSON.stringify(packState(b))).toBe(JSON.stringify(packState(a)));
    }
  }, 120_000);
});

describe('a table across a restart', () => {
  it('the new server loads it when a player comes back: same game, version and card aliases, and it plays on', async () => {
    const { accounts, decks } = await players();
    const store = new MemoryLiveStore();
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    const ann = browser(one.lobby);
    await joe.send({ type: 'tableCreate', token: 'tok-joe', players: 2, bots: 0 });
    const code = joe.table()!.code;
    await ann.send({ type: 'tableJoin', token: 'tok-ann', code });
    await joe.send({ type: 'tableDeck', deck: decks.joe });
    await ann.send({ type: 'tableDeck', deck: decks.ann });
    await joe.send({ type: 'tableStart' });
    // Saved as the game starts.
    await until(() => store.rows.has(code), 'the save');
    // A few moves.
    for (let i = 0; i < 6; i++) if (!(await move(joe))) await move(ann);
    const joeBefore = joe.game()!;
    const annBefore = ann.game()!;
    await stop(one);
    expect(store.rows.get(code)).toMatchObject({ kind: 'table', owner: null });
    // The old server takes nothing more.
    const errors = joe.errors().length;
    await joe.send({ type: 'actions', seq: seq++, version: joeBefore.version, actions: [{ type: 'Concede', player: 'P1' }] });
    expect(joe.game()).toBe(joeBefore);
    expect(joe.errors().length).toBe(errors);

    const two = server(accounts, store, 'two');
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'tableJoin', token: 'tok-joe', code });
    expect(joe2.errors()).toEqual([]);
    expect(joe2.table()).toMatchObject({ code, you: 'P1', phase: 'playing' });
    expect(joe2.table()!.seats.map((s) => [s.name, s.connected])).toEqual([['Joe', true], ['Ann', false]]);
    const after = joe2.game()!;
    expect(after.version).toBe(joeBefore.version);
    expect(after.ackSeq).toBe(joeBefore.ackSeq);
    // The same cards under the same aliases: the board just carries on.
    expect(after.update.state).toEqual(joeBefore.update.state);
    expect(after.update.view).toEqual(joeBefore.update.view);
    expect(after.update.legal).toEqual(joeBefore.update.legal);
    expect(store.rows.get(code)?.owner).toBe('two');
    const ann2 = browser(two.lobby);
    await ann2.send({ type: 'tableJoin', token: 'tok-ann', code });
    expect(ann2.game()!.update.state).toEqual(annBefore.update.state);
    // The game goes on.
    const v = after.version;
    if (!(await move(joe2))) await move(ann2);
    expect([...joe2.errors(), ...ann2.errors()]).toEqual([]);
    expect(joe2.game()!.version).toBe(v + 1);
    await stop(two);
  }, 60_000);

  it('while the old server still holds it, the new one waits for it to let go (a deploy), or says to try again', async () => {
    const { accounts, decks } = await players();
    const store = new MemoryLiveStore();
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    await joe.send({ type: 'tableCreate', token: 'tok-joe', players: 1, bots: 1 });
    const code = joe.table()!.code;
    await joe.send({ type: 'tableDeck', deck: decks.joe });
    one.state.running = false; // the bot doesn't move: the game stays as saved
    await joe.send({ type: 'tableStart' });
    await until(() => store.rows.has(code), 'the save');
    // The new server doesn't wait: the old one still runs the table.
    const hasty = server(accounts, store, 'two', { claimWaitMs: 0 });
    const early = browser(hasty.lobby);
    await early.send({ type: 'tableJoin', token: 'tok-joe', code });
    expect(early.errors().at(-1)).toMatchObject({ code: 'moving' });
    expect(hasty.lobby.tables.tables.has(code)).toBe(false);
    // This one waits, and the old server shuts down meanwhile.
    const two = server(accounts, store, 'two', { claimWaitMs: 60_000, sleep: () => stop(one) });
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'tableJoin', token: 'tok-joe', code });
    expect(joe2.errors()).toEqual([]);
    expect(joe2.game()!.version).toBe(joe.game()!.version);
    two.state.running = false;
    await stop(two);
  }, 60_000);

  it('a server that stopped without letting go: its last save is loaded once its hold runs out', async () => {
    const { accounts, decks } = await players();
    let clock = 5_000_000;
    const store = new MemoryLiveStore(() => clock);
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    await joe.send({ type: 'tableCreate', token: 'tok-joe', players: 1, bots: 1 });
    const code = joe.table()!.code;
    await joe.send({ type: 'tableDeck', deck: decks.joe });
    one.state.running = false;
    await joe.send({ type: 'tableStart' });
    await until(() => store.rows.has(code), 'the save');
    // The old server is gone without a word.
    clock += 120_000;
    const two = server(accounts, store, 'two');
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'tableJoin', token: 'tok-joe', code });
    expect(joe2.errors()).toEqual([]);
    expect(joe2.game()!.update.state).toEqual(joe.game()!.update.state);
    two.state.running = false;
    await stop(two);
  }, 60_000);

  it('a table that ended is deleted; one that never started isn\'t saved; an unknown code is still unknown', async () => {
    const { accounts, decks } = await players();
    const store = new MemoryLiveStore();
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    await joe.send({ type: 'tableCreate', token: 'tok-joe', players: 1, bots: 1 });
    const code = joe.table()!.code;
    await settle();
    expect(store.rows.has(code)).toBe(false);
    await joe.send({ type: 'tableDeck', deck: decks.joe });
    await joe.send({ type: 'tableStart' });
    await until(() => store.rows.has(code), 'the save');
    await until(() => !!joe.game()?.update.legal.length, 'Joe\'s turn to act');
    await joe.send({ type: 'actions', seq: seq++, version: joe.game()!.version, actions: [{ type: 'Concede', player: 'P1' }] });
    await until(() => joe.table()?.phase === 'finished', 'the end');
    await until(() => (store.rows.get(code)?.data as { phase?: string } | undefined)?.phase === 'finished', 'the finished table to be saved');
    // Everyone left the finished table: it ends, and so does its save.
    joe.client.disconnect();
    await until(() => !store.rows.has(code), 'the save to be deleted');
    const two = server(accounts, store, 'two');
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'tableJoin', token: 'tok-joe', code: 'CNOSUCH' });
    expect(joe2.errors().at(-1)).toMatchObject({ code: 'no-event' });
    await stop(one);
    await stop(two);
  }, 60_000);
});

describe('a draft event across a restart', () => {
  it('mid-draft: the same packs and picks, the pick clock where it stopped, and the entry is kept', async () => {
    const { accounts } = await players();
    let clock = 1_000_000;
    const store = new MemoryLiveStore(() => clock);
    const one = server(accounts, store, 'one', { now: () => clock });
    const joe = browser(one.lobby);
    await joe.send({ type: 'eventCreate', token: 'tok-joe', players: 1, bots: 3, set: 'fin' });
    const code = joe.event()!.code;
    await settle();
    expect(store.rows.has(code)).toBe(false); // a lobby isn't saved
    await joe.send({ type: 'eventStart' });
    const shards = accounts.accounts.get('u-joe')!.shards;
    for (let i = 0; i < 3; i++) {
      const v = joe.event()!.draft!;
      await joe.send({ type: 'eventPick', uid: v.pack![0]!.uid });
      await until(() => !joe.event()!.draft!.locked, 'the next pack');
    }
    await joe.send({ type: 'eventSelect', uid: joe.event()!.draft!.pack![2]!.uid });
    clock += 10_000;
    await joe.send({ type: 'eventSelect', uid: joe.event()!.draft!.pack![2]!.uid });
    const before = joe.event()!;
    await stop(one);
    // Down for an hour.
    clock += 3_600_000;
    const two = server(accounts, store, 'two', { now: () => clock });
    expect(await two.lobby.events.refundLostEntries()).toBe(0); // it's saved: it goes on
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'eventJoin', token: 'tok-joe', code });
    expect(joe2.errors()).toEqual([]);
    const after = joe2.event()!;
    expect(after).toMatchObject({ phase: 'drafting', you: 'S1', entryPaid: true, selected: before.selected });
    expect(after.draft!.picks).toEqual(before.draft!.picks);
    expect(after.draft!.pack).toEqual(before.draft!.pack);
    // The clock stopped while no server ran the event.
    expect(after.pickEndsAt! - after.serverNow).toBe(before.pickEndsAt! - before.serverNow);
    expect(accounts.accounts.get('u-joe')!.shards).toBe(shards);
    // The draft goes on.
    await joe2.send({ type: 'eventPick', uid: after.draft!.pack![0]!.uid });
    await until(() => joe2.event()!.draft!.picks.length === 4, 'the pick');
    await stop(two);
    // If the save is gone (dropped after days), the next server gives the entry back.
    store.rows.delete(code);
    const three = server(accounts, store, 'three');
    expect(await three.lobby.events.refundLostEntries()).toBe(1);
    expect(accounts.accounts.get('u-joe')!.shards).toBe(shards + 600);
    await stop(three);
  }, 60_000);

  it('mid-game: the game comes back as it was, against the same bot, and the match goes on', async () => {
    const { accounts } = await players();
    const store = new MemoryLiveStore();
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    await joe.send({ type: 'eventCreate', token: 'tok-joe', players: 1, bots: 3, set: 'fin' });
    const code = joe.event()!.code;
    await joe.send({ type: 'eventStart' });
    for (let i = 0; i < 200 && joe.event()?.phase === 'drafting'; i++) {
      const v = joe.event()!.draft!;
      if (v.pack && !v.locked) await joe.send({ type: 'eventPick', uid: v.pack[0]!.uid });
      else await settle();
    }
    await joe.send({ type: 'eventDeck', deck: aiDeck(joe.event()!.draft!.picks as DraftCard[]) });
    await joe.send({ type: 'eventReady', ready: true });
    await until(() => !!joe.game(), 'game 1');
    for (let i = 0; i < 4; i++) {
      await until(() => !!joe.game()!.update.legal.length, 'Joe\'s move');
      await move(joe);
    }
    one.state.running = false;
    const before = joe.game()!;
    await stop(one);
    const two = server(accounts, store, 'two');
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'eventJoin', token: 'tok-joe', code });
    expect(joe2.errors()).toEqual([]);
    await until(() => !!joe2.game(), 'the game');
    const after = joe2.game()!;
    expect([after.match, after.game, after.version]).toEqual([before.match, before.game, before.version]);
    expect(after.update.state).toEqual(before.update.state);
    expect(joe2.event()!.matches.find((m) => m.id === before.match)).toMatchObject({ live: true, games: [] });
    // Joe concedes game 1: it's recorded and the match goes on.
    await joe2.send({ type: 'actions', seq: seq++, version: joe2.game()!.version, actions: [{ type: 'Concede', player: after.seat }] });
    await until(() => joe2.event()!.matches.find((m) => m.id === before.match)!.games.length === 1, 'game 1 to be recorded');
    two.state.running = false;
    await stop(two);
  }, 120_000);
});

describe('"Your games": a player\'s running tables and draft events', () => {
  it('lists a started table for each player at it, with what every seat can see; the same from its save after a restart', async () => {
    const { accounts, decks } = await players();
    const store = new MemoryLiveStore();
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    const ann = browser(one.lobby);
    await joe.send({ type: 'tableCreate', token: 'tok-joe', players: 2, bots: 0 });
    const code = joe.table()!.code;
    await ann.send({ type: 'tableJoin', token: 'tok-ann', code });
    // A lobby isn't a running game.
    expect(await one.lobby.runningGames('u-joe')).toEqual([]);
    await joe.send({ type: 'tableDeck', deck: decks.joe });
    await ann.send({ type: 'tableDeck', deck: decks.ann });
    await joe.send({ type: 'tableStart' });
    for (let i = 0; i < 4; i++) if (!(await move(joe))) await move(ann);
    await until(() => store.rows.has(code), 'the save');
    const status = one.lobby.tables.tables.get(code)!.game!.status();
    const [joeGame, ...more] = await one.lobby.runningGames('u-joe');
    expect(more).toEqual([]);
    expect(joeGame).toMatchObject({ kind: 'table', code, phase: 'playing', format: 'commander', others: ['Ann'], turn: status.turn, yourMove: status.waitingOn === 'P1' });
    const [annGame] = await one.lobby.runningGames('u-ann');
    expect(annGame).toMatchObject({ code, others: ['Joe'], yourMove: status.waitingOn === 'P2' });
    expect(joeGame!.yourMove).not.toBe(annGame!.yourMove);
    // No accounts, and nothing about anyone's cards.
    expect(JSON.stringify([joeGame, annGame])).not.toMatch(/u-joe|u-ann|deck/);
    expect(Object.keys(joeGame!).sort()).toEqual(['code', 'format', 'kind', 'others', 'phase', 'turn', 'updatedAt', 'yourMove']);
    // Someone else has none.
    expect(await one.lobby.runningGames('u-someone')).toEqual([]);
    // Another table Joe is only in the lobby of isn't listed.
    const joeAgain = browser(one.lobby);
    await joeAgain.send({ type: 'tableCreate', token: 'tok-joe', players: 2, bots: 0 });
    expect((await one.lobby.runningGames('u-joe')).map((g) => g.code)).toEqual([code]);

    // A restart: the new server lists it from its save before anyone comes back to it.
    await stop(one);
    expect(store.rows.get(code)).toMatchObject({ players: ['u-joe', 'u-ann'] });
    const two = server(accounts, store, 'two');
    expect(two.lobby.tables.tables.has(code)).toBe(false);
    const listed = await two.lobby.runningGames('u-joe');
    expect(listed).toEqual([{ ...joeGame, updatedAt: listed[0]!.updatedAt }]);
    // Coming back loads it, and it's listed once.
    const joe2 = browser(two.lobby);
    await joe2.send({ type: 'tableJoin', token: 'tok-joe', code });
    expect(joe2.errors()).toEqual([]);
    expect(await two.lobby.runningGames('u-joe')).toEqual([{ ...joeGame, updatedAt: joeGame!.updatedAt }]);
    // Ann concedes: it's finished, and waits on nobody.
    const ann2 = browser(two.lobby);
    await ann2.send({ type: 'tableJoin', token: 'tok-ann', code });
    await ann2.send({ type: 'actions', seq: seq++, version: ann2.game()!.version, actions: [{ type: 'Concede', player: 'P2' }] });
    await until(() => joe2.table()?.phase === 'finished', 'the end');
    expect(await two.lobby.runningGames('u-joe')).toMatchObject([{ code, phase: 'finished', yourMove: false }]);
    await stop(two);
  }, 60_000);

  it('lists a draft event mid-draft (a pick waiting), and the same from its save after a restart', async () => {
    const { accounts } = await players();
    const store = new MemoryLiveStore();
    const one = server(accounts, store, 'one');
    const joe = browser(one.lobby);
    await joe.send({ type: 'eventCreate', token: 'tok-joe', players: 1, bots: 3, set: 'fin' });
    const code = joe.event()!.code;
    expect(await one.lobby.runningGames('u-joe')).toEqual([]);
    await joe.send({ type: 'eventStart' });
    await until(() => !!joe.event()?.draft?.pack, 'the first pack');
    const bots = joe.event()!.seats.filter((s) => s.bot).map((s) => s.name);
    const listed = await one.lobby.runningGames('u-joe');
    expect(listed).toEqual([{ kind: 'event', code, phase: 'drafting', others: bots, yourMove: true, set: 'fin', setName: 'Final Fantasy', round: 0, rounds: joe.event()!.rounds, updatedAt: listed[0]!.updatedAt }]);
    await until(() => store.rows.has(code), 'the save');
    await stop(one);
    const two = server(accounts, store, 'two');
    const fromSave = await two.lobby.runningGames('u-joe');
    expect(fromSave).toEqual([{ ...listed[0], updatedAt: fromSave[0]!.updatedAt }]);
    await stop(two);
  }, 60_000);

  it('GET /api/live answers the signed-in player only', async () => {
    const { accounts, decks } = await players();
    const store = new MemoryLiveStore();
    const running = await startServer({ port: 0, host: '127.0.0.1', accounts, live: store, liveOptions: { owner: 'one', delayMs: 0 }, events: { botDelayMs: 0 } });
    const joe = browser(running.lobby);
    await joe.send({ type: 'tableCreate', token: 'tok-joe', players: 1, bots: 1 });
    const code = joe.table()!.code;
    await joe.send({ type: 'tableDeck', deck: decks.joe });
    await joe.send({ type: 'tableStart' });
    const get = (token?: string) => fetch(`http://127.0.0.1:${running.port}/api/live`, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    const mine = await get('tok-joe');
    expect(mine.status).toBe(200);
    expect(((await mine.json()) as { games: { code: string; others: string[] }[] }).games).toMatchObject([{ code, others: ['Chocobo Bot'] }]);
    expect(((await (await get('tok-ann')).json()) as { games: unknown[] }).games).toEqual([]);
    expect((await get()).status).toBe(401);
    await running.shutdown();
  }, 60_000);
});

describe('shutting down', () => {
  it('saves everything, then closes each connection as a restart (1012), so browsers reconnect', async () => {
    const store = new MemoryLiveStore();
    const running = await startServer({ port: 0, host: '127.0.0.1', live: store, liveOptions: { owner: 'one', delayMs: 60_000 } });
    running.lobby.live.changed('C1', item('table', 'table-1', () => ({ saved: true })));
    const ws = new WebSocket(`ws://127.0.0.1:${running.port}/ws`);
    await new Promise((r) => ws.once('open', r));
    const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)));
    await running.shutdown();
    expect(await closed).toBe(1012);
    expect(store.rows.get('C1')).toMatchObject({ data: { saved: true }, owner: null });
  });
});
