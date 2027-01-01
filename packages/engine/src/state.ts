import type { BattlefieldCopy, EffectSpec, ManaRestriction } from './types.ts';
// Low-level helpers shared by the rules modules. They mutate a working copy
// of the state (`ctx.s`) and record events in order (`ctx.ev`). applyAction
// clones the input first, so callers never see partial mutations.

import { backFaceDefinition, copiableDefinition, copyLook, currentDefinition as defOf, definitionHasSubtype, faceDownCharacteristics, isEveryCreatureType, lostAllAbilitiesAt } from './cardface.ts';
import { allCounters, characteristics, countOf, countersOf, effectLasts, hasFlag, hasKeyword, isModified, KEYWORD_COUNTERS, protectedFrom, protectedFromType, staticAffects, powerOf, subtypesOf, toughnessOf, totalCounters } from './characteristics.ts';
import { matchesObject } from './filters.ts';
import { canReveal, entersTapped, objectManaValue } from './typerules.ts';
import {
  MANA_TYPES,
  type AnyCounter,
  type CardDefId,
  type CardDefinition,
  type CardInstance,
  type CardType,
  type EnteringEvent,
  type GameEvent,
  type DamageSourceSnapshot,
  type GameState,
  type InstanceId,
  type ManaPool,
  type ManaType,
  type PlayerId,
  type PlayerState,
  type Target,
  type TemporaryEffect,
  type ZoneName,
} from './types.ts';

export { hasKeyword } from './characteristics.ts';

export interface Ctx {
  s: GameState;
  ev: GameEvent[];
  /** applyAction can stop to ask a question before the action (Moonlit Meditation's "you may"), then apply it again. */
  ask?: boolean;
  /** The action's `keepMana`: floating mana its player keeps rather than spend on what it pays for (rule 601.2h). */
  keepMana?: Partial<ManaPool>;
  keepManaPlayer?: PlayerId;
  /**
   * Where each separate event begins in `ev` (rule 603.2c): a "one or more" ability triggers once per event, and
   * leaves-the-battlefield abilities look back only to the event their source left in (rule 603.10a). An action
   * starts a new one; so do each step of a resolving spell or ability, each round of state-based actions, each
   * step of the turn and each combat damage step.
   */
  events?: number[];
}

/** Starts a new simultaneous event: what happens from here on is a separate event from what came before. */
export function newEvent(ctx: Ctx): void {
  const at = ctx.ev.length;
  if (ctx.events?.at(-1) !== at) (ctx.events ??= []).push(at);
}

/** Which simultaneous event each of `ctx.ev[offset...]` belongs to (a number that grows with each new event). */
export function eventNumbers(ctx: Ctx, offset: number, length: number): number[] {
  const starts = ctx.events ?? [];
  const out: number[] = [];
  let n = 0;
  for (let i = 0; i < length; i++) {
    while (n < starts.length && starts[n]! <= offset + i) n++;
    out.push(n);
  }
  return out;
}

export class RuleError extends Error {}

/**
 * Moonlit Meditation: a player would create their first tokens this turn and may create copies of an enchanted
 * permanent instead. applyAction catches this, asks the player, and applies the action again with the answer.
 */
/**
 * The Darkness Crystal ("If a nontoken creature an opponent controls would die, instead exile it and you gain 2 life")
 * with another effect that would exile the creature instead: a second Crystal, Hades, a finality counter, unearth,
 * Garruk, Veiled Butcher or a spell's "if it would die this turn, exile it instead". The creature's controller chooses
 * which one applies (rule 616.1). applyAction catches this, asks them, and applies the action again with the answer
 * (`GameState.darknessChoices`).
 */
export class DarknessQuestion extends Error {
  readonly player: PlayerId;
  readonly creature: InstanceId;
  /** The creature's object number as it would die (its zone-change count before this move). */
  readonly object: number;
  /** Each option's Crystal, or null for the other effects (exile it, nothing more). */
  readonly crystals: (InstanceId | null)[];
  readonly options: string[];
  constructor(player: PlayerId, creature: InstanceId, object: number, crystals: (InstanceId | null)[], options: string[]) {
    super('The Darkness Crystal: ask first');
    this.player = player;
    this.creature = creature;
    this.object = object;
    this.crystals = crystals;
    this.options = options;
  }
}

/**
 * Miracle (rule 702.94a): "You may reveal this card from your hand as you draw it if it's the first card you've drawn
 * this turn." applyAction catches this, asks the player, and applies the action again with the answer
 * (`GameState.miracleChoices`).
 */
export class MiracleQuestion extends Error {
  readonly player: PlayerId;
  readonly card: InstanceId;
  /** The drawn card's object number in hand. */
  readonly object: number;
  readonly cost: string;
  readonly options: string[];
  constructor(player: PlayerId, card: InstanceId, object: number, cost: string) {
    super('Miracle: ask first');
    this.player = player;
    this.card = card;
    this.object = object;
    this.cost = cost;
    this.options = [`Reveal it (miracle ${cost})`, 'Don’t reveal it'];
  }
}

/**
 * Dredge (rule 702.52a): "If you would draw a card, you may mill N cards instead. If you do, return this card from
 * your graveyard to your hand." Asked before each draw while the player has a card they could dredge (`dredgeCards`).
 * applyAction catches this, asks the player, and applies the action again with the answer (`GameState.dredgeChoices`).
 */
export class DredgeQuestion extends Error {
  readonly player: PlayerId;
  /** The cards in their graveyard they could dredge. */
  readonly cards: InstanceId[];
  constructor(player: PlayerId, cards: InstanceId[]) {
    super('Dredge: ask first');
    this.player = player;
    this.cards = cards;
  }
}

/** Cards in a player's graveyard they could dredge now (dredge N needs at least N cards in their library, rule 702.52b). */
export function dredgeCards(s: GameState, playerId: PlayerId): InstanceId[] {
  const p = s.players[playerId];
  if (!p || p.eliminated) return [];
  return p.graveyard.filter((id) => {
    const n = defOf(s, s.cards[id]!).dredge;
    return n !== undefined && p.library.length >= n;
  });
}

/** Dredges a card: mills N, then returns it from the graveyard to its owner's hand. */
export function dredge(ctx: Ctx, playerId: PlayerId, card: InstanceId): void {
  const n = defOf(ctx.s, ctx.s.cards[card]!).dredge ?? 0;
  for (const top of ctx.s.players[playerId]!.library.slice(0, n)) moveCard(ctx, top, 'graveyard');
  moveCard(ctx, card, 'hand');
}

/**
 * Whether this draw is replaced by dredging (rule 702.52a), asked once for each card drawn: the player's answer for
 * the replayed action, or a question. Without anyone to ask, they draw.
 */
function dredgeInstead(ctx: Ctx, playerId: PlayerId): boolean {
  const s = ctx.s;
  const able = dredgeCards(s, playerId);
  if (able.length === 0) return false;
  const at = s.dredgeChoices?.findIndex((a) => a.player === playerId) ?? -1;
  if (at < 0) {
    if (ctx.ask) throw new DredgeQuestion(playerId, able);
    return false;
  }
  const chosen = s.dredgeChoices![at]!.card;
  // A new list: the state before the action shares the old one (cloneState copies shallowly).
  s.dredgeChoices = s.dredgeChoices!.filter((_, i) => i !== at);
  if (s.dredgeChoices.length === 0) delete s.dredgeChoices;
  if (chosen === null || !able.includes(chosen)) return false;
  dredge(ctx, playerId, chosen);
  return true;
}

/**
 * Library of Leng: a card an effect makes its owner discard may go on top of their library instead of into their
 * graveyard. applyAction catches this, asks the owner, and applies the action again with the answer (`GameState.lengChoices`).
 */
export class LengQuestion extends Error {
  readonly player: PlayerId;
  readonly card: InstanceId;
  /** The card's object number in hand. */
  readonly object: number;
  readonly options = ['Into your graveyard', 'On top of your library'];
  constructor(player: PlayerId, card: InstanceId, object: number) {
    super('Library of Leng: ask first');
    this.player = player;
    this.card = card;
    this.object = object;
  }
}

/**
 * "As this land enters, you may pay 2 life" (shock lands), "you may reveal a ... card from your hand" (snarls and the
 * reveal lands) or "you may behold a ...": asked as a spell or ability puts the land onto the battlefield (playing it
 * answers with the PlayLand action). applyAction catches this, asks the player it enters under, and applies the action
 * again with the answer (`GameState.landEntryChoices`). The first option pays or reveals; the second doesn't.
 */
export class LandEntryQuestion extends Error {
  readonly player: PlayerId;
  readonly card: InstanceId;
  /** The land's object number before it enters. */
  readonly object: number;
  readonly options: string[];
  constructor(player: PlayerId, card: InstanceId, object: number, options: string[]) {
    super('Land entry: ask first');
    this.player = player;
    this.card = card;
    this.object = object;
    this.options = options;
  }
}

/**
 * Whether the player a land enters under pays or reveals for it ("as this land enters, you may ..."), asked once it
 * matters: undefined when there's no such choice, nothing to pay or reveal with, it enters untapped or tapped anyway,
 * or nobody can be asked (the old rule then applies: snarls reveal when they can, shock lands enter tapped).
 */
function landEntryChoice(ctx: Ctx, c: CardInstance, controller: PlayerId, object: number, putTapped: boolean): boolean | undefined {
  const s = ctx.s;
  const d = defOf(s, c);
  const unless = d.types.includes('land') ? d.entersTappedUnless : undefined;
  if (!unless || !(unless.payLife || unless.revealSubtypes || unless.beholdSubtype) || putTapped || !ctx.ask || !s.players[controller]) return undefined;
  const mine = battlefield(s).filter((x) => x.controller === controller && !x.phasedOut && x.id !== c.id);
  // Wandering Minstrel: it enters untapped anyway. Behold: a permanent of that subtype you control is beheld by itself.
  if (mine.some((x) => !!defOf(s, x).statics?.some((st) => st.yourLandsEnterUntapped))) return undefined;
  if (unless.beholdSubtype && mine.some((x) => definitionHasSubtype(defOf(s, x), unless.beholdSubtype!))) return undefined;
  if (!canReveal(s, c, controller)) return undefined;
  const answer = s.landEntryChoices?.find((a) => a.card === c.id && a.object === object);
  if (answer) {
    s.landEntryChoices = s.landEntryChoices!.filter((a) => a !== answer);
    if (!s.landEntryChoices.length) delete s.landEntryChoices;
    if (answer.accept && unless.payLife) changeLife(ctx, controller, -unless.payLife);
    return answer.accept;
  }
  const options = unless.payLife
    ? [`Pay ${unless.payLife} life`, 'Don’t pay (it enters tapped)']
    : unless.revealSubtypes
    ? [`Reveal ${/^[AEIOU]/.test(unless.revealSubtypes[0]!) ? 'an' : 'a'} ${unless.revealSubtypes.join(' or ')} card`, 'Don’t reveal (it enters tapped)']
    : [`Behold a ${unless.beholdSubtype}`, 'Don’t behold (it enters tapped)'];
  throw new LandEntryQuestion(controller, c.id, object, options);
}

export class FirstTokensQuestion extends Error {
  readonly player: PlayerId;
  readonly auras: InstanceId[];
  readonly options: string[];
  /** The turn the tokens are created in (the action may have begun a new one). */
  readonly turn: number;
  constructor(player: PlayerId, auras: InstanceId[], options: string[], turn: number) {
    super('Moonlit Meditation: ask first');
    this.player = player;
    this.auras = auras;
    this.options = options;
    this.turn = turn;
  }
}

/** Throws a RuleError, which applyAction turns into { ok: false }. */
export function reject(message: string): never {
  throw new RuleError(message);
}

/**
 * Copies everything applyAction may mutate. Card definitions and the format
 * are immutable and shared. Much faster than structuredClone; when you add a
 * nested mutable field to GameState, copy it here too (the "does not mutate
 * its input" test will catch a miss).
 */
