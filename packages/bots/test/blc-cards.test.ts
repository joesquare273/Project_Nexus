// Bloomburrow Commander (BLC): the four decks' cards, built in groups by mechanic (docs/bloomburrow.md).
//
// Group BLC1: the decks' lands and mana artifacts (Copperline Gorge, Razorverge Thicket, Seachrome Coast, Golgari Rot
// Farm, Gruul Turf, Jungle Hollow, the four Thriving lands, Castle Ardenvale, Raging Ravine, Tainted Wood, Swarmyard,
// Mosswort Bridge, the Boros, Golgari and Gruul Signets, Thran Dynamo, Hedron Archive, Burnished Hart, Bootlegger's
// Stash), with regeneration (rule 701.19) for Swarmyard and "can't be regenerated" on the cards that say it.
import { describe, expect, it } from 'vitest';
import { countersOf, currentDefinition, getLegalActions, manaChoices, powerOf, type Action, type CardDefinition, type GameState, type Target } from '@nexus/engine';
import { basicAi } from '../src/ai.ts';
import { planTaps } from '../src/mana.ts';
import { describe as describeEvent, rulesSummary } from '../src/narrate.ts';
import { moveCard } from '../../engine/src/state.ts';
import { act, actWithEvents, card, cast, fight, goTo, mana, newGame, player, put, rejected, settle } from './kit-helpers.ts';

const zone = (s: GameState, id: string) => s.cards[id]!.zone;
type ManaTap = Extract<Action, { type: 'ActivateManaAbility' }>;
const manaWays = (s: GameState, id: string) => getLegalActions(s).filter((a): a is ManaTap => a.type === 'ActivateManaAbility' && a.card === id);

const creature = (id: string, subtype: string, power: number, toughness = power): CardDefinition => ({ id, name: `Test ${id}`, types: ['creature'], subtypes: [subtype], manaCost: '{G}', power, toughness, colorIdentity: [] });
const TEST_DEFS: CardDefinition[] = [
  creature('test-squirrel', 'Squirrel', 2),
  creature('test-rat', 'Rat', 1),
  creature('test-bear', 'Bear', 2),
  creature('test-wurm', 'Wurm', 10),
  { id: 'test-kill', name: 'Test Kill', types: ['instant'], manaCost: '{B}', colorIdentity: ['B'], effects: [{ effect: 'Destroy', target: 'TargetCreature' }] },
];

function game(players = 2): GameState {
  const s = newGame(players);
  s.cardDefs = { ...s.cardDefs, ...Object.fromEntries(TEST_DEFS.map((d) => [d.id, d])) };
  return s;
}

