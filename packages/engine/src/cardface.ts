// Adventurer cards use their normal characteristics everywhere except while
// being cast as an Adventure and on the stack (rule 715).
import { ARTIFACT_SUBTYPES, CREATURE_SUBTYPES, ENCHANTMENT_SUBTYPES, LAND_SUBTYPES } from './subtypes.ts';
import type { Animation, CardDefId, CardType, Color, CardDefinition, CardInstance, GameState, Keyword, StaticSpec, TriggerSpec } from './types.ts';
import { cachedDefinition } from './querycache.ts';
import { matchesObject } from './filters.ts';

export function spellDefinition(def: CardDefinition, adventure = false): CardDefinition {
  if (!adventure || !def.adventure) return def;
  return { id: def.id, ...def.adventure, subtypes: ['Adventure'] };
}

/** Copy effects operate on these values, before type/color changes, buffs, counters or crew. */
const prepareFaces = new WeakMap<CardDefinition, CardDefinition>();
/** A prepare spell's characteristics (the creature card's alternative characteristics). */
export function prepareDefinition(def: CardDefinition): CardDefinition {
  let face = prepareFaces.get(def);
  if (!face) {
    face = { id: def.id, ...def.prepare!, ...(def.printing ? { printing: def.printing } : {}) };
    prepareFaces.set(def, face);
  }
  return face;
}

export function copiableDefinition(s: GameState, c: CardInstance): CardDefinition {
  // The copy of a prepare spell, in exile or on the stack.
  if (c.prepareSpellOf && s.cardDefs[c.defId]?.prepare) return prepareDefinition(s.cardDefs[c.defId]!);
  // A face-down permanent or spell's copiable values are its face-down characteristics (rule 707.2, 708.2).
  if (c.faceDown) return faceDownCharacteristics(c);
  const copy = activeCopy(s, c);
  if (copy) return copy.definition;
  const def = s.cardDefs[c.defId]!;
  return c.transformed && c.zone === 'battlefield' && def?.backFace ? backFaceDefinition(def) : def;
}

/** The copy effect a permanent is under now, if any (one that lasted "until end of turn" has ended). */
export function activeCopy(s: GameState, c: CardInstance): CardInstance['copy'] {
  let copy = c.zone === 'battlefield' ? c.copy : undefined;
  while (copy?.untilTurn !== undefined && copy.untilTurn < s.turnNumber) copy = copy.previous;
  return copy;
}

const backFaces = new WeakMap<CardDefinition, CardDefinition>();
/**
 * A transformed or melded permanent's characteristics: the back face, which has no mana cost.
 * Its mana value still comes from its front face, or both front faces for a melded permanent
 * (rule 712.8e, 712.8g; `objectManaValue`), while a copy of a back face has mana value 0.
 */
export function backFaceDefinition(def: CardDefinition): CardDefinition {
  let back = backFaces.get(def);
  if (!back) {
    back = { id: def.id, ...def.backFace!, colors: def.backFace!.colors ?? [] };
    backFaces.set(def, back);
  }
  return back;
}

// A state is cloned for each action. Within that action, index only sources
// with layer-4/5 abilities. Entry/attachment timestamps and battlefield size
// invalidate the index; conditions and source identity are still read live.
const sourceCache = new WeakMap<GameState, { version: number; count: number; defs: GameState['cardDefs']; sources: CardInstance[] }>();
const NO_SOURCES: CardInstance[] = [];
const grantCache = new WeakMap<GameState, { version: number; defs: GameState['cardDefs']; sources: CardInstance[] }>();

/** Permanents whose statics give the permanent they're attached to activated abilities (Fallen Ideal), myriad or annihilator. */
function grantSources(s: GameState): CardInstance[] {
  // Entering the battlefield takes a new timestamp; a source that left is filtered out by its zone where used.
  const version = s.effectTimestamp ?? 0;
  const cached = grantCache.get(s);
  if (cached?.version === version && cached.defs === s.cardDefs) return cached.sources;
  const sources = s.turnOrder.flatMap((p) => s.players[p]!.battlefield.map((id) => s.cards[id]!)).filter((c) => copiableDefinition(s, c).statics?.some((st) => st.grantsActivated || (st.affects === 'EquippedCreature' && (st.keywords?.includes('Myriad') || st.annihilator !== undefined))));
  grantCache.set(s, { version, defs: s.cardDefs, sources });
  return sources;
}

export function continuousSources(s: GameState): CardInstance[] {
  const count = s.turnOrder.reduce((n,p)=>n+s.players[p]!.battlefield.length,0);
  const version = s.effectTimestamp ?? 0;
  const cached = sourceCache.get(s);
  if (cached?.version === version && cached.count === count && cached.defs === s.cardDefs) return cached.sources;
  const sources = s.turnOrder.flatMap(p=>s.players[p]!.battlefield.map(id=>s.cards[id]!)).filter(c=>
    copiableDefinition(s,c).statics?.some(st=>st.goaded || st.planeswalkersHave || st.addSubtypes || st.setCreatureTypes || st.setCardTypes || st.setColors || st.losesAllAbilities || st.artifactsAreFoods || st.otherCreaturesAreFoodArtifacts || st.enchantedBecomesCreature || st.noncreatureIfGraveyardBelow !== undefined));
  sourceCache.set(s,{version,count,defs:s.cardDefs,sources});
  return sources;
}

