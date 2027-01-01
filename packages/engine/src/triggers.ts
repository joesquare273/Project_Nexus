// Triggered abilities (rule 603). After each action the engine scans the
// events it produced for anything a triggered ability is waiting for, queues
// those abilities, and puts them on the stack the next time a player would
// receive priority: the active player's first, then the others' in turn order,
// so the last player's resolve first (rule 603.3b).

import { readOnly } from './querycache.ts';
import { activatedAbilities, announceDivision, checkTargets, choosingEffects, queuedTriggerSpec, targetOptions } from './stack.ts';
import { randomInt } from './rng.ts';
import { parseManaCost } from './cost.ts';
import { characteristics, countOf, countersOf, manaSpentOverPowerOrToughness, wardInstances } from './characteristics.ts';
import { lostAllAbilitiesAt } from './cardface.ts';
import { matchesObject } from './filters.ts';
import { aliveFromActive, battlefield, defOf, eventNumbers, newId, opponentLostLifeThisTurn, reject, type Ctx } from './state.ts';
import { givePriority } from './turn.ts';
import type {
  AbilityItem,
  CardInstance,
  GameEvent,
  CardType,
  DamageSourceSnapshot,
  GameState,
  InstanceId,
  ObjectFilter,
  PlayerId,
  QueuedTrigger,
  Target,
  TriggerEvent,
  TriggerSpec,
} from './types.ts';

/** Melee (rule 702.121a): the creature's own attack trigger; `sameObject` keeps it off a creature that left and came back. */
const MELEE_TRIGGER: TriggerSpec = { when: 'Attacks', effects: [{ effect: 'ModifyPT', power: 0, toughness: 0, amount: { count: ['OpponentsYouAttackedThisCombat'] }, powerFromAmount: true, toughnessFromAmount: true, target: 'This', sameObject: true }] };

/** One thing that happened that an ability might be waiting for. */
interface Occurrence {
  /** DealsDamage, CombatDamage: the damage source's object (zoneChanges) when it dealt the damage. */
  subjectObject?: number;
  /** SpellCast: a copy of a spell was made, not cast (magecraft triggers on both). */
  copied?: boolean;
  /** BecomesTarget: the spell or ability doing the targeting (for ward). */
  targetedBy?: { kind: 'spell'; card: InstanceId } | { kind: 'ability'; item: string };
  /** BecomesTarget: the players whose spells or abilities had already targeted it this turn (valiant). */
  earlierTargeters?: PlayerId[];
  subjectAbility?: string;
  abilityHasX?: boolean;
  lastTypes?: CardType[];
  damageSource?: DamageSourceSnapshot;
  when: TriggerEvent;
  /** Index of the event, to tell which permanents were on the battlefield at the time. */
  at: number;
  subject?: InstanceId;
  subjectController?: PlayerId;
  /** BeginCombat and Upkeep: whose turn it is. */
  activePlayer?: PlayerId;
  /** Attacks: the player being attacked. */
  defender?: PlayerId;
  /** SpellCast: mana spent to cast it. */
  manaSpent?: number;
  /** YouExpend: the mana its player had spent to cast spells this turn before this spell. */
  spentBefore?: number;
  /** ClassLevelGained: the level the Class reached. */
  level?: number;
  /** Dies: the Equipment attached to it as it left the battlefield. */
  equippedBy?: InstanceId[];
  /** EntersBattlefield: the zone it came from. */
  from?: string;
  /** LeavesBattlefield: the zone it went to. */
  to?: string;
  /** CountersAdded: who put them there. */
  by?: PlayerId;
  /** Blocks: the attacker it blocked. */
  blocked?: InstanceId;
  /** Draws: who drew, and how many cards they've drawn this turn counting this one. */
  drawer?: PlayerId;
  drawNumber?: number;
  /** SpellCast: how many spells its caster had cast this turn, counting it. */
  spellNumber?: number;
  /** AbilityActivated: the loyalty ability's cost, when it is one. */
  loyalty?: number;
  /** A noncreature spell: its caster's noncreature spells this turn, this one included. */
  noncreatureSpellNumber?: number;
  /** SpellCast: how many spells with {X} in their mana costs its caster had cast this turn, this one included (0 if it has none). */
  xSpellNumber?: number;
  /** Attacks: the attacker was the only creature declared as an attacker. */
  alone?: boolean;
  /** YouAttack: how many of the creatures attacked each player. */
  attacking?: Record<PlayerId, number>;
  /** YouAttack: how many creatures attacked. */
  attackers?: number;
  /** CombatDamageToPlayer: how much; SpellCast: the mana spent to cast it. */
  amount?: number;
  counter?: string;
  /** Chapter: the lore counters before and after. */
  loreFrom?: number;
  loreTo?: number;
}

/** Rule 700.13: targeting another player, something another player controls, or a card in another player's graveyard. */
function isCrime(s: GameState, player: PlayerId, targets: readonly Target[]): boolean {
  return targets.some((t) => {
    if (t.kind === 'player') return t.player !== player;
    if (t.kind !== 'card') return false;
    const c = s.cards[t.card];
    if (!c) return false;
    return c.zone === 'graveyard' ? c.owner !== player : c.controller !== player;
  });
}

/** The cards among `targets`, each once: a permanent targeted twice by one spell becomes its target once (one event). */
function targetedCards(targets: readonly Target[] = []): InstanceId[] {
  return [...new Set(targets.flatMap((t) => (t.kind === 'card' ? [t.card] : [])))];
}

/**
 * A card becomes the target of a spell or ability `by` controls. It's recorded on the card, so valiant ("for the first
 * time each turn") can tell whether that player's spells or abilities had already targeted it this turn. Each event is
 * scanned once (stabilize), so each targeting is recorded once.
 */
function becameTarget(s: GameState, out: Occurrence[], at: number, card: InstanceId, by: PlayerId, targetedBy: NonNullable<Occurrence['targetedBy']>): void {
  const c = s.cards[card];
  const earlier = c?.targetedThisTurn?.turn === s.turnNumber ? c.targetedThisTurn.by : [];
  if (c) c.targetedThisTurn = { turn: s.turnNumber, by: earlier.includes(by) ? earlier : [...earlier, by] };
  out.push({ when: 'BecomesTarget', at, subject: card, by, targetedBy, earlierTargeters: earlier });
}

