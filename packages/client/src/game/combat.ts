// Combat on the board: which lines to draw (each attacker to the player or
// planeswalker it attacks, each blocker to the attacker it blocks), where a
// line meets a card's edge, and how far a creature lunges as it deals combat
// damage. The engine's combat state decides everything; this only draws it.

import type { GameView, InstanceId, PlayerId } from '@nexus/engine';

export type CombatEnd = { card: InstanceId } | { player: PlayerId };

export interface CombatLink {
  /** Stable while the link lasts (a key for the drawing). */
  key: string;
  kind: 'attack' | 'block';
  from: InstanceId;
  to: CombatEnd;
  /** An attacker that has been blocked: its line to the player is still drawn, faintly (it's still attacking them). */
  blocked?: boolean;
  /** Being chosen now (your attackers or blockers before you confirm). */
  planned?: boolean;
}

/** Your attacks and blocks as you choose them, before they're declared. */
export interface PlannedCombat {
  attacks: { attacker: InstanceId; defender: PlayerId; planeswalker?: InstanceId }[];
  blocks: { blocker: InstanceId; attacker: InstanceId }[];
}

/** The lines for a combat: declared attacks and blocks, then the ones you're choosing. */
export function combatLinks(combat: GameView['combat'], planned: PlannedCombat = { attacks: [], blocks: [] }): CombatLink[] {
  const links: CombatLink[] = [];
  const removed = new Set(combat?.planeswalkersRemoved ?? []);
  const blocked = new Set([...(combat?.blockedAttackers ?? []), ...(combat?.blocks ?? []).map((b) => b.attacker)]);
  const declared = new Set<InstanceId>();
  for (const a of combat?.attacks ?? []) {
    declared.add(a.attacker);
    // A creature whose planeswalker left combat attacks nothing (rule 506.4c).
    if (a.planeswalker && removed.has(a.planeswalker)) continue;
    links.push({ key: `attack:${a.attacker}`, kind: 'attack', from: a.attacker, to: a.planeswalker ? { card: a.planeswalker } : { player: a.defender }, ...(blocked.has(a.attacker) ? { blocked: true } : {}) });
  }
  const blocking = new Set<string>();
  for (const b of combat?.blocks ?? []) {
    blocking.add(`${b.blocker}>${b.attacker}`);
    links.push({ key: `block:${b.blocker}>${b.attacker}`, kind: 'block', from: b.blocker, to: { card: b.attacker } });
  }
  for (const a of planned.attacks) {
    if (declared.has(a.attacker)) continue;
    links.push({ key: `plan-attack:${a.attacker}`, kind: 'attack', from: a.attacker, to: a.planeswalker ? { card: a.planeswalker } : { player: a.defender }, planned: true });
  }
  for (const b of planned.blocks) {
    if (blocking.has(`${b.blocker}>${b.attacker}`)) continue;
    links.push({ key: `plan-block:${b.blocker}>${b.attacker}`, kind: 'block', from: b.blocker, to: { card: b.attacker }, planned: true });
  }
  return links;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}

export const center = (b: Box): Point => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });

/** Where the line from the box's center toward `toward` leaves the box (`gap` further out), so lines start and end at card edges. */
export function edgePoint(b: Box, toward: Point, gap = 4): Point {
  const c = center(b);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const sx = dx === 0 ? Infinity : (b.width / 2 + gap) / Math.abs(dx);
  const sy = dy === 0 ? Infinity : (b.height / 2 + gap) / Math.abs(dy);
  const t = Math.min(sx, sy, 1);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** How far a creature lunges toward what it deals combat damage to: part of the way, at most `max` pixels. */
export function lungeOffset(from: Point, to: Point, max = 34): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return { x: 0, y: 0 };
  const len = Math.min(max, d * 0.35);
  return { x: (dx / d) * len, y: (dy / d) * len };
}
