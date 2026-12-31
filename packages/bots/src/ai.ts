// A basic AI opponent. It is deliberately simple and readable rather than
// strong: play a land, cast or activate whatever scores best, aim removal at
// the biggest threat and buffs at its own best creature, attack when it's
// safe or lethal, and block to trade up or to survive.

import {
  readOnly,
  canAttack,
  canAttackPlayer,
  castsAtInstantSpeed,
  colorsOf,
  isBasicLand,
  completeRequiredAttacks,
  copiableDefinition,
  currentDefinition,
  spellDefinition,
  queuedTriggerSpec,
  attackTax,
  attackTaxFor,
  objectManaValue,
  choiceProblem,
  CHOSEN_TARGET_KINDS,
  abilityOptions,
  activatedAbilities,
  activatedMode,
  allCounters,
  amountOf,
  blockProblem,
  requiredBlocks,
  damageAssignmentProblem,
  decisionMaker,
  PERMANENT_TYPES,
  canBlock as engineCanBlock,
  MANA_TYPES,
  hasKeyword,
  isEquipment,
  manaChoices,
  manaValue,
  matchesObject,
  parseManaCost,
  reduceGeneric,
  powerOf,
  effectsOf,
  spellEffects,
  spellOptions,
  toughnessOf,
  triggerLifeCost,
  triggerCostMaxX,
  triggerManaCost,
  triggerSpec,
  wardInstances,
  type Action,
  type Attack,
  type Block,
  type CardDefinition,
  type CardInstance,
  type CostedOption,
  type EffectSpec,
  type GameState,
  type InstanceId,
  type ManaCost,
  type PlayerId,
  type StackItem,
  type Target,
} from '@nexus/engine';
import { openingAction } from './opening.ts';
import { planTaps, tapActions, optionTapPlanner, restrictedTapOptions } from './mana.ts';
import type { Bot } from './index.ts';

const def = (s: GameState, c: CardInstance): CardDefinition => currentDefinition(s,c);
const power = (s: GameState, c: CardInstance) => powerOf(s, c);
const toughness = (s: GameState, c: CardInstance) => toughnessOf(s, c);
const has = (s: GameState, c: CardInstance, k: Parameters<typeof hasKeyword>[2]) => hasKeyword(s, c, k);

function opponents(s: GameState, me: PlayerId): PlayerId[] {
  return s.turnOrder.filter((id) => id !== me && !s.players[id]!.eliminated);
}

/**
 * Permanents a player controls. Cards stay in their owner's battlefield list,
 * so a creature someone took control of (Sepulchral Primordial) is found by
 * its controller, not by whose list it's in.
 */
function controlled(s: GameState, player: PlayerId): CardInstance[] {
  return s.turnOrder.flatMap((pid) => s.players[pid]!.battlefield.map((id) => s.cards[id]!)).filter((c) => c.controller === player);
}

function creatures(s: GameState, player: PlayerId): CardInstance[] {
  return controlled(s, player).filter((c) => def(s, c).types.includes('creature'));
}

/**
 * What a bot remembers between decisions: how much damage each player has
 * sent its way. Real players hold a grudge.
 */
export interface Memory {
  grudge: Record<PlayerId, number>;
}

/** Damage a creature would deal in combat: power, twice with double strike. */
function hitFor(s: GameState, c: CardInstance): number {
  return Math.max(0, power(s, c)) * (has(s, c, 'DoubleStrike') ? 2 : 1);
}

/** Creatures that could attack on their controller's next turn. */
function attackers(s: GameState, owner: PlayerId): CardInstance[] {
  return creatures(s, owner).filter((c) => power(s, c) > 0);
}

/**
 * How dangerous an opponent is to `me`, the way a player sizes up the table:
 * the damage their board could deal (more for creatures that are hard to
 * block), their mana and cards in hand (what they could do next), how
 * healthy they are, commander damage they've already dealt us, and any grudge.
 */
export function threatOf(s: GameState, me: PlayerId, opp: PlayerId, memory?: Memory): number {
  const p = s.players[opp]!;
  let board = 0;
  for (const c of attackers(s, opp)) {
    const evasive = has(s, c, 'Flying') || has(s, c, 'Menace') || has(s, c, 'Trample') || has(s, c, 'NonbasicLandwalk');
    board += hitFor(s, c) * (evasive ? 1.5 : 1);
  }
  const lands = p.battlefield.filter((id) => def(s, s.cards[id]!).types.includes('land')).length;
  const others = p.battlefield.length - lands - creatures(s, opp).length;
  const commanderDamage = Object.entries(s.players[me]!.commanderDamage)
    .filter(([id]) => s.cards[id]?.owner === opp)
    .reduce((n, [, d]) => n + d, 0);
  return (
    board * 2 +
    lands * 0.5 +
    others * 1 +
    p.hand.length * 0.75 +
    p.life * 0.15 +
    commanderDamage * 0.5 +
    (memory?.grudge[opp] ?? 0) * 0.5
  );
}

/** Untapped creatures of `opp` that could block `attacker`. */
function blockersFor(s: GameState, opp: PlayerId, attacker: CardInstance): CardInstance[] {
  return creatures(s, opp).filter((b) => !b.tapped && canBlock(s, b, attacker));
}

/** Would `blocker` be able to block `attacker`? The engine's own evasion rules. */
function canBlock(s: GameState, blocker: CardInstance, attacker: CardInstance): boolean {
  return engineCanBlock(s, blocker, attacker);
}

/** Does `a` deal lethal damage to `b` in a fight (ignoring first strike order)? */
function kills(s: GameState, a: CardInstance, b: CardInstance): boolean {
  if (has(s, b, 'Indestructible')) return false;
  const dmg = power(s, a) * (has(s, a, 'DoubleStrike') ? 2 : 1);
  return dmg > 0 && (has(s, a, 'Deathtouch') || dmg + b.damage >= toughness(s, b));
}

// ---------------------------------------------------------------------------
// Scoring spells and abilities
// ---------------------------------------------------------------------------

/** Roughly how much a permanent is worth to whoever controls it. */
function value(s: GameState, c: CardInstance): number {
  const d = def(s, c);
  if (d.types.includes('creature')) return 1 + power(s, c) + toughness(s, c) / 2;
  if (d.types.includes('land')) return 1;
  return 2;
}

/** Effects that hurt whatever they target; the rest help it. */
const HARMFUL = new Set([
  'DealDamage',
  'Destroy',
  'Exile',
  'ShuffleIntoLibraryReveal',
  'Tap',
  'ExileUntilSourceLeaves',
  'ExileUntilOpponentMonarch',
  'LoseLife',
]);

/** How good it is for `me` to apply `effect` to `target`. */
/**
 * What targeting these permanents would ask of `me` through their ward (rule 702.21): generic mana, life and
 * discards. "Ward—Discard a card" printed as a trigger (Gideon, the Oathless) counts as a discard.
 */
function wardBurden(s: GameState, me: PlayerId, targets: readonly Target[]): { generic: number; life: number; discards: number } {
  const out = { generic: 0, life: 0, discards: 0 };
  for (const id of new Set(targets.flatMap((t) => (t.kind === 'card' ? [t.card] : [])))) {
    const c = s.cards[id];
    if (!c || c.zone !== 'battlefield' || c.controller === me) continue;
    for (const w of wardInstances(s, c)) {
      out.generic += w.generic ?? 0;
      out.life += w.lifeEqualsPower ? Math.max(0, power(s, c)) : w.life ?? 0;
      out.discards += w.discardRandom ? 1 : 0;
    }
    out.discards += (def(s, c).triggers ?? []).filter((t) => t.when === 'BecomesTarget' && t.byOpponent && t.effects.some((e) => e.effect === 'CounterUnlessDiscard')).length;
  }
  return out;
}

/**
 * How much the ward on these targets takes off a spell or ability's score: a little for what it costs, or enough
 * to rule it out when `me` couldn't pay it (keeping 5 life). `cost` is what the spell or ability costs itself;
 * `cards` how many cards casting it takes from the hand.
 */
function wardPenalty(s: GameState, me: PlayerId, targets: readonly Target[], cost: ManaCost | null, cards = 0): number {
  const w = wardBurden(s, me, targets);
  if (!w.generic && !w.life && !w.discards) return 0;
  const p = s.players[me]!;
  const payable =
    p.life - w.life >= 5 &&
    p.hand.length - cards >= w.discards &&
    (!w.generic || !!planTaps(s, me, cost ? { ...cost, generic: cost.generic + w.generic } : { generic: w.generic }));
  return payable ? w.generic / 2 + w.life / 3 + w.discards : 100;
}

/**
 * How a spell or ability is used: a free trigger, or a sorcery (it can't wait for combat); `alsoOnTarget`: its
 * later effects on the same creature ("It can't be blocked this turn").
 */
interface ScoreContext {
  free?: boolean;
  sorcery?: boolean;
  alsoOnTarget?: readonly EffectSpec[];
}

/**
 * A buff that ends this turn: what it adds to a creature's power and toughness, the keywords it grants, "can't be
 * blocked", and whether the same spell untaps it ("Untap it").
 */
interface TempBuff {
  power: number;
  toughness: number;
  keywords: NonNullable<EffectSpec['keywords']>;
  unblockable: boolean;
  untap: boolean;
}

/**
 * What a +N/+N, keyword or "can't be blocked" effect that ends this turn gives `c`, with any later ones on the same
 * creature (`also`); undefined when the first isn't one of these or lasts longer.
 */
function tempBuff(s: GameState, me: PlayerId, e: EffectSpec, c: CardInstance, also: readonly EffectSpec[] = []): TempBuff | undefined {
  const one = (x: EffectSpec): TempBuff | undefined => {
    if (x.untilYourNextTurn || x.whileYouControlSource) return undefined;
    if (x.effect === 'GrantFlags') return x.flags?.length && x.flags.every((f) => f === 'cantBeBlocked') ? { power: 0, toughness: 0, keywords: [], unblockable: true, untap: false } : undefined;
    if (x.effect !== 'ModifyPT' && x.effect !== 'GrantKeywords') return undefined;
    const amount = amountOf(s, x.amount, me);
    const extra = x.multiplyPT ? x.multiplyPT - 1 : 0;
    const fromAmount = (on?: boolean) => (on ? (x.subtractAmount ? -amount : amount) : 0);
    return {
      power: (x.power ?? 0) + extra * power(s, c) + fromAmount(x.powerFromAmount),
      toughness: (x.toughness ?? 0) + extra * toughness(s, c) + fromAmount(x.toughnessFromAmount),
      keywords: x.keywords ?? [],
      unblockable: !!x.flags?.includes('cantBeBlocked'),
      untap: false,
    };
  };
  const first = one(e);
  if (!first) return undefined;
  const sum = also.map(one).reduce<TempBuff>(
    (sum, b) => (b ? { power: sum.power + b.power, toughness: sum.toughness + b.toughness, keywords: [...sum.keywords, ...b.keywords], unblockable: sum.unblockable || b.unblockable, untap: false } : sum),
    first,
  );
  return { ...sum, untap: also.some((x) => x.effect === 'Untap') };
}

/**
 * The game as it would be with `buff` on `c`: a copy for looking ahead (its temporary effects, and `c` untapped by
 * "Untap it"); the real game is unchanged.
 */
function withBuff(s: GameState, c: CardInstance, buff: TempBuff): GameState {
  return {
    ...s,
    ...(buff.untap && c.tapped ? { cards: { ...s.cards, [c.id]: { ...c, tapped: false } } } : {}),
    temporaryEffects: [
      ...s.temporaryEffects,
      {
        source: c.id,
        affected: c.id,
        timestamp: Number.MAX_SAFE_INTEGER,
        power: buff.power,
        toughness: buff.toughness,
        keywords: [...buff.keywords],
        ...(buff.unblockable ? { flags: ['cantBeBlocked' as const] } : {}),
      },
    ],
  };
}

const hasWith = (s: GameState, c: CardInstance, k: NonNullable<EffectSpec['keywords']>[number], buff?: TempBuff) => has(s, c, k) || !!buff?.keywords.includes(k);

/** The damage `c` (with `buff`) deals in combat: its power, twice with double strike. */
const hitWith = (s: GameState, c: CardInstance, buff?: TempBuff) => Math.max(0, power(s, c) + (buff?.power ?? 0)) * (hasWith(s, c, 'DoubleStrike', buff) ? 2 : 1);

/**
 * Could `blocker` block `attacker` once it has `buff`? The engine's own rules, plus what the buff adds: "can't be
 * blocked", flying, shadow, intimidate and landwalk.
 */
function canBlockWith(s: GameState, blocker: CardInstance, attacker: CardInstance, buff?: TempBuff): boolean {
  if (!canBlock(s, blocker, attacker)) return false;
  if (!buff) return true;
  if (buff.unblockable) return false;
  const k = buff.keywords;
  if (k.includes('Flying') && !has(s, blocker, 'Flying') && !has(s, blocker, 'Reach')) return false;
  if (k.includes('Shadow') && !has(s, blocker, 'Shadow')) return false;
  if (k.includes('Intimidate') && !def(s, blocker).types.includes('artifact')) {
    const colors = colorsOf(def(s, attacker));
    if (!colorsOf(def(s, blocker)).some((x) => colors.includes(x))) return false;
  }
  const lands = controlled(s, blocker.controller).filter((x) => def(s, x).types.includes('land'));
  if (k.includes('Islandwalk') && lands.some((x) => def(s, x).subtypes?.includes('Island'))) return false;
  if (k.includes('NonbasicLandwalk') && lands.some((x) => !isBasicLand(def(s, x)))) return false;
  return true;
}

/** The player an attack is aimed at, or the controller of the planeswalker it's aimed at. */
function defendingPlayer(s: GameState, defender: string): PlayerId | undefined {
  return s.players[defender] ? defender : s.cards[defender]?.controller;
}

/**
 * What `extra` more combat damage to `defender` is worth, with `coming` already on its way: everything (50) when it
 * makes the hit lethal, else half a point each (a quarter at a planeswalker).
 */
function extraDamageGain(s: GameState, defender: string, coming: number, extra: number): number {
  if (extra <= 0) return 0;
  const player = s.players[defender];
  if (!player) return extra / 4;
  return coming < player.life && coming + extra >= player.life ? 50 : extra / 2;
}

/**
 * An evasion grant (flying, menace, "can't be blocked" ...) for an attacker that `defender` could block: worth its
 * damage getting through, and its life when one of those blockers would have killed it. Nothing while it can still
 * be blocked, or already couldn't be.
 */
function evasionGain(s: GameState, c: CardInstance, defender: string, buff: TempBuff): number {
  const player = defendingPlayer(s, defender);
  if (!player) return 0;
  const theirs = creatures(s, player).filter((b) => !b.tapped);
  const blockable = (b?: TempBuff) => theirs.filter((x) => canBlockWith(s, x, c, b)).length >= (hasWith(s, c, 'Menace', b) ? 2 : 1);
  if (!blockable() || blockable(buff)) return 0;
  const risk = theirs.some((b) => canBlock(s, b, c) && kills(s, b, c)) ? value(s, c) / 2 : 0;
  return extraDamageGain(s, defender, 0, hitWith(s, c, buff)) + risk;
}

/**
 * `c` (with `buff`) fighting `others` in combat: which of them it kills (its damage divided, the easiest first) and
 * whether it dies (first strike counted both ways: a creature it kills first deals it no damage, and when theirs
 * kills it first it deals none).
 */
function combatOutcome(s: GameState, c: CardInstance, others: readonly CardInstance[], buff?: TempBuff): { dies: boolean; killed: InstanceId[] } {
  const strikesFirst = (x: CardInstance, b?: TempBuff) => hasWith(s, x, 'FirstStrike', b) || hasWith(s, x, 'DoubleStrike', b);
  const deathtouch = hasWith(s, c, 'Deathtouch', buff);
  // Their first-strike damage step (rule 702.7b): lethal to `c` before it deals any.
  if (!strikesFirst(c, buff) && !hasWith(s, c, 'Indestructible', buff)) {
    const early = others.filter((o) => strikesFirst(o) && power(s, o) > 0);
    const damage = early.reduce((n, o) => n + power(s, o), 0);
    if (early.some((o) => has(s, o, 'Deathtouch')) || damage + c.damage >= toughness(s, c) + (buff?.toughness ?? 0)) return { dies: true, killed: [] };
  }
  // Its damage divided among them, the easiest to kill first.
  const killedBy = (damage: number) => {
    let left = damage;
    const out: InstanceId[] = [];
    for (const o of [...others].sort((a, b) => toughness(s, a) - a.damage - (toughness(s, b) - b.damage))) {
      if (has(s, o, 'Indestructible')) continue;
      const need = deathtouch ? 1 : Math.max(1, toughness(s, o) - o.damage);
      if (need <= left) {
        out.push(o.id);
        left -= need;
      }
    }
    return out;
  };
  const dealt = Math.max(0, power(s, c) + (buff?.power ?? 0));
  const killed = killedBy(dealt * (hasWith(s, c, 'DoubleStrike', buff) ? 2 : 1));
  if (hasWith(s, c, 'Indestructible', buff)) return { dies: false, killed };
  // The ones it kills in the first-strike damage step (a double striker's first hit alone) deal it no damage.
  const killedFirst = strikesFirst(c, buff) ? killedBy(dealt) : [];
  const hitting = others.filter((o) => !(!strikesFirst(o) && killedFirst.includes(o.id)));
  const taken = hitting.reduce((n, o) => n + hitFor(s, o), 0);
  const dies = hitting.some((o) => has(s, o, 'Deathtouch') && hitFor(s, o) > 0) || taken + c.damage >= toughness(s, c) + (buff?.toughness ?? 0);
  return { dies, killed };
}

