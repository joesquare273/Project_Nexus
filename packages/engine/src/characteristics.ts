// What a permanent is right now (rule 613): its printed card, then static
// abilities (including Equipment), "until end of turn" effects and +1/+1
// counters. Every rule that asks about power, toughness, keywords or
// subtypes goes through here, so a buff only has to be described once.
//
// Type and color changes use timestamps in cardface.ts. Ability changes add
// or remove keywords; base power/toughness setters use timestamps, then additive
// modifiers and counters apply in their own layers.

import { becomesCreatureTimestamp, currentDefinition, definitionHasSubtype, definitionSubtypes, lostAllAbilitiesAt, objectTimestamp, staticTimestamp } from './cardface.ts';
import { matchesObject } from './filters.ts';
import { cachedCharacteristics } from './querycache.ts';
import { colorsOf, isPermanentCard } from './typerules.ts';
import { objectManaValue } from './typerules.ts';
import type {
  AnyCounter,
  Amount,
  CardDefinition,
  CardInstance,
  CountKind,
  GameState,
  InstanceId,
  Keyword,
  PlayerId,
  StaticSpec,
  TemporaryEffect,
  TemporaryFlag,
  WardCost,
} from './types.ts';

/** How many counters of a kind are on a card. */
export function countersOf(c: CardInstance, kind: AnyCounter): number {
  return kind === '+1/+1' ? (c.counters ?? 0) : (c.namedCounters?.[kind] ?? 0);
}

/** Every kind of counter on a card, with how many. */
export function allCounters(c: CardInstance): [AnyCounter, number][] {
  const out: [AnyCounter, number][] = (c.counters ?? 0) > 0 ? [['+1/+1', c.counters!]] : [];
  for (const [kind, n] of Object.entries(c.namedCounters ?? {})) if (n > 0) out.push([kind as AnyCounter, n]);
  return out;
}

export function totalCounters(c: CardInstance): number {
  return allCounters(c).reduce((n, [, k]) => n + k, 0);
}

export interface Characteristics {
  power: number;
  toughness: number;
  keywords: Set<Keyword>;
  subtypes: string[];
  /** Total ward cost, for display. */
  ward: number;
  /** Each instance of ward {N}: each triggers and asks for its own payment (rule 702.21b). */
  wards: number[];
  /** Instances of melee: each triggers separately (rule 702.121b), so two Depthshaker Titans give two. */
  melee: number;
}

const def = currentDefinition;

function battlefieldCards(s: GameState): CardInstance[] {
  return s.turnOrder.flatMap((pid) => s.players[pid]!.battlefield.map((id) => s.cards[id]!));
}

export function isEquipment(s: GameState, c: CardInstance): boolean {
  return def(s, c).subtypes?.includes('Equipment') ?? false;
}

/** Equipment attached to this creature. */
export function equipmentOn(s: GameState, creature: InstanceId): CardInstance[] {
  return battlefieldCards(s).filter((e) => e.attachedTo === creature && isEquipment(s, e));
}

/** Enchanted: an Aura on the battlefield is attached to it. */
export function isEnchanted(s: GameState, c: CardInstance): boolean {
  return c.zone === 'battlefield' && aurasOn(s, c.id).length > 0;
}

/** The Auras attached to a permanent. */
export function aurasOn(s: GameState, id: InstanceId): CardInstance[] {
  return Object.values(s.cards).filter((x) => x.zone === 'battlefield' && x.attachedTo === id && !x.phasedOut && (currentDefinition(s, x).subtypes ?? []).includes('Aura'));
}

export function isEquipped(s: GameState, c: CardInstance): boolean {
  return c.zone === 'battlefield' && equipmentOn(s, c.id).length > 0;
}

/** Modifications are checked from the creature's controller's point of view (rule 700.9). */
export function isModified(s: GameState, c: CardInstance): boolean {
  if (c.zone !== 'battlefield' || c.phasedOut) return false;
  return isEquipped(s, c) || totalCounters(c) > 0 || battlefieldCards(s).some(a =>
    a.attachedTo === c.id && a.controller === c.controller && def(s, a).subtypes?.includes('Aura'));
}

