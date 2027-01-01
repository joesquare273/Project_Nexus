// Bloomburrow Commander (BLC): the four decks' cards, built in groups by mechanic (docs/bloomburrow.md).
//
// Group BLC1: the decks' lands and mana artifacts (Copperline Gorge, Razorverge Thicket, Seachrome Coast, Golgari Rot
// Farm, Gruul Turf, Jungle Hollow, the four Thriving lands, Castle Ardenvale, Raging Ravine, Tainted Wood, Swarmyard,
// Mosswort Bridge, the Boros, Golgari and Gruul Signets, Thran Dynamo, Hedron Archive, Burnished Hart, Bootlegger's
// Stash), with regeneration (rule 701.19) for Swarmyard and "can't be regenerated" on the cards that say it.
//
// Group BLC2: the decks' creatures and artifact with "enters" and "leaves" abilities (Aether Channeler through Shield
// Broker), with vanishing (rule 702.63), "each player who can't discards" (Plaguecrafter), control for as long as a
// shield counter stays (Shield Broker) and a flicker that returns the card under your control (Restoration Angel).
import { describe, expect, it } from 'vitest';
import { countersOf, currentDefinition, getLegalActions, hasKeyword, manaChoices, powerOf, toughnessOf, type Action, type CardDefinition, type GameState, type Target } from '@nexus/engine';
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
  { id: 'test-shock', name: 'Test Shock', types: ['instant'], manaCost: '{R}', colorIdentity: ['R'], effects: [{ effect: 'DealDamage', amount: 2, target: 'TargetCreature' }] },
  { id: 'test-unwind', name: 'Test Unwind', types: ['instant'], manaCost: '{U}', colorIdentity: ['U'], effects: [{ effect: 'RemoveCounters', counter: 'time', amount: 1, target: 'TargetPermanent', filter: {} }] },
  { id: 'test-shatter', name: 'Test Shatter', types: ['instant'], manaCost: '{R}', colorIdentity: ['R'], effects: [{ effect: 'Destroy', target: 'TargetPermanent', filter: { types: ['artifact'] } }] },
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

// ---- BLC2 ----

const toCard = (id: string) => (options: Target[][]) => options.find((o) => o[0]?.kind === 'card' && o[0].card === id) as never;
const offeredIds = (options: Target[][]) => [...new Set(options.flatMap((o) => o.flatMap((t) => (t.kind === 'card' ? [t.card] : []))))];
const targetOptions = (s: GameState) => getLegalActions(s).filter((a): a is Extract<Action, { type: 'ChooseTargets' }> => a.type === 'ChooseTargets').map((a) => a.targets);
const onField = (s: GameState, id: string) => s.cards[id]?.zone === 'battlefield';
const tokensOf = (s: GameState, pid: string, defId: string) => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === pid && c.defId === defId).map((c) => c.id);
const handSize = (s: GameState, pid = 'P1') => s.players[pid]!.hand.length;

/** Casts a card from P1's hand with this mana and passes until something is asked (or the stack is empty). */
function castAsked(s: GameState, id: string, pool: Parameters<typeof mana>[2], targets?: Target[]): GameState {
  mana(s, 'P1', pool);
  return resolveAll(act(s, { type: 'CastSpell', player: 'P1', card: id, ...(targets ? { targets } : {}) }));
}

/** Casts a card from P1's hand and settles everything, choosing trigger targets with `opts`. */
function castAll(s: GameState, id: string, pool: Parameters<typeof mana>[2], opts: Parameters<typeof settle>[1] = {}): GameState {
  mana(s, 'P1', pool);
  return cast(s, { type: 'CastSpell', player: 'P1', card: id }, opts).state;
}

/** The beginning of this player's next upkeep, its triggers resolved. */
function upkeepOf(s: GameState, pid: string): GameState {
  for (let i = 0; i < 4; i++) {
    s = goTo(s, 'upkeep');
    if (s.activePlayer === pid) return s;
    s = goTo(s, 'draw');
  }
  throw new Error(`no upkeep for ${pid}`);
}

