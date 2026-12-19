// The Bloomburrow Commander decks (import-precons.ts blc): the exact decklists
// with every printing's art, each a legal Commander deck (cards not built yet
// are in them, marked notBuilt until their group is built).
import { describe, expect, it } from 'vitest';
import { COMMANDER, createGame, validateCommander, validateDeck } from '@nexus/engine';
import { BLC_PRECONS, CARD_DEFS, CARD_IDS_BY_NAME, FIN_PRECONS, SCRYFALL_PRINTINGS, preconDeck } from '../src/index.ts';

describe('Bloomburrow Commander decks', () => {
  it('are the four decks: 100 cards each, every printing cached', () => {
    expect(BLC_PRECONS.map((d) => [d.name, d.commander.name, d.colorIdentity.join('')])).toEqual([
      ['Animated Army', 'Bello, Bard of the Brambles', 'GR'],
      ['Family Matters', "Zinnia, Valley's Voice", 'RUW'],
      ['Peace Offering', 'Ms. Bumbleflower', 'GUW'],
      ['Squirreled Away', 'Hazel of the Rootbloom', 'BG'],
    ]);
    for (const deck of BLC_PRECONS) {
      const all = [deck.commander, ...deck.cards];
      expect(all.reduce((n, c) => n + c.count, 0), deck.name).toBe(100);
      for (const c of all) {
        const info = SCRYFALL_PRINTINGS[`${c.set}/${c.number}`];
        expect(info, `${deck.name}: ${c.name}`).toBeDefined();
        expect(info!.name.replaceAll('’', "'")).toBe(c.name.replaceAll('’', "'"));
        expect(CARD_DEFS[CARD_IDS_BY_NAME[c.name]!], c.name).toBeDefined();
      }
    }
  });

  it('are legal Commander decks and start games with each card’s own printing', () => {
    for (const deck of BLC_PRECONS) {
      const p = preconDeck(deck.name);
      const full = [...p.deck, p.commander];
      expect([...validateDeck(full, CARD_DEFS, COMMANDER), ...validateCommander(full, p.commander, CARD_DEFS)], deck.name).toEqual([]);
    }
    const p = preconDeck('Squirreled Away');
    const { state } = createGame({ format: COMMANDER, cardDefs: CARD_DEFS, seed: 5, players: [{ id: 'P1', ...p }, { id: 'P2', ...preconDeck(FIN_PRECONS[0]!.name) }] });
    const command = state.players.P1!.command.map((id) => state.cards[id]!);
    expect(command.map((c) => c.defId)).toEqual([CARD_IDS_BY_NAME['Hazel of the Rootbloom']]);
    expect(command[0]!.printing).toEqual({ set: BLC_PRECONS[3]!.commander.set, number: BLC_PRECONS[3]!.commander.number });
  });
});