/** How many of something there are, from `player`'s point of view. */
export function countOf(s: GameState, kind: CountKind, player: PlayerId, source?: InstanceId): number {
  const yours = () => battlefieldCards(s).filter((c) => c.controller === player);
  const creature = (c: CardInstance) => def(s, c).types.includes('creature');
  switch (kind) {
    case 'OpponentsDamagedBySourceOrDragonThisTurn': {
      const currentObject = source ? (s.cards[source]?.zoneChanges ?? 0) : -1;
      return new Set((s.combatDamageHistory ?? []).filter((hit) =>
        hit.player !== player && !s.players[hit.player]!.eliminated &&
        (hit.dragon || (hit.source === source && hit.sourceObject === currentObject)),
      ).map((hit) => hit.player)).size;
    }
    case 'EquipmentYouControl':
      return yours().filter((c) => isEquipment(s, c)).length;
    case 'CreaturesYouControl':
      return yours().filter(creature).length;
    case 'EquippedCreaturesYouControl':
      return yours().filter((c) => creature(c) && isEquipped(s, c)).length;
    case 'PermanentCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => isPermanentCard(def(s, s.cards[id]!))).length;
    case 'NoncreatureNonlandCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => {
        const types = def(s, s.cards[id]!).types;
        return !types.includes('creature') && !types.includes('land');
      }).length;
    case 'CardTypesAmongCardsExiledWithThis': {
      const from = source ? s.cards[source] : undefined;
      if (!from) return 0;
      return new Set(Object.values(s.cards).filter((c) => c.zone === 'exile' && c.exiledWith?.source === from.id && c.exiledWith.sourceObject === (from.zoneChanges ?? 0)).flatMap((c) => def(s, c).types)).size;
    }
    case 'CardTypesInAllGraveyards':
      return new Set(s.turnOrder.flatMap((pid) => s.players[pid]!.graveyard.flatMap((id) => def(s, s.cards[id]!).types))).size;
    case 'TotalToughnessOfCreaturesYouControl':
      return yours().filter(creature).reduce((n, c) => n + characteristics(s, c).toughness, 0);
    case 'CardsExiledThisTurn':
      return s.cardsExiledThisTurn ?? 0;
    case 'CreaturesYouControlDiedThisTurn':
      return s.creatureDeathsByController?.[player] ?? 0;
    case 'PermanentsPutIntoGraveyardThisTurn':
      return s.permanentsToGraveyardThisTurn ?? 0;
    case 'CreaturesDiedThisTurn':
      return s.creaturesDiedThisTurn;
    case 'OpponentCreaturesDiedThisTurn':
      return Object.entries(s.creatureDeathsByController ?? {}).reduce((n, [pid, k]) => (pid === player ? n : n + k), 0);
    case 'OpponentsDealtCombatDamageThisTurn':
      return new Set((s.combatDamageHistory ?? []).map((h) => h.player).filter((p) => p !== player)).size;
    case 'DevotionToRed':
      // The mana costs of the permanents as they are now (rule 700.5): a copy counts what it copies, a transformed
      // or melded permanent's back face has no mana cost, and neither has a face-down one.
      return yours().reduce((n, c) => n + ((def(s, c).manaCost ?? '').match(/\{[^}]*R[^}]*\}/g)?.length ?? 0), 0);
    case 'CardsInYourGraveyard':
      return s.players[player]!.graveyard.length;
    case 'LandCardsInAllGraveyards':
      return Object.values(s.players).reduce((n, p) => n + p.graveyard.filter((id) => def(s, s.cards[id]!).types.includes('land')).length, 0);
    case 'LandsEnteredUnderYourControlThisTurn': {
      const p = s.players[player]!;
      return p.landsEnteredTurn === s.turnNumber ? (p.landsEntered ?? 0) : 0;
    }
    case 'LandsYouControl':
      return battlefieldCards(s).filter((c) => c.controller === player && def(s, c).types.includes('land')).length;
    case 'CreatureCardsYouOwnInExileAndGraveyard':
      // Huskburster Swarm: a face-down card in exile (foretold, or linked and hidden from someone) has no card types
      // (rule 708.2).
      return Object.values(s.cards).filter((c) => c.owner === player && !c.isToken && (c.zone === 'graveyard' || (c.zone === 'exile' && !c.faceDown && c.foretoldTurn === undefined && !(c.linkedExile && s.turnOrder.some((pid) => !c.linkedExile!.lookers.includes(pid)))))
        && def(s, c).types.includes('creature')).length;
    case 'OpponentsWithOneOrFewerCardsInHand':
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated && s.players[pid]!.hand.length <= 1).length;
    case 'BlightCountersOnThis': {
      // As it last existed if it has left the battlefield (rule 608.2h).
      const c = source ? s.cards[source] : undefined;
      return !c ? 0 : c.zone === 'battlefield' ? countersOf(c, 'blight') : (c.lastCounters?.blight ?? 0);
    }
    case 'LandsYouControlWithFloodCounters':
      return battlefieldCards(s).filter((c) => c.controller === player && def(s, c).types.includes('land') && countersOf(c, 'flood') > 0).length;
    case 'IslandsYouControl':
      return battlefieldCards(s).filter((c) => c.controller === player && subtypesOf(s, c).includes('Island')).length;
    case 'ForestsYouControl':
      return battlefieldCards(s).filter((c) => c.controller === player && subtypesOf(s, c).includes('Forest')).length;
    case 'LandCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => def(s, s.cards[id]!).types.includes('land')).length;
    case 'CreaturesOnBattlefield':
      return battlefieldCards(s).filter(creature).length;
    case 'CreaturesYouControlWithCounters':
      return yours().filter((c) => creature(c) && (c.counters ?? 0) > 0).length;
    case 'InstantAndSorceryCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => {
        const types = def(s, s.cards[id]!).types;
        return types.includes('instant') || types.includes('sorcery');
      }).length;
    case 'CardsNamedThisInYourGraveyard': {
      const name = source && s.cards[source] ? def(s, s.cards[source]!).name : undefined;
      return name ? s.players[player]!.graveyard.filter((id) => def(s, s.cards[id]!).name === name).length : 0;
    }
    case 'ArtificersYouControlAndInYourGraveyard':
      return yours().filter((c) => subtypesOf(s, c).includes('Artificer')).length + s.players[player]!.graveyard.filter((id) => definitionHasSubtype(def(s, s.cards[id]!), 'Artificer')).length;
    case 'CreatureCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => def(s, s.cards[id]!).types.includes('creature')).length;
    case 'CountersAmongYourArtifactsAndCreatures':
      return yours().filter((c) => creature(c) || def(s, c).types.includes('artifact')).reduce((n, c) => n + totalCounters(c), 0);
    case 'CountersOnThis':
      return source && s.cards[source] ? totalCounters(s.cards[source]!) : 0;
    case 'CountersAmongCreaturesYouControl':
      return yours().filter(creature).reduce((n, c) => n + totalCounters(c), 0);
    case 'PlayersWhoLostLifeThisTurn':
      return s.turnOrder.filter((pid) => (s.players[pid]!.lifeLostThisTurn ?? 0) > 0).length;
    case 'OpponentsWhoLostLifeThisTurn':
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated && (s.players[pid]!.lifeLostThisTurn ?? 0) > 0).length;
    case 'CreaturesExiledUnderOpponentsControlThisTurn':
      return Object.entries(s.creaturesExiledThisTurn ?? {}).reduce((n, [pid, k]) => n + (pid !== player ? k : 0), 0);
    case 'OpponentsYouAttackedThisCombat': {
      if (s.combat?.declaredOpponents) return (s.combat.declaredOpponents[player] ?? []).length;
      const attacked = (s.combat?.attacks ?? []).filter((a) => s.cards[a.attacker]?.controller === player).map((a) => a.defender);
      return new Set(attacked).size;
    }
    case 'Opponents':
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated).length;
    case 'NontokenCreaturesEnteredUnderYourControlThisTurn':
      return yours().filter((c) => creature(c) && !c.isToken && c.enteredTurn === s.turnNumber).length + (s.enteredAndLeftThisTurn?.[player] ?? 0);
    case 'NontokenCreaturesYouControlThatEnteredThisTurn':
      return yours().filter((c) => creature(c) && !c.isToken && c.enteredTurn === s.turnNumber).length;
    case 'GreatestToughnessAmongYourCreatures':
      return Math.max(0, ...yours().filter(creature).map((c) => characteristics(s, c).toughness));
    case 'GreatestPowerAmongYourCreatures':
      return Math.max(0, ...yours().filter(creature).map((c) => characteristics(s, c).power));
    case 'ColorsAmongYourPermanents': {
      const colors = new Set<string>();
      for (const c of yours()) for (const k of colorsOf(def(s, c))) colors.add(k);
      return colors.size;
    }
    case 'ArtifactsOpponentsControl':
      return battlefieldCards(s).filter((c) => c.controller !== player && def(s, c).types.includes('artifact')).length;
    case 'OpponentsWithPower4Creature':
      return s.turnOrder.filter(
        (pid) =>
          pid !== player &&
          !s.players[pid]!.eliminated &&
          battlefieldCards(s).some((c) => c.controller === pid && creature(c) && characteristics(s, c).power >= 4),
      ).length;
    case 'SoldiersYouControl':
      return yours().filter((c) => creature(c) && definitionHasSubtype(def(s, c), 'Soldier')).length;
    case 'OpponentsWithMoreCreatures': {
      const creatures = (pid: PlayerId) => battlefieldCards(s).filter((c) => c.controller === pid && creature(c)).length;
      const mine = creatures(player);
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated && creatures(pid) > mine).length;
    }
    case 'CommanderCastsFromCommandZone':
      return Object.values(s.players[player]!.commanderCasts ?? {}).reduce((n, k) => n + k, 0);
    case 'PlayersWithOneOrFewerCardsInHand':
      return s.turnOrder.filter((pid) => !s.players[pid]!.eliminated && s.players[pid]!.hand.length <= 1).length;
    case 'ArtifactOrCreatureCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => { const t = def(s, s.cards[id]!).types; return t.includes('artifact') || t.includes('creature'); }).length;
    case 'GreatestInstantOrSorceryManaValueYouCastThisTurn':
      return s.players[player]!.greatestInstantOrSorceryManaValueThisTurn ?? 0;
    case 'PlusOneCountersOnThis':
      return source && s.cards[source] ? (s.cards[source]!.counters ?? 0) : 0;
    case 'InstantOrSorcerySpellsYouCastThisTurn':
      return s.players[player]!.instantOrSorcerySpellsThisTurn ?? 0;
    case 'TotalPowerOfCreaturesYouControl':
      return battlefieldCards(s).filter((c) => c.controller === player && !c.phasedOut && def(s, c).types.includes('creature')).reduce((n, c) => n + Math.max(0, powerOf(s, c)), 0);
    case 'TappedLandsOpponentsControl':
      return battlefieldCards(s).filter((c) => c.controller !== player && !s.players[c.controller]!.eliminated && c.tapped && def(s, c).types.includes('land')).length;
    case 'OpponentsWithMoreLands': {
      const lands = (pid: PlayerId) => battlefieldCards(s).filter((c) => c.controller === pid && def(s, c).types.includes('land')).length;
      const mine = lands(player);
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated && lands(pid) > mine).length;
    }
    case 'OpponentsWithMoreLife': {
      const mine = s.players[player]!.life;
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated && s.players[pid]!.life > mine).length;
    }
    case 'OpponentsWithMoreCardsInHand': {
      const mine = s.players[player]!.hand.length;
      return s.turnOrder.filter((pid) => pid !== player && !s.players[pid]!.eliminated && s.players[pid]!.hand.length > mine).length;
    }
    case 'AurasAttachedToThis':
      return source ? aurasOn(s, source).length : 0;
    case 'AurasYouControlAttachedToCreatures':
      return s.players[player]!.battlefield.map((id) => s.cards[id]!).filter((x) => x.controller === player && !x.phasedOut && (currentDefinition(s, x).subtypes ?? []).includes('Aura') && !!x.attachedTo && s.cards[x.attachedTo]?.zone === 'battlefield' && currentDefinition(s, s.cards[x.attachedTo]!).types.includes('creature')).length;
    case 'AurasYouControl':
      return s.players[player]!.battlefield.map((id) => s.cards[id]!).filter((x) => x.controller === player && !x.phasedOut && (currentDefinition(s, x).subtypes ?? []).includes('Aura')).length;
    case 'TappedCreaturesOfEnchantedController': {
      const host = source ? s.cards[s.cards[source]?.attachedTo ?? ''] : undefined;
      if (!host) return 0;
      return s.players[host.controller]!.battlefield.map((id) => s.cards[id]!).filter((c) => c.controller === host.controller && c.tapped && !c.phasedOut && currentDefinition(s, c).types.includes('creature')).length;
    }
    case 'LoreCountersOnThis':
      return source && s.cards[source] ? countersOf(s.cards[source]!, 'lore') : 0;
    case 'CreatureAndPlaneswalkerCardsInYourGraveyard':
      return s.players[player]!.graveyard.filter((id) => { const t = def(s, s.cards[id]!).types; return t.includes('creature') || t.includes('planeswalker'); }).length;
    case 'CardsYouDiscardedThisTurn': {
      const d = s.players[player]!.discardedThisTurn;
      return d?.turn === s.turnNumber ? d.count : 0;
    }
    case 'BasicLandTypesAmongYourLands':
      return new Set(yours().filter((x) => def(s, x).types.includes('land')).flatMap((x) => subtypesOf(s, x).filter((t) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].includes(t)))).size;
    case 'SpellsYouCastThisTurn':
      return s.players[player]!.spellsCastThisTurn ?? 0;
    case 'GreatestManaValueInYourGraveyard':
      return Math.max(0, ...s.players[player]!.graveyard.map((id) => objectManaValue(s, s.cards[id]!)));
    case 'ColorsAmongYourOtherArtifacts': {
      const colors = new Set<string>();
      for (const c of yours()) if (c.id !== source && def(s, c).types.includes('artifact')) for (const k of colorsOf(def(s, c))) colors.add(k);
      return colors.size;
    }
    case 'PlaneswalkerTypesAmongYourPlaneswalkers':
      return new Set(yours().filter((c) => def(s, c).types.includes('planeswalker')).flatMap((c) => subtypesOf(s, c))).size;
    case 'CardsInYourLibrary':
      return s.players[player]!.library.length;
    case 'CardsYouDrewThisTurn':
      return s.players[player]!.cardsDrawnThisTurn ?? 0;
    case 'CardsInYourHand':
      return s.players[player]!.hand.length;
    case 'ChargeCountersOnThis':
      return source && s.cards[source] ? countersOf(s.cards[source]!, 'charge') : 0;
    case 'LifeGainedThisTurn':
      return s.players[player]!.lifeGainedThisTurn ?? 0;
    case 'SoulCountersOnThis':
      return source && s.cards[source] ? countersOf(s.cards[source]!, 'soul') : 0;
    case 'UnspentManaYouHave': {
      const p = s.players[player]!;
      const sum = (pool?: Partial<Record<string, number>>) => Object.values(pool ?? {}).reduce((n: number, k) => n + (k ?? 0), 0);
      return sum(p.manaPool) + sum(p.equipmentMana) + sum(p.noncreatureSpellMana) + sum(p.artifactMana) + Object.values(p.restrictedMana ?? {}).reduce((n, pool) => n + sum(pool), 0);
    }
    case 'ArtifactsYouControl':
      return yours().filter((c) => def(s, c).types.includes('artifact')).length;
    case 'TotalManaValueOfYourOtherPermanents':
      return yours().filter((c) => c.id !== source).reduce((n, c) => n + objectManaValue(s, c), 0);
    case 'GreatestManaValueAmongYourOtherArtifacts':
      return Math.max(0, ...yours().filter((c) => c.id !== source && def(s, c).types.includes('artifact')).map((c) => objectManaValue(s, c)));
    case 'YourLifeTotal':
      return Math.max(0, s.players[player]!.life);
    case 'CardsYouOwnInExile':
      return Object.values(s.cards).filter((c) => c.zone === 'exile' && c.owner === player && !c.isToken).length;
    case 'DifferentlyNamedLandsYouControl':
      return new Set(yours().filter((c) => def(s, c).types.includes('land')).map((c) => def(s, c).name)).size;
    case 'SourcePower': {
      const c = source ? s.cards[source] : undefined;
      return c?.zone === 'battlefield' ? Math.max(0, characteristics(s, c).power) : 0;
    }
    case 'MulticoloredPermanentsYouControl':
      return yours().filter((c) => colorsOf(def(s, c)).length >= 2).length;
    case 'CreaturesAndSpacecraftYouControl':
      return yours().filter((c) => creature(c) || subtypesOf(s, c).includes('Spacecraft')).length;
    case 'OtherCreaturesAndArtifactsYouControl':
      return yours().filter((c) => c.id !== source && (creature(c) || def(s, c).types.includes('artifact'))).length;
    case 'GreatestManaValueAmongYourArtifacts':
      return Math.max(0, ...yours().filter((c) => def(s, c).types.includes('artifact')).map((c) => objectManaValue(s, c)));
    case 'EquippedAttackingCreaturesYouControl':
      return yours().filter((c) => creature(c) && isEquipped(s, c) && (s.combat?.attacks.some((a) => a.attacker === c.id) ?? false)).length;
  }
}