/** A face-down permanent or spell's characteristics (rule 708.2): online, other players see only this id. */
export const FACE_DOWN_CARD: CardDefinition = { id: '?facedown', name: 'Face-down creature', types: ['creature'], power: 2, toughness: 2, colors: [] };
/** Face down with ward {2}: disguised or cloaked (rules 702.168a, 701.58a). */
export const FACE_DOWN_WARD_CARD: CardDefinition = { ...FACE_DOWN_CARD, id: '?facedown-ward', ward: 2 };
export const FACE_DOWN_IDS: ReadonlySet<string> = new Set([FACE_DOWN_CARD.id, FACE_DOWN_WARD_CARD.id]);

/** The face-down characteristics of this face-down object: copiable values too (rule 707.2). */
export function faceDownCharacteristics(c: CardInstance): CardDefinition {
  return c.faceDownWard ? FACE_DOWN_WARD_CARD : FACE_DOWN_CARD;
}

/**
 * What its controller pays to turn this face-down permanent face up, if anything: its
 * morph or disguise cost, or (manifested or cloaked) a creature card's mana cost (rules 702.37e, 702.168d, 701.34a).
 */
export function turnFaceUpCost(s: GameState, c: CardInstance): string | undefined {
  const def = s.cardDefs[c.defId];
  if (!c.faceDown || !def || FACE_DOWN_IDS.has(def.id)) return undefined;
  if (def.morph) return def.morph;
  if (def.disguise) return def.disguise;
  if (c.manifested && def.types.includes('creature') && def.manaCost) return def.manaCost;
  return undefined;
}

/**
 * The card a copy of this permanent shows, and the id its token copies get (rule 707.2):
 * a copy of a face-down permanent is a face-up nameless 2/2, so it shows nothing of the card.
 */
export function copyLook(s: GameState, c: CardInstance): { defId: CardDefId; artDefId: CardDefId; printing?: CardDefinition['printing'] } {
  if (c.faceDown) {
    const d = faceDownCharacteristics(c);
    if (s.cardDefs[d.id] !== d) s.cardDefs = { ...s.cardDefs, [d.id]: d };
    return { defId: d.id, artDefId: d.id };
  }
  const printing = c.copy?.printing ?? c.printing ?? copiableDefinition(s, c).printing;
  return { defId: c.defId, artDefId: c.copy?.artDefId ?? c.defId, ...(printing ? { printing } : {}) };
}

/** Prowess (rule 702.108a): the triggered ability the keyword stands for. */
const PROWESS_TRIGGER: TriggerSpec = { when: 'SpellCast', what: { nonTypes: ['creature'], controller: 'You' }, effects: [{ effect: 'ModifyPT', power: 1, toughness: 1, target: 'This' }] };
/** Increment (Secrets of Strixhaven): the triggered ability the keyword stands for. */
const INCREMENT_TRIGGER: TriggerSpec = { when: 'SpellCast', what: { controller: 'You' }, ifManaSpentOverPowerOrToughness: true, effects: [{ effect: 'AddCounters', amount: 1, target: 'This', ifSubjectManaSpentOverSourcePowerOrToughness: true }] };

/** Cascade (rule 702.85a): the triggered ability the keyword stands for. */
const CASCADE_TRIGGER: TriggerSpec = { when: 'SpellCast', zone: 'stack', what: { self: true }, effects: [{ effect: 'ExileUntilFound', target: 'You', filter: { nonTypes: ['land'] }, lesserThanSubject: true, restToBottom: true, uncastToBottom: true }] };

/** Annihilator N (rule 702.86a): "Whenever this creature attacks, defending player sacrifices N permanents." */
function annihilatorTrigger(n: number): TriggerSpec {
  return { when: 'Attacks', what: { self: true }, effects: [{ effect: 'Sacrifice', target: 'DefendingPlayer', amount: n, filter: {} }] };
}

/** Offspring (rule 702.175a): "When this permanent enters, if its offspring cost was paid, create a token that's a copy of it, except it's 1/1." */
const OFFSPRING_TRIGGER: TriggerSpec = { when: 'EntersBattlefield', what: { self: true }, ifOffspringPaid: true, effects: [{ effect: 'CreateTokenCopy', target: 'This', copyBasePT: [1, 1], copyLastKnown: true }] };

/** Gift on a permanent (rule 702.174): "When this permanent enters, if the gift was promised, the chosen opponent gets the gift." */
const GIFT_TRIGGER: TriggerSpec = { when: 'EntersBattlefield', what: { self: true }, ifGiftPromised: true, effects: [{ effect: 'GiveGift', target: 'You' }] };

/** Myriad (rule 702.116a): the triggered ability the keyword stands for (the Myriad effect asks about each opponent). */
const MYRIAD_TRIGGER: TriggerSpec = { when: 'Attacks', what: { self: true }, effects: [{ effect: 'Myriad', target: 'This' }] };

/**
 * Decayed (rule 702.147a): "When this creature attacks, sacrifice it at end of combat": the attack trigger creates a
 * delayed trigger that sacrifices it (if it's still the same object) as the end of combat step begins.
 */
const DECAYED_TRIGGER: TriggerSpec = { when: 'Attacks', what: { self: true }, effects: [{ effect: 'CreateDelayedTrigger', target: 'You', next: true, trigger: { when: 'EndCombat', turn: 'Each', effects: [{ effect: 'EndStepLeave', target: 'You', endStepAction: 'sacrifice' }] } }] };

/** Suspend (rule 702.62a): a time counter comes off at its owner's upkeep; with the last, they may cast it free. */
const SUSPEND_TRIGGERS: TriggerSpec[] = [
  { when: 'Upkeep', zone: 'exile', effects: [{ effect: 'RemoveTimeCounter', target: 'You' }] },
  { when: 'LastTimeCounterRemoved', zone: 'exile', what: { self: true }, effects: [{ effect: 'CastSuspendedFree', target: 'You' }] },
];

