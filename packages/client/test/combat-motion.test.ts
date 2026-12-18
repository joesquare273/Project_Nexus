import { describe, expect, it } from 'vitest';
import { createGame, FREE_FOR_ALL, type Action, type GameState } from '@nexus/engine';
import { CARD_DEFS } from '@nexus/cards';
import { passiveBot } from '@nexus/bots';
import { moveCard } from '../../engine/src/state.ts';
import { flightFrames, uprightBox, type Face } from '../src/components/Flights.tsx';
import { HIT_MS, HOLD_MS, LUNGE_MS } from '../src/components/boardEls.ts';
import { GameSession } from '../src/game/session.ts';

describe('combat motion: timing', () => {
  it('lands the hit when the lunge reaches its target, and keeps a destroyed card in place until after it', () => {
    expect(HIT_MS).toBe(Math.round(LUNGE_MS * 0.4));
    expect(HOLD_MS).toBeGreaterThan(HIT_MS + 300);
  });
});

describe('combat motion: a card leaving the battlefield flies as it was drawn', () => {
  // A tapped permanent's picture: 84 wide, 60 tall, sideways.
  const sideways: Face = { left: 100, top: 200, width: 84, height: 60, turned: true };
  const pile: Face = { left: 500, top: 40, width: 40, height: 56 };

  it('draws the copy of a tapped card upright, centered on its sideways picture', () => {
    expect(uprightBox(sideways)).toEqual({ left: 112, top: 188, width: 60, height: 84 });
    expect(uprightBox(pile)).toEqual({ left: 500, top: 40, width: 40, height: 56 });
  });
  it('starts turned sideways and lands upright on the pile', () => {
    const frames = flightFrames(sideways, pile);
    expect(frames[0]!.transform).toBe('translate(0px, 0px) rotate(90deg) scale(1, 1)');
    expect(frames[1]!.transform).toContain('rotate(45deg)');
    // From center (142, 230) to (520, 68), shrinking from 60x84 to 40x56.
    expect(frames[2]!.transform).toBe('translate(378px, -162px) rotate(0deg) scale(0.667, 0.667)');
  });
  it("doesn't turn an untapped card, and lands sideways on a tapped one", () => {
    expect(flightFrames(pile, pile)[2]!.transform).toBe('translate(0px, 0px) rotate(0deg) scale(1, 1)');
    expect(flightFrames(pile, sideways)[2]!.transform).toContain('rotate(90deg)');
  });
});

/** You with Lightning Bolt and a Mountain; Bot1 with Goobbue Gardener (a 1/3) to aim it at. */
function boltGame(): { session: GameSession; bolt: string; mountain: string; target: string } {
  const { state: s } = createGame({
    format: FREE_FOR_ALL,
    cardDefs: CARD_DEFS,
    players: ['You', 'Bot1'].map((id) => ({ id, deck: Array(30).fill('mountain') })),
    seed: 1,
    skipDeckValidation: true,
  });
  const add = (st: GameState, owner: string, defId: string, zone: 'hand' | 'battlefield') => {
    const id = st.players[owner]!.library[0]!;
    st.cards[id]!.defId = defId;
    moveCard({ s: st, ev: [] }, id, zone);
    st.cards[id]!.summoningSick = false;
    return id;
  };
  const bolt = add(s, 'You', 'lightning-bolt', 'hand');
  const mountain = add(s, 'You', 'mountain', 'battlefield');
  const target = add(s, 'Bot1', 'goobbue-gardener', 'battlefield');
  s.activePlayer = 'You';
  s.turnNumber = 2;
  s.step = 'main1';
  s.pending = { kind: 'priority', player: 'You', passes: 0 };
  return { session: new GameSession({ deck: 'RW', opponents: 1, seed: 1, bot: 'ai' }, { state: s, bots: { Bot1: passiveBot() } }), bolt, mountain, target };
}

describe('combat motion: the session marks a card destroyed by damage', () => {
  it('a creature that dies to the damage it was dealt waits for the hit; nothing else does', () => {
    const { session, bolt, target } = boltGame();
    const play = session.plays().find((p) => p.card === bolt)!;
    const choice = play.choices.find((c) => c.action.type === 'CastSpell' && JSON.stringify(c.action).includes(target)) ?? play.choices[0]!;
    expect(session.submit([...choice.taps, choice.action])).toBeNull();
    // Targets chosen after casting, if the board asks for them.
    for (let guard = 0; guard < 20 && session.state.pending.kind !== 'priority'; guard++) {
      const pick = session.legal().find((a) => JSON.stringify(a).includes(target)) ?? session.legal()[0]!;
      expect(session.submit([pick as Action])).toBeNull();
    }
    for (let guard = 0; guard < 50 && session.state.cards[target]!.zone === 'battlefield'; guard++) {
      if (session.advance() === 'you') session.submit([{ type: 'PassPriority', player: 'You' }]);
    }
    expect(session.state.cards[target]!.zone).toBe('graveyard');
    expect(session.impacts.at(-1)).toMatchObject({ kind: 'damage', card: target, text: '-3' });
    expect(session.moves.find((m) => m.card === target)).toMatchObject({ from: 'battlefield', to: 'graveyard', afterHit: true });
    // The spell itself and the land never were.
    expect(session.moves.filter((m) => m.card !== target).every((m) => !m.afterHit)).toBe(true);
  });
});