/** What the buff changes in a fight: the creature it saves (or loses) and the ones it lets `c` kill. */
function fightGain(s: GameState, c: CardInstance, others: readonly CardInstance[], buff: TempBuff): number {
  const before = combatOutcome(s, c, others);
  const after = combatOutcome(s, c, others, buff);
  let gain = 0;
  if (before.dies !== after.dies) gain += (before.dies ? 1 : -1) * (value(s, c) + 1);
  for (const id of after.killed) if (!before.killed.includes(id)) gain += value(s, s.cards[id]!);
  return gain;
}

/** A pump spell in hand we could cast on our creature `target` now, mana included: what it would give it. */
interface Trick {
  card: InstanceId;
  target: InstanceId;
  buff: TempBuff;
  /** The way to cast it: its cost and what mana may pay it. */
  option: CostedOption;
}

/**
 * `combatTricks` for each game state, reused while one decision weighs many options; emptied as each decision starts
 * (a state can change in place between decisions).
 */
let trickCache = new WeakMap<GameState, readonly Trick[]>();

/** `spellOptions` for each game state and player, shared within one decision; emptied as each decision starts. */
let castCache = new WeakMap<GameState, Map<PlayerId, CostedOption[]>>();

/** Every spell `me` could cast now, ignoring mana (`spellOptions`), worked out once per decision. */
function castOptions(s: GameState, me: PlayerId): CostedOption[] {
  let byPlayer = castCache.get(s);
  if (!byPlayer) castCache.set(s, (byPlayer = new Map()));
  let options = byPlayer.get(me);
  if (!options) byPlayer.set(me, (options = spellOptions(s, me)));
  return options;
}

/**
 * Our instant-speed pumps in hand that end this turn (Giant Growth, Rig for War) with one target, cast on one of our
 * creatures, that we have the mana for now, without tapping `exclude` (creatures that will attack). No extra costs.
 */
function combatTricks(s: GameState, me: PlayerId, exclude: readonly InstanceId[] = []): readonly Trick[] {
  const cached = exclude.length === 0 ? trickCache.get(s) : undefined;
  if (cached) return cached;
  const out: Trick[] = [];
  // Most of the time there's no instant in hand at all.
  const instants = s.players[me]!.hand.some((id) => {
    const c = s.cards[id]!;
    const d = def(s, c);
    return !!d.adventure || (!d.types.includes('creature') && castsAtInstantSpeed(s, me, c, d));
  });
  for (const o of instants ? castOptions(s, me) : []) {
    const a = o.action;
    if (a.type !== 'CastSpell' || a.costCards?.length || a.casualty || a.tapCreatures?.length || a.convoke?.length || a.improvise?.length) continue;
    const card = s.cards[a.card]!;
    if (card.zone !== 'hand' || card.owner !== me) continue;
    const d = spellDefinition(def(s, card), !!a.adventure);
    if (d.types.includes('creature') || !castsAtInstantSpeed(s, me, card, d)) continue;
    const effects = spellEffects(d, a, a.targets?.length);
    const chosen = effects.filter((e) => CHOSEN_TARGET_KINDS.includes(e.target));
    const target = a.targets?.[0];
    if (chosen.length !== 1 || target?.kind !== 'card') continue;
    const c = s.cards[target.card];
    if (!c || c.zone !== 'battlefield' || c.controller !== me || !def(s, c).types.includes('creature')) continue;
    const later = effects.slice(effects.indexOf(chosen[0]!) + 1);
    const end = later.findIndex((x) => x.target !== 'PreviousTarget');
    const buff = tempBuff(s, me, chosen[0]!, c, end < 0 ? later : later.slice(0, end));
    if (!buff || buff.power < 0 || buff.toughness < 0) continue;
    if (!planTaps(s, me, o.cost, { forEquipment: o.forEquipment, forNoncreatureSpell: o.forNoncreatureSpell ?? false, forArtifact: o.forArtifact ?? false, ...restrictedTapOptions(o.restricted), exclude: [...exclude] })) continue;
    out.push({ card: card.id, target: c.id, buff, option: o });
  }
  if (exclude.length === 0) trickCache.set(s, out);
  return out;
}

/** What an opponent's trick might add to their creature in a fight we judge (one point each), when they may have one. */
const CAUTION: TempBuff = { power: 1, toughness: 1, keywords: [], unblockable: false, untap: false };

/**
 * Could player `p` have a combat trick, from what everyone can see: a card in hand and mana to cast it (an untapped
 * source now; `untapsFirst`: any land, when their next turn comes before the fight).
 */
function mayHaveTrick(s: GameState, p: PlayerId, untapsFirst = false): boolean {
  const player = s.players[p]!;
  if (player.hand.length === 0) return false;
  if (untapsFirst) return player.battlefield.some((id) => def(s, s.cards[id]!).types.includes('land'));
  return !!planTaps(s, p, { generic: 1 });
}

/** The game as we judge a fight with `x`: one point bigger (`CAUTION`) when its controller may have a trick. */
function cautious(s: GameState, x: CardInstance, risky: boolean): GameState {
  return risky ? withBuff(s, x, CAUTION) : s;
}

/**
 * How good `blocks` are for `me`, defending: the attackers each blocker kills and the blockers that die (first strike
 * counted), and the damage left unblocked (everything, 50, when it's lethal; else half a point each). `real`: the
 * game the creatures' worth comes from, when `s` looks ahead with a buff that ends this turn; `trick`: the pump in
 * hand one blocker counts on.
 */
function blocksWorth(s: GameState, me: PlayerId, blocks: readonly Block[], real: GameState = s, trick?: Trick): number {
  let worth = 0;
  let unblocked = 0;
  for (const a of s.combat?.attacks ?? []) {
    const attacker = s.cards[a.attacker];
    if (a.defender !== me || attacker?.zone !== 'battlefield') continue;
    const mine = blocks.filter((b) => b.attacker === attacker.id).map((b) => s.cards[b.blocker]!);
    if (mine.length === 0) unblocked += hitFor(s, attacker);
    for (const b of mine) {
      const fight = combatOutcome(s, b, [attacker], trick?.target === b.id ? trick.buff : undefined);
      if (fight.killed.includes(attacker.id)) worth += value(real, attacker);
      if (fight.dies) worth -= value(real, b);
    }
  }
  return worth - (unblocked >= s.players[me]!.life ? 50 : unblocked / 2);
}

/**
 * A buff on our creature `c` while an opponent's attack on us is declared and blockers aren't yet: what it changes in
 * the blocks we'd make (reach or flying to block a flyer, "Untap it", the size to block safely), as `blocksWorth`
 * with it against without it (when we'd block counting on a trick in hand, that's the same block: it waits). Nothing
 * while the blocks would stay the same: the buff can wait for blocks.
 */
function blockingGain(s: GameState, me: PlayerId, c: CardInstance, buff: TempBuff): number {
  const combat = s.combat;
  if (!combat || s.step !== 'declareAttackers' || s.activePlayer === me || c.controller !== me || combat.blocks.length > 0) return 0;
  if (!combat.attacks.some((a) => a.defender === me)) return 0;
  const ahead = withBuff(s, c, buff);
  // Without it we might block counting on a trick in hand (this one, maybe); with it cast now, no more tricks.
  const before = planBlocks(s, me, combatTricks(s, me));
  const after = planBlocks(ahead, me, []);
  const key = (blocks: readonly Block[]) => blocks.map((b) => `${b.blocker}>${b.attacker}`).sort().join(',');
  return key(before.blocks) === key(after.blocks) ? 0 : blocksWorth(ahead, me, after.blocks, s) - blocksWorth(s, me, before.blocks, s, before.trick);
}

/** Damage, -X/-X and destruction an opponent's spells and abilities on the stack aim at `c`. */
function aimedAt(s: GameState, me: PlayerId, c: CardInstance): { damage: number; shrink: number; destroy: boolean } {
  const out = { damage: 0, shrink: 0, destroy: false };
  for (const item of s.stack) {
    if (item.controller === me || !item.targets.some((t) => t.kind === 'card' && t.card === c.id)) continue;
    const source = item.kind === 'ability' ? item.source : item.card;
    for (const e of effectsOf(s, item)) {
      if (!CHOSEN_TARGET_KINDS.includes(e.target)) continue;
      if (e.effect === 'DealDamage') out.damage += amountOf(s, e.amount, item.controller, source);
      else if (e.effect === 'ModifyPT' && (e.toughness ?? 0) < 0) out.shrink -= e.toughness!;
      else if (e.effect === 'Destroy') out.destroy = true;
    }
  }
  return out;
}

/**
 * What a buff that ends this turn (+N/+N, a keyword) is worth on our creature `c` right now:
 * - saving it from damage, -X/-X or destruction aimed at it on the stack;
 * - once blockers are declared: a blocked attacker or a blocker it saves, the creatures it lets it kill, and an
 *   unblocked attacker's extra damage (a lot if that makes the hit lethal);
 * - before blockers are declared: an attacker's evasion, or the better blocks it lets us make against an attack;
 * - a sorcery in our first main phase: a little for a creature that can attack (it can't wait for blocks).
 * Otherwise a little less than nothing (a free trigger: a little more), so a pump spell waits for when it matters.
 */
function tempBuffScore(s: GameState, me: PlayerId, c: CardInstance, buff: TempBuff, ctx: ScoreContext): number {
  let score = 0;
  const aimed = aimedAt(s, me, c);
  if (aimed.damage > 0 || aimed.shrink > 0 || aimed.destroy) {
    const dies = (b?: TempBuff) =>
      !hasWith(s, c, 'Indestructible', b) && (aimed.destroy || aimed.damage + c.damage >= toughness(s, c) + (b?.toughness ?? 0) - aimed.shrink);
    if (dies() && !dies(buff)) score += value(s, c) + 1;
  }
  const combat = s.combat;
  if (combat && combat.blockersPending.length === 0 && (s.step === 'declareBlockers' || s.step === 'combatDamage')) {
    const onBattlefield = (id: InstanceId) => (s.cards[id]?.zone === 'battlefield' ? [s.cards[id]!] : []);
    const attack = combat.attacks.find((a) => a.attacker === c.id);
    if (attack) {
      const blockers = combat.blocks.filter((b) => b.attacker === c.id).flatMap((b) => onBattlefield(b.blocker));
      const isBlocked = (a: { attacker: InstanceId }) => !!combat.blockedAttackers?.includes(a.attacker) || combat.blocks.some((b) => b.attacker === a.attacker);
      // Damage already on its way to the same player from the unblocked attackers.
      const coming = combat.attacks
        .filter((a) => a.defender === attack.defender && !isBlocked(a) && s.cards[a.attacker])
        .reduce((n, a) => n + hitFor(s, s.cards[a.attacker]!), 0);
      if (blockers.length > 0) {
        score += fightGain(s, c, blockers, buff);
        // Trample: what's left after lethal damage to its blockers goes through (rule 702.19c).
        const through = (b?: TempBuff) => {
          if (!hasWith(s, c, 'Trample', b)) return 0;
          const deathtouch = hasWith(s, c, 'Deathtouch', b);
          return Math.max(0, hitWith(s, c, b) - blockers.reduce((n, o) => n + (deathtouch ? 1 : Math.max(0, toughness(s, o) - o.damage)), 0));
        };
        score += extraDamageGain(s, attack.defender, coming + through(), through(buff) - through());
      } else if (!isBlocked(attack)) score += extraDamageGain(s, attack.defender, coming, hitWith(s, c, buff) - hitWith(s, c));
    }
    for (const b of combat.blocks.filter((b) => b.blocker === c.id)) score += fightGain(s, c, onBattlefield(b.attacker), buff);
  }
  // Attacking, before blockers are declared: an evasion grant that leaves the defender nothing to block with.
  const attacking = combat?.attacks.find((a) => a.attacker === c.id);
  if (combat && attacking && s.step === 'declareAttackers') score += evasionGain(s, c, attacking.defender, buff);
  // Defending, before blockers are declared: the blocks it lets us make.
  score += blockingGain(s, me, c, buff);
  // A sorcery before combat: a little for a creature that can attack, and the evasion against the opponent it helps most.
  if (ctx.sorcery && !combat && s.activePlayer === me && s.step === 'main1' && !c.tapped && (!c.summoningSick || has(s, c, 'Haste'))) {
    score += Math.max(0, buff.power) / 2 + Math.max(0, ...opponents(s, me).map((o) => evasionGain(s, c, o, buff)));
  }
  return score !== 0 ? score : ctx.free ? 0.1 : -0.5;
}

function scoreTarget(s: GameState, me: PlayerId, effect: EffectSpec, target: Target, ctx: ScoreContext = {}): number {
  const amount = amountOf(s, effect.amount, me);
  const harmful =
    HARMFUL.has(effect.effect) || (effect.effect === 'ModifyPT' && (effect.toughness ?? 0) + (effect.power ?? 0) < 0);
  if (target.kind === 'player') {
    const mine = target.player === me;
    if (!harmful) return mine ? 2 : -2;
    if (mine) return -10;
    const life = s.players[target.player]!.life;
    return effect.effect === 'DealDamage' && amount >= life ? 50 : amount / 2 + (20 - life) / 10;
  }
  // Leaving out an "up to one" target: better than a bad target, worse than a good one.
  if (target.kind === 'none') return 0;
  if (target.kind === 'ability') {
    const item = s.stack.find((item) => item.id === target.ability);
    if (item?.kind === 'ability' && item.rule === 'monarch' && item.subject) {
      const creature = s.cards[item.subject];
      const recipient = creature?.zone === 'battlefield' && (creature.zoneChanges ?? 0) === item.subjectObject ? creature.controller : item.subjectController;
      return recipient === me ? -20 : 4;
    }
    return !item ? 0 : item.controller === me ? -20 : 4;
  }
  const c = s.cards[target.card]!;
  // A spell on the stack: counter an opponent's (the bigger the better), never your own.
  if (c.zone === 'stack') {
    const caster = s.stack.find((i) => i.kind === 'spell' && i.card === c.id)?.controller;
    return caster === me ? -20 : 2 + objectManaValue(s, c);
  }
  const mine = (c.zone === 'battlefield' ? c.controller : c.owner) === me;
  if (effect.effect === 'CopyCreature') { const d=copiableDefinition(s,c); return (d.power??0)+(d.toughness??0)+(d.keywords?.length??0)*2; }
  // Espers to Magicite: an artifact copy of the best creature card exiled this way.
  if (effect.effect === 'CreateTokenCopy' || effect.effect === 'ExileGraveyardsCopyCreature') return value(s, c);
  if (effect.effect === 'ReturnToBattlefield') return mine ? value(s, c) : -5;
  // Armory Automaton: any Equipment is worth taking, an opponent's too (it comes off their creature).
  if (effect.effect === 'AttachToThis') return Math.max(1, value(s, c));
  // Deepglow Skate: more of the good counters on your permanents, more of the bad ones on opponents'.
  if (effect.effect === 'DoubleCounters') {
    return allCounters(c).reduce((n, [kind, k]) => n + ((kind === 'stun' || kind === '-1/-1') === mine ? -k : k), 0);
  }
  // Guardian of Faith: phase out your creatures only to save them from an opponent's spell or ability.
  if (effect.effect === 'PhaseOut' && mine) {
    return s.stack.some((i) => i.controller !== me && i.targets.some((t) => t.kind === 'card' && t.card === c.id)) ? value(s, c) : -1;
  }
  // Sylvan Safekeeper: shroud or hexproof only saves a creature from an opponent's spell or ability aimed at it.
  if (effect.effect === 'GrantKeywords' && mine && effect.keywords?.length && effect.keywords.every((k) => k === 'Shroud' || k === 'Hexproof')) {
    if (effect.keywords.every((k) => has(s, c, k))) return -1;
    return s.stack.some((i) => i.controller !== me && i.targets.some((t) => t.kind === 'card' && t.card === c.id)) ? value(s, c) : -1;
  }
  // Depthshaker Titan: animated artifacts are sacrificed at the end step, so only tokens are worth it.
  if (effect.effect === 'BecomeCreature' && effect.sacrificeAtEndStep) return c.isToken ? 0.5 : -1;
  // Perpetual Timepiece: shuffle your graveyard back only when the library runs low.
  if (effect.effect === 'ShuffleIntoLibrary' && effect.anyNumberOfTargets) return mine && s.players[me]!.library.length < 10 ? value(s, c) : -0.1;
  // A pump or a keyword that ends this turn (Giant Growth, "gains first strike"): what it changes right now.
  if (!harmful && mine && c.zone === 'battlefield' && def(s, c).types.includes('creature')) {
    const buff = tempBuff(s, me, effect, c, ctx.alsoOnTarget);
    if (buff) return tempBuffScore(s, me, c, buff, ctx);
  }
  if (!harmful) return mine ? value(s, c) : -value(s, c);
  if (mine) return -2 * value(s, c);
  if (effect.effect === 'DealDamage') {
    // Damage only matters if it kills.
    const dies = !has(s, c, 'Indestructible') && amount + c.damage >= toughness(s, c);
    return dies ? value(s, c) + 1 : 0;
  }
  if (effect.effect === 'Destroy' && has(s, c, 'Indestructible')) return 0;
  if (effect.effect === 'Tap') return c.tapped ? 0 : value(s, c) / 3;
  if (effect.effect === 'ModifyPT') return toughness(s, c) + (effect.toughness ?? 0) <= 0 ? value(s, c) + 1 : 1;
  return value(s, c) + 1;
}

