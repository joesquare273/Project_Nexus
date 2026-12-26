// Build-time validation of card JSON (PRD 10). Catches typos and unsupported
// combinations before a card ever reaches the engine.

import {
  CHOSEN_TARGET_KINDS,
  CARD_CATEGORIES,
  CARD_TYPES,
  COLORS,
  COUNT_KINDS,
  COUNTER_KINDS,
  EFFECT_KINDS,
  KEYWORDS,
  MANA_TYPES,
  SUPERTYPES,
  TARGET_KINDS,
  TEMPORARY_FLAGS,
  TRIGGER_EVENTS,
  parseManaCost,
  type ActivatedSpec,
  type Amount,
  type CardDefinition,
  type CardType,
  type EffectSpec,
  type ObjectFilter,
  type StaticSpec,
  type TriggerSpec,
} from '@nexus/engine';
import typeLists from '../data/types.json' with { type: 'json' };

/** Official subtype lists for each card type (data/types.json, from Scryfall). */
const SUBTYPES_BY_TYPE: Partial<Record<CardType, readonly string[]>> = {
  creature: typeLists.creature,
  // Heartwood (Reality Fracture's token) isn't in Scryfall's catalog yet.
  artifact: [...typeLists.artifact, 'Heartwood'],
  enchantment: typeLists.enchantment,
  planeswalker: typeLists.planeswalker,
  land: typeLists.land,
  instant: typeLists.spell,
  sorcery: typeLists.spell,
  // Kindred (rule 308): its subtypes are creature types.
  kindred: typeLists.creature,
};
const ALL_SUBTYPES = new Set(Object.values(SUBTYPES_BY_TYPE).flat());
/** Subtypes of the card types only unbuilt cards may have (a planeswalker's "Tezzeret"). */
const UNBUILT_SUBTYPES: Record<string, readonly string[]> = { battle: typeLists.battle };

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Effects that need an `amount`. */
const AMOUNT_EFFECTS = new Set(['DealDamage', 'DrawCards', 'GainLife', 'LoseLife', 'AddCounters', 'CreateToken', 'Mill', 'Surveil', 'Scry', 'LookAtTopPutInHand', 'PlayLinkedExile', 'AddMana', 'MillAndGrantOneCast', 'Hideaway']);
const PLAYER_ONLY_EFFECTS = new Set([
  'AddMana',
  'DrawCards',
  'GainLife',
  'LoseLife',
  'MillAndGrantOneCast',
  'Mill',
  'ExileGraveyard',
  'SacrificeGreatestPower',
  'SacrificeGreatestManaValue',
  'RevealFromOutsideGame',
  'PutTopCardIfLand',
  'Discard',
  'Sacrifice',
  'KeepAndSacrificeRest',
  'PutFromHand',
]);
const PLAYER_TARGETS = new Set([
  'SubjectController',
  'You',
  'EachOpponent',
  'EachPlayer',
  'TargetOpponent',
  'TargetPlayer',
  'DefendingPlayer',
  'PreviousTargetController',
  // The player chosen by an earlier target ("target opponent sacrifices ..., discards a card, and loses 3 life").
  'PreviousTarget',
  'ActivePlayer',
  'EachPlayerWhoChose',
  'EachOpponentWhoChose',
  'EachOpponentWhoDidNotChoose',
  'EachOpponentWhoLostLifeThisTurn',
  'EachOtherOpponent',
  'RandomOpponent',
]);
/** Target kinds that pick from a filter. */
const FILTERED_TARGETS = new Set(['TargetPermanent', 'TargetCardInGraveyard', 'AllPermanents', 'AllGraveyardCards', 'TargetSpell']);
const ABILITY_ONLY_TARGETS = new Set(['This', 'DefendingPlayer', 'TriggeringObject', 'TriggeringCard']);

function validateCounterKind(kind: unknown, err: Err, allowPlusOne = false): void {
  if (kind === undefined || (allowPlusOne && kind === '+1/+1')) return;
  if (!COUNTER_KINDS.includes(kind as never)) err(`unknown counter "${String(kind)}" (use ${COUNTER_KINDS.join(', ')}${allowPlusOne ? ' or +1/+1' : ''}).`);
}

type Err = (msg: string) => void;

function isNonNegativeInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0;
}

function validateCost(text: string | undefined, err: Err): void {
  if (text === undefined) return;
  try {
    parseManaCost(text);
  } catch (e) {
    err((e as Error).message);
  }
}

function validateAmount(a: Amount | undefined, err: Err): void {
  if (a === undefined) return;
  if (typeof a === 'number') {
    if (!Number.isInteger(a)) err('amounts must be whole numbers.');
    return;
  }
  if ('matching' in a) return;
  if ('of' in a) {
    const kinds = [
      'previousTargetPower',
      'destroyedThisWay',
      'exiledThisWay',
      'lifeGainedInEvent',
      'chosenCount',
      'chosenManaValue',
      'sourceCounterKinds',
      'sourceCounters',
      'sourcePower',
      'subjectPower',
      'subjectCounters',
      'subjectPlusOneCounters',
      'previousTargetManaValue',
      'previousTargetHandSize',
      'previousTargetCommanderCasts',
      'subjectX',
      'subjectKicks',
      'twoToTheX',
      'subjectAurasYouControlled',
      'previousTargetPlusOneCounters',
      'x',
      'lifeLostThisWay',
      'coinHeadsThisWay',
      'discardedThisWay',
      'manaSpentOnThis',
      'drawnThisWay',
      'colorsSpent',
      'subjectColorsSpent',
      'nontokenCreaturesOfYoursDestroyedThisWay',
      'nonlandExiledThisWay',
      'greatestPowerAsCast',
      'votesFor',
      'manaValueMilledThisWay',
      'stillExiledThisWay',
      'opponentsWhoDidntDiscardTwoNonland',
      'previousTargetLoyalty',
      'revealedManaValue',
      'subjectManaValue',
      'previousTargetPowerOverSubject',
      'damageDealt',
      'excessDamage',
      'previousTargetLibraryToGraveyardThisTurn',
      'chosenNonlandCount',
      'subjectManaSpent',
      'dieRoll',
      'chosenCardTypes',
      'previousTargetPlayerMatching',
      'lifeLostInEvent',
      'landsToGraveyardThisWay',
      'countersAddedInEvent',
      'chosenCostPower',
      'sacrificedPower',
      'sacrificedManaValue',
    ];
    if (!kinds.includes(a.of)) err(`unknown amount "${String(a.of)}".`);
    return;
  }
  if (!Array.isArray(a.count) || a.count.length === 0) err('a counted amount needs a non-empty "count" list.');
  if (a.times !== undefined && !(Number.isInteger(a.times) && a.times > 0)) err('times must be a positive whole number.');
  for (const k of a.count ?? []) if (!COUNT_KINDS.includes(k)) err(`unknown count "${k}".`);
}

