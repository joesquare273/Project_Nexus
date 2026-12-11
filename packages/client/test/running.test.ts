// "Your games" on the Home page: the labels for each running table or draft event.
import { describe, expect, it } from 'vitest';
import type { RunningGame } from '@nexus/server/protocol';
import { runningSince, runningStatus, runningTitle, runningWith } from '../src/game/running.ts';

const table: RunningGame = { kind: 'table', code: 'C7KQ2MX', phase: 'playing', format: 'commander', others: ['Ann', 'Chocobo Bot'], yourMove: true, turn: 7, updatedAt: 0 };
const draft: RunningGame = { kind: 'event', code: 'D4PLX9Q', phase: 'drafting', set: 'fin', setName: 'Final Fantasy', others: ['Moogle Bot', 'Chocobo Bot', 'Cactuar Bot'], yourMove: false, round: 0, rounds: 2, updatedAt: 0 };

describe('"Your games" labels', () => {
  it('names the table or the draft, and who else is there', () => {
    expect(runningTitle(table)).toBe('Commander table');
    expect(runningTitle({ ...table, format: 'constructed' })).toBe('60-card table');
    expect(runningTitle(draft)).toBe('Final Fantasy draft');
    expect(runningWith(table)).toBe('with Ann and Chocobo Bot');
    expect(runningWith(draft)).toBe('with Moogle Bot, Chocobo Bot and Cactuar Bot');
    expect(runningWith({ ...table, others: ['Ann'] })).toBe('with Ann');
  });

  it('says where it stands and whether it waits on you', () => {
    expect(runningStatus(table)).toBe('Turn 7 · your move');
    expect(runningStatus({ ...table, yourMove: false })).toBe('Turn 7 · waiting on another player');
    expect(runningStatus({ ...table, phase: 'finished', yourMove: false })).toBe('Finished');
    expect(runningStatus(draft)).toBe('Drafting');
    expect(runningStatus({ ...draft, yourMove: true })).toBe('Drafting · your pick');
    expect(runningStatus({ ...draft, phase: 'building', yourMove: true })).toBe('Deckbuilding · finish your deck');
    expect(runningStatus({ ...draft, phase: 'building' })).toBe('Deckbuilding · waiting on the others');
    expect(runningStatus({ ...draft, phase: 'playing', round: 2, yourMove: true })).toBe('Round 2 of 2 · your move');
    expect(runningStatus({ ...draft, phase: 'finished' })).toBe('Finished · see the results');
  });

  it('says how long ago it last changed', () => {
    const now = 10 * 24 * 3_600_000;
    expect(runningSince(now - 20_000, now)).toBe('just now');
    expect(runningSince(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(runningSince(now - 2 * 3_600_000, now)).toBe('2 h ago');
    expect(runningSince(now - 30 * 3_600_000, now)).toBe('1 day ago');
    expect(runningSince(now - 3 * 24 * 3_600_000, now)).toBe('3 days ago');
    expect(runningSince(now + 5000, now)).toBe('just now');
  });
});