/**
 * Vanishing (rule 702.63a): "At the beginning of your upkeep, if there is a time counter on this permanent, remove a
 * time counter from it" and "When the last time counter is removed from this permanent, sacrifice it."
 */
const VANISHING_TRIGGERS: TriggerSpec[] = [
  { when: 'Upkeep', ifSourceHasCounter: 'time', effects: [{ effect: 'RemoveCounters', counter: 'time', amount: 1, target: 'This', sameObject: true }] },
  { when: 'LastTimeCounterRemoved', what: { self: true }, effects: [{ effect: 'SacrificeIt', target: 'This', sameObject: true }] },
];

/** Replicate (rule 702.56a): "When you cast this spell, copy it for each time you paid its replicate cost." */
const REPLICATE_TRIGGER: TriggerSpec = { when: 'SpellCast', zone: 'stack', what: { self: true }, effects: [{ effect: 'CopySpell', target: 'You', amount: { of: 'subjectKicks' } }] };

/** Storm (rule 702.40a): "When you cast this spell, copy it for each spell cast before it this turn." */
/** Casualty (rule 702.153a): "When you cast this spell, if a casualty cost was paid for it, copy it. If the spell has any targets, you may choose new targets for the copy." */
const CASUALTY_TRIGGER: TriggerSpec = { when: 'SpellCast', zone: 'stack', what: { self: true }, effects: [{ effect: 'CopySpell', target: 'You' }] };
const STORM_TRIGGER: TriggerSpec = { when: 'SpellCast', zone: 'stack', what: { self: true }, effects: [{ effect: 'CopySpell', target: 'You', amount: { of: 'subjectSpellsCastBefore' } }] };

/**
 * Prismari, the Inspiration and Quandrix, the Proof: the keywords an instant or
 * sorcery spell on the stack gets from permanents its controller controls.
 */
function grantedSpellKeywords(s: GameState, c: CardInstance, def: CardDefinition): Keyword[] {
  if (c.zone !== 'stack' || !(def.types.includes('instant') || def.types.includes('sorcery'))) return [];
  const item = s.stack.find((i) => i.kind === 'spell' && i.card === c.id);
  if (!item || item.kind !== 'spell') return [];
  const out: Keyword[] = [];
  for (const p of Object.values(s.cards)) {
    if (p.zone !== 'battlefield' || p.phasedOut || p.controller !== item.controller) continue;
    for (const st of definitionWithEffects(s, p).statics ?? []) {
      const g = st.yourInstantsAndSorceriesHave;
      if (g && (!g.fromHandOnly || item.castFrom === 'hand')) out.push(...g.keywords);
    }
  }
  // Ral, Crackling Wit's emblem: "Instant and sorcery spells you cast have storm."
  for (const emblem of s.emblemStatics ?? []) {
    const g = emblem.spec.yourInstantsAndSorceriesHave;
    if (g && emblem.controller === item.controller && !s.players[emblem.controller]?.eliminated && (!g.fromHandOnly || item.castFrom === 'hand')) out.push(...g.keywords);
  }
  return out;
}

/** Demonstrate (rule 702.144a): you may copy the spell; if you do, you choose an opponent who also copies it. */
const DEMONSTRATE_TRIGGER: TriggerSpec = { when: 'SpellCast', zone: 'stack', what: { self: true }, optional: true, effects: [{ effect: 'CopySpell', target: 'You', demonstrate: true }] };

/** A card's characteristics now: its printed or copied card with every effect on it (kept during read-only queries). */
export function currentDefinition(s: GameState, c: CardInstance): CardDefinition {
  return cachedDefinition(s, c, () => computeCurrentDefinition(s, c));
}