/**
 * "Destroy all ..." and similar: what it takes from opponents minus what it
 * costs `me`, with my own losses counting extra, so the AI wipes the board
 * when it's behind rather than when it's ahead.
 */
function massEffectScore(s: GameState, me: PlayerId, effect: EffectSpec, source: InstanceId): number {
  const harmful = HARMFUL.has(effect.effect);
  let score = 0;
  for (const pid of s.turnOrder) {
    for (const id of s.players[pid]!.battlefield) {
      const c = s.cards[id]!;
      if (!matchesObject(s, effect.filter, c, { controller: me, source })) continue;
      if (harmful && effect.effect === 'Destroy' && has(s, c, 'Indestructible')) continue;
      const v = value(s, c);
      if (c.controller === me) score += harmful ? -1.5 * v : v;
      else score += harmful ? v : -v;
    }
  }
  return score;
}

/** A spell or ability's score for `me`: positive means worth doing. */
function scoreOption(s: GameState, me: PlayerId, o: CostedOption, targetScores: Map<EffectSpec, Map<string, number>>): number {
  const a = o.action;
  const card = s.cards[a.card]!;
  const d = spellDefinition(def(s, card), a.type === 'CastSpell' && a.adventure);
  const targets = a.targets ?? [];
  let effects: EffectSpec[];
  if (a.type === 'CastSpell') {
    if (d.types.includes('creature') || d.types.includes('artifact') || d.types.includes('enchantment')) {
      // Permanents: bigger is better; Equipment needs creatures to be worth much (Job select brings one).
      return 2 + manaValue(o.cost) + (isEquipment(s, card) ? 1 : 0) + (a.gift ? permanentGiftUpside(s, me, d) - giftCost(d) : 0) + auraTargetScore(s, me, d, targets[0]);
    }
    effects = spellEffects(d, a);
  } else {
    effects = activatedMode(activatedAbilities(d)[a.ability]!, a.mode).effects;
    if (effects.some(e=>e.effect==='AnimateVehicle')) {
      if(card.crewed || card.tapped) return -100;
      const attacking=s.activePlayer===me && ['main1','beginCombat'].includes(s.step) && (!card.summoningSick || has(s,card,'Haste'));
      const defending=s.activePlayer!==me && s.step==='declareAttackers' && s.combat?.attacks.some(a=>a.defender===me);
      // Crew taps its cost cards; Phantom Train sacrifices them.
      const paid = activatedAbilities(d)[a.ability]?.cost.sacrifice ? sacrificedCost(s, me, a.costCards ?? []) : (a.costCards??[]).reduce((n,id)=>n+value(s,s.cards[id]!)*0.2,0);
      return attacking || defending ? 2 + power(s,card)/2 - paid : -100;
    }
    if (effects.some(e=>e.effect==='AddMana')) {
      if (targets[0]?.kind !== 'player' || targets[0].player !== me) return -100;
      const canUse = s.players[me]!.hand.some(id=>!def(s,s.cards[id]!).types.includes('land'));
      return canUse ? 0.25 : -1;
    }
    if (effects.some((e) => e.effect === 'Attach')) return scoreEquip(s, me, card, targets[0]);
    // Bootlegger's Stash: a land's "{T}: Create a Treasure token" saves this turn's mana for later. That's worth it only
    // once the land's mana would go unused: in an end step (its own lands untap next; an opponent's turn is ending).
    const spec = activatedAbilities(d)[a.ability];
    if (d.types.includes('land') && spec?.cost.tap && !spec.cost.mana && effects.length > 0 && effects.every((e) => e.effect === 'CreateToken' && !!e.token && !!s.cardDefs[e.token]?.subtypes?.includes('Treasure'))) {
      return s.step === 'end' ? 1 : -1;
    }
    if (effects.some((e) => e.effect === 'SearchLibraryToHand')) return needsLand(s, me) ? 3 : -1;
    // Fetch lands (Evolving Wilds, Fabled Passage): crack them while the library still has a land they can find.
    const fetch = effects.find((e) => e.effect === 'SearchLibraryToBattlefield');
    if (fetch && d.types.includes('land')) {
      const findable = s.players[me]!.library.some((id) => matchesObject(s, fetch.filter, s.cards[id]!, { controller: me }));
      return findable ? 1.5 : -1;
    }
  }
  // A sorcery-speed spell or ability can't wait for blocks.
  const ctx: ScoreContext = {
    sorcery: a.type === 'CastSpell' ? !castsAtInstantSpeed(s, me, card, d) : !!activatedAbilities(d)[a.ability]?.sorcerySpeed,
  };
  let score = 0;
  let i = 0;
  for (const e of effects) {
    // Firebreathing, "creatures you control get +1/+1 until end of turn": what it changes for each of ours right now.
    const team = e.target === 'EachCreatureYouControl' || (e.target === 'AllPermanents' && e.filter?.controller === 'You');
    if ((e.target === 'This' || team) && (e.effect === 'ModifyPT' || e.effect === 'GrantKeywords' || e.effect === 'GrantFlags') && (e.power ?? 0) + (e.toughness ?? 0) >= 0) {
      const ours = team
        ? creatures(s, me).filter((c) => e.target !== 'AllPermanents' || matchesObject(s, e.filter, c, { controller: me, source: card.id }))
        : card.zone === 'battlefield' && def(s, card).types.includes('creature') ? [card] : [];
      const gains = ours.flatMap((c) => {
        const buff = tempBuff(s, me, e, c);
        return buff ? [tempBuffScore(s, me, c, buff, ctx)] : [];
      });
      if (gains.length > 0) {
        score += gains.some((g) => g > 0) ? gains.filter((g) => g > 0).reduce((n, g) => n + g, 0) : -0.5;
        continue;
      }
    }
    if (CHOSEN_TARGET_KINDS.includes(e.target)) {
      const target = targets[i++]!;
      let scores = targetScores.get(e);
      if (!scores) { scores = new Map(); targetScores.set(e, scores); }
      const key = JSON.stringify(target);
      // "Target creature gets +1/+0. It can't be blocked this turn": the later effects on the same creature count too.
      const later = effects.slice(effects.indexOf(e) + 1);
      const end = later.findIndex((x) => x.target !== 'PreviousTarget');
      const alsoOnTarget = end < 0 ? later : later.slice(0, end);
      if (!scores.has(key)) scores.set(key, scoreTarget(s, me, e, target, { ...ctx, alsoOnTarget }));
      score += scores.get(key)!;
      continue;
    }
    if (e.target === 'AllPermanents') {
      score += massEffectScore(s, me, e, card.id);
      continue;
    }
    if (e.effect === 'SacrificeGreatestPower' && e.target === 'EachOpponent') {
      for (const p of opponents(s, me)) {
        const theirs = creatures(s, p);
        if (theirs.length > 0) score += Math.max(...theirs.map((c) => value(s, c)));
      }
      continue;
    }
    // Hoarder's Overflow: "draw cards equal to the number of stash counters on this".
    const amount = typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'sourceCounters' ? (allCounters(card).find(([k]) => k === (e.amount as { counter?: string }).counter)?.[1] ?? 0) : amountOf(s, e.amount, me);
    // "Discard your hand": the cards given up (they're drawn back above when it's a wheel).
    if (e.effect === 'Discard' && e.entireHand && e.target === 'You') score -= s.players[me]!.hand.filter((id) => id !== card.id).length * 1.5;
    // Its own cost cards count below when they're sacrificed (Sephiroth, Fallen Hero).
    if (e.effect === 'ReturnToBattlefield' && e.target === 'This' && card.zone === 'graveyard') score += value(s, card) - (a.type === 'ActivateAbility' && activatedAbilities(d)[a.ability]?.cost.sacrifice ? 0 : (a.costCards ?? []).reduce((n, id) => n + value(s, s.cards[id]!), 0));
    if (e.effect === 'BecomeMonarch' && e.target === 'You') score += s.monarch === me ? 0.2 : 3;
    if (e.effect === 'ChooseFate' && a.costCards?.length) score += Math.min(...a.costCards.map(id => value(s, s.cards[id]!))) - 1;
    if (e.effect === 'GainLife' && e.target === 'You') score += s.players[me]!.life <= 12 ? amount / 2 : 0.1;
    if (e.effect === 'DrawCards' && e.target === 'You') score += amount * 1.5;
    if (e.effect === 'CreateToken') score += amount * 2;
    if (e.effect === 'AddCounters' && e.target === 'EachCreatureYouControl') score += creatures(s, me).length;
    if (e.effect === 'LookAndExileTop') score += s.players[me]!.library.length > 1 ? 0.5 : -100;
    if (e.effect === 'PlayLinkedExile') {
      const linked = Object.values(s.cards).filter(c => c.zone === 'exile' && c.linkedExile?.source === card.id && c.linkedExile.sourceObject === (card.zoneChanges ?? 0) && !(c.castPermission?.player === me && c.castPermission.turn === s.turnNumber));
      const sorceryTime = s.activePlayer === me && ['main1', 'main2'].includes(s.step) && s.stack.length === 0;
      const useful = linked.some(c => {
        // Do not consult identities this controller has never been allowed to see.
        if (!c.linkedExile!.lookers.includes(me)) return true;
        const d = def(s, c);
        if (d.types.includes('land')) return sorceryTime && s.players[me]!.landsPlayedThisTurn < 1;
        if (!sorceryTime && !d.types.includes('instant') && !d.keywords?.includes('Flash')) return false;
        return planTaps(s, me, reduceGeneric(parseManaCost(d.manaCost), amount)) !== null;
      });
      score += useful ? 2 : -100;
    }
    if (e.effect === 'Surveil' || e.effect === 'Mill') score += 0.2;
    if (e.effect === 'ModifyPT' && e.target === 'EachOpponentCreature') score += opponents(s, me).length;
  }
  // A sacrifice cost gives up what's sacrificed: a spell's (Deadly Dispute, kicker—sacrifice) or an ability's
  // (Zuran Orb, Viscera Seer, Arcbound Ravager), spare tokens and lands costing little.
  if (a.type === 'CastSpell' && (d.additionalCost?.sacrifice || (d.additionalCost?.sacrificeX && d.costReduction?.perSacrificedX) || d.kickerSacrifice)) score -= sacrificedCost(s, me, a.costCards ?? []);
  if (a.type === 'ActivateAbility' && activatedAbilities(d)[a.ability]?.cost.sacrifice) score -= sacrificedCost(s, me, a.costCards ?? []);
  // Ygra, Eater of All gives each other creature "{2}, {T}, Sacrifice this permanent: You gain 3 life": the creature is given up too.
  const own = a.type === 'ActivateAbility' ? activatedAbilities(d)[a.ability] : undefined;
  if (own?.cost.sacrificeThis && d.types.includes('creature') && own.effects.every((e) => e.effect === 'GainLife')) score -= sacrificedCost(s, me, [card.id]);
  // "Remove a counter" of a chosen kind: keep the useful ones (+1/+1, shield) if another kind will do.
  if (a.type === 'ActivateAbility' && a.counterKind) score -= a.counterKind === '+1/+1' || a.counterKind === 'shield' || a.counterKind === 'loyalty' ? 0.5 : a.counterKind === 'stun' ? -0.25 : 0;
  // Ward on an opponent's target: paid as its trigger resolves, after the spell or ability's own cost.
  score -= wardPenalty(s, me, targets, o.cost, a.type === 'CastSpell' && card.zone === 'hand' ? 1 + (a.costCards?.length ?? 0) : a.costCards?.length ?? 0);
  // Gift: what the opponent gets; its upside is in the spell's gift effects (scored above).
  if (a.type === 'CastSpell' && a.gift) score -= giftCost(d);
  return score;
}

/** An Aura that hurts what it enchants (or takes it: Kitnap, Tractor Beam) belongs on an opponent's permanent. */
function harmfulAura(d: CardDefinition): boolean {
  return (d.statics ?? []).some((st) => (typeof st.power === 'number' && st.power < 0) || st.goaded || st.doesntUntap || st.losesAllAbilities || st.cantAttackOrBlock || st.controlAffected);
}

/** An Aura spell's target: a harmful one on an opponent's best permanent, a helpful one on ours. */
function auraTargetScore(s: GameState, me: PlayerId, d: CardDefinition, target: Target | undefined): number {
  if (!d.enchant || d.enchantGraveyardCreature || target?.kind !== 'card') return 0;
  const c = s.cards[target.card];
  if (!c || c.zone !== 'battlefield') return 0;
  const mine = c.controller === me;
  if (harmfulAura(d)) return mine ? -6 : value(s, c) / 2;
  return mine ? value(s, c) / 4 : -6;
}

/** What promising a gift hands the opponent: a card most, a Treasure, Food or tapped Fish less; an extra turn or an 8/8 far more. */
function giftCost(d: CardDefinition): number {
  return d.gift === 'extraTurn' ? 8 : d.gift === 'octopus' ? 5 : d.gift === 'card' ? 1.5 : d.gift === 'treasure' ? 1.2 : 1;
}

/**
 * A permanent's "if the gift was promised" enter trigger: worth what it would do now
 * (Scrapshooter destroys an opponent's artifact or enchantment; Starforged Sword attaches for free).
 */
function permanentGiftUpside(s: GameState, me: PlayerId, d: CardDefinition): number {
  let upside = 0;
  for (const t of d.triggers ?? []) {
    // Kitnap: promising it spares the stolen creature its three stun counters.
    if (t.effects.some((x) => x.if === 'giftNotPromised')) upside += 2.5;
    if (!t.ifGiftPromised) continue;
    const e = t.effects.find((x) => CHOSEN_TARGET_KINDS.includes(x.target));
    if (!e) continue;
    const matches = Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && matchesObject(s, e.filter, c, { controller: me }));
    if (e.effect === 'Destroy') upside += Math.max(0, ...matches.filter((c) => c.controller !== me).map((c) => value(s, c) + 1));
    else if (e.effect === 'Attach') upside += matches.some((c) => c.controller === me) ? 2.5 : 0;
    else upside += matches.length > 0 ? 1 : 0;
  }
  return upside;
}

/** Equip is worth it when it moves gear onto a better creature. */
function scoreEquip(s: GameState, me: PlayerId, equipment: CardInstance, target: Target | undefined): number {
  if (target?.kind !== 'card') return -1;
  const creature = s.cards[target.card]!;
  const current = equipment.attachedTo ? s.cards[equipment.attachedTo] : undefined;
  if (current?.id === creature.id) return -1;
  const gain = value(s, creature) - (current ? value(s, current) + 2 : 0);
  return creature.controller === me ? gain : -1;
}

function needsLand(s: GameState, me: PlayerId): boolean {
  const hand = s.players[me]!.hand.map((id) => def(s, s.cards[id]!));
  const lands = controlled(s, me).filter((c) => def(s, c).types.includes('land')).length;
  return lands < 6 && !hand.some((d) => d.types.includes('land'));
}

/**
 * The next action toward the best spell or ability available now: tap a
 * mana source, or cast/activate once the pool can pay. Null if nothing is
 * worth doing.
 */
const isFreeCast = (o: CostedOption) => o.action.type === 'CastSpell' && !!o.action.freeCastSource;

/**
 * Escalate ("Tap an untapped creature you control"): which creatures to tap. Creatures that can't make mana
 * first, then ones that couldn't attack this turn anyway, then the least valuable.
 */
function escalateTaps(s: GameState, me: PlayerId, pool: readonly InstanceId[], n: number): InstanceId[] {
  const couldAttack = (c: CardInstance) => s.activePlayer === me && ['upkeep', 'draw', 'main1', 'beginCombat'].includes(s.step) && (!c.summoningSick || has(s, c, 'Haste'));
  const rank = (id: InstanceId) => {
    const c = s.cards[id]!;
    return (manaChoices(s, c).length > 0 ? 1000 : 0) + (couldAttack(c) ? 100 : 0) + value(s, c);
  };
  return [...pool].sort((a, b) => rank(a) - rank(b)).slice(0, n);
}

/** Casualty: the least valuable creature, if it's a small token or creature (a copy of the spell is worth more); else none. */
function casualtyPick(s: GameState, pool: readonly InstanceId[], tapped: readonly InstanceId[]): InstanceId | undefined {
  const [cheapest] = pool.filter((id) => !tapped.includes(id)).map((id) => s.cards[id]!).sort((a, b) => value(s, a) - value(s, b));
  if (!cheapest) return undefined;
  return value(s, cheapest) <= (cheapest.isToken ? 4 : 2.5) ? cheapest.id : undefined;
}

/**
 * Our first main phase, before combat: when an attack we'd make counts on a trick in hand (`planAttacks`), the lands
 * that pay for it (not attackers, not mana already in the pool). Spells that would need them wait until after combat.
 */
