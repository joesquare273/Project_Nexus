// The computer sometimes attacks planeswalkers (user, 2026-12-02: if it can, about 60-40).

import { describe, expect, it } from 'vitest';
import { getLegalActions, type Action, type GameState } from '@nexus/engine';
import { basicAi } from '../src/ai.ts';
import { goTo, newGame, put } from './kit-helpers.ts';

function attackChoice(seed: number, setup: (s: GameState) => void): Extract<Action, { type: 'DeclareAttackers' }> {
  let s = newGame();
  setup(s);
  s = goTo(s, 'declareAttackers');
  const action = basicAi(seed)(s, getLegalActions(s));
  if (action.type !== 'DeclareAttackers') throw new Error(`expected attacks, got ${action.type}`);
  return action;
}

describe('the computer and planeswalkers', () => {
  it('sends an attacker at an opponent\'s planeswalker about 60% of the time', () => {
    let atWalker = 0;
    const runs = 200;
    for (let seed = 1; seed <= runs; seed++) {
      let walker = '';
      const a = attackChoice(seed, (s) => {
        put(s, 'P1', 'sneering-shadewriter');
        walker = put(s, 'P2', 'ral-zarek-guest-lecturer', 'battlefield', { namedCounters: { loyalty: 3 } });
      });
      expect(a.attacks).toHaveLength(1);
      if (a.attacks[0]!.planeswalker === walker) atWalker++;
    }
    expect(atWalker / runs).toBeGreaterThan(0.45);
    expect(atWalker / runs).toBeLessThan(0.75);
  });

  it('attacks the player when there is no planeswalker, and the same seed makes the same choice', () => {
    const a = attackChoice(5, (s) => { put(s, 'P1', 'sneering-shadewriter'); });
    expect(a.attacks.map((x) => x.planeswalker)).toEqual([undefined]);
    const setup = (s: GameState) => { put(s, 'P1', 'sneering-shadewriter'); put(s, 'P2', 'ral-zarek-guest-lecturer', 'battlefield', { namedCounters: { loyalty: 3 } }); };
    expect(attackChoice(9, setup)).toEqual(attackChoice(9, setup));
  });

  it('doesn\'t pile more attackers onto a planeswalker that the first already finishes off', () => {
    for (let seed = 1; seed <= 50; seed++) {
      let walker = '';
      const a = attackChoice(seed, (s) => {
        put(s, 'P1', 'sneering-shadewriter');
        put(s, 'P1', 'sneering-shadewriter');
        walker = put(s, 'P2', 'ral-zarek-guest-lecturer', 'battlefield', { namedCounters: { loyalty: 2 } });
      });
      expect(a.attacks.filter((x) => x.planeswalker === walker).length).toBeLessThanOrEqual(1);
    }
  });
});