export function cloneState(s: GameState): GameState {
  const cards: GameState['cards'] = {};
  for (const id in s.cards) cards[id] = { ...s.cards[id]! };
  const players: GameState['players'] = {};
  for (const id in s.players) {
    const p = s.players[id]!;
    players[id] = {
      ...p,
      library: [...p.library],
      hand: [...p.hand],
      battlefield: [...p.battlefield],
      graveyard: [...p.graveyard],
      exile: [...p.exile],
      command: [...p.command],
      commanderCasts: { ...p.commanderCasts },
      commanderDamage: { ...p.commanderDamage },
      manaPool: { ...p.manaPool },
      ...(p.creatureScryMana ? { creatureScryMana: [...p.creatureScryMana] } : {}),
      equipmentMana: { ...p.equipmentMana },
      noncreatureSpellMana: { ...p.noncreatureSpellMana },
      ...(p.artifactMana ? { artifactMana: { ...p.artifactMana } } : {}),
      ...(p.restrictedMana ? { restrictedMana: structuredClone(p.restrictedMana) } : {}),
    };
  }
  const copyItem = <T extends GameState['stack'][number]>(item: T): T => ({
    ...item,
    targets: item.targets.map((t) => ({ ...t })),
  });
  return {
    ...s,
    cards,
    players,
    turnOrder: [...s.turnOrder],
    stack: s.stack.map(copyItem),
    resolving: s.resolving && {
      ...s.resolving,
      item: copyItem(s.resolving.item),
      ...(s.resolving.previousTarget ? { previousTarget: { ...s.resolving.previousTarget } } : {}),
      createdTokens: [...s.resolving.createdTokens],
      surveilQueue: [...s.resolving.surveilQueue],
    },
    triggerQueue: s.triggerQueue.map((t) => ({ ...t })),
    triggeredThisTurn: [...s.triggeredThisTurn],
    temporaryEffects: s.temporaryEffects.map((e) => ({ ...e })),
    combat: s.combat && {
      ...s.combat,
      ...(s.combat.declaredOpponents ? { declaredOpponents: Object.fromEntries(Object.entries(s.combat.declaredOpponents).map(([pid,ids])=>[pid,[...ids]])) } : {}),
      ...(s.combat.firstStrikeParticipants ? { firstStrikeParticipants: {...s.combat.firstStrikeParticipants} } : {}),
      attacks: s.combat.attacks.map((a) => ({ ...a })),
      blocks: s.combat.blocks.map((b) => ({ ...b })),
      blockersPending: [...s.combat.blockersPending],
    },
    pending: { ...s.pending },
  };
}

/** Assign a timestamp when a permanent enters, an Equipment attaches, or a base-setting effect starts. */
export function newTimestamp(s: GameState): number {
  s.effectTimestamp = (s.effectTimestamp ?? 0) + 1;
  return s.effectTimestamp;
}

/** Starts an "until end of turn" effect with a timestamp (rule 613.7b), so it applies after older effects in its layer. */
export function addTemporaryEffect(s: GameState, effect: TemporaryEffect): void {
  s.temporaryEffects.push({ ...effect, timestamp: effect.timestamp ?? newTimestamp(s) });
}

export function emptyManaPool(): ManaPool {
  const pool = {} as ManaPool;
  for (const t of MANA_TYPES) pool[t] = 0;
  return pool;
}

export function player(s: GameState, id: PlayerId): PlayerState {
  const p = s.players[id];
  if (!p) reject(`Unknown player "${id}".`);
  return p;
}

export function card(s: GameState, id: InstanceId): CardInstance {
  const c = s.cards[id];
  if (!c) reject(`Unknown card "${id}".`);
  return c;
}

export { currentDefinition as defOf } from './cardface.ts';

export function hasType(s: GameState, c: CardInstance, type: CardType): boolean {
  return defOf(s, c).types.includes(type);
}

export function isCreatureOnBattlefield(s: GameState, c: CardInstance | undefined): c is CardInstance {
  return !!c && c.zone === 'battlefield' && !c.phasedOut && hasType(s, c, 'creature');
}

export function alivePlayers(s: GameState): PlayerId[] {
  return s.turnOrder.filter((id) => !s.players[id]!.eliminated);
}

/** The next player after `from` in turn order who is still in the game. */
export function nextAlive(s: GameState, from: PlayerId): PlayerId {
  const n = s.turnOrder.length;
  const start = s.turnOrder.indexOf(from);
  for (let i = 1; i <= n; i++) {
    const id = s.turnOrder[(start + i) % n]!;
    if (!s.players[id]!.eliminated) return id;
  }
  return from;
}

/** Living players in turn order, starting with the active player. */
export function aliveFromActive(s: GameState): PlayerId[] {
  const order = alivePlayers(s);
  // A turn whose active player left goes on (rule 800.4): the next player in turn order comes first.
  const first = s.players[s.activePlayer]?.eliminated ? nextAlive(s, s.activePlayer) : s.activePlayer;
  const i = order.indexOf(first);
  return i < 0 ? order : [...order.slice(i), ...order.slice(0, i)];
}

/** Every permanent on the battlefield, in turn order then entry order. */
/** "You have protection from each of your opponents" (Absolute Virtue). */
export function playerProtectedFromOpponents(s: GameState, pid: PlayerId): boolean {
  return battlefield(s).some((c) => c.controller === pid && !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.controllerProtectedFromOpponents));
}

/** Whether a static rule from any permanent applies to `c` ("doesn't untap", "can't activate its abilities"). */
export function staticRule(s: GameState, c: CardInstance, rule: 'doesntUntap' | 'cantActivateAbilities' | 'mustBeBlocked'): boolean {
  return battlefield(s).some((source) => (defOf(s, source).statics ?? []).some((spec) => spec[rule] && staticAffects(s, source, spec, c)));
}

export function battlefield(s: GameState): CardInstance[] {
  return s.turnOrder.flatMap((pid) => s.players[pid]!.battlefield.map((id) => s.cards[id]!));
}

export function newId(s: GameState, prefix: string): string {
  return `${prefix}${s.nextId++}`;
}

/** The list that holds a card in the given zone. The stack and the void aren't per player. */
function zoneList(s: GameState, owner: PlayerId, zone: ZoneName): InstanceId[] | null {
  if (zone === 'stack' || zone === 'void') return null;
  return player(s, owner)[zone];
}

/**
 * Moves a card between zones. Cards always live in their owner's zones.
 * A card that changes zones becomes a new object, so its per-object state
 * resets. Emits CardMoved unless `silent` is set (draws emit CardDrawn).
 */
