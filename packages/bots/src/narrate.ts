import {currentDefinition} from '@nexus/engine';
// Turns engine events into readable lines for terminal output. Pass events
// already filtered for the viewer, so hidden cards stay hidden.

import type {
  ActivatedSpec,
  Amount,
  CardDefinition,
  EffectSpec,
  GameEvent,
  GiftKind,
  GameState,
  ObjectFilter,
  Target,
  TriggerSpec,
} from '@nexus/engine';

const TARGET_TEXT: Record<EffectSpec['target'], string> = {
  TargetSpellPermanentOrGraveyardCard: 'target spell, nonland permanent, or card in a graveyard',
  AnyTarget: 'any target',
  EachOpponent: 'each opponent',
  EachOpponentCreature: 'each creature your opponents control',
  EachCreatureYouControl: 'each creature you control',
  EachPlayer: 'each player',
  OpponentCreature: 'target creature an opponent controls',
  TargetCreature: 'target creature',
  TargetOpponent: 'target opponent',
  TargetPlayer: 'target player',
  TargetPermanent: 'target permanent',
  TargetCardInGraveyard: 'target card in a graveyard',
  PreviousTarget: 'it',
  PreviousTargetController: "that permanent's controller",
  DefendingPlayer: 'the defending player',
  CreatedTokens: 'the token',
  This: 'this card',
  ThisCardFromBattlefield: 'this card',
  AllPermanents: 'all permanents',
  TriggeringObject: 'that creature',
  TriggeringObjects: 'those creatures',
  TriggeringCard: 'that card',
  ActivePlayer: 'that player',
  EachPlayerWhoChose: 'each player who did',
  EachOpponentWhoChose: 'each opponent who did',
  EachOpponentWhoDidNotChoose: "each opponent who didn't",
  EachOpponentWhoLostLifeThisTurn: 'each opponent who lost life this turn',
  EachOtherOpponent: 'each other opponent',
  RandomOpponent: 'an opponent chosen at random',
  TargetAbility: 'target activated or triggered ability',
  TargetSpellOrAbility: 'target activated ability, triggered ability, or spell',
  TargetCardExiledWithSource: 'target card exiled with this',
  TargetExiledCardWithWarp: 'target exiled card with warp',
  TargetCardExiledThisWay: 'target card exiled this way',
  TargetSpell: 'target spell',
  EquippedCreature: 'equipped creature',
  SubjectController: 'that player',
  AllGraveyardCards: 'all cards in all graveyards',
  ConvokedCreatures: 'each creature that convoked this spell',
  ChosenCards: 'the chosen permanents',
  CreaturesPreviousTargetControls: 'each creature that player controls',
  You: 'you',
};

const COUNT_TEXT: Record<string, string> = {
  // Season of Loss and Season of Gathering.
  CreaturesYouControlDiedThisTurn: 'creatures that died under your control this turn',
  GreatestPowerAmongYourCreatures: 'the greatest power among creatures you control',
  OpponentsDamagedBySourceOrDragonThisTurn: 'opponents dealt combat damage by this creature or a Dragon this turn',
  EquipmentYouControl: 'Equipment you control',
  CreaturesYouControl: 'creatures you control',
  EquippedCreaturesYouControl: 'equipped creatures you control',
  NoncreatureNonlandCardsInYourGraveyard: 'noncreature, nonland cards in your graveyard',
  PermanentCardsInYourGraveyard: 'permanent cards in your graveyard',
  CreaturesDiedThisTurn: 'creatures that died this turn',
  CreaturesOnBattlefield: 'creatures on the battlefield',
  EquippedAttackingCreaturesYouControl: 'equipped attacking creatures you control',
  CreaturesYouControlWithCounters: 'creatures you control with +1/+1 counters on them',
  CreatureCardsInYourGraveyard: 'creature cards in your graveyard',
  ArtificersYouControlAndInYourGraveyard: 'Artificers you control and Artificer cards in your graveyard',
  CountersAmongCreaturesYouControl: 'counters among creatures you control',
  PlayersWhoLostLifeThisTurn: 'players who lost life this turn',
  OpponentsWhoLostLifeThisTurn: 'opponents who lost life this turn',
  CreaturesExiledUnderOpponentsControlThisTurn: "creatures exiled under your opponents' control this turn",
  SoulCountersOnThis: 'soul counters on this',
  ArtifactsYouControl: 'artifacts you control',
  GreatestManaValueAmongYourArtifacts: 'the greatest mana value among artifacts you control',
  GreatestManaValueAmongYourOtherArtifacts: 'the greatest mana value among other artifacts you control',
  YourLifeTotal: 'your life total',
  CardsYouOwnInExile: 'the number of cards you own in exile',
  DifferentlyNamedLandsYouControl: 'the number of differently named lands you control',
  OtherCreaturesAndArtifactsYouControl: 'the number of other creatures and artifacts you control',
  CreatureCardsYouOwnInExileAndGraveyard: 'creature cards you own in exile and in your graveyard',
  AurasYouControl: 'Auras you control',
  LifeGainedThisTurn: 'the amount of life you gained this turn',
  CardsInYourGraveyard: 'cards in your graveyard',
  OpponentsWithOneOrFewerCardsInHand: 'opponents who have one or fewer cards in hand',
  BlightCountersOnThis: 'blight counters on this creature',
  GreatestManaValueInYourGraveyard: 'the greatest mana value among cards in your graveyard',
};

/** "a +1/+1 counter", "2 shield counters". */
function countersText(n: string | number, kind: string = '+1/+1'): string {
  return String(n) === '1' ? `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} counter` : `${n} ${kind} counters`;
}

function amountText(a: Amount | undefined): string {
  if (a === undefined) return '0';
  if (typeof a === 'number') return String(a);
  if ('of' in a) {
    if (a.of === 'previousTargetPower' || a.of === 'subjectPower') return 'its power';
    if (a.of === 'sourceCounterKinds') return 'the number of kinds of counters on this creature';
    if (a.of === 'sourceCounters') return `the number of ${a.counter ?? '+1/+1'} counters on this`;
    if (a.of === 'sourcePower') return "this creature's power";
    if (a.of === 'subjectCounters' || a.of === 'lifeLostInEvent' || a.of === 'damageDealt') return 'that many';
    if (a.of === 'landsToGraveyardThisWay') return 'a card for each land card put into a graveyard this way';
    // Wick, the Whorled Mind; Susur Secundi: "equal to the sacrificed creature's power".
    if (a.of === 'sacrificedPower') return "the sacrificed creature's power";
    if (a.of === 'chosenCardTypes') return 'the number of card types among the discarded cards';
    // Hugs, Grisly Guardian: "exile the top X cards of your library".
    if (a.of === 'x') return 'X';
    return 'the number of permanents destroyed this way';
  }
  // Valley Rotcaller: "X, where X is the number of other Squirrels, Bats, Lizards, and Rats you control".
  if ('matching' in a) return `X (${a.times && a.times !== 1 ? `${a.times} times ` : ''}the number of ${a.matching.other ? 'other ' : ''}${subjectText(a.matching, 'permanent', true)})`;
  const times = a.times && a.times !== 1 ? `${a.times === 2 ? 'twice' : `${a.times} times`} ` : '';
  const what = a.count.map((k) => COUNT_TEXT[k] ?? k).join(' plus ');
  // "X (the greatest mana value among cards in your graveyard)" (Hapatra), else "X (the number of ...)".
  return `X (${times}${what.startsWith('the ') ? what : `the number of ${what}`})`;
}

/** What a target slot asks for ("target Equipment you control"). */
export function targetDescription(e: EffectSpec): string {
  return targetText(e);
}

const SLOT_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Artifact subtypes a "dies" trigger can be about: "whenever a Food is put into a graveyard from the battlefield" (Ygra). */
const NONCREATURE_SUBTYPES = new Set(['Food', 'Treasure', 'Clue', 'Blood', 'Map', 'Gold', 'Junk', 'Powerstone', 'Incubator', 'Equipment', 'Vehicle']);

/**
 * How to read one effect in a list: `slots` "up to one" slots of one group read as one
 * ("up to three target creature cards"; Scout for Survivors), and `each` makes a
 * follow-up on the previous targets read "each of them" (Seasoned Cryomancer's stun counters).
 */
interface Reading { slots?: number; each?: boolean; /** A later slot of the same target group ("up to one other target creature", rule 115.3). */ other?: boolean }

function targetText(e: EffectSpec, read: Reading = {}): string {
  if (e.target === 'PreviousTarget' && read.each) return 'each of them';
  if (e.target === 'AllPermanents' && e.filter?.subtypes?.length === 1 && Object.keys(e.filter).every((k) => k === 'subtypes' || k === 'controller')) return `all ${e.filter.subtypes[0]}s${e.filter.controller === 'You' ? ' you control' : ''}`;
  // Valley Floodcaller: "Birds, Frogs, Otters, and Rats you control".
  if (e.target === 'AllPermanents' && e.filter?.subtypes && e.filter.subtypes.length > 1 && Object.keys(e.filter).every((k) => ['types', 'subtypes', 'controller'].includes(k)) && (e.filter.types ?? ['creature']).join() === 'creature') {
    return `all ${listText(e.filter.subtypes.map(pluralType), 'and')}${e.filter.controller === 'You' ? ' you control' : ''}`;
  }
  // Finneas, Ace Archer: "each other creature you control that's a token or a Rabbit".
  const tokenOr = e.filter?.anyOf?.length === 2 && e.filter.anyOf[0]!.token === true && Object.keys(e.filter.anyOf[0]!).length === 1 && e.filter.anyOf[1]!.subtypes?.length === 1 ? e.filter.anyOf[1]!.subtypes[0] : undefined;
  if (e.target === 'AllPermanents' && tokenOr && (e.filter!.types ?? ['creature']).join() === 'creature') return `each ${e.filter!.other ? 'other ' : ''}creature${e.filter!.controller === 'You' ? ' you control' : ''} that's a token or ${aOrAn(tokenOr)}`;
  if (e.target === 'AllPermanents' && e.filter) return `${e.filter.other ? 'other' : 'all'} ${subjectText({ ...e.filter, other: undefined }, 'permanent', true)}`;
  // "Any number of target Equipment" (Armory Automaton, Deepglow Skate, Perpetual Timepiece);
  // "up to that many target ..." (Loamcrafter Faun, Seasoned Cryomancer); "up to three target ..." (Scout for Survivors).
  const slots = read.slots ?? 1;
  const many = e.repeatSlots !== undefined ? 'up to that many' : slots > 1 ? `${e.upTo ? 'up to ' : ''}${SLOT_WORDS[slots] ?? slots}` : e.anyNumberOfTargets ? 'any number of' : undefined;
  const lead = many ? `${many} ` : e.upTo ? 'up to one ' : '';
  // "with total mana value 6 or less" (Phoenix, Warden of Fire; Scout for Survivors).
  const total = e.groupManaValueAtMost !== undefined ? ` with total mana value ${e.groupManaValueAtMost} or less` : '';
  if (e.target === 'TargetPermanent' && e.filter) return `${lead}${e.filter.other ? (lead ? 'other ' : 'another ') : ''}target ${subjectText(e.filter, 'permanent', !!many)}${total}`;
  // "Target creature spell" (Long River's Pull).
  if (e.target === 'TargetSpell' && e.filter?.types?.length && !e.filter.controller) return `target ${subjectText(e.filter, 'spell')} spell`;
  if (e.target === 'TargetSpellOrAbility' && e.filter) return `target activated ability, triggered ability, or ${subjectText(e.filter, 'spell')}`;
  if (e.target === 'TargetCardInGraveyard' && e.filter) {
    const cards = subjectText({ ...e.filter, controller: undefined }, 'card', !!many, true);
    return `${lead}${e.filter.notSubject ? 'another ' : ''}target ${cards}${total} from ${e.filter.controller === 'You' ? 'your' : 'a'} graveyard`;
  }
  // Run Away Together: "two target creatures controlled by different players".
  if (many && e.target === 'TargetCreature') return `${many} target creatures${total}${e.groupOwnersDiffer ? ' controlled by different players' : ''}`;
  // "Target creature with flying" (Pawpatch Formation, Sureshot Sower, Konstrari Charm).
  if (e.target === 'TargetCreature' && e.filter?.withKeywords?.length) return `${lead}target creature with ${keywordText(e.filter.withKeywords)}`;
  if (e.target === 'TargetCreature' && e.filter?.controller === 'You' && Object.keys(e.filter).length === 1) return `${lead}target creature you control`;
  // Clement, the Worrywort: "up to one target creature you control with lesser mana value".
  if (e.target === 'TargetCreature' && e.filter?.manaValueLessThanSubject && Object.keys(e.filter).every((k) => ['controller', 'manaValueLessThanSubject'].includes(k))) return `${lead}target creature${e.filter.controller === 'You' ? ' you control' : ''} with lesser mana value`;
  // Season of the Bold: "up to one target creature"; Mabel's Mettle: "up to one other target creature".
  if (e.target === 'TargetCreature' && !e.filter && (lead || read.other)) return `${lead}${read.other ? 'other ' : ''}target creature`;
  // "Target creature you control without flying" (Pileated Provisioner, Salvation Swan).
  if (e.target === 'TargetCreature' && e.filter && Object.keys(e.filter).every((k) => ['controller', 'withoutKeywords', 'withKeywords', 'other', 'attacking', 'powerAtMost', 'nonSubtypes', 'commander'].includes(k))) return `${lead}${e.filter.other || read.other ? (lead ? 'other ' : 'another ') : ''}target ${subjectText(e.filter, 'creature')}`;
  return TARGET_TEXT[e.target];
}

/** A token's name from its id: "bird-token-blc" reads "bird", "elemental-5-5-token-eoc" reads "elemental 5/5". */
function tokenWord(id: string | undefined): string {
  return (id ?? '').replace(/-token(-[a-z0-9]+)?$/, '').replace(/-(\d+)-(\d+)$/, ' $1/$2').replace(/-/g, ' ');
}

