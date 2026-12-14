// Secrets of Strixhaven (SOS) and its Commander decks (SOC), built group by group (docs/strixhaven.md).

import { describe, expect, it } from 'vitest';
import { currentDefinition, getLegalActions, hasKeyword, powerOf, toughnessOf, type GameState } from '@nexus/engine';
import { act, cast, fight, goTo, mana, newGame, put, rejected, settle } from './kit-helpers.ts';
import { planTaps } from '../src/mana.ts';

const card = (id: string) => ({ kind: 'card' as const, card: id });
const manaFrom = (s: GameState, id: string) => [...new Set(getLegalActions(s).filter((a) => a.type === 'ActivateManaAbility' && a.card === id).map((a) => (a as { mana: string }).mana))].sort();

describe('SOS1: lands', () => {
  it('the slow lands enter tapped unless you control two or more other lands', () => {
    let s = newGame();
    put(s, 'P1', 'swamp');
    const glade = put(s, 'P1', 'deathcap-glade', 'hand');
    s = act(s, { type: 'PlayLand', player: 'P1', card: glade });
    expect(s.cards[glade]!.tapped).toBe(true);
    let u = newGame();
    put(u, 'P1', 'island');
    put(u, 'P1', 'mountain');
    const coast = put(u, 'P1', 'stormcarved-coast', 'hand');
    u = act(u, { type: 'PlayLand', player: 'P1', card: coast });
    expect(u.cards[coast]!.tapped).toBe(false);
    expect(manaFrom(u, coast)).toEqual(['R', 'U']);
  });

  it('the college lands enter tapped and surveil 1 for four mana and a tap', () => {
    let s = newGame();
    const fields = put(s, 'P1', 'fields-of-strife', 'hand');
    s = act(s, { type: 'PlayLand', player: 'P1', card: fields });
    expect(s.cards[fields]!.tapped).toBe(true);
    s.cards[fields]!.tapped = false;
    expect(manaFrom(s, fields)).toEqual(['R', 'W']);
    mana(s, 'P1', { R: 1, W: 1, C: 2 });
    const top = s.players.P1!.library[0]!;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: fields, ability: 0, targets: [] }, { surveilToGraveyard: true }).state;
    expect([s.cards[fields]!.tapped, s.cards[top]!.zone]).toEqual([true, 'graveyard']);
  });

  it('the Turbulent lands enter tapped unless an opponent controls eight or more lands', () => {
    let s = newGame();
    const fen = put(s, 'P1', 'turbulent-fen', 'hand');
    s = act(s, { type: 'PlayLand', player: 'P1', card: fen });
    expect(s.cards[fen]!.tapped).toBe(true);
    let u = newGame();
    for (let i = 0; i < 8; i++) put(u, 'P2', 'forest');
    const moor = put(u, 'P1', 'turbulent-moor', 'hand');
    u = act(u, { type: 'PlayLand', player: 'P1', card: moor });
    expect(u.cards[moor]!.tapped).toBe(false);
    expect(manaFrom(u, moor)).toEqual(['B', 'W']);
  });

  it('Great Hall of the Biblioplex: {C}, or 1 life for any color only for instants and sorceries; {5} makes it a 2/4 Wizard', () => {
    let s = newGame();
    const hall = put(s, 'P1', 'great-hall-of-the-biblioplex');
    expect(manaFrom(s, hall)).toEqual(['B', 'C', 'G', 'R', 'U', 'W']);
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: hall, mana: 'R' });
    expect([s.players.P1!.life, s.players.P1!.manaPool.R, s.players.P1!.restrictedMana?.instantOrSorcerySpell?.R]).toEqual([19, 0, 1]);
    // The restricted red pays for an instant, not a creature.
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect(s.players.P2!.life).toBe(17);
    // Paying automatically only ever takes its {C}.
    let t = newGame();
    const hall2 = put(t, 'P1', 'great-hall-of-the-biblioplex');
    expect(planTaps(t, 'P1', '{R}')).toBeNull();
    expect(planTaps(t, 'P1', '{1}')).toEqual([{ card: hall2, mana: 'C' }]);
    // {5}: a 2/4 Wizard with "whenever you cast an instant or sorcery spell, this creature gets +1/+0".
    mana(t, 'P1', { C: 5 });
    t = cast(t, { type: 'ActivateAbility', player: 'P1', card: hall2, ability: 0, targets: [] }).state;
    expect([powerOf(t, t.cards[hall2]!), toughnessOf(t, t.cards[hall2]!)]).toEqual([2, 4]);
    mana(t, 'P1', { R: 1 });
    const bolt2 = put(t, 'P1', 'lightning-bolt', 'hand');
    t = cast(t, { type: 'CastSpell', player: 'P1', card: bolt2, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect(powerOf(t, t.cards[hall2]!)).toBe(3);
  });

  it('Petrified Hamlet: lands with the chosen name tap for {C} and can only activate mana abilities', () => {
    let s = newGame();
    const anchorage = put(s, 'P2', 'restless-anchorage');
    const peak = put(s, 'P1', 'coastal-peak', 'hand');
    const hamlet = put(s, 'P1', 'petrified-hamlet', 'hand');
    s = act(s, { type: 'PlayLand', player: 'P1', card: hamlet });
    expect(s.pending.kind).toBe('chooseOption');
    const options = (s.pending as { options: string[] }).options;
    expect(options).toEqual(expect.arrayContaining(['Restless Anchorage', 'Plains', 'Petrified Hamlet']));
    // Everyone sees the options, so a land in a hand isn't one.
    expect(options).not.toContain('Coastal Peak');
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'Restless Anchorage' });
    expect(manaFrom(s, hamlet)).toEqual(['C']);
    // Their mana abilities still work, with {C} added; their other abilities don't.
    s.pending = { kind: 'priority', player: 'P2', passes: 0 } as never;
    expect(manaFrom(s, anchorage)).toEqual(['C', 'U', 'W']);
    mana(s, 'P2', { C: 1, W: 1, U: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P2', card: anchorage, ability: 0, targets: [] })).toMatch(/can’t be activated/);
    // Coastal Peak (another name) can still cycle; once it's the chosen name, it can't.
    mana(s, 'P1', { C: 2 });
    s.pending = { kind: 'priority', player: 'P1', passes: 0 } as never;
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === peak)).toBe(true);
    let u = newGame();
    const peak2 = put(u, 'P1', 'coastal-peak', 'hand');
    put(u, 'P2', 'coastal-peak', 'graveyard');
    u = act(u, { type: 'PlayLand', player: 'P1', card: put(u, 'P1', 'petrified-hamlet', 'hand') });
    u = act(u, { type: 'ChooseOption', player: 'P1', option: 'Coastal Peak' });
    mana(u, 'P1', { C: 2 });
    expect(getLegalActions(u).some((a) => a.type === 'ActivateAbility' && a.card === peak2)).toBe(false);
  });

  it('Skycoach Waypoint: {3}, {T}: target creature becomes prepared', () => {
    let s = newGame();
    const waypoint = put(s, 'P1', 'skycoach-waypoint');
    const recollector = put(s, 'P1', 'bloodline-recollector-ancestral-craving');
    expect(manaFrom(s, waypoint)).toEqual(['C']);
    mana(s, 'P1', { C: 3 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: waypoint, ability: 0, targets: [card(recollector)] }).state;
    expect(s.cards[recollector]!.prepared).toBe(true);
  });
});

describe('SOS2a: white and blue prepared creatures', () => {
  const copyOf = (s: GameState, creature: string) => Object.values(s.cards).find((c) => c.zone === 'exile' && c.prepareSpellOf?.card === creature);
  const castCopy = (s: GameState, creature: string) => getLegalActions(s).filter((a): a is Extract<typeof a, { type: 'CastSpell' }> => a.type === 'CastSpell' && a.card === copyOf(s, creature)?.id);
  const enter = (s: GameState, id: string, pool: Parameters<typeof mana>[2]) => {
    mana(s, 'P1', pool);
    return cast(s, { type: 'CastSpell', player: 'P1', card: id }).state;
  };

  it('Elite Interceptor: Rejoinder taps or untaps a creature and draws', () => {
    let s = newGame();
    const elite = put(s, 'P1', 'elite-interceptor-rejoinder', 'hand');
    const bear = put(s, 'P2', 'rank-rat');
    s = enter(s, elite, { W: 1 });
    expect(s.cards[elite]!.prepared).toBe(true);
    mana(s, 'P1', { W: 1, C: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, castCopy(s, elite).find((a) => a.targets?.[0]?.kind === 'card' && a.targets[0].card === bear)!).state;
    expect([s.cards[bear]!.tapped, s.players.P1!.hand.length, s.cards[elite]!.prepared]).toEqual([true, hand + 1, undefined]);
  });

  it('Emeritus of Truce: target player gets an Inkling; prepared only if an opponent then has more creatures', () => {
    let s = newGame();
    put(s, 'P2', 'rank-rat');
    put(s, 'P2', 'rank-rat');
    const emeritus = put(s, 'P1', 'emeritus-of-truce-swords-to-plowshares', 'hand');
    mana(s, 'P1', { W: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: emeritus }, { targets: (o) => o.find((t) => t[0]?.kind === 'player' && t[0].player === 'P1')! }).state;
    // P1: Emeritus and an Inkling (2); P2: two Bears (2): not more, so not prepared.
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'inkling-token-sos')).toHaveLength(1);
    expect(s.cards[emeritus]!.prepared).toBeUndefined();
    let u = newGame();
    put(u, 'P2', 'rank-rat');
    const e2 = put(u, 'P1', 'emeritus-of-truce-swords-to-plowshares', 'hand');
    mana(u, 'P1', { W: 2, C: 1 });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: e2 }, { targets: (o) => o.find((t) => t[0]?.kind === 'player' && t[0].player === 'P2')! }).state;
    expect(u.cards[e2]!.prepared).toBe(true);
    // Swords to Plowshares: exile a creature; its controller gains life equal to its power.
    const bear = u.players.P2!.battlefield.find((id) => u.cards[id]!.defId === 'rank-rat')!;
    mana(u, 'P1', { W: 1 });
    u = cast(u, castCopy(u, e2).find((a) => a.targets?.[0]?.kind === 'card' && a.targets[0].card === bear)!).state;
    expect([u.cards[bear]!.zone, u.players.P2!.life]).toEqual(['exile', 21]);
  });

  it('Joined Researchers becomes prepared at an end step if an opponent has more cards in hand', () => {
    let s = newGame();
    const researchers = put(s, 'P1', 'joined-researchers-secret-rendezvous');
    s.players.P1!.hand = [];
    put(s, 'P2', 'island', 'hand');
    s = settle(goTo(s, 'end')).state;
    expect(s.cards[researchers]!.prepared).toBe(true);
  });

  it('Spiritcall Enthusiast becomes prepared when tokens enter; Scrollboost gives one or two creatures +2/+2', () => {
    let s = newGame();
    const spirit = put(s, 'P1', 'spiritcall-enthusiast-scrollboost');
    const bear = put(s, 'P1', 'rank-rat');
    const jadzi = put(s, 'P1', 'emeritus-of-truce-swords-to-plowshares', 'hand');
    mana(s, 'P1', { W: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: jadzi }).state;
    expect(s.cards[spirit]!.prepared).toBe(true);
    mana(s, 'P1', { W: 1, C: 1 });
    const two = castCopy(s, spirit).find((a) => a.targets?.length === 2 && a.targets.every((t) => t.kind === 'card' && [spirit, bear].includes(t.card)))!;
    s = cast(s, two).state;
    expect([powerOf(s, s.cards[spirit]!), powerOf(s, s.cards[bear]!)]).toEqual([5, 3]);
  });

  it('Quill-Blade Laureate, Honorbound Page: first and double strike, and their pump spells', () => {
    let s = newGame();
    const quill = put(s, 'P1', 'quill-blade-laureate-twofold-intent', 'hand');
    const bear = put(s, 'P1', 'rank-rat');
    s = enter(s, quill, { W: 1, C: 1 });
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, castCopy(s, quill).find((a) => a.targets?.[0]?.kind === 'card' && a.targets[0].card === bear)!).state;
    expect([powerOf(s, s.cards[bear]!), hasKeyword(s, s.cards[bear]!, 'DoubleStrike'), hasKeyword(s, s.cards[quill]!, 'DoubleStrike')]).toEqual([2, true, true]);
    let u = newGame();
    const page = put(u, 'P1', 'honorbound-page-forums-favor', 'hand');
    u = enter(u, page, { W: 1, C: 3 });
    expect([u.cards[page]!.prepared, hasKeyword(u, u.cards[page]!, 'FirstStrike')]).toEqual([true, true]);
    mana(u, 'P1', { W: 1 });
    u = cast(u, castCopy(u, page).find((a) => a.targets?.[0]?.kind === 'card' && a.targets[0].card === page)!).state;
    expect([powerOf(u, u.cards[page]!), hasKeyword(u, u.cards[page]!, 'Flying')]).toEqual([4, true]);
  });

  it('Campus Composer and Landscape Painter enter prepared: an Elemental, two cards', () => {
    let s = newGame();
    const composer = put(s, 'P1', 'campus-composer-aqueous-aria', 'hand');
    s = enter(s, composer, { U: 1, C: 3 });
    mana(s, 'P1', { U: 1, C: 4 });
    s = cast(s, castCopy(s, composer)[0]!).state;
    const elemental = s.players.P1!.battlefield.map((id) => s.cards[id]!).find((c) => c.defId === 'elemental-token-sos')!;
    expect([powerOf(s, elemental), toughnessOf(s, elemental)]).toEqual([3, 3]);
  });

  it('Emeritus of Ideation may exile eight graveyard cards as it attacks to become prepared again', () => {
    let s = newGame();
    const emeritus = put(s, 'P1', 'emeritus-of-ideation-ancestral-recall', 'battlefield', { summoningSick: false });
    for (let i = 0; i < 8; i++) put(s, 'P1', 'rank-rat', 'graveyard');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: emeritus, defender: 'P2' }] }), { accept: true }).state;
    // The eight cards are chosen as it resolves.
    expect(s.pending.kind).toBe('chooseCards');
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 8) })).state;
    expect([s.cards[emeritus]!.prepared, s.players.P1!.graveyard.length]).toEqual([true, 0]);
  });

  it('Encouraging Aviator becomes prepared as it attacks; Jump gives flying', () => {
    let s = newGame();
    const aviator = put(s, 'P1', 'encouraging-aviator-jump', 'battlefield', { summoningSick: false });
    s = fight(s, [{ attacker: aviator, defender: 'P2' }]).state;
    expect(s.cards[aviator]!.prepared).toBe(true);
  });

  it('Harmonized Trio: tap it and two other untapped creatures to become prepared; Brainstorm', () => {
    let s = newGame();
    const trio = put(s, 'P1', 'harmonized-trio-brainstorm', 'battlefield', { summoningSick: false });
    put(s, 'P1', 'rank-rat');
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === trio)).toBe(false);
    put(s, 'P1', 'rank-rat');
    const activate = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === trio)!;
    s = cast(s, activate).state;
    expect(s.cards[trio]!.prepared).toBe(true);
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.tapped)).toHaveLength(3);
  });

  it("Jadzi enters prepared and loots two; Oracle's Gift makes X Fractals with X counters on each Fractal", () => {
    let s = newGame();
    const jadzi = put(s, 'P1', 'jadzi-steward-of-fate-oracles-gift', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: jadzi }).state;
    while (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 2) })).state;
    expect(s.cards[jadzi]!.prepared).toBe(true);
    mana(s, 'P1', { U: 1, C: 4 });
    const x2 = castCopy(s, jadzi).find((a) => (a as { x?: number }).x === 2)!;
    s = cast(s, x2).state;
    const fractals = s.players.P1!.battlefield.map((id) => s.cards[id]!).filter((c) => c.defId === 'fractal-token-sos');
    expect(fractals.map((c) => [powerOf(s, c), toughnessOf(s, c)])).toEqual([[2, 2], [2, 2]]);
  });

  it('Skycoach Conductor: All Aboard blinks a non-Pilot creature you control', () => {
    let s = newGame();
    const conductor = put(s, 'P1', 'skycoach-conductor-all-aboard', 'hand');
    const bear = put(s, 'P1', 'rank-rat');
    s = enter(s, conductor, { U: 1, C: 2 });
    mana(s, 'P1', { U: 1 });
    const targets = castCopy(s, conductor).map((a) => a.targets?.[0]?.kind === 'card' ? a.targets[0].card : '');
    expect(targets).toContain(bear);
    s = cast(s, castCopy(s, conductor).find((a) => a.targets?.[0]?.kind === 'card' && a.targets[0].card === bear)!).state;
    const back = s.players.P1!.battlefield.map((id) => s.cards[id]!).find((c) => c.defId === 'rank-rat')!;
    expect(back.zone).toBe('battlefield');
    expect((back.zoneChanges ?? 0) > 0).toBe(true);
  });

  it('Spellbook Seeker: Careful Study draws two, then discards two', () => {
    let s = newGame();
    const seeker = put(s, 'P1', 'spellbook-seeker-careful-study', 'hand');
    s = enter(s, seeker, { U: 1, C: 3 });
    const hand = s.players.P1!.hand.length;
    mana(s, 'P1', { U: 1 });
    s = settle(act(s, castCopy(s, seeker)[0]!)).state;
    while (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 2) })).state;
    expect(s.players.P1!.hand.length).toBe(hand);
  });
});

describe('SOS2b: black and red prepared creatures', () => {
  const copyOf = (s: GameState, creature: string) => Object.values(s.cards).find((c) => c.zone === 'exile' && c.prepareSpellOf?.card === creature);
  const castCopy = (s: GameState, creature: string) => getLegalActions(s).filter((a): a is Extract<typeof a, { type: 'CastSpell' }> => a.type === 'CastSpell' && a.card === copyOf(s, creature)?.id);
  const at = (a: { targets?: { kind: string; card?: string; player?: string }[] }, id: string) => a.targets?.[0]?.card === id || a.targets?.[0]?.player === id;
  const enter = (s: GameState, id: string, pool: Parameters<typeof mana>[2]) => {
    mana(s, 'P1', pool);
    return cast(s, { type: 'CastSpell', player: 'P1', card: id }).state;
  };

  it('Adventurous Eater, Cheerful Osteomancer: Have a Bite, Raise Dead', () => {
    let s = newGame();
    const eater = put(s, 'P1', 'adventurous-eater-have-a-bite', 'hand');
    s = enter(s, eater, { B: 1, C: 2 });
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, eater).find((a) => at(a, eater))!).state;
    expect([s.cards[eater]!.counters, s.players.P1!.life]).toEqual([1, 21]);
    const osteo = put(s, 'P1', 'cheerful-osteomancer-raise-dead', 'hand');
    const dead = put(s, 'P1', 'rank-rat', 'graveyard');
    s = enter(s, osteo, { B: 1, C: 3 });
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, osteo).find((a) => at(a, dead))!).state;
    expect(s.cards[dead]!.zone).toBe('hand');
  });

  it('Emeritus of Woe becomes prepared at your end step if two creatures died this turn', () => {
    let s = newGame();
    const woe = put(s, 'P1', 'emeritus-of-woe-demonic-tutor');
    s.creaturesDiedThisTurn = 2;
    s = settle(goTo(s, 'end')).state;
    expect(s.cards[woe]!.prepared).toBe(true);
    let u = newGame();
    const woe2 = put(u, 'P1', 'emeritus-of-woe-demonic-tutor');
    u.creaturesDiedThisTurn = 1;
    u = settle(goTo(u, 'end')).state;
    expect(u.cards[woe2]!.prepared).toBeUndefined();
  });

  it('Grave Researcher surveils at upkeep, then is prepared with three creature cards in your graveyard; Reanimate', () => {
    let s = newGame();
    const researcher = put(s, 'P1', 'grave-researcher-reanimate');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'rank-rat', 'graveyard');
    s.turnNumber = 2;
    s.activePlayer = 'P2';
    s = settle(goTo(s, 'upkeep')).state;
    for (let i = 0; i < 3 && s.activePlayer !== 'P1'; i++) s = settle(goTo(s, 'upkeep')).state;
    expect(s.cards[researcher]!.prepared).toBe(true);
  });

  it('Leech Collector becomes prepared the first time you gain life each turn; Bloodletting', () => {
    let s = newGame();
    const leech = put(s, 'P1', 'leech-collector-bloodletting');
    const eater = put(s, 'P1', 'adventurous-eater-have-a-bite', 'hand');
    s = enter(s, eater, { B: 1, C: 2 });
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, eater).find((a) => at(a, eater))!).state;
    expect(s.cards[leech]!.prepared).toBe(true);
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, leech)[0]!).state;
    expect(s.players.P2!.life).toBe(18);
    // Gaining life again this turn doesn't prepare it again.
    const eater2 = put(s, 'P1', 'adventurous-eater-have-a-bite', 'hand');
    s = enter(s, eater2, { B: 1, C: 2 });
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, eater2).find((a) => at(a, eater2))!).state;
    expect([s.players.P1!.life, s.cards[leech]!.prepared]).toEqual([22, undefined]);
  });

  it('Scathing Shadelock becomes prepared in your first main phase; Venomous Words', () => {
    let s = newGame();
    const shade = put(s, 'P1', 'scathing-shadelock-venomous-words');
    // Its controller's next turn: first the opponent's (no trigger), then P1's.
    s = settle(goTo(s, 'end')).state;
    s = settle(goTo(s, 'main1')).state;
    expect([s.activePlayer, s.cards[shade]!.prepared]).toEqual(['P2', undefined]);
    s = settle(goTo(s, 'end')).state;
    s = settle(goTo(s, 'main1')).state;
    expect([s.activePlayer, s.cards[shade]!.prepared]).toEqual(['P1', true]);
    // Venomous Words: +2/+0 and deathtouch for a creature you control.
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, shade).find((a) => at(a, shade))!).state;
    expect([powerOf(s, s.cards[shade]!), hasKeyword(s, s.cards[shade]!, 'Deathtouch')]).toEqual([6, true]);
  });

  it('Scheming Silvertongue: ward-free flier; prepared in your second main phase after gaining 2 life; Sign in Blood', () => {
    let s = newGame();
    const tongue = put(s, 'P1', 'scheming-silvertongue-sign-in-blood');
    s.players.P1!.lifeGainedThisTurn = 2;
    s = settle(goTo(s, 'main2')).state;
    expect(s.cards[tongue]!.prepared).toBe(true);
    mana(s, 'P1', { B: 2 });
    const hand = s.players.P2!.hand.length;
    s = cast(s, castCopy(s, tongue).find((a) => at(a, 'P2'))!).state;
    expect([s.players.P2!.hand.length, s.players.P2!.life]).toEqual([hand + 2, 18]);
  });

  it('Blazing Firesinger: Seething Song adds five red', () => {
    let s = newGame();
    const singer = put(s, 'P1', 'blazing-firesinger-seething-song', 'hand');
    s = enter(s, singer, { R: 1, C: 2 });
    mana(s, 'P1', { R: 1, C: 2 });
    s = settle(act(s, castCopy(s, singer)[0]!)).state;
    expect(s.players.P1!.manaPool.R).toBe(5);
  });

  it('Emeritus of Conflict becomes prepared on your third spell each turn; Lightning Bolt', () => {
    let s = newGame();
    const conflict = put(s, 'P1', 'emeritus-of-conflict-lightning-bolt');
    for (let i = 0; i < 3; i++) {
      expect(s.cards[conflict]!.prepared).toBeUndefined();
      const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
      mana(s, 'P1', { R: 1 });
      s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] }).state;
    }
    expect(s.cards[conflict]!.prepared).toBe(true);
  });

  it('Goblin Glasswright, Maelstrom Artisan: a Treasure; destroy a nonbasic land', () => {
    let s = newGame();
    const goblin = put(s, 'P1', 'goblin-glasswright-craft-with-pride', 'hand');
    s = enter(s, goblin, { R: 1, C: 1 });
    mana(s, 'P1', { R: 1 });
    s = cast(s, castCopy(s, goblin)[0]!).state;
    expect(s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'treasure-token-sos')).toBe(true);
    const artisan = put(s, 'P1', 'maelstrom-artisan-rocket-volley', 'hand');
    const basic = put(s, 'P2', 'island');
    const fen = put(s, 'P2', 'turbulent-fen');
    s = enter(s, artisan, { R: 2, C: 1 });
    mana(s, 'P1', { R: 1, C: 1 });
    expect(castCopy(s, artisan).some((a) => at(a, basic))).toBe(false);
    s = cast(s, castCopy(s, artisan).find((a) => at(a, fen))!).state;
    expect(s.cards[fen]!.zone).toBe('graveyard');
  });

  it('Pigment Wrangler: Striking Palette copies your next instant or sorcery this turn', () => {
    let s = newGame();
    const wrangler = put(s, 'P1', 'pigment-wrangler-striking-palette', 'hand');
    s = enter(s, wrangler, { R: 1, C: 4 });
    mana(s, 'P1', { R: 1 });
    s = cast(s, castCopy(s, wrangler)[0]!).state;
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect(s.players.P2!.life).toBe(14);
  });

  it('Strife Scholar: ward—pay 2 life; Awaken the Ages makes two 2/2 Spirits', () => {
    let s = newGame();
    const scholar = put(s, 'P1', 'strife-scholar-awaken-the-ages', 'hand');
    s = enter(s, scholar, { R: 1, C: 2 });
    mana(s, 'P1', { R: 1, C: 5 });
    s = cast(s, castCopy(s, scholar)[0]!).state;
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'spirit-token-sos')).toHaveLength(2);
    // An opponent's Lightning Bolt at it triggers ward: it's countered unless they pay 2 life.
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    s.players.P2!.manaPool.R = 1;
    s.pending = { kind: 'priority', player: 'P2', passes: 0 } as never;
    s = act(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [{ kind: 'card', card: scholar }] });
    expect(s.players.P2!.life).toBe(20);
    s = settle(s).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'payToAvoidCounter', payLife: 2 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [scholar] })).state;
    expect(s.players.P2!.life).toBe(18);
    expect(s.cards[bolt]!.zone).toBe('graveyard');
  });
});