function occurrencesIn(s: GameState, events: readonly GameEvent[]): Occurrence[] {
  const out: Occurrence[] = [];
  // Combat damage is dealt at once (rule 510.2), as one event: "whenever this creature is dealt damage" triggers once
  // for a creature blocked by (or blocking) several, and "whenever Cecil deals damage" once for Cecil trampling over a
  // blocker, each for the total. Keyed by kind and object.
  const combatDamage = new Map<string, Occurrence>();
  const once = (key: string, o: Occurrence) => {
    const earlier = combatDamage.get(key);
    if (earlier) earlier.amount = (earlier.amount ?? 0) + (o.amount ?? 0);
    else { combatDamage.set(key, o); out.push(o); }
  };
  events.forEach((e, at) => {
    switch (e.type) {
      case 'CoinFlipped':
        if(e.won) out.push({when:'CoinFlipWon',at,subjectController:e.player});
        break;
      case 'AttackersUnblocked':
        out.push({ when: 'AttackersUnblocked', at, subject: e.attackers[0], subjectController: e.player, defender: e.defender });
        break;
      case 'AbilityTargeted':
        out.push({ when: 'AbilityTargetsCreature', at, subject: e.card, subjectController: e.controller });
        break;
      case 'CardMoved':
        if (!e.card || e.entryChoicePending) break;
        if (e.to === 'battlefield') {
          out.push({ when: 'EntersBattlefield', at, subject: e.card, subjectController: s.cards[e.card]!.controller, from: e.from });
        } else if (e.from === 'battlefield' && e.to === 'graveyard') {
          out.push({
            when: 'Dies',
            lastTypes: e.lastTypes,
            at,
            subject: e.card,
            subjectController: e.controller ?? e.owner,
            ...(e.equippedBy ? { equippedBy: e.equippedBy } : {}),
          });
        }
        if (e.from === 'battlefield') out.push({ when: 'LeavesBattlefield', at, subject: e.card, subjectController: e.controller ?? e.owner, to: e.to });
        if (e.sacrificed) out.push({ when: 'Sacrificed', at, subject: e.card, subjectController: e.controller ?? e.owner });
        if (e.from === 'graveyard') out.push({ when: 'LeavesGraveyard', at, subject: e.card, subjectController: e.owner });
        if (e.to === 'exile' && (e.from === 'library' || e.from === 'graveyard')) out.push({ when: 'ExiledFromLibraryOrGraveyard', at, subject: e.card, subjectController: e.owner });
        // "A card is put into a graveyard from anywhere other than the battlefield" (Syr Konrad).
        if (e.to === 'graveyard' && e.from !== 'battlefield' && e.from !== 'graveyard') out.push({ when: 'PutIntoGraveyard', at, subject: e.card, subjectController: e.owner, from: e.from });
        if (e.to === 'graveyard' && e.from !== 'graveyard') out.push({ when: 'PutIntoGraveyardAnywhere', at, subject: e.card, subjectController: e.owner, from: e.from });
        break;
      case 'BlockDeclared':
        out.push({ when: 'Blocks', at, subject: e.blocker, subjectController: s.cards[e.blocker]!.controller, defender: s.cards[e.attacker]!.controller, blocked: e.attacker });
        break;
      case 'Discarded':
        out.push({ when: 'Discards', at, subject: e.card, subjectController: e.player });
        break;
      case 'TokenCreated':
        // Held for its "as this enters" choices: it triggers as EnteredWithChoice instead.
        if (e.entryChoicePending) break;
        out.push({ when: 'EntersBattlefield', at, subject: e.card, subjectController: e.controller });
        out.push({ when: 'TokensCreated', at, subject: e.card, subjectController: e.controller });
        break;
      case 'CardDrawn':
        out.push({ when: 'Draws', at, drawer: e.player, ...(e.n !== undefined ? { drawNumber: e.n } : {}), ...(e.card ? { subject: e.card, subjectController: e.player } : {}) });
        break;
      case 'AbilityActivated':
        {
          const spec = s.cards[e.card] ? activatedAbilities(defOf(s, s.cards[e.card]!))[e.ability] : undefined;
          const abilityHasX = !!spec && ((parseManaCost(spec.cost.mana).x ?? 0) > 0 || !!spec.cost.removeCounter?.amountX || !!spec.loyaltyX);
          out.push({ when: 'AbilityActivated', at, subject: e.card, subjectController: e.controller, subjectAbility: e.item, abilityHasX, ...(e.loyalty !== undefined ? { loyalty: e.loyalty } : {}) });
        }
        if (isCrime(s, e.controller, e.targets)) out.push({ when: 'OpponentCommitsCrime', at, subjectController: e.controller });
        for (const card of targetedCards(e.targets)) becameTarget(s, out, at, card, e.controller, { kind: 'ability', item: e.item });
        break;
      case 'AbilityTriggered':
        if (isCrime(s, e.controller, e.targets)) out.push({ when: 'OpponentCommitsCrime', at, subjectController: e.controller });
        for (const card of targetedCards(e.targets)) becameTarget(s, out, at, card, e.controller, { kind: 'ability', item: e.item });
        break;
      case 'ManaAdded':
        // A mana ability was activated (one occurrence per source in a batch).
        if (!out.some((o) => o.when === 'AbilityActivated' && o.subject === e.source)) {
          out.push({ when: 'AbilityActivated', at, subject: e.source, subjectController: e.player });
        }
        break;
      case 'LifeChanged':
        if (e.to < e.from) out.push({ when: 'OpponentLosesLife', at, subjectController: e.player, amount: e.from - e.to });
        if (e.to < e.from) out.push({ when: 'YouLoseLife', at, subjectController: e.player, amount: e.from - e.to });
        if (e.to > e.from) out.push({ when: 'LifeGained', at, subjectController: e.player, amount: e.to - e.from });
        break;
      case 'GiftGiven':
        out.push({ when: 'GiftGiven', at, subjectController: e.player });
        break;
      case 'ClassLevelGained':
        out.push({ when: 'ClassLevelGained', at, subject: e.card, subjectController: e.player, level: e.level });
        break;
      case 'Foraged':
        out.push({ when: 'YouForage', at, subjectController: e.player });
        break;
      case 'AttackDeclared': {
        const subjectController = s.cards[e.attacker]!.controller;
        out.push({ when: 'Attacks', at, subject: e.attacker, subjectController, defender: e.defendingPlayer });
        break;
      }
      case 'CountersAdded':
        if (e.counter === 'lore' && e.total !== undefined) {
          out.push({ when: 'Chapter', at, subject: e.card, subjectController: s.cards[e.card]!.controller, loreFrom: e.total - e.amount, loreTo: e.total });
        }
        out.push({
          when: 'CountersAdded',
          at,
          subject: e.card,
          subjectController: s.cards[e.card]!.controller,
          ...(e.by ? { by: e.by } : {}),
          ...(e.counter ? { counter: e.counter } : {}),
          amount: e.amount,
        });
        break;
      case 'TurnedFaceUp':
        out.push({ when: 'TurnedFaceUp', at, subject: e.card, subjectController: s.cards[e.card]!.controller });
        break;
      case 'CardTapped':
        out.push({ when: 'BecomesTapped', at, subject: e.card, subjectController: s.cards[e.card]!.controller });
        break;
      case 'CardsUntapped':
        for (const card of e.cards) out.push({ when: 'BecomesUntapped', at, subject: card, subjectController: s.cards[card]!.controller });
        break;
      case 'ControlChanged':
        if (e.from && e.from !== e.controller) out.push({ when: 'OpponentGainsControlFromYou', at, subject: e.card, subjectController: e.controller, defender: e.from });
        break;
      case 'ScryOrSurveilDone':
        out.push({ when: 'ScryOrSurveil', at, subjectController: e.player });
        break;
      case 'LandPlayed':
        out.push({ when: 'LandPlayed', at, subject: e.card, subjectController: e.player, from: e.from });
        break;
      case 'CountersRemoved':
        // Suspend: the last time counter came off an exiled card. Vanishing: off a permanent (rule 702.63a).
        if (e.counter === 'time' && (s.cards[e.card]?.zone === 'exile' || s.cards[e.card]?.zone === 'battlefield') && countersOf(s.cards[e.card]!, 'time') === 0) out.push({ when: 'LastTimeCounterRemoved', at, subject: e.card });
        break;
      case 'SpellCopied':
        // Magecraft: "whenever you cast or copy an instant or sorcery spell".
        out.push({ when: 'SpellCast', at, subject: e.card, subjectController: e.player, copied: true });
        break;
      case 'SpellCast':
        if (isCrime(s, e.player, e.targets)) out.push({ when: 'OpponentCommitsCrime', at, subjectController: e.player });
        // Expend: the mana this spell took the player's total from and to (only spells cast, never copies).
        if (e.manaSpent > 0) out.push({ when: 'YouExpend', at, subjectController: e.player, spentBefore: e.spentBefore ?? 0, manaSpent: e.manaSpent });
        for (const card of targetedCards(e.targets)) becameTarget(s, out, at, card, e.player, { kind: 'spell', card: e.card });
        out.push({
          when: 'SpellCast',
          from: e.castFrom,
          at,
          subject: e.card,
          subjectController: e.player,
          manaSpent: e.manaSpent,
          amount: e.manaSpent,
          spellNumber: s.players[e.player]!.spellsCastThisTurn ?? 0,
          ...(!defOf(s, s.cards[e.card]!).types.includes('creature') ? { noncreatureSpellNumber: s.players[e.player]!.noncreatureSpellsThisTurn ?? 0 } : {}),
          xSpellNumber: (parseManaCost(defOf(s, s.cards[e.card]!).manaCost).x ?? 0) > 0 ? (s.players[e.player]!.xSpellsThisTurn ?? 0) : 0,
        });
        break;
      case 'DamageDealt':
        if (e.target.kind === 'card' && s.cards[e.target.card]) {
          const o: Occurrence = { when: 'DealtDamage', at, subject: e.target.card, subjectController: s.cards[e.target.card]!.controller, amount: e.amount };
          if (e.combat) once(`dealt:${e.target.card}`, o); else out.push(o);
        }
        if (s.cards[e.source]) {
          const o: Occurrence = { when: 'DealsDamage', at, subject: e.source, subjectController: e.sourceController ?? s.cards[e.source]!.controller, amount: e.amount, ...(e.sourceObject !== undefined ? { subjectObject: e.sourceObject } : {}) };
          if (e.combat) once(`deals:${e.source}`, o); else out.push(o);
        }
        if (!e.combat && e.target.kind === 'player' && e.amount > 0) out.push({ when: 'OpponentDealtNoncombatDamage', at, defender: e.target.player });
        if (e.combat && e.target.kind === 'player' && e.amount > 0) out.push({ when: 'OpponentsDealtCombatDamageYourTurn', at, defender: e.target.player });
        if (e.combat) {
          out.push({ when: 'CombatDamage', at, subject: e.source, subjectController: e.sourceController ?? s.cards[e.source]!.controller, amount: e.amount, ...(e.sourceObject !== undefined ? { subjectObject: e.sourceObject } : {}) });
        }
        if (e.combat && e.target.kind === 'player') {
          out.push({
            when: 'CombatDamageToPlayer',
            damageSource: e.sourceSnapshot,
            lastTypes: e.sourceSnapshot?.types,
            at,
            subject: e.source,
            subjectController: e.sourceController ?? s.cards[e.source]!.controller,
            defender: e.target.player,
            amount: e.amount,
          });
        }
        break;
      case 'StepChanged':
        if (e.step === 'main1') out.push({ when: 'FirstMain', at, activePlayer: e.activePlayer });
        if (e.step === 'main1' || e.step === 'main2') out.push({ when: 'MainPhase', at, activePlayer: e.activePlayer });
        if (e.step === 'endCombat') out.push({ when: 'EndCombat', at, activePlayer: e.activePlayer });
        if (e.step === 'main2') out.push({ when: 'SecondMain', at, activePlayer: e.activePlayer });
        if (e.step === 'beginCombat') out.push({ when: 'BeginCombat', at, activePlayer: e.activePlayer });
        if (e.step === 'upkeep') out.push({ when: 'Upkeep', at, activePlayer: e.activePlayer });
        if (e.step === 'draw') out.push({ when: 'DrawStep', at, activePlayer: e.activePlayer });
        if (e.step === 'end') out.push({ when: 'EndStep', at, activePlayer: e.activePlayer });
        break;
    }
  });
  // "Whenever you attack with N or more creatures": one occurrence per attacking player.
  const attackers = new Map<PlayerId, { at: number; n: number; attacking: Record<PlayerId, number> }>();
  events.forEach((e, at) => {
    if (e.type !== 'AttackDeclared') return;
    const pid = s.cards[e.attacker]!.controller;
    const seen = attackers.get(pid) ?? { at, n: 0, attacking: {} };
    seen.n += 1;
    if (e.defendingPlayer) seen.attacking[e.defendingPlayer] = (seen.attacking[e.defendingPlayer] ?? 0) + 1;
    attackers.set(pid, seen);
  });
  // "Attacks alone": the only creature declared as an attacker (rule 506.5).
  for (const o of out) if (o.when === 'Attacks' && o.subjectController && attackers.get(o.subjectController)?.n === 1) o.alone = true;
  for (const [pid, { at, n, attacking }] of attackers) {
    out.push({ when: 'YouAttack', at, subjectController: pid, attackers: n, attacking });
    // "Whenever you attack a player": once per player attacked.
    for (const defender of Object.keys(attacking)) out.push({ when: 'YouAttackPlayer', at, subjectController: pid, defender });
  }
  return out;
}

