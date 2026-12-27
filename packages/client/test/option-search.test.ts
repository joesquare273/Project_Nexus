// A long "choose one" list (every creature type, as Secluded Courtyard or Three Tree City enters) is searched, not shown whole.
import { describe, expect, it } from 'vitest';
import { LONG_OPTION_LIST, matchingOptions } from '../src/game/choices.ts';

const types = ['Advisor', 'Bat', 'Bird', 'Frog', 'Pirate', 'Rat', 'Rabbit', 'Spirit', 'Wizard'];

describe('matchingOptions', () => {
  it('offers the suggested options (your own creature types) before anything is typed', () => {
    expect(matchingOptions(types, '', ['Rat', 'Frog', 'Rat', 'Otter'])).toEqual(['Rat', 'Frog']);
    expect(matchingOptions(types, '  ')).toEqual([]);
  });

  it('lists the options that start with what was typed first, then those containing it, ignoring case', () => {
    expect(matchingOptions(types, 'ra')).toEqual(['Rat', 'Rabbit', 'Pirate']);
    expect(matchingOptions(types, 'BIRD')).toEqual(['Bird']);
    expect(matchingOptions(types, 'zz')).toEqual([]);
  });

  it('shows at most a dozen at a time', () => {
    const many = Array.from({ length: 40 }, (_, i) => `Type${i}`);
    expect(matchingOptions(many, 'type')).toHaveLength(LONG_OPTION_LIST);
  });
});
