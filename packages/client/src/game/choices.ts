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

/**
 * Escalate (Collective Effort: "Tap an untapped creature you control" per extra mode): the plays with
 * the player's chosen creatures in `tapCreatures`. Choices whose payment would use one of those
 * creatures (convoke, improvise, or a planned mana tap) are dropped; if that leaves none, the
 * choices are kept without planned taps, for the player to pay by hand.
 */
export function withEscalateTaps<C extends { taps: readonly { type: string; card?: string; tapCreature?: string; sacrifice?: string }[]; action: { type: string } }>(choices: readonly C[], chosen: readonly string[]): C[] {
  const picked = new Set(chosen);
  const rewritten = choices.map((c) => {
    if (c.action.type !== 'CastSpell' || !('tapCreaturesPool' in c.action)) return c;
    const { tapCreaturesPool: _pool, ...rest } = c.action as { tapCreaturesPool?: unknown } & Record<string, unknown>;
    return { ...c, action: { ...rest, tapCreatures: [...chosen] } } as C;
  });
  const uses = (c: C) => {
    const a = c.action as { convoke?: string[]; improvise?: string[] };
    return [...(a.convoke ?? []), ...(a.improvise ?? [])].some((id) => picked.has(id))
      || c.taps.some((t) => [t.card, t.tapCreature, t.sacrifice].some((id) => id !== undefined && picked.has(id)));
  };
  const clean = rewritten.filter((c) => !uses(c));
  if (clean.length > 0) return clean;
  return rewritten.filter((c) => {
    const a = c.action as { convoke?: string[]; improvise?: string[] };
    return ![...(a.convoke ?? []), ...(a.improvise ?? [])].some((id) => picked.has(id));
  }).map((c) => ({ ...c, taps: [] }));
}
