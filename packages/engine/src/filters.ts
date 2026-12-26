// Matching objects against an ObjectFilter: trigger subjects ("another
// creature you control"), targets ("target nonland permanent an opponent
// controls") and searches ("a Plains card").

import { currentDefinition, definitionSubtypes } from './cardface.ts';
import { characteristics, powerOf, subtypesOf, isEquipped, isEnchanted, aurasOn, isModified, totalCounters } from './characteristics.ts';
import { categoriesOf, colorsOf, objectManaValue } from './typerules.ts';
import { parseManaCost } from './cost.ts';
import type { CardDefinition, CardInstance, GameState, InstanceId, ObjectFilter, PlayerId } from './types.ts';

/** Who is asking: the controller of the spell or ability, and its source card if any. */
export interface FilterViewpoint {
  controller: PlayerId;
  /** Combat-damage filters use power/toughness at the instant damage was dealt. */
  power?: number;
  toughness?: number;
  source?: InstanceId;
  /** For attack and combat damage triggers: the player attacked or dealt damage. */
  defender?: PlayerId;
  /** For triggered abilities: the object the event happened to (the spell that was cast). */
  subject?: InstanceId;
  /** The value chosen for {X} by the spell or ability (`manaValueAtMostX`). */
  x?: number;
  /** For triggered abilities: the event's amount (the combat damage dealt: `manaValueAtMostTriggerAmount`). */
  amount?: number;
}

/**
 * Whether `obj` matches. `objController` defaults to its current controller
 * on the battlefield and its owner elsewhere; triggers pass the controller it
 * had when the event happened.
 */