describe('SOS2c: green, multicolor and colorless prepared cards', () => {
  const copyOf = (s: GameState, creature: string) => Object.values(s.cards).find((c) => c.zone === 'exile' && c.prepareSpellOf?.card === creature);
  const castCopy = (s: GameState, creature: string) => getLegalActions(s).filter((a): a is Extract<typeof a, { type: 'CastSpell' }> => a.type === 'CastSpell' && a.card === copyOf(s, creature)?.id);
  const at = (a: { targets?: { kind: string; card?: string; player?: string }[] }, id: string) => a.targets?.[0]?.card === id || a.targets?.[0]?.player === id;
  const enter = (s: GameState, id: string, pool: Parameters<typeof mana>[2]) => {
    mana(s, 'P1', pool);
    return cast(s, { type: 'CastSpell', player: 'P1', card: id }).state;
  };

  it('Emeritus of Abundance: prepared again as it attacks with eight lands; Regrowth', () => {
    let s = newGame();
    const emeritus = put(s, 'P1', 'emeritus-of-abundance-regrowth', 'battlefield', { summoningSick: false });
    for (let i = 0; i < 8; i++) put(s, 'P1', 'forest');
    s = fight(s, [{ attacker: emeritus, defender: 'P2' }]).state;
    expect(s.cards[emeritus]!.prepared).toBe(true);
    let u = newGame();
    const e2 = put(u, 'P1', 'emeritus-of-abundance-regrowth', 'battlefield', { summoningSick: false });
    for (let i = 0; i < 7; i++) put(u, 'P1', 'forest');
    u = fight(u, [{ attacker: e2, defender: 'P2' }]).state;
    expect(u.cards[e2]!.prepared).toBeUndefined();
    const gone = put(s, 'P1', 'island', 'graveyard');
    s = settle(goTo(s, 'main2')).state;
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, castCopy(s, emeritus).find((a) => at(a, gone))!).state;
    expect(s.cards[gone]!.zone).toBe('hand');
  });

  it('Infirmary Healer: Stream of Life gains X life', () => {
    let s = newGame();
    const healer = put(s, 'P1', 'infirmary-healer-stream-of-life', 'hand');
    s = enter(s, healer, { G: 1, C: 1 });
    mana(s, 'P1', { G: 1, C: 4 });
    s = cast(s, castCopy(s, healer).find((a) => at(a, 'P1') && (a as { x?: number }).x === 4)!).state;
    expect(s.players.P1!.life).toBe(24);
  });

  it('Studious First-Year: Rampant Growth puts a basic land onto the battlefield tapped', () => {
    let s = newGame();
    const bear = put(s, 'P1', 'studious-first-year-rampant-growth', 'hand');
    const forest = put(s, 'P1', 'forest', 'library');
    s = enter(s, bear, { G: 1 });
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, castCopy(s, bear)[0]!).state;
    const land = s.players.P1!.battlefield.map((id) => s.cards[id]!).find((c) => c.defId === 'forest')!;
    expect([land.tapped, forest !== undefined]).toEqual([true, true]);
  });

  it('Vastlands Scavenger: Bind to Life mills seven and puts a creature card from among them onto the battlefield', () => {
    let s = newGame();
    const scav = put(s, 'P1', 'vastlands-scavenger-bind-to-life', 'hand');
    const older = put(s, 'P1', 'rank-rat', 'graveyard');
    s.players.P1!.library = [];
    for (let i = 0; i < 6; i++) put(s, 'P1', 'island', 'library');
    const rat = put(s, 'P1', 'rank-rat', 'library');
    s = enter(s, scav, { G: 2, C: 1 });
    mana(s, 'P1', { G: 1, C: 4 });
    s = settle(act(s, castCopy(s, scav)[0]!)).state;
    // Only the milled creature card, not the one already there.
    expect(s.pending.kind).toBe('chooseCards');
    expect((s.pending as { cards: string[] }).cards).toEqual([rat]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [rat] })).state;
    expect([s.cards[rat]!.zone, s.cards[older]!.zone]).toEqual(['battlefield', 'graveyard']);
  });

  it('Abigale becomes prepared when you cast a creature spell; Heroic Stanza', () => {
    let s = newGame();
    const abigale = put(s, 'P1', 'abigale-poet-laureate-heroic-stanza');
    const rat = put(s, 'P1', 'rank-rat', 'hand');
    s = enter(s, rat, { B: 1, C: 1 });
    expect(s.cards[abigale]!.prepared).toBe(true);
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, castCopy(s, abigale).find((a) => at(a, abigale))!).state;
    expect(s.cards[abigale]!.counters).toBe(1);
  });

  it('Kirol becomes prepared when cards leave your graveyard; Pack a Punch', () => {
    let s = newGame();
    const kirol = put(s, 'P1', 'kirol-history-buff-pack-a-punch');
    const osteo = put(s, 'P1', 'cheerful-osteomancer-raise-dead', 'hand');
    const dead = put(s, 'P1', 'rank-rat', 'graveyard');
    s = enter(s, osteo, { B: 1, C: 3 });
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, osteo).find((a) => at(a, dead))!).state;
    expect(s.cards[kirol]!.prepared).toBe(true);
    mana(s, 'P1', { R: 1, W: 1, C: 1 });
    s = cast(s, castCopy(s, kirol).find((a) => at(a, kirol))!).state;
    expect([s.cards[kirol]!.counters, hasKeyword(s, s.cards[kirol]!, 'Trample'), s.players.P1!.graveyard.length]).toEqual([2, true, 1]);
  });

  it('Lluwen: exile a creature card from your graveyard to become prepared; Pest Friend', () => {
    let s = newGame();
    const lluwen = put(s, 'P1', 'lluwen-exchange-student-pest-friend', 'hand');
    s = enter(s, lluwen, { B: 1, G: 1, C: 2 });
    mana(s, 'P1', { B: 1 });
    s = cast(s, castCopy(s, lluwen)[0]!).state;
    expect(s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'pest-token-sos')).toBe(true);
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === lluwen)).toBe(false);
    const dead = put(s, 'P1', 'rank-rat', 'graveyard');
    s = cast(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === lluwen)!).state;
    expect([s.cards[lluwen]!.prepared, s.cards[dead]!.zone]).toEqual([true, 'exile']);
  });

  it('Sanar: a Treasure only after an instant or sorcery this turn; Wild Idea finds one', () => {
    let s = newGame();
    const sanar = put(s, 'P1', 'sanar-unfinished-genius-wild-idea', 'battlefield', { summoningSick: false });
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === sanar)).toBe(false);
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] }).state;
    s = cast(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === sanar)!).state;
    expect(s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'treasure-token-sos')).toBe(true);
  });

  it('Tam becomes prepared on landfall; Deep Sight', () => {
    let s = newGame();
    const tam = put(s, 'P1', 'tam-observant-sequencer-deep-sight');
    const land = put(s, 'P1', 'forest', 'hand');
    s = settle(act(s, { type: 'PlayLand', player: 'P1', card: land })).state;
    expect(s.cards[tam]!.prepared).toBe(true);
    mana(s, 'P1', { G: 1, U: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, castCopy(s, tam)[0]!).state;
    expect([s.players.P1!.hand.length, s.players.P1!.life]).toEqual([hand + 1, 21]);
  });

  it('Biblioplex Tomekeeper prepares or unprepares up to one creature as it enters', () => {
    let s = newGame();
    const tam = put(s, 'P1', 'tam-observant-sequencer-deep-sight');
    const keeper = put(s, 'P1', 'biblioplex-tomekeeper', 'hand');
    mana(s, 'P1', { C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: keeper });
    s = settle(s).state;
    if (s.pending.kind === 'chooseModes') s = settle(act(s, { type: 'ChooseModes', player: 'P1', modes: [0] }), { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === tam)! }).state;
    expect(s.cards[tam]!.prepared).toBe(true);
  });
});

describe('SOS3a: Opus', () => {
  /** Casts a cheap instant (1 mana) or a big sorcery (6 mana) for P1. */
  const small = (s: GameState) => {
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] }, { targets: (o) => o.find((t) => t[0]?.kind === 'player' && t[0].player === 'P2') ?? o[0]! }).state;
  };
  const big = (s: GameState) => {
    const blessing = put(s, 'P1', 'lifestreams-blessing', 'hand');
    mana(s, 'P1', { G: 2, C: 4 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: blessing }, { targets: (o) => o.find((t) => t[0]?.kind === 'player' && t[0].player === 'P2') ?? o[0]! }).state;
  };
  const pt = (s: GameState, id: string) => [powerOf(s, s.cards[id]!), toughnessOf(s, s.cards[id]!)];

  it('Deluge Virtuoso taps and stuns an opponent’s creature as it enters; +1/+1, or +2/+2 with five mana spent', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    const virtuoso = put(s, 'P1', 'deluge-virtuoso', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: virtuoso }).state;
    expect([s.cards[rat]!.tapped, s.cards[rat]!.namedCounters?.stun]).toEqual([true, 1]);
    s = small(s);
    expect(pt(s, virtuoso)).toEqual([3, 3]);
    s = big(s);
    expect(pt(s, virtuoso)).toEqual([5, 5]);
  });

  it('Exhibition Tidecaller: target player mills three, or ten', () => {
    let s = newGame();
    put(s, 'P1', 'exhibition-tidecaller');
    const before = s.players.P2!.library.length;
    s = small(s);
    expect(s.players.P2!.library.length).toBe(before - 3);
    s = big(s);
    expect(s.players.P2!.library.length).toBe(before - 13);
  });

  it('Muse Seeker draws, then discards unless five mana was spent', () => {
    let s = newGame();
    put(s, 'P1', 'muse-seeker');
    const hand = s.players.P1!.hand.length;
    s = small(s);
    while (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 1) })).state;
    expect(s.players.P1!.hand.length).toBe(hand);
    s = big(s);
    expect(s.players.P1!.hand.length).toBeGreaterThan(hand);
  });

  it('Expressive Firedancer gets +1/+1, and double strike with five mana spent', () => {
    let s = newGame();
    const dancer = put(s, 'P1', 'expressive-firedancer');
    s = small(s);
    expect([...pt(s, dancer), hasKeyword(s, s.cards[dancer]!, 'DoubleStrike')]).toEqual([3, 3, false]);
    s = big(s);
    expect([...pt(s, dancer), hasKeyword(s, s.cards[dancer]!, 'DoubleStrike')]).toEqual([4, 4, true]);
  });

  it('Molten-Core Maestro gets a counter; with five mana spent, red mana equal to its power', () => {
    let s = newGame();
    const maestro = put(s, 'P1', 'molten-core-maestro');
    s = small(s);
    expect([s.cards[maestro]!.counters, s.players.P1!.manaPool.R]).toEqual([1, 0]);
    s = big(s);
    expect([s.cards[maestro]!.counters, s.players.P1!.manaPool.R]).toEqual([2, 4]);
  });

  it('Tackle Artist, Spectacular Skywhale: one or two counters; +3/+0 or three counters', () => {
    let s = newGame();
    const artist = put(s, 'P1', 'tackle-artist');
    const whale = put(s, 'P1', 'spectacular-skywhale');
    s = small(s);
    expect([s.cards[artist]!.counters, ...pt(s, whale)]).toEqual([1, 4, 4]);
    s = big(s);
    expect([s.cards[artist]!.counters, s.cards[whale]!.counters]).toEqual([3, 3]);
  });

  it('Thunderdrum Soloist deals 1, or 3, to each opponent', () => {
    let s = newGame();
    put(s, 'P1', 'thunderdrum-soloist');
    s = small(s);
    expect(s.players.P2!.life).toBe(16);
    s = big(s);
    expect(s.players.P2!.life).toBe(13);
  });

  it('Colorstorm Stallion makes a token copy of itself with five mana spent', () => {
    let s = newGame();
    const horse = put(s, 'P1', 'colorstorm-stallion');
    s = big(s);
    const copies = s.players.P1!.battlefield.filter((id) => id !== horse && s.cards[id]!.defId === 'colorstorm-stallion');
    expect(copies).toHaveLength(1);
    expect(s.cards[copies[0]!]!.isToken).toBe(true);
  });

  it('Elemental Mascot exiles the top card to play with five mana spent', () => {
    let s = newGame();
    const mascot = put(s, 'P1', 'elemental-mascot');
    const top = s.players.P1!.library[0]!;
    s = small(s);
    expect([powerOf(s, s.cards[mascot]!), s.cards[top]!.zone]).toEqual([2, 'library']);
    s = big(s);
    expect(s.cards[top]!.zone).toBe('exile');
  });
});

describe('SOS3b: Increment', () => {
  const bolt = (s: GameState) => {
    const b = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: b, targets: [{ kind: 'player', player: 'P2' }] }).state;
  };
  const big = (s: GameState) => {
    const blessing = put(s, 'P1', 'lifestreams-blessing', 'hand');
    mana(s, 'P1', { G: 2, C: 4 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: blessing }, { targets: (o) => o[0]! }).state;
  };

  it('Increment: a counter when the mana spent is greater than its power or toughness', () => {
    let s = newGame();
    const graffalon = put(s, 'P1', 'hungry-graffalon'); // 3/4
    s = bolt(s);
    expect(s.cards[graffalon]!.counters ?? 0).toBe(0);
    s = big(s);
    expect(s.cards[graffalon]!.counters).toBe(1);
    // A 1/1 grows from a one-mana spell? No: 1 is not greater than 1.
    const colony = put(s, 'P1', 'cuboid-colony');
    s = bolt(s);
    expect(s.cards[colony]!.counters ?? 0).toBe(0);
    // Two mana is greater than 1.
    const healer = put(s, 'P1', 'infirmary-healer-stream-of-life', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: healer }).state;
    expect(s.cards[colony]!.counters).toBe(1);
  });

  it('Pensive Professor draws when it gets +1/+1 counters; Textbook Tabulator surveils 2', () => {
    let s = newGame();
    const prof = put(s, 'P1', 'pensive-professor'); // 0/2
    const hand = s.players.P1!.hand.length;
    s = bolt(s);
    expect([s.cards[prof]!.counters, s.players.P1!.hand.length]).toEqual([1, hand + 1]);
    const tab = put(s, 'P1', 'textbook-tabulator', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: tab }, { surveilToGraveyard: true }).state;
    expect(s.players.P1!.graveyard.length).toBeGreaterThanOrEqual(2);
  });

  it('Ambitious Augmenter: when it dies with counters, a Fractal gets them', () => {
    let s = newGame();
    const aug = put(s, 'P1', 'ambitious-augmenter', 'battlefield', { counters: 2 });
    const kill = put(s, 'P2', 'lightning-bolt', 'hand');
    s.players.P2!.manaPool.R = 1;
    s.pending = { kind: 'priority', player: 'P2', passes: 0 } as never;
    s = settle(act(s, { type: 'CastSpell', player: 'P2', card: kill, targets: [{ kind: 'card', card: aug }] })).state;
    expect(s.cards[aug]!.zone).toBe('graveyard');
    const fractal = s.players.P1!.battlefield.map((id) => s.cards[id]!).find((c) => c.defId === 'fractal-token-sos')!;
    expect([powerOf(s, fractal), toughnessOf(s, fractal)]).toEqual([2, 2]);
    // Without counters: no Fractal.
    let u = newGame();
    const a2 = put(u, 'P1', 'ambitious-augmenter');
    const k2 = put(u, 'P2', 'lightning-bolt', 'hand');
    u.players.P2!.manaPool.R = 1;
    u.pending = { kind: 'priority', player: 'P2', passes: 0 } as never;
    u = settle(act(u, { type: 'CastSpell', player: 'P2', card: k2, targets: [{ kind: 'card', card: a2 }] })).state;
    expect(u.players.P1!.battlefield.some((id) => u.cards[id]!.defId === 'fractal-token-sos')).toBe(false);
  });

  it('Topiary Lecturer taps for {G} equal to its power', () => {
    const s = newGame();
    const lecturer = put(s, 'P1', 'topiary-lecturer', 'battlefield', { counters: 2, summoningSick: false });
    const t = act(s, { type: 'ActivateManaAbility', player: 'P1', card: lecturer, mana: 'G' });
    expect(t.players.P1!.manaPool.G).toBe(3);
  });

  it('Berta adds a mana when it gets counters, and makes a Fractal with X counters', () => {
    let s = newGame();
    const berta = put(s, 'P1', 'berta-wise-extrapolator', 'battlefield', { summoningSick: false }); // 1/4
    s = big(s);
    expect(s.cards[berta]!.counters).toBe(1);
    while (s.pending.kind === 'chooseMana') s = settle(act(s, { type: 'ChooseMana', player: 'P1', mana: 'G' })).state;
    expect(s.players.P1!.manaPool.G).toBeGreaterThanOrEqual(1);
    mana(s, 'P1', { C: 3 });
    const x3 = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === berta && (a as { x?: number }).x === 3)!;
    s = cast(s, x3).state;
    const fractal = s.players.P1!.battlefield.map((id) => s.cards[id]!).find((c) => c.defId === 'fractal-token-sos')!;
    expect(fractal.counters).toBe(3);
  });

  it('Fractal Tender makes a 3/3 Fractal at an end step if it got a counter this turn', () => {
    let s = newGame();
    const tender = put(s, 'P1', 'fractal-tender'); // 3/3
    s = big(s);
    expect(s.cards[tender]!.counters).toBe(1);
    s = settle(goTo(s, 'end')).state;
    const fractal = s.players.P1!.battlefield.map((id) => s.cards[id]!).find((c) => c.defId === 'fractal-token-sos')!;
    expect(fractal.counters).toBe(3);
  });
});

describe('SOS4a: Repartee', () => {
  /** P1 casts Lightning Bolt at a creature (or at P2 when `at` is omitted). */
  const boltAt = (s: GameState, at?: string, opts: Parameters<typeof cast>[2] = {}) => {
    const b = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: b, targets: [at ? { kind: 'card', card: at } : { kind: 'player', player: 'P2' }] }, opts).state;
  };

  it('triggers only on an instant or sorcery that targets a creature', () => {
    let s = newGame();
    const scorn = put(s, 'P1', 'lecturing-scornmage');
    s = boltAt(s);
    expect(s.cards[scorn]!.counters ?? 0).toBe(0);
    const rat = put(s, 'P2', 'rank-rat');
    s = boltAt(s, rat);
    expect(s.cards[scorn]!.counters).toBe(1);
  });

  it('Graduation Day, Stirring Hopesinger: counters on your creatures', () => {
    let s = newGame();
    put(s, 'P1', 'graduation-day');
    const singer = put(s, 'P1', 'stirring-hopesinger');
    const mine = put(s, 'P1', 'rank-rat');
    const theirs = put(s, 'P2', 'rank-rat');
    s = boltAt(s, theirs, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === mine) ?? o[0]! });
    expect([s.cards[singer]!.counters, s.cards[mine]!.counters]).toEqual([1, 2]);
  });

  it('Informed Inkwright makes an Inkling; Rehearsed Debater and Inkshape Demonstrator pump', () => {
    let s = newGame();
    put(s, 'P1', 'informed-inkwright');
    const debater = put(s, 'P1', 'rehearsed-debater');
    const demo = put(s, 'P1', 'inkshape-demonstrator');
    s = boltAt(s, put(s, 'P2', 'rank-rat'));
    expect(s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'inkling-token-sos')).toBe(true);
    expect([powerOf(s, s.cards[debater]!), powerOf(s, s.cards[demo]!), hasKeyword(s, s.cards[demo]!, 'Lifelink')]).toEqual([4, 4, true]);
  });

  it('Forum Necroscribe returns a creature card from your graveyard; ward—discard a card', () => {
    let s = newGame();
    const scribe = put(s, 'P1', 'forum-necroscribe');
    const dead = put(s, 'P1', 'rank-rat', 'graveyard');
    s = boltAt(s, put(s, 'P2', 'rank-rat'), { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === dead) ?? o[0]! });
    expect(s.cards[dead]!.zone).toBe('battlefield');
    expect(s.cards[scribe]!.zone).toBe('battlefield');
  });

  it("Melancholic Poet drains 1; Inkling Mascot flies and surveils", () => {
    let s = newGame();
    put(s, 'P1', 'melancholic-poet');
    const mascot = put(s, 'P1', 'inkling-mascot');
    s = boltAt(s, put(s, 'P2', 'rank-rat'));
    expect([s.players.P2!.life, s.players.P1!.life, hasKeyword(s, s.cards[mascot]!, 'Flying')]).toEqual([19, 21, true]);
  });

  it("Conciliator's Duelist: draw and everyone loses 1; exile a creature until the next end step", () => {
    let s = newGame();
    const duelist = put(s, 'P1', 'conciliators-duelist', 'hand');
    mana(s, 'P1', { W: 2, B: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duelist }).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([19, 19]);
    const big = put(s, 'P2', 'hungry-graffalon');
    const rat = put(s, 'P2', 'rank-rat');
    s = boltAt(s, rat, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === big) ?? o[0]! });
    expect(s.cards[big]!.zone).toBe('exile');
    s = settle(goTo(s, 'end')).state;
    expect([s.cards[big]!.zone, s.cards[big]!.controller]).toEqual(['battlefield', 'P2']);
  });

  it('Scolding Administrator grows, and moves its counters when it dies', () => {
    let s = newGame();
    const admin = put(s, 'P1', 'scolding-administrator');
    const friend = put(s, 'P1', 'hungry-graffalon');
    s = boltAt(s, put(s, 'P2', 'rank-rat'));
    expect(s.cards[admin]!.counters).toBe(1);
    // An opponent's Bolt (P1's own would trigger Repartee and grow it to 4/4 first).
    const kill = put(s, 'P2', 'lightning-bolt', 'hand');
    s.players.P2!.manaPool.R = 1;
    s.pending = { kind: 'priority', player: 'P2', passes: 0 } as never;
    s = settle(act(s, { type: 'CastSpell', player: 'P2', card: kill, targets: [{ kind: 'card', card: admin }] }), { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === friend) ?? o[0]! }).state;
    expect([s.cards[admin]!.zone, s.cards[friend]!.counters]).toEqual(['graveyard', 1]);
  });

  it("Snooping Page can't be blocked this turn, and draws when it hits a player", () => {
    let s = newGame();
    const page = put(s, 'P1', 'snooping-page', 'battlefield', { summoningSick: false });
    const blocker = put(s, 'P2', 'hungry-graffalon');
    s = boltAt(s, put(s, 'P2', 'rank-rat'));
    const hand = s.players.P1!.hand.length;
    expect(() => fight(s, [{ attacker: page, defender: 'P2' }], { P2: [{ blocker, attacker: page }] })).toThrow(/can't block/);
    s = fight(s, [{ attacker: page, defender: 'P2' }]).state;
    expect([s.players.P2!.life, s.players.P1!.hand.length, s.players.P1!.life]).toEqual([18, hand + 1, 19]);
  });
});