function trickReserve(s: GameState, me: PlayerId, memory?: Memory): Reserve | undefined {
  if (s.activePlayer !== me || s.step !== 'main1' || s.combat) return undefined;
  // Planeswalker attacks don't change the trick: a fixed roll keeps the bot's random choices for the real attack.
  const { trick } = planAttacks(s, me, memory, () => 1);
  if (!trick) return undefined;
  return reserveFor(s, me, trick, Infinity, creatures(s, me).filter((c) => canAttack(s, c, me)).map((c) => c.id));
}

/** Mana sources to keep untapped for a trick; a spell or ability worth more than `worth` may still use them. */
interface Reserve {
  cards: readonly InstanceId[];
  worth: number;
}

/** The mana sources that would pay for `trick` (not mana already in the pool, not `exclude` or the trick's target). */
function reserveFor(s: GameState, me: PlayerId, trick: Trick, worth: number, exclude: readonly InstanceId[] = []): Reserve | undefined {
  const pool = Object.fromEntries(MANA_TYPES.map((m) => [m, 0])) as Record<(typeof MANA_TYPES)[number], number>;
  const empty = { ...s, players: { ...s.players, [me]: { ...s.players[me]!, manaPool: pool, restrictedMana: {} } } };
  const o = trick.option;
  const taps = planTaps(empty, me, o.cost, { forEquipment: o.forEquipment, forNoncreatureSpell: o.forNoncreatureSpell ?? false, forArtifact: o.forArtifact ?? false, ...restrictedTapOptions(o.restricted), exclude: [...exclude, trick.target] });
  return taps && taps.length > 0 ? { cards: taps.map((t) => t.card), worth } : undefined;
}

/**
 * Mana for a trick our blocks would count on, worth the attacker it kills:
 * - an opponent's attack declared, blocks not yet: the trick block `planBlocks` makes;
 * - after our combat (our second main phase, end step), or an opponent's turn before attacks: an opponent's creature
 *   that would attack us (none of our untapped creatures blocks it, kills it and survives, as `planAttacks` judges)
 *   and that a trick in hand lets one of our untapped creatures block, kill and survive; the most valuable one.
 */
function blockReserve(s: GameState, me: PlayerId): Reserve | undefined {
  const combat = s.combat;
  if (s.activePlayer !== me && combat?.attacks.length) {
    if (s.step !== 'declareAttackers' || combat.blocks.length > 0) return undefined;
    const plan = planBlocks(s, me, combatTricks(s, me));
    const block = plan.trick && plan.blocks.find((b) => b.blocker === plan.trick!.target);
    const attacker = block && s.cards[block.attacker];
    return plan.trick && attacker ? reserveFor(s, me, plan.trick, value(s, attacker)) : undefined;
  }
  const ours = s.activePlayer === me && (s.step === 'main2' || s.step === 'end');
  const theirs = s.activePlayer !== me && (s.step === 'upkeep' || s.step === 'draw' || s.step === 'main1' || s.step === 'beginCombat');
  if (!ours && !theirs) return undefined;
  const tricks = combatTricks(s, me).filter((t) => !s.cards[t.target]!.tapped);
  if (tricks.length === 0) return undefined;
  const blockers = creatures(s, me).filter((b) => !b.tapped);
  const loses = (x: CardInstance, b: CardInstance) => {
    const fight = combatOutcome(s, x, [b]);
    return canBlock(s, b, x) && fight.dies && fight.killed.length === 0;
  };
  let best: { trick: Trick; worth: number } | undefined;
  for (const o of theirs ? [s.activePlayer] : opponents(s, me)) {
    for (const x of creatures(s, o)) {
      // On their turn it must be able to attack now; after our combat, their creatures untap and lose summoning sickness first.
      if (theirs && !canAttack(s, x, o)) continue;
      if (power(s, x) <= 0 || has(s, x, 'Defender') || !canAttackPlayer(s, x, me) || blockers.some((b) => loses(x, b))) continue;
      for (const t of tricks) {
        const b = s.cards[t.target]!;
        if (!canBlock(s, b, x)) continue;
        const fight = combatOutcome(cautious(s, x, mayHaveTrick(s, o, ours)), b, [x], t.buff);
        if (!fight.dies && fight.killed.includes(x.id) && (!best || value(s, x) > best.worth)) best = { trick: t, worth: value(s, x) };
      }
    }
  }
  return best ? reserveFor(s, me, best.trick, best.worth) : undefined;
}

/**
 * `reserve`: mana sources to keep untapped for a trick (`trickReserve`, `blockReserve`); a spell or ability scored
 * above its worth may use them anyway.
 */
