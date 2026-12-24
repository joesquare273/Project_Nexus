// The phase bar, the prompt's "your move" chip and the turn banner (game/turnSteps.ts).
import { describe, expect, it } from 'vitest';
import { STEPS } from '@nexus/engine';
import { PHASE_GROUPS, moveChip, priorityLabel, stepState, turnBanner } from '../src/game/turnSteps.ts';

describe('the phase bar', () => {
  it('shows every step with priority, in order, in the five phases', () => {
    expect(PHASE_GROUPS.map((g) => g.phase)).toEqual(['Beginning phase', 'First main phase', 'Combat phase', 'Second main phase', 'Ending phase']);
    // Untap and cleanup have no priority (rules 502.4, 514.3).
    expect(PHASE_GROUPS.flatMap((g) => g.steps.map(([s]) => s))).toEqual(STEPS.filter((s) => s !== 'untap' && s !== 'cleanup'));
  });

  it('marks the steps already done this turn, the current one, and the ones to come', () => {
    expect(stepState('upkeep', 'declareBlockers')).toBe('past');
    expect(stepState('declareBlockers', 'declareBlockers')).toBe('current');
    expect(stepState('main2', 'declareBlockers')).toBe('next');
    // In the untap step everything is still to come; in cleanup, everything is done.
    expect(stepState('upkeep', 'untap')).toBe('next');
    expect(stepState('end', 'cleanup')).toBe('past');
  });
});

describe('the prompt\'s chip', () => {
  const base = { over: false, actor: 'P1', you: 'P1' };
  it('says when it\'s your move, and whose move it is otherwise', () => {
    expect(moveChip({ ...base, yourMove: true, decider: 'P1' })).toEqual({ yours: true, label: 'Your move' });
    expect(moveChip({ ...base, yourMove: false, decider: 'Bot1' })).toEqual({ yours: false, label: "Bot1's move" });
    // The Dominion Bracelet: you decide for the player you control.
    expect(moveChip({ ...base, actor: 'Bot1', yourMove: true, decider: 'P1' })).toEqual({ yours: true, label: 'Your move for Bot1' });
  });

  it('says nothing once the game is over, or while your next decision is on its way', () => {
    expect(moveChip({ ...base, over: true, yourMove: false, decider: null })).toBeNull();
    expect(moveChip({ ...base, yourMove: false, decider: 'P1' })).toBeNull();
  });
});

describe('the priority label', () => {
  const you = 'P1';
  it('shows your priority, in gold, only while the game waits on you', () => {
    expect(priorityLabel({ kind: 'priority', player: 'P1', yourMove: true, you })).toEqual({ yours: true, label: 'You have priority' });
    expect(priorityLabel({ kind: 'decision', player: 'P1', yourMove: true, you })).toEqual({ yours: true, label: 'Your decision' });
  });

  it("says nothing while the game passes priority for you, so it doesn't flash on and off", () => {
    expect(priorityLabel({ kind: 'priority', player: 'P1', yourMove: false, you })).toBeNull();
    expect(priorityLabel({ kind: 'decision', player: 'P1', yourMove: false, you })).toBeNull();
  });

  it("names another player's priority or decision, and the end of the game", () => {
    expect(priorityLabel({ kind: 'priority', player: 'Bot1', yourMove: false, you })).toEqual({ yours: false, label: 'Bot1 has priority' });
    expect(priorityLabel({ kind: 'decision', player: 'Bot1', yourMove: false, you })).toEqual({ yours: false, label: "Bot1's decision" });
    expect(priorityLabel({ kind: 'gameOver', player: null, yourMove: false, you })).toEqual({ yours: false, label: 'Game over' });
  });
});

describe('the turn banner', () => {
  it('names whose turn starts, its number, and who controls it', () => {
    expect(turnBanner({ active: 'P1', you: 'P1', turn: 5 })).toEqual({ title: 'Your turn', sub: 'Turn 5' });
    expect(turnBanner({ active: 'Bot2', you: 'P1', turn: 6 })).toEqual({ title: "Bot2's turn", sub: 'Turn 6' });
    expect(turnBanner({ active: 'Bot2', you: 'P1', turn: 7, controlledBy: 'P1' })).toEqual({ title: "Bot2's turn", sub: 'Turn 7 · you control it' });
    expect(turnBanner({ active: 'P1', you: 'P1', turn: 8, controlledBy: 'Bot1' })).toEqual({ title: 'Your turn', sub: 'Turn 8 · Bot1 controls it' });
  });
});
