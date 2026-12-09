import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/index.ts';
import { act, addMana, eventsOf, newGame, passAll, passUntil, put, setTurn, zoneOf } from './helpers.ts';

const shockPlayer = (target: string) => {
  const s = newGame(3);
  s.players[target]!.life = 2;
  const shock = put(s, 'P1', 'shock', 'hand');
  addMana(s, 'P1', { R: 1 });
  return act(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [{ kind: 'player', player: target }] }).state;
};

describe('elimination in a pod', () => {
  it('a player at 0 life leaves and the game continues', () => {
    let s = shockPlayer('P2');
    const p2Bear = put(s, 'P2', 'bear');
    const r = passAll(s);
    s = r.state;
    expect(eventsOf(r.events, 'PlayerEliminated')).toEqual([{ type: 'PlayerEliminated', player: 'P2', reason: 'life' }]);
    expect(s.pending.kind).toBe('priority');
    expect(s.players.P2!.eliminated).toBe(true);
    // Everything they owned left the battlefield.
    expect(zoneOf(s, p2Bear)).toBe('exile');
  });

  it('eliminated players are skipped in turn order', () => {
    let s = passAll(shockPlayer('P2')).state;
    s = passUntil(s, 'upkeep');
    expect(s.activePlayer).toBe('P3');
  });

  it('the last player standing wins', () => {
    let s = newGame(2);
    s.players.P2!.life = 2;
    const shock = put(s, 'P1', 'shock', 'hand');
    addMana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [{ kind: 'player', player: 'P2' }] }).state;
    const r = passAll(s);
    expect(eventsOf(r.events, 'GameEnded')).toEqual([{ type: 'GameEnded', winner: 'P1' }]);
    expect(r.state.pending).toEqual({ kind: 'gameOver' });
    expect(applyAction(r.state, { type: 'PassPriority', player: 'P1' })).toEqual({ ok: false, error: 'The game is over.' });
  });

  it('everyone losing at once is a draw', () => {
    let s = newGame(2);
    s.players.P1!.life = 1;
    s.players.P2!.life = 1;
    const quake = put(s, 'P1', 'quake', 'hand');
    addMana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: quake }).state;
    const r = passAll(s);
    expect(r.state.winner).toBeNull();
    expect(eventsOf(r.events, 'PlayerEliminated')).toHaveLength(2);
  });

  it('drawing from an empty library loses the game', () => {
    let s = setTurn(newGame(3), 'P1', 'upkeep');
    const p1 = s.players.P1!;
    for (const id of p1.library) s.cards[id]!.zone = 'exile';
    p1.exile.push(...p1.library);
    p1.library = [];
    const r = passAll(s);
    expect(eventsOf(r.events, 'PlayerEliminated')).toEqual([{ type: 'PlayerEliminated', player: 'P1', reason: 'emptyLibrary' }]);
    s = r.state;
    // P1 left during their own turn: it goes on without them (rule 800.4), with P2 getting P1's priority.
    expect([s.activePlayer, s.step, s.pending]).toEqual(['P1', 'draw', { kind: 'priority', player: 'P2', passes: 0 }]);
    expect(s.winner).toBeUndefined();
    // Then P2's turn begins, and P2 draws normally.
    const hand = s.players.P2!.hand.length;
    s = passUntil(passUntil(s, 'upkeep'), 'main1');
    expect([s.activePlayer, s.players.P2!.hand.length]).toEqual(['P2', hand + 1]);
  });

  it('players can concede at any time, even without priority', () => {
    const s = newGame(4);
    const r = act(s, { type: 'Concede', player: 'P3' });
    expect(r.state.players.P3!.eliminated).toBe(true);
    expect(r.state.pending).toEqual({ kind: 'priority', player: 'P1', passes: 0 });
  });

  it('if the active player leaves, their turn goes on without them; their spells leave, the others’ still resolve', () => {
    let s = newGame(3);
    const shock = put(s, 'P1', 'shock', 'hand');
    addMana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [{ kind: 'player', player: 'P3' }] }).state;
    s = act(s, { type: 'PassPriority', player: 'P1' }).state;
    const second = put(s, 'P2', 'shock', 'hand');
    addMana(s, 'P2', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: second, targets: [{ kind: 'player', player: 'P3' }] }).state;
    s = act(s, { type: 'Concede', player: 'P1' }).state;
    // Still P1's turn (rule 800.4); P1's Shock left the game with them, P2's stays on the stack.
    expect([s.activePlayer, s.stack.length, zoneOf(s, shock), s.pending]).toEqual(['P1', 1, 'exile', { kind: 'priority', player: 'P2', passes: 0 }]);
    s = passAll(s).state;
    expect(s.players.P3!.life).toBe(18);
    // The rest of P1's turn happens without an active player, then P2's turn begins.
    s = passUntil(s, 'end');
    expect([s.activePlayer, s.step, s.pending.kind === 'priority' && s.pending.player]).toEqual(['P1', 'end', 'P2']);
    s = passUntil(s, 'upkeep');
    expect(s.activePlayer).toBe('P2');
  });

  it('a player who leaves mid-round: the passes others made still count (rule 117.4)', () => {
    let s = newGame(4);
    const shock = put(s, 'P1', 'shock', 'hand');
    addMana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [{ kind: 'player', player: 'P4' }] }).state;
    s = act(s, { type: 'PassPriority', player: 'P1' }).state;
    s = act(s, { type: 'PassPriority', player: 'P2' }).state;
    // P2 had passed; leaving, their pass no longer counts, but P1's does.
    s = act(s, { type: 'Concede', player: 'P2' }).state;
    expect(s.pending).toEqual({ kind: 'priority', player: 'P3', passes: 1 });
    s = act(s, { type: 'PassPriority', player: 'P3' }).state;
    expect([s.stack.length, s.pending]).toEqual([1, { kind: 'priority', player: 'P4', passes: 2 }]);
    s = act(s, { type: 'PassPriority', player: 'P4' }).state;
    expect([s.stack.length, s.players.P4!.life]).toEqual([0, 18]);
  });

  it('a player who leaves while they have priority: it passes to the next player in turn order (rule 800.4a)', () => {
    let s = newGame(3);
    const shock = put(s, 'P1', 'shock', 'hand');
    addMana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [{ kind: 'player', player: 'P3' }] }).state;
    s = act(s, { type: 'PassPriority', player: 'P1' }).state;
    s = act(s, { type: 'Concede', player: 'P2' }).state;
    expect(s.pending).toEqual({ kind: 'priority', player: 'P3', passes: 1 });
    s = act(s, { type: 'PassPriority', player: 'P3' }).state;
    expect([s.stack.length, s.players.P3!.life]).toEqual([0, 18]);
  });

  it('the active player leaves while declaring attackers: nobody attacks, and the turn goes on', () => {
    let s = newGame(3);
    put(s, 'P1', 'bear');
    s = passUntil(s, 'declareAttackers');
    expect(s.pending).toEqual({ kind: 'declareAttackers', player: 'P1' });
    s = act(s, { type: 'Concede', player: 'P1' }).state;
    expect([s.activePlayer, s.step, s.combat, s.pending]).toEqual(['P1', 'endCombat', null, { kind: 'priority', player: 'P2', passes: 0 }]);
  });

  it('the active player leaves while discarding to hand size: the cleanup step ends and the next turn begins', () => {
    let s = setTurn(newGame(3), 'P1', 'end');
    while (s.players.P1!.hand.length < 9) put(s, 'P1', 'bear', 'hand');
    s = passAll(s).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'handSize', player: 'P1' });
    s = act(s, { type: 'Concede', player: 'P1' }).state;
    expect([s.activePlayer, s.step]).toEqual(['P2', 'upkeep']);
  });

  it('removes attacks against a player who leaves mid-combat', () => {
    let s = newGame(3);
    const bear = put(s, 'P1', 'bear');
    const ogre = put(s, 'P1', 'ogre');
    s = passUntil(s, 'declareAttackers');
    s = act(s, {
      type: 'DeclareAttackers',
      player: 'P1',
      attacks: [
        { attacker: bear, defender: 'P2' },
        { attacker: ogre, defender: 'P3' },
      ],
    }).state;
    s = act(s, { type: 'Concede', player: 'P2' }).state;
    expect(s.combat!.attacks).toEqual([{ attacker: ogre, defender: 'P3' }]);
    s = passAll(s).state;
    expect(s.pending).toEqual({ kind: 'declareBlockers', player: 'P3' });
  });
});
