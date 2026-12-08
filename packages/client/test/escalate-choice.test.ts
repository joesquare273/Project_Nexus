// Escalate (Collective Effort): the plays rewritten with the creatures the player chose to tap.
import { describe, expect, it } from 'vitest';
import { withEscalateTaps } from '../src/game/choices.ts';

const play = (taps: { type: string; card: string }[], extra: Record<string, unknown> = {}) => ({
  taps,
  targets: [],
  action: { type: 'CastSpell', player: 'P1', card: 'effort', modes: [0, 2], tapCreatures: ['a'], tapCreaturesPool: ['a', 'b', 'elf'], ...extra },
});

describe('withEscalateTaps', () => {
  it('puts the chosen creatures in tapCreatures and drops the pool', () => {
    const [out] = withEscalateTaps([play([{ type: 'ActivateManaAbility', card: 'forest' }])], ['b']);
    expect(out!.action).toEqual({ type: 'CastSpell', player: 'P1', card: 'effort', modes: [0, 2], tapCreatures: ['b'] });
  });

  it('drops plays whose payment would tap a chosen creature, keeping the others', () => {
    const viaElf = play([{ type: 'ActivateManaAbility', card: 'elf' }]);
    const viaForest = play([{ type: 'ActivateManaAbility', card: 'forest' }]);
    expect(withEscalateTaps([viaElf, viaForest], ['elf']).map((c) => c.taps[0]!.card)).toEqual(['forest']);
  });

  it('keeps a play without planned taps when every plan used a chosen creature', () => {
    const out = withEscalateTaps([play([{ type: 'ActivateManaAbility', card: 'elf' }])], ['elf']);
    expect(out.map((c) => [c.taps.length, (c.action as { tapCreatures?: string[] }).tapCreatures])).toEqual([[0, ['elf']]]);
  });

  it('never keeps a play that convokes with a chosen creature', () => {
    expect(withEscalateTaps([play([], { convoke: ['b'] })], ['b'])).toEqual([]);
  });
});