function validateFilter(f: ObjectFilter | undefined, err: Err): void {
  if (!f) return;
  // "Creature with flying" is `withKeywords`; a `keywords` key would be ignored and match any creature.
  if ('keywords' in f) err('a filter has no "keywords": use withKeywords (or withoutKeywords).');
  for (const type of [...(f.types ?? []), ...(f.nonTypes ?? [])]) {
    if (!CARD_TYPES.includes(type) && !(UNBUILT_TYPES as readonly string[]).includes(type)) err(`unknown type "${type}" in a filter.`);
  }
  for (const cat of f.categories ?? []) {
    if (!CARD_CATEGORIES.includes(cat)) err(`unknown category "${cat}" (use ${CARD_CATEGORIES.join(', ')}).`);
  }
  for (const sub of f.subtypes ?? []) if (!ALL_SUBTYPES.has(sub)) err(`unknown subtype "${sub}" in a filter.`);
  for (const st of [...(f.supertypes ?? []), ...(f.nonSupertypes ?? [])]) if (!SUPERTYPES.includes(st)) err(`unknown supertype "${st}" in a filter.`);
  if (f.controller !== undefined && !['You', 'Opponent', 'DefendingPlayer'].includes(f.controller)) {
    err('controller must be "You", "Opponent" or "DefendingPlayer".');
  }
  for (const color of [...(f.colors ?? []), ...(f.nonColors ?? [])]) if (!COLORS.includes(color)) err(`unknown color "${color}" in a filter.`);
  for (const sub of f.nonSubtypes ?? []) if (!ALL_SUBTYPES.has(sub)) err(`unknown subtype "${sub}" in a filter.`);
  for (const k of f.withoutKeywords ?? []) if (!KEYWORDS.includes(k)) err(`unknown keyword "${k}" in a filter.`);
  for (const k of f.withKeywords ?? []) if (!KEYWORDS.includes(k)) err(`unknown keyword "${k}" in a filter.`);
  for (const alt of f.anyOf ?? []) validateFilter(alt, err);
  if (f.self && f.other) err('a filter can\'t be both "self" and "other".');
  for (const key of ['powerAtLeast', 'powerAtMost', 'toughnessAtLeast', 'manaValueAtMost', 'manaValueAtLeast'] as const) {
    if (f[key] !== undefined && !isNonNegativeInt(f[key])) err(`${key} must be a whole number.`);
  }
}

/** Returns a list of problems with one card. Empty means valid. */
/** Card types the engine doesn't play yet. */
const UNBUILT_TYPES = ['battle'] as const;

