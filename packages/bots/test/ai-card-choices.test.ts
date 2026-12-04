import { describe, expect, it } from 'vitest';
import { applyAction, getLegalActions, type GameState } from '@nexus/engine';
import { basicAi } from '../src/index.ts';
import { mana, newGame, put } from './kit-helpers.ts';

/** Casts the card for P1 and lets the computer make every decision; fails if one of its moves is rejected. */
function playOut(s: GameState, card: string): GameState {
  const bot = basicAi(7);
  const cast = applyAction(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === card)!);
  if (!cast.ok) throw new Error(cast.error);
  s = cast.state;
  for (let i = 0; i < 40; i++) {
    const p = s.pending;
    if (p.kind === 'priority' && s.stack.length === 0) break;
    const r = applyAction(s, p.kind === 'priority' ? { type: 'PassPriority', player: p.player } : bot(s, getLegalActions(s)));
    if (!r.ok) throw new Error(`The computer's move was rejected at ${p.kind}: ${r.error}`);
    s = r.state;
  }
  return s;
}

describe('the computer answers card choices legally', () => {
  it('Brainstorm: puts two cards back', () => {
    const s = newGame();
    put(s, 'P1', 'rank-rat', 'hand');
    put(s, 'P1', 'forest', 'hand');
    const bs = put(s, 'P1', 'brainstorm', 'hand');
    mana(s, 'P1', { U: 1 });
    const hand = s.players.P1!.hand.length;
    const after = playOut(s, bs);
    expect(after.players.P1!.hand.length).toBe(hand - 1 + 3 - 2);
  });

  it('Reach the Horizon: two lands with different names', () => {
    const s = newGame();
    for (const land of ['forest', 'forest', 'mountain']) put(s, 'P1', land, 'library');
    const rh = put(s, 'P1', 'reach-the-horizon', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    const after = playOut(s, rh);
    const found = after.players.P1!.battlefield.map((id) => after.cards[id]!.defId).filter((d) => d === 'forest' || d === 'mountain' || d === 'island');
    expect(new Set(found).size).toBe(found.length);
    expect(found.length).toBe(2);
  });
});
