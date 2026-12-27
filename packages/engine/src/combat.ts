// Combat for pods: each attacker picks a defending player, and each
// defending player declares their own blockers (PRD 7.4).

import { readOnly } from './querycache.ts';
import { canPayFromPool, payMana } from './stack.ts';
import { continuousSources, currentDefinition } from './cardface.ts';
import { matchesObject } from './filters.ts';
import { colorsOf } from './typerules.ts';
import { isBasicLand } from './typerules.ts';
import { enterStep, givePriority } from './turn.ts';
import { combatPowerOf, hasFlag, powerOf, protectedFrom, staticAffects, subtypesOf, toughnessOf, totalCounters } from './characteristics.ts';
import { battlefield, aliveFromActive,
  alivePlayers,
  dealDamage,
  damageSourceSnapshot,
  hasKeyword,
  staticRule,
  isCreatureOnBattlefield,
  reject,
  tap,
  newEvent,
  type Ctx,
} from './state.ts';
import type { Attack, Block, CardInstance, GameState, InstanceId, PlayerId, Target } from './types.ts';

/** "Can't attack or block" from a static ability (Observed Stasis). */
function cantAttackOrBlock(s: GameState, c: CardInstance): boolean {
  return battlefield(s).some((source) => (currentDefinition(s, source).statics ?? []).some((spec) => spec.cantAttackOrBlock && staticAffects(s, source, spec, c)));
}

export function canAttack(s: GameState, c: CardInstance, playerId: PlayerId): boolean {
  return (
    isCreatureOnBattlefield(s, c) &&
    !cantAttackOrBlock(s, c) &&
    (!hasKeyword(s, c, 'Defender') || (!!currentDefinition(s, c).statics?.some((st) => st.attacksDespiteDefenderWithCounters) && totalCounters(c) > 0) || (!!currentDefinition(s, c).statics?.some((st) => st.attacksDespiteDefenderIfArtifactEntered) && s.players[c.controller]!.artifactEnteredTurn === s.turnNumber) || (!!currentDefinition(s, c).statics?.some((st) => st.attacksDespiteDefenderIfScried) && s.players[c.controller]!.scriedOrSurveiledTurn === s.turnNumber) || battlefield(s).some((x) => x.controller === c.controller && !x.phasedOut && !!currentDefinition(s, x).statics?.some((st) => st.yourCreaturesAttackDespiteDefender))) &&
    c.controller === playerId &&
    !c.tapped &&
    (!c.summoningSick || hasKeyword(s, c, 'Haste'))
  );
}

/** Whether `blocker` could block `attacker` on its own (menace is checked per whole declaration). */
export function canBlock(s: GameState, blocker: CardInstance, attacker: CardInstance): boolean {
  if (!isCreatureOnBattlefield(s, blocker) || blocker.tapped) return false;
  if (hasFlag(s, blocker, 'cantBlock') || cantAttackOrBlock(s, blocker)) return false;
  if (hasFlag(s, attacker, 'cantBeBlocked')) return false;
  if (hasFlag(s, attacker, 'onlyBlockedByHaste') && !hasKeyword(s, blocker, 'Haste')) return false;
  for (const source of battlefield(s)) {
    for (const spec of currentDefinition(s, source).statics ?? []) {
      if (spec.cantBeBlocked && staticAffects(s, source, spec, attacker)) return false;
      if (spec.yourSmallCreaturesCantBeBlocked && source.controller === attacker.controller && !source.phasedOut && (powerOf(s, attacker) <= 1 || toughnessOf(s, attacker) <= 1)) return false;
      if (spec.cantBeBlockedByGreaterPower && staticAffects(s, source, spec, attacker) && powerOf(s, blocker) > powerOf(s, attacker)) return false;
      if (spec.cantBeBlockedByLesserPower && staticAffects(s, source, spec, attacker) && powerOf(s, blocker) < powerOf(s, attacker)) return false;
      const most = spec.cantBeBlockedByPowerAtMost;
      if (most !== undefined && staticAffects(s, source, spec, attacker) && powerOf(s, blocker) <= most) return false;
      const least = spec.cantBeBlockedByPowerAtLeast;
      if (least !== undefined && staticAffects(s, source, spec, attacker) && powerOf(s, blocker) >= least) return false;
    }
  }
  // Drone tokens: "can block only creatures with flying".
  if (currentDefinition(s, blocker).canBlockOnlyFlying && !hasKeyword(s, attacker, 'Flying')) return false;
  if (currentDefinition(s, blocker).cantBlock || hasKeyword(s, blocker, 'Decayed')) return false;
  // Shadow: blocks and is blocked by only creatures with shadow.
  if (hasKeyword(s, blocker, 'Shadow') !== hasKeyword(s, attacker, 'Shadow')) return false;
  if (hasKeyword(s, attacker, 'Flying') && !hasKeyword(s, blocker, 'Flying') && !hasKeyword(s, blocker, 'Reach')) {
    return false;
  }
  // Landwalk (rule 702.14): unblockable while the defending player controls such a land.
  if (hasKeyword(s, attacker, 'NonbasicLandwalk')) {
    const defenderLands = s.players[blocker.controller]!.battlefield.map((id) => s.cards[id]!);
    if (defenderLands.some((c) => currentDefinition(s, c).types.includes('land') && !isBasicLand(currentDefinition(s, c)))) return false;
  }
  if (hasKeyword(s, attacker, 'Islandwalk')) {
    const defenderLands = s.players[blocker.controller]!.battlefield.map((id) => s.cards[id]!);
    if (defenderLands.some((c) => currentDefinition(s, c).subtypes?.includes('Island'))) return false;
  }
  // Protection: can't be blocked by creatures of that color (rule 702.16f).
  if (protectedFrom(s, attacker, blocker)) return false;
  // Intimidate (rule 702.13): only artifact creatures and creatures that share a color with it.
  if (hasKeyword(s, attacker, 'Intimidate') && !currentDefinition(s, blocker).types.includes('artifact')) {
    const colors = colorsOf(currentDefinition(s, attacker));
    if (!colorsOf(currentDefinition(s, blocker)).some((c) => colors.includes(c))) return false;
  }
  return true;
}