export function validateCardDefinition(raw: unknown): string[] {
  const errors: string[] = [];
  if (typeof raw !== 'object' || raw === null) return ['Card must be an object.'];
  const c = raw as Partial<CardDefinition>;
  const label = typeof c.id === 'string' ? c.id : '(no id)';
  const err: Err = (msg) => errors.push(`${label}: ${msg}`);

  if (typeof c.id !== 'string' || !ID_PATTERN.test(c.id)) err('id must be lowercase-kebab-case.');
  if (typeof c.name !== 'string' || c.name.trim() === '') err('name is required.');
  // A card type the engine doesn't have yet (planeswalker, battle) is allowed only on a card that isn't built:
  // it shows everywhere with its real image but can't be played (Tezzeret, Cruel Captain).
  const notYet = (t: string) => c.notBuilt === true && (UNBUILT_TYPES as readonly string[]).includes(t);
  if (!Array.isArray(c.types) || c.types.length === 0 || c.types.some((t) => !CARD_TYPES.includes(t) && !notYet(t))) {
    err(`types must be a non-empty list drawn from ${CARD_TYPES.join(', ')} (or ${UNBUILT_TYPES.join(', ')} on a card marked notBuilt).`);
    return errors;
  }
  for (const st of c.supertypes ?? []) if (!SUPERTYPES.includes(st)) err(`unknown supertype "${st}".`);
  // Kindred (rule 308.1) is always printed with another card type.
  if (c.types.includes('kindred') && c.types.length === 1) err('a kindred card has another card type too (Kindred Enchantment, Kindred Sorcery).');
  if (c.everyCreatureType !== undefined) err('everyCreatureType is set by the layer system; give the card the Changeling keyword instead.');
  // Each subtype must belong to one of the card's types (rule 205.3d), per Scryfall's official lists.
  const allowed = new Set(c.types.flatMap((t) => SUBTYPES_BY_TYPE[t] ?? UNBUILT_SUBTYPES[t] ?? []));
  for (const sub of c.subtypes ?? []) {
    if (!allowed.has(sub)) err(`"${sub}" is not a ${c.types.join(' or ')} subtype.`);
  }
  for (const k of c.keywords ?? []) if (!KEYWORDS.includes(k)) err(`unknown keyword "${k}".`);
  for (const m of c.produces ?? []) if (!MANA_TYPES.includes(m)) err(`unknown mana type "${m}".`);

  const isLand = c.types.includes('land');
  const isSpell = c.types.includes('instant') || c.types.includes('sorcery');
  // A transformed permanent keeps its front face's mana value (rule 712.8e), so a land back face carries it.
  if (isLand && c.manaCost !== undefined && !c.id?.endsWith('-back')) err('lands have no mana cost.');
  if (!isLand && !c.token && !c.uncastable && !c.noManaCost && c.manaCost === undefined && !c.id?.endsWith('-back')) err('nonland cards need a manaCost (use "{0}" for free).');
  // A token has a mana cost only when the effect that makes it gives one (rule 111.3: the Gingerbrute's "This token's
  // mana cost is {1}"); cards.test.ts checks each against its Oracle text.
  if (c.token && c.manaCost !== undefined && /X/.test(c.manaCost)) err('a token\'s mana cost has no {X}.');
  validateCost(c.manaCost, err);
  if (c.prepare) {
    if (!c.types.includes('creature')) err('only creatures have prepare spells.');
    if (!Array.isArray(c.prepare.types) || c.prepare.types.length !== 1 || !['instant', 'sorcery'].includes(c.prepare.types[0]!)) err('A prepare spell must be an instant or sorcery.');
    for (const error of validateCardDefinition({ id: c.id, ...c.prepare })) err(`prepare: ${error}`);
  }
  if (c.adventure) {
    // Adventurer creatures, and the Final Fantasy Town lands (play the land later from exile).
    if (!c.types.includes('creature') && !c.types.includes('land')) err('Adventure needs a creature or land card.');
    if (!Array.isArray(c.adventure.types) || c.adventure.types.length !== 1 || !['instant', 'sorcery'].includes(c.adventure.types[0]!)) err('Adventure must be an instant or sorcery.');
    for (const error of validateCardDefinition({ id: c.id, ...c.adventure, subtypes: ['Adventure'] })) err(`adventure: ${error}`);
  }
  validateCost(c.flashback, (m) => err(`flashback: ${m}`));
  validateCost(c.equip, (m) => err(`equip: ${m}`));
  if (c.equip !== undefined && !c.subtypes?.includes('Equipment')) err('only Equipment has an equip cost.');
  if (c.landcycling) {
    validateCost(c.landcycling.cost, (m) => err(`landcycling: ${m}`));
    if (!c.landcycling.basic && !c.landcycling.subtype) err('landcycling needs a subtype or basic: true.');
  }
  validateCost(c.cycling, (m) => err(`cycling: ${m}`));
  validateCost(c.unearth, (m) => err(`unearth: ${m}`));
  if (c.unearth !== undefined && !c.types.includes('creature')) err('only creatures have unearth.');
  if (c.ward !== undefined && (!isNonNegativeInt(c.ward) || c.ward === 0)) err('ward must be a positive whole number.');
  if ((c.convoke || c.delve || c.improvise) && (isLand || c.token)) err('convoke, delve and improvise are for spells.');
  if (c.rebound && !isSpell) err('only instants and sorceries have rebound.');
  validateCost(c.kicker, (m) => err(`kicker: ${m}`));
  validateCost(c.multikicker, (m) => err(`multikicker: ${m}`));
  validateCost(c.offspring, (m) => err(`offspring: ${m}`));
  if (c.offspring && !(c.types ?? []).includes('creature')) err('offspring is for creature cards.');
  if (c.offspringToken && !c.offspring) err('offspringToken needs offspring.');
  // Gift (rule 702.174): a card, a Food, a tapped Fish or a Treasure.
  if (c.gift !== undefined && !['card', 'food', 'tappedFish', 'treasure', 'octopus', 'extraTurn'].includes(c.gift)) err('gift is card, food, tappedFish, treasure, octopus or extraTurn.');
  const giftOfToken = !!c.gift && c.gift !== 'card' && c.gift !== 'extraTurn';
  if (giftOfToken && !c.giftToken) err('a gift of a token names its giftToken.');
  if (c.giftToken && !giftOfToken) err('giftToken is for a gift of a token.');
  if (c.giftEffects && !c.gift) err('giftEffects need a gift.');
  if (c.giftEffects && !isSpell) err('giftEffects are for instants and sorceries; a permanent uses a trigger with ifGiftPromised.');
  if (c.giftEffects && (c.modes || c.kickedEffects)) err('giftEffects cannot be combined with modes or kickedEffects.');
  if (c.kicker && c.multikicker) err('a card has kicker or multikicker, not both.');
  validateCounterKind(c.entersWithCountersPerKick, err);
  if (c.entersWithCountersPerKick && !c.kicker && !c.multikicker) err('entersWithCountersPerKick needs kicker or multikicker.');
  if (c.escalateTapCreature && !c.chooseModes) err('escalate needs chooseModes.');
  for (const cost of c.modeCosts ?? []) validateCost(cost, (m) => err(`modeCosts: ${m}`));
  if (c.modeCosts && c.modeCosts.length !== (c.modes?.length ?? 0)) err('modeCosts needs one cost per mode.');
  const perCounter = c.manaAbility?.amountPerCounter;
  if (perCounter !== undefined && perCounter !== true) validateCounterKind(perCounter, err);
  for (const color of c.colorIdentity ?? []) if (!['W', 'U', 'B', 'R', 'G'].includes(color)) err(`unknown color "${color}" in colorIdentity.`);
  // A printed power can be negative (Loot, the Anomaly: -2/4); toughness can't.
  if (c.types.includes('creature') && (!Number.isInteger(c.power) || !isNonNegativeInt(c.toughness))) {
    err('creatures need integer power and toughness (toughness at least 0; power may be negative).');
  }
  if (c.notBuilt !== undefined && typeof c.notBuilt !== 'boolean') err('notBuilt must be true or false.');
  if (c.uncastable && (!c.notBuilt || c.manaCost !== undefined)) err('an uncastable card is notBuilt and has no manaCost.');
  const hasEffects = !!(c.effects?.length || c.modes?.length);
  // Throes of Chaos: a spell whose only ability is cascade.
  if (isSpell && !c.notBuilt && !hasEffects && !c.keywords?.includes('Cascade')) err('instants and sorceries need at least one effect (or modes).');
  if (c.notBuilt && (hasEffects || c.triggers?.length || c.activated?.length || c.statics?.length)) {
    err('a card marked notBuilt has no abilities yet.');
  }
  if (!isSpell && hasEffects) err('permanents use triggers, statics and activated abilities, not effects.');
  if (c.effects && c.modes) err('a card has either effects or modes, not both.');
  if (c.entersWithCounters !== undefined && (!isNonNegativeInt(c.entersWithCounters) || c.entersWithCounters === 0)) {
    err('entersWithCounters must be a positive whole number.');
  }
  validateCounterKind(c.entersWithCounterKind, err);
  if (c.saga !== undefined && !c.subtypes?.includes('Saga')) err('only Sagas have "saga".');
  if (c.subtypes?.includes('Saga') && !c.notBuilt && !c.saga) err('a Saga needs "saga": its final chapter number.');
  if (c.entersWithCounterKind && !c.entersWithCounters && !c.entersWithXCounters) err('entersWithCounterKind needs entersWithCounters or entersWithXCounters.');
  if (c.entersWithCountersIf !== undefined && (c.entersWithCountersIf !== 'opponentLostLifeThisTurn' || !c.entersWithCounters)) err('entersWithCountersIf must be opponentLostLifeThisTurn, with entersWithCounters.');
  const ma = c.manaAbility;
  if (ma?.paidForage && !ma.paid) err('paidForage needs a paid mana ability.');
  if (c.additionalCost?.forage && (c.additionalCost.discard || c.additionalCost.sacrifice || c.additionalCost.exileGraveyard || c.additionalCost.behold)) err('additionalCost forage cannot share costCards with other choices.');
  for (const key of ['amount', 'amountWithCounters', 'nextCreatureCounters'] as const) {
    if (ma?.[key] !== undefined && (!isNonNegativeInt(ma[key]) || ma[key] === 0)) err(`manaAbility ${key} must be a positive whole number.`);
  }
  if (c.chooseModes) {
    const { min, max, repeat } = c.chooseModes;
    if (!c.modes) err('chooseModes needs modes.');
    // "You may choose the same mode more than once": max can be more than the number of modes.
    else if (!isNonNegativeInt(min) || !isNonNegativeInt(max) || min < 1 || max < min || (!repeat && max > c.modes.length)) {
      err('chooseModes needs 1 <= min <= max <= number of modes (unless modes repeat).');
    }
    if (c.chooseModes.pawprints && (!c.modes || c.chooseModes.pawprints.length !== c.modes.length || c.chooseModes.pawprints.some((n) => !isNonNegativeInt(n) || n < 1))) err('pawprints gives each mode its {P} cost, 1 or more.');
  }
  if (c.alternativeCost) {
    const alt = c.alternativeCost;
    if (typeof alt.label !== 'string' || alt.label === '') err('alternativeCost needs a label.');
    if (alt.mana === undefined && alt.life === undefined && !alt.exileFromHand && !alt.returnToHand) err('alternativeCost needs mana, life, a card to exile or a permanent to return.');
    if (alt.evoke && !c.triggers?.some((t) => t.ifEvoked)) err('Evoke needs an ifEvoked trigger that sacrifices it.');
    validateCost(alt.mana, (m) => err(`alternativeCost: ${m}`));
    if (alt.life !== undefined && (!isNonNegativeInt(alt.life) || alt.life === 0)) err('alternativeCost life must be positive.');
    validateFilter(alt.ifControls, (m) => err(`alternativeCost: ${m}`));
    for (const e of alt.effects ?? []) validateEffect(e, false, (m) => err(`alternativeCost: ${m}`));
    if (alt.discard !== undefined && (!isNonNegativeInt(alt.discard) || alt.discard === 0)) err('alternativeCost discard must be positive.');
    if (alt.blitz && !c.types.includes('creature')) err('only creatures have blitz.');
    if (alt.fromGraveyard && !alt.blitz && !alt.warp && !alt.onlyFromGraveyard) err('alternativeCost fromGraveyard is only for blitz, warp or a graveyard-only cost.');
    if (alt.onlyFromGraveyard && !alt.fromGraveyard) err('alternativeCost onlyFromGraveyard needs fromGraveyard.');
  }
  if (c.costReduction) {
    if (!isNonNegativeInt(c.costReduction.generic)) err('costReduction needs a whole-number generic amount.');
    if (c.costReduction.perSacrificedX && !c.additionalCost?.sacrificeX) err('costReduction perSacrificedX needs additionalCost.sacrificeX.');
    if (!c.costReduction.ifTargetsTappedCreature && !c.costReduction.ifTargetsAttackingOrTappedCreature && !c.costReduction.perCount && !c.costReduction.perMatching && !c.costReduction.perSacrificedX && c.costReduction.ifOpponentGraveyardAtLeast === undefined && !c.costReduction.ifCastAnotherSpell && !c.costReduction.ifVoid && c.costReduction.ifOpponentsControlCreatures === undefined && !c.costReduction.ifYourTurn && !c.costReduction.ifTargetsBlockingCreature && !c.costReduction.ifYouControl && !c.costReduction.ifCastNoncreatureThisTurn && !c.costReduction.ifGainedLifeThisTurn && !c.costReduction.ifTargetsInstantOrSorcerySpell && !c.costReduction.ifTargetsAttackingCreature && !c.costReduction.ifCountAtLeast && !c.costReduction.ifCardLeftYourGraveyardThisTurn) {
      err('costReduction needs a condition, perCount or perMatching.');
    }
    if (c.costReduction.perCount && !COUNT_KINDS.includes(c.costReduction.perCount)) err(`unknown count "${c.costReduction.perCount}".`);
  }

  if (c.crew !== undefined && (!isNonNegativeInt(c.crew) || !c.subtypes?.includes('Vehicle') || !Number.isInteger(c.power) || !Number.isInteger(c.toughness))) err('crew requires a Vehicle with printed power/toughness and a nonnegative whole cost.');
  if (c.enchant) {
    if (!c.subtypes?.includes('Aura')) err('enchant requires an Aura.');
    validateFilter(c.enchant, err);
  }
  for (const e of c.effects ?? []) validateEffect(e, false, err);
  for (const e of c.giftEffects ?? []) validateEffect(e, false, (m) => err(`giftEffects: ${m}`));
  for (const [i, mode] of (c.modes ?? []).entries()) {
    if (!Array.isArray(mode) || mode.length === 0) err(`mode ${i + 1} needs at least one effect.`);
    for (const e of mode ?? []) validateEffect(e, false, (m) => err(`mode ${i + 1}: ${m}`));
  }
  if (c.triggers !== undefined && !Array.isArray(c.triggers)) err('triggers must be a list.');
  for (const t of Array.isArray(c.triggers) ? c.triggers : []) validateTrigger(t, err);
  for (const a of c.activated ?? []) validateActivated(a, err);
  for (const st of c.statics ?? []) validateStatic(st, err);
  // A characteristic-defining power or toughness (layer 7a) that counted power or toughness would count its own.
  for (const kind of [c.powerFromCount, ...(c.ptPlusCounts ?? [])]) {
    if (kind && LAYERED_COUNTS.includes(kind)) err(`its power/toughness can't count ${kind}: it would depend on power and toughness being worked out (a layer dependency, rule 613.8).`);
  }
  return errors;
}

