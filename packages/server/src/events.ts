// Draft events on the server (docs/sealed.md, S3b): the event rules in
// draftEvent.ts, with connections, bots and games around them.
//
// - Each event lives in memory. Players create or join one by code with their
//   sign-in, and can come back to it after a reload (same account).
// - Once the draft starts, the event and its games are saved too (live.ts), so
//   a server restart doesn't lose them: joining its code on the new server
//   loads it, and its clocks pick up where they stopped.
// - Everyone gets their own view after every change (their pack, picks and
//   deck only).
// - Bot seats draft and build at once, and play their games here, one action
//   at a time with a short pause so their turns unfold on the player's board.
//   Bot-vs-bot games are played in small chunks so the server stays responsive.
// - Each game is an ordinary engine game with seats P1 and P2 (the browser
//   plays it like any online game), redacted per player.
// - When the draft ends, each player's 84 cards are added to their
//   collection (once per event).

import { AliasBook, applyAction, createGame, getLegalActions, playerUpdate, resolveAction, seedFromBytes, type Action, type GameEvent, type GameState, type SavedAliasBook } from '@nexus/engine';
import { basicAi, type Bot } from '@nexus/bots';
import type { LimitedDeck } from '@nexus/cards/limited';
import { draftSet, type DraftSetCode } from '@nexus/cards/draft';
import type { AccountService } from './accounts.ts';
import { ECONOMY } from './economy.ts';
import { botMove, waitingOn } from './hostedGame.ts';
import { LiveSaves, packBooks, packState, unpackBooks, unpackState, type LiveListed, type LiveSummary, type SavedState } from './live.ts';
import { errorDetails, log } from './log.ts';
import { eligible, rewardMatch } from './rewards.ts';
import {
  botMatch,
  changeSeats,
  choosePlayDraw,
  seatsProblem,
  createEvent,
  currentMatch,
  eventDraftView,
  eventStandings,
  expirePicks,
  expireSideboarding,
  nextGame,
  readyForNextGame,
  selectCard,
  gameSetup,
  gameWinner,
  joinEvent,
  leaveEvent,
  pick,
  placements,
  pool,
  recordGame,
  setReady,
  startDraft,
  submitDeck,
  tick,
  type DraftEvent,
  type EventMatch,
  type EventPhase,
} from './draftEvent.ts';
import type { ErrorCode, EventView, ServerMessage } from './protocol.ts';

/** Event games are duels: seats P1 and P2. */
type Seat = 'P1' | 'P2';

export interface EventConnection {
  send(message: ServerMessage): void;
}

export interface EventHubOptions {
  accounts: AccountService | null;
  randomBytes: (n: number) => Uint8Array;
  alias: () => string;
  /** The clock (tests move it). */
  now?: () => number;
  /** Runs `fn` after `ms`; returns a function that cancels it (tests run things at once). */
  schedule?: (fn: () => void, ms: number) => () => void;
  /** Pause before each bot action in a game with a player, so it can be followed (ms). */
  botDelayMs?: number;
  /** Most actions in a bot-vs-bot game before it's called a draw. */
  botGameLimit?: number;
  /** Saving events across restarts (off without a store). */
  live?: LiveSaves;
}

/** A game being played for an event match: always seats P1 (`a`) and P2 (`b`). */
interface HostedGame {
  match: string;
  /** Which event seat plays P1 and P2. */
  seats: Record<Seat, string>;
  state: GameState;
  version: number;
  books: Record<Seat, AliasBook>;
  lastSeq: Record<Seat, number>;
  bots: Partial<Record<Seat, Bot>>;
  number: number;
  cancel?: () => void;
}

interface Hosted {
  id: string;
  ev: DraftEvent;
  host: string;
  conns: Map<string, EventConnection>;
  games: Map<string, HostedGame>;
  poolSaved: Set<string>;
  /** Seats whose entry was paid, and whose prize was paid. */
  entryPaid: Set<string>;
  prizePaid: Set<string>;
  /** Each player's balance after their entry or prize, for their account chip. */
  balances: Map<string, number>;
  /** Drops the event an hour after it finishes. */
  endTimer?: () => void;
  /** The host pressed Start and the entries are being paid. */
  starting?: boolean;
  buildTimer?: () => void;
  pickTimer?: () => void;
  /** The pick the pick timer is running for. */
  pickTimerFor?: number;
  sideboardTimer?: () => void;
  /** When the sideboarding timer fires (the earliest open window). */
  sideboardTimerFor?: number | null;
  /** The phase it was last saved in (a new phase is saved at once). */
  savedPhase?: EventPhase;
  /** When it last changed (ms since the epoch). */
  changedAt?: number;
}