describe('BLC2: enters-the-battlefield creatures', () => {
  it('Aether Channeler: choose one as it enters: a 1/1 white Bird with flying, bounce another nonland permanent, or draw a card', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const forest = put(s, 'P2', 'forest');
    const first = put(s, 'P1', 'aether-channeler', 'hand');
    s = settle(act(castAsked(s, first, { U: 1, C: 2 }), { type: 'ChooseModes', player: 'P1', modes: [0] })).state;
    const [bird] = tokensOf(s, 'P1', 'bird-1-1-token-blc');
    expect([powerOf(s, s.cards[bird!]!), toughnessOf(s, s.cards[bird!]!), hasKeyword(s, s.cards[bird!]!, 'Flying')]).toEqual([1, 1, true]);
    const second = put(s, 'P1', 'aether-channeler', 'hand');
    s = act(castAsked(s, second, { U: 1, C: 2 }), { type: 'ChooseModes', player: 'P1', modes: [1] });
    // "Another target nonland permanent": not itself, not a land.
    const offered = offeredIds(targetOptions(s));
    expect(offered).toContain(bear);
    expect(offered).toContain(first);
    expect(offered).not.toContain(second);
    expect(offered).not.toContain(forest);
    s = settle(s, { targets: toCard(bear) }).state;
    expect(zone(s, bear)).toBe('hand');
    const third = put(s, 'P1', 'aether-channeler', 'hand');
    const before = handSize(s);
    s = settle(act(castAsked(s, third, { U: 1, C: 2 }), { type: 'ChooseModes', player: 'P1', modes: [2] })).state;
    // The Channeler left the hand and a card came in.
    expect(handSize(s)).toBe(before);
    expect(s.players.P1!.cardsDrawnThisTurn).toBe(1);
  });

  it('Blade Splicer makes a 3/3 Phyrexian Golem artifact creature, and Golems you control have first strike', () => {
    let s = game();
    const splicer = put(s, 'P1', 'blade-splicer', 'hand');
    s = castAll(s, splicer, { W: 1, C: 2 });
    const [golem] = tokensOf(s, 'P1', 'phyrexian-golem-token-blc');
    const g = s.cards[golem!]!;
    expect([powerOf(s, g), toughnessOf(s, g), currentDefinition(s, g).types, currentDefinition(s, g).subtypes, hasKeyword(s, g, 'FirstStrike')]).toEqual([3, 3, ['artifact', 'creature'], ['Phyrexian', 'Golem'], true]);
    expect(hasKeyword(s, s.cards[splicer]!, 'FirstStrike')).toBe(false);
    // Without the Splicer, the Golem loses first strike.
    moveCard({ s, ev: [] }, splicer, 'graveyard');
    expect(hasKeyword(s, s.cards[golem!]!, 'FirstStrike')).toBe(false);
  });

  it('Circuit Mender gains 2 life as it enters and draws a card as it leaves', () => {
    let s = game();
    const mender = put(s, 'P1', 'circuit-mender', 'hand');
    s = castAll(s, mender, { C: 3 });
    expect(s.players.P1!.life).toBe(22);
    const before = handSize(s);
    const kill = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(mender)] }).state;
    expect(zone(s, mender)).toBe('graveyard');
    // The kill spell came and went; the Mender drew a card.
    expect(handSize(s)).toBe(before + 1);
  });

  it('Cloudblazer, Inspiring Overseer and Spirited Companion gain life and draw as they enter', () => {
    let s = game();
    const cloud = put(s, 'P1', 'cloudblazer', 'hand');
    const overseer = put(s, 'P1', 'inspiring-overseer', 'hand');
    const dog = put(s, 'P1', 'spirited-companion', 'hand');
    let hand = handSize(s) - 1;
    s = castAll(s, cloud, { W: 1, U: 1, C: 3 });
    expect([s.players.P1!.life, handSize(s)]).toEqual([22, hand + 2]);
    hand = handSize(s) - 1;
    s = castAll(s, overseer, { W: 1, C: 2 });
    expect([s.players.P1!.life, handSize(s)]).toEqual([23, hand + 1]);
    hand = handSize(s) - 1;
    s = castAll(s, dog, { W: 1, C: 1 });
    expect([s.players.P1!.life, handSize(s)]).toEqual([23, hand + 1]);
  });

  it('Sphinx of Enlightenment: target opponent draws a card and you draw three', () => {
    let s = game(3);
    const sphinx = put(s, 'P1', 'sphinx-of-enlightenment', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    s = resolveAll(act(s, { type: 'CastSpell', player: 'P1', card: sphinx }));
    // Either opponent can be the target.
    expect(targetOptions(s).map((o) => o[0])).toEqual(expect.arrayContaining([player('P2'), player('P3')]));
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [player('P3')] });
    s = settle(s).state;
    expect([handSize(s, 'P1'), handSize(s, 'P2'), handSize(s, 'P3')]).toEqual([3, 0, 1]);
  });

  it('Hanged Executioner makes a 1/1 white Spirit with flying and exiles itself to exile target creature', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const ex = put(s, 'P1', 'hanged-executioner', 'hand');
    s = castAll(s, ex, { W: 1, C: 2 });
    const [spirit] = tokensOf(s, 'P1', 'spirit-token-blc');
    expect([powerOf(s, s.cards[spirit!]!), hasKeyword(s, s.cards[spirit!]!, 'Flying')]).toEqual([1, true]);
    mana(s, 'P1', { W: 1, C: 3 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ex, ability: 0, targets: [card(bear)] }).state;
    expect([zone(s, ex), zone(s, bear)]).toEqual(['exile', 'exile']);
  });

  it('Siege-Gang Commander makes three Goblins; {1}{R}, sacrifice a Goblin: 2 damage to any target', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const sgc = put(s, 'P1', 'siege-gang-commander', 'hand');
    s = castAll(s, sgc, { R: 2, C: 3 });
    const goblins = tokensOf(s, 'P1', 'goblin-token-blc');
    expect(goblins).toHaveLength(3);
    expect(currentDefinition(s, s.cards[goblins[0]!]!).colors).toEqual(['R']);
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: sgc, ability: 0, costCards: [goblins[0]!], targets: [player('P2')] }).state;
    expect([s.players.P2!.life, tokensOf(s, 'P1', 'goblin-token-blc')]).toEqual([18, goblins.slice(1)]);
    // Only a Goblin can be sacrificed: not the opponent's Bear, not a non-Goblin of yours.
    const rat = put(s, 'P1', 'test-rat');
    mana(s, 'P1', { R: 1, C: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: sgc, ability: 0, costCards: [rat], targets: [card(bear)] })).not.toBe('');
  });

  it('Chittering Witch makes a Rat for each opponent; {1}{B}, sacrifice a creature: target creature gets -2/-2', () => {
    let s = game(3);
    const bear = put(s, 'P2', 'test-bear');
    const witch = put(s, 'P1', 'chittering-witch', 'hand');
    s = castAll(s, witch, { B: 1, C: 3 });
    const rats = tokensOf(s, 'P1', 'rat-token-blc');
    expect(rats).toHaveLength(2);
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: witch, ability: 0, costCards: [rats[0]!], targets: [card(bear)] }).state;
    expect(zone(s, bear)).toBe('graveyard');
  });

  it('Thopter Engineer makes a 1/1 Thopter with flying, and artifact creatures you control have haste', () => {
    let s = game();
    const mender = put(s, 'P1', 'circuit-mender', 'battlefield', { summoningSick: true });
    const bear = put(s, 'P1', 'test-bear', 'battlefield', { summoningSick: true });
    const theirs = put(s, 'P2', 'circuit-mender');
    const engineer = put(s, 'P1', 'thopter-engineer', 'hand');
    s = castAll(s, engineer, { R: 1, C: 2 });
    const [thopter] = tokensOf(s, 'P1', 'thopter-token-blc');
    const has = (id: string) => hasKeyword(s, s.cards[id]!, 'Haste');
    expect([has(thopter!), hasKeyword(s, s.cards[thopter!]!, 'Flying'), has(mender), has(bear), has(engineer), has(theirs)]).toEqual([true, true, true, false, false, false]);
    // The Thopter can attack at once; the Bear can't.
    s = goTo(s, 'declareAttackers');
    expect(rejected(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bear, defender: 'P2' }] })).not.toBe('');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: thopter!, defender: 'P2' }] });
    expect(s.combat?.attacks.some((a) => a.attacker === thopter)).toBe(true);
  });

  it('Coiling Oracle: a land on top goes onto the battlefield untapped; anything else is put into your hand, not drawn', () => {
    let s = game();
    const forest = put(s, 'P1', 'forest', 'library');
    const first = put(s, 'P1', 'coiling-oracle', 'hand');
    s = castAll(s, first, { G: 1, U: 1 });
    expect([zone(s, forest), s.cards[forest]!.tapped]).toEqual(['battlefield', false]);
    const bear = put(s, 'P1', 'test-bear', 'library');
    const second = put(s, 'P1', 'coiling-oracle', 'hand');
    mana(s, 'P1', { G: 1, U: 1 });
    const r = cast(s, { type: 'CastSpell', player: 'P1', card: second });
    s = r.state;
    expect(zone(s, bear)).toBe('hand');
    expect(r.events.some((e) => e.type === 'CardRevealed' && e.card === bear)).toBe(true);
    expect(r.events.some((e) => e.type === 'CardDrawn')).toBe(false);
  });

  it('Loyal Warhound fetches a basic Plains, tapped, only if an opponent controls more lands', () => {
    let s = game();
    put(s, 'P2', 'forest');
    const plains = put(s, 'P1', 'plains', 'library');
    const dog = put(s, 'P1', 'loyal-warhound', 'hand');
    s = castAll(s, dog, { W: 1, C: 1 });
    expect([zone(s, plains), s.cards[plains]!.tapped]).toEqual(['battlefield', true]);
    // Now the lands are even: no trigger.
    const plains2 = put(s, 'P1', 'plains', 'library');
    const dog2 = put(s, 'P1', 'loyal-warhound', 'hand');
    s = castAll(s, dog2, { W: 1, C: 1 });
    expect(zone(s, plains2)).toBe('library');
  });

  it('Prosperous Innkeeper makes a Treasure, and you gain 1 life whenever another creature you control enters', () => {
    let s = game();
    const keeper = put(s, 'P1', 'prosperous-innkeeper', 'hand');
    s = castAll(s, keeper, { G: 1, C: 1 });
    expect(tokensOf(s, 'P1', 'treasure-token-blb')).toHaveLength(1);
    expect(s.players.P1!.life).toBe(20);
    const bear = put(s, 'P1', 'test-bear', 'hand');
    s = castAll(s, bear, { G: 1 });
    expect(s.players.P1!.life).toBe(21);
  });
});

