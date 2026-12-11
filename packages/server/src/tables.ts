// Commander tables on the server: a host makes a table for 2-4 seats and
// chooses how many are for players and how many for bots (all players, all
// bots but the host, or a mix). Others join with the table's code. Each
// player brings one of their own saved Commander decks (checked against
// their collection here, user rule 2026-10-30); bots play the Final Fantasy
// precons. When every player seat is taken and has a deck, the host starts
// the game: seats P1-P4, hosted by HostedGame (hostedGame.ts).
//
// Tables live in memory, and a table whose game has started is saved too
// (live.ts), so a server restart doesn't lose it: joining its code on the new
// server loads it. A seat stays yours while you're away (reload and join the
// same code to come back). A lobby is dropped when its host leaves; a finished
// game an hour after it ends.

import { COMMANDER, CONSTRUCTED_DUEL, FREE_FOR_ALL, seedFromBytes, validateCommander, validateDeck, type GameSetup } from '@nexus/engine';
import { basicAi, type Bot } from '@nexus/bots';
import { CARD_DEFS, preconDeck, randomPrecons, starterKitDeck } from '@nexus/cards';
import { gameDeck, type GameDeck } from '@nexus/cards/decks';
import type { AccountService, AccountUser } from './accounts.ts';
import { deckProblem } from './collection.ts';
import { HostedGame, type SavedHostedGame } from './hostedGame.ts';
import { LiveSaves, type LiveListed, type LiveSummary } from './live.ts';
import { errorDetails, log } from './log.ts';
import { eligible, rewardMatch } from './rewards.ts';
import type { ErrorCode, Seat, ServerMessage, TableFormat, TableView } from './protocol.ts';
import type { Action } from '@nexus/engine';

export interface TableConnection {
  send(message: ServerMessage): void;
}

export interface TableHubOptions {
  accounts: AccountService | null;
  randomBytes: (n: number) => Uint8Array;
  alias: () => string;
  schedule?: (fn: () => void, ms: number) => () => void;
  botDelayMs?: number;
  botGameLimit?: number;
  /** Saving started games across restarts (off without a store). */
  live?: LiveSaves;
}

interface TableSeat {
  id: Seat;
  name: string;
  bot: boolean;
  userId?: string;
  avatar?: string;
  /** The player's chosen deck: its name, its commander's printing, and the game deck. */
  deck: { id: string; name: string; commander: string | null; partner?: string | null; game: GameDeck } | null;
}

interface Table {
  code: string;
  /** Commander, or constructed (your own 60-card decks). */
  format: TableFormat;
  /** Seats for players (the host included) and for bots. */
  players: number;
  bots: number;
  host: Seat;
  seats: TableSeat[];
  conns: Map<Seat, TableConnection>;
  phase: 'lobby' | 'playing' | 'finished';
  game: HostedGame | null;
  /** This game's own id, for paying rewards once (table codes can be used again). */
  gameId?: string;
  winner: Seat | null;
  /** When its game last changed (ms since the epoch). */
  changedAt?: number;
}

/** A table as saved (live.ts), once its game has started. */
interface SavedTable {
  v: 1;
  code: string;
  format: TableFormat;
  players: number;
  bots: number;
  host: Seat;
  seats: TableSeat[];
  phase: 'playing' | 'finished';
  gameId?: string;
  winner: Seat | null;
  game: SavedHostedGame | null;
  /** When its game last changed (ms since the epoch). */
  changedAt?: number;
}

export const SEAT_IDS: Seat[] = ['P1', 'P2', 'P3', 'P4'];
const BOT_NAMES = ['Chocobo Bot', 'Moogle Bot', 'Cactuar Bot'];

type Problem = { error: ErrorCode; message: string };

/** Why `players` player seats and `bots` bot seats isn't a valid table, or null. */
export function tableSizeProblem(players: number, bots: number): string | null {
  if (!Number.isInteger(players) || !Number.isInteger(bots) || players < 1 || bots < 0) return 'A table has at least one player seat.';
  if (players + bots < 2 || players + bots > 4) return 'A table has 2 to 4 seats.';
  return null;
}

export class TableHub {
  readonly tables = new Map<string, Table>();
  private readonly opts: Required<Omit<TableHubOptions, 'accounts'>> & { accounts: AccountService | null };
  /** Tables being loaded from their saves, so two players coming back at once load one. */
  private readonly loading = new Map<string, Promise<Table | Problem>>();