export function moveCard(ctx: Ctx, id: InstanceId, to: ZoneName, opts: { silent?: boolean; sacrificed?: boolean; controller?: PlayerId; transformed?: boolean; /** A permanent spell resolving: what it paid, for its "enters with" rules. */ cast?: EntryCast; /** Already decided by `exileInstead` (putIntoGraveyard): null if nothing replaces the move. */ instead?: ExileInstead | null; /** Put onto the battlefield tapped by the effect: a land's "you may pay or reveal to enter untapped" isn't asked. */ putTapped?: boolean; /** Played as a land: PlayLand's `reveal` answers its "as this land enters" choice. */ landPlay?: boolean } = {}): void {
  const s = ctx.s;
  const c = card(s, id);
  const from = c.zone;
  // "As this land enters, you may pay 2 life / reveal / behold" (rule 614.12): chosen by the player it enters under.
  const entryReveal = to === 'battlefield' && from !== 'battlefield' && !opts.landPlay ? landEntryChoice(ctx, c, opts.controller ?? c.owner, c.zoneChanges ?? 0, !!opts.putTapped) : undefined;
  // Its definition as it left, when that differs from the card's: a copy, transformed, or with other subtypes (a Food
  // because of Ygra or Sugar-Coat, a Mutation's Insect), for "whenever a Food is put into a graveyard" and look-back triggers.
  const current = from === 'battlefield' ? defOf(s, c) : undefined;
  const printedSubtypes = s.cardDefs[c.defId]?.subtypes ?? [];
  const lastDefinition = current && (c.copy || c.transformed || c.addedSubtypes || c.subtypesWhileCounter || (current.subtypes ?? []).length !== printedSubtypes.length || (current.subtypes ?? []).some((t) => !printedSubtypes.includes(t))) ? current : undefined;
  // Myriad: the tokens copy the creature as it last existed on the battlefield (rule 608.2h), so its copiable values
  // are kept for its triggers waiting to resolve.
  const object = c.zoneChanges ?? 0;
  const lastCopy = from === 'battlefield' && [...s.stack, ...s.triggerQueue, ...(s.resolving ? [s.resolving.item] : [])].some((i) => 'source' in i && i.source === id && (i.sourceObject ?? 0) === object && !!i.spec?.effects.some(wantsLastSourceCopy))
    ? { definition: structuredClone(copiableDefinition(s, c)), ...copyLook(s, c) }
    : undefined;
  const lastTypes = from === 'battlefield' ? [...defOf(s, c).types] : undefined;
  const lastPower = from === 'battlefield' && lastTypes?.includes('creature') ? powerOf(s, c) : undefined;
  const lastToughness = from === 'battlefield' && lastTypes?.includes('creature') ? toughnessOf(s, c) : undefined;
  // Hateful Eidolon: the controllers of the Auras on it as it left.
  if (from === 'battlefield') {
    const auras = Object.values(s.cards).filter((x) => x.zone === 'battlefield' && x.attachedTo === id && !x.phasedOut && !!defOf(s, x).subtypes?.includes('Aura')).map((x) => x.controller);
    if (auras.length) c.lastAurasBy = auras; else delete c.lastAurasBy;
  }
  const wasModified = from === 'battlefield' && to === 'graveyard' && !!lastTypes?.includes('creature') && isModified(s, c);
  // A copy of a spell ceases to exist when it leaves the stack (rule 707.10a).
  // A copy of a permanent spell becomes a token as it resolves (rule 707.10a, 111.12).
  let sparksCopy: BattlefieldCopy | undefined;
  if (c.spellCopy && from === 'stack' && to === 'battlefield') {
    delete c.spellCopy;
    c.isToken = true;
    // Choreographed Sparks: "The copy gains haste and 'At the beginning of the end step, sacrifice this token.'" The
    // token keeps the spell's copiable values; haste and the trigger are an effect of the resolved spell that carries
    // over to the permanent (rule 400.7a), so something copying the token doesn't get them (added below).
    if (c.copyHasteSacrifice) {
      delete c.copyHasteSacrifice;
      const definition = structuredClone(copiableDefinition(s, c));
      const look = copyLook(s, c);
      sparksCopy = { definition, artDefId: look.artDefId, copiedName: definition.name, ...(look.printing ? { printing: look.printing } : {}) };
    }
  } else if (c.spellCopy && from === 'stack' && to !== 'stack') {
    to = 'void';
    opts = { ...opts, silent: true };
  }
  // "Exile it instead" (Hades, unearth, a finality counter, the Darkness Crystal): one applies, chosen by the affected
  // permanent's controller when there's a real difference (rule 616.1), before anything counts it as going to a graveyard.
  const instead = opts.instead !== undefined ? opts.instead : exileInstead(ctx, c, to);
  const darkness = instead?.crystal ? s.cards[instead.crystal] : undefined;
  if (instead) to = 'exile';
  // "Cards put into a graveyard from a library this turn" (milled, surveiled, discarded from the top...).
  if (from === 'library' && to === 'graveyard' && s.players[c.owner]) {
    const p = s.players[c.owner]!;
    p.libraryToGraveyard = { turn: s.turnNumber, count: (p.libraryToGraveyard?.turn === s.turnNumber ? p.libraryToGraveyard.count : 0) + 1 };
  }
  delete c.graveyardCastTurn;
  delete c.entryReveal;
  if (entryReveal !== undefined) c.entryReveal = entryReveal;
  delete c.flashbackTurn;
  delete c.lostAbilitiesTurn;
  delete c.lostAbilitiesUntilTurnOf;
  delete c.lostAbilitiesTimestamp;
  delete c.keywordCounterTimestamps;
  delete c.exhausted;
  delete c.dealtCombatDamage;
  delete c.activatedTurns;
  // A double-faced card is front face up everywhere but where it was transformed (rule 712.14).
  delete c.transformed;
  c.zoneChanges = (c.zoneChanges ?? 0) + 1;
  if (c.phasedOut) phaseIn(ctx, c, true);
  const fromList = zoneList(s, c.owner, from);
  if (fromList) {
    const i = fromList.indexOf(id);
    if (i >= 0) fromList.splice(i, 1);
  }
  const toList = zoneList(s, c.owner, to);
  if (toList) toList.push(id);
  // A face-down card moving to the stack or battlefield stays secret; anywhere else it's turned face up (rule 708.9).
  const stillFaceDown = !!c.faceDown && (to === 'stack' || to === 'battlefield');
  if (c.faceDown && !stillFaceDown) {
    delete c.faceDown;
    delete c.manifested;
    delete c.faceDownWard;
  }
  const visibleTo = c.linkedExile && (to === 'hand' || to === 'library') ? [...new Set([...c.linkedExile.lookers, c.owner])] : undefined;
  const controller = c.controller;
  const equippedBy = from === 'battlefield' ? battlefield(s).filter((e) => e.attachedTo === id).map((e) => e.id) : [];
  const lastCounters = from === 'battlefield' ? Object.fromEntries(allCounters(c)) : undefined;
  if (from === 'battlefield') {
    for (const item of [...s.stack, ...s.triggerQueue, ...(s.resolving ? [s.resolving.item] : [])]) {
      if ('rule' in item && item.rule === 'monarch' && item.subject === id && item.subjectObject === c.zoneChanges! - 1) item.subjectController = controller;
      if ('source' in item && item.source === id && (item.sourceObject ?? 0) === c.zoneChanges! - 1) {
        item.lastSourceCounterKinds = allCounters(c).length;
        // Gift on a permanent: who the gift was promised to, for its "when it enters" trigger (rule 603.10).
        if (c.giftTo) item.lastSourceGiftTo = c.giftTo;
        if (lastCopy && item.spec?.effects.some(wantsLastSourceCopy)) item.lastSourceCopy = lastCopy;
      }
    }
  }
  const lastKeywords = from === 'battlefield' ? [...characteristics(s, c).keywords] : undefined;
  // A melded permanent is two cards: both go where it goes (rule 712.4c).
  const meldedWith = from === 'battlefield' ? c.meldedWith : undefined;
  delete c.meldedWith;
  if (from === 'graveyard') {
    const owner = player(s, c.owner);
    owner.cardLeftGraveyardTurn = s.turnNumber;
    owner.cardsLeftGraveyard = { turn: s.turnNumber, count: (owner.cardsLeftGraveyard?.turn === s.turnNumber ? owner.cardsLeftGraveyard.count : 0) + 1 };
  }
  if (s.triggeredThisTurn.length > 0) {
    // A new object: its once-each-turn abilities can trigger again.
    s.triggeredThisTurn = s.triggeredThisTurn.filter((key) => !key.startsWith(`${id}#`));
  }
  if (from === 'battlefield' && !c.isToken && lastTypes?.includes('creature') && c.enteredTurn === s.turnNumber) s.enteredAndLeftThisTurn = { ...s.enteredAndLeftThisTurn, [c.controller]: (s.enteredAndLeftThisTurn?.[c.controller] ?? 0) + 1 };
  if (to === 'exile' && from !== 'exile' && !c.isToken) s.cardsExiledThisTurn = (s.cardsExiledThisTurn ?? 0) + 1;
  // Vren, the Relentless: creatures exiled from the battlefield this turn (tokens too), by who controlled them.
  if (from === 'battlefield' && to === 'exile' && lastTypes?.includes('creature')) s.creaturesExiledThisTurn = { ...s.creaturesExiledThisTurn, [controller]: (s.creaturesExiledThisTurn?.[controller] ?? 0) + 1 };
  if (from === 'battlefield' && to === 'graveyard') s.permanentsToGraveyardThisTurn = (s.permanentsToGraveyardThisTurn ?? 0) + 1;
  if (from === 'battlefield' && to === 'graveyard' && lastTypes?.includes('creature')) {
    s.creaturesDiedThisTurn += 1;
    s.creatureDeathsByController = { ...s.creatureDeathsByController, [c.controller]: (s.creatureDeathsByController?.[c.controller] ?? 0) + 1 };
    if (wasModified) player(s, c.controller).modifiedCreatureDiedTurn = s.turnNumber;
  }
  c.zone = to;
  if (to === 'graveyard') c.graveyardArrival = { turn: s.turnNumber, from };
  else delete c.graveyardArrival;
  c.tapped = false;
  c.summoningSick = false;
  c.damage = 0;
  c.deathtouched = false;
  c.controller = to === 'battlefield' ? (opts.controller ?? c.owner) : c.owner;
  if (from === 'battlefield') { if (lastDefinition) c.lastDefinition=lastDefinition; else delete c.lastDefinition; }
  if (to === 'battlefield') delete c.lastDefinition;
  delete c.copy;
  if (sparksCopy) c.copy = sparksCopy;
  // ... for as long as it's on the battlefield, under anyone's control, and the trigger at every end step (a copy that
  // resolves during an end step waits for the next one).
  if (sparksCopy && to === 'battlefield') {
    addTemporaryEffect(s, { source: id, affected: id, keywords: ['Haste'], indefinite: true,
      trigger: { when: 'EndStep', turn: 'Each', effects: [{ effect: 'Sacrifice', target: 'You', amount: 1, filter: { self: true }, noChoice: true }] } });
  }
  delete c.counters;
  delete c.namedCounters;
  delete c.vowTo;
  delete c.monstrous;
  delete c.extraCountersOnEnter;
  delete c.hasteOnEnter;
  delete c.xPaid;
  delete c.lostAbilities;
  delete c.manaSpentToCast;
  delete c.colorsSpentToCast;
  delete c.kicksPaid;
  delete c.offspringPaid;
  delete c.giftTo;
  delete c.targetedThisTurn;
  delete c.returnFromExileCounters;
  delete c.returnFromExileCounterKind;
  delete c.revealedInHand;
  delete c.foretoldTurn;
  delete c.suspended;
  delete c.linkedExile;
  delete c.exiledWith;
  delete c.crewed;
  delete c.crewedTimestamp;
  // A new object (rule 400.7): "becomes a creature" doesn't follow it.
  delete c.animated;
  delete c.addedSubtypes;
  delete c.subtypesWhileCounter;
  delete c.subtypeTimestamps;
  delete c.goadedForever;
  delete c.goadedUntil;
  delete c.animatedBy;
  delete c.enchantsReturned;
  // Bestow: only an Aura spell's move onto the battlefield keeps it.
  if (!(from === 'stack' && to === 'battlefield')) delete c.bestowed;
  if (from === 'battlefield' && c.prepared) unprepare(ctx, id);
  delete c.turnSubtypes;
  delete c.linkedCreature;
  delete c.rival;
  delete c.attachedTo;
  delete c.attachedTimestamp;
  delete c.unattachAtEndStep;
  delete c.exiledUntilLeaves;
  delete c.exiledUntilOpponentMonarch;
  delete c.playableFromExile;
  delete c.castFromGraveyard;
  delete c.countersTurn;
  delete c.castPermission;
  delete c.unearthed;
  delete c.returnToHandAtEndStep;
  delete c.returnFromExileAtEndStep;
  delete c.warped;
  delete c.warpExiledTurn;
  if (to !== 'graveyard') delete c.milledBy;
  delete c.rebounding;
  delete c.adventureSpell;
  delete c.adventurer;
  delete c.adventureGraveyard;
  if (to === 'battlefield') {
    delete c.blitzed;
    delete c.evoked;
  }
  // Serra Paragon's rider lasts while it's a permanent, and until its leave trigger has looked at it.
  if (from === 'graveyard' || from === 'exile' || from === 'hand' || from === 'library') delete c.paragonRider;
  // Echo: due at its controller's next upkeep.
  if (to === 'battlefield' && s.cardDefs[c.defId]?.echo) c.echoDue = true;
  else if (from === 'battlefield') delete c.echoDue;
  if (from === 'battlefield') delete c.classLevel;
  if (from === 'battlefield') { delete c.sacrificeAtEndStep; delete c.sacrificeAtEndStepOf; delete c.sacrificeAfterTurn; delete c.destroyAtEndStepIfAttacked; }
  if (from === 'battlefield') { delete c.removeCountersAtEndStep; }
  if (from === 'battlefield') { c.lastPower = lastPower; c.lastToughness = lastToughness; }
  else { delete c.lastPower; delete c.lastToughness; }
  // What it was like as it left, for abilities that look back (rule 608.2h). Kept until it enters again.
  if (from === 'battlefield') {
    c.lastCounters = lastCounters;
    c.lastKeywords = lastKeywords;
    c.lastEquippedBy = equippedBy;
  } else if (to === 'battlefield') {
    delete c.lastCounters;
    delete c.lastKeywords;
    delete c.lastEquippedBy;
  }
  delete c.commanderStays;
  delete c.controlWhile;
  if (!opts.silent) {
    ctx.ev.push({
      type: 'CardMoved',
      ...(visibleTo ? { visibleTo } : {}),
      ...(stillFaceDown ? { faceDown: faceDownCharacteristics(c).id } : {}),
      card: id,
      defId: c.defId,
      owner: c.owner,
      ...(from === 'battlefield' ? { controller, lastTypes } : {}),
      ...(equippedBy.length > 0 ? { equippedBy } : {}),
      ...(opts.sacrificed ? { sacrificed: true } : {}),
      from,
      to,
    });
  }
  if (darkness) {
    c.exiledWith = { source: darkness.id, sourceObject: darkness.zoneChanges ?? 0 };
    const gain = defOf(s, darkness).statics!.find((st) => st.exileOpponentCreaturesThatDie)!.exileOpponentCreaturesThatDie!.gainLife;
    changeLife(ctx, darkness.controller, gain);
  }
  if (from === 'battlefield' && c.leavesDealsManaValueDamage) {
    // Terminal Velocity: "When this permanent leaves the battlefield, it deals damage equal to its mana value to each creature."
    delete c.leavesDealsManaValueDamage;
    const mv = objectManaValue(s, c);
    s.triggerQueue.push({ source: id, ability: -1, controller, sourceZone: to, sourceObject: c.zoneChanges ?? 0, spec: { when: 'LeavesBattlefield', effects: [{ effect: 'DealDamage', amount: mv, target: 'AllPermanents', filter: { types: ['creature'] } }] } });
  }
  if (from === 'battlefield') {
    leftBattlefield(ctx, id);
    if (s.players[controller]) s.players[controller]!.permanentLeftTurn = s.turnNumber;
    // Void: "a nonland permanent left the battlefield this turn".
    if (!lastTypes?.includes('land')) s.voidTurn = s.turnNumber;
  }
  if (meldedWith && s.cards[meldedWith]?.zone === 'void') moveCard(ctx, meldedWith, to === 'battlefield' || to === 'void' ? 'exile' : to, { silent: !!opts.silent });
  // A double-faced card put onto the battlefield transformed enters back face up (rule 712.14a),
  // so its back face's "as this enters" rules apply (a Saga back face gets its lore counter).
  if (to === 'battlefield' && opts.transformed && s.cardDefs[c.defId]!.backFace) c.transformed = true;
  // "Enters with N +1/+1 counters on it" (rule 614.1c).
  const d = c.faceDown && to === 'battlefield' ? faceDownCharacteristics(c) : c.transformed ? backFaceDefinition(s.cardDefs[c.defId]!) : s.cardDefs[c.defId]!;
  // A new timestamp in its new zone (rule 613.7d): Anger's "as long as this card is in your graveyard" dates from then.
  c.enteredTimestamp = newTimestamp(s);
  if (to === 'battlefield') c.enteredTurn = s.turnNumber;
  // "This creature enters prepared."
  if (to === 'battlefield' && !c.faceDown && d.entersPrepared) becomePrepared(ctx, id);
  if (to === 'battlefield' && entryCounters(s, d, c.controller)) addCounters(ctx, id, entryCounters(s, d, c.controller), undefined, d.entersWithCounterKind);
  // The ones that depend on how it was cast, cast or not (Slumbering Trudge reanimated: three stun counters).
  if (to === 'battlefield') applyCastEntryRules(ctx, c, d, opts.cast, opts.controller);
  // A planeswalker enters with its loyalty (rule 306.5b).
  if (to === 'battlefield' && d.loyalty) addCounters(ctx, id, d.loyalty, undefined, 'loyalty');
  if (from === 'battlefield') delete c.loyaltyActivatedTurn;
  // "As this Saga enters, add a lore counter" (rule 714.3a).
  if (to === 'battlefield' && d.saga) addCounters(ctx, id, 1, c.controller, 'lore');
  // Tromell: "each other nontoken creature you control enters with an additional +1/+1 counter".
  if (to === 'battlefield') {
    for (const source of battlefield(s)) {
      if (source.id === id) continue;
      for (const spec of defOf(s, source).statics ?? []) {
        if (spec.entersWithExtraCounters && staticAffects(s, source, spec, c)) addCounters(ctx, id, spec.entersWithExtraCounters);
        if (spec.entersWithExtraCountersFromCount && staticAffects(s, source, spec, c)) addCounters(ctx, id, countOf(s, spec.entersWithExtraCountersFromCount, source.controller, source.id));
      }
    }
    if (d.types.includes('land')) landEntered(s, c.controller);
    if (d.types.includes('creature')) creatureEntered(s, c.controller);
    if (d.types.includes('artifact') && s.players[c.controller]) s.players[c.controller]!.artifactEnteredTurn = s.turnNumber;
    subtypesEntered(s, c.controller, d);
    queueEntryChoices(ctx, id);
  }
}

/**
 * "As this enters" choices (rule 614.1c) for a permanent put onto the battlefield while a spell or ability resolves
 * (returned from a graveyard, a token copy): Altered Ego's "you may have it enter as a copy of a creature", devour,
 * and Sin's "remove all counters from any number of artifacts, creatures, and enchantments". They're asked before that
 * spell or ability goes on, and its entering triggers abilities only once they're made (EnteredWithChoice), so those
 * see what it entered as. Cast, it chooses as the spell resolves instead.
 */
function queueEntryChoices(ctx: Ctx, id: InstanceId): void {
  const s = ctx.s, r = s.resolving, c = s.cards[id];
  if (!r || !c || c.zone !== 'battlefield') return;
  const choices = entryChoices(s, c, true);
  if (choices.length === 0) return;
  // Hold back its entering until the last choice is made.
  const event = ctx.ev.findLast((e): e is EnteringEvent => (e.type === 'CardMoved' && e.card === id && e.to === 'battlefield') || (e.type === 'TokenCreated' && e.card === id));
  if (event) {
    choices[choices.length - 1]!.heldEntry = structuredClone(event);
    event.entryChoicePending = true;
  }
  r.choiceQueue = [...choices, ...(r.choiceQueue ?? [])];
}