export function matchesObject(
  s: GameState,
  f: ObjectFilter | undefined,
  obj: CardInstance,
  from: FilterViewpoint,
  objController: PlayerId = obj.zone === 'battlefield' ? obj.controller : obj.owner,
  definition?: CardDefinition,
): boolean {
  if (!f) return true;
  if (f.newGraveyardCardNotFromBattlefield && (obj.zone !== 'graveyard' || obj.graveyardArrival?.turn !== s.turnNumber || obj.graveyardArrival.from === 'battlefield')) return false;
  if (f.anyOf && !f.anyOf.some((alt) => matchesObject(s, alt, obj, from, objController, definition))) return false;
  const def = definition ?? currentDefinition(s, obj);
  if (f.other && obj.id === from.source) return false;
  if (f.notOwnedByYou && obj.owner === from.controller) return false;
  if (f.ownedByYou && obj.owner !== from.controller) return false;
  if (f.linkedToSource || f.notLinkedToSource) {
    const linked = from.source ? s.cards[from.source]?.linkedCreature : undefined;
    const isLinked = !!linked && linked.card === obj.id;
    if (f.linkedToSource && !isLinked) return false;
    if (f.notLinkedToSource && isLinked) return false;
  }
  if (f.crewedBySource && !(obj.crewedByThisTurn?.turn === s.turnNumber && from.source !== undefined && obj.crewedByThisTurn.by.includes(from.source))) return false;
  if (f.self && obj.id !== from.source) return false;
  if (f.name !== undefined && def.name !== f.name) return false;
  if (f.damagedThisTurn !== undefined && (obj.damagedTurn === s.turnNumber) !== f.damagedThisTurn) return false;
  if (f.blocking !== undefined && !!s.combat?.blocks.some((b) => b.blocker === obj.id) !== f.blocking) return false;
  if (f.warped !== undefined && !!obj.warped !== f.warped) return false;
  if (f.milledThisWay && !(obj.milledBy?.source === from.source && obj.milledBy?.turn === s.turnNumber)) return false;
  if (f.notCreatedThisWay && s.resolving?.createdTokens.includes(obj.id)) return false;
  if (f.historic !== undefined) {
    const historic = def.types.includes('artifact') || !!def.supertypes?.includes('Legendary') || !!def.subtypes?.includes('Saga');
    if (historic !== f.historic) return false;
  }
  if (f.modified !== undefined && isModified(s, obj) !== f.modified) return false;
  if (f.commander !== undefined && !!obj.isCommander !== f.commander) return false;
  if (f.controller === 'You' && objController !== from.controller) return false;
  if (f.controller === 'Opponent' && objController === from.controller) return false;
  if (f.controller === 'DefendingPlayer' && objController !== from.defender) return false;
  if (f.types && !f.types.some((t) => def.types.includes(t))) return false;
  if (f.nonTypes?.some((t) => def.types.includes(t))) return false;
  if (f.categories) {
    const categories = categoriesOf(def);
    if (!f.categories.every((c) => categories.includes(c))) return false;
  }
  if (f.subtypes) {
    const subtypes = definition ? definitionSubtypes(definition) : subtypesOf(s, obj);
    if (!f.subtypes.some((t) => subtypes.includes(t))) return false;
  }
  if (f.supertypes && !f.supertypes.every((t) => def.supertypes?.includes(t))) return false;
  if (f.nonSupertypes?.some((t) => def.supertypes?.includes(t))) return false;
  if (f.tapped !== undefined && obj.tapped !== f.tapped) return false;
  if (f.faceDown !== undefined && !!obj.faceDown !== f.faceDown) return false;
  if (f.prepareSpell && !obj.prepareSpellOf) return false;
  if (f.attackedThisTurn && obj.attackedTurn !== s.turnNumber) return false;
  if (f.hasToxic && !(currentDefinition(s, obj).toxic ?? 0)) return false;
  if (f.attacking !== undefined) {
    const attacking = s.combat?.attacks.some((a) => a.attacker === obj.id) ?? false;
    if (attacking !== f.attacking) return false;
  }
  if (f.powerLessThanSource) {
    const source = from.source ? s.cards[from.source] : undefined;
    if (!source || source.zone !== 'battlefield' || characteristics(s, obj).power >= characteristics(s, source).power) return false;
  }
  if (f.enteredThisTurn !== undefined && (obj.zone === 'battlefield' && obj.enteredTurn === s.turnNumber) !== f.enteredThisTurn) return false;
  if (f.attackingYou && !s.combat?.attacks.some((a) => a.attacker === obj.id && a.defender === from.controller)) return false;
  if (f.equipped !== undefined && isEquipped(s, obj) !== f.equipped) return false;
  if (f.enchanted !== undefined && isEnchanted(s, obj) !== f.enchanted) return false;
  if (f.controllerSeat !== undefined && s.turnOrder[f.controllerSeat] !== obj.controller) return false;
  if (f.enchantedByYou && !(obj.zone === 'battlefield' && aurasOn(s, obj.id).some((a) => a.controller === from.controller))) return false;
  if (f.attackingOpponent && !s.combat?.attacks.some((a) => a.attacker === obj.id && !a.planeswalker && a.defender !== from.controller)) return false;
  if (f.monocolored && colorsOf(def).length !== 1) return false;
  if (f.multicolored && colorsOf(def).length < 2) return false;
  if (f.equippedBySource && (!from.source || s.cards[from.source]?.attachedTo !== obj.id)) return false;
  if (f.equippedBySource === false && from.source && s.cards[from.source]?.attachedTo === obj.id) return false;
  if (f.colors || f.nonColors) {
    const colors = colorsOf(def);
    if (f.colors && !f.colors.some((c) => colors.includes(c))) return false;
    if (f.nonColors?.some((c) => colors.includes(c))) return false;
  }
  if (f.nonSubtypes) {
    const subtypes = definition ? definitionSubtypes(definition) : subtypesOf(s, obj);
    if (f.nonSubtypes.some((t) => subtypes.includes(t))) return false;
  }
  if (f.powerAtLeast !== undefined || f.powerAtMost !== undefined || f.toughnessAtLeast !== undefined || f.toughnessAtMost !== undefined || f.toughnessGreaterThanPower) {
    const ch = characteristics(s, obj);
    if (f.toughnessGreaterThanPower && (from.toughness ?? ch.toughness) <= (from.power ?? ch.power)) return false;
    if (f.powerAtLeast !== undefined && (from.power ?? ch.power) < f.powerAtLeast) return false;
    if (f.powerAtMost !== undefined && (from.power ?? ch.power) > f.powerAtMost) return false;
    if (f.toughnessAtLeast !== undefined && (from.toughness ?? ch.toughness) < f.toughnessAtLeast) return false;
    if (f.toughnessAtMost !== undefined && (from.toughness ?? ch.toughness) > f.toughnessAtMost) return false;
  }
  if (f.manaValueAtMost !== undefined && objectManaValue(s, obj) > f.manaValueAtMost) return false;
  if (f.manaValueAtMostX && objectManaValue(s, obj) > (from.x ?? 0)) return false;
  if (f.basePower !== undefined && (currentDefinition(s, obj).power ?? 0) !== f.basePower) return false;
  if (f.hasXInManaCost && !((parseManaCost(currentDefinition(s, obj).manaCost).x ?? 0) > 0)) return false;
  if (f.manaValueIsX && objectManaValue(s, obj) !== (from.x ?? 0)) return false;
  if (f.subtypeIsSourceChosenOption && !(from.source && s.cards[from.source]?.chosenOption && subtypesOf(s, obj).includes(s.cards[from.source]!.chosenOption!))) return false;
  if (f.manaValueAtMostSourceColorsSpent && objectManaValue(s, obj) > ((from.source ? s.cards[from.source]?.colorsSpentToCast : undefined) ?? 0)) return false;
  if (f.manaValueAtMostSourcePower && objectManaValue(s, obj) > (from.source && s.cards[from.source]?.zone === 'battlefield' ? powerOf(s, s.cards[from.source]!) : 0)) return false;
  if (f.manaValueAtMostTriggerAmount && objectManaValue(s, obj) > (from.amount ?? 0)) return false;
  if (f.manaValueAtMostLifeGained && objectManaValue(s, obj) > (s.players[from.controller ?? '']?.lifeGainedThisTurn ?? 0)) return false;
  if (f.toughnessAtMostX && characteristics(s, obj).toughness > (from.x ?? 0)) return false;
  if (f.manaValueParity && (objectManaValue(s, obj) % 2 === 1) !== (f.manaValueParity === 'odd')) return false;
  if (f.manaValueAtMostSourceManaSpent && objectManaValue(s, obj) > ((from.source ? s.cards[from.source]?.manaSpentToCast : undefined) ?? 0)) return false;
  // Wishing Well: "with mana value equal to the number of coin counters on this artifact" (as it last existed, if it
  // has left the battlefield: rule 608.2h).
  if (f.manaValueEqualsSourceCounters) {
    const src = from.source ? s.cards[from.source] : undefined;
    const coins = src?.zone === 'battlefield' ? src.namedCounters?.[f.manaValueEqualsSourceCounters] : src?.lastCounters?.[f.manaValueEqualsSourceCounters];
    if (objectManaValue(s, obj) !== (coins ?? 0)) return false;
  }
  if (f.ofSourceChosenType) {
    const chosen = from.source ? s.cards[from.source]?.chosenCardType : undefined;
    if (!chosen || !def.types.includes(chosen)) return false;
  }
  if (f.notSubject && from.subject === obj.id) return false;
  if (f.manaValueLessThanSubject) {
    const subject = from.subject ? s.cards[from.subject] : undefined;
    if (!subject || objectManaValue(s, obj) >= objectManaValue(s, subject)) return false;
  }
  if (f.manaValueEqualsSubject) {
    const subject = from.subject ? s.cards[from.subject] : undefined;
    if (!subject || objectManaValue(s, obj) !== objectManaValue(s, subject)) return false;
  }
  if (f.manaValueAtLeast !== undefined && objectManaValue(s, obj) < f.manaValueAtLeast) return false;
  if (f.noCounters !== undefined || f.hasCounters !== undefined || f.hasAnyCounters !== undefined) {
    // Off the battlefield: the counters it had as it left (for "if it had counters on it").
    const here = obj.zone === 'battlefield';
    const plus = here ? (obj.counters ?? 0) : (obj.lastCounters?.['+1/+1'] ?? 0);
    const total = here ? totalCounters(obj) : Object.values(obj.lastCounters ?? {}).reduce((n, k) => n + k, 0);
    if (f.noCounters && total > 0) return false;
    if (f.hasCounters !== undefined && plus > 0 !== f.hasCounters) return false;
    if (f.hasAnyCounters !== undefined && total > 0 !== f.hasAnyCounters) return false;
  }
  if (f.withoutKeywords) {
    const keywords = obj.zone === 'battlefield' ? [...characteristics(s, obj).keywords] : (obj.lastKeywords ?? def.keywords ?? []);
    if (f.withoutKeywords.some((k) => keywords.includes(k))) return false;
  }
  if (f.withKeywords) {
    const keywords = obj.zone === 'battlefield' ? [...characteristics(s, obj).keywords] : (obj.lastKeywords ?? def.keywords ?? []);
    if (!f.withKeywords.every((k) => keywords.includes(k))) return false;
  }
  if (f.token !== undefined && !!obj.isToken !== f.token) return false;
  return true;
}