  constructor(opts: TableHubOptions) {
    this.opts = {
      // A timer's error is logged, never left to take the whole server down.
      schedule: (fn, ms) => {
        const t = setTimeout(() => {
          try {
            fn();
          } catch (e) {
            log('timer-error', { where: 'tables', ...errorDetails(e) });
          }
        }, ms);
        return () => clearTimeout(t);
      },
      botDelayMs: 450,
      botGameLimit: 20_000,
      live: new LiveSaves(null),
      ...opts,
    };
  }

  private newCode(): string {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
      const code = 'C' + [...this.opts.randomBytes(6)].map((x) => letters[x % letters.length]).join('');
      if (!this.tables.has(code)) return code;
    }
  }

  /** Makes a table and seats its host. */
  create(user: AccountUser, players: number, bots: number, conn: TableConnection, format: TableFormat = 'commander'): { code: string; seat: Seat } | Problem {
    const problem = tableSizeProblem(players, bots);
    if (problem) return { error: 'event-rule', message: problem };
    const code = this.newCode();
    const t: Table = { code, format, players, bots, host: 'P1', seats: [{ id: 'P1', name: boardName(user.name), bot: false, userId: user.id, ...(user.avatar ? { avatar: user.avatar } : {}), deck: null }], conns: new Map([['P1', conn]]), phase: 'lobby', game: null, winner: null };
    this.tables.set(code, t);
    this.broadcast(t);
    return { code, seat: 'P1' };
  }

  /** Joins a table by code, or comes back to your seat at it (loading it if a restart saved it). */
  async join(user: AccountUser, code: string, conn: TableConnection): Promise<{ seat: Seat } | Problem> {
    const found = this.tables.get(code) ?? (await this.load(code));
    if ('error' in found) return found;
    const t = found;
    const mine = t.seats.find((s) => s.userId === user.id);
    if (mine) {
      t.conns.set(mine.id, conn);
      this.broadcast(t);
      t.game?.resend(mine.id);
      return { seat: mine.id };
    }
    if (t.phase !== 'lobby') return { error: 'already-started', message: `Table ${code} has already started.` };
    if (this.humans(t).length >= t.players) return { error: 'event-full', message: `Table ${code} is full.` };
    let name = boardName(user.name);
    while (t.seats.some((s) => s.name === name)) name = `${name} (2)`;
    const seat: TableSeat = { id: SEAT_IDS.find((id) => !t.seats.some((s) => s.id === id))!, name, bot: false, userId: user.id, ...(user.avatar ? { avatar: user.avatar } : {}), deck: null };
    t.seats.push(seat);
    t.conns.set(seat.id, conn);
    this.broadcast(t);
    return { seat: seat.id };
  }

  private humans(t: Table): TableSeat[] {
    return t.seats.filter((s) => !s.bot);
  }

  /** The host changes how many seats are for players and for bots (before the game). */
  settings(code: string, seat: Seat, players: number, bots: number): string | null {
    const t = this.tables.get(code);
    if (!t) return 'There is no such table.';
    if (seat !== t.host) return 'Only the host can change the table.';
    if (t.phase !== 'lobby') return 'The game has already started.';
    const problem = tableSizeProblem(players, bots);
    if (problem) return problem;
    if (players < this.humans(t).length) return `${this.humans(t).length} players are already seated.`;
    t.players = players;
    t.bots = bots;
    this.broadcast(t);
    return null;
  }

  /** A player chooses one of their saved Commander decks for this table. */
  async deck(code: string, seat: Seat, deckId: string): Promise<string | null> {
    const t = this.tables.get(code);
    if (!t) return 'There is no such table.';
    if (t.phase !== 'lobby') return 'The game has already started.';
    const me = t.seats.find((s) => s.id === seat);
    const accounts = this.opts.accounts;
    if (!me?.userId || !accounts) return 'Sign in first.';
    const [decks, owned] = await Promise.all([accounts.decks(me.userId), accounts.collection(me.userId)]);
    const saved = decks.find((d) => d.id === deckId);
    if (!saved) return 'That deck is not one of yours.';
    const problem = t.format === 'constructed' ? constructedDeckProblem(saved, owned) : commanderDeckProblem(saved, owned);
    if (typeof problem === 'string') return problem;
    if (this.tables.get(code) !== t || t.phase !== 'lobby') return 'The game has already started.';
    me.deck = { id: saved.id, name: saved.name, commander: saved.commander, partner: saved.partner ?? null, game: problem };
    this.broadcast(t);
    return null;
  }

  /** The host starts the game once every player seat is taken and has a deck. */
  start(code: string, seat: Seat): string | null {
    const t = this.tables.get(code);
    if (!t) return 'There is no such table.';
    if (seat !== t.host) return 'Only the host can start the game.';
    if (t.phase !== 'lobby') return 'The game has already started.';
    const humans = this.humans(t);
    if (humans.length < t.players) return `Waiting for ${t.players - humans.length} more player${t.players - humans.length === 1 ? '' : 's'} to join.`;
    const without = humans.find((s) => !s.deck);
    if (without) return `${without.name} hasn't chosen a deck yet.`;
    // Bots take the free seats: the precons at Commander tables (a different one each), the Starter Kits at 60-card tables.
    for (let i = 0; i < t.bots; i++) t.seats.push({ id: SEAT_IDS.find((id) => !t.seats.some((s) => s.id === id))!, name: BOT_NAMES[i]!, bot: true, deck: null });
    t.seats.sort((a, b) => SEAT_IDS.indexOf(a.id) - SEAT_IDS.indexOf(b.id));
    const bots: Partial<Record<Seat, Bot>> = {};
    const botSeed = this.opts.randomBytes(1)[0]!;
    // Each bot's deck, chosen at random (user, 2026-11-23): a different fully built precon in Commander, a Starter Kit otherwise.
    const deckBytes = this.opts.randomBytes(8);
    let pick = 0;
    const random = () => deckBytes[pick++ % deckBytes.length]! / 256;
    const humanPrecons = t.seats.flatMap((s) => (s.bot || !s.deck ? [] : [s.deck.name]));
    const botPrecons = randomPrecons(t.seats.filter((s) => s.bot).length, random, humanPrecons);
    const setup: GameSetup = {
      format: t.format === 'constructed' ? (t.seats.length === 2 ? CONSTRUCTED_DUEL : FREE_FOR_ALL) : COMMANDER,
      cardDefs: CARD_DEFS,
      // 128 bits from crypto.randomBytes: never Math.random (see docs/decisions.md).
      seed: seedFromBytes(this.opts.randomBytes(16)),
      mulligans: true,
      players: t.seats.map((s, i) => {
        if (s.bot) {
          bots[s.id] = basicAi(botSeed + i);
          if (t.format === 'constructed') return { id: s.id, deck: starterKitDeck(random() < 0.5 ? 'RW' : 'UB') };
          return { id: s.id, ...preconDeck(botPrecons.shift()!.name) };
        }
        return { id: s.id, ...s.deck!.game, ordersTriggers: true };
      }),
    };
    t.phase = 'playing';
    t.gameId = [...this.opts.randomBytes(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.broadcast(t);
    try {
      t.game = this.host(t, setup, bots);
    } catch (e) {
      t.phase = 'lobby';
      t.seats = t.seats.filter((s) => !s.bot);
      this.broadcast(t);
      return e instanceof Error ? e.message : String(e);
    }
    this.save(t, true);
    return null;
  }

  /** Hosts the table's game: a new one, or one saved before a restart. */
  private host(t: Table, setup: GameSetup | { saved: SavedHostedGame }, bots: Partial<Record<Seat, Bot>>): HostedGame {
    const code = t.code;
    return new HostedGame({
      setup,
      names: Object.fromEntries(t.seats.map((s) => [s.id, s.name])),
      avatars: Object.fromEntries(t.seats.flatMap((s) => (s.avatar ? [[s.id, s.avatar]] : []))),
      bots,
      alias: this.opts.alias,
      schedule: this.opts.schedule,
      botDelayMs: this.opts.botDelayMs,
      botGameLimit: this.opts.botGameLimit,
      send: (s, m) => t.conns.get(s)?.send(m),
      where: `table ${code}`,
      onChange: () => this.save(t),
      onOver: (state) => {
        const alive = state.turnOrder.filter((p) => !state.players[p]!.eliminated);
        t.winner = alive.length === 1 ? (alive[0] as Seat) : null;
        t.phase = 'finished';
        this.broadcast(t);
        this.save(t, true);
        void this.payRewards(t, state);
        this.opts.schedule(() => this.tables.get(code) === t && this.end(t), 60 * 60_000);
      },
    });
  }

  /** Saves a table whose game has started, a moment from now (`now`: at once; `changed`: its game changed). */
  private save(t: Table, now = false, changed = true): void {
    if (t.phase === 'lobby' || this.tables.get(t.code) !== t) return;
    if (changed || t.changedAt === undefined) t.changedAt = Date.now();
    this.opts.live.changed(t.code, { kind: 'table', ref: `table-${t.gameId ?? t.code}`, data: () => this.snapshot(t), summary: () => this.summary(t) }, now);
  }

  /** A table in short, for its players' "Your games" (live.ts). */
  summary(t: Table): LiveSummary {
    const status = t.game?.status();
    return {
      phase: t.phase,
      seats: t.seats.map((s) => ({ id: s.id, name: s.name, bot: s.bot, ...(s.userId ? { userId: s.userId } : {}) })),
      waitingOn: status?.waitingOn ? [status.waitingOn] : [],
      format: t.format,
      ...(status ? { turn: status.turn } : {}),
    };
  }

  /** The started tables on this server that a player sits at. */
  running(userId: string): LiveListed[] {
    return [...this.tables.values()]
      .filter((t) => t.phase !== 'lobby' && t.seats.some((s) => s.userId === userId))
      .map((t) => ({ code: t.code, kind: 'table' as const, summary: this.summary(t), updatedAt: t.changedAt ?? Date.now() }));
  }

  private snapshot(t: Table): SavedTable {
    if (t.phase === 'lobby') throw new Error(`Table ${t.code} hasn't started.`);
    return { v: 1, code: t.code, format: t.format, players: t.players, bots: t.bots, host: t.host, seats: t.seats, phase: t.phase, ...(t.gameId ? { gameId: t.gameId } : {}), winner: t.winner, game: t.game?.save() ?? null, ...(t.changedAt !== undefined ? { changedAt: t.changedAt } : {}) };
  }

  /** A table saved before a restart, loaded once however many come back to it at once. */
  private load(code: string): Promise<Table | Problem> {
    let p = this.loading.get(code);
    if (!p) {
      p = this.restore(code).finally(() => this.loading.delete(code));
      this.loading.set(code, p);
    }
    return p;
  }

  private async restore(code: string): Promise<Table | Problem> {
    const r = await this.opts.live.claim(code);
    const meanwhile = this.tables.get(code);
    if (meanwhile) return meanwhile;
    if (r === 'off' || r === 'missing' || (typeof r === 'object' && r.kind !== 'table')) return { error: 'no-event', message: `There is no table ${code}.` };
    if (r === 'held') return { error: 'moving', message: `Table ${code} is moving to the updated server. Try again in a minute.` };
    if (r === 'failed') return { error: 'moving', message: `Table ${code} could not be loaded. Try again in a moment.` };
    try {
      const saved = r.data as SavedTable;
      if (saved.v !== 1 || saved.code !== code) throw new Error('Unknown save.');
      const t: Table = { code, format: saved.format, players: saved.players, bots: saved.bots, host: saved.host, seats: saved.seats, conns: new Map(), phase: saved.phase, game: null, ...(saved.gameId ? { gameId: saved.gameId } : {}), winner: saved.winner, ...(saved.changedAt !== undefined ? { changedAt: saved.changedAt } : {}) };
      this.tables.set(code, t);
      const botSeed = this.opts.randomBytes(1)[0]!;
      const bots: Partial<Record<Seat, Bot>> = Object.fromEntries(t.seats.flatMap((s, i) => (s.bot ? [[s.id, basicAi(botSeed + i)]] : [])));
      if (saved.game) t.game = this.host(t, { saved: saved.game }, bots);
      if (t.phase === 'finished') this.opts.schedule(() => this.tables.get(code) === t && this.end(t), 60 * 60_000);
      this.save(t, false, false);
      log('table-restored', { table: code, phase: t.phase });
      return t;
    } catch (e) {
      // Not loaded: its save stays as it was.
      this.tables.get(code)?.game?.stop();
      this.tables.delete(code);
      this.opts.live.forget(code);
      log('table-restore-failed', { table: code, ...errorDetails(e) });
      return { error: 'moving', message: `Table ${code} could not be loaded.` };
    }
  }

  /**
   * Pays each signed-in player for the finished game (rewards.ts): a friend
   * game with two or more players, else a game against the computer; nothing
   * for a player who conceded or a game that ended before the minimum round.
   */
  private async payRewards(t: Table, state: import('@nexus/engine').GameState): Promise<void> {
    const accounts = this.opts.accounts;
    if (!accounts || !t.gameId) return;
    const humans = t.seats.filter((s) => !s.bot);
    for (const seat of humans) {
      if (!seat.userId) continue;
      const p = state.players[seat.id];
      if (!p || !eligible(state.turnNumber, t.seats.length, p.conceded)) continue;
      try {
        const paid = await rewardMatch(accounts, seat.userId, { ref: `table-${t.gameId}`, kind: humans.length >= 2 ? 'friend' : 'bot', won: t.winner === seat.id });
        if (paid.lines.length) t.conns.get(seat.id)?.send({ type: 'rewards', lines: paid.lines, balance: paid.balance });
      } catch {
        // A reward that fails to pay can be paid again later: the game stays recorded only if recordMatch succeeded.
      }
    }
  }

  act(code: string, seat: Seat, seq: number, version: number, actions: Action[]): Problem | null {
    const t = this.tables.get(code);
    if (!t) return { error: 'no-event', message: 'There is no such table.' };
    if (!t.game) return { error: 'not-started', message: 'The game has not started yet.' };
    const p = t.game.act(seat, seq, version, actions);
    return p ? { error: p.code, message: p.message } : null;
  }

  /** A player's connection went away. In the lobby their seat opens up again; in a game it stays theirs. */
  detach(code: string, seat: Seat, conn: TableConnection): void {
    const t = this.tables.get(code);
    if (!t || t.conns.get(seat) !== conn) return;
    t.conns.delete(seat);
    if (t.phase === 'lobby') {
      if (seat === t.host) return this.end(t);
      t.seats = t.seats.filter((s) => s.id !== seat);
    }
    if (t.conns.size === 0 && t.phase === 'finished') return this.end(t);
    this.broadcast(t);
  }

  /** Leave a table's lobby (the host closes it). In a game, concede instead. */
  leave(code: string, seat: Seat): string | null {
    const t = this.tables.get(code);
    if (!t) return 'There is no such table.';
    if (t.phase === 'playing') return 'The game is on: concede to leave it.';
    t.conns.delete(seat);
    if (t.phase === 'lobby') {
      if (seat === t.host) {
        this.end(t);
        return null;
      }
      t.seats = t.seats.filter((s) => s.id !== seat);
    }
    this.broadcast(t);
    return null;
  }

  private end(t: Table): void {
    t.game?.stop();
    for (const c of t.conns.values()) c.send({ type: 'tableClosed', code: t.code });
    this.tables.delete(t.code);
    this.opts.live.removed(t.code);
  }

  private broadcast(t: Table): void {
    for (const [seat, conn] of t.conns) conn.send({ type: 'table', table: this.view(t, seat) });
  }

  view(t: Table, seat: Seat): TableView {
    return {
      code: t.code,
      format: t.format,
      players: t.players,
      bots: t.bots,
      host: t.host,
      you: seat,
      phase: t.phase,
      seats: t.seats.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar ?? null, bot: s.bot, connected: s.bot || t.conns.has(s.id), deck: s.deck ? { name: s.deck.name, commander: s.deck.commander, partner: s.deck.partner ?? null } : null })),
      winner: t.winner,
    };
  }
}

