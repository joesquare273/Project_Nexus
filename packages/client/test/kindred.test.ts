// Kindred cards show their full type line, Kindred first (rule 308): "Kindred Enchantment — Eldrazi Aura".
import { describe, expect, it } from 'vitest';
import { defOf, typeLine } from '../src/game/cards.ts';

describe('kindred type lines', () => {
  it('Eldrazi Conscription and Formless Genesis read as on the card', () => {
    expect(typeLine(defOf('eldrazi-conscription'))).toBe('Kindred Enchantment — Eldrazi Aura');
    expect(typeLine(defOf('formless-genesis'))).toBe('Kindred Sorcery — Shapeshifter');
  });
});