export function amountOf(s: GameState, amount: Amount | undefined, player: PlayerId, source?: InstanceId): number {
  if (amount === undefined) return 0;
  if (typeof amount === 'number') return amount;
  // Amounts that refer back to earlier in the same spell or ability are worked out while it resolves.
  if ('of' in amount) return 0;
  if ('matching' in amount) return battlefieldCards(s).filter((c) => !c.phasedOut && matchesObject(s, amount.matching, c, { controller: player, ...(source ? { source } : {}) })).length * (amount.times ?? 1);
  const total = amount.count.reduce((n, kind) => n + countOf(s, kind, player, source), 0);
  return Math.floor(total / (amount.per ?? 1)) * (amount.times ?? 1) + (amount.plus ?? 0);
}

/** Cards whose static abilities may apply: permanents, and graveyard cards with abilities that work from there (Anger). */
function staticSources(s: GameState): CardInstance[] {
  const out = battlefieldCards(s);
  for (const pid of s.turnOrder) {
    for (const id of s.players[pid]!.graveyard) {
      const c = s.cards[id]!;
      if (def(s, c).statics?.some((st) => st.zone === 'graveyard')) out.push(c);
    }
  }
  return out;
}

/** Layer 4 subtype additions, independent of ability and power/toughness evaluation; a changeling is every creature type. */
export function subtypesOf(s: GameState, c: CardInstance): string[] {
  return definitionSubtypes(def(s, c));
}

