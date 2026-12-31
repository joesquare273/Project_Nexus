import { currentDefinition } from './cardface.ts';
// Turn structure, steps, and priority (PRD 7.2, 7.4).

import { canAnyAttack, dealCombatDamage, startBlockers } from './combat.ts';
import { effectLasts } from './characteristics.ts';
import { resolveTop } from './stack.ts';
import {
  addCounters,
  alivePlayers,
  battlefield,
  defOf,
  drawCards,
  dredge,
  discard,
  reject,
  emptyAllManaPools,
  hasType,
  moveCard,
  nextAlive,
  phaseInFor,
  player,
  sacrifice,
  destroy,
  removeCounters,
  untap,
  type Ctx,
  staticRule,
  newEvent,
} from './state.ts';
import { STEPS, type GameState, type InstanceId, type PlayerId, type Step } from './types.ts';

export function givePriority(ctx: Ctx, playerId: PlayerId): void {
  if (ctx.s.pending.kind === 'gameOver') return;
  // A player who left the game doesn't get priority: the next player in turn order does (rule 800.4a). That covers
  // a turn going on after its active player left (rule 800.4): the active player's priority goes to the next player.
  const to = ctx.s.players[playerId]?.eliminated ? nextAlive(ctx.s, playerId) : playerId;
  ctx.s.pending = { kind: 'priority', player: to, passes: 0 };
}

/** Rule 800.4: the active player left the game during their turn, which goes on to its end without them. */
export function activePlayerLeft(s: GameState): boolean {
  return !!s.players[s.activePlayer]?.eliminated;
}

/** "Completes the cleanup step" for a turn whose active player left during it (no discarding). */
export function cleanupWithoutActivePlayer(ctx: Ctx): void {
  completeCleanup(ctx);
}