type EntryChoice = NonNullable<NonNullable<GameState['resolving']>['choiceQueue']>[number];

/** The "as this enters" choices for `c` as it is now; `withCopy`: also "you may have it enter as a copy". */
function entryChoices(s: GameState, c: CardInstance, withCopy: boolean): EntryChoice[] {
  const d = defOf(s, c);
  if (!(withCopy && d.entersAsCopy) && !d.devour && !d.devourLand && !d.entersRemovingCounters) return [];
  const others = battlefield(s).filter((x) => x.id !== c.id && !x.phasedOut);
  const enteringCard = { card: c.id, object: c.zoneChanges ?? 0 };
  const choices: EntryChoice[] = [];
  if (withCopy && d.entersAsCopy) {
    // Phyrexian Metamorph: "an artifact or creature".
    // Mockingbird: "with mana value less than or equal to the amount of mana spent to cast this creature" (none, when it wasn't cast).
    const options = others.filter((x) => (isCreatureOnBattlefield(s, x) || (!!d.entersAsCopyOfArtifact && hasType(s, x, 'artifact'))) && (!d.entersAsCopyManaValueAtMostSpent || objectManaValue(s, x) <= 0)).map((x) => x.id);
    if (options.length) choices.push({ player: c.controller, purpose: 'copyOnEntry', cards: options, min: 0, max: 1, enteringCard });
  }
  if (d.devour || d.devourLand) {
    // Devour: your creatures. Devour land: your lands.
    const kind = d.devourLand ? 'land' : 'creature';
    const options = others.filter((x) => x.controller === c.controller && hasType(s, x, kind)).map((x) => x.id);
    if (options.length) choices.push({ player: c.controller, purpose: 'devourOnEntry', cards: options, min: 0, max: options.length, counterCount: d.devourLand ?? d.devour ?? 1, enteringCard });
  }
  if (d.entersRemovingCounters) {
    const options = others.filter((x) => totalCounters(x) > 0 && (['artifact', 'creature', 'enchantment'] as const).some((t) => hasType(s, x, t))).map((x) => x.id);
    if (options.length) choices.push({ player: c.controller, purpose: 'removeCountersOnEntry', cards: options, min: 0, max: options.length, enteringCard });
  }
  return choices;
}

/**
 * After it has become a copy as it entered: the copy's own "as this enters" choices (rule 707.5), so an Altered Ego
 * that copied Mycoloth devours. They come next, and its entering stays held until they're made. False if there are none.
 */
export function queueCopiedEntryChoices(ctx: Ctx, c: CardInstance, copyChoice: { heldEntry?: EnteringEvent }): boolean {
  const r = ctx.s.resolving;
  if (!r) return false;
  const choices = entryChoices(ctx.s, c, false);
  if (choices.length === 0) return false;
  if (copyChoice.heldEntry) choices[choices.length - 1]!.heldEntry = copyChoice.heldEntry;
  r.choiceQueue = [...choices, ...(r.choiceQueue ?? [])];
  return true;
}

/** An entering held for its "as this enters" choices (queueEntryChoices) can trigger abilities now. */
export function releaseEntry(ctx: Ctx, choice: { heldEntry?: EnteringEvent }): void {
  if (!choice.heldEntry) return;
  newEvent(ctx);
  ctx.ev.push({ type: 'EnteredWithChoice', event: choice.heldEntry });
}

/**
 * Phases a permanent out (rule 702.26): it leaves its owner's battlefield
 * list but keeps its state, and so does everything attached to it. `host`:
 * it phases out indirectly, with the permanent it's attached to.
 */
export function phaseOut(ctx: Ctx, id: InstanceId, host?: InstanceId): void {
  const s = ctx.s;
  const c = card(s, id);
  if (c.zone !== 'battlefield' || c.phasedOut) return;
  // It's treated as though it doesn't exist: it's removed from combat (rules 702.26b, 506.4).
  removeFromCombat(s, id);
  const p = player(s, c.owner);
  p.battlefield.splice(p.battlefield.indexOf(id), 1);
  p.phasedOut = [...(p.phasedOut ?? []), id];
  c.phasedOut = true;
  if (host) c.phasedOutWith = host;
  else delete c.phasedOutWith;
  // "For as long as you control [it]" effects can no longer see it, so they end (rule 702.26f).
  if (s.temporaryEffects.some((e) => e.source === id && e.whileControlledBy)) s.temporaryEffects = s.temporaryEffects.filter((e) => !(e.source === id && e.whileControlledBy));
  ctx.ev.push({ type: 'PhasedOut', card: id });
  // "Indirectly": Auras, Equipment and Fortifications attached to it phase out with it (rule 702.26g).
  for (const other of battlefield(s)) if (other.attachedTo === id) phaseOut(ctx, other.id, id);
}

/**
 * Several permanents phasing out at once (Clever Concealment, Teferi's Reproach). One attached to another of them
 * would phase out directly and indirectly at once, so it phases out indirectly, with its host (rule 702.26h).
 */
export function phaseOutAll(ctx: Ctx, ids: readonly InstanceId[]): void {
  const set = new Set(ids);
  const onAnother = (id: InstanceId) => set.has(ctx.s.cards[id]?.attachedTo ?? '');
  for (const id of [...ids.filter((id) => !onAnother(id)), ...ids.filter(onAnother)]) phaseOut(ctx, id);
}

/**
 * Phases a permanent back in, as it was, and with it what phased out indirectly with it (rule 702.26g). `silent`
 * when it's about to move anyway.
 */
export function phaseIn(ctx: Ctx, c: CardInstance, silent = false): void {
  if (!c.phasedOut) return;
  const p = player(ctx.s, c.owner);
  p.phasedOut = (p.phasedOut ?? []).filter((x) => x !== c.id);
  if (p.phasedOut.length === 0) delete p.phasedOut;
  delete c.phasedOut;
  delete c.phasedOutWith;
  p.battlefield.push(c.id);
  if (!silent) ctx.ev.push({ type: 'PhasedIn', card: c.id });
  for (const pid of ctx.s.turnOrder) {
    for (const id of [...(ctx.s.players[pid]!.phasedOut ?? [])]) if (ctx.s.cards[id]!.phasedOutWith === c.id) phaseIn(ctx, ctx.s.cards[id]!, silent);
  }
}

/**
 * The untap step: permanents that phased out under the active player's control phase in (rules 502.1, 702.26a).
 * Those that phased out indirectly come back only with the permanent they're attached to.
 */
export function phaseInFor(ctx: Ctx, controller: PlayerId): void {
  for (const pid of ctx.s.turnOrder) {
    for (const id of [...(ctx.s.players[pid]!.phasedOut ?? [])]) {
      const c = ctx.s.cards[id]!;
      const host = c.phasedOutWith ? ctx.s.cards[c.phasedOutWith] : undefined;
      if (c.controller === controller && !host?.phasedOut) phaseIn(ctx, c);
    }
  }
}

/** Things that happen the moment a permanent leaves the battlefield. */
function leftBattlefield(ctx: Ctx, id: InstanceId): void {
  const s = ctx.s;
  removeFromCombat(s,id);
  if (s.temporaryEffects.length > 0) s.temporaryEffects = s.temporaryEffects.filter((e) => e.affected !== id);
  // Phased-out Equipment counts too: it isn't in the battlefield list, but it's still attached.
  const phasedOut = s.turnOrder.flatMap((pid) => (s.players[pid]!.phasedOut ?? []).map((x) => s.cards[x]!));
  for (const other of [...battlefield(s), ...phasedOut]) {
    if (other.attachedTo !== id) continue;
    // Equipment stays on the battlefield, unattached (rule 301.5c); a phased-out one phases in unattached.
    delete other.attachedTo;
    ctx.ev.push({ type: 'Attached', equipment: other.id, creature: null });
  }
  // "Exile ... until this leaves the battlefield": the exiled card comes back (rule 610.3).
  for (const pid of s.turnOrder) {
    for (const exiled of [...s.players[pid]!.exile]) {
      const e = s.cards[exiled]!;
      if (e.exiledUntilLeaves !== id) continue;
      if (s.players[e.owner]!.eliminated) continue;
      moveCard(ctx, exiled, 'battlefield');
      e.summoningSick = true;
      if (entersTapped(s, e)) e.tapped = true;
    }
  }
}

export function tap(ctx: Ctx, c: CardInstance): void {
  c.tapped = true;
  ctx.ev.push({ type: 'CardTapped', card: c.id });
}

export function drawCards(ctx: Ctx, playerId: PlayerId, count: number): void {
  const p = player(ctx.s, playerId);
  // Quantum Riddler: "you draw that many cards plus one instead" (each one adds a card).
  if (count > 0) {
    for (const c of battlefield(ctx.s)) {
      if (c.controller !== playerId || c.phasedOut) continue;
      for (const st of defOf(ctx.s, c).statics ?? []) if (st.drawExtraIfHandAtMost !== undefined && p.hand.length <= st.drawExtraIfHandAtMost) count += 1;
    }
  }
  for (let i = 0; i < count; i++) {
    // Dredge: each draw may be replaced, one at a time (rule 121.2).
    if (dredgeInstead(ctx, playerId)) continue;
    const top = p.library[0];
    if (top === undefined) {
      // Laboratory Maniac: "you win the game instead".
      if (battlefield(ctx.s).some((c) => c.controller === playerId && !c.phasedOut && defOf(ctx.s, c).winOnEmptyDraw)) {
        for (const other of ctx.s.turnOrder) if (other !== playerId && !ctx.s.players[other]!.eliminated) ctx.s.players[other]!.lostToEffect = true;
        return;
      }
      // Drawing from an empty library makes the player lose at the next state-based check.
      p.drewFromEmptyLibrary = true;
      return;
    }
    moveCard(ctx, top, 'hand', { silent: true });
    ctx.s.cards[top]!.drawnTurn = ctx.s.turnNumber;
    p.cardsDrawnThisTurn = (p.cardsDrawnThisTurn ?? 0) + 1;
    ctx.ev.push({ type: 'CardDrawn', player: playerId, card: top, defId: ctx.s.cards[top]!.defId, n: p.cardsDrawnThisTurn });
    if (p.cardsDrawnThisTurn === 1) miracleReveal(ctx, playerId, top);
  }
}

/** The miracle cost a card in its owner's hand has: "Each instant and sorcery card in your hand has miracle {2}" (Lorehold). */
export function miracleCostOf(s: GameState, c: CardInstance): string | undefined {
  if (c.zone !== 'hand') return undefined;
  const types = defOf(s, c).types;
  if (!types.includes('instant') && !types.includes('sorcery')) return undefined;
  for (const p of battlefield(s)) {
    if (p.controller !== c.owner || p.phasedOut) continue;
    const cost = defOf(s, p).statics?.find((st) => st.handInstantsAndSorceriesHaveMiracle)?.handInstantsAndSorceriesHaveMiracle;
    if (cost) return cost;
  }
  return undefined;
}

/**
 * Miracle (rule 702.94a): "You may reveal this card from your hand as you draw it if it's the first card you've drawn
 * this turn. When you reveal this card this way, you may cast it by paying [cost] rather than its mana cost."
 * The player chooses as it's drawn; if they reveal it, the card's own trigger waits to go on the stack.
 */
function miracleReveal(ctx: Ctx, playerId: PlayerId, id: InstanceId): void {
  const s = ctx.s, c = s.cards[id]!;
  const cost = c.owner === playerId ? miracleCostOf(s, c) : undefined;
  if (!cost) return;
  const object = c.zoneChanges ?? 0;
  const answer = s.miracleChoices?.find((a) => a.card === id && a.object === object);
  if (answer) {
    s.miracleChoices = s.miracleChoices!.filter((a) => a !== answer);
    if (!s.miracleChoices.length) delete s.miracleChoices;
  } else if (ctx.ask) throw new MiracleQuestion(playerId, id, object, cost);
  // Without anyone to ask, it's revealed: the trigger is optional, so casting it is still the player's choice.
  if (answer && !answer.reveal) return;
  ctx.ev.push({ type: 'CardRevealed', player: playerId, card: id, defId: c.defId });
  s.triggerQueue.push({ source: id, ability: -1, controller: playerId, sourceZone: 'hand', sourceObject: object, subject: id, spec: { when: 'Reflexive', optional: true, effects: [{ effect: 'MiracleCast', target: 'You', castCost: cost }] } });
}

/** "If an opponent lost life this turn" (the Bloomburrow Lizards): an opponent still in the game (rule 800.4a). */
export function opponentLostLifeThisTurn(s: GameState, playerId: PlayerId): boolean {
  return s.turnOrder.some((pid) => pid !== playerId && !s.players[pid]!.eliminated && (s.players[pid]!.lifeLostThisTurn ?? 0) > 0);
}

