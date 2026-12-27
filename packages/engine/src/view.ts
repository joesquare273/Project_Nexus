import { controlledBy } from './turn.ts';
import { visibleCards } from './redact.ts';
import type { ManaRestriction } from './types.ts';
// Per-player filtered views and events (PRD 8). The server sends each
// player only what they are allowed to know. Nothing here assumes a single
// opponent: the filter takes a viewer and treats everyone else the same.

import { goadedBy, mustAttackEachCombat } from './combat.ts';
import { currentDefinition, isEveryCreatureType } from './cardface.ts';
import { CREATURE_SUBTYPES } from './subtypes.ts';
import { colorsOf } from './typerules.ts';
import { revealedLibraryTop, visibleLibraryTop } from './typerules.ts';
import { maximumHandSize } from './turn.ts';
import { characteristics, hasFlag } from './characteristics.ts';
import { staticRule } from './state.ts';
import {
  PUBLIC_ZONES,
  type CardDefinition,
  type Keyword,
  type CardType,
  type Color,
  type CardInstance,
  type CardDefId,
  type CombatState,
  type GameEvent,
  type GameState,
  type InstanceId,
  type ManaPool,
  type Pending,
  type PlayerId,
  type StackItem,
  type Step,
} from './types.ts';

export interface PlayerView {
  /** Commander identities are public even while their current zone is hidden. */
  commanders: { id: InstanceId; defId: CardDefId }[];
  id: PlayerId;
  life: number;
  /** Poison counters (public). */
  poison?: number;
  handCount: number;
  /** null means an effect removes the maximum. Checked during this player's cleanup. */
  maximumHandSize: number | null;
  libraryCount: number;
  /** Only shown to this player while an ability lets them look at their library top. */
  libraryTop?: InstanceId;
  /** Shown to everyone while it's revealed ("play with the top card of your library revealed": Oracle of Mul Daya). */
  revealedTop?: InstanceId;
  /** Only present for the viewer's own hand. */
  hand?: InstanceId[];
  /** Another player's revealed cards in hand (the rest are face down). */
  revealedHand?: InstanceId[];
  battlefield: InstanceId[];
  graveyard: InstanceId[];
  exile: InstanceId[];
  /** The command zone (Commander format). */
  command: InstanceId[];
  /** Phased-out permanents this player controls: treated as though they don't exist until their next turn. */
  phasedOut: InstanceId[];
  /** Times each commander has been cast from the command zone; the tax is {2} per cast. */
  commanderCasts: Record<InstanceId, number>;
  /** Combat damage taken from each commander; 21 from one commander knocks you out. */
  commanderDamage: Record<InstanceId, number>;
  manaPool: ManaPool;
  /** Mana that can only be spent on Equipment spells and equip abilities. */
  equipmentMana: ManaPool;
  /** Mana that can only be spent to cast noncreature spells. */
  noncreatureSpellMana: ManaPool;
  /** Mana only for artifact spells and abilities of artifacts. */
  artifactMana?: ManaPool;
  restrictedMana?: Partial<Record<ManaRestriction, ManaPool>>;
  eliminated: boolean;
}

/** A permanent's current power, toughness, keywords and subtypes, after counters, Equipment and effects. */
export interface PermanentStats {
  /** Its characteristics, when they aren't its card's front face: a copy, or a transformed or melded permanent's back face (no mana cost). */
  definition?: CardDefinition;
  mustAttack?: boolean;
  types?: CardType[];
  colors?: Color[];
  goadedBy?: PlayerId[];
  power: number;
  toughness: number;
  keywords: Keyword[];
  subtypes: string[];
  cantBeBlocked: boolean;
  mustBeBlocked: boolean;
}

export interface GameView {
  monarch?: PlayerId;
  /** Emblems with static abilities, by owner (Elspeth's "creatures you control get +2/+2 and have flying"). */
  emblems?: { controller: PlayerId; name: string }[];
  viewer: PlayerId;
  formatName: string;
  turnOrder: PlayerId[];
  activePlayer: PlayerId;
  turnNumber: number;
  step: Step;
  pending: Pending;
  stack: StackItem[];
  combat: CombatState | null;
  winner?: PlayerId | null;
  players: Record<PlayerId, PlayerView>;
  /** Only cards the viewer can see. */
  cards: Record<InstanceId, CardInstance>;
  /** Current stats of every permanent on the battlefield. */
  stats: Record<InstanceId, PermanentStats>;
  /** The spell or ability partway through resolving, if any. */
  resolving: StackItem | null;
}

