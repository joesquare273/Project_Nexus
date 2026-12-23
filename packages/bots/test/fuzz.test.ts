// Replays and the AI's strength. The fuzz games themselves are in fuzz-*.test.ts (fuzz-games.ts), one file each.
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { applyAction, createGame, seedFromBytes, type Seed } from '@nexus/engine';
import { basicAi, playGame, randomBot } from '../src/index.ts';
import { seats, setup, TIMEOUT_MS } from './fuzz-games.ts';

describe('replays', () => {
  it('re-simulating the action log reproduces the exact game', () => {
    const original = playGame(setup(3, 99), seats(3, basicAi, 99));
    let { state } = createGame(setup(3, 99));
    for (const action of original.actions) {
      const r = applyAction(state, action);
      if (!r.ok) throw new Error(r.error);
      state = r.state;
    }
    expect(state).toEqual(original.state);
    // A whole 3-player game, played and then replayed: about 5 seconds on a slower machine.
  }, 60_000);

  it('a 128-bit seed (as online games use) replays identically, also through JSON', () => {
    const seed = seedFromBytes(randomBytes(16));
    const original = playGame(setup(2, 0, seed), seats(2, randomBot, 5));
    // Replaying the action log from the same seed gives the same game.
    let { state } = createGame(setup(2, 0, seed));
    const half = Math.floor(original.actions.length / 2);
    original.actions.forEach((action, i) => {
      // A saved and reloaded game (as a server might store it) carries on identically.
      if (i === half) state = JSON.parse(JSON.stringify(state));
      const r = applyAction(state, action);
      if (!r.ok) throw new Error(r.error);
      state = r.state;
    });
    expect(state).toEqual(original.state);
    // Another seed deals a different game.
    const deal = (s: Seed) => {
      const g = createGame(setup(2, 0, s)).state;
      return g.players.P1!.library.map((id) => g.cards[id]!.defId);
    };
    expect(deal(seed)).toEqual(deal(seed));
    expect(deal(seedFromBytes(randomBytes(16)))).not.toEqual(deal(seed));
  }, TIMEOUT_MS);
});

describe('basic AI', () => {
  it('beats a random bot most of the time', () => {
    let wins = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const game = playGame(setup(2, seed), { P1: basicAi(), P2: randomBot(seed) });
      if (game.state.winner === 'P1') wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(8);
    // Ten whole games: about 5-6 seconds on a slower machine, past vitest's default 5.
  }, 60_000);
});