export function attackersFor(s: GameState, playerId: PlayerId): CardInstance[] {
  return readOnly(s, () => battlefield(s).filter((c) => canAttack(s, c, playerId)));
}

export function canAnyAttack(s: GameState, playerId: PlayerId): boolean {
  return alivePlayers(s).length > 1 && attackersFor(s, playerId).length > 0;
}

/** A surviving Promise of Loyalty creature cannot attack the spell's controller. */
export function canAttackPlayer(s: GameState, c: CardInstance, defender: PlayerId): boolean {
  if (c.vowTo?.includes(defender)) return false;
  // "Inklings can't attack you or planeswalkers you control" (Combat Calligrapher, Eriette).
  for (const id of s.players[defender]?.battlefield ?? []) {
    const source = s.cards[id]!;
    if (source.controller !== defender || source.phasedOut) continue;
    for (const st of currentDefinition(s, source).statics ?? []) {
      if (st.cantAttackYou && matchesObject(s, st.cantAttackYou, c, { controller: defender, source: source.id })) return false;
    }
  }
  return true;
}

/** Each continuous goad effect imposes attack and defender requirements, rather than a restriction. */
export function hasGoad(s: GameState): boolean {
  return continuousSources(s).some(source=>!source.phasedOut && currentDefinition(s, source).statics?.some(st=>st.goaded))
    || battlefield(s).some((c) => !!c.goadedForever?.length || !!c.goadedUntil?.length);
}

export function hasAttackRequirements(s: GameState): boolean {
  return hasGoad(s) || s.temporaryEffects.some(e=>e.flags?.includes('mustAttack')) || battlefield(s).some((c) => mustAttackPlayerNow(s, c) !== undefined || (!c.phasedOut && !!currentDefinition(s, c).attacksEachCombat));
}

/** "Attacks each combat if able": until end of turn (a `mustAttack` effect), or always (Toski, Bearer of Secrets). */
export function mustAttackEachCombat(s: GameState, c: CardInstance): boolean {
  return hasFlag(s, c, 'mustAttack') || !!currentDefinition(s, c).attacksEachCombat;
}

/** Encore: the opponent this token must attack this turn if able. */
function mustAttackPlayerNow(s: GameState, c: CardInstance): PlayerId | undefined {
  const m = c.mustAttackPlayer;
  return m && m.turn === s.turnNumber && !s.players[m.player]?.eliminated ? m.player : undefined;
}

