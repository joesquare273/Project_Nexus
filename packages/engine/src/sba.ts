// State-based actions and elimination (PRD 7.1, 7.3; rule 704). Run after
// every action and resolution, before anyone makes the next decision.

import { readOnly } from './querycache.ts';
import { copiableDefinition } from './cardface.ts';
import { CREATURE_SUBTYPES } from './subtypes.ts';
import type { InstanceId } from './types.ts';
import { isMulliganing, repairMulligans } from './mulligan.ts';
import { nextBlockerDecision, resumeCombatDamage } from './combat.ts';
import { detectTriggers, placeTriggers } from './triggers.ts';
import { cleanupWithoutActivePlayer, enterStep, givePriority, startNextTurn } from './turn.ts';
import { countersOf, toughnessOf } from './characteristics.ts';
import {
  aliveFromActive,
  alivePlayers,
  battlefield,
  canAttach,
  becomeMonarch,
  nextAlive,
  defOf,
  destroy,
  emptyManaPool,
  hasKeyword,
  moveCard,
  removeFromCombat,
  isCreatureOnBattlefield,
  putIntoGraveyard,
  sacrifice,
  removeCounters,
  reject,
  newEvent,
  type Ctx,
} from './state.ts';
import { shuffleInPlace } from './rng.ts';
import { colorChoices, isLegendary } from './typerules.ts';
import { resumeResolving } from './stack.ts';
import type { CardDefinition, CardType, Color, EliminationReason, GameEvent, GameState, PlayerId } from './types.ts';

/**
 * A player leaving a multiplayer game takes everything they own with them
 * (rule 800.4a). Their spells leave the stack and their permanents are exiled
 * so the event log still shows where the cards went.
 */
function eliminatePlayer(ctx: Ctx, playerId: PlayerId, reason: EliminationReason): void {
  const s = ctx.s;
  const p = s.players[playerId]!;
  p.eliminated = true;
  p.manaPool = emptyManaPool();
  delete p.creatureScryMana;
  p.equipmentMana = emptyManaPool();
  p.noncreatureSpellMana = emptyManaPool();
  delete p.artifactMana;
  delete p.restrictedMana;
  if (s.resolving?.item.controller === playerId) {
    const item = s.resolving.item;
    s.resolving = null;
    if (item.kind === 'spell' && s.cards[item.card]!.zone === 'stack') moveCard(ctx, item.card, 'exile');
  }
  ctx.ev.push({ type: 'PlayerEliminated', player: playerId, reason });
  // Shinryu, Transcendent Rival: "When the chosen player loses the game, you win the game."
  const rival = battlefield(s).find((c) => c.rival === playerId && !c.phasedOut && !s.players[c.controller]!.eliminated && defOf(s, c).winsWhenRivalLoses);
  if (rival) for (const pid of alivePlayers(s)) if (pid !== rival.controller) s.players[pid]!.lostToEffect = true;

  for (const item of [...s.stack]) {
    if (item.kind === 'ability') {
      if (item.controller === playerId) s.stack.splice(s.stack.indexOf(item), 1);
      continue;
    }
    if (item.controller !== playerId && s.cards[item.card]!.owner !== playerId) continue;
    s.stack.splice(s.stack.indexOf(item), 1);
    moveCard(ctx, item.card, 'exile');
  }
  s.triggerQueue = s.triggerQueue.filter((t) => t.controller !== playerId);
  // Their phased-out permanents leave too.
  for (const pid of s.turnOrder) {
    for (const id of [...(s.players[pid]!.phasedOut ?? [])]) {
      const c = s.cards[id]!;
      if (c.owner === playerId || c.controller === playerId) moveCard(ctx, id, 'exile');
    }
  }
  for (const c of battlefield(s)) {
    if (c.owner === playerId || c.controller === playerId) moveCard(ctx, c.id, 'exile');
  }

  if (s.combat) {
    const onBattlefield = (id: string) => s.cards[id]!.zone === 'battlefield';
    s.combat.attacks = s.combat.attacks.filter((a) => a.defender !== playerId && onBattlefield(a.attacker));
    s.combat.blocks = s.combat.blocks.filter((b) => onBattlefield(b.blocker) && onBattlefield(b.attacker));
    s.combat.blockersPending = s.combat.blockersPending.filter((pid) => pid !== playerId);
  }
}