/** Whether a static ability of `source` applies to `c`. */
export function staticAffects(s: GameState, source: CardInstance, spec: StaticSpec, c: CardInstance): boolean {
  if (spec.ifChosenOption !== undefined && source.chosenOption !== spec.ifChosenOption) return false;
  // Corrupted: "as long as an opponent has three or more poison counters".
  if (spec.conditions?.includes('corrupted') && !corrupted(s, source.controller)) return false;
  // Threshold: seven or more cards in your graveyard.
  if (spec.conditions?.includes('threshold') && s.players[source.controller]!.graveyard.length < 7) return false;
  if (spec.conditions?.includes('gainedLifeThisTurn') && !s.players[source.controller]!.lifeGainedThisTurn) return false;
  if (spec.conditions?.includes('lostLifeThisTurn') && !s.players[source.controller]!.lifeLostThisTurn) return false;
  if (spec.conditions?.includes('cityBlessing') && !s.players[source.controller]!.cityBlessing) return false;
  if (spec.conditions?.includes('opponentAtMostTenLife') && !s.turnOrder.some((p) => p !== source.controller && !s.players[p]!.eliminated && s.players[p]!.life <= 10)) return false;
  if (spec.ifClassLevelAtLeast !== undefined && (source.classLevel ?? 1) < spec.ifClassLevelAtLeast) return false;
  // Keen-Eyed Curator: "as long as there are four or more card types among cards exiled with this creature".
  if (spec.ifCount && countOf(s, spec.ifCount.count, source.controller, source.id) < spec.ifCount.atLeast) return false;
  if (spec.conditions?.includes('opponentDealtNoncombatDamage') && !s.turnOrder.some((pid) => pid !== source.controller && s.players[pid]!.noncombatDamageTurn === s.turnNumber)) return false;
  // "As long as you control a Mountain" (printed subtypes, so this never asks for characteristics).
  if (spec.ifYouControlSubtype) {
    const yours = battlefieldCards(s).filter((x) => x.controller === source.controller);
    if (!yours.some((x) => definitionHasSubtype(def(s, x), spec.ifYouControlSubtype!))) return false;
  }
  // "As long as you control seven or more lands" / "another artifact".
  if (spec.ifYouControlAtLeast) {
    const { filter, atLeast } = spec.ifYouControlAtLeast;
    const count = battlefieldCards(s).filter((x) => x.controller === source.controller && !x.phasedOut && matchesObject(s, filter, x, { controller: source.controller, source: source.id })).length;
    if (count < atLeast) return false;
  }
  if (spec.affects === 'EachMatching') {
    // An ability an Equipment grants to others while attached (Dancer's Chakrams).
    if (spec.conditions?.includes('attached') && !source.attachedTo) return false;
    // "During your turn, ..." (Memorial Team Leader, Blacksmith's Talent).
    if (spec.conditions?.includes('yourTurn') && s.activePlayer !== source.controller) return false;
    // Filters avoid power/toughness; subtypes are evaluated separately in layer 4.
    return c.zone === 'battlefield' && matchesObject(s, spec.filter, c, { controller: source.controller, source: source.id });
  }
  return staticApplies(s, source, spec) === c.id;
}