export function goadedBy(s: GameState, c: CardInstance): PlayerId[] {
  const players = new Set<PlayerId>();
  for (const source of continuousSources(s)) {
    if (source.phasedOut) continue;
    for (const spec of currentDefinition(s, source).statics ?? []) {
      if (spec.goaded && staticAffects(s, source, spec, c)) players.add(source.controller);
    }
  }
  // "Goaded for the rest of the game" (Dack Fayden), while the goading player is still in the game.
  for (const p of c.goadedForever ?? []) if (!s.players[p]?.eliminated) players.add(p);
  // Goaded until that player's next turn.
  for (const p of c.goadedUntil ?? []) if (!s.players[p]?.eliminated) players.add(p);
  return [...players];
}

function goadScore(goaders: PlayerId[], defender: PlayerId): number {
  return goaders.length ? 1 + goaders.filter(p=>p!==defender).length : 0;
}

/** Best free attacks: a player is never required to pay an attack tax to meet a requirement. */
export function requiredAttackDefenders(s: GameState, c: CardInstance): PlayerId[] {
  const goaders = goadedBy(s,c);
  // Encore: "attacks that opponent this turn if able".
  const encore = mustAttackPlayerNow(s, c);
  if (encore && canAttack(s, c, c.controller) && canAttackPlayer(s, c, encore) && attackTaxFor(s, encore, c) === 0) return [encore];
  if ((!goaders.length && !mustAttackEachCombat(s, c)) || !canAttack(s,c,c.controller)) return [];
  const free = alivePlayers(s).filter(p=>p!==c.controller && canAttackPlayer(s,c,p) && attackTaxFor(s,p,c)===0);
  const best = Math.max(0,...free.map(p=>goadScore(goaders,p)));
  return free.filter(p=>goadScore(goaders,p)===best);
}

/** The attacks must satisfy as many requirements as possible (rule 508.1d). */
export function attackRequirementProblem(s: GameState, player: PlayerId, attacks: readonly Attack[]): string | null {
  if (!hasAttackRequirements(s)) return null;
  for (const c of attackersFor(s,player)) {
    const required = requiredAttackDefenders(s,c);
    if (!required.length) continue;
    const attack = attacks.find(a=>a.attacker===c.id);
    if (!attack) return 'A creature required to attack must attack this combat if able.';
    if (mustAttackPlayerNow(s, c) && !required.includes(attack.defender)) return 'That token must attack the opponent it was made for, if able.';
    if (goadScore(goadedBy(s,c),attack.defender) < goadScore(goadedBy(s,c),required[0]!)) return 'A goaded creature must attack a player other than its goader if able.';
  }
  return null;
}

/** Complete a sampled or AI attack with obligatory free attacks, preserving valid chosen defenders. */
export function completeRequiredAttacks(s: GameState, player: PlayerId, attacks: readonly Attack[]): Attack[] {
  const out = attacks.map(a=>({...a}));
  if (!hasAttackRequirements(s)) return out;
  for (const c of attackersFor(s,player)) {
    const required=requiredAttackDefenders(s,c);
    if (!required.length) continue;
    const a=out.find(a=>a.attacker===c.id);
    if (!a) out.push({attacker:c.id,defender:required[0]!});
    // Furygale Flocking: a token made for one opponent attacks that opponent if able.
    else if (mustAttackPlayerNow(s, c) && !required.includes(a.defender)) { a.defender = required[0]!; delete a.planeswalker; }
    else if(goadScore(goadedBy(s,c),a.defender)<goadScore(goadedBy(s,c),required[0]!)) a.defender=required[0]!;
  }
  return out;
}

/** What attacking this player costs for each creature (Propaganda, Summon: Yojimbo). */
export function attackTaxFor(s: GameState, defender: PlayerId, attacker?: CardInstance): number {
  let tax = (s.players[defender]!.attackTaxes ?? []).reduce((n, k) => n + k, 0);
  for (const c of s.players[defender]!.battlefield.map((id) => s.cards[id]!)) {
    if (c.controller !== defender || c.phasedOut) continue;
    for (const st of currentDefinition(s, c).statics ?? []) {
      tax += st.attackTax ?? 0;
      // Nils, Discipline Enforcer: "unless its controller pays {X}, where X is the number of counters on that creature".
      if (st.attackTaxPerCounter && attacker) tax += totalCounters(attacker);
    }
  }
  return tax;
}