function computeCurrentDefinition(s: GameState, c: CardInstance): CardDefinition {
  let out = definitionWithEffects(s, c);
  // Each instance of prowess triggers separately (Ruric Thar: "Prowess, prowess").
  const prowess = out.keywords?.filter((k) => k === 'Prowess').length ?? 0;
  if (prowess) out = { ...out, triggers: [...(out.triggers ?? []), ...Array<TriggerSpec>(prowess).fill(PROWESS_TRIGGER)] };
  // Serra Paragon: "When this permanent is put into a graveyard from the battlefield, exile it and you gain 2 life."
  if (c.paragonRider) out = { ...out, triggers: [...(out.triggers ?? []), { when: 'LeavesBattlefield', what: { self: true }, leavesTo: 'graveyard', effects: [{ effect: 'Exile', target: 'TriggeringCard' }, { effect: 'GainLife', amount: 2, target: 'You' }] }] };
  // Echo (rule 702.30): "At the beginning of your upkeep, if this came under your control since the beginning of your last upkeep, sacrifice it unless you pay [cost]."
  if (out.echo) out = { ...out, triggers: [...(out.triggers ?? []), { when: 'Upkeep', ifEchoDue: true, cost: { mana: out.echo }, effects: [{ effect: 'ClearEcho', target: 'This' }], ifDeclined: [{ effect: 'Sacrifice', target: 'You', amount: 1, filter: { self: true }, noChoice: true }] }] };
  // Instant and sorcery spells you cast have storm (Prismari) or cascade (Quandrix).
  const grantedKeywords = grantedSpellKeywords(s, c, out);
  if (grantedKeywords.length) out = { ...out, keywords: [...(out.keywords ?? []), ...grantedKeywords] };
  // Storm: one trigger for each instance.
  const storm = out.keywords?.filter((k) => k === 'Storm').length ?? 0;
  if (storm) out = { ...out, triggers: [...(out.triggers ?? []), ...Array<TriggerSpec>(storm).fill(STORM_TRIGGER)] };
  // Casualty: the spell's own cast trigger, only if a creature was sacrificed for it as it was cast (an intervening "if").
  if (c.zone === 'stack' && s.stack.some((i) => i.kind === 'spell' && i.card === c.id && i.casualtyPaid)) out = { ...out, triggers: [...(out.triggers ?? []), CASUALTY_TRIGGER] };
  // Cascade: each instance triggers separately; the found card must cost less than this spell (lesserThanSubject).
  const cascade = out.keywords?.filter((k) => k === 'Cascade').length ?? 0;
  if (cascade) out = { ...out, triggers: [...(out.triggers ?? []), ...Array<TriggerSpec>(cascade).fill(CASCADE_TRIGGER)] };
  if (out.keywords?.includes('Demonstrate')) out = { ...out, triggers: [...(out.triggers ?? []), DEMONSTRATE_TRIGGER] };
  if (out.replicate) out = { ...out, triggers: [...(out.triggers ?? []), REPLICATE_TRIGGER] };
  // Bestow (rule 702.103b, f): an Aura spell, and an Aura while attached; otherwise the creature it is.
  if (c.bestowed && (c.zone === 'stack' || (c.zone === 'battlefield' && c.attachedTo))) {
    out = { ...out, types: out.types.filter((t) => t !== 'creature'), subtypes: [...(out.subtypes ?? []).filter((t) => !CREATURE_SUBTYPES.has(t)), 'Aura'], enchant: { types: ['creature'] } };
  }
  // Fallen Ideal: "Enchanted creature has 'Sacrifice a creature: ...'" (after its own abilities).
  const granters = c.zone === 'battlefield' ? grantSources(s) : NO_SOURCES;
  if (granters.length) {
    // Only permanents that grant abilities (cached per state, usually none) are looked at.
    const attached = granters.filter((src) => src.attachedTo === c.id && src.zone === 'battlefield' && !src.phasedOut);
    // "Loses all abilities" also removes abilities given before it (rule 613.7).
    const lost = attached.length ? lostAllAbilitiesAt(s, c) : -Infinity;
    const giving = attached.filter((src) => objectTimestamp(src) >= lost).map((src) => ({ src, statics: (copiableDefinition(s, src).statics ?? []).filter((st) => st.affects === 'EquippedCreature') }));
    const grants = giving.flatMap((g) => g.statics);
    // The Dominion Bracelet: "{15}, Exile The Dominion Bracelet: ..." names the Equipment that gives it.
    const granted = giving.flatMap(({ src, statics }) => statics.flatMap((st) => (st.grantsActivated ?? []).map((a) => (a.cost.exileGranter ? { ...a, grantedBy: src.id } : a))));
    if (granted.length) out = { ...out, activated: [...(out.activated ?? []), ...granted] };
    // Bootlegger's Stash: "Lands you control have '{T}: Create a Treasure token.'" (layer 6, by timestamp, rule 613.7).
    // The filter is matched against the characteristics computed so far, so this never asks for itself.
    const each = granters.filter((src) => src.zone === 'battlefield' && !src.phasedOut && (copiableDefinition(s, src).statics ?? []).some((st) => st.affects === 'EachMatching' && st.grantsActivated));
    if (each.length) {
      const lostAt = lostAllAbilitiesAt(s, c);
      const current = out;
      const matching = each
        .filter((src) => objectTimestamp(src) >= lostAt)
        .flatMap((src) => (copiableDefinition(s, src).statics ?? []).filter((st) => st.affects === 'EachMatching' && st.grantsActivated && (!st.conditions?.includes('yourTurn') || s.activePlayer === src.controller) && matchesObject(s, st.filter, c, { controller: src.controller, source: src.id }, c.controller, current)));
      const more = matching.flatMap((st) => st.grantsActivated ?? []);
      if (more.length) out = { ...out, activated: [...(out.activated ?? []), ...more] };
    }
    // Blade of Selves: "Equipped creature has myriad": the keyword's trigger, once for each Equipment that grants it.
    const myriad = grants.filter((st) => st.keywords?.includes('Myriad')).length;
    if (myriad) out = { ...out, triggers: [...(out.triggers ?? []), ...Array<TriggerSpec>(myriad).fill(MYRIAD_TRIGGER)] };
    // Eldrazi Conscription: "has annihilator 2": the creature's own attack trigger; each instance triggers separately (rule 702.86b).
    const annihilator = grants.flatMap((st) => (st.annihilator !== undefined ? [annihilatorTrigger(st.annihilator)] : []));
    if (annihilator.length) out = { ...out, triggers: [...(out.triggers ?? []), ...annihilator] };
  }
  // Suspend (rule 702.62a): while it's exiled with time counters, its two triggered abilities.
  if (c.suspended && c.zone === 'exile') out = { ...out, triggers: [...(out.triggers ?? []), ...SUSPEND_TRIGGERS] };
  const increment = out.keywords?.filter((k) => k === 'Increment').length ?? 0;
  if (increment) out = { ...out, triggers: [...(out.triggers ?? []), ...Array<TriggerSpec>(increment).fill(INCREMENT_TRIGGER)] };
  if (out.keywords?.includes('Decayed')) out = { ...out, triggers: [...(out.triggers ?? []), DECAYED_TRIGGER] };
  if (out.offspring) out = { ...out, triggers: [...(out.triggers ?? []), OFFSPRING_TRIGGER] };
  if (out.vanishing) out = { ...out, triggers: [...(out.triggers ?? []), ...VANISHING_TRIGGERS] };
  if (out.gift && !out.types.includes('instant') && !out.types.includes('sorcery')) out = { ...out, triggers: [...(out.triggers ?? []), GIFT_TRIGGER] };
  // Myriad: each instance triggers separately (rule 702.116b).
  const myriad = out.keywords?.filter((k) => k === 'Myriad').length ?? 0;
  if (myriad) out = { ...out, triggers: [...(out.triggers ?? []), ...Array<TriggerSpec>(myriad).fill(MYRIAD_TRIGGER)] };
  // "Planeswalkers you control have '[−2]: ...'" (the "Way of the ..." enchantments): after its own abilities.
  if (c.zone === 'battlefield' && out.types.includes('planeswalker')) {
    const lost = lostAllAbilitiesAt(s, c);
    const granted = continuousSources(s).flatMap((src) => (src.controller === c.controller && !src.phasedOut && objectTimestamp(src) >= lost ? (copiableDefinition(s, src).statics ?? []).flatMap((st) => st.planeswalkersHave ?? []) : []));
    if (granted.length) out = { ...out, activated: [...(out.activated ?? []), ...granted] };
  }
  // Turning a face-down permanent face up is a special action (rule 116.2b), not an ability, so nothing removes it.
  if (!c.faceDown || c.zone !== 'battlefield') return out;
  const cost = turnFaceUpCost(s, c);
  return cost ? { ...out, activated: [...(out.activated ?? []), { cost: { mana: cost }, turnFaceUp: true, effects: [] }] } : out;
}