/**
 * Applies state-based actions until nothing changes, then ends the game if
 * one player or fewer remains. Returns true if anyone was eliminated.
 * `unscanned`: events not yet checked for triggers; a lore counter among
 * them means that Saga's chapter ability has already triggered.
 */
export function applyStateBasedActions(ctx: Ctx, unscanned: readonly GameEvent[] = []): boolean {
  // Ascend (rule 702.131b): ten or more permanents while you control one with ascend gives the city's blessing for good.
  const blessed = readOnly(ctx.s, () =>
    ctx.s.turnOrder.filter((pid) => {
      const p = ctx.s.players[pid]!;
      if (p.cityBlessing || p.eliminated) return false;
      const mine = battlefield(ctx.s).filter((c) => c.controller === pid && !c.phasedOut);
      return mine.length >= 10 && mine.some((c) => defOf(ctx.s, c).ascend);
    }),
  );
  for (const pid of blessed) ctx.s.players[pid]!.cityBlessing = true;
  const s = ctx.s;
  let eliminatedAny = false;
  for (;;) {
    let changed = false;
    for (const c of battlefield(s)) {
      const w = c.controlWhile;
      if (!w) continue;
      // Shield Broker: "for as long as it has a shield counter on it", whatever happens to the source.
      if (w.counter && countersOf(c, w.counter) > 0 && c.controller === w.controller) continue;
      const source = w.counter ? undefined : s.cards[w.source];
      // A phased-out source is treated as though it doesn't exist: the effect can't see it and ends (rule 702.26f).
      const stillThere = source?.zone === 'battlefield' && !source.phasedOut && (source.zoneChanges ?? 0) === w.sourceObject && (!w.attached || source.attachedTo === c.id);
      if (stillThere && source.controller === w.controller && c.controller === w.controller) continue;
      // Kitnap: another player has gained control of the Aura, so they control the creature it's still attached to.
      if (stillThere && w.attached && c.controller === w.controller && !s.players[source.controller]!.eliminated) {
        const from = c.controller;
        c.controller = w.controller = source.controller;
        c.summoningSick = true;
        removeFromCombat(s, c.id);
        ctx.ev.push({ type: 'ControlChanged', card: c.id, controller: source.controller, from });
        changed = true;
        continue;
      }
      delete c.controlWhile;
      if (c.controller !== w.controller) continue;
      const back = s.players[w.previous]?.eliminated ? c.owner : w.previous;
      if (back === c.controller) continue;
      const from = c.controller;
      c.controller = back;
      c.summoningSick = true;
      if (c.attachedTo) delete c.attachedTo;
      removeFromCombat(s, c.id);
      ctx.ev.push({ type: 'ControlChanged', card: c.id, controller: back, from });
      changed = true;
    }
    if (s.combat) for (const id of new Set([...s.combat.attacks.map(a=>a.attacker), ...s.combat.blocks.map(b=>b.blocker)])) {
      if (!isCreatureOnBattlefield(s,s.cards[id])) removeFromCombat(s,id);
    }
    // Toughness and damage are checked all at once, then the permanents leave together (rule 704.3).
    // A permanent still making its "as this enters" choice (copy, devour) hasn't finished entering yet (rule 614.1c):
    // a 0/0 Altered Ego isn't put into the graveyard before it becomes a copy or gets its counters.
    const entering = new Set(
      [...(s.pending.kind === 'chooseCards' ? [s.pending] : []), ...(s.resolving?.choiceQueue ?? [])].flatMap((q) => (q.enteringCard ? [q.enteringCard.card] : [])),
    );
    const leaving = () => {
      const zeroToughness: InstanceId[] = [];
      const lethal: InstanceId[] = [];
      for (const c of battlefield(s)) {
        if (!defOf(s, c).types.includes('creature') || entering.has(c.id)) continue;
        const toughness = toughnessOf(s, c);
        if (toughness <= 0) zeroToughness.push(c.id);
        else if ((c.damage >= toughness || (c.deathtouched && c.damage > 0)) && !hasKeyword(s, c, 'Indestructible')) {
          lethal.push(c.id);
        }
      }
      // A planeswalker with no loyalty is put into its owner's graveyard (rule 704.5i).
      const noLoyalty = battlefield(s).filter((c) => {
        if ((c.namedCounters?.loyalty ?? 0) > 0 || !defOf(s, c).types.includes('planeswalker')) return false;
        // Sanctum Lurker: "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty."
        return !battlefield(s).some((x) => x.controller === c.controller && !x.phasedOut && !!defOf(s, x).statics?.some((st) => st.planeswalkersSurviveZeroLoyalty));
      });
      return { zeroToughness, lethal, noLoyalty };
    };
    // Auras need a legal enchanted object; Equipment merely becomes unattached.
    // An Aura that entered without being cast is still choosing what it enchants (rule 303.4f).
    const unattached = () => {
      const choosingHost = new Set([
        ...(s.pending.kind === 'chooseCards' && s.pending.purpose === 'auraHost' && s.pending.attachCard ? [s.pending.attachCard] : []),
        ...(s.resolving?.choiceQueue ?? []).filter((q) => q.purpose === 'auraHost' && q.attachCard).map((q) => q.attachCard!),
      ]);
      const auras: InstanceId[] = [];
      const unattach: InstanceId[] = [];
      for (const c of battlefield(s)) {
        const def = defOf(s, c);
        if (def.subtypes?.includes('Aura') && !c.attachedTo && choosingHost.has(c.id)) continue;
        if (def.subtypes?.includes('Aura') && (!c.attachedTo || !canAttach(s, c, s.cards[c.attachedTo]))) auras.push(c.id);
        else if (c.attachedTo && !canAttach(s, c, s.cards[c.attachedTo])) unattach.push(c.id);
      }
      return { auras, unattach };
    };
    // Roles: a permanent with two or more Roles one player controls keeps only the newest of them (rule 303.7a).
    const rolesByHost = () => {
      const roles = new Map<string, InstanceId[]>();
      for (const c of battlefield(s)) {
        if (!c.attachedTo || !defOf(s, c).subtypes?.includes('Role')) continue;
        const key = `${c.attachedTo}|${c.controller}`;
        roles.set(key, [...(roles.get(key) ?? []), c.id]);
      }
      return roles;
    };
    // Each check only reads, so the three are made on this state together and each card's characteristics are
    // worked out once. A later check is made again only if an earlier one changed something.
    const first = readOnly(s, () => ({ leaving: leaving(), unattached: unattached(), roles: rolesByHost() }));
    const { zeroToughness, lethal, noLoyalty } = first.leaving;
    for (const c of noLoyalty) putIntoGraveyard(ctx, c.id);
    // Zero toughness isn't destruction, so indestructible doesn't help (rule 704.5f).
    for (const id of zeroToughness) putIntoGraveyard(ctx, id);
    for (const id of lethal) destroy(ctx, id);
    let moved = noLoyalty.length + zeroToughness.length + lethal.length > 0;
    if (moved) changed = true;

    // Checked all at once, then performed together (rule 704.3).
    const { auras, unattach } = moved ? readOnly(s, unattached) : first.unattached;
    for (const id of auras) { putIntoGraveyard(ctx, id); changed = moved = true; }
    for (const id of unattach) {
      const c = s.cards[id]!;
      if (c.zone !== 'battlefield') continue;
      delete c.attachedTo; delete c.attachedTimestamp; changed = moved = true;
    }

    const roles = moved ? readOnly(s, rolesByHost) : first.roles;
    for (const ids of roles.values()) {
      if (ids.length < 2) continue;
      const stamp = (id: InstanceId) => s.cards[id]!.attachedTimestamp ?? s.cards[id]!.enteredTimestamp ?? 0;
      const newest = ids.reduce((a, b) => (stamp(b) > stamp(a) ? b : a));
      for (const id of ids) if (id !== newest) { putIntoGraveyard(ctx, id); changed = true; }
    }

    // A Saga with at least its final chapter's lore counters, and no chapter ability waiting, is sacrificed (rule 714.4).
    for (const c of battlefield(s)) {
      // A final chapter is at least 1, so a permanent without lore counters is never one to sacrifice.
      if (!c.namedCounters?.lore) continue;
      const final = defOf(s, c).saga;
      if (!final || c.namedCounters.lore < final) continue;
      const waiting =
        unscanned.some((e) => e.type === 'CountersAdded' && e.card === c.id && e.counter === 'lore') ||
        s.stack.some((i) => i.kind === 'ability' && i.source === c.id) ||
        s.triggerQueue.some((t) => t.source === c.id) ||
        (s.resolving?.item.kind === 'ability' && s.resolving.item.source === c.id);
      if (waiting) continue;
      sacrifice(ctx, c.id);
      changed = true;
    }

    // +1/+1 and -1/-1 counters on the same permanent are removed in pairs (704.5q).
    for (const c of Object.values(s.cards)) {
      if (c.zone !== 'battlefield') continue;
      const pairs = Math.min(c.counters ?? 0, c.namedCounters?.['-1/-1'] ?? 0);
      if (pairs > 0) {
        removeCounters(ctx, c.id, '+1/+1', pairs);
        removeCounters(ctx, c.id, '-1/-1', pairs);
        changed = true;
      }
    }
    // Tokens that left the battlefield cease to exist (704.5d). They can only be where effects put them.
    for (const pid of s.turnOrder) {
      const p = s.players[pid]!;
      for (const id of [...p.graveyard, ...p.exile, ...p.hand, ...p.library]) {
        if (s.cards[id]!.isToken) moveCard(ctx, id, 'void', { silent: true });
      }
    }
    for (const pid of s.turnOrder) {
      const p = s.players[pid]!;
      if (p.eliminated) continue;
      const threshold = s.format.commanderDamageThreshold;
      const commanderDamage = threshold !== undefined && Object.values(p.commanderDamage).some((n) => n >= threshold);
      const reason: EliminationReason | null = p.conceded
        ? 'conceded'
        : p.lostToEffect
          ? 'effect'
        : p.life <= 0
          ? 'life'
          : (p.poison ?? 0) >= 10
            ? 'poison'
          : p.drewFromEmptyLibrary
            ? 'emptyLibrary'
            : commanderDamage
              ? 'commanderDamage'
              : null;
      // Darksteel Angel: "You can't lose the game" (conceding still works, rule 104.3a).
      const cantLose = reason && reason !== 'conceded' && (p.cantLoseTurn === s.turnNumber || battlefield(s).some((c) => c.controller === pid && !c.phasedOut && defOf(s, c).statics?.some((st) => st.controllerCantLose)));
      if (reason && !cantLose) {
        eliminatePlayer(ctx, pid, reason);
        eliminatedAny = true;
        changed = true;
      }
    }
    if (s.monarch && s.players[s.monarch]!.eliminated) {
      const living = alivePlayers(s);
      if (living.length) becomeMonarch(ctx, s.players[s.activePlayer]!.eliminated ? nextAlive(s, s.activePlayer) : s.activePlayer);
      else delete s.monarch;
    }
    if (!changed) break;
  }

  const alive = alivePlayers(s);
  if (alive.length <= 1 && s.pending.kind !== 'gameOver') {
    s.winner = alive[0] ?? null;
    s.pending = { kind: 'gameOver' };
    ctx.ev.push({ type: 'GameEnded', winner: s.winner });
  }
  return eliminatedAny;
}