/** The board calls you "You", so nobody may be called that. */
function boardName(name: string): string {
  return name.toLowerCase() === 'you' ? `${name}.` : name;
}

/** A saved 60-card deck as a legal constructed game deck (owned cards, 60+ cards, at most four of each), or why it can't be played. */
export function constructedDeckProblem(
  saved: Parameters<typeof gameDeck>[0] & { format: string; name: string },
  owned: Parameters<typeof deckProblem>[1],
): GameDeck | string {
  if (saved.format !== 'constructed') return 'Choose one of your 60-card decks.';
  const owns = deckProblem(saved as never, owned);
  if (owns) return owns;
  const game = gameDeck(saved);
  if ('problem' in game) return game.problem;
  const errors = validateDeck(game.deck, CARD_DEFS, CONSTRUCTED_DUEL);
  if (errors.length) return `${saved.name} isn't a legal 60-card deck: ${errors[0]}`;
  const { commander: _none, partner: _partner, ...rest } = game;
  return rest;
}

/** A saved deck as a legal Commander game deck, or why it can't be played. */
export function commanderDeckProblem(
  saved: Parameters<typeof gameDeck>[0] & { format: string; name: string },
  owned: Parameters<typeof deckProblem>[1],
): GameDeck | string {
  if (saved.format !== 'commander' || !saved.commander) return 'Choose a Commander deck (with a commander).';
  const owns = deckProblem({ ...saved, format: 'commander' } as never, owned);
  if (owns) return owns;
  const game = gameDeck(saved);
  if ('problem' in game) return game.problem;
  if (!game.commander) return 'The deck has no commander.';
  const full = [...game.deck, game.commander, ...(game.partner ? [game.partner] : [])];
  const errors = [...validateDeck(full, CARD_DEFS, COMMANDER), ...validateCommander(full, game.commander, CARD_DEFS, game.partner)];
  if (errors.length) return `${saved.name} isn't a legal Commander deck: ${errors[0]}`;
  return game;
}
