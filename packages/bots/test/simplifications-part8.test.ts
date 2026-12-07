// Rules simplifications, part 8: proliferate is the player's choice, and
// "you may cast target card from your graveyard" happens right away.
import { describe, expect, it } from 'vitest';
import { getLegalActions } from '@nexus/engine';
import { act, goTo, mana, newGame, put, settle } from './kit-helpers.ts';

describe('rules simplifications, part 8', () => {
  it('Torrential Gearhulk on an opponent’s turn: you may cast the instant right away, and only then', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    s = goTo(s, 'end');
    s = goTo(s, 'main1');
    expect(s.activePlayer).toBe('P2');
    const bolt = put(s, 'P1', 'lightning-bolt', 'graveyard');
    const gearhulk = put(s, 'P1', 'torrential-gearhulk', 'hand');
    s.players.P1!.manaPool = { W: 0, U: 2, B: 0, R: 0, G: 0, C: 4 };
    // P2 passes; P1 flashes in the Gearhulk.
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = act(s, { type: 'CastSpell', player: 'P1', card: gearhulk, targets: [] });
    s = settle(s, { accept: true, targets: (opts) => opts.find((t) => t[0]?.kind === 'card' && t[0].card === bolt)! }).state;
    expect(s.cards[bolt]!.castPermission).toMatchObject({ player: 'P1', free: true, immediate: true });
    // P1 is offered the free cast now.
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P1' });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === bolt)).toBe(true);
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] })).state;
    expect(s.players.P2!.life).toBe(17);
    expect(s.cards[bolt]!.zone).toBe('exile');
  });

  it('Proliferate twice (Tekuthal): two choices, the second after the first is applied', () => {
    let s = newGame();
    put(s, 'P1', 'tekuthal-inquiry-dominus');
    const rat = put(s, 'P1', 'undercity-dire-rat', 'battlefield', { counters: 1 });
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { U: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] });
    for (let i = 0; i < 6 && s.pending.kind !== 'chooseCards'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    expect(s.pending).toMatchObject({ purpose: 'proliferate', proliferateRounds: 2 });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [rat] });
    expect(s.cards[rat]!.counters).toBe(2);
    expect(s.pending).toMatchObject({ purpose: 'proliferate', proliferateRounds: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(s.cards[rat]!.counters).toBe(2);
  });
});