/**
 * After eliminations, makes sure the game waits on a decision that still exists. `left`: the players who just left.
 * The turn goes on even if its active player left (rule 800.4): decisions only they made are skipped.
 */
function repairPending(ctx: Ctx, left: ReadonlySet<PlayerId>): void {
  const s = ctx.s;
  const pending = s.pending;
  switch (pending.kind) {
    case 'priority': {
      // Rule 800.4a: if the player who left had priority, it passes to the next player in turn order. Passes made by
      // players still in the game still count (rule 117.4), so a round isn't started over.
      const before = s.turnOrder.filter((id) => !s.players[id]!.eliminated || left.has(id));
      const at = before.indexOf(pending.player);
      let passes = 0;
      for (let k = 1; k <= Math.min(pending.passes, before.length - 1); k++) {
        if (!s.players[before[(at - k + before.length) % before.length]!]!.eliminated) passes++;
      }
      const holder = s.players[pending.player]!.eliminated ? nextAlive(s, pending.player) : pending.player;
      s.pending = { kind: 'priority', player: holder, passes };
      break;
    }
    case 'declareAttackers':
      // The active player left before declaring attackers: nobody attacks.
      if (s.players[pending.player]!.eliminated) {
        s.combat = null;
        enterStep(ctx, 'endCombat');
      }
      break;
    case 'declareBlockers':
      nextBlockerDecision(ctx);
      break;
    case 'assignCombatDamage':
      // Its blockers may have left with their controller: asked again for what's left, or the damage is dealt.
      resumeCombatDamage(ctx);
      break;
    case 'chooseModes':
    case 'chooseTargets':
      // The trigger left the queue with its controller; carry on placing the rest.
      if (s.players[pending.player]!.eliminated) givePriority(ctx, pending.then);
      break;
    case 'decide':
      if (s.stack.at(-1)?.id !== pending.item) givePriority(ctx, s.activePlayer);
      break;
    case 'copyCreature':
      if (!s.resolving) givePriority(ctx, s.activePlayer);
      break;
    case 'chooseOpponent':
      if (!s.resolving) givePriority(ctx, s.activePlayer);
      else pending.opponents = pending.opponents.filter(id => !s.players[id]!.eliminated);
      break;
    case 'chooseCopyTargets':
      if (!s.resolving || s.players[pending.player]!.eliminated) givePriority(ctx, s.activePlayer);
      break;
    case 'chooseDefender':
      if (!s.resolving) givePriority(ctx, s.activePlayer);
      else pending.defenders = pending.defenders.filter((id) => !s.players[id]!.eliminated);
      break;
    case 'chooseMana':
      if (!s.resolving) givePriority(ctx, s.activePlayer);
      else if (s.players[pending.player]!.eliminated) { givePriority(ctx, s.activePlayer); resumeResolving(ctx); }
      break;
    case 'exileTop':
    case 'surveil':
      // The resolving spell or ability left with its controller.
      if (!s.resolving) givePriority(ctx, s.activePlayer);
      break;
    case 'chooseCards':
      // Dredge's question comes before an action: a player left, so the game goes back to before it.
      if (pending.purpose === 'dredge' && pending.resume) {
        s.pending = pending.resume;
        delete s.replayAfterChoice;
        delete s.darknessChoices;
        delete s.miracleChoices;
        delete s.lengChoices;
        delete s.landEntryChoices;
        delete s.dredgeChoices;
        repairPending(ctx, left);
        break;
      }
      // A player who left doesn't choose; the spell or ability carries on without them.
      // The active player left while discarding to hand size: the cleanup step goes on without them.
      if (pending.purpose === 'handSize') {
        if (s.players[pending.player]!.eliminated) cleanupWithoutActivePlayer(ctx);
        break;
      }
      // The entering spell left the stack, or its controller left the game.
      if ((pending.purpose === 'copyOnEntry' || pending.purpose === 'removeCountersOnEntry' || pending.purpose === 'devourOnEntry') && pending.item !== undefined) {
        if (s.stack.at(-1)?.id !== pending.item || s.players[pending.player]!.eliminated) givePriority(ctx, s.activePlayer);
        break;
      }
      if (!s.resolving) givePriority(ctx, s.activePlayer);
      else if (s.players[pending.player]!.eliminated) {
        if (pending.purpose === 'fateBottom') { s.resolving.choiceQueue = []; s.resolving.next--; }
        resumeResolving(ctx);
      }
      break;
    case 'chooseLegend':
    case 'commanderZone':
      if (s.players[pending.player]!.eliminated) givePriority(ctx, s.activePlayer);
      break;
    case 'chooseOption':
      // A question asked before an action (Moonlit Meditation, the Darkness Crystals, miracle, Library of Leng, "as this
      // land enters, you may pay 2 life / reveal"): a player left, so the game goes back to before it.
      if (pending.firstTokens || pending.darkness || pending.miracle || pending.leng || pending.landEntry) {
        s.pending = pending.resume;
        delete s.replayAfterChoice;
        delete s.darknessChoices;
        delete s.miracleChoices;
        delete s.lengChoices;
        delete s.landEntryChoices;
        delete s.dredgeChoices;
        repairPending(ctx, left);
      } else if (pending.forResolution) {
        // Chosen as a spell or ability resolves: it left with its controller (rule 800.4a),
        // or the player choosing left and it goes on without them (the next voter votes).
        if (!s.resolving) givePriority(ctx, s.activePlayer);
        else if (s.players[pending.player]!.eliminated) {
          const r = s.resolving;
          if (r.voteQueue) r.voteQueue = r.voteQueue.filter((id) => !s.players[id]!.eliminated);
          const next = pending.forResolution === 'vote' ? r.voteQueue?.shift() : undefined;
          if (next) s.pending = { ...pending, player: next };
          else {
            s.pending = pending.resume;
            resumeResolving(ctx);
          }
        }
      }
      break;
  }
}