function matchesFilter(
  s: GameState,
  filter: ObjectFilter | undefined,
  source: InstanceId,
  controller: PlayerId,
  o: Occurrence,
): boolean {
  if (o.subject === undefined) return false;
  if (!filter) return o.subject === source;
  const subject=o.damageSource?.card ?? s.cards[o.subject]!;
  // A creature that died is looked at as it last existed on the battlefield (rule 603.10a).
  const lastKnown=o.when === 'Dies' && !o.damageSource && subject.zone !== 'battlefield' && subject.lastPower !== undefined ? {power:subject.lastPower,toughness:subject.lastToughness ?? 0} : {};
  const viewpoint={controller,source,...lastKnown,...(o.damageSource ? {power:o.damageSource.power,toughness:o.damageSource.toughness} : {})};
  const definition=o.lastTypes ? {...(subject.lastDefinition??defOf(s,subject)),types:o.lastTypes} : undefined;
  if (filter.equippedBySource && o.when === 'Dies') {
    // "Whenever equipped creature dies": look back at what was attached when it died (rule 603.10a).
    if (!o.equippedBy?.includes(source)) return false;
    const { equippedBySource: _, ...rest } = filter;
    return matchesObject(s, rest, subject, viewpoint, o.subjectController, definition);
  }
  return matchesObject(s, filter, subject, viewpoint, o.subjectController, definition);
}

/** Intervening "if" conditions about the game rather than the event (rule 603.4). */
function conditionsHold(spec: TriggerSpec, s: GameState, source: InstanceId, controller: PlayerId): boolean {
  const p = s.players[controller]!;
  if (spec.ifYouGainedLifeThisTurn && !((p.lifeGainedThisTurn ?? 0) > 0)) return false;
  if (spec.ifYouLostLifeThisTurn && !((p.lifeLostThisTurn ?? 0) > 0)) return false;
  if (spec.ifVoid && s.voidTurn !== s.turnNumber) return false;
  if (spec.ifChosenOption !== undefined && s.cards[source]?.chosenOption !== spec.ifChosenOption) return false;
  if (spec.ifNotPrepared && s.cards[source]?.prepared) return false;
  if (spec.ifYourGraveyardAtLeast !== undefined && p.graveyard.length < spec.ifYourGraveyardAtLeast) return false;
  // Star Charter: "if you gained or lost life this turn".
  if (spec.ifGainedOrLostLifeThisTurn && !((p.lifeGainedThisTurn ?? 0) > 0 || (p.lifeLostThisTurn ?? 0) > 0)) return false;
  if (spec.ifOpponentLostLifeThisTurn && !opponentLostLifeThisTurn(s, controller)) return false;
  // Waterspout Warden: "if another creature entered the battlefield under your control this turn" (not counting this one's own entry).
  if (spec.ifAnotherCreatureEnteredThisTurn) {
    const self = s.cards[source];
    const entered = p.creaturesEnteredTurn === s.turnNumber ? (p.creaturesEntered ?? 0) : 0;
    const own = self?.zone === 'battlefield' && self.enteredTurn === s.turnNumber && self.controller === controller ? 1 : 0;
    if (entered - own < 1) return false;
  }
  // Bandit's Talent: "At the beginning of each opponent's upkeep, if that player has one or fewer cards in hand".
  if (spec.ifActivePlayerHandAtMost !== undefined && (s.players[s.activePlayer]?.hand.length ?? 0) > spec.ifActivePlayerHandAtMost) return false;
  if (spec.ifKicked && !(s.cards[source]?.kicksPaid ?? 0)) return false;
  if (spec.ifOffspringPaid && !s.cards[source]?.offspringPaid) return false;
  if (spec.ifGiftPromised && !s.cards[source]?.giftTo) return false;
  if (spec.ifNotEnteredThisTurn && s.cards[source]?.enteredTurn === s.turnNumber) return false;
  if (spec.ifCardLeftYourGraveyardThisTurn && p.cardLeftGraveyardTurn !== s.turnNumber) return false;
  if (spec.ifOpponentDealtNoncombatDamageLastTurn && !s.turnOrder.some((pid) => pid !== controller && (s.players[pid]!.noncombatDamageTurn === s.turnNumber - 1 || s.players[pid]!.noncombatDamagePreviousTurn === s.turnNumber - 1))) return false;
  if (spec.ifYouControlNone && battlefield(s).some((c) => c.controller === controller && matchesObject(s, spec.ifYouControlNone, c, { controller, source }))) return false;
  if (spec.ifYouControl) {
    const { filter, atLeast = 1 } = spec.ifYouControl;
    const n = battlefield(s).filter((c) => c.controller === controller && matchesObject(s, filter, c, { controller, source })).length;
    if (n < atLeast) return false;
  }
  if (spec.ifCount && countOf(s, spec.ifCount.count, controller, source) < spec.ifCount.atLeast) return false;
  // These are about the game, not the event, so every kind of trigger checks them here: triggersOn returns early for
  // step triggers ("at the beginning of your upkeep") and several events, so a check placed after those returns was
  // skipped for them (Land Tax, echo, Sothera and Intermediate Chirography triggered when they shouldn't; 2026-12-19).
  if (spec.ifLastPowerAtLeast !== undefined && (s.cards[source]?.lastPower ?? 0) < spec.ifLastPowerAtLeast) return false;
  if (spec.ifCast && s.cards[source]?.manaSpentToCast === undefined) return false;
  if (spec.ifAPlayerControlsNoCreatures && !Object.keys(s.players).some((pid) => !s.players[pid]!.eliminated && !battlefield(s).some((c) => c.controller === pid && !c.phasedOut && defOf(s, c).types.includes('creature')))) return false;
  if (spec.ifEchoDue && !s.cards[source]?.echoDue) return false;
  if (spec.ifClassLevelAtLeast !== undefined && (s.cards[source]?.classLevel ?? 1) < spec.ifClassLevelAtLeast) return false;
  if (spec.duringYourTurn && s.activePlayer !== controller) return false;
  if (spec.ifSourceUntapped && s.cards[source]?.tapped) return false;
  if (spec.ifModifiedCreatureDiedThisTurn && p.modifiedCreatureDiedTurn !== s.turnNumber) return false;
  // Vanishing: "if there is a time counter on this permanent".
  if (spec.ifSourceHasCounter && countersOf(s.cards[source]!, spec.ifSourceHasCounter) === 0) return false;
  // "If an opponent controls more lands than you" (Land Tax, Sunstar Expansionist).
  if (spec.ifOpponentHasMoreLands) {
    const lands = (pid: PlayerId) => battlefield(s).filter((c) => c.controller === pid && defOf(s, c).types.includes('land')).length;
    const mine = lands(controller);
    if (!Object.keys(s.players).some((pid) => pid !== controller && !s.players[pid]!.eliminated && lands(pid) > mine)) return false;
  }
  return true;
}