describe('BLC2: vanishing, flicker and control', () => {
  it('Deep Forest Hermit: vanishing 3, four Squirrels that get +1/+1, and it is sacrificed as the last time counter comes off', () => {
    let s = game();
    const hermit = put(s, 'P1', 'deep-forest-hermit', 'hand');
    s = castAll(s, hermit, { G: 2, C: 3 });
    const squirrels = tokensOf(s, 'P1', 'squirrel-token-blb');
    expect(squirrels).toHaveLength(4);
    expect(squirrels.map((id) => powerOf(s, s.cards[id]!))).toEqual([2, 2, 2, 2]);
    expect([countersOf(s.cards[hermit]!, 'time'), powerOf(s, s.cards[hermit]!)]).toEqual([3, 1]);
    // The opponent's upkeep doesn't count; each of yours removes one.
    s = goTo(s, 'upkeep');
    expect(s.activePlayer).toBe('P2');
    expect(countersOf(s.cards[hermit]!, 'time')).toBe(3);
    s = upkeepOf(s, 'P1');
    expect(countersOf(s.cards[hermit]!, 'time')).toBe(2);
    s = upkeepOf(upkeepOf(s, 'P2'), 'P1');
    expect(countersOf(s.cards[hermit]!, 'time')).toBe(1);
    s = upkeepOf(upkeepOf(s, 'P2'), 'P1');
    expect(zone(s, hermit)).toBe('graveyard');
    expect(squirrels.map((id) => powerOf(s, s.cards[id]!))).toEqual([1, 1, 1, 1]);
  });

  it('vanishing: with no time counter the upkeep trigger does not happen; removing the last one any other way sacrifices it', () => {
    let s = game();
    const hermit = put(s, 'P1', 'deep-forest-hermit');
    s = upkeepOf(upkeepOf(s, 'P2'), 'P1');
    // Put onto the battlefield with no counters: nothing triggers, and it stays.
    expect([zone(s, hermit), s.stack.length]).toEqual(['battlefield', 0]);
    s = goTo(s, 'main1');
    s.cards[hermit]!.namedCounters = { time: 1 };
    const unwind = put(s, 'P1', 'test-unwind', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: unwind, targets: [card(hermit)] }).state;
    expect(zone(s, hermit)).toBe('graveyard');
  });

  it('Shield Broker steals a noncommander creature you do not control with a shield counter, for as long as the counter stays', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const rat = put(s, 'P2', 'test-rat');
    put(s, 'P2', 'test-wurm', 'battlefield', { isCommander: true });
    put(s, 'P1', 'test-rat');
    const broker = put(s, 'P1', 'shield-broker', 'hand');
    s = castAsked(s, broker, { U: 2, C: 3 });
    expect(s.pending).toMatchObject({ kind: 'chooseTargets', player: 'P1' });
    // Not the commander, not yours.
    expect(offeredIds(targetOptions(s)).sort()).toEqual([bear, rat].sort());
    s = settle(s, { targets: toCard(bear) }).state;
    expect([countersOf(s.cards[bear]!, 'shield'), s.cards[bear]!.controller]).toEqual([1, 'P1']);
    // Damage takes the shield counter off instead, and the Bear goes back.
    const shock = put(s, 'P1', 'test-shock', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [card(bear)] }).state;
    expect([zone(s, bear), s.cards[bear]!.damage, countersOf(s.cards[bear]!, 'shield'), s.cards[bear]!.controller]).toEqual(['battlefield', 0, 0, 'P2']);
    expect(zone(s, broker)).toBe('battlefield');
  });

  it('Shield Broker: the control does not end when the Broker leaves', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const broker = put(s, 'P1', 'shield-broker', 'hand');
    s = castAll(s, broker, { U: 2, C: 3 });
    expect(s.cards[bear]!.controller).toBe('P1');
    const kill = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(broker)] }).state;
    expect([zone(s, broker), s.cards[bear]!.controller]).toEqual(['graveyard', 'P1']);
  });

  it('Restoration Angel may flicker a non-Angel creature you control, returning it under your control', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const overseer = put(s, 'P1', 'inspiring-overseer');
    const broker = put(s, 'P1', 'shield-broker', 'hand');
    s = castAll(s, broker, { U: 2, C: 3 });
    expect(s.cards[bear]!.controller).toBe('P1');
    const angel = put(s, 'P1', 'restoration-angel', 'hand');
    s = castAsked(s, angel, { W: 1, C: 3 });
    // Not an Angel (the Overseer is one, and so is this Angel); only creatures you control.
    const offered = offeredIds(targetOptions(s));
    expect(offered).toContain(bear);
    expect(offered).toContain(broker);
    expect(offered).not.toContain(overseer);
    expect(offered).not.toContain(angel);
    s = settle(s, { targets: toCard(bear), accept: true }).state;
    // A new object, without the shield counter, and still yours.
    expect([zone(s, bear), countersOf(s.cards[bear]!, 'shield'), s.cards[bear]!.controller]).toEqual(['battlefield', 0, 'P1']);
    // "You may": declined, nothing happens.
    const angel2 = put(s, 'P1', 'restoration-angel', 'hand');
    const lifeBefore = s.players.P1!.life;
    s = castAll(s, angel2, { W: 1, C: 3 }, { targets: toCard(broker), accept: false });
    expect([zone(s, broker), s.players.P1!.life]).toEqual(['battlefield', lifeBefore]);
  });

  it('Restoration Angel has flash', () => {
    let s = game();
    const angel = put(s, 'P1', 'restoration-angel', 'hand');
    s = goTo(s, 'upkeep');
    expect(s.activePlayer).toBe('P2');
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P1' });
    mana(s, 'P1', { W: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: angel });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'spell', card: angel });
  });
});

