import type { ManaRestriction } from './types.ts';
// Rules that come from a card's types (rule 205). Card data says what a card
// is; the functions here say what that means, so a rule tied to a type is
// written once instead of on every card. docs/card-types.md lists every type
// and which of its rules are built.

import { activeCopy, currentDefinition, definitionHasSubtype, lostAllAbilitiesAt, objectTimestamp } from './cardface.ts';
import { manaValue, parseManaCost } from './cost.ts';
import { matchesObject } from './filters.ts';
import { amountOf, powerOf } from './characteristics.ts';
import { canForage } from './forage.ts';
import {
  COLORS,
  MANA_TYPES,
  type CardCategory,
  type CardDefinition,
  type CardInstance,
  type CardType,
  type Color,
  type GameState,
  type InstanceId,
  type ManaType,
} from './types.ts';

/** A card's colors: the colored mana symbols in its cost, or its color indicator (rule 202.2). */
export function colorsOf(def: CardDefinition): Color[] {
  if (def.colors) return [...def.colors];
  const cost = parseManaCost(def.manaCost);
  return COLORS.filter((c) => (cost[c] ?? 0) > 0);
}

/** A card's mana value: the total mana in its cost, with X as 0 (rule 202.3). */
export function manaValueOf(def: CardDefinition): number {
  return manaValue(parseManaCost(def.manaCost));
}

/**
 * An object's mana value. {X} is 0 everywhere except on the stack, where it's
 * the chosen value, once for each X symbol (rule 202.3e): {X}{X} with X = 2 is 4.
 */
export function objectManaValue(s: GameState, c: CardInstance): number {
  // A transformed permanent's back face has no mana cost, but its mana value is its front face's (rule 712.8e),
  // and a melded permanent's is the total of its two front faces' (rule 712.8g). A permanent copying a back face
  // has mana value 0, so this applies only while the permanent isn't copying something.
  const card = s.cardDefs[c.defId];
  if (c.zone === 'battlefield' && c.transformed && card?.backFace && !c.faceDown && !activeCopy(s, c)) {
    const partner = c.meldedWith ? s.cards[c.meldedWith] : undefined;
    return manaValueOf(card) + (partner ? manaValueOf(s.cardDefs[partner.defId]!) : 0);
  }
  const def = currentDefinition(s, c);
  const base = manaValueOf(def);
  if (c.zone !== 'stack') return base;
  const item = s.stack.find((i) => i.kind === 'spell' && i.card === c.id);
  const x = item?.kind === 'spell' ? (item.x ?? 0) : 0;
  return base + x * (parseManaCost(def.manaCost).x ?? 0);
}

/** Card types whose cards are permanents: they resolve onto the battlefield and stay (rule 110.4). */
export const PERMANENT_TYPES: readonly CardType[] = ['land', 'creature', 'artifact', 'enchantment', 'planeswalker'];

/** Permanents: lands, creatures, artifacts, enchantments. They stay on the battlefield. */
export function isPermanentCard(def: CardDefinition): boolean {
  return def.types.some((t) => PERMANENT_TYPES.includes(t));
}

/** Instants and sorceries: they do what they say, then go to their owner's graveyard (rule 608.2n). */
export function isNonpermanentCard(def: CardDefinition): boolean {
  return !isPermanentCard(def);
}

/** Every card except a land is cast as a spell (rule 112.1); lands are played (rule 305.1). */
export function isSpellCard(def: CardDefinition): boolean {
  return !def.types.includes('land');
}

/** The broad categories a card belongs to, for filters like "nonland permanent" or "noncreature spell". */
export function categoriesOf(def: CardDefinition): CardCategory[] {
  const out: CardCategory[] = [];
  out.push(isPermanentCard(def) ? 'permanent' : 'nonpermanent');
  if (isSpellCard(def)) out.push('spell');
  return out;
}

/** Each basic land type has an intrinsic "{T}: Add [mana]" ability (rule 305.6). */
export const BASIC_LAND_TYPE_MANA: Readonly<Record<string, ManaType>> = {
  Plains: 'W',
  Island: 'U',
  Swamp: 'B',
  Mountain: 'R',
  Forest: 'G',
};