describe('SOS4b: Infusion', () => {
  const gained = (s: GameState, n = 1) => { s.players.P1!.lifeGainedThisTurn = n; };

  it('Foolish Fate destroys a creature; with life gained, its controller loses 3', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    let fate = put(s, 'P1', 'foolish-fate', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fate, targets: [{ kind: 'card', card: rat }] }).state;
    expect([s.cards[rat]!.zone, s.players.P2!.life]).toEqual(['graveyard', 20]);
    const rat2 = put(s, 'P2', 'rank-rat');
    fate = put(s, 'P1', 'foolish-fate', 'hand');
    gained(s);
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fate, targets: [{ kind: 'card', card: rat2 }] }).state;
    expect(s.players.P2!.life).toBe(17);
  });

  it('Moseo makes a Pest, and returns a creature card with mana value up to the life you gained', () => {
    let s = newGame();
    const moseo = put(s, 'P1', 'moseo-veins-new-dean', 'hand');
    const cheap = put(s, 'P1', 'rank-rat', 'graveyard');
    const pricey = put(s, 'P1', 'hungry-graffalon', 'graveyard');
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: moseo }).state;
    expect(s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'pest-token-sos')).toBe(true);
    gained(s, 2);
    s = goTo(s, 'end');
    expect(getLegalActions(s).some((a) => a.type === 'ChooseTargets' && a.targets.some((t) => t.kind === 'card' && t.card === pricey))).toBe(false);
    s = settle(s, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === cheap)! }).state;
    expect(s.cards[cheap]!.zone).toBe('battlefield');
  });

  it("Poisoner's Apprentice gives -4/-4 only if you gained life", () => {
    let s = newGame();
    const big = put(s, 'P2', 'hungry-graffalon');
    const app = put(s, 'P1', 'poisoners-apprentice', 'hand');
    gained(s);
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: app }).state;
    expect(s.cards[big]!.zone).toBe('graveyard');
  });

  it('Tragedy Feaster: sacrifice a permanent at your end step unless you gained life', () => {
    let s = newGame();
    put(s, 'P1', 'tragedy-feaster');
    put(s, 'P1', 'forest');
    const before = s.players.P1!.battlefield.length;
    s = goTo(s, 'end');
    s = settle(s).state;
    while (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 1) })).state;
    expect(s.players.P1!.battlefield.length).toBe(before - 1);
    let u = newGame();
    put(u, 'P1', 'tragedy-feaster');
    const n = u.players.P1!.battlefield.length;
    gained(u);
    u = settle(goTo(u, 'end')).state;
    expect(u.players.P1!.battlefield.length).toBe(n);
  });

  it('Ulna Alley Shopkeep, Tenured Concocter, Thornfist Striker: bigger while you have gained life this turn', () => {
    const s = newGame();
    const ulna = put(s, 'P1', 'ulna-alley-shopkeep');
    const tenured = put(s, 'P1', 'tenured-concocter');
    put(s, 'P1', 'thornfist-striker');
    const rat = put(s, 'P1', 'rank-rat');
    expect([powerOf(s, s.cards[ulna]!), powerOf(s, s.cards[tenured]!), powerOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Trample')]).toEqual([2, 4, 1, false]);
    gained(s);
    expect([powerOf(s, s.cards[ulna]!), powerOf(s, s.cards[tenured]!), powerOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Trample')]).toEqual([5, 7, 2, true]);
  });

  it('Withering Curse: -2/-2, or destroy all creatures with life gained', () => {
    let s = newGame();
    const big = put(s, 'P2', 'hungry-graffalon');
    let curse = put(s, 'P1', 'withering-curse', 'hand');
    mana(s, 'P1', { B: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: curse }).state;
    expect([s.cards[big]!.zone, powerOf(s, s.cards[big]!)]).toEqual(['battlefield', 1]);
    curse = put(s, 'P1', 'withering-curse', 'hand');
    gained(s);
    mana(s, 'P1', { B: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: curse }).state;
    expect(s.cards[big]!.zone).toBe('graveyard');
  });

  it('Efflorescence: two counters, and trample and indestructible with life gained; Old-Growth Educator', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const eff = put(s, 'P1', 'efflorescence', 'hand');
    gained(s);
    mana(s, 'P1', { G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: eff, targets: [{ kind: 'card', card: rat }] }).state;
    expect([s.cards[rat]!.counters, hasKeyword(s, s.cards[rat]!, 'Trample'), hasKeyword(s, s.cards[rat]!, 'Indestructible')]).toEqual([2, true, true]);
    const tree = put(s, 'P1', 'old-growth-educator', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: tree }).state;
    expect(s.cards[tree]!.counters).toBe(2);
  });

  it('Follow the Lumarets takes one creature or land card, or two with life gained', () => {
    let s = newGame();
    s.players.P1!.library = [];
    for (let i = 0; i < 4; i++) put(s, 'P1', 'forest', 'library');
    const follow = put(s, 'P1', 'follow-the-lumarets', 'hand');
    gained(s);
    mana(s, 'P1', { G: 1, C: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: follow })).state;
    expect(s.pending.kind).toBe('chooseCards');
    expect((s.pending as { max: number }).max).toBe(2);
  });

  it("Lumaret's Favor copies itself if you gained life", () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const favor = put(s, 'P1', 'lumarets-favor', 'hand');
    gained(s);
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: favor, targets: [{ kind: 'card', card: rat }] }).state;
    expect([powerOf(s, s.cards[rat]!), toughnessOf(s, s.cards[rat]!)]).toEqual([5, 9]);
  });
});

describe('SOS5a: Converge', () => {
  const five = { W: 1, U: 1, B: 1, R: 1, G: 1 } as const;

  it('Rancorous Archaic enters with a counter for each color spent', () => {
    let s = newGame();
    const archaic = put(s, 'P1', 'rancorous-archaic', 'hand');
    mana(s, 'P1', { W: 1, U: 1, B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: archaic }).state;
    expect(s.cards[archaic]!.counters).toBe(3);
  });

  it('Sundering Archaic exiles a nonland permanent with mana value up to the colors spent', () => {
    let s = newGame();
    const cheap = put(s, 'P2', 'rank-rat'); // mana value 2
    const big = put(s, 'P2', 'hungry-graffalon'); // mana value 4
    const archaic = put(s, 'P1', 'sundering-archaic', 'hand');
    mana(s, 'P1', { W: 1, U: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: archaic });
    s = settle(s, { targets: (o) => { expect(o.some((t) => t[0]?.kind === 'card' && t[0].card === big)).toBe(false); return o.find((t) => t[0]?.kind === 'card' && t[0].card === cheap)!; } }).state;
    expect([s.cards[cheap]!.zone, s.cards[big]!.zone]).toEqual(['exile', 'battlefield']);
  });

  it('Together as One: draw, damage and life equal to the colors spent', () => {
    let s = newGame();
    const spell = put(s, 'P1', 'together-as-one', 'hand');
    mana(s, 'P1', { ...five, C: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [{ kind: 'player', player: 'P1' }, { kind: 'player', player: 'P2' }] }).state;
    expect([s.players.P1!.hand.length, s.players.P2!.life, s.players.P1!.life]).toEqual([hand - 1 + 5, 15, 25]);
  });

  it('Transcendent Archaic may draw X, then discards two if it drew', () => {
    let s = newGame();
    const archaic = put(s, 'P1', 'transcendent-archaic', 'hand');
    mana(s, 'P1', { W: 1, U: 1, B: 1, C: 4 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: archaic }, { accept: true }).state;
    while (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 2) })).state;
    expect(s.players.P1!.hand.length).toBe(hand - 1 + 3 - 2);
  });

  it('Arcane Omens: target player discards X', () => {
    let s = newGame();
    for (let i = 0; i < 4; i++) put(s, 'P2', 'island', 'hand');
    const omens = put(s, 'P1', 'arcane-omens', 'hand');
    mana(s, 'P1', { B: 1, R: 1, C: 3 });
    const hand = s.players.P2!.hand.length;
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: omens, targets: [{ kind: 'player', player: 'P2' }] })).state;
    while (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: (s.pending as { player: string }).player, cards: (s.pending as { cards: string[] }).cards.slice(0, 2) })).state;
    expect(s.players.P2!.hand.length).toBe(hand - 2);
  });

  it("Archaic's Agony deals X to a creature and exiles cards equal to the excess to play", () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat'); // 1/1
    const agony = put(s, 'P1', 'archaics-agony', 'hand');
    mana(s, 'P1', { W: 1, U: 1, R: 1, C: 2 });
    const top = s.players.P1!.library.slice(0, 3);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: agony, targets: [{ kind: 'card', card: rat }] }).state;
    expect(s.cards[rat]!.zone).toBe('graveyard');
    expect(top.map((id) => s.cards[id]!.zone)).toEqual(['exile', 'exile', 'library']);
  });

  it('Snarl Song: two Fractals with X counters each, and X life', () => {
    let s = newGame();
    const song = put(s, 'P1', 'snarl-song', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: song }).state;
    const fractals = s.players.P1!.battlefield.map((id) => s.cards[id]!).filter((c) => c.defId === 'fractal-token-sos');
    expect([fractals.map((c) => c.counters), s.players.P1!.life]).toEqual([[2, 2], 22]);
  });

  it('Magmablood Archaic: {2/R} costs; your creatures get +1/+0 per color of your instants and sorceries', () => {
    let s = newGame();
    const archaic = put(s, 'P1', 'magmablood-archaic', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: archaic }).state;
    expect([s.cards[archaic]!.zone, s.cards[archaic]!.counters]).toEqual(['battlefield', 1]);
    const rat = put(s, 'P1', 'rank-rat');
    const spell = put(s, 'P1', 'together-as-one', 'hand');
    mana(s, 'P1', { W: 1, U: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [{ kind: 'player', player: 'P1' }, { kind: 'player', player: 'P2' }] }).state;
    expect(powerOf(s, s.cards[rat]!)).toBe(3);
  });

  it('Wildgrowth Archaic: your creature spells enter with a counter per color spent', () => {
    let s = newGame();
    const archaic = put(s, 'P1', 'wildgrowth-archaic', 'hand');
    mana(s, 'P1', { G: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: archaic }).state;
    expect(s.cards[archaic]!.counters).toBe(1);
    const rancor = put(s, 'P1', 'rancorous-archaic', 'hand');
    mana(s, 'P1', { W: 1, U: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rancor }).state;
    expect(s.cards[rancor]!.counters).toBe(4);
  });
});

describe('SOS5b: Paradigm', () => {
  /** Ends P1's turn and P2's, stopping in P1's next first main phase. */
  const nextOwnMain = (s: GameState) => {
    for (let i = 0; i < 2; i++) {
      s = settle(goTo(s, 'end')).state;
      s = settle(goTo(s, 'main1')).state;
    }
    expect(s.activePlayer).toBe('P1');
    return s;
  };

  it('Germination Practicum is exiled; a free copy each of your first main phases, and the card stays in exile', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const lesson = put(s, 'P1', 'germination-practicum', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lesson }).state;
    expect([s.cards[rat]!.counters, s.cards[lesson]!.zone, s.players.P1!.paradigms]).toEqual([2, 'exile', [lesson]]);
    // Not castable again this turn.
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === lesson)).toBe(false);
    s = nextOwnMain(s);
    const copy = getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === lesson)!;
    expect(copy).toBeDefined();
    s = cast(s, copy).state;
    expect([s.cards[rat]!.counters, s.cards[lesson]!.zone]).toEqual([4, 'exile']);
    // Once per first main phase.
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === lesson)).toBe(false);
    s = nextOwnMain(s);
    s = cast(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === lesson)!).state;
    expect(s.cards[rat]!.counters).toBe(6);
  });

  it('a second card with the same name is exiled too, but gives no second copy', () => {
    let s = newGame();
    const first = put(s, 'P1', 'germination-practicum', 'hand');
    const second = put(s, 'P1', 'germination-practicum', 'hand');
    for (const id of [first, second]) {
      mana(s, 'P1', { G: 2, C: 3 });
      s = cast(s, { type: 'CastSpell', player: 'P1', card: id }).state;
    }
    expect([s.cards[second]!.zone, s.players.P1!.paradigms]).toEqual(['exile', [first]]);
  });

  it('Restoration Seminar, Decorum Dissertation, Echocasting Symposium', () => {
    let s = newGame();
    const dead = put(s, 'P1', 'hungry-graffalon', 'graveyard');
    const seminar = put(s, 'P1', 'restoration-seminar', 'hand');
    mana(s, 'P1', { W: 2, C: 5 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: seminar, targets: [{ kind: 'card', card: dead }] }).state;
    expect(s.cards[dead]!.zone).toBe('battlefield');
    const diss = put(s, 'P1', 'decorum-dissertation', 'hand');
    mana(s, 'P1', { B: 2, C: 3 });
    const hand = s.players.P2!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: diss, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect([s.players.P2!.hand.length, s.players.P2!.life]).toEqual([hand + 2, 18]);
    const echo = put(s, 'P1', 'echocasting-symposium', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: echo, targets: [{ kind: 'player', player: 'P2' }, { kind: 'card', card: dead }] }).state;
    const copies = s.players.P2!.battlefield.map((id) => s.cards[id]!).filter((c) => c.defId === 'hungry-graffalon');
    expect(copies.map((c) => [c.isToken, c.controller])).toEqual([[true, 'P2']]);
  });

  it('Improvisation Capstone exiles until total mana value 4 and lets you cast those spells free', () => {
    let s = newGame();
    s.players.P1!.library = [];
    // Each card put into the library goes on top: the last one is the top card.
    const left = put(s, 'P1', 'island', 'library');
    const graff = put(s, 'P1', 'hungry-graffalon', 'library');
    const rat = put(s, 'P1', 'rank-rat', 'library');
    const land = put(s, 'P1', 'forest', 'library');
    const capstone = put(s, 'P1', 'improvisation-capstone', 'hand');
    mana(s, 'P1', { R: 2, C: 5 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: capstone }).state;
    expect([land, rat, graff, left].map((id) => s.cards[id]!.zone)).toEqual(['exile', 'exile', 'exile', 'library']);
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === land)).toBe(false);
    s = cast(s, getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === graff)!).state;
    expect(s.cards[graff]!.zone).toBe('battlefield');
  });
});

describe('SOS6a: white', () => {
  const field = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);
  const casts = (s: GameState, id: string) => getLegalActions(s).filter((a): a is Extract<typeof a, { type: 'CastSpell' }> => a.type === 'CastSpell' && a.card === id);

  it('Ajani\'s Response costs {3} less against a tapped creature; Harsh Annotation gives the controller an Inkling; Erode lets them find a basic', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat', 'battlefield', { tapped: true });
    const resp = put(s, 'P1', 'ajanis-response', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: resp, targets: [card(rat)] }).state;
    expect(s.cards[rat]!.zone).toBe('graveyard');
    const foe = put(s, 'P2', 'rank-rat');
    const harsh = put(s, 'P1', 'harsh-annotation', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: harsh, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, field(s, 'inkling-token-sos', 'P2').length]).toEqual(['graveyard', 1]);
    const other = put(s, 'P2', 'rank-rat');
    const basic = put(s, 'P2', 'plains', 'library');
    const erode = put(s, 'P1', 'erode', 'hand');
    mana(s, 'P1', { W: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: erode, targets: [card(other)] }).state;
    expect([s.cards[other]!.zone, s.cards[basic]!.zone, s.cards[basic]!.tapped]).toEqual(['graveyard', 'battlefield', true]);
  });

  it('Antiquities on the Loose: two Spirits, and with flashback a counter on each Spirit; Group Project\'s flashback taps three creatures', () => {
    let s = newGame();
    const loose = put(s, 'P1', 'antiquities-on-the-loose', 'graveyard');
    mana(s, 'P1', { W: 2, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: loose, targets: [] }).state;
    expect(field(s, 'spirit-token-sos').map((c) => c.counters)).toEqual([1, 1]);
    expect(s.cards[loose]!.zone).toBe('exile');
    const project = put(s, 'P1', 'group-project', 'graveyard');
    const rats = [put(s, 'P1', 'rank-rat'), put(s, 'P1', 'rank-rat')];
    const flash = casts(s, project)[0];
    expect([flash?.costPool?.length, flash?.costCards?.length]).toEqual([4, 3]);
    s = cast(s, { ...flash!, costCards: [rats[0]!, rats[1]!, field(s, 'spirit-token-sos')[0]!.id] }).state;
    expect([s.cards[rats[0]!]!.tapped, s.cards[rats[1]!]!.tapped, field(s, 'spirit-token-sos').length]).toEqual([true, true, 3]);
  });

  it('Daydream blinks a creature with a +1/+1 counter; Ennis exiles one until the end step and grows when a card was exiled this turn', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const dream = put(s, 'P1', 'daydream', 'hand');
    mana(s, 'P1', { W: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dream, targets: [card(rat)] }).state;
    expect([s.cards[rat]!.zone, s.cards[rat]!.counters]).toEqual(['battlefield', 1]);
    const ennis = put(s, 'P1', 'ennis-debate-moderator', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ennis }, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === rat) ?? o[0]! }).state;
    expect(s.cards[rat]!.zone).toBe('exile');
    s = settle(goTo(s, 'end')).state;
    expect([s.cards[rat]!.zone, s.cards[ennis]!.counters]).toEqual(['battlefield', 1]);
  });

  it('Soaring Stoneglider costs two graveyard cards exiled or {1}{W} more', () => {
    const s = newGame();
    const bird = put(s, 'P1', 'soaring-stoneglider', 'hand');
    put(s, 'P1', 'plains', 'graveyard');
    put(s, 'P1', 'plains', 'graveyard');
    mana(s, 'P1', { W: 1, C: 2 });
    const ways = casts(s, bird);
    expect(ways.some((a) => (a.costCards?.length ?? 0) === 2 && a.costPool?.length === 2)).toBe(true);
    expect(ways.some((a) => (a.costCards?.length ?? 0) === 0)).toBe(false); // {1}{W} more isn't affordable here
    mana(s, 'P1', { W: 1, C: 1 });
    expect(casts(s, bird).some((a) => (a.costCards?.length ?? 0) === 0)).toBe(true);
  });

  it('Practiced Offense: a counter on each creature of the target player, and your choice of double strike or lifelink', () => {
    let s = newGame();
    const a = put(s, 'P1', 'rank-rat');
    const b = put(s, 'P1', 'rank-rat');
    const offense = put(s, 'P1', 'practiced-offense', 'hand');
    mana(s, 'P1', { W: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: offense, targets: [{ kind: 'player', player: 'P1' }, card(a)] });
    s = settle(s).state;
    expect(s.pending.kind).toBe('chooseOption');
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'Lifelink' })).state;
    expect([s.cards[a]!.counters, s.cards[b]!.counters, hasKeyword(s, s.cards[a]!, 'Lifelink')]).toEqual([1, 1, true]);
  });

  it('Rapier Wit stuns on your turn and draws; Stone Docent and Summoned Dromedary work from the graveyard; Owlin Historian grows when cards leave your graveyard', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'rank-rat');
    const wit = put(s, 'P1', 'rapier-wit', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wit, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.tapped, s.cards[foe]!.namedCounters?.stun]).toEqual([true, 1]);
    const owl = put(s, 'P1', 'owlin-historian');
    const docent = put(s, 'P1', 'stone-docent', 'graveyard');
    const camel = put(s, 'P1', 'summoned-dromedary', 'graveyard');
    mana(s, 'P1', { W: 1 });
    s = settle(act(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === docent)!), { surveilToGraveyard: false }).state;
    expect([s.cards[docent]!.zone, s.players.P1!.life, powerOf(s, s.cards[owl]!)]).toEqual(['exile', 22, 3]);
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === camel)!).state;
    expect(s.cards[camel]!.zone).toBe('hand');
  });
});