function triggersOn(spec: TriggerSpec, o: Occurrence, s: GameState, source: InstanceId, controller: PlayerId): boolean {
  if (spec.when !== o.when) return false;
  if (spec.fromZone && spec.fromZone !== o.from) return false;
  if (spec.leavesTo && spec.leavesTo !== o.to) return false;
  // Dour Port-Mage: "leave the battlefield without dying" (rule 700.4: dying is going to a graveyard from the battlefield).
  if (spec.leavesNotTo && spec.leavesNotTo === o.to) return false;
  if (!conditionsHold(spec, s, source, controller)) return false;
  if (spec.toYou && o.defender !== controller) return false;
  if (spec.loyaltyAbility && o.loyalty === undefined) return false;
  if (spec.loyaltyRemovedAtLeast !== undefined && -(o.loyalty ?? 0) < spec.loyaltyRemovedAtLeast) return false;
  if (spec.ifActivatedLoyaltyThisTurn && s.players[controller]!.loyaltyActivatedTurn !== s.turnNumber) return false;
  if (spec.whileYouAreMonarch && s.monarch !== controller) return false;
  // Station: a "N+" ability triggers only while its source has N or more charge counters.
  if (spec.stationLevel !== undefined && (s.cards[source]?.namedCounters?.charge ?? 0) < spec.stationLevel) return false;
  if (o.when === 'CoinFlipWon') return o.subjectController === controller;
  if (spec.targetsOpponentOrTheirCreature && o.when === 'SpellCast' && o.subject) {
    const item = s.stack.find((i) => i.kind === 'spell' && i.card === o.subject);
    const hits = !!item && item.targets.some((t) => (t.kind === 'player' && t.player !== controller) || (t.kind === 'card' && s.cards[t.card]?.zone === 'battlefield' && s.cards[t.card]!.controller !== controller && defOf(s, s.cards[t.card]!).types.includes('creature')));
    if (!hits) return false;
  }
  if (spec.equipmentOrTargetsYourCreature && o.when === 'SpellCast' && o.subject) {
    const spell = s.cards[o.subject];
    const item = s.stack.find((i) => i.kind === 'spell' && i.card === o.subject);
    const equipment = !!spell && (defOf(s, spell).subtypes ?? []).includes('Equipment');
    const targetsMine = !!item && item.targets.some((t) => t.kind === 'card' && s.cards[t.card]?.zone === 'battlefield' && s.cards[t.card]!.controller === controller && defOf(s, s.cards[t.card]!).types.includes('creature'));
    if (!equipment && !targetsMine) return false;
  }
  if (o.when === 'BecomesTarget' && spec.byOpponent && o.by === controller) return false;
  if (o.when === 'BecomesTarget' && spec.bySpell && o.targetedBy?.kind !== 'spell') return false;
  // Valiant (with `byYou`, checked below): none of your spells or abilities had targeted it yet this turn.
  if (o.when === 'BecomesTarget' && spec.firstTimeEachTurn && o.earlierTargeters?.includes(controller)) return false;
  if (spec.ifAbilityCostHasX && !o.abilityHasX) return false;
  if (o.when === 'OpponentsDealtCombatDamageYourTurn') return o.defender !== undefined && o.defender !== controller && s.activePlayer === controller;
  if (o.when === 'OpponentDealtNoncombatDamage') return o.defender !== undefined && o.defender !== controller;
  if (o.when === 'AttackersUnblocked') return o.defender === controller && o.subjectController !== controller;
  // A chapter triggers when a lore counter brings its Saga to that chapter's number (rule 714.2b).
  if (o.when === 'Chapter') {
    return o.subject === source && (spec.chapters ?? []).some((n) => n > (o.loreFrom ?? 0) && n <= (o.loreTo ?? 0));
  }
  // "Whenever one or more opponents lose life".
  if (o.when === 'OpponentLosesLife') return o.subjectController !== undefined && o.subjectController !== controller;
  // "Whenever you lose life for the first time each turn": this loss is all the life lost this turn.
  if (o.when === 'YouLoseLife') return o.subjectController === controller && (!spec.firstTimeEachTurn || (s.players[controller]!.lifeLostThisTurn ?? 0) === o.amount);
  if (o.when === 'OpponentCommitsCrime') return o.subjectController !== undefined && o.subjectController !== controller;
  // "For the first time each turn": this gain is all the life gained this turn.
  if (o.when === 'LifeGained') return o.subjectController === controller && (!spec.firstTimeEachTurn || (s.players[controller]!.lifeGainedThisTurn ?? 0) === o.amount);
  if (o.when === 'ScryOrSurveil') return o.subjectController === controller;
  // Jolly Gerbils: "Whenever you give a gift".
  if (o.when === 'GiftGiven') return o.subjectController === controller;
  // Corpseberry Cultivator: "Whenever you forage".
  if (o.when === 'YouForage') return o.subjectController === controller;
  // "Whenever you expend 4": this spell took your total mana spent on spells this turn past 3 to 4 or more.
  // "When this Class becomes level N" (rule 716.2a).
  if (o.when === 'ClassLevelGained') return o.subject === source && spec.classLevel === o.level;
  if (o.when === 'YouExpend') return o.subjectController === controller && spec.expend !== undefined && (o.spentBefore ?? 0) < spec.expend && spec.expend <= (o.spentBefore ?? 0) + (o.manaSpent ?? 0);
  // "Whenever an opponent gains control of a permanent from you".
  if (o.when === 'OpponentGainsControlFromYou') return o.defender === controller && o.subjectController !== controller;
  // Blitz: "When this creature dies, draw a card" only comes with the blitz cost.
  if (spec.ifBlitzed && !s.cards[source]!.blitzed) return false;
  if (spec.ifEvoked && !s.cards[source]!.evoked) return false;
  if (o.when === 'YouAttackPlayer') {
    // "Whenever a player attacks one of your opponents" (Combat Calligrapher, Breena).
    if (spec.anyPlayerAttacksOpponent) {
      if (!o.defender || o.defender === controller) return false;
      if (spec.ifDefenderLifeAboveAnotherOpponent) {
        const life = s.players[o.defender]!.life;
        return s.turnOrder.some((p) => p !== controller && p !== o.defender && !s.players[p]!.eliminated && s.players[p]!.life < life);
      }
      return true;
    }
    return o.subjectController === controller;
  }
  if (o.when === 'YouAttack') {
    // Mangara: "whenever an opponent attacks with creatures, if two or more of those creatures are attacking you".
    if (spec.byOpponent && spec.attackingYouAtMost !== undefined) return o.subjectController !== controller && (o.attackers ?? 0) >= (spec.attackersAtLeast ?? 1) && (o.attacking?.[controller] ?? 0) <= spec.attackingYouAtMost;
    if (spec.byOpponent) return o.subjectController !== controller && (o.attacking?.[controller] ?? 0) >= (spec.attackingYouAtLeast ?? 1);
    return o.subjectController === controller && (o.attackers ?? 0) >= (spec.attackersAtLeast ?? 1);
  }
  if (o.when === 'Discards') {
    if (spec.discarder === 'You' && o.subjectController !== controller) return false;
    if (spec.discarder === 'Opponent' && o.subjectController === controller) return false;
    // Only the discarded cards that match: "one or more nonland cards" (Conspiracy Theorist), "this card" (Titanbones).
    return !spec.what || matchesFilter(s, spec.what, source, controller, o);
  }
  if (spec.blockingMatching && (o.when !== 'Blocks' || !o.blocked || !s.cards[o.blocked] || !matchesObject(s, spec.blockingMatching, s.cards[o.blocked]!, { controller, source }))) return false;
  if (o.when === 'Draws') {
    // "Whenever you draw a card", "whenever an opponent draws a card, if it isn't that player's turn".
    if (spec.drawer === 'You' && o.drawer !== controller) return false;
    if (spec.drawer === 'Opponent' && o.drawer === controller) return false;
    if (spec.nthDrawThisTurn !== undefined && o.drawNumber !== spec.nthDrawThisTurn) return false;
    // Only when the card drawn matches.
    if (spec.what && !matchesFilter(s, spec.what, source, controller, o)) return false;
    return !spec.notOnDrawersTurn || o.drawer !== s.activePlayer;
  }
  if (o.when === 'BeginCombat' || o.when === 'EndCombat' || o.when === 'Upkeep' || o.when === 'DrawStep' || o.when === 'EndStep' || o.when === 'SecondMain' || o.when === 'FirstMain' || o.when === 'MainPhase') {
    if (spec.ifPlayerDealtCombatDamageThisTurn !== undefined && !s.turnOrder.some((pid) => (s.players[pid]!.combatDamageThisTurn ?? 0) >= spec.ifPlayerDealtCombatDamageThisTurn!)) return false;
    if (spec.ifSourceGotCountersThisTurn && s.cards[source]!.countersTurn !== s.turnNumber) return false;
    if (spec.ifYouAreMonarch && s.monarch !== controller) return false;
    // Zimone, All-Questioning: "you control a prime number of lands".
    if (spec.ifLandsYouControlPrime && !isPrime(battlefield(s).filter((c) => c.controller === controller && !c.phasedOut && defOf(s, c).types.includes('land')).length)) return false;
    if (spec.ifYouPutCounterOnCreatureThisTurn && s.players[controller]!.counterOnCreatureTurn !== s.turnNumber) return false;
    // "If a player lost 4 or more life this turn" (an intervening "if", rule 603.4).
    if (
      spec.ifPlayerLostLifeThisTurn !== undefined &&
      !s.turnOrder.some((pid) => (s.players[pid]!.lifeLostThisTurn ?? 0) >= spec.ifPlayerLostLifeThisTurn!)
    ) {
      return false;
    }
    if (spec.turn === 'Each') return true;
    return spec.turn === 'Opponents' ? o.activePlayer !== controller : o.activePlayer === controller;
  }
  // "Entered from a graveyard or was cast from a graveyard".
  if (spec.fromGraveyard && o.subject && o.from !== 'graveyard' && !s.cards[o.subject]!.castFromGraveyard) return false;
  // "Enters from your graveyard": moved straight from it (a card goes to its owner's graveyard), not cast from it.
  if (spec.fromYourGraveyard && (!o.subject || o.from !== 'graveyard' || s.cards[o.subject]!.owner !== controller)) return false;
  if (spec.byYou && o.by !== controller) return false;
  if (spec.attacksYou && o.defender !== controller) return false;
  if (spec.toOpponent && (o.defender === undefined || o.defender === controller)) return false;
  if (spec.alone && !o.alone) return false;
  if (spec.plusOneCountersOnly && o.counter !== undefined) return false;
  if (spec.counterKind && (o.counter ?? '+1/+1') !== spec.counterKind) return false;
  // Evolve: the entering creature has greater power or toughness than this one.
  if (spec.evolve) {
    const me = s.cards[source]!;
    const them = o.subject ? s.cards[o.subject] : undefined;
    if (!them || them.zone !== 'battlefield' || me.zone !== 'battlefield') return false;
    const a = characteristics(s, them);
    const b = characteristics(s, me);
    if (!(a.power > b.power || a.toughness > b.toughness)) return false;
  }
  if (spec.ifSourceGotCountersThisTurn && s.cards[source]!.countersTurn !== s.turnNumber) return false;
  if (spec.ifSubjectControllerHasMoreLands && o.subjectController) {
    const lands = (pid: PlayerId) => battlefield(s).filter((c) => c.controller === pid && defOf(s,c).types.includes('land')).length;
    if (lands(o.subjectController) <= lands(controller)) return false;
  }
  if (spec.nthSpellThisTurn !== undefined && o.spellNumber !== spec.nthSpellThisTurn) return false;
  if (spec.nthNoncreatureSpellThisTurn !== undefined && o.noncreatureSpellNumber !== spec.nthNoncreatureSpellThisTurn) return false;
  if (spec.firstXSpellThisTurn && (o.when !== 'SpellCast' || o.copied || o.xSpellNumber !== 1)) return false;
  if (spec.ifFirstOfKindThisTurn && !firstOfKindThisTurn(s, spec.ifFirstOfKindThisTurn, o, source)) return false;
  // Intervening "if" (rule 603.4).
  if (spec.ifManaSpentAtLeast !== undefined && (o.manaSpent ?? 0) < spec.ifManaSpentAtLeast) return false;
  if (o.when === 'SpellCast' && o.copied && !spec.orCopied) return false;
  if (spec.ifSpellTargetsCreature && !spellTargetsCreature(s, o.subject)) return false;
  if (spec.ifSubjectWasEnchanted && !(o.subject && s.cards[o.subject]?.lastAurasBy?.length)) return false;
  if (spec.ifSpellTargetsMatching) {
    const item = s.stack.find((x) => x.kind === 'spell' && x.card === o.subject);
    if (!(item?.targets ?? []).some((t) => t.kind === 'card' && s.cards[t.card]?.zone === 'battlefield' && matchesObject(s, spec.ifSpellTargetsMatching, s.cards[t.card]!, { controller, source }))) return false;
  }
  if (spec.ifSpellTargetsOnlySource) {
    const item = s.stack.find((x) => x.kind === 'spell' && x.card === o.subject);
    const chosen = (item?.targets ?? []).filter((t) => t.kind !== 'none');
    if (!chosen.length || !chosen.every((t) => t.kind === 'card' && t.card === source)) return false;
  }
  if (spec.ifManaSpentOverPowerOrToughness && !manaSpentOverPowerOrToughness(s, source, o.manaSpent ?? 0)) return false;
  return matchesFilter(s, spec.what, source, controller, o);
}

