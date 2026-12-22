// The engine is a pure function: (state, action) -> (newState, events).
// The input state is never mutated.

import { assignCombatDamage, declareAttackers, declareBlockers } from './combat.ts';
import { chooseCardType, chooseOption, chooseCommanderZone, chooseColor, chooseLegend, stabilize } from './sba.ts';
import { chooseCopy, chooseResolutionOption, chooseEntryCopy, chooseEntryCounters, chooseDevour, activateAbility, activateManaAbility, castSpell, decide, foretell, suspend, playLand, chooseMana, exileTop, surveil, chooseCards, chooseDefender, chooseOpponent, chooseCopyTargets } from './stack.ts';
import { chooseTriggerModes, chooseTriggerTargets, orderTriggers, placeTriggers } from './triggers.ts';
import { chooseDredge, discardToHandSize, passPriority } from './turn.ts';
import { bottomCards, mulligan } from './mulligan.ts';
import { changeLife, cloneState, DarknessQuestion, dealDamage, DredgeQuestion, FirstTokensQuestion, LandEntryQuestion, LengQuestion, MiracleQuestion, moveCard, reject, RuleError, type Ctx } from './state.ts';
import { randomInt } from './rng.ts';
import { MANA_TYPES, type Action, type ActionResult, type GameState, type ManaPool, type ManaType } from './types.ts';

function requirePriority(s: GameState, playerId: string): void {
  if (s.pending.kind !== 'priority' || s.pending.player !== playerId) reject('You do not have priority.');
}

/**
 * "You may cast that card" with no duration (Quistis Trepe, Buster Sword,
 * Vaan, Jodah, Gix, Mizzix's Mastery) means while the ability resolves. The
 * engine offers it right after instead: the permission lasts until that
 * player does anything else (passing, another spell, land or ability). Casting
 * or playing one of those cards keeps the rest (Gix plays several in a row).
 */
function dropImmediatePermissions(ctx: Ctx, action: Action): void {
  const s = ctx.s;
  if (!['PassPriority', 'PlayLand', 'CastSpell', 'ActivateAbility', 'Foretell'].includes(action.type)) return;
  const who = action.player;
  const usedCard = action.type === 'CastSpell' || action.type === 'PlayLand' ? s.cards[action.card] : undefined;
  const usesImmediate = !!usedCard && (usedCard.castPermission?.immediate || usedCard.playableFromExile?.immediate || (s.castGroups ?? []).some((g) => g.immediate && g.player === who && g.cards.some((ref) => ref.card === usedCard.id)));
  if (usesImmediate) return;
  // Kefka: done casting, so "then each player who owns a spell you cast this way loses life equal to its mana value".
  const owed = (s.deferredOwnerLoss ?? []).filter((d) => d.by === who);
  if (owed.length) {
    s.deferredOwnerLoss = (s.deferredOwnerLoss ?? []).filter((d) => d.by !== who);
    if (!s.deferredOwnerLoss.length) delete s.deferredOwnerLoss;
    for (const d of owed) if (!s.players[d.owner]!.eliminated) changeLife(ctx, d.owner, -d.amount);
  }
  for (const c of Object.values(s.cards)) {
    if (c.castPermission?.immediate && c.castPermission.player === who) {
      // Discover: a card not cast goes to its owner's hand.
      const toHand = c.castPermission.orHand && c.zone === 'exile';
      // Cascade, Jodah, Herald of Amity: on the bottom with the rest, in a random order.
      const toBottom = c.zone === 'exile' ? c.castPermission.orBottom : undefined;
      const orDamage = c.castPermission.orDamage;
      delete c.castPermission;
      if (toHand) moveCard(ctx, c.id, 'hand');
      if (toBottom !== undefined) putOnBottomAmong(ctx, c.id, toBottom);
      // Chandra, Torch of Defiance: "If you don't [cast it], Chandra deals 2 damage to each opponent."
      if (orDamage) for (const pid of s.turnOrder) if (pid !== who && !s.players[pid]!.eliminated) dealDamage(ctx, orDamage.source, { kind: 'player', player: pid }, orDamage.amount, false);
    }
    if (c.playableFromExile?.immediate && c.playableFromExile.player === who) delete c.playableFromExile;
  }
  if (s.castGroups?.some((g) => g.immediate && g.player === who)) s.castGroups = s.castGroups.filter((g) => !(g.immediate && g.player === who));
}