/** Gift conditions on one effect (Kitnap: "If the gift wasn't promised, put three stun counters on it"). */
/** "An opponent controls more lands than you" for the counts of opponents ahead of you. */
const OPPONENT_HAS_MORE: Record<string, string> = {
  OpponentsWithMoreLands: 'controls more lands',
  OpponentsWithMoreCreatures: 'controls more creatures',
  OpponentsWithMoreLife: 'has more life',
  OpponentsWithMoreCardsInHand: 'has more cards in hand',
};
const ORDINALS: Record<number, string> = { 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth' };
const aOrAn = (text: string) => `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`;
/** "Bird, Frog, Otter, or Rat"; "Birds and Frogs". */
const listText = (items: readonly string[], joiner: 'and' | 'or') => (items.length > 2 ? `${items.slice(0, -1).join(', ')}, ${joiner} ${items.at(-1)}` : items.join(` ${joiner} `));
/** A kind of card in a hand: "nonland card", "artifact card", "artifact or creature card", "nonland permanent card". */
function handCardText(f: ObjectFilter | undefined): string {
  const text = f ? subjectText(f, 'card') : 'card';
  return text.endsWith('card') ? text : `${text} card`;
}
/** "instant or sorcery" for a filter of those two types (in `anyOf` or `types`), else what the filter names. */
function spellKind(f: ObjectFilter | undefined): string {
  // Harnesser of Storms: "a noncreature or Otter spell".
  const kinds = f?.anyOf?.map((x) => [...(x.nonTypes ?? []).map((k) => `non${k}`), ...(x.subtypes ?? []), ...(x.types ?? [])].join(' ')).filter(Boolean) ?? f?.types ?? [];
  return kinds.length ? kinds.join(' or ') : '';
}
/** A creature type's plural ("Mice"). */
const pluralType = (t: string) => (t === 'Mouse' ? 'Mice' : t === 'Elf' ? 'Elves' : t === 'Wolf' ? 'Wolves' : /(s|x|ch|sh)$/.test(t) ? `${t}es` : `${t}s`);
/** A filter named by what it is: "Rabbit", "token", "Rabbit you control", else the usual "X permanent". */
function kindText(f: ObjectFilter, plural = false): string {
  const keys = Object.keys(f);
  if (f.subtypes?.length === 1 && keys.every((k) => ['subtypes', 'controller'].includes(k))) return `${plural ? pluralType(f.subtypes[0]!) : f.subtypes[0]}${f.controller === 'You' ? ' you control' : ''}`;
  return subjectText(f, 'permanent', plural);
}

function conditioned(e: EffectSpec, text: string): string {
  if (e.if === 'giftPromised') return `if the gift was promised, ${text}`;
  if (e.if === 'giftNotPromised') return `if the gift wasn't promised, ${text}`;
  // "You may discard a card. If you do, draw a card" (Whiskerquill Scribe); a reflexive trigger says "when you do" itself.
  if (e.ifChose === 'any' && e.effect !== 'ReflexiveTrigger') return `if you do, ${text}`;
  // Mistbreath Elder: "Otherwise, you may return this creature to its owner's hand."
  if (e.ifChose === 'none') return `otherwise, ${text}`;
  // Cache Grab: "If you control a Squirrel or returned a Squirrel card to your hand this way".
  if (e.ifControlOrChoseSubtype) return `if you control a ${e.ifControlOrChoseSubtype} or returned a ${e.ifControlOrChoseSubtype} card to your hand this way, ${text}`;
  // Beza, the Bounding Spring: "if an opponent controls more lands than you", and so on.
  const more = e.ifCount && e.ifCount.atLeast === 1 && !e.ifCount.not ? OPPONENT_HAS_MORE[e.ifCount.count] : undefined;
  if (more) return `if an opponent ${more} than you, ${text}`;
  // Driftgloom Coyote: "If that creature had power 2 or less".
  if (e.ifPreviousTargetPowerAtMost !== undefined && e.orIfYouControl) {
    const f = e.orIfYouControl.filter;
    const { other: another, ...rest } = f;
    const other = another ? `another ${kindText(rest)}` : aOrAn(kindText(f));
    return `if that creature's power is ${e.ifPreviousTargetPowerAtMost} or less or if you control ${other}, ${text}`;
  }
  if (e.ifPreviousTargetPowerAtMost !== undefined) return `if that creature had power ${e.ifPreviousTargetPowerAtMost} or less, ${text}`;
  // Tannuk, Harvestrite Host: "If this is the second time this ability has resolved this turn".
  if (e.ifNthResolutionThisTurn !== undefined) return `if this is the ${ORDINALS[e.ifNthResolutionThisTurn] ?? `${e.ifNthResolutionThisTurn}th`} time this ability has resolved this turn, ${text}`;
  // Rabbit Response, Sonar Strike: "If you control a Rabbit".
  if (e.ifYouControl && (e.ifYouControl.atLeast ?? 1) === 1) return `if you control ${aOrAn(kindText(e.ifYouControl.filter))}, ${text}`;
  // Azure Beastbinder: "If it's a creature"; Splash Portal: "If that creature is a Bird, Frog, Otter, or Rat".
  // Finneas, Ace Archer: "Then if creatures you control have total power 10 or greater, draw a card."
  if (e.ifCount?.count === 'TotalPowerOfCreaturesYouControl' && !e.ifCount.not) return `if creatures you control have total power ${e.ifCount.atLeast} or greater, ${text}`;
  const is = e.ifPreviousTargetIs;
  // Dreamdew Entrancer: "If you control that creature, draw two cards."
  if (is?.controller === 'You' && Object.keys(is).length === 1) return `if you control that creature, ${text}`;
  if (is?.token === true && Object.keys(is).length === 1) return `if that creature is a token, ${text}`;
  if (is?.types?.length === 1 && Object.keys(is).length === 1) return `if it's ${aOrAn(is.types[0]!)}, ${text}`;
  if (is?.subtypes?.length && Object.keys(is).length === 1) return `if that creature is ${aOrAn(listText(is.subtypes, 'or'))}, ${text}`;
  // Otterball Antics, Antiquities on the Loose.
  if (e.if === 'notCastFromHand') return `if this spell was cast from anywhere other than your hand, ${text}`;
  // Ruthless Negotiation, Sevinne's Reclamation: "If this spell was cast from a graveyard".
  if (e.if === 'castFromGraveyard') return `if this spell was cast from a graveyard, ${text}`;
  // Wick, the Whorled Mind: "if you don't control a Snail".
  if (e.ifYouControlNone) return `if you don't control ${aOrAn(kindText(e.ifYouControlNone))}, ${text}`;
  // Thought-Stalker Warlock: "If they lost life this turn, ... Otherwise, ...".
  if (e.ifPreviousTargetLostLifeThisTurn === false) return `otherwise, ${text}`;
  return text;
}

/** The texts of a list of effects, reading repeated "up to one" slots of one group together. */
function effectTexts(effects: readonly EffectSpec[]): string[] {
  const out: string[] = [];
  let several = false;
  const groups = new Set<string>();
  for (let i = 0; i < effects.length; i++) {
    const e = effects[i]!;
    let n = 1;
    if ((e.upTo || e.groupOwnersDiffer) && e.group) while (i + n < effects.length && JSON.stringify(effects[i + n]) === JSON.stringify(e)) n++;
    // Valley Floodcaller, Mutinous Massacre: "... get +1/+1 until end of turn. Untap them."
    const prev = effects[i - 1];
    if (e.effect === 'Untap' && e.target === 'AllPermanents' && prev?.target === 'AllPermanents' && JSON.stringify(prev.filter) === JSON.stringify(e.filter)) {
      out.push(conditioned(e, 'untap them'));
      continue;
    }
    if (e.perAnyTarget && e.target === 'PreviousTarget') {
      out.push(conditioned(e, effectText(e, { each: several })));
      continue;
    }
    // Hunter's Talent, Polliwallop: "target creature you control deals damage equal to (twice) its power to target creature you don't control".
    const bite = effects[i + 1];
    if (e.effect === 'ChooseTarget' && bite?.effect === 'DealDamage' && bite.damageSource === 'PreviousTarget' && typeof bite.amount === 'object' && 'of' in bite.amount && bite.amount.of === 'previousTargetPower') {
      const times = bite.amount.times ?? 1;
      out.push(`${targetText(e)} deals damage equal to ${times === 2 ? 'twice its power' : times === 1 ? 'its power' : `${times} times its power`} to ${targetText(bite)}`);
      i++;
      continue;
    }
    // Fury, Magma Opus, Inferno Titan: the target slots of one group, then the damage divided among them.
    if (e.effect === 'ChooseTarget' && e.group && (e.target === 'AnyTarget' || e.target === 'TargetCreature')) {
      let k = 0;
      while (effects[i + k]?.effect === 'ChooseTarget' && effects[i + k]!.group === e.group && effects[i + k]!.target === e.target) k++;
      const divide = effects[i + k];
      if (k > 1 && divide?.effect === 'DivideDamage' && divide.amongTargets && !divide.divideCounters && (!divide.amongGroup || divide.amongGroup === e.group)) {
        const among = e.upTo || k > 3 ? 'any number of' : k === 2 ? 'one or two' : 'one, two, or three';
        out.push(conditioned(divide, `deal ${amountText(divide.amount)} damage divided as you choose among ${among} ${e.target === 'AnyTarget' ? 'targets' : 'target creatures'}`));
        i += k;
        continue;
      }
    }
    // Blacksmith's Talent: "attach target Equipment you control to up to one target creature you control".
    const nextEffect = effects[i + 1];
    if (e.effect === 'ChooseTarget' && nextEffect?.effect === 'Attach' && nextEffect.attachPreviousTarget) {
      out.push(`attach ${targetText(e).replace(/^target (\w+) permanent/, 'target $1')} to ${targetText(nextEffect)}`);
      i++;
      continue;
    }
    // Reptilian Recruiter: "choose target creature. If ..., gain control of that creature until end of turn, untap it,
    // and it gains haste until end of turn": one condition for the run of effects that share it.
    if (e.ifPreviousTargetPowerAtMost !== undefined && e.orIfYouControl) {
      const key = (x: EffectSpec) => JSON.stringify([x.ifPreviousTargetPowerAtMost, x.orIfYouControl]);
      let k = 1;
      while (effects[i + k] && key(effects[i + k]!) === key(e)) k++;
      const bare = (x: EffectSpec) => effectText({ ...x, ifPreviousTargetPowerAtMost: undefined, orIfYouControl: undefined });
      const text = conditioned(e, listText(effects.slice(i, i + k).map(bare), 'and'));
      if (prev?.effect === 'ChooseTarget' && out.length) out[out.length - 1] = `${out[out.length - 1]}. ${capitalize(text)}`;
      else out.push(text);
      i += k - 1;
      continue;
    }
    // Flamecache Gecko: "add {B}{R}" (one effect per color).
    if (e.effect === 'AddMana' && e.manaType && typeof e.amount === 'number' && e.target === 'You' && !e.manaUntilEndOfTurn) {
      let k = 1;
      let mana = `{${e.manaType}}`.repeat(e.amount);
      for (let f = effects[i + k]; f?.effect === 'AddMana' && f.manaType && typeof f.amount === 'number' && f.target === 'You' && !f.manaUntilEndOfTurn && Object.keys(f).length === Object.keys(e).length; f = effects[i + ++k]) mana += `{${f.manaType}}`.repeat(f.amount);
      if (k > 1) {
        out.push(conditioned(e, `add ${mana}`));
        i += k - 1;
        continue;
      }
    }
    const text = conditioned(e, effectText(e, { slots: n, other: !!e.group && groups.has(e.group) }));
    // "... Otherwise, they discard a card" (Thought-Stalker Warlock) ends the sentence before it.
    if (text.startsWith('otherwise, ') && out.length) out[out.length - 1] = `${out[out.length - 1]}. Otherwise, ${text.slice('otherwise, '.length)}`;
    else out.push(text);
    if (e.group) groups.add(e.group);
    several = n > 1 || !!e.anyNumberOfTargets || e.repeatSlots !== undefined;
    i += n - 1;
  }
  return out;
}

function effectText(e: EffectSpec, read: Reading = {}): string {
  if (e.effect === 'DistributeCounters') return 'Move any number of +1/+1 counters from this creature onto other creatures';
  // Wick, the Whorled Mind: "put a +1/+1 counter on a Snail you control".
  if (e.effect === 'ChooseCounterRecipients' && e.exactly === 1 && e.amount === 1 && e.filter) return `put a +1/+1 counter on ${aOrAn(kindText(e.filter))}`;
  if (e.effect === 'ChooseCounterRecipients') return `Put a +1/+1 counter on each of up to ${typeof e.amount === 'number' ? e.amount : 'the chosen number of'} matching permanents you choose`;
  if (e.effect === 'ChooseGraveyardCards') return 'Each opponent chooses a different creature card from your graveyard';
  if (e.effect === 'ReturnChosenToBattlefield') return 'Return the chosen cards to the battlefield under your control';
  if (e.effect === 'PutIntoLibrary') return "Its owner puts it on the top or bottom of their library";
  if (e.effect === 'OfferDrawOrMillDamage') return 'Target opponent may let you draw three cards; otherwise mill three and deal their total mana value in damage to that player';
  const who = targetText(e, read);
  const you = who === 'you';
  const several = (read.slots ?? 1) > 1 || !!e.anyNumberOfTargets || e.repeatSlots !== undefined;
  const n = amountText(e.amount);
  const plural = (word: string) => (n === '1' ? aOrAn(word) : `${n} ${word}s`);
  switch (e.effect) {
    case 'BecomeMonarch': return `${who} become${you ? '' : 's'} the monarch`;
    case 'ExileUntilOpponentMonarch': return `exile ${who} until an opponent becomes the monarch`;
    case 'ChooseFate': return 'An opponent chooses an exiled card for the bottom of your library; return the other tapped';
    case 'DealDamage':
      if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'stillExiledThisWay') return `deal ${e.amount.times ?? 1} damage to ${who} for each of those cards that are still exiled`;
      // Sunspine Lynx: "it deals damage to each player equal to the number of nonbasic lands that player controls".
      if (e.perPlayerMatching) return `deal damage to ${who} equal to the number of ${subjectText(e.perPlayerMatching, 'permanent', true)} that player controls`;
      return `deal ${n} damage to ${who}`;
    case 'Destroy':
      if (e.ofChosenCardType) return 'destroy all permanents of the chosen type';
      // Putrefy: "It can't be regenerated."
      if (e.noRegenerate) return `destroy ${who}. ${several || e.target === 'AllPermanents' ? 'They' : 'It'} can't be regenerated`;
      return `destroy ${who}`;
    case 'Exile':
      // Ennis, Salvation Swan: "Return it to the battlefield under its owner's control with a flying counter on it at the beginning of the next end step".
      if (e.returnAtNextEndStep) return `exile ${who}; return ${several ? 'them' : 'it'} to the battlefield under ${several ? 'their' : 'its'} owner's control${e.returnCounters ? ` with ${countersText(e.returnCounters, e.returnCounter)} on ${several ? 'each of them' : 'it'}` : ''} at the beginning of the next end step`;
      return `exile ${who}${e.sameNameTokens ? ' and all tokens that player controls with the same name' : ''}`;
    case 'ExileGraveyard':
      return e.target === 'EachPlayer' ? 'exile all graveyards' : `exile ${who === 'you' ? 'your' : `${who}'s`} graveyard`;
    case 'LoseAllAbilities':
      return `${who} loses all abilities until ${e.untilYourNextTurn ? 'your next turn' : 'end of turn'}`;
    case 'ChooseKeyword':
      return `choose ${(e.keywords ?? []).join(', ')}`;
    case 'CounterUnlessDiscard':
      return 'counter that spell or ability unless its controller discards a card';
    case 'GiveGift':
      return 'the opponent the gift was promised to gets it';
    case 'GainHexproofThisTurn':
      return `${you ? 'you gain' : `${who} gains`} hexproof until end of turn`;
    case 'LoseLifeUnlessSacrificeOrDiscard':
      {
        // Rottenmouth Viper: "Then for each blight counter on it, each opponent loses 4 life unless ...".
        const per = e.repeat !== undefined && typeof e.repeat === 'object' && 'count' in e.repeat ? PER_COUNT_TEXT[e.repeat.count[0]!] : undefined;
        return `${per ? `for each ${per}, ` : ''}${who} loses ${n} life unless they sacrifice a nonland permanent of their choice or discard a card`;
      }
    case 'CounterUnlessPaysWard': {
      const w = e.ward ?? {};
      const pays = w.discardRandom ? 'discards a card at random' : `pays ${w.generic ? `{${w.generic}}` : w.lifeEqualsPower ? 'life equal to its power' : `${w.life ?? 0} life`}`;
      return `ward: counter that spell or ability unless its controller ${pays}`;
    }
    case 'ExileTopMayCastElseDamage':
      return `exile the top card of your library; you may cast it, or ${e.amount ?? 2} damage to each opponent`;
    case 'ExileAllButBottomOfOpponentsLibraries':
      return "exile all but the bottom card of each opponent's library";
    case 'ExileToCastCopyWithBudget':
      return `exile ${who}; you may cast copies with total mana value ${e.amount ?? 6} or less without paying their mana costs`;
    case 'GrantLandManaWhileSourceExiled':
      return `${who} gains "{T}: Add {C}{C}" until this card is cast from exile; you may cast it from exile`;
    case 'CounterUnlessSacrifice': {
      // Ygra: "Ward—Sacrifice a Food"; Emrakul: "Ward—Sacrifice three permanents".
      const count = typeof e.amount === 'number' ? e.amount : 3;
      const what = e.filter ? subjectText(e.filter, 'permanent', count > 1).replace(/^(\w+) permanent(s?)$/, '$1$2') : `permanent${count > 1 ? 's' : ''}`;
      return `counter that spell or ability unless its controller sacrifices ${count === 1 ? (/^[aeiou]/i.test(what) ? 'an' : 'a') : SLOT_WORDS[count] ?? count} ${what}`;
    }
    case 'JaceLoyaltyAnyTime':
      return "until end of turn, you may activate your Jaces' loyalty abilities any time you could cast an instant";
    case 'GrantFlashback':
      return `${who} gains flashback until end of turn`;
    case 'SacrificeGreatestManaValue':
      return `${who} sacrifices a creature or planeswalker with the greatest mana value among those they control`;
    case 'ExileGreatestManaValue':
      return `${who} exiles a creature or planeswalker with the greatest mana value among those they control`;
    case 'ExileToCastAnyManaThisTurn':
      return `exile ${who}; you may cast it this turn, spending mana as though it were mana of any type, and exile it instead of putting it into a graveyard`;
    case 'ExileOwnersMayPlay':
      return `exile ${who} and the top card of your library; for each, its owner may play it until the end of their next turn`;
    case 'ExileTargetToCast':
      return `exile ${who}; you may cast it ${e.playUntil === 'endOfYourNextTurn' ? 'until the end of your next turn' : 'this turn'}`;
    case 'PutDiscardedLandOntoBattlefield':
      return 'put up to one land card discarded this way onto the battlefield tapped under your control';
    case 'RevealTopLoseLifeRepeat':
      return 'reveal the top card of your library and put it into your hand, losing life equal to its mana value; repeat as many times as you like';
    case 'LivingEnd':
      return 'each player exiles all creature cards from their graveyard, sacrifices all creatures they control, then puts the exiled cards onto the battlefield';
    case 'CantLoseThisTurn':
      return "you can't lose the game this turn and your opponents can't win it; damage can't reduce your life below 1";
    case 'ReturnSpellToHand':
      return `return ${who} to its owner's hand`;
    case 'MiracleCast':
      return `you may cast it for its miracle cost ${e.castCost ?? ''}`.trimEnd();
    case 'CastFromGraveyardFree':
      return `you may cast ${who} without paying its mana cost; if it would be put into your graveyard, exile it instead`;
    case 'DamageCantBePreventedThisTurn':
      return "damage can't be prevented this turn";
    case 'SkipTurns':
      return `${who} skips their next turns (one per coin that came up heads)`;
    case 'RevealFromOutsideGame':
      return 'reveal two cards with different names from your sideboard; an opponent chooses one to put into your hand';
    case 'SacrificeGreatestPower':
      return `${who} sacrifices a creature with the greatest power among creatures they control`;
    case 'Discard':
      if (e.wholeHand) return `${who} may discard their hand`;
      if (e.entireHand) return `${you ? 'discard your' : `${who} discards their`} hand`;
      // Shoreline Looter: "Then discard a card unless there are seven or more cards in your graveyard."
      if (e.ifYourGraveyard?.below !== undefined && you) return `then discard ${plural('card')} unless there are ${SLOT_WORDS[e.ifYourGraveyard.below] ?? e.ifYourGraveyard.below} or more cards in your graveyard`;
      // Cruelclaw's Heist: "reveals their hand. You choose a nonland card from it. Exile that card."
      if (e.chooser === 'You' && e.exileChosen) return `${who} reveals their hand; you choose a ${e.filter ? subjectText(e.filter, 'card') : 'card'} from it and exile it${e.castWhileExiled ? '; you may cast it while it stays exiled, spending mana as though it were mana of any type' : ''}`;
      // Ruthless Negotiation: "Target opponent exiles a card from their hand."
      if (e.exileInstead) return `${you ? 'exile' : `${who} exiles`} ${plural('card')} from ${you ? 'your' : 'their'} hand`;
      // Thirst for Knowledge, Bandit's Talent: "discards two cards unless they discard a nonland card".
      if (e.orOneMatching) return `${you ? 'discard' : `${who} discards`} ${plural('card')} unless ${you ? 'you discard' : 'they discard'} ${aOrAn(handCardText(e.orOneMatching))}`;
      // Thought-Stalker Warlock: "choose target opponent. If they lost life this turn, they reveal their hand, ... Otherwise, they discard a card."
      if (e.chooser === 'You' && e.ifPreviousTargetLostLifeThisTurn === true) return `choose ${who}. If they lost life this turn, they reveal their hand, you choose ${aOrAn(handCardText(e.filter))} from it, and they discard that card`;
      if (e.ifPreviousTargetLostLifeThisTurn === false && e.target === 'PreviousTarget') return `they discard ${plural('card')}`;
      // Render Speechless: "reveals their hand, you choose a nonland card from it, and they discard that card".
      if (e.chooser === 'You') return `${who} reveals their hand, you choose ${aOrAn(handCardText(e.filter))} from it, and they discard that card`;
      // "You may discard a card" (Whiskerquill Scribe); "discard up to two cards".
      if (e.optional && (e.amount ?? 1) === 1 && !e.anyNumber) return `${you ? 'you' : who} may discard a card`;
      return `${you ? 'discard' : `${who} discards`} ${e.anyNumber ? `any number of ${e.filter ? subjectText(e.filter, 'card', true, true) : 'cards'}` : (e.optional ? 'up to ' : '') + plural('card')}`;
    case 'Sacrifice': {
      // Scavenger's Talent: "you may sacrifice three other nonland permanents".
      const count = e.exactly ?? (typeof e.amount === 'number' ? e.amount : 1);
      const what = `${e.filter?.other ? 'other ' : ''}${subjectText({ ...e.filter, controller: undefined }, 'permanent', count > 1)}`;
      const one = count > 1 ? `${SLOT_WORDS[count] ?? count} ${what}` : e.filter?.other ? `another ${what.replace(/^other /, '')}` : aOrAn(what);
      // Early Winter: "Target opponent exiles an enchantment they control."
      if (e.exileInstead) return `${you ? 'exile' : `${who} exiles`} ${one} ${you ? 'you' : 'they'} control`;
      // Plaguecrafter: "Each player who can't discards a card."
      return `${you ? (e.optional ? 'you may sacrifice' : 'sacrifice') : `${who} ${e.optional ? 'may sacrifice' : 'sacrifices'}`} ${one}${e.orDiscard ? ". Each player who can't discards a card" : ''}`;
    }
    case 'ExileUntilManaValueCastFree':
      return `exile cards from the top of your library until their total mana value is ${n} or more; cast any of the spells free`;
    case 'SpellEntersWithCounters':
      return `that creature enters with ${n} more +1/+1 counters`;
    case 'AllowCastFreeThisTurnThenBottom':
      return `you may cast ${who} this turn without paying its mana cost`;
    case 'ExileSubjectToPlay':
      return `exile that card (you choose one if there are several); you may ${e.castOnly ? 'cast' : 'play'} it this turn`;
    case 'ShuffleChosenFromGraveyard':
      return 'shuffle any number of cards from your graveyard into your library';
    case 'ExiledCardOwnersCreateSizedToken':
      return "the exiled card's owner creates an X/X token";
    case 'ReturnLinkedExiledCard':
      return "return the exiled card to its owner's graveyard";
    case 'BecomeCopyOfSubjectCardUntilEndOfTurn':
      return 'you may have it become a copy of one of those cards until end of turn';
    case 'Vote':
      return `each player votes for ${(e.voteOptions ?? []).join(' or ')}`;
    case 'GainClassLevel':
      return `it becomes level ${n}`;
    case 'ExileRandomFromYourGraveyardToPlay':
      return 'exile a card from your graveyard at random; you may play it this turn';
    case 'EachPlayerExilesFromGraveyard':
      return 'each player exiles a card from their graveyard';
    case 'ClearEcho':
      return 'pay its echo';
    case 'PutSubjectCounters':
      return `put its counters on ${who}`;
    case 'MoveCounters':
      return `move a counter onto ${who}`;
    case 'ChooseTarget':
      return `choose ${who}`;
    case 'AttachEquipmentTo':
      return `attach the Equipment to ${who}`;
    case 'PutFromHand':
      return `${you ? 'you may put' : `${who} may put`} a ${subjectText({ ...e.filter, controller: undefined }, 'card')}${e.alsoFromGraveyard && !subjectText({ ...e.filter, controller: undefined }, 'card').endsWith('card') ? ' card' : ''} from your hand${e.alsoFromGraveyard ? ' or graveyard' : ''} onto the battlefield${e.alsoFromGraveyard && e.entersTapped ? ' tapped' : ''}${e.counters ? ` with ${countersText(e.counters, e.counter)} on it` : ''}`;
    case 'KeepAndSacrificeRest': {
      const kept = e.onePerType ? `one ${e.onePerType.join(', one ')}` : `${n} ${subjectText({ ...e.filter, controller: undefined }, 'permanent', true)}`;
      return `${who} keeps ${kept} and sacrifices the rest`;
    }
    case 'ShuffleIntoLibrary':
      return e.anyNumberOfTargets ? `shuffle ${who} into your library` : `the owner of ${who} shuffles it into their library`;
    case 'ShuffleIntoLibraryReveal':
      return `the owner of ${who} shuffles it into their library, then reveals the top card; if it's a permanent card, they put it onto the battlefield`;
    case 'DrawCards':
      // "Draw cards equal to the number of stash counters on this" (Hoarder's Overflow).
      if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'sourceCounters') return `${you ? 'draw' : `${who} draws`} cards equal to ${amountText(e.amount)}`;
      // "Draw cards equal to the greatest power among creatures you control", "draw a card for each creature that died under your control this turn".
      if (typeof e.amount === 'object' && 'count' in e.amount && e.amount.count.length === 1 && !e.amount.times && !e.amount.per && !e.amount.plus) {
        const what = COUNT_TEXT[e.amount.count[0]!] ?? e.amount.count[0]!;
        // Bandit's Talent: "draw an additional card for each opponent who has one or fewer cards in hand".
        const each = PER_COUNT_TEXT[e.amount.count[0]!];
        if (each) return `${you ? 'draw' : `${who} draws`} a card for each ${each}`;
        if (what.startsWith('the ')) return `${you ? 'draw' : `${who} draws`} cards equal to ${what}`;
        if (what.startsWith('creatures that died')) return `${you ? 'draw' : `${who} draws`} a card for each creature that died${what.slice('creatures that died'.length)}`;
      }
      return `${you ? 'draw' : `${who} draws`} ${plural('card')}`;
    case 'ControlPlayerNextTurn':
      return `you control ${who} during their next turn`;
    case 'SetLifeHalfStarting':
      return `${you ? 'your' : `${who}'s`} life total becomes half the starting life total, rounded up`;
    case 'GainLife':
      if (you && typeof e.amount === 'object' && 'matching' in e.amount && Object.keys(e.amount).length === 1) return `you gain 1 life for each ${kindText(e.amount.matching)}`;
      return `${you ? 'you gain' : `${who} gains`} ${n} life`;
    case 'LoseLife':
      if (e.lifeLostThisTurn) return `${who} loses life equal to the life they lost this turn`;
      return `${you ? 'you lose' : `${who} loses`} ${n} life`;
    case 'Tap':
      return `tap ${who}`;
    case 'Goad':
      return `goad ${who}`;
    case 'TapOrUntap':
      return `tap or untap ${who}`;
    case 'ReturnToHand':
      // Season of Weaving: "Return each nonland, nontoken permanent to its owner's hand."
      if (who.startsWith('all ')) return `return each ${who.slice(4).replace(/permanents\b/, 'permanent')} to its owner's hand`;
      return `return ${who} to ${e.target === 'This' || (e.target === 'TargetCardInGraveyard' && e.filter?.controller === 'You') ? 'your hand' : several ? "their owners' hands" : "its owner's hand"}`;
    case 'ReboundCast':
      return 'you may cast this card from exile without paying its mana cost (rebound)';
    case 'ParadigmCast':
      return 'you may cast a copy of this card from exile without paying its mana cost (paradigm)';
    case 'EndStepLeave':
      if (e.leaveCards) return 'exile the myriad tokens';
      return e.endStepAction === 'sacrifice' ? 'sacrifice it' : e.endStepAction === 'hand' ? "return it to its owner's hand" : 'exile it';
    case 'AddCounters':
      // "Put a +1/+1 counter on each other creature you control."
      if (e.target === 'AllPermanents' && who.startsWith('other ')) return effectText({ ...e, filter: { ...e.filter, other: undefined } }, read).replace(/ on all (\S+?)s\b/, ' on each other $1');
      if (e.monstrosity) return `monstrosity ${n}`;
      if (e.ifSourceHasNoCounters) return `adapt ${n}`;
      if (e.onOneOfGroup) return `put ${countersText(n, e.counter)} on one of them`;
      // Breena, Season of Gathering: "put a +1/+1 counter on a creature you control" (chosen, not targeted).
      if (e.chooseOne && e.filter) return `put ${countersText(n, e.counter)} on a ${subjectText(e.filter, 'permanent')}`;
      if (e.orCounters) return `put your choice of ${countersText(n, e.counter)} or ${countersText(e.orCounters.amount, e.orCounters.counter)} on ${who}`;
      // Honored Dreyleader: "put a +1/+1 counter on it for each other Squirrel and/or Food you control".
      if (typeof e.amount === 'object' && 'matching' in e.amount && !e.amount.times) return `${e.optional ? 'you may ' : ''}put ${countersText(1, e.counter)} on ${who} for each ${e.amount.matching.other ? 'other ' : ''}${subjectText(e.amount.matching, 'permanent')}`;
      return `${e.optional ? 'you may ' : ''}put ${countersText(n, e.counter)} on ${who}${e.thenDouble ? ', then double the +1/+1 counters on it' : ''}${e.subtypeWhileCounter ? `. It's ${aOrAn(e.subtypeWhileCounter)} in addition to its other types for as long as it has ${countersText(1, e.counter)} on it` : ''}`;
    case 'PutLastCounters':
      return `put ${e.countersOf ? "that permanent's" : "this card's"} counters on ${who}`;
    case 'RevealUntil': {
      const what = subjectText({ ...e.filter, controller: undefined }, 'card');
      if (e.untilCount !== undefined) return `reveal cards from the top of your library until you reveal ${amountText(e.untilCount)} ${what}s; put them onto the battlefield, then shuffle${e.goadForever ? '; they\'re goaded for the rest of the game' : ''}${e.giveToDifferentOpponents ? '; choose a different opponent for each, who gains control of it' : ''}`;
      const where = e.toBattlefield || e.fromMovedPermanentController || e.entersTapped || e.fromTargetPlayer ? 'onto the battlefield' : 'into your hand';
      const card = subjectText({ ...e.filter, controller: undefined }, 'card', false, true);
      return `reveal cards from the top of ${e.fromMovedPermanentController ? "that creature's controller's" : 'your'} library until you reveal a ${card}; put it ${where}${e.entersTapped ? ' tapped' : ''} and the rest on the bottom${e.restAnyOrder ? ' in any order' : ' in a random order'}`;
    }
    case 'Explore':
      return `${who} explores`;
    case 'ReturnGreatestManaValue':
      return `${who} returns a creature with the greatest mana value they control to its owner's hand`;
    case 'PreventDamageToYouThisTurn':
      return 'prevent all damage that would be dealt to you this turn';
    case 'ChooseAndDestroy':
      return `for each of ${who}, destroy a ${subjectText({ ...e.filter, controller: undefined }, 'permanent')} of your choice they control`;
    case 'Counter':
      return `counter ${who}`;
    case 'AttackTaxUntilYourNextTurn':
      return `until your next turn, creatures can't attack you unless their controller pays {${n}} for each`;
    case 'AdditionalCombat':
      return `there is an additional combat phase after this phase${e.onlyFirstCombat ? " if it's the first combat phase of your turn" : ''}`;
    case 'GainControl':
      return e.giveTo === 'SubjectController' ? `that player gains control of ${who}` : `gain control of ${who}${e.untilEndOfTurn ? ' until end of turn' : e.whileYouControlSource ? ' for as long as you control this creature' : e.whileCounter ? ` for as long as it has ${countersText(1, e.whileCounter)} on it` : ''}`;
    case 'LoseGame':
      return `${you ? 'you lose' : `${who} loses`} the game`;
    case 'NextCreatureEntersWithCounters':
      return `your next creature spell this turn enters with ${plural('additional +1/+1 counter')}`;
    case 'AllowPlayExiledThisWay':
      return 'you may play the exiled card this turn';
    case 'PutFromHandOnTop':
      return `put ${plural('card')} from your hand on ${e.toBottom ? 'the bottom' : 'top'} of your library`;
    case 'ShuffleGraveyardIntoLibrary':
      return 'shuffle cards from your graveyard into your library';
    case 'SubjectEntersWithCounters':
      return `that creature enters with ${plural('additional +1/+1 counter')}`;
    case 'Stagger':
      return `until your next turn, damage to ${who} and their permanents is doubled`;
    case 'ShuffleLibrary':
      return `${you ? 'shuffle your' : `${who} shuffles their`} library`;
    case 'DrawUnlessPays':
      return `draw ${plural('card')} unless that player pays {${e.payGeneric ?? 1}}`;
    case 'RevealTopLandOrDraw':
      // Coiling Oracle: "If it's a land card, put it onto the battlefield. Otherwise, put that card into your hand."
      if (e.orToHand) return "reveal the top card of your library; if it's a land card, put it onto the battlefield, otherwise put that card into your hand";
      return 'reveal the top card of your library; if it\'s a land card, put it onto the battlefield tapped, otherwise draw a card';
    case 'CounterUnlessPays':
      // Dazzling Denial: "If you control a Bird, counter that spell unless its controller pays {4} instead."
      return `counter ${who} unless its controller pays ${/^\d+$/.test(n) ? `{${n}}` : n}${e.amountIfYouControl ? `. If you control ${aOrAn(kindText(e.amountIfYouControl.filter))}, counter that spell unless its controller pays {${e.amountIfYouControl.amount}} instead` : ''}`;
    case 'RemoveCounters':
      return `remove ${plural(`${e.counter ?? '+1/+1'} counter`)} from ${who}`;
    case 'BecomeCreature': {
      const many = e.target === 'AllPermanents' || !!e.anyNumberOfTargets;
      return `${who} ${many ? 'become' : 'becomes a'} ${e.becomes?.power}/${e.becomes?.toughness} creature${many ? 's' : ''}${e.becomes?.untilEndOfTurn ? ' until end of turn' : ''}${e.sacrificeAtEndStep ? `; sacrifice ${many ? 'them' : 'it'} at the beginning of the next end step` : ''}`;
    }
    case 'DoubleCounters':
      return `double the number of each kind of counter on ${who}`;
    case 'BecomeCopy':
      return `this becomes a copy of ${who}`;
    case 'CopySpell':
      // Kitsa, Rootha: "Copy target instant or sorcery spell you control. You may choose new targets for the copy."
      if (e.target === 'TargetSpell') return `copy target ${spellKind(e.filter)} spell${e.filter?.controller === 'You' ? ' you control' : ''}. You may choose new targets for the copy`;
      return 'copy that spell';
    case 'WinGame':
      return `${you ? 'you win' : `${who} wins`} the game`;
    case 'AttachLastEquipment':
      return `attach an Equipment that was attached to this to ${who}`;
    case 'AttachOneOfPut':
      return `you may attach one of the Equipment put onto the battlefield this way to a ${e.filter?.subtypes?.[0] ?? 'creature'} you control`;
    case 'CreateToken':
      // Nested Shambler: "create X tapped 1/1 green Squirrel creature tokens, where X is this creature's power".
      if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'sourcePower') return `create X ${e.entersTapped ? 'tapped ' : ''}${tokenWord(e.token)} tokens, where X is this creature's power`;
      return `create ${plural(`${e.entersTapped ? 'tapped ' : ''}${tokenWord(e.token)} token`)}${e.attackingChosenDefender ? " that's tapped and attacking" : ''}`;
    case 'CreateTokenCopy':
      // Offspring: "create a 1/1 token copy of it".
      // Season of Weaving: "Choose an artifact or creature you control. Create a token that's a copy of it."
      if (e.chooseOnResolution && e.filter) return `choose ${/^[aeiou]/.test(subjectText(e.filter, 'permanent')) ? 'an' : 'a'} ${subjectText(e.filter, 'permanent')} and create a token that's a copy of it`;
      if (typeof e.amount === 'object' && 'of' in e.amount && e.amount.of === 'x') return `create X tokens that are copies of ${who}`;
      // Kindred Charge: "For each creature you control of the chosen type, create a token that's a copy of that creature."
      if (e.ofChosenCreatureType && e.filter) return `for each ${subjectText(e.filter, 'permanent').replace(/( you control)$/, '$1 of the chosen type')}, create a token that's a copy of that ${e.filter.types?.length === 1 ? e.filter.types[0] : 'permanent'}${e.exileAtEndStep ? '. Exile those tokens at the beginning of the next end step' : ''}`;
      return `create a token that's a copy of ${who}${e.copyBasePT ? `, except it's ${e.copyBasePT[0]}/${e.copyBasePT[1]}` : ''}${e.exileAtEndStep ? '. Exile that token at the beginning of the next end step' : ''}`;
    case 'Myriad':
      return `for each opponent other than the defending player, you may create a token copy of ${who}, tapped and attacking that player or a planeswalker they control`;
    case 'SetBasePT':
      if (e.powerFromAmount) return `${who}'s base power becomes ${n} until end of turn`;
      // Azure Beastbinder: "it also has base power and toughness 2/2 until your next turn".
      if (e.target === 'PreviousTarget') return `it has base power and toughness ${e.power}/${e.toughness} until ${e.untilYourNextTurn ? 'your next turn' : 'end of turn'}`;
      return `set the base power and toughness of ${who}${e.filter?.modified ? ' that are modified' : ''} to ${e.power}/${e.toughness} until ${e.untilYourNextTurn ? 'your next turn' : 'end of turn'}`;
    case 'ModifyPT': {
      const sign = (v: number | undefined) => `${(v ?? 0) >= 0 ? '+' : ''}${v ?? 0}`;
      // "+X/+0 until end of turn, where X is the greatest mana value among artifacts you control" (Pyreswipe Hawk).
      if (e.powerFromAmount && !e.toughnessFromAmount && typeof e.amount === 'object' && 'count' in e.amount) {
        const x = e.amount.count.map((k) => COUNT_TEXT[k] ?? k).join(' plus ');
        return `${who} ${/^(all|other) /.test(who) ? 'get' : 'gets'} +X/${sign(e.toughness)} until end of turn, where X is ${x.startsWith('the ') ? x : `the number of ${x}`}`;
      }
      // "Gets -X/-X until end of turn, where X is the greatest mana value among cards in your graveyard" (Wick's Patrol).
      if (e.powerFromAmount && e.toughnessFromAmount && typeof e.amount === 'object' && 'count' in e.amount) {
        const x = e.amount.count.map((k) => COUNT_TEXT[k] ?? k).join(' plus ');
        const s = e.subtractAmount ? '-' : '+';
        return `${who} ${/^(all|other) /.test(who) ? 'get' : 'gets'} ${s}X/${s}X until end of turn, where X is ${x.startsWith('the ') ? x : `the number of ${x}`}`;
      }
      if (e.powerFromAmount && typeof e.amount === 'object' && 'matching' in e.amount) {
        return `${who} ${/^(all|other) /.test(who) ? 'get' : 'gets'} +X/${e.toughnessFromAmount ? '+X' : sign(e.toughness)} until end of turn, where X is the number of ${subjectText(e.amount.matching, 'permanent', true)}`;
      }
      // Brambleguard Captain: "+X/+0 until end of turn, where X is this creature's power"; Hemosymbic Mite: "+X/+X".
      if (e.powerFromAmount && typeof e.amount === 'object' && 'of' in e.amount) {
        return `${who} ${/^(all|other) /.test(who) ? 'get' : 'gets'} +X/${e.toughnessFromAmount ? '+X' : sign(e.toughness)} until end of turn, where X is ${n}`;
      }
      // "Creatures you control get +2/+0" (all of them), "each creature gets", "target creature gets".
      return `${who} ${/^(all|other) /.test(who) ? 'get' : 'gets'} ${sign(e.power)}/${sign(e.toughness)} until end of turn`;
    }
    case 'GrantTrigger':
      return `${who} gains "${triggerText(e.trigger!)}" until end of turn`;
    case 'GrantKeywords':
      // Kindred Charge: "Those tokens gain haste" (no duration).
      if (e.indefinitely) return `${e.target === 'CreatedTokens' ? 'those tokens gain' : `${who} ${/^(all|other) /.test(who) ? 'gain' : 'gains'}`} ${listText((e.keywords ?? []).map(keywordName), 'and').toLowerCase()}`;
      return `${who} ${/^(all|other) /.test(who) ? 'gain' : 'gains'} ${listText((e.keywords ?? []).map(keywordName), 'and')} ${e.whileYouControlSource ? 'for as long as you control this' : e.untilYourNextTurn ? 'until your next turn' : 'until end of turn'}`;
    case 'GrantFlags':
      return (e.flags ?? [])
        .map((f) =>
          f === 'cantBeBlocked'
            ? `${who} can't be blocked this turn`
            : f === 'mustBeBlocked'
              ? `${who} must be blocked this turn if able`
              : f === 'cantBlock'
                ? `${who} can't block this turn`
                : f === 'damageBecomesCounters'
                ? `if damage would be dealt to ${who} this turn, prevent it and put that many +1/+1 counters on it`
                : f === 'returnToHandIfDies'
                  ? `when ${who} dies this turn, return it to its owner's hand`
                  : `if ${who} would die this turn, exile it instead`,
        )
        .join(' and ');
    case 'ExileUntilSourceLeaves':
      return `exile ${who} until this leaves the battlefield`;
    case 'ExileTopCardToPlay':
      // Fireglass Mentor: "Exile the top two cards of your library. Choose one of them. Until end of turn, you may play that card."
      if (e.chooseOneToPlay) return `exile the top ${SLOT_WORDS[Number(e.amount ?? 1)] ?? n} cards of your library. Choose one of them. Until end of turn, you may play that card`;
      // "Exile the top card of your library. Until end of turn, you may play that card" (Emberheart Challenger, Urza).
      if (e.thisTurn) return `exile the top ${(e.amount ?? 1) === 1 ? 'card' : `${n} cards`} of your library; until end of turn, you may play ${(e.amount ?? 1) === 1 ? 'it' : 'them'}${e.free ? ' without paying its mana cost' : ''}`;
      if (e.playUntil && typeof e.amount === 'object' && 'matching' in e.amount) {
        return `exile the top X cards of your library, where X is the number of ${subjectText(e.amount.matching, 'permanent', true)}; until ${e.playUntil === 'endOfYourNextTurn' ? 'the end of your next turn' : 'your next end step'}, you may play those cards`;
      }
      if (e.playUntil) return `exile the top ${(e.amount ?? 1) === 1 ? 'card' : `${SLOT_WORDS[Number(e.amount)] ?? n} cards`} of your library; until ${e.playUntil === 'endOfYourNextTurn' ? 'the end of your next turn' : 'your next end step'}, you may play ${(e.amount ?? 1) === 1 ? 'it' : 'them'}`;
      return 'exile the top card of your library; you may play it for as long as you control this';
    case 'AddMana':
      if (e.manaTypes?.length && typeof e.amount === 'object' && 'matching' in e.amount) return `${you ? 'add' : `${who} adds`} ${e.manaTypes.map((m) => `{${m}}`).join(' or ')} for each ${subjectText(e.amount.matching, 'permanent').replace(/^(\w+) permanent( you control)?$/, '$1$2')}`;
      // "Add {R}. Until end of turn, you don't lose this mana as steps and phases end" (Brazen Collector).
      if (e.manaType) {
        const sym = `{${e.manaType}}`;
        const mana = typeof e.amount === 'number' ? sym.repeat(Math.max(1, e.amount)) : e.amount === undefined ? sym : `${sym} equal to ${n}`;
        const keep = e.manaUntilEndOfTurn ? `. Until end of turn, ${you ? "you don't" : `${who} doesn't`} lose this mana as steps and phases end` : '';
        return `${you ? 'add' : `${who} adds`} ${mana}${keep}`;
      }
      return `${you ? 'add' : `${who} adds`} ${n} mana of any color (chosen when this resolves)`;
    case 'CopyCreature': return 'you may have this creature become a copy of ' + who + (e.copyName ? ', except its name is ' + e.copyName : '') + (e.copyUntilEndOfTurn ? ' until end of turn' : '') + (e.copyKeepTrigger ? ', retaining this ability and vigilance' : '') + (e.copyBuffBoth ? '; if you do, both creatures get +2/+0, haste, and must attack this turn if able' : '');
    case 'MillAndGrantOneCast': return who + ' mills ' + n + (e.token ? '; if a land was milled, create one ' + tokenWord(e.token) + ' token' : '') + '; until end of turn, you may cast one spell from those cards';
    case 'Mill':
      // Scavenger's Talent: "target player mills two cards".
      return you || e.target === 'You' ? `mill ${n}` : `${who} mills ${n}`;
    case 'LookAndExileTop': return 'look at the top card of your library; you may exile it face down';
    case 'EnterAttacking':
      return 'put this onto the battlefield tapped and attacking';
    case 'MayAttachEquipmentToThis':
      return 'you may attach an Equipment you control to it';
    case 'RemoveFromCombat':
      return `remove ${who} from combat`;
    case 'PutExiledWithThisOntoBattlefield':
      return 'put a card exiled with it onto the battlefield under your control';
    case 'ReturnDestroyedThisWay':
      return 'return a creature card destroyed this way to the battlefield under your control';
    case 'ExiledWithThisToGraveyard':
      return "put each card exiled with it into its owner's graveyard, and create a token for each";
    case 'ShuffleThisIntoLibrary':
      return "shuffle this card into its owner's library";
    case 'ExileGraveyardsCopyCreature':
      // Its reflexive trigger: "choose up to one target creature card exiled this way".
      if (e.target === 'TargetCardExiledThisWay') return "create a token that's a copy of the target creature card exiled this way, except it's an artifact and it loses all other card types";
      return "exile each opponent's graveyard; when you do, choose up to one target creature card exiled this way and create a token that's a copy of it, except it's an artifact";
    case 'CreateDelayedTrigger':
      // Season of the Bold: "until the end of your next turn, whenever you cast a spell, ...".
      if (e.throughYourNextTurn && e.trigger) return `until the end of your next turn, ${triggerText(e.trigger).replace(/^Whenever/, 'whenever').replace(/\.$/, '')}`;
      // Long River Lurker: "Whenever that creature deals combat damage this turn, you may exile it ...".
      if (e.trigger?.onlyKeptSubject) {
        const text = triggerText(e.trigger).replace(/\.$/, '');
        const at = text.indexOf(', ');
        return `${text.slice(0, at).replace(/^Whenever/, 'whenever')}${e.thisCombat ? ' this combat' : ' this turn'}${text.slice(at)}`;
      }
      if (e.next && e.trigger?.when === 'EndStep') return `at the beginning of your next end step, ${effectTexts(e.trigger.effects).join(' and ')}`;
      return 'until end of turn, a delayed triggered ability';
    case 'ExileAndCopyToCast':
      return `exile ${who}; you may cast a copy of it${e.castCost ? ` by paying ${e.castCost}` : ''}`;
    case 'ExileUntilFound': {
      const found = subjectText({ ...e.filter, controller: undefined }, 'card');
      // The Infamous Cruelclaw: "You may cast that card by discarding a card rather than paying its mana cost."
      const cast = e.castByDiscarding ? 'you may cast that card by discarding a card rather than paying its mana cost' : 'you may cast it without paying its mana cost';
      return you
        ? `exile cards from the top of your library until you exile ${aOrAn(found)}. ${capitalize(cast)}`
        : `${who} exiles cards from the top of their library until they exile a ${found}; ${cast}`;
    }
    case 'ExileRandomFromOpponentGraveyards':
      return "exile a card at random from each opponent's graveyard; you may cast spells among them without paying their mana costs";
    case 'DigForLands':
      return `look at the top ${amountText(e.amount)} cards of your library; you may put one into your hand, then put any lands among them onto the battlefield tapped and the rest into your graveyard`;
    case 'Hideaway':
      return `hideaway ${n}`;
    case 'Regenerate':
      return `regenerate ${who}`;
    case 'ExileNamedToSearch':
      return `you may exile this spell and ${n} cards with the same name from your graveyard. If you do, search your library for a ${subjectText({ ...e.filter, controller: undefined }, 'card')}, put it onto the battlefield, then shuffle`;
    case 'ChooseCreatureType':
      return 'choose a creature type';
    case 'ChooseCardType':
      return `choose ${(e.cardTypes ?? []).join(' or ')}`;
    case 'BecomePrepared':
      return `${who} become${you ? '' : 's'} prepared`;
    case 'Unprepare':
      return `${who} become${you ? '' : 's'} unprepared`;
    case 'EachPlayerMayWheel':
      return `each player may discard their hand and draw ${n} cards`;
    case 'ExtraManaFromSubtype':
      return `until end of turn, whenever you tap a ${e.landSubtype} for mana, add an additional {${e.manaType}}`;
    case 'NextSpellCantBeCountered':
      return "the next spell you cast this turn can't be countered";
    case 'Empower':
      return `empower Jace ${n} (put ${n} loyalty counter${n === '1' ? '' : 's'} on a Jace token you control; if you don't control one, first create a blue Jace planeswalker token with "−1: Surveil 1" and "−3: Draw a card")`;
    case 'CreateEmblem':
      return `you get an emblem with "${emblemText(e.emblemStatic)}"`;
    case 'ProtectSubtypeUnlessPays':
      return `they may pay {${e.payGeneric ?? 0}}. If they don't, creatures they control can't attack ${e.protectSubtype}s you control this turn`;
    case 'Amass':
      return `amass ${e.amassType ? `${e.amassType}s ` : ''}${n}`;
    case 'PutExiledWithThisIntoGraveyard':
      return "put a card exiled with this into its owner's graveyard; if it's a land card, create a Treasure token, otherwise create a 2/2 black Rogue creature token";
    case 'TurnFaceUp':
      return `turn ${who} face up`;
    case 'TurnFaceDown':
      return `turn ${who} face down`;
    case 'Manifest':
      if (e.target === 'PreviousTargetController') return 'its controller manifests the top card of their library';
      return `${e.cloak ? 'cloak' : 'manifest'} the top ${e.amount === 1 || e.amount === undefined ? 'card' : `${amountText(e.amount)} cards`} of your library`;
    case 'TwoPilesOpponentChooses':
      return `exile the top ${amountText(e.amount)} cards of your library in a face-down pile, then the top ${amountText(e.amount)} in a face-up pile; an opponent chooses one of those piles, which goes into your graveyard; you may cast a spell from among the other pile without paying its mana cost, and put the rest into your hand`;
    case 'EachExilesUntilNonlandCastOthers':
      return `each player exiles cards from the top of their library until they exile a nonland card; an opponent chooses a nonland card exiled this way; you may cast up to ${amountText(e.amount)} spells from among the other cards exiled this way without paying their mana costs`;
    case 'ExileThisSuspended':
      return `exile this with ${amountText(e.amount)} time counters on it`;
    case 'RemoveTimeCounter':
      return 'remove a time counter from it';
    case 'CastSuspendedFree':
      return 'you may cast it without paying its mana cost';
    case 'CopySpellForEachOtherCreature':
      return 'that player copies that spell for each other creature they control that the spell could target; each copy targets a different one of those creatures';
    case 'ExileTopAsManyAsYouChoose':
      return `exile the top card of your library as many times as you choose; if their total mana value is ${amountText(e.amount)} or less, you may cast any number of spells from among them without paying their mana costs`;
    case 'CastCopyOfTriggeringCardFree':
      return 'copy the exiled card; you may cast the copy without paying its mana cost';
    case 'LifeForColorlessThisTurn':
      return 'until end of turn, any time you could activate a mana ability, you may pay 1 life; if you do, add {C}';
    case 'DoubleSpellX':
      return 'double the value of X';
    case 'CopyTriggeringAbility':
      return 'copy that ability; you may choose new targets for the copy';
    case 'MoveAllCounters':
      return 'move all counters from the first target onto the second';
    case 'RemoveAllCountersDraw':
      return 'remove all counters from it; draw a card for each counter removed this way';
    case 'CastAsThoughFlashThisTurn':
      return 'you may cast spells this turn as though they had flash';
    case 'RevealTopLandsToBattlefield':
      return `reveal the top ${amountText(e.amount)} cards of your library; put all land cards from among them onto the battlefield tapped and the rest on the bottom in a random order`;
    case 'UntapLandsPutThisWay':
      return 'untap those lands';
    case 'ReturnCreaturesOfChosenParity':
      return "choose odd or even; return each creature with power of the chosen quality to its owner's hand";
    case 'OtherTokensBecomeCopy':
      return 'you may choose a token you control; each other token you control becomes a copy of it';
    case 'LookTopHandBottomExile':
      return 'look at the top three cards of your library; put one into your hand, one on the bottom, and exile one (you may play it this turn)';
    case 'ManifestDread':
      return 'manifest dread (look at the top two cards of your library; manifest one and put the other into your graveyard)';
    case 'ExileFromEachGraveyard':
      return `exile a ${subjectText({ ...e.filter, controller: undefined }, 'card')} from each graveyard`;
    case 'GrantLinkedExileCast':
      return `you may cast a card exiled with this${e.anyManaType ? ', and mana of any type can be spent to cast it' : ''}`;
    case 'PlayLinkedExile': return 'until end of turn, you may play cards exiled with this; spells cast this way cost {' + n + '} less';
    case 'Surveil':
      return `surveil ${n}`;
    case 'Scry':
      return `scry ${n}`;
    case 'Forage':
      return `${e.optional ? 'you may forage' : 'forage'} (exile three cards from your graveyard or sacrifice a Food)`;
    case 'ForageCastFromGraveyard':
      return 'until end of turn, you may cast creature spells from your graveyard by foraging in addition to paying their other costs; a creature cast this way enters with a finality counter on it';
    case 'OpponentsCreaturesLoseHexproof':
      return "until end of turn, creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud";
    case 'SearchLibraryToBattlefield':
      if (e.target === 'PreviousTargetController') {
        return `its controller searches their library for a basic land card and puts it onto the battlefield${e.entersTapped ? ' tapped' : ''}`;
      }
      return `search your library for a ${e.filter?.supertypes?.includes('Basic') ? (e.filter.subtypes?.length === 1 ? `basic ${e.filter.subtypes[0]}` : 'basic land') : (e.filter?.subtypes?.join(' or ') ?? '')} card${e.revealFound ? ', reveal it,' : ''} and put it onto the battlefield${e.entersTapped ? ' tapped' : ''}`;
    case 'AnimateVehicle': return `${e.target === 'This' ? 'this Vehicle becomes' : `${who} becomes`} an artifact creature until end of turn`;
    case 'SacrificeIt': return 'sacrifice it';
    case 'ExtraTurn': return 'take an extra turn after this one';
    case 'PayHalfLifeToCounter': return 'any player may pay half their life, rounded up, to counter this spell';
    case 'SearchLibraryToExileFaceDown': return "search that player's library for a card and exile it face down; you may look at and play it while it stays exiled";
    case 'DivideDamage': return `deal ${n} damage divided as you choose among any number of target creatures`;
    case 'DiscardOrSacrifice': return 'discard a card or sacrifice a permanent';
    case 'Encore': return 'for each opponent, create a token copy of this that attacks that opponent this turn if able; they gain haste; sacrifice them at the next end step';
    case 'PutIntoLibraryNthFromTop': return `put it into its owner's library ${['first', 'second', 'third', 'fourth'][(typeof e.amount === 'number' ? e.amount : 1) - 1] ?? 'third'} from the top`;
    case 'GraveyardToLibraryBottom': return 'put all the cards from their graveyard on the bottom of their library in a random order';
    case 'CantCastSpellsThisTurn': return "they can't cast spells this turn";
    case 'Transform': return `${e.optional ? 'you may ' : ''}transform it`;
    // Lilysplash Mentor, Daydream: "with a +1/+1 counter on it".
    case 'ExileAndReturn': return `exile ${e.target === 'This' || e.target === 'TriggeringObject' ? 'it' : who}, then return it to the battlefield ${e.transformed ? 'transformed ' : ''}under ${e.underYourControl ? 'your' : "its owner's"} control${e.counters ? ` with ${countersText(e.counters, e.counter)} on it` : ''}`;
    case 'Meld': return 'exile it and its meld partner, then meld them';
    case 'EachMatchingDealsDamage': return `each ${subjectText(e.filter ?? {}, 'creature')} deals damage equal to its power to it`;
    case 'RollDie': return `roll a d${typeof e.amount === 'number' ? e.amount : 'X'}`;
    case 'CommanderToHand': return 'put your commander into your hand from the command zone';
    case 'LookAtTopPutMatching': {
      const rest = e.restToGraveyard ? 'the rest into your graveyard' : e.restStayOnTop ? 'the rest stay on top' : `the rest on the bottom in ${e.restAnyOrder ? 'any' : 'a random'} order`;
      const what = e.onePerType ? 'for each card type, a card of that type' : `${e.anyNumber ? 'any number of' : 'one'} ${subjectText(e.filter ?? {}, 'card')}`;
      // Whiskervale Forerunner: "You may put it onto the battlefield if it's your turn. If you don't, put it into your hand."
      const where = e.lookTo === 'battlefield' ? 'onto the battlefield' : e.lookBattlefieldIfYourTurn ? "onto the battlefield if it's your turn or into your hand" : 'into your hand';
      const top = `${e.revealTop ? 'reveal' : 'look at'} the top ${typeof e.amount === 'number' ? e.amount : 'X'} cards of your library`;
      // Portent of Calamity: "For each card type, you may exile a card of that type from among them. Put the rest into your graveyard ..."
      if (e.lookTo === 'exile') {
        const cast = e.castOneFreeIfExiledAtLeast !== undefined ? `; you may cast a spell from among the exiled cards without paying its mana cost if you exiled ${SLOT_WORDS[e.castOneFreeIfExiledAtLeast] ?? e.castOneFreeIfExiledAtLeast} or more cards this way` : '';
        return `${top}; ${e.onePerType ? 'for each card type, you may exile a card of that type from among them' : `you may exile ${what}`}, and put ${rest.replace(/^the rest /, 'the rest ')}${cast}, then put the rest of the exiled cards into your hand`;
      }
      // Atraxa: "For each card type, you may put a card of that type from among the revealed cards into your hand."
      if (e.onePerType) return `${top}; for each card type, you may ${e.revealTaken ? 'reveal and ' : ''}put a card of that type ${where}, and ${rest}`;
      return `${top}; you may ${e.revealTaken ? 'reveal and ' : ''}put ${what} ${where}, and ${rest}`;
    }
    case 'DestroyAttachedEquipment': return 'destroy up to one Equipment attached to that creature';
    case 'ExileTopOfLibrary': return `exile the top ${typeof e.amount === 'number' ? e.amount : 'X'} cards of their library`;
    case 'ExileTopCastOneFree':
      return `exile the top ${n} cards of your library; you may cast a spell from among them without paying its mana cost, then put the rest on the bottom in a random order`;
    case 'AttachSubjectToCreatedToken':
      return 'if that enchantment is an Aura, you may attach it to the token';
    case 'PreventCombatDamageToYouMakeTokens':
      return 'prevent all combat damage that would be dealt to you this turn; for each 1 damage prevented this way, create a token';
    case 'SacrificeAnimatedCreature':
      return "that creature's controller sacrifices it";
    case 'ReturnEnchantedCard':
      return 'return the creature card it enchants to the battlefield under your control, attached to it';
    case 'OpponentsLoseAllCounters':
      return 'each opponent loses all counters';
    case 'ExileAllGraveyards':
      return 'exile all graveyards';
    case 'OwnerPutsOnTopOrBottom':
      // Run Behind, Dire Downdraft: "Target creature's owner puts it on their choice of the top or bottom of their library."
      return `${who === 'target creature' ? "target creature's owner" : 'its owner'} puts it on their choice of the top or bottom of their library`;
    case 'NoMaximumHandSizeForGame':
      return 'you have no maximum hand size for the rest of the game';
    case 'KeenDuel':
      return 'you and target opponent each reveal the top card of your library, each lose life equal to the mana value of the card the other revealed, and each put yours into your hand';
    case 'RevealTopToHandLoseLife': return 'reveal the top card of your library and put it into your hand; you lose life equal to its mana value';
    // Something Worth Saving, Cache Grab: "You may put a permanent card from among them into your hand".
    case 'ReturnFromGraveyardToHand': if (e.filter?.milledThisWay) return `${e.optional ? 'you may put' : 'put'} a ${subjectText({ ...e.filter, milledThisWay: undefined }, 'card').replace(/(?<!\bcard)$/, ' card')} from among the milled cards into your hand`;
      return `return ${e.amount === undefined || e.amount === 1 ? 'a' : e.amount} ${subjectText(e.filter ?? {}, 'card')} from your graveyard to your hand`;
    case 'FlipCoin': return 'flip a coin';
    case 'ReflexiveTrigger':
      return `when you do, ${e.trigger?.effects.length ? effectTexts(e.trigger.effects).join(' and ') : 'return a target creature card from your graveyard'}`;
    case 'ReturnToBattlefield':
      // Chosen as it resolves (Soul of Windgrace): "put a land card from a graveyard onto the battlefield tapped under your control".
      if (e.chooseOnResolution) return `${e.optional ? 'you may put' : 'put'} a ${subjectText(e.filter ?? {}, 'card').replace(/(?<!\bcard)$/, ' card')} from ${e.fromAnyGraveyard ? 'a graveyard' : 'your graveyard'} onto the battlefield${e.entersTapped ? ' tapped' : ''} under your control${e.counters ? ` with ${countersText(e.counters, e.counter)} on it` : ''}`;
      return `return ${who} to the battlefield${e.entersTapped && e.attacking ? ' tapped and attacking' : e.entersTapped ? ' tapped' : ''}${e.attachToReturnedTarget !== undefined ? ' attached to the returned creature if able' : ''}${e.counters ? ` with ${countersText(e.counters, e.counter)} on ${several ? 'each of them' : 'it'}` : ''}`;
    case 'Attach':
      return `attach this to ${who}`;
    case 'AttachAllEquipment':
      return `attach any number of Equipment you control to ${who}`;
    case 'AttachToThis':
      return `attach ${who} to this creature`;
    case 'Untap':
      return `untap ${who}`;
    case 'Proliferate':
      return 'proliferate';
    case 'PutTopCardIfLand': {
      // Explorer's Scope, Fecund Greenshell ("look at"); Summon: Esper Maduin ("reveal ... if it's a permanent card, put it into your hand").
      const kind = e.filter ? subjectText(e.filter, 'card', false, true) : 'land card';
      const where = e.lookTo === 'hand' ? 'into your hand' : `onto the battlefield${e.entersTapped ? ' tapped' : ''}`;
      return `${e.revealTop ? 'reveal' : 'look at'} the top card of your library. If it's ${aOrAn(kind)}, ${e.optional ? 'you may put' : 'put'} it ${where}${e.elseToHand ? '. Otherwise, put it into your hand' : ''}`;
    }
    case 'ReturnFromGraveyardTotalManaValue':
      return `return any number of creature cards with total mana value ${n} or less from your graveyard to the battlefield`;
    case 'AllowCastTargetFromAnyGraveyard':
      return `you may cast ${who} this turn (mana of any type can be spent; exiled afterwards)`;
    case 'SpellToBattlefieldTransformed':
      return 'exile this spell, then put it onto the battlefield transformed with a finality counter';
    case 'CastFreeFromHand':
      return `you may cast a spell with mana value ${n} or less from your hand without paying its mana cost`;
    case 'RemoveLoreFromSagas':
      return 'remove a lore counter from each of any number of Sagas you control; put a +1/+1 counter on this for each';
    case 'GivePoison':
      return `${who} get${you ? '' : 's'} ${n} poison counter${n === '1' ? '' : 's'}`;
    case 'NextCreatureGainsHaste':
      return 'your next creature spell this turn gains haste';
    case 'TripleTriad':
      return 'each player exiles their top card; you may play yours and each with lesser mana value free this turn';
    case 'ExileRandomPermanentCopy':
      return 'exile a permanent card from your graveyard at random and create a tapped token copy of it, again while it is a land';
    case 'MemoriesReturning':
      return 'reveal the top five cards; you and an opponent take turns putting one into your hand and one on the bottom';
    case 'CastExiledOrTreasure':
      return "you may cast it; if you don't, create a Treasure";
    case 'ReturnAllFromGraveyard':
      return `return all ${e.filter && Object.keys(e.filter).length ? subjectText(e.filter, 'card', true, true) : 'matching cards'} from your graveyard to the battlefield${e.entersTapped ? ' tapped' : ''}`;
    case 'AdditionalLandThisTurn':
      return 'you may play an additional land this turn';
    case 'AdditionalEndStep':
      return 'if this is the first end step of the turn, there is an additional end step after this one';
    case 'ExileToCastFree':
      return `exile ${who}; you may cast it without paying its mana cost`;
    case 'LinkPreviousTarget':
      return 'remember that creature';
    case 'ChooseRival':
      return 'choose an opponent';
    case 'ExileTopToPlayFree':
      return `${who} exiles the top ${n} cards; you may play them free this turn`;
    case 'CopyAbility':
      return `copy ${who} ${n === '1' ? 'once' : `${n} times`}`;
    case 'ChangeSingleTarget':
      return `change the target of ${who}`;
    case 'DestroyAtEndStepIfAttacked':
      return 'at the next end step, destroy that creature if it attacked this turn';
    case 'SearchLibraryToExileCastFree':
      return `search your library for ${e.filter ? subjectText(e.filter, 'card') : 'a card'}, exile it, then you may cast it without paying its mana cost`;
    case 'ChooseDrawnPayLifeOrTop':
      return 'choose two cards in your hand drawn this turn; for each, pay 4 life or put it on top of your library';
    case 'DeflectNextDamageFromChosenSource':
      return 'the next time a source of your choice would deal damage to you this turn, prevent it and deal that much damage to its controller';
    case 'SpellsCantBeCounteredThisTurn':
      return "spells you control can't be countered this turn";
    case 'HexproofFromColorsThisTurn':
      return `you and your permanents gain hexproof from ${(e.hexproofColors ?? []).join(' and ')} this turn`;
    case 'MayAttachEquipmentToPreviousTarget':
      return 'you may attach an Equipment you control to that creature';
    case 'ChoosePermanent':
      if (e.choiceThen === 'link') return 'choose a creature';
      if ((e.choiceThen ?? 'bounce') === 'bounce') {
        const plain = !!e.filter && Object.keys(e.filter).every((k) => ['types', 'controller', 'other'].includes(k));
        // Golgari Rot Farm: "return a land you control to its owner's hand".
        const what = e.filter?.self ? 'this creature' : e.filter?.other && plain ? `another ${subjectText({ ...e.filter, other: undefined }, 'permanent')}` : plain && e.filter?.types?.length ? `a ${subjectText(e.filter!, 'permanent')}` : 'a permanent';
        return `${e.optional ? 'you may ' : ''}return ${what} to its owner's hand`;
      }
      return `${e.optional ? 'you may ' : ''}return a permanent to its owner's hand`;
    case 'EndTheTurn':
      return 'end the turn';
    case 'CreateDemonCopy':
      return "create a token that's a copy of that card, except it's a 5/5 black Demon";
    case 'ExileFromYourGraveyard':
      return `exile ${plural('card')} from your graveyard`;
    case 'PreventDamageToYourCreatures':
      return 'prevent all damage that would be dealt to creatures you control this turn';
    case 'AddSubtypes':
      return `${who} becomes ${(e.addSubtypes ?? []).join(' ')} in addition to its other types`;
    case 'SearchLibraryToTop': {
      // Fountainport Bell: "you may search your library for a basic land card, reveal it, then shuffle and put that card on top".
      const what = e.filter && Object.keys(e.filter).length ? subjectText({ ...e.filter, controller: undefined }, 'card', false, true) : 'card';
      if (you) return `${e.optional ? 'you may ' : ''}search your library for ${aOrAn(what)}${e.revealFound ? ', reveal it,' : ''} then shuffle and put that card on top`;
      return `${who} searches their library for ${aOrAn(what)}${e.revealFound ? ', reveals it,' : ''} then shuffles and puts that card on top`;
    }
    case 'SearchLibraryToGraveyard':
      return `search your library for an ${e.filter?.types?.join(' or ') ?? ''} card and put it into your graveyard`;
    case 'SearchLibraryToHand':
      return `search your library for a ${e.filter?.subtypes?.join(' or ') ?? ''} card${e.revealFound ? ', reveal it,' : ''} and put it into your hand${e.toBattlefieldIfBehindOnLands ? ' (onto the battlefield tapped if an opponent controls more lands)' : ''}`;
    case 'PhaseOut':
      return `${who} phase out`;
    case 'ShieldPlayerUntilNextTurn':
      // Teferi's Reproach shields a target player; Perch Protection shields you.
      if (e.target === 'You') return `until your next turn, you have protection from everything, your life total can't change, and your ${e.phaseOutLands ? '' : 'nonland '}permanents phase out`;
      return `until ${who}'s next turn, they have protection from everything, their life total can't change, and their ${e.phaseOutLands ? '' : 'nonland '}permanents phase out`;
    case 'CastMilledFree':
      return 'for each player, you may cast a spell they milled this way without paying its mana cost';
    case 'RevealCreaturesToBattlefield':
      return 'reveal cards from the top of your library until you reveal that many creature cards, put them onto the battlefield, and shuffle the rest in';
    case 'RevealSeparatePiles':
      return `reveal the top ${typeof e.amount === 'number' ? e.amount : ''} cards; an opponent separates them into two piles; put one into your hand and the other into your graveyard`;
    case 'Connive':
      // Ledger Shredder: "this creature connives".
      return `${e.target === 'This' ? 'this creature' : who} connives`;
    case 'LookAtTopPutInHand':
      return `look at the top ${n} cards of your library; put ${e.keep ?? 1} of them into your hand and the rest on the bottom`;
    case 'Fight':
      return `this creature fights ${who}`;
    case 'PutOnLibraryBottom':
      return `put ${who} on the bottom of its owner's library`;
    case 'AllowAdventureFromGraveyard':
      return `you may cast this card from your graveyard as an Adventure until the end of your next turn`;
    case 'AllowCastFromGraveyard':
      return `you may cast ${who} this turn${e.free ? ' without paying its mana cost' : ''}; if it would be put into your graveyard, exile it instead`;
  }
}