function validateEffect(e: EffectSpec, inAbility: boolean, err: Err): void {
  // An emblem's static ability applies like a permanent's (rule 114.4).
  if (e.emblemStatic) validateStatic(e.emblemStatic, (msg) => err(`emblem: ${msg}`));
  if (e.giveTo && (e.effect !== 'GainControl' || !['SubjectController', 'TargetPlayer', 'DefendingPlayer'].includes(e.giveTo))) err('giveTo is only for GainControl (SubjectController, TargetPlayer or DefendingPlayer).');
  if (e.attacking && (e.effect !== 'ReturnToBattlefield' || e.target !== 'This' || !inAbility)) err('attacking is only for ReturnToBattlefield on This in an ability.');
  if (e.sameObject && (!inAbility || (e.target !== 'This' && e.effect !== 'CopyCreature' && !(e.effect === 'Sacrifice' && e.target === 'You' && e.filter?.self)))) err('sameObject is only for an ability affecting This.');
  if (!EFFECT_KINDS.includes(e.effect)) err(`unknown effect "${e.effect}".`);
  if (!TARGET_KINDS.includes(e.target)) err(`unknown target "${e.target}".`);
  if (AMOUNT_EFFECTS.has(e.effect) && e.amount === undefined && !(e.effect === 'Mill' && e.halfLibrary) && !(e.effect === 'LoseLife' && e.halfLifeRoundedDown)) err(`${e.effect} needs an amount.`);
  validateAmount(e.amount, (m) => err(`${e.effect}: ${m}`));
  if (PLAYER_ONLY_EFFECTS.has(e.effect) && !PLAYER_TARGETS.has(e.target)) err(`${e.effect} can only affect players.`);
  if (e.exileChosen && (e.effect !== 'Discard' || e.chooser !== 'You')) err('exileChosen is for Discard with chooser You.');
  if (e.castWhileExiled && !e.exileChosen) err('castWhileExiled needs exileChosen.');
  if (e.phaseOutLands && e.effect !== 'ShieldPlayerUntilNextTurn') err('phaseOutLands is for ShieldPlayerUntilNextTurn.');
  if (e.effect === 'Forage' && e.target !== 'You') err('Forage is done by you ("target": "You").');
  if (e.lookBattlefieldIfYourTurn && (e.effect !== 'LookAtTopPutMatching' || (e.lookTo ?? 'hand') !== 'hand')) err('lookBattlefieldIfYourTurn is for LookAtTopPutMatching into your hand.');
  if (e.effect === 'Discard' && e.amount === undefined && !e.anyNumber && !e.wholeHand && !e.entireHand && !e.halfOfMatching) err('Discard needs an amount (or anyNumber, wholeHand, entireHand or halfOfMatching).');
  if ((e.effect === 'Sacrifice' || e.effect === 'KeepAndSacrificeRest') && !e.filter) err(`${e.effect} needs a filter saying what qualifies.`);
  if (e.effect === 'Sacrifice' && e.amount === undefined && !e.halfOfMatching && !e.anyNumber) err('Sacrifice needs an amount (or halfOfMatching, anyNumber).');
  if (e.effect === 'KeepAndSacrificeRest' && e.amount === undefined && !e.onePerType) err('KeepAndSacrificeRest needs an amount (or onePerType).');
  if (FILTERED_TARGETS.has(e.target) && !e.filter) err(`${e.target} needs a filter saying what qualifies.`);
  if (e.sameNameTokens && e.effect !== 'Exile') err('sameNameTokens only works with Exile.');
  if ((e.effect === 'SearchLibraryToHand' || e.effect === 'SearchLibraryToBattlefield' || e.effect === 'SearchLibraryToGraveyard') && !e.filter) err(`${e.effect} needs a filter.`);
  validateFilter(e.filter, err);
  if (e.effect === 'ChooseCounterRecipients' && (e.target !== 'You' || !e.filter || typeof e.amount !== 'number' || !isNonNegativeInt(e.amount))) err('ChooseCounterRecipients needs You, a filter, and a nonnegative whole-number amount.');
  if (e.effect === 'MillAndGrantOneCast' && e.token !== undefined && typeof e.token !== 'string') err('MillAndGrantOneCast token must be a token id.');
  if (e.effect === 'CreateToken' && typeof e.token !== 'string') err('CreateToken needs a token id.');
  if (e.attackingChosenDefender && (e.effect !== 'CreateToken' || (e.amount !== undefined && e.amount !== 1))) err('attackingChosenDefender is for CreateToken making one token.');
  // AddMana takes `manaType` (a misspelled key would be ignored and the player asked to choose).
  if (e.effect === 'AddMana' && 'mana' in (e as object)) err('AddMana takes manaType, not mana.');
  if (e.effect === 'ChooseFate' && (!inAbility || e.target !== 'You')) err('ChooseFate needs You in an ability.');
  if (e.effect === 'GrantKeywords' && !e.keywords?.length && !e.chosenKeyword) err('GrantKeywords needs keywords.');
  // Chosen as it resolves: Good King Mog XII's copy, or "put a land card from a graveyard onto the battlefield" (Soul of Windgrace).
  if (e.chooseOnResolution && e.effect !== 'CreateTokenCopy' && e.effect !== 'ReturnToBattlefield') err('chooseOnResolution is only for CreateTokenCopy and ReturnToBattlefield.');
  if (e.chooseOnResolution && e.effect === 'ReturnToBattlefield' && (e.target !== 'You' || !e.underYourControl || !e.filter)) err('ReturnToBattlefield with chooseOnResolution needs target You, underYourControl and a filter (the card enters under your control).');
  if (e.fromAnyGraveyard && !(e.effect === 'ReturnToBattlefield' && e.chooseOnResolution)) err('fromAnyGraveyard is only for ReturnToBattlefield with chooseOnResolution.');
  if (e.effect === 'CreateTokenCopy' && [e.copyName,e.copyUntilEndOfTurn,e.copyKeepTrigger,e.copyBuffBoth].some(x=>x!==undefined)) err('CreateTokenCopy takes only copyKeywords of the copy options.');
  if (e.effect !== 'CopyCreature' && e.effect !== 'CreateTokenCopy' && [e.copyName,e.copyUntilEndOfTurn,e.copyKeepTrigger,e.copyKeywords,e.copyBuffBoth].some(x=>x!==undefined)) err('copy options require CopyCreature.');
  for (const k of e.copyKeywords ?? []) if (!KEYWORDS.includes(k)) err(`unknown copy keyword "${k}".`);
  for (const k of e.keywords ?? []) if (!KEYWORDS.includes(k)) err(`unknown keyword "${k}".`);
  if (e.effect === 'ReflexiveTrigger') {
    if (!e.trigger || e.trigger.when !== 'Reflexive' || e.target !== 'You') err('ReflexiveTrigger needs a captured Reflexive trigger, targeting You.');
    else validateTrigger(e.trigger, err);
  }
  if (e.effect === 'FlipCoin' && e.target !== 'You') err('FlipCoin currently targets You.');
  if (e.effect === 'AnimateVehicle' && e.target !== 'This') err('AnimateVehicle needs This.');
  if (e.effect === 'GrantTrigger') {
    if (!e.trigger) err('GrantTrigger needs a trigger.');
    else {
      validateTrigger(e.trigger, err);
      const selfAttacks = e.trigger.when === 'Attacks' && e.trigger.what?.self && Object.keys(e.trigger.what).length === 1;
      if (!selfAttacks && (!['CombatDamageToPlayer', 'Dies', 'DealtDamage'].includes(e.trigger.when) || e.trigger.what)) err('GrantTrigger supports self combat damage to a player, "when this creature dies", "whenever this creature is dealt damage" and "whenever this creature attacks".');
    }
  }
  if (e.effect === 'GrantFlags' && !e.flags?.length) err('GrantFlags needs flags.');
  for (const f of e.flags ?? []) if (!TEMPORARY_FLAGS.includes(f)) err(`unknown flag "${f}".`);
  if (e.effect === 'SetBasePT' && !e.powerFromAmount && !e.ptFromSource && (!Number.isInteger(e.power) || !Number.isInteger(e.toughness))) err('SetBasePT needs integer power and toughness.');
  if (e.effect === 'AddCounters' && e.optional && (e.amount !== 1 || !CHOSEN_TARGET_KINDS.includes(e.target))) err('optional AddCounters needs one counter on a chosen target.');
  if (e.revealTaken && e.effect !== 'LookAtTopPutMatching') err('revealTaken is only for LookAtTopPutMatching.');
  if (e.revealTop && e.effect !== 'LookAtTopPutMatching' && e.effect !== 'PutTopCardIfLand') err('revealTop is only for LookAtTopPutMatching and PutTopCardIfLand.');
  if (e.revealTop && e.revealTaken) err('revealTaken is for cards only looked at; with revealTop they are all revealed already.');
  if (e.revealFound && !['SearchLibraryToHand', 'SearchLibraryToBattlefield', 'SearchLibraryToTop'].includes(e.effect)) err('revealFound is only for SearchLibraryToHand, SearchLibraryToBattlefield and SearchLibraryToTop.');
  if (e.orCounters !== undefined) {
    // "Your choice of a +1/+1 counter or two charge counters on up to one other target artifact" (Inspirit).
    if (e.effect !== 'AddCounters') err('orCounters is only for AddCounters.');
    else if (typeof e.amount !== 'number' || !CHOSEN_TARGET_KINDS.includes(e.target) || e.optional || e.upToChoice || e.chooseOne || e.onOneOfGroup || e.anyNumberOfTargets || e.repeatSlots) err('orCounters needs a fixed amount on one chosen target.');
    if (!Number.isInteger(e.orCounters.amount) || e.orCounters.amount < 1) err('orCounters needs a whole amount of at least 1.');
    validateCounterKind(e.orCounters.counter, err);
    if ((e.orCounters.counter ?? '+1/+1') === (e.counter ?? '+1/+1') && e.orCounters.amount === e.amount) err('orCounters must differ from the first choice.');
  }
  if (e.effect === 'ModifyPT' && e.power === undefined && e.toughness === undefined && !e.powerFromAmount && !e.toughnessFromAmount && !e.multiplyPT) err('ModifyPT needs power or toughness.');
  if (e.effect === 'ChooseCardType' && !(e.cardTypes && e.cardTypes.length >= 2)) err('ChooseCardType needs two or more cardTypes to choose from.');
  if (e.ofChosenCardType && e.effect !== 'Destroy') err('ofChosenCardType is only for Destroy (after ChooseCardType).');
  if (e.returnCounter && !e.returnCounters) err('returnCounter (the kind) goes with returnCounters (how many).');
  if (e.throughYourNextTurn && e.effect !== 'CreateDelayedTrigger') err('throughYourNextTurn is only for CreateDelayedTrigger.');
  // A count goes in "amount" with powerFromAmount/toughnessFromAmount: the engine adds power and toughness as numbers.
  if (e.effect === 'ModifyPT' && ((e.power !== undefined && !Number.isInteger(e.power)) || (e.toughness !== undefined && !Number.isInteger(e.toughness)))) err('ModifyPT power and toughness are whole numbers; put a count in "amount" with powerFromAmount or toughnessFromAmount.');
  if (ABILITY_ONLY_TARGETS.has(e.target) && !inAbility) err(`"${e.target}" can only be used in abilities.`);
  if ((e.upTo || e.group) && !CHOSEN_TARGET_KINDS.includes(e.target)) err('upTo and group are only for chosen targets.');
  if (e.effect === 'AttachEquipmentTo' && e.from === undefined) err('AttachEquipmentTo needs "from": which target is the Equipment.');
  if (e.effect === 'MoveCounters' && e.from === undefined && !e.fromThis) err('MoveCounters needs "from": which target the counters come from.');
  if (e.effect === 'PutFromHand' && !e.filter) err('PutFromHand needs a filter.');
  if (e.effect === 'RevealUntil' && !e.filter) err('RevealUntil needs a filter.');
  if (e.effect === 'Counter' && e.target !== 'TargetSpell' && e.target !== 'TargetAbility' && e.target !== 'TargetSpellOrAbility') err('Counter needs a TargetSpell, TargetAbility or TargetSpellOrAbility target.');
  if (e.if !== undefined && !['castFromGraveyard', 'notCastFromGraveyard', 'castFromExile', 'castFromHand', 'notCastFromHand', 'kicked', 'notKicked', 'controlChanged', 'giftPromised', 'giftNotPromised'].includes(e.if)) err(`unknown condition "${String(e.if)}".`);
  if (e.entireHand && e.effect !== 'Discard') err('entireHand is only for Discard.');
  if (e.whileYouControlSource && e.effect !== 'GrantKeywords' && e.effect !== 'GainControl') err('whileYouControlSource is only for GrantKeywords and GainControl.');
  if (e.effect === 'Fight' && !inAbility && e.damageSource !== 'PreviousTarget') err('Fight in a spell needs damageSource PreviousTarget (a chosen creature fights).');
  if (e.attachToReturnedTarget !== undefined && (e.effect !== 'ReturnToBattlefield' || e.target !== 'TargetCardInGraveyard' || !isNonNegativeInt(e.attachToReturnedTarget))) err('attachToReturnedTarget needs ReturnToBattlefield targeting a graveyard card and a whole target index.');
  if (e.unearth && (e.effect !== 'ReturnToBattlefield' || e.target !== 'This')) err('unearth is only for ReturnToBattlefield on This.');
  if (e.keep !== undefined && ((e.effect !== 'LookAtTopPutInHand' && e.effect !== 'ReturnFromGraveyardTotalManaValue') || !isNonNegativeInt(e.keep) || e.keep === 0)) err('keep is a positive whole number for LookAtTopPutInHand.');
  if (e.free && e.effect !== 'AllowCastFromGraveyard' && e.effect !== 'PlayLinkedExile' && e.effect !== 'ExileTopCardToPlay') err('free is only for AllowCastFromGraveyard, PlayLinkedExile and ExileTopCardToPlay.');
  if (e.effect === 'AllowCastFromGraveyard' && e.target !== 'TargetCardInGraveyard') err('AllowCastFromGraveyard needs a TargetCardInGraveyard target.');
  if (e.effect === 'ChooseAndDestroy' && !e.filter) err('ChooseAndDestroy needs a filter.');
  validateCounterKind(e.counter, err);
  // PutFromHand: Kastral's "with a finality counter on it".
  if (e.counter && e.effect !== 'AddCounters' && e.effect !== 'RemoveCounters' && e.effect !== 'ReturnToBattlefield' && !(e.effect === 'PutFromHand' && e.counters) && !(e.effect === 'KeepAndSacrificeRest' && e.counter === 'vow')) err('"counter" needs AddCounters, ReturnToBattlefield, PutFromHand with counters, or a vow on KeepAndSacrificeRest.');
  if ((e.monstrosity || e.ifSourceHasNoCounters) && e.effect !== 'AddCounters') err('monstrosity and ifSourceHasNoCounters are only for AddCounters.');
  if (e.allCounters && e.effect !== 'MoveCounters') err('allCounters is only for MoveCounters.');
  if (e.anyKind && e.effect !== 'MoveCounters' && e.effect !== 'RemoveCounters') err('anyKind is only for MoveCounters and RemoveCounters.');
  if (e.anyKind && e.allCounters) err('MoveCounters moves one counter (anyKind) or all of them (allCounters), not both.');
  if (e.countersOf && e.effect !== 'PutLastCounters') err('countersOf is only for PutLastCounters.');
  if (e.damageSource && e.effect !== 'DealDamage' && e.effect !== 'Fight' && e.effect !== 'MoveAllCounters') err('damageSource is only for DealDamage, Fight and MoveAllCounters.');
  if (e.ifYouControl) validateFilter(e.ifYouControl.filter, err);
  if (e.toughnessFromAmount && ((e.effect !== 'ModifyPT' && e.effect !== 'SetBasePT') || e.amount === undefined)) err('toughnessFromAmount is only for ModifyPT or SetBasePT with an amount.');
  if (e.powerFromAmount && ((e.effect !== 'ModifyPT' && e.effect !== 'SetBasePT') || e.amount === undefined)) err('powerFromAmount is only for ModifyPT or SetBasePT with an amount.');
  if (e.toBattlefieldIfBehindOnLands && e.effect !== 'SearchLibraryToHand') err('toBattlefieldIfBehindOnLands is only for SearchLibraryToHand.');
  if ((e.countersOf || e.damageSource === 'TriggeringObject') && !inAbility) err('countersOf and a TriggeringObject damage source are only for abilities.');
}

