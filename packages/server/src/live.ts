// Saving running games and draft events, so a server restart (a deploy, or
// Render waking from sleep) doesn't lose them (docs/decisions.md, 2026-12-11).
//
// - Each Commander or 60-card table that has started, and each draft event
//   past its lobby, is saved a moment after it changes (changes in between are
//   saved together), right away at a few turning points, and all of them as
//   the server shuts down.
// - A server that starts loads one when a player comes back to its code
//   (reconnecting after the restart does that on its own).
// - During a deploy the old and the new server run side by side for a while,
//   so each save is held by the server running it until its hold runs out; the
//   running server renews it and lets go as it shuts down. The new server
//   waits a little for the old one to let go before giving up on a load.
// - Saves are deleted when their table or event ends, and dropped after three
//   days untouched.
//
// - Each save also names the accounts seated at it and carries a short
//   summary (phase, seat names, turn or round, whom it waits on), so a
//   player's running games can be listed ("Your games" on the Home page)
//   without loading them.
//
// Only the server reads or writes them (supabase/migrations/20261211120000_live_sessions.sql,
// 20261211180000_live_session_players.sql).

import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AliasBook, type GameState, type SavedAliasBook } from '@nexus/engine';
import { CARD_DEFS } from '@nexus/cards';
import { draftSet } from '@nexus/cards/draft';
import { errorDetails, log } from './log.ts';
import type { RunningGame, TableFormat } from './protocol.ts';

export type LiveKind = 'event' | 'table';

/**
 * A running table or draft event in short, for its players' "Your games"
 * list: nothing hidden (no cards), and the accounts only to know who sits
 * where (they never go to a browser).
 */
export interface LiveSummary {
  /** The table's or the event's phase. */
  phase: string;
  /** Each seat: its id, name, whether a bot plays it, and its player's account. */
  seats: { id: string; name: string; bot: boolean; userId?: string }[];
  /** The seats it waits on: a decision in a game, or a deck to finish in a draft's deckbuilding. */
  waitingOn: string[];
  /** Tables: the format, and the game's turn. */
  format?: TableFormat;
  turn?: number;
  /** Draft events: the set, and the round being played. */
  set?: string;
  round?: number;
  rounds?: number;
}

export interface LiveSave {
  code: string;
  kind: LiveKind;
  /** The ledger reference of a draft event ("draft-<id>"), so its entries aren't refunded while it can still be played. */
  ref: string;
  data: unknown;
  /** The accounts seated at it. */
  players: string[];
  summary: LiveSummary;
}

/** A save as listed for one of its players. */
export interface LiveListed {
  code: string;
  kind: LiveKind;
  summary: LiveSummary;
  /** When it last changed (ms since the epoch). */
  updatedAt: number;
}

/** A load: the save, `held` (another server still runs it), or `missing`. */
export type ClaimResult = { kind: LiveKind; data: unknown } | 'held' | 'missing';

/** Where saves are kept: Supabase, or memory in tests. Every write names the server (`owner`) making it. */
export interface LiveStore {
  /** Saves one for `owner`, unless another server holds it; true if saved. */
  save(save: LiveSave, owner: string, leaseMs: number): Promise<boolean>;
  /** Takes one over for `owner` (nobody else holds it). */
  claim(code: string, owner: string, leaseMs: number): Promise<ClaimResult>;
  /** Deletes one (unless another server holds it). */
  remove(code: string, owner: string): Promise<void>;
  /** Keeps `owner`'s hold on everything it holds. */
  renew(owner: string, leaseMs: number): Promise<void>;
  /** Lets go of everything `owner` holds. */
  release(owner: string): Promise<void>;
  /** The draft events saved (their ledger references). */
  eventRefs(): Promise<string[]>;
  /** The saves one account is seated at. */
  listFor(userId: string): Promise<LiveListed[]>;
  /** Drops saves nobody holds that haven't changed since `before`; how many. */
  expire(before: Date): Promise<number>;
}