/** The +1/+1 (or `entersWithCounterKind`) counters a permanent enters with: none if its condition isn't met. */
export function entryCounters(s: GameState, d: CardDefinition, controller: PlayerId): number {
  if (!d.entersWithCounters) return 0;
  if (d.entersWithCountersIf === 'opponentLostLifeThisTurn' && !opponentLostLifeThisTurn(s, controller)) return 0;
  return d.entersWithCounters;
}

export function changeLife(ctx: Ctx, playerId: PlayerId, delta: number): void {
  const p = player(ctx.s, playerId);
  if (delta === 0 || p.eliminated) return;
  // Teferi's Reproach: "their life total can't change".
  if (p.shielded) return;
  // Archfiend of Despair: "Your opponents can't gain life."
  if (delta > 0 && battlefield(ctx.s).some((c) => c.controller !== playerId && !c.phasedOut && defOf(ctx.s, c).statics?.some((st) => st.opponentsCantGainLife))) return;
  // Sunspine Lynx: "Players can't gain life."
  if (delta > 0 && battlefield(ctx.s).some((c) => !c.phasedOut && defOf(ctx.s, c).statics?.some((st) => st.playersCantGainLife && staticAffects(ctx.s, c, st, c)))) return;
  // The Wind Crystal: each one its controller controls doubles life they'd gain (rule 614.1a).
  if (delta > 0) {
    // Pest Rescuer's "+1" goes first, then doubling: the order that gains the most (the player chooses, rule 616.1).
    for (const c of battlefield(ctx.s)) {
      if (c.controller === playerId && !c.phasedOut) for (const st of defOf(ctx.s, c).statics ?? []) delta += st.lifeGainPlus ?? 0;
    }
    for (const c of battlefield(ctx.s)) {
      if (c.controller === playerId && !c.phasedOut && defOf(ctx.s, c).statics?.some((st) => st.doubleLifeGain)) delta *= 2;
    }
  }
  const from = p.life;
  p.life += delta;
  if (delta < 0) p.lifeLostThisTurn = (p.lifeLostThisTurn ?? 0) - delta;
  else p.lifeGainedThisTurn = (p.lifeGainedThisTurn ?? 0) + delta;
  ctx.ev.push({ type: 'LifeChanged', player: playerId, from, to: p.life });
}

/** The "deals that much damage plus N instead" total for damage from `source` to `target`. */
function damagePlusFor(s: GameState, source: CardInstance, target: Target, combat: boolean): number {
  const victim = target.kind === 'player' ? target.player : target.kind === 'card' && s.cards[target.card]?.zone === 'battlefield' ? s.cards[target.card]!.controller : undefined;
  if (!victim) return 0;
  let plus = 0;
  for (const c of battlefield(s)) {
    if (c.phasedOut || c.controller !== source.controller) continue;
    for (const st of defOf(s, c).statics ?? []) {
      const dp = st.damagePlus;
      if (!dp || (dp.noncombat && combat) || (dp.toOpponents && victim === c.controller)) continue;
      if (!staticAffects(s, c, st, c)) continue;
      if (dp.sources && !matchesObject(s, dp.sources, source, { controller: c.controller, source: c.id })) continue;
      plus += dp.amount;
    }
  }
  return plus;
}

/** Deals damage from a source, applying deathtouch and lifelink. */
export function damageSourceSnapshot(s: GameState, source: CardInstance): DamageSourceSnapshot {
  const ch=characteristics(s,source);
  return {card:structuredClone(source),types:[...defOf(s,source).types],power:ch.power,toughness:ch.toughness};
}

export function dealDamage(ctx: Ctx, sourceId: InstanceId, target: Target, amount: number, combat: boolean, frozen?: DamageSourceSnapshot): void {
  if (amount <= 0 || target.kind === 'ability') return;
  const s = ctx.s;
  const source = s.cards[sourceId]!;
  // Ancient Adamantoise: "All damage that would be dealt to you and other permanents you control is dealt to this creature instead."
  {
    const hit = target.kind === 'card' ? s.cards[target.card] : undefined;
    const victim = target.kind === 'player' ? target.player : hit?.zone === 'battlefield' ? hit.controller : undefined;
    const shell = victim ? battlefield(s).find((c) => c.controller === victim && !c.phasedOut && defOf(s, c).absorbsDamage && hasType(s, c, 'creature') && c.id !== hit?.id) : undefined;
    if (shell) target = { kind: 'card', card: shell.id };
  }
  // Frenzied Baloth: "Combat damage can't be prevented."
  // Sunspine Lynx: "Damage can't be prevented."
  const unpreventable = s.damageUnpreventableTurn === s.turnNumber || battlefield(s).some((c) => !c.phasedOut && !!defOf(s, c).statics?.some((st) => (st.damageCantBePrevented || combat && st.combatDamageCantBePrevented) && staticAffects(s, c, st, c)));
  // "Prevent all damage that would be dealt to you this turn" (Ultimate Magic: Holy).
  if (!unpreventable && target.kind === 'player' && s.players[target.player]!.preventDamageTurn === s.turnNumber) return;
  // Summon: Alexander: "prevent all damage that would be dealt to creatures you control this turn".
  if (!unpreventable && target.kind === 'card' && s.cards[target.card]?.zone === 'battlefield' && s.players[s.cards[target.card]!.controller]?.preventCreatureDamageTurn === s.turnNumber && hasType(s, s.cards[target.card]!, 'creature')) return;
  // Trance Kuja: "If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead."
  if (subtypesOf(s, source).includes('Wizard')) {
    const kujas = battlefield(s).filter((c) => c.controller === source.controller && !c.phasedOut && (defOf(s, c).statics ?? []).some((st) => st.doubleWizardDamage)).length;
    amount *= 2 ** kujas;
  }
  // Stagger (Lightning, Army of One): damage to that player or their permanents is doubled.
  const hurt = target.kind === 'player' ? target.player : target.kind === 'card' ? s.cards[target.card]?.controller : undefined;
  if (hurt && (s.players[hurt]?.staggeredBy?.length ?? 0) > 0) amount *= 2 ** s.players[hurt]!.staggeredBy!.length;
  // "It deals that much damage plus N instead" (Tomik, Artist's Talent, Valley Flamecaller), after every doubling: the
  // order that deals the least, as the player dealt damage (or the permanent's controller) would choose (rule 616.1).
  amount += damagePlusFor(s, source, target, combat);
  // Teferi's Reproach: protection from everything prevents all damage to that player.
  if (!unpreventable && target.kind === 'player' && s.players[target.player]!.shielded) return;
  // Serra's Emissary: protection from the chosen card type prevents that damage to its controller.
  if (!unpreventable && target.kind === 'player' && protectedFromType(s, target.player, source)) return;
  // "You have protection from each of your opponents": their sources can't damage you (Absolute Virtue).
  if (!unpreventable && target.kind === 'player' && source.controller !== target.player && playerProtectedFromOpponents(s, target.player)) return;
  // Deflecting Palm: the next damage from the chosen source to this player is prevented, and dealt back to that source's controller.
  if (!unpreventable && target.kind === 'player') {
    const hurtBy = s.players[target.player]!;
    const shield = (hurtBy.deflections ?? []).find((d) => d.turn === s.turnNumber && d.source === sourceId);
    if (shield) {
      hurtBy.deflections = hurtBy.deflections!.filter((d) => d !== shield);
      // A source that has left the battlefield or the stack: its controller as it last existed there, else its owner (rule 108.4a).
      const back = source.zone === 'battlefield' || source.zone === 'stack' ? source.controller : (frozen?.card.controller ?? source.owner);
      if (back && s.players[back] && !s.players[back]!.eliminated) dealDamage(ctx, shield.by, { kind: 'player', player: back }, amount, false);
      return;
    }
  }
  // Inkshield: "Prevent all combat damage that would be dealt to you this turn. For each 1 damage prevented this way, create ..."
  const ink = target.kind === 'player' ? s.players[target.player]!.inkshield : undefined;
  if (!unpreventable && combat && target.kind === 'player' && ink?.turn === s.turnNumber) {
    for (let i = 0; i < amount; i++) createToken(ctx, ink.token, target.player);
    return;
  }
  if (target.kind === 'card' && s.cards[target.card]!.zone === 'battlefield') {
    const victim = s.cards[target.card]!;
    // Protection prevents damage from sources of that color (rule 702.16e).
    if (!unpreventable && protectedFrom(s, victim, source)) return;
    // Diamond Weapon: "Prevent all combat damage that would be dealt to Diamond Weapon".
    if (!unpreventable && combat && defOf(s, victim).statics?.some((st) => st.affects === 'Self' && st.preventCombatDamage)) return;
    // A shield counter is removed instead (rule 122.1c).
    if (!unpreventable && countersOf(victim, 'shield') > 0) {
      removeCounters(ctx, victim.id, 'shield', 1);
      return;
    }
    // Gatta and Luzzu: prevent it and put that many +1/+1 counters on it.
    const into = s.temporaryEffects.find((e) => e.affected === victim.id && e.flags?.includes('damageBecomesCounters'));
    if (into && !unpreventable) {
      addCounters(ctx, victim.id, amount, s.cards[into.source]?.controller);
      return;
    }
  }
  const grantedTriggers = combat && target.kind === 'player'
    ? s.temporaryEffects.filter(e => e.affected === sourceId && e.trigger?.when === 'CombatDamageToPlayer' && (e.timestamp ?? 0) >= lostAllAbilitiesAt(s, source)).map(e => e.trigger!)
    : [];
  const damagedMonarch = combat && target.kind === 'player' && s.monarch === target.player && hasType(s, source, 'creature') ? target.player : undefined;
  const sourceSnapshot=combat && target.kind==='player' ? frozen ?? damageSourceSnapshot(s,source) : undefined;
  if (combat) source.dealtCombatDamage = true;
  // "Whenever this creature is dealt damage" granted until end of turn (Requiem Monolith): copied onto the event,
  // since lethal damage ends the effect (the creature leaves) before triggers are found.
  const damaged = target.kind === 'card' && amount > 0 ? s.cards[target.card] : undefined;
  const damagedTriggers = damaged?.zone === 'battlefield'
    ? s.temporaryEffects.filter((e) => e.affected === damaged.id && e.trigger?.when === 'DealtDamage' && (e.timestamp ?? 0) >= lostAllAbilitiesAt(s, damaged)).map((e) => structuredClone(e.trigger!))
    : [];
  ctx.ev.push({ type: 'DamageDealt', source: sourceId, target, amount, combat,
    ...(damagedTriggers.length ? { damagedTriggers, damagedController: damaged!.controller, damagedObject: damaged!.zoneChanges ?? 0 } : {}),
    ...(sourceSnapshot ? {sourceSnapshot,sourceController:sourceSnapshot.card.controller} : {}),
    ...(damagedMonarch ? { damagedMonarch } : {}),
    ...(grantedTriggers.length || damagedMonarch ? { grantedTriggers, sourceController: source.controller, sourceCounterKinds: allCounters(source).length } : {}),
    // The source's object as it dealt the damage ("whenever that creature deals combat damage": Long River Lurker).
    sourceObject: source.zoneChanges ?? 0,
  });
  if (target.kind === 'none') return;
  if (target.kind === 'player') {
    if (combat) player(s, target.player).combatDamageThisTurn = (player(s, target.player).combatDamageThisTurn ?? 0) + amount;
    else {
      const hurt = player(s, target.player);
      if (hurt.noncombatDamageTurn !== undefined && hurt.noncombatDamageTurn !== s.turnNumber) hurt.noncombatDamagePreviousTurn = hurt.noncombatDamageTurn;
      hurt.noncombatDamageTurn = s.turnNumber;
    }
    if (combat) s.combatDamageHistory = [...(s.combatDamageHistory ?? []), {
      source: sourceId, sourceObject: source.zoneChanges ?? 0, player: target.player,
      dragon: characteristics(s, source).subtypes.includes('Dragon'),
      legendary: !!defOf(s, source).supertypes?.includes('Legendary'), sourceController: source.controller,
    }];
    // Angel's Grace: damage can't reduce that player's life below 1 this turn.
    const hurtPlayer = player(s, target.player);
    // Infect (rule 702.90b): poison counters instead of life loss.
    if (hasKeyword(s, source, 'Infect')) {
      givePoison(ctx, target.player, amount, source.controller);
    } else {
      const lifeLoss = hurtPlayer.cantLoseTurn === s.turnNumber ? Math.max(0, Math.min(amount, hurtPlayer.life - 1)) : amount;
      changeLife(ctx, target.player, -lifeLoss);
    }
    // Toxic (rule 702.164c): combat damage to a player also gives poison counters.
    const toxic = combat && amount > 0 ? (defOf(s, source).toxic ?? 0) : 0;
    if (toxic > 0) givePoison(ctx, target.player, toxic, source.controller);
    // Commander damage (rule 903.10a): combat damage from a commander is tracked per commander.
    if (combat && source.isCommander) {
      const taken = player(s, target.player).commanderDamage;
      taken[sourceId] = (taken[sourceId] ?? 0) + amount;
    }
  } else {
    const victim = s.cards[target.card]!;
    // Damage dealt to a planeswalker removes that many loyalty counters (rule 120.3c).
    if (hasType(s, victim, 'planeswalker') && !hasType(s, victim, 'creature')) {
      removeCounters(ctx, victim.id, 'loyalty', amount);
      if (hasKeyword(s, source, 'Lifelink')) changeLife(ctx, source.controller, amount);
      return;
    }
    // Infect (rule 702.90c): -1/-1 counters instead of marked damage.
    if (hasKeyword(s, source, 'Infect')) addCounters(ctx, victim.id, amount, source.controller, '-1/-1');
    else victim.damage += amount;
    if (amount > 0) victim.damagedTurn = s.turnNumber;
    if (hasKeyword(s, source, 'Deathtouch')) victim.deathtouched = true;
  }
  if (hasKeyword(s, source, 'Lifelink')) changeLife(ctx, source.controller, amount);
}