function validateTrigger(t: TriggerSpec, err: Err): void {
  if (!TRIGGER_EVENTS.includes(t.when)) err(`unknown trigger event "${t.when}".`);
  if (t.when === 'Cycled') err('"When you cycle this card" goes in cyclingEffects; the engine makes the trigger.');
  const label = `trigger "${t.when}"`;
  const e: Err = (msg) => err(`${label}: ${msg}`);
  if (t.supportX) {
    if (t.when !== 'EntersBattlefield' || t.what || t.effects.length) e('supportX needs a self entry trigger with empty effects.');
    return;
  }
  validateFilter(t.what, e);
  if (t.when === 'SpellCast' && !t.what && t.zone !== 'stack') e('say which spells with "what".');
  if (t.firstTimeEachTurn && t.when !== 'LifeGained' && t.when !== 'YouLoseLife' && t.when !== 'BecomesTarget') e('firstTimeEachTurn is for LifeGained, YouLoseLife and BecomesTarget.');
  if (t.when === 'BecomesTarget' && t.firstTimeEachTurn && !t.byYou) e('a "first time each turn" BecomesTarget (valiant) needs byYou.');
  if (t.turn !== undefined && t.when !== 'BeginCombat' && t.when !== 'Upkeep' && t.when !== 'DrawStep' && t.when !== 'EndStep') {
    e('"turn" is only for BeginCombat, Upkeep, DrawStep and EndStep.');
  }
  if (t.fromZone !== undefined && (!['hand', 'library', 'graveyard', 'exile', 'command', 'battlefield', 'stack', 'void'].includes(t.fromZone) || !['SpellCast', 'LandPlayed'].includes(t.when))) e('fromZone requires a valid zone and a SpellCast or LandPlayed trigger.');
  if (t.fromGraveyard && t.when !== 'EntersBattlefield') e('"fromGraveyard" is only for EntersBattlefield.');
  if (t.fromYourGraveyard && t.when !== 'EntersBattlefield') e('"fromYourGraveyard" is only for EntersBattlefield.');
  if (t.zone !== undefined && t.zone !== 'battlefield' && t.zone !== 'graveyard' && t.zone !== 'stack') e(`unknown zone "${t.zone}".`);
  if (t.zone === 'stack' && t.when !== 'SpellCast') e('only "when you cast this spell" triggers work from the stack.');
  if (t.ifManaSpentAtLeast !== undefined && t.when !== 'SpellCast') e('ifManaSpentAtLeast is only for SpellCast.');
  if (t.attacksYou && t.when !== 'Attacks' && t.when !== 'CombatDamageToPlayer') e('attacksYou is only for Attacks and CombatDamageToPlayer (damage to you).');
  if (t.ifYouControl) validateFilter(t.ifYouControl.filter, e);
  if ((t.drawer || t.notOnDrawersTurn) && t.when !== 'Draws') e('drawer and notOnDrawersTurn are only for Draws.');
  if (t.nthSpellThisTurn !== undefined && t.when !== 'SpellCast') e('nthSpellThisTurn is only for SpellCast.');
  if (t.nthDrawThisTurn !== undefined && t.when !== 'Draws') e('nthDrawThisTurn is only for Draws.');
  if (t.attackersAtLeast !== undefined && t.when !== 'YouAttack') e('attackersAtLeast is only for YouAttack.');
  if (t.when === 'Chapter' && !t.chapters?.length) e('a chapter ability needs "chapters".');
  if ((t.when === 'YouExpend') !== (t.expend !== undefined)) e('"whenever you expend N" is a YouExpend trigger with "expend" (and only it has one).');
  if ((t.when === 'ClassLevelGained') !== (t.classLevel !== undefined)) e('"when this Class becomes level N" is a ClassLevelGained trigger with "classLevel" (and only it has one).');
  if (t.classLevel !== undefined && (!Number.isInteger(t.classLevel) || t.classLevel < 2)) e('"classLevel" is a Class level, 2 or more.');
  if (t.expend !== undefined && (!Number.isInteger(t.expend) || t.expend < 1)) e('"expend" is a whole number of mana, 1 or more.');
  if (t.drawer !== undefined && t.drawer !== 'You' && t.drawer !== 'Opponent') e('drawer must be "You" or "Opponent".');
  if (t.ifBlitzed && t.when !== 'Dies') e('ifBlitzed is only for Dies.');
  validateCost(t.cost?.mana, e);
  if (t.cost?.discard !== undefined && (!isNonNegativeInt(t.cost.discard) || t.cost.discard === 0)) e('discard cost must be a positive whole number.');
  if (t.cost?.life !== undefined && (!isNonNegativeInt(t.cost.life) || t.cost.life === 0)) e('life cost must be positive.');
  if (t.randomModes) {
    if (t.modes) e('a trigger cannot have both randomModes and modes.');
    if (t.effects?.length) e('a trigger with randomModes keeps "effects" empty.');
    if (t.randomModes.length < 2 || t.randomModes.some((m) => !Array.isArray(m) || m.length === 0)) e('randomModes needs two or more modes with effects.');
    for (const mode of t.randomModes) for (const effect of mode) validateEffect(effect, true, e);
    return;
  }
  if (t.bothIfCommander && t.modes?.length !== 2) e('bothIfCommander needs exactly two modes.');
  if (t.modes) {
    if (t.effects?.length) e('a modal trigger keeps effects empty.');
    if (t.modes.length < 2 || t.modes.some((m) => !Array.isArray(m) || m.length === 0)) e('modes needs two or more modes with effects.');
    for (const mode of t.modes) for (const effect of mode) validateEffect(effect, true, e);
    return;
  }
  if (!Array.isArray(t.effects) || t.effects.length === 0) {
    e('needs at least one effect.');
    return;
  }
  for (const effect of t.effects) validateEffect(effect, true, e);
}

