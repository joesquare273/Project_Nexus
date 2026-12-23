// Read-only queries on one state (the legal actions, a computer player's decision) ask for the same cards' current
// definitions and characteristics thousands of times; working them out through the layers is most of a game's time.
// While `readOnly(s, fn)` runs, those answers are kept for `s` and dropped when it returns.
//
// Nothing may change `s` while `fn` runs. The engine never changes a state it has handed out (each action works on a
// clone, and the purity tests check it), so a decision or the legal actions can read it freely; a clone made inside
// `fn` is another object and isn't cached. With NEXUS_VERIFY_QUERY_CACHE=1, every cached answer is worked out again
// and compared, and the state is checked unchanged when `fn` returns.
import type { CardDefinition, CardInstance, GameState } from './types.ts';

interface Scope {
  state: GameState;
  definitions: Map<CardInstance, CardDefinition>;
  characteristics: Map<CardInstance, unknown>;
}

let scope: Scope | undefined;

/** Checks every cached answer and that the state is unchanged (slow; for test runs). */
export const VERIFY_QUERY_CACHE = typeof process !== 'undefined' && process.env?.NEXUS_VERIFY_QUERY_CACHE === '1';

/** Runs `fn`, keeping card definitions and characteristics of `s` while it runs. `fn` must not change `s`. */
export function readOnly<T>(s: GameState, fn: () => T): T {
  if (scope?.state === s) return fn();
  const outer = scope;
  scope = { state: s, definitions: new Map(), characteristics: new Map() };
  const before = VERIFY_QUERY_CACHE ? JSON.stringify(s) : '';
  try {
    return fn();
  } finally {
    scope = outer;
    if (VERIFY_QUERY_CACHE && JSON.stringify(s) !== before) throw new Error('A read-only query changed the game state.');
  }
}

/** The kept answer for this card in `s`, or a new one (kept while a read-only query on `s` runs). */
export function cachedDefinition(s: GameState, c: CardInstance, compute: () => CardDefinition): CardDefinition {
  if (scope?.state !== s) return compute();
  const cache = scope.definitions;
  const hit = cache.get(c);
  if (hit) {
    if (VERIFY_QUERY_CACHE) verifySame(hit, compute(), 'definition', c);
    return hit;
  }
  const out = compute();
  cache.set(c, out);
  return out;
}

/** As `cachedDefinition`, for a card's characteristics (power, toughness, keywords and the rest). */
export function cachedCharacteristics<T>(s: GameState, c: CardInstance, compute: () => T): T {
  if (scope?.state !== s) return compute();
  const cache = scope.characteristics;
  const hit = cache.get(c) as T | undefined;
  if (hit) {
    if (VERIFY_QUERY_CACHE) verifySame(hit, compute(), 'characteristics', c);
    return hit;
  }
  const out = compute();
  cache.set(c, out);
  return out;
}

function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => (v instanceof Set ? [...v].sort() : v));
}

function verifySame(kept: unknown, fresh: unknown, what: string, c: CardInstance): void {
  if (stable(kept) !== stable(fresh)) throw new Error(`Stale cached ${what} for ${c.id} (${c.defId}): ${stable(kept)} vs ${stable(fresh)}`);
}