/** Passes priority until the stack is empty (or something else is asked). */
function resolveAll(s: GameState): GameState {
  for (let i = 0; i < 20 && s.pending.kind === 'priority' && s.stack.length > 0; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
  return s;
}

/** Plays a land from P1's hand and resolves what it triggers. */
function play(s: GameState, defId: string): { s: GameState; land: string } {
  const land = put(s, 'P1', defId, 'hand');
  s = act(s, { type: 'PlayLand', player: 'P1', card: land });
  return { s: resolveAll(s), land };
}

describe('BLC1: lands', () => {
  it('the fast lands enter untapped with two or fewer other lands, tapped with three', () => {
    for (const [id, colors] of [['copperline-gorge', ['R', 'G']], ['razorverge-thicket', ['G', 'W']], ['seachrome-coast', ['W', 'U']]] as const) {
      let s = game();
      put(s, 'P1', 'forest');
      put(s, 'P1', 'forest');
      const early = play(s, id);
      s = early.s;
      expect(s.cards[early.land]!.tapped).toBe(false);
      expect(manaWays(s, early.land).map((a) => a.mana).sort()).toEqual([...colors].sort());
      // A third other land: the next one enters tapped.
      s = game();
      for (let i = 0; i < 3; i++) put(s, 'P1', 'forest');
      const late = play(s, id);
      expect(late.s.cards[late.land]!.tapped).toBe(true);
    }
  });

  it('Golgari Rot Farm and Gruul Turf enter tapped, return a land you control, and tap for two mana', () => {
    for (const [id, a, b] of [['golgari-rot-farm', 'B', 'G'], ['gruul-turf', 'R', 'G']] as const) {
      let s = game();
      const forest = put(s, 'P1', 'forest');
      const r = play(s, id);
      s = r.s;
      expect(s.cards[r.land]!.tapped).toBe(true);
      // "Return a land you control to its owner's hand": the forest or the karoo itself.
      expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1' });
      expect(s.pending.kind === 'chooseCards' && [...s.pending.cards].sort()).toEqual([forest, r.land].sort());
      s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [forest] })).state;
      expect(zone(s, forest)).toBe('hand');
      s.cards[r.land]!.tapped = false;
      const ways = manaWays(s, r.land);
      expect(ways).toHaveLength(1);
      s = act(s, ways[0]!);
      expect(s.players.P1!.manaPool[a]).toBe(1);
      expect(s.players.P1!.manaPool[b]).toBe(1);
    }
  });

  it("an opponent's karoo counts for Exotic Orchard: it could produce {B} and {G}", () => {
    let s = game();
    put(s, 'P2', 'golgari-rot-farm');
    const orchard = put(s, 'P1', 'exotic-orchard');
    s = goTo(s, 'main1');
    expect(manaChoices(s, s.cards[orchard]!)).toEqual(['B', 'G']);
  });

  it('Jungle Hollow enters tapped and you gain 1 life', () => {
    let s = game();
    const r = play(s, 'jungle-hollow');
    s = r.s;
    expect(s.cards[r.land]!.tapped).toBe(true);
    expect(s.players.P1!.life).toBe(21);
    s.cards[r.land]!.tapped = false;
    expect(manaWays(s, r.land).map((a) => a.mana).sort()).toEqual(['B', 'G']);
  });

  it("a Thriving land enters tapped, asks for a color other than its own, and taps for either", () => {
    for (const [id, own] of [['thriving-bluff', 'R'], ['thriving-grove', 'G'], ['thriving-heath', 'W'], ['thriving-isle', 'U']] as const) {
      let s = game();
      const land = put(s, 'P1', id, 'hand');
      s = act(s, { type: 'PlayLand', player: 'P1', card: land });
      expect(s.pending).toMatchObject({ kind: 'chooseColor', player: 'P1', card: land });
      const offered = getLegalActions(s).flatMap((a) => (a.type === 'ChooseColor' ? [a.color] : []));
      expect(offered).toHaveLength(4);
      expect(offered).not.toContain(own);
      expect(rejected(s, { type: 'ChooseColor', player: 'P1', color: own })).toMatch(/Choose one of/);
      const other = offered[0]!;
      s = act(s, { type: 'ChooseColor', player: 'P1', color: other });
      expect(s.cards[land]!.tapped).toBe(true);
      s.cards[land]!.tapped = false;
      expect(manaWays(s, land).map((a) => a.mana).sort()).toEqual([own, other].sort());
    }
  });

  it("the computer names its deck's main other color for Thriving Bluff, never red", () => {
    let s = game();
    for (const id of ['lightning-bolt', 'lightning-bolt', 'lightning-bolt', 'giant-growth']) put(s, 'P1', id, 'hand');
    const land = put(s, 'P1', 'thriving-bluff', 'hand');
    s = act(s, { type: 'PlayLand', player: 'P1', card: land });
    const pick = basicAi(1)(s, getLegalActions(s));
    expect(pick).toMatchObject({ type: 'ChooseColor', color: 'G' });
  });

  it('Castle Ardenvale enters tapped unless you control a Plains, and makes a 1/1 Human for {2}{W}{W}', () => {
    let s = game();
    const tapped = play(s, 'castle-ardenvale');
    expect(tapped.s.cards[tapped.land]!.tapped).toBe(true);
    s = game();
    put(s, 'P1', 'plains');
    const r = play(s, 'castle-ardenvale');
    s = r.s;
    expect(s.cards[r.land]!.tapped).toBe(false);
    expect(manaWays(s, r.land).map((a) => a.mana)).toEqual(['W']);
    mana(s, 'P1', { W: 2, C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: r.land, ability: 0 }).state;
    const humans = s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'human-token-blc');
    expect(humans).toHaveLength(1);
    expect(s.cardDefs['human-token-blc']).toMatchObject({ power: 1, toughness: 1, colors: ['W'], printing: { set: 'tblc', number: '6' } });
    expect(s.cards[r.land]!.tapped).toBe(true);
  });

  it('Raging Ravine becomes a 3/3 red and green Elemental that grows each time it attacks, and stays a land', () => {
    let s = game();
    const ravine = put(s, 'P1', 'raging-ravine');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1, G: 1, C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ravine, ability: 0 }).state;
    const now = currentDefinition(s, s.cards[ravine]!);
    expect(now.types).toEqual(expect.arrayContaining(['land', 'creature']));
    expect(now.subtypes).toContain('Elemental');
    expect([...(now.colors ?? [])].sort()).toEqual(['G', 'R']);
    expect(powerOf(s, s.cards[ravine]!)).toBe(3);
    s = fight(s, [{ attacker: ravine, defender: 'P2' }]).state;
    expect(countersOf(s.cards[ravine]!, '+1/+1')).toBe(1);
    expect(s.players.P2!.life).toBe(16);
    // After the turn it's only a land again, with its counter.
    s = goTo(s, 'main1');
    expect(currentDefinition(s, s.cards[ravine]!).types).toEqual(['land']);
    expect(countersOf(s.cards[ravine]!, '+1/+1')).toBe(1);
  });

  it('Tainted Wood taps for {C}, and for {B} or {G} only while you control a Swamp', () => {
    let s = game();
    const wood = put(s, 'P1', 'tainted-wood');
    s = goTo(s, 'main1');
    expect(manaWays(s, wood).map((a) => a.mana)).toEqual(['C']);
    put(s, 'P1', 'swamp');
    expect(manaWays(s, wood).map((a) => a.mana).sort()).toEqual(['B', 'C', 'G']);
  });

  it('Mosswort Bridge hides a card and plays it for free once your creatures have total power 10 or greater', () => {
    let s = game();
    const bolt = put(s, 'P1', 'lightning-bolt', 'library');
    const r = play(s, 'mosswort-bridge');
    s = r.s;
    expect(s.cards[r.land]!.tapped).toBe(true);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'hideaway' });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bolt] })).state;
    expect(zone(s, bolt)).toBe('exile');
    s.cards[r.land]!.tapped = false;
    // Total power 9: the ability does nothing.
    put(s, 'P1', 'test-squirrel');
    const bears = [0, 1, 2].map(() => put(s, 'P1', 'test-squirrel'));
    void bears;
    put(s, 'P1', 'test-rat');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: r.land, ability: 0 }).state;
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [player('P2')] })).toBeTruthy();
    // Power 10: it does.
    s = game();
    const bolt2 = put(s, 'P1', 'lightning-bolt', 'library');
    const r2 = play(s, 'mosswort-bridge');
    s = settle(act(r2.s, { type: 'ChooseCards', player: 'P1', cards: [bolt2] })).state;
    s.cards[r2.land]!.tapped = false;
    put(s, 'P1', 'test-wurm');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: r2.land, ability: 0 }).state;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt2, targets: [player('P2')] }).state;
    expect(s.players.P2!.life).toBe(17);
  });
});