/**
 * The mana a permanent's mana abilities can make: its basic land types'
 * mana plus anything printed (`produces`), in WUBRG order.
 */
export function manaProduced(def: CardDefinition): ManaType[] {
  const made = new Set<ManaType>(def.produces ?? []);
  for (const sub of def.subtypes ?? []) {
    const mana = BASIC_LAND_TYPE_MANA[sub];
    if (mana && def.types.includes('land')) made.add(mana);
  }
  return MANA_TYPES.filter((m) => made.has(m));
}

/**
 * The mana a land "could produce" (rule 106.7: what its mana abilities would make, ignoring costs): its printed mana
 * plus what its paid abilities add (Golgari Rot Farm's "{T}: Add {B}{G}", a filter land's) and Tainted Wood's
 * conditional colors.
 */
function landCouldProduce(def: CardDefinition): ManaType[] {
  const made = new Set<ManaType>(manaProduced(def));
  for (const output of def.manaAbility?.paid?.outputs ?? []) {
    const m = parseManaCost(output);
    for (const t of MANA_TYPES) if ((m[t] ?? 0) > 0) made.add(t);
  }
  for (const m of def.manaAbility?.colorsIfControls?.colors ?? []) made.add(m);
  return MANA_TYPES.filter((m) => made.has(m));
}

/** The colors a permanent's "as this enters, choose a color" allows: any but the Thriving lands' own ("a color other than red"). */
export function colorChoices(s: GameState, card: InstanceId): Color[] {
  const other = currentDefinition(s, s.cards[card]!).chooseColorOtherThan;
  return (['W', 'U', 'B', 'R', 'G'] as const).filter((c) => c !== other);
}

export function isLegendary(def: CardDefinition): boolean {
  return def.supertypes?.includes('Legendary') ?? false;
}

/** Basic lands are exempt from the four-copy limit (rule 100.2a). */
export function isBasicLand(def: CardDefinition): boolean {
  return (def.supertypes?.includes('Basic') ?? false) && def.types.includes('land');
}

/** A mana ability paid by removing counters ("Remove a charge counter from this: Add one mana of any color") instead of tapping. */
export const tapFreeManaAbility = (def: CardDefinition): boolean => !!def.manaAbility?.removeCounter || !!def.manaAbility?.noTap;

/**
 * "Add X mana in any combination of {U} and/or {R}" (Vivi Ornitier): every way to make `n` mana from these kinds, each
 * listed in the kinds' order ({U}{U}, {U}{R}, {R}{R} for two).
 */
export function manaMixes(kinds: readonly ManaType[], n: number): ManaType[][] {
  if (n <= 0) return [[]];
  if (kinds.length === 0) return [];
  const [first, ...rest] = kinds;
  const out: ManaType[][] = [];
  for (let k = n; k >= 0; k--) {
    for (const tail of rest.length ? manaMixes(rest, n - k) : n - k === 0 ? [[]] : []) out.push([...Array.from({ length: k }, () => first!), ...tail]);
  }
  return out;
}

/** How many times a counter-removing mana ability can still be activated: the counters of its kind on the permanent. */
export function manaCounters(c: CardInstance, def: CardDefinition): number {
  const kind = def.manaAbility?.removeCounter;
  if (!kind) return 0;
  return kind === '+1/+1' ? (c.counters ?? 0) : (c.namedCounters?.[kind as keyof NonNullable<CardInstance['namedCounters']>] ?? 0);
}

/** How much one activation of a permanent's mana ability adds: one, a fixed amount, or one per counter. */
export function manaAbilityAmount(c: CardInstance, def: CardDefinition, s?: GameState): number {
  const ability = def.manaAbility;
  if (ability?.amountDifferentPowers && s) return new Set(s.turnOrder.flatMap((p) => s.players[p]!.battlefield.map((id) => s.cards[id]!)).filter((x) => x.controller === c.controller && !x.phasedOut && currentDefinition(s, x).types.includes('creature')).map((x) => powerOf(s, x))).size;
  if (ability?.removeCounter) return 1;
  if (ability?.amountEqualsPower && s) return Math.max(0, powerOf(s, c));
  if (ability?.amountPerCounter) {
    const kind = ability.amountPerCounter === true ? undefined : ability.amountPerCounter;
    // Empowered Autogenerator: the counter it adds first counts too.
    return (kind ? (c.namedCounters?.[kind] ?? 0) : (c.counters ?? 0)) + (ability.addCounterFirst ? 1 : 0);
  }
  if (ability?.amountWithCounters && (c.counters ?? 0) > 0) return ability.amountWithCounters;
  return ability?.amount ?? 1;
}

