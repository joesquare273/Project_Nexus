// The computer cracks fetch lands (Evolving Wilds, Fabled Passage) when its library has a land they can find.

import { describe, expect, it } from 'vitest';
import { getLegalActions, type GameState } from '@nexus/engine';
import { basicAi } from '../src/ai.ts';
import { act, newGame, put, settle } from './kit-helpers.ts';

/** Lets the bot act until it passes priority or 20 actions go by. */
function botActs(s: GameState): GameState {
  const bot = basicAi(1);
  for (let i = 0; i < 20; i++) {
    const action = bot(s, getLegalActions(s));
    if (action.type === 'PassPriority' && s.stack.length === 0) break;
    s = act(s, action);
    // The other player passes, so the ability resolves; the search is the bot's to answer.
    if (s.pending.kind === 'priority' && s.pending.player !== 'P1') s = settle(s).state;
  }
  return s;
}

describe('the computer and fetch lands', () => {
  it.each(['evolving-wilds', 'fabled-passage'])('%s is sacrificed for a basic land', (fetch) => {
    let s = newGame();
    s.players.P1!.hand = [];
    const land = put(s, 'P1', fetch);
    put(s, 'P1', 'forest', 'library');
    s = botActs(s);
    expect(s.cards[land]!.zone).toBe('graveyard');
    // It found a basic land (the library is Islands and a Forest).
    expect(s.players.P1!.battlefield.filter((id) => ['forest', 'island'].includes(s.cards[id]!.defId))).toHaveLength(1);
  });

  it('keeps the fetch land when no land it can find is left in the library', () => {
    let s = newGame();
    s.players.P1!.hand = [];
    const land = put(s, 'P1', 'evolving-wilds');
    s.players.P1!.library = s.players.P1!.library.filter((id) => !['forest', 'island', 'swamp', 'plains', 'mountain'].includes(s.cards[id]!.defId));
    s = botActs(s);
    expect(s.cards[land]!.zone).toBe('battlefield');
  });
});
