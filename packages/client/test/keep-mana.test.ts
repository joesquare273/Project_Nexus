// Paying a cost: you choose which floating mana pays (rule 601.2h). Click a floating mana to keep it.
import { describe, expect, it } from 'vitest';
import { paymentChoices } from '@nexus/bots';
import { parseManaCost } from '@nexus/engine';
import { keepUnits, toggleKeep, withKeptMana } from '../src/game/choices.ts';

describe('keeping floating mana while paying', () => {
  it('lists each floating mana, the kept ones marked', () => {
    expect(keepUnits({ W: 1, U: 2, C: 0 }, { U: 1 })).toEqual([
      { mana: 'W', kept: false },
      { mana: 'U', kept: true },
      { mana: 'U', kept: false },
    ]);
    // Keeping more than the pool has marks only what's there.
    expect(keepUnits({ W: 1 }, { W: 3 }).filter((u) => u.kept)).toHaveLength(1);
  });

  it('clicking keeps one more of that kind, or spends one again', () => {
    let keep = toggleKeep({}, 'W', false);
    expect(keep).toEqual({ W: 1 });
    keep = toggleKeep(keep, 'W', true);
    expect(keep).toEqual({ W: 0 });
    expect(toggleKeep({}, 'U', true)).toEqual({ U: 0 });
  });

  it('the action carries what you keep, no more than the pool has; nothing kept leaves it as it was', () => {
    const cast = { type: 'CastSpell', player: 'P1', card: 't1' };
    expect(withKeptMana(cast, { W: 2, U: 0 }, { W: 1, U: 1 })).toEqual({ ...cast, keepMana: { W: 1 } });
    expect(withKeptMana(cast, { U: 0 }, { U: 1 })).toBe(cast);
  });

  it('a paid mana ability’s {1} with {W}{U} floating can be paid either way; the menu lists both', () => {
    const ways = paymentChoices({ W: 1, U: 1, B: 0, R: 0, G: 0, C: 0 }, parseManaCost('{1}'));
    expect(ways.map((w) => Object.entries(w).filter(([, n]) => n).map(([k]) => k).join(''))).toEqual(['W', 'U']);
  });
});