/** The total generic mana a set of attacks costs. */
export function attackTax(s: GameState, attacks: readonly Attack[]): number {
  return attacks.reduce((n, a) => n + (s.players[a.defender] ? attackTaxFor(s, a.defender, s.cards[a.attacker]) : 0), 0);
}

export function declareAttackers(ctx: Ctx, playerId: PlayerId, attacks: Attack[]): void {
  const s = ctx.s;
  if (s.pending.kind !== 'declareAttackers' || s.pending.player !== playerId) {
    reject('You are not declaring attackers right now.');
  }
  const seen = new Set<InstanceId>();
  for (const a of attacks) {
    const c = s.cards[a.attacker];
    if (!c || !canAttack(s, c, playerId)) reject(`"${a.attacker}" can't attack.`);
    if (seen.has(a.attacker)) reject(`"${a.attacker}" is declared twice.`);
    seen.add(a.attacker);
    const d = s.players[a.defender];
    if (!d || d.eliminated || a.defender === playerId) reject(`"${a.defender}" is not a valid defending player.`);
    if (!canAttackPlayer(s, c, a.defender)) reject('A vow prevents that creature from attacking this player.');
    if (a.planeswalker !== undefined) {
      const pw = s.cards[a.planeswalker];
      if (!pw || pw.zone !== 'battlefield' || pw.phasedOut || pw.controller !== a.defender || !currentDefinition(s, pw).types.includes('planeswalker')) reject('That is not a planeswalker that player controls.');
      // Jace, Multiverse Architect: "creatures they control can't attack Jaces you control this turn".
      const ban = (s.attackBans ?? []).find((b) => b.turn === s.turnNumber && b.attacker === playerId && b.controller === pw.controller && subtypesOf(s, pw).includes(b.subtype));
      if (ban) reject(`Your creatures can't attack ${ban.subtype} planeswalkers that player controls this turn.`);
      // Tomik, Orzhov Lawmage: "No more than one creature can attack this planeswalker each combat."
      const guarded = battlefield(s).some((x) => x.controller === pw.controller && !x.phasedOut && !!currentDefinition(s, x).statics?.some((st) => st.planeswalkersOneAttacker));
      if (guarded && attacks.filter((b) => b.planeswalker === a.planeswalker).length > 1) reject('No more than one creature can attack that planeswalker each combat.');
    }
  }
  const required = attackRequirementProblem(s, playerId, attacks);
  if (required) reject(required);
  // "Creatures can't attack you unless their controller pays {2} for each" (rule 508.1g).
  const tax = attackTax(s, attacks);
  if (tax > 0) {
    if (!canPayFromPool(s, playerId, { generic: tax })) reject(`Attacking there costs {${tax}}. Add the mana first.`);
    payMana(ctx, playerId, { generic: tax });
  }
  for (const a of attacks) {
    const c = s.cards[a.attacker]!;
    if (!hasKeyword(s, c, 'Vigilance')) tap(ctx, c);
    c.attackedTurn = s.turnNumber;
    if (subtypesOf(s, c).includes('Spacecraft')) s.players[playerId]!.spacecraftAttackedTurn = s.turnNumber;
    c.attacksThisTurn = { turn: s.turnNumber, n: (c.attacksThisTurn?.turn === s.turnNumber ? c.attacksThisTurn.n : 0) + 1 };
    ctx.ev.push({ type: 'AttackDeclared', attacker: a.attacker, defendingPlayer: a.defender });
  }
  if (attacks.length === 0) {
    // No attackers: skip declare blockers and combat damage (rule 508.8).
    s.combat = null;
    enterStep(ctx, 'endCombat');
    return;
  }
  s.combat = { attacks: [...attacks], blocks: [], blockersPending: [], declaredOpponents: { [playerId]: [...new Set(attacks.map(a=>a.defender))] } };
  givePriority(ctx, playerId);
}

export function startBlockers(ctx: Ctx): void {
  const s = ctx.s;
  const combat = s.combat!;
  combat.blockersPending = aliveFromActive(s).filter(
    (pid) => pid !== s.activePlayer && combat.attacks.some((a) => a.defender === pid),
  );
  nextBlockerDecision(ctx);
}

export function nextBlockerDecision(ctx: Ctx): void {
  const s = ctx.s;
  const next = s.combat?.blockersPending[0];
  if (next !== undefined) s.pending = { kind: 'declareBlockers', player: next };
  else givePriority(ctx, s.activePlayer);
}