describe('BLC2: sacrifice, destroy and leave the battlefield', () => {
  it('Plaguecrafter: each player sacrifices a creature or planeswalker; each player who cannot discards a card', () => {
    let s = game(3);
    const rat = put(s, 'P1', 'test-rat');
    const bear = put(s, 'P2', 'test-bear');
    const p3card = put(s, 'P3', 'island', 'hand');
    const crafter = put(s, 'P1', 'plaguecrafter', 'hand');
    s = castAsked(s, crafter, { B: 1, C: 2 });
    // In turn order: P1 chooses (the Rat or the Plaguecrafter itself), P2 its Bear, P3 discards.
    const answers: Record<string, string> = { P1: rat, P2: bear, P3: p3card };
    for (let i = 0; i < 5 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending;
      if (p.player === 'P1') expect([...p.cards].sort()).toEqual([rat, crafter].sort());
      if (p.player === 'P3') expect(p.purpose).toBe('discard');
      s = settle(act(s, { type: 'ChooseCards', player: p.player, cards: [answers[p.player]!] })).state;
    }
    expect([zone(s, rat), zone(s, bear), zone(s, p3card), zone(s, crafter)]).toEqual(['graveyard', 'graveyard', 'graveyard', 'battlefield']);
  });

  it('Plaguecrafter: a player with no creature, planeswalker or card in hand does nothing', () => {
    let s = game();
    const crafter = put(s, 'P1', 'plaguecrafter', 'hand');
    s = castAsked(s, crafter, { B: 1, C: 2 });
    // P1 must sacrifice the Plaguecrafter; P2 has nothing to sacrifice or discard.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', cards: [crafter] });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [crafter] })).state;
    expect(zone(s, crafter)).toBe('graveyard');
    expect(s.pending.kind).toBe('priority');
  });

  it('Skyfisher Spider: you may sacrifice another creature; when you do, destroy target nonland permanent', () => {
    let s = game();
    const rat = put(s, 'P1', 'test-rat');
    const archive = put(s, 'P2', 'hedron-archive');
    const spider = put(s, 'P1', 'skyfisher-spider', 'hand');
    s = castAsked(s, spider, { B: 1, G: 1, C: 2 });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', cards: [rat], min: 0, max: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [rat] }), { targets: toCard(archive) }).state;
    expect([zone(s, rat), zone(s, archive)]).toEqual(['graveyard', 'graveyard']);
    // Declined: nothing is destroyed.
    const bear = put(s, 'P2', 'test-bear');
    const rat2 = put(s, 'P1', 'test-rat');
    const spider2 = put(s, 'P1', 'skyfisher-spider', 'hand');
    s = castAsked(s, spider2, { B: 1, G: 1, C: 2 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([zone(s, rat2), zone(s, bear)]).toEqual(['battlefield', 'battlefield']);
  });

  it('Skyfisher Spider dies: you may gain 1 life per creature card in your graveyard; if you do, exile it', () => {
    let s = game();
    put(s, 'P1', 'test-bear', 'graveyard');
    put(s, 'P1', 'forest', 'graveyard');
    const spider = put(s, 'P1', 'skyfisher-spider');
    const kill = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(spider)] }, { accept: true }).state;
    // The Bear and the Spider itself.
    expect([s.players.P1!.life, zone(s, spider)]).toEqual([22, 'exile']);
    // Declined: no life, and it stays in the graveyard.
    const spider2 = put(s, 'P1', 'skyfisher-spider');
    const kill2 = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill2, targets: [card(spider2)] }, { accept: false }).state;
    expect([s.players.P1!.life, zone(s, spider2)]).toEqual([22, 'graveyard']);
  });

  it('Spine of Ish Sah destroys target permanent, and returns to its owner\'s hand when put into a graveyard from the battlefield', () => {
    let s = game();
    const forest = put(s, 'P2', 'forest');
    const spine = put(s, 'P1', 'spine-of-ish-sah', 'hand');
    s = castAll(s, spine, { C: 7 }, { targets: toCard(forest) });
    expect(zone(s, forest)).toBe('graveyard');
    const shatter = put(s, 'P1', 'test-shatter', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: shatter, targets: [card(spine)] }).state;
    expect(zone(s, spine)).toBe('hand');
  });

  it('End-Raze Forerunners: other creatures you control get +2/+2 and gain vigilance and trample until end of turn', () => {
    let s = game();
    const bear = put(s, 'P1', 'test-bear');
    const theirs = put(s, 'P2', 'test-bear');
    const boar = put(s, 'P1', 'end-raze-forerunners', 'hand');
    s = castAll(s, boar, { G: 3, C: 5 });
    const b = s.cards[bear]!;
    expect([powerOf(s, b), toughnessOf(s, b), hasKeyword(s, b, 'Vigilance'), hasKeyword(s, b, 'Trample')]).toEqual([4, 4, true, true]);
    expect([powerOf(s, s.cards[boar]!), powerOf(s, s.cards[theirs]!), hasKeyword(s, s.cards[theirs]!, 'Trample')]).toEqual([7, 2, false]);
    s = goTo(s, 'upkeep');
    expect([powerOf(s, s.cards[bear]!), hasKeyword(s, s.cards[bear]!, 'Trample')]).toEqual([2, false]);
  });

  it('Nested Shambler dies: X tapped 1/1 green Squirrels, X its power as it last existed', () => {
    let s = game();
    const shambler = put(s, 'P1', 'nested-shambler', 'battlefield', { counters: 2 });
    const kill = put(s, 'P1', 'test-kill', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kill, targets: [card(shambler)] }).state;
    const squirrels = tokensOf(s, 'P1', 'squirrel-token-blb');
    expect(squirrels).toHaveLength(3);
    expect(squirrels.every((id) => s.cards[id]!.tapped)).toBe(true);
  });

  it('Inferno Titan: {R}: +1/+0; as it enters and attacks, 3 damage divided among one, two, or three targets', () => {
    let s = game();
    const bear = put(s, 'P2', 'test-bear');
    const rat = put(s, 'P2', 'test-rat');
    const titan = put(s, 'P1', 'inferno-titan', 'hand');
    s = castAsked(s, titan, { R: 2, C: 4 });
    expect(s.pending).toMatchObject({ kind: 'chooseTargets', player: 'P1' });
    // Each target gets at least 1, and the split adds up to 3.
    expect(rejected(s, { type: 'ChooseTargets', player: 'P1', targets: [player('P2'), card(bear), card(rat)], division: [1, 2, 1] })).not.toBe('');
    expect(rejected(s, { type: 'ChooseTargets', player: 'P1', targets: [player('P2'), card(bear), card(rat)], division: [3, 0, 0] })).not.toBe('');
    s = settle(act(s, { type: 'ChooseTargets', player: 'P1', targets: [player('P2'), card(bear), card(rat)], division: [1, 1, 1] })).state;
    expect([s.players.P2!.life, s.cards[bear]!.damage, zone(s, rat)]).toEqual([19, 1, 'graveyard']);
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: titan, ability: 0 }).state;
    expect(powerOf(s, s.cards[titan]!)).toBe(7);
    // Next turn, it attacks: 3 more, all to the player this time.
    s = upkeepOf(upkeepOf(s, 'P2'), 'P1');
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: titan, defender: 'P2' }] });
    s = resolveAll(s);
    expect(s.pending).toMatchObject({ kind: 'chooseTargets', player: 'P1' });
    s = settle(act(s, { type: 'ChooseTargets', player: 'P1', targets: [player('P2'), { kind: 'none' }, { kind: 'none' }], division: [3, 0, 0] })).state;
    expect(s.players.P2!.life).toBe(16);
  });
});