function staticApplies(s: GameState, source: CardInstance, spec: StaticSpec): InstanceId | null {
  const affected = spec.affects === 'Self' ? source.id : source.attachedTo;
  if (!affected) return null;
  for (const condition of spec.conditions ?? []) {
    if (condition === 'yourTurn' && s.activePlayer !== source.controller) return null;
    if (condition === 'attacking' && !s.combat?.attacks.some((a) => a.attacker === affected)) return null;
    if (condition === 'equipped' && !isEquipped(s, s.cards[affected]!)) return null;
    if (condition === 'legendary' && !def(s, s.cards[affected]!).supertypes?.includes('Legendary')) return null;
    if (condition === 'twoSpellsThisTurn' && (s.players[source.controller]!.spellsCastThisTurn ?? 0) < 2) return null;
    if (condition === 'twoNoncreatureSpellsThisTurn' && (s.players[source.controller]!.noncreatureSpellsThisTurn ?? 0) < 2) return null;
    if (condition === 'gainedLifeThisTurn' && !s.players[source.controller]!.lifeGainedThisTurn) return null;
    if (condition === 'lostLifeThisTurn' && !s.players[source.controller]!.lifeLostThisTurn) return null;
    if (condition === 'cityBlessing' && !s.players[source.controller]!.cityBlessing) return null;
    if (condition === 'opponentAtMostTenLife' && !s.turnOrder.some((p) => p !== source.controller && !s.players[p]!.eliminated && s.players[p]!.life <= 10)) return null;
  }
  return affected;
}