/** Blockers needed to block this attacker at all: two for menace. */
export function blockersNeeded(s: GameState, attacker: CardInstance): number {
  const printed = s.cardDefs[attacker.defId]?.minBlockers;
  return Math.max(printed ?? 1, hasKeyword(s, attacker, 'Menace') ? 2 : 1);
}

/** Why a blocking declaration is illegal, or null if it's fine. */
export function blockProblem(s: GameState, playerId: PlayerId, blocks: Block[]): string | null {
  const combat = s.combat;
  if (!combat) return 'There is no combat.';
  const seen = new Set<InstanceId>();
  const blockersPerAttacker = new Map<InstanceId, number>();
  for (const b of blocks) {
    const blocker = s.cards[b.blocker];
    const attacker = s.cards[b.attacker];
    if (!blocker || blocker.controller !== playerId) return `You don't control "${b.blocker}".`;
    if (seen.has(b.blocker)) return `"${b.blocker}" can only block one creature.`;
    seen.add(b.blocker);
    const attack = combat.attacks.find((a) => a.attacker === b.attacker);
    if (!attack || attack.defender !== playerId || !isCreatureOnBattlefield(s, attacker)) {
      return `"${b.attacker}" is not attacking you.`;
    }
    if (!canBlock(s, blocker, attacker)) return `"${b.blocker}" can't block "${b.attacker}".`;
    blockersPerAttacker.set(b.attacker, (blockersPerAttacker.get(b.attacker) ?? 0) + 1);
  }
  for (const [attackerId, count] of blockersPerAttacker) {
    if (count === 1 && hasKeyword(s, s.cards[attackerId]!, 'Menace')) {
      return `"${attackerId}" has menace and can't be blocked except by two or more creatures.`;
    }
    if (count > 1 && battlefield(s).some((src) => (currentDefinition(s, src).statics ?? []).some((spec) => spec.cantBeBlockedByMoreThanOne && staticAffects(s, src, spec, s.cards[attackerId]!)))) {
      return `"${attackerId}" can't be blocked by more than one creature.`;
    }
    const need = blockersNeeded(s, s.cards[attackerId]!);
    if (count < need) return `"${attackerId}" can't be blocked except by ${need} or more creatures.`;
  }
  // "Must be blocked if able" (rule 509.1c): the declaration must obey as many of these requirements as any legal
  // declaration could, so a creature blocking something else may have to block it instead.
  const must = mustBeBlockedAttackers(s, playerId);
  if (must.length > 0) {
    const obeyed = must.filter((a) => blockersPerAttacker.has(a.id)).length;
    const most = new Set(requiredBlocks(s, playerId).map((b) => b.attacker)).size;
    if (obeyed < most) {
      const first = must.find((a) => !blockersPerAttacker.has(a.id))!;
      return most > 1
        ? `"${first.id}" must be blocked if able: ${most} of the creatures that must be blocked can be, and this blocks ${obeyed}.`
        : `"${first.id}" must be blocked if able.`;
    }
  }
  return null;
}

/** The creatures attacking `playerId` that must be blocked if able (Magitek Scythe, The Masamune). */
function mustBeBlockedAttackers(s: GameState, playerId: PlayerId): CardInstance[] {
  return (s.combat?.attacks ?? [])
    .filter((a) => a.defender === playerId)
    .map((a) => s.cards[a.attacker]!)
    .filter((c) => !!c && isCreatureOnBattlefield(s, c) && (hasFlag(s, c, 'mustBeBlocked') || staticRule(s, c, 'mustBeBlocked')));
}

/** At most this many "must be blocked" attackers are weighed together; more than that is met one at a time. */
const MAX_REQUIREMENTS = 10;

/**
 * Rule 509.1c: blocks that obey as many "must be blocked if able" requirements as any legal declaration can, for
 * `playerId`'s creatures. Each such attacker gets the fewest blockers it can be blocked by (two for menace), each
 * creature blocks one attacker, and an attacker that can't be blocked by more than one creature but needs two can't be
 * blocked. Empty when there are no requirements or none can be met. The rest of a declaration is free.
 */