/** How a keyword is written on cards: "first strike", "nonbasic landwalk". */
export function keywordName(k: string): string {
  return k === 'FirstStrike' ? 'first strike' : k === 'DoubleStrike' ? 'double strike' : k === 'NonbasicLandwalk' ? 'nonbasic landwalk' : k.startsWith('ProtectionFrom') ? `protection from ${k.slice(14).toLowerCase()}` : k.toLowerCase();
}

function keywordText(keywords: readonly string[]): string {
  return keywords.map(keywordName).join(', ');
}

/** A plain summary of an activated ability, e.g. "{1}{W}, {T}: tap target creature". */
export function activatedText(a: ActivatedSpec): string {
  if (a.turnFaceUp) return `Turn face up (${a.cost.mana})`;
  if (a.cost.crew !== undefined) return `Crew ${a.cost.crew} — tap other creatures with total power ${a.cost.crew} or more`;
  if (a.cost.station) return 'Station — tap another creature you control: put charge counters equal to its power on this (as a sorcery)';
  if (a.effects[0]?.unearth) return `Unearth ${a.cost.mana}`;
  const rc = a.cost.removeCounter;
  const counters = rc && (rc.amountX ? 'X' : (rc.amount ?? 1) === 1 ? 'a' : String(rc.amount));
  const cost = [
    // A loyalty ability: "+1", "0", "−3".
    a.loyalty !== undefined && (a.loyalty > 0 ? `+${a.loyalty}` : a.loyalty < 0 ? `−${-a.loyalty}` : '0'),
    a.cost.mana,
    a.cost.tap && '{T}',
    a.cost.mill && 'mill ' + a.cost.mill + ' card(s)',
    a.cost.exileGraveyard && `exile ${a.cost.exileGraveyard.amount} creature cards from your graveyard`,
    a.cost.life && `pay ${a.cost.life} life`,
    a.cost.sacrificeThis && 'sacrifice this',
    // "Sacrifice a Snail" (Wick, the Whorled Mind), "sacrifice a creature", "sacrifice a land".
    a.cost.sacrifice && `sacrifice ${aOrAn(a.cost.sacrifice.subtypes?.length === 1 && Object.keys(a.cost.sacrifice).every((k) => k === 'subtypes') ? a.cost.sacrifice.subtypes[0]! : a.cost.sacrifice.types?.length === 1 ? subjectText({ ...a.cost.sacrifice, controller: undefined }, 'permanent') : 'permanent')}`,
    a.cost.discardThis && 'discard this card',
    // Flamecache Gecko: "{1}{R}, Discard a card".
    a.cost.discard && (a.cost.discard === 1 ? 'discard a card' : `discard ${a.cost.discard} cards`),
    a.cost.exileThis && 'exile this',
    // Camellia, the Seedmiser: "{2}, Forage".
    a.cost.forage && 'forage',
    // "Tap two untapped tokens you control" (Baylen, Tangle Tumbler); "Tap X untapped artifacts you control".
    a.cost.tapUntapped && `tap ${a.cost.tapUntapped.countX ? 'X' : SLOT_WORDS[a.cost.tapUntapped.count] ?? a.cost.tapUntapped.count} untapped ${subjectText({ ...a.cost.tapUntapped.filter, controller: undefined }, 'permanent', a.cost.tapUntapped.countX || a.cost.tapUntapped.count !== 1)} you control`,
    // "Remove a charge counter from this" (Umezawa's Jitte).
    rc && `remove ${counters} ${rc.counter ? `${rc.counter} ` : ''}counter${counters === 'a' ? '' : 's'} from ${rc.from ? 'a permanent you control' : 'this'}`,
    // The Dominion Bracelet's ability on the equipped creature.
    a.cost.exileGranter && 'exile the Equipment that gives this ability',
  ].filter(Boolean).join(', ');
  // "Choose one —" (Umezawa's Jitte): the mode chosen, or every mode before one is.
  const effects = a.modes && a.effects.length === 0 ? a.modes.map((m) => effectTexts(m).join(' and ')).join(' • ') : effectTexts(a.effects).join(' and ');
  const body = (a.stationLevel ? `(${a.stationLevel}+ charge) ` : '') + (a.modes ? 'Choose one — ' : '') + (a.equip ? 'Equip' : effects);
  // Bonecache Overseer: "Activate only if three or more cards left your graveyard this turn or if you've sacrificed a Food this turn."
  // Thought-Shucker: "Activate only if there are seven or more cards in your graveyard and only once."
  // Heirloom Epic: "For each mana in this ability's activation cost, you may tap an untapped creature you control rather than pay that mana."
  const tapForMana = a.cost.tapCreaturesForMana ? ". For each mana in this ability's activation cost, you may tap an untapped creature you control rather than pay that mana" : '';
  const only = tapForMana + (a.ifCardsLeftGraveyardOrFoodSacrificed !== undefined
    ? `. Activate only if ${a.ifCardsLeftGraveyardOrFoodSacrificed} or more cards left your graveyard this turn or if you've sacrificed a Food this turn`
    : a.ifThreshold
    ? `. Activate only if there are seven or more cards in your graveyard${a.onlyOnce ? ' and only once' : ''}`
    // Hired Claw: "Activate only if an opponent lost life this turn and only once each turn."
    : a.ifOpponentLostLifeThisTurn
    ? `. Activate only if an opponent lost life this turn${a.oncePerTurn ? ' and only once each turn' : ''}`
    : a.onlyOnce
    ? '. Activate only once'
    // Kitsa, Otterball Elite: "Activate only if Kitsa's power is 3 or greater."
    : a.ifSourcePowerAtLeast !== undefined
    ? `. Activate only if this creature's power is ${a.ifSourcePowerAtLeast} or greater`
    // Raccoon Rallier: "Activate only as a sorcery."
    : a.sorcerySpeed && !a.equip
    ? '. Activate only as a sorcery'
    : '');
  return a.equip ? `${body} ${a.cost.mana}` : `${cost}: ${body}${only}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const COLOR_NAMES: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };

/**
 * "creature or artifact you control", "noncreature spell", "nonblack creature",
 * "creatures with power 4 or greater", "non-Dragon creatures", ...
 */
function subjectText(f: ObjectFilter, noun: string, plural = false, cards = false): string {
  const s = plural ? 's' : '';
  const prefix = [
    // One color is a prefix ("red creature"); several read as a clause ("creature that's blue or red").
    ...(f.colors?.length === 1 ? [`${COLOR_NAMES[f.colors[0]!]} `] : []),
    ...(f.nonColors ?? []).map((c) => `non${COLOR_NAMES[c]} `),
    ...(f.subtypes && f.subtypes.length > 1 ? [] : f.subtypes ?? []).map((t) => `${t} `),
    // Sonar Strike: "attacking, blocking, or tapped creature"; Focus Fire: "attacking or blocking creature".
    ...(f.anyOf?.length && f.anyOf.every((x) => Object.keys(x).length === 1 && (x.attacking || x.blocking || x.tapped))
      ? [`${f.anyOf.map((x) => (x.attacking ? 'attacking' : x.blocking ? 'blocking' : 'tapped')).join(', ').replace(/, ([a-z]+)$/, f.anyOf.length > 2 ? ', or $1' : ' or $1')} `]
      : []),
    ...(f.nonSubtypes ?? []).map((t) => `non-${t} `),
    ...(f.nonTypes ?? []).map((t) => `non${t} `),
    ...(f.nonSupertypes ?? []).map((t) => `non${t.toLowerCase()} `),
    // Fountainport Bell: "a basic land card"; "legendary creature".
    ...(f.supertypes ?? []).map((t) => `${t.toLowerCase()} `),
    f.tapped ? 'tapped ' : '',
    f.equipped ? 'equipped ' : '',
    // Gossip's Talent: "target attacking creature with power 3 or less".
    f.attacking ? 'attacking ' : '',
    f.token === false ? 'nontoken ' : '',
    // Shield Broker: "target noncommander creature".
    f.commander === false ? 'noncommander ' : '',
  ].join('');
  // Categories name the noun: "nonland permanent", "nonpermanent spell"; "tokens you control" (Caretaker's Talent).
  const tokenNoun = f.token === true && !f.types?.length && !f.categories?.length && noun === 'permanent';
  const base = f.categories?.length ? f.categories.join(' ') : tokenNoun ? 'token' : noun;
  // "anyOf: [{types: [creature]}, {types: [planeswalker]}]" names its types too: "creature or planeswalker".
  const anyTypes = !f.types?.length && f.anyOf?.length && f.anyOf.every((x) => Object.keys(x).length === 1 && x.types?.length === 1) ? f.anyOf.map((x) => x.types![0]!) : undefined;
  const types = f.types?.length ? f.types : anyTypes;
  // "anyOf: [{subtypes: [Squirrel]}, {subtypes: [Food]}]": "Squirrel or Food" (Honored Dreyleader).
  const anySubtypes = !types?.length && !f.subtypes?.length && f.anyOf?.length && f.anyOf.every((x) => Object.keys(x).length === 1 && x.subtypes?.length === 1) ? f.anyOf.map((x) => (plural ? pluralType(x.subtypes![0]!) : x.subtypes![0]!)) : undefined;
  // `cards`: "creature cards", "nonland permanent cards" (graveyard targets).
  const card = cards && base !== 'card' ? ' card' : '';
  // "creature token" (Octomancer).
  const tok = f.token === true && !tokenNoun ? ' token' : '';
  // Valley Questcaller: "Rabbits, Bats, Birds, and Mice" (any of several creature types).
  const manySubtypes = f.subtypes && f.subtypes.length > 1 && !types?.length
    ? (plural ? f.subtypes.map(pluralType) : f.subtypes).join(', ').replace(/, ([^,]+)$/, plural ? ', and $1' : ', or $1')
    : undefined;
  const nouns = manySubtypes ? `${prefix}${manySubtypes}` : anySubtypes ? (plural ? listText(anySubtypes, 'and') : anySubtypes.join(' or ')) : types?.length ? listText(types.map((t) => `${prefix}${t}${tok}${cards ? ' card' : ''}${s}`), 'or') : `${prefix}${base}${tok}${card}${s}`;
  const owner = f.controller === 'You' ? ' you control' : f.controller === 'Opponent' ? (plural ? ' your opponents control' : ' an opponent controls') : '';
  const qualities = [
    f.powerAtLeast !== undefined && `power ${f.powerAtLeast} or greater`,
    f.toughnessAtLeast !== undefined && `toughness ${f.toughnessAtLeast} or greater`,
    // Fecund Greenshell.
    f.toughnessGreaterThanPower && 'toughness greater than its power',
    f.manaValueAtMost !== undefined && `mana value ${f.manaValueAtMost} or less`,
    f.manaValueAtLeast !== undefined && `mana value ${f.manaValueAtLeast} or greater`,
    f.manaValueIsX && 'mana value X',
    f.manaValueAtMostX && 'mana value X or less',
    // Wishing Well: "with mana value equal to the number of coin counters on this artifact".
    f.manaValueEqualsSourceCounters && `mana value equal to the number of ${f.manaValueEqualsSourceCounters} counters on this permanent`,
    f.hasCounters && `a +1/+1 counter on ${plural ? 'them' : 'it'}`,
    f.withKeywords?.length && keywordText(f.withKeywords),
    f.manaValueLessThanSubject && 'lesser mana value',
    f.powerAtMost !== undefined && `power ${f.powerAtMost} or less`,
  ].filter(Boolean);
  const withText = qualities.length ? ` with ${qualities.join(' and ')}` : '';
  const counters = f.noCounters ? ` with no counters on ${plural ? 'them' : 'it'}` : '';
  const colorClause = f.colors && f.colors.length > 1 ? ` that${plural ? ' are' : "'s"} ${f.colors.map((c) => COLOR_NAMES[c]).join(' or ')}` : '';
  const entered = f.enteredThisTurn ? ' that entered the battlefield this turn' : '';
  // Downwind Ambusher, Qutrub Forayer: "creature ... that was dealt damage this turn".
  const damaged = f.damagedThisTurn ? ` that ${plural ? 'were' : 'was'} dealt damage this turn` : '';
  const without = f.withoutKeywords?.length ? ` without ${keywordText(f.withoutKeywords)}` : '';
  return `${nouns}${owner}${colorClause}${withText}${without}${counters}${entered}${damaged}`;
}

function triggerCondition(t: TriggerSpec): string {
  if (t.when === 'CoinFlipWon') return 'Whenever you win a coin flip';
  if (t.when === 'Reflexive') return 'When you do';
  if (t.when === 'Cycled') return 'When you cycle this card';
  if (t.when === 'SecondMain') return 'At the beginning of your second main phase';
  if (t.when === 'FirstMain') return 'At the beginning of your first main phase';
  if (t.when === 'MainPhase') return 'At the beginning of your next main phase';
  if (t.when === 'LifeGained') return 'Whenever you gain life';
  if (t.when === 'GiftGiven') return 'Whenever you give a gift';
  if (t.when === 'YouForage') return 'Whenever you forage';
  if (t.when === 'YouExpend') return `Whenever you expend ${t.expend ?? '?'}`;
  if (t.when === 'ClassLevelGained') return `When this Class becomes level ${t.classLevel ?? '?'}`;
  if (t.when === 'AbilityTargetsCreature') return 'Whenever one or more creatures you control become the target of an activated ability';
  if (t.when === 'BeginCombat') return t.turn === 'Each' ? 'At the beginning of each combat' : 'At the beginning of combat on your turn';
  if (t.when === 'EndCombat') return t.turn === 'Each' ? 'At end of each combat' : 'At end of combat on your turn';
  if (t.when === 'Upkeep') return t.turn === 'Each' ? "At the beginning of each player's upkeep" : t.turn === 'Opponents' ? "At the beginning of each opponent's upkeep" : 'At the beginning of your upkeep';
  if (t.when === 'EndStep') {
    return t.turn === 'Each'
      ? 'At the beginning of each end step'
      : t.turn === 'Opponents'
        ? "At the beginning of each opponent's end step"
        : 'At the beginning of your end step';
  }
  const verb = ({
    CoinFlipWon: '',
    Reflexive: '',
    AttackersUnblocked: '',
    LastTimeCounterRemoved: 'has its last time counter removed',
    EntersBattlefield: 'enters',
    Dies: 'dies',
    Attacks: 'attacks',
    SpellCast: '',
    LandPlayed: '',
    CombatDamageToPlayer: 'deals combat damage to a player',
    CombatDamage: 'deals combat damage',
    DealtDamage: 'is dealt damage',
    EndCombat: '',
    ScryOrSurveil: '',
    OpponentGainsControlFromYou: '',
    TokensCreated: 'you create tokens',
    CountersAdded: 'gets counters',
    BecomesTapped: 'becomes tapped',
    BecomesUntapped: 'becomes untapped',
    LeavesBattlefield: 'leaves the battlefield',
    Draws: '',
    Discards: 'a player discards a card',
    LeavesGraveyard: 'leaves your graveyard',
    ExiledFromLibraryOrGraveyard: 'cards are put into exile from your library or graveyard',
    PutIntoGraveyard: 'is put into a graveyard from anywhere but the battlefield',
    PutIntoGraveyardAnywhere: 'is put into a graveyard from anywhere',
    Blocks: 'blocks',
    DealsDamage: 'deals damage',
    YouAttack: '',
    YouAttackPlayer: '',
    Chapter: '',
    AbilityActivated: 'has an ability activated',
    Sacrificed: 'is sacrificed',
    OpponentLosesLife: '',
    YouLoseLife: '',
    LifeGained: '',
    GiftGiven: '',
    YouForage: '',
    YouExpend: '',
    ClassLevelGained: '',
    OpponentCommitsCrime: '',
    TurnedFaceUp: 'is turned face up',
    OpponentDealtNoncombatDamage: '',
    BecomesTarget: 'becomes the target of a spell or ability',
    OpponentsDealtCombatDamageYourTurn: '',
    DrawStep: '',
  }[t.when] ?? '') + (t.leavesNotTo === 'graveyard' ? ' without dying' : ''); // Dour Port-Mage: "leave the battlefield without dying"
  // Spine of Ish Sah: "When this artifact is put into a graveyard from the battlefield".
  if (t.when === 'LeavesBattlefield' && t.leavesTo === 'graveyard' && (!t.what || t.what.self)) return 'When this is put into a graveyard from the battlefield';
  if (t.when === 'DrawStep') return t.turn === 'Opponents' ? "At the beginning of each opponent's draw step" : t.turn === 'Each' ? 'At the beginning of each draw step' : 'At the beginning of your draw step';
  if (t.when === 'OpponentsDealtCombatDamageYourTurn') return 'When one or more of your opponents are dealt combat damage during your turn';
  if (t.when === 'OpponentDealtNoncombatDamage') return 'Whenever one or more opponents are dealt noncombat damage';
  if (t.when === 'OpponentLosesLife') return 'Whenever one or more opponents lose life';
  if (t.when === 'YouLoseLife') return t.firstTimeEachTurn ? 'Whenever you lose life for the first time each turn' : 'Whenever you lose life';
  if (t.when === 'OpponentCommitsCrime') return 'Whenever an opponent commits a crime';
  if (t.when === 'AttackersUnblocked') return "Whenever one or more creatures an opponent controls attack you and aren't blocked";
  if (t.when === 'Chapter') return `Chapter ${(t.chapters ?? []).map((n) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI'][n] ?? n).join(', ')}`;
  if (t.when === 'YouAttackPlayer') return 'Whenever you attack a player';
  if (t.when === 'YouAttack') return t.attackersAtLeast ? `Whenever you attack with ${t.attackersAtLeast} or more creatures` : 'Whenever you attack';
  if (t.when === 'Draws') {
    const who = t.drawer === 'Opponent' ? 'an opponent draws' : t.drawer === 'You' ? 'you draw' : 'a player draws';
    return `Whenever ${who} a card${t.notOnDrawersTurn ? ", if it isn't that player's turn" : ''}`;
  }
  if (t.when === 'LandPlayed') return 'Whenever you play a land' + (t.fromZone ? ' from ' + t.fromZone : '');
  if (t.when === 'SpellCast' && t.fromZone) return 'Whenever you cast a spell from ' + t.fromZone;
  if (t.when === 'DealtDamage' && !t.what) return 'Whenever this creature is dealt damage';
  // Valiant (Bloomburrow): "Whenever this creature becomes the target of a spell or ability you control for the first time each turn".
  if (t.when === 'BecomesTarget' && t.what?.self && t.byYou) return `${t.firstTimeEachTurn ? 'Valiant — ' : ''}Whenever this creature becomes the target of a spell or ability you control${t.firstTimeEachTurn ? ' for the first time each turn' : ''}`;
  // Ward (Emrakul, Ygra): "Whenever this becomes the target of a spell or ability an opponent controls".
  if (t.when === 'BecomesTarget' && t.what?.self && t.byOpponent) return 'Whenever this becomes the target of a spell or ability an opponent controls';
  // A delayed trigger that follows one object (Long River Lurker, Stensian Sanguinist): "Whenever that creature ...".
  if (t.onlyKeptSubject) return `Whenever that creature ${verb}`;
  if (!t.what) return `When this ${verb}`;
  // "Only the card itself" (Loamcrafter Faun: "When this creature enters").
  if (t.what.self && t.when !== 'SpellCast') return `When this ${verb}`;
  // Hearthborn Battler: "Whenever a player casts their second spell each turn".
  if (t.when === 'SpellCast' && t.nthSpellThisTurn !== undefined && Object.keys(t.what).every((k) => k === 'controller')) {
    const nth = ORDINALS[t.nthSpellThisTurn] ?? `${t.nthSpellThisTurn}th`;
    return t.what.controller === 'You' ? `Whenever you cast your ${nth} spell each turn` : `Whenever ${t.what.controller === 'Opponent' ? 'an opponent' : 'a player'} casts their ${nth} spell each turn`;
  }
  // Helga, Skittish Seer: "Whenever you cast a creature spell with mana value 4 or greater".
  if (t.when === 'SpellCast' && t.what.manaValueAtLeast !== undefined && t.what.types?.length === 1 && Object.keys(t.what).every((k) => ['types', 'controller', 'manaValueAtLeast'].includes(k))) {
    return `Whenever ${t.what.controller === 'You' ? 'you cast' : 'a player casts'} ${aOrAn(t.what.types[0]!)} spell with mana value ${t.what.manaValueAtLeast} or greater`;
  }
  if (t.when === 'SpellCast') {
    const kind = t.what.anyOf && Object.keys(t.what).every((k) => k === 'anyOf' || k === 'controller') ? `${spellKind(t.what)} spell` : subjectText({ ...t.what, controller: undefined }, 'spell');
    return `Whenever ${t.what.controller === 'You' ? 'you cast' : 'a player casts'} ${aOrAn(kind)}`;
  }
  // Stocking the Pantry, Terrasymbiosis: "Whenever you put one or more +1/+1 counters on a creature you control".
  if (t.when === 'CountersAdded' && t.byYou && t.plusOneCountersOnly) return `Whenever you put one or more +1/+1 counters on ${aOrAn(subjectText(t.what, 'permanent'))}`;
  // Camellia: "Whenever you sacrifice one or more Foods".
  if (t.when === 'Sacrificed' && t.oneOrMore && t.what.controller === 'You' && t.what.subtypes?.length && Object.keys(t.what).every((k) => k === 'subtypes' || k === 'controller')) {
    return `Whenever you sacrifice one or more ${t.what.subtypes.map((x) => `${x}s`).join(' or ')}`;
  }
  if (t.when === 'Sacrificed' && !t.oneOrMore && t.what.controller === 'You' && Object.keys(t.what).every((k) => ['controller', 'types', 'subtypes', 'nonTypes'].includes(k))) {
    const what = subjectText({ ...t.what, controller: undefined }, 'permanent');
    return `Whenever you sacrifice ${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what}`;
  }
  if (t.when === 'Dies' && !t.oneOrMore && !t.what.types?.length && t.what.subtypes?.length && t.what.subtypes.every((x) => NONCREATURE_SUBTYPES.has(x)) && Object.keys(t.what).every((k) => k === 'subtypes')) {
    return `Whenever a ${t.what.subtypes.join(' or ')} is put into a graveyard from the battlefield`;
  }
  if (t.oneOrMore) {
    const plural = verb === 'dies' ? 'die' : verb === 'enters' ? 'enter' : verb === 'attacks' ? 'attack' : verb.replace('deals', 'deal').replace(/^leaves/, 'leave');
    // Hired Claw: "Whenever you attack with one or more Lizards" reads "one or more Lizards you control attack".
    const { other: _o, ...rest } = t.what;
    return `Whenever one or more ${t.what.other ? 'other ' : ''}${Object.keys(rest).some((k) => k !== 'subtypes' && k !== 'controller') ? subjectText(t.what, 'permanent', true) : kindText(rest, true)} ${plural}`;
  }
  // Harvestrite Host: "Whenever this creature or another Rabbit you control enters"; Jackdaw Savior's "another creature you control with flying".
  const others = t.what.anyOf?.length === 2 && t.what.anyOf.some((x) => x.self) ? t.what.anyOf.find((x) => !x.self) : undefined;
  if (others && Object.keys(t.what).length === 1) return `Whenever this creature or another ${others.types?.length ? subjectText(others, 'creature') : kindText(others)} ${verb}`;
  // Knightfisher: "Whenever another nontoken Bird you control enters".
  const { other: _other, ...kind } = t.what;
  const named = kind.subtypes?.length === 1 && Object.keys(kind).every((k) => ['subtypes', 'controller', 'token'].includes(k))
    ? `${kind.token === false ? 'nontoken ' : kind.token ? 'token ' : ''}${kind.subtypes[0]}${kind.controller === 'You' ? ' you control' : ''}`
    : subjectText(t.what, 'permanent');
  return `Whenever ${t.what.other ? 'another' : 'this or another'} ${named} ${verb}`;
}

/** A plain summary of one triggered ability. */
/** One mode of a modal spell or ability, as a sentence ("Put two charge counters on up to one target ..."). */
export function modeText(effects: readonly EffectSpec[]): string {
  const text = effectTexts(effects).join(' and ');
  return text ? text[0]!.toUpperCase() + text.slice(1) : '';
}

export function triggerText(t: TriggerSpec): string {
  if (t.supportX) return "When this artifact enters, support X (up to X target creatures each get a +1/+1 counter).";
  const effects = t.randomModes
    ? `choose one at random: ${t.randomModes.map((m) => effectTexts(m).join(' and ')).join('; or ')}`
    : t.modes ? `choose one${t.bothIfCommander ? ' or both if you control a commander' : ''}: ${t.modes.map((m) => effectTexts(m).join(' and ')).join('; or ')}`
    : effectTexts(t.effects).join(t.effects.some(e => e.effect === 'AddCounters' && e.optional) ? '. Then ' : ' and ');
  // Alania, Divergent Storm: "you may have target opponent draw a card. If you do, copy that spell."
  const drawFirst = t.optional && !t.cost && !t.modes && t.effects.length > 1 && t.effects[0]!.effect === 'DrawCards' && t.effects[0]!.target === 'TargetOpponent';
  const drawn = drawFirst ? Number(t.effects[0]!.amount ?? 1) : 0;
  const body = drawFirst
    ? `you may have target opponent draw ${drawn === 1 ? 'a card' : `${SLOT_WORDS[drawn] ?? drawn} cards`}. If you do, ${effectTexts(t.effects.slice(1)).join(' and ')}${t.effects.slice(1).some((e) => e.effect === 'CopySpell') ? '. You may choose new targets for the copy' : ''}`
    : t.cost
    ? `you may pay ${[t.cost.mana, t.cost.life && `${t.cost.life} life`, t.cost.lifeOf && "life equal to that spell's mana value", t.cost.discard && `discard ${t.cost.discard} card${t.cost.discard === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}. ${t.effects[0]?.effect === 'ReflexiveTrigger' && !t.modes ? capitalize(effects) : `If you do, ${effects}`}`
    : t.optional
      ? `you may ${effects.replace(/^you /, '')}`
      : effects;
  const where = t.zone === 'graveyard' ? ' This works while the card is in your graveyard.' : '';
  const once = t.oncePerTurn ? ' This triggers only once each turn.' : '';
  // Threshold (Tidecaller Mentor, Persistent Marshstalker): an intervening "if".
  const threshold = t.ifYourGraveyardAtLeast !== undefined ? `, if there are ${SLOT_WORDS[t.ifYourGraveyardAtLeast] ?? t.ifYourGraveyardAtLeast} or more cards in your graveyard` : '';
  // "Whenever this creature attacks while you control a token" (Seasoned Warrenguard); "if you control ..." on other triggers.
  const control = t.ifYouControl && (t.ifYouControl.atLeast ?? 1) === 1 ? `${t.when === 'Attacks' ? ' while' : ', if'} you control ${aOrAn(kindText(t.ifYouControl.filter))}` : '';
  const yourTurn = t.duringYourTurn ? ' during your turn' : '';
  const youLife = t.ifYouGainedLifeThisTurn && t.ifYouLostLifeThisTurn ? 'gained and lost' : t.ifYouGainedLifeThisTurn ? 'gained' : t.ifYouLostLifeThisTurn ? 'lost' : undefined;
  const life = t.ifGainedOrLostLifeThisTurn ? ', if you gained or lost life this turn' : t.ifOpponentLostLifeThisTurn ? ', if an opponent lost life this turn' : youLife ? `, if you ${youLife} life this turn` : '';
  const entered = t.ifAnotherCreatureEnteredThisTurn ? ', if another creature entered the battlefield under your control this turn' : '';
  // Loyal Warhound, Sunstar Expansionist: "if an opponent controls more lands than you".
  const moreLands = t.ifOpponentHasMoreLands ? ', if an opponent controls more lands than you' : '';
  // Bandit's Talent: "if that player has one or fewer cards in hand".
  const theirHand = t.ifActivePlayerHandAtMost !== undefined ? `, if that player has ${SLOT_WORDS[t.ifActivePlayerHandAtMost] ?? t.ifActivePlayerHandAtMost} or fewer cards in hand` : '';
  // A Class's level ability (rule 716.2): "Level 2 — Whenever ...".
  const level = t.ifClassLevelAtLeast !== undefined ? `Level ${t.ifClassLevelAtLeast} — ` : '';
  // Alania: "if it's the first instant spell, the first sorcery spell, or the first Otter spell other than Alania you've cast this turn".
  const kinds = (t.ifFirstOfKindThisTurn ?? []).map((k) => `the first ${k.type ?? k.subtype} spell${k.otherThanSource ? ' other than this creature' : ''}`);
  const firstKind = kinds.length ? `, if it's ${kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')}, or ${kinds[kinds.length - 1]}` : kinds[0]} you've cast this turn` : '';
  return `${level}${triggerCondition(t)}${yourTurn}${control}${threshold}${life}${entered}${moreLands}${theirHand}${firstKind}, ${body}.${where}${once}`;
}