/** Where a card was in this batch of events: when it entered and left the battlefield, and who controlled it. */
interface Movement {
  entered?: number;
  left?: number;
  controller?: PlayerId;
}

/**
 * Finds the abilities that `events` trigger and adds them to the queue.
 *
 * Which permanents "see" an event: those on the battlefield when it happened, counting those that entered at the
 * same time (rule 603.6a). Abilities that trigger on dying or leaving look back in time (rule 603.10a): a
 * permanent that left in the same event, or later, still sees it, which covers creatures that die at the same time.
 * `offset` is where `events` begins in `ctx.ev`; `ctx.events` says where each separate event begins, and a
 * "one or more" ability triggers once per event (rule 603.2c).
 */
export function detectTriggers(ctx: Ctx, raw: readonly GameEvent[], offset = 0): void {
  const s = ctx.s;
  // A permanent whose entering was held for its "as this enters" choices triggers abilities once they're made.
  const events = raw.map((e) => (e.type === 'EnteredWithChoice' ? e.event : e));
  const occurrences = occurrencesIn(s, events);
  if (occurrences.length === 0) return;
  const eventOf = eventNumbers(ctx, offset, events.length);

  const moved = new Map<InstanceId, Movement>();
  events.forEach((e, at) => {
    if (e.type === 'TokenCreated') {
      if (!e.entryChoicePending) moved.set(e.card, { ...moved.get(e.card), entered: at });
      return;
    }
    if (e.type !== 'CardMoved' || !e.card || e.entryChoicePending) return;
    const m = moved.get(e.card) ?? {};
    if (e.to === 'battlefield') m.entered = at;
    if (e.from === 'battlefield') {
      m.left = at;
      m.controller = e.controller;
    }
    moved.set(e.card, m);
  });

  const withTriggers = (c: CardInstance) => (defOf(s, c).triggers?.length ?? 0) > 0;
  const onBattlefield = battlefield(s).filter(withTriggers);
  const leftBattlefield = [...moved]
    .filter(([id, m]) => m.left !== undefined && s.cards[id]!.zone !== 'battlefield')
    .map(([id]) => s.cards[id]!)
    .filter(c=>(c.lastDefinition??defOf(s,c)).triggers?.length);
  const inGraveyards = s.turnOrder.flatMap((pid) => s.players[pid]!.graveyard.map((id) => s.cards[id]!)).filter(withTriggers);
  // Suspended cards' time-counter abilities work from exile.
  const suspendedCards = Object.values(s.cards).filter((c) => c.zone === 'exile' && c.suspended).filter(withTriggers);
  const inCommand = s.turnOrder.flatMap((pid) => s.players[pid]!.command.map((id) => s.cards[id]!)).filter((c) => defOf(s, c).triggers?.some((t) => t.eminence));

  const found: QueuedTrigger[] = [];
  // Requiem Monolith: the triggers made for each creature dealt combat damage in this batch (one event per creature).
  const combatDamaged = new Map<InstanceId, QueuedTrigger[]>();
  for (const e of events) {
    if (e.type === 'StepChanged' && e.step === 'end' && s.monarch === e.activePlayer) {
      found.push({ source: '@monarch', sourceZone: 'command', rule: 'monarch', ability: -1, controller: e.activePlayer,
        spec: { when: 'EndStep', effects: [{ effect: 'DrawCards', target: 'You', amount: 1 }] } });
    }
    if (e.type === 'DamageDealt' && e.damagedMonarch) {
      found.push({ source: '@monarch', sourceZone: 'command', rule: 'monarch', ability: -1, controller: e.damagedMonarch,
        subject: e.source, subjectController: e.sourceController, subjectObject: e.sourceObject,
        spec: { when: 'CombatDamageToPlayer', effects: [{ effect: 'BecomeMonarch', target: 'SubjectController' }] } });
    }
    if (e.type === 'SpellCast') {
      // "When you cast this spell": a trigger of the spell itself.
      const cast = s.cards[e.card];
      if (cast?.zone === 'stack') {
        defOf(s, cast).triggers?.forEach((spec, ability) => {
          if (spec.zone !== 'stack' || spec.when !== 'SpellCast') return;
          found.push({ source: cast.id, sourceObject: cast.zoneChanges ?? 0, controller: e.player, sourceZone: 'stack', ability, spec: structuredClone(spec), subject: cast.id });
        });
      }
      for (const unit of e.scryMana ?? []) {
        found.push({ source: unit.source, sourceObject: unit.sourceObject, controller: e.player,
          sourceZone: 'battlefield', ability: -1,
          spec: unit.forCommander
            ? { when: 'SpellCast', what: { controller: 'You' }, effects: [{ effect: 'Scry', target: 'You', amount: { count: ['CommanderCastsFromCommandZone'] } }] }
            : { when: 'SpellCast', what: { controller: 'You', types: ['creature'] }, effects: [{ effect: 'Scry', target: 'You', amount: 1 }] },
          subject: e.card });
      }
    }
    if (e.type === 'CreatureDied') {
      for (const spec of e.grantedTriggers ?? []) {
        found.push({ source: e.card, sourceObject: Math.max(0, (s.cards[e.card]?.zoneChanges ?? 1) - 1), controller: e.controller ?? e.owner,
          sourceZone: 'battlefield', ability: -1, spec, subject: e.card });
      }
      continue;
    }
    // Requiem Monolith's granted "Whenever this creature is dealt damage": under the creature's controller. Combat
    // damage dealt at once is one event, so a creature blocked by (or blocking) several triggers once, for the total.
    if (e.type === 'DamageDealt' && e.target.kind === 'card' && e.damagedTriggers?.length && e.damagedController && !s.players[e.damagedController]!.eliminated) {
      const damagedCard = e.target.card;
      const earlier = e.combat ? combatDamaged.get(damagedCard) : undefined;
      if (earlier) for (const q of earlier) q.amount = (q.amount ?? 0) + e.amount;
      else {
        const made = e.damagedTriggers.map((spec): QueuedTrigger => ({ source: damagedCard, sourceObject: e.damagedObject ?? 0, controller: e.damagedController!,
          sourceZone: 'battlefield', ability: -1, spec, subject: damagedCard, amount: e.amount }));
        found.push(...made);
        if (e.combat) combatDamaged.set(damagedCard, made);
      }
    }
    if (e.type !== 'DamageDealt' || !e.combat || e.target.kind !== 'player') continue;
    for (const spec of e.grantedTriggers ?? []) {
      found.push({ source: e.source, sourceObject: e.sourceObject, controller: e.sourceController!,
        sourceZone: 'battlefield', ability: -1, spec, subject: e.source, defender: e.target.player,
        amount: e.amount, lastSourceCounterKinds: e.sourceCounterKinds });
    }
  }
  const batched = new Set<string>();
  const batchFirst = new Map<string, QueuedTrigger>();
  // "One or more": once per event (and per player dealt combat damage).
  const oneOrMoreKey = (key: string, o: Occurrence) => `${key}@${eventOf[o.at]}${o.when === 'CombatDamageToPlayer' ? ':' + o.defender : ''}`;
  const consider = (c: CardInstance, controller: PlayerId, zone: 'battlefield' | 'graveyard' | 'command' | 'exile', o: Occurrence) => {
    if (s.players[controller]!.eliminated) return;
    const definition = zone === 'battlefield' && c.zone !== 'battlefield' ? c.lastDefinition ?? defOf(s,c) : defOf(s,c);
    definition.triggers!.forEach((original, ability) => {
      let spec = original;
      const inZone = (spec.zone ?? 'battlefield') === zone || (spec.eminence && zone === 'command');
      if (!inZone || !triggersOn(spec, o, s, c.id, controller)) return;
      const key = `${c.id}#${spec.onceKey ?? ability}`;
      if (spec.oneOrMore) {
        const batchKey = oneOrMoreKey(key, o);
        if (batched.has(batchKey)) {
          // Collect every object of the batch ("tap those creatures").
          const first = batchFirst.get(batchKey);
          if (first && o.subject && !first.subjects!.includes(o.subject)) first.subjects!.push(o.subject);
          if (first && spec.sumBatchAmount) first.amount = (first.amount ?? 0) + (o.amount ?? 0);
          return;
        }
        batched.add(batchKey);
      }
      if (spec.oncePerTurn) {
        if (s.triggeredThisTurn.includes(key)) return;
        s.triggeredThisTurn.push(key);
      }
      // "Do this only once each turn": marked when the cost is paid (see decide).
      if (spec.oncePerTurnWhenPaid && s.triggeredThisTurn.includes(key)) return;
      if (spec.oncePerTurnWhenCast && s.triggeredThisTurn.includes(key)) return;
      // "Any number of target creatures" on a triggered ability (Kinetic Ooze): one "up to one" slot per possible target.
      if (spec.effects?.some((e) => e.anyNumberOfTargets)) {
        const context = { ...(o.defender ? { defender: o.defender } : {}), ...(o.subject ? { subject: o.subject } : {}), ...(c.xPaid !== undefined ? { x: c.xPaid } : {}), triggered: true };
        spec = { ...spec, effects: spec.effects.flatMap((e) => {
          if (!e.anyNumberOfTargets) return [e];
          const slot = { ...e, anyNumberOfTargets: false, upTo: true, group: e.group ?? 'any' };
          const n = targetOptions(s, slot, controller, c.id, context).filter((t) => t.kind !== 'none').length;
          return Array.from({ length: n }, () => ({ ...slot }));
        }) };
      }
      if (spec.supportX) {
        const slots = Math.min(c.xPaid ?? 0, battlefield(s).filter(x => x.id !== c.id && defOf(s,x).types.includes('creature')).length);
        spec = { ...spec, supportX: false, effects: Array.from({ length: slots }, () => ({ effect: 'AddCounters', amount: 1, target: 'TargetCreature', filter: { other: true }, upTo: true, group: 'support' })) };
      }
      const queued: QueuedTrigger = {
        spec: structuredClone(spec),
        source: c.id,
        sourceObject: c.zoneChanges ?? 0,
        ...(o.subjectController ? { subjectController: o.subjectController } : {}),
        ability,
        controller,
        sourceZone: c.zone,
        ...(o.defender ? { defender: o.defender } : {}),
        ...(o.subject ? { subject: o.subject } : {}),
        ...(o.targetedBy ? { targetedBy: o.targetedBy } : {}),
        ...(o.subjectAbility ? { subjectAbility: o.subjectAbility } : {}),
        ...(o.amount !== undefined ? { amount: o.amount } : {}),
        // "Choose one at random" is decided as it triggers.
        ...(spec.randomModes ? { mode: randomInt(s, spec.randomModes.length) } : {}),
      };
      found.push(queued);
      if (spec.oneOrMore) {
        queued.subjects = o.subject ? [o.subject] : [];
        batchFirst.set(oneOrMoreKey(key, o), queued);
      }
      // "II, III —" is two chapter abilities: lore counters added at once trigger each chapter they pass (rule 714.2b).
      if (o.when === 'Chapter') {
        const crossed = (spec.chapters ?? []).filter((n) => n > (o.loreFrom ?? 0) && n <= (o.loreTo ?? 0)).length;
        for (let i = 1; i < crossed; i++) found.push(structuredClone(found.at(-1)!));
      }
    });
  };

  // Karn, Argent Defender: an artifact or creature entering doesn't cause abilities to trigger.
  const entryBlocked = battlefield(s).some((x) => !x.phasedOut && (defOf(s, x).statics ?? []).some((st) => st.enteringArtifactsAndCreaturesDontTrigger));
  // One-or-more delayed triggers that already triggered for an event (one per delayed trigger and event).
  const delayedBatches = new Set<string>();
  for (const o of occurrences) {
    if (entryBlocked && o.when === 'EntersBattlefield' && o.subject && s.cards[o.subject]) {
      const types = defOf(s, s.cards[o.subject]!).types;
      if (types.includes('artifact') || types.includes('creature')) continue;
    }
    for (const c of onBattlefield) {
      // Skip permanents that entered after this happened; those entering at the same time see it (rule 603.6a).
      const m = moved.get(c.id);
      if (m?.entered !== undefined && eventOf[m.entered]! > eventOf[o.at]!) continue;
      consider(c, c.controller, 'battlefield', o);
    }
    // "Until end of turn, it gains 'Whenever this creature attacks, ...'" (backup: Guardian Scalelord); "The copy gains
    // ... 'At the beginning of the end step, sacrifice this token'" (Choreographed Sparks).
    if (o.when === 'Attacks' || o.when === 'EndStep') {
      for (const t of s.temporaryEffects) {
        if (t.trigger?.when !== o.when) continue;
        const c = s.cards[t.affected];
        if (!c || c.zone !== 'battlefield' || c.phasedOut || s.players[c.controller]!.eliminated || (t.timestamp ?? 0) < lostAllAbilitiesAt(s, c) || !triggersOn(t.trigger, o, s, c.id, c.controller)) continue;
        found.push({ spec: structuredClone(t.trigger), source: c.id, sourceObject: c.zoneChanges ?? 0, ability: -1, controller: c.controller, sourceZone: 'battlefield',
          ...(o.defender ? { defender: o.defender } : {}), ...(o.subject ? { subject: o.subject } : {}) });
      }
    }
    // Melee (rule 702.121a): "Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you
    // attacked with a creature this combat"; one trigger for each instance (rule 702.121b).
    if (o.when === 'Attacks' && o.subject) {
      const c = s.cards[o.subject];
      if (c?.zone === 'battlefield' && !c.phasedOut && !s.players[c.controller]!.eliminated) {
        for (let i = 0; i < characteristics(s, c).melee; i++) {
          found.push({ spec: structuredClone(MELEE_TRIGGER), source: c.id, sourceObject: c.zoneChanges ?? 0, ability: -1, controller: c.controller, sourceZone: 'battlefield',
            subject: c.id, ...(o.defender ? { defender: o.defender } : {}) });
        }
      }
    }
    // Ward (rule 702.21a): "Whenever this permanent becomes the target of a spell or ability an opponent controls,
    // counter that spell or ability unless that player pays [cost]": one trigger for each instance (rule 702.21b).
    if (o.when === 'BecomesTarget' && o.subject && o.targetedBy && o.by !== undefined) {
      const c = s.cards[o.subject];
      if (c?.zone === 'battlefield' && !c.phasedOut && o.by !== c.controller && !s.players[c.controller]!.eliminated) {
        for (const ward of wardInstances(s, c)) {
          found.push({ spec: { when: 'BecomesTarget', effects: [{ effect: 'CounterUnlessPaysWard', target: 'You', ward }] }, source: c.id, sourceObject: c.zoneChanges ?? 0,
            ability: -1, controller: c.controller, sourceZone: 'battlefield', subject: c.id, targetedBy: o.targetedBy });
        }
      }
    }
    for (const c of leftBattlefield) {
      const m = moved.get(c.id)!;
      const lookBack = o.when === 'Dies' || o.when === 'LeavesBattlefield';
      // Looking back (rule 603.10a): it was there just before the event, so it left in that event or later.
      const sawIt = lookBack
        ? eventOf[m.left!]! >= eventOf[o.at]! && (m.entered === undefined || eventOf[m.entered]! <= eventOf[o.at]!)
        : m.left! >= o.at && (m.entered === undefined || m.entered <= o.at);
      if (sawIt) consider(c, m.controller ?? c.owner, 'battlefield', o);
    }
    for (const c of inGraveyards) consider(c, c.owner, 'graveyard', o);
    for (const c of suspendedCards) consider(c, c.owner, 'exile', o);
    for (const c of inCommand) consider(c, c.owner, 'command', o);
    // Delayed triggers work even after their source has left (rule 603.7).
    for (const d of s.delayedTriggers ?? []) {
      const lasts = d.emblem || d.untilFires || d.throughYourNextTurn || d.turn === s.turnNumber || (d.untilYourNextTurn && !(s.activePlayer === d.controller && s.turnNumber > d.turn));
      if (!lasts || s.players[d.controller]!.eliminated || !triggersOn(d.spec, o, s, d.source, d.controller)) continue;
      // "Whenever that creature ...": only the object the delayed trigger kept, not a new object it became (rule 400.7).
      if (d.spec.onlyKeptSubject && (!d.subject || o.subject !== d.subject)) continue;
      if (d.spec.onlyKeptSubject && d.subjectObject !== undefined && (o.subjectObject ?? s.cards[d.subject!]?.zoneChanges ?? 0) !== d.subjectObject) continue;
      // "Whenever that creature deals combat damage": once for each combat damage step, however many it dealt damage to.
      if (d.spec.oneOrMore) {
        const key = `delayed:${(s.delayedTriggers ?? []).indexOf(d)}@${eventOf[o.at]}`;
        if (delayedBatches.has(key)) continue;
        delayedBatches.add(key);
      }
      // "When you next ...": only the first time, then it's gone.
      if (d.next) s.delayedTriggers = (s.delayedTriggers ?? []).filter((x) => x !== d);
      found.push({
        spec: structuredClone(d.spec),
        source: d.source,
        sourceObject: d.sourceObject,
        ability: -1,
        ...(d.emblem ? { emblem: true } : {}),
        controller: d.controller,
        sourceZone: 'battlefield',
        ...(o.subjectController ? { subjectController: o.subjectController } : {}),
        ...(o.defender ? { defender: o.defender } : {}),
        ...(d.subject ? { subject: d.subject } : o.subject ? { subject: o.subject } : {}),
        ...(o.amount !== undefined ? { amount: o.amount } : {}),
      });
    }
  }

  // "... triggers an additional time" (Cloud, Midgar Mercenary; Traveling Chocobo): one more copy per applicable ability.
  const doubled = found.flatMap((t) => [t, ...Array.from({ length: extraTriggerCount(s, t) }, () => structuredClone(t))]);
  found.length = 0;
  found.push(...doubled);
  // APNAP order. Each player's own triggers keep the order they were found in.
  const order = aliveFromActive(s);
  const rank = (t: QueuedTrigger) => order.indexOf(t.controller);
  s.triggerQueue.push(...found.filter((t) => rank(t) >= 0).sort((a, b) => rank(a) - rank(b)));
}