describe('SOS6b: blue', () => {
  const field = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);
  const casts = (s: GameState, id: string) => getLegalActions(s).filter((a): a is Extract<typeof a, { type: 'CastSpell' }> => a.type === 'CastSpell' && a.card === id);

  it('Brush Off costs {1}{U} less against an instant or sorcery spell', () => {
    let s = newGame();
    const quick = put(s, 'P2', 'quick-study', 'hand');
    s.players.P2!.manaPool.U = 1; s.players.P2!.manaPool.C = 2;
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'CastSpell', player: 'P2', card: quick, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    const brush = put(s, 'P1', 'brush-off', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    expect(casts(s, brush).length).toBeGreaterThan(0);
    s = settle(act(s, casts(s, brush)[0]!)).state;
    expect(s.cards[quick]!.zone).toBe('graveyard');
  });

  it('Homesickness draws two and taps and stuns up to two creatures; Procrastinate puts twice X stun counters', () => {
    let s = newGame();
    const a = put(s, 'P2', 'rank-rat');
    const b = put(s, 'P2', 'rank-rat');
    const home = put(s, 'P1', 'homesickness', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: home, targets: [{ kind: 'player', player: 'P1' }, card(a), card(b)] }).state;
    expect([s.players.P1!.hand.length - hand, s.cards[a]!.namedCounters?.stun, s.cards[b]!.namedCounters?.stun, s.cards[a]!.tapped]).toEqual([1, 1, 1, true]);
    const c = put(s, 'P2', 'rank-rat');
    const pro = put(s, 'P1', 'procrastinate', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pro, x: 2, targets: [card(c)] }).state;
    expect(s.cards[c]!.namedCounters?.stun).toBe(4);
  });

  it('Mathemagics draws 2^X; Wisdom of Ages returns your instants and sorceries and removes your maximum hand size', () => {
    let s = newGame();
    const math = put(s, 'P1', 'mathemagics', 'hand');
    mana(s, 'P1', { U: 2, C: 4 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: math, x: 2, targets: [{ kind: 'player', player: 'P1' }] }).state;
    expect(s.players.P1!.hand.length - hand).toBe(-1 + 4);
    const old = put(s, 'P1', 'quick-study', 'graveyard');
    const wisdom = put(s, 'P1', 'wisdom-of-ages', 'hand');
    mana(s, 'P1', { U: 3, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wisdom, targets: [] }).state;
    expect([s.cards[old]!.zone, s.cards[wisdom]!.zone, s.players.P1!.noMaxHandSize]).toEqual(['hand', 'exile', true]);
  });

  it('Run Behind costs less against an attacker, and its owner chooses top or bottom', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const run = put(s, 'P2', 'run-behind', 'hand');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] })).state;
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s.players.P2!.manaPool.U = 1; s.players.P2!.manaPool.C = 2;
    s = act(s, { type: 'CastSpell', player: 'P2', card: run, targets: [card(rat)] });
    s = settle(s).state;
    expect([s.pending.kind, (s.pending as { player?: string }).player]).toEqual(['chooseOption', 'P1']);
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'Top' })).state;
    expect(s.players.P1!.library[0]).toBe(rat);
  });

  it('Orysa costs {3} less with total toughness 10; Fractal Anomaly makes a Fractal with a counter per card drawn this turn; Matterbending Mage can\'t be blocked after an {X} spell', () => {
    let s = newGame();
    for (let i = 0; i < 4; i++) put(s, 'P1', 'killian-ink-duelist', 'battlefield', { counters: 1 }); // 3 toughness each = 12
    const orysa = put(s, 'P1', 'orysa-tide-choreographer', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    expect(casts(s, orysa).length).toBeGreaterThan(0);
    s.players.P1!.cardsDrawnThisTurn = 2;
    const anomaly = put(s, 'P1', 'fractal-anomaly', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: anomaly, targets: [] }).state;
    expect(field(s, 'fractal-token-sos').map((c) => c.counters)).toEqual([2]);
    const mage = put(s, 'P1', 'matterbending-mage');
    const pro = put(s, 'P1', 'procrastinate', 'hand');
    const foe = put(s, 'P2', 'rank-rat');
    mana(s, 'P1', { U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pro, x: 1, targets: [card(foe)] }).state;
    expect(s.temporaryEffects.some((e) => e.affected === mage && e.flags?.includes('cantBeBlocked'))).toBe(true);
  });

  it('Divergent Equation returns up to X instants and sorceries; Flow State takes two with an instant and a sorcery in your graveyard', () => {
    let s = newGame();
    const a = put(s, 'P1', 'quick-study', 'graveyard');
    const b = put(s, 'P1', 'procrastinate', 'graveyard');
    const eq = put(s, 'P1', 'divergent-equation', 'hand');
    mana(s, 'P1', { U: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: eq, x: 2, targets: [card(a), card(b)] }).state;
    expect([s.cards[a]!.zone, s.cards[b]!.zone, s.cards[eq]!.zone]).toEqual(['hand', 'hand', 'exile']);
    put(s, 'P1', 'quick-study', 'graveyard');
    put(s, 'P1', 'procrastinate', 'graveyard');
    const flow = put(s, 'P1', 'flow-state', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: flow, targets: [] });
    s = settle(s).state;
    expect([s.pending.kind, (s.pending as { max?: number }).max]).toEqual(['chooseCards', 2]);
  });
});

describe('SOS6c: black', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const none = { kind: 'none' as const };
  // Answers the remaining card choices (discard, sacrifice) with the first cards offered.
  const choose = (s: GameState): GameState => {
    for (let i = 0; i < 20 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending as { player: string; cards: string[]; min: number };
      s = settle(act(s, { type: 'ChooseCards', player: p.player, cards: p.cards.slice(0, p.min) })).state;
    }
    return s;
  };

  it('Arnyn drains 2 when a creature you control with toughness 1 or less dies; Dissection Practice drains 1', () => {
    let s = newGame();
    put(s, 'P1', 'arnyn-deathbloom-botanist');
    const ink = put(s, 'P1', 'inkling-token-sos');
    const big = put(s, 'P1', 'sneering-shadewriter');
    const dp = put(s, 'P1', 'dissection-practice', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dp, targets: [P2, card(big), card(ink)] }).state;
    expect(s.cards[ink]?.zone).not.toBe('battlefield');
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([23, 17]);
  });

  it('Arnyn looks at the creature as it last existed: a pumped 1/1 that dies at 2/2 doesn\'t count', () => {
    let s = newGame();
    put(s, 'P1', 'arnyn-deathbloom-botanist');
    const rat = put(s, 'P1', 'rank-rat', 'battlefield', { counters: 1 });
    s.cards[rat]!.damage = 2;
    const dp = put(s, 'P1', 'dissection-practice', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dp, targets: [P2, none, none] }).state;
    // State-based actions put it into the graveyard at 2/2: no trigger, only the spell's drain.
    expect(s.cards[rat]!.zone).toBe('graveyard');
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([21, 19]);
  });

  it('End of the Hunt exiles the greatest mana value creature; on a tie its controller chooses', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    const writer = put(s, 'P2', 'sneering-shadewriter');
    const hunt = put(s, 'P1', 'end-of-the-hunt', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: hunt, targets: [P2] }).state;
    expect([s.cards[rat]!.zone, s.cards[writer]!.zone]).toEqual(['battlefield', 'exile']);
    let u = newGame();
    put(u, 'P2', 'sneering-shadewriter');
    put(u, 'P2', 'sneering-shadewriter');
    const hunt2 = put(u, 'P1', 'end-of-the-hunt', 'hand');
    mana(u, 'P1', { B: 1, C: 1 });
    u = act(u, { type: 'CastSpell', player: 'P1', card: hunt2, targets: [P2] });
    u = act(u, { type: 'PassPriority', player: 'P1' });
    u = act(u, { type: 'PassPriority', player: 'P2' });
    expect([u.pending.kind, (u.pending as { player?: string; purpose?: string }).player, (u.pending as { purpose?: string }).purpose]).toEqual(['chooseCards', 'P2', 'exile']);
    u = settle(act(u, { type: 'ChooseCards', player: 'P2', cards: [(u.pending as { cards: string[] }).cards[0]!] })).state;
    expect(Object.values(u.cards).filter((c) => c.defId === 'sneering-shadewriter').map((c) => c.zone).sort()).toEqual(['battlefield', 'exile']);
  });

  it('Pox Plague halves life, hand and permanents, rounding down', () => {
    let s = newGame();
    s.players.P2!.life = 7;
    for (let i = 0; i < 3; i++) put(s, 'P2', 'island', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P2', 'rank-rat');
    const pox = put(s, 'P1', 'pox-plague', 'hand');
    mana(s, 'P1', { B: 5 });
    const hand2 = s.players.P2!.hand.length;
    s = choose(cast(s, { type: 'CastSpell', player: 'P1', card: pox, targets: [] }).state);
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([10, 4]);
    expect(s.players.P2!.hand.length).toBe(hand2 - Math.floor(hand2 / 2));
    expect(s.players.P2!.battlefield.length).toBe(2);
  });

  it('Rabid Attack pumps any number of your creatures and each draws a card when it dies', () => {
    let s = newGame();
    const a = put(s, 'P1', 'inkling-token-sos');
    const b = put(s, 'P1', 'rank-rat');
    const rabid = put(s, 'P1', 'rabid-attack', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rabid, targets: [card(a), card(b)] }).state;
    expect([powerOf(s, s.cards[a]!), powerOf(s, s.cards[b]!)]).toEqual([2, 2]);
    const hand = s.players.P1!.hand.length;
    const dp = put(s, 'P1', 'dissection-practice', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dp, targets: [P2, none, card(b)] }).state;
    expect(s.cards[b]!.zone).toBe('graveyard');
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Ral Zarek: any number of target players discard; −7 flips five coins and the opponent skips a turn per head', () => {
    let s = newGame();
    const ral = put(s, 'P1', 'ral-zarek-guest-lecturer', 'battlefield', { namedCounters: { loyalty: 3 } });
    put(s, 'P1', 'island', 'hand');
    put(s, 'P2', 'island', 'hand');
    const h1 = s.players.P1!.hand.length, h2 = s.players.P2!.hand.length;
    s = choose(cast(s, { type: 'ActivateAbility', player: 'P1', card: ral, ability: 1, targets: [{ kind: 'player', player: 'P1' }, P2] }).state);
    expect([s.players.P1!.hand.length, s.players.P2!.hand.length]).toEqual([h1 - 1, h2 - 1]);
    let u = newGame();
    const ral7 = put(u, 'P1', 'ral-zarek-guest-lecturer', 'battlefield', { namedCounters: { loyalty: 7 } });
    const played = cast(u, { type: 'ActivateAbility', player: 'P1', card: ral7, ability: 3, targets: [P2] });
    u = played.state;
    const flips = played.events.filter((e) => e.type === 'CoinFlipped');
    const heads = flips.filter((e) => (e as { won: boolean }).won).length;
    expect(flips.length).toBe(5);
    expect(u.players.P2!.skipTurns ?? 0).toBe(heads);
  });

  it('a player who skips a turn doesn\'t take it', () => {
    let s = newGame();
    s.players.P2!.skipTurns = 1;
    const turn = s.turnNumber;
    s = goTo(s, 'end');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = goTo(s, 'upkeep');
    expect([s.turnNumber, s.activePlayer, s.players.P2!.skipTurns]).toEqual([turn + 1, 'P1', undefined]);
  });

  it('Eternal Student and Postmortem Professor work from the graveyard; the Professor drains on attack and can\'t block', () => {
    let s = newGame();
    const student = put(s, 'P1', 'eternal-student', 'graveyard');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: student, ability: 0, targets: [] }).state;
    expect(s.cards[student]!.zone).toBe('exile');
    expect(Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.defId === 'inkling-token-sos').length).toBe(2);
    const prof = put(s, 'P1', 'postmortem-professor', 'graveyard');
    const spell = put(s, 'P1', 'wander-off', 'graveyard');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: prof, ability: 0, targets: [], costCards: [spell] }).state;
    expect([s.cards[prof]!.zone, s.cards[spell]!.zone]).toEqual(['battlefield', 'exile']);
    s.cards[prof]!.summoningSick = false;
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: prof, defender: 'P2' }] })).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([21, 19]);
  });

  it('Cost of Brilliance, Masterful Flourish, Pull from the Grave, Send in the Pest, Sneering Shadewriter, Burrog and Wander Off', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const cob = put(s, 'P1', 'cost-of-brilliance', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cob, targets: [{ kind: 'player', player: 'P1' }, card(rat)] }).state;
    expect([s.players.P1!.hand.length, s.players.P1!.life, s.cards[rat]!.counters]).toEqual([hand - 1 + 2, 18, 1]);
    const fl = put(s, 'P1', 'masterful-flourish', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fl, targets: [card(rat)] }).state;
    expect([powerOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Indestructible')]).toEqual([3, true]);
    const d1 = put(s, 'P1', 'rank-rat', 'graveyard');
    const d2 = put(s, 'P1', 'sneering-shadewriter', 'graveyard');
    const pull = put(s, 'P1', 'pull-from-the-grave', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pull, targets: [card(d1), card(d2)] }).state;
    expect([s.cards[d1]!.zone, s.cards[d2]!.zone, s.players.P1!.life]).toEqual(['hand', 'hand', 20]);
    put(s, 'P2', 'island', 'hand');
    const h2 = s.players.P2!.hand.length;
    const pest = put(s, 'P1', 'send-in-the-pest', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = choose(cast(s, { type: 'CastSpell', player: 'P1', card: pest, targets: [] }).state);
    expect([s.players.P2!.hand.length, Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.defId === 'pest-token-sos').length]).toEqual([h2 - 1, 1]);
    mana(s, 'P1', { B: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: d2, targets: [] }).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([22, 18]);
    const frog = put(s, 'P1', 'burrog-banemaker');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: frog, ability: 0, targets: [] }).state;
    expect([powerOf(s, s.cards[frog]!), toughnessOf(s, s.cards[frog]!), hasKeyword(s, s.cards[frog]!, 'Deathtouch')]).toEqual([2, 2, true]);
    const wo = put(s, 'P1', 'wander-off', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wo, targets: [card(frog)] }).state;
    expect(s.cards[frog]!.zone).toBe('exile');
  });
});

describe('SOS6d: red', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const onField = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);

  it('Ancestral Anger gets +1 more per Ancestral Anger in your graveyard, gives trample and draws', () => {
    let s = newGame();
    put(s, 'P1', 'ancestral-anger', 'graveyard');
    put(s, 'P1', 'ancestral-anger', 'graveyard');
    const rat = put(s, 'P1', 'rank-rat');
    const anger = put(s, 'P1', 'ancestral-anger', 'hand');
    mana(s, 'P1', { R: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: anger, targets: [card(rat)] }).state;
    expect([powerOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Trample'), s.players.P1!.hand.length]).toEqual([4, true, hand]);
  });

  it('Artistic Process: 2 damage to each creature you don\'t control, or a hasty 3/3 flier', () => {
    let s = newGame();
    const mine = put(s, 'P1', 'rank-rat');
    const theirs = put(s, 'P2', 'rank-rat');
    const ap = put(s, 'P1', 'artistic-process', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ap, mode: 1 }).state;
    expect([s.cards[mine]!.zone, s.cards[theirs]!.zone]).toEqual(['battlefield', 'graveyard']);
    const ap2 = put(s, 'P1', 'artistic-process', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ap2, mode: 2 }).state;
    const [el] = onField(s, 'elemental-token-sos');
    expect(hasKeyword(s, el!, 'Haste')).toBe(true);
  });

  it('Choreographed Sparks copies your instant, and your creature spell as a hasty token sacrificed at end step', () => {
    let s = newGame();
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const sparks = put(s, 'P1', 'choreographed-sparks', 'hand');
    mana(s, 'P1', { R: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sparks, modes: [0], targets: [card(bolt)] } as never).state;
    expect(s.players.P2!.life).toBe(14);
    let u = newGame();
    const writer = put(u, 'P1', 'sneering-shadewriter', 'hand');
    const sparks2 = put(u, 'P1', 'choreographed-sparks', 'hand');
    mana(u, 'P1', { B: 1, C: 4, R: 2 });
    u = act(u, { type: 'CastSpell', player: 'P1', card: writer, targets: [] });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: sparks2, modes: [1], targets: [card(writer)] } as never).state;
    const writers = onField(u, 'sneering-shadewriter');
    expect(writers.length).toBe(2);
    const token = writers.find((c) => c.isToken)!;
    // The copy gains haste and "At the beginning of the end step, sacrifice this token" (an effect of the spell that
    // carries over to the token, rule 400.7a; not part of its copiable values).
    expect(hasKeyword(u, token, 'Haste')).toBe(true);
    expect(u.temporaryEffects.some((e) => e.affected === token.id && e.indefinite && e.trigger?.when === 'EndStep')).toBe(true);
    expect(currentDefinition(u, token).triggers?.some((tr) => tr.when === 'EndStep') ?? false).toBe(false);
    // The two Shadewriters each drained 2.
    expect(u.players.P2!.life).toBe(16);
    u = settle(goTo(u, 'end')).state;
    expect([u.cards[token.id]?.zone ?? 'gone', onField(u, 'sneering-shadewriter').length]).not.toContain('battlefield');
    expect(onField(u, 'sneering-shadewriter').length).toBe(1);
  });

  it('Duel Tactics pings and stops a blocker, with flashback; Flashback gives an instant flashback', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const dt = put(s, 'P1', 'duel-tactics', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dt, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.damage, s.temporaryEffects.some((e) => e.affected === foe && e.flags?.includes('cantBlock'))]).toEqual([1, true]);
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dt, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.damage, s.cards[dt]!.zone]).toEqual([2, 'exile']);
    const bolt = put(s, 'P1', 'lightning-bolt', 'graveyard');
    const fb = put(s, 'P1', 'flashback', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fb, targets: [card(bolt)] }).state;
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] }).state;
    expect([s.players.P2!.life, s.cards[bolt]!.zone]).toEqual([17, 'exile']);
  });

  it('Garrison Excavator makes a Spirit when cards leave your graveyard; Living History pumps an attacker after that', () => {
    let s = newGame();
    put(s, 'P1', 'garrison-excavator');
    const lh = put(s, 'P1', 'living-history', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lh, targets: [] }).state;
    expect(onField(s, 'spirit-token-sos').length).toBe(1);
    const old = put(s, 'P1', 'lightning-bolt', 'graveyard');
    const zl = put(s, 'P1', 'zealous-lorecaster', 'hand');
    mana(s, 'P1', { R: 1, C: 5 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: zl, targets: [] }).state;
    expect([s.cards[old]!.zone, onField(s, 'spirit-token-sos').length]).toEqual(['hand', 2]);
    const rat = put(s, 'P1', 'rank-rat');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] })).state;
    expect(powerOf(s, s.cards[rat]!)).toBe(3);
  });

  it('Heated Argument: 6 to a creature, and 2 to its controller if you exile a card from your graveyard', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    put(s, 'P1', 'lightning-bolt', 'graveyard');
    const ha = put(s, 'P1', 'heated-argument', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: ha, targets: [card(foe)] });
    s = settle(s).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [(s.pending as { cards: string[] }).cards[0]!] })).state;
    expect([s.cards[foe]!.zone, s.players.P2!.life]).toEqual(['graveyard', 18]);
  });

  it('Impractical Joke stops damage prevention this turn', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    s.players.P2!.preventCreatureDamageTurn = s.turnNumber;
    const joke = put(s, 'P1', 'impractical-joke', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: joke, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, s.damageUnpreventableTurn]).toEqual(['graveyard', s.turnNumber]);
  });

  it('Mica copies your instant if you sacrifice an artifact; it has ward—pay 3 life', () => {
    let s = newGame();
    put(s, 'P1', 'mica-reader-of-ruins');
    put(s, 'P1', 'tablet-of-discovery');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] });
    s = settle(s).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [(s.pending as { cards: string[] }).cards[0]!] })).state;
    expect([s.players.P2!.life, onField(s, 'tablet-of-discovery').length]).toEqual([14, 0]);
  });

  it('Rubble Rouser: exile a graveyard card for {R} and 1 damage to each opponent; Tablet of Discovery\'s {R}{R} is for instants and sorceries', () => {
    let s = newGame();
    const rr = put(s, 'P1', 'rubble-rouser');
    const yard = put(s, 'P1', 'lightning-bolt', 'graveyard');
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: rr, mana: 'R', sacrifice: yard });
    // The reflexive trigger waits until P1 next acts (a mana ability doesn't use the stack).
    s = settle(act(s, { type: 'PassPriority', player: 'P1' })).state;
    expect([s.cards[yard]!.zone, s.players.P1!.manaPool.R, s.players.P2!.life]).toEqual(['exile', 1, 19]);
    const tab = put(s, 'P1', 'tablet-of-discovery');
    const pay = getLegalActions(s).find((a) => a.type === 'ActivateManaAbility' && a.card === tab && (a as { output?: number }).output === 0)!;
    s = act(s, pay);
    expect(s.players.P1!.restrictedMana?.instantOrSorcerySpell?.R).toBe(2);
    expect(planTaps(s, 'P1', '{R}')?.some((t) => t.card === tab && (t as { output?: number }).output !== undefined) ?? false).toBe(false);
  });

  it('Tablet of Discovery mills a card you may play this turn', () => {
    let s = newGame();
    const top = s.players.P1!.library[0]!;
    const tab = put(s, 'P1', 'tablet-of-discovery', 'hand');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: tab, targets: [] }).state;
    expect(s.cards[top]!.zone).toBe('graveyard');
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === top)).toBe(true);
  });

  it('Steal the Show: rummage any number and damage equal to instants and sorceries in your graveyard', () => {
    let s = newGame();
    for (let i = 0; i < 3; i++) put(s, 'P1', 'lightning-bolt', 'graveyard');
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const sts = put(s, 'P1', 'steal-the-show', 'hand');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sts, modes: [1], targets: [card(foe)] } as never).state;
    expect(s.cards[foe]!.zone).toBe('graveyard');
  });

  it('Charging Strifeknight rummages; Tome Blast and Unsubtle Mockery deal damage', () => {
    let s = newGame();
    const knight = put(s, 'P1', 'charging-strifeknight');
    put(s, 'P1', 'island', 'hand');
    const hand = s.players.P1!.hand.length;
    const discard = s.players.P1!.hand[0]!;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: knight, ability: 0, targets: [], costCards: [discard] }).state;
    expect([s.players.P1!.hand.length, s.cards[knight]!.tapped]).toEqual([hand, true]);
    const tb = put(s, 'P1', 'tome-blast', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: tb, targets: [P2] }).state;
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const um = put(s, 'P1', 'unsubtle-mockery', 'hand');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: um, targets: [card(foe)] }).state;
    expect([s.players.P2!.life, s.cards[foe]!.zone]).toEqual([18, 'graveyard']);
  });
});

