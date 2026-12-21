// Bloomburrow main set cards, built group by group (docs/bloomburrow.md).
// Group BLB1: the nine lands (the five Villages, Fountainport, Hidden Grotto, Three Tree City, Uncharted Haven).
// Group BLB2: Offspring (rule 702.175) and the 18 Offspring cards built with it.

import { describe, expect, it } from 'vitest';
import { getLegalActions, hasKeyword, powerOf, toughnessOf, type Action, type CardDefinition, type GameState } from '@nexus/engine';
import { planTaps } from '../src/mana.ts';
import { basicAi } from '../src/ai.ts';
import { playableCards } from '../src/human.ts';
import { act, card, cast, goTo, mana, newGame, nextStep, put, rejected, settle } from './kit-helpers.ts';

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

// ---------------------------------------------------------------------------
// Group BLB2: Offspring
// ---------------------------------------------------------------------------

type Cast = Extract<Action, { type: 'CastSpell' }>;
/** The 1/1 token copies of a card a player controls. */
const offspringOf = (s: GameState, pid: string, defId: string) => s.players[pid]!.battlefield.filter((id) => s.cards[id]!.isToken && s.cards[id]!.defId === defId);
const castWays = (s: GameState, id: string) => getLegalActions(s).filter((a): a is Cast => a.type === 'CastSpell' && a.card === id);
/** Answers whatever the triggers need (order, targets) until a player simply has priority. */
function answerAll(s: GameState): GameState {
  while (s.pending.kind !== 'priority') s = act(s, getLegalActions(s)[0]!);
  return s;
}
/** Casts it and lets it resolve, leaving its enters triggers on the stack. */
function castAndResolve(s: GameState, action: Cast): GameState {
  s = act(s, action);
  s = act(s, { type: 'PassPriority', player: 'P1' });
  for (const pid of s.turnOrder.slice(1)) if (s.pending.kind === 'priority' && s.pending.player === pid) s = act(s, { type: 'PassPriority', player: pid });
  return answerAll(s);
}
/** Passes turns until `pid`'s next upkeep (its triggers resolved). */
function upkeepOf(s: GameState, pid: string): GameState {
  s = goTo(s, 'upkeep');
  while (s.activePlayer !== pid) s = goTo(act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player }), 'upkeep');
  return s;
}