/**
 * Legend rule (704.5j): a player who controls two or more legendary
 * permanents with the same name chooses one to keep. Asks the first such
 * player in turn order, starting with the active player. Returns true if the
 * game is now waiting on that choice.
 */
/** "As this enters, choose a color": asks the controller of the first permanent waiting on that choice. */
function checkColorChoice(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.pending.kind === 'chooseColor' || s.pending.kind === 'gameOver') return s.pending.kind === 'chooseColor';
  // The printed (or copied) card has the choice if the permanent does: effects remove it (loses all abilities), never add it.
  const c = battlefield(s).find((x) => !x.chosenColor && !x.phasedOut && copiableDefinition(s, x).chooseColorAsEnters && defOf(s, x).chooseColorAsEnters);
  if (!c) return false;
  s.pending = { kind: 'chooseColor', player: c.controller, card: c.id, resume: s.pending };
  return true;
}

/** "As this enters, choose a card type" (Cloud Key): asks the controller of the first permanent waiting on that choice. */
function checkCardTypeChoice(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.pending.kind === 'chooseCardType' || s.pending.kind === 'gameOver') return s.pending.kind === 'chooseCardType';
  const c = battlefield(s).find((x) => !x.chosenCardType && !x.phasedOut && copiableDefinition(s, x).chooseCardTypeAsEnters?.length && defOf(s, x).chooseCardTypeAsEnters?.length);
  if (!c) return false;
  s.pending = { kind: 'chooseCardType', player: c.controller, card: c.id, options: [...defOf(s, c).chooseCardTypeAsEnters!], resume: s.pending };
  return true;
}