/** Enters a step and performs its turn-based actions. */
export function enterStep(ctx: Ctx, step: Step): void {
  const s = ctx.s;
  emptyAllManaPools(s);
  s.step = step;
  newEvent(ctx);
  ctx.ev.push({ type: 'StepChanged', step, activePlayer: s.activePlayer });

  switch (step) {
    case 'untap': {
      // Phasing happens first (rule 502.1).
      phaseInFor(ctx, s.activePlayer);
      // "Until your next turn": goad from this player ends (rule 701.15a).
      for (const c of Object.values(s.cards)) if (c.goadedUntil?.includes(s.activePlayer)) { c.goadedUntil = c.goadedUntil.filter((p) => p !== s.activePlayer); if (!c.goadedUntil.length) delete c.goadedUntil; }
      const untapped: string[] = [];
      for (const c of battlefield(s)) {
        if (c.controller !== s.activePlayer) continue;
        // "Doesn't untap during its controller's untap step" (rule 502.3).
        if (!staticRule(s, c, 'doesntUntap') && untap(ctx, c)) untapped.push(c.id);
        c.summoningSick = false;
      }
      if (untapped.length > 0) ctx.ev.push({ type: 'CardsUntapped', player: s.activePlayer, cards: untapped });
      // Drumbellower: its controller's creatures untap during each other player's untap step too.
      for (const pid of s.turnOrder) {
        if (pid === s.activePlayer || s.players[pid]!.eliminated) continue;
        if (!battlefield(s).some((x) => x.controller === pid && !x.phasedOut && (currentDefinition(s, x).statics ?? []).some((st) => st.untapCreaturesInOthersUntapSteps))) continue;
        const theirs = battlefield(s).filter((x) => x.controller === pid && !x.phasedOut && hasType(s, x, 'creature') && !staticRule(s, x, 'doesntUntap') && untap(ctx, x)).map((x) => x.id);
        if (theirs.length > 0) ctx.ev.push({ type: 'CardsUntapped', player: pid, cards: theirs });
      }
      player(s, s.activePlayer).landsPlayedThisTurn = 0;
      // Nobody gets priority during the untap step.
      enterStep(ctx, 'upkeep');
      return;
    }
    case 'draw': {
      // In a two-player game the player who goes first skips their first draw (rule 103.8a).
      // With no active player (they left the game), nobody draws.
      const skip = (s.turnNumber === 1 && s.turnOrder.length === 2) || activePlayerLeft(s);
      if (skip) {
        givePriority(ctx, s.activePlayer);
        return;
      }
      // Dredge may replace this draw, as any other (drawCards asks).
      drawCards(ctx, s.activePlayer, 1);
      givePriority(ctx, s.activePlayer);
      return;
    }
    case 'declareAttackers':
      if (!activePlayerLeft(s) && canAnyAttack(s, s.activePlayer)) {
        s.combat = { attacks: [], blocks: [], blockersPending: [] };
        s.pending = { kind: 'declareAttackers', player: s.activePlayer };
      } else {
        enterStep(ctx, 'endCombat');
      }
      return;
    case 'declareBlockers':
      startBlockers(ctx);
      return;
    case 'combatDamage':
      // Waits while the attacking player divides an attacker's damage (rule 510.1c).
      if (dealCombatDamage(ctx)) givePriority(ctx, s.activePlayer);
      return;
    case 'endCombat':
      givePriority(ctx, s.activePlayer);
      return;
    case 'main2':
      s.combat = null;
      givePriority(ctx, s.activePlayer);
      return;
    case 'cleanup': {
      const p = player(s, s.activePlayer);
      const limit = maximumHandSize(s, s.activePlayer);
      const excess = limit === null || activePlayerLeft(s) ? 0 : Math.max(0, p.hand.length - limit);
      if (excess > 0) s.pending = { kind: 'chooseCards', purpose: 'handSize', player: s.activePlayer, cards: [...p.hand], min: excess, max: excess };
      else completeCleanup(ctx);
      return;
    }
    case 'beginCombat':
      s.combatsThisTurn = (s.combatsThisTurn ?? 0) + 1;
      givePriority(ctx, s.activePlayer);
      return;
    case 'main1':
      // Rule 714.3b: each Saga the active player controls gets a lore counter.
      for (const c of battlefield(s)) {
        if (c.controller === s.activePlayer && currentDefinition(s, c).saga) addCounters(ctx, c.id, 1, s.activePlayer, 'lore');
      }
      // Paradigm: "you may cast a copy of it from exile without paying its mana cost at the beginning of each of your
      // first main phases": a trigger for each paradigm card; the copy can be cast only as it resolves.
      for (const id of activePlayerLeft(s) ? [] : s.players[s.activePlayer]!.paradigms ?? []) {
        const c = s.cards[id];
        if (c?.zone === 'exile') s.triggerQueue.push({ source: id, ability: -1, controller: s.activePlayer, sourceZone: 'exile', sourceObject: c.zoneChanges ?? 0, spec: { when: 'Reflexive', effects: [{ effect: 'ParadigmCast', target: 'You' }] } });
      }
      givePriority(ctx, s.activePlayer);
      return;
    case 'upkeep':
      // Firion: "Sacrifice that token at the beginning of the next upkeep."
      for (const c of battlefield(s)) if (c.sacrificeAtNextUpkeep) sacrifice(ctx, c.id);
      // Rebound: "At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost":
      // a trigger; the card can be cast only as it resolves.
      for (const id of activePlayerLeft(s) ? [] : s.players[s.activePlayer]!.exile) {
        const c = s.cards[id]!;
        if (!c.rebounding) continue;
        delete c.rebounding;
        s.triggerQueue.push({ source: id, ability: -1, controller: s.activePlayer, sourceZone: 'exile', sourceObject: c.zoneChanges ?? 0, spec: { when: 'Reflexive', effects: [{ effect: 'ReboundCast', target: 'You' }] } });
      }
      givePriority(ctx, s.activePlayer);
      return;
    case 'end': {
      s.endStepsThisTurn = (s.endStepsThisTurn ?? 0) + 1;
      const p = s.players[s.activePlayer]!;
      p.endStepsBegun = (p.endStepsBegun ?? 0) + 1;
    }
      // "Return that card to the battlefield at the beginning of the next end step" (Conciliator's Duelist).
      for (const c of Object.values(s.cards)) {
        if (c.zone === 'exile' && c.returnFromExileAtEndStep) {
          delete c.returnFromExileAtEndStep;
          const counters = c.returnFromExileCounters ?? 0;
          const kind = c.returnFromExileCounterKind ?? '+1/+1';
          moveCard(ctx, c.id, 'battlefield');
          // Parting Gust: "with a +1/+1 counter on it"; Salvation Swan: "with a flying counter on it".
          if (counters > 0 && s.cards[c.id]?.zone === 'battlefield') addCounters(ctx, c.id, counters, c.owner, kind);
        }
      }
      // Blitz and unearth: "at the beginning of the next end step" (done as the step begins, without using the stack).
      for (const c of battlefield(s)) {
        if (c.removeCountersAtEndStep) {
          removeCounters(ctx, c.id, c.removeCountersAtEndStep.counter, c.removeCountersAtEndStep.amount);
          delete c.removeCountersAtEndStep;
        }
        // Berserk: "destroy that creature if it attacked this turn".
        if (c.destroyAtEndStepIfAttacked && c.zone === 'battlefield') {
          delete c.destroyAtEndStepIfAttacked;
          if (c.attackedTurn === s.turnNumber && destroy(ctx, c.id)) continue;
        }
        if (c.unattachAtEndStep) {
          delete c.unattachAtEndStep;
          delete c.attachedTo;
          delete c.attachedTimestamp;
        }
        // Warp, unearth, blitz, "exile (or sacrifice, or return) it at the beginning of the next end step":
        // delayed triggered abilities that use the stack (rule 603.7), done only if it's still the same object.
        const action = c.warped ? 'warp'
          : c.unearthed || c.exileAtEndStep ? 'exile'
          : c.returnToHandAtEndStep ? 'hand'
          : c.blitzed || (c.sacrificeAtEndStep && (!c.sacrificeAtEndStepOf || c.sacrificeAtEndStepOf === s.activePlayer) && (c.sacrificeAfterTurn === undefined || s.turnNumber > c.sacrificeAfterTurn)) ? 'sacrifice'
          : undefined;
        if (action) s.triggerQueue.push({ source: c.id, ability: -1, controller: c.controller, sourceZone: 'battlefield', sourceObject: c.zoneChanges ?? 0, spec: { when: 'Reflexive', effects: [{ effect: 'EndStepLeave', target: 'You', endStepAction: action }] } });
      }
      givePriority(ctx, s.activePlayer);
      return;
  }
}