/**
 * The type, color and "loses all abilities" statics that apply to this permanent, in timestamp order. Type/color
 * effects never ask for power or abilities, avoiding a recursive layer evaluation.
 */
function typeLayerStatics(s: GameState, c: CardInstance, def: CardDefinition): { source: CardInstance; spec: StaticSpec; timestamp: number }[] {
  const layers: { source: CardInstance; spec: StaticSpec; timestamp: number }[] = [];
  for (const source of continuousSources(s)) {
    if (source.phasedOut || (source.id !== c.id && source.attachedTo !== c.id)) continue;
    for (const spec of copiableDefinition(s,source).statics ?? []) {
      if (spec.zone || spec.affects === 'EachMatching' || !(spec.addSubtypes || spec.setCardTypes || spec.setCreatureTypes || spec.setColors || spec.losesAllAbilities || spec.noncreatureIfGraveyardBelow !== undefined)) continue;
      if ((spec.affects === 'Self' ? source.id : source.attachedTo) !== c.id) continue;
      if (spec.conditions?.some(condition =>
        condition === 'yourTurn' ? s.activePlayer !== source.controller :
        condition === 'legendary' ? !def.supertypes?.includes('Legendary') :
        condition === 'twoNoncreatureSpellsThisTurn' ? (s.players[source.controller]!.noncreatureSpellsThisTurn ?? 0) < 2 :
        condition === 'twoSpellsThisTurn' ? (s.players[source.controller]!.spellsCastThisTurn ?? 0) < 2 :
        condition === 'attached' ? !source.attachedTo :
        condition === 'equipped' ? !s.turnOrder.some(p => s.players[p]!.battlefield.some(id => s.cards[id]!.attachedTo === c.id && copiableDefinition(s,s.cards[id]!).subtypes?.includes('Equipment'))) : false)) continue;
      layers.push({ source, spec, timestamp: objectTimestamp(source) });
    }
  }
  return layers.sort((a, b) => a.timestamp - b.timestamp);
}

/** A permanent's timestamp (rule 613.7d-e): when it entered the battlefield, or when it last became attached if later. */
export function objectTimestamp(c: CardInstance): number {
  return Math.max(c.enteredTimestamp ?? 0, c.attachedTimestamp ?? 0);
}

/**
 * The timestamp of the latest "loses all abilities" effect on this permanent (Observed Stasis, Flourishing Grapple,
 * Darksteel Mutation), or -Infinity. Abilities that other effects give it are lost too if they're older; newer ones
 * still apply (layer 6 in timestamp order, rules 613.1f and 613.7). Its own printed abilities are always lost.
 */
export function lostAllAbilitiesAt(s: GameState, c: CardInstance): number {
  if (c.zone !== 'battlefield') return -Infinity;
  let at = c.lostAbilities || c.lostAbilitiesTurn === s.turnNumber || c.lostAbilitiesUntilTurnOf ? c.lostAbilitiesTimestamp ?? objectTimestamp(c) : -Infinity;
  // Usually nothing attached to it makes it lose its abilities: skip the full layer look.
  const attached = continuousSources(s).some((src) => !src.phasedOut && (src.id === c.id || src.attachedTo === c.id) && copiableDefinition(s, src).statics?.some((st) => st.losesAllAbilities));
  if (!attached) return at;
  for (const { spec, timestamp } of typeLayerStatics(s, c, copiableDefinition(s, c))) if (spec.losesAllAbilities) at = Math.max(at, timestamp);
  return at;
}