/** "As this enters, choose Mardu or Jeskai" (a Siege): asks the controller of the first permanent waiting on that choice. */
function checkOptionChoice(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.pending.kind === 'chooseOption' || s.pending.kind === 'gameOver') return s.pending.kind === 'chooseOption';
  const asEnters = (d: CardDefinition) => !!(d.chooseOptionAsEnters?.length || d.chooseLandNameAsEnters || d.chooseCreatureTypeAsEnters);
  const c = battlefield(s).find((x) => !x.chosenOption && !x.phasedOut && asEnters(copiableDefinition(s, x)) && asEnters(defOf(s, x)));
  if (!c) return false;
  const options = defOf(s, c).chooseOptionAsEnters ?? (defOf(s, c).chooseCreatureTypeAsEnters ? ALL_CREATURE_TYPES : landNames(s));
  s.pending = { kind: 'chooseOption', player: c.controller, card: c.id, options: [...options], resume: s.pending };
  return true;
}

/**
 * Land card names to choose from (Petrified Hamlet): the basic lands and
 * every land card in a public zone. Everyone sees the options, so cards in
 * hands and libraries (even the chooser's own) aren't offered.
 */
function landNames(s: GameState): string[] {
  const names = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);
  for (const c of Object.values(s.cards)) {
    if (!['battlefield', 'graveyard', 'exile', 'command'].includes(c.zone) || c.faceDown || c.isToken) continue;
    const def = defOf(s, c);
    if (def.types.includes('land')) names.add(def.name);
  }
  return [...names].sort();
}