/** An additional combat phase begins; Moraug's untaps all creatures its controller controls. */
function beginExtraCombat(ctx: Ctx): void {
  const s = ctx.s;
  const who = s.extraCombatUntaps?.shift();
  if (s.extraCombatUntaps?.length === 0) delete s.extraCombatUntaps;
  if (who) {
    const untapped: string[] = [];
    for (const c of battlefield(s)) if (c.controller === who && hasType(s, c, 'creature') && untap(ctx, c)) untapped.push(c.id);
    if (untapped.length > 0) ctx.ev.push({ type: 'CardsUntapped', player: who, cards: untapped });
  }
  enterStep(ctx, 'beginCombat');
}

/** Called when every living player passes in succession with an empty stack. */
export function advanceStep(ctx: Ctx): void {
  const s = ctx.s;
  // The combat phase ends: "this combat" delayed triggers end with it (Stensian Sanguinist).
  if (s.step === 'endCombat' && s.delayedTriggers?.some((d) => d.thisCombat)) {
    s.delayedTriggers = s.delayedTriggers.filter((d) => !d.thisCombat);
    if (!s.delayedTriggers.length) delete s.delayedTriggers;
  }
  if (s.step === 'combatDamage' && s.combat?.damageStep === 'first') {
    enterStep(ctx,'combatDamage');
    return;
  }
  // "An additional combat phase after this phase" (Tifa): straight into another combat.
  if (s.step === 'endCombat' && (s.extraCombats ?? 0) > 0) {
    s.extraCombats = s.extraCombats! - 1;
    s.combat = null;
    beginExtraCombat(ctx);
    return;
  }
  // Moraug in the second main phase: a combat after it, then the end step (no more main phases).
  if (s.step === 'main2' && (s.combatsAfterMain2 ?? 0) > 0) {
    s.combatsAfterMain2 = s.combatsAfterMain2! - 1;
    s.combat = null;
    s.endAfterCombat = true;
    beginExtraCombat(ctx);
    return;
  }
  if (s.step === 'endCombat' && s.endAfterCombat) {
    delete s.endAfterCombat;
    s.combat = null;
    enterStep(ctx, (s.combatsAfterMain2 ?? 0) > 0 ? 'main2' : 'end');
    return;
  }
  // Y'shtola Rhul: "there is an additional end step after this step".
  if (s.step === 'end' && (s.extraEndSteps ?? 0) > 0) {
    s.extraEndSteps = s.extraEndSteps! - 1;
    enterStep(ctx, 'end');
    return;
  }
  // Rule 514.3a: after exceptional cleanup priority, another cleanup begins.
  if (s.step === 'cleanup') { enterStep(ctx, 'cleanup'); return; }
  let next = STEPS[STEPS.indexOf(s.step) + 1]!;
  const hasAttacks = (s.combat?.attacks.length ?? 0) > 0;
  if ((next === 'declareBlockers' || next === 'combatDamage') && !hasAttacks) next = 'endCombat';
  enterStep(ctx, next);
}

