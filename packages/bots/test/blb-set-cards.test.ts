// Bloomburrow main set cards, built group by group (docs/bloomburrow.md).
// Group BLB1: the nine lands (the five Villages, Fountainport, Hidden Grotto, Three Tree City, Uncharted Haven).

import { describe, expect, it } from 'vitest';
import { getLegalActions, hasKeyword, powerOf, toughnessOf, type Action, type CardDefinition, type GameState } from '@nexus/engine';
import { planTaps } from '../src/mana.ts';
import { basicAi } from '../src/ai.ts';
import { act, card, cast, goTo, mana, newGame, put, rejected, settle } from './kit-helpers.ts';

const zone = (s: GameState, id: string) => s.cards[id]!.zone;

/** Plain 1/1 creatures of one creature type, for the Villages' "a Bird, Frog, Otter, or Rat" (most Bloomburrow creatures aren't built yet). */
const critter = (subtype: string, manaCost = '{U}'): CardDefinition => ({ id: `test-${subtype.toLowerCase()}`, name: `Test ${subtype}`, types: ['creature'], subtypes: [subtype], manaCost, power: 1, toughness: 1, colorIdentity: [] });
const CRITTERS = ['Frog', 'Rat', 'Bird', 'Rabbit', 'Mouse', 'Raccoon', 'Squirrel', 'Lizard', 'Bear'].map((t) => critter(t));
const CHANGELING: CardDefinition = { id: 'test-changeling', name: 'Test Changeling', types: ['creature'], subtypes: ['Shapeshifter'], keywords: ['Changeling'], manaCost: '{U}', power: 1, toughness: 1, colorIdentity: [] };

function game(players = 2): GameState {
  const s = newGame(players);
  s.cardDefs = { ...s.cardDefs, ...Object.fromEntries([...CRITTERS, CHANGELING].map((d) => [d.id, d])) };
  return s;
}

type ManaTap = Extract<Action, { type: 'ActivateManaAbility' }>;
const manaWays = (s: GameState, id: string) => getLegalActions(s).filter((a): a is ManaTap => a.type === 'ActivateManaAbility' && a.card === id);