/** How many extra times a found trigger triggers, from "triggers an additional time" abilities its controller has. */
function extraTriggerCount(s: GameState, t: QueuedTrigger): number {
  // Ward is the permanent's own triggered ability, so Harmonic Prodigy doubles a Wizard's ward.
  const ward = t.spec?.effects?.some((e) => e.effect === 'CounterUnlessPaysWard');
  if (t.rule || (t.ability < 0 && !t.emblem && !ward)) return 0;
  const source = s.cards[t.source];
  const spec = t.spec;
  let extra = 0;
  for (const p of battlefield(s)) {
    if (p.phasedOut || p.controller !== t.controller) continue;
    for (const st of defOf(s, p).statics ?? []) {
      const more = st.extraTriggers;
      if (!more) continue;
      if (st.ifChosenOption !== undefined && p.chosenOption !== st.ifChosenOption) continue;
      if (more.selfAndEquipment) {
        const equipped = battlefield(s).some((e) => e.attachedTo === p.id && defOf(s, e).subtypes?.includes('Equipment'));
        if (equipped && (t.source === p.id || source?.attachedTo === p.id)) extra++;
      }
      // Harmonic Prodigy: "a triggered ability of a Shaman or another Wizard you control".
      if (more.ofSourceMatching && source && source.zone === 'battlefield' && source.controller === p.controller && matchesObject(s, more.ofSourceMatching, source, { controller: p.controller, source: p.id })) extra++;
      // Veyran: casting or copying an instant or sorcery spell triggers an ability of a permanent you control.
      if (more.byInstantOrSorcery && spec?.when === 'SpellCast' && source?.zone === 'battlefield' && source.controller === p.controller && t.subject && s.cards[t.subject]) {
        const types = defOf(s, s.cards[t.subject]!).types;
        if (types.includes('instant') || types.includes('sorcery')) extra++;
      }
      if (more.attacking && (spec?.when === 'Attacks' || spec?.when === 'YouAttack' || spec?.when === 'YouAttackPlayer')) extra++;
      if (more.dying && spec?.when === 'Dies') {
        const holder = st.affects === 'EquippedCreature' ? p.attachedTo : p.id;
        if (holder && (t.source === holder || t.emblem)) extra++;
      }
      if (more.entering && spec?.when === 'EntersBattlefield' && t.subject) {
        const subject = s.cards[t.subject];
        if (subject && source?.controller === p.controller && matchesObject(s, more.entering, subject, { controller: p.controller, source: p.id })) extra++;
      }
    }
  }
  return extra;
}

