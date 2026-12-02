// A choice among cards the board doesn't show (Expressive Iteration's three) gets the general card panel.

import { describe, expect, it } from 'vitest';
import { AliasBook, materialize, redactState } from '@nexus/engine';
import { act, mana, newGame, put, settle } from '../../bots/test/kit-helpers.ts';
import { needsOffBoardPanel } from '../src/game/choices.ts';

describe('choices among cards off the board', () => {
  it('Expressive Iteration shows its three library cards, for both of its choices', () => {
    let s = newGame();
    put(s, 'P1', 'island', 'library');
    put(s, 'P1', 'mountain', 'library');
    put(s, 'P1', 'rank-rat', 'library');
    const ei = put(s, 'P1', 'expressive-iteration', 'hand');
    mana(s, 'P1', { U: 1, R: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: ei })).state;
    let n = 0;
    const book = new AliasBook(() => `c${n++}`);
    for (const purpose of ['iterateHand', 'iterateBottom']) {
      // What the online client gets: P1's redacted state.
      const seen = materialize(redactState(s, 'P1', book), s.cardDefs);
      const p = seen.pending;
      expect(p.kind === 'chooseCards' && p.purpose).toBe(purpose);
      if (p.kind !== 'chooseCards') return;
      // The cards are visible to their chooser, and they're in the library, off the board.
      expect(p.cards.every((id) => seen.cards[id]?.defId === s.cards[book.real(id)!]?.defId)).toBe(true);
      expect(needsOffBoardPanel(seen.cards, p)).toBe(true);
      s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [(s.pending as { cards: string[] }).cards[0]!] })).state;
    }
  });

  it('choices on the board, or with their own panel, don\'t get it', () => {
    const cards = { a: { zone: 'battlefield' }, b: { zone: 'library' } };
    expect(needsOffBoardPanel(cards, { purpose: 'sacrifice', cards: ['a'] })).toBe(false);
    expect(needsOffBoardPanel(cards, { purpose: 'lookTop', cards: ['b'] })).toBe(false);
    expect(needsOffBoardPanel(cards, { purpose: 'hideaway', cards: ['b'] })).toBe(true);
  });
});