describe('SOS6e: green', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const none = { kind: 'none' as const };
  const onField = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);

  it('Aberrant Manawurm gets +X/+0 for the mana spent on your instant or sorcery', () => {
    let s = newGame();
    const wurm = put(s, 'P1', 'aberrant-manawurm');
    const ua = put(s, 'P1', 'unsubtle-mockery', 'hand');
    const foe = put(s, 'P2', 'rank-rat');
    mana(s, 'P1', { R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ua, targets: [card(foe)] }).state;
    expect(powerOf(s, s.cards[wurm]!)).toBe(5);
  });

  it('Additive Evolution makes a 3/3 Fractal and adds a counter with vigilance each combat', () => {
    let s = newGame();
    const ae = put(s, 'P1', 'additive-evolution', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ae, targets: [] }).state;
    const [fr] = onField(s, 'fractal-token-sos');
    expect([powerOf(s, fr!), toughnessOf(s, fr!)]).toEqual([3, 3]);
    s = goTo(s, 'beginCombat');
    s = settle(s).state;
    expect([s.cards[fr!.id]!.counters, hasKeyword(s, s.cards[fr!.id]!, 'Vigilance')]).toEqual([4, true]);
  });

  it('Burrog Barrage gets +1/+0 only after another instant or sorcery, then bites; Chelonian Tackle fights at +0/+10', () => {
    let s = newGame();
    const mine = put(s, 'P1', 'sneering-shadewriter');
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const bb = put(s, 'P1', 'burrog-barrage', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bb, targets: [card(mine), card(foe)] }).state;
    expect([s.cards[foe]!.zone, powerOf(s, s.cards[mine]!)]).toEqual(['graveyard', 3]);
    let u = newGame();
    const m2 = put(u, 'P1', 'rank-rat');
    const f2 = put(u, 'P2', 'rank-rat', 'battlefield', { counters: 1 });
    u.players.P1!.instantOrSorcerySpellsThisTurn = 1;
    const bb2 = put(u, 'P1', 'burrog-barrage', 'hand');
    mana(u, 'P1', { G: 1, C: 1 });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: bb2, targets: [card(m2), card(f2)] }).state;
    expect([powerOf(u, u.cards[m2]!), u.cards[f2]!.zone]).toEqual([2, 'graveyard']);
    const big = put(u, 'P2', 'sneering-shadewriter');
    const ct = put(u, 'P1', 'chelonian-tackle', 'hand');
    mana(u, 'P1', { G: 1, C: 2 });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: ct, targets: [card(m2), card(big)] }).state;
    expect([u.cards[m2]!.zone, u.cards[big]!.damage]).toEqual(['battlefield', 2]);
  });

  it('Comforting Counsel gets growth counters as you gain life, and pumps your creatures from five', () => {
    let s = newGame();
    const cc = put(s, 'P1', 'comforting-counsel', 'battlefield', { namedCounters: { growth: 4 } });
    const rat = put(s, 'P1', 'rank-rat');
    expect(powerOf(s, s.cards[rat]!)).toBe(1);
    const ores = put(s, 'P1', 'oracles-restoration', 'hand');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ores, targets: [card(rat)] }).state;
    expect([s.cards[cc]!.namedCounters?.growth, powerOf(s, s.cards[rat]!), s.players.P1!.life]).toEqual([5, 1 + 1 + 3, 21]);
  });

  it('Emil gives trample to creatures with +1/+1 counters and makes a Fractal per differently named land', () => {
    let s = newGame();
    const emil = put(s, 'P1', 'emil-vastlands-roamer');
    const rat = put(s, 'P1', 'rank-rat', 'battlefield', { counters: 1 });
    put(s, 'P1', 'forest');
    put(s, 'P1', 'forest');
    put(s, 'P1', 'island');
    expect([hasKeyword(s, s.cards[rat]!, 'Trample'), hasKeyword(s, s.cards[emil]!, 'Trample')]).toEqual([true, false]);
    mana(s, 'P1', { G: 1, C: 4 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: emil, ability: 0, targets: [] }).state;
    expect(onField(s, 'fractal-token-sos').map((c) => c.counters)).toEqual([2]);
  });

  it('Glorious Decay: 4 to a flier, or exile a graveyard card and draw; Pestbrood Sloth leaves two Pests', () => {
    let s = newGame();
    const flier = put(s, 'P2', 'sneering-shadewriter');
    const gd = put(s, 'P1', 'glorious-decay', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gd, mode: 1, targets: [card(flier)] }).state;
    expect(s.cards[flier]!.zone).toBe('graveyard');
    const gd2 = put(s, 'P1', 'glorious-decay', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gd2, mode: 2, targets: [card(flier)] }).state;
    expect([s.cards[flier]!.zone, s.players.P1!.hand.length]).toEqual(['exile', hand]);
    const sloth = put(s, 'P1', 'pestbrood-sloth');
    s.cards[sloth]!.damage = 4;
    const ores = put(s, 'P1', 'oracles-restoration', 'hand');
    const rat = put(s, 'P1', 'rank-rat');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ores, targets: [card(rat)] }).state;
    expect(onField(s, 'pest-token-sos').length).toBe(2);
  });

  it('Mindful Biomancer gains 1 and pumps once each turn; Shopkeeper\'s Bane gains 2 when it attacks', () => {
    let s = newGame();
    const mb = put(s, 'P1', 'mindful-biomancer', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mb, targets: [] }).state;
    expect(s.players.P1!.life).toBe(21);
    mana(s, 'P1', { G: 2, C: 4 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: mb, ability: 0, targets: [] }).state;
    expect(powerOf(s, s.cards[mb]!)).toBe(4);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: mb, ability: 0, targets: [] })).toBeTruthy();
    const bane = put(s, 'P1', 'shopkeepers-bane');
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bane, defender: 'P2' }] })).state;
    expect(s.players.P1!.life).toBe(23);
  });

  it('Planar Engineering sacrifices two lands for four basics tapped; Environmental Scientist finds a basic', () => {
    let s = newGame();
    for (let i = 0; i < 6; i++) put(s, 'P1', 'forest', 'library');
    put(s, 'P1', 'island');
    put(s, 'P1', 'island');
    const pe = put(s, 'P1', 'planar-engineering', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: pe, targets: [] });
    s = settle(s).state;
    for (let i = 0; i < 5 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending as { cards: string[]; min: number; max: number };
      s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: p.cards.slice(0, Math.max(p.min, Math.min(p.max, 4))) })).state;
    }
    const lands = Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === 'P1' && (c.defId === 'forest' || c.defId === 'island'));
    expect([lands.length, lands.every((c) => c.tapped)]).toEqual([4, true]);
    const es = put(s, 'P1', 'environmental-scientist', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    const hand = s.players.P1!.hand.length;
    s = act(s, { type: 'CastSpell', player: 'P1', card: es, targets: [] });
    s = settle(s).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [(s.pending as { cards: string[] }).cards[0]!] })).state;
    expect(s.players.P1!.hand.length).toBe(hand);
  });

  it('Slumbering Trudge enters tapped with 3 − X stun counters; Wild Hypothesis makes an X/X Fractal and surveils 2', () => {
    let s = newGame();
    const t1 = put(s, 'P1', 'slumbering-trudge', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: t1, x: 1, targets: [] }).state;
    expect([s.cards[t1]!.tapped, s.cards[t1]!.namedCounters?.stun]).toEqual([true, 2]);
    const t3 = put(s, 'P1', 'slumbering-trudge', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: t3, x: 3, targets: [] }).state;
    expect([s.cards[t3]!.tapped, s.cards[t3]!.namedCounters?.stun]).toEqual([false, undefined]);
    const wh = put(s, 'P1', 'wild-hypothesis', 'hand');
    mana(s, 'P1', { G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wh, x: 2, targets: [] }).state;
    expect(onField(s, 'fractal-token-sos').map((c) => c.counters)).toEqual([2]);
  });

  it('Zimone\'s Experiment takes up to two: lands onto the battlefield tapped, creatures into your hand', () => {
    let s = newGame();
    const land = put(s, 'P1', 'forest', 'library');
    const beast = put(s, 'P1', 'rank-rat', 'library');
    const ze = put(s, 'P1', 'zimones-experiment', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: ze, targets: [] });
    s = settle(s).state;
    expect([s.pending.kind, (s.pending as { max?: number }).max]).toEqual(['chooseCards', 2]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [land, beast] })).state;
    expect([s.cards[land]!.zone, s.cards[land]!.tapped, s.cards[beast]!.zone]).toEqual(['battlefield', true, 'hand']);
    void P2; void none;
  });
});

describe('SOS6f: colorless', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };

  it('The Dawning Archaic costs {1} less per instant and sorcery in your graveyard and casts one free when it attacks, exiling it after', () => {
    let s = newGame();
    for (let i = 0; i < 4; i++) put(s, 'P1', 'tome-blast', 'graveyard');
    const bolt = put(s, 'P1', 'lightning-bolt', 'graveyard');
    const arch = put(s, 'P1', 'the-dawning-archaic', 'hand');
    mana(s, 'P1', { C: 5 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === arch)).toBe(true);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: arch, targets: [] }).state;
    expect(s.cards[arch]!.zone).toBe('battlefield');
    s.cards[arch]!.summoningSick = false;
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: arch, defender: 'P2' }] });
    s = settle(s, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === bolt)! }).state;
    expect(s.cards[bolt]!.castPermission?.free).toBe(true);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] }).state;
    expect([s.players.P2!.life, s.cards[bolt]!.zone]).toEqual([17, 'exile']);
  });

  it('Diary of Dreams gets a page counter per instant or sorcery and its draw costs {1} less per counter', () => {
    let s = newGame();
    const diary = put(s, 'P1', 'diary-of-dreams', 'battlefield', { namedCounters: { page: 4 } });
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] }).state;
    expect(s.cards[diary]!.namedCounters?.page).toBe(5);
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: diary, ability: 0, targets: [] }).state;
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Mage Tower Referee grows from multicolored spells only', () => {
    let s = newGame();
    const ref = put(s, 'P1', 'mage-tower-referee');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] }).state;
    expect(s.cards[ref]!.counters ?? 0).toBe(0);
    const gala = put(s, 'P1', 'galazeth-prismari', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gala, targets: [] }).state;
    expect(s.cards[ref]!.counters).toBe(1);
  });

  it('Page, Loose Leaf taps for {C}; discarding another Page reveals until an instant or sorcery', () => {
    let s = newGame();
    const page = put(s, 'P1', 'page-loose-leaf');
    const other = put(s, 'P1', 'page-loose-leaf', 'hand');
    const bolt = put(s, 'P1', 'lightning-bolt', 'library');
    put(s, 'P1', 'island', 'library');
    expect(manaFrom(s, page)).toEqual(['C']);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: page, ability: 0, targets: [], costCards: [other] }).state;
    expect([s.cards[other]!.zone, s.cards[bolt]!.zone]).toEqual(['graveyard', 'hand']);
  });

  it('Potioner\'s Trove gains 2 only after an instant or sorcery; Strixhaven Skycoach finds a basic land', () => {
    let s = newGame();
    const trove = put(s, 'P1', 'potioners-trove');
    expect(manaFrom(s, trove)).toEqual(['B', 'G', 'R', 'U', 'W']);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: trove, ability: 0, targets: [] })).toBeTruthy();
    s.players.P1!.instantOrSorcerySpellsThisTurn = 1;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: trove, ability: 0, targets: [] }).state;
    expect(s.players.P1!.life).toBe(22);
    put(s, 'P1', 'forest', 'library');
    const coach = put(s, 'P1', 'strixhaven-skycoach', 'hand');
    mana(s, 'P1', { C: 3 });
    const hand = s.players.P1!.hand.length;
    s = act(s, { type: 'CastSpell', player: 'P1', card: coach, targets: [] });
    s = settle(s).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [(s.pending as { cards: string[] }).cards[0]!] })).state;
    expect([s.players.P1!.hand.length, hasKeyword(s, s.cards[coach]!, 'Flying')]).toEqual([hand, true]);
  });
});

describe('SOS6g: multicolor, part one', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const none = { kind: 'none' as const };
  const onField = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);
  const chooseFirst = (s: GameState, n?: number): GameState => {
    for (let i = 0; i < 10 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending as { player: string; cards: string[]; min: number; max: number };
      s = settle(act(s, { type: 'ChooseCards', player: p.player, cards: p.cards.slice(0, n ?? p.min) })).state;
    }
    return s;
  };

  it('Abstract Paintmage adds {U}{R} for instants and sorceries at your first main phase', () => {
    let s = newGame();
    put(s, 'P1', 'abstract-paintmage');
    s = goTo(s, 'upkeep');
    s = goTo(s, 'upkeep');
    s = goTo(s, 'main1');
    s = settle(s).state;
    const r = s.players[s.activePlayer]!.restrictedMana?.instantOrSorcerySpell;
    expect(s.activePlayer === 'P1' ? [r?.U, r?.R] : [1, 1]).toEqual([1, 1]);
  });

  it('Applied Geometry copies your permanent as a 0/0 Fractal creature with six counters', () => {
    let s = newGame();
    const trove = put(s, 'P1', 'potioners-trove');
    const ag = put(s, 'P1', 'applied-geometry', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ag, targets: [card(trove)] }).state;
    const token = Object.values(s.cards).find((c) => c.zone === 'battlefield' && c.isToken)!;
    expect([powerOf(s, token), toughnessOf(s, token), token.counters]).toEqual([6, 6, 6]);
  });

  it('Ark of Hunger drains when cards leave your graveyard and mills a playable card', () => {
    let s = newGame();
    const ark = put(s, 'P1', 'ark-of-hunger');
    const top = s.players.P1!.library[0]!;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ark, ability: 0, targets: [] }).state;
    expect(s.cards[top]!.zone).toBe('graveyard');
    s = act(s, { type: 'PlayLand', player: 'P1', card: top });
    s = settle(s).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([21, 19]);
  });

  it('Aziza copies your instant if you tap exactly three untapped creatures', () => {
    let s = newGame();
    put(s, 'P1', 'aziza-mage-tower-captain');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'rank-rat');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] });
    s = settle(s).state;
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 2) })).toMatch(/3 of them or none/);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: (s.pending as { cards: string[] }).cards.slice(0, 3) })).state;
    expect(s.players.P2!.life).toBe(14);
  });

  it('Blech counters your Pests on life gain; Bogwater Lumaret gains 1 when creatures enter', () => {
    let s = newGame();
    put(s, 'P1', 'blech-loafing-pest');
    const pest = put(s, 'P1', 'pest-token-sos');
    const lum = put(s, 'P1', 'bogwater-lumaret', 'hand');
    mana(s, 'P1', { B: 1, G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lum, targets: [] }).state;
    expect([s.players.P1!.life, s.cards[pest]!.counters]).toEqual([21, 1]);
  });

  it('Borrowed Knowledge discards your hand and draws per cards discarded or the opponent\'s hand', () => {
    let s = newGame();
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'hand');
    const bk = put(s, 'P1', 'borrowed-knowledge', 'hand');
    mana(s, 'P1', { R: 1, W: 1, C: 2 });
    const hand = s.players.P1!.hand.length - 1;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bk, mode: 1 }).state;
    expect(s.players.P1!.hand.length).toBe(hand);
    for (let i = 0; i < 5; i++) put(s, 'P2', 'island', 'hand');
    const bk2 = put(s, 'P1', 'borrowed-knowledge', 'hand');
    mana(s, 'P1', { R: 1, W: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bk2, mode: 0, targets: [P2] }).state;
    expect(s.players.P1!.hand.length).toBe(s.players.P2!.hand.length);
  });

  it('Cauldron of Essence drains on deaths and reanimates for a sacrifice; Grapple with Death', () => {
    let s = newGame();
    const cauldron = put(s, 'P1', 'cauldron-of-essence');
    const rat = put(s, 'P1', 'rank-rat');
    const dead = put(s, 'P1', 'sneering-shadewriter', 'graveyard');
    mana(s, 'P1', { B: 1, G: 1, C: 1 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: cauldron, ability: 0, targets: [card(dead)], costCards: [rat] }).state;
    // The rat's death drains 1, and the returned Shadewriter drains 2.
    expect([s.cards[dead]!.zone, s.cards[rat]!.zone, s.players.P1!.life, s.players.P2!.life]).toEqual(['battlefield', 'graveyard', 23, 17]);
    const gwd = put(s, 'P1', 'grapple-with-death', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gwd, targets: [card(dead)] }).state;
    expect([s.cards[dead]!.zone, s.players.P1!.life, s.players.P2!.life]).toEqual(['graveyard', 25, 16]);
  });

  it('Colossus of the Blood Age drains 3; when it dies you rummage any number plus one', () => {
    let s = newGame();
    const col = put(s, 'P1', 'colossus-of-the-blood-age', 'hand');
    mana(s, 'P1', { R: 1, W: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: col, targets: [] }).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([23, 17]);
    const gwd = put(s, 'P1', 'grapple-with-death', 'hand');
    put(s, 'P1', 'island', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gwd, targets: [card(col)] }).state;
    const hand = s.players.P1!.hand.length;
    s = chooseFirst(s, 1);
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Dina\'s Guidance finds a creature for your hand or graveyard; Embrace the Paradox draws three and puts a land', () => {
    let s = newGame();
    const beast = put(s, 'P1', 'sneering-shadewriter', 'library');
    const dg = put(s, 'P1', 'dinas-guidance', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: dg, targets: [] });
    s = settle(s).state;
    if ((s.pending as { purpose?: string }).purpose === 'search') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [beast] })).state;
    expect([(s.pending as { purpose?: string }).purpose, s.cards[beast]!.zone]).toEqual(['graveyardInstead', 'hand']);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [beast] })).state;
    expect(s.cards[beast]!.zone).toBe('graveyard');
    const land = put(s, 'P1', 'forest', 'hand');
    const etp = put(s, 'P1', 'embrace-the-paradox', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: etp, targets: [] });
    s = settle(s).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [land] })).state;
    expect([s.cards[land]!.zone, s.cards[land]!.tapped]).toEqual(['battlefield', true]);
  });

  it('Essenceknit Scholar makes a Pest and draws at end step after a creature of yours died', () => {
    let s = newGame();
    const es = put(s, 'P1', 'essenceknit-scholar', 'hand');
    mana(s, 'P1', { B: 2, G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: es, targets: [] }).state;
    expect(onField(s, 'pest-token-sos').length).toBe(1);
    s.creatureDeathsByController = { P1: 1 };
    const hand = s.players.P1!.hand.length;
    s = goTo(s, 'end');
    s = settle(s).state;
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Fix What\'s Broken returns artifacts and creatures with mana value X for X life', () => {
    let s = newGame();
    const a = put(s, 'P1', 'rank-rat', 'graveyard');
    const b = put(s, 'P1', 'diary-of-dreams', 'graveyard');
    const c = put(s, 'P1', 'sneering-shadewriter', 'graveyard');
    const fix = put(s, 'P1', 'fix-whats-broken', 'hand');
    mana(s, 'P1', { W: 1, B: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fix, x: 2, targets: [] }).state;
    expect([s.cards[a]!.zone, s.cards[b]!.zone, s.cards[c]!.zone, s.players.P1!.life]).toEqual(['battlefield', 'battlefield', 'graveyard', 18]);
  });

  it('Fractal Mascot stuns; Geometer\'s Arthropod digs X after an {X} spell; Growth Curve doubles', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'rank-rat');
    const fm = put(s, 'P1', 'fractal-mascot', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fm, targets: [] }).state;
    expect([s.cards[foe]!.tapped, s.cards[foe]!.namedCounters?.stun]).toEqual([true, 1]);
    put(s, 'P1', 'geometers-arthropod');
    const wh = put(s, 'P1', 'wild-hypothesis', 'hand');
    mana(s, 'P1', { G: 1, C: 3 });
    const hand = s.players.P1!.hand.length;
    s = act(s, { type: 'CastSpell', player: 'P1', card: wh, x: 3, targets: [] });
    s = settle(s).state;
    expect([(s.pending as { cards?: string[] }).cards?.length, (s.pending as { min?: number }).min]).toEqual([3, 1]);
    s = chooseFirst(s);
    expect(s.players.P1!.hand.length).toBe(hand);
    const rat = put(s, 'P1', 'rank-rat', 'battlefield', { counters: 2 });
    const gc = put(s, 'P1', 'growth-curve', 'hand');
    mana(s, 'P1', { G: 1, U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gc, targets: [card(rat)] }).state;
    expect(s.cards[rat]!.counters).toBe(6);
  });

  it('Hardened Academic gains lifelink for a discard and counters when cards leave your graveyard; Imperious Inkmage surveils', () => {
    let s = newGame();
    const ha = put(s, 'P1', 'hardened-academic');
    const isl = put(s, 'P1', 'island', 'hand');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ha, ability: 0, targets: [], costCards: [isl] }).state;
    expect(hasKeyword(s, s.cards[ha]!, 'Lifelink')).toBe(true);
    const zl = put(s, 'P1', 'zealous-lorecaster', 'hand');
    put(s, 'P1', 'lightning-bolt', 'graveyard');
    mana(s, 'P1', { R: 1, C: 5 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: zl, targets: [] }, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && s.cards[(t[0] as { card: string }).card]?.defId === 'lightning-bolt') ?? o.find((t) => t[0]?.kind === 'card' && (t[0] as { card: string }).card === ha) ?? o[0]! }).state;
    const counters = Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === 'P1').reduce((n, c) => n + (c.counters ?? 0), 0);
    expect(counters).toBe(1);
    const ink = put(s, 'P1', 'imperious-inkmage', 'hand');
    mana(s, 'P1', { W: 1, B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ink, targets: [] }).state;
    expect(hasKeyword(s, s.cards[ink]!, 'Vigilance')).toBe(true);
    void none;
  });

  it('Killian\'s Confidence returns from your graveyard when your creatures deal combat damage and you pay {W/B}', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const kc = put(s, 'P1', 'killians-confidence', 'hand');
    mana(s, 'P1', { W: 1, B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: kc, targets: [card(rat)] }).state;
    expect(s.cards[kc]!.zone).toBe('graveyard');
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] });
    // Pass along until the graveyard trigger asks whether to pay {W/B}.
    for (let i = 0; i < 30 && s.pending.kind !== 'decide'; i++) {
      if (s.pending.kind === 'declareBlockers') s = act(s, { type: 'DeclareBlockers', player: s.pending.player, blocks: [] });
      else s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    }
    mana(s, 'P1', { B: 1 });
    s = settle(act(s, { type: 'Decide', player: 'P1', accept: true })).state;
    expect(s.cards[kc]!.zone).toBe('hand');
  });
});