function definitionWithEffects(s: GameState, c: CardInstance): CardDefinition {
  const def = copiableDefinition(s,c);
  if (!def) throw new Error(`Missing card definition "${c.defId}".`);
  if (c.zone !== 'battlefield') return withGrantedWarp(s, c, spellDefinition(def, c.zone === 'stack' && !!c.adventureSpell));
  let out = def;
  const change = () => { if (out === def) out = { ...def }; };
  // Purphoros: "as long as your devotion to red is less than five, Purphoros isn't a creature" (rule 700.5): the mana costs
  // of the permanents as they are (a copy's is what it copies; a transformed, melded or face-down permanent has none).
  if (def.creatureOnlyWithDevotion) {
    const { color, atLeast } = def.creatureOnlyWithDevotion;
    const devotion = Object.values(s.cards).filter((x) => x.zone === 'battlefield' && x.controller === c.controller && !x.phasedOut)
      .reduce((n, x) => n + ((copiableDefinition(s, x)?.manaCost ?? '').match(new RegExp(`\\{[^}]*${color}[^}]*\\}`, 'g'))?.length ?? 0), 0);
    if (devotion < atLeast) { change(); out.types = out.types.filter((t) => t !== 'creature'); }
  }
  // Impending: not a creature while it has a time counter (rule 702.176).
  if (def.alternativeCost?.impending && (c.namedCounters?.time ?? 0) > 0) { change(); out.types = out.types.filter((t) => t !== 'creature'); }
  // "Becomes a 7/7 Beast creature in addition to its other types" (Ride the Shoopuf), Puppet Crafting: their types,
  // colors and base power and toughness apply below with the other type and color effects, in timestamp order.
  const becomes = becomesCreatureEffects(s, c);
  // The abilities an animation gives ("a 2/3 Bird creature with flying") have the effect's timestamp (rule 613.7a): an
  // older "loses all abilities" doesn't remove them, so they're added after that loss (layer 6 in timestamp order).
  let animationAbilities: Animation | undefined;
  if (c.animated) {
    change();
    const gives = c.animated.keywords || c.animated.statics || c.animated.triggers;
    const lost = gives && c.animated.timestamp !== undefined ? lostAllAbilitiesAt(s, c) : -Infinity;
    if (lost > -Infinity && c.animated.timestamp! > lost) animationAbilities = c.animated;
    else addAnimationAbilities(out, c.animated);
  }
  // Station (rule 702.184): an artifact creature at its threshold, and abilities that only work with enough charge counters.
  if (def.station) {
    const charge = c.namedCounters?.charge ?? 0;
    change();
    if (def.station.creatureAt !== undefined && charge >= def.station.creatureAt) out.types = [...new Set([...out.types, 'creature' as const])];
    if (out.statics?.some((st) => (st.stationLevel ?? 0) > charge)) out.statics = out.statics.filter((st) => (st.stationLevel ?? 0) <= charge);
  }
  // "As long as this has N or more counters on it" (Gavel of the Righteous).
  if (out.statics?.some((st) => st.ifSourceCountersAtLeast !== undefined)) {
    const n = (c.counters ?? 0) + Object.values(c.namedCounters ?? {}).reduce((a, k) => a + (k ?? 0), 0);
    change();
    out.statics = out.statics!.filter((st) => st.ifSourceCountersAtLeast === undefined || n >= st.ifSourceCountersAtLeast);
  }
  // Xu-Ifit: "It ... has no abilities."
  if (c.lostAbilities || c.lostAbilitiesTurn === s.turnNumber || c.lostAbilitiesUntilTurnOf) {
    change();
    const kept: CardDefinition = { id: out.id, name: out.name, types: out.types };
    for (const key of ['supertypes', 'subtypes', 'manaCost', 'colors', 'colorIdentity', 'power', 'toughness', 'printing', 'token'] as const) {
      if (out[key] !== undefined) (kept as unknown as Record<string, unknown>)[key] = out[key];
    }
    out = kept;
  }
  // Ultima, Origin of Oblivion: "For as long as that land has a blight counter on it, it loses all land types and abilities and has '{T}: Add {C}.'"
  if ((c.namedCounters?.blight ?? 0) > 0 && out.types.includes('land')) {
    change();
    out.subtypes = (out.subtypes ?? []).filter((t) => !LAND_SUBTYPES.has(t));
    for (const key of ['triggers', 'activated', 'statics', 'keywords', 'manaAbility', 'entersTapped', 'entersTappedUnless', 'landcycling', 'cycling', 'adventure'] as const) delete (out as Partial<CardDefinition>)[key];
    out.produces = ['C'];
  }
  // Layers 4, 5 and 7b in timestamp order (rule 613.7): type and color statics, "becomes a creature" effects, crewing,
  // and subtypes it gained "in addition to its other types", each with its own effect's timestamp.
  const layers: TypeEffect[] = typeLayerStatics(s, c, def);
  const own: TypeEffect[] = becomes.map((b) => ({ becomes: b, timestamp: b.timestamp }));
  if (c.crewed) own.push({ addTypes: ['artifact', 'creature'], timestamp: c.crewedTimestamp ?? objectTimestamp(c) });
  for (const t of new Set([...(c.addedSubtypes ?? []), ...(c.turnSubtypes ?? [])])) own.push({ addSubtypes: [t], timestamp: c.subtypeTimestamps?.[t] ?? objectTimestamp(c) });
  // Eluge: "It's an Island in addition to its other types for as long as it has a flood counter on it."
  for (const w of c.subtypesWhileCounter ?? []) if ((c.namedCounters?.[w.counter] ?? 0) > 0) own.push({ addSubtypes: [w.subtype], timestamp: w.timestamp });
  if (own.length) {
    layers.push(...own);
    layers.sort((a, b) => a.timestamp - b.timestamp);
  }
  // Layer 4, card types first: whether it's a creature changes what "is a Dragon" does to it, so creature-type effects
  // depend on type-changing ones and apply after them whatever the timestamps (dependency, rule 613.8a).
  let typesSet = false;
  for (const { source, spec, becomes: b, addTypes } of layers) {
    if (addTypes || b) { change(); out.types = [...new Set([...out.types, ...(addTypes ?? ['creature' as const])])]; continue; }
    if (!source || !spec) continue;
    if (spec.noncreatureIfGraveyardBelow !== undefined && s.players[source.controller]!.graveyard.length < spec.noncreatureIfGraveyardBelow) {
      change(); out.types = out.types.filter((t) => t !== 'creature'); typesSet = true;
    }
    // Darksteel Mutation: "is an Insect artifact creature ... and it loses all other card types and creature types".
    if (spec.setCardTypes) { change(); out.types = [...spec.setCardTypes]; typesSet = true; }
  }
  // Then subtypes, in timestamp order.
  for (const { spec, becomes: b, addSubtypes } of layers) {
    if (addSubtypes) { change(); out.subtypes = [...new Set([...(out.subtypes ?? []), ...addSubtypes])]; continue; }
    if (b) {
      change();
      out.subtypes = [...new Set([...(b.replaceCreatureTypes ? (out.subtypes ?? []).filter((t) => !CREATURE_SUBTYPES.has(t)) : (out.subtypes ?? [])), ...(b.subtypes ?? [])])];
      // Its creature types are replaced: no longer every creature type from changeling.
      if (b.replaceCreatureTypes) out.everyCreatureType = false;
      continue;
    }
    if (!spec) continue;
    if (spec.setCreatureTypes && out.types.includes('creature')) { change(); out.subtypes = [...(out.subtypes ?? []).filter((t) => !CREATURE_SUBTYPES.has(t)), ...spec.setCreatureTypes]; out.everyCreatureType = false; }
    if (spec.addSubtypes) { change(); out.subtypes = [...new Set([...(out.subtypes ?? []), ...spec.addSubtypes])]; }
  }
  // An object keeps only the subtypes of the card types it still has (rule 205.3d): a Vehicle stays a Vehicle.
  if (typesSet) out.subtypes = (out.subtypes ?? []).filter((t) => subtypeFits(t, out.types));
  // Colors (layer 5), base power and toughness (layer 7b) and losing all abilities (layer 6), in timestamp order.
  for (const { spec, becomes: b } of layers) {
    if (b) {
      change();
      out.power = b.power;
      out.toughness = b.toughness;
      if (b.colors) out.colors = [...b.colors];
      continue;
    }
    if (!spec) continue;
    if (spec.setColors) { change(); out.colors = [...spec.setColors]; }
    // Layer 6 (rule 613.1f): only its name, types, mana cost, colors and power/toughness remain.
    if (spec.losesAllAbilities) {
      change();
      const kept: CardDefinition = { id: out.id, name: out.name, types: out.types };
      for (const key of ['supertypes', 'subtypes', 'manaCost', 'colors', 'colorIdentity', 'power', 'toughness', 'printing', 'token', 'enchant'] as const) {
        if (out[key] !== undefined) (kept as unknown as Record<string, unknown>)[key] = out[key];
      }
      // Changeling made it every creature type in layer 4, before it lost the ability in layer 6 (rule 613.1).
      if (isEveryCreatureType(out)) kept.everyCreatureType = true;
      out = kept;
    }
  }
  if (animationAbilities) { change(); addAnimationAbilities(out, animationAbilities); }
  // Ygra, Eater of All: "Other creatures are Food artifacts in addition to their other types and have '{2}, {T},
  // Sacrifice this permanent: You gain 3 life.'" It applies to what is a creature after the type effects above
  // (dependency, rule 613.8), and before Ragost's, which looks at artifacts. Each Ygra's ability is in layer 6, in
  // timestamp order: an older Ygra's is lost to "loses all abilities" (rule 613.7).
  if (out.types.includes('creature')) {
    const ygras = continuousSources(s).filter((src) => src.id !== c.id && !src.phasedOut && copiableDefinition(s, src).statics?.some((st) => st.otherCreaturesAreFoodArtifacts));
    if (ygras.length) {
      change();
      out.types = [...new Set([...out.types, 'artifact' as const])];
      out.subtypes = [...new Set([...(out.subtypes ?? []), 'Food'])];
      const lost = lostAllAbilitiesAt(s, c);
      for (const src of ygras) if (objectTimestamp(src) >= lost) out.activated = [...(out.activated ?? []), { cost: { mana: '{2}', tap: true, sacrificeThis: true }, effects: [{ effect: 'GainLife', amount: 3, target: 'You' }] }];
    }
  }
  // Ragost: "Artifacts you control are Foods in addition to their other types and have '{2}, {T}, Sacrifice this
  // artifact: You gain 3 life.'" Which permanents are artifacts depends on the type effects above (Darksteel Mutation
  // makes a creature one), so this applies after them whatever the timestamps (dependency, rule 613.8). The ability
  // it gives is in layer 6, in timestamp order: an older Ragost's is lost to "loses all abilities" (rule 613.7).
  if (out.types.includes('artifact')) {
    const ragost = continuousSources(s).filter((src) => src.controller === c.controller && !src.phasedOut && copiableDefinition(s, src).statics?.some((st) => st.artifactsAreFoods));
    if (ragost.length) {
      change();
      out.subtypes = [...new Set([...(out.subtypes ?? []), 'Food'])];
      const lost = lostAllAbilitiesAt(s, c);
      if (ragost.some((src) => objectTimestamp(src) >= lost)) out.activated = [...(out.activated ?? []), { cost: { mana: '{2}', tap: true, sacrificeThis: true }, effects: [{ effect: 'GainLife', amount: 3, target: 'You' }] }];
    }
  }
  return out;
}