export function requiredBlocks(s: GameState, playerId: PlayerId): Block[] {
  const one = battlefield(s).some((src) => (currentDefinition(s, src).statics ?? []).some((spec) => spec.cantBeBlockedByMoreThanOne));
  const limitedToOne = (a: CardInstance) => one && battlefield(s).some((src) => (currentDefinition(s, src).statics ?? []).some((spec) => spec.cantBeBlockedByMoreThanOne && staticAffects(s, src, spec, a)));
  const must = mustBeBlockedAttackers(s, playerId).filter((a) => blockersNeeded(s, a) === 1 || !limitedToOne(a));
  if (must.length === 0) return [];
  const mine = (s.players[playerId]?.battlefield ?? []).map((id) => s.cards[id]!);
  const able = new Map(must.map((a) => [a.id, mine.filter((b) => canBlock(s, b, a)).map((b) => b.id)]));
  // Fills each chosen attacker's slots (one per blocker it needs) with different creatures, by augmenting paths.
  const assign = (chosen: CardInstance[]): Block[] | null => {
    const slots = chosen.flatMap((a) => Array.from({ length: blockersNeeded(s, a) }, () => a.id));
    const holder = new Map<InstanceId, number>();
    const place = (slot: number, visited: Set<InstanceId>): boolean => {
      for (const b of able.get(slots[slot]!)!) {
        if (visited.has(b)) continue;
        visited.add(b);
        const other = holder.get(b);
        if (other === undefined || place(other, visited)) {
          holder.set(b, slot);
          return true;
        }
      }
      return false;
    };
    for (let i = 0; i < slots.length; i++) if (!place(i, new Set())) return null;
    return [...holder].map(([blocker, slot]) => ({ blocker, attacker: slots[slot]! }));
  };
  if (must.length > MAX_REQUIREMENTS) {
    // Many at once: one at a time, keeping each one that still fits.
    let kept: CardInstance[] = [];
    for (const a of must) if (assign([...kept, a])) kept = [...kept, a];
    return assign(kept) ?? [];
  }
  // The largest set of them that can all be blocked at once (the first such set, in attack order).
  for (let size = must.length; size > 0; size--) {
    const pick = (from: number, chosen: CardInstance[]): Block[] | null => {
      if (chosen.length === size) return assign(chosen);
      for (let i = from; i <= must.length - (size - chosen.length); i++) {
        const found = pick(i + 1, [...chosen, must[i]!]);
        if (found) return found;
      }
      return null;
    };
    const found = pick(0, []);
    if (found) return found;
  }
  return [];
}

export function declareBlockers(ctx: Ctx, playerId: PlayerId, blocks: Block[]): void {
  const s = ctx.s;
  if (s.pending.kind !== 'declareBlockers' || s.pending.player !== playerId || !s.combat) {
    reject('You are not declaring blockers right now.');
  }
  const combat = s.combat;
  const problem = blockProblem(s, playerId, blocks);
  if (problem) reject(problem);
  combat.blockedAttackers = [...new Set([...(combat.blockedAttackers ?? []), ...blocks.map(b=>b.attacker)])];
  for (const b of blocks) {
    combat.blocks.push(b);
    ctx.ev.push({ type: 'BlockDeclared', blocker: b.blocker, attacker: b.attacker });
  }
  // "Attacks you and isn't blocked" is checked after blockers are declared, before damage.
  const unblocked = new Map<PlayerId, InstanceId[]>();
  for (const a of combat.attacks) {
    const attacker = s.cards[a.attacker];
    if (a.defender !== playerId || !isCreatureOnBattlefield(s, attacker) || combat.blocks.some((b) => b.attacker === a.attacker)) continue;
    unblocked.set(attacker.controller, [...(unblocked.get(attacker.controller) ?? []), a.attacker]);
  }
  for (const [attacker, attackers] of unblocked) ctx.ev.push({ type: 'AttackersUnblocked', player: attacker, defender: playerId, attackers });
  combat.blockersPending = combat.blockersPending.filter((pid) => pid !== playerId);
  nextBlockerDecision(ctx);
}

interface Assignment {
  source: InstanceId;
  target: Target;
  amount: number;
}

type DamagePass = 'first' | 'regular' | 'only';

function dealsDamageIn(s: GameState, c: CardInstance, pass: DamagePass): boolean {
  if (pass === 'only') return true;
  const first = hasKeyword(s, c, 'FirstStrike');
  const double = hasKeyword(s, c, 'DoubleStrike');
  return pass === 'first' ? first || double : s.combat?.firstStrikeParticipants?.[c.id] !== (c.zoneChanges ?? 0) || double;
}