/** The game as `viewer` may see it. A viewer who isn't a player sees public information only. */
export function viewFor(s: GameState, viewer: PlayerId): GameView {
  // Rule 722.2: while you control another player, you see what they see.
  const controlled = controlledBy(s, viewer);
  const theirs = new Set(controlled.flatMap((pid) => [...visibleCards(s, pid, false)]));
  const players: Record<PlayerId, PlayerView> = {};
  const cards: Record<InstanceId, CardInstance> = {};
  for (const pid of s.turnOrder) {
    const p = s.players[pid]!;
    players[pid] = {
      id: pid,
      life: p.life,
      ...(p.poison ? { poison: p.poison } : {}),
      handCount: p.hand.length,
      maximumHandSize: maximumHandSize(s, pid),
      libraryCount: p.library.length,
      ...(pid === viewer && visibleLibraryTop(s, viewer) ? { libraryTop: visibleLibraryTop(s, viewer) } : {}),
      ...(controlled.includes(pid) && visibleLibraryTop(s, pid) ? { libraryTop: visibleLibraryTop(s, pid) } : {}),
      ...(revealedLibraryTop(s, pid) ? { revealedTop: revealedLibraryTop(s, pid) } : {}),
      ...(pid === viewer || controlled.includes(pid) ? { hand: [...p.hand] } : {}),
      // Cards in another player's hand that were revealed (shown face up on their hand).
      ...(pid !== viewer && p.hand.some((id) => s.cards[id]!.revealedInHand) ? { revealedHand: p.hand.filter((id) => s.cards[id]!.revealedInHand) } : {}),
      // What they control, including permanents they took from someone else.
      commanders: Object.values(s.cards).filter(c=>c.isCommander && c.owner===pid).map(c=>({id:c.id,defId:c.defId})),
      battlefield: s.turnOrder.flatMap((owner) => s.players[owner]!.battlefield).filter((id) => s.cards[id]!.controller === pid),
      graveyard: [...p.graveyard],
      exile: [...p.exile],
      command: [...p.command],
      phasedOut: s.turnOrder.flatMap((owner) => s.players[owner]!.phasedOut ?? []).filter((id) => s.cards[id]!.controller === pid),
      commanderCasts: { ...p.commanderCasts },
      commanderDamage: { ...p.commanderDamage },
      manaPool: { ...p.manaPool },
      equipmentMana: { ...p.equipmentMana },
      noncreatureSpellMana: { ...p.noncreatureSpellMana },
      ...(p.artifactMana ? { artifactMana: { ...p.artifactMana } } : {}),
      ...(p.restrictedMana ? { restrictedMana: structuredClone(p.restrictedMana) } : {}),
      eliminated: p.eliminated,
    };
  }
  const stats: Record<InstanceId, PermanentStats> = {};
  const surveilled = (s.pending.kind === 'surveil' || s.pending.kind === 'exileTop') && s.pending.player === viewer ? s.pending.card : null;
  // Cards being looked at to choose from ("look at the top seven cards of your library", a library search).
  // The same cards redact.ts lets this player see: the ones on offer, and the others looked at with them (Satyr Wayfinder's top four).
  // Revealed cards (Satyr Wayfinder's top four) are seen by everyone while they're chosen from.
  const lookingAt = s.pending.kind === 'chooseCards' && (s.pending.player === viewer || s.pending.revealed) ? [...s.pending.cards, ...(s.pending.looked ?? [])] : [];
  const revealedTops = new Set(Object.values(players).map((p) => p.revealedTop).filter((id): id is InstanceId => !!id));
  for (const c of Object.values(s.cards)) {
    const faceDown = c.zone === 'exile' && ((c.foretoldTurn !== undefined && c.owner !== viewer) || (c.linkedExile !== undefined && !c.linkedExile.lookers.includes(viewer)));
    const visible = !faceDown && (c.id === players[viewer]?.libraryTop || revealedTops.has(c.id) || PUBLIC_ZONES.includes(c.zone) || (c.zone === 'hand' && (c.owner === viewer || c.revealedInHand)) || c.id === surveilled || lookingAt.includes(c.id) || theirs.has(c.id));
    if (visible) cards[c.id] = { ...c };
    if (c.zone === 'battlefield') {
      const ch = characteristics(s, c);
      stats[c.id] = {
        // What it is now when that isn't its printed front face: a copy, or a transformed or melded permanent's back face.
        ...(c.copy || c.transformed ? {definition: currentDefinition(s,c)} : {}),
        mustAttack: mustAttackEachCombat(s, c),
        types: [...currentDefinition(s,c).types],
        colors: colorsOf(currentDefinition(s,c)),
        goadedBy: goadedBy(s,c),
        power: ch.power,
        toughness: ch.toughness,
        keywords: [...ch.keywords],
        // A changeling is every creature type (the rules see them all); its type line keeps the ones it has otherwise.
        subtypes: isEveryCreatureType(currentDefinition(s, c)) ? ch.subtypes.filter((t) => !CREATURE_SUBTYPES.has(t) || (currentDefinition(s, c).subtypes ?? []).includes(t)) : ch.subtypes,
        cantBeBlocked: hasFlag(s, c, 'cantBeBlocked'),
        // Magitek Scythe's flag, or The Masamune's "as long as equipped creature is attacking".
        mustBeBlocked: hasFlag(s, c, 'mustBeBlocked') || staticRule(s, c, 'mustBeBlocked'),
      };
    }
  }
  return {
    viewer,
    ...(s.monarch ? { monarch: s.monarch } : {}),
    ...(s.emblemStatics?.length ? { emblems: s.emblemStatics.map((e) => ({ controller: e.controller, name: e.name })) } : {}),
    formatName: s.format.name,
    turnOrder: [...s.turnOrder],
    activePlayer: s.activePlayer,
    turnNumber: s.turnNumber,
    step: s.step,
    pending:
      s.pending.kind === 'chooseCards' && s.pending.purpose === 'handSize' && s.pending.player !== viewer
        ? { ...s.pending, cards: [] }
        : (s.pending.kind === 'surveil' || s.pending.kind === 'exileTop') && s.pending.player !== viewer
        ? { ...s.pending, card: '' }
        : structuredClone(s.pending),
    stack: structuredClone(s.stack),
    combat: structuredClone(s.combat),
    ...(s.winner !== undefined ? { winner: s.winner } : {}),
    players,
    cards,
    stats,
    resolving: s.resolving ? structuredClone(s.resolving.item) : null,
  };
}

