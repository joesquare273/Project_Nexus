// Rules simplifications, part 4: Explore's graveyard choice, Rikku's Steal
// targets, and Cut a Deal counting only opponents who drew.
import { describe, expect, it } from 'vitest';
import { card, cast, mana, newGame, put, act, settle } from './kit-helpers.ts';

const RAT = 'rank-rat';

describe('rules simplifications, part 4', () => {
  it('Explore: a revealed nonland card may go into the graveyard, or stay on top', () => {
    for (const toGraveyard of [true, false]) {
      let s = newGame();
      put(s, 'P1', 'path-of-discovery');
      const top = put(s, 'P1', 'giant-growth', 'library');
      const rat = put(s, 'P1', RAT, 'hand');
      mana(s, 'P1', { B: 1, C: 1 });
      s = cast(s, { type: 'CastSpell', player: 'P1', card: rat, targets: [] }).state;
      expect(s.cards[rat]!.counters).toBe(1);
      expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'graveyardInstead', cards: [top], min: 0, max: 1, fromLibraryTop: true });
      s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: toGraveyard ? [top] : [] })).state;
      expect(s.cards[top]!.zone).toBe(toGraveyard ? 'graveyard' : 'library');
      if (!toGraveyard) expect(s.players.P1!.library[0]).toBe(top);
    }
  });

  it('Rikku’s Steal may target an opponent’s creature with no counters (nothing moves)', () => {
    let s = newGame();
    const rikku = put(s, 'P1', 'rikku-resourceful-guardian');
    const theirs = put(s, 'P2', RAT);
    const mine = put(s, 'P1', RAT);
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: rikku, ability: 0, targets: [card(theirs), card(mine)] }).state;
    expect([s.cards[theirs]!.counters, s.cards[mine]!.counters]).toEqual([undefined, undefined]);
    expect(s.cards[rikku]!.tapped).toBe(true);
  });

  it('Cut a Deal: you draw one card for each opponent who actually drew', () => {
    let s = newGame(3);
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    put(s, 'P2', 'island', 'library');
    s.players.P3!.library = []; // P3 can't draw
    const spell = put(s, 'P1', 'cut-a-deal', 'hand');
    mana(s, 'P1', { W: 1, C: 2 });
    const before = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] }).state;
    expect(s.players.P1!.hand.length).toBe(before - 1 + 1);
  });
});