/**
 * Each instance of ward the permanent has (rule 702.21): ward {N} from its card and from other permanents, and the
 * "Ward—" costs printed on it. Each one triggers on its own (rule 702.21b).
 */
export function wardInstances(s: GameState, c: CardInstance): WardCost[] {
  const d = def(s, c);
  return [
    ...characteristics(s, c).wards.map((generic) => ({ generic })),
    ...(d.wardLife ? [{ life: d.wardLife }] : []),
    ...(d.wardLifeEqualsPower ? [{ lifeEqualsPower: true }] : []),
    ...(d.wardDiscardRandom ? [{ discardRandom: true }] : []),
  ];
}

/** The card's current characteristics. Cards off the battlefield are just their printed card. */
export function characteristics(s: GameState, c: CardInstance): Characteristics {
  return cachedCharacteristics(s, c, () => computeCharacteristics(s, c));
}

function computeCharacteristics(s: GameState, c: CardInstance): Characteristics {
  const d = def(s, c);
  const out: Characteristics = {
    power: c.tokenSize ?? d.power ?? 0,
    toughness: c.tokenSize ?? d.toughness ?? 0,
    keywords: new Set(d.keywords ?? []),
    subtypes: subtypesOf(s, c),
    ward: d.ward ?? 0,
    wards: d.ward ? [d.ward] : [],
    melee: d.keywords?.filter((k) => k === 'Melee').length ?? 0,
  };
  // "Adeline's power is equal to the number of creatures you control" (rule 604.3: in every zone).
  if (d.powerFromCount) {
    out.power = countOf(s, d.powerFromCount, c.controller, c.id);
    if (d.toughnessFromCountPlus !== undefined) out.toughness = out.power + d.toughnessFromCountPlus;
  }
  if (d.ptPlusCounts) {
    const n = d.ptPlusCounts.reduce((sum, k) => sum + countOf(s, k, c.controller, c.id), 0);
    out.power += n;
    out.toughness += n;
  }
  if (c.zone !== 'battlefield') return out;
  // Ruric Thar, Magecrusher: hexproof until it has dealt combat damage.
  if (d.hexproofUntilCombatDamage && !c.dealtCombatDamage) out.keywords.add('Hexproof');

  // Layer 6 (rule 613.1f) in timestamp order (rule 613.7): abilities other effects give it, keyword counters, and
  // effects that remove abilities. "Loses all abilities" also removes what older effects gave it; newer ones still apply.
  const layer6: Layer6Effect[] = [];
  const lost = lostAllAbilitiesAt(s, c);
  if (lost > -Infinity) layer6.push({ timestamp: lost, step: 0, clear: true });
  // Base-setting effects share layer 7b; later timestamps win before additions/counters. The definition's base power
  // and toughness may come from a "becomes a creature" effect (Fractalize, Puppet Crafting) with its own timestamp.
  // Only looked up once something else sets base power and toughness (usually nothing does).
  // Each one applies in timestamp order (rule 613.7); one that sets only toughness (Maha) leaves the power as it is.
  const base7b: { timestamp: number; power?: number; toughness: number }[] = [];
  for (const source of staticSources(s)) {
    for (const spec of def(s, source).statics ?? []) {
      if (!(spec.basePowerToughness || spec.basePTFromLife || spec.baseToughness !== undefined) || (spec.zone ?? 'battlefield') !== source.zone || !staticAffects(s, source, spec, c)) continue;
      const timestamp = objectTimestamp(source);
      // "Base power and toughness X/X, where X is your life total" (Aettir and Priwen).
      const life = s.players[source.controller]!.life;
      if (spec.basePTFromLife || spec.basePowerToughness) {
        const [power, toughness] = spec.basePTFromLife ? [life, life] : spec.basePowerToughness!;
        base7b.push({ timestamp, power, toughness });
      }
      // "Creatures your opponents control have base toughness 1" (Maha, Its Feathers Night).
      if (spec.baseToughness !== undefined) base7b.push({ timestamp, toughness: spec.baseToughness });
    }
  }
  for (const effect of s.temporaryEffects) {
    if (effect.affected !== c.id || !effect.basePowerToughness || !effectLasts(s, effect)) continue;
    base7b.push({ timestamp: effect.timestamp ?? 0, power: effect.basePowerToughness[0], toughness: effect.basePowerToughness[1] });
  }
  if (base7b.length) {
    const from = becomesCreatureTimestamp(s, c);
    for (const e of base7b.filter((x) => x.timestamp >= from).sort((a, b) => a.timestamp - b.timestamp)) {
      if (e.power !== undefined) out.power = e.power;
      out.toughness = e.toughness;
    }
  }
  for (const source of staticSources(s)) {
    for (const spec of def(s, source).statics ?? []) {
      if ((spec.zone ?? 'battlefield') !== source.zone || !staticAffects(s, source, spec, c)) continue;
      out.power += amountOf(s, spec.power, source.controller, source.id);
      out.toughness += amountOf(s, spec.toughness, source.controller, source.id);
      // Moraug: "+1/+0 for each time it has attacked this turn".
      if (spec.powerPerAttackThisTurn && c.attacksThisTurn?.turn === s.turnNumber) out.power += spec.powerPerAttackThisTurn * c.attacksThisTurn.n;
      const timestamp = staticTimestamp(source, spec);
      const add = spec.protectionFromChosenColor && source.chosenColor ? [...(spec.keywords ?? []), PROTECTION[source.chosenColor]] : spec.keywords;
      if (add?.length || spec.ward) layer6.push({ timestamp, step: 2, add, ...(spec.ward ? { ward: spec.ward } : {}) });
      // Colossus Hammer: "loses flying".
      if (spec.removeKeywords?.length) layer6.push({ timestamp, step: 1, remove: spec.removeKeywords });
    }
  }
  // Emblems (rule 114): "creatures you control get +2/+2 and have flying".
  for (const emblem of s.emblemStatics ?? []) {
    if (s.players[emblem.controller]?.eliminated || !matchesObject(s, emblem.spec.filter, c, { controller: emblem.controller })) continue;
    out.power += amountOf(s, emblem.spec.power, emblem.controller);
    out.toughness += amountOf(s, emblem.spec.toughness, emblem.controller);
    if (emblem.spec.keywords?.length) layer6.push({ timestamp: emblem.timestamp ?? 0, step: 2, add: emblem.spec.keywords });
  }
  for (const e of s.temporaryEffects) {
    if (e.affected !== c.id || !effectLasts(s, e)) continue;
    out.power += e.power ?? 0;
    out.toughness += e.toughness ?? 0;
    if (e.keywords?.length) layer6.push({ timestamp: e.timestamp ?? 0, step: 2, add: e.keywords });
  }
  // "Becomes a 2/3 Bird creature with flying": those keywords have that effect's timestamp (rule 613.7a).
  if (c.animated?.keywords?.length && c.animated.timestamp !== undefined) layer6.push({ timestamp: c.animated.timestamp, step: 2, add: c.animated.keywords });
  // Keyword counters (rule 122.1b), each kind with the timestamp it was last put on with (rule 613.7c).
  for (const kind of Object.keys(KEYWORD_COUNTERS) as AnyCounter[]) {
    if (countersOf(c, kind) > 0) layer6.push({ timestamp: c.keywordCounterTimestamps?.[kind] ?? objectTimestamp(c), step: 2, add: [KEYWORD_COUNTERS[kind]!] });
  }
  // Within one timestamp (one effect), losing comes before gaining: Darksteel Mutation's creature "has indestructible,
  // and it loses all other abilities". With only gains, the order doesn't matter.
  if (layer6.some((e) => e.step < 2)) layer6.sort((a, b) => a.timestamp - b.timestamp || a.step - b.step);
  for (const e of layer6) {
    if (e.clear) {
      out.keywords.clear();
      out.ward = 0;
      out.wards = [];
      out.melee = 0;
    }
    for (const k of e.remove ?? []) out.keywords.delete(k);
    if (e.remove?.includes('Melee')) out.melee = 0;
    for (const k of e.add ?? []) out.keywords.add(k);
    out.melee += e.add?.filter((k) => k === 'Melee').length ?? 0;
    if (e.ward) {
      out.ward += e.ward;
      out.wards.push(e.ward);
    }
  }
  // Arcane Lighthouse: "creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud".
  if (s.turnOrder.some((pid) => pid !== c.controller && s.players[pid]!.lighthouseTurn === s.turnNumber) && currentDefinition(s, c).types.includes('creature')) {
    out.keywords.delete('Hexproof');
    out.keywords.delete('Shroud');
  }
  // -1/-1 counters (rule 122.1a); they and +1/+1 counters annihilate as a state-based action.
  const minus = countersOf(c, '-1/-1');
  out.power += (c.counters ?? 0) - minus;
  out.toughness += (c.counters ?? 0) - minus;
  return out;
}

