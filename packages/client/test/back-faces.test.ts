// A transformed or melded permanent shows its back face: that face's own text and no mana cost (rule 712.8e).
import { describe, expect, it } from 'vitest';
import { backFaceDefinition } from '@nexus/engine';
import { defOf, rulesText } from '../src/game/cards.ts';

describe('back faces in the card inspector', () => {
  it('a transformed card shows its back face’s own Oracle text and no mana cost', () => {
    const front = defOf('vincent-valentine-galian-beast');
    expect(rulesText(front)).toContain('Galian Beast');
    const back = backFaceDefinition(front);
    expect(back.manaCost).toBeUndefined();
    expect(rulesText(back).split('\n')[0]).toBe('Trample, lifelink');
    expect(rulesText(back)).not.toContain('Vincent Valentine');
  });

  it('a melded permanent shows the melded card’s Oracle text, not either half’s', () => {
    const back = backFaceDefinition(defOf('fang-fearless-lcie'));
    expect(back.name).toBe('Ragnarok, Divine Deliverance');
    expect(back.manaCost).toBeUndefined();
    expect(rulesText(back)).toMatch(/^Vigilance, menace, trample, reach, haste\nWhen Ragnarok dies/);
  });
});