export function chooseOption(ctx: Ctx, playerId: PlayerId, option: string): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseOption' || pending.player !== playerId) reject('You are not choosing an option right now.');
  if (!pending.options.includes(option)) reject(`Choose one of: ${pending.options.join(', ')}.`);
  s.cards[pending.card]!.chosenOption = option;
  ctx.ev.push({ type: 'OptionChosen', player: playerId, card: pending.card, option });
  s.pending = pending.resume;
}

export function chooseCardType(ctx: Ctx, playerId: PlayerId, cardType: CardType): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseCardType' || pending.player !== playerId) reject('You are not choosing a card type right now.');
  if (!pending.options.includes(cardType)) reject(`Choose one of: ${pending.options.join(', ')}.`);
  s.cards[pending.card]!.chosenCardType = cardType;
  s.pending = pending.resume;
}

export function chooseColor(ctx: Ctx, playerId: PlayerId, color: Color): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseColor' || pending.player !== playerId) reject('You are not choosing a color right now.');
  if (!colorChoices(s, pending.card).includes(color)) reject(`Choose one of: ${colorChoices(s, pending.card).join(', ')}.`);
  s.cards[pending.card]!.chosenColor = color;
  s.pending = pending.resume;
}

function checkLegendRule(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.pending.kind === 'chooseLegend' || s.pending.kind === 'gameOver') return s.pending.kind === 'chooseLegend';
  for (const pid of aliveFromActive(s)) {
    if (s.players[pid]!.legendRuleOffTurn === s.turnNumber) continue;
    const byName = new Map<string, string[]>();
    for (const id of s.players[pid]!.battlefield) {
      const c = s.cards[id]!;
      // Effects never make a permanent legendary (the printed or copied card is), only take it away.
      if (c.controller !== pid || !isLegendary(copiableDefinition(s, c)) || !isLegendary(defOf(s, c))) continue;
      const name = defOf(s, c).name;
      byName.set(name, [...(byName.get(name) ?? []), id]);
    }
    for (const [name, cards] of byName) {
      if (cards.length < 2) continue;
      s.pending = { kind: 'chooseLegend', player: pid, name, cards, resume: s.pending };
      return true;
    }
  }
  return false;
}

