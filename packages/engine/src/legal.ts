import type { ManaRestriction } from './types.ts';
// Enumerates legal actions for whoever the game is waiting on. Used by bots,
// fuzz tests, and the client to highlight playable cards.
//
// The list is a useful sample, not every combination: attack and block
// declarations are limited to "none", single assignments, double blocks on
// menace attackers, and "everything at one player", which keeps the list
// small in pods.

import { currentDefinition, definitionHasSubtype, spellDefinition } from './cardface.ts';
import { readOnly } from './querycache.ts';
import { canAttackPlayer, hasAttackRequirements, completeRequiredAttacks, attackRequirementProblem } from './combat.ts';
import { isEquipment, totalCounters } from './characteristics.ts';
import { attackTaxFor, attackersFor, blockersNeeded, blockProblem, canBlock, defaultDamageAssignment, requiredBlocks } from './combat.ts';
import { hasFlag } from './characteristics.ts';
import { canPay, manaValue, parseManaCost, reduceGeneric } from './cost.ts';
import { matchesObject } from './filters.ts';
import { canForage, choosesCostCards, FORAGE_EXILE, forageCastAllowed, forageGraveyard, forageWays } from './forage.ts';
import {
  canChooseCopy,
  abilityCost,
  manaTapCreatureCandidates,
  activatedAbilities,
  activatedMode,
  activationProblem,
  alternativeCostProblem,
  spellManaRestrictions,
  creatureTypeRestrictions,
  exileFromHandChoices,
  returnToHandChoices,
  encounterChoices,
  beholdChoices,
  canActAtSorcerySpeed,
  canEverCast,
  canPayFromPool,
  choosingEffects,
  castsAtInstantSpeed,
  libraryTopCostsLife,
  playableZone,
  spellCost,
  spellEffects,
  targetOptions,
  triggerLifeCost,
  triggerSpec,
  type SpellChoice,
  choiceProblem,
  costCardChoices,
  counterKindChoices,
  counterRemovalPool,
  defaultCounterRemovals,
  discardCandidates,
  manaSacrificeLands,
  manaTapOthers,
  RETRACE_DISCARD,
  castingForbidden,
  nonartifactSpellLimited,
  convokeCandidates,
  convokeCost,
  hasImprovise,
  improviseCandidates,
  foretellProblem,
  suspendProblem,
  divideProblem,
  abilityRestrictions,
  graveyardWay,
  castGroupsFor,
  graveyardCastSources,
  unusedTypesFor,
  graveyardCastNeedsLand,
  lifePayableBlack,
  copyTargetOptions,
  changedTargetsOnly,
  beforeCombatDamage,
  cantCastPermanentSpells,
  effectsOf,
  queuedTriggerSpec,
  subsets,
  groupProblem,
  landDrops,
  maxModes,
  modeSpend,
  spellSacrificeChoices,
  spellCasualty,
  casualtyCandidates,
  additionalManaFor,
  addCosts,
  expandAbilityTargets,
  freeCastSources,
  weftwalkingFree,
  triggerManaCost,
} from './stack.ts';
import { battlefield, alivePlayers, hasKeyword, hasType, staticRule } from './state.ts';
import { cardsToBottom } from './mulligan.ts';
import { differentPlayersProblem, triggerModeOptions, triggerTargetOptions } from './triggers.ts';
import { canReveal, colorChoices, isPermanentCard, manaAbilityAmount, manaCounters, manaMixes, paidManaTimes, grantedManaAbilities, legendaryManaCreatures, manaChoices, manaTapPermanentsPool, tapFreeManaAbility, tapOtherManaTypes } from './typerules.ts';
import { COLORS, MANA_TYPES, PHYREXIAN_COLORS, type PhyrexianColor, type Action, type ActivatedSpec, type Block, type CardDefinition, type CardInstance, type EffectSpec, type GameState, type InstanceId, type ManaCost, type PlayerId, type Target } from './types.ts';

const MAX_TARGET_COMBOS = 96;
const MAX_BOTTOM_CHOICES = 8;

/**
 * Every combination of one choice per target, up to a limit. `valid` drops
 * a partial combination as soon as it breaks a rule (the same object twice in
 * an "up to N targets" phrase), so the limit only ever cuts legal ones.
 */
function combine(options: Target[][], valid: (partial: Target[]) => boolean = () => true): Target[][] {
  let combos: Target[][] = [[]];
  for (const choices of options) {
    combos = combos
      .flatMap((combo) => choices.map((t) => [...combo, t]))
      .filter(valid)
      .slice(0, MAX_TARGET_COMBOS);
  }
  return combos;
}

function targetCombos(s: GameState, effects: EffectSpec[], playerId: PlayerId, source: string, x?: number): Target[][] {
  return targetCombosWithSlots(s, effects, playerId, source, x).combos;
}

/**
 * The target combinations, and each slot's options when the list had to be
 * cut short (more than MAX_TARGET_COMBOS): a player may then pick any legal
 * combination slot by slot (Twinflame, Aether Gale on a big board).
 */
function targetCombosWithSlots(s: GameState, effects: EffectSpec[], playerId: PlayerId, source: string, x?: number): { combos: Target[][]; slots?: Target[][] } {
  const needs = choosingEffects(effects);
  const options = needs.map((e) => targetOptions(s, e, playerId, source, x !== undefined ? { x } : {}));
  const valid = (ts: Target[]) => !groupProblem(s, needs, ts);
  let combos: Target[][] = [[]];
  let truncated = false;
  for (const choices of options) {
    const all = combos.flatMap((combo) => choices.map((t) => [...combo, t])).filter(valid);
    if (all.length > MAX_TARGET_COMBOS) truncated = true;
    combos = all.slice(0, MAX_TARGET_COMBOS);
  }
  return truncated ? { combos, slots: options } : { combos };
}

/** For a spell with "any number of target ...": every target count it could have (0 up to the legal targets). */
function targetCountChoices(s: GameState, def: CardDefinition, choice: SpellChoice, playerId: PlayerId, source: string): (number | undefined)[] {
  const base = spellEffects(def, choice);
  const any = [...(def.effects ?? []), ...(def.modes ?? []).flat()].find((e) => e.anyNumberOfTargets);
  if (!any) return [undefined];
  const fixed = choosingEffects(base).length;
  const most = targetOptions(s, { ...any, anyNumberOfTargets: false }, playerId, source).filter((t) => t.kind !== 'none').length;
  return Array.from({ length: most + 1 }, (_, n) => fixed + n);
}

/** A spell or ability someone could use now if they had the mana, with what it would cost. */
export interface CostedOption {
  action: Extract<Action, { type: 'CastSpell' } | { type: 'ActivateAbility' }>;
  cost: ManaCost;
  /** Mana that can only be spent on Equipment can pay for it. */
  forEquipment: boolean;
  /** Mana that can only be spent on noncreature spells can pay for it. */
  forNoncreatureSpell?: boolean;
  /** Mana that can only be spent on artifacts can pay for it. */
  forArtifact?: boolean;
  /** Other restricted mana that can pay for it. */
  restricted?: ManaRestriction[];
}

/**
 * The ways to choose modes: each mode for "choose one", and every allowed
 * combination for "choose two" or "choose one or more".
 */