describe('BLB2: Offspring', () => {
  it('Intrepid Rabbit: offspring {1} is a second way to cast it; paid, a 1/1 token copy enters too, with its own printed token image', () => {
    let s = game();
    const rabbit = put(s, 'P1', 'intrepid-rabbit', 'hand');
    put(s, 'P1', 'test-bear');
    mana(s, 'P1', { W: 1, C: 2 });
    expect(castWays(s, rabbit).map((a) => !!a.offspring)).toEqual([false]);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: rabbit, targets: [], offspring: true })).toBeTruthy();
    mana(s, 'P1', { C: 1 });
    expect(castWays(s, rabbit).map((a) => !!a.offspring)).toEqual([false, true]);
    // The board offers it as its own play.
    expect(playableCards(s, 'P1').filter((p) => p.card === rabbit).map((p) => p.detail ?? '')).toEqual(['', ', paying offspring {1}']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rabbit, targets: [], offspring: true }).state;
    expect(s.players.P1!.manaPool.C + s.players.P1!.manaPool.W).toBe(0);
    const tokens = offspringOf(s, 'P1', 'intrepid-rabbit');
    expect(tokens).toHaveLength(1); // the token's own spell wasn't paid for: no token of its own
    const token = s.cards[tokens[0]!]!;
    expect(token.copy?.definition.name).toBe('Intrepid Rabbit');
    expect([token.copy?.definition.power, token.copy?.definition.toughness]).toEqual([1, 1]);
    expect(token.copy?.artDefId).toBe('intrepid-rabbit-token');
    expect(token.copy?.printing).toEqual({ set: 'tblb', number: '2' });
    // Both enters triggers pumped a creature: 3 + 1 + 1 printed power, plus 2.
    expect(s.players.P1!.battlefield.reduce((n, id) => n + powerOf(s, s.cards[id]!), 0)).toBe(7);
  });

  it('cast without offspring: no token', () => {
    let s = game();
    const rabbit = put(s, 'P1', 'intrepid-rabbit', 'hand');
    mana(s, 'P1', { W: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rabbit, targets: [] }).state;
    expect(zone(s, rabbit)).toBe('battlefield');
    expect(offspringOf(s, 'P1', 'intrepid-rabbit')).toEqual([]);
    expect(s.cards[rabbit]!.offspringPaid).toBeUndefined();
  });

  it('Steampath Charger: the token is still made if the creature left before the trigger resolved (as it last existed); it dies dealing 1 damage to target player', () => {
    let s = game();
    const charger = put(s, 'P1', 'steampath-charger', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    s = castAndResolve(s, { type: 'CastSpell', player: 'P1', card: charger, targets: [], offspring: true });
    expect(s.stack).toHaveLength(1);
    const kill = put(s, 'P1', 'sephiroths-intervention', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(charger)] }, { targets: (o) => o.find((t) => t[0]?.kind === 'player' && t[0].player === 'P2')! }).state;
    expect(zone(s, charger)).toBe('graveyard');
    expect(s.players.P2!.life).toBe(19);
    const [token] = offspringOf(s, 'P1', 'steampath-charger');
    expect(token).toBeDefined();
    expect([powerOf(s, s.cards[token!]!), toughnessOf(s, s.cards[token!]!)]).toEqual([1, 1]);
    expect(s.cards[token!]!.copy?.artDefId).toBe('steampath-charger-token');
  });

  it('Thornplate Intimidator: target opponent loses 3 life unless they sacrifice a nonland permanent or discard a card; only what they can do is offered', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const spare = put(s, 'P2', 'island', 'hand');
    const thorn = put(s, 'P1', 'thornplate-intimidator', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: thorn, targets: [] }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P2', forResolution: 'punisher', options: ['Sacrifice a nonland permanent', 'Discard a card', 'Lose 3 life'] });
    s = act(s, { type: 'ChooseOption', player: 'P2', option: 'Discard a card' });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'discard' });
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [spare] })).state;
    expect([zone(s, spare), zone(s, bear), s.players.P2!.life]).toEqual(['graveyard', 'battlefield', 20]);

    // Again with offspring: the token's own enters trigger asks too. Sacrifice, then (nothing left) the life.
    const thorn2 = put(s, 'P1', 'thornplate-intimidator', 'hand');
    mana(s, 'P1', { B: 1, C: 6 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: thorn2, targets: [], offspring: true });
    s = settle(s).state;
    expect(s.pending).toMatchObject({ kind: 'chooseOption', options: ['Sacrifice a nonland permanent', 'Lose 3 life'] });
    s = act(s, { type: 'ChooseOption', player: 'P2', option: 'Sacrifice a nonland permanent' });
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [bear] })).state;
    expect(zone(s, bear)).toBe('graveyard');
    expect(offspringOf(s, 'P1', 'thornplate-intimidator')).toHaveLength(1);
    expect(s.players.P2!.life).toBe(17); // nothing to give up: no choice
    expect(s.pending.kind).toBe('priority');
  });

  it('Warren Warleader: whenever you attack, a 1/1 Rabbit enters tapped and attacking the opponent you choose', () => {
    let s = game(3);
    const warleader = put(s, 'P1', 'warren-warleader');
    s = goTo(s, 'declareAttackers', { accept: false });
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: warleader, defender: 'P2' }] });
    expect(s.pending.kind).toBe('chooseModes');
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [0] })).state;
    expect(s.pending).toMatchObject({ kind: 'chooseDefender', player: 'P1', defenders: ['P2', 'P3'], entered: true });
    s = act(s, { type: 'ChooseDefender', player: 'P1', defender: 'P3' });
    const [rabbit] = s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'rabbit-token-blb');
    expect(s.cards[rabbit!]!.tapped).toBe(true);
    expect(s.combat?.attacks).toContainEqual({ attacker: rabbit, defender: 'P3' });
    s = goTo(s, 'endCombat');
    expect([s.players.P2!.life, s.players.P3!.life]).toEqual([16, 19]);
  });

  it('Warren Warleader: or attacking creatures you control get +1/+1 until end of turn', () => {
    let s = game();
    const warleader = put(s, 'P1', 'warren-warleader');
    const bear = put(s, 'P1', 'test-bear');
    const home = put(s, 'P1', 'test-mouse');
    s = goTo(s, 'declareAttackers', { accept: false });
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: warleader, defender: 'P2' }, { attacker: bear, defender: 'P2' }] });
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [1] })).state;
    expect([powerOf(s, s.cards[warleader]!), powerOf(s, s.cards[bear]!), powerOf(s, s.cards[home]!)]).toEqual([5, 2, 1]);
  });

  it('Darkstar Augur: at the beginning of your upkeep, reveal the top card, put it into your hand, lose life equal to its mana value', () => {
    let s = game();
    put(s, 'P1', 'darkstar-augur');
    s = upkeepOf(s, 'P2');
    const top = put(s, 'P1', 'warren-warleader', 'library');
    s = upkeepOf(s, 'P1');
    expect([zone(s, top), s.players.P1!.life]).toEqual(['hand', 16]);
  });

  it('Pawpatch Recruit: a creature you control becomes an opponent’s target: a +1/+1 counter on another creature you control', () => {
    let s = game();
    const recruit = put(s, 'P1', 'pawpatch-recruit');
    const bear = put(s, 'P1', 'test-bear');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    const kill = put(s, 'P2', 'sephiroths-intervention', 'hand');
    mana(s, 'P2', { B: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: kill, targets: [card(bear)] });
    // "Other than that creature": the Recruit is the only legal target, so it's chosen.
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', controller: 'P1', targets: [card(recruit)] });
    s = settle(s).state;
    expect([zone(s, bear), s.cards[recruit]!.counters]).toEqual(['graveyard', 1]);
  });

  it('Starscape Cleric can’t block; whenever you gain life, each opponent loses 1 life', () => {
    let s = game(3);
    const cleric = put(s, 'P1', 'starscape-cleric');
    const victim = put(s, 'P2', 'test-bear');
    const kill = put(s, 'P1', 'sephiroths-intervention', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(victim)] }).state;
    expect([s.players.P1!.life, s.players.P2!.life, s.players.P3!.life]).toEqual([22, 19, 19]);
    expect(s.cardDefs[s.cards[cleric]!.defId]!.cantBlock).toBe(true);
  });

  it('Rust-Shield Rampager can’t be blocked by creatures with power 2 or less', () => {
    let s = game();
    const rampager = put(s, 'P1', 'rust-shield-rampager');
    const small = put(s, 'P2', 'test-bear');
    const big = put(s, 'P2', 'intrepid-rabbit');
    s = goTo(s, 'declareAttackers', { accept: false });
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rampager, defender: 'P2' }] })).state;
    s = nextStep(s);
    expect(s.pending.kind).toBe('declareBlockers');
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: small, attacker: rampager }] })).toBeTruthy();
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: big, attacker: rampager }] });
    expect(s.combat?.blocks).toHaveLength(1);
  });

  it('Tender Wildguide taps for one mana of any color, or to put a +1/+1 counter on itself', () => {
    let s = game();
    const guide = put(s, 'P1', 'tender-wildguide');
    s = goTo(s, 'main1');
    expect(manaWays(s, guide).map((a) => a.mana)).toEqual(['W', 'U', 'B', 'R', 'G']);
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: guide, ability: 0, targets: [] })).state;
    expect([s.cards[guide]!.tapped, s.cards[guide]!.counters]).toEqual([true, 1]);
  });

  it('Steelburr Champion: a +1/+1 counter whenever an opponent casts a noncreature spell', () => {
    let s = game();
    const champ = put(s, 'P1', 'steelburr-champion');
    const mine = put(s, 'P1', 'test-bear');
    const offer = put(s, 'P1', 'chase-inspiration', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: offer, targets: [card(mine)] }).state;
    expect(s.cards[champ]!.counters ?? 0).toBe(0);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    const theirs = put(s, 'P2', 'test-rat');
    const spell = put(s, 'P2', 'chase-inspiration', 'hand');
    mana(s, 'P2', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P2', card: spell, targets: [card(theirs)] }).state;
    expect(s.cards[champ]!.counters).toBe(1);
  });

  it('Agate Instigator: another creature you control enters, 1 damage to each opponent (its own offspring counts; the token has the ability too)', () => {
    let s = game(3);
    const agate = put(s, 'P1', 'agate-instigator', 'hand');
    mana(s, 'P1', { R: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: agate, targets: [], offspring: true }).state;
    expect([s.players.P2!.life, s.players.P3!.life]).toEqual([19, 19]);
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog, targets: [] }).state;
    expect([s.players.P2!.life, s.players.P3!.life]).toEqual([17, 17]);
  });

  it('Prosperous Bandit: combat damage to a player makes that many tapped Treasures', () => {
    let s = game();
    const bandit = put(s, 'P1', 'prosperous-bandit');
    s = goTo(s, 'declareAttackers', { accept: false });
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bandit, defender: 'P2' }] })).state;
    s = goTo(s, 'endCombat');
    const treasures = s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'treasure-token-blb');
    expect(treasures).toHaveLength(2);
    expect(treasures.every((id) => s.cards[id]!.tapped)).toBe(true);
  });

  it('Splash Lasher taps up to one target creature and puts a stun counter on it; Finch Formation gives flying', () => {
    let s = game();
    const victim = put(s, 'P2', 'test-bear');
    const lasher = put(s, 'P1', 'splash-lasher', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lasher, targets: [] }, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === victim)! }).state;
    expect([s.cards[victim]!.tapped, s.cards[victim]!.namedCounters?.stun]).toEqual([true, 1]);
    const bear = put(s, 'P1', 'test-bear');
    const finch = put(s, 'P1', 'finch-formation', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: finch, targets: [] }, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === bear)! }).state;
    expect(hasKeyword(s, s.cards[bear]!, 'Flying')).toBe(true);
  });

  it('Thundertrap Trainer looks at the top four; a noncreature, nonland card may go to your hand', () => {
    let s = game();
    const lib = ['island', 'chase-inspiration', 'test-bear', 'island'].reverse().map((id) => put(s, 'P1', id, 'library'));
    const trainer = put(s, 'P1', 'thundertrap-trainer', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: trainer, targets: [] });
    s = settle(s).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', cards: [lib[2]] });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [lib[2]!] })).state;
    expect(zone(s, lib[2]!)).toBe('hand');
    expect(s.players.P1!.library.slice(-3).sort()).toEqual([lib[0], lib[1], lib[3]].sort());
  });

  it('Iridescent Vinelasher (landfall) and Coruscation Mage (noncreature spells) ping opponents', () => {
    let s = game();
    put(s, 'P1', 'iridescent-vinelasher');
    put(s, 'P1', 'coruscation-mage');
    const land = put(s, 'P1', 'island', 'hand');
    s = settle(act(s, { type: 'PlayLand', player: 'P1', card: land })).state;
    expect(s.players.P2!.life).toBe(19);
    const bear = put(s, 'P1', 'test-bear');
    const offer = put(s, 'P1', 'chase-inspiration', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: offer, targets: [card(bear)] }).state;
    expect(s.players.P2!.life).toBe(18);
  });

  it('Manifold Mouse: at the beginning of combat, target Mouse you control gains double strike or trample', () => {
    let s = game();
    const mouse = put(s, 'P1', 'manifold-mouse');
    const other = put(s, 'P1', 'test-mouse');
    s = goTo(s, 'main1');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = settle(s, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === other)! }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseOption', forResolution: 'keyword' });
    const option = (s.pending as { options: string[] }).options.find((o) => /double/i.test(o))!;
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option })).state;
    expect([hasKeyword(s, s.cards[other]!, 'DoubleStrike'), hasKeyword(s, s.cards[mouse]!, 'DoubleStrike')]).toEqual([true, false]);
  });

  it('the computer pays offspring when it can afford it', () => {
    let s = game();
    const rabbit = put(s, 'P1', 'intrepid-rabbit', 'hand');
    for (let i = 0; i < 4; i++) put(s, 'P1', 'plains');
    s = goTo(s, 'main1');
    const bot = basicAi(1);
    let offspring: boolean | undefined;
    for (let i = 0; i < 12 && zone(s, rabbit) === 'hand'; i++) {
      const action = bot(s, getLegalActions(s));
      if (action.type === 'PassPriority' && s.stack.length === 0) break;
      if (action.type === 'CastSpell' && action.card === rabbit) offspring = action.offspring;
      s = settle(act(s, action)).state;
    }
    expect(offspring).toBe(true);
    expect(offspringOf(s, 'P1', 'intrepid-rabbit')).toHaveLength(1);
  });
});
