// Card choices among cards that aren't on the board (the top of your library, exiled cards).
import { damageAssignmentProblem, defaultDamageAssignment, type CounterPoolEntry, type CounterRemoval, type DamageDivision } from '@nexus/engine';

/** Card choices that have their own panel in Game.tsx (the general one would show the same cards twice). */
export const OWN_PANEL_PURPOSES: ReadonlySet<string> = new Set(['fateBottom', 'search', 'digLands', 'discard', 'hand', 'lookTop']);

/**
 * Whether a card choice needs the general panel: some of its cards are in a
 * library or in exile, where the board doesn't show them (Expressive
 * Iteration's three cards, manifest dread, hideaway), and no panel of its own
 * shows them.
 */
export function needsOffBoardPanel(cards: Readonly<Record<string, { zone?: string } | undefined>>, choice: { purpose: string; cards: readonly string[] }): boolean {
  return !OWN_PANEL_PURPOSES.has(choice.purpose) && choice.cards.some((id) => cards[id]?.zone === 'library' || cards[id]?.zone === 'exile');
}

/**
 * Creatures the player chose to tap for a spell: escalate's `tapCreatures` (Collective Effort: "Tap an
 * untapped creature you control" per extra mode) or convoke's `convoke`. Returns the plays with the
 * chosen creatures in that field and its legal-only pool removed. Plays whose payment would use one
 * of those creatures another way (escalate, convoke, improvise, or a planned mana tap) are dropped; if
 * only planned taps were in the way, the plays are kept without them, for the player to pay by hand.
 */
export function withChosenCreatures<C extends { taps: readonly { type: string; card?: string; tapCreature?: string; sacrifice?: string }[]; action: { type: string } }>(
  choices: readonly C[], chosen: readonly string[], field: 'tapCreatures' | 'convoke' = 'tapCreatures',
): C[] {
  const picked = new Set(chosen);
  const poolField = field === 'convoke' ? 'convokePool' : 'tapCreaturesPool';
  const others = (c: C) => {
    const a = c.action as { tapCreatures?: string[]; convoke?: string[]; improvise?: string[] };
    return [...(field === 'convoke' ? a.tapCreatures ?? [] : a.convoke ?? []), ...(a.improvise ?? [])];
  };
  const rewritten = choices.map((c) => {
    if (c.action.type !== 'CastSpell' || !(poolField in c.action)) return c;
    const { [poolField]: _pool, ...rest } = c.action as Record<string, unknown>;
    return { ...c, action: { ...rest, [field]: [...chosen] } } as unknown as C;
  });
  const allowed = rewritten.filter((c) => !others(c).some((id) => picked.has(id)));
  const clean = allowed.filter((c) => !c.taps.some((t) => [t.card, t.tapCreature, t.sacrifice].some((id) => id !== undefined && picked.has(id))));
  return clean.length > 0 ? clean : allowed.map((c) => ({ ...c, taps: [] }));
}

/**
 * Casualty (rule 702.153a, Silverquill): the plays with the creature the player chose to sacrifice as `casualty`
 * (`null`: none) and the legal-only `casualtyPool` removed. A play whose pool doesn't have it goes without casualty;
 * a play whose planned mana taps use it keeps no planned taps, for the player to pay by hand.
 */
export function withCasualty<C extends { taps: readonly { type: string; card?: string; tapCreature?: string; sacrifice?: string }[]; action: { type: string } }>(
  choices: readonly C[], chosen: string | null,
): C[] {
  return choices.map((c) => {
    if (c.action.type !== 'CastSpell' || !('casualtyPool' in c.action)) return c;
    const { casualtyPool, ...rest } = c.action as { casualtyPool?: string[] } & Record<string, unknown>;
    if (chosen === null || !casualtyPool?.includes(chosen)) return { ...c, action: rest } as unknown as C;
    const usesIt = c.taps.some((t) => t.card === chosen || t.tapCreature === chosen || t.sacrifice === chosen);
    return { ...c, ...(usesIt ? { taps: [] } : {}), action: { ...rest, casualty: chosen } } as unknown as C;
  });
}

/**
 * Forage (rule 701.61: Feed the Cycle, Camellia): the plays that exile three graveyard cards, each with the three
 * the player chose in place of the listed ones (the engine checks them). Other plays drop out.
 */
