// Browsing the collection: which cards to show (owned, unowned or all) and in
// what order (collector number, mana value, name, or color in WUBRG order).
// Pure functions, so the binder and its tests share them.

import { finishLook, finishName, type BoosterCard, type Finish } from '@nexus/cards/boosters';
import type { CardFinish } from '@nexus/engine';
import { BLC_PRECONS, CARD_DEFS, CARD_IDS_BY_NAME, FIN_PRECONS, FRC_PRECONS, SCRYFALL_PRINTINGS, SOC_PRECONS, type PreconDeck } from '@nexus/cards';
import { manaValue, parseManaCost } from '@nexus/engine';
import { owned, type Collection } from './collection.ts';

export type Show = 'all' | 'owned' | 'unowned';
export type SortBy = 'number' | 'manaValue' | 'name' | 'color';

export const SORTS: { by: SortBy; label: string }[] = [
  { by: 'number', label: 'Collector number' },
  { by: 'manaValue', label: 'Mana value' },
  { by: 'name', label: 'Name (A-Z)' },
  { by: 'color', label: 'Color (WUBRG)' },
];

/** Sets in the collection; ones that aren't finished show greyed out as Coming soon. */
export type BinderSet = 'fin' | 'eoe' | 'fra' | 'sos' | 'blb';
export const SETS: { code: BinderSet; name: string; ready: boolean }[] = [
  { code: 'fin', name: 'Final Fantasy', ready: true },
  { code: 'eoe', name: 'Edge of Eternities', ready: true },
  // The main set (FRA) with its boosters, and the Multiverse Reforged precon (FRC).
  { code: 'fra', name: 'Reality Fracture', ready: true },
  // The main set (SOS) with its Mystical Archive, Special Guests and Collector Booster Commander cards.
  { code: 'sos', name: 'Secrets of Strixhaven', ready: true },
  // The main set (BLB) with its Booster Fun, Special Guests and Collector Booster Commander cards, and the four Commander decks (BLC).
  { code: 'blb', name: 'Bloomburrow', ready: true },
];

/** Every printing the game knows (precons, Starter Kits), shown like booster cards. */
export const PRINTING_CARDS: BoosterCard[] = Object.values(SCRYFALL_PRINTINGS)
  .filter((p) => p.scryfallId)
  .map((p) => ({ id: p.scryfallId!, name: p.name, set: p.set, number: p.number, rarity: 'common', typeLine: p.typeLine, colors: [], border: 'black', finishes: ['nonfoil'], layout: 'normal', images: [p.image] }));

/** A set's Commander precons' printings, once each. */
function preconCards(decks: readonly PreconDeck[]): BoosterCard[] {
  const byPrinting = new Map(PRINTING_CARDS.map((c) => [`${c.set}/${c.number}`, c]));
  const out = new Map<string, BoosterCard>();
  for (const deck of decks) {
    for (const k of [deck.commander, ...deck.cards]) {
      const c = byPrinting.get(`${k.set}/${k.number}`);
      if (c) out.set(c.id, c);
    }
  }
  return [...out.values()];
}

/** The four Final Fantasy Commander precons' printings, once each. */
export const PRECON_CARDS: BoosterCard[] = preconCards(FIN_PRECONS);
/** The Reality Fracture precon's printings, once each. */
export const FRC_PRECON_CARDS: BoosterCard[] = preconCards(FRC_PRECONS);
/** The five Secrets of Strixhaven Commander decks' printings, once each. */
export const SOC_PRECON_CARDS: BoosterCard[] = preconCards(SOC_PRECONS);
/** The four Bloomburrow Commander decks' printings, once each. */
export const BLC_PRECON_CARDS: BoosterCard[] = preconCards(BLC_PRECONS);

/** A card that isn't built in the engine yet: shown, but it can't be used in games. Tokens and art cards are never "unbuilt". */
export function isUnbuilt(c: BoosterCard): boolean {
  return !!CARD_DEFS[CARD_IDS_BY_NAME[c.name] ?? '']?.notBuilt;
}

/** A card's mana value, from its engine definition (tokens, art cards and lands are 0). */
export function manaValueOf(c: BoosterCard): number {
  const def = CARD_DEFS[CARD_IDS_BY_NAME[c.name] ?? ''];
  return def ? manaValue(parseManaCost(def.manaCost)) : 0;
}

const WUBRG = ['W', 'U', 'B', 'R', 'G'];

/** Color order: white, blue, black, red, green, then multicolor, colorless, and lands last. */
export function colorRank(c: BoosterCard): number {
  if (/\bLand\b/.test(c.typeLine) && !/Creature/.test(c.typeLine)) return 8;
  const colors = c.colors.length ? c.colors : colorsFromDefinition(c);
  if (colors.length === 0) return 6;
  if (colors.length > 1) return 5;
  return WUBRG.indexOf(colors[0]!);
}

/** Precon printings have no colors in their data; their engine definition does. */
function colorsFromDefinition(c: BoosterCard): string[] {
  const def = CARD_DEFS[CARD_IDS_BY_NAME[c.name] ?? ''];
  if (!def) return [];
  if (def.colors) return def.colors;
  const cost = parseManaCost(def.manaCost);
  return WUBRG.filter((k) => (cost[k as 'W' | 'U' | 'B' | 'R' | 'G'] ?? 0) > 0);
}

const byNumber = (a: BoosterCard, b: BoosterCard) => a.set.localeCompare(b.set) || parseInt(a.number, 10) - parseInt(b.number, 10) || a.number.localeCompare(b.number);
const byName = (a: BoosterCard, b: BoosterCard) => a.name.localeCompare(b.name);

/** The cards to show: filtered by ownership, then sorted (ties by name, then collector number). */
export function browse(cards: readonly BoosterCard[], collection: Collection, show: Show, sort: SortBy): BoosterCard[] {
  const shown = cards.filter((c) => show === 'all' || (owned(collection, c.id) > 0) === (show === 'owned'));
  const compare =
    sort === 'number'
      ? byNumber
      : sort === 'name'
        ? (a: BoosterCard, b: BoosterCard) => byName(a, b) || byNumber(a, b)
        : sort === 'manaValue'
          ? (a: BoosterCard, b: BoosterCard) => manaValueOf(a) - manaValueOf(b) || byName(a, b) || byNumber(a, b)
          : (a: BoosterCard, b: BoosterCard) => colorRank(a) - colorRank(b) || manaValueOf(a) - manaValueOf(b) || byName(a, b) || byNumber(a, b);
  return [...shown].sort(compare);
}

const FINISHES: Finish[] = ['nonfoil', 'foil', 'surge'];

/** Each finish of a card the player owns: how many, its name and its look. */
export function finishChips(collection: Collection, card: BoosterCard): { finish: Finish; count: number; name: string; look: CardFinish | undefined }[] {
  const n = collection.cards[card.id] ?? {};
  return FINISHES.filter((f) => (n[f] ?? 0) > 0).map((f) => ({ finish: f, count: n[f]!, name: finishName(card, f), look: finishLook(card, f) }));
}

/** "2 Non-foil, 1 Chocobo Track foil" for a card's finishes. */
export function finishText(collection: Collection, card: BoosterCard): string {
  return finishChips(collection, card)
    .map((c) => `${c.count} ${c.name}`)
    .join(', ');
}

/** The shiniest finish owned, for the binder's shine: surge, then a special foil, then foil. */
export function bestLook(collection: Collection, card: BoosterCard): CardFinish | undefined {
  const n = collection.cards[card.id] ?? {};
  if (n.surge) return 'surge';
  return n.foil ? finishLook(card, 'foil') : undefined;
}
