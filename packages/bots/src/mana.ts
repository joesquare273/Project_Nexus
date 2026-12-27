// Works out which permanents to tap to pay a cost. Shared by the AI and the
// clients' auto-tapper, so nobody has to tap lands one by one.

import {
  currentDefinition,
  manaAbilityAmount,
  legendaryManaCreatures,
  tapOtherManaTypes,
  grantedManaAbilities,
  hasKeyword,
  MANA_TYPES,
  manaChoices,
  paidManaTimes,
  parseManaCost,
  planPayment,
  hybridResolutions,
  type CostedOption,
  type ManaPool,
  type Action,
  type CardInstance,
  type GameState,
  type InstanceId,
  type ManaCost,
  type ManaType,
  type PlayerId,
} from '@nexus/engine';

/** Reuse payment plans only within one decision on this unchanged state. */
export function optionTapPlanner(s: GameState, playerId: PlayerId, reserve: readonly InstanceId[] = []): (option: CostedOption) => ManaTap[] | null {
  const plans = new Map<string, ManaTap[] | null>();
  return (o) => {
    // `reserve`: mana sources kept untapped for something else (a combat trick).
    const exclude = [...reserve, ...(o.action.type === 'CastSpell' ? [...(o.action.improvise ?? []), ...(o.action.convoke ?? []), ...(o.action.tapCreatures ?? [])] : [])].sort();
    const restricted = restrictedTapOptions(o.restricted);
    const key = JSON.stringify([o.cost, o.forEquipment, o.forNoncreatureSpell, o.forArtifact, restricted, exclude]);
    if (!plans.has(key)) plans.set(key, planTaps(s, playerId, o.cost, { forEquipment: o.forEquipment, forNoncreatureSpell: o.forNoncreatureSpell ?? false, forArtifact: o.forArtifact ?? false, ...restricted, exclude }));
    return plans.get(key)!;
  };
}

export interface ManaTap {
  card: InstanceId;
  mana: ManaType;
  /** A paid mana ability ("{1}, {T}: Add {R}{G}"): which output, and which way to pay. */
  output?: number;
  payWith?: number;
  /** Relic of Legends: the creature tapped as the cost, instead of the source. */
  tapCreature?: InstanceId;
  grantedBy?: InstanceId;
  /** Vivi Ornitier's "X mana in any combination of {U} and/or {R}": the mana it adds, one entry per mana. */
  mix?: ManaType[];
  /** A paid mana ability: the floating mana kept rather than spent on its cost (rule 601.2h). */
  keepMana?: Partial<ManaPool>;
}

export interface TapOptions {
  /** Permanents reserved to pay a spell's convoke, improvise, or other tap costs. */
  exclude?: InstanceId[];
  /** The mana is for an Equipment spell or an equip ability, so Equipment-only mana counts. */
  forEquipment?: boolean;
  /** The mana is for a noncreature spell, so noncreature-only mana counts. */
  forNoncreatureSpell?: boolean;
  /** The mana is for an artifact spell or an artifact's ability, so artifact-only mana counts. */
  forArtifact?: boolean;
  /** The mana is for a creature spell, so creature-only mana counts (Lilypad Village's "{T}: Add {U}. Spend this mana only to cast a creature spell"). */
  forCreatureSpell?: boolean;
  /**
   * The mana is for a creature spell, or an ability of a creature source, of these creature types, so Secluded
   * Courtyard's chosen-type mana counts ("Spend this mana only to cast a creature spell of the chosen type or
   * activate an ability of a creature source of the chosen type").
   */
  creatureTypes?: string[];
}

/** The planner options for the restricted mana a legal action's cost may spend (its `restricted` list). */
export function restrictedTapOptions(restricted: readonly string[] | undefined): { forCreatureSpell: boolean; creatureTypes?: string[] } {
  const creatureTypes = (restricted ?? []).filter((k) => k.startsWith('creatureType:')).map((k) => k.slice('creatureType:'.length));
  return { forCreatureSpell: !!restricted?.includes('creatureSpell'), ...(creatureTypes.length ? { creatureTypes } : {}) };
}