/** An event as saved (live.ts), once its draft has started. */
interface SavedEvent {
  v: 1;
  /** When it was saved: its clocks stop until a server runs it again. */
  savedAt: number;
  /** When it last changed (ms since the epoch). */
  changedAt?: number;
  id: string;
  ev: DraftEvent;
  host: string;
  games: {
    match: string;
    seats: Record<Seat, string>;
    state: SavedState;
    version: number;
    books: Partial<Record<Seat, SavedAliasBook>>;
    lastSeq: Record<Seat, number>;
    number: number;
    /** The seats bots play. */
    bots: Seat[];
  }[];
  poolSaved: string[];
  entryPaid: string[];
  prizePaid: string[];
  balances: [string, number][];
}

const SEATS: Seat[] = ['P1', 'P2'];
const BOT_GAME_CHUNK = 250;
const BOT_GAME_LIMIT = 6000;

export class EventHub {
  readonly events = new Map<string, Hosted>();
  private readonly opts: Required<Omit<EventHubOptions, 'accounts'>> & { accounts: AccountService | null };
  /** Events being loaded from their saves, so two players coming back at once load one. */
  private readonly loading = new Map<string, Promise<Hosted | { error: ErrorCode; message: string }>>();

  constructor(opts: EventHubOptions) {
    this.opts = {
      now: () => Date.now(),
      // A timer's error is logged, never left to take the whole server down.
      schedule: (fn, ms) => {
        const t = setTimeout(() => {
          try {
            fn();
          } catch (e) {
            log('timer-error', { where: 'events', ...errorDetails(e) });
          }
        }, ms);
        return () => clearTimeout(t);
      },
      botDelayMs: 450,
      botGameLimit: BOT_GAME_LIMIT,
      live: new LiveSaves(null),
      ...opts,
    };
  }

  /** A random number in [0, 1) from crypto bytes (pairings, play/draw). */
  private random = (): number => {
    const b = this.opts.randomBytes(6);
    return (b[0]! * 2 ** 40 + b[1]! * 2 ** 32 + b[2]! * 2 ** 24 + b[3]! * 2 ** 16 + b[4]! * 2 ** 8 + b[5]!) / 2 ** 48;
  };