function modeChoices(def: CardDefinition, s?: GameState, playerId?: PlayerId): SpellChoice[] {
  if (!def.modes) return [{}];
  if (!def.chooseModes) return def.modes.map((_, mode) => ({ mode }));
  const { min } = def.chooseModes;
  const max = maxModes(def, s, playerId);
  const out: SpellChoice[] = [];
  // Pawprints: the chosen modes' {P} total is what `max` limits.
  const spent = (modes: number[]) => modeSpend(def, modes);
  // "You may choose the same mode more than once": every multiset of modes, in printed order.
  if (def.chooseModes.repeat) {
    const grow = (from: number, picked: number[]): void => {
      if (picked.length >= min && picked.length > 0) out.push({ modes: [...picked] });
      for (let m = from; m < def.modes!.length; m++) if (spent([...picked, m]) <= max) grow(m, [...picked, m]);
    };
    grow(0, []);
    return out;
  }
  for (let mask = 1; mask < 1 << def.modes.length; mask++) {
    const modes = def.modes.map((_, i) => i).filter((i) => mask & (1 << i));
    if (modes.length >= min && spent(modes) <= max) out.push({ modes });
  }
  return out;
}

/** Every spell the player could cast right now, ignoring mana: from hand, graveyard (flashback) or exile. */
export function spellOptions(s: GameState, playerId: PlayerId): CostedOption[] {
  const out: CostedOption[] = [];
  const sorcerySpeed = canActAtSorcerySpeed(s, playerId);
  const candidates: CardInstance[] = [];
  const p = s.players[playerId]!;
  if (castingForbidden(s, playerId)) return out;
  for (const id of [...p.hand, ...p.graveyard, ...p.command]) candidates.push(s.cards[id]!);
  // Another player's graveyard: a card this player was given permission to cast (The Ur-Sphinx).
  for (const pid of s.turnOrder) if (pid !== playerId) for (const id of s.players[pid]!.graveyard) if (s.cards[id]!.castPermission?.player === playerId) candidates.push(s.cards[id]!);
  for (const pid of s.turnOrder) for (const id of s.players[pid]!.exile) candidates.push(s.cards[id]!);
  // Group permissions may include cards in another player's graveyard.
  for (const group of s.castGroups ?? []) if (group.player===playerId && group.turn===s.turnNumber) {
    for (const ref of group.cards) {
      const c=s.cards[ref.card];
      if (c && !candidates.includes(c) && castGroupsFor(s,playerId,c).some(g=>g.id===group.id)) candidates.push(c);
    }
  }
  const top = p.library[0];
  if (top) candidates.push(s.cards[top]!);
  for (const c of candidates) {
    const printed = currentDefinition(s, c);
    for (const adventure of printed.adventure ? [false, true] : [false]) {
    const def = spellDefinition(printed, adventure);
    const naturalFrom = playableZone(s, playerId, c, adventure, false);
    const groups = castGroupsFor(s,playerId,c);
    // Osteomancer Adept: a creature card in your graveyard, cast by foraging (its own costs mustn't choose cards too).
    const forageCast = !adventure && forageCastAllowed(s, playerId, c, def) && canForage(s, playerId, c.id) && !choosesCostCards(def);
    const from = naturalFrom ?? ((c.zone==='graveyard'||c.zone==='exile') && groups.length ? c.zone : forageCast ? 'graveyard' : null);
    const anyTime = (from === 'exile' || from === 'graveyard' || (from === 'hand' && !!c.castPermission?.fromHand)) && c.castPermission?.player === playerId && c.castPermission.turn === s.turnNumber && !!c.castPermission.ignoreTiming;
    if (def.castOnlyWithThreshold && s.players[playerId]!.graveyard.length < 7) continue;
    if (def.castOnlyBeforeCombatDamage && !beforeCombatDamage(s)) continue;
    if (cantCastPermanentSpells(s, playerId) && isPermanentCard(def)) continue;
    // A shared allowance used as a spell or ability resolves (Plargg and Nassari) ignores timing too.
    const groupNow = !naturalFrom && groups.some((g) => g.immediate);
    if (!from || !canEverCast(def) || (!castsAtInstantSpeed(s, playerId, c, def) && !sorcerySpeed && !anyTime && !groupNow)) continue;
    // Bolas's Citadel: the life must be there to pay.
    if (from === 'library' && libraryTopCostsLife(s, playerId) && p.life < manaValue(parseManaCost(def.manaCost))) continue;
    const payments = new Map<string, ReturnType<typeof helpedPayments>>();
    // Flashback is itself an alternative cost, and two can't be combined (rule 118.9a);
    // Without another permission, Sabin uses its native graveyard blitz route.
    const naturalWay = from === 'graveyard' ? graveyardWay(s, playerId, c, adventure) : null;
    const permissions: SpellChoice[] = naturalFrom && naturalWay !== 'static' ? [{}] : [];
    if (from === 'graveyard' && c.owner === playerId) {
      for (const graveyardSource of graveyardCastSources(s,playerId,c,adventure)) {
        // Muldrotha: an artifact creature can use either unused type.
        const types = unusedTypesFor(s, s.cards[graveyardSource]!, c, adventure);
        const base: SpellChoice[] = types.length > 1 ? types.map((permanentType) => ({ graveyardSource, permanentType })) : [{ graveyardSource }];
        // Exploration Broodship: one way per land to sacrifice (tapped ones first, a few at most).
        if (graveyardCastNeedsLand(s, s.cards[graveyardSource]!, c, playerId, adventure)) {
          const lands = s.players[playerId]!.battlefield.map((id) => s.cards[id]!).filter((l) => hasType(s, l, 'land') && !l.phasedOut)
            .sort((a, b) => Number(b.tapped) - Number(a.tapped)).slice(0, 3);
          for (const b of base) for (const land of lands) permissions.push({ ...b, sacrificeLand: land.id });
        } else permissions.push(...base);
      }
    }
    permissions.push(...groups.map(g=>({castGroup:g.id})));
    if (forageCast) permissions.push({ forageCast: true });
    // Zaffai and the Tempests: cast it free with a once-each-turn permission.
    if (from === 'hand') permissions.push(...freeCastSources(s, playerId, c).map((freeCastSource) => ({ freeCastSource })));
    // Weftwalking: the free first spell is a "may": paying its mana cost is offered too.
    if (permissions.some((p) => Object.keys(p).length === 0) && from !== 'command' && weftwalkingFree(s, playerId) && !(from !== 'hand' && c.castPermission?.player === playerId && c.castPermission.turn === s.turnNumber)) permissions.push({ payNormally: true });
    for (const permission of permissions) {
    const way = permission.castGroup ? 'group' : permission.graveyardSource ? 'static' : permission.forageCast ? 'forage' : naturalWay;
    const alternatives = way === 'blitz' ? [true] : [false];
    // Cast without paying its mana cost: X is 0 and alternative costs cannot be combined.
    const free = !!permission.freeCastSource || (!permission.castGroup && !permission.graveyardSource && !permission.forageCast && (from === 'graveyard' || from === 'exile') && c.castPermission?.player===playerId && c.castPermission.turn === s.turnNumber && !!c.castPermission.free);
    // Living End: no mana cost, so only a cast without paying it (rule 202.1b).
    if (def.noManaCost && !free) continue;
    if (def.alternativeCost && way !== 'flashback' && way !== 'escape' && way !== 'blitz' && !free && !alternativeCostProblem(s, def, playerId, c.id) && !(permission.forageCast && choosesCostCards(def, true))) alternatives.push(true);
    for (const modes of modeChoices(def, s, playerId)) {
      for (const alternative of alternatives) {
       const xs = free ? [undefined] : xChoices(s, playerId, def, alternative, c);
       for (const x of xs) {
        for (const kicks of kickChoices(s, playerId, def, c)) {
        // Offspring: an optional additional cost (rule 702.175a), cast with or without it.
        for (const offspring of def.offspring ? [false, true] : [false]) {
        // Gift (rule 702.174): cast without a promise, or promising the gift to any one opponent.
        for (const gift of def.gift ? [undefined, ...alivePlayers(s).filter((pid) => pid !== playerId)] : [undefined]) {
        // Weftwalking's "pay normally" only differs from the free cast at X = 0 without an alternative cost.
        if (permission.payNormally && ((x ?? 0) > 0 || alternative)) continue;
        // Escalate ("Tap an untapped creature you control", one per extra mode): any untapped creatures you
        // control, summoning sick or able to make mana. The listed default puts creatures without mana abilities
        // first; `tapCreaturesPool` offers every choice (rule 702.120: the player chooses).
        const extraModes = def.escalateTapCreature ? Math.max(0, (modes.modes?.length ?? 1) - 1) : 0;
        const candidates = extraModes > 0 ? convokeCandidates(s, playerId) : [];
        const tappable = [...candidates.filter((k) => manaChoices(s, k).length === 0), ...candidates.filter((k) => manaChoices(s, k).length > 0)];
        if (tappable.length < extraModes) continue;
        const tapCreatures = tappable.slice(0, extraModes).map((k) => k.id);
        const choice: SpellChoice = {
          ...permission,
          ...(adventure ? { adventure: true } : {}),
          ...modes,
          ...(alternative ? { alternative: true } : {}),
          ...(x !== undefined ? { x } : {}),
          ...xMaxFor(xs, x),
          ...(kicks > 0 ? { kicks } : {}),
          ...(offspring ? { offspring: true } : {}),
          ...(gift ? { gift } : {}),
          ...(extraModes > 0 ? { tapCreatures } : {}),
          ...(extraModes > 0 && tappable.length > extraModes ? { tapCreaturesPool: tappable.map((k) => k.id) } : {}),
        };
        // Casualty (Silverquill): any creature you control with enough power may be sacrificed as you cast it (`casualtyPool`).
        const casualtyN = spellCasualty(s, playerId, def);
        const casualtyAll = casualtyN !== undefined ? casualtyCandidates(s, playerId, casualtyN) : [];
        // Deep Analysis: "Flashback—{1}{U}, Pay 3 life" needs that much life.
        if (way === 'flashback' && def.flashbackLife && s.players[playerId]!.life < def.flashbackLife) continue;
        // "As an additional cost, discard a card" (or blitz's discard): each way to pay it.
        const retrace = way === 'retrace';
        const discard = (def.additionalCost?.discard ?? 0) + (alternative ? (def.alternativeCost?.discard ?? 0) : 0) + (retrace ? 1 : 0) + (way === 'flashback' ? def.flashbackDiscard ?? 0 : 0);
        // Escape: any other cards in your graveyard; the first ones are listed, and `costPool` offers every choice.
        const tapFlashback = way === 'flashback' && def.flashbackTapCreatures;
        const exileOrPay = way !== 'flashback' && def.additionalCost?.exileGraveyard;
        const escapePool = way === 'escape' || exileOrPay ? s.players[playerId]!.graveyard.filter((k) => k !== c.id)
          // Sacrifice X creatures: any X of them, chosen from the pool.
          : def.additionalCost?.sacrificeX ? battlefield(s).filter((k) => k.controller === playerId && !k.phasedOut && matchesObject(s, def.additionalCost!.sacrificeX, k, { controller: playerId })).map((k) => k.id)
          // Group Project: untapped creatures you control to tap.
          : tapFlashback ? battlefield(s).filter((k) => k.controller === playerId && !k.phasedOut && !k.tapped && hasType(s, k, 'creature')).map((k) => k.id)
          : undefined;
        const poolNeed = way === 'escape' ? def.escape!.exileOthers : exileOrPay ? def.additionalCost!.exileGraveyard! : tapFlashback ? def.flashbackTapCreatures! : (x ?? 0);
        if (escapePool && escapePool.length < poolNeed && !exileOrPay) continue;
        const discards = permission.forageCast
          // Osteomancer Adept: each way to forage (three graveyard cards from `costPool`).
          ? forageWays(s, playerId, c.id)
          : escapePool
          // Soaring Stoneglider: exile the cards, or pay the mana with none.
          ? exileOrPay ? [...(escapePool.length >= poolNeed ? [escapePool.slice(0, poolNeed)] : []), []] : [escapePool.slice(0, poolNeed)]
          : alternative && def.alternativeCost?.exileFromHand
          ? exileFromHandChoices(s, def, playerId, c.id).map((id) => [id])
          : alternative && def.alternativeCost?.returnToHand
          ? returnToHandChoices(s, def, playerId).map((id) => [id])
          : def.additionalCost?.chooseCreatureOrWarped
            ? encounterChoices(s, playerId).map((id) => [id])
          : def.additionalCost?.behold
            ? [...beholdChoices(s, playerId, c.id, def.additionalCost.behold).slice(0, 1).map((id) => [id]), []]
          // Feed the Cycle: forage (each Food, or three graveyard cards from `costPool`), or pay the mana with none.
          : def.additionalCost?.forage
            ? [...forageWays(s, playerId, c.id), ...(def.additionalCost.orMana ? [[]] : [])]
          : def.additionalCost?.sacrifice || def.kickerSacrifice
            ? spellSacrificeChoices(s, playerId, def, c.id, kicks)
            : discard > 0 ? [...subsets(discardCandidates(s, playerId, c.id, retrace ? RETRACE_DISCARD : undefined), discard, discard), ...(def.additionalCost?.orLife !== undefined && s.players[playerId]!.life >= def.additionalCost.orLife ? [[]] : [])] : [[]];
        // The Infamous Cruelclaw: cast by discarding a card rather than paying its mana cost: any other card in your hand, after the spell's own cost cards.
        const permissionDiscard = free && !permission.freeCastSource ? c.castPermission?.discardCost ?? 0 : 0;
        const costWays = permissionDiscard > 0
          ? discards.flatMap((own) => subsets(discardCandidates(s, playerId, c.id).filter((k) => !own.includes(k)), permissionDiscard, permissionDiscard).map((more) => ({ own, all: [...own, ...more] })))
          : discards.map((own) => ({ own, all: own }));
        for (const count of targetCountChoices(s, def, choice, playerId, c.id)) {
        const found = targetCombosWithSlots(s, spellEffects(def, choice, count), playerId, c.id, x);
        for (const targets of found.combos) {
          if (divideProblem(def, choice, targets)) continue;
          const baseCost = spellCost(s, def, from, targets, c, alternative, x ?? 0, { kicks, ...(offspring ? { offspring: true } : {}), player: playerId, ...permission, ...(adventure ? { adventure: true } : {}), ...(modes.mode !== undefined ? { mode: modes.mode } : {}), ...(modes.modes ? { modes: modes.modes } : {}) });
          for (const { own: ownCards, all: costCards } of costWays) {
            // "Or pay {2}": the extra mana when nothing is sacrificed.
            const extra = additionalManaFor(def, ownCards);
            const cost = extra ? addCosts(baseCost, parseManaCost(extra)) : baseCost;
            const paymentKey = JSON.stringify([cost, tapCreatures]);
            if (!payments.has(paymentKey)) payments.set(paymentKey, helpedPayments(s, playerId, def, c, cost, tapCreatures));
            for (const pay of payments.get(paymentKey)!) {
              out.push({
                action: { type: 'CastSpell', player: playerId, card: c.id, targets, ...choice, ...(costCards.length ? { costCards } : {}), ...casualtyPoolFor(casualtyAll, costCards), ...(escapePool && poolNeed > 0 && costCards.length > 0 ? { costPool: escapePool } : {}), ...((def.additionalCost?.forage || permission.forageCast) && ownCards.length === FORAGE_EXILE ? { costPool: forageGraveyard(s, playerId, c.id) } : {}), ...pay.extra, ...(found.slots ? { targetSlots: found.slots } : {}) },
                cost: pay.cost,
                forEquipment: isEquipment(s, c),
                forNoncreatureSpell: !def.types.includes('creature'),
                forArtifact: def.types.includes('artifact'),
                restricted: [...spellManaRestrictions(def, from), ...creatureTypeRestrictions(s, playerId, def.types.includes('creature') ? (t) => definitionHasSubtype(def, t) : undefined)],
              });
            }
          }
        }
        }
        }
        }
        }
       }
      }
    }
  }
  }
  }
  // Morph and disguise: such a card can also be cast face down from your hand, as a creature spell, for {3}.
  if (sorcerySpeed) {
    for (const id of p.hand) {
      const real = s.cardDefs[s.cards[id]!.defId];
      if (!real?.morph && !real?.disguise) continue;
      out.push({ action: { type: 'CastSpell', player: playerId, card: id, targets: [], faceDown: true }, cost: parseManaCost('{3}'), forEquipment: false });
    }
  }
  // "Your opponents can't cast noncreature spells this turn" (Ranger-Captain of Eos).
  // Ethersworn Canonist: after a nonartifact spell, only artifact spells.
  const artifactOnly = nonartifactSpellLimited(s, playerId);
  const allowed = artifactOnly ? out.filter((o) => o.action.type !== 'CastSpell' || (!o.action.adventure && currentDefinition(s, s.cards[o.action.card]!).types.includes('artifact'))) : out;
  if (p.cantCastNoncreatureTurn === s.turnNumber) return allowed.filter((o) => o.action.type !== 'CastSpell' || (!o.action.adventure && currentDefinition(s, s.cards[o.action.card]!).types.includes('creature')));
  return allowed;
}