/** Damage counted as lethal for assignment: 1 from a deathtouch source, otherwise remaining toughness. */
function lethalDamage(s: GameState, source: CardInstance, victim: CardInstance): number {
  const remaining = Math.max(0, toughnessOf(s, victim) - victim.damage);
  if (hasKeyword(s, source, 'Deathtouch')) return victim.deathtouched ? 0 : Math.min(1, remaining);
  return remaining;
}

/** What the attacking player divides (rule 510.1c): `assignCombatDamage` without its player and attacker. */
export interface DamageDivision { amount: number; lethal: readonly number[]; defender?: Target }

/**
 * The default split, which the computer and the legal actions use: lethal damage to each blocker in turn, the rest
 * to the last one, or with trample to the player or planeswalker it's attacking.
 */
export function defaultDamageAssignment(d: DamageDivision): { amounts: number[]; toDefender: number } {
  let remaining = d.amount;
  const amounts = d.lethal.map((lethal, i) => {
    const n = i === d.lethal.length - 1 && !d.defender ? remaining : Math.min(remaining, lethal);
    remaining -= n;
    return n;
  });
  return { amounts, toDefender: d.defender ? remaining : 0 };
}

/** Why a division of combat damage isn't allowed (rules 510.1c and 702.19b), or undefined when it is. */
export function damageAssignmentProblem(d: DamageDivision, amounts: readonly number[], toDefender = 0): string | undefined {
  if (amounts.length !== d.lethal.length) return `Give an amount for each of the ${d.lethal.length} blockers (0 is allowed).`;
  if ([...amounts, toDefender].some((n) => !Number.isInteger(n) || n < 0)) return 'Damage is assigned in whole numbers, 0 or more.';
  const total = amounts.reduce((a, b) => a + b, 0) + toDefender;
  if (total !== d.amount) return `Assign all ${d.amount} damage (${total} assigned).`;
  if (toDefender > 0 && !d.defender) return 'Only a creature with trample assigns damage past its blockers.';
  if (toDefender > 0 && amounts.some((n, i) => n < d.lethal[i]!)) return 'With trample, every blocker must be assigned lethal damage before any goes past them.';
  return undefined;
}

/**
 * One combat damage pass. With no first or double strike involved there is a single pass. A creature blocked by
 * two or more creatures, or a trampler with more than lethal damage for its blocker, has its damage divided by its
 * controller first (rule 510.1c): this sets `assignCombatDamage` and returns false, to carry on once it's answered
 * (`combat.assigned`). Returns true once the damage is dealt.
 */