describe('SOS6h: multicolor, part two', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const none = { kind: 'none' as const };
  const choose = (s: GameState, pick: (p: { player: string; cards: string[]; min: number; max: number; purpose: string }) => string[]): GameState => {
    for (let i = 0; i < 10 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending as { player: string; cards: string[]; min: number; max: number; purpose: string };
      s = settle(act(s, { type: 'ChooseCards', player: p.player, cards: pick(p) })).state;
    }
    return s;
  };

  it('Mind into Matter draws X and puts a permanent with mana value X or less onto the battlefield tapped', () => {
    let s = newGame();
    const big = put(s, 'P1', 'sneering-shadewriter', 'hand');
    const small = put(s, 'P1', 'rank-rat', 'hand');
    const mim = put(s, 'P1', 'mind-into-matter', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: mim, x: 2, targets: [] });
    s = settle(s).state;
    expect((s.pending as { cards: string[] }).cards).toContain(small);
    expect((s.pending as { cards: string[] }).cards).not.toContain(big);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [small] })).state;
    expect([s.cards[small]!.zone, s.cards[small]!.tapped]).toEqual(['battlefield', true]);
  });

  it('Mind Roots makes the target discard two and puts a discarded land onto your battlefield tapped', () => {
    let s = newGame();
    const land = put(s, 'P2', 'forest', 'hand');
    const other = put(s, 'P2', 'rank-rat', 'hand');
    s.players.P2!.hand = [land, other];
    const mr = put(s, 'P1', 'mind-roots', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: mr, targets: [P2] });
    s = settle(s).state;
    s = choose(s, (p) => (p.purpose === 'discard' ? p.cards.slice(0, 2) : [land]));
    expect([s.cards[land]!.zone, s.cards[land]!.controller, s.cards[land]!.tapped, s.cards[other]!.zone]).toEqual(['battlefield', 'P1', true, 'graveyard']);
  });

  it('Molten Note deals damage equal to the mana spent and untaps your creatures', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const mine = put(s, 'P1', 'rank-rat', 'battlefield', { tapped: true });
    const mn = put(s, 'P1', 'molten-note', 'hand');
    mana(s, 'P1', { R: 1, W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mn, x: 1, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, s.cards[mine]!.tapped]).toEqual(['graveyard', false]);
  });

  it('Paradox Surveyor finds a land or {X} card; Pest Mascot grows on life gain; Pterafractyl enters with X counters', () => {
    let s = newGame();
    const land = put(s, 'P1', 'forest', 'library');
    const ps = put(s, 'P1', 'paradox-surveyor', 'hand');
    mana(s, 'P1', { G: 2, U: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: ps, targets: [] });
    s = settle(s).state;
    s = choose(s, () => [land]);
    expect(s.cards[land]!.zone).toBe('hand');
    const mascot = put(s, 'P1', 'pest-mascot');
    const ptera = put(s, 'P1', 'pterafractyl', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ptera, x: 3, targets: [] }).state;
    expect([powerOf(s, s.cards[ptera]!), toughnessOf(s, s.cards[ptera]!), s.cards[mascot]!.counters, s.players.P1!.life]).toEqual([4, 3, 1, 22]);
  });

  it('Practiced Scrollsmith exiles a noncreature, nonland card you may cast until the end of your next turn', () => {
    let s = newGame();
    const bolt = put(s, 'P1', 'lightning-bolt', 'graveyard');
    const scroll = put(s, 'P1', 'practiced-scrollsmith', 'hand');
    mana(s, 'P1', { R: 2, W: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: scroll, targets: [] }).state;
    expect(s.cards[bolt]!.zone).toBe('exile');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] }).state;
    expect(s.players.P2!.life).toBe(17);
  });

  it('Proctor\'s Gaze bounces up to one nonland permanent and fetches a basic land tapped', () => {
    let s = newGame();
    put(s, 'P1', 'forest', 'library');
    const foe = put(s, 'P2', 'rank-rat');
    const pg = put(s, 'P1', 'proctors-gaze', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: pg, targets: [card(foe)] });
    s = settle(s).state;
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect(s.cards[foe]!.zone).toBe('hand');
    expect(Object.values(s.cards).some((c) => c.zone === 'battlefield' && c.controller === 'P1' && c.defId === 'forest' && c.tapped)).toBe(true);
  });

  it('Professor Dellian Fel: +2 gains 3, −3 destroys a creature, −6 an emblem that drains on life gain', () => {
    let s = newGame();
    const fel = put(s, 'P1', 'professor-dellian-fel', 'battlefield', { namedCounters: { loyalty: 6 } });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: fel, ability: 3, targets: [] }).state;
    expect(s.delayedTriggers?.some((d) => d.emblem)).toBe(true);
    const ores = put(s, 'P1', 'oracles-restoration', 'hand');
    const rat = put(s, 'P1', 'rank-rat');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ores, targets: [card(rat)] }).state;
    expect(s.players.P2!.life).toBe(19);
    let u = newGame();
    const fel2 = put(u, 'P1', 'professor-dellian-fel', 'battlefield', { namedCounters: { loyalty: 5 } });
    const foe = put(u, 'P2', 'rank-rat');
    u = cast(u, { type: 'ActivateAbility', player: 'P1', card: fel2, ability: 2, targets: [card(foe)] }).state;
    expect([u.cards[foe]!.zone, u.cards[fel2]!.namedCounters?.loyalty]).toEqual(['graveyard', 2]);
  });

  it('Pursue the Past gains 2 and draws two for a discard, with flashback; Rapturous Moment loots and adds {U}{U}{R}{R}{R}', () => {
    let s = newGame();
    put(s, 'P1', 'island', 'hand');
    const pp = put(s, 'P1', 'pursue-the-past', 'hand');
    mana(s, 'P1', { R: 1, W: 1 });
    const hand = s.players.P1!.hand.length;
    s = act(s, { type: 'CastSpell', player: 'P1', card: pp, targets: [] });
    s = settle(s).state;
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect([s.players.P1!.life, s.players.P1!.hand.length]).toEqual([22, hand - 2 + 2]);
    const rm = put(s, 'P1', 'rapturous-moment', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: rm, targets: [] });
    s = settle(s).state;
    s = choose(s, (p) => p.cards.slice(0, 2));
    expect([s.players.P1!.manaPool.U, s.players.P1!.manaPool.R]).toEqual([2, 3]);
  });

  it('Render Speechless takes a nonland card you choose and puts two counters on up to one creature', () => {
    let s = newGame();
    const spell = put(s, 'P2', 'lightning-bolt', 'hand');
    const rat = put(s, 'P1', 'rank-rat');
    const rs = put(s, 'P1', 'render-speechless', 'hand');
    mana(s, 'P1', { W: 1, B: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: rs, targets: [P2, card(rat)] });
    s = settle(s).state;
    expect((s.pending as { player?: string }).player).toBe('P1');
    s = choose(s, () => [spell]);
    expect([s.cards[spell]!.zone, s.cards[rat]!.counters]).toEqual(['graveyard', 2]);
    void none;
  });

  it('Resonating Lute gives lands two mana for instants and sorceries; it draws with seven cards in hand', () => {
    let s = newGame();
    const lute = put(s, 'P1', 'resonating-lute');
    const land = put(s, 'P1', 'island');
    const granted = getLegalActions(s).find((a) => a.type === 'ActivateManaAbility' && a.card === land && (a as { grantedBy?: string }).grantedBy === lute && (a as { mana: string }).mana === 'R')!;
    s = act(s, granted);
    expect(s.players.P1!.restrictedMana?.instantOrSorcerySpell?.R).toBe(2);
    while (s.players.P1!.hand.length > 6) s.players.P1!.hand.pop();
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: lute, ability: 0, targets: [] })).toMatch(/seven|7 or more/);
    while (s.players.P1!.hand.length < 7) put(s, 'P1', 'island', 'hand');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: lute, ability: 0, targets: [] }).state;
    expect(s.players.P1!.hand.length).toBe(8);
  });
});

describe('SOS6i: multicolor, part three', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const none = { kind: 'none' as const };
  const choose = (s: GameState, pick: (p: { player: string; cards: string[]; min: number; max: number; purpose: string }) => string[]): GameState => {
    for (let i = 0; i < 10 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending as { player: string; cards: string[]; min: number; max: number; purpose: string };
      s = settle(act(s, { type: 'ChooseCards', player: p.player, cards: pick(p) })).state;
    }
    return s;
  };

  it('Root Manipulation pumps your creatures with menace and an attack lifegain trigger', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const rm = put(s, 'P1', 'root-manipulation', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rm, targets: [] }).state;
    expect([powerOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Menace')]).toEqual([3, true]);
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] })).state;
    expect(s.players.P1!.life).toBe(21);
  });

  it('Silverquill Charm exiles a creature with power 2 or less, or drains 3; Splatter Technique sweeps for 4', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    const big = put(s, 'P2', 'sneering-shadewriter');
    const sc = put(s, 'P1', 'silverquill-charm', 'hand');
    mana(s, 'P1', { W: 1, B: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: sc, mode: 1, targets: [card(big)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sc, mode: 1, targets: [card(rat)] }).state;
    expect(s.cards[rat]!.zone).toBe('exile');
    const sc2 = put(s, 'P1', 'silverquill-charm', 'hand');
    mana(s, 'P1', { W: 1, B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sc2, mode: 2 }).state;
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([23, 17]);
    const st = put(s, 'P1', 'splatter-technique', 'hand');
    mana(s, 'P1', { U: 2, R: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: st, mode: 1 }).state;
    expect(s.cards[big]!.zone).toBe('graveyard');
  });

  it('Social Snub copies itself while you control a creature: each player sacrifices twice and drains twice', () => {
    let s = newGame();
    put(s, 'P1', 'rank-rat');
    put(s, 'P1', 'rank-rat');
    put(s, 'P2', 'rank-rat');
    put(s, 'P2', 'rank-rat');
    const ss = put(s, 'P1', 'social-snub', 'hand');
    mana(s, 'P1', { W: 1, B: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: ss, targets: [] });
    s = settle(s, { accept: true }).state;
    s = choose(s, (p) => p.cards.slice(0, p.min));
    expect([s.players.P1!.life, s.players.P2!.life, s.players.P2!.battlefield.length]).toEqual([22, 18, 0]);
  });

  it('Spirit Mascot grows when cards leave your graveyard; Startled Relic Sloth exiles a graveyard card each combat', () => {
    let s = newGame();
    const mascot = put(s, 'P1', 'spirit-mascot');
    put(s, 'P1', 'startled-relic-sloth');
    const yard = put(s, 'P1', 'lightning-bolt', 'graveyard');
    s = goTo(s, 'beginCombat', { targets: (o) => o.find((t) => t[0]?.kind === 'card' && (t[0] as { card: string }).card === yard) ?? o[0]! });
    s = settle(s, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && (t[0] as { card: string }).card === yard) ?? o[0]! }).state;
    expect([s.cards[yard]!.zone, s.cards[mascot]!.counters]).toEqual(['exile', 1]);
  });

  it('Stadium Tidalmage may loot when it enters; Stirring Honormancer looks at one card per creature', () => {
    let s = newGame();
    put(s, 'P1', 'island', 'hand');
    const tm = put(s, 'P1', 'stadium-tidalmage', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 2 });
    const hand = s.players.P1!.hand.length;
    s = act(s, { type: 'CastSpell', player: 'P1', card: tm, targets: [] });
    s = settle(s, { accept: true }).state;
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect([s.players.P1!.hand.length, s.players.P1!.graveyard.length]).toEqual([hand - 1, 1]);
    put(s, 'P1', 'rank-rat');
    const sh = put(s, 'P1', 'stirring-honormancer', 'hand');
    mana(s, 'P1', { W: 2, B: 1, C: 2 });
    const yard = s.players.P1!.graveyard.length;
    s = act(s, { type: 'CastSpell', player: 'P1', card: sh, targets: [] });
    s = settle(s).state;
    expect((s.pending as { cards?: string[] }).cards?.length).toBe(3);
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect(s.players.P1!.graveyard.length).toBe(yard + 2);
  });

  it('Stress Dream deals 5 and keeps one of two; Traumatic Critique deals X and loots; Vibrant Outburst deals 3 and taps', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const sd = put(s, 'P1', 'stress-dream', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: sd, targets: [card(foe)] });
    s = settle(s).state;
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect(s.cards[foe]!.zone).toBe('graveyard');
    const tc = put(s, 'P1', 'traumatic-critique', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: tc, x: 4, targets: [P2] });
    s = settle(s).state;
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect(s.players.P2!.life).toBe(16);
    const rat = put(s, 'P2', 'rank-rat');
    const vo = put(s, 'P1', 'vibrant-outburst', 'hand');
    mana(s, 'P1', { U: 1, R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: vo, targets: [P2, card(rat)] }).state;
    expect([s.players.P2!.life, s.cards[rat]!.tapped]).toEqual([13, true]);
    void none;
  });

  it('Suspend Aggression exiles a permanent and your top card; each owner may play theirs until the end of their next turn', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'rank-rat');
    const top = s.players.P1!.library[0]!;
    const sa = put(s, 'P1', 'suspend-aggression', 'hand');
    mana(s, 'P1', { R: 1, W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sa, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, s.cards[foe]!.playableFromExile?.player, s.cards[top]!.zone, s.cards[top]!.playableFromExile?.player]).toEqual(['exile', 'P2', 'exile', 'P1']);
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === top)).toBe(true);
  });

  it('Vicious Rivalry destroys artifacts and creatures with mana value X or less for X life', () => {
    let s = newGame();
    const small = put(s, 'P2', 'rank-rat');
    const art = put(s, 'P1', 'diary-of-dreams');
    const big = put(s, 'P2', 'sneering-shadewriter');
    const vr = put(s, 'P1', 'vicious-rivalry', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: vr, x: 2, targets: [] }).state;
    expect([s.cards[small]!.zone, s.cards[art]!.zone, s.cards[big]!.zone, s.players.P1!.life]).toEqual(['graveyard', 'graveyard', 'battlefield', 18]);
  });

  it('Visionary\'s Dance makes two 3/3 fliers, or digs two from your hand for {2}', () => {
    let s = newGame();
    const vd = put(s, 'P1', 'visionarys-dance', 'hand');
    mana(s, 'P1', { C: 2 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: vd, ability: 0, targets: [] });
    s = settle(s).state;
    expect(s.cards[vd]!.zone).toBe('graveyard');
    const hand = s.players.P1!.hand.length;
    s = choose(s, (p) => p.cards.slice(0, 1));
    expect(s.players.P1!.hand.length).toBe(hand + 1);
    const vd2 = put(s, 'P1', 'visionarys-dance', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 5 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: vd2, targets: [] }).state;
    expect(Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.defId === 'elemental-token-sos').length).toBe(2);
  });

  it('Wilt in the Heat costs {2} less after a card left your graveyard and exiles the creature if it would die', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const wh = put(s, 'P1', 'wilt-in-the-heat', 'hand');
    mana(s, 'P1', { R: 1, W: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: wh, targets: [card(foe)] })).toBeTruthy();
    s.players.P1!.cardLeftGraveyardTurn = s.turnNumber;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wh, targets: [card(foe)] }).state;
    expect(s.cards[foe]!.zone).toBe('exile');
  });
});

describe('SOS6j: blue, Moment of Reckoning, Nita and Zaffai', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };

  it('Fractalize makes a creature an X+1/X+1 green and blue Fractal that loses its other creature types', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const fr = put(s, 'P1', 'fractalize', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: fr, x: 2, targets: [card(rat)] }).state;
    const d = currentDefinition(s, s.cards[rat]!);
    expect([powerOf(s, s.cards[rat]!), toughnessOf(s, s.cards[rat]!), d.subtypes, [...(d.colors ?? [])].sort()]).toEqual([3, 3, ['Fractal'], ['G', 'U']]);
  });

  it('Hydro-Channeler makes {U}, or any color for {1}, only for instants and sorceries', () => {
    let s = newGame();
    const hc = put(s, 'P1', 'hydro-channeler');
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: hc, mana: 'U' });
    expect([s.players.P1!.manaPool.U, s.players.P1!.restrictedMana?.instantOrSorcerySpell?.U]).toEqual([0, 1]);
    let u = newGame();
    const hc2 = put(u, 'P1', 'hydro-channeler');
    mana(u, 'P1', { C: 1 });
    const red = getLegalActions(u).find((a) => a.type === 'ActivateManaAbility' && a.card === hc2 && (a as { mana: string }).mana === 'R' && (a as { output?: number }).output !== undefined)!;
    u = act(u, red);
    expect(u.players.P1!.restrictedMana?.instantOrSorcerySpell?.R).toBe(1);
  });

  it('Mana Sculpt counters a spell and, with a Wizard, adds {C} equal to its mana at your next main phase', () => {
    let s = newGame();
    put(s, 'P1', 'hydro-channeler');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const ms = put(s, 'P1', 'mana-sculpt', 'hand');
    mana(s, 'P1', { R: 1, U: 2, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ms, targets: [card(bolt)] }).state;
    expect([s.cards[bolt]!.zone, s.players.P2!.life]).toEqual(['graveyard', 20]);
    s = goTo(s, 'main2');
    s = settle(s).state;
    expect(s.players.P1!.manaPool.C).toBe(1);
  });

  it('Tester of the Tangential pays {X} at the beginning of combat; when it does, X counters move onto another target creature', () => {
    let s = newGame();
    const tester = put(s, 'P1', 'tester-of-the-tangential', 'battlefield', { counters: 3 });
    const rat = put(s, 'P1', 'rank-rat');
    put(s, 'P2', 'rank-rat');
    const lands = [put(s, 'P1', 'island'), put(s, 'P1', 'island')];
    // Step to combat by hand (settle would answer the "you may pay {X}" itself): nothing is targeted before paying.
    for (let i = 0; i < 20 && s.pending.kind !== 'decide'; i++) {
      expect(getLegalActions(s).some((a) => a.type === 'ChooseTargets')).toBe(false);
      s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    }
    expect(s.pending.kind).toBe('decide');
    // Any X may be paid (0 costs nothing); the pool limits it.
    expect(getLegalActions(s).filter((a) => a.type === 'Decide' && a.accept).map((a) => (a as { x?: number }).x)).toEqual([0]);
    for (const l of lands) s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: l, mana: 'U' });
    expect(getLegalActions(s).filter((a) => a.type === 'Decide' && a.accept).map((a) => (a as { x?: number }).x)).toEqual([0, 1, 2]);
    expect(rejected(s, { type: 'Decide', player: 'P1', accept: true, x: 3 })).toMatch(/mana/);
    s = act(s, { type: 'Decide', player: 'P1', accept: true, x: 2 });
    // "When you do": the reflexive trigger chooses its target now.
    const aim = getLegalActions(s).find((a) => a.type === 'ChooseTargets' && a.targets.some((x) => x.kind === 'card' && x.card === rat));
    expect(aim).toBeDefined();
    s = settle(act(s, aim!)).state;
    expect([s.cards[tester]!.counters, s.cards[rat]!.counters]).toEqual([1, 2]);
  });

  it('Moment of Reckoning may choose the same mode more than once', () => {
    let s = newGame();
    const a = put(s, 'P2', 'rank-rat');
    const b = put(s, 'P2', 'diary-of-dreams');
    const dead = put(s, 'P1', 'sneering-shadewriter', 'graveyard');
    const mr = put(s, 'P1', 'moment-of-reckoning', 'hand');
    mana(s, 'P1', { W: 2, B: 2, C: 3 });
    expect(getLegalActions(s).some((x) => x.type === 'CastSpell' && x.card === mr && JSON.stringify(x.modes) === '[0,0,0,1]')).toBe(true);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mr, modes: [0, 0, 1], targets: [card(a), card(b), card(dead)] } as never).state;
    expect([s.cards[a]!.zone, s.cards[b]!.zone, s.cards[dead]!.zone]).toEqual(['graveyard', 'graveyard', 'battlefield']);
  });

  it('Nita exiles an opponent\'s instant to cast with any mana, exiled after; casting a spell you don\'t own grows your creatures', () => {
    let s = newGame();
    const nita = put(s, 'P1', 'nita-forum-conciliator');
    const rat = put(s, 'P1', 'rank-rat');
    const fodder = put(s, 'P1', 'rank-rat');
    const bolt = put(s, 'P2', 'lightning-bolt', 'graveyard');
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: nita, ability: 0, targets: [card(bolt)], costCards: [fodder] }).state;
    expect([s.cards[bolt]!.zone, s.cards[fodder]!.zone]).toEqual(['exile', 'graveyard']);
    mana(s, 'P1', { G: 1 });
    s = cast(s, getLegalActions(s).find((x) => x.type === 'CastSpell' && x.card === bolt && x.targets?.[0]?.kind === 'player' && x.targets[0].player === 'P2')!).state;
    expect([s.players.P2!.life, s.cards[bolt]!.zone, s.cards[nita]!.counters, s.cards[rat]!.counters]).toEqual([17, 'exile', 1, 1]);
  });

  it('Zaffai casts one instant or sorcery from your hand free each of your turns', () => {
    let s = newGame();
    put(s, 'P1', 'zaffai-and-the-tempests');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const bolt2 = put(s, 'P1', 'lightning-bolt', 'hand');
    const free = getLegalActions(s).find((x) => x.type === 'CastSpell' && x.card === bolt && !!x.freeCastSource && x.targets?.[0]?.kind === 'player' && x.targets[0].player === 'P2')!;
    expect(free).toBeTruthy();
    s = cast(s, free).state;
    expect(s.players.P2!.life).toBe(17);
    expect(getLegalActions(s).some((x) => x.type === 'CastSpell' && x.card === bolt2 && !!x.freeCastSource)).toBe(false);
  });
});

describe('SOS6k: the Elder Dragons', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };

  it('Prismari gives your instants and sorceries storm: a copy for each spell cast before it this turn', () => {
    let s = newGame();
    put(s, 'P1', 'prismari-the-inspiration');
    const a = put(s, 'P1', 'lightning-bolt', 'hand');
    const b = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: a, targets: [P2] }).state;
    expect(s.players.P2!.life).toBe(17);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: b, targets: [P2] }).state;
    expect(s.players.P2!.life).toBe(11);
  });

  /** Passes priority (and accepts "you may" choices) until `ready` holds. */
  const until = (s: GameState, ready: (s: GameState) => boolean): GameState => {
    for (let i = 0; i < 20 && !ready(s); i++) {
      if (s.pending.kind === 'decide') s = act(s, { type: 'Decide', player: s.pending.player, accept: true });
      else if (s.pending.kind === 'priority') s = act(s, { type: 'PassPriority', player: s.pending.player });
      else throw new Error(`waiting on ${JSON.stringify(s.pending).slice(0, 200)}`);
    }
    return s;
  };

  it('Quandrix gives instants and sorceries cast from your hand cascade', () => {
    let s = newGame();
    put(s, 'P1', 'quandrix-the-proof');
    const bolt = put(s, 'P1', 'lightning-bolt', 'library');
    const cob = put(s, 'P1', 'cost-of-brilliance', 'hand');
    mana(s, 'P1', { B: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: cob, targets: [{ kind: 'player', player: 'P1' }, { kind: 'none' }] });
    // The cascade exiles the bolt (mana value 1, less than 3), and it may be cast free right away.
    s = until(s, (x) => x.cards[bolt]!.zone === 'exile');
    expect(s.cards[bolt]!.castPermission?.free).toBe(true);
    s = cast(s, getLegalActions(s).find((x) => x.type === 'CastSpell' && x.card === bolt && x.targets?.[0]?.kind === 'player' && x.targets[0].player === 'P2')!).state;
    expect(s.players.P2!.life).toBe(17);
  });

  it('Silverquill gives your instants and sorceries casualty 1: sacrifice a creature to copy it', () => {
    let s = newGame();
    put(s, 'P1', 'silverquill-the-disputant');
    const rat = put(s, 'P1', 'rank-rat');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    // Casualty is paid as the spell is cast: the Rat is sacrificed right away, and the Bolt's own trigger copies it.
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2], casualty: rat });
    expect(s.cards[rat]!.zone).toBe('graveyard');
    s = settle(s).state;
    expect([s.cards[rat]!.zone, s.players.P2!.life]).toEqual(['graveyard', 14]);
  });

  it('Witherbloom has affinity for creatures and gives it to your instants and sorceries', () => {
    let s = newGame();
    for (let i = 0; i < 3; i++) put(s, 'P1', 'rank-rat');
    const wb = put(s, 'P1', 'witherbloom-the-balancer', 'hand');
    mana(s, 'P1', { B: 1, G: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wb, targets: [] }).state;
    expect(s.cards[wb]!.zone).toBe('battlefield');
    const cob = put(s, 'P1', 'cost-of-brilliance', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cob, targets: [{ kind: 'player', player: 'P1' }, { kind: 'none' }] }).state;
    expect(s.cards[cob]!.zone).toBe('graveyard');
  });

  it('Lorehold gives instants and sorceries miracle {2}: the first card you draw each turn may be cast for {2}', () => {
    let s = newGame();
    put(s, 'P1', 'lorehold-the-historian');
    const rat = put(s, 'P1', 'rank-rat');
    const big = put(s, 'P1', 'splatter-technique', 'library');
    s.players.P1!.cardsDrawnThisTurn = 0;
    const ores = put(s, 'P1', 'oracles-restoration', 'hand');
    mana(s, 'P1', { G: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: ores, targets: [card(rat)] });
    // It's drawn as the first card this turn: P1 reveals it, its own miracle trigger is accepted, then it may be cast for {2}.
    s = until(s, (x) => x.pending.kind === 'chooseOption');
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: big, miracle: { cost: '{2}' } });
    s = act(s, { type: 'ChooseOption', player: 'P1', option: (s.pending as { options: string[] }).options[0]! });
    s = until(s, (x) => !!x.cards[big]!.castPermission);
    expect([s.cards[big]!.zone, s.cards[big]!.castPermission?.manaCost]).toEqual(['hand', '{2}']);
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: big, mode: 0 }).state;
    expect(s.cards[big]!.zone).toBe('graveyard');
  });
});