function specOf(s: GameState, t: QueuedTrigger): TriggerSpec {
  return queuedTriggerSpec(s, t);
}

function pushAbility(ctx: Ctx, t: QueuedTrigger, targets: Target[], chosenDivision?: number[]): void {
  const s = ctx.s;
  // Fury: "4 damage divided as you choose among any number of target creatures" is divided now (rule 603.3d).
  const division = announceDivision(s, specOf(s, t).effects, targets, s.cards[t.source]?.xPaid, chosenDivision);
  const item: AbilityItem = {
    id: newId(s, 's'),
    kind: 'ability',
    source: t.source,
    sourceObject: t.sourceObject,
    ...(t.subjectController ? { subjectController: t.subjectController } : {}),
    from: 'trigger',
    ...(t.rule ? { rule: t.rule, subjectObject: t.subjectObject } : {}),
    ...(t.spec ? { spec: t.spec } : {}),
    ...(t.lastSourceCounterKinds !== undefined ? { lastSourceCounterKinds: t.lastSourceCounterKinds } : {}),
    ...(t.lastSourceCopy ? { lastSourceCopy: t.lastSourceCopy } : {}),
    ability: t.ability,
    sourceZone: t.sourceZone,
    // A permanent cast with {X} keeps it for its abilities ("mana value X or less": Kinetic Ooze).
    ...(s.cards[t.source]?.xPaid !== undefined ? { x: s.cards[t.source]!.xPaid } : {}),
    controller: t.controller,
    targets,
    targetObjects: targets.map(t=>t.kind==='card' ? s.cards[t.card]?.zoneChanges??0 : null),
    ...(division ? { division } : {}),
    ...(t.modes ? { modes: [...t.modes] } : {}),
    ...(t.defender ? { defender: t.defender } : {}),
    ...(t.subject ? { subject: t.subject } : {}),
    ...(t.targetedBy ? { targetedBy: t.targetedBy } : {}),
    ...(t.subjectAbility ? { subjectAbility: t.subjectAbility } : {}),
    ...(t.subjects ? { subjects: [...t.subjects] } : {}),
    ...(t.amount !== undefined ? { amount: t.amount } : {}),
    ...(t.mode !== undefined ? { mode: t.mode } : {}),
  };
  s.stack.push(item);
  ctx.ev.push({ type: 'AbilityTriggered', item: item.id, card: t.source, ability: t.ability, controller: t.controller, targets });
  ctx.ev.push({ type: 'StackItemAdded', item: item.id, card: t.source });
}