function validateActivated(a: ActivatedSpec, err: Err): void {
  const e: Err = (msg) => err(`activated ability: ${msg}`);
  validateCost(a.cost?.mana, e);
  if (a.cost?.mill !== undefined && (!isNonNegativeInt(a.cost.mill) || a.cost.mill === 0)) e('mill needs a positive whole-number cost.');
  if (a.cost?.exileGraveyard) {
    const cost = a.cost.exileGraveyard;
    if (!isNonNegativeInt(cost.amount) || cost.amount === 0) e('exileGraveyard needs a positive whole-number amount.');
    validateFilter(cost.filter, e);
    if (a.cost.discard || a.cost.sacrifice || a.cost.removeCounter?.from) e('exileGraveyard cannot share costCards with other choices.');
  }
  if (a.cost?.forage && (a.cost.discard || a.cost.sacrifice || a.cost.exileGraveyard || a.cost.removeCounter?.from || a.cost.returnToHand || a.cost.tapUntapped || a.cost.crew !== undefined)) e('forage cannot share costCards with other choices.');
  if (a.zone !== undefined && a.zone !== 'battlefield' && a.zone !== 'hand' && a.zone !== 'graveyard') e(`unknown zone "${a.zone}".`);
  if (a.cost?.life !== undefined && (!isNonNegativeInt(a.cost.life) || a.cost.life === 0)) e('life cost must be positive.');
  validateFilter(a.ifYouControl, e);
  if (a.cost.crew !== undefined && (!isNonNegativeInt(a.cost.crew) || a.cost.discard || a.cost.sacrifice || a.cost.exileGraveyard || a.cost.removeCounter?.from || a.cost.tap)) e('crew needs a nonnegative whole cost without another card-selection or tap cost.');
  const rc = a.cost?.removeCounter;
  if (rc) {
    validateCounterKind(rc.counter, e, true);
    validateFilter(rc.from, e);
    const others = [a.cost.sacrifice, a.cost.discard].filter((x) => x !== undefined).length;
    if (rc.from && others > 0) e('a cost removes a counter from a chosen permanent or discards or sacrifices, not more than one.');
  }
  if (a.modes) {
    // "Choose one —": each mode has its effects; `effects` stays empty.
    if (!Array.isArray(a.modes) || a.modes.length < 2 || a.modes.some((m) => !Array.isArray(m) || m.length === 0)) e('modes needs two or more modes, each with an effect.');
    if (a.effects?.length) e('a modal ability keeps its effects in modes.');
    for (const effect of a.modes.flat()) validateEffect(effect, true, e);
    return;
  }
  if (!Array.isArray(a.effects) || a.effects.length === 0) e('needs at least one effect.');
  for (const effect of a.effects ?? []) validateEffect(effect, true, e);
}