/** Strips card identities that `viewer` must not learn. */
export function filterEventsFor(events: readonly GameEvent[], viewer: PlayerId): GameEvent[] {
  return events.flatMap((e): GameEvent | GameEvent[] => {
    // A card only looked at (Fecund Greenshell, Explorer's Scope): its controller alone learns it.
    if (e.type === 'CardRevealed' && e.lookedAt && e.player !== viewer) return [];
    if (e.type === 'FaceDownExiled' && e.player !== viewer) return { type: 'FaceDownExiled', player: e.player };
    // Morph: a spell cast face down is a 2/2 with no name to everyone else.
    if (e.type === 'SpellCast' && e.faceDown && e.player !== viewer) return { ...e, defId: e.faceDown };
    if (e.type === 'CardMoved' && e.faceDown && e.owner !== viewer) return { ...e, defId: e.faceDown };
    if (e.type === 'CardMoved' && e.visibleTo && !e.visibleTo.includes(viewer)) return { type: 'CardMoved', owner: e.owner, from: e.from, to: e.to };
    if (e.type === 'CardDrawn' && e.player !== viewer) {
      return { type: 'CardDrawn', player: e.player };
    }
    if (e.type === 'Surveiled' && e.player !== viewer && !e.toGraveyard) {
      return { type: 'Surveiled', player: e.player, toGraveyard: false };
    }
    if (e.type === 'CardMoved' && e.owner !== viewer && !PUBLIC_ZONES.includes(e.from) && !PUBLIC_ZONES.includes(e.to)) {
      return { type: 'CardMoved', owner: e.owner, from: e.from, to: e.to };
    }
    return e;
  });
}
