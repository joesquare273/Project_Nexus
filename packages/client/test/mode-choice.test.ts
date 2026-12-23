import { describe, expect, it } from 'vitest';
import { canAddMode, modesKey } from '../src/game/choices.ts';

describe('choosing modes more than once (the Seasons, Moment of Reckoning)', () => {
  // Up to five {P}: modes cost {P}, {P}{P} and {P}{P}{P}.
  const keys = ['0', '0+0', '0+0+0', '0+0+0+0', '0+0+0+0+0', '1', '0+1', '0+0+1', '0+0+0+1', '1+1', '0+1+1', '2', '0+2', '0+0+2', '1+2'];

  it('names a choice by its modes in order, repeats included', () => {
    expect(modesKey([2, 0, 0])).toBe('0+0+2');
  });

  it('allows one more of a mode only while some legal choice still has room for it', () => {
    expect(canAddMode(keys, [], 2)).toBe(true);
    expect(canAddMode(keys, [2], 2)).toBe(false);
    expect(canAddMode(keys, [2], 1)).toBe(true);
    expect(canAddMode(keys, [1, 2], 0)).toBe(false);
    expect(canAddMode(keys, [0, 0, 0, 0], 0)).toBe(true);
    expect(canAddMode(keys, [0, 0, 0, 0, 0], 0)).toBe(false);
  });
});
