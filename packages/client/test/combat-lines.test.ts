// Combat on the board (game/combat.ts): the lines between attackers, blockers
// and what they attack, where lines meet card edges, and the damage lunge.
import { describe, expect, it } from 'vitest';
import type { GameView } from '@nexus/engine';
import { combatLinks, edgePoint, lungeOffset } from '../src/game/combat.ts';

const combat = (c: Partial<NonNullable<GameView['combat']>>): GameView['combat'] => ({ attacks: [], blocks: [], blockersPending: [], ...c }) as GameView['combat'];

describe('combat lines', () => {
  it('no combat, no lines', () => {
    expect(combatLinks(null)).toEqual([]);
  });

  it('each attacker to the player or planeswalker it attacks; each blocker to the attacker it blocks', () => {
    const links = combatLinks(combat({
      attacks: [{ attacker: 'a1', defender: 'Bot1' }, { attacker: 'a2', defender: 'Bot2', planeswalker: 'pw' }],
      blocks: [{ blocker: 'b1', attacker: 'a1' }, { blocker: 'b2', attacker: 'a1' }],
    }));
    expect(links).toEqual([
      { key: 'attack:a1', kind: 'attack', from: 'a1', to: { player: 'Bot1' }, blocked: true },
      { key: 'attack:a2', kind: 'attack', from: 'a2', to: { card: 'pw' } },
      { key: 'block:b1>a1', kind: 'block', from: 'b1', to: { card: 'a1' } },
      { key: 'block:b2>a1', kind: 'block', from: 'b2', to: { card: 'a1' } },
    ]);
  });

  it('an attacker stays blocked after its blockers leave; one whose planeswalker left combat attacks nothing (rule 506.4c)', () => {
    const links = combatLinks(combat({
      attacks: [{ attacker: 'a1', defender: 'Bot1' }, { attacker: 'a2', defender: 'Bot1', planeswalker: 'pw' }],
      blockedAttackers: ['a1'],
      planeswalkersRemoved: ['pw'],
    }));
    expect(links).toEqual([{ key: 'attack:a1', kind: 'attack', from: 'a1', to: { player: 'Bot1' }, blocked: true }]);
  });

  it('your attackers and blockers as you choose them, without repeating declared ones', () => {
    const links = combatLinks(combat({ attacks: [{ attacker: 'x', defender: 'You' }] }), {
      attacks: [{ attacker: 'a1', defender: 'Bot2' }, { attacker: 'a2', defender: 'Bot1', planeswalker: 'pw' }],
      blocks: [{ blocker: 'b1', attacker: 'x' }],
    });
    expect(links.filter((l) => l.planned).map((l) => [l.key, l.to])).toEqual([
      ['plan-attack:a1', { player: 'Bot2' }],
      ['plan-attack:a2', { card: 'pw' }],
      ['plan-block:b1>x', { card: 'x' }],
    ]);
    expect(combatLinks(combat({ blocks: [{ blocker: 'b1', attacker: 'x' }] }), { attacks: [], blocks: [{ blocker: 'b1', attacker: 'x' }] }).filter((l) => l.planned)).toEqual([]);
  });
});

describe('line ends and the lunge', () => {
  const box = { left: 0, top: 0, width: 100, height: 140 };
  it('a line leaves a card at its edge, toward the other end', () => {
    expect(edgePoint(box, { x: 50, y: -500 }, 0)).toEqual({ x: 50, y: 0 });
    expect(edgePoint(box, { x: 1000, y: 70 }, 0)).toEqual({ x: 100, y: 70 });
    expect(edgePoint(box, { x: 50, y: 1000 }, 4)).toEqual({ x: 50, y: 144 });
    // A point inside the card: the line starts there.
    expect(edgePoint(box, { x: 60, y: 80 })).toEqual({ x: 60, y: 80 });
  });

  it('a creature lunges part of the way toward what it hits, never far', () => {
    expect(lungeOffset({ x: 0, y: 0 }, { x: 0, y: -40 })).toEqual({ x: 0, y: -14 });
    const far = lungeOffset({ x: 0, y: 0 }, { x: 300, y: 400 });
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(34);
    expect(lungeOffset({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({ x: 0, y: 0 });
  });
});