/** Multikicker with no mana in its cost: how many times it is offered (any number is legal). */
const FREE_KICKS = 12;

/** How many times kicker could be paid: 0 or 1, or for multikicker as many times as the player's mana could pay. */
function kickChoices(s: GameState, playerId: PlayerId, def: CardDefinition, c: CardInstance): number[] {
  if (def.kicker) return [0, 1];
  if (!def.multikicker) return [0];
  const each = manaValue(parseManaCost(def.multikicker));
  const spare = availableMana(s, playerId, c) - manaValue(parseManaCost(def.manaCost));
  const most = each > 0 ? Math.floor(spare / each) : FREE_KICKS;
  return Array.from({ length: Math.max(0, most) + 1 }, (_, i) => i);
}

/**
 * Ways to pay with convoke or delve: none, then more and more creatures (not
 * ones that make mana, which are better tapped for it) or graveyard cards.
 */
function helpedPayments(
  s: GameState,
  playerId: PlayerId,
  def: CardDefinition,
  c: CardInstance,
  cost: ManaCost,
  reserved: InstanceId[] = [],
): { extra: Pick<SpellChoice, 'convoke' | 'convokePool' | 'delve' | 'improvise' | 'lifeForB' | 'lifeForPhyrexian'>; cost: ManaCost }[] {
  const out: { extra: Pick<SpellChoice, 'convoke' | 'convokePool' | 'delve' | 'improvise' | 'lifeForB' | 'lifeForPhyrexian'>; cost: ManaCost }[] = [{ extra: {}, cost }];
  if (def.convoke) {
    // Any untapped creatures you control (rule 702.51a). The listed sets put creatures without mana
    // abilities first; `convokePool` lets the player choose any others instead.
    const all = convokeCandidates(s, playerId).filter((k) => !reserved.includes(k.id));
    const ordered = [...all.filter((k) => manaChoices(s, k).length === 0), ...all.filter((k) => manaChoices(s, k).length > 0)];
    const picked: CardInstance[] = [];
    for (const creature of ordered) {
      if (picked.length >= manaValue(cost)) break;
      const next = convokeCost(s, cost, [...picked, creature]);
      if (!next) continue;
      picked.push(creature);
      out.push({ extra: { convoke: picked.map((k) => k.id), ...(ordered.length > picked.length ? { convokePool: ordered.map((k) => k.id) } : {}) }, cost: next });
    }
  }
  if (def.delve) {
    const graveyard = s.players[playerId]!.graveyard.filter((id) => id !== c.id);
    for (let n = 1; n <= Math.min(cost.generic, graveyard.length); n++) {
      out.push({ extra: { delve: graveyard.slice(0, n) }, cost: { ...cost, generic: cost.generic - n } });
    }
  }
  if (hasImprovise(s, playerId, c)) {
    for (const option of [...out]) {
      const excluded = new Set([...reserved, ...(option.extra.convoke ?? [])]);
      const artifacts = improviseCandidates(s, playerId).filter((a) => !excluded.has(a.id))
        .sort((a, b) => Number(manaChoices(s, a).length > 0) - Number(manaChoices(s, b).length > 0));
      for (let n = 1; n <= Math.min(option.cost.generic, artifacts.length); n++) {
        out.push({ extra: { ...option.extra, improvise: artifacts.slice(0, n).map((a) => a.id) }, cost: { ...option.cost, generic: option.cost.generic - n } });
      }
    }
  }
  // {B/P}, or K'rrik's "pay 2 life rather than {B}": choosing to pay life for some {B} even with the mana there.
  const lifeable = lifePayableBlack(s, playerId, cost);
  if (lifeable > 0) {
    for (const option of [...out]) {
      for (let k = 1; k <= lifeable && s.players[playerId]!.life >= 2 * k; k++) {
        const { phyrexianB: _p, ...rest } = option.cost;
        out.push({ extra: { ...option.extra, lifeForB: k }, cost: { ...rest, B: (option.cost.B ?? 0) - k } });
      }
    }
  }
  // {W/P}, {U/P}, {R/P}, {G/P}: the same choice for the other colors.
  for (const option of [...out]) {
    for (const way of phyrexianLifeChoices(s, playerId, option.cost, 2 * (option.extra.lifeForB ?? 0))) {
      out.push({ extra: { ...option.extra, lifeForPhyrexian: way.lifeForPhyrexian }, cost: way.cost });
    }
  }
  return out;
}