export function powerOf(s: GameState, c: CardInstance): number {
  return characteristics(s, c).power;
}

/** The amount a creature assigns as combat damage, or stations with: its power, or its toughness under Tapestry Warden. */
export function combatPowerOf(s: GameState, c: CardInstance): number {
  const ch = characteristics(s, c);
  if (ch.toughness > ch.power && battlefieldCards(s).some((src) => !src.phasedOut && (def(s, src).statics ?? []).some((st) => st.toughnessForDamageAndStation && staticAffects(s, src, st, c)))) return ch.toughness;
  if (ch.power < 0 && def(s, c).negativePowerAssignsPositive) return -ch.power;
  return ch.power;
}

export function toughnessOf(s: GameState, c: CardInstance): number {
  return characteristics(s, c).toughness;
}

export function hasKeyword(s: GameState, c: CardInstance, keyword: Keyword): boolean {
  if (c.zone !== 'battlefield') return def(s, c).keywords?.includes(keyword) ?? false;
  return characteristics(s, c).keywords.has(keyword);
}

/** Keyword counters (rule 122.1b) and the keyword each gives. */
export const KEYWORD_COUNTERS: Partial<Record<AnyCounter, Keyword>> = { flying: 'Flying', indestructible: 'Indestructible' };

/** One layer 6 effect (rule 613.1f): `step` orders the parts of one effect (lose all, lose some, then gain). */
interface Layer6Effect { timestamp: number; step: number; clear?: true; remove?: readonly Keyword[]; add?: readonly Keyword[]; ward?: number }