  private newCode(): string {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
      const b = this.opts.randomBytes(6);
      const code = 'D' + [...b].map((x) => letters[x % letters.length]).join('');
      if (!this.events.has(code)) return code;
    }
  }

  /** Why this player can't pay the entry, or null. */
  private async cannotPay(user: { id: string; name: string }): Promise<string | null> {
    const accounts = this.opts.accounts;
    if (!accounts) return null;
    const { shards } = await accounts.ensure(user);
    return shards < ECONOMY.eventEntry ? `A draft costs ${ECONOMY.eventEntry} Aether Shards to enter; you have ${shards}.` : null;
  }

  /** Makes an event and seats its creator (who must be able to pay the entry). */
  async create(user: { id: string; name: string; avatar?: string }, seats: { players: number; bots: number; set: DraftSetCode }, conn: EventConnection): Promise<{ code: string; seat: string } | { error: ErrorCode; message: string }> {
    const problem = seatsProblem(seats.players, seats.bots) ?? (await this.cannotPay(user));
    if (problem) return { error: 'event-rule', message: problem };
    const code = this.newCode();
    const ev = createEvent(code, seats, { name: user.name, userId: user.id, ...(user.avatar ? { avatar: user.avatar } : {}) });
    const seat = ev.seats[0]!.id;
    const hosted: Hosted = { id: [...this.opts.randomBytes(8)].map((x) => x.toString(16).padStart(2, '0')).join(''), ev, host: seat, conns: new Map([[seat, conn]]), games: new Map(), poolSaved: new Set(), entryPaid: new Set(), prizePaid: new Set(), balances: new Map() };
    this.events.set(code, hosted);
    this.broadcast(hosted);
    return { code, seat };
  }

  /** Joins an event (if you can pay the entry), or reconnects to your seat in it (loading it if a restart saved it). */
  async join(user: { id: string; name: string; avatar?: string }, code: string, conn: EventConnection): Promise<{ seat: string } | { error: ErrorCode; message: string }> {
    if (!this.events.has(code)) {
      const loaded = await this.load(code);
      if ('error' in loaded) return loaded;
    }
    let h = this.events.get(code);
    if (h && h.ev.phase === 'lobby' && !h.ev.seats.some((s) => s.userId === user.id)) {
      const problem = await this.cannotPay(user);
      if (problem) return { error: 'event-rule', message: problem };
      h = this.events.get(code);
    }
    if (!h) return { error: 'no-event', message: `There is no draft event ${code}.` };
    const mine = h.ev.seats.find((s) => s.userId === user.id);
    if (mine) {
      h.conns.set(mine.id, conn);
      this.broadcast(h);
      // Back in a game: send it again.
      for (const g of h.games.values()) if (Object.values(g.seats).includes(mine.id)) this.sendGame(h, g, []);
      return { seat: mine.id };
    }
    const seat = joinEvent(h.ev, { name: user.name, userId: user.id, ...(user.avatar ? { avatar: user.avatar } : {}) });
    if (!seat) return { error: 'event-full', message: h.ev.phase === 'lobby' ? `Event ${code} is full.` : `Event ${code} has already started.` };
    h.conns.set(seat.id, conn);
    this.broadcast(h);
    return { seat: seat.id };
  }

  /** A player's connection went away; their seat stays theirs. */
  detach(code: string, seat: string, conn: EventConnection): void {
    const h = this.events.get(code);
    if (!h || h.conns.get(seat) !== conn) return;
    h.conns.delete(seat);
    if (h.ev.phase === 'lobby') {
      const userId = h.ev.seats.find((s) => s.id === seat)?.userId;
      if (userId && seat !== h.host) leaveEvent(h.ev, userId);
    }
    if (h.conns.size === 0 && h.ev.phase === 'lobby') this.end(h);
    else this.broadcast(h);
  }

  leave(code: string, seat: string): string | null {
    const h = this.events.get(code);
    if (!h) return 'There is no such event.';
    if (h.ev.phase !== 'lobby') return 'The event has started; you keep your seat.';
    const userId = h.ev.seats.find((s) => s.id === seat)?.userId;
    h.conns.delete(seat);
    if (seat === h.host) {
      this.end(h);
      return null;
    }
    if (userId) leaveEvent(h.ev, userId);
    this.broadcast(h);
    return null;
  }

  private end(h: Hosted): void {
    h.endTimer?.();
    h.buildTimer?.();
    h.pickTimer?.();
    h.sideboardTimer?.();
    for (const g of h.games.values()) g.cancel?.();
    this.events.delete(h.ev.code);
    this.opts.live.removed(h.ev.code);
  }

  /** Saves an event past its lobby a moment from now (a new phase, or `now`: at once). */
  private save(h: Hosted, now = false): void {
    if (h.ev.phase === 'lobby' || this.events.get(h.ev.code) !== h) return;
    const phaseChanged = h.savedPhase !== h.ev.phase;
    h.savedPhase = h.ev.phase;
    h.changedAt = this.opts.now();
    this.opts.live.changed(h.ev.code, { kind: 'event', ref: `draft-${h.id}`, data: () => this.snapshot(h), summary: () => this.summary(h) }, now || phaseChanged);
  }

  /** An event in short, for its players' "Your games" (live.ts). */
  summary(h: Hosted): LiveSummary {
    const ev = h.ev;
    const waiting = new Set<string>();
    const players = ev.seats.filter((s) => !s.bot);
    // A pick to make, a deck to finish, or a decision in a game.
    if (ev.phase === 'drafting' && ev.draft) for (const s of players) if (ev.draft.packs[s.id] && !ev.draft.locked[s.id]) waiting.add(s.id);
    if (ev.phase === 'building') for (const s of players) if (!ev.ready[s.id]) waiting.add(s.id);
    for (const g of h.games.values()) {
      const seat = waitingOn(g.state) as Seat | null;
      if (seat) waiting.add(g.seats[seat]);
    }
    return {
      phase: ev.phase,
      seats: ev.seats.map((s) => ({ id: s.id, name: s.name, bot: s.bot, ...(s.userId ? { userId: s.userId } : {}) })),
      waitingOn: [...waiting],
      set: ev.set,
      round: ev.round,
      rounds: ev.rounds,
    };
  }

  /** The events past their lobby on this server that a player sits at. */
  running(userId: string): LiveListed[] {
    return [...this.events.values()]
      .filter((h) => h.ev.phase !== 'lobby' && h.ev.seats.some((s) => s.userId === userId))
      .map((h) => ({ code: h.ev.code, kind: 'event' as const, summary: this.summary(h), updatedAt: h.changedAt ?? this.opts.now() }));
  }

  private snapshot(h: Hosted): SavedEvent {
    return {
      v: 1,
      savedAt: this.opts.now(),
      ...(h.changedAt !== undefined ? { changedAt: h.changedAt } : {}),
      id: h.id,
      ev: h.ev,
      host: h.host,
      games: [...h.games.values()].map((g) => ({ match: g.match, seats: g.seats, state: packState(g.state), version: g.version, books: packBooks(g.books), lastSeq: g.lastSeq, number: g.number, bots: SEATS.filter((p) => g.bots[p]) })),
      poolSaved: [...h.poolSaved],
      entryPaid: [...h.entryPaid],
      prizePaid: [...h.prizePaid],
      balances: [...h.balances],
    };
  }

  /** An event saved before a restart, loaded once however many come back to it at once. */
  private load(code: string): Promise<Hosted | { error: ErrorCode; message: string }> {
    let p = this.loading.get(code);
    if (!p) {
      p = this.restore(code).finally(() => this.loading.delete(code));
      this.loading.set(code, p);
    }
    return p;
  }

  private async restore(code: string): Promise<Hosted | { error: ErrorCode; message: string }> {
    const r = await this.opts.live.claim(code);
    const meanwhile = this.events.get(code);
    if (meanwhile) return meanwhile;
    if (r === 'off' || r === 'missing' || (typeof r === 'object' && r.kind !== 'event')) return { error: 'no-event', message: `There is no draft event ${code}.` };
    if (r === 'held') return { error: 'moving', message: `Event ${code} is moving to the updated server. Try again in a minute.` };
    if (r === 'failed') return { error: 'moving', message: `Event ${code} could not be loaded. Try again in a moment.` };
    try {
      const saved = r.data as SavedEvent;
      if (saved.v !== 1 || saved.ev.code !== code) throw new Error('Unknown save.');
      const ev = saved.ev;
      // The clocks stopped while no server ran the event: they go on from where they were.
      const away = Math.max(0, this.opts.now() - saved.savedAt);
      if (ev.pickEndsAt !== null) ev.pickEndsAt += away;
      if (ev.buildEndsAt !== null) ev.buildEndsAt += away;
      for (const m of ev.matches) if (m.sideboardEndsAt) m.sideboardEndsAt += away;
      const h: Hosted = { id: saved.id, ev, host: saved.host, conns: new Map(), games: new Map(), poolSaved: new Set(saved.poolSaved), entryPaid: new Set(saved.entryPaid), prizePaid: new Set(saved.prizePaid), balances: new Map(saved.balances), savedPhase: ev.phase };
      const botSeed = this.opts.randomBytes(1)[0]!;
      for (const g of saved.games) {
        h.games.set(g.match, {
          match: g.match,
          seats: g.seats,
          state: unpackState(g.state),
          version: g.version,
          books: unpackBooks(g.books, this.opts.alias),
          lastSeq: g.lastSeq,
          bots: Object.fromEntries(g.bots.map((p) => [p, basicAi(botSeed + (p === 'P1' ? 0 : 1))])),
          number: g.number,
        });
      }
      this.events.set(code, h);
      // The clocks again, and anything waiting to happen.
      this.afterChange(h);
      // Loading it isn't a change of its own.
      h.changedAt = saved.changedAt ?? saved.savedAt;
      for (const g of h.games.values()) {
        const m = h.ev.matches.find((x) => x.id === g.match);
        if (m && botMatch(h.ev, m)) this.runBotGame(h, g);
        else this.botTurn(h, g);
      }
      log('event-restored', { event: code, phase: ev.phase, games: h.games.size });
      return h;
    } catch (e) {
      // Not loaded: its save stays as it was.
      const h = this.events.get(code);
      if (h) {
        for (const stop of [h.endTimer, h.buildTimer, h.pickTimer, h.sideboardTimer]) stop?.();
        for (const g of h.games.values()) g.cancel?.();
        this.events.delete(code);
      }
      this.opts.live.forget(code);
      log('event-restore-failed', { event: code, ...errorDetails(e) });
      return { error: 'moving', message: `Event ${code} could not be loaded.` };
    }
  }

  /** Runs a change to the event's rules; a broken rule is reported to the player, not thrown. */
  private change(code: string, work: (h: Hosted) => DraftEvent): string | null {
    const h = this.events.get(code);
    if (!h) return 'There is no such event.';
    try {
      h.ev = work(h);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    this.afterChange(h);
    return null;
  }

  settings(code: string, seat: string, players: number, bots: number, set?: DraftSetCode): string | null {
    return this.change(code, (h) => {
      if (seat !== h.host) throw new Error('Only the player who made the event can change it.');
      if (h.starting) throw new Error('The draft is starting.');
      return changeSeats(h.ev, players, bots, set);
    });
  }

  /**
   * The host starts the draft: every player pays the entry first (nobody is
   * charged unless everyone can pay), then the packs are opened.
   */
  async start(code: string, seat: string): Promise<string | null> {
    const h = this.events.get(code);
    if (!h) return 'There is no such event.';
    if (seat !== h.host) return 'Only the player who made the event can start it.';
    if (h.ev.phase !== 'lobby' || h.starting) return 'The draft has already started.';
    const missing = h.ev.players - h.ev.seats.length;
    if (missing > 0) return `Waiting for ${missing} more player${missing === 1 ? '' : 's'} to join.`;
    const accounts = this.opts.accounts;
    const players = h.ev.seats.filter((s) => !s.bot && s.userId);
    const ref = `draft-${h.id}`;
    if (accounts) {
      h.starting = true;
      try {
        for (const s of players) {
          const { shards } = await accounts.ensure({ id: s.userId!, name: s.name });
          if (shards < ECONOMY.eventEntry) return `${s.name} needs ${ECONOMY.eventEntry} Aether Shards to enter (has ${shards}).`;
        }
        const charged: typeof players = [];
        try {
          for (const s of players) {
            const r = await accounts.applyShards(s.userId!, -ECONOMY.eventEntry, 'event_entry', ref);
            charged.push(s);
            h.entryPaid.add(s.id);
            h.balances.set(s.id, r.balance);
          }
        } catch {
          // Someone couldn't pay after all: give back what was taken.
          for (const s of charged) await this.refund(h, s.id, s.userId!);
          this.broadcast(h);
          return 'Not everyone could pay the entry, so the draft did not start. Nobody was charged.';
        }
      } finally {
        h.starting = false;
      }
    }
    if (this.events.get(code) !== h || h.ev.phase !== 'lobby') return 'The event was closed.';
    // Anyone who left while the entries were paid gets theirs back.
    for (const s of players) if (!h.ev.seats.some((x) => x.id === s.id)) await this.refund(h, s.id, s.userId!);
    return this.change(code, (x) => startDraft(x.ev, seedFromBytes(this.opts.randomBytes(16)), this.opts.now()));
  }

  /**
   * At startup: give back every draft entry whose event never finished and
   * can't be played any more: one that was lost (a server that stopped before
   * saving it) or whose save was dropped after days untouched. A saved event
   * keeps its entries: it goes on when its players come back. The refund's ref
   * ("draft-<event>-refund") makes it happen once.
   */
  async refundLostEntries(): Promise<number> {
    const accounts = this.opts.accounts;
    if (!accounts) return 0;
    const saved = await this.opts.live.eventRefs();
    // Which events are saved isn't known: nothing is refunded this time.
    if (!saved) return 0;
    let n = 0;
    for (const { userId, ref } of await accounts.unsettledEntries()) {
      if (saved.has(ref)) continue;
      try {
        const r = await accounts.applyShards(userId, ECONOMY.eventEntry, 'event_entry', `${ref}-refund`);
        if (r.applied) n++;
      } catch (e) {
        log('draft-entry-refund-failed', { ref, ...errorDetails(e) });
      }
    }
    if (n) log('draft-entries-refunded', { count: n });
    return n;
  }

  private async refund(h: Hosted, seat: string, userId: string): Promise<void> {
    if (!h.entryPaid.has(seat) || !this.opts.accounts) return;
    try {
      const r = await this.opts.accounts.applyShards(userId, ECONOMY.eventEntry, 'event_entry', `draft-${h.id}-refund`);
      h.entryPaid.delete(seat);
      h.balances.set(seat, r.balance);
    } catch {
      // Left on the ledger to fix by hand (admin adjustment); never charged twice.
    }
  }

  /** Pays each player their place's prize, once per event. */
  private async payPrizes(h: Hosted): Promise<void> {
    const accounts = this.opts.accounts;
    const places = placements(h.ev);
    if (!accounts || !places) return;
    for (const [i, seat] of places.entries()) {
      const s = h.ev.seats.find((x) => x.id === seat);
      const prize = ECONOMY.eventPrizes[i] ?? 0;
      if (!s || s.bot || !s.userId || !prize || h.prizePaid.has(seat)) continue;
      h.prizePaid.add(seat);
      try {
        const r = await accounts.applyShards(s.userId, prize, 'event_prize', `draft-${h.id}`);
        h.balances.set(seat, r.balance);
      } catch {
        h.prizePaid.delete(seat);
      }
    }
    this.broadcast(h);
  }

  select(code: string, seat: string, uid: string): string | null {
    return this.change(code, (h) => selectCard(h.ev, seat, uid));
  }

  pick(code: string, seat: string, uid: string): string | null {
    return this.change(code, (h) => pick(h.ev, seat, uid, this.opts.now()));
  }

  deck(code: string, seat: string, deck: LimitedDeck): string | null {
    return this.change(code, (h) => {
      if (h.ev.phase === 'playing' && [...h.games.values()].some((g) => Object.values(g.seats).includes(seat))) throw new Error('Wait until this game is over to change your deck.');
      return submitDeck(h.ev, seat, deck);
    });
  }

  ready(code: string, seat: string, ready: boolean): string | null {
    return this.change(code, (h) => setReady(h.ev, seat, ready, this.opts.now(), this.random));
  }

  /** Done sideboarding: the next game starts once both players are (or the clock runs out). */
  readyNext(code: string, seat: string): string | null {
    return this.change(code, (h) => readyForNextGame(h.ev, seat));
  }

  playDraw(code: string, seat: string, play: boolean): string | null {
    return this.change(code, (h) => {
      const m = currentMatch(h.ev, seat);
      if (!m) throw new Error('You have no match now.');
      return choosePlayDraw(h.ev, m.id, seat, play);
    });
  }

  /** What follows any change: save pools, keep the deckbuilding clock, start games, tell everyone. */
  private afterChange(h: Hosted): void {
    const ev = h.ev;
    if (ev.phase !== 'lobby' && ev.phase !== 'drafting') void this.savePools(h);
    // The pick clock: one timer for the current pick; a new pick replaces it.
    if (ev.phase === 'drafting' && ev.pickEndsAt !== null && h.pickTimerFor !== ev.pickClock) {
      h.pickTimer?.();
      h.pickTimerFor = ev.pickClock;
      h.pickTimer = this.opts.schedule(() => {
        h.pickTimer = undefined;
        this.change(ev.code, (x) => expirePicks(x.ev, this.opts.now()));
      }, Math.max(0, ev.pickEndsAt - this.opts.now()));
    }
    if ((ev.phase !== 'drafting' || ev.pickEndsAt === null) && h.pickTimer) {
      h.pickTimer();
      h.pickTimer = undefined;
      h.pickTimerFor = undefined;
    }
    if (ev.phase === 'building' && !h.buildTimer && ev.buildEndsAt) {
      h.buildTimer = this.opts.schedule(() => {
        h.buildTimer = undefined;
        this.change(ev.code, (x) => tick(x.ev, this.opts.now(), this.random));
      }, Math.max(0, ev.buildEndsAt - this.opts.now()));
    }
    if (ev.phase !== 'building' && h.buildTimer) {
      h.buildTimer();
      h.buildTimer = undefined;
    }
    // The sideboarding clock: one timer for the earliest window still open.
    const ends = ev.matches.map((m) => m.sideboardEndsAt ?? 0).filter((t) => t > 0);
    const next = ends.length ? Math.min(...ends) : null;
    if (next !== h.sideboardTimerFor) {
      h.sideboardTimer?.();
      h.sideboardTimer = undefined;
      h.sideboardTimerFor = next;
      if (next !== null) {
        h.sideboardTimer = this.opts.schedule(() => {
          h.sideboardTimer = undefined;
          h.sideboardTimerFor = null;
          // The timer firing means its deadline has come (a clock that lags must not reschedule it forever).
          this.change(ev.code, (x) => expireSideboarding(x.ev, Math.max(this.opts.now(), next)));
        }, Math.max(0, next - this.opts.now()));
      }
    }
    if (ev.phase === 'playing') for (const m of ev.matches) if (m.round === ev.round && nextGame(ev, m.id) && !h.games.has(m.id)) this.startGame(h, m);
    if (ev.phase === 'finished') {
      void this.payPrizes(h);
      h.endTimer ??= this.opts.schedule(() => this.events.get(ev.code) === h && this.end(h), 60 * 60_000);
    }
    this.save(h);
    this.broadcast(h);
  }

  /** Adds each player's drafted cards to their collection, once per event. */
  private async savePools(h: Hosted): Promise<void> {
    const accounts = this.opts.accounts;
    if (!accounts) return;
    for (const s of h.ev.seats) {
      if (s.bot || !s.userId || h.poolSaved.has(s.id)) continue;
      h.poolSaved.add(s.id);
      const counts = new Map<string, { id: string; finish: 'nonfoil' | 'foil' | 'surge'; count: number }>();
      for (const c of pool(h.ev, s.id)) {
        const key = `${c.card.id}|${c.finish}`;
        const e = counts.get(key) ?? { id: c.card.id, finish: c.finish, count: 0 };
        e.count++;
        counts.set(key, e);
      }
      try {
        // The account exists before cards are added (a brand-new player may not have loaded it yet).
        await accounts.ensure({ id: s.userId, name: s.name });
        await accounts.grantCards(s.userId, { kind: 'draft', ref: `draft-${h.id}-${s.id}`, cost: 0, cards: [...counts.values()] });
      } catch {
        // Try again after the next change.
        h.poolSaved.delete(s.id);
      }
    }
    this.broadcast(h);
  }

  private startGame(h: Hosted, m: EventMatch): void {
    const setup = gameSetup(h.ev, m.id, seedFromBytes(this.opts.randomBytes(16)));
    const seats = { P1: m.a, P2: m.b! } as Record<Seat, string>;
    const toGame = (x: string) => (x === seats.P1 ? 'P1' : 'P2');
    // Players order their simultaneous triggers; bots keep the order found.
    setup.players = setup.players.map((p) => ({ ...p, id: toGame(p.id), ordersTriggers: !h.ev.seats.find((s) => s.id === p.id)?.bot }));
    if (setup.firstPlayer) setup.firstPlayer = toGame(setup.firstPlayer);
    const created = createGame(setup);
    const isBot = (seat: string) => !!h.ev.seats.find((s) => s.id === seat)?.bot;
    const botSeed = this.opts.randomBytes(1)[0]!;
    const game: HostedGame = {
      match: m.id,
      seats,
      state: created.state,
      version: 0,
      books: { P1: new AliasBook(this.opts.alias), P2: new AliasBook(this.opts.alias) },
      lastSeq: { P1: 0, P2: 0 },
      bots: Object.fromEntries(SEATS.filter((p) => isBot(seats[p])).map((p) => [p, basicAi(botSeed + (p === 'P1' ? 0 : 1))])),
      number: m.games.length + 1,
    };
    h.games.set(m.id, game);
    if (botMatch(h.ev, m)) this.runBotGame(h, game);
    else {
      this.sendGame(h, game, created.events);
      this.botTurn(h, game);
    }
  }

  /** Two bots: play the whole game in chunks between other work. */
  private runBotGame(h: Hosted, g: HostedGame, played = 0): void {
    let n = 0;
    while (g.state.pending.kind !== 'gameOver' && n < BOT_GAME_CHUNK && played + n < this.opts.botGameLimit) {
      const s = g.state;
      if (!('player' in s.pending)) break;
      const bot = g.bots[s.pending.player as Seat]!;
      const r = botMove(s, bot, `event ${h.ev.code}`);
      if (!r) break;
      g.state = r.state;
      n++;
    }
    if (g.state.pending.kind === 'gameOver' || played + n >= this.opts.botGameLimit || n === 0) return this.finishGame(h, g);
    this.save(h);
    g.cancel = this.opts.schedule(() => this.runBotGame(h, g, played + n), 0);
  }

  /** In a game with a player: the bot acts after a short pause, one action at a time. */
  private botTurn(h: Hosted, g: HostedGame): void {
    g.cancel?.();
    const s = g.state;
    if (s.pending.kind === 'gameOver') return this.finishGame(h, g);
    const who = 'player' in s.pending ? (s.pending.player as Seat) : null;
    const bot = who ? g.bots[who] : undefined;
    if (!bot) return;
    g.cancel = this.opts.schedule(() => {
      const r = botMove(g.state, bot, `event ${h.ev.code}`);
      if (!r) return;
      g.state = r.state;
      g.version++;
      this.sendGame(h, g, r.events);
      this.save(h);
      this.botTurn(h, g);
    }, this.opts.botDelayMs);
  }

  /** A player's moves in their event game, all or nothing, like an online room. */
  act(code: string, seat: string, seq: number, version: number, actions: Action[]): { code: ErrorCode; message: string } | null {
    const h = this.events.get(code);
    if (!h) return { code: 'no-event', message: 'There is no such event.' };
    const g = [...h.games.values()].find((x) => Object.values(x.seats).includes(seat));
    if (!g) return { code: 'not-started', message: 'You have no game in progress.' };
    const me: Seat = g.seats.P1 === seat ? 'P1' : 'P2';
    if (g.state.pending.kind === 'gameOver') return { code: 'game-over', message: 'The game is over.' };
    if (seq <= g.lastSeq[me]) return { code: 'duplicate', message: `Action ${seq} was already received.` };
    if (version !== g.version) return { code: 'stale', message: `That action was for version ${version}; the game is at version ${g.version}.` };
    if (actions.some((a) => a.player !== me)) return { code: 'wrong-player', message: `You play as ${me}.` };
    let state = g.state;
    const events: GameEvent[] = [];
    for (const action of actions) {
      const pending = state.pending;
      if (action.type !== 'Concede' && (!('player' in pending) || pending.player !== me)) return { code: 'not-your-decision', message: 'The game is waiting on the other player.' };
      const r = applyAction(state, resolveAction(action, g.books[me]));
      if (!r.ok) return { code: 'illegal', message: r.error };
      state = r.state;
      events.push(...r.events);
    }
    g.state = state;
    g.version++;
    g.lastSeq[me] = seq;
    this.sendGame(h, g, events);
    this.save(h);
    if (state.pending.kind === 'gameOver') this.finishGame(h, g);
    else this.botTurn(h, g);
    return null;
  }

  /** A game ended: record it in the match and move the event on. */
  private finishGame(h: Hosted, g: HostedGame): void {
    g.cancel?.();
    if (h.games.get(g.match) !== g) return;
    h.games.delete(g.match);
    const winner = gameWinner(g.state);
    void this.payGameRewards(h, g, winner as Seat | null);
    this.change(h.ev.code, (x) => recordGame(x.ev, g.match, winner ? g.seats[winner as Seat] : null, this.random, this.opts.now()));
  }

  /** Draft games pay prizes, not match rewards, but count for quests and the first win (rewards.ts). */
  private async payGameRewards(h: Hosted, g: HostedGame, winner: Seat | null): Promise<void> {
    const accounts = this.opts.accounts;
    if (!accounts) return;
    for (const p of SEATS) {
      if (g.bots[p]) continue;
      const seat = h.ev.seats.find((s) => s.id === g.seats[p]);
      const player = g.state.players[p];
      if (!seat?.userId || !player || !eligible(g.state.turnNumber, 2, player.conceded)) continue;
      try {
        const paid = await rewardMatch(accounts, seat.userId, { ref: `event-${h.id}-${g.match}-${g.number}`, kind: 'draft', won: winner === p });
        if (paid.lines.length) h.conns.get(seat.id)?.send({ type: 'rewards', lines: paid.lines, balance: paid.balance });
      } catch {
        // Not paid this time; the game isn't replayed, so it stays unpaid.
      }
    }
  }

  /** Each player in the game gets their own update. */
  private sendGame(h: Hosted, g: HostedGame, events: readonly GameEvent[]): void {
    const names = { P1: this.nameOf(h, g.seats.P1), P2: this.nameOf(h, g.seats.P2) };
    const avatarOf = (seat: string) => h.ev.seats.find((s) => s.id === seat)?.avatar;
    const avatars = Object.fromEntries(SEATS.flatMap((p) => (avatarOf(g.seats[p]) ? [[p, avatarOf(g.seats[p])!]] : [])));
    for (const p of SEATS) {
      const update = playerUpdate(g.state, p, g.books[p], events);
      const conn = h.conns.get(g.seats[p]);
      if (!g.bots[p] && conn) conn.send({ type: 'update', version: g.version, seat: p, names, ackSeq: g.lastSeq[p], update, avatars, match: g.match, game: g.number });
    }
  }

  private nameOf(h: Hosted, seat: string): string {
    return h.ev.seats.find((s) => s.id === seat)?.name ?? seat;
  }

  /** Everyone's own view of the event. */
  private broadcast(h: Hosted): void {
    for (const [seat, conn] of h.conns) conn.send({ type: 'event', event: this.view(h, seat) });
  }

  view(h: Hosted, seat: string): EventView {
    const ev = h.ev;
    const draft = ev.draft;
    return {
      code: ev.code,
      size: ev.size,
      players: ev.players,
      bots: ev.size - ev.players,
      set: { code: ev.set, name: draftSet(ev.set)?.name ?? ev.set },
      phase: ev.phase,
      you: seat,
      host: h.host,
      seats: ev.seats.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar ?? null, bot: s.bot, connected: s.bot || h.conns.has(s.id), ready: !!ev.ready[s.id], picks: draft?.picks[s.id]?.length ?? 0 })),
      draft: eventDraftView(ev, seat),
      deck: ev.decks[seat] ?? null,
      buildEndsAt: ev.buildEndsAt,
      pickEndsAt: ev.pickEndsAt,
      selected: ev.selected[seat] ?? null,
      serverNow: this.opts.now(),
      rounds: ev.rounds,
      round: ev.round,
      matches: ev.matches.map((m) => ({ id: m.id, round: m.round, stage: m.stage, winner: m.winner, a: m.a, b: m.b, games: m.games, chooser: m.done ? null : m.nextFirst ? null : m.chooser, nextFirst: m.nextFirst, done: m.done, live: h.games.has(m.id), sideboardEndsAt: m.sideboardEndsAt ?? null, readyNext: m.readyNext ?? [] })),
      standings: eventStandings(ev).map((s) => ({ player: s.player, points: s.points, wins: s.wins, losses: s.losses, draws: s.draws })),
      poolSaved: h.poolSaved.has(seat),
      entry: ECONOMY.eventEntry,
      prizes: [...ECONOMY.eventPrizes],
      entryPaid: h.entryPaid.has(seat),
      prizePaid: h.prizePaid.has(seat),
      places: placements(ev),
      balance: h.balances.get(seat) ?? null,
    };
  }
}