/** "Gift a card", "Gift a tapped Fish" (rule 702.174). */
export const GIFT_NAMES: Record<GiftKind, string> = { card: 'a card', food: 'a Food', tappedFish: 'a tapped Fish', treasure: 'a Treasure', octopus: 'an Octopus', extraTurn: 'an extra turn' };

/** The counts a cost reduction goes by, one at a time ("for each instant and sorcery card in your graveyard"). */
const PER_COUNT_TEXT: Record<string, string> = {
  OpponentsWhoLostLifeThisTurn: 'opponent who lost life this turn',
  InstantAndSorceryCardsInYourGraveyard: 'instant and sorcery card in your graveyard',
  LandsYouControlWithFloodCounters: 'land you control with a flood counter on it',
  CreatureCardsYouOwnInExileAndGraveyard: 'creature card you own in exile and in your graveyard',
  OpponentsWithOneOrFewerCardsInHand: 'opponent who has one or fewer cards in hand',
  BlightCountersOnThis: 'blight counter on this creature',
};

/** The counts a creature's power and toughness go by (`ptPlusCounts`): plural and singular. */
const PT_COUNT_TEXT: Record<string, [string, string]> = {
  IslandsYouControl: ['Islands you control', 'Island you control'],
  LandsYouControl: ['lands you control', 'land you control'],
  LandCardsInYourGraveyard: ['land cards in your graveyard', 'land card in your graveyard'],
  CardsYouOwnInExile: ['cards you own in exile', 'card you own in exile'],
};