describe('BLC1: Swarmyard and regeneration', () => {
  /** P1's Swarmyard gives `target` a regeneration shield. */
  function shield(s: GameState, yard: string, target: string): GameState {
    return cast(s, { type: 'ActivateAbility', player: 'P1', card: yard, ability: 0, targets: [card(target)] }).state;
  }
  /** The permanents Swarmyard's ability may target now. */
  const shieldable = (s: GameState, yard: string) =>
    getLegalActions(s).flatMap((a) => (a.type === 'ActivateAbility' && a.card === yard ? (a.targets ?? []).flatMap((t: Target) => (t.kind === 'card' ? [t.card] : [])) : []));

  it('regenerates only an Insect, Rat, Spider, or Squirrel; the shield replaces destruction: tapped, healed, still there', () => {
    let s = game();
    const yard = put(s, 'P1', 'swarmyard');
    const squirrel = put(s, 'P1', 'test-squirrel');
    const rat = put(s, 'P1', 'test-rat');
    const bear = put(s, 'P1', 'test-bear');
    s = goTo(s, 'main1');
    expect(manaWays(s, yard).map((a) => a.mana)).toEqual(['C']);
    const offered = shieldable(s, yard);
    s = shield(s, yard, squirrel);
    expect(offered).toEqual(expect.arrayContaining([squirrel, rat]));
    expect(offered).not.toContain(bear);
    expect(s.cards[squirrel]!.regenerationShields).toBe(1);
    s.cards[squirrel]!.damage = 1;
    const kill = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    const r = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(squirrel)] });
    s = r.state;
    expect(zone(s, squirrel)).toBe('battlefield');
    expect(s.cards[squirrel]!.tapped).toBe(true);
    expect(s.cards[squirrel]!.damage).toBe(0);
    expect(s.cards[squirrel]!.regenerationShields ?? 0).toBe(0);
    const regenerated = r.events.find((e) => e.type === 'Regenerated');
    expect(regenerated).toMatchObject({ card: squirrel });
    expect(describeEvent(s, regenerated!, 'P1')).toContain('regenerates');
    // The shield was used up: the next destruction kills it.
    const kill2 = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill2, targets: [card(squirrel)] }).state;
    expect(zone(s, squirrel)).toBe('graveyard');
  });

  it('lethal damage is replaced too, and a regenerated attacker is removed from combat', () => {
    let s = game();
    const yard = put(s, 'P1', 'swarmyard');
    const squirrel = put(s, 'P1', 'test-squirrel');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: squirrel, defender: 'P2' }] })).state;
    s = shield(s, yard, squirrel);
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [card(squirrel)] }).state;
    expect(zone(s, squirrel)).toBe('battlefield');
    expect(s.cards[squirrel]!.damage).toBe(0);
    expect(s.combat?.attacks.some((a) => a.attacker === squirrel)).toBe(false);
  });

  it("the shield lasts only this turn, and \"can't be regenerated\" ignores it (Putrefy)", () => {
    let s = game();
    const yard = put(s, 'P1', 'swarmyard');
    const squirrel = put(s, 'P1', 'test-squirrel');
    s = goTo(s, 'main1');
    s = shield(s, yard, squirrel);
    // The next turn's upkeep: the shield is gone.
    s = goTo(s, 'upkeep');
    expect(s.cards[squirrel]!.regenerationShields).toBeUndefined();
    s = game();
    const yard2 = put(s, 'P1', 'swarmyard');
    const rat = put(s, 'P1', 'test-rat');
    s = goTo(s, 'main1');
    s = shield(s, yard2, rat);
    const putrefy = put(s, 'P1', 'putrefy', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: putrefy, targets: [card(rat)] }).state;
    expect(zone(s, rat)).toBe('graveyard');
  });

  it('the computer regenerates its Squirrel in answer to a destroy spell', () => {
    let s = game();
    const yard = put(s, 'P2', 'swarmyard');
    const squirrel = put(s, 'P2', 'test-squirrel');
    s = goTo(s, 'main1');
    const kill = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(squirrel)] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P2' });
    const bot = basicAi(1);
    const pick = bot(s, getLegalActions(s));
    expect(pick).toMatchObject({ type: 'ActivateAbility', card: yard });
    s = act(s, pick);
    for (let i = 0; i < 10 && s.stack.length > 0; i++) {
      const who = s.pending.kind === 'priority' ? s.pending.player : 'P2';
      s = act(s, who === 'P2' ? bot(s, getLegalActions(s)) : getLegalActions(s).find((a) => a.type === 'PassPriority') ?? getLegalActions(s)[0]!);
    }
    expect(zone(s, squirrel)).toBe('battlefield');
    expect(s.cards[squirrel]!.tapped).toBe(true);
  });
});