describe('BLB1: the Villages (creature-only mana)', () => {
  it('a Village taps for {C}, or for its color that only creature spells can spend', () => {
    let s = game();
    const village = put(s, 'P1', 'lilypad-village');
    s = goTo(s, 'main1');
    const ways = manaWays(s, village);
    expect(ways.map((a) => [a.mana, a.output])).toEqual([['C', undefined], ['U', 0]]);
    s = act(s, ways.find((a) => a.output === 0)!);
    expect(s.cards[village]!.tapped).toBe(true);
    expect(s.players.P1!.restrictedMana?.creatureSpell?.U).toBe(1);
    expect(s.players.P1!.manaPool.U).toBe(0);
    // A blue instant can't spend it; a blue creature can.
    const offer = put(s, 'P1', 'chase-inspiration', 'hand');
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: offer, targets: [] })).toBeTruthy();
    const frog = put(s, 'P1', 'test-frog', 'hand');
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog }).state;
    expect(zone(s, frog)).toBe('battlefield');
    expect(s.players.P1!.restrictedMana?.creatureSpell?.U ?? 0).toBe(0);
  });

  it('each Village makes its own color: Lupinflower {W}, Mudflat {B}, Oakhollow {G}, Rockface {R}', () => {
    let s = game();
    const ids = { 'lupinflower-village': 'W', 'mudflat-village': 'B', 'oakhollow-village': 'G', 'rockface-village': 'R' } as const;
    const placed = Object.entries(ids).map(([id, color]) => [put(s, 'P1', id), color] as const);
    s = goTo(s, 'main1');
    for (const [id, color] of placed) expect(manaWays(s, id).map((a) => a.mana)).toEqual(['C', color]);
  });

  it('the computer pays a creature spell with Village mana, and never a noncreature spell', () => {
    let s = game();
    const village = put(s, 'P1', 'lilypad-village');
    s = goTo(s, 'main1');
    const forCreature = planTaps(s, 'P1', '{U}', { forCreatureSpell: true });
    expect(forCreature).toEqual([{ card: village, mana: 'U', output: 0, payWith: 0 }]);
    expect(planTaps(s, 'P1', '{U}', {})).toBeNull();
    expect(planTaps(s, 'P1', '{1}', {})).toEqual([{ card: village, mana: 'C' }]);
  });

  it('the computer casts a blue creature with a Village as its only blue source', () => {
    let s = game();
    const village = put(s, 'P1', 'lilypad-village');
    const frog = put(s, 'P1', 'test-frog', 'hand');
    s = goTo(s, 'main1');
    const bot = basicAi(1);
    for (let i = 0; i < 10 && s.cards[frog]!.zone === 'hand'; i++) {
      const action = bot(s, getLegalActions(s));
      if (action.type === 'PassPriority' && s.stack.length === 0) break;
      s = settle(act(s, action)).state;
    }
    expect(zone(s, frog)).toBe('battlefield');
    expect(s.cards[village]!.tapped).toBe(true);
  });

  it('Lilypad Village surveils 2 only after a Bird, Frog, Otter, or Rat entered under your control this turn', () => {
    let s = game();
    const village = put(s, 'P1', 'lilypad-village');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 3 });
    const surveil: Action = { type: 'ActivateAbility', player: 'P1', card: village, ability: 0 };
    expect(rejected(s, surveil)).toMatch(/Bird, Frog, Otter, or Rat/);
    // Another creature type doesn't count, and neither does a Frog that entered under an opponent's control.
    s = cast(s, { type: 'CastSpell', player: 'P1', card: put(s, 'P1', 'test-bear', 'hand') }).state;
    s.players.P2!.enteredSubtypes = { turn: s.turnNumber, subtypes: ['Frog'] };
    expect(rejected(s, surveil)).toBeTruthy();
    // A Rat entering under your control does, even after it's gone.
    const rat = put(s, 'P1', 'test-rat', 'hand');
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rat }).state;
    expect(zone(s, rat)).toBe('battlefield');
    s.players.P1!.battlefield = s.players.P1!.battlefield.filter((id) => id !== rat);
    s.cards[rat]!.zone = 'graveyard';
    s.players.P1!.graveyard.push(rat);
    const top = s.players.P1!.library.slice(0, 2);
    s = act(s, surveil);
    s = settle(s, { surveilToGraveyard: true }).state;
    expect(top.map((id) => zone(s, id))).toEqual(['graveyard', 'graveyard']);
    // On your next turn it's not enough any more.
    const turn = s.turnNumber;
    s = goTo(s, 'upkeep');
    while (s.activePlayer !== 'P1') s = goTo(act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player }), 'upkeep');
    s = goTo(s, 'main1');
    expect(s.turnNumber).toBe(turn + 2);
    s.cards[village]!.tapped = false;
    mana(s, 'P1', { U: 1 });
    expect(rejected(s, surveil)).toBeTruthy();
  });

  it('Lilypad Village: a changeling entering counts, and so does a creature token', () => {
    let s = game();
    const village = put(s, 'P1', 'lilypad-village');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: put(s, 'P1', 'test-changeling', 'hand') }).state;
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === village)).toBe(true);
    // Fountainport's Fish is a token: not a Bird, Frog, Otter, or Rat, but a Bird token would be.
    let t = game();
    const lily = put(t, 'P1', 'lilypad-village');
    const port = put(t, 'P1', 'fountainport');
    t = goTo(t, 'main1');
    mana(t, 'P1', { C: 3, U: 1 });
    t = cast(t, { type: 'ActivateAbility', player: 'P1', card: port, ability: 1 }).state;
    expect(t.players.P1!.enteredSubtypes).toEqual({ turn: t.turnNumber, subtypes: ['Fish'] });
    expect(rejected(t, { type: 'ActivateAbility', player: 'P1', card: lily, ability: 0 })).toBeTruthy();
  });

  it('Lupinflower Village: sacrifice it to look at the top six and take a Bat, Bird, Mouse, or Rabbit; the rest go to the bottom', () => {
    let s = game();
    const village = put(s, 'P1', 'lupinflower-village');
    s = goTo(s, 'main1');
    const rabbit = put(s, 'P1', 'test-rabbit', 'library');
    const bird = put(s, 'P1', 'test-bird', 'library');
    const frog = put(s, 'P1', 'test-frog', 'library');
    const top = s.players.P1!.library.slice(0, 6);
    expect(top).toContain(rabbit);
    mana(s, 'P1', { W: 1, C: 1 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0 });
    expect(zone(s, village)).toBe('graveyard');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'lookTop', min: 0, max: 1 });
    // Only the Bird and the Rabbit are offered, not the Frog.
    expect([...(s.pending as { cards: string[] }).cards].sort()).toEqual([rabbit, bird].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [rabbit] })).state;
    expect(zone(s, rabbit)).toBe('hand');
    expect(zone(s, frog)).toBe('library');
    const library = s.players.P1!.library;
    // The other five are now the bottom five, in some order.
    expect(library.slice(-5).sort()).toEqual(top.filter((id) => id !== rabbit).sort());
  });

  it('Mudflat Village: sacrifice it to return a Bat, Lizard, Rat, or Squirrel card from your graveyard to your hand', () => {
    let s = game();
    const village = put(s, 'P1', 'mudflat-village');
    const rat = put(s, 'P1', 'test-rat', 'graveyard');
    const frog = put(s, 'P1', 'test-frog', 'graveyard');
    const theirRat = put(s, 'P2', 'test-rat', 'graveyard');
    s = goTo(s, 'main1');
    mana(s, 'P1', { B: 1, C: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0, targets: [card(frog)] })).toBeTruthy();
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0, targets: [card(theirRat)] })).toBeTruthy();
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0, targets: [card(rat)] }).state;
    expect(zone(s, rat)).toBe('hand');
    expect(zone(s, village)).toBe('graveyard');
  });

  it('Oakhollow Village: a +1/+1 counter on each Frog, Rabbit, Raccoon, or Squirrel you control that entered this turn', () => {
    let s = game();
    const village = put(s, 'P1', 'oakhollow-village');
    s = goTo(s, 'main1');
    const fresh = put(s, 'P1', 'test-raccoon', 'battlefield', { enteredTurn: s.turnNumber });
    const freshSquirrel = put(s, 'P1', 'test-squirrel', 'battlefield', { enteredTurn: s.turnNumber });
    const old = put(s, 'P1', 'test-frog', 'battlefield', { enteredTurn: s.turnNumber - 1 });
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { enteredTurn: s.turnNumber });
    const theirs = put(s, 'P2', 'test-rabbit', 'battlefield', { enteredTurn: s.turnNumber });
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0 }).state;
    expect([fresh, freshSquirrel, old, bear, theirs].map((id) => s.cards[id]!.counters ?? 0)).toEqual([1, 1, 0, 0, 0]);
    expect(powerOf(s, s.cards[fresh]!)).toBe(2);
  });

  it('Rockface Village: target Lizard, Mouse, Otter, or Raccoon you control gets +1/+0 and haste, only as a sorcery', () => {
    let s = game();
    const village = put(s, 'P1', 'rockface-village');
    s = goTo(s, 'main1');
    const mouse = put(s, 'P1', 'test-mouse', 'battlefield', { summoningSick: true });
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-lizard');
    mana(s, 'P1', { R: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0, targets: [card(bear)] })).toBeTruthy();
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0, targets: [card(theirs)] })).toBeTruthy();
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: village, ability: 0, targets: [card(mouse)] }).state;
    expect([powerOf(s, s.cards[mouse]!), toughnessOf(s, s.cards[mouse]!)]).toEqual([2, 1]);
    expect(hasKeyword(s, s.cards[mouse]!, 'Haste')).toBe(true);
    // Not on the opponent's turn.
    let t = game();
    const v2 = put(t, 'P1', 'rockface-village');
    const m2 = put(t, 'P1', 'test-mouse');
    t = goTo(t, 'main1');
    t.activePlayer = 'P2';
    t.pending = { kind: 'priority', player: 'P1', passes: 0 };
    mana(t, 'P1', { R: 1 });
    expect(rejected(t, { type: 'ActivateAbility', player: 'P1', card: v2, ability: 0, targets: [card(m2)] })).toMatch(/main phase/);
  });
});