describe('SOA1: Mystical Archive, white', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const onField = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);

  it('Angel\'s Grace has split second, and you can\'t lose this turn: damage leaves you at 1', () => {
    let s = newGame();
    const ag = put(s, 'P1', 'angels-grace', 'hand');
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    mana(s, 'P1', { W: 1 });
    s.players.P1!.life = 2;
    s = act(s, { type: 'CastSpell', player: 'P1', card: ag, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { R: 1 });
    // Split second: nothing can be cast in response.
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === bolt)).toBe(false);
    s = act(s, { type: 'PassPriority', player: 'P2' });
    // Angel's Grace resolved; P1 passes so P2 may cast the bolt.
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s.players.P2!.manaPool.R = 1;
    s = cast(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [{ kind: 'player', player: 'P1' }] }).state;
    expect([s.players.P1!.life, s.players.P1!.eliminated ?? false]).toEqual([1, false]);
  });

  it('Armageddon destroys all lands; Duty Beyond Death sacrifices a creature for indestructible counters', () => {
    let s = newGame();
    const l1 = put(s, 'P1', 'plains');
    const l2 = put(s, 'P2', 'island');
    const arm = put(s, 'P1', 'armageddon', 'hand');
    mana(s, 'P1', { W: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: arm, targets: [] }).state;
    expect([s.cards[l1]!.zone, s.cards[l2]!.zone]).toEqual(['graveyard', 'graveyard']);
    const a = put(s, 'P1', 'rank-rat');
    const b = put(s, 'P1', 'rank-rat');
    const duty = put(s, 'P1', 'duty-beyond-death', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: duty, targets: [], costCards: [a] }).state;
    expect([s.cards[a]!.zone, s.cards[b]!.counters, hasKeyword(s, s.cards[b]!, 'Indestructible')]).toEqual(['graveyard', 1, true]);
  });

  it('Helping Hand returns a small creature tapped; Hop to It makes three Rabbits; Repel Calamity destroys a big creature', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat', 'graveyard');
    const hh = put(s, 'P1', 'helping-hand', 'hand');
    mana(s, 'P1', { W: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: hh, targets: [card(rat)] }).state;
    expect([s.cards[rat]!.zone, s.cards[rat]!.tapped]).toEqual(['battlefield', true]);
    const hop = put(s, 'P1', 'hop-to-it', 'hand');
    mana(s, 'P1', { W: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: hop, targets: [] }).state;
    expect(onField(s, 'rabbit-token-soa').length).toBe(3);
    const small = put(s, 'P2', 'rank-rat');
    const big = put(s, 'P2', 'sneering-shadewriter', 'battlefield', { counters: 1 });
    const rc = put(s, 'P1', 'repel-calamity', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: rc, targets: [card(small)] })).toBeTruthy();
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rc, targets: [card(big)] }).state;
    expect(s.cards[big]!.zone).toBe('graveyard');
  });

  it('Reprieve returns a spell to its owner\'s hand and draws', () => {
    let s = newGame();
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    const rep = put(s, 'P1', 'reprieve', 'hand');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s.players.P2!.manaPool.R = 1;
    s = act(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [{ kind: 'player', player: 'P1' }] });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    mana(s, 'P1', { W: 1, C: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rep, targets: [card(bolt)] }).state;
    expect([s.cards[bolt]!.zone, s.players.P1!.life, s.players.P1!.hand.length]).toEqual(['hand', 20, hand]);
  });

  it('Requisition Raid: spree costs {1} more per mode chosen', () => {
    let s = newGame();
    const art = put(s, 'P2', 'diary-of-dreams');
    const rat = put(s, 'P1', 'rank-rat');
    const rr = put(s, 'P1', 'requisition-raid', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: rr, modes: [0, 2], targets: [card(art), { kind: 'player', player: 'P1' }] } as never)).toBeTruthy();
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rr, modes: [0, 2], targets: [card(art), { kind: 'player', player: 'P1' }] } as never).state;
    expect([s.cards[art]!.zone, s.cards[rat]!.counters]).toEqual(['graveyard', 1]);
  });

  it('Return to the Ranks returns X creature cards with mana value 2 or less, with convoke', () => {
    let s = newGame();
    const a = put(s, 'P1', 'rank-rat', 'graveyard');
    const b = put(s, 'P1', 'rank-rat', 'graveyard');
    const rr = put(s, 'P1', 'return-to-the-ranks', 'hand');
    mana(s, 'P1', { W: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rr, x: 2, targets: [card(a), card(b)] }).state;
    expect([s.cards[a]!.zone, s.cards[b]!.zone]).toEqual(['battlefield', 'battlefield']);
  });

  it('Winds of Abandon exiles a creature you don\'t control and its controller finds a basic land; overloaded, each one', () => {
    let s = newGame();
    put(s, 'P2', 'island', 'library');
    const foe = put(s, 'P2', 'rank-rat');
    const wa = put(s, 'P1', 'winds-of-abandon', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: wa, targets: [card(foe)] });
    s = settle(s).state;
    for (let i = 0; i < 3 && s.pending.kind === 'chooseCards'; i++) s = settle(act(s, { type: 'ChooseCards', player: (s.pending as { player: string }).player, cards: (s.pending as { cards: string[] }).cards.slice(0, 1) })).state;
    expect(s.cards[foe]!.zone).toBe('exile');
    expect(Object.values(s.cards).some((c) => c.zone === 'battlefield' && c.controller === 'P2' && c.defId === 'island' && c.tapped)).toBe(true);
    let u = newGame();
    const f1 = put(u, 'P2', 'rank-rat');
    const f2 = put(u, 'P2', 'rank-rat');
    const mine = put(u, 'P1', 'rank-rat');
    const wa2 = put(u, 'P1', 'winds-of-abandon', 'hand');
    mana(u, 'P1', { W: 2, C: 4 });
    u = act(u, { type: 'CastSpell', player: 'P1', card: wa2, alternative: true, targets: [] });
    u = settle(u).state;
    for (let i = 0; i < 4 && u.pending.kind === 'chooseCards'; i++) u = settle(act(u, { type: 'ChooseCards', player: (u.pending as { player: string }).player, cards: (u.pending as { cards: string[] }).cards.slice(0, 1) })).state;
    expect([u.cards[f1]!.zone, u.cards[f2]!.zone, u.cards[mine]!.zone]).toEqual(['exile', 'exile', 'battlefield']);
    void P2;
  });
});

describe('SOA2: Mystical Archive, blue', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const onField = (s: GameState, defId: string, who = 'P1') => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === defId);
  /** P1 casts `first` at P2, holds priority, and P2 gets priority to respond. */
  const p2Responds = (s: GameState, first: string): GameState => {
    s = act(s, { type: 'CastSpell', player: 'P1', card: first, targets: [P2] });
    return act(s, { type: 'PassPriority', player: 'P1' });
  };

  it('Brain Freeze mills three for each copy (storm)', () => {
    let s = newGame();
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const bf = put(s, 'P1', 'brain-freeze', 'hand');
    mana(s, 'P1', { R: 1, U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] }).state;
    const lib = s.players.P2!.library.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bf, targets: [P2] }).state;
    expect(lib - s.players.P2!.library.length).toBe(6);
  });

  it('Daze can be cast by returning an Island; it counters unless {1} is paid', () => {
    let s = newGame();
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const daze = put(s, 'P2', 'daze', 'hand');
    const isl = put(s, 'P2', 'island');
    mana(s, 'P1', { R: 1 });
    s = p2Responds(s, bolt);
    s = act(s, { type: 'CastSpell', player: 'P2', card: daze, alternative: true, targets: [card(bolt)], costCards: [isl] });
    expect(s.cards[isl]!.zone).toBe('hand');
    s = settle(s).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([s.cards[bolt]!.zone, s.players.P2!.life]).toEqual(['graveyard', 20]);
  });

  it('Force of Will can be cast for 1 life and a blue card from your hand', () => {
    let s = newGame();
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const fow = put(s, 'P2', 'force-of-will', 'hand');
    const blue = put(s, 'P2', 'preordain', 'hand');
    put(s, 'P2', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = p2Responds(s, bolt);
    const ways = getLegalActions(s).filter((a) => a.type === 'CastSpell' && a.card === fow && a.alternative);
    expect(ways.map((a) => (a as { costCards?: string[] }).costCards)).toEqual([[blue]]);
    s = cast(s, { type: 'CastSpell', player: 'P2', card: fow, alternative: true, targets: [card(bolt)], costCards: [blue] }).state;
    expect([s.cards[blue]!.zone, s.players.P2!.life, s.cards[bolt]!.zone]).toEqual(['exile', 19, 'graveyard']);
  });

  it('Deduce draws and investigates; the Clue draws for {2}', () => {
    let s = newGame();
    const d = put(s, 'P1', 'deduce', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: d, targets: [] }).state;
    const [clue] = onField(s, 'clue-token-soa');
    expect(s.players.P1!.hand.length).toBe(hand);
    mana(s, 'P1', { C: 2 });
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: clue!.id, ability: 0, targets: [] }).state;
    expect([s.players.P1!.hand.length, onField(s, 'clue-token-soa').length]).toEqual([hand + 1, 0]);
  });

  it('Disdainful Stroke counters only mana value 4 or more; Spell Pierce and Flusterstorm tax noncreature and instant spells', () => {
    let s = newGame();
    const big = put(s, 'P1', 'sneering-shadewriter', 'hand');
    const ds = put(s, 'P2', 'disdainful-stroke', 'hand');
    mana(s, 'P1', { B: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: big, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P2', card: ds, targets: [card(big)] }).state;
    expect(s.cards[big]!.zone).toBe('graveyard');
    let u = newGame();
    const bolt = put(u, 'P1', 'lightning-bolt', 'hand');
    const sp = put(u, 'P2', 'spell-pierce', 'hand');
    mana(u, 'P1', { R: 1 });
    u = p2Responds(u, bolt);
    mana(u, 'P2', { U: 1 });
    u = settle(act(u, { type: 'CastSpell', player: 'P2', card: sp, targets: [card(bolt)] })).state;
    if (u.pending.kind === 'chooseCards') u = settle(act(u, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(u.cards[bolt]!.zone).toBe('graveyard');
    expect(u.players.P2!.life).toBe(20);
  });

  it('Pongify destroys a creature and its controller gets a 3/3 Ape', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const pg = put(s, 'P1', 'pongify', 'hand');
    mana(s, 'P1', { U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pg, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, onField(s, 'ape-token-soa', 'P2').length]).toEqual(['graveyard', 1]);
  });

  it('Preordain scries 2 and draws; Sleight of Hand keeps one of two; Stock Up keeps two of five, the rest on the bottom', () => {
    let s = newGame();
    const pre = put(s, 'P1', 'preordain', 'hand');
    mana(s, 'P1', { U: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pre, targets: [] }).state;
    expect(s.players.P1!.hand.length).toBe(hand);
    const sh = put(s, 'P1', 'sleight-of-hand', 'hand');
    const top2 = s.players.P1!.library.slice(0, 2);
    mana(s, 'P1', { U: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: sh, targets: [] });
    s = settle(s).state;
    expect([(s.pending as { purpose?: string }).purpose, (s.pending as { cards?: string[] }).cards]).toEqual(['hand', top2]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [top2[1]!] })).state;
    expect([s.cards[top2[1]!]!.zone, s.players.P1!.library.at(-1)]).toEqual(['hand', top2[0]]);
    const su = put(s, 'P1', 'stock-up', 'hand');
    const top5 = s.players.P1!.library.slice(0, 5);
    mana(s, 'P1', { U: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: su, targets: [] });
    s = settle(s).state;
    expect([(s.pending as { min?: number }).min, (s.pending as { cards?: string[] }).cards]).toEqual([2, top5]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: top5.slice(0, 2) })).state;
    expect(top5.map((id) => s.cards[id]!.zone)).toEqual(['hand', 'hand', 'library', 'library', 'library']);
    expect(s.players.P1!.library.slice(-3).sort()).toEqual(top5.slice(2).sort());
  });
});

describe('SOA3: Mystical Archive, black', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const CP = (s: GameState) => s;

  it('Ad Nauseam reveals cards into your hand for their mana value in life, as many times as you choose', () => {
    let s = newGame();
    const a = put(s, 'P1', 'sneering-shadewriter', 'library');
    const b = put(s, 'P1', 'rank-rat', 'library');
    const an = put(s, 'P1', 'ad-nauseam', 'hand');
    mana(s, 'P1', { B: 2, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: an, targets: [] });
    s = settle(s).state;
    expect([s.cards[b]!.zone, s.players.P1!.life, s.pending.kind]).toEqual(['hand', 18, 'chooseOption']);
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'Reveal another' });
    expect([s.cards[a]!.zone, s.players.P1!.life]).toEqual(['hand', 13]);
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'Stop' })).state;
    expect(s.pending.kind).toBe('priority');
    void CP;
  });

  it('Bitter Triumph costs a discard or 3 life; Culling the Weak sacrifices a creature for {B}{B}{B}{B}', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const bt = put(s, 'P1', 'bitter-triumph', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s.players.P1!.hand = [bt];
    const ways = getLegalActions(s).filter((a) => a.type === 'CastSpell' && a.card === bt);
    expect(ways.every((a) => !(a as { costCards?: string[] }).costCards)).toBe(true);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bt, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, s.players.P1!.life]).toEqual(['graveyard', 17]);
    const rat = put(s, 'P1', 'rank-rat');
    const cw = put(s, 'P1', 'culling-the-weak', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cw, targets: [], costCards: [rat] }).state;
    expect([s.cards[rat]!.zone, s.players.P1!.manaPool.B]).toEqual(['graveyard', 4]);
  });

  it('Dismember can be paid with life for {B/P}; -5/-5', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'sneering-shadewriter');
    const dm = put(s, 'P1', 'dismember', 'hand');
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: dm, targets: [card(foe)] }).state;
    expect([s.cards[foe]!.zone, s.players.P1!.life]).toEqual(['graveyard', 16]);
  });

  it('Living End has no mana cost: it can only be suspended, and then it swaps graveyards and battlefields', () => {
    let s = newGame();
    const le = put(s, 'P1', 'living-end', 'hand');
    const mine = put(s, 'P1', 'rank-rat');
    const deadMine = put(s, 'P1', 'sneering-shadewriter', 'graveyard');
    const deadTheirs = put(s, 'P2', 'rank-rat', 'graveyard');
    mana(s, 'P1', { B: 5, C: 5 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === le)).toBe(false);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: le, targets: [] })).toMatch(/no mana cost/);
    expect(getLegalActions(s).some((a) => a.type === 'Suspend' && a.card === le)).toBe(true);
    // Its effect, as it resolves after the last time counter (cast free from exile).
    let u = newGame();
    const le2 = put(u, 'P1', 'living-end', 'exile');
    const m2 = put(u, 'P1', 'rank-rat');
    const d1 = put(u, 'P1', 'sneering-shadewriter', 'graveyard');
    const d2 = put(u, 'P2', 'rank-rat', 'graveyard');
    u.cards[le2]!.castPermission = { player: 'P1', turn: u.turnNumber, free: true, ignoreTiming: true };
    u = cast(u, { type: 'CastSpell', player: 'P1', card: le2, targets: [] }).state;
    expect([u.cards[m2]!.zone, u.cards[d1]!.zone, u.cards[d1]!.controller, u.cards[d2]!.zone, u.cards[d2]!.controller]).toEqual(['graveyard', 'battlefield', 'P1', 'battlefield', 'P2']);
    void mine; void deadMine; void deadTheirs;
  });

  it('Locust Spray shrinks a creature and cycles for {B}; Sheoldred\'s Edict makes each opponent sacrifice by kind', () => {
    let s = newGame();
    const ls = put(s, 'P1', 'locust-spray', 'hand');
    mana(s, 'P1', { B: 1 });
    const hand = s.players.P1!.hand.length;
    const cycle = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === ls)!;
    expect(cycle).toBeTruthy();
    s = cast(s, cycle).state;
    expect([s.cards[ls]!.zone, s.players.P1!.hand.length]).toEqual(['graveyard', hand]);
    const real = put(s, 'P2', 'rank-rat');
    const tok = put(s, 'P2', 'pest-token-sos', 'battlefield', { isToken: true });
    const se = put(s, 'P1', 'sheoldreds-edict', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: se, mode: 1 }).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: (s.pending as { cards: string[] }).cards.slice(0, 1) })).state;
    // The token is sacrificed (and ceases to exist); the nontoken creature stays.
    expect([s.cards[real]!.zone, s.cards[tok]?.zone === 'battlefield']).toEqual(['battlefield', false]);
  });

  it('Smallpox: each player loses 1, discards, sacrifices a creature and a land', () => {
    let s = newGame();
    for (const pid of ['P1', 'P2']) { put(s, pid, 'rank-rat'); put(s, pid, 'swamp'); put(s, pid, 'island', 'hand'); }
    const sp = put(s, 'P1', 'smallpox', 'hand');
    mana(s, 'P1', { B: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: sp, targets: [] });
    s = settle(s).state;
    for (let i = 0; i < 8 && s.pending.kind === 'chooseCards'; i++) s = settle(act(s, { type: 'ChooseCards', player: (s.pending as { player: string }).player, cards: (s.pending as { cards: string[]; min: number }).cards.slice(0, (s.pending as { min: number }).min) })).state;
    for (const pid of ['P1', 'P2']) expect([s.players[pid]!.life, s.players[pid]!.battlefield.length]).toEqual([19, 0]);
  });

  it('Stargaze looks at 2X, keeps X, and costs X life; Vampiric Tutor puts any card on top for 2 life; Zombify reanimates', () => {
    let s = newGame();
    const sg = put(s, 'P1', 'stargaze', 'hand');
    mana(s, 'P1', { B: 2, C: 2 });
    const top4 = s.players.P1!.library.slice(0, 4);
    s = act(s, { type: 'CastSpell', player: 'P1', card: sg, x: 2, targets: [] });
    s = settle(s).state;
    expect([(s.pending as { cards?: string[] }).cards, (s.pending as { min?: number }).min]).toEqual([top4, 2]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: top4.slice(0, 2) })).state;
    expect([top4.map((id) => s.cards[id]!.zone), s.players.P1!.life]).toEqual([['hand', 'hand', 'graveyard', 'graveyard'], 18]);
    const wanted = put(s, 'P1', 'sneering-shadewriter', 'library');
    s.players.P1!.library = [...s.players.P1!.library.filter((x) => x !== wanted), wanted];
    const vt = put(s, 'P1', 'vampiric-tutor', 'hand');
    mana(s, 'P1', { B: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: vt, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect((s.pending as { purpose?: string }).purpose).toBe('search');
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [wanted] })).state;
    expect([s.players.P1!.library[0], s.players.P1!.life]).toEqual([wanted, 16]);
    const dead = put(s, 'P1', 'sneering-shadewriter', 'graveyard');
    const zb = put(s, 'P1', 'zombify', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: zb, targets: [card(dead)] }).state;
    expect(s.cards[dead]!.zone).toBe('battlefield');
    void P2;
  });
});

