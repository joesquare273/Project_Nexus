// Core engine types. Everything here is plain, serializable data so a game
// can be cloned, sent over the wire, saved, and replayed.
//
// N-player rule (PRD 7.1): never assume a fixed player count. Per-player
// values live in maps keyed by PlayerId, and "opponents" is always a list.

import type { FormatConfig } from './format.ts';

export type PlayerId = string;
export type InstanceId = string;
export type CardDefId = string;

export const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;
export type Color = (typeof COLORS)[number];

/** Mana a source can produce: a color or colorless. */
export const MANA_TYPES = [...COLORS, 'C'] as const;
export type ManaType = (typeof MANA_TYPES)[number];
export type ManaPool = Record<ManaType, number>;

/** A parsed mana cost such as {2}{R}{W} -> { generic: 2, R: 1, W: 1 }. */
/** `x` counts {X} symbols. */
/**
 * BecomeCreature: the creature a permanent becomes, in addition to its other
 * types ("this land becomes a 2/3 white and blue Bird creature with flying").
 * `colors` replace its colors; `keywords` and `statics` are added while it lasts.
 */
export interface Animation {
  power: number;
  toughness: number;
  subtypes?: string[];
  colors?: Color[];
  keywords?: Keyword[];
  /** Abilities it has while animated ("During your turn, this creature has first strike": Restless Spire). */
  statics?: StaticSpec[];
  /** Triggered abilities it has while animated ("Whenever you cast an instant or sorcery spell, this creature gets +1/+0": Great Hall of the Biblioplex). */
  triggers?: TriggerSpec[];
  /** BecomeCreature: only "if this land isn't a creature" (Great Hall of the Biblioplex). */
  onlyIfNotCreature?: boolean;
  untilEndOfTurn?: boolean;
  /** It loses its other creature types (Fractalize: "It loses all other colors and creature types"). */
  replaceCreatureTypes?: boolean;
  /**
   * Set by the engine as the effect applies, never in card data: the abilities it gives ("becomes a 2/3 Bird with
   * flying") have this timestamp (rule 613.7a), so a "loses all abilities" effect removes them only if it's newer.
   */
  timestamp?: number;
}

/** What a creature tapped for convoke pays for: one mana of one of its colors, or one generic mana. */
export type ConvokePayment = 'W' | 'U' | 'B' | 'R' | 'G' | 'generic';

/** The colors with Phyrexian symbols other than {B/P} ({W/P}, {U/P}, {R/P}, {G/P}). */
export const PHYREXIAN_COLORS = ['W', 'U', 'R', 'G'] as const;
export type PhyrexianColor = (typeof PHYREXIAN_COLORS)[number];
export type ManaCost = { generic: number; x?: number; /** {B/P}: how many of the {B} may be paid with 2 life each instead. */ phyrexianB?: number; /** {W/P}, {U/P}, {R/P}, {G/P}: how many of that color may be paid with 2 life each instead (rule 107.4f). */ phyrexian?: Partial<Record<PhyrexianColor, number>>; /** Hybrid symbols ({U/R}): each is paid with either color (rule 107.4e). */ hybrid?: [ManaType, ManaType][]; /** Monocolored hybrid ({2/W}): each is paid with that color or with two generic mana (rule 107.4e); mana value 2. */ monoHybrid?: ManaType[] } & Partial<Record<ManaType, number>>;

/**
 * What some mana can only be spent on: artifact spells (Steelswarm Operator), abilities of artifact sources, spells cast
 * from anywhere other than your hand (Mmmenon), or creature spells ("Spend this mana only to cast a creature spell":
 * Bloomburrow's Villages).
 */
/**
 * What a gift gives the promised opponent (rule 702.174): a card to draw, a Food, a tapped 1/1 blue Fish, a Treasure,
 * an 8/8 blue Octopus (Octomancer), or an extra turn after this one (Perch Protection).
 */
export type GiftKind = 'card' | 'food' | 'tappedFish' | 'treasure' | 'octopus' | 'extraTurn';
export type ManaRestriction = 'artifactSpell' | 'artifactAbility' | 'notFromHand' | 'planeswalkerSpell' | 'instantOrSorcerySpell' | 'bigOrXSpell' | 'xCost' | 'creatureSpell'
  /** Helga, Skittish Seer: "only to cast creature spells with mana value 4 or greater or creature spells with {X} in their mana costs". */
  | 'bigOrXCreatureSpell'
  /**
   * Secluded Courtyard, on its mana ability: "Spend this mana only to cast a creature spell of the chosen type or
   * activate an ability of a creature source of the chosen type". The mana goes to the pool `creatureType:<type>`
   * for the type its source chose as it entered.
   */
  | 'chosenCreatureType'
  /** The pool of mana only creature spells and creature sources of this creature type can spend (Secluded Courtyard). */
  | `creatureType:${string}`;

/**
 * Card types (rule 300.1). Kindred (rule 308) is always printed with another type ("Kindred Enchantment — Eldrazi
 * Aura", "Kindred Sorcery — Shapeshifter"); its subtypes are creature types, and it never makes an object a creature.
 */
export const CARD_TYPES = ['land', 'creature', 'artifact', 'enchantment', 'planeswalker', 'instant', 'sorcery', 'kindred'] as const;
export type CardType = (typeof CARD_TYPES)[number];

/**
 * Groupings of card types that rules and card text refer to: a permanent
 * (land, creature, artifact, enchantment) stays on the battlefield; a
 * nonpermanent (instant, sorcery) does its effect and goes to the graveyard;
 * a spell is any card that's cast, which is everything but lands.
 */
export const CARD_CATEGORIES = ['permanent', 'nonpermanent', 'spell'] as const;
export type CardCategory = (typeof CARD_CATEGORIES)[number];

export const SUPERTYPES = ['Basic', 'Legendary', 'Snow'] as const;
export type Supertype = (typeof SUPERTYPES)[number];

export const KEYWORDS = [
  'Flying',
  'Reach',
  'Vigilance',
  'Haste',
  'Flash',
  'FirstStrike',
  'DoubleStrike',
  'Menace',
  /** Shadow (rule 702.28): it can block or be blocked by only creatures with shadow. */
  'Shadow',
  /** Decayed (rule 702.147): it can't block, and "when this creature attacks, sacrifice it at end of combat" (added to its triggers by currentDefinition). */
  'Decayed',
  /** Prowess (rule 702.108): "Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn" (added to its triggers by currentDefinition). */
  'Prowess',
  /** Increment: "Whenever you cast a spell, if the amount of mana you spent to cast it is greater than this creature's power or toughness, put a +1/+1 counter on this creature" (added to its triggers by currentDefinition). */
  'Increment',
  /** Cascade (rule 702.85): "When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order" (added to its triggers by currentDefinition). */
  'Cascade',
  /** Storm (rule 702.40): "When you cast this spell, copy it for each spell cast before it this turn. You may choose new targets for the copies" (added to its triggers by currentDefinition). */
  'Storm',
  /** Split second (rule 702.61): while this spell is on the stack, players can't cast spells or activate abilities that aren't mana abilities. */
  'SplitSecond',
  /** Demonstrate (rule 702.144): "When you cast this spell, you may copy it. If you do, choose an opponent to also copy it" (added to its triggers by currentDefinition). */
  'Demonstrate',
  'Lifelink',
  /** Infect (rule 702.90): damage to players is dealt as poison counters, damage to creatures as -1/-1 counters. */
  'Infect',
  'Trample',
  'Deathtouch',
  'Indestructible',
  /** Can't be the target of spells or abilities your opponents control. */
  'Hexproof',
  /** Can't be the target of spells or abilities. */
  'Shroud',
  /** Can't be blocked as long as the defending player controls a nonbasic land. */
  'NonbasicLandwalk',
  /** Can be blocked only by artifact creatures and creatures that share a color with it (rule 702.13). */
  'Intimidate',
  /** Can't be blocked as long as the defending player controls an Island (rule 702.14). */
  'Islandwalk',
  /** Can't attack (rule 702.3). */
  'Defender',
  /**
   * Protection from a color (rule 702.16): damage from sources of that color
   * is prevented, and it can't be blocked by, targeted by, or enchanted or
   * equipped by anything of that color.
   */
  'ProtectionFromWhite',
  'ProtectionFromBlue',
  'ProtectionFromBlack',
  'ProtectionFromRed',
  'ProtectionFromGreen',
  /** Protection from creatures (Spirit Mantle). */
  'ProtectionFromCreatures',
  /**
   * Myriad (rule 702.116a): "Whenever this creature attacks, for each opponent other than defending player, you may
   * create a token that's a copy of this creature that's tapped and attacking that player or a planeswalker they
   * control. If one or more tokens are created this way, exile the tokens at end of combat" (added to its triggers by
   * currentDefinition; each instance triggers separately, rule 702.116b).
   */
  'Myriad',
  /**
   * Melee (rule 702.121a): "Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you
   * attacked with a creature this combat." Each instance triggers separately (rule 702.121b), including instances
   * other effects give it (Depthshaker Titan); the triggers are made in triggers.ts from `Characteristics.melee`.
   */
  'Melee',
  /**
   * Changeling (rule 702.73a): "This object is every creature type." A characteristic-defining ability that works in
   * every zone (rule 604.3), so a changeling card in your hand or graveyard is a Dragon, an Elf and every other creature
   * type too (`isEveryCreatureType` in cardface.ts). Only a creature or a kindred object has creature types (rule 205.3d).
   */
  'Changeling',
] as const;
export type Keyword = (typeof KEYWORDS)[number];

/**
 * How a physical card looks (it has no effect on the rules): plain foil,
 * surge foil, or a set's special foil (Final Fantasy's Chocobo Track foil).
 * Non-foil cards have none.
 */
export const CARD_FINISHES = ['foil', 'surge', 'chocobotrack'] as const;
export type CardFinish = (typeof CARD_FINISHES)[number];

/**
 * Counters other than +1/+1 counters, which are `counters` (rule 122). A
 * shield counter prevents damage or destruction once; a stun counter stops
 * the next untap; a flying counter grants flying.
 */
export const COUNTER_KINDS = ['shield', 'stun', 'flying', 'indestructible', 'page', 'soul', 'lore', 'charge', 'vow', 'cell', 'finality', 'story', '-1/-1', 'point', 'blight', 'hatchling', 'loyalty', 'time', 'study', 'growth', /** Hoarder's Overflow. */ 'stash', /** Eluge, the Shoreless Sea. */ 'flood', /** Wishing Well. */ 'coin', /** Stocking the Pantry. */ 'supply'] as const;
export type CounterKind = (typeof COUNTER_KINDS)[number];
/** Any counter: '+1/+1' or a named kind. */
export type AnyCounter = '+1/+1' | CounterKind;
/** One counter removed to pay a cost: from which permanent, and its kind. */
export interface CounterRemoval { card: InstanceId; kind: AnyCounter }
/** Counters of one kind on one permanent that a cost could remove. */
export interface CounterPoolEntry { card: InstanceId; kind: AnyCounter; count: number }

// ---------------------------------------------------------------------------
// Card data (PRD 10)
// ---------------------------------------------------------------------------

export const TARGET_KINDS = [
  'AnyTarget',
  'EachOpponent',
  'EachOpponentCreature',
  'EachCreatureYouControl',
  'EachPlayer',
  'OpponentCreature',
  'TargetCreature',
  'TargetOpponent',
  'TargetPlayer',
  /** A permanent matching the effect's `filter`, e.g. "target nonland permanent an opponent controls". */
  'TargetPermanent',
  /** A card in a graveyard matching `filter` ("target creature card from your graveyard"). */
  'TargetCardInGraveyard',
  /** A spell on the stack matching `filter` ("counter target noncreature spell"). */
  'TargetSpell',
  /** An activated or triggered ability on the stack, identified separately from its source. */
  'TargetAbility',
  /** A spell matching `filter`, or an activated or triggered ability ("counter target activated ability, triggered ability, or noncreature spell"). */
  'TargetSpellOrAbility',
  /** A spell, a nonland permanent, or a card in a graveyard (Endless Detour). */
  'TargetSpellPermanentOrGraveyardCard',
  /** The same object (or player) the previous chosen target picked ("it", "that creature"). */
  'PreviousTarget',
  /** The controller of the previous chosen target ("that creature's controller"). */
  'PreviousTargetController',
  /** The player the triggering creature attacked, or the player it dealt combat damage to (attack and combat damage triggers). */
  'DefendingPlayer',
  /** Tokens created earlier in the same spell or ability ("then attach this to it"). */
  'CreatedTokens',
  /** The card the ability belongs to. Abilities only. */
  'This',
  /** This card, if it went from the battlefield to a graveyard since the ability triggered ("when enchanted creature dies, return this card to its owner's hand"). */
  'ThisCardFromBattlefield',
  /** The object the trigger event happened to ("attach this Equipment to it"). Triggered abilities only. */
  'TriggeringObject',
  /** The card the trigger event happened to, in the graveyard it went to ("return it to the battlefield"). */
  'TriggeringCard',
  /** Every object a "one or more" trigger event happened to that's still on the battlefield ("tap those creatures": Tamiyo). */
  'TriggeringObjects',
  /** Every permanent matching the effect's `filter` ("destroy all artifacts", "exile all creatures"). */
  'AllPermanents',
  'You',
  /** The player whose turn it is ("at the beginning of each opponent's end step, that player ..."). */
  'ActivePlayer',
  /** The players who chose at least one card in the last choice ("each player who discarded a card this way"). */
  'EachPlayerWhoChose',
  'EachOpponentWhoChose',
  /** Opponents who chose nothing in the last choice ("each opponent who doesn't [sacrifice]"). */
  'EachOpponentWhoDidNotChoose',
  /** "Each opponent who lost life this turn". */
  'EachOpponentWhoLostLifeThisTurn',
  /** The creature the source Equipment is attached to ("put a +1/+1 counter on this creature" in a granted ability). */
  'EquippedCreature',
  /** The controller of the triggering object ("deals 1 damage to that player"). */
  'SubjectController',
  /** Each opponent other than the one the triggering creature attacked or damaged ("each other opponent"). */
  'EachOtherOpponent',
  /** An opponent chosen at random as the effect happens (Vial Smasher). */
  'RandomOpponent',
  /** Each creature controlled by the player the previous chosen target picked ("each creature target player controls"). */
  'CreaturesPreviousTargetControls',
  /** Every card in every graveyard matching `filter` ("all creature cards from all graveyards"). */
  'AllGraveyardCards',
  /** The creatures that convoked the spell (Lethal Scheme). */
  'ConvokedCreatures',
  /** The permanents chosen by the last ChoosePermanent with `choiceThen: 'mark'` that are still on the battlefield. */
  'ChosenCards',
  /** A card in exile linked to this permanent ("target creature card exiled with The Darkness Crystal"), matching `filter`. */
  'TargetCardExiledWithSource',
  /** A face-up exiled card with warp (Blade of the Swarm). */
  'TargetExiledCardWithWarp',
  /** A card still in exile from those listed in `exiledThisWay` ("target creature card exiled this way": Espers to Magicite's reflexive trigger), matching `filter`. */
  'TargetCardExiledThisWay',
] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

/** Target kinds chosen when a spell is cast or an ability is put on the stack. The rest are computed. */
export const CHOSEN_TARGET_KINDS: readonly TargetKind[] = [
  'AnyTarget',
  'OpponentCreature',
  'TargetCreature',
  'TargetOpponent',
  'TargetPlayer',
  'TargetPermanent',
  'TargetCardInGraveyard',
  'TargetAbility',
  'TargetSpellOrAbility',
  'TargetSpell',
  'TargetSpellPermanentOrGraveyardCard',
  'TargetCardExiledWithSource',
  'TargetExiledCardWithWarp',
  'TargetCardExiledThisWay',
];

export const EFFECT_KINDS = [
  /** "Return all [filter] cards from your graveyard to the battlefield" (Splendid Reclamation; `entersTapped`, `keywords` until end of turn: Wake the Past). */
  'ReturnAllFromGraveyard',
  /** "You may play an additional land this turn" (Hearthhull, the Worldseed). */
  'AdditionalLandThisTurn',
  /** Each permanent matching `filter` deals damage equal to its power to the target (Bartz and Boko's Birds). */
  'EachMatchingDealsDamage',
  /** Roll a die with `amount` sides; later effects can use the result (`{ of: 'dieRoll' }`). */
  'RollDie',
  /** Put your commander from the command zone into your hand (Command Beacon); with two, you choose. */
  'CommanderToHand',
  /**
   * Look at the top `amount` cards of your library; you may put one (or with
   * `anyNumber`, any number) matching `filter` into your hand or onto the
   * battlefield (`lookTo`), then the rest go on the bottom in a random order.
   */
  'LookAtTopPutMatching',
  /** Destroy up to one Equipment attached to the previous target, chosen as it resolves (Light of Judgment). */
  'DestroyAttachedEquipment',
  /** Each target player exiles the top `amount` cards of their library, face up. */
  'ExileTopOfLibrary',
  /** Reveal the top card of your library and put it into your hand; you lose life equal to its mana value (Dark Confidant). */
  'RevealTopToHandLoseLife',
  /** Keen Duelist: you and the target opponent each reveal your top card, each lose life equal to the mana value of the other's card, and each put yours into your hand. */
  'KeenDuel',
  /** Final Act: "Each opponent loses all counters" (their poison counters, the only player counters here). */
  'OpponentsLoseAllCounters',
  /** Run Behind: the target's owner puts it on the top or bottom of their library, their choice. */
  'OwnerPutsOnTopOrBottom',
  /** Wisdom of Ages: "You have no maximum hand size for the rest of the game." */
  'NoMaximumHandSizeForGame',
  /** Final Act: exile every graveyard. */
  'ExileAllGraveyards',
  /** Animate Dead: "When this Aura leaves the battlefield, that creature's controller sacrifices it." */
  'SacrificeAnimatedCreature',
  /** Animate Dead's "when this Aura enters" trigger: return the creature card it enchants to the battlefield under your control, attached. */
  'ReturnEnchantedCard',
  /** Inkshield: prevent all combat damage to you this turn; for each 1 prevented, create `token`. */
  'PreventCombatDamageToYouMakeTokens',
  /**
   * Meld (rule 701.42): if you own and control this permanent and a creature
   * named its meld partner, exile both, then put them onto the battlefield as
   * one melded permanent (the card with `meld` shows its melded face).
   */
  'Meld',
  /** Return `amount` (default 1) cards matching `filter` from your graveyard to your hand, your choice (not targeted). */
  'ReturnFromGraveyardToHand',
  'AnimateVehicle',
  /** Each target player takes an extra turn after this one (rule 500.7: the most recent extra turn is taken first). */
  'ExtraTurn',
  /**
   * "Any player may pay half their life, rounded up. If a player does,
   * counter this spell": each opponent in turn order may pay, for the spell
   * that triggered it (Temporal Extortion).
   */
  'PayHalfLifeToCounter',
  /**
   * Search the target opponent's library for a card matching `filter` and
   * exile it face down; you may look at it and play it for as long as it
   * stays exiled. Then that player shuffles (Praetor's Grasp).
   */
  'SearchLibraryToExileFaceDown',
  /** Search your library for a card matching the filter, exile it, then shuffle; you may cast it without paying its mana cost (Bring to Light). */
  'SearchLibraryToExileCastFree',
  /** Sylvan Library: choose two cards in your hand drawn this turn; for each, pay 4 life or put it on top of your library. */
  'ChooseDrawnPayLifeOrTop',
  /** Deflecting Palm: the next time a source of your choice would deal damage to you this turn, prevent it; this deals that much to the source's controller. */
  'DeflectNextDamageFromChosenSource',
  /** "Sacrifice it": the object (`This`, with `sameObject`) is sacrificed by its controller (evoke). */
  'SacrificeIt',
  /** Turn this double-faced permanent over (rule 701.28); "you may" with `optional`. Nothing happens without a back face. */
  'Transform',
  /**
   * "Exile it, then return it to the battlefield under its owner's control":
   * a new object. With `transformed`, it returns back face up; otherwise
   * front face up.
   */
  'ExileAndReturn',
  'FlipCoin',
  'ReflexiveTrigger',
  /**
   * Forage (rule 701.61): "exile three cards from your graveyard or sacrifice a Food", chosen as it resolves (the
   * `forage` choice). `optional`: "you may forage"; "If you do" is `ifChose: 'any'` on the effects after it.
   */
  'Forage',
  /**
   * Osteomancer Adept: "Until end of turn, you may cast creature spells from your graveyard by foraging in addition to
   * paying their other costs. If you cast a spell this way, that creature enters with a finality counter on it."
   * (`PlayerState.forageCastTurn`; the casts are `CastSpell` with `forageCast`.)
   */
  'ForageCastFromGraveyard',
  /** Choose up to amount matching permanents on resolution; put a +1/+1 counter on each. */
  'ChooseCounterRecipients',
  'BecomeMonarch',
  'ExileUntilOpponentMonarch',
  'ChooseFate',
  'DistributeCounters',
  /**
   * "Deals `amount` damage divided as you choose among any number of targets":
   * with `amongTargets`, the split is announced with the targets (`division`,
   * rules 601.2d and 603.3d) and each still-legal target gets its share.
   * Without it, the controller assigns it one point at a time on resolution
   * among creatures matching `filter` (no built card does this).
   */
  'DivideDamage',
  /** Each target player puts all the cards from their graveyard on the bottom of their library in a random order. */
  'GraveyardToLibraryBottom',
  /** Put the target card into its owner's library `amount`th from the top (God-Eternal Bontu: third). */
  'PutIntoLibraryNthFromTop',
  /** Each target player discards a card or sacrifices a permanent, their choice (Eumidian Wastewaker); land cards put into a graveyard are counted. */
  'DiscardOrSacrifice',
  /** Encore (rule 702.141): for each opponent, a token copy of this card that attacks that opponent this turn if able, with haste, sacrificed at the next end step. */
  'Encore',
  'ChooseGraveyardCards',
  'ReturnChosenToBattlefield',
  'PutIntoLibrary',
  'OfferDrawOrMillDamage',
  'DealDamage',
  'DrawCards',
  'GainLife',
  /** You control each target player during their next turn (rule 722). */
  'ControlPlayerNextTurn',
  /** Put a card matching `filter` that was exiled with this permanent onto the battlefield under your control, with `counters` additional +1/+1 counters (Sothera; works after the source has left). */
  'PutExiledWithThisOntoBattlefield',
  /** Return a creature card destroyed earlier in this spell from a graveyard to the battlefield under your control, your choice (Zero Point Ballad). */
  'ReturnDestroyedThisWay',
  /** Put each card exiled with this permanent into its owner's graveyard, then create a `token` for each card put there (Pinnacle Starcage). */
  'ExiledWithThisToGraveyard',
  /** Each target player's life total becomes half the starting life total, rounded up (The Endstone). */
  'SetLifeHalfStarting',
  'LoseLife',
  'Destroy',
  'Exile',
  'Tap',
  /** Goad (rule 701.15): until the goading player's next turn, the creature attacks each combat if able and attacks a player other than that player if able. */
  'Goad',
  /** "Tap or untap target creature": taps it if it's untapped, untaps it if it's tapped (with `optional`, "you may"; tapping a tapped creature or untapping an untapped one would do nothing, so that's the whole choice). */
  'TapOrUntap',
  'ReturnToHand',
  /** Put +1/+1 counters on the target(s). */
  /** Warp, unearth, blitz and "at the beginning of the next end step" removals: the delayed trigger's action on its own source (`endStepAction`). */
  'EndStepLeave',
  /** Rebound's upkeep trigger: you may cast its source from exile now, without paying its mana cost. */
  'ReboundCast',
  /** Paradigm's trigger at the beginning of your first main phase: you may cast a copy of its source from exile now, free. */
  'ParadigmCast',
  'AddCounters',
  /** Create `amount` copies of the token `token`. */
  'CreateToken',
  /** Create a token that's a copy of the target permanent. */
  'CreateTokenCopy',
  /** "Exile cards from the top of your library until you exile cards with total mana value `amount` or greater. You may cast any number of spells from among them without paying their mana costs" (Improvisation Capstone): cast right away, before passing priority. */
  'ExileUntilManaValueCastFree',
  /**
   * Myriad (rule 702.116a), the keyword's triggered ability: for each opponent other than the defending player, its
   * controller may create a token copy of the attacking creature, tapped and attacking that player or a planeswalker
   * they control (a `chooseOption` for each, `forResolution: 'myriad'`). The tokens are created together, and a delayed
   * trigger exiles them at end of combat.
   */
  'Myriad',
  /** "+X/+Y until end of turn" (negative for -X/-Y). */
  'ModifyPT',
  /** Set affected creatures' base power/toughness until end of turn. */
  'SetBasePT',
  /** "gains [keywords] until end of turn". */
  'GrantKeywords',
  /** Grant a self combat-damage-to-player trigger until end of turn. */
  'GrantTrigger',
  /** Special one-turn rules: "can't be blocked this turn", "must be blocked this turn if able", and so on. */
  'GrantFlags',
  /** Exile the target until the source leaves the battlefield. */
  'ExileUntilSourceLeaves',
  /** Exile the top card of your library; you may play it while you control the source. */
  'ExileTopCardToPlay',
  'AddMana',
  /**
   * Each target player exiles cards from the top of their library until they
   * exile one matching `filter`; you may cast that card this turn without
   * paying its mana cost (Strago and Relm; with `hasteSacrifice`, a creature
   * cast this way gains haste and is sacrificed at the next end step).
   */
  'ExileUntilFound',
  /**
   * Exile each opponent's graveyard; you may choose a creature card exiled
   * this way and create a token that's a copy of it, except it's an artifact
   * and loses its other card types (Espers to Magicite).
   */
  'ExileGraveyardsCopyCreature',
  /** Ninjutsu: put this card from your hand onto the battlefield tapped and attacking the returned creature's defender. */
  'EnterAttacking',
  /** "You may attach an Equipment you control to [this creature]": chosen as it resolves (Yuffie). */
  'MayAttachEquipmentToThis',
  /** Remove the target creature from combat (rule 506.4). */
  'RemoveFromCombat',
  /** Shuffle this card from its graveyard into its owner's library (Sin, Unending Cataclysm). */
  'ShuffleThisIntoLibrary',
  /** A delayed triggered ability (`trigger`) for the rest of this turn ("whenever you cast a noncreature spell this turn, ..."). */
  'CreateDelayedTrigger',
  /**
   * Exile the target card; you may cast a copy of it this turn by paying
   * `castCost` rather than its mana cost (Blue Mage's Cane).
   */
  'ExileAndCopyToCast',
  /**
   * Exile a card at random from each opponent's graveyard; you may cast the
   * spells among them this turn without paying their mana costs, at any time
   * you have priority, and each one's owner loses life equal to its mana
   * value as you cast it (Kefka).
   */
  'ExileRandomFromOpponentGraveyards',
  /**
   * Hideaway N (rule 702.75): look at the top `amount` cards of your library,
   * exile one face down (linked to this permanent), and put the rest on the
   * bottom in a random order.
   */
  'Hideaway',
  /**
   * Regenerate (rule 701.19): "The next time [it] would be destroyed this turn, instead tap it, remove all damage from
   * it, and remove it from combat" (Swarmyard): a regeneration shield on each target (`regenerationShields`).
   */
  'Regenerate',
  /**
   * Look at the top `amount` cards: you may put one into your hand, then put
   * any number of land cards from among them onto the battlefield tapped and
   * the rest into your graveyard (Choco, Seeker of Paradise).
   */
  'DigForLands',
  /** Exile one card matching `filter` from each graveyard, linked to this permanent, face up (Summon: Esper Valigarmanda). */
  'ExileFromEachGraveyard',
  /** You may cast one card exiled with this permanent this turn; with `anyManaType`, mana of any type can be spent on it. */
  'GrantLinkedExileCast',
  'CopyCreature',
  /** Mill players, optionally reward any land with one token, and grant one shared cast this turn. */
  'MillAndGrantOneCast',
  'Mill',
  /** Privately look at the top card and optionally exile it face down, linked to this source object. */
  'LookAndExileTop',
  /** Until end of turn play this source object's linked cards, reducing generic spell costs by amount. */
  'PlayLinkedExile',
  /** Look at the top `amount` cards and put any into your graveyard (asks the player). */
  'Surveil',
  /** Look at the top `amount` cards and put any on the bottom of your library (asks the player). */
  'Scry',
  /** Arcane Lighthouse: until end of turn, creatures your opponents control lose hexproof and shroud and can't have them. */
  'OpponentsCreaturesLoseHexproof',
  /** Search your library for a card matching `filter`, put it onto the battlefield (tapped if `entersTapped`), then shuffle. */
  'SearchLibraryToBattlefield',
  /** Return the target card from a graveyard to the battlefield, with `counters` +1/+1 counters. */
  'ReturnToBattlefield',
  /** Attach the source Equipment to the target creature. */
  'Attach',
  /** Attach every Equipment you control to the target creature. */
  'AttachAllEquipment',
  /** Attach the target Equipment to the ability's source creature, if it's still the same object (Cloud, Ex-SOLDIER; Armory Automaton's any number of target Equipment). */
  'AttachToThis',
  'Untap',
  /** Look at the top card of your library; if it's a land card, put it onto the battlefield (tapped with `entersTapped`). */
  'PutTopCardIfLand',
  /**
   * Proliferate: the controller chooses any number of permanents and/or
   * players with counters; each gets another counter of each kind it has.
   */
  'Proliferate',
  /** Search your library for a card matching `filter`, put it into your hand, then shuffle. */
  'SearchLibraryToHand',
  /** Search your library for a card matching `filter`, put it into your graveyard, then shuffle (Goblin Engineer). */
  'SearchLibraryToGraveyard',
  /** Each target player searches their library for a card matching `filter`, then shuffles and puts that card on top (Varragoth). */
  'SearchLibraryToTop',
  /** The targets gain `addSubtypes` in addition to their other types, for as long as they stay on the battlefield (Jenova). */
  'AddSubtypes',
  /** Choose a permanent matching `filter` as this resolves (not targeted): `choiceThen` says what happens to it (bounce to its owner's hand, or remember it as the source's chosen creature); `optional` for "you may". */
  'ChoosePermanent',
  /** "You may attach an Equipment you control to that creature" (chosen as it resolves; with `untilEndOfTurn`, unattached at the beginning of the next end step). */
  'MayAttachEquipmentToPreviousTarget',
  /** Each target player exiles their top `amount` cards; you may play them this turn without paying their mana costs (Gix). */
  'ExileTopToPlayFree',
  /** Copy the target activated or triggered ability you control `amount` times (Gogo). */
  'CopyAbility',
  /** Change the target of the target spell or ability with a single target (Return the Favor): its controller (this effect's) picks another legal target, if there is one. */
  'ChangeSingleTarget',
  /** At the beginning of the next end step, destroy the previous target if it attacked this turn (Berserk). */
  'DestroyAtEndStepIfAttacked',
  /** "Spells you control can't be countered this turn" (Veil of Summer). */
  'SpellsCantBeCounteredThisTurn',
  /** "You and permanents you control gain hexproof from [colors] until end of turn" (Veil of Summer; `hexproofColors`). */
  'HexproofFromColorsThisTurn',
  /** The source remembers the previous target as its chosen creature (Zenos). */
  'LinkPreviousTarget',
  /** Choose an opponent as the rival of this permanent (Shinryu): the chosen creature's controller, else the next opponent. */
  'ChooseRival',
  /** An additional end step after this one, if this is the turn's first end step (Y'shtola Rhul). */
  'AdditionalEndStep',
  /** Exile each target card from a graveyard; you may cast it this turn without paying its mana cost, then it's exiled (Mizzix's Mastery). */
  'ExileToCastFree',
  /** Vaan: you may cast the card exiled earlier in this ability (paying its costs); if you don't, create a Treasure. */
  'CastExiledOrTreasure',
  /** Memories Returning: reveal the top five; you and an opponent alternately put one into your hand and one on the bottom; the last goes to your hand. */
  'MemoriesReturning',
  /** "When you next cast a creature spell this turn, it gains haste until end of turn" (Summon: Brynhildr). */
  'NextCreatureGainsHaste',
  /** Triple Triad: each player exiles their top card; you may play yours and each with lesser mana value free this turn. */
  'TripleTriad',
  /** Sin: exile a permanent card from your graveyard at random and create a tapped token copy; repeat while it's a land card. */
  'ExileRandomPermanentCopy',
  /** End the turn (rule 724): exile everything on the stack, then go to the cleanup step. */
  'EndTheTurn',
  /** Each target player gets `amount` poison counters. */
  'GivePoison',
  /** Create a token that's a copy of the previous target card, except it's a 5/5 black Demon (Ardyn). */
  'CreateDemonCopy',
  /** Choose a spell card in your hand with mana value `amount` or less; you may cast it this turn without paying its mana cost (Buster Sword). */
  'CastFreeFromHand',
  /** "For each player, you may cast a card that player milled this way without paying its mana cost" (The Ur-Sphinx). */
  'CastMilledFree',
  /** Remove a lore counter from each of any number of Sagas you control; this gets a +1/+1 counter for each removed (Garnet). */
  'RemoveLoreFromSagas',
  /** Exile `amount` cards of your choice from your graveyard (a trigger's exile cost). */
  'ExileFromYourGraveyard',
  /** Prevent all damage that would be dealt to creatures you control this turn (Summon: Alexander). */
  'PreventDamageToYourCreatures',
  /** Return any number of cards matching `filter` from your graveyard to the battlefield, with total mana value `amount` or less (chosen as it resolves). */
  'ReturnFromGraveyardTotalManaValue',
  /** Exile every card in the target players' graveyards. */
  'ExileGraveyard',
  /**
   * Each target player sacrifices a creature with the greatest power among
   * creatures they control (Crackling Doom).
   */
  'SacrificeGreatestPower',
  /** Each target player sacrifices a permanent matching `filter` with the greatest mana value among those they control (Break Under Pressure). */
  'SacrificeGreatestManaValue',
  /** Each target player exiles a permanent matching `filter` with the greatest mana value among those they control (End of the Hunt). */
  'ExileGreatestManaValue',
  /** Each target player skips their next `amount` turns (rule 500.11; Ral Zarek, Guest Lecturer). */
  'SkipTurns',
  /** "Damage can't be prevented this turn" (Impractical Joke). */
  'DamageCantBePreventedThisTurn',
  /** "You may cast target card from your graveyard without paying its mana cost. If that spell would be put into your graveyard, exile it instead" (The Dawning Archaic). */
  'CastFromGraveyardFree',
  /** "You can't lose the game this turn and your opponents can't win the game this turn. Until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead" (Angel's Grace). */
  'CantLoseThisTurn',
  /** Ad Nauseam: reveal the top card, put it into your hand, lose life equal to its mana value; you may repeat this any number of times. */
  'RevealTopLoseLifeRepeat',
  /** Living End: each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts the exiled cards onto the battlefield. */
  'LivingEnd',
  /** Return the target spell to its owner's hand (Reprieve); a copy of a spell ceases to exist. */
  'ReturnSpellToHand',
  /** Miracle (rule 702.94): the drawn card (the trigger's subject) may be cast right away for `castCost` (Lorehold, the Historian gives miracle {2}). */
  'MiracleCast',
  /** Exile the target card; you may cast it (`playUntil`, else this turn) (Practiced Scrollsmith). */
  'ExileTargetToCast',
  /** Exile the target permanent and the top card of your library; for each, its owner may play it until the end of their next turn (Suspend Aggression). */
  'ExileOwnersMayPlay',
  /** Exile the target card; you may cast it this turn, mana of any type can be spent on it, and it's exiled instead of going to a graveyard (Nita, Forum Conciliator). */
  'ExileToCastAnyManaThisTurn',
  /** "Put up to one land card discarded this way onto the battlefield tapped under your control" (Mind Roots). */
  'PutDiscardedLandOntoBattlefield',
  /** The target card gains flashback until end of turn, its flashback cost equal to its mana cost (Stingcaster Mage). */
  'GrantFlashback',
  /** Jace's Machinations: until end of turn, you may activate your Jaces' loyalty abilities any time you could cast an instant. */
  'JaceLoyaltyAnyTime',
  /** Emrakul, the Exigent Doom: the target land gains "{T}: Add {C}{C}" until the (just exiled) source is cast from exile, and you may cast the source for as long as it remains exiled. */
  'GrantLandManaWhileSourceExiled',
  /**
   * Ward—Sacrifice N permanents: counter the spell or ability that targeted the source unless its controller sacrifices `amount` permanents
   * (Emrakul, the Exigent Doom); with `filter`, permanents matching it ("Ward—Sacrifice a Food": Ygra, Eater of All).
   */
  'CounterUnlessSacrifice',
  /** Uldaros Theorix: exile the target card from your graveyard; you may cast a copy of it right away without paying its mana cost, sharing a total mana value budget of `amount` with the others this ability exiled. */
  'ExileToCastCopyWithBudget',
  /** Exile all but the bottom card of each opponent's library (Jace, Reality Sculptor). */
  'ExileAllButBottomOfOpponentsLibraries',
  /** Exile the top card of your library; you may cast it right away (paying its cost); if you don't, the source deals `amount` damage to each opponent (Chandra, Torch of Defiance). */
  'ExileTopMayCastElseDamage',
  /** Ward—Discard a card (rule 702.21): counter the spell or ability that targeted the source unless its controller discards a card (Gideon, the Oathless). */
  'CounterUnlessDiscard',
  /**
   * Gift (rule 702.174): the opponent the gift was promised to gets it (a card, a Food, a tapped Fish, a Treasure).
   * A spell does it first as it resolves; a permanent's "when it enters" trigger does it. Added by the engine.
   */
  'GiveGift',
  /** "You ... gain hexproof until end of turn" (Dawn's Truce; the player, `PlayerState.hexproofTurn`). */
  'GainHexproofThisTurn',
  /**
   * "Target opponent loses 3 life unless they sacrifice a nonland permanent of their choice or discard a card"
   * (Thornplate Intimidator): the player chooses, with only what they can do offered. `amount`: the life.
   */
  'LoseLifeUnlessSacrificeOrDiscard',
  /**
   * Ward (rule 702.21a): "counter that spell or ability unless that player pays [cost]". The engine's own trigger for
   * each instance of ward (`ward` holds the cost); cards don't list it.
   */
  'CounterUnlessPaysWard',
  /** The targets lose all abilities until end of turn (Flourishing Grapple). */
  'LoseAllAbilities',
  /** Choose one of `keywords` as this resolves; a later GrantKeywords with `chosenKeyword` grants it (Hungering Puppetbeast). */
  'ChooseKeyword',
  /**
   * "You may reveal exactly two cards you own with different names from outside the game. An opponent chooses one of them.
   * You put that card into your hand" (Extrapolate the Impossible): outside the game is the player's sideboard.
   */
  'RevealFromOutsideGame',
  /**
   * The target permanent's owner shuffles it into their library, then reveals
   * the top card; a permanent card is put onto the battlefield (Chaos Warp).
   */
  'ShuffleIntoLibraryReveal',
  /** The target permanent's owner shuffles it into their library (Ice Magic's Blizzaga). */
  'ShuffleIntoLibrary',
  /** Attach the Equipment chosen for target `from` to this effect's target creature (Barret). */
  'AttachEquipmentTo',
  /** Does nothing itself: picks a target that a later effect uses (`from`). */
  'ChooseTarget',
  /**
   * Move counters from the permanent chosen for target `from` onto this
   * effect's target: `amount` +1/+1 counters (Tidus), one counter of any kind
   * (`anyKind`), or all of them (`allCounters`).
   */
  'MoveCounters',
  /** "Put this creature's counters on that token" (Ambitious Augmenter): each kind of counter the triggering object last had, onto this effect's targets. */
  'PutSubjectCounters',
  /** Council's dilemma: starting with you, each player votes for one of `voteOptions` (Fateful Tempest); later effects use `votesFor`. */
  'Vote',
  /** A Class's level up: it becomes this level (`amount`). */
  'GainClassLevel',
  /** "Exile a card from your graveyard at random. You may play the exiled card this turn" (Advanced Reconstruction). */
  'ExileRandomFromYourGraveyardToPlay',
  /** You may have this permanent become a copy of an artifact or creature card (`filter`) among the triggering cards until end of turn (Spirit of Resilience). */
  'BecomeCopyOfSubjectCardUntilEndOfTurn',
  /** Each player exiles a card of their choice from their graveyard (Augusta, Order Returned); nonland cards exiled this way are counted. */
  'EachPlayerExilesFromGraveyard',
  /** The card this token was copied from (`returnsExiledCard`) goes from exile to its owner's graveyard (Hofri's tokens). */
  'ReturnLinkedExiledCard',
  /** Each card exiled with this source (Exile `exileLinked`): its owner creates the `token`, an X/X where X is that card's mana value (Skyclave Apparition). */
  'ExiledCardOwnersCreateSizedToken',
  /** Exile the triggering card from its graveyard; its owner may play it this turn (`castOnly`: only cast it). Containment Construct, Conspiracy Theorist. */
  'ExileSubjectToPlay',
  /** Shuffle any number of cards chosen from your graveyard into your library. No card uses it since Perpetual Timepiece targets its cards (2026-12-15); kept for saved games. */
  'ShuffleChosenFromGraveyard',
  /** Echo was paid: it's no longer due. */
  'ClearEcho',
  /** "That creature enters with `amount` additional +1/+1 counters on it": the triggering spell, still on the stack (Wildgrowth Archaic). */
  'SpellEntersWithCounters',
  /** Put the counters the source (or, with `countersOf`, the triggering card) had as it left the battlefield on the target (Zack Fair). */
  'PutLastCounters',
  /** Attach an Equipment that was attached to the source as it left the battlefield to the target (Zack Fair). */
  'AttachLastEquipment',
  /** Gilgamesh's reflexive trigger: you may attach one of the Equipment put onto the battlefield this way (`equipmentPut`) to a creature you control matching `filter` (a Samurai), both chosen as it resolves. */
  'AttachOneOfPut',
  /** Gain control of the target permanents for the rest of the game (Hellkite Tyrant). */
  'GainControl',
  /** "There is an additional combat phase after this phase" (with `onlyFirstCombat`: only after the turn's first combat). */
  'AdditionalCombat',
  /** Each target player returns a creature with the greatest mana value among creatures they control to its owner's hand (Summon: Valefor). */
  'ReturnGreatestManaValue',
  /** Counter a spell or stack ability instead of letting it resolve (rule 701.5). */
  'Counter',
  /** "Prevent all damage that would be dealt to you this turn." */
  'PreventDamageToYouThisTurn',
  /** The target players can't cast spells this turn (Silence: "your opponents"). */
  'CantCastSpellsThisTurn',
  /** For each target player, you choose `amount` permanents matching `filter` they control, then destroy them (Ultimate Magic: Meteor). */
  'ChooseAndDestroy',
  /** "Until your next turn, creatures can't attack you unless their controller pays {amount} for each of those creatures." */
  'AttackTaxUntilYourNextTurn',
  /**
   * The target creature explores (rule 701.44): reveal the top card of your
   * library; a land goes to your hand, otherwise the creature gets a +1/+1
   * counter (the card stays on top).
   */
  'Explore',
  /**
   * Reveal cards from the top of your library until one matches `filter`; put
   * it into your hand and the rest on the bottom in a random order (Yuna's Whistle).
   */
  'RevealUntil',
  /** "The next spell you cast this turn can't be countered" (Theorist's Proxy). */
  'NextSpellCantBeCountered',
  /**
   * "You may exile this spell and `amount` cards named [this] from your graveyard. If you do, search
   * your library for a card matching `filter`, put it onto the battlefield, then shuffle" (Sphinx's Approach).
   */
  'ExileNamedToSearch',
  /** "Choose a creature type" as it resolves (a chooseOption); a later effect's `exceptChosenCreatureType` uses it (Kindred Judgment). */
  'ChooseCreatureType',
  /** "Choose artifact or enchantment" as it resolves (Season of Gathering): one of `cardTypes`, for a later Destroy with `ofChosenCardType`. */
  'ChooseCardType',
  /** The target creatures become prepared (only creatures with a prepare spell can). */
  'BecomePrepared',
  /** The target creatures become unprepared (Infinite Coursework). */
  'Unprepare',
  /** "Each player may discard their hand and draw `amount` cards" (Arc of Fortune). */
  'EachPlayerMayWheel',
  /** "Until end of turn, whenever you tap a [landSubtype] for mana, add an additional [manaType]" (Molten Tide). */
  'ExtraManaFromSubtype',
  /** Turn the target face-down permanents face up (rule 702.37e; a manifested instant or sorcery stays face down and is revealed, 701.34c). */
  'TurnFaceUp',
  /** Turn the target permanents face down: each becomes a 2/2 creature with no name, abilities or mana cost (rule 708.2). */
  'TurnFaceDown',
  /** Manifest the top `amount` cards of your library (rule 701.34); with `cloak`, cloak them: face down with ward {2} (701.58). */
  'Manifest',
  /**
   * Amass [subtype] N (rule 701.47): put N +1/+1 counters on an Army you control (creating a 0/0
   * black Zombie Army token first if you control none); it's also an `amassType` (Zombie).
   */
  'Amass',
  /** Put a card exiled with this permanent (your choice) into its owner's graveyard; then create `landToken` if it's a land card, else `token` (Currency Converter). */
  'PutExiledWithThisIntoGraveyard',
  /** Manifest dread (rule 701.62): look at the top two cards of your library, manifest one and put the other into your graveyard. */
  'ManifestDread',
  /** Abstract Performance: exile `amount` cards face down, then `amount` face up; an opponent chooses a pile for your graveyard; you may cast a spell from the other free, and the rest go to your hand. */
  'TwoPilesOpponentChooses',
  /** Plargg and Nassari: each player exiles until a nonland card; an opponent chooses one of those; you may cast up to `amount` spells from among the others free. */
  'EachExilesUntilNonlandCastOthers',
  /** Rousing Refrain: "Exile [this spell] with N time counters on it" (`amount`). */
  'ExileThisSuspended',
  /** Suspend: remove a time counter from this exiled card. */
  'RemoveTimeCounter',
  /** Suspend: "you may cast it without paying its mana cost" (rule 702.62a). */
  'CastSuspendedFree',
  /** Mirrorwing Dragon: the triggering spell's controller copies it for each other creature they control it could target, each copy targeting a different one. */
  'CopySpellForEachOtherCreature',
  /** Dance with Calamity: exile the top card of your library as many times as you choose; if their total mana value is `amount` or less, you may cast any number of spells among them free. */
  'ExileTopAsManyAsYouChoose',
  /** Surge to Victory: copy the triggering card (in exile); you may cast the copy without paying its mana cost. */
  'CastCopyOfTriggeringCardFree',
  /** Channel: "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}." */
  'LifeForColorlessThisTurn',
  /** Unbound Flourishing: double the value of X of the triggering spell. */
  'DoubleSpellX',
  /** Unbound Flourishing: copy the triggering activated ability (on the stack). */
  'CopyTriggeringAbility',
  /** Nexus Mentality: move all counters from the previous target onto this target. */
  'MoveAllCounters',
  /** Nexus Mentality: remove all counters from the target; draw a card for each counter removed. */
  'RemoveAllCountersDraw',
  /** Alchemist's Refuge: "You may cast spells this turn as though they had flash." */
  'CastAsThoughFlashThisTurn',
  /** Animist's Awakening: reveal the top `amount` cards; the lands go onto the battlefield tapped, the rest on the bottom in a random order. */
  'RevealTopLandsToBattlefield',
  /** Spell mastery: untap the lands put onto the battlefield earlier in this spell. */
  'UntapLandsPutThisWay',
  /** Zimone's Hypothesis: choose odd or even; return each creature with power of that quality to its owner's hand. */
  'ReturnCreaturesOfChosenParity',
  /** Brudiclad: "you may choose a token you control. If you do, each other token you control becomes a copy of that token." */
  'OtherTokensBecomeCopy',
  /** Expressive Iteration: look at the top three cards; one into your hand, one on the bottom, and exile the last, which you may play this turn. */
  'LookTopHandBottomExile',
  /** Herald of Amity: exile the top `amount` cards; you may cast a spell matching `filter` from among them without paying its mana cost; the rest go on the bottom in a random order. */
  'ExileTopCastOneFree',
  /** Ajani's Chosen: you may attach the triggering Aura to the token this ability created. */
  'AttachSubjectToCreatedToken',
  /** The target players win the game: every other player loses. */
  'WinGame',
  /** "Until your next turn, damage dealt to that player or a permanent they control is doubled" (Lightning, Army of One). */
  'Stagger',
  /** The triggering creature spell enters with `amount` additional +1/+1 counters (Torgal, A Fine Hound). */
  'SubjectEntersWithCounters',
  /** You put `amount` cards from your hand on top of your library, the first chosen on top (Brainstorm); with `toBottom`, on the bottom. */
  'PutFromHandOnTop',
  /**
   * Empower Jace N: put N loyalty counters on a Jace token you control; if you control none, first
   * create the `token` (a Jace planeswalker token). With several, choose one.
   */
  'Empower',
  /** You get an emblem with `emblemStatic` (rule 114): it lasts the rest of the game. */
  'CreateEmblem',
  /**
   * "At the beginning of combat on each opponent's turn, they may pay {N}. If they don't, creatures
   * they control can't attack [subtype] you control this turn" (Jace, Multiverse Architect).
   */
  'ProtectSubtypeUnlessPays',
  /** Shuffle the cards matching `filter` from your graveyard into your library (Elixir). */
  'ShuffleGraveyardIntoLibrary',
  /** "You may play the exiled card this turn" for the cards ExileTopCardToPlay exiled earlier in this ability (`anyManaType`: any type of mana can be spent). */
  'AllowPlayExiledThisWay',
  /** The target card (exiled with the source) may be cast this turn without paying its mana cost; if that spell would go to a graveyard, it goes on the bottom of its owner's library instead (Quintorius Loremaster). */
  'AllowCastFreeThisTurnThenBottom',
  /** Each target player shuffles their library. */
  'ShuffleLibrary',
  /** Counter the target spell unless its controller pays `amount` generic mana (`exileCountered`: exile it instead, Syncopate). */
  'CounterUnlessPays',
  /** Rhystic Study: you draw `amount` cards unless the player who cast the triggering spell pays {payGeneric}. */
  'DrawUnlessPays',
  /** Thrasios: reveal the top card of your library; a land card goes onto the battlefield tapped, otherwise draw a card. */
  'RevealTopLandOrDraw',
  /** Remove `amount` (default 1) counters of kind `counter` from the target (removing lore counters doesn't trigger chapters). */
  'RemoveCounters',
  /** The permanent becomes a creature (`becomes`), in addition to its other types, from now on (Ride the Shoopuf), or until end of turn (`becomes.untilEndOfTurn`: Cyberdrive Awakener). */
  'BecomeCreature',
  /**
   * Double the number of each kind of counter on each target permanent (Deepglow Skate: "any number of target
   * permanents", with `anyNumberOfTargets`): every kind, whoever controls it.
   */
  'DoubleCounters',
  /**
   * The source becomes a copy of the target (The Mycosynth Gardens), for as
   * long as it stays on the battlefield. "With mana value X" is the target's
   * filter (`manaValueIsX`).
   */
  'BecomeCopy',
  /** "When you next cast a creature spell this turn, that creature enters with `amount` additional +1/+1 counters" (Summon: Fenrir). */
  'NextCreatureEntersWithCounters',
  /**
   * Copy the triggering spell `amount` times (default once): each copy goes
   * on the stack with the same targets, modes and X (rule 707.10; choosing
   * new targets isn't offered yet). Copies aren't cast.
   */
  'CopySpell',
  /** The target players lose the game (Summon: Primal Odin's Zantetsuken). */
  'LoseGame',
  /** Each target player puts up to `amount` cards matching `filter` from their hand onto the battlefield, their choice. */
  'PutFromHand',
  /**
   * Each target player discards `amount` cards of their choice (`anyNumber`:
   * as many as they like; `wholeHand`: their whole hand or nothing, their
   * choice; `optional`: up to `amount`).
   */
  'Discard',
  /** Each target player sacrifices `amount` permanents matching `filter`, their choice (`optional`: up to `amount`). */
  'Sacrifice',
  /**
   * Each target player keeps up to `amount` permanents matching `filter` and
   * sacrifices the rest. The player chooses, or the spell's controller with
   * `chooser: 'You'` (with `onePerType`: at most one of each of those types).
   */
  'KeepAndSacrificeRest',
  /**
   * The target permanents phase out (rule 702.26): treated as though they
   * don't exist until their controller's next untap step, along with anything
   * attached to them.
   */
  'PhaseOut',
  /**
   * Teferi's Reproach: until the target player's next turn, they have
   * protection from everything and their life total can't change; their
   * nonland permanents phase out.
   */
  'ShieldPlayerUntilNextTurn',
  /** Reveal cards from the top of your library until `amount` creature cards are revealed; those enter the battlefield and the rest are shuffled in (Mass Polymorph). */
  'RevealCreaturesToBattlefield',
  /** Reveal the top `amount` cards; an opponent separates them into two piles; you put one into your hand and the other into your graveyard (Fact or Fiction). */
  'RevealSeparatePiles',
  /**
   * Each target creature connives (rule 701.50): its controller draws a card,
   * then discards a card; a discarded nonland card puts a +1/+1 counter on it.
   */
  'Connive',
  /** Look at the top `amount` cards of your library; put `keep` of them into your hand and the rest on the bottom. */
  'LookAtTopPutInHand',
  /**
   * The target card in your graveyard may be cast this turn (`free`: without
   * paying its mana cost); if it would go to the graveyard afterwards, it's
   * exiled instead (Torrential Gearhulk, Emet-Selch).
   */
  'AllowCastFromGraveyard',
  /** You may cast the target card from any graveyard this turn; mana of any type can be spent, and it's exiled instead of going to a graveyard (Quistis Trepe). */
  'AllowCastTargetFromAnyGraveyard',
  /** If this spell was cast from a graveyard (`if`), exile it and put it onto the battlefield transformed with a finality counter (Esper Origins). */
  'SpellToBattlefieldTransformed',
  'AllowAdventureFromGraveyard',
  'PutOnLibraryBottom',
  /** The source creature and the target creature each deal damage equal to their power to the other (rule 701.14). */
  'Fight',
] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

/** Things whose number an amount can count, from the point of view of the spell or ability's controller. */
export const COUNT_KINDS = [
  'OpponentsDamagedBySourceOrDragonThisTurn',
  /** Card types among cards exiled with this permanent (Keen-Eyed Curator). */
  'CardTypesAmongCardsExiledWithThis',
  'EquipmentYouControl',
  'CreaturesYouControl',
  'EquippedCreaturesYouControl',
  'NoncreatureNonlandCardsInYourGraveyard',
  /** Artifact, creature, enchantment, land, planeswalker and battle cards in your graveyard. */
  'PermanentCardsInYourGraveyard',
  'CreaturesDiedThisTurn',
  /** Card types among cards in all graveyards (Tarmogoyf). */
  'CardTypesInAllGraveyards',
  /** Every creature on the battlefield, whoever controls it. */
  'CreaturesOnBattlefield',
  'EquippedAttackingCreaturesYouControl',
  /** Creatures you control with one or more +1/+1 counters on them. */
  'CreaturesYouControlWithCounters',
  'CreatureCardsInYourGraveyard',
  /** Artificers you control plus Artificer cards in your graveyard (Cid, Timeless Artificer). */
  'ArtificersYouControlAndInYourGraveyard',
  'InstantAndSorceryCardsInYourGraveyard',
  /** Cards with the source's name in your graveyard (Ancestral Anger). */
  'CardsNamedThisInYourGraveyard',
  /** Counters of every kind on creatures you control. */
  'CountersAmongCreaturesYouControl',
  /** Counters of every kind among artifacts and creatures you control (Lux Artillery). */
  'CountersAmongYourArtifactsAndCreatures',
  /** Counters of every kind on the ability's source (Gavel of the Righteous). */
  'CountersOnThis',
  'PlayersWhoLostLifeThisTurn',
  /** Opponents who lost life this turn (Gev, Scaled Scorch: "an additional +1/+1 counter for each opponent who lost life this turn"). */
  'OpponentsWhoLostLifeThisTurn',
  /** Creatures put into exile from the battlefield under your opponents' control this turn (Vren, the Relentless). */
  'CreaturesExiledUnderOpponentsControlThisTurn',
  /** Soul counters on the card with the ability (Reaper's Scythe). */
  'SoulCountersOnThis',
  /** Lore counters on the card with the ability (Summon: Esper Valigarmanda). */
  'LoreCountersOnThis',
  /** Cards in your hand. */
  'CardsInYourHand',
  /** Cards in your library ("if your library has no cards in it"). */
  'CardsInYourLibrary',
  /** The greatest mana value among cards in your graveyard (Hapatra, the Desert Fang). */
  'GreatestManaValueInYourGraveyard',
  /** Colors among the other artifacts you control (Karn, Gilded Guardian). */
  'ColorsAmongYourOtherArtifacts',
  /** Planeswalker types among planeswalkers you control (Tam, the Possibility). */
  'PlaneswalkerTypesAmongYourPlaneswalkers',
  /** Basic land types among lands you control (domain). */
  'BasicLandTypesAmongYourLands',
  /** Spells you've cast this turn. */
  'SpellsYouCastThisTurn',
  /** Cards you've discarded this turn (Jiang Yanggu, Alone). */
  'CardsYouDiscardedThisTurn',
  /** Creature and planeswalker cards in your graveyard (Winter, Tormented Loner). */
  'CreatureAndPlaneswalkerCardsInYourGraveyard',
  /** Cards you've drawn this turn (Lyra, Tolarian Archangel). */
  'CardsYouDrewThisTurn',
  /** Charge counters on the card with the ability (Excalibur II). */
  'ChargeCountersOnThis',
  /** Life you gained this turn (Hope Estheim). */
  'LifeGainedThisTurn',
  /** Tapped creatures controlled by the controller of the creature this Aura enchants (Observed Stasis). */
  'TappedCreaturesOfEnchantedController',
  /** Auras attached to the source (Kor Spiritdancer). */
  'AurasAttachedToThis',
  /** Auras you control (Herald of Amity, Eriette). */
  'AurasYouControl',
  /** Creatures that died under your control this turn (Gorma). */
  'CreaturesYouControlDiedThisTurn',
  /** Cards put into exile this turn, from anywhere (Ennis). */
  'CardsExiledThisTurn',
  /** The total toughness of creatures you control (Orysa). */
  'TotalToughnessOfCreaturesYouControl',
  /** Nontoken creatures you had enter under your control this turn, including any that have left since (Gyome). */
  'NontokenCreaturesEnteredUnderYourControlThisTurn',
  /** Permanents put into a graveyard from the battlefield this turn (gravestorm). */
  'PermanentsPutIntoGraveyardThisTurn',
  /** Auras you control that are attached to creatures (Sage's Reverie). */
  'AurasYouControlAttachedToCreatures',
  'SoldiersYouControl',
  /** Opponents who control a creature with power 4 or greater (Summon: Yojimbo). */
  'OpponentsWithPower4Creature',
  /** Colors among permanents you control (Conqueror's Flail). */
  'ColorsAmongYourPermanents',
  'ArtifactsOpponentsControl',
  /** The greatest power among creatures you control. */
  'GreatestPowerAmongYourCreatures',
  /** The greatest toughness among creatures you control (Ghalta, the Immovable). */
  'GreatestToughnessAmongYourCreatures',
  /** The power of the permanent whose ability this is ("this creature's power": the ability The Dominion Bracelet gives). */
  'SourcePower',
  /** The total mana value of the other permanents you control (Summon: Bahamut's Mega Flare). */
  'TotalManaValueOfYourOtherPermanents',
  /** Opponents dealt combat damage this turn (Tymna the Weaver). */
  'OpponentsDealtCombatDamageThisTurn',
  /** Cards in your graveyard (Sidequest: Card Collection). */
  'CardsInYourGraveyard',
  /** Land cards in your graveyard (Uurg, Scouring Swarm). */
  'LandCardsInYourGraveyard',
  /** Lands you control (Fabled Passage: "if you control four or more lands"). */
  'LandsYouControl',
  /** Lands you control with a flood counter on them (Eluge, the Shoreless Sea). */
  'LandsYouControlWithFloodCounters',
  /** "Each creature card you own in exile and in your graveyard" (Huskburster Swarm); a face-down card in exile isn't one. */
  'CreatureCardsYouOwnInExileAndGraveyard',
  /** "Each opponent who has one or fewer cards in hand" (Bandit's Talent). */
  'OpponentsWithOneOrFewerCardsInHand',
  /** "For each blight counter on it" (Rottenmouth Viper). */
  'BlightCountersOnThis',
  /** Forests you control (Roiling Canopy). */
  'ForestsYouControl',
  /** Islands you control (Jace, Reality Sculptor). */
  'IslandsYouControl',
  /** Land cards in all graveyards (Centaur Vinecrasher). */
  'LandCardsInAllGraveyards',
  /** Your devotion to red: {R} symbols in the mana costs of permanents you control (rule 700.5). */
  'DevotionToRed',
  /** Creatures that died under an opponent's control this turn. */
  'OpponentCreaturesDiedThisTurn',
  /** Opponents still in the game. */
  'Opponents',
  /** Opponents you're attacking with at least one creature this combat (melee). */
  'OpponentsYouAttackedThisCombat',
  /** Nontoken creatures you control that entered the battlefield this turn (Tromell). */
  'NontokenCreaturesYouControlThatEnteredThisTurn',
  /** Opponents who control more creatures than you. */
  'OpponentsWithMoreCreatures',
  /** Players (you included) with one or fewer cards in hand (Naktamun Lorespinner). */
  'PlayersWithOneOrFewerCardsInHand',
  /** Artifact and/or creature cards in your graveyard (Lorehold Archivist). */
  'ArtifactOrCreatureCardsInYourGraveyard',
  /** Times you've cast your commanders from the command zone this game (Vanguard of the Restless). */
  'CommanderCastsFromCommandZone',
  /** The greatest mana value among instant and sorcery spells you've cast this turn (Rootha, Mastering the Moment). */
  'GreatestInstantOrSorceryManaValueYouCastThisTurn',
  /** +1/+1 counters on the ability's source (Zimone, Infinite Analyst). */
  'PlusOneCountersOnThis',
  /** Instant and sorcery spells you've cast this turn (Rionya). */
  'InstantOrSorcerySpellsYouCastThisTurn',
  /** The total power of creatures you control (Volcanic Salvo). */
  'TotalPowerOfCreaturesYouControl',
  /** Tapped lands your opponents control (Mana Geyser). */
  'TappedLandsOpponentsControl',
  /** Opponents who control more lands than you (Claim Jumper). */
  'OpponentsWithMoreLands',
  /** Opponents who have more cards in hand than you (Joined Researchers). */
  'OpponentsWithMoreCardsInHand',
  /** Opponents who have more life than you (Beza, the Bounding Spring). */
  'OpponentsWithMoreLife',
  'ArtifactsYouControl',
  /** The unspent mana in your mana pool (Omnath, Locus of the Void). */
  'UnspentManaYouHave',
  /** The greatest mana value among artifacts you control (Edgar). */
  'GreatestManaValueAmongYourArtifacts',
  /** The same, not counting the source (Emissary Escort). */
  'GreatestManaValueAmongYourOtherArtifacts',
  'YourLifeTotal',
  /** Cards you own in exile (Cosmogoyf). */
  'CardsYouOwnInExile',
  'DifferentlyNamedLandsYouControl',
  /** Other creatures and/or artifacts you control (Luxknight Breacher). */
  'OtherCreaturesAndArtifactsYouControl',
  /** Creatures and/or Spacecraft you control (Focus Fire). */
  'CreaturesAndSpacecraftYouControl',
  /** Permanents you control with two or more colors (Infinite Guideline Station). */
  'MulticoloredPermanentsYouControl',
  /** Lands that entered the battlefield under your control this turn (Bioengineered Future). */
  'LandsEnteredUnderYourControlThisTurn',
] as const;
export type CountKind = (typeof COUNT_KINDS)[number];

/**
 * A fixed number, the sum of some counts ("the number of creatures you
 * control plus the number of Equipment you control"), or a number from
 * earlier in the same spell or ability: the previous target's power
 * ("life equal to its power") or how many permanents it destroyed.
 */
export type Amount =
  | number
  /** `times` multiplies the total ("twice the number of creature cards in your graveyard"). */
  | { count: CountKind[]; times?: number; /** Added to the total ("2 plus the number of ...": Focus Fire). */ plus?: number; /** "For every seven cards": the count divided by this, rounded down, before `times` (Dark Matter Manipulator). */ per?: number }
  /** How many permanents match, from the controller's point of view ("look at that many cards", one per attacking Bird). */
  | { matching: ObjectFilter; /** "4 life for each" (Shamanic Revelation). */ times?: number }
  /**
   * From earlier in the same spell or ability: the previous target's power,
   * permanents destroyed, or the cards chosen in the last choice (how many,
   * their total mana value), plus `plus` ("that many cards plus one").
   */
  /** `subjectPower`, `subjectCounters`: the triggering object's power, or the counters it had as it left the battlefield. */
  | {
      of:
        | 'previousTargetPower'
        | 'destroyedThisWay'
        /** Permanents exiled from the battlefield earlier in this resolution ("the number of creatures exiled this way"). */
        | 'exiledThisWay'
        /** LifeGained triggers: how much life was gained ("you may pay that much life": Niv-Mizzet). */
        | 'lifeGainedInEvent'
        | 'chosenCount'
        | 'chosenManaValue'
        /** Number of distinct counter kinds on the ability's source. */
        | 'sourceCounterKinds'
        /** How many counters of `counter` (default +1/+1) are on the ability's source ("a card for each charge counter on it"). */
        | 'sourceCounters'
        | 'sourcePower'
        | 'subjectPower'
        | 'subjectCounters'
        /** The +1/+1 counters the triggering object had as it left the battlefield. */
        | 'subjectPlusOneCounters'
        /** The previous target's mana value ("you lose life equal to that card's mana value"). */
        | 'previousTargetManaValue'
        /** The number of cards in the previous target player's hand (Rousing Refrain). */
        | 'previousTargetHandSize'
        /** The X of the triggering spell (Nev: "put X +1/+1 counters"). */
        | 'subjectX'
        /** Times the triggering spell's kicker or replicate cost was paid (replicate). */
        | 'subjectKicks'
        /** 2 to the power of the spell's X (Mathemagics: "draws 2ˣ cards"). */
        | 'twoToTheX'
        /** The Auras you controlled that were attached to the triggering creature as it died (Hateful Eidolon). */
        | 'subjectAurasYouControlled'
        /** The +1/+1 counters on the previous target (Tanazir Quandrix: "double the number of +1/+1 counters on target creature"). */
        | 'previousTargetPlusOneCounters'
        /** How many times the previous target player has cast a commander from the command zone (Commander's Insight). */
        | 'previousTargetCommanderCasts'
        /** The value chosen for {X} (for a permanent's abilities, the X it was cast with). */
        | 'x'
        /** Life lost to earlier effects of the same spell ("you gain life equal to the life lost this way"). */
        | 'lifeLostThisWay'
        /** Coins that came up heads earlier in this resolution (Ral Zarek, Guest Lecturer). */
        | 'coinHeadsThisWay'
        /** Cards discarded earlier in this resolution ("draw cards equal to the number of cards discarded this way": Borrowed Knowledge). */
        | 'discardedThisWay'
        /** The mana spent to cast this spell (Molten Note). */
        | 'manaSpentOnThis'
        /** The mana spent to cast the spell this countered, fixed as a delayed trigger is made (Mana Sculpt). */
        | 'counteredManaSpent'
        /** Spells cast this turn before the triggering spell (storm). */
        | 'subjectSpellsCastBefore'
        /** Cards drawn earlier in this resolution ("lose life equal to the number of cards drawn this way"). */
        | 'drawnThisWay'
        /** Converge: the colors of mana spent to cast this spell, or to cast the permanent whose ability this is. */
        | 'colorsSpent'
        /** The colors of mana spent to cast the triggering spell (Magmablood Archaic). */
        | 'subjectColorsSpent'
        /** Nontoken creatures you owned that this spell destroyed (Ceaseless Conflict). */
        | 'nontokenCreaturesOfYoursDestroyedThisWay'
        /** Nonland cards exiled by EachPlayerExilesFromGraveyard (fixed in a reflexive trigger as it's created). */
        | 'nonlandExiledThisWay'
        /** Opponents who didn't discard two nonland cards to this (Garruk, Veiled Butcher). */
        | 'opponentsWhoDidntDiscardTwoNonland'
        /** DealDamage from the previous target: its loyalty (Compel Brutality). */
        | 'previousTargetLoyalty'
        /** The greatest power among creatures the caster controlled as the spell was cast (Lifestream's Blessing). */
        | 'greatestPowerAsCast'
        /** The mana value of the card found by RevealUntil. */
        | 'revealedManaValue'
        /** The triggering spell's mana value (counting X while it's on the stack). */
        | 'subjectManaValue'
        /** How much more power the previous target has than the triggering creature (none if less). */
        | 'previousTargetPowerOverSubject'
        /** The damage dealt in the triggering event ("it deals that much damage"). */
        | 'damageDealt'
        /** Cards put into the previous target player's graveyard from their library this turn (Cruel Calculations). */
        | 'previousTargetLibraryToGraveyardThisTurn'
        /** Nonland cards among those chosen in the last choice (discarded "this way": Seasoned Cryomancer). */
        | 'chosenNonlandCount'
        /** Excess damage the last DealDamage with `recordExcess` dealt to a creature or planeswalker (rule 120.4a: Violent Echoes). */
        | 'excessDamage'
        /** SpellCast triggers: the mana spent to cast the triggering spell ("where X is the amount of mana spent"). */
        | 'subjectManaSpent'
        /** The result of the last RollDie. */
        | 'dieRoll'
        /** The number of card types among the cards chosen so far (Kefka: "for each card type among cards discarded this way"). */
        | 'chosenCardTypes'
        /** How many permanents matching the effect's `filter` the previous target player controls (Carpet of Flowers: Islands target opponent controls). */
        | 'previousTargetPlayerMatching'
        /** OpponentLosesLife triggers: how much life was lost ("you draw that many cards"). */
        | 'lifeLostInEvent'
        /** Land cards put into a graveyard by DiscardOrSacrifice earlier in the same ability. */
        | 'landsToGraveyardThisWay'
        /** The power (or mana value) of the permanent sacrificed to pay this activated ability's cost, as it last was. */
        /** CountersAdded triggers: how many counters were put on ("draw that many cards": Terrasymbiosis). */
        | 'countersAddedInEvent'
        /** The power of the creature or card chosen as the spell's additional cost (Close Encounter). */
        | 'chosenCostPower'
        | 'sacrificedPower'
        | 'sacrificedManaValue'
        /** Votes cast for `vote` (council's dilemma: Fateful Tempest). */
        | 'votesFor'
        /** The total mana value of cards this spell or ability milled (Fateful Tempest). */
        | 'manaValueMilledThisWay'
        /** How many of the effect's `exiledThisWay` cards are still in exile as the same objects (Dragonhawk, Fate's Tempest). */
        | 'stillExiledThisWay';
      /** For `votesFor`: which option. */
      vote?: string;
      plus?: number;
      /** Multiplies the result ("twice X"). */
      times?: number;
      /** "Half X, rounded down" (or up): halves the result last (Hydroid Krasis, The Goose Mother). */
      half?: 'down' | 'up';
      /** For `sourceCounters`: which kind. */
      counter?: AnyCounter;
    };

export const TEMPORARY_FLAGS = [
  'cantBeBlocked',
  /** "Can't be blocked this turn except by creatures with haste" (the Gingerbrute token). */
  'onlyBlockedByHaste',
  'mustBeBlocked',
  'mustAttack',
  /** "If that creature would die this turn, exile it instead." */
  'exileIfWouldDie',
  /** "When that creature dies this turn, return that card to its owner's hand." */
  'returnToHandIfDies',
  /** "When this creature dies, return it to the battlefield tapped under its owner's control" (Vincent's Limit Break). */
  'returnToBattlefieldTappedIfDies',
  /** "If damage would be dealt to that creature this turn, prevent that damage and put that many +1/+1 counters on it." */
  'damageBecomesCounters',
  /** "Can't block this turn." */
  'cantBlock',
] as const;
export type TemporaryFlag = (typeof TEMPORARY_FLAGS)[number];

export interface EffectSpec {
  /** A triggered ability's discard cost ("you may pay ... and discard a card"), done as its first effect: paid as a cost, so Library of Leng doesn't apply. */
  paidAsCost?: boolean;
  /** ChoosePermanent: choose up to this many (none if it's 0: Seasoned Cryomancer's "up to that many"). */
  upToCount?: Amount;
  /** Destroy: spare creatures of the type chosen earlier in this spell (Kindred Judgment). */
  exceptChosenCreatureType?: boolean;
  /** CreateTokenCopy: only the permanents of the creature type chosen earlier as this resolves (Kindred Charge). */
  ofChosenCreatureType?: boolean;
  /** GrantKeywords with no duration: for as long as the permanent stays on the battlefield (Kindred Charge: "Those tokens gain haste"). */
  indefinitely?: boolean;
  /** Destroy: only permanents of the card type chosen earlier as this resolves (ChooseCardType; Season of Gathering). */
  ofChosenCardType?: boolean;
  /** ChooseCardType: the card types to choose from. */
  cardTypes?: CardType[];
  /** Destroy: "If it wasn't attacking, its controller draws a card" (Prophesied End). */
  drawIfNotAttacking?: boolean;
  /** Surveil: a card put into the graveyard this way with mana value at most the life you gained this turn goes to your hand instead (Enlightened Confidant). */
  returnIfManaValueAtMostLifeGained?: boolean;
  /** ExtraManaFromSubtype: the land subtype ("Mountain"). */
  landSubtype?: string;
  /** PutFromHandOnTop: on the bottom of your library instead. */
  toBottom?: boolean;
  /** CreateEmblem: the emblem's static ability (its `filter` is relative to the emblem's owner). */
  emblemStatic?: StaticSpec;
  /** ProtectSubtypeUnlessPays: the planeswalker subtype protected ("Jace"). */
  protectSubtype?: string;
  /** Amass: the creature type the Army also becomes ("amass Zombies": Zombie). */
  amassType?: string;
  /** PutExiledWithThisIntoGraveyard: the token made for a land card. */
  landToken?: CardDefId;
  /** RevealUntil: until this many matching cards are revealed (Dack Fayden: one per opponent). */
  untilCount?: Amount;
  /** RevealUntil: the cards found go onto the battlefield under your control. */
  toBattlefield?: boolean;
  /** RevealUntil: shuffle the library afterwards instead of putting the rest on the bottom. */
  shuffleAfter?: boolean;
  /** RevealUntil onto the battlefield: they're goaded (by you) for the rest of the game. */
  goadForever?: boolean;
  /** RevealUntil onto the battlefield: choose a different opponent for each; each gains control of the one chosen for them. */
  giveToDifferentOpponents?: boolean;
  /** RevealUntil: the controller of the permanent an earlier effect of this ability put into a library reveals, and puts the card found onto the battlefield (Proteus Staff). */
  fromMovedPermanentController?: boolean;
  /** Manifest: cloak instead (face down with ward {2}, rule 701.58). */
  cloak?: boolean;
  /** Mill: each target player mills half their library, rounded down (Jidoor's Overture). */
  halfLibrary?: boolean;
  /** Sacrifice: each player sacrifices half the matching permanents they control, rounded down (Zodiark). */
  halfOfMatching?: boolean;
  /** CreateToken: one for each opponent, tapped and attacking that player (Adeline). */
  attackingEachOpponent?: boolean;
  /**
   * CreateToken: "a token that's tapped and attacking" (Warren Warleader): its controller chooses the opponent it
   * attacks as it enters (rules 508.4 and 802.2: every opponent is a defending player). One token.
   */
  attackingChosenDefender?: boolean;
  /** "Up to X targets" (Pest Infestation): the effect is repeated once per X chosen, each an "up to one" target of one group. */
  repeatX?: boolean;
  /**
   * "Up to that many target ..." in a reflexive trigger (Loamcrafter Faun: "return up to that many target nonland
   * permanent cards"; Seasoned Cryomancer: "tap up to that many target creatures"): as the reflexive trigger is
   * created, the effect becomes that many "up to one" target slots of one group, each followed by the `perAnyTarget`
   * effects after it. With none, the "when you do" didn't happen and there's no reflexive trigger.
   */
  repeatSlots?: Amount;
  /** The targets of this effect's `group` have total mana value N or less (Scout for Survivors: 3; Phoenix, Warden of Fire: 6). */
  groupManaValueAtMost?: number;
  /** With `repeatX`: exactly X targets, not up to X (Immoral Bargain). */
  exactX?: boolean;
  /** "Any number of target ..." (Twinflame): the caster chooses how many targets; this effect stands for one slot per target chosen (`spellEffects` with the target count). */
  anyNumberOfTargets?: boolean;
  /** Sacrifice: only permanents sharing a card type with the cards chosen in the last choice (Braids). */
  sharesTypeWithChosen?: boolean;
  /**
   * "For each opponent who doesn't" (Braids), after a choice each opponent made:
   * LoseLife hits only the opponents who chose nothing; DrawCards draws `amount` for each of them.
   */
  perOpponentWhoChoseNone?: boolean;
  /** DrawCards: "target opponent may draw a card": each player who would draw chooses whether to (a 'mayDraw' choice). */
  playerMay?: boolean;
  /** ReflexiveTrigger: only if RevealUntil found a card earlier in this resolution (Yuna's Whistle). */
  ifRevealed?: boolean;
  /** ReflexiveTrigger: only if counters were put earlier in this resolution (Auron: "When you do"). */
  ifCountersPut?: boolean;
  /** EndStepLeave: what happens to the source, if it's still the same object. */
  endStepAction?: 'warp' | 'exile' | 'hand' | 'sacrifice';
  /** EndStepLeave: the cards it acts on instead of its source, each only if it's still the same object (myriad: "exile the tokens at end of combat"). */
  leaveCards?: { card: InstanceId; object: number }[];
  /** TargetCardExiledThisWay: the cards exiled earlier in the resolution, each as the object it became in exile (Espers to Magicite: "target creature card exiled this way"). */
  exiledThisWay?: { card: InstanceId; object: number }[];
  /** AttachOneOfPut: the Equipment put onto the battlefield this way, each as the object it became there (fixed as the reflexive trigger is created). */
  equipmentPut?: { card: InstanceId; object: number }[];
  /**
   * Chosen as it resolves, without targeting: CreateTokenCopy's permanent to copy (Good King Mog XII), or
   * ReturnToBattlefield's card ("you may put a land card from a graveyard onto the battlefield tapped under your
   * control", Soul of Windgrace; `target` You, `filter`, `optional` for "you may"). The card can't be chosen until
   * then, so a card put into a graveyard after the ability went on the stack counts too.
   */
  chooseOnResolution?: boolean;
  /** ReturnToBattlefield with `chooseOnResolution`: "from a graveyard": any player's graveyard, not only yours. */
  fromAnyGraveyard?: boolean;
  /** PutFromHand: from your graveyard too (Worldsoul's Rage, Kastral); with `counters`, each enters with them (Kastral's finality counter). */
  alsoFromGraveyard?: boolean;
  /** CreateToken: an X/X token, X being this count as it's created (Formless Genesis: land cards in your graveyard). */
  tokenSizeFromCount?: CountKind;
  /** CreateToken: an X/X token, X being this amount ("an X/X Shark, where X is that spell's mana value"). */
  tokenSizeFromAmount?: Amount;
  /** TargetSpellPermanentOrGraveyardCard: a spell or any permanent, lands included, but no graveyard card (Venser, Shaper Savant). */
  spellOrPermanent?: boolean;
  /** AddMana with `manaType`: the mana is restricted (Steelswarm Operator's second ability). */
  manaRestricted?: ManaRestriction | 'noncreatureSpell';
  /** AddMana: "Until end of turn, you don't lose this mana as steps and phases end" (Rousing Refrain). */
  manaUntilEndOfTurn?: boolean;
  /** Discard: the card is exiled instead, and its owner may play it for as long as it stays exiled; spells cast this way cost {1} more and lands enter tapped (Lightstall Inquisitor). */
  exileToPlayTaxed?: boolean;
  /** ShuffleGraveyardIntoLibrary: your hand too (Weftwalking). */
  alsoHand?: boolean;
  /** ShuffleGraveyardIntoLibrary: you gain 1 life for each card shuffled in (Elixir). */
  gainLifePerCard?: boolean;
  /** CantCastSpellsThisTurn: only noncreature spells. */
  noncreatureOnly?: boolean;
  /** ExileTopCardToPlay: from the damaged player's library, with no permission yet (AllowPlayExiledThisWay grants it). */
  fromDefendersLibrary?: boolean;
  /** Exile: "return that card to the battlefield under its owner's control at the beginning of the next end step" (Conciliator's Duelist). */
  returnAtNextEndStep?: boolean;
  /** Exile with `returnAtNextEndStep`: "with a +1/+1 counter on it" (Parting Gust); this many. */
  returnCounters?: number;
  /** With `returnCounters`: the kind of counter, +1/+1 by default ("with a flying counter on it": Salvation Swan). */
  returnCounter?: AnyCounter;
  /** ReturnToBattlefield: the returned creatures gain haste and go back to their owner's hand at the next end step (Random Encounter). */
  returnToHandAtEndStep?: boolean;
  /** GainControl: only until end of turn (it goes back at cleanup). AttachEquipmentTo: the Equipment is unattached then too. */
  untilEndOfTurn?: boolean;
  /** DrawUnlessPays: how much generic mana the caster pays to stop the draw (default 1). */
  payGeneric?: number;
  /** CounterUnlessPaysWard: what the ward asks for. */
  ward?: WardCost;
  /** CounterUnlessPays: a spell countered this way is exiled instead of put into its owner's graveyard. */
  exileCountered?: boolean;
  /** DealDamage with damageSource PreviousTarget: the chosen creature also deals the damage to itself ("and X damage to itself", Self-Destruct). */
  damageItself?: boolean;
  /** SearchLibraryToHand: search your graveyard too ("search your library and/or graveyard", Delivery Moogle). */
  alsoGraveyard?: boolean;
  /** SearchLibraryTo...: the cards found must have different names. */
  differentNames?: boolean;
  /** SearchLibraryTo...: the cards found must share a basic land type (Myriad Landscape). */
  shareLandType?: boolean;
  /** Only if a card chosen in the last choice has this subtype ("if you put a Town card into your hand this way"). */
  ifChoseSubtype?: string;
  /** Cache Grab: "If you control a Squirrel or returned a Squirrel card to your hand this way": a permanent you control, or a card chosen in the last choice, with this subtype. */
  ifControlOrChoseSubtype?: string;
  /** BecomeCreature: the permanent becomes a creature with this base power and toughness and these subtypes, in addition to its other types (no end). */
  becomes?: Animation;
  /** BecomeCreature: its base power and toughness are each the effect's amount (Fractalize: X plus 1). */
  becomesPTFromAmount?: boolean;
  /** Only if you control the creature with the greatest power or tied for it (Summon: Fenrir). */
  ifYouControlGreatestPower?: boolean;
  /** CreateDelayedTrigger: "when you next ..." (it triggers only once). */
  next?: boolean;
  /** CreateDelayedTrigger: the delayed trigger keeps this ability's triggering object ("return that card": Avacyn). */
  keepSubject?: boolean;
  /** LoseLife: each target player loses as much life as they've lost this turn (Archfiend of Despair). */
  lifeLostThisTurn?: boolean;
  /** RevealUntil: from the target player's library; the card found enters the battlefield under your control, and you lose life equal to its mana value (Jhoira). */
  fromTargetPlayer?: boolean;
  /** LookAtTopPutMatching: up to this many instead of one if you gained life this turn (Follow the Lumarets). */
  takeIfGainedLife?: number;
  /** LookAtTopPutMatching: two instead of one if there's an instant card and a sorcery card in your graveyard (Flow State). */
  takeTwoIfInstantAndSorceryInGraveyard?: boolean;
  /** Tap: put this many stun counters on each tapped creature (Homesickness, Procrastinate: `amount`). */
  stun?: boolean;
  /** LookAtTopPutMatching: the cards taken have total mana value at most this (Ao, the Dawn Sky). */
  maxTotalManaValue?: number;
  /** LookAtTopPutMatching: "reveal the top four cards of your library" (Satyr Wayfinder, Atraxa): every player sees them, not only their controller.
   *  PutTopCardIfLand: "reveal the top card" (Summon: Esper Maduin); without it the card is only looked at (Explorer's Scope, Fecund Greenshell). */
  revealTop?: boolean;
  /** LookAtTopPutMatching: "you may reveal a land card from among them and put it into your hand" (Commune with Beavers): the cards taken are revealed. */
  revealTaken?: boolean;
  /**
   * LookAtTopPutMatching: "You may put it onto the battlefield if it's your turn. If you don't, put it into your hand"
   * (Whiskervale Forerunner).
   */
  lookBattlefieldIfYourTurn?: boolean;
  /** SearchLibraryToHand, ToBattlefield, ToTop: "search your library for a creature card, reveal it" (Ranger-Captain of Eos): the cards found are revealed. Landcycling always is. */
  revealFound?: boolean;
  /** LookAtTopPutMatching: cards not taken stay on top of the library, in order ("look at the top card ... you may put it into your hand"). */
  restStayOnTop?: boolean;
  /** LookAtTopPutInHand, LookAtTopPutMatching and RevealUntil: "put the rest on the bottom of your library in any order" (not a random order). */
  restAnyOrder?: boolean;
  /** CreateDelayedTrigger: you get an emblem with this ability instead; it lasts the rest of the game (Sephiroth). */
  emblem?: boolean;
  /** CreateDelayedTrigger: "until the end of your next turn, whenever ..." (Season of the Bold). */
  throughYourNextTurn?: boolean;
  /** ChooseGraveyardCards: you choose the card instead of each opponent (Bind to Life, with `milledThisWay`). */
  byYou?: boolean;
  /** Only on the Nth time this ability resolves this turn ("if this is the fourth time this ability has resolved this turn"). */
  ifNthResolutionThisTurn?: number;
  /** GrantKeywords/GrantFlags/ModifyPT: until your next turn instead of until end of turn (Hydaelyn). */
  untilYourNextTurn?: boolean;
  /** The amount is doubled if the spell was kicked (Chocobo Kick). */
  doubleIfKicked?: boolean;
  /** RevealTopToHandLoseLife: each opponent loses the life instead of you (Yuriko). */
  opponentsLose?: boolean;
  /** ExileTopCardToPlay: playable only during turns a lore counter is put on the source (Summon: Brynhildr). */
  whileSourceGetsLore?: boolean;
  /** ExileUntilFound: only a card with lesser mana value than the triggering spell; the rest go on the bottom in a random order (Jodah). */
  lesserThanSubject?: boolean;
  restToBottom?: boolean;
  /** ExileUntilFound with `lesserThanSubject`: castable until end of turn (timing applies), not only right away (Codie). */
  castThisTurn?: boolean;
  /**
   * ExileUntilFound with `restToBottom`: a found card that isn't cast right away goes on the bottom with the rest, in a
   * random order (cascade, rule 702.85a; Jodah: "Put the rest on the bottom"). Without it the card stays in exile.
   */
  uncastToBottom?: boolean;
  /** ExileUntilFound: discover (rule 701.57): cast the card free right away, or it goes to your hand. */
  discover?: boolean;
  /** CreateTokenCopy (or CreateToken: Manaform Hellkite): the token is exiled at the beginning of the next end step (Inalla); ReturnToBattlefield: the card is (Vindictive Triumph). */
  exileAtEndStep?: boolean;
  /** CreateTokenCopy with `sacrificeAtEndStep`: at your next end step, not just the next one. */
  atYourEndStep?: boolean;
  /** CreateTokenCopy: the copies' equip abilities cost this much less; sacrificed at the beginning of the next upkeep (Firion). */
  equipCostsLess?: number;
  sacrificeAtNextUpkeep?: boolean;
  /** AddCounters: "up to N": the controller adds them one at a time and may stop (Esper Terra's lore counters). */
  upToChoice?: boolean;
  /** AddCounters: "put your choice of a +1/+1 counter or two charge counters on up to one other target artifact" (Inspirit,
   *  Flagship Vessel): the other choice (`counter` and `amount` are the first), made by the controller as it resolves. */
  orCounters?: { counter?: CounterKind; amount: number };
  /** AttachEquipmentTo: the creature is this earlier target (by position) rather than the effect's own target. */
  toTarget?: number;
  /** ChoosePermanent: what happens to the chosen permanent. */
  choiceThen?: 'bounce' | 'link' | 'counter' | 'attachSource' | 'mark' | 'tap';
  /** ChoosePermanent: only among the permanents that got a counter from this ability's Proliferate (Ripples of Potential). With `anyNumber`, any number of them (none included); with `choiceThen: 'mark'`, later effects act on them (target `ChosenCards`). BecomeCreature with `sacrificeAtEndStep`: sacrificed at the beginning of the next end step (Depthshaker Titan). */
  fromProliferated?: boolean;
  /** AllowPlayExiledThisWay: "you may cast" rather than "play" (no lands). */
  castOnly?: boolean;
  /** CopySpell: a copy of this spell itself (Sevinne's Reclamation); a copy doesn't copy itself again. */
  copySelf?: boolean;
  /** CopySpell: demonstrate (rule 702.144a); "you may copy it. If you do, choose an opponent to also copy it." */
  demonstrate?: boolean;
  /** ExileUntilFound: the found card may be cast free right away, as this resolves (Creative Technique). */
  castNow?: boolean;
  /**
   * ExileUntilFound: "You may cast that card by discarding a card rather than paying its mana cost" (The Infamous
   * Cruelclaw): cast right away, with a discard in place of its mana cost (`castPermission.discardCost`).
   */
  castByDiscarding?: boolean;
  /** CreateDelayedTrigger: it waits for the next turn ("at the beginning of the next turn's upkeep": Arcane Denial). */
  nextTurn?: boolean;
  /** CreateDelayedTrigger: the delayed trigger is controlled by the previous target's controller (Arcane Denial: "Its controller may draw"). */
  forPreviousTargetController?: boolean;
  /** DivideDamage: among this ability's chosen targets, each getting at least 1; the split is announced with the targets (`division`). */
  amongTargets?: boolean;
  /** AddSubtypes: the subtypes gained. */
  addSubtypes?: string[];
  /** AddCounters: then double the number of +1/+1 counters on it (Sazh Katzroy). */
  thenDouble?: boolean;
  /** ModifyPT: also add (n - 1) times the creature's current power and toughness ("double" is 2, "triple" is 3: Tifa's Limit Break). */
  multiplyPT?: number;
  /** CopyCreature: name exception, duration, retained resolving trigger, and optional buffs to both objects. */
  copyName?: string;
  copyUntilEndOfTurn?: boolean;
  /** "The 'legend rule' doesn't apply to permanents you control this turn" (Hall of Echoes). */
  legendRuleOffThisTurn?: boolean;
  copyKeepTrigger?: boolean;
  /** Exile: each exiled creature's controller creates this token (Curse of the Swine: a 2/2 Boar). */
  controllerCreatesToken?: CardDefId;
  /** DivideDamage with `amongTargets`: only among the targets of the slots with this `group`. */
  amongGroup?: string;
  /** CopyCreature: it becomes the copy at once, with no "may" (Muddle: "becomes a copy of up to one target"). */
  copyAtOnce?: boolean;
  /** CopyCreature: the copy also has these triggered abilities (Muddle: "except it has myriad"). */
  copyAddTriggers?: TriggerSpec[];
  /** CreateDelayedTrigger: the delayed trigger acts on the previous target (its triggering card: Surge to Victory's exiled card). */
  keepPreviousTarget?: boolean;
  copyKeywords?: Keyword[];
  copyBuffBoth?: boolean;
  /** GrantTrigger: the combat damage ability to grant until cleanup. */
  trigger?: TriggerSpec;
  /** GainControl: give the permanent to the player captured by the trigger, or to the player chosen as target `from` ("target opponent gains control"). */
  giveTo?: 'SubjectController' | 'TargetPlayer' | 'DefendingPlayer';
  /** Affect the source only if it is still the same object as when it triggered. */
  sameObject?: boolean;
  effect: EffectKind;
  amount?: Amount;
  target: TargetKind;
  /** For TargetPermanent, TargetCardInGraveyard and SearchLibraryToHand: what qualifies. */
  filter?: ObjectFilter;
  /** CreateToken, or the one land-mill reward for MillAndGrantOneCast: token card id. */
  token?: CardDefId;
  /** ModifyPT. */
  power?: number;
  /** ModifyPT: subtract `amount` instead of adding it ("-X/-X"). */
  subtractAmount?: boolean;
  /** ModifyPT: `amount` is added to `power` ("+X/+0, where X is the number of Soldiers you control"). */
  powerFromAmount?: boolean;
  /** ModifyPT: `amount` is added to `toughness` too ("+1/+1 for each opponent you attacked"). */
  toughnessFromAmount?: boolean;
  /** AdditionalCombat: "if it's the first combat phase of your turn". */
  onlyFirstCombat?: boolean;
  /** AdditionalCombat: "after this phase", in a main phase of your turn (Moraug's landfall). */
  afterThisMain?: boolean;
  /** AdditionalCombat: "At the beginning of that combat, untap all creatures you control." */
  untapCreatures?: boolean;
  /** ExileTopCardToPlay: "for as long as that card remains exiled, you may play it if you control a [Kavu]" (Possibility Technician). */
  whileYouControlSubtype?: string;
  /** ExileTopCardToPlay: playable only during your turn while you've sacrificed a nontoken permanent this turn, and while you control the source (Evendo Brushrazer). */
  whileSacrificedNontoken?: boolean;
  /** Only if the triggering creature's power is less than (or, 'notLess', at least) the source's (Shelinda). */
  subjectPowerVsSource?: 'less' | 'notLess';
  /** Only if you gained at least / less than this much life this turn (Aerith). */
  ifLifeGainedThisTurn?: { atLeast?: number; below?: number };
  /** Only if the previous target's mana value is at least this ("if the exiled card's mana value is 4 or greater"). */
  ifPreviousTargetManaValueAtLeast?: number;
  /** Only if your life total is at most half your starting life total (Cecil). */
  ifLifeAtMostHalfStarting?: boolean;
  /** Only if the previous target matches this filter ("if a creature card was exiled this way"). */
  ifPreviousTargetIs?: ObjectFilter;
  /** Only if the previous target's mana value is at most this (Fatal Push). */
  ifPreviousTargetManaValueAtMost?: number;
  /** Revolt: only if (true) or unless (false) a permanent left the battlefield under your control this turn. */
  ifRevolt?: boolean;
  /** Void: only if (true) or unless (false) a nonland permanent left the battlefield this turn or a spell was warped this turn. */
  ifVoid?: boolean;
  /** Only during your turn (true) or only when it isn't your turn (false): Zealous Display. */
  ifYourTurn?: boolean;
  /** In an attack trigger: only if (true) or unless (false) the triggering creature attacks one of your opponents, not a planeswalker (Scriv's Contract). */
  ifAttackingYourOpponent?: boolean;
  /** CreateToken: an Aura token enters attached to the previous target (Scriv: "a Contract attached to target creature an opponent controls"). */
  attachToPreviousTarget?: boolean;
  /** LoseLife: then each of those players sacrifices a permanent matching this, of their choice (Priest of Forgotten Gods). */
  thenSacrifice?: ObjectFilter;
  /** ReturnFromGraveyardToHand: not a card sacrificed earlier in this resolution (Deadly Brew: "another permanent card"). */
  excludeSacrificedThisWay?: boolean;
  /** AddMana with `manaTypes`: each mana's type is chosen separately (Culling Ritual: "Add {B} or {G} for each"). */
  chooseEach?: boolean;
  /** Only if (or with `not`, unless) a count is at least `atLeast` ("if seven or more land cards are in your graveyard"). */
  ifCount?: { count: CountKind; atLeast: number; not?: boolean };
  /** Destroy: "It can't be regenerated" (rule 701.19c): regeneration shields don't replace this destruction (Putrefy). */
  noRegenerate?: boolean;
  /** LookAtTopPutMatching: where the chosen cards go, and whether any number may be chosen (otherwise up to one). */
  lookTo?: 'hand' | 'battlefield' | 'landsToBattlefield' | 'exile';
  /** PutTopCardIfLand: "Otherwise, put it into your hand" (Fecund Greenshell): a card that isn't a land goes to your hand. */
  elseToHand?: boolean;
  /**
   * LookAtTopPutMatching with `lookTo: 'exile'` (Portent of Calamity): "You may cast a spell from among the exiled cards
   * without paying its mana cost if you exiled four or more cards this way. Then put the rest of the exiled cards into
   * your hand."
   */
  castOneFreeIfExiledAtLeast?: number;
  /** AddCounters (Eluge): "It's an Island in addition to its other types for as long as it has a flood counter on it." */
  subtypeWhileCounter?: string;
  /** LookAtTopPutMatching onto the battlefield: tapped (Ignis), or tapped and attacking with indestructible until end of turn (Winota). */
  lookEntersTapped?: boolean;
  lookAttacking?: boolean;
  /**
   * LookAtTopPutMatching onto the battlefield: "When you put one or more Equipment onto the battlefield this way, you may attach one of them
   * to a Samurai you control" (Gilgamesh): a reflexive trigger whose creature you control matches this filter.
   */
  attachOneTo?: ObjectFilter;
  /** Only if your graveyard has at least / fewer than this many cards (threshold). */
  ifYourGraveyard?: { atLeast?: number; below?: number };
  /** Only if you control at least `atLeast` (default 1) permanents matching `filter` (metalcraft). */
  ifYouControl?: { filter: ObjectFilter; atLeast?: number };
  /** The amount is this instead if you control a permanent matching `filter` ("If you control a Bird, counter that spell unless its controller pays {4} instead": Dazzling Denial). */
  amountIfYouControl?: { filter: ObjectFilter; amount: number };
  toughness?: number;
  /** GrantKeywords. */
  keywords?: Keyword[];
  /** GrantFlags. */
  flags?: TemporaryFlag[];
  /** ReturnToBattlefield: enter attached to a creature returned for this chosen-target index. */
  attachToReturnedTarget?: number;
  /** ReturnToBattlefield: attached to the ability's triggering creature (Gift of Immortality's delayed return). */
  attachToSubject?: boolean;
  /** ReturnToBattlefield in a reflexive trigger: attached to the token the first part created (Forum Filibuster; fixed as `attachToCard`). */
  attachToCreatedToken?: boolean;
  attachToCard?: InstanceId;
  /** RevealUntil: you may put the found card onto the battlefield; if you don't, it goes into your hand (Songbirds' Blessing). */
  mayBattlefieldElseHand?: boolean;
  /** LookAtTopPutMatching onto the battlefield: an Equipment put this way may be attached to a creature you control (Armored Skyhunter). */
  attachEquipmentToYourCreature?: boolean;
  /** ReturnToBattlefield: extra +1/+1 counters. */
  counters?: number;
  /** AddCounters, ReturnToBattlefield, or KeepAndSacrificeRest's vow: a named counter. */
  counter?: CounterKind;
  /** AddCounters: monstrosity (rule 701.37): only if the source isn't monstrous yet, and it becomes monstrous. */
  monstrosity?: boolean;
  /** Adapt (rule 701.46): only if the source has no +1/+1 counters on it. */
  ifSourceHasNoCounters?: boolean;
  /** MoveCounters: one counter of any kind (the engine picks which). */
  anyKind?: boolean;
  /** MoveCounters: every counter. */
  allCounters?: boolean;
  /** PutLastCounters: the triggering card's counters instead of the source's. */
  countersOf?: 'TriggeringCard';
  /**
   * DealDamage: the triggering object deals the damage ("that creature deals
   * damage equal to its power"), or the previous chosen target ("it deals
   * damage equal to its power to each other creature"), which isn't dealt any itself.
   */
  /** `EquippedCreature`: the creature the source Aura or Equipment is attached to deals it, equal to its power when the amount is `sourcePower` (Pain for All), or fights (Meltstrider's Resolve). */
  damageSource?: 'TriggeringObject' | 'PreviousTarget' | 'EquippedCreature';
  /** SearchLibraryToHand: onto the battlefield tapped instead if an opponent controls more lands than you (Scholar of New Horizons). */
  toBattlefieldIfBehindOnLands?: boolean;
  /** Only happens if this is true ("if this spell was cast from a graveyard", "... from exile"). */
  /** `controlChanged`: only if an earlier GainControl of the same ability changed a permanent's controller ("if they do"). */
  /** `giftPromised` / `giftNotPromised`: whether its spell's gift was promised (Kitnap's "if the gift wasn't promised"). */
  if?: 'castFromGraveyard' | 'notCastFromGraveyard' | 'castFromExile' | 'castFromHand' | 'notCastFromHand' | 'kicked' | 'notKicked' | 'controlChanged' | 'giftPromised' | 'giftNotPromised';
  /** AddMana without manaType: the colors the player may choose from (default any color). */
  manaTypes?: Color[];
  /** AddMana: one mana of any color in your commander's color identity (Opal Palace); none if it has no colors. */
  commanderIdentityColors?: boolean;
  /** AddMana: if this mana is spent to cast your commander, it enters with additional +1/+1 counters equal to the times it's been cast from the command zone (Opal Palace). */
  opalMana?: boolean;
  /** Only if the previous target's power is at least this (Yavimaya Bloomsage: "if that creature has power 7 or greater"). */
  ifPreviousTargetPowerAtLeast?: number;
  /** Only if the previous target's power is at most this; its last known power if it left the battlefield (Driftgloom Coyote: "if that creature had power 2 or less"). */
  ifPreviousTargetPowerAtMost?: number;
  /**
   * With `ifPreviousTargetPowerAtMost`: it also happens if you control at least `atLeast` (default 1) permanents
   * matching `filter` (Reptilian Recruiter: "If that creature's power is 2 or less or if you control another Lizard").
   */
  orIfYouControl?: { filter: ObjectFilter; atLeast?: number };
  /**
   * DealDamage to players: each player is dealt damage equal to the number of permanents matching this filter that
   * they control, instead of `amount` (Sunspine Lynx: "it deals damage to each player equal to the number of nonbasic
   * lands that player controls").
   */
  perPlayerMatching?: ObjectFilter;
  /**
   * Attach: attach the previous target (an Equipment or Aura) to this effect's targets, rather than the source
   * (Blacksmith's Talent: "attach target Equipment you control to up to one target creature you control").
   */
  attachPreviousTarget?: boolean;
  /**
   * CreateDelayedTrigger: the delayed trigger's effects remember the cards ExileTopCardToPlay exiled earlier in this
   * resolution, each as the object it became in exile (their `exiledThisWay`), for `{of: 'stillExiledThisWay'}`
   * (Dragonhawk, Fate's Tempest: "for each of those cards that are still exiled").
   */
  keepExiledToPlay?: boolean;
  /** Only happens if the source's power is at least this ("if Cloud has power 7 or greater"). */
  ifSourcePowerAtLeast?: number;
  /** Only happens if the source has at least this many +1/+1 counters ("then if it has three or more +1/+1 counters on it"). */
  ifSourceCountersAtLeast?: number;
  /** Which counters `ifSourceCountersAtLeast` counts (default +1/+1). */
  sourceCounterKind?: AnyCounter;
  /** SpellCast triggers: only happens if at least this much mana was spent on the triggering spell ("if four or more mana was spent"). */
  ifSubjectManaSpentAtLeast?: number;
  /** Increment's intervening "if": the triggering spell's mana spent is greater than the source's power or toughness. */
  ifSubjectManaSpentOverSourcePowerOrToughness?: boolean;
  /** Only if the triggering object had (or has) one or more counters on it ("if it had one or more counters on it": Ambitious Augmenter). */
  ifSubjectHadCounters?: boolean;
  /** Only if this spell or ability has drawn one or more cards so far ("If you draw one or more cards this way": Transcendent Archaic). */
  ifDrewThisWay?: boolean;
  /** Only if this spell or ability made you discard a card so far ("You may discard a card. If you do, ...": Quintorius, History Chaser). */
  ifDiscardedThisWay?: boolean;
  /** Only if this spell or ability exiled one or more nonland cards so far (Augusta's reflexive trigger). */
  ifNonlandExiledThisWay?: boolean;
  /** Only if this spell or ability exiled a card from your graveyard so far ("You may exile a card from your graveyard. If you do, ...": Heated Argument). */
  ifExiledFromGraveyardThisWay?: boolean;
  /** CopySpell: a copy of a creature spell gains haste, and "At the beginning of the end step, sacrifice this token" (Choreographed Sparks). */
  copyHasteSacrifice?: boolean;
  /** Exile: for each creature exiled this way, its controller searches for a basic land card, puts it onto the battlefield tapped, then shuffles (Winds of Abandon). */
  controllerSearchesBasic?: boolean;
  /** Vote: the options, in order. */
  voteOptions?: string[];
  /** Only if the previous target is another permanent, not the source (backup: "If that's another creature, it gains ..."). */
  ifPreviousTargetNotSource?: boolean;
  /** CreateTokenCopy: of a card (in exile or a graveyard), not a permanent (Restore Relic: "Create a token that's a copy of it"). */
  copyOfCard?: boolean;
  /** SpellCast triggers: only happens if less than this much mana was spent ("if five or more mana was spent, ... instead": Opus). */
  unlessSubjectManaSpentAtLeast?: number;
  /** Converge: only targets with mana value at most the colors spent on this spell (Prismatic Ending). */
  ifTargetManaValueAtMostColorsSpent?: boolean;
  /** CreateToken in an attack trigger: tapped and attacking the player the triggering creature attacked (Najeela). */
  attackingLikeSubject?: boolean;
  /** CreateToken: for each opponent, `amount` tokens that attack that opponent this turn if able (Furygale Flocking). */
  eachOpponentMustAttack?: boolean;
  /** ReturnToBattlefield on This: enter attacking; choose a defending player during resolution. */
  attacking?: boolean;
  /** PutFromHand in an attack trigger: a chosen enchantment card enters tapped and attacking the player the triggering creature attacked (Summoner's Grimoire). */
  enchantmentsEnterAttacking?: boolean;
  /** SearchLibraryToBattlefield or ReturnToBattlefield: the card enters tapped. */
  entersTapped?: boolean;
  /** Exile: also exile every token that player controls with the same name (Legions to Ashes). */
  sameNameTokens?: boolean;
  /** Discard: as many cards as they like. */
  anyNumber?: boolean;
  /** Discard: "may discard their hand": all of it or none. */
  wholeHand?: boolean;
  /** EachMatchingDealsDamage: each creature deals the damage to its own controller instead of to the targets (Rakdos Charm: `amount` 1; without `amount`, its power). */
  toController?: boolean;
  /** EachMatchingDealsDamage: each creature deals damage to itself equal to its power (Wave of Reckoning). */
  toItself?: boolean;
  /** Discard: "discard `amount` cards unless you discard a card matching this" (Thirst for Knowledge: an artifact card). */
  orOneMatching?: ObjectFilter;
  /** AllowCastFromGraveyard: the card isn't exiled afterwards (Emry, Lurker of the Loch). */
  noExileAfter?: boolean;
  /** Discard/Sacrifice: up to amount. AddCounters: may put one counter on the chosen target. */
  optional?: boolean;
  /** KeepAndSacrificeRest: the spell's controller chooses for each player (Tragic Arrogance). Discard: they reveal their hand and you choose a card matching `filter` (Grief). */
  chooser?: 'You';
  /** KeepAndSacrificeRest: keep at most one of each of these types. */
  onePerType?: CardType[];
  /** Only if the last choice picked something ("If you do"), or a creature / noncreature card (Mog). */
  /** `none`: only if nothing was chosen ("sacrifice it unless you sacrifice a land": The Gitrog Monster). */
  ifChose?: 'any' | 'none' | 'creature' | 'noncreature';
  /** ExileTopCardToPlay: playable until end of turn, not while you control the source. */
  thisTurn?: boolean;
  /** An "up to one" target left out applies to the spell or ability's first target instead ("distribute two counters among one or two targets"). */
  elseFirstTarget?: boolean;
  /** CreateTokenCopy: sacrifice the copies at the beginning of the next end step. */
  sacrificeAtEndStep?: boolean;
  /** CreateToken with `sacrificeAtEndStep` and `atYourEndStep`: at the end step of your next turn, not this one (Kav Landseeker). */
  onYourNextTurn?: boolean;
  /** ExileUntilFound: the card is cast this turn by paying its costs, not free (Territorial Bruntar). */
  payCost?: boolean;
  /** ChoosePermanent: the previous target player chooses instead of you ("target opponent may have you ...": Terrapact Intimidator). */
  chosenByPreviousTargetPlayer?: boolean;
  /** ReturnToBattlefield: the card has no abilities for as long as it stays on the battlefield; with `addSubtypes`, it gains those subtypes too (Xu-Ifit). */
  losesAbilities?: boolean;
  /** Only if X is at least this ("if X is 6 or more"). */
  ifXAtLeast?: number;
  /** Only if an opponent has cast a spell of one of these colors this turn (Veil of Summer). */
  ifOpponentCastColorThisTurn?: Color[];
  /** HexproofFromColorsThisTurn: the colors. */
  hexproofColors?: Color[];
  /** ReturnToBattlefield: only if X is at least this, the permanent becomes a creature with `becomes` too, in addition to its other types (Dance of the Manse). */
  becomesIfXAtLeast?: number;
  /** ChoosePermanent: exactly this many (none if there are fewer): "from each of two creatures you control" (Dyadrine).
   * An optional Sacrifice: that many or none, and none if there are fewer ("you may sacrifice three other nonland permanents": Scavenger's Talent). */
  exactly?: number;
  /**
   * Sacrifice: "target opponent exiles an enchantment they control" (Early Winter): the player chooses, and the
   * permanent is exiled instead of sacrificed. Discard: "target opponent exiles a card from their hand" (Ruthless
   * Negotiation): the player chooses, and the card is exiled, not discarded.
   */
  exileInstead?: boolean;
  /** "If they lost life this turn" (true) or "Otherwise" (false): the previous target player (Thought-Stalker Warlock). */
  ifPreviousTargetLostLifeThisTurn?: boolean;
  /** Only if you control no permanent matching this ("if you don't control a Snail": Wick, the Whorled Mind). */
  ifYouControlNone?: ObjectFilter;
  /** ReflexiveTrigger: only if a card was milled earlier in this resolution ("Mill three cards. When you do": Wick's Patrol). */
  ifMilled?: boolean;
  /** LoseLifeUnlessSacrificeOrDiscard: "for each blight counter on it" (Rottenmouth Viper): repeated this many times, each opponent choosing in turn order each time. */
  repeat?: Amount;
  /** PutFromHand: the permanent gains haste, "when this leaves the battlefield, it deals damage equal to its mana value to each creature" and "at the beginning of your end step, sacrifice this" (Terminal Velocity). */
  terminalVelocity?: boolean;
  /** Sacrifice: each chosen permanent is exiled instead, linked to the source (Sothera: "chooses a creature they control and exiles it"). */
  exileLinked?: boolean;
  /** Sacrifice of the source itself (`filter.self`): done right away, with no card to pick (Command Bridge, Chorale of the Void). */
  noChoice?: boolean;
  /** AddCounters: the same number of those counters is removed at the beginning of the next end step (Systems Override). */
  removeAtEndStep?: boolean;
  /** CreateTokenCopy: "except it's legendary" (Adagia). */
  copyLegendary?: boolean;
  /** Counter: you draw a card if less mana was spent on the countered spell than its mana value (Unravel). */
  drawIfUnderpaid?: boolean;
  /** CreateToken: "sacrifice that token at end of combat" (Kavaron Harrier): a delayed trigger that sacrifices them. */
  sacrificeAtEndOfCombat?: boolean;
  /** DealDamage: twice the damage if the previous target matches this (Cut Propulsion: a creature with flying). */
  doubleIfPreviousTargetIs?: ObjectFilter;
  /** CounterUnlessPays: if the spell's controller pays, you create this token (Divert Disaster). */
  tokenIfPaid?: CardDefId;
  /** DealDamage: remember the excess damage dealt, for a later `{ of: 'excessDamage' }` (Violent Echoes). */
  recordExcess?: boolean;
  /** DealDamage: then create this token if excess damage was dealt (Orbital Plunge). */
  tokenIfExcess?: CardDefId;
  /** LoseLife: half the target player's life, rounded up (Alpharael). */
  halfLifeRoundedUp?: boolean;
  /** LoseLife: half the target player's life, rounded down (Pox Plague). */
  halfLifeRoundedDown?: boolean;
  /** FlipCoin: flip this many coins (heads are counted for `coinHeadsThisWay`). */
  coins?: number;
  /** LookAtTopPutMatching: take up to this many (Zimone's Experiment: "up to two"). */
  lookTake?: number;
  /** SearchLibraryToHand: "put it into your hand or graveyard" (Dina's Guidance). */
  handOrGraveyard?: boolean;
  /** Mill: "You may play that card this turn" (Tablet of Discovery). */
  mayPlayMilledThisTurn?: boolean;
  /** With an `anyNumberOfTargets` or `repeatSlots` effect just before it: repeated after each of that effect's targets, for that target (Rabid Attack's "each get +1/+0 and gain ..."; Seasoned Cryomancer's stun counter). */
  perAnyTarget?: boolean;
  /** CreateDelayedTrigger with `next`: it waits until it triggers, on a later turn if need be. */
  untilFires?: boolean;
  /** CreateDelayedTrigger: it lasts until this combat phase ends (Stensian Sanguinist: "deals combat damage to a player this combat"). */
  thisCombat?: boolean;
  /** MoveCounters: from this permanent (Tester of the Tangential). */
  fromThis?: boolean;
  /** ExileAndCopyToCast: you may cast the copy right away without paying its mana cost (Roving Actuator). */
  castFreeNow?: boolean;
  /** ObjectFilter-like limit for PutFromHand: mana value at most this count (Anticausal Vestige). */
  manaValueAtMostCount?: CountKind;
  /** ExileTopCardToPlay: playable until your next end step, or until the end of your next turn. */
  playUntil?: 'yourNextEndStep' | 'endOfYourNextTurn';
  /**
   * ExileTopCardToPlay: "Exile the top two cards of your library. Choose one of them. Until end of turn, you may play
   * that card" (Fireglass Mentor): the cards are exiled, then one is chosen (`playOneExiled`) and only it may be played.
   */
  chooseOneToPlay?: boolean;
  /** ExileTopCardToPlay: playable until another card is exiled with the same source (Furious Rise). */
  untilNextFromSource?: boolean;
  /** Only if the last coin flip of this spell or ability was won ("If you win the flip, ..."). */
  ifWonFlip?: boolean;
  /** Only if a permanent was sacrificed earlier in this spell ("Sacrifice a creature. If you do, ..."). */
  ifSacrificed?: boolean;
  /** AddCounters on AllPermanents: the controller chooses one of them to get all `amount` counters ("put two +1/+1 counters on a creature you control": Breena). */
  chooseOne?: boolean;
  /**
   * AddCounters: on one of the targets chosen for the slots with this `group`, picked by the controller as it resolves
   * from those still legal (Aerith Rescue Mission: "Tap up to three target creatures. Put a stun counter on one of them.").
   */
  onOneOfGroup?: string;
  /** "Up to one target": the target may be left out. */
  upTo?: boolean;
  /** Only if this effect's controller sacrificed something earlier in it ("If you sacrificed a creature this way"). */
  ifYouSacrificed?: boolean;
  /** Only if you've (true) or you haven't (false) scried or surveilled this turn (Desperate Futurescribe). */
  ifScriedOrSurveiledThisTurn?: boolean;
  /** Surveil: a card put into the graveyard this way that matches goes to your hand instead (Chandra, Chill of Compliance). */
  returnIfMatches?: ObjectFilter;
  /** PutIntoLibrary: its owner chooses top or bottom; if they put it on top, the source deals this much damage to them (Clash of Elements). */
  damageIfTop?: number;
  /** Discard (chooser You): the chosen card is exiled instead; you may cast it while you have threshold, spending mana as though it were any type (Null Summoner). */
  exileToCastWithThreshold?: boolean;
  /** Discard (chooser You): "Exile that card" instead (Cruelclaw's Heist). */
  exileChosen?: boolean;
  /** With `exileChosen`: "you may cast that card for as long as it remains exiled, and mana of any type can be spent to cast it". */
  castWhileExiled?: boolean;
  /** ShieldPlayerUntilNextTurn: all permanents they control phase out, lands too (Perch Protection; Teferi's Reproach's are nonland). */
  phaseOutLands?: boolean;
  /** Discard: at random (Curse-Marred Demon). */
  atRandom?: boolean;
  /** CreateTokenCopy: "At the beginning of the end step, if you don't control a planeswalker, sacrifice this token" (Face Yourself; `copyKeywords` gives it haste). */
  copySacrificeUnlessPlaneswalker?: boolean;
  /** CreateTokenCopy: "except it's a [subtype] in addition to its other types" (Hofri: Spirit). */
  copyAddSubtypes?: string[];
  /** CreateTokenCopy: "except it's a 0/0 Fractal creature in addition to its other types" (Applied Geometry): these types too, and this base power and toughness. */
  copyAddTypes?: CardType[];
  /** CreateTokenCopy: "except it's 1/1" (offspring): this base power and toughness. */
  copyBasePT?: [number, number];
  /**
   * CreateTokenCopy of this permanent: if it has left the battlefield, the token copies it as it last existed there
   * (rule 608.2h; offspring: the token is still made).
   */
  copyLastKnown?: boolean;
  /** CreateTokenCopy of an exiled card: the token has "When this token leaves the battlefield, return the exiled card to its owner's graveyard" (Hofri). */
  copyReturnsExiledCard?: boolean;
  /** CreateTokenCopy with a player target: a copy of each creature that player controls. */
  eachCreatureOfTarget?: boolean;
  /** GrantKeywords: the keyword chosen earlier in this resolution (ChooseKeyword). */
  chosenKeyword?: boolean;
  /** DealDamage: the spell's first target deals it ("target creature you control deals damage ... to that permanent"). */
  damageFromFirstTarget?: boolean;
  /**
   * Targets of effects sharing a `group` are one "up to N target" phrase, so
   * each must be a different object (rule 115.3). With `groupOwnersDiffer`,
   * the objects must also belong to different players (controlled, for
   * permanents: "for any number of opponents, ... that player controls") ("for each opponent,
   * up to one target creature card from that player's graveyard").
   */
  group?: string;
  groupOwnersDiffer?: boolean;
  /** The targets of this group all belong to one player ("from a single graveyard"). */
  groupSameOwner?: boolean;
  /** With `group`: the cards must be owned by the player chosen for that phrase's player target (Quandrix Command: "target player shuffles up to three target cards from their graveyard"). */
  groupOwnerIsTargetPlayer?: boolean;
  /** AddCounters: those creatures also gain these keywords until end of turn (Run the Play: flying). */
  thenGrantKeywords?: Keyword[];
  /** SetBasePT: base power and toughness equal to the source's power and toughness (Tanazir Quandrix). */
  ptFromSource?: boolean;
  /** Exile: each player creates this token and puts +1/+1 counters on it equal to the total power of the creatures they controlled exiled this way (Oversimplify). */
  eachPlayerTokenOfExiledPower?: CardDefId;
  /** DivideDamage with `amongTargets`: +1/+1 counters are divided instead of damage (Grove's Bounty). */
  divideCounters?: boolean;
  /** ReturnToBattlefield, ExileAndReturn: under your control instead of its owner's (Restoration Angel). */
  underYourControl?: boolean;
  /** ReturnToBattlefield, ExileAndReturn: the card enters with its back face up ("return it to the battlefield transformed"). */
  transformed?: boolean;
  /** ReturnToBattlefield: unearth (rule 702.84): it gains haste, and is exiled at the next end step or if it would leave. */
  unearth?: boolean;
  /** LookAtTopPutInHand: how many go to your hand. */
  keep?: number;
  /** LookAtTopPutInHand: keep X cards, X being the spell's (Stargaze). */
  keepX?: boolean;
  /** LookAtTopPutInHand: the rest go into your graveyard instead of on the bottom of your library. */
  restToGraveyard?: boolean;
  /** TargetCardInGraveyard: an exiled card with flashback you own can be chosen too ("... or exiled card with flashback you own"). */
  alsoExiledFlashback?: boolean;
  /** AllowCastFromGraveyard: without paying its mana cost. */
  free?: boolean;
  /** AddMana: this type, without a choice ("add {R} for each lore counter"). */
  manaType?: ManaType;
  /** ExileAndCopyToCast: the cost paid rather than the mana cost ("{3}"). */
  castCost?: string;
  /** ExileUntilFound: a creature cast this way gains haste and is sacrificed at the beginning of the next end step. */
  hasteSacrifice?: boolean;
  /** GrantLinkedExileCast: mana of any type can be spent to cast it. */
  anyManaType?: boolean;
  /** Discard: the whole hand, no choice ("discard your hand"). */
  entireHand?: boolean;
  /** GrantKeywords: for as long as you control the source, not until end of turn (Thancred Waters). */
  whileYouControlSource?: boolean;
  /** GainControl: "for as long as it has a shield counter on it" (Shield Broker): control lasts while the permanent has a counter of this kind. */
  whileCounter?: CounterKind;
  /** Sacrifice: "Each player who can't discards a card" (Plaguecrafter): a player with nothing matching to sacrifice discards a card instead. */
  orDiscard?: boolean;
  /** RevealTopLandOrDraw: the land enters untapped and any other card is put into your hand, not drawn (Coiling Oracle). */
  orToHand?: boolean;
  /** AttachEquipmentTo: which chosen target (by index) is the Equipment. */
  from?: number;
}

/**
 * What a triggered ability waits for (rule 603). "Subject" below is the
 * object the event happened to: the creature that entered, died, attacked or
 * dealt damage, or the spell that was cast.
 */
export const TRIGGER_EVENTS = [
  'CoinFlipWon',
  'Reflexive',
  /** "When you cycle this card, ..." (rule 702.29d): made by the engine as the card is cycled, from `cyclingEffects`. */
  'Cycled',
  /** Grouped by attacker controller after a defending player declares blockers. */
  'AttackersUnblocked',
  'SecondMain',
  /** "At the beginning of your first main phase" (precombat). */
  'FirstMain',
  /** The beginning of either main phase (`turn` as for Upkeep; Mana Sculpt: "at the beginning of your next main phase"). */
  'MainPhase',
  'AbilityTargetsCreature',
  'EntersBattlefield',
  'Dies',
  'Attacks',
  'LandPlayed',
  'SpellCast',
  'CombatDamageToPlayer',
  /** One or more of your opponents were dealt noncombat damage (Master of Barbs; with `oneOrMore`). */
  'OpponentDealtNoncombatDamage',
  /** The subject becomes the target of a spell or ability (`byOpponent`: one an opponent controls; Ruric Thar). */
  'BecomesTarget',
  /** The last time counter was removed from this card while it's exiled (suspend, rule 702.62a). */
  'LastTimeCounterRemoved',
  /** One or more of your opponents are dealt combat damage during your turn (Fblthp, Impossibly Lost; with `oneOrMore`). */
  'OpponentsDealtCombatDamageYourTurn',
  /** A token was created (subject: the token; use with `oneOrMore` for "whenever you create one or more creature tokens"). */
  'TokensCreated',
  /** The subject dealt combat damage to anything ("whenever equipped creature deals combat damage"; use with `oneOrMore`). */
  'CombatDamage',
  /** You scry or surveil (Matoya, Archon Elder): once per scry or surveil. */
  'ScryOrSurveil',
  /** An opponent gains control of a permanent from you (Zidane, Tantalus Thief). */
  'OpponentGainsControlFromYou',
  /** At end of combat (`turn` as for BeginCombat). */
  'EndCombat',
  /** A permanent is dealt damage, combat or not (`what`; default this permanent: "when enchanted creature is dealt damage" is `equippedBySource`). */
  'DealtDamage',
  'BeginCombat',
  'Upkeep',
  /** The beginning of the draw step (`turn` as for Upkeep; The Theorist: "each opponent's draw step"). */
  'DrawStep',
  /** "At the beginning of your end step". */
  'EndStep',
  /** Counters were put on a permanent (with `byYou`: by a spell or ability you control). */
  'CountersAdded',
  /** The permanent became tapped (not entering tapped): Kilo, Apogee Mind. */
  'BecomesTapped',
  /** The permanent became untapped. */
  'BecomesUntapped',
  /** A permanent left the battlefield for any zone. */
  'LeavesBattlefield',
  /** A player drew a card (`drawer` says who). */
  'Draws',
  /** A player discarded a card (subject: the card; `discarder` says whose discards count). */
  'Discards',
  /** A card left a graveyard (subject: the card; its owner's graveyard). */
  'LeavesGraveyard',
  /** A card is put into exile from your library or graveyard (Laelia, the Blade Reforged). */
  'ExiledFromLibraryOrGraveyard',
  /** A card was put into a graveyard from anywhere other than the battlefield (subject: the card). */
  'PutIntoGraveyard',
  /** A card was put into a graveyard from anywhere, the battlefield included (subject: the card; Gitrog, Centaur Vinecrasher). */
  'PutIntoGraveyardAnywhere',
  /** The subject dealt damage to anything, combat or not ("whenever Cecil deals damage"). */
  'DealsDamage',
  /** The subject was declared as a blocker ("whenever this creature blocks"). */
  'Blocks',
  /** You attacked with at least `attackersAtLeast` creatures ("whenever you attack with four or more creatures"). */
  'YouAttack',
  /** "Whenever you attack a player": once for each player you attacked (the defender is that player). */
  'YouAttackPlayer',
  /** A Saga's chapter ability (rule 714.2): a lore counter brought it to one of `chapters`. */
  'Chapter',
  /** A permanent was sacrificed. */
  'Sacrificed',
  /** A player activated an ability of a permanent (mana abilities included). Subject: that permanent. */
  'AbilityActivated',
  /** One or more opponents lost life (use with `oneOrMore`). */
  'OpponentLosesLife',
  /** You lost life (with `firstTimeEachTurn`: the first time this turn; Intermediate Chirography). */
  'YouLoseLife',
  /** You gained life (once per life-gain event; lifelink damage is one event per source). */
  'LifeGained',
  /** "Whenever you give a gift" (Jolly Gerbils): a spell or permanent of yours gave its promised gift (rule 702.174). */
  'GiftGiven',
  /** "Whenever you forage" (Corpseberry Cultivator): as a cost or as an effect (rule 701.61). */
  'YouForage',
  /**
   * "Whenever you expend N" (Bloomburrow): you spent your Nth total mana to cast spells this turn, with the spell just
   * cast (`expend` on the trigger). Once each turn for each N; mana spent on abilities doesn't count.
   */
  'YouExpend',
  /** "When this Class becomes level N" (rule 716.2a; `classLevel` on the trigger): the Class gained that level. */
  'ClassLevelGained',
  /**
   * An opponent committed a crime (rule 700.13): their spell or ability
   * targets another player, something another player controls, or a card in
   * another player's graveyard. Once per spell or ability.
   */
  'OpponentCommitsCrime',
  /** "When this is turned face up" (rule 702.37): the permanent was turned face up (subject: this permanent by default). */
  'TurnedFaceUp',
] as const;
export type TriggerEvent = (typeof TRIGGER_EVENTS)[number];

/**
 * Which objects qualify, relative to the card that has the ability: for a
 * trigger's subject, a target, or a card to search for.
 */
export interface ObjectFilter {
  /** Was milled by this spell or ability ("each creature card milled this way"). */
  milledThisWay?: boolean;
  /** Not a token this spell or ability created ("destroy all other creatures": Martial Coup). */
  notCreatedThisWay?: boolean;
  /** Was dealt damage this turn (Qutrub Forayer). */
  damagedThisTurn?: boolean;
  /** A graveyard card that arrived this turn from somewhere other than the battlefield. */
  newGraveyardCardNotFromBattlefield?: boolean;
  /** Matches if any of these filters does ("artifact, enchantment, or tapped creature"); the rest of this filter must hold too. */
  anyOf?: ObjectFilter[];
  /** A Vehicle the card with the ability crewed this turn (Balthier and Fran). */
  crewedBySource?: boolean;
  /** The creature the card with the ability chose (Zenos), or (`notLinkedToSource`) anything else. */
  linkedToSource?: boolean;
  notLinkedToSource?: boolean;
  /** Owned by someone other than the ability's controller ("a spell you don't own"). */
  notOwnedByYou?: boolean;
  /** Is of the card type the source chose as it entered ("spells you cast of the chosen type": Cloud Key). */
  ofSourceChosenType?: boolean;
  /** Excludes the card itself ("another creature"). */
  other?: boolean;
  /** Only the card itself ("when this creature dies, if it had no +1/+1 counters on it"). */
  self?: boolean;
  /** Is a commander ("whenever your commander enters"). */
  commander?: boolean;
  /** DefendingPlayer: the player an attacking creature attacked or damaged ("artifact that player controls"). */
  controller?: 'You' | 'Opponent' | 'DefendingPlayer';
  /** Has at least one of these types. */
  types?: CardType[];
  /** Has none of these types ("noncreature spell"). */
  nonTypes?: CardType[];
  /** Is in all of these categories ("nonland permanent" = permanent + nonTypes land). */
  categories?: CardCategory[];
  /** Has at least one of these subtypes ("a Plains card"). */
  subtypes?: string[];
  /** Has all of these supertypes ("a basic land card"). */
  supertypes?: Supertype[];
  /** Has none of these supertypes ("nonbasic land"). */
  nonSupertypes?: Supertype[];
  tapped?: boolean;
  /** Is face down (morph, disguise, manifest, cloak), or face up with `false`. */
  faceDown?: boolean;
  attacking?: boolean;
  /** Is attacking the player whose ability this is ("target creature attacking you"). */
  attackingYou?: boolean;
  /** Entered the battlefield this turn ("target commander that entered this turn"). */
  enteredThisTurn?: boolean;
  /** Is (or isn't) blocking. */
  blocking?: boolean;
  /** Was cast for its warp cost (and is still on the battlefield from that cast): Full Bore. */
  warped?: boolean;
  /** Has less power than the card with the ability ("with power less than Auron's power"). */
  powerLessThanSource?: boolean;
  /** Has exactly this name (partner with, "search for a card named ..."). */
  name?: string;
  /** Is modified: equipped, has counters, or has an Aura controlled by its controller (rule 700.9). */
  modified?: boolean;
  /** Is historic: an artifact, legendary, or a Saga (rule 700.6). */
  historic?: boolean;
  /** Has an Equipment attached. */
  equipped?: boolean;
  /** Enchanted: an Aura is attached to it (Winds of Rath: "creatures that aren't enchanted"). */
  enchanted?: boolean;
  /** Controlled by the player in this seat of the turn order (Nils: "for each player, ... up to one target creature that player controls"). */
  controllerSeat?: number;
  /** Enchanted by an Aura the filter's controller controls (Killian, Decisive Mentor; Eriette). */
  enchantedByYou?: boolean;
  /** Owned by the filter's controller ("put into your graveyard": Nether Traitor). */
  ownedByYou?: boolean;
  /** Attacking a player who is an opponent of the filter's controller (Martial Impetus). */
  attackingOpponent?: boolean;
  /** Exactly one color (Vanishing Verse). */
  monocolored?: boolean;
  /** Two or more colors ("whenever you cast a multicolored spell": Mage Tower Referee). */
  /** A spell or ability on the stack with exactly one target (Return the Favor). */
  singleTarget?: boolean;
  multicolored?: boolean;
  /** Is the creature the ability's source Equipment is attached to ("equipped creature"). */
  equippedBySource?: boolean;
  /** Is at least one of these colors. */
  colors?: Color[];
  /** Is none of these colors ("nonblack"). */
  nonColors?: Color[];
  /** Has none of these subtypes ("non-Dragon"). */
  nonSubtypes?: string[];
  powerAtLeast?: number;
  powerAtMost?: number;
  toughnessAtLeast?: number;
  /** "A creature ... with toughness greater than its power" (Fecund Greenshell). */
  toughnessGreaterThanPower?: boolean;
  toughnessAtMost?: number;
  manaValueAtMost?: number;
  manaValueAtLeast?: number;
  /** Mana value X or less, X being the spell's ("each nonland permanent with mana value X or less": Gaze of Granite). */
  manaValueAtMostX?: boolean;
  /** Mana value exactly the value chosen for {X} (Entrancing Melody; The Mycosynth Gardens' ability, its targets listed for each X). */
  manaValueIsX?: boolean;
  /** Has {X} in its mana cost. */
  hasXInManaCost?: boolean;
  /** Base power exactly this (Primo: "creatures you control with base power 0"). */
  basePower?: number;
  /** Mana value at most the life its controller gained this turn (Moseo, Vein's New Dean). */
  manaValueAtMostLifeGained?: boolean;
  /** Mana value at most the triggering event's amount ("where X is the amount of damage this creature dealt to that player": Venerable Warsinger). */
  manaValueAtMostTriggerAmount?: boolean;
  /** Mana value at most the source's power (Guardian Scalelord). */
  manaValueAtMostSourcePower?: boolean;
  /** Mana value at most the colors of mana spent to cast the source (Sundering Archaic). */
  manaValueAtMostSourceColorsSpent?: boolean;
  /** Has the creature type chosen as the source entered (its chosen option: Patchwork Banner). */
  subtypeIsSourceChosenOption?: boolean;
  /** Toughness X or less, X being the spell's (Zero Point Ballad). */
  toughnessAtMostX?: boolean;
  /** Odd or even mana value (Mutinous Massacre; zero is even). */
  manaValueParity?: 'odd' | 'even';
  /** Mana value X or less, X being the mana spent to cast the ability's source (Astelli Reclaimer). */
  manaValueAtMostSourceManaSpent?: boolean;
  /** Mana value equal to the number of these counters on the ability's source (Wishing Well: "equal to the number of coin counters on this artifact"). */
  manaValueEqualsSourceCounters?: CounterKind;
  /** Has no counters on it ("creatures with no counters on them"). */
  noCounters?: boolean;
  /**
   * Has one or more +1/+1 counters on it ("each creature you control with a
   * +1/+1 counter on it"); false: has none. Off the battlefield, the counters
   * it had as it left.
   */
  hasCounters?: boolean;
  /** Has (or, with false, hasn't) counters of any kind on it, or had as it left the battlefield. */
  hasAnyCounters?: boolean;
  /** Has none of these keywords (as it last was, if it left the battlefield: "a creature without flying dies"). */
  withoutKeywords?: Keyword[];
  /** Has all of these keywords ("creature with flying"). */
  withKeywords?: Keyword[];

  /** Has the same mana value as the triggering spell (Krile: "with mana value equal to that spell's mana value"). */
  manaValueEqualsSubject?: boolean;
  /** Mana value less than the trigger's subject's (Jackdaw Savior: "another target creature card with lesser mana value"). */
  manaValueLessThanSubject?: boolean;
  /** Not the object the event happened to ("target creature you control other than that creature": Pawpatch Recruit). */
  notSubject?: boolean;
  /** Is (or, with false, isn't) a token ("nontoken creature"). */
  token?: boolean;
  /** Has toxic ("creatures you control with toxic"). */
  hasToxic?: boolean;
  /** A prepare spell ("whenever you cast a prepared spell": Codie). */
  prepareSpell?: boolean;
  /** Attacked this turn (Hexhaven Dueling Arena). */
  attackedThisTurn?: boolean;
}

export interface TriggerSpec {
  /** Station (rule 702.184): this ability only triggers while its source has at least this many charge counters ("8+"). */
  stationLevel?: number;
  /** Intervening "if there are N or more cards in your graveyard" (Emet-Selch). */
  ifYourGraveyardAtLeast?: number;
  /** "Its controller may pay ...": the triggering creature's controller decides and pays (Gix). */
  decidedBySubjectController?: boolean;
  /** Eminence: also works while the card is in the command zone. */
  eminence?: boolean;
  /** Support X: target slots are fixed when the entry trigger is queued. */
  supportX?: boolean;
  /** "Whenever one or more ..." with `oneOrMore`: the batch's amounts are added up (Primo: "equal to the damage dealt"). */
  sumBatchAmount?: boolean;
  /** AbilityActivated: only for an activated ability whose cost contains {X} (Unbound Flourishing). */
  ifAbilityCostHasX?: boolean;
  /** Only if you control a prime number of lands (Zimone, All-Questioning). */
  ifLandsYouControlPrime?: boolean;
  when: TriggerEvent;
  /** The zone a spell was cast or a land was played from. */
  fromZone?: ZoneName;
  /** LeavesBattlefield: only when it goes to this zone ("is put into exile from the battlefield"). */
  leavesTo?: ZoneName;
  /** LeavesBattlefield: not when it goes to this zone (Dour Port-Mage: "leave the battlefield without dying", not to a graveyard). */
  leavesNotTo?: ZoneName;
  /**
   * Subjects that trigger it. Absent means the card itself ("when this
   * creature enters"). Ignored for BeginCombat and Upkeep.
   */
  what?: ObjectFilter;
  /** BeginCombat, Upkeep and EndStep: on your turn only (the default), on each turn, or on each opponent's turn. */
  turn?: 'Yours' | 'Each' | 'Opponents';
  /** EntersBattlefield: only for permanents that came from a graveyard or were cast from one (Celes). */
  fromGraveyard?: boolean;
  /** EntersBattlefield: only for permanents put onto the battlefield from your graveyard, not cast from it (Flayer of the Hatebound's "enters from your graveyard"). */
  fromYourGraveyard?: boolean;
  /** CountersAdded: only counters put there by a spell or ability you control; BecomesTarget: only a spell or ability you control (valiant). */
  byYou?: boolean;
  /** Attacks: only creatures attacking you ("whenever an opponent attacks you"). */
  attacksYou?: boolean;
  /** CombatDamageToPlayer: only damage to one of your opponents. */
  toOpponent?: boolean;
  /** Only during your turn ("whenever a Mutant you control dies during your turn"). */
  duringYourTurn?: boolean;
  /** Draws: whose draws count. */
  drawer?: 'You' | 'Opponent';
  /** Discards: whose discards count. */
  discarder?: 'You' | 'Opponent';
  /** Blocks: only when blocking a creature matching this (Skystinger: a creature with flying). */
  blockingMatching?: ObjectFilter;
  /** SpellCast: only your Nth spell this turn ("whenever you cast your second spell each turn"). */
  nthSpellThisTurn?: number;
  /**
   * LifeGained or YouLoseLife: only the first time each turn (Leech Collector, Intermediate Chirography).
   * BecomesTarget with `byYou`: valiant, "whenever this creature becomes the target of a spell or ability you control
   * for the first time each turn" (Bloomburrow's Mice): only if no spell or ability of yours targeted it earlier this turn.
   */
  firstTimeEachTurn?: boolean;
  /** Intervening "if this creature isn't prepared". */
  ifNotPrepared?: boolean;
  /** CountersAdded: only counters of this kind ("whenever you put one or more loyalty counters on a planeswalker"). */
  counterKind?: CounterKind;
  /** SpellCast: only your Nth noncreature spell this turn ("whenever you cast your first noncreature spell each turn"). */
  nthNoncreatureSpellThisTurn?: number;
  /** SpellCast: only for the controller's first spell with {X} in its mana cost this turn (Zimone, Owlin Spiralmancer). */
  firstXSpellThisTurn?: boolean;
  /**
   * SpellCast, intervening "if": the spell is the first of at least one of these kinds that its caster cast this turn
   * (Alania, Divergent Storm: "if it's the first instant spell, the first sorcery spell, or the first Otter spell other
   * than Alania you've cast this turn"). `otherThanSource`: spells that were this card don't count.
   */
  ifFirstOfKindThisTurn?: { type?: CardType; subtype?: string; otherThanSource?: boolean }[];
  /** YouAttack: an opponent attacked, with at least `attackingYouAtLeast` creatures attacking you; BecomesTarget: only a spell or ability an opponent controls. */
  byOpponent?: boolean;
  /** BecomesTarget: only when a spell targets it, not an ability (Goldspan Dragon). */
  bySpell?: boolean;
  attackingYouAtLeast?: number;
  /** YouAttack byOpponent: at most this many of the attackers attack you (Firemane Commando: "if none of those creatures attacked you"). */
  attackingYouAtMost?: number;
  /** YouAttackPlayer: any player (you included) attacked one of your opponents (Combat Calligrapher, Breena). */
  anyPlayerAttacksOpponent?: boolean;
  /** Breena: only if the attacked opponent has more life than another of your opponents. */
  ifDefenderLifeAboveAnotherOpponent?: boolean;
  /** Attacks: only a creature attacking alone. */
  alone?: boolean;
  /** YouAttack: how many attacking creatures it takes. */
  attackersAtLeast?: number;
  /** Draws: only the Nth card the drawer draws this turn ("whenever you draw your third card each turn"). */
  nthDrawThisTurn?: number;
  /** Chapter: the chapter numbers ("II, III" is [2, 3]). */
  chapters?: number[];
  /** Evolve (rule 702.100): the entering creature has greater power or toughness than this one. */
  evolve?: boolean;
  /** CountersAdded: only +1/+1 counters ("whenever a +1/+1 counter is put on this creature"). */
  plusOneCountersOnly?: boolean;
  /** Draws: only draws on someone else's turn ("if it isn't that player's turn"). */
  notOnDrawersTurn?: boolean;
  /** Intervening "if": "if you put a counter on a creature this turn". */
  ifYouPutCounterOnCreatureThisTurn?: boolean;
  /** Intervening "if": you control no permanent matching this ("if you don't control a creature named Darkstar"). */
  ifYouControlNone?: ObjectFilter;
  /** Intervening "if an opponent was dealt noncombat damage last turn" (Command the Stage). */
  ifOpponentDealtNoncombatDamageLastTurn?: boolean;
  /** SpellCast: only an Equipment spell or a spell that targets a creature you control (Danitha, Sword of Hope). */
  equipmentOrTargetsYourCreature?: boolean;
  /** SpellCast: only a spell that targets an opponent or a creature an opponent controls (Danitha, Spear of Agony). */
  targetsOpponentOrTheirCreature?: boolean;
  /** Intervening "if": you control at least `atLeast` (default 1) permanents matching `filter` ("if you control a creature with power 7 or greater"). */
  ifYouControl?: { filter: ObjectFilter; atLeast?: number };
  /** Intervening "if": a count is at least this ("if there are six or more permanent cards in your graveyard"). */
  ifCount?: { count: CountKind; atLeast: number };
  /** Intervening "if": "if this creature didn't enter the battlefield this turn" (Cactuar). */
  ifNotEnteredThisTurn?: boolean;
  /** Intervening "if": "if you gained life this turn". */
  ifYouGainedLifeThisTurn?: boolean;
  /** Intervening "if": "if you lost life this turn"; with `ifYouGainedLifeThisTurn`, "if you gained and lost life this turn" (Lunar Convocation). */
  ifYouLostLifeThisTurn?: boolean;
  /** Only while the option chosen as the source entered is this one (Windcrag Siege: "Jeskai"). */
  ifChosenOption?: string;
  /** Void: intervening "if a nonland permanent left the battlefield this turn or a spell was warped this turn". */
  ifVoid?: boolean;
  /** "When this creature enters, if it was kicked" (an intervening if on the source). */
  ifKicked?: boolean;
  /** Offspring: "when this creature enters, if its offspring cost was paid" (an intervening if on the source). */
  ifOffspringPaid?: boolean;
  /** Gift: "when this creature enters, if the gift was promised" (an intervening if on the source; Scrapshooter). */
  ifGiftPromised?: boolean;
  /** Intervening "if": "if a card left your graveyard this turn". */
  ifCardLeftYourGraveyardThisTurn?: boolean;
  /** Intervening "if": "if a counter was put on this creature this turn". */
  /** Increment: only if the triggering spell's mana spent is greater than this creature's power or toughness (checked again as it resolves). */
  ifManaSpentOverPowerOrToughness?: boolean;
  /** SpellCast, Repartee: only a spell that targets a creature (checked as it's cast). */
  ifSpellTargetsCreature?: boolean;
  /** SpellCast: only if the spell targets only this permanent (Mirrorwing Dragon). */
  ifSpellTargetsOnlySource?: boolean;
  /** SpellCast: only if the spell targets a permanent matching this (Pearl-Ear: "an Aura spell that targets a modified permanent you control"). */
  ifSpellTargetsMatching?: ObjectFilter;
  ifSourceGotCountersThisTurn?: boolean;
  /** "If you're the monarch" (an intervening "if": Ginger, Queen of Sweets). */
  ifYouAreMonarch?: boolean;
  /** AbilityActivated: only loyalty abilities ("whenever you activate a loyalty ability"), and with `loyaltyRemovedAtLeast`, only those that removed that many loyalty counters. */
  loyaltyAbility?: boolean;
  loyaltyRemovedAtLeast?: number;
  /** Intervening "if you've activated a loyalty ability this turn" (Kiora of Salt and Sand). */
  ifActivatedLoyaltyThisTurn?: boolean;
  /** "While you're the monarch": a trigger condition only, checked as the event happens (Tamiyo). */
  whileYouAreMonarch?: boolean;
  /** CombatDamageToPlayer: only combat damage dealt to you ("whenever one or more creatures deal combat damage to you"). */
  toYou?: boolean;
  /** Intervening "if": "if a player lost N or more life this turn". */
  ifPlayerLostLifeThisTurn?: number;
  /** Intervening "if": "if a player was dealt N or more combat damage this turn" (Sidequest: Play Blitzball). */
  ifPlayerDealtCombatDamageThisTurn?: number;
  /** Intervening "if": the player who controls the entering permanent controls more lands than you. */
  ifSubjectControllerHasMoreLands?: boolean;
  /** Dies / LeavesBattlefield of the source: only if its power was at least this as it left (Syr Vondam). */
  ifLastPowerAtLeast?: number;
  /** "When this enters, if you cast it". */
  ifCast?: boolean;
  /** Intervening "if": some player controls no creatures (Sothera). */
  ifAPlayerControlsNoCreatures?: boolean;
  /** Intervening "if": an opponent controls more lands than you (Sunstar Expansionist). */
  /** With `optional` or `cost`: what happens instead if its controller declines (Echo: "sacrifice it unless you pay"). */
  ifDeclined?: EffectSpec[];
  /** Echo: only while the echo cost is due (it came under its controller's control since their last upkeep). */
  /** A Class's ability: only at this level or higher. */
  /** ClassLevelGained: the level ("When this Class becomes level 2": Builder's Talent, Caretaker's Talent). */
  classLevel?: number;
  /** Intervening "if": you gained or lost life this turn (Star Charter). */
  ifGainedOrLostLifeThisTurn?: boolean;
  /** Intervening "if an opponent lost life this turn" (Flamecache Gecko). */
  ifOpponentLostLifeThisTurn?: boolean;
  /** Intervening "if another creature entered the battlefield under your control this turn" (Waterspout Warden). */
  ifAnotherCreatureEnteredThisTurn?: boolean;
  /** "If that player has one or fewer cards in hand" (Bandit's Talent, at the beginning of each opponent's upkeep): the active player's hand. */
  ifActivePlayerHandAtMost?: number;
  ifClassLevelAtLeast?: number;
  /** Magecraft: "whenever you cast or copy" (SpellCast also triggers on copies of spells). */
  orCopied?: boolean;
  /** EntersBattlefield: only if it entered untapped ("When this land enters untapped": Mystic Sanctuary). */
  ifSourceUntapped?: boolean;
  ifEchoDue?: boolean;
  ifOpponentHasMoreLands?: boolean;
  /** Intervening "if there is a [kind] counter on this permanent" (vanishing's upkeep trigger, rule 702.63a). */
  ifSourceHasCounter?: CounterKind;
  /** Where the card must be for the ability to work. Defaults to the battlefield. */
  /** `stack`: "When you cast this spell" (SpellCast only), from the spell itself. */
  zone?: 'battlefield' | 'graveyard' | 'stack' | 'exile';
  /** "Whenever one or more ...": triggers once per batch of simultaneous events. */
  oneOrMore?: boolean;
  /** "This ability triggers only once each turn." */
  oncePerTurn?: boolean;
  /** YouExpend: "whenever you expend N", as you spend your Nth total mana to cast spells during a turn (Bloomburrow). */
  expend?: number;
  /** Intervening "if" (rule 603.4): SpellCast only, "if at least N mana was spent to cast it". */
  ifManaSpentAtLeast?: number;
  /** "You may ...": the controller chooses on resolution. */
  optional?: boolean;
  /** "You may pay ... If you do, ...": optional, and the effects need the cost paid. */
  /** `lifeOf`: pay life equal to the triggering spell's mana value ("you may pay X life, where X is that spell's mana value"). */
  cost?: { mana?: string; life?: number; /** Or: life equal to the triggering spell's mana value, or to the number of opponents dealt combat damage this turn (Tymna). */ lifeOf?: 'subjectManaValue' | 'opponentsDealtCombatDamage' | 'lifeGainedInEvent'; discard?: number; /** Exile this many cards from your graveyard, chosen as it resolves (Ultimecia). */ exileGraveyard?: number };
  /** Shares its once-each-turn mark with the card's other abilities that have the same key (Carpet of Flowers: "each of your main phases"). */
  onceKey?: string;
  /** "Do this only once each turn": after its cost is paid once, it doesn't trigger again this turn. */
  oncePerTurnWhenPaid?: boolean;
  /** "Do this only once each turn" (Emet-Selch): once a spell is cast with the permission it gives, it doesn't trigger again this turn. */
  oncePerTurnWhenCast?: boolean;
  /**
   * A cost with {X} (Tester of the Tangential: "you may pay {X}"): X is any number, 0 included, chosen as it's paid
   * (only the mana limits it); effects use amount `x`. This count (the counters it has) is the X that's useful, offered
   * first and paid by the computer.
   */
  costXUpTo?: CountKind;
  /** Dies: only if it was cast for its blitz cost (rule 702.152). */
  ifBlitzed?: boolean;
  /** Intervening "if": it was cast for its evoke cost (rule 702.74a). */
  ifEvoked?: boolean;
  /**
   * "Choose one at random": one of these is picked as it triggers, and its
   * effects are used instead of `effects` (which stays empty).
   */
  randomModes?: EffectSpec[][];
  /** Modal trigger: choose one as it goes on the stack; choose both if you control a commander. */
  modes?: EffectSpec[][];
  bothIfCommander?: boolean;
  /** "Choose two" (Craftwork Crusher): how many modes, chosen as it triggers. */
  chooseModes?: { min: number; max: number };
  /** Shadrix Silverquill: "each mode must target a different player". */
  modesTargetDifferentPlayers?: boolean;
  /** EndStep: only if a modified creature died under your control this turn (Intermediate Chirography). */
  ifModifiedCreatureDiedThisTurn?: boolean;
  /** Dies: only if Auras were attached to it as it died (Hateful Eidolon: "whenever an enchanted creature dies"). */
  ifSubjectWasEnchanted?: boolean;
  /** A delayed trigger that kept a target: only events of that object (Stensian Sanguinist: "whenever that creature deals combat damage"). */
  onlyKeptSubject?: boolean;
  effects: EffectSpec[];
}

/** A non-mana activated ability: "[cost]: [effect]" (rule 602). */
export interface ActivatedSpec {
  /** Cycling (rule 702.29): activating it is cycling the card, which its "when you cycle this card" ability (`cyclingEffects`) triggers on. */
  cycling?: boolean;
  /** Station: can only be activated while the source has at least this many charge counters. */
  stationLevel?: number;
  /** Morph: turning this face-down permanent face up, a special action that doesn't use the stack (rule 702.37e). */
  turnFaceUp?: boolean;
  /**
   * A loyalty ability (rule 606): the cost is adding (+N) or removing (-N) that many loyalty counters, 0 for none.
   * Only at sorcery speed, and only one loyalty ability of a planeswalker each turn.
   */
  loyalty?: number;
  /** "−X": a loyalty ability that removes X loyalty counters, X chosen as it's activated, from 0 up to the loyalty (Chandra, Chill of Compliance). */
  loyaltyX?: boolean;
  /** The least X this ability allows ("X can't be 0"). */
  xMin?: number;
  /** "This ability can't be copied" (Gogo). */
  cantBeCopied?: boolean;
  cost: {
    /** "Discard X cards": any number of other cards from your hand, and X is how many (Gix). */
    discardX?: boolean;
    /** Station: tap one other untapped creature you control (summoning sickness doesn't matter); X is its power. */
    station?: boolean;
    /** Mill this many cards as a cost; a full payment requires that many cards in the library. */
    mill?: number;
    /** Tap other creatures with at least this much total power (crew). */
    crew?: number;
    /** Exile this many matching cards from your graveyard as a cost. */
    exileGraveyard?: { amount: number; filter: ObjectFilter };
    /** "{2}, Forage: ..." (Camellia, rule 701.61): a Food you control or three cards from your graveyard, chosen with `costCards`. */
    forage?: boolean;
    /** "Return two lands you control to their owner's hand" (Multani): `count` permanents you control matching `filter`, chosen with `costCards`. */
    returnToHand?: { count: number; filter: ObjectFilter };
    /** "Pay life equal to the number of colors in your commanders' color identity" (War Room). */
    lifeCommanderColors?: boolean;
    mana?: string;
    tap?: boolean;
    /** Discard this card (cycling, landcycling). */
    discardThis?: boolean;
    /** Exile this permanent (Phoenix Down). */
    exileThis?: boolean;
    /** Exile the permanent that gives this ability, `grantedBy` ("Exile The Dominion Bracelet", an ability the Bracelet gives the equipped creature). */
    exileGranter?: boolean;
    /** "Return this to its owner's hand" (Rootha). */
    returnThisToHand?: boolean;
    /** Sacrifice this permanent. */
    sacrificeThis?: boolean;
    /** "Discard a card": the cards are chosen with the action (`costCards`). */
    discard?: number;
    /** "Discard a land card": the discarded cards must match this. */
    discardFilter?: ObjectFilter;
    /** "Sacrifice a creature": one permanent you control matching this, chosen with the action (`costCards`). */
    sacrifice?: ObjectFilter;
    /** "Sacrifice two artifacts": how many permanents `sacrifice` takes (default 1). */
    sacrificeCount?: number;
    /**
     * "Remove a [page] counter from this": from this permanent, or with
     * `from` from a permanent you control matching it (chosen with the action,
     * `costCards`). Without `counter`, any kind (the engine picks which).
     */
    /** `amount`: how many to remove ("remove three charge counters from this artifact"; default 1). */
    /** `amountX`: "Remove X counters" (Moxite Refinery): X chosen with the action, any kinds. */
    removeCounter?: { counter?: AnyCounter; from?: ObjectFilter; amount?: number; amountX?: boolean };
    /**
     * "Remove N counters from among other artifacts, creatures, and planeswalkers you control" (Tekuthal):
     * the engine chooses, one at a time, from the matching permanent with the most counters.
     */
    removeCountersAmong?: { amount: number; filter: ObjectFilter };
    /** "Pay 3 life". */
    life?: number;
    /** "Tap five untapped Wizards you control" (chosen with `costCards`; summoning sickness doesn't matter). */
    /** `countX`: "Tap X untapped artifacts you control": any number, and X is how many (Secluded Starforge). */
    tapUntapped?: { filter: ObjectFilter; count: number; countX?: boolean };
    /**
     * Heirloom Epic: "For each mana in this ability's activation cost, you may tap an untapped creature you control
     * rather than pay that mana." The creatures tapped are the action's `costCards` (any of `costPool`); each pays {1}
     * of the generic mana (summoning sickness doesn't matter).
     */
    tapCreaturesForMana?: boolean;
    /** Ninjutsu: return an unblocked attacker you control to its owner's hand (chosen with the action, `costCards`). */
    returnUnblockedAttacker?: boolean;
  };
  /** Where the card must be. Defaults to the battlefield. */
  zone?: 'battlefield' | 'hand' | 'graveyard';
  /** A hand ability that also works from the command zone (commander ninjutsu). */
  alsoFromCommandZone?: boolean;
  /** "Activate only as a sorcery" (equip always is). */
  sorcerySpeed?: boolean;
  /** "Activate only if Kitsa's power is 3 or greater" (Kitsa, Otterball Elite). */
  ifSourcePowerAtLeast?: number;
  /** "Activate only if you control a creature with power 4 or greater." */
  /** With `ifYouControl`: at least this many ("Activate only if you control two or more white permanents": Mistveil Plains). */
  ifYouControlAtLeast?: number;
  ifYouControl?: ObjectFilter;
  /** "Activate only if an opponent has been dealt noncombat damage this turn" (Grim Repriser). */
  ifOpponentDealtNoncombatDamageThisTurn?: boolean;
  /** "Activate only if you've scried or surveilled this turn" (Proctor of Potential). */
  /** "Activate only if you've cast an instant or sorcery spell this turn" (Sanar, Unfinished Genius). */
  /** "Activate only if a Bird, Frog, Otter, or Rat entered the battlefield under your control this turn" (Lilypad Village): any of these creature types. */
  ifSubtypeEnteredThisTurn?: string[];
  /** A Class's level-up ability: to this level, from the level just below it. */
  classLevelTo?: number;
  ifCastInstantOrSorceryThisTurn?: boolean;
  ifScriedOrSurveiledThisTurn?: boolean;
  /** "Activate only if three or more cards left your graveyard this turn or if you've sacrificed a Food this turn" (Bonecache Overseer): the number of cards. */
  ifCardsLeftGraveyardOrFoodSacrificed?: number;
  /** Exhaust (rule 702.177): activate only once for as long as the permanent stays (`CardInstance.exhausted`). */
  exhaust?: boolean;
  /** "Activate only once" (Thought-Shucker): the same record as exhaust, without being an exhaust ability. */
  onlyOnce?: boolean;
  /** "Activate only if there are seven or more cards in your graveyard" (threshold). */
  ifThreshold?: boolean;
  /** "Activate only if an opponent lost life this turn" (Hired Claw). */
  ifOpponentLostLifeThisTurn?: boolean;
  /** "Activate only if you have N or more cards in your hand" (Resonating Lute). */
  ifCardsInHandAtLeast?: number;
  /** "Activate only if you have exactly seven cards in hand" (Magus of the Library). */
  ifCardsInHandExactly?: number;
  /** "Activate only if there are N or more loyalty counters among [subtype] planeswalkers you control" (Jace, Reality Sculptor). */
  ifLoyaltyAmongAtLeast?: { subtype: string; atLeast: number };
  /** Set on an ability another permanent gives, when its cost exiles that permanent (`exileGranter`): that permanent. */
  grantedBy?: InstanceId;
  /** An equip ability: its cost can be reduced by the target (`equipDiscount`), and restricted mana can pay for it. */
  equip?: boolean;
  /** "This ability costs {1} less to activate for each Town you control". */
  costReductionPerMatching?: ObjectFilter;
  /**
   * "This ability costs {N} less to activate if ...": `generic` less, times `perCount` if given
   * (Survey Mechan: differently named lands), only if you control a permanent matching `ifYouControl`
   * (Starport Security) or attacked with a Spacecraft this turn (Thaumaton Torpedo).
   */
  costReduction?: { generic: number; perCount?: CountKind; ifYouControl?: ObjectFilter; ifAttackedWithSpacecraftThisTurn?: true };
  /** "Activate only once each turn." */
  oncePerTurn?: boolean;
  /** Boast: "activate only if this creature attacked this turn" (with `oncePerTurn`). */
  ifAttackedThisTurn?: boolean;
  /** "{X}, where X is the target card's mana value": the first target's mana value is added as generic mana (Rydia). */
  xIsTargetManaValue?: boolean;
  /** "Activate only during combat." */
  duringCombat?: boolean;
  /** "Activate only during your turn." */
  yourTurn?: boolean;
  /** "Activate only if an opponent was dealt combat damage by a legendary creature this turn" (Blitzball). */
  ifOpponentHitByLegendary?: boolean;
  /**
   * "Remove a charge counter: Choose one —" (Umezawa's Jitte): a modal activated ability. The mode is
   * chosen as it's activated (rules 602.2b, 601.2b; the action's `mode`), and its effects are used
   * instead of `effects` (which stays empty).
   */
  modes?: EffectSpec[][];
  effects: EffectSpec[];
}

/** A continuous effect from a static ability (rule 604, 611.3). */
export interface StaticSpec {
  /** "If a creature an opponent controls would die, exile it instead" (Garruk, Veiled Butcher). */
  opponentCreaturesExiledInsteadOfDying?: boolean;
  /** "Artifacts and creatures entering the battlefield don't cause abilities to trigger" (Karn, Argent Defender; rule 603.2g). */
  enteringArtifactsAndCreaturesDontTrigger?: boolean;
  /**
   * "If a source you control would deal damage ..., it deals that much damage plus N instead": `amount` more damage
   * from sources this card's controller controls that match `sources`; with `noncombat`, only noncombat damage, and
   * with `toOpponents`, only to an opponent or a permanent an opponent controls. Tomik, Izzet Sparkmage and Artist's
   * Talent (level 3: plus 2) are noncombat to opponents; Valley Flamecaller: "If a Lizard, Mouse, Otter, or Raccoon
   * you control would deal damage to a permanent or player, it deals that much damage plus 1 instead."
   */
  damagePlus?: { amount: number; sources?: ObjectFilter; noncombat?: boolean; toOpponents?: boolean };
  /** "Instant and sorcery spells you control have split second" (Samut, Tyrant of Naktamun; rule 702.61). */
  yourInstantsAndSorceriesHaveSplitSecond?: boolean;
  /** "Each instant and sorcery card in your hand has miracle {2}" (Lorehold, the Historian; rule 702.94a): the miracle cost. */
  handInstantsAndSorceriesHaveMiracle?: string;
  /** "Creatures you control with power or toughness 1 or less can't be blocked" (Tetsuko Umezawa, Fugitive). */
  yourSmallCreaturesCantBeBlocked?: boolean;
  /** "Creatures you control can attack as though they didn't have defender" (Ghalta, the Immovable). */
  yourCreaturesAttackDespiteDefender?: boolean;
  /** "Noncreature spells your opponents cast cost {N} more to cast" (Thalia, the Survivor). */
  opponentsNoncreatureSpellsCostMore?: number;
  /** "Planeswalkers you control have 'No more than one creature can attack this planeswalker each combat'" (Tomik, Orzhov Lawmage). */
  planeswalkersOneAttacker?: boolean;
  /** "During combat, players can't cast spells or activate abilities that aren't mana abilities" (Yuriko, Blade of the Mighty). */
  noSpellsOrAbilitiesDuringCombat?: boolean;
  /** "You may cast spells with mana value less than or equal to the number of creatures you control from your hand without paying their mana costs" (Omnipresence). */
  castFromHandFreeUpToCreatures?: boolean;
  /** "Once during each of your turns, you may cast a [matching] spell from your hand without paying its mana cost" (Zaffai and the Tempests). */
  freeCastFromHandOncePerTurn?: ObjectFilter;
  /**
   * "Instant and sorcery spells you cast have storm" (Prismari, the Inspiration); `fromHandOnly`: only ones cast from your hand (Quandrix, the Proof: cascade).
   * `casualty`: "Each instant and sorcery spell you cast has casualty 1" (Silverquill, the Disputant; rule 702.153a).
   */
  yourInstantsAndSorceriesHave?: { keywords: Keyword[]; fromHandOnly?: boolean; casualty?: number };
  /** An Aura: "Enchanted permanent is a [subtypes] creature with base power and toughness P/T in addition to its other types" (Puppet Crafting). */
  enchantedBecomesCreature?: { power: number; toughness: number; subtypes?: string[] };
  /** "If one or more artifact tokens would be created under your control, that many [token] are created instead" (Draconic Visitor). */
  artifactTokensBecome?: CardDefId;
  /** Station: only applies while the source has at least this many charge counters ("8+ | Flying" is a Self static with keywords). */
  stationLevel?: number;
  /** Layer 4: this object is not a creature while its controller has fewer graveyard cards. */
  noncreatureIfGraveyardBelow?: number;
  /** Replace creature subtypes, preserving subtypes of other card types. */
  setCreatureTypes?: string[];
  /** Layer 5: replace all colors. */
  setColors?: Color[];
  /** This affected creature is goaded by this source's controller. */
  goaded?: boolean;
  /** EquippedCreature has a separate tap ability adding one mana of one of these types. */
  grantsMana?: ManaType[];
  /** With `grantsMana`: that mana is restricted (Mmmenon: only for spells cast from anywhere other than your hand). */
  grantsManaRestricted?: ManaRestriction;
  /** With `grantsMana` (EachMatching): only permanents with the name chosen as this entered ("Lands with the chosen name have '{T}: Add {C}'": Petrified Hamlet). */
  grantsManaToChosenName?: boolean;
  /** With `grantsMana`: the ability adds this much mana of the one chosen type (Goldspan Dragon: two). */
  grantsManaAmount?: number;
  /** With `grantsMana`: the ability also sacrifices the permanent ("{T}, Sacrifice this artifact": Goldspan Dragon's Treasures). */
  grantsManaSacrifice?: boolean;
  /** "Activated abilities of sources with the chosen name can't be activated unless they're mana abilities" (Petrified Hamlet; the name is this permanent's chosen option). */
  chosenNameCantActivate?: boolean;
  /** "Prevent all combat damage that would be dealt to this creature" (Diamond Weapon). */
  preventCombatDamage?: boolean;
  /** "Twice that many +1/+1 counters are put on that creature instead" for each affected creature (The Earth Crystal). */
  doubleCounters?: boolean;
  /** "Twice that many of each of those kinds of counters" on each affected permanent (Loading Zone). */
  doubleAnyCounters?: boolean;
  /** "If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of
   *  counters on that permanent or player instead" (Innkeeper's Talent): counters its controller puts, on anything. */
  doubleCountersYouPut?: boolean;
  /** "As long as there are four or more card types among cards exiled with this creature" (Keen-Eyed Curator). */
  ifCount?: { count: CountKind; atLeast: number };
  /** "If one or more tokens would be created under your control, twice that many are created instead" (Exalted Sunborn). */
  doubleTokens?: boolean;
  /** "As long as you have N or fewer cards in hand, if you would draw one or more cards, you draw that many plus one instead" (Quantum Riddler). */
  drawExtraIfHandAtMost?: number;
  /** "If you would proliferate, proliferate twice instead" (Tekuthal, Inquiry Dominus). */
  proliferateTwice?: boolean;
  /** Only while its source has at least this many counters of any kind ("as long as this Equipment has four or more counters on it": Gavel of the Righteous). */
  ifSourceCountersAtLeast?: number;
  /** "Artifact creature spells you cast gain sunburst" (Lux Artillery): your spells matching this. */
  grantSunburst?: ObjectFilter;
  /** "If an opponent would mill one or more cards, they mill that many cards plus N instead" (The Water Crystal). */
  opponentsMillExtra?: number;
  /** "If a nontoken creature an opponent controls would die, instead exile it and you gain N life" (The Darkness Crystal); the card is linked to this permanent. */
  exileOpponentCreaturesThatDie?: { gainLife: number };
  /** "As long as this creature has a counter on it, it can attack as though it didn't have defender" (Demon Wall). */
  attacksDespiteDefenderWithCounters?: boolean;
  /** Surveillance Phantasm: it can attack as though it didn't have defender as long as you've scried or surveilled this turn. */
  attacksDespiteDefenderIfScried?: boolean;
  /** Mechan Shieldmate: it can attack as though it didn't have defender while an artifact entered the battlefield under your control this turn. */
  attacksDespiteDefenderIfArtifactEntered?: boolean;
  /** Frenzied Baloth: creature spells you control can't be countered. */
  creatureSpellsCantBeCountered?: boolean;
  /** Frenzied Baloth: combat damage can't be prevented. */
  combatDamageCantBePrevented?: boolean;
  /** You may play this many additional lands on each of your turns (Azusa). */
  additionalLands?: number;
  /** "You can't play lands" (Aggressive Mining): its controller has no land drops. */
  cantPlayLands?: boolean;
  /** Ethersworn Canonist: each player who has cast a nonartifact spell this turn can't cast additional nonartifact spells. */
  oneNonartifactSpellEachTurn?: boolean;
  /** Hades: during your turn, you may play lands from your graveyard (spells come from `castFromGraveyard`). */
  playLandsFromGraveyard?: boolean;
  /** Hades: "If a card or token would be put into your graveyard from anywhere, exile it instead." */
  exileInsteadOfYourGraveyard?: boolean;
  /** K'rrik: for each {B} in a cost, you may pay 2 life rather than pay that mana. */
  payLifeForBlack?: boolean;
  /** Trance Kuja: if a Wizard you control would deal damage, it deals double that damage instead. */
  doubleWizardDamage?: boolean;
  /** Ultima: whenever you tap a land for {C}, add an additional {C}. */
  extraColorlessFromLands?: boolean;
  /** Kinnan: whenever you tap a nonland permanent for mana, add one more mana of a type it produced. */
  extraManaFromNonlandTaps?: boolean;
  /** Teferi, Mage of Zhalfir: creature cards its controller owns that aren't on the battlefield have flash. */
  ownCreatureCardsHaveFlash?: boolean;
  /** "You may cast noncreature spells as though they had flash" (Valley Floodcaller): its controller's. */
  yourNoncreatureSpellsHaveFlash?: boolean;
  /** Teferi, Mage of Zhalfir: each opponent of its controller can cast spells only any time they could cast a sorcery. */
  opponentsCastAtSorcerySpeed?: boolean;
  /** Edgar: the first time its controller flips coins each turn, they come up heads. */
  firstCoinFlipsHeads?: boolean;
  /** The source's controller has no maximum hand size (Thought Vessel). */
  noMaximumHandSize?: boolean;
  /** "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard" (Library of Leng). */
  discardToLibraryTopInstead?: boolean;
  /** "You can't cast permanent spells" (Codie, Vociferous Codex): its controller. */
  youCantCastPermanentSpells?: boolean;
  /** "If you would gain life, you gain twice that much life instead" (The Wind Crystal); each one doubles again. */
  doubleLifeGain?: boolean;
  /** Spells matching this filter have improvise. */
  grantImprovise?: ObjectFilter;
  /** Professor Hojo: your first activated ability targeting your creature on your turn costs less. */
  firstFriendlyTargetActivationDiscount?: number;
  /** Forge Anew: during your turn, equip abilities can be activated any time you have priority. */
  equipAnyTimeYourTurn?: boolean;
  /** Forge Anew: the first equip ability you activate during each of your turns costs {0}. */
  firstEquipFreeEachTurn?: boolean;
  /**
   * Which permanents it changes: this card, the creature this Equipment is
   * attached to, or each permanent matching `filter` ("each creature you
   * control with a +1/+1 counter on it").
   */
  /** "Untap all creatures you control during each other player's untap step" (Drumbellower). */
  /** A Class's ability: only at this level or higher. */
  ifClassLevelAtLeast?: number;
  untapCreaturesInOthersUntapSteps?: boolean;
  affects: 'Self' | 'EquippedCreature' | 'EachMatching';
  /** For EachMatching, from the point of view of this card's controller. */
  filter?: ObjectFilter;
  /** Hardened Scales: that many extra +1/+1 counters whenever counters are put on an affected creature. */
  extraCounters?: number;
  /** Tromell: each affected permanent enters with this many additional +1/+1 counters. */
  entersWithExtraCounters?: number;
  /** Bioengineered Future: each affected permanent enters with an additional +1/+1 counter for each of this count. */
  entersWithExtraCountersFromCount?: CountKind;
  /**
   * "Noncreature spells you cast cost {1} less": spells you cast matching
   * `filter` cost this much less; with `nthSpell`, only your Nth spell each
   * turn ("the second spell you cast each turn costs {2} less").
   */
  spellCostReduction?: { generic: number; /** Times this count (Sami: affinity for artifacts on every spell). */ perCount?: CountKind; filter?: ObjectFilter; nthSpell?: number; fromGraveyard?: boolean; /** Only the first legendary creature spell you cast each turn (Serah Farron). */ firstLegendaryCreature?: boolean; /** Only the first spell with {X} in its mana cost you cast each turn (Zimone, Infinite Analyst). */ firstXSpell?: boolean; /** Only the first instant or sorcery spell you cast each turn (Eluge). */ firstInstantOrSorcery?: boolean; /** Each reduction is one mana of this color, or {1} once the cost has none left (Eluge: "costs {U} (or {1}) less"). */ colorOrGeneric?: ManaType; /** Only spells that target a creature (Killian, Ink Duelist). */ ifTargetsCreature?: boolean; /** Spells cast from anywhere other than your hand (Advanced Reconstruction). */ notFromHand?: boolean };
  /**
   * "... triggers an additional time": a triggered ability of a permanent
   * this one's controller controls triggers once more. `selfAndEquipment`:
   * abilities of this permanent and Equipment attached to it, while it's
   * equipped (Cloud, Midgar Mercenary); `entering`: abilities triggered by
   * a permanent matching this filter entering (Traveling Chocobo: a land or
   * Bird you control).
   */
  extraTriggers?: { selfAndEquipment?: true; entering?: ObjectFilter; /** Isshin: abilities triggered by a creature attacking. */ attacking?: true; /** Harmonic Prodigy: triggered abilities of your permanents matching this ("a Shaman or another Wizard"). */ ofSourceMatching?: ObjectFilter; /** Veyran: abilities of your permanents triggered by casting or copying an instant or sorcery spell. */ byInstantOrSorcery?: true; /** The Masamune: dying-creature triggers of the equipped creature (or this permanent) and of your emblems. */ dying?: true };
  /** Ward (rule 702.21): each affected permanent has ward with this cost (Bronze Guardian). */
  ward?: number;
  /** "Has base power and toughness 7/7" (rule 613.4b): replaces the printed numbers; other changes still apply. */
  basePowerToughness?: [number, number];
  /** "Creatures your opponents control have base toughness 1" (Maha, Its Feathers Night; layer 7b, rule 613.4b): only the toughness. */
  baseToughness?: number;
  /** Tapestry Warden: each affected creature with toughness greater than its power assigns combat damage, and stations, with its toughness. */
  toughnessForDamageAndStation?: boolean;
  /** Moonlit Meditation: the first time its controller would create tokens each turn, they create that many copies of the enchanted permanent instead. */
  firstTokensBecomeCopies?: boolean;
  /** Weftwalking: the first spell each player casts during each of their turns may be cast without paying its mana cost. */
  firstSpellEachTurnFree?: boolean;
  /** Ragost: artifacts you control are Foods in addition to their other types and have "{2}, {T}, Sacrifice this artifact: You gain 3 life." */
  artifactsAreFoods?: boolean;
  /** Ygra, Eater of All: "Other creatures are Food artifacts in addition to their other types and have '{2}, {T}, Sacrifice this permanent: You gain 3 life.'" */
  otherCreaturesAreFoodArtifacts?: boolean;
  /** Tannuk, Steadfast Second: artifact cards and red creature cards in your hand have warp with this cost. */
  grantWarpInHand?: string;
  /** "Can't be blocked by more than one creature." */
  cantBeBlockedByMoreThanOne?: boolean;
  /** "Can't be blocked by creatures with power 2 or less." */
  cantBeBlockedByPowerAtMost?: number;
  /** "Can't be blocked by creatures with power 2 or greater" (Azure Beastbinder). */
  cantBeBlockedByPowerAtLeast?: number;
  /** Affected creatures can't be blocked (with `conditions`: Illvoi Infiltrator, "if you've cast two or more spells this turn"). */
  cantBeBlocked?: boolean;
  /** A blocker with greater power than the affected attacker cannot block it. */
  cantBeBlockedByGreaterPower?: boolean;
  /** "Creatures with power less than this creature's power can't block it" (Elusive Otter). */
  cantBeBlockedByLesserPower?: boolean;
  /** Conqueror's Flail: while it applies, its controller's opponents can't cast spells during that player's turn. */
  opponentsCantCastDuringYourTurn?: boolean;
  /**
   * Edgar: "Once during each of your turns, you may cast an artifact spell
   * from your graveyard. If you cast a spell this way, that artifact enters tapped."
   */
  /** `unlimited`: any number of times, whenever you could cast it (Noctis), not once on your turn (Edgar); `payLife` extra; `finality`: it enters with a finality counter. */
  castFromGraveyard?: { filter: ObjectFilter; entersTapped?: boolean; unlimited?: boolean; payLife?: number; finality?: boolean; /** Muldrotha: one permanent spell of each permanent type each turn (and one land, with `playLandsFromGraveyard`). */ perPermanentType?: boolean; /** Exploration Broodship: sacrifice a land in addition to the spell's other costs. */ sacrificeLand?: boolean; /** Serra Paragon: one land played or permanent spell cast from the graveyard each turn between them, and the permanent gains "when this is put into a graveyard from the battlefield, exile it and you gain 2 life". */ paragon?: boolean };
  /** Metalcraft (Puresteel Paladin): equip abilities of Equipment you control cost `mana` while you control `ifArtifactsAtLeast` artifacts. */
  equipCost?: { mana: string; ifArtifactsAtLeast: number };
  /** Works while the card is in this zone instead of on the battlefield (Anger, from the graveyard). */
  zone?: 'graveyard';
  /** Only while you control a permanent with this subtype ("and you control a Mountain"). */
  ifYouControlSubtype?: string;
  /** Only while you control at least `atLeast` permanents matching `filter` ("as long as you control two or more artifacts"; `other` excludes this one). Filters here avoid power and toughness. */
  ifYouControlAtLeast?: { filter: ObjectFilter; atLeast: number };
  /** The Wandering Minstrel: lands you control enter untapped (overrides their own "enters tapped"). */
  yourLandsEnterUntapped?: boolean;
  /** Moraug: affected creatures get +N/+0 for each time they've attacked this turn. */
  powerPerAttackThisTurn?: number;
  /** Authority of the Consuls: creatures your opponents control enter tapped. */
  opponentCreaturesEnterTapped?: boolean;
  /** "Enchanted creature loses all abilities" (layer 6; abilities granted by other effects still apply). */
  losesAllAbilities?: boolean;
  /** "Can't attack or block." */
  cantAttackOrBlock?: boolean;
  /** Base power and toughness equal to the source's controller's life total (Aettir and Priwen). */
  basePTFromLife?: boolean;
  /** "If you tap a permanent for mana, it produces three times as much of that mana instead" (Nyxbloom Ancient). */
  tripleMana?: boolean;
  /** "If one or more tokens would be created under your control, those tokens plus a 1/1 green Frog are created instead" (Quina). */
  extraFrogOnTokens?: boolean;
  /** "You have protection from each of your opponents" (Absolute Virtue). */
  controllerProtectedFromOpponents?: boolean;
  /** Archfiend of Despair: "Your opponents can't gain life." */
  opponentsCantGainLife?: boolean;
  /** Sunspine Lynx: "Players can't gain life." */
  playersCantGainLife?: boolean;
  /** Sunspine Lynx: "Damage can't be prevented." (all damage, combat or not; rule 615.12). */
  damageCantBePrevented?: boolean;
  /** Serra's Emissary: you and creatures you control have protection from the card type chosen as it entered. */
  protectionFromChosenType?: boolean;
  /** Omnath, Locus of the Void: "If you would lose unspent mana, that mana becomes colorless instead." */
  unspentManaBecomesColorless?: boolean;
  /** Eminence: this static also works while the card is in its owner's command zone (The Ur-Sphinx's cost reduction). */
  eminence?: boolean;
  /** Darksteel Angel: "You can't lose the game and your opponents can't win the game." */
  controllerCantLose?: boolean;
  /** Darksteel Angel: "Creatures you control can't have -1/-1 counters put on them." */
  noMinusCountersOnYourCreatures?: boolean;
  /** "Doesn't untap during its controller's untap step" (Sleep Magic). */
  doesntUntap?: boolean;
  /**
   * With `affects: 'EquippedCreature'` on an Aura: "You control enchanted creature" (Kitnap, Tractor Beam). The Aura's
   * controller controls the permanent it's attached to for as long as it stays attached and they control the Aura.
   */
  controlAffected?: boolean;
  /** "Its activated abilities can't be activated", mana abilities included (Stuck in Summoner's Sanctum). */
  cantActivateAbilities?: boolean;
  /** Propaganda: creatures can't attack you unless their controller pays this much generic mana for each. */
  attackTax?: number;
  /** Nils, Discipline Enforcer: each creature with counters attacking you costs its controller {X}, X = the counters on it. */
  attackTaxPerCounter?: boolean;
  /** Pest Rescuer: "If you would gain life, you gain that much life plus N instead." */
  lifeGainPlus?: number;
  /** Flickering Ward: the affected creature has protection from the source's chosen color (which doesn't remove the source). */
  protectionFromChosenColor?: boolean;
  /** Darksteel Mutation (layer 4): the affected permanent has exactly these card types. */
  setCardTypes?: CardType[];
  /** "[Matching creatures] can't attack you or planeswalkers you control" (Combat Calligrapher, Eriette); checked from this permanent's controller's view. */
  cantAttackYou?: ObjectFilter;
  /**
   * Only while these hold: "during your turn", "as long as it's equipped",
   * "as long as equipped creature is legendary".
   */
  /** `attached`: only while this Equipment is attached to a creature (for EachMatching abilities it grants). */
  /** `twoSpellsThisTurn`: "as long as you've cast two or more spells this turn". */
  /** `corrupted`: as long as an opponent has three or more poison counters. */
  /** `threshold`: seven or more cards in your graveyard. `opponentDealtNoncombatDamage`: an opponent was dealt noncombat damage this turn. */
  conditions?: ('yourTurn' | 'equipped' | 'legendary' | 'twoNoncreatureSpellsThisTurn' | 'twoSpellsThisTurn' | 'attached' | 'attacking' | 'corrupted' | 'threshold' | 'opponentDealtNoncombatDamage' | /** Infusion: "as long as you gained life this turn". */ 'gainedLifeThisTurn' | /** Bloodghast: "as long as an opponent has 10 or less life". */ 'opponentAtMostTenLife' | /** Essence Channeler: "as long as you've lost life this turn". */ 'lostLifeThisTurn' | /** Ascend: "as long as you have the city's blessing". */ 'cityBlessing')[];
  /** Only while the option chosen as the source entered is this one (Windcrag Siege: "Mardu"). */
  ifChosenOption?: string;
  /** "Planeswalkers you control have '[−2]: ...'": loyalty abilities this gives each planeswalker its controller controls (the "Way of the ..." enchantments). */
  planeswalkersHave?: ActivatedSpec[];
  /** EquippedCreature: the enchanted creature has these activated abilities (Fallen Ideal). */
  grantsActivated?: ActivatedSpec[];
  /**
   * EquippedCreature: the creature has annihilator N (rule 702.86a: "Whenever this creature attacks, defending player sacrifices N permanents"),
   * a triggered ability of the creature itself (Eldrazi Conscription: "has trample and annihilator 2").
   */
  annihilator?: number;
  /** "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty" (Sanctum Lurker). */
  planeswalkersSurviveZeroLoyalty?: boolean;
  /** "Must be blocked if able" while this applies (The Masamune). */
  mustBeBlocked?: boolean;
  power?: Amount;
  toughness?: Amount;
  keywords?: Keyword[];
  /** "is a Knight in addition to its other types". */
  addSubtypes?: string[];
  /** "loses flying". Applied after keywords are granted. */
  removeKeywords?: Keyword[];
}

/** Immutable, shared definition of a card. */
export interface CardDefinition {
  /** Partner (rule 702.124): two commanders with Partner can lead one deck together. */
  partner?: boolean;
  /**
   * A prepare spell (Reality Fracture): while this creature is prepared, its controller may cast a
   * copy of this spell; doing so unprepares it. The copy waits in exile while the creature is prepared.
   */
  prepare?: { name: string; manaCost: string; types: CardType[]; colors?: Color[]; effects?: EffectSpec[] };
  /** "This creature enters prepared." */
  entersPrepared?: boolean;
  /** Morph (rule 702.37): cast face down as a 2/2 creature for {3}; turned face up any time for this cost. */
  morph?: string;
  /** Disguise (rule 702.168): like morph, but face down it also has ward {2}; turned face up for this cost. */
  disguise?: string;
  /** "Partner with [name]": this card and that one can be commanders together. */
  partnerWith?: string;
  /** "[This card] can be your commander" (rule 903.3d): a commander though it isn't a creature (Jace, Multiverse Architect). */
  canBeCommander?: boolean;
  /**
   * Station (rule 702.184, Spacecraft): "Tap another creature you control: put
   * charge counters equal to its power on this. Station only as a sorcery."
   * It's an artifact creature while it has `creatureAt` or more charge counters.
   */
  /** Planets (lands) have station but never become creatures: no `creatureAt`. */
  station?: { creatureAt?: number };
  /**
   * A meld card (rule 712.4): `partner` is the other card's name, `result`
   * the melded card's name and printing (for its image). The card with
   * `meld` has the melded card's characteristics as its `backFace`, which
   * has no mana cost; the melded permanent's mana value is the total of the
   * two front faces' (rule 712.8g, `objectManaValue`).
   */
  meld?: { partner: string; result: string; resultPrinting: { set: string; number: string } };
  /** Its controller may privately look at the top card of their library. */
  lookAtLibraryTop?: boolean;
  /** "Play with the top card of your library revealed" (Oracle of Mul Daya): every player sees its controller's library top. */
  revealLibraryTop?: boolean;
  /** While attached to a creature, its controller may cast creature spells from their library's top. */
  castCreaturesFromLibraryTopWhileAttached?: boolean;
  /** Its controller may play cards matching this from the top of their library: lands and spells (Traveling Chocobo: lands and Birds). */
  playFromLibraryTop?: ObjectFilter;
  /** The Lunar Whale: as long as it attacked this turn, its controller may play the top card of their library. */
  playFromLibraryTopIfAttacked?: boolean;
  /** Bolas's Citadel: spells cast from the top of your library this way cost life equal to their mana value instead of their mana cost. */
  libraryTopCostsLife?: boolean;
  id: CardDefId;
  name: string;
  /** Mana cost in standard notation, e.g. "{2}{R}{W}". Absent for lands and tokens. */
  manaCost?: string;
  types: CardType[];
  supertypes?: Supertype[];
  subtypes?: string[];
  /**
   * Set by the layer system, never by card data (card data uses the Changeling keyword): false once an effect sets its
   * creature types (Darksteel Mutation's "is an Insect ... and loses all other creature types"), which overrides
   * changeling; true when it has lost its abilities after changeling made it every creature type (layer 4 comes before
   * layer 6, rule 613.1).
   */
  everyCreatureType?: boolean;
  /** Color indicator, for things with no mana cost (tokens). */
  colors?: Color[];
  /** Commander color identity (rule 903.4): every mana symbol in its cost and rules text. */
  colorIdentity?: Color[];
  power?: number;
  toughness?: number;
  keywords?: Keyword[];
  /** "{T}: Add one mana of any of these types." Lands with basic land types get theirs automatically. */
  produces?: ManaType[];
  /** Extras for that mana ability. */
  manaAbility?: {
    /** "{T}, Sacrifice this: Add ..." (Treasure). */
    sacrifice?: boolean;
    /** No {T} in the cost ("Sacrifice this creature: Add {C}": Eldrazi Spawn): being tapped or summoning sick doesn't matter. */
    noTap?: boolean;
    /** "{T}, Exile this artifact: Add {U}" (Ether), and its "when you next cast an instant or sorcery spell this turn, copy that spell". */
    exileSelf?: boolean;
    /** Codie: with the paid ability's mana, "when you next cast a spell this turn, exile cards from the top of your library until you exile an instant or sorcery card with lesser mana value. Until end of turn, you may cast that card without paying its mana cost" (the rest on the bottom at random). */
    paidCascadeNextSpell?: boolean;
    copyNextInstantOrSorcery?: boolean;
    /** A separate ability: tap an untapped legendary creature you control for one mana of any color. */
    tapLegendaryCreature?: boolean;
    /** A separate ability: "Tap an untapped artifact you control: Add {U}" (Urza; summoning sickness doesn't matter). */
    tapArtifactForBlue?: boolean;
    /**
     * A separate ability: "Tap two untapped tokens you control: Add one mana of any color" (Baylen, the Haymaker). The
     * permanents tapped are the action's `costCards` (any `count` of `costPool`); summoning sickness doesn't matter.
     */
    tapPermanents?: { filter: ObjectFilter; count: number };
    /** "Spend this mana only to cast an Equipment spell or activate an equip ability." */
    onlyForEquipment?: boolean;
    /** Strixhaven Stadium: "Put a point counter on this artifact" as part of the mana ability. */
    addCounter?: AnyCounter;
    /** "Spend this mana only to cast an artifact spell or activate an ability of an artifact source" (Cargo Ship). */
    onlyForArtifacts?: boolean;
    /** "Spend this mana only to ...": the mana goes to that restricted pool (Steelswarm Operator). */
    restricted?: ManaRestriction;
    /** "Spend this mana only to cast a noncreature spell" (The Emperor of Palamecia). */
    onlyForNoncreatureSpells?: boolean;
    /** Adds this many of the chosen mana instead of one ("{T}: Add {C}{C}"). */
    amount?: number;
    /** "Add one mana of that color for each different power among creatures you control" (Loot, the Nexus). */
    amountDifferentPowers?: boolean;
    /** "Add an amount of {G} equal to this creature's power" (Topiary Lecturer). */
    amountEqualsPower?: boolean;
    /** Producing one of these deals 1 damage to you (pain lands, Talismans). */
    painFor?: ManaType[];
    /** "Add one mana of any color in your commander's color identity." */
    commanderIdentity?: boolean;
    /** Spending this mana on a creature sharing a type with your commander causes scry 1. */
    scryOnCommanderType?: boolean;
    /** Study Hall: colored mana from it, spent to cast your commander, scries X (times cast from the command zone). */
    scryOnCommanderCast?: boolean;
    /** "Add one mana of any color that a land an opponent controls could produce." */
    opponentLandColors?: boolean;
    /** "Add one mana of any type that a land you control could produce." */
    yourLandColors?: boolean;
    /** "If this creature has a +1/+1 counter on it, add three mana instead." */
    amountWithCounters?: number;
    /**
     * "Remove a [kind] counter from this: Add one mana of any color" (Pentad
     * Prism, Crystalline Crawler): no {T}, so it works while tapped or
     * summoning sick, once per counter.
     */
    removeCounter?: AnyCounter;
    /** "Activate only once each turn" (Mana Bloom). */
    oncePerTurn?: boolean;
    /** "Activate only during your turn" (Vivi Ornitier). */
    yourTurnOnly?: boolean;
    /**
     * "Add X mana in any combination of {U} and/or {R}" (Vivi Ornitier): the amount is split among the types it makes
     * as its controller likes (the action's `mix`); without a `mix`, all of it is the action's `mana`.
     */
    anyCombination?: boolean;
    /** `addCounter` happens before the mana is counted ("Put a charge counter on this artifact. Add X mana, where X is the number of charge counters"). */
    addCounterFirst?: boolean;
    /** "Add {G} for each +1/+1 counter on this creature" (none when it has no counters). */
    amountPerCounter?: boolean | CounterKind;
    /** "Activate only if you control five or more lands." */
    ifLandsAtLeast?: number;
    /** "{T}, Sacrifice a land: Add {R}{R}" (Evendo Brushrazer): the land is chosen with the action (`sacrifice`). */
    sacrificeLand?: boolean;
    /** With `sacrificeLand`: what may be sacrificed instead of a land (Gilded Goose: "Sacrifice a Food"). */
    sacrificeFilter?: ObjectFilter;
    /** Spire of Industry: "Add one mana of any color. Activate only if you control an artifact." */
    anyColorIfControls?: ObjectFilter;
    /** Tainted Wood: "{T}: Add {B} or {G}. Activate only if you control a Swamp": these colors, while you control a permanent matching `filter`. */
    colorsIfControls?: { filter: ObjectFilter; colors: ManaType[] };
    /** Producing one of these costs 1 life ("{T}, Pay 1 life: Add one mana of any color"). */
    lifeFor?: ManaType[];
    /** The mana paid for with life is restricted ("Spend this mana only to cast an instant or sorcery spell": Great Hall of the Biblioplex); it's never tapped for automatically. */
    lifeRestricted?: ManaRestriction;
    /** "{T}, Mill a card: Add {C}." */
    mill?: number;
    /**
     * A mana ability that costs mana: "{1}, {T}: Add {R}{G}", or a filter
     * land's "{R/G}, {T}: Add {R}{R}, {R}{G}, or {G}{G}". `costs` are the
     * ways to pay (a hybrid symbol is two), `outputs` the mana it can add.
     */
    paid?: { costs: string[]; outputs: string[] };
    /** The paid ability adds its output this many times ("Add {C} for each charge counter on this artifact": Elementalist's Palette; "Add {U} for each artifact you control": Uthros); it isn't offered when that's none. */
    paidTimes?: Amount;
    /** Station: the paid ability works only with this many charge counters ("12+ | {U}, {T}: Add ..."). */
    paidStationLevel?: number;
    /** "{T}, Tap an untapped permanent you control: Add ..." (Gene Pollinator): that other permanent is chosen with the action's `sacrifice`; summoning sickness doesn't matter for it. */
    tapAnother?: boolean;
    /** "When you next cast ... this turn, ...": a delayed trigger made by the paid ability (Brass Infiniscope). */
    paidNextSpell?: TriggerSpec;
    /** "{T}, Forage: Add two mana in any combination of colors" (Thornvault Forager): the paid ability also forages, with the action's `costCards`. */
    paidForage?: boolean;
    /** The paid ability's mana can be spent only this way (Tablet of Discovery: "{T}: Add {R}{R}. Spend this mana only to cast instant and sorcery spells"). */
    paidRestricted?: ManaRestriction;
    /** "{T}, Exile a card from your graveyard: Add ..." (Rubble Rouser): the card is chosen with the action's `sacrifice`. */
    exileFromGraveyard?: boolean;
    /** "When you do, ...": a reflexive trigger of the mana ability (Rubble Rouser's 1 damage to each opponent). */
    whenYouDo?: EffectSpec[];
    /** "When you next cast a creature spell this turn, that creature enters with N additional +1/+1 counters." */
    nextCreatureCounters?: number;
    /** "When you next cast an artifact spell this turn, that spell gains sunburst" (Solar Array). */
    nextArtifactSunburst?: boolean;
  };
  entersTapped?: boolean;
  /** Enters tapped unless one of these holds (checklands, battle lands, snarls). */
  entersTappedUnless?: {
    /** "unless you control a Plains or an Island". */
    controlsSubtypes?: string[];
    /** "unless you control three or more other Islands" (Mystic Sanctuary). */
    otherSubtypeAtLeast?: { subtype: string; count: number };
    /** "unless you control two or more basic lands". */
    basicLands?: number;
    /** "unless you control two or more other lands" (the portal view lands). */
    otherLands?: number;
    /** "unless you control two or fewer other lands" (the fast lands: Copperline Gorge). */
    otherLandsAtMost?: number;
    /** "unless you control a planeswalker" (Reality Fracture's Commons and Annexes). */
    planeswalker?: boolean;
    /** "As this land enters, you may behold a [subtype]. If you don't, it enters tapped": choose one you control, or reveal one from your hand (chosen with PlayLand's `reveal`). */
    beholdSubtype?: string;
    /** "unless it's your first, second, or third turn of the game". */
    yourTurnAtMost?: number;
    /** "Enters tapped if it's not your turn" (Eddymurk Crab): untapped during its controller's turn. */
    yourTurn?: boolean;
    /** "unless your opponents control eight or more lands" (the Turbulent lands): lands all opponents control, together. */
    opponentsLands?: number;
    /** "you may reveal a Forest or Plains card from your hand. If you don't, ...". */
    revealSubtypes?: string[];
    /** Shock lands: "As this land enters, you may pay 2 life. If you don't, it enters tapped" (chosen with PlayLand's `reveal`: true pays). Put onto the battlefield by an effect, it enters tapped (the engine doesn't offer the payment then). */
    payLife?: number;
  };
  /** Effects applied, in order, when an instant or sorcery resolves. */
  effects?: EffectSpec[];
  /** "Choose one —": the caster picks one mode's effects instead of `effects`. */
  modes?: EffectSpec[][];
  /** Triggered abilities. A trigger is referred to by its index in this list. */
  triggers?: TriggerSpec[];
  /** Non-mana activated abilities. Equip and landcycling are added from `equip` and `landcycling`. */
  activated?: ActivatedSpec[];
  /** Static abilities. */
  statics?: StaticSpec[];
  /** Aura enchant restriction; applies to attachment, without targeting. */
  enchant?: ObjectFilter;
  /** Vehicle crew cost; creates an activated ability. */
  crew?: number;
  /** Equipment: the equip cost. */
  equip?: string;
  /** "Equip—Pay N life. Activate only once each turn." (Dark Knight's Greatsword), instead of a mana equip cost. */
  equipPayLife?: number;
  /** "Equip—Remove a counter from this Equipment" (Gavel of the Righteous), besides its equip cost. */
  equipRemoveCounter?: boolean;
  /** "Equip legendary creature {3}": a second, cheaper equip ability for legendary creatures. */
  equipLegendary?: string;
  /** "Equip abilities you activate that target this cost {N} less." */
  equipDiscount?: number;
  /** "This ability costs {1} less to activate for each +1/+1 counter on the creature it targets" (Warriors' Blades). */
  equipLessPerTargetCounter?: boolean;
  /** "This Equipment's equip abilities cost {N} less to activate" (Firion's token copies). */
  equipCostsLess?: number;
  /** "[Type]cycling [cost]": discard from hand to search for a card of that subtype, or a basic land. */
  landcycling?: { subtype?: string; basic?: boolean; cost: string };
  /** "Cycling [cost]": discard from hand to draw a card. */
  cycling?: string;
  /** "When you cycle this card, ...": a triggered ability that triggers as the card is cycled (rule 702.29d), put on the stack above the cycling ability, so it resolves before the draw ({X} is the X paid for cycling: Shark Typhoon). */
  cyclingEffects?: EffectSpec[];
  /** "Exile [this spell]" as the last part of its effect (Teferi's Reproach): it goes to exile, not the graveyard. */
  exileOnResolve?: boolean;
  /** "A deck can have any number of cards named ..." (Cid, Timeless Artificer; rule 100.2a). */
  anyNumberInDeck?: boolean;
  /** Flashback cost: cast from the graveyard, then exile it. */
  flashback?: string;
  /** "Flashback—[cost], Discard a card" (Twinned Vision): cards to discard when cast with flashback. */
  flashbackDiscard?: number;
  /** "Flashback—[cost], Pay N life" (Deep Analysis). */
  flashbackLife?: number;
  /** "Flashback—Tap N untapped creatures you control" (Group Project): chosen with `costCards` (summoning sickness doesn't matter). */
  flashbackTapCreatures?: number;
  /** "X can't be greater than the number of players in the game" (Open the Way). */
  maxXIsPlayers?: boolean;
  /** Strive (Twinflame): the spell costs this much more for each target beyond the first. */
  strive?: string;
  /** "Threshold — You can't cast this spell unless there are seven or more cards in your graveyard" (Proft, Sinister Mastermind). */
  castOnlyWithThreshold?: boolean;
  /** "Cast this spell only before the combat damage step" (Berserk). */
  castOnlyBeforeCombatDamage?: boolean;
  /** "Has hexproof as long as it hasn't dealt combat damage yet" (Ruric Thar, Magecrusher; `CardInstance.dealtCombatDamage`). */
  hexproofUntilCombatDamage?: boolean;
  /** "If its power is negative, it assigns combat damage as though its power were positive" (Loot, the Anomaly). */
  negativePowerAssignsPositive?: boolean;
  /** Retrace (rule 702.81): cast from your graveyard by discarding a land card in addition to its other costs (it returns to the graveyard as usual). */
  retrace?: boolean;
  /** Dredge N (rule 702.52): instead of your draw step's draw, mill N and return this card from your graveyard to your hand. */
  dredge?: number;
  /** Replicate (rule 702.56): with `multikicker` as the replicate cost; when cast, copy it for each time that was paid (copies of a permanent spell become tokens). */
  replicate?: boolean;
  /** Escape (rule 702.138): cast from your graveyard for `cost`, exiling `exileOthers` other cards from your graveyard (chosen with `costCards`). */
  escape?: { cost: string; exileOthers: number; /** "Escapes with N +1/+1 counters on it" (Woe Strider). */ counters?: number };
  /** Animate Dead: an Aura spell that targets a creature card in a graveyard; as it enters, that card returns under your control with this attached. */
  enchantGraveyardCreature?: boolean;
  /** Kicker that changes the spell (Tear Asunder): kicked, these effects (and their targets) replace its effects. */
  kickedEffects?: EffectSpec[];
  /**
   * Gift: the spell's effects when the gift was promised, in place of `effects` ("If the gift was promised, instead
   * return target nonland permanent": Into the Flood Maw). The targets follow the promise (rule 601.2c).
   */
  giftEffects?: EffectSpec[];
  /** Alternative characteristics used only when casting/resolving the Adventure (rule 715). */
  adventure?: { name: string; manaCost: string; types: ('instant' | 'sorcery')[]; effects: EffectSpec[] };
  /**
   * Transforming double-faced cards (rule 712): the back face's
   * characteristics. Its colors come from its color indicator; its mana value
   * is the front face's (rule 712.8e).
   */
  backFace?: Omit<CardDefinition, 'id' | 'manaCost' | 'backFace'>;
  /**
   * Foretell cost (rule 702.143): during your turn, pay {2} and exile this
   * card from your hand face down; cast it on a later turn for this cost.
   */
  foretell?: string;
  /** Suspend N—[cost] (rule 702.62): exile it from your hand with N time counters, any time you could cast it. */
  suspend?: { count: number; cost: string };
  /**
   * "This spell costs {N} less to cast if it targets a tapped creature", or
   * "costs {N} less for each [count]" (Vanquish the Horde).
   */
  /** `perMatching`: affinity, {1} less for each permanent you control matching it ("for each Town you control"). */
  /** `ifCastAnotherSpell`: "if you've cast another spell this turn" (Gigastorm Titan). */
  costReduction?: { generic: number; ifTargetsTappedCreature?: true; /** "Costs {1} less to cast for each permanent sacrificed this way" (Rottenmouth Viper): times the number sacrificed for `additionalCost.sacrificeX`. */ perSacrificedX?: true; /** "If you gained life this turn" (Mortality Spear). */ ifGainedLifeThisTurn?: true; /** "If it targets an instant or sorcery spell" (Brush Off). */ ifTargetsInstantOrSorcerySpell?: true; /** "If it targets an attacking creature" (Run Behind). */ ifTargetsAttackingCreature?: true; /** "If it targets an attacking or tapped creature" (Dire Downdraft). */ ifTargetsAttackingOrTappedCreature?: true; /** "If creatures you control have total toughness 10 or greater" (Orysa). */ ifCountAtLeast?: { count: CountKind; atLeast: number }; /** Colored mana it costs less too (Brush Off: {1}{U} less is generic 1 and this). */ colored?: Partial<Record<'W' | 'U' | 'B' | 'R' | 'G', number>>; perCount?: CountKind; perMatching?: ObjectFilter; ifOpponentGraveyardAtLeast?: number; ifCastAnotherSpell?: true; /** "If your opponents control N or more creatures" (Lashwhip Predator). */ ifOpponentsControlCreatures?: number; /** "During your turn" (Mental Modulation). */ ifYourTurn?: true; /** "If you've cast a noncreature spell this turn" (Traxos, Academy Guardian). */ ifCastNoncreatureThisTurn?: true; /** "If you control a legendary creature" (Wrath of the Bloodmane). */ ifYouControl?: ObjectFilter; /** "If it targets a blocking creature" (Dark Endurance). */ ifTargetsBlockingCreature?: true; /** Void: "if a nonland permanent left the battlefield this turn or a spell was warped this turn". */ ifVoid?: true; /** "If one or more cards left your graveyard this turn" (Wilt in the Heat). */ ifCardLeftYourGraveyardThisTurn?: true };
  /** "Choose two" / "Choose one or more": how many of `modes` the caster picks. Default: exactly one. */
  /** `maxWithCommander`: more modes if you control a commander as you cast it (Akroma's Will). */
  chooseModes?: {
    min: number;
    max: number;
    maxWithCommander?: number;
    /** "You may choose the same mode more than once" (Moment of Reckoning). */
    repeat?: boolean;
    /**
     * Pawprints (rule 700.2h, the Seasons): each mode's {P} cost, in mode order; `max` is then the most {P} the
     * chosen modes may total ("Choose up to five {P} worth of modes") instead of the most modes.
     */
    pawprints?: number[];
  };
  /**
   * Another way to cast it: pay life instead of mana (Snuff Out), or a
   * different mana cost with different effects (overload). `label` names it
   * in menus ("Pay 4 life for", "Overload").
   */
  alternativeCost?: {
    label: string;
    mana?: string;
    life?: number;
    /** Only if you control a permanent matching this ("If you control a Swamp"). */
    ifControls?: ObjectFilter;
    /** Spectacle (rule 702.137): only if an opponent lost life this turn. */
    ifOpponentLostLife?: boolean;
    /** Replaces the spell's effects when cast this way (overload). */
    effects?: EffectSpec[];
    /** "Discard a card" as part of this cost (blitz); chosen with the action (`costCards`). */
    discard?: number;
    /**
     * Impending N (rule 702.176): cast this way, the permanent enters with N
     * time counters and isn't a creature while it has any; a time counter is
     * removed at the beginning of its controller's end step.
     */
    impending?: number;
    /**
     * Blitz (rule 702.152): the creature gains haste and "When this creature
     * dies, draw a card", and is sacrificed at the beginning of the next end step.
     */
    blitz?: boolean;
    /** Dash (rule 702.109): the creature gains haste and returns to its owner's hand at the beginning of the next end step. */
    dash?: boolean;
    /**
     * Warp (rule 702.185): cast from your hand for this cost; the permanent is
     * exiled at the beginning of the next end step, and its owner may cast it
     * from exile on a later turn (for its mana cost).
     */
    warp?: boolean;
    /** "You may cast this card from your graveyard using its blitz ability" (Sabin): this way only. */
    fromGraveyard?: boolean;
    /** Raffine's Guidance: only from your graveyard ("you may cast this card from your graveyard by paying ..."), never from your hand. */
    onlyFromGraveyard?: boolean;
    /** "Exile a white card from your hand": another card in hand matching this, chosen with the action (`costCards`). */
    exileFromHand?: ObjectFilter;
    /** "Return an Island you control to its owner's hand rather than pay this spell's mana cost" (Daze): a permanent you control matching this, chosen with `costCards`. */
    returnToHand?: ObjectFilter;
    /** Evoke (rule 702.74): the permanent remembers it was evoked (`ifEvoked` triggers sacrifice it). */
    evoke?: boolean;
    /** Bestow (rule 702.103): cast as an Aura spell with enchant creature; it's a creature again when unattached. */
    bestow?: boolean;
  };
  /** "This spell can't be countered." */
  cantBeCountered?: boolean;
  /** "As an additional cost to cast this spell, discard a card": chosen with the action (`costCards`). */
  /** Additional costs: discard cards, or pay X life (Toxic Deluge: X chosen as the spell is cast). */
  /**
   * Additional costs (rule 601.2f): discard cards, pay X life, or sacrifice a
   * permanent matching `sacrifice` (chosen with `costCards`); with `orMana`,
   * paying that mana instead of sacrificing ("sacrifice a legendary creature or pay {2}").
   */
  additionalCost?: { discard?: number; /** "Discard a card or pay 3 life" (Bitter Triumph): with no card chosen, pay this much life instead of discarding. */ orLife?: number; lifeX?: boolean; sacrifice?: ObjectFilter; orMana?: string; /** "Behold a Jace or pay {1}": a permanent with this subtype you control, or a card with it in your hand (chosen with `costCards`), or `orMana`. */ behold?: string; /** "Choose a creature you control or a warped creature card you own in exile" (Close Encounter): chosen with `costCards`; nothing happens to it. */ chooseCreatureOrWarped?: boolean; /** "Sacrifice X creatures" (Immoral Bargain) or "you may sacrifice one or more creatures" (Plumb the Forbidden): X is how many, chosen with `costCards`. */ sacrificeX?: ObjectFilter; /** "Exile two cards from your graveyard or pay {1}{W}" (Soaring Stoneglider): this many other graveyard cards, chosen with `costCards`, or `orMana` with none. */ exileGraveyard?: number; /** "Forage or pay {B}" (Feed the Cycle, rule 701.61): a Food you control or three cards from your graveyard (chosen with `costCards`), or `orMana` with none. */ forage?: boolean };
  /** "Kicker—Sacrifice an artifact or creature": with `kicker` "{0}", kicking sacrifices a permanent matching this (chosen with `costCards`). */
  kickerSacrifice?: ObjectFilter;
  /** Protection from multicolored (Stonecoil Serpent): from sources with two or more colors. */
  protectionFromMulticolored?: boolean;
  /** "Protection from Humans" (rule 702.16): protection from sources with these subtypes. */
  protectionFromSubtypes?: string[];
  /** The kicker permanent chosen with `kickerSacrifice` returns to its owner's hand instead of being sacrificed (Chocobo Kick). */
  kickerReturnsToHand?: boolean;
  /** Ward {N} (rule 702.21). */
  ward?: number;
  /** Ancient Adamantoise: damage stays marked through cleanup, and damage to you and your other permanents is dealt to it instead. */
  keepsDamage?: boolean;
  absorbsDamage?: boolean;
  /** Shinryu: "When the chosen player loses the game, you win the game." */
  winsWhenRivalLoses?: boolean;
  /** "Ward—Pay life equal to this creature's power" (Raubahn): its ward trigger asks for that much life, as it resolves. */
  wardLifeEqualsPower?: boolean;
  /** "Ward—Pay N life" (Strife Scholar): its ward trigger asks for that much life. */
  wardLife?: number;
  /** "Ward—Discard a card at random" (Alpharael): its ward trigger asks for a card discarded at random. */
  wardDiscardRandom?: boolean;
  /** "As long as your devotion to [color] is less than N, this isn't a creature" (Purphoros). */
  creatureOnlyWithDevotion?: { color: 'W' | 'U' | 'B' | 'R' | 'G'; atLeast: number };
  /** Its power is equal to this count, everywhere (a characteristic-defining ability, rule 604.3: Adeline). */
  powerFromCount?: CountKind;
  /** Its toughness is `powerFromCount` plus this (Tarmogoyf: "that number plus 1"). */
  toughnessFromCountPlus?: number;
  /** Power and toughness are each its printed values plus the sum of these counts (Multani: lands you control and land cards in your graveyard). */
  ptPlusCounts?: CountKind[];
  /** "This creature enters with a +1/+1 counter for each ...": the count as it enters (Centaur Vinecrasher). */
  entersWithCountersFromCount?: CountKind;
  /** "Enters with a number of +1/+1 counters on it equal to the amount of mana spent to cast it" (Dyadrine). */
  entersWithCountersFromManaSpent?: boolean;
  /** Coven: as long as you control three or more creatures with different powers, you may also play cards matching this from the top of your library (Augur of Autumn: creature spells). */
  playFromLibraryTopWithCoven?: ObjectFilter;
  /** "Can't be blocked except by N or more creatures" (Relentless X-ATM092: 3). */
  minBlockers?: number;
  /** "This token can block only creatures with flying" (Drone). */
  canBlockOnlyFlying?: boolean;
  /** Toxic N (rule 702.164): a player this creature deals combat damage to also gets N poison counters. */
  toxic?: number;
  /** "[This creature] attacks each combat if able" (Toski, Bearer of Secrets). */
  attacksEachCombat?: boolean;
  /** "This creature can't block" (the Phyrexian Mite token). */
  cantBlock?: boolean;
  /** "If you would draw a card while your library has no cards in it, you win the game instead" (Laboratory Maniac). */
  winOnEmptyDraw?: boolean;
  /** "As this enters, choose a color"; its mana ability makes only that color (Crossroads Village). */
  chooseColorAsEnters?: boolean;
  /**
   * With `chooseColorAsEnters`: "As it enters, choose a color other than red. {T}: Add {R} or one mana of the chosen
   * color" (the Thriving lands): that color can't be chosen, and the land always makes it too.
   */
  chooseColorOtherThan?: Color;
  /** "As this artifact enters, choose artifact, creature, enchantment, instant, or sorcery" (Cloud Key): the types to choose from. */
  chooseCardTypeAsEnters?: CardType[];
  /** "As this enters, choose Mardu or Jeskai" (a Siege): the options, by name. */
  chooseOptionAsEnters?: string[];
  /** "Choose a land card name" as this enters (Petrified Hamlet): the name is its chosen option. Offered: the basic land names and the land cards in public zones (everyone sees the options, so not hands or libraries). */
  chooseLandNameAsEnters?: boolean;
  /** "As this enters, choose a creature type" (Patchwork Banner): its chosen option; the creature types on the battlefield and in the deck's cards, or any other. */
  chooseCreatureTypeAsEnters?: boolean;
  /** entersAsCopy: the copy lasts until end of turn, and it has haste (Cursed Mirror). */
  entersAsCopyUntilEndOfTurn?: boolean;
  /** Kicker cost (rule 702.33): pay it once as you cast the spell for an extra effect (`if: 'kicked'`). */
  kicker?: string;
  /**
   * Offspring [cost] (rule 702.175, Bloomburrow): "You may pay an additional [cost] as you cast this spell. If you do,
   * when this creature enters, create a 1/1 token copy of it." The engine adds the triggered ability (cardface.ts).
   */
  offspring?: string;
  /**
   * Vanishing N (rule 702.63a): "This permanent enters with N time counters on it", "At the beginning of your upkeep,
   * if there is a time counter on this permanent, remove a time counter from it" and "When the last time counter is
   * removed from this permanent, sacrifice it" (Deep Forest Hermit). The engine adds the two triggers (cardface.ts).
   */
  vanishing?: number;
  /** Offspring: the card's own printed 1/1 token, whose image the token copy shows (Intrepid Rabbit: TBLB 2). */
  offspringToken?: CardDefId;
  /**
   * Gift [a card / a Food / a tapped Fish / a Treasure] (rule 702.174): as you cast the spell you may promise an opponent
   * a gift. They get it as the spell resolves, before its other effects, or, for a permanent, when it enters.
   */
  gift?: GiftKind;
  /** Gift a Food, a tapped Fish or a Treasure: the token's printing (`food-token-blb`, `fish-token-blb`, ...). */
  giftToken?: CardDefId;
  /** Multikicker cost: may be paid any number of times. */
  multikicker?: string;
  /** "This artifact enters with a [charge] counter on it for each time it was kicked." */
  entersWithCountersPerKick?: CounterKind;
  /** Escalate (rule 702.120): "tap an untapped creature you control" for each mode chosen beyond the first. */
  escalateTapCreature?: boolean;
  /** Tiered (Cloud's Limit Break): the additional mana cost of each mode. */
  modeCosts?: string[];
  /** Convoke (rule 702.51): creatures you tap while casting it each pay for {1} or one mana of their color. */
  convoke?: boolean;
  /** Artifacts you tap pay for generic mana (rule 702.126). */
  improvise?: boolean;
  /** Delve (rule 702.66): each card exiled from your graveyard while casting it pays for {1}. */
  delve?: boolean;
  /**
   * Converge: the spell counts the colors of mana spent to cast it
   * (`colorsSpent`); generic mana is paid with new colors first when the
   * pool allows.
   */
  converge?: boolean;
  /** Converge: "This creature enters with a +1/+1 counter on it for each color of mana spent to cast it" (the Archaics). */
  convergeCounters?: boolean;
  /**
   * Sunburst (rule 702.44): it enters with a counter for each color of mana
   * spent to cast it: +1/+1 counters if it's a creature, charge counters
   * otherwise. Generic mana is paid with new colors first, as for converge.
   */
  sunburst?: boolean;
  /** Rebound (rule 702.88): cast from your hand, it's exiled as it resolves and can be cast free during your next turn. */
  rebound?: boolean;
  /** Echo (rule 702.30): at the beginning of your upkeep, if it came under your control since your last upkeep, sacrifice it unless you pay this. */
  echo?: string;
  /**
   * Paradigm (Secrets of Strixhaven): as it resolves, the spell is exiled. After its controller first
   * resolves a spell with this name, they may cast a copy of it from exile without paying its mana
   * cost at the beginning of each of their first main phases (`PlayerState.paradigms`): a trigger
   * (`ParadigmCast`), with the copy cast as it resolves.
   */
  paradigm?: boolean;
  /** "This spell can't be copied" (Choreographed Sparks). */
  cantBeCopied?: boolean;
  /** "Enters with a number of stun counters on it equal to N minus X. If X is N-1 or less, it enters tapped" (Slumbering Trudge: 3). */
  entersStunnedNMinusX?: number;
  /** Unearth cost (rule 702.84): an ability that works from the graveyard. */
  unearth?: string;
  /** "This creature enters with N +1/+1 counters on it." */
  entersWithCounters?: number;
  /** Only then does it get its `entersWithCounters` ("enters with a +1/+1 counter on it if an opponent lost life this turn": Frilled Sparkshooter). */
  entersWithCountersIf?: 'opponentLostLifeThisTurn';
  /** "This creature enters with X +1/+1 counters on it" (Walking Ballista). */
  entersWithXCounters?: boolean;
  /** With `entersWithXCounters`: that many times X (Primo: "twice X"). */
  entersWithXCountersTimes?: number;
  /** "You may have this creature enter as a copy of any creature on the battlefield" (Altered Ego). */
  entersAsCopy?: boolean;
  /** With `entersAsCopy`: a copy of an artifact or a creature, and an artifact in addition to its other types (Phyrexian Metamorph). */
  entersAsCopyOfArtifact?: boolean;
  /** With `entersAsCopy`: only a creature with mana value at most the mana spent to cast it (Mockingbird). */
  entersAsCopyManaValueAtMostSpent?: boolean;
  /** With `entersAsCopy`: "except it's a Bird in addition to its other types and it has flying" (Mockingbird). */
  entersAsCopyExcept?: { subtypes?: string[]; keywords?: Keyword[] };
  /**
   * "As this enters, remove all counters from any number of artifacts,
   * creatures, and enchantments. It enters with twice that many +1/+1
   * counters" (Sin): chosen as the spell resolves.
   */
  entersRemovingCounters?: boolean;
  /** A planeswalker's starting loyalty (rule 306.5b): it enters with that many loyalty counters. */
  loyalty?: number;
  /** Devour land N (rule 702.82): as it enters from being cast, you may sacrifice any number of lands; it enters with N times that many +1/+1 counters (Famished Worldsire). */
  devourLand?: number;
  /** Devour N (rule 702.82): as it enters from being cast, you may sacrifice any number of creatures; it enters with N times that many +1/+1 counters (Mycoloth). */
  devour?: number;
  /** Ascend (rule 702.131): while you control this and ten or more permanents, you get the city's blessing. */
  ascend?: boolean;
  /** A Saga (rule 714): its final chapter number. Chapter abilities are triggers with `when: 'Chapter'`. */
  saga?: number;
  /** The kind of those counters (entersWithCounters or entersWithXCounters), if not +1/+1 ("enters with a page counter on it", "X charge counters"). */
  entersWithCounterKind?: CounterKind;
  /** A token's definition, created by effects rather than played from a deck. */
  token?: boolean;
  /**
   * A real card whose abilities aren't built yet. Creatures still play with
   * their cost, power, toughness and printed keywords; other cards can't be
   * cast until they're built.
   */
  notBuilt?: boolean;
  /**
   * Its printed mana cost uses symbols the engine can't pay yet (Phyrexian or
   * hybrid mana), so it has no `manaCost` and can't be cast at all.
   */
  uncastable?: boolean;
  /** It has no mana cost (Living End, rule 202.1b): it can be cast only without paying its mana cost (suspend). */
  noManaCost?: boolean;
  /** Short rules summary for placeholder cards. Real card text comes from Scryfall at build time. */
  text?: string;
  /** Scryfall set code and collector number, for real cards. */
  printing?: { set: string; number: string };
}

// ---------------------------------------------------------------------------
// Game state (PRD 7)
// ---------------------------------------------------------------------------

/**
 * `void` holds tokens that left the battlefield and ceased to exist (rule
 * 704.5d). `command` is the command zone, where commanders start (rule 903.6).
 */
export type ZoneName = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack' | 'command' | 'void';

/** Zones whose contents every player may see. */
export const PUBLIC_ZONES: readonly ZoneName[] = ['battlefield', 'graveyard', 'exile', 'stack', 'command'];

/** Layer-1 copy values, with an earlier copy restored when this temporary copy expires. */
export interface BattlefieldCopy {
  definition: CardDefinition;
  artDefId: CardDefId;
  printing?: CardDefinition['printing'];
  copiedName: string;
  untilTurn?: number;
  previous?: BattlefieldCopy;
}

/** A unique physical card, or a token, in a game. */
export interface CardInstance {
  /** "For as long as you control [source]": control returns to `previous` once that ends (Yuffie). */
  /** `attached`: only while that source (an Aura with `controlAffected`) is attached to this permanent (Kitnap). */
  /** `counter`: only while this permanent has a counter of that kind; the source doesn't matter (Shield Broker). */
  controlWhile?: { source: InstanceId; sourceObject: number; controller: PlayerId; previous: PlayerId; attached?: true; counter?: CounterKind };
  /** Control gained until end of turn: who gets it back at cleanup. */
  controlUntilEndOfTurn?: { previous: PlayerId };
  /** Equipment attached "until the next end step" (Unexpected Request): unattached at cleanup. */
  unattachAtEndOfTurn?: boolean;
  /** Unattached at the beginning of the next end step (Unexpected Request). */
  unattachAtEndStep?: boolean;
  /** Copiable values of a battlefield object; counters, damage, control and attachments remain separate. */
  copy?: BattlefieldCopy;
  /** Copied abilities as the object left the battlefield, for death/leave triggers. */
  lastDefinition?: CardDefinition;
  /** Physical printing selected by the deck, independent of shared rules identity. */
  printing?: CardDefinition['printing'];
  /** Its finish, from the player's deck (only finishes they own); none is non-foil. */
  finish?: CardFinish;
  /** Crew animation lasts until cleanup, and ends when this object changes zones. */
  crewed?: boolean;
  /** When it last became an artifact creature by crewing (or Phantom Train): that effect's timestamp (rule 613.7a). */
  crewedTimestamp?: number;
  /** A double-faced permanent with its back face up (rule 712); cleared when it leaves the battlefield. */
  transformed?: boolean;
  /** In exile, linked to the permanent that exiled it, face up (The Darkness Crystal). */
  exiledWith?: { source: InstanceId; sourceObject: number };
  /** A melded permanent: the other card it's made of (kept out of every zone until the permanent leaves). */
  meldedWith?: InstanceId;
  /** Its timestamp (rule 613.7): set as it enters any zone (rule 613.7d), turns face up or down, or transforms. */
  enteredTimestamp?: number;
  /** An Aura or Equipment's new timestamp as it becomes attached (rule 613.7e). */
  attachedTimestamp?: number;
  graveyardArrival?: { turn: number; from: ZoneName };
  /** This object's once-per-turn permission to cast from the graveyard was used. */
  graveyardCastTurn?: number;
  /** "As this land enters, you may pay 2 life / reveal / behold" (shock lands, snarls, reveal lands), put onto the battlefield by a spell or ability: whether its controller paid or revealed (asked then; `entersTapped` reads it). */
  entryReveal?: boolean;
  /** Once-each-turn activated abilities: the turn each was last activated, by ability index. */
  activatedTurns?: Record<number, number>;
  /** Distinguishes successive objects represented by this physical card. */
  zoneChanges?: number;
  /** Players this creature cannot attack while its uninterrupted vow counter remains. */
  vowTo?: PlayerId[];
  id: InstanceId;
  defId: CardDefId;
  owner: PlayerId;
  controller: PlayerId;
  zone: ZoneName;
  tapped: boolean;
  /** Came under its controller's control this turn; cleared at their untap step. */
  summoningSick: boolean;
  /** Damage marked this turn. Cleared in the cleanup step. */
  damage: number;
  /** Was dealt damage by a source with deathtouch this turn. */
  deathtouched: boolean;
  /** Regeneration shields (rule 701.19a, Swarmyard): each replaces the next destruction this turn; all end at cleanup (rule 514.2). */
  regenerationShields?: number;
  /** +1/+1 counters. */
  counters?: number;
  /** Other kinds of counters. Replace the object rather than changing it: state clones are shallow. */
  namedCounters?: Partial<Record<CounterKind, number>>;
  /** Monstrosity has happened to it (rule 701.37b). */
  monstrous?: boolean;
  /** As it last left the battlefield (rule 608.2h): its counters, keywords, and the Equipment attached to it. Kept until it enters again. */
  lastCounters?: Partial<Record<AnyCounter, number>>;
  lastKeywords?: Keyword[];
  lastEquippedBy?: InstanceId[];
  /** The color chosen as it entered ("add one mana of the chosen color"). */
  chosenColor?: Color;
  /** The card type chosen as it entered (Cloud Key). */
  chosenCardType?: CardType;
  /** The option chosen as it entered (Windcrag Siege). */
  chosenOption?: string;
  /** Face down (morph, rule 708): a 2/2 creature with no name, abilities or mana cost; its identity is hidden from the other players. */
  faceDown?: boolean;
  /** Prepared: its controller may cast the copy of its prepare spell. */
  prepared?: boolean;
  /** A card outside the game (its owner's sideboard), kept in the void until a spell brings it in (rule 400.11). */
  outsideGame?: boolean;
  /** "Gains flashback until end of turn; the flashback cost is equal to its mana cost" (Stingcaster Mage): the turn it was granted. */
  flashbackTurn?: number;
  /** "Loses all abilities until end of turn" (Flourishing Grapple): the turn. */
  lostAbilitiesTurn?: number;
  /** "Loses all abilities until your next turn" (Azure Beastbinder): until this player's next turn begins. */
  lostAbilitiesUntilTurnOf?: PlayerId;
  /**
   * When it lost all abilities (Flourishing Grapple, Xu-Ifit's Skeletons). Abilities other effects gave it before
   * then are lost too; ones given later still apply (timestamp order, rule 613.7).
   */
  lostAbilitiesTimestamp?: number;
  /** When each kind of keyword counter was last put on it (rule 613.7c: adding one restamps every counter of that kind). */
  keywordCounterTimestamps?: Partial<Record<AnyCounter, number>>;
  /** Exhaust abilities of this object already activated (their indexes). */
  exhausted?: number[];
  /** This object has dealt combat damage (Ruric Thar, Magecrusher). */
  dealtCombatDamage?: boolean;
  /** Emrakul, the Exigent Doom: this land has "{T}: Add {C}{C}" while that card stays in exile (the same object). */
  manaWhileExiled?: { card: InstanceId; object: number };
  /** A copy of a prepare spell (in exile, then on the stack): the prepared permanent it belongs to. */
  prepareSpellOf?: { card: InstanceId; object: number };
  /** Goaded by these players for the rest of the game (Dack Fayden, Helping Hand). */
  goadedForever?: PlayerId[];
  /** Goaded until each of these players' next turn (the Goad effect: Killian, Decisive Mentor). */
  goadedUntil?: PlayerId[];
  /** Cast for its bestow cost: an Aura while on the stack or attached (rule 702.103). */
  bestowed?: boolean;
  /** Animate Dead: returned with this Aura (that Aura object); it's sacrificed when the Aura leaves. */
  animatedBy?: { aura: InstanceId; object: number };
  /**
   * Animate Dead, once its "when this Aura enters" trigger has returned the card: it "loses 'enchant creature card in
   * a graveyard' and gains 'enchant creature put onto the battlefield with this Aura'": that creature (that object).
   */
  enchantsReturned?: { card: InstanceId; object: number };
  /** As it last left the battlefield: the controllers of the Auras attached to it (Hateful Eidolon). */
  lastAurasBy?: PlayerId[];
  /** Face down by manifest or cloak (rule 701.34): a creature card can be turned face up for its mana cost. */
  manifested?: boolean;
  /** Face down with ward {2}: cast using disguise, or cloaked (rules 702.168, 701.58). */
  faceDownWard?: boolean;
  /** "Create an X/X token": the X it was created with (its base power and toughness). */
  tokenSize?: number;
  /** BecomeCreature: a permanent that's also a creature now, with this base power, toughness and subtypes. */
  /** BecomeCreature: a creature with this base power and toughness (until cleanup with `untilEndOfTurn`). */
  animated?: Animation;
  /** The turn this permanent was last dealt damage. */
  damagedTurn?: number;
  /** How many times one of its abilities resolved this turn (`turn:ability` key). */
  resolutionsThisTurn?: { key: string; item: string; count: number };
  /** Muldrotha: the permanent types already used from the graveyard this turn. */
  graveyardTypesUsed?: { turn: number; types: string[] };
  /** The creatures that crewed this Vehicle this turn. */
  crewedByThisTurn?: { turn: number; by: InstanceId[] };
  /** Zenos: the creature it chose as it entered. */
  linkedCreature?: { card: InstanceId };
  /** Shinryu: the opponent chosen as it transformed; when they lose, its controller wins. */
  rival?: PlayerId;
  /** Subtypes it has until end of turn (Phantom Train: "It becomes a Spirit artifact creature ... until end of turn"). */
  turnSubtypes?: string[];
  /** Subtypes it has gained "in addition to its other types" for as long as it stays on the battlefield (Jenova's Mutants). */
  addedSubtypes?: string[];
  /** Subtypes it has for as long as it has a counter of that kind, each with its effect's timestamp (Eluge: "It's an Island in addition to its other types for as long as it has a flood counter on it"). */
  subtypesWhileCounter?: { counter: CounterKind; subtype: string; timestamp: number }[];
  /** The timestamp of the effect that last gave it each of `addedSubtypes` and `turnSubtypes` (rule 613.7a). */
  subtypeTimestamps?: Record<string, number>;
  /** With `sacrificeAtEndStep`: only at this player's end step ("your next end step"). */
  sacrificeAtEndStepOf?: PlayerId;
  /** With `sacrificeAtEndStep`: not before a turn after this one ("the end step on your next turn": Kav Landseeker). */
  sacrificeAfterTurn?: number;
  /** Exiled at the beginning of the next end step (Inalla's token copies). */
  exileAtEndStep?: boolean;
  /** Sacrificed at the beginning of the next upkeep (Firion's token copies). */
  sacrificeAtNextUpkeep?: boolean;
  /** A creature spell that gains haste until end of turn as it enters (Summon: Brynhildr). */
  hasteOnEnter?: boolean;
  /** The turn this creature was last declared as an attacker (boast). */
  attackedTurn?: number;
  /** How many times it has been declared as an attacker this turn (Moraug). */
  attacksThisTurn?: { turn: number; n: number };
  /** Encore: "attacks that opponent this turn if able". */
  mustAttackPlayer?: { player: PlayerId; turn: number };
  /** A creature spell that will enter with this many additional +1/+1 counters (Yuna, Grand Summoner). */
  extraCountersOnEnter?: number;
  /** A token rather than a card. */
  isToken?: boolean;
  /** A copy of a spell (rule 707.10): not a card; it ceases to exist when it leaves the stack. */
  spellCopy?: boolean;
  /** For Equipment: the creature it's attached to. */
  attachedTo?: InstanceId;
  /** Exiled "until [source] leaves the battlefield". */
  exiledUntilLeaves?: InstanceId;
  /** Return when someone other than this ability controller becomes monarch. */
  exiledUntilOpponentMonarch?: PlayerId;
  /** In exile, and `player` may play it as long as they control `source`. */
  /** `untilTurn`: playable until the end of that turn ("until end of turn", "until the end of your next turn") instead of while `player` controls `source`. */
  /** `untilReplaced`: playable until `source` exiles another card this way, whether or not `player` still controls it (Furious Rise). */
  /**
   * "You may play that card": this turn (`untilTurn`), until replaced, while
   * exiled, until the player's next end step begins (`endSteps`: the count it
   * was made at), or until the end of their next turn (`throughTurn`: their
   * turn count); otherwise while they control the source.
   */
  playableFromExile?: { player: PlayerId; source: InstanceId; /** Only right away (see castPermission.immediate). */ immediate?: boolean; /** "You may cast that card": lands can't be played this way (Ragavan). */ castOnly?: boolean; /** Summon: Brynhildr: only during a turn a lore counter was put on the source (the last such turn). */ loreTurn?: number; untilTurn?: number; untilReplaced?: boolean; whileExiled?: boolean; endSteps?: number; throughTurn?: number; anyManaType?: boolean; /** Evendo Brushrazer: only during your turn, after you've sacrificed a nontoken permanent this turn (and while you control the source). */ whileSacrificedNontoken?: boolean; /** Possibility Technician: for as long as it stays exiled, while you control a permanent with this subtype. */ whileYouControlSubtype?: string; /** Lightstall Inquisitor: a spell cast this way costs this much more. */ costMore?: number; /** Null Summoner: for as long as it stays exiled, while its player has seven or more cards in their graveyard. */ whileThreshold?: boolean; /** ... and a land played this way enters tapped. */ landEntersTapped?: boolean };
  /** It was cast from a graveyard (for "entered from a graveyard or was cast from a graveyard"). */
  castFromGraveyard?: boolean;
  /** Its power as it last left the battlefield ("where X is this creature's power", after it died). */
  lastPower?: number;
  /** Its toughness as it last left the battlefield (Arnyn: "a creature ... with power or toughness 1 or less dies"). */
  lastToughness?: number;
  /** A copy of a creature spell that gains haste and is sacrificed at the next end step once it resolves (Choreographed Sparks). */
  copyHasteSacrifice?: boolean;
  /** The turn counters were last put on it. */
  countersTurn?: number;
  /** The turn it last entered the battlefield. */
  enteredTurn?: number;
  /** Foretold: in exile face down since this turn; only its owner sees it. */
  foretoldTurn?: number;
  /** Face-down cards linked to the source object that exiled them. */
  linkedExile?: { source: InstanceId; sourceObject: number; lookers: PlayerId[] };
  /** The value of {X} it was cast with, while it's on the battlefield. */
  xPaid?: number;
  /** The mana spent to cast it, while it's on the battlefield from that spell (Astelli Reclaimer). */
  manaSpentToCast?: number;
  /** The colors of mana spent to cast it (on the stack, and as a permanent): Converge. */
  colorsSpentToCast?: number;
  /** Echo: its echo cost is due at its controller's next upkeep. */
  echoDue?: boolean;
  /** A Class's level (rule 716): 1 as it enters, raised by its level-up abilities. */
  classLevel?: number;
  /** Played or cast with Serra Paragon: "When this permanent is put into a graveyard from the battlefield, exile it and you gain 2 life." */
  paragonRider?: boolean;
  /** Hofri's token: the exiled card it was copied from, returned to its owner's graveyard when the token leaves. */
  returnsExiledCard?: InstanceId;
  /** Times this permanent's spell was kicked ("when this creature enters, if it was kicked"). */
  kicksPaid?: number;
  /** This permanent's spell had its offspring cost paid ("when this creature enters, if its offspring cost was paid"). */
  offspringPaid?: boolean;
  /** Its spell's gift was promised to this opponent (rule 702.174): "if the gift was promised" and who gets it when it enters. */
  giftTo?: PlayerId;
  /**
   * The players whose spells or abilities have targeted this object this turn (`turn`), for valiant's "becomes the
   * target of a spell or ability you control for the first time each turn". A new object starts with none (rule 400.7).
   */
  targetedThisTurn?: { turn: number; by: PlayerId[] };
  /** A card in a hand that was revealed ("reveal it and put it into your hand"): every player sees it until it leaves the hand. */
  revealedInHand?: boolean;
  /** A commander (Commander format). Stays true whatever zone it's in. */
  isCommander?: boolean;
  /** Its owner chose to leave this commander where it went instead of the command zone (rule 903.9). */
  commanderStays?: boolean;
  /**
   * `player` may cast this card from its graveyard or exile on `turn`
   * (`free`: without paying its mana cost); with `exileAfter`, it's exiled
   * instead of going to the graveyard afterwards.
   */
  /**
   * `ignoreTiming`: castable whenever its player has priority, even a sorcery
   * (it stands for casting while an ability resolves, rule 608.2g).
   * `hasteSacrifice`: a creature cast this way gains haste and is sacrificed
   * at the next end step (Strago and Relm). `ownerLosesLife`: its owner loses
   * life equal to its mana value as it's cast (Kefka).
   */
  castPermission?: {
    player: PlayerId;
    turn: number;
    free?: boolean;
    exileAfter?: boolean;
    genericReduction?: number;
    ignoreTiming?: boolean;
    hasteSacrifice?: boolean;
    ownerLosesLife?: boolean;
    /** Paid rather than its mana cost (Blue Mage's Cane: {3}). */
    manaCost?: string;
    /** Uldaros Theorix: a copy is cast (a permanent spell becomes a token; the card stays in exile). */
    asCopy?: boolean;
    /** Quintorius Loremaster: as it resolves, the spell goes on the bottom of its owner's library instead of into a graveyard. */
    bottomAfter?: boolean;
    /** Uldaros Theorix: spells cast with this permission share a total mana value budget (`GameState.castBudgets`). */
    budget?: string;
    /** A card in hand (Buster Sword: "cast a spell from your hand ... without paying its mana cost"). */
    fromHand?: boolean;
    /** Only right away: gone once the player does anything else ("you may cast it" as an ability resolves). */
    immediate?: boolean;
    /** Casting with this permission marks this once-each-turn key (Emet-Selch: "Do this only once each turn"). */
    onceMark?: string;
    /** Discover: not cast right away, the card goes to its owner's hand. */
    orHand?: boolean;
    /** Cascade, Jodah, Herald of Amity: not cast right away, it goes on the bottom of its owner's library, in a random order with the N cards put there with it. */
    orBottom?: number;
    /** Chandra, Torch of Defiance: not cast right away, the source deals this much damage to each opponent. */
    orDamage?: { source: InstanceId; amount: number };
    /**
     * With `free`: "by discarding a card rather than paying its mana cost" (The Infamous Cruelclaw). The discarded
     * cards are the last ones in the action's `costCards`, after any the spell's own costs take.
     */
    discardCost?: number;
  };
  /** Phased out (rule 702.26): off the battlefield list until its controller's next untap step, keeping its state. */
  phasedOut?: boolean;
  /** Phased out indirectly with the permanent it's attached to: it phases in only with that one (rule 702.26g). */
  phasedOutWith?: InstanceId;
  /** Cast for its blitz cost. Kept as it dies (for "when this creature dies, draw a card") until it enters again. */
  blitzed?: boolean;
  /** Cast for its evoke cost; cleared when it next enters. */
  evoked?: boolean;
  /** Sacrificed at the beginning of the next end step (a creature cast with Strago and Relm's permission). */
  /** Return it to its owner's hand at the beginning of the next end step (Random Encounter). */
  returnToHandAtEndStep?: boolean;
  /** Exiled until the beginning of the next end step, then returned to the battlefield under its owner's control (Conciliator's Duelist). */
  returnFromExileAtEndStep?: boolean;
  /** Parting Gust: it returns with this many +1/+1 counters on it. */
  returnFromExileCounters?: number;
  /** The kind of `returnFromExileCounters` (+1/+1 by default; Salvation Swan's flying counter). */
  returnFromExileCounterKind?: AnyCounter;
  /** Cast for its warp cost: exiled at the beginning of the next end step. */
  warped?: boolean;
  /** Exiled by warp on this turn: its owner may cast it from exile on a later turn, for as long as it stays exiled. */
  warpExiledTurn?: number;
  /** The source that milled it, and on which turn ("milled this way"). */
  milledBy?: { source: InstanceId; turn: number };
  sacrificeAtEndStep?: boolean;
  /** Berserk: destroyed at the beginning of the next end step if it attacked this turn. */
  destroyAtEndStepIfAttacked?: boolean;
  /** The turn this card was last drawn (Sylvan Library: "cards in your hand drawn this turn"). */
  drawnTurn?: number;
  /** Returned with unearth: exiled at the next end step or if it would leave the battlefield. */
  unearthed?: boolean;
  /** Terminal Velocity: when it leaves the battlefield, it deals damage equal to its mana value to each creature. */
  leavesDealsManaValueDamage?: boolean;
  /** The last turn one of this planeswalker's loyalty abilities was activated. */
  loyaltyActivatedTurn?: number;
  /** It has no abilities for as long as it stays on the battlefield (Xu-Ifit's Skeletons). */
  lostAbilities?: boolean;
  /** Counters removed at the beginning of the next end step (Systems Override's charge counters). */
  removeCountersAtEndStep?: { counter: AnyCounter; amount: number };
  /** Rebound: exiled by its own rebound, waiting for its owner's next upkeep. */
  rebounding?: boolean;
  /** Suspended (rule 702.62): exiled with time counters; one comes off each upkeep, and with the last you may cast it free. */
  suspended?: boolean;
  /** The turn its once-each-turn mana ability was last activated (Mana Bloom). */
  manaAbilityTurn?: number;
  /** The turn this permanent's once-each-turn free cast was used (Zaffai and the Tempests). */
  freeCastTurn?: number;
  /** Only on the stack: use the Adventure's characteristics instead of the creature's. */
  adventureSpell?: boolean;
  /** The controller of a resolved Adventure may cast its creature while it stays in exile. */
  adventurer?: PlayerId;
  /** Hildibrand's dies permission; expires during cleanup of that player's next turn. */
  adventureGraveyard?: { player: PlayerId; grantedTurn: number; expiresOnTurn?: number };
}

/** One floating mana carrying a delayed commander-type scry trigger. */
export interface CreatureScryMana {
  mana: ManaType;
  source: InstanceId;
  sourceObject: number;
  /** Study Hall: spending it to cast your commander scries X (casts from the command zone), not the creature-type scry. */
  forCommander?: true;
}

export interface PlayerState {
  /** Last turn this player activated an ability targeting a creature they controlled. */
  friendlyTargetAbilityTurn?: number;
  /** Last turn of their own this player activated an equip ability (Forge Anew). */
  equipActivatedTurn?: number;
  id: PlayerId;
  life: number;
  /** Index 0 is the top of the library. */
  library: InstanceId[];
  hand: InstanceId[];
  battlefield: InstanceId[];
  graveyard: InstanceId[];
  exile: InstanceId[];
  /** The command zone (Commander format). */
  command: InstanceId[];
  /** Times each of this player's commanders has been cast from the command zone (commander tax, rule 903.8). */
  commanderCasts: Record<InstanceId, number>;
  /** Combat damage this player has taken from each commander (rule 903.10a). */
  commanderDamage: Record<InstanceId, number>;
  /** Floating mana whose scry rider has not yet been spent. */
  creatureScryMana?: CreatureScryMana[];
  manaPool: ManaPool;
  /** Mana that can only be spent on Equipment spells and equip abilities. */
  equipmentMana: ManaPool;
  /** Mana that can only be spent to cast noncreature spells. */
  noncreatureSpellMana: ManaPool;
  /** "Spend this mana only to cast an artifact spell or activate an ability of an artifact source" (Cargo Ship). */
  artifactMana?: ManaPool;
  /** The first time this player created tokens this turn: which spell or ability step did it (Moonlit Meditation). */
  firstTokens?: { turn: number; key: string };
  /** Moonlit Meditation's "you may instead create that many tokens that are copies of enchanted permanent", answered for `turn`: the Aura chosen, or null for the tokens as usual. */
  firstTokensChoice?: { turn: number; aura: InstanceId | null };
  /** Other restricted mana, by what it can pay for. */
  restrictedMana?: Partial<Record<ManaRestriction, ManaPool>>;
  landsPlayedThisTurn: number;
  /** "You may play an additional land this turn": how many more, and which turn. */
  extraLandDrops?: { turn: number; count: number };
  eliminated: boolean;
  /** This player chooses the order of their simultaneous triggers (players; bots keep the order found). */
  ordersTriggers?: boolean;
  drewFromEmptyLibrary: boolean;
  /** Combat damage dealt to this player this turn. Reset as each turn begins. */
  combatDamageThisTurn?: number;
  /** Life lost this turn ("if a player lost 4 or more life this turn"). Reset as each turn begins. */
  lifeLostThisTurn?: number;
  /** The next creature spell this player casts on `turn` enters with `amount` additional +1/+1 counters. */
  nextCreatureCounters?: { turn: number; amount: number; /** The permanent whose delayed trigger it is (Yuna). */ source?: InstanceId };
  /** Solar Array: the next artifact spell this player casts this turn gains sunburst. */
  nextArtifactSunburstTurn?: number;
  /** The last turn this player cast a spell for its warp cost (void). */
  warpedSpellTurn?: number;
  /** The last turn this player sacrificed a nontoken permanent (Evendo Brushrazer). */
  sacrificedNontokenTurn?: number;
  /** The last turn this player put a counter on a creature. */
  counterOnCreatureTurn?: number;
  /** Life gained this turn. Reset as each turn begins. */
  lifeGainedThisTurn?: number;
  /** The last turn a card left this player's graveyard. */
  cardLeftGraveyardTurn?: number;
  /** How many cards left this player's graveyard on `turn` (Bonecache Overseer: "if three or more cards left your graveyard this turn"). */
  cardsLeftGraveyard?: { turn: number; count: number };
  /** The last turn this player sacrificed a Food (Bonecache Overseer: "or if you've sacrificed a Food this turn"). */
  sacrificedFoodTurn?: number;
  /** Osteomancer Adept: on this turn the player may cast creature spells from their graveyard by foraging in addition to their other costs. */
  forageCastTurn?: number;
  /** How many of this player's end steps have begun ("until your next end step"). */
  endStepsBegun?: number;
  /** How many turns this player has begun (Starting Town: "your first, second, or third turn of the game"). */
  turnsTaken?: number;
  /** Turns this player will skip (rule 500.11): their next turns are skipped while this is above 0. */
  skipTurns?: number;
  /** The turn this player can't lose the game, and damage can't reduce their life below 1 (Angel's Grace). */
  cantLoseTurn?: number;
  /** "The 'legend rule' doesn't apply to permanents you control this turn": the turn it's off (Hall of Echoes). */
  legendRuleOffTurn?: number;
  /** "The next spell you cast this turn can't be countered": the turn (Theorist's Proxy). */
  nextSpellUncounterableTurn?: number;
  /** The last turn this player was dealt noncombat damage. */
  noncombatDamageTurn?: number;
  /** The turn before that this player was dealt noncombat damage ("was dealt noncombat damage last turn"). */
  noncombatDamagePreviousTurn?: number;
  /** "Until end of turn, whenever you tap a Mountain for mana, add an additional {R}" (Molten Tide). */
  extraMana?: { turn: number; subtype: string; mana: ManaType }[];
  /** Cards put into this player's graveyard from their library this turn. */
  libraryToGraveyard?: { turn: number; count: number };
  /** The last turn this player scried or surveilled. */
  scriedOrSurveiledTurn?: number;
  /** Cards this player discarded this turn (Jiang Yanggu, Alone). */
  discardedThisTurn?: { turn: number; count: number };
  /** Jace's Machinations: this turn, loyalty abilities of this player's Jaces can be activated any time they could cast an instant. */
  jaceLoyaltyAnyTimeTurn?: number;
  /** The last turn this player activated a loyalty ability. */
  loyaltyActivatedTurn?: number;
  /** The turn a permanent last left the battlefield under this player's control (revolt). */
  permanentLeftTurn?: number;
  /** The last turn an artifact entered the battlefield under this player's control (Mechan Shieldmate). */
  artifactEnteredTurn?: number;
  /**
   * The subtypes of permanents that entered the battlefield under this player's control during turn `turn`, as each
   * entered (Lilypad Village: "if a Bird, Frog, Otter, or Rat entered the battlefield under your control this turn").
   * `everyCreatureType`: a changeling entered, so every creature type did.
   */
  enteredSubtypes?: { turn: number; subtypes: string[]; everyCreatureType?: boolean };
  /** The last turn this player attacked with a Spacecraft (Thaumaton Torpedo). */
  spacecraftAttackedTurn?: number;
  /** How many lands entered the battlefield under this player's control during turn `landsEnteredTurn`. */
  landsEntered?: number;
  landsEnteredTurn?: number;
  /** How many creatures entered the battlefield under this player's control during turn `creaturesEnteredTurn` (Waterspout Warden). */
  creaturesEntered?: number;
  creaturesEnteredTurn?: number;
  /** The turn this player's first coin flip came up heads by Edgar's Two-Headed Coin. */
  coinHeadsTurn?: number;
  /** Noncreature spells this player cast this turn. Reset as each turn begins. */
  noncreatureSpellsThisTurn?: number;
  /** Instant and sorcery spells this player has cast this turn. */
  instantOrSorcerySpellsThisTurn?: number;
  /** Spells with {X} in their mana costs cast this turn ("your first spell with {X} each turn"). */
  xSpellsThisTurn?: number;
  /** Mana that isn't lost as steps and phases end this turn (Rousing Refrain): at most this much of each type is kept. */
  keptMana?: { turn: number; pool: Partial<Record<ManaType, number>> };
  /** The greatest mana value among instant and sorcery spells cast this turn (Rootha, Mastering the Moment). */
  greatestInstantOrSorceryManaValueThisTurn?: number;
  /** Alchemist's Refuge: this turn, the player may cast spells as though they had flash. */
  flashTurn?: number;
  /** Channel (Yavimaya Bloomsage): this turn, any time they could activate a mana ability, they may pay 1 life for {C}. */
  lifeManaTurn?: number;
  /** Arcane Lighthouse: the turn this player's opponents' creatures lose hexproof and shroud. */
  lighthouseTurn?: number;
  /** Ascend (rule 702.131): the city's blessing, kept for the rest of the game. */
  cityBlessing?: boolean;
  /** Wisdom of Ages: no maximum hand size for the rest of the game. */
  noMaxHandSize?: boolean;
  /** Intermediate Chirography: the turn a modified creature died under this player's control. */
  modifiedCreatureDiedTurn?: number;
  /** Inkshield: this turn, combat damage to this player is prevented, and each 1 prevented makes this token for them. */
  inkshield?: { turn: number; token: CardDefId };
  /** Opal Palace's mana still in the pool this step, by type. */
  opalMana?: Partial<Record<ManaType, number>>;
  /** Paradigm: the exiled cards (one per name) whose copies this player may cast at the beginning of each of their first main phases. */
  paradigms?: InstanceId[];
  /** Summon: Brynhildr: "when you next cast a creature spell this turn, it gains haste until end of turn" (the turn). */
  nextCreatureHasteTurn?: number;
  /** Legendary creature spells cast this turn (Serah Farron's discount). */
  legendaryCreatureSpellsThisTurn?: number;
  /** Nonartifact spells this player has cast this turn (Ethersworn Canonist). */
  nonartifactSpellsThisTurn?: number;
  /** Spells this player cast this turn. Reset as each turn begins. */
  spellsCastThisTurn?: number;
  /** The spells this player cast this turn, in order, with their card types and subtypes as they were cast (Alania). Reset as each turn begins. */
  spellKindsThisTurn?: { card: InstanceId; types: CardType[]; subtypes: string[] }[];
  /** Expend: the total mana this player spent to cast spells this turn (not abilities). Reset as each turn begins. */
  manaSpentOnSpellsThisTurn?: number;
  /** The colors of the spells this player cast this turn (Veil of Summer). Reset as each turn begins. */
  colorsCastThisTurn?: Color[];
  /** Veil of Summer: on this turn, spells this player controls can't be countered. */
  spellsUncounterableTurn?: number;
  /** Veil of Summer: on this turn, this player and these permanents have hexproof from these colors. */
  hexproofFromColors?: { turn: number; colors: Color[]; cards: InstanceId[] };
  /** Dawn's Truce: the turn this player has hexproof ("You ... gain hexproof until end of turn"). */
  hexproofTurn?: number;
  /** Deflecting Palm: this turn, the next damage each of these sources would deal to this player is prevented, and the shield's card deals that much to the source's controller. */
  deflections?: { turn: number; source: InstanceId; by: InstanceId }[];
  /** An effect said this player loses the game (someone else's "you win the game"). */
  lostToEffect?: boolean;
  /** "Until your next turn, creatures can't attack you unless their controller pays {N} for each" (Summon: Yojimbo). Ends as this player's next turn begins. */
  attackTaxes?: number[];
  /** Poison counters (rule 122.1f): ten or more and this player loses (704.5c). */
  poison?: number;
  /** "Prevent all damage that would be dealt to creatures you control this turn": the turn it applies to. */
  preventCreatureDamageTurn?: number;
  /** "Prevent all damage that would be dealt to you this turn": the turn it applies to. */
  preventDamageTurn?: number;
  /** Can't cast spells during this turn (Silence). */
  cantCastTurn?: number;
  /** Teferi's Reproach: protection from everything and a life total that can't change, until this player's next turn. */
  shielded?: boolean;
  /** Stagger: until `by`'s next turn, damage to this player and their permanents is doubled. */
  staggeredBy?: PlayerId[];
  /** "Can't cast noncreature spells this turn" (Ranger-Captain of Eos). */
  cantCastNoncreatureTurn?: number;
  /** Cards drawn this turn. Reset as each turn begins. */
  cardsDrawnThisTurn?: number;
  conceded: boolean;
  /** Phased-out permanents this player owns (they're `zone: 'battlefield'` with `phasedOut`). */
  phasedOut?: InstanceId[];
}

/** Steps and phases in turn order. */
export const STEPS = [
  'untap',
  'upkeep',
  'draw',
  'main1',
  'beginCombat',
  'declareAttackers',
  'declareBlockers',
  'combatDamage',
  'endCombat',
  'main2',
  'end',
  'cleanup',
] as const;
export type Step = (typeof STEPS)[number];

/** `none`: an "up to one target" that was left out. */
export type Target = { kind: 'player'; player: PlayerId } | { kind: 'card'; card: InstanceId } | { kind: 'ability'; ability: string } | { kind: 'none' };

export interface SpellItem {
  /** "The next spell you cast this turn can't be countered" (Theorist's Proxy). */
  uncounterable?: boolean;
  /** This cast actually used flashback, rather than another permission on a card with flashback. */
  flashback?: boolean;
  adventure?: boolean;
  id: string;
  kind: 'spell';
  card: InstanceId;
  controller: PlayerId;
  /** Card-object identities when a spell chose its targets. */
  targetObjects?: (number | null)[];
  /**
   * "Divided as you choose among any number of targets" (Magma Opus, Grove's Bounty; rule 601.2d): how much each
   * target slot gets, announced with the targets (0 for slots outside the division).
   */
  division?: number[];
  /** entersRemovingCounters: the +1/+1 counters it enters with, once the counters are removed. */
  entryCounters?: number;
  /** "That creature enters with N additional +1/+1 counters on it" (Wildgrowth Archaic), from SpellEntersWithCounters. */
  extraEntryCounters?: number;
  /**
   * entersAsCopy: the creature chosen to copy as it resolves (null: none). `copy` is the copy effect, fixed as it's
   * chosen (rule 707.5), so an Altered Ego that copies Mycoloth and then devours the Mycoloth it copied stays a copy.
   */
  entryCopy?: { card: InstanceId; object: number; copy?: BattlefieldCopy } | null;
  /** One target per effect that requires a choice, in effect order. */
  targets: Target[];
  /** For modal spells, the chosen mode. */
  mode?: number;
  /** For "choose two" / "choose one or more" spells, the chosen modes in printed order. */
  modes?: number[];
  /** Cast for its alternative cost (which may replace its effects). */
  alternative?: boolean;
  /** Where it was cast from. Flashback spells are exiled afterwards. */
  castFrom: 'hand' | 'graveyard' | 'exile' | 'command' | 'library';
  /** Spells every player had cast this turn before this one, counted as it's cast (storm). */
  spellsCastBefore?: number;
  /** Total mana spent to cast it. */
  manaSpent: number;
  /** Lifestream's Blessing: the greatest power among your creatures as it was cast. */
  greatestPowerAsCast?: number;
  /** Close Encounter: the creature or exiled card chosen as its additional cost, and its power as the spell was cast. */
  chosenForCost?: { card: InstanceId; power: number };
  /** Converge: how many colors of mana were spent to cast it. */
  colorsSpent?: number;
  /** Sunburst granted as it was cast (Lux Artillery, Solar Array). */
  sunburst?: boolean;
  /** Cast with Noctis's permission: the artifact enters with a finality counter. */
  finalityOnEnter?: true;
  /** Cast with Strago and Relm's permission: as a creature it gains haste and is sacrificed at the next end step. */
  sacrificeAtEndStep?: true;
  /** The value chosen for {X}. */
  x?: number;
  /** The creatures that convoked it, and their card objects then (Lethal Scheme's "each creature that convoked this spell"). */
  convoked?: InstanceId[];
  convokedObjects?: number[];
  /** Casualty (rule 702.153a): a creature was sacrificed for its casualty cost as it was cast ("When you cast this spell, if a casualty cost was paid for it, copy it"). */
  casualtyPaid?: boolean;
  /** How many times its kicker or multikicker was paid. */
  kicks?: number;
  /** Its offspring cost was paid (rule 702.175a); a copy of the spell has it paid too (rule 707.10). */
  offspringPaid?: boolean;
  /** Gift: the opponent it was promised to as it was cast (rule 702.174); a copy keeps the promise (rule 707.10). */
  gift?: PlayerId;
  /** Exiled instead of going to the graveyard (cast with a permission that says so). */
  exileAfter?: boolean;
  /** Quintorius Loremaster: on resolving, the card goes on the bottom of its owner's library instead of into a graveyard. */
  bottomAfter?: boolean;
  /** Rousing Refrain: "Exile [this] with three time counters on it" as it resolves (suspended, as it has suspend). */
  suspendOnResolve?: number;
  /** Cast with Serra Paragon: the permanent it becomes has Paragon's rider (`paragonRider`). */
  paragonRider?: boolean;
  /** A copy of the card was cast (Uldaros Theorix): a permanent becomes a token, and the card returns to exile. */
  asTokenCopy?: boolean;
  /** The permanent enters tapped (Edgar). */
  entersTapped?: boolean;
}

/** A triggered or activated ability on the stack. The source card stays where it is. */
export interface AbilityItem {
  /** The power and mana value of the permanent sacrificed to pay the cost, as it last was (Susur Secundi). */
  sacrificedPower?: number;
  sacrificedManaValue?: number;
  /** The X paid for an activated ability ({X} in its cost, or the cards discarded for "discard X cards"). */
  x?: number;
  targetObjects?: (number | null)[];
  /** Fury's "4 damage divided as you choose among any number of target creatures" (rule 603.3d): see SpellItem.division. */
  division?: number[];
  /** Activated abilities remain independent of subsequent source copies. */
  activatedSpec?: ActivatedSpec;
  /** Cost-exiled objects; later zone changes cannot substitute a new object. */
  exiledAsCost?: { card: InstanceId; object: number }[];
  /** Rule triggers have no physical source; source is the @monarch designation key. */
  rule?: 'monarch';
  subjectObject?: number;
  /** Captured granted or expanded trigger; immutable after queueing. */
  spec?: TriggerSpec;
  /** Last known counter kinds when this ability's source object left. */
  lastSourceCounterKinds?: number;
  /** Gift: the opponent its source's gift was promised to, kept if the source left the battlefield first. */
  lastSourceGiftTo?: PlayerId;
  /** Myriad: the source's copiable values as it last existed on the battlefield (rule 608.2h), for the token copies if it has left. */
  lastSourceCopy?: SourceCopy;
  sourceObject?: number;
  subjectController?: PlayerId;
  modes?: number[];
  id: string;
  kind: 'ability';
  source: InstanceId;
  /** Triggered abilities index `triggers`; activated ones index `activatedAbilities(def)`. */
  from: 'trigger' | 'activated';
  ability: number;
  /** Where the source was when it triggered or was activated; "this card" effects need it still there. */
  sourceZone: ZoneName;
  controller: PlayerId;
  targets: Target[];
  /** Attack triggers: the player being attacked. */
  defender?: PlayerId;
  /** Triggered abilities: the object the trigger event happened to. */
  /** A "one or more" trigger: every object the batched events happened to. */
  subjects?: InstanceId[];
  subject?: InstanceId;
  /** Ward: the spell or ability that targeted the source. */
  targetedBy?: { kind: 'spell'; card: InstanceId } | { kind: 'ability'; item: string };
  /** AbilityActivated triggers: the activated ability on the stack (Unbound Flourishing copies it). */
  subjectAbility?: string;
  /** Damage triggers: how much damage was dealt; SpellCast triggers: the mana spent on the spell. */
  amount?: number;
  /** "Choose one at random": which of `randomModes` came up. */
  mode?: number;
  /** The controller's answer to "you may" or an optional cost, once given. */
  accepted?: boolean;
}

export type StackItem = SpellItem | AbilityItem;

/** A triggered ability waiting to be put on the stack. */
/**
 * One instance of ward (rule 702.21): what an opponent whose spell or ability targets the permanent pays to keep it
 * from being countered. Ward {N}: `generic`; "Ward—Pay N life": `life`; Raubahn's "Ward—Pay life equal to Raubahn's
 * power": `lifeEqualsPower`; Alpharael's "Ward—Discard a card at random": `discardRandom`.
 */
export interface WardCost {
  generic?: number;
  life?: number;
  lifeEqualsPower?: boolean;
  discardRandom?: boolean;
}

/** A permanent's copiable values and look, kept as it left the battlefield (last known information, rule 608.2h). */
export interface SourceCopy {
  definition: CardDefinition;
  defId: CardDefId;
  artDefId: CardDefId;
  printing?: CardDefinition['printing'];
}

export interface QueuedTrigger {
  /** From an emblem (a permanent delayed trigger). */
  emblem?: boolean;
  /** Rule triggers have no physical source; source is the @monarch designation key. */
  rule?: 'monarch';
  subjectObject?: number;
  /** Captured granted or expanded trigger; immutable after queueing. */
  spec?: TriggerSpec;
  /** Last known counter kinds when this ability's source object left. */
  lastSourceCounterKinds?: number;
  /** Gift: the opponent its source's gift was promised to, kept if the source left the battlefield first. */
  lastSourceGiftTo?: PlayerId;
  /** Myriad: the source's copiable values as it last existed on the battlefield (rule 608.2h), for the token copies if it has left. */
  lastSourceCopy?: SourceCopy;
  sourceObject?: number;
  subjectController?: PlayerId;
  modes?: number[];
  source: InstanceId;
  ability: number;
  controller: PlayerId;
  sourceZone: ZoneName;
  defender?: PlayerId;
  /** The object the trigger event happened to (the creature that entered, attacked, died...). */
  /** A "one or more" trigger: every object the batched events happened to. */
  subjects?: InstanceId[];
  subject?: InstanceId;
  /** Ward: the spell or ability that targeted the source. */
  targetedBy?: { kind: 'spell'; card: InstanceId } | { kind: 'ability'; item: string };
  /** AbilityActivated triggers: the activated ability on the stack (Unbound Flourishing copies it). */
  subjectAbility?: string;
  /** Damage triggers: how much damage was dealt. */
  amount?: number;
  /** "Choose one at random": which of `randomModes` came up. */
  mode?: number;
  /** Its controller has put it in order with their other simultaneous triggers (rule 603.3b). */
  ordered?: boolean;
}

/** An "until end of turn" effect on one object (rule 611.2). */
export interface TemporaryEffect {
  trigger?: TriggerSpec;
  basePowerToughness?: [number, number];
  timestamp?: number;
  source: InstanceId;
  affected: InstanceId;
  power?: number;
  toughness?: number;
  keywords?: Keyword[];
  flags?: TemporaryFlag[];
  /** Lasts until this player's next turn begins instead of until cleanup ("until your next turn"). */
  untilNextTurnOf?: PlayerId;
  /** Lasts for as long as this player controls the source instead of until end of turn. */
  whileControlledBy?: PlayerId;
  /**
   * No duration: lasts for as long as the object stays on the battlefield. Choreographed Sparks: "The copy gains haste
   * and 'At the beginning of the end step, sacrifice this token.'" (an effect, not copiable values; rule 400.7a).
   */
  indefinite?: boolean;
}

/** A spell or ability partway through resolving, waiting on a choice (surveil). */
export interface Resolving {
  /** The permanents this resolution has phased out ("any number of target permanents phase out" resolves target by target). */
  phasedOut?: InstanceId[];
  /** Copies (stack item ids) still to be asked about new targets. */
  copyTargetQueue?: string[];
  /** Demonstrate, while its controller chooses the opponent who also copies: the spell (its stack item) and your copies. */
  demonstrate?: { original: string; copies: string[]; copyHasteSacrifice?: boolean };
  /** Memories Returning: the revealed cards still to place, and how many have been placed. */
  memories?: { pool: InstanceId[]; step: number; opponent: PlayerId };
  /** Objects returned earlier during this resolution, for linked attachments. */
  returnedObjects?: Record<InstanceId, number>;
  /** The non-target defending-player choice for entering attacking. */
  attackingDefender?: PlayerId;
  /** A GainControl of this ability changed a permanent's controller. */
  controlChanged?: boolean;
  /**
   * Myriad (rule 702.116a): the creature the tokens copy (and which object it was), the opponents still to ask about,
   * and what each token attacks so far. The tokens are created together once every opponent has been asked.
   */
  myriad?: { creature: InstanceId; object: number; opponents: PlayerId[]; chosen: { defender: PlayerId; planeswalker?: InstanceId }[] };
  /** PutFromHand with enchantmentsEnterAttacking: the player a chosen enchantment card attacks. */
  putAttackingDefender?: PlayerId;
  /** PutFromHand with entersTapped: the chosen cards enter tapped. */
  putTapped?: boolean;
  /** PutFromHand for Terminal Velocity. */
  putTerminal?: boolean;
  /** DiscardOrSacrifice: land cards put into a graveyard so far. */
  landsToGraveyard?: number;
  /** Counter distribution is chosen one counter at a time, then applied in a batch per recipient. */
  distribution?: { source: InstanceId; remaining: number; assigned: Record<InstanceId, number>; damage?: true };
  item: StackItem;
  /** Index of the next effect to apply. */
  next: number;
  /** How many chosen targets the effects so far used. */
  chosenUsed: number;
  previousTarget?: Target;
  /** The previous target's power when it was chosen, for "life equal to its power" after it's gone. */
  previousTargetPower?: number;
  /** Permanents destroyed so far by this spell or ability ("for each permanent destroyed this way"). */
  destroyedCount?: number;
  /** Permanents exiled from the battlefield by this resolution's Exile effects (Sunfall). */
  exiledCount?: number;
  /** Permanents exiled from the battlefield earlier in this resolution (Vindictive Triumph returns "it"). */
  exiledCards?: InstanceId[];
  /** The cards destroyed so far by this spell or ability. */
  destroyedCards?: InstanceId[];
  createdTokens: InstanceId[];
  /** Cards still to look at for the current surveil or scry. */
  surveilQueue: InstanceId[];
  /** The cards being looked at are for a scry (bottom of the library) rather than a surveil (graveyard). */
  scrying?: boolean;
  /** Card choices still to make, in order (discard, sacrifice). */
  choiceQueue?: CardChoice[];
  /** The result of the last die rolled by this spell or ability. */
  dieRoll?: number;
  /** The last coin flip of this spell or ability was won. */
  wonFlip?: boolean;
  /** Coins that came up heads in this resolution. */
  coinHeads?: number;
  /** A permanent was sacrificed by an earlier effect of this spell ("If you do"). */
  sacrificedAny?: boolean;
  /** AddCounters put at least one counter (Auron's "When you do"). */
  countersPut?: boolean;
  /** Players who sacrificed something to this spell or ability ("if you sacrificed a creature this way"). */
  sacrificedBy?: PlayerId[];
  /** The permanents sacrificed during this resolution (Deadly Brew: "another permanent card"). */
  sacrificedCards?: InstanceId[];
  /**
   * "Each player sacrifices a creature" (or discards, or puts a card onto the battlefield): the choices made so far,
   * done all at once when the last player of that effect has chosen (rule 101.4). `objects`: each card's zoneChanges.
   */
  heldChoices?: { choice: CardChoice; cards: InstanceId[]; objects: number[] }[];
  /** Nonland cards each player discarded to this spell or ability (Garruk, Veiled Butcher). */
  nonlandDiscarded?: Record<PlayerId, number>;
  /** Life players lost to this spell or ability's effects so far. */
  lifeLostThisWay?: number;
  drawnThisWay?: number;
  /** Cards discarded to this spell or ability so far. */
  discardedThisWay?: number;
  /** The cards discarded to this spell or ability so far (Mind Roots). */
  discardedCards?: InstanceId[];
  /** EachPlayerExilesFromGraveyard: nonland cards exiled so far. */
  nonlandExiledThisWay?: number;
  /** Cards exiled from a graveyard by this spell or ability's choices so far. */
  exiledFromGraveyardThisWay?: number;
  /** The mana spent to cast the spells this spell or ability countered (Mana Sculpt). */
  counteredManaSpent?: number;
  /** Vote: the votes cast so far, and who votes next. */
  votes?: Record<string, number>;
  voteQueue?: PlayerId[];
  /** Mill: the total mana value of the cards milled so far. */
  milledManaValue?: number;
  /** Mill: how many cards were milled so far ("When you do": Wick's Patrol). */
  milledCount?: number;
  /** LoseLifeUnlessSacrificeOrDiscard repeated (Rottenmouth Viper): the punisher choices still to make, in order. */
  punisherQueue?: { player: PlayerId; life: number }[];
  /** Dance with Calamity: the cards exiled so far and their total mana value. */
  exiledAsChosen?: { cards: InstanceId[]; total: number; limit: number };
  /** Abstract Performance: the face-down and face-up piles, then the one not chosen. */
  piles?: { down: InstanceId[]; up: InstanceId[]; other?: InstanceId[] };
  /** Fact or Fiction: the revealed cards, while its controller chooses the opponent who separates them. */
  separating?: InstanceId[];
  /** Plargg and Nassari: the cards exiled, and how many spells may be cast from among the rest. */
  denyPool?: { cards: InstanceId[]; spells: number };
  /** Animist's Awakening: the lands put onto the battlefield this way. */
  landsPutThisWay?: InstanceId[];
  /** The library cards revealed so far while this resolves: one put into a hand later in the resolution stays known there. */
  revealed?: InstanceId[];
  /** ExileToCastCopyWithBudget: the budget this resolution's copies share. */
  castBudget?: string;
  /** The mana value of the card RevealUntil found. */
  revealedManaValue?: number;
  /** The creature type chosen as this resolves (ChooseCreatureType). */
  chosenCreatureType?: string;
  /** The card type chosen as this resolves (ChooseCardType). */
  chosenCardType?: CardType;
  /** The keyword chosen as this resolves (ChooseKeyword). */
  chosenKeyword?: string;
  /** Enlightened Confidant: a surveiled card with at most this mana value goes to your hand instead of the graveyard. */
  surveilReturnAtMost?: number;
  surveilReturnIf?: ObjectFilter;
  /** Excess damage dealt by a DealDamage with `recordExcess`. */
  excessDamage?: number;
  /** Who controlled the permanent this ability last put into a library ("that creature's controller": Proteus Staff). */
  movedPermanentController?: PlayerId;
  /** Whether the triggering creature had less power than the source, checked once as it starts resolving (Shelinda). */
  subjectWasWeaker?: boolean;
  /** What each player chose in the last choosing effect. */
  chosen?: { player: PlayerId; cards: InstanceId[] }[];
  /** The permanents this resolution's Proliferate put counters on (Ripples of Potential). */
  proliferated?: InstanceId[];
  /** Mana value of all cards chosen in the last choosing effect, measured as they were chosen. */
  chosenManaValue?: number;
  /** Whether the cards chosen in the last choosing effect included a creature / a noncreature card. */
  chosenTypes?: { creature: boolean; noncreature: boolean };
  /** Cards exiled by ExileTopCardToPlay in this resolution, waiting for AllowPlayExiledThisWay. */
  exiledToPlay?: InstanceId[];
  /** Cards ExileTopCardToPlay exiled from your library in this resolution, each as the object it became in exile (for `keepExiledToPlay`). */
  exiledTopToPlay?: { card: InstanceId; object: number }[];
  /** Subtypes of the cards chosen so far ("if you put a Town card into your hand this way"). */
  chosenSubtypes?: string[];
  /**
   * Connive (rule 701.50): the permanents still to connive, one at a time, with their card objects and who controls
   * them (as they last were on the battlefield, if they've left: they still connive, without the counter).
   */
  conniving?: { card: InstanceId; object: number; controller: PlayerId }[];
}

/** One player's card choice during resolution or cleanup. */
export interface CardChoice {
  /**
   * One of several players' choices for the same "each player" effect (the effect's number): its action waits
   * until they've all chosen, then they're all done at once (rule 101.4; Resolving.heldChoices).
   */
  /** discard: the permanent conniving (rule 701.50a): a nonland card discarded puts a +1/+1 counter on it, if it's still that object on the battlefield. */
  conniver?: { card: InstanceId; object: number };
  /** discard: paying a cost (a triggered ability's "pay ... and discard a card"), not an effect, so Library of Leng doesn't apply. */
  asCost?: boolean;
  together?: number;
  /** addCounters: a named counter instead of +1/+1. */
  counter?: CounterKind;
  /** Counter-distribution progress for the board. */
  /** divideDamage: +1/+1 counters are divided, not damage (Grove's Bounty). */
  divideCounters?: boolean;
  counterCount?: number;
  /** addCounters: the chosen permanent becomes the previous target, for "It gains ..." after it (Season of Gathering). */
  markPrevious?: boolean;
  player: PlayerId;
  /** What happens to the chosen cards: discarded, sacrificed, kept (and the other candidates sacrificed), or put onto the battlefield. */
  purpose: 'auraHost' | 'playOneExiled' | 'battlefieldElseHand' | 'devourOnEntry' | 'tap' | 'search' | 'digLands' | 'removeCountersOnEntry' | 'attachToSource' | 'attachOneOf' | 'hideaway' | 'copyOnEntry' | 'fateBottom' | 'handSize' | 'discard' | 'sacrifice' | 'keep' | 'battlefield' | 'destroy' | 'hand' | 'reanimate' | 'keepVow' | 'library' | 'offerDraw' | 'payHalfLife' | 'payToAvoidCounter' | 'handToTop' | 'distributeCounter' | 'divideDamage' | 'addCounters' | 'lookTop' | 'exileFromGraveyard' | 'castFree' | 'removeLore' | 'memories' | 'castOrTreasure' | 'counterUpTo' | 'attachToTarget' | 'bounce' | 'link' | 'counter' | 'attachSource' | 'mayDraw' | 'mark' | 'dredge' | 'discardOrSacrifice' | 'separatePiles' | 'choosePile' | 'manifestDread' | 'exiledToGraveyard' | 'amass' | 'giveToOpponent' | 'wheel' | 'revealOutside' | 'pickOutside' | 'wardDiscard' | 'wardSacrifice' | 'shuffleIntoLibrary' | 'copyCard' | 'iterateHand' | 'iterateBottom' | 'tokenModel' | 'castOneFree' | 'denyCast' | 'exile' | 'graveyardInstead' | 'drawnThisTurn' | 'payLifeToKeep' | 'topOrder' | 'damageSource' | 'bottomOrder' | 'copyToken' | 'proliferate' | 'conniveOrder' | 'exileNamedToSearch' | /** Forage (rule 701.61): one Food you control or three cards from your graveyard. */ 'forage';
  /** The cards to choose from. */
  cards: InstanceId[];
  min: number;
  max: number;
  /** All of `cards` or none (discarding a whole hand). */
  allOrNothing?: boolean;
  /** None, or exactly `max` of them ("you may tap three untapped creatures you control": Aziza). */
  noneOrMax?: boolean;
  /** search: the found cards go into your hand, then you may put any of them into your graveyard instead (Dina's Guidance). */
  orGraveyard?: boolean;
  /** choosePile: the two piles (chosen with any card of the pile you take; nothing takes an empty pile). */
  piles?: [InstanceId[], InstanceId[]];
  /** separatePiles / choosePile: who cast the spell (they take a pile). */
  pileOwner?: PlayerId;
  /** giveToOpponent: the opponent who gains control of the chosen permanent, then the opponents still to get one. */
  recipient?: PlayerId;
  laterRecipients?: PlayerId[];
  /** amass: how many +1/+1 counters the chosen Army gets (or `amassCounter` counters: empower's loyalty), and the creature type it also becomes. */
  amassCounters?: number;
  amassCounter?: CounterKind;
  /** payToAvoidCounter: if they don't pay, their creatures can't attack this subtype of planeswalkers `protectFor` controls this turn. */
  protectSubtype?: string;
  protectFor?: PlayerId;
  /** wardDiscard, wardSacrifice and payToAvoidCounter for ward: the spell or ability countered unless its controller pays. */
  wardTarget?: { kind: 'spell'; card: InstanceId } | { kind: 'ability'; item: string };
  /** payToAvoidCounter for ward: life to pay ("Ward—Pay 3 life"), or a card to discard at random ("Ward—Discard a card at random"). */
  payLife?: number;
  discardRandom?: boolean;
  /** library: if its owner puts it on top, the spell deals this much damage to them (Clash of Elements). */
  damageIfTop?: number;
  /** discard: exile the card instead; the chooser may cast it while they have threshold (Null Summoner). */
  exileToCastWithThreshold?: boolean;
  /** discard: exile the card instead (Cruelclaw's Heist); `castWhileExiled`: the chooser may cast it while it stays exiled. */
  exileChosen?: boolean;
  castWhileExiled?: boolean;
  /** handToTop: on the bottom instead. */
  toBottom?: boolean;
  amassType?: string;
  /** exiledToGraveyard: the tokens to create for a land card and for any other card. */
  landToken?: CardDefId;
  nonlandToken?: CardDefId;
  /** 'discard': exile the cards instead; their owner may play them at a tax (Lightstall Inquisitor). */
  exileToPlayTaxed?: boolean;
  /** discard: the chosen cards are exiled, not discarded ("target opponent exiles a card from their hand": Ruthless Negotiation). */
  exileInstead?: boolean;
  /** exileFromGraveyard: the chosen card's owner may play it this turn, or only cast it with `castOnly`
   * (Conspiracy Theorist: "you may exile one of them from your graveyard. If you do, you may cast it this turn"). */
  exileToPlayThisTurn?: { castOnly?: boolean };
  /** discard: `max` cards, or just one card matching this instead (Thirst for Knowledge). */
  orOneMatching?: ObjectFilter;
  /** lookTop: where chosen cards go; every card looked at, the rest going on the bottom in a random order. */
  lookTo?: 'hand' | 'battlefield' | 'landsToBattlefield' | 'exile';
  /** lookTop with `lookTo: 'exile'`: with this many or more exiled, one spell among them may be cast free (Portent of Calamity). */
  castOneFreeIfExiledAtLeast?: number;
  /** castOneFree: the exiled cards whose rest go to the hand (Portent of Calamity); otherwise the pile (Abstract Performance). */
  castPool?: InstanceId[];
  /** lookTop: Equipment put onto the battlefield trigger "you may attach one of them to" a creature you control matching this (Gilgamesh). */
  attachOneTo?: ObjectFilter;
  /** lookTop onto the battlefield: tapped, or tapped and attacking `attackDefender` with indestructible until end of turn. */
  lookTapped?: boolean;
  lookAttacking?: boolean;
  attackDefender?: PlayerId;
  /** lookTop: the cards not chosen stay on top of the library. */
  restOnTop?: boolean;
  /** search into your hand: then you may put the found card onto the battlefield tapped (Scholar of New Horizons, when behind on lands). */
  orBattlefieldTapped?: boolean;
  /** graveyardInstead for a card on top of the library (Explore: "you may put it into your graveyard"). */
  fromLibraryTop?: boolean;
  /** proliferate: rounds left, this one included ("proliferate twice"). */
  proliferateRounds?: number;
  /** battlefield: the chosen cards enter tapped. */
  enterTapped?: boolean;
  /** exile: the chosen card is exiled face up and linked to this source (Summon: Esper Valigarmanda's chapter I). */
  exileLinkedTo?: { source: InstanceId; sourceObject: number };
  /** lookTop and hand: "the rest on the bottom of your library in any order": the player orders them (a 'bottomOrder' choice). */
  restAnyOrder?: boolean;
  /** lookTop: an Equipment put onto the battlefield may be attached to a creature you control (Armored Skyhunter). */
  attachEquipment?: boolean;
  /** hand: the cards not chosen go into the graveyard instead of on the bottom of the library. */
  restToGraveyard?: boolean;
  /** At most one card of each of these types (Tragic Arrogance). */
  /** payToAvoidCounter: how much generic mana to pay, and whether the spell is exiled if not paid. */
  payGeneric?: number;
  exileIfCountered?: boolean;
  /** payToAvoidCounter: if they pay, `tokenFor` creates this token (Divert Disaster). */
  tokenIfPaid?: CardDefId;
  tokenFor?: PlayerId;
  /** attachToTarget: the creature the chosen Equipment is attached to, and whether it comes off at the next end step. */
  attachHost?: InstanceId;
  /** attachOneOf: the creatures you control the chosen Equipment may be attached to (Gilgamesh's Samurai; you choose among several). */
  attachHosts?: InstanceId[];
  /** payLifeToKeep: the life paid for each card chosen (Sylvan Library: 4). */
  lifeEach?: number;
  /** auraHost: the Aura (or Equipment) that gets attached to the chosen permanent (rule 303.4f). */
  attachCard?: InstanceId;
  /** castFree: the other cards exiled with it go on the bottom of the library in a random order once the choice is made (Herald of Amity). */
  restToBottom?: InstanceId[];
  unattachAtEndStep?: boolean;
  /** The chosen cards' total mana value can't be more than this (Phoenix, Warden of Fire). */
  maxTotalManaValue?: number;
  /** 'battlefield': each card enters with this many additional +1/+1 counters (Sothera). */
  extraCounters?: number;
  /** 'battlefield': the kind of `extraCounters`, if not +1/+1 (Scavenger's Talent: "with a finality counter on it"). */
  extraCounterKind?: CounterKind;
  /** 'sacrifice': exile the chosen permanents instead, linked to this source object (Sothera). */
  exileLinked?: { source: InstanceId; sourceObject: number };
  /** payToAvoidCounter: nothing is countered; if they don't pay, this player draws `drawCount` cards instead (Rhystic Study). */
  drawFor?: PlayerId;
  drawCount?: number;
  /** search: the chosen cards must all have different names (Reach the Horizon). */
  differentNames?: boolean;
  /** search: the chosen cards must share a basic land type (Myriad Landscape). */
  shareLandType?: boolean;
  onePerType?: CardType[];
  /** copyOnEntry: the permanent spell waiting on the stack for the choice. */
  item?: string;
  /**
   * copyOnEntry, devourOnEntry and removeCountersOnEntry for a permanent put onto the battlefield while a spell or
   * ability resolves, not cast (Altered Ego, Mycoloth or Sin returned from a graveyard): the entering permanent
   * ("as this enters", rule 614.1c).
   */
  enteringCard?: { card: InstanceId; object: number };
  /** With `enteringCard`, on its last choice: its entering event, released once the choice is made (EnteredWithChoice). */
  heldEntry?: EnteringEvent;
  /** digLands: every card looked at; those still in the library afterwards go to the graveyard. */
  looked?: InstanceId[];
  /** The cards on offer (and `looked`) were revealed (Satyr Wayfinder): every player sees them while this is chosen. */
  revealed?: boolean;
  /** lookTop, search: the cards chosen are revealed as they're taken ("you may reveal a land card from among them and put
   *  it into your hand", "search your library for a creature card, reveal it"). */
  revealTaken?: boolean;
  /** lookTop: on its controller's turn, each card taken may go onto the battlefield instead of into their hand (Whiskervale Forerunner). */
  battlefieldIfYourTurn?: boolean;
  /** search: where the found cards go (hand, or the battlefield, tapped or not); the library is shuffled afterwards. */
  searchTo?: 'hand' | 'battlefield' | 'battlefieldTapped' | 'exileFaceDown' | 'top' | 'graveyard' | 'exileToCastFree';
  /** search: whose library is searched, when it isn't the searcher's (Praetor's Grasp). */
  libraryOf?: PlayerId;
}

export interface Attack {
  attacker: InstanceId;
  defender: PlayerId;
  /** The creature attacks this planeswalker (controlled by `defender`) rather than the player (rule 506.2). */
  planeswalker?: InstanceId;
}

export interface Block {
  blocker: InstanceId;
  attacker: InstanceId;
}

export interface CombatState {
  /** Being blocked persists even after every blocker leaves combat. */
  blockedAttackers?: InstanceId[];
  /** Attacked planeswalkers removed from combat (phased out, left): creatures attacking them attack nothing (rule 506.4c). */
  planeswalkersRemoved?: InstanceId[];
  /** Declared defenders remain counted after attackers leave or opponents concede. */
  declaredOpponents?: Record<PlayerId, PlayerId[]>;
  damageStep?: 'first' | 'regular';
  /** Objects with first/double strike as the first damage step began. */
  firstStrikeParticipants?: Record<InstanceId, number>;
  attacks: Attack[];
  /** In declaration order. */
  blocks: Block[];
  /**
   * Rule 510.1c: how the attacking player divided a blocked attacker's combat damage in the current damage
   * step, by attacker: `amounts` to each of `blockers`, `toDefender` (trample) to the player or planeswalker.
   */
  assigned?: Record<InstanceId, { blockers: InstanceId[]; amounts: number[]; toDefender: number }>;
  /** Defending players who still have to declare blockers, in turn order. */
  blockersPending: PlayerId[];
}

/** Whose decision the game is waiting on. */
export type Pending =
  | { kind: 'copyCreature'; player: PlayerId; source: InstanceId; target: InstanceId; sourceObject: number; targetObject: number; effect: EffectSpec }
  | { kind: 'chooseMana'; player: PlayerId; recipient: PlayerId; amount: number; options?: Color[]; /** Opal Palace's mana: tracked for the commander bonus. */ opal?: boolean; /** Each mana is chosen separately (`amount` left). */ each?: boolean }
  /** `purpose`: who decides the Fate card (default), who picks with you for Memories Returning, or Shinryu's rival. */
  | { kind: 'chooseOpponent'; player: PlayerId; opponents: PlayerId[]; purpose?: 'fate' | 'memories' | 'rival' | 'piles' | 'deny' | 'demonstrate' | 'separate' }
  /** `entered`: the creature is already on the battlefield (Winota's Human); choosing only adds it to combat. */
  | { kind: 'chooseDefender'; player: PlayerId; card: InstanceId; defenders: PlayerId[]; entered?: boolean }
  | { kind: 'chooseModes'; player: PlayerId; then: PlayerId }
  /**
   * Rule 603.3b: the player orders their triggered abilities that go on the
   * stack at the same time: the first `count` queued triggers.
   */
  | { kind: 'orderTriggers'; player: PlayerId; then: PlayerId; count: number }
  | { kind: 'priority'; player: PlayerId; passes: number }
  | { kind: 'declareAttackers'; player: PlayerId }
  | { kind: 'declareBlockers'; player: PlayerId }
  /**
   * Rule 510.1c: a creature blocked by two or more creatures (or a trampler with more than lethal damage for its
   * blockers) has its combat damage divided by its controller. `lethal`: lethal damage for each of `blockers`
   * (counting damage already marked and deathtouch). With trample (rule 702.19b), `defender` may be assigned the
   * rest once every blocker has been assigned lethal damage.
   */
  | { kind: 'assignCombatDamage'; player: PlayerId; attacker: InstanceId; amount: number; blockers: InstanceId[]; lethal: number[]; defender?: Target }
  /** Choose targets for the first queued trigger; `then` gets priority once triggers are on the stack. */
  | { kind: 'chooseTargets'; player: PlayerId; then: PlayerId }
  /** "You may choose new targets for the copy": the copy's targets, its current ones among the choices (rule 707.10c). */
  | { kind: 'chooseCopyTargets'; player: PlayerId; copy: string; source: InstanceId; /** Changing a spell's or ability's target (Return the Favor), not a copy's: a different target, when one is legal. */ change?: true }
  /** Answer "you may" (and pay any cost) for the ability on top of the stack. */
  | { kind: 'decide'; player: PlayerId; item: string }
  /** Privately look at a library card and optionally exile it face down. */
  | { kind: 'exileTop'; player: PlayerId; card: InstanceId }
  /** Surveil: keep `card` on top of your library, or put it into your graveyard. With `scry`, the bottom of the library instead. */
  | { kind: 'surveil'; player: PlayerId; card: InstanceId; scry?: boolean }
  /**
   * Legend rule (704.5j): you control two or more legendary permanents named
   * `name`; choose one of `cards` to keep. `resume` is the decision that was
   * due before, which continues afterwards.
   */
  | { kind: 'chooseLegend'; player: PlayerId; name: string; cards: InstanceId[]; resume: Pending }
  /** "As this enters, choose a color" (Crossroads Village). */
  | { kind: 'chooseColor'; player: PlayerId; card: InstanceId; resume: Pending }
  /** "As this enters, choose a card type" (Cloud Key): one of `options`. */
  | { kind: 'chooseCardType'; player: PlayerId; card: InstanceId; options: CardType[]; resume: Pending }
  /** "As this enters, choose Mardu or Jeskai". */
  | { kind: 'chooseOption'; player: PlayerId; card: InstanceId; options: string[]; resume: Pending; /** Chosen as a spell or ability resolves ("choose a creature type"). */ forResolution?: 'creatureType' | 'cardType' | 'keyword' | 'vote' | 'exileMore' | 'pile' | 'parity' | 'topOrBottom' | 'revealAgain' | 'counterKind' | 'counterChoice' | 'myriad' | 'punisher'; /** punisher (Thornplate Intimidator): the life the player loses if they choose neither to sacrifice a nonland permanent nor to discard a card. */ lifeLoss?: number; /** counterChoice (Inspirit): the counters each option puts on `onto`, in the order of the options. */ counterChoices?: { counter?: CounterKind; amount: number }[]; /** Myriad: the opponent this choice is for, and the planeswalkers they control; the options are "No token", "Attack the player", then one for each planeswalker in this order. */ myriad?: { opponent: PlayerId; planeswalkers: InstanceId[] }; /** topOrBottom: the card that goes there; counterKind: the permanent the counter comes from. */ moving?: InstanceId; /** counterKind: the permanent the counter goes onto. */ onto?: InstanceId; /** Moonlit Meditation: "the first time you would create one or more tokens each turn, you may instead create that many tokens that are copies of enchanted permanent". The Auras, in the order of the options; the last option creates the tokens as usual. Asked before the action that creates them, which is then applied again with the answer (`GameState.replayAfterChoice`); `turn` is the turn the tokens are created in. */ firstTokens?: { auras: InstanceId[]; turn: number }; /** The Darkness Crystal with another effect that would exile the creature instead (a second Crystal, Hades, a finality counter, unearth, Garruk, a spell's "exile it instead"): the dying creature's controller chooses which one applies (rule 616.1). Each option's Crystal, or null for the others (exile it, nothing more); asked before the action, which is then applied again (`GameState.replayAfterChoice`). */ darkness?: { creature: InstanceId; object: number; crystals: (InstanceId | null)[] }; /** Miracle (rule 702.94a): "You may reveal this card from your hand as you draw it": the drawn card (`card`, this object number in hand) and its miracle cost; the options are "Reveal it" and "Don't reveal it". Asked before the action that draws it, which is then applied again (`GameState.replayAfterChoice`). Other players see neither the card nor the options. */ miracle?: { object: number; cost: string }; /** Library of Leng (rule 614.1a): "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard": the card being discarded (`card`, this object number in hand); the options are "Into your graveyard" and "On top of your library". Asked before the action that discards it, which is then applied again (`GameState.replayAfterChoice`). */ leng?: { object: number }; /** "As this land enters, you may pay 2 life" (shock lands), "you may reveal a ... card" (snarls, reveal lands) or "you may behold a ...", as a spell or ability puts it onto the battlefield: the land (`card`, this object number before it enters); the first option pays or reveals, the second lets it enter tapped. Asked before the action, which is then applied again (`GameState.replayAfterChoice`). */ landEntry?: { object: number } }
  /**
   * Your commander went to `zone` (graveyard, exile, hand or library): move it to
   * the command zone, or leave it there (rule 903.9). `resume` continues afterwards.
   */
  | { kind: 'commanderZone'; player: PlayerId; card: InstanceId; zone: ZoneName; resume: Pending }
  /**
   * Before the first turn (rule 103.5): declare whether you keep this opening hand or take a mulligan.
   * `taken` mulligans so far; `queue` players still to declare this round, in turn order. Once everyone
   * has declared, the players in `mulliganing` (who declared a mulligan this round) all take it at once.
   * `takenBy`: every player's mulligans so far (public).
   */
  | { kind: 'mulligan'; player: PlayerId; taken: number; queue: PlayerId[]; takenBy?: Record<PlayerId, number>; mulliganing?: PlayerId[] }
  /**
   * London mulligan: after drawing a new hand, put `count` cards (one for each mulligan taken, the first free in
   * multiplayer) on the bottom of your library. `queue`: the other players who mulliganed this round and still have to;
   * `nextRound`: everyone who mulliganed this round, who declare again afterwards.
   */
  | { kind: 'bottomCards'; player: PlayerId; count: number; queue: PlayerId[]; takenBy?: Record<PlayerId, number>; nextRound?: PlayerId[] }
  /** Choose cards during resolution, or discard to maximum hand size during cleanup. */
  | ({
      kind: 'chooseCards';
      /**
       * Dredge (purpose `dredge`, "if you would draw a card, you may mill N cards instead"): asked inside an action
       * as a card would be drawn; `resume` is the decision to go back to, and the action is applied again with the
       * answer (`GameState.replayAfterChoice`, `dredgeChoices`). Choosing none draws the card.
       */
      resume?: Pending;
    } & CardChoice)
  | { kind: 'gameOver' };

/** One casting allowance shared by a group of card objects, independent of other permissions. */
export interface CastGroup {
  id: string;
  source: InstanceId;
  player: PlayerId;
  turn: number;
  cards: { card: InstanceId; object: number; zone: 'graveyard' | 'exile' }[];
  /** Mana of any type can be spent to cast the spell (Summon: Esper Valigarmanda). */
  anyManaType?: boolean;
  /** If the spell would be put into a graveyard, it's exiled instead (Quistis Trepe). */
  exileAfter?: boolean;
  /** Only right away (see castPermission.immediate). */
  immediate?: boolean;
  /** Without paying their mana costs (Plargg and Nassari). */
  free?: boolean;
  /** How many spells it allows (default one): "up to two spells from among them". */
  remaining?: number;
}

export interface GameState {
  castGroups?: CastGroup[];
  /** "Any number of spells with total mana value N or less" (Uldaros Theorix): what's left of each budget. */
  castBudgets?: { id: string; player: PlayerId; remaining: number }[];
  /** The monarch designation persists independently of the cards that created it. */
  monarch?: PlayerId;
  /**
   * "You control target opponent during their next turn" (rule 722, The Dominion Bracelet): `by` makes
   * every decision for `player` during the turn numbered `turn` (set as that turn begins).
   */
  turnControl?: { player: PlayerId; by: PlayerId; turn?: number }[];
  /** Shared ordering for continuous effects that set base power/toughness. */
  effectTimestamp?: number;
  /** Cleanup actions have finished; state-based actions/triggers must be checked before ending the turn. */
  cleanupCheck?: boolean;
  cleanupNeedsPriority?: boolean;
  combatDamageHistory?: { source: InstanceId; sourceObject: number; player: PlayerId; dragon: boolean; legendary?: boolean; sourceController?: PlayerId }[];
  format: FormatConfig;
  cardDefs: Record<CardDefId, CardDefinition>;
  cards: Record<InstanceId, CardInstance>;
  players: Record<PlayerId, PlayerState>;
  /** Fixed seating order. Eliminated players stay in it and are skipped. */
  turnOrder: PlayerId[];
  activePlayer: PlayerId;
  turnNumber: number;
  step: Step;
  /** Last element is the top of the stack. */
  stack: StackItem[];
  /** A spell or ability partway through resolving. */
  resolving: Resolving | null;
  /**
   * The queued triggers came from mana abilities and wait: if the player next
   * casts a spell or activates an ability, they go on the stack above it
   * (paying while casting, rule 601.2i); any other action puts them on the
   * stack first (rule 117.3c).
   */
  triggersHeld?: boolean;
  /** Triggered abilities waiting to go on the stack, in APNAP order. */
  triggerQueue: QueuedTrigger[];
  /** End steps begun this turn, and additional end steps still to come (Y'shtola Rhul). */
  endStepsThisTurn?: number;
  extraEndSteps?: number;
  /** Moraug: additional combat phases after this turn's second main phase (then the end step, rule 500.8). */
  combatsAfterMain2?: number;
  /** Set during such a combat: the end step follows it instead of another main phase. */
  endAfterCombat?: boolean;
  /** Moraug: "At the beginning of that combat, untap all creatures you control": whose, for each additional combat to come. */
  extraCombatUntaps?: PlayerId[];
  /** Ultima: "End the turn" (rule 724) happens as the resolving spell finishes. */
  endingTurn?: boolean;
  /** Delayed triggered abilities that last until the end of `turn` (Summon: Good King Mog XII). */
  /** `next`: "when you next ... this turn": it triggers once, then is gone. */
  delayedTriggers?: { source: InstanceId; sourceObject: number; controller: PlayerId; turn: number; spec: TriggerSpec; next?: boolean; /** The triggering object it acts on (keepSubject). */ subject?: InstanceId; /** With `subject` kept from a target: that permanent's object (zoneChanges), so a new object isn't followed (Long River Lurker). */ subjectObject?: number; /** An emblem (rule 114): it never ends. */ emblem?: boolean; /** "Until your next turn": it lasts until its controller's next turn begins. */ untilYourNextTurn?: boolean; /** "Until the end of your next turn" (Season of the Bold): it ends with the cleanup step of its controller's next turn. */ throughYourNextTurn?: boolean; /** With `next`: it waits, turn after turn, until it triggers once (Mana Sculpt: "at the beginning of your next main phase"). */ untilFires?: boolean; /** "This combat": it ends with this combat phase. */ thisCombat?: boolean }[];
  /** "source#ability" keys of once-each-turn abilities that already triggered this turn. */
  triggeredThisTurn: string[];
  /** "Until end of turn" effects. */
  temporaryEffects: TemporaryEffect[];
  /** Emblems with static abilities (rule 114), for the rest of the game: Elspeth, Sun's Champion. */
  emblemStatics?: { controller: PlayerId; name: string; spec: StaticSpec; /** When the emblem was created (rule 613.7). */ timestamp?: number }[];
  /** "Creatures they control can't attack Jaces you control this turn". */
  attackBans?: { attacker: PlayerId; controller: PlayerId; subtype: string; turn: number }[];
  /** Creatures put into a graveyard from the battlefield this turn. */
  creaturesDiedThisTurn: number;
  /** Gravestorm: permanents put into a graveyard from the battlefield this turn. */
  permanentsToGraveyardThisTurn?: number;
  /** Cards (not tokens) put into exile this turn (Ennis, Debate Moderator). */
  cardsExiledThisTurn?: number;
  /** Nontoken creatures that entered this turn and have left again, by the player who controlled them (Gyome). */
  enteredAndLeftThisTurn?: Record<PlayerId, number>;
  /** Creatures put into exile from the battlefield this turn, tokens too, by the player who controlled them (Vren, the Relentless). */
  creaturesExiledThisTurn?: Record<PlayerId, number>;
  /** Numbers the copies of spells (their ids). */
  nextCopyId?: number;
  /** Creatures that died this turn, by the player who controlled them (Sidequest: Hunt the Mark). */
  creatureDeathsByController?: Record<PlayerId, number>;
  /** Combat phases begun this turn. */
  combatsThisTurn?: number;
  /** Void: the last turn a nonland permanent left the battlefield or a spell was warped (any player's). */
  voidTurn?: number;
  /** Additional combat phases still to come this turn (each after the current one). */
  extraCombats?: number;
  /** Extra turns still to come, taken from the end of the list first (rule 500.7). */
  extraTurns?: PlayerId[];
  /**
   * During an extra turn: the player whose normal turn came before it. The normal turn order goes on from
   * them, so an opponent given an extra turn (Perch Protection's gift) still takes their own turn after it.
   */
  normalTurnOf?: PlayerId;
  /** The turn on which damage can't be prevented (Impractical Joke). */
  damageUnpreventableTurn?: number;
  /** Kefka: "Then each player who owns a spell you cast this way loses life": owed once the caster is done casting. */
  deferredOwnerLoss?: { by: PlayerId; owner: PlayerId; amount: number }[];
  /** A question asked before an action (`chooseOption` with `firstTokens` or `darkness`): the action to apply again once it's answered. Server only, never sent to players. */
  replayAfterChoice?: Action;
  /**
   * The Darkness Crystal answers (`chooseOption` with `darkness`): which Crystal exiles the creature with this object
   * number (before it moves) as the replayed action kills it, or null for another effect. Each is used once. Server only.
   */
  darknessChoices?: { creature: InstanceId; object: number; crystal: InstanceId | null }[];
  /** Miracle answers (`chooseOption` with `miracle`): whether the drawn card with this object number is revealed as the replayed action draws it. Each is used once. Server only. */
  miracleChoices?: { card: InstanceId; object: number; reveal: boolean }[];
  /** Library of Leng answers (`chooseOption` with `leng`): whether the card with this object number goes on top of its owner's library as the replayed action discards it. Each is used once. Server only. */
  lengChoices?: { card: InstanceId; object: number; top: boolean }[];
  /** "As this land enters, you may pay 2 life / reveal / behold" answers (`chooseOption` with `landEntry`): whether the land with this object number paid or revealed as the replayed action puts it onto the battlefield. Each is used once. Server only. */
  landEntryChoices?: { card: InstanceId; object: number; accept: boolean }[];
  /**
   * Dredge answers (`chooseCards` with purpose `dredge` and `resume`): for each draw the replayed action makes while
   * the player could dredge, in order, the card they dredged instead, or null to draw. Each is used once. Server only.
   */
  dredgeChoices?: { player: PlayerId; card: InstanceId | null }[];
  combat: CombatState | null;
  pending: Pending;
  /** Set when the game ends. null means a draw (everyone left at once). */
  winner?: PlayerId | null;
  /** Seeded generator state (sfc32: four 32-bit words). Never sent to clients. */
  rngState: [number, number, number, number];
  nextId: number;
}

// ---------------------------------------------------------------------------
// Actions (player intents)
// ---------------------------------------------------------------------------

export type Action =
  | { type: 'CopyCreature'; player: PlayerId; accept: boolean }
  | { type: 'ChooseOpponent'; player: PlayerId; opponent: PlayerId }
  /** `reveal`: for lands like snarls, reveal a matching card to enter untapped (default: if you can). */
  | { type: 'PlayLand'; player: PlayerId; card: InstanceId; reveal?: boolean }
  /**
   * `mode` for "choose one" spells; `modes` (in printed order) for "choose two"
   * or "choose one or more". `alternative`: pay the card's alternative cost.
   */
  | {
      type: 'CastSpell';
      /** Floating mana to keep rather than spend on this spell (rule 601.2h); the rest pays. */
      keepMana?: Partial<ManaPool>;
      /** Magma Opus, Grove's Bounty: how much each target gets (rule 601.2d); one amount per target slot, 0 outside the division. Without it, the default split. */
      division?: number[];
      /** Cast the Adventure rather than the creature. */
      adventure?: boolean;
      /** Morph: cast face down as a 2/2 creature for {3}. */
      faceDown?: boolean;
      player: PlayerId;
      card: InstanceId;
      /** Which permanent's graveyard-casting permission is being used. */
      graveyardSource?: InstanceId;
      /** Osteomancer Adept: cast this creature card from your graveyard by foraging (`costCards`: a Food, or three other graveyard cards); it enters with a finality counter. */
      forageCast?: boolean;
      /** Muldrotha: which of the card's unused permanent types this cast uses (an artifact creature is either). */
      permanentType?: string;
      /** How many {B} to pay with 2 life each ({B/P}, or any {B} with K'rrik); unset: only what mana can't cover. */
      lifeForB?: number;
      /** {W/P}, {U/P}, {R/P}, {G/P}: how many of each color's symbols to pay with 2 life each, even with the mana there (rule 107.4f); a color left out: only what mana can't cover. */
      lifeForPhyrexian?: Partial<Record<PhyrexianColor, number>>;
      /** The land sacrificed for a graveyard permission that needs one (Exploration Broodship). */
      sacrificeLand?: InstanceId;
      /** Use this shared one-spell allowance instead of another permission. */
      castGroup?: string;
      /** Cast it from your hand without paying its mana cost, using this permanent's once-each-turn permission (Zaffai and the Tempests). */
      freeCastSource?: InstanceId;
      /** Weftwalking: pay the mana cost even though this first spell could be free. */
      payNormally?: boolean;
      targets?: Target[];
      mode?: number;
      modes?: number[];
      alternative?: boolean;
      /** Cards discarded to pay an additional cost. */
      costCards?: InstanceId[];
      /** The value chosen for {X} in its cost. */
      x?: number;
      /** Only in legal actions: any X up to this may be submitted, though X values past 12 aren't all listed (the largest is). */
      xMax?: number;
      /** Convoke: untapped creatures you control to tap as part of the payment. */
      convoke?: InstanceId[];
      /** Only in legal actions: every untapped creature you control that could convoke instead (any set the engine accepts may be submitted in `convoke`). */
      convokePool?: InstanceId[];
      /**
       * Convoke (rule 702.51a): what each creature in `convoke` pays for, in the same order: one mana of one of its
       * colors, or {1}. Unset: the engine assigns them (paying colored symbols first, in a way the pool can finish).
       */
      convokePays?: ConvokePayment[];
      improvise?: InstanceId[];
      /** Delve: cards in your graveyard to exile as part of the payment. */
      delve?: InstanceId[];
      /** Only in legal actions: every card that can pay the `costCards` cost (escape: any other graveyard cards); any legal set may be submitted. */
      costPool?: InstanceId[];
      /** Casualty N (rule 702.153a, Silverquill): the creature you control with power N or greater sacrificed as you cast it; unset: none. */
      casualty?: InstanceId;
      /** Only in legal actions: every creature that can pay its casualty cost (any one may be submitted in `casualty`). */
      casualtyPool?: InstanceId[];
      /** Times kicker (or multikicker) is paid. */
      kicks?: number;
      /** Offspring: its additional cost is paid (rule 702.175a). */
      offspring?: boolean;
      /** Gift: promise the gift to this opponent (rule 702.174). */
      gift?: PlayerId;
      /** Escalate: untapped creatures you control to tap, one per mode beyond the first. */
      tapCreatures?: InstanceId[];
      /**
       * Only in legal actions: every untapped creature you control that can pay escalate
       * ("Tap an untapped creature you control": Collective Effort), when there's a choice.
       * Any set of the right size may be submitted in `tapCreatures`; the engine checks it.
       */
      tapCreaturesPool?: InstanceId[];
      /**
       * Only in legal actions: each target slot's legal choices, when there were too many
       * combinations to list them all. Any legal combination may be submitted (the engine
       * checks it); this field is ignored on submitted actions.
       */
      targetSlots?: Target[][];
    }
  /** With `output` (and `payWith`): the card's paid mana ability, adding `manaAbility.paid.outputs[output]`. */
  | { type: 'ActivateManaAbility'; player: PlayerId; card: InstanceId; mana: ManaType; output?: number; payWith?: number; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool>; tapCreature?: InstanceId; grantedBy?: InstanceId; sacrifice?: InstanceId; /** "Any combination of {U} and/or {R}" (`anyCombination`): each mana added, in order. */ mix?: ManaType[]; /** `paidForage`: the Food sacrificed, or the three graveyard cards exiled. */ costCards?: InstanceId[]; /** Only in legal actions: with three graveyard cards in `costCards`, any three of these may be submitted instead. */ costPool?: InstanceId[] }
  /** `costCards`: the cards discarded or the permanent sacrificed to pay the cost. */
  /** `x`: the value chosen for {X} in the ability's cost (Gogo); a "discard X cards" cost takes X from `costCards`. */
  | { type: 'ActivateAbility'; player: PlayerId; card: InstanceId; ability: number; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool>; /** A modal ability's chosen mode ("Choose one —", Umezawa's Jitte). */ mode?: number; targets?: Target[]; costCards?: InstanceId[]; x?: number; /** Only in legal actions: any X up to this may be submitted, though X values past 12 aren't all listed. */ xMax?: number; /** "Remove a counter" of any kind, from a permanent with several kinds: which kind. */ counterKind?: AnyCounter; /** "Remove X counters from an artifact or creature you control" (Moxite Refinery), "Remove three counters from among other artifacts, creatures, and planeswalkers you control" (Tekuthal): which counters, one entry per counter (an entry may repeat). Without it, the least useful ones are taken. */ counterRemovals?: CounterRemoval[]; /** Only in legal actions: every counter that cost could take, by permanent and kind. */ counterPool?: CounterPoolEntry[]; /** {W/P}, {U/P}, {R/P}, {G/P} in the cost (Tekuthal's "{1}{U/P}{U/P}"): how many of each color to pay with 2 life each, even with the mana there (rule 107.4f); a color left out: only what mana can't cover. */ lifeForPhyrexian?: Partial<Record<PhyrexianColor, number>>; /** Only in legal actions: a forage cost paid with three graveyard cards (`costCards`) may use any three of these instead. */ costPool?: InstanceId[] }
  /** Foretell: pay {2} and exile a card from your hand face down (a special action during your turn). */
  | { type: 'Foretell'; player: PlayerId; card: InstanceId; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool> }
  /** Suspend: pay the suspend cost and exile the card from your hand with time counters (a special action, rule 116.2f). */
  | { type: 'Suspend'; player: PlayerId; card: InstanceId; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool> }
  /** Channel: pay 1 life, add {C} (any time you could activate a mana ability this turn). */
  | { type: 'PayLifeForMana'; player: PlayerId }
  | { type: 'PassPriority'; player: PlayerId }
  | { type: 'DeclareAttackers'; player: PlayerId; attacks: Attack[]; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool> }
  | { type: 'DeclareBlockers'; player: PlayerId; blocks: Block[] }
  /**
   * Divides an attacker's combat damage (`assignCombatDamage`): `amounts` to each blocker in the pending's order,
   * `toDefender` to the player or planeswalker it's attacking (trample only). Legal actions list the default split
   * (lethal damage to each blocker in turn, the rest to the last one or, with trample, to the defender); any valid
   * split is accepted.
   */
  | { type: 'AssignCombatDamage'; player: PlayerId; attacker: InstanceId; amounts: number[]; toDefender?: number }
  /** `targetSlots`: as for CastSpell, each slot's choices when the listed combinations were cut short (ignored when submitted). */
  | { type: 'ChooseTargets'; player: PlayerId; targets: Target[]; targetSlots?: Target[][]; /** Fury: how much each target gets (rule 603.3d); one amount per target slot, 0 outside the division. Without it, the default split. */ division?: number[] }
  | { type: 'ChooseDefender'; player: PlayerId; defender: PlayerId }
  | { type: 'ChooseModes'; player: PlayerId; modes: number[] }
  | { type: 'ChooseColor'; player: PlayerId; color: Color }
  | { type: 'ChooseCardType'; player: PlayerId; cardType: CardType }
  | { type: 'ChooseOption'; player: PlayerId; option: string }
  /**
   * Order your simultaneous triggers: `order` lists them (by index among the
   * first `count` queued) in the order they should resolve, first to last.
   */
  | { type: 'OrderTriggers'; player: PlayerId; order: number[] }
  | { type: 'Decide'; player: PlayerId; accept: boolean; /** A trigger cost with {X} (Tester of the Tangential): the X paid. */ x?: number; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool> }
  | { type: 'ChooseMana'; player: PlayerId; mana: Color }
  | { type: 'ExileTop'; player: PlayerId; exile: boolean }
  | { type: 'Surveil'; player: PlayerId; toGraveyard: boolean }
  | { type: 'ChooseLegend'; player: PlayerId; keep: InstanceId }
  | { type: 'CommanderZone'; player: PlayerId; toCommand: boolean }
  /** Keep your opening hand, or shuffle it away and draw a new one. */
  | { type: 'Mulligan'; player: PlayerId; keep: boolean }
  /** After keeping a mulliganed hand: the cards to put on the bottom, top one first. */
  | { type: 'BottomCards'; player: PlayerId; cards: InstanceId[] }
  /** The cards chosen for a pending `chooseCards`. */
  | { type: 'ChooseCards'; player: PlayerId; cards: InstanceId[]; /** Floating mana to keep rather than spend on what this pays for (rule 601.2h); the rest pays. */ keepMana?: Partial<ManaPool> }
  | { type: 'Concede'; player: PlayerId };

// ---------------------------------------------------------------------------
// Events (immutable facts, PRD 9)
// ---------------------------------------------------------------------------

export type EliminationReason = 'life' | 'emptyLibrary' | 'conceded' | 'commanderDamage' | 'effect' | 'poison';

export interface DamageSourceSnapshot {
  card: CardInstance;
  types: CardType[];
  power: number;
  toughness: number;
}

/** The event a permanent's entering makes: moving onto the battlefield, or being created as a token. */
export type EnteringEvent = Extract<GameEvent, { type: 'CardMoved' }> | Extract<GameEvent, { type: 'TokenCreated' }>;

export type GameEvent =
  | { type: 'BecameCopy'; card: InstanceId; copied: InstanceId; name: string }
  | { type: 'CopyEnded'; card: InstanceId }
  | { type: 'CoinFlipped'; player: PlayerId; won: boolean }
  | { type: 'DieRolled'; player: PlayerId; sides: number; result: number }
  | { type: 'MonarchChanged'; player: PlayerId; previous?: PlayerId }
  | { type: 'AbilityCountered'; ability: string; source: InstanceId; by: InstanceId }
  | { type: 'CreatureEnteredAttacking'; card: InstanceId; defender: PlayerId }
  | { type: 'Transformed'; card: InstanceId; toBack: boolean }
  /** A copy of a spell was put on the stack (it wasn't cast). */
  | { type: 'SpellCopied'; card: InstanceId; original: InstanceId; player: PlayerId; defId: CardDefId }
  /** Gift (rule 702.174): `player`'s spell or permanent `card` gave its gift to `to`. */
  | { type: 'GiftGiven'; player: PlayerId; to: PlayerId; card: InstanceId; gift: GiftKind }
  /** A Class gained a level (rule 716): `card` is now level `level`. */
  | { type: 'ClassLevelGained'; card: InstanceId; player: PlayerId; level: number }
  /** A player foraged (rule 701.61): sacrificed a Food, or exiled three cards from their graveyard. */
  | { type: 'Foraged'; player: PlayerId; sacrificed?: InstanceId; exiled?: InstanceId[] }
  | { type: 'AbilityTargeted'; card: InstanceId; controller: PlayerId; source: InstanceId }
  | { type: 'GameStarted'; turnOrder: PlayerId[] }
  | { type: 'LibraryShuffled'; player: PlayerId }
  /** `n`: how many cards that player has drawn this turn, counting this one. */
  | { type: 'CardDrawn'; player: PlayerId; card?: InstanceId; defId?: CardDefId; n?: number }
  | {
      type: 'CardMoved';
      /**
       * It entered the battlefield while a spell or ability resolved and has an "as this enters" choice still to
       * come (Altered Ego returned from a graveyard): nothing triggers on this until `EnteredWithChoice`.
       */
      entryChoicePending?: true;
      /** Private identity when a face-down card moves to another hidden zone. */
      visibleTo?: PlayerId[];
      /** A face-down card moving to the stack or battlefield: the face-down characteristics' id; only its owner learns which card it is. */
      faceDown?: CardDefId;
      card?: InstanceId;
      defId?: CardDefId;
      owner: PlayerId;
      /** Who controlled it, when it leaves the battlefield. */
      controller?: PlayerId;
      from: ZoneName;
      to: ZoneName;
          /** Leaving the battlefield: the Equipment attached to it at that moment (for look-back triggers). */
      equippedBy?: InstanceId[];
      /** Types just before leaving, including temporary crew animation. */
      lastTypes?: CardType[];
      /** It was sacrificed. */
      sacrificed?: boolean;
    }
  | { type: 'TokenCreated'; card: InstanceId; defId: CardDefId; controller: PlayerId; /** As for CardMoved: an "as this enters" choice is still to come. */ entryChoicePending?: true }
  /**
   * A permanent's "as this enters" choices are made (rule 614.1c): abilities trigger on its entering (`event`, held
   * back until now) seeing what it entered as, a copy or with its counters. Only trigger detection reads it.
   */
  | { type: 'EnteredWithChoice'; event: EnteringEvent }
  | { type: 'Discarded'; player: PlayerId; card: InstanceId }
  | { type: 'CardTapped'; card: InstanceId }
  | { type: 'CardsUntapped'; player: PlayerId; cards: InstanceId[] }
  | { type: 'ManaAdded'; player: PlayerId; mana: ManaType; source: InstanceId }
  | { type: 'ManaSpent'; player: PlayerId; amounts: Partial<ManaPool> }
  | { type: 'FaceDownExiled'; player: PlayerId; card?: InstanceId }
  | { type: 'LandPlayed'; player: PlayerId; card: InstanceId; from: ZoneName }
  | { type: 'SpellCast'; castFrom?: ZoneName; player: PlayerId; card: InstanceId; defId: CardDefId; targets: Target[]; manaSpent: number; /** Expend: the mana this player had spent to cast spells this turn before this one. */ spentBefore?: number; scryMana?: CreatureScryMana[]; /** Cast face down (morph, disguise): the face-down characteristics' id, shown to the other players instead of the card. */ faceDown?: CardDefId }
  /** A face-down permanent was turned face up (morph). */
  | { type: 'TurnedFaceUp'; player: PlayerId; card: InstanceId; defId: CardDefId }
  /** A permanent was turned face down (it is now a 2/2 creature with no name). */
  | { type: 'TurnedFaceDown'; player: PlayerId; card: InstanceId }
  /** A creature became prepared (`spell`: the copy of its prepare spell, in exile) or unprepared. */
  | { type: 'Prepared'; card: InstanceId; controller: PlayerId; spell: InstanceId }
  | { type: 'Unprepared'; card: InstanceId; controller: PlayerId }
  /** "As this enters, choose Mardu or Jeskai": the option chosen. */
  | { type: 'OptionChosen'; player: PlayerId; card: InstanceId; option: string }
  | {
      type: 'AbilityTriggered';
      item: string;
      card: InstanceId;
      ability: number;
      controller: PlayerId;
      targets: Target[];
    }
  | { type: 'AbilityActivated'; item: string; card: InstanceId; ability: number; controller: PlayerId; targets: Target[]; /** A loyalty ability: its loyalty cost (+N, 0 or -N). */ loyalty?: number }
  /** `card` is the spell, or the source of an ability. */
  | { type: 'StackItemAdded'; item: string; card: InstanceId }
  | { type: 'StackItemResolved'; item: string; card: InstanceId; fizzled: boolean }
  | { type: 'Decided'; player: PlayerId; item: string; card: InstanceId; accepted: boolean }
  /** Surveil or scry: `toGraveyard` means "away" (the graveyard, or the bottom of the library when `scry`). */
  | { type: 'Surveiled'; player: PlayerId; card?: InstanceId; toGraveyard: boolean; scry?: boolean }
  /** A whole scry or surveil finished (one per instance, for "whenever you scry or surveil"). */
  | { type: 'ScryOrSurveilDone'; player: PlayerId; scry: boolean }
  | { type: 'LegendChosen'; player: PlayerId; kept: InstanceId; others: InstanceId[] }
  | { type: 'CommanderZoneChosen'; player: PlayerId; card: InstanceId; from: ZoneName; toCommand: boolean }
  /** A player shuffled their hand away and drew a new one; `taken` mulligans so far. */
  | { type: 'Mulliganed'; player: PlayerId; taken: number }
  /** A player kept their hand after `taken` mulligans (the cards for them are already on the bottom). */
  | { type: 'HandKept'; player: PlayerId; taken: number }
  /** A player declared a mulligan; the mulligans happen once everyone has declared (rule 103.5). */
  | { type: 'MulliganDeclared'; player: PlayerId }
  /** Cards went from hand to the bottom of the library. Which cards stays hidden. */
  | { type: 'CardsBottomed'; player: PlayerId; count: number }
  /** A card was revealed from a library (Chaos Warp). */
  | { type: 'CardRevealed'; player: PlayerId; card: InstanceId; defId: CardDefId; /** "Look at the top card of your library" (Explorer's Scope, Fecund Greenshell): only `player` sees it. */ lookedAt?: boolean }
  | { type: 'PoisonChanged'; player: PlayerId; total: number }
  /** `by`: the controller of the spell or ability that put them there. */
  /** `total`: how many of that kind it has afterwards (for Saga chapters). */
  | { type: 'CountersAdded'; card: InstanceId; amount: number; by?: PlayerId; counter?: CounterKind; total?: number }
  | { type: 'CountersRemoved'; card: InstanceId; amount: number; counter: AnyCounter }
  /** A card was foretold: exiled face down. Which card stays hidden. */
  | { type: 'Foretold'; player: PlayerId; card: InstanceId }
  /** A permanent phased out or back in (rule 702.26). */
  | { type: 'PhasedOut'; card: InstanceId }
  | { type: 'PhasedIn'; card: InstanceId }
  /** A spell was countered: it left the stack without resolving. */
  | { type: 'SpellCountered'; card: InstanceId; defId: CardDefId; by: InstanceId }
  | { type: 'Attached'; equipment: InstanceId; creature: InstanceId | null }
  /** `from`: who controlled it before. */
  | { type: 'ControlChanged'; card: InstanceId; controller: PlayerId; from?: PlayerId }
  | { type: 'PriorityPassed'; player: PlayerId }
  | { type: 'AttackDeclared'; attacker: InstanceId; defendingPlayer: PlayerId }
  | { type: 'BlockDeclared'; blocker: InstanceId; attacker: InstanceId }
  | { type: 'AttackersUnblocked'; player: PlayerId; defender: PlayerId; attackers: InstanceId[] }
  /** `damagedTriggers`: "Whenever this creature is dealt damage, you draw that many cards and lose that much life" granted until end of turn (Requiem Monolith), with the damaged creature's controller and object number then. */
  | { type: 'DamageDealt'; sourceSnapshot?: DamageSourceSnapshot; damagedMonarch?: PlayerId; source: InstanceId; target: Target; amount: number; combat: boolean; grantedTriggers?: TriggerSpec[]; sourceController?: PlayerId; sourceObject?: number; sourceCounterKinds?: number; damagedTriggers?: TriggerSpec[]; damagedController?: PlayerId; damagedObject?: number }
  /** `grantedTriggers`: "when this creature dies" abilities it was given until end of turn (Galuf's Final Act). */
  | { type: 'CreatureDied'; card: InstanceId; defId: CardDefId; owner: PlayerId; controller?: PlayerId; grantedTriggers?: TriggerSpec[] }
  | { type: 'PermanentDestroyed'; card: InstanceId; defId: CardDefId; owner: PlayerId }
  /** A regeneration shield replaced its destruction: tapped, damage removed, out of combat (rule 701.19a). */
  | { type: 'Regenerated'; card: InstanceId; defId: CardDefId }
  | { type: 'LifeChanged'; player: PlayerId; from: number; to: number }
  | { type: 'StepChanged'; step: Step; activePlayer: PlayerId }
  | { type: 'TurnChanged'; activePlayer: PlayerId; turnNumber: number }
  | { type: 'PlayerEliminated'; player: PlayerId; reason: EliminationReason }
  | { type: 'GameEnded'; winner: PlayerId | null };

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };
