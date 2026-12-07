// "You may" and "target opponent may": the player decides, not the engine.
import { describe, expect, it } from 'vitest';
import { applyAction, getLegalActions, type Action, type GameState } from '@nexus/engine';
import { newGame, put } from './kit-helpers.ts';

function apply(s: GameState, a: Action | undefined): GameState {
  if (!a) throw new Error('No such action');
  const r = applyAction(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
function untilChoice(s: GameState): GameState {
  for (let i = 0; i < 20 && s.pending.kind === 'priority' && s.stack.length; i++) s = apply(s, { type: 'PassPriority', player: s.pending.player });
  return s;
}
const pool = (s: GameState, m: Partial<Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>>) => { s.players.P1!.manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...m }; };

describe('optional effects are the player’s choice', () => {
  it('Tataru Taru: you draw; the target opponent may decline to draw', () => {
    let s = newGame();
    pool(s, { W: 1, C: 1 });
    put(s, 'P1', 'island', 'library');
    const tataru = put(s, 'P1', 'tataru-taru', 'hand');
    s = untilChoice(untilChoice(apply(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === tataru))));
    const mine = s.players.P1!.hand.length;
    const theirs = s.players.P2!.hand.length;
    expect(mine).toBe(1);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'mayDraw', min: 0, max: 1 });
    s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P2', cards: [] }));
    expect(s.players.P2!.hand.length).toBe(theirs);
  });

  it('Tataru Taru: an opponent who accepts draws a card', () => {
    let s = newGame();
    pool(s, { W: 1, C: 1 });
    const tataru = put(s, 'P1', 'tataru-taru', 'hand');
    s = untilChoice(untilChoice(apply(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === tataru))));
    const theirs = s.players.P2!.hand.length;
    s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P2', cards: [tataru] }));
    expect(s.players.P2!.hand.length).toBe(theirs + 1);
  });

  it('Weftwalking: the first spell may be free, or you may pay its mana cost', () => {
    let s = newGame();
    put(s, 'P1', 'weftwalking');
    put(s, 'P1', 'rank-rat');
    const growth = put(s, 'P1', 'giant-growth', 'hand');
    pool(s, { G: 1 });
    const casts = getLegalActions(s).filter((a) => a.type === 'CastSpell' && a.card === growth);
    expect(casts.map((a) => a.type === 'CastSpell' && !!a.payNormally).sort()).toEqual([false, true]);
    // Paying for it: the mana is spent.
    s = apply(s, casts.find((a) => a.type === 'CastSpell' && a.payNormally));
    expect(s.players.P1!.manaPool.G).toBe(0);
  });

  it('Weftwalking: the free cast spends no mana', () => {
    let s = newGame();
    put(s, 'P1', 'weftwalking');
    put(s, 'P1', 'rank-rat');
    const growth = put(s, 'P1', 'giant-growth', 'hand');
    pool(s, { G: 1 });
    s = apply(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === growth && !a.payNormally));
    expect(s.players.P1!.manaPool.G).toBe(1);
  });

  it('Scholar of New Horizons: behind on lands, you may put the Plains onto the battlefield tapped, or keep it in hand', () => {
    for (const onto of [true, false]) {
      let s = newGame();
      const scholar = put(s, 'P1', 'scholar-of-new-horizons', 'battlefield', { counters: 1 } as never);
      s.cards[scholar]!.counters = 1 as never;
      const plains = put(s, 'P1', 'plains', 'library');
      put(s, 'P2', 'forest');
      const act = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === scholar);
      s = untilChoice(apply(s, act));
      // Paying "remove a counter" may ask which permanent; then the search.
      for (let i = 0; i < 4 && s.pending.kind === 'chooseCards' && s.pending.purpose !== 'search'; i++) s = untilChoice(apply(s, getLegalActions(s).find((a) => a.type === 'ChooseCards' && a.cards.length > 0)));
      expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'search' });
      s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P1', cards: [plains] }));
      expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'battlefield', min: 0, enterTapped: true });
      s = untilChoice(apply(s, { type: 'ChooseCards', player: 'P1', cards: onto ? [plains] : [] }));
      expect(s.cards[plains]!.zone).toBe(onto ? 'battlefield' : 'hand');
      if (onto) expect(s.cards[plains]!.tapped).toBe(true);
    }
  });
});