function bestPlay(s: GameState, me: PlayerId, legal: Action[], scorer?: (o: CostedOption) => number, reserve?: Reserve): Action | null {
  const plan = optionTapPlanner(s, me);
  const keeping = reserve ? optionTapPlanner(s, me, reserve.cards) : plan;
  const targetScores = new Map<EffectSpec, Map<string, number>>();
  const options = [...castOptions(s, me), ...abilityOptions(s, me)]
    .map((o) => ({ o, score: scorer ? scorer(o) : scoreOption(s, me, o, targetScores) }))
    .filter(({ score }) => score > 0)
    // A free cast (Zaffai and the Tempests) beats paying for the same spell.
    .sort((a, b) => b.score - a.score || Number(isFreeCast(b.o)) - Number(isFreeCast(a.o)) || manaValue(b.o.cost) - manaValue(a.o.cost));
  for (const { o, score } of options) {
    const taps = (reserve && score <= reserve.worth ? keeping : plan)(o);
    if (!taps) continue;
    if (taps.length > 0) return tapActions(me, taps)[0]!;
    // Only return actions the engine agrees are legal right now.
    if (legal.some((a) => JSON.stringify(a) === JSON.stringify(o.action))) {
      let a = o.action;
      if (a.type === 'CastSpell' && a.tapCreaturesPool && a.tapCreatures) a = { ...a, tapCreatures: escalateTaps(s, me, a.tapCreaturesPool, a.tapCreatures.length) };
      // Casualty (Silverquill): a copy of the spell for a creature that's worth little.
      if (a.type === 'CastSpell' && a.casualtyPool) {
        const pick = casualtyPick(s, a.casualtyPool, a.tapCreatures ?? []);
        if (pick) a = { ...a, casualty: pick };
      }
      return a;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Combat
// ---------------------------------------------------------------------------

/**
 * Whom to attack, with what (threat assessment). In order:
 *  1. If attacking one opponent with everything is likely lethal, do it
 *     (the most threatening such opponent).
 *  2. Keep back enough blockers if an opponent could kill us next turn.
 *  3. Send each other attacker where it does the most good: at an opponent
 *     who can't profitably block it, weighted by how threatening they are,
 *     how close they are to dying, and any grudge.
 */
/** How often an attacker goes after a planeswalker its chosen opponent controls rather than the player (user, 2026-12-02: about 60-40). */
const PLANESWALKER_ATTACK_CHANCE = 0.6;

/** A small seeded random number generator (mulberry32), so a bot's choices repeat with its seed. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Each attacker may go after a planeswalker the opponent it chose controls instead
 * (about 60% of the time): the one with the least loyalty that the attackers already
 * sent at it don't finish off. Planeswalkers it may not attack are left alone
 * (Jace's "can't attack Jaces" ban, Tomik's one attacker each combat).
 */
function sendAtPlaneswalkers(s: GameState, me: PlayerId, attacks: Attack[], roll: () => number): Attack[] {
  const guarded = (controller: PlayerId) => s.players[controller]!.battlefield.some((id) => { const x = s.cards[id]!; return x.controller === controller && !x.phasedOut && !!currentDefinition(s, x).statics?.some((st) => st.planeswalkersOneAttacker); });
  const sent = new Map<InstanceId, number>();
  return attacks.map((a) => {
    const walkers = s.players[a.defender]!.battlefield
      .map((id) => s.cards[id]!)
      .filter((pw) => pw.controller === a.defender && !pw.phasedOut && currentDefinition(s, pw).types.includes('planeswalker'))
      .filter((pw) => !(s.attackBans ?? []).some((b) => b.turn === s.turnNumber && b.attacker === me && b.controller === pw.controller && (currentDefinition(s, pw).subtypes ?? []).includes(b.subtype)))
      .filter((pw) => !(guarded(a.defender) && sent.has(pw.id)))
      .map((pw) => ({ pw, left: (pw.namedCounters?.loyalty ?? 0) - (sent.get(pw.id) ?? 0) }))
      .filter((w) => w.left > 0)
      .sort((x, y) => x.left - y.left);
    if (walkers.length === 0 || roll() >= PLANESWALKER_ATTACK_CHANCE) return a;
    const target = walkers[0]!.pw;
    sent.set(target.id, (sent.get(target.id) ?? 0) + hitFor(s, s.cards[a.attacker]!));
    return { ...a, planeswalker: target.id };
  });
}

function chooseAttacks(s: GameState, me: PlayerId, memory?: Memory, roll: () => number = Math.random): Attack[] {
  return planAttacks(s, me, memory, roll).attacks;
}

/** The attacks `chooseAttacks` makes, and the trick in hand one of them counts on (its mana must stay open). */
function planAttacks(s: GameState, me: PlayerId, memory?: Memory, roll: () => number = Math.random): { attacks: Attack[]; trick?: Trick } {
  // The engine's canAttack also covers "can't attack" effects (Observed Stasis).
  const ready = creatures(s, me).filter((c) => canAttack(s, c, me) && power(s, c) > 0);
  const opps = opponents(s, me);
  if (ready.length === 0 || opps.length === 0) return { attacks: [] };
  const threat = new Map(opps.map((o) => [o, threatOf(s, me, o, memory)]));

  // 1. Lethal: total damage beats their life plus what their blockers could soak up.
  const lethalOn = opps
    .filter((o) => {
      if (!ready.every((c) => canAttackPlayer(s, c, o))) return false;
      const blockers = creatures(s, o).filter((c) => !c.tapped);
      const total = ready.reduce((n, c) => n + hitFor(s, c), 0);
      const soak = blockers.length * Math.max(2, ...ready.map((c) => hitFor(s, c)));
      return blockers.length === 0 ? total >= s.players[o]!.life : total - soak >= s.players[o]!.life;
    })
    .sort((a, b) => threat.get(b)! - threat.get(a)!);
  if (lethalOn.length > 0) return { attacks: ready.map((c) => ({ attacker: c.id, defender: lethalOn[0]! })) };

  // 2. Defense: the most damage any one opponent could swing at us next turn.
  const myLife = s.players[me]!.life;
  const incoming = Math.max(0, ...opps.map((o) => attackers(s, o).reduce((n, c) => n + hitFor(s, c), 0)));
  const holdBack = new Set<InstanceId>();
  if (incoming >= myLife) {
    // Keep the sturdiest creatures home until the expected damage is survivable.
    let stopped = 0;
    for (const c of [...ready].sort((a, b) => toughness(s, b) - toughness(s, a))) {
      if (incoming - stopped < myLife) break;
      holdBack.add(c.id);
      stopped += Math.max(...opps.flatMap((o) => attackers(s, o).map((a) => hitFor(s, a))), 0);
    }
  }

  const melee = ready.some(c=>!holdBack.has(c.id) && has(s,c,'Melee'));
  // 3. Each remaining attacker picks its best defender.
  const maxThreat = Math.max(1, ...threat.values());
  const attacks: Attack[] = [];
  // Pumps in hand with the mana for them (attackers tap, so not from those); one attacker per combat counts on one.
  const tricks = combatTricks(s, me, ready.map((c) => c.id));
  let trickUsed: Trick | undefined;
  // An opponent with a card in hand and mana open may pump a blocker: fights that only just go our way don't count.
  const risky = new Map(opps.map((o) => [o, mayHaveTrick(s, o)]));
  for (const a of ready) {
    if (holdBack.has(a.id)) continue;
    let best: { defender: PlayerId; score: number; trick?: Trick } | null = null;
    for (const o of opps) {
      if (!canAttackPlayer(s, a, o)) continue;
      const blockers = blockersFor(s, o, a);
      // A blocker that kills it and survives (first strike counted; one point bigger when they may have a trick) makes
      // the attack a loss, unless a trick in hand turns that fight around.
      const loses = (buff?: TempBuff) => blockers.some((b) => { const fight = combatOutcome(cautious(s, b, risky.get(o)!), a, [b], buff); return fight.dies && fight.killed.length === 0; });
      const trick = loses() ? tricks.find((t) => t.target === a.id && !loses(t.buff)) : undefined;
      if (loses() && (trickUsed || !trick)) continue;
      const getsThrough = blockers.length === 0;
      const life = s.players[o]!.life;
      const score =
        (threat.get(o)! / maxThreat) * 3 + // the biggest threat
        (getsThrough ? hitFor(s, a) / Math.max(1, life) : 0) * 4 + // damage that matters
        (getsThrough ? 1 : 0) +
        (melee && !attacks.some(a=>a.defender===o) ? 2 : 0) +
        Math.max(0, 10 - life) * 0.15; // finishing off a player who's nearly out
      if (!best || score > best.score) best = { defender: o, score, ...(trick ? { trick } : {}) };
    }
    if (best) attacks.push({ attacker: a.id, defender: best.defender });
    if (best?.trick) trickUsed = best.trick;
  }
  return { attacks: sendAtPlaneswalkers(s, me, attacks, roll), ...(trickUsed ? { trick: trickUsed } : {}) };
}

function chooseBlocks(s: GameState, me: PlayerId): Block[] {
  return planBlocks(s, me, combatTricks(s, me)).blocks;
}

/**
 * Our blocks: for each attacker (the biggest first) a blocker that kills it and survives, else one that survives, else
 * an even-or-cheaper trade (when its controller may have a trick, a blocker that still would with it one point
 * bigger comes first); then one block counting on a trick in hand (`tricks`: the pump that lets a blocker kill an
 * attacker nothing else stopped and survive, the most valuable attacker); then chump blocks while the damage would
 * be lethal.
 */
function planBlocks(s: GameState, me: PlayerId, tricks: readonly Trick[]): { blocks: Block[]; trick?: Trick } {
  const incoming = (s.combat?.attacks ?? [])
    .filter((a) => a.defender === me)
    .map((a) => s.cards[a.attacker]!)
    .filter((c) => c.zone === 'battlefield')
    .sort((a, b) => power(s, b) - power(s, a));
  const available = new Set<InstanceId>(creatures(s, me).filter((c) => !c.tapped).map((c) => c.id));
  const blocks: Block[] = [];
  let unblockedDamage = incoming.reduce((n, c) => n + power(s, c), 0);
  const riskyPlayers = new Map<PlayerId, boolean>();
  const riskyFrom = (p: PlayerId) => riskyPlayers.get(p) ?? riskyPlayers.set(p, mayHaveTrick(s, p)).get(p)!;

  for (const attacker of incoming) {
    if (has(s, attacker, 'Menace')) continue;
    // Each blocker's fight with it, first strike counted (a first striker that kills it first takes no damage), and
    // the same fight with it one point bigger when its controller may have a trick (`sure`).
    const pumped = cautious(s, attacker, riskyFrom(attacker.controller));
    const options = [...available]
      .map((id) => s.cards[id]!)
      .filter((b) => canBlock(s, b, attacker))
      .map((b) => ({ b, fight: combatOutcome(s, b, [attacker]), sure: combatOutcome(pumped, b, [attacker]) }));
    const wins = (f: { dies: boolean; killed: InstanceId[] }) => f.killed.length > 0 && !f.dies;
    // Best: kill it and survive (a blocker that still would against a trick first). Next: trade with something cheaper or equal.
    const safe = (options.find((o) => wins(o.fight) && wins(o.sure)) ?? options.find((o) => wins(o.fight)))?.b;
    const trade = options.find((o) => o.fight.killed.length > 0 && power(s, o.b) <= power(s, attacker))?.b;
    const wall = (options.find((o) => !o.fight.dies && !o.sure.dies) ?? options.find((o) => !o.fight.dies))?.b;
    const pick = safe ?? wall ?? trade;
    if (pick) {
      blocks.push({ blocker: pick.id, attacker: attacker.id });
      available.delete(pick.id);
      unblockedDamage -= power(s, attacker);
    }
  }
  // One block counting on a trick in hand (Giant Growth after blockers are declared): it kills the attacker and survives,
  // even one point bigger when its controller may have a trick of their own (or ours would be two cards for one).
  let trick: { trick: Trick; attacker: CardInstance; worth: number } | undefined;
  for (const attacker of incoming) {
    if (has(s, attacker, 'Menace') || blocks.some((b) => b.attacker === attacker.id)) continue;
    for (const t of tricks) {
      const b = s.cards[t.target]!;
      if (!available.has(b.id) || !canBlock(s, b, attacker)) continue;
      const fight = combatOutcome(cautious(s, attacker, riskyFrom(attacker.controller)), b, [attacker], t.buff);
      if (!fight.dies && fight.killed.length > 0 && (!trick || value(s, attacker) > trick.worth)) trick = { trick: t, attacker, worth: value(s, attacker) };
    }
  }
  if (trick) {
    blocks.push({ blocker: trick.trick.target, attacker: trick.attacker.id });
    available.delete(trick.trick.target);
    unblockedDamage -= power(s, trick.attacker);
  }
  // Chump block the biggest remaining attackers if the damage would be lethal.
  for (const attacker of incoming) {
    if (unblockedDamage < s.players[me]!.life) break;
    if (has(s, attacker, 'Menace') || blocks.some((b) => b.attacker === attacker.id)) continue;
    const chump = [...available].map((id) => s.cards[id]!).find((b) => canBlock(s, b, attacker));
    if (!chump) continue;
    blocks.push({ blocker: chump.id, attacker: attacker.id });
    available.delete(chump.id);
    unblockedDamage -= power(s, attacker);
  }
  return { blocks, ...(trick ? { trick: trick.trick } : {}) };
}

// ---------------------------------------------------------------------------
// Other decisions
// ---------------------------------------------------------------------------

/** Aims a trigger by scoring each legal choice. */
function chooseTriggerTargets(s: GameState, me: PlayerId, legal: Action[]): Action {
  const t = s.triggerQueue[0]!;
  const effects = queuedTriggerSpec(s, t).effects.filter((e) =>
    CHOSEN_TARGET_KINDS.includes(e.target),
  );
  const score = (a: Action) =>
    a.type === 'ChooseTargets' ? a.targets.reduce((n, target, i) => n + scoreTarget(s, me, effects[i]!, target, { free: true }) + (target.kind==='card' && queuedTriggerSpec(s,t).effects.some(e=>e.effect==='CopyCreature'&&e.target==='PreviousTarget') ? scoreTarget(s,me,{effect:'CopyCreature',target:'TargetCreature'},target) : 0), 0) - wardPenalty(s, me, a.targets, null) : -1e9;
  return [...legal].sort((a, b) => score(b) - score(a))[0]!;
}

/**
 * "You may" abilities in the kits are upsides, so say yes when the cost is
 * affordable: tap for it first, and keep at least 5 life.
 */
function decideOptional(s: GameState, me: PlayerId, legal: Action[]): Action {
  const item = s.stack.at(-1)!;
  const cost = item.kind === 'ability' ? triggerSpec(s, item)?.cost : undefined;
  const no: Action = { type: 'Decide', player: me, accept: false };
  const life = item.kind === 'ability' ? triggerLifeCost(s, item) : undefined;
  if (life !== undefined && s.players[me]!.life - life < 5) return no;
  // "You may pay {X}" (Tester of the Tangential): the most X it can pay, tapping for it first.
  if (cost?.mana && (parseManaCost(cost.mana).x ?? 0) > 0 && item.kind === 'ability') {
    // "When you do, move X counters onto another target creature": only worth paying with another creature of its own.
    if (!creatures(s, me).some((c) => c.id !== item.source && !c.phasedOut)) return no;
    const offers = legal.filter((a): a is Extract<Action, { type: 'Decide' }> => a.type === 'Decide' && a.accept && a.x !== undefined);
    // The largest X it can reach: paid if the pool covers it, else tap toward it (not a smaller X after one land).
    for (let x = triggerCostMaxX(s, item); x >= 1; x--) {
      const offer = offers.find((a) => a.x === x);
      if (offer) return offer;
      const taps = planTaps(s, me, triggerManaCost(cost.mana, x));
      if (taps && taps.length > 0) return tapActions(me, taps)[0]!;
    }
    return no;
  }
  // Byway Barterer: "you may discard your hand. If you do, draw two cards": only when that's no fewer cards.
  const effects = item.kind === 'ability' ? triggerSpec(s, item)?.effects ?? [] : [];
  if (effects.some((e) => e.effect === 'Discard' && e.entireHand && e.target === 'You')) {
    const draws = effects.find((e) => e.effect === 'DrawCards' && e.target === 'You');
    if (s.players[me]!.hand.length > (typeof draws?.amount === 'number' ? draws.amount : 0)) return no;
  }
  // "You may sacrifice ... If you do": only for a payoff worth more than what it costs.
  if (sacrificeTriggerWorthIt(s, me, item) === false) return no;
  if (legal.some((a) => a.type === 'Decide' && a.accept)) return { type: 'Decide', player: me, accept: true };
  const taps = planTaps(s, me, cost?.mana);
  return taps && taps.length > 0 ? tapActions(me, taps)[0]! : no;
}

/**
 * Legend rule: keep the copy that's worth the most right now, counting
 * +1/+1 counters, Equipment and other buffs (they're in its current stats).
 */
function chooseLegendToKeep(s: GameState, me: PlayerId, cards: InstanceId[]): Action {
  const worth = (id: InstanceId) => {
    const c = s.cards[id]!;
    const gear = controlled(s, me).filter((e) => e.attachedTo === id).length;
    return value(s, c) + gear * 2 + (c.tapped ? 0 : 0.5) + (c.summoningSick ? 0 : 0.5);
  };
  const keep = [...cards].sort((a, b) => worth(b) - worth(a))[0]!;
  return { type: 'ChooseLegend', player: me, keep };
}

/** Surveil: bin extra lands once there are plenty; keep everything else. */
function chooseSurveil(s: GameState, me: PlayerId, card: InstanceId): Action {
  const isLand = def(s, s.cards[card]!).types.includes('land');
  const lands = controlled(s, me).filter((c) => def(s, c).types.includes('land')).length;
  return { type: 'Surveil', player: me, toGraveyard: isLand && lands >= 5 };
}

// ---------------------------------------------------------------------------
// Opening hands
// ---------------------------------------------------------------------------

const isLandCard = (s: GameState, id: InstanceId) => def(s, s.cards[id]!).types.includes('land');

/**
 * Bottoms cards to leave about 40% lands: surplus lands first if the hand is
 * land-heavy, otherwise the most expensive spells.
 */
function chooseBottom(s: GameState, me: PlayerId, count: number): Action {
  const hand = s.players[me]!.hand;
  const keptSize = hand.length - count;
  const wantLands = Math.max(2, Math.round(keptSize * 0.4));
  const lands = hand.filter((id) => isLandCard(s, id));
  const spells = hand
    .filter((id) => !isLandCard(s, id))
    .sort((a, b) => manaValue(parseManaCost(def(s, s.cards[b]!).manaCost)) - manaValue(parseManaCost(def(s, s.cards[a]!).manaCost)));
  const bottom: InstanceId[] = [];
  const surplusLands = lands.slice(wantLands);
  for (const id of [...surplusLands, ...spells, ...lands]) {
    if (bottom.length === count) break;
    if (!bottom.includes(id)) bottom.push(id);
  }
  return { type: 'BottomCards', player: me, cards: bottom };
}

/**
 * Choosing cards while something resolves. Discard: like bottoming after a
 * mulligan (surplus lands, then the most expensive spells); a whole hand only
 * when it's small. Sacrifice: the least valuable ("may": nothing). Keep: the
 * most valuable of our own, the least valuable of an opponent's.
 */
/**
 * Proliferate: your permanents with a helpful counter, and opponents' with a harmful one (each gets every kind it
 * has); among players, every opponent with poison counters, never yourself.
 */
export function proliferatePicks(s: GameState, me: PlayerId, cards: readonly string[]): string[] {
  const harmful = (k: string) => k === 'stun' || k === '-1/-1';
  return cards.filter((id) => {
    if (s.players[id]) return id !== me;
    const c = s.cards[id]!;
    const kinds = allCounters(c).map(([k]) => k as string);
    const bad = kinds.filter(harmful).length, good = kinds.length - bad;
    return c.controller === me ? good > bad : bad > good;
  });
}

/**
 * Permanents the computer gives up for something in return: noncreature tokens (Treasure, Clue, Food), creature
 * tokens no bigger than a 1/1, and lands beyond the fifth (basic and tapped ones first). Cheapest first.
 */
function sparePermanents(s: GameState, me: PlayerId, pool: readonly InstanceId[]): InstanceId[] {
  const lands = s.players[me]!.battlefield.filter((id) => isLandCard(s, id)).length;
  const tokens = pool
    .filter((id) => {
      const c = s.cards[id]!;
      return !!c.isToken && !isLandCard(s, id) && (!def(s, c).types.includes('creature') || value(s, c) <= 2.5);
    })
    .sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!));
  const landRank = (id: InstanceId) => (def(s, s.cards[id]!).supertypes?.includes('Basic') ? 0 : 2) + (s.cards[id]!.tapped ? 0 : 1);
  const spareLands = pool
    .filter((id) => isLandCard(s, id))
    .sort((a, b) => landRank(a) - landRank(b))
    .slice(0, Math.max(0, lands - 5));
  return [...tokens, ...spareLands];
}

/** What a land (or another mana source) is worth to the computer: more while it has three lands or fewer. */
function landWorth(s: GameState, me: PlayerId): number {
  return s.players[me]!.battlefield.filter((id) => isLandCard(s, id)).length <= 3 ? 4 : 2.5;
}

/**
 * What giving up this permanent costs the computer: little for a spare one, else roughly its worth, with a land
 * worth more while lands are few, a planeswalker by its loyalty, a mana source (Sol Ring) worth 2 more, a nontoken
 * creature a little more than a token of its size, and 2 more for each of its controller's Auras on it. Half for
 * one under an opponent's Aura (Observed Stasis), one it doesn't own (it may go back anyway) or one that can return
 * itself from the graveyard (The Falcon).
 */
function sacrificeCost(s: GameState, id: InstanceId, spare: ReadonlySet<InstanceId>): number {
  const c = s.cards[id]!;
  const d = def(s, c);
  if (spare.has(id)) return isLandCard(s, id) ? 0.5 : d.types.includes('creature') ? 1 : 0.75;
  let cost = d.types.includes('land')
    ? landWorth(s, c.controller) + (c.tapped ? 0 : 0.1) + (d.supertypes?.includes('Basic') ? 0 : 0.2)
    : d.types.includes('planeswalker')
      ? 2 + (allCounters(c).find(([k]) => k === 'loyalty')?.[1] ?? 0) / 2
      : value(s, c);
  if (!d.types.includes('land') && manaChoices(s, c).length > 0) cost += 2;
  if (d.types.includes('creature') && !c.isToken) cost += 0.5;
  let hostileAura = false;
  for (const pid of s.turnOrder) {
    for (const aid of s.players[pid]!.battlefield) {
      const aura = s.cards[aid]!;
      if (aura.attachedTo !== id || !def(s, aura).subtypes?.includes('Aura')) continue;
      if (aura.controller === c.controller) cost += 2;
      else hostileAura = true;
    }
  }
  // An opponent's Aura on it (Observed Stasis, Pacifism): worth half.
  if (hostileAura) cost /= 2;
  // The Falcon: it can come back from the graveyard by itself.
  if (d.activated?.some((a) => a.zone === 'graveyard' && a.effects.some((e) => e.effect === 'ReturnToBattlefield' && e.target === 'This'))) cost /= 2;
  if (c.owner !== c.controller) cost /= 2;
  return Math.max(0.25, cost);
}

/** Our permanents in the order the computer gives them up: the cheapest to sacrifice first, then the least valuable. */
function giveUpOrder(s: GameState, me: PlayerId, cards: readonly InstanceId[]): InstanceId[] {
  const spare = new Set(sparePermanents(s, me, cards));
  const cost = new Map(cards.map((id) => [id, sacrificeCost(s, id, spare)]));
  return [...cards].sort((a, b) => cost.get(a)! - cost.get(b)! || value(s, s.cards[a]!) - value(s, s.cards[b]!));
}

/** What paying a "sacrifice ..." cost with these permanents gives up (Deadly Dispute, Zuran Orb, Viscera Seer). */
function sacrificedCost(s: GameState, me: PlayerId, ids: readonly InstanceId[]): number {
  const spare = new Set(sparePermanents(s, me, controlled(s, me).map((c) => c.id)));
  return ids.reduce((n, id) => n + sacrificeCost(s, id, spare), 0);
}

/**
 * Roughly what one "if you do" effect is worth to the computer, sacrificing `sacrificed` for it (a card drawn is
 * worth 2, as much as a 1/1); undefined for an effect it can't weigh.
 */
function sacrificePayoff(s: GameState, me: PlayerId, e: EffectSpec, sacrificed: InstanceId, source: InstanceId): number | undefined {
  const n = typeof e.amount === 'number' ? e.amount : 1;
  const opps = opponents(s, me);
  const kills = (c: CardInstance, amount: number) => c.id !== sacrificed && toughness(s, c) - (c.damage ?? 0) <= amount && !has(s, c, 'Indestructible');
  const graveyard = (f: EffectSpec['filter']) => s.players[me]!.graveyard.filter((id) => matchesObject(s, f, s.cards[id]!, { controller: me, source }));
  switch (e.effect) {
    case 'DrawCards':
      // "Draw that many" for one permanent (Sephiroth, One-Winged Angel with one other creature) is one card.
      if (typeof e.amount === 'object') return 'of' in e.amount && e.amount.of === 'chosenCount' ? 2 : undefined;
      return s.players[me]!.library.length > n + 1 ? 2 * n : 0;
    case 'Surveil':
      return 0.5 * n;
    case 'ModifyPT':
      return e.target === 'This' ? 0.75 * Math.max(0, e.power ?? 0) : undefined;
    case 'AddCounters':
      return e.counter ? undefined : n;
    case 'CreateToken': {
      const token = e.token ? s.cardDefs[e.token] : undefined;
      if (!token || typeof e.amount === 'object') return undefined;
      // A mana token (Heartwood) counts like a land that enters tapped.
      const each = token.types.includes('creature') ? 1 + (token.power ?? 0) + (token.toughness ?? 0) / 2 : token.produces || token.manaAbility ? 0.75 * landWorth(s, me) : 1.5;
      return n * each;
    }
    case 'SearchLibraryToBattlefield': {
      const found = s.players[me]!.library.filter((id) => matchesObject(s, e.filter, s.cards[id]!, { controller: me })).length;
      return Math.min(n, found) * (e.filter?.types?.includes('land') ? 0.75 * landWorth(s, me) : 4);
    }
    case 'CopySpell':
      return 3;
    case 'AllowPlayExiledThisWay':
      return 2;
    case 'LoseLife': {
      if (e.target !== 'EachOpponent') return undefined;
      const life = typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'chosenManaValue' ? objectManaValue(s, s.cards[sacrificed]!) : typeof e.amount === 'number' ? e.amount : undefined;
      return life === undefined ? undefined : 0.5 * life * opps.length;
    }
    case 'ReturnToHand':
      return e.target === 'TargetCardInGraveyard' ? (graveyard(e.filter).length > 0 ? 3 : 0) : undefined;
    case 'ReturnToBattlefield':
      return e.target === 'TargetCardInGraveyard' ? Math.max(0, ...graveyard(e.filter).map((id) => value(s, s.cards[id]!))) : undefined;
    case 'Sacrifice': {
      // Winter: each opponent sacrifices the creature it can best spare.
      if (e.target !== 'EachOpponent' || e.optional) return undefined;
      return opps.reduce((sum, o) => {
        const theirs = controlled(s, o).filter((c) => matchesObject(s, e.filter, c, { controller: o })).map((c) => value(s, c));
        return sum + (theirs.length ? Math.min(...theirs) : 0);
      }, 0);
    }
    case 'DealDamage': {
      // Lithobraking: what dies on their side less what dies on ours.
      if (e.target !== 'AllPermanents' || typeof e.amount !== 'number') return undefined;
      const amount = e.amount;
      const dying = (cs: CardInstance[]) => cs.filter((c) => matchesObject(s, e.filter, c, { controller: c.controller }) && kills(c, amount)).reduce((sum, c) => sum + value(s, c), 0);
      return opps.reduce((sum, o) => sum + dying(controlled(s, o)), 0) - dying(controlled(s, me));
    }
    case 'ReflexiveTrigger': {
      let total = 0;
      for (const inner of e.trigger?.effects ?? []) {
        const v = sacrificePayoff(s, me, inner, sacrificed, source);
        if (v === undefined) return undefined;
        total += v;
      }
      return total;
    }
    default:
      return undefined;
  }
}

/**
 * The best permanent to sacrifice for a "you may sacrifice ... if you do" and what it nets (payoff less cost), or
 * undefined when the payoff can't be weighed. `effects` are the spell's or ability's, `at` the sacrifice's index;
 * the payoff is every later effect done "if you do" (and "sacrifice it unless", The Gitrog Monster, counts the
 * source kept).
 */
function weighSacrifice(s: GameState, me: PlayerId, effects: readonly EffectSpec[], at: number, source: InstanceId, cards: readonly InstanceId[]): { id: InstanceId; net: number } | undefined {
  const later = effects.slice(at + 1);
  const pool = cards.filter((id) => id !== source || cards.length === 1);
  if (pool.length === 0) return undefined;
  const spare = new Set(sparePermanents(s, me, pool));
  let best: { id: InstanceId; net: number } | undefined;
  for (const id of pool) {
    let payoff = 0;
    for (const e of later) {
      if (e.ifSacrificed || e.ifYouSacrificed || e.ifChose === 'any') {
        const v = sacrificePayoff(s, me, e, id, source);
        if (v === undefined) return undefined;
        payoff += v;
      } else if (e.ifChose === 'none') {
        if (e.effect !== 'SacrificeIt' || e.target !== 'This' || !s.cards[source]) return undefined;
        payoff += value(s, s.cards[source]!);
      } else if (e.ifChose) return undefined;
    }
    const net = payoff - sacrificeCost(s, id, spare);
    if (!best || net > best.net) best = { id, net };
  }
  return best;
}

/**
 * "You may sacrifice ..." with a payoff the computer can weigh, or undefined for any other sacrifice (the default,
 * the least valuable or nothing, applies):
 * - Braids, Arisen Nightmare: we sacrifice the spare permanent whose card types the fewest opponents could answer
 *   with (each one who doesn't loses 2 life and we draw); answering someone else's Braids, we give up a spare
 *   permanent, or the cheapest one when losing 2 life would leave 4 or less, and otherwise take the loss.
 * - Fandaniel, Telophoroi Ascian: an opponent sacrifices its cheapest creature when the life loss would leave 4 or
 *   less, or is at least one and a half times what the creature is worth.
 * - God-Eternal Bontu, Reprocess and Sephiroth, One-Winged Angel ("sacrifice any number ..., then draw that
 *   many"): every spare permanent, never drawing more than the library holds less two.
 * - One permanent for an "if you do" (Swarm Culler, Selfcraft Mechan, Way of the Deathbringer, Springbloom Druid,
 *   Lithobraking, The Falcon, ...): the one that nets the most, if the payoff beats what it costs.
 */
function rewardedSacrifice(s: GameState, me: PlayerId, cards: readonly InstanceId[], min: number, max: number): InstanceId[] | undefined {
  const item = s.resolving?.item;
  if (!item) return undefined;
  const effects = effectsOf(s, item);
  const source = item.kind === 'ability' ? item.source : item.card;
  const pool = cards.filter((id) => id !== source);
  const cheapest = () => [...pool].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, 1);
  const braids = effects.some((e) => e.effect === 'Sacrifice' && e.sharesTypeWithChosen);
  if (min === 0 && braids && item.controller !== me) {
    const spare = sparePermanents(s, me, pool);
    if (spare.length > 0) return spare.slice(0, 1);
    if (s.players[me]!.life - 2 <= 4) return cheapest();
    return [];
  }
  const toNonChoosers = effects.find((e) => e.effect === 'LoseLife' && e.target === 'EachOpponentWhoDidNotChoose');
  if (min === 0 && toNonChoosers && item.controller !== me) {
    const loss = amountOf(s, toNonChoosers.amount, item.controller, source);
    const [first] = cheapest();
    if (!first || loss <= 0) return [];
    return s.players[me]!.life - loss <= 4 || loss >= 1.5 * value(s, s.cards[first]!) ? [first] : [];
  }
  if (item.controller !== me) return undefined;
  if (min === 0 && braids) {
    const answerers = (id: InstanceId) => {
      const types = def(s, s.cards[id]!).types;
      return opponents(s, me).filter((o) => s.players[o]!.battlefield.some((x) => def(s, s.cards[x]!).types.some((t) => types.includes(t)))).length;
    };
    const [best] = sparePermanents(s, me, pool)
      .map((id, i) => ({ id, i, n: answerers(id) }))
      .sort((a, b) => a.n - b.n || a.i - b.i);
    return best ? [best.id] : [];
  }
  const drawsPerSacrifice = min === 0 && max > 1 &&
    effects.some((e) => e.effect === 'DrawCards' && typeof e.amount === 'object' && e.amount !== null && 'of' in e.amount && e.amount.of === 'chosenCount');
  if (drawsPerSacrifice) return sparePermanents(s, me, pool).slice(0, Math.min(max, Math.max(0, s.players[me]!.library.length - 2)));
  if (max !== 1) return undefined;
  // A "you may" trigger that already said yes (Namazu Trader) must sacrifice one: the one that nets the most.
  const accepted = min > 0 && item.kind === 'ability' && sacrificeTriggerWorthIt(s, me, item) !== undefined;
  if (min > 0 && !accepted) return undefined;
  const at = effects.findIndex((e) => e.effect === 'Sacrifice' && e.target === 'You');
  if (at < 0) return undefined;
  const best = weighSacrifice(s, me, effects, at, source, cards);
  if (!best) return undefined;
  return best.net > 0 || min > 0 ? [best.id] : [];
}

