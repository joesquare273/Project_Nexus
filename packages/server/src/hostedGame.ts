// One game hosted on the server for 2-4 seats (P1-P4), each a player or a
// bot: used by Commander tables (tables.ts). The server holds the only real
// GameState; every player gets their own redacted update after each change
// (engine/src/redact.ts) and sends back all-or-nothing batches of actions.
//
// Bots act one action at a time with a short pause while any player is at
// the table, so their turns unfold on the board; once only bots are left in
// the game they play it out in chunks.

import { decisionMaker, AliasBook, applyAction, createGame, getLegalActions, playerUpdate, resolveAction, type Action, type GameEvent, type GameSetup, type GameState, type SavedAliasBook } from '@nexus/engine';
import type { Bot } from '@nexus/bots';
import { errorDetails, log } from './log.ts';
import { packBooks, packState, unpackBooks, unpackState, type SavedState } from './live.ts';
import type { ErrorCode, Seat, ServerMessage } from './protocol.ts';

type Applied = { state: GameState; events: GameEvent[] };

/**
 * A bot's move, applied. If the bot throws or picks something the engine
 * rejects, the problem is logged and the first legal action the engine
 * accepts is played instead (passing first); if none works, the bot concedes,
 * so a game never stalls or takes the server down. `where` names the game in
 * the log. Null only if even conceding fails.
 */
export function botMove(state: GameState, bot: Bot, where: string): Applied | null {
  const player = 'player' in state.pending ? state.pending.player : undefined;
  const context = { where, player, pending: state.pending.kind, turn: state.turnNumber, step: state.step };
  const legal = getLegalActions(state);
  const attempt = (action: Action): Applied | string => {
    try {
      const r = applyAction(state, action);
      return r.ok ? r : r.error;
    } catch (e) {
      log('engine-error', { ...context, action: action.type, ...errorDetails(e) });
      return 'engine error';
    }
  };
  let chosen: Action | undefined;
  try {
    chosen = bot(state, legal);
  } catch (e) {
    log('bot-error', { ...context, ...errorDetails(e) });
  }
  if (chosen) {
    const r = attempt(chosen);
    if (typeof r !== 'string') return r;
    log('bot-illegal', { ...context, action: chosen.type, error: r });
  }
  const ordered = [...legal.filter((a) => a.type === 'PassPriority'), ...legal.filter((a) => a.type !== 'PassPriority')];
  for (const action of ordered.slice(0, 50)) {
    const r = attempt(action);
    if (typeof r !== 'string') {
      log('bot-fallback', { ...context, action: action.type });
      return r;
    }
  }
  if (player) {
    log('bot-stuck', { ...context, legal: legal.length });
    const r = attempt({ type: 'Concede', player });
    if (typeof r !== 'string') return r;
  }
  log('game-stuck', context);
  return null;
}

/** A hosted game as saved (live.ts): a server restart picks it up where it was. */
export interface SavedHostedGame {
  seats: Seat[];
  state: SavedState;
  version: number;
  books: Partial<Record<Seat, SavedAliasBook>>;
  lastSeq: Partial<Record<Seat, number>>;
  botOnlyActions: number;
  over: boolean;
}

export interface HostedGameOptions {
  /** A new game, or one saved before a restart. */
  setup: GameSetup | { saved: SavedHostedGame };
  names: Partial<Record<Seat, string>>;
  /** Players' Discord profile pictures, by seat. */
  avatars?: Partial<Record<Seat, string>>;
  bots: Partial<Record<Seat, Bot>>;
  alias: () => string;
  schedule: (fn: () => void, ms: number) => () => void;
  botDelayMs: number;
  /** Most actions bots may take with no player left before the game is called a draw. */
  botGameLimit: number;
  /** Sends a message to the player in `seat` (if they're connected). */
  send: (seat: Seat, message: ServerMessage) => void;
  /** Called once when the game ends. */
  onOver: (state: GameState) => void;
  /** Names the game in the server log ("table C1234"). */
  where?: string;
  /** Called after every change to the game (it's saved a moment later). */
  onChange?: () => void;
}

const CHUNK = 250;

/** The seat whose decision a game waits on (null once it's over). */
export function waitingOn(state: GameState): string | null {
  return state.pending.kind !== 'gameOver' && 'player' in state.pending ? decisionMaker(state, state.pending.player) : null;
}

export class HostedGame {
  readonly seats: Seat[];
  state: GameState;
  version = 0;
  private readonly books: Partial<Record<Seat, AliasBook>> = {};
  private readonly lastSeq: Partial<Record<Seat, number>> = {};
  private cancel: (() => void) | undefined;
  private over = false;
  private botOnlyActions = 0;

  private readonly opts: HostedGameOptions;

  constructor(opts: HostedGameOptions) {
    this.opts = opts;
    if ('saved' in opts.setup) {
      // Back after a restart: the same game, version and aliases; the bots go on.
      const saved = opts.setup.saved;
      this.state = unpackState(saved.state);
      this.seats = [...saved.seats];
      this.version = saved.version;
      Object.assign(this.books, unpackBooks(saved.books, opts.alias));
      Object.assign(this.lastSeq, saved.lastSeq);
      this.botOnlyActions = saved.botOnlyActions;
      this.over = saved.over;
      for (const s of this.seats) {
        this.books[s] ??= new AliasBook(opts.alias);
        this.lastSeq[s] ??= 0;
      }
      this.next();
      return;
    }
    const created = createGame(opts.setup);
    this.state = created.state;
    this.seats = opts.setup.players.map((p) => p.id as Seat);
    for (const s of this.seats) {
      this.books[s] = new AliasBook(opts.alias);
      this.lastSeq[s] = 0;
    }
    this.sendAll(created.events);
    this.next();
  }