describe('BLB1: Fountainport, Hidden Grotto, Three Tree City, Uncharted Haven', () => {
  it('Fountainport: sacrifice a token to draw, pay 1 life for a 1/1 blue Fish, or make a Treasure', () => {
    let s = game();
    const port = put(s, 'P1', 'fountainport');
    s = goTo(s, 'main1');
    expect(manaWays(s, port).map((a) => a.mana)).toEqual(['C']);
    // No token yet: nothing to sacrifice.
    mana(s, 'P1', { C: 2 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: port, ability: 0 })).toBeTruthy();
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: port, ability: 1 }).state;
    expect(s.players.P1!.life).toBe(19);
    const fish = s.players.P1!.battlefield.find((id) => s.cards[id]!.defId === 'fish-token-blb')!;
    expect(fish).toBeTruthy();
    expect([powerOf(s, s.cards[fish]!), toughnessOf(s, s.cards[fish]!)]).toEqual([1, 1]);
    expect(s.cardDefs['fish-token-blb']!.colors).toEqual(['U']);
    // Next: the Treasure, then sacrifice the Fish to draw (a nontoken can't be sacrificed for it).
    s.cards[port]!.tapped = false;
    mana(s, 'P1', { C: 4 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: port, ability: 2 }).state;
    const treasure = s.players.P1!.battlefield.find((id) => s.cards[id]!.defId === 'treasure-token-blb')!;
    expect(manaWays(s, treasure).length).toBe(5);
    s.cards[port]!.tapped = false;
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { C: 2 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: port, ability: 0, costCards: [bear] })).toBeTruthy();
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: port, ability: 0, costCards: [fish] }).state;
    expect(s.cards[fish]?.zone ?? 'gone').not.toBe('battlefield');
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Hidden Grotto surveils 1 as it enters; {1}, {T} adds one mana of any color', () => {
    let s = game();
    const grotto = put(s, 'P1', 'hidden-grotto', 'hand');
    s = goTo(s, 'main1');
    const top = s.players.P1!.library[0]!;
    s = act(s, { type: 'PlayLand', player: 'P1', card: grotto });
    s = settle(s, { surveilToGraveyard: true }).state;
    expect(zone(s, top)).toBe('graveyard');
    expect(manaWays(s, grotto).map((a) => a.mana)).toEqual(['C']);
    mana(s, 'P1', { C: 1 });
    const paid = manaWays(s, grotto).filter((a) => a.output !== undefined);
    expect(paid.map((a) => a.mana)).toEqual(['W', 'U', 'B', 'R', 'G']);
    s = act(s, paid.find((a) => a.mana === 'G')!);
    expect(s.players.P1!.manaPool).toMatchObject({ C: 0, G: 1 });
  });

  it('Three Tree City: choose a creature type as it enters; {2}, {T} adds that much of one color, one per creature of that type you control', () => {
    let s = game();
    const city = put(s, 'P1', 'three-tree-city', 'hand');
    s = goTo(s, 'main1');
    put(s, 'P1', 'test-frog');
    put(s, 'P1', 'test-frog');
    put(s, 'P1', 'test-changeling');
    put(s, 'P1', 'test-bear');
    put(s, 'P2', 'test-frog');
    s = act(s, { type: 'PlayLand', player: 'P1', card: city });
    expect(s.pending.kind).toBe('chooseOption');
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'Frog' });
    expect(s.cards[city]!.tapped).toBe(false);
    mana(s, 'P1', { C: 2 });
    const paid = manaWays(s, city).filter((a) => a.output !== undefined);
    expect(paid.map((a) => a.mana)).toEqual(['W', 'U', 'B', 'R', 'G']);
    s = act(s, paid.find((a) => a.mana === 'B')!);
    // Two Frogs and the changeling; not the Bear or the opponent's Frog.
    expect(s.players.P1!.manaPool).toMatchObject({ C: 0, B: 3 });
  });

  it('Uncharted Haven enters tapped; as it enters you choose a color, and it taps for that color', () => {
    let s = game();
    const haven = put(s, 'P1', 'uncharted-haven', 'hand');
    s = act(s, { type: 'PlayLand', player: 'P1', card: haven });
    expect(s.pending).toMatchObject({ kind: 'chooseColor', player: 'P1', card: haven });
    s = act(s, { type: 'ChooseColor', player: 'P1', color: 'R' });
    expect(s.cards[haven]!.tapped).toBe(true);
    s.cards[haven]!.tapped = false;
    expect(manaWays(s, haven).map((a) => a.mana)).toEqual(['R']);
  });
});