/**
 * How many times a paid mana ability adds its output right now: 0 when it
 * can't be used (below its station level, or "for each" counts nothing),
 * otherwise 1 or its "for each" count.
 */
export function paidManaTimes(s: GameState, c: CardInstance): number {
  const ability = currentDefinition(s, c).manaAbility;
  if (!ability?.paid) return 0;
  if (ability.paidStationLevel !== undefined && (c.namedCounters?.charge ?? 0) < ability.paidStationLevel) return 0;
  // Three Tree Mascot: "Activate only once each turn."
  if (ability.oncePerTurn && c.manaAbilityTurn === s.turnNumber) return 0;
  // Thornvault Forager: "{T}, Forage: ..." needs a Food or three graveyard cards.
  if (ability.paidForage && !canForage(s, c.controller)) return 0;
  return ability.paidTimes === undefined ? 1 : amountOf(s, ability.paidTimes, c.controller, c.id);
}

/**
 * The mana a permanent's mana ability can make right now: its printed mana
 * (and basic land types), plus "any color in your commander's color
 * identity" and "any color a land an opponent controls could produce".
 */
export function manaChoices(s: GameState, c: CardInstance): ManaType[] {
  const def = currentDefinition(s, c);
  // Ultima: a land with a blight counter loses its land types and abilities and has "{T}: Add {C}."
  if (def.types.includes('land') && (c.namedCounters?.blight ?? 0) > 0) return ['C'];
  const ability = def.manaAbility;
  const yours = () => s.players[c.controller]!.battlefield.map((id) => s.cards[id]!).filter((x) => x.controller === c.controller);
  // "Add {G} for each +1/+1 counter": nothing to add without counters.
  if (ability?.amountPerCounter && manaAbilityAmount(c, def) === 0) return [];
  // "Remove a charge counter: Add one mana": nothing to remove, no mana.
  if (ability?.removeCounter && manaCounters(c, def) === 0) return [];
  if (ability?.oncePerTurn && c.manaAbilityTurn === s.turnNumber) return [];
  // "Activate only during your turn" (Vivi Ornitier).
  if (ability?.yourTurnOnly && s.activePlayer !== c.controller) return [];
  // "X mana, where X is its power": nothing to add at power 0 or less.
  if (ability?.amountEqualsPower && manaAbilityAmount(c, def, s) === 0) return [];
  // "Activate only if you control five or more lands."
  if (ability?.ifLandsAtLeast && yours().filter((x) => currentDefinition(s, x).types.includes('land')).length < ability.ifLandsAtLeast) return [];
  // "Add one mana of the chosen color" (Crossroads Village): nothing until a color is chosen.
  // Thriving lands: "Add {R} or one mana of the chosen color".
  if (def.chooseColorAsEnters) return MANA_TYPES.filter((m) => m === def.chooseColorOtherThan || m === c.chosenColor);
  const made = new Set<ManaType>(manaProduced(def));
  if (ability?.anyColorIfControls && yours().some((x) => matchesObject(s, ability.anyColorIfControls, x, { controller: c.controller }))) {
    for (const m of ['W', 'U', 'B', 'R', 'G'] as const) made.add(m);
  }
  // Tainted Wood: "{T}: Add {B} or {G}. Activate only if you control a Swamp."
  const extra = ability?.colorsIfControls;
  if (extra && yours().some((x) => !x.phasedOut && matchesObject(s, extra.filter, x, { controller: c.controller, source: c.id }))) {
    for (const m of extra.colors) made.add(m);
  }
  if (def.manaAbility?.commanderIdentity) {
    for (const card of Object.values(s.cards)) {
      if (card.isCommander && card.owner === c.controller) {
        for (const color of s.cardDefs[card.defId]!.colorIdentity ?? []) made.add(color);
      }
    }
  }
  if (def.manaAbility?.yourLandColors) {
    for (const id of s.players[c.controller]!.battlefield) {
      const land = currentDefinition(s, s.cards[id]!);
      if (land.types.includes('land')) for (const m of landCouldProduce(land)) made.add(m);
    }
  }
  if (def.manaAbility?.opponentLandColors) {
    for (const pid of s.turnOrder) {
      if (pid === c.controller) continue;
      for (const id of s.players[pid]!.battlefield) {
        const land = currentDefinition(s, s.cards[id]!);
        if (land.types.includes('land')) for (const m of landCouldProduce(land)) if (m !== 'C') made.add(m);
      }
    }
  }
  return MANA_TYPES.filter((m) => made.has(m));
}