/**
 * A "you may" trigger whose first step is a sacrifice (Namazu Trader, The Goose Mother, The Falcon): worth saying
 * yes only if some permanent is worth giving up for its payoff. Undefined when it isn't one of these.
 */
function sacrificeTriggerWorthIt(s: GameState, me: PlayerId, item: StackItem): boolean | undefined {
  if (item.kind !== 'ability') return undefined;
  const spec = triggerSpec(s, item);
  const first = spec?.effects[0];
  if (!spec?.optional || spec.cost || first?.effect !== 'Sacrifice' || first.target !== 'You' || first.optional || (first.amount ?? 1) !== 1) return undefined;
  const cards = controlled(s, me).filter((c) => matchesObject(s, first.filter, c, { controller: me, source: item.source })).map((c) => c.id);
  if (cards.length === 0) return false;
  const best = weighSacrifice(s, me, spec.effects, 0, item.source, cards);
  return best ? best.net > 0 : undefined;
}

function chooseCardsToPick(s: GameState, me: PlayerId, legal: Action[]): Action {
  const p = s.pending;
  if (p.kind !== 'chooseCards') return legal[0]!;
  const pick = (cards: InstanceId[]): Action => ({ type: 'ChooseCards', player: me, cards });
  if (p.purpose === 'offerDraw') return pick([...p.cards]);
  // Fact or Fiction, splitting for an opponent: the best card alone against the rest.
  // Ward—Discard a card: pay with the least valuable card in hand.
  // Ward—Sacrifice N permanents: pay with the cheapest to give up, with plenty to spare or when they're all spare.
  if (p.purpose === 'wardSacrifice') {
    const order = giveUpOrder(s, me, p.cards);
    const spare = new Set(sparePermanents(s, me, p.cards));
    return pick(p.cards.length >= p.max * 2 || order.slice(0, p.max).every((id) => spare.has(id)) ? order.slice(0, p.max) : []);
  }
  if (p.purpose === 'wardDiscard') return pick([...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, 1));
  // Sphinx's Approach: exile the four and search for a Sphinx whenever one is left in the library.
  if (p.purpose === 'exileNamedToSearch') {
    const sphinx = s.players[me]!.library.some((id) => def(s, s.cards[id]!).types.includes('creature') && !!def(s, s.cards[id]!).subtypes?.includes('Sphinx'));
    return pick(sphinx ? p.cards.slice(0, p.max) : []);
  }
  // Extrapolate the Impossible: reveal the two best cards with different names; an opponent gives us the weaker one.
  if (p.purpose === 'revealOutside') {
    const best: InstanceId[] = [];
    for (const id of [...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!))) {
      if (best.length < 2 && !best.some((x) => s.cardDefs[s.cards[x]!.defId]!.name === s.cardDefs[s.cards[id]!.defId]!.name)) best.push(id);
    }
    return pick(best.length === 2 ? best : []);
  }
  if (p.purpose === 'pickOutside') return pick([...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, 1));
  if (p.purpose === 'separatePiles') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  // Taking a pile: the one worth more (each card counts, and so does how good it is).
  if (p.purpose === 'choosePile') {
    const [a, b] = p.piles ?? [p.cards, []];
    const worth = (pile: InstanceId[]) => pile.reduce((n, id) => n + 1 + Math.max(0, value(s, s.cards[id]!)) / 10, 0);
    const take = worth(a) >= worth(b) ? a : b;
    return pick(take.length ? [take[0]!] : []);
  }
  // Temporal Extortion: pay half our life to stop an extra turn only while plenty of life remains.
  // Never our own spell: "any player may pay" asks the caster too.
  if (p.purpose === 'payHalfLife') {
    const spell = s.stack.find((i) => i.kind === 'spell' && i.card === p.cards[0]);
    return pick(spell?.controller !== me && s.players[me]!.life >= 16 ? [...p.cards] : []);
  }
  // Syncopate: pay to keep our spell if we can (tapping mana first), else let it go.
  // The computer attacks players, not planeswalkers: no need to pay Jace's tax.
  if (p.purpose === 'payToAvoidCounter' && p.protectSubtype) return pick([]);
  // Ward—Pay life / Discard a card at random: pay while 5 life would be left.
  if (p.purpose === 'payToAvoidCounter' && p.wardTarget && !p.payGeneric) return pick(s.players[me]!.life - (p.payLife ?? 0) >= 5 ? [...p.cards] : []);
  if (p.purpose === 'payToAvoidCounter') {
    const cost = { generic: p.payGeneric ?? 0 };
    const pool = s.players[me]!.manaPool;
    const inPool = Object.values(pool).reduce((n, k) => n + (k ?? 0), 0);
    if (inPool >= cost.generic) return pick([...p.cards]);
    const taps = planTaps(s, me, cost);
    return taps && taps.length > 0 ? tapActions(me, taps)[0]! : pick([]);
  }
  // Enter as a copy of the best creature on the battlefield, whoever controls it.
  if (p.purpose === 'copyOnEntry') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  if (p.purpose === 'library') return pick([]);
  // Perpetual Timepiece: put everything back.
  if (p.purpose === 'shuffleIntoLibrary') return pick([...p.cards]);
  // Abstract Performance: cast the best spell; Plargg and Nassari (as the opponent): deny the best one.
  if (p.purpose === 'castOneFree' || p.purpose === 'denyCast' || p.purpose === 'playOneExiled') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  // Brudiclad: copy the best token, if there's more than one kind.
  if (p.purpose === 'tokenModel') {
    const best = [...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!))[0];
    return pick(best && p.cards.some((id) => s.cards[id]!.defId !== s.cards[best]!.defId) ? [best] : []);
  }
  // Connive: the most valuable creature still on the battlefield connives first, for the best chance at the counter.
  if (p.purpose === 'conniveOrder') return pick([...p.cards].sort((a, b) => Number(s.cards[b]!.zone === 'battlefield') - Number(s.cards[a]!.zone === 'battlefield') || value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  // "The rest on the bottom in any order": the order hardly matters to the computer; it places the least useful first.
  if (p.purpose === 'bottomOrder') return pick([...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, 1));
  // Expressive Iteration: the best card to hand, the worst to the bottom.
  if (p.purpose === 'iterateHand' || p.purpose === 'iterateBottom') {
    const sorted = [...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!));
    return pick(p.purpose === 'iterateHand' ? sorted.slice(0, 1) : sorted.slice(-1));
  }
  // Spirit of Resilience: become the biggest creature card among them, if any.
  if (p.purpose === 'copyCard') return pick([...p.cards].filter((id) => def(s, s.cards[id]!).types.includes('creature')).sort((a, b) => (def(s, s.cards[b]!).power ?? 0) - (def(s, s.cards[a]!).power ?? 0)).slice(0, 1));
  // Buster Sword: the best free spell. Garnet: keep our Sagas' progress.
  if (p.purpose === 'castFree') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  if (p.purpose === 'removeLore') return pick([]);
  // Vaan: a Treasure is the safe choice for the basic AI.
  if (p.purpose === 'castOrTreasure') return pick([]);
  // Rhystic Study: always draw.
  if (p.purpose === 'mayDraw') return pick([...p.cards]);
  // Arc of Fortune: a new hand of seven when holding three or fewer cards.
  if (p.purpose === 'wheel') return pick(s.players[me]!.hand.length <= 3 ? [...p.cards] : []);
  // Zell: return our least valuable land. Ambrosia: nothing (bouncing is only worth it with an enters ability). Zenos: their weakest creature, the likeliest to leave and flip him.
  if (p.purpose === 'bounce') return p.min === 0 ? pick([]) : pick([...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, 1));
  if (p.purpose === 'counter' || p.purpose === 'attachSource') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  if (p.purpose === 'link') return pick([...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, 1));
  // An Aura entering without being cast: a harmful one on the opponents' best creature, a helpful one (or Equipment) on ours.
  if (p.purpose === 'auraHost') {
    if (p.min === 0 && !p.cards.length) return pick([]);
    const it = p.attachCard ? s.cards[p.attachCard] : undefined;
    // Animate Dead: the best creature card in any graveyard (it comes back under our control).
    if (it && def(s, it).enchantGraveyardCreature) return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
    const harmful = it ? harmfulAura(def(s, it)) : false;
    const mine = (id: string) => s.cards[id]!.controller === me;
    const pool = p.cards.filter((id) => (harmful ? !mine(id) : mine(id)));
    return pick([...(pool.length ? pool : p.cards)].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  }
  // Songbirds' Blessing: onto the battlefield.
  if (p.purpose === 'battlefieldElseHand') return pick([...p.cards]);
  // Unexpected Request: lend the borrowed creature our best Equipment.
  if (p.purpose === 'attachToTarget') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, Math.max(1, p.max)));
  // Esper Terra: as many lore counters as allowed (each one is another chapter).
  if (p.purpose === 'counterUpTo') return pick([...p.cards]);
  // Memories Returning: our best into our hand, or (as the opponent) the caster's best onto the bottom.
  if (p.purpose === 'memories') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  // Conspiracy Theorist: exile our best card, to cast this turn.
  if (p.purpose === 'exileFromGraveyard' && p.exileToPlayThisTurn) return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, Math.max(1, p.min)));
  // Forage (always worth it on these cards): our three least valuable graveyard cards, else a Food.
  if (p.purpose === 'forage') {
    const yard = p.cards.filter((id) => s.cards[id]!.zone === 'graveyard').sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!));
    if (yard.length >= 3) return pick(yard.slice(0, 3));
    const food = p.cards.find((id) => s.cards[id]!.zone === 'battlefield');
    return pick(food ? [food] : []);
  }
  // A cost: exile our least valuable graveyard cards.
  if (p.purpose === 'exileFromGraveyard') return pick([...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!)).slice(0, p.min));
  if (p.purpose === 'addCounters' && p.counter === 'cell' && p.cards.every(id => s.cards[id]!.controller !== me)) return pick([]);
  // A stun counter (Aerith Rescue Mission): on the opponents' best creature, else its own least valuable one.
  if (p.purpose === 'addCounters' && p.counter === 'stun') {
    const worth = (id: InstanceId) => (s.cards[id]!.controller === me ? -1 : 1) * value(s, s.cards[id]!);
    const best = [...p.cards].sort((a, b) => worth(b) - worth(a));
    return pick(best.slice(0, Math.max(p.min, Math.min(p.max, best.filter((id) => worth(id) > 0).length))));
  }
  if (p.purpose === 'addCounters') return pick([...p.cards].sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, p.max));
  // Grove's Bounty: counters go on our best creature.
  if (p.purpose === 'divideDamage' && p.divideCounters) return pick([...p.cards].filter((id) => s.cards[id]).sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!)).slice(0, 1));
  if (p.purpose === 'divideDamage') {
    // Opponents' creatures first: the best one the damage assigned so far doesn't already kill.
    const assigned = s.resolving?.distribution?.assigned ?? {};
    const alive = (id: string) => toughness(s, s.cards[id]!) - s.cards[id]!.damage - (assigned[id] ?? 0) > 0;
    const theirs = p.cards.filter((id) => s.cards[id] && s.cards[id]!.controller !== me).sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!));
    // Then an opponent (Magma Opus can hit players).
    const opponent = p.cards.find((id) => !s.cards[id] && id !== me);
    const target = theirs.find(alive) ?? opponent ?? theirs[0];
    if (target) return pick([target]);
    return pick(p.min === 0 ? [] : [...p.cards].sort((a, b) => (s.cards[a] ? value(s, s.cards[a]!) : 99) - (s.cards[b] ? value(s, s.cards[b]!) : 99)).slice(0, 1));
  }
  if (p.purpose === 'distributeCounter') {
    const recipients = p.cards.filter((id) => s.cards[id]!.controller === me).sort((a, b) => value(s, s.cards[b]!) - value(s, s.cards[a]!));
    return pick(recipients.slice(0, 1));
  }
  if (p.allOrNothing) return pick(p.cards.length <= 2 ? [...p.cards] : []);
  // "Any number" for an ability that may cost them (Depthshaker Titan sacrifices them later; Ripples of Potential phases them out): none.
  if (p.purpose === 'mark') return pick([]);
  // Dredge (Dakmor Salvage): take the land back while short on lands and the library is deep.
  if (p.purpose === 'dredge') {
    const landsInHand = s.players[me]!.hand.filter((id) => isLandCard(s, id)).length;
    return pick(landsInHand < 2 && s.players[me]!.library.length > 12 ? p.cards.slice(0, 1) : []);
  }
  // Eumidian Wastewaker: discard a land card if we can, else our least valuable card, else our least valuable permanent.
  if (p.purpose === 'discardOrSacrifice') {
    const hand = p.cards.filter((id) => s.cards[id]!.zone === 'hand');
    const land = hand.find((id) => isLandCard(s, id));
    const worst = (ids: string[]) => [...ids].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!))[0];
    return pick([land ?? worst(hand) ?? giveUpOrder(s, me, p.cards)[0]!]);
  }
  // Grief: choose the opponent's most expensive card for them to discard.
  if (p.purpose === 'discard' && p.cards.some((id) => s.cards[id]!.owner !== me)) {
    const mv = (id: string) => manaValue(parseManaCost(def(s, s.cards[id]!).manaCost));
    return pick([...p.cards].sort((a, b) => mv(b) - mv(a)).slice(0, p.min));
  }
  // "Discard two cards unless you discard an artifact card": one matching card if we have one, else the full amount.
  if (p.purpose === 'discard' && p.orOneMatching) {
    const one = p.cards.filter((id) => matchesObject(s, p.orOneMatching, s.cards[id]!, { controller: me })).sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!))[0];
    if (one) return pick([one]);
    const ranked = (chooseBottom(s, me, p.max) as Extract<Action, { type: 'BottomCards' }>).cards.filter((id) => p.cards.includes(id));
    return pick([...ranked, ...p.cards.filter((id) => !ranked.includes(id))].slice(0, p.max));
  }
  if (p.purpose === 'discard' || p.purpose === 'handSize') {
    if (p.max === 0) return pick([]);
    // "Any number": only cards we'd rather not have (surplus lands).
    const n = p.min === 0 ? Math.min(p.max, Math.max(0, p.cards.filter((id) => isLandCard(s, id)).length - 2)) : p.min;
    if (n === 0) return pick([]);
    const ranked = (chooseBottom(s, me, n) as Extract<Action, { type: 'BottomCards' }>).cards.filter((id) => p.cards.includes(id));
    // Only some cards may be allowed (Poison the Waters: an artifact or creature card): fill up from those.
    const rest = p.cards.filter((id) => !ranked.includes(id));
    return pick([...ranked, ...rest].slice(0, n));
  }
  const byValue = [...p.cards].sort((a, b) => value(s, s.cards[a]!) - value(s, s.cards[b]!));
  if (p.purpose === 'fateBottom') return pick(byValue.reverse().slice(0, 1));
  // Brainstorm: put back the cards we'd rather not have (surplus lands, then the least valuable).
  if (p.purpose === 'handToTop') {
    const ranked = (chooseBottom(s, me, p.min) as Extract<Action, { type: 'BottomCards' }>).cards.filter((id) => p.cards.includes(id));
    return pick([...ranked, ...byValue.filter((id) => !ranked.includes(id))].slice(0, p.min));
  }
  if (p.purpose === 'reanimate') return pick(byValue.slice(0, p.min));
  // Scavenger's Talent: "you may sacrifice three other nonland permanents. If you do, return a creature card from your
  // graveyard to the battlefield": only spare permanents, and only for a creature card worth more than they are.
  if (p.purpose === 'sacrifice' && p.noneOrMax && p.min === 0) {
    const item = s.resolving?.item;
    if (item?.controller === me && effectsOf(s, item).some((e) => e.effect === 'ReturnToBattlefield' && e.chooseOnResolution)) {
      const spare = sparePermanents(s, me, p.cards).slice(0, p.max);
      const best = Math.max(0, ...s.players[me]!.graveyard.filter((id) => def(s, s.cards[id]!).types.includes('creature')).map((id) => value(s, s.cards[id]!)));
      return pick(spare.length === p.max && best > sacrificedCost(s, me, spare) ? spare : []);
    }
  }
  // Braids, Arisen Nightmare and God-Eternal Bontu: sacrifice for the payoff, but only what we can spare.
  const rewarded = p.purpose === 'sacrifice' ? rewardedSacrifice(s, me, p.cards, p.min, p.max) : undefined;
  if (rewarded) return pick(rewarded);
  // "You may sacrifice a land" (Springbloom Druid's ramp, The Gitrog Monster's upkeep): yes, while there are lands to spare.
  if (p.purpose === 'sacrifice' && p.min === 0 && p.cards.length > 0 && p.cards.every((id) => isLandCard(s, id))) {
    const lands = s.players[me]!.battlefield.filter((id) => isLandCard(s, id)).length;
    if (lands >= 3) return pick(byValue.slice(0, 1));
  }
  // Summon: Esper Valigarmanda: the exiled spell may be cast later, so the best one.
  if (p.purpose === 'exile' && p.exileLinkedTo) return pick(byValue.slice(-p.min));
  // A sacrifice we must make: the cheapest to give up (spare tokens and lands first, mana sources and Aura-laden creatures last).
  if (p.purpose === 'sacrifice' && p.cards.every((id) => s.cards[id]!.controller === me)) return pick(giveUpOrder(s, me, p.cards).slice(0, p.min));
  if (p.purpose === 'sacrifice' || p.purpose === 'exile') return pick(byValue.slice(0, p.min));
  // Dina's Guidance: keep the creature it found in hand.
  if (p.purpose === 'graveyardInstead') return pick([]);
  // Sylvan Library: the two least useful cards drawn this turn; keep them by paying life only while life is plentiful.
  if (p.purpose === 'drawnThisTurn') return pick([...byValue].slice(0, p.min));
  if (p.purpose === 'payLifeToKeep') {
    const life = s.players[me]!.life;
    return pick([...byValue].reverse().slice(0, Math.min(p.max, Math.max(0, Math.floor((life - 12) / (p.lifeEach ?? 4))))));
  }
  // Library of Leng: cards put on top together; the least valuable goes in first (deepest), so the best ends on top.
  if (p.purpose === 'topOrder') return pick(byValue.slice(0, 1));
  // Deflecting Palm: the opponent's creature with the greatest power, else any opposing source.
  if (p.purpose === 'damageSource') {
    const theirs = p.cards.filter((id) => s.cards[id]!.controller !== me);
    const best = [...theirs].sort((a, b) => (s.cards[b]!.zone === 'battlefield' ? power(s, s.cards[b]!) : 0) - (s.cards[a]!.zone === 'battlefield' ? power(s, s.cards[a]!) : 0))[0];
    return pick([best ?? p.cards[0]!]);
  }
  // Destroying an opponent's permanent of our choice: their best.
  if (p.purpose === 'destroy') return pick([...byValue].reverse().slice(0, p.max));
  // Putting lands onto the battlefield for free: always.
  // Atraxa (one per card type), Phoenix (total mana value cap): the best cards that still fit.
  if (p.onePerType || p.maxTotalManaValue !== undefined) {
    const chosen: string[] = [];
    const used = new Set<string>();
    let total = 0;
    for (const id of [...byValue].reverse()) {
      if (chosen.length >= p.max) break;
      const c = s.cards[id]!;
      const mv = objectManaValue(s, c);
      if (p.maxTotalManaValue !== undefined && total + mv > p.maxTotalManaValue) continue;
      if (p.onePerType) {
        const type = p.onePerType.find((ty) => !used.has(ty) && currentDefinition(s, c).types.includes(ty));
        if (!type) continue;
        used.add(type);
      }
      chosen.push(id);
      total += mv;
    }
    return pick(chosen);
  }
  if (p.purpose === 'battlefield') return pick(byValue.reverse().slice(0, p.max));
  // Cards for our hand: the best.
  if (p.purpose === 'hand') return pick(byValue.reverse().slice(0, p.max));
  if (p.purpose === 'lookTop') return pick([...byValue].reverse().slice(0, p.max));
  // Myriad Landscape: the basic land type with the most cards offered.
  if (p.purpose === 'search' && p.shareLandType) {
    const groups = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].map((t) => p.cards.filter((id) => (currentDefinition(s, s.cards[id]!).subtypes ?? []).includes(t)));
    return pick(groups.sort((a, b) => b.length - a.length)[0]!.slice(0, p.max));
  }
  // A library search: the best matching cards, as many as allowed.
  if (p.purpose === 'search') {
    // The best cards, skipping any the choice doesn't allow together (Reach the Horizon: different names).
    const found: InstanceId[] = [];
    const best = byValue.reverse();
    for (const id of best) if (found.length < p.max && !choiceProblem(s, p, [...found, id])) found.push(id);
    for (const id of best) if (found.length < p.min && !found.includes(id)) found.push(id);
    return pick(found);
  }
  // Choco: every land.
  if (p.purpose === 'digLands') return pick([...p.cards]);
  // Hideaway: the best spell (a land found this way still needs a land play).
  // Manifest dread: manifest a creature card (it can be turned face up), the other goes to the graveyard.
  if (p.purpose === 'manifestDread') return pick([p.cards.find((id) => s.cardDefs[s.cards[id]!.defId]?.types.includes('creature')) ?? byValue.at(-1)!]);
  if (p.purpose === 'hideaway') return pick([byValue.findLast((id) => !isLandCard(s, id)) ?? byValue.at(-1)!]);
  if (p.purpose === 'copyToken') return pick(byValue.slice(-1));
  if (p.purpose === 'proliferate') return pick(proliferatePicks(s, me, p.cards));
  // Yuffie: attach the best Equipment. Gilgamesh: the best one, onto a Samurai we control.
  if (p.purpose === 'attachToSource' || p.purpose === 'attachOneOf') return pick(byValue.slice(-1));
  // Sin: take every opponent's counters, and our own only when they aren't +1/+1 counters on our creatures.
  // Devour land: eat about half our lands, so the creature survives and we can still cast spells.
  // Devour: half our lands (devour land), or only our creature tokens (devour).
  if (p.purpose === 'devourOnEntry') {
    const creatures = p.cards.every((id) => def(s, s.cards[id]!).types.includes('creature') && !def(s, s.cards[id]!).types.includes('land'));
    return pick(creatures ? p.cards.filter((id) => s.cards[id]!.isToken) : p.cards.slice(0, Math.max(1, Math.floor(p.cards.length / 2))));
  }
  if (p.purpose === 'removeCountersOnEntry') return pick(p.cards.filter((id) => s.cards[id]!.controller !== me || !s.cards[id]!.counters));
  // Keep: our best, or an opponent's worst when we choose for them. Respect "one of each type".
  const ours = s.cards[p.cards[0]!]!.controller === me;
  const order = ours ? byValue.reverse() : byValue;
  const kept: InstanceId[] = [];
  for (const id of order) {
    if (kept.length === p.max) break;
    if (!choiceProblem(s, p, [...kept, id])) kept.push(id);
  }
  // A choice that needs at least some number of cards ("exactly two"): fill up to that, in the same order.
  for (const id of order) {
    if (kept.length >= p.min) break;
    if (!kept.includes(id)) kept.push(id);
  }
  return pick(kept);
}