describe('BLC2: card text', () => {
  const text = (id: string) => rulesSummary(newGame().cardDefs[id]!);
  it('reads as the cards do', () => {
    expect(text('inferno-titan')).toBe('6/6 When this enters, deal 3 damage divided as you choose among one, two, or three targets. When this attacks, deal 3 damage divided as you choose among one, two, or three targets.');
    expect(text('shield-broker')).toBe('3/4 When this enters, put a shield counter on target noncommander creature an opponent controls and gain control of it for as long as it has a shield counter on it.');
    expect(text('restoration-angel')).toBe('3/4 Flash, flying. When this enters, you may exile target non-Angel creature you control, then return it to the battlefield under your control.');
    expect(text('plaguecrafter')).toBe("3/2 When this enters, each player sacrifices a creature or planeswalker. Each player who can't discards a card.");
    expect(text('deep-forest-hermit')).toBe('1/1 Squirrel permanents you control get +1/+1. When this enters, create 4 squirrel tokens. Vanishing 3.');
    expect(text('coiling-oracle')).toBe("1/1 When this enters, reveal the top card of your library; if it's a land card, put it onto the battlefield, otherwise put that card into your hand.");
    expect(text('loyal-warhound')).toBe('3/1 Vigilance. When this enters, if an opponent controls more lands than you, search your library for a basic Plains card and put it onto the battlefield tapped.');
    expect(text('thopter-engineer')).toBe('1/3 Artifact creatures you control have haste. When this enters, create a thopter token.');
    expect(text('end-raze-forerunners')).toBe('7/7 Vigilance, trample, haste. When this enters, other creatures you control get +2/+2 until end of turn and other creatures you control gain vigilance and trample until end of turn.');
    expect(text('nested-shambler')).toBe("1/1 When this dies, create X tapped squirrel tokens, where X is this creature's power.");
    expect(text('spine-of-ish-sah')).toBe('When this enters, destroy target permanent. When this is put into a graveyard from the battlefield, return this card to your hand.');
    expect(text('skyfisher-spider')).toBe('3/3 Reach. When this enters, you may sacrifice another creature and when you do, destroy target nonland permanent. When this dies, you may gain X (the number of creature cards in your graveyard) life and exile this card.');
  });
});
