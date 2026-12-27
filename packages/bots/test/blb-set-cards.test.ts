// Bloomburrow main set cards, built group by group (docs/bloomburrow.md).
// Group BLB1: the nine lands (the five Villages, Fountainport, Hidden Grotto, Three Tree City, Uncharted Haven).
// Group BLB2: Offspring (rule 702.175) and the 18 Offspring cards built with it.
// Group BLB3, part 1: Gift (rule 702.174) and 19 cards built with it.
// Group BLB3, part 2: the gifts of an extra turn and an Octopus, and the last six Gift cards.
// Group BLB4: Valiant (the "becomes the target of a spell or ability you control for the first time each turn" Mice).
// Group BLB5, part 1: Forage (rule 701.61: exile three cards from your graveyard or sacrifice a Food) and 13 Forage and Food cards.
// Group BLB5, part 2: Bonecache Overseer, Scavenger's Talent, Osteomancer Adept (casting creatures from the graveyard by foraging), Ygra, Eater of All and Sugar-Coat.
// Group BLB6: Expend ("whenever you expend N": as you spend your Nth total mana on spells this turn) and the 12 expend cards, Pyreswipe Hawk and Trailtracker Scout from the Commander decks among them.
// Group BLB7: the five Seasons ("choose up to five {P} worth of modes", rule 700.2h) and seven threshold cards.
// Group BLB8a: the set's 22 remaining white cards (Builder's and Caretaker's Talent bring "when this Class becomes level N").
// Group BLB8b part 1: 22 of the set's 28 remaining blue cards.
// Group BLB8b part 2: the last six blue cards (Dour Port-Mage, Eluge, Long River Lurker, Mockingbird, Portent of Calamity, Wishing Well).
// Group BLB8c: the 24 black cards (Wick, the Whorled Mind among them).
// Group BLB8d part 1: 19 of the set's 25 red cards.
// Group BLB8d part 2: the last six red cards (Artist's and Blacksmith's Talent, Dragonhawk, Reptilian Recruiter, Sunspine Lynx, Valley Flamecaller).
// Group BLB8e part 1: 17 of the set's 21 green cards.
// Group BLB8e part 2: the last four green cards (For the Common Good, Innkeeper's Talent, Keen-Eyed Curator, Mistbreath Elder).
// Group BLB8f part 1: 19 of the set's 33 multicolor and colorless cards (the five Mentors, the hybrid-cost cards, Three Tree Mascot's untapped mana ability).
// Group BLB8f part 2: nine more multicolor and colorless cards (Baylen, Clement, Gev, Helga, Kastral, Vren, Zoraline, Heirloom Epic, Tangle Tumbler).
// Group BLB8f part 3: the last five multicolor cards (Alania, Glarb, Hugs, The Infamous Cruelclaw, Ral).
// Group BLB9: the nine Special Guests (Ledger Shredder, Rat Colony, Relentless Rats, Kindred Charge, Sylvan Tutor, Toski, Frogmite, Sword of Fire and Ice, Secluded Courtyard).

import { describe, expect, it } from 'vitest';
import { AliasBook, applyAction, colorsOf, CONSTRUCTED_DUEL, countersOf, currentDefinition, getLegalActions, hasKeyword, manaProduced, parseManaCost, playerUpdate, powerOf, resolveAction, toughnessOf, validateDeck, visibleLibraryTop, wardInstances, type Action, type CardDefinition, type GameState } from '@nexus/engine';
import { planTaps } from '../src/mana.ts';
import { basicAi } from '../src/ai.ts';
import { playableCards } from '../src/human.ts';
import { activatedText, describe as describeEvent, rulesSummary } from '../src/narrate.ts';
import { moveCard } from '../../engine/src/state.ts';
import { act, actWithEvents, card, cast, fight, goTo, mana, newGame, nextStep, player, put, rejected, settle } from './kit-helpers.ts';
import type { Target } from '@nexus/engine';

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

/** The tokens of one kind a player controls. */
const tokensOf = (s: GameState, pid: string, defId: string) => s.players[pid]!.battlefield.filter((id) => s.cards[id]!.defId === defId);
/** Each way the card can be cast now: '-' without a gift, else the opponent it's promised to. */
const giftWays = (s: GameState, id: string) => [...new Set(castWays(s, id).map((a) => a.gift ?? '-'))];
const FLIER: CardDefinition = { id: 'test-flier', name: 'Test Flier', types: ['creature'], subtypes: ['Bird'], keywords: ['Flying'], manaCost: '{U}', power: 1, toughness: 1, colorIdentity: [] };
function giftGame(players = 2): GameState {
  const s = game(players);
  s.cardDefs = { ...s.cardDefs, [FLIER.id]: FLIER };
  return s;
}

describe('BLB3: Gift', () => {
  it('Crumb and Get It: cast with no gift or promising it to any one opponent; the Food goes to that opponent, and the creature also gains indestructible', () => {
    let s = giftGame(3);
    const crumb = put(s, 'P1', 'crumb-and-get-it', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { W: 1 });
    expect(giftWays(s, crumb)).toEqual(['-', 'P2', 'P3']);
    expect(playableCards(s, 'P1').filter((p) => p.card === crumb).map((p) => p.detail ?? '')).toEqual(['', ', promising P2 a gift (a Food)', ', promising P3 a gift (a Food)']);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: crumb, targets: [card(bear)], gift: 'P1' })).toMatch(/opponent/);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: crumb, targets: [card(bear)], gift: 'P9' })).toMatch(/opponent/);
    const r = cast(s, { type: 'CastSpell', player: 'P1', card: crumb, targets: [card(bear)], gift: 'P3' });
    s = r.state;
    expect(tokensOf(s, 'P3', 'food-token-blb')).toHaveLength(1);
    expect(tokensOf(s, 'P2', 'food-token-blb')).toHaveLength(0);
    expect(r.events.find((e) => e.type === 'GiftGiven')).toMatchObject({ player: 'P1', to: 'P3', card: crumb, gift: 'food' });
    expect(describeEvent(s, r.events.find((e) => e.type === 'GiftGiven')!, 'P3')).toBe('  You get the gift P1 promised with Crumb and Get It (a Food).');
    expect(rulesSummary(s.cardDefs['crumb-and-get-it']!)).toContain('Gift a Food');
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!)]).toEqual([3, 3]);
    expect(hasKeyword(s, s.cards[bear]!, 'Indestructible')).toBe(true);
  });

  it('an eliminated opponent is not offered; a card without gift rejects a promise', () => {
    let s = giftGame(3);
    s.players.P2!.eliminated = true;
    const crumb = put(s, 'P1', 'crumb-and-get-it', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    const bolt = put(s, 'P1', 'burst-lightning', 'hand');
    mana(s, 'P1', { W: 1, R: 1 });
    expect(giftWays(s, crumb)).toEqual(['-', 'P3']);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: crumb, targets: [card(bear)], gift: 'P2' })).toMatch(/opponent/);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [player('P3')], gift: 'P3' })).toMatch(/no gift/);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: crumb, targets: [card(bear)] }).state;
    expect(hasKeyword(s, s.cards[bear]!, 'Indestructible')).toBe(false);
    expect(powerOf(s, s.cards[bear]!)).toBe(3);
  });

  it('Mind Spiral: the tapped Fish comes before the draws; promised, it also taps an opponent\'s creature and stuns it', () => {
    let s = giftGame();
    const spiral = put(s, 'P1', 'mind-spiral', 'hand');
    const bear = put(s, 'P2', 'test-bear');
    mana(s, 'P1', { U: 1, C: 4 });
    expect(castWays(s, spiral).filter((a) => !a.gift).every((a) => a.targets?.length === 1)).toBe(true);
    expect(castWays(s, spiral).filter((a) => a.gift).every((a) => a.targets?.length === 2)).toBe(true);
    const r = cast(s, { type: 'CastSpell', player: 'P1', card: spiral, targets: [player('P1'), card(bear)], gift: 'P2' });
    s = r.state;
    const [fish] = tokensOf(s, 'P2', 'fish-token-blb');
    expect(fish).toBeDefined();
    expect(s.cards[fish!]!.tapped).toBe(true);
    expect(s.players.P1!.hand).toHaveLength(3);
    expect(s.cards[bear]!.tapped).toBe(true);
    expect(s.cards[bear]!.namedCounters?.stun).toBe(1);
    const made = r.events.findIndex((e) => e.type === 'TokenCreated' && e.card === fish);
    const drew = r.events.findIndex((e) => e.type === 'CardDrawn' && e.player === 'P1');
    expect(made).toBeGreaterThanOrEqual(0);
    expect(made).toBeLessThan(drew);
  });

  it('Dawn\'s Truce: you and your permanents gain hexproof (opponents can\'t target either); promised, the opponent draws and your permanents are also indestructible', () => {
    let s = giftGame();
    const truce = put(s, 'P1', 'dawns-truce', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    const theirBolt = put(s, 'P2', 'burst-lightning', 'hand');
    const myBolt = put(s, 'P1', 'burst-lightning', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: truce, targets: [], gift: 'P2' }).state;
    expect(s.players.P2!.hand).toHaveLength(2);
    expect(hasKeyword(s, s.cards[bear]!, 'Hexproof')).toBe(true);
    expect(hasKeyword(s, s.cards[bear]!, 'Indestructible')).toBe(true);
    mana(s, 'P1', { R: 1 });
    // Your own spells can still target you.
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === myBolt && a.targets?.[0]?.kind === 'player' && a.targets[0].player === 'P1')).toBe(true);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P2' });
    mana(s, 'P2', { R: 1 });
    const theirTargets = getLegalActions(s).filter((a) => a.type === 'CastSpell' && a.card === theirBolt).map((a) => (a as Cast).targets?.[0]);
    expect(theirTargets).toContainEqual(player('P2'));
    expect(theirTargets).not.toContainEqual(player('P1'));
    expect(theirTargets).not.toContainEqual(card(bear));
    expect(rejected(s, { type: 'CastSpell', player: 'P2', card: theirBolt, targets: [player('P1')] })).toBeTruthy();
    // It lasts until end of turn.
    s.turnNumber += 1;
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === theirBolt && a.targets?.[0]?.kind === 'player' && a.targets[0].player === 'P1')).toBe(true);
  });

  it('Dawn\'s Truce without the gift: hexproof only', () => {
    let s = giftGame();
    const truce = put(s, 'P1', 'dawns-truce', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: truce, targets: [] }).state;
    expect(s.players.P2!.hand).toHaveLength(0);
    expect(hasKeyword(s, s.cards[bear]!, 'Hexproof')).toBe(true);
    expect(hasKeyword(s, s.cards[bear]!, 'Indestructible')).toBe(false);
  });

  it('Dewdrop Cure: up to two creature cards with mana value 2 or less; promised, up to three', () => {
    let s = giftGame();
    const cure = put(s, 'P1', 'dewdrop-cure', 'hand');
    const dead = ['test-frog', 'test-rat', 'test-bird'].map((id) => put(s, 'P1', id, 'graveyard'));
    const big = put(s, 'P1', 'scrapshooter', 'graveyard');
    mana(s, 'P1', { W: 1, C: 2 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: cure, targets: dead.map(card) })).toBeTruthy();
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: cure, targets: [card(big), card(dead[0]!)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cure, targets: dead.map(card), gift: 'P2' }).state;
    expect(dead.map((id) => zone(s, id))).toEqual(['battlefield', 'battlefield', 'battlefield']);
    expect(s.players.P2!.hand).toHaveLength(1);
  });

  it('Jolly Gerbils: whenever you give a gift, draw a card', () => {
    let s = giftGame();
    put(s, 'P1', 'jolly-gerbils');
    const bear = put(s, 'P1', 'test-bear');
    const a = put(s, 'P1', 'crumb-and-get-it', 'hand');
    const b = put(s, 'P1', 'crumb-and-get-it', 'hand');
    mana(s, 'P1', { W: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: a, targets: [card(bear)] }).state;
    expect(s.players.P1!.hand).toEqual([b]);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: b, targets: [card(bear)], gift: 'P2' }).state;
    expect(s.players.P1!.hand).toHaveLength(1);
  });

  it('Parting Gust: not promised, the creature returns under its owner\'s control at the next end step with a +1/+1 counter; promised, it stays exiled and the opponent gets a tapped Fish', () => {
    let s = giftGame();
    const gust = put(s, 'P1', 'parting-gust', 'hand');
    const bear = put(s, 'P2', 'test-bear');
    mana(s, 'P1', { W: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gust, targets: [card(bear)] }).state;
    expect(zone(s, bear)).toBe('exile');
    s = goTo(s, 'end');
    expect(zone(s, bear)).toBe('battlefield');
    expect(s.cards[bear]!.controller).toBe('P2');
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!)]).toEqual([2, 2]);

    let t = giftGame();
    const gust2 = put(t, 'P1', 'parting-gust', 'hand');
    const rat = put(t, 'P2', 'test-rat');
    mana(t, 'P1', { W: 2 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: gust2, targets: [card(rat)], gift: 'P2' }).state;
    t = goTo(t, 'end');
    expect(zone(t, rat)).toBe('exile');
    const [fish] = tokensOf(t, 'P2', 'fish-token-blb');
    expect(t.cards[fish!]!.tapped).toBe(true);
    // A token creature can't be its target.
    const tok = put(t, 'P2', 'fish-token-blb');
    const gust3 = put(t, 'P1', 'parting-gust', 'hand');
    expect(castWays(t, gust3).some((a) => (a.targets ?? []).some((x) => x.kind === 'card' && x.card === tok))).toBe(false);
  });

  it('Into the Flood Maw: a creature an opponent controls; promised, any nonland permanent an opponent controls', () => {
    let s = giftGame();
    const maw = put(s, 'P1', 'into-the-flood-maw', 'hand');
    const sword = put(s, 'P2', 'starforged-sword');
    const island = put(s, 'P2', 'island');
    mana(s, 'P1', { U: 1 });
    expect(giftWays(s, maw)).toEqual(['P2']);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: maw, targets: [card(sword)] })).toBeTruthy();
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: maw, targets: [card(island)], gift: 'P2' })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: maw, targets: [card(sword)], gift: 'P2' }).state;
    expect(zone(s, sword)).toBe('hand');
    expect(tokensOf(s, 'P2', 'fish-token-blb')).toHaveLength(1);
  });

  it('Long River\'s Pull: counters a creature spell; promised, any spell', () => {
    let s = giftGame();
    const wear = put(s, 'P1', 'wear-down', 'hand');
    const pull = put(s, 'P1', 'long-rivers-pull', 'hand');
    const sword = put(s, 'P2', 'starforged-sword');
    mana(s, 'P1', { G: 1, C: 1, U: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: wear, targets: [card(sword)] });
    expect(giftWays(s, pull)).toEqual(['P2']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pull, targets: [card(wear)], gift: 'P2' }).state;
    expect(zone(s, wear)).toBe('graveyard');
    expect(zone(s, sword)).toBe('battlefield');
    expect(s.players.P2!.hand).toHaveLength(1);
  });

  it('Consumed by Greed: the opponent sacrifices their greatest-power creature; promised, a creature card comes back from your graveyard to your hand', () => {
    let s = giftGame();
    const greed = put(s, 'P1', 'consumed-by-greed', 'hand');
    const small = put(s, 'P2', 'test-bear');
    const big = put(s, 'P2', 'scrapshooter');
    const frog = put(s, 'P1', 'test-frog', 'graveyard');
    mana(s, 'P1', { B: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: greed, targets: [player('P2'), card(frog)], gift: 'P2' }).state;
    expect([zone(s, big), zone(s, small), zone(s, frog)]).toEqual(['graveyard', 'battlefield', 'hand']);
    expect(s.players.P2!.hand).toHaveLength(1);
  });

  it('Nocturnal Hunger: destroy target creature; not promised, you lose 2 life', () => {
    let s = giftGame();
    const a = put(s, 'P1', 'nocturnal-hunger', 'hand');
    const b = put(s, 'P1', 'nocturnal-hunger', 'hand');
    const bear = put(s, 'P2', 'test-bear');
    const rat = put(s, 'P2', 'test-rat');
    mana(s, 'P1', { B: 2, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: a, targets: [card(bear)] }).state;
    expect([zone(s, bear), s.players.P1!.life]).toEqual(['graveyard', 18]);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: b, targets: [card(rat)], gift: 'P2' }).state;
    expect([zone(s, rat), s.players.P1!.life]).toEqual(['graveyard', 18]);
    expect(tokensOf(s, 'P2', 'food-token-blb')).toHaveLength(1);
  });

  it('Blooming Blast: 2 damage to the creature; promised, the opponent gets a Treasure and the creature\'s controller takes 3; a copy keeps the promise', () => {
    let s = giftGame();
    const blast = put(s, 'P1', 'blooming-blast', 'hand');
    const mage = put(s, 'P1', 'dualcaster-mage', 'hand');
    const big = put(s, 'P2', 'scrapshooter');
    mana(s, 'P1', { R: 3, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: blast, targets: [card(big)], gift: 'P2' });
    s = act(s, { type: 'CastSpell', player: 'P1', card: mage, targets: [] });
    s = settle(s, { targets: (options) => (options[0]!.length ? [options[0]!.find((t) => t.kind === 'card' && t.card === blast)!] : []) }).state;
    // The copy and the spell each gave a Treasure, dealt 2 to the 4/4 and 3 to its controller.
    expect(tokensOf(s, 'P2', 'treasure-token-blb')).toHaveLength(2);
    expect(s.players.P2!.life).toBe(14);
    expect(zone(s, big)).toBe('graveyard');
  });

  it('Sazacap\'s Brew: discard a card, target player draws two; promised, your creature gets +2/+0', () => {
    let s = giftGame();
    const brew = put(s, 'P1', 'sazacaps-brew', 'hand');
    const spare = put(s, 'P1', 'island', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: brew, targets: [player('P1'), card(bear)], gift: 'P2', costCards: [spare] }).state;
    expect(zone(s, spare)).toBe('graveyard');
    expect(s.players.P1!.hand).toHaveLength(2);
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!)]).toEqual([3, 1]);
    expect(tokensOf(s, 'P2', 'fish-token-blb')).toHaveLength(1);
  });

  it('Valley Rally: your creatures get +2/+0; promised, one of them also gains first strike', () => {
    let s = giftGame();
    const rally = put(s, 'P1', 'valley-rally', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    const rat = put(s, 'P1', 'test-rat');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rally, targets: [card(rat)], gift: 'P2' }).state;
    expect([powerOf(s, s.cards[bear]!), powerOf(s, s.cards[rat]!)]).toEqual([3, 3]);
    expect([hasKeyword(s, s.cards[bear]!, 'FirstStrike'), hasKeyword(s, s.cards[rat]!, 'FirstStrike')]).toEqual([false, true]);
  });

  it('Wildfire Howl: 2 damage to each creature; promised, also 1 damage to any target', () => {
    let s = giftGame();
    const howl = put(s, 'P1', 'wildfire-howl', 'hand');
    const big = put(s, 'P2', 'scrapshooter');
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { R: 2, C: 1 });
    expect(castWays(s, howl).filter((a) => !a.gift).every((a) => (a.targets ?? []).length === 0)).toBe(true);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: howl, targets: [player('P2')], gift: 'P2' }).state;
    expect(s.players.P2!.life).toBe(19);
    expect(zone(s, bear)).toBe('graveyard');
    expect(s.cards[big]!.damage).toBe(2);
    expect(s.players.P2!.hand).toHaveLength(1);
  });

  it('Longstalk Brawl: your creature fights one you don\'t control; promised, it gets a +1/+1 counter first', () => {
    let s = giftGame();
    const brawl = put(s, 'P1', 'longstalk-brawl', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    const rat = put(s, 'P2', 'test-rat');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: brawl, targets: [card(bear), card(rat)], gift: 'P2' }).state;
    expect([zone(s, bear), zone(s, rat)]).toEqual(['battlefield', 'graveyard']);
    expect(powerOf(s, s.cards[bear]!)).toBe(2);

    let t = giftGame();
    const brawl2 = put(t, 'P1', 'longstalk-brawl', 'hand');
    const frog = put(t, 'P1', 'test-frog');
    const bird = put(t, 'P2', 'test-bird');
    mana(t, 'P1', { G: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: brawl2, targets: [card(frog), card(bird)] }).state;
    expect([zone(t, frog), zone(t, bird)]).toEqual(['graveyard', 'graveyard']);
  });

  it('Peerless Recycling: one permanent card back to hand; promised, two', () => {
    let s = giftGame();
    const recycle = put(s, 'P1', 'peerless-recycling', 'hand');
    const a = put(s, 'P1', 'test-frog', 'graveyard');
    const b = put(s, 'P1', 'island', 'graveyard');
    mana(s, 'P1', { G: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: recycle, targets: [card(a), card(b)] })).toBeTruthy();
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: recycle, targets: [card(a), card(a)], gift: 'P2' })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: recycle, targets: [card(a), card(b)], gift: 'P2' }).state;
    expect([zone(s, a), zone(s, b)]).toEqual(['hand', 'hand']);
  });

  it('Wear Down: one artifact or enchantment; promised, exactly two', () => {
    let s = giftGame();
    const wear = put(s, 'P1', 'wear-down', 'hand');
    const one = put(s, 'P2', 'starforged-sword');
    mana(s, 'P1', { G: 1, C: 1 });
    expect(giftWays(s, wear)).toEqual(['-']);
    const two = put(s, 'P2', 'starforged-sword');
    expect(giftWays(s, wear)).toEqual(['-', 'P2']);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: wear, targets: [card(one)], gift: 'P2' })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wear, targets: [card(one), card(two)], gift: 'P2' }).state;
    expect([zone(s, one), zone(s, two)]).toEqual(['graveyard', 'graveyard']);
  });

  it('Scrapshooter: promised, when it enters the opponent draws and it destroys an artifact or enchantment they control; not promised, neither', () => {
    let s = giftGame();
    const shooter = put(s, 'P1', 'scrapshooter', 'hand');
    const sword = put(s, 'P2', 'starforged-sword');
    mana(s, 'P1', { G: 2, C: 1 });
    expect(giftWays(s, shooter)).toEqual(['-', 'P2']);
    expect(playableCards(s, 'P1').filter((p) => p.card === shooter).map((p) => p.detail ?? '')).toEqual(['', ', promising P2 a gift (a card)']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shooter, targets: [], gift: 'P2' }).state;
    expect(zone(s, sword)).toBe('graveyard');
    expect(s.players.P2!.hand).toHaveLength(1);
    expect(s.cards[shooter]!.giftTo).toBe('P2');

    let t = giftGame();
    const shooter2 = put(t, 'P1', 'scrapshooter', 'hand');
    const sword2 = put(t, 'P2', 'starforged-sword');
    mana(t, 'P1', { G: 2, C: 1 });
    t = castAndResolve(t, { type: 'CastSpell', player: 'P1', card: shooter2, targets: [] });
    expect(t.stack).toHaveLength(0);
    expect([zone(t, sword2), t.players.P2!.hand.length]).toEqual(['battlefield', 0]);
  });

  it('Scrapshooter: the gift is still given if it left the battlefield before that trigger resolved', () => {
    let s = giftGame();
    const shooter = put(s, 'P1', 'scrapshooter', 'hand');
    mana(s, 'P1', { G: 2, C: 1 });
    s = castAndResolve(s, { type: 'CastSpell', player: 'P1', card: shooter, targets: [], gift: 'P2' });
    // No artifact or enchantment to destroy: only the gift trigger is on the stack.
    expect(s.stack).toHaveLength(1);
    const kill = put(s, 'P1', 'nocturnal-hunger', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(shooter)] }).state;
    expect(zone(s, shooter)).toBe('graveyard');
    expect(s.cards[shooter]!.giftTo).toBeUndefined();
    expect(s.players.P2!.hand).toHaveLength(1);
  });

  it('Starforged Sword: promised, it enters attached to your creature (and the opponent gets a tapped Fish); equipped creature gets +3/+3 and loses flying', () => {
    let s = giftGame();
    const sword = put(s, 'P1', 'starforged-sword', 'hand');
    const flier = put(s, 'P1', 'test-flier');
    mana(s, 'P1', { C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sword, targets: [], gift: 'P2' }).state;
    expect(s.cards[sword]!.attachedTo).toBe(flier);
    expect([powerOf(s, s.cards[flier]!), toughnessOf(s, s.cards[flier]!)]).toEqual([4, 4]);
    expect(hasKeyword(s, s.cards[flier]!, 'Flying')).toBe(false);
    expect(t_tapped(s, tokensOf(s, 'P2', 'fish-token-blb'))).toEqual([true]);

    let t = giftGame();
    const sword2 = put(t, 'P1', 'starforged-sword', 'hand');
    put(t, 'P1', 'test-flier');
    mana(t, 'P1', { C: 4 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: sword2, targets: [] }).state;
    expect(t.cards[sword2]!.attachedTo).toBeUndefined();
    expect(tokensOf(t, 'P2', 'fish-token-blb')).toEqual([]);
    expect(getLegalActions(t).some((a) => a.type === 'ActivateAbility' && a.card === sword2)).toBe(false);
    mana(t, 'P1', { C: 3 });
    expect(getLegalActions(t).some((a) => a.type === 'ActivateAbility' && a.card === sword2)).toBe(true);
  });

  it('the computer promises Scrapshooter\'s gift only when there\'s something to destroy', () => {
    for (const theirs of [true, false]) {
      let s = giftGame();
      const shooter = put(s, 'P1', 'scrapshooter', 'hand');
      for (let i = 0; i < 3; i++) put(s, 'P1', 'forest');
      if (theirs) put(s, 'P2', 'starforged-sword');
      const bot = basicAi(1);
      let gift: string | undefined | null = null;
      for (let i = 0; i < 12 && zone(s, shooter) === 'hand'; i++) {
        const action = bot(s, getLegalActions(s));
        if (action.type === 'PassPriority' && s.stack.length === 0) break;
        if (action.type === 'CastSpell' && action.card === shooter) gift = action.gift;
        s = settle(act(s, action)).state;
      }
      expect(zone(s, shooter)).toBe('battlefield');
      expect(gift).toBe(theirs ? 'P2' : undefined);
    }
  });
});

const t_tapped = (s: GameState, ids: string[]) => ids.map((id) => !!s.cards[id]!.tapped);

const LEGEND: CardDefinition = { id: 'test-legend', name: 'Test Legend', types: ['creature'], supertypes: ['Legendary'], subtypes: ['Frog'], manaCost: '{B}', power: 3, toughness: 3, colorIdentity: [] };
function giftGame2(players = 2): GameState {
  const s = giftGame(players);
  s.cardDefs = { ...s.cardDefs, [LEGEND.id]: LEGEND };
  return s;
}
/** The pending card choice, if any. */
const choosing = (s: GameState) => (s.pending.kind === 'chooseCards' ? s.pending : undefined);

describe('BLB3: Gift, part 2', () => {
  it('Starfall Invocation: destroy all creatures; promised, one creature card put into your graveyard this way comes back under your control', () => {
    let s = giftGame2();
    const star = put(s, 'P1', 'starfall-invocation', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    const shooter = put(s, 'P1', 'scrapshooter');
    const fish = put(s, 'P1', 'fish-token-blb', 'battlefield', { isToken: true });
    const theirs = put(s, 'P2', 'test-rat');
    // Theirs, but controlled by P1: it goes to its owner's graveyard, not P1's.
    const borrowed = put(s, 'P2', 'test-frog', 'battlefield', { controller: 'P1' });
    mana(s, 'P1', { W: 2, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: star, targets: [], gift: 'P2' });
    s = settle(s).state;
    expect(s.players.P2!.hand).toHaveLength(1);
    const choice = choosing(s);
    expect(choice).toMatchObject({ player: 'P1', purpose: 'battlefield', min: 1, max: 1 });
    expect([...choice!.cards].sort()).toEqual([bear, shooter].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [shooter] })).state;
    expect([zone(s, shooter), s.cards[shooter]!.controller]).toEqual(['battlefield', 'P1']);
    expect([zone(s, bear), zone(s, theirs), zone(s, borrowed)]).toEqual(['graveyard', 'graveyard', 'graveyard']);
    expect(s.cards[fish]?.zone === 'battlefield').toBe(false);

    let t = giftGame2();
    const star2 = put(t, 'P1', 'starfall-invocation', 'hand');
    const bear2 = put(t, 'P1', 'test-bear');
    mana(t, 'P1', { W: 2, C: 3 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: star2, targets: [] }).state;
    expect([zone(t, bear2), choosing(t)]).toEqual(['graveyard', undefined]);
  });

  it('Kitnap: you control the creature as soon as the Aura is attached; it\'s tapped, with three stun counters unless the gift was promised; it goes back when the Aura leaves', () => {
    let s = giftGame2();
    const kit = put(s, 'P1', 'kitnap', 'hand');
    const foe = put(s, 'P2', 'scrapshooter');
    mana(s, 'P1', { U: 2, C: 2 });
    expect(giftWays(s, kit)).toEqual(['-', 'P2']);
    s = castAndResolve(s, { type: 'CastSpell', player: 'P1', card: kit, targets: [card(foe)] });
    // Its enters trigger is still waiting; the creature is already P1's.
    expect(s.stack).toHaveLength(1);
    expect([s.cards[kit]!.attachedTo, s.cards[foe]!.controller]).toEqual([foe, 'P1']);
    s = settle(s).state;
    expect([s.cards[foe]!.tapped, s.cards[foe]!.namedCounters?.stun]).toEqual([true, 3]);
    moveCard({ s, ev: [] }, kit, 'graveyard');
    s = settle(act(s, { type: 'PassPriority', player: 'P1' })).state;
    expect(s.cards[foe]!.controller).toBe('P2');

    let t = giftGame2();
    const kit2 = put(t, 'P1', 'kitnap', 'hand');
    const foe2 = put(t, 'P2', 'scrapshooter');
    mana(t, 'P1', { U: 2, C: 2 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: kit2, targets: [card(foe2)], gift: 'P2' }).state;
    expect([t.cards[foe2]!.controller, t.cards[foe2]!.tapped, t.cards[foe2]!.namedCounters?.stun]).toEqual(['P1', true, undefined]);
    expect(t.players.P2!.hand).toHaveLength(1);
    // Whoever controls the Aura controls the creature.
    t.cards[kit2]!.controller = 'P2';
    t = settle(act(t, { type: 'PassPriority', player: 'P1' })).state;
    expect(t.cards[foe2]!.controller).toBe('P2');
  });

  it('Tractor Beam (same static): the creature is yours before its enters trigger resolves', () => {
    let s = giftGame2();
    const beam = put(s, 'P1', 'tractor-beam', 'hand');
    const foe = put(s, 'P2', 'test-bear');
    mana(s, 'P1', { U: 2, C: 2 });
    s = castAndResolve(s, { type: 'CastSpell', player: 'P1', card: beam, targets: [card(foe)] });
    expect(s.stack).toHaveLength(1);
    expect(s.cards[foe]!.controller).toBe('P1');
    s = settle(s).state;
    expect(s.cards[foe]!.tapped).toBe(true);
  });

  it('Coiling Rebirth: a creature card back from your graveyard; promised, also a 1/1 token copy of it unless it\'s legendary', () => {
    let s = giftGame2();
    const coil = put(s, 'P1', 'coiling-rebirth', 'hand');
    const shooter = put(s, 'P1', 'scrapshooter', 'graveyard');
    mana(s, 'P1', { B: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: coil, targets: [card(shooter)], gift: 'P2' }).state;
    expect(zone(s, shooter)).toBe('battlefield');
    const copies = s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken);
    expect(copies).toHaveLength(1);
    expect([powerOf(s, s.cards[copies[0]!]!), toughnessOf(s, s.cards[copies[0]!]!)]).toEqual([1, 1]);
    expect(s.cards[copies[0]!]!.copy?.definition.name).toBe('Scrapshooter');
    expect(s.players.P2!.hand).toHaveLength(1);

    let t = giftGame2();
    const coil2 = put(t, 'P1', 'coiling-rebirth', 'hand');
    const legend = put(t, 'P1', 'test-legend', 'graveyard');
    mana(t, 'P1', { B: 2, C: 3 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: coil2, targets: [card(legend)], gift: 'P2' }).state;
    expect(zone(t, legend)).toBe('battlefield');
    expect(t.players.P1!.battlefield.filter((id) => t.cards[id]!.isToken)).toEqual([]);

    let u = giftGame2();
    const coil3 = put(u, 'P1', 'coiling-rebirth', 'hand');
    const bear = put(u, 'P1', 'test-bear', 'graveyard');
    mana(u, 'P1', { B: 2, C: 3 });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: coil3, targets: [card(bear)] }).state;
    expect(zone(u, bear)).toBe('battlefield');
    expect(u.players.P1!.battlefield.filter((id) => u.cards[id]!.isToken)).toEqual([]);
  });

  it('Cruelclaw\'s Heist: you choose a nonland card from their hand and exile it; promised, you may cast it while it stays exiled, with mana of any type', () => {
    let s = giftGame2();
    const heist = put(s, 'P1', 'cruelclaws-heist', 'hand');
    const land = put(s, 'P2', 'island', 'hand');
    const bear = put(s, 'P2', 'test-bear', 'hand');
    const rat = put(s, 'P2', 'test-rat', 'hand');
    mana(s, 'P1', { B: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: heist, targets: [player('P2')], gift: 'P2' })).state;
    const choice = choosing(s);
    expect(choice).toMatchObject({ player: 'P1', purpose: 'discard', exileChosen: true, castWhileExiled: true });
    expect([...choice!.cards].sort()).toEqual([bear, rat].sort());
    expect(choice!.cards).not.toContain(land);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bear] })).state;
    expect(zone(s, bear)).toBe('exile');
    // The gift's card was drawn first; the island and the rat stay.
    expect(s.players.P2!.hand).toContain(rat);
    expect(s.players.P2!.hand).toContain(land);
    // Its cost is {U}; black mana pays for it.
    mana(s, 'P1', { B: 1 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === bear)).toBe(true);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear, targets: [] }).state;
    expect([zone(s, bear), s.cards[bear]!.controller]).toEqual(['battlefield', 'P1']);

    let t = giftGame2();
    const heist2 = put(t, 'P1', 'cruelclaws-heist', 'hand');
    const bear2 = put(t, 'P2', 'test-bear', 'hand');
    mana(t, 'P1', { B: 2 });
    t = settle(act(t, { type: 'CastSpell', player: 'P1', card: heist2, targets: [player('P2')] })).state;
    t = settle(act(t, { type: 'ChooseCards', player: 'P1', cards: [bear2] })).state;
    expect(zone(t, bear2)).toBe('exile');
    mana(t, 'P1', { U: 1 });
    expect(getLegalActions(t).some((a) => a.type === 'CastSpell' && a.card === bear2)).toBe(false);
  });

  it('Perch Protection: four 2/2 flying Birds and it\'s exiled; promised, the opponent takes an extra turn after this one, and your permanents (lands too) phase out while you\'re protected until your next turn', () => {
    let s = giftGame2();
    const perch = put(s, 'P1', 'perch-protection', 'hand');
    const land = put(s, 'P1', 'plains');
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { W: 2, C: 4 });
    expect(giftWays(s, perch)).toEqual(['-', 'P2']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: perch, targets: [], gift: 'P2' }).state;
    // Phased-out permanents are kept apart from the battlefield list.
    const birds = (s.players.P1!.phasedOut ?? []).filter((id) => s.cards[id]!.defId === 'bird-token-blc');
    expect(birds).toHaveLength(4);
    expect(s.players.P1!.battlefield).toEqual([]);
    expect(zone(s, perch)).toBe('exile');
    expect(s.extraTurns).toEqual(['P2']);
    expect([land, bear, ...birds].every((id) => s.cards[id]!.phasedOut)).toBe(true);
    expect(s.players.P1!.shielded).toBe(true);
    // The opponent's extra turn comes first, then their own turn; then P1's, and everything is back.
    const turns: string[] = [];
    for (let i = 0; i < 3; i++) {
      s = goTo(goTo(s, 'end'), 'upkeep');
      turns.push(s.activePlayer);
      if (s.activePlayer === 'P2') expect(s.players.P1!.shielded).toBe(true);
    }
    expect(turns).toEqual(['P2', 'P2', 'P1']);
    expect(s.players.P1!.shielded).toBeFalsy();
    expect([land, bear, ...birds].some((id) => s.cards[id]!.phasedOut)).toBe(false);

    let t = giftGame2();
    const perch2 = put(t, 'P1', 'perch-protection', 'hand');
    mana(t, 'P1', { W: 2, C: 4 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: perch2, targets: [] }).state;
    const birds2 = tokensOf(t, 'P1', 'bird-token-blc');
    expect(birds2).toHaveLength(4);
    expect(birds2.some((id) => t.cards[id]!.phasedOut)).toBe(false);
    expect([zone(t, perch2), t.extraTurns ?? [], !!t.players.P1!.shielded]).toEqual(['exile', [], false]);
    expect(hasKeyword(t, t.cards[birds2[0]!]!, 'Flying')).toBe(true);
    expect([powerOf(t, t.cards[birds2[0]!]!), toughnessOf(t, t.cards[birds2[0]!]!)]).toEqual([2, 2]);
  });

  it('an extra turn given to an opponent: the normal turn order then goes on from the player whose turn it was (rule 500.7)', () => {
    let s = giftGame2(3);
    const perch = put(s, 'P1', 'perch-protection', 'hand');
    mana(s, 'P1', { W: 2, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: perch, targets: [], gift: 'P2' }).state;
    const turns: string[] = [];
    for (let i = 0; i < 4; i++) {
      s = goTo(goTo(s, 'end'), 'upkeep');
      turns.push(s.activePlayer);
    }
    expect(turns).toEqual(['P2', 'P2', 'P3', 'P1']);
    expect(s.normalTurnOf).toBeUndefined();
  });

  it('Octomancer: promised, the opponent gets an 8/8 Octopus; at each end step it copies a creature token that entered this turn', () => {
    let s = giftGame2();
    const octo = put(s, 'P1', 'octomancer', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 3 });
    expect(playableCards(s, 'P1').filter((p) => p.card === octo).map((p) => p.detail ?? '')).toEqual(['', ', promising P2 a gift (an Octopus)']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: octo, targets: [], gift: 'P2' }).state;
    const [octopus] = tokensOf(s, 'P2', 'octopus-token-blc');
    expect([powerOf(s, s.cards[octopus!]!), toughnessOf(s, s.cards[octopus!]!)]).toEqual([8, 8]);
    s = goTo(s, 'end');
    const copies = s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken);
    expect(copies).toHaveLength(1);
    expect([powerOf(s, s.cards[copies[0]!]!), s.cards[copies[0]!]!.controller]).toEqual([8, 'P1']);

    // A token that entered on an earlier turn, or a nontoken creature, isn't a legal target.
    let t = giftGame2();
    put(t, 'P1', 'octomancer');
    put(t, 'P2', 'fish-token-blb', 'battlefield', { isToken: true, enteredTurn: 1 });
    put(t, 'P2', 'test-bear', 'battlefield', { enteredTurn: 2 });
    t = goTo(t, 'end');
    expect(t.players.P1!.battlefield.filter((id) => t.cards[id]!.isToken)).toEqual([]);
  });

  it('card summaries read the gifts and their conditions', () => {
    const d = giftGame2().cardDefs;
    expect(rulesSummary(d['kitnap']!)).toBe("You control enchanted creature. When this enters, tap enchanted creature and if the gift wasn't promised, put 3 stun counters on enchanted creature. Gift a card.");
    expect(rulesSummary(d['perch-protection']!)).toBe("Create 4 bird tokens. If the gift was promised, also until your next turn, you have protection from everything, your life total can't change, and your permanents phase out. Gift an extra turn.");
    expect(rulesSummary(d['octomancer']!)).toContain("copy of target creature token that entered the battlefield this turn. Gift an Octopus.");
    expect(rulesSummary(d['starfall-invocation']!)).toContain('If the gift was promised, also return a creature card destroyed this way');
    expect(rulesSummary(d['long-rivers-pull']!)).toBe('Counter target creature spell. If the gift was promised, instead counter target spell. Gift a card.');
    expect(rulesSummary(d['tractor-beam']!)).toBe("You control enchanted permanent. Enchanted permanent doesn't untap during its controller's untap step. When this enters, tap enchanted permanent.");
  });

  it('the computer puts Kitnap on an opponent\'s creature and promises the gift to spare it the stun counters', () => {
    let s = giftGame2();
    const kit = put(s, 'P1', 'kitnap', 'hand');
    const mine = put(s, 'P1', 'test-bear');
    const foe = put(s, 'P2', 'scrapshooter');
    for (let i = 0; i < 4; i++) put(s, 'P1', 'island');
    const bot = basicAi(1);
    let action: Cast | undefined;
    for (let i = 0; i < 12 && zone(s, kit) === 'hand'; i++) {
      const a = bot(s, getLegalActions(s));
      if (a.type === 'PassPriority' && s.stack.length === 0) break;
      if (a.type === 'CastSpell' && a.card === kit) action = a;
      s = settle(act(s, a)).state;
    }
    expect(action?.targets).toEqual([card(foe)]);
    expect(action?.gift).toBe('P2');
    expect([s.cards[foe]!.controller, s.cards[mine]!.controller]).toEqual(['P1', 'P1']);
  });
});

/** "Target creature gets +1/+1 until end of turn" ({W}), and an artifact whose {1} ability targets a creature: a spell and an ability to target with. */
const PUMP: CardDefinition = { id: 'test-pump', name: 'Test Pump', types: ['instant'], manaCost: '{W}', colorIdentity: [], effects: [{ effect: 'ModifyPT', target: 'TargetCreature', power: 1, toughness: 1 }] };
const WAND: CardDefinition = { id: 'test-wand', name: 'Test Wand', types: ['artifact'], manaCost: '{1}', colorIdentity: [], activated: [{ cost: { mana: '{1}' }, effects: [{ effect: 'ModifyPT', target: 'TargetCreature', power: 0, toughness: 1 }] }] };
function valiantGame(players = 2): GameState {
  const s = game(players);
  s.cardDefs = { ...s.cardDefs, [PUMP.id]: PUMP, [WAND.id]: WAND };
  return s;
}
const plusOnes = (s: GameState, id: string) => countersOf(s.cards[id]!, '+1/+1');
/** `who` casts a Test Pump at `target` and everything resolves. */
function pump(s: GameState, who: string, target: string): GameState {
  const spell = put(s, who, 'test-pump', 'hand');
  mana(s, who, { W: 1 });
  return cast(s, { type: 'CastSpell', player: who, card: spell, targets: [card(target)] }).state;
}

describe('BLB4: Valiant', () => {
  it('Seedglaive Mentor: the first spell or ability of yours that targets it each turn gives it a counter; later ones, an opponent\'s, and an earlier turn\'s don\'t count', () => {
    let s = valiantGame();
    const mentor = put(s, 'P1', 'seedglaive-mentor');
    s = pump(s, 'P1', mentor);
    expect(plusOnes(s, mentor)).toBe(1);
    // A second spell of yours this turn: no trigger.
    s = pump(s, 'P1', mentor);
    expect(plusOnes(s, mentor)).toBe(1);
    expect(powerOf(s, s.cards[mentor]!)).toBe(3 + 1 + 2);
    // An opponent's spell on their turn doesn't trigger it, and doesn't use up P1's first time next turn.
    s = goTo(goTo(s, 'end'), 'upkeep');
    expect(s.activePlayer).toBe('P2');
    s = goTo(s, 'main1');
    s = pump(s, 'P2', mentor);
    expect(plusOnes(s, mentor)).toBe(1);
    // P1's ability on P2's turn: P1's first this turn.
    const wand = put(s, 'P1', 'test-wand');
    s = act(s, { type: 'PassPriority', player: 'P2' });
    mana(s, 'P1', { C: 1 });
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: wand, ability: 0, targets: [card(mentor)] })).state;
    expect(plusOnes(s, mentor)).toBe(2);
  });

  it('valiant: a creature that leaves and comes back is a new object, so it can trigger again that turn', () => {
    let s = valiantGame();
    const hero = put(s, 'P1', 'heartfire-hero');
    s = pump(s, 'P1', hero);
    expect(plusOnes(s, hero)).toBe(1);
    moveCard({ s, ev: [] }, hero, 'hand');
    moveCard({ s, ev: [] }, hero, 'battlefield');
    s.cards[hero]!.controller = 'P1';
    s = pump(s, 'P1', hero);
    expect(plusOnes(s, hero)).toBe(1);
  });

  it('Flowerfoot Swordmaster: valiant gives the Mice you control +1/+0 (changelings too, not other creatures or an opponent\'s Mice); its offspring copy has valiant too', () => {
    let s = valiantGame();
    const sword = put(s, 'P1', 'flowerfoot-swordmaster', 'hand');
    const mouse = put(s, 'P1', 'test-mouse');
    const shifter = put(s, 'P1', 'test-changeling');
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-mouse');
    mana(s, 'P1', { W: 1, C: 2 });
    expect(castWays(s, sword).map((a) => !!a.offspring)).toEqual([false, true]);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sword, targets: [], offspring: true }).state;
    const [copy] = offspringOf(s, 'P1', 'flowerfoot-swordmaster');
    expect(s.cards[copy!]!.copy?.printing).toEqual({ set: 'tblb', number: '1' });
    s = pump(s, 'P1', copy!);
    expect([mouse, shifter, bear, theirs, sword].map((id) => powerOf(s, s.cards[id]!))).toEqual([2, 2, 1, 1, 2]);
    // The copy: 1/1, +1/+1 from the pump and +1/+0 from its own valiant.
    expect(powerOf(s, s.cards[copy!]!)).toBe(3);
    expect(rulesSummary(s.cardDefs['flowerfoot-swordmaster']!)).toBe('1/2 Valiant — Whenever this creature becomes the target of a spell or ability you control for the first time each turn, all Mouse creatures you control get +1/+0 until end of turn. Offspring {2}.');
  });

  it('Mouse Trapper: valiant taps target creature an opponent controls', () => {
    let s = valiantGame();
    const trapper = put(s, 'P1', 'mouse-trapper');
    const foe = put(s, 'P2', 'test-bear');
    s = pump(s, 'P1', trapper);
    expect(s.cards[foe]!.tapped).toBe(true);
  });

  it('Nettle Guard: valiant gives it +0/+2; {1}, sacrifice it: destroy target artifact or enchantment', () => {
    let s = valiantGame();
    const guard = put(s, 'P1', 'nettle-guard');
    const wand = put(s, 'P2', 'test-wand');
    s = pump(s, 'P1', guard);
    expect([powerOf(s, s.cards[guard]!), toughnessOf(s, s.cards[guard]!)]).toEqual([4, 4]);
    mana(s, 'P1', { C: 1 });
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: guard, ability: 0, targets: [card(wand)] })).state;
    expect([zone(s, guard), zone(s, wand)]).toEqual(['graveyard', 'graveyard']);
  });

  it('Whiskervale Forerunner: a creature card with mana value 3 or less from the top five; on your turn it may go onto the battlefield, otherwise into your hand; the rest go to the bottom', () => {
    let t = valiantGame();
    const fore2 = put(t, 'P1', 'whiskervale-forerunner');
    put(t, 'P1', 'whiskervale-forerunner', 'library');
    const bear2 = put(t, 'P1', 'test-bear', 'library');
    const spell = put(t, 'P1', 'test-pump', 'hand');
    mana(t, 'P1', { W: 1 });
    t = settle(act(t, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(fore2)] })).state;
    const look = choosing(t);
    expect(look).toMatchObject({ purpose: 'lookTop', battlefieldIfYourTurn: true, revealTaken: true });
    // The 4-mana Forerunner isn't offered; the bear is.
    expect(look!.cards).toEqual([bear2]);
    expect(look!.looked).toHaveLength(5);
    t = act(t, { type: 'ChooseCards', player: 'P1', cards: [bear2] });
    expect(choosing(t)).toMatchObject({ purpose: 'battlefieldElseHand', cards: [bear2] });
    t = settle(act(t, { type: 'ChooseCards', player: 'P1', cards: [bear2] })).state;
    expect([zone(t, bear2), t.cards[bear2]!.controller]).toEqual(['battlefield', 'P1']);
    // The other four went to the bottom.
    expect(t.players.P1!.library.slice(-4)).toHaveLength(4);
    expect(t.players.P1!.library.slice(0, 1)).not.toContain(bear2);

    // On an opponent's turn it goes into your hand.
    let u = valiantGame();
    const fore3 = put(u, 'P1', 'whiskervale-forerunner');
    const bear3 = put(u, 'P1', 'test-bear', 'library');
    u = goTo(goTo(u, 'end'), 'upkeep');
    expect(u.activePlayer).toBe('P2');
    const spell3 = put(u, 'P1', 'test-pump', 'hand');
    u = act(u, { type: 'PassPriority', player: 'P2' });
    mana(u, 'P1', { W: 1 });
    u = act(u, { type: 'CastSpell', player: 'P1', card: spell3, targets: [card(fore3)] });
    u = settle(u).state;
    expect(choosing(u)).toMatchObject({ purpose: 'lookTop', cards: [bear3] });
    u = settle(act(u, { type: 'ChooseCards', player: 'P1', cards: [bear3] })).state;
    expect(zone(u, bear3)).toBe('hand');
  });

  it('Emberheart Challenger: valiant exiles the top card of your library, which you may play this turn only', () => {
    let s = valiantGame();
    const ember = put(s, 'P1', 'emberheart-challenger');
    const top = put(s, 'P1', 'test-bear', 'library');
    s = pump(s, 'P1', ember);
    expect(zone(s, top)).toBe('exile');
    mana(s, 'P1', { U: 1 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === top)).toBe(true);
    s = goTo(goTo(s, 'end'), 'upkeep');
    s = goTo(goTo(s, 'end'), 'upkeep');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 1 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === top)).toBe(false);
    expect(rulesSummary(s.cardDefs['emberheart-challenger']!)).toContain('first time each turn, exile the top card of your library; until end of turn, you may play it.');
  });

  it('Heartfire Hero: valiant puts a +1/+1 counter on it; when it dies, it deals damage equal to its power to each opponent', () => {
    let s = valiantGame(3);
    const hero = put(s, 'P1', 'heartfire-hero');
    s = pump(s, 'P1', hero);
    // 1/1, +1/+1 from the pump and a +1/+1 counter.
    expect([plusOnes(s, hero), powerOf(s, s.cards[hero]!)]).toEqual([1, 3]);
    const before = s.turnOrder.map((pid) => s.players[pid]!.life);
    // Lethal damage: it dies as a state-based action, and its power as it last existed (3) is dealt to each opponent.
    s.cards[hero]!.damage = 5;
    s = settle(act(s, { type: 'PassPriority', player: 'P1' })).state;
    expect(zone(s, hero)).toBe('graveyard');
    expect(s.turnOrder.map((pid) => s.players[pid]!.life)).toEqual([before[0], before[1]! - 3, before[2]! - 3]);
  });

  it('Whiskerquill Scribe: valiant lets you discard a card to draw one', () => {
    let s = valiantGame();
    const scribe = put(s, 'P1', 'whiskerquill-scribe');
    const junk = put(s, 'P1', 'island', 'hand');
    const spell = put(s, 'P1', 'test-pump', 'hand');
    mana(s, 'P1', { W: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(scribe)] })).state;
    expect(choosing(s)).toMatchObject({ purpose: 'discard', min: 0, max: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [junk] })).state;
    expect(zone(s, junk)).toBe('graveyard');
    expect(s.players.P1!.hand).toHaveLength(1);

    let t = valiantGame();
    const scribe2 = put(t, 'P1', 'whiskerquill-scribe');
    put(t, 'P1', 'island', 'hand');
    const spell2 = put(t, 'P1', 'test-pump', 'hand');
    mana(t, 'P1', { W: 1 });
    t = settle(act(t, { type: 'CastSpell', player: 'P1', card: spell2, targets: [card(scribe2)] })).state;
    t = settle(act(t, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(t.players.P1!.hand).toHaveLength(1);
    expect(t.players.P1!.graveyard).not.toContain(scribe2);
    expect(rulesSummary(t.cardDefs['whiskerquill-scribe']!)).toContain('first time each turn, you may discard a card and if you do, draw a card.');
  });

  it('Veteran Guardmouse: castable for {3}{R} or {3}{W} (hybrid); valiant gives it +1/+0 and first strike, then scry 1', () => {
    let s = valiantGame();
    const mouse = put(s, 'P1', 'veteran-guardmouse', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    expect(castWays(s, mouse)).toHaveLength(1);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mouse, targets: [] }).state;
    expect(zone(s, mouse)).toBe('battlefield');
    const spell = put(s, 'P1', 'test-pump', 'hand');
    mana(s, 'P1', { W: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(mouse)] }), { surveilToGraveyard: false }).state;
    expect([powerOf(s, s.cards[mouse]!), hasKeyword(s, s.cards[mouse]!, 'FirstStrike')]).toEqual([5, true]);

    const t = valiantGame();
    const mouse2 = put(t, 'P1', 'veteran-guardmouse', 'hand');
    mana(t, 'P1', { W: 1, C: 3 });
    expect(castWays(t, mouse2)).toHaveLength(1);
    const u = valiantGame();
    const mouse3 = put(u, 'P1', 'veteran-guardmouse', 'hand');
    mana(u, 'P1', { U: 1, C: 3 });
    expect(castWays(u, mouse3)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------

/** A Food token of yours. */
const food = (s: GameState, pid = 'P1') => put(s, pid, 'food-token-blb', 'battlefield', { isToken: true });
/** `n` lands in a player's graveyard. */
const yardOf = (s: GameState, n: number, pid = 'P1') => Array.from({ length: n }, () => put(s, pid, 'island', 'graveyard'));
const onField = (s: GameState, id: string) => Object.values(s.players).some((p) => p.battlefield.includes(id));
/** The pending forage choice, if there is one. */
const forageChoice = (s: GameState) => (s.pending.kind === 'chooseCards' && s.pending.purpose === 'forage' ? s.pending : undefined);
const forage = (s: GameState, cards: string[], pid = 'P1') => settle(act(s, { type: 'ChooseCards', player: pid, cards })).state;

describe('BLB5, part 1: Forage and Food', () => {
  it('Treetop Sentries: as it enters you may forage, a Food or exactly three graveyard cards; if you do, draw a card', () => {
    let s = game();
    const meal = food(s);
    const yard = yardOf(s, 4);
    const sentries = put(s, 'P1', 'treetop-sentries', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: sentries })).state;
    expect(forageChoice(s)).toMatchObject({ player: 'P1', min: 0, max: 3, cards: [meal, ...yard] });
    // Two graveyard cards, or a Food and two cards, isn't foraging.
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: yard.slice(0, 2) })).toMatch(/To forage/);
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: [meal, yard[0]!, yard[1]!] })).toMatch(/To forage/);
    const r = actWithEvents(s, { type: 'ChooseCards', player: 'P1', cards: yard.slice(0, 3) });
    expect(describeEvent(r.state, r.events.find((e) => e.type === 'Foraged')!, 'P1')).toBe('  You forage, exiling Island, Island, Island from your graveyard.');
    s = settle(r.state).state;
    expect(yard.map((id) => zone(s, id))).toEqual(['exile', 'exile', 'exile', 'graveyard']);
    expect(s.players.P1!.hand).toHaveLength(1);
    expect(onField(s, meal)).toBe(true);
    // A second one sacrifices the Food; a third, with one graveyard card and no Food, can't forage: no choice, no card.
    const second = put(s, 'P1', 'treetop-sentries', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: second })).state;
    expect(forageChoice(s)!.cards).toEqual([meal]);
    s = forage(s, [meal]);
    expect(onField(s, meal)).toBe(false);
    expect(s.players.P1!.hand).toHaveLength(2);
    const third = put(s, 'P1', 'treetop-sentries', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: third })).state;
    expect(forageChoice(s)).toBeUndefined();
    expect(s.players.P1!.hand).toHaveLength(2);
    expect(rulesSummary(s.cardDefs['treetop-sentries']!)).toBe('2/4 Reach. When this enters, you may forage (exile three cards from your graveyard or sacrifice a Food) and if you do, draw a card.');
  });

  it('forage is optional: choosing nothing keeps the Food and the cards, and "if you do" doesn\'t happen', () => {
    let s = game();
    const meal = food(s);
    const yard = yardOf(s, 3);
    const sentries = put(s, 'P1', 'treetop-sentries', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: sentries })).state;
    s = forage(s, []);
    expect(onField(s, meal)).toBe(true);
    expect(yard.map((id) => zone(s, id))).toEqual(['graveyard', 'graveyard', 'graveyard']);
    expect(s.players.P1!.hand).toHaveLength(0);
  });

  it('Bushy Bodyguard: if it forages as it enters it gets two +1/+1 counters; its offspring copy is a 1/1 with its own token image', () => {
    let s = game();
    const meal = food(s);
    const guard = put(s, 'P1', 'bushy-bodyguard', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: guard })).state;
    s = forage(s, [meal]);
    expect(plusOnes(s, guard)).toBe(2);
    expect([powerOf(s, s.cards[guard]!), toughnessOf(s, s.cards[guard]!)]).toEqual([4, 3]);
    // With nothing to forage: no choice, no counters, for it or its offspring copy.
    const second = put(s, 'P1', 'bushy-bodyguard', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    expect(castWays(s, second).map((a) => !!a.offspring)).toEqual([false, true]);
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: second, targets: [], offspring: true })).state;
    expect(forageChoice(s)).toBeUndefined();
    const [copy] = offspringOf(s, 'P1', 'bushy-bodyguard');
    expect(s.cards[copy!]!.copy?.printing).toEqual({ set: 'tblb', number: '20' });
    expect([plusOnes(s, second), plusOnes(s, copy!), powerOf(s, s.cards[copy!]!)]).toEqual([0, 0, 1]);
  });

  it('Curious Forager: when you forage as it enters, return target permanent card from your graveyard to your hand', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const spell = put(s, 'P1', 'savor', 'graveyard');
    const lands = yardOf(s, 2);
    const forager = put(s, 'P1', 'curious-forager', 'hand');
    mana(s, 'P1', { G: 1, C: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: forager })).state;
    // Exiling Savor and the two lands leaves the Bear to return.
    s = forage(s, [spell, ...lands]);
    expect(zone(s, bear)).toBe('hand');
    // Declined: nothing returns.
    const again = put(s, 'P1', 'curious-forager', 'hand');
    const other = put(s, 'P1', 'test-frog', 'graveyard');
    food(s);
    mana(s, 'P1', { G: 1, C: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: again })).state;
    s = forage(s, []);
    expect(zone(s, other)).toBe('graveyard');
    expect(rulesSummary(s.cardDefs['curious-forager']!)).toContain('and when you do, return target permanent card from your graveyard to your hand');
  });

  it('Corpseberry Cultivator: at the beginning of combat on your turn you may forage; whenever you forage, by an effect or a cost, it gets a +1/+1 counter', () => {
    let s = game();
    expect(s.cardDefs['corpseberry-cultivator']!.manaCost).toBe('{1}{B/G}{B/G}');
    const cultivator = put(s, 'P1', 'corpseberry-cultivator');
    const meal = food(s);
    s = goTo(s, 'beginCombat');
    expect(forageChoice(s)!.cards).toEqual([meal]);
    s = forage(s, [meal]);
    expect(plusOnes(s, cultivator)).toBe(1);
    // Feed the Cycle's forage cost counts too.
    s = goTo(s, 'main2');
    const yard = yardOf(s, 3);
    const victim = put(s, 'P2', 'test-bear');
    const spell = put(s, 'P1', 'feed-the-cycle', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(victim)], costCards: yard }).state;
    expect(plusOnes(s, cultivator)).toBe(2);
    // Not on an opponent's turn, and an opponent's forage doesn't count.
    s = goTo(goTo(s, 'end'), 'upkeep');
    food(s, 'P2');
    s = goTo(s, 'beginCombat');
    expect(s.activePlayer).toBe('P2');
    expect(forageChoice(s)).toBeUndefined();
    expect(plusOnes(s, cultivator)).toBe(2);
  });

  it('Feed the Cycle: as an additional cost forage (a Food, or any three graveyard cards) or pay {B}; destroy target creature or planeswalker', () => {
    let s = game();
    const meal = food(s);
    const yard = yardOf(s, 4);
    const victim = put(s, 'P2', 'test-bear');
    const land = put(s, 'P2', 'island');
    const spell = put(s, 'P1', 'feed-the-cycle', 'hand');
    mana(s, 'P1', { B: 2, C: 1 });
    const ways = castWays(s, spell).filter((a) => a.targets?.[0] && 'card' in a.targets[0] && a.targets[0].card === victim);
    expect(ways.map((a) => a.costCards ?? [])).toEqual([[meal], yard.slice(0, 3), []]);
    expect(ways[1]!.costPool).toEqual(yard);
    expect(castWays(s, spell).some((a) => a.targets?.some((t) => 'card' in t && t.card === land))).toBe(false);
    // Any three of the four, but not two, and not a Food plus cards.
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(victim)], costCards: yard.slice(0, 2) })).toMatch(/forage|{B}|mana/i);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(victim)], costCards: [meal, yard[0]!, yard[1]!] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(victim)], costCards: yard.slice(1) }).state;
    expect(zone(s, victim)).toBe('graveyard');
    expect(yard.map((id) => zone(s, id))).toEqual(['graveyard', 'exile', 'exile', 'exile']);
    expect(s.players.P1!.manaPool.B + s.players.P1!.manaPool.C).toBe(1);
    // Paying {B} instead: {1}{B} plus {B}.
    const second = put(s, 'P1', 'feed-the-cycle', 'hand');
    const walker = put(s, 'P2', 'test-bear');
    s.players.P1!.manaPool = { ...s.players.P1!.manaPool, B: 2, C: 1 };
    s.players.P1!.manaPool.C = 0;
    // Without foraging it needs {1}{B} plus {B}: two mana isn't enough.
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: second, targets: [card(walker)] })).toBeTruthy();
    s.players.P1!.manaPool.C = 1;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second, targets: [card(walker)] }).state;
    expect(zone(s, walker)).toBe('graveyard');
    expect(onField(s, meal)).toBe(true);
    expect(s.players.P1!.manaPool.B + s.players.P1!.manaPool.C).toBe(0);
    expect(rulesSummary(s.cardDefs['feed-the-cycle']!)).toBe('Destroy target creature or planeswalker. As an additional cost, forage or pay {B} (exile three cards from your graveyard or sacrifice a Food).');
  });

  it('Camellia, the Seedmiser: other Squirrels you control have menace; sacrificing one or more Foods makes one Squirrel; {2}, forage: +1/+1 counters on your other Squirrels', () => {
    let s = game();
    const camellia = put(s, 'P1', 'camellia-the-seedmiser');
    const squirrel = put(s, 'P1', 'test-squirrel');
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-squirrel');
    expect([camellia, squirrel, bear, theirs].map((id) => hasKeyword(s, s.cards[id]!, 'Menace'))).toEqual([true, true, false, false]);
    const [a, b] = [food(s), food(s)];
    yardOf(s, 3);
    // Forage by sacrificing a Food: the ability's counters, and a 1/1 Squirrel for the Food.
    mana(s, 'P1', { C: 2 });
    const ways = getLegalActions(s).filter((x): x is Extract<Action, { type: 'ActivateAbility' }> => x.type === 'ActivateAbility' && x.card === camellia);
    expect(ways.map((x) => x.costCards?.length)).toEqual([1, 1, 3]);
    s = settle(act(s, ways[0]!)).state;
    expect(onField(s, a)).toBe(false);
    expect([plusOnes(s, squirrel), plusOnes(s, camellia), plusOnes(s, bear), plusOnes(s, theirs)]).toEqual([1, 0, 0, 0]);
    const made = tokensOf(s, 'P1', 'squirrel-token-blb');
    expect(made).toHaveLength(1);
    expect(hasKeyword(s, s.cards[made[0]!]!, 'Menace')).toBe(true);
    // The Food's trigger resolves first (it went on the stack above the ability), so the new Squirrel got a counter too.
    expect(plusOnes(s, made[0]!)).toBe(1);
    // Foraging from the graveyard sacrifices nothing: no Squirrel.
    mana(s, 'P1', { C: 2 });
    const triple = getLegalActions(s).find((x): x is Extract<Action, { type: 'ActivateAbility' }> => x.type === 'ActivateAbility' && x.card === camellia && x.costCards?.length === 3)!;
    s = settle(act(s, triple)).state;
    expect(tokensOf(s, 'P1', 'squirrel-token-blb')).toHaveLength(1);
    expect([plusOnes(s, squirrel), plusOnes(s, made[0]!)]).toEqual([2, 2]);
    // A Food's own "{2}, {T}, Sacrifice this artifact" is a sacrifice too.
    mana(s, 'P1', { C: 2 });
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: b, ability: 0, targets: [] })).state;
    expect(s.players.P1!.life).toBe(23);
    expect(tokensOf(s, 'P1', 'squirrel-token-blb')).toHaveLength(2);
    expect(rulesSummary(s.cardDefs['camellia-the-seedmiser']!)).toContain('Whenever you sacrifice one or more Foods, create a squirrel token');
  });

  it('Thornvault Forager: {T}: add {G}, or {T}, forage: add two mana in any combination of colors; {3}{G}, {T}: search for a Squirrel', () => {
    let s = game();
    const forager = put(s, 'P1', 'thornvault-forager');
    const meal = food(s);
    let ways = manaWays(s, forager);
    // {G}, then the 15 two-color outputs for the one way to forage (the Food).
    expect(ways[0]).toMatchObject({ mana: 'G' });
    expect(ways[0]!.costCards).toBeUndefined();
    const paid = ways.filter((a) => a.costCards);
    expect(paid).toHaveLength(15);
    expect(paid.every((a) => a.costCards![0] === meal)).toBe(true);
    const wu = paid.find((a) => a.output === 1)!;
    s = act(s, wu);
    expect([s.players.P1!.manaPool.W, s.players.P1!.manaPool.U]).toEqual([1, 1]);
    expect(onField(s, meal)).toBe(false);
    expect(s.cards[forager]!.tapped).toBe(true);
    // With nothing to forage, only {G} is offered, and a forage without cards is refused.
    s.cards[forager]!.tapped = false;
    ways = manaWays(s, forager);
    expect(ways.map((a) => a.mana)).toEqual(['G']);
    expect(rejected(s, { type: 'ActivateManaAbility', player: 'P1', card: forager, mana: 'W', output: 0, payWith: 0 } as Action)).toBeTruthy();
    // Three graveyard cards: any three, from the cost pool.
    const yard = yardOf(s, 4);
    const triple = manaWays(s, forager).filter((a) => a.costCards?.length === 3);
    expect(triple).toHaveLength(15);
    expect(triple[0]!.costPool).toEqual(yard);
    s = act(s, { ...triple.find((a) => a.output === 14)!, costCards: [yard[0]!, yard[2]!, yard[3]!] });
    expect(s.players.P1!.manaPool.G).toBe(2);
    expect(yard.map((id) => zone(s, id))).toEqual(['exile', 'graveyard', 'exile', 'exile']);
    // The search: a Squirrel card, revealed, to hand.
    s.cards[forager]!.tapped = false;
    const nut = put(s, 'P1', 'test-squirrel', 'library');
    s.players.P1!.manaPool = { ...s.players.P1!.manaPool, G: 1, C: 3 };
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: forager, ability: 0, targets: [] }).state;
    expect(zone(s, nut)).toBe('hand');
  });

  it('Savor: target creature gets -2/-2 until end of turn; create a Food', () => {
    let s = game();
    const target = put(s, 'P2', 'treetop-sentries');
    const spell = put(s, 'P1', 'savor', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)] }).state;
    expect([powerOf(s, s.cards[target]!), toughnessOf(s, s.cards[target]!)]).toEqual([0, 2]);
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(1);
  });

  it('Cache Grab: mill four, you may put a permanent card milled this way into your hand; a Food if you control a Squirrel or took a Squirrel card', () => {
    let s = game();
    const nut = put(s, 'P1', 'test-squirrel', 'library');
    const spell2 = put(s, 'P1', 'savor', 'library');
    const bear = put(s, 'P1', 'test-bear', 'library');
    const old = put(s, 'P1', 'test-frog', 'graveyard');
    put(s, 'P1', 'island', 'library');
    const grab = put(s, 'P1', 'cache-grab', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: grab })).state;
    // Only milled permanent cards: not Savor, not the Frog that was already there.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'hand', min: 0, max: 1 });
    const offered = (s.pending as { cards: string[] }).cards;
    expect(offered).toContain(nut);
    expect(offered).toContain(bear);
    expect(offered).not.toContain(spell2);
    expect(offered).not.toContain(old);
    // Taking the Bear, with no Squirrel: no Food.
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bear] })).state;
    expect(zone(s, bear)).toBe('hand');
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(0);
    // Taking a Squirrel card makes a Food.
    put(s, 'P1', 'island', 'library');
    const nut2 = put(s, 'P1', 'test-squirrel', 'library');
    const grab2 = put(s, 'P1', 'cache-grab', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: grab2 })).state;
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [nut2] })).state;
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(1);
    // Controlling a Squirrel makes one even if you take nothing.
    put(s, 'P1', 'test-squirrel');
    const grab3 = put(s, 'P1', 'cache-grab', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: grab3 })).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(2);
    expect(rulesSummary(s.cardDefs['cache-grab']!)).toBe('Mill 4. You may put a permanent card from among the milled cards into your hand. If you control a Squirrel or returned a Squirrel card to your hand this way, create a food token.');
  });

  it('Honored Dreyleader: enters with a counter for each other Squirrel and/or Food you control; whenever another one enters, another counter', () => {
    let s = game();
    put(s, 'P1', 'test-squirrel');
    food(s);
    food(s);
    put(s, 'P1', 'test-bear');
    put(s, 'P2', 'test-squirrel');
    const leader = put(s, 'P1', 'honored-dreyleader', 'hand');
    mana(s, 'P1', { G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: leader }).state;
    expect(plusOnes(s, leader)).toBe(3);
    // A Food you make, and a Squirrel that enters: one each. Not a Bear, and not an opponent's Squirrel.
    const savor = put(s, 'P1', 'savor', 'hand');
    const target = put(s, 'P2', 'test-bear');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: savor, targets: [card(target)] }).state;
    expect(plusOnes(s, leader)).toBe(4);
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog }).state;
    expect(plusOnes(s, leader)).toBe(4);
    const nut = put(s, 'P1', 'test-squirrel', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: nut }).state;
    expect(plusOnes(s, leader)).toBe(5);
    expect(rulesSummary(s.cardDefs['honored-dreyleader']!)).toBe('1/1 Trample. When this enters, put a +1/+1 counter on this card for each other Squirrel or Food you control. Whenever another Squirrel or Food you control enters, put a +1/+1 counter on this card.');
  });

  it('Pawpatch Formation: destroy target creature with flying, or target enchantment, or draw a card and make a Food', () => {
    let s = game();
    s.cardDefs = { ...s.cardDefs, [FLIER.id]: FLIER };
    const flier = put(s, 'P2', 'test-flier');
    const walker = put(s, 'P2', 'test-bear');
    const spell = put(s, 'P1', 'pawpatch-formation', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    const firstMode = castWays(s, spell).filter((a) => a.mode === 0);
    expect(firstMode.flatMap((a) => a.targets ?? []).map((t) => ('card' in t ? t.card : t))).toEqual([flier]);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, mode: 0, targets: [card(walker)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, mode: 0, targets: [card(flier)] }).state;
    expect(zone(s, flier)).toBe('graveyard');
    const second = put(s, 'P1', 'pawpatch-formation', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second, targets: [], mode: 2 }).state;
    expect(s.players.P1!.hand).toHaveLength(1);
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(1);
    expect(rulesSummary(s.cardDefs['pawpatch-formation']!)).toBe('Mode 1: destroy target creature with flying. Mode 2: destroy target enchantment. Mode 3: draw a card and create a food token.');
  });

  it('Vinereap Mentor makes a Food when it enters and when it dies; Bumbleflower\'s Sharepot makes one and later destroys a nonland permanent at sorcery speed', () => {
    let s = game();
    const mentor = put(s, 'P1', 'vinereap-mentor', 'hand');
    mana(s, 'P1', { B: 1, G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mentor }).state;
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(1);
    const savor = put(s, 'P1', 'savor', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: savor, targets: [card(mentor)] }).state;
    expect(zone(s, mentor)).toBe('graveyard');
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(3);
    const pot = put(s, 'P1', 'bumbleflowers-sharepot', 'hand');
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pot }).state;
    expect(tokensOf(s, 'P1', 'food-token-blb')).toHaveLength(4);
    const victim = put(s, 'P2', 'test-bear');
    const land = put(s, 'P2', 'island');
    mana(s, 'P1', { C: 5 });
    const sac = getLegalActions(s).filter((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && a.card === pot);
    expect(sac.flatMap((a) => a.targets ?? []).some((t) => 'card' in t && t.card === land)).toBe(false);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: pot, ability: 0, targets: [card(victim)] }).state;
    expect([zone(s, victim), zone(s, pot)]).toEqual(['graveyard', 'graveyard']);
  });

  it('online: a forage cost\'s graveyard pool is aliased, and the three cards a player picks map back', () => {
    let s = game();
    const forager = put(s, 'P1', 'thornvault-forager');
    const camellia = put(s, 'P1', 'camellia-the-seedmiser');
    const yard = yardOf(s, 4);
    mana(s, 'P1', { C: 2 });
    let n = 0;
    const book = new AliasBook(() => `a${n++}`);
    const update = playerUpdate(s, 'P1', book);
    const tap = update.legal.find((a): a is ManaTap => a.type === 'ActivateManaAbility' && a.costPool !== undefined && a.output === 0)!;
    const ability = update.legal.find((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && a.costPool !== undefined)!;
    expect([...tap.costPool!, ...ability.costPool!].some((id) => yard.includes(id))).toBe(false);
    const chosen = resolveAction({ ...tap, costCards: [tap.costPool![1]!, tap.costPool![2]!, tap.costPool![3]!] }, book) as ManaTap;
    expect([chosen.card, chosen.costCards]).toEqual([forager, yard.slice(1)]);
    expect(applyAction(s, chosen).ok).toBe(true);
    const activated = resolveAction({ ...ability, costCards: ability.costPool!.slice(0, 3) }, book) as Extract<Action, { type: 'ActivateAbility' }>;
    expect([activated.card, activated.costCards]).toEqual([camellia, yard.slice(0, 3)]);
    expect(applyAction(s, activated).ok).toBe(true);
    s = settle(act(s, activated)).state;
    expect(yard.slice(0, 3).map((id) => zone(s, id))).toEqual(['exile', 'exile', 'exile']);
  });

  it('the computer forages with its least useful graveyard cards before giving up a Food', () => {
    let s = game();
    const meal = food(s);
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const lands = yardOf(s, 3);
    const sentries = put(s, 'P1', 'treetop-sentries', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: sentries })).state;
    const pick = basicAi(1)(s, getLegalActions(s));
    expect(pick).toMatchObject({ type: 'ChooseCards' });
    const cards = (pick as { cards: string[] }).cards;
    expect(cards).toHaveLength(3);
    expect(cards).not.toContain(bear);
    expect(cards).not.toContain(meal);
    expect(cards.every((id) => lands.includes(id))).toBe(true);
  });
});

type Activate = Extract<Action, { type: 'ActivateAbility' }>;
const abilitiesOf = (s: GameState, id: string) => getLegalActions(s).filter((a): a is Activate => a.type === 'ActivateAbility' && a.card === id);
/** P1 casts Savor (target creature gets -2/-2; you create a Food) at `target`. */
function savor(s: GameState, target: string, pid = 'P1'): GameState {
  const spell = put(s, pid, 'savor', 'hand');
  mana(s, pid, { B: 1, C: 1 });
  return cast(s, { type: 'CastSpell', player: pid, card: spell, targets: [card(target)] }).state;
}
const toPlayer = (pid: string) => (options: { kind: string; player?: string }[][]) => options.find((o) => o[0]?.kind === 'player' && o[0].player === pid) as never;

describe("BLB5, part 2: Bonecache Overseer, Scavenger's Talent, Osteomancer Adept, Ygra, Sugar-Coat", () => {
  it('Bonecache Overseer: {T}, pay 1 life: draw, only once three cards left your graveyard this turn or you sacrificed a Food', () => {
    let s = game();
    const overseer = put(s, 'P1', 'bonecache-overseer');
    const yard = yardOf(s, 3);
    put(s, 'P1', 'island', 'library');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    const draw: Action = { type: 'ActivateAbility', player: 'P1', card: overseer, ability: 0 };
    expect(rejected(s, draw)).toMatch(/3 or more cards left your graveyard this turn or if you've sacrificed a Food this turn/);
    // Any way out of the graveyard counts: exile, hand, library. Two isn't enough.
    moveCard({ s, ev: [] }, yard[0]!, 'exile');
    moveCard({ s, ev: [] }, yard[1]!, 'hand');
    expect(rejected(s, draw)).toBeTruthy();
    moveCard({ s, ev: [] }, yard[2]!, 'library');
    s = cast(s, draw).state;
    expect([s.players.P1!.life, s.players.P1!.hand.length, s.cards[overseer]!.tapped]).toEqual([19, 2, true]);
    // Another game: sacrificing a Food (for 3 life) is enough too.
    let t = game();
    const second = put(t, 'P1', 'bonecache-overseer');
    const meal = food(t);
    put(t, 'P1', 'island', 'library');
    t = goTo(t, 'main1');
    mana(t, 'P1', { C: 2 });
    t = cast(t, { type: 'ActivateAbility', player: 'P1', card: meal, ability: 0 }).state;
    expect(t.players.P1!.life).toBe(23);
    t = cast(t, { type: 'ActivateAbility', player: 'P1', card: second, ability: 0 }).state;
    expect([t.players.P1!.life, t.players.P1!.hand.length]).toEqual([22, 1]);
  });

  it("Scavenger's Talent: one Food each turn when your creatures die; level 2: whenever you sacrifice a permanent, target player mills two", () => {
    let s = game();
    const talent = put(s, 'P1', 'scavengers-talent');
    const bear = put(s, 'P1', 'test-bear');
    const frog = put(s, 'P1', 'test-frog');
    s = goTo(s, 'main1');
    // Each Savor makes its own Food; the Talent adds one, only for the first creature that dies this turn.
    s = savor(s, bear);
    expect([zone(s, bear), tokensOf(s, 'P1', 'food-token-blb').length]).toEqual(['graveyard', 2]);
    s = savor(s, frog);
    expect([zone(s, frog), tokensOf(s, 'P1', 'food-token-blb').length]).toEqual(['graveyard', 3]);
    // Level 2 ({1}{B}, as a sorcery): sacrificing a Food makes the chosen player mill two.
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 0 }).state;
    expect(s.cards[talent]!.classLevel).toBe(2);
    const meal = tokensOf(s, 'P1', 'food-token-blb')[0]!;
    const library = s.players.P2!.library.length;
    mana(s, 'P1', { C: 2 });
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: meal, ability: 0 }), { targets: toPlayer('P2') }).state;
    expect([s.players.P1!.life, s.players.P2!.graveyard.length, s.players.P2!.library.length]).toEqual([23, 2, library - 2]);
    expect(rulesSummary(s.cardDefs['scavengers-talent']!)).toBe('Whenever one or more creatures you control die, create a food token. This triggers only once each turn. Level 2 — Whenever you sacrifice a permanent, target player mills 2. Level 3 — At the beginning of your end step, you may sacrifice three other nonland permanents and if you do, put a creature card from your graveyard onto the battlefield under your control with a finality counter on it.');
  });

  it("Scavenger's Talent, level 3: at your end step, sacrifice exactly three other nonland permanents (or none) to return a creature card with a finality counter", () => {
    let s = game();
    const talent = put(s, 'P1', 'scavengers-talent', 'battlefield', { classLevel: 3 });
    const meals = [food(s), food(s)];
    const bear = put(s, 'P1', 'test-bear');
    put(s, 'P1', 'island');
    const dead = put(s, 'P1', 'treetop-sentries', 'graveyard');
    for (let i = 0; i < 8; i++) put(s, 'P1', 'island', 'library');
    s = goTo(s, 'end');
    const p = choosing(s)!;
    expect(p).toMatchObject({ player: 'P1', purpose: 'sacrifice', min: 0, max: 3, noneOrMax: true });
    // Not the Talent itself or a land.
    expect([...p.cards].sort()).toEqual([...meals, bear].sort());
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: meals })).toMatch(/Choose 3 of them or none/);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [...meals, bear] });
    // The sacrifice comes first, so the Bear just sacrificed could come back too.
    expect(choosing(s)).toMatchObject({ purpose: 'battlefield', min: 1, max: 1 });
    expect([...choosing(s)!.cards].sort()).toEqual([dead, bear].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [dead] })).state;
    expect(zone(s, dead)).toBe('battlefield');
    expect(countersOf(s.cards[dead]!, 'finality')).toBe(1);
    expect(meals.some((id) => onField(s, id))).toBe(false);
    expect(zone(s, talent)).toBe('battlefield');
    // With fewer than three others, nothing is asked.
    let t = game();
    put(t, 'P1', 'scavengers-talent', 'battlefield', { classLevel: 3 });
    food(t);
    food(t);
    put(t, 'P1', 'treetop-sentries', 'graveyard');
    t = goTo(t, 'end');
    expect(choosing(t)).toBeUndefined();
  });

  it("the computer pays Scavenger's Talent's level 3 with spare tokens for a creature worth more, and otherwise declines", () => {
    let s = game();
    put(s, 'P1', 'scavengers-talent', 'battlefield', { classLevel: 3 });
    const meals = [food(s), food(s), food(s)];
    const bear = put(s, 'P1', 'test-bear');
    put(s, 'P1', 'treetop-sentries', 'graveyard');
    s = goTo(s, 'end');
    const pick = basicAi(1)(s, getLegalActions(s)) as { type: string; cards: string[] };
    expect(pick.type).toBe('ChooseCards');
    expect([...pick.cards].sort()).toEqual([...meals].sort());
    expect(pick.cards).not.toContain(bear);
    // Nothing worth returning: no sacrifice.
    let t = game();
    put(t, 'P1', 'scavengers-talent', 'battlefield', { classLevel: 3 });
    food(t);
    food(t);
    food(t);
    put(t, 'P1', 'island', 'graveyard');
    t = goTo(t, 'end');
    expect((basicAi(1)(t, getLegalActions(t)) as { cards: string[] }).cards).toEqual([]);
  });

  it('Osteomancer Adept: {T}: this turn, cast creature cards from your graveyard by foraging as well; they enter with a finality counter', () => {
    let s = game();
    const adept = put(s, 'P1', 'osteomancer-adept');
    const overseer = put(s, 'P1', 'bonecache-overseer');
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const yard = yardOf(s, 2);
    const spell = put(s, 'P1', 'savor', 'graveyard');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 1 });
    expect(castWays(s, bear)).toHaveLength(0);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: adept, ability: 0 }).state;
    expect(s.players.P1!.forageCastTurn).toBe(s.turnNumber);
    // Only creature cards; the three graveyard cards are any three others (not the card itself).
    expect(castWays(s, spell)).toHaveLength(0);
    const [way] = castWays(s, bear);
    expect(way).toMatchObject({ forageCast: true, costCards: [...yard, spell] });
    expect([...way!.costPool!].sort()).toEqual([...yard, spell].sort());
    // Its mana cost is still paid.
    expect(rejected(s, { ...way!, costCards: [yard[0]!, yard[1]!, yard[0]!] })).toMatch(/To forage/);
    s = cast(s, way!).state;
    expect(zone(s, bear)).toBe('battlefield');
    expect(countersOf(s.cards[bear]!, 'finality')).toBe(1);
    expect([...yard, spell].map((id) => zone(s, id))).toEqual(['exile', 'exile', 'exile']);
    expect(s.players.P1!.manaPool.U).toBe(0);
    // Three cards left the graveyard (and the Bear itself): Bonecache Overseer can draw.
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: overseer, ability: 0 }).state;
    expect(s.players.P1!.hand).toHaveLength(1);
    // A Food forages too; with a finality counter, it's exiled instead of dying.
    const frog = put(s, 'P1', 'test-frog', 'graveyard');
    const meal = food(s);
    mana(s, 'P1', { U: 1 });
    const viaFood = castWays(s, frog);
    expect(viaFood.map((a) => a.costCards)).toEqual([[meal]]);
    s = cast(s, viaFood[0]!).state;
    expect([zone(s, frog), onField(s, meal), countersOf(s.cards[frog]!, 'finality')]).toEqual(['battlefield', false, 1]);
    s = savor(s, frog);
    expect(zone(s, frog)).toBe('exile');
    expect(rulesSummary(s.cardDefs['osteomancer-adept']!)).toBe('2/2 Deathtouch.');
  });

  it("Osteomancer Adept's permission ends with the turn, and a creature with nothing to forage can't be cast", () => {
    let s = game();
    const adept = put(s, 'P1', 'osteomancer-adept');
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const yard = yardOf(s, 2);
    for (let i = 0; i < 6; i++) { put(s, 'P1', 'island', 'library'); put(s, 'P2', 'island', 'library'); }
    s = goTo(s, 'main1');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: adept, ability: 0 }).state;
    mana(s, 'P1', { U: 1 });
    // Two other graveyard cards and no Food: no way to forage.
    expect(castWays(s, bear)).toHaveLength(0);
    put(s, 'P1', 'island', 'graveyard');
    expect(castWays(s, bear)).toHaveLength(1);
    s = upkeepOf(s, 'P1');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 1 });
    expect(castWays(s, bear)).toHaveLength(0);
    expect(yard.map((id) => zone(s, id))).toEqual(['graveyard', 'graveyard']);
  });

  it('online: a forage cast from the graveyard keeps its graveyard pool aliased, and the chosen cards map back', () => {
    let s = game();
    const adept = put(s, 'P1', 'osteomancer-adept');
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const yard = yardOf(s, 4);
    s = goTo(s, 'main1');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: adept, ability: 0 }).state;
    mana(s, 'P1', { U: 1 });
    let n = 0;
    const book = new AliasBook(() => `a${n++}`);
    const update = playerUpdate(s, 'P1', book);
    const way = update.legal.find((a): a is Extract<Action, { type: 'CastSpell' }> => a.type === 'CastSpell' && !!a.forageCast)!;
    expect([way.card, ...way.costPool!].some((id) => id === bear || yard.includes(id))).toBe(false);
    const chosen = resolveAction({ ...way, costCards: way.costPool!.slice(1) }, book) as Extract<Action, { type: 'CastSpell' }>;
    expect([chosen.card, chosen.forageCast, chosen.costCards]).toEqual([bear, true, yard.slice(1)]);
    s = cast(s, chosen).state;
    expect([zone(s, bear), ...yard.map((id) => zone(s, id))]).toEqual(['battlefield', 'graveyard', 'exile', 'exile', 'exile']);
  });

  it('Ygra: other creatures, yours and theirs, are Food artifacts with "{2}, {T}, Sacrifice this permanent: You gain 3 life"; any Food going to a graveyard grows it', () => {
    let s = game();
    const ygra = put(s, 'P1', 'ygra-eater-of-all');
    const bear = put(s, 'P1', 'test-bear');
    const frog = put(s, 'P2', 'test-frog');
    const land = put(s, 'P1', 'island');
    s = goTo(s, 'main1');
    for (const id of [bear, frog]) {
      const d = currentDefinition(s, s.cards[id]!);
      expect(d.types).toEqual(['creature', 'artifact']);
      expect(d.subtypes).toContain('Food');
    }
    expect(currentDefinition(s, s.cards[ygra]!).types).toEqual(['creature']);
    expect(currentDefinition(s, s.cards[land]!).subtypes ?? []).not.toContain('Food');
    // The Bear sacrifices itself for 3 life: it was a Food, so Ygra gets two counters.
    mana(s, 'P1', { C: 2 });
    const [eat] = abilitiesOf(s, bear);
    expect(eat).toBeDefined();
    s = cast(s, eat!).state;
    expect([zone(s, bear), s.players.P1!.life, plusOnes(s, ygra)]).toEqual(['graveyard', 23, 2]);
    // An opponent's creature dying counts (it was a Food too), and so does a Food token (Savor makes one, then it's eaten).
    s = savor(s, frog);
    expect([zone(s, frog), plusOnes(s, ygra)]).toEqual(['graveyard', 4]);
    const meal = tokensOf(s, 'P1', 'food-token-blb')[0]!;
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: meal, ability: 0 }).state;
    expect(plusOnes(s, ygra)).toBe(6);
    expect(powerOf(s, s.cards[ygra]!)).toBe(12);
    expect(rulesSummary(s.cardDefs['ygra-eater-of-all']!)).toBe('6/6 Other creatures are Food artifacts in addition to their other types and have "{2}, {T}, Sacrifice this permanent: You gain 3 life". Whenever this becomes the target of a spell or ability an opponent controls, counter that spell or ability unless its controller sacrifices a Food. Whenever a Food is put into a graveyard from the battlefield, put 2 +1/+1 counters on this card.');
  });

  it("Ygra's ward: an opponent's spell is countered unless they sacrifice a Food (their creatures are Foods too)", () => {
    let s = game();
    const ygra = put(s, 'P2', 'ygra-eater-of-all');
    const frog = put(s, 'P1', 'test-frog');
    const meal = food(s);
    const land = put(s, 'P1', 'island');
    s = goTo(s, 'main1');
    // Sacrificing the Food: Savor resolves, and the Food going to the graveyard grows Ygra.
    let u = savor(s, ygra);
    if (u.pending.kind === 'priority') throw new Error('ward asked nothing');
    expect(choosing(u)).toMatchObject({ player: 'P1', purpose: 'wardSacrifice', max: 1 });
    expect([...choosing(u)!.cards].sort()).toEqual([frog, meal].sort());
    expect(choosing(u)!.cards).not.toContain(land);
    u = settle(act(u, { type: 'ChooseCards', player: 'P1', cards: [meal] })).state;
    expect([onField(u, meal), plusOnes(u, ygra), powerOf(u, u.cards[ygra]!)]).toEqual([false, 2, 6]);
    // Sacrificing nothing: Savor is countered.
    u = savor(s, ygra);
    u = settle(act(u, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([onField(u, meal), plusOnes(u, ygra), powerOf(u, u.cards[ygra]!)]).toEqual([true, 0, 6]);
    expect(tokensOf(u, 'P1', 'food-token-blb')).toHaveLength(1);
  });

  it("the computer doesn't sacrifice a creature for 3 life just because Ygra gives it a Food's ability", () => {
    let s = game();
    put(s, 'P1', 'ygra-eater-of-all');
    const sentries = put(s, 'P1', 'treetop-sentries');
    s = goTo(s, 'main1');
    s.players.P1!.life = 10;
    mana(s, 'P1', { C: 2 });
    expect(abilitiesOf(s, sentries)).toHaveLength(1);
    const pick = basicAi(1)(s, getLegalActions(s));
    expect(pick.type === 'ActivateAbility' && pick.card === sentries).toBe(false);
  });

  it('Sugar-Coat (flash): the enchanted creature or Food is a colorless Food artifact with only "{2}, {T}, Sacrifice this artifact: You gain 3 life"', () => {
    let s = game();
    const sentries = put(s, 'P2', 'treetop-sentries');
    const meal = food(s, 'P2');
    const land = put(s, 'P2', 'island');
    const coat = put(s, 'P1', 'sugar-coat', 'hand');
    s = goTo(s, 'beginCombat');
    mana(s, 'P1', { U: 1, C: 2 });
    const targets = castWays(s, coat).flatMap((a) => a.targets ?? []).map((t) => ('card' in t ? t.card : t));
    expect(targets).toContain(sentries);
    expect(targets).toContain(meal);
    expect(targets).not.toContain(land);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: coat, targets: [card(sentries)] }).state;
    expect(s.cards[coat]!.attachedTo).toBe(sentries);
    const d = currentDefinition(s, s.cards[sentries]!);
    expect([d.types, d.subtypes, colorsOf(d)]).toEqual([['artifact'], ['Food'], []]);
    expect(hasKeyword(s, s.cards[sentries]!, 'Reach')).toBe(false);
    expect(d.activated).toEqual([{ cost: { mana: '{2}', tap: true, sacrificeThis: true }, effects: [{ effect: 'GainLife', amount: 3, target: 'You' }] }]);
    // It's no longer a creature, but still a Food: the Aura stays.
    expect([zone(s, sentries), zone(s, coat)]).toEqual(['battlefield', 'battlefield']);
    expect(rulesSummary(s.cardDefs['sugar-coat']!)).toBe('Flash. Enchanted permanent is a colorless Food artifact with "{2}, {T}, sacrifice this: you gain 3 life" and loses all other card types and abilities.');
  });
});

// ---------------------------------------------------------------------------
// Group BLB6: Expend
// ---------------------------------------------------------------------------

/** Colorless artifacts that cost exactly {N}: spending a known amount of mana on a spell. */
const SPENDS: CardDefinition[] = [0, 1, 2, 3, 4, 6, 8].map((n) => ({ id: `test-spend-${n}`, name: `Test Spend ${n}`, types: ['artifact'], manaCost: `{${n}}`, colorIdentity: [] }));
function expendGame(players = 2): GameState {
  const s = game(players);
  s.cardDefs = { ...s.cardDefs, ...Object.fromEntries([...SPENDS, WAND].map((d) => [d.id, d])) };
  return s;
}
/** `pid` casts a spell that costs {N}, and it resolves. */
function spend(s: GameState, n: number, pid = 'P1', opts: Parameters<typeof settle>[1] = {}): GameState {
  const id = put(s, pid, `test-spend-${n}`, 'hand');
  mana(s, pid, { C: n });
  return settle(act(s, { type: 'CastSpell', player: pid, card: id }), opts).state;
}
/** Passes priority until something other than priority is asked (or the stack is empty). */
function untilAsked(s: GameState): GameState {
  for (let guard = 0; guard < 20 && s.pending.kind === 'priority' && s.stack.length > 0; guard++) s = act(s, { type: 'PassPriority', player: s.pending.player });
  return s;
}
/** The card ids among a target choice's options. */
const offeredIds = (options: Target[][]) => options.flatMap((o) => o.flatMap((t) => (t.kind === 'card' ? [t.card] : [])));
const toCard = (id: string) => (options: Target[][]) => options.find((o) => o[0]?.kind === 'card' && o[0].card === id) as never;

describe('BLB6: Expend', () => {
  it('expend 4 triggers once a turn, on the spell that brings the mana you spent on your spells this turn to four', () => {
    let s = expendGame();
    const mentor = put(s, 'P1', 'wandertale-mentor');
    const wand = put(s, 'P1', 'test-wand');
    s = spend(s, 1);
    // Mana spent on abilities doesn't count, and a {0} spell spends none.
    for (let i = 0; i < 3; i++) {
      mana(s, 'P1', { C: 1 });
      s = cast(s, { type: 'ActivateAbility', player: 'P1', card: wand, ability: 0, targets: [card(mentor)] }).state;
    }
    s = spend(s, 0);
    s = spend(s, 2);
    expect([plusOnes(s, mentor), s.players.P1!.manaSpentOnSpellsThisTurn]).toEqual([0, 3]);
    s = spend(s, 1);
    expect(plusOnes(s, mentor)).toBe(1);
    // Past four, it doesn't trigger again this turn.
    s = spend(s, 4);
    expect([plusOnes(s, mentor), s.players.P1!.manaSpentOnSpellsThisTurn]).toEqual([1, 8]);
    // An opponent's spells count for them, not for you.
    s = upkeepOf(s, 'P2');
    s = goTo(s, 'main1');
    expect(s.players.P1!.manaSpentOnSpellsThisTurn).toBeUndefined();
    s = spend(s, 4, 'P2');
    expect([plusOnes(s, mentor), s.players.P2!.manaSpentOnSpellsThisTurn]).toEqual([1, 4]);
    // A new turn starts the count again.
    s = upkeepOf(s, 'P1');
    s = goTo(s, 'main1');
    s = spend(s, 4);
    expect(plusOnes(s, mentor)).toBe(2);
    expect(rulesSummary(s.cardDefs['wandertale-mentor']!)).toBe('2/2 Whenever you expend 4, put a +1/+1 counter on this card.');
  });

  it('one spell can pass several thresholds: each of them triggers (Muerra: gain 3 life, then exile the top two cards to play)', () => {
    let s = expendGame();
    put(s, 'P1', 'muerra-trash-tactician');
    const top = [put(s, 'P1', 'test-bear', 'library'), put(s, 'P1', 'mountain', 'library')];
    s = spend(s, 8);
    expect(s.players.P1!.life).toBe(23);
    expect(top.map((id) => zone(s, id))).toEqual(['exile', 'exile']);
    // Until the end of your next turn, you may play them.
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === top[1])).toBe(true);
    mana(s, 'P1', { U: 1 });
    expect(castWays(s, top[0]!).length).toBeGreaterThan(0);
  });

  it("Muerra: at the beginning of your first main phase, add {R} or {G} for each Raccoon you control (Muerra's one of them)", () => {
    let s = expendGame();
    put(s, 'P1', 'muerra-trash-tactician');
    put(s, 'P1', 'test-raccoon');
    put(s, 'P1', 'test-raccoon');
    put(s, 'P1', 'test-frog');
    s = upkeepOf(s, 'P1');
    s = untilAsked(goTo(s, 'main1'));
    expect(s.pending).toMatchObject({ kind: 'chooseMana', player: 'P1', amount: 3, options: ['R', 'G'], each: true });
    expect(rejected(s, { type: 'ChooseMana', player: 'P1', mana: 'U' })).toBeTruthy();
    for (const m of ['R', 'G', 'R'] as const) s = act(s, { type: 'ChooseMana', player: 'P1', mana: m });
    expect([s.players.P1!.manaPool.R, s.players.P1!.manaPool.G]).toEqual([2, 1]);
    expect(rulesSummary(s.cardDefs['muerra-trash-tactician']!)).toBe('2/4 At the beginning of your first main phase, add {R} or {G} for each Raccoon you control. Whenever you expend 4, you gain 3 life. Whenever you expend 8, exile the top two cards of your library; until the end of your next turn, you may play them.');
  });

  it("the expend 4 creatures: Roughshod Duo, Bakersbane Duo, Bark-Knuckle Boxer, Brambleguard Veteran, Junkblade Bruiser, Teapot Slinger", () => {
    let s = expendGame(3);
    const roughshod = put(s, 'P1', 'roughshod-duo');
    const bakersbane = put(s, 'P1', 'bakersbane-duo');
    const boxer = put(s, 'P1', 'bark-knuckle-boxer');
    const veteran = put(s, 'P1', 'brambleguard-veteran');
    const bruiser = put(s, 'P1', 'junkblade-bruiser');
    const slinger = put(s, 'P1', 'teapot-slinger');
    const frog = put(s, 'P1', 'test-frog');
    const theirs = put(s, 'P2', 'test-raccoon');
    // Roughshod Duo's target: a creature you control (the Frog), not P2's Raccoon.
    const spell = put(s, 'P1', 'test-spend-4', 'hand');
    mana(s, 'P1', { C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell });
    let offered: string[] = [];
    s = settle(s, { targets: (options) => { offered = offeredIds(options); return toCard(frog)(options); } }).state;
    expect(offered).toContain(frog);
    expect(offered).not.toContain(theirs);
    const pt = (id: string) => [powerOf(s, s.cards[id]!), toughnessOf(s, s.cards[id]!)];
    // Brambleguard Veteran: Raccoons you control get +1/+1 and vigilance.
    expect([pt(roughshod), pt(bakersbane), pt(boxer), pt(veteran), pt(bruiser), pt(slinger)]).toEqual([[4, 3], [4, 4], [4, 3], [4, 5], [7, 7], [4, 5]]);
    expect([roughshod, veteran, slinger].map((id) => hasKeyword(s, s.cards[id]!, 'Vigilance'))).toEqual([true, true, true]);
    expect([pt(frog), hasKeyword(s, s.cards[frog]!, 'Trample'), hasKeyword(s, s.cards[frog]!, 'Vigilance')]).toEqual([[2, 2], true, false]);
    expect([pt(theirs), hasKeyword(s, s.cards[theirs]!, 'Vigilance')]).toEqual([[1, 1], false]);
    expect(hasKeyword(s, s.cards[boxer]!, 'Indestructible')).toBe(true);
    // Teapot Slinger: 2 damage to each opponent.
    expect([s.players.P1!.life, s.players.P2!.life, s.players.P3!.life]).toEqual([20, 18, 18]);
    // It all ends with the turn.
    s = upkeepOf(s, 'P2');
    expect([pt(bruiser), hasKeyword(s, s.cards[boxer]!, 'Indestructible'), hasKeyword(s, s.cards[frog]!, 'Trample')]).toEqual([[4, 5], false, false]);
    expect(rulesSummary(s.cardDefs['brambleguard-veteran']!)).toBe('3/4 Whenever you expend 4, all Raccoons you control get +1/+1 until end of turn and all Raccoons you control gain vigilance until end of turn.');
  });

  it('Bakersbane Duo makes a Food as it enters; Junkblade Bruiser costs {3}{R/G}{R/G}', () => {
    let s = expendGame();
    const duo = put(s, 'P1', 'bakersbane-duo', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duo }).state;
    expect([zone(s, duo), tokensOf(s, 'P1', 'food-token-blb').length]).toEqual(['battlefield', 1]);
    const bruiser = put(s, 'P1', 'junkblade-bruiser', 'hand');
    mana(s, 'P1', { G: 1, C: 4 });
    expect(castWays(s, bruiser)).toHaveLength(0);
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bruiser }).state;
    expect(zone(s, bruiser)).toBe('battlefield');
    // Five mana on spells after two: the Duo's expend 4 triggered as the Bruiser was cast.
    expect([powerOf(s, s.cards[duo]!), toughnessOf(s, s.cards[duo]!)]).toEqual([3, 3]);
  });

  it('Byway Barterer: you may discard your hand (even an empty one) and draw two; the computer only does it with two cards or fewer', () => {
    let s = expendGame();
    put(s, 'P1', 'byway-barterer');
    const hand = [put(s, 'P1', 'island', 'hand'), put(s, 'P1', 'island', 'hand'), put(s, 'P1', 'island', 'hand')];
    const library = s.players.P1!.library.length;
    s = spend(s, 4);
    expect(hand.map((id) => zone(s, id))).toEqual(['graveyard', 'graveyard', 'graveyard']);
    expect([s.players.P1!.hand.length, s.players.P1!.library.length]).toEqual([2, library - 2]);
    // Declined: nothing happens.
    let t = expendGame();
    put(t, 'P1', 'byway-barterer');
    put(t, 'P1', 'island', 'hand');
    t = spend(t, 4, 'P1', { accept: false });
    expect(t.players.P1!.hand.length).toBe(1);
    // An empty hand can still be discarded: you draw two.
    let u = expendGame();
    put(u, 'P1', 'byway-barterer');
    u = spend(u, 4);
    expect(u.players.P1!.hand.length).toBe(2);
    // The computer: no with four cards, yes with one.
    for (const [cards, yes] of [[4, false], [1, true]] as const) {
      let v = expendGame();
      put(v, 'P1', 'byway-barterer');
      for (let i = 0; i < cards; i++) put(v, 'P1', 'island', 'hand');
      const id = put(v, 'P1', 'test-spend-4', 'hand');
      mana(v, 'P1', { C: 4 });
      v = untilAsked(act(v, { type: 'CastSpell', player: 'P1', card: id }));
      expect(v.pending.kind).toBe('decide');
      expect(basicAi(1)(v, getLegalActions(v))).toEqual({ type: 'Decide', player: 'P1', accept: yes });
    }
    expect(rulesSummary(s.cardDefs['byway-barterer']!)).toBe('3/3 Menace. Whenever you expend 4, you may discard your hand and draw 2 cards.');
  });

  it("Hoarder's Overflow: a stash counter as it enters and on expend 4; {1}{R}, sacrifice it: discard your hand, then draw one per stash counter", () => {
    let s = expendGame();
    const overflow = put(s, 'P1', 'hoarders-overflow', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: overflow }).state;
    expect(countersOf(s.cards[overflow]!, 'stash')).toBe(1);
    s = spend(s, 2);
    expect(countersOf(s.cards[overflow]!, 'stash')).toBe(2);
    const hand = [put(s, 'P1', 'island', 'hand'), put(s, 'P1', 'island', 'hand'), put(s, 'P1', 'island', 'hand')];
    mana(s, 'P1', { R: 1, C: 1 });
    // Its counters are counted as it was sacrificed.
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: overflow, ability: 0 }).state;
    expect([zone(s, overflow), ...hand.map((id) => zone(s, id))]).toEqual(['graveyard', 'graveyard', 'graveyard', 'graveyard']);
    expect(s.players.P1!.hand.length).toBe(2);
    // The {1}{R} for the ability isn't mana spent on a spell.
    expect(s.players.P1!.manaSpentOnSpellsThisTurn).toBe(4);
    expect(rulesSummary(s.cardDefs['hoarders-overflow']!)).toBe('When this enters, put a stash counter on this card. Whenever you expend 4, put a stash counter on this card.');
  });

  it('Pyreswipe Hawk: expend 6 takes up to one target artifact for as long as you control the Hawk; attacking, +X/+0 for your best artifact', () => {
    let s = expendGame();
    const hawk = put(s, 'P1', 'pyreswipe-hawk');
    const theirs = put(s, 'P2', 'test-spend-3');
    s = spend(s, 4);
    expect(s.cards[theirs]!.controller).toBe('P2');
    // Six: any artifact can be chosen, your own {4} one too.
    const mine = s.players.P1!.battlefield.find((id) => s.cards[id]!.defId === 'test-spend-4')!;
    let offered: string[] = [];
    s = spend(s, 2, 'P1', { targets: (options) => { offered = offeredIds(options); return toCard(theirs)(options); } });
    expect(offered).toEqual(expect.arrayContaining([theirs, mine]));
    expect(s.cards[theirs]!.controller).toBe('P1');
    // Attacking: X is the greatest mana value among artifacts you control (the {4} one).
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: hawk, defender: 'P2' }] })).state;
    expect(powerOf(s, s.cards[hawk]!)).toBe(8);
    // The Hawk leaves: P2 gets the artifact back.
    moveCard({ s, ev: [] }, hawk, 'graveyard');
    s = goTo(s, 'main2');
    expect(s.cards[theirs]!.controller).toBe('P2');
    expect(rulesSummary(s.cardDefs['pyreswipe-hawk']!)).toBe('4/4 Flying, haste. When this attacks, this card gets +X/+0 until end of turn, where X is the greatest mana value among artifacts you control. Whenever you expend 6, gain control of up to one target artifact for as long as you control this creature.');
  });

  it('Trailtracker Scout: expend 8 returns up to one target permanent card from your graveyard to your hand', () => {
    let s = expendGame();
    put(s, 'P1', 'trailtracker-scout');
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const instant = put(s, 'P1', 'savor', 'graveyard');
    const theirs = put(s, 'P2', 'test-frog', 'graveyard');
    let offered: string[] = [];
    s = spend(s, 8, 'P1', { targets: (options) => { offered = offeredIds(options); return toCard(bear)(options); } });
    expect(offered).toContain(bear);
    expect(offered).not.toContain(instant);
    expect(offered).not.toContain(theirs);
    expect(zone(s, bear)).toBe('hand');
    expect(rulesSummary(s.cardDefs['trailtracker-scout']!)).toBe('1/3 Whenever you expend 8, return up to one target permanent card from your graveyard to your hand.');
  });
});

// ---------------------------------------------------------------------------
// Group BLB7: Threshold and the Season pawprint spells
// ---------------------------------------------------------------------------

const modesOf = (s: GameState, id: string) => [...new Set(castWays(s, id).map((a) => JSON.stringify(a.modes ?? [])))];
/** Answers the choice in front of `pid` with these cards. */
const pick = (s: GameState, cards: string[], pid = 'P1') => settle(act(s, { type: 'ChooseCards', player: pid, cards })).state;

describe('BLB7: the Seasons ({P} modes)', () => {
  it('up to five {P} worth of modes, the same mode more than once (Season of the Burrow)', () => {
    let s = game();
    const theirs = put(s, 'P2', 'test-bear');
    const relic = put(s, 'P2', 'sol-ring');
    const back = put(s, 'P1', 'test-frog', 'graveyard');
    put(s, 'P1', 'island', 'library');
    put(s, 'P2', 'island', 'library');
    put(s, 'P2', 'island', 'library');
    const season = put(s, 'P1', 'season-of-the-burrow', 'hand');
    mana(s, 'P1', { W: 2, C: 3 });
    const modes = modesOf(s, season);
    // {P} costs 1, {P}{P} 2, {P}{P}{P} 3: 15 ways, none over five.
    expect(modes).toHaveLength(15);
    expect(modes).toEqual(expect.arrayContaining(['[0,0,0,0,0]', '[0,1,1]', '[1,2]', '[0,0,2]']));
    expect(modes).not.toContain('[2,2]');
    expect(modes).not.toContain('[1,1,1]');
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: season, modes: [2, 2], targets: [card(back), card(back)] } as never)).toMatch(/up to 5 \{P\} worth of modes/);
    // {P}{P} twice and {P}: exile two nonland permanents (their controller draws for each), and a Rabbit.
    s = cast(s, { type: 'CastSpell', player: 'P1', card: season, modes: [0, 1, 1], targets: [card(theirs), card(relic)] } as never).state;
    expect([zone(s, theirs), zone(s, relic), s.players.P2!.hand.length]).toEqual(['exile', 'exile', 2]);
    expect(tokensOf(s, 'P1', 'rabbit-token-blb')).toHaveLength(1);
    // {P}{P}{P}: a permanent card with mana value 3 or less returns with an indestructible counter.
    const again = put(s, 'P1', 'season-of-the-burrow', 'hand');
    mana(s, 'P1', { W: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: again, modes: [0, 0, 2], targets: [card(back)] } as never).state;
    expect([zone(s, back), countersOf(s.cards[back]!, 'indestructible'), tokensOf(s, 'P1', 'rabbit-token-blb').length]).toEqual(['battlefield', 1, 3]);
    expect(rulesSummary(s.cardDefs['season-of-the-burrow']!)).toBe("Choose up to five {P} worth of modes. You may choose the same mode more than once. {P}: create a rabbit token. {P}{P}: exile target nonland permanent and that permanent's controller draws a card. {P}{P}{P}: return target permanent card with mana value 3 or less from your graveyard to the battlefield with an indestructible counter on it.");
  });

  it('Season of Weaving: draw, copy an artifact or creature you control (chosen as it resolves), return each nonland nontoken permanent', () => {
    let s = game();
    const frog = put(s, 'P1', 'test-frog');
    const theirs = put(s, 'P2', 'test-bear');
    const land = put(s, 'P2', 'island');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    const season = put(s, 'P1', 'season-of-weaving', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    // Modes happen in printed order: draw, copy the Frog, then everything nonland and nontoken goes back.
    s = cast(s, { type: 'CastSpell', player: 'P1', card: season, modes: [1, 2] } as never).state;
    const copies = s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken && s.cards[id]!.defId === 'test-frog');
    expect(copies).toHaveLength(1);
    expect([zone(s, frog), zone(s, theirs), zone(s, land)]).toEqual(['hand', 'hand', 'battlefield']);
    const more = put(s, 'P1', 'season-of-weaving', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: more, modes: [0, 0, 0] } as never).state;
    expect(s.players.P1!.hand.length).toBe(hand - 1 + 3);
  });

  it('Season of Loss: each player sacrifices a creature; draw for each of your creatures that died this turn; opponents lose life', () => {
    let s = game(3);
    const mine = put(s, 'P1', 'test-frog');
    const p2 = put(s, 'P2', 'test-bear');
    const p3 = put(s, 'P3', 'test-rat');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    const season = put(s, 'P1', 'season-of-loss', 'hand');
    mana(s, 'P1', { B: 2, C: 3 });
    // {P} first: every player sacrifices; then {P}{P} twice: one creature of yours died, so two cards.
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: season, modes: [0, 1, 1] } as never));
    // Each player chooses their own creature, in turn order.
    for (const [pid, id] of [['P1', mine], ['P2', p2], ['P3', p3]] as const) {
      expect([choosing(s)?.player, choosing(s)?.purpose, choosing(s)?.cards]).toEqual([pid, 'sacrifice', [id]]);
      s = act(s, { type: 'ChooseCards', player: pid, cards: [id] });
    }
    s = settle(s).state;
    expect([zone(s, mine), zone(s, p2), zone(s, p3), s.players.P1!.hand.length]).toEqual(['graveyard', 'graveyard', 'graveyard', 2]);
    // {P}{P}{P}: each opponent loses life equal to the creature cards in your graveyard (the Frog and another).
    put(s, 'P1', 'test-bear', 'graveyard');
    const more = put(s, 'P1', 'season-of-loss', 'hand');
    mana(s, 'P1', { B: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: more, modes: [2] } as never).state;
    expect([s.players.P1!.life, s.players.P2!.life, s.players.P3!.life]).toEqual([20, 18, 18]);
  });

  it('Season of the Bold: tapped Treasures, exile two to play, and 2 damage whenever you cast a spell until the end of your next turn', () => {
    let s = game();
    const target = put(s, 'P2', 'test-bear');
    const second = put(s, 'P2', 'treetop-sentries');
    const season = put(s, 'P1', 'season-of-the-bold', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: season, modes: [0, 0, 2] } as never).state;
    const treasures = tokensOf(s, 'P1', 'treasure-token-blb');
    expect(treasures.map((id) => s.cards[id]!.tapped)).toEqual([true, true]);
    // Casting a spell this turn: 2 damage to up to one target creature.
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog }, { targets: toCard(target) }).state;
    expect(zone(s, target)).toBe('graveyard');
    // Through your next turn, then it ends.
    s = upkeepOf(s, 'P1');
    s = goTo(s, 'main1');
    const rat = put(s, 'P1', 'test-rat', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rat }, { targets: toCard(second) }).state;
    expect(s.cards[second]!.damage).toBe(2);
    s = upkeepOf(s, 'P1');
    s = goTo(s, 'main1');
    expect(s.delayedTriggers ?? []).toHaveLength(0);
    // {P}{P}: the top two cards, playable until the end of your next turn.
    const top = [put(s, 'P1', 'test-frog', 'library'), put(s, 'P1', 'island', 'library')];
    const more = put(s, 'P1', 'season-of-the-bold', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: more, modes: [1] } as never).state;
    expect(top.map((id) => zone(s, id))).toEqual(['exile', 'exile']);
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === top[1])).toBe(true);
    expect(rulesSummary(s.cardDefs['season-of-the-bold']!)).toBe('Choose up to five {P} worth of modes. You may choose the same mode more than once. {P}: create a tapped treasure token. {P}{P}: exile the top two cards of your library; until the end of your next turn, you may play them. {P}{P}{P}: until the end of your next turn, whenever you cast a spell, deal 2 damage to up to one target creature.');
  });

  it('Season of Gathering: a +1/+1 counter, vigilance and trample on a creature you choose; destroy all artifacts or all enchantments; draw for your greatest power', () => {
    let s = game();
    const frog = put(s, 'P1', 'test-frog');
    const bear = put(s, 'P1', 'test-bear');
    const ring = put(s, 'P2', 'sol-ring');
    const aura = put(s, 'P2', 'scavengers-talent');
    const mine = put(s, 'P1', 'hoarders-overflow');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    const season = put(s, 'P1', 'season-of-gathering', 'hand');
    mana(s, 'P1', { G: 2, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: season, modes: [0, 1] } as never);
    s = untilAsked(s);
    // Not targeted: chosen as it resolves.
    expect(choosing(s)?.cards).toEqual([frog, bear]);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [bear] });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', options: ['Artifact', 'Enchantment'], forResolution: 'cardType' });
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'Enchantment' } as never)).state;
    expect([plusOnes(s, bear), hasKeyword(s, s.cards[bear]!, 'Vigilance'), hasKeyword(s, s.cards[bear]!, 'Trample'), plusOnes(s, frog)]).toEqual([1, true, true, 0]);
    expect([zone(s, ring), zone(s, aura), zone(s, mine)]).toEqual(['battlefield', 'graveyard', 'graveyard']);
    // {P}{P}{P}: draw cards equal to the greatest power among your creatures (the Bear is 2/2 now).
    const more = put(s, 'P1', 'season-of-gathering', 'hand');
    mana(s, 'P1', { G: 2, C: 4 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: more, modes: [2] } as never).state;
    expect(s.players.P1!.hand.length).toBe(hand - 1 + 2);
  });

  it("the computer picks Season of Gathering's card type by what it costs the opponents", () => {
    let s = game();
    put(s, 'P1', 'sol-ring');
    put(s, 'P2', 'scavengers-talent');
    put(s, 'P2', 'hoarders-overflow');
    const season = put(s, 'P1', 'season-of-gathering', 'hand');
    mana(s, 'P1', { G: 2, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: season, modes: [1] } as never));
    expect(s.pending.kind).toBe('chooseOption');
    expect(basicAi(1)(s, getLegalActions(s))).toMatchObject({ type: 'ChooseOption', option: 'Enchantment' });
  });
});

describe('BLB7: threshold', () => {
  it('Mindwhisker, Nightwhorl Hermit and Mind Drill Assailant: their threshold statics need seven cards in your graveyard', () => {
    let s = game();
    const whisker = put(s, 'P1', 'mindwhisker');
    const hermit = put(s, 'P1', 'nightwhorl-hermit');
    const assailant = put(s, 'P1', 'mind-drill-assailant');
    const theirs = put(s, 'P2', 'test-bear');
    const pt = (id: string) => [powerOf(s, s.cards[id]!), toughnessOf(s, s.cards[id]!)];
    yardOf(s, 6);
    expect([pt(theirs), pt(hermit), pt(assailant)]).toEqual([[1, 1], [1, 4], [2, 5]]);
    yardOf(s, 1);
    expect([pt(theirs), pt(hermit), pt(assailant), pt(whisker)]).toEqual([[0, 1], [2, 4], [5, 5], [3, 2]]);
    // The Hermit can't be blocked now.
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: hermit, defender: 'P2' }] })).state;
    s = nextStep(s);
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: theirs, attacker: hermit }] })).toBeTruthy();
    expect(rulesSummary(s.cardDefs['mindwhisker']!)).toBe('3/2 Threshold — as long as there are seven or more cards in your graveyard, creatures your opponents control get -1/-0. At the beginning of your upkeep, surveil 1.');
  });

  it('Mind Drill Assailant costs {2}{U/B}{U/B}; {2}{U/B}: surveil 1', () => {
    let s = game();
    const assailant = put(s, 'P1', 'mind-drill-assailant', 'hand');
    mana(s, 'P1', { U: 1, B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: assailant }).state;
    expect(zone(s, assailant)).toBe('battlefield');
    put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { B: 1, C: 2 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: assailant, ability: 0 });
    s = untilAsked(s);
    expect(s.pending.kind).toBe('surveil');
  });

  it('Shoreline Looter: unblockable; combat damage to a player draws, then discards unless you have threshold', () => {
    let s = game();
    const looter = put(s, 'P1', 'shoreline-looter');
    const blocker = put(s, 'P2', 'test-bear');
    const hand = put(s, 'P1', 'island', 'hand');
    put(s, 'P1', 'mountain', 'library');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: looter, defender: 'P2' }] })).state;
    s = nextStep(s);
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker, attacker: looter }] })).toBeTruthy();
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [] });
    s = untilAsked(settle(nextStep(settle(s).state)).state);
    // Six cards in the graveyard: draw, then discard one.
    expect(choosing(s)?.purpose).toBe('discard');
    s = pick(s, [hand]);
    expect([s.players.P2!.life, s.players.P1!.hand.length, zone(s, hand)]).toEqual([19, 1, 'graveyard']);
    // With threshold, no discard.
    let t = game();
    const other = put(t, 'P1', 'shoreline-looter');
    yardOf(t, 7);
    put(t, 'P1', 'mountain', 'library');
    t = fight(t, [{ attacker: other, defender: 'P2' }]).state;
    expect([t.players.P2!.life, t.players.P1!.hand.length, t.pending.kind]).toEqual([19, 1, 'priority']);
  });

  it('Thought-Shucker: {1}{U}: a +1/+1 counter and a card, only with threshold and only once', () => {
    let s = game();
    const shucker = put(s, 'P1', 'thought-shucker');
    put(s, 'P1', 'island', 'library');
    put(s, 'P1', 'island', 'library');
    const use: Action = { type: 'ActivateAbility', player: 'P1', card: shucker, ability: 0 };
    mana(s, 'P1', { U: 1, C: 1 });
    expect(rejected(s, use)).toMatch(/seven or more cards in your graveyard/);
    yardOf(s, 7);
    s = cast(s, use).state;
    expect([plusOnes(s, shucker), s.players.P1!.hand.length]).toEqual([1, 1]);
    mana(s, 'P1', { U: 1, C: 1 });
    expect(rejected(s, use)).toMatch(/only once/);
    expect(activatedText(s.cardDefs['thought-shucker']!.activated![0]!)).toBe('{1}{U}: put a +1/+1 counter on this card and draw a card. Activate only if there are seven or more cards in your graveyard and only once');
  });

  it('Persistent Marshstalker: +1/+0 for each other Rat; with threshold, it can return tapped and attacking when you attack with Rats', () => {
    let s = game();
    const stalker = put(s, 'P1', 'persistent-marshstalker');
    const rat = put(s, 'P1', 'test-rat');
    put(s, 'P1', 'test-frog');
    expect(powerOf(s, s.cards[stalker]!)).toBe(4);
    moveCard({ s, ev: [] }, stalker, 'graveyard');
    // Six other cards: seven with it. Attack with the Rat and pay {2}{B}.
    yardOf(s, 6);
    s = goTo(s, 'declareAttackers');
    mana(s, 'P1', { B: 1, C: 2 });
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] })).state;
    expect([zone(s, stalker), s.cards[stalker]!.tapped, s.combat?.attacks.some((a) => a.attacker === stalker)]).toEqual(['battlefield', true, true]);
    // Without threshold, nothing is asked.
    let t = game();
    const other = put(t, 'P1', 'persistent-marshstalker', 'graveyard');
    const rat2 = put(t, 'P1', 'test-rat');
    yardOf(t, 5);
    t = goTo(t, 'declareAttackers');
    mana(t, 'P1', { B: 1, C: 2 });
    t = settle(act(t, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat2, defender: 'P2' }] })).state;
    expect(zone(t, other)).toBe('graveyard');
  });

  it('Tidecaller Mentor: as it enters with threshold, up to one target nonland permanent returns to its hand', () => {
    let s = game();
    const theirs = put(s, 'P2', 'test-bear');
    yardOf(s, 7);
    const mentor = put(s, 'P1', 'tidecaller-mentor', 'hand');
    mana(s, 'P1', { U: 1, B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mentor }, { targets: toCard(theirs) }).state;
    expect(zone(s, theirs)).toBe('hand');
    let t = game();
    const bear = put(t, 'P2', 'test-bear');
    yardOf(t, 6);
    const second = put(t, 'P1', 'tidecaller-mentor', 'hand');
    mana(t, 'P1', { U: 1, B: 1, C: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: second }).state;
    expect([zone(t, second), zone(t, bear)]).toEqual(['battlefield', 'battlefield']);
  });
});

// ---------------------------------------------------------------------------
// Group BLB8a: the white cards
// ---------------------------------------------------------------------------

/** Sacrifices a Food for 3 life (a real life-gain event). */
function eatFood(s: GameState, pid = 'P1'): GameState {
  const f = food(s, pid);
  mana(s, pid, { C: 2 });
  return cast(s, { type: 'ActivateAbility', player: pid, card: f, ability: 0 }).state;
}
const level = (s: GameState, id: string, ability: number) => cast(s, { type: 'ActivateAbility', player: 'P1', card: id, ability }).state;

describe('BLB8a: white', () => {
  it('Beza: a Treasure, 4 life, two Fish and a card, each only if an opponent is ahead in that', () => {
    let s = game();
    for (let i = 0; i < 2; i++) put(s, 'P2', 'plains');
    // Beza counts itself: two creatures are more than its one.
    put(s, 'P2', 'test-bear');
    put(s, 'P2', 'test-frog');
    put(s, 'P2', 'island', 'hand');
    s.players.P2!.life = 21;
    put(s, 'P1', 'island', 'library');
    const beza = put(s, 'P1', 'beza-the-bounding-spring', 'hand');
    mana(s, 'P1', { W: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: beza }).state;
    expect([tokensOf(s, 'P1', 'treasure-token-blb').length, s.players.P1!.life, tokensOf(s, 'P1', 'fish-token-blb').length, s.players.P1!.hand.length]).toEqual([1, 24, 2, 1]);
    // Even or ahead in everything: nothing.
    let t = game();
    put(t, 'P1', 'plains');
    put(t, 'P2', 'test-bear');
    const again = put(t, 'P1', 'beza-the-bounding-spring', 'hand');
    put(t, 'P1', 'island', 'hand');
    mana(t, 'P1', { W: 2, C: 2 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: again }).state;
    expect([tokensOf(t, 'P1', 'treasure-token-blb').length, t.players.P1!.life, tokensOf(t, 'P1', 'fish-token-blb').length, t.players.P1!.hand.length]).toEqual([0, 20, 0, 1]);
  });

  it("Brave-Kin Duo and Warren Elder: +1/+1 to one creature (as a sorcery), or to all of yours", () => {
    let s = game();
    const duo = put(s, 'P1', 'brave-kin-duo');
    const elder = put(s, 'P1', 'warren-elder');
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: duo, ability: 0, targets: [card(bear)] }).state;
    expect(powerOf(s, s.cards[bear]!)).toBe(2);
    mana(s, 'P1', { W: 1, C: 3 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: elder, ability: 0 }).state;
    expect([bear, duo, elder].map((id) => powerOf(s, s.cards[id]!))).toEqual([3, 2, 3]);
    s = goTo(s, 'beginCombat');
    mana(s, 'P1', { C: 1 });
    expect(abilitiesOf(s, duo)).toHaveLength(0);
  });

  it("Builder's Talent: a 0/4 Wall; level 2 counters as noncreature, nonland permanents enter; level 3 returns one from your graveyard", () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const talent = put(s, 'P1', 'builders-talent', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: talent }).state;
    const [wall] = tokensOf(s, 'P1', 'wall-token-blb');
    expect([powerOf(s, s.cards[wall!]!), toughnessOf(s, s.cards[wall!]!), hasKeyword(s, s.cards[wall!]!, 'Defender')]).toEqual([0, 4, true]);
    // Level 1 doesn't have the counter ability yet.
    const ring = put(s, 'P1', 'sol-ring', 'hand');
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ring }).state;
    expect(plusOnes(s, bear)).toBe(0);
    mana(s, 'P1', { W: 1 });
    s = level(s, talent, 0);
    expect(s.cards[talent]!.classLevel).toBe(2);
    const second = put(s, 'P1', 'sol-ring', 'hand');
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }, { targets: toCard(bear) }).state;
    expect(plusOnes(s, bear)).toBe(1);
    // Level 3: "return target noncreature, nonland permanent card from your graveyard to the battlefield" (and it enters, so level 2 counts it).
    const gone = put(s, 'P1', 'hoarders-overflow', 'graveyard');
    put(s, 'P1', 'test-frog', 'graveyard');
    mana(s, 'P1', { W: 1, C: 4 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 1 }, { targets: (options) => toCard(options.some((o) => o[0]?.kind === 'card' && o[0].card === gone) ? gone : bear)(options) }).state;
    expect([s.cards[talent]!.classLevel, zone(s, gone), plusOnes(s, bear)]).toEqual([3, 'battlefield', 2]);
    expect(rulesSummary(s.cardDefs['builders-talent']!)).toBe('When this enters, create a wall token. Level 2 — Whenever one or more noncreature nonland permanents you control enter, put a +1/+1 counter on target creature you control. When this Class becomes level 3, return target noncreature nonland permanent card from your graveyard to the battlefield.');
  });

  it("Caretaker's Talent: a card when tokens enter (once each turn); level 2 copies a token; level 3 gives creature tokens +2/+2", () => {
    let s = game();
    const talent = put(s, 'P1', 'caretakers-talent');
    const rabbit = put(s, 'P1', 'rabbit-token-blb', 'battlefield', { isToken: true });
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { W: 1 });
    s = level(s, talent, 0);
    // The copy enters: one card.
    expect([tokensOf(s, 'P1', 'rabbit-token-blb').length, s.players.P1!.hand.length]).toEqual([2, 1]);
    const cake = put(s, 'P1', 'carrot-cake', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cake }).state;
    expect([tokensOf(s, 'P1', 'rabbit-token-blb').length, s.players.P1!.hand.length]).toEqual([3, 1]);
    mana(s, 'P1', { W: 1, C: 3 });
    s = level(s, talent, 1);
    expect(tokensOf(s, 'P1', 'rabbit-token-blb').map((id) => powerOf(s, s.cards[id]!))).toEqual([3, 3, 3]);
    expect(powerOf(s, s.cards[rabbit]!)).toBe(3);
  });

  it('Carrot Cake: a Rabbit and scry 1 as it enters and again when you sacrifice it', () => {
    let s = game();
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const cake = put(s, 'P1', 'carrot-cake', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: cake }));
    expect(s.pending.kind).toBe('surveil');
    s = settle(s).state;
    expect(tokensOf(s, 'P1', 'rabbit-token-blb')).toHaveLength(1);
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: cake, ability: 0 }).state;
    expect([zone(s, cake), s.players.P1!.life, tokensOf(s, 'P1', 'rabbit-token-blb').length]).toEqual(['graveyard', 23, 2]);
  });

  it('Driftgloom Coyote: exiles an opposing creature until it leaves, with a +1/+1 counter if that creature had power 2 or less', () => {
    let s = game();
    const small = put(s, 'P2', 'test-bear');
    const coyote = put(s, 'P1', 'driftgloom-coyote', 'hand');
    mana(s, 'P1', { W: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: coyote }).state;
    expect([zone(s, small), plusOnes(s, coyote)]).toEqual(['exile', 1]);
    moveCard({ s, ev: [] }, coyote, 'graveyard');
    expect(zone(s, small)).toBe('battlefield');
    let t = game();
    const big = put(t, 'P2', 'harvestrite-host');
    const other = put(t, 'P1', 'driftgloom-coyote', 'hand');
    mana(t, 'P1', { W: 2, C: 3 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: other }).state;
    expect([zone(t, big), plusOnes(t, other)]).toEqual(['exile', 0]);
  });

  it("Essence Channeler: flying and vigilance once you've lost life this turn; a counter when you gain life; its counters move when it dies", () => {
    let s = game();
    const channeler = put(s, 'P1', 'essence-channeler');
    const bear = put(s, 'P1', 'test-bear');
    expect(hasKeyword(s, s.cards[channeler]!, 'Flying')).toBe(false);
    s.players.P1!.lifeLostThisTurn = 1;
    expect([hasKeyword(s, s.cards[channeler]!, 'Flying'), hasKeyword(s, s.cards[channeler]!, 'Vigilance')]).toEqual([true, true]);
    s = eatFood(s);
    s = eatFood(s);
    expect(plusOnes(s, channeler)).toBe(2);
    // Sonar Strike kills it (tapped); its two counters go to the Bear.
    s.cards[channeler]!.tapped = true;
    const strike = put(s, 'P1', 'sonar-strike', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: strike, targets: [card(channeler)] }, { targets: toCard(bear) }).state;
    expect([zone(s, channeler), plusOnes(s, bear)]).toEqual(['graveyard', 2]);
  });

  it('Feather of Flight: flash; draws as it enters; +1/+0 and flying', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'beginCombat');
    const feather = put(s, 'P1', 'feather-of-flight', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: feather, targets: [card(bear)] }).state;
    expect([s.cards[feather]!.attachedTo, s.players.P1!.hand.length, powerOf(s, s.cards[bear]!), hasKeyword(s, s.cards[bear]!, 'Flying')]).toEqual([bear, 1, 2, true]);
  });

  it('Harvestrite Host: +1/+0 as it or another Rabbit enters; the second time this turn, a card too', () => {
    let s = game();
    const host = put(s, 'P1', 'harvestrite-host');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const first = put(s, 'P1', 'test-rabbit', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: first }, { targets: toCard(host) }).state;
    expect([powerOf(s, s.cards[host]!), s.players.P1!.hand.length]).toEqual([4, 0]);
    const second = put(s, 'P1', 'test-rabbit', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }, { targets: toCard(host) }).state;
    expect([powerOf(s, s.cards[host]!), s.players.P1!.hand.length]).toEqual([5, 1]);
    // A Frog isn't a Rabbit.
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog }).state;
    expect(powerOf(s, s.cards[host]!)).toBe(5);
  });

  it('Jackdaw Savior: when it or another flier of yours dies, another creature card with lesser mana value returns', () => {
    let s = game();
    put(s, 'P1', 'jackdaw-savior');
    const duo = put(s, 'P1', 'lifecreed-duo', 'battlefield', { tapped: true });
    const cheap = put(s, 'P1', 'test-rat', 'graveyard');
    const same = put(s, 'P1', 'brave-kin-duo', 'graveyard');
    put(s, 'P1', 'warren-elder', 'graveyard');
    const strike = put(s, 'P1', 'sonar-strike', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    let offered: string[] = [];
    s = cast(s, { type: 'CastSpell', player: 'P1', card: strike, targets: [card(duo)] }, { targets: (options) => { offered = offeredIds(options); return toCard(cheap)(options); } }).state;
    // Lifecreed Duo has mana value 2: the 1-mana creature cards qualify, the 2-mana Warren Elder and the Duo itself don't.
    expect(offered.sort()).toEqual([cheap, same].sort());
    expect(zone(s, cheap)).toBe('battlefield');
  });

  it('Lifecreed Duo: 1 life as another creature of yours enters', () => {
    let s = game();
    put(s, 'P1', 'lifecreed-duo');
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog }).state;
    expect(s.players.P1!.life).toBe(21);
  });

  it("Mabel's Mettle: +2/+2 and +1/+1 on two different creatures", () => {
    let s = game();
    const a = put(s, 'P1', 'test-bear');
    const b = put(s, 'P1', 'test-frog');
    const mettle = put(s, 'P1', 'mabels-mettle', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: mettle, targets: [card(a), card(a)] })).toMatch(/different targets/);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mettle, targets: [card(a), card(b)] }).state;
    expect([powerOf(s, s.cards[a]!), powerOf(s, s.cards[b]!)]).toEqual([3, 2]);
    expect(rulesSummary(s.cardDefs['mabels-mettle']!)).toBe('Target creature gets +2/+2 until end of turn. Up to one other target creature gets +1/+1 until end of turn.');
  });

  it('Pileated Provisioner: its counter goes on a creature you control without flying', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const frog = put(s, 'P1', 'test-frog');
    const flier = put(s, 'P1', 'lifecreed-duo');
    const theirs = put(s, 'P2', 'test-rat');
    const bird = put(s, 'P1', 'pileated-provisioner', 'hand');
    mana(s, 'P1', { W: 1, C: 4 });
    let offered: string[] = [];
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bird }, { targets: (options) => { offered = offeredIds(options); return toCard(frog)(options); } }).state;
    // Not the Duo (flying), the Provisioner itself (flying) or an opponent's creature.
    expect(offered.sort()).toEqual([bear, frog].sort());
    expect([bear, frog, flier, theirs].map((id) => plusOnes(s, id))).toEqual([0, 1, 0, 0]);
  });

  it('Rabbit Response: creatures you control get +2/+1; scry 2 only if you control a Rabbit', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const response = put(s, 'P1', 'rabbit-response', 'hand');
    mana(s, 'P1', { W: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: response }).state;
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!), s.pending.kind]).toEqual([3, 2, 'priority']);
    put(s, 'P1', 'test-rabbit');
    const again = put(s, 'P1', 'rabbit-response', 'hand');
    mana(s, 'P1', { W: 2, C: 2 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: again }));
    expect(s.pending.kind).toBe('surveil');
  });

  it('Salvation Swan: exiles a creature of yours without flying; it returns at the next end step with a flying counter', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const swan = put(s, 'P1', 'salvation-swan', 'hand');
    s = goTo(s, 'beginCombat');
    mana(s, 'P1', { W: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: swan }, { targets: toCard(bear) }).state;
    expect(zone(s, bear)).toBe('exile');
    s = goTo(s, 'end');
    expect([zone(s, bear), countersOf(s.cards[bear]!, 'flying'), hasKeyword(s, s.cards[bear]!, 'Flying')]).toEqual(['battlefield', 1, true]);
  });

  it('Seasoned Warrenguard: +2/+0 when it attacks while you control a token', () => {
    let s = game();
    const guard = put(s, 'P1', 'seasoned-warrenguard');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: guard, defender: 'P2' }] })).state;
    expect(powerOf(s, s.cards[guard]!)).toBe(1);
    let t = game();
    const other = put(t, 'P1', 'seasoned-warrenguard');
    food(t);
    t = goTo(t, 'declareAttackers');
    t = settle(act(t, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: other, defender: 'P2' }] })).state;
    expect(powerOf(t, t.cards[other]!)).toBe(3);
  });

  it('Sonar Strike: 4 damage to an attacking, blocking or tapped creature; 3 life if you control a Bat', () => {
    let s = game();
    const untapped = put(s, 'P2', 'harvestrite-host');
    const tapped = put(s, 'P2', 'harvestrite-host', 'battlefield', { tapped: true });
    const strike = put(s, 'P1', 'sonar-strike', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: strike, targets: [card(untapped)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: strike, targets: [card(tapped)] }).state;
    expect([zone(s, tapped), s.players.P1!.life]).toEqual(['graveyard', 20]);
    put(s, 'P1', 'star-charter');
    const again = put(s, 'P1', 'sonar-strike', 'hand');
    s.cards[untapped]!.tapped = true;
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: again, targets: [card(untapped)] }).state;
    expect(s.players.P1!.life).toBe(23);
  });

  it('Star Charter: at your end step, if you gained or lost life, a creature card with power 3 or less from the top four', () => {
    let s = game();
    put(s, 'P1', 'star-charter');
    s = goTo(s, 'end');
    expect(s.pending.kind).toBe('priority');
    let t = game();
    put(t, 'P1', 'star-charter');
    const top = [put(t, 'P1', 'island', 'library'), put(t, 'P1', 'harvestrite-host', 'library'), put(t, 'P1', 'island', 'library'), put(t, 'P1', 'test-bear', 'library')];
    t = eatFood(t);
    t = goTo(t, 'end');
    t = untilAsked(t);
    // The Bear (power 1) and Harvestrite Host (power 3) can be taken.
    expect(choosing(t)?.cards?.slice().sort()).toEqual([top[1], top[3]].sort());
    t = pick(t, [top[3]!]);
    expect([zone(t, top[3]!), t.players.P1!.hand]).toEqual(['hand', [top[3]]]);
  });

  it('Thistledown Players: untaps target nonland permanent as it attacks', () => {
    let s = game();
    const players = put(s, 'P1', 'thistledown-players');
    const ring = put(s, 'P1', 'sol-ring', 'battlefield', { tapped: true });
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: players, defender: 'P2' }] }), { targets: toCard(ring) }).state;
    expect(s.cards[ring]!.tapped).toBe(false);
  });

  it('Valley Questcaller: other Rabbits, Bats, Birds and Mice get +1/+1; scry 1 as one or more of them enter', () => {
    let s = game();
    const caller = put(s, 'P1', 'valley-questcaller');
    const rabbit = put(s, 'P1', 'test-rabbit');
    const frog = put(s, 'P1', 'test-frog');
    const theirs = put(s, 'P2', 'test-mouse');
    expect([caller, rabbit, frog, theirs].map((id) => powerOf(s, s.cards[id]!))).toEqual([2, 2, 1, 1]);
    put(s, 'P1', 'island', 'library');
    const bird = put(s, 'P1', 'test-bird', 'hand');
    mana(s, 'P1', { U: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: bird }));
    expect(s.pending.kind).toBe('surveil');
  });

  it('Wax-Wane Witness: +1/+0 whenever you gain or lose life during your turn', () => {
    let s = game();
    const witness = put(s, 'P1', 'wax-wane-witness');
    s = eatFood(s);
    expect(powerOf(s, s.cards[witness]!)).toBe(3);
    // On an opponent's turn, nothing.
    s = upkeepOf(s, 'P2');
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = eatFood(s);
    expect([s.players.P1!.life, powerOf(s, s.cards[witness]!)]).toEqual([26, 2]);
  });
});

// ---------------------------------------------------------------------------
// Group BLB8b part 1: the blue cards
// ---------------------------------------------------------------------------

/** Answers a pending discard with the first card (or `which`). */
const discard = (s: GameState, which?: string) => pick(s, [which ?? choosing(s)!.cards[0]!]);

describe('BLB8b part 1: blue', () => {
  it("Azure Beastbinder: only creatures with power 1 or less can block it; its target loses all abilities and is a 2/2 until your next turn", () => {
    let s = game();
    const binder = put(s, 'P1', 'azure-beastbinder');
    const duo = put(s, 'P2', 'lifecreed-duo');
    const host = put(s, 'P2', 'harvestrite-host');
    const bear = put(s, 'P2', 'test-bear');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: binder, defender: 'P2' }] }), { targets: toCard(duo) }).state;
    expect([powerOf(s, s.cards[duo]!), toughnessOf(s, s.cards[duo]!), hasKeyword(s, s.cards[duo]!, 'Flying')]).toEqual([2, 2, false]);
    s = goTo(s, 'declareBlockers');
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: host, attacker: binder }] })).toBeTruthy();
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: duo, attacker: binder }] })).toBeTruthy();
    s = settle(act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: bear, attacker: binder }] })).state;
    // Still a 2/2 without flying on the opponent's turn; itself again on yours.
    s = upkeepOf(s, 'P2');
    expect([powerOf(s, s.cards[duo]!), hasKeyword(s, s.cards[duo]!, 'Flying')]).toEqual([2, false]);
    s = upkeepOf(s, 'P1');
    expect([powerOf(s, s.cards[duo]!), toughnessOf(s, s.cards[duo]!), hasKeyword(s, s.cards[duo]!, 'Flying')]).toEqual([1, 2, true]);
  });

  it('Bellowing Crier and Lightshell Duo: draw then discard; surveil 2', () => {
    let s = game();
    const [a] = [put(s, 'P1', 'island', 'library'), put(s, 'P1', 'island', 'library'), put(s, 'P1', 'island', 'library')];
    const crier = put(s, 'P1', 'bellowing-crier', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: crier }));
    expect([choosing(s)?.purpose, s.players.P1!.hand.length]).toEqual(['discard', 1]);
    s = discard(s);
    expect([s.players.P1!.hand.length, s.players.P1!.graveyard.length]).toEqual([0, 1]);
    const duo = put(s, 'P1', 'lightshell-duo', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: duo }));
    expect(s.pending.kind).toBe('surveil');
    expect(a).toBeDefined();
  });

  it("Calamitous Tide: up to two creatures back to their owners' hands; draw two, then discard one", () => {
    let s = game();
    const mine = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-frog');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const tide = put(s, 'P1', 'calamitous-tide', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: tide, targets: [card(mine), card(theirs)] }));
    expect([zone(s, mine), zone(s, theirs), s.players.P1!.hand.length]).toEqual(['hand', 'hand', 3]);
    s = discard(s, mine);
    expect([zone(s, mine), s.players.P1!.hand.length]).toEqual(['graveyard', 2]);
  });

  it('Daring Waverider: casts an instant or sorcery card with mana value 4 or less from your graveyard for free, then exiles it', () => {
    let s = game();
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'graveyard');
    const gyre = put(s, 'P1', 'spellgyre', 'graveyard');
    put(s, 'P1', 'calamitous-tide', 'graveyard');
    put(s, 'P1', 'test-bear', 'graveyard');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const rider = put(s, 'P1', 'daring-waverider', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    let offered: string[] = [];
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rider }, { targets: (options) => { offered = offeredIds(options); return toCard(pearl)(options); } }).state;
    // Not Calamitous Tide (mana value 6) or a creature card.
    expect(offered.sort()).toEqual([pearl, gyre].sort());
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pearl }).state;
    expect([zone(s, pearl), s.players.P1!.hand.length]).toEqual(['exile', 2]);
  });

  it('Dazzling Denial: counter unless its controller pays {2}, or {4} if you control a Bird', () => {
    const payFor = (bird: boolean) => {
      let s = game();
      if (bird) put(s, 'P1', 'test-bird');
      const pearl = put(s, 'P1', 'pearl-of-wisdom', 'hand');
      const denial = put(s, 'P1', 'dazzling-denial', 'hand');
      mana(s, 'P1', { U: 2, C: 3 });
      s = act(s, { type: 'CastSpell', player: 'P1', card: pearl });
      s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: denial, targets: [card(pearl)] }));
      return choosing(s)?.payGeneric;
    };
    expect([payFor(false), payFor(true)]).toEqual([2, 4]);
  });

  it('Dire Downdraft: {1} less against an attacking or tapped creature; its owner puts it on the top or bottom of their library', () => {
    let s = game();
    const untapped = put(s, 'P2', 'test-bear');
    const tapped = put(s, 'P2', 'test-frog', 'battlefield', { tapped: true });
    const draft = put(s, 'P1', 'dire-downdraft', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: draft, targets: [card(untapped)] })).toBeTruthy();
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: draft, targets: [card(tapped)] })).state;
    expect([s.pending.kind, (s.pending as { player?: string }).player]).toEqual(['chooseOption', 'P2']);
    s = settle(act(s, { type: 'ChooseOption', player: 'P2', option: 'Bottom' })).state;
    expect(s.players.P2!.library.at(-1)).toBe(tapped);
  });

  it("Eddymurk Crab: {1} less per instant and sorcery card in your graveyard; enters tapped on another player's turn; taps up to two creatures", () => {
    let s = game();
    for (const id of ['pearl-of-wisdom', 'shore-up', 'spellgyre']) put(s, 'P1', id, 'graveyard');
    const a = put(s, 'P2', 'test-bear');
    const b = put(s, 'P2', 'test-frog');
    s = upkeepOf(s, 'P2');
    const crab = put(s, 'P1', 'eddymurk-crab', 'hand');
    mana(s, 'P1', { U: 2, C: 2 });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: crab }, { targets: () => [card(a), card(b)] }).state;
    expect([s.cards[crab]!.tapped, s.cards[a]!.tapped, s.cards[b]!.tapped]).toEqual([true, true, true]);
    // On your own turn it enters untapped.
    let t = game();
    const mine = put(t, 'P1', 'eddymurk-crab', 'hand');
    mana(t, 'P1', { U: 2, C: 5 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: mine }, { targets: () => [{ kind: 'none' }, { kind: 'none' }] }).state;
    expect(t.cards[mine]!.tapped).toBe(false);
  });

  it("Gossip's Talent: surveil 1 as your creatures enter; level 2 makes an attacker with power 3 or less unblockable; level 3 flickers a creature that hit a player", () => {
    let s = game();
    const talent = put(s, 'P1', 'gossips-talent');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: frog }));
    expect(s.pending.kind).toBe('surveil');
    s = settle(s).state;
    mana(s, 'P1', { U: 1, C: 1 });
    s = level(s, talent, 0);
    mana(s, 'P1', { U: 1, C: 3 });
    s = level(s, talent, 1);
    const bear = put(s, 'P1', 'test-bear');
    const blocker = put(s, 'P2', 'test-rat');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bear, defender: 'P2' }] }), { targets: toCard(bear) }).state;
    s = goTo(s, 'declareBlockers');
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker, attacker: bear }] })).toBeTruthy();
    const before = s.cards[bear]!.zoneChanges ?? 0;
    s = settle(act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [] })).state;
    s = goTo(s, 'endCombat');
    // Flickered: the same card, as a new object, back on the battlefield.
    expect([zone(s, bear), (s.cards[bear]!.zoneChanges ?? 0) > before, s.players.P2!.life]).toEqual(['battlefield', true, 19]);
  });

  it("Kitsa, Otterball Elite: loots; copies your instant or sorcery spell only while its power is 3 or greater", () => {
    let s = game();
    const kitsa = put(s, 'P1', 'kitsa-otterball-elite');
    put(s, 'P1', 'island', 'library');
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: kitsa, ability: 0 })).state;
    expect(choosing(s)?.purpose).toBe('discard');
    s = discard(s);
    s.cards[kitsa]!.tapped = false;
    const bear = put(s, 'P1', 'test-bear');
    const up = put(s, 'P1', 'shore-up', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    // Shore Up on the stack (prowess's trigger above it): Kitsa is a 1/3.
    s = act(s, { type: 'CastSpell', player: 'P1', card: up, targets: [card(bear)] });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: kitsa, ability: 1, targets: [card(up)] })).toMatch(/power is 3 or greater/);
    s.cards[kitsa]!.counters = 2;
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: kitsa, ability: 1, targets: [card(up)] })).state;
    expect(powerOf(s, s.cards[bear]!)).toBe(3);
    expect(activatedText(s.cardDefs['kitsa-otterball-elite']!.activated![1]!)).toBe("{2}, {T}: copy target instant or sorcery spell you control. You may choose new targets for the copy. Activate only if this creature's power is 3 or greater");
  });

  it('Knightfisher: a Fish whenever another nontoken Bird of yours enters', () => {
    let s = game();
    put(s, 'P1', 'knightfisher');
    const bird = put(s, 'P1', 'test-bird', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bird }).state;
    expect(tokensOf(s, 'P1', 'fish-token-blb')).toHaveLength(1);
    const frog = put(s, 'P1', 'test-frog', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog }).state;
    expect(tokensOf(s, 'P1', 'fish-token-blb')).toHaveLength(1);
  });

  it('Otterball Antics: a 1/1 Otter with prowess; cast with flashback, it gets a +1/+1 counter', () => {
    let s = game();
    const antics = put(s, 'P1', 'otterball-antics', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: antics }).state;
    const [otter] = tokensOf(s, 'P1', 'otter-token-blb');
    expect([powerOf(s, s.cards[otter!]!), hasKeyword(s, s.cards[otter!]!, 'Prowess'), colorsOf(currentDefinition(s, s.cards[otter!]!)).slice().sort()]).toEqual([1, true, ['R', 'U']]);
    mana(s, 'P1', { U: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: antics }).state;
    const second = tokensOf(s, 'P1', 'otter-token-blb').find((id) => id !== otter)!;
    expect([plusOnes(s, second), plusOnes(s, otter!), zone(s, antics)]).toEqual([1, 0, 'exile']);
  });

  it('Pearl of Wisdom: draw two; {1} less with an Otter', () => {
    let s = game();
    for (let i = 0; i < 4; i++) put(s, 'P1', 'island', 'library');
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    expect(castWays(s, pearl)).toHaveLength(0);
    put(s, 'P1', 'otter-token-blb', 'battlefield', { isToken: true });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pearl }).state;
    expect(s.players.P1!.hand.length).toBe(2);
  });

  it('Plumecreed Escort and Shore Up: hexproof; +1/+1, hexproof and untap', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { tapped: true });
    s = goTo(s, 'beginCombat');
    const escort = put(s, 'P1', 'plumecreed-escort', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: escort }, { targets: toCard(bear) }).state;
    expect(hasKeyword(s, s.cards[bear]!, 'Hexproof')).toBe(true);
    let t = game();
    const tapped = put(t, 'P1', 'test-bear', 'battlefield', { tapped: true });
    const up = put(t, 'P1', 'shore-up', 'hand');
    mana(t, 'P1', { U: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: up, targets: [card(tapped)] }).state;
    expect([powerOf(t, t.cards[tapped]!), hasKeyword(t, t.cards[tapped]!, 'Hexproof'), t.cards[tapped]!.tapped]).toEqual([2, true, false]);
  });

  it('Run Away Together: two creatures controlled by different players', () => {
    let s = game();
    const a = put(s, 'P1', 'test-bear');
    const b = put(s, 'P1', 'test-frog');
    const c = put(s, 'P2', 'test-rat');
    const run = put(s, 'P1', 'run-away-together', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: run, targets: [card(a), card(b)] })).toBeTruthy();
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: run, targets: [card(a)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: run, targets: [card(a), card(c)] }).state;
    expect([zone(s, a), zone(s, b), zone(s, c), s.players.P2!.hand]).toEqual(['hand', 'battlefield', 'hand', [c]]);
  });

  it('Skyskipper Duo: flickers another creature of yours until the next end step', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const duo = put(s, 'P1', 'skyskipper-duo', 'hand');
    mana(s, 'P1', { U: 1, C: 4 });
    let offered: string[] = [];
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duo }, { targets: (options) => { offered = offeredIds(options); return toCard(bear)(options); } }).state;
    expect([offered, zone(s, bear)]).toEqual([[bear], 'exile']);
    s = goTo(s, 'end');
    expect(zone(s, bear)).toBe('battlefield');
  });

  it('Spellgyre: counter target spell, or surveil 2 and draw two', () => {
    let s = game();
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'hand');
    const gyre = put(s, 'P1', 'spellgyre', 'hand');
    mana(s, 'P1', { U: 3, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: pearl });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: gyre, mode: 0, targets: [card(pearl)] })).state;
    expect(zone(s, pearl)).toBe('graveyard');
    expect(s.players.P1!.hand.length).toBe(0);
    for (let i = 0; i < 4; i++) put(s, 'P1', 'island', 'library');
    const again = put(s, 'P1', 'spellgyre', 'hand');
    mana(s, 'P1', { U: 2, C: 2 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: again, mode: 1 }));
    expect(s.pending.kind).toBe('surveil');
    s = settle(s).state;
    expect(s.players.P1!.hand.length).toBe(2);
  });

  it('Splash Portal: flickers a creature of yours, and draws if it was a Bird, Frog, Otter or Rat', () => {
    let s = game();
    const frog = put(s, 'P1', 'test-frog');
    const bear = put(s, 'P1', 'test-bear');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    const portal = put(s, 'P1', 'splash-portal', 'hand');
    mana(s, 'P1', { U: 1 });
    const before = s.cards[frog]!.zoneChanges ?? 0;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: portal, targets: [card(frog)] }).state;
    expect([zone(s, frog), (s.cards[frog]!.zoneChanges ?? 0) > before, s.players.P1!.hand.length]).toEqual(['battlefield', true, 1]);
    const again = put(s, 'P1', 'splash-portal', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: again, targets: [card(bear)] }).state;
    expect([zone(s, bear), s.players.P1!.hand.length]).toEqual(['battlefield', 1]);
  });

  it("Stormchaser's Talent: an Otter; level 2 returns an instant or sorcery card; level 3 makes an Otter per instant or sorcery spell", () => {
    let s = game();
    const talent = put(s, 'P1', 'stormchasers-talent', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: talent }).state;
    expect(tokensOf(s, 'P1', 'otter-token-blb')).toHaveLength(1);
    const up = put(s, 'P1', 'shore-up', 'graveyard');
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'graveyard');
    put(s, 'P1', 'test-bear', 'graveyard');
    mana(s, 'P1', { U: 1, C: 3 });
    let offered: string[] = [];
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 0 }, { targets: (options) => { offered = offeredIds(options); return toCard(up)(options); } }).state;
    expect([offered.sort(), zone(s, up)]).toEqual([[up, pearl].sort(), 'hand']);
    mana(s, 'P1', { U: 1, C: 5 });
    s = level(s, talent, 1);
    const bear = put(s, 'P1', 'test-bear');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: up, targets: [card(bear)] }).state;
    expect(tokensOf(s, 'P1', 'otter-token-blb')).toHaveLength(2);
  });

  it('Valley Floodcaller: noncreature spells as though they had flash; each one pumps and untaps your Birds, Frogs, Otters and Rats', () => {
    let s = game();
    put(s, 'P1', 'valley-floodcaller');
    const frog = put(s, 'P1', 'test-frog', 'battlefield', { tapped: true });
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { tapped: true });
    for (let i = 0; i < 2; i++) put(s, 'P1', 'island', 'library');
    s = upkeepOf(s, 'P2');
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pearl }).state;
    expect([s.players.P1!.hand.length, powerOf(s, s.cards[frog]!), s.cards[frog]!.tapped, powerOf(s, s.cards[bear]!), s.cards[bear]!.tapped]).toEqual([2, 2, false, 1, true]);
  });

  it('Waterspout Warden: flying as it attacks, if another creature entered under your control this turn', () => {
    let s = game();
    const warden = put(s, 'P1', 'waterspout-warden');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: warden, defender: 'P2' }] })).state;
    expect(hasKeyword(s, s.cards[warden]!, 'Flying')).toBe(false);
    let t = game();
    const other = put(t, 'P1', 'waterspout-warden');
    const frog = put(t, 'P1', 'test-frog', 'hand');
    mana(t, 'P1', { U: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: frog }).state;
    t = goTo(t, 'declareAttackers');
    t = settle(act(t, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: other, defender: 'P2' }] })).state;
    expect(hasKeyword(t, t.cards[other]!, 'Flying')).toBe(true);
  });
});

describe('BLB8b part 2: blue', () => {
  it("Dour Port-Mage: draws once whenever one or more of your other creatures leave the battlefield without dying; returns another creature of yours", () => {
    let s = game();
    const mage = put(s, 'P1', 'dour-port-mage');
    const bear = put(s, 'P1', 'test-bear');
    const frog = put(s, 'P1', 'test-frog');
    const rat = put(s, 'P1', 'test-rat');
    for (let i = 0; i < 6; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { U: 1, C: 1 });
    // Another creature you control: not the Port-Mage itself.
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: mage, ability: 0, targets: [card(mage)] })).toBeTruthy();
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: mage, ability: 0, targets: [card(bear)] })).state;
    expect([zone(s, bear), s.players.P1!.hand.length]).toEqual(['hand', 2]);
    // Two creatures leaving at once: one card. Calamitous Tide returns two and draws two (hand 6), you discard one,
    // and the Port-Mage draws one more (6; twice would be 7).
    const tide = put(s, 'P1', 'calamitous-tide', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: tide, targets: [card(frog), card(rat)] }));
    s = discard(s, bear);
    s = settle(s).state;
    expect(s.players.P1!.hand.length).toBe(6);
    // A creature that dies doesn't count.
    const lizard = put(s, 'P1', 'test-lizard');
    const blocker = put(s, 'P2', 'test-bear');
    s = fight(s, [{ attacker: lizard, defender: 'P2' }], { P2: [{ blocker, attacker: lizard }] }).state;
    expect([zone(s, lizard), s.players.P1!.hand.length]).toEqual(['graveyard', 6]);
  });

  it("Eluge: as big as your Islands; flood counters make lands Islands; your first instant or sorcery each turn costs {U} (or {1}) less per flooded land", () => {
    let s = game();
    const island = put(s, 'P1', 'island');
    const plains = put(s, 'P1', 'plains');
    const eluge = put(s, 'P1', 'eluge-the-shoreless-sea', 'hand');
    for (let i = 0; i < 6; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { U: 3, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: eluge }, { targets: toCard(plains) }).state;
    expect([countersOf(s.cards[plains]!, 'flood'), currentDefinition(s, s.cards[plains]!).subtypes]).toEqual([1, ['Plains', 'Island']]);
    expect([powerOf(s, s.cards[eluge]!), toughnessOf(s, s.cards[eluge]!)]).toEqual([2, 2]);
    // The flooded Plains taps for {U} as well as {W}.
    expect(manaProduced(currentDefinition(s, s.cards[plains]!))).toEqual(['W', 'U']);
    // One flooded land: Pearl of Wisdom ({2}{U}) costs {2}. Only the first instant or sorcery each turn.
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'hand');
    const second = put(s, 'P1', 'pearl-of-wisdom', 'hand');
    mana(s, 'P1', { C: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: pearl })).state;
    expect(zone(s, pearl)).toBe('graveyard');
    mana(s, 'P1', { C: 2 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: second })).toBeTruthy();
    // Next turn it attacks and floods the Island too: two flooded lands take off the {U}, then {1}.
    s = upkeepOf(s, 'P2');
    s = upkeepOf(s, 'P1');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: eluge, defender: 'P2' }] }), { targets: toCard(island) }).state;
    expect(countersOf(s.cards[island]!, 'flood')).toBe(1);
    s = goTo(s, 'main2');
    mana(s, 'P1', { C: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: second })).state;
    expect(zone(s, second)).toBe('graveyard');
  });

  it("Long River Lurker: other Frogs you control have ward {1}; its target can't be blocked, and may flicker after dealing combat damage", () => {
    let s = game();
    const frog = put(s, 'P1', 'test-frog');
    const bear = put(s, 'P1', 'test-bear');
    const lurker = put(s, 'P1', 'long-river-lurker', 'hand');
    expect(wardInstances(s, s.cards[frog]!)).toEqual([]);
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lurker }, { targets: toCard(bear) }).state;
    expect([wardInstances(s, s.cards[frog]!), wardInstances(s, s.cards[bear]!), wardInstances(s, s.cards[lurker]!)]).toEqual([[{ generic: 1 }], [], [{ generic: 1 }]]);
    const blocker = put(s, 'P2', 'test-rat');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bear, defender: 'P2' }] })).state;
    s = goTo(s, 'declareBlockers');
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker, attacker: bear }] })).toBeTruthy();
    const before = s.cards[bear]!.zoneChanges ?? 0;
    s = settle(act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [] })).state;
    s = goTo(s, 'endCombat');
    // Exiled and returned: the same card as a new object, out of combat.
    expect([zone(s, bear), s.cards[bear]!.zoneChanges, s.players.P2!.life]).toEqual(['battlefield', before + 2, 19]);
  });

  it('Long River Lurker: the flicker is a "may", and a creature that has become a new object is no longer "that creature"', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const lurker = put(s, 'P1', 'long-river-lurker', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lurker }, { targets: toCard(bear) }).state;
    const before = s.cards[bear]!.zoneChanges ?? 0;
    s = fight(s, [{ attacker: bear, defender: 'P2' }], {}, { accept: false }).state;
    expect([s.cards[bear]!.zoneChanges ?? 0, s.players.P2!.life]).toEqual([before, 19]);
    // Flickered some other way, it's a new object: its combat damage later this turn doesn't trigger the Lurker's ability.
    const t = game();
    const other = put(t, 'P1', 'test-bear');
    const lurker2 = put(t, 'P1', 'long-river-lurker', 'hand');
    mana(t, 'P1', { U: 1, C: 2 });
    let u = cast(t, { type: 'CastSpell', player: 'P1', card: lurker2 }, { targets: toCard(other) }).state;
    moveCard({ s: u, ev: [] }, other, 'exile');
    moveCard({ s: u, ev: [] }, other, 'battlefield');
    u.cards[other]!.summoningSick = false;
    const fresh = u.cards[other]!.zoneChanges ?? 0;
    u = fight(u, [{ attacker: other, defender: 'P2' }]).state;
    expect([u.cards[other]!.zoneChanges, u.players.P2!.life]).toEqual([fresh, 19]);
  });

  it('Mockingbird: may enter as a copy of a creature with mana value up to the mana spent on it, a Bird with flying too', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const duo = put(s, 'P2', 'lifecreed-duo');
    put(s, 'P2', 'daring-waverider');
    const bird = put(s, 'P1', 'mockingbird', 'hand');
    mana(s, 'P1', { U: 2 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: bird, x: 1 }));
    // Two mana spent: the bear (1) and Lifecreed Duo (2), not Daring Waverider (6).
    expect([choosing(s)?.purpose, [...(choosing(s)?.cards ?? [])].sort()]).toEqual(['copyOnEntry', [bear, duo].sort()]);
    s = settle(pick(s, [bear])).state;
    const def = currentDefinition(s, s.cards[bird]!);
    expect([def.name, def.subtypes, hasKeyword(s, s.cards[bird]!, 'Flying'), powerOf(s, s.cards[bird]!)]).toEqual(['Test Bear', ['Bear', 'Bird'], true, 1]);
  });

  it('Portent of Calamity: one card of each type exiled, the rest milled; with four or more, one may be cast free, and the rest go to your hand', () => {
    let s = game();
    // The bottom card (put first: each card put into the library goes on top).
    const bottom = put(s, 'P1', 'island', 'library');
    const land = put(s, 'P1', 'island', 'library');
    const bear = put(s, 'P1', 'test-bear', 'library');
    const frog = put(s, 'P1', 'test-frog', 'library');
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'library');
    const well = put(s, 'P1', 'wishing-well', 'library');
    const talent = put(s, 'P1', 'gossips-talent', 'library');
    const portent = put(s, 'P1', 'portent-of-calamity', 'hand');
    mana(s, 'P1', { U: 1, C: 6 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: portent, x: 6 }));
    expect([choosing(s)?.purpose, choosing(s)?.cards.length]).toEqual(['lookTop', 6]);
    // Two creatures can't both be taken.
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: [bear, frog] })).toBeTruthy();
    s = pick(s, [land, bear, pearl, well]);
    expect([zone(s, frog), zone(s, talent), choosing(s)?.purpose, [...(choosing(s)?.cards ?? [])].sort()]).toEqual(['graveyard', 'graveyard', 'castOneFree', [bear, pearl, well].sort()]);
    s = pick(s, [well]);
    expect([zone(s, land), zone(s, bear), zone(s, pearl), zone(s, well), zone(s, bottom)]).toEqual(['hand', 'hand', 'hand', 'exile', 'library']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: well }).state;
    expect(zone(s, well)).toBe('battlefield');
  });

  it('Portent of Calamity: fewer than four exiled, all of them go to your hand', () => {
    let s = game();
    const land = put(s, 'P1', 'island', 'library');
    const bear = put(s, 'P1', 'test-bear', 'library');
    const pearl = put(s, 'P1', 'pearl-of-wisdom', 'library');
    const portent = put(s, 'P1', 'portent-of-calamity', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: portent, x: 3 }));
    s = settle(pick(s, [land, bear, pearl])).state;
    expect([zone(s, land), zone(s, bear), zone(s, pearl), s.pending.kind]).toEqual(['hand', 'hand', 'hand', 'priority']);
  });

  it('Wishing Well: a coin counter as a sorcery; then a free instant or sorcery from your graveyard with that mana value, exiled after', () => {
    let s = game();
    const well = put(s, 'P1', 'wishing-well');
    const bear = put(s, 'P1', 'test-bear');
    const shore = put(s, 'P1', 'shore-up', 'graveyard');
    const portal = put(s, 'P1', 'splash-portal', 'graveyard');
    const together = put(s, 'P1', 'run-away-together', 'graveyard');
    put(s, 'P1', 'island', 'library');
    let offered: string[] = [];
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: well, ability: 0 }, { targets: (options) => { offered = offeredIds(options); return toCard(shore)(options); } }).state;
    // One coin counter: mana value 1 (not Run Away Together).
    expect([countersOf(s.cards[well]!, 'coin'), [...offered].sort()]).toEqual([1, [shore, portal].sort()]);
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: shore, targets: [card(bear)] })).state;
    expect([zone(s, shore), powerOf(s, s.cards[bear]!)]).toEqual(['exile', 2]);
    // Only as a sorcery.
    s = upkeepOf(s, 'P2');
    expect(abilitiesOf(s, well)).toEqual([]);
    s = upkeepOf(s, 'P1');
    s = goTo(s, 'main1');
    // Two coin counters: Run Away Together is the only legal target, so it's chosen without asking.
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: well, ability: 0 }).state;
    expect([countersOf(s.cards[well]!, 'coin'), s.cards[together]!.castPermission?.free, s.cards[portal]!.castPermission]).toEqual([2, true, undefined]);
    // Gone before the "when you do" resolves: its coin counters as it last existed still count (rule 608.2h).
    let w = game();
    const gone = put(w, 'P1', 'wishing-well');
    const spell = put(w, 'P1', 'shore-up', 'graveyard');
    w = act(w, { type: 'ActivateAbility', player: 'P1', card: gone, ability: 0 });
    w = act(act(w, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
    expect([w.stack.length, countersOf(w.cards[gone]!, 'coin')]).toEqual([1, 1]);
    moveCard({ s: w, ev: [] }, gone, 'graveyard');
    w = settle(w).state;
    expect(w.cards[spell]!.castPermission?.free).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Group BLB8c: the black cards
// Group BLB8d part 1: 19 of the set's 25 red cards.
// Group BLB8d part 2: the last six red cards (Artist's and Blacksmith's Talent, Dragonhawk, Reptilian Recruiter, Sunspine Lynx, Valley Flamecaller).
// Group BLB8e part 1: 17 of the set's 21 green cards.
// Group BLB8e part 2: the last four green cards (For the Common Good, Innkeeper's Talent, Keen-Eyed Curator, Mistbreath Elder).
// Group BLB8f part 1: 19 of the set's 33 multicolor and colorless cards (the five Mentors, the hybrid-cost cards, Three Tree Mascot's untapped mana ability).
// Group BLB8f part 2: nine more multicolor and colorless cards (Baylen, Clement, Gev, Helga, Kastral, Vren, Zoraline, Heirloom Epic, Tangle Tumbler).
// Group BLB8f part 3: the last five multicolor cards (Alania, Glarb, Hugs, The Infamous Cruelclaw, Ral).
// Group BLB9: the nine Special Guests (Ledger Shredder, Rat Colony, Relentless Rats, Kindred Charge, Sylvan Tutor, Toski, Frogmite, Sword of Fire and Ice, Secluded Courtyard).
// ---------------------------------------------------------------------------

const lifeTotals = (s: GameState) => s.turnOrder.map((pid) => s.players[pid]!.life);

describe('BLB8c: black', () => {
  it('Glidedive Duo, Sinister Monolith and Agate-Blade Assassin drain; the Monolith draws two, only as a sorcery', () => {
    let s = game(3);
    const assassin = put(s, 'P1', 'agate-blade-assassin');
    const monolith = put(s, 'P1', 'sinister-monolith');
    const duo = put(s, 'P1', 'glidedive-duo', 'hand');
    mana(s, 'P1', { B: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duo }).state;
    expect(lifeTotals(s)).toEqual([22, 18, 18]);
    // Beginning of combat: the Monolith (1 from each opponent, 1 for you). The Assassin attacks P3: 1 more from P3, and 1 combat damage.
    s = fight(s, [{ attacker: assassin, defender: 'P3' }]).state;
    expect(lifeTotals(s)).toEqual([24, 17, 15]);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: monolith, ability: 0 })).toBeTruthy();
    s = goTo(s, 'main2');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: monolith, ability: 0 }).state;
    expect([zone(s, monolith), s.players.P1!.hand.length, s.players.P1!.life]).toEqual(['graveyard', 2, 22]);
  });

  it("Hazel's Nocturne returns up to two creature cards and drains 2; Diresight surveils 2, draws two and costs 2 life", () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const rat = put(s, 'P1', 'test-rat', 'graveyard');
    const noct = put(s, 'P1', 'hazels-nocturne', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: noct, targets: [card(bear), card(rat)] }).state;
    expect([zone(s, bear), zone(s, rat), s.players.P1!.life, s.players.P2!.life]).toEqual(['hand', 'hand', 22, 18]);
    const dire = put(s, 'P1', 'diresight', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    const before = s.players.P1!.hand.length;
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: dire }));
    expect(s.pending.kind).toBe('surveil');
    s = settle(s).state;
    expect([s.players.P1!.hand.length - before, s.players.P1!.life]).toEqual([1, 20]);
  });

  it("Bandit's Talent: each opponent discards two cards unless they discard a nonland card; levels 2 and 3 at sorcery speed", () => {
    let s = game();
    const land1 = put(s, 'P2', 'island', 'hand');
    const land2 = put(s, 'P2', 'island', 'hand');
    const bear = put(s, 'P2', 'test-bear', 'hand');
    const talent = put(s, 'P1', 'bandits-talent', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: talent }));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'discard', min: 1, max: 2 });
    // One land alone isn't enough; the nonland card alone is.
    expect(rejected(s, { type: 'ChooseCards', player: 'P2', cards: [land1] })).toBeTruthy();
    s = pick(s, [bear], 'P2');
    expect(s.players.P2!.hand).toEqual([land1, land2]);
    mana(s, 'P1', { B: 1 });
    s = level(s, talent, 0);
    mana(s, 'P1', { B: 1, C: 3 });
    s = level(s, talent, 1);
    expect(s.cards[talent]!.classLevel).toBe(3);
    // P2's upkeep with two cards in hand: no life lost.
    s = goTo(s, 'upkeep');
    expect([s.activePlayer, s.players.P2!.life]).toEqual(['P2', 20]);
  });

  it("Bandit's Talent level 2: an opponent with one or fewer cards in hand loses 2 life at their upkeep; level 3: you draw a card for each such opponent", () => {
    let s = game(3);
    put(s, 'P1', 'bandits-talent', 'battlefield', { classLevel: 3 });
    put(s, 'P2', 'island', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P3', 'island', 'hand');
    s = goTo(s, 'upkeep');
    expect([s.activePlayer, s.players.P2!.life]).toEqual(['P2', 18]);
    // P2 draws (two cards) and plays a land (one). P3 has three cards at its upkeep, then four.
    s = goTo(s, 'main1');
    s = act(s, { type: 'PlayLand', player: 'P2', card: s.players.P2!.hand[0]! });
    s = goTo(s, 'end');
    s = goTo(s, 'upkeep');
    expect([s.activePlayer, s.players.P3!.life]).toEqual(['P3', 20]);
    s = goTo(s, 'end');
    // Your draw step: one opponent with one or fewer cards (P2), so one card more.
    s = goTo(s, 'draw');
    expect([s.activePlayer, s.players.P1!.hand.length]).toEqual(['P1', 2]);
  });

  it('Bonebind Orator exiles itself from your graveyard to return another creature card; not from the battlefield', () => {
    let s = game();
    const orator = put(s, 'P1', 'bonebind-orator', 'graveyard');
    const live = put(s, 'P1', 'bonebind-orator');
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    mana(s, 'P1', { B: 1, C: 3 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: orator, ability: 0, targets: [card(orator)] })).toBeTruthy();
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: live, ability: 0, targets: [card(bear)] })).toBeTruthy();
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: orator, ability: 0, targets: [card(bear)] }).state;
    expect([zone(s, orator), zone(s, bear)]).toEqual(['exile', 'hand']);
  });

  it('Daggerfang Duo may mill two; Ravine Raider pumps itself', () => {
    for (const accept of [true, false]) {
      let s = game();
      const duo = put(s, 'P1', 'daggerfang-duo', 'hand');
      mana(s, 'P1', { B: 1, C: 2 });
      s = cast(s, { type: 'CastSpell', player: 'P1', card: duo }, { accept }).state;
      expect(s.players.P1!.graveyard.length).toBe(accept ? 2 : 0);
    }
    let s = game();
    const raider = put(s, 'P1', 'ravine-raider');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: raider, ability: 0 }).state;
    expect([powerOf(s, s.cards[raider]!), toughnessOf(s, s.cards[raider]!)]).toEqual([2, 2]);
  });

  it('Downwind Ambusher: -1/-1 to a creature an opponent controls, or destroy one of theirs that was dealt damage this turn', () => {
    let s = game();
    const rat = put(s, 'P2', 'test-rat');
    const amb = put(s, 'P1', 'downwind-ambusher', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: amb }));
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [0] })).state;
    expect(zone(s, rat)).toBe('graveyard');
    const fine = put(s, 'P2', 'glidedive-duo');
    const hurt = put(s, 'P2', 'glidedive-duo', 'battlefield', { damage: 1, damagedTurn: s.turnNumber });
    const amb2 = put(s, 'P1', 'downwind-ambusher', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: amb2 }));
    s = act(s, { type: 'ChooseModes', player: 'P1', modes: [1] });
    // Only the damaged creature can be chosen.
    if (s.pending.kind === 'chooseTargets') expect(offeredIds(getLegalActions(s).filter((a): a is Extract<Action, { type: 'ChooseTargets' }> => a.type === 'ChooseTargets').map((a) => a.targets))).toEqual([hurt]);
    s = settle(s).state;
    expect([zone(s, hurt), zone(s, fine)]).toEqual(['graveyard', 'battlefield']);
  });

  it('Early Winter: exile target creature, or target opponent exiles an enchantment they control', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const winter = put(s, 'P1', 'early-winter', 'hand');
    mana(s, 'P1', { B: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: winter, mode: 0, targets: [card(bear)] }).state;
    expect(zone(s, bear)).toBe('exile');
    const keep = put(s, 'P2', 'bandits-talent');
    const lose = put(s, 'P2', 'gossips-talent');
    const winter2 = put(s, 'P1', 'early-winter', 'hand');
    mana(s, 'P1', { B: 1, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: winter2, mode: 1, targets: [player('P2')] }));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'exile', min: 1, max: 1 });
    s = pick(s, [lose], 'P2');
    expect([zone(s, keep), zone(s, lose)]).toEqual(['battlefield', 'exile']);
  });

  it('Scales of Shale costs {1} less per Lizard and gives +2/+0, lifelink and indestructible; Fell destroys a creature', () => {
    let s = game();
    const lizard = put(s, 'P1', 'test-lizard');
    put(s, 'P1', 'agate-blade-assassin');
    const bear = put(s, 'P2', 'test-bear');
    const scales = put(s, 'P1', 'scales-of-shale', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: scales, targets: [card(lizard)] }).state;
    const c = s.cards[lizard]!;
    expect([powerOf(s, c), toughnessOf(s, c), hasKeyword(s, c, 'Lifelink'), hasKeyword(s, c, 'Indestructible')]).toEqual([3, 1, true, true]);
    for (const target of [lizard, bear]) {
      const fell = put(s, 'P1', 'fell', 'hand');
      mana(s, 'P1', { B: 1, C: 1 });
      s = cast(s, { type: 'CastSpell', player: 'P1', card: fell, targets: [card(target)] }).state;
    }
    expect([zone(s, lizard), zone(s, bear)]).toEqual(['battlefield', 'graveyard']);
  });

  it('Huskburster Swarm costs {1} less per creature card you own in exile and in your graveyard; face-down exiled cards and other owners\' cards don\'t count', () => {
    let s = game();
    put(s, 'P1', 'test-bear', 'graveyard');
    put(s, 'P1', 'test-rat', 'graveyard');
    put(s, 'P1', 'island', 'graveyard');
    put(s, 'P1', 'test-frog', 'exile');
    put(s, 'P1', 'test-mouse', 'exile', { faceDown: true });
    put(s, 'P2', 'test-bird', 'graveyard');
    const swarm = put(s, 'P1', 'huskburster-swarm', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: swarm })).toBeTruthy();
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: swarm }).state;
    expect(zone(s, swarm)).toBe('battlefield');
  });

  it("Maha: creatures your opponents control have base toughness 1, and counters still count; ward—discard a card", () => {
    let s = game();
    const theirs = put(s, 'P2', 'glidedive-duo');
    const countered = put(s, 'P2', 'glidedive-duo', 'battlefield', { counters: 1 });
    const mine = put(s, 'P1', 'glidedive-duo');
    const maha = put(s, 'P1', 'maha-its-feathers-night');
    const pt = (id: string) => [powerOf(s, s.cards[id]!), toughnessOf(s, s.cards[id]!)];
    expect([pt(theirs), pt(countered), pt(mine)]).toEqual([[3, 1], [4, 2], [3, 3]]);
    // P2 targets Maha with nothing to discard: countered.
    const winter = put(s, 'P2', 'early-winter', 'hand');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { B: 1, C: 4 });
    s = settle(act(s, { type: 'CastSpell', player: 'P2', card: winter, mode: 0, targets: [card(maha)] })).state;
    expect([zone(s, maha), zone(s, winter)]).toEqual(['battlefield', 'graveyard']);
  });

  it('Moonstone Harbinger: once each turn, as you gain or lose life during your turn, your Bats get +1/+0 and deathtouch', () => {
    let s = game();
    const harb = put(s, 'P1', 'moonstone-harbinger');
    const bat = put(s, 'P1', 'starlit-soothsayer');
    const duo = put(s, 'P1', 'glidedive-duo', 'hand');
    mana(s, 'P1', { B: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duo }).state;
    expect([powerOf(s, s.cards[harb]!), powerOf(s, s.cards[bat]!), powerOf(s, s.cards[duo]!), hasKeyword(s, s.cards[bat]!, 'Deathtouch')]).toEqual([2, 3, 4, true]);
    // Losing life the same turn: not again.
    const dire = put(s, 'P1', 'diresight', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dire }).state;
    expect(powerOf(s, s.cards[harb]!)).toBe(2);
    // Losing life alone triggers it too.
    let t = game();
    const harb2 = put(t, 'P1', 'moonstone-harbinger');
    const dire2 = put(t, 'P1', 'diresight', 'hand');
    mana(t, 'P1', { B: 1, C: 2 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: dire2 }).state;
    expect(powerOf(t, t.cards[harb2]!)).toBe(2);
  });

  it('Psychic Whorl: target opponent discards two cards; then surveil 2 if you control a Rat', () => {
    for (const rat of [false, true]) {
      let s = game();
      for (let i = 0; i < 3; i++) put(s, 'P2', 'island', 'hand');
      if (rat) put(s, 'P1', 'test-rat');
      const whorl = put(s, 'P1', 'psychic-whorl', 'hand');
      mana(s, 'P1', { B: 1, C: 2 });
      s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: whorl, targets: [player('P2')] }));
      expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'discard', min: 2, max: 2 });
      s = act(s, { type: 'ChooseCards', player: 'P2', cards: s.players.P2!.hand.slice(0, 2) });
      expect(s.pending.kind).toBe(rat ? 'surveil' : 'priority');
      s = settle(s).state;
      expect(s.players.P2!.hand).toHaveLength(1);
    }
  });

  it('Rottenmouth Viper: {1} less per nonland permanent sacrificed; a blight counter as it enters, then each opponent loses 4 unless they give something up', () => {
    let s = game(3);
    const bear = put(s, 'P1', 'test-bear');
    const monolith = put(s, 'P1', 'sinister-monolith');
    const opp = put(s, 'P2', 'test-bear');
    const viper = put(s, 'P1', 'rottenmouth-viper', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: viper, x: 1, costCards: [opp], targets: [] })).toBeTruthy();
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: viper, x: 1, costCards: [bear], targets: [] })).toBeTruthy();
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: viper, x: 2, costCards: [bear, monolith], targets: [] }));
    expect([zone(s, bear), zone(s, monolith)]).toEqual(['graveyard', 'graveyard']);
    // P2 can sacrifice (no cards in hand); P3 has nothing to give up, so it simply loses the life.
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P2', forResolution: 'punisher', options: ['Sacrifice a nonland permanent', 'Lose 4 life'] });
    s = settle(act(s, { type: 'ChooseOption', player: 'P2', option: 'Lose 4 life' })).state;
    expect([countersOf(s.cards[viper]!, 'blight'), s.players.P2!.life, s.players.P3!.life, zone(s, opp)]).toEqual([1, 16, 16, 'battlefield']);
  });

  it('Rottenmouth Viper attacking: a second blight counter, so each opponent faces it twice', () => {
    let s = game(3);
    const viper = put(s, 'P1', 'rottenmouth-viper', 'battlefield', { namedCounters: { blight: 1 } });
    const bear = put(s, 'P2', 'test-bear');
    const spare = put(s, 'P2', 'island', 'hand');
    s = goTo(s, 'declareAttackers');
    s = untilAsked(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: viper, defender: 'P2' }] }));
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P2', options: ['Sacrifice a nonland permanent', 'Discard a card', 'Lose 4 life'] });
    s = act(s, { type: 'ChooseOption', player: 'P2', option: 'Discard a card' });
    s = act(s, { type: 'ChooseCards', player: 'P2', cards: [spare] });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P2', options: ['Sacrifice a nonland permanent', 'Lose 4 life'] });
    s = act(s, { type: 'ChooseOption', player: 'P2', option: 'Sacrifice a nonland permanent' });
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [bear] })).state;
    expect([countersOf(s.cards[viper]!, 'blight'), s.players.P2!.life, s.players.P3!.life, zone(s, spare), zone(s, bear)]).toEqual([2, 20, 12, 'graveyard', 'graveyard']);
  });

  it('Ruthless Negotiation: target opponent exiles a card from their hand; cast with flashback, you also draw a card', () => {
    let s = game();
    const land = put(s, 'P2', 'island', 'hand');
    const bear = put(s, 'P2', 'test-bear', 'hand');
    const rn = put(s, 'P1', 'ruthless-negotiation', 'hand');
    mana(s, 'P1', { B: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: rn, targets: [player('P2')] }));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'discard', exileInstead: true, min: 1, max: 1 });
    s = pick(s, [bear], 'P2');
    expect([zone(s, bear), zone(s, rn), s.players.P1!.hand.length]).toEqual(['exile', 'graveyard', 0]);
    mana(s, 'P1', { B: 1, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: rn, targets: [player('P2')] }));
    s = pick(s, [land], 'P2');
    expect([zone(s, land), zone(s, rn), s.players.P1!.hand.length]).toEqual(['exile', 'exile', 1]);
  });

  it('Starlit Soothsayer surveils 1 at your end step, only if you gained or lost life this turn', () => {
    for (const drain of [false, true]) {
      let s = game();
      put(s, 'P1', 'starlit-soothsayer');
      if (drain) put(s, 'P1', 'sinister-monolith');
      s = goTo(s, 'end', { surveilToGraveyard: true });
      expect(s.players.P1!.graveyard.length).toBe(drain ? 1 : 0);
    }
  });

  it('Thought-Stalker Warlock: if the opponent lost life this turn, you choose a nonland card from their hand; otherwise they discard a card', () => {
    let s = game();
    const land = put(s, 'P2', 'island', 'hand');
    const bear = put(s, 'P2', 'test-bear', 'hand');
    const w = put(s, 'P1', 'thought-stalker-warlock', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: w }));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'discard' });
    s = pick(s, [land], 'P2');
    const duo = put(s, 'P1', 'glidedive-duo', 'hand');
    mana(s, 'P1', { B: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duo }).state;
    const land2 = put(s, 'P2', 'island', 'hand');
    const w2 = put(s, 'P1', 'thought-stalker-warlock', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: w2 }));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'discard', cards: [bear] });
    s = pick(s, [bear]);
    expect([zone(s, bear), zone(s, land2)]).toEqual(['graveyard', 'hand']);
  });

  it('Valley Rotcaller drains X as it attacks, X the number of your other Squirrels, Bats, Lizards and Rats', () => {
    let s = game();
    const rot = put(s, 'P1', 'valley-rotcaller');
    for (const id of ['test-squirrel', 'test-rat', 'starlit-soothsayer', 'test-changeling', 'test-frog']) put(s, 'P1', id);
    put(s, 'P2', 'test-lizard');
    s = fight(s, [{ attacker: rot, defender: 'P2' }]).state;
    // X = 4 (the Frog doesn't count; the Changeling does), plus 1 combat damage.
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([24, 15]);
  });

  it('Wick: as it or another Rat of yours enters, a Snail, or a +1/+1 counter on a Snail you control; sacrificing a Snail deals its power and draws that many', () => {
    let s = game();
    const wick = put(s, 'P1', 'wick-the-whorled-mind', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wick }).state;
    const [snail] = tokensOf(s, 'P1', 'snail-token-blb');
    expect([powerOf(s, s.cards[snail!]!), toughnessOf(s, s.cards[snail!]!), colorsOf(currentDefinition(s, s.cards[snail!]!))]).toEqual([1, 1, ['B']]);
    // Another Rat: the counter goes on the Snail, and no second Snail.
    const rat = put(s, 'P1', 'daggerfang-duo', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: rat }), { accept: false }).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [snail!] }), { accept: false }).state;
    expect([tokensOf(s, 'P1', 'snail-token-blb').length, plusOnes(s, snail!)]).toEqual([1, 1]);
    // An opponent's Rat doesn't trigger it.
    put(s, 'P2', 'test-rat');
    expect(plusOnes(s, snail!)).toBe(1);
    mana(s, 'P1', { U: 1, B: 1, R: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: wick, ability: 0, costCards: [snail!] }).state;
    expect([zone(s, snail!), s.players.P2!.life, s.players.P1!.hand.length - hand]).toEqual(['void', 18, 2]);
  });

  it("Wick's Patrol mills three; when it does, a creature an opponent controls gets -X/-X, X the greatest mana value in your graveyard", () => {
    let s = game();
    const big = put(s, 'P2', 'rottenmouth-viper');
    put(s, 'P1', 'early-winter', 'graveyard');
    const patrol = put(s, 'P1', 'wicks-patrol', 'hand');
    mana(s, 'P1', { B: 2, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: patrol }).state;
    expect([s.players.P1!.graveyard.length, powerOf(s, s.cards[big]!), toughnessOf(s, s.cards[big]!)]).toEqual([4, 1, 1]);
    // Nothing milled: no -X/-X.
    let t = game();
    const big2 = put(t, 'P2', 'rottenmouth-viper');
    put(t, 'P1', 'early-winter', 'graveyard');
    for (const id of t.players.P1!.library.splice(0)) { t.cards[id]!.zone = 'exile'; t.players.P1!.exile.push(id); }
    const patrol2 = put(t, 'P1', 'wicks-patrol', 'hand');
    mana(t, 'P1', { B: 2, C: 4 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: patrol2 }).state;
    expect([zone(t, patrol2), toughnessOf(t, t.cards[big2]!)]).toEqual(['battlefield', 6]);
  });
});

describe('BLB8c: card text', () => {
  it('reads as the Oracle text does (Bandit\'s Talent, Rottenmouth Viper, Thought-Stalker Warlock, Wick, Moonstone Harbinger, Early Winter, Wick\'s Patrol; Lorehold, the Historian)', () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d["bandits-talent"]!)).toBe("When this enters, each opponent discards 2 cards unless they discard a nonland card. Level 2 \u2014 At the beginning of each opponent's upkeep, if that player has one or fewer cards in hand, that player loses 2 life. Level 3 \u2014 At the beginning of your draw step, draw a card for each opponent who has one or fewer cards in hand.");
    expect(rulesSummary(d["rottenmouth-viper"]!)).toBe("6/6 As an additional cost to cast this spell, you may sacrifice any number of nonland permanents. This spell costs {1} less to cast for each permanent sacrificed this way. Whenever this enters or attacks, put a blight counter on this card and for each blight counter on this creature, each opponent loses 4 life unless they sacrifice a nonland permanent of their choice or discard a card.");
    expect(rulesSummary(d["thought-stalker-warlock"]!)).toBe("2/2 Menace. When this enters, choose target opponent. If they lost life this turn, they reveal their hand, you choose a nonland card from it, and they discard that card. Otherwise, they discard a card.");
    expect(rulesSummary(d["wick-the-whorled-mind"]!)).toBe("2/4 Whenever this creature or another Rat you control enters, if you control a Snail, put a +1/+1 counter on a Snail you control and if you don't control a Snail, create a snail token.");
    expect(rulesSummary(d["moonstone-harbinger"]!)).toBe("1/3 Flying, deathtouch. Whenever you gain or lose life during your turn, all Bat creatures you control get +1/+0 until end of turn and all Bat creatures you control gain deathtouch until end of turn. This triggers only once each turn.");
    expect(rulesSummary(d["early-winter"]!)).toBe("Mode 1: exile target creature. Mode 2: target opponent exiles an enchantment they control.");
    expect(rulesSummary(d["wicks-patrol"]!)).toBe("5/3 When this enters, mill 3 and when you do, target creature an opponent controls gets -X/-X until end of turn, where X is the greatest mana value among cards in your graveyard.");
    expect(rulesSummary(d["lorehold-the-historian"]!)).toBe("5/5 Flying, haste. At the beginning of each opponent's upkeep, you may discard a card and draw a card.");
    expect(activatedText(d['wick-the-whorled-mind']!.activated![0]!)).toBe("{U}{B}{R}, sacrifice a Snail: deal the sacrificed creature's power damage to each opponent and draw the sacrificed creature's power cards");
  });
});

describe('BLB8d part 1: red', () => {
  it('Agate Assault: 4 damage, and a creature that would die this turn is exiled instead; or exile target artifact', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const spell = put(s, 'P1', 'agate-assault', 'hand');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, mode: 0, targets: [card(bear)] }).state;
    expect([zone(s, bear), zone(s, spell)]).toEqual(['exile', 'graveyard']);
    const signet = put(s, 'P2', 'arcane-signet');
    const again = put(s, 'P1', 'agate-assault', 'hand');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: again, mode: 1, targets: [card(signet)] }).state;
    expect(zone(s, signet)).toBe('exile');
  });

  it("Alania's Pathmaker exiles the top card, playable until the end of your next turn", () => {
    let s = game();
    const top = s.players.P1!.library[0]!;
    const otter = put(s, 'P1', 'alanias-pathmaker', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: otter }).state;
    expect(zone(s, top)).toBe('exile');
    expect(s.cards[top]!.playableFromExile).toMatchObject({ player: 'P1', throughTurn: (s.players.P1!.turnsTaken ?? 0) + 1 });
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === top)).toBe(true);
  });

  it('Brambleguard Captain gives a creature you control +X/+0 at the beginning of combat on your turn; Brazen Collector adds {R} that lasts the turn', () => {
    let s = game();
    const captain = put(s, 'P1', 'brambleguard-captain');
    const collector = put(s, 'P1', 'brazen-collector');
    s = fight(s, [{ attacker: collector, defender: 'P2' }], {}, { targets: toCard(collector) }).state;
    // 2 power, 2 more from the Captain, first strike.
    expect(s.players.P2!.life).toBe(16);
    s = goTo(s, 'main2');
    expect(s.players.P1!.manaPool.R).toBe(1);
    expect(powerOf(s, s.cards[captain]!)).toBe(2);
  });

  it('Conduct Electricity: 6 damage to a creature and 2 to up to one creature token', () => {
    let s = game();
    const big = put(s, 'P2', 'brambleguard-captain');
    const token = put(s, 'P2', 'test-bear', 'battlefield', { isToken: true });
    const bear = put(s, 'P2', 'test-bear');
    const spell = put(s, 'P1', 'conduct-electricity', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(big), card(bear)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(big), card(token)] }).state;
    expect([zone(s, big), onField(s, token), zone(s, bear)]).toEqual(['graveyard', false, 'battlefield']);
    const two = put(s, 'P1', 'conduct-electricity', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: two, targets: [card(bear), { kind: 'none' }] }).state;
    expect(zone(s, bear)).toBe('graveyard');
  });

  it('Festival of Embers: instants and sorceries from your graveyard during your turn for 1 more life; your cards go to exile instead; {1}{R}: sacrifice it', () => {
    let s = game();
    const festival = put(s, 'P1', 'festival-of-embers');
    const shove = put(s, 'P1', 'playful-shove', 'graveyard');
    mana(s, 'P1', { R: 1, C: 1 });
    const way = castWays(s, shove)[0]!;
    expect(way).toBeTruthy();
    s = cast(s, { ...way, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect([s.players.P1!.life, s.players.P2!.life, zone(s, shove), s.players.P1!.hand.length]).toEqual([19, 19, 'exile', 1]);
    // A creature of yours that dies is exiled too.
    const bear = put(s, 'P1', 'test-bear');
    const zap = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: zap, targets: [card(bear)] }).state;
    expect([zone(s, bear), zone(s, zap)]).toEqual(['exile', 'exile']);
    // Not on an opponent's turn.
    const later = put(s, 'P1', 'might-of-the-meek', 'graveyard');
    s = { ...s, activePlayer: 'P2', pending: { kind: 'priority', player: 'P1', passes: 0 } };
    mana(s, 'P1', { R: 1 });
    expect(castWays(s, later)).toEqual([]);
    s = { ...s, activePlayer: 'P1' };
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: festival, ability: 0 }).state;
    expect(zone(s, festival)).toBe('exile');
  });

  it('Frilled Sparkshooter enters with a +1/+1 counter only if an opponent lost life this turn', () => {
    let s = game(3);
    const first = put(s, 'P1', 'frilled-sparkshooter', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: first }).state;
    expect(plusOnes(s, first)).toBe(0);
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [{ kind: 'player', player: 'P3' }] }).state;
    const second = put(s, 'P1', 'frilled-sparkshooter', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }).state;
    expect([plusOnes(s, second), hasKeyword(s, s.cards[second]!, 'Menace'), hasKeyword(s, s.cards[second]!, 'Reach')]).toEqual([1, true, true]);
  });

  it('Harnesser of Storms may exile the top card for a noncreature or Otter spell, playable this turn; only once each turn', () => {
    let s = game();
    put(s, 'P1', 'harnesser-of-storms');
    const top = s.players.P1!.library[0]!;
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect([zone(s, top), s.cards[top]!.playableFromExile?.untilTurn]).toEqual(['exile', s.turnNumber]);
    const two = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: two, targets: [{ kind: 'player', player: 'P2' }] }).state;
    // Only the first spell exiled a card (each Shove drew one).
    expect(s.players.P1!.exile).toEqual([top]);
    // An Otter creature spell, on a new turn; declining leaves the card on top.
    let t = game();
    put(t, 'P1', 'harnesser-of-storms');
    const otter = put(t, 'P1', 'alanias-pathmaker', 'hand');
    const bear = put(t, 'P1', 'test-bear', 'hand');
    mana(t, 'P1', { U: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect(t.players.P1!.library.length).toBe(20);
    mana(t, 'P1', { R: 1, C: 3 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: otter }, { accept: false }).state;
    // Declined: only the Pathmaker's own card left the library.
    expect(t.players.P1!.library.length).toBe(19);
  });

  it('Hearthborn Battler deals 2 damage to target opponent whenever a player casts their second spell each turn', () => {
    let s = game();
    put(s, 'P1', 'hearthborn-battler');
    const a = put(s, 'P1', 'playful-shove', 'hand');
    const b = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: a, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect(s.players.P2!.life).toBe(19);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: b, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect(s.players.P2!.life).toBe(16);
    // An opponent's second spell on their own turn triggers it too.
    let t = game();
    put(t, 'P1', 'hearthborn-battler');
    t = { ...t, activePlayer: 'P2', pending: { kind: 'priority', player: 'P2', passes: 0 } };
    const c = put(t, 'P2', 'playful-shove', 'hand');
    const d = put(t, 'P2', 'playful-shove', 'hand');
    mana(t, 'P2', { R: 2, C: 2 });
    for (const id of [c, d]) t = settle(act(t, { type: 'CastSpell', player: 'P2', card: id, targets: [{ kind: 'player', player: 'P1' }] })).state;
    expect([t.players.P1!.life, t.players.P2!.life]).toEqual([18, 18]);
  });

  it('Hired Claw: 1 damage when you attack with Lizards; its counter ability only after an opponent lost life, once each turn', () => {
    let s = game();
    const claw = put(s, 'P1', 'hired-claw');
    put(s, 'P1', 'test-lizard');
    mana(s, 'P1', { R: 1, C: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: claw, ability: 0 })).toMatch(/opponent lost life/);
    s = fight(s, [{ attacker: claw, defender: 'P2' }]).state;
    expect(s.players.P2!.life).toBe(18);
    s = goTo(s, 'main2');
    mana(s, 'P1', { R: 2, C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: claw, ability: 0 }).state;
    expect(plusOnes(s, claw)).toBe(1);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: claw, ability: 0 })).toMatch(/once each turn/);
  });

  it('Kindlespark Duo pings an opponent and untaps whenever you cast a noncreature spell', () => {
    let s = game();
    const duo = put(s, 'P1', 'kindlespark-duo');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: duo, ability: 0, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect([s.players.P2!.life, s.cards[duo]!.tapped]).toEqual([19, true]);
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect([s.players.P2!.life, s.cards[duo]!.tapped]).toEqual([18, false]);
    const bear = put(s, 'P1', 'test-bear', 'hand');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: duo, ability: 0, targets: [{ kind: 'player', player: 'P2' }] }).state;
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect(s.cards[duo]!.tapped).toBe(true);
  });

  it('Might of the Meek: trample, +1/+0 only if you control a Mouse, and a card; Playful Shove: 1 damage and a card', () => {
    for (const mouse of [false, true]) {
      let s = game();
      const bear = put(s, 'P1', 'test-bear');
      if (mouse) put(s, 'P1', 'test-mouse');
      const spell = put(s, 'P1', 'might-of-the-meek', 'hand');
      mana(s, 'P1', { R: 1 });
      s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(bear)] }).state;
      expect([hasKeyword(s, s.cards[bear]!, 'Trample'), powerOf(s, s.cards[bear]!), s.players.P1!.hand.length]).toEqual([true, mouse ? 2 : 1, 1]);
    }
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [card(bear)] }).state;
    expect([zone(s, bear), s.players.P1!.hand.length]).toEqual(['graveyard', 1]);
  });

  it('Rabid Gnaw: +1/+0, then your creature deals damage equal to its power to a creature you don\'t control', () => {
    let s = game();
    const mine = put(s, 'P1', 'brambleguard-captain');
    const theirs = put(s, 'P2', 'brambleguard-captain');
    const spell = put(s, 'P1', 'rabid-gnaw', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(mine), card(mine)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(mine), card(theirs)] }).state;
    expect([zone(s, theirs), s.cards[mine]!.damage, powerOf(s, s.cards[mine]!)]).toEqual(['graveyard', 0, 3]);
  });

  it('Raccoon Rallier gives a creature you control haste, only as a sorcery', () => {
    let s = game();
    const rallier = put(s, 'P1', 'raccoon-rallier');
    const fresh = put(s, 'P1', 'test-bear', 'battlefield', { summoningSick: true });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: rallier, ability: 0, targets: [card(fresh)] }).state;
    expect(hasKeyword(s, s.cards[fresh]!, 'Haste')).toBe(true);
    s = fight(s, [{ attacker: fresh, defender: 'P2' }]).state;
    expect(s.players.P2!.life).toBe(19);
    let t = game();
    const r2 = put(t, 'P1', 'raccoon-rallier');
    t = goTo(t, 'beginCombat');
    expect(rejected(t, { type: 'ActivateAbility', player: 'P1', card: r2, ability: 0, targets: [card(r2)] })).toBeTruthy();
  });

  it('Stormsplitter makes a token copy of itself for each instant or sorcery you cast, exiled at the next end step', () => {
    let s = game();
    const splitter = put(s, 'P1', 'stormsplitter');
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [{ kind: 'player', player: 'P2' }] }).state;
    const copies = s.players.P1!.battlefield.filter((id) => id !== splitter && s.cards[id]!.defId === 'stormsplitter');
    expect(copies.length).toBe(1);
    expect([s.cards[copies[0]!]!.isToken, hasKeyword(s, s.cards[copies[0]!]!, 'Haste')]).toEqual([true, true]);
    // A creature spell doesn't copy it.
    const bear = put(s, 'P1', 'test-bear', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'stormsplitter').length).toBe(2);
    s = goTo(s, 'end');
    expect([onField(s, copies[0]!), onField(s, splitter)]).toEqual([false, true]);
  });

  it('Take Out the Trash: 3 damage to a creature or planeswalker; with a Raccoon you may discard a card to draw one', () => {
    let s = game();
    const target = put(s, 'P2', 'brambleguard-captain');
    const spell = put(s, 'P1', 'take-out-the-trash', 'hand');
    put(s, 'P1', 'island', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)] }).state;
    // No Raccoon: nothing to decide.
    expect([zone(s, target), s.pending.kind, s.players.P1!.hand.length]).toEqual(['graveyard', 'priority', 1]);
    let t = game();
    put(t, 'P1', 'raccoon-rallier');
    const t2 = put(t, 'P2', 'brambleguard-captain');
    const land = put(t, 'P1', 'island', 'hand');
    const again = put(t, 'P1', 'take-out-the-trash', 'hand');
    mana(t, 'P1', { R: 1, C: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: again, targets: [card(t2)] }).state;
    expect(t.pending).toMatchObject({ kind: 'chooseCards', purpose: 'discard', min: 0, max: 1 });
    t = pick(t, [land]);
    expect([zone(t, land), t.players.P1!.hand.length]).toEqual(['graveyard', 1]);
  });

  it("War Squeak: when it enters, an opponent's creature can't block this turn; the enchanted creature gets +1/+1 and haste", () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { summoningSick: true });
    const blocker = put(s, 'P2', 'test-bear');
    const aura = put(s, 'P1', 'war-squeak', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: aura, targets: [card(bear)] }, { targets: toCard(blocker) }).state;
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!), hasKeyword(s, s.cards[bear]!, 'Haste')]).toEqual([2, 2, true]);
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bear, defender: 'P2' }] });
    s = settle(s).state;
    s = nextStep(s);
    expect(rejected(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker, attacker: bear }] })).toBeTruthy();
  });

  it('Flamecache Gecko adds {B}{R} as it enters only if an opponent lost life this turn; {1}{R}, discard a card: draw a card', () => {
    let s = game();
    const first = put(s, 'P1', 'flamecache-gecko', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: first }).state;
    expect([s.players.P1!.manaPool.B, s.players.P1!.manaPool.R]).toEqual([0, 0]);
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [{ kind: 'player', player: 'P2' }] }).state;
    const second = put(s, 'P1', 'flamecache-gecko', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }).state;
    expect([s.players.P1!.manaPool.B, s.players.P1!.manaPool.R]).toEqual([1, 1]);
    const land = put(s, 'P1', 'island', 'hand');
    const hand = s.players.P1!.hand.length;
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: second, ability: 0, costCards: [land] }).state;
    expect([zone(s, land), s.players.P1!.hand.length]).toEqual(['graveyard', hand]);
  });
});

describe('BLB8d part 1: card text', () => {
  it("reads as the Oracle text does (Brambleguard Captain, Brazen Collector, Festival of Embers, Frilled Sparkshooter, Harnesser of Storms, Hearthborn Battler, Hired Claw, Raccoon Rallier, Stormsplitter, Flamecache Gecko)", () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['brambleguard-captain']!)).toBe("2/3 At the beginning of combat on your turn, target creature you control gets +X/+0 until end of turn, where X is this creature's power.");
    expect(rulesSummary(d['brazen-collector']!)).toBe("2/1 First strike. When this attacks, add {R}. Until end of turn, you don't lose this mana as steps and phases end.");
    expect(rulesSummary(d['festival-of-embers']!)).toBe('During your turn, you may cast instant and sorcery spells from your graveyard by paying 1 life in addition to their other costs. If a card or token would be put into your graveyard from anywhere, exile it instead.');
    expect(rulesSummary(d['frilled-sparkshooter']!)).toBe('3/3 Reach, menace. This creature enters with a +1/+1 counter on it if an opponent lost life this turn.');
    expect(rulesSummary(d['harnesser-of-storms']!)).toBe('1/4 Whenever you cast a noncreature or Otter spell, you may exile the top card of your library; until end of turn, you may play it. This triggers only once each turn.');
    expect(rulesSummary(d['hearthborn-battler']!)).toBe('2/3 Haste. Whenever a player casts their second spell each turn, deal 2 damage to target opponent.');
    expect(rulesSummary(d['hired-claw']!)).toBe('1/2 Whenever one or more Lizards you control attack, deal 1 damage to target opponent.');
    expect(activatedText(d['hired-claw']!.activated![0]!)).toBe('{1}{R}: put a +1/+1 counter on this card. Activate only if an opponent lost life this turn and only once each turn');
    expect(activatedText(d['raccoon-rallier']!.activated![0]!)).toBe('{T}: target creature you control gains haste until end of turn. Activate only as a sorcery');
    expect(rulesSummary(d['stormsplitter']!)).toBe("1/4 Haste. Whenever you cast an instant or sorcery, create a token that's a copy of this card. Exile that token at the beginning of the next end step.");
    expect(rulesSummary(d['flamecache-gecko']!)).toBe('2/2 When this enters, if an opponent lost life this turn, add {B}{R}.');
    expect(activatedText(d['flamecache-gecko']!.activated![0]!)).toBe('{1}{R}, discard a card: draw a card');
  });
});

describe('BLB8d part 2: red', () => {
  const shoveAt = (s: GameState, who: Target): GameState => {
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    return act(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [who] });
  };
  const toP2: Target = { kind: 'player', player: 'P2' };
  /** Casts Playful Shove and, if the Talent asks, discards nothing. */
  const shoveDeclining = (s: GameState, who: Target): GameState => {
    s = settle(shoveAt(s, who)).state;
    return s.pending.kind === 'chooseCards' && s.pending.purpose === 'discard' ? settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state : s;
  };
  const swordOf = (s: GameState) => s.players.P1!.battlefield.find((id) => s.cards[id]!.defId === 'sword-token-blb');

  it("Artist's Talent, level 1: whenever you cast a noncreature spell, you may discard a card; if you do, draw a card", () => {
    let s = game();
    put(s, 'P1', 'artists-talent');
    const land = put(s, 'P1', 'mountain', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1, C: 1 });
    s = settle(shoveAt(s, toP2)).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'discard', min: 0, max: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [land] })).state;
    // The Mountain went; the Talent's card and the Shove's card came.
    expect([zone(s, land), s.players.P1!.hand.length, s.players.P2!.life]).toEqual(['graveyard', 2, 19]);
    // Declining: no draw.
    mana(s, 'P1', { R: 1, C: 1 });
    s = settle(shoveAt(s, toP2)).state;
    const before = s.players.P1!.hand.length;
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(s.players.P1!.hand.length).toBe(before + 1);
    // A creature spell doesn't trigger it.
    const bear = put(s, 'P1', 'test-bear', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect([zone(s, bear), s.pending.kind]).toEqual(['battlefield', 'priority']);
  });

  it("Artist's Talent, level 2: noncreature spells you cast cost {1} less; level 3: noncombat damage to opponents and their permanents gets +2", () => {
    let s = game();
    const talent = put(s, 'P1', 'artists-talent');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 0 }).state;
    expect(s.cards[talent]!.classLevel).toBe(2);
    // Playful Shove ({1}{R}) costs {R}.
    mana(s, 'P1', { R: 1 });
    s = shoveDeclining(s, toP2);
    expect(s.players.P2!.life).toBe(19);
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 1 }).state;
    expect(s.cards[talent]!.classLevel).toBe(3);
    // 1 damage becomes 3: to an opponent, and to a permanent an opponent controls (a 2/3 dies).
    mana(s, 'P1', { R: 1 });
    s = shoveDeclining(s, toP2);
    expect(s.players.P2!.life).toBe(16);
    const captain = put(s, 'P2', 'brambleguard-captain');
    mana(s, 'P1', { R: 1 });
    s = shoveDeclining(s, card(captain));
    expect(zone(s, captain)).toBe('graveyard');
    // Not to you or your own permanents, and not combat damage.
    mana(s, 'P1', { R: 1 });
    s = shoveDeclining(s, { kind: 'player', player: 'P1' });
    expect(s.players.P1!.life).toBe(19);
    const bear = put(s, 'P1', 'test-bear');
    s = fight(s, [{ attacker: bear, defender: 'P2' }]).state;
    expect(s.players.P2!.life).toBe(15);
  });

  it("Blacksmith's Talent: a Sword token as it enters; level 2 attaches an Equipment at the beginning of combat on your turn", () => {
    let s = game();
    const talent = put(s, 'P1', 'blacksmiths-talent', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: talent }).state;
    const sword = swordOf(s)!;
    expect(sword).toBeTruthy();
    expect(s.cards[sword]!.isToken).toBe(true);
    // Equip {2}: +1/+1.
    mana(s, 'P1', { C: 2 });
    const equip = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === sword)!;
    expect(equip).toBeTruthy();
    s = cast(s, { ...equip, targets: [card(bear)] } as Action).state;
    expect([s.cards[sword]!.attachedTo, powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!)]).toEqual([bear, 2, 2]);
    // Level 2: at the beginning of combat, move it to another creature you control.
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 0 }).state;
    expect(s.cards[talent]!.classLevel).toBe(2);
    const rat = put(s, 'P1', 'test-rat');
    s = goTo(s, 'beginCombat', { targets: (options) => options.find((o) => o.length === 2 && o[0]?.kind === 'card' && o[0].card === sword && o[1]?.kind === 'card' && o[1].card === rat)! });
    s = settle(s, { targets: (options) => options.find((o) => o.length === 2 && o[0]?.kind === 'card' && o[0].card === sword && o[1]?.kind === 'card' && o[1].card === rat)! }).state;
    expect([s.cards[sword]!.attachedTo, powerOf(s, s.cards[rat]!), powerOf(s, s.cards[bear]!)]).toEqual([rat, 2, 1]);
  });

  it("Blacksmith's Talent, level 3: during your turn, equipped creatures you control have double strike and haste", () => {
    let s = game();
    put(s, 'P1', 'blacksmiths-talent', 'battlefield', { classLevel: 3 });
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { summoningSick: true });
    const plain = put(s, 'P1', 'test-rat');
    const sword = put(s, 'P1', 'sword-token-blb', 'battlefield', { isToken: true, attachedTo: bear });
    expect([hasKeyword(s, s.cards[bear]!, 'DoubleStrike'), hasKeyword(s, s.cards[bear]!, 'Haste'), hasKeyword(s, s.cards[plain]!, 'DoubleStrike')]).toEqual([true, true, false]);
    // A summoning-sick 2/2 with double strike: 4 damage.
    s = fight(s, [{ attacker: bear, defender: 'P2' }], {}, { targets: (o) => o.find((x) => x[0]?.kind === 'card' && x[0].card === sword && x[1]?.kind === 'card' && x[1].card === bear) ?? o[0]! }).state;
    expect(s.players.P2!.life).toBe(16);
    // Not on an opponent's turn.
    s = { ...s, activePlayer: 'P2' };
    expect(hasKeyword(s, s.cards[bear]!, 'DoubleStrike')).toBe(false);
  });

  it("Dragonhawk, Fate's Tempest: exiles one card per creature you control with power 4 or greater, playable until your next end step; 2 damage to each opponent then for each still exiled", () => {
    let s = game(3);
    put(s, 'P1', 'reptilian-recruiter');
    const land = put(s, 'P1', 'mountain', 'library');
    const spell = put(s, 'P1', 'playful-shove', 'library');
    const hawk = put(s, 'P1', 'dragonhawk-fates-tempest', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: hawk }).state;
    // Dragonhawk and the 4/2 Recruiter: two cards.
    expect([zone(s, land), zone(s, spell)]).toEqual(['exile', 'exile']);
    s = act(s, { type: 'PlayLand', player: 'P1', card: land });
    expect(zone(s, land)).toBe('battlefield');
    s = goTo(s, 'end');
    s = settle(s).state;
    // The Shove is still exiled: 2 damage to each opponent.
    expect([s.players.P1!.life, s.players.P2!.life, s.players.P3!.life]).toEqual([20, 18, 18]);
    mana(s, 'P1', { R: 1, C: 1 });
    expect(castWays(s, spell)).toEqual([]);
  });

  it('Dragonhawk: whenever it attacks too, and the delayed damage waits for your next end step', () => {
    let s = game();
    const hawk = put(s, 'P1', 'dragonhawk-fates-tempest');
    const top = put(s, 'P1', 'playful-shove', 'library');
    s = fight(s, [{ attacker: hawk, defender: 'P2' }]).state;
    expect([zone(s, top), s.players.P2!.life]).toEqual(['exile', 15]);
    s = goTo(s, 'end');
    s = settle(s).state;
    expect(s.players.P2!.life).toBe(13);
    // Only once.
    s = goTo(goTo(s, 'main1'), 'end');
    s = goTo(goTo(s, 'main1'), 'end');
    expect(s.players.P2!.life).toBe(13);
  });

  it('Reptilian Recruiter: gains control of a creature with power 2 or less, untaps it, gives it haste, until end of turn', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear', 'battlefield', { tapped: true });
    const big = put(s, 'P2', 'sunspine-lynx');
    const recruiter = put(s, 'P1', 'reptilian-recruiter', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: recruiter }, { targets: (o) => o.find((x) => x[0]?.kind === 'card' && x[0].card === bear)! }).state;
    expect([s.cards[bear]!.controller, s.cards[bear]!.tapped, hasKeyword(s, s.cards[bear]!, 'Haste')]).toEqual(['P1', false, true]);
    // A 5-power creature: only if you control another Lizard (the Recruiter itself doesn't count).
    const second = put(s, 'P1', 'reptilian-recruiter', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }, { targets: (o) => o.find((x) => x[0]?.kind === 'card' && x[0].card === big)! }).state;
    expect(s.cards[big]!.controller).toBe('P1');
    s = goTo(goTo(s, 'end'), 'upkeep');
    expect([s.cards[bear]!.controller, s.cards[big]!.controller]).toEqual(['P2', 'P2']);
  });

  it("Reptilian Recruiter: a creature with power 3 or more stays put when you control no other Lizard", () => {
    let s = game();
    const big = put(s, 'P2', 'sunspine-lynx');
    const recruiter = put(s, 'P1', 'reptilian-recruiter', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: recruiter }, { targets: (o) => o.find((x) => x[0]?.kind === 'card' && x[0].card === big)! }).state;
    expect(s.cards[big]!.controller).toBe('P2');
    // With another Lizard, it's yours.
    put(s, 'P1', 'test-lizard');
    const again = put(s, 'P1', 'reptilian-recruiter', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: again }, { targets: (o) => o.find((x) => x[0]?.kind === 'card' && x[0].card === big)! }).state;
    expect(s.cards[big]!.controller).toBe('P1');
  });

  it("Sunspine Lynx: damage to each player for each nonbasic land they control; players can't gain life; damage can't be prevented", () => {
    let s = game();
    put(s, 'P1', 'lilypad-village');
    put(s, 'P1', 'mountain');
    put(s, 'P2', 'lilypad-village');
    put(s, 'P2', 'rockface-village');
    const lynx = put(s, 'P1', 'sunspine-lynx', 'hand');
    s = goTo(s, 'main1');
    // Damage to P2 would be prevented this turn, but can't be.
    s.players.P2!.preventDamageTurn = s.turnNumber;
    mana(s, 'P1', { R: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lynx }).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([19, 18]);
    const food = put(s, 'P1', 'food-token-blb', 'battlefield', { isToken: true });
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: food, ability: 0 }).state;
    expect([onField(s, food), s.players.P1!.life]).toEqual([false, 19]);
    // Without it, both work again.
    moveCard({ s, ev: [] }, lynx, 'graveyard');
    const food2 = put(s, 'P1', 'food-token-blb', 'battlefield', { isToken: true });
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: food2, ability: 0 }).state;
    expect(s.players.P1!.life).toBe(22);
    mana(s, 'P1', { R: 1, C: 1 });
    s = settle(shoveAt(s, toP2)).state;
    expect(s.players.P2!.life).toBe(18);
  });

  it('Valley Flamecaller: Lizards, Mice, Otters and Raccoons you control deal 1 more damage', () => {
    let s = game();
    const flame = put(s, 'P1', 'valley-flamecaller');
    const lizard = put(s, 'P1', 'test-lizard');
    const mouse = put(s, 'P1', 'test-mouse');
    const bear = put(s, 'P1', 'test-bear');
    const captain = put(s, 'P1', 'brambleguard-captain');
    const theirs = put(s, 'P2', 'test-lizard');
    s = fight(s, [flame, lizard, mouse, bear, captain].map((attacker) => ({ attacker, defender: 'P2' })), { P2: [{ blocker: theirs, attacker: captain }] }, { targets: (o) => o.find((x) => x[0]?.kind === 'card' && x[0].card === bear) ?? o[0]! }).state;
    // Flamecaller 3+1, Lizard 1+1, Mouse 1+1, the Bear 1+2 from the Captain's trigger (not a Lizard, Mouse, Otter or Raccoon): 11.
    expect(s.players.P2!.life).toBe(9);
    // Their Lizard isn't yours: 1 damage to the 2/3 Captain, which deals 2 back.
    expect([s.cards[captain]!.damage, zone(s, theirs)]).toEqual([1, 'graveyard']);
  });

  it("Memorial Team Leader's +1/+0 applies only during your turn (an \"each matching\" static with a turn condition)", () => {
    const s = game();
    put(s, 'P1', 'memorial-team-leader');
    const bear = put(s, 'P1', 'test-bear');
    expect(powerOf(s, s.cards[bear]!)).toBe(2);
    expect(powerOf({ ...s, activePlayer: 'P2' }, s.cards[bear]!)).toBe(1);
  });

  it("Mana Sculpt cast on an opponent's turn adds its mana at the beginning of your next main phase", () => {
    let s = game();
    put(s, 'P1', 'tomik-izzet-sparkmage');
    s = goTo(goTo(s, 'end'), 'main1');
    expect(s.activePlayer).toBe('P2');
    const theirs = put(s, 'P2', 'playful-shove', 'hand');
    mana(s, 'P2', { R: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: theirs, targets: [{ kind: 'player', player: 'P1' }] });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    const sculpt = put(s, 'P1', 'mana-sculpt', 'hand');
    mana(s, 'P1', { U: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sculpt, targets: [card(theirs)] }).state;
    expect(zone(s, theirs)).toBe('graveyard');
    // Not their second main phase: yours.
    s = settle(goTo(s, 'main2')).state;
    expect(s.players.P1!.manaPool.C).toBe(0);
    s = settle(goTo(goTo(s, 'end'), 'main1')).state;
    expect([s.activePlayer, s.players.P1!.manaPool.C]).toEqual(['P1', 2]);
  });
});

describe('BLB8d part 2: card text', () => {
  it("reads as the Oracle text does", () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['artists-talent']!)).toBe('Whenever you cast a noncreature spell, you may discard a card and if you do, draw a card. Level 2 — Noncreature spells you cast cost {1} less to cast. Level 3 — If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.');
    expect(d['artists-talent']!.activated!.map(activatedText)).toEqual(['{2}{R}: it becomes level 2. Activate only as a sorcery', '{2}{R}: it becomes level 3. Activate only as a sorcery']);
    expect(rulesSummary(d['blacksmiths-talent']!)).toBe('When this enters, create a sword token. Level 2 — At the beginning of combat on your turn, attach target Equipment you control to up to one target creature you control. Level 3 — During your turn, equipped creatures you control have double strike and haste.');
    expect(d['blacksmiths-talent']!.activated!.map(activatedText)).toEqual(['{2}{R}: it becomes level 2. Activate only as a sorcery', '{3}{R}: it becomes level 3. Activate only as a sorcery']);
    expect(rulesSummary(d['sword-token-blb']!)).toBe('Equipped creature gets +1/+1. Equip {2}.');
    expect(rulesSummary(d['dragonhawk-fates-tempest']!)).toBe('5/5 Flying. Whenever this enters or attacks, exile the top X cards of your library, where X is the number of creatures you control with power 4 or greater; until your next end step, you may play those cards and at the beginning of your next end step, deal 2 damage to each opponent for each of those cards that are still exiled.');
    expect(rulesSummary(d['reptilian-recruiter']!)).toBe("4/2 Trample. When this enters, choose target creature. If that creature's power is 2 or less or if you control another Lizard, gain control of it until end of turn, untap it, and it gains haste until end of turn.");
    expect(rulesSummary(d['sunspine-lynx']!)).toBe("5/4 Players can't gain life. Damage can't be prevented. When this enters, deal damage to each player equal to the number of nonbasic lands that player controls.");
    expect(rulesSummary(d['valley-flamecaller']!)).toBe('3/3 If a Lizard, Mouse, Otter, or Raccoon you control would deal damage to a permanent or player, it deals that much damage plus 1 instead.');
    expect(rulesSummary(d['tomik-izzet-sparkmage']!)).toBe('1/2 Prowess. If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.');
    expect(rulesSummary(d['memorial-team-leader']!)).toContain('During your turn, other creatures you control get +1/+0');
  });
});

describe('BLB8e part 1: green', () => {
  const both = (a: string, b: string) => (options: Target[][]) => options.find((o) => o[0]?.kind === 'card' && o[0].card === a && o[1]?.kind === 'card' && o[1].card === b) as never;
  const castIt = (s: GameState, id: string, pool: Partial<Record<'G' | 'C' | 'W' | 'U' | 'B' | 'R', number>>, opts: Parameters<typeof settle>[1] = {}, targets?: Target[]) => {
    mana(s, 'P1', pool);
    return cast(s, { type: 'CastSpell', player: 'P1', card: id, ...(targets ? { targets } : {}) }, opts).state;
  };

  it('Clifftop Lookout reveals until a land, puts it onto the battlefield tapped and the rest on the bottom', () => {
    let s = game();
    const land = put(s, 'P1', 'forest', 'library');
    const a = put(s, 'P1', 'playful-shove', 'library');
    const b = put(s, 'P1', 'high-stride', 'library');
    const lookout = put(s, 'P1', 'clifftop-lookout', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, lookout, { G: 1, C: 2 });
    expect([zone(s, land), s.cards[land]!.tapped, hasKeyword(s, s.cards[lookout]!, 'Reach')]).toEqual(['battlefield', true, true]);
    expect(s.players.P1!.library.slice(-2).sort()).toEqual([a, b].sort());
  });

  it("Fecund Greenshell only looks at the card: an opponent's update doesn't name the card it puts into your hand", () => {
    let s = game();
    const shell = put(s, 'P1', 'fecund-greenshell', 'hand');
    const secret = put(s, 'P1', 'playful-shove', 'library');
    s = goTo(s, 'main1');
    mana(s, 'P1', { G: 2, C: 3 });
    const all = [actWithEvents(s, { type: 'CastSpell', player: 'P1', card: shell })];
    let g = all[0]!.state;
    while (g.cards[secret]!.zone === 'library' && g.pending.kind === 'priority') {
      const next = actWithEvents(g, { type: 'PassPriority', player: g.pending.player });
      all.push(next);
      g = next.state;
    }
    expect(g.cards[secret]!.zone).toBe('hand');
    const events = all.flatMap((x) => x.events);
    expect(events.some((e) => e.type === 'CardRevealed' && e.lookedAt && e.player === 'P1')).toBe(true);
    // P1 is told; P2's update has no CardRevealed and no card name for it.
    let n = 0;
    expect(playerUpdate(g, 'P1', new AliasBook(() => `a${n++}`), events).events.some((e) => e.type === 'CardRevealed')).toBe(true);
    const theirs = playerUpdate(g, 'P2', new AliasBook(() => `b${n++}`), events);
    expect(theirs.events.some((e) => e.type === 'CardRevealed')).toBe(false);
    expect(JSON.stringify(theirs.events)).not.toContain('playful-shove');
    expect(describeEvent(g, events.find((e) => e.type === 'CardRevealed')!, 'P1')).toContain('You look at Playful Shove');
  });

  it('Druid of the Spade gets +2/+0 and trample while you control a token', () => {
    const s = game();
    const druid = put(s, 'P1', 'druid-of-the-spade');
    expect([powerOf(s, s.cards[druid]!), hasKeyword(s, s.cards[druid]!, 'Trample')]).toEqual([2, false]);
    put(s, 'P1', 'test-bear', 'battlefield', { isToken: true });
    expect([powerOf(s, s.cards[druid]!), toughnessOf(s, s.cards[druid]!), hasKeyword(s, s.cards[druid]!, 'Trample')]).toEqual([4, 3, true]);
  });

  it('Fecund Greenshell: +2/+2 with ten lands; creatures with toughness greater than power look at the top card (a land may enter tapped, anything else goes to your hand)', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    for (let i = 0; i < 9; i++) put(s, 'P1', 'forest');
    const shell = put(s, 'P1', 'fecund-greenshell', 'hand');
    const land = put(s, 'P1', 'forest', 'library');
    s = goTo(s, 'main1');
    s = castIt(s, shell, { G: 2, C: 3 });
    // A 4/6: it looks; you may put the Forest onto the battlefield tapped, the tenth land.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'lookTop', cards: [land], min: 0, max: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [land] })).state;
    expect([zone(s, land), s.cards[land]!.tapped]).toEqual(['battlefield', true]);
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!), powerOf(s, s.cards[shell]!)]).toEqual([3, 3, 6]);
    // A 0/2 enters: the top card isn't a land, so it goes to your hand.
    const spell = put(s, 'P1', 'playful-shove', 'library');
    const druid = put(s, 'P1', 'sunshower-druid', 'hand');
    s = castIt(s, druid, { G: 1 }, { targets: toCard(bear) });
    expect(zone(s, spell)).toBe('hand');
    // A 1/1 doesn't count.
    const top = put(s, 'P1', 'forest', 'library');
    const rat = put(s, 'P1', 'test-rat', 'hand');
    s = castIt(s, rat, { U: 1 });
    expect([zone(s, rat), zone(s, top)]).toEqual(['battlefield', 'library']);
  });

  it('Hazardroot Herbalist: whenever you attack, target creature you control gets +1/+0, and deathtouch if it is a token', () => {
    let s = game();
    const herbalist = put(s, 'P1', 'hazardroot-herbalist');
    const token = put(s, 'P1', 'test-bear', 'battlefield', { isToken: true });
    const blocker = put(s, 'P2', 'brambleguard-captain');
    s = fight(s, [{ attacker: token, defender: 'P2' }, { attacker: herbalist, defender: 'P2' }], { P2: [{ blocker, attacker: token }] }, { targets: toCard(token) }).state;
    // 2 deathtouch damage kills the 2/3.
    expect(zone(s, blocker)).toBe('graveyard');
    let t = game();
    const herb2 = put(t, 'P1', 'hazardroot-herbalist');
    const bear = put(t, 'P1', 'test-bear');
    t = goTo(t, 'declareAttackers');
    t = settle(act(t, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: herb2, defender: 'P2' }] }), { targets: toCard(bear) }).state;
    expect([powerOf(t, t.cards[bear]!), hasKeyword(t, t.cards[bear]!, 'Deathtouch')]).toEqual([2, false]);
  });

  it('Heaped Harvest: you may search for a basic land as it enters and when you sacrifice it', () => {
    let s = game();
    const harvest = put(s, 'P1', 'heaped-harvest', 'hand');
    const basics = (g: GameState) => g.players.P1!.battlefield.filter((id) => g.cards[id]!.tapped && g.cardDefs[g.cards[id]!.defId]!.supertypes?.includes('Basic') && g.cardDefs[g.cards[id]!.defId]!.types.includes('land')).length;
    s = goTo(s, 'main1');
    s = castIt(s, harvest, { G: 1, C: 2 });
    expect(basics(s)).toBe(1);
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: harvest, ability: 0 }).state;
    expect([zone(s, harvest), s.players.P1!.life, basics(s)]).toEqual(['graveyard', 23, 2]);
  });

  it('High Stride: +1/+3 and reach until end of turn, and untap it', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { tapped: true });
    const spell = put(s, 'P1', 'high-stride', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, spell, { G: 1 }, {}, [card(bear)]);
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!), hasKeyword(s, s.cards[bear]!, 'Reach'), s.cards[bear]!.tapped]).toEqual([2, 4, true, false]);
  });

  it('Hivespine Wolverine: a +1/+1 counter, a fight with a creature token, or destroy an artifact or enchantment', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const token = put(s, 'P2', 'brambleguard-captain', 'battlefield', { isToken: true });
    const card2 = put(s, 'P2', 'test-rat');
    const pantry = put(s, 'P2', 'stocking-the-pantry');
    s = goTo(s, 'main1');
    const w1 = put(s, 'P1', 'hivespine-wolverine', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: w1 }));
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [0] }), { targets: toCard(bear) }).state;
    expect(countersOf(s.cards[bear]!, '+1/+1')).toBe(1);
    const w2 = put(s, 'P1', 'hivespine-wolverine', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: w2 }));
    s = act(s, { type: 'ChooseModes', player: 'P1', modes: [1] });
    // Only a creature token can be fought.
    if (s.pending.kind === 'chooseTargets') expect(offeredIds(getLegalActions(s).filter((a): a is Extract<Action, { type: 'ChooseTargets' }> => a.type === 'ChooseTargets').map((a) => a.targets))).toEqual([token]);
    s = settle(s).state;
    expect([onField(s, token), s.cards[w2]!.damage, zone(s, card2)]).toEqual([false, 2, 'battlefield']);
    const w3 = put(s, 'P1', 'hivespine-wolverine', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: w3 }));
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [2] }), { targets: toCard(pantry) }).state;
    expect(zone(s, pantry)).toBe('graveyard');
  });

  it("Hunter's Talent: as it enters, your creature deals damage equal to its power to a creature you don't control; level 2 pumps an attacker; level 3 draws with a 4-power creature", () => {
    let s = game();
    const captain = put(s, 'P1', 'brambleguard-captain');
    const theirs = put(s, 'P2', 'brambleguard-captain');
    const talent = put(s, 'P1', 'hunters-talent', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, talent, { G: 1, C: 1 }, { targets: both(captain, theirs) });
    expect(s.cards[theirs]!.damage).toBe(2);
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 0 }).state;
    expect(s.cards[talent]!.classLevel).toBe(2);
    const bear = put(s, 'P1', 'test-bear');
    s = fight(s, [{ attacker: bear, defender: 'P2' }], {}, { targets: toCard(bear) }).state;
    // The Captain's own trigger also picks the Bear: 1 + 2 + 1.
    expect([hasKeyword(s, s.cards[bear]!, 'Trample'), s.players.P2!.life]).toEqual([true, 16]);
    // Level 3: at the beginning of your end step, a card if you control a creature with power 4 or greater (the
    // Bear is a 4/1 until end of turn).
    s = goTo(s, 'main2');
    mana(s, 'P1', { G: 1, C: 3 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 1 }).state;
    const hand = s.players.P1!.hand.length;
    s = settle(goTo(s, 'end')).state;
    expect(s.players.P1!.hand.length).toBe(hand + 1);
    // Without one, no card.
    let t = game();
    put(t, 'P1', 'hunters-talent', 'battlefield', { classLevel: 3 });
    put(t, 'P1', 'test-bear');
    t = settle(goTo(goTo(t, 'main1'), 'end')).state;
    expect(t.players.P1!.hand.length).toBe(0);
  });

  it('Lumra, Bellow of the Woods mills four and returns every land card from your graveyard tapped; it is as big as your land count', () => {
    let s = game();
    const old = put(s, 'P1', 'forest', 'graveyard');
    put(s, 'P1', 'forest');
    const milled = [put(s, 'P1', 'playful-shove', 'library'), put(s, 'P1', 'mountain', 'library'), put(s, 'P1', 'high-stride', 'library'), put(s, 'P1', 'forest', 'library')];
    const lumra = put(s, 'P1', 'lumra-bellow-of-the-woods', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, lumra, { G: 2, C: 4 });
    expect([old, milled[1]!, milled[3]!].map((id) => [zone(s, id), s.cards[id]!.tapped])).toEqual([['battlefield', true], ['battlefield', true], ['battlefield', true]]);
    expect([zone(s, milled[0]!), zone(s, milled[2]!)]).toEqual(['graveyard', 'graveyard']);
    expect([powerOf(s, s.cards[lumra]!), toughnessOf(s, s.cards[lumra]!), hasKeyword(s, s.cards[lumra]!, 'Vigilance')]).toEqual([4, 4, true]);
  });

  it('Overprotect: target creature you control gets +3/+3 and gains trample, hexproof and indestructible', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-bear');
    const spell = put(s, 'P1', 'overprotect', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { G: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(theirs)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(bear)] }).state;
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!), ...(['Trample', 'Hexproof', 'Indestructible'] as const).map((k) => hasKeyword(s, s.cards[bear]!, k))]).toEqual([4, 4, true, true, true]);
  });

  it('Polliwallop costs {1} less for each Frog you control; your creature deals twice its power to a creature you don\'t control', () => {
    let s = game();
    put(s, 'P1', 'test-frog');
    put(s, 'P1', 'test-frog');
    const captain = put(s, 'P1', 'brambleguard-captain');
    const lynx = put(s, 'P2', 'sunspine-lynx');
    const spell = put(s, 'P1', 'polliwallop', 'hand');
    s = goTo(s, 'main1');
    // {3}{G} less {2}.
    s = castIt(s, spell, { G: 1, C: 1 }, {}, [card(captain), card(lynx)]);
    expect([zone(s, spell), zone(s, lynx)]).toEqual(['graveyard', 'graveyard']);
  });

  it('Stickytongue Sentinel returns up to one other permanent you control to its owner\'s hand', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const sentinel = put(s, 'P1', 'stickytongue-sentinel', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, sentinel, { G: 1, C: 2 }, { targets: toCard(bear) });
    expect([zone(s, bear), zone(s, sentinel)]).toEqual(['hand', 'battlefield']);
  });

  it('Stocking the Pantry gets a supply counter when you put +1/+1 counters on a creature you control; {2}, remove one: draw', () => {
    let s = game();
    const pantry = put(s, 'P1', 'stocking-the-pantry');
    const bear = put(s, 'P1', 'test-bear');
    const druid = put(s, 'P1', 'sunshower-druid', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, druid, { G: 1 }, { targets: toCard(bear) });
    expect([countersOf(s.cards[bear]!, '+1/+1'), countersOf(s.cards[pantry]!, 'supply'), s.players.P1!.life]).toEqual([1, 1, 21]);
    mana(s, 'P1', { C: 2 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: pantry, ability: 0 }).state;
    expect([countersOf(s.cards[pantry]!, 'supply'), s.players.P1!.hand.length]).toEqual([0, hand + 1]);
    mana(s, 'P1', { C: 2 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: pantry, ability: 0 })).toBeTruthy();
  });

  it('Three Tree Scribe: a creature you control leaving without dying puts a +1/+1 counter on target creature you control', () => {
    let s = game();
    const scribe = put(s, 'P1', 'three-tree-scribe');
    const bear = put(s, 'P1', 'test-bear');
    const rat = put(s, 'P1', 'test-rat');
    const sentinel = put(s, 'P1', 'stickytongue-sentinel', 'hand');
    s = goTo(s, 'main1');
    // The Sentinel returns the Bear; then the Scribe's trigger targets the Scribe.
    s = castIt(s, sentinel, { G: 1, C: 2 }, { targets: (o) => toCard(bear)(o) ?? toCard(scribe)(o) });
    expect(zone(s, bear)).toBe('hand');
    expect(countersOf(s.cards[scribe]!, '+1/+1')).toBe(1);
    // Dying isn't leaving without dying.
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    s = castIt(s, shove, { R: 1, C: 1 }, {}, [card(rat)]);
    expect([zone(s, rat), countersOf(s.cards[scribe]!, '+1/+1')]).toEqual(['graveyard', 1]);
  });

  it('Treeguard Duo: target creature you control gains vigilance and gets +X/+X, X the number of creatures you control', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    put(s, 'P1', 'test-rat');
    const duo = put(s, 'P1', 'treeguard-duo', 'hand');
    s = goTo(s, 'main1');
    s = castIt(s, duo, { G: 1, C: 3 }, { targets: toCard(bear) });
    expect([powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!), hasKeyword(s, s.cards[bear]!, 'Vigilance')]).toEqual([4, 4, true]);
  });

  it('Valley Mightcaller grows when another Frog, Rabbit, Raccoon or Squirrel you control enters', () => {
    let s = game();
    const caller = put(s, 'P1', 'valley-mightcaller');
    s = goTo(s, 'main1');
    // Four of them count; the Bear doesn't.
    for (const id of ['test-frog', 'test-rabbit', 'test-raccoon', 'test-squirrel', 'test-bear']) s = castIt(s, put(s, 'P1', id, 'hand'), { U: 1 });
    expect([countersOf(s.cards[caller]!, '+1/+1'), powerOf(s, s.cards[caller]!), hasKeyword(s, s.cards[caller]!, 'Trample')]).toEqual([4, 5, true]);
  });
});

describe('BLB8e part 1: card text', () => {
  it('reads as the Oracle text does', () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['clifftop-lookout']!)).toBe('1/2 Reach. When this enters, reveal cards from the top of your library until you reveal a land card; put it onto the battlefield tapped and the rest on the bottom in a random order.');
    expect(rulesSummary(d['druid-of-the-spade']!)).toBe('2/3 As long as you control a token, this creature gets +2/+0 and has trample.');
    expect(rulesSummary(d['fecund-greenshell']!)).toBe("4/6 Reach. As long as you control ten or more lands, creatures you control get +2/+2. Whenever this or another creature you control with toughness greater than its power enters, look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. Otherwise, put it into your hand.");
    expect(rulesSummary(d['hazardroot-herbalist']!)).toBe('1/4 Whenever you attack, target creature you control gets +1/+0 until end of turn and if that creature is a token, it gains deathtouch until end of turn.');
    expect(rulesSummary(d['heaped-harvest']!)).toBe('When this enters and when you sacrifice it, you may search your library for a basic land card and put it onto the battlefield tapped.');
    expect(activatedText(d['heaped-harvest']!.activated![0]!)).toBe('{2}, {T}, sacrifice this: you gain 3 life');
    expect(rulesSummary(d['high-stride']!)).toBe('Target creature gets +1/+3 until end of turn. It gains reach until end of turn. Untap it.');
    expect(rulesSummary(d['hivespine-wolverine']!)).toBe('5/4 When this enters, choose one: put a +1/+1 counter on target creature you control; or this creature fights target creature token; or destroy target artifact or enchantment.');
    expect(rulesSummary(d['hunters-talent']!)).toBe('When this enters, target creature you control deals damage equal to its power to target creature an opponent controls. Level 2 — Whenever you attack, target attacking creature gets +1/+0 until end of turn and it gains trample until end of turn. Level 3 — At the beginning of your end step, if you control a creature with power 4 or greater, draw a card.');
    expect(d['hunters-talent']!.activated!.map(activatedText)).toEqual(['{1}{G}: it becomes level 2. Activate only as a sorcery', '{3}{G}: it becomes level 3. Activate only as a sorcery']);
    expect(rulesSummary(d['lumra-bellow-of-the-woods']!)).toBe("0/0 Reach, vigilance. This creature's power and toughness are each equal to the number of lands you control. When this enters, mill 4 and return all land cards from your graveyard to the battlefield tapped.");
    expect(rulesSummary(d['overprotect']!)).toBe('Target creature you control gets +3/+3 until end of turn. It gains trample, hexproof, and indestructible until end of turn.');
    expect(rulesSummary(d['polliwallop']!)).toBe('This spell costs {1} less to cast for each Frog you control. Target creature you control deals damage equal to twice its power to target creature an opponent controls.');
    expect(rulesSummary(d['stickytongue-sentinel']!)).toBe("3/3 Reach. When this enters, return up to one other target permanent you control to its owner's hand.");
    expect(rulesSummary(d['stocking-the-pantry']!)).toBe('Whenever you put one or more +1/+1 counters on a creature you control, put a supply counter on this card.');
    expect(activatedText(d['stocking-the-pantry']!.activated![0]!)).toBe('{2}, remove a supply counter from this: draw a card');
    expect(rulesSummary(d['sunshower-druid']!)).toBe('0/2 When this enters, put a +1/+1 counter on target creature and you gain 1 life.');
    expect(rulesSummary(d['three-tree-scribe']!)).toBe('2/3 Whenever this or another creature you control leaves the battlefield without dying, put a +1/+1 counter on target creature you control.');
    expect(rulesSummary(d['treeguard-duo']!)).toBe('3/4 When this enters, target creature you control gains vigilance until end of turn and it gets +X/+X until end of turn, where X is the number of creatures you control.');
    expect(rulesSummary(d['valley-mightcaller']!)).toBe('1/1 Trample. Whenever another Frog, Rabbit, Raccoon, or Squirrel you control enters, put a +1/+1 counter on this card.');
  });
});

describe('BLB8e part 2: green', () => {
  const tokenBear = (s: GameState, owner: string) => put(s, owner, 'test-bear', 'battlefield', { isToken: true });
  const bears = (s: GameState) => s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'test-bear' && s.cards[id]!.isToken);
  const castIt = (s: GameState, id: string, pool: Partial<Record<'G' | 'C' | 'U', number>>, opts: Parameters<typeof settle>[1] = {}) => {
    mana(s, 'P1', pool);
    return cast(s, { type: 'CastSpell', player: 'P1', card: id }, opts).state;
  };

  it('For the Common Good: X copies of target token you control; your tokens are indestructible until your next turn; 1 life per token', () => {
    let s = game();
    const token = tokenBear(s, 'P1');
    const rat = put(s, 'P1', 'test-rat');
    const theirs = tokenBear(s, 'P2');
    const spell = put(s, 'P1', 'for-the-common-good', 'hand');
    s = goTo(s, 'main1');
    // {X}{X}{G} with X = 2.
    mana(s, 'P1', { G: 1, C: 4 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, x: 2, targets: [card(theirs)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, x: 2, targets: [card(token)] }).state;
    expect(bears(s)).toHaveLength(3);
    expect(s.players.P1!.life).toBe(23);
    expect(bears(s).every((id) => hasKeyword(s, s.cards[id]!, 'Indestructible'))).toBe(true);
    expect([hasKeyword(s, s.cards[rat]!, 'Indestructible'), hasKeyword(s, s.cards[theirs]!, 'Indestructible')]).toEqual([false, false]);
    // Through the opponent's turn, gone at the start of yours.
    s = goTo(goTo(s, 'end'), 'main1');
    expect([s.activePlayer, hasKeyword(s, s.cards[token]!, 'Indestructible')]).toEqual(['P2', true]);
    s = goTo(goTo(s, 'end'), 'upkeep');
    expect([s.activePlayer, hasKeyword(s, s.cards[token]!, 'Indestructible')]).toEqual(['P1', false]);
  });

  it("Innkeeper's Talent: a +1/+1 counter at the beginning of combat on your turn; level 2 gives your permanents with counters ward {1}", () => {
    let s = game();
    const talent = put(s, 'P1', 'innkeepers-talent');
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-bear', 'battlefield', { counters: 1 });
    s = goTo(s, 'main1');
    expect(wardInstances(s, s.cards[bear]!)).toEqual([]);
    s = settle(goTo(s, 'beginCombat'), { targets: toCard(bear) }).state;
    expect(countersOf(s.cards[bear]!, '+1/+1')).toBe(1);
    // Level 1 alone: no ward.
    expect(wardInstances(s, s.cards[bear]!)).toEqual([]);
    s = goTo(s, 'main2');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: talent, ability: 0 }).state;
    expect(s.cards[talent]!.classLevel).toBe(2);
    expect(wardInstances(s, s.cards[bear]!)).toEqual([{ generic: 1 }]);
    // Not an opponent's permanent, and not one of yours without counters.
    const plain = put(s, 'P1', 'test-rat');
    expect([wardInstances(s, s.cards[theirs]!), wardInstances(s, s.cards[plain]!)]).toEqual([[], []]);
  });

  it("Innkeeper's Talent level 3 doubles counters you put on any permanent, entering counters included, but not an opponent's", () => {
    let s = game();
    s.cardDefs = { ...s.cardDefs, 'test-entering': { id: 'test-entering', name: 'Test Entering', types: ['creature'], manaCost: '{U}', power: 1, toughness: 1, colorIdentity: [], entersWithCounters: 2 } };
    put(s, 'P1', 'innkeepers-talent', 'battlefield', { classLevel: 3 });
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-bear');
    s = goTo(s, 'main1');
    // Sunshower Druid's counter, on your creature and on an opponent's.
    s = castIt(s, put(s, 'P1', 'sunshower-druid', 'hand'), { G: 1 }, { targets: toCard(bear) });
    expect(countersOf(s.cards[bear]!, '+1/+1')).toBe(2);
    s = castIt(s, put(s, 'P1', 'sunshower-druid', 'hand'), { G: 1 }, { targets: toCard(theirs) });
    expect(countersOf(s.cards[theirs]!, '+1/+1')).toBe(2);
    // A permanent you control enters with twice its counters (you put them, rule 122.6a).
    const entering = put(s, 'P1', 'test-entering', 'hand');
    s = castIt(s, entering, { U: 1 });
    expect(countersOf(s.cards[entering]!, '+1/+1')).toBe(4);
    // An opponent's counters aren't doubled.
    const theirEntering = put(s, 'P2', 'test-entering', 'hand');
    s = goTo(goTo(s, 'end'), 'main1');
    mana(s, 'P2', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P2', card: theirEntering }).state;
    expect(countersOf(s.cards[theirEntering]!, '+1/+1')).toBe(2);
  });

  it("Innkeeper's Talent level 3 doubles poison counters you give a player", () => {
    let s = game();
    put(s, 'P1', 'innkeepers-talent', 'battlefield', { classLevel: 3 });
    const fynn = put(s, 'P1', 'fynn-the-fangbearer');
    s = fight(s, [{ attacker: fynn, defender: 'P2' }], {}).state;
    // Fynn's "that player gets two poison counters", doubled.
    expect(s.players.P2!.poison).toBe(4);
  });

  it('Keen-Eyed Curator: {1} exiles any card from a graveyard; with four card types among them it is a 7/7 with trample', () => {
    let s = game();
    const curator = put(s, 'P1', 'keen-eyed-curator');
    const cards = [put(s, 'P2', 'forest', 'graveyard'), put(s, 'P2', 'test-bear', 'graveyard'), put(s, 'P1', 'playful-shove', 'graveyard'), put(s, 'P2', 'high-stride', 'graveyard')];
    s = goTo(s, 'main1');
    const exile = (g: GameState, id: string) => {
      mana(g, 'P1', { C: 1 });
      return cast(g, { type: 'ActivateAbility', player: 'P1', card: curator, ability: 0, targets: [card(id)] }).state;
    };
    for (const id of cards.slice(0, 3)) s = exile(s, id);
    expect(cards.slice(0, 3).map((id) => zone(s, id))).toEqual(['exile', 'exile', 'exile']);
    expect([powerOf(s, s.cards[curator]!), hasKeyword(s, s.cards[curator]!, 'Trample')]).toEqual([3, false]);
    s = exile(s, cards[3]!);
    expect([powerOf(s, s.cards[curator]!), toughnessOf(s, s.cards[curator]!), hasKeyword(s, s.cards[curator]!, 'Trample')]).toEqual([7, 7, true]);
    // A new Curator object (it left and came back) has none exiled with it.
    moveCard({ s, ev: [] }, curator, 'hand');
    moveCard({ s, ev: [] }, curator, 'battlefield');
    expect(powerOf(s, s.cards[curator]!)).toBe(3);
  });

  it('Mistbreath Elder: at your upkeep, return another creature you control and get a +1/+1 counter; otherwise you may return the Elder', () => {
    // The game starts in P1's main phase: on to P1's next upkeep (P2's upkeep comes first).
    const yourUpkeep = (g: GameState) => settle(goTo(goTo(settle(goTo(g, 'upkeep')).state, 'end'), 'upkeep')).state;
    let s = game();
    const elder = put(s, 'P1', 'mistbreath-elder');
    const bear = put(s, 'P1', 'test-bear');
    put(s, 'P2', 'test-rat');
    s = yourUpkeep(s);
    expect(s.activePlayer).toBe('P1');
    // Returning one is not optional, and it's one of yours.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'bounce', cards: [bear], min: 1, max: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bear] })).state;
    expect([zone(s, bear), countersOf(s.cards[elder]!, '+1/+1')]).toEqual(['hand', 1]);
    // Alone, it may return itself.
    let t = game();
    const alone = put(t, 'P1', 'mistbreath-elder');
    t = yourUpkeep(t);
    expect(t.pending).toMatchObject({ kind: 'chooseCards', purpose: 'bounce', cards: [alone], min: 0, max: 1 });
    const kept = settle(act(t, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([zone(kept, alone), countersOf(kept.cards[alone]!, '+1/+1')]).toEqual(['battlefield', 0]);
    const back = settle(act(t, { type: 'ChooseCards', player: 'P1', cards: [alone] })).state;
    expect(zone(back, alone)).toBe('hand');
  });
});

describe('BLB8e part 2: card text', () => {
  it('reads as the Oracle text does', () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['for-the-common-good']!)).toBe('Create X tokens that are copies of target token you control. All tokens you control gain indestructible until your next turn. You gain 1 life for each token you control.');
    expect(rulesSummary(d['innkeepers-talent']!)).toBe('At the beginning of combat on your turn, put a +1/+1 counter on target creature you control. Level 2 — Permanents you control with counters on them have ward {1}. Level 3 — If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead.');
    expect(d['innkeepers-talent']!.activated!.map(activatedText)).toEqual(['{G}: it becomes level 2. Activate only as a sorcery', '{3}{G}: it becomes level 3. Activate only as a sorcery']);
    expect(rulesSummary(d['keen-eyed-curator']!)).toBe('3/3 As long as there are four or more card types among cards exiled with this creature, this creature gets +4/+4 and has trample.');
    expect(activatedText(d['keen-eyed-curator']!.activated![0]!)).toBe('{1}: exile target card from a graveyard');
    expect(rulesSummary(d['mistbreath-elder']!)).toBe("2/2 At the beginning of your upkeep, return another creature you control to its owner's hand and if you do, put a +1/+1 counter on this card. Otherwise, you may return this creature to its owner's hand.");
  });
});

describe('BLB8f part 1: multicolor and colorless', () => {
  const pickOnly = (id: string, seen: { ids: string[] }) => (options: Target[][]) => {
    seen.ids = offeredIds(options);
    return toCard(id)(options);
  };

  it('hybrid costs: Pond Prophet ({G/U}{G/U}) is cast with either color and draws a card; Head of the Homestead makes two Rabbits', () => {
    let s = game();
    const prophets = [put(s, 'P1', 'pond-prophet', 'hand'), put(s, 'P1', 'pond-prophet', 'hand'), put(s, 'P1', 'pond-prophet', 'hand')];
    put(s, 'P1', 'island', 'library');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    const before = s.players.P1!.hand.length;
    mana(s, 'P1', { U: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: prophets[0]! }).state;
    expect([zone(s, prophets[0]!), s.players.P1!.hand.length]).toEqual(['battlefield', before]);
    mana(s, 'P1', { G: 1, U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: prophets[1]! }).state;
    expect(zone(s, prophets[1]!)).toBe('battlefield');
    // White mana pays neither half.
    mana(s, 'P1', { W: 2 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: prophets[2]! })).toBeTruthy();
    // {3}{G/W}{G/W}, paid with one of each.
    const head = put(s, 'P1', 'head-of-the-homestead', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: head }).state;
    expect([zone(s, head), tokensOf(s, 'P1', 'rabbit-token-blb').length]).toEqual(['battlefield', 2]);
  });

  it('Moonrise Cleric gains 1 life as it attacks; Seedpod Squire gives target creature you control without flying +1/+1', () => {
    let s = game();
    const cleric = put(s, 'P1', 'moonrise-cleric');
    const squire = put(s, 'P1', 'seedpod-squire');
    const bear = put(s, 'P1', 'test-bear');
    const rat = put(s, 'P1', 'test-rat');
    put(s, 'P2', 'test-bear');
    s = goTo(s, 'main1');
    const seen = { ids: [] as string[] };
    s = fight(s, [{ attacker: cleric, defender: 'P2' }, { attacker: squire, defender: 'P2' }], {}, { targets: pickOnly(bear, seen) }).state;
    // Only your Bear and Rat: the Cleric and the Squire fly, and the other Bear isn't yours.
    expect(seen.ids.slice().sort()).toEqual([bear, rat].sort());
    expect([s.players.P1!.life, s.players.P2!.life, powerOf(s, s.cards[bear]!), toughnessOf(s, s.cards[bear]!)]).toEqual([21, 15, 2, 2]);
    s = goTo(goTo(s, 'end'), 'main1');
    expect(powerOf(s, s.cards[bear]!)).toBe(1);
  });

  it('Tempest Angler ({1}{U/R}{U/R}) gets a +1/+1 counter for each noncreature spell you cast', () => {
    let s = game();
    const angler = put(s, 'P1', 'tempest-angler', 'hand');
    const bow = put(s, 'P1', 'short-bow', 'hand');
    const bear = put(s, 'P1', 'test-bear', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1, U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: angler }).state;
    expect(zone(s, angler)).toBe('battlefield');
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bow }).state;
    expect(plusOnes(s, angler)).toBe(1);
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect(plusOnes(s, angler)).toBe(1);
  });

  it('Cindering Cutthroat enters with a +1/+1 counter only if an opponent lost life this turn; {1}{B/R}: menace until end of turn', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const first = put(s, 'P1', 'cindering-cutthroat', 'hand');
    const second = put(s, 'P1', 'cindering-cutthroat', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: first }).state;
    expect(plusOnes(s, first)).toBe(0);
    s = goTo(fight(s, [{ attacker: bear, defender: 'P2' }]).state, 'main2');
    expect(s.players.P2!.life).toBe(19);
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }).state;
    expect(plusOnes(s, second)).toBe(1);
    expect(hasKeyword(s, s.cards[first]!, 'Menace')).toBe(false);
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: first, ability: 0 }).state;
    expect(hasKeyword(s, s.cards[first]!, 'Menace')).toBe(true);
    s = goTo(goTo(s, 'end'), 'main1');
    expect(hasKeyword(s, s.cards[first]!, 'Menace')).toBe(false);
  });

  it('Plumecreed Mentor: as it or another creature you control with flying enters, a +1/+1 counter on target creature you control without flying', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const frog = put(s, 'P1', 'test-frog');
    put(s, 'P2', 'test-bear');
    const mentor = put(s, 'P1', 'plumecreed-mentor', 'hand');
    const cleric = put(s, 'P1', 'moonrise-cleric', 'hand');
    const rat = put(s, 'P1', 'test-rat', 'hand');
    s = goTo(s, 'main1');
    const seen = { ids: [] as string[] };
    mana(s, 'P1', { W: 1, U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mentor }, { targets: pickOnly(bear, seen) }).state;
    expect([seen.ids.slice().sort(), plusOnes(s, bear)]).toEqual([[bear, frog].sort(), 1]);
    mana(s, 'P1', { W: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cleric }, { targets: toCard(bear) }).state;
    expect(plusOnes(s, bear)).toBe(2);
    // A creature without flying doesn't trigger it.
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rat }).state;
    expect([plusOnes(s, bear), plusOnes(s, rat), s.stack.length]).toEqual([2, 0, 0]);
  });

  it('Burrowguard Mentor: its power and toughness are each the number of creatures you control', () => {
    const s = game();
    const mentor = put(s, 'P1', 'burrowguard-mentor');
    const pt = () => [powerOf(s, s.cards[mentor]!), toughnessOf(s, s.cards[mentor]!)];
    expect(pt()).toEqual([1, 1]);
    put(s, 'P1', 'test-bear');
    put(s, 'P1', 'test-rat');
    put(s, 'P2', 'test-bear');
    expect(pt()).toEqual([3, 3]);
    expect(hasKeyword(s, s.cards[mentor]!, 'Trample')).toBe(true);
  });

  it('Starseer Mentor: at your end step, if you gained or lost life, target opponent loses 3 life unless they sacrifice a nonland permanent or discard', () => {
    let s = game();
    put(s, 'P1', 'starseer-mentor');
    s = goTo(s, 'end');
    expect([s.pending.kind, s.players.P2!.life]).toEqual(['priority', 20]);
    let t = game();
    put(t, 'P1', 'starseer-mentor');
    const bear = put(t, 'P2', 'test-bear');
    t = eatFood(t);
    t = goTo(t, 'end');
    expect(t.pending).toMatchObject({ kind: 'chooseOption', player: 'P2', forResolution: 'punisher', options: ['Sacrifice a nonland permanent', 'Lose 3 life'] });
    t = settle(act(t, { type: 'ChooseOption', player: 'P2', option: 'Lose 3 life' })).state;
    expect([t.players.P2!.life, zone(t, bear)]).toEqual([17, 'battlefield']);
  });

  it('Lilysplash Mentor: {1}{G}{U}, sorcery speed: exile another creature you control and return it with a +1/+1 counter', () => {
    let s = game();
    const mentor = put(s, 'P1', 'lilysplash-mentor');
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { counters: 2 });
    put(s, 'P2', 'test-bear');
    s = goTo(s, 'main1');
    mana(s, 'P1', { G: 1, U: 1, C: 1 });
    // Another creature you control: not itself, not the opponent's.
    const offered = getLegalActions(s).flatMap((a) => (a.type === 'ActivateAbility' && a.card === mentor ? offeredIds([a.targets ?? []]) : []));
    expect(offered).toEqual([bear]);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: mentor, ability: 0, targets: [card(bear)] }).state;
    // A new object: its old counters are gone, and it gets one.
    expect([zone(s, bear), plusOnes(s, bear), s.cards[bear]!.summoningSick]).toEqual(['battlefield', 1, true]);
    s = goTo(s, 'beginCombat');
    mana(s, 'P1', { G: 1, U: 1, C: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: mentor, ability: 0, targets: [card(bear)] })).toBeTruthy();
  });

  it('Fireglass Mentor: at your second main phase, if an opponent lost life, exile the top two cards and choose one to play this turn', () => {
    let s = game();
    put(s, 'P1', 'fireglass-mentor');
    const spell = put(s, 'P1', 'test-rat', 'library');
    const land = put(s, 'P1', 'island', 'library');
    // Nobody lost life: nothing happens.
    let t = goTo(structuredClone(s), 'main2');
    expect([choosing(t), zone(t, land), zone(t, spell)]).toEqual([undefined, 'library', 'library']);
    const bear = put(s, 'P1', 'test-bear');
    s = goTo(fight(s, [{ attacker: bear, defender: 'P2' }]).state, 'main2');
    expect(choosing(s)).toMatchObject({ purpose: 'playOneExiled', min: 1, max: 1 });
    expect(choosing(s)!.cards.slice().sort()).toEqual([land, spell].sort());
    expect([zone(s, land), zone(s, spell)]).toEqual(['exile', 'exile']);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [land] })).state;
    mana(s, 'P1', { U: 1 });
    const actions = getLegalActions(s);
    expect(actions.some((a) => a.type === 'PlayLand' && a.card === land)).toBe(true);
    expect(actions.some((a) => a.type === 'CastSpell' && a.card === spell)).toBe(false);
    // Not after this turn.
    t = goTo(goTo(goTo(goTo(s, 'end'), 'main1'), 'end'), 'main1');
    expect([t.activePlayer, zone(t, land), getLegalActions(t).some((a) => a.type === 'PlayLand' && a.card === land)]).toEqual(['P1', 'exile', false]);
  });

  it('Dreamdew Entrancer: tap up to one target creature with three stun counters; draw two if you control it', () => {
    let s = game();
    const theirs = put(s, 'P2', 'test-bear');
    const mine = put(s, 'P1', 'test-rat');
    for (let i = 0; i < 4; i++) put(s, 'P1', 'island', 'library');
    const first = put(s, 'P1', 'dreamdew-entrancer', 'hand');
    const second = put(s, 'P1', 'dreamdew-entrancer', 'hand');
    s = goTo(s, 'main1');
    const hand = s.players.P1!.hand.length;
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: first }, { targets: toCard(theirs) }).state;
    expect([s.cards[theirs]!.tapped, countersOf(s.cards[theirs]!, 'stun'), s.players.P1!.hand.length]).toEqual([true, 3, hand - 1]);
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second }, { targets: toCard(mine) }).state;
    expect([s.cards[mine]!.tapped, countersOf(s.cards[mine]!, 'stun'), s.players.P1!.hand.length]).toEqual([true, 3, hand]);
  });

  it('Finneas, Ace Archer: attacking puts a +1/+1 counter on each other token or Rabbit you control, then draws if their total power is 10 or more', () => {
    let s = game();
    const finneas = put(s, 'P1', 'finneas-ace-archer');
    const token = put(s, 'P1', 'test-bear', 'battlefield', { isToken: true });
    const rabbit = put(s, 'P1', 'test-rabbit');
    const rat = put(s, 'P1', 'test-rat');
    const theirs = put(s, 'P2', 'test-rabbit');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    const hand = s.players.P1!.hand.length;
    // 2 + 2 + 2 + 1 = 7 power: no card.
    s = fight(s, [{ attacker: finneas, defender: 'P2' }]).state;
    expect([plusOnes(s, token), plusOnes(s, rabbit), plusOnes(s, rat), plusOnes(s, finneas), plusOnes(s, theirs), s.players.P1!.hand.length]).toEqual([1, 1, 0, 0, 0, hand]);
    let t = game();
    const archer = put(t, 'P1', 'finneas-ace-archer');
    put(t, 'P1', 'test-rabbit');
    put(t, 'P1', 'test-rat', 'battlefield', { counters: 6 });
    put(t, 'P1', 'island', 'library');
    t = goTo(t, 'main1');
    const before = t.players.P1!.hand.length;
    // 2 + 2 + 7 = 11 power: a card.
    t = fight(t, [{ attacker: archer, defender: 'P2' }]).state;
    expect(t.players.P1!.hand.length).toBe(before + 1);
  });

  it('Lunar Convocation: 1 life from each opponent if you gained life; a Bat if you gained and lost life; {1}{B}, pay 2 life: draw', () => {
    let s = game();
    put(s, 'P1', 'lunar-convocation');
    s = goTo(eatFood(s), 'end');
    expect([s.players.P2!.life, tokensOf(s, 'P1', 'bat-token-blb').length]).toEqual([19, 0]);
    let t = game();
    const convocation = put(t, 'P1', 'lunar-convocation');
    put(t, 'P1', 'island', 'library');
    t = goTo(t, 'main1');
    const hand = t.players.P1!.hand.length;
    mana(t, 'P1', { B: 1, C: 1 });
    t = cast(t, { type: 'ActivateAbility', player: 'P1', card: convocation, ability: 0 }).state;
    expect([t.players.P1!.life, t.players.P1!.hand.length]).toEqual([18, hand + 1]);
    t = goTo(eatFood(t), 'end');
    const bats = tokensOf(t, 'P1', 'bat-token-blb');
    expect([t.players.P2!.life, bats.length]).toEqual([19, 1]);
    expect([powerOf(t, t.cards[bats[0]!]!), hasKeyword(t, t.cards[bats[0]!]!, 'Flying'), colorsOf(currentDefinition(t, t.cards[bats[0]!]!))]).toEqual([1, true, ['B']]);
    // Only lost life: nothing.
    let u = game();
    const other = put(u, 'P1', 'lunar-convocation');
    put(u, 'P1', 'island', 'library');
    u = goTo(u, 'main1');
    mana(u, 'P1', { B: 1, C: 1 });
    u = goTo(cast(u, { type: 'ActivateAbility', player: 'P1', card: other, ability: 0 }).state, 'end');
    expect([u.players.P2!.life, tokensOf(u, 'P1', 'bat-token-blb').length]).toEqual([20, 0]);
  });

  it('Mabel, Heir to Cragflame: other Mice get +1/+1; Cragflame, a legendary Equipment token: +1/+1, vigilance, trample and haste, equip {2}', () => {
    let s = game();
    const mouse = put(s, 'P1', 'test-mouse');
    const bear = put(s, 'P1', 'test-bear');
    const mabel = put(s, 'P1', 'mabel-heir-to-cragflame', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1, W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mabel }).state;
    expect([powerOf(s, s.cards[mouse]!), powerOf(s, s.cards[bear]!), powerOf(s, s.cards[mabel]!)]).toEqual([2, 1, 3]);
    const cragflame = tokensOf(s, 'P1', 'cragflame-token')[0]!;
    expect(currentDefinition(s, s.cards[cragflame]!).supertypes).toEqual(['Legendary']);
    mana(s, 'P1', { C: 2 });
    const equip = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === cragflame)!;
    s = cast(s, { ...equip, targets: [card(bear)] } as Action).state;
    const b = s.cards[bear]!;
    expect([powerOf(s, b), toughnessOf(s, b), hasKeyword(s, b, 'Vigilance'), hasKeyword(s, b, 'Trample'), hasKeyword(s, b, 'Haste')]).toEqual([2, 2, true, true, true]);
  });

  it('Short Bow: equip {1}; equipped creature gets +1/+1 and has reach and vigilance', () => {
    let s = game();
    const bow = put(s, 'P1', 'short-bow');
    const bear = put(s, 'P1', 'test-bear');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 1 });
    const equip = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === bow)!;
    s = cast(s, { ...equip, targets: [card(bear)] } as Action).state;
    const b = s.cards[bear]!;
    expect([s.cards[bow]!.attachedTo, powerOf(s, b), toughnessOf(s, b), hasKeyword(s, b, 'Reach'), hasKeyword(s, b, 'Vigilance')]).toEqual([bear, 2, 2, true, true]);
  });

  it('Fountainport Bell: you may put a basic land card from your library on top; {1}, sacrifice it: draw a card', () => {
    let s = game();
    const bell = put(s, 'P1', 'fountainport-bell', 'hand');
    const city = put(s, 'P1', 'three-tree-city', 'library');
    const basic = put(s, 'P1', 'island', 'library');
    const bear = put(s, 'P1', 'test-bear', 'library');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: bell }));
    while (s.pending.kind === 'decide') s = untilAsked(act(s, { type: 'Decide', player: 'P1', accept: true }));
    expect(choosing(s)).toMatchObject({ purpose: 'search' });
    // Basic land cards only (the deck's own basics too).
    const offered = choosing(s)!.cards;
    expect([offered.includes(basic), offered.includes(city), offered.includes(bear)]).toEqual([true, false, false]);
    expect(offered.every((id) => currentDefinition(s, s.cards[id]!).supertypes?.includes('Basic'))).toBe(true);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [basic] })).state;
    expect(s.players.P1!.library[0]).toBe(basic);
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: bell, ability: 0 }).state;
    expect([zone(s, bell), zone(s, basic)]).toEqual(['graveyard', 'hand']);
  });

  it('Barkform Harvester: {2}: put target card from your graveyard on the bottom of your library', () => {
    let s = game();
    const harvester = put(s, 'P1', 'barkform-harvester');
    const mine = put(s, 'P1', 'test-bear', 'graveyard');
    put(s, 'P2', 'test-bear', 'graveyard');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 2 });
    const offered = getLegalActions(s).flatMap((a) => (a.type === 'ActivateAbility' && a.card === harvester ? offeredIds([a.targets ?? []]) : []));
    expect(offered).toEqual([mine]);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: harvester, ability: 0, targets: [card(mine)] }).state;
    expect([zone(s, mine), s.players.P1!.library.at(-1)]).toEqual(['library', mine]);
  });

  it('Three Tree Mascot: {1}: add one mana of any color, once each turn, tapped or not', () => {
    let s = game();
    const mascot = put(s, 'P1', 'three-tree-mascot', 'battlefield', { tapped: true, summoningSick: true });
    s = goTo(s, 'main1');
    expect(manaWays(s, mascot)).toEqual([]);
    mana(s, 'P1', { C: 1 });
    expect(manaWays(s, mascot).map((a) => a.mana).sort()).toEqual(['B', 'G', 'R', 'U', 'W']);
    s = act(s, manaWays(s, mascot).find((a) => a.mana === 'R')!);
    expect([s.players.P1!.manaPool.R, s.players.P1!.manaPool.C]).toEqual([1, 0]);
    // Only once each turn.
    mana(s, 'P1', { C: 1 });
    expect(manaWays(s, mascot)).toEqual([]);
    expect(rejected(s, { type: 'ActivateManaAbility', player: 'P1', card: mascot, mana: 'G', output: 4, payWith: 0 })).toBeTruthy();
    // The computer can use it to fix its colors: tap an Island, pay {1}, get {R}.
    const t = game();
    const island = put(t, 'P1', 'island');
    const other = put(t, 'P1', 'three-tree-mascot');
    expect(planTaps(t, 'P1', '{R}', {})?.map((tap) => [tap.card, tap.mana])).toEqual([[island, 'U'], [other, 'R']]);
  });
});

describe('BLB8f part 1: card text', () => {
  it('reads as the Oracle text does', () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['plumecreed-mentor']!)).toBe('2/3 Flying. Whenever this creature or another creature you control with flying enters, put a +1/+1 counter on target creature you control without flying.');
    expect(rulesSummary(d['burrowguard-mentor']!)).toBe("*/* This creature's power and toughness are each equal to the number of creatures you control. Trample.");
    expect(activatedText(d['lilysplash-mentor']!.activated![0]!)).toBe("{1}{G}{U}: exile another target creature you control, then return it to the battlefield under its owner's control with a +1/+1 counter on it. Activate only as a sorcery");
    expect(rulesSummary(d['fireglass-mentor']!)).toBe('2/1 At the beginning of your second main phase, if an opponent lost life this turn, exile the top two cards of your library. Choose one of them. Until end of turn, you may play that card.');
    expect(rulesSummary(d['dreamdew-entrancer']!)).toBe('3/4 Reach. When this enters, tap up to one target creature and put 3 stun counters on it and if you control that creature, draw 2 cards.');
    expect(rulesSummary(d['finneas-ace-archer']!)).toBe("2/2 Reach, vigilance. When this attacks, put a +1/+1 counter on each other creature you control that's a token or a Rabbit and if creatures you control have total power 10 or greater, draw a card.");
    expect(rulesSummary(d['lunar-convocation']!)).toBe('At the beginning of your end step, if you gained life this turn, each opponent loses 1 life. At the beginning of your end step, if you gained and lost life this turn, create a bat token.');
    expect(rulesSummary(d['fountainport-bell']!)).toBe('When this enters, you may search your library for a basic land card, reveal it, then shuffle and put that card on top.');
    expect(rulesSummary(d['starseer-mentor']!)).toBe('3/5 Flying, vigilance. At the beginning of your end step, if you gained or lost life this turn, target opponent loses 3 life unless they sacrifice a nonland permanent of their choice or discard a card.');
    expect(rulesSummary(d['short-bow']!)).toBe('Equipped creature gets +1/+1 and has reach and vigilance. Equip {1}.');
    expect(rulesSummary(d['cragflame-token']!)).toBe('Equipped creature gets +1/+1 and has vigilance, trample, and haste. Equip {2}.');
  });
});

describe('BLB8f part 2: multicolor and colorless', () => {
  const token = (s: GameState, pid = 'P1', defId = 'rabbit-token-blb', extra: Partial<GameState['cards'][string]> = {}) => put(s, pid, defId, 'battlefield', { isToken: true, ...extra });
  const pickOnly = (id: string, seen: { ids: string[] }) => (options: Target[][]) => {
    seen.ids = offeredIds(options);
    return toCard(id)(options);
  };
  const toPlayer = (pid: string) => (options: Target[][]) => options.find((o) => o[0]?.kind === 'player' && o[0].player === pid)!;
  type Activate = Extract<Action, { type: 'ActivateAbility' }>;
  const isCreature = (s: GameState, id: string) => currentDefinition(s, s.cards[id]!).types.includes('creature');

  it('Baylen: tap two untapped tokens you control (summoning-sick ones too) for one mana of any color, without tapping Baylen', () => {
    let s = game();
    const baylen = put(s, 'P1', 'baylen-the-haymaker');
    const rabbits = [token(s), token(s), token(s, 'P1', 'rabbit-token-blb', { summoningSick: true })];
    const bear = put(s, 'P1', 'test-bear');
    s = goTo(s, 'main1');
    const ways = manaWays(s, baylen);
    expect(ways.map((a) => a.mana).sort()).toEqual(['B', 'G', 'R', 'U', 'W']);
    expect([ways[0]!.costCards?.length, ways[0]!.costPool?.slice().sort()]).toEqual([2, rabbits.slice().sort()]);
    // Two tokens: not the Bear, and not just one token.
    expect(rejected(s, { ...ways[0]!, costCards: [rabbits[0]!, bear] })).toBeTruthy();
    expect(rejected(s, { ...ways[0]!, costCards: [rabbits[0]!] })).toBeTruthy();
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: baylen, mana: 'G', costCards: [rabbits[1]!, rabbits[2]!] });
    expect([s.players.P1!.manaPool.G, s.cards[rabbits[1]!]!.tapped, s.cards[rabbits[2]!]!.tapped, s.cards[baylen]!.tapped]).toEqual([1, true, true, false]);
    // One untapped token left: no more mana, and the computer never taps tokens for it on its own.
    expect(manaWays(s, baylen)).toHaveLength(0);
    expect(planTaps(s, 'P1', parseManaCost('{W}'))).toBeNull();
  });

  it('Baylen: tap three tokens to draw a card; tap four to put three +1/+1 counters on it, and it gains trample until end of turn', () => {
    let s = game();
    const baylen = put(s, 'P1', 'baylen-the-haymaker');
    const t = Array.from({ length: 7 }, () => token(s));
    put(s, 'P1', 'test-bear');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: baylen, ability: 0, targets: [], costCards: t.slice(0, 3) }).state;
    expect([s.players.P1!.hand.length, t.slice(0, 3).every((k) => s.cards[k]!.tapped)]).toEqual([hand + 1, true]);
    // A tapped token can't be tapped again.
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: baylen, ability: 1, targets: [], costCards: [t[0]!, t[3]!, t[4]!, t[5]!] })).toBeTruthy();
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: baylen, ability: 1, targets: [], costCards: t.slice(3, 7) }).state;
    expect([plusOnes(s, baylen), hasKeyword(s, s.cards[baylen]!, 'Trample'), powerOf(s, s.cards[baylen]!)]).toEqual([3, true, 7]);
    s = goTo(goTo(s, 'end'), 'main1');
    expect([plusOnes(s, baylen), hasKeyword(s, s.cards[baylen]!, 'Trample')]).toEqual([3, false]);
  });

  it('Tangle Tumbler: {3}, {T} puts a +1/+1 counter on target creature even the turn it arrives; tapping two tokens makes it an artifact creature with vigilance until end of turn', () => {
    let s = game();
    const fresh = put(s, 'P1', 'tangle-tumbler', 'battlefield', { summoningSick: true });
    const tumbler = put(s, 'P1', 'tangle-tumbler');
    const bear = put(s, 'P1', 'test-bear');
    const t = [token(s), token(s)];
    s = goTo(s, 'main1');
    // Not a creature, so summoning sickness doesn't stop its {T} ability.
    mana(s, 'P1', { C: 3 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: fresh, ability: 0, targets: [{ kind: 'card', card: bear }] }).state;
    expect([plusOnes(s, bear), s.cards[fresh]!.tapped, isCreature(s, tumbler)]).toEqual([1, true, false]);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: tumbler, ability: 1, targets: [], costCards: t }).state;
    expect([isCreature(s, tumbler), powerOf(s, s.cards[tumbler]!), t.every((k) => s.cards[k]!.tapped)]).toEqual([true, 6, true]);
    s = fight(s, [{ attacker: tumbler, defender: 'P2' }]).state;
    expect([s.players.P2!.life, s.cards[tumbler]!.tapped]).toEqual([14, false]);
    s = goTo(goTo(s, 'end'), 'main1');
    expect(isCreature(s, tumbler)).toBe(false);
  });

  it('Heirloom Epic: {4}, {T}: draw a card, tapping untapped creatures you control (summoning-sick ones too) rather than paying {1} each; only as a sorcery', () => {
    let s = game();
    const epic = put(s, 'P1', 'heirloom-epic');
    const mine = [put(s, 'P1', 'test-bear'), put(s, 'P1', 'test-bear', 'battlefield', { summoningSick: true }), put(s, 'P1', 'test-rat'), put(s, 'P1', 'test-frog'), put(s, 'P1', 'test-bird')];
    const theirs = put(s, 'P2', 'test-bear');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 2 });
    // With {2} floating: two, three or four creatures (any of the five) make up the rest.
    const ways = getLegalActions(s).filter((a): a is Activate => a.type === 'ActivateAbility' && a.card === epic);
    expect(ways.map((a) => a.costCards?.length ?? 0).sort()).toEqual([2, 3, 4]);
    expect(ways.every((a) => a.costPool?.slice().sort().join() === mine.slice().sort().join())).toBe(true);
    const base: Activate = { type: 'ActivateAbility', player: 'P1', card: epic, ability: 0, targets: [] };
    // At most one creature for each of the four mana, and only creatures you control.
    expect(rejected(s, { ...base, costCards: mine })).toBeTruthy();
    expect(rejected(s, { ...base, costCards: [theirs, mine[0]!] })).toBeTruthy();
    const hand = s.players.P1!.hand.length;
    s = cast(s, { ...base, costCards: [mine[1]!, mine[3]!] }).state;
    expect([s.players.P1!.hand.length, s.cards[epic]!.tapped, s.cards[mine[1]!]!.tapped, s.cards[mine[3]!]!.tapped, s.cards[mine[0]!]!.tapped, s.players.P1!.manaPool.C]).toEqual([hand + 1, true, true, true, false, 0]);
    // Only as a sorcery: not during combat.
    const other = put(s, 'P1', 'heirloom-epic');
    s = goTo(s, 'declareAttackers');
    expect(rejected(s, { ...base, card: other, costCards: [mine[0]!, mine[2]!, mine[4]!, mine[1]!] })).toBeTruthy();
  });

  it('Heirloom Epic and Baylen online: any creatures or tokens from the pool map back to the real ones', () => {
    const s = game();
    const epic = put(s, 'P1', 'heirloom-epic');
    const baylen = put(s, 'P1', 'baylen-the-haymaker');
    const t = [token(s), token(s), token(s)];
    // Five creatures (Baylen, three Rabbits, a Bear): more than the four Heirloom Epic can tap.
    put(s, 'P1', 'test-bear');
    let n = 0;
    const book = new AliasBook(() => `a${n++}`);
    const ready = goTo(s, 'main1');
    const update = playerUpdate(ready, 'P1', book);
    const tap = update.legal.find((a): a is ManaTap => a.type === 'ActivateManaAbility' && a.costPool !== undefined)!;
    const draw = update.legal.find((a): a is Activate => a.type === 'ActivateAbility' && a.costPool !== undefined && a.costCards?.length === 4)!;
    expect([...tap.costPool!, ...draw.costPool!].some((id) => t.includes(id))).toBe(false);
    const chosen = resolveAction({ ...tap, costCards: [tap.costPool![2]!, tap.costPool![0]!] }, book) as ManaTap;
    expect([chosen.card, chosen.costCards?.slice().sort()]).toEqual([baylen, [t[0]!, t[2]!].sort()]);
    expect(applyAction(ready, chosen).ok).toBe(true);
    const activated = resolveAction(draw, book) as Activate;
    expect([activated.card, activated.costCards?.length]).toEqual([epic, 4]);
    expect(applyAction(ready, activated).ok).toBe(true);
  });

  it('Gev: other creatures you control enter with a +1/+1 counter for each opponent who lost life this turn; a Lizard spell deals 1 damage to target opponent', () => {
    let s = game(3);
    const gev = put(s, 'P1', 'gev-scaled-scorch');
    const lizards = [put(s, 'P1', 'test-lizard', 'hand'), put(s, 'P1', 'test-lizard', 'hand')];
    const bear = put(s, 'P1', 'test-bear', 'hand');
    s = goTo(s, 'main1');
    // Your own life loss doesn't count.
    s.players.P1!.life = 19;
    s.players.P1!.lifeLostThisTurn = 1;
    // The Lizard's trigger resolves first: P2 has lost life as it enters.
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lizards[0]! }, { targets: toPlayer('P2') }).state;
    expect([s.players.P2!.life, s.players.P3!.life, plusOnes(s, lizards[0]!)]).toEqual([19, 20, 1]);
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lizards[1]! }, { targets: toPlayer('P3') }).state;
    expect([s.players.P3!.life, plusOnes(s, lizards[1]!)]).toEqual([19, 2]);
    // Not a Lizard: no damage, but two opponents have lost life.
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect([s.players.P2!.life, s.players.P3!.life, plusOnes(s, bear), plusOnes(s, gev)]).toEqual([19, 19, 2, 0]);
    // Ward—Pay 2 life.
    expect(wardInstances(s, s.cards[gev]!)).toContainEqual(expect.objectContaining({ life: 2 }));
  });

  it('Kastral: once when one or more Birds you control deal combat damage to a player, you may put a Bird creature card from your hand or graveyard onto the battlefield with a finality counter', () => {
    let s = game();
    const kastral = put(s, 'P1', 'kastral-the-windcrested');
    const bird = put(s, 'P1', 'test-bird');
    const inHand = put(s, 'P1', 'test-bird', 'hand');
    const inYard = put(s, 'P1', 'test-bird', 'graveyard');
    put(s, 'P1', 'test-bear', 'hand');
    put(s, 'P1', 'test-bear', 'graveyard');
    s = goTo(s, 'main1');
    s = fight(s, [{ attacker: kastral, defender: 'P2' }, { attacker: bird, defender: 'P2' }]).state;
    expect([s.pending.kind, s.players.P2!.life]).toEqual(['chooseModes', 15]);
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [0] })).state;
    expect(choosing(s)?.cards.slice().sort()).toEqual([inHand, inYard].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [inYard] })).state;
    expect([zone(s, inYard), countersOf(s.cards[inYard]!, 'finality'), s.cards[inYard]!.tapped, zone(s, inHand)]).toEqual(['battlefield', 1, false, 'hand']);
    // One trigger for both Birds.
    expect(s.pending.kind).not.toBe('chooseModes');
  });

  it('Kastral: or a +1/+1 counter on each Bird you control, or draw a card', () => {
    let s = game();
    const kastral = put(s, 'P1', 'kastral-the-windcrested');
    const bird = put(s, 'P1', 'test-bird');
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-bird');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    s = fight(s, [{ attacker: kastral, defender: 'P2' }]).state;
    s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [1] })).state;
    expect([plusOnes(s, kastral), plusOnes(s, bird), plusOnes(s, bear), plusOnes(s, theirs)]).toEqual([1, 1, 0, 0]);
    let t = game();
    const k2 = put(t, 'P1', 'kastral-the-windcrested');
    put(t, 'P1', 'island', 'library');
    t = goTo(t, 'main1');
    const hand = t.players.P1!.hand.length;
    t = fight(t, [{ attacker: k2, defender: 'P2' }]).state;
    t = settle(act(t, { type: 'ChooseModes', player: 'P1', modes: [2] })).state;
    expect(t.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Zoraline: as it enters you may pay {W}{B} and 2 life; when you do, return a nonland permanent card with mana value 3 or less from your graveyard with a finality counter', () => {
    let s = game();
    const zoraline = put(s, 'P1', 'zoraline-cosmos-caller', 'hand');
    const bear = put(s, 'P1', 'test-bear', 'graveyard');
    const frog = put(s, 'P1', 'test-frog', 'graveyard');
    put(s, 'P1', 'vren-the-relentless', 'graveyard');
    put(s, 'P1', 'plains', 'graveyard');
    put(s, 'P2', 'test-rat', 'graveyard');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 1, W: 2, B: 2 });
    const seen = { ids: [] as string[] };
    s = cast(s, { type: 'CastSpell', player: 'P1', card: zoraline }, { targets: pickOnly(bear, seen) }).state;
    // Not the land, the four-mana Vren, or the opponent's card.
    expect(seen.ids.slice().sort()).toEqual([bear, frog].sort());
    expect([zone(s, zoraline), zone(s, bear), countersOf(s.cards[bear]!, 'finality'), s.players.P1!.life, s.players.P1!.manaPool.W, s.players.P1!.manaPool.B]).toEqual(['battlefield', 'battlefield', 1, 18, 0, 0]);
  });

  it('Zoraline: whenever a Bat you control attacks, you gain 1 life; declining the payment as it attacks returns nothing', () => {
    let s = game();
    const zoraline = put(s, 'P1', 'zoraline-cosmos-caller');
    const bat = token(s, 'P1', 'bat-token-blb');
    const bear = put(s, 'P1', 'test-bear');
    const dead = put(s, 'P1', 'test-bear', 'graveyard');
    s = goTo(s, 'main1');
    mana(s, 'P1', { W: 1, B: 1 });
    s = fight(s, [{ attacker: zoraline, defender: 'P2' }, { attacker: bat, defender: 'P2' }, { attacker: bear, defender: 'P2' }], {}, { accept: false }).state;
    // Two Bats attacked (Zoraline is one); the Bear isn't one.
    expect([s.players.P1!.life, zone(s, dead), s.players.P2!.life]).toEqual([22, 'graveyard', 15]);
  });

  it('Clement: as it or another creature you control enters, return up to one target creature you control with lesser mana value; Frogs you control tap for {G} or {U} to cast creature spells', () => {
    let s = game();
    const clement = put(s, 'P1', 'clement-the-worrywort', 'hand');
    const bear = put(s, 'P1', 'test-bear');
    const rat = put(s, 'P1', 'test-rat');
    put(s, 'P1', 'baylen-the-haymaker');
    put(s, 'P2', 'test-bear');
    const frog = put(s, 'P1', 'test-frog');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 1, G: 1, U: 1 });
    const seen = { ids: [] as string[] };
    s = cast(s, { type: 'CastSpell', player: 'P1', card: clement }, { targets: pickOnly(bear, seen) }).state;
    // Mana value less than Clement's 3: not Baylen (3) or the opponent's Bear.
    expect(seen.ids.slice().sort()).toEqual([bear, rat, frog].sort());
    expect([zone(s, bear), zone(s, clement)]).toEqual(['hand', 'battlefield']);
    // The Frog (and Clement, a Frog too) taps for creature-spell mana.
    expect(manaWays(s, frog).filter((a) => a.grantedBy === clement).map((a) => a.mana).sort()).toEqual(['G', 'U']);
    expect(planTaps(s, 'P1', parseManaCost('{U}'), { forCreatureSpell: true })?.map((tap) => tap.card)).toContain(frog);
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: frog, mana: 'U', grantedBy: clement });
    expect([s.players.P1!.restrictedMana?.creatureSpell?.U, s.players.P1!.manaPool.U]).toEqual([1, 0]);
    const bow = put(s, 'P1', 'short-bow', 'hand');
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: bow })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }, { targets: (options) => options.find((o) => o.length === 0) ?? options[0]! }).state;
    expect([zone(s, bear), s.players.P1!.restrictedMana?.creatureSpell?.U ?? 0]).toEqual(['battlefield', 0]);
  });

  it('Helga: a creature spell with mana value 4 or greater draws, gains 1 life and grows her; she taps for X mana of one color (X is her power) for those spells or creature spells with {X}', () => {
    let s = game();
    const helga = put(s, 'P1', 'helga-skittish-seer');
    const vren = put(s, 'P1', 'vren-the-relentless', 'hand');
    const bear = put(s, 'P1', 'test-bear', 'hand');
    put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    expect(manaWays(s, helga).map((a) => a.mana).sort()).toEqual(['B', 'G', 'R', 'U', 'W']);
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: helga, mana: 'U' });
    expect([s.players.P1!.restrictedMana?.bigOrXCreatureSpell?.U, s.players.P1!.manaPool.U]).toEqual([1, 0]);
    // Not for a one-mana creature.
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: bear })).toBeTruthy();
    mana(s, 'P1', { C: 2, B: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: vren }).state;
    expect([zone(s, vren), s.players.P1!.life, plusOnes(s, helga), s.players.P1!.hand.length]).toEqual(['battlefield', 21, 1, hand]);
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect([zone(s, bear), s.players.P1!.life, plusOnes(s, helga)]).toEqual(['battlefield', 21, 1]);
    // Power 3: three mana of one color.
    const big = put(s, 'P1', 'helga-skittish-seer', 'battlefield', { counters: 2 });
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: big, mana: 'G' });
    expect(s.players.P1!.restrictedMana?.bigOrXCreatureSpell?.G).toBe(3);
  });

  it("Vren: an opponent's creature that would die is exiled instead; at each end step, create a Rat for each creature exiled under your opponents' control this turn (tokens too)", () => {
    let s = game();
    const vren = put(s, 'P1', 'vren-the-relentless');
    const mine = put(s, 'P1', 'test-bear');
    const blocker = put(s, 'P2', 'test-bear');
    const fish = token(s, 'P2', 'fish-token-blb');
    s = goTo(s, 'main1');
    s = fight(s, [{ attacker: vren, defender: 'P2' }, { attacker: mine, defender: 'P2' }], { P2: [{ blocker, attacker: vren }, { blocker: fish, attacker: mine }] }).state;
    // Your own Bear still goes to your graveyard.
    // The Fish token was exiled, then ceased to exist.
    expect([zone(s, blocker), zone(s, mine), zone(s, fish)]).toEqual(['exile', 'graveyard', 'void']);
    s = goTo(s, 'end');
    s = settle(s).state;
    const rats = tokensOf(s, 'P1', 'rat-token-vren');
    // Two Rats, each +1/+1 for each other Rat: the other token and Vren.
    expect([rats.length, ...rats.map((id) => powerOf(s, s.cards[id]!)), toughnessOf(s, s.cards[rats[0]!]!)]).toEqual([2, 3, 3, 3]);
    // The count starts again each turn: nothing at the next end step.
    s = settle(goTo(goTo(s, 'main1'), 'end')).state;
    expect(tokensOf(s, 'P1', 'rat-token-vren')).toHaveLength(2);
  });
});

describe('BLB8f part 2: card text', () => {
  it('reads as the Oracle text does', () => {
    const d = newGame().cardDefs;
    expect(activatedText(d['baylen-the-haymaker']!.activated![1]!)).toBe('tap four untapped tokens you control: put 3 +1/+1 counters on this card and this card gains trample until end of turn');
    expect(activatedText(d['tangle-tumbler']!.activated![1]!)).toBe('tap two untapped tokens you control: this Vehicle becomes an artifact creature until end of turn');
    expect(activatedText(d['heirloom-epic']!.activated![0]!)).toBe("{4}, {T}: draw a card. For each mana in this ability's activation cost, you may tap an untapped creature you control rather than pay that mana. Activate only as a sorcery");
    expect(rulesSummary(d['gev-scaled-scorch']!)).toBe('3/2 Other creatures you control enter with an additional +1/+1 counter on them for each opponent who lost life this turn. Whenever you cast a Lizard spell, deal 1 damage to target opponent. Ward—Pay 2 life.');
    expect(rulesSummary(d['zoraline-cosmos-caller']!)).toBe('3/3 Flying, vigilance. Whenever this or another Bat creature you control attacks, you gain 1 life. Whenever this enters or attacks, you may pay {W}{B} and 2 life. When you do, return target nonland permanent card with mana value 3 or less from your graveyard to the battlefield with a finality counter on it.');
    expect(rulesSummary(d['clement-the-worrywort']!)).toBe('3/3 Vigilance. Frog creatures you control have "{T}: Add {G} or {U}. Spend this mana only to cast a creature spell". Whenever this creature or another creature you control enters, return up to one target creature you control with lesser mana value to its owner\'s hand.');
    expect(rulesSummary(d['helga-skittish-seer']!)).toBe('1/3 Whenever you cast a creature spell with mana value 4 or greater, draw a card and you gain 1 life and put a +1/+1 counter on this card.');
    expect(rulesSummary(d['vren-the-relentless']!)).toBe("3/4 If a creature an opponent controls would die, exile it instead. At the beginning of each end step, create X (the number of creatures exiled under your opponents' control this turn) rat tokens. Ward {2}.");
    expect(rulesSummary(d['kastral-the-windcrested']!)).toContain('you may put a Bird creature card from your hand or graveyard onto the battlefield with a finality counter on it');
  });
});

describe('BLB8f part 3: the last multicolor cards', () => {
  type Cast = Extract<Action, { type: 'CastSpell' }>;
  const spell = (id: string, type: 'instant' | 'sorcery'): CardDefinition => ({ id, name: id, types: [type], manaCost: '{U}', colorIdentity: [], effects: [{ effect: 'DrawCards', amount: 1, target: 'You' }] });
  /** A game with plain draw-a-card instants and sorceries and a 1/1 Otter. */
  const spells = (players = 2) => {
    const s = game(players);
    s.cardDefs = { ...s.cardDefs, 'test-instant': spell('test-instant', 'instant'), 'test-sorcery': spell('test-sorcery', 'sorcery'), 'test-otter': critter('Otter') };
    return s;
  };
  const castsOf = (s: GameState, id: string) => getLegalActions(s).filter((a): a is Cast => a.type === 'CastSpell' && a.card === id);
  const otters = (s: GameState) => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.defId === 'test-otter' && c.controller === 'P1');

  it("Alania: the first instant and the first sorcery you cast this turn: you may have target opponent draw a card; if you do, copy that spell", () => {
    let s = spells();
    put(s, 'P1', 'alania-divergent-storm');
    const [i1, i2, so] = [put(s, 'P1', 'test-instant', 'hand'), put(s, 'P1', 'test-instant', 'hand'), put(s, 'P1', 'test-sorcery', 'hand')];
    s = goTo(s, 'main1');
    const [mine, theirs] = [s.players.P1!.hand.length, s.players.P2!.hand.length];
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: i1 }).state;
    // The opponent drew; the copy and the instant each drew a card.
    expect([s.players.P2!.hand.length, s.players.P1!.hand.length]).toEqual([theirs + 1, mine - 1 + 2]);
    // The second instant this turn: no trigger.
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: i2 }).state;
    expect([s.players.P2!.hand.length, s.players.P1!.hand.length]).toEqual([theirs + 1, mine - 2 + 3]);
    // The first sorcery: copied too.
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: so }).state;
    expect([s.players.P2!.hand.length, s.players.P1!.hand.length]).toEqual([theirs + 2, mine - 3 + 5]);
  });

  it('Alania: declining the draw copies nothing; a creature spell that is no Otter never triggers it', () => {
    let s = spells();
    put(s, 'P1', 'alania-divergent-storm');
    const instant = put(s, 'P1', 'test-instant', 'hand');
    const bear = put(s, 'P1', 'test-bear', 'hand');
    s = goTo(s, 'main1');
    const [mine, theirs] = [s.players.P1!.hand.length, s.players.P2!.hand.length];
    mana(s, 'P1', { U: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    expect(s.stack).toHaveLength(0);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: instant }, { accept: false }).state;
    expect([s.players.P2!.hand.length, s.players.P1!.hand.length]).toEqual([theirs, mine - 2 + 1]);
  });

  it('Alania: the first Otter spell other than Alania is copied (the copy becomes a token); Alania itself doesn’t count, an earlier Otter does', () => {
    let s = spells();
    const alania = put(s, 'P1', 'alania-divergent-storm', 'hand');
    const [o1, o2] = [put(s, 'P1', 'test-otter', 'hand'), put(s, 'P1', 'test-otter', 'hand')];
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 3, U: 1, R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: alania }).state;
    expect(zone(s, alania)).toBe('battlefield');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: o1 }).state;
    expect([otters(s).length, otters(s).filter((c) => c.isToken).length]).toEqual([2, 1]);
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: o2 }).state;
    expect(otters(s)).toHaveLength(3);
    // Another game: an Otter cast before Alania was already the first.
    let t = spells();
    const [early, later] = [put(t, 'P1', 'test-otter', 'hand'), put(t, 'P1', 'test-otter', 'hand')];
    const a2 = put(t, 'P1', 'alania-divergent-storm', 'hand');
    t = goTo(t, 'main1');
    mana(t, 'P1', { U: 2, C: 3, R: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: early }).state;
    mana(t, 'P1', { U: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: a2 }).state;
    mana(t, 'P1', { U: 1 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: later }).state;
    expect(otters(t)).toHaveLength(2);
    expect(t.players.P1!.spellKindsThisTurn?.map((e) => e.subtypes.includes('Otter'))).toEqual([true, true, true]);
  });

  it('Glarb: you see the top card of your library; you may play a land or cast a spell with mana value 4 or greater from there, not a smaller spell; {T}: surveil 2', () => {
    let s = game();
    const glarb = put(s, 'P1', 'glarb-calamitys-augur');
    const vren = put(s, 'P1', 'vren-the-relentless', 'library');
    s = goTo(s, 'main1');
    // Glarb's controller sees the top card; the opponent doesn't.
    expect([visibleLibraryTop(s, 'P1'), visibleLibraryTop(s, 'P2')]).toEqual([vren, undefined]);
    mana(s, 'P1', { C: 2, U: 1, B: 1 });
    expect(castsOf(s, vren).length).toBeGreaterThan(0);
    s = cast(s, castsOf(s, vren)[0]!).state;
    expect(zone(s, vren)).toBe('battlefield');
    const bear = put(s, 'P1', 'test-bear', 'library');
    mana(s, 'P1', { U: 1 });
    expect(castsOf(s, bear)).toHaveLength(0);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: bear })).toBeTruthy();
    const forest = put(s, 'P1', 'forest', 'library');
    s = act(s, { type: 'PlayLand', player: 'P1', card: forest });
    expect(zone(s, forest)).toBe('battlefield');
    // {T}: surveil 2 (Glarb isn't summoning sick here).
    const top = s.players.P1!.library.slice(0, 2);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: glarb, ability: 0, targets: [] }, { surveilToGraveyard: true }).state;
    expect([s.cards[glarb]!.tapped, top.every((k) => zone(s, k) === 'graveyard')]).toEqual([true, true]);
  });

  it('Hugs: as it enters, exile the top X cards of your library; you may play them until the end of your next turn; you may play an additional land on each of your turns', () => {
    let s = game();
    const hugs = put(s, 'P1', 'hugs-grisly-guardian', 'hand');
    const vren = put(s, 'P1', 'vren-the-relentless', 'library');
    const forest = put(s, 'P1', 'forest', 'library');
    const lands = [put(s, 'P1', 'mountain', 'hand'), put(s, 'P1', 'mountain', 'hand')];
    s = goTo(s, 'main1');
    // Two lands in one turn.
    s = act(s, { type: 'PlayLand', player: 'P1', card: lands[0]! });
    mana(s, 'P1', { C: 2, R: 2, G: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: hugs, x: 2 }).state;
    expect([zone(s, hugs), zone(s, forest), zone(s, vren)]).toEqual(['battlefield', 'exile', 'exile']);
    s = act(s, { type: 'PlayLand', player: 'P1', card: lands[1]! });
    expect(rejected(s, { type: 'PlayLand', player: 'P1', card: forest })).toBeTruthy();
    // Next turn (P2's), then P1's own turn: Vren and the Forest can still be played.
    s = goTo(goTo(s, 'end'), 'main1');
    expect(s.activePlayer).toBe('P2');
    s = goTo(goTo(s, 'end'), 'main1');
    expect(s.activePlayer).toBe('P1');
    s = act(s, { type: 'PlayLand', player: 'P1', card: forest });
    mana(s, 'P1', { C: 2, U: 1, B: 1 });
    expect(castsOf(s, vren).length).toBeGreaterThan(0);
    // After that turn ends, not any more.
    s = goTo(goTo(s, 'end'), 'main1');
    s = goTo(goTo(s, 'end'), 'main1');
    mana(s, 'P1', { C: 2, U: 1, B: 1 });
    expect(castsOf(s, vren)).toHaveLength(0);
  });

  it('The Infamous Cruelclaw: combat damage to a player exiles cards until a nonland card; you may cast it by discarding a card rather than paying its mana cost', () => {
    let s = game();
    const claw = put(s, 'P1', 'the-infamous-cruelclaw');
    const vren = put(s, 'P1', 'vren-the-relentless', 'library');
    const passed = [put(s, 'P1', 'forest', 'library'), put(s, 'P1', 'forest', 'library')];
    const hand = [put(s, 'P1', 'test-bear', 'hand'), put(s, 'P1', 'mountain', 'hand')];
    s = goTo(s, 'main1');
    s = fight(s, [{ attacker: claw, defender: 'P2' }]).state;
    expect([zone(s, vren), ...passed.map((k) => zone(s, k)), s.players.P2!.life]).toEqual(['exile', 'exile', 'exile', 17]);
    // One way for each card in hand, with no mana needed.
    const ways = castsOf(s, vren);
    expect(ways.map((a) => a.costCards).sort()).toEqual(hand.map((k) => [k]).sort());
    expect(rejected(s, { ...ways[0]!, costCards: [] })).toBeTruthy();
    s = cast(s, { ...ways[0]!, costCards: [hand[1]!] }).state;
    expect([zone(s, vren), zone(s, hand[1]!), zone(s, hand[0]!), ...passed.map((k) => zone(s, k))]).toEqual(['battlefield', 'graveyard', 'hand', 'exile', 'exile']);
  });

  it('The Infamous Cruelclaw: with no card in hand it can’t be cast, and the chance passes; online the discard maps back to the real card', () => {
    let s = game();
    const claw = put(s, 'P1', 'the-infamous-cruelclaw');
    const vren = put(s, 'P1', 'vren-the-relentless', 'library');
    s = goTo(s, 'main1');
    s = fight(s, [{ attacker: claw, defender: 'P2' }]).state;
    expect(castsOf(s, vren)).toHaveLength(0);
    let t = game();
    const claw2 = put(t, 'P1', 'the-infamous-cruelclaw');
    const v2 = put(t, 'P1', 'vren-the-relentless', 'library');
    const keep = put(t, 'P1', 'test-bear', 'hand');
    t = goTo(t, 'main1');
    t = fight(t, [{ attacker: claw2, defender: 'P2' }]).state;
    let n = 0;
    const book = new AliasBook(() => `a${n++}`);
    const offered = playerUpdate(t, 'P1', book).legal.find((a): a is Cast => a.type === 'CastSpell' && !!a.costCards?.length)!;
    expect(offered.costCards?.[0]).not.toBe(keep);
    const real = resolveAction(offered, book) as Cast;
    expect([real.card, real.costCards]).toEqual([v2, [keep]]);
    expect(applyAction(t, real).ok).toBe(true);
    // Passing instead: the card stays in exile.
    t = act(t, { type: 'PassPriority', player: 'P1' });
    expect([zone(t, v2), castsOf(t, v2)]).toEqual(['exile', []]);
  });

  it('Ral: a noncreature spell adds a loyalty counter; +1 makes a 1/1 Otter with prowess; −3 draws three, then you discard two', () => {
    let s = spells();
    const ral = put(s, 'P1', 'ral-crackling-wit', 'battlefield', { namedCounters: { loyalty: 4 } });
    put(s, 'P1', 'test-instant', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: s.players.P1!.hand.find((k) => s.cards[k]!.defId === 'test-instant')! }).state;
    expect(countersOf(s.cards[ral]!, 'loyalty')).toBe(5);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ral, ability: 0, targets: [] }).state;
    const otter = tokensOf(s, 'P1', 'otter-token-blb');
    expect([otter.length, countersOf(s.cards[ral]!, 'loyalty'), hasKeyword(s, s.cards[otter[0]!]!, 'Prowess'), colorsOf(currentDefinition(s, s.cards[otter[0]!]!)).sort()]).toEqual([1, 6, true, ['R', 'U']]);
    // Next turn: −3.
    s = goTo(goTo(goTo(goTo(s, 'end'), 'main1'), 'end'), 'main1');
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ral, ability: 1, targets: [] }).state;
    expect([choosing(s)?.purpose, choosing(s)?.min, countersOf(s.cards[ral]!, 'loyalty')]).toEqual(['discard', 2, 3]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: s.players.P1!.hand.slice(0, 2) })).state;
    expect(s.players.P1!.hand.length).toBe(hand + 3 - 2);
  });

  it('Ral: −10 draws three and gives you an emblem: instant and sorcery spells you cast have storm', () => {
    let s = spells(3);
    const ral = put(s, 'P1', 'ral-crackling-wit', 'battlefield', { namedCounters: { loyalty: 10 } });
    const [a, b] = [put(s, 'P1', 'test-sorcery', 'hand'), put(s, 'P1', 'test-instant', 'hand')];
    const bear = put(s, 'P1', 'test-bear', 'hand');
    s = goTo(s, 'main1');
    const before = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ral, ability: 2, targets: [] }).state;
    expect([s.players.P1!.hand.length, zone(s, ral), s.emblemStatics?.map((e) => e.controller)]).toEqual([before + 3, 'graveyard', ['P1']]);
    // The first spell this turn: no copies. A creature spell isn't copied; the third spell has two copies.
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: a }).state;
    const afterFirst = s.players.P1!.hand.length;
    expect(afterFirst).toBe(before + 3 - 1 + 1);
    mana(s, 'P1', { U: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bear }).state;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: b }).state;
    expect(s.players.P1!.hand.length).toBe(afterFirst - 2 + 3);
    // Not for an opponent's spells.
    expect(s.emblemStatics?.every((e) => e.controller === 'P1')).toBe(true);
  });
});

describe('BLB8f part 3: card text', () => {
  it('reads as the Oracle text does', () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['alania-divergent-storm']!)).toBe("3/5 Whenever you cast a spell, if it's the first instant spell, the first sorcery spell, or the first Otter spell other than this creature you've cast this turn, you may have target opponent draw a card. If you do, copy that spell. You may choose new targets for the copy.");
    expect(rulesSummary(d['glarb-calamitys-augur']!)).toBe('2/4 Deathtouch. You may look at the top card of your library any time. You may play lands and cast spells with mana value 4 or greater from the top of your library.');
    expect(activatedText(d['glarb-calamitys-augur']!.activated![0]!)).toBe('{T}: surveil 2');
    expect(rulesSummary(d['hugs-grisly-guardian']!)).toBe('5/5 Trample. You may play an additional land on each of your turns. When this enters, exile the top X cards of your library; until the end of your next turn, you may play them.');
    expect(rulesSummary(d['the-infamous-cruelclaw']!)).toBe('3/3 Menace. When this deals combat damage to a player, exile cards from the top of your library until you exile a nonland card. You may cast that card by discarding a card rather than paying its mana cost.');
    expect(rulesSummary(d['ral-crackling-wit']!)).toBe('Whenever you cast a noncreature spell, put a loyalty counter on this card.');
    expect(activatedText(d['ral-crackling-wit']!.activated![2]!)).toBe('−10: draw 3 cards and you get an emblem with "Instant and sorcery spells you cast have storm."');
  });
});

describe('BLB9: the Special Guests', () => {
  const stats = (s: GameState, id: string) => [powerOf(s, s.cards[id]!), toughnessOf(s, s.cards[id]!)];
  const discarding = (s: GameState) => (s.pending.kind === 'chooseCards' && s.pending.purpose === 'discard' ? s.pending : undefined);
  /** A Rat and a Bear with "{B}: You gain 1 life", for Secluded Courtyard's "activate an ability of a creature source of the chosen type". */
  const healer = (subtype: string): CardDefinition => ({ id: `test-${subtype.toLowerCase()}-healer`, name: `Test ${subtype} Healer`, types: ['creature'], subtypes: [subtype], manaCost: '{B}', power: 1, toughness: 1, colorIdentity: [], activated: [{ cost: { mana: '{B}' }, effects: [{ effect: 'GainLife', amount: 1, target: 'You' }] }] });
  const withHealers = (s: GameState) => {
    s.cardDefs = { ...s.cardDefs, ...Object.fromEntries([healer('Rat'), healer('Bear')].map((d) => [d.id, d])) };
    return s;
  };

  it("Ledger Shredder connives whenever a player casts their second spell each turn, an opponent's included", () => {
    let s = game();
    const shredder = put(s, 'P1', 'ledger-shredder');
    s = { ...s, activePlayer: 'P2', pending: { kind: 'priority', player: 'P2', passes: 0 } };
    const a = put(s, 'P2', 'playful-shove', 'hand');
    const b = put(s, 'P2', 'playful-shove', 'hand');
    mana(s, 'P2', { R: 2, C: 2 });
    const bear = put(s, 'P1', 'test-bear', 'hand');
    const hand = s.players.P1!.hand.length;
    // Their first spell: nothing.
    s = settle(act(s, { type: 'CastSpell', player: 'P2', card: a, targets: [player('P1')] })).state;
    expect(discarding(s)).toBeUndefined();
    expect(s.players.P1!.hand.length).toBe(hand);
    // Their second: P1 draws, then discards; a nonland card puts a +1/+1 counter on it.
    s = settle(act(s, { type: 'CastSpell', player: 'P2', card: b, targets: [player('P1')] })).state;
    expect(discarding(s)).toMatchObject({ player: 'P1' });
    expect(s.players.P1!.hand.length).toBe(hand + 1);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bear] })).state;
    expect(zone(s, bear)).toBe('graveyard');
    expect(plusOnes(s, shredder)).toBe(1);
    expect(stats(s, shredder)).toEqual([2, 4]);
  });

  it('Ledger Shredder: a land discarded puts no counter on it, and one that left still connives (its controller draws and discards)', () => {
    let s = game();
    const shredder = put(s, 'P1', 'ledger-shredder');
    s = goTo(s, 'main1');
    const [a, b, c] = [0, 1, 2].map(() => put(s, 'P1', 'playful-shove', 'hand'));
    mana(s, 'P1', { R: 3, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: a!, targets: [player('P2')] }).state;
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: b!, targets: [player('P2')] })).state;
    const land = discarding(s)!.cards.find((id) => s.cards[id]!.defId === 'island')!;
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [land] })).state;
    expect(zone(s, land)).toBe('graveyard');
    expect(plusOnes(s, shredder)).toBe(0);
    // Next turn's second spell, with the Shredder gone before its ability resolves.
    let t = game();
    const gone = put(t, 'P1', 'ledger-shredder');
    t = goTo(t, 'main1');
    const [d, e] = [0, 1].map(() => put(t, 'P1', 'playful-shove', 'hand'));
    const bear = put(t, 'P1', 'test-bear', 'hand');
    mana(t, 'P1', { R: 2, C: 2 });
    t = cast(t, { type: 'CastSpell', player: 'P1', card: d!, targets: [player('P2')] }).state;
    t = act(t, { type: 'CastSpell', player: 'P1', card: e!, targets: [player('P2')] });
    expect(t.stack.some((i) => i.kind === 'ability' && i.source === gone)).toBe(true);
    moveCard({ s: t, ev: [] }, gone, 'graveyard');
    t = settle(t).state;
    expect(discarding(t)).toMatchObject({ player: 'P1' });
    t = settle(act(t, { type: 'ChooseCards', player: 'P1', cards: [bear] })).state;
    expect(zone(t, bear)).toBe('graveyard');
    expect(countersOf(t.cards[gone]!, '+1/+1')).toBe(0);
    void c;
  });

  it('Rat Colony gets +1/+0 for each other Rat you control; Relentless Rats +1/+1 for each other Relentless Rats on the battlefield', () => {
    const s = game();
    const colony = put(s, 'P1', 'rat-colony');
    put(s, 'P1', 'rat-colony');
    put(s, 'P1', 'test-rat');
    put(s, 'P1', 'test-changeling');
    put(s, 'P1', 'test-bear');
    put(s, 'P2', 'test-rat');
    // The other Colony, the Rat and the changeling; not the Bear or the opponent's Rat.
    expect(stats(s, colony)).toEqual([5, 1]);
    const rats = put(s, 'P1', 'relentless-rats');
    expect(stats(s, rats)).toEqual([2, 2]);
    // An opponent's Relentless Rats counts too ("on the battlefield"); the Colony counts only its own controller's.
    put(s, 'P2', 'relentless-rats');
    put(s, 'P1', 'relentless-rats');
    expect(stats(s, rats)).toEqual([4, 4]);
    expect(stats(s, colony)).toEqual([7, 1]);
  });

  it('a deck can have any number of Rat Colony and Relentless Rats, but not of other cards', () => {
    const d = game().cardDefs;
    expect(validateDeck([...Array(30).fill('rat-colony'), ...Array(30).fill('relentless-rats')], d, CONSTRUCTED_DUEL)).toEqual([]);
    expect(validateDeck([...Array(5).fill('ledger-shredder'), ...Array(55).fill('island')], d, CONSTRUCTED_DUEL)).not.toEqual([]);
  });

  it('Kindred Charge: a hasty token copy of each creature you control of the chosen type, exiled at the next end step', () => {
    let s = game();
    const charge = put(s, 'P1', 'kindred-charge', 'hand');
    const originals = [put(s, 'P1', 'test-rat'), put(s, 'P1', 'rat-colony'), put(s, 'P1', 'test-changeling')];
    put(s, 'P1', 'test-bear');
    put(s, 'P2', 'test-rat');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 2, C: 4 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: charge, targets: [] })).state;
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', forResolution: 'creatureType' });
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'Rat' })).state;
    const tokens = s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken);
    // The Rat, Rat Colony and the changeling; not the Bear or the opponent's Rat.
    expect(tokens.map((id) => currentDefinition(s, s.cards[id]!).name).sort()).toEqual(['Rat Colony', 'Test Changeling', 'Test Rat']);
    expect(tokens.every((id) => hasKeyword(s, s.cards[id]!, 'Haste'))).toBe(true);
    s = goTo(s, 'end');
    s = settle(s).state;
    expect(tokens.every((id) => s.cards[id]!.zone !== 'battlefield')).toBe(true);
    expect(originals.every((id) => zone(s, id) === 'battlefield')).toBe(true);
  });

  it('Sylvan Tutor: search for a creature card, reveal it, then shuffle and put it on top', () => {
    let s = game();
    const tutor = put(s, 'P1', 'sylvan-tutor', 'hand');
    const bear = put(s, 'P1', 'test-bear', 'library');
    put(s, 'P1', 'three-tree-city', 'library');
    s = goTo(s, 'main1');
    mana(s, 'P1', { G: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: tutor, targets: [] }));
    expect(choosing(s)).toMatchObject({ purpose: 'search' });
    expect(choosing(s)!.cards).toEqual([bear]);
    const r = actWithEvents(s, { type: 'ChooseCards', player: 'P1', cards: [bear] });
    s = settle(r.state).state;
    expect(s.players.P1!.library[0]).toBe(bear);
    expect(r.events.some((e) => e.type === 'CardRevealed' && e.card === bear && !e.lookedAt)).toBe(true);
  });

  it("Toski can't be countered", () => {
    let s = game();
    const toski = put(s, 'P1', 'toski-bearer-of-secrets', 'hand');
    const cs = put(s, 'P2', 'counterspell', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { G: 1, C: 3 });
    mana(s, 'P2', { U: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: toski, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'CastSpell', player: 'P2', card: cs, targets: [card(toski)] });
    s = settle(s).state;
    expect(zone(s, toski)).toBe('battlefield');
    expect(zone(s, cs)).toBe('graveyard');
    expect(hasKeyword(s, s.cards[toski]!, 'Indestructible')).toBe(true);
  });

  it('Toski attacks each combat if able, and you draw a card whenever a creature you control deals combat damage to a player', () => {
    let s = game();
    const toski = put(s, 'P1', 'toski-bearer-of-secrets');
    const bear = put(s, 'P1', 'test-bear');
    const at = goTo(s, 'declareAttackers');
    expect(rejected(at, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bear, defender: 'P2' }] })).toMatch(/required to attack/);
    expect(rejected(at, { type: 'DeclareAttackers', player: 'P1', attacks: [] })).toMatch(/required to attack/);
    const hand = s.players.P1!.hand.length;
    s = fight(s, [{ attacker: toski, defender: 'P2' }, { attacker: bear, defender: 'P2' }]).state;
    expect(s.players.P2!.life).toBe(18);
    expect(s.players.P1!.hand.length).toBe(hand + 2);
    // Tapped, it can't attack, so it isn't required to.
    let t = game();
    const tk = put(t, 'P1', 'toski-bearer-of-secrets');
    t = goTo(t, 'declareAttackers');
    t.cards[tk]!.tapped = true;
    expect(() => act(t, { type: 'DeclareAttackers', player: 'P1', attacks: [] })).not.toThrow();
  });

  it('Frogmite costs {1} less for each artifact you control', () => {
    let s = game();
    const frog = put(s, 'P1', 'frogmite', 'hand');
    put(s, 'P1', 'frogmite');
    put(s, 'P1', 'sword-of-fire-and-ice');
    put(s, 'P2', 'sword-of-fire-and-ice');
    s = goTo(s, 'main1');
    // Two artifacts of its controller's: {2}. The opponent's Sword doesn't count.
    mana(s, 'P1', { C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: frog, targets: [] })).toBeTruthy();
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: frog, targets: [] }).state;
    expect(zone(s, frog)).toBe('battlefield');
    expect(s.players.P1!.manaPool.C).toBe(0);
  });

  it('Sword of Fire and Ice: +2/+2 and protection from red and from blue; combat damage to a player: 2 damage to any target and you draw a card', () => {
    let s = game();
    const sword = put(s, 'P1', 'sword-of-fire-and-ice');
    const bear = put(s, 'P1', 'test-bear');
    const frog = put(s, 'P2', 'test-frog');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 2 });
    const equip = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === sword && JSON.stringify(a.targets) === JSON.stringify([card(bear)]))!;
    s = cast(s, equip).state;
    expect(s.cards[sword]!.attachedTo).toBe(bear);
    expect(stats(s, bear)).toEqual([3, 3]);
    expect(['ProtectionFromRed', 'ProtectionFromBlue'].every((k) => hasKeyword(s, s.cards[bear]!, k as 'ProtectionFromRed'))).toBe(true);
    const hand = s.players.P1!.hand.length;
    s = fight(s, [{ attacker: bear, defender: 'P2' }], {}, { targets: (options) => options.find((o) => o[0]?.kind === 'card' && o[0].card === frog)! }).state;
    expect(s.players.P2!.life).toBe(17);
    expect(zone(s, frog)).not.toBe('battlefield');
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Secluded Courtyard: choose a creature type as it enters; {C}, or any color only for creature spells of that type', () => {
    let s = game();
    const yard = put(s, 'P1', 'secluded-courtyard', 'hand');
    s = goTo(s, 'main1');
    s = act(s, { type: 'PlayLand', player: 'P1', card: yard });
    // Any creature type, not only those on cards in play (none is a Rat yet).
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1' });
    const options = (s.pending as { options: string[] }).options;
    expect(options.length).toBeGreaterThan(300);
    expect(['Rat', 'Otter', 'Squirrel', 'Advisor'].every((t) => options.includes(t))).toBe(true);
    expect(options).toEqual([...options].sort());
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'Rat' });
    expect(s.cards[yard]!.chosenOption).toBe('Rat');
    const ways = manaWays(s, yard);
    expect(ways.map((a) => [a.mana, a.output])).toEqual([['C', undefined], ['W', 0], ['U', 1], ['B', 2], ['R', 3], ['G', 4]]);
    s = act(s, ways.find((a) => a.output === 1)!);
    expect(s.players.P1!.restrictedMana?.['creatureType:Rat']?.U).toBe(1);
    expect(s.players.P1!.manaPool.U).toBe(0);
    // A Frog can't spend it; a Rat can, and so can a changeling (every creature type).
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: put(s, 'P1', 'test-frog', 'hand') })).toBeTruthy();
    const rat = put(s, 'P1', 'test-rat', 'hand');
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rat }).state;
    expect(zone(s, rat)).toBe('battlefield');
    expect(s.players.P1!.restrictedMana?.['creatureType:Rat']?.U ?? 0).toBe(0);
    s.cards[yard]!.tapped = false;
    s = act(s, manaWays(s, yard).find((a) => a.output === 1)!);
    const changeling = put(s, 'P1', 'test-changeling', 'hand');
    s = cast(s, { type: 'CastSpell', player: 'P1', card: changeling }).state;
    expect(zone(s, changeling)).toBe('battlefield');
    // A noncreature spell can't spend it either.
    s.cards[yard]!.tapped = false;
    s = act(s, manaWays(s, yard).find((a) => a.output === 0)!);
    const shove = put(s, 'P1', 'playful-shove', 'hand');
    mana(s, 'P1', { R: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: shove, targets: [player('P2')] })).toBeTruthy();
  });

  it("Secluded Courtyard's colored mana pays for abilities of creatures of the chosen type, and not of other creatures", () => {
    let s = withHealers(game());
    const yard = put(s, 'P1', 'secluded-courtyard', 'battlefield', { chosenOption: 'Rat' });
    const rat = put(s, 'P1', 'test-rat-healer');
    const bear = put(s, 'P1', 'test-bear-healer');
    s = goTo(s, 'main1');
    s = act(s, manaWays(s, yard).find((a) => a.mana === 'B')!);
    expect(s.players.P1!.restrictedMana?.['creatureType:Rat']?.B).toBe(1);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: bear, ability: 0 })).toBeTruthy();
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: rat, ability: 0 }).state;
    expect(s.players.P1!.life).toBe(21);
  });

  it("the computer names the creature type most of its own creature cards have as Secluded Courtyard enters", () => {
    let s = game();
    const yard = put(s, 'P1', 'secluded-courtyard', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'test-squirrel', 'library');
    put(s, 'P1', 'test-rat', 'hand');
    put(s, 'P2', 'test-frog');
    put(s, 'P2', 'test-frog');
    s = goTo(s, 'main1');
    s = act(s, { type: 'PlayLand', player: 'P1', card: yard });
    const choice = basicAi(1)(s, getLegalActions(s));
    expect(choice).toMatchObject({ type: 'ChooseOption', option: 'Squirrel' });
  });

  it('the computer pays a Rat spell with Secluded Courtyard colored mana, and never anything else', () => {
    let s = game();
    const yard = put(s, 'P1', 'secluded-courtyard', 'battlefield', { chosenOption: 'Rat' });
    s = goTo(s, 'main1');
    expect(planTaps(s, 'P1', '{U}', { creatureTypes: ['Rat'] })).toEqual([{ card: yard, mana: 'U', output: 1, payWith: 0 }]);
    expect(planTaps(s, 'P1', '{U}', { creatureTypes: ['Frog'] })).toBeNull();
    expect(planTaps(s, 'P1', '{U}', { forCreatureSpell: true })).toBeNull();
    expect(planTaps(s, 'P1', '{1}', {})).toEqual([{ card: yard, mana: 'C' }]);
    const rat = put(s, 'P1', 'test-rat', 'hand');
    const bot = basicAi(1);
    for (let i = 0; i < 10 && s.cards[rat]!.zone === 'hand'; i++) {
      const action = bot(s, getLegalActions(s));
      if (action.type === 'PassPriority' && s.stack.length === 0) break;
      s = settle(act(s, action)).state;
    }
    expect(zone(s, rat)).toBe('battlefield');
    expect(s.cards[yard]!.tapped).toBe(true);
  });
});

describe('BLB9: card text', () => {
  it('reads as the Oracle text does', () => {
    const d = newGame().cardDefs;
    expect(rulesSummary(d['ledger-shredder']!)).toBe('1/3 Flying. Whenever a player casts their second spell each turn, this creature connives.');
    expect(rulesSummary(d['rat-colony']!)).toBe('2/1 This creature gets +1/+0 for each other Rat you control.');
    expect(rulesSummary(d['relentless-rats']!)).toBe('2/2 This creature gets +1/+1 for each other creature on the battlefield named Relentless Rats.');
    expect(rulesSummary(d['kindred-charge']!)).toBe("Choose a creature type. For each creature you control of the chosen type, create a token that's a copy of that creature. Exile those tokens at the beginning of the next end step. Those tokens gain haste.");
    expect(rulesSummary(d['sylvan-tutor']!)).toBe('Search your library for a creature card, reveal it, then shuffle and put that card on top.');
    expect(rulesSummary(d['toski-bearer-of-secrets']!)).toBe('1/1 Indestructible. This creature attacks each combat if able. Whenever this or another creature you control deals combat damage to a player, draw a card.');
    expect(rulesSummary(d['frogmite']!)).toBe('2/2 This spell costs {1} less to cast for each artifact you control.');
    expect(rulesSummary(d['sword-of-fire-and-ice']!)).toBe('Equipped creature gets +2/+2 and has protection from red and protection from blue. Whenever equipped creature deals combat damage to a player, deal 2 damage to any target and draw a card. Equip {2}.');
  });
});