/** The default is seven; "no maximum" is an active continuous ability. */
export function maximumHandSize(s: GameState, playerId: PlayerId): number | null {
  if (s.players[playerId]?.noMaxHandSize) return null;
  return battlefield(s).some((c) => c.controller === playerId && !c.phasedOut && currentDefinition(s, c).statics?.some((spec) => spec.noMaximumHandSize)) ? null : 7;
}

/** Rule 514.2, followed by the state-based-action/trigger check in stabilize. */
function completeCleanup(ctx: Ctx): void {
  cleanupDamage(ctx);
  ctx.s.cleanupCheck = true;
  givePriority(ctx, ctx.s.activePlayer);
}

/**
 * A game saved before 2026-12-16 waiting on the draw step's dredge choice (without `resume`): dredge one of the
 * offered cards, or none to draw. Dredge is now asked inside every draw (`DredgeQuestion`).
 */
export function chooseDredge(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s, pending = s.pending;
  if (pending.kind !== 'chooseCards' || pending.purpose !== 'dredge' || pending.player !== playerId) reject('You are not choosing whether to dredge.');
  if (cards.length > 1 || cards.some((id) => !pending.cards.includes(id))) reject('Choose one card to dredge, or none to draw.');
  const chosen = cards[0];
  if (chosen) dredge(ctx, playerId, chosen);
  else drawCards(ctx, playerId, 1);
  givePriority(ctx, playerId);
}

export function discardToHandSize(ctx: Ctx, playerId: PlayerId, cards: InstanceId[]): void {
  const s = ctx.s, pending = s.pending;
  if (s.step !== 'cleanup' || pending.kind !== 'chooseCards' || pending.purpose !== 'handSize' || pending.player !== playerId) reject('You are not discarding to your maximum hand size.');
  if (new Set(cards).size !== cards.length || cards.some((id) => !pending.cards.includes(id) || !s.players[playerId]!.hand.includes(id))) reject('Choose cards from your hand.');
  if (cards.length !== pending.min) reject('Choose exactly ' + pending.min + ' cards to discard.');
  for (const id of cards) discard(ctx, id);
  completeCleanup(ctx);
}