/** An "exile it instead" replacement that applies to a move: exiled, and by which Darkness Crystal if one. */
export interface ExileInstead { crystal?: InstanceId }

/**
 * The replacement effects that would exile a card instead of moving it to `to` (rule 614), and which one applies.
 * Only a Darkness Crystal does more than exile ("and you gain 2 life", and the card is linked to it), so when one
 * applies with another, the affected permanent's controller chooses (rule 616.1): asked with a DarknessQuestion,
 * or the answer the replayed action carries. Without anyone to ask, the others come before a Crystal.
 * `extra`: the ones only a death has (Garruk, Veiled Butcher; a spell's "if it would die this turn, exile it instead").
 */
export function exileInstead(ctx: Ctx, c: CardInstance, to: ZoneName, extra: string[] = []): ExileInstead | undefined {
  const s = ctx.s;
  const from = c.zone;
  if (to === 'exile' || to === 'void') return undefined;
  const others = [...extra];
  // Hades: "If a card or token would be put into your graveyard from anywhere, exile it instead."
  const hades = to === 'graveyard' ? battlefield(s).find((x) => x.controller === c.owner && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.exileInsteadOfYourGraveyard)) : undefined;
  if (hades) others.push(defOf(s, hades).name);
  // Unearth: "exile it if it would leave the battlefield" (rule 702.84a).
  if (from === 'battlefield' && c.unearthed) others.push('Unearth');
  // A finality counter: "if it would be put into a graveyard from the battlefield, exile it instead" (rule 122.1h).
  if (from === 'battlefield' && to === 'graveyard' && (c.namedCounters?.finality ?? 0) > 0) others.push('Its finality counter');
  // The Darkness Crystal: an opponent's nontoken creature that would die is exiled instead, linked to it.
  const crystals = from === 'battlefield' && to === 'graveyard' && !c.isToken && defOf(s, c).types.includes('creature')
    ? battlefield(s).filter((x) => x.controller !== c.controller && !x.phasedOut && defOf(s, x).statics?.some((st) => st.exileOpponentCreaturesThatDie))
    : [];
  if (!others.length && !crystals.length) return undefined;
  // All the same ("exile it instead"): nothing to choose.
  if (!crystals.length) return {};
  if (others.length + crystals.length === 1) return { crystal: crystals[0]!.id };
  const object = c.zoneChanges ?? 0;
  const answer = s.darknessChoices?.find((a) => a.creature === c.id && a.object === object && (a.crystal === null ? others.length > 0 : crystals.some((x) => x.id === a.crystal)));
  if (answer) {
    s.darknessChoices = s.darknessChoices!.filter((a) => a !== answer);
    if (!s.darknessChoices.length) delete s.darknessChoices;
    return answer.crystal ? { crystal: answer.crystal } : {};
  }
  if (!ctx.ask) return others.length ? {} : { crystal: crystals[0]!.id };
  const named = (labels: string[]) => labels.map((label, i) => (labels.indexOf(label) < i ? `${label} ${i + 1}` : label));
  const options = named([...others.map((o) => `${o}: exile it`), ...crystals.map((x) => `${defOf(s, x).name} (${x.controller})`)]);
  throw new DarknessQuestion(c.controller, c.id, object, [...others.map(() => null), ...crystals.map((x) => x.id)], options);
}

/**
 * Puts a permanent into its owner's graveyard from the battlefield ("dies"
 * for creatures), unless something says to exile it instead (rule 614).
 */
export function putIntoGraveyard(ctx: Ctx, id: InstanceId, sacrificed = false): void {
  const s = ctx.s;
  const c = s.cards[id]!;
  const backToHand = hasFlag(s, c, 'returnToHandIfDies');
  const backToBattlefield = hasFlag(s, c, 'returnToBattlefieldTappedIfDies');
  // A spell's "if that creature would die this turn, exile it instead" (Essence Burn, Wilt in the Heat).
  const exiling = s.temporaryEffects.find((e) => e.affected === id && e.flags?.includes('exileIfWouldDie') && effectLasts(s, e));
  // Garruk, Veiled Butcher: an opponent's creature that would die is exiled instead.
  const garruk = hasType(s, c, 'creature') ? battlefield(s).find((x) => x.controller !== c.controller && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.opponentCreaturesExiledInsteadOfDying)) : undefined;
  const instead = exileInstead(ctx, c, 'graveyard', [
    ...(exiling ? [s.cards[exiling.source] ? defOf(s, s.cards[exiling.source]!).name : 'The spell'] : []),
    ...(garruk ? [defOf(s, garruk).name] : []),
  ]);
  if (instead) {
    moveCard(ctx, id, 'exile', { sacrificed, instead });
    return;
  }
  if (hasType(s, c, 'creature')) {
    // "When this creature dies" abilities granted until end of turn trigger as it dies (rule 603.10a looks back).
    const granted = s.temporaryEffects.filter((t) => t.affected === id && t.trigger?.when === 'Dies').map((t) => structuredClone(t.trigger!));
    ctx.ev.push({ type: 'CreatureDied', card: id, defId: c.defId, owner: c.owner, controller: c.controller, ...(granted.length ? { grantedTriggers: granted } : {}) });
  }
  moveCard(ctx, id, 'graveyard', { sacrificed, instead: null });
  // "When that creature dies this turn, return that card to its owner's hand."
  if (backToHand && c.zone === 'graveyard') moveCard(ctx, id, 'hand');
  // "When this creature dies, return it to the battlefield tapped under its owner's control."
  else if (backToBattlefield && c.zone === 'graveyard') {
    moveCard(ctx, id, 'battlefield');
    c.controller = c.owner;
    c.summoningSick = true;
    c.tapped = true;
  }
}

/**
 * Destroys a permanent unless it is indestructible. Returns whether it was destroyed. `noRegenerate`: "it can't be
 * regenerated" (Putrefy).
 */
export function destroy(ctx: Ctx, id: InstanceId, noRegenerate = false): boolean {
  const c = ctx.s.cards[id]!;
  if (c.zone !== 'battlefield' || hasKeyword(ctx.s, c, 'Indestructible')) return false;
  // Regeneration (rule 701.19a): "instead tap it, remove all damage from it, and remove it from combat". When it also
  // has a shield counter, its controller would choose the order (rule 616.1); the regeneration shield, which ends this
  // turn anyway, is used first.
  if (!noRegenerate && (c.regenerationShields ?? 0) > 0) {
    c.regenerationShields! -= 1;
    c.tapped = true;
    c.damage = 0;
    c.deathtouched = false;
    removeFromCombat(ctx.s, id);
    ctx.ev.push({ type: 'Regenerated', card: id, defId: c.defId });
    return false;
  }
  // A shield counter is removed instead (rule 122.1c).
  if (countersOf(c, 'shield') > 0) {
    removeCounters(ctx, id, 'shield', 1);
    return false;
  }
  if (!hasType(ctx.s, c, 'creature')) ctx.ev.push({ type: 'PermanentDestroyed', card: id, defId: c.defId, owner: c.owner });
  putIntoGraveyard(ctx, id);
  return true;
}

/** Sacrifice: put it into its owner's graveyard; indestructible doesn't help (rule 701.17). */
export function sacrifice(ctx: Ctx, id: InstanceId): void {
  const c = ctx.s.cards[id];
  // Evendo Brushrazer: "as long as you've sacrificed a nontoken permanent this turn".
  if (c?.zone === 'battlefield' && !c.isToken) player(ctx.s, c.controller).sacrificedNontokenTurn = ctx.s.turnNumber;
  // Bonecache Overseer: "if you've sacrificed a Food this turn".
  if (c?.zone === 'battlefield' && subtypesOf(ctx.s, c).includes('Food')) player(ctx.s, c.controller).sacrificedFoodTurn = ctx.s.turnNumber;
  putIntoGraveyard(ctx, id, true);
}

export function addCounters(ctx: Ctx, id: InstanceId, amount: number, by?: PlayerId, kind: AnyCounter = '+1/+1'): void {
  const s = ctx.s;
  const c = s.cards[id]!;
  if (c.zone !== 'battlefield' || amount <= 0) return;
  // Darksteel Angel: "Creatures you control can't have -1/-1 counters put on them."
  if (kind === '-1/-1' && hasType(s, c, 'creature') && battlefield(s).some((x) => x.controller === c.controller && !x.phasedOut && defOf(s, x).statics?.some((st) => st.noMinusCountersOnYourCreatures))) return;
  for (const source of battlefield(s)) {
    for (const spec of defOf(s, source).statics ?? []) {
      if (spec.doubleAnyCounters && staticAffects(s, source, spec, c)) amount *= 2;
    }
  }
  if (kind !== '+1/+1') amount *= countersYouPutMultiplier(s, by ?? c.controller);
  if (kind !== '+1/+1') {
    setCounters(c, kind, countersOf(c, kind) + amount);
    // A keyword counter applies in timestamp order with other ability effects (rules 122.1b, 613.7c).
    if (KEYWORD_COUNTERS[kind]) c.keywordCounterTimestamps = { ...c.keywordCounterTimestamps, [kind]: newTimestamp(s) };
    // Summon: Brynhildr: cards it exiled are playable during turns it gets a lore counter.
    if (kind === 'lore') for (const x of Object.values(s.cards)) if (x.playableFromExile?.source === id && x.playableFromExile.loreTurn !== undefined) x.playableFromExile.loreTurn = s.turnNumber;
    c.countersTurn = s.turnNumber;
    if (by && hasType(s, c, 'creature')) player(s, by).counterOnCreatureTurn = s.turnNumber;
    ctx.ev.push({ type: 'CountersAdded', card: id, amount, ...(by ? { by } : {}), counter: kind, total: countersOf(c, kind) });
    return;
  }
  // Hardened Scales and similar: "that many plus one" (a replacement effect, rule 614).
  for (const source of battlefield(s)) {
    for (const spec of defOf(s, source).statics ?? []) {
      if (spec.extraCounters && staticAffects(s, source, spec, c)) amount += spec.extraCounters;
    }
  }
  // The Earth Crystal doubles them (after any "plus one", the better order for the creature's controller).
  for (const source of battlefield(s)) {
    for (const spec of defOf(s, source).statics ?? []) {
      if (spec.doubleCounters && staticAffects(s, source, spec, c)) amount *= 2;
    }
  }
  amount *= countersYouPutMultiplier(s, by ?? c.controller);
  c.counters = (c.counters ?? 0) + amount;
  c.countersTurn = s.turnNumber;
  if (by && hasType(s, c, 'creature')) player(s, by).counterOnCreatureTurn = s.turnNumber;
  ctx.ev.push({ type: 'CountersAdded', card: id, amount, ...(by ? { by } : {}) });
}

/**
 * Innkeeper's Talent: "If you would put one or more counters on a permanent or player, put twice that many ... instead",
 * once for each such permanent `putter` controls. Counters a permanent enters with are put by its controller unless the
 * effect says otherwise (rule 122.6a), so `addCounters` without a `by` reads the permanent's controller.
 */
export function countersYouPutMultiplier(s: GameState, putter: PlayerId | undefined): number {
  if (!putter) return 1;
  let times = 1;
  for (const source of battlefield(s)) {
    if (source.controller !== putter || source.phasedOut) continue;
    for (const spec of defOf(s, source).statics ?? []) if (spec.doubleCountersYouPut && staticAffects(s, source, spec, source)) times *= 2;
  }
  return times;
}

/**
 * A player gets poison counters (infect, toxic, "target player gets a poison counter", proliferate). `by`: the
 * player putting them (the source's controller), whose Innkeeper's Talent doubles them.
 */
export function givePoison(ctx: Ctx, pid: PlayerId, amount: number, by?: PlayerId): void {
  const p = player(ctx.s, pid);
  if (amount <= 0 || p.eliminated) return;
  p.poison = (p.poison ?? 0) + amount * countersYouPutMultiplier(ctx.s, by);
  ctx.ev.push({ type: 'PoisonChanged', player: pid, total: p.poison });
}

