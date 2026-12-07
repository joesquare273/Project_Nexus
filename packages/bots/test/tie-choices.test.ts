// When an effect picks "the greatest" and there's a tie, or "a card from each graveyard", a player chooses.
import { describe, expect, it } from 'vitest';
import { applyAction, getLegalActions, type Action, type GameState } from '@nexus/engine';
import { newGame, put } from './kit-helpers.ts';

function apply(s: GameState, a: Action | undefined): GameState {
  if (!a) throw new Error('No such action');
  const r = applyAction(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const castIt = (s: GameState, card: string) => apply(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === card));
/** Passes priority until a choice comes up or the stack is empty. */
function untilChoice(s: GameState): GameState {
  for (let i = 0; i < 20 && s.pending.kind === 'priority' && s.stack.length; i++) s = apply(s, { type: 'PassPriority', player: s.pending.player });
  return s;
}

describe('ties are the player’s choice', () => {
  it('Crackling Doom: an opponent with two creatures tied for greatest power chooses which to sacrifice', () => {
    let s = newGame(2);
    s.players.P1!.manaPool = { W: 1, U: 0, B: 1, R: 1, G: 0, C: 0 };
    const a = put(s, 'P2', 'ruin-grinder');
    const b = put(s, 'P2', 'ruin-grinder');
    const small = put(s, 'P2', 'coeurl');
    s = untilChoice(castIt(s, put(s, 'P1', 'crackling-doom', 'hand')));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'sacrifice', min: 1, max: 1 });
    expect(s.pending.kind === 'chooseCards' && [...s.pending.cards].sort()).toEqual([a, b].sort());
    s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P2', cards: [b] }));
    expect([s.cards[a]!.zone, s.cards[b]!.zone, s.cards[small]!.zone]).toEqual(['battlefield', 'graveyard', 'battlefield']);
  });

  it('Summon: Valefor: each opponent chooses among their tied creatures; one with a single greatest returns at once', () => {
    let s = newGame(3);
    s.players.P1!.manaPool = { W: 0, U: 1, B: 0, R: 0, G: 0, C: 4 };
    const a = put(s, 'P2', 'ruin-grinder');
    const b = put(s, 'P2', 'ruin-grinder');
    const only = put(s, 'P3', 'ruin-grinder');
    s = untilChoice(castIt(s, put(s, 'P1', 'summon-valefor', 'hand')));
    // The Saga enters; its chapter I trigger resolves.
    s = untilChoice(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'bounce', min: 1, max: 1 });
    expect(s.cards[only]!.zone).toBe('hand');
    s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P2', cards: [a] }));
    expect([s.cards[a]!.zone, s.cards[b]!.zone]).toEqual(['hand', 'battlefield']);
  });

  it('Summon: Esper Valigarmanda: you choose which instant or sorcery to exile from each graveyard, and may cast it later', () => {
    let s = newGame(2);
    s.players.P1!.manaPool = { W: 0, U: 0, B: 0, R: 1, G: 0, C: 3 };
    const mine = put(s, 'P1', 'harmonize', 'graveyard');
    const t1 = put(s, 'P2', 'into-the-story', 'graveyard');
    const t2 = put(s, 'P2', 'giant-growth', 'graveyard');
    const saga = put(s, 'P1', 'summon-esper-valigarmanda', 'hand');
    s = untilChoice(untilChoice(castIt(s, saga)));
    // Your own graveyard has one, so it's exiled at once; P2's has two: you choose.
    expect(s.cards[mine]!.zone).toBe('exile');
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'exile', min: 1, max: 1 });
    s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P1', cards: [t2] }));
    expect([s.cards[t1]!.zone, s.cards[t2]!.zone]).toEqual(['graveyard', 'exile']);
    expect(s.cards[t2]!.linkedExile).toMatchObject({ source: saga });
    expect(s.cards[mine]!.linkedExile).toMatchObject({ source: saga });
  });
});