/**
 * What static abilities change in layers 6 and 7 (rule 613.1f-g): abilities, power and toughness. A static ability,
 * an emblem or a characteristic-defining ability that looked at them while they're being worked out would depend on
 * effects in its own layer (rule 613.8). The engine orders the dependencies the cards here have (docs/decisions.md,
 * Layers); a general one would also make the evaluation ask for itself without end, so card data can't ask for these
 * there. A filter key or count that reads them, if any.
 */
const LAYERED_FILTER_KEYS = ['powerAtLeast', 'powerAtMost', 'toughnessAtLeast', 'toughnessAtMost', 'toughnessGreaterThanPower', 'powerLessThanSource', 'manaValueAtMostSourcePower', 'toughnessAtMostX', 'withKeywords', 'withoutKeywords'] as const;
const LAYERED_COUNTS: readonly string[] = ['TotalPowerOfCreaturesYouControl', 'TotalToughnessOfCreaturesYouControl', 'GreatestPowerAmongYourCreatures', 'GreatestToughnessAmongYourCreatures', 'OpponentsWithPower4Creature', 'SourcePower'];
function layeredRead(f: ObjectFilter | undefined): string | undefined {
  if (!f) return undefined;
  return LAYERED_FILTER_KEYS.find((k) => f[k] !== undefined && f[k] !== false) ?? f.anyOf?.map(layeredRead).find((k) => k !== undefined);
}
function layeredAmount(a: Amount | undefined): string | undefined {
  if (a === undefined || typeof a === 'number') return undefined;
  if ('matching' in a) return layeredRead(a.matching);
  if ('count' in a) return a.count.find((k) => LAYERED_COUNTS.includes(k));
  return undefined;
}