function damagePass(ctx: Ctx, pass: DamagePass): boolean {
  const s = ctx.s;
  const combat = s.combat!;
  const participates = (c: CardInstance | undefined): c is CardInstance =>
    isCreatureOnBattlefield(s, c) && dealsDamageIn(s, c, pass) && combatPowerOf(s, c) > 0;

  const assignments: Assignment[] = [];
  for (const attack of combat.attacks) {
    const attacker = s.cards[attack.attacker];
    if (!isCreatureOnBattlefield(s, attacker)) continue;
    const declared = combat.blocks.filter((b) => b.attacker === attack.attacker).map((b) => b.blocker);
    const liveBlockers = declared.map((id) => s.cards[id]).filter((c) => isCreatureOnBattlefield(s, c));
    const defenderAlive = !s.players[attack.defender]!.eliminated;
    // A creature attacking a planeswalker deals its unblocked damage to it; if it's gone, to nothing (rule 506.4c).
    const pw = attack.planeswalker ? s.cards[attack.planeswalker] : undefined;
    const pwThere = !!pw && pw.zone === 'battlefield' && !pw.phasedOut && pw.controller === attack.defender && currentDefinition(s, pw).types.includes('planeswalker') && !combat.planeswalkersRemoved?.includes(pw.id);
    const toDefender: Target = attack.planeswalker ? { kind: 'card', card: attack.planeswalker } : { kind: 'player', player: attack.defender };
    const defenderThere = defenderAlive && (!attack.planeswalker || pwThere);

    if (participates(attacker)) {
      const amount = combatPowerOf(s, attacker);
      if (declared.length === 0 && !combat.blockedAttackers?.includes(attacker.id)) {
        if (defenderThere) assignments.push({ source: attacker.id, target: toDefender, amount });
      } else if (liveBlockers.length === 0) {
        // Trample with no creature still blocking it: all of it to the player or planeswalker (rule 702.19).
        if (hasKeyword(s, attacker, 'Trample') && defenderThere) assignments.push({ source: attacker.id, target: toDefender, amount });
      } else {
        const lethal = liveBlockers.map((b) => lethalDamage(s, attacker, b));
        const division: DamageDivision = { amount, lethal, ...(hasKeyword(s, attacker, 'Trample') && defenderThere ? { defender: toDefender } : {}) };
        const blockers = liveBlockers.map((b) => b.id);
        let split = defaultDamageAssignment(division);
        if (blockers.length > 1 || (division.defender && amount > lethal[0]!)) {
          // The attacking player chooses; asked again if its blockers changed since (a player left).
          const chosen = combat.assigned?.[attacker.id];
          if (!chosen || chosen.blockers.join() !== blockers.join()) {
            s.pending = { kind: 'assignCombatDamage', player: attacker.controller, attacker: attacker.id, amount, blockers, lethal, ...(division.defender ? { defender: division.defender } : {}) };
            return false;
          }
          split = chosen;
        }
        split.amounts.forEach((n, i) => { if (n > 0) assignments.push({ source: attacker.id, target: { kind: 'card', card: blockers[i]! }, amount: n }); });
        if (split.toDefender > 0) assignments.push({ source: attacker.id, target: toDefender, amount: split.toDefender });
      }
    }
    for (const blocker of liveBlockers) {
      if (participates(blocker)) {
        assignments.push({
          source: blocker.id,
          target: { kind: 'card', card: attacker.id },
          amount: combatPowerOf(s, blocker),
        });
      }
    }
  }
  delete combat.assigned;

  // All combat damage in a pass is dealt at the same time, as one event.
  newEvent(ctx);
  const snapshots = new Map(assignments.map(a=>[a.source,damageSourceSnapshot(s,s.cards[a.source]!)]));
  for (const a of assignments) dealDamage(ctx, a.source, a.target, a.amount, true, snapshots.get(a.source));
  return true;
}

/** The attacking player's answer to `assignCombatDamage`; the damage step carries on. */
export function assignCombatDamage(ctx: Ctx, playerId: PlayerId, attacker: InstanceId, amounts: readonly number[], toDefender = 0): void {
  const s = ctx.s;
  const pending = s.pending;
  if (pending.kind !== 'assignCombatDamage' || pending.player !== playerId) reject('You are not dividing combat damage right now.');
  if (pending.attacker !== attacker) reject(`Divide the damage of ${currentDefinition(s, s.cards[pending.attacker]!).name}.`);
  const problem = damageAssignmentProblem(pending, amounts, toDefender);
  if (problem) reject(problem);
  s.combat!.assigned = { ...s.combat!.assigned, [attacker]: { blockers: [...pending.blockers], amounts: [...amounts], toDefender } };
  resumeCombatDamage(ctx);
}

/** Carries on the damage step after a division (or after a player left during one). */
export function resumeCombatDamage(ctx: Ctx): void {
  const s = ctx.s;
  if (!s.combat || damagePass(ctx, s.combat.damageStep ?? 'only')) givePriority(ctx, s.activePlayer);
}

/** Deals the combat damage step's damage. Returns false while the attacking player is dividing it (`assignCombatDamage`). */
export function dealCombatDamage(ctx: Ctx): boolean {
  const s = ctx.s;
  const combat = s.combat;
  if (!combat) return true;
  const involved = [...combat.attacks.map((a) => a.attacker), ...combat.blocks.map((b) => b.blocker)];
  const split = involved.some((id) => {
    const c = s.cards[id];
    return isCreatureOnBattlefield(s, c) && (hasKeyword(s, c, 'FirstStrike') || hasKeyword(s, c, 'DoubleStrike'));
  });
  if (!split && !combat.damageStep) return damagePass(ctx, 'only');
  if (!combat.damageStep) {
    combat.firstStrikeParticipants=Object.fromEntries(involved.filter(id=>{
      const c=s.cards[id];return isCreatureOnBattlefield(s,c) && (hasKeyword(s,c,'FirstStrike')||hasKeyword(s,c,'DoubleStrike'));
    }).map(id=>[id,s.cards[id]!.zoneChanges??0]));
    combat.damageStep='first';
    return damagePass(ctx,'first');
  }
  combat.damageStep='regular';
  return damagePass(ctx,'regular');
}