describe('BLC1: mana artifacts', () => {
  it('the Signets turn {1} into two colors', () => {
    for (const [id, a, b] of [['boros-signet', 'R', 'W'], ['golgari-signet', 'B', 'G'], ['gruul-signet', 'R', 'G']] as const) {
      let s = game();
      const signet = put(s, 'P1', id);
      s = goTo(s, 'main1');
      mana(s, 'P1', { C: 1 });
      const ways = manaWays(s, signet);
      expect(ways).toHaveLength(1);
      s = act(s, ways[0]!);
      expect(s.players.P1!.manaPool).toMatchObject({ [a]: 1, [b]: 1, C: 0 });
    }
  });

  it('Thran Dynamo adds {C}{C}{C}; Hedron Archive adds {C}{C} and sacrifices for two cards', () => {
    let s = game();
    const dynamo = put(s, 'P1', 'thran-dynamo');
    const archive = put(s, 'P1', 'hedron-archive');
    s = goTo(s, 'main1');
    s = act(s, manaWays(s, dynamo)[0]!);
    expect(s.players.P1!.manaPool.C).toBe(3);
    s = act(s, manaWays(s, archive)[0]!);
    expect(s.players.P1!.manaPool.C).toBe(5);
    s.cards[archive]!.tapped = false;
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: archive, ability: 0 }).state;
    expect(zone(s, archive)).toBe('graveyard');
    expect(s.players.P1!.hand.length).toBe(hand + 2);
  });

  it('Burnished Hart sacrifices itself for up to two basic lands, tapped', () => {
    let s = game();
    const hart = put(s, 'P1', 'burnished-hart');
    s = goTo(s, 'main1');
    mana(s, 'P1', { C: 3 });
    const lands = s.players.P1!.battlefield.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: hart, ability: 0 }).state;
    expect(zone(s, hart)).toBe('graveyard');
    const fetched = s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'island');
    expect(fetched).toHaveLength(2);
    expect(fetched.every((id) => s.cards[id]!.tapped)).toBe(true);
    expect(s.players.P1!.battlefield.length).toBe(lands - 1 + 2);
  });

  it("Bootlegger's Stash gives your lands \"{T}: Create a Treasure token\", and only while it's on the battlefield", () => {
    let s = game();
    const stash = put(s, 'P1', 'bootleggers-stash');
    const forest = put(s, 'P1', 'forest');
    const theirs = put(s, 'P2', 'forest');
    s = goTo(s, 'main1');
    const treasure: Action = { type: 'ActivateAbility', player: 'P1', card: forest, ability: 0 };
    expect(getLegalActions(s)).toContainEqual(expect.objectContaining(treasure));
    expect(currentDefinition(s, s.cards[theirs]!).activated ?? []).toEqual([]);
    s = cast(s, treasure).state;
    const made = s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'treasure-token-blb');
    expect(made).toHaveLength(1);
    expect(s.cards[forest]!.tapped).toBe(true);
    moveCard({ s, ev: [] } as never, stash, 'graveyard');
    expect(currentDefinition(s, s.cards[forest]!).activated ?? []).toEqual([]);
  });

  it("the computer makes Treasures with its lands only in an end step, when their mana would go unused", () => {
    let s = game();
    put(s, 'P1', 'bootleggers-stash');
    const forest = put(s, 'P1', 'forest');
    s = goTo(s, 'main1');
    const bot = basicAi(1);
    const treasure = (x: Action) => x.type === 'ActivateAbility' && x.card === forest;
    expect(getLegalActions(s).some(treasure)).toBe(true);
    expect(treasure(bot(s, getLegalActions(s)))).toBe(false);
    s = goTo(s, 'end');
    expect(treasure(bot(s, getLegalActions(s)))).toBe(true);
  });

  it('the computer pays with a karoo and a Signet', () => {
    let s = game();
    put(s, 'P1', 'golgari-rot-farm');
    put(s, 'P1', 'golgari-signet');
    s = goTo(s, 'main1');
    expect(planTaps(s, 'P1', { generic: 1, B: 1, G: 1 })).not.toBeNull();
  });
});

describe('BLC1: card text', () => {
  const text = (id: string) => rulesSummary(newGame().cardDefs[id]!);
  it('reads as the cards do', () => {
    expect(text('copperline-gorge')).toBe('This land enters tapped unless you control two or fewer other lands.');
    expect(text('golgari-rot-farm')).toBe("Enters tapped. When this enters, return a land you control to its owner's hand.");
    expect(text('thriving-bluff')).toBe('Enters tapped. As it enters, choose a color other than red.');
    expect(text('castle-ardenvale')).toBe('This land enters tapped unless you control a Plains.');
    expect(text('bootleggers-stash')).toBe('Lands you control have "{T}: create a treasure token".');
    expect(text('putrefy')).toBe("Destroy target artifact or creature. It can't be regenerated.");
    expect(text('winds-of-rath')).toBe("Destroy all creatures. They can't be regenerated.");
  });
});
