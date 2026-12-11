// Choosing counters: "remove X counters" costs (Moxite Refinery, Tekuthal) and proliferate's players online.
import { describe, expect, it } from 'vitest';
import { AliasBook, playerUpdate, type Action } from '@nexus/engine';
import type { ClientMessage, ServerMessage } from '@nexus/server/protocol';
import { act, mana, newGame, put } from '../../bots/test/kit-helpers.ts';
import { countersLeft, withCounterRemovals } from '../src/game/choices.ts';
import { OnlineSession, type GameLink } from '../src/game/online.ts';
import { YOU } from '../src/game/session.ts';

describe('choosing the counters a cost removes', () => {
  const pool = [{ card: 'cat', kind: '+1/+1' as const, count: 2 }, { card: 'rock', kind: 'charge' as const, count: 1 }];

  it('countersLeft: what is still there once some are chosen', () => {
    expect(countersLeft(pool, [])).toEqual(pool);
    expect(countersLeft(pool, [{ card: 'rock', kind: 'charge' }, { card: 'cat', kind: '+1/+1' }])).toEqual([{ card: 'cat', kind: '+1/+1', count: 1 }]);
  });

  it('withCounterRemovals: the chosen counters replace the default, and the pool is dropped', () => {
    const choice = { taps: [], targets: [], action: { type: 'ActivateAbility', player: 'P1', card: 'tek', ability: 0, counterRemovals: [{ card: 'cat', kind: '+1/+1' }], counterPool: pool } };
    const [out] = withCounterRemovals([choice], [{ card: 'rock', kind: 'charge' }]);
    expect(out!.action).toEqual({ type: 'ActivateAbility', player: 'P1', card: 'tek', ability: 0, counterRemovals: [{ card: 'rock', kind: 'charge' }] });
    // Other plays are left alone.
    const cast = { taps: [], targets: [], action: { type: 'CastSpell', player: 'P1', card: 'x' } };
    expect(withCounterRemovals([cast], [])[0]).toBe(cast);
  });
});

describe('proliferate online', () => {
  it('choosing an opponent (shown by name) sends their seat to the server', () => {
    let s = newGame();
    s.players.P2!.poison = 3;
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { U: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] });
    for (let i = 0; i < 6 && s.pending.kind !== 'chooseCards'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'proliferate', cards: ['P2'] });
    let n = 0;
    const update = playerUpdate(s, 'P1', new AliasBook(() => `alias${n++}`), []);
    const sent: ClientMessage[] = [];
    const link: GameLink = { send: (m) => sent.push(m), listen: (_l: (m: ServerMessage) => void) => {}, close: () => {}, onClose: () => {} };
    const session = new OnlineSession(link, { type: 'update', version: 0, seat: 'P1', names: { P1: 'Me', P2: 'Opponent' }, ackSeq: 0, update }, 'RW', 'constructed');
    expect(session.state.pending).toMatchObject({ kind: 'chooseCards', cards: ['Opponent'] });
    const choose: Action = { type: 'ChooseCards', player: YOU, cards: ['Opponent'] };
    expect(session.submit([choose])).toBeNull();
    const batch = sent[0] as Extract<ClientMessage, { type: 'actions' }>;
    expect(batch.actions).toEqual([{ type: 'ChooseCards', player: 'P1', cards: ['P2'] }]);
  });
});