/** Untapped permanents this player can tap for mana right now. */
export function manaSources(s: GameState, playerId: PlayerId, opts: TapOptions = {}): CardInstance[] {
  return Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === playerId)
    .filter((c) => {
      const def = currentDefinition(s,c);
      // "Remove a counter: Add one mana" and Vivi Ornitier's "{0}: Add X mana" need no {T}.
      const tapFree = !!def.manaAbility?.removeCounter || (!!def.manaAbility?.noTap && !def.manaAbility.sacrifice);
      if (opts.exclude?.includes(c.id) || manaChoices(s, c).length === 0 || (c.tapped && !tapFree) || c.controller !== playerId) return false;
      if (def.manaAbility?.onlyForEquipment && !opts.forEquipment) return false;
      // "{T}, Sacrifice a land" needs a land chosen: never used to pay automatically.
      // Baylen's "Tap two untapped tokens you control" too: the tokens may be wanted for combat.
      if (def.manaAbility?.sacrificeLand || def.manaAbility?.exileFromGraveyard || def.manaAbility?.tapAnother || def.manaAbility?.tapPermanents) return false;
      if (def.manaAbility?.onlyForNoncreatureSpells && !opts.forNoncreatureSpell) return false;
      if (def.manaAbility?.onlyForArtifacts && !opts.forArtifact) return false;
      // Other restricted mana (artifact spells only, and so on) is never tapped automatically.
      if (def.manaAbility?.restricted) return false;
      const sick = def.types.includes('creature') && c.summoningSick && !def.keywords?.includes('Haste');
      return !sick || tapFree;
    });
}

/**
 * How reluctant we are to use a source: lands first, then other permanents,
 * then sources that hurt (pain lands), Treasure (sacrificed) last.
 */
function reluctance(s: GameState, c: CardInstance): number {
  const def = currentDefinition(s,c);
  if (def.manaAbility?.sacrifice) return 100;
  return (def.types.includes('land') ? 0 : 10) + (def.manaAbility?.painFor || def.manaAbility?.lifeFor ? 5 : 0) + manaChoices(s, c).length;
}

/** Mana a source makes for a symbol: colorless if it can (no pain), otherwise the wanted color. */
function amountFrom(s: GameState, c: CardInstance & { grantedBy?: InstanceId }): number {
  if (c.grantedBy) return 1;
  return manaAbilityAmount(c, currentDefinition(s, c), s);
}

/** Untapped permanents with a paid mana ability ("{1}, {T}: Add {R}{G}") this player can use. */
export function paidManaSources(s: GameState, playerId: PlayerId): CardInstance[] {
  return Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === playerId)
    .filter((c) => {
      const def = currentDefinition(s,c);
      const sick = def.types.includes('creature') && c.summoningSick && !def.keywords?.includes('Haste');
      // Three Tree Mascot's "{1}: Add one mana of any color" has no {T}: tapped or summoning sick doesn't matter.
      const untapped = def.manaAbility?.noTap || (!c.tapped && !sick);
      return !!def.manaAbility?.paid && !def.manaAbility.paidRestricted && !def.manaAbility.paidForage && paidManaTimes(s, c) > 0 && untapped && c.controller === playerId;
    });
}

/**
 * A source option can tap a creature through a Relic instead of tapping itself. `creatureOnly`: for a creature spell,
 * a land's free "{T}: Add {U}. Spend this mana only to cast a creature spell" (the Villages) is one more choice: the
 * mana each of its paid outputs makes.
 */
