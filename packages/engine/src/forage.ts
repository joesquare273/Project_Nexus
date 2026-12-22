// Forage (rule 701.61): "To forage, exile three cards from your graveyard or sacrifice a Food."

import { subtypesOf } from './characteristics.ts';
import { battlefield, moveCard, player, sacrifice, type Ctx } from './state.ts';
import type { GameState, InstanceId, PlayerId } from './types.ts';

/** How many graveyard cards foraging exiles. */
export const FORAGE_EXILE = 3;

/** Foods a player could sacrifice to forage (`except`: a card that can't pay, such as the spell being cast). */
export function forageFoods(s: GameState, playerId: PlayerId, except?: InstanceId): InstanceId[] {
  return battlefield(s).filter((c) => c.controller === playerId && !c.phasedOut && c.id !== except && subtypesOf(s, c).includes('Food')).map((c) => c.id);
}

/** Cards a player could exile from their graveyard to forage. */
export function forageGraveyard(s: GameState, playerId: PlayerId, except?: InstanceId): InstanceId[] {
  return player(s, playerId).graveyard.filter((id) => id !== except);
}

export function canForage(s: GameState, playerId: PlayerId, except?: InstanceId): boolean {
  return forageFoods(s, playerId, except).length > 0 || forageGraveyard(s, playerId, except).length >= FORAGE_EXILE;
}

/**
 * The ways listed in legal actions: each Food, then the first three graveyard cards (any three may be chosen
 * instead: the graveyard is the action's `costPool`).
 */
export function forageWays(s: GameState, playerId: PlayerId, except?: InstanceId): InstanceId[][] {
  const yard = forageGraveyard(s, playerId, except);
  return [...forageFoods(s, playerId, except).map((id) => [id]), ...(yard.length >= FORAGE_EXILE ? [yard.slice(0, FORAGE_EXILE)] : [])];
}

/** Why these cards don't forage: one Food you control, or three different cards from your graveyard. */
export function forageProblem(s: GameState, playerId: PlayerId, cards: readonly InstanceId[], except?: InstanceId): string | undefined {
  if (cards.length === 1 && forageFoods(s, playerId, except).includes(cards[0]!)) return undefined;
  const yard = forageGraveyard(s, playerId, except);
  if (cards.length === FORAGE_EXILE && new Set(cards).size === FORAGE_EXILE && cards.every((id) => yard.includes(id))) return undefined;
  return 'To forage, sacrifice a Food you control or exile three cards from your graveyard.';
}

/** Forage with these cards (already checked): sacrifice the Food or exile the three cards, then "whenever you forage". */
export function payForage(ctx: Ctx, playerId: PlayerId, cards: readonly InstanceId[]): void {
  const s = ctx.s;
  if (cards.length === 1 && s.cards[cards[0]!]?.zone === 'battlefield') {
    sacrifice(ctx, cards[0]!);
    ctx.ev.push({ type: 'Foraged', player: playerId, sacrificed: cards[0]! });
    return;
  }
  for (const id of cards) moveCard(ctx, id, 'exile');
  ctx.ev.push({ type: 'Foraged', player: playerId, exiled: [...cards] });
}
