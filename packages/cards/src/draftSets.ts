// The sets a draft can be held with: the host picks one when making the
// event (user decision 2026-11-03; prizes may depend on it). Each opens that
// set's real Play Boosters (draft.ts). Every set with imported boosters is
// listed (user, 2026-12-02: drafts for all the sets); a card that isn't built
// yet shows marked "Not built" and can't be played (CLAUDE.md). Kept apart from draft.ts so pages can list the sets
// without loading the print sheets.

export const DRAFT_SETS = [
  { code: 'fin', name: 'Final Fantasy', booster: 'Final Fantasy Play Booster', icon: 'https://svgs.scryfall.io/sets/fin.svg' },
  { code: 'eoe', name: 'Edge of Eternities', booster: 'Edge of Eternities Play Booster', icon: 'https://svgs.scryfall.io/sets/eoe.svg' },
  { code: 'fra', name: 'Reality Fracture', booster: 'Reality Fracture Play Booster', icon: 'https://svgs.scryfall.io/sets/fra.svg' },
  { code: 'sos', name: 'Secrets of Strixhaven', booster: 'Secrets of Strixhaven Play Booster', icon: 'https://svgs.scryfall.io/sets/sos.svg' },
  { code: 'blb', name: 'Bloomburrow', booster: 'Bloomburrow Play Booster', icon: 'https://svgs.scryfall.io/sets/blb.svg' },
] as const;
export type DraftSetCode = (typeof DRAFT_SETS)[number]['code'];
export const DRAFT_SET_CODES = DRAFT_SETS.map((s) => s.code) as [DraftSetCode, ...DraftSetCode[]];

export function draftSet(code: string): (typeof DRAFT_SETS)[number] | undefined {
  return DRAFT_SETS.find((s) => s.code === code);
}
