// The free starter (economy step E1c): a new player picks any one of the
// Commander precons of the sets that have them (Final Fantasy's four and
// Edge of Eternities' two; user, 2026-11-05). It's granted once per account (ledger ref
// 'starter', whichever precon they pick): its exact printings go into the
// collection and it's saved as a Commander deck.

import { ALL_PRECONS, BLC_PRECONS, EOC_PRECONS, FIN_PRECONS, FRC_PRECONS, SCRYFALL_PRINTINGS, SOC_PRECONS, preconFullyBuilt, type KitCard } from '@nexus/cards';
import type { AccountService, AccountUser } from './accounts.ts';
import type { OwnedCard, SavedDeck } from './collection.ts';

export const STARTER_REF = 'starter';

export interface StarterChoice {
  name: string;
  commander: string;
  colorIdentity: string[];
  /** The set it's from, for the choice window. */
  set: string;
}

export const STARTER_CHOICES: StarterChoice[] = [
  ...FIN_PRECONS.map((p) => ({ name: p.name, commander: p.commander.name, colorIdentity: p.colorIdentity, set: 'Final Fantasy' })),
  ...EOC_PRECONS.map((p) => ({ name: p.name, commander: p.commander.name, colorIdentity: p.colorIdentity, set: 'Edge of Eternities' })),
  ...FRC_PRECONS.map((p) => ({ name: p.name, commander: p.commander.name, colorIdentity: p.colorIdentity, set: 'Reality Fracture' })),
  // Secrets of Strixhaven: each deck joins once every card in it is built (Lorehold Spirit first, 2026-11-24).
  ...SOC_PRECONS.filter(preconFullyBuilt).map((p) => ({ name: p.name, commander: p.commander.name, colorIdentity: p.colorIdentity, set: 'Secrets of Strixhaven' })),
  // Bloomburrow: likewise, each deck joins once every card in it is built.
  ...BLC_PRECONS.filter(preconFullyBuilt).map((p) => ({ name: p.name, commander: p.commander.name, colorIdentity: p.colorIdentity, set: 'Bloomburrow' })),
];

const printingId = (c: KitCard): string => {
  const id = SCRYFALL_PRINTINGS[`${c.set}/${c.number}`]?.scryfallId;
  if (!id) throw new Error(`No Scryfall printing for ${c.name} (${c.set}/${c.number}).`);
  return id;
};

/** A precon's cards (one entry per printing, nonfoil) and its commander's printing id: only the free starters (Strixhaven decks once they're fully built). */
export function preconCards(name: string): { cards: OwnedCard[]; commander: string } | null {
  if (!STARTER_CHOICES.some((c) => c.name === name)) return null;
  return cardsOf(ALL_PRECONS.find((p) => p.name === name));
}

/** Any precon the Store sells (every set's): its cards and commander's printing id. */
export function storePreconCards(name: string): { cards: OwnedCard[]; commander: string } | null {
  return cardsOf(ALL_PRECONS.find((p) => p.name === name));
}

function cardsOf(precon: (typeof FIN_PRECONS)[number] | undefined): { cards: OwnedCard[]; commander: string } | null {
  if (!precon) return null;
  const counts = new Map<string, number>();
  for (const c of [precon.commander, ...precon.cards]) counts.set(printingId(c), (counts.get(printingId(c)) ?? 0) + c.count);
  return { cards: [...counts].map(([id, count]) => ({ id, finish: 'nonfoil', count })), commander: printingId(precon.commander) };
}

/**
 * Grants the chosen precon if the player hasn't had their starter yet, and
 * saves it as a deck. Null if the name isn't a precon; `granted: false` if
 * they already had one.
 */
export async function claimStarter(accounts: AccountService, user: AccountUser, name: string): Promise<{ granted: boolean; deck: SavedDeck | null } | null> {
  const precon = preconCards(name);
  if (!precon) return null;
  await accounts.ensure(user);
  const { applied } = await accounts.grantCards(user.id, { kind: 'starter_precon', ref: STARTER_REF, cost: 0, cards: precon.cards });
  if (!applied) return { granted: false, deck: null };
  const deck = await accounts.saveDeck(user.id, {
    name: name.replace(/\s*\(.*\)$/, '').slice(0, 40),
    format: 'commander',
    cards: precon.cards,
    basics: { W: 0, U: 0, B: 0, R: 0, G: 0 },
    commander: precon.commander,
  });
  return { granted: true, deck };
}
