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

describe('withChosenCreatures for convoke', () => {
  it('puts the chosen creatures in convoke, drops the pool, and never reuses an escalate creature', async () => {
    const { withChosenCreatures } = await import('../src/game/choices.ts');
    const c = { taps: [], targets: [], action: { type: 'CastSpell', card: 'vote', convoke: ['a'], convokePool: ['a', 'b'] } };
    expect(withChosenCreatures([c], ['b'], 'convoke')[0]!.action).toEqual({ type: 'CastSpell', card: 'vote', convoke: ['b'] });
    const both = { ...c, action: { ...c.action, tapCreatures: ['b'] } };
    expect(withChosenCreatures([both], ['b'], 'convoke')).toEqual([]);
  });
});

describe('what convoking creatures pay for (rule 702.51a)', () => {
  it('sets convokePays on the plays with that convoke set, dropping planned taps for another way', async () => {
    const { withConvokePays } = await import('../src/game/choices.ts');
    const c = { taps: [{ type: 'ActivateManaAbility', card: 'swamp' }], targets: [], action: { type: 'CastSpell', card: 'scheme', convoke: ['rat'] } };
    const other = { ...c, action: { ...c.action, convoke: ['bat'] } };
    const [mine, theirs] = withConvokePays([c, other], ['rat'], ['generic'], true);
    expect([mine!.action, mine!.taps, theirs]).toEqual([{ type: 'CastSpell', card: 'scheme', convoke: ['rat'], convokePays: ['generic'] }, [], other]);
    expect(withConvokePays([c], ['rat'], ['B'], false)[0]!.taps).toEqual(c.taps);
  });

  it('labels each way', async () => {
    const { convokeWayLabel } = await import('../src/game/choices.ts');
    expect(convokeWayLabel(['Rat', 'Bat'], ['B', 'generic'], '{1}{B}')).toBe('Rat pays {B}, Bat pays {1}; you pay {1}{B}');
  });
});

describe('playWithX', () => {
  it('sets X on every choice, drops xMax and the planned taps, and relabels', async () => {
    const { playWithX } = await import('../src/game/choices.ts');
    const play = { card: 'stroke', detail: ' with X = 17', choices: [{ taps: [{ type: 'ActivateManaAbility' }], targets: [], action: { type: 'CastSpell', card: 'stroke', x: 17, xMax: 17 } }] };
    const out = playWithX(play, 17, 15);
    expect([out.detail, out.choices[0]!.action, out.choices[0]!.taps]).toEqual([' with X = 15', { type: 'CastSpell', card: 'stroke', x: 15 }, []]);
  });
});