/** The real store: Supabase, with the service role key (server only). */
export class SupabaseLiveStore implements LiveStore {
  private readonly db: SupabaseClient;
  constructor(url: string, serviceRoleKey: string) {
    this.db = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  async save(save: LiveSave, owner: string, leaseMs: number): Promise<boolean> {
    const { data, error } = await this.db.rpc('save_live_session', {
      p_code: save.code,
      p_kind: save.kind,
      p_ref: save.ref,
      p_data: save.data,
      p_owner: owner,
      p_lease_seconds: Math.ceil(leaseMs / 1000),
      p_players: save.players,
      p_summary: save.summary,
    });
    if (error) throw new Error(`Could not save ${save.code}: ${error.message}`);
    return data === true;
  }
  async claim(code: string, owner: string, leaseMs: number): Promise<ClaimResult> {
    const { data, error } = await this.db.rpc('claim_live_session', { p_code: code, p_owner: owner, p_lease_seconds: Math.ceil(leaseMs / 1000) });
    if (error) throw new Error(`Could not load ${code}: ${error.message}`);
    const row = (data as { kind: LiveKind | null; data: unknown; held: boolean }[] | null)?.[0];
    if (!row) return 'missing';
    return row.held ? 'held' : { kind: row.kind!, data: row.data };
  }
  async remove(code: string, owner: string): Promise<void> {
    const { error } = await this.db.rpc('remove_live_session', { p_code: code, p_owner: owner });
    if (error) throw new Error(`Could not delete the save of ${code}: ${error.message}`);
  }
  async renew(owner: string, leaseMs: number): Promise<void> {
    const { error } = await this.db.rpc('renew_live_sessions', { p_owner: owner, p_lease_seconds: Math.ceil(leaseMs / 1000) });
    if (error) throw new Error(`Could not renew the saves: ${error.message}`);
  }
  async release(owner: string): Promise<void> {
    const { error } = await this.db.rpc('release_live_sessions', { p_owner: owner });
    if (error) throw new Error(`Could not let go of the saves: ${error.message}`);
  }
  async eventRefs(): Promise<string[]> {
    const { data, error } = await this.db.from('live_sessions').select('ref').eq('kind', 'event');
    if (error) throw new Error(`Could not read the saved events: ${error.message}`);
    return (data ?? []).map((r: { ref: string }) => r.ref);
  }
  async listFor(userId: string): Promise<LiveListed[]> {
    const { data, error } = await this.db.from('live_sessions').select('code, kind, summary, updated_at').contains('players', [userId]);
    if (error) throw new Error(`Could not list the saved games: ${error.message}`);
    return (data ?? []).map((r: { code: string; kind: LiveKind; summary: LiveSummary; updated_at: string }) => ({ code: r.code, kind: r.kind, summary: r.summary, updatedAt: Date.parse(r.updated_at) }));
  }
  async expire(before: Date): Promise<number> {
    const { data, error } = await this.db.rpc('expire_live_sessions', { p_before: before.toISOString() });
    if (error) throw new Error(`Could not drop old saves: ${error.message}`);
    return Number(data ?? 0);
  }
}

/** Saves from the environment (the same Supabase project as the accounts), or null without one. */
export function liveStoreFromEnv(env: NodeJS.ProcessEnv = process.env): LiveStore | null {
  const url = env['SUPABASE_URL'];
  const key = env['SUPABASE_SERVICE_ROLE_KEY'];
  return url && key ? new SupabaseLiveStore(url, key) : null;
}

interface MemoryRow extends LiveSave {
  owner: string | null;
  leaseUntil: number;
  updatedAt: number;
}

/**
 * Saves in memory, with the same rules as the database (holds, leases). For
 * tests: two Lobbies sharing one are two servers, one after the other or side
 * by side. Data goes through JSON, as it would to the database.
 */
export class MemoryLiveStore implements LiveStore {
  readonly rows = new Map<string, MemoryRow>();
  now: () => number;
  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }
  private free(row: MemoryRow, owner: string): boolean {
    return row.owner === null || row.owner === owner || row.leaseUntil < this.now();
  }
  async save(save: LiveSave, owner: string, leaseMs: number): Promise<boolean> {
    const row = this.rows.get(save.code);
    if (row && !this.free(row, owner)) return false;
    this.rows.set(save.code, { ...JSON.parse(JSON.stringify(save)), owner, leaseUntil: this.now() + leaseMs, updatedAt: this.now() });
    return true;
  }
  async claim(code: string, owner: string, leaseMs: number): Promise<ClaimResult> {
    const row = this.rows.get(code);
    if (!row) return 'missing';
    if (!this.free(row, owner)) return 'held';
    row.owner = owner;
    row.leaseUntil = this.now() + leaseMs;
    return { kind: row.kind, data: JSON.parse(JSON.stringify(row.data)) };
  }
  async remove(code: string, owner: string): Promise<void> {
    const row = this.rows.get(code);
    if (row && this.free(row, owner)) this.rows.delete(code);
  }
  async renew(owner: string, leaseMs: number): Promise<void> {
    for (const row of this.rows.values()) if (row.owner === owner) row.leaseUntil = this.now() + leaseMs;
  }
  async release(owner: string): Promise<void> {
    for (const row of this.rows.values()) if (row.owner === owner) row.owner = null;
  }
  async eventRefs(): Promise<string[]> {
    return [...this.rows.values()].filter((r) => r.kind === 'event').map((r) => r.ref);
  }
  async listFor(userId: string): Promise<LiveListed[]> {
    return [...this.rows.values()].filter((r) => r.players.includes(userId)).map((r) => ({ code: r.code, kind: r.kind, summary: JSON.parse(JSON.stringify(r.summary)), updatedAt: r.updatedAt }));
  }
  async expire(before: Date): Promise<number> {
    let n = 0;
    for (const [code, row] of this.rows) {
      if (row.updatedAt < before.getTime() && (row.owner === null || row.leaseUntil < this.now())) {
        this.rows.delete(code);
        n++;
      }
    }
    return n;
  }
}