/** "play lands and cast spells with mana value 4 or greater" (Glarb), "play lands and cast Bird spells" (Traveling Chocobo). */
function libraryTopText(f: ObjectFilter): string {
  const one = (k: ObjectFilter): string => {
    if (k.types?.length === 1 && k.types[0] === 'land' && Object.keys(k).length === 1) return 'play lands';
    if (k.manaValueAtLeast !== undefined && Object.keys(k).length === 1) return `cast spells with mana value ${k.manaValueAtLeast} or greater`;
    if (Object.keys(k).every((key) => key === 'types' || key === 'subtypes' || key === 'nonTypes')) return `cast ${[...(k.subtypes ?? []), ...(k.types ?? [])].join(' ')} spells`;
    return `play ${subjectText(k, 'card', true)}`;
  };
  return (f.anyOf?.length && Object.keys(f).length === 1 ? f.anyOf : [f]).map(one).join(' and ');
}

/** "You may have this creature enter as a copy of any creature on the battlefield" and its exceptions; '' otherwise. */
function entersAsCopyText(def: CardDefinition): string {
  if (!def.entersAsCopy) return '';
  const what = def.entersAsCopyOfArtifact ? 'artifact or creature' : 'creature';
  // Cursed Mirror: "As this enters, you may have it become a copy of any creature on the battlefield until end of turn, except it has haste."
  if (def.entersAsCopyUntilEndOfTurn) return `As this enters, you may have it become a copy of any ${what} on the battlefield until end of turn, except it has haste`;
  const spent = def.entersAsCopyManaValueAtMostSpent ? ' with mana value less than or equal to the amount of mana spent to cast this creature' : '';
  const except = [
    ...(def.entersAsCopyOfArtifact ? ["it's an artifact in addition to its other types"] : []),
    ...(def.entersAsCopyExcept?.subtypes?.length ? [`it's ${aOrAn(def.entersAsCopyExcept.subtypes.join(' '))} in addition to its other types`] : []),
    ...(def.entersAsCopyExcept?.keywords?.length ? [`it has ${keywordText(def.entersAsCopyExcept.keywords).toLowerCase()}`] : []),
  ];
  return `You may have this ${def.types.includes('creature') ? 'creature' : 'permanent'} enter as a copy of any ${what} on the battlefield${spent}${except.length ? `, except ${except.join(' and ')}` : ''}`;
}