export function withForageCards<C extends { action: { type: string; costCards?: readonly string[]; costPool?: readonly string[] } }>(
  choices: readonly C[], chosen: readonly string[],
): C[] {
  return choices
    .filter((c) => (c.action.type === 'CastSpell' || c.action.type === 'ActivateAbility') && !!c.action.costPool && c.action.costCards?.length === 3)
    .map((c) => ({ ...c, action: { ...c.action, costCards: [...chosen] } }));
}

/**
 * Convoke (rule 702.51a): the plays that convoke with exactly `convoke`, with what each creature pays for
 * (`convokePays`). The planned mana taps were for the engine's own assignment; with `newPlan` (another way to
 * pay) they're dropped, for the player to pay by hand.
 */
export function withConvokePays<C extends { taps: readonly unknown[]; action: { type: string } }>(
  choices: readonly C[], convoke: readonly string[], pays: readonly string[], newPlan: boolean,
): C[] {
  const key = JSON.stringify(convoke);
  return choices.map((c) => {
    const a = c.action as { type: string; convoke?: string[] };
    if (a.type !== 'CastSpell' || JSON.stringify(a.convoke ?? []) !== key) return c;
    return { ...c, ...(newPlan ? { taps: [] } : {}), action: { ...c.action, convokePays: [...pays] } };
  });
}

/** A way to pay with convoke, for the menu: "Rat pays {B}, Rat pays {1}; you pay {2}{B}". */
export function convokeWayLabel(names: readonly string[], pays: readonly string[], rest: string): string {
  return `${pays.map((pay, i) => `${names[i]} pays ${pay === 'generic' ? '{1}' : `{${pay}}`}`).join(', ')}; you pay ${rest || 'nothing'}`;
}

/** Escalate: `withChosenCreatures` for `tapCreatures`. */
export function withEscalateTaps<C extends { taps: readonly { type: string; card?: string; tapCreature?: string; sacrifice?: string }[]; action: { type: string } }>(choices: readonly C[], chosen: readonly string[]): C[] {
  return withChosenCreatures(choices, chosen, 'tapCreatures');
}

/**
 * {X} past 12: the legal list holds only the largest X (with `xMax`). The same play with another X:
 * each choice gets that X (and loses `xMax` and its planned taps, since the cost differs), and the
 * label's "X = n" changes.
 */
export function playWithX<P extends { detail?: string; choices: readonly { taps: readonly unknown[]; action: object }[] }>(play: P, xMax: number, x: number): P {
  return {
    ...play,
    ...(play.detail ? { detail: play.detail.replace(`X = ${xMax}`, `X = ${x}`) } : {}),
    choices: play.choices.map((c) => {
      const { xMax: _xm, ...rest } = c.action as { xMax?: number };
      return { ...c, taps: [], action: { ...rest, x } };
    }),
  };
}

/**
 * Dividing an attacker's combat damage (rule 510.1c). The picks are the damage to each blocker, in the pending's
 * order, then (with trample) to the player or planeswalker it's attacking. They start at the default split.
 */
export function defaultDamagePicks(d: DamageDivision): number[] {
  const split = defaultDamageAssignment(d);
  return d.defender ? [...split.amounts, split.toDefender] : split.amounts;
}

/** One more damage to pick `i`, while some is still unassigned. */
export function addDamagePick(d: DamageDivision, picks: readonly number[], i: number): number[] {
  const total = picks.reduce((a, b) => a + b, 0);
  return total < d.amount ? picks.map((n, j) => (j === i ? n + 1 : n)) : [...picks];
}

/** Why the picks can't be assigned yet, or undefined. */
export function damagePicksProblem(d: DamageDivision, picks: readonly number[]): string | undefined {
  return damageAssignmentProblem(d, picks.slice(0, d.lethal.length), d.defender ? picks[d.lethal.length] ?? 0 : 0);
}

/** The AssignCombatDamage action for the picks. */
export function damagePicksAction(p: DamageDivision & { player: string; attacker: string }, picks: readonly number[]) {
  return {
    type: 'AssignCombatDamage' as const,
    player: p.player,
    attacker: p.attacker,
    amounts: picks.slice(0, p.lethal.length),
    ...(p.defender ? { toDefender: picks[p.lethal.length] ?? 0 } : {}),
  };
}

/**
 * "Remove X counters" (Moxite Refinery), "remove three counters from among" (Tekuthal): the counters still there
 * to choose from once `chosen` are taken.
 */