export function cleanupDamage(ctx: Ctx): void {
  if (ctx.s.castGroups) ctx.s.castGroups=ctx.s.castGroups.filter(g=>g.turn!==ctx.s.turnNumber);
  for (const c of Object.values(ctx.s.cards)) if (c.adventureGraveyard?.expiresOnTurn === ctx.s.turnNumber) delete c.adventureGraveyard;
  for (const c of Object.values(ctx.s.cards).filter((card) => card.zone === 'battlefield')) {
    // "Gain control ... until end of turn", and Equipment attached until then (Unexpected Request).
    if (c.unattachAtEndOfTurn) {
      delete c.unattachAtEndOfTurn;
      delete c.attachedTo;
    }
    if (c.controlUntilEndOfTurn) {
      const back = c.controlUntilEndOfTurn.previous;
      delete c.controlUntilEndOfTurn;
      if (!ctx.s.players[back]!.eliminated && c.controller !== back) {
        const from = c.controller;
        c.controller = back;
        if (c.attachedTo && ctx.s.cards[c.attachedTo]?.controller !== back && !ctx.s.cardDefs[c.defId]?.enchant) delete c.attachedTo;
        ctx.ev.push({ type: 'ControlChanged', card: c.id, controller: back, from });
      }
    }
    if (c.copy?.untilTurn !== undefined && c.copy.untilTurn <= ctx.s.turnNumber) {
      do { c.copy=c.copy.previous; } while(c.copy?.untilTurn !== undefined && c.copy.untilTurn <= ctx.s.turnNumber);
      if(!c.copy) delete c.copy;
      ctx.s.effectTimestamp=(ctx.s.effectTimestamp??0)+1;
      ctx.ev.push({type:'CopyEnded',card:c.id});
    }
    delete c.crewed;
    delete c.crewedTimestamp;
    delete c.turnSubtypes;
    if (c.animated?.untilEndOfTurn) delete c.animated;
    // Ancient Adamantoise: "Damage isn't removed from this creature during cleanup steps."
    if (!defOf(ctx.s, c).keepsDamage) c.damage = 0;
    c.deathtouched = false;
    // Regeneration shields last only "this turn" (rule 514.2).
    delete c.regenerationShields;
  }
  // "Until end of turn" effects end at the same time (rule 514.2); "for as long as" effects go on.
  ctx.s.temporaryEffects = ctx.s.temporaryEffects.filter((e) => (e.whileControlledBy && effectLasts(ctx.s, e)) || e.untilNextTurnOf || e.indefinite);
  // "Until the end of your next turn" (Season of the Bold): it goes on through this turn unless this is that next turn.
  // "At the beginning of your next end step" (Dragonhawk), "your next main phase" (Mana Sculpt): `untilFires` waits,
  // turn after turn, until it triggers once.
  if (ctx.s.delayedTriggers?.length) ctx.s.delayedTriggers = ctx.s.delayedTriggers.filter((d) => d.emblem || d.untilFires || d.turn > ctx.s.turnNumber || (d.throughYourNextTurn && !(ctx.s.activePlayer === d.controller && ctx.s.turnNumber > d.turn)));
  ctx.s.combat = null;
  // "Until end of turn" mana (Rousing Refrain) is lost now too.
  for (const pid of ctx.s.turnOrder) delete ctx.s.players[pid]!.keptMana;
  emptyAllManaPools(ctx.s);
}