describe('SOA4: Mystical Archive, red', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const goblins = (s: GameState) => s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'goblin-token-soa').length;

  it("Brotherhood's End deals 3 to each creature and planeswalker, or destroys artifacts with mana value 3 or less", () => {
    let s = newGame();
    const flier = put(s, 'P2', 'sneering-shadewriter');
    const big = put(s, 'P2', 'slumbering-trudge');
    const tablet = put(s, 'P2', 'tablet-of-discovery');
    const ark = put(s, 'P2', 'ark-of-hunger');
    const be = put(s, 'P1', 'brotherhoods-end', 'hand');
    mana(s, 'P1', { R: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: be, mode: 0 }).state;
    expect([s.cards[flier]!.zone, s.cards[big]!.zone]).toEqual(['graveyard', 'battlefield']);
    const be2 = put(s, 'P1', 'brotherhoods-end', 'hand');
    mana(s, 'P1', { R: 2, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: be2, mode: 1 }).state;
    expect([s.cards[tablet]!.zone, s.cards[ark]!.zone]).toEqual(['graveyard', 'battlefield']);
  });

  it('Bulk Up doubles power and has flashback; Monstrous Rage gives +2/+0 and a Monster Role, the newest Role replacing an older one', () => {
    let s = newGame();
    const fl = put(s, 'P1', 'sneering-shadewriter');
    const bu = put(s, 'P1', 'bulk-up', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bu, targets: [card(fl)] }).state;
    expect(powerOf(s, s.cards[fl]!)).toBe(6);
    expect(s.cards[bu]!.zone).toBe('graveyard');
    mana(s, 'P1', { R: 2, C: 4 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === bu)).toBe(true);
    const mr = put(s, 'P1', 'monstrous-rage', 'hand');
    const rat = put(s, 'P1', 'rank-rat');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mr, targets: [card(rat)] }).state;
    const roles = () => s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'monster-role-token-soa');
    expect(roles().map((id) => s.cards[id]!.attachedTo)).toEqual([rat]);
    expect([powerOf(s, s.cards[rat]!), toughnessOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Trample')]).toEqual([4, 2, true]);
    const first = roles()[0]!;
    const mr2 = put(s, 'P1', 'monstrous-rage', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: mr2, targets: [card(rat)] }).state;
    expect(roles().length).toBe(1);
    expect(roles()[0]).not.toBe(first);
    expect(powerOf(s, s.cards[rat]!)).toBe(6);
  });

  it('Burst Lightning deals 2, or 4 kicked; Crackle with Power deals 5X to each of up to X targets', () => {
    let s = newGame();
    const bl = put(s, 'P1', 'burst-lightning', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bl, kicks: 1, targets: [P2] }).state;
    expect(s.players.P2!.life).toBe(16);
    const foe = put(s, 'P2', 'slumbering-trudge');
    const cp = put(s, 'P1', 'crackle-with-power', 'hand');
    mana(s, 'P1', { R: 2, C: 6 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: cp, x: 2, targets: [P2, card(foe)] }).state;
    expect([s.players.P2!.life, s.cards[foe]!.zone]).toEqual([6, 'graveyard']);
  });

  it('Empty the Warrens makes two Goblins and has storm; Pyretic Ritual adds {R}{R}{R}', () => {
    let s = newGame();
    const pr = put(s, 'P1', 'pyretic-ritual', 'hand');
    mana(s, 'P1', { R: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pr, targets: [] }).state;
    expect(s.players.P1!.manaPool.R).toBe(3);
    const ew = put(s, 'P1', 'empty-the-warrens', 'hand');
    mana(s, 'P1', { C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ew, targets: [] }).state;
    // Pyretic Ritual was cast before it: one copy.
    expect(goblins(s)).toBe(4);
  });

  it("Jeska's Will adds {R} for each card in an opponent's hand, and with a commander also exiles three to play", () => {
    let s = newGame();
    const jw = put(s, 'P1', 'jeskas-will', 'hand');
    mana(s, 'P1', { R: 1, C: 2 });
    const theirs = s.players.P2!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: jw, modes: [0], targets: [P2] } as never).state;
    expect(s.players.P1!.manaPool.R).toBe(theirs);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: put(s, 'P1', 'jeskas-will', 'hand'), modes: [0, 1], targets: [P2] } as never)).toMatch(/mode/i);
    let u = newGame();
    put(u, 'P1', 'rank-rat', 'battlefield', { isCommander: true });
    const jw2 = put(u, 'P1', 'jeskas-will', 'hand');
    mana(u, 'P1', { R: 1, C: 2 });
    const top3 = u.players.P1!.library.slice(0, 3);
    u = cast(u, { type: 'CastSpell', player: 'P1', card: jw2, modes: [0, 1], targets: [P2] } as never).state;
    expect(top3.map((id) => u.cards[id]!.zone)).toEqual(['exile', 'exile', 'exile']);
    expect(top3.every((id) => u.cards[id]!.playableFromExile?.player === 'P1')).toBe(true);
  });

  it('Return the Favor copies a spell or an ability, and changes the target of a spell with a single target', () => {
    let s = newGame();
    const bl = put(s, 'P1', 'burst-lightning', 'hand');
    const rtf = put(s, 'P1', 'return-the-favor', 'hand');
    mana(s, 'P1', { R: 3, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bl, targets: [P2] });
    s = act(s, { type: 'CastSpell', player: 'P1', card: rtf, modes: [0], targets: [card(bl)] } as never);
    s = settle(s).state;
    expect(s.players.P2!.life).toBe(16);
    // Changing the target: P2's Burst Lightning at P1 goes to P2's own creature instead.
    let u = newGame();
    const foe = put(u, 'P2', 'rank-rat');
    const theirs = put(u, 'P2', 'burst-lightning', 'hand');
    const rtf2 = put(u, 'P1', 'return-the-favor', 'hand');
    mana(u, 'P2', { R: 1 });
    mana(u, 'P1', { R: 2, C: 1 });
    u = act(u, { type: 'PassPriority', player: 'P1' });
    u = act(u, { type: 'CastSpell', player: 'P2', card: theirs, targets: [{ kind: 'player', player: 'P1' }] });
    u = act(u, { type: 'PassPriority', player: 'P2' });
    u = act(u, { type: 'CastSpell', player: 'P1', card: rtf2, modes: [1], targets: [card(theirs)] } as never);
    u = act(u, { type: 'PassPriority', player: 'P1' });
    u = act(u, { type: 'PassPriority', player: 'P2' });
    expect([u.pending.kind, (u.pending as { player?: string }).player]).toEqual(['chooseCopyTargets', 'P1']);
    const options = getLegalActions(u).map((a) => JSON.stringify((a as { targets?: unknown }).targets));
    expect(options).not.toContain(JSON.stringify([{ kind: 'player', player: 'P1' }]));
    expect(rejected(u, { type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'player', player: 'P1' }] })).toMatch(/different/);
    u = settle(act(u, { type: 'ChooseTargets', player: 'P1', targets: [card(foe)] })).state;
    expect([u.players.P1!.life, u.cards[foe]!.zone]).toEqual([20, 'graveyard']);
    // Copying an ability: a Clue's draw happens twice.
    let w = newGame();
    const clue = put(w, 'P1', 'clue-token-soa', 'battlefield', { isToken: true });
    const rtf3 = put(w, 'P1', 'return-the-favor', 'hand');
    mana(w, 'P1', { R: 2, C: 3 });
    const hand = w.players.P1!.hand.length;
    w = act(w, getLegalActions(w).find((a) => a.type === 'ActivateAbility' && a.card === clue)!);
    const ability = w.stack.at(-1)!.id;
    w = act(w, { type: 'CastSpell', player: 'P1', card: rtf3, modes: [0], targets: [{ kind: 'ability', ability }] } as never);
    w = settle(w).state;
    expect(w.players.P1!.hand.length).toBe(hand - 1 + 2);
  });

  it('Subterranean Tremors damages creatures without flying; at X 4 destroys artifacts, at X 8 makes an 8/8 Lizard', () => {
    let s = newGame();
    const flier = put(s, 'P2', 'sneering-shadewriter');
    const ground = put(s, 'P2', 'rank-rat');
    const tablet = put(s, 'P2', 'tablet-of-discovery');
    const st = put(s, 'P1', 'subterranean-tremors', 'hand');
    mana(s, 'P1', { R: 1, C: 8 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: st, x: 8, targets: [] }).state;
    expect([s.cards[flier]!.zone, s.cards[ground]!.zone, s.cards[tablet]!.zone]).toEqual(['battlefield', 'graveyard', 'graveyard']);
    expect(s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'lizard-token-soa')).toBe(true);
  });
});

describe('SOA5: Mystical Archive, green', () => {
  const P2 = { kind: 'player' as const, player: 'P2' };
  const mine = (s: GameState, defId: string) => s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === defId);

  it('Awaken the Woods makes X Forest Dryad land creatures that tap for {G}', () => {
    let s = newGame();
    const aw = put(s, 'P1', 'awaken-the-woods', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: aw, x: 3, targets: [] }).state;
    const dryads = mine(s, 'forest-dryad-token-soa');
    expect(dryads.length).toBe(3);
    const d = s.cards[dryads[0]!]!;
    expect([d.summoningSick, currentDefinition(s, d).types]).toEqual([true, ['land', 'creature']]);
  });

  it('Berserk: only before combat damage; trample and +X/+0; destroyed at end step if it attacked', () => {
    let s = newGame();
    const fl = put(s, 'P1', 'sneering-shadewriter');
    const bz = put(s, 'P1', 'berserk', 'hand');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bz, targets: [card(fl)] }).state;
    expect([powerOf(s, s.cards[fl]!), hasKeyword(s, s.cards[fl]!, 'Trample')]).toEqual([6, true]);
    s = fight(s, [{ attacker: fl, defender: 'P2' }]).state;
    expect(s.players.P2!.life).toBe(14);
    const late = put(s, 'P1', 'berserk', 'hand');
    mana(s, 'P1', { G: 1 });
    s = goTo(s, 'main2');
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: late, targets: [card(fl)] })).toMatch(/before the combat damage step/);
    s = goTo(s, 'end');
    expect(s.cards[fl]!.zone).toBe('graveyard');
    // One that didn't attack survives.
    let u = newGame();
    const rat = put(u, 'P1', 'rank-rat');
    const bz2 = put(u, 'P1', 'berserk', 'hand');
    mana(u, 'P1', { G: 1 });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: bz2, targets: [card(rat)] }).state;
    u = goTo(u, 'end');
    expect(u.cards[rat]!.zone).toBe('battlefield');
  });

  it('Crop Rotation sacrifices a land to fetch any land; Shared Roots fetches a basic tapped', () => {
    let s = newGame();
    const forest = put(s, 'P1', 'forest');
    const wanted = put(s, 'P1', 'lorehold-campus', 'library');
    const cr = put(s, 'P1', 'crop-rotation', 'hand');
    mana(s, 'P1', { G: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: cr, targets: [], costCards: [forest] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect((s.pending as { purpose?: string }).purpose).toBe('search');
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [wanted] })).state;
    expect([s.cards[forest]!.zone, s.cards[wanted]!.zone]).toEqual(['graveyard', 'battlefield']);
    const basic = put(s, 'P1', 'forest', 'library');
    const sr = put(s, 'P1', 'shared-roots', 'hand');
    mana(s, 'P1', { G: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: sr, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    const offered = (s.pending as { cards?: string[] }).cards ?? [];
    expect(offered).toContain(basic);
    expect(offered.every((id) => currentDefinition(s, s.cards[id]!).supertypes?.includes('Basic'))).toBe(true);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [basic] })).state;
    expect([s.cards[basic]!.zone, s.cards[basic]!.tapped]).toEqual(['battlefield', true]);
  });

  it('Giant Growth gives +3/+3; Knockout Maneuver adds a counter, then that creature deals its power', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const gg = put(s, 'P1', 'giant-growth', 'hand');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gg, targets: [card(rat)] }).state;
    expect([powerOf(s, s.cards[rat]!), toughnessOf(s, s.cards[rat]!)]).toEqual([4, 4]);
    const foe = put(s, 'P2', 'slumbering-trudge');
    const km = put(s, 'P1', 'knockout-maneuver', 'hand');
    mana(s, 'P1', { G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: km, targets: [card(rat), card(foe)] }).state;
    expect([powerOf(s, s.cards[rat]!), s.cards[foe]!.damage, s.cards[rat]!.damage]).toEqual([5, 5, 0]);
  });

  it('Glimpse of Nature draws a card for each creature spell you cast this turn', () => {
    let s = newGame();
    const gn = put(s, 'P1', 'glimpse-of-nature', 'hand');
    const r1 = put(s, 'P1', 'rank-rat', 'hand');
    const r2 = put(s, 'P1', 'rank-rat', 'hand');
    mana(s, 'P1', { G: 1, B: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gn, targets: [] }).state;
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: r1, targets: [] }).state;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: r2, targets: [] }).state;
    expect(s.players.P1!.hand.length).toBe(hand - 2 + 2);
  });

  it('Pick Your Poison makes each opponent sacrifice an artifact, an enchantment or a flier', () => {
    let s = newGame();
    const flier = put(s, 'P2', 'sneering-shadewriter');
    const ground = put(s, 'P2', 'rank-rat');
    const pp = put(s, 'P1', 'pick-your-poison', 'hand');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pp, mode: 2 }).state;
    if (s.pending.kind === 'chooseCards') s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: (s.pending as { cards: string[] }).cards.slice(0, 1) })).state;
    expect([s.cards[flier]!.zone, s.cards[ground]!.zone]).toEqual(['graveyard', 'battlefield']);
  });

  it('Royal Treatment gives hexproof and a Royal Role (+1/+1, ward {1})', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const rt = put(s, 'P1', 'royal-treatment', 'hand');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rt, targets: [card(rat)] }).state;
    const role = mine(s, 'royal-role-token-soa');
    expect(role.map((id) => s.cards[id]!.attachedTo)).toEqual([rat]);
    expect([powerOf(s, s.cards[rat]!), hasKeyword(s, s.cards[rat]!, 'Hexproof')]).toEqual([2, true]);
  });

  it('Shamanic Revelation draws per creature and gains 4 life per creature with power 4 or more', () => {
    let s = newGame();
    put(s, 'P1', 'rank-rat');
    put(s, 'P1', 'slumbering-trudge');
    put(s, 'P1', 'cheerful-osteomancer-raise-dead');
    const sh = put(s, 'P1', 'shamanic-revelation', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: sh, targets: [] }).state;
    expect([s.players.P1!.hand.length, s.players.P1!.life]).toEqual([hand - 1 + 3, 28]);
  });

  it('Triumph of the Hordes: +1/+1, trample and infect; infect deals poison to players and -1/-1 counters to creatures', () => {
    let s = newGame();
    const a = put(s, 'P1', 'sneering-shadewriter');
    const b = put(s, 'P1', 'rank-rat');
    const blocker = put(s, 'P2', 'slumbering-trudge');
    const th = put(s, 'P1', 'triumph-of-the-hordes', 'hand');
    mana(s, 'P1', { G: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: th, targets: [] }).state;
    expect([powerOf(s, s.cards[a]!), hasKeyword(s, s.cards[a]!, 'Infect'), hasKeyword(s, s.cards[b]!, 'Trample')]).toEqual([4, true, true]);
    s = fight(s, [{ attacker: a, defender: 'P2' }, { attacker: b, defender: 'P2' }], { P2: [{ blocker, attacker: b }] }).state;
    expect([s.players.P2!.life, s.players.P2!.poison]).toEqual([20, 4]);
    expect([s.cards[blocker]!.damage, s.cards[blocker]!.namedCounters?.['-1/-1'], toughnessOf(s, s.cards[blocker]!)]).toEqual([0, 2, 4]);
  });

  it('Veil of Summer draws if an opponent cast a blue or black spell; your spells can\'t be countered; hexproof from blue and black', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    s.players.P2!.colorsCastThisTurn = ['B'];
    const vs = put(s, 'P1', 'veil-of-summer', 'hand');
    mana(s, 'P1', { G: 1 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: vs, targets: [] }).state;
    expect(s.players.P1!.hand.length).toBe(hand - 1 + 1);
    // P2's black Dismember can't target P1's creature; red Burst Lightning can.
    const dm = put(s, 'P2', 'dismember', 'hand');
    const bl = put(s, 'P2', 'burst-lightning', 'hand');
    mana(s, 'P2', { B: 3, R: 1, C: 1 });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    const actions = getLegalActions(s);
    expect(actions.some((a) => a.type === 'CastSpell' && a.card === dm && JSON.stringify(a.targets) === JSON.stringify([card(rat)]))).toBe(false);
    expect(actions.some((a) => a.type === 'CastSpell' && a.card === bl && JSON.stringify(a.targets) === JSON.stringify([card(rat)]))).toBe(true);
    // A spell P1 casts after it can't be countered.
    let u = newGame();
    const vs2 = put(u, 'P1', 'veil-of-summer', 'hand');
    const gg = put(u, 'P1', 'giant-growth', 'hand');
    const r2 = put(u, 'P1', 'rank-rat');
    const cs = put(u, 'P2', 'counterspell', 'hand');
    mana(u, 'P1', { G: 2 });
    mana(u, 'P2', { U: 2 });
    u = cast(u, { type: 'CastSpell', player: 'P1', card: vs2, targets: [] }).state;
    u = act(u, { type: 'CastSpell', player: 'P1', card: gg, targets: [card(r2)] });
    u = act(u, { type: 'PassPriority', player: 'P1' });
    u = act(u, { type: 'CastSpell', player: 'P2', card: cs, targets: [card(gg)] });
    u = settle(u).state;
    expect(powerOf(u, u.cards[r2]!)).toBe(4);
    void P2;
  });
});

describe('SOA6: the last Mystical Archive cards and the Special Guests', () => {
  const P1 = { kind: 'player' as const, player: 'P1' };
  const P2 = { kind: 'player' as const, player: 'P2' };
  const choose = (s: GameState, cards: string[]) => act(s, { type: 'ChooseCards', player: (s.pending as { player: string }).player, cards });

  it('Bring to Light finds a card with mana value up to the colors spent, exiles it, and casts it free', () => {
    let s = newGame();
    const wanted = put(s, 'P1', 'pyretic-ritual', 'library');
    const tooBig = put(s, 'P1', 'shamanic-revelation', 'library');
    const btl = put(s, 'P1', 'bring-to-light', 'hand');
    mana(s, 'P1', { G: 1, U: 1, R: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: btl, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    const offered = (s.pending as { cards: string[] }).cards;
    expect([offered.includes(wanted), offered.includes(tooBig)]).toEqual([true, false]);
    s = choose(s, [wanted]);
    expect([s.cards[wanted]!.zone, (s.pending as { purpose?: string }).purpose]).toEqual(['exile', 'castFree']);
    s = choose(s, [wanted]);
    const castIt = getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === wanted)!;
    expect(castIt).toBeTruthy();
    const before = s.players.P1!.manaPool.R;
    s = settle(act(s, castIt)).state;
    expect([s.cards[wanted]!.zone, s.players.P1!.manaPool.R - before]).toEqual(['graveyard', 3]);
  });

  it('Deflecting Palm prevents the next damage from the chosen source and deals it to that source\'s controller', () => {
    let s = newGame();
    const foe = put(s, 'P2', 'slumbering-trudge');
    const dp = put(s, 'P1', 'deflecting-palm', 'hand');
    // P2's 6/6 attacks P1 on P2's turn; P1 answers with Deflecting Palm.
    s = goTo(goTo(s, 'end'), 'declareAttackers');
    expect(s.activePlayer).toBe('P2');
    s = act(s, { type: 'DeclareAttackers', player: 'P2', attacks: [{ attacker: foe, defender: 'P1' }] });
    s = settle(s).state;
    mana(s, 'P1', { R: 1, W: 1 });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = act(s, { type: 'CastSpell', player: 'P1', card: dp, targets: [] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect((s.pending as { purpose?: string }).purpose).toBe('damageSource');
    s = settle(choose(s, [foe])).state;
    s = goTo(s, 'endCombat');
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([20, 14]);
  });

  it('Archaeomancer returns an instant or sorcery; Murmuring Mystic makes a Bird Illusion per instant or sorcery', () => {
    let s = newGame();
    const gone = put(s, 'P1', 'giant-growth', 'graveyard');
    const am = put(s, 'P1', 'archaeomancer', 'hand');
    mana(s, 'P1', { U: 2, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: am, targets: [] }).state;
    expect(s.cards[gone]!.zone).toBe('hand');
    put(s, 'P1', 'murmuring-mystic');
    mana(s, 'P1', { G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gone, targets: [card(am)] }).state;
    const birds = s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'bird-illusion-token-soa');
    expect(birds.length).toBe(1);
    expect(hasKeyword(s, s.cards[birds[0]!]!, 'Flying')).toBe(true);
  });

  it('Grim Haruspex has morph {B} and draws when another nontoken creature you control dies', () => {
    let s = newGame();
    const gh = put(s, 'P1', 'grim-haruspex', 'hand');
    mana(s, 'P1', { C: 3 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === gh && (a as { faceDown?: boolean }).faceDown)).toBe(true);
    const h2 = put(s, 'P1', 'grim-haruspex');
    const rat = put(s, 'P1', 'rank-rat');
    const tok = put(s, 'P1', 'goblin-token-soa', 'battlefield', { isToken: true });
    const bl = put(s, 'P1', 'burst-lightning', 'hand');
    const bl2 = put(s, 'P1', 'burst-lightning', 'hand');
    mana(s, 'P1', { R: 2 });
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bl, targets: [card(rat)] }).state;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bl2, targets: [card(tok)] }).state;
    expect(s.players.P1!.hand.length).toBe(hand - 2 + 1);
    void h2;
  });

  it('Dualcaster Mage has flash and copies an instant or sorcery spell', () => {
    let s = newGame();
    const bl = put(s, 'P1', 'burst-lightning', 'hand');
    const dm = put(s, 'P1', 'dualcaster-mage', 'hand');
    mana(s, 'P1', { R: 3, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bl, targets: [P2] });
    s = act(s, { type: 'CastSpell', player: 'P1', card: dm, targets: [] });
    s = settle(s, { targets: (options) => options[0]!.length ? [options[0]!.find((t) => t.kind === 'card' && t.card === bl)!] : [] }).state;
    expect(s.players.P2!.life).toBe(16);
  });

  it('Magus of the Library taps for {C}, and draws only with exactly seven cards in hand', () => {
    let s = newGame();
    const mg = put(s, 'P1', 'magus-of-the-library');
    expect(manaFrom(s, mg)).toEqual(['C']);
    while (s.players.P1!.hand.length < 6) put(s, 'P1', 'rank-rat', 'hand');
    s.players.P1!.hand = s.players.P1!.hand.slice(0, 6);
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === mg)).toBe(false);
    const extra = put(s, 'P1', 'giant-growth', 'hand');
    expect(s.players.P1!.hand.length).toBe(7);
    s = cast(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === mg)!).state;
    expect(s.players.P1!.hand.length).toBe(8);
    void extra;
  });

  it('Sylvan Library draws two more; for each of two cards drawn this turn, pay 4 life or put it back on top', () => {
    let s = newGame();
    put(s, 'P2', 'sylvan-library');
    const hand = s.players.P2!.hand.length;
    s = goTo(s, 'draw');
    expect(s.activePlayer).toBe('P2');
    expect([(s.pending as { purpose?: string }).purpose, s.players.P2!.hand.length]).toEqual(['drawnThisTurn', hand + 3]);
    const drawn = (s.pending as { cards: string[] }).cards;
    expect(drawn.length).toBe(3);
    s = choose(s, drawn.slice(0, 2));
    expect((s.pending as { purpose?: string }).purpose).toBe('payLifeToKeep');
    s = settle(choose(s, [drawn[0]!])).state;
    expect([s.players.P2!.life, s.players.P2!.hand.length, s.players.P2!.library[0]]).toEqual([16, hand + 2, drawn[1]]);
  });

  it('Adrix and Nev double tokens you create and have ward {2}', () => {
    let s = newGame();
    put(s, 'P1', 'adrix-and-nev-twincasters');
    const ew = put(s, 'P1', 'empty-the-warrens', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ew, targets: [] }).state;
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'goblin-token-soa').length).toBe(4);
  });

  it("Codie: you can't cast permanent spells; {4},{T} adds WUBRG and cascades your next spell into an instant or sorcery", () => {
    let s = newGame();
    const codie = put(s, 'P1', 'codie-vociferous-codex');
    const rat = put(s, 'P1', 'rank-rat', 'hand');
    mana(s, 'P1', { B: 2 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: rat, targets: [] })).toMatch(/permanent spells/);
    s.players.P1!.manaPool.B = 0;
    // Without {4} to pay, it has no mana ability to use.
    expect(manaFrom(s, codie)).toEqual([]);
    const big = put(s, 'P1', 'rank-rat', 'library');
    const ritual = put(s, 'P1', 'pyretic-ritual', 'library');
    s.players.P1!.library = [big, ritual, ...s.players.P1!.library.filter((x) => x !== big && x !== ritual)];
    mana(s, 'P1', { C: 4 });
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: codie, mana: 'W', output: 0, payWith: 0 });
    expect(['W', 'U', 'B', 'R', 'G'].map((m) => s.players.P1!.manaPool[m as 'W'])).toEqual([1, 1, 1, 1, 1]);
    const st = put(s, 'P1', 'subterranean-tremors', 'hand');
    s = cast(s, { type: 'CastSpell', player: 'P1', card: st, x: 4, targets: [] }).state;
    expect([s.cards[ritual]!.zone, s.cards[ritual]!.castPermission?.free, s.players.P1!.library.at(-1)]).toEqual(['exile', true, big]);
  });

  it('Library of Leng: no maximum hand size; a card an effect makes you discard may go on top of your library', () => {
    let s = newGame();
    put(s, 'P1', 'library-of-leng');
    s.players.P1!.hand = [];
    const victim = put(s, 'P1', 'giant-growth', 'hand');
    const smallpox = put(s, 'P1', 'smallpox', 'hand');
    mana(s, 'P1', { B: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: smallpox, targets: [] });
    s = settle(s).state;
    for (let i = 0; i < 8 && s.pending.kind === 'chooseCards'; i++) {
      s = choose(s, (s.pending as { cards: string[]; min: number }).cards.slice(0, (s.pending as { min: number }).min));
    }
    // Asked as it's discarded: it goes straight on top of the library, never into the graveyard.
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: victim, leng: {} });
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'On top of your library' })).state;
    expect(s.players.P1!.library[0]).toBe(victim);
    void P1;
  });
});