/** Puts a card on the bottom of its owner's library, in a random place among the `among` cards just put there. */
function putOnBottomAmong(ctx: Ctx, id: string, among: number): void {
  const s = ctx.s;
  moveCard(ctx, id, 'library');
  const library = s.players[s.cards[id]!.owner]!.library;
  if (s.cards[id]!.zone !== 'library' || !library.includes(id)) return;
  library.splice(library.indexOf(id), 1);
  library.splice(library.length - randomInt(s, Math.min(among, library.length) + 1), 0, id);
}

/** A `keepMana` amount: whole numbers of W, U, B, R, G or C. */
function keepManaAmounts(keep: unknown): Partial<ManaPool> {
  if (!keep || typeof keep !== 'object' || Array.isArray(keep)) reject('Choose the mana to keep as amounts of {W}, {U}, {B}, {R}, {G} or {C}.');
  const out: Partial<ManaPool> = {};
  for (const [k, n] of Object.entries(keep)) {
    if (!(MANA_TYPES as readonly string[]).includes(k) || !Number.isInteger(n) || (n as number) < 0) reject('Choose the mana to keep as amounts of {W}, {U}, {B}, {R}, {G} or {C}.');
    out[k as ManaType] = n as number;
  }
  return out;
}

export function applyAction(state: GameState, action: Action): ActionResult {
  if (state.pending.kind === 'gameOver') return { ok: false, error: 'The game is over.' };
  const asked = state.pending;
  if (action.type === 'ChooseOption' && asked.kind === 'chooseOption' && (asked.firstTokens || asked.darkness || asked.miracle || asked.leng || asked.landEntry) && state.replayAfterChoice) {
    // Moonlit Meditation's or the Darkness Crystals' answer: remember it, then apply again the action it was asked in.
    if (asked.player !== action.player) return { ok: false, error: 'You are not choosing an option right now.' };
    const at = asked.options.indexOf(action.option);
    if (at < 0) return { ok: false, error: `Choose one of: ${asked.options.join(', ')}.` };
    const s = cloneState(state);
    const replay = s.replayAfterChoice!;
    delete s.replayAfterChoice;
    if (asked.firstTokens) s.players[action.player]!.firstTokensChoice = { turn: asked.firstTokens.turn, aura: asked.firstTokens.auras[at] ?? null };
    if (asked.darkness) s.darknessChoices = [...(s.darknessChoices ?? []), { creature: asked.darkness.creature, object: asked.darkness.object, crystal: asked.darkness.crystals[at] ?? null }];
    if (asked.miracle) s.miracleChoices = [...(s.miracleChoices ?? []), { card: asked.card, object: asked.miracle.object, reveal: at === 0 }];
    if (asked.leng) s.lengChoices = [...(s.lengChoices ?? []), { card: asked.card, object: asked.leng.object, top: at === 1 }];
    if (asked.landEntry) s.landEntryChoices = [...(s.landEntryChoices ?? []), { card: asked.card, object: asked.landEntry.object, accept: at === 0 }];
    s.pending = structuredClone(asked.resume);
    const chosen = { type: 'OptionChosen' as const, player: action.player, card: asked.card, option: action.option };
    const again = applyAction(s, replay);
    // It worked before the question, so it works again; if not, the action is dropped and the game goes on from before it.
    return again.ok ? { ...again, events: [chosen, ...again.events] } : { ok: true, state: s, events: [chosen] };
  }
  if (action.type === 'ChooseCards' && asked.kind === 'chooseCards' && asked.purpose === 'dredge' && asked.resume && state.replayAfterChoice) {
    // Dredge's answer for the draw it was asked in: remember it, then apply again the action that draws.
    if (asked.player !== action.player) return { ok: false, error: 'You are not choosing whether to dredge.' };
    const cards = Array.isArray(action.cards) ? action.cards : [];
    if (!Array.isArray(action.cards) || cards.length > 1 || cards.some((id) => !asked.cards.includes(id))) return { ok: false, error: 'Choose one card to dredge, or none to draw.' };
    const s = cloneState(state);
    const replay = s.replayAfterChoice!;
    delete s.replayAfterChoice;
    s.dredgeChoices = [...(s.dredgeChoices ?? []), { player: action.player, card: cards[0] ?? null }];
    s.pending = structuredClone(asked.resume);
    const again = applyAction(s, replay);
    // It worked before the question, so it works again; if not, the action is dropped and the game goes on from before it.
    if (again.ok) return again;
    delete s.dredgeChoices;
    return { ok: true, state: s, events: [] };
  }
  const ctx: Ctx = { s: cloneState(state), ev: [], ask: true };
  const s = ctx.s;
  try {
    const p = s.players[action.player];
    if (!p) reject(`Unknown player "${action.player}".`);
    if (p.eliminated) reject('You have left the game.');

    // Triggers held from mana abilities: anything but casting, activating or more mana puts
    // them on the stack first, and the player gets priority back instead (rule 117.3c).
    const continuesPaying = ['ActivateManaAbility', 'CastSpell', 'ActivateAbility', 'Concede'].includes(action.type);
    if (s.triggersHeld && !continuesPaying && s.pending.kind === 'priority' && s.pending.player === action.player) {
      delete s.triggersHeld;
      placeTriggers(ctx, action.player);
      stabilize(ctx);
      return { ok: true, state: s, events: ctx.ev };
    }

    dropImmediatePermissions(ctx, action);

    // "Keep this mana floating": what the action pays for is paid from the rest (rule 601.2h).
    const keep = (action as { keepMana?: unknown }).keepMana;
    if (keep !== undefined) {
      ctx.keepMana = keepManaAmounts(keep);
      ctx.keepManaPlayer = action.player;
    }

    switch (action.type) {
      case 'CopyCreature':
        chooseCopy(ctx, action.player, action.accept);
        break;
      case 'ChooseOpponent':
        chooseOpponent(ctx, action.player, action.opponent);
        break;
      case 'Concede':
        // Allowed at any time, not only with priority (rule 104.3a).
        p.conceded = true;
        break;
      case 'PassPriority':
        requirePriority(s, action.player);
        passPriority(ctx, action.player);
        break;
      case 'PlayLand':
        requirePriority(s, action.player);
        playLand(ctx, action.player, action.card, action.reveal);
        s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      case 'CastSpell':
        requirePriority(s, action.player);
        castSpell(ctx, action.player, action.card, action.targets, {
          ...(action.mode !== undefined ? { mode: action.mode } : {}),
          ...(action.modes ? { modes: action.modes } : {}),
          ...(action.costCards ? { costCards: action.costCards } : {}),
          ...(action.alternative ? { alternative: true } : {}),
          ...(action.adventure ? { adventure: true } : {}),
          ...(action.faceDown ? { faceDown: true } : {}),
          ...(action.x !== undefined ? { x: action.x } : {}),
          ...(action.convoke ? { convoke: action.convoke } : {}),
          ...(action.convokePays ? { convokePays: action.convokePays } : {}),
          ...(action.improvise ? { improvise: action.improvise } : {}),
          ...(action.delve ? { delve: action.delve } : {}),
          ...(action.graveyardSource ? { graveyardSource: action.graveyardSource } : {}),
          ...(action.forageCast ? { forageCast: true } : {}),
          ...(action.permanentType ? { permanentType: action.permanentType } : {}),
          ...(action.lifeForB !== undefined ? { lifeForB: action.lifeForB } : {}),
          ...(action.lifeForPhyrexian ? { lifeForPhyrexian: action.lifeForPhyrexian } : {}),
          ...(action.sacrificeLand ? { sacrificeLand: action.sacrificeLand } : {}),
          ...(action.castGroup !== undefined ? { castGroup: action.castGroup } : {}),
          ...(action.freeCastSource ? { freeCastSource: action.freeCastSource } : {}),
          ...(action.payNormally ? { payNormally: true } : {}),
          ...(action.kicks ? { kicks: action.kicks } : {}),
          ...(action.offspring ? { offspring: true } : {}),
          ...(action.gift ? { gift: action.gift } : {}),
          ...(action.tapCreatures ? { tapCreatures: action.tapCreatures } : {}),
          ...(action.casualty !== undefined ? { casualty: action.casualty } : {}),
          ...(action.division ? { division: action.division } : {}),
        });
        s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      case 'ActivateManaAbility':
        // Mana abilities also work while deciding whether to pay a cost, or paying to attack (rule 605.3a).
        // And while choosing whether to pay to keep a spell from being countered (Syncopate).
        const payingToKeep = s.pending.kind === 'chooseCards' && s.pending.purpose === 'payToAvoidCounter';
        if ((s.pending.kind === 'decide' || s.pending.kind === 'declareAttackers' || payingToKeep) && 'player' in s.pending && s.pending.player === action.player) {
          activateManaAbility(ctx, action.player, action.card, action.mana, action.output, action.payWith, action.tapCreature, action.grantedBy, action.sacrifice, action.mix, action.costCards);
          break;
        }
        requirePriority(s, action.player);
        activateManaAbility(ctx, action.player, action.card, action.mana, action.output, action.payWith, action.tapCreature, action.grantedBy, action.sacrifice, action.mix, action.costCards);
        s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      case 'PayLifeForMana': {
        // Like a mana ability: also while deciding whether to pay a cost or paying to attack.
        const p = s.players[action.player]!;
        if (p.lifeManaTurn !== s.turnNumber) reject('You can pay life for mana only after casting Channel this turn.');
        if (p.life < 1) reject("You don't have enough life to pay.");
        const payingToKeep = s.pending.kind === 'chooseCards' && s.pending.purpose === 'payToAvoidCounter';
        const elsewhere = (s.pending.kind === 'decide' || s.pending.kind === 'declareAttackers' || payingToKeep) && 'player' in s.pending && s.pending.player === action.player;
        if (!elsewhere) requirePriority(s, action.player);
        changeLife(ctx, action.player, -1);
        // No card is the source of this mana.
        s.players[action.player]!.manaPool.C += 1;
        if (!elsewhere) s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      }
      case 'Suspend':
        requirePriority(s, action.player);
        suspend(ctx, action.player, action.card);
        s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      case 'Foretell':
        requirePriority(s, action.player);
        foretell(ctx, action.player, action.card);
        s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      case 'ActivateAbility':
        requirePriority(s, action.player);
        activateAbility(ctx, action.player, action.card, action.ability, action.targets, action.costCards, action.x, action.counterKind, action.counterRemovals, action.mode, action.lifeForPhyrexian);
        s.pending = { kind: 'priority', player: action.player, passes: 0 };
        break;
      case 'ChooseMana':
        chooseMana(ctx, action.player, action.mana);
        break;
      case 'ExileTop':
        exileTop(ctx, action.player, action.exile);
        break;
      case 'Surveil':
        surveil(ctx, action.player, action.toGraveyard);
        break;
      case 'ChooseLegend':
        chooseLegend(ctx, action.player, action.keep);
        break;
      case 'ChooseCardType':
        chooseCardType(ctx, action.player, action.cardType);
        break;
      case 'ChooseOption':
        if (ctx.s.pending.kind === 'chooseOption' && ctx.s.pending.forResolution) chooseResolutionOption(ctx, action.player, action.option);
        else chooseOption(ctx, action.player, action.option);
        break;
      case 'ChooseColor':
        chooseColor(ctx, action.player, action.color);
        break;
      case 'CommanderZone':
        chooseCommanderZone(ctx, action.player, action.toCommand);
        break;
      case 'Mulligan':
        mulligan(ctx, action.player, action.keep);
        break;
      case 'ChooseCards':
        if (s.pending.kind === 'chooseCards' && s.pending.purpose === 'handSize') discardToHandSize(ctx, action.player, action.cards);
        else if (s.pending.kind === 'chooseCards' && s.pending.purpose === 'dredge') chooseDredge(ctx, action.player, action.cards);
        else if (s.pending.kind === 'chooseCards' && s.pending.purpose === 'copyOnEntry' && s.pending.item) chooseEntryCopy(ctx, action.player, action.cards);
        else if (s.pending.kind === 'chooseCards' && s.pending.purpose === 'removeCountersOnEntry' && s.pending.item) chooseEntryCounters(ctx, action.player, action.cards);
        else if (s.pending.kind === 'chooseCards' && s.pending.purpose === 'devourOnEntry' && s.pending.item) chooseDevour(ctx, action.player, action.cards);
        else chooseCards(ctx, action.player, action.cards);
        break;
      case 'BottomCards':
        bottomCards(ctx, action.player, action.cards);
        break;
      case 'ChooseTargets':
        if (s.pending.kind === 'chooseCopyTargets') chooseCopyTargets(ctx, action.player, action.targets);
        else chooseTriggerTargets(ctx, action.player, action.targets, action.division);
        break;
      case 'ChooseDefender':
        chooseDefender(ctx, action.player, action.defender);
        break;
      case 'ChooseModes':
        chooseTriggerModes(ctx, action.player, action.modes);
        break;
      case 'OrderTriggers':
        orderTriggers(ctx, action.player, action.order);
        break;
      case 'Decide':
        decide(ctx, action.player, action.accept, action.x);
        break;
      case 'DeclareAttackers':
        declareAttackers(ctx, action.player, action.attacks);
        break;
      case 'DeclareBlockers':
        declareBlockers(ctx, action.player, action.blocks);
        break;
      case 'AssignCombatDamage':
        assignCombatDamage(ctx, action.player, action.attacker, action.amounts, action.toDefender ?? 0);
        break;
      default:
        reject(`Unknown action type "${(action as { type: string }).type}".`);
    }
    // Abilities that trigger while you pay for something (a Treasure sacrificed for mana) wait
    // until the spell is cast, then go on the stack above it (rule 601.2i).
    stabilize(ctx, { holdTriggers: action.type === 'ActivateManaAbility' });
    // A card revealed on its way into a hand stays known to everyone while it's there: revealed by this action, or
    // earlier while the same spell or ability resolves (Satyr Wayfinder's top four, then the land chosen from them).
    const revealedNow = ctx.ev.flatMap((e) => (e.type === 'CardRevealed' ? [e.card] : []));
    for (const id of new Set([...(state.resolving?.revealed ?? []), ...revealedNow])) if (s.cards[id]?.zone === 'hand') s.cards[id]!.revealedInHand = true;
    if (s.resolving && revealedNow.length) s.resolving.revealed = [...new Set([...(s.resolving.revealed ?? []), ...revealedNow.filter((id) => s.cards[id]?.zone === 'library')])];
    return { ok: true, state: s, events: ctx.ev };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    if (e instanceof FirstTokensQuestion) {
      // Asked before the action happens; nothing of it is applied yet.
      const s = cloneState(state);
      s.pending = { kind: 'chooseOption', player: e.player, card: e.auras[0]!, options: e.options, resume: structuredClone(state.pending), firstTokens: { auras: e.auras, turn: e.turn } };
      s.replayAfterChoice = action;
      return { ok: true, state: s, events: [] };
    }
    if (e instanceof LengQuestion) {
      // Asked as the card is discarded, before anything of the action is applied; earlier answers in the same action stay.
      const s = cloneState(state);
      s.pending = { kind: 'chooseOption', player: e.player, card: e.card, options: [...e.options], resume: structuredClone(state.pending), leng: { object: e.object } };
      s.replayAfterChoice = action;
      return { ok: true, state: s, events: [] };
    }
    if (e instanceof LandEntryQuestion) {
      // Asked as the land is put onto the battlefield, before anything of the action is applied; earlier answers in the same action stay.
      const s = cloneState(state);
      s.pending = { kind: 'chooseOption', player: e.player, card: e.card, options: [...e.options], resume: structuredClone(state.pending), landEntry: { object: e.object } };
      s.replayAfterChoice = action;
      return { ok: true, state: s, events: [] };
    }
    if (e instanceof DredgeQuestion) {
      // Asked as a card would be drawn, before anything of the action is applied; earlier answers in the same action stay.
      const s = cloneState(state);
      s.pending = { kind: 'chooseCards', purpose: 'dredge', player: e.player, cards: [...e.cards], min: 0, max: 1, resume: structuredClone(state.pending) };
      s.replayAfterChoice = action;
      return { ok: true, state: s, events: [] };
    }
    if (e instanceof MiracleQuestion) {
      // Asked as the card is drawn, before anything of the action is applied; earlier answers in the same action stay.
      const s = cloneState(state);
      s.pending = { kind: 'chooseOption', player: e.player, card: e.card, options: e.options, resume: structuredClone(state.pending), miracle: { object: e.object, cost: e.cost } };
      s.replayAfterChoice = action;
      return { ok: true, state: s, events: [] };
    }
    if (e instanceof DarknessQuestion) {
      // Asked before the action happens; nothing of it is applied yet. Earlier answers in the same action stay.
      const s = cloneState(state);
      s.pending = { kind: 'chooseOption', player: e.player, card: e.creature, options: e.options, resume: structuredClone(state.pending), darkness: { creature: e.creature, object: e.object, crystals: e.crystals } };
      s.replayAfterChoice = action;
      return { ok: true, state: s, events: [] };
    }
    throw e;
  }
}