/** Sets how many counters of a kind a card has, replacing (never changing) its counter object. */
export function setCounters(c: CardInstance, kind: AnyCounter, n: number): void {
  if (kind === '+1/+1') {
    if (n > 0) c.counters = n;
    else delete c.counters;
    return;
  }
  const next = { ...c.namedCounters };
  if (n > 0) next[kind] = n;
  else delete next[kind];
  if (kind === 'vow' && n <= 0) delete c.vowTo;
  if (Object.keys(next).length > 0) c.namedCounters = next;
  else delete c.namedCounters;
}

/** Removes up to `amount` counters of a kind. Returns how many were removed. */
export function removeCounters(ctx: Ctx, id: InstanceId, kind: AnyCounter, amount: number): number {
  const c = ctx.s.cards[id]!;
  const n = Math.min(amount, countersOf(c, kind));
  if (n <= 0) return 0;
  setCounters(c, kind, countersOf(c, kind) - n);
  ctx.ev.push({ type: 'CountersRemoved', card: id, amount: n, counter: kind });
  return n;
}

/** Untaps a permanent, unless a stun counter is removed instead (rule 122.1d). Returns whether it untapped. */
export function untap(ctx: Ctx, c: CardInstance): boolean {
  if (!c.tapped) return false;
  if (countersOf(c, 'stun') > 0) {
    removeCounters(ctx, c.id, 'stun', 1);
    return false;
  }
  c.tapped = false;
  return true;
}

/** Creates a token on the battlefield under `controller`'s control (rule 111). */
/** What the spell that became a permanent paid, for its "enters with" rules. Nothing when it wasn't cast. */
export interface EntryCast {
  x?: number;
  manaSpent?: number;
  colorsSpent?: number;
  kicks?: number;
  /** The spell was given sunburst. */
  sunburst?: boolean;
}

/**
 * A permanent's "enters with" counters and "enters tapped" from definition `d` that depend on how it was cast
 * (rule 614.1c): they apply however it enters. X, the mana and colors spent and the kicks are the spell's when it was
 * cast, also for the definition it copies as it enters (rule 107.3m), and 0 when it wasn't: Slumbering Trudge put
 * onto the battlefield enters tapped with three stun counters, a hydra with none; Centaur Vinecrasher counts the
 * land cards in graveyards however it enters.
 */
export function applyCastEntryRules(ctx: Ctx, c: CardInstance, d: CardDefinition, cast: EntryCast = {}, by: PlayerId = c.controller): void {
  const s = ctx.s, x = cast.x ?? 0;
  if (d.entersWithXCounters) addCounters(ctx, c.id, x * (d.entersWithXCountersTimes ?? 1), by, d.entersWithCounterKind);
  // Slumbering Trudge: "a number of stun counters on it equal to three minus X. If X is 2 or less, it enters tapped."
  if (d.entersStunnedNMinusX !== undefined && d.entersStunnedNMinusX - x > 0) {
    c.tapped = true;
    addCounters(ctx, c.id, d.entersStunnedNMinusX - x, by, 'stun');
  }
  if (d.entersWithCountersFromManaSpent) addCounters(ctx, c.id, cast.manaSpent ?? 0, by);
  if (d.entersWithCountersFromCount) addCounters(ctx, c.id, countOf(s, d.entersWithCountersFromCount, by, c.id), by);
  // Converge and sunburst (rule 702.44): +1/+1 counters on a creature, charge counters on anything else.
  if (d.convergeCounters && cast.colorsSpent) addCounters(ctx, c.id, cast.colorsSpent, by);
  if ((d.sunburst || cast.sunburst) && cast.colorsSpent) addCounters(ctx, c.id, cast.colorsSpent, by, hasType(s, c, 'creature') ? undefined : 'charge');
  if (d.entersWithCountersPerKick) addCounters(ctx, c.id, cast.kicks ?? 0, by, d.entersWithCountersPerKick);
  // Vanishing N (rule 702.63a): "This permanent enters with N time counters on it."
  if (d.vanishing) addCounters(ctx, c.id, d.vanishing, by, 'time');
}

export function createToken(ctx: Ctx, defId: CardDefId, controller: PlayerId, copy?: CardInstance['copy'], doubled = false, cast?: EntryCast): InstanceId {
  const s = ctx.s;
  if (!s.cardDefs[defId]) throw new Error(`Missing token definition "${defId}".`);
  if (!doubled) {
    // Moonlit Meditation: "The first time you would create one or more tokens each turn, you may instead create that many tokens that are copies of enchanted permanent."
    const p = player(s, controller);
    const key = `${s.resolving?.item.id ?? ''}:${s.resolving?.next ?? ''}:${s.stack.length}`;
    // Every token of that first event counts ("that many"): the same spell or ability step.
    const first = p.firstTokens?.turn !== s.turnNumber ? ((p.firstTokens = { turn: s.turnNumber, key }), true) : p.firstTokens.key === key;
    const auras = first ? battlefield(s).filter((x) => x.controller === controller && !x.phasedOut && !!x.attachedTo && s.cards[x.attachedTo]?.zone === 'battlefield' && (defOf(s, x).statics ?? []).some((st) => st.firstTokensBecomeCopies)) : [];
    const answer = p.firstTokensChoice?.turn === s.turnNumber ? p.firstTokensChoice : undefined;
    let chosen = answer?.aura;
    if (auras.length && !answer) {
      // "You may": the player chooses (rule 616.1 with two of them). Without anyone to ask, the first applies.
      if (ctx.ask) {
        const name = copy?.copiedName ?? s.cardDefs[defId]!.name;
        const options = auras.map((a, i) => {
          const host = defOf(s, s.cards[a.attachedTo!]!).name;
          return auras.slice(0, i).some((b) => defOf(s, s.cards[b.attachedTo!]!).name === host) ? `Copies of ${host} (${i + 1})` : `Copies of ${host}`;
        });
        throw new FirstTokensQuestion(controller, auras.map((a) => a.id), [...options, `${name} as usual`], s.turnNumber);
      }
      chosen = auras[0]!.id;
    }
    const aura = chosen ? auras.find((a) => a.id === chosen) : undefined;
    if (aura) {
      const host = s.cards[aura.attachedTo!]!;
      const definition = structuredClone(copiableDefinition(s, host));
      const look = copyLook(s, host);
      defId = look.defId;
      copy = { definition, artDefId: look.artDefId, copiedName: definition.name, ...(look.printing ? { printing: look.printing } : {}) };
    }
  }
  // Draconic Visitor: an artifact token is replaced by a Dragon (the replacement applies to each token, after copy effects).
  const tokenTypes = copy?.definition.types ?? s.cardDefs[defId]!.types;
  if (tokenTypes.includes('artifact')) {
    const visitor = battlefield(s).find((x) => x.controller === controller && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.artifactTokensBecome));
    const instead = visitor && (defOf(s, visitor).statics ?? []).find((st) => st.artifactTokensBecome)!.artifactTokensBecome!;
    if (instead && s.cardDefs[instead]) {
      defId = instead;
      copy = undefined;
    }
  }
  // Exalted Sunborn: twice that many tokens (each such permanent doubles again). The extra tokens are
  // created alongside; effects that go on to act on "that token" act on the first one.
  if (!doubled) {
    const doublers = battlefield(s).filter((x) => x.controller === controller && !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.doubleTokens)).length;
    for (let i = 1; i < 2 ** doublers; i++) createToken(ctx, defId, controller, copy, true, cast);
  }
  const id = newId(s, 'k');
  s.cards[id] = {
    id,
    defId,
    owner: controller,
    controller,
    zone: 'battlefield',
    tapped: !!s.cardDefs[defId]!.entersTapped,
    summoningSick: true,
    damage: 0,
    deathtouched: false,
    isToken: true,
    ...(copy ? {copy:structuredClone(copy)} : {}),
    enteredTurn: s.turnNumber,
    enteredTimestamp: newTimestamp(s),
  };
  player(s, controller).battlefield.push(id);
  const c=s.cards[id]!, d=defOf(s,c);
  c.tapped=entersTapped(s,c);
  if(entryCounters(s,d,controller)) addCounters(ctx,id,entryCounters(s,d,controller),undefined,d.entersWithCounterKind);
  applyCastEntryRules(ctx,c,d,cast);
  if(d.loyalty) addCounters(ctx,id,d.loyalty,undefined,'loyalty');
  if(d.entersPrepared) becomePrepared(ctx,id);
  for(const source of battlefield(s)) for(const spec of defOf(s,source).statics??[]) {
    if(source.id!==id && spec.entersWithExtraCounters && staticAffects(s,source,spec,c)) addCounters(ctx,id,spec.entersWithExtraCounters);
    if(source.id!==id && spec.entersWithExtraCountersFromCount && staticAffects(s,source,spec,c)) addCounters(ctx,id,countOf(s,spec.entersWithExtraCountersFromCount,source.controller,source.id));
  }
  if(d.types.includes('land')) landEntered(s,controller);
  if (d.types.includes('creature')) creatureEntered(s, controller);
  if(d.types.includes('artifact')) player(s,controller).artifactEnteredTurn=s.turnNumber;
  subtypesEntered(s, controller, d);
  ctx.ev.push({ type: 'TokenCreated', card: id, defId, controller });
  // A Saga token's first lore counter comes after it exists, so its own chapter I sees it (rule 714.3a; Esper Terra's copies).
  if(d.saga) addCounters(ctx,id,1,controller,'lore');
  queueEntryChoices(ctx, id);
  return id;
}

/** Becoming monarch is an event even when initiated by a source-less rule ability. */
export function becomeMonarch(ctx: Ctx, playerId: PlayerId): void {
  const s = ctx.s;
  if (!s.players[playerId] || s.players[playerId]!.eliminated || s.monarch === playerId) return;
  const previous = s.monarch;
  s.monarch = playerId;
  ctx.ev.push({ type: 'MonarchChanged', player: playerId, ...(previous ? { previous } : {}) });
  for (const c of Object.values(s.cards)) {
    if (c.zone !== 'exile' || !c.exiledUntilOpponentMonarch || c.exiledUntilOpponentMonarch === playerId || s.players[c.owner]!.eliminated) continue;
    moveCard(ctx, c.id, 'battlefield');
    c.summoningSick = true;
    if (entersTapped(s, c)) c.tapped = true;
  }
}

/** Attachment itself does not target, so shroud and hexproof do not prevent it. */
export function canAttach(s: GameState, attachment: CardInstance, host: CardInstance | undefined): boolean {
  // Animate Dead: "Enchant creature card in a graveyard", until its trigger returns the card; then only "creature put
  // onto the battlefield with this Aura".
  if (defOf(s, attachment).enchantGraveyardCreature) {
    const returned = attachment.enchantsReturned;
    if (!returned) return !!host && host.zone === 'graveyard' && defOf(s, host).types.includes('creature');
    if (!host || host.id !== returned.card || (host.zoneChanges ?? 0) !== returned.object) return false;
  }
  if (!host || host.zone !== 'battlefield' || host.phasedOut || attachment.id === host.id) return false;
  // Protection: not enchanted or equipped by anything of that color (rule 702.16c, d).
  // Flickering Ward: "This effect doesn't remove this Aura."
  const ownProtection = attachment.attachedTo === host.id && !!defOf(s, attachment).statics?.some((st) => st.protectionFromChosenColor);
  if (!ownProtection && protectedFrom(s, host, attachment)) return false;
  const def = defOf(s, attachment);
  // Bestow: a bestowed permanent attaches as an Aura with enchant creature (rule 702.103).
  if (attachment.bestowed) return isCreatureOnBattlefield(s, host);
  if (def.subtypes?.includes('Aura')) return matchesObject(s, def.enchant ?? { types: ['creature'] }, host, { controller: attachment.controller, source: attachment.id });
  return def.subtypes?.includes('Equipment') === true && isCreatureOnBattlefield(s, host) && !hasType(s, attachment, 'creature');
}

export function attach(ctx: Ctx, equipment: InstanceId, creature: InstanceId): void {
  const e = ctx.s.cards[equipment]!;
  if (e.zone !== 'battlefield' || !canAttach(ctx.s, e, ctx.s.cards[creature])) return;
  if (e.attachedTo === creature) return;
  e.attachedTo = creature;
  e.attachedTimestamp = newTimestamp(ctx.s);
  ctx.ev.push({ type: 'Attached', equipment, creature });
  // "You control enchanted creature" (Kitnap, Tractor Beam): from the moment it's attached, for as long as it stays
  // attached and its controller controls it (the state-based check in sba.ts ends it).
  if ((defOf(ctx.s, e).statics ?? []).some((st) => st.controlAffected)) gainControlWhileAttached(ctx, e, creature);
}

function gainControlWhileAttached(ctx: Ctx, aura: CardInstance, id: InstanceId): void {
  const c = ctx.s.cards[id];
  if (!c || c.zone !== 'battlefield' || aura.phasedOut || c.controller === aura.controller) return;
  const previous = c.controller;
  c.controller = aura.controller;
  c.summoningSick = true;
  c.controlWhile = { source: aura.id, sourceObject: aura.zoneChanges ?? 0, controller: aura.controller, previous, attached: true };
  removeFromCombat(ctx.s, id);
  ctx.ev.push({ type: 'ControlChanged', card: id, controller: aura.controller, from: previous });
}