function validateStatic(st: StaticSpec, err: Err): void {
  const e: Err = (msg) => err(`static ability: ${msg}`);
  // Layer dependencies the engine doesn't order (rule 613.8): see LAYERED_FILTER_KEYS.
  const dependent = (where: string, read: string | undefined) => { if (read) e(`${where} can't read ${read}: power, toughness and abilities are what static abilities change (a layer dependency, rule 613.8).`); };
  if (st.affects === 'EachMatching') dependent('an EachMatching filter', layeredRead(st.filter));
  dependent('ifYouControlAtLeast', layeredRead(st.ifYouControlAtLeast?.filter));
  dependent('ifCount', st.ifCount && LAYERED_COUNTS.includes(st.ifCount.count) ? st.ifCount.count : undefined);
  if (st.ifCount && (!COUNT_KINDS.includes(st.ifCount.count) || !isNonNegativeInt(st.ifCount.atLeast))) e('ifCount needs a known count and a whole number.');
  if (st.doubleCountersYouPut && st.affects !== 'Self') e('doubleCountersYouPut needs affects Self (it applies to counters its controller puts on anything).');
  dependent('its power', layeredAmount(st.power));
  dependent('its toughness', layeredAmount(st.toughness));
  if (st.controlAffected && st.affects !== 'EquippedCreature') e('controlAffected ("you control enchanted creature") needs affects EquippedCreature.');
  if (st.noncreatureIfGraveyardBelow !== undefined && (st.affects !== 'Self' || !isNonNegativeInt(st.noncreatureIfGraveyardBelow) || st.noncreatureIfGraveyardBelow === 0)) e('noncreatureIfGraveyardBelow needs a positive whole number on Self.');
  // The engine applies these to the permanent itself or what it's attached to (layers 4-6 in typeLayerStatics).
  if ((st.setColors || st.setCreatureTypes || st.setCardTypes || st.losesAllAbilities) && (st.affects === 'EachMatching' || st.zone)) e('type/color setters and "loses all abilities" need a battlefield Self or EquippedCreature ability.');
  for (const color of st.setColors ?? []) if (!COLORS.includes(color)) e('unknown setColors color.');
  for (const sub of st.setCreatureTypes ?? []) if (!typeLists.creature.includes(sub)) e('unknown creature subtype.');
  if (st.cantBeBlockedByGreaterPower !== undefined && typeof st.cantBeBlockedByGreaterPower !== 'boolean') e('cantBeBlockedByGreaterPower must be boolean.');
  if (st.firstFriendlyTargetActivationDiscount !== undefined && (!isNonNegativeInt(st.firstFriendlyTargetActivationDiscount) || st.affects !== 'Self')) e('activation discount needs a whole number on a Self static ability.');
  if (st.affects !== 'Self' && st.affects !== 'EquippedCreature' && st.affects !== 'EachMatching') {
    e('affects must be "Self", "EquippedCreature" or "EachMatching".');
  }
  if (st.affects === 'EachMatching' && !st.filter) e('EachMatching needs a filter.');
  if (st.addSubtypes && st.affects === 'EachMatching') e('subtype additions need Self or EquippedCreature.');
  validateFilter(st.filter, e);
  validateFilter(st.grantImprovise, e);
  if (st.spellCostReduction) validateFilter(st.spellCostReduction.filter, e);
  if (st.equipCost) validateCost(st.equipCost.mana, e);
  if (st.castFromGraveyard) validateFilter(st.castFromGraveyard.filter, e);
  if (st.ward !== undefined && (!isNonNegativeInt(st.ward) || st.ward === 0)) e('ward must be a positive whole number.');
  if (st.entersWithExtraCounters !== undefined && st.affects !== 'EachMatching') e('entersWithExtraCounters needs an EachMatching static ability.');
  if (st.entersWithExtraCountersFromCount !== undefined && st.affects !== 'EachMatching') e('entersWithExtraCountersFromCount needs an EachMatching static ability.');
  if (st.extraCounters !== undefined && (!isNonNegativeInt(st.extraCounters) || st.affects !== 'EachMatching')) {
    e('extraCounters must be a whole number on an EachMatching static ability.');
  }
  for (const cond of st.conditions ?? []) {
    if (!['yourTurn', 'equipped', 'legendary', 'twoNoncreatureSpellsThisTurn', 'twoSpellsThisTurn', 'attached', 'attacking', 'corrupted', 'threshold', 'opponentDealtNoncombatDamage', 'gainedLifeThisTurn', 'opponentAtMostTenLife', 'cityBlessing', 'lostLifeThisTurn'].includes(cond)) e(`unknown condition "${cond}".`);
  }
  if (st.yourInstantsAndSorceriesHave?.casualty !== undefined && (!isNonNegativeInt(st.yourInstantsAndSorceriesHave.casualty) || st.yourInstantsAndSorceriesHave.casualty < 1)) e('casualty must be a positive whole number.');
  if (st.handInstantsAndSorceriesHaveMiracle !== undefined && !/^(\{[0-9WUBRGCX/]+\})+$/.test(st.handInstantsAndSorceriesHaveMiracle)) e('handInstantsAndSorceriesHaveMiracle must be a mana cost.');
  if (st.annihilator !== undefined && (!isNonNegativeInt(st.annihilator) || st.annihilator < 1 || st.affects !== 'EquippedCreature')) e('annihilator must be a positive whole number on an EquippedCreature static ability.');
  if (st.grantsMana && (st.affects === 'Self' || st.grantsMana.length === 0 || st.grantsMana.some((m) => !MANA_TYPES.includes(m)))) e('grantsMana needs valid mana types, on EquippedCreature or EachMatching.');
  for (const k of st.removeKeywords ?? []) if (!KEYWORDS.includes(k)) e(`unknown keyword "${k}".`);
  validateAmount(st.power, e);
  validateAmount(st.toughness, e);
  for (const k of st.keywords ?? []) if (!KEYWORDS.includes(k)) e(`unknown keyword "${k}".`);
  for (const sub of st.addSubtypes ?? []) if (!ALL_SUBTYPES.has(sub)) e(`unknown subtype "${sub}".`);
}

/** Validates a whole card list: each card, duplicate ids, and tokens that cards create. */
export function validateCardList(cards: readonly unknown[]): string[] {
  // A transforming card's back face is checked like a card of its own.
  const backFaces = cards.flatMap((raw) => {
    const c = raw as Partial<CardDefinition>;
    return c.backFace ? [{ ...c.backFace, id: `${c.id}-back`, ...(c.manaCost ? { manaCost: c.manaCost } : {}) }] : [];
  });
  const errors = [...cards, ...backFaces].flatMap(validateCardDefinition);
  const seen = new Set<string>();
  const tokens = new Set<string>();
  for (const c of cards) {
    const { id, token } = c as { id?: unknown; token?: unknown };
    if (typeof id !== 'string') continue;
    if (seen.has(id)) errors.push(`${id}: duplicate id.`);
    seen.add(id);
    if (token) tokens.add(id);
  }
  for (const raw of cards) {
    const c = raw as Partial<CardDefinition>;
    const effects = [
      ...(c.effects ?? []),
      ...(c.giftEffects ?? []),
      ...(c.adventure?.effects ?? []),
      ...(c.prepare?.effects ?? []),
      ...(c.modes ?? []).flat(),
      ...(c.alternativeCost?.effects ?? []),
      ...(c.triggers ?? []).flatMap((t) => [...(t.effects ?? []), ...(t.randomModes ?? []).flat(), ...(t.modes ?? []).flat()]),
      ...(c.activated ?? []).flatMap((a) => [...(a.effects ?? []), ...(a.modes ?? []).flat()]),
      ...(c.backFace?.triggers ?? []).flatMap((t) => t.effects ?? []),
      ...(c.backFace?.activated ?? []).flatMap((a) => a.effects ?? []),
    ];
    if (c.giftToken && !tokens.has(c.giftToken)) errors.push(`${c.id}: its gift token "${c.giftToken}" isn't a token in the card data.`);
    if (c.offspringToken && !tokens.has(c.offspringToken)) errors.push(`${c.id}: its offspring token "${c.offspringToken}" isn't a token in the card data.`);
    for (const e of effects) {
      if (e.effect === 'CreateToken' && e.token && !tokens.has(e.token)) {
        errors.push(`${c.id}: creates "${e.token}", which isn't a token in the card data.`);
      }
    }
  }
  return errors;
}
