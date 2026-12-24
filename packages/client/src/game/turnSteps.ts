// The phase bar, the prompt's "your move" chip and the banner as each turn
// starts: what they say. The steps are grouped into Magic's five phases
// (rule 500.1); the untap and cleanup steps have no priority (rules 502.4,
// 514.3), so they aren't shown.

import { STEPS, type PlayerId, type Step } from '@nexus/engine';

export interface PhaseGroup {
  /** The phase's name (rule 500.1), for screen readers. */
  phase: string;
  steps: [Step, string][];
}

export const PHASE_GROUPS: PhaseGroup[] = [
  { phase: 'Beginning phase', steps: [['upkeep', 'Upkeep'], ['draw', 'Draw']] },
  { phase: 'First main phase', steps: [['main1', 'Main 1']] },
  {
    phase: 'Combat phase',
    steps: [
      ['beginCombat', 'Combat'],
      ['declareAttackers', 'Attack'],
      ['declareBlockers', 'Block'],
      ['combatDamage', 'Damage'],
      ['endCombat', 'End combat'],
    ],
  },
  { phase: 'Second main phase', steps: [['main2', 'Main 2']] },
  { phase: 'Ending phase', steps: [['end', 'End']] },
];

/** Where `step` is in this turn: done already, now, or still to come. */
export function stepState(step: Step, current: Step): 'past' | 'current' | 'next' {
  const a = STEPS.indexOf(step);
  const b = STEPS.indexOf(current);
  return a < b ? 'past' : a === b ? 'current' : 'next';
}

/**
 * The prompt's chip: "Your move" when the game waits on you (or on the player
 * you control this turn: "Your move for Bot1"), else whose move it is. Null
 * once the game is over, or while your own next decision is on its way.
 */
export function moveChip(o: { over: boolean; yourMove: boolean; decider: PlayerId | null; actor: PlayerId; you: PlayerId }): { yours: boolean; label: string } | null {
  if (o.over || !o.decider) return null;
  if (o.yourMove) return { yours: true, label: o.actor === o.you ? 'Your move' : `Your move for ${o.actor}` };
  if (o.decider === o.you) return null;
  return { yours: false, label: `${o.decider}'s move` };
}

/**
 * The phase bar's priority label. Yours (in gold) shows only while the game waits on you; while it passes priority
 * for you because there's nothing you can do, the label says nothing, so it doesn't flash on and off as the game
 * moves on (user, 2026-12-24). Another player's priority or decision is always named.
 */
export function priorityLabel(o: { kind: 'priority' | 'decision' | 'gameOver'; player: PlayerId | null; yourMove: boolean; you: PlayerId }): { yours: boolean; label: string } | null {
  if (o.kind === 'gameOver' || !o.player) return { yours: false, label: 'Game over' };
  if (o.player === o.you) return o.yourMove ? { yours: true, label: o.kind === 'priority' ? 'You have priority' : 'Your decision' } : null;
  return { yours: false, label: o.kind === 'priority' ? `${o.player} has priority` : `${o.player}'s decision` };
}

/** The banner as a turn starts: "Your turn" or "Bot2's turn", the turn's number, and who controls it (The Dominion Bracelet). */
export function turnBanner(o: { active: PlayerId; you: PlayerId; turn: number; controlledBy?: PlayerId | null }): { title: string; sub: string } {
  const title = o.active === o.you ? 'Your turn' : `${o.active}'s turn`;
  const control = o.controlledBy && o.controlledBy !== o.active ? ` · ${o.controlledBy === o.you ? 'you control it' : `${o.controlledBy} controls it`}` : '';
  return { title, sub: `Turn ${o.turn}${control}` };
}