interface TapSource extends CardInstance { manaVia?: InstanceId; grantedBy?: InstanceId; creatureOnly?: ManaType[] }
function sourceTap(s: GameState, src: TapSource, mana: ManaType): ManaTap {
  if (src.creatureOnly && !manaChoices(s, src).includes(mana)) return { card: src.id, mana, output: src.creatureOnly.indexOf(mana), payWith: 0 };
  return src.manaVia ? { card: src.manaVia, mana, tapCreature: src.id } : { card: src.id, mana, ...(src.grantedBy ? { grantedBy: src.grantedBy } : {}) };
}
/** A land's free creature-spell-only mana ability: the one mana type each output makes. */
function creatureOnlyOutputs(s: GameState, c: CardInstance, opts: TapOptions): ManaType[] | undefined {
  const ability = currentDefinition(s, c).manaAbility;
  // Secluded Courtyard: its any-color mana, for the type it chose.
  const usable = ability?.paidRestricted === 'creatureSpell' ? opts.forCreatureSpell : ability?.paidRestricted === 'chosenCreatureType' && !!c.chosenOption && !!opts.creatureTypes?.includes(c.chosenOption);
  if (!usable || !ability?.paid || ability.paid.costs.some((cost) => cost !== '{0}') || paidManaTimes(s, c) !== 1) return undefined;
  const outputs = ability.paid.outputs.map((o) => parseManaCost(o));
  const single = outputs.map((m) => MANA_TYPES.filter((t) => (m[t] ?? 0) > 0));
  if (outputs.some((m, i) => single[i]!.length !== 1 || m[single[i]![0]!] !== 1 || m.generic)) return undefined;
  return single.map((t) => t[0]!);
}
function withoutCreatureOnly(src: TapSource): TapSource {
  if (!src.creatureOnly) return src;
  const { creatureOnly: _, ...rest } = src;
  return rest;
}
function sourceChoices(s: GameState, src: TapSource): ManaType[] {
  if (src.creatureOnly) return [...new Set([...manaChoices(s, src), ...src.creatureOnly])];
  if (src.manaVia) return tapOtherManaTypes(s, s.cards[src.manaVia]!);
  if (src.grantedBy) return grantedManaAbilities(s, src).find((a) => a.source === src.grantedBy)?.mana ?? [];
  // Mana paid for with life that's restricted (Great Hall of the Biblioplex) is only ever made by hand.
  const ability = currentDefinition(s, src).manaAbility;
  return ability?.lifeRestricted ? manaChoices(s, src).filter((m) => !ability.lifeFor?.includes(m)) : manaChoices(s, src);
}
function grantedSources(s: GameState, player: PlayerId, opts: TapOptions): TapSource[] {
  return Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === player && !c.tapped && !opts.exclude?.includes(c.id) && (!c.summoningSick || hasKeyword(s, c, 'Haste')))
    // Clement, the Worrywort's Frogs: their creature-spell-only mana pays for creature spells.
    .flatMap((c) => grantedManaAbilities(s, c).filter((a) => !a.restricted || (a.restricted === 'creatureSpell' && opts.forCreatureSpell)).map((a) => ({ ...c, grantedBy: a.source })));
}
function legendarySources(s: GameState, player: PlayerId, opts: TapOptions): TapSource[] {
  const out: TapSource[] = [];
  for (const relic of Object.values(s.cards).filter((c) => c.zone === 'battlefield' && !c.phasedOut && c.controller === player)) {
    for (const creature of legendaryManaCreatures(s, relic)) {
      if (!opts.exclude?.includes(creature.id)) out.push({ ...creature, defId: relic.defId, manaVia: relic.id });
    }
  }
  return out;
}

/**
 * Picks permanents to tap so that the mana pool plus those taps pays `cost`,
 * or returns null if it can't be paid. Sources with fewer color options are
 * used first, so dual lands and Treasure are saved for when they're needed.
 * If plain taps can't do it, up to two paid mana abilities ("{1}, {T}: Add
 * {R}{G}") are worked in: taps to pay for one come first, then the ability,
 * then the rest.
 */
export function planTaps(
  s: GameState,
  playerId: PlayerId,
  cost: string | ManaCost | undefined,
  opts: TapOptions = {},
): ManaTap[] | null {
  const need = typeof cost === 'object' ? cost : parseManaCost(cost);
  const p = s.players[playerId]!;
  const pool = { ...p.manaPool };
  if (opts.forEquipment) for (const t of MANA_TYPES) pool[t] += p.equipmentMana[t];
  if (opts.forNoncreatureSpell) for (const t of MANA_TYPES) pool[t] += p.noncreatureSpellMana[t];
  if (opts.forArtifact && p.artifactMana) for (const t of MANA_TYPES) pool[t] += p.artifactMana[t];
  const creaturePool = opts.forCreatureSpell ? p.restrictedMana?.creatureSpell : undefined;
  if (creaturePool) for (const t of MANA_TYPES) pool[t] += creaturePool[t];
  for (const type of opts.creatureTypes ?? []) for (const t of MANA_TYPES) pool[t] += p.restrictedMana?.[`creatureType:${type}`]?.[t] ?? 0;
  const plain = manaSources(s, playerId, opts).map((c): TapSource => {
    const only = opts.forCreatureSpell || opts.creatureTypes ? creatureOnlyOutputs(s, c, opts) : undefined;
    return only && !c.tapped ? { ...c, creatureOnly: only } : c;
  });
  const sources: TapSource[] = [...plain, ...legendarySources(s, playerId, opts), ...grantedSources(s, playerId, opts)].sort((a, b) => reluctance(s, a) - reluctance(s, b));
  // Paid abilities spend the normal pool, so they're left out when Equipment-only mana is in play.
  const paid = opts.forEquipment ? [] : paidManaSources(s, playerId).filter((c) => !opts.exclude?.includes(c.id));
  // Which floating mana pays a paid ability's cost is chosen only when the planner's pool is the real one
  // (no Equipment-only or other restricted mana counted in it).
  const exact = MANA_TYPES.every((t) => pool[t] === p.manaPool[t]);
  // Hybrid symbols: try each way of paying them.
  for (const option of hybridResolutions(need)) {
    const plan = planWith(s, option, pool, sources, paid, { left: PLAN_BUDGET, tried: new Set(), exact });
    if (plan) return plan;
  }
  return null;
}