/** "This spell costs {1} less to cast if ..." for the reductions it can name; '' otherwise. */
function costReductionText(def: CardDefinition): string {
  const cr = def.costReduction;
  if (!cr) return '';
  const less = `This spell costs {${cr.generic}} less to cast`;
  if (cr.perCount) return `${less} for each ${PER_COUNT_TEXT[cr.perCount] ?? `of the ${COUNT_TEXT[cr.perCount] ?? cr.perCount}`}`;
  // Affinity (Scales of Shale: "for each Lizard you control").
  if (cr.perMatching && Object.keys(cr).every((k) => k === 'generic' || k === 'perMatching')) return `${less} for each ${kindText({ ...cr.perMatching, controller: 'You' })}`;
  // Rottenmouth Viper: the additional cost, then the reduction.
  if (cr.perSacrificedX && def.additionalCost?.sacrificeX) return `As an additional cost to cast this spell, you may sacrifice any number of ${subjectText(def.additionalCost.sacrificeX, 'permanent', true)}. ${less} for each permanent sacrificed this way`;
  if (cr.ifTargetsAttackingOrTappedCreature) return `${less} if it targets an attacking or tapped creature`;
  if (cr.ifTargetsAttackingCreature) return `${less} if it targets an attacking creature`;
  if (cr.ifTargetsTappedCreature) return `${less} if it targets a tapped creature`;
  // Pearl of Wisdom: "if you control an Otter"; Wrath of the Bloodmane: "if you control a legendary creature".
  if (cr.ifYouControl && Object.keys(cr).every((k) => k === 'generic' || k === 'ifYouControl')) return `${less} if you control ${aOrAn(kindText(cr.ifYouControl))}`;
  return '';
}

