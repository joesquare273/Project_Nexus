import { ARTIFACT_SUBTYPES, CREATURE_SUBTYPES } from './subtypes.ts';
import type { ManaRestriction } from './types.ts';
// Casting spells, playing lands, activating abilities, and resolving the
// stack (PRD 7.2).

import { copiableDefinition, copyLook, currentDefinition, definitionHasSubtype, definitionSubtypes, faceDownCharacteristics, spellDefinition } from './cardface.ts';
import { allCounters, amountOf, characteristics, combatPowerOf, countOf, countersOf, isEquipment, manaSpentOverPowerOrToughness, powerOf, protectedFrom, protectedFromType, subtypesOf, toughnessOf, totalCounters } from './characteristics.ts';
import { parseManaCost, planPayment, reduceGeneric, totalMana, manaValue } from './cost.ts';
import { matchesObject } from './filters.ts';
import { canForage, choosesCostCards, FORAGE_EXILE, forageCastAllowed, forageFoods, forageGraveyard, forageProblem, forageWays, payForage } from './forage.ts';
import { randomInt, shuffleInPlace } from './rng.ts';
import {
  addCounters,
  givePoison,
  addMana,
  emptyManaPool,
  aliveFromActive,
  alivePlayers,
  attach,
  canAttach,
  battlefield,
  becomeMonarch,
  applyCastEntryRules,
  type EntryCast,
  card,
  changeLife,
  createToken,
  dealDamage,
  defOf,
  destroy,
  discard,
  drawCards,
  hasKeyword,
  hasType,
  isCreatureOnBattlefield,
  moveCard,
  newId,
  newTimestamp,
  addTemporaryEffect,
  queueCopiedEntryChoices,
  releaseEntry,
  phaseOutAll,
  player,
  reject,
  removeCounters,
  setCounters,
  sacrifice,
  tap,
  untap,
  type Ctx,
  removeFromCombat,
  staticRule,
  playerProtectedFromOpponents,
  manifest,
  becomePrepared,
  unprepare,
  turnFaceDown,
  turnFaceUp,
  newEvent,
  entryCounters,
  opponentLostLifeThisTurn,
} from './state.ts';
import { enterStep, givePriority } from './turn.ts';
import { canReveal, colorsOf, entersTapped, isPermanentCard, landEntersUntapped, isSpellCard, manaAbilityAmount, manaTapPermanentsPool, paidManaTimes, grantedManaAbilities, canCastLibraryTop, legendaryManaCreatures, manaChoices, manaValueOf, objectManaValue, tapOtherManaTypes } from './typerules.ts';
import {
  CHOSEN_TARGET_KINDS,
  COLORS,
  MANA_TYPES,
  type AbilityItem,
  type AnyCounter,
  type ActivatedSpec,
  type BattlefieldCopy,
  type CardChoice,
  type CardDefinition,
  type CardType,
  type CardInstance,
  type CastGroup,
  type CreatureScryMana,
  type EffectSpec,
  type GameState,
  type InstanceId,
  type ConvokePayment,
  type ManaCost,
  type ManaPool,
  type ManaType,
  type Action,
  type ObjectFilter,
  type PlayerId,
  type StaticSpec,
  type Resolving,
  type SpellItem,
  type CounterPoolEntry,
  type CounterRemoval,
  type StackItem,
  type Target,
  type TriggerSpec,
  type PhyrexianColor,
  PHYREXIAN_COLORS,
} from './types.ts';


/** Sorcery timing: your own main phase with an empty stack. */
export function canActAtSorcerySpeed(s: GameState, playerId: PlayerId): boolean {
  return (
    s.activePlayer === playerId && (s.step === 'main1' || s.step === 'main2') && s.stack.length === 0 && !s.resolving
  );
}

/** Cards that aren't built yet can't be used at all: shown (images) but never cast or played. */
export function canEverCast(def: CardDefinition): boolean {
  return isSpellCard(def) && !def.uncastable && !def.notBuilt;
}

/** Whether a Bolas's Citadel lets this player pay life for spells cast from the top of their library. */
export function libraryTopCostsLife(s: GameState, playerId: PlayerId): boolean {
  return battlefield(s).some((c) => c.controller === playerId && !c.phasedOut && defOf(s, c).libraryTopCostsLife);
}

export function hasInstantTiming(def: CardDefinition): boolean {
  return def.types.includes('instant') || (def.keywords?.includes('Flash') ?? false);
}

/** Whether `playerId` may cast this card (as `def`) any time they have priority, after static abilities like Teferi's (rule 307.1, 601.3). */
export function castsAtInstantSpeed(s: GameState, playerId: PlayerId, c: CardInstance, def: CardDefinition): boolean {
  const statics = battlefield(s).filter((p) => !p.phasedOut).flatMap((p) => (defOf(s, p).statics ?? []).map((st) => ({ st, controller: p.controller })));
  if (statics.some(({ st, controller }) => st.opponentsCastAtSorcerySpeed && controller !== playerId)) return false;
  if (hasInstantTiming(def)) return true;
  // Alchemist's Refuge: "You may cast spells this turn as though they had flash."
  if (s.players[playerId]?.flashTurn === s.turnNumber) return true;
  // Valley Floodcaller: "You may cast noncreature spells as though they had flash."
  if (!def.types.includes('creature') && c.zone !== 'battlefield' && statics.some(({ st, controller }) => st.yourNoncreatureSpellsHaveFlash && controller === playerId)) return true;
  return def.types.includes('creature') && c.owner === playerId && c.zone !== 'battlefield' && statics.some(({ st, controller }) => st.ownCreatureCardsHaveFlash && controller === playerId);
}

/** For a spell, ability or trigger-target action: the effect behind each target slot, in order (for prompts like "choose target Equipment you control"). */
export function targetSlotEffects(s: GameState, action: Action): EffectSpec[] {
  if (action.type === 'CastSpell') {
    const c = s.cards[action.card];
    return c ? choosingEffects(spellEffects(defOf(s, c), action, action.targets?.length)) : [];
  }
  if (action.type === 'ActivateAbility') {
    const c = s.cards[action.card];
    const spec = c ? activatedAbilities(defOf(s, c))[action.ability] : undefined;
    return spec ? choosingEffects(activatedMode(spec, action.mode).effects) : [];
  }
  if (action.type === 'ChooseTargets' && s.pending.kind === 'chooseCopyTargets') {
    const copy = s.pending.copy;
    const item = s.stack.find((x) => x.id === copy);
    return item ? choosingEffects(effectsOf(s, item)) : [];
  }
  if (action.type === 'ChooseTargets') {
    const t = s.triggerQueue[0];
    return t ? choosingEffects(queuedTriggerSpec(s, t).effects) : [];
  }
  return [];
}

/**
 * The split a cast (Magma Opus, Grove's Bounty) or a trigger's targets (Fury) would announce with these targets:
 * the target slots it's divided among, how much, and whether it's counters. Undefined when nothing is divided.
 */
export function actionDivision(s: GameState, action: Action): { slots: number[]; total: number; counters: boolean } | undefined {
  if (action.type === 'CastSpell') {
    const c = s.cards[action.card];
    return c ? divisionOf(spellEffects(defOf(s, c), action, action.targets?.length), action.targets ?? [], action.x) : undefined;
  }
  if (action.type === 'ChooseTargets' && s.pending.kind === 'chooseTargets') {
    const t = s.triggerQueue[0];
    return t ? divisionOf(queuedTriggerSpec(s, t).effects, action.targets, s.cards[t.source]?.xPaid) : undefined;
  }
  return undefined;
}

/** The effects whose targets are chosen, in order. A spell or ability has one target per such effect. */
export function choosingEffects(effects: readonly EffectSpec[] | undefined): EffectSpec[] {
  return (effects ?? []).filter((e) => CHOSEN_TARGET_KINDS.includes(e.target));
}

/** A card's activated abilities, including the ones its equip cost and landcycling stand for. */
/** A modal activated ability ("Choose one —", Umezawa's Jitte) with the chosen mode's effects (rules 602.2b, 601.2b). */
export function activatedMode(spec: ActivatedSpec, mode: number | undefined): ActivatedSpec {
  return spec.modes ? { ...spec, effects: spec.modes[mode ?? -1] ?? [] } : spec;
}

export function activatedAbilities(def: CardDefinition): ActivatedSpec[] {
  const out = [...(def.activated ?? [])];
  if (def.crew !== undefined) out.push({ cost: { crew: def.crew }, effects: [{ effect: 'AnimateVehicle', target: 'This', sameObject: true }] });
  // Station: tap another creature to put charge counters equal to its power on this (X is that power).
  if (def.station) out.push({ cost: { station: true }, sorcerySpeed: true, effects: [{ effect: 'AddCounters', counter: 'charge', amount: { of: 'x' }, target: 'This' }] });
  if (def.equip) {
    out.push({
      cost: { mana: def.equip },
      sorcerySpeed: true,
      equip: true,
      effects: [{ effect: 'Attach', target: 'TargetPermanent', filter: { types: ['creature'], controller: 'You' } }],
    });
  }
  if (def.equipRemoveCounter) {
    out.push({
      cost: { removeCounter: {} },
      sorcerySpeed: true,
      equip: true,
      effects: [{ effect: 'Attach', target: 'TargetPermanent', filter: { types: ['creature'], controller: 'You' } }],
    });
  }
  if (def.equipPayLife !== undefined) {
    out.push({
      cost: { life: def.equipPayLife },
      sorcerySpeed: true,
      equip: true,
      oncePerTurn: true,
      effects: [{ effect: 'Attach', target: 'TargetPermanent', filter: { types: ['creature'], controller: 'You' } }],
    });
  }
  // "Equip legendary creature {3}" (Wrecking Ball Arm).
  if (def.equipLegendary) {
    out.push({
      cost: { mana: def.equipLegendary },
      sorcerySpeed: true,
      equip: true,
      effects: [{ effect: 'Attach', target: 'TargetPermanent', filter: { types: ['creature'], controller: 'You', supertypes: ['Legendary'] } }],
    });
  }
  if (def.landcycling) {
    const { subtype, basic, cost } = def.landcycling;
    out.push({
      cost: { mana: cost, discardThis: true },
      zone: 'hand',
      effects: [
        {
          effect: 'SearchLibraryToHand',
          target: 'You',
          // Typecycling: "search your library for a [type] card, reveal it, put it into your hand" (rule 702.29e).
          revealFound: true,
          filter: basic ? { types: ['land'], supertypes: ['Basic'] } : { subtypes: [subtype!] },
        },
      ],
    });
  }
  if (def.cycling) {
    out.push({
      cost: { mana: def.cycling, discardThis: true },
      zone: 'hand',
      cycling: true,
      // "When you cycle this card, ..." (Shark Typhoon) is its own trigger: see activateAbility.
      effects: [{ effect: 'DrawCards', amount: 1, target: 'You' }],
    });
  }
  if (def.unearth) {
    out.push({
      cost: { mana: def.unearth },
      zone: 'graveyard',
      sorcerySpeed: true,
      effects: [{ effect: 'ReturnToBattlefield', target: 'This', unearth: true }],
    });
  }
  return out;
}

/** What a triggered or activated ability on the stack does. */
export function abilitySpec(s: GameState, item: AbilityItem): TriggerSpec | ActivatedSpec {
  if (item.spec) return withMode(item.spec, item.mode, item.modes);
  if (item.activatedSpec) return item.activatedSpec;
  const def = defOf(s, s.cards[item.source]!);
  return item.from === 'trigger' ? withMode(item.spec ?? def.triggers![item.ability]!, item.mode, item.modes) : activatedAbilities(def)[item.ability]!;
}

/** "Choose one at random": the trigger with the mode that came up as its effects. */
export function withMode(spec: TriggerSpec, mode: number | undefined, modes?: number[]): TriggerSpec {
  if (spec.modes && modes) return { ...spec, effects: [...modes].sort((a, b) => a - b).flatMap((i) => spec.modes![i] ?? []) };
  return spec.randomModes && mode !== undefined ? { ...spec, effects: spec.randomModes[mode] ?? [] } : spec;
}

/** The trigger behind a queued trigger, with its random mode. */
export function queuedTriggerSpec(s: GameState, t: { source: InstanceId; ability: number; mode?: number; modes?: number[]; spec?: TriggerSpec }): TriggerSpec {
  return withMode(t.spec ?? defOf(s, s.cards[t.source]!).triggers![t.ability]!, t.mode, t.modes);
}

/** The trigger behind an ability item, if it is a triggered ability. */
export function triggerSpec(s: GameState, item: AbilityItem): TriggerSpec | undefined {
  return item.from === 'trigger' ? (abilitySpec(s, item) as TriggerSpec) : undefined;
}

/** How a spell is being cast: its mode or modes, and whether for its alternative cost. */
export interface SpellChoice {
  /** "Divided as you choose among any number of targets": one amount per target slot (rule 601.2d). */
  division?: number[];
  /** Morph: cast face down as a 2/2 creature for {3}. */
  faceDown?: boolean;
  /** Select a shared one-spell permission explicitly. Omit to prefer another available permission. */
  castGroup?: string;
  /** Zaffai and the Tempests: cast it from hand free with this permanent's once-each-turn permission. */
  freeCastSource?: InstanceId;
  /** Weftwalking: the first spell "may be cast without paying its mana cost": pay it anyway. */
  payNormally?: boolean;
  adventure?: boolean;
  improvise?: InstanceId[];
  graveyardSource?: InstanceId;
  /** Osteomancer Adept: cast it from your graveyard by foraging, with `costCards` paying the forage. */
  forageCast?: boolean;
  /** Muldrotha: which of the card's unused permanent types this cast uses. */
  permanentType?: string;
  /** How many {B} are paid with 2 life each ({B/P}, K'rrik); unset: only those the mana can't cover. */
  lifeForB?: number;
  /** {W/P}, {U/P}, {R/P}, {G/P}: how many of each color are paid with 2 life each; a color left out: only those the mana can't cover. */
  lifeForPhyrexian?: Partial<Record<PhyrexianColor, number>>;
  /** The land sacrificed for a graveyard permission that needs one (Exploration Broodship). */
  sacrificeLand?: InstanceId;
  /** The value chosen for {X}. */
  x?: number;
  /** Only in legal actions: any X up to this may be chosen, though only some values are listed (ignored when cast). */
  xMax?: number;
  mode?: number;
  modes?: number[];
  alternative?: boolean;
  /** Cards discarded to pay an additional cost. */
  costCards?: InstanceId[];
  /** Convoke: creatures tapped to help pay. */
  convoke?: InstanceId[];
  /** Only in legal actions: every creature that could convoke instead (ignored when cast). */
  convokePool?: InstanceId[];
  /** Convoke: what each creature in `convoke` pays for (unset: the engine assigns them). */
  convokePays?: ConvokePayment[];
  /** Delve: graveyard cards exiled to help pay. */
  delve?: InstanceId[];
  /** Times kicker or multikicker is paid. */
  kicks?: number;
  /** Offspring: its additional cost is paid. */
  offspring?: boolean;
  /** Gift (rule 702.174): "you may promise an opponent a gift as you cast this spell": the opponent it's promised to. */
  gift?: PlayerId;
  /** Escalate: creatures tapped, one per mode beyond the first. */
  tapCreatures?: InstanceId[];
  /** Casualty: the creature sacrificed for it (rule 702.153a). */
  casualty?: InstanceId;
  /** Only in legal actions: every creature that could pay casualty (ignored when cast). */
  casualtyPool?: InstanceId[];
}

/**
 * A spell's effects for the way it's cast: an alternative cost's own effects
 * (overload), the chosen modes in printed order (rule 700.2), or its effects.
 */
export function spellEffects(def: CardDefinition, choice: SpellChoice = {}, targetCount?: number): EffectSpec[] {
  let effects = spellEffectsBase(def, choice);
  // "Any number of target creatures" (Twinflame): one slot for each target chosen, all different objects.
  if (effects.some((e) => e.anyNumberOfTargets)) {
    const fixed = choosingEffects(effects.filter((e) => !e.anyNumberOfTargets)).length;
    const n = Math.max(0, (targetCount ?? fixed) - fixed);
    // Effects marked `perAnyTarget` follow each of those targets (Rabid Attack).
    const followers = (i: number): EffectSpec[] => { const out: EffectSpec[] = []; for (let j = i + 1; j < effects.length && effects[j]!.perAnyTarget; j++) out.push(effects[j]!); return out; };
    effects = effects.flatMap((e, i) => (e.anyNumberOfTargets ? Array.from({ length: n }, () => [{ ...e, anyNumberOfTargets: false, group: e.group ?? 'any' }, ...followers(i)]).flat() : e.perAnyTarget ? [] : [e]));
  }
  if (!effects.some((e) => e.repeatX)) return effects;
  // "Up to X targets": one "up to one" target per X.
  return effects.flatMap((e) => (e.repeatX ? Array.from({ length: choice.x ?? 0 }, () => ({ ...e, repeatX: false, upTo: !e.exactX, group: e.group ?? 'x' })) : [e]));
}

function spellEffectsBase(def: CardDefinition, choice: SpellChoice): EffectSpec[] {
  def = spellDefinition(def, choice.adventure);
  if (choice.alternative && def.alternativeCost?.effects) return def.alternativeCost.effects;
  // Bestow: an Aura spell that targets a creature (rule 702.103b).
  if (choice.alternative && def.alternativeCost?.bestow) return [{ effect: 'Attach', target: 'TargetPermanent', filter: { types: ['creature'] } }];
  // Animate Dead: "Enchant creature card in a graveyard".
  if (def.enchantGraveyardCreature) return [{ effect: 'ChooseTarget', target: 'TargetCardInGraveyard', filter: { types: ['creature'] } }, ...(def.effects ?? [])];
  if (def.modes && def.chooseModes) return [...(choice.modes ?? [])].sort((a, b) => a - b).flatMap((m) => def.modes![m] ?? []);
  if (def.modes) return def.modes[choice.mode ?? 0] ?? [];
  if (def.kickedEffects && (choice.kicks ?? 0) > 0) return def.kickedEffects;
  // "If the gift was promised": its effects, and the targets they need, follow the promise (rule 601.2c).
  if (def.giftEffects && choice.gift) return def.giftEffects;
  if (def.enchant) return [{ effect: 'Attach', target: 'TargetPermanent', filter: def.enchant }, ...(def.effects ?? [])];
  return def.effects ?? [];
}

/** The effects a stack item applies when it resolves. */
/** How a stack item's targets are judged: a trigger's defending player and subject. */
function itemTargetContext(item: StackItem): TargetContext {
  if (item.kind !== 'ability') return item.x !== undefined ? { x: item.x } : {};
  return { ...(item.x !== undefined ? { x: item.x } : {}), ...(item.defender ? { defender: item.defender } : {}), ...(item.subject ? { subject: item.subject } : {}), ...(item.from === 'trigger' ? { triggered: true } : {}), ...(item.amount !== undefined ? { amount: item.amount } : {}) };
}

/** Each target slot's legal choices for a copy on the stack ("you may choose new targets for the copy"). */
export function copyTargetOptions(s: GameState, item: StackItem): Target[][] {
  return choosingEffects(effectsOf(s, item)).map((e) => targetOptions(s, e, item.controller, sourceOf(item), itemTargetContext(item)));
}

/** Asks about new targets for each of these copies that has any (the first now, the rest after). */
function askCopyTargets(s: GameState, r: Resolving, copies: string[], change?: { chooser: PlayerId }): void {
  const queue = copies.filter((id) => {
    const item = s.stack.find((x) => x.id === id);
    // Only when there's another legal choice for some target, or its current target is no longer legal but another is.
    if (!item) return false;
    const current = item.targets ?? [];
    return copyTargetOptions(s, item).some((options, i) => options.length > 1 || (options.length === 1 && JSON.stringify(options[0]) !== JSON.stringify(current[i])));
  });
  if (!queue.length) return;
  r.copyTargetQueue = queue;
  const first = s.stack.find((x) => x.id === queue[0])!;
  // Return the Favor: whoever changes the target chooses it.
  s.pending = { kind: 'chooseCopyTargets', player: change?.chooser ?? first.controller, copy: first.id, source: sourceOf(first), ...(change ? { change: true as const } : {}) };
}

/** The targets a spell or ability changing its target can move to: each combination that differs from its current targets, when there's one (rule 115.7a: otherwise unchanged). */
export function changedTargetsOnly(current: Target[] | undefined, combos: Target[][]): Target[][] {
  const same = (ts: Target[]) => JSON.stringify(ts) === JSON.stringify(current ?? []);
  const different = combos.filter((ts) => !same(ts));
  return different.length ? different : combos.filter(same);
}

/** A copy of a spell on the stack, controlled by `copier` (rule 707.10); its stack id. */
function copySpellFor(ctx: Ctx, original: SpellItem, copier: PlayerId, copyHasteSacrifice?: boolean): string {
  const s = ctx.s;
  const from = s.cards[original.card]!;
  const id = `${original.card}c${(s.nextCopyId = (s.nextCopyId ?? 0) + 1)}`;
  s.cards[id] = { ...structuredClone(from), id, owner: copier, controller: copier, spellCopy: true, zone: 'stack', zoneChanges: 0, ...(copyHasteSacrifice ? { copyHasteSacrifice: true } : {}) };
  const copy = { ...structuredClone(original), id: `${original.id}c${s.nextCopyId}`, card: id, controller: copier, manaSpent: 0 };
  delete copy.flashback;
  s.stack.push(copy);
  ctx.ev.push({ type: 'SpellCopied', card: id, original: original.card, player: copier, defId: from.defId });
  return copy.id;
}

/** Copies of the targeted abilities on the stack, `amount` of each, controlled by `controller` (rule 707.10); their stack ids. */
function copyAbilities(s: GameState, targets: Target[], amount: number, controller: PlayerId): string[] {
  const copies: string[] = [];
  for (const t of targets) {
    if (t.kind !== 'ability') continue;
    const original = s.stack.find((x): x is AbilityItem => x.kind === 'ability' && x.id === t.ability);
    if (!original || original.activatedSpec?.cantBeCopied) continue;
    for (let i = 0; i < amount; i++) {
      const copy = { ...structuredClone(original), id: newId(s, 's'), controller };
      s.stack.push(copy);
      copies.push(copy.id);
    }
  }
  return copies;
}

/** The copy's targets: the same ones, or new legal ones. */
export function chooseCopyTargets(ctx: Ctx, playerId: PlayerId, targets: Target[]): void {
  const s = ctx.s, pending = s.pending;
  if (pending.kind !== 'chooseCopyTargets' || pending.player !== playerId || !s.resolving) reject('You are not choosing targets for a copy right now.');
  const r = s.resolving;
  const item = s.stack.find((x) => x.id === pending.copy);
  if (item) {
    checkTargets(s, effectsOf(s, item), targets, item.controller, sourceOf(item), itemTargetContext(item));
    // "Change the target": to another one, when another is legal.
    if (pending.change && JSON.stringify(targets) === JSON.stringify(item.targets ?? []) && copyTargetOptions(s, item).some((options, i) => options.some((o) => JSON.stringify(o) !== JSON.stringify((item.targets ?? [])[i])))) reject('Choose a different target.');
    item.targets = targets;
    item.targetObjects = targets.map((t) => (t.kind === 'card' ? (s.cards[t.card]?.zoneChanges ?? 0) : null));
  }
  const rest = (r.copyTargetQueue ?? []).filter((id) => id !== pending.copy && s.stack.some((x) => x.id === id));
  s.pending = { kind: 'priority', player: playerId, passes: 0 };
  if (rest.length) {
    r.copyTargetQueue = rest;
    const next = s.stack.find((x) => x.id === rest[0])!;
    s.pending = { kind: 'chooseCopyTargets', player: pending.change ? pending.player : next.controller, copy: next.id, source: sourceOf(next), ...(pending.change ? { change: true as const } : {}) };
    return;
  }
  delete r.copyTargetQueue;
  continueResolving(ctx);
}

/**
 * Gift (rule 702.174): the opponent the gift was promised to, for a spell, or for the permanent whose ability this
 * is (as it last existed, if it has left the battlefield: rule 603.10).
 */
function giftRecipient(s: GameState, item: StackItem): PlayerId | undefined {
  if (item.kind === 'spell') return item.gift;
  const src = s.cards[item.source];
  return src && src.zone === 'battlefield' && (item.sourceObject ?? 0) === (src.zoneChanges ?? 0) ? src.giftTo : item.lastSourceGiftTo;
}

export function effectsOf(s: GameState, item: StackItem): EffectSpec[] {
  if (item.kind === 'ability') {
    const spec = abilitySpec(s, item);
    // "Sacrifice it unless you pay": declined, its other effects happen instead.
    if (item.accepted === false && item.from === 'trigger' && (spec as TriggerSpec).ifDeclined) return (spec as TriggerSpec).ifDeclined!;
    const cost = item.from === 'trigger' ? (spec as TriggerSpec).cost : undefined;
    const paid: EffectSpec[] = [
      ...(cost?.discard ? [{ effect: 'Discard', target: 'You', amount: cost.discard, paidAsCost: true } as EffectSpec] : []),
      ...(cost?.exileGraveyard ? [{ effect: 'ExileFromYourGraveyard', target: 'You', amount: cost.exileGraveyard } as EffectSpec] : []),
    ];
    return paid.length ? [...paid, ...spec.effects] : spec.effects;
  }
  const def = defOf(s, s.cards[item.card]!);
  const effects = spellEffects(def, item, item.targets?.length);
  // Gift on an instant or sorcery: the opponent gets it as the spell resolves, before its other effects (rule 702.174).
  if (item.gift && def.gift && !isPermanentCard(def)) return [{ effect: 'GiveGift', target: 'You' }, ...effects];
  return effects;
}

/** What a choice of modes uses up of `chooseModes.max`: its {P} total for a Season (rule 700.2h), else how many modes. */
export function modeSpend(def: CardDefinition, modes: readonly number[]): number {
  const paws = def.chooseModes?.pawprints;
  return paws ? modes.reduce((n, m) => n + (paws[m] ?? 0), 0) : modes.length;
}

/** The most modes a player may choose for a spell: more if they control a commander (Akroma's Will). */
export function maxModes(def: CardDefinition, s?: GameState, playerId?: PlayerId): number {
  const choose = def.chooseModes!;
  if (choose.maxWithCommander !== undefined && s && playerId && battlefield(s).some((c) => c.controller === playerId && c.isCommander && !c.phasedOut)) return choose.maxWithCommander;
  return choose.max;
}

/**
 * Zaffai and the Tempests: the permanents that let `playerId` cast this card from
 * their hand without paying its mana cost right now (during their own turn, once
 * each turn per permanent).
 */
export function freeCastSources(s: GameState, playerId: PlayerId, c: CardInstance): InstanceId[] {
  if (c.zone !== 'hand' || c.owner !== playerId || s.activePlayer !== playerId || c.faceDown) return [];
  return battlefield(s)
    .filter((src) => src.controller === playerId && !src.phasedOut && src.freeCastTurn !== s.turnNumber)
    .filter((src) => (defOf(s, src).statics ?? []).some((st) => st.freeCastFromHandOncePerTurn && matchesObject(s, st.freeCastFromHandOncePerTurn, c, { controller: playerId, source: src.id })))
    .map((src) => src.id);
}

/** Ad Nauseam: reveal the top card, put it into your hand, and lose life equal to its mana value. */
function revealTopLoseLife(ctx: Ctx, playerId: PlayerId, source: InstanceId): void {
  const s = ctx.s;
  const top = player(s, playerId).library[0];
  if (!top) return;
  ctx.ev.push({ type: 'CardRevealed', player: playerId, card: top, defId: s.cards[top]!.defId });
  moveCard(ctx, top, 'hand');
  const lose = objectManaValue(s, s.cards[top]!);
  if (lose > 0) changeLife(ctx, playerId, -lose);
  void source;
}

/** Problems with a choice of modes, or null if it's fine. */
export function modeProblem(def: CardDefinition, choice: SpellChoice, s?: GameState, playerId?: PlayerId): string | null {
  if (!def.modes) return null;
  if (def.chooseModes) {
    const modes = choice.modes ?? [];
    const { min } = def.chooseModes;
    const max = maxModes(def, s, playerId);
    if ((!def.chooseModes.repeat && new Set(modes).size !== modes.length) || modes.some((m) => !def.modes![m])) return `Choose different modes for ${def.name}.`;
    if (def.chooseModes.pawprints) {
      if (modes.length < min || modeSpend(def, modes) > max) return `Choose up to ${max} {P} worth of modes for ${def.name}.`;
      return null;
    }
    if (modes.length < min || modes.length > max) {
      return min === max ? `Choose ${min} modes for ${def.name}.` : `Choose ${min} to ${max} modes for ${def.name}.`;
    }
    return null;
  }
  return choice.mode === undefined || !def.modes[choice.mode] ? `Choose a mode for ${def.name}.` : null;
}

/** Why a player can't use a card's alternative cost right now, or null if they can. */
/**
 * Rule 303.4f: an Aura put onto the battlefield without being cast — its controller-to-be chooses
 * what it enchants (not targeted). The permanents it could legally enchant; none means it stays where it is.
 */
export function auraHosts(s: GameState, auraId: InstanceId, controller: PlayerId): InstanceId[] {
  const aura = s.cards[auraId]!;
  const as = { ...aura, controller };
  const permanents = battlefield(s).filter((h) => !h.phasedOut && canAttach(s, as, h)).map((h) => h.id);
  // Animate Dead: "Enchant creature card in a graveyard" (any graveyard; not one entering at the same time).
  const inGraveyards = defOf(s, aura).enchantGraveyardCreature
    ? alivePlayers(s).flatMap((pid) => player(s, pid).graveyard).filter((id) => id !== auraId && canAttach(s, as, s.cards[id]))
    : [];
  return [...permanents, ...inGraveyards];
}

function isAuraCard(s: GameState, id: InstanceId): boolean {
  return !!defOf(s, s.cards[id]!).subtypes?.includes('Aura');
}

/**
 * Rule 303.4f for an Aura about to be put onto the battlefield without being cast: what it could enchant, chosen once
 * it's there (`queueAuraHost`). Undefined: not an Aura. Empty: it can't enchant anything, so it stays where it is.
 */
function auraEntryHosts(s: GameState, id: InstanceId, controller: PlayerId): InstanceId[] | undefined {
  return isAuraCard(s, id) ? auraHosts(s, id, controller) : undefined;
}

function queueAuraHost(r: Resolving, player: PlayerId, aura: InstanceId, hosts: InstanceId[]): void {
  r.choiceQueue = [{ player, purpose: 'auraHost', cards: hosts, min: 1, max: 1, attachCard: aura }, ...(r.choiceQueue ?? [])];
}

/** Flow State: an instant card and a sorcery card in this player's graveyard. */
function instantAndSorceryInGraveyard(s: GameState, playerId: PlayerId): boolean {
  const types = player(s, playerId).graveyard.map((id) => defOf(s, s.cards[id]!).types);
  return types.some((t) => t.includes('instant')) && types.some((t) => t.includes('sorcery'));
}

/** War Room: the number of colors in the color identity of the commanders this player owns. */
export function commanderColorCount(s: GameState, playerId: PlayerId): number {
  const colors = new Set<string>();
  for (const x of Object.values(s.cards)) if (x.isCommander && x.owner === playerId) for (const color of defOf(s, x).colorIdentity ?? []) colors.add(color);
  return colors.size;
}

export function alternativeCostProblem(s: GameState, def: CardDefinition, playerId: PlayerId, cardId?: InstanceId): string | null {
  const alt = def.alternativeCost;
  if (!alt) return `${def.name} has no alternative cost.`;
  if (alt.onlyFromGraveyard && (!cardId || s.cards[cardId]?.zone !== 'graveyard')) return `${def.name} can be cast this way only from your graveyard.`;
  const meets = (c: CardInstance) => c.controller === playerId && matchesObject(s, alt.ifControls, c, { controller: playerId });
  if (alt.ifControls && !battlefield(s).some(meets)) {
    return `You don't meet the condition for ${def.name}'s alternative cost.`;
  }
  if (alt.life !== undefined && s.players[playerId]!.life < alt.life) return "You don't have enough life to pay.";
  if (alt.ifOpponentLostLife && !s.turnOrder.some((pid) => pid !== playerId && (s.players[pid]!.lifeLostThisTurn ?? 0) > 0)) return 'No opponent has lost life this turn (spectacle).';
  if (alt.exileFromHand && exileFromHandChoices(s, def, playerId, cardId).length === 0) return `You have no card in hand to exile for ${def.name}.`;
  if (alt.returnToHand && returnToHandChoices(s, def, playerId).length === 0) return `You control nothing to return to your hand for ${def.name}.`;
  // Warp works only from your hand (from exile, the card is cast for its mana cost).
  if (alt.warp && cardId && s.cards[cardId]?.zone !== 'hand' && !(alt.fromGraveyard && s.cards[cardId]?.zone === 'graveyard')) return `${def.name} can be cast for its warp cost only from your hand.`;
  return null;
}

/** Daze: the permanents you control that can be returned to their owner's hand to pay its alternative cost. */
export function returnToHandChoices(s: GameState, def: CardDefinition, playerId: PlayerId): InstanceId[] {
  const filter = def.alternativeCost?.returnToHand;
  if (!filter) return [];
  return battlefield(s).filter((c) => c.controller === playerId && !c.phasedOut && matchesObject(s, filter, c, { controller: playerId })).map((c) => c.id);
}

/** The other cards in hand that can be exiled to pay an "exile a [color] card from your hand" cost. */
export function exileFromHandChoices(s: GameState, def: CardDefinition, playerId: PlayerId, cardId?: InstanceId): InstanceId[] {
  const filter = def.alternativeCost?.exileFromHand;
  if (!filter) return [];
  return player(s, playerId).hand.filter((id) => id !== cardId && matchesObject(s, filter, s.cards[id]!, { controller: playerId }));
}

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

/** Whether `t` is a legal choice for one chosen target of `effect`. */
/** For triggered abilities: the player attacked or damaged ("artifact that player controls"). */
export interface TargetContext {
  defender?: PlayerId;
  /** For a triggered ability. */
  triggered?: boolean;
  /** For a triggered ability: the object the event happened to (the spell that was cast). */
  subject?: InstanceId;
  /** The X chosen for the spell or ability ("each with mana value X or less": Dance of the Manse). */
  x?: number;
  /** For a triggered ability: the event's amount (combat damage dealt). */
  amount?: number;
}

export function isLegalTarget(
  s: GameState,
  effect: EffectSpec,
  t: Target,
  controller: PlayerId,
  source?: InstanceId,
  context: TargetContext = {},
): boolean {
  if (t.kind === 'none') return !!effect.upTo;
  const kind = effect.target;
  if (t.kind === 'player') {
    const p = s.players[t.player];
    if (!p || p.eliminated) return false;
    // Protection from each of their opponents: those opponents can't target them.
    if (t.player !== controller && playerProtectedFromOpponents(s, t.player)) return false;
    // Teferi's Reproach: protection from everything; nothing can target them.
    if (p.shielded) return false;
    // Serra's Emissary: protection from the chosen card type.
    if (source && s.cards[source] && protectedFromType(s, t.player, s.cards[source]!)) return false;
    // Veil of Summer: hexproof from blue and from black.
    if (source && hexproofFromColorsOf(s, t.player, controller, source)) return false;
    // Dawn's Truce: "You ... gain hexproof until end of turn."
    if (p.hexproofTurn === s.turnNumber && t.player !== controller) return false;
    if (kind === 'TargetOpponent') return t.player !== controller;
    return kind === 'AnyTarget' || kind === 'TargetPlayer';
  }
  if (t.kind === 'ability') {
    const ability = s.stack.find((item) => item.kind === 'ability' && item.id === t.ability);
    if (!ability || (kind !== 'TargetAbility' && kind !== 'TargetSpellOrAbility')) return false;
    // Gogo: "target activated or triggered ability you control"; its own ability can't be copied.
    if (effect.filter?.controller === 'You' && ability.controller !== controller) return false;
    if (effect.filter?.other && (ability as AbilityItem).source === source) return false;
    // "This ability can't be copied" (another Gogo's).
    if (effect.effect === 'CopyAbility' && (ability as AbilityItem).activatedSpec?.cantBeCopied) return false;
    if (effect.filter?.singleTarget && !hasSingleTarget(ability)) return false;
    return true;
  }
  const c = s.cards[t.card];
  if (!c) return false;
  const viewpoint = {
    controller,
    ...(source ? { source } : {}),
    ...(context.defender ? { defender: context.defender } : {}),
    ...(context.subject ? { subject: context.subject } : {}),
    ...(context.x !== undefined ? { x: context.x } : {}),
    ...(context.amount !== undefined ? { amount: context.amount } : {}),
  };
  if (kind === 'TargetSpellPermanentOrGraveyardCard') {
    if (c.zone === 'graveyard') return !effect.spellOrPermanent && !s.players[c.owner]!.eliminated;
    if (c.zone === 'stack') return c.id !== source && s.stack.some((i) => i.kind === 'spell' && i.card === c.id);
    if (effect.spellOrPermanent) return isLegalTarget(s, { ...effect, target: 'TargetPermanent' }, t, controller, source, context);
    return !defOf(s, c).types.includes('land') && isLegalTarget(s, { ...effect, target: 'TargetPermanent' }, t, controller, source, context);
  }
  if (kind === 'TargetSpell' || kind === 'TargetSpellOrAbility') {
    // A spell on the stack (not the spell or ability doing the targeting).
    const spell = s.stack.find((i) => i.kind === 'spell' && i.card === c.id);
    if (spell && effect.filter?.singleTarget && !hasSingleTarget(spell)) return false;
    return !!spell && c.id !== source && matchesObject(s, effect.filter, c, viewpoint, spell.controller);
  }
  // Espers to Magicite: "target creature card exiled this way", still the same object in exile.
  if (kind === 'TargetCardExiledThisWay') return c.zone === 'exile' && !!effect.exiledThisWay?.some((x) => x.card === c.id && x.object === (c.zoneChanges ?? 0)) && matchesObject(s, effect.filter, c, viewpoint);
  if (kind === 'TargetExiledCardWithWarp') return c.zone === 'exile' && !!defOf(s, c).alternativeCost?.warp && c.foretoldTurn === undefined && !c.linkedExile;
  if (kind === 'TargetCardExiledWithSource') {
    const src = source ? s.cards[source] : undefined;
    return c.zone === 'exile' && !!src && c.exiledWith?.source === src.id && c.exiledWith.sourceObject === (src.zoneChanges ?? 0) && matchesObject(s, effect.filter, c, viewpoint);
  }
  if (kind === 'TargetCardInGraveyard' && c.zone === 'exile' && effect.alsoExiledFlashback) {
    // "... or exiled card with flashback you own" (face up).
    return c.owner === controller && !!defOf(s, c).flashback && !c.linkedExile && c.foretoldTurn === undefined;
  }
  if (kind === 'TargetCardInGraveyard') {
    // A player who left the game took their cards with them (rule 800.4a).
    return c.zone === 'graveyard' && !s.players[c.owner]!.eliminated && matchesObject(s, effect.filter, c, viewpoint);
  }
  if (c.zone !== 'battlefield' || c.phasedOut) return false;
  // Shroud: nobody can target it. Hexproof: its controller's opponents can't (rules 702.11, 702.18).
  if (hasKeyword(s, c, 'Shroud')) return false;
  if (hasKeyword(s, c, 'Hexproof') && c.controller !== controller) return false;
  if (source && hexproofFromColorsOf(s, c.controller, controller, source, c.id)) return false;
  // Protection: not the target of anything of that color (rule 702.16b).
  if (source && protectedFrom(s, c, s.cards[source])) return false;
  if (kind === 'TargetPermanent') return matchesObject(s, effect.filter, c, viewpoint);
  // "Any target": a creature, player or planeswalker (rule 115.4).
  if (kind === 'AnyTarget' && !isCreatureOnBattlefield(s, c) && hasType(s, c, 'planeswalker')) return matchesObject(s, effect.filter, c, viewpoint);
  if (!isCreatureOnBattlefield(s, c)) return false;
  if (kind === 'AnyTarget' || kind === 'TargetCreature') return matchesObject(s, effect.filter, c, viewpoint);
  if (kind === 'OpponentCreature') return c.controller !== controller;
  return false;
}

/** Veil of Summer: the player (or that permanent of theirs) has hexproof from the source's colors, and the source is an opponent's. */
function hexproofFromColorsOf(s: GameState, owner: PlayerId, controller: PlayerId, source: InstanceId, card?: InstanceId): boolean {
  const h = s.players[owner]?.hexproofFromColors;
  if (!h || h.turn !== s.turnNumber || owner === controller || (card && !h.cards.includes(card))) return false;
  const src = s.cards[source];
  return !!src && colorsOf(defOf(s, src)).some((color) => h.colors.includes(color));
}

/** Codie, Vociferous Codex: "You can't cast permanent spells." */
export function cantCastPermanentSpells(s: GameState, playerId: PlayerId): boolean {
  return battlefield(s).some((c) => c.controller === playerId && !c.phasedOut && !!defOf(s, c).statics?.some((st) => st.youCantCastPermanentSpells));
}

/** "Before the combat damage step" of this turn (Berserk). */
export function beforeCombatDamage(s: GameState): boolean {
  return ['untap', 'upkeep', 'draw', 'main1', 'beginCombat', 'declareAttackers', 'declareBlockers'].includes(s.step);
}

/** A spell or ability with exactly one target (Return the Favor's "with a single target"). */
function hasSingleTarget(item: StackItem): boolean {
  return (item.targets ?? []).filter((t) => t.kind !== 'none').length === 1;
}

/** Every legal choice for one chosen target: living players, then permanents, then graveyard cards. */
export function targetOptions(
  s: GameState,
  effect: EffectSpec,
  controller: PlayerId,
  source?: InstanceId,
  context: TargetContext = {},
): Target[] {
  const all: Target[] = alivePlayers(s).map((p) => ({ kind: 'player', player: p }));
  for (const c of battlefield(s)) all.push({ kind: 'card', card: c.id });
  if (effect.target === 'TargetCardInGraveyard' || effect.target === 'TargetSpellPermanentOrGraveyardCard') {
    for (const pid of s.turnOrder) for (const id of s.players[pid]!.graveyard) all.push({ kind: 'card', card: id });
  }
  if (effect.target === 'TargetCardExiledWithSource' || effect.target === 'TargetExiledCardWithWarp') {
    for (const pid of s.turnOrder) for (const id of s.players[pid]!.exile) all.push({ kind: 'card', card: id });
  }
  if (effect.target === 'TargetCardExiledThisWay') for (const { card } of effect.exiledThisWay ?? []) all.push({ kind: 'card', card });
  if (effect.target === 'TargetCardInGraveyard' && effect.alsoExiledFlashback) {
    for (const id of s.players[controller]!.exile) all.push({ kind: 'card', card: id });
  }
  if (effect.target === 'TargetSpell' || effect.target === 'TargetSpellOrAbility' || effect.target === 'TargetSpellPermanentOrGraveyardCard') {
    for (const item of s.stack) if (item.kind === 'spell') all.push({ kind: 'card', card: item.card });
  }
  if (effect.target === 'TargetAbility' || effect.target === 'TargetSpellOrAbility') {
    for (const item of s.stack) if (item.kind === 'ability') all.push({ kind: 'ability', ability: item.id });
  }
  // "Up to one": leaving it out is a choice too.
  if (effect.upTo) all.push({ kind: 'none' });
  return all.filter((t) => isLegalTarget(s, effect, t, controller, source, context));
}

/** Checks a list of chosen targets against the effects that need them. */
export function checkTargets(
  s: GameState,
  effects: readonly EffectSpec[],
  targets: Target[],
  controller: PlayerId,
  source?: InstanceId,
  context: TargetContext = {},
): void {
  const needs = choosingEffects(effects);
  const grouped = groupProblem(s, needs, targets);
  if (grouped) reject(grouped);
  if (targets.length !== needs.length) reject(`This needs ${needs.length} target(s).`);
  needs.forEach((effect, i) => {
    if (!isLegalTarget(s, effect, targets[i]!, controller, source, context)) reject(`Target ${i + 1} is not legal.`);
  });
}

/**
 * Targets from one "up to N targets" phrase (the same `group`) must be
 * different objects, and with `groupOwnersDiffer` belong to different players.
 */
export function groupProblem(s: GameState, needs: readonly EffectSpec[], targets: readonly Target[]): string | null {
  const seen = new Map<string, { cards: Set<string>; owners: Set<string> }>();
  const groupPlayers = new Map<string, string>();
  for (let i = 0; i < needs.length; i++) {
    const group = needs[i]!.group;
    const t = targets[i];
    // Quandrix Command: the player chosen for the phrase, whose graveyard the cards must come from.
    if (group && t?.kind === 'player') {
      // "Any number of target players": each player once.
      const key = `${group}#players`;
      const g = seen.get(key) ?? { cards: new Set(), owners: new Set() };
      if (g.cards.has(t.player)) return 'Choose different targets.';
      g.cards.add(t.player);
      seen.set(key, g);
      groupPlayers.set(group, t.player);
    }
    if (!group || t?.kind !== 'card') continue;
    if (needs[i]!.groupOwnerIsTargetPlayer && groupPlayers.has(group) && s.cards[t.card]?.owner !== groupPlayers.get(group)) return "Choose cards from that player's graveyard.";
    const g = seen.get(group) ?? { cards: new Set(), owners: new Set() };
    if (g.cards.has(t.card)) return 'Choose different targets.';
    // A permanent's controller ("target permanent that player controls"), a card's owner elsewhere.
    const obj = s.cards[t.card];
    const owner = (obj?.zone === 'battlefield' ? obj.controller : obj?.owner) ?? '';
    if (needs[i]!.groupOwnersDiffer && g.owners.has(owner)) return 'Choose targets belonging to different players.';
    if (needs[i]!.groupSameOwner && g.owners.size > 0 && !g.owners.has(owner)) return 'Choose targets from a single graveyard.';
    g.cards.add(t.card);
    g.owners.add(owner);
    seen.set(group, g);
  }
  // "Any number of target creature cards with total mana value 6 or less" (Phoenix, Warden of Fire; Scout for Survivors).
  const totals = new Map<string, { at: number; most: number }>();
  for (let i = 0; i < needs.length; i++) {
    const { group, groupManaValueAtMost: most } = needs[i]!;
    const t = targets[i];
    if (!group || most === undefined || t?.kind !== 'card' || !s.cards[t.card]) continue;
    const g = totals.get(group) ?? { at: 0, most };
    g.at += objectManaValue(s, s.cards[t.card]!);
    if (g.at > g.most) return `Those targets’ total mana value is more than ${g.most}.`;
    totals.set(group, g);
  }
  return null;
}

/** A stack item's trigger context. */
function contextOf(item: StackItem): TargetContext {
  if (item.kind !== 'ability') return item.x !== undefined ? { x: item.x } : {};
  return {
    ...(item.x !== undefined ? { x: item.x } : {}),
    ...(item.defender ? { defender: item.defender } : {}),
    ...(item.from === 'trigger' ? { triggered: true } : {}),
    ...(item.subject ? { subject: item.subject } : {}),
    ...(item.amount !== undefined ? { amount: item.amount } : {}),
  };
}

function sourceOf(item: StackItem): InstanceId {
  return item.kind === 'ability' ? item.source : item.card;
}

function sameTargetObject(s: GameState, item: StackItem, index: number): boolean {
  const t = item.targets[index];
  return !item.targetObjects || t?.kind !== 'card' || (s.cards[t.card]?.zoneChanges ?? 0) === item.targetObjects[index];
}

/** A spell or ability whose targets have all become illegal doesn't resolve (rule 608.2b). */
function allTargetsIllegal(s: GameState, item: StackItem): boolean {
  const needs = choosingEffects(effectsOf(s, item));
  return (
    needs.some((_, i) => item.targets[i]?.kind !== 'none') &&
    needs.every((e, i) => item.targets[i]?.kind === 'none' || !sameTargetObject(s, item, i) || !isLegalTarget(s, e, item.targets[i]!, item.controller, sourceOf(item), contextOf(item)))
  );
}

// ---------------------------------------------------------------------------
// Mana
// ---------------------------------------------------------------------------

/** What a payment is for, which decides whether restricted mana can pay it. */
/**
 * Kinnan, Bonder Prodigy: "Whenever you tap a nonland permanent for mana, add
 * one mana of any type that permanent produced" (a triggered mana ability,
 * rule 605.1b, so it resolves at once). The engine adds the same type.
 */
function kinnanBonus(ctx: Ctx, playerId: PlayerId, tapped: CardInstance, mana: ManaType, restricted?: 'equipment' | 'noncreatureSpell' | 'artifact'): void {
  const s = ctx.s;
  if (defOf(s, tapped).types.includes('land')) return;
  const kinnans = battlefield(s).filter((x) => x.controller === playerId && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.extraManaFromNonlandTaps)).length;
  for (let i = 0; i < kinnans; i++) addMana(ctx, playerId, mana, tapped.id, restricted);
}

export interface ManaUse {
  /** An Equipment spell or an equip ability. */
  equipment?: boolean;
  /** A noncreature spell being cast. */
  noncreatureSpell?: boolean;
  /** An artifact spell, or an ability of an artifact source. */
  artifact?: boolean;
  /** The other restricted pools that can pay for this. */
  restricted?: ManaRestriction[];
  /** Casting a commander: Opal Palace's mana is spent first, as its controller would. */
  forCommander?: boolean;
  /** Filled with how much of Opal Palace's mana was spent. */
  opalSpent?: number;
  /** Filled with the mana of each type that was spent (converge). */
  spentOut?: Partial<Record<ManaType, number>>;
  /** How many {B} to pay with 2 life each ({B/P}, K'rrik), as the player chose; unset: only what mana can't cover. */
  lifeForB?: number;
  /** {W/P}, {U/P}, {R/P}, {G/P}: how many of each color to pay with 2 life each, as the player chose (rule 107.4f); a color left out: only what mana can't cover. */
  lifeForPhyrexian?: Partial<Record<PhyrexianColor, number>>;
  /** Floating mana the player keeps instead of spending on this cost (the action's `keepMana`, rule 601.2h). */
  keep?: Partial<ManaPool>;
}

function poolFor(s: GameState, playerId: PlayerId, use: ManaUse) {
  const p = s.players[playerId]!;
  const pool = { ...p.manaPool };
  if (use.equipment) for (const t of MANA_TYPES) pool[t] += p.equipmentMana[t];
  if (use.noncreatureSpell) for (const t of MANA_TYPES) pool[t] += p.noncreatureSpellMana[t];
  if (use.artifact && p.artifactMana) for (const t of MANA_TYPES) pool[t] += p.artifactMana[t];
  for (const kind of use.restricted ?? []) if (p.restrictedMana?.[kind]) for (const t of MANA_TYPES) pool[t] += p.restrictedMana[kind]![t];
  // What the player keeps floating can't pay this.
  if (use.keep) for (const t of MANA_TYPES) pool[t] = Math.max(0, pool[t] - (use.keep[t] ?? 0));
  return pool;
}

/**
 * Pays a cost from the player's mana pool, or rejects the action. Restricted
 * mana that can pay for this (`use`) is spent first. Returns how much mana
 * was spent.
 */
/**
 * Paying {B} with 2 life instead: {B/P} symbols, or every {B} with K'rrik.
 * Mana is used when it's there; only the {B} the pool can't cover are paid
 * with life. Returns the cost left for mana and the life to pay, or null.
 */
/** How many of a cost's {B} could be paid with life ({B/P} symbols, or all of them with K'rrik). */
export function lifePayableBlack(s: GameState, playerId: PlayerId, cost: ManaCost): number {
  const krrik = battlefield(s).some((c) => c.controller === playerId && !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.payLifeForBlack));
  return Math.min(cost.B ?? 0, (cost.phyrexianB ?? 0) + (krrik ? (cost.B ?? 0) : 0));
}

/**
 * {W/P}, {U/P}, {R/P}, {G/P}: each symbol is paid with its mana or 2 life
 * (rule 107.4f). Where the player chose how many of a color to pay with life
 * (`chosen`), exactly that many are; for the other colors, the cheapest way to
 * pay with what the pool has, 2 life for each symbol the mana can't cover
 * (rule 119.4: only with that much life). Null if no way works.
 */
function payPhyrexian(s: GameState, playerId: PlayerId, pool: ManaPool, cost: ManaCost, lifeSoFar: number, chosen: Partial<Record<PhyrexianColor, number>> = {}): { cost: ManaCost; life: number } | null {
  for (const [color, k] of Object.entries(chosen) as [PhyrexianColor, number | undefined][]) {
    if (k === undefined) continue;
    if (!PHYREXIAN_COLORS.includes(color) || !Number.isInteger(k) || k < 0 || k > (cost.phyrexian?.[color] ?? 0)) return null;
  }
  const colors = (Object.entries(cost.phyrexian ?? {}) as [PhyrexianColor, number][]).filter(([, n]) => n > 0);
  let best: { cost: ManaCost; life: number } | null = null;
  const tryFrom = (i: number, current: ManaCost, life: number) => {
    if (best && life >= best.life) return;
    if (i === colors.length) {
      if (s.players[playerId]!.life >= lifeSoFar + life && planPayment(pool, current)) best = { cost: current, life };
      return;
    }
    const [color, n] = colors[i]!;
    const fixed = chosen[color];
    for (let k = fixed ?? 0; k <= (fixed ?? n); k++) tryFrom(i + 1, { ...current, [color]: (current[color] ?? 0) - k }, life + 2 * k);
  };
  tryFrom(0, cost, 0);
  return best;
}

function lifeForBlack(s: GameState, playerId: PlayerId, cost: ManaCost, use: ManaUse): { cost: ManaCost; life: number } | null {
  const pool = poolFor(s, playerId, use);
  // Pays the rest of the cost, other colors' Phyrexian symbols with life only where the pool falls short.
  const fit = (c: ManaCost, life: number) => {
    const r = payPhyrexian(s, playerId, pool, c, life, use.lifeForPhyrexian);
    return r ? { cost: r.cost, life: life + r.life } : null;
  };
  const able = lifePayableBlack(s, playerId, cost);
  if (use.lifeForB !== undefined) {
    const k = use.lifeForB;
    if (!Number.isInteger(k) || k < 0 || k > able || s.players[playerId]!.life < 2 * k) return null;
    return fit({ ...cost, B: (cost.B ?? 0) - k }, 2 * k);
  }
  const plain = fit(cost, 0);
  if (plain) return plain;
  for (let k = 1; k <= able; k++) {
    if (s.players[playerId]!.life < 2 * k) break;
    const paid = fit({ ...cost, B: (cost.B ?? 0) - k }, 2 * k);
    if (paid) return paid;
  }
  return null;
}

export function payMana(ctx: Ctx, playerId: PlayerId, cost: ManaCost, use: ManaUse = {}, spentScryMana?: CreatureScryMana[]): number {
  const p = player(ctx.s, playerId);
  // The player chooses which mana pays (rule 601.2h): mana they keep floating isn't spent; the rest pays,
  // colorless first, then W, U, B, R and G for generic mana.
  if (ctx.keepMana && playerId === ctx.keepManaPlayer) {
    const all = poolFor(ctx.s, playerId, { ...use, keep: {} });
    for (const t of MANA_TYPES) if ((ctx.keepMana[t] ?? 0) > all[t]) reject(`You don't have ${ctx.keepMana[t]} {${t}} to keep.`);
    use.keep = ctx.keepMana;
  }
  const withLife = lifeForBlack(ctx.s, playerId, cost, use);
  if (use.lifeForB && !withLife) reject("You can't pay life for that many {B} here.");
  if (Object.values(use.lifeForPhyrexian ?? {}).some((k) => k !== 0) && !withLife) reject("You can't pay life for that many Phyrexian mana symbols here.");
  if (withLife && withLife.life > 0) {
    changeLife(ctx, playerId, -withLife.life);
    cost = withLife.cost;
  }
  const spent = planPayment(poolFor(ctx.s, playerId, use), cost);
  if (!spent) reject(use.keep && Object.values(use.keep).some((n) => (n ?? 0) > 0) ? 'The mana you aren’t keeping doesn’t pay that cost.' : 'Not enough mana in your mana pool.');
  for (const t of MANA_TYPES) {
    let n = spent[t] ?? 0;
    for (const [allowed, pool] of [[use.equipment, p.equipmentMana], [use.noncreatureSpell, p.noncreatureSpellMana], [use.artifact, p.artifactMana ?? emptyManaPool()], ...(use.restricted ?? []).map((kind) => [true, p.restrictedMana?.[kind] ?? emptyManaPool()] as const)] as const) {
      if (!allowed) continue;
      const restricted = Math.min(n, pool[t]);
      pool[t] -= restricted;
      n -= restricted;
    }
    // The existing automatic payment planner chooses mana types. Within one
    // type, use rider-bearing mana first and remove each rider exactly once.
    if (n > 0 && p.creatureScryMana?.length) {
      const used = p.creatureScryMana.filter(unit => unit.mana === t).slice(0, n);
      if (used.length) {
        spentScryMana?.push(...used);
        const consumed = new Set(used);
        p.creatureScryMana = p.creatureScryMana.filter(unit => !consumed.has(unit));
      }
    }
    // Opal Palace's mana: a commander takes it first; anything else takes other mana first.
    const opal = p.opalMana?.[t] ?? 0;
    if (opal > 0 && n > 0) {
      const used = use.forCommander ? Math.min(n, opal) : Math.max(0, n - (p.manaPool[t] - opal));
      if (used > 0) {
        p.opalMana![t] = opal - used;
        use.opalSpent = (use.opalSpent ?? 0) + used;
      }
    }
    p.manaPool[t] -= n;
  }
  if (Object.keys(spent).length > 0) ctx.ev.push({ type: 'ManaSpent', player: playerId, amounts: spent });
  if (use.spentOut) Object.assign(use.spentOut, spent);
  return totalMana(spent);
}

/** Whether the pool can pay a cost (counting restricted mana that's allowed to pay for it). */
/** The restricted mana that can pay for a spell: artifact-spell mana, creature-spell mana, and mana for spells cast from anywhere other than your hand. */
/**
 * Secluded Courtyard: the chosen-type pools ("creatureType:Rat") this player has or can make that a creature spell
 * or a creature source with these types can spend. `has` says whether the spell or source has a creature type.
 */
export function creatureTypeRestrictions(s: GameState, playerId: PlayerId, has: ((type: string) => boolean) | undefined): ManaRestriction[] {
  if (!has) return [];
  const types = new Set(Object.keys(s.players[playerId]?.restrictedMana ?? {}).filter((k) => k.startsWith('creatureType:')).map((k) => k.slice('creatureType:'.length)));
  for (const c of battlefield(s)) if (c.controller === playerId && c.chosenOption && defOf(s, c).manaAbility?.paidRestricted === 'chosenCreatureType') types.add(c.chosenOption);
  return [...types].filter(has).map((t) => `creatureType:${t}` as const);
}

export function spellManaRestrictions(def: CardDefinition, from: string): ManaRestriction[] {
  return [...(def.types.includes('artifact') ? ['artifactSpell' as const] : []), ...(def.types.includes('creature') ? ['creatureSpell' as const] : []), ...(def.types.includes('planeswalker') ? ['planeswalkerSpell' as const] : []), ...(def.types.includes('instant') || def.types.includes('sorcery') ? ['instantOrSorcerySpell' as const] : []), ...(from !== 'hand' ? ['notFromHand' as const] : []),
    // Troyan: "spells with mana value 5 or greater or spells with {X} in their mana costs".
    ...(manaValue(parseManaCost(def.manaCost)) >= 5 || (parseManaCost(def.manaCost).x ?? 0) > 0 ? ['bigOrXSpell' as const] : []),
    // Helga, Skittish Seer: "creature spells with mana value 4 or greater or creature spells with {X} in their mana costs".
    ...(def.types.includes('creature') && (manaValue(parseManaCost(def.manaCost)) >= 4 || (parseManaCost(def.manaCost).x ?? 0) > 0) ? ['bigOrXCreatureSpell' as const] : []),
    // Elementalist's Palette: "Spend this mana only on costs that contain {X}."
    ...((parseManaCost(def.manaCost).x ?? 0) > 0 ? ['xCost' as const] : [])];
}

export function canPayFromPool(s: GameState, playerId: PlayerId, cost: ManaCost, use: ManaUse = {}): boolean {
  return lifeForBlack(s, playerId, cost, use) !== null;
}

/**
 * A paid mana ability ("{1}, {T}: Add {R}{G}"): pays `costs[payWith]` from the
 * pool, taps, and adds `outputs[output]`.
 */
function activatePaidManaAbility(ctx: Ctx, playerId: PlayerId, c: CardInstance, output: number, payWith: number, costCards?: InstanceId[]): void {
  const paid = defOf(ctx.s, c).manaAbility?.paid;
  const forage = !!defOf(ctx.s, c).manaAbility?.paidForage;
  if (!forage && costCards?.length) reject('That mana ability has no forage cost.');
  if (forage) { const problem = forageProblem(ctx.s, playerId, costCards ?? []); if (problem) reject(problem); }
  if (!paid) reject('That permanent has no such mana ability.');
  const out = paid.outputs[output];
  const cost = paid.costs[payWith];
  if (out === undefined || cost === undefined) reject('That permanent has no such mana ability.');
  // Three Tree Mascot: "{1}: Add one mana of any color" has no {T}, so being tapped or summoning sick doesn't matter.
  const noTap = !!defOf(ctx.s, c).manaAbility?.noTap;
  if (!noTap && c.tapped) reject('That permanent is already tapped.');
  if (!noTap && hasType(ctx.s, c, 'creature') && c.summoningSick && !hasKeyword(ctx.s, c, 'Haste')) reject('Creatures with summoning sickness can’t use tap abilities.');
  const times = paidManaTimes(ctx.s, c);
  if (times === 0) reject('That mana ability can’t be activated now.');
  payMana(ctx, playerId, parseManaCost(cost));
  if (!noTap) tap(ctx, c);
  if (defOf(ctx.s, c).manaAbility?.oncePerTurn) c.manaAbilityTurn = ctx.s.turnNumber;
  if (forage) payForage(ctx, playerId, costCards!);
  // Codie: "When you next cast a spell this turn, exile cards from the top of your library until ..."
  if (defOf(ctx.s, c).manaAbility?.paidCascadeNextSpell) {
    ctx.s.delayedTriggers = [...(ctx.s.delayedTriggers ?? []), { source: c.id, sourceObject: c.zoneChanges ?? 0, controller: playerId, turn: ctx.s.turnNumber, next: true,
      spec: { when: 'SpellCast', what: { controller: 'You' }, effects: [{ effect: 'ExileUntilFound', target: 'You', filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] }, lesserThanSubject: true, castThisTurn: true, restToBottom: true }] } }];
  }
  const ability = defOf(ctx.s, c).manaAbility!;
  if (ability.paidNextSpell) {
    ctx.s.delayedTriggers = [...(ctx.s.delayedTriggers ?? []), { source: c.id, sourceObject: c.zoneChanges ?? 0, controller: playerId, turn: ctx.s.turnNumber, next: true, spec: structuredClone(ability.paidNextSpell) }];
  }
  const made = parseManaCost(out);
  // Secluded Courtyard: mana only for the type it chose as it entered.
  const paidRestricted = defOf(ctx.s, c).manaAbility?.paidRestricted;
  const restrictedTo = paidRestricted === 'chosenCreatureType' ? `creatureType:${c.chosenOption ?? ''}` as const : paidRestricted;
  for (let n = 0; n < times; n++) for (const t of MANA_TYPES) for (let i = 0; i < (made[t] ?? 0); i++) addMana(ctx, playerId, t, c.id, restrictedTo);
  const firstMade = MANA_TYPES.find((t) => (made[t] ?? 0) > 0);
  if (firstMade) kinnanBonus(ctx, playerId, c, firstMade);
}

/** "{T}: Add ...", plus Treasure's sacrifice and Freya's Equipment-only mana. Mana abilities don't use the stack. */
export function activateManaAbility(
  ctx: Ctx,
  playerId: PlayerId,
  id: InstanceId,
  mana: ManaType,
  output?: number,
  payWith = 0,
  tapCreature?: InstanceId,
  grantedBy?: InstanceId,
  sacrificed?: InstanceId,
  mix?: ManaType[],
  costCards?: InstanceId[],
): void {
  const s = ctx.s;
  const c = card(s, id);
  const def = defOf(s, c);
  if (costCards?.length && output === undefined && !def.manaAbility?.tapPermanents) reject('Only a forage mana ability takes cost cards.');
  if (mix !== undefined && !def.manaAbility?.anyCombination) reject('That mana ability adds only one kind of mana.');
  if (sacrificed !== undefined && !def.manaAbility?.sacrificeLand && !def.manaAbility?.exileFromGraveyard && !def.manaAbility?.tapAnother) reject('That mana ability has no sacrifice cost.');
  if (def.manaAbility?.tapAnother && output === undefined && grantedBy === undefined && tapCreature === undefined && !manaTapOthers(s, playerId, id).includes(sacrificed!)) reject('Choose another untapped permanent you control to tap.');
  if (def.manaAbility?.exileFromGraveyard && output === undefined && grantedBy === undefined && (sacrificed === undefined || !s.players[playerId]!.graveyard.includes(sacrificed))) reject('Choose a card in your graveyard to exile.');
  if (def.manaAbility?.sacrificeLand && !manaSacrificeLands(s, playerId, id).includes(sacrificed!)) reject('Choose a land you control to sacrifice.');
  if (c.zone !== 'battlefield' || c.phasedOut || c.controller !== playerId) reject('You do not control that permanent.');
  if (staticRule(s, c, 'cantActivateAbilities')) reject("That permanent's activated abilities can't be activated.");
  // Baylen, the Haymaker: "Tap two untapped tokens you control: Add one mana of any color" (summoning sickness doesn't matter).
  const tapping = def.manaAbility?.tapPermanents;
  if (tapping && grantedBy === undefined && tapCreature === undefined && output === undefined) {
    const pool = manaTapPermanentsPool(s, c);
    if (!costCards || costCards.length !== tapping.count || new Set(costCards).size !== costCards.length || costCards.some((k) => !pool.includes(k))) reject(`Choose ${tapping.count} untapped permanents you control to tap.`);
    if (!manaChoices(s, c).includes(mana)) reject(`That permanent can't produce {${mana}}.`);
    for (const k of costCards!) tap(ctx, card(s, k));
    addMana(ctx, playerId, mana, id);
    return;
  }
  if (grantedBy !== undefined) {
    if (tapCreature !== undefined || output !== undefined || !grantedManaAbilities(s, c).some((ability) => ability.source === grantedBy && ability.mana.includes(mana))) reject('That granted mana ability is not available.');
    if (c.tapped || (hasType(s, c, 'creature') && c.summoningSick && !hasKeyword(s, c, 'Haste'))) reject('That permanent cannot tap for mana right now.');
    tap(ctx, c);
    const granted = grantedManaAbilities(s, c).find((ability) => ability.source === grantedBy && ability.mana.includes(mana));
    for (let i = 0; i < (granted?.amount ?? 1); i++) addMana(ctx, playerId, mana, id, granted?.restricted);
    kinnanBonus(ctx, playerId, c, mana);
    if (granted?.sacrifice) sacrifice(ctx, id);
    return;
  }
  if (tapCreature !== undefined) {
    if (output !== undefined || !legendaryManaCreatures(s, c).some((candidate) => candidate.id === tapCreature)) reject('Tap an untapped legendary creature you control.');
    if (!tapOtherManaTypes(s, c).includes(mana)) reject('That ability can’t make that mana.');
    tap(ctx, card(s, tapCreature));
    addMana(ctx, playerId, mana, id);
    return;
  }
  if (output !== undefined) {
    activatePaidManaAbility(ctx, playerId, c, output, payWith, costCards);
    return;
  }
  // "Activate only once each turn" (Mana Bloom, Vivi Ornitier); "only during your turn" (Vivi Ornitier).
  if (def.manaAbility?.oncePerTurn && c.manaAbilityTurn === s.turnNumber) reject('That mana ability can be activated only once each turn.');
  if (def.manaAbility?.yourTurnOnly && s.activePlayer !== playerId) reject('That mana ability can be activated only during your turn.');
  const produced = manaChoices(s, c);
  if (produced.length === 0) reject('That permanent has no mana ability.');
  if (!produced.includes(mana)) reject(`That permanent can't produce {${mana}}.`);
  const ability = def.manaAbility;
  // "Remove a charge counter from this: Add one mana of any color": no tapping, so being tapped or summoning sick doesn't matter.
  if (ability?.removeCounter) {
    // Mana Bloom: "Activate only once each turn."
    if (ability.oncePerTurn && c.manaAbilityTurn === s.turnNumber) reject('That mana ability can be activated only once each turn.');
    if (removeCounters(ctx, id, ability.removeCounter, 1) === 0) reject('There is no counter to remove.');
    if (ability.oncePerTurn) c.manaAbilityTurn = s.turnNumber;
    addMana(ctx, playerId, mana, id);
    kinnanBonus(ctx, playerId, c, mana);
    return;
  }
  // Eldrazi Spawn: "Sacrifice this creature: Add {C}" has no {T}. Vivi Ornitier: "{0}: Add X mana in any combination of
  // {U} and/or {R}, where X is Vivi Ornitier's power. Activate only during your turn and only once each turn."
  if (ability?.noTap) {
    const n = manaAbilityAmount(c, def, s);
    const each = mix ?? Array.from({ length: n }, () => mana);
    if (each.length !== n || each.some((m) => !produced.includes(m))) reject(`Add ${n} mana, each of a kind it can make.`);
    if (ability.oncePerTurn) c.manaAbilityTurn = s.turnNumber;
    if (ability.sacrifice) sacrifice(ctx, id);
    for (const m of each) addMana(ctx, playerId, m, id);
    return;
  }
  if (c.tapped) reject('That permanent is already tapped.');
  if (hasType(s, c, 'creature') && c.summoningSick && !hasKeyword(s, c, 'Haste')) {
    reject('Creatures with summoning sickness can’t use tap abilities.');
  }
  tap(ctx, c);
  // Ether: "When you next cast an instant or sorcery spell this turn, copy that spell" comes with the mana.
  if (ability?.copyNextInstantOrSorcery) {
    s.delayedTriggers = [...(s.delayedTriggers ?? []), { source: id, sourceObject: c.zoneChanges ?? 0, controller: playerId, turn: s.turnNumber, next: true,
      spec: { when: 'SpellCast', what: { controller: 'You', anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] }, effects: [{ effect: 'CopySpell', target: 'You' }] } }];
  }
  if (ability?.sacrifice) sacrifice(ctx, id);
  if (ability?.sacrificeLand) sacrifice(ctx, sacrificed!);
  // Gene Pollinator: "{T}, Tap an untapped permanent you control".
  if (ability?.tapAnother) tap(ctx, card(s, sacrificed!));
  // Rubble Rouser: "{T}, Exile a card from your graveyard: Add {R}. When you do, ..."
  if (ability?.exileFromGraveyard) {
    moveCard(ctx, sacrificed!, 'exile');
    if (ability.whenYouDo) s.triggerQueue.push({ source: id, ability: -1, controller: playerId, sourceZone: 'battlefield', sourceObject: c.zoneChanges ?? 0, spec: { when: 'EntersBattlefield', effects: structuredClone(ability.whenYouDo) } });
  }
  // Ether: "{T}, Exile this artifact: Add {U}."
  if (ability?.exileSelf) moveCard(ctx, id, 'exile');
  // Nyxbloom Ancient: three times as much (each one triples again).
  const triplers = battlefield(s).filter((x) => x.controller === playerId && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.tripleMana)).length;
  const amount = manaAbilityAmount(c, def, s) * 3 ** triplers;
  for (let i = 0; i < amount; i++) addMana(ctx, playerId, mana, id, (ability?.lifeFor?.includes(mana) ? ability.lifeRestricted : undefined) ?? ability?.restricted ?? (ability?.onlyForEquipment ? 'equipment' : ability?.onlyForNoncreatureSpells ? 'noncreatureSpell' : ability?.onlyForArtifacts ? 'artifact' : undefined));
  // Molten Tide: "Until end of turn, whenever you tap a Mountain for mana, add an additional {R}."
  for (const e of player(s, playerId).extraMana ?? []) if (e.turn === s.turnNumber && subtypesOf(s, c).includes(e.subtype)) addMana(ctx, playerId, e.mana, id);
  // With `addCounterFirst`, the amount above already counted this counter.
  if (ability?.addCounter) addCounters(ctx, id, 1, playerId, ability.addCounter);
  // Ultima, Origin of Oblivion: "Whenever you tap a land for {C}, add an additional {C}" (a triggered mana ability).
  if (mana === 'C' && def.types.includes('land')) {
    const ultimas = battlefield(s).filter((x) => x.controller === playerId && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.extraColorlessFromLands)).length;
    for (let i = 0; i < ultimas; i++) addMana(ctx, playerId, 'C', id);
  }
  kinnanBonus(ctx, playerId, c, mana, ability?.onlyForEquipment ? 'equipment' : ability?.onlyForNoncreatureSpells ? 'noncreatureSpell' : ability?.onlyForArtifacts ? 'artifact' : undefined);
  // Yuna, Grand Summoner: "When you next cast a creature spell this turn, that creature enters with N additional +1/+1 counters."
  if (ability?.nextArtifactSunburst) player(s, playerId).nextArtifactSunburstTurn = s.turnNumber;
  if (ability?.nextCreatureCounters) {
    const p = player(s, playerId);
    const before = p.nextCreatureCounters?.turn === s.turnNumber ? p.nextCreatureCounters.amount : 0;
    p.nextCreatureCounters = { turn: s.turnNumber, amount: before + ability.nextCreatureCounters, source: id };
  }
  // Pain lands and Talismans: "This land deals 1 damage to you."
  if (ability?.painFor?.includes(mana)) dealDamage(ctx, id, { kind: 'player', player: playerId }, 1, false);
  if (ability?.lifeFor?.includes(mana)) changeLife(ctx, playerId, -1);
  // Millikin: "{T}, Mill a card".
  for (const top of s.players[playerId]!.library.slice(0, ability?.mill ?? 0)) moveCard(ctx, top, 'graveyard');
}

/** Gene Pollinator's "Tap an untapped permanent you control": the other permanents a player could tap for it. */
export function manaTapOthers(s: GameState, playerId: PlayerId, source: InstanceId): InstanceId[] {
  return battlefield(s).filter((p) => p.id !== source && p.controller === playerId && !p.phasedOut && !p.tapped).map((p) => p.id);
}

/** "{T}, Sacrifice a land: Add {R}{R}": the lands a player could sacrifice for it. */
export function manaSacrificeLands(s: GameState, playerId: PlayerId, source: InstanceId): InstanceId[] {
  const filter = s.cards[source] ? defOf(s, s.cards[source]!).manaAbility?.sacrificeFilter : undefined;
  return battlefield(s).filter((l) => l.id !== source && l.controller === playerId && !l.phasedOut && (filter ? matchesObject(s, filter, l, { controller: playerId, source }) : hasType(s, l, 'land'))).map((l) => l.id);
}

// ---------------------------------------------------------------------------
// Playing cards and activating abilities
// ---------------------------------------------------------------------------

/** Unspent, current-turn allowances that still refer to this exact card object. */
export function castGroupsFor(s: GameState, player: PlayerId, c: CardInstance): CastGroup[] {
  // A card whose owner has left the game left with them (rule 800.4a).
  if (s.players[c.owner]?.eliminated) return [];
  return (s.castGroups ?? []).filter(g=>g.player===player && g.turn===s.turnNumber &&
    g.cards.some(ref=>ref.card===c.id && ref.object===(c.zoneChanges??0) && ref.zone===c.zone));
}

/** Where a player could play or cast this card from right now, or null. */
export function playableZone(
  s: GameState,
  playerId: PlayerId,
  c: CardInstance,
  adventure = false,
  includeGroups = true,
): 'hand' | 'graveyard' | 'exile' | 'command' | 'library' | null {
  // A card whose owner has left the game left with them (rule 800.4a): nobody plays it, whatever let them before
  // (an opponent's card exiled "you may play it this turn").
  if (s.players[c.owner]?.eliminated) return null;
  if (c.owner === playerId && c.zone === 'hand') return 'hand';
  // The copy of a prepare spell: only the prepared creature's current controller may cast it.
  if (c.prepareSpellOf) {
    const perm = s.cards[c.prepareSpellOf.card];
    return c.zone === 'exile' && perm?.zone === 'battlefield' && !!perm.prepared && !perm.phasedOut && perm.controller === playerId && (perm.zoneChanges ?? 0) === c.prepareSpellOf.object ? 'exile' : null;
  }
  // Hades, Sorcerer of Eld: "During your turn, you may play cards from your graveyard" (lands too).
  if (c.owner === playerId && c.zone === 'graveyard' && s.activePlayer === playerId && defOf(s, c).types.includes('land')
    && graveyardLandSource(s, playerId, c)) return 'graveyard';
  if (canCastLibraryTop(s, playerId, c, spellDefinition(defOf(s, c), adventure))) return 'library';
  // Commanders are cast from the command zone (rule 903.8).
  if (c.owner === playerId && c.zone === 'command' && c.isCommander) return 'command';
  if (graveyardWay(s, playerId, c, adventure)) return 'graveyard';
  if (includeGroups && (c.zone === 'graveyard' || c.zone === 'exile') && isSpellCard(spellDefinition(defOf(s,c),adventure)) && castGroupsFor(s,playerId,c).length) return c.zone;
  if (c.zone === 'exile' && c.adventurer === playerId && !adventure) return 'exile';
  // Rebound, or another permission to cast it this turn.
  if (c.zone === 'exile' && c.castPermission?.player === playerId && c.castPermission.turn === s.turnNumber && withinBudget(s, c)) return 'exile';
  // A foretold card can be cast on a later turn than the one it was foretold on.
  if (c.owner === playerId && c.zone === 'exile' && c.foretoldTurn !== undefined) return c.foretoldTurn < s.turnNumber ? 'exile' : null;
  // Warp: its owner may cast it from exile on a later turn than the one it was exiled on.
  if (c.owner === playerId && c.zone === 'exile' && c.warpExiledTurn !== undefined && !adventure) return c.warpExiledTurn < s.turnNumber ? 'exile' : null;
  const p = c.playableFromExile;
  if (c.zone === 'exile' && p?.player === playerId) {
    if (p.loreTurn !== undefined) return p.loreTurn === s.turnNumber ? 'exile' : null;
    // "You may play that card this turn."
    if (p.untilTurn !== undefined) return s.turnNumber <= p.untilTurn ? 'exile' : null;
    // "Until your next end step": until another of your end steps begins.
    if (p.endSteps !== undefined) return (s.players[playerId]!.endStepsBegun ?? 0) === p.endSteps ? 'exile' : null;
    // "Until the end of your next turn".
    if (p.throughTurn !== undefined) {
      const taken = s.players[playerId]!.turnsTaken ?? 0;
      return taken < p.throughTurn || (taken === p.throughTurn && s.activePlayer === playerId) ? 'exile' : null;
    }
    // "Until you exile another card with this enchantment" (Furious Rise).
    if (p.untilReplaced) return 'exile';
    // Null Summoner: "As long as there are seven or more cards in your graveyard, you may cast the exiled card."
    if (p.whileThreshold) return s.players[playerId]!.graveyard.length >= 7 ? 'exile' : null;
    // "For as long as that card remains exiled, you may play it" (Praetor's Grasp).
    if (p.whileExiled) return 'exile';
    // Evendo Brushrazer: "During your turn, as long as you've sacrificed a nontoken permanent this turn".
    if (p.whileSacrificedNontoken && (s.activePlayer !== playerId || s.players[playerId]!.sacrificedNontokenTurn !== s.turnNumber)) return null;
    // Possibility Technician: "for as long as that card remains exiled, you may play it if you control a Kavu".
    if (p.whileYouControlSubtype) return battlefield(s).some((x) => x.controller === playerId && !x.phasedOut && subtypesOf(s, x).includes(p.whileYouControlSubtype!)) ? 'exile' : null;
    const source = s.cards[p.source];
    if (source?.zone === 'battlefield' && source.controller === playerId) return 'exile';
  }
  return null;
}

export function addCosts(a: ManaCost, b: ManaCost): ManaCost {
  const out: ManaCost = { ...a, generic: a.generic + b.generic };
  for (const t of MANA_TYPES) if (b[t]) out[t] = (out[t] ?? 0) + b[t]!;
  return out;
}

/** How a card in a graveyard can be cast: flashback, blitz (Sabin), a permission (Gearhulk, Emet-Selch), or Edgar's static. */
export type GraveyardWay = 'flashback' | 'retrace' | 'escape' | 'blitz' | 'permission' | 'static' | 'adventure' | 'group' | 'forage';

export function graveyardWay(s: GameState, playerId: PlayerId, c: CardInstance, adventure = false): GraveyardWay | null {
  if (c.zone !== 'graveyard') return null;
  if (adventure && c.adventureGraveyard?.player === playerId && (c.adventureGraveyard.expiresOnTurn === undefined || s.turnNumber <= c.adventureGraveyard.expiresOnTurn)) return 'adventure';
  if (c.castPermission?.player === playerId && c.castPermission.turn === s.turnNumber) return 'permission';
  if (c.owner !== playerId) return null;
  const def = spellDefinition(defOf(s, c), adventure);
  if (def.flashback || (c.flashbackTurn === s.turnNumber && def.manaCost !== undefined)) return 'flashback';
  if (def.retrace) return 'retrace';
  if (def.escape) return 'escape';
  if (def.alternativeCost?.fromGraveyard) return 'blitz';
  if (graveyardCastStatic(s, playerId, c, undefined, adventure)) return 'static';
  return null;
}

const PERMANENT_TYPES = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'] as const;

/** Muldrotha: this card's permanent types the source hasn't used from the graveyard yet this turn. */
function unusedPermanentTypes(s: GameState, source: CardInstance, def: CardDefinition): string[] {
  const used = source.graveyardTypesUsed?.turn === s.turnNumber ? source.graveyardTypesUsed.types : [];
  return PERMANENT_TYPES.filter((t) => (def.types as string[]).includes(t) && !used.includes(t));
}

/** Whether this source's graveyard permission for this card needs a land sacrificed (Exploration Broodship). */
export function graveyardCastNeedsLand(s: GameState, source: CardInstance, c: CardInstance, playerId: PlayerId, adventure = false): boolean {
  return (defOf(s, source).statics ?? []).some((st) => st.castFromGraveyard?.sacrificeLand && matchesObject(s, st.castFromGraveyard.filter, c, { controller: playerId, source: source.id }, c.owner, spellDefinition(defOf(s, c), adventure)));
}

/** Muldrotha: the types this card could use from this source now ([] when the source isn't per-type). */
export function unusedTypesFor(s: GameState, source: CardInstance, c: CardInstance, adventure = false): string[] {
  if (!(defOf(s, source).statics ?? []).some((st) => st.castFromGraveyard?.perPermanentType)) return [];
  return unusedPermanentTypes(s, source, spellDefinition(defOf(s, c), adventure));
}

function markPermanentTypeUsed(s: GameState, source: CardInstance, def: CardDefinition, chosen?: string): void {
  const unused = unusedPermanentTypes(s, source, def);
  if (chosen !== undefined && !unused.includes(chosen)) reject(`That card can't use the ${chosen} permission: it isn't one of its unused permanent types.`);
  const type = chosen ?? unused[0];
  if (!type) return;
  const used = source.graveyardTypesUsed?.turn === s.turnNumber ? source.graveyardTypesUsed.types : [];
  source.graveyardTypesUsed = { turn: s.turnNumber, types: [...used, type] };
}

/** A permanent letting this player play this land card from their graveyard now (Hades; Muldrotha once each turn). */
export function graveyardLandSource(s: GameState, playerId: PlayerId, c: CardInstance): CardInstance | undefined {
  return battlefield(s).find((x) => x.controller === playerId && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) =>
    st.playLandsFromGraveyard && (!st.castFromGraveyard?.perPermanentType || unusedPermanentTypes(s, x, defOf(s, c)).includes('land')) &&
    // Serra Paragon: a land or a permanent spell, once each turn between them.
    !(st.castFromGraveyard?.paragon && x.graveyardCastTurn === s.turnNumber)));
}

/** Each independent permanent granting a once-per-turn graveyard permission. */
export function graveyardCastSources(s: GameState, playerId: PlayerId, c: CardInstance, adventure = false): InstanceId[] {
  if (s.activePlayer !== playerId || !isSpellCard(defOf(s, c))) return [];
  const out: InstanceId[] = [];
  for (const source of battlefield(s)) {
    if (source.controller !== playerId) continue;
    for (const spec of defOf(s, source).statics ?? []) {
      const allow = spec.castFromGraveyard;
      // Edgar's is once each turn; Noctis's has no limit.
      if (allow && !allow.unlimited && source.graveyardCastTurn === s.turnNumber) continue;
      if (allow?.perPermanentType && unusedPermanentTypes(s, source, spellDefinition(defOf(s, c), adventure)).length === 0) continue;
      if (allow && matchesObject(s, allow.filter, c, { controller: playerId, source: source.id }, c.owner, spellDefinition(defOf(s, c), adventure))) { out.push(source.id); break; }
    }
  }
  return out;
}

function graveyardCastStatic(s: GameState, playerId: PlayerId, c: CardInstance, selected?: InstanceId, adventure = false): (NonNullable<StaticSpec['castFromGraveyard']> & { source: InstanceId }) | undefined {
  const sources = graveyardCastSources(s, playerId, c, adventure);
  const source = selected ?? sources[0];
  if (!source || !sources.includes(source)) return undefined;
  const allow = defOf(s, s.cards[source]!).statics!.map((spec) => spec.castFromGraveyard)
    .find((permission) => permission && matchesObject(s, permission.filter, c, { controller: playerId, source }, c.owner, spellDefinition(defOf(s, c), adventure)));
  return allow ? { ...allow, source } : undefined;
}

const COLOR_MANA: Record<string, ManaType> = { W: 'W', U: 'U', B: 'B', R: 'R', G: 'G' };

/**
 * Convoke (rule 702.51a): each tapped creature pays for {1} or one mana of its
 * color. Searches the ways to assign the creatures (a multicolored creature can
 * cover either color, so first-fit could wrongly fail), trying colored
 * payments first, since covering a colored symbol is never worse than
 * covering {1}. With `fits`, the first assignment whose remaining cost it
 * accepts (the mana in the pool can pay it); otherwise the first found. Null
 * if no assignment uses every creature.
 */
export function convokeCost(s: GameState, cost: ManaCost, creatures: readonly CardInstance[], fits?: (rest: ManaCost) => boolean): ManaCost | null {
  const options = creatures.map((c) => colorsOf(defOf(s, c)).map((k) => COLOR_MANA[k]!));
  let first: ManaCost | null = null;
  let found: ManaCost | null = null;
  let tries = 0;
  const seen = new Set<string>();
  const walk = (i: number, rest: ManaCost): boolean => {
    if (++tries > 2000) return true;
    if (i === creatures.length) {
      const key = JSON.stringify(rest);
      if (seen.has(key)) return false;
      seen.add(key);
      first ??= rest;
      if (!fits || fits(rest)) { found = rest; return true; }
      return false;
    }
    for (const t of new Set(options[i])) if ((rest[t] ?? 0) > 0 && walk(i + 1, { ...rest, [t]: rest[t]! - 1 })) return true;
    return rest.generic > 0 && walk(i + 1, { ...rest, generic: rest.generic - 1 });
  };
  walk(0, { ...cost });
  return found ?? first;
}

/** Convoke as the player assigned it: each creature pays for one mana of one of its colors, or for {1}. */
function assignedConvokeCost(s: GameState, cost: ManaCost, creatures: readonly CardInstance[], pays: readonly ConvokePayment[]): ManaCost {
  if (pays.length !== creatures.length) reject('Say what each convoking creature pays for.');
  const rest = { ...cost };
  creatures.forEach((c, i) => {
    const pay = pays[i]!;
    if (pay === 'generic') {
      if (rest.generic <= 0) reject(`There's no generic mana left for ${defOf(s, c).name} to pay for.`);
      rest.generic -= 1;
      return;
    }
    if (!colorsOf(defOf(s, c)).includes(pay)) reject(`${defOf(s, c).name} isn't ${pay === 'W' ? 'white' : pay === 'U' ? 'blue' : pay === 'B' ? 'black' : pay === 'R' ? 'red' : 'green'}, so it can't pay for {${pay}}.`);
    if ((rest[pay] ?? 0) <= 0) reject(`There's no {${pay}} left for ${defOf(s, c).name} to pay for.`);
    rest[pay] = rest[pay]! - 1;
  });
  return rest;
}

/**
 * Convoke (rule 702.51a): the different ways the creatures can pay, by what's left to pay: each with one assignment
 * (what each creature pays for, in order). For the player's choice; ways that leave the same cost are the same.
 */
export function convokeAssignments(s: GameState, cost: ManaCost, creatures: readonly CardInstance[]): { pays: ConvokePayment[]; rest: ManaCost }[] {
  const options = creatures.map((c) => [...new Set(colorsOf(defOf(s, c)).map((k) => COLOR_MANA[k]!))]);
  const out = new Map<string, { pays: ConvokePayment[]; rest: ManaCost }>();
  let tries = 0;
  const walk = (i: number, rest: ManaCost, pays: ConvokePayment[]): void => {
    if (++tries > 5000) return;
    if (i === creatures.length) {
      const key = JSON.stringify(rest);
      if (!out.has(key)) out.set(key, { pays, rest });
      return;
    }
    for (const t of options[i]!) if ((rest[t] ?? 0) > 0) walk(i + 1, { ...rest, [t]: rest[t]! - 1 }, [...pays, t as ConvokePayment]);
    if (rest.generic > 0) walk(i + 1, { ...rest, generic: rest.generic - 1 }, [...pays, 'generic']);
  };
  walk(0, { ...cost }, []);
  return [...out.values()];
}

/** Untapped creatures a player could tap for convoke, in battlefield order. */
export function convokeCandidates(s: GameState, playerId: PlayerId): CardInstance[] {
  return s.players[playerId]!.battlefield.map((id) => s.cards[id]!).filter((c) => c.controller === playerId && !c.tapped && isCreatureOnBattlefield(s, c));
}

export function hasImprovise(s: GameState, playerId: PlayerId, c: CardInstance): boolean {
  if (defOf(s, c).improvise) return true;
  return battlefield(s).some((source) => source.controller === playerId &&
    defOf(s, source).statics?.some((spec) => spec.grantImprovise && matchesObject(s, spec.grantImprovise, c, { controller: playerId, source: source.id }, playerId)));
}

export function improviseCandidates(s: GameState, playerId: PlayerId): CardInstance[] {
  return battlefield(s).filter((c) => c.controller === playerId && !c.tapped && hasType(s, c, 'artifact'));
}

export function playLand(ctx: Ctx, playerId: PlayerId, id: InstanceId, reveal?: boolean): void {
  const s = ctx.s;
  const c = card(s, id);
  const p = player(s, playerId);
  const from = playableZone(s, playerId, c);
  if (from !== 'hand' && from !== 'exile' && from !== 'library' && from !== 'graveyard') reject('That card is not in your hand.');
  if (from === 'exile' && c.playableFromExile?.castOnly && !c.castPermission) reject('That card can only be cast, not played.');
  if (!hasType(s, c, 'land')) reject('Only lands are played this way; cast spells with CastSpell.');
  if (defOf(s, c).notBuilt) reject(`${defOf(s, c).name} isn't built yet.`);
  const now = (c.zone === 'exile' || c.zone === 'graveyard') && !!c.castPermission?.immediate && !!c.castPermission.ignoreTiming && c.castPermission.player === playerId;
  if (!now && !canActAtSorcerySpeed(s, playerId)) reject('Lands can only be played in your main phase with an empty stack.');
  if (p.landsPlayedThisTurn >= landDrops(s, playerId)) reject('You have already played a land this turn.');
  const payLife = defOf(s, c).entersTappedUnless?.payLife;
  if (reveal && !canReveal(s, c, playerId)) reject(payLife ? `You need ${payLife} life to pay for that land.` : 'You have no card to reveal for that land.');
  if (reveal && payLife) changeLife(ctx, playerId, -payLife);
  p.landsPlayedThisTurn += 1;
  let paragonLand = false;
  if (from === 'graveyard') {
    const source = graveyardLandSource(s, playerId, c);
    if (source && (defOf(s, source).statics ?? []).some((st) => st.castFromGraveyard?.perPermanentType)) markPermanentTypeUsed(s, source, { ...defOf(s, c), types: ['land'] });
    if (source && (defOf(s, source).statics ?? []).some((st) => st.castFromGraveyard?.paragon)) {
      source.graveyardCastTurn = s.turnNumber;
      paragonLand = true;
    }
  }
  const exileTapped = from === 'exile' && !!c.playableFromExile?.landEntersTapped;
  ctx.ev.push({ type: 'LandPlayed', player: playerId, card: id, from });
  moveCard(ctx, id, 'battlefield', { landPlay: true });
  if (paragonLand) c.paragonRider = true;
  if (exileTapped) c.tapped = true;
  c.controller = playerId;
  c.summoningSick = true;
  if (entersTapped(s, c, reveal)) c.tapped = true;
}

/**
 * The mana it costs to cast a spell with these targets: its mana cost, its
 * flashback cost from the graveyard, or its alternative cost's mana, plus
 * commander tax, minus any reduction.
 */
/** Weftwalking: this player's first spell during their own turn may be cast without paying its mana cost. */
export function weftwalkingFree(s: GameState, payer: PlayerId): boolean {
  return s.activePlayer === payer && (s.players[payer]!.spellsCastThisTurn ?? 0) === 0
    && battlefield(s).some((p) => !p.phasedOut && (defOf(s, p).statics ?? []).some((st) => st.firstSpellEachTurnFree));
}

export function spellCost(
  s: GameState,
  def: CardDefinition,
  from: 'hand' | 'graveyard' | 'exile' | 'command' | 'library',
  targets: Target[],
  card?: CardInstance,
  alternative = false,
  x = 0,
  extra: { kicks?: number; offspring?: boolean; mode?: number; modes?: number[]; player?: PlayerId; castGroup?: string; graveyardSource?: InstanceId; forageCast?: boolean; adventure?: boolean; freeCastSource?: InstanceId; payNormally?: boolean } = {},
): ManaCost {
  const permission = !extra.castGroup && !extra.graveyardSource && !extra.forageCast && card?.castPermission && card.castPermission.turn === s.turnNumber && (from === 'graveyard' || from === 'exile' || (from === 'hand' && !!card.castPermission.fromHand))
    ? card.castPermission
    : undefined;
  const payer = extra.player ?? permission?.player ?? card?.owner;
  // Bolas's Citadel: life instead of the mana cost (paid in castSpell).
  if (from === 'library' && payer && libraryTopCostsLife(s, payer)) return parseManaCost('');
  const way = from === 'graveyard' && card ? extra.castGroup ? 'group' : extra.graveyardSource ? 'static' : extra.forageCast ? 'forage' : graveyardWay(s, payer!, card, extra.adventure) : null;
  // Weftwalking: the first spell a player casts during their own turn may be free (X is 0; they can still pay its mana cost, an alternative cost or for X instead).
  const weft = !extra.payNormally && !permission && !alternative && x === 0 && way === null && from !== 'command' && !!payer && weftwalkingFree(s, payer);
  // Omnipresence: a spell from your hand with mana value up to the number of creatures you control is free (X is 0).
  const omnipresent = !weft && !permission && !alternative && x === 0 && from === 'hand' && !!payer && !!card && !card.faceDown
    && battlefield(s).some((p) => p.controller === payer && !p.phasedOut && (defOf(s, p).statics ?? []).some((st) => st.castFromHandFreeUpToCreatures))
    && objectManaValue(s, card) <= battlefield(s).filter((p) => p.controller === payer && !p.phasedOut && hasType(s, p, 'creature')).length;
  const base = card?.faceDown && from === 'hand'
    ? '{3}'
    : permission?.free || weft || omnipresent || !!extra.freeCastSource || (extra.castGroup && s.castGroups?.find((g) => g.id === extra.castGroup)?.free)
    ? undefined
    : permission?.manaCost
      ? permission.manaCost
    : alternative
      ? def.alternativeCost?.mana
      : way === 'escape'
        ? def.escape!.cost
      : way === 'flashback'
        ? def.flashback ?? def.manaCost
        : from === 'exile' && card?.foretoldTurn !== undefined
          ? def.foretell
          : def.manaCost;
  let cost = parseManaCost(base);
  // Lightstall Inquisitor: "Each spell cast this way costs {1} more to cast."
  if (from === 'exile' && card?.playableFromExile?.costMore && !permission) cost = { ...cost, generic: cost.generic + card.playableFromExile.costMore };
  // "Mana of any type can be spent to cast that spell."
  const anyType = (extra.castGroup && s.castGroups?.find((g) => g.id === extra.castGroup)?.anyManaType) || (from === 'exile' && card?.playableFromExile?.anyManaType && card.playableFromExile.player === payer);
  if (anyType) {
    const colored = MANA_TYPES.reduce((n, t) => n + (cost[t] ?? 0), 0);
    cost = { generic: cost.generic + colored, ...(cost.x ? { x: cost.x } : {}) };
  }
  // {X}: each X symbol costs the chosen value (rule 107.3).
  if (cost.x) cost = { ...cost, generic: cost.generic + x * cost.x };
  // Kicker, multikicker and tiered modes add to the cost (rules 601.2f, 702.33).
  const kicker = def.kicker ?? def.multikicker;
  for (let i = 0; i < (extra.kicks ?? 0) && kicker; i++) cost = addCosts(cost, parseManaCost(kicker));
  // Offspring (rule 702.175a): an additional cost.
  if (extra.offspring && def.offspring) cost = addCosts(cost, parseManaCost(def.offspring));
  const tier = extra.mode !== undefined ? def.modeCosts?.[extra.mode] : undefined;
  if (tier) cost = addCosts(cost, parseManaCost(tier));
  // Spree (rule 702.172): each chosen mode's additional cost.
  for (const m of extra.modes ?? []) if (def.modeCosts?.[m]) cost = addCosts(cost, parseManaCost(def.modeCosts[m]!));
  // Commander tax: {2} more for each earlier cast from the command zone (rule 903.8).
  if (from === 'command' && card) {
    cost = { ...cost, generic: cost.generic + 2 * (s.players[payer!]!.commanderCasts[card.id] ?? 0) };
  }
  // Brush Off: "{1}{U} less if it targets an instant or sorcery spell"; Run Behind: an attacking creature; Orysa: total toughness 10.
  const cr = def.costReduction;
  const conditional = !!cr && card !== undefined && (
    (!!cr.ifTargetsInstantOrSorcerySpell && targets.some((t) => t.kind === 'card' && s.cards[t.card]?.zone === 'stack' && ['instant', 'sorcery'].some((ty) => defOf(s, s.cards[t.card]!).types.includes(ty as never)))) ||
    (!!cr.ifTargetsAttackingCreature && targets.some((t) => t.kind === 'card' && !!s.combat?.attacks.some((a) => a.attacker === t.card))) ||
    // Dire Downdraft: "if it targets an attacking or tapped creature".
    (!!cr.ifTargetsAttackingOrTappedCreature && targets.some((t) => t.kind === 'card' && isCreatureOnBattlefield(s, s.cards[t.card]) && (s.cards[t.card]!.tapped || !!s.combat?.attacks.some((a) => a.attacker === t.card)))) ||
    (!!cr.ifCountAtLeast && countOf(s, cr.ifCountAtLeast.count, payer!) >= cr.ifCountAtLeast.atLeast));
  if (conditional && cr) {
    cost = reduceGeneric(cost, cr.generic);
    for (const [color, n] of Object.entries(cr.colored ?? {})) cost = { ...cost, [color]: Math.max(0, (cost[color as 'W'] ?? 0) - (n ?? 0)) };
  }
  if (def.costReduction?.ifTargetsTappedCreature) {
    const tapped = targets.some((t) => t.kind === 'card' && isCreatureOnBattlefield(s, s.cards[t.card]) && s.cards[t.card]!.tapped);
    if (tapped) cost = reduceGeneric(cost, def.costReduction.generic);
  }
  // "Costs {3} less to cast if an opponent has seven or more cards in their graveyard."
  const opponentGraveyard = def.costReduction?.ifOpponentGraveyardAtLeast;
  if (opponentGraveyard !== undefined && card) {
    const opponents = s.turnOrder.filter((pid) => pid !== payer! && !s.players[pid]!.eliminated);
    if (opponents.some((pid) => s.players[pid]!.graveyard.length >= opponentGraveyard)) cost = reduceGeneric(cost, def.costReduction!.generic);
  }
  if (def.costReduction?.ifVoid && card && s.voidTurn === s.turnNumber) cost = reduceGeneric(cost, def.costReduction.generic);
  if (def.costReduction?.ifYourTurn && card && s.activePlayer === payer) cost = reduceGeneric(cost, def.costReduction.generic);
  if (def.costReduction?.ifCardLeftYourGraveyardThisTurn && card && s.players[payer!]!.cardLeftGraveyardTurn === s.turnNumber) cost = reduceGeneric(cost, def.costReduction.generic);
  if (def.costReduction?.ifGainedLifeThisTurn && card && (s.players[payer!]!.lifeGainedThisTurn ?? 0) > 0) cost = reduceGeneric(cost, def.costReduction.generic);
  // Thalia, the Survivor: "Noncreature spells your opponents cast cost {1} more to cast."
  if (card && payer && !def.types.includes('creature')) {
    for (const x of battlefield(s)) {
      if (x.controller === payer || x.phasedOut) continue;
      for (const st of defOf(s, x).statics ?? []) if (st.opponentsNoncreatureSpellsCostMore) cost = { ...cost, generic: (cost.generic ?? 0) + st.opponentsNoncreatureSpellsCostMore };
    }
  }
  const controlFilter = def.costReduction?.ifYouControl;
  if (controlFilter && card && battlefield(s).some((c) => c.controller === payer && !c.phasedOut && matchesObject(s, controlFilter, c, { controller: payer! }))) cost = reduceGeneric(cost, def.costReduction!.generic);
  const opposing = def.costReduction?.ifOpponentsControlCreatures;
  if (opposing !== undefined && card && battlefield(s).filter((c) => c.controller !== payer && !c.phasedOut && isCreatureOnBattlefield(s, c)).length >= opposing) cost = reduceGeneric(cost, def.costReduction!.generic);
  if (def.costReduction?.ifTargetsBlockingCreature && targets.some((t) => t.kind === 'card' && !!s.combat?.blocks.some((b) => b.blocker === t.card))) cost = reduceGeneric(cost, def.costReduction.generic);
  // "Costs {3} less to cast if you've cast another spell this turn" (Gigastorm Titan).
  if (def.costReduction?.ifCastNoncreatureThisTurn && card && (s.players[payer!]!.noncreatureSpellsThisTurn ?? 0) >= 1) cost = reduceGeneric(cost, def.costReduction.generic);
  if (def.costReduction?.ifCastAnotherSpell && card && (s.players[payer!]!.spellsCastThisTurn ?? 0) >= 1) cost = reduceGeneric(cost, def.costReduction.generic);
  if (def.costReduction?.perMatching && card) {
    const f = def.costReduction.perMatching;
    const n = battlefield(s).filter((c) => c.controller === payer && !c.phasedOut && matchesObject(s, f, c, { controller: payer! })).length;
    cost = reduceGeneric(cost, def.costReduction.generic * n);
  }
  // Strive: "This spell costs {2}{R} more to cast for each target beyond the first."
  if (def.strive) {
    const extra = Math.max(0, targets.filter((t) => t.kind !== 'none').length - 1);
    for (let i = 0; i < extra; i++) cost = addCosts(cost, parseManaCost(def.strive));
  }
  if (def.costReduction?.perCount && card) {
    cost = reduceGeneric(cost, def.costReduction.generic * countOf(s, def.costReduction.perCount, payer!));
  }
  // Rottenmouth Viper: "This spell costs {1} less to cast for each permanent sacrificed this way" (X is how many).
  if (def.costReduction?.perSacrificedX && def.additionalCost?.sacrificeX && card) cost = reduceGeneric(cost, def.costReduction.generic * x);
  // "Noncreature spells you cast cost {1} less" (Lyse Hext).
  if (card) {
    for (const source of battlefield(s)) {
      if (source.controller !== payer!) continue;
      for (const spec of defOf(s, source).statics ?? []) {
        if (spec.eminence) continue; // counted below, wherever the card is
        const r = spec.spellCostReduction;
        if (!r || !matchesObject(s, r.filter, card, { controller: source.controller, source: source.id }, payer!, def)) continue;
        // "Spells you cast from your graveyard cost {2} less" (Emet-Selch).
        if (r.fromGraveyard && from !== 'graveyard') continue;
        if (r.notFromHand && from === 'hand') continue;
        if (spec.ifClassLevelAtLeast !== undefined && (source.classLevel ?? 1) < spec.ifClassLevelAtLeast) continue;
        // "The second spell you cast each turn": this would be spell number (cast so far + 1).
        if (r.nthSpell !== undefined && (s.players[payer!]!.spellsCastThisTurn ?? 0) + 1 !== r.nthSpell) continue;
        if (r.firstLegendaryCreature && (s.players[payer!]!.legendaryCreatureSpellsThisTurn ?? 0) > 0) continue;
        // Killian, Ink Duelist: "Spells you cast that target a creature cost {2} less."
        if (r.ifTargetsCreature && !targets.some((t) => t.kind === 'card' && isCreatureOnBattlefield(s, s.cards[t.card]))) continue;
        if (r.firstXSpell && (!((parseManaCost(def.manaCost).x ?? 0) > 0) || (s.players[payer!]!.xSpellsThisTurn ?? 0) > 0)) continue;
        // Eluge: "The first instant or sorcery spell you cast each turn costs {U} (or {1}) less to cast for each land
        // you control with a flood counter on it": each one takes off a {U}, or {1} once no {U} is left.
        if (r.firstInstantOrSorcery && (s.players[payer!]!.instantOrSorcerySpellsThisTurn ?? 0) > 0) continue;
        const times = r.perCount ? countOf(s, r.perCount, source.controller, source.id) : 1;
        if (r.colorOrGeneric) {
          const color = r.colorOrGeneric;
          const off = Math.min(cost[color] ?? 0, times);
          cost = reduceGeneric({ ...cost, [color]: (cost[color] ?? 0) - off }, times - off);
          continue;
        }
        cost = reduceGeneric(cost, r.generic * times);
      }
    }
  }
  // Eminence (The Ur-Sphinx): from the command zone or the battlefield, "other Sphinx spells you cast cost {1} less".
  if (card) {
    const p = s.players[payer!]!;
    for (const id of [...p.command, ...p.battlefield]) {
      const source = s.cards[id]!;
      if (source.id === card.id || (source.zone === 'battlefield' && (source.controller !== payer || source.phasedOut))) continue;
      if (source.zone === 'command' && source.owner !== payer) continue;
      for (const spec of defOf(s, source).statics ?? []) {
        const r = spec.spellCostReduction;
        if (!spec.eminence || !r || !matchesObject(s, r.filter, card, { controller: payer!, source: source.id }, payer!, def)) continue;
        cost = reduceGeneric(cost, r.generic);
      }
    }
  }
  if (permission?.genericReduction) cost = reduceGeneric(cost, permission.genericReduction);
  return cost;
}

/** Counters a spell or ability still on the stack (ward). */
function counterStackObject(ctx: Ctx, what: { kind: 'spell'; card: InstanceId } | { kind: 'ability'; item: string }, by: InstanceId): void {
  const s = ctx.s;
  if (what.kind === 'ability') {
    const index = s.stack.findIndex((i) => i.kind === 'ability' && i.id === what.item);
    if (index < 0) return;
    const countered = s.stack[index] as AbilityItem;
    s.stack.splice(index, 1);
    ctx.ev.push({ type: 'AbilityCountered', ability: countered.id, source: countered.source, by });
    return;
  }
  const index = s.stack.findIndex((i) => i.kind === 'spell' && i.card === what.card);
  if (index < 0 || cantBeCountered(s, what.card)) return;
  const countered = s.stack[index] as SpellItem;
  s.stack.splice(index, 1);
  ctx.ev.push({ type: 'SpellCountered', card: what.card, defId: s.cards[what.card]!.defId, by });
  moveCard(ctx, what.card, countered.flashback || countered.exileAfter ? 'exile' : 'graveyard');
}

/** Uldaros Theorix: a copy can be cast only while its mana value fits what's left of the shared budget. */
function withinBudget(s: GameState, c: CardInstance): boolean {
  const id = c.castPermission?.budget;
  if (!id) return true;
  const budget = (s.castBudgets ?? []).find((b) => b.id === id);
  return !!budget && objectManaValue(s, c) <= budget.remaining;
}

/** Yuriko, Blade of the Mighty: during combat, no spells and no abilities that aren't mana abilities. */
/** Split second (rule 702.61): while such a spell is on the stack, no spells and no abilities that aren't mana abilities. */
export function splitSecondOnStack(s: GameState): boolean {
  return s.stack.some((i) => {
    if (i.kind !== 'spell') return false;
    const c = s.cards[i.card];
    if (!c) return false;
    // Angel's Grace: the spell's own split second.
    if (defOf(s, c).keywords?.includes('SplitSecond')) return true;
    if (!['instant', 'sorcery'].some((t) => defOf(s, c).types.includes(t as 'instant'))) return false;
    return battlefield(s).some((x) => x.controller === i.controller && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.yourInstantsAndSorceriesHaveSplitSecond));
  });
}

export function combatLocked(s: GameState): boolean {
  if (splitSecondOnStack(s)) return true;
  return ['beginCombat', 'declareAttackers', 'declareBlockers', 'combatDamage', 'endCombat'].includes(s.step)
    && battlefield(s).some((x) => !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.noSpellsOrAbilitiesDuringCombat));
}

/** Conqueror's Flail: whether an opponent's attached Flail stops this player casting spells right now. */
export function castingForbidden(s: GameState, playerId: PlayerId): boolean {
  if (s.players[playerId]?.cantCastTurn === s.turnNumber) return true;
  if (combatLocked(s)) return true;
  if (s.activePlayer === playerId) return false;
  return battlefield(s).some(
    (source) =>
      source.controller === s.activePlayer &&
      source.attachedTo !== undefined &&
      (defOf(s, source).statics ?? []).some((st) => st.opponentsCantCastDuringYourTurn),
  );
}

export function castSpell(ctx: Ctx, playerId: PlayerId, id: InstanceId, targets: Target[] = [], choice: SpellChoice = {}): void {
  const s = ctx.s;
  const c = card(s, id);
  // Morph and disguise (rules 702.37c, 702.168b): cast face down from your hand as a 2/2 creature spell for {3}.
  if (choice.faceDown) {
    const real = s.cardDefs[c.defId];
    if (!real?.morph && !real?.disguise) reject("That card can't be cast face down.");
    if (c.zone !== 'hand' || c.owner !== playerId) reject('Cast it face down from your hand.');
    if (choice.adventure || choice.alternative || choice.x) reject('A face-down spell is cast for {3} only.');
    c.faceDown = true;
    if (!real!.morph) c.faceDownWard = true;
  }
  const printed = defOf(s, c);
  if (choice.adventure && !printed.adventure) reject('That card has no Adventure.');
  const def = spellDefinition(printed, choice.adventure);
  if (castingForbidden(s, playerId)) reject("You can't cast spells right now (Silence, Conqueror's Flail).");
  if (s.players[playerId]!.cantCastNoncreatureTurn === s.turnNumber && !def.types.includes('creature')) reject("You can't cast noncreature spells this turn.");
  if (!def.types.includes('artifact') && nonartifactSpellLimited(s, playerId)) reject("You've already cast a nonartifact spell this turn (Ethersworn Canonist).");
  const naturalFrom = playableZone(s, playerId, c, choice.adventure, false);
  const group = choice.castGroup !== undefined
    ? castGroupsFor(s,playerId,c).find(g=>g.id===choice.castGroup) ?? reject('That shared casting permission is no longer available.')
    : naturalFrom || choice.forageCast ? undefined : castGroupsFor(s,playerId,c)[0];
  // Osteomancer Adept: a creature spell from your graveyard, by foraging.
  if (choice.forageCast && (group || choice.graveyardSource || !forageCastAllowed(s, playerId, c, def))) reject("You can't cast that from your graveyard by foraging now.");
  const from = group ? c.zone as 'graveyard'|'exile' : choice.forageCast ? 'graveyard' : naturalFrom;
  if (!from) reject('That card is not in your hand.');
  if (def.types.includes('land')) reject('Lands are played with PlayLand, not cast.');
  if (!canEverCast(def)) reject(`${def.name} isn't built yet, so it can't be cast.`);
  if (def.castOnlyWithThreshold && player(s, playerId).graveyard.length < 7) reject(`You can't cast ${def.name} unless there are seven or more cards in your graveyard.`);
  if (def.castOnlyBeforeCombatDamage && !beforeCombatDamage(s)) reject(`${def.name} can be cast only before the combat damage step.`);
  if (cantCastPermanentSpells(s, playerId) && (isPermanentCard(def) || !!choice.faceDown)) reject("You can't cast permanent spells.");
  const anyTime = (from === 'exile' || from === 'graveyard' || (from === 'hand' && !!c.castPermission?.fromHand)) && c.castPermission?.player === playerId && c.castPermission.turn === s.turnNumber && !!c.castPermission.ignoreTiming;
  if (!castsAtInstantSpeed(s, playerId, c, def) && !canActAtSorcerySpeed(s, playerId) && !anyTime && !group?.immediate) {
    reject('This card can only be cast in your main phase with an empty stack.');
  }
  const modes = modeProblem(def, choice, s, playerId);
  if (modes) reject(modes);
  const alternative = choice.alternative ?? false;
  if (alternative) {
    const problem = alternativeCostProblem(s, def, playerId, id);
    if (problem) reject(problem);
  }
  // Native flashback cannot combine alternative costs; native blitz requires its alternative cost.
  const way = from === 'graveyard' ? (group ? 'group' : choice.graveyardSource ? 'static' : choice.forageCast ? 'forage' : graveyardWay(s, playerId, c, choice.adventure)) : null;
  if (group && choice.graveyardSource) reject('Choose one casting permission.');
  if (choice.graveyardSource && (from !== 'graveyard' || c.owner !== playerId || !graveyardCastStatic(s, playerId, c, choice.graveyardSource, choice.adventure))) reject('That graveyard-casting permission is not available.');
  if (way === 'blitz' && !alternative) reject(`${def.name} can only be cast from your graveyard for its blitz cost.`);
  if (from === 'graveyard' && alternative && (way === 'flashback' || way === 'escape')) reject("That alternative cost can't be used from the graveyard.");
  const permission = !group && !choice.graveyardSource && !choice.forageCast && (from === 'graveyard' || from === 'exile' || (from === 'hand' && !!c.castPermission?.fromHand)) && c.castPermission?.player === playerId && c.castPermission.turn === s.turnNumber
    ? c.castPermission
    : undefined;
  if (def.maxXIsPlayers && (choice.x ?? 0) > s.turnOrder.length) reject("X can't be greater than the number of players in the game.");
  const divided = divideProblem(def, choice, targets);
  if (divided) reject(divided);
  checkTargets(s, spellEffects(def, choice, targets.length), targets, playerId, id, choice.x !== undefined ? { x: choice.x } : {});
  // "Divided as you choose among any number of targets": announced with the targets (rule 601.2d).
  const division = announceDivision(s, spellEffects(def, choice, targets.length), targets, choice.x, choice.division);
  // The Infamous Cruelclaw: "by discarding a card rather than paying its mana cost": the last cost cards.
  const permissionDiscardCount = permission?.free ? permission.discardCost ?? 0 : 0;
  const allCostCards = choice.costCards ?? [];
  const permissionDiscards = permissionDiscardCount > 0 ? allCostCards.slice(-permissionDiscardCount) : [];
  const costCards = permissionDiscardCount > 0 ? allCostCards.slice(0, -permissionDiscardCount) : allCostCards;
  if (permissionDiscardCount > 0) {
    const hand = player(s, playerId).hand;
    if (permissionDiscards.length !== permissionDiscardCount || new Set(permissionDiscards).size !== permissionDiscardCount || permissionDiscards.some((k) => k === id || !hand.includes(k) || costCards.includes(k))) {
      reject(`Choose ${permissionDiscardCount === 1 ? 'a card' : `${permissionDiscardCount} cards`} in your hand to discard rather than paying ${def.name}'s mana cost.`);
    }
  }
  const exileCost = alternative && !!def.alternativeCost?.exileFromHand;
  const returnCost = alternative && !!def.alternativeCost?.returnToHand;
  if (choice.forageCast) {
    // Osteomancer Adept: forage in addition to its other costs (a Food, or three other cards from your graveyard).
    if (choosesCostCards(def, alternative)) reject(`${def.name}'s own costs can't be paid along with foraging yet.`);
    const problem = forageProblem(s, playerId, costCards, id);
    if (problem) reject(problem);
  } else if (returnCost) {
    if (costCards.length !== 1 || !returnToHandChoices(s, def, playerId).includes(costCards[0]!)) reject(`Choose a permanent you control to return to your hand for ${def.name}.`);
  } else if (exileCost) {
    if (costCards.length !== 1 || !exileFromHandChoices(s, def, playerId, id).includes(costCards[0]!)) reject(`Choose a card in your hand to exile for ${def.name}.`);
  } else if (def.additionalCost?.chooseCreatureOrWarped) {
    if (costCards.length !== 1 || !encounterChoices(s, playerId).includes(costCards[0]!)) reject(`Choose a creature you control or a warped creature card you own in exile for ${def.name}.`);
  } else if (def.additionalCost?.behold) {
    if (costCards.length > 1 || (costCards.length === 1 && !beholdChoices(s, playerId, id, def.additionalCost.behold).includes(costCards[0]!))) reject(`Behold a ${def.additionalCost.behold} or pay ${def.additionalCost.orMana ?? ''} for ${def.name}.`);
  } else if (def.additionalCost?.forage) {
    // Feed the Cycle: "forage or pay {B}": a Food or three other graveyard cards, or none to pay the mana instead.
    if (costCards.length) { const problem = forageProblem(s, playerId, costCards, id); if (problem) reject(problem); }
  } else if (def.additionalCost?.sacrifice || (def.kickerSacrifice && (choice.kicks ?? 0) > 0)) {
    // A sacrifice cost (rule 601.2h): one matching permanent, or none when paying the mana instead.
    const ways = spellSacrificeChoices(s, playerId, def, id, choice.kicks ?? 0);
    if (!ways.some((way) => way.length === costCards.length && way.every((k, i) => costCards[i] === k))) {
      reject(ways.length === 0 ? `You have nothing to sacrifice for ${def.name}.` : `Choose a permanent to sacrifice for ${def.name}.`);
    }
  } else if (def.additionalCost?.exileGraveyard && way !== 'flashback') {
    // Soaring Stoneglider: exile that many other cards from your graveyard, or pay the mana instead (none chosen).
    const others = player(s, playerId).graveyard.filter((k) => k !== id);
    const n = def.additionalCost.exileGraveyard;
    if (costCards.length !== 0 && (costCards.length !== n || new Set(costCards).size !== n || costCards.some((k) => !others.includes(k)))) reject(`Choose ${n} other cards in your graveyard to exile for ${def.name}, or pay ${def.additionalCost.orMana ?? ''} instead.`);
  } else if (way === 'flashback' && def.flashbackTapCreatures) {
    // Group Project: "Flashback—Tap three untapped creatures you control."
    const able = battlefield(s).filter((c) => c.controller === playerId && !c.phasedOut && !c.tapped && hasType(s, c, 'creature')).map((c) => c.id);
    const n = def.flashbackTapCreatures;
    if (costCards.length !== n || new Set(costCards).size !== n || costCards.some((k) => !able.includes(k))) reject(`Choose ${n} untapped creatures you control to tap for ${def.name}'s flashback.`);
  } else if (def.additionalCost?.sacrificeX) {
    // "Sacrifice X creatures": X is the number sacrificed.
    const able = battlefield(s).filter((c) => c.controller === playerId && !c.phasedOut && matchesObject(s, def.additionalCost!.sacrificeX, c, { controller: playerId })).map((c) => c.id);
    if (costCards.length !== (choice.x ?? 0) || new Set(costCards).size !== costCards.length || costCards.some((k) => !able.includes(k))) reject(`Choose ${choice.x ?? 0} ${def.additionalCost.sacrificeX.types?.length === 1 && def.additionalCost.sacrificeX.types[0] === 'creature' ? 'creatures' : 'permanents'} you control to sacrifice for ${def.name}.`);
  } else if (way === 'escape') {
    // Escape: exile this many other cards from your graveyard (rule 702.138).
    const others = player(s, playerId).graveyard.filter((k) => k !== id);
    if (costCards.length !== def.escape!.exileOthers || new Set(costCards).size !== costCards.length || costCards.some((k) => !others.includes(k))) reject(`Choose ${def.escape!.exileOthers} other cards in your graveyard to exile for ${def.name}'s escape.`);
  } else {
    // Retrace: a land card, in addition to its other costs.
    const discardCount = (def.additionalCost?.discard ?? 0) + (alternative ? (def.alternativeCost?.discard ?? 0) : 0) + (way === 'retrace' ? 1 : 0) + (way === 'flashback' ? def.flashbackDiscard ?? 0 : 0);
    // Bitter Triumph: no card chosen means paying the life instead (rule 119.4: only with that much life).
    const orLife = def.additionalCost?.orLife;
    if (orLife !== undefined && costCards.length === 0) {
      if (player(s, playerId).life < orLife) reject(`You need ${orLife} life to pay instead of discarding.`);
    } else checkDiscardCost(s, playerId, discardCount, costCards, id, way === 'retrace' ? RETRACE_DISCARD : undefined);
  }
  const x = choice.x ?? 0;
  if (!Number.isInteger(x) || x < 0) reject('X must be a whole number, 0 or more.');
  if (alternative && permission?.free) reject('An alternative cost cannot be combined with casting without paying its mana cost.');
  if (def.noManaCost && !permission?.free && !choice.freeCastSource && !(group?.free)) reject(`${def.name} has no mana cost: it can be cast only without paying its mana cost.`);
  if (x > 0 && permission?.free && !def.additionalCost?.lifeX) reject('X is 0 when a spell is cast without paying its mana cost.');
  if (def.additionalCost?.lifeX && player(s, playerId).life < x) reject(`You need ${x} life to pay for X.`);
  const kicks = choice.kicks ?? 0;
  if (!Number.isInteger(kicks) || kicks < 0) reject('Kick a whole number of times.');
  if (kicks > 0 && !def.kicker && !def.multikicker) reject(`${def.name} has no kicker.`);
  if (kicks > 1 && !def.multikicker) reject('Kicker can be paid only once.');
  if (choice.offspring && !def.offspring) reject(`${def.name} has no offspring.`);
  if (choice.gift !== undefined) {
    if (!def.gift) reject(`${def.name} has no gift.`);
    const to = s.players[choice.gift];
    if (!to || to.id === playerId || to.eliminated) reject('Promise the gift to an opponent still in the game.');
  }
  // Escalate: tap an untapped creature you control for each mode beyond the first.
  const escalated = (choice.tapCreatures ?? []).map((cid) => card(s, cid));
  const extraModes = def.escalateTapCreature ? Math.max(0, (choice.modes?.length ?? 1) - 1) : 0;
  if (escalated.length !== extraModes) reject(extraModes ? `Tap ${extraModes} untapped creature(s) you control to escalate.` : 'Nothing needs to be tapped.');
  if (new Set(escalated).size !== escalated.length || escalated.some((k) => !convokeCandidates(s, playerId).includes(k))) {
    reject('Escalate with different untapped creatures you control.');
  }
  // Zaffai and the Tempests: once each turn, an instant or sorcery from your hand without paying its mana cost.
  if (choice.freeCastSource) {
    if (from !== 'hand' || !freeCastSources(s, playerId, c).includes(choice.freeCastSource)) reject("That permanent's free cast isn't available for this spell now.");
    if (alternative || x > 0) reject('A spell cast without paying its mana cost has X 0 and no alternative cost.');
    s.cards[choice.freeCastSource]!.freeCastTurn = s.turnNumber;
  }
  // Casualty N (rule 702.153a): "As you cast that spell, you may sacrifice a creature with power N or greater" (an optional additional cost).
  const casualty = choice.casualty;
  if (casualty !== undefined) {
    const n = spellCasualty(s, playerId, def);
    if (n === undefined) reject(`${def.name} doesn't have casualty.`);
    if (!casualtyCandidates(s, playerId, n).includes(casualty) || (choice.costCards ?? []).includes(casualty)) reject(`For casualty ${n}, sacrifice another creature you control with power ${n} or greater.`);
  }
  let cost = spellCost(s, def, from, targets, c, alternative, x, { kicks, ...(choice.offspring ? { offspring: true } : {}), player: playerId, ...(choice.freeCastSource ? { freeCastSource: choice.freeCastSource } : {}), ...(choice.payNormally ? { payNormally: true } : {}), ...(group ? { castGroup: group.id } : {}), ...(choice.graveyardSource ? { graveyardSource: choice.graveyardSource } : {}), ...(choice.forageCast ? { forageCast: true } : {}), ...(choice.adventure ? { adventure: true } : {}), ...(choice.mode !== undefined ? { mode: choice.mode } : {}), ...(choice.modes ? { modes: choice.modes } : {}) });
  const additionalMana = additionalManaFor(def, costCards);
  if (additionalMana) cost = addCosts(cost, parseManaCost(additionalMana));
  const sacrificing = !!def.additionalCost?.sacrifice || (!!def.kickerSacrifice && kicks > 0);
  // Convoke and delve pay part of the cost with creatures and graveyard cards.
  const convoked = (choice.convoke ?? []).map((cid) => card(s, cid));
  if (convoked.length > 0) {
    if (!def.convoke) reject(`${def.name} doesn't have convoke.`);
    const able = convokeCandidates(s, playerId);
    if (new Set(convoked).size !== convoked.length || convoked.some((k) => !able.includes(k) || escalated.includes(k))) {
      reject('Convoke with different untapped creatures you control (not ones tapped for escalate).');
    }
    // The player assigns each creature (rule 702.51a); without an assignment, the engine picks one the mana in the pool can pay.
    const helpedGeneric = (choice.improvise?.length ?? 0) + (choice.delve?.length ?? 0);
    if (choice.convokePays) cost = assignedConvokeCost(s, cost, convoked, choice.convokePays);
    else cost = convokeCost(s, cost, convoked, (rest) => canPayFromPool(s, playerId, { ...rest, generic: Math.max(0, rest.generic - helpedGeneric) }, { lifeForB: choice.lifeForB, lifeForPhyrexian: choice.lifeForPhyrexian })) ?? reject('That is more creatures than the spell needs.');
  }
  const delved = choice.delve ?? [];
  const improvised = (choice.improvise ?? []).map((id) => card(s, id));
  if (improvised.length > 0) {
    if (!hasImprovise(s, playerId, c)) reject("That spell doesn't have improvise.");
    const able = improviseCandidates(s, playerId);
    if (new Set(improvised).size !== improvised.length || improvised.some((a) => !able.includes(a) || convoked.includes(a) || escalated.includes(a))) reject('Improvise with different untapped artifacts you control, tapping each only once.');
    if (improvised.length > cost.generic) reject('Improvise can pay only generic mana.');
    cost = { ...cost, generic: cost.generic - improvised.length };
  }
  if (delved.length > 0) {
    if (!def.delve) reject(`${def.name} doesn't have delve.`);
    const graveyard = player(s, playerId).graveyard;
    if (new Set(delved).size !== delved.length || delved.some((g) => g === id || !graveyard.includes(g))) {
      reject('Delve exiles different other cards from your graveyard.');
    }
    if (delved.length > cost.generic) reject('That is more cards than the spell needs.');
    cost = { ...cost, generic: cost.generic - delved.length };
  }
  const spentScryMana: CreatureScryMana[] = [];
  const use: ManaUse = { equipment: isEquipment(s, c), noncreatureSpell: !def.types.includes('creature'), artifact: def.types.includes('artifact'), restricted: [...spellManaRestrictions(def, from), ...creatureTypeRestrictions(s, playerId, def.types.includes('creature') ? (t) => definitionHasSubtype(def, t) : undefined)], spentOut: {}, ...(choice.lifeForB !== undefined ? { lifeForB: choice.lifeForB } : {}), ...(choice.lifeForPhyrexian ? { lifeForPhyrexian: choice.lifeForPhyrexian } : {}) };
  // Sunburst granted to this spell: Lux Artillery (artifact creature spells), Solar Array (your next artifact spell this turn).
  const grantedSunburst = !def.sunburst && (
    battlefield(s).some((src) => src.controller === playerId && !src.phasedOut && (defOf(s, src).statics ?? []).some((st) => st.grantSunburst && matchesObject(s, st.grantSunburst, c, { controller: playerId, source: src.id }, playerId, def)))
    || (def.types.includes('artifact') && player(s, playerId).nextArtifactSunburstTurn === s.turnNumber));
  if (grantedSunburst && def.types.includes('artifact')) delete player(s, playerId).nextArtifactSunburstTurn;
  // Converge: pay generic mana with colors not spent yet, while the pool still covers the cost.
  if (def.converge || def.sunburst || grantedSunburst) {
    for (const color of COLORS) {
      if (cost.generic === 0 || (cost[color] ?? 0) > 0) continue;
      const tried = { ...cost, generic: cost.generic - 1, [color]: 1 };
      if (canPayFromPool(s, playerId, tried, use)) cost = tried;
    }
  }
  if (c.isCommander) use.forCommander = true;
  const manaSpent = payMana(ctx, playerId, cost, use, spentScryMana);
  const colorsSpent = COLORS.filter((color) => (use.spentOut![color] ?? 0) > 0).length;
  if (alternative && def.alternativeCost?.life) changeLife(ctx, playerId, -def.alternativeCost.life);
  // "Flashback—{1}{U}, Pay 3 life" (Deep Analysis).
  if (way === 'flashback' && def.flashbackLife) {
    if (player(s, playerId).life < def.flashbackLife) reject("You don't have enough life to pay for its flashback.");
    changeLife(ctx, playerId, -def.flashbackLife);
  }
  // "As an additional cost, pay X life" (Toxic Deluge).
  if (def.additionalCost?.lifeX && x > 0) changeLife(ctx, playerId, -x);
  if (def.additionalCost?.orLife !== undefined && costCards.length === 0) changeLife(ctx, playerId, -def.additionalCost.orLife);
  if ((def.additionalCost?.forage || choice.forageCast) && costCards.length) payForage(ctx, playerId, costCards);
  for (const paid of costCards) {
    if (def.additionalCost?.chooseCreatureOrWarped || def.additionalCost?.forage || choice.forageCast) continue;
    // Behold: reveal it if it's in your hand; nothing else happens to it.
    if (def.additionalCost?.behold) {
      if (s.cards[paid]!.zone === 'hand') ctx.ev.push({ type: 'CardRevealed', player: playerId, card: paid, defId: s.cards[paid]!.defId });
      continue;
    }
    if (returnCost) moveCard(ctx, paid, 'hand');
    else if (exileCost || way === 'escape' || (def.additionalCost?.exileGraveyard && way !== 'flashback')) moveCard(ctx, paid, 'exile');
    else if (way === 'flashback' && def.flashbackTapCreatures) tap(ctx, s.cards[paid]!);
    else if (def.additionalCost?.sacrificeX) sacrifice(ctx, paid);
    else if (sacrificing && def.kickerReturnsToHand && kicks > 0 && !def.additionalCost?.sacrifice) moveCard(ctx, paid, 'hand');
    else if (sacrificing) sacrifice(ctx, paid);
    else discard(ctx, paid, true);
  }
  for (const paid of permissionDiscards) discard(ctx, paid, true);
  if (casualty !== undefined) sacrifice(ctx, casualty);
  for (const k of convoked) tap(ctx, k);
  for (const k of escalated) tap(ctx, k);
  for (const a of improvised) tap(ctx, a);
  for (const g of delved) moveCard(ctx, g, 'exile');
  // Edgar's permission is used up for this turn.
  const edgar = way === 'static' ? graveyardCastStatic(s, playerId, c, choice.graveyardSource, choice.adventure) : undefined;
  if (edgar && !edgar.unlimited) s.cards[edgar.source]!.graveyardCastTurn = s.turnNumber;
  if (edgar?.perPermanentType) markPermanentTypeUsed(s, s.cards[edgar.source]!, def, choice.permanentType);
  // Exploration Broodship: "by sacrificing a land in addition to paying its other costs".
  if (edgar?.sacrificeLand) {
    const land = choice.sacrificeLand ? s.cards[choice.sacrificeLand] : undefined;
    if (!land || land.zone !== 'battlefield' || land.controller !== playerId || !hasType(s, land, 'land')) reject('Sacrifice a land you control to cast it this way.');
    sacrifice(ctx, land.id);
  } else if (choice.sacrificeLand) reject('Nothing asks you to sacrifice a land for that spell.');
  // Noctis: "by paying 3 life in addition to paying their other costs".
  const citadelLife = from === 'library' && libraryTopCostsLife(s, playerId) ? manaValue(parseManaCost(def.manaCost)) : 0;
  const lifeToPay = (edgar?.payLife ?? 0) + citadelLife;
  if (lifeToPay > 0) {
    if (player(s, playerId).life < lifeToPay) reject(`You need ${lifeToPay} life to pay for that.`);
    changeLife(ctx, playerId, -lifeToPay);
  }
  if (from === 'command') {
    const casts = player(s, c.owner).commanderCasts;
    casts[id] = (casts[id] ?? 0) + 1;
  }

  // A group that allows more than one spell (Plargg and Nassari: up to two) loses this card and one use.
  if (group) s.castGroups = (group.remaining ?? 1) > 1
    ? s.castGroups!.map((g) => (g.id === group.id ? { ...g, remaining: (g.remaining ?? 1) - 1, cards: g.cards.filter((ref) => ref.card !== id) } : g))
    : s.castGroups!.filter(g=>g.id!==group.id);
  // Kefka: "each player who owns a spell you cast this way loses life equal to its mana value".
  // Kefka: "Then each player who owns a spell you cast this way loses life": after all of them are cast (see dropImmediatePermissions).
  if (permission?.ownerLosesLife) {
    const amount = manaValue(parseManaCost(def.manaCost));
    if (permission.immediate) s.deferredOwnerLoss = [...(s.deferredOwnerLoss ?? []), { by: playerId, owner: c.owner, amount }];
    else changeLife(ctx, c.owner, -amount);
  }
  // Emet-Selch: "Do this only once each turn": casting this way uses up the turn's once.
  if (permission?.onceMark && !s.triggeredThisTurn.includes(permission.onceMark)) s.triggeredThisTurn.push(permission.onceMark);
  const sacrificeLater = !!permission?.hasteSacrifice && def.types.includes('creature');
  moveCard(ctx, id, 'stack');
  // Bestow: it's an Aura spell from now on (rule 702.103b).
  if (alternative && def.alternativeCost?.bestow) c.bestowed = true;
  // Opal Palace: "it enters with a number of additional +1/+1 counters equal to the number of times it's been cast from the command zone this game".
  if (c.isCommander && (use.opalSpent ?? 0) > 0) c.extraCountersOnEnter = (c.extraCountersOnEnter ?? 0) + (player(s, c.owner).commanderCasts[id] ?? 0);
  if (choice.adventure) c.adventureSpell = true;
  if (from === 'graveyard') c.castFromGraveyard = true;
  const caster = player(s, playerId);
  // Storm: the spells every player cast before this one this turn.
  const spellsCastBefore = s.turnOrder.reduce((n, pid) => n + (s.players[pid]!.spellsCastThisTurn ?? 0), 0);
  caster.spellsCastThisTurn = (caster.spellsCastThisTurn ?? 0) + 1;
  // Alania: the kinds of spells cast this turn, as they were cast.
  caster.spellKindsThisTurn = [...(caster.spellKindsThisTurn ?? []), { card: id, types: [...def.types], subtypes: [...subtypesOf(s, c)] }];
  // Expend: the mana spent to cast spells this turn, before and with this one.
  const spentBefore = caster.manaSpentOnSpellsThisTurn ?? 0;
  if (manaSpent > 0) caster.manaSpentOnSpellsThisTurn = spentBefore + manaSpent;
  // Veil of Summer: "if an opponent has cast a blue or black spell this turn".
  for (const color of colorsOf(defOf(s, c))) if (!(caster.colorsCastThisTurn ?? []).includes(color)) caster.colorsCastThisTurn = [...(caster.colorsCastThisTurn ?? []), color];
  if (alternative && def.alternativeCost?.warp) {
    caster.warpedSpellTurn = s.turnNumber;
    s.voidTurn = s.turnNumber;
  }
  if (!def.types.includes('artifact')) caster.nonartifactSpellsThisTurn = (caster.nonartifactSpellsThisTurn ?? 0) + 1;
  if (!def.types.includes('creature')) caster.noncreatureSpellsThisTurn = (caster.noncreatureSpellsThisTurn ?? 0) + 1;
  if (def.types.includes('instant') || def.types.includes('sorcery')) caster.greatestInstantOrSorceryManaValueThisTurn = Math.max(caster.greatestInstantOrSorceryManaValueThisTurn ?? 0, s.cards[id] ? objectManaValue(s, s.cards[id]!) : 0);
  if (def.types.includes('instant') || def.types.includes('sorcery')) caster.instantOrSorcerySpellsThisTurn = (caster.instantOrSorcerySpellsThisTurn ?? 0) + 1;
  if ((parseManaCost(def.manaCost).x ?? 0) > 0) caster.xSpellsThisTurn = (caster.xSpellsThisTurn ?? 0) + 1;
  else if (def.supertypes?.includes('Legendary')) caster.legendaryCreatureSpellsThisTurn = (caster.legendaryCreatureSpellsThisTurn ?? 0) + 1;
  const hasteNext = player(s, playerId).nextCreatureHasteTurn;
  if (hasteNext !== undefined && def.types.includes('creature')) {
    if (hasteNext === s.turnNumber) c.hasteOnEnter = true;
    delete player(s, playerId).nextCreatureHasteTurn;
  }
  const next = player(s, playerId).nextCreatureCounters;
  if (next && def.types.includes('creature')) {
    // "When you next cast a creature spell this turn, that creature enters with N additional +1/+1 counters": a delayed trigger (rule 603.7).
    if (next.turn === s.turnNumber) {
      const from = next.source && s.cards[next.source] ? s.cards[next.source]! : c;
      s.triggerQueue.push({ source: from.id, ability: -1, controller: playerId, sourceZone: from.zone, sourceObject: from.zoneChanges ?? 0, subject: id, spec: { when: 'Reflexive', effects: [{ effect: 'SpellEntersWithCounters', target: 'You', amount: next.amount }] } });
    }
    delete player(s, playerId).nextCreatureCounters;
  }
  // Theorist's Proxy: "The next spell you cast this turn can't be countered."
  const uncounterable = player(s, playerId).nextSpellUncounterableTurn === s.turnNumber;
  if (uncounterable) delete player(s, playerId).nextSpellUncounterableTurn;
  const item: SpellItem = {
    id: newId(s, 's'),
    kind: 'spell',
    ...(uncounterable ? { uncounterable: true } : {}),
    ...(choice.adventure ? { adventure: true } : {}),
    card: id,
    controller: playerId,
    targets,
    targetObjects: targets.map(t => t.kind === 'card' ? s.cards[t.card]!.zoneChanges ?? 0 : null),
    ...(division ? { division } : {}),
    ...(choice.mode !== undefined ? { mode: choice.mode } : {}),
    ...(choice.modes ? { modes: [...choice.modes].sort((a, b) => a - b) } : {}),
    ...(alternative ? { alternative } : {}),
    castFrom: from,
    spellsCastBefore,
    ...(way === 'flashback' ? { flashback: true } : {}),
    // Woe Strider: "escapes with two +1/+1 counters on it".
    ...(way === 'escape' && def.escape?.counters ? { extraEntryCounters: def.escape.counters } : {}),
    manaSpent,
    // "The greatest power among creatures you controlled as you cast this spell" (Lifestream's Blessing).
    ...(JSON.stringify(def.effects ?? []).includes('greatestPowerAsCast') ? { greatestPowerAsCast: countOf(s, 'GreatestPowerAmongYourCreatures', playerId) } : {}),
    // Recorded for every spell: Converge counts its own colors, and Magmablood Archaic counts any instant's or sorcery's.
    colorsSpent,
    ...(grantedSunburst ? { sunburst: true } : {}),
    ...(x > 0 ? { x } : {}),
    ...(convoked.length > 0 ? { convoked: convoked.map((k) => k.id), convokedObjects: convoked.map((k) => k.zoneChanges ?? 0) } : {}),
    ...(kicks > 0 ? { kicks } : {}),
    ...(choice.offspring ? { offspringPaid: true } : {}),
    ...(choice.gift ? { gift: choice.gift } : {}),
    ...(casualty !== undefined ? { casualtyPaid: true } : {}),
    ...(permission?.exileAfter || group?.exileAfter ? { exileAfter: true } : {}),
    ...(permission?.asCopy ? { asTokenCopy: true } : {}),
    ...(permission?.bottomAfter ? { bottomAfter: true } : {}),
    ...(edgar?.paragon ? { paragonRider: true } : {}),
    ...((() => {
      // Uldaros Theorix: the spell's mana value comes out of the shared budget.
      const budget = permission?.budget ? (s.castBudgets ?? []).find((b) => b.id === permission.budget) : undefined;
      if (budget) budget.remaining -= objectManaValue(s, c);
      return {};
    })()),
    ...(edgar?.entersTapped ? { entersTapped: true } : {}),
    // Noctis, and Osteomancer Adept: "that creature enters with a finality counter on it".
    ...(edgar?.finality || choice.forageCast ? { finalityOnEnter: true as const } : {}),
    ...(sacrificeLater ? { sacrificeAtEndStep: true as const } : {}),
    ...(def.additionalCost?.chooseCreatureOrWarped && costCards[0] ? { chosenForCost: { card: costCards[0], power: s.cards[costCards[0]]!.zone === 'battlefield' ? powerOf(s, s.cards[costCards[0]]!) : (defOf(s, s.cards[costCards[0]]!).power ?? 0) } } : {}),
  };
  s.stack.push(item);
  // Check after the spell is on the stack: a commander cast from a hidden
  // zone can share its own type, and current battlefield subtype additions count.
  const sharesCommanderType = spentScryMana.length > 0 && def.types.includes('creature') && Object.values(s.cards).some(commander =>
    commander.isCommander && commander.owner === playerId && !commander.phasedOut &&
    !['hand', 'library'].includes(commander.zone) &&
    subtypesOf(s, commander).some(type => definitionHasSubtype(def, type)));
  // Casting the copy of a prepare spell unprepares its creature.
  if (c.prepareSpellOf) {
    const perm = s.cards[c.prepareSpellOf.card];
    if (perm?.prepared) {
      delete perm.prepared;
      ctx.ev.push({ type: 'Unprepared', card: perm.id, controller: perm.controller });
    }
  }
  s.cards[id]!.colorsSpentToCast = colorsSpent;
  ctx.ev.push({ type: 'SpellCast', castFrom: from, player: playerId, card: id, defId: c.defId, targets, manaSpent, ...(spentBefore > 0 ? { spentBefore } : {}), ...(c.faceDown ? { faceDown: faceDownCharacteristics(c).id } : {}),
    ...((() => {
      const units = [...(sharesCommanderType ? spentScryMana.filter((u) => !u.forCommander) : []), ...(c.isCommander ? spentScryMana.filter((u) => u.forCommander) : [])];
      return units.length ? { scryMana: units } : {};
    })()),
  });
  ctx.ev.push({ type: 'StackItemAdded', item: item.id, card: id });
}

/** What foretelling costs (rule 702.143a). */
export const FORETELL_COST: ManaCost = { generic: 2 };

/** Why this player can't foretell this card right now, or null if they can. */
export function foretellProblem(s: GameState, playerId: PlayerId, c: CardInstance): string | null {
  if (c.owner !== playerId || c.zone !== 'hand') return 'That card is not in your hand.';
  if (!defOf(s, c).foretell) return `${defOf(s, c).name} doesn't have foretell.`;
  if (s.activePlayer !== playerId) return 'You can only foretell during your turn.';
  if (!canPayFromPool(s, playerId, FORETELL_COST)) return 'Foretelling costs {2}. Add the mana first.';
  return null;
}

/** The restricted mana an activated ability's cost may use: artifact-ability mana, and mana for costs containing {X} (Elementalist's Palette). */
export function abilityRestrictions(s: GameState, c: CardInstance, spec: ActivatedSpec): ManaRestriction[] {
  return [...(hasType(s, c, 'artifact') ? ['artifactAbility' as const] : []), ...((parseManaCost(spec.cost.mana).x ?? 0) > 0 ? ['xCost' as const] : []),
    // Secluded Courtyard: "or activate an ability of a creature source of the chosen type".
    ...creatureTypeRestrictions(s, c.controller, hasType(s, c, 'creature') ? (t) => subtypesOf(s, c).includes(t) : undefined)];
}

/** Dividing N among targets (Grove's Bounty, Magma Opus): each target gets at least one, so no more targets than N. */
export function divideProblem(def: CardDefinition, choice: SpellChoice, targets: readonly Target[]): string | null {
  const effects = spellEffects(def, choice, targets.length);
  const slots = choosingEffects(effects);
  for (const d of effects.filter((e) => e.effect === 'DivideDamage' && e.amongTargets && e.amongGroup)) {
    const n = typeof d.amount === 'number' ? d.amount : d.amount && typeof d.amount === 'object' && 'of' in d.amount && d.amount.of === 'x' ? (choice.x ?? 0) : undefined;
    const chosen = slots.filter((e, i) => e.group === d.amongGroup && targets[i] && targets[i]!.kind !== 'none').length;
    if (n !== undefined && chosen > n) return `Choose at most ${n} target${n === 1 ? '' : 's'} to divide among.`;
  }
  return null;
}

/**
 * "Divided as you choose among any number of targets" (Fury, Magma Opus, Grove's Bounty; rules 601.2d, 603.3d): once
 * the targets are chosen, the target slots it's divided among (indices into the targets), how much there is, and
 * whether it's +1/+1 counters rather than damage. Undefined when nothing is divided (or the amount isn't known yet).
 */
export function divisionOf(effects: readonly EffectSpec[], targets: readonly Target[], x?: number): { slots: number[]; total: number; counters: boolean } | undefined {
  const d = effects.find((e) => e.effect === 'DivideDamage' && e.amongTargets);
  if (!d) return undefined;
  const total = typeof d.amount === 'number' ? d.amount : d.amount && typeof d.amount === 'object' && 'of' in d.amount && d.amount.of === 'x' ? (x ?? 0) : undefined;
  if (total === undefined) return undefined;
  const choosing = choosingEffects(effects);
  const slots = targets.flatMap((tg, i) => (tg.kind !== 'none' && choosing[i] && (!d.amongGroup || choosing[i]!.group === d.amongGroup) ? [i] : []));
  return { slots, total, counters: !!d.divideCounters };
}

/** Why `division` can't split it among the chosen targets (each gets at least 1, all of it is divided), or null. */
export function divisionProblem(div: { slots: readonly number[]; total: number }, division: readonly number[], targetCount: number): string | null {
  if (division.length !== targetCount) return 'Give one amount for each target.';
  for (let i = 0; i < targetCount; i++) {
    const n = division[i]!;
    if (!Number.isInteger(n)) return 'Divide it in whole amounts.';
    if (div.slots.includes(i) ? n < 1 : n !== 0) return 'Each target it is divided among gets at least 1.';
  }
  const sum = division.reduce((a, b) => a + b, 0);
  return sum === div.total ? null : `Divide exactly ${div.total}.`;
}

/**
 * The split when the player doesn't give one: 1 each, then damage enough to destroy each creature or planeswalker in
 * turn (the rest to the first player targeted, else the first target), or +1/+1 counters spread as evenly as possible.
 */
export function defaultDivision(s: GameState, div: { slots: readonly number[]; total: number; counters: boolean }, targets: readonly Target[]): number[] {
  const out = targets.map(() => 0);
  if (!div.slots.length) return out;
  for (const i of div.slots) out[i] = 1;
  let left = div.total - div.slots.length;
  if (left <= 0) return out;
  if (div.counters) {
    for (let k = 0; left > 0; k++, left--) out[div.slots[k % div.slots.length]!]! += 1;
    return out;
  }
  for (const i of div.slots) {
    const tg = targets[i];
    const c = tg?.kind === 'card' ? s.cards[tg.card] : undefined;
    if (!c) continue;
    const lethal = isCreatureOnBattlefield(s, c) ? toughnessOf(s, c) - c.damage : countersOf(c, 'loyalty');
    const extra = Math.min(left, Math.max(0, lethal - 1));
    out[i]! += extra;
    left -= extra;
  }
  out[div.slots.find((i) => targets[i]?.kind === 'player') ?? div.slots[0]!]! += left;
  return out;
}

/** The division announced for a spell or ability putting `targets` on the stack: the player's, checked, or the default. */
export function announceDivision(s: GameState, effects: readonly EffectSpec[], targets: readonly Target[], x: number | undefined, division: readonly number[] | undefined): number[] | undefined {
  const div = divisionOf(effects, targets, x);
  if (!div || !div.slots.length) return undefined;
  if (division) {
    const problem = divisionProblem(div, division, targets.length);
    if (problem) reject(problem);
    return [...division];
  }
  return defaultDivision(s, div, targets);
}

/** Abstract Performance: the chosen opponent picks the pile that goes to the graveyard. */
function askPile(s: GameState, r: Resolving, opponent: PlayerId, source: InstanceId): void {
  s.pending = { kind: 'chooseOption', player: opponent, card: source, options: ['Face-down pile', 'Face-up pile'], resume: { kind: 'priority', player: r.item.controller, passes: 0 }, forResolution: 'pile' };
}

/** Plargg and Nassari: the chosen opponent picks a nonland card exiled this way (it can't be cast). */
function askDeny(s: GameState, r: Resolving, opponent: PlayerId, caster: PlayerId, ctx: Ctx): void {
  const pool = r.denyPool!;
  const nonland = pool.cards.filter((id) => s.cards[id]?.zone === 'exile' && !hasType(s, s.cards[id]!, 'land'));
  if (nonland.length) r.choiceQueue = [{ player: opponent, purpose: 'denyCast', cards: nonland, min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
  else grantDenyPool(ctx, r, caster, []);
}

/** "You may cast up to two spells from among the other cards exiled this way without paying their mana costs." */
function grantDenyPool(ctx: Ctx, r: Resolving, caster: PlayerId, denied: InstanceId[]): void {
  const s = ctx.s;
  const pool = r.denyPool!;
  const cards = pool.cards.filter((id) => !denied.includes(id) && s.cards[id]?.zone === 'exile' && isSpellCard(defOf(s, s.cards[id]!)));
  if (cards.length) s.castGroups = [...(s.castGroups ?? []), { id: newId(s, 'cast'), source: sourceOf(r.item), player: caster, turn: s.turnNumber, cards: cards.map((id) => ({ card: id, object: s.cards[id]!.zoneChanges ?? 0, zone: 'exile' as const })), free: true, immediate: true, remaining: pool.spells }];
  delete r.denyPool;
}

/** Why the player can't suspend this card now (rule 702.62a: any time they could cast it). */
export function suspendProblem(s: GameState, playerId: PlayerId, c: CardInstance): string | null {
  const def = defOf(s, c);
  if (c.owner !== playerId || c.zone !== 'hand') return 'That card is not in your hand.';
  if (!def.suspend) return `${def.name} doesn't have suspend.`;
  const instantSpeed = castsAtInstantSpeed(s, playerId, c, def);
  if (!instantSpeed && (s.activePlayer !== playerId || (s.step !== 'main1' && s.step !== 'main2') || s.stack.length > 0)) return 'You can suspend it only when you could cast it.';
  if (!canPayFromPool(s, playerId, parseManaCost(def.suspend.cost))) return `Suspending costs ${def.suspend.cost}. Add the mana first.`;
  return null;
}

/**
 * "Put the rest on the bottom of your library in any order": the player puts them on the bottom one at a time
 * (each under the ones before), choosing the next one while more than one is left.
 */
function queueBottomOrder(r: Resolving, playerId: PlayerId, rest: InstanceId[]): void {
  if (rest.length < 2) return;
  r.choiceQueue = [{ player: playerId, purpose: 'bottomOrder', cards: rest, min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
}

/** Suspend: pay its suspend cost and exile it with time counters (a special action, rule 116.2f). */
export function suspend(ctx: Ctx, playerId: PlayerId, id: InstanceId): void {
  const s = ctx.s;
  const c = card(s, id);
  const problem = suspendProblem(s, playerId, c);
  if (problem) reject(problem);
  const def = defOf(s, c);
  payMana(ctx, playerId, parseManaCost(def.suspend!.cost));
  moveCard(ctx, id, 'exile');
  setCounters(c, 'time', def.suspend!.count);
  c.suspended = true;
}

/** Foretell: pay {2} and exile the card face down (a special action, rule 116.2h). */
export function foretell(ctx: Ctx, playerId: PlayerId, id: InstanceId): void {
  const s = ctx.s;
  const c = card(s, id);
  const problem = foretellProblem(s, playerId, c);
  if (problem) reject(problem);
  payMana(ctx, playerId, FORETELL_COST);
  moveCard(ctx, id, 'exile', { silent: true });
  c.foretoldTurn = s.turnNumber;
  ctx.ev.push({ type: 'Foretold', player: playerId, card: id });
}

/** Forge Anew: whether the player may equip at any time during their own turn. */
function equipAnyTime(s: GameState, playerId: PlayerId): boolean {
  return s.activePlayer === playerId && battlefield(s).some((c) => c.controller === playerId && (defOf(s, c).statics ?? []).some((st) => st.equipAnyTimeYourTurn));
}

/** What activating an ability costs with these targets (equip discounts depend on the target). */
export function abilityCost(s: GameState, spec: ActivatedSpec, targets: Target[], source?: CardInstance, x = 0): ManaCost {
  let cost = parseManaCost(spec.cost.mana);
  if (cost.x) {
    const { x: perX, ...rest } = cost;
    cost = { ...rest, generic: rest.generic + x * perX };
  }
  // Rydia: "Return target Saga card with mana value X": X is paid as the target's mana value.
  if (spec.xIsTargetManaValue && targets[0]?.kind === 'card' && s.cards[targets[0].card]) cost = { ...cost, generic: cost.generic + objectManaValue(s, s.cards[targets[0].card]!) };
  // "This ability costs {1} less to activate for each Town you control" (Qiqirn Merchant).
  if (spec.costReductionPerMatching && source) {
    const f = spec.costReductionPerMatching;
    cost = reduceGeneric(cost, battlefield(s).filter((c) => c.controller === source.controller && !c.phasedOut && matchesObject(s, f, c, { controller: source.controller, source: source.id })).length);
  }
  // "This ability costs {N} less to activate if ..." (Starport Security, Survey Mechan, Thaumaton Torpedo).
  if (spec.costReduction && source) {
    const cr = spec.costReduction;
    const pid = source.controller;
    const ok = (!cr.ifYouControl || battlefield(s).some((c) => c.controller === pid && !c.phasedOut && matchesObject(s, cr.ifYouControl, c, { controller: pid, source: source.id })))
      && (!cr.ifAttackedWithSpacecraftThisTurn || s.players[pid]!.spacecraftAttackedTurn === s.turnNumber);
    if (ok) cost = reduceGeneric(cost, cr.generic * (cr.perCount ? countOf(s, cr.perCount, pid, source.id) : 1));
  }
  // Puresteel Paladin's metalcraft: "Equipment you control have equip {0}".
  if (spec.equip && source) {
    const yours = battlefield(s).filter((c) => c.controller === source.controller);
    const artifacts = yours.filter((c) => hasType(s, c, 'artifact')).length;
    for (const other of yours) {
      const e = (defOf(s, other).statics ?? []).find((st) => st.equipCost)?.equipCost;
      if (e && artifacts >= e.ifArtifactsAtLeast) cost = parseManaCost(e.mana);
    }
  }
  const t = targets[0];
  if (spec.equip && source && defOf(s, source).equipCostsLess) cost = reduceGeneric(cost, defOf(s, source).equipCostsLess!);
  if (spec.equip && t?.kind === 'card' && s.cards[t.card]) {
    cost = reduceGeneric(cost, defOf(s, s.cards[t.card]!).equipDiscount ?? 0);
    if (source && defOf(s, source).equipLessPerTargetCounter) cost = reduceGeneric(cost, s.cards[t.card]!.counters ?? 0);
  }
  // Forge Anew: the first equip ability you activate during each of your turns costs {0}.
  if (spec.equip && source && s.activePlayer === source.controller && player(s, source.controller).equipActivatedTurn !== s.turnNumber &&
      battlefield(s).some((c) => c.controller === source.controller && (defOf(s, c).statics ?? []).some((st) => st.firstEquipFreeEachTurn))) {
    cost = { generic: 0 };
  }
  if (source) {
    const who = source.controller;
    if (s.activePlayer === who && player(s, who).friendlyTargetAbilityTurn !== s.turnNumber &&
        targets.some((t) => t.kind === 'card' && isCreatureOnBattlefield(s, s.cards[t.card]) && s.cards[t.card]!.controller === who)) {
      for (const permanent of battlefield(s).filter((c) => c.controller === who)) {
        for (const st of defOf(s, permanent).statics ?? []) cost = reduceGeneric(cost, st.firstFriendlyTargetActivationDiscount ?? 0);
      }
    }
  }
  return cost;
}

/** Why this ability can't be activated right now, ignoring mana and targets, or null if it can. */
export function activationProblem(s: GameState, playerId: PlayerId, c: CardInstance, spec: ActivatedSpec, index?: number): string | null {
  const zone = spec.zone ?? 'battlefield';
  if (zone === 'battlefield' && (c.zone !== 'battlefield' || c.controller !== playerId)) {
    return 'You do not control that permanent.';
  }
  if (zone === 'battlefield' && !spec.turnFaceUp && staticRule(s, c, 'cantActivateAbilities')) return "That permanent's activated abilities can't be activated.";
  // Petrified Hamlet: sources with the chosen name (in any zone) can't activate abilities other than mana abilities.
  if (!spec.effects.every((e) => e.effect === 'AddMana') && battlefield(s).some((x) => !x.phasedOut && x.chosenOption === defOf(s, c).name && (defOf(s, x).statics ?? []).some((st) => st.chosenNameCantActivate))) return 'Abilities of sources with that name can’t be activated.';
  if (spec.stationLevel !== undefined && (c.namedCounters?.charge ?? 0) < spec.stationLevel) return `That needs ${spec.stationLevel} or more charge counters.`;
  if (spec.loyalty !== undefined) {
    const anyTime = player(s, playerId).jaceLoyaltyAnyTimeTurn === s.turnNumber && subtypesOf(s, c).includes('Jace');
    if (!anyTime && !canActAtSorcerySpeed(s, playerId)) return 'Loyalty abilities can only be activated in your main phase with an empty stack.';
    if (c.loyaltyActivatedTurn === s.turnNumber) return 'Only one loyalty ability of a planeswalker can be activated each turn.';
    if (spec.loyalty < 0 && (c.namedCounters?.loyalty ?? 0) < -spec.loyalty) return `That needs ${-spec.loyalty} loyalty.`;
  }
  if (spec.ifOpponentHitByLegendary && !(s.combatDamageHistory ?? []).some((h) => h.legendary && h.player !== playerId && h.sourceController === playerId)) {
    return 'Only after an opponent was dealt combat damage by a legendary creature this turn.';
  }
  // Commander ninjutsu (Yuriko): from your hand or the command zone.
  if (zone === 'hand' && !(c.owner === playerId && (c.zone === 'hand' || (spec.alsoFromCommandZone && c.zone === 'command')))) return 'That card is not in your hand.';
  if (zone === 'graveyard' && (c.zone !== 'graveyard' || c.owner !== playerId)) return 'That card is not in your graveyard.';
  if (spec.cost.exileGraveyard && graveyardCostCandidates(s, playerId, spec, c.id).length < spec.cost.exileGraveyard.amount) return 'Not enough creature cards in your graveyard to exile.';
  if (spec.cost.mill && player(s, playerId).library.length < spec.cost.mill) return 'Not enough cards in your library to mill for that cost.';
  if (spec.cost.life !== undefined && player(s, playerId).life < spec.cost.life) return "You don't have enough life to pay.";
  if (spec.cost.lifeCommanderColors && player(s, playerId).life < commanderColorCount(s, playerId)) return "You don't have enough life to pay.";
  if (spec.oncePerTurn && index !== undefined && c.activatedTurns?.[index] === s.turnNumber) return 'That can be activated only once each turn.';
  if (spec.exhaust && index !== undefined && c.exhausted?.includes(index)) return 'That exhaust ability has already been activated.';
  if (spec.onlyOnce && index !== undefined && c.exhausted?.includes(index)) return 'That ability can be activated only once.';
  if (spec.ifLoyaltyAmongAtLeast && battlefield(s).filter((x) => x.controller === playerId && !x.phasedOut && subtypesOf(s, x).includes(spec.ifLoyaltyAmongAtLeast!.subtype)).reduce((n, x) => n + (x.namedCounters?.loyalty ?? 0), 0) < spec.ifLoyaltyAmongAtLeast.atLeast) return 'Not enough loyalty among your planeswalkers of that type.';
  if (spec.ifThreshold && player(s, playerId).graveyard.length < 7) return 'That can be activated only if there are seven or more cards in your graveyard.';
  if (spec.ifOpponentLostLifeThisTurn && !opponentLostLifeThisTurn(s, playerId)) return 'That can be activated only if an opponent lost life this turn.';
  if (spec.ifSubtypeEnteredThisTurn) {
    const seen = player(s, playerId).enteredSubtypes;
    const entered = seen?.turn === s.turnNumber && (seen.everyCreatureType || spec.ifSubtypeEnteredThisTurn.some((t) => seen.subtypes.includes(t)));
    if (!entered) return `That can be activated only if a ${spec.ifSubtypeEnteredThisTurn.slice(0, -1).join(', ')}${spec.ifSubtypeEnteredThisTurn.length > 1 ? ', or ' : ''}${spec.ifSubtypeEnteredThisTurn.at(-1)} entered the battlefield under your control this turn.`;
  }
  if (spec.yourTurn && s.activePlayer !== playerId) return 'That can only be activated during your turn.';
  if (spec.duringCombat && !['beginCombat', 'declareAttackers', 'declareBlockers', 'combatDamage', 'endCombat'].includes(s.step)) return 'That can be activated only during combat.';
  if (spec.ifAttackedThisTurn && c.attackedTurn !== s.turnNumber) return 'That can be activated only if this creature attacked this turn.';
  if (spec.sorcerySpeed && !canActAtSorcerySpeed(s, playerId) && !(spec.equip && equipAnyTime(s, playerId))) {
    return 'That can only be activated in your main phase with an empty stack.';
  }
  if (spec.cost.exileGranter && s.cards[spec.grantedBy ?? '']?.zone !== 'battlefield') return 'The permanent that gives this ability is gone.';
  if (!spec.turnFaceUp && combatLocked(s)) return "Players can't activate abilities during combat.";
  if (spec.ifOpponentDealtNoncombatDamageThisTurn && !s.turnOrder.some((pid) => pid !== playerId && s.players[pid]!.noncombatDamageTurn === s.turnNumber)) return 'That can be activated only if an opponent has been dealt noncombat damage this turn.';
  if (spec.ifScriedOrSurveiledThisTurn && s.players[playerId]!.scriedOrSurveiledTurn !== s.turnNumber) return "That can be activated only if you've scried or surveilled this turn.";
  if (spec.ifCardsLeftGraveyardOrFoodSacrificed !== undefined) {
    const p = s.players[playerId]!;
    const left = p.cardsLeftGraveyard?.turn === s.turnNumber ? p.cardsLeftGraveyard.count : 0;
    if (left < spec.ifCardsLeftGraveyardOrFoodSacrificed && p.sacrificedFoodTurn !== s.turnNumber) return `That can be activated only if ${spec.ifCardsLeftGraveyardOrFoodSacrificed} or more cards left your graveyard this turn or if you've sacrificed a Food this turn.`;
  }
  if (spec.classLevelTo !== undefined && (c.classLevel ?? 1) !== spec.classLevelTo - 1) return `That needs it to be level ${spec.classLevelTo - 1}.`;
  if (spec.ifCardsInHandAtLeast !== undefined && s.players[playerId]!.hand.length < spec.ifCardsInHandAtLeast) return `That can be activated only if you have ${spec.ifCardsInHandAtLeast} or more cards in your hand.`;
  if (spec.ifCardsInHandExactly !== undefined && s.players[playerId]!.hand.length !== spec.ifCardsInHandExactly) return `That can be activated only if you have exactly ${spec.ifCardsInHandExactly} cards in your hand.`;
  if (spec.ifCastInstantOrSorceryThisTurn && !s.players[playerId]!.instantOrSorcerySpellsThisTurn) return "That can be activated only if you've cast an instant or sorcery spell this turn.";
  if (spec.ifSourcePowerAtLeast !== undefined && (c.zone !== 'battlefield' || powerOf(s, c) < spec.ifSourcePowerAtLeast)) return `That can be activated only if its power is ${spec.ifSourcePowerAtLeast} or greater.`;
  if (spec.ifYouControl) {
    const meets = (x: CardInstance) => x.controller === playerId && !x.phasedOut && matchesObject(s, spec.ifYouControl, x, { controller: playerId, source: c.id });
    if (battlefield(s).filter(meets).length < (spec.ifYouControlAtLeast ?? 1)) return "You don't meet the condition to activate that.";
  }
  if (spec.cost.tap) {
    if (c.tapped) return 'That permanent is already tapped.';
    if (hasType(s, c, 'creature') && c.summoningSick && !hasKeyword(s, c, 'Haste')) {
      return 'Creatures with summoning sickness can’t use tap abilities.';
    }
  }
  if (defOf(s, c).notBuilt) return `${defOf(s, c).name} isn't built yet.`;
  return null;
}

/** Which counter a "remove a counter" cost takes when any kind will do: the least useful one first. */
const COUNTER_COST_ORDER: AnyCounter[] = ['stun', 'page', 'soul', '+1/+1', 'flying', 'shield'];

function counterToRemove(c: CardInstance, kind: AnyCounter | undefined): AnyCounter | undefined {
  if (kind) return countersOf(c, kind) > 0 ? kind : undefined;
  return COUNTER_COST_ORDER.find((k) => countersOf(c, k) > 0) ?? allCounters(c)[0]?.[0];
}

/**
 * "Remove a counter" (of any kind) from a permanent with several kinds: the kinds
 * the player may choose, least useful first (empty: nothing to choose).
 */
export function counterKindChoices(s: GameState, spec: ActivatedSpec, source: InstanceId, costCards: InstanceId[]): AnyCounter[] {
  const rc = spec.cost.removeCounter;
  if (!rc || rc.counter || rc.amountX) return [];
  const from = s.cards[rc.from ? costCards[0]! : source];
  if (!from) return [];
  const kinds = allCounters(from).filter(([, n]) => n >= (rc.amount ?? 1)).map(([k]) => k);
  const rank = (k: AnyCounter) => { const i = COUNTER_COST_ORDER.indexOf(k); return i < 0 ? COUNTER_COST_ORDER.length : i; };
  return kinds.length > 1 ? kinds.sort((a, b) => rank(a) - rank(b)) : [];
}

/** Permanents a player could remove a counter from for a "remove a counter from a permanent you control" cost. */
export function counterCostCandidates(s: GameState, playerId: PlayerId, spec: ActivatedSpec, source: InstanceId): InstanceId[] {
  const rc = spec.cost.removeCounter;
  if (!rc?.from) return [];
  return battlefield(s)
    .filter((c) => c.controller === playerId && matchesObject(s, rc.from, c, { controller: playerId, source }) && counterToRemove(c, rc.counter))
    .map((c) => c.id);
}

/**
 * "Remove X counters from an artifact or creature you control" (Moxite Refinery) and "Remove N counters from
 * among ..." (Tekuthal): every counter the cost could take, by permanent and kind (rule 118.3: the player chooses).
 */
export function counterRemovalPool(s: GameState, playerId: PlayerId, spec: ActivatedSpec, source: InstanceId, costCards: readonly InstanceId[]): CounterPoolEntry[] {
  const rc = spec.cost.removeCounter;
  const from = rc?.amountX ? [s.cards[rc.from ? costCards[0]! : source]].filter((c): c is CardInstance => !!c) : spec.cost.removeCountersAmong ? counterPool(s, playerId, spec, source) : [];
  return from.flatMap((c) => allCounters(c).filter(([kind, n]) => n > 0 && (!rc?.amountX || !rc.counter || kind === rc.counter)).map(([kind, count]) => ({ card: c.id, kind, count })));
}

/** The counters taken when the player doesn't say: the least useful kinds first, from the permanent with the most counters. */
export function defaultCounterRemovals(pool: readonly CounterPoolEntry[], amount: number): CounterRemoval[] {
  const left = pool.map((e) => ({ ...e }));
  const rank = (k: AnyCounter) => { const i = COUNTER_COST_ORDER.indexOf(k); return i < 0 ? COUNTER_COST_ORDER.length : i; };
  const out: CounterRemoval[] = [];
  for (let i = 0; i < amount; i++) {
    const totals = new Map<InstanceId, number>();
    for (const e of left) totals.set(e.card, (totals.get(e.card) ?? 0) + e.count);
    const most = [...totals.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
    const e = left.filter((x) => x.card === most && x.count > 0).sort((a, b) => rank(a.kind) - rank(b.kind))[0];
    if (!e) break;
    e.count--;
    out.push({ card: e.card, kind: e.kind });
  }
  return out;
}

/** Why the chosen counters can't pay a "remove counters" cost, or null. */
function counterRemovalsProblem(pool: readonly CounterPoolEntry[], removals: readonly CounterRemoval[], amount: number): string | null {
  if (removals.length !== amount) return `Choose ${amount} counter${amount === 1 ? '' : 's'} to remove.`;
  for (const e of removals) {
    const there = pool.find((p) => p.card === e.card && p.kind === e.kind)?.count ?? 0;
    if (removals.filter((x) => x.card === e.card && x.kind === e.kind).length > there) return `There aren't that many ${e.kind} counters there to remove.`;
  }
  return null;
}

/** Why an ability's discard or sacrifice cost can't be paid right now, or null. */
/** Summoning-sick creatures may crew: this cost does not use their tap symbol. */
function crewCandidates(s: GameState, playerId: PlayerId, source: InstanceId): CardInstance[] {
  return battlefield(s).filter(c => c.id !== source && c.controller === playerId && !c.tapped && isCreatureOnBattlefield(s,c));
}

/** Your other permanents that a "remove counters from among" cost can take counters from. */
function counterPool(s: GameState, playerId: PlayerId, spec: ActivatedSpec, source: InstanceId): CardInstance[] {
  const among = spec.cost.removeCountersAmong;
  if (!among) return [];
  return battlefield(s).filter((c) => c.id !== source && c.controller === playerId && !c.phasedOut && totalCounters(c) > 0 && matchesObject(s, among.filter, c, { controller: playerId, source }));
}

export function costCardProblem(s: GameState, playerId: PlayerId, c: CardInstance, spec: ActivatedSpec): string | null {
  const among = spec.cost.removeCountersAmong;
  if (among && counterPool(s, playerId, spec, c.id).reduce((n, k) => n + totalCounters(k), 0) < among.amount) return `There aren't ${among.amount} counters among your other permanents to remove.`;
  const rc = spec.cost.removeCounter;
  if (rc && (rc.from ? counterCostCandidates(s, playerId, spec, c.id).length === 0 : !counterToRemove(c, rc.counter) || countersOf(c, counterToRemove(c, rc.counter)!) < (rc.amount ?? 1))) {
    return 'There is no counter to remove for that.';
  }
  if (spec.cost.sacrifice && sacrificeCandidates(s, playerId, spec.cost.sacrifice, c.id).length < (spec.cost.sacrificeCount ?? 1)) return 'You have nothing to sacrifice for that.';
  if (spec.cost.forage && !canForage(s, playerId)) return "You can't forage: you have no Food and fewer than three cards in your graveyard.";
  if (spec.cost.returnUnblockedAttacker && unblockedAttackers(s, playerId).length === 0) return 'You have no unblocked attacker to return.';
  if (spec.cost.returnToHand && sacrificeCandidates(s, playerId, spec.cost.returnToHand.filter, c.id).length < spec.cost.returnToHand.count) return `You don't control ${spec.cost.returnToHand.count} of them to return.`;
  if (spec.cost.tapUntapped && !spec.cost.tapUntapped.countX && tapCostCandidates(s, playerId, spec, c.id).length < spec.cost.tapUntapped.count) return 'Not enough untapped matching permanents to tap.';
  if (spec.cost.crew !== undefined && crewCandidates(s,playerId,c.id).reduce((sum,k)=>sum+Math.max(0,powerOf(s,k)),0) < spec.cost.crew) return 'Not enough untapped creature power to crew.';
  if (spec.cost.station && crewCandidates(s, playerId, c.id).length === 0) return 'You have no other untapped creature to tap for station.';
  const n = spec.cost.discard ?? 0;
  if (n > 0 && discardCandidates(s, playerId, c.id, spec.cost.discardFilter).length < n) return spec.cost.discardFilter ? "You don't have a matching card to discard." : "You don't have enough cards to discard.";
  return null;
}

/** The basic land types (rule 205.3i). */
const BASIC_LAND_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];

/** Retrace's extra cost: a land card. */
export const RETRACE_DISCARD: ObjectFilter = { types: ['land'] };

/** Other cards in your hand that could pay a discard cost (matching `filter`, if any). */
/** Close Encounter's additional cost: a creature you control, or a warped creature card you own in exile. */
export function encounterChoices(s: GameState, playerId: PlayerId): InstanceId[] {
  const mine = battlefield(s).filter((c) => c.controller === playerId && !c.phasedOut && isCreatureOnBattlefield(s, c)).map((c) => c.id);
  const warped = s.players[playerId]!.exile.filter((id) => s.cards[id]!.owner === playerId && s.cards[id]!.warpExiledTurn !== undefined && defOf(s, s.cards[id]!).types.includes('creature'));
  return [...mine, ...warped];
}

export function discardCandidates(s: GameState, playerId: PlayerId, source: InstanceId, filter?: ObjectFilter): InstanceId[] {
  return player(s, playerId).hand.filter((id) => id !== source && (!filter || matchesObject(s, filter, s.cards[id]!, { controller: playerId, source })));
}

/** Activates a non-mana ability: pay its costs and put it on the stack (rule 602). */
/** Checks the cards chosen to pay a "discard N cards" cost: other cards in your hand. */
function checkDiscardCost(s: GameState, playerId: PlayerId, count: number, cards: InstanceId[], source: InstanceId, filter?: ObjectFilter): void {
  if (cards.length !== count) reject(count ? `Choose ${count} card(s) to discard.` : 'Nothing needs to be discarded.');
  const able = discardCandidates(s, playerId, source, filter);
  if (new Set(cards).size !== cards.length || cards.some((c) => !able.includes(c))) {
    reject(filter ? 'Discard a matching card from your hand.' : 'The cards to discard must be other cards in your hand.');
  }
}

/** Ninjutsu: attackers the player controls that weren't blocked, once blockers are declared. */
export function unblockedAttackers(s: GameState, playerId: PlayerId): InstanceId[] {
  const combat = s.combat;
  if (!combat || combat.blockersPending.length > 0 || !['declareBlockers', 'combatDamage', 'endCombat'].includes(s.step)) return [];
  return combat.attacks
    .filter((a) => s.cards[a.attacker]?.controller === playerId && !combat.blockedAttackers?.includes(a.attacker))
    .map((a) => a.attacker);
}

/**
 * Ways to pay a spell's sacrifice cost ("as an additional cost, sacrifice a
 * creature"; kicker—sacrifice when kicked): one list of permanents per way.
 * An empty list is "no sacrifice" (not kicked, or paying `orMana` instead).
 * No ways at all: the spell can't be cast.
 */
export function spellSacrificeChoices(s: GameState, playerId: PlayerId, def: CardDefinition, source: InstanceId, kicks: number): InstanceId[][] {
  const filter = def.additionalCost?.sacrifice ?? (kicks > 0 ? def.kickerSacrifice : undefined);
  if (!filter) return [[]];
  const ways = sacrificeCandidates(s, playerId, filter, source).map((id) => [id]);
  return def.additionalCost?.sacrifice && def.additionalCost.orMana ? [...ways, []] : ways;
}

/**
 * Casualty N (rule 702.153a) an instant or sorcery spell `playerId` casts has: "Each instant and sorcery spell you cast
 * has casualty 1" (Silverquill, the Disputant). Undefined: none. Several instances are one choice here (the smallest N).
 */
export function spellCasualty(s: GameState, playerId: PlayerId, def: CardDefinition): number | undefined {
  if (!def.types.includes('instant') && !def.types.includes('sorcery')) return undefined;
  let n: number | undefined;
  for (const p of battlefield(s)) {
    if (p.controller !== playerId || p.phasedOut) continue;
    for (const st of defOf(s, p).statics ?? []) {
      const k = st.yourInstantsAndSorceriesHave?.casualty;
      if (k !== undefined) n = n === undefined ? k : Math.min(n, k);
    }
  }
  return n;
}

/** Casualty N: "you may sacrifice a creature with power N or greater" (the creatures you control that can pay it). */
export function casualtyCandidates(s: GameState, playerId: PlayerId, n: number): InstanceId[] {
  return battlefield(s).filter((c) => c.controller === playerId && !c.phasedOut && isCreatureOnBattlefield(s, c) && powerOf(s, c) >= n).map((c) => c.id);
}

/** The mana a spell's additional cost adds for these cost cards ("or pay {2}" when nothing was sacrificed). */
export function additionalManaFor(def: CardDefinition, costCards: readonly InstanceId[]): string | undefined {
  return (def.additionalCost?.sacrifice || def.additionalCost?.behold || def.additionalCost?.exileGraveyard || def.additionalCost?.forage) && def.additionalCost.orMana && costCards.length === 0 ? def.additionalCost.orMana : undefined;
}

/** Behold a [subtype] (rule 701.4x): a permanent with it you control, or a card with it in your hand (not this one). */
export function beholdChoices(s: GameState, playerId: PlayerId, self: InstanceId, subtype: string): InstanceId[] {
  const p = player(s, playerId);
  const onField = p.battlefield.filter((id) => !s.cards[id]!.phasedOut && s.cards[id]!.controller === playerId && subtypesOf(s, s.cards[id]!).includes(subtype));
  const inHand = p.hand.filter((id) => id !== self && definitionHasSubtype(defOf(s, s.cards[id]!), subtype));
  return [...onField, ...inHand];
}

/** Ethersworn Canonist: whether this player may cast no more nonartifact spells this turn. */
export function nonartifactSpellLimited(s: GameState, playerId: PlayerId): boolean {
  return (s.players[playerId]!.nonartifactSpellsThisTurn ?? 0) > 0 && battlefield(s).some((c) => !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.oneNonartifactSpellEachTurn));
}

/** Lands a player may play this turn: one, plus Azusa's two more on their own turn (rule 305.2); none under Aggressive Mining. */
export function landDrops(s: GameState, playerId: PlayerId): number {
  if (battlefield(s).some((c) => c.controller === playerId && !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.cantPlayLands))) return 0;
  if (s.activePlayer !== playerId) return 1;
  const extra = s.players[playerId]!.extraLandDrops;
  let n = 1 + (extra?.turn === s.turnNumber ? extra.count : 0);
  for (const c of battlefield(s)) {
    if (c.controller !== playerId || c.phasedOut) continue;
    for (const st of defOf(s, c).statics ?? []) n += st.additionalLands ?? 0;
  }
  return n;
}

/** Permanents a player could sacrifice for a "Sacrifice a ..." cost (the source itself counts if it matches). */
export function sacrificeCandidates(s: GameState, playerId: PlayerId, filter: ObjectFilter, source: InstanceId): InstanceId[] {
  return battlefield(s)
    .filter((c) => c.controller === playerId && matchesObject(s, filter, c, { controller: playerId, source }))
    .map((c) => c.id);
}

/** Ways to pay an ability's "discard" or "sacrifice a ..." cost: one list of cards per way. */
function tapCostCandidates(s: GameState, playerId: PlayerId, spec: ActivatedSpec, source: InstanceId): InstanceId[] {
  const t = spec.cost.tapUntapped;
  return t ? battlefield(s).filter((c) => c.controller === playerId && !c.tapped && !c.phasedOut && matchesObject(s, t.filter, c, { controller: playerId, source })).map((c) => c.id) : [];
}

/** Heirloom Epic: the untapped creatures you control that could each pay {1} of an ability's generic mana instead. */
export function manaTapCreatureCandidates(s: GameState, playerId: PlayerId, source: InstanceId): InstanceId[] {
  return battlefield(s).filter((c) => c.id !== source && c.controller === playerId && !c.tapped && !c.phasedOut && hasType(s, c, 'creature')).map((c) => c.id);
}

function graveyardCostCandidates(s: GameState, playerId: PlayerId, spec: ActivatedSpec, source: InstanceId): InstanceId[] {
  return spec.cost.exileGraveyard ? player(s, playerId).graveyard.filter(id => matchesObject(s, spec.cost.exileGraveyard!.filter, s.cards[id]!, { controller: playerId, source })) : [];
}

export function costCardChoices(s: GameState, playerId: PlayerId, spec: ActivatedSpec, source: InstanceId): InstanceId[][] {
  // No way to pay at all (no counter to remove, nothing to sacrifice, too few cards to discard).
  if (costCardProblem(s, playerId, s.cards[source]!, spec)) return [];
  if (spec.cost.crew !== undefined) {
    const candidates=crewCandidates(s,playerId,source).filter(c=>powerOf(s,c)>0), out: InstanceId[][]=[];
    const walk=(start:number,picked:InstanceId[],power:number):void=>{
      if(out.length>=200)return;
      if(power>=spec.cost.crew!){out.push(picked);return;}
      for(let i=start;i<candidates.length && out.length<200;i++) walk(i+1,[...picked,candidates[i]!.id],power+powerOf(s,candidates[i]!));
    };
    walk(0,[],0);return out;
  }
  if (spec.cost.tapUntapped?.countX) {
    // Every untapped match, or none: the usual choices (any subset is accepted).
    const all = tapCostCandidates(s, playerId, spec, source);
    return all.length ? [all, []] : [[]];
  }
  if (spec.cost.tapUntapped) return subsets(tapCostCandidates(s, playerId, spec, source), spec.cost.tapUntapped.count, spec.cost.tapUntapped.count).slice(0, 50);
  // Heirloom Epic: tap no creatures, or one, up to one for each generic mana (any of them: the legal action's `costPool`).
  if (spec.cost.tapCreaturesForMana) {
    const pool = manaTapCreatureCandidates(s, playerId, source);
    const most = Math.min(pool.length, parseManaCost(spec.cost.mana).generic);
    return Array.from({ length: most + 1 }, (_, k) => pool.slice(0, k));
  }
  if (spec.cost.station) return crewCandidates(s, playerId, source).map((k) => [k.id]);
  if (spec.cost.exileGraveyard) return subsets(graveyardCostCandidates(s, playerId, spec, source), spec.cost.exileGraveyard.amount, spec.cost.exileGraveyard.amount);
  // Forage: each Food, or three graveyard cards (any three: the legal action's `costPool`).
  if (spec.cost.forage) return forageWays(s, playerId);
  if (spec.cost.sacrifice) {
    const n = spec.cost.sacrificeCount ?? 1;
    return n === 1 ? sacrificeCandidates(s, playerId, spec.cost.sacrifice, source).map((id) => [id]) : subsets(sacrificeCandidates(s, playerId, spec.cost.sacrifice, source), n, n);
  }
  if (spec.cost.returnUnblockedAttacker) return unblockedAttackers(s, playerId).map((id) => [id]);
  if (spec.cost.returnToHand) return subsets(sacrificeCandidates(s, playerId, spec.cost.returnToHand.filter, source), spec.cost.returnToHand.count, spec.cost.returnToHand.count);
  if (spec.cost.removeCounter?.from) return counterCostCandidates(s, playerId, spec, source).map((id) => [id]);
  // "Discard X cards": any number of them (capped by `subsets` for huge hands).
  if (spec.cost.discardX) { const hand = player(s, playerId).hand.filter((id) => id !== source); return subsets(hand, 0, hand.length); }
  const n = spec.cost.discard ?? 0;
  if (n === 0) return [[]];
  return subsets(discardCandidates(s, playerId, source, spec.cost.discardFilter), n, n);
}

/** Every subset of `items` with between `min` and `max` elements, in order (capped for huge hands). */
export function subsets<T>(items: readonly T[], min: number, max: number, cap = 200): T[][] {
  const out: T[][] = [];
  const walk = (start: number, picked: T[]) => {
    if (out.length >= cap) return;
    if (picked.length >= min) out.push([...picked]);
    if (picked.length === max) return;
    for (let i = start; i < items.length; i++) walk(i + 1, [...picked, items[i]!]);
  };
  walk(0, []);
  return out;
}

/** "Any number of target players" on an activated ability (Priest of Forgotten Gods): one "up to one" slot per possible target. */
export function expandAbilityTargets(s: GameState, spec: ActivatedSpec, controller: PlayerId, source: InstanceId): ActivatedSpec {
  if (!spec.effects.some((e) => e.anyNumberOfTargets)) return spec;
  return { ...spec, effects: spec.effects.flatMap((e) => {
    if (!e.anyNumberOfTargets) return [e];
    const slot = { ...e, anyNumberOfTargets: false, upTo: true, group: e.group ?? 'any' };
    const n = targetOptions(s, slot, controller, source).filter((t) => t.kind !== 'none').length;
    return Array.from({ length: n }, () => ({ ...slot }));
  }) };
}

export function activateAbility(
  ctx: Ctx,
  playerId: PlayerId,
  id: InstanceId,
  index: number,
  targets: Target[] = [],
  costCards: InstanceId[] = [],
  xChosen?: number,
  counterKind?: AnyCounter,
  counterRemovals?: CounterRemoval[],
  mode?: number,
  lifeForPhyrexian?: Partial<Record<PhyrexianColor, number>>,
): void {
  const s = ctx.s;
  const c = card(s, id);
  const sourceObject = c.zoneChanges ?? 0;
  const raw = activatedAbilities(defOf(s, c))[index];
  if (!raw) reject('That card has no such ability.');
  // "Choose one —": the mode is chosen as it's activated (rules 602.2b, 601.2b).
  if (raw.modes && (mode === undefined || !Number.isInteger(mode) || !raw.modes[mode])) reject('Choose a mode for that ability.');
  if (!raw.modes && mode !== undefined) reject('That ability has no modes.');
  const printed = activatedMode(raw, mode);
  const spec = expandAbilityTargets(s, printed, playerId, id);
  const problem = activationProblem(s, playerId, c, spec, index);
  if (problem) reject(problem);
  const hasX = !!parseManaCost(spec.cost.mana).x || !!spec.cost.removeCounter?.amountX || !!spec.loyaltyX;
  // X is chosen before the targets (rules 602.2b, 601.2b-c): "target ... with mana value X" (The Mycosynth Gardens) checks it.
  const targetX = hasX ? xChosen : spec.cost.discardX || spec.cost.tapUntapped?.countX ? costCards.length : undefined;
  checkTargets(s, spec.effects, targets, playerId, id, targetX !== undefined && Number.isInteger(targetX) ? { x: targetX } : {});
  const grouped = groupProblem(s, choosingEffects(spec.effects), targets);
  if (grouped) reject(grouped);
  if (spec.loyaltyX && (xChosen ?? 0) > (c.namedCounters?.loyalty ?? 0)) reject(`That needs ${xChosen} loyalty.`);
  if (!hasX && !spec.cost.discardX && !spec.cost.tapUntapped?.countX && xChosen !== undefined && xChosen !== 0) reject('That ability has no X to choose.');
  if (hasX && (xChosen === undefined || !Number.isInteger(xChosen) || xChosen < (spec.xMin ?? 0))) reject(`Choose a value for X${spec.xMin ? ` of at least ${spec.xMin}` : ''}.`);
  // Station: X is the power of the creature tapped for it (as the cost is paid).
  const stationCreature = spec.cost.station ? costCards[0] : undefined;
  if (spec.cost.station && (costCards.length !== 1 || !crewCandidates(s, playerId, id).some((k) => k.id === stationCreature))) reject('Choose another untapped creature you control to tap for station.');
  const x = spec.cost.discardX || spec.cost.tapUntapped?.countX ? costCards.length : spec.cost.station ? Math.max(0, combatPowerOf(s, s.cards[stationCreature!]!)) : hasX ? xChosen! : undefined;
  const creatureTargets = [...new Set(targets.flatMap((t) => t.kind === 'card' && isCreatureOnBattlefield(s, s.cards[t.card]) ? [t.card] : []))];
  for (const target of creatureTargets) ctx.ev.push({ type: 'AbilityTargeted', card: target, controller: s.cards[target]!.controller, source: id });
  const rc = spec.cost.removeCounter;
  if (spec.cost.crew !== undefined) {
    const candidates=crewCandidates(s,playerId,id).map(c=>c.id);
    if(new Set(costCards).size!==costCards.length || costCards.some(k=>!candidates.includes(k)) || costCards.reduce((sum,k)=>sum+powerOf(s,s.cards[k]!),0)<spec.cost.crew) reject('Choose other untapped creatures you control with enough total power to crew.');
  } else if (spec.cost.station) {
    // Checked above with X.
  } else if (spec.cost.tapUntapped) {
    const able = tapCostCandidates(s, playerId, spec, id);
    if ((!spec.cost.tapUntapped.countX && costCards.length !== spec.cost.tapUntapped.count) || new Set(costCards).size !== costCards.length || costCards.some((k) => !able.includes(k))) reject(`Choose ${spec.cost.tapUntapped.count} untapped matching permanents you control to tap.`);
  } else if (spec.cost.tapCreaturesForMana) {
    const able = manaTapCreatureCandidates(s, playerId, id);
    if (costCards.length > abilityCost(s, spec, targets, c, x ?? 0).generic || new Set(costCards).size !== costCards.length || costCards.some((k) => !able.includes(k))) reject('Tap different untapped creatures you control, at most one for each generic mana in the cost.');
  } else if (spec.cost.exileGraveyard) {
    const available = graveyardCostCandidates(s, playerId, spec, id);
    if (costCards.length !== spec.cost.exileGraveyard.amount || new Set(costCards).size !== costCards.length || costCards.some(card => !available.includes(card))) reject('Choose distinct matching creature cards from your graveyard to exile.');
  } else if (spec.cost.returnUnblockedAttacker) {
    if (costCards.length !== 1 || !unblockedAttackers(s, playerId).includes(costCards[0]!)) reject('Choose an unblocked attacker you control to return.');
  } else if (spec.cost.returnToHand) {
    const { count, filter } = spec.cost.returnToHand;
    const able = sacrificeCandidates(s, playerId, filter, id);
    if (costCards.length !== count || new Set(costCards).size !== count || costCards.some((k) => !able.includes(k))) reject(`Choose ${count} different matching permanents you control to return.`);
  } else if (spec.cost.forage) {
    const problem = forageProblem(s, playerId, costCards);
    if (problem) reject(problem);
  } else if (spec.cost.sacrifice) {
    const n = spec.cost.sacrificeCount ?? 1;
    const able = sacrificeCandidates(s, playerId, spec.cost.sacrifice, id);
    if (costCards.length !== n || new Set(costCards).size !== n || costCards.some((k) => !able.includes(k))) {
      reject(n === 1 ? 'Choose one permanent you control to sacrifice for that.' : `Choose ${n} different permanents you control to sacrifice for that.`);
    }
  } else if (rc?.from) {
    if (costCards.length !== 1 || !counterCostCandidates(s, playerId, spec, id).includes(costCards[0]!)) {
      reject('Choose a permanent you control to remove a counter from.');
    }
  } else {
    checkDiscardCost(s, playerId, spec.cost.discardX ? costCards.length : spec.cost.discard ?? 0, costCards, id, spec.cost.discardFilter);
  }
  if (rc && !rc.from && (!counterToRemove(c, rc.counter) || countersOf(c, counterToRemove(c, rc.counter)!) < (rc.amount ?? 1))) reject(`There ${rc.amount && rc.amount > 1 ? `aren't ${rc.amount} counters` : "is no counter"} to remove for that.`);
  const removalPool = counterRemovalPool(s, playerId, spec, id, costCards);
  // Heirloom Epic: each creature tapped pays {1} rather than mana.
  const manaCost = spec.cost.tapCreaturesForMana ? reduceGeneric(abilityCost(s, spec, targets, c, x ?? 0), costCards.length) : abilityCost(s, spec, targets, c, x ?? 0);
  payMana(ctx, playerId, manaCost, { equipment: spec.equip ?? false, artifact: hasType(s, c, 'artifact'), ...(abilityRestrictions(s, c, spec).length ? { restricted: abilityRestrictions(s, c, spec) } : {}), ...(lifeForPhyrexian ? { lifeForPhyrexian } : {}) });
  if (spec.equip && s.activePlayer === playerId) player(s, playerId).equipActivatedTurn = s.turnNumber;
  if (creatureTargets.some((target) => s.cards[target]!.controller === playerId)) player(s, playerId).friendlyTargetAbilityTurn = s.turnNumber;
  if (spec.cost.life) changeLife(ctx, playerId, -spec.cost.life);
  if (spec.cost.lifeCommanderColors && commanderColorCount(s, playerId) > 0) changeLife(ctx, playerId, -commanderColorCount(s, playerId));
  if (spec.oncePerTurn) c.activatedTurns = { ...c.activatedTurns, [index]: s.turnNumber };
  if (spec.exhaust || spec.onlyOnce) c.exhausted = [...(c.exhausted ?? []), index];
  if (spec.loyalty !== undefined) {
    c.loyaltyActivatedTurn = s.turnNumber;
    player(s, playerId).loyaltyActivatedTurn = s.turnNumber;
    if (spec.loyalty > 0) addCounters(ctx, id, spec.loyalty, playerId, 'loyalty');
    else if (spec.loyalty < 0) removeCounters(ctx, id, 'loyalty', -spec.loyalty);
    if (spec.loyaltyX && (xChosen ?? 0) > 0) removeCounters(ctx, id, 'loyalty', xChosen!);
  }
  if (spec.cost.tap) tap(ctx, c);
  for (const top of topOfLibrary(s, playerId, spec.cost.mill ?? 0)) moveCard(ctx, top, 'graveyard');
  if (spec.cost.tapUntapped || spec.cost.station || spec.cost.tapCreaturesForMana) for (const k of costCards) tap(ctx, s.cards[k]!);
  if (spec.cost.crew !== undefined) {
    for (const crew of costCards) tap(ctx,s.cards[crew]!);
    // "A Vehicle crewed by Balthier and Fran this turn".
    const prior = c.crewedByThisTurn?.turn === s.turnNumber ? c.crewedByThisTurn.by : [];
    c.crewedByThisTurn = { turn: s.turnNumber, by: [...new Set([...prior, ...costCards])] };
  }
  // "Remove X counters" and "remove N counters from among": the counters the player chose (rule 118.3).
  const removing = rc?.amountX ? (x ?? 0) : spec.cost.removeCountersAmong?.amount;
  if (removing !== undefined) {
    const pool = removalPool;
    if (pool.reduce((n, e) => n + e.count, 0) < removing) reject(rc?.amountX ? `There aren't ${x} counters on that to remove.` : 'There are no more counters to remove.');
    const chosen = counterRemovals ?? defaultCounterRemovals(pool, removing);
    const problem = counterRemovalsProblem(pool, chosen, removing);
    if (problem) reject(problem);
    for (const e of chosen) removeCounters(ctx, e.card, e.kind, 1);
  } else if (rc) {
    const from = s.cards[rc.from ? costCards[0]! : id]!;
    // Several kinds on it: the player chose which (counterKind); otherwise the only kind there is.
    const choices = counterKindChoices(s, spec, id, costCards);
    if (counterKind !== undefined && !choices.includes(counterKind) && counterToRemove(from, rc.counter) !== counterKind) reject(`There is no ${counterKind} counter to remove for that.`);
    if (counterKind === undefined && choices.length) reject(`Choose which kind of counter to remove: ${choices.join(', ')}.`);
    removeCounters(ctx, from.id, counterKind ?? counterToRemove(from, rc.counter)!, rc.amount ?? 1);
  }
  const exiledAsCost = spec.cost.exileGraveyard ? costCards.map(card => {
    moveCard(ctx, card, 'exile');
    return { card, object: s.cards[card]!.zoneChanges ?? 0 };
  }) : undefined;
  // Ninjutsu: the Ninja attacks whoever the returned creature was attacking.
  const ninjutsuDefender = spec.cost.returnUnblockedAttacker ? s.combat!.attacks.find((a) => a.attacker === costCards[0])!.defender : undefined;
  if (spec.cost.returnUnblockedAttacker) moveCard(ctx, costCards[0]!, 'hand');
  else if (spec.cost.returnToHand) for (const k of costCards) moveCard(ctx, k, 'hand');
  else if (spec.cost.sacrifice) for (const k of costCards) sacrifice(ctx, k);
  else if (spec.cost.forage) payForage(ctx, playerId, costCards);
  else if (!rc?.from && !spec.cost.returnToHand && !spec.cost.exileGraveyard && spec.cost.crew === undefined && !spec.cost.tapUntapped && !spec.cost.station && !spec.cost.tapCreaturesForMana) for (const discarded of costCards) discard(ctx, discarded, true);
  const sacrificedPower = spec.cost.sacrifice && costCards[0] ? Math.max(0, s.cards[costCards[0]]!.lastPower ?? 0) : undefined;
  const sacrificedManaValue = spec.cost.sacrifice && costCards[0] ? objectManaValue(s, s.cards[costCards[0]]!) : undefined;
  if (spec.cost.sacrificeThis) sacrifice(ctx, id);
  if (spec.cost.discardThis) moveCard(ctx, id, 'graveyard');
  if (spec.cost.exileThis) moveCard(ctx, id, 'exile');
  // "Exile The Dominion Bracelet": the Equipment that gives the creature this ability.
  if (spec.cost.exileGranter && spec.grantedBy) moveCard(ctx, spec.grantedBy, 'exile');
  if (spec.cost.returnThisToHand) moveCard(ctx, id, 'hand');
  // Morph: turning it face up is a special action; it doesn't use the stack (rule 702.37e).
  if (spec.turnFaceUp) {
    turnFaceUp(ctx, id, playerId);
    return;
  }

  const item: AbilityItem = {
    id: newId(s, 's'),
    kind: 'ability',
    source: id,
    from: 'activated',
    activatedSpec: structuredClone(spec),
    targetObjects: targets.map(t=>t.kind==='card' ? (s.cards[t.card]?.zoneChanges ?? 0) : null),
    ...(exiledAsCost ? { exiledAsCost } : {}),
    sourceObject,
    ability: index,
    sourceZone: c.zone,
    controller: playerId,
    targets,
    ...(ninjutsuDefender ? { defender: ninjutsuDefender } : {}),
    ...(x !== undefined ? { x } : {}),
    ...(sacrificedPower !== undefined ? { sacrificedPower, sacrificedManaValue } : {}),
  };
  s.stack.push(item);
  ctx.ev.push({ type: 'AbilityActivated', item: item.id, card: id, ability: index, controller: playerId, targets, ...(spec.loyalty !== undefined ? { loyalty: spec.loyalty } : {}) });
  ctx.ev.push({ type: 'StackItemAdded', item: item.id, card: id });
  // "When you cycle this card, ..." (Shark Typhoon): it triggers as the card is cycled (rule 702.29d) and goes on the
  // stack above the cycling ability, so it resolves first, even if the cycling ability is countered. Its X is the X
  // paid for cycling, fixed now.
  const cycled = spec.cycling ? defOf(s, c).cyclingEffects : undefined;
  if (cycled?.length) {
    const fixX = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(fixX)
      : v && typeof v === 'object' ? ((v as { of?: unknown }).of === 'x' && Object.keys(v).length === 1 ? (x ?? 0) : Object.fromEntries(Object.entries(v).map(([k, w]) => [k, fixX(w)])))
      : v;
    s.triggerQueue.push({ source: id, ability: -1, controller: playerId, sourceZone: c.zone, sourceObject: c.zoneChanges ?? 0, spec: { when: 'Cycled', effects: fixX(structuredClone(cycled)) as EffectSpec[] } });
  }
}

// ---------------------------------------------------------------------------
// Resolving
// ---------------------------------------------------------------------------

function controllerOfTarget(s: GameState, t: Target | undefined): PlayerId | null {
  if (!t || t.kind === 'none') return null;
  if (t.kind === 'ability') return s.stack.find((item) => item.kind === 'ability' && item.id === t.ability)?.controller ?? null;
  if (t.kind === 'player') return t.player;
  const c = s.cards[t.card];
  if (!c) return null;
  if (c.zone === 'stack') return s.stack.find((i) => i.kind === 'spell' && i.card === c.id)?.controller ?? c.owner;
  return c.zone === 'battlefield' ? c.controller : c.owner;
}

/** The objects and players one effect applies to. */
function resolveTargets(s: GameState, effect: EffectSpec, r: Resolving, chosen: Target | undefined): Target[] {
  const item = r.item;
  const toPlayers = (ids: PlayerId[]): Target[] => ids.map((id) => ({ kind: 'player', player: id }));
  const creatures = (pick: (c: CardInstance) => boolean): Target[] =>
    battlefield(s)
      .filter((c) => hasType(s, c, 'creature') && pick(c))
      .map((c) => ({ kind: 'card', card: c.id }));
  switch (effect.target) {
    case 'You':
      return toPlayers([item.controller]);
    case 'EachPlayer':
      return toPlayers(alivePlayers(s));
    case 'EachOpponent':
      return toPlayers(alivePlayers(s).filter((id) => id !== item.controller));
    case 'RandomOpponent': {
      const opponents = alivePlayers(s).filter((id) => id !== item.controller);
      return opponents.length > 0 ? toPlayers([opponents[randomInt(s, opponents.length)]!]) : [];
    }
    case 'EachOpponentCreature':
      return creatures((c) => c.controller !== item.controller);
    case 'EachCreatureYouControl':
      return creatures((c) => c.controller === item.controller);
    case 'This':
      // "This card" means the same object: it must still be where it was when the ability triggered.
      return item.kind === 'ability' && s.cards[item.source]!.zone === item.sourceZone
        ? [{ kind: 'card', card: item.source }]
        : [];
    case 'ThisCardFromBattlefield': {
      const c = item.kind === 'ability' ? s.cards[item.source] : undefined;
      return item.kind === 'ability' && c?.zone === 'graveyard' && (item.sourceObject === undefined || [item.sourceObject, item.sourceObject + 1].includes(c.zoneChanges ?? 0))
        ? [{ kind: 'card', card: item.source }]
        : [];
    }
    case 'PreviousTarget':
      return r.previousTarget ? [r.previousTarget] : [];
    case 'PreviousTargetController': {
      const who = controllerOfTarget(s, r.previousTarget);
      return who && !s.players[who]!.eliminated ? toPlayers([who]) : [];
    }
    case 'DefendingPlayer':
      return item.kind === 'ability' && item.defender && !s.players[item.defender]!.eliminated
        ? toPlayers([item.defender])
        : [];
    case 'TriggeringObject': {
      const subject = item.kind === 'ability' ? item.subject : undefined;
      return subject && s.cards[subject]?.zone === 'battlefield' ? [{ kind: 'card', card: subject }] : [];
    }
    case 'TriggeringObjects':
      return (item.kind === 'ability' ? (item.subjects ?? (item.subject ? [item.subject] : [])) : [])
        .filter((id) => s.cards[id]?.zone === 'battlefield')
        .map((id) => ({ kind: 'card' as const, card: id }));
    case 'TriggeringCard': {
      const subject = item.kind === 'ability' ? item.subject : undefined;
      // A token copy of it once it's exiled (Hofri: "exile it. If you do, create a token that's a copy").
      const zone = subject ? s.cards[subject]?.zone : undefined;
      return subject && (zone === 'graveyard' || (effect.copyOfCard && zone === 'exile')) ? [{ kind: 'card', card: subject }] : [];
    }
    case 'ChosenCards':
      return (r.chosen?.at(-1)?.cards ?? []).filter((id) => s.cards[id]?.zone === 'battlefield').map((id) => ({ kind: 'card', card: id }));
    case 'ConvokedCreatures':
      return item.kind === 'spell'
        ? (item.convoked ?? []).filter((id) => isCreatureOnBattlefield(s, s.cards[id])).map((id) => ({ kind: 'card', card: id }))
        : [];
    case 'CreatedTokens':
      return r.createdTokens.filter((id) => s.cards[id]!.zone === 'battlefield').map((id) => ({ kind: 'card', card: id }));
    case 'ActivePlayer':
      return s.players[s.activePlayer]!.eliminated ? [] : toPlayers([s.activePlayer]);
    case 'CreaturesPreviousTargetControls': {
      const who = controllerOfTarget(s, r.previousTarget);
      return who ? creatures((c) => c.controller === who) : [];
    }
    case 'EquippedCreature': {
      const attached = s.cards[sourceOf(item)]?.attachedTo;
      return attached && s.cards[attached]?.zone === 'battlefield' ? [{ kind: 'card', card: attached }] : [];
    }
    case 'SubjectController': {
      if (item.kind === 'ability' && item.rule === 'monarch') {
        const creature = item.subject ? s.cards[item.subject] : undefined;
        const who = creature?.zone === 'battlefield' && (creature.zoneChanges ?? 0) === item.subjectObject ? creature.controller : item.subjectController;
        return who && !s.players[who]!.eliminated ? toPlayers([who]) : [];
      }
      if (item.kind === 'ability' && item.subjectController) return s.players[item.subjectController]!.eliminated ? [] : toPlayers([item.subjectController]);
      const subject = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
      if (!subject) return [];
      const who = subject.zone === 'battlefield' ? subject.controller : subject.owner;
      return s.players[who]!.eliminated ? [] : toPlayers([who]);
    }
    case 'EachOtherOpponent': {
      const defender = item.kind === 'ability' ? item.defender : undefined;
      return toPlayers(alivePlayers(s).filter((id) => id !== item.controller && id !== defender));
    }
    case 'AllGraveyardCards': {
      // Fix What's Broken: "with mana value X".
      const viewpoint = { controller: item.controller, source: sourceOf(item), ...(item.x !== undefined ? { x: item.x } : {}) };
      return alivePlayers(s)
        .flatMap((pid) => s.players[pid]!.graveyard)
        .filter((id) => matchesObject(s, effect.filter, s.cards[id]!, viewpoint))
        .map((id) => ({ kind: 'card', card: id }));
    }
    case 'EachOpponentWhoLostLifeThisTurn':
      return toPlayers(alivePlayers(s).filter((id) => id !== item.controller && (s.players[id]!.lifeLostThisTurn ?? 0) > 0));
    case 'EachPlayerWhoChose':
    case 'EachOpponentWhoChose':
    case 'EachOpponentWhoDidNotChoose': {
      const chose = (pid: PlayerId) => (r.chosen ?? []).some((c) => c.player === pid && c.cards.length > 0);
      const alive = alivePlayers(s);
      if (effect.target === 'EachPlayerWhoChose') return toPlayers(alive.filter(chose));
      const opponents = alive.filter((id) => id !== item.controller);
      return toPlayers(effect.target === 'EachOpponentWhoChose' ? opponents.filter(chose) : opponents.filter((id) => !chose(id)));
    }
    case 'AllPermanents': {
      const viewpoint = { controller: item.controller, source: sourceOf(item), ...contextOf(item), x: item.kind === 'spell' ? (item.x ?? 0) : 0 };
      return battlefield(s)
        .filter((c) => matchesObject(s, effect.filter, c, viewpoint))
        .map((c) => ({ kind: 'card', card: c.id }));
    }
    default:
      return chosen && isLegalTarget(s, effect, chosen, item.controller, sourceOf(item), contextOf(item)) ? [chosen] : [];
  }
}

function topOfLibrary(s: GameState, playerId: PlayerId, n: number): InstanceId[] {
  return s.players[playerId]!.library.slice(0, n);
}

/** An effect's amount, including ones that refer back to earlier in the same spell or ability. */
function resolvedAmount(s: GameState, effect: EffectSpec, r: Resolving): number {
  const a = effect.amount;
  if (a !== undefined && typeof a === 'object' && 'of' in a) {
    const base =
      a.of === 'dieRoll'
        ? (r.dieRoll ?? 0)
        : a.of === 'previousTargetPlayerMatching'
        ? (r.previousTarget?.kind === 'player' ? battlefield(s).filter((c) => c.controller === (r.previousTarget as { player: PlayerId }).player && !c.phasedOut && matchesObject(s, effect.filter, c, { controller: r.item.controller })).length : 0)
        : a.of === 'chosenCardTypes'
        ? new Set((r.chosen ?? []).flatMap((c) => c.cards).flatMap((id) => defOf(s, s.cards[id]!).types)).size
        : a.of === 'greatestPowerAsCast'
        ? (r.item.kind === 'spell' ? (r.item.greatestPowerAsCast ?? 0) : 0)
        : a.of === 'chosenCostPower'
        ? (r.item.kind === 'spell' && r.item.chosenForCost ? Math.max(0, s.cards[r.item.chosenForCost.card]?.zone === 'battlefield' ? powerOf(s, s.cards[r.item.chosenForCost.card]!) : r.item.chosenForCost.power) : 0)
        : a.of === 'sacrificedPower' || a.of === 'sacrificedManaValue'
        ? (r.item.kind === 'ability' ? (r.item[a.of] ?? 0) : 0)
        : a.of === 'previousTargetPower'
        ? Math.max(0, r.previousTargetPower ?? 0)
        : a.of === 'destroyedThisWay'
          ? (r.destroyedCount ?? 0)
          : a.of === 'exiledThisWay'
          ? (r.exiledCount ?? 0)
          : a.of === 'stillExiledThisWay'
          ? (effect.exiledThisWay ?? []).filter(({ card, object }) => s.cards[card]?.zone === 'exile' && (s.cards[card]!.zoneChanges ?? 0) === object).length
          : a.of === 'chosenCount'
            ? (r.chosen ?? []).reduce((n, c) => n + c.cards.length, 0)
          : a.of === 'chosenNonlandCount'
            ? (r.chosen?.at(-1)?.cards ?? []).filter((id) => s.cards[id] && !defOf(s, s.cards[id]!).types.includes('land')).length
          : a.of === 'previousTargetLibraryToGraveyardThisTurn'
            ? (() => { const p = r.previousTarget?.kind === 'player' ? s.players[r.previousTarget.player] : undefined; return p?.libraryToGraveyard?.turn === s.turnNumber ? p.libraryToGraveyard.count : 0; })()
            : a.of === 'sourceCounterKinds'
              ? sourceCounterKinds(s, r.item)
              : a.of === 'sourceCounters'
              // Hoarder's Overflow, sacrificed to pay for it: the counters it had as it left (rule 608.2h).
              ? (() => { const src = s.cards[sourceOf(r.item)]!; return src.zone === 'battlefield' ? countersOf(src, a.counter ?? '+1/+1') : src.lastCounters?.[a.counter ?? '+1/+1'] ?? 0; })()
              : a.of === 'sourcePower'
              ? sourcePower(s, r.item)
              : a.of === 'votesFor'
              ? (r.votes?.[a.vote ?? ''] ?? 0)
              : a.of === 'manaValueMilledThisWay'
              ? (r.milledManaValue ?? 0)
              : a.of === 'nontokenCreaturesOfYoursDestroyedThisWay'
              ? (r.destroyedCards ?? []).filter((id) => { const c = s.cards[id]; return !!c && !c.isToken && c.owner === r.item.controller && defOf(s, c).types.includes('creature'); }).length
              : a.of === 'colorsSpent'
              ? (r.item.kind === 'spell' ? (r.item.colorsSpent ?? 0) : (s.cards[sourceOf(r.item)]?.colorsSpentToCast ?? 0))
              : a.of === 'subjectColorsSpent'
              ? (r.item.kind === 'ability' && r.item.subject ? (s.cards[r.item.subject]?.colorsSpentToCast ?? 0) : 0)
              : a.of === 'previousTargetPlusOneCounters'
              ? (r.previousTarget?.kind === 'card' ? (s.cards[r.previousTarget.card]?.counters ?? 0) : 0)
              : a.of === 'twoToTheX'
              ? 2 ** ((r.item.kind === 'spell' ? r.item.x : r.item.x ?? s.cards[sourceOf(r.item)]?.xPaid) ?? 0)
              : a.of === 'subjectKicks'
              ? (r.item.kind === 'ability' && r.item.subject ? (s.stack.find((i): i is SpellItem => i.kind === 'spell' && i.card === (r.item as AbilityItem).subject)?.kicks ?? 0) : 0)
              : a.of === 'subjectAurasYouControlled'
              ? (r.item.kind === 'ability' && r.item.subject ? (s.cards[r.item.subject]?.lastAurasBy ?? []).filter((p) => p === r.item.controller).length : 0)
              : a.of === 'subjectX'
              ? (r.item.kind === 'ability' && r.item.subject ? (s.stack.find((i): i is SpellItem => i.kind === 'spell' && i.card === (r.item as AbilityItem).subject)?.x ?? s.cards[r.item.subject]?.xPaid ?? 0) : 0)
              : a.of === 'previousTargetCommanderCasts'
              ? (r.previousTarget?.kind === 'player' ? Object.values(s.players[r.previousTarget.player]?.commanderCasts ?? {}).reduce((n, k) => n + k, 0) : 0)
              : a.of === 'previousTargetHandSize'
              ? (r.previousTarget?.kind === 'player' ? (s.players[r.previousTarget.player]?.hand.length ?? 0) : 0)
              : a.of === 'previousTargetManaValue'
                ? previousManaValue(s, r)
                : a.of === 'x'
                  ? r.item.kind === 'spell'
                    ? (r.item.x ?? 0)
                    // "When you cast this spell" (Hydroid Krasis): the X of the spell on the stack.
                    : (r.item.x ?? (s.stack.find((i): i is SpellItem => i.kind === 'spell' && i.card === (r.item as AbilityItem).source)?.x) ?? s.cards[r.item.source]!.xPaid ?? 0)
                  : a.of === 'lifeLostThisWay'
                    ? (r.lifeLostThisWay ?? 0)
                  : a.of === 'drawnThisWay'
                    ? (r.drawnThisWay ?? 0)
                  : a.of === 'opponentsWhoDidntDiscardTwoNonland'
                    ? alivePlayers(s).filter((p) => p !== r.item.controller && (r.nonlandDiscarded?.[p] ?? 0) < 2).length
                    : a.of === 'revealedManaValue'
                      ? (r.revealedManaValue ?? 0)
                      : a.of === 'subjectManaValue'
                        ? subjectManaValue(s, r.item)
                        : a.of === 'previousTargetPowerOverSubject'
                          ? powerOver(s, r)
                        : a.of === 'landsToGraveyardThisWay'
                          ? (r.landsToGraveyard ?? 0)
                        : a.of === 'coinHeadsThisWay'
                          ? (r.coinHeads ?? 0)
                        : a.of === 'discardedThisWay'
                          ? (r.discardedThisWay ?? 0)
                        : a.of === 'subjectSpellsCastBefore'
                          ? ((r.item.kind === 'ability' ? s.stack.find((i): i is SpellItem => i.kind === 'spell' && i.card === (r.item as AbilityItem).subject)?.spellsCastBefore : undefined) ?? 0)
                        : a.of === 'manaSpentOnThis'
                          ? (r.item.kind === 'spell' ? r.item.manaSpent : 0)
                        : a.of === 'excessDamage'
                          ? (r.excessDamage ?? 0)
                        : a.of === 'damageDealt' || a.of === 'subjectManaSpent' || a.of === 'lifeLostInEvent' || a.of === 'lifeGainedInEvent' || a.of === 'countersAddedInEvent'
                          ? (r.item.kind === 'ability' ? (r.item.amount ?? 0) : 0)
              : a.of === 'subjectPower' || a.of === 'subjectCounters' || a.of === 'subjectPlusOneCounters'
                ? subjectAmount(s, r.item, a.of)
                : (r.chosenManaValue ?? 0);
    const total = (base + (a.plus ?? 0)) * (a.times ?? 1);
    return a.half === 'up' ? Math.ceil(total / 2) : a.half === 'down' ? Math.floor(total / 2) : total;
  }
  return amountOf(s, a, r.item.controller, sourceOf(r.item));
}

/**
 * Queues each player's choice for Discard, Sacrifice and KeepAndSacrificeRest,
 * in turn order from the active player. continueResolving asks for them
 * before the next effect.
 */
function queueChoices(s: GameState, effect: EffectSpec, r: Resolving, players: PlayerId[], amount: number): void {
  const queuedBefore = r.choiceQueue?.length ?? 0;
  queueEachPlayerChoices(s, effect, r, players, amount);
  // Several players choosing for one effect: each chooses in turn order, then it's all done at once (rule 101.4).
  const queued = (r.choiceQueue ?? []).slice(queuedBefore);
  if (queued.length >= 2 && !queued.some((c) => c.exileToCastWithThreshold || c.exileToPlayTaxed || c.exileChosen || c.exileInstead)) for (const c of queued) c.together = r.next;
}

function queueEachPlayerChoices(s: GameState, effect: EffectSpec, r: Resolving, players: PlayerId[], amount: number): void {
  const chosenBefore = (r.chosen ?? []).flatMap((c) => c.cards);
  r.chosen = [];
  r.chosenManaValue = 0;
  r.chosenTypes = { creature: false, noncreature: false };
  const order = aliveFromActive(s).filter((pid) => players.includes(pid));
  const source = sourceOf(r.item);
  for (const pid of order) {
    if (effect.effect === 'PutFromHand') {
      const defender = effect.enchantmentsEnterAttacking && r.item.kind === 'ability' ? r.item.defender : undefined;
      if (defender) r.putAttackingDefender = defender;
      else delete r.putAttackingDefender;
      if (effect.entersTapped) r.putTapped = true;
      else delete r.putTapped;
      if (effect.terminalVelocity) r.putTerminal = true;
      else delete r.putTerminal;
      const from = effect.alsoFromGraveyard ? [...s.players[pid]!.hand, ...s.players[pid]!.graveyard] : s.players[pid]!.hand;
      // "With mana value less than or equal to the number of lands you control" (Anticausal Vestige).
      const mvLimit = effect.manaValueAtMostCount ? countOf(s, effect.manaValueAtMostCount, pid, source) : Infinity;
      // Mind into Matter: "with mana value X or less" sees the spell's X.
      const cards = from.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: pid, ...(r.item.x !== undefined ? { x: r.item.x } : {}) }) && objectManaValue(s, s.cards[id]!) <= mvLimit);
      // "Up to X": none when X is 0.
      if (cards.length === 0 || (effect.alsoFromGraveyard && amount <= 0)) continue;
      const max = Math.min(Math.max(1, amount), cards.length);
      // Kastral: "with a finality counter on it".
      const counters = effect.counters ? { extraCounters: effect.counters, ...(effect.counter ? { extraCounterKind: effect.counter } : {}) } : {};
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'battlefield', cards, min: effect.optional ? 0 : max, max, ...counters }];
      continue;
    }
    if (effect.effect === 'Discard' && effect.chooser === 'You') {
      // "Reveals their hand. You choose a nonland card from it" (Grief).
      const able = s.players[pid]!.hand.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: pid }));
      const n = Math.min(Math.max(1, amount), able.length);
      if (n > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: r.item.controller, purpose: 'discard', cards: able, min: n, max: n, ...(effect.exileToCastWithThreshold ? { exileToCastWithThreshold: true } : {}), ...(effect.exileChosen ? { exileChosen: true } : {}), ...(effect.exileChosen && effect.castWhileExiled ? { castWhileExiled: true } : {}) }];
      continue;
    }
    if (effect.effect === 'Discard') {
      // "Discard one or more land cards" (Loamcrafter Faun): only matching cards.
      const hand = effect.filter ? s.players[pid]!.hand.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: pid })) : s.players[pid]!.hand;
      if (hand.length === 0) continue;
      if (effect.wholeHand) r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'discard', cards: [...hand], min: 0, max: hand.length, allOrNothing: true }];
      else {
        // Pox Plague: half the cards in their hand, rounded down.
        const max = effect.halfOfMatching ? Math.floor(hand.length / 2) : effect.anyNumber ? hand.length : Math.min(amount, hand.length);
        if (max === 0) continue;
        const min = effect.anyNumber || effect.optional ? 0 : effect.orOneMatching ? Math.min(1, max) : max;
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'discard', cards: [...hand], min, max, ...(effect.orOneMatching ? { orOneMatching: effect.orOneMatching } : {}), ...(effect.exileToPlayTaxed ? { exileToPlayTaxed: true } : {}), ...(effect.exileInstead ? { exileInstead: true } : {}), ...(effect.paidAsCost ? { asCost: true } : {}) }];
      }
      continue;
    }
    // Each player picks among their own permanents, or the spell's controller picks for them (Tragic Arrogance, Meteor).
    const chooser = effect.chooser === 'You' || effect.effect === 'ChooseAndDestroy' ? r.item.controller : pid;
    // Braids: "a permanent ... that shares a card type with it".
    const shared = effect.sharesTypeWithChosen ? new Set(chosenBefore.flatMap((id) => defOf(s, s.cards[id]!).types)) : undefined;
    const cards = battlefield(s)
      .filter((c) => c.controller === pid && matchesObject(s, effect.filter, c, { controller: pid, source }) && (!shared || defOf(s, c).types.some((t) => shared.has(t))))
      .map((c) => c.id);
    // Plaguecrafter: "Each player who can't discards a card": chosen with the others, done at the same time.
    if (cards.length === 0 && effect.effect === 'Sacrifice' && effect.orDiscard) {
      const hand = s.players[pid]!.hand;
      if (hand.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'discard', cards: [...hand], min: 1, max: 1 }];
      continue;
    }
    if (cards.length === 0) continue;
    // Scavenger's Talent: "you may sacrifice three other nonland permanents": three or none, and none when there aren't three.
    if (effect.effect === 'Sacrifice' && effect.optional && effect.exactly !== undefined) {
      if (cards.length >= effect.exactly) r.choiceQueue = [...(r.choiceQueue ?? []), { player: chooser, purpose: 'sacrifice', cards, min: 0, max: effect.exactly, noneOrMax: true }];
      continue;
    }
    if (effect.effect === 'Sacrifice' || effect.effect === 'ChooseAndDestroy') {
      // Zodiark: half of them, rounded down.
      const max = effect.halfOfMatching ? Math.floor(cards.length / 2) : effect.anyNumber ? cards.length : Math.min(Math.max(1, amount), cards.length);
      if (max === 0) continue;
      // Early Winter: "Target opponent exiles an enchantment they control": chosen like a sacrifice, but exiled.
      const purpose = effect.effect === 'Sacrifice' ? (effect.exileInstead ? 'exile' : 'sacrifice') : 'destroy';
      const src = s.cards[source];
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: chooser, purpose, cards, min: effect.optional || effect.anyNumber ? 0 : max, max, ...(effect.exileLinked && src ? { exileLinked: { source, sourceObject: src.zoneChanges ?? 0 } } : {}) }];
    } else {
      const max = effect.onePerType ? effect.onePerType.length : Math.min(amount, cards.length);
      r.choiceQueue = [
        ...(r.choiceQueue ?? []),
        {
          player: chooser,
          purpose: effect.counter === 'vow' ? 'keepVow' : 'keep',
          cards,
          min: effect.counter === 'vow' ? 1 : 0,
          max,
          ...(effect.onePerType ? { onePerType: effect.onePerType } : {}),
        },
      ];
    }
  }
}

/** Why a set of chosen cards doesn't fit a choice, or null if it does. */
export function choiceProblem(s: GameState, choice: CardChoice, cards: InstanceId[]): string | null {
  if (choice.purpose === 'distributeCounter' && cards.some((id) => !isCreatureOnBattlefield(s, s.cards[id]))) return 'Choose a creature still on the battlefield.';
  // "Counter it unless its controller pays {2}": paying needs that mana in the pool first.
  if (choice.purpose === 'payToAvoidCounter' && cards.length > 0 && (choice.payGeneric ?? 0) > 0 && !canPayFromPool(s, choice.player, parseManaCost(`{${choice.payGeneric}}`))) return `Tap mana for {${choice.payGeneric}} first, or don't pay.`;
  if (choice.purpose === 'payToAvoidCounter' && cards.length > 0 && (choice.payLife ?? 0) > s.players[choice.player]!.life) return `You need ${choice.payLife} life to pay for that ward.`;
  // Divided damage: a creature or planeswalker still on the battlefield, or a player still in the game.
  if (choice.purpose === 'divideDamage' && cards.some((id) => (s.players[id] ? s.players[id]!.eliminated : !(s.cards[id]?.zone === 'battlefield' && (isCreatureOnBattlefield(s, s.cards[id]) || hasType(s, s.cards[id]!, 'planeswalker')))))) return 'Choose a creature, planeswalker or player still in the game.';
  if (new Set(cards).size !== cards.length || cards.some((id) => !choice.cards.includes(id))) return 'Choose from the cards offered.';
  if (choice.allOrNothing) return cards.length === 0 || cards.length === choice.cards.length ? null : 'Choose all of them or none.';
  if (choice.noneOrMax && cards.length !== 0 && cards.length !== choice.max) return `Choose ${choice.max} of them or none.`;
  if (choice.orOneMatching && cards.length < choice.max) {
    // "Discard two cards unless you discard an artifact card": one matching card instead.
    const one = cards.length === 1 && matchesObject(s, choice.orOneMatching, s.cards[cards[0]!]!, { controller: choice.player });
    return one ? null : `Choose ${choice.max} cards, or one that matches instead.`;
  }
  if (choice.purpose === 'revealOutside' && cards.length === 1) return 'Reveal exactly two cards, or none.';
  if (choice.purpose === 'wardSacrifice' && cards.length > 0 && cards.length < choice.max) return `Sacrifice exactly ${choice.max} permanents, or none.`;
  // Forage: one Food, or three cards from the graveyard.
  if (choice.purpose === 'forage' && cards.length > 0) return forageProblem(s, choice.player, cards) ?? null;
  if (choice.differentNames && new Set(cards.map((id) => defOf(s, s.cards[id]!).name)).size !== cards.length) return 'Choose cards with different names.';
  if (choice.shareLandType && cards.length > 1 && !BASIC_LAND_TYPES.some((t) => cards.every((id) => subtypesOf(s, s.cards[id]!).includes(t)))) return 'Choose lands that share a land type.';
  if (cards.length < choice.min || cards.length > choice.max) {
    return choice.min === choice.max ? `Choose exactly ${choice.min}.` : `Choose between ${choice.min} and ${choice.max}.`;
  }
  if (choice.maxTotalManaValue !== undefined && cards.reduce((n, id) => n + objectManaValue(s, s.cards[id]!), 0) > choice.maxTotalManaValue) return `Choose cards with total mana value ${choice.maxTotalManaValue} or less.`;
  if (choice.onePerType) {
    // Each chosen card must stand for a different one of the types.
    const types = choice.onePerType;
    const fits = (i: number, used: Set<string>): boolean =>
      i === cards.length ||
      types.some((t) => !used.has(t) && hasType(s, s.cards[cards[i]!]!, t) && fits(i + 1, new Set([...used, t])));
    if (!fits(0, new Set())) return `Choose at most one ${types.join(', one ')}.`;
  }
  return null;
}

/** The life a triggered ability's optional cost asks for, if any: a fixed amount or the triggering spell's mana value. */
export function triggerLifeCost(s: GameState, item: AbilityItem): number | undefined {
  const cost = triggerSpec(s, item)?.cost;
  if (cost?.life !== undefined) return cost.life;
  if (cost?.lifeOf === 'subjectManaValue') {
    const subject = item.subject ? s.cards[item.subject] : undefined;
    return subject ? objectManaValue(s, subject) : 0;
  }
  if (cost?.lifeOf === 'opponentsDealtCombatDamage') return countOf(s, 'OpponentsDealtCombatDamageThisTurn', item.controller);
  if (cost?.lifeOf === 'lifeGainedInEvent') return item.amount ?? 0;
  return undefined;
}

/** "This creature's power": now, or as it last was on the battlefield if it has left (rule 608.2h). */
function sourcePower(s: GameState, item: StackItem): number {
  const c = s.cards[sourceOf(item)]!;
  if (c.zone === 'battlefield') return Math.max(0, powerOf(s, c));
  return Math.max(0, c.lastPower ?? defOf(s, c).power ?? 0);
}

/** How much more power the previous target had than the triggering creature (Conformer Shuriken). */
function powerOver(s: GameState, r: Resolving): number {
  const subject = r.item.kind === 'ability' && r.item.subject ? s.cards[r.item.subject] : undefined;
  if (!subject || subject.zone !== 'battlefield') return 0;
  return Math.max(0, (r.previousTargetPower ?? 0) - powerOf(s, subject));
}

function subjectManaValue(s: GameState, item: StackItem): number {
  const c = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
  return c ? objectManaValue(s, c) : 0;
}

function previousManaValue(s: GameState, r: Resolving): number {
  const t = r.previousTarget;
  const c = t?.kind === 'card' ? s.cards[t.card] : undefined;
  if (!c) return 0;
  // Reanimate: "that card's mana value" is the card's as it last was in the graveyard (rule 608.2h), so an Altered Ego
  // that has entered as a copy of something still costs its own mana value.
  const at = r.item.targets.findIndex((x) => x.kind === 'card' && x.card === c.id);
  const object = at >= 0 ? r.item.targetObjects?.[at] : undefined;
  const returned = c.zone === 'battlefield' && object != null && (c.zoneChanges ?? 0) !== object;
  return returned ? manaValueOf(s.cardDefs[c.defId]!) : objectManaValue(s, c);
}

/** Current counter kinds, or the source object's last known count after it leaves. */
function sourceCounterKinds(s: GameState, item: StackItem): number {
  const c = s.cards[sourceOf(item)]!;
  if (item.kind === 'ability' && (c.zone !== item.sourceZone || (c.zoneChanges ?? 0) !== ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0))) {
    return item.lastSourceCounterKinds ?? Object.values(c.lastCounters ?? {}).filter(n => n > 0).length;
  }
  return allCounters(c).length;
}

/** The triggering object's power, or how many counters it had as it left. */
function subjectAmount(s: GameState, item: StackItem, of: 'subjectPower' | 'subjectCounters' | 'subjectPlusOneCounters'): number {
  const c = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
  if (!c) return 0;
  if (of === 'subjectPlusOneCounters') return c.zone === 'battlefield' ? (c.counters ?? 0) : (c.lastCounters?.['+1/+1'] ?? 0);
  if (of === 'subjectPower') return Math.max(0, c.zone === 'battlefield' ? powerOf(s, c) : (c.lastPower ?? defOf(s, c).power ?? 0));
  return c.zone === 'battlefield' ? totalCounters(c) : Object.values(c.lastCounters ?? {}).reduce((n, k) => n + k, 0);
}

/**
 * Which one counter "move a counter" takes. The engine chooses: onto an
 * opponent's permanent, a stun counter if there is one; otherwise the most
 * useful counter for its new controller.
 */
const HELPFUL_COUNTERS: AnyCounter[] = ['+1/+1', 'shield', 'flying', 'page', 'soul', 'stun', 'lore', 'charge', 'vow'];
const HARMFUL_COUNTERS: AnyCounter[] = ['stun', 'page', 'soul', 'flying', 'shield', '+1/+1', 'lore', 'charge', 'vow'];

/** Braids: the opponents who chose nothing in the last choice (or had nothing to choose). */
function opponentsWhoChoseNone(s: GameState, r: Resolving): PlayerId[] {
  const chose = new Set((r.chosen ?? []).filter((c) => c.cards.length > 0).map((c) => c.player));
  return alivePlayers(s).filter((pid) => pid !== r.item.controller && !chose.has(pid));
}

/** The players among an effect's targets (searches act for these players). */
function targetPlayers(targets: Target[]): PlayerId[] {
  return targets.flatMap((t) => (t.kind === 'player' ? [t.player] : []));
}

function applyEffect(ctx: Ctx, effect: EffectSpec, r: Resolving, targets: Target[]): void {
  const s = ctx.s;
  const item = r.item;
  const source = sourceOf(item);
  if (effect.sameObject && item.kind === 'ability' && ((s.cards[source]?.zoneChanges ?? 0) !== item.sourceObject || s.cards[source]?.phasedOut)) return;
  const instead = effect.amountIfYouControl;
  const amount = instead && battlefield(s).some((c) => c.controller === item.controller && !c.phasedOut && matchesObject(s, instead.filter, c, { controller: item.controller, source }))
    ? instead.amount
    : resolvedAmount(s, effect, r) * (effect.doubleIfKicked && item.kind === 'spell' && (item.kicks ?? 0) > 0 ? 2 : 1);
  const cards = targets.flatMap((t) => (t.kind === 'card' ? [t.card] : []));
  const onBattlefield = cards.filter((id) => s.cards[id]!.zone === 'battlefield');
  switch (effect.effect) {
    case 'Meld': {
      // Rule 701.42: you must own and control both; they're exiled, then return melded.
      const self = s.cards[source];
      const me = item.controller;
      const partnerName = self && s.cardDefs[self.defId]!.meld?.partner;
      const ours = (c: CardInstance) => c.zone === 'battlefield' && !c.phasedOut && !c.isToken && c.owner === me && c.controller === me;
      if (!self || !partnerName || !ours(self)) return;
      const partner = battlefield(s).find((c) => c.id !== self.id && ours(c) && !c.meldedWith && currentDefinition(s, c).name === partnerName && currentDefinition(s, c).types.includes('creature'));
      if (!partner || self.meldedWith) return;
      const [carrier, other] = s.cardDefs[self.defId]!.backFace ? [self, partner] : [partner, self];
      if (!s.cardDefs[carrier.defId]!.backFace) return;
      moveCard(ctx, self.id, 'exile');
      moveCard(ctx, partner.id, 'exile');
      // If either didn't make it to exile, neither melds (rule 701.42c).
      if (carrier.zone !== 'exile' || other.zone !== 'exile') return;
      moveCard(ctx, other.id, 'void', { silent: true });
      moveCard(ctx, carrier.id, 'battlefield', { controller: me, transformed: true });
      carrier.meldedWith = other.id;
      carrier.summoningSick = true;
      return;
    }
    case 'ReturnFromGraveyardToHand': {
      const candidates = player(s, item.controller).graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }) && !(effect.excludeSacrificedThisWay && r.sacrificedCards?.includes(id)));
      const n = Math.min(effect.amount === undefined ? 1 : amount, candidates.length);
      if (n === 0) return;
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'hand', cards: candidates, min: effect.optional ? 0 : n, max: n }];
      return;
    }
    case 'BecomeMonarch':
      for (const who of targetPlayers(targets)) becomeMonarch(ctx, who);
      return;
    case 'ExileUntilOpponentMonarch':
      for (const id of onBattlefield) {
        moveCard(ctx, id, 'exile');
        s.cards[id]!.exiledUntilOpponentMonarch = item.controller;
      }
      return;
    case 'ChooseFate': {
      const candidates = fateCards(s, item);
      if (!candidates.length) return;
      if (candidates.length === 1) { finishFate(ctx, r, candidates[0]!); return; }
      const opponents = alivePlayers(s).filter(who => who !== item.controller);
      if (opponents.length === 1) queueFateChoice(s, r, opponents[0]!);
      else if (opponents.length) s.pending = { kind: 'chooseOpponent', player: item.controller, opponents };
      return;
    }
    case 'ChooseCounterRecipients': {
      const candidates = battlefield(s).filter((c) => matchesObject(s, effect.filter, c, { controller: item.controller, source })).map((c) => c.id);
      // "Put a +1/+1 counter on a Snail you control" (Wick, `exactly`): one must be chosen; otherwise "up to".
      const most = Math.min(amount, candidates.length);
      if (candidates.length) r.choiceQueue = [{ player: item.controller, purpose: 'addCounters', cards: candidates, min: effect.exactly !== undefined ? Math.min(effect.exactly, most) : 0, max: most }];
      return;
    }
    case 'DistributeCounters': {
      const from = s.cards[source]!;
      if (from.zone !== 'battlefield' || !(from.counters && from.counters > 0)) return;
      const candidates = battlefield(s).filter((c) => matchesObject(s, effect.filter, c, { controller: item.controller, source })).map((c) => c.id);
      if (!candidates.length) return;
      r.distribution = { source, remaining: from.counters, assigned: {} };
      r.choiceQueue = [{ player: item.controller, purpose: 'distributeCounter', cards: candidates, min: 0, max: 1, counterCount: from.counters }];
      return;
    }
    case 'DivideDamage': {
      // Fury: "divided as you choose among any number of target creatures": among this ability's targets, each getting at least 1.
      if (effect.amongTargets && item.division) {
        // The split announced with the targets (rules 601.2d, 603.3d); a target no longer legal doesn't get its share
        // and nobody else does instead (rule 608.2b).
        const slots = choosingEffects(effectsOf(s, item));
        item.targets.forEach((tg, i) => {
          const n = item.division![i] ?? 0;
          if (n <= 0 || tg.kind === 'none' || !slots[i] || !sameTargetObject(s, item, i) || !isLegalTarget(s, slots[i]!, tg, item.controller, source, contextOf(item))) return;
          if (tg.kind === 'player') { if (s.players[tg.player] && !s.players[tg.player]!.eliminated) dealDamage(ctx, source, tg, n, false); return; }
          const c = tg.kind === 'card' ? s.cards[tg.card] : undefined;
          if (!c || c.zone !== 'battlefield') return;
          // Grove's Bounty: +1/+1 counters instead of damage.
          if (effect.divideCounters) addCounters(ctx, c.id, n, item.controller);
          else if (isCreatureOnBattlefield(s, c) || hasType(s, c, 'planeswalker')) dealDamage(ctx, source, tg, n, false);
        });
        return;
      }
      if (effect.amongTargets) {
        // No split announced (the amount wasn't known yet): it's divided now, one point at a time.
        // Its targets still legal: creatures and planeswalkers on the battlefield, and players (Magma Opus: "any number of targets").
        // With `amongGroup`, only the targets from that phrase (Magma Opus also taps two target permanents).
        const slots = choosingEffects(effectsOf(s, item));
        const picked = [...new Set(item.targets.flatMap((t, i) => {
          if (effect.amongGroup && slots[i]?.group !== effect.amongGroup) return [];
          if (t.kind === 'player') return s.players[t.player] && !s.players[t.player]!.eliminated ? [t.player] : [];
          const c = t.kind === 'card' ? s.cards[t.card] : undefined;
          return c && c.zone === 'battlefield' && (isCreatureOnBattlefield(s, c) || hasType(s, c, 'planeswalker')) ? [c.id] : [];
        }))];
        if (!picked.length || amount <= 0) return;
        const assigned = Object.fromEntries(picked.map((id) => [id, 1]));
        const remaining = amount - picked.length;
        const to = (id: string): Target => (s.players[id] ? { kind: 'player', player: id } : { kind: 'card', card: id });
        if (remaining <= 0 || picked.length === 1) {
          for (const id of picked) {
            const n = picked.length === 1 ? amount : 1;
            // Grove's Bounty: +1/+1 counters instead of damage.
            if (effect.divideCounters) { if (s.cards[id]) addCounters(ctx, id, n, item.controller); }
            else dealDamage(ctx, source, to(id), n, false);
          }
          return;
        }
        r.distribution = { source, remaining, assigned, ...(effect.divideCounters ? {} : { damage: true as const }) };
        r.choiceQueue = [{ player: item.controller, purpose: 'divideDamage', cards: picked, min: 1, max: 1, counterCount: remaining, ...(effect.divideCounters ? { divideCounters: true } : {}) }];
        return;
      }
      const candidates = battlefield(s).filter((c) => isCreatureOnBattlefield(s, c) && matchesObject(s, effect.filter, c, { controller: item.controller, source })
        && isLegalTarget(s, { effect: 'DealDamage', target: 'AnyTarget' }, { kind: 'card', card: c.id }, item.controller, source)).map((c) => c.id);
      if (!candidates.length || amount <= 0) return;
      r.distribution = { source, remaining: amount, assigned: {}, damage: true };
      r.choiceQueue = [{ player: item.controller, purpose: 'divideDamage', cards: candidates, min: 0, max: 1, counterCount: amount }];
      return;
    }
    case 'GraveyardToLibraryBottom':
      for (const pid of targetPlayers(targets)) {
        const cardsThere = [...player(s, pid).graveyard];
        shuffleInPlace(s, cardsThere);
        for (const id of cardsThere) moveCard(ctx, id, 'library');
      }
      return;
    case 'DiscardOrSacrifice':
      // "You and defending player each discard a card or sacrifice a permanent": each chooses one card in hand or one permanent.
      for (const pid of aliveFromActive(s).filter((p) => targetPlayers(targets).includes(p))) {
        const cards = [...s.players[pid]!.hand, ...battlefield(s).filter((c) => c.controller === pid && !c.phasedOut).map((c) => c.id)];
        if (cards.length > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'discardOrSacrifice', cards, min: 1, max: 1 }];
      }
      return;
    case 'Encore':
      // For each opponent: a token copy that attacks that opponent this turn if able, with haste, sacrificed at the next end step.
      for (const opponent of alivePlayers(s).filter((p) => p !== item.controller)) {
        const token = createTokenCopy(ctx, source, item.controller);
        const c = s.cards[token]!;
        c.sacrificeAtEndStep = true;
        c.mustAttackPlayer = { player: opponent, turn: s.turnNumber };
        addTemporaryEffect(s, { source: token, affected: token, keywords: ['Haste'] });
        r.createdTokens.push(token);
      }
      if (r.createdTokens.length) quinaFrogs(ctx, item.controller, r);
      return;
    case 'PutIntoLibraryNthFromTop':
      for (const t of targets) {
        if (t.kind !== 'card') continue;
        const c = s.cards[t.card]!;
        if (c.zone !== 'graveyard' && c.zone !== 'exile') continue;
        moveCard(ctx, c.id, 'library');
        const library = player(s, c.owner).library;
        library.splice(library.indexOf(c.id), 1);
        library.splice(Math.min(Math.max(0, amount - 1), library.length), 0, c.id);
      }
      return;
    case 'ChooseGraveyardCards': {
      r.chosen = [];
      const order = alivePlayers(s);
      const start = order.indexOf(item.controller);
      const opponents = [...order.slice(start + 1), ...order.slice(0, start)];
      const candidates = player(s, item.controller).graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }));
      // "Put a creature card from among them onto the battlefield" (Bind to Life): you choose.
      if (effect.byYou) {
        if (candidates.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'reanimate', cards: candidates, min: 1, max: 1 }];
        return;
      }
      r.choiceQueue = opponents.map((pid) => ({ player: pid, purpose: 'reanimate', cards: [...candidates], min: 1, max: 1 }));
      return;
    }
    case 'ReturnChosenToBattlefield':
      for (const id of (r.chosen ?? []).flatMap((choice) => choice.cards)) {
        if (s.cards[id]?.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'battlefield');
        s.cards[id]!.controller = item.controller;
        s.cards[id]!.summoningSick = true;
        if (entersTapped(s, s.cards[id]!)) s.cards[id]!.tapped = true;
      }
      return;
    case 'PutOnLibraryBottom':
      for (const id of cards) if (s.cards[id]!.zone === 'graveyard' || (effect.target === 'TargetExiledCardWithWarp' && s.cards[id]!.zone === 'exile')) moveCard(ctx, id, 'library');
      // "Put target creature on the bottom of its owner's library" (Proteus Staff).
      for (const id of onBattlefield) {
        r.movedPermanentController = s.cards[id]!.controller;
        moveCard(ctx, id, 'library');
      }
      return;
    case 'AllowAdventureFromGraveyard':
      for (const id of cards) if (s.cards[id]!.zone === 'graveyard') s.cards[id]!.adventureGraveyard = { player: item.controller, grantedTurn: s.turnNumber };
      return;
    case 'PutIntoLibrary':
      r.choiceQueue = cards.map((id) => ({ player: s.cards[id]!.owner, purpose: 'library', cards: [id], min: 0, max: 1, ...(effect.damageIfTop ? { damageIfTop: effect.damageIfTop } : {}) }));
      return;
    case 'OfferDrawOrMillDamage':
      r.choiceQueue = targetPlayers(targets).map((pid) => ({ player: pid, purpose: 'offerDraw', cards: [source], min: 0, max: 1 }));
      return;
    case 'DealDamage': {
      // "That creature deals damage equal to its power" (Flayer of the Hatebound).
      const subject = item.kind === 'ability' ? item.subject : undefined;
      const first = effect.damageFromFirstTarget ? item.targets?.[0] : undefined;
      const chosen = effect.damageSource === 'PreviousTarget' && r.previousTarget?.kind === 'card' ? r.previousTarget.card : first?.kind === 'card' ? first.card : undefined;
      if ((effect.damageSource === 'PreviousTarget' || effect.damageFromFirstTarget) && (!chosen || s.cards[chosen]!.zone !== 'battlefield')) return;
      const host = effect.damageSource === 'EquippedCreature' ? s.cards[source]?.attachedTo : undefined;
      if (effect.damageSource === 'EquippedCreature' && (!host || s.cards[host]?.zone !== 'battlefield')) return;
      const from = host ?? (effect.damageSource === 'TriggeringObject' && subject ? subject : chosen ?? source);
      let excess = false;
      // "Deals damage equal to its power": its power now, if it's still on the battlefield (rule 608.2h).
      let damage = host && typeof effect.amount === 'object' && effect.amount !== null && 'of' in effect.amount && effect.amount.of === 'sourcePower' ? Math.max(0, powerOf(s, s.cards[host]!)) : amount;
      if (chosen && s.cards[chosen]!.zone === 'battlefield' && typeof effect.amount === 'object' && effect.amount !== null && 'of' in effect.amount && effect.amount.of === 'previousTargetPower') damage = (Math.max(0, powerOf(s, s.cards[chosen]!)) + (effect.amount.plus ?? 0)) * (effect.amount.times ?? 1) * (effect.doubleIfKicked && item.kind === 'spell' && (item.kicks ?? 0) > 0 ? 2 : 1);
      // (Polliwallop: "damage equal to twice its power": `times`.)
      // Compel Brutality: "Target planeswalker you control deals damage equal to its loyalty".
      if (chosen && s.cards[chosen]!.zone === 'battlefield' && typeof effect.amount === 'object' && effect.amount !== null && 'of' in effect.amount && effect.amount.of === 'previousTargetLoyalty') damage = s.cards[chosen]!.namedCounters?.loyalty ?? 0;
      // Cut Propulsion: "If that creature has flying, it deals twice that much damage to itself instead."
      if (effect.doubleIfPreviousTargetIs && chosen && matchesObject(s, effect.doubleIfPreviousTargetIs, s.cards[chosen]!, { controller: item.controller, source })) damage *= 2;
      for (const t of targets) {
        if (t.kind === 'card' && t.card === chosen) continue;
        // "If excess damage was dealt this way" (rule 120.4a): more than lethal damage to a creature.
        if (effect.tokenIfExcess && t.kind === 'card' && isCreatureOnBattlefield(s, s.cards[t.card])) {
          const c = s.cards[t.card]!;
          const lethal = Math.max(0, toughnessOf(s, c) - c.damage);
          const damageBefore = c.damage;
          dealDamage(ctx, from, t, damage, false);
          const dealt = (s.cards[t.card]!.zone === 'battlefield' ? s.cards[t.card]!.damage : damageBefore + damage) - damageBefore;
          if (dealt > lethal) excess = true;
          continue;
        }
        // "If excess damage was dealt to that permanent this way" (rule 120.4a): beyond lethal damage for a creature, beyond its loyalty for a planeswalker.
        if (effect.recordExcess && t.kind === 'card' && s.cards[t.card]?.zone === 'battlefield') {
          const c = s.cards[t.card]!;
          const isCreature = hasType(s, c, 'creature');
          const lethal = isCreature ? Math.max(0, toughnessOf(s, c) - c.damage) : Math.max(0, c.namedCounters?.loyalty ?? 0);
          dealDamage(ctx, from, t, damage, false);
          r.excessDamage = (r.excessDamage ?? 0) + Math.max(0, damage - lethal);
          continue;
        }
        // Sunspine Lynx: "damage to each player equal to the number of nonbasic lands that player controls".
        if (effect.perPlayerMatching && t.kind === 'player') {
          const viewpoint = { controller: item.controller, source };
          const n = battlefield(s).filter((c) => c.controller === t.player && !c.phasedOut && matchesObject(s, effect.perPlayerMatching, c, viewpoint)).length;
          dealDamage(ctx, from, t, n, false);
          continue;
        }
        dealDamage(ctx, from, t, damage, false);
      }
      if (excess) r.createdTokens.push(createToken(ctx, effect.tokenIfExcess!, item.controller));
      // "... and X damage to itself" (Self-Destruct).
      if (effect.damageItself && chosen && s.cards[chosen]!.zone === 'battlefield') dealDamage(ctx, from, { kind: 'card', card: chosen }, damage, false);
      return;
    }
    case 'DrawCards':
      for (const t of targets) {
        if (t.kind !== 'player') continue;
        // Tataru Taru: "target opponent may draw a card": that player decides, clicking the source.
        if (effect.playerMay) {
          r.choiceQueue = [...(r.choiceQueue ?? []), { player: t.player, purpose: 'mayDraw', cards: [source], min: 0, max: 1, drawCount: amount }];
          continue;
        }
        const before = s.players[t.player]!.cardsDrawnThisTurn ?? 0;
        drawCards(ctx, t.player, amount * (effect.perOpponentWhoChoseNone ? opponentsWhoChoseNone(s, r).length : 1));
        r.drawnThisWay = (r.drawnThisWay ?? 0) + Math.max(0, (s.players[t.player]!.cardsDrawnThisTurn ?? 0) - before);
      }
      return;
    case 'PutExiledWithThisOntoBattlefield': {
      const object = item.kind === 'ability' ? item.sourceObject : undefined;
      const exiled = Object.values(s.cards).filter((c) => c.zone === 'exile' && c.exiledWith?.source === source && (object === undefined || c.exiledWith.sourceObject === object) && matchesObject(s, effect.filter, c, { controller: item.controller })).map((c) => c.id);
      if (exiled.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'battlefield', cards: exiled, min: 1, max: 1, ...(effect.counters ? { extraCounters: effect.counters } : {}) }];
      return;
    }
    case 'ReturnDestroyedThisWay': {
      // "A creature card put into a graveyard this way" (Zero Point Ballad), "... into your graveyard" (Starfall Invocation,
      // `filter: {controller: 'You'}`): a card, so not a token.
      const back = (r.destroyedCards ?? []).filter((id) => s.cards[id]?.zone === 'graveyard' && !s.cards[id]!.isToken && defOf(s, s.cards[id]!).types.includes('creature') && (!effect.filter || matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source })));
      if (back.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'battlefield', cards: back, min: 1, max: 1 }];
      return;
    }
    case 'ExiledWithThisToGraveyard': {
      let put = 0;
      for (const c of Object.values(s.cards)) {
        if (c.zone !== 'exile' || c.exiledUntilLeaves !== source) continue;
        delete c.exiledUntilLeaves;
        moveCard(ctx, c.id, 'graveyard');
        if (s.cards[c.id]?.zone === 'graveyard') put++;
      }
      for (let i = 0; i < put && effect.token; i++) r.createdTokens.push(createToken(ctx, effect.token, item.controller));
      return;
    }
    case 'ControlPlayerNextTurn':
      for (const pid of targetPlayers(targets)) if (pid !== item.controller) s.turnControl = [...(s.turnControl ?? []), { player: pid, by: item.controller }];
      return;
    case 'SetLifeHalfStarting':
      for (const t of targets) if (t.kind === 'player') changeLife(ctx, t.player, Math.ceil(s.format.startingLife / 2) - s.players[t.player]!.life);
      return;
    case 'GainLife':
      for (const t of targets) if (t.kind === 'player') changeLife(ctx, t.player, amount);
      return;
    case 'LoseLife':
      // Priest of Forgotten Gods: "each lose 2 life and sacrifice a creature of their choice".
      if (effect.thenSacrifice) {
        for (const t of targets) {
          if (t.kind !== 'player' || s.players[t.player]!.eliminated) continue;
          changeLife(ctx, t.player, -amount);
          const theirs = battlefield(s).filter((c) => c.controller === t.player && !c.phasedOut && matchesObject(s, effect.thenSacrifice, c, { controller: t.player })).map((c) => c.id);
          if (theirs.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: t.player, purpose: 'sacrifice', cards: theirs, min: 1, max: 1 }];
        }
        return;
      }
      for (const t of targets) {
        if (t.kind !== 'player') continue;
        if (effect.perOpponentWhoChoseNone && !opponentsWhoChoseNone(s, r).includes(t.player)) continue;
        const before = s.players[t.player]!.life;
        // "Loses half their life, rounded up" (Alpharael); "life equal to the life that player lost this turn" (Archfiend of Despair).
        changeLife(ctx, t.player, -(effect.halfLifeRoundedUp ? Math.ceil(Math.max(0, before) / 2) : effect.halfLifeRoundedDown ? Math.floor(Math.max(0, before) / 2) : effect.lifeLostThisTurn ? (s.players[t.player]!.lifeLostThisTurn ?? 0) : amount));
        r.lifeLostThisWay = (r.lifeLostThisWay ?? 0) + (before - s.players[t.player]!.life);
      }
      return;
    case 'LoseLifeUnlessSacrificeOrDiscard': {
      // Thornplate Intimidator: "target opponent loses 3 life unless they sacrifice a nonland permanent of their choice
      // or discard a card". They choose; what they can't do isn't offered. Rottenmouth Viper: "for each blight counter
      // on it, each opponent ...": that many times, each opponent in turn order each time, one after another (each
      // sacrifice or discard is done before the next choice).
      const players = aliveFromActive(s).filter((p) => targetPlayers(targets).includes(p));
      const times = effect.repeat === undefined ? 1 : resolvedAmount(s, { ...effect, amount: effect.repeat }, r);
      const queue: { player: PlayerId; life: number }[] = [];
      for (let i = 0; i < times; i++) for (const pid of players) queue.push({ player: pid, life: amount });
      r.punisherQueue = [...(r.punisherQueue ?? []), ...queue];
      return;
    }
    case 'DamageCantBePreventedThisTurn':
      s.damageUnpreventableTurn = s.turnNumber;
      return;
    case 'SkipTurns':
      for (const pid of targetPlayers(targets)) if (amount > 0) s.players[pid]!.skipTurns = (s.players[pid]!.skipTurns ?? 0) + amount;
      return;
    case 'ExtraTurn':
      for (const pid of targetPlayers(targets)) s.extraTurns = [...(s.extraTurns ?? []), pid];
      return;
    case 'CounterUnlessPays':
      // The spell's controller chooses: pay (choose the spell) or let it be countered.
      for (const id of cards) {
        if (!s.stack.some((i) => i.kind === 'spell' && i.card === id) || cantBeCountered(s, id)) continue;
        const owner = (s.stack.find((i) => i.kind === 'spell' && i.card === id) as SpellItem).controller;
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: owner, purpose: 'payToAvoidCounter', cards: [id], min: 0, max: 1, payGeneric: amount, ...(effect.exileCountered ? { exileIfCountered: true } : {}), ...(effect.tokenIfPaid ? { tokenIfPaid: effect.tokenIfPaid, tokenFor: item.controller } : {}) }];
      }
      return;
    case 'DrawUnlessPays': {
      // The spell's caster may pay; the card's own id stands for the choice.
      const caster = item.kind === 'ability' ? item.subjectController : undefined;
      if (!caster || caster === item.controller || s.players[caster]!.eliminated) {
        drawCards(ctx, item.controller, amount);
        return;
      }
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: caster, purpose: 'payToAvoidCounter', cards: [source], min: 0, max: 1, payGeneric: effect.payGeneric ?? 1, drawFor: item.controller, drawCount: amount }];
      return;
    }
    case 'RevealTopLandOrDraw': {
      const top = player(s, item.controller).library[0];
      if (!top) return;
      ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: top, defId: s.cards[top]!.defId });
      if (defOf(s, s.cards[top]!).types.includes('land')) {
        moveCard(ctx, top, 'battlefield');
        // Coiling Oracle: the land enters untapped.
        if (!effect.orToHand) s.cards[top]!.tapped = true;
      } else if (effect.orToHand) moveCard(ctx, top, 'hand');
      else drawCards(ctx, item.controller, 1);
      return;
    }
    case 'PayHalfLifeToCounter': {
      const spell = item.kind === 'ability' ? item.subject : undefined;
      if (!spell || !s.stack.some((i) => i.kind === 'spell' && i.card === spell)) return;
      // "Any player may pay half their life": the caster too, each in turn order from the active player (rule 101.4).
      r.choiceQueue = aliveFromActive(s).map((pid) => ({ player: pid, purpose: 'payHalfLife', cards: [spell], min: 0, max: 1 }));
      return;
    }
    case 'SearchLibraryToExileFaceDown':
      for (const pid of targetPlayers(targets)) {
        const cardsThere = player(s, pid).library.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: pid }));
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'search', cards: cardsThere, min: 0, max: Math.min(1, cardsThere.length), searchTo: 'exileFaceDown', libraryOf: pid }];
      }
      return;
    case 'SacrificeIt':
      for (const id of onBattlefield) {
        sacrifice(ctx, id);
        // "When you do" (the Courtyards): it was sacrificed.
        if (s.cards[id]?.zone !== 'battlefield') r.sacrificedAny = true;
      }
      return;
    case 'ExileNamedToSearch': {
      // Sphinx's Approach: "Then you may exile this spell and four cards named Sphinx's Approach from your graveyard. If
      // you do, search ...": asked when there are enough to exile; you choose which four, or none.
      const spell = item.kind === 'spell' ? s.cards[item.card] : undefined;
      if (!spell) return;
      const name = defOf(s, spell).name;
      const yard = player(s, item.controller).graveyard.filter((id) => s.cards[id] && defOf(s, s.cards[id]!).name === name);
      if (yard.length < amount) return;
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'exileNamedToSearch', cards: yard, min: 0, max: amount, noneOrMax: true }];
      return;
    }
    case 'ChooseCardType':
      // "Choose artifact or enchantment" (Season of Gathering).
      s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: (effect.cardTypes ?? []).map((t) => t[0]!.toUpperCase() + t.slice(1)), resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'cardType' };
      return;
    case 'ChooseCreatureType': {
      // The creature types among creatures on the battlefield, and any other type (sparing none of them).
      const types = [...new Set(battlefield(s).filter((c) => !c.phasedOut && hasType(s, c, 'creature')).flatMap((c) => subtypesOf(s, c).filter((t) => CREATURE_SUBTYPES.has(t))))].sort();
      s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: [...types, 'Another type'], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'creatureType' };
      return;
    }
    case 'Destroy':
      for (const id of onBattlefield) {
        // Kindred Judgment: "Destroy all creatures that aren't of the chosen type."
        if (effect.exceptChosenCreatureType && r.chosenCreatureType && subtypesOf(s, s.cards[id]!).includes(r.chosenCreatureType)) continue;
        // Season of Gathering: "Destroy all permanents of the chosen type."
        if (effect.ofChosenCardType && (!r.chosenCardType || !hasType(s, s.cards[id]!, r.chosenCardType))) continue;
        const attacking = !!s.combat?.attacks.some((a) => a.attacker === id);
        const controller = s.cards[id]!.controller;
        if (destroy(ctx, id, effect.noRegenerate)) { r.destroyedCount = (r.destroyedCount ?? 0) + 1; r.destroyedCards = [...(r.destroyedCards ?? []), id]; }
        // Prophesied End: "If it wasn't attacking, its controller draws a card."
        if (effect.drawIfNotAttacking && !attacking && !s.players[controller]!.eliminated) drawCards(ctx, controller, 1);
      }
      return;
    case 'Exile':
      // A card in a graveyard ("exile target creature card from a graveyard").
      for (const id of cards) {
        if (s.cards[id]!.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'exile');
        // "You may exile that card from your graveyard" (Currency Converter): exiled with this permanent.
        if (effect.exileLinked && (s.cards[id]!.zone as string) === 'exile') s.cards[id]!.exiledWith = { source, sourceObject: item.kind === 'ability' ? (item.sourceObject ?? 0) : (s.cards[source]?.zoneChanges ?? 0) };
      }
      const exiledPower = new Map<string, number>();
      for (const id of onBattlefield) {
        const c = s.cards[id]!;
        const { name } = defOf(s, c);
        const controller = c.controller;
        const powerBefore = isCreatureOnBattlefield(s, c) ? powerOf(s, c) : 0;
        moveCard(ctx, id, 'exile');
        if (effect.eachPlayerTokenOfExiledPower && s.cards[id]?.zone === 'exile') exiledPower.set(controller, (exiledPower.get(controller) ?? 0) + powerBefore);
        if (effect.returnAtNextEndStep && s.cards[id]?.zone === 'exile') {
          s.cards[id]!.returnFromExileAtEndStep = true;
          // Parting Gust: "return it ... with a +1/+1 counter on it".
          if (effect.returnCounters) s.cards[id]!.returnFromExileCounters = effect.returnCounters;
          if (effect.returnCounters && effect.returnCounter) s.cards[id]!.returnFromExileCounterKind = effect.returnCounter;
        }
        // Skyclave Apparition: a permanent exiled with this.
        if (effect.exileLinked && s.cards[id]?.zone === 'exile') s.cards[id]!.exiledWith = { source, sourceObject: item.kind === 'ability' ? (item.sourceObject ?? 0) : (s.cards[source]?.zoneChanges ?? 0) };
        // "Incubate X, where X is the number of creatures exiled this way" (Sunfall).
        r.exiledCount = (r.exiledCount ?? 0) + 1;
        if (s.cards[id]?.zone === 'exile') r.exiledCards = [...(r.exiledCards ?? []), id];
        // Winds of Abandon: its controller searches for a basic land card, onto the battlefield tapped.
        if (effect.controllerSearchesBasic && s.cards[id]?.zone === 'exile' && !s.players[controller]!.eliminated) queueSearch(s, r, controller, { effect: 'SearchLibraryToBattlefield', target: 'You', filter: { types: ['land'], supertypes: ['Basic'] } }, 1, 'battlefieldTapped');
        // Curse of the Swine: "For each creature exiled this way, its controller creates a 2/2 green Boar."
        if (effect.controllerCreatesToken && s.cards[id]?.zone === 'exile' && !s.players[controller]!.eliminated) r.createdTokens.push(createToken(ctx, effect.controllerCreatesToken, controller));
        if (!effect.sameNameTokens) continue;
        for (const other of battlefield(s)) {
          if (other.isToken && other.controller === controller && defOf(s, other).name === name) moveCard(ctx, other.id, 'exile');
        }
      }
      // Oversimplify: each player, whatever they lost, gets a Fractal with counters equal to the power they lost.
      if (effect.eachPlayerTokenOfExiledPower) for (const pid of aliveFromActive(s)) {
        const token = createToken(ctx, effect.eachPlayerTokenOfExiledPower, pid);
        r.createdTokens.push(token);
        const n = Math.max(0, exiledPower.get(pid) ?? 0);
        if (n > 0 && s.cards[token]?.zone === 'battlefield') addCounters(ctx, token, n, pid);
      }
      return;
    case 'ExileGraveyard':
      for (const pid of targetPlayers(targets)) for (const id of [...s.players[pid]!.graveyard]) moveCard(ctx, id, 'exile');
      return;
    case 'Discard':
      // "Discard your hand": no choice to make.
      if (effect.entireHand) {
        for (const pid of targetPlayers(targets)) for (const id of [...s.players[pid]!.hand]) { discard(ctx, id); r.discardedThisWay = (r.discardedThisWay ?? 0) + 1; }
        return;
      }
      if (effect.atRandom) {
        for (const pid of targetPlayers(targets)) {
          const hand = [...s.players[pid]!.hand];
          for (let i = 0; i < amount && hand.length; i++) discard(ctx, hand.splice(randomInt(s, hand.length), 1)[0]!);
        }
        return;
      }
      // "Target opponent reveals their hand. You choose a nonland card from it" (Grief): every player sees the
      // whole hand, lands included, and it stays known while those cards are there (see revealedInHand).
      if (effect.chooser === 'You') {
        for (const pid of targetPlayers(targets)) for (const id of s.players[pid]!.hand) ctx.ev.push({ type: 'CardRevealed', player: pid, card: id, defId: s.cards[id]!.defId });
      }
      queueChoices(s, effect, r, targetPlayers(targets), amount);
      return;
    case 'Sacrifice':
      // "Sacrifice this": nothing to choose.
      if (effect.noChoice && effect.filter?.self && effect.target === 'You') {
        const self = s.cards[source];
        if (self?.zone === 'battlefield' && self.controller === item.controller) {
          sacrifice(ctx, source);
          r.sacrificedAny = true;
        }
        return;
      }
      queueChoices(s, effect, r, targetPlayers(targets), amount);
      return;
    case 'KeepAndSacrificeRest':
      queueChoices(s, effect, r, targetPlayers(targets), amount);
      return;
    case 'Fight': {
      // Both must still be creatures on the battlefield (rule 701.14b). "Target creature you control fights": the earlier target fights.
      const fighter = effect.damageSource === 'EquippedCreature' ? (s.cards[source]?.attachedTo ?? source) : effect.damageSource === 'PreviousTarget' && r.previousTarget?.kind === 'card' ? r.previousTarget.card : source;
      const src = s.cards[fighter];
      if (!isCreatureOnBattlefield(s, src)) return;
      for (const id of onBattlefield) {
        const other = s.cards[id]!;
        if (!isCreatureOnBattlefield(s, other) || other.id === src.id) continue;
        const theirs = powerOf(s, other);
        dealDamage(ctx, src.id, { kind: 'card', card: id }, powerOf(s, src), false);
        dealDamage(ctx, id, { kind: 'card', card: src.id }, theirs, false);
      }
      return;
    }
    case 'SacrificeGreatestPower':
      for (const pid of targetPlayers(targets)) {
        const theirs = battlefield(s).filter((c) => c.controller === pid && hasType(s, c, 'creature'));
        if (theirs.length === 0) continue;
        const greatest = Math.max(...theirs.map((c) => powerOf(s, c)));
        // On a tie the player chooses which one to sacrifice.
        const tied = theirs.filter((c) => powerOf(s, c) === greatest);
        if (tied.length === 1) sacrifice(ctx, tied[0]!.id);
        else r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'sacrifice', cards: tied.map((c) => c.id), min: 1, max: 1 }];
      }
      return;
    case 'SacrificeGreatestManaValue':
    case 'ExileGreatestManaValue':
      for (const pid of targetPlayers(targets)) {
        const theirs = battlefield(s).filter((c) => c.controller === pid && matchesObject(s, effect.filter ?? { types: ['creature'] }, c, { controller: pid }));
        if (theirs.length === 0) continue;
        const greatest = Math.max(...theirs.map((c) => objectManaValue(s, c)));
        const tied = theirs.filter((c) => objectManaValue(s, c) === greatest);
        // On a tie the player chooses which one.
        const exile = effect.effect === 'ExileGreatestManaValue';
        if (tied.length === 1) (exile ? moveCard(ctx, tied[0]!.id, 'exile') : sacrifice(ctx, tied[0]!.id));
        else r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: exile ? 'exile' : 'sacrifice', cards: tied.map((c) => c.id), min: 1, max: 1 }];
      }
      return;
    case 'LoseAllAbilities':
      for (const id of onBattlefield) {
        // Azure Beastbinder: "until your next turn".
        if (effect.untilYourNextTurn) s.cards[id]!.lostAbilitiesUntilTurnOf = item.controller;
        else s.cards[id]!.lostAbilitiesTurn = s.turnNumber;
        s.cards[id]!.lostAbilitiesTimestamp = newTimestamp(s);
      }
      return;
    case 'ChooseKeyword':
      s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: [...(effect.keywords ?? [])], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'keyword' };
      return;
    case 'CounterUnlessPaysWard': {
      // Ward (rule 702.21a): "counter that spell or ability unless that player pays [cost]".
      const by = item.kind === 'ability' ? item.targetedBy : undefined;
      const ward = effect.ward;
      if (!by || !ward) return;
      const onStack = s.stack.find((i) => (by.kind === 'spell' ? i.kind === 'spell' && i.card === by.card : i.kind === 'ability' && i.id === by.item));
      // Already gone, or a spell that can't be countered: nothing to pay for.
      if (!onStack || (by.kind === 'spell' && cantBeCountered(s, by.card))) return;
      const payer = player(s, onStack.controller);
      // Raubahn: life equal to his power as this resolves (his last known power if he has left).
      const self = s.cards[source];
      const life = ward.lifeEqualsPower ? Math.max(0, self ? powerOf(s, self) : 0) : ward.life ?? 0;
      // Life can be paid only from a life total at least that high (rule 119.4); a random discard needs a card.
      if ((life > 0 && payer.life < life) || (ward.discardRandom && payer.hand.length === 0)) {
        counterStackObject(ctx, by, source);
        return;
      }
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: onStack.controller, purpose: 'payToAvoidCounter', cards: [source], min: 0, max: 1, wardTarget: by,
        ...(ward.generic ? { payGeneric: ward.generic } : {}), ...(life > 0 ? { payLife: life } : {}), ...(ward.discardRandom ? { discardRandom: true } : {}) }];
      return;
    }
    case 'CounterUnlessDiscard': {
      const by = item.kind === 'ability' ? item.targetedBy : undefined;
      if (!by) return;
      const onStack = s.stack.find((i) => (by.kind === 'spell' ? i.kind === 'spell' && i.card === by.card : i.kind === 'ability' && i.id === by.item));
      if (!onStack) return;
      const hand = s.players[onStack.controller]!.hand;
      if (hand.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: onStack.controller, purpose: 'wardDiscard', cards: [...hand], min: 0, max: 1, wardTarget: by }];
      else counterStackObject(ctx, by, source);
      return;
    }
    case 'ExileTopMayCastElseDamage': {
      const top = player(s, item.controller).library[0];
      if (top === undefined) return;
      moveCard(ctx, top, 'exile');
      if (s.cards[top]?.zone !== 'exile') return;
      s.cards[top]!.castPermission = { player: item.controller, turn: s.turnNumber, ignoreTiming: true, immediate: true, orDamage: { source, amount } };
      // A land can't be cast: the damage happens at once.
      if (defOf(s, s.cards[top]!).types.includes('land')) {
        delete s.cards[top]!.castPermission;
        for (const pid of s.turnOrder) if (pid !== item.controller && !s.players[pid]!.eliminated) dealDamage(ctx, source, { kind: 'player', player: pid }, amount, false);
      }
      return;
    }
    case 'ExileAllButBottomOfOpponentsLibraries':
      for (const pid of alivePlayers(s)) {
        if (pid === item.controller) continue;
        const library = s.players[pid]!.library;
        for (const id of library.slice(0, Math.max(0, library.length - 1))) moveCard(ctx, id, 'exile');
      }
      return;
    case 'ExileUntilManaValueCastFree': {
      let total = 0;
      for (const id of [...player(s, item.controller).library]) {
        if (total >= amount) break;
        moveCard(ctx, id, 'exile');
        const c = s.cards[id]!;
        total += objectManaValue(s, c);
        if (c.zone === 'exile' && isSpellCard(defOf(s, c))) c.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true };
      }
      return;
    }
    case 'ExileToCastCopyWithBudget':
      for (const id of cards) {
        if (s.cards[id]?.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'exile');
        if ((s.cards[id]?.zone as string) !== 'exile' || !isSpellCard(defOf(s, s.cards[id]!))) continue;
        if (!r.castBudget) {
          r.castBudget = `budget${s.nextId++}`;
          s.castBudgets = [...(s.castBudgets ?? []), { id: r.castBudget, player: item.controller, remaining: amount }];
        }
        s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true, exileAfter: true, asCopy: true, budget: r.castBudget };
      }
      return;
    case 'GrantLandManaWhileSourceExiled': {
      const self = s.cards[source];
      if (!self || self.zone !== 'exile') return;
      for (const id of onBattlefield) s.cards[id]!.manaWhileExiled = { card: source, object: self.zoneChanges ?? 0 };
      self.playableFromExile = { player: item.controller, source, whileExiled: true, castOnly: true };
      return;
    }
    case 'CounterUnlessSacrifice': {
      const by = item.kind === 'ability' ? item.targetedBy : undefined;
      if (!by) return;
      const onStack = s.stack.find((i) => (by.kind === 'spell' ? i.kind === 'spell' && i.card === by.card : i.kind === 'ability' && i.id === by.item));
      if (!onStack) return;
      // A spell that can't be countered: nothing to pay for.
      if (by.kind === 'spell' && cantBeCountered(s, by.card)) return;
      // Ygra: "Ward—Sacrifice a Food": only permanents matching the filter.
      const theirs = battlefield(s).filter((c) => c.controller === onStack.controller && !c.phasedOut && (!effect.filter || matchesObject(s, effect.filter, c, { controller: onStack.controller }))).map((c) => c.id);
      if (theirs.length >= amount) r.choiceQueue = [...(r.choiceQueue ?? []), { player: onStack.controller, purpose: 'wardSacrifice', cards: theirs, min: 0, max: amount, wardTarget: by }];
      else counterStackObject(ctx, by, source);
      return;
    }
    case 'JaceLoyaltyAnyTime':
      player(s, item.controller).jaceLoyaltyAnyTimeTurn = s.turnNumber;
      return;
    case 'GrantFlashback':
      for (const id of cards) if (s.cards[id]?.zone === 'graveyard') s.cards[id]!.flashbackTurn = s.turnNumber;
      return;
    case 'RevealFromOutsideGame': {
      const outside = Object.values(s.cards).filter((c) => c.zone === 'void' && c.outsideGame && c.owner === item.controller).map((c) => c.id);
      if (new Set(outside.map((id) => defOf(s, s.cards[id]!).name)).size < 2) return;
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'revealOutside', cards: outside, min: 0, max: 2, differentNames: true }];
      return;
    }
    case 'ShuffleIntoLibrary':
    case 'ShuffleIntoLibraryReveal':
      // Quandrix Command: target cards in a graveyard.
      if (effect.effect === 'ShuffleIntoLibrary') for (const id of cards) {
        if (s.cards[id]?.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'library');
        shuffleInPlace(s, s.players[s.cards[id]!.owner]!.library);
      }
      for (const id of onBattlefield) {
        const owner = s.cards[id]!.owner;
        const library = s.players[owner]!.library;
        moveCard(ctx, id, 'library');
        shuffleInPlace(s, library);
        if (effect.effect === 'ShuffleIntoLibrary') continue;
        const top = library[0];
        if (top === undefined) continue;
        const revealed = s.cards[top]!;
        ctx.ev.push({ type: 'CardRevealed', player: owner, card: top, defId: revealed.defId });
        // An Aura chooses what it enchants; with nothing it could enchant, it stays on top (rule 303.4f).
        const hosts = auraEntryHosts(s, top, owner);
        if (isPermanentCard(defOf(s, revealed)) && (!hosts || hosts.length > 0)) {
          moveCard(ctx, top, 'battlefield');
          revealed.controller = owner;
          revealed.summoningSick = true;
          if (entersTapped(s, revealed)) revealed.tapped = true;
          if (hosts) queueAuraHost(r, owner, top, hosts);
        }
      }
      return;
    case 'Tap':
      for (const id of onBattlefield) if (!s.cards[id]!.tapped) tap(ctx, s.cards[id]!);
      // Homesickness, Procrastinate: "Put a stun counter on each of them" (or twice X).
      if (effect.stun) for (const id of onBattlefield) addCounters(ctx, id, amount, item.controller, 'stun');
      return;
    case 'OwnerPutsOnTopOrBottom':
      for (const id of onBattlefield) s.pending = { kind: 'chooseOption', player: s.cards[id]!.owner, card: source, options: ['Top', 'Bottom'], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'topOrBottom', moving: id };
      return;
    case 'NoMaximumHandSizeForGame':
      player(s, item.controller).noMaxHandSize = true;
      return;
    case 'Goad':
      for (const id of onBattlefield) s.cards[id]!.goadedUntil = [...new Set([...(s.cards[id]!.goadedUntil ?? []), item.controller])];
      return;
    case 'TapOrUntap':
      for (const id of onBattlefield) {
        const c = s.cards[id]!;
        if (!c.tapped) tap(ctx, c);
        else if (untap(ctx, c)) ctx.ev.push({ type: 'CardsUntapped', player: item.controller, cards: [id] });
      }
      return;
    case 'ReboundCast': {
      // Rebound: "you may cast this card from exile without paying its mana cost": as this trigger resolves (rule 702.88a).
      const c = item.kind === 'ability' ? s.cards[item.source] : undefined;
      if (!c || item.kind !== 'ability' || c.zone !== 'exile' || (c.zoneChanges ?? 0) !== (item.sourceObject ?? 0)) return;
      c.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true };
      return;
    }
    case 'ParadigmCast': {
      // Paradigm: "you may cast a copy of it from exile without paying its mana cost": as this trigger resolves.
      const c = item.kind === 'ability' ? s.cards[item.source] : undefined;
      if (!c || item.kind !== 'ability' || c.zone !== 'exile' || (c.zoneChanges ?? 0) !== (item.sourceObject ?? 0)) return;
      c.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true, exileAfter: true, asCopy: true };
      return;
    }
    case 'EndStepLeave': {
      // Myriad's "exile the tokens at end of combat", Kavaron Harrier's "sacrifice that token": each that's still the same object.
      if (effect.leaveCards) {
        for (const { card, object } of effect.leaveCards) {
          const c = s.cards[card];
          if (c?.zone !== 'battlefield' || (c.zoneChanges ?? 0) !== object) continue;
          if (effect.endStepAction === 'sacrifice') sacrifice(ctx, card);
          else moveCard(ctx, card, 'exile');
        }
        return;
      }
      // The delayed trigger of warp, unearth, blitz and the like: only if it's still the same object on the battlefield.
      const c = item.kind === 'ability' ? s.cards[item.source] : undefined;
      if (!c || item.kind !== 'ability' || c.zone !== 'battlefield' || (c.zoneChanges ?? 0) !== (item.sourceObject ?? 0)) return;
      if (effect.endStepAction === 'warp') {
        // Warp: exiled, and castable from exile on a later turn (a token just leaves).
        moveCard(ctx, c.id, 'exile');
        if ((c.zone as string) === 'exile') c.warpExiledTurn = s.turnNumber;
      } else if (effect.endStepAction === 'exile') moveCard(ctx, c.id, 'exile');
      else if (effect.endStepAction === 'hand') moveCard(ctx, c.id, 'hand');
      else if (effect.endStepAction === 'sacrifice') sacrifice(ctx, c.id);
      return;
    }
    case 'ReturnToHand':
      for (const id of cards) {
        // A spell returned to its owner's hand leaves the stack (Venser).
        if (s.cards[id]!.zone === 'stack') s.stack = s.stack.filter((entry) => !(entry.kind === 'spell' && entry.card === id));
        moveCard(ctx, id, 'hand');
      }
      return;
    case 'AddCounters': {
      // Aerith Rescue Mission: "Put a stun counter on one of them": one of those targets still legal, chosen now.
      if (effect.onOneOfGroup) {
        const slots = choosingEffects(effectsOf(s, item));
        const them = [...new Set(item.targets.flatMap((t, i) => {
          const slot = slots[i];
          if (!slot || slot.group !== effect.onOneOfGroup || t.kind !== 'card' || !sameTargetObject(s, item, i)) return [];
          return s.cards[t.card]?.zone === 'battlefield' && isLegalTarget(s, slot, t, item.controller, source, contextOf(item)) ? [t.card] : [];
        }))];
        if (them.length === 1) addCounters(ctx, them[0]!, amount, item.controller, effect.counter);
        else if (them.length > 1) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'addCounters', cards: them, min: 1, max: 1, counterCount: amount, ...(effect.counter ? { counter: effect.counter } : {}) }];
        return;
      }
      // Breena: "put two +1/+1 counters on a creature you control" (chosen, not targeted).
      if (effect.chooseOne) {
        if (onBattlefield.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'addCounters', cards: onBattlefield, min: 1, max: 1, counterCount: amount, markPrevious: true, ...(effect.counter ? { counter: effect.counter } : {}) }];
        return;
      }
      if (effect.optional) {
        if (onBattlefield.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'addCounters', cards: onBattlefield, min: 0, max: onBattlefield.length, ...(effect.counter ? { counter: effect.counter } : {}) }];
        return;
      }
      // Inspirit: "put your choice of a +1/+1 counter or two charge counters on up to one other target artifact": the
      // controller chooses as it resolves, once the target is known to still be legal.
      if (effect.orCounters) {
        const onto = onBattlefield[0];
        if (!onto) return;
        const counterChoices = [{ ...(effect.counter ? { counter: effect.counter } : {}), amount }, effect.orCounters];
        const options = counterChoices.map((c) => counterChoiceLabel(c.amount, c.counter));
        s.pending = { kind: 'chooseOption', player: item.controller, card: source, options, resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'counterChoice', onto, counterChoices };
        return;
      }
      const src = s.cards[source]!;
      // Adapt: only if it has no +1/+1 counters. Monstrosity: only once.
      if (effect.ifSourceHasNoCounters && (src.counters ?? 0) > 0) return;
      if (effect.monstrosity) {
        if (src.zone !== 'battlefield' || src.monstrous) return;
        src.monstrous = true;
      }
      // "Put up to three lore counters on it": one at a time, stopping whenever (counterCount is how many are left).
      if (effect.upToChoice) {
        for (const id of onBattlefield) if (amount > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'counterUpTo', cards: [id], min: 0, max: 1, counterCount: amount, ...(effect.counter ? { counter: effect.counter } : {}) }];
        return;
      }
      for (const id of onBattlefield) {
        const had = countersOf(s.cards[id]!, effect.counter ?? '+1/+1');
        addCounters(ctx, id, amount, item.controller, effect.counter);
        if (countersOf(s.cards[id]!, effect.counter ?? '+1/+1') > had) r.countersPut = true;
        if (effect.removeAtEndStep && s.cards[id]!.zone === 'battlefield') s.cards[id]!.removeCountersAtEndStep = { counter: effect.counter ?? '+1/+1', amount };
        // Sazh Katzroy: "then double the number of +1/+1 counters on that creature".
        if (effect.thenDouble && s.cards[id]!.zone === 'battlefield') addCounters(ctx, id, s.cards[id]!.counters ?? 0, item.controller);
        if (effect.thenGrantKeywords && s.cards[id]!.zone === 'battlefield') addTemporaryEffect(s, { source, affected: id, keywords: [...effect.thenGrantKeywords] });
        // Eluge: "It's an Island in addition to its other types for as long as it has a flood counter on it" (its own timestamp, rule 613.7a).
        if (effect.subtypeWhileCounter && effect.counter && s.cards[id]!.zone === 'battlefield') {
          const c = s.cards[id]!;
          c.subtypesWhileCounter = [...(c.subtypesWhileCounter ?? []), { counter: effect.counter, subtype: effect.subtypeWhileCounter, timestamp: newTimestamp(s) }];
        }
      }
      return;
    }
    case 'PutLastCounters': {
      const from = effect.countersOf === 'TriggeringCard' && item.kind === 'ability' ? item.subject : source;
      const last = from ? s.cards[from]?.lastCounters : undefined;
      for (const id of onBattlefield) {
        for (const [kind, n] of Object.entries(last ?? {})) addCounters(ctx, id, n, item.controller, kind as AnyCounter);
      }
      return;
    }
    case 'RevealUntil': {
      // Proteus Staff: "that creature's controller reveals cards ... The player puts that card onto the battlefield".
      if (effect.fromMovedPermanentController && !r.movedPermanentController) return;
      const owner = effect.fromMovedPermanentController ? r.movedPermanentController! : effect.fromTargetPlayer ? (targetPlayers(targets)[0] ?? item.controller) : item.controller;
      const library = s.players[owner]!.library;
      // "Until you reveal X creature cards" (Dack Fayden: X is the number of opponents).
      const wanted = effect.untilCount !== undefined ? amountOf(s, effect.untilCount, item.controller, source) : 1;
      if (wanted <= 0) return;
      const revealed: InstanceId[] = [];
      const found: InstanceId[] = [];
      for (const id of library) {
        revealed.push(id);
        ctx.ev.push({ type: 'CardRevealed', player: owner, card: id, defId: s.cards[id]!.defId });
        if (matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller })) {
          found.push(id);
          if (found.length >= wanted) break;
        }
      }
      const rest = revealed.filter((id) => !found.includes(id));
      // Songbirds' Blessing: "You may put that card onto the battlefield. If you don't, put it into your hand."
      if (effect.mayBattlefieldElseHand) {
        if (found.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'battlefieldElseHand', cards: found, min: 0, max: found.length, restToBottom: rest }];
        else { for (const id of rest) library.splice(library.indexOf(id), 1); shuffleInPlace(s, rest); library.push(...rest); }
        return;
      }
      for (const id of found) {
        r.revealedManaValue = manaValue(parseManaCost(defOf(s, s.cards[id]!).manaCost));
        if (effect.fromMovedPermanentController || effect.toBattlefield) {
          // Onto the battlefield under that player's (or your) control.
          moveCard(ctx, id, 'battlefield', { controller: owner });
          const c = s.cards[id]!;
          c.summoningSick = true;
          if (entersTapped(s, c)) c.tapped = true;
          if (effect.goadForever) c.goadedForever = [...new Set([...(c.goadedForever ?? []), item.controller])];
        } else
        // Jhoira: onto the battlefield under your control; you lose life equal to its mana value.
        if (effect.fromTargetPlayer) {
          moveCard(ctx, id, 'battlefield');
          const c = s.cards[id]!;
          c.controller = item.controller;
          c.summoningSick = true;
          if (entersTapped(s, c)) c.tapped = true;
          changeLife(ctx, item.controller, -r.revealedManaValue);
        } else
        // The Regalia: "put that card onto the battlefield tapped".
        if (effect.entersTapped) {
          moveCard(ctx, id, 'battlefield');
          s.cards[id]!.controller = item.controller;
          s.cards[id]!.tapped = true;
        } else moveCard(ctx, id, 'hand');
      }
      if (effect.shuffleAfter) {
        // "Then shuffle": the revealed cards that weren't found stay in the library, which is shuffled.
        shuffleInPlace(s, library);
      } else {
        // The rest go on the bottom in a random order (or in any order the library's owner chooses, Proteus Staff).
        for (const id of rest) library.splice(library.indexOf(id), 1);
        shuffleInPlace(s, rest);
        library.push(...rest);
        if (effect.restAnyOrder) queueBottomOrder(r, owner, rest);
      }
      // "For each of those permanents, choose a different opponent. Each opponent gains control of the permanent for which they were chosen."
      if (effect.giveToDifferentOpponents) {
        const onField = found.filter((id) => s.cards[id]?.zone === 'battlefield');
        const opponents = aliveFromActive(s).filter((pid) => pid !== item.controller);
        if (onField.length > 0 && opponents.length > 0) {
          r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'giveToOpponent', cards: onField, min: 1, max: 1, recipient: opponents[0]!, laterRecipients: opponents.slice(1) }];
        }
      }
      return;
    }
    case 'Explore':
      for (const id of onBattlefield) {
        const explorer = s.cards[id]!;
        const top = s.players[explorer.controller]!.library[0];
        if (top === undefined) {
          addCounters(ctx, id, 1, item.controller);
          continue;
        }
        ctx.ev.push({ type: 'CardRevealed', player: explorer.controller, card: top, defId: s.cards[top]!.defId });
        if (hasType(s, s.cards[top]!, 'land')) moveCard(ctx, top, 'hand');
        else {
          addCounters(ctx, id, 1, item.controller);
          // "If you didn't put the card into your hand, you may put it into your graveyard" (rule 701.44a).
          r.choiceQueue = [...(r.choiceQueue ?? []), { player: explorer.controller, purpose: 'graveyardInstead', cards: [top], min: 0, max: 1, fromLibraryTop: true }];
        }
      }
      return;
    case 'ReturnGreatestManaValue':
      for (const pid of targetPlayers(targets)) {
        const theirs = battlefield(s).filter((c) => c.controller === pid && hasType(s, c, 'creature'));
        if (theirs.length === 0) continue;
        const greatest = Math.max(...theirs.map((c) => objectManaValue(s, c)));
        // Summon: Valefor: "Each opponent chooses a creature with the greatest mana value among creatures they control."
        const tied = theirs.filter((c) => objectManaValue(s, c) === greatest);
        if (tied.length === 1) moveCard(ctx, tied[0]!.id, 'hand');
        else r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'bounce', cards: tied.map((c) => c.id), min: 1, max: 1 }];
      }
      return;
    case 'AdditionalCombat':
      if (effect.onlyFirstCombat && ((s.combatsThisTurn ?? 0) !== 1 || s.activePlayer !== item.controller)) return;
      if (effect.afterThisMain) {
        // Moraug: "if it's your main phase, there's an additional combat phase after this phase".
        if (s.activePlayer !== item.controller || (s.step !== 'main1' && s.step !== 'main2')) return;
        // After the first main phase it comes before the turn's combat: two combats in a row, as when it follows that combat.
        if (s.step === 'main1') s.extraCombats = (s.extraCombats ?? 0) + 1;
        else s.combatsAfterMain2 = (s.combatsAfterMain2 ?? 0) + 1;
      } else s.extraCombats = (s.extraCombats ?? 0) + 1;
      if (effect.untapCreatures) s.extraCombatUntaps = [...(s.extraCombatUntaps ?? []), item.controller];
      return;
    case 'GainControl': {
      const chosen = effect.giveTo === 'TargetPlayer' ? item.targets[effect.from ?? 0] : undefined;
      const receiver =
        effect.giveTo === 'SubjectController'
          ? item.kind === 'ability' ? item.subjectController : undefined
          : effect.giveTo === 'TargetPlayer'
            ? chosen?.kind === 'player' ? chosen.player : undefined
            : effect.giveTo === 'DefendingPlayer'
              ? item.kind === 'ability' ? item.defender : undefined
              : item.controller;
      if (!receiver || s.players[receiver]!.eliminated) return;
      for (const id of onBattlefield) {
        const c = s.cards[id]!;
        if (c.controller === receiver) continue;
        // Shield Broker: with no shield counter on it, the control effect would end at once, so nothing changes.
        if (effect.whileCounter && countersOf(c, effect.whileCounter) === 0) continue;
        const previous = c.controller;
        c.controller = receiver;
        c.summoningSick = true;
        if (c.attachedTo) delete c.attachedTo;
        if (effect.untilEndOfTurn) c.controlUntilEndOfTurn = { previous: c.controlUntilEndOfTurn?.previous ?? previous };
        if (effect.whileYouControlSource) c.controlWhile = { source, sourceObject: item.kind === 'spell' ? 0 : ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0), controller: receiver, previous };
        // Shield Broker: "for as long as it has a shield counter on it".
        if (effect.whileCounter) c.controlWhile = { source, sourceObject: 0, controller: receiver, previous, counter: effect.whileCounter };
        ctx.ev.push({ type: 'ControlChanged', card: id, controller: receiver, from: previous });
        r.controlChanged = true;
      }
      return;
    }
    case 'LoseGame':
      for (const pid of targetPlayers(targets)) s.players[pid]!.lostToEffect = true;
      return;
    case 'CopySpell': {
      // Return the Favor: "copy target instant or sorcery spell or activated or triggered ability".
      if (effect.target === 'TargetSpellOrAbility' && targets.some((t) => t.kind === 'ability')) {
        askCopyTargets(s, r, copyAbilities(s, targets, 1, item.controller));
        return;
      }
      // The targeted spell (Venser), or the triggering spell, while it's still on the stack.
      const subject = effect.target === 'TargetSpell' || effect.target === 'TargetSpellOrAbility' ? cards[0] : item.kind === 'ability' ? item.subject : undefined;
      // Sevinne's Reclamation: "you may copy this spell" (not again for the copy).
      const self = effect.copySelf && item.kind === 'spell' && !s.cards[item.card]?.spellCopy ? item : undefined;
      const original = self ?? (subject ? s.stack.find((x): x is Extract<typeof x, { kind: 'spell' }> => x.kind === 'spell' && x.card === subject) : undefined);
      if (!original) return;
      const from = s.cards[original.card]!;
      // "This spell can't be copied" (Choreographed Sparks).
      if (defOf(s, from).cantBeCopied) return;
      const copies = Array.from({ length: effect.amount === undefined ? 1 : amount }, () => copySpellFor(ctx, original, item.controller, effect.copyHasteSacrifice));
      // Demonstrate (rule 702.144a): "If you do, choose an opponent to also copy it." Then each chooses new targets.
      if (effect.demonstrate) {
        const opponents = alivePlayers(s).filter((p) => p !== item.controller);
        if (opponents.length > 1) {
          r.demonstrate = { original: original.id, copies, ...(effect.copyHasteSacrifice ? { copyHasteSacrifice: true } : {}) };
          s.pending = { kind: 'chooseOpponent', player: item.controller, opponents, purpose: 'demonstrate' };
          return;
        }
        if (opponents[0]) copies.push(copySpellFor(ctx, original, opponents[0], effect.copyHasteSacrifice));
      }
      // "You may choose new targets for the copy."
      askCopyTargets(s, r, copies);
      return;
    }
    case 'NextCreatureEntersWithCounters': {
      const p = player(s, item.controller);
      const before = p.nextCreatureCounters?.turn === s.turnNumber ? p.nextCreatureCounters.amount : 0;
      p.nextCreatureCounters = { turn: s.turnNumber, amount: before + amount, source };
      return;
    }
    case 'ReturnFromGraveyardTotalManaValue': {
      const cards = player(s, item.controller).graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }));
      if (cards.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'battlefield', cards, min: 0, max: Math.min(cards.length, effect.keep ?? cards.length), maxTotalManaValue: amount }];
      return;
    }
    case 'ExileFromYourGraveyard': {
      const yard = [...player(s, item.controller).graveyard];
      const n = Math.min(amount, yard.length);
      // "You may exile a card from your graveyard" (Heated Argument).
      if (n > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'exileFromGraveyard', cards: yard, min: effect.optional ? 0 : n, max: n }];
      return;
    }
    case 'PreventDamageToYourCreatures':
      player(s, item.controller).preventCreatureDamageTurn = s.turnNumber;
      return;
    case 'CastMilledFree': {
      // One choice per player, among the spells this ability milled from their library.
      for (const pid of alivePlayers(s)) {
        const cards = player(s, pid).graveyard.filter((id) => {
          const c = s.cards[id]!;
          const d = defOf(s, c);
          return c.milledBy?.source === source && c.milledBy.turn === s.turnNumber && canEverCast(d) && !d.types.includes('land');
        });
        if (cards.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'castFree', cards, min: 0, max: 1 }];
      }
      return;
    }
    case 'CastFreeFromHand': {
      const cards = player(s, item.controller).hand.filter((id) => {
        const d = defOf(s, s.cards[id]!);
        return canEverCast(d) && !d.types.includes('land') && objectManaValue(s, s.cards[id]!) <= amount;
      });
      if (cards.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'castFree', cards, min: 0, max: 1 }];
      return;
    }
    case 'ExileTopCastOneFree': {
      const top = topOfLibrary(s, item.controller, amount);
      for (const id of top) moveCard(ctx, id, 'exile');
      const exiled = top.filter((id) => s.cards[id]!.zone === 'exile');
      const castable = exiled.filter((id) => { const d = defOf(s, s.cards[id]!); return canEverCast(d) && !d.types.includes('land') && matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller }); });
      if (castable.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'castFree', cards: castable, min: 0, max: 1, restToBottom: exiled }];
      else {
        shuffleInPlace(s, exiled);
        for (const id of exiled) { moveCard(ctx, id, 'library'); const lib = player(s, s.cards[id]!.owner).library; lib.splice(lib.indexOf(id), 1); lib.push(id); }
      }
      return;
    }
    case 'AttachSubjectToCreatedToken': {
      // Ajani's Chosen: "If that enchantment is an Aura, you may attach it to the token."
      const aura = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
      const token = r.createdTokens.at(-1);
      if (aura?.zone === 'battlefield' && token && isAuraCard(s, aura.id) && canAttach(s, aura, s.cards[token])) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'attachToTarget', cards: [aura.id], min: 0, max: 1, attachHost: token }];
      return;
    }
    case 'RemoveLoreFromSagas': {
      const sagas = battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && (c.namedCounters?.lore ?? 0) > 0 && defOf(s, c).subtypes?.includes('Saga')).map((c) => c.id);
      if (sagas.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'removeLore', cards: sagas, min: 0, max: sagas.length }];
      return;
    }
    case 'CreateDemonCopy': {
      const t = r.previousTarget;
      const original = t?.kind === 'card' ? s.cards[t.card] : undefined;
      // "If you exiled a card this way."
      if (!original || original.zone !== 'exile') return;
      const def = s.cardDefs[original.defId]!;
      const definition = structuredClone(def);
      // "Except it's a 5/5 black Demon": those replace its color, creature types and base power and toughness.
      definition.power = 5;
      definition.toughness = 5;
      definition.colors = ['B'];
      definition.subtypes = ['Demon'];
      definition.types = [...new Set([...definition.types, 'creature' as const])];
      const printing = original.printing ?? def.printing;
      r.createdTokens.push(createToken(ctx, original.defId, item.controller, { definition, artDefId: original.defId, copiedName: def.name, ...(printing ? { printing } : {}) }));
      quinaFrogs(ctx, item.controller, r);
      return;
    }
    case 'GivePoison':
      for (const pid of targetPlayers(targets)) givePoison(ctx, pid, amount, item.controller);
      return;
    case 'EndTheTurn':
      s.endingTurn = true;
      return;
    case 'NextCreatureGainsHaste':
      player(s, item.controller).nextCreatureHasteTurn = s.turnNumber;
      return;
    case 'TripleTriad': {
      const exiled: InstanceId[] = [];
      for (const pid of aliveFromActive(s)) {
        const top = player(s, pid).library[0];
        if (!top) continue;
        moveCard(ctx, top, 'exile');
        exiled.push(top);
      }
      const mine = exiled.find((id) => s.cards[id]!.owner === item.controller);
      if (!mine) return;
      const mv = objectManaValue(s, s.cards[mine]!);
      for (const id of exiled) {
        if (id !== mine && objectManaValue(s, s.cards[id]!) >= mv) continue;
        s.cards[id]!.playableFromExile = { player: item.controller, source, untilTurn: s.turnNumber };
        s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true };
      }
      return;
    }
    case 'ExileRandomPermanentCopy': {
      for (let guard = 0; guard < 100; guard++) {
        const yard = player(s, item.controller).graveyard.filter((id) => isPermanentCard(defOf(s, s.cards[id]!)));
        if (yard.length === 0) return;
        const picked = yard[randomInt(s, yard.length)]!;
        const original = s.cards[picked]!;
        moveCard(ctx, picked, 'exile');
        const def = s.cardDefs[original.defId]!;
        const printing = original.printing ?? def.printing;
        const token = createToken(ctx, original.defId, item.controller, { definition: structuredClone(def), artDefId: original.defId, copiedName: def.name, ...(printing ? { printing } : {}) });
        s.cards[token]!.tapped = true;
        r.createdTokens.push(token);
        quinaFrogs(ctx, item.controller, r);
        if (!def.types.includes('land')) return;
      }
      return;
    }
    case 'MemoriesReturning': {
      const pool = topOfLibrary(s, item.controller, 5);
      if (pool.length === 0) return;
      for (const id of pool) ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: id, defId: s.cards[id]!.defId });
      // "Choose an opponent": asked when there's more than one.
      const opponents = aliveFromActive(s).filter((pid) => pid !== item.controller);
      r.memories = { pool: [...pool], step: 0, opponent: opponents[0] ?? item.controller };
      if (opponents.length > 1) s.pending = { kind: 'chooseOpponent', player: item.controller, opponents, purpose: 'memories' };
      else r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'memories', cards: [...pool], min: 1, max: 1 }];
      return;
    }
    case 'CastExiledOrTreasure': {
      const exiled = (r.exiledToPlay ?? []).filter((id) => s.cards[id]?.zone === 'exile');
      const castable = exiled.filter((id) => !defOf(s, s.cards[id]!).types.includes('land') && canEverCast(defOf(s, s.cards[id]!)));
      if (castable.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'castOrTreasure', cards: castable, min: 0, max: 1 }];
      else {
        r.createdTokens.push(createToken(ctx, 'treasure-token', item.controller));
        quinaFrogs(ctx, item.controller, r);
      }
      return;
    }
    case 'ReturnAllFromGraveyard': {
      const yard = player(s, item.controller).graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }));
      for (const id of yard) {
        moveCard(ctx, id, 'battlefield', { controller: item.controller, putTapped: !!effect.entersTapped });
        const c = s.cards[id]!;
        if (c.zone !== 'battlefield') continue;
        c.controller = item.controller;
        c.summoningSick = true;
        if ((effect.entersTapped && !landEntersUntapped(s, c)) || entersTapped(s, c)) c.tapped = true;
        if (effect.keywords?.length) addTemporaryEffect(s, { source, affected: id, keywords: [...effect.keywords] });
      }
      return;
    }
    case 'AdditionalLandThisTurn': {
      const p = player(s, item.controller);
      p.extraLandDrops = { turn: s.turnNumber, count: (p.extraLandDrops?.turn === s.turnNumber ? p.extraLandDrops.count : 0) + 1 };
      return;
    }
    case 'AdditionalEndStep':
      if (s.step === 'end' && (s.endStepsThisTurn ?? 0) === 1) s.extraEndSteps = (s.extraEndSteps ?? 0) + 1;
      return;
    case 'ExileTargetToCast':
      for (const id of cards) {
        if (s.cards[id]!.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'exile');
        if ((s.cards[id]!.zone as string) !== 'exile') continue;
        s.cards[id]!.playableFromExile = { player: item.controller, source, castOnly: true, ...(effect.playUntil === 'endOfYourNextTurn' ? { throughTurn: (s.players[item.controller]!.turnsTaken ?? 0) + 1 } : { untilTurn: s.turnNumber }) };
      }
      return;
    case 'ExileToCastAnyManaThisTurn':
      for (const id of cards) {
        if (s.cards[id]!.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'exile');
        const c = s.cards[id]!;
        if ((c.zone as string) !== 'exile') continue;
        s.castGroups = [...(s.castGroups ?? []), { id: newId(s, 'cast'), source, player: item.controller, turn: s.turnNumber, cards: [{ card: id, object: c.zoneChanges ?? 0, zone: 'exile' as const }], anyManaType: true, exileAfter: true }];
      }
      return;
    case 'ExileOwnersMayPlay': {
      const top = player(s, item.controller).library[0];
      for (const id of [...onBattlefield, ...(top ? [top] : [])]) {
        moveCard(ctx, id, 'exile');
        const c = s.cards[id]!;
        if (c.zone !== 'exile') continue;
        c.playableFromExile = { player: c.owner, source, throughTurn: (s.players[c.owner]!.turnsTaken ?? 0) + 1 };
      }
      return;
    }
    case 'PutDiscardedLandOntoBattlefield': {
      const lands = (r.discardedCards ?? []).filter((id) => s.cards[id]?.zone === 'graveyard' && hasType(s, s.cards[id]!, 'land'));
      if (lands.length) {
        r.putTapped = true;
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'battlefield', cards: lands, min: 0, max: 1 }];
      }
      return;
    }
    case 'MiracleCast':
      // Miracle: "you may cast it by paying [cost]" as the card's trigger resolves; it must still be the same card in hand.
      for (const id of item.kind === 'ability' && item.subject ? [item.subject] : []) {
        const c = s.cards[id];
        if (!c || c.zone !== 'hand' || c.owner !== item.controller) continue;
        if (item.kind === 'ability' && item.source === id && (c.zoneChanges ?? 0) !== (item.sourceObject ?? 0)) continue;
        c.castPermission = { player: item.controller, turn: s.turnNumber, manaCost: effect.castCost ?? '{0}', ignoreTiming: true, immediate: true, fromHand: true };
      }
      return;
    case 'CantLoseThisTurn':
      for (const pid of targetPlayers(targets)) s.players[pid]!.cantLoseTurn = s.turnNumber;
      return;
    case 'ReturnSpellToHand':
      for (const id of cards) {
        const index = s.stack.findIndex((i) => i.kind === 'spell' && i.card === id);
        if (index < 0) continue;
        s.stack.splice(index, 1);
        moveCard(ctx, id, 'hand');
      }
      return;
    case 'CastFromGraveyardFree':
      for (const id of cards) if (s.cards[id]!.zone === 'graveyard') s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, exileAfter: true, immediate: true };
      return;
    case 'ExileToCastFree':
      for (const id of cards) {
        if (s.cards[id]!.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'exile');
        // Mizzix's Mastery casts a copy; casting the exiled card itself, exiled again afterwards, comes to the same.
        s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, exileAfter: true, immediate: true };
      }
      return;
    case 'LinkPreviousTarget': {
      const t = r.previousTarget;
      const src = s.cards[source]!;
      if (t?.kind === 'card' && src.zone === 'battlefield') src.linkedCreature = { card: t.card };
      return;
    }
    case 'ChooseRival': {
      const src = s.cards[source]!;
      if (src.zone !== 'battlefield') return;
      const linked = src.linkedCreature ? s.cards[src.linkedCreature.card] : undefined;
      const theirs = linked ? (linked.zone === 'battlefield' ? linked.controller : linked.owner) : undefined;
      const opponents = aliveFromActive(s).filter((pid) => pid !== item.controller);
      // "As this creature transforms into Shinryu, choose an opponent": any of them (the chosen creature's controller first).
      src.rival = theirs && opponents.includes(theirs) ? theirs : opponents[0];
      if (opponents.length > 1) s.pending = { kind: 'chooseOpponent', player: item.controller, opponents: theirs && opponents.includes(theirs) ? [theirs, ...opponents.filter((o) => o !== theirs)] : opponents, purpose: 'rival' };
      return;
    }
    case 'ExileTopToPlayFree':
      for (const pid of targetPlayers(targets)) {
        for (const id of topOfLibrary(s, pid, amount)) {
          moveCard(ctx, id, 'exile');
          // Gix: played as the ability resolves (right away), lands too while you have a land drop.
          s.cards[id]!.playableFromExile = { player: item.controller, source, untilTurn: s.turnNumber, immediate: true };
          s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true };
        }
      }
      return;
    case 'CopyAbility':
      // "You may choose new targets for the copies."
      askCopyTargets(s, r, copyAbilities(s, targets, amount, item.controller));
      return;
    case 'DestroyAtEndStepIfAttacked': {
      const t = r.previousTarget?.kind === 'card' ? s.cards[r.previousTarget.card] : undefined;
      if (t?.zone === 'battlefield') t.destroyAtEndStepIfAttacked = true;
      return;
    }
    case 'SpellsCantBeCounteredThisTurn':
      player(s, item.controller).spellsUncounterableTurn = s.turnNumber;
      return;
    case 'GiveGift': {
      // Gift (rule 702.174): the opponent the gift was promised to gets it. A permanent's "when it enters"
      // trigger looks back at the permanent if it has left (rule 603.10).
      const src = s.cards[source];
      const to = giftRecipient(s, item);
      const def = src ? defOf(s, src) : undefined;
      const gift = def?.gift;
      if (!to || !gift || s.players[to]?.eliminated) return;
      if (gift === 'card') drawCards(ctx, to, 1);
      // Perch Protection: "they take an extra turn after this one" (extra turns are taken last-made first, rule 500.7).
      else if (gift === 'extraTurn') s.extraTurns = [...(s.extraTurns ?? []), to];
      else {
        const token = createToken(ctx, def!.giftToken!, to);
        if (gift === 'tappedFish' && s.cards[token]) s.cards[token]!.tapped = true;
        r.createdTokens.push(token);
        quinaFrogs(ctx, to, r);
      }
      ctx.ev.push({ type: 'GiftGiven', player: item.controller, to, card: source, gift });
      return;
    }
    case 'GainHexproofThisTurn':
      // Dawn's Truce: "You ... gain hexproof until end of turn": your opponents' spells and abilities can't target you.
      player(s, item.controller).hexproofTurn = s.turnNumber;
      return;
    case 'HexproofFromColorsThisTurn': {
      // "You and permanents you control": the permanents it affects are fixed now (rule 611.2c).
      const p = player(s, item.controller);
      p.hexproofFromColors = { turn: s.turnNumber, colors: effect.hexproofColors ?? [], cards: battlefield(s).filter((c) => c.controller === item.controller).map((c) => c.id) };
      return;
    }
    case 'ChangeSingleTarget': {
      // Return the Favor: the targeted spell or ability, still on the stack with a single target.
      const t = targets[0];
      const changing = t?.kind === 'ability' ? s.stack.find((x) => x.kind === 'ability' && x.id === t.ability) : t?.kind === 'card' ? s.stack.find((x) => x.kind === 'spell' && x.card === t.card) : undefined;
      if (!changing || !hasSingleTarget(changing)) return;
      askCopyTargets(s, r, [changing.id], { chooser: item.controller });
      return;
    }
    case 'MayAttachEquipmentToPreviousTarget': {
      const t = r.previousTarget;
      const host = t?.kind === 'card' ? s.cards[t.card] : undefined;
      if (!host || !isCreatureOnBattlefield(s, host)) return;
      const equipment = battlefield(s)
        .filter((e) => e.controller === item.controller && e.attachedTo !== host.id && currentDefinition(s, e).subtypes?.includes('Equipment') && !hasType(s, e, 'creature'))
        .map((e) => e.id);
      if (equipment.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'attachToTarget', cards: equipment, min: 0, max: 1, attachHost: host.id, ...(effect.untilEndOfTurn ? { unattachAtEndStep: true } : {}) }];
      return;
    }
    case 'ChoosePermanent': {
      const cards = battlefield(s)
        .filter((c) => !c.phasedOut && matchesObject(s, effect.filter, c, { controller: item.controller, source }) && (!effect.fromProliferated || (r.proliferated ?? []).includes(c.id)))
        .map((c) => c.id);
      if (cards.length === 0 || (effect.exactly !== undefined && cards.length < effect.exactly)) {
        if (effect.choiceThen === 'mark') r.chosen = [...(r.chosen ?? []), { player: item.controller, cards: [] }];
        return;
      }
      const chooser = effect.chosenByPreviousTargetPlayer ? (controllerOfTarget(s, r.previousTarget) ?? item.controller) : item.controller;
      // "Up to that many": none to choose when it's 0.
      if (effect.upToCount !== undefined) {
        const most = Math.min(cards.length, resolvedAmount(s, { ...effect, amount: effect.upToCount }, r));
        if (most <= 0) {
          if (effect.choiceThen === 'mark') r.chosen = [...(r.chosen ?? []), { player: item.controller, cards: [] }];
          return;
        }
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: chooser, purpose: effect.choiceThen ?? 'bounce', cards, min: 0, max: most }];
        return;
      }
      // "You may tap three untapped creatures you control" (Aziza): three or none, and none when there aren't three.
      if (effect.exactly && effect.optional) {
        if (cards.length >= effect.exactly) r.choiceQueue = [...(r.choiceQueue ?? []), { player: chooser, purpose: effect.choiceThen ?? 'bounce', cards, min: 0, max: effect.exactly, noneOrMax: true }];
        else r.chosen = [...(r.chosen ?? []), { player: item.controller, cards: [] }];
        return;
      }
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: chooser, purpose: effect.choiceThen ?? 'bounce', cards, min: effect.exactly ? effect.exactly : effect.optional || effect.anyNumber ? 0 : 1, max: effect.exactly ?? (effect.anyNumber ? cards.length : 1) }];
      return;
    }
    case 'AddSubtypes': {
      const at = newTimestamp(s);
      for (const id of onBattlefield) addSubtypes(s.cards[id]!, effect.addSubtypes ?? [], at, !!effect.untilEndOfTurn);
      return;
    }
    case 'BecomeCreature':
      for (const id of onBattlefield) {
        if (effect.becomes!.onlyIfNotCreature && hasType(s, s.cards[id]!, 'creature')) continue;
        s.cards[id]!.animated = { ...structuredClone(effect.becomes!), timestamp: newTimestamp(s) };
        if (effect.becomesPTFromAmount) { s.cards[id]!.animated!.power = amount; s.cards[id]!.animated!.toughness = amount; }
        if (effect.sacrificeAtEndStep) s.cards[id]!.sacrificeAtEndStep = true;
      }
      return;
    case 'RemoveCounters':
      for (const id of onBattlefield) {
        if (!effect.anyKind) {
          removeCounters(ctx, id, (effect.counter ?? '+1/+1') as never, effect.amount === undefined ? 1 : amount);
          continue;
        }
        // "Remove up to three counters" of any kinds (Mabel): +1/+1 counters first, then the others in the order they're listed.
        let left = amount;
        const kinds = [...((s.cards[id]!.counters ?? 0) > 0 ? ['+1/+1'] : []), ...Object.keys(s.cards[id]!.namedCounters ?? {})];
        for (const kind of kinds) if (left > 0) left -= removeCounters(ctx, id, kind as never, left);
      }
      return;
    case 'BecomeCopy': {
      const self = s.cards[source];
      const target = cards[0] ? s.cards[cards[0]] : undefined;
      if (!self || self.zone !== 'battlefield' || !target || target.zone !== 'battlefield') return;
      const original = copiableDefinition(s, target), definition = structuredClone(original);
      definition.id = self.defId;
      delete definition.token;
      const look = copyLook(s, target);
      self.copy = { definition, artDefId: look.artDefId, copiedName: original.name, ...(look.printing ? { printing: structuredClone(look.printing) } : {}) };
      newTimestamp(s);
      ctx.ev.push({ type: 'BecameCopy', card: self.id, copied: target.id, name: original.name });
      return;
    }
    case 'DoubleCounters':
      // Deepglow Skate: "double the number of each kind of counter on any number of target permanents" (each target
      // gets as many more of each kind as it has).
      for (const id of onBattlefield) {
        for (const [kind, n] of allCounters(s.cards[id]!)) if (n > 0) addCounters(ctx, id, n, item.controller, kind);
      }
      return;
    case 'ShuffleLibrary':
      for (const pid of targetPlayers(targets)) {
        shuffleInPlace(s, s.players[pid]!.library);
        ctx.ev.push({ type: 'LibraryShuffled', player: pid });
      }
      return;
    case 'AllowPlayExiledThisWay':
      for (const id of r.exiledToPlay ?? []) {
        if (s.cards[id]?.zone !== 'exile') continue;
        s.cards[id]!.playableFromExile = { player: item.controller, source, untilTurn: s.turnNumber, ...(effect.anyManaType ? { anyManaType: true } : {}), ...(effect.castOnly ? { castOnly: true } : {}) };
      }
      return;
    case 'PutFromHandOnTop': {
      const hand = player(s, item.controller).hand;
      const n = Math.min(effect.amount === undefined ? 1 : amount, hand.length);
      if (n > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'handToTop', cards: [...hand], min: n, max: n, ...(effect.toBottom ? { toBottom: true } : {}) }];
      return;
    }
    case 'BecomePrepared':
      for (const id of onBattlefield) becomePrepared(ctx, id);
      return;
    case 'Unprepare':
      for (const id of onBattlefield) unprepare(ctx, id);
      return;
    case 'EachPlayerMayWheel':
      r.choiceQueue = [...(r.choiceQueue ?? []), ...aliveFromActive(s).map((pid) => ({ player: pid, purpose: 'wheel' as const, cards: [source], min: 0, max: 1, drawCount: amount }))];
      return;
    case 'ExtraManaFromSubtype': {
      const p = player(s, item.controller);
      if (effect.landSubtype && effect.manaType) p.extraMana = [...(p.extraMana ?? []).filter((e) => e.turn === s.turnNumber), { turn: s.turnNumber, subtype: effect.landSubtype, mana: effect.manaType }];
      return;
    }
    case 'NextSpellCantBeCountered':
      player(s, item.controller).nextSpellUncounterableTurn = s.turnNumber;
      return;
    case 'Empower': {
      // "If excess damage was dealt ... empower Jace X": nothing when X is 0.
      if (amount <= 0 && typeof effect.amount === 'object') return;
      // Empower Jace N: a Jace token you control gets N loyalty counters; create one first if you have none.
      const jaces = () => battlefield(s).filter((c) => c.controller === item.controller && c.isToken && !c.phasedOut && subtypesOf(s, c).includes('Jace') && hasType(s, c, 'planeswalker'));
      let tokens = jaces();
      if (tokens.length === 0 && effect.token) {
        createToken(ctx, effect.token, item.controller);
        tokens = jaces();
      }
      if (tokens.length === 1) addCounters(ctx, tokens[0]!.id, amount, item.controller, 'loyalty');
      else if (tokens.length > 1) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'amass', cards: tokens.map((c) => c.id), min: 1, max: 1, amassCounters: amount, amassCounter: 'loyalty' }];
      return;
    }
    case 'CreateEmblem':
      if (effect.emblemStatic) s.emblemStatics = [...(s.emblemStatics ?? []), { controller: item.controller, name: defOf(s, s.cards[source]!).name, spec: structuredClone(effect.emblemStatic), timestamp: newTimestamp(s) }];
      return;
    case 'ProtectSubtypeUnlessPays': {
      // The player whose turn it is may pay; if they don't, their creatures can't attack your [subtype]s this turn.
      const payer = s.activePlayer;
      if (payer === item.controller || s.players[payer]!.eliminated || !effect.protectSubtype) return;
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: payer, purpose: 'payToAvoidCounter', cards: [source], min: 0, max: 1, payGeneric: effect.payGeneric ?? 0, protectSubtype: effect.protectSubtype, protectFor: item.controller }];
      return;
    }
    case 'ShuffleGraveyardIntoLibrary': {
      const p = player(s, item.controller);
      const moving = p.graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller }));
      if (effect.alsoHand) moving.push(...p.hand);
      for (const id of moving) moveCard(ctx, id, 'library');
      shuffleInPlace(s, p.library);
      ctx.ev.push({ type: 'LibraryShuffled', player: item.controller });
      if (effect.gainLifePerCard && moving.length) changeLife(ctx, item.controller, moving.length);
      return;
    }
    case 'SubjectEntersWithCounters': {
      const subject = item.kind === 'ability' ? item.subject : undefined;
      const c = subject ? s.cards[subject] : undefined;
      if (c?.zone === 'stack' && amount > 0) c.extraCountersOnEnter = (c.extraCountersOnEnter ?? 0) + amount;
      return;
    }
    case 'Stagger':
      for (const pid of targetPlayers(targets)) {
        const p = player(s, pid);
        p.staggeredBy = [...(p.staggeredBy ?? []), item.controller];
      }
      return;
    case 'WinGame':
      for (const pid of targetPlayers(targets)) {
        for (const other of alivePlayers(s)) if (other !== pid) s.players[other]!.lostToEffect = true;
      }
      return;
    case 'AttachLastEquipment': {
      const equipment = (s.cards[source]!.lastEquippedBy ?? [])
        .map((id) => s.cards[id]!)
        .find((e) => e.zone === 'battlefield' && e.controller === item.controller && !e.attachedTo);
      if (equipment && onBattlefield[0]) attach(ctx, equipment.id, onBattlefield[0]);
      return;
    }
    case 'CreateToken': {
      // "Create a number of tokens equal to ..." can be zero. "Its controller creates": under the target player.
      const players = targetPlayers(targets);
      // Adeline: for each opponent, a token tapped and attacking that player.
      if (effect.attackingEachOpponent) {
        for (const opp of alivePlayers(s).filter((p) => p !== item.controller)) {
          for (let i = 0; i < amount; i++) {
            const id = createToken(ctx, effect.token!, item.controller);
            s.cards[id]!.tapped = true;
            if (s.combat) s.combat.attacks.push({ attacker: id, defender: opp });
            r.createdTokens.push(id);
          }
        }
        if (amount > 0) quinaFrogs(ctx, item.controller, r);
        return;
      }
      // Furygale Flocking: for each opponent, tokens that attack that opponent this turn if able.
      if (effect.eachOpponentMustAttack) {
        for (const opp of alivePlayers(s).filter((p) => p !== item.controller)) {
          for (let i = 0; i < amount; i++) {
            const id = createToken(ctx, effect.token!, item.controller);
            s.cards[id]!.mustAttackPlayer = { player: opp, turn: s.turnNumber };
            r.createdTokens.push(id);
          }
        }
        if (amount > 0) quinaFrogs(ctx, item.controller, r);
        return;
      }
      const size = effect.tokenSizeFromCount ? countOf(s, effect.tokenSizeFromCount, item.controller, source) : effect.tokenSizeFromAmount !== undefined ? resolvedAmount(s, { ...effect, amount: effect.tokenSizeFromAmount }, r) : undefined;
      const createdBefore = r.createdTokens.length;
      let chooseDefenderFor: { card: InstanceId; defenders: PlayerId[]; player: PlayerId } | undefined;
      for (const pid of players.length > 0 ? players : [item.controller]) {
        for (let i = 0; i < amount; i++) {
          const id = createToken(ctx, effect.token!, pid);
          if (size !== undefined) s.cards[id]!.tokenSize = size;
          if (effect.entersTapped) s.cards[id]!.tapped = true;
          // Kav Landseeker: "At the beginning of the end step on your next turn, sacrifice that token."
          // Manaform Hellkite: "Exile that token at the beginning of the next end step."
          if (effect.exileAtEndStep) s.cards[id]!.exileAtEndStep = true;
          if (effect.sacrificeAtEndStep) {
            s.cards[id]!.sacrificeAtEndStep = true;
            if (effect.atYourEndStep) s.cards[id]!.sacrificeAtEndStepOf = item.controller;
            if (effect.onYourNextTurn) s.cards[id]!.sacrificeAfterTurn = s.turnNumber;
          }
          const defender = effect.attackingLikeSubject && item.kind === 'ability' ? item.defender : undefined;
          if (defender && s.combat && !s.players[defender]!.eliminated) {
            s.cards[id]!.tapped = true;
            s.combat.attacks.push({ attacker: id, defender });
            ctx.ev.push({ type: 'CreatureEnteredAttacking', card: id, defender });
          }
          // Warren Warleader: "tapped and attacking": its controller chooses which opponent (rule 508.4).
          if (effect.attackingChosenDefender && s.combat) {
            s.cards[id]!.tapped = true;
            const defenders = alivePlayers(s).filter((p) => p !== pid);
            if (defenders.length === 1) {
              s.combat.attacks.push({ attacker: id, defender: defenders[0]! });
              ctx.ev.push({ type: 'CreatureEnteredAttacking', card: id, defender: defenders[0]! });
            } else if (defenders.length > 1) chooseDefenderFor = { card: id, defenders, player: pid };
          }
          // Scriv: the Contract enters attached to the creature chosen as the target.
          const host = effect.attachToPreviousTarget && r.previousTarget?.kind === 'card' ? s.cards[r.previousTarget.card] : undefined;
          if (host && canAttach(s, s.cards[id]!, host)) attach(ctx, id, host.id);
          r.createdTokens.push(id);
        }
        // Quina, Qu Gourmet: "those tokens plus a 1/1 green Frog" (one Frog per Quina, per creation).
        if (amount > 0) quinaFrogs(ctx, pid, r);
      }
      if (chooseDefenderFor && s.cards[chooseDefenderFor.card]?.zone === 'battlefield') {
        s.pending = { kind: 'chooseDefender', player: chooseDefenderFor.player, card: chooseDefenderFor.card, defenders: chooseDefenderFor.defenders, entered: true };
        return;
      }
      // Kavaron Harrier: "Sacrifice that token at end of combat": a delayed triggered ability (rule 603.7).
      const made = r.createdTokens.slice(createdBefore).filter((id) => s.cards[id]?.zone === 'battlefield' && s.cards[id]!.defId === effect.token);
      if (effect.sacrificeAtEndOfCombat && made.length > 0) {
        const object = item.kind === 'ability' ? (item.sourceObject ?? 0) : (s.cards[source]?.zoneChanges ?? 0);
        const leaveCards = made.map((id) => ({ card: id, object: s.cards[id]!.zoneChanges ?? 0 }));
        s.delayedTriggers = [...(s.delayedTriggers ?? []), { source, sourceObject: object, controller: item.controller, turn: s.turnNumber, next: true, spec: { when: 'EndCombat', turn: 'Each', effects: [{ effect: 'EndStepLeave', target: 'You', endStepAction: 'sacrifice', leaveCards }] } }];
      }
      return;
    }
    case 'Counter':
      for (const target of targets) {
        if (target.kind !== 'ability') continue;
        const index = s.stack.findIndex((item) => item.kind === 'ability' && item.id === target.ability);
        if (index < 0) continue;
        const countered = s.stack[index] as AbilityItem;
        s.stack.splice(index, 1);
        ctx.ev.push({ type: 'AbilityCountered', ability: countered.id, source: countered.source, by: source });
      }
      for (const id of cards) {
        const index = s.stack.findIndex((i) => i.kind === 'spell' && i.card === id);
        if (index < 0 || cantBeCountered(s, id)) continue;
        const countered = s.stack[index] as SpellItem;
        s.stack.splice(index, 1);
        r.counteredManaSpent = (r.counteredManaSpent ?? 0) + countered.manaSpent;
        ctx.ev.push({ type: 'SpellCountered', card: id, defId: s.cards[id]!.defId, by: source });
        // Unravel: "If the amount of mana spent to cast that spell was less than its mana value, you draw a card."
        if (effect.drawIfUnderpaid && countered.manaSpent < objectManaValue(s, s.cards[id]!)) drawCards(ctx, item.controller, 1);
        // A flashback spell is exiled instead (rule 702.34a), and so is one cast with a permission that says so.
        const flashback = !!countered.flashback;
        moveCard(ctx, id, flashback || countered.exileAfter ? 'exile' : 'graveyard');
      }
      return;
    case 'PhaseOut': {
      phaseOutAll(ctx, onBattlefield);
      // They all phase out at once: one attached to another of them phases out indirectly, with it (rule 702.26h).
      const all = (r.phasedOut = [...(r.phasedOut ?? []), ...onBattlefield]);
      for (const id of all) {
        const c = s.cards[id]!;
        if (c.phasedOut && !c.phasedOutWith && c.attachedTo && all.includes(c.attachedTo) && s.cards[c.attachedTo]!.phasedOut) c.phasedOutWith = c.attachedTo;
      }
      return;
    }
    case 'ShieldPlayerUntilNextTurn':
      for (const pid of targetPlayers(targets)) {
        const p = player(s, pid);
        if (p.eliminated) continue;
        p.shielded = true;
        // Teferi's Reproach: their nonland permanents; Perch Protection: all of them, lands too.
        phaseOutAll(ctx, battlefield(s).filter((c) => c.controller === pid && !c.phasedOut && (effect.phaseOutLands || !hasType(s, c, 'land'))).map((c) => c.id));
      }
      return;
    case 'RevealCreaturesToBattlefield': {
      // "Reveal cards from the top of your library until you reveal that many creature cards. Put all creature
      // cards revealed this way onto the battlefield, then shuffle the rest of the revealed cards into your library."
      if (amount <= 0) return;
      const library = player(s, item.controller).library;
      const found: InstanceId[] = [];
      for (const id of [...library]) {
        if (found.length >= amount) break;
        ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: id, defId: s.cards[id]!.defId });
        if (defOf(s, s.cards[id]!).types.includes('creature')) found.push(id);
      }
      for (const id of found) {
        moveCard(ctx, id, 'battlefield');
        const c = s.cards[id]!;
        c.controller = item.controller;
        c.summoningSick = true;
        if (entersTapped(s, c)) c.tapped = true;
      }
      shuffleInPlace(s, library);
      ctx.ev.push({ type: 'LibraryShuffled', player: item.controller });
      return;
    }
    case 'RevealSeparatePiles': {
      // Fact or Fiction: the top cards are revealed; an opponent separates them into two piles. With more than one
      // opponent, the spell's controller chooses which one (listed from the next in turn order).
      const library = player(s, item.controller).library;
      const top = library.slice(0, amount);
      if (top.length === 0) return;
      for (const id of top) ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: id, defId: s.cards[id]!.defId });
      const living = alivePlayers(s);
      const at = living.indexOf(item.controller);
      const opponents = [...living.slice(at + 1), ...living.slice(0, at)].filter((p) => p !== item.controller);
      if (opponents.length > 1) {
        r.separating = [...top];
        s.pending = { kind: 'chooseOpponent', player: item.controller, opponents, purpose: 'separate' };
        return;
      }
      queueSeparatePiles(r, top, item.controller, opponents[0]);
      return;
    }
    case 'Connive': {
      // Lethal Scheme: "Each creature that convoked this spell connives." Each connives in turn (rule 701.50e), even
      // one that has left the battlefield: its controller as it last was there draws and discards, without the counter.
      // Ledger Shredder: "this creature connives" even if it has left, by its last known information (rule 701.50c).
      const self = effect.target === 'This' && item.kind === 'ability';
      const convoked = effect.target === 'ConvokedCreatures' && item.kind === 'spell' ? item.convoked ?? [] : self ? [source] : onBattlefield;
      const objects = effect.target === 'ConvokedCreatures' && item.kind === 'spell' ? item.convokedObjects ?? [] : self ? [item.sourceObject ?? 0] : [];
      r.conniving = convoked.map((id, i) => {
        const c = s.cards[id]!, object = objects[i] ?? c.zoneChanges ?? 0;
        const same = c.zone === 'battlefield' && (c.zoneChanges ?? 0) === object;
        return { card: id, object, controller: same ? c.controller : item.controller };
      }).filter((x) => !s.players[x.controller]!.eliminated);
      conniveNext(ctx, r);
      return;
    }
    case 'LookAtTopPutInHand': {
      const top = topOfLibrary(s, item.controller, amount);
      if (top.length === 0) return;
      const keep = Math.min(effect.keepX ? (r.item.x ?? 0) : effect.keep ?? 1, top.length);
      if (keep <= 0) { if (effect.restToGraveyard) for (const id of top) moveCard(ctx, id, 'graveyard'); return; }
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'hand', cards: top, min: keep, max: keep, ...(effect.restToGraveyard ? { restToGraveyard: true } : {}), ...(effect.restAnyOrder ? { restAnyOrder: true } : {}) }];
      return;
    }
    case 'ExileTopOfLibrary':
      for (const pid of targetPlayers(targets)) {
        for (const id of player(s, pid).library.slice(0, amount)) moveCard(ctx, id, 'exile');
      }
      return;
    case 'ReturnEnchantedCard': {
      // Animate Dead: "When this Aura enters, if it's on the battlefield, it loses 'enchant creature card in a graveyard'
      // and gains 'enchant creature put onto the battlefield with this Aura.' Return enchanted creature card to the
      // battlefield under your control and attach this Aura to it."
      const aura = s.cards[source]!;
      const back = aura.zone === 'battlefield' && aura.attachedTo ? s.cards[aura.attachedTo] : undefined;
      if (!back || back.zone !== 'graveyard') return;
      moveCard(ctx, back.id, 'battlefield', { controller: item.controller });
      if ((back.zone as string) !== 'battlefield') return;
      back.controller = item.controller;
      back.summoningSick = true;
      if (entersTapped(s, back)) back.tapped = true;
      back.animatedBy = { aura: aura.id, object: aura.zoneChanges ?? 0 };
      aura.enchantsReturned = { card: back.id, object: back.zoneChanges ?? 0 };
      aura.attachedTimestamp = newTimestamp(s);
      ctx.ev.push({ type: 'Attached', equipment: aura.id, creature: back.id });
      return;
    }
    case 'SacrificeAnimatedCreature': {
      // Animate Dead: "When this Aura leaves the battlefield, that creature's controller sacrifices it."
      const object = item.kind === 'ability' ? item.sourceObject : undefined;
      for (const c of battlefield(s)) {
        if (c.animatedBy?.aura === source && (object === undefined || [object, object - 1].includes(c.animatedBy.object))) sacrifice(ctx, c.id);
      }
      return;
    }
    case 'ExileAllGraveyards':
      for (const pid of alivePlayers(s)) for (const id of [...player(s, pid).graveyard]) moveCard(ctx, id, 'exile');
      return;
    case 'OpponentsLoseAllCounters':
      for (const pid of alivePlayers(s)) if (pid !== item.controller) delete player(s, pid).poison;
      return;
    case 'PreventCombatDamageToYouMakeTokens':
      if (effect.token) player(s, item.controller).inkshield = { turn: s.turnNumber, token: effect.token };
      return;
    case 'KeenDuel': {
      const opponent = targets.find((t) => t.kind === 'player');
      if (!opponent || opponent.kind !== 'player') return;
      const mine = player(s, item.controller).library[0];
      const theirs = player(s, opponent.player).library[0];
      for (const [who, top] of [[item.controller, mine], [opponent.player, theirs]] as const) if (top) ctx.ev.push({ type: 'CardRevealed', player: who, card: top, defId: s.cards[top]!.defId });
      const mv = (id: InstanceId | undefined) => (id ? objectManaValue(s, s.cards[id]!) : 0);
      const youLose = mv(theirs);
      const theyLose = mv(mine);
      if (youLose > 0) changeLife(ctx, item.controller, -youLose);
      if (theyLose > 0) changeLife(ctx, opponent.player, -theyLose);
      if (mine) moveCard(ctx, mine, 'hand');
      if (theirs) moveCard(ctx, theirs, 'hand');
      return;
    }
    case 'RevealTopToHandLoseLife': {
      const top = player(s, item.controller).library[0];
      if (!top) return;
      const lost = objectManaValue(s, s.cards[top]!);
      ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: top, defId: s.cards[top]!.defId });
      moveCard(ctx, top, 'hand');
      // Yuriko: "Each opponent loses life equal to that card's mana value."
      if (effect.opponentsLose) for (const opp of alivePlayers(s).filter((pid) => pid !== item.controller)) changeLife(ctx, opp, -lost);
      else changeLife(ctx, item.controller, -lost);
      return;
    }
    case 'AllowCastFromGraveyard':
      for (const id of cards) {
        const c = s.cards[id]!;
        if (c.zone !== 'graveyard') continue;
        // Torrential Gearhulk, Emet-Selch, Seifer: "you may cast target card": right away, ignoring timing (rule 608.2g).
        const spec = item.kind === 'ability' && item.ability !== undefined ? triggerSpec(s, item) : undefined;
        const onceMark = spec?.oncePerTurnWhenCast && item.kind === 'ability' ? `${item.source}#${spec.onceKey ?? item.ability}` : undefined;
        c.castPermission = { player: item.controller, turn: s.turnNumber, ...(effect.noExileAfter ? {} : { exileAfter: true }), ...(effect.free ? { free: true } : {}), ...(effect.castNow ? { ignoreTiming: true, immediate: true } : {}), ...(onceMark ? { onceMark } : {}) };
      }
      return;
    case 'AllowCastTargetFromAnyGraveyard': {
      const picked = cards.filter((id) => s.cards[id]!.zone === 'graveyard');
      if (picked.length === 0) return;
      s.castGroups = [...(s.castGroups ?? []), {
        id: newId(s, 'cast'), source, player: item.controller, turn: s.turnNumber,
        cards: picked.map((id) => ({ card: id, object: s.cards[id]!.zoneChanges ?? 0, zone: 'graveyard' as const })),
        anyManaType: true, exileAfter: true, immediate: true,
      }];
      return;
    }
    case 'SpellToBattlefieldTransformed': {
      const c = s.cards[source]!;
      if (item.kind !== 'spell' || c.zone !== 'stack') return;
      moveCard(ctx, source, 'exile');
      if ((c.zone as string) !== 'exile') return;
      moveCard(ctx, source, 'battlefield', { controller: item.controller, transformed: true });
      c.summoningSick = true;
      c.namedCounters = { ...c.namedCounters, finality: (c.namedCounters?.finality ?? 0) + 1 };
      return;
    }
    case 'CantCastSpellsThisTurn':
      for (const pid of targetPlayers(targets)) {
        if (effect.noncreatureOnly) player(s, pid).cantCastNoncreatureTurn = s.turnNumber;
        else player(s, pid).cantCastTurn = s.turnNumber;
      }
      return;
    case 'PreventDamageToYouThisTurn':
      player(s, item.controller).preventDamageTurn = s.turnNumber;
      return;
    case 'ChooseAndDestroy':
      queueChoices(s, effect, r, targetPlayers(targets), amount);
      return;
    case 'AttackTaxUntilYourNextTurn': {
      const p = player(s, item.controller);
      p.attackTaxes = [...(p.attackTaxes ?? []), amount];
      return;
    }
    case 'Transform':
      for (const id of onBattlefield) {
        const c = s.cards[id]!;
        // A face-down permanent can't transform (rule 701.28d).
        if (c.phasedOut || c.faceDown || !s.cardDefs[c.defId]?.backFace || c.copy) continue;
        c.transformed = !c.transformed;
        // A new timestamp (rule 613.7g).
        c.enteredTimestamp = newTimestamp(s);
        ctx.ev.push({ type: 'Transformed', card: id, toBack: c.transformed });
      }
      return;
    case 'ExileAndReturn':
      for (const id of onBattlefield) {
        const c = s.cards[id]!;
        if (c.phasedOut) continue;
        moveCard(ctx, id, 'exile');
        // A token ceases to exist in exile; a card returns as a new object.
        if (c.zone !== 'exile') continue;
        // Restoration Angel: "return that card to the battlefield under your control".
        moveCard(ctx, id, 'battlefield', { controller: effect.underYourControl ? item.controller : c.owner, transformed: effect.transformed ?? false });
        c.summoningSick = true;
        if (entersTapped(s, c)) c.tapped = true;
        // Daydream: "with a +1/+1 counter on it".
        if (effect.counters) addCounters(ctx, id, effect.counters, item.controller, effect.counter);
      }
      return;
    case 'AnimateVehicle': {
      // "Becomes an artifact creature until end of turn", with this effect's timestamp (rule 613.7a).
      const at = newTimestamp(s);
      for (const id of onBattlefield) if (!s.cards[id]!.phasedOut) { s.cards[id]!.crewed = true; s.cards[id]!.crewedTimestamp = at; }
      return;
    }
    case 'FlipCoin':
      for (const who of targetPlayers(targets)) {
        // Edgar's Two-Headed Coin: the first flip each turn comes up heads.
        const p = s.players[who]!;
        const twoHeaded = p.coinHeadsTurn !== s.turnNumber && battlefield(s).some((c) => c.controller === who && !c.phasedOut && defOf(s, c).statics?.some((st) => st.firstCoinFlipsHeads));
        if (twoHeaded) p.coinHeadsTurn = s.turnNumber;
        const won = twoHeaded || randomInt(s, 2) === 1;
        r.wonFlip = won;
        ctx.ev.push({ type: 'CoinFlipped', player: who, won });
        if (won) r.coinHeads = (r.coinHeads ?? 0) + 1;
        // "Flip five coins": the rest of them (Edgar's coin makes all the coins of that first flip heads).
        for (let i = 1; i < (effect.coins ?? 1); i++) {
          const heads = twoHeaded || randomInt(s, 2) === 1;
          ctx.ev.push({ type: 'CoinFlipped', player: who, won: heads });
          if (heads) r.coinHeads = (r.coinHeads ?? 0) + 1;
        }
      }
      return;
    case 'CommanderToHand': {
      const commanders = player(s, item.controller).command.filter((id) => s.cards[id]!.isCommander && s.cards[id]!.owner === item.controller);
      if (commanders.length === 1) {
        moveCard(ctx, commanders[0]!, 'hand');
        // It came from the command zone on purpose: don't offer to send it straight back (rule 903.9b).
        s.cards[commanders[0]!]!.commanderStays = true;
      }
      else if (commanders.length > 1) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'hand', cards: commanders, min: 1, max: 1 }];
      return;
    }
    case 'EachMatchingDealsDamage':
      // "Each creature deals 1 damage to its controller" (Rakdos Charm).
      if (effect.toController) {
        for (const c of battlefield(s)) {
          if (c.phasedOut || !hasType(s, c, 'creature') || !matchesObject(s, effect.filter, c, { controller: item.controller, source })) continue;
          dealDamage(ctx, c.id, { kind: 'player', player: c.controller }, effect.amount !== undefined ? amount : powerOf(s, c), false);
        }
        return;
      }
      // "Each creature deals damage to itself equal to its power" (Wave of Reckoning).
      if (effect.toItself) {
        for (const c of battlefield(s)) {
          if (c.phasedOut || !hasType(s, c, 'creature') || !matchesObject(s, effect.filter, c, { controller: item.controller, source })) continue;
          const power = powerOf(s, c);
          if (power > 0) dealDamage(ctx, c.id, { kind: 'card', card: c.id }, power, false);
        }
        return;
      }
      for (const t of targets) {
        for (const c of battlefield(s)) {
          if (c.phasedOut || !matchesObject(s, effect.filter, c, { controller: item.controller, source })) continue;
          if (!hasType(s, c, 'creature')) continue;
          dealDamage(ctx, c.id, t, powerOf(s, c), false);
        }
      }
      return;
    case 'RollDie': {
      const sides = Math.max(1, amount);
      r.dieRoll = randomInt(s, sides) + 1;
      ctx.ev.push({ type: 'DieRolled', player: item.controller, sides, result: r.dieRoll });
      return;
    }
    case 'LookAtTopPutMatching': {
      const top = topOfLibrary(s, item.controller, amount);
      if (top.length === 0) return;
      // "Reveal the top four cards of your library" (Satyr Wayfinder, Atraxa): every player sees them.
      if (effect.revealTop) for (const id of top) ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: id, defId: s.cards[id]!.defId });
      const matching = top.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller }));
      const defender = item.kind === 'ability' ? item.defender : undefined;
      const attacking = effect.lookAttacking && defender && s.combat ? { lookAttacking: true, attackDefender: defender } : {};
      // Atraxa: one card for each card type.
      const max = effect.anyNumber ? matching.length : effect.onePerType ? Math.min(effect.onePerType.length, matching.length) : Math.min(effect.takeIfGainedLife && s.players[item.controller]!.lifeGainedThisTurn ? effect.takeIfGainedLife : effect.takeTwoIfInstantAndSorceryInGraveyard && instantAndSorceryInGraveyard(s, item.controller) ? 2 : effect.lookTake ?? 1, matching.length);
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'lookTop', cards: matching, min: 0, max, ...(effect.maxTotalManaValue !== undefined ? { maxTotalManaValue: effect.maxTotalManaValue } : {}), looked: top, ...(effect.onePerType ? { onePerType: effect.onePerType } : {}), ...(effect.lookEntersTapped || effect.lookAttacking ? { lookTapped: true } : {}), ...attacking, lookTo: effect.lookTo ?? 'hand', ...(effect.castOneFreeIfExiledAtLeast !== undefined ? { castOneFreeIfExiledAtLeast: effect.castOneFreeIfExiledAtLeast } : {}), ...(effect.attachOneTo ? { attachOneTo: effect.attachOneTo } : {}), ...(effect.attachEquipmentToYourCreature ? { attachEquipment: true } : {}), ...(effect.restStayOnTop ? { restOnTop: true } : {}), ...(effect.restToGraveyard ? { restToGraveyard: true } : {}), ...(effect.restAnyOrder ? { restAnyOrder: true } : {}), ...(effect.revealTop ? { revealed: true } : {}), ...(effect.revealTaken ? { revealTaken: true } : {}), ...(effect.lookBattlefieldIfYourTurn ? { battlefieldIfYourTurn: true } : {}) }];
      return;
    }
    case 'DestroyAttachedEquipment': {
      const host = r.previousTarget?.kind === 'card' ? r.previousTarget.card : undefined;
      const gear = host ? battlefield(s).filter((c) => c.attachedTo === host && isEquipment(s, c)).map((c) => c.id) : [];
      if (gear.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'destroy', cards: gear, min: 0, max: 1 }];
      return;
    }
    case 'ReflexiveTrigger': {
      const c=s.cards[source]!;
      // Yuna's Whistle: "When you reveal a creature card this way": only if RevealUntil found one.
      if (effect.ifRevealed && r.revealedManaValue === undefined) return;
      // Auron: "put a +1/+1 counter on it. When you do, ...": only if the counter was put.
      if (effect.ifCountersPut && !r.countersPut) return;
      // Wick's Patrol: "Mill three cards. When you do, ...": only if a card was milled.
      if (effect.ifMilled && !r.milledCount) return;
      const spec = structuredClone(effect.trigger!);
      // "Put that many counters": the number is fixed as the reflexive trigger is created.
      for (const e of spec.effects) if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'nonlandExiledThisWay') e.amount = r.nonlandExiledThisWay ?? 0;
      for (const e of spec.effects) if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'revealedManaValue') e.amount = r.revealedManaValue ?? 0;
      // Tester of the Tangential: "you may pay {X}. When you do, move X +1/+1 counters": the X paid for the parent.
      for (const e of spec.effects) if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'x') e.amount = resolvedAmount(s, e, r);
      // Forum Filibuster: "attached to that token".
      for (const e of spec.effects) if (e.attachToCreatedToken) { const token = r.createdTokens.at(-1); if (!token) return; e.attachToCard = token; }
      // "Up to that many target ...": that many "up to one" slots, each with the effects that follow it (Seasoned
      // Cryomancer's stun counter), fixed now. None: the "when you do" didn't happen (Loamcrafter Faun discarding no land).
      if (spec.effects.some((e) => e.repeatSlots !== undefined)) {
        const effects = spec.effects;
        const followers = (i: number): EffectSpec[] => { const out: EffectSpec[] = []; for (let j = i + 1; j < effects.length && effects[j]!.perAnyTarget; j++) out.push(effects[j]!); return out; };
        const repeated = new Set<number>();
        let none = false;
        spec.effects = effects.flatMap((e, i) => {
          if (e.repeatSlots === undefined) return repeated.has(i) ? [] : [e];
          const n = resolvedAmount(s, { ...e, amount: e.repeatSlots }, r);
          if (n <= 0) none = true;
          const after = followers(i);
          after.forEach((_, k) => repeated.add(i + 1 + k));
          const { repeatSlots: _, ...slot } = e;
          return Array.from({ length: Math.max(0, n) }, () => [{ ...slot, upTo: true, group: e.group ?? 'repeat' }, ...after]).flat();
        });
        if (none) return;
      }
      // An attack trigger's "defending player" carries over to its reflexive trigger (Auron).
      s.triggerQueue.push({source,ability:-1,controller:item.controller,sourceZone:item.kind==='ability'?item.sourceZone:'stack',sourceObject:item.kind==='ability'?item.sourceObject:c.zoneChanges,spec,...(item.kind==='ability'&&item.defender?{defender:item.defender}:{})});
      return;
    }
    case 'CreateTokenCopy':
      // Good King Mog XII: "a copy of a non-Saga token you control": chosen as it resolves, not targeted.
      if (effect.chooseOnResolution) {
        const options = battlefield(s).filter((c) => !c.phasedOut && c.controller === item.controller && matchesObject(s, effect.filter, c, { controller: item.controller, source })).map((c) => c.id);
        if (options.length === 1) r.createdTokens.push(createTokenCopy(ctx, options[0]!, item.controller));
        else if (options.length > 1) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'copyToken', cards: options, min: 1, max: 1 }];
        return;
      }
      // Offspring: "create a 1/1 token copy of it" even after it has left the battlefield, as it last existed there
      // (rule 608.2h). Left and back: a new object, so the last known copy too.
      if (effect.copyLastKnown && effect.target === 'This' && item.kind === 'ability') {
        const c = s.cards[source];
        const here = !!c && c.zone === 'battlefield' && !c.phasedOut && (c.zoneChanges ?? 0) === (item.sourceObject ?? 0);
        const from = here ? { definition: copiableDefinition(s, c), ...copyLook(s, c) } : item.lastSourceCopy;
        if (!from) return;
        const definition = structuredClone(from.definition);
        if (effect.copyBasePT) { definition.power = effect.copyBasePT[0]; definition.toughness = effect.copyBasePT[1]; }
        if (effect.copyKeywords) definition.keywords = [...new Set([...(definition.keywords ?? []), ...effect.copyKeywords])];
        // The token shows the card's own printed 1/1 token (Intrepid Rabbit's is TBLB 2), not the card.
        const art = definition.offspringToken ? s.cardDefs[definition.offspringToken] : undefined;
        const artDefId = art ? art.id : from.artDefId, printing = art ? art.printing : from.printing;
        const token = createToken(ctx, from.defId, item.controller, { definition, artDefId, copiedName: definition.name, ...(printing ? { printing } : {}) });
        r.createdTokens.push(token);
        // Stormsplitter: "Exile that token at the beginning of the next end step."
        if (effect.exileAtEndStep) s.cards[token]!.exileAtEndStep = true;
        quinaFrogs(ctx, item.controller, r);
        return;
      }
      // "For each creature target player controls, create a token that's a copy of that creature" (Face Yourself).
      for (const id of effect.copyOfCard ? cards : effect.eachCreatureOfTarget ? battlefield(s).filter((c) => !c.phasedOut && targetPlayers(targets).includes(c.controller) && isCreatureOnBattlefield(s, c)).map((c) => c.id) : onBattlefield) {
        // Kindred Charge: "For each creature you control of the chosen type".
        if (effect.ofChosenCreatureType && !(r.chosenCreatureType && subtypesOf(s, s.cards[id]!).includes(r.chosenCreatureType))) continue;
        for (let i = 0; i < (effect.amount === undefined ? 1 : amount); i++) {
          // "Target player creates a token that's a copy of ..." (Echocasting Symposium): the player chosen for target `from`.
          const fromPlayer = effect.from !== undefined ? item.targets[effect.from] : undefined;
          const tokenController = fromPlayer?.kind === 'player' ? fromPlayer.player : item.controller;
          const token = createTokenCopy(ctx, id, tokenController, effect.equipCostsLess, effect.copyLegendary, (d) => {
            // Face Yourself: "except it has haste and 'At the beginning of the end step, if you don't control a planeswalker, sacrifice this token.'"
            if (effect.copyKeywords) d.keywords = [...new Set([...(d.keywords ?? []), ...effect.copyKeywords])];
            if (effect.copyAddSubtypes) d.subtypes = [...new Set([...(d.subtypes ?? []), ...effect.copyAddSubtypes])];
            if (effect.copyAddTypes) d.types = [...new Set([...d.types, ...effect.copyAddTypes])];
            if (effect.copyBasePT) { d.power = effect.copyBasePT[0]; d.toughness = effect.copyBasePT[1]; }
            if (effect.copyReturnsExiledCard) d.triggers = [...(d.triggers ?? []), { when: 'LeavesBattlefield', what: { self: true }, effects: [{ effect: 'ReturnLinkedExiledCard', target: 'You' }] }];
            if (effect.copySacrificeUnlessPlaneswalker) {
              d.triggers = [...(d.triggers ?? []), { when: 'EndStep', turn: 'Each', ifYouControlNone: { types: ['planeswalker'] }, effects: [{ effect: 'Sacrifice', target: 'You', amount: 1, filter: { self: true }, noChoice: true }] }];
            }
          });
          if (effect.copyReturnsExiledCard && s.cards[id]?.zone === 'exile') s.cards[token]!.returnsExiledCard = id;
          if (effect.sacrificeAtEndStep) s.cards[token]!.sacrificeAtEndStep = true;
          // "At the beginning of your next end step": only the controller's.
          if (effect.sacrificeAtEndStep && effect.atYourEndStep) s.cards[token]!.sacrificeAtEndStepOf = item.controller;
          if (effect.sacrificeAtNextUpkeep) s.cards[token]!.sacrificeAtNextUpkeep = true;
          if (effect.exileAtEndStep) s.cards[token]!.exileAtEndStep = true;
          if (effect.entersTapped) s.cards[token]!.tapped = true;
          // Redoubled Stormsinger: "tapped and attacking" (the player the triggering creature attacks).
          const attackTarget = effect.attackingLikeSubject && item.kind === 'ability' ? item.defender : undefined;
          if (attackTarget && s.combat && !s.players[attackTarget]!.eliminated) {
            s.cards[token]!.tapped = true;
            s.combat.attacks.push({ attacker: token, defender: attackTarget });
            ctx.ev.push({ type: 'CreatureEnteredAttacking', card: token, defender: attackTarget });
          }
          r.createdTokens.push(token);
        }
      }
      if (onBattlefield.length) quinaFrogs(ctx, item.controller, r);
      return;
    case 'Myriad': {
      // Rule 702.116a: "for each opponent other than defending player, you may create a token ... tapped and attacking
      // that player or a planeswalker they control". Each opponent is asked about in turn order; the tokens come after.
      // If the creature has left the battlefield, the tokens copy it as it last existed there (rule 608.2h).
      if (item.kind !== 'ability' || !s.combat) return;
      const defender = item.defender;
      const object = item.sourceObject ?? 0;
      if (!onBattlefield.includes(source) && !item.lastSourceCopy) return;
      const at = s.turnOrder.indexOf(item.controller);
      const opponents = [...s.turnOrder.slice(at + 1), ...s.turnOrder.slice(0, at)].filter((p) => p !== defender && !s.players[p]!.eliminated);
      if (opponents.length === 0) return;
      r.myriad = { creature: source, object, opponents, chosen: [] };
      askMyriad(ctx, r, item.controller, source);
      return;
    }
    case 'GrantTrigger':
      for (const id of onBattlefield) addTemporaryEffect(s, { source, affected: id, trigger: effect.trigger! });
      return;
    case 'SetBasePT': {
      const timestamp = newTimestamp(s);
      // PuPu UFO: "base power becomes equal to" a number; its base toughness stays the printed one.
      for (const id of onBattlefield) {
        // Biomass Mutation: "base power and toughness X/X" (both from the amount).
        const src = s.cards[source];
        if (effect.ptFromSource && (!src || src.zone !== 'battlefield')) return;
        const pt: [number, number] = effect.ptFromSource ? [powerOf(s, src!), toughnessOf(s, src!)] : effect.powerFromAmount ? [amount, effect.toughnessFromAmount ? amount : defOf(s, s.cards[id]!).toughness ?? 0] : [effect.power!, effect.toughness!];
        addTemporaryEffect(s, { source, affected: id, basePowerToughness: pt, timestamp, ...(effect.untilYourNextTurn ? { untilNextTurnOf: item.controller } : {}) });
      }
      return;
    }
    case 'ModifyPT':
    case 'GrantKeywords':
    case 'GrantFlags':
      for (const id of onBattlefield) {
        // "Double (or triple) its power and toughness": add what it has now (rule 701.10e-f).
        const extra = effect.multiplyPT ? effect.multiplyPT - 1 : 0;
        const plusP = extra ? extra * powerOf(s, s.cards[id]!) : 0;
        const plusT = extra ? extra * toughnessOf(s, s.cards[id]!) : 0;
        addTemporaryEffect(s, {
          source,
          affected: id,
          ...(effect.power !== undefined || effect.powerFromAmount || extra
            ? { power: (effect.power ?? 0) + plusP + (effect.powerFromAmount ? (effect.subtractAmount ? -amount : amount) : 0) }
            : {}),
          ...(effect.toughness !== undefined || effect.toughnessFromAmount || extra
            ? { toughness: (effect.toughness ?? 0) + plusT + (effect.toughnessFromAmount ? (effect.subtractAmount ? -amount : amount) : 0) }
            : {}),
          ...(effect.keywords ? { keywords: [...effect.keywords] } : {}),
          ...(effect.chosenKeyword && r.chosenKeyword ? { keywords: [r.chosenKeyword] as NonNullable<EffectSpec['keywords']> } : {}),
          ...(effect.flags ? { flags: [...effect.flags] } : {}),
          ...(effect.whileYouControlSource ? { whileControlledBy: item.controller } : {}),
          ...(effect.untilYourNextTurn ? { untilNextTurnOf: item.controller } : {}),
          ...(effect.indefinitely ? { indefinite: true } : {}),
        });
      }
      return;
    case 'ExileUntilSourceLeaves':
      // If the source already left, nothing is exiled (rule 610.3c).
      if (s.cards[source]!.zone !== 'battlefield') return;
      for (const id of onBattlefield) {
        moveCard(ctx, id, 'exile');
        s.cards[id]!.exiledUntilLeaves = source;
      }
      return;
    case 'ExileTopCardToPlay': {
      // "Exile the top card for each present vote": none when the count is zero.
      if (typeof effect.amount === 'object' && amount <= 0) return;
      // "Until you exile another card with this": the earlier card can't be played any more.
      if (effect.untilNextFromSource) {
        for (const c of Object.values(s.cards)) {
          if (c.zone === 'exile' && c.playableFromExile?.source === source && c.playableFromExile.untilReplaced) delete c.playableFromExile;
        }
      }
      // Reno and Rude: the top card of the damaged player's library, playable only if a later step says so.
      if (effect.fromDefendersLibrary) {
        const victim = item.kind === 'ability' ? item.defender : undefined;
        for (const id of victim ? topOfLibrary(s, victim, Math.max(1, amount)) : []) {
          moveCard(ctx, id, 'exile');
          r.exiledToPlay = [...(r.exiledToPlay ?? []), id];
        }
        return;
      }
      // Fireglass Mentor: exile them all, then choose the one that may be played this turn.
      if (effect.chooseOneToPlay) {
        const exiled = topOfLibrary(s, item.controller, Math.max(1, amount));
        for (const id of exiled) moveCard(ctx, id, 'exile');
        const still = exiled.filter((id) => s.cards[id]?.zone === 'exile');
        if (still.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'playOneExiled', cards: still, min: 1, max: 1 }];
        return;
      }
      for (const id of topOfLibrary(s, item.controller, Math.max(1, amount))) {
        moveCard(ctx, id, 'exile');
        r.exiledTopToPlay = [...(r.exiledTopToPlay ?? []), { card: id, object: s.cards[id]!.zoneChanges ?? 0 }];
        r.revealedManaValue = manaValue(parseManaCost(defOf(s, s.cards[id]!).manaCost));
        s.cards[id]!.playableFromExile = {
          player: item.controller,
          source,
          ...(effect.thisTurn ? { untilTurn: s.turnNumber } : {}),
          ...(effect.playUntil === 'yourNextEndStep' ? { endSteps: s.players[item.controller]!.endStepsBegun ?? 0 } : {}),
          ...(effect.playUntil === 'endOfYourNextTurn' ? { throughTurn: (s.players[item.controller]!.turnsTaken ?? 0) + 1 } : {}),
          ...(effect.untilNextFromSource ? { untilReplaced: true } : {}),
          ...(effect.whileSourceGetsLore ? { loreTurn: s.turnNumber } : {}),
          ...(effect.whileSacrificedNontoken ? { whileSacrificedNontoken: true } : {}),
          ...(effect.whileYouControlSubtype ? { whileYouControlSubtype: effect.whileYouControlSubtype } : {}),
        };
        // Urza: "you may play that card without paying its mana cost".
        if (effect.free) s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true };
      }
      return;
    }
    case 'AddMana': {
      const recipient = targets.find(t => t.kind === 'player');
      // "Add {R} for each lore counter": no color to choose.
      if (effect.manaType) {
        if (recipient?.kind === 'player') for (let i = 0; i < amount; i++) addMana(ctx, recipient.player, effect.manaType, source, effect.manaRestricted);
        // Rousing Refrain: this mana isn't lost as steps and phases end this turn.
        if (effect.manaUntilEndOfTurn && recipient?.kind === 'player' && amount > 0) {
          const p = player(s, recipient.player);
          const pool = p.keptMana?.turn === s.turnNumber ? p.keptMana.pool : {};
          pool[effect.manaType] = (pool[effect.manaType] ?? 0) + amount;
          p.keptMana = { turn: s.turnNumber, pool };
        }
        return;
      }
      // Opal Palace: a color in the commander's color identity (none if it has no colors).
      const identity = effect.commanderIdentityColors && recipient?.kind === 'player'
        ? COLORS.filter((color) => Object.values(s.cards).some((x) => x.isCommander && x.owner === recipient.player && (defOf(s, x).colorIdentity ?? []).includes(color)))
        : undefined;
      if (identity && identity.length === 0) return;
      if (recipient?.kind === 'player' && amount > 0) s.pending = { kind: 'chooseMana', player: recipient.player, recipient: recipient.player, amount, ...(identity ? { options: identity } : effect.manaTypes ? { options: [...effect.manaTypes] } : {}), ...(effect.opalMana ? { opal: true } : {}), ...(effect.chooseEach ? { each: true } : {}) };
      return;
    }
    case 'CopyCreature': {
      const t = targets.find(t=>t.kind==='card');
      const src=s.cards[source];
      const target=t?.kind==='card' ? s.cards[t.card] : undefined;
      // Hall of Echoes: "The 'legend rule' doesn't apply to permanents you control this turn."
      if(effect.legendRuleOffThisTurn) player(s,item.controller).legendRuleOffTurn=s.turnNumber;
      if(src?.zone==='battlefield' && !src.phasedOut && target && isCreatureOnBattlefield(s,target)) {
        const pending={kind:'copyCreature' as const,player:item.controller,source,target:target.id,sourceObject:src.zoneChanges??0,targetObject:target.zoneChanges??0,effect:structuredClone(effect)};
        // "This land becomes a copy" (no "may"): done right away.
        if(effect.legendRuleOffThisTurn || effect.copyAtOnce) { becomeCopy(ctx,pending,r); break; }
        s.pending=pending;
      }
      break;
    }
    case 'MillAndGrantOneCast': {
      const milled: CastGroup['cards'] = [];
      let land = false;
      for (const t of targets) {
        if (t.kind !== 'player') continue;
        for (const id of topOfLibrary(s,t.player,amount)) {
          land ||= hasType(s,s.cards[id]!,'land');
          moveCard(ctx,id,'graveyard');
          const c=s.cards[id]!;
          if (c.zone==='graveyard' || c.zone==='exile') milled.push({card:id,object:c.zoneChanges??0,zone:c.zone});
        }
      }
      if (land && effect.token) {
        r.createdTokens.push(createToken(ctx,effect.token,item.controller));
        quinaFrogs(ctx, item.controller, r);
      }
      if (milled.length) s.castGroups=[...(s.castGroups??[]),{id:newId(s,'cast'),source,player:item.controller,turn:s.turnNumber,cards:milled}];
      return;
    }
    case 'Mill':
      for (const t of targets) {
        if (t.kind !== 'player') continue;
        const count = effect.halfLibrary ? Math.floor(s.players[t.player]!.library.length / 2) : amount;
        // The Water Crystal: an opponent of its controller mills that many plus four.
        const extra = count > 0 ? battlefield(s).filter((c) => c.controller !== t.player && !c.phasedOut).reduce((n, c) => n + (defOf(s, c).statics ?? []).reduce((m, st) => m + (st.opponentsMillExtra ?? 0), 0), 0) : 0;
        for (const id of topOfLibrary(s, t.player, count + extra)) {
          moveCard(ctx, id, 'graveyard');
          s.cards[id]!.milledBy = { source, turn: s.turnNumber };
          if (effect.mayPlayMilledThisTurn && s.cards[id]!.zone === 'graveyard') s.cards[id]!.castPermission = { player: item.controller, turn: s.turnNumber };
          r.milledManaValue = (r.milledManaValue ?? 0) + objectManaValue(s, s.cards[id]!);
          r.milledCount = (r.milledCount ?? 0) + 1;
        }
      }
      return;
    case 'LookAndExileTop': {
      const top = player(s, item.controller).library[0];
      if (top) s.pending = { kind: 'exileTop', player: item.controller, card: top };
      return;
    }
    case 'EnterAttacking': {
      const c = s.cards[source]!;
      // The Ninja must still be the card in hand that was revealed.
      if ((c.zone !== 'hand' && c.zone !== 'command') || (c.zoneChanges ?? 0) !== ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0)) return;
      moveCard(ctx, source, 'battlefield', { controller: item.controller });
      c.tapped = true;
      c.summoningSick = true;
      const defender = item.kind === 'ability' ? item.defender : undefined;
      if (s.combat && defender && !s.players[defender]!.eliminated) s.combat.attacks.push({ attacker: source, defender });
      return;
    }
    case 'MayAttachEquipmentToThis': {
      const host = s.cards[source]!;
      if (host.zone !== 'battlefield' || (host.zoneChanges ?? 0) !== ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0) || !isCreatureOnBattlefield(s, host)) return;
      // `anyNumber`: anyone's Equipment, any number (Armory Automaton before it targeted; kept for saved games).
      const equipment = battlefield(s)
        .filter((e) => (effect.anyNumber || e.controller === item.controller) && !e.phasedOut && e.attachedTo !== source && currentDefinition(s, e).subtypes?.includes('Equipment') && !hasType(s, e, 'creature'))
        .map((e) => e.id);
      if (equipment.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'attachToSource', cards: equipment, min: 0, max: effect.anyNumber ? equipment.length : 1 }];
      return;
    }
    case 'RemoveFromCombat':
      for (const id of onBattlefield) removeFromCombat(s, id);
      return;
    case 'ShuffleThisIntoLibrary': {
      const c = s.cards[source]!;
      if (c.zone !== 'graveyard' || (c.zoneChanges ?? 0) !== ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0)) return;
      moveCard(ctx, source, 'library');
      shuffleInPlace(s, s.players[c.owner]!.library);
      return;
    }
    case 'ExileGraveyardsCopyCreature': {
      // The reflexive trigger resolving: a copy of its target, if it's still legal (an artifact, losing its other card types).
      if (effect.target === 'TargetCardExiledThisWay') {
        for (const id of cards) {
          createArtifactCopy(ctx, id, item.controller);
          quinaFrogs(ctx, item.controller, r);
        }
        return;
      }
      const creatures: InstanceId[] = [];
      for (const pid of alivePlayers(s)) {
        if (pid === item.controller) continue;
        for (const id of [...s.players[pid]!.graveyard]) {
          moveCard(ctx, id, 'exile');
          if (defOf(s, s.cards[id]!).types.includes('creature')) creatures.push(id);
        }
      }
      // "When you do, choose up to one target creature card exiled this way": a reflexive trigger, its target chosen
      // as it's put on the stack (rule 603.12).
      if (creatures.length > 0) {
        const c = s.cards[source]!;
        const exiledThisWay = creatures.map((id) => ({ card: id, object: s.cards[id]!.zoneChanges ?? 0 }));
        s.triggerQueue.push({ source, ability: -1, controller: item.controller, sourceZone: item.kind === 'ability' ? item.sourceZone : 'stack', sourceObject: item.kind === 'ability' ? item.sourceObject : c.zoneChanges, spec: { when: 'Reflexive', effects: [{ effect: 'ExileGraveyardsCopyCreature', target: 'TargetCardExiledThisWay', upTo: true, filter: { types: ['creature'] }, exiledThisWay }] } });
      }
      return;
    }
    case 'CreateDelayedTrigger': {
      const object = item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0);
      // Amounts counted in this resolution ("that many": Synthetic Destiny) are fixed now.
      const spec = structuredClone(effect.trigger!);
      for (const e of spec.effects) if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'exiledThisWay') e.amount = r.exiledCount ?? 0;
      for (const e of spec.effects) if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'counteredManaSpent') e.amount = r.counteredManaSpent ?? 0;
      // Dragonhawk, Fate's Tempest: "for each of those cards that are still exiled".
      if (effect.keepExiledToPlay) for (const e of spec.effects) e.exiledThisWay = [...(r.exiledTopToPlay ?? [])];
      const kept = effect.keepPreviousTarget ? (r.previousTarget?.kind === 'card' ? r.previousTarget.card : undefined) : effect.keepSubject && item.kind === 'ability' ? item.subject : undefined;
      if (effect.keepPreviousTarget && !kept) return;
      // Arcane Denial: the countered spell's controller.
      const prev = effect.forPreviousTargetController && r.previousTarget?.kind === 'card' ? s.cards[r.previousTarget.card] : undefined;
      if (effect.forPreviousTargetController && !prev) return;
      s.delayedTriggers = [...(s.delayedTriggers ?? []), { source, sourceObject: object, controller: prev ? prev.controller : item.controller, turn: s.turnNumber + (effect.nextTurn ? 1 : 0), spec, ...(kept ? { subject: kept } : {}), ...(kept && effect.keepPreviousTarget ? { subjectObject: s.cards[kept]?.zoneChanges ?? 0 } : {}), ...(effect.next ? { next: true } : {}), ...(effect.emblem ? { emblem: true } : {}), ...(effect.untilYourNextTurn ? { untilYourNextTurn: true } : {}), ...(effect.throughYourNextTurn ? { throughYourNextTurn: true } : {}), ...(effect.untilFires ? { untilFires: true } : {}), ...(effect.thisCombat ? { thisCombat: true } : {}) }];
      return;
    }
    case 'ExileAndCopyToCast':
      for (const id of cards) {
        const c = s.cards[id]!;
        if (c.zone !== 'graveyard') continue;
        moveCard(ctx, id, 'exile');
        if (!isSpellCard(defOf(s, c))) continue;
        // "Copy it. You may cast the copy": right away (rule 608.2g). The spell is a copy (asCopy): the card stays in exile.
        c.castPermission = { player: item.controller, turn: s.turnNumber, exileAfter: true, ignoreTiming: true, immediate: true, asCopy: true, ...(effect.castCost ? { manaCost: effect.castCost } : {}), ...(effect.castFreeNow ? { free: true } : {}) };
      }
      return;
    case 'ExileUntilFound':
      for (const pid of targetPlayers(targets)) {
        const library = s.players[pid]!.library;
        const subject = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
        const limit = effect.lesserThanSubject && subject ? objectManaValue(s, subject) : Infinity;
        const passed: InstanceId[] = [];
        while (library.length > 0) {
          const top = library[0]!;
          moveCard(ctx, top, 'exile');
          if (!matchesObject(s, effect.filter, s.cards[top]!, { controller: item.controller }) || objectManaValue(s, s.cards[top]!) >= limit) { passed.push(top); continue; }
          s.cards[top]!.castPermission = {
            player: item.controller,
            turn: s.turnNumber,
            ...(effect.payCost ? {} : { free: true }),
            ...(effect.hasteSacrifice ? { hasteSacrifice: true } : {}),
            // Jodah: cast as the trigger resolves, so timing doesn't apply, and only right away.
            ...((effect.lesserThanSubject && !effect.castThisTurn) || effect.discover || effect.castNow || effect.castByDiscarding ? { ignoreTiming: true, immediate: true } : {}),
            // The Infamous Cruelclaw: a discard instead of its mana cost.
            ...(effect.castByDiscarding ? { discardCost: 1 } : {}),
            // Discover: or put it into your hand.
            ...(effect.discover ? { orHand: true } : {}),
            // Cascade, Jodah: or on the bottom with the rest.
            ...(effect.uncastToBottom && effect.restToBottom ? { orBottom: passed.length } : {}),
          };
          break;
        }
        // Jodah: "Put the rest on the bottom of your library in a random order."
        if (effect.restToBottom) {
          shuffleInPlace(s, passed);
          for (const id of passed) {
            moveCard(ctx, id, 'library');
            library.splice(library.indexOf(id), 1);
            library.push(id);
          }
        }
      }
      return;
    case 'ExileRandomFromOpponentGraveyards':
      for (const pid of alivePlayers(s)) {
        if (pid === item.controller) continue;
        const yard = s.players[pid]!.graveyard;
        if (yard.length === 0) continue;
        const picked = yard[randomInt(s, yard.length)]!;
        moveCard(ctx, picked, 'exile');
        if (hasType(s, s.cards[picked]!, 'land')) continue;
        // "You may cast any number of spells from among cards exiled this way": right away, as the trigger resolves.
        s.cards[picked]!.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true, ownerLosesLife: true };
      }
      return;
    case 'DigForLands': {
      const looked = topOfLibrary(s, item.controller, amount);
      if (looked.length === 0) return;
      r.choiceQueue = [
        ...(r.choiceQueue ?? []),
        { player: item.controller, purpose: 'hand', cards: looked, min: 0, max: 1 },
        { player: item.controller, purpose: 'digLands', cards: looked.filter((id) => hasType(s, s.cards[id]!, 'land')), min: 0, max: looked.length, looked },
      ];
      return;
    }
    case 'Amass': {
      // Amass (rule 701.47): with no Army, create a 0/0 Zombie Army token first; with several, choose one.
      let armies = battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && subtypesOf(s, c).includes('Army'));
      if (armies.length === 0 && effect.token) {
        createToken(ctx, effect.token, item.controller);
        armies = battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && subtypesOf(s, c).includes('Army'));
      }
      if (armies.length === 1) amassOnto(ctx, armies[0]!.id, item.controller, amount, effect.amassType);
      else if (armies.length > 1) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'amass', cards: armies.map((c) => c.id), min: 1, max: 1, amassCounters: amount, ...(effect.amassType ? { amassType: effect.amassType } : {}) }];
      return;
    }
    case 'PutExiledWithThisIntoGraveyard': {
      const object = item.kind === 'ability' ? item.sourceObject : undefined;
      const exiled = Object.values(s.cards).filter((c) => c.zone === 'exile' && c.exiledWith?.source === source && (object === undefined || c.exiledWith.sourceObject === object)).map((c) => c.id);
      if (exiled.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'exiledToGraveyard', cards: exiled, min: 1, max: 1, ...(effect.landToken ? { landToken: effect.landToken } : {}), ...(effect.token ? { nonlandToken: effect.token } : {}) }];
      return;
    }
    case 'TurnFaceUp':
      for (const id of onBattlefield) turnFaceUp(ctx, id, item.controller);
      return;
    case 'TurnFaceDown':
      for (const id of onBattlefield) if (!s.cards[id]!.phasedOut) turnFaceDown(ctx, id);
      return;
    case 'Manifest':
      // "Its controller manifests the top card of their library" (Reality Shift): each target player, else you.
      for (const pid of targetPlayers(targets).length > 0 ? targetPlayers(targets) : [item.controller]) {
        for (const id of topOfLibrary(s, pid, amount)) manifest(ctx, id, pid, !!effect.cloak);
      }
      return;
    case 'TwoPilesOpponentChooses': {
      const object = item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : (item.sourceObject ?? 0);
      const down = topOfLibrary(s, item.controller, amount);
      for (const id of down) {
        moveCard(ctx, id, 'exile', { silent: true });
        // Face down: nobody may look at them yet.
        s.cards[id]!.linkedExile = { source, sourceObject: object, lookers: [] };
      }
      const up = topOfLibrary(s, item.controller, amount);
      for (const id of up) moveCard(ctx, id, 'exile');
      r.piles = { down, up };
      const opponents = alivePlayers(s).filter((p) => p !== item.controller);
      if (opponents.length > 1) s.pending = { kind: 'chooseOpponent', player: item.controller, opponents, purpose: 'piles' };
      else if (opponents[0]) askPile(s, r, opponents[0], source);
      return;
    }
    case 'EachExilesUntilNonlandCastOthers': {
      const exiled: InstanceId[] = [];
      for (const pid of aliveFromActive(s)) {
        const library = s.players[pid]!.library;
        while (library.length > 0) {
          const top = library[0]!;
          moveCard(ctx, top, 'exile');
          exiled.push(top);
          if (!hasType(s, s.cards[top]!, 'land')) break;
        }
      }
      r.denyPool = { cards: exiled, spells: amount };
      const opponents = alivePlayers(s).filter((p) => p !== item.controller);
      if (opponents.length > 1) s.pending = { kind: 'chooseOpponent', player: item.controller, opponents, purpose: 'deny' };
      else if (opponents[0]) askDeny(s, r, opponents[0], item.controller, ctx);
      return;
    }
    case 'ExileThisSuspended':
      if (item.kind === 'spell') {
        (item as SpellItem).exileAfter = true;
        (item as SpellItem).suspendOnResolve = amount;
      }
      return;
    case 'RemoveTimeCounter': {
      const c = s.cards[source];
      if (c?.zone === 'exile' && c.suspended) removeCounters(ctx, c.id, 'time', 1);
      return;
    }
    case 'CastSuspendedFree': {
      // "If it's exiled, you may cast it without paying its mana cost" (rule 702.62a).
      const c = s.cards[source];
      if (c?.zone === 'exile' && c.suspended && isSpellCard(defOf(s, c))) c.castPermission = { player: c.owner, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true };
      return;
    }
    case 'CopySpellForEachOtherCreature': {
      // Mirrorwing Dragon: each copy targets a different other creature the spell's controller controls that it could target.
      const spellCard = item.kind === 'ability' ? item.subject : undefined;
      const original = s.stack.find((x): x is SpellItem => x.kind === 'spell' && x.card === spellCard);
      if (!original || defOf(s, s.cards[original.card]!).cantBeCopied) return;
      const copier = original.controller;
      const from = s.cards[original.card]!;
      const slots = choosingEffects(effectsOf(s, original));
      const others = battlefield(s).filter((c) => c.controller === copier && c.id !== source && !c.phasedOut && isCreatureOnBattlefield(s, c)
        && original.targets.every((t, i) => t.kind !== 'card' || t.card !== source || isLegalTarget(s, slots[i]!, { kind: 'card', card: c.id }, copier, original.card)));
      for (const other of others) {
        const id = `${original.card}c${(s.nextCopyId = (s.nextCopyId ?? 0) + 1)}`;
        s.cards[id] = { ...structuredClone(from), id, owner: copier, controller: copier, spellCopy: true, zone: 'stack', zoneChanges: 0 };
        const targetsFor: Target[] = original.targets.map((t) => (t.kind === 'card' && t.card === source ? { kind: 'card', card: other.id } : t));
        const copy = { ...structuredClone(original), id: `${original.id}c${s.nextCopyId}`, card: id, controller: copier, manaSpent: 0, targets: targetsFor };
        delete copy.flashback;
        s.stack.push(copy);
        ctx.ev.push({ type: 'SpellCopied', card: id, original: original.card, player: copier, defId: from.defId });
      }
      return;
    }
    case 'RevealTopLoseLifeRepeat':
      revealTopLoseLife(ctx, item.controller, source);
      if (player(s, item.controller).library.length > 0 && !s.players[item.controller]!.eliminated) s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: ['Reveal another', 'Stop'], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'revealAgain' };
      return;
    case 'LivingEnd': {
      const exiled: Record<PlayerId, InstanceId[]> = {};
      for (const pid of aliveFromActive(s)) {
        exiled[pid] = [];
        for (const id of [...player(s, pid).graveyard]) {
          if (!hasType(s, s.cards[id]!, 'creature')) continue;
          moveCard(ctx, id, 'exile');
          if (s.cards[id]!.zone === 'exile') exiled[pid]!.push(id);
        }
      }
      for (const c of battlefield(s)) if (!c.phasedOut && isCreatureOnBattlefield(s, c)) sacrifice(ctx, c.id);
      for (const [pid, ids] of Object.entries(exiled)) for (const id of ids) {
        if (s.cards[id]?.zone !== 'exile') continue;
        moveCard(ctx, id, 'battlefield', { controller: pid });
        const c = s.cards[id]!;
        c.controller = pid;
        c.summoningSick = true;
        if (entersTapped(s, c)) c.tapped = true;
      }
      return;
    }
    case 'ExileTopAsManyAsYouChoose': {
      r.exiledAsChosen = { cards: [], total: 0, limit: amount };
      if (player(s, item.controller).library.length === 0) return;
      s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: ['Exile the top card', 'Stop'], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'exileMore' };
      return;
    }
    case 'CastCopyOfTriggeringCardFree': {
      // Surge to Victory: the exiled card stays in exile; a copy of it is cast.
      const subject = item.kind === 'ability' ? item.subject : undefined;
      const c = subject ? s.cards[subject] : undefined;
      if (!c || c.zone !== 'exile' || !isSpellCard(defOf(s, c))) return;
      c.castPermission = { player: item.controller, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true, asCopy: true };
      return;
    }
    case 'LifeForColorlessThisTurn':
      player(s, item.controller).lifeManaTurn = s.turnNumber;
      return;
    case 'DoubleSpellX': {
      const spell = item.kind === 'ability' ? s.stack.find((i): i is SpellItem => i.kind === 'spell' && i.card === item.subject) : undefined;
      if (spell) spell.x = (spell.x ?? 0) * 2;
      return;
    }
    case 'CopyTriggeringAbility': {
      const original = item.kind === 'ability' && item.subjectAbility ? s.stack.find((x): x is AbilityItem => x.kind === 'ability' && x.id === item.subjectAbility) : undefined;
      if (!original || original.activatedSpec?.cantBeCopied) return;
      const copy = { ...structuredClone(original), id: newId(s, 's') };
      s.stack.push(copy);
      askCopyTargets(s, r, [copy.id]);
      return;
    }
    case 'MoveAllCounters': {
      // Nexus Mentality: from the earlier target onto this one.
      const fromT = r.previousTarget;
      const from = fromT?.kind === 'card' ? s.cards[fromT.card] : undefined;
      if (!from || from.zone !== 'battlefield') return;
      for (const id of onBattlefield) {
        if (id === from.id) continue;
        for (const [kind, n] of allCounters(from)) {
          const moved = removeCounters(ctx, from.id, kind, n);
          if (moved > 0) addCounters(ctx, id, moved, item.controller, kind === '+1/+1' ? undefined : kind);
        }
      }
      return;
    }
    case 'RemoveAllCountersDraw': {
      let removed = 0;
      for (const id of onBattlefield) for (const [kind, n] of allCounters(s.cards[id]!)) removed += removeCounters(ctx, id, kind, n);
      if (removed > 0) drawCards(ctx, item.controller, removed);
      return;
    }
    case 'CastAsThoughFlashThisTurn':
      for (const pid of targetPlayers(targets).length ? targetPlayers(targets) : [item.controller]) player(s, pid).flashTurn = s.turnNumber;
      return;
    case 'RevealTopLandsToBattlefield': {
      const library = player(s, item.controller).library;
      const revealed = topOfLibrary(s, item.controller, amount);
      for (const id of revealed) ctx.ev.push({ type: 'CardRevealed', player: item.controller, card: id, defId: s.cards[id]!.defId });
      const lands = revealed.filter((id) => hasType(s, s.cards[id]!, 'land'));
      for (const id of lands) {
        moveCard(ctx, id, 'battlefield');
        if (s.cards[id]?.zone === 'battlefield') s.cards[id]!.tapped = true;
      }
      r.landsPutThisWay = lands.filter((id) => s.cards[id]?.zone === 'battlefield');
      const rest = revealed.filter((id) => !lands.includes(id) && s.cards[id]?.zone === 'library');
      for (const id of rest) library.splice(library.indexOf(id), 1);
      shuffleInPlace(s, rest);
      library.push(...rest);
      return;
    }
    case 'UntapLandsPutThisWay':
      for (const id of r.landsPutThisWay ?? []) if (s.cards[id]?.zone === 'battlefield') untap(ctx, s.cards[id]!);
      return;
    case 'ReturnCreaturesOfChosenParity':
      s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: ['Odd', 'Even'], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'parity' };
      return;
    case 'OtherTokensBecomeCopy': {
      const tokens = battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && c.isToken).map((c) => c.id);
      if (tokens.length > 1) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'tokenModel', cards: tokens, min: 0, max: 1 }];
      return;
    }
    case 'LookTopHandBottomExile': {
      const looked = topOfLibrary(s, item.controller, 3);
      if (looked.length > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'iterateHand', cards: looked, min: 1, max: 1 }];
      return;
    }
    case 'ManifestDread': {
      const looked = topOfLibrary(s, item.controller, 2);
      if (looked.length === 1) manifest(ctx, looked[0]!, item.controller);
      else if (looked.length === 2) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'manifestDread', cards: looked, min: 1, max: 1 }];
      return;
    }
    case 'Regenerate':
      // Swarmyard: a regeneration shield on each target still on the battlefield (rule 701.19a).
      for (const id of onBattlefield) s.cards[id]!.regenerationShields = (s.cards[id]!.regenerationShields ?? 0) + 1;
      return;
    case 'Hideaway': {
      const looked = topOfLibrary(s, item.controller, amount);
      if (looked.length > 0) {
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'hideaway', cards: looked, min: 1, max: 1 }];
      }
      return;
    }
    case 'ExileFromEachGraveyard': {
      const object = item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0);
      for (const pid of alivePlayers(s)) {
        const matching = s.players[pid]!.graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller }));
        if (matching.length === 0) continue;
        // "Exile an instant or sorcery card from each graveyard": the Saga's controller chooses one from each.
        if (matching.length === 1) {
          moveCard(ctx, matching[0]!, 'exile');
          // Face up: everyone may look at it.
          s.cards[matching[0]!]!.linkedExile = { source, sourceObject: object, lookers: [...s.turnOrder] };
        } else r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'exile', cards: matching, min: 1, max: 1, exileLinkedTo: { source, sourceObject: object } }];
      }
      return;
    }
    case 'GrantLinkedExileCast': {
      const object = item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0);
      const linked = Object.values(s.cards).filter(
        (c) => c.zone === 'exile' && c.linkedExile?.source === source && c.linkedExile.sourceObject === object && isSpellCard(defOf(s, c)),
      );
      if (linked.length === 0) return;
      s.castGroups = [
        ...(s.castGroups ?? []),
        {
          id: newId(s, 'cast'),
          source,
          player: item.controller,
          turn: s.turnNumber,
          cards: linked.map((c) => ({ card: c.id, object: c.zoneChanges ?? 0, zone: 'exile' as const })),
          ...(effect.anyManaType ? { anyManaType: true } : {}),
        },
      ];
      return;
    }
    case 'PlayLinkedExile': {
      const source = sourceOf(item);
      const object = item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : ((item.kind === 'ability' ? item.sourceObject : undefined) ?? 0);
      for (const c of Object.values(s.cards)) {
        if (c.zone !== 'exile' || c.linkedExile?.source !== source || c.linkedExile.sourceObject !== object) continue;
        // Fight Rigging: "you may play the exiled card without paying its mana cost": right away, as this resolves (rule 608.2g).
        c.castPermission = { player: item.controller, turn: s.turnNumber, ...(effect.free ? { free: true, ignoreTiming: true, immediate: true } : { genericReduction: amount }) };
        c.linkedExile = { ...c.linkedExile, lookers: [...new Set([...c.linkedExile.lookers, item.controller])] };
      }
      return;
    }
    case 'OpponentsCreaturesLoseHexproof':
      player(s, item.controller).lighthouseTurn = s.turnNumber;
      return;
    case 'ForageCastFromGraveyard':
      // Osteomancer Adept: until end of turn (this turn), creature spells from your graveyard by foraging.
      player(s, item.controller).forageCastTurn = s.turnNumber;
      return;
    case 'Forage': {
      // "You may forage" (rule 701.61): a Food you control or three cards from your graveyard. "If you do" sees this choice.
      const pid = item.controller;
      r.chosen = [];
      if (!canForage(s, pid)) return;
      const yard = forageGraveyard(s, pid);
      r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'forage', cards: [...forageFoods(s, pid), ...(yard.length >= FORAGE_EXILE ? yard : [])], min: effect.optional ? 0 : 1, max: FORAGE_EXILE }];
      return;
    }
    case 'Surveil':
    case 'Scry':
      if (effect.returnIfManaValueAtMostLifeGained) r.surveilReturnAtMost = player(s, item.controller).lifeGainedThisTurn ?? 0;
      if (effect.returnIfMatches) r.surveilReturnIf = effect.returnIfMatches;
      r.surveilQueue.push(...topOfLibrary(s, item.controller, amount));
      r.scrying = effect.effect === 'Scry';
      return;
    case 'ReturnToBattlefield':
      // Soul of Windgrace: "put a land card from a graveyard onto the battlefield": chosen as it resolves, not targeted.
      if (effect.chooseOnResolution) {
        const yards = effect.fromAnyGraveyard ? alivePlayers(s).flatMap((pid) => player(s, pid).graveyard) : player(s, item.controller).graveyard;
        const options = yards.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }));
        if (options.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'battlefield', cards: options, min: effect.optional ? 0 : 1, max: 1, ...(effect.entersTapped ? { enterTapped: true } : {}), ...(effect.counters ? { extraCounters: effect.counters, ...(effect.counter ? { extraCounterKind: effect.counter } : {}) } : {}) }];
        return;
      }
      for (const id of cards) {
        const c = s.cards[id]!;
        if (c.zone !== 'graveyard' && !(c.zone === 'exile' && (effect.target === 'TargetCardExiledWithSource' || (effect.target === 'PreviousTarget' && r.exiledCards?.includes(id))))) continue;
        const linked = effect.attachToReturnedTarget === undefined ? undefined : item.targets[effect.attachToReturnedTarget];
        const candidate = linked?.kind === 'card' ? s.cards[linked.card] : undefined;
        const subjectHost = effect.attachToSubject && item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
        const tokenHost = effect.attachToCard ? s.cards[effect.attachToCard] : undefined;
        const host = subjectHost?.zone === 'battlefield' ? subjectHost : tokenHost?.zone === 'battlefield' ? tokenHost : candidate && r.returnedObjects?.[candidate.id] === (candidate.zoneChanges ?? 0) ? candidate : undefined;
        const attaching = effect.attachToReturnedTarget !== undefined || !!effect.attachToSubject || !!effect.attachToCard || !!effect.attachToCreatedToken;
        // Illegal Auras stay in the graveyard; Equipment still enters unattached.
        if (attaching && defOf(s, c).subtypes?.includes('Aura') && !canAttach(s, { ...c, controller: effect.underYourControl ? item.controller : c.controller }, host)) continue;
        // Any other Aura chooses what it enchants as it enters; with nothing legal it stays put (rule 303.4f).
        const hosts = !attaching && isAuraCard(s, id) ? auraHosts(s, id, effect.underYourControl ? item.controller : c.owner) : undefined;
        if (hosts && hosts.length === 0) continue;
        const defenders = effect.attacking && s.combat ? alivePlayers(s).filter((p) => p !== item.controller) : [];
        if (defenders.length > 1 && !r.attackingDefender) {
          s.pending = { kind: 'chooseDefender', player: item.controller, card: id, defenders };
          return;
        }
        const defender = r.attackingDefender ?? defenders[0];
        moveCard(ctx, id, 'battlefield', { transformed: effect.transformed ?? false, putTapped: !!effect.entersTapped });
        r.returnedObjects ??= {};
        r.returnedObjects[id] = c.zoneChanges ?? 0;
        if (effect.underYourControl) c.controller = item.controller;
        if (attaching && host && canAttach(s, c, host)) attach(ctx, id, host.id);
        if (hosts) r.choiceQueue = [{ player: c.controller, purpose: 'auraHost', cards: hosts, min: 1, max: 1, attachCard: id }, ...(r.choiceQueue ?? [])];
        c.summoningSick = true;
        if ((effect.entersTapped && !landEntersUntapped(s, c)) || entersTapped(s, c)) c.tapped = true;
        if (effect.losesAbilities) {
          c.lostAbilities = true;
          c.lostAbilitiesTimestamp = newTimestamp(s);
        }
        if (effect.exileAtEndStep && (c.zone as string) === 'battlefield') c.exileAtEndStep = true;
        // Dance of the Manse: "if X is 6 or more, those permanents are 4/4 creatures in addition to their other types".
        if (effect.becomes && effect.becomesIfXAtLeast !== undefined && (item.x ?? 0) >= effect.becomesIfXAtLeast) c.animated = { ...structuredClone(effect.becomes), timestamp: newTimestamp(s) };
        if (effect.addSubtypes && effect.effect === 'ReturnToBattlefield') addSubtypes(c, effect.addSubtypes, newTimestamp(s));
        // Chorale of the Void: tapped and attacking the player the triggering creature attacked.
        const like = effect.attackingLikeSubject && item.kind === 'ability' ? item.defender : undefined;
        if (like && s.combat && !s.players[like]!.eliminated && isCreatureOnBattlefield(s, c)) {
          c.tapped = true;
          s.combat.attacks.push({ attacker: id, defender: like });
          ctx.ev.push({ type: 'CreatureEnteredAttacking', card: id, defender: like });
        }
        if (effect.attacking && s.combat && defender && defenders.includes(defender)) {
          s.combat.attacks.push({ attacker: id, defender });
          ctx.ev.push({ type: 'CreatureEnteredAttacking', card: id, defender });
        }
        delete r.attackingDefender;
        addCounters(ctx, id, effect.counters ?? 0, item.controller, effect.counter);
        if (effect.unearth) {
          c.unearthed = true;
          addTemporaryEffect(s, { source: id, affected: id, keywords: ['Haste'] });
        }
        if (effect.returnToHandAtEndStep) {
          c.returnToHandAtEndStep = true;
          addTemporaryEffect(s, { source: id, affected: id, keywords: ['Haste'] });
        }
      }
      return;
    case 'Attach': {
      // Blacksmith's Talent: "attach target Equipment you control to up to one target creature you control"; nothing
      // happens if the Equipment is no longer a legal target.
      // The Equipment is the target slot before this one (the creature's slot is the previous target by now).
      const slot = r.chosenUsed - 2;
      const before = effect.attachPreviousTarget && slot >= 0 && sameTargetObject(s, item, slot) ? item.targets[slot] : undefined;
      const attachment = effect.attachPreviousTarget ? (before?.kind === 'card' ? before.card : undefined) : source;
      if (!attachment) return;
      for (const id of onBattlefield) attach(ctx, attachment, id);
      return;
    }
    case 'AttachOneOfPut': {
      // Gilgamesh: "you may attach one of them to a Samurai you control": neither is targeted; both are chosen as this resolves.
      // An Equipment that left the battlefield (or came back as a new object) is no longer one of them.
      const equipment = (effect.equipmentPut ?? []).filter(({ card, object }) => s.cards[card]?.zone === 'battlefield' && (s.cards[card]!.zoneChanges ?? 0) === object).map(({ card }) => card);
      const hosts = battlefield(s).filter((c) => c.controller === item.controller && isCreatureOnBattlefield(s, c) && matchesObject(s, effect.filter, c, { controller: item.controller, source })).map((c) => c.id);
      if (equipment.length && hosts.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'attachOneOf', cards: equipment, min: 0, max: 1, attachHosts: hosts }];
      return;
    }
    case 'AttachToThis':
      // Armory Automaton: "attach any number of target Equipment to it". The ability's source must still be the same
      // creature on the battlefield.
      if (!isCreatureOnBattlefield(s, s.cards[source]) || (item.kind === 'ability' && (s.cards[source]!.zoneChanges ?? 0) !== (item.sourceObject ?? 0))) return;
      for (const id of onBattlefield) attach(ctx, id, source);
      return;
    case 'Untap': {
      const untapped = onBattlefield.filter((id) => untap(ctx, s.cards[id]!));
      if (untapped.length > 0) ctx.ev.push({ type: 'CardsUntapped', player: item.controller, cards: untapped });
      return;
    }
    case 'ChooseTarget':
      return;
    case 'SpellEntersWithCounters': {
      const spell = item.kind === 'ability' && item.subject ? s.stack.find((x): x is Extract<typeof x, { kind: 'spell' }> => x.kind === 'spell' && x.card === item.subject) : undefined;
      if (spell && amount > 0) spell.extraEntryCounters = (spell.extraEntryCounters ?? 0) + amount;
      return;
    }
    case 'AllowCastFreeThisTurnThenBottom':
      for (const id of cards) {
        const c = s.cards[id]!;
        if (c.zone === 'exile' && isSpellCard(defOf(s, c))) c.castPermission = { player: item.controller, turn: s.turnNumber, free: true, bottomAfter: true };
      }
      return;
    case 'ExileSubjectToPlay': {
      // "Exile one of them" (Conspiracy Theorist, a "one or more" trigger): with several of the cards
      // still in the graveyard, the controller chooses which one as the ability resolves.
      const subjects = item.kind === 'ability' ? (item.subjects ?? (item.subject ? [item.subject] : [])) : [];
      const options = subjects.filter((id) => s.cards[id]?.zone === 'graveyard');
      if (options.length > 1) {
        r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'exileFromGraveyard', cards: options, min: 1, max: 1, exileToPlayThisTurn: effect.castOnly ? { castOnly: true } : {} }];
        return;
      }
      if (options[0]) exileToPlayThisTurn(ctx, options[0], source, !!effect.castOnly);
      return;
    }
    case 'ShuffleChosenFromGraveyard': {
      // No card uses this since Perpetual Timepiece targets its cards (2026-12-15); kept for saved games.
      const yard = player(s, item.controller).graveyard.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }));
      if (yard.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'shuffleIntoLibrary', cards: yard, min: 0, max: yard.length }];
      return;
    }
    case 'ExiledCardOwnersCreateSizedToken': {
      // A "leaves the battlefield" ability sees the source as its new object: the cards were exiled by the one before.
      const now = item.kind === 'ability' ? (item.sourceObject ?? 0) : (s.cards[source]?.zoneChanges ?? 0);
      const object = s.cards[source]?.zone === 'battlefield' ? now : now - 1;
      for (const c of Object.values(s.cards)) {
        if (c.zone !== 'exile' || c.exiledWith?.source !== source || c.exiledWith.sourceObject !== object) continue;
        const token = createToken(ctx, effect.token!, c.owner);
        s.cards[token]!.tokenSize = objectManaValue(s, c);
        r.createdTokens.push(token);
      }
      return;
    }
    case 'ReturnLinkedExiledCard': {
      const linked = s.cards[source]?.returnsExiledCard;
      if (linked && s.cards[linked]?.zone === 'exile') moveCard(ctx, linked, 'graveyard');
      return;
    }
    case 'BecomeCopyOfSubjectCardUntilEndOfTurn': {
      const subjects = item.kind === 'ability' ? (item.subjects ?? (item.subject ? [item.subject] : [])) : [];
      const options = subjects.filter((id) => s.cards[id] && matchesObject(s, effect.filter, s.cards[id]!, { controller: item.controller, source }));
      if (options.length && s.cards[source]?.zone === 'battlefield') r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'copyCard', cards: options, min: 0, max: 1 }];
      return;
    }
    case 'GainClassLevel':
      for (const id of onBattlefield) {
        const before = s.cards[id]!.classLevel ?? 1;
        s.cards[id]!.classLevel = Math.max(before, amount);
        // "When this Class becomes level N" (rule 716.2a).
        if (amount > before) ctx.ev.push({ type: 'ClassLevelGained', card: id, player: s.cards[id]!.controller, level: amount });
      }
      return;
    case 'ExileRandomFromYourGraveyardToPlay': {
      const yard = s.players[item.controller]!.graveyard;
      if (!yard.length) return;
      const picked = yard[randomInt(s, yard.length)]!;
      moveCard(ctx, picked, 'exile');
      if (s.cards[picked]!.zone === 'exile') s.cards[picked]!.playableFromExile = { player: item.controller, source, untilTurn: s.turnNumber };
      return;
    }
    case 'Vote': {
      const options = effect.voteOptions ?? [];
      const order = alivePlayers(s);
      const start = order.indexOf(item.controller);
      r.votes = Object.fromEntries(options.map((o) => [o, 0]));
      r.voteQueue = [...order.slice(start), ...order.slice(0, start)];
      const first = r.voteQueue.shift()!;
      s.pending = { kind: 'chooseOption', player: first, card: source, options: [...options], resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'vote' };
      return;
    }
    case 'EachPlayerExilesFromGraveyard':
      for (const pid of alivePlayers(s)) {
        const yard = [...s.players[pid]!.graveyard];
        if (yard.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'exileFromGraveyard', cards: yard, min: 1, max: 1 }];
      }
      return;
    case 'ClearEcho':
      for (const id of onBattlefield) delete s.cards[id]!.echoDue;
      return;
    case 'PutSubjectCounters': {
      const c = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
      if (!c) return;
      const counters: Record<string, number> = c.zone === 'battlefield' ? { '+1/+1': c.counters ?? 0, ...(c.namedCounters ?? {}) } : { ...(c.lastCounters ?? {}) };
      for (const id of onBattlefield) for (const [kind, n] of Object.entries(counters)) if (n > 0) addCounters(ctx, id, n, item.controller, kind as never);
      return;
    }
    case 'MoveCounters': {
      const t = effect.from !== undefined ? item.targets[effect.from] : undefined;
      const fromCard = effect.fromThis ? s.cards[source] : t?.kind === 'card' ? s.cards[t.card] : undefined;
      if (!fromCard || fromCard.zone !== 'battlefield') return;
      // "Move a counter" (any kind) onto one permanent, from one with several kinds: the controller chooses the kind.
      const onto = onBattlefield.filter((id) => id !== fromCard.id);
      if (effect.anyKind && !effect.allCounters && onto.length === 1) {
        const order = s.cards[onto[0]!]!.controller === item.controller ? HELPFUL_COUNTERS : HARMFUL_COUNTERS;
        const rank = (k: AnyCounter) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
        const kinds = allCounters(fromCard).map(([k]) => k).sort((a, b) => rank(a) - rank(b));
        if (kinds.length > 1) {
          s.pending = { kind: 'chooseOption', player: item.controller, card: source, options: kinds, resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'counterKind', moving: fromCard.id, onto: onto[0]! };
          return;
        }
      }
      for (const id of onBattlefield) {
        if (id === fromCard.id) continue;
        let moves: [AnyCounter, number][];
        if (effect.allCounters) moves = allCounters(fromCard);
        else if (effect.anyKind) {
          const order = s.cards[id]!.controller === item.controller ? HELPFUL_COUNTERS : HARMFUL_COUNTERS;
          const kind = order.find((k) => countersOf(fromCard, k) > 0);
          moves = kind ? [[kind, 1]] : [];
        } else moves = [['+1/+1', Math.min(Math.max(1, amount), fromCard.counters ?? 0)]];
        for (const [kind, n] of moves) {
          const moved = removeCounters(ctx, fromCard.id, kind, n);
          addCounters(ctx, id, moved, item.controller, kind);
        }
      }
      return;
    }
    case 'AttachEquipmentTo': {
      const t = effect.from !== undefined ? item.targets[effect.from] : undefined;
      const equipment = t?.kind === 'card' ? s.cards[t.card] : undefined;
      if (!equipment || equipment.zone !== 'battlefield' || equipment.controller !== item.controller) return;
      // Stolen Uniform: "attach it to the chosen creature" (an earlier target, by position).
      const hostTarget = effect.toTarget !== undefined ? item.targets[effect.toTarget] : undefined;
      const hosts = effect.toTarget !== undefined
        ? (hostTarget?.kind === 'card' && isCreatureOnBattlefield(s, s.cards[hostTarget.card]) && s.cards[hostTarget.card]!.controller === item.controller ? [hostTarget.card] : [])
        : onBattlefield;
      for (const id of hosts) attach(ctx, equipment.id, id);
      if (effect.untilEndOfTurn && hosts.length) equipment.unattachAtEndOfTurn = true;
      return;
    }
    case 'PutFromHand':
      queueChoices(s, effect, r, targetPlayers(targets), amount);
      return;
    case 'Proliferate': {
      // "Choose any number of permanents and/or players that have a counter, then give each another counter of each kind already there" (rule 701.27a).
      // "Proliferate X times": `amount` rounds, one choice each.
      // Tekuthal: "If you would proliferate, proliferate twice instead" (each one doubles again).
      const doublers = battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.proliferateTwice)).length;
      const rounds = (effect.amount === undefined ? 1 : amount) * 2 ** doublers;
      for (const pid of targetPlayers(targets)) queueProliferate(ctx, r, pid, rounds);
      return;
    }
    case 'PutTopCardIfLand':
      for (const pid of targetPlayers(targets)) {
        const top = s.players[pid]!.library[0];
        if (top === undefined) continue;
        const c = s.cards[top]!;
        // Summon: Esper Maduin reveals the card; Explorer's Scope and Fecund Greenshell only look at it.
        ctx.ev.push({ type: 'CardRevealed', player: pid, card: top, defId: c.defId, ...(effect.revealTop ? {} : { lookedAt: true }) });
        // Summon: Esper Maduin: "if it's a permanent card, put it into your hand".
        if (effect.filter ? !matchesObject(s, effect.filter, c, { controller: pid }) : !defOf(s, c).types.includes('land')) {
          // Fecund Greenshell: "Otherwise, put it into your hand."
          if (effect.elseToHand) moveCard(ctx, top, 'hand');
          continue;
        }
        // Explorer's Scope: "you may put it onto the battlefield tapped" (it stays on top if you don't).
        if (effect.optional && effect.lookTo !== 'hand') {
          r.choiceQueue = [...(r.choiceQueue ?? []), { player: pid, purpose: 'lookTop', cards: [top], min: 0, max: 1, looked: [top], lookTo: 'battlefield', restOnTop: true, ...(effect.entersTapped ? { lookTapped: true } : {}) }];
          continue;
        }
        if (effect.lookTo === 'hand') {
          moveCard(ctx, top, 'hand');
          continue;
        }
        moveCard(ctx, top, 'battlefield', { controller: pid, putTapped: !!effect.entersTapped });
        c.controller = pid;
        if ((effect.entersTapped && !landEntersUntapped(s, c)) || entersTapped(s, c)) c.tapped = true;
      }
      return;
    case 'AttachAllEquipment':
      // Beatrix: "you may attach any number of Equipment you control to target creature you control": any subset.
      for (const id of onBattlefield) {
        const equipment = battlefield(s).filter((e) => e.controller === item.controller && isEquipment(s, e) && e.attachedTo !== id).map((e) => e.id);
        if (equipment.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'attachToTarget', cards: equipment, min: 0, max: equipment.length, attachHost: id }];
      }
      return;
    case 'SearchLibraryToBattlefield':
      // Usually "you search"; Path to Exile has the exiled creature's controller search.
      for (const searcher of targetPlayers(targets)) queueSearch(s, r, searcher, effect, amount, effect.entersTapped ? 'battlefieldTapped' : 'battlefield');
      return;
    case 'SearchLibraryToTop':
      for (const searcher of targetPlayers(targets)) queueSearch(s, r, searcher, effect, amount, 'top');
      return;
    case 'SearchLibraryToHand': {
      const lands = (pid: PlayerId) => battlefield(s).filter((c) => c.controller === pid && hasType(s, c, 'land')).length;
      const behind = effect.toBattlefieldIfBehindOnLands && alivePlayers(s).some((pid) => lands(pid) > lands(item.controller));
      // Partner with: "target player may put [the partner] into their hand from their library" (they search).
      const searcher = effect.target === 'TargetPlayer' ? (targetPlayers(targets)[0] ?? item.controller) : item.controller;
      if (effect.target === 'TargetPlayer' && s.players[searcher]!.eliminated) return;
      queueSearch(s, r, searcher, effect, amount, 'hand');
      // Scholar of New Horizons: "you may put that card onto the battlefield tapped. If you don't, put it into your hand."
      const search = r.choiceQueue?.at(-1);
      if (behind && search?.purpose === 'search') search.orBattlefieldTapped = true;
      return;
    }
    case 'SearchLibraryToGraveyard':
      queueSearch(s, r, item.controller, effect, amount, 'graveyard');
      return;
    case 'ChooseDrawnPayLifeOrTop': {
      // Sylvan Library: two cards in your hand drawn this turn (all of them, with fewer).
      const drawn = player(s, item.controller).hand.filter((id) => s.cards[id]!.drawnTurn === s.turnNumber);
      const n = Math.min(2, drawn.length);
      if (n > 0) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'drawnThisTurn', cards: drawn, min: n, max: n }];
      return;
    }
    case 'DeflectNextDamageFromChosenSource': {
      // Deflecting Palm: "a source of your choice" (rule 609.7a): a permanent, a spell on the stack, or an object a spell or
      // ability on the stack refers to (an ability's source in a graveyard, say, or a target) or a delayed trigger waiting
      // to trigger refers to.
      const found = new Set<InstanceId>(battlefield(s).map((c) => c.id));
      for (const x of s.stack) {
        found.add(x.kind === 'spell' ? x.card : x.source);
        for (const t of x.targets) if (t.kind === 'card') found.add(t.card);
      }
      for (const d of s.delayedTriggers ?? []) found.add(d.source);
      found.delete(source);
      // (Not a card in a library or a hand: nothing hidden there is dealing damage.)
      const sources = [...found].filter((id) => s.cards[id] && s.cards[id]!.zone !== 'library' && s.cards[id]!.zone !== 'hand');
      if (sources.length) r.choiceQueue = [...(r.choiceQueue ?? []), { player: item.controller, purpose: 'damageSource', cards: sources, min: 1, max: 1 }];
      return;
    }
    case 'SearchLibraryToExileCastFree':
      // Bring to Light: exile it, then you may cast it without paying its mana cost.
      queueSearch(s, r, item.controller, effect, amount, 'exileToCastFree');
      return;
  }
}

/** After the effects: instants and sorceries go to the graveyard, or exile if cast with flashback. */
function finishResolving(ctx: Ctx, item: StackItem, resolved = true): void {
  const s = ctx.s;
  // "End the turn" (rule 724.1): exile every object on the stack (this spell too), forget waiting triggers, and go to cleanup.
  if (s.endingTurn) {
    delete s.endingTurn;
    if (item.kind === 'spell' && s.cards[item.card]!.zone === 'stack') moveCard(ctx, item.card, 'exile');
    for (const other of s.stack) if (other.kind === 'spell' && s.cards[other.card]?.zone === 'stack') moveCard(ctx, other.card, 'exile');
    s.stack = [];
    // Abilities that triggered as it resolved (creatures dying to Ultima) wait and are put on the stack in the cleanup step, which then repeats (rules 724.1, 514.3a).
    s.combat = null;
    enterStep(ctx, 'cleanup');
    return;
  }
  if (item.kind === 'spell' && s.cards[item.card]!.zone === 'stack') {
    const c = s.cards[item.card]!;
    if (item.adventure && resolved) {
      moveCard(ctx, item.card, 'exile');
      c.adventurer = item.controller;
    } else if (defOf(s, c).paradigm && resolved && !item.asTokenCopy && !item.exileAfter) {
      // Paradigm: exiled; the first card with this name gives its controller a copy each first main phase.
      moveCard(ctx, item.card, 'exile');
      const p = s.players[item.controller]!;
      const name = defOf(s, c).name;
      if (c.zone === 'exile' && !(p.paradigms ?? []).some((id) => s.cards[id] && defOf(s, s.cards[id]!).name === name)) p.paradigms = [...(p.paradigms ?? []), item.card];
    } else if (item.bottomAfter) {
      moveCard(ctx, item.card, 'library');
      const library = player(s, c.owner).library;
      library.splice(library.indexOf(item.card), 1);
      library.push(item.card);
    } else if (item.flashback || item.exileAfter || defOf(s, c).exileOnResolve) {
      moveCard(ctx, item.card, 'exile');
      // Rousing Refrain: exiled with time counters, which suspends it (it has suspend).
      if (item.suspendOnResolve && !c.spellCopy && c.zone === 'exile') {
        setCounters(c, 'time', item.suspendOnResolve);
        if (defOf(s, c).suspend) c.suspended = true;
      }
    }
    else if (defOf(s, c).rebound && item.castFrom === 'hand') {
      // Rebound (rule 702.88a): exiled, to be cast again during its owner's next upkeep.
      moveCard(ctx, item.card, 'exile');
      c.rebounding = true;
    } else moveCard(ctx, item.card, 'graveyard');
  }
  // "You may cast it" as this resolved (rule 608.2g): its controller acts first, even on another player's turn.
  givePriority(ctx, holdsImmediateCast(s, item.controller) ? item.controller : s.activePlayer);
}

/** A player may cast a card right now only, from a permission given as a spell or ability resolved. */
function holdsImmediateCast(s: GameState, pid: PlayerId): boolean {
  if (s.players[pid]?.eliminated) return false;
  if ((s.castGroups ?? []).some((g) => g.immediate && g.player === pid)) return true;
  return Object.values(s.cards).some((c) => (c.castPermission?.immediate && c.castPermission.player === pid) || (c.playableFromExile?.immediate && c.playableFromExile.player === pid));
}

/** Applies effects in order until done, or until a choice (surveil) is needed. */
function continueResolving(ctx: Ctx): void {
  const s = ctx.s;
  const r = s.resolving!;
  const item = r.item;
  const effects = effectsOf(s, item);
  for (;;) {
    // Rejoin the Fight: later opponents choose from the cards not already chosen.
    if (r.choiceQueue?.[0]?.purpose === 'reanimate') {
      const reserved = new Set((r.chosen ?? []).flatMap((choice) => choice.cards));
      r.choiceQueue = r.choiceQueue.map((choice) => choice.purpose === 'reanimate'
        ? { ...choice, cards: choice.cards.filter((id) => s.cards[id]?.zone === 'graveyard' && !reserved.has(id)) }
        : choice).filter((choice) => choice.purpose !== 'reanimate' || choice.cards.length > 0);
    }
    // Choco: the lands are chosen from the looked-at cards still in the library; with none, the rest go straight to the graveyard.
    const dig = r.choiceQueue?.[0];
    if (dig?.purpose === 'digLands') {
      const left = dig.cards.filter((id) => s.cards[id]?.zone === 'library');
      if (left.length === 0) {
        for (const id of dig.looked ?? []) if (s.cards[id]?.zone === 'library') moveCard(ctx, id, 'graveyard');
        r.choiceQueue = r.choiceQueue!.slice(1);
        continue;
      }
      r.choiceQueue![0] = { ...dig, cards: left, max: left.length };
    }
    // Library of Leng: cards put on top together are ordered only when two or more of them are still there.
    const order = r.choiceQueue?.[0];
    if (order?.purpose === 'topOrder') {
      const left = order.cards.filter((id) => s.cards[id]?.zone === 'library');
      if (left.length < 2) {
        r.choiceQueue = r.choiceQueue!.slice(1);
        continue;
      }
      r.choiceQueue![0] = { ...order, cards: left };
    }
    // A search that finds nothing to choose: just the shuffle.
    const empty = r.choiceQueue?.[0];
    if (empty?.purpose === 'search' && empty.cards.length === 0) {
      shuffleInPlace(s, player(s, empty.player).library);
      ctx.ev.push({ type: 'LibraryShuffled', player: empty.player });
      r.choiceQueue = r.choiceQueue!.slice(1);
      continue;
    }
    // "Each player" choices, all made: now they're done together, as one event (rule 101.4). A card that has since
    // changed zones (its player left the game) isn't.
    const held = r.heldChoices;
    if (held?.length && (r.choiceQueue ?? []).find((c) => !s.players[c.player]!.eliminated)?.together !== held[0]!.choice.together) {
      delete r.heldChoices;
      for (const h of held) applyEachPlayerChoice(ctx, r, h.choice, h.cards.filter((id, i) => (s.cards[id]?.zoneChanges ?? 0) === h.objects[i]));
      delete r.putAttackingDefender;
      continue;
    }
    // Players still to choose cards (discard, sacrifice) for the last effect.
    const choice = (r.choiceQueue ?? []).find((c) => !s.players[c.player]!.eliminated);
    r.choiceQueue = (r.choiceQueue ?? []).filter((c) => !s.players[c.player]!.eliminated);
    if (choice) {
      s.pending = { kind: 'chooseCards', ...choice };
      return;
    }
    // The punisher choices still to make (Thornplate Intimidator, Rottenmouth Viper).
    const punish = r.punisherQueue?.shift();
    if (punish) {
      if (!r.punisherQueue!.length) delete r.punisherQueue;
      if (s.players[punish.player]!.eliminated) continue;
      const options = punisherOptions(s, punish.player, punish.life);
      if (options.length === 1) {
        changeLife(ctx, punish.player, -punish.life);
        continue;
      }
      s.pending = { kind: 'chooseOption', player: punish.player, card: sourceOf(item), options, resume: { kind: 'priority', player: item.controller, passes: 0 }, forResolution: 'punisher', lifeLoss: punish.life };
      return;
    }
    const next = r.surveilQueue[0];
    if (next !== undefined) {
      s.pending = { kind: 'surveil', player: item.controller, card: next, ...(r.scrying ? { scry: true } : {}) };
      return;
    }
    if (r.next >= effects.length) break;
    const effect = effects[r.next++]!;
    // Each instruction is its own event (rule 608.2c); consecutive parts of one kind ("destroy target creature and
    // target artifact", one slot per target) are one.
    if (effects[r.next - 2]?.effect !== effect.effect) newEvent(ctx);
    let chosen = CHOSEN_TARGET_KINDS.includes(effect.target) ? item.targets[r.chosenUsed++] : undefined;
    if (chosen && !sameTargetObject(s, item, r.chosenUsed - 1)) {
      // A target that's gone isn't "it" for what follows either (rule 608.2b): Seasoned Cryomancer's stun counter for
      // that slot doesn't go on the creature before it.
      if (effect.damageSource !== 'PreviousTarget') r.previousTarget = { kind: 'none' };
      continue;
    }
    // "Among one or two targets": with only one, it gets this part too.
    if (chosen?.kind === 'none' && effect.elseFirstTarget && item.targets[0] && sameTargetObject(s, item, 0)) chosen = item.targets[0];
    // "Target creature you control deals damage to any other target": the damage comes from the earlier target, so it stays the previous one.
    if (chosen && effect.damageSource !== 'PreviousTarget') {
      r.previousTarget = chosen;
      // Remember its power now: "life equal to its power" still works after it's exiled (rule 608.2h).
      const c = chosen.kind === 'card' ? s.cards[chosen.card] : undefined;
      if (c?.zone === 'battlefield') r.previousTargetPower = powerOf(s, c);
      // A card in another zone has its printed power (Golbez: "that card's power").
      else if (c && c.zone !== 'stack') r.previousTargetPower = defOf(s, c).power ?? 0;
    }
    if (effect.if === 'castFromGraveyard' && !(item.kind === 'spell' && item.castFrom === 'graveyard')) continue;
    if (effect.if === 'notCastFromGraveyard' && item.kind === 'spell' && item.castFrom === 'graveyard') continue;
    if (effect.if === 'castFromExile' && !(item.kind === 'spell' && item.castFrom === 'exile')) continue;
    if (effect.if === 'castFromHand' && !(item.kind === 'spell' && item.castFrom === 'hand')) continue;
    if (effect.if === 'notCastFromHand' && item.kind === 'spell' && item.castFrom === 'hand') continue;
    // "If you've scried or surveilled this turn" (true), or "if you haven't" (false).
    if (effect.ifScriedOrSurveiledThisTurn !== undefined && (s.players[item.controller]!.scriedOrSurveiledTurn === s.turnNumber) !== effect.ifScriedOrSurveiledThisTurn) continue;
    if (effect.if === 'controlChanged' && !r.controlChanged) continue;
    const kicked = item.kind === 'spell' && (item.kicks ?? 0) > 0;
    if ((effect.if === 'kicked' && !kicked) || (effect.if === 'notKicked' && kicked)) continue;
    // Kitnap: "If the gift wasn't promised".
    if ((effect.if === 'giftPromised' || effect.if === 'giftNotPromised') && !!giftRecipient(s, item) !== (effect.if === 'giftPromised')) continue;
    // "If you do": something was chosen in the last choice (of the right kind, for Mog).
    if (effect.ifSacrificed && !r.sacrificedAny) continue;
    if (effect.ifYouSacrificed && !r.sacrificedBy?.includes(item.controller)) continue;
    if (effect.ifWonFlip && !r.wonFlip) continue;
    if (effect.ifYouControlGreatestPower) {
      const creatures = battlefield(s).filter((c) => isCreatureOnBattlefield(s, c));
      const best = Math.max(...creatures.map((c) => powerOf(s, c)));
      if (!creatures.some((c) => c.controller === item.controller && powerOf(s, c) === best)) continue;
    }
    if (effect.ifChoseSubtype && !(r.chosenSubtypes ?? []).includes(effect.ifChoseSubtype)) continue;
    if (effect.ifControlOrChoseSubtype) {
      const subtype = effect.ifControlOrChoseSubtype;
      const controls = battlefield(s).some((c) => c.controller === item.controller && !c.phasedOut && subtypesOf(s, c).includes(subtype));
      if (!controls && !(r.chosenSubtypes ?? []).includes(subtype)) continue;
    }
    // "If it's the first combat phase of the turn" (Genji Glove).
    if (effect.onlyFirstCombat && effect.effect !== 'AdditionalCombat' && (s.combatsThisTurn ?? 0) !== 1) continue;
    if (effect.ifChose) {
      const any = (r.chosen ?? []).some((c) => c.cards.length > 0);
      const ok = effect.ifChose === 'any' ? any : effect.ifChose === 'none' ? !any : !!r.chosenTypes?.[effect.ifChose];
      if (!ok) continue;
    }
    if (effect.ifLifeGainedThisTurn) {
      const gained = s.players[item.controller]!.lifeGainedThisTurn ?? 0;
      const { atLeast, below } = effect.ifLifeGainedThisTurn;
      if ((atLeast !== undefined && gained < atLeast) || (below !== undefined && gained >= below)) continue;
    }
    if (effect.ifRevolt !== undefined && (s.players[item.controller]!.permanentLeftTurn === s.turnNumber) !== effect.ifRevolt) continue;
    if (effect.ifVoid !== undefined && (s.voidTurn === s.turnNumber) !== effect.ifVoid) continue;
    if (effect.ifOpponentCastColorThisTurn && !s.turnOrder.some((pid) => pid !== item.controller && (s.players[pid]!.colorsCastThisTurn ?? []).some((color) => effect.ifOpponentCastColorThisTurn!.includes(color)))) continue;
    if (effect.ifXAtLeast !== undefined && ((item.kind === 'spell' ? item.x : item.x ?? s.cards[item.source]?.xPaid) ?? 0) < effect.ifXAtLeast) continue;
    if (effect.ifPreviousTargetPowerAtLeast !== undefined) {
      const t = r.previousTarget?.kind === 'card' ? s.cards[r.previousTarget.card] : undefined;
      if (!t || !isCreatureOnBattlefield(s, t) || powerOf(s, t) < effect.ifPreviousTargetPowerAtLeast) continue;
    }
    // Driftgloom Coyote: "If that creature had power 2 or less" (its last known power once exiled).
    if (effect.ifPreviousTargetPowerAtMost !== undefined) {
      const t = r.previousTarget?.kind === 'card' ? s.cards[r.previousTarget.card] : undefined;
      const lastPower = t?.lastPower;
      const power = !t ? undefined : isCreatureOnBattlefield(s, t) ? powerOf(s, t) : lastPower;
      // Reptilian Recruiter: "If that creature's power is 2 or less or if you control another Lizard".
      const other = effect.orIfYouControl;
      const viewpoint = { controller: item.controller, source: sourceOf(item) };
      const orHolds = !!other && battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && matchesObject(s, other.filter, c, viewpoint)).length >= (other.atLeast ?? 1);
      if ((power === undefined || power > effect.ifPreviousTargetPowerAtMost) && !orHolds) continue;
    }
    if (effect.ifYourTurn !== undefined && (s.activePlayer === r.item.controller) !== effect.ifYourTurn) continue;
    if (effect.ifAttackingYourOpponent !== undefined) {
      const attack = item.kind === 'ability' && item.subject ? s.combat?.attacks.find((a) => a.attacker === item.subject) : undefined;
      const atOpponent = !!attack && !attack.planeswalker && attack.defender !== item.controller;
      if (atOpponent !== effect.ifAttackingYourOpponent) continue;
    }
    if (effect.ifCount && (countOf(s, effect.ifCount.count, item.controller, sourceOf(item)) >= effect.ifCount.atLeast) === !!effect.ifCount.not) continue;
    if (effect.ifSubjectManaSpentOverSourcePowerOrToughness && (item.kind !== 'ability' || !manaSpentOverPowerOrToughness(s, item.source, item.amount ?? 0))) continue;
    if (effect.ifSubjectHadCounters && subjectAmount(s, item, 'subjectCounters') === 0) continue;
    if (effect.ifDrewThisWay && !r.drawnThisWay) continue;
    if (effect.ifDiscardedThisWay && !r.discardedThisWay) continue;
    if (effect.ifNonlandExiledThisWay && !r.nonlandExiledThisWay) continue;
    if (effect.ifExiledFromGraveyardThisWay && !r.exiledFromGraveyardThisWay) continue;
    if (effect.ifPreviousTargetNotSource && (r.previousTarget?.kind !== 'card' || r.previousTarget.card === sourceOf(item))) continue;
    // Opus: the triggering spell's mana spent is the ability's amount.
    if (effect.unlessSubjectManaSpentAtLeast !== undefined && item.kind === 'ability' && (item.amount ?? 0) >= effect.unlessSubjectManaSpentAtLeast) continue;
    if (effect.ifLifeAtMostHalfStarting && s.players[item.controller]!.life > s.format.startingLife / 2) continue;
    if (effect.ifNthResolutionThisTurn !== undefined) {
      // Counted once per resolution: this effect is reached once each time the ability resolves.
      const c = s.cards[sourceOf(item)]!;
      const ability = item.kind === 'ability' ? item.ability : -1;
      const key = `${s.turnNumber}:${ability}`;
      const prior = c.resolutionsThisTurn;
      if (prior?.item !== item.id) c.resolutionsThisTurn = { key, item: item.id, count: prior?.key === key ? prior.count + 1 : 1 };
      if (c.resolutionsThisTurn!.count !== effect.ifNthResolutionThisTurn) continue;
    }
    if (effect.ifPreviousTargetIs) {
      // Ignis Scientia: "if a creature card was exiled this way".
      const t = r.previousTarget;
      const c = t?.kind === 'card' ? s.cards[t.card] : undefined;
      if (!c || !matchesObject(s, effect.ifPreviousTargetIs, c, { controller: item.controller, source: sourceOf(item) })) continue;
    }
    if (effect.ifPreviousTargetManaValueAtMost !== undefined) {
      const t = r.previousTarget;
      const c = t?.kind === 'card' ? s.cards[t.card] : undefined;
      if (!c || objectManaValue(s, c) > effect.ifPreviousTargetManaValueAtMost) continue;
    }
    if (effect.ifPreviousTargetManaValueAtLeast !== undefined) {
      const t = r.previousTarget;
      const c = t?.kind === 'card' ? s.cards[t.card] : undefined;
      if (!c || objectManaValue(s, c) < effect.ifPreviousTargetManaValueAtLeast) continue;
    }
    if (effect.subjectPowerVsSource) {
      // Compared once, before any of these effects change either creature.
      if (r.subjectWasWeaker === undefined) {
        const subject = item.kind === 'ability' && item.subject ? s.cards[item.subject] : undefined;
        const src = s.cards[sourceOf(item)]!;
        r.subjectWasWeaker = !!subject && subject.zone === 'battlefield' && src.zone === 'battlefield' && powerOf(s, subject) < powerOf(s, src);
      }
      if ((effect.subjectPowerVsSource === 'less') !== r.subjectWasWeaker) continue;
    }
    if (effect.ifYourGraveyard) {
      const n = s.players[item.controller]!.graveyard.length;
      const { atLeast, below } = effect.ifYourGraveyard;
      if ((atLeast !== undefined && n < atLeast) || (below !== undefined && n >= below)) continue;
    }
    if (effect.ifYouControl) {
      const { filter, atLeast = 1 } = effect.ifYouControl;
      const viewpoint = { controller: item.controller, source: sourceOf(item) };
      if (battlefield(s).filter((c) => c.controller === item.controller && matchesObject(s, filter, c, viewpoint)).length < atLeast) continue;
    }
    // Wick, the Whorled Mind: "if you don't control a Snail".
    if (effect.ifYouControlNone) {
      const viewpoint = { controller: item.controller, source: sourceOf(item) };
      if (battlefield(s).some((c) => c.controller === item.controller && !c.phasedOut && matchesObject(s, effect.ifYouControlNone, c, viewpoint))) continue;
    }
    // Thought-Stalker Warlock: "If they lost life this turn, ... Otherwise, ...": the target player chosen earlier.
    if (effect.ifPreviousTargetLostLifeThisTurn !== undefined) {
      const t = r.previousTarget;
      const lost = t?.kind === 'player' && (s.players[t.player]?.lifeLostThisTurn ?? 0) > 0;
      if (lost !== effect.ifPreviousTargetLostLifeThisTurn) continue;
    }
    if (effect.ifSourcePowerAtLeast !== undefined) {
      const src = s.cards[sourceOf(item)]!;
      if (src.zone !== 'battlefield' || powerOf(s, src) < effect.ifSourcePowerAtLeast) continue;
    }
    if (effect.ifSourceCountersAtLeast !== undefined) {
      const src = s.cards[sourceOf(item)]!;
      if (src.zone !== 'battlefield' || countersOf(src, effect.sourceCounterKind ?? '+1/+1') < effect.ifSourceCountersAtLeast) continue;
    }
    if (effect.ifSubjectManaSpentAtLeast !== undefined && (item.kind !== 'ability' || (item.amount ?? 0) < effect.ifSubjectManaSpentAtLeast)) continue;
    let targets = resolveTargets(s, effect, r, chosen);
    // Converge (Prismatic Ending): only if its mana value is at most the colors spent.
    if (effect.ifTargetManaValueAtMostColorsSpent) {
      const colors = item.kind === 'spell' ? (item.colorsSpent ?? 0) : 0;
      targets = targets.filter((t) => t.kind === 'card' && objectManaValue(s, s.cards[t.card]!) <= colors);
    }
    applyEffect(ctx, effect, r, targets);
    if (s.pending.kind === 'copyCreature' || (s.pending.kind === 'chooseOption' && !!s.pending.forResolution) || s.pending.kind === 'chooseMana' || s.pending.kind === 'exileTop' || s.pending.kind === 'chooseDefender' || s.pending.kind === 'chooseOpponent' || s.pending.kind === 'chooseCopyTargets') return;
  }
  s.resolving = null;
  finishResolving(ctx, item);
}

function startResolving(ctx: Ctx, item: StackItem, applyEffects: boolean): void {
  if (!applyEffects) {
    finishResolving(ctx, item, false);
    return;
  }
  ctx.s.resolving = { item, next: 0, chosenUsed: 0, createdTokens: [], surveilQueue: [] };
  continueResolving(ctx);
}

/**
 * Resolves the top item of the stack, then the active player gets priority.
 * An ability with "you may" or an optional cost stops first to ask its
 * controller (see `decide`). Surveil stops partway through to ask (see
 * `surveil`).
 */
export function resolveTop(ctx: Ctx): void {
  const s = ctx.s;
  const item = s.stack.at(-1);
  if (!item) return;
  let fizzled = allTargetsIllegal(s, item);

  if (item.kind === 'spell') {
    const own = defOf(s, s.cards[item.card]!);
    // "You may have it enter as a copy": chosen as it resolves (rule 707.5), before it moves.
    if (own.entersAsCopy && item.entryCopy === undefined) {
      const artifactOk = (c: CardInstance) => !!own.entersAsCopyOfArtifact && !c.phasedOut && hasType(s, c, 'artifact');
      // Mockingbird: "with mana value less than or equal to the amount of mana spent to cast this creature".
      const spentOk = (c: CardInstance) => !own.entersAsCopyManaValueAtMostSpent || objectManaValue(s, c) <= item.manaSpent;
      const creatures = battlefield(s).filter((c) => (artifactOk(c) || isCreatureOnBattlefield(s, c)) && spentOk(c)).map((c) => c.id);
      if (creatures.length) {
        s.pending = { kind: 'chooseCards', purpose: 'copyOnEntry', player: item.controller, cards: creatures, min: 0, max: 1, item: item.id };
        return;
      }
      item.entryCopy = null;
    }
    // A copy's own "as this enters" abilities apply too (rule 707.5): Altered Ego copying Mycoloth devours.
    const entering = item.entryCopy?.copy?.definition ?? own;
    if ((entering.devourLand || entering.devour) && item.entryCounters === undefined) {
      // Devour land: your lands. Devour: your creatures.
      const kind = entering.devourLand ? 'land' : 'creature';
      const lands = battlefield(s).filter((c) => c.controller === item.controller && !c.phasedOut && hasType(s, c, kind)).map((c) => c.id);
      if (lands.length) {
        s.pending = { kind: 'chooseCards', purpose: 'devourOnEntry', player: item.controller, cards: lands, min: 0, max: lands.length, item: item.id, counterCount: entering.devourLand ?? entering.devour ?? 1 };
        return;
      }
      item.entryCounters = 0;
    }
    if (entering.entersRemovingCounters && item.entryCounters === undefined) {
      const withCounters = battlefield(s).filter((c) => totalCounters(c) > 0 && (['artifact', 'creature', 'enchantment'] as const).some((t) => hasType(s, c, t))).map((c) => c.id);
      if (withCounters.length) {
        s.pending = { kind: 'chooseCards', purpose: 'removeCountersOnEntry', player: item.controller, cards: withCounters, min: 0, max: withCounters.length, item: item.id };
        return;
      }
      item.entryCounters = 0;
    }
    s.stack.pop();
    const c = s.cards[item.card]!;
    // Bestow: with its target gone, it isn't an Aura spell any more; it resolves as a creature (rule 702.103e).
    const unbestowed = fizzled && !!c.bestowed;
    if (unbestowed) { delete c.bestowed; fizzled = false; }
    const def = defOf(s, c);
    const permanent = isPermanentCard(def);
    ctx.ev.push({ type: 'StackItemResolved', item: item.id, card: c.id, fizzled: fizzled && (!permanent || !!def.enchant) });
    // Uldaros Theorix: a permanent spell that's a copy becomes a token (rule 608.3f); the card goes back to exile.
    if (permanent && item.asTokenCopy) {
      const definition = structuredClone(copiableDefinition(s, c));
      const look = copyLook(s, c);
      moveCard(ctx, c.id, 'exile');
      const token = createToken(ctx, look.defId, item.controller, { definition, artDefId: look.artDefId, copiedName: definition.name, ...(look.printing ? { printing: look.printing } : {}) }, false, entryCast(item));
      if (item.x) s.cards[token]!.xPaid = item.x;
      if (item.offspringPaid) s.cards[token]!.offspringPaid = true;
      if (item.gift) s.cards[token]!.giftTo = item.gift;
      givePriority(ctx, s.activePlayer);
      return;
    }
    if (permanent) {
      // An Aura spell needs its target to remain legal before it can enter attached.
      if (def.enchant && fizzled) { moveCard(ctx,c.id,'graveyard'); givePriority(ctx,s.activePlayer); return; }
      const extra = c.extraCountersOnEnter ?? 0;
      const haste = !!c.hasteOnEnter;
      moveCard(ctx, c.id, 'battlefield', { controller: item.controller, cast: entryCast(item) });
      if (haste) addTemporaryEffect(s, { source: c.id, affected: c.id, keywords: ['Haste'] });
      if (item.entryCopy) enterAsCopy(ctx, c, item.entryCopy, entryCast(item));
      if (item.entryCounters) addCounters(ctx, c.id, item.entryCounters, item.controller);
      if (item.extraEntryCounters) addCounters(ctx, c.id, item.extraEntryCounters, item.controller);
      if (item.x) c.xPaid = item.x;
      c.manaSpentToCast = item.manaSpent;
      if (item.paragonRider) c.paragonRider = true;
      c.colorsSpentToCast = item.colorsSpent ?? 0;
      if (item.kicks) c.kicksPaid = item.kicks;
      if (item.offspringPaid) c.offspringPaid = true;
      // Gift on a permanent: "when it enters, if the gift was promised, they get the gift" (rule 702.174).
      if (item.gift) c.giftTo = item.gift;
      // X counters, Slumbering Trudge's stun counters, converge, sunburst and multikicker came with it (moveCard's `cast`).
      if (item.castFrom === 'graveyard') c.castFromGraveyard = true;
      c.controller = item.controller;
      const host = item.targets[0];
      // Animate Dead ("Enchant creature card in a graveyard"): it enters attached to that card; its "when this Aura
      // enters" trigger returns the card (ReturnEnchantedCard).
      if (def.enchant && host?.kind === 'card' && !unbestowed) attach(ctx,c.id,host.card);
      c.summoningSick = true;
      if (entersTapped(s, c) || item.entersTapped) c.tapped = true;
      if (item.finalityOnEnter) addCounters(ctx, c.id, 1, item.controller, 'finality');
      addCounters(ctx, c.id, extra, item.controller);
      // Strago and Relm: it gains haste, and is sacrificed at the beginning of the next end step.
      if (item.sacrificeAtEndStep) {
        c.sacrificeAtEndStep = true;
        addTemporaryEffect(s, { source: c.id, affected: c.id, keywords: ['Haste'] });
      }
      // Blitz: it gains haste, and is sacrificed at the next end step (see enterStep).
      if (item.alternative && def.alternativeCost?.evoke) c.evoked = true;
      // Impending: it enters with N time counters.
      if (item.alternative && def.alternativeCost?.impending) addCounters(ctx, c.id, def.alternativeCost.impending, item.controller, 'time');
      if (item.alternative && def.alternativeCost?.warp) c.warped = true;
      if (item.alternative && def.alternativeCost?.dash) {
        c.returnToHandAtEndStep = true;
        addTemporaryEffect(s, { source: c.id, affected: c.id, keywords: ['Haste'], whileControlledBy: item.controller });
      }
      if (item.alternative && def.alternativeCost?.blitz) {
        c.blitzed = true;
        addTemporaryEffect(s, { source: c.id, affected: c.id, keywords: ['Haste'] });
      }
      givePriority(ctx, s.activePlayer);
      return;
    }
    startResolving(ctx, item, !fizzled);
    return;
  }

  const trigger = triggerSpec(s, item);
  // "You may attach any number of target Equipment" (Armory Automaton) with no targets chosen: nothing to decide.
  const nothingChosen = !!trigger && !trigger.cost && !trigger.ifDeclined && choosingEffects(trigger.effects).length === trigger.effects.length && (item.targets ?? []).every((t) => t.kind === 'none');
  if (!fizzled && trigger && (trigger.optional || trigger.cost) && item.accepted === undefined && !nothingChosen) {
    const decider = trigger.decidedBySubjectController && item.subjectController && !s.players[item.subjectController]!.eliminated ? item.subjectController : item.controller;
    s.pending = { kind: 'decide', player: decider, item: item.id };
    return;
  }
  s.stack.pop();
  ctx.ev.push({ type: 'StackItemResolved', item: item.id, card: item.source, fizzled });
  startResolving(ctx, item, !fizzled && (item.accepted !== false || !!trigger?.ifDeclined));
}

/** Exiles a card from a graveyard; its owner may play it this turn, or only cast it (Containment Construct, Conspiracy Theorist). */
function exileToPlayThisTurn(ctx: Ctx, id: InstanceId, source: InstanceId, castOnly: boolean): void {
  const s = ctx.s;
  moveCard(ctx, id, 'exile');
  const c = s.cards[id]!;
  if (c.zone === 'exile') c.playableFromExile = { player: c.owner, source, untilTurn: s.turnNumber, ...(castOnly ? { castOnly: true } : {}) };
}

/** Answers the pending "you may" for the ability on top of the stack, paying its cost if accepted. */
/** The largest useful X for a trigger's {X} cost (its `costXUpTo` count); any X of 0 or more may be paid. */
export function triggerCostMaxX(s: GameState, item: AbilityItem): number {
  const spec = triggerSpec(s, item);
  return spec?.costXUpTo ? countOf(s, spec.costXUpTo, item.controller, item.source) : 0;
}

/** A trigger's mana cost with its {X} as `x`. */
export function triggerManaCost(mana: string, x = 0): ManaCost {
  const cost = parseManaCost(mana);
  if (!cost.x) return cost;
  const { x: count, ...rest } = cost;
  return { ...rest, generic: rest.generic + count * x };
}

export function decide(ctx: Ctx, playerId: PlayerId, accept: boolean, x?: number): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'decide' || pending.player !== playerId) reject('You have no decision to make right now.');
  const item = s.stack.at(-1);
  if (item?.kind !== 'ability' || item.id !== pending.item) {
    throw new Error('The ability being decided is not on top of the stack.');
  }
  const spec = triggerSpec(s, item);
  const cost = spec?.cost;
  if (accept && cost) {
    if (player(s, playerId).hand.length < (cost.discard ?? 0)) reject("You don't have enough cards to discard for that cost.");
    if (player(s, playerId).graveyard.length < (cost.exileGraveyard ?? 0)) reject("You don't have enough cards in your graveyard to exile for that cost.");
    const life = triggerLifeCost(s, item);
    if (life !== undefined && player(s, playerId).life < life) reject("You don't have enough life to pay.");
    if (cost.mana && (parseManaCost(cost.mana).x ?? 0) > 0) {
      // "You may pay {X}": any X, 0 included (rule 107.3a); only the mana limits it.
      if (x === undefined || !Number.isInteger(x) || x < 0) reject('Choose X: 0 or more.');
      payMana(ctx, playerId, triggerManaCost(cost.mana, x));
      item.x = x;
    } else if (cost.mana) payMana(ctx, playerId, parseManaCost(cost.mana));
    if (life) changeLife(ctx, playerId, -life);
  }
  // "Do this only once each turn" (G'raha Tia, Emet-Selch): done, so not again this turn.
  if (accept && spec?.oncePerTurnWhenPaid) s.triggeredThisTurn.push(`${item.source}#${spec.onceKey ?? item.ability}`);
  item.accepted = accept;
  ctx.ev.push({ type: 'Decided', player: playerId, item: item.id, card: item.source, accepted: accept });
  resolveTop(ctx);
}

function fateCards(s: GameState, item: StackItem): InstanceId[] {
  return item.kind === 'ability' ? (item.exiledAsCost ?? []).filter(ref => {
    const c = s.cards[ref.card];
    return c?.zone === 'exile' && (c.zoneChanges ?? 0) === ref.object && !s.players[c.owner]!.eliminated;
  }).map(ref => ref.card) : [];
}

function queueFateChoice(s: GameState, r: Resolving, opponent: PlayerId): void {
  const cards = fateCards(s, r.item);
  if (cards.length) r.choiceQueue = [{ player: opponent, purpose: 'fateBottom', cards, min: 1, max: 1 }];
}

function finishFate(ctx: Ctx, r: Resolving, bottom: InstanceId): void {
  const cards = fateCards(ctx.s, r.item);
  if (cards.includes(bottom)) moveCard(ctx, bottom, 'library');
  for (const id of cards.filter(id => id !== bottom)) {
    moveCard(ctx, id, 'battlefield');
    ctx.s.cards[id]!.summoningSick = true;
    ctx.s.cards[id]!.tapped = true;
  }
}

/** Fact or Fiction: `opponent` separates the cards into two piles, then `owner` takes one (with no opponent, the caster just takes them). */
function queueSeparatePiles(r: Resolving, top: InstanceId[], owner: PlayerId, opponent: PlayerId | undefined): void {
  const pile = { cards: [...top], min: 0, max: top.length, pileOwner: owner };
  r.choiceQueue = [...(r.choiceQueue ?? []), opponent
    ? { player: opponent, purpose: 'separatePiles' as const, ...pile }
    : { player: owner, purpose: 'choosePile' as const, ...pile, min: 0, max: 1, piles: [[...top], []] as [InstanceId[], InstanceId[]] }];
}

export function chooseOpponent(ctx: Ctx, playerId: PlayerId, opponent: PlayerId): void {
  const s = ctx.s, pending = s.pending;
  if (pending.kind !== 'chooseOpponent' || pending.player !== playerId || !s.resolving || !pending.opponents.includes(opponent) || s.players[opponent]!.eliminated) reject('Choose a living opponent for this decision.');
  const r = s.resolving;
  if (pending.purpose === 'memories' && r.memories) {
    r.memories.opponent = opponent;
    r.choiceQueue = [{ player: playerId, purpose: 'memories', cards: [...r.memories.pool], min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'rival') {
    s.cards[sourceOf(r.item)]!.rival = opponent;
  } else if (pending.purpose === 'piles') {
    askPile(s, r, opponent, sourceOf(r.item));
    return;
  } else if (pending.purpose === 'separate') {
    // Fact or Fiction: the chosen opponent separates the revealed cards still on top of the library.
    const top = (r.separating ?? []).filter((id) => s.cards[id]?.zone === 'library');
    delete r.separating;
    if (top.length) queueSeparatePiles(r, top, playerId, opponent);
  } else if (pending.purpose === 'deny') {
    s.pending = { kind: 'priority', player: playerId, passes: 0 };
    askDeny(s, r, opponent, playerId, ctx);
    continueResolving(ctx);
    return;
  } else if (pending.purpose === 'demonstrate') {
    // Demonstrate: the chosen opponent also copies the spell (if it's still on the stack), then the copies' new targets.
    const chosen = r.demonstrate;
    delete r.demonstrate;
    s.pending = { kind: 'priority', player: playerId, passes: 0 };
    const original = chosen && s.stack.find((x): x is SpellItem => x.kind === 'spell' && x.id === chosen.original);
    const copies = [...(chosen?.copies ?? []), ...(original ? [copySpellFor(ctx, original, opponent, chosen?.copyHasteSacrifice)] : [])];
    askCopyTargets(s, r, copies);
    if ((s.pending as GameState['pending']).kind === 'chooseCopyTargets') return;
    continueResolving(ctx);
    return;
  } else queueFateChoice(s, r, opponent);
  s.pending = { kind: 'priority', player: playerId, passes: 0 };
  continueResolving(ctx);
}

/** The ChooseCards action: the chosen cards are discarded, sacrificed, or kept (and the others sacrificed). */
export function chooseCards(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseCards' || pending.player !== playerId || !s.resolving) reject('You are not choosing cards right now.');
  const problem = choiceProblem(s, pending, cards);
  let enteredAttacker: { card: InstanceId; defenders: PlayerId[] } | undefined;
  if (problem) reject(problem);
  const r = s.resolving;
  r.choiceQueue = (r.choiceQueue ?? []).slice(1);
  // "Search your library for a creature card, reveal it" (and landcycling), "you may reveal a land card from among
  // them and put it into your hand": every player sees the cards chosen from the library.
  if (pending.revealTaken) for (const id of cards) if (s.cards[id]?.zone === 'library') ctx.ev.push({ type: 'CardRevealed', player: pending.player, card: id, defId: s.cards[id]!.defId });
  // A permanent put onto the battlefield while this resolves makes its "as this enters" choice (rule 614.1c).
  if (pending.enteringCard && (pending.purpose === 'copyOnEntry' || pending.purpose === 'devourOnEntry' || pending.purpose === 'removeCountersOnEntry')) {
    const entering = s.cards[pending.enteringCard.card];
    const same = entering?.zone === 'battlefield' && (entering.zoneChanges ?? 0) === pending.enteringCard.object;
    if (pending.purpose === 'copyOnEntry') {
      // "You may have it enter as a copy of any creature on the battlefield" (Altered Ego; rule 707.5).
      const chosen = cards[0] ? s.cards[cards[0]] : undefined;
      if (chosen && same) {
        enterAsCopy(ctx, entering, { card: chosen.id, object: chosen.zoneChanges ?? 0 });
        // Then the copy's own "as this enters" choices (Altered Ego copying Mycoloth devours); it's still entering.
        if (entering.copy && queueCopiedEntryChoices(ctx, entering, pending)) {
          continueResolving(ctx);
          return;
        }
      }
    } else if (pending.purpose === 'devourOnEntry') {
      // Devour (rule 702.82a): "you may sacrifice any number of creatures. It enters with N +1/+1 counters for each".
      let eaten = 0;
      for (const id of cards) {
        if (s.cards[id]?.zone !== 'battlefield') continue;
        sacrifice(ctx, id);
        eaten++;
      }
      if (eaten > 0 && same) addCounters(ctx, entering.id, eaten * (pending.counterCount ?? 1), pending.player);
    } else {
      // Sin: "remove all counters from any number of artifacts, creatures, and enchantments. Sin enters with X +1/+1
      // counters on it, where X is twice the number of counters removed this way".
      const removed = removeAllCounters(ctx, cards);
      if (removed > 0 && same) addCounters(ctx, entering.id, removed * 2, pending.player);
    }
    releaseEntry(ctx, pending);
    continueResolving(ctx);
    return;
  }
  for (const id of cards) {
    // Divided damage may go to a player.
    if (!s.cards[id]) continue;
    const c = s.cards[id]!;
    r.chosenManaValue = (r.chosenManaValue ?? 0) + objectManaValue(s, c);
    const kinds = r.chosenTypes ?? { creature: false, noncreature: false };
    r.chosenTypes = hasType(s, c, 'creature') ? { ...kinds, creature: true } : { ...kinds, noncreature: true };
    r.chosenSubtypes = [...new Set([...(r.chosenSubtypes ?? []), ...definitionSubtypes(defOf(s, c))])];
  }
  if (pending.purpose === 'fateBottom') {
    finishFate(ctx, r, cards[0]!);
  } else if (pending.purpose === 'addCounters') {
    for (const id of cards) if (s.cards[id]!.zone === 'battlefield') addCounters(ctx, id, pending.counterCount ?? 1, r.item.controller, pending.counter);
    // "Put a +1/+1 counter on a creature you control. It gains vigilance and trample" (Season of Gathering).
    if (pending.markPrevious && cards[0]) r.previousTarget = { kind: 'card', card: cards[0] };
  } else if (pending.purpose === 'distributeCounter') {
    const distribution = r.distribution!;
    const recipient = cards[0];
    const assigned = recipient ? { ...distribution.assigned, [recipient]: (distribution.assigned[recipient] ?? 0) + 1 } : distribution.assigned;
    const remaining = distribution.remaining - (recipient ? 1 : 0);
    r.distribution = { ...distribution, assigned, remaining };
    if (recipient && remaining > 0) r.choiceQueue = [{ ...pending, cards: [...pending.cards], counterCount: remaining }, ...(r.choiceQueue ?? [])];
    else {
      const moved = Object.values(assigned).reduce((total, n) => total + n, 0);
      let available = removeCounters(ctx, distribution.source, '+1/+1', moved);
      for (const [to, n] of Object.entries(assigned)) {
        const movedToRecipient = Math.min(n, available);
        addCounters(ctx, to, movedToRecipient, r.item.controller);
        available -= movedToRecipient;
      }
      delete r.distribution;
    }
  } else if (pending.purpose === 'divideDamage') {
    // Every point must be assigned once the first one is (rule 601.2d); then it's all dealt at once.
    const distribution = r.distribution!;
    const recipient = cards[0];
    const assigned = recipient ? { ...distribution.assigned, [recipient]: (distribution.assigned[recipient] ?? 0) + 1 } : distribution.assigned;
    const remaining = distribution.remaining - (recipient ? 1 : 0);
    r.distribution = { ...distribution, assigned, remaining };
    if (recipient && remaining > 0) r.choiceQueue = [{ ...pending, cards: [...pending.cards], min: 1, counterCount: remaining }, ...(r.choiceQueue ?? [])];
    else {
      for (const [to, n] of Object.entries(assigned)) {
        if (!distribution.damage) { if (s.cards[to]?.zone === 'battlefield') addCounters(ctx, to, n, r.item.controller); continue; }
        if (s.players[to]) { if (!s.players[to]!.eliminated) dealDamage(ctx, distribution.source, { kind: 'player', player: to }, n, false); }
        else if (s.cards[to]!.zone === 'battlefield') dealDamage(ctx, distribution.source, { kind: 'card', card: to }, n, false);
      }
      delete r.distribution;
    }
  } else if (pending.purpose === 'reanimate') {
    // Reserve the card until all opponents have chosen; all enter together afterwards.
  } else if (pending.purpose === 'shuffleIntoLibrary') {
    // Perpetual Timepiece: the chosen cards go into their owner's library, which is shuffled.
    for (const id of cards) moveCard(ctx, id, 'library');
    if (cards.length) shuffleInPlace(s, player(s, pending.player).library);
  } else if (pending.purpose === 'library') {
    const id = pending.cards[0]!;
    const c = s.cards[id]!;
    s.stack = s.stack.filter((entry) => !(entry.kind === 'spell' && entry.card === id));
    moveCard(ctx, id, 'library');
    if (cards.length === 0) {
      const library = player(s, c.owner).library;
      library.splice(library.indexOf(id), 1);
      library.unshift(id);
      if (pending.damageIfTop) dealDamage(ctx, sourceOf(r.item), { kind: 'player', player: c.owner }, pending.damageIfTop, false);
    }
  } else if (pending.purpose === 'offerDraw') {
    if (cards.length > 0) drawCards(ctx, r.item.controller, 3);
    else {
      const milled = topOfLibrary(s, r.item.controller, 3);
      const damage = milled.reduce((sum, id) => sum + manaValue(parseManaCost(defOf(s, s.cards[id]!).manaCost)), 0);
      for (const id of milled) moveCard(ctx, id, 'graveyard');
      dealDamage(ctx, sourceOf(r.item), { kind: 'player', player: pending.player }, damage, false);
    }
  } else if (pending.purpose === 'discard' && pending.exileToCastWithThreshold) {
    for (const id of cards) {
      moveCard(ctx, id, 'exile');
      if (s.cards[id]?.zone === 'exile') s.cards[id]!.playableFromExile = { player: pending.player, source: sourceOf(r.item), whileThreshold: true, castOnly: true, anyManaType: true };
    }
  } else if (pending.purpose === 'discard' && pending.exileChosen) {
    // Cruelclaw's Heist: "Exile that card. If the gift was promised, you may cast that card for as long as it remains
    // exiled, and mana of any type can be spent to cast it."
    for (const id of cards) {
      moveCard(ctx, id, 'exile');
      if (pending.castWhileExiled && s.cards[id]?.zone === 'exile') s.cards[id]!.playableFromExile = { player: pending.player, source: sourceOf(r.item), whileExiled: true, castOnly: true, anyManaType: true };
    }
  } else if (pending.purpose === 'discard' && pending.exileToPlayTaxed) {
    for (const id of cards) {
      moveCard(ctx, id, 'exile');
      if (s.cards[id]?.zone === 'exile') s.cards[id]!.playableFromExile = { player: pending.player, source: sourceOf(r.item), whileExiled: true, costMore: 1, landEntersTapped: true };
    }
  } else if (pending.purpose === 'discard' && pending.exileInstead) {
    // Ruthless Negotiation: "Target opponent exiles a card from their hand" (not a discard).
    for (const id of cards) moveCard(ctx, id, 'exile');
  } else if (pending.purpose === 'lookTop') {
    const library = player(s, pending.player).library;
    const attachChoices: CardChoice[] = [];
    // Whiskervale Forerunner: on your turn, the card taken may go onto the battlefield instead of into your hand; that's
    // chosen next, and the card waits in the library (revealed) while the rest go to the bottom.
    const onField = pending.battlefieldIfYourTurn && s.activePlayer === pending.player ? cards.filter((id) => library.includes(id)) : [];
    for (const id of cards) {
      if (!library.includes(id) || onField.includes(id)) continue;
      // An Aura with nothing to enchant stays in the library (rule 303.4f), and goes to the bottom with the rest.
      // Zimone's Experiment: lands onto the battlefield, the rest into your hand.
      const toField = pending.lookTo === 'battlefield' || (pending.lookTo === 'landsToBattlefield' && hasType(s, s.cards[id]!, 'land'));
      const hosts = toField && isAuraCard(s, id) ? auraHosts(s, id, pending.player) : undefined;
      if (hosts && hosts.length === 0) continue;
      // Portent of Calamity: "For each card type, you may exile a card of that type from among them."
      if (pending.lookTo === 'exile') { moveCard(ctx, id, 'exile'); continue; }
      moveCard(ctx, id, toField ? 'battlefield' : 'hand', toField ? { controller: pending.player, putTapped: !!pending.lookTapped } : {});
      if (hosts) attachChoices.push({ player: pending.player, purpose: 'auraHost', cards: hosts, min: 1, max: 1, attachCard: id });
      // Armored Skyhunter: "If an Equipment is put onto the battlefield this way, you may attach it to a creature you control."
      if (pending.attachEquipment && s.cards[id]!.zone === 'battlefield' && isEquipment(s, s.cards[id]!)) {
        const yours = battlefield(s).filter((x) => x.controller === pending.player && isCreatureOnBattlefield(s, x)).map((x) => x.id);
        if (yours.length) attachChoices.push({ player: pending.player, purpose: 'auraHost', cards: yours, min: 0, max: 1, attachCard: id });
      }
      if (toField) {
        const c = s.cards[id]!;
        c.controller = pending.player;
        if ((pending.lookTapped && !landEntersUntapped(s, c)) || entersTapped(s, c)) c.tapped = true;
        // Winota: "tapped and attacking. It gains indestructible until end of turn."
        // Its controller chooses which player it attacks (rule 506.3a), not necessarily the one Winota's trigger saw.
        if (pending.lookAttacking && pending.attackDefender && s.combat && c.zone === 'battlefield') {
          addTemporaryEffect(s, { source: sourceOf(r.item), affected: id, keywords: ['Indestructible'] });
          const defenders = alivePlayers(s).filter((p) => p !== pending.player);
          if (defenders.length > 1) enteredAttacker = { card: id, defenders };
          else if (defenders[0]) {
            s.combat.attacks.push({ attacker: id, defender: defenders[0] });
            ctx.ev.push({ type: 'CreatureEnteredAttacking', card: id, defender: defenders[0] });
          }
        }
      }
    }
    // The rest go on the bottom of the library in a random order (or stay on top, or go into the graveyard).
    if (pending.restToGraveyard) for (const id of pending.looked ?? pending.cards) if (library.includes(id)) moveCard(ctx, id, 'graveyard');
    const rest = pending.restOnTop ? [] : (pending.looked ?? pending.cards).filter((id) => library.includes(id) && !onField.includes(id));
    if (attachChoices.length) r.choiceQueue = [...attachChoices, ...(r.choiceQueue ?? [])];
    if (onField.length) r.choiceQueue = [{ player: pending.player, purpose: 'battlefieldElseHand', cards: onField, min: 0, max: onField.length }, ...(r.choiceQueue ?? [])];
    for (const id of rest) library.splice(library.indexOf(id), 1);
    shuffleInPlace(s, rest);
    library.push(...rest);
    if (pending.restAnyOrder) queueBottomOrder(r, pending.player, rest);
    // Portent of Calamity: "You may cast a spell from among the exiled cards without paying its mana cost if you exiled
    // four or more cards this way. Then put the rest of the exiled cards into your hand."
    if (pending.lookTo === 'exile') {
      const exiled = cards.filter((id) => s.cards[id]?.zone === 'exile');
      const spells = exiled.length >= (pending.castOneFreeIfExiledAtLeast ?? Infinity) ? exiled.filter((id) => isSpellCard(defOf(s, s.cards[id]!))) : [];
      if (spells.length) r.choiceQueue = [{ player: pending.player, purpose: 'castOneFree', cards: spells, min: 0, max: 1, castPool: exiled }, ...(r.choiceQueue ?? [])];
      else for (const id of exiled) moveCard(ctx, id, 'hand');
    }
    // Gilgamesh: "When you put one or more Equipment onto the battlefield this way, you may attach one of them to a Samurai you control":
    // a reflexive trigger (rule 603.12) that goes on the stack, so players can respond before anything is attached.
    const put = cards.filter((id) => s.cards[id]!.zone === 'battlefield' && isEquipment(s, s.cards[id]!));
    if (pending.attachOneTo && put.length) {
      const item = r.item;
      const source = sourceOf(item);
      const equipmentPut = put.map((id) => ({ card: id, object: s.cards[id]!.zoneChanges ?? 0 }));
      s.triggerQueue.push({ source, ability: -1, controller: pending.player, sourceZone: item.kind === 'ability' ? item.sourceZone : 'stack', sourceObject: item.kind === 'ability' ? item.sourceObject : (s.cards[source]?.zoneChanges ?? 0), spec: { when: 'Reflexive', effects: [{ effect: 'AttachOneOfPut', target: 'You', filter: pending.attachOneTo, equipmentPut }] } });
    }
  } else if (pending.purpose === 'auraHost') {
    // Rule 303.4f: the Aura (or Skyhunter's Equipment) is attached to the chosen permanent.
    const it = pending.attachCard ? s.cards[pending.attachCard] : undefined;
    for (const id of cards) if (it?.zone === 'battlefield') attach(ctx, it.id, id);
  } else if (pending.purpose === 'battlefieldElseHand') {
    // Songbirds' Blessing: the chosen card onto the battlefield (an Aura chooses what it enchants); otherwise into your hand.
    for (const id of pending.cards) {
      const c = s.cards[id]!;
      if (c.zone !== 'library') continue;
      const hosts = cards.includes(id) && isAuraCard(s, id) ? auraHosts(s, id, pending.player) : undefined;
      if (!cards.includes(id) || (hosts && hosts.length === 0)) { moveCard(ctx, id, 'hand'); continue; }
      moveCard(ctx, id, 'battlefield');
      c.controller = pending.player;
      if (entersTapped(s, c)) c.tapped = true;
      if (hosts) r.choiceQueue = [{ player: pending.player, purpose: 'auraHost', cards: hosts, min: 1, max: 1, attachCard: id }, ...(r.choiceQueue ?? [])];
    }
    const rest = pending.restToBottom ?? [];
    const library = player(s, pending.player).library;
    const still = rest.filter((id) => library.includes(id));
    for (const id of still) library.splice(library.indexOf(id), 1);
    shuffleInPlace(s, still);
    library.push(...still);
  } else if (pending.purpose === 'attachOneOf') {
    // Gilgamesh: the chosen Equipment is attached to the Samurai you control (you choose which when there are several).
    const it = cards[0] ? s.cards[cards[0]] : undefined;
    const hosts = (pending.attachHosts ?? []).filter((id) => isCreatureOnBattlefield(s, s.cards[id]) && s.cards[id]!.controller === pending.player && (!it || canAttach(s, it, s.cards[id])));
    if (it?.zone === 'battlefield' && hosts.length === 1) attach(ctx, it.id, hosts[0]!);
    else if (it?.zone === 'battlefield' && hosts.length > 1) r.choiceQueue = [{ player: pending.player, purpose: 'auraHost', cards: hosts, min: 1, max: 1, attachCard: it.id }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'attachToSource') {
    const source = sourceOf(r.item);
    const host = s.cards[source]!;
    if (host.zone === 'battlefield' && isCreatureOnBattlefield(s, host)) for (const id of cards) attach(ctx, id, source);
  } else if (pending.purpose === 'search' && pending.searchTo === 'exileFaceDown') {
    const source = sourceOf(r.item);
    const sourceObject = r.item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : (r.item.sourceObject ?? 0);
    for (const id of cards) {
      moveCard(ctx, id, 'exile', { silent: true });
      s.cards[id]!.linkedExile = { source, sourceObject, lookers: [pending.player] };
      s.cards[id]!.playableFromExile = { player: pending.player, source, whileExiled: true };
      ctx.ev.push({ type: 'FaceDownExiled', player: pending.player, card: id });
    }
    const owner = pending.libraryOf ?? pending.player;
    shuffleInPlace(s, player(s, owner).library);
  } else if (pending.purpose === 'exileNamedToSearch') {
    // Sphinx's Approach: exile this spell (as it finishes resolving) and the chosen cards, then search.
    const spell = r.item.kind === 'spell' ? r.item : undefined;
    const effect = spell && s.cards[spell.card] ? (defOf(s, s.cards[spell.card]!).effects ?? []).find((e) => e.effect === 'ExileNamedToSearch') : undefined;
    if (cards.length > 0 && spell && effect) {
      spell.exileAfter = true;
      for (const id of cards) moveCard(ctx, id, 'exile');
      queueSearch(s, r, pending.player, { ...effect, amount: 1 }, 1, 'battlefield');
    }
  } else if (pending.purpose === 'revealOutside') {
    // Revealed from outside the game; an opponent (the next in turn order) chooses the one that goes to your hand.
    if (cards.length === 2) {
      for (const id of cards) ctx.ev.push({ type: 'CardRevealed', player: pending.player, card: id, defId: s.cards[id]!.defId });
      const order = alivePlayers(s);
      const at = order.indexOf(pending.player);
      const opponent = [...order.slice(at + 1), ...order.slice(0, at)].find((p) => p !== pending.player);
      if (opponent) r.choiceQueue = [{ player: opponent, purpose: 'pickOutside', cards: [...cards], min: 1, max: 1, pileOwner: pending.player }, ...(r.choiceQueue ?? [])];
    }
  } else if (pending.purpose === 'pickOutside') {
    for (const id of cards) {
      if (s.cards[id]?.zone !== 'void') continue;
      delete s.cards[id]!.outsideGame;
      moveCard(ctx, id, 'hand');
    }
  } else if (pending.purpose === 'wardSacrifice') {
    // Ward—Sacrifice N permanents: sacrifice them to keep the spell or ability, or let it be countered.
    if (cards.length) for (const id of cards) sacrifice(ctx, id);
    else if (pending.wardTarget) counterStackObject(ctx, pending.wardTarget, sourceOf(r.item));
  } else if (pending.purpose === 'forage') {
    // Forage (rule 701.61): sacrifice the Food, or exile the three graveyard cards (checked by choiceProblem).
    if (cards.length) payForage(ctx, pending.player, cards);
  } else if (pending.purpose === 'wardDiscard') {
    // Ward—Discard a card: discard one to keep the spell or ability, or let it be countered.
    if (cards.length) for (const id of cards) discard(ctx, id, true);
    else if (pending.wardTarget) counterStackObject(ctx, pending.wardTarget, sourceOf(r.item));
  } else if (pending.purpose === 'separatePiles') {
    // The chosen cards are one pile, the rest the other; the caster takes one.
    const other = pending.cards.filter((id) => !cards.includes(id));
    r.choiceQueue = [{ player: pending.pileOwner ?? r.item.controller, purpose: 'choosePile', cards: [...pending.cards], min: 0, max: 1, piles: [[...cards], other], pileOwner: pending.pileOwner ?? r.item.controller }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'choosePile') {
    // A card from the pile you take, or nothing to take the empty pile; that pile goes to your hand, the other to your graveyard.
    const [a, b] = pending.piles ?? [pending.cards, []];
    const take = cards.length ? (a.includes(cards[0]!) ? a : b) : a.length === 0 ? a : b;
    const leave = take === a ? b : a;
    for (const id of take) if (s.cards[id]?.zone === 'library') moveCard(ctx, id, 'hand');
    for (const id of leave) if (s.cards[id]?.zone === 'library') moveCard(ctx, id, 'graveyard');
  } else if (pending.purpose === 'handToTop' && pending.toBottom) {
    // "Put a card from your hand on the bottom of your library".
    for (const id of cards) moveCard(ctx, id, 'library');
  } else if (pending.purpose === 'handToTop') {
    // The first card chosen ends up on top.
    const library = player(s, pending.player).library;
    for (const id of [...cards].reverse()) {
      moveCard(ctx, id, 'library');
      library.splice(library.indexOf(id), 1);
      library.unshift(id);
    }
  } else if (pending.purpose === 'payToAvoidCounter' && pending.wardTarget) {
    // Ward: pay to keep the spell or ability, or it's countered.
    if (cards.length > 0) {
      const cost = { generic: pending.payGeneric ?? 0 } as ManaCost;
      if (cost.generic > 0) {
        if (!canPayFromPool(s, pending.player, cost)) reject(`Tap mana for {${pending.payGeneric}} first, or don't pay.`);
        payMana(ctx, pending.player, cost);
      }
      if (pending.payLife) {
        if (player(s, pending.player).life < pending.payLife) reject(`You need ${pending.payLife} life to pay for that ward.`);
        changeLife(ctx, pending.player, -pending.payLife);
      }
      if (pending.discardRandom) {
        const hand = player(s, pending.player).hand;
        if (hand.length === 0) reject('You have no card to discard for that ward.');
        discard(ctx, hand[randomInt(s, hand.length)]!);
      }
    } else counterStackObject(ctx, pending.wardTarget, sourceOf(r.item));
  } else if (pending.purpose === 'payToAvoidCounter' && pending.protectSubtype) {
    const cost = { generic: pending.payGeneric ?? 0 } as ManaCost;
    if (cards.length > 0) {
      if (!canPayFromPool(s, pending.player, cost)) reject(`Tap mana for {${pending.payGeneric}} first, or don't pay.`);
      payMana(ctx, pending.player, cost);
    } else {
      s.attackBans = [...(s.attackBans ?? []).filter((b) => b.turn === s.turnNumber), { attacker: pending.player, controller: pending.protectFor!, subtype: pending.protectSubtype, turn: s.turnNumber }];
    }
  } else if (pending.purpose === 'payToAvoidCounter' && pending.drawFor) {
    const cost = { generic: pending.payGeneric ?? 0 } as ManaCost;
    if (cards.length > 0) {
      if (!canPayFromPool(s, pending.player, cost)) reject(`Tap mana for {${pending.payGeneric}} first, or don't pay.`);
      payMana(ctx, pending.player, cost);
    } else if (pending.drawFor !== undefined) {
      // "You may draw a card": the Study's controller decides.
      r.choiceQueue = [{ player: pending.drawFor, purpose: 'mayDraw', cards: [...pending.cards], min: 0, max: 1, drawCount: pending.drawCount ?? 1 }, ...(r.choiceQueue ?? [])];
    }
  } else if (pending.purpose === 'payToAvoidCounter') {
    const spell = pending.cards[0]!;
    const index = s.stack.findIndex((i) => i.kind === 'spell' && i.card === spell);
    if (index >= 0) {
      const cost = { generic: pending.payGeneric ?? 0 } as ManaCost;
      if (cards.length > 0) {
        if (!canPayFromPool(s, pending.player, cost)) reject(`Tap mana for {${pending.payGeneric}} first, or don't pay.`);
        payMana(ctx, pending.player, cost);
        // Divert Disaster: "If they do, you create a Lander token."
        if (pending.tokenIfPaid && pending.tokenFor && !s.players[pending.tokenFor]!.eliminated) createToken(ctx, pending.tokenIfPaid, pending.tokenFor);
      } else {
        const countered = s.stack[index] as SpellItem;
        s.stack.splice(index, 1);
        ctx.ev.push({ type: 'SpellCountered', card: spell, defId: s.cards[spell]!.defId, by: sourceOf(r.item) });
        moveCard(ctx, spell, pending.exileIfCountered || countered.flashback || countered.exileAfter ? 'exile' : 'graveyard');
      }
    }
  } else if (pending.purpose === 'memories' && r.memories) {
    const m = r.memories;
    const library = player(s, r.item.controller).library;
    for (const id of cards) {
      m.pool = m.pool.filter((x) => x !== id);
      if (m.step % 2 === 0) moveCard(ctx, id, 'hand');
      else {
        library.splice(library.indexOf(id), 1);
        library.push(id);
      }
      m.step += 1;
    }
    if (m.step < 4 && m.pool.length > 1) {
      r.choiceQueue = [{ player: m.step % 2 === 0 ? r.item.controller : m.opponent, purpose: 'memories', cards: [...m.pool], min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
    } else {
      for (const id of m.pool) moveCard(ctx, id, 'hand');
      delete r.memories;
    }
  } else if (pending.purpose === 'counterUpTo') {
    const id = cards[0];
    if (id && s.cards[id]!.zone === 'battlefield') {
      addCounters(ctx, id, 1, pending.player, pending.counter ?? '+1/+1');
      const left = (pending.counterCount ?? 1) - 1;
      const { kind: _kind, ...choice } = pending;
      if (left > 0) r.choiceQueue = [{ ...choice, counterCount: left }, ...(r.choiceQueue ?? [])];
    }
  } else if (pending.purpose === 'wheel') {
    // Arc of Fortune: this player discards their hand and draws.
    if (cards.length > 0) {
      for (const id of [...player(s, pending.player).hand]) discard(ctx, id);
      drawCards(ctx, pending.player, pending.drawCount ?? 7);
    }
  } else if (pending.purpose === 'mayDraw') {
    if (cards.length) drawCards(ctx, pending.player, pending.drawCount ?? 1);
  } else if (pending.purpose === 'bounce') {
    for (const id of cards) if (s.cards[id]!.zone === 'battlefield') moveCard(ctx, id, 'hand');
  } else if (pending.purpose === 'counter') {
    // "Put a +1/+1 counter on a creature you control" (Sword of Truth and Justice): chosen, not targeted.
    for (const id of cards) addCounters(ctx, id, 1, pending.player);
  } else if (pending.purpose === 'attachSource') {
    // "Then attach it to a creature you control" (Sidequest: Play Blitzball).
    const src = s.cards[sourceOf(r.item)]!;
    for (const id of cards) if (src.zone === 'battlefield' && isCreatureOnBattlefield(s, s.cards[id])) attach(ctx, src.id, id);
  } else if (pending.purpose === 'tap') {
    // "Unless you tap an untapped permanent you control" (Command Bridge).
    for (const id of cards) if (s.cards[id]!.zone === 'battlefield') tap(ctx, s.cards[id]!);
  } else if (pending.purpose === 'mark') {
    // Only remembered (in r.chosen, below): the next effects act on them (target ChosenCards).
  } else if (pending.purpose === 'link') {
    const src = s.cards[sourceOf(r.item)]!;
    if (cards[0] && src.zone === 'battlefield') src.linkedCreature = { card: cards[0] };
  } else if (pending.purpose === 'attachToTarget') {
    const host = pending.attachHost ? s.cards[pending.attachHost] : undefined;
    for (const id of cards) {
      if (!host || !isCreatureOnBattlefield(s, host) || s.cards[id]!.zone !== 'battlefield') continue;
      attach(ctx, id, host.id);
      // Unexpected Request: "If you do, unattach it at the beginning of the next end step."
      if (pending.unattachAtEndStep) s.cards[id]!.unattachAtEndStep = true;
    }
  } else if (pending.purpose === 'castOrTreasure') {
    // Choosing it: you may cast it now (as this resolves: this turn, any timing). Choosing none: a Treasure.
    for (const id of cards) s.cards[id]!.castPermission = { player: pending.player, turn: s.turnNumber, ignoreTiming: true, immediate: true };
    if (cards.length === 0) {
      createToken(ctx, 'treasure-token', pending.player);
      quinaFrogs(ctx, pending.player, r);
    }
  } else if (pending.purpose === 'castFree') {
    // Herald of Amity: "Then put the rest on the bottom of your library in a random order": the chosen Aura too, if it
    // isn't cast right away.
    const rest = (pending.restToBottom ?? []).filter((id) => !cards.includes(id) && s.cards[id]!.zone === 'exile');
    for (const id of cards) s.cards[id]!.castPermission = { player: pending.player, turn: s.turnNumber, free: true, ignoreTiming: true, ...(s.cards[id]!.zone === 'hand' ? { fromHand: true } : {}), immediate: true, ...(pending.restToBottom && s.cards[id]!.zone === 'exile' ? { orBottom: rest.length } : {}) };
    if (pending.restToBottom) {
      shuffleInPlace(s, rest);
      for (const id of rest) { moveCard(ctx, id, 'library'); const lib = player(s, s.cards[id]!.owner).library; lib.splice(lib.indexOf(id), 1); lib.push(id); }
    }
  } else if (pending.purpose === 'removeLore') {
    let removed = 0;
    for (const id of cards) {
      const c = s.cards[id]!;
      if ((c.namedCounters?.lore ?? 0) > 0) { removeCounters(ctx, id, 'lore' as never, 1); removed++; }
    }
    const src = s.cards[sourceOf(r.item)]!;
    if (removed > 0 && src.zone === 'battlefield') addCounters(ctx, src.id, removed, pending.player);
  } else if (pending.purpose === 'copyCard') {
    const source = sourceOf(r.item), src = s.cards[source];
    if (cards[0] && src?.zone === 'battlefield') becomeCopy(ctx, { kind: 'copyCreature', player: pending.player, source, target: cards[0], sourceObject: src.zoneChanges ?? 0, targetObject: s.cards[cards[0]]!.zoneChanges ?? 0, effect: { effect: 'CopyCreature', target: 'You', copyUntilEndOfTurn: true } }, r);
  } else if (pending.purpose === 'exileFromGraveyard' && pending.exileToPlayThisTurn) {
    for (const id of cards) if (s.cards[id]?.zone === 'graveyard') exileToPlayThisTurn(ctx, id, sourceOf(r.item), !!pending.exileToPlayThisTurn.castOnly);
  } else if (pending.purpose === 'exileFromGraveyard') {
    r.nonlandExiledThisWay = (r.nonlandExiledThisWay ?? 0) + cards.filter((id) => !hasType(s, s.cards[id]!, 'land')).length;
    r.exiledFromGraveyardThisWay = (r.exiledFromGraveyardThisWay ?? 0) + cards.length;
    for (const id of cards) moveCard(ctx, id, 'exile');
  } else if (pending.purpose === 'payHalfLife') {
    // The first player who pays counters the spell; nobody else is asked.
    const spell = pending.cards[0]!;
    const index = s.stack.findIndex((i) => i.kind === 'spell' && i.card === spell);
    if (cards.length > 0 && index >= 0) {
      const p = player(s, pending.player);
      changeLife(ctx, pending.player, -Math.ceil(p.life / 2));
      const countered = s.stack[index] as SpellItem;
      s.stack.splice(index, 1);
      ctx.ev.push({ type: 'SpellCountered', card: spell, defId: s.cards[spell]!.defId, by: sourceOf(r.item) });
      moveCard(ctx, spell, countered.flashback || countered.exileAfter ? 'exile' : 'graveyard');
      r.choiceQueue = (r.choiceQueue ?? []).filter((q) => q.purpose !== 'payHalfLife');
    }
  } else if (pending.purpose === 'search' && pending.searchTo === 'top') {
    // "Then shuffles and puts that card on top": the card stays hidden in the library.
    const library = player(s, pending.player).library;
    for (const id of cards) library.splice(library.indexOf(id), 1);
    shuffleInPlace(s, library);
    library.unshift(...cards);
    ctx.ev.push({ type: 'LibraryShuffled', player: pending.player });
  } else if (pending.purpose === 'search' && pending.searchTo === 'exileToCastFree') {
    for (const id of cards) moveCard(ctx, id, 'exile');
    shuffleInPlace(s, player(s, pending.player).library);
    ctx.ev.push({ type: 'LibraryShuffled', player: pending.player });
    const castable = cards.filter((id) => s.cards[id]?.zone === 'exile' && canEverCast(defOf(s, s.cards[id]!)));
    if (castable.length) r.choiceQueue = [{ player: pending.player, purpose: 'castFree', cards: castable, min: 0, max: 1 }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'search') {
    const toField = pending.searchTo !== 'hand' && pending.searchTo !== 'graveyard';
    const auraChoices = new Map(toField ? cards.map((id) => [id, auraEntryHosts(s, id, pending.player)]) : []);
    for (const id of cards) {
      if (pending.searchTo === 'hand' || pending.searchTo === 'graveyard') {
        moveCard(ctx, id, pending.searchTo);
        continue;
      }
      // An Aura chooses what it enchants; with nothing it could enchant, it stays in the library (rule 303.4f).
      const hosts = auraChoices.get(id);
      if (hosts && hosts.length === 0) continue;
      moveCard(ctx, id, 'battlefield', { controller: pending.player, putTapped: pending.searchTo === 'battlefieldTapped' });
      const c = s.cards[id]!;
      c.controller = pending.player;
      c.summoningSick = true;
      if (hosts) queueAuraHost(r, pending.player, id, hosts);
      if ((pending.searchTo === 'battlefieldTapped' && !landEntersUntapped(s, c)) || entersTapped(s, c)) c.tapped = true;
      // A later effect can refer to the land it found ("then ... untap that land": Fabled Passage).
      if (cards.length === 1) r.previousTarget = { kind: 'card', card: id };
    }
    // Dina's Guidance: "into your hand or graveyard" (chosen once it's revealed).
    const found = cards.filter((id) => s.cards[id]?.zone === 'hand');
    if (pending.orGraveyard && found.length) r.choiceQueue = [{ player: pending.player, purpose: 'graveyardInstead', cards: found, min: 0, max: found.length }, ...(r.choiceQueue ?? [])];
    if (pending.orBattlefieldTapped && found.length) r.choiceQueue = [{ player: pending.player, purpose: 'battlefield', cards: found, min: 0, max: found.length, enterTapped: true }, ...(r.choiceQueue ?? [])];
    shuffleInPlace(s, player(s, pending.player).library);
    ctx.ev.push({ type: 'LibraryShuffled', player: pending.player });
  } else if (pending.purpose === 'graveyardInstead') {
    for (const id of cards) if (s.cards[id]?.zone === (pending.fromLibraryTop ? 'library' : 'hand')) moveCard(ctx, id, 'graveyard');
  } else if (pending.purpose === 'drawnThisTurn') {
    // Sylvan Library: now, for each of them, pay 4 life (choose it) or put it on top of your library.
    r.choiceQueue = [{ player: pending.player, purpose: 'payLifeToKeep', cards, min: 0, max: Math.min(cards.length, Math.floor(player(s, pending.player).life / 4)), lifeEach: 4 }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'payLifeToKeep') {
    const each = pending.lifeEach ?? 4;
    for (const id of cards) if (s.cards[id]?.zone === 'hand') changeLife(ctx, pending.player, -each);
    // The others go on top, in the order chosen to keep them (the first listed ends up on top).
    const library = player(s, pending.player).library;
    for (const id of [...pending.cards].reverse()) {
      if (cards.includes(id) || s.cards[id]?.zone !== 'hand') continue;
      moveCard(ctx, id, 'library');
      library.splice(library.indexOf(id), 1);
      library.unshift(id);
    }
  } else if (pending.purpose === 'topOrder') {
    // Library of Leng: cards put on top of a library at the same time are arranged by their owner (rule 401.4). The chosen
    // one goes under the others still to be ordered (above the ones chosen before it), so the last one ends on top.
    const library = player(s, pending.player).library;
    const left = pending.cards.filter((id) => !cards.includes(id) && library.includes(id));
    for (const id of cards) {
      if (!library.includes(id)) continue;
      library.splice(library.indexOf(id), 1);
      library.splice(Math.max(-1, ...left.map((x) => library.indexOf(x))) + 1, 0, id);
    }
    if (left.length > 1) r.choiceQueue = [{ player: pending.player, purpose: 'topOrder', cards: left, min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'damageSource') {
    const p = player(s, pending.player);
    p.deflections = [...(p.deflections ?? []).filter((d) => d.turn === s.turnNumber), ...cards.map((id) => ({ turn: s.turnNumber, source: id, by: sourceOf(r.item) }))];
  } else if (pending.purpose === 'digLands') {
    for (const id of cards) {
      moveCard(ctx, id, 'battlefield');
      const c = s.cards[id]!;
      c.controller = pending.player;
      c.tapped = true;
    }
    for (const id of pending.looked ?? []) if (s.cards[id]?.zone === 'library') moveCard(ctx, id, 'graveyard');
  } else if (pending.purpose === 'giveToOpponent') {
    // Dack Fayden: the chosen permanent goes to this opponent; then the next opponent's, from the rest.
    const receiver = pending.recipient!;
    for (const id of cards) giveControl(ctx, id, receiver);
    const left = pending.cards.filter((id) => !cards.includes(id) && s.cards[id]?.zone === 'battlefield');
    const [next, ...later] = (pending.laterRecipients ?? []).filter((pid) => !s.players[pid]!.eliminated);
    if (next && left.length === 1) giveControl(ctx, left[0]!, next);
    else if (next && left.length > 1) r.choiceQueue = [{ ...pending, cards: left, recipient: next, laterRecipients: later }, ...(r.choiceQueue ?? [])];
  } else if (pending.purpose === 'amass') {
    for (const id of cards) {
      if (pending.amassCounter) addCounters(ctx, id, pending.amassCounters ?? 0, pending.player, pending.amassCounter);
      else amassOnto(ctx, id, pending.player, pending.amassCounters ?? 0, pending.amassType);
    }
  } else if (pending.purpose === 'exiledToGraveyard') {
    // Currency Converter: into its owner's graveyard; a Treasure for a land card, a 2/2 Rogue for any other.
    for (const id of cards) {
      const land = defOf(s, s.cards[id]!).types.includes('land');
      moveCard(ctx, id, 'graveyard');
      const token = land ? pending.landToken : pending.nonlandToken;
      if (token) r.createdTokens.push(createToken(ctx, token, pending.player));
    }
  } else if (pending.purpose === 'playOneExiled') {
    // Fireglass Mentor: "Until end of turn, you may play that card."
    for (const id of cards) {
      const c = s.cards[id];
      if (c?.zone === 'exile') c.playableFromExile = { player: pending.player, source: sourceOf(r.item), untilTurn: s.turnNumber };
    }
  } else if (pending.purpose === 'castOneFree') {
    // Abstract Performance: the chosen spell may be cast free right away (or it goes to the hand); the rest go to the hand.
    const other = pending.castPool ?? r.piles?.other ?? [];
    for (const id of other) {
      const c = s.cards[id];
      if (!c || c.zone !== 'exile') continue;
      if (cards.includes(id)) c.castPermission = { player: pending.player, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true, orHand: true };
      else moveCard(ctx, id, 'hand');
    }
  } else if (pending.purpose === 'denyCast') {
    if (r.denyPool) grantDenyPool(ctx, r, r.item.controller, cards);
  } else if (pending.purpose === 'proliferate') {
    proliferateOnce(ctx, r, pending.player, cards, pending.proliferateRounds ?? 1);
  } else if (pending.purpose === 'copyToken') {
    for (const id of cards) if (s.cards[id]?.zone === 'battlefield') r.createdTokens.push(createTokenCopy(ctx, id, pending.player));
  } else if (pending.purpose === 'tokenModel') {
    // Brudiclad: each other token you control becomes a copy of the chosen one (with no duration).
    const model = cards[0];
    if (model && s.cards[model]?.zone === 'battlefield') {
      for (const id of pending.cards) {
        const c = s.cards[id];
        if (id === model || !c || c.zone !== 'battlefield' || c.controller !== pending.player) continue;
        becomeCopy(ctx, { kind: 'copyCreature', player: pending.player, source: id, target: model, sourceObject: c.zoneChanges ?? 0, targetObject: s.cards[model]!.zoneChanges ?? 0, effect: { effect: 'CopyCreature', target: 'You' } }, r);
      }
    }
  } else if (pending.purpose === 'iterateHand' || pending.purpose === 'iterateBottom') {
    // Expressive Iteration: one into your hand, one on the bottom, and the last exiled to play this turn.
    const library = player(s, pending.player).library;
    for (const id of cards) {
      if (pending.purpose === 'iterateHand') moveCard(ctx, id, 'hand');
      else {
        library.splice(library.indexOf(id), 1);
        library.push(id);
      }
    }
    const rest = pending.cards.filter((id) => !cards.includes(id) && s.cards[id]?.zone === 'library');
    if (pending.purpose === 'iterateHand' && rest.length > 1) r.choiceQueue = [{ player: pending.player, purpose: 'iterateBottom', cards: rest, min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
    else {
      for (const id of rest) {
        moveCard(ctx, id, 'exile');
        s.cards[id]!.playableFromExile = { player: pending.player, source: sourceOf(r.item), untilTurn: s.turnNumber };
      }
    }
  } else if (pending.purpose === 'manifestDread') {
    // Manifest the chosen card; the other goes into the graveyard (rule 701.62a).
    for (const id of cards) manifest(ctx, id, pending.player);
    for (const id of pending.cards) if (!cards.includes(id) && s.cards[id]?.zone === 'library') moveCard(ctx, id, 'graveyard');
  } else if (pending.purpose === 'hideaway') {
    const source = sourceOf(r.item);
    const sourceObject = r.item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : (r.item.sourceObject ?? 0);
    const library = player(s, pending.player).library;
    for (const id of cards) {
      moveCard(ctx, id, 'exile', { silent: true });
      s.cards[id]!.linkedExile = { source, sourceObject, lookers: [pending.player] };
      ctx.ev.push({ type: 'FaceDownExiled', player: pending.player, card: id });
    }
    const rest = pending.cards.filter((id) => !cards.includes(id) && library.includes(id));
    for (const id of rest) library.splice(library.indexOf(id), 1);
    shuffleInPlace(s, rest);
    library.push(...rest);
  } else if (pending.purpose === 'hand') {
    // The rest go on the bottom of the library, in the order shown (or into the graveyard).
    const library = player(s, pending.player).library;
    for (const id of cards) moveCard(ctx, id, 'hand');
    if (pending.restToGraveyard) {
      for (const id of pending.cards) if (!cards.includes(id) && library.includes(id)) moveCard(ctx, id, 'graveyard');
    }
    for (const id of pending.cards) {
      if (cards.includes(id) || !library.includes(id)) continue;
      library.splice(library.indexOf(id), 1);
      library.push(id);
    }
    if (pending.restAnyOrder) queueBottomOrder(r, pending.player, pending.cards.filter((id) => !cards.includes(id) && library.includes(id)));
  } else if (pending.purpose === 'conniveOrder') {
    // Which connives next (rule 701.50e).
    const next = (r.conniving ?? []).find((x) => x.card === cards[0]);
    if (next) conniveOne(ctx, r, next);
  } else if (pending.purpose === 'bottomOrder') {
    // "In any order": the chosen card goes on the bottom, under the ones placed before it; with one left, it goes last.
    const library = player(s, pending.player).library;
    const place = (id: InstanceId) => { if (library.includes(id)) { library.splice(library.indexOf(id), 1); library.push(id); } };
    for (const id of cards) place(id);
    const left = pending.cards.filter((id) => !cards.includes(id) && library.includes(id));
    if (left.length === 1) place(left[0]!);
    else if (left.length > 1) r.choiceQueue = [{ player: pending.player, purpose: 'bottomOrder', cards: left, min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
  }
  else if (pending.purpose === 'discardOrSacrifice') {
    for (const id of cards) {
      const c = s.cards[id]!;
      if (c.zone === 'hand') discard(ctx, id);
      else if (c.zone === 'battlefield') sacrifice(ctx, id);
      // "For each land card put into a graveyard this way" (a token isn't a card).
      if (c.zone === 'graveyard' && defOf(s, c).types.includes('land')) r.landsToGraveyard = (r.landsToGraveyard ?? 0) + 1;
    }
  }
  else if (pending.together !== undefined) {
    // One player's choice for an "each player" effect: the others choose too, seeing it (rule 101.4b), and then it's
    // all done at once (rule 101.4). Cards chosen from a hand stay there, hidden, until then (rule 101.4a).
    r.heldChoices = [...(r.heldChoices ?? []), { choice: withoutKind(pending), cards, objects: cards.map((id) => s.cards[id]?.zoneChanges ?? 0) }];
  }
  else {
    applyEachPlayerChoice(ctx, r, pending, cards);
    delete r.putAttackingDefender;
  }
  // Whose cards they were: the chooser's own, except when the spell's controller chose for everyone.
  const owner = cards.length && s.cards[cards[0]!] ? s.cards[cards[0]!]!.owner : pending.player;
  r.chosen = [...(r.chosen ?? []), { player: pending.purpose === 'keep' ? owner : pending.player, cards }];
  if (enteredAttacker) {
    s.pending = { kind: 'chooseDefender', player: pending.player, card: enteredAttacker.card, defenders: enteredAttacker.defenders, entered: true };
    return;
  }
  continueResolving(ctx);
}

/**
 * Connive, one permanent at a time (rule 701.50e): the first player in turn order who controls any still to connive
 * chooses which connives next (when there's a choice), then it does.
 */
function conniveNext(ctx: Ctx, r: Resolving): void {
  const s = ctx.s;
  const left = (r.conniving ?? []).filter((x) => !s.players[x.controller]!.eliminated);
  if (left.length === 0) {
    delete r.conniving;
    return;
  }
  const who = aliveFromActive(s).find((pid) => left.some((x) => x.controller === pid))!;
  const theirs = left.filter((x) => x.controller === who);
  if (theirs.length > 1) {
    r.choiceQueue = [{ player: who, purpose: 'conniveOrder', cards: theirs.map((x) => x.card), min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
    return;
  }
  conniveOne(ctx, r, theirs[0]!);
}

/** One permanent connives (rule 701.50a): its controller draws a card, then discards a card (see applyEachPlayerChoice). */
function conniveOne(ctx: Ctx, r: Resolving, conniver: { card: InstanceId; object: number; controller: PlayerId }): void {
  const s = ctx.s;
  r.conniving = (r.conniving ?? []).filter((x) => x !== conniver);
  drawCards(ctx, conniver.controller, 1);
  const hand = s.players[conniver.controller]!.hand;
  // With nothing to discard it has still connived (rule 701.50b).
  if (hand.length === 0) return conniveNext(ctx, r);
  r.choiceQueue = [{ player: conniver.controller, purpose: 'discard', cards: [...hand], min: 1, max: 1, conniver: { card: conniver.card, object: conniver.object } }, ...(r.choiceQueue ?? [])];
}

/** Removes `kind` from a pending card choice, leaving the CardChoice itself. */
function withoutKind(pending: Extract<GameState['pending'], { kind: 'chooseCards' }>): CardChoice {
  const { kind: _kind, ...choice } = pending;
  return choice;
}

/**
 * Does what a player chose for an "each player" effect (or a lone choice of that kind): discard, put onto the
 * battlefield, sacrifice, exile, destroy, or keep (sacrificing the rest).
 */
function applyEachPlayerChoice(ctx: Ctx, r: Resolving, pending: CardChoice, cards: InstanceId[]): void {
  const s = ctx.s;
  if (pending.purpose === 'discard') {
    const nonland = cards.filter((id) => !hasType(s, s.cards[id]!, 'land')).length;
    r.discardedThisWay = (r.discardedThisWay ?? 0) + cards.length;
    r.discardedCards = [...(r.discardedCards ?? []), ...cards];
    r.nonlandDiscarded = { ...r.nonlandDiscarded, [pending.player]: (r.nonlandDiscarded?.[pending.player] ?? 0) + nonland };
    for (const id of cards) discard(ctx, id, pending.asCost);
    // Connive: "If you discarded a nonland card this way, put a +1/+1 counter on" that permanent, then the next connives.
    const conniver = pending.conniver && s.cards[pending.conniver.card];
    if (pending.conniver && nonland > 0 && conniver?.zone === 'battlefield' && (conniver.zoneChanges ?? 0) === pending.conniver.object) addCounters(ctx, conniver.id, 1, pending.player);
    if (pending.conniver) conniveNext(ctx, r);
    return;
  }
  if (pending.purpose === 'battlefield') {
    // Auras choose what they enchant among what's there before any of these enter (rule 303.4f); with nothing, one
    // stays where it is.
    const auraChoices = new Map(cards.map((id) => [id, auraEntryHosts(s, id, pending.player)]));
    for (const id of cards) {
      const hosts = auraChoices.get(id);
      if (hosts && hosts.length === 0) continue;
      moveCard(ctx, id, 'battlefield', { controller: pending.player, putTapped: !!(r.putTapped || pending.enterTapped) });
      const c = s.cards[id]!;
      c.controller = pending.player;
      c.summoningSick = true;
      if (hosts) queueAuraHost(r, pending.player, id, hosts);
      if (((r.putTapped || pending.enterTapped) && !landEntersUntapped(s, c)) || entersTapped(s, c)) c.tapped = true;
      if (pending.extraCounters) addCounters(ctx, id, pending.extraCounters, pending.player, pending.extraCounterKind);
      if (r.putTerminal) {
        c.leavesDealsManaValueDamage = true;
        c.sacrificeAtEndStep = true;
        c.sacrificeAtEndStepOf = pending.player;
        addTemporaryEffect(s, { source: id, affected: id, keywords: ['Haste'], whileControlledBy: pending.player });
      }
      const defender = r.putAttackingDefender;
      if (defender && s.combat && !s.players[defender]!.eliminated && defOf(s, c).types.includes('enchantment')) {
        c.tapped = true;
        s.combat.attacks.push({ attacker: id, defender });
        ctx.ev.push({ type: 'CreatureEnteredAttacking', card: id, defender });
      }
    }
  }
  else if (pending.purpose === 'sacrifice' && pending.exileLinked) {
    for (const id of cards) {
      moveCard(ctx, id, 'exile');
      if (s.cards[id]?.zone === 'exile') s.cards[id]!.exiledWith = { ...pending.exileLinked };
    }
  }
  else if (pending.purpose === 'sacrifice') {
    for (const id of cards) sacrifice(ctx, id);
    r.sacrificedCards = [...(r.sacrificedCards ?? []), ...cards];
    if (cards.length > 0) r.sacrificedAny = true;
    if (cards.length > 0) r.sacrificedBy = [...(r.sacrificedBy ?? []), pending.player];
  }
  else if (pending.purpose === 'exile') {
    for (const id of cards) {
      moveCard(ctx, id, 'exile');
      // Summon: Esper Valigarmanda: exiled face up "with this Saga", so it may be cast later.
      if (pending.exileLinkedTo) s.cards[id]!.linkedExile = { ...pending.exileLinkedTo, lookers: [...s.turnOrder] };
    }
  }
  else if (pending.purpose === 'destroy') {
    for (const id of cards) if (destroy(ctx, id)) r.destroyedCount = (r.destroyedCount ?? 0) + 1;
  }
  else {
    if (pending.purpose === 'keepVow') for (const id of cards) {
      addCounters(ctx, id, 1, r.item.controller, 'vow');
      s.cards[id]!.vowTo = [...(s.cards[id]!.vowTo ?? []), r.item.controller];
    }
    for (const id of pending.cards) if (!cards.includes(id) && s.cards[id]!.zone === 'battlefield') sacrifice(ctx, id);
  }
}

/** Choosing what a returning creature attacks is part of resolution, not targeting. */
export function chooseDefender(ctx: Ctx, playerId: PlayerId, defender: PlayerId): void {
  const s = ctx.s, pending = s.pending;
  if (pending.kind !== 'chooseDefender' || pending.player !== playerId || !s.resolving) reject('You have no defending player to choose.');
  if (!pending.defenders.includes(defender) || !s.players[defender] || s.players[defender]!.eliminated || defender === playerId) reject('Choose an opponent still in the game.');
  if (pending.entered) {
    const c = s.cards[pending.card];
    if (c?.zone === 'battlefield' && s.combat) {
      s.combat.attacks.push({ attacker: c.id, defender });
      ctx.ev.push({ type: 'CreatureEnteredAttacking', card: c.id, defender });
    }
    s.pending = { kind: 'priority', player: playerId, passes: 0 };
    continueResolving(ctx);
    return;
  }
  s.resolving.attackingDefender = defender;
  // Retry the paused ReturnToBattlefield effect after this non-target choice.
  s.resolving.next--;
  s.pending = { kind: 'priority', player: playerId, passes: 0 };
  resumeResolving(ctx);
}

/** Carries on resolving after a decision, including when a chooser leaves the game. */
export function resumeResolving(ctx: Ctx): void {
  continueResolving(ctx);
}

/** Answers a surveil: keep the card on top of the library, or put it into the graveyard. */
export function surveil(ctx: Ctx, playerId: PlayerId, toGraveyard: boolean): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'surveil' || pending.player !== playerId || !s.resolving) {
    reject('You are not surveilling right now.');
  }
  const id = s.resolving.surveilQueue.shift()!;
  const scry = !!s.resolving.scrying;
  if (toGraveyard && scry) {
    // Scry: to the bottom of the library (no zone change).
    const library = player(s, playerId).library;
    library.splice(library.indexOf(id), 1);
    library.push(id);
  } else if (toGraveyard) {
    moveCard(ctx, id, 'graveyard');
    // Enlightened Confidant: "If you put a card with mana value less than or equal to the amount of life you gained this turn into your graveyard this way, put that card into your hand."
    const most = s.resolving.surveilReturnAtMost;
    if (most !== undefined && s.cards[id]?.zone === 'graveyard' && objectManaValue(s, s.cards[id]!) <= most) moveCard(ctx, id, 'hand');
    const like = s.resolving.surveilReturnIf;
    if (like && s.cards[id]?.zone === 'graveyard' && matchesObject(s, like, s.cards[id]!, { controller: playerId })) moveCard(ctx, id, 'hand');
  }
  ctx.ev.push({ type: 'Surveiled', player: playerId, card: id, toGraveyard, ...(scry ? { scry } : {}) });
  if (s.resolving.surveilQueue.length === 0) {
    player(s, playerId).scriedOrSurveiledTurn = s.turnNumber;
    ctx.ev.push({ type: 'ScryOrSurveilDone', player: playerId, scry });
  }
  continueResolving(ctx);
}

/** Resolve a private look and optional face-down exile without a public zone-move leak. */
export function exileTop(ctx: Ctx, playerId: PlayerId, exile: boolean): void {
  const s = ctx.s, pending = s.pending, r = s.resolving;
  if (pending.kind !== 'exileTop' || pending.player !== playerId || !r) reject('You have no card to exile.');
  if (exile && player(s, playerId).library[0] === pending.card) {
    const source = sourceOf(r.item);
    const sourceObject = r.item.kind === 'spell' ? (s.cards[source]?.zoneChanges ?? 0) : (r.item.sourceObject ?? 0);
    moveCard(ctx, pending.card, 'exile', { silent: true });
    s.cards[pending.card]!.linkedExile = { source, sourceObject, lookers: [playerId] };
    ctx.ev.push({ type: 'FaceDownExiled', player: playerId, card: pending.card });
  }
  s.pending = { kind: 'priority', player: s.activePlayer, passes: 0 };
  continueResolving(ctx);
}

/** The player instructed to add mana chooses its color while the ability resolves. */
export function chooseMana(ctx: Ctx, playerId: PlayerId, mana: ManaType): void {
  const s = ctx.s, pending = s.pending;
  if (pending.kind !== 'chooseMana' || pending.player !== playerId || !s.resolving || !COLORS.includes(mana as never)) reject('Choose a color of mana for the resolving ability.');
  if (pending.options && !pending.options.includes(mana as never)) reject(`Choose one of: ${pending.options.join(', ')}.`);
  // Culling Ritual: one mana at a time, each of its own chosen type.
  if (pending.each && pending.amount > 1) {
    if (!s.players[pending.recipient]!.eliminated) addMana(ctx, pending.recipient, mana, sourceOf(s.resolving.item));
    s.pending = { ...pending, amount: pending.amount - 1 };
    return;
  }
  if (!s.players[pending.recipient]!.eliminated) for (let i=0; i<pending.amount; i++) addMana(ctx, pending.recipient, mana, sourceOf(s.resolving.item));
  if (pending.opal && !s.players[pending.recipient]!.eliminated) {
    const p = s.players[pending.recipient]!;
    p.opalMana = { ...p.opalMana, [mana]: (p.opalMana?.[mana] ?? 0) + pending.amount };
  }
  s.pending = { kind: 'priority', player: s.activePlayer, passes: 0 };
  continueResolving(ctx);
}

/**
 * Proliferate: the player chooses any number of permanents and/or players that have counters
 * (`rounds` left, this one included). The choice lists the players by id after the permanents.
 */
function queueProliferate(ctx: Ctx, r: Resolving, pid: PlayerId, rounds: number, front = false): void {
  const s = ctx.s;
  const cards = battlefield(s).filter((c) => !c.phasedOut && allCounters(c).length > 0).map((c) => c.id);
  // Players with counters: poison is the only kind players get in this engine.
  const players = alivePlayers(s).filter((p) => (player(s, p).poison ?? 0) > 0);
  const options = [...cards, ...players];
  if (!options.length) return;
  const choice = { player: pid, purpose: 'proliferate' as const, cards: options, min: 0, max: options.length, proliferateRounds: rounds };
  r.choiceQueue = front ? [choice, ...(r.choiceQueue ?? [])] : [...(r.choiceQueue ?? []), choice];
}

function proliferateOnce(ctx: Ctx, r: Resolving, pid: PlayerId, chosen: InstanceId[], rounds: number): void {
  const s = ctx.s;
  for (const id of chosen) {
    // A chosen player gets another counter of each kind they have (poison).
    const chosenPlayer = s.players[id];
    if (chosenPlayer) {
      if (!chosenPlayer.eliminated && (chosenPlayer.poison ?? 0) > 0) givePoison(ctx, id, 1, pid);
      continue;
    }
    const c = s.cards[id];
    if (!c || c.zone !== 'battlefield') continue;
    for (const [kind] of allCounters(c)) addCounters(ctx, id, 1, pid, kind);
    r.proliferated = [...new Set([...(r.proliferated ?? []), id])];
  }
  if (rounds > 1) queueProliferate(ctx, r, pid, rounds - 1, true);
}

/**
 * "Search your library for ...": the searcher chooses from the matching
 * cards (one, or up to `amount`), and may find none (rule 701.19b); the
 * library is shuffled after the choice.
 */
function queueSearch(s: GameState, r: Resolving, searcher: PlayerId, effect: EffectSpec, amount: number, searchTo: 'hand' | 'battlefield' | 'battlefieldTapped' | 'top' | 'graveyard' | 'exileToCastFree'): void {
  const p = s.players[searcher]!;
  // "Search your library and/or graveyard": cards from both are offered.
  const where = effect.alsoGraveyard ? [...p.library, ...p.graveyard] : p.library;
  const source = sourceOf(r.item);
  const cards = where.filter((id) => matchesObject(s, effect.filter, s.cards[id]!, { controller: searcher, ...(source ? { source } : {}) }));
  const max = Math.min(effect.amount === undefined ? 1 : amount, cards.length);
  r.choiceQueue = [...(r.choiceQueue ?? []), { player: searcher, purpose: 'search', cards, min: 0, max, searchTo, ...(effect.differentNames ? { differentNames: true } : {}), ...(effect.shareLandType ? { shareLandType: true } : {}), ...(effect.handOrGraveyard ? { orGraveyard: true } : {}), ...(effect.revealFound ? { revealTaken: true } : {}) }];
}

/** The ChooseCards answer for "enter as a copy": none, or one creature still on the battlefield. */
export function chooseEntryCopy(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s, p = s.pending, item = s.stack.at(-1);
  if (p.kind !== 'chooseCards' || p.purpose !== 'copyOnEntry' || p.player !== playerId) reject('You are not choosing a creature to copy.');
  if (item?.kind !== 'spell' || item.id !== p.item) throw new Error('The entering spell is not on top of the stack.');
  const problem = choiceProblem(s, p, cards);
  if (problem) reject(problem);
  const chosen = cards[0] ? s.cards[cards[0]] : undefined;
  const artifactOk = !!chosen && !!defOf(s, s.cards[item.card]!).entersAsCopyOfArtifact && chosen.zone === 'battlefield' && hasType(s, chosen, 'artifact');
  if (chosen && !artifactOk && !isCreatureOnBattlefield(s, chosen)) reject('Choose a creature (or, for this card, an artifact) still on the battlefield.');
  const copy = chosen ? entryCopyEffect(s, s.cards[item.card]!, { card: chosen.id, object: chosen.zoneChanges ?? 0 }) : undefined;
  item.entryCopy = chosen ? { card: chosen.id, object: chosen.zoneChanges ?? 0, ...(copy ? { copy } : {}) } : null;
  s.pending = { kind: 'priority', player: playerId, passes: 0 };
  resolveTop(ctx);
}

/** The ChooseCards answer for devour: sacrifice the chosen lands; it enters with N times that many +1/+1 counters. */
export function chooseDevour(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s, p = s.pending, item = s.stack.at(-1);
  if (p.kind !== 'chooseCards' || p.purpose !== 'devourOnEntry' || p.player !== playerId) reject('You are not choosing permanents to devour.');
  if (item?.kind !== 'spell' || item.id !== p.item) throw new Error('The entering spell is not on top of the stack.');
  const problem = choiceProblem(s, p, cards);
  if (problem) reject(problem);
  let eaten = 0;
  for (const id of cards) {
    if (s.cards[id]!.zone !== 'battlefield') continue;
    sacrifice(ctx, id);
    eaten++;
  }
  // The entering creature's devour N, or the devour of what it's copying.
  item.entryCounters = eaten * (p.counterCount ?? 1);
  s.pending = { kind: 'priority', player: playerId, passes: 0 };
  resolveTop(ctx);
}

/** Removes every counter from each of these permanents; returns how many were removed. */
function removeAllCounters(ctx: Ctx, cards: readonly InstanceId[]): number {
  let removed = 0;
  for (const id of cards) {
    const c = ctx.s.cards[id];
    if (c?.zone !== 'battlefield') continue;
    for (const [kind, n] of allCounters(c)) removed += removeCounters(ctx, id, kind, n);
  }
  return removed;
}

/** The ChooseCards answer for Sin: remove every counter from the chosen permanents; it enters with twice that many +1/+1 counters. */
export function chooseEntryCounters(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s, p = s.pending, item = s.stack.at(-1);
  if (p.kind !== 'chooseCards' || p.purpose !== 'removeCountersOnEntry' || p.player !== playerId) reject('You are not choosing counters to remove.');
  if (item?.kind !== 'spell' || item.id !== p.item) throw new Error('The entering spell is not on top of the stack.');
  const problem = choiceProblem(s, p, cards);
  if (problem) reject(problem);
  item.entryCounters = removeAllCounters(ctx, cards) * 2;
  s.pending = { kind: 'priority', player: playerId, passes: 0 };
  resolveTop(ctx);
}

/** It enters with the copied creature's copiable values, so its own entry abilities are the copy's (rule 707.5). */
/** The copy effect `c` gets as it enters as a copy of `chosen` (rule 707.5), or nothing if that can't be copied now. */
function entryCopyEffect(s: GameState, c: CardInstance, chosen: { card: InstanceId; object: number }): BattlefieldCopy | undefined {
  const target = s.cards[chosen.card];
  const artifactsToo = !!defOf(s, c).entersAsCopyOfArtifact;
  const artifactOk = !!target && artifactsToo && target.zone === 'battlefield' && hasType(s, target, 'artifact');
  const copiable = artifactOk || isCreatureOnBattlefield(s, target);
  if (!copiable || (target.zoneChanges ?? 0) !== chosen.object) return undefined;
  const original = copiableDefinition(s, target), definition = structuredClone(original);
  definition.id = c.defId;
  // "Except it's an artifact in addition to its other types" (Phyrexian Metamorph): part of the copy.
  if (artifactsToo && !definition.types.includes('artifact')) definition.types = ['artifact', ...definition.types];
  if (artifactsToo) definition.entersAsCopyOfArtifact = true;
  // Mockingbird: "except it's a Bird in addition to its other types and it has flying" (part of the copy, rule 707.9b).
  const except = defOf(s, c).entersAsCopyExcept ?? s.cardDefs[c.defId]?.entersAsCopyExcept;
  if (except?.subtypes) definition.subtypes = [...new Set([...(definition.subtypes ?? []), ...except.subtypes])];
  if (except?.keywords) definition.keywords = [...new Set([...(definition.keywords ?? []), ...except.keywords])];
  delete definition.token;
  // Cursed Mirror: "until end of turn, except it has haste".
  const untilEndOfTurn = !!s.cardDefs[c.defId]?.entersAsCopyUntilEndOfTurn;
  if (untilEndOfTurn) definition.keywords = [...new Set([...(definition.keywords ?? []), 'Haste' as const])];
  const look = copyLook(s, target);
  return { definition, artDefId: look.artDefId, copiedName: original.name, ...(look.printing ? { printing: structuredClone(look.printing) } : {}), ...(untilEndOfTurn ? { untilTurn: s.turnNumber } : {}) };
}

/** What a resolving permanent spell paid, for its "enters with" rules (and those of what it enters as a copy of). */
function entryCast(item: Extract<StackItem, { kind: 'spell' }>): EntryCast {
  return { ...(item.x ? { x: item.x } : {}), manaSpent: item.manaSpent, ...(item.colorsSpent ? { colorsSpent: item.colorsSpent } : {}), ...(item.kicks ? { kicks: item.kicks } : {}), ...(item.sunburst ? { sunburst: true } : {}) };
}

/**
 * Altered Ego, Cursed Mirror, Phyrexian Metamorph: it enters as a copy (rule 707.5), with the copy effect fixed when
 * it was chosen if it was (a spell's `entryCopy`). The copy's own entering rules apply too (rule 614.1c): "enters with"
 * counters, "enters tapped", "enters prepared", a planeswalker's loyalty and a Saga's lore counter. `cast`: what the
 * spell paid when it was cast (X is the spell's X, rule 107.3m); otherwise X and the rest are 0.
 */
function enterAsCopy(ctx: Ctx, c: CardInstance, chosen: { card: InstanceId; object: number; copy?: BattlefieldCopy }, cast?: EntryCast): void {
  const s = ctx.s;
  const copy = chosen.copy ? structuredClone(chosen.copy) : entryCopyEffect(s, c, chosen);
  if (!copy) return;
  c.copy = copy;
  newTimestamp(s);
  ctx.ev.push({ type: 'BecameCopy', card: c.id, copied: chosen.card, name: copy.copiedName });
  const d = copy.definition;
  if (entryCounters(s, d, c.controller)) addCounters(ctx, c.id, entryCounters(s, d, c.controller), undefined, d.entersWithCounterKind);
  applyCastEntryRules(ctx, c, d, cast);
  if (entersTapped(s, c)) c.tapped = true;
  if (d.entersPrepared) becomePrepared(ctx, c.id);
  if (d.loyalty) addCounters(ctx, c.id, d.loyalty, undefined, 'loyalty');
  // "As this Saga enters, add a lore counter" (rule 714.3a): Altered Ego copying Summon: Shiva starts at chapter I.
  if (d.saga) addCounters(ctx, c.id, 1, c.controller, 'lore');
}

/** Copiable values exclude counters and continuous effects (rule 707.2). */
export function canChooseCopy(s: GameState, pending: Extract<GameState['pending'],{kind:'copyCreature'}>): boolean {
  const source=s.cards[pending.source], target=s.cards[pending.target];
  return !!source && source.zone==='battlefield' && !source.phasedOut && (source.zoneChanges??0)===pending.sourceObject && !!target && isCreatureOnBattlefield(s,target) && (target.zoneChanges??0)===pending.targetObject;
}

export function chooseCopy(ctx: Ctx, playerId: PlayerId, accept: boolean): void {
  const s=ctx.s, p=s.pending, r=s.resolving;
  if(p.kind!=='copyCreature' || p.player!==playerId || !r) reject('No copy choice is waiting for you.');
  if(accept) {
    if(!canChooseCopy(s,p)) reject('The creatures are no longer available to copy.');
    becomeCopy(ctx, p, r);
  }
  s.pending={kind:'priority',player:playerId,passes:0};
  continueResolving(ctx);
}

/** The source becomes a copy of the target (CopyCreature), with the effect's exceptions. */
function becomeCopy(ctx: Ctx, p: Extract<GameState['pending'],{kind:'copyCreature'}>, r: Resolving): void {
  const s=ctx.s;
  {
    const source=s.cards[p.source]!, target=s.cards[p.target]!, effect=p.effect;
    const original=copiableDefinition(s,target), definition=structuredClone(original);
    definition.id=source.defId;
    if(effect.copyName) definition.name=effect.copyName;
    delete definition.token;
    definition.keywords=[...new Set([...(definition.keywords??[]),...(effect.copyKeywords??[])])];
    if(effect.copyKeepTrigger && r.item.kind==='ability' && r.item.spec) definition.triggers=[...(definition.triggers??[]),structuredClone(r.item.spec)];
    if(effect.copyAddTriggers) definition.triggers=[...(definition.triggers??[]),...structuredClone(effect.copyAddTriggers)];
    const look=copyLook(s,target);
    source.copy={definition,artDefId:look.artDefId,copiedName:original.name,...(look.printing?{printing:structuredClone(look.printing)}:{}),...(effect.copyUntilEndOfTurn?{untilTurn:s.turnNumber,...(source.copy?{previous:structuredClone(source.copy)}:{})}:{})};
    newTimestamp(s);
    ctx.ev.push({type:'BecameCopy',card:source.id,copied:target.id,name:original.name});
    if(effect.copyBuffBoth) for(const id of new Set([source.id,target.id])) {
      addTemporaryEffect(s, {source:source.id,affected:id,power:effect.power??0,toughness:effect.toughness??0,keywords:effect.keywords??[],flags:effect.flags??[]});
    }
  }
}

/** A token that's a copy of `original`; copy effects and their exceptions are themselves copiable (rule 707.2). */
/** Quina, Qu Gourmet: "If one or more tokens would be created under your control, those tokens plus a 1/1 green Frog are created instead": one Frog per Quina, per creation. */
function quinaFrogs(ctx: Ctx, controller: PlayerId, r?: Resolving): void {
  const s = ctx.s;
  const quinas = battlefield(s).filter((c) => c.controller === controller && !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.extraFrogOnTokens)).length;
  for (let i = 0; i < quinas; i++) {
    const frog = createToken(ctx, 'frog-token', controller);
    r?.createdTokens.push(frog);
  }
}

function createTokenCopy(ctx: Ctx, original: InstanceId, controller: PlayerId, equipCostsLess?: number, legendary?: boolean, except?: (d: CardDefinition) => void): InstanceId {
  const c = ctx.s.cards[original]!, definition = structuredClone(copiableDefinition(ctx.s, c));
  except?.(definition);
  // Firion: "except it has 'This Equipment's equip abilities cost {2} less to activate.'"
  if (equipCostsLess) definition.equipCostsLess = (definition.equipCostsLess ?? 0) + equipCostsLess;
  // Adagia: "except it's legendary".
  if (legendary) definition.supertypes = [...new Set([...(definition.supertypes ?? []), 'Legendary' as const])];
  const look = copyLook(ctx.s, c);
  return createToken(ctx, look.defId, controller, { definition, artDefId: look.artDefId, copiedName: definition.name, ...(look.printing ? { printing: look.printing } : {}) });
}

/** Espers to Magicite: a token copy of a card, "except it's an artifact and it loses all other card types" (and the subtypes that go with them). */
function createArtifactCopy(ctx: Ctx, id: InstanceId, controller: PlayerId): void {
  const original = ctx.s.cards[id]!;
  const def = ctx.s.cardDefs[original.defId]!;
  const definition = structuredClone(def);
  definition.types = ['artifact'];
  const artifactSubtypes = (def.subtypes ?? []).filter((t) => ARTIFACT_SUBTYPES.has(t));
  if (artifactSubtypes.length) definition.subtypes = artifactSubtypes;
  else delete definition.subtypes;
  delete definition.power;
  delete definition.toughness;
  const printing = original.printing ?? def.printing;
  createToken(ctx, original.defId, controller, { definition, artDefId: original.defId, copiedName: def.name, ...(printing ? { printing } : {}) });
}

/**
 * Myriad: asks about the next opponent ("No token", "Attack the player", or one of their planeswalkers), or, with
 * everyone asked, creates the chosen tokens together.
 */
function askMyriad(ctx: Ctx, r: Resolving, controller: PlayerId, source: InstanceId): void {
  const s = ctx.s, m = r.myriad!;
  for (let opponent = m.opponents.shift(); opponent !== undefined; opponent = m.opponents.shift()) {
    if (s.players[opponent]!.eliminated) continue;
    const planeswalkers = battlefield(s).filter((c) => c.controller === opponent && !c.phasedOut && defOf(s, c).types.includes('planeswalker'));
    const names = planeswalkers.map((c) => defOf(s, c).name);
    const options = ['No token', 'Attack the player', ...names.map((n, i) => `Attack ${n}${names.indexOf(n) === i ? '' : ` (${i + 1})`}`)];
    s.pending = { kind: 'chooseOption', player: controller, card: source, options, resume: { kind: 'priority', player: controller, passes: 0 }, forResolution: 'myriad', myriad: { opponent, planeswalkers: planeswalkers.map((c) => c.id) } };
    return;
  }
  delete r.myriad;
  const c = s.cards[m.creature];
  // Still on the battlefield: its current copiable values. Gone: its last known ones (rule 608.2h).
  const here = !!c && c.zone === 'battlefield' && (c.zoneChanges ?? 0) === m.object;
  const last = r.item.kind === 'ability' ? r.item.lastSourceCopy : undefined;
  if (!s.combat || (!here && !last)) return;
  const made: InstanceId[] = [];
  for (const { defender, planeswalker } of m.chosen) {
    if (s.players[defender]!.eliminated) continue;
    const pw = planeswalker ? s.cards[planeswalker] : undefined;
    const token = here ? createTokenCopy(ctx, m.creature, controller) : createToken(ctx, last!.defId, controller, { definition: structuredClone(last!.definition), artDefId: last!.artDefId, copiedName: last!.definition.name, ...(last!.printing ? { printing: last!.printing } : {}) });
    s.cards[token]!.tapped = true;
    const attacksWalker = pw?.zone === 'battlefield' && pw.controller === defender && !pw.phasedOut;
    s.combat.attacks.push({ attacker: token, defender, ...(attacksWalker ? { planeswalker: pw.id } : {}) });
    ctx.ev.push({ type: 'CreatureEnteredAttacking', card: token, defender });
    r.createdTokens.push(token);
    made.push(token);
  }
  if (made.length === 0) return;
  quinaFrogs(ctx, controller, r);
  // "If one or more tokens are created this way, exile the tokens at end of combat": a delayed triggered ability.
  const leaveCards = made.map((id) => ({ card: id, object: s.cards[id]!.zoneChanges ?? 0 }));
  s.delayedTriggers = [...(s.delayedTriggers ?? []), { source: m.creature, sourceObject: m.object, controller, turn: s.turnNumber, next: true, spec: { when: 'EndCombat', turn: 'Each', effects: [{ effect: 'EndStepLeave', target: 'You', endStepAction: 'exile', leaveCards }] } }];
}

/** The punisher choice's options (Thornplate Intimidator). */
const PUNISHER_SACRIFICE = 'Sacrifice a nonland permanent';
const PUNISHER_DISCARD = 'Discard a card';
function nonlandPermanentsOf(s: GameState, pid: PlayerId): InstanceId[] {
  return battlefield(s).filter((c) => c.controller === pid && !c.phasedOut && !defOf(s, c).types.includes('land')).map((c) => c.id);
}
/** What a player can choose for "loses N life unless they sacrifice a nonland permanent of their choice or discard a card". */
function punisherOptions(s: GameState, pid: PlayerId, life: number): string[] {
  return [
    ...(nonlandPermanentsOf(s, pid).length ? [PUNISHER_SACRIFICE] : []),
    ...(player(s, pid).hand.length ? [PUNISHER_DISCARD] : []),
    `Lose ${life} life`,
  ];
}

/** "This spell can't be countered", or a creature spell of a player with Frenzied Baloth. */
function cantBeCountered(s: GameState, id: InstanceId): boolean {
  const c = s.cards[id]!;
  if (defOf(s, c).cantBeCountered) return true;
  if ((s.stack.find((i) => i.kind === 'spell' && i.card === id) as SpellItem | undefined)?.uncounterable) return true;
  const controller = (s.stack.find((i) => i.kind === 'spell' && i.card === id) as SpellItem | undefined)?.controller ?? c.owner;
  // Veil of Summer: "Spells you control can't be countered this turn."
  if (s.players[controller]?.spellsUncounterableTurn === s.turnNumber) return true;
  if (!defOf(s, c).types.includes('creature')) return false;
  return battlefield(s).some((p) => p.controller === controller && !p.phasedOut && !!defOf(s, p).statics?.some((st) => st.creatureSpellsCantBeCountered));
}

/** Amass: N +1/+1 counters on this Army, which also becomes `type` (rule 701.47a). */
function amassOnto(ctx: Ctx, army: InstanceId, controller: PlayerId, n: number, type?: string): void {
  const c = ctx.s.cards[army];
  if (!c || c.zone !== 'battlefield') return;
  if (n > 0) addCounters(ctx, army, n, controller);
  if (type && !(c.addedSubtypes ?? []).includes(type)) addSubtypes(c, [type], newTimestamp(ctx.s));
}

/**
 * "It becomes a Spirit ... in addition to its other types" (Phantom Train until end of turn, Jenova for good): each
 * subtype with this effect's timestamp (rule 613.7a), so it's ordered with other type-changing effects (layer 4).
 */
function addSubtypes(c: CardInstance, subtypes: string[], at: number, untilEndOfTurn = false): void {
  if (!subtypes.length) return;
  if (untilEndOfTurn) c.turnSubtypes = [...new Set([...(c.turnSubtypes ?? []), ...subtypes])];
  else c.addedSubtypes = [...new Set([...(c.addedSubtypes ?? []), ...subtypes])];
  c.subtypeTimestamps = { ...c.subtypeTimestamps, ...Object.fromEntries(subtypes.map((t) => [t, at])) };
}

/** A player gains control of a permanent (for good). */
function giveControl(ctx: Ctx, id: InstanceId, receiver: PlayerId): void {
  const c = ctx.s.cards[id];
  if (!c || c.zone !== 'battlefield' || c.controller === receiver) return;
  const previous = c.controller;
  c.controller = receiver;
  c.summoningSick = true;
  ctx.ev.push({ type: 'ControlChanged', card: id, controller: receiver, from: previous });
}

/** "Choose a creature type" as a spell resolves: remember it, then go on resolving. */
const COUNT_WORDS = ['No', 'A', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** "A +1/+1 counter", "Two charge counters": an option of "your choice of" counters. */
function counterChoiceLabel(amount: number, counter: AnyCounter = '+1/+1'): string {
  return `${COUNT_WORDS[amount] ?? String(amount)} ${counter} counter${amount === 1 ? '' : 's'}`;
}

export function chooseResolutionOption(ctx: Ctx, playerId: PlayerId, option: string): void {
  const s = ctx.s, pending = s.pending, r = s.resolving;
  if (pending.kind !== 'chooseOption' || !pending.forResolution || pending.player !== playerId || !r) reject('You are not choosing anything right now.');
  if (!pending.options.includes(option)) reject(`Choose one of: ${pending.options.join(', ')}.`);
  if (pending.forResolution === 'vote') {
    r.votes = { ...r.votes, [option]: (r.votes?.[option] ?? 0) + 1 };
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    // The next player votes; once everyone has, the spell goes on resolving.
    const next = r.voteQueue?.shift();
    if (next) {
      s.pending = { ...pending, player: next };
      return;
    }
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'myriad' && pending.myriad && r.myriad) {
    // Myriad: no token for this opponent, one attacking them, or one attacking a planeswalker they control.
    const i = pending.options.indexOf(option);
    const { opponent, planeswalkers } = pending.myriad;
    if (i >= 1) r.myriad.chosen.push({ defender: opponent, ...(i >= 2 && planeswalkers[i - 2] ? { planeswalker: planeswalkers[i - 2]! } : {}) });
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    s.pending = pending.resume;
    askMyriad(ctx, r, playerId, pending.card);
    if (s.pending.kind !== 'chooseOption') continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'topOrBottom') {
    // Run Behind: the owner puts it on top or on the bottom of their library.
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    const id = pending.moving;
    if (id && s.cards[id]?.zone === 'battlefield') {
      moveCard(ctx, id, 'library');
      const lib = player(s, s.cards[id]!.owner).library;
      if (lib.includes(id)) { lib.splice(lib.indexOf(id), 1); if (option === 'Top') lib.unshift(id); else lib.push(id); }
    }
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'counterKind') {
    // Rikku, Nesting Grounds: "move a counter": one of the chosen kind.
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    const from = pending.moving ? s.cards[pending.moving] : undefined;
    const onto = pending.onto ? s.cards[pending.onto] : undefined;
    if (from?.zone === 'battlefield' && onto?.zone === 'battlefield') {
      const moved = removeCounters(ctx, from.id, option as AnyCounter, 1);
      addCounters(ctx, onto.id, moved, r.item.controller, option as AnyCounter);
    }
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'counterChoice') {
    // Inspirit: the chosen counters go on the target (still on the battlefield: nothing has happened since it was checked).
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    const pick = pending.counterChoices?.[pending.options.indexOf(option)];
    const onto = pending.onto ? s.cards[pending.onto] : undefined;
    if (pick && onto?.zone === 'battlefield') {
      const had = countersOf(onto, pick.counter ?? '+1/+1');
      addCounters(ctx, onto.id, pick.amount, r.item.controller, pick.counter);
      if (countersOf(onto, pick.counter ?? '+1/+1') > had) r.countersPut = true;
    }
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'parity') {
    // Zimone's Hypothesis: "Return each creature with power of the chosen quality to its owner's hand. (Zero is even.)"
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    const odd = option === 'Odd';
    for (const c of battlefield(s).filter((x) => !x.phasedOut && isCreatureOnBattlefield(s, x) && (Math.abs(powerOf(s, x)) % 2 === 1) === odd)) moveCard(ctx, c.id, 'hand');
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'pile' && r.piles) {
    // The chosen pile goes into the graveyard; the caster looks at the other.
    const caster = r.item.controller;
    const toGraveyard = option === 'Face-down pile' ? r.piles.down : r.piles.up;
    const other = option === 'Face-down pile' ? r.piles.up : r.piles.down;
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    for (const id of toGraveyard) if (s.cards[id]?.zone === 'exile') moveCard(ctx, id, 'graveyard');
    for (const id of other) if (s.cards[id]?.linkedExile) s.cards[id]!.linkedExile!.lookers = [caster];
    r.piles.other = other.filter((id) => s.cards[id]?.zone === 'exile');
    const spells = r.piles.other.filter((id) => isSpellCard(defOf(s, s.cards[id]!)));
    if (spells.length) r.choiceQueue = [{ player: caster, purpose: 'castOneFree', cards: spells, min: 0, max: 1 }, ...(r.choiceQueue ?? [])];
    else for (const id of r.piles.other) moveCard(ctx, id, 'hand');
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'punisher') {
    // Thornplate Intimidator: sacrifice a nonland permanent, discard a card, or lose the life.
    ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
    const options = punisherOptions(s, playerId, pending.lifeLoss ?? 0);
    if (option === PUNISHER_SACRIFICE && options.includes(option)) {
      r.choiceQueue = [{ player: playerId, purpose: 'sacrifice', cards: nonlandPermanentsOf(s, playerId), min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
    } else if (option === PUNISHER_DISCARD && options.includes(option)) {
      r.choiceQueue = [{ player: playerId, purpose: 'discard', cards: [...player(s, playerId).hand], min: 1, max: 1 }, ...(r.choiceQueue ?? [])];
    } else changeLife(ctx, playerId, -(pending.lifeLoss ?? 0));
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'revealAgain') {
    // Ad Nauseam: repeat it, or stop.
    if (option !== 'Stop') {
      revealTopLoseLife(ctx, playerId, pending.card);
      ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
      if (player(s, playerId).library.length > 0 && !s.players[playerId]!.eliminated && s.players[playerId]!.life > 0) return;
    }
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'exileMore') {
    // Dance with Calamity: exile the top card, or stop; then the free casts if the total is low enough.
    const done = r.exiledAsChosen ?? { cards: [], total: 0, limit: 13 };
    const library = player(s, playerId).library;
    if (option !== 'Stop' && library[0]) {
      const top = library[0];
      moveCard(ctx, top, 'exile');
      done.cards.push(top);
      done.total += objectManaValue(s, s.cards[top]!);
      r.exiledAsChosen = done;
      ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option: `${option} (total mana value ${done.total})` });
      if (library.length > 0) return;
    }
    if (done.total <= done.limit) {
      for (const id of done.cards) {
        const c = s.cards[id]!;
        if (c.zone === 'exile' && isSpellCard(defOf(s, c))) c.castPermission = { player: playerId, turn: s.turnNumber, free: true, ignoreTiming: true, immediate: true };
      }
    }
    s.pending = pending.resume;
    continueResolving(ctx);
    return;
  }
  if (pending.forResolution === 'keyword') r.chosenKeyword = option;
  else if (pending.forResolution === 'cardType') r.chosenCardType = option.toLowerCase() as CardType;
  else r.chosenCreatureType = option;
  ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
  s.pending = pending.resume;
  continueResolving(ctx);
}