/** One type, color or base power and toughness effect on a permanent (layers 4, 5 and 7b), with its timestamp. */
type TypeEffect = { timestamp: number; source?: CardInstance; spec?: StaticSpec; becomes?: BecomesCreature; addTypes?: CardType[]; addSubtypes?: string[] };

/**
 * Changeling (rule 702.73a): "This object is every creature type", in every zone (rule 604.3). An effect that later sets
 * its creature types overrides it, and losing its abilities doesn't (`everyCreatureType`). Only creatures and kindred
 * objects have creature types (rules 205.3d and 308).
 */
export function isEveryCreatureType(d: CardDefinition): boolean {
  return (d.everyCreatureType ?? !!d.keywords?.includes('Changeling')) && (d.types.includes('creature') || d.types.includes('kindred'));
}

/** A definition's subtypes: its own, plus every creature type for a changeling. */
export function definitionSubtypes(d: CardDefinition): string[] {
  return isEveryCreatureType(d) ? [...new Set([...(d.subtypes ?? []), ...CREATURE_SUBTYPES])] : [...(d.subtypes ?? [])];
}

/** Whether a definition has this subtype, counting changeling's "every creature type". */
export function definitionHasSubtype(d: CardDefinition, subtype: string): boolean {
  return !!d.subtypes?.includes(subtype) || (CREATURE_SUBTYPES.has(subtype) && isEveryCreatureType(d));
}

