// Forage (Feed the Cycle, Camellia): the plays rewritten with the three graveyard cards the player chose.
import { describe, expect, it } from 'vitest';
import { withForageCards } from '../src/game/choices.ts';

const pool = ['a', 'b', 'c', 'd'];
const play = (target: string, costCards?: string[], extra: Record<string, unknown> = {}) => ({
  taps: [],
  targets: [target],
  action: { type: 'CastSpell', player: 'P1', card: 'feed', targets: [{ card: target }], ...(costCards ? { costCards } : {}), ...extra },
});

describe('withForageCards', () => {
  it('keeps every target that forages from the graveyard, each with the chosen three cards', () => {
    const plays = [play('bear', ['food']), play('bear', ['a', 'b', 'c'], { costPool: pool }), play('bear'), play('wolf', ['a', 'b', 'c'], { costPool: pool }), play('wolf')];
    const out = withForageCards(plays, ['b', 'c', 'd']);
    expect(out.map((p) => [p.targets[0], p.action.costCards])).toEqual([['bear', ['b', 'c', 'd']], ['wolf', ['b', 'c', 'd']]]);
    expect(out[0]!.action).toMatchObject({ type: 'CastSpell', card: 'feed', costPool: pool });
  });

  it('works for an activated ability (Camellia) and leaves other plays out', () => {
    const ability = { taps: [], targets: [], action: { type: 'ActivateAbility', player: 'P1', card: 'camellia', costCards: ['a', 'b', 'c'], costPool: pool } };
    const escape = { taps: [], targets: [], action: { type: 'CastSpell', player: 'P1', card: 'x', costCards: ['a'], costPool: pool } };
    expect(withForageCards([ability, escape], ['a', 'c', 'd']).map((p) => p.action)).toEqual([{ ...ability.action, costCards: ['a', 'c', 'd'] }]);
  });
});