/** A plain summary of what a card does, generated from its data. */
export function rulesSummary(def: CardDefinition): string {
  const parts: string[] = [];
  if (def.keywords?.length) parts.push(capitalize(keywordText(def.keywords)));
  if (def.entersTapped) parts.push('Enters tapped');
  // Eddymurk Crab: "This creature enters tapped if it's not your turn."
  if (def.entersTappedUnless?.yourTurn) parts.push("This creature enters tapped if it's not your turn");
  // Copperline Gorge: "This land enters tapped unless you control two or fewer other lands."
  const fast = def.entersTappedUnless?.otherLandsAtMost;
  if (fast !== undefined) parts.push(`This land enters tapped unless you control ${SLOT_WORDS[fast] ?? fast} or fewer other lands`);
  // Castle Ardenvale: "This land enters tapped unless you control a Plains."
  const check = def.entersTappedUnless?.controlsSubtypes;
  if (check?.length && Object.keys(def.entersTappedUnless!).length === 1) parts.push(`This land enters tapped unless you control ${check.map((t) => `${/^[AEIOU]/.test(t) ? 'an' : 'a'} ${t}`).join(' or ')}`);
  // Thriving Bluff: "As it enters, choose a color other than red."
  if (def.chooseColorAsEnters && def.chooseColorOtherThan) parts.push(`As it enters, choose a color other than ${COLOR_NAMES[def.chooseColorOtherThan]}`);
  const reduction = costReductionText(def);
  if (reduction) parts.push(reduction);
  // Glarb, Calamity's Augur: "You may look at the top card of your library any time. You may play lands and cast spells with mana value 4 or greater from the top of your library."
  if (def.lookAtLibraryTop) parts.push('You may look at the top card of your library any time');
  // Toski, Bearer of Secrets: "Toski attacks each combat if able."
  if (def.attacksEachCombat) parts.push('This creature attacks each combat if able');
  if (def.revealLibraryTop) parts.push('Play with the top card of your library revealed');
  if (def.playFromLibraryTop) parts.push(`You may ${libraryTopText(def.playFromLibraryTop)} from the top of your library`);
  const copy = entersAsCopyText(def);
  if (copy) parts.push(copy);
  // Eluge: "power and toughness are each equal to the number of Islands you control"; Multani: "gets +1/+1 for each ...".
  const ptCounts = (def.ptPlusCounts ?? []).map((k) => PT_COUNT_TEXT[k]);
  if (ptCounts.length && ptCounts.every(Boolean)) {
    parts.push(ptCounts.length === 1 && def.power === 0 && def.toughness === 0
      ? `This creature's power and toughness are each equal to the number of ${ptCounts[0]![0]}`
      : `This creature gets +1/+1 for each ${ptCounts.map((c) => c![1]).join(' and each ')}`);
  }
  // Frilled Sparkshooter: "This creature enters with a +1/+1 counter on it if an opponent lost life this turn."
  if (def.entersWithCounters && def.entersWithCountersIf === 'opponentLostLifeThisTurn' && !def.entersWithCounterKind) {
    parts.push(`This creature enters with ${def.entersWithCounters === 1 ? 'a +1/+1 counter' : `${def.entersWithCounters} +1/+1 counters`} on it if an opponent lost life this turn`);
  }
  for (const st of def.statics ?? []) {
    // Festival of Embers: "During your turn, you may cast instant and sorcery spells from your graveyard by paying 1 life in addition to their other costs."
    const cfg = st.castFromGraveyard;
    if (cfg?.unlimited && cfg.payLife && Object.keys(cfg.filter).every((k) => k === 'types') && cfg.filter.types?.length) {
      parts.push(`During your turn, you may cast ${cfg.filter.types.join(' and ')} spells from your graveyard by paying ${cfg.payLife} life in addition to their other costs`);
    }
    if (st.exileInsteadOfYourGraveyard) parts.push('If a card or token would be put into your graveyard from anywhere, exile it instead');
    // Hugs, Grisly Guardian; Oracle of Mul Daya: "You may play an additional land on each of your turns."
    if (st.additionalLands) parts.push(`You may play ${st.additionalLands === 1 ? 'an additional land' : `${SLOT_WORDS[st.additionalLands] ?? st.additionalLands} additional lands`} on each of your turns`);
    // Vren, the Relentless; Garruk, Veiled Butcher.
    if (st.opponentCreaturesExiledInsteadOfDying) parts.push('If a creature an opponent controls would die, exile it instead');
    // Gev, Scaled Scorch: "Other creatures you control enter with an additional +1/+1 counter on them for each opponent who lost life this turn."
    if (st.affects === 'EachMatching' && st.entersWithExtraCountersFromCount && st.filter) {
      const per = PER_COUNT_TEXT[st.entersWithExtraCountersFromCount] ?? COUNT_TEXT[st.entersWithExtraCountersFromCount] ?? st.entersWithExtraCountersFromCount;
      parts.push(`${st.filter.other ? 'Other ' : ''}${subjectText({ ...st.filter, other: undefined }, 'permanent', true)} enter with an additional +1/+1 counter on them for each ${per}`);
    }
    // Clement, the Worrywort: 'Frogs you control have "{T}: Add {G} or {U}. Spend this mana only to cast a creature spell."'
    if (st.affects === 'EachMatching' && st.grantsMana && st.filter && !st.grantsManaToChosenName) {
      const only = st.grantsManaRestricted === 'creatureSpell' ? '. Spend this mana only to cast a creature spell' : st.grantsManaRestricted ? ` (${st.grantsManaRestricted} only)` : '';
      parts.push(`${capitalize(subjectText(st.filter, 'permanent', true))} have "{T}: Add ${st.grantsMana.length === 5 ? 'one mana of any color' : st.grantsMana.map((m) => `{${m}}`).join(' or ')}${only}"`);
    }
    // Bootlegger's Stash: 'Lands you control have "{T}: Create a Treasure token."'
    if (st.affects === 'EachMatching' && st.grantsActivated?.length && st.filter) {
      parts.push(`${capitalize(subjectText(st.filter, 'permanent', true))} have ${st.grantsActivated.map((a) => `"${capitalize(activatedText(a))}"`).join(' and ')}`);
    }
    const staticLevel = st.ifClassLevelAtLeast !== undefined ? `Level ${st.ifClassLevelAtLeast} — ` : '';
    // Sunspine Lynx.
    if (st.playersCantGainLife) parts.push(`${staticLevel}Players can't gain life`);
    if (st.damageCantBePrevented) parts.push(`${staticLevel}Damage can't be prevented`);
    // Valley Flamecaller: "If a Lizard, Mouse, Otter, or Raccoon you control would deal damage to a permanent or player, it
    // deals that much damage plus 1 instead"; Tomik, Izzet Sparkmage and Artist's Talent: "If a source you control would
    // deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 (2) instead".
    const dp = st.damagePlus;
    if (dp) {
      const sources = dp.sources?.subtypes?.length && Object.keys(dp.sources).length === 1 ? aOrAn(listText(dp.sources.subtypes, 'or')) : dp.sources ? aOrAn(subjectText(dp.sources, 'permanent')) : 'a source';
      const to = dp.toOpponents ? 'an opponent or a permanent an opponent controls' : 'a permanent or player';
      parts.push(`${staticLevel}If ${sources} you control would deal ${dp.noncombat ? 'noncombat ' : ''}damage to ${to}, it deals that much damage plus ${dp.amount} instead`);
    }
    // Artist's Talent: "Noncreature spells you cast cost {1} less to cast."
    const less = st.spellCostReduction;
    if (less?.generic && less.filter && Object.keys(less).every((k) => k === 'generic' || k === 'filter')) {
      parts.push(`${staticLevel}${capitalize(subjectText(less.filter, 'spell', true))} you cast cost {${less.generic}} less to cast`);
    }
    // Long River Lurker: "Other Frogs you control have ward {1}"; Bronze Guardian: "Other artifacts you control have ward {2}".
    if (st.affects === 'EachMatching' && st.ward !== undefined && Object.keys(st).every((k) => ['affects', 'filter', 'ward', 'ifClassLevelAtLeast'].includes(k))
      && st.filter?.hasAnyCounters && Object.keys(st.filter).every((k) => ['types', 'controller', 'hasAnyCounters'].includes(k))) {
      parts.push(`${staticLevel}${capitalize(subjectText({ ...st.filter, hasAnyCounters: undefined }, 'permanent', true))} with counters on them have ward {${st.ward}}`);
    }
    // Innkeeper's Talent, level 3.
    if (st.doubleCountersYouPut) parts.push(`${staticLevel}If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead`);
    if (st.affects === 'EachMatching' && st.ward !== undefined && Object.keys(st).every((k) => ['affects', 'filter', 'ward'].includes(k))
      && Object.keys(st.filter ?? {}).every((k) => ['types', 'subtypes', 'controller', 'other'].includes(k))) {
      const f = st.filter ?? {};
      const whom = f.subtypes?.length === 1 && !f.types?.length ? `${f.subtypes[0]}s${f.controller === 'You' ? ' you control' : ''}` : subjectText({ ...f, other: undefined }, 'permanent', true);
      parts.push(`${f.other ? 'Other' : 'All'} ${whom} have ward {${st.ward}}`);
    }
    // Eluge: "The first instant or sorcery spell you cast each turn costs {U} (or {1}) less to cast for each land you control with a flood counter on it."
    const scr = st.spellCostReduction;
    if (scr?.colorOrGeneric && scr.firstInstantOrSorcery && scr.perCount) {
      parts.push(`The first instant or sorcery spell you cast each turn costs {${scr.colorOrGeneric}} (or {1}) less to cast for each ${PER_COUNT_TEXT[scr.perCount] ?? COUNT_TEXT[scr.perCount] ?? scr.perCount}`);
    }
    if (st.cantBeBlockedByGreaterPower) parts.push('Cannot be blocked by creatures with greater power');
    // Azure Beastbinder, Rust-Shield Rampager: "This creature can't be blocked by creatures with power 2 or greater (or less)."
    if (st.affects === 'Self' && st.cantBeBlockedByPowerAtLeast !== undefined) parts.push(`This creature can't be blocked by creatures with power ${st.cantBeBlockedByPowerAtLeast} or greater`);
    if (st.affects === 'Self' && st.cantBeBlockedByPowerAtMost !== undefined) parts.push(`This creature can't be blocked by creatures with power ${st.cantBeBlockedByPowerAtMost} or less`);
    // Valley Floodcaller.
    if (st.yourNoncreatureSpellsHaveFlash) parts.push('You may cast noncreature spells as though they had flash');
    if (st.noncreatureIfGraveyardBelow !== undefined) parts.push('Not a creature while your graveyard has fewer than ' + st.noncreatureIfGraveyardBelow + ' cards');
    if (st.setCreatureTypes) parts.push('Enchanted creature is a ' + (st.setColors ?? []).join('/') + ' ' + st.setCreatureTypes.join(' '));
    if (st.basePowerToughness) parts.push('Base power/toughness ' + st.basePowerToughness.join('/'));
    // Maha, Its Feathers Night: "Creatures your opponents control have base toughness 1."
    if (st.baseToughness !== undefined && st.affects === 'EachMatching' && st.filter) {
      const who = subjectText(st.filter, 'permanent', true);
      parts.push(`${who.charAt(0).toUpperCase()}${who.slice(1)} have base toughness ${st.baseToughness}`);
    }
    if (st.goaded) parts.push('Enchanted creature is goaded');
    // Ygra, Eater of All.
    if (st.otherCreaturesAreFoodArtifacts) parts.push('Other creatures are Food artifacts in addition to their other types and have "{2}, {T}, Sacrifice this permanent: You gain 3 life"');
    // Sugar-Coat: "Enchanted permanent is a colorless Food artifact with '...' and loses all other card types and abilities".
    if (st.setCardTypes && !st.setCreatureTypes) {
      const kind = [st.setColors?.length === 0 ? 'colorless' : '', ...(st.addSubtypes ?? []), ...st.setCardTypes].filter(Boolean).join(' ');
      const grants = (st.grantsActivated ?? []).map((a) => `"${capitalize(activatedText(a))}"`).join(' and ');
      parts.push(`Equipped creature is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}${grants ? ` with ${grants}` : ''}${st.losesAllAbilities ? ' and loses all other card types and abilities' : ''}`);
    }
    // "This creature gets +1/+0 for each other Rat you control", "creatures your opponents control get -1/-0", "can't be
    // blocked", "enchanted creature gets +1/+0 and has flying", and conditions such as threshold's "as long as there
    // are seven or more cards in your graveyard" (Bloomburrow). Only statics this text describes completely: no other
    // conditions (Gaelicat's "as long as you control two or more artifacts" is a field of its own) and filters it can
    // name in full.
    const CONDITION_TEXT: Record<string, string> = {
      threshold: 'Threshold — as long as there are seven or more cards in your graveyard, ',
      lostLifeThisTurn: "As long as you've lost life this turn, ",
      yourTurn: 'During your turn, ',
    };
    const COUNT_CONDITION_TEXT: Partial<Record<string, (n: number) => string>> = {
      CardTypesAmongCardsExiledWithThis: (n) => `As long as there are ${SLOT_WORDS[n] ?? n} or more card types among cards exiled with this creature, `,
    };
    // "Artifact creatures you control" (Thopter Engineer, Alibou): types [creature] with anyOf [{types: [artifact]}].
    const andTypes = st.filter?.types?.length && st.filter.anyOf?.length && st.filter.anyOf.every((x) => Object.keys(x).length === 1 && x.types?.length === 1) ? st.filter.anyOf.map((x) => x.types![0]!).join(' ') : undefined;
    const described = Object.keys(st).every((k) => ['affects', 'filter', 'power', 'toughness', 'cantBeBlocked', 'conditions', 'keywords', 'ifClassLevelAtLeast', 'ifYouControlAtLeast', 'ifCount'].includes(k))
      && [st.ifYouControlAtLeast, st.conditions?.length, st.ifCount].filter(Boolean).length <= 1
      && (!st.ifCount || !!COUNT_CONDITION_TEXT[st.ifCount.count])
      && (st.conditions?.length ?? 0) <= 1 && (st.conditions ?? []).every((c) => c in CONDITION_TEXT)
      && Object.keys(st.filter ?? {}).every((k) => ['types', 'subtypes', 'controller', 'other', 'token', 'equipped'].includes(k) || (k === 'anyOf' && !!andTypes))
      // Relentless Rats: "+1/+1 for each ..." (the same count for both).
      && (st.toughness === undefined || typeof st.toughness === 'number' || JSON.stringify(st.toughness) === JSON.stringify(st.power))
      && (st.power === undefined || typeof st.power === 'number' || (typeof st.power === 'object' && 'matching' in st.power && Object.keys(st.power).length === 1));
    const changes = st.power !== undefined || st.toughness !== undefined || st.cantBeBlocked || !!st.keywords?.length;
    if (described && changes && (st.affects === 'Self' || st.affects === 'EachMatching' || st.affects === 'EquippedCreature')) {
      // "-1/-0": a toughness of 0 takes the power's sign.
      const sign = (v: number, of = v) => `${of < 0 ? '-' : '+'}${Math.abs(v)}`;
      const one = st.affects !== 'EachMatching';
      const whom = st.affects === 'Self' ? 'this creature'
        : st.affects === 'EquippedCreature' ? (def.enchant ? 'enchanted creature' : 'equipped creature')
        : `${st.filter?.other ? 'other ' : ''}${andTypes ? `${andTypes} ` : ''}${st.filter?.subtypes?.length && !st.filter.types?.length ? kindText({ ...st.filter, other: undefined }, true) : subjectText({ ...st.filter, other: undefined, anyOf: undefined }, 'creature', true)}`;
      const each = typeof st.power === 'object' && 'matching' in st.power ? st.power.matching : undefined;
      // "For each other Rat you control" (a creature type alone reads as itself, not "Rat permanent").
      const eachText = each && each.subtypes?.length === 1 && Object.keys(each).every((k) => ['subtypes', 'controller', 'other'].includes(k))
        ? `${each.subtypes[0]}${each.controller === 'You' ? ' you control' : ''}`
        // Relentless Rats: "for each other creature on the battlefield named Relentless Rats".
        : each?.name && !each.controller ? `${subjectText({ ...each, other: undefined, name: undefined }, 'permanent')} on the battlefield named ${each.name}`
        : each ? subjectText({ ...each, other: undefined }, 'permanent') : '';
      const per = each ? ` for each ${each.other ? 'other ' : ''}${eachText}` : '';
      const p0 = typeof st.power === 'number' ? st.power : per ? 1 : 0;
      const t0 = typeof st.toughness === 'number' ? st.toughness : st.toughness !== undefined && per ? 1 : 0;
      const pt = st.power !== undefined || st.toughness !== undefined ? `${one ? 'gets' : 'get'} ${sign(p0)}/${sign(t0, t0 === 0 ? p0 : t0)}${per}` : '';
      const kws = (st.keywords ?? []).map((k) => keywordName(k).toLowerCase());
      const has = kws.length ? `${one ? 'has' : 'have'} ${kws.length > 2 ? `${kws.slice(0, -1).join(', ')}, and ${kws.at(-1)}` : kws.join(' and ')}` : '';
      const unblockable = st.cantBeBlocked ? "can't be blocked" : '';
      const text = `${whom} ${[pt, has, unblockable].filter(Boolean).join(' and ')}`;
      // Druid of the Spade: "As long as you control a token"; Fecund Greenshell: "As long as you control ten or more lands".
      const control = st.ifYouControlAtLeast;
      const controlled = control && (control.atLeast === 1
        ? aOrAn(subjectText(control.filter, 'permanent'))
        : `${SLOT_WORDS[control.atLeast] ?? control.atLeast} or more ${subjectText(control.filter, 'permanent', true)}`);
      const condition = st.conditions?.[0] ? CONDITION_TEXT[st.conditions[0]] : controlled ? `As long as you control ${controlled}, ` : st.ifCount ? COUNT_CONDITION_TEXT[st.ifCount.count]!(st.ifCount.atLeast) : undefined;
      const level = st.ifClassLevelAtLeast !== undefined ? `Level ${st.ifClassLevelAtLeast} — ` : '';
      parts.push(level + (condition ? `${condition}${text}` : capitalize(text)));
    }
    // Kitnap, Tractor Beam (an Aura's EquippedCreature is the permanent it enchants).
    if (st.controlAffected) parts.push('You control equipped creature');
    if (st.doesntUntap && st.affects === 'EquippedCreature') parts.push("Equipped creature doesn't untap during its controller's untap step");
  }
  for (const text of effectTexts(def.effects ?? [])) parts.push(capitalize(text));
  // Gift spells: what the promise adds, or what it does instead.
  if (def.giftEffects) {
    const base = new Set((def.effects ?? []).map((e) => JSON.stringify(e)));
    const added = def.giftEffects.filter((e) => !base.has(JSON.stringify(e)));
    const instead = added.length > 0 && def.giftEffects.length === added.length;
    if (added.length) parts.push(`If the gift was promised, ${instead ? 'instead ' : 'also '}${effectTexts(added).join(' and ')}`);
  }
  if (def.modes && def.chooseModes) {
    const { min, max, pawprints } = def.chooseModes;
    // The Seasons: "Choose up to five {P} worth of modes. You may choose the same mode more than once."
    if (pawprints) parts.push(`Choose up to ${SLOT_WORDS[max] ?? max} {P} worth of modes${def.chooseModes.repeat ? '. You may choose the same mode more than once' : ''}`);
    else parts.push(min === max ? `Choose ${min}` : max === def.modes.length ? `Choose ${min} or more` : `Choose ${min} to ${max}`);
  }
  const paws = def.chooseModes?.pawprints;
  for (const [i, mode] of (def.modes ?? []).entries()) parts.push(`${paws ? '{P}'.repeat(paws[i] ?? 0) : `Mode ${i + 1}`}: ${effectTexts(mode).join(' and ')}`);
  if (def.alternativeCost) {
    const alt = def.alternativeCost;
    const pay = [alt.mana, alt.life && `${alt.life} life`].filter(Boolean).join(' and ');
    const condition = alt.ifControls ? ` if you control a ${subjectText(alt.ifControls, 'permanent')}` : '';
    const instead = alt.effects ? `: ${effectTexts(alt.effects).join(' and ')}` : ' instead of its mana cost';
    parts.push(`${alt.label}: pay ${pay}${condition}${instead}`);
  }
  const triggers = def.triggers ?? [];
  // Eluge: "Whenever this enters or attacks, ...": an enters ability and an attacks ability that do the same thing read as one.
  const sameBody = (a: TriggerSpec, b: TriggerSpec) => JSON.stringify({ ...a, when: '' }) === JSON.stringify({ ...b, when: '' });
  const mergedAttack = new Set<number>();
  // Moonstone Harbinger, Wax-Wane Witness: "Whenever you gain or lose life during your turn".
  const selfOnly = (t: TriggerSpec) => !t.what || (t.what.self === true && Object.keys(t.what).length === 1);
  const mergedLife = new Set<number>();
  const mergedSacrifice = new Set<number>();
  for (const [i, t] of triggers.entries()) {
    const next = triggers[i + 1];
    if (t.when === 'EntersBattlefield' && selfOnly(t) && next?.when === 'Attacks' && selfOnly(next) && sameBody(t, next)) mergedAttack.add(i + 1);
    if (t.when === 'LifeGained' && next?.when === 'YouLoseLife' && sameBody(t, next)) mergedLife.add(i + 1);
    if (t.when === 'EntersBattlefield' && selfOnly(t) && next?.when === 'Sacrificed' && next.what?.self && Object.keys(next.what).length === 1 && sameBody({ ...t, what: undefined }, { ...next, what: undefined })) mergedSacrifice.add(i + 1);
  }
  for (const [i, t] of triggers.entries()) {
    if (mergedAttack.has(i) || mergedLife.has(i) || mergedSacrifice.has(i)) continue;
    const merged = mergedAttack.has(i + 1);
    const text = merged ? triggerText(t).replace(/\.$/, '').replace(/^When this enters/, 'Whenever this enters or attacks')
      : mergedLife.has(i + 1) ? triggerText(t).replace(/\.$/, '').replace(/^Whenever you gain life/, 'Whenever you gain or lose life')
      : mergedSacrifice.has(i + 1) ? triggerText(t).replace(/\.$/, '').replace(/^When this enters/, 'When this enters and when you sacrifice it')
      : triggerText(t).replace(/\.$/, '');
    // Sword of Fire and Ice: "Whenever equipped creature deals combat damage to a player" (an Aura's: "enchanted creature").
    if (t.what?.equippedBySource && Object.keys(t.what).length === 1 && text.startsWith('Whenever this or another permanent ')) {
      parts.push(text.replace('Whenever this or another permanent', `Whenever ${def.enchant ? 'enchanted' : 'equipped'} creature`));
      continue;
    }
    // A Class or other noncreature permanent isn't one of "this or another creature" (Gossip's Talent: "Whenever a creature you control enters").
    parts.push(!def.types.includes('creature') && t.what?.types?.includes('creature') ? text.replace('Whenever this or another creature', 'Whenever a creature') : text);
  }
  if (def.manaAbility?.scryOnCommanderType) parts.push('When this mana is spent on a creature sharing a type with your commander, scry 1');
  if (def.equip) parts.push(`Equip ${def.equip}`);
  if (def.flashback) parts.push(`Flashback ${def.flashback}`);
  if (def.ward) parts.push(`Ward {${def.ward}}`);
  // Gev, Scaled Scorch: "Ward—Pay 2 life."
  if (def.wardLife) parts.push(`Ward—Pay ${def.wardLife} life`);
  // "An artifact or creature", "a legendary creature".
  const costSubject = (f: ObjectFilter) => {
    const noun = `${f.supertypes?.includes('Legendary') ? 'legendary ' : ''}${f.anyOf ? f.anyOf.map((alt) => subjectText(alt, 'permanent')).join(' or ') : subjectText(f, 'permanent')}`;
    return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
  };
  if (def.kicker) parts.push(def.kickerSacrifice ? `Kicker—${def.kickerReturnsToHand ? 'Return' : 'Sacrifice'} ${costSubject(def.kickerSacrifice)}` : `Kicker ${def.kicker}`);
  const sac = def.additionalCost?.sacrifice;
  if (sac) parts.push(`As an additional cost, sacrifice ${costSubject(sac)}${def.additionalCost?.orMana ? ` or pay ${def.additionalCost.orMana}` : ''}`);
  // Feed the Cycle: "As an additional cost to cast this spell, forage or pay {B}."
  if (def.additionalCost?.forage) parts.push(`As an additional cost, forage${def.additionalCost.orMana ? ` or pay ${def.additionalCost.orMana}` : ''} (exile three cards from your graveyard or sacrifice a Food)`);
  if (def.multikicker) parts.push(`Multikicker ${def.multikicker}`);
  if (def.offspring) parts.push(`Offspring ${def.offspring}`);
  if (def.vanishing) parts.push(`Vanishing ${def.vanishing}`);
  if (def.gift) parts.push(`Gift ${GIFT_NAMES[def.gift]}`);
  if (def.escalateTapCreature) parts.push('Escalate: tap an untapped creature you control for each mode beyond the first');
  if (def.modeCosts) parts.push(`Tiered: each mode costs ${def.modeCosts.join(', ')} more`);
  if (def.convoke) parts.push('Convoke');
  if (def.delve) parts.push('Delve');
  if (def.rebound) parts.push('Rebound');
  if (def.unearth) parts.push(`Unearth ${def.unearth}`);
  if (def.notBuilt) {
    parts.push(
      def.types.includes('land')
        ? "Not built yet: can't be played"
        : "Not built yet: can't be cast",
    );
  }
  // A Class reads level by level (Artist's Talent: its level 1 trigger, then "Level 2 — ...", then "Level 3 — ...").
  if (def.subtypes?.includes('Class')) {
    const levelOf = (text: string) => Number(/^Level (\d+) — /.exec(text)?.[1] ?? /^When this Class becomes level (\d+)/.exec(text)?.[1] ?? 0);
    parts.sort((a, b) => levelOf(a) - levelOf(b));
  }
  let body = parts.join('. ');
  // An Aura's "equipped creature" is the one it enchants.
  if (def.subtypes?.includes('Aura')) body = body.replace(/([Ee])quipped creature/g, (_, e: string) => (e === 'E' ? 'Enchanted ' : 'enchanted ') + (def.enchant?.types?.length === 1 && def.enchant.types[0] === 'creature' && !def.enchant.anyOf ? 'creature' : 'permanent'));
  // A characteristic-defining ability (rule 604.3): Burrowguard Mentor's "power and toughness are each equal to the number of creatures you control".
  const counted = def.powerFromCount && COUNT_TEXT[def.powerFromCount];
  const stats = !def.types.includes('creature') ? '' : counted && def.toughnessFromCountPlus === 0 ? '*/*' : counted && def.toughnessFromCountPlus === undefined ? `*/${def.toughness}` : `${def.power}/${def.toughness}`;
  const cda = !counted ? '' : def.toughnessFromCountPlus === 0 ? `This creature's power and toughness are each equal to the number of ${counted}.` : def.toughnessFromCountPlus === undefined ? `This creature's power is equal to the number of ${counted}.` : '';
  return [stats, cda, body && `${body}.`].filter(Boolean).join(' ');
}