/** Whether a subtype belongs to one of these card types (rule 205.3d: an object can't have a subtype of a type it doesn't have). */
function subtypeFits(subtype: string, types: readonly CardType[]): boolean {
  if (CREATURE_SUBTYPES.has(subtype)) return types.includes('creature') || types.includes('kindred');
  if (ARTIFACT_SUBTYPES.has(subtype)) return types.includes('artifact');
  if (ENCHANTMENT_SUBTYPES.has(subtype)) return types.includes('enchantment');
  if (LAND_SUBTYPES.has(subtype)) return types.includes('land');
  return true;
}

/** A "becomes a creature" effect on a permanent: an animation (BecomeCreature) or Puppet Crafting's Aura. */
interface BecomesCreature {
  timestamp: number;
  power: number;
  toughness: number;
  subtypes?: string[];
  colors?: Color[];
  replaceCreatureTypes?: boolean;
}

/**
 * The "becomes a creature" effects on this permanent, each with its timestamp: the animation's own (rule 613.7a) and
 * an Aura's (Puppet Crafting: "Enchanted permanent is a Construct creature with base power and toughness 5/5").
 */
function becomesCreatureEffects(s: GameState, c: CardInstance): BecomesCreature[] {
  const out: BecomesCreature[] = [];
  for (const aura of continuousSources(s)) {
    if (aura.attachedTo !== c.id || aura.phasedOut) continue;
    for (const st of copiableDefinition(s, aura).statics ?? []) if (st.enchantedBecomesCreature) out.push({ timestamp: objectTimestamp(aura), ...st.enchantedBecomesCreature });
  }
  const a = c.animated;
  if (a) out.push({ timestamp: a.timestamp ?? objectTimestamp(c), power: a.power, toughness: a.toughness, ...(a.subtypes ? { subtypes: a.subtypes } : {}), ...(a.colors ? { colors: a.colors } : {}), ...(a.replaceCreatureTypes ? { replaceCreatureTypes: true } : {}) });
  return out;
}

/**
 * Layer 7b: the timestamp of the "becomes a creature" effect whose base power and toughness the permanent's definition
 * has (the latest one), or -1. A static or other effect that sets base power and toughness wins only if it's newer.
 */
export function becomesCreatureTimestamp(s: GameState, c: CardInstance): number {
  if (c.zone !== 'battlefield') return -1;
  return becomesCreatureEffects(s, c).reduce((at, b) => Math.max(at, b.timestamp), -1);
}

/** The keywords, static and triggered abilities a "becomes a creature" effect gives (`out` is already a copy). */
function addAnimationAbilities(out: CardDefinition, a: Animation): void {
  if (a.keywords) out.keywords = [...new Set([...(out.keywords ?? []), ...a.keywords])];
  if (a.statics) out.statics = [...(out.statics ?? []), ...a.statics];
  if (a.triggers) out.triggers = [...(out.triggers ?? []), ...a.triggers];
}

/**
 * The timestamp of the effect a static ability makes (rule 613.7a): its object's timestamp, or that of the effect that
 * gave the object the ability if later (Restless Spire's "during your turn, this creature has first strike").
 */
export function staticTimestamp(source: CardInstance, spec: StaticSpec): number {
  const at = objectTimestamp(source);
  return source.animated?.timestamp !== undefined && source.animated.statics?.includes(spec) ? Math.max(at, source.animated.timestamp) : at;
}

/** Tannuk, Steadfast Second: "Artifact cards and red creature cards in your hand have warp {2}{R}" (kept while the spell is on the stack). */
function withGrantedWarp(s: GameState, c: CardInstance, def: CardDefinition): CardDefinition {
  if ((c.zone !== 'hand' && c.zone !== 'stack') || def.alternativeCost || def.types.includes('land')) return def;
  const red = def.colors ? def.colors.includes('R') : /\{[^}]*R[^}]*\}/.test(def.manaCost ?? '');
  if (!def.types.includes('artifact') && !(def.types.includes('creature') && red)) return def;
  for (const pid of s.turnOrder) {
    for (const id of s.players[pid]!.battlefield) {
      const p = s.cards[id]!;
      if (p.controller !== c.owner || p.phasedOut) continue;
      const mana = s.cardDefs[p.defId]?.statics?.find((st) => st.grantWarpInHand)?.grantWarpInHand;
      if (mana) return { ...def, alternativeCost: { label: 'Warp', mana, warp: true } };
    }
  }
  return def;
}