/**
 * How many board states the planner looks at for one cost. Paid mana abilities (filter lands, Signets)
 * can be used in any number and order, but the same remaining sources and pool are tried only once,
 * so this is only reached on a board with very many of them.
 */
const PLAN_BUDGET = 600;

/**
 * Plain taps first; when they can't pay, use paid mana abilities ("{1}, {T}: Add {R}{G}"), any number
 * of them in any order, each one's cost paid from the pool and plain taps (or an earlier one's mana).
 */
function planWith(
  s: GameState,
  need: ManaCost,
  pool: ManaPool,
  sources: TapSource[],
  paid: CardInstance[],
  search: { left: number; tried: Set<string>; exact: boolean },
): ManaTap[] | null {
  const direct = planDirect(s, need, pool, sources);
  if (direct || paid.length === 0 || search.left <= 0) return direct;
  // The same paid abilities, plain sources and pool left: already tried another way.
  const key = `${paid.map((c) => c.id).join(',')}|${sources.map((c) => `${c.id}${c.grantedBy ? `/${c.grantedBy}` : ''}`).join(',')}|${MANA_TYPES.map((t) => pool[t]).join(',')}`;
  if (search.tried.has(key)) return null;
  search.tried.add(key);
  search.left -= 1;
  for (const conv of paid) {
    const ability = currentDefinition(s, conv).manaAbility!.paid!;
    const others = paid.filter((c) => c !== conv);
    for (let payWith = 0; payWith < ability.costs.length; payWith++) {
      const cost = parseManaCost(ability.costs[payWith]);
      // Creature-only mana can't pay a mana ability's cost.
      const first = planDirect(s, cost, pool, sources.filter((c) => c.id !== conv.id).map(withoutCreatureOnly));
      if (!first) continue;
      // The pool once those taps are made and the ability's cost is paid (the engine pays the same way).
      const after = { ...pool };
      for (const t of first) {
        if (t.mix) for (const m of t.mix) after[m] += 1;
        else after[t.mana] += (t.tapCreature || t.grantedBy) ? 1 : amountFrom(s, s.cards[t.card]!);
      }
      const used = new Set(first.map((t) => t.tapCreature ?? t.card));
      const rest = sources.filter((c) => c.id !== conv.id && !used.has(c.id));
      // Which mana pays its cost: the engine's own way first, then (keeping the rest floating) each other way.
      const ways = search.exact ? paymentChoices(after, cost, 32) : [planPayment(after, cost)].filter((w) => w !== null);
      for (const [way, spent] of ways.entries()) {
        const left = { ...after };
        for (const t of MANA_TYPES) left[t] -= spent[t] ?? 0;
        const keepMana = way === 0 ? undefined : Object.fromEntries(MANA_TYPES.filter((t) => left[t] > 0).map((t) => [t, left[t]])) as Partial<ManaPool>;
        for (let output = 0; output < ability.outputs.length; output++) {
          const made = parseManaCost(ability.outputs[output]);
          const pool2 = { ...left };
          for (const t of MANA_TYPES) pool2[t] += (made[t] ?? 0) * paidManaTimes(s, conv);
          const tail = planWith(s, need, pool2, rest, others.filter((c) => !used.has(c.id)), search);
          if (!tail) continue;
          const mana = MANA_TYPES.find((t) => (made[t] ?? 0) > 0)!;
          return [...first, { card: conv.id, mana, output, payWith, ...(keepMana ? { keepMana } : {}) }, ...tail];
        }
      }
    }
  }
  return null;
}

/** Every distinct way a pool pays a cost (which mana pays the generic part), the engine's own way first; at most `limit`. */
export function paymentChoices(pool: ManaPool, cost: ManaCost, limit = Infinity): Partial<ManaPool>[] {
  const first = planPayment(pool, cost);
  if (!first) return [];
  const out: Partial<ManaPool>[] = [first];
  const key = (spent: Partial<ManaPool>) => MANA_TYPES.map((t) => spent[t] ?? 0).join(',');
  const seen = new Set([key(first)]);
  for (const option of hybridResolutions(cost)) {
    const left = { ...pool };
    const colored: Partial<ManaPool> = {};
    if (MANA_TYPES.some((t) => left[t] < (option[t] ?? 0))) continue;
    for (const t of MANA_TYPES) {
      left[t] -= option[t] ?? 0;
      colored[t] = option[t] ?? 0;
    }
    const kinds = MANA_TYPES.filter((t) => left[t] > 0);
    const pick = (i: number, generic: number, spent: Partial<ManaPool>): void => {
      if (out.length >= limit) return;
      if (generic === 0) {
        if (!seen.has(key(spent))) {
          seen.add(key(spent));
          out.push(spent);
        }
        return;
      }
      if (i === kinds.length) return;
      const t = kinds[i]!;
      for (let n = Math.min(generic, left[t]); n >= 0; n--) pick(i + 1, generic - n, { ...spent, [t]: (spent[t] ?? 0) + n });
    };
    pick(0, option.generic, colored);
  }
  return out;
}