const STEP_NAMES: Record<string, string> = {
  untap: 'Untap',
  upkeep: 'Upkeep',
  draw: 'Draw',
  main1: 'Main phase 1',
  beginCombat: 'Beginning of combat',
  declareAttackers: 'Declare attackers',
  declareBlockers: 'Declare blockers',
  combatDamage: 'Combat damage',
  endCombat: 'End of combat',
  main2: 'Main phase 2',
  end: 'End step',
  cleanup: 'Cleanup',
};

export function stepName(step: string): string {
  return STEP_NAMES[step] ?? step;
}

export function cardName(s: GameState, id: string | undefined): string {
  if (!id) return 'a card';
  if (id === '@monarch') return 'The monarch';
  const c = s.cards[id], def = c ? currentDefinition(s,c) : undefined;
  return (c?.zone === 'stack' && c.adventureSpell ? def?.adventure?.name : def?.name.split(' // ')[0]) ?? id;
}

export function targetName(s: GameState, t: Target, viewer?: string): string {
  if (t.kind === 'none') return 'no target';
  if (t.kind === 'player') return t.player === viewer ? 'you' : t.player;
  if (t.kind === 'ability') {
    const item = s.stack.find((item) => item.kind === 'ability' && item.id === t.ability);
    return item?.kind === 'ability' ? cardName(s, item.source) + ' ability' : 'an ability';
  }
  return cardName(s, t.card);
}

/** One line per notable event, or null for events not worth showing. */
export function describe(s: GameState, e: GameEvent, viewer?: string): string | null {
  const who = (p: string) => (p === viewer ? 'You' : p);
  switch (e.type) {
    case 'BecameCopy': return cardName(s,e.card) + ' becomes a copy of ' + e.name + '.';
    case 'CopyEnded': return cardName(s,e.card) + ' returns to its original form.';
    case 'DieRolled': return `${who(e.player)} ${e.player === viewer ? 'roll' : 'rolls'} a d${e.sides}: ${e.result}.`;
    case 'CoinFlipped': return `${who(e.player)} ${e.player === viewer ? (e.won ? 'win' : 'lose') : (e.won ? 'wins' : 'loses')} a coin flip.`;
    case 'MonarchChanged': return `${who(e.player)} ${e.player === viewer ? 'become' : 'becomes'} the monarch.`;
    case 'TurnChanged':
      return `\n===== Turn ${e.turnNumber}: ${e.activePlayer === viewer ? 'your' : `${e.activePlayer}'s`} turn =====`;
    case 'CardDrawn':
      if (!viewer) return null;
      return e.card ? `${who(e.player)} drew ${cardName(s, e.card)}.` : `${who(e.player)} drew a card.`;
    case 'SpellCast': {
      const targets = e.targets.length ? ` targeting ${e.targets.map((t) => targetName(s, t, viewer)).join(', ')}` : '';
      if (e.faceDown) return `${who(e.player)} cast a face-down creature spell.`;
      return `${who(e.player)} cast ${cardName(s, e.card)}${targets}.`;
    }
    case 'AbilityTriggered': {
      const targets = e.targets.length ? ` targeting ${e.targets.map((t) => targetName(s, t, viewer)).join(', ')}` : '';
      return `  ${cardName(s, e.card)} triggers (${who(e.controller)})${targets}.`;
    }
    case 'AbilityActivated': {
      const targets = e.targets.length ? ` targeting ${e.targets.map((t) => targetName(s, t, viewer)).join(', ')}` : '';
      return `${who(e.controller)} activated ${cardName(s, e.card)}${targets}.`;
    }
    case 'Decided':
      return `  ${who(e.player)} ${e.accepted ? 'chose yes' : 'chose no'} for ${cardName(s, e.card)}.`;
    case 'Surveiled':
      if (e.scry) return `  ${who(e.player)} scried${e.toGraveyard ? ', putting a card on the bottom' : ', keeping the card on top'}.`;
      return `  ${who(e.player)} surveiled${e.toGraveyard ? `, putting ${cardName(s, e.card)} into the graveyard` : ', keeping the card on top'}.`;
    case 'CommanderZoneChosen':
      return e.toCommand
        ? `  ${who(e.player)} put ${cardName(s, e.card)} into the command zone.`
        : `  ${who(e.player)} left ${cardName(s, e.card)} in the ${e.from}.`;
    case 'LegendChosen':
      return `  Legend rule: ${who(e.player)} ${e.player === viewer ? 'keep' : 'keeps'} ${cardName(s, e.kept)}.`;
    case 'Mulliganed':
      return `${who(e.player)} took a mulligan${e.taken > 1 ? ` (${e.taken} so far)` : ''} and drew a new hand.`;
    case 'HandKept': {
      const kept = e.player === viewer ? 'kept' : 'keeps';
      if (e.taken === 0) return `${who(e.player)} ${kept} the opening hand.`;
      return `${who(e.player)} ${kept} after ${e.taken} mulligan${e.taken === 1 ? '' : 's'}.`;
    }
    case 'MulliganDeclared':
      return `${who(e.player)} will take a mulligan (once everyone has decided).`;
    case 'CardsBottomed':
      return `  ${who(e.player)} put ${e.count === 1 ? 'a card' : `${e.count} cards`} on the bottom of the library.`;
    case 'TokenCreated':
      return `  ${who(e.controller)} created a ${cardName(s, e.card)} token.`;
    case 'Foraged':
      return `  ${who(e.player)} ${e.player === viewer ? 'forage' : 'forages'}${e.sacrificed ? `, sacrificing ${cardName(s, e.sacrificed)}` : `, exiling ${(e.exiled ?? []).map((id) => cardName(s, id)).join(', ')} from ${e.player === viewer ? 'your' : 'their'} graveyard`}.`;
    case 'GiftGiven':
      return `  ${who(e.to)} ${e.to === viewer ? 'get' : 'gets'} the gift ${e.player === viewer ? 'you' : e.player} promised with ${cardName(s, e.card)} (${GIFT_NAMES[e.gift]}).`;
    case 'CountersAdded':
      return `  ${cardName(s, e.card)} gets ${countersText(e.amount, e.counter)}.`;
    case 'CountersRemoved':
      return `  ${cardName(s, e.card)} loses ${countersText(e.amount, e.counter)}.`;
    case 'LandPlayed': return '';
    // A revealed card: every player sees which (by its definition, since others may not know the card itself).
    case 'CardRevealed': return `  ${who(e.player)} ${e.lookedAt ? (e.player === viewer ? 'look at' : 'looks at') : e.player === viewer ? 'reveal' : 'reveals'} ${s.cardDefs[e.defId]?.name ?? cardName(s, e.card)}.`;
    case 'FaceDownExiled': return '  ' + who(e.player) + ' exiles a card face down.';
    case 'Foretold':
      return `  ${who(e.player)} foretold a card.`;
    case 'PhasedOut':
      return `  ${cardName(s, e.card)} phased out.`;
    case 'PhasedIn':
      return `  ${cardName(s, e.card)} phased in.`;
    case 'AbilityCountered':
      return `  ${cardName(s, e.source)} ability is countered.`;
    case 'SpellCountered':
      return `  ${cardName(s, e.card)} is countered by ${cardName(s, e.by)}.`;
    case 'ControlChanged':
      return `  ${who(e.controller)} ${e.controller === viewer ? 'gain' : 'gains'} control of ${cardName(s, e.card)}.`;
    case 'Attached':
      return e.creature
        ? `  ${cardName(s, e.equipment)} is attached to ${cardName(s, e.creature)}.`
        : `  ${cardName(s, e.equipment)} becomes unattached.`;
    case 'StackItemResolved':
      return e.fizzled ? `${cardName(s, e.card)} has no legal targets and does nothing.` : null;
    case 'CardMoved':
      if (e.from === 'hand' && e.to === 'battlefield') return `${who(e.owner)} played ${cardName(s, e.card)}.`;
      if (e.from === 'graveyard' && e.to === 'hand') return `  ${cardName(s, e.card)} returns to ${who(e.owner)}${e.owner === viewer ? 'r' : "'s"} hand.`;
      if (e.from === 'graveyard' && e.to === 'battlefield') return `  ${cardName(s, e.card)} returns to the battlefield.`;
      if (e.from === 'battlefield' && e.to === 'exile') return `  ${cardName(s, e.card)} is exiled.`;
      if (e.from === 'exile' && e.to === 'battlefield') return `  ${cardName(s, e.card)} returns from exile.`;
      if (e.from === 'library' && e.to === 'exile') return `  ${cardName(s, e.card)} is exiled from the top of the library.`;
      if (e.from === 'library' && e.to === 'graveyard') return `  ${cardName(s, e.card)} is milled.`;
      return null;
    case 'OptionChosen':
      return `  ${who(e.player)} chose ${e.option} for ${cardName(s, e.card)}.`;
    case 'Prepared':
      return `  ${cardName(s, e.card)} is prepared.`;
    case 'Unprepared':
      return null;
    case 'TurnedFaceDown':
      return `${cardName(s, e.card)} was turned face down.`;
    case 'TurnedFaceUp':
      return `${who(e.player)} turned ${s.cardDefs[e.defId]?.name ?? 'a creature'} face up.`;
    case 'Transformed':
      return `  ${cardName(s, e.card)} transforms.`;
    case 'SpellCopied':
      return `  ${e.player === viewer ? 'You copy' : `${e.player} copies`} ${cardName(s, e.original)}.`;
    case 'CreatureEnteredAttacking':
      return `  ${cardName(s, e.card)} enters tapped and attacking ${e.defender === viewer ? 'you' : e.defender}.`;
    case 'AttackDeclared':
      return `  ${cardName(s, e.attacker)} attacks ${e.defendingPlayer === viewer ? 'you' : e.defendingPlayer}.`;
    case 'BlockDeclared':
      return `  ${cardName(s, e.blocker)} blocks ${cardName(s, e.attacker)}.`;
    case 'DamageDealt':
      return `  ${cardName(s, e.source)} deals ${e.amount} damage to ${targetName(s, e.target, viewer)}.`;
    case 'CreatureDied':
      return `  ${cardName(s, e.card)} dies.`;
    case 'PermanentDestroyed':
      return `  ${cardName(s, e.card)} is destroyed.`;
    case 'Regenerated':
      return `  ${cardName(s, e.card)} regenerates.`;
    case 'LifeChanged':
      return `  ${who(e.player)}: ${e.from} -> ${e.to} life.`;
    case 'PlayerEliminated':
      return `*** ${who(e.player)} ${e.player === viewer ? 'lose' : 'loses'} the game (${
        {
          life: 'no life left',
          poison: 'ten poison counters',
          emptyLibrary: 'drew from an empty library',
          conceded: 'conceded',
          commanderDamage: '21 commander damage',
          effect: 'a card says so',
        }[e.reason]
      }).`;
    case 'GameEnded':
      return `\n*** Game over. ${e.winner === null ? 'It is a draw.' : e.winner === viewer ? 'You win!' : `${e.winner} wins.`}`;
    default:
      return null;
  }
}

/** An emblem's static ability, in words ("Creatures you control get +2/+2 and have flying."). */
function emblemText(st: EffectSpec['emblemStatic']): string {
  if (!st) return '';
  // Ral, Crackling Wit: "Instant and sorcery spells you cast have storm."
  if (st.yourInstantsAndSorceriesHave) return `Instant and sorcery spells you cast have ${st.yourInstantsAndSorceriesHave.keywords.map((k) => k.toLowerCase()).join(' and ')}.`;
  const p = typeof st.power === 'number' ? st.power : 0, t = typeof st.toughness === 'number' ? st.toughness : 0;
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const parts = [p || t ? `get ${sign(p)}/${sign(t)}` : '', st.keywords?.length ? `have ${st.keywords.map((k) => k.toLowerCase()).join(' and ')}` : ''].filter(Boolean);
  return `${st.filter ? subjectText(st.filter, 'permanent', true) : 'Permanents'} ${parts.join(' and ')}.`.replace(/^./, (c) => c.toUpperCase());
}