/**
 * {W/P}, {U/P}, {R/P}, {G/P}: each symbol may be paid with 2 life even when the
 * mana is there (rule 107.4f). One way for each number of each color's symbols
 * paid with life (at least one in all), the life the player has allowing; the
 * cost left is paid with mana. Without a choice, life pays only for what the
 * mana can't cover.
 */
function phyrexianLifeChoices(s: GameState, playerId: PlayerId, cost: ManaCost, lifeAlready = 0): { lifeForPhyrexian: Partial<Record<PhyrexianColor, number>>; cost: ManaCost }[] {
  let ways: { lifeForPhyrexian: Partial<Record<PhyrexianColor, number>>; cost: ManaCost; life: number }[] = [{ lifeForPhyrexian: {}, cost, life: lifeAlready }];
  for (const color of PHYREXIAN_COLORS) {
    const n = cost.phyrexian?.[color] ?? 0;
    if (n <= 0) continue;
    ways = ways.flatMap((way) => {
      const more = [];
      for (let k = 1; k <= n; k++) {
        const { phyrexian: before, ...rest } = way.cost;
        const phyrexian = { ...before };
        delete phyrexian[color];
        more.push({ lifeForPhyrexian: { ...way.lifeForPhyrexian, [color]: k }, cost: { ...rest, [color]: (way.cost[color] ?? 0) - k, ...(Object.keys(phyrexian).length ? { phyrexian } : {}) }, life: way.life + 2 * k });
      }
      return [way, ...more];
    });
  }
  return ways.filter((way) => Object.keys(way.lifeForPhyrexian).length > 0 && way.life <= s.players[playerId]!.life).map(({ lifeForPhyrexian, cost }) => ({ lifeForPhyrexian, cost }));
}