const PROTECTION = { W: 'ProtectionFromWhite', U: 'ProtectionFromBlue', B: 'ProtectionFromBlack', R: 'ProtectionFromRed', G: 'ProtectionFromGreen' } as const;

/** Protection (rule 702.16): `c` has protection from one of `source`'s colors. */
export function protectedFrom(s: GameState, c: CardInstance, source: CardInstance | undefined): boolean {
  if (!source) return false;
  // Serra's Emissary: "You and creatures you control have protection from the chosen card type."
  if (c.zone === 'battlefield' && currentDefinition(s, c).types.includes('creature') && protectedFromType(s, c.controller, source)) return true;
  // Yawgmoth: "Protection from Humans".
  const fromTypes = currentDefinition(s, c).protectionFromSubtypes;
  if (fromTypes && source.zone === 'battlefield' && fromTypes.some((t) => subtypesOf(s, source).includes(t))) return true;
  if (fromTypes && source.zone !== 'battlefield' && fromTypes.some((t) => definitionHasSubtype(currentDefinition(s, source), t))) return true;
  // Spirit Mantle: protection from creatures (a creature permanent, a creature spell, or an ability of one).
  if (hasKeyword(s, c, 'ProtectionFromCreatures') && currentDefinition(s, source).types.includes('creature')) return true;
  if (currentDefinition(s, c).protectionFromMulticolored && colorsOf(currentDefinition(s, source)).length >= 2) return true;
  return colorsOf(currentDefinition(s, source)).some((color) => hasKeyword(s, c, PROTECTION[color]));
}

/** Serra's Emissary: whether a player (and their creatures) has protection from this source's card type. */
export function protectedFromType(s: GameState, player: string, source: CardInstance): boolean {
  const types = currentDefinition(s, source).types;
  return s.players[player]!.battlefield.some((id) => {
    const e = s.cards[id]!;
    return e.controller === player && !e.phasedOut && !!e.chosenCardType && types.includes(e.chosenCardType) && !!currentDefinition(s, e).statics?.some((st) => st.protectionFromChosenType);
  });
}

/** Whether an "until end of turn" flag such as "can't be blocked" applies to this object. */
export function hasFlag(s: GameState, c: CardInstance, flag: TemporaryFlag): boolean {
  return s.temporaryEffects.some((e) => e.affected === c.id && e.flags?.includes(flag) && effectLasts(s, e));
}

/** "For as long as you control [source]": over once the source leaves or changes control. */
export function effectLasts(s: GameState, e: TemporaryEffect): boolean {
  if (!e.whileControlledBy) return true;
  const source = s.cards[e.source];
  return source?.zone === 'battlefield' && !source.phasedOut && source.controller === e.whileControlledBy;
}

/** Corrupted: an opponent of `player` has three or more poison counters. */
export function corrupted(s: GameState, player: PlayerId): boolean {
  return s.turnOrder.some((pid) => pid !== player && !s.players[pid]!.eliminated && (s.players[pid]!.poison ?? 0) >= 3);
}

/** Increment: the mana spent is greater than the creature's power or its toughness. */
export function manaSpentOverPowerOrToughness(s: GameState, source: InstanceId, spent: number): boolean {
  const c = s.cards[source];
  if (!c || c.zone !== 'battlefield') return false;
  return spent > powerOf(s, c) || spent > toughnessOf(s, c);
}
