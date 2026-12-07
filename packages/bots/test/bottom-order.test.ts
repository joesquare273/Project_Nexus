import { describe, expect, it } from 'vitest';
import { applyAction, getLegalActions, type Action, type GameState } from '@nexus/engine';
import { newGame, put } from './kit-helpers.ts';

function apply(s: GameState, a: Action | undefined): GameState {
  if (!a) throw new Error('No such action');
  const r = applyAction(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** Resolves the stack, answering each choice with `answer` (and passing priority otherwise). */
function resolve(s: GameState, answer: (s: GameState) => Action): GameState {
  for (let i = 0; i < 40; i++) {
    const p = s.pending;
    if (p.kind === 'priority') { if (!s.stack.length) return s; s = apply(s, { type: 'PassPriority', player: p.player }); continue; }
    s = apply(s, answer(s));
  }
  return s;
}

describe('"the rest on the bottom of your library in any order"', () => {
  it('Dig Through Time: you choose the order, one card at a time, each under the ones before', () => {
    let s = newGame();
    s.players.P1!.manaPool = { W: 0, U: 8, B: 0, R: 0, G: 0, C: 0 };
    const top = Array.from({ length: 7 }, () => put(s, 'P1', 'rank-rat', 'library'));
    // put() adds to the bottom; move them to the top in order.
    s.players.P1!.library = [...top, ...s.players.P1!.library.filter((id) => !top.includes(id))];
    const dig = put(s, 'P1', 'dig-through-time', 'hand');
    s = apply(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === dig));
    const placed: string[] = [];
    s = resolve(s, (now) => {
      const p = now.pending;
      if (p.kind !== 'chooseCards') throw new Error(`Unexpected ${p.kind}`);
      if (p.purpose === 'hand') return { type: 'ChooseCards', player: 'P1', cards: [top[0]!, top[1]!] };
      expect(p.purpose).toBe('bottomOrder');
      expect(p.max).toBe(1);
      // Place them in reverse of how they were on top.
      const next = [...p.cards].sort((a, b) => top.indexOf(b) - top.indexOf(a))[0]!;
      placed.push(next);
      return { type: 'ChooseCards', player: 'P1', cards: [next] };
    });
    // Four choices for five cards; the last one goes at the very bottom.
    expect(placed).toEqual([top[6], top[5], top[4], top[3]]);
    expect(s.players.P1!.library.slice(-5)).toEqual([top[6], top[5], top[4], top[3], top[2]]);
    expect(s.players.P1!.hand).toEqual(expect.arrayContaining([top[0], top[1]]));
  });

  it('Flow State: the two cards not taken are ordered with one choice', () => {
    let s = newGame();
    s.players.P1!.manaPool = { W: 0, U: 9, B: 0, R: 0, G: 0, C: 9 };
    const top = Array.from({ length: 3 }, () => put(s, 'P1', 'rank-rat', 'library'));
    s.players.P1!.library = [...top, ...s.players.P1!.library.filter((id) => !top.includes(id))];
    const flow = put(s, 'P1', 'flow-state', 'hand');
    s = apply(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === flow));
    const purposes: string[] = [];
    s = resolve(s, (now) => {
      const p = now.pending;
      if (p.kind !== 'chooseCards') throw new Error(`Unexpected ${p.kind}`);
      purposes.push(p.purpose);
      return { type: 'ChooseCards', player: 'P1', cards: p.purpose === 'lookTop' ? [top[0]!] : [top[2]!] };
    });
    expect(purposes).toEqual(['lookTop', 'bottomOrder']);
    expect(s.players.P1!.library.slice(-2)).toEqual([top[2], top[1]]);
  });

  it('cards that say "random order" still go to the bottom without a choice (Consult the Star Charts)', () => {
    let s = newGame();
    s.players.P1!.manaPool = { W: 0, U: 9, B: 0, R: 0, G: 0, C: 9 };
    const casts = (id: string) => getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === id);
    const consult = put(s, 'P1', 'consult-the-star-charts', 'hand');
    s = apply(s, casts(consult));
    const purposes: string[] = [];
    s = resolve(s, (now) => { const p = now.pending; if (p.kind === 'chooseCards') purposes.push(p.purpose); return getLegalActions(now)[0]!; });
    expect(purposes).not.toContain('bottomOrder');
  });
});