/** Mana the player has in their pool plus what their untapped mana sources could make. */
function availableMana(s: GameState, playerId: PlayerId, improvisedSpell?: CardInstance): number {
  const p = s.players[playerId]!;
  let available = MANA_TYPES.reduce((n, t) => n + p.manaPool[t], 0);
  for (const c of Object.values(s.cards).filter((card) => card.zone === 'battlefield' && !card.phasedOut && card.controller === playerId)) {
    const d = currentDefinition(s,c);
    // Baylen: one mana for each two untapped tokens.
    if (d.manaAbility?.tapPermanents) {
      if (manaChoices(s, c).length > 0) available += Math.floor(manaTapPermanentsPool(s, c).length / d.manaAbility.tapPermanents.count);
      continue;
    }
    // "Remove a charge counter: Add one mana": once per counter, tapped or not.
    if (tapFreeManaAbility(d)) {
      if (manaChoices(s, c).length > 0) available += d.manaAbility?.removeCounter ? manaCounters(c, d) : manaAbilityAmount(c, d, s);
      continue;
    }
    if (c.tapped || c.controller !== playerId) continue;
    if (d.types.includes('creature') && c.summoningSick && !hasKeyword(s, c, 'Haste')) continue;
    if (manaChoices(s, c).length > 0) available += manaAbilityAmount(c, d, s);
    else if (d.manaAbility?.paid || grantedManaAbilities(s, c).length > 0) available += Math.max(1, ...grantedManaAbilities(s, c).map((g) => g.amount ?? 1));
  }
  if (improvisedSpell && hasImprovise(s, playerId, improvisedSpell)) available += improviseCandidates(s, playerId)
    .filter((a) => {
      const d = currentDefinition(s,a);
      const sick = d.types.includes('creature') && a.summoningSick && !hasKeyword(s, a, 'Haste');
      return sick || (manaChoices(s, a).length === 0 && !d.manaAbility?.paid);
    }).length;
  return available;
}

/**
 * {X} values listed one by one (0 to 12). Beyond that, only the largest X the
 * player could pay is listed too, carrying `xMax`: any X up to it may be
 * submitted (the client offers them), which keeps the legal list short.
 */
const LISTED_X = 12;

/** X from `least` to `most`: every value when there are few, else `least`..`least + LISTED_X` and `most`. */
function xRange(least: number, most: number): number[] {
  if (most < least) return [];
  const listed = Array.from({ length: Math.min(most, least + LISTED_X) - least + 1 }, (_, i) => least + i);
  return most > least + LISTED_X ? [...listed, most] : listed;
}

/** `xMax` for an action with this X: the largest X, when values below it weren't listed. */
function xMaxFor(xs: readonly (number | undefined)[], x: number | undefined): { xMax?: number } {
  const values = xs.filter((v): v is number => v !== undefined);
  const top = values.length ? Math.max(...values) : undefined;
  return x !== undefined && x === top && values.length < top - Math.min(...values) + 1 ? { xMax: top } : {};
}

/**
 * The values of {X} worth offering: 1 up to what the player's pool and
 * untapped mana sources could pay. [undefined] for spells without X.
 */
function xChoices(s: GameState, playerId: PlayerId, def: CardDefinition, alternative: boolean, c: CardInstance): (number | undefined)[] {
  // "Sacrifice X creatures": X from none to all you could sacrifice.
  if (def.additionalCost?.sacrificeX) {
    const able = battlefield(s).filter((x) => x.controller === playerId && !x.phasedOut && matchesObject(s, def.additionalCost!.sacrificeX, x, { controller: playerId })).length;
    return Array.from({ length: able + 1 }, (_, i) => i);
  }
  const cost = parseManaCost(alternative ? def.alternativeCost?.mana : def.manaCost);
  if (!cost.x) return [undefined];
  const available = availableMana(s, playerId, c);
  const base = cost.generic + MANA_TYPES.reduce((n, t) => n + (cost[t] ?? 0), 0);
  // Open the Way: "X can't be greater than the number of players in the game."
  const payable = Math.floor((available - base) / cost.x);
  return xRange(0, Math.max(0, def.maxXIsPlayers ? Math.min(s.turnOrder.length, payable) : payable));
}

/** The values of X an activated ability could be given with the mana available ({X}{X}: Gogo). */
function abilityXChoices(s: GameState, playerId: PlayerId, spec: ActivatedSpec, costCards: InstanceId[] = [], source?: CardInstance): (number | undefined)[] {
  if (spec.loyaltyX) return Array.from({ length: (source?.namedCounters?.loyalty ?? 0) + 1 }, (_, i) => i);
  // "Remove X counters from an artifact or creature you control": 1 to the counters on the chosen permanent.
  if (spec.cost.removeCounter?.amountX) {
    const from = costCards[0] ? s.cards[costCards[0]] : undefined;
    return Array.from({ length: from ? totalCounters(from) : 0 }, (_, i) => i + 1);
  }
  const cost = parseManaCost(spec.cost.mana);
  if (!cost.x) return [undefined];
  const base = cost.generic + MANA_TYPES.reduce((n, t) => n + (cost[t] ?? 0), 0);
  return xRange(spec.xMin ?? 0, Math.floor((availableMana(s, playerId) - base) / cost.x));
}

/** A land that may be played right now, ignoring timing (a "play it now" permission from a resolving ability). */
export function landPlayNow(c: CardInstance, player: PlayerId): boolean {
  return (c.zone === 'exile' || c.zone === 'graveyard') && !!c.castPermission?.immediate && !!c.castPermission.ignoreTiming && c.castPermission.player === player;
}