/**
 * A commander that went to a graveyard, exile, a hand or a library: its
 * owner chooses whether to move it to the command zone (rules 903.9a-b).
 * Returns true if the game is now waiting on that choice.
 */
function checkCommanderZone(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.pending.kind === 'commanderZone') return true;
  if (s.pending.kind === 'gameOver') return false;
  for (const pid of aliveFromActive(s)) {
    const p = s.players[pid]!;
    for (const zone of ['graveyard', 'exile', 'hand', 'library'] as const) {
      const id = p[zone].find((x) => s.cards[x]!.isCommander && !s.cards[x]!.commanderStays);
      if (id) {
        s.pending = { kind: 'commanderZone', player: pid, card: id, zone, resume: s.pending };
        return true;
      }
    }
  }
  return false;
}

/** The CommanderZone action: to the command zone, or leave it where it went. */
export function chooseCommanderZone(ctx: Ctx, playerId: PlayerId, toCommand: boolean): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'commanderZone' || pending.player !== playerId) reject('You have no commander to move right now.');
  const c = s.cards[pending.card]!;
  ctx.ev.push({ type: 'CommanderZoneChosen', player: playerId, card: c.id, from: c.zone, toCommand });
  if (toCommand) {
    if (c.zone === 'library') shuffleInPlace(s, s.players[c.owner]!.library);
    moveCard(ctx, c.id, 'command');
  } else {
    c.commanderStays = true;
  }
  s.pending = pending.resume;
}