export interface LiveOptions {
  /** This server's name on its saves (random by default). */
  owner?: string;
  /** How long after a change it's saved (changes in between are saved together). */
  delayMs?: number;
  /** How long a hold lasts after it was last renewed. */
  leaseMs?: number;
  /** How long a load waits for another server to let go before giving up. */
  claimWaitMs?: number;
  /** Saves untouched this long are dropped. */
  maxAgeMs?: number;
  /** The clock (tests move it). */
  now?: () => number;
  /** Runs `fn` after `ms`; returns a function that cancels it. */
  schedule?: (fn: () => void, ms: number) => () => void;
  /** Waits `ms` (between tries to load a save another server still holds). */
  sleep?: (ms: number) => Promise<void>;
}

/** Something a server runs that is saved: how to save it as it is now. */
export interface LiveItem {
  kind: LiveKind;
  ref: string;
  /** What is saved. */
  data: () => unknown;
  /** Its summary for its players' list. */
  summary: () => LiveSummary;
}

interface Tracked extends LiveItem {
  cancel?: () => void;
}

/** The server's side of the saves: what to save when, holds and their renewal, loading, shutting down. */
export class LiveSaves {
  readonly owner: string;
  private readonly store: LiveStore | null;
  private readonly delayMs: number;
  private readonly leaseMs: number;
  private readonly claimWaitMs: number;
  private readonly maxAgeMs: number;
  private readonly now: () => number;
  private readonly schedule: (fn: () => void, ms: number) => () => void;
  private readonly sleep: (ms: number) => Promise<void>;
  /** Everything this server runs that is saved: how to save it again. */
  private readonly tracked = new Map<string, Tracked>();
  /** Each save's writes, one after another. */
  private readonly chains = new Map<string, Promise<void>>();
  private closed = false;
  private renewer: ReturnType<typeof setInterval> | undefined;

