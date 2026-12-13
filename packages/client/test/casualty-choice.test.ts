// Casualty (Silverquill): the plays rewritten with the creature the player chose to sacrifice, or none.
import { describe, expect, it } from 'vitest';
import { withCasualty } from '../src/game/choices.ts';

const play = (taps: { type: string; card: string }[], extra: Record<string, unknown> = {}) => ({
  taps,
  targets: [],
  action: { type: 'CastSpell', player: 'P1', card: 'bolt', casualtyPool: ['rat', 'elf'], ...extra },
});

describe('withCasualty', () => {
  it('puts the chosen creature in casualty and drops the pool', () => {
    const [out] = withCasualty([play([{ type: 'ActivateManaAbility', card: 'mountain' }])], 'rat');
    expect(out!.action).toEqual({ type: 'CastSpell', player: 'P1', card: 'bolt', casualty: 'rat' });
    expect(out!.taps).toHaveLength(1);
  });

  it('with none chosen, drops only the pool', () => {
    const [out] = withCasualty([play([])], null);
    expect(out!.action).toEqual({ type: 'CastSpell', player: 'P1', card: 'bolt' });
  });

  it('drops planned mana taps of the sacrificed creature, for the player to pay by hand', () => {
    const [out] = withCasualty([play([{ type: 'ActivateManaAbility', card: 'elf' }])], 'elf');
    expect([out!.taps, (out!.action as { casualty?: string }).casualty]).toEqual([[], 'elf']);
  });

  it('a play whose pool lacks the creature goes without casualty; other actions are unchanged', () => {
    const other = { taps: [], targets: [], action: { type: 'ActivateAbility', player: 'P1', card: 'x' } };
    const [a, b] = withCasualty([play([], { casualtyPool: ['elf'] }), other], 'rat');
    expect([a!.action, b]).toEqual([{ type: 'CastSpell', player: 'P1', card: 'bolt' }, other]);
  });
});