/** For lands like snarls: whether you have a card you could reveal to have it enter untapped. */
export function canReveal(s: GameState, c: CardInstance, controller: string = c.controller): boolean {
  // Shock lands: the choice is paying life (only with that much life).
  const payLife = currentDefinition(s, c).entersTappedUnless?.payLife;
  if (payLife) return s.players[controller]!.life >= payLife;
  const behold = currentDefinition(s, c).entersTappedUnless?.beholdSubtype;
  const subtypes = currentDefinition(s, c).entersTappedUnless?.revealSubtypes ?? (behold ? [behold] : undefined);
  if (!subtypes) return false;
  const hand = s.players[controller]!.hand.map((id) => s.cards[id]!).filter((x) => x.id !== c.id);
  return subtypes.some((t) => hand.some((x) => definitionHasSubtype(currentDefinition(s, x), t)));
}

/**
 * Whether a permanent enters tapped: always, or unless its condition holds
 * (checklands, battle lands, snarls). For snarls, `reveal` is the player's
 * choice; by default they reveal when they can.
 */
/**
 * The Wandering Minstrel, Horizon Explorer: "Lands you control enter untapped"
 * (its controller orders the replacement effects, and untapped wins), also
 * over an effect that puts the land onto the battlefield tapped.
 */
export function landEntersUntapped(s: GameState, c: CardInstance): boolean {
  return currentDefinition(s, c).types.includes('land') && !!s.players[c.controller]?.battlefield.some((id) => {
    const o = s.cards[id]!;
    return o.id !== c.id && o.controller === c.controller && !o.phasedOut && !!currentDefinition(s, o).statics?.some((st) => st.yourLandsEnterUntapped);
  });
}