/** Plain taps only: one mana ability per source. */
function planDirect(s: GameState, need: ManaCost, startPool: ManaPool, sources: TapSource[]): ManaTap[] | null {
  const pool = { ...startPool };
  const colored: ManaType[] = [];
  for (const t of MANA_TYPES) {
    for (let i = 0; i < (need[t] ?? 0); i++) {
      if (pool[t] > 0) pool[t] -= 1;
      else colored.push(t);
    }
  }
  const leftoverInPool = MANA_TYPES.reduce((n, t) => n + pool[t], 0);
  let generic = Math.max(0, need.generic - leftoverInPool);

  // Each source used, with the mana it's planned to make. A source that makes more than one mana
  // ("Add {C}{C}", Vivi Ornitier's X mana) makes that many of the chosen kind, or for Vivi any mix of its kinds.
  const used = new Map<InstanceId, { src: TapSource; units: ManaType[]; cap: number; any: boolean }>();
  const capOf = (src: TapSource) => (src.grantedBy || src.manaVia ? 1 : amountFrom(s, src));
  const anyMix = (src: TapSource) => !src.grantedBy && !src.manaVia && !!currentDefinition(s, src).manaAbility?.anyCombination;

  // Depth-first search assigning a source to each colored symbol: first the spare mana of a source already used.
  const assign = (i: number): boolean => {
    if (i === colored.length) return true;
    const want = colored[i]!;
    for (const u of used.values()) {
      if (u.units.length >= u.cap || (u.any ? !sourceChoices(s, u.src).includes(want) : u.units[0] !== want)) continue;
      u.units.push(want);
      if (assign(i + 1)) return true;
      u.units.pop();
    }
    for (const src of sources) {
      if (used.has(src.id) || !sourceChoices(s, src).includes(want)) continue;
      used.set(src.id, { src, units: [want], cap: capOf(src), any: anyMix(src) });
      if (assign(i + 1)) return true;
      used.delete(src.id);
    }
    return false;
  };
  if (!assign(0)) return null;
  // The rest of what those sources make pays generic mana.
  for (const u of used.values()) generic -= u.cap - u.units.length;

  const taps: ManaTap[] = [...used.values()].map((u) => {
    const tap = sourceTap(s, u.src, u.units[0]!);
    if (!u.any || u.cap < 2 || u.units.every((m) => m === u.units[0])) return tap;
    return { ...tap, mix: [...u.units, ...Array.from({ length: u.cap - u.units.length }, () => u.units[0]!)] };
  });
  for (const src of sources) {
    if (generic <= 0) break;
    if (used.has(src.id)) continue;
    used.set(src.id, { src, units: [], cap: 0, any: false });
    // For generic mana, prefer a type that doesn't hurt (a pain land's {C}).
    const choices = sourceChoices(s, src);
    const ability = currentDefinition(s, src).manaAbility;
    const pain = src.grantedBy ? [] : [...(ability?.painFor ?? []), ...(ability?.lifeFor ?? [])];
    taps.push(sourceTap(s, src, choices.find((m) => !pain.includes(m)) ?? choices[0]!));
    generic -= amountFrom(s, src);
  }
  return generic <= 0 ? taps : null;
}

export function tapActions(playerId: PlayerId, taps: ManaTap[]): Action[] {
  return taps.map((t) => ({
    type: 'ActivateManaAbility',
    player: playerId,
    card: t.card,
    mana: t.mana,
    ...(t.grantedBy ? { grantedBy: t.grantedBy } : {}),
    ...(t.tapCreature ? { tapCreature: t.tapCreature } : {}),
    ...(t.output !== undefined ? { output: t.output, payWith: t.payWith ?? 0 } : {}),
    ...(t.mix ? { mix: t.mix } : {}),
    ...(t.keepMana ? { keepMana: t.keepMana } : {}),
  }));
}