/** The ChooseLegend action: keep one, and the others go to the graveyard. */
export function chooseLegend(ctx: Ctx, playerId: PlayerId, keep: string): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'chooseLegend' || pending.player !== playerId) reject('You are not choosing a legend right now.');
  if (!pending.cards.includes(keep)) reject(`Choose one of your ${pending.name} permanents to keep.`);
  const others = pending.cards.filter((id) => id !== keep && s.cards[id]!.zone === 'battlefield');
  ctx.ev.push({ type: 'LegendChosen', player: playerId, kept: keep, others });
  // Not destruction, so indestructible doesn't help (rule 704.5j).
  for (const id of others) putIntoGraveyard(ctx, id);
  s.pending = pending.resume;
}

/**
 * Runs before anyone makes the next decision (rule 117.5): state-based
 * actions, then triggered abilities go on the stack. Also repairs whose
 * decision it is after eliminations.
 */
export function stabilize(ctx: Ctx, opts: { holdTriggers?: boolean } = {}): void {
  const s = ctx.s;
  let scanned = 0;
  // Repeats also cover the next turn after an uneventful cleanup.
  // The guard protects against a failure to settle.
  for (let guard = 0; guard < 64; guard++) {
    // State-based actions are performed at the same time, as one event (rule 704.3), after what led to them.
    newEvent(ctx);
    const beforeSba = ctx.ev.length;
    const eliminated = applyStateBasedActions(ctx, ctx.ev.slice(scanned));
    if (s.cleanupCheck && ctx.ev.length > beforeSba) s.cleanupNeedsPriority = true;
    if (s.pending.kind === 'gameOver') return;
    if (isMulliganing(s)) {
      // No turn has started yet: just skip anyone who left.
      repairMulligans(ctx);
      if (isMulliganing(s)) return;
      scanned = ctx.ev.length;
      continue;
    }
    // A player who left: the game goes on, their turn too if it's theirs (rule 800.4).
    if (eliminated) repairPending(ctx, new Set(ctx.ev.slice(beforeSba).flatMap((e) => (e.type === 'PlayerEliminated' ? [e.player] : []))));
    detectTriggers(ctx, ctx.ev.slice(scanned), scanned);
    scanned = ctx.ev.length;
    // These need a choice; triggers go on the stack after it's made.
    if (checkCommanderZone(ctx) || checkLegendRule(ctx) || checkColorChoice(ctx) || checkCardTypeChoice(ctx) || checkOptionChoice(ctx)) {
      if (s.cleanupCheck) s.cleanupNeedsPriority = true;
      return;
    }
    if (s.pending.kind === 'priority' && s.triggerQueue.length > 0) {
      if (opts.holdTriggers) s.triggersHeld = true;
      else placeTriggers(ctx, s.pending.player);
    }
    if (s.triggerQueue.length === 0) delete s.triggersHeld;
    if (s.cleanupCheck) {
      if (s.cleanupNeedsPriority || s.stack.length > 0 || s.triggerQueue.length > 0 || s.pending.kind !== 'priority') {
        delete s.cleanupCheck;
        delete s.cleanupNeedsPriority;
      } else {
        startNextTurn(ctx);
        continue;
      }
    }
    return;
  }
  throw new Error('stabilize did not settle');
}

/**
 * "Choose a creature type" as a permanent enters (Three Tree City, Patchwork Banner, Secluded Courtyard): any creature type (rule
 * 205.3m), not only those on cards in play. The list is fixed and alphabetical, so offering it reveals nothing.
 */
const ALL_CREATURE_TYPES: readonly string[] = [...CREATURE_SUBTYPES].sort();
