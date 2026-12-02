// Card choices among cards that aren't on the board (the top of your library, exiled cards).

/** Card choices that have their own panel in Game.tsx (the general one would show the same cards twice). */
export const OWN_PANEL_PURPOSES: ReadonlySet<string> = new Set(['fateBottom', 'search', 'digLands', 'discard', 'hand', 'lookTop']);

/**
 * Whether a card choice needs the general panel: some of its cards are in a
 * library or in exile, where the board doesn't show them (Expressive
 * Iteration's three cards, manifest dread, hideaway), and no panel of its own
 * shows them.
 */
export function needsOffBoardPanel(cards: Readonly<Record<string, { zone?: string } | undefined>>, choice: { purpose: string; cards: readonly string[] }): boolean {
  return !OWN_PANEL_PURPOSES.has(choice.purpose) && choice.cards.some((id) => cards[id]?.zone === 'library' || cards[id]?.zone === 'exile');
}