// ---------------------------------------------------------------------------
// Controlling another player's turn (The Dominion Bracelet, rule 722)
// ---------------------------------------------------------------------------

/**
 * How good a spell or ability of `actor`'s is for `boss`, who controls `actor`'s turn and decides in their own
 * interest: removal aimed at `actor`'s own permanents (or at `boss`'s other opponents) is good; permanent spells,
 * mana and anything else that only helps `actor` are not.
 */
function scoreForController(s: GameState, boss: PlayerId, o: CostedOption): number {
  const a = o.action;
  const card = s.cards[a.card]!;
  const d = spellDefinition(def(s, card), a.type === 'CastSpell' && a.adventure);
  if (a.type === 'CastSpell' && d.types.some((t) => (PERMANENT_TYPES as readonly string[]).includes(t))) return -1;
  const ability = a.type === 'ActivateAbility' ? activatedAbilities(d)[a.ability] : undefined;
  const effects = a.type === 'CastSpell' ? spellEffects(d, a) : ability ? activatedMode(ability, a.mode).effects : [];
  if (effects.length === 0 || effects.some((e) => e.effect === 'AddMana' || e.effect === 'ControlPlayerNextTurn' || e.effect === 'Attach' || e.effect === 'AnimateVehicle')) return -1;
  const targets = a.targets ?? [];
  let score = 0;
  let i = 0;
  for (const e of effects) {
    if (CHOSEN_TARGET_KINDS.includes(e.target)) score += scoreTarget(s, boss, e, targets[i++]!);
    else if (e.target === 'AllPermanents') score += massEffectScore(s, boss, e, card.id);
    // Drawing, gaining life, making tokens...: taken to help the player whose spell it is.
    else score -= 1;
  }
  // What they give up to pay for it (sacrifices, discards) is a gain too.
  return score + (a.costCards?.length ?? 0) * 0.5;
}

/** Choices where the chosen cards are lost to their owner or controller; for the purposes not listed, see below. */
const LOSING_PURPOSES = new Set(['discard', 'handSize', 'sacrifice', 'destroy', 'bounce', 'discardOrSacrifice', 'wardDiscard', 'wardSacrifice']);
/** Choices where the chosen cards (or payments) go to the player choosing: the hand, the battlefield, a free cast. */
const GAINING_PURPOSES = new Set(['playOneExiled', 'hand', 'battlefield', 'search', 'keep', 'reanimate', 'lookTop', 'castFree', 'castOneFree', 'hideaway', 'mayDraw', 'battlefieldElseHand', 'digLands', 'counterUpTo', 'dredge', 'payToAvoidCounter', 'payHalfLife', 'payLifeToKeep']);

/**
 * Cards `boss` chooses for `actor`: what `actor` loses, the best of theirs (never `boss`'s own); what `actor` gains,
 * as little and as poor as allowed. Null for the other kinds of choice.
 */
function controlledCardPick(s: GameState, boss: PlayerId, legal: Action[]): Action | null {
  const p = s.pending;
  if (p.kind !== 'chooseCards') return null;
  const losing = LOSING_PURPOSES.has(p.purpose);
  if (!losing && !GAINING_PURPOSES.has(p.purpose)) return null;
  if (p.cards.some((id) => !s.cards[id])) return null;
  const side = (id: InstanceId) => (s.cards[id]!.zone === 'battlefield' ? s.cards[id]!.controller : s.cards[id]!.owner);
  // How much `boss` wants each card chosen.
  const want = (id: InstanceId) => (side(id) === boss ? 1 : -1) * (losing ? -1 : 1) * value(s, s.cards[id]!);
  const chosen: InstanceId[] = [];
  for (const id of [...p.cards].sort((a, b) => want(b) - want(a))) {
    if (chosen.length >= p.max || (chosen.length >= p.min && want(id) <= 0)) break;
    if (!choiceProblem(s, p, [...chosen, id])) chosen.push(id);
  }
  if (chosen.length < p.min || choiceProblem(s, p, chosen)) return null;
  const action: Action = { type: 'ChooseCards', player: p.player, cards: chosen };
  return legal.some((a) => a.type === 'ChooseCards') ? action : null;
}

/**
 * Rule 722: `boss` makes every decision for `actor` during `actor`'s turn, in `boss`'s own interest. It plays no
 * land and casts no permanent spell for them, uses their spells and abilities only where that helps `boss`
 * (removal on their own creatures), attacks `boss`'s other opponents with everything (never `boss`), declines
 * their "you may" abilities, and makes them lose their best cards and gain their worst. Null for the less common
 * choices, which it makes as `actor` would.
 */
function asController(s: GameState, actor: PlayerId, boss: PlayerId, legal: Action[]): Action | null {
  const pending = s.pending;
  if (pending.kind === 'priority') return bestPlay(s, actor, legal, (o) => scoreForController(s, boss, o)) ?? { type: 'PassPriority', player: actor };
  if (pending.kind === 'declareAttackers') {
    const others = opponents(s, actor).filter((p) => p !== boss).sort((a, b) => s.players[a]!.life - s.players[b]!.life);
    const attacks: Attack[] = [];
    for (const c of creatures(s, actor).filter((c) => canAttack(s, c, actor))) {
      const defender = others.find((o) => canAttackPlayer(s, c, o) && attackTaxFor(s, o, c) === 0);
      if (defender) attacks.push({ attacker: c.id, defender });
    }
    return { type: 'DeclareAttackers', player: actor, attacks: completeRequiredAttacks(s, actor, attacks) };
  }
  if (pending.kind === 'chooseTargets') return chooseTriggerTargets(s, boss, legal);
  if (pending.kind === 'decide') return legal.find((a) => a.type === 'Decide' && !a.accept) ?? null;
  if (pending.kind === 'chooseDefender') {
    const choices = legal.filter((a): a is Extract<Action, { type: 'ChooseDefender' }> => a.type === 'ChooseDefender');
    return choices.filter((a) => a.defender !== boss).sort((a, b) => s.players[a.defender]!.life - s.players[b.defender]!.life)[0] ?? null;
  }
  if (pending.kind === 'chooseCards') return controlledCardPick(s, boss, legal);
  return null;
}