  /** The game as saved (live.ts). */
  save(): SavedHostedGame {
    return { seats: [...this.seats], state: packState(this.state), version: this.version, books: packBooks(this.books), lastSeq: { ...this.lastSeq }, botOnlyActions: this.botOnlyActions, over: this.over };
  }

  /** The game's turn, and the seat whose decision it waits on (null once it's over). */
  status(): { turn: number; waitingOn: Seat | null } {
    return { turn: this.state.turnNumber, waitingOn: waitingOn(this.state) as Seat | null };
  }

  /** Seats still in the game that a player (not a bot) holds. */
  private playersIn(): Seat[] {
    return this.seats.filter((s) => !this.opts.bots[s] && !this.state.players[s]?.eliminated);
  }

  /** Sends the game to one player again (after they reconnect). */
  resend(seat: Seat): void {
    this.sendTo(seat, []);
  }

  stop(): void {
    this.cancel?.();
    this.cancel = undefined;
  }

  /** A player's batch of actions, all or nothing. */
  act(seat: Seat, seq: number, version: number, actions: Action[]): { code: ErrorCode; message: string } | null {
    if (this.state.pending.kind === 'gameOver') return { code: 'game-over', message: 'The game is over.' };
    if (seq <= (this.lastSeq[seat] ?? 0)) return { code: 'duplicate', message: `Action ${seq} was already received.` };
    if (version !== this.version) return { code: 'stale', message: `That action was for version ${version}; the game is at version ${this.version}.` };
    // You act as your seat, or for a player you control this turn (The Dominion Bracelet, rule 722); never concede for them.
    if (actions.some((a) => a.player !== seat && (a.type === 'Concede' || decisionMaker(this.state, a.player) !== seat))) return { code: 'wrong-player', message: `You play as ${seat}.` };
    let state = this.state;
    const events: GameEvent[] = [];
    for (const action of actions) {
      const pending = state.pending;
      if (action.type !== 'Concede' && (!('player' in pending) || pending.player !== action.player || decisionMaker(state, pending.player) !== seat)) return { code: 'not-your-decision', message: 'The game is waiting on another player.' };
      const r = applyAction(state, resolveAction(action, this.books[seat]!));
      if (!r.ok) return { code: 'illegal', message: r.error };
      state = r.state;
      events.push(...r.events);
    }
    this.state = state;
    this.version++;
    this.lastSeq[seat] = seq;
    this.sendAll(events);
    this.opts.onChange?.();
    this.next();
    return null;
  }

  /** What happens next: the game ends, a bot acts, or it waits on a player. */
  private next(): void {
    this.cancel?.();
    this.cancel = undefined;
    const s = this.state;
    if (s.pending.kind === 'gameOver') return this.finish();
    const who = 'player' in s.pending ? (decisionMaker(s, s.pending.player) as Seat) : null;
    const bot = who ? this.opts.bots[who] : undefined;
    if (!bot) return;
    // Only bots left: play on quickly in chunks (nobody is watching a turn unfold).
    const quick = this.playersIn().length === 0;
    this.cancel = this.opts.schedule(() => (quick ? this.botChunk() : this.botStep(bot)), quick ? 0 : this.opts.botDelayMs);
  }

  private botStep(bot: Bot): void {
    const r = botMove(this.state, bot, this.opts.where ?? 'table');
    if (!r) return;
    this.state = r.state;
    this.version++;
    this.sendAll(r.events);
    this.opts.onChange?.();
    this.next();
  }

  private botChunk(): void {
    const events: GameEvent[] = [];
    let n = 0;
    while (this.state.pending.kind !== 'gameOver' && n < CHUNK && this.botOnlyActions < this.opts.botGameLimit) {
      const s = this.state;
      const bot = 'player' in s.pending ? this.opts.bots[decisionMaker(s, s.pending.player) as Seat] : undefined;
      if (!bot) break;
      const r = botMove(s, bot, this.opts.where ?? 'table');
      if (!r) break;
      this.state = r.state;
      events.push(...r.events);
      n++;
      this.botOnlyActions++;
    }
    this.version++;
    this.sendAll(events);
    this.opts.onChange?.();
    if (this.botOnlyActions >= this.opts.botGameLimit || n === 0) return this.finish();
    this.next();
  }

  private finish(): void {
    this.stop();
    if (this.over) return;
    this.over = true;
    this.opts.onOver(this.state);
  }

  private sendAll(events: readonly GameEvent[]): void {
    for (const s of this.seats) this.sendTo(s, events);
  }

  private sendTo(seat: Seat, events: readonly GameEvent[]): void {
    if (this.opts.bots[seat]) return;
    // Every player's aliases follow every change, even while they're away.
    const update = playerUpdate(this.state, seat, this.books[seat]!, events);
    this.opts.send(seat, { type: 'update', version: this.version, seat, names: this.opts.names, ...(this.opts.avatars ? { avatars: this.opts.avatars } : {}), ackSeq: this.lastSeq[seat] ?? 0, update });
  }
}