  constructor(store: LiveStore | null, opts: LiveOptions = {}) {
    this.store = store;
    this.owner = opts.owner ?? randomUUID();
    this.delayMs = opts.delayMs ?? 3000;
    this.leaseMs = opts.leaseMs ?? 90_000;
    this.claimWaitMs = opts.claimWaitMs ?? 20_000;
    this.maxAgeMs = opts.maxAgeMs ?? 3 * 24 * 60 * 60_000;
    this.now = opts.now ?? (() => Date.now());
    this.schedule = opts.schedule ?? ((fn, ms) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    });
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    if (store) {
      // The holds are renewed well before they run out.
      this.renewer = setInterval(() => {
        if (this.tracked.size && !this.closed) void store.renew(this.owner, this.leaseMs).catch((e) => log('live-renew-failed', errorDetails(e)));
      }, Math.max(1000, Math.floor(this.leaseMs / 3)));
      this.renewer.unref?.();
    }
  }

  /** Whether games are saved on this server. */
  get enabled(): boolean {
    return !!this.store;
  }

  /** Whether this server is shutting down (it saves nothing more). */
  get closing(): boolean {
    return this.closed;
  }

  /** Something changed: it's saved after a moment (`now`: right away), as `item` gives it then. */
  changed(code: string, item: LiveItem, now = false): void {
    if (!this.store || this.closed) return;
    let t = this.tracked.get(code);
    if (!t) {
      t = { ...item };
      this.tracked.set(code, t);
    }
    Object.assign(t, { kind: item.kind, ref: item.ref, data: item.data, summary: item.summary });
    if (now) {
      t.cancel?.();
      t.cancel = undefined;
      void this.write(code);
    } else if (!t.cancel) {
      const mine = t;
      mine.cancel = this.schedule(() => {
        mine.cancel = undefined;
        if (this.tracked.get(code) === mine) void this.write(code);
      }, this.delayMs);
    }
  }

  /** It ended: its save is deleted. */
  removed(code: string): void {
    const t = this.tracked.get(code);
    if (!t || !this.store || this.closed) return;
    t.cancel?.();
    this.tracked.delete(code);
    const store = this.store;
    void this.queue(code, () => store.remove(code, this.owner).catch((e) => log('live-remove-failed', { code, ...errorDetails(e) })));
  }

  /** This server stops running it but leaves its save as it was (it couldn't be loaded): its hold runs out. */
  forget(code: string): void {
    this.tracked.get(code)?.cancel?.();
    this.tracked.delete(code);
  }

  /** Writes what's saved for `code` now (after any write already on its way). */
  private write(code: string): Promise<void> {
    return this.queue(code, async () => {
      const t = this.tracked.get(code);
      if (!t || !this.store) return;
      let data: unknown;
      let summary: LiveSummary;
      try {
        // A copy as it is now: nothing that changes later can slip into the write on its way.
        data = JSON.parse(JSON.stringify(t.data()));
        summary = JSON.parse(JSON.stringify(t.summary())) as LiveSummary;
      } catch (e) {
        return log('live-save-failed', { code, ...errorDetails(e) });
      }
      const players = [...new Set(summary.seats.flatMap((s) => (s.userId ? [s.userId] : [])))];
      try {
        if (!(await this.store.save({ code, kind: t.kind, ref: t.ref, data, players, summary }, this.owner, this.leaseMs))) log('live-save-held', { code });
      } catch (e) {
        log('live-save-failed', { code, ...errorDetails(e) });
      }
    });
  }

  private queue(code: string, op: () => Promise<void>): Promise<void> {
    const next = (this.chains.get(code) ?? Promise.resolve()).then(op);
    this.chains.set(code, next);
    void next.then(() => {
      if (this.chains.get(code) === next) this.chains.delete(code);
    });
    return next;
  }

  /**
   * Loads the save of `code` for this server to run. If another server still
   * holds it (the old one, during a deploy), tries again for a while.
   * `off`: nothing is saved on this server; `failed`: the database didn't answer.
   */
  async claim(code: string): Promise<ClaimResult | 'off' | 'failed'> {
    if (!this.store || this.closed) return 'off';
    const until = this.now() + this.claimWaitMs;
    for (;;) {
      let r: ClaimResult;
      try {
        r = await this.store.claim(code, this.owner, this.leaseMs);
      } catch (e) {
        log('live-load-failed', { code, ...errorDetails(e) });
        return 'failed';
      }
      if (r !== 'held' || this.now() >= until) return r;
      await this.sleep(1000);
    }
  }

  /** The draft events saved (their ledger references); null if they can't be read. */
  async eventRefs(): Promise<Set<string> | null> {
    if (!this.store) return new Set();
    try {
      return new Set(await this.store.eventRefs());
    } catch (e) {
      log('live-refs-failed', errorDetails(e));
      return null;
    }
  }

  /** The saves one account is seated at (none if they can't be read). */
  async listFor(userId: string): Promise<LiveListed[]> {
    if (!this.store) return [];
    try {
      return await this.store.listFor(userId);
    } catch (e) {
      log('live-list-failed', errorDetails(e));
      return [];
    }
  }

  /** Drops saves untouched for three days that no server holds (abandoned games and events). */
  async expire(): Promise<number> {
    if (!this.store) return 0;
    try {
      const n = await this.store.expire(new Date(this.now() - this.maxAgeMs));
      if (n) log('live-expired', { count: n });
      return n;
    } catch (e) {
      log('live-expire-failed', errorDetails(e));
      return 0;
    }
  }

  /** Shutting down: saves everything this server runs as it is now, lets go of it, and saves nothing more. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.renewer) clearInterval(this.renewer);
    if (!this.store) return;
    for (const t of this.tracked.values()) {
      t.cancel?.();
      t.cancel = undefined;
    }
    await Promise.all([...this.tracked.keys()].map((code) => this.write(code)));
    try {
      await this.store.release(this.owner);
    } catch (e) {
      log('live-release-failed', errorDetails(e));
    }
    log('live-closed', { saved: this.tracked.size });
  }
}

const LISTED_PHASES = ['drafting', 'building', 'playing', 'finished'] as const;

/**
 * One running table or event as its player `userId` sees it in "Your games":
 * the other seats' names, its phase, and whether it waits on them. Null if
 * they aren't seated at it (or it hasn't started).
 */