/** Adds one mana; `restricted` mana goes to its own pool and can only pay for what it says. */
export function addMana(ctx: Ctx, playerId: PlayerId, mana: ManaType, source: InstanceId, restricted?: 'equipment' | 'noncreatureSpell' | 'artifact' | ManaRestriction): void {
  const p = player(ctx.s, playerId);
  // Every ManaRestriction has its own pool (Secluded Courtyard's by creature type, "creatureType:Rat").
  if (restricted && restricted !== 'equipment' && restricted !== 'artifact' && restricted !== 'noncreatureSpell' && restricted !== 'chosenCreatureType') ((p.restrictedMana ??= {})[restricted] ??= emptyManaPool())[mana] += 1;
  else if (restricted === 'equipment') p.equipmentMana[mana] += 1;
  else if (restricted === 'artifact') (p.artifactMana ??= emptyManaPool())[mana] += 1;
  else if (restricted === 'noncreatureSpell') p.noncreatureSpellMana[mana] += 1;
  else {
    p.manaPool[mana] += 1;
    const c = ctx.s.cards[source]!;
    if (defOf(ctx.s, c).manaAbility?.scryOnCommanderType) {
      p.creatureScryMana = [...(p.creatureScryMana ?? []), { mana, source, sourceObject: c.zoneChanges ?? 0 }];
    }
    // Study Hall's "{1}, {T}: Add one mana of any color" (its {C} has no rider).
    if (defOf(ctx.s, c).manaAbility?.scryOnCommanderCast && mana !== 'C') {
      p.creatureScryMana = [...(p.creatureScryMana ?? []), { mana, source, sourceObject: c.zoneChanges ?? 0, forCommander: true }];
    }
  }
  ctx.ev.push({ type: 'ManaAdded', player: playerId, mana, source });
}

/** Mana empties from every pool at the end of each step and phase. */
export function emptyAllManaPools(s: GameState): void {
  for (const id of s.turnOrder) {
    // Omnath, Locus of the Void: unspent mana becomes colorless instead of emptying.
    const keeps = battlefield(s).some((c) => c.controller === id && !c.phasedOut && defOf(s, c).statics?.some((st) => st.unspentManaBecomesColorless));
    const p = s.players[id]!;
    const sum = (pool?: Partial<Record<string, number>>) => Object.values(pool ?? {}).reduce((n: number, k) => n + (k ?? 0), 0);
    const before = { ...p.manaPool };
    const kept = keeps ? sum(p.manaPool) + sum(p.equipmentMana) + sum(p.noncreatureSpellMana) + sum(p.artifactMana) + Object.values(p.restrictedMana ?? {}).reduce((n, pool) => n + sum(pool), 0) : 0;
    s.players[id]!.manaPool = emptyManaPool();
    delete s.players[id]!.creatureScryMana;
    s.players[id]!.equipmentMana = emptyManaPool();
    s.players[id]!.noncreatureSpellMana = emptyManaPool();
    delete s.players[id]!.artifactMana;
    delete s.players[id]!.restrictedMana;
    delete s.players[id]!.opalMana;
    if (kept > 0) s.players[id]!.manaPool.C = kept;
    // Rousing Refrain: that mana stays until end of turn (as much of it as is still unspent).
    const lasting = p.keptMana?.turn === s.turnNumber ? p.keptMana.pool : undefined;
    if (lasting) for (const t of Object.keys(lasting) as (keyof typeof lasting)[]) s.players[id]!.manaPool[t] += Math.min(lasting[t] ?? 0, before[t] ?? 0);
  }
}

/**
 * Discards a card from its owner's hand (rule 701.8). `asCost`: discarded to pay a cost (an additional cost,
 * an activated ability's cost, ward, or a triggered ability's "you may pay ... and discard"; rule 118.12), not
 * because an effect says so.
 */
export function discard(ctx: Ctx, id: InstanceId, asCost = false): void {
  const c = ctx.s.cards[id]!;
  // Library of Leng: discarded because an effect says so (as a spell or ability resolves; not a cost), it may go on top of
  // its owner's library instead of into the graveyard. A replacement (rule 614.1a): it never reaches the graveyard.
  const r = ctx.s.resolving;
  if (!asCost && r && c.zone === 'hand' && lengPutsOnTop(ctx, c)) {
    moveCard(ctx, id, 'library');
    const library = player(ctx.s, c.owner).library;
    if (library.includes(id)) {
      library.splice(library.indexOf(id), 1);
      library.unshift(id);
      // Cards put on top at the same time (one effect's discards): their owner orders them (rule 401.4).
      const queued = (r.choiceQueue ?? []).find((q) => q.purpose === 'topOrder' && q.player === c.owner);
      if (queued) queued.cards = [...queued.cards, id];
      else r.choiceQueue = [...(r.choiceQueue ?? []), { player: c.owner, purpose: 'topOrder', cards: [id], min: 1, max: 1 }];
    }
  } else moveCard(ctx, id, 'graveyard');
  const p = ctx.s.players[c.owner];
  if (p) p.discardedThisTurn = { turn: ctx.s.turnNumber, count: (p.discardedThisTurn?.turn === ctx.s.turnNumber ? p.discardedThisTurn.count : 0) + 1 };
  ctx.ev.push({ type: 'Discarded', player: c.owner, card: id });
}

/** Library of Leng: whether the discarded card goes on top of its owner's library (their answer, asked as it's discarded). */
function lengPutsOnTop(ctx: Ctx, c: CardInstance): boolean {
  const s = ctx.s;
  if (!battlefield(s).some((x) => x.controller === c.owner && !x.phasedOut && defOf(s, x).statics?.some((st) => st.discardToLibraryTopInstead))) return false;
  const object = c.zoneChanges ?? 0;
  const answer = s.lengChoices?.find((a) => a.card === c.id && a.object === object);
  if (answer) {
    s.lengChoices = s.lengChoices!.filter((a) => a !== answer);
    if (!s.lengChoices.length) delete s.lengChoices;
    return answer.top;
  }
  if (ctx.ask) throw new LengQuestion(c.owner, c.id, object);
  return false;
}

/** An object leaving combat never rejoins merely by returning or becoming a creature again. */
export function removeFromCombat(s: GameState, id: InstanceId): void {
  const combat = s.combat;
  if (!combat) return;
  // An attacked planeswalker stops being attacked; its attackers still attack, but nothing (rule 506.4c).
  if (combat.attacks.some((a) => a.planeswalker === id) && !combat.planeswalkersRemoved?.includes(id)) combat.planeswalkersRemoved = [...(combat.planeswalkersRemoved ?? []), id];
  combat.blockedAttackers = [...new Set([...(combat.blockedAttackers ?? []), ...combat.blocks.map(b=>b.attacker)])];
  combat.attacks = combat.attacks.filter(a=>a.attacker!==id);
  combat.blocks = combat.blocks.filter(b=>b.attacker!==id && b.blocker!==id);
}

/** Myriad and offspring make token copies of their source even after it has left the battlefield (rule 608.2h). */
function wantsLastSourceCopy(e: EffectSpec): boolean {
  return e.effect === 'Myriad' || (e.effect === 'CreateTokenCopy' && e.target === 'This' && !!e.copyLastKnown);
}

/** Records the subtypes of a permanent entering under `pid`'s control this turn (Lilypad Village). */
function subtypesEntered(s: GameState, pid: PlayerId, d: CardDefinition): void {
  const p = s.players[pid];
  if (!p) return;
  if (p.enteredSubtypes?.turn !== s.turnNumber) p.enteredSubtypes = { turn: s.turnNumber, subtypes: [] };
  const seen = p.enteredSubtypes;
  for (const t of d.subtypes ?? []) if (!seen.subtypes.includes(t)) seen.subtypes.push(t);
  if (isEveryCreatureType(d)) seen.everyCreatureType = true;
}

/** Counts a creature entering under a player's control this turn (Waterspout Warden). */
function creatureEntered(s: GameState, pid: PlayerId): void {
  const p = s.players[pid];
  if (!p) return;
  if (p.creaturesEnteredTurn !== s.turnNumber) { p.creaturesEnteredTurn = s.turnNumber; p.creaturesEntered = 0; }
  p.creaturesEntered = (p.creaturesEntered ?? 0) + 1;
}

/** Counts a land entering under a player's control this turn (Bioengineered Future). */
function landEntered(s: GameState, pid: PlayerId): void {
  const p = s.players[pid];
  if (!p) return;
  if (p.landsEnteredTurn !== s.turnNumber) { p.landsEnteredTurn = s.turnNumber; p.landsEntered = 0; }
  p.landsEntered = (p.landsEntered ?? 0) + 1;
}

/**
 * Turns a face-down permanent face up (rules 702.37e, 708.8): it keeps its counters, damage and
 * tapped state and doesn't enter the battlefield again. A manifested instant or sorcery can't be
 * turned face up; it is revealed and stays face down (rule 701.34c). True if it was turned face up.
 */
export function turnFaceUp(ctx: Ctx, id: InstanceId, by: PlayerId): boolean {
  const s = ctx.s, c = s.cards[id];
  if (!c?.faceDown || c.zone !== 'battlefield') return false;
  const def = s.cardDefs[c.defId]!;
  if (!def.types.some((t) => (['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'] as string[]).includes(t))) {
    ctx.ev.push({ type: 'CardRevealed', player: c.controller, card: id, defId: c.defId });
    return false;
  }
  delete c.faceDown;
  delete c.manifested;
  delete c.faceDownWard;
  // A new timestamp (rule 613.7f).
  c.enteredTimestamp = newTimestamp(s);
  // "When this is turned face up" triggers from this event (triggers.ts).
  ctx.ev.push({ type: 'TurnedFaceUp', player: by, card: id, defId: c.defId });
  return true;
}

/** Turns a permanent face down (rule 708.2): a 2/2 creature with no name, abilities, mana cost or color. */
export function turnFaceDown(ctx: Ctx, id: InstanceId): void {
  const s = ctx.s, c = s.cards[id];
  if (!c || c.zone !== 'battlefield' || c.faceDown) return;
  c.faceDown = true;
  delete c.transformed;
  // A new timestamp (rule 613.7f).
  c.enteredTimestamp = newTimestamp(s);
  ctx.ev.push({ type: 'TurnedFaceDown', player: c.controller, card: id });
}

/** Manifests (or, with `cloak`, cloaks) a card from a library: onto the battlefield face down under `controller`'s control (rules 701.34, 701.58). */
export function manifest(ctx: Ctx, id: InstanceId, controller: PlayerId, cloak = false): void {
  const c = ctx.s.cards[id];
  if (!c || c.zone === 'battlefield') return;
  c.faceDown = true;
  c.manifested = true;
  if (cloak) c.faceDownWard = true;
  moveCard(ctx, id, 'battlefield', { controller });
  c.summoningSick = true;
}

/**
 * A creature with a prepare spell becomes prepared: its controller gets a copy of that spell in
 * exile, which they may cast for as long as the creature stays prepared. False if it can't
 * (no prepare spell, or already prepared).
 */
export function becomePrepared(ctx: Ctx, id: InstanceId): boolean {
  const s = ctx.s, c = s.cards[id];
  // A copy of a creature with a prepare spell has that spell too (copiable values, rule 707.2): Altered Ego copying Adventurous Eater.
  const printed = c?.copy && s.cardDefs[c.copy.artDefId]?.prepare && c.copy.definition.prepare ? c.copy.artDefId : c?.defId;
  if (!c || !printed || c.zone !== 'battlefield' || c.prepared || c.faceDown || !s.cardDefs[printed]?.prepare) return false;
  c.prepared = true;
  const spell = newId(s, 'k');
  const printing = c.copy?.printing ?? c.printing;
  s.cards[spell] = {
    id: spell, defId: printed, owner: c.controller, controller: c.controller, zone: 'exile', tapped: false, summoningSick: false, damage: 0, deathtouched: false,
    spellCopy: true, prepareSpellOf: { card: id, object: c.zoneChanges ?? 0 }, ...(printing ? { printing: structuredClone(printing) } : {}),
  };
  player(s, c.controller).exile.push(spell);
  ctx.ev.push({ type: 'Prepared', card: id, controller: c.controller, spell });
  return true;
}

/** A prepared creature stops being prepared; the copy of its prepare spell in exile ceases to exist. */
export function unprepare(ctx: Ctx, id: InstanceId): void {
  const s = ctx.s, c = s.cards[id];
  if (!c?.prepared) return;
  delete c.prepared;
  for (const x of Object.values(s.cards)) if (x.zone === 'exile' && x.prepareSpellOf?.card === id) moveCard(ctx, x.id, 'void', { silent: true });
  ctx.ev.push({ type: 'Unprepared', card: id, controller: c.controller });
}