/** Legal choices for each target of a queued trigger, in effect order. */
/** Shadrix Silverquill: "Each mode must target a different player". */
export function differentPlayersProblem(spec: TriggerSpec, targets: readonly Target[]): boolean {
  if (!spec.modesTargetDifferentPlayers) return false;
  const players = targets.filter((t) => t.kind === 'player').map((t) => (t as { player: PlayerId }).player);
  return new Set(players).size !== players.length;
}

export function triggerTargetOptions(s: GameState, t: QueuedTrigger): Target[][] {
  return readOnly(s, () => computeTriggerTargetOptions(s, t));
}

function computeTriggerTargetOptions(s: GameState, t: QueuedTrigger): Target[][] {
  const context = { ...(t.defender ? { defender: t.defender } : {}), ...(t.subject ? { subject: t.subject } : {}), ...(t.amount !== undefined ? { amount: t.amount } : {}), ...(s.cards[t.source]?.xPaid !== undefined ? { x: s.cards[t.source]!.xPaid } : {}), triggered: true };
  return choosingEffects(specOf(s, t).effects).map((e) => targetOptions(s, e, t.controller, t.source, context));
}

/**
 * Puts queued triggers on the stack, then gives `then` priority. Targets are
 * picked automatically when there is only one choice; otherwise this stops
 * and asks the trigger's controller. An ability with no legal target is
 * removed (rule 603.3d).
 */
export function placeTriggers(ctx: Ctx, then: PlayerId): void {
  const s = ctx.s;
  let placed = false;
  while (s.triggerQueue.length > 0) {
    const t = s.triggerQueue[0]!;
    // Rule 603.3b: a player with several different triggers at once chooses their order.
    if (!t.ordered) {
      let n = 0;
      while (n < s.triggerQueue.length && s.triggerQueue[n]!.controller === t.controller && !s.triggerQueue[n]!.ordered) n++;
      const block = s.triggerQueue.slice(0, n);
      const key = (x: QueuedTrigger) => `${x.rule ?? s.cards[x.source]?.defId}|${JSON.stringify(specOf(s, x))}`;
      if (n > 1 && s.players[t.controller]?.ordersTriggers && new Set(block.map(key)).size > 1) {
        s.pending = { kind: 'orderTriggers', player: t.controller, then, count: n };
        return;
      }
      for (const x of block) x.ordered = true;
    }
    if (specOf(s, t).modes && !t.modes) {
      if (triggerModeOptions(s, t).length === 0) {
        s.triggerQueue.shift();
        continue;
      }
      s.pending = { kind: 'chooseModes', player: t.controller, then };
      return;
    }
    const options = triggerTargetOptions(s, t);
    if (options.some((o) => o.length === 0)) {
      s.triggerQueue.shift();
      continue;
    }
    if (options.some((o) => o.length > 1)) {
      s.pending = { kind: 'chooseTargets', player: t.controller, then };
      return;
    }
    s.triggerQueue.shift();
    pushAbility(ctx, t, options.map((o) => o[0]!));
    placed = true;
  }
  if (placed) givePriority(ctx, then);
}

/**
 * The player's order for their simultaneous triggers (`order`: resolve
 * first to last). They go on the stack in reverse, so the last one listed
 * is put on first and resolves last.
 */
export function orderTriggers(ctx: Ctx, playerId: PlayerId, order: number[]): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'orderTriggers' || pending.player !== playerId) reject('You are not ordering triggers right now.');
  const n = pending.count;
  if (order.length !== n || new Set(order).size !== n || order.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) reject(`List each of the ${n} triggers once.`);
  const block = s.triggerQueue.slice(0, n);
  const placed = [...order].reverse().map((i) => ({ ...block[i]!, ordered: true }));
  s.triggerQueue.splice(0, n, ...placed);
  givePriority(ctx, pending.then);
  placeTriggers(ctx, pending.then);
}

/** The legal single modes and, when allowed, both modes of a queued trigger. */
export function triggerModeOptions(s: GameState, t: QueuedTrigger): number[][] {
  const spec = specOf(s, t);
  if (!spec.modes) return [];
  const choices: number[][] = [];
  if (spec.chooseModes) {
    for (let mask = 1; mask < 1 << spec.modes.length; mask++) {
      const modes = spec.modes.map((_, i) => i).filter((i) => mask & (1 << i));
      if (modes.length >= spec.chooseModes.min && modes.length <= spec.chooseModes.max) choices.push(modes);
    }
  } else choices.push(...spec.modes.map((_, i) => [i]));
  if (spec.bothIfCommander && battlefield(s).some((c) => c.controller === t.controller && c.isCommander)) choices.push(spec.modes.map((_, i) => i));
  return choices.filter((modes) => triggerTargetOptions(s, { ...t, modes }).every((targets) => targets.length > 0));
}

/** Modes are chosen on placement, before targets (603.3c). */
export function chooseTriggerModes(ctx: Ctx, playerId: PlayerId, modes: number[]): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseModes' || pending.player !== playerId) reject('You are not choosing modes right now.');
  const t = s.triggerQueue[0]!;
  const sorted = [...modes].sort((a, b) => a - b);
  if (!triggerModeOptions(s, t).some((option) => JSON.stringify(option) === JSON.stringify(sorted))) reject('Choose a legal set of modes.');
  t.modes = sorted;
  givePriority(ctx, pending.then);
  placeTriggers(ctx, pending.then);
}

/** Targets for the first queued trigger. Placement continues afterwards. */
export function chooseTriggerTargets(ctx: Ctx, playerId: PlayerId, targets: Target[], division?: number[]): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseTargets' || pending.player !== playerId) reject('You are not choosing targets right now.');
  const t = s.triggerQueue[0]!;
  if (differentPlayersProblem(specOf(s, t), targets)) reject('Each mode must target a different player.');
  checkTargets(s, specOf(s, t).effects, targets, playerId, t.source, {
    ...(t.defender ? { defender: t.defender } : {}),
    ...(t.subject ? { subject: t.subject } : {}),
    ...(t.amount !== undefined ? { amount: t.amount } : {}),
    ...(s.cards[t.source]?.xPaid !== undefined ? { x: s.cards[t.source]!.xPaid } : {}),
    triggered: true,
  });
  if (division) announceDivision(s, specOf(s, t).effects, targets, s.cards[t.source]?.xPaid, division);
  s.triggerQueue.shift();
  pushAbility(ctx, t, targets, division);
  givePriority(ctx, pending.then);
}

/** Repartee: the spell (on the stack) targets a creature. */
function spellTargetsCreature(s: GameState, spell: InstanceId | undefined): boolean {
  const item = s.stack.find((x) => x.kind === 'spell' && x.card === spell);
  if (!item) return false;
  return (item.targets ?? []).some((t) => t.kind === 'card' && s.cards[t.card]?.zone === 'battlefield' && defOf(s, s.cards[t.card]!).types.includes('creature'));
}

function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

/**
 * Alania, Divergent Storm: "if it's the first instant spell, the first sorcery spell, or the first Otter spell other
 * than Alania you've cast this turn": the spell is of one of these kinds, and no spell of that kind its caster cast
 * earlier this turn (not counting this card, with `otherThanSource`).
 */
function firstOfKindThisTurn(s: GameState, kinds: NonNullable<TriggerSpec['ifFirstOfKindThisTurn']>, o: Occurrence, source: InstanceId): boolean {
  if (o.when !== 'SpellCast' || o.copied || !o.subject || !o.subjectController) return false;
  const log = s.players[o.subjectController]?.spellKindsThisTurn ?? [];
  const at = log.map((e) => e.card).lastIndexOf(o.subject);
  if (at < 0) return false;
  const is = (e: (typeof log)[number], k: (typeof kinds)[number]) => (!k.type || e.types.includes(k.type)) && (!k.subtype || e.subtypes.includes(k.subtype)) && !(k.otherThanSource && e.card === source);
  return kinds.some((k) => is(log[at]!, k) && !log.slice(0, at).some((e) => is(e, k)));
}