/** The basic AI. `seed` is accepted for symmetry with other bots; this one is deterministic. */
export function basicAi(seed = 0): Bot {
  const memory: Memory = { grudge: {} };
  const roll = seededRandom(seed);
  const remembered = new Set<string>();
  const decide: Bot = (s, legal) => {
    trickCache = new WeakMap();
    castCache = new WeakMap();
    const pending = s.pending;
    // Remember who attacked us (once per attack), to pay them back later.
    for (const a of s.combat?.attacks ?? []) {
      const key = `${s.turnNumber}:${a.attacker}`;
      const attacker = s.cards[a.attacker];
      if (pending.kind === 'gameOver' || !attacker || remembered.has(key) || a.defender !== pending.player) continue;
      remembered.add(key);
      memory.grudge[attacker.controller] = (memory.grudge[attacker.controller] ?? 0) + hitFor(s, attacker);
    }
    // Controlling another player's turn (The Dominion Bracelet): their decisions, in our own interest (rule 722).
    if ('player' in pending && decisionMaker(s, pending.player) !== pending.player) {
      const action = asController(s, pending.player, decisionMaker(s, pending.player), legal);
      if (action) return action;
    }
    if (pending.kind === 'declareAttackers') {
      const me = pending.player;
      let attacks = completeRequiredAttacks(s, me, chooseAttacks(s, me, memory, roll));
      // Propaganda and friends: tap for the tax first, or leave out the attacks it can't pay for.
      const tax = attackTax(s, attacks);
      if (tax > 0) {
        const taps = planTaps(s, me, { generic: tax });
        if (taps && taps.length > 0) return tapActions(me, taps)[0]!;
        if (!taps) attacks = completeRequiredAttacks(s, me, attacks.filter((a) => attackTaxFor(s, a.defender, s.cards[a.attacker]) === 0));
      }
      return { type: 'DeclareAttackers', player: me, attacks };
    }
    if (pending.kind === 'declareBlockers') {
      const blocks = chooseBlocks(s, pending.player);
      if (!blockProblem(s, pending.player, blocks)) return { type: 'DeclareBlockers', player: pending.player, blocks };
      // "Must be blocked if able" (rule 509.1c): the blocks that meet those requirements, plus whichever of our own
      // choices still fit with them; otherwise a legal declaration.
      const required = requiredBlocks(s, pending.player);
      const used = new Set(required.map((b) => b.blocker));
      const mixed = [...required, ...blocks.filter((b) => !used.has(b.blocker))];
      if (!blockProblem(s, pending.player, mixed)) return { type: 'DeclareBlockers', player: pending.player, blocks: mixed };
      if (!blockProblem(s, pending.player, required)) return { type: 'DeclareBlockers', player: pending.player, blocks: required };
      return legal.at(-1)!;
    }
    // Dividing combat damage (rule 510.1c): kill the most valuable blockers it can; the rest goes past them with
    // trample, or onto the best blocker it couldn't kill.
    if (pending.kind === 'assignCombatDamage') {
      const order = pending.blockers.map((_, i) => i).sort((a, b) => value(s, s.cards[pending.blockers[b]!]!) - value(s, s.cards[pending.blockers[a]!]!));
      const amounts = pending.blockers.map(() => 0);
      let left = pending.amount;
      for (const i of order) if (pending.lethal[i]! <= left) { amounts[i] = pending.lethal[i]!; left -= pending.lethal[i]!; }
      let toDefender = 0;
      if (left > 0) {
        if (pending.defender && amounts.every((n, i) => n >= pending.lethal[i]!)) toDefender = left;
        else amounts[order.find((i) => amounts[i]! < pending.lethal[i]!) ?? order[0]!]! += left;
      }
      if (damageAssignmentProblem(pending, amounts, toDefender)) return legal[0]!;
      return { type: 'AssignCombatDamage', player: pending.player, attacker: pending.attacker, amounts, ...(pending.defender ? { toDefender } : {}) };
    }
    // "Choose a color": the color most of its other cards need.
    if (pending.kind === 'chooseColor') {
      const counts = new Map<string, number>();
      for (const id of [...s.players[pending.player]!.hand, ...s.players[pending.player]!.battlefield]) {
        const cost = parseManaCost(def(s, s.cards[id]!).manaCost);
        for (const k of ['W', 'U', 'B', 'R', 'G'] as const) counts.set(k, (counts.get(k) ?? 0) + (cost[k] ?? 0));
      }
      // Only the colors it may choose (a Thriving land's own color isn't one).
      const allowed = new Set(legal.flatMap((a) => (a.type === 'ChooseColor' ? [a.color as string] : [])));
      const best = [...counts].filter(([k]) => allowed.has(k)).sort((a, b) => b[1] - a[1])[0];
      return legal.find((a) => a.type === 'ChooseColor' && a.color === best?.[0]) ?? legal[0]!;
    }
    // "Choose a card type" (Cloud Key): the type most of its cards in hand and library are.
    // A Siege's mode: Jeskai (a hasty lifelink Goblin each upkeep) unless you have several attack triggers to double.
    if (pending.kind === 'chooseOption') {
      const options = legal.filter((a): a is Extract<Action, { type: 'ChooseOption' }> => a.type === 'ChooseOption');
      // Moonlit Meditation: copies of the enchanted permanent (the first option) rather than the usual tokens.
      if (pending.firstTokens) return options[0] ?? legal[0]!;
      // Library of Leng: a discarded spell worth drawing again (mana value 3 or more) goes on top; lands only while we're short of them.
      if (pending.leng) {
        const c = s.cards[pending.card]!;
        const land = def(s, c).types.includes('land');
        const lands = s.players[pending.player]!.battlefield.filter((id) => def(s, s.cards[id]!).types.includes('land')).length;
        const top = land ? lands < 3 : manaValue(parseManaCost(def(s, c).manaCost)) >= 3;
        return options[top ? 1 : 0] ?? legal[0]!;
      }
      // "As this land enters, you may pay 2 life / reveal": always reveal; pay life only on our own turn with life to spare.
      if (pending.landEntry) {
        const pays = /^Pay /.test(pending.options[0] ?? '');
        const accept = !pays || (s.activePlayer === pending.player && s.players[pending.player]!.life >= 10);
        return options[accept ? 0 : 1] ?? legal[0]!;
      }
      // Miracle: reveal the drawn card only if we can pay its miracle cost (otherwise it stays hidden).
      if (pending.miracle) return options[planTaps(s, pending.player, parseManaCost(pending.miracle.cost)) ? 0 : 1] ?? legal[0]!;
      // A Darkness Crystal or another "exile it instead": the other one (no life for an opponent, and the Crystal can't
      // return it later); between Crystals, the 2 life goes to the opponent with the most life (the one least helped by it).
      if (pending.darkness) {
        const crystals = pending.darkness.crystals;
        const plain = crystals.indexOf(null);
        const life = (i: number) => s.players[s.cards[crystals[i]!]!.controller]?.life ?? 0;
        const best = plain >= 0 ? plain : crystals.map((_, i) => i).sort((a, b) => life(b) - life(a))[0] ?? 0;
        return options.find((a) => a.option === pending.options[best]) ?? options[0] ?? legal[0]!;
      }
      // A creature type to spare (Kindred Judgment): the one most of its own creatures have.
      if (pending.forResolution === 'creatureType') {
        const mine = s.players[pending.player]!.battlefield.map((id) => s.cards[id]!).filter((c) => currentDefinition(s, c).types.includes('creature'));
        const count = (t: string) => mine.filter((c) => (currentDefinition(s, c).subtypes ?? []).includes(t)).length;
        return [...options].sort((a, b) => count(b.option) - count(a.option))[0] ?? legal[0]!;
      }
      // Abstract Performance (as the opponent): bin the face-up pile if it holds spells worth more than a blind guess.
      if (pending.forResolution === 'pile') {
        const up = s.resolving?.piles?.up ?? [];
        const worth = up.reduce((n, id) => n + (s.cards[id] ? value(s, s.cards[id]!) : 0), 0);
        return options.find((a) => a.option === (worth >= up.length * 2 ? 'Face-up pile' : 'Face-down pile')) ?? options[0] ?? legal[0]!;
      }
      // Season of Gathering: destroy the card type that costs the opponents more than us.
      if (pending.forResolution === 'cardType') {
        const score = (type: string) => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && currentDefinition(s, c).types.includes(type as never)).reduce((n, c) => n + (c.controller === pending.player ? -1 : 1) * value(s, c), 0);
        return [...options].sort((a, b) => score(b.option.toLowerCase()) - score(a.option.toLowerCase()))[0] ?? legal[0]!;
      }
      // Zimone's Hypothesis: bounce the parity that hits more of the opponents' creatures than ours.
      if (pending.forResolution === 'parity') {
        const score = (odd: boolean) => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && def(s, c).types.includes('creature') && (Math.abs(powerOf(s, c)) % 2 === 1) === odd).reduce((n, c) => n + (c.controller === pending.player ? -1 : 1), 0);
        return options.find((a) => a.option === (score(true) >= score(false) ? 'Odd' : 'Even')) ?? options[0] ?? legal[0]!;
      }
      // Inspirit: charge counters for a Spacecraft or Planet still stationing, or an artifact that isn't a creature;
      // a +1/+1 counter for a creature.
      if (pending.forResolution === 'counterChoice' && pending.counterChoices) {
        const onto = pending.onto ? s.cards[pending.onto] : undefined;
        const d = onto ? currentDefinition(s, onto) : undefined;
        const charge = !!d && (!!d.station || !d.types.includes('creature'));
        const i = pending.counterChoices.findIndex((c) => (c.counter === 'charge') === charge);
        return options.find((a) => a.option === pending.options[i]) ?? options[0] ?? legal[0]!;
      }
      // Thornplate Intimidator (as the opponent): lose the life while it's comfortable; otherwise give up the least
      // valuable card in hand or nonland permanent, whichever is worth less.
      if (pending.forResolution === 'punisher') {
        const me = s.players[pending.player]!;
        const worst = (ids: string[]) => Math.min(...ids.map((id) => value(s, s.cards[id]!)));
        const life = pending.lifeLoss ?? 0;
        const permanents = me.battlefield.filter((id) => !s.cards[id]!.phasedOut && !def(s, s.cards[id]!).types.includes('land'));
        const choices: { option: string; cost: number }[] = [
          { option: `Lose ${life} life`, cost: me.life - life <= 5 ? Infinity : life * (me.life <= 10 ? 1.5 : 0.6) },
          ...(permanents.length ? [{ option: 'Sacrifice a nonland permanent', cost: worst(permanents) }] : []),
          ...(me.hand.length ? [{ option: 'Discard a card', cost: worst(me.hand) * 0.8 }] : []),
        ];
        const pick = choices.filter((c) => pending.options.includes(c.option)).sort((a, b) => a.cost - b.cost)[0]?.option;
        return options.find((a) => a.option === pick) ?? options[options.length - 1] ?? legal[0]!;
      }
      // Run Behind: our own creature goes on top to draw it again.
      if (pending.forResolution === 'topOrBottom') return options.find((a) => a.option === 'Top') ?? options[0] ?? legal[0]!;
      // Myriad: always make the token (it's exiled at end of combat anyway). Like a declared attacker, it goes after
      // the planeswalker with the least loyalty about 60% of the time.
      if (pending.forResolution === 'myriad' && pending.myriad) {
        const walkers = pending.myriad.planeswalkers.map((id, i) => ({ i, loyalty: s.cards[id]?.namedCounters?.loyalty ?? 0 })).sort((a, b) => a.loyalty - b.loyalty);
        const pick = walkers.length > 0 && roll() < PLANESWALKER_ATTACK_CHANCE ? pending.options[walkers[0]!.i + 2] : 'Attack the player';
        return options.find((a) => a.option === pick) ?? options[1] ?? legal[0]!;
      }
      // Dance with Calamity: keep exiling while the total is comfortably under 13.
      // Ad Nauseam: keep revealing while it's safe.
      if (pending.forResolution === 'revealAgain') return options.find((a) => a.option === (s.players[pending.player]!.life > 8 ? 'Reveal another' : 'Stop')) ?? options[0] ?? legal[0]!;
      if (pending.forResolution === 'exileMore') {
        const total = s.resolving?.exiledAsChosen?.total ?? 0;
        return options.find((a) => a.option === (total <= 8 ? 'Exile the top card' : 'Stop')) ?? options[0] ?? legal[0]!;
      }
      // "As this enters, choose a creature type" (Three Tree City, Secluded Courtyard): the type most of our own
      // creature cards have, wherever they are (we know our own deck).
      if (def(s, s.cards[pending.card]!).chooseCreatureTypeAsEnters) {
        const counts = new Map<string, number>();
        for (const c of Object.values(s.cards)) {
          if (c.owner !== pending.player || c.isToken) continue;
          const d = def(s, c);
          if (d.types.includes('creature')) for (const t of d.subtypes ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
        }
        const best = [...options].sort((a, b) => (counts.get(b.option) ?? 0) - (counts.get(a.option) ?? 0))[0];
        return best ?? legal[0]!;
      }
      return options.find((a) => a.option === 'Jeskai') ?? options[0] ?? legal[0]!;
    }
    if (pending.kind === 'chooseCardType') {
      const p = s.players[pending.player]!;
      const count = (t: string) => [...p.hand, ...p.library].filter((id) => (def(s, s.cards[id]!).types as string[]).includes(t)).length;
      const best = [...pending.options].sort((a, b) => count(b) - count(a))[0];
      return legal.find((a) => a.type === 'ChooseCardType' && a.cardType === best) ?? legal[0]!;
    }
    // Simultaneous triggers: the order they were found in (listed first).
    if (pending.kind === 'orderTriggers') return legal[0]!;
    if (pending.kind === 'chooseModes') return [...legal].sort((a, b) => (b.type === 'ChooseModes' ? b.modes.length : 0) - (a.type === 'ChooseModes' ? a.modes.length : 0))[0]!;
    if (pending.kind === 'chooseTargets') return chooseTriggerTargets(s, pending.player, legal);
    // A copy's new targets: keep them (listed first), the way the original was aimed.
    if (pending.kind === 'chooseCopyTargets') return legal[0]!;
    if (pending.kind === 'decide') return decideOptional(s, pending.player, legal);
    if (pending.kind === 'chooseMana') {
      const recipient = s.players[pending.recipient]!;
      const want = (pending.recipient === pending.player ? recipient.hand : []).flatMap(id=>{ const cost=parseManaCost(def(s,s.cards[id]!).manaCost); return ['W','U','B','R','G'].filter(k=>(cost[k as 'W']??0)>recipient.manaPool[k as 'W']); });
      const options = pending.options ?? ['W','U','B','R','G'];
      const mana = (want.find((k) => options.includes(k as never)) ?? options[0]) as 'W'|'U'|'B'|'R'|'G';
      return { type:'ChooseMana',player:pending.player,mana };
    }
    if (pending.kind === 'chooseDefender') {
      const choices = legal.filter((a): a is Extract<Action, { type: 'ChooseDefender' }> => a.type === 'ChooseDefender');
      return choices.sort((a, b) => s.players[a.defender]!.life - s.players[b.defender]!.life)[0]!;
    }
    // Demonstrate: the copy goes to the opponent least able to use it, the one with the least life.
    if (pending.kind === 'chooseOpponent' && pending.purpose === 'demonstrate') {
      const choices = legal.filter((a): a is Extract<Action, { type: 'ChooseOpponent' }> => a.type === 'ChooseOpponent');
      return [...choices].sort((a, b) => s.players[a.opponent]!.life - s.players[b.opponent]!.life)[0] ?? legal[0]!;
    }
    if (pending.kind === 'copyCreature') {
      const source=s.cards[pending.source]!, target=s.cards[pending.target]!, d=copiableDefinition(s,target), own=copiableDefinition(s,source);
      const rank=(x:CardDefinition)=>(x.power??0)+(x.toughness??0)+(x.keywords?.length??0)*2+(x.activated?.length??0)*2+(x.triggers?.length??0)*2;
      const t=(d.toughness??0)+(source.counters??0);
      const safe=t>0 && (t>source.damage || !!d.keywords?.includes('Indestructible'));
      const want=safe && (pending.effect.copyBuffBoth || rank(d)>=rank(own));
      return legal.find(a=>a.type==='CopyCreature'&&a.accept===want) ?? legal[0]!;
    }
    if (pending.kind === 'exileTop') return { type: 'ExileTop', player: pending.player, exile: s.players[pending.player]!.library.length > 1 };
    if (pending.kind === 'surveil') return chooseSurveil(s, pending.player, pending.card);
    if (pending.kind === 'chooseLegend') return chooseLegendToKeep(s, pending.player, pending.cards);
    // A commander is almost always worth having back in the command zone.
    if (pending.kind === 'commanderZone') return { type: 'CommanderZone', player: pending.player, toCommand: true };
    const opening=openingAction(s,legal);
    if(opening)return opening;
    if (pending.kind === 'chooseCards') return chooseCardsToPick(s, pending.player, legal);
    if (pending.kind !== 'priority') return legal[0]!;
    const me = pending.player;

    // Prefer a land that enters untapped when we could use the mana this turn.
    // (Snarls: reveal so they enter untapped.)
    // Shock lands: pay the 2 life only while comfortably ahead on life.
    const pays = (a: Extract<Action, { type: 'PlayLand' }>) => !s.cardDefs[s.cards[a.card]!.defId]!.entersTappedUnless?.payLife || s.players[me]!.life > 10;
    const lands = legal.filter((a): a is Extract<Action, { type: 'PlayLand' }> => a.type === 'PlayLand' && (a.reveal === undefined || (a.reveal === pays(a))));
    if (lands.length > 0) {
      const untapped = lands.find((a) => !s.cardDefs[s.cards[a.card]!.defId]!.entersTapped);
      return untapped ?? lands[0]!;
    }
    return bestPlay(s, me, legal, undefined, trickReserve(s, me, memory) ?? blockReserve(s, me)) ?? foretellPlay(s, me, legal) ?? { type: 'PassPriority', player: me };
  };
  // A decision only reads the state, so card characteristics are kept while it runs.
  return (s, legal) => readOnly(s, () => decide(s, legal));
}

/**
 * Foretell: with nothing better to do in its own second main phase, pay {2} and exile a foretell card face down to
 * cast on a later turn (for its foretell cost, and with its "if this spell was cast from exile" bonus). The card
 * worth the most goes first; mana is tapped for it first if the pool doesn't hold {2}.
 */
function foretellPlay(s: GameState, me: PlayerId, legal: Action[]): Action | null {
  if (s.activePlayer !== me || s.step !== 'main2' || s.stack.length > 0) return null;
  const ready = legal.filter((a): a is Extract<Action, { type: 'Foretell' }> => a.type === 'Foretell');
  const worth = (id: InstanceId) => manaValue(parseManaCost(def(s, s.cards[id]!).manaCost));
  if (ready.length > 0) return [...ready].sort((a, b) => worth(b.card) - worth(a.card))[0]!;
  if (!s.players[me]!.hand.some((id) => def(s, s.cards[id]!).foretell)) return null;
  const taps = planTaps(s, me, { generic: 2 });
  return taps && taps.length > 0 ? tapActions(me, taps)[0]! : null;
}