/** Every non-mana ability the player could activate right now, ignoring mana. */
export function abilityOptions(s: GameState, playerId: PlayerId): CostedOption[] {
  const out: CostedOption[] = [];
  const p = s.players[playerId]!;
  // Unearth works from the graveyard.
  const cards = [...battlefield(s).filter(c=>c.controller===playerId), ...[...p.hand,...p.graveyard,...p.command].map(id=>s.cards[id]!)];
  for (const c of cards) {
    activatedAbilities(currentDefinition(s, c)).forEach((raw, ability) => {
      if (activationProblem(s, playerId, c, raw, ability)) return;
      // "Choose one —" (Umezawa's Jitte): each mode is its own way to activate it.
      for (const mode of raw.modes ? raw.modes.map((_, i) => i) : [undefined]) {
      const spec = expandAbilityTargets(s, activatedMode(raw, mode), playerId, c.id);
      // "Target ... with mana value X" (The Mycosynth Gardens): X is chosen before the targets (rules 602.2b, 601.2b-c),
      // so they're listed for each X; other abilities' targets are listed once.
      const xTargets = choosingEffects(spec.effects).some((e) => e.filter?.manaValueIsX || e.filter?.manaValueAtMostX);
      for (const listed of xTargets ? [undefined] : targetCombos(s, spec.effects, playerId, c.id)) {
        // "Any number of target players": each one at most once.
        if (listed && groupProblem(s, choosingEffects(spec.effects), listed)) continue;
        for (const costCards of costCardChoices(s, playerId, spec, c.id)) {
         const xs = abilityXChoices(s, playerId, spec, costCards, c);
         for (const x of xs) {
         for (const targets of listed ? [listed] : targetCombos(s, spec.effects, playerId, c.id, x).filter((ts) => !groupProblem(s, choosingEffects(spec.effects), ts))) {
         const kinds = counterKindChoices(s, spec, c.id, costCards);
         // "Remove X counters" / "remove N counters from among": the least useful ones, and every counter the
         // player could choose instead (when there's more than one kind or permanent to take them from).
         const removing = spec.cost.removeCounter?.amountX ? (x ?? 0) : spec.cost.removeCountersAmong?.amount;
         const pool = removing ? counterRemovalPool(s, playerId, spec, c.id, costCards) : [];
         const removal = pool.length > 1 ? { counterRemovals: defaultCounterRemovals(pool, removing!), counterPool: pool } : {};
         for (const counterKind of kinds.length ? kinds : [undefined]) {
          // Heirloom Epic: each creature tapped pays {1} rather than mana; any of `costPool` may be tapped instead.
          const cost = spec.cost.tapCreaturesForMana ? reduceGeneric(abilityCost(s, spec, targets, c, x ?? 0), costCards.length) : abilityCost(s, spec, targets, c, x ?? 0);
          const creaturePool = spec.cost.tapCreaturesForMana && costCards.length ? manaTapCreatureCandidates(s, playerId, c.id) : [];
          // {U/P} (Tekuthal): paying 2 life even with the mana there is its own way to activate it.
          for (const pay of [{ cost }, ...phyrexianLifeChoices(s, playerId, cost)]) {
          out.push({
            action: { type: 'ActivateAbility', player: playerId, card: c.id, ability, ...(mode !== undefined ? { mode } : {}), targets, ...(costCards.length ? { costCards } : {}), ...(spec.cost.forage && costCards.length === FORAGE_EXILE ? { costPool: forageGraveyard(s, playerId) } : {}), ...(creaturePool.length > costCards.length ? { costPool: creaturePool } : {}), ...(x !== undefined ? { x } : {}), ...xMaxFor(xs, x), ...(counterKind ? { counterKind } : {}), ...removal, ...('lifeForPhyrexian' in pay ? { lifeForPhyrexian: pay.lifeForPhyrexian } : {}) },
            cost: pay.cost,
            forEquipment: spec.equip ?? false,
            forArtifact: hasType(s, c, 'artifact'),
            ...(abilityRestrictions(s, c, spec).length ? { restricted: abilityRestrictions(s, c, spec) } : {}),
          });
          }
         }
         }
         }
        }
      }
      }
    });
  }
  return out;
}

/** Mana abilities the player could activate right now. */
/** Every mana ability the player could activate right now (also while paying a cost outside priority). */
export function manaAbilityActions(s: GameState, player: PlayerId): Action[] {
  return manaAbilities(s, player);
}

function manaAbilities(s: GameState, player: PlayerId): Action[] {
  const actions: Action[] = [];
  // Channel (Yavimaya Bloomsage): pay 1 life, add {C}, any time a mana ability could be activated this turn.
  if (s.players[player]?.lifeManaTurn === s.turnNumber && s.players[player]!.life >= 1) actions.push({ type: 'PayLifeForMana', player });
  for (const c of Object.values(s.cards).filter((card) => card.zone === 'battlefield' && !card.phasedOut && card.controller === player && !staticRule(s, card, 'cantActivateAbilities'))) {
    const id = c.id;
    const def = currentDefinition(s, c);
    const sick = def.types.includes('creature') && c.summoningSick && !hasKeyword(s, c, 'Haste');
    for (const creature of legendaryManaCreatures(s, c)) {
      for (const mana of tapOtherManaTypes(s, c)) actions.push({ type: 'ActivateManaAbility', player, card: id, mana, tapCreature: creature.id });
    }
    // Baylen, the Haymaker: "Tap two untapped tokens you control: Add one mana of any color" (no {T} of its own):
    // the first two tokens, and any two of `costPool` may be submitted instead.
    const tapping = def.manaAbility?.tapPermanents;
    if (tapping) {
      const pool = manaTapPermanentsPool(s, c);
      if (pool.length >= tapping.count) for (const mana of manaChoices(s, c)) actions.push({ type: 'ActivateManaAbility', player, card: id, mana, costCards: pool.slice(0, tapping.count), ...(pool.length > tapping.count ? { costPool: pool } : {}) });
      continue;
    }
    // "Remove a counter: Add one mana" needs no {T}: tapped or summoning sick doesn't matter.
    if (tapFreeManaAbility(def)) {
      const kinds = manaChoices(s, c);
      // Vivi Ornitier: "X mana in any combination of {U} and/or {R}": one action for each split.
      if (def.manaAbility?.anyCombination && kinds.length > 1) {
        for (const mix of manaMixes(kinds, manaAbilityAmount(c, def, s))) actions.push({ type: 'ActivateManaAbility', player, card: id, mana: mix[0]!, mix });
      } else for (const mana of kinds) actions.push({ type: 'ActivateManaAbility', player, card: id, mana });
      // Three Tree Mascot: "{1}: Add one mana of any color" (a paid ability without {T}).
      paidManaActions(s, player, c, actions);
      continue;
    }
    if (c.tapped || c.controller !== player || sick) continue;
    for (const ability of grantedManaAbilities(s, c)) for (const mana of ability.mana) actions.push({ type: 'ActivateManaAbility', player, card: id, mana, grantedBy: ability.source });
    // "{T}, Sacrifice a land": one action per land to sacrifice.
    if (def.manaAbility?.sacrificeLand) {
      for (const land of manaSacrificeLands(s, player, id)) for (const mana of manaChoices(s, c)) actions.push({ type: 'ActivateManaAbility', player, card: id, mana, sacrifice: land });
      continue;
    }
    // Gene Pollinator: "{T}, Tap an untapped permanent you control": one action per permanent.
    if (def.manaAbility?.tapAnother) {
      for (const other of manaTapOthers(s, player, id)) for (const mana of manaChoices(s, c)) actions.push({ type: 'ActivateManaAbility', player, card: id, mana, sacrifice: other });
      continue;
    }
    // "{T}, Exile a card from your graveyard": one action per card.
    if (def.manaAbility?.exileFromGraveyard) {
      for (const gone of s.players[player]!.graveyard) for (const mana of manaChoices(s, c)) actions.push({ type: 'ActivateManaAbility', player, card: id, mana, sacrifice: gone });
      continue;
    }
    for (const mana of manaChoices(s, c)) actions.push({ type: 'ActivateManaAbility', player, card: id, mana });
    paidManaActions(s, player, c, actions);
  }
  return actions;
}

/** A permanent's paid mana ability ("{1}, {T}: Add {R}{G}"), for each way to pay that the pool covers. */
function paidManaActions(s: GameState, player: PlayerId, c: CardInstance, actions: Action[]): void {
  const def = currentDefinition(s, c);
  const paid = def.manaAbility?.paid;
  if (!paid) return;
  if (paidManaTimes(s, c) === 0) return;
  // Thornvault Forager: "{T}, Forage": each way to forage (three graveyard cards: any three from `costPool`).
  const forage = def.manaAbility?.paidForage ? forageWays(s, player) : [undefined];
  paid.costs.forEach((cost, payWith) => {
    if (!canPayFromPool(s, player, parseManaCost(cost))) return;
    for (const costCards of forage) paid.outputs.forEach((out, output) => {
      const mana = MANA_TYPES.find((t) => (parseManaCost(out)[t] ?? 0) > 0)!;
      actions.push({ type: 'ActivateManaAbility', player, card: c.id, mana, output, payWith, ...(costCards ? { costCards, ...(costCards.length === FORAGE_EXILE ? { costPool: forageGraveyard(s, player) } : {}) } : {}) });
    });
  });
}