export function startNextTurn(ctx: Ctx): void {
  const s = ctx.s;
  delete s.cleanupCheck;
  delete s.cleanupNeedsPriority;
  // An extra turn comes before the normal next turn; the newest is taken first (rule 500.7). The normal turn
  // order then goes on from the player whose normal turn came before the extra turns, not from their taker.
  const normalFrom = s.normalTurnOf ?? s.activePlayer;
  let extra: PlayerId | undefined;
  while (s.extraTurns?.length && !extra) {
    const pid = s.extraTurns.pop()!;
    if (!s.players[pid]!.eliminated) extra = pid;
  }
  let next = extra ?? nextAlive(s, normalFrom);
  // Rule 500.11: a player who skips turns doesn't take them; an extra turn can be the one skipped.
  for (let guard = 0; guard < 1000 && (s.players[next]!.skipTurns ?? 0) > 0; guard++) {
    const p = s.players[next]!;
    p.skipTurns = p.skipTurns! - 1;
    if (p.skipTurns === 0) delete p.skipTurns;
    if (extra) {
      extra = undefined;
      while (s.extraTurns?.length && !extra) {
        const pid = s.extraTurns.pop()!;
        if (!s.players[pid]!.eliminated) extra = pid;
      }
      next = extra ?? nextAlive(s, normalFrom);
    } else next = nextAlive(s, next);
  }
  if (extra) s.normalTurnOf = normalFrom;
  else delete s.normalTurnOf;
  s.activePlayer = next;
  s.turnNumber += 1;
  // Rule 722: control of a player lasts their next turn, then ends.
  if (s.turnControl?.length) {
    s.turnControl = s.turnControl.filter((t) => t.turn === undefined).map((t) => (t.player === s.activePlayer && !s.turnControl!.some((o) => o !== t && o.player === t.player && o.turn === s.turnNumber) ? { ...t, turn: s.turnNumber } : t));
    if (s.turnControl.length === 0) delete s.turnControl;
  }
  s.players[s.activePlayer]!.turnsTaken = (s.players[s.activePlayer]!.turnsTaken ?? 0) + 1;
  // "Until your next turn" effects end as that player's turn begins.
  s.temporaryEffects = s.temporaryEffects.filter((e) => e.untilNextTurnOf !== s.activePlayer);
  // Azure Beastbinder: "loses all abilities until your next turn".
  for (const c of Object.values(s.cards)) if (c.lostAbilitiesUntilTurnOf === s.activePlayer) delete c.lostAbilitiesUntilTurnOf;
  // Stagger lasts "until your next turn".
  for (const pid of s.turnOrder) {
    const p = s.players[pid]!;
    if (p.staggeredBy?.includes(s.activePlayer)) p.staggeredBy = p.staggeredBy.filter((x) => x !== s.activePlayer);
    if (p.staggeredBy && p.staggeredBy.length === 0) delete p.staggeredBy;
  }
  for (const c of Object.values(s.cards)) {
    const permission = c.adventureGraveyard;
    if (permission?.player === s.activePlayer && permission.expiresOnTurn === undefined && s.turnNumber > permission.grantedTurn) permission.expiresOnTurn = s.turnNumber;
  }
  s.triggeredThisTurn = [];
  s.creaturesDiedThisTurn = 0;
  delete s.permanentsToGraveyardThisTurn;
  delete s.cardsExiledThisTurn;
  delete s.enteredAndLeftThisTurn;
  delete s.creaturesExiledThisTurn;
  delete s.creatureDeathsByController;
  s.combatDamageHistory = [];
  s.combatsThisTurn = 0;
  delete s.endStepsThisTurn;
  delete s.extraEndSteps;
  s.extraCombats = 0;
  delete s.combatsAfterMain2;
  delete s.endAfterCombat;
  delete s.extraCombatUntaps;
  delete s.players[s.activePlayer]!.attackTaxes;
  // Teferi's Reproach lasts until that player's next turn.
  delete s.players[s.activePlayer]!.shielded;
  for (const pid of s.turnOrder) {
    const p = s.players[pid]!;
    p.lifeLostThisTurn = 0;
    delete p.combatDamageThisTurn;
    p.lifeGainedThisTurn = 0;
    p.noncreatureSpellsThisTurn = 0;
    p.instantOrSorcerySpellsThisTurn = 0;
    delete p.xSpellsThisTurn;
    delete p.greatestInstantOrSorceryManaValueThisTurn;
    p.legendaryCreatureSpellsThisTurn = 0;
    p.nonartifactSpellsThisTurn = 0;
    p.cardsDrawnThisTurn = 0;
    p.spellsCastThisTurn = 0;
    delete p.spellKindsThisTurn;
    delete p.manaSpentOnSpellsThisTurn;
    delete p.colorsCastThisTurn;
  }
  ctx.ev.push({ type: 'TurnChanged', activePlayer: s.activePlayer, turnNumber: s.turnNumber });
  enterStep(ctx, 'untap');
}

export function passPriority(ctx: Ctx, playerId: PlayerId): void {
  const s = ctx.s;
  if (s.pending.kind !== 'priority') return;
  ctx.ev.push({ type: 'PriorityPassed', player: playerId });
  const passes = s.pending.passes + 1;
  if (passes < alivePlayers(s).length) {
    s.pending = { kind: 'priority', player: nextAlive(s, playerId), passes };
    return;
  }
  // Everyone passed in succession.
  if (s.stack.length > 0) {
    resolveTop(ctx);
  } else {
    advanceStep(ctx);
  }
}

/**
 * Who makes `player`'s decisions right now: `player`, or whoever controls them this turn (rule 722).
 * An eliminated controller loses that control (rule 800.4a).
 */
export function decisionMaker(s: GameState, player: PlayerId): PlayerId {
  const t = s.turnControl?.find((x) => x.player === player && x.turn === s.turnNumber);
  return t && s.players[t.by] && !s.players[t.by]!.eliminated ? t.by : player;
}

/** The players `viewer` makes decisions for this turn (besides themselves). */
export function controlledBy(s: GameState, viewer: PlayerId): PlayerId[] {
  return (s.turnControl ?? []).filter((t) => t.by === viewer && t.turn === s.turnNumber && s.players[t.player] && !s.players[t.player]!.eliminated).map((t) => t.player);
}