export function entersTapped(s: GameState, c: CardInstance, reveal?: boolean): boolean {
  // Authority of the Consuls: "Creatures your opponents control enter tapped."
  if (currentDefinition(s,c).types.includes('creature')) {
    for (const pid of s.turnOrder) {
      if (pid === c.controller) continue;
      for (const id of s.players[pid]!.battlefield) {
        const o = s.cards[id]!;
        if (o.controller === pid && o.id !== c.id && currentDefinition(s, o).statics?.some((st) => st.opponentCreaturesEnterTapped)) return true;
      }
    }
  }
  const def = currentDefinition(s, c);
  if (landEntersUntapped(s, c)) return false;
  if (def.entersTapped) return true;
  const unless = def.entersTappedUnless;
  if (!unless) return false;
  // Played: PlayLand's `reveal`. Put onto the battlefield by a spell or ability: what its controller answered then (`entryReveal`).
  reveal = reveal ?? c.entryReveal;
  const defOf = (x: CardInstance) => currentDefinition(s, x);
  const mine = s.players[c.controller]!.battlefield.map((id) => s.cards[id]!).filter((x) => x.id !== c.id);
  if (unless.controlsSubtypes?.some((t) => mine.some((x) => definitionHasSubtype(defOf(x), t)))) return false;
  if (unless.otherSubtypeAtLeast && mine.filter((x) => !x.phasedOut && definitionHasSubtype(defOf(x), unless.otherSubtypeAtLeast!.subtype)).length >= unless.otherSubtypeAtLeast.count) return false;
  if (unless.basicLands !== undefined && mine.filter((x) => isBasicLand(defOf(x))).length >= unless.basicLands) {
    return false;
  }
  if (unless.revealSubtypes && reveal !== false && canReveal(s, c)) return false;
  if (unless.otherLands !== undefined && mine.filter((x) => !x.phasedOut && defOf(x).types.includes('land')).length >= unless.otherLands) return false;
  // Fast lands: "unless you control two or fewer other lands".
  if (unless.otherLandsAtMost !== undefined && mine.filter((x) => !x.phasedOut && defOf(x).types.includes('land')).length <= unless.otherLandsAtMost) return false;
  if (unless.planeswalker && mine.some((x) => !x.phasedOut && defOf(x).types.includes('planeswalker'))) return false;
  // Behold: a permanent of that subtype you control counts by itself; otherwise reveal one from your hand.
  if (unless.beholdSubtype) {
    if (mine.some((x) => !x.phasedOut && definitionHasSubtype(defOf(x), unless.beholdSubtype!))) return false;
    if (reveal !== false && canReveal(s, c)) return false;
  }
  // Shock lands: untapped only when the player chose to pay the life (playLand pays it).
  if (unless.payLife && reveal === true) return false;
  if (unless.opponentsLands !== undefined) {
    const theirs = s.turnOrder.filter((p) => p !== c.controller && !s.players[p]!.eliminated)
      .reduce((n, p) => n + s.players[p]!.battlefield.filter((id) => !s.cards[id]!.phasedOut && defOf(s.cards[id]!).types.includes('land')).length, 0);
    if (theirs >= unless.opponentsLands) return false;
  }
  if (unless.yourTurn && s.activePlayer === c.controller) return false;
  if (unless.yourTurnAtMost !== undefined && s.activePlayer === c.controller && (s.players[c.controller]!.turnsTaken ?? 0) <= unless.yourTurnAtMost) return false;
  return true;
}

/** Relic of Legends' cost has no tap symbol, so summoning sickness does not apply. */
export function legendaryManaCreatures(s: GameState, source: CardInstance): CardInstance[] {
  const ability = source.zone === 'battlefield' && !source.phasedOut ? currentDefinition(s, source).manaAbility : undefined;
  if (!ability?.tapLegendaryCreature && !ability?.tapArtifactForBlue) return [];
  return Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === source.controller && !c.tapped &&
    (ability.tapArtifactForBlue ? currentDefinition(s, c).types.includes('artifact') : currentDefinition(s,c).types.includes('creature') && isLegendary(currentDefinition(s, c))));
}

/** Baylen, the Haymaker: the untapped permanents its "Tap two untapped tokens you control: Add one mana of any color" could tap. */
export function manaTapPermanentsPool(s: GameState, source: CardInstance): string[] {
  const t = source.zone === 'battlefield' && !source.phasedOut ? currentDefinition(s, source).manaAbility?.tapPermanents : undefined;
  if (!t) return [];
  return Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === source.controller && !c.tapped &&
    matchesObject(s, t.filter, c, { controller: source.controller, source: source.id })).map((c) => c.id);
}

/** The mana a "tap another permanent" ability makes: any color (Relic of Legends) or {U} (Urza). */
export function tapOtherManaTypes(s: GameState, source: CardInstance): ManaType[] {
  return currentDefinition(s, source).manaAbility?.tapArtifactForBlue ? ['U'] : ['W', 'U', 'B', 'R', 'G'];
}

/** Active permanents whose abilities apply to their controller. */
/** The creatures a player controls on the battlefield (for coven). */
function battlefieldCreaturesOf(s: GameState, player: string): CardInstance[] {
  return librarySources(s, player).filter((c) => currentDefinition(s, c).types.includes('creature'));
}