export function runningGame(listed: LiveListed, userId: string): RunningGame | null {
  const s = listed.summary;
  const you = s.seats?.find((x) => x.userId === userId);
  const phase = LISTED_PHASES.find((p) => p === s.phase);
  if (!you || !phase || (listed.kind === 'table' && (phase === 'drafting' || phase === 'building'))) return null;
  return {
    kind: listed.kind,
    code: listed.code,
    phase,
    others: s.seats.filter((x) => x !== you).map((x) => x.name),
    yourMove: phase !== 'finished' && (s.waitingOn ?? []).includes(you.id),
    ...(s.format ? { format: s.format } : {}),
    ...(s.turn !== undefined ? { turn: s.turn } : {}),
    ...(s.set ? { set: s.set, setName: draftSet(s.set)?.name ?? s.set.toUpperCase() } : {}),
    ...(s.round !== undefined && s.rounds !== undefined ? { round: s.round, rounds: s.rounds } : {}),
    updatedAt: listed.updatedAt,
  };
}

/** A game state as saved: without its card definitions (every server has them: CARD_DEFS). */
export type SavedState = Omit<GameState, 'cardDefs'>;

export function packState(state: GameState): SavedState {
  const { cardDefs: _defs, ...rest } = state;
  return rest;
}

export function unpackState(saved: SavedState): GameState {
  return { ...saved, cardDefs: CARD_DEFS } as GameState;
}

/** Each seat's aliases, saved. */
export function packBooks<S extends string>(books: Partial<Record<S, AliasBook>>): Partial<Record<S, SavedAliasBook>> {
  return Object.fromEntries(Object.entries(books).map(([seat, book]) => [seat, (book as AliasBook).toJSON()])) as Partial<Record<S, SavedAliasBook>>;
}

export function unpackBooks<S extends string>(saved: Partial<Record<S, SavedAliasBook>>, alias: () => string): Record<S, AliasBook> {
  return Object.fromEntries(Object.entries(saved).map(([seat, book]) => [seat, AliasBook.fromJSON(book as SavedAliasBook, alias)])) as Record<S, AliasBook>;
}
