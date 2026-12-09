// Mulligans (rule 103.5), London style. In rounds: the starting player
// declares whether they'll take a mulligan, then each other player still
// deciding in turn order. Once everyone has declared, all players who chose
// to mulligan do so at the same time: each shuffles their hand away, draws a
// new seven, then puts one card on the bottom of their library for each
// mulligan they've taken. Players who keep are done; the others declare again,
// round after round, until no one takes a mulligan. In a multiplayer game the
// first mulligan is free (rule 103.5c).

import { shuffleInPlace } from './rng.ts';
import { aliveFromActive, drawCards, moveCard, nextAlive, reject, type Ctx } from './state.ts';
import { enterStep } from './turn.ts';
import type { GameState, InstanceId, PlayerId } from './types.ts';

/** How many mulligans don't cost a card: one in multiplayer games (rule 103.5c). */
export function freeMulligans(s: GameState): number {
  return s.turnOrder.length > 2 ? 1 : 0;
}

/** Cards to put on the bottom after a player's `taken`th mulligan (counting every mulligan so far). */
export function cardsToBottom(s: GameState, taken: number): number {
  return Math.max(0, taken - freeMulligans(s));
}

/** The first round: the starting player declares first, then the others in turn order. */
export function startMulligans(ctx: Ctx): void {
  const [first, ...rest] = aliveFromActive(ctx.s);
  ctx.s.pending = { kind: 'mulligan', player: first!, taken: 0, queue: rest, takenBy: {}, mulliganing: [] };
}

/** The Mulligan action: declare keep or mulligan for this round. */
export function mulligan(ctx: Ctx, playerId: PlayerId, keep: boolean): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'mulligan' || pending.player !== playerId) reject('You are not deciding on your opening hand.');
  const takenBy = { ...pending.takenBy, [playerId]: pending.taken };
  const mulliganing = [...(pending.mulliganing ?? [])];
  if (keep) ctx.ev.push({ type: 'HandKept', player: playerId, taken: pending.taken });
  else {
    // A player can mulligan until their opening hand would be zero cards (rule 103.5).
    if (cardsToBottom(s, pending.taken + 1) > s.format.startingHandSize) reject('You can’t mulligan any further; keep this hand.');
    mulliganing.push(playerId);
    ctx.ev.push({ type: 'MulliganDeclared', player: playerId });
  }
  nextDeclaration(ctx, pending.queue, takenBy, mulliganing);
}

/** The next player still to declare this round; once all have, the mulligans happen together. */
function nextDeclaration(ctx: Ctx, queue: PlayerId[], takenBy: Record<PlayerId, number>, mulliganing: PlayerId[]): void {
  const s = ctx.s;
  const [next, ...rest] = queue.filter((id) => !s.players[id]!.eliminated);
  if (next) {
    s.pending = { kind: 'mulligan', player: next, taken: takenBy[next] ?? 0, queue: rest, takenBy, mulliganing };
    return;
  }
  const taking = mulliganing.filter((id) => !s.players[id]!.eliminated);
  if (taking.length === 0) {
    beginFirstTurn(ctx);
    return;
  }
  // All at once: everyone shuffles their hand away, then everyone draws a new hand.
  for (const pid of taking) {
    const p = s.players[pid]!;
    for (const id of [...p.hand]) moveCard(ctx, id, 'library');
    shuffleInPlace(s, p.library);
    ctx.ev.push({ type: 'LibraryShuffled', player: pid });
  }
  const after = { ...takenBy };
  for (const pid of taking) {
    after[pid] = (after[pid] ?? 0) + 1;
    ctx.ev.push({ type: 'Mulliganed', player: pid, taken: after[pid]! });
    drawCards(ctx, pid, s.format.startingHandSize);
  }
  nextBottoming(ctx, taking, after, taking);
}

/** Each player who just mulliganed puts cards on the bottom; then those players declare again. */
function nextBottoming(ctx: Ctx, queue: PlayerId[], takenBy: Record<PlayerId, number>, nextRound: PlayerId[]): void {
  const s = ctx.s;
  for (let i = 0; i < queue.length; i++) {
    const pid = queue[i]!;
    if (s.players[pid]!.eliminated) continue;
    const count = Math.min(s.players[pid]!.hand.length, cardsToBottom(s, takenBy[pid] ?? 0));
    if (count === 0) continue;
    s.pending = { kind: 'bottomCards', player: pid, count, queue: queue.slice(i + 1), takenBy, nextRound };
    return;
  }
  // The players who mulliganed decide again, the first in turn order from the starting player first.
  const order = aliveFromActive(s).filter((id) => nextRound.includes(id));
  nextDeclaration(ctx, order, takenBy, []);
}

/** The BottomCards action: these cards go to the bottom, in the order given. */
export function bottomCards(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'bottomCards' || pending.player !== playerId) reject('You are not choosing cards to bottom.');
  const hand = s.players[playerId]!.hand;
  if (new Set(cards).size !== cards.length || cards.some((id) => !hand.includes(id))) {
    reject('Choose different cards from your hand.');
  }
  if (cards.length !== pending.count) reject(`Put exactly ${pending.count} card(s) on the bottom.`);
  for (const id of cards) moveCard(ctx, id, 'library');
  ctx.ev.push({ type: 'CardsBottomed', player: playerId, count: cards.length });
  nextBottoming(ctx, pending.queue, pending.takenBy ?? { [playerId]: 0 }, pending.nextRound ?? []);
}

/** Starts turn 1. Called once every opening hand is settled. */
export function beginFirstTurn(ctx: Ctx): void {
  const s = ctx.s;
  // Opening hands are drawn before the game's first turn; they don't count as draws "this turn".
  for (const pid of s.turnOrder) s.players[pid]!.cardsDrawnThisTurn = 0;
  s.players[s.activePlayer]!.turnsTaken = 1;
  ctx.ev.push({ type: 'TurnChanged', activePlayer: s.activePlayer, turnNumber: 1 });
  enterStep(ctx, 'untap');
}

/** True while players are still settling opening hands. */
export function isMulliganing(s: GameState): boolean {
  return s.pending.kind === 'mulligan' || s.pending.kind === 'bottomCards';
}

/**
 * Keeps the mulligan phase consistent after someone leaves the game (they
 * can concede while others decide): skip a player who left, and if the
 * starting player left, the next player in turn order goes first.
 */
export function repairMulligans(ctx: Ctx): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'mulligan' && pending.kind !== 'bottomCards') return;
  if (s.players[s.activePlayer]!.eliminated) s.activePlayer = nextAlive(s, s.activePlayer);
  if (!s.players[pending.player]!.eliminated) return;
  if (pending.kind === 'mulligan') nextDeclaration(ctx, pending.queue, pending.takenBy ?? {}, pending.mulliganing ?? []);
  else nextBottoming(ctx, pending.queue, pending.takenBy ?? {}, pending.nextRound ?? []);
}