function librarySources(s: GameState, player: string): CardInstance[] {
  return Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === player);
}
export function visibleLibraryTop(s: GameState, player: string): string | undefined {
  return librarySources(s, player).some((c) => currentDefinition(s, c).lookAtLibraryTop || currentDefinition(s, c).revealLibraryTop || currentDefinition(s, c).playFromLibraryTop) ? s.players[player]?.library[0] : undefined;
}
/** "Play with the top card of your library revealed" (Oracle of Mul Daya): the card every player sees on top of `player`'s library. */
export function revealedLibraryTop(s: GameState, player: string): string | undefined {
  return librarySources(s, player).some((c) => currentDefinition(s, c).revealLibraryTop) ? s.players[player]?.library[0] : undefined;
}
export function canCastLibraryTop(s: GameState, player: string, c: CardInstance, definition = currentDefinition(s, c)): boolean {
  if (c.zone !== 'library' || s.players[player]?.library[0] !== c.id) return false;
  // The Lunar Whale: "As long as The Lunar Whale attacked this turn, you may play the top card of your library."
  if (librarySources(s, player).some((source) => currentDefinition(s, source).playFromLibraryTopIfAttacked && source.attackedTurn === s.turnNumber)) return true;
  // "You may play lands and cast Bird spells from the top of your library" (Traveling Chocobo).
  if (librarySources(s, player).some((source) => {
    const filter = currentDefinition(s, source).playFromLibraryTop;
    return !!filter && matchesObject(s, filter, c, { controller: player, source: source.id });
  })) return true;
  // Coven (Augur of Autumn): three or more creatures you control with different powers.
  const coven = new Set(battlefieldCreaturesOf(s, player).map((k) => powerOf(s, k))).size >= 3;
  if (coven && librarySources(s, player).some((source) => {
    const filter = currentDefinition(s, source).playFromLibraryTopWithCoven;
    return !!filter && matchesObject(s, filter, c, { controller: player, source: source.id });
  })) return true;
  if (!definition.types.includes('creature')) return false;
  return librarySources(s, player).some((source) => {
    const host = source.attachedTo ? s.cards[source.attachedTo] : undefined;
    return currentDefinition(s, source).castCreaturesFromLibraryTopWhileAttached && !!host && host.zone === 'battlefield' && !host.phasedOut && currentDefinition(s,host).types.includes('creature');
  });
}
/** Each entry is an ability of the equipped creature, distinct from its printed mana abilities. */
export function grantedManaAbilities(s: GameState, c: CardInstance): { source: string; mana: ManaType[]; restricted?: ManaRestriction; amount?: number; sacrifice?: boolean }[] {
  if (c.zone !== 'battlefield' || c.phasedOut) return [];
  // Emrakul, the Exigent Doom: "{T}: Add {C}{C}" until that card is cast from exile.
  const linked = c.manaWhileExiled && s.cards[c.manaWhileExiled.card];
  const fromExiled = linked && linked.zone === 'exile' && (linked.zoneChanges ?? 0) === c.manaWhileExiled!.object ? [{ source: linked.id, mana: ['C'] as ManaType[], amount: 2 }] : [];
  // "Loses all abilities" also removes mana abilities other permanents gave it before then (rule 613.7).
  const lost = lostAllAbilitiesAt(s, c);
  const sources = Object.values(s.cards).filter((source) => source.zone === 'battlefield' && !source.phasedOut && objectTimestamp(source) >= lost);
  // An Equipment's "equipped creature has ..." (Summoning Materia).
  const fromEquipment = !currentDefinition(s, c).types.includes('creature')
    ? []
    : sources.filter((equipment) => equipment.attachedTo === c.id).flatMap((equipment) =>
        (currentDefinition(s, equipment).statics ?? []).filter((spec) => spec.affects === 'EquippedCreature' && spec.grantsMana).map((spec) => ({ source: equipment.id, mana: spec.grantsMana! })));
  // "Other permanents you control have '{T}: Add one mana of any color'" (A Realm Reborn).
  const fromStatics = sources.flatMap((source) =>
    (currentDefinition(s, source).statics ?? [])
      .filter((spec) => spec.affects === 'EachMatching' && spec.grantsMana && matchesObject(s, spec.filter, c, { controller: source.controller, source: source.id }) && (!spec.grantsManaToChosenName || currentDefinition(s, c).name === source.chosenOption))
      .map((spec) => ({ source: source.id, mana: spec.grantsMana!, ...(spec.grantsManaRestricted ? { restricted: spec.grantsManaRestricted } : {}), ...(spec.grantsManaAmount ? { amount: spec.grantsManaAmount } : {}), ...(spec.grantsManaSacrifice ? { sacrifice: true } : {}) })));
  return [...fromExiled, ...fromEquipment, ...fromStatics];
}