function blockActions(s: GameState, player: PlayerId): Action[] {
  // "Must be blocked if able" (rule 509.1c): every declaration starts from blocks that meet as many of those
  // requirements as can be met; each other one adds a single block with a creature left over.
  const base = requiredBlocks(s, player);
  const used = new Set(base.map((b) => b.blocker));
  const candidates: Block[][] = [base];
  const attacks = s.combat?.attacks.filter((a) => a.defender === player) ?? [];
  const myCreatures = s.players[player]!.battlefield.map((id) => s.cards[id]!);
  for (const a of attacks) {
    const attacker = s.cards[a.attacker]!;
    if (attacker.zone !== 'battlefield') continue;
    const able = myCreatures.filter((b) => !used.has(b.id) && canBlock(s, b, attacker));
    if (hasKeyword(s, attacker, 'Menace')) {
      if (able.length >= 2) candidates.push([...base, ...able.slice(0, 2).map((b) => ({ blocker: b.id, attacker: a.attacker }))]);
    } else {
      for (const b of able) candidates.push([...base, { blocker: b.id, attacker: a.attacker }]);
    }
  }
  // One declaration that blocks everything it can, after the required blocks.
  const forced: Block[] = [...base];
  const live = attacks.map((a) => s.cards[a.attacker]!).filter((c) => c.zone === 'battlefield' && !base.some((b) => b.attacker === c.id));
  for (const attacker of live) {
    const free = myCreatures.filter((b) => !forced.some((f) => f.blocker === b.id) && canBlock(s, b, attacker));
    const needed = blockersNeeded(s, attacker);
    if (free.length >= needed) forced.push(...free.slice(0, needed).map((b) => ({ blocker: b.id, attacker: attacker.id })));
  }
  candidates.push(forced);
  const seen = new Set<string>();
  const actions: Action[] = [];
  for (const blocks of candidates) {
    const key = JSON.stringify(blocks);
    if (seen.has(key) || blockProblem(s, player, blocks)) continue;
    seen.add(key);
    actions.push({ type: 'DeclareBlockers', player, blocks });
  }
  return actions;
}

/** Some ways to choose `count` cards from `hand`: a sample, not every combination. */
function bottomChoices(hand: InstanceId[], count: number): InstanceId[][] {
  const out: InstanceId[][] = [];
  for (let start = 0; start < hand.length && out.length < MAX_BOTTOM_CHOICES; start++) {
    const pick = [...hand.slice(start), ...hand.slice(0, start)].slice(0, count);
    if (pick.length === count) out.push(pick);
  }
  return out;
}

/** Every action the player being asked can take now (reading the state only: card characteristics are kept while it runs). */
export function getLegalActions(s: GameState): Action[] {
  return readOnly(s, () => legalActions(s));
}

