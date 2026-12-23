// The fuzz games (`fuzzGames`), shared by the fuzz-*.test.ts files. Each player count and kind of bot is its own
// test file, so vitest plays them side by side, one per worker (in one file they ran one after another).
import { describe, expect, it } from 'vitest';
import { FREE_FOR_ALL, type GameSetup, type Seed } from '@nexus/engine';
import { starterKitDeck, CARD_DEFS } from '@nexus/cards';
import { basicAi, playGame, randomBot, type Bot } from '../src/index.ts';
import { checkInvariants } from '../src/invariants.ts';

// Kept small for everyday test runs; `npm run fuzz` plays thousands.
export const GAMES_PER_SIZE = 12;
// With card characteristics kept during read-only queries (2026-12-23), the whole check takes about 8 minutes on
// the 4-CPU cloud machine (the slowest of these files took 33 minutes before). The limit leaves room for a slow or
// busy machine.
export const TIMEOUT_MS = 2_400_000;

export function setup(players: number, seed: number, rngSeed: Seed = seed): GameSetup {
  return {
    format: FREE_FOR_ALL,
    cardDefs: CARD_DEFS,
    seed: rngSeed,
    players: Array.from({ length: players }, (_, i) => ({ id: `P${i + 1}`, deck: starterKitDeck(i % 2 ? 'UB' : 'RW') })),
    mulligans: true,
  };
}

export function seats(players: number, make: (seed: number) => Bot, seed: number): Record<string, Bot> {
  return Object.fromEntries(Array.from({ length: players }, (_, i) => [`P${i + 1}`, make(seed * 7 + i)]));
}

const BOTS = { 'random bots': randomBot, 'AI bots': basicAi } as const;

/** Twelve Starter Kit games for this many players and kind of bot, checking the invariants after every action. */
export function fuzzGames(players: number, label: keyof typeof BOTS): void {
  const make = BOTS[label];
  describe(`fuzz: ${players}-player games`, () => {
    it(`${label} finish without breaking invariants`, () => {
      for (let seed = 1; seed <= GAMES_PER_SIZE; seed++) {
        const game = playGame(setup(players, seed), seats(players, make, seed), {
          onAction: (state, action) => {
            const problems = checkInvariants(state);
            if (problems.length > 0) {
              throw new Error(`seed ${seed}, after ${JSON.stringify(action)}:\n${problems.join('\n')}`);
            }
          },
        });
        expect(game.finished, `seed ${seed} did not finish`).toBe(true);
      }
    }, TIMEOUT_MS);
  });
}