export function countersLeft(pool: readonly CounterPoolEntry[], chosen: readonly CounterRemoval[]): CounterPoolEntry[] {
  return pool
    .map((e) => ({ ...e, count: e.count - chosen.filter((c) => c.card === e.card && c.kind === e.kind).length }))
    .filter((e) => e.count > 0);
}

/** The plays with the counters the player chose to remove, and no pool left to ask about. */
export function withCounterRemovals<C extends { action: { type: string } }>(choices: readonly C[], chosen: readonly CounterRemoval[]): C[] {
  return choices.map((c) => {
    if (c.action.type !== 'ActivateAbility' || !('counterPool' in c.action)) return c;
    const { counterPool: _pool, ...rest } = c.action as { counterPool?: unknown };
    return { ...c, action: { ...rest, counterRemovals: [...chosen] } };
  });
}

/** Mana amounts by kind ({W}, {U}, {B}, {R}, {G}, {C}), as in a mana pool. */
type ManaAmounts = Partial<Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>>;
const KEEP_ORDER = ['W', 'U', 'B', 'R', 'G', 'C'] as const;

/**
 * Paying a cost (rule 601.2h): the floating mana in the pool, one entry per mana, the first
 * `keep[kind]` of each kind marked as kept (not spent on this cost).
 */
export function keepUnits(pool: ManaAmounts, keep: ManaAmounts): { mana: (typeof KEEP_ORDER)[number]; kept: boolean }[] {
  return KEEP_ORDER.flatMap((mana) => Array.from({ length: pool[mana] ?? 0 }, (_, i) => ({ mana, kept: i < Math.min(keep[mana] ?? 0, pool[mana] ?? 0) })));
}

/** Clicking one floating mana: keep one more of that kind, or spend one more. */
export function toggleKeep(keep: ManaAmounts, mana: (typeof KEEP_ORDER)[number], kept: boolean): ManaAmounts {
  return { ...keep, [mana]: Math.max(0, (keep[mana] ?? 0) + (kept ? -1 : 1)) };
}

/** The paying action with the mana kept floating (no more than the pool has), or as it was when nothing is kept. */
export function withKeptMana<A extends object>(action: A, keep: ManaAmounts, pool: ManaAmounts): A & { keepMana?: ManaAmounts } {
  const keepMana: ManaAmounts = {};
  for (const mana of KEEP_ORDER) {
    const n = Math.min(keep[mana] ?? 0, pool[mana] ?? 0);
    if (n > 0) keepMana[mana] = n;
  }
  return Object.keys(keepMana).length ? { ...action, keepMana } : action;
}

/** A choice of modes as the legal actions name it: the mode numbers in order, joined with "+" ("0+0+2"). */
export function modesKey(picks: readonly number[]): string {
  return [...picks].sort((a, b) => a - b).join('+');
}

/**
 * Modes that can be chosen more than once (Moment of Reckoning, the Seasons' {P} modes): whether one more of
 * mode `index` still leads to a legal choice among `keys`.
 */
export function canAddMode(keys: readonly string[], picks: readonly number[], index: number): boolean {
  const want = new Map<number, number>();
  for (const m of [...picks, index]) want.set(m, (want.get(m) ?? 0) + 1);
  return keys.some((key) => {
    const have = new Map<number, number>();
    for (const m of key.split('+').map(Number)) have.set(m, (have.get(m) ?? 0) + 1);
    return [...want].every(([m, n]) => (have.get(m) ?? 0) >= n);
  });
}

/** More options than this ("choose a creature type": every creature type) get a search box instead of one button each. */
export const LONG_OPTION_LIST = 12;

/**
 * A long option list (Secluded Courtyard's "choose a creature type"): the options matching what was typed, those
 * starting with it first, then those containing it; with nothing typed, the suggested ones (your own creatures' types).
 */
export function matchingOptions(options: readonly string[], query: string, suggested: readonly string[] = [], limit = LONG_OPTION_LIST): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...new Set(suggested)].filter((o) => options.includes(o)).slice(0, limit);
  const starts = options.filter((o) => o.toLowerCase().startsWith(q));
  const contains = options.filter((o) => !o.toLowerCase().startsWith(q) && o.toLowerCase().includes(q));
  return [...starts, ...contains].slice(0, limit);
}