function legalActions(s: GameState): Action[] {
  const pending = s.pending;
  switch (pending.kind) {
    case 'gameOver':
      return [];

    case 'chooseOpponent':
      return pending.opponents.filter(id => !s.players[id]!.eliminated).map((opponent): Action => ({ type: 'ChooseOpponent', player: pending.player, opponent }));
    case 'chooseDefender':
      return pending.defenders.filter((id) => id !== pending.player && !s.players[id]!.eliminated).map((defender): Action => ({ type: 'ChooseDefender', player: pending.player, defender }));
    case 'orderTriggers': {
      // The order they were found in comes first (it resolves last-found first, as before); every other order is legal too.
      const n = pending.count;
      const found = Array.from({ length: n }, (_, i) => n - 1 - i);
      const all = n <= 5 ? permutations(n) : [found, [...found].reverse()];
      const rest = all.filter((p) => p.join() !== found.join());
      return [found, ...rest].map((order): Action => ({ type: 'OrderTriggers', player: pending.player, order }));
    }
    case 'chooseModes':
      return triggerModeOptions(s, s.triggerQueue[0]!).map((modes): Action => ({ type: 'ChooseModes', player: pending.player, modes }));
    case 'chooseCopyTargets': {
      const player = pending.player;
      const item = s.stack.find((x) => x.id === pending.copy);
      if (!item) return [];
      const needs = choosingEffects(effectsOf(s, item));
      const combos = combine(copyTargetOptions(s, item), (ts) => !groupProblem(s, needs, ts));
      // Keeping the copy's targets comes first.
      const same = (ts: Target[]) => JSON.stringify(ts) === JSON.stringify(item.targets);
      // Return the Favor changes the target: a different one, when there is one.
      if (pending.change) return changedTargetsOnly(item.targets, combos).map((targets): Action => ({ type: 'ChooseTargets', player, targets }));
      return [...combos.filter(same), ...combos.filter((ts) => !same(ts))].map((targets): Action => ({ type: 'ChooseTargets', player, targets }));
    }
    case 'chooseTargets': {
      const player = pending.player;
      const t = s.triggerQueue[0]!;
      const needs = choosingEffects(queuedTriggerSpec(s, t).effects);
      // As for spells: past the listed combinations, each slot's options come along (Kinetic Ooze's "any number of other target creatures").
      const options = triggerTargetOptions(s, t);
      const valid = (ts: Target[]) => !groupProblem(s, needs, ts) && !differentPlayersProblem(queuedTriggerSpec(s, t), ts);
      let combos: Target[][] = [[]];
      let truncated = false;
      for (const choices of options) {
        const all = combos.flatMap((combo) => choices.map((x) => [...combo, x])).filter(valid);
        if (all.length > MAX_TARGET_COMBOS) truncated = true;
        combos = all.slice(0, MAX_TARGET_COMBOS);
      }
      return combos.map((targets): Action => ({ type: 'ChooseTargets', player, targets, ...(truncated ? { targetSlots: options } : {}) }));
    }

    case 'decide': {
      const player = pending.player;
      const item = s.stack.at(-1)!;
      const cost = item.kind === 'ability' ? triggerSpec(s, item)?.cost : undefined;
      const p = s.players[player]!;
      const life = item.kind === 'ability' ? triggerLifeCost(s, item) : undefined;
      const hasX = !!cost?.mana && (parseManaCost(cost.mana).x ?? 0) > 0;
      const affordable = p.hand.length >= (cost?.discard ?? 0) && p.graveyard.length >= (cost?.exileGraveyard ?? 0) && (life === undefined || p.life >= life) && (!cost?.mana || hasX || canPay(p.manaPool, parseManaCost(cost.mana)));
      const actions: Action[] = [{ type: 'Decide', player, accept: false }];
      // "You may pay {X}": one action for each X the pool covers, 0 included (any X may be chosen, rule 107.3a).
      if (affordable && hasX && item.kind === 'ability') {
        for (let x = 0; x <= 1000 && canPay(p.manaPool, triggerManaCost(cost!.mana!, x)); x++) actions.push({ type: 'Decide', player, accept: true, x });
      } else if (affordable) actions.push({ type: 'Decide', player, accept: true });
      // While paying, lands can be tapped for mana.
      if (cost?.mana) actions.push(...manaAbilities(s, player));
      return actions;
    }

    case 'commanderZone':
      return [
        { type: 'CommanderZone', player: pending.player, toCommand: true },
        { type: 'CommanderZone', player: pending.player, toCommand: false },
      ];

    case 'chooseColor':
      return colorChoices(s, pending.card).map((color): Action => ({ type: 'ChooseColor', player: pending.player, color }));
    case 'chooseCardType':
      return pending.options.map((cardType): Action => ({ type: 'ChooseCardType', player: pending.player, cardType }));
    case 'chooseOption':
      return pending.options.map((option): Action => ({ type: 'ChooseOption', player: pending.player, option }));
    case 'chooseLegend':
      return pending.cards.map((keep): Action => ({ type: 'ChooseLegend', player: pending.player, keep }));

    case 'mulligan': {
      const actions: Action[] = [{ type: 'Mulligan', player: pending.player, keep: true }];
      if (cardsToBottom(s, pending.taken + 1) <= s.format.startingHandSize) {
        actions.push({ type: 'Mulligan', player: pending.player, keep: false });
      }
      return actions;
    }

    case 'bottomCards':
      return bottomChoices(s.players[pending.player]!.hand, pending.count).map(
        (cards): Action => ({ type: 'BottomCards', player: pending.player, cards }),
      );

    case 'chooseCards':
      return (pending.allOrNothing ? [[], [...pending.cards]] : pending.noneOrMax ? [[], ...subsets(pending.cards, pending.max, pending.max)] : subsets(pending.cards, pending.min, pending.max))
        .filter((cards) => !choiceProblem(s, pending, cards))
        .map((cards): Action => ({ type: 'ChooseCards', player: pending.player, cards }));

    case 'chooseMana':
      return (pending.options ?? COLORS).map(mana => ({ type: 'ChooseMana', player: pending.player, mana }));
    case 'exileTop':
      return [{ type: 'ExileTop', player: pending.player, exile: false }, { type: 'ExileTop', player: pending.player, exile: true }];
    case 'surveil':
      return [
        { type: 'Surveil', player: pending.player, toGraveyard: false },
        { type: 'Surveil', player: pending.player, toGraveyard: true },
      ];

    case 'declareAttackers': {
      const player = pending.player;
      const attackers = attackersFor(s, player);
      const defenders = alivePlayers(s).filter((id) => id !== player);
      const actions: Action[] = [{ type: 'DeclareAttackers', player, attacks: [] }];
      const pool = MANA_TYPES.reduce((n, t) => n + s.players[player]!.manaPool[t], 0);
      let taxed = false;
      for (const defender of defenders) {
        // Attacks into Propaganda (or Nils, per creature) are listed once the mana for them is in the pool.
        const taxes = new Map(attackers.map((c) => [c.id, attackTaxFor(s, defender, c)]));
        if ([...taxes.values()].some((t) => t > 0)) taxed = true;
        for (const a of attackers.filter((c) => canAttackPlayer(s, c, defender) && taxes.get(c.id)! <= pool)) {
          actions.push({ type: 'DeclareAttackers', player, attacks: [{ attacker: a.id, defender }] });
        }
        const allTax = [...taxes.values()].reduce((n, t) => n + t, 0);
        if (attackers.length > 1 && allTax <= pool && attackers.every((c) => canAttackPlayer(s, c, defender))) {
          actions.push({
            type: 'DeclareAttackers',
            player,
            attacks: attackers.map((a) => ({ attacker: a.id, defender })),
          });
        }
      }
      if (!hasAttackRequirements(s)) {
        if (taxed) actions.push(...manaAbilities(s, player));
        return actions;
      }
      const completed: Action[] = actions.map(a => a.type === 'DeclareAttackers' ? { ...a, attacks: completeRequiredAttacks(s,player,a.attacks) } : a)
        .filter(a => a.type !== 'DeclareAttackers' || !attackRequirementProblem(s,player,a.attacks));
      if (taxed) completed.push(...manaAbilities(s, player));
      return [...new Map(completed.map(a=>[JSON.stringify(a),a])).values()];
    }

    case 'declareBlockers':
      return blockActions(s, pending.player);
    case 'assignCombatDamage': {
      // The default split; any valid one is accepted (the client lets the player change it).
      const split = defaultDamageAssignment(pending);
      return [{ type: 'AssignCombatDamage', player: pending.player, attacker: pending.attacker, amounts: split.amounts, ...(pending.defender ? { toDefender: split.toDefender } : {}) }];
    }

    case 'copyCreature': return [{type:'CopyCreature',player:pending.player,accept:false},...(canChooseCopy(s,pending)?[{type:'CopyCreature' as const,player:pending.player,accept:true}]:[])];
    case 'priority': {
      const player = pending.player;
      const p = s.players[player]!;
      const actions: Action[] = [{ type: 'PassPriority', player }, ...manaAbilities(s, player)];
      // Fight Rigging: "you may play the exiled card" as the trigger resolves: a land too, outside a main phase, if a land play is left.
      if (!canActAtSorcerySpeed(s, player) && p.landsPlayedThisTurn < landDrops(s, player)) {
        for (const c of Object.values(s.cards)) {
          if (!landPlayNow(c, player) || s.players[c.owner]?.eliminated || !currentDefinition(s, c).types.includes('land') || currentDefinition(s, c).notBuilt) continue;
          actions.push({ type: 'PlayLand', player, card: c.id });
        }
      }
      if (canActAtSorcerySpeed(s, player) && p.landsPlayedThisTurn < landDrops(s, player)) {
        const lands = [...p.hand, ...s.turnOrder.flatMap((pid) => s.players[pid]!.exile), ...p.library.slice(0, 1), ...p.graveyard].filter((id) => {
          const c = s.cards[id]!;
          const zone = playableZone(s, player, c);
          return (zone === 'hand' || (zone === 'exile' && !(c.playableFromExile?.castOnly && !c.castPermission)) || zone === 'library' || zone === 'graveyard') && currentDefinition(s, c).types.includes('land') && !currentDefinition(s, c).notBuilt;
        });
        for (const card of lands) {
          // Snarls: reveal to enter untapped, or play it tapped anyway.
          if (canReveal(s, s.cards[card]!, player)) {
            actions.push({ type: 'PlayLand', player, card, reveal: true });
            actions.push({ type: 'PlayLand', player, card, reveal: false });
          } else {
            actions.push({ type: 'PlayLand', player, card });
          }
        }
      }
      for (const o of [...spellOptions(s, player), ...abilityOptions(s, player)]) {
        if (canPayFromPool(s, player, o.cost, { equipment: o.forEquipment, noncreatureSpell: o.forNoncreatureSpell ?? false, artifact: o.forArtifact ?? false, ...(o.restricted ? { restricted: o.restricted } : {}) })) actions.push(o.action);
      }
      for (const id of s.players[player]!.hand) {
        if (!foretellProblem(s, player, s.cards[id]!)) actions.push({ type: 'Foretell', player, card: id });
        if (!suspendProblem(s, player, s.cards[id]!)) actions.push({ type: 'Suspend', player, card: id });
      }
      return actions;
    }
  }
}

/** Every order of 0..n-1. */
function permutations(n: number): number[][] {
  if (n <= 1) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  for (const rest of permutations(n - 1)) for (let at = 0; at <= rest.length; at++) out.push([...rest.slice(0, at), n - 1, ...rest.slice(at)]);
  return out;
}

/** The creatures that can pay casualty for this way to cast it (not one its own sacrifice cost uses), as `casualtyPool`. */
function casualtyPoolFor(all: readonly InstanceId[], costCards: readonly InstanceId[]): { casualtyPool?: InstanceId[] } {
  const pool = all.filter((id) => !costCards.includes(id));
  return pool.length ? { casualtyPool: pool } : {};
}
