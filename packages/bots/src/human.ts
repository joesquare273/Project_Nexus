// What a human player can do with each card right now, with lands tapped
// automatically. Shared by the terminal game and the browser board so both
// offer exactly the same choices.

import {
  FORETELL_COST,
  parseManaCost,
  abilityOptions,
  currentDefinition,
  activatedAbilities,
  activatedMode,
  getLegalActions,
  spellOptions,
  type Action,
  type CostedOption,
  type GameState,
  type InstanceId,
  type PlayerId,
  type Target,
} from '@nexus/engine';
import { planTaps, tapActions, optionTapPlanner } from './mana.ts';
import { activatedText, GIFT_NAMES } from './narrate.ts';

/** One complete way to do something: tap these, then take this action. */
export interface PlayChoice {
  taps: Action[];
  action: Action;
  targets: Target[];
  /** For modal spells: the chosen mode, or modes for "choose two" / "one or more" (printed order). */
  modes?: number[];
}

/** Something a card can do: be played as a land, cast, or have an ability activated. */
export interface CardPlay {
  card: InstanceId;
  kind: 'land' | 'spell' | 'ability';
  /** For abilities: which one, and a short description ("Equip {2}"). */
  ability?: number;
  label: string;
  /** For spells: how, after the card's name (" with X = 3", ", tapping 2 creatures (convoke)"). */
  detail?: string;
  /** Every affordable way to do it (different targets or modes). */
  choices: PlayChoice[];
}

function withTaps(player: PlayerId, o: CostedOption, plan: ReturnType<typeof optionTapPlanner>): PlayChoice | null {
  const taps = plan(o);
  if (!taps) return null;
  return {
    taps: tapActions(player, taps),
    action: o.action,
    targets: o.action.targets ?? [],
    ...(o.action.type === 'CastSpell' && (o.action.modes || o.action.mode !== undefined)
      ? { modes: o.action.modes ?? [o.action.mode!] }
      : {}),
  };
}

/** For a snarl: the land type of a card in your hand you'd reveal ("Mountain"). */
function revealable(s: GameState, card: InstanceId, player: PlayerId): string {
  const subtypes = s.cardDefs[s.cards[card]!.defId]!.entersTappedUnless?.revealSubtypes ?? [];
  const hand = s.players[player]!.hand.filter((id) => id !== card).map((id) => s.cardDefs[s.cards[id]!.defId]!);
  return subtypes.find((t) => hand.some((d) => d.subtypes?.includes(t))) ?? 'card';
}

const plural = (n: number) => (n > 1 ? 's' : '');

/** Everything the player can do while they have priority, grouped by card. */
export function playableCards(s: GameState, player: PlayerId): CardPlay[] {
  if (s.pending.kind !== 'priority' || s.pending.player !== player) return [];
  const plays: CardPlay[] = [];
  for (const a of getLegalActions(s)) {
    if (a.type !== 'PlayLand') continue;
    const payLife = s.cardDefs[s.cards[a.card]!.defId]!.entersTappedUnless?.payLife;
    const label = a.reveal === true ? (payLife ? `Play untapped (pay ${payLife} life)` : `Play untapped (reveal a ${revealable(s, a.card, player)})`) : a.reveal === false ? 'Play tapped' : 'Play';
    plays.push({ card: a.card, kind: 'land', label, choices: [{ taps: [], action: a, targets: [] }] });
  }
  const grouped = new Map<string, CardPlay>();
  const plan = optionTapPlanner(s, player);
  // Weftwalking: cards whose first spell this turn may be free; their free and paid casts get separate entries.
  const weftCards = new Set(getLegalActions(s).flatMap((a) => (a.type === 'CastSpell' && a.payNormally ? [a.card] : [])));
  const add = (o: CostedOption) => {
    const choice = withTaps(player, o, plan);
    if (!choice) return;
    const a = o.action;
    const isAbility = a.type === 'ActivateAbility';
    const adventure = a.type === 'CastSpell' && !!a.adventure;
    const faceDown = a.type === 'CastSpell' && !!a.faceDown;
    const alternative = a.type === 'CastSpell' && a.alternative;
    const x = a.x;
    const lifeForB = a.type === 'CastSpell' ? a.lifeForB : undefined;
    // {W/P}, {U/P}, {R/P}, {G/P}: how many of each color are paid with 2 life, even with the mana there.
    const phyrexianLife = Object.entries((a.type === 'CastSpell' || isAbility ? a.lifeForPhyrexian : undefined) ?? {}).filter(([, k]) => (k ?? 0) > 0) as [string, number][];
    const phyrexianDetail = phyrexianLife.length ? `, paying ${phyrexianLife.map(([color, k]) => `${2 * k} life for {${color}}`).join(' and ')}` : '';
    const phyrexianKey = phyrexianLife.map(([color, k]) => `#p${color}${k}`).join('');
    // Convoke and delve: one entry per number of creatures tapped or cards exiled.
    const convoked = a.type === 'CastSpell' ? (a.convoke?.length ?? 0) : 0;
    const delved = a.type === 'CastSpell' ? (a.delve?.length ?? 0) : 0;
    const improvised = a.type === 'CastSpell' ? (a.improvise?.length ?? 0) : 0;
    const helped = `${convoked ? `, tapping ${convoked} creature${plural(convoked)} (convoke)` : ''}${delved ? `, exiling ${delved} card${plural(delved)} from your graveyard (delve)` : ''}${improvised ? `, tapping ${improvised} artifact${plural(improvised)} (improvise)` : ''}`;
    // Escalate: the terminal uses the listed creatures (the browser lets you choose).
    const escalateNames = a.type === 'CastSpell' && a.tapCreatures?.length ? `, tapping ${a.tapCreatures.map((id) => s.cardDefs[s.cards[id]!.defId]!.name).join(', ')} (escalate)` : '';
    const permissionSource = a.type === 'CastSpell' ? a.graveyardSource : undefined;
    const castGroup = a.type === 'CastSpell' ? a.castGroup : undefined;
    const freeCastSource = a.type === 'CastSpell' ? a.freeCastSource : undefined;
    const permanentType = a.type === 'CastSpell' ? a.permanentType : undefined;
    const sacrificeLand = a.type === 'CastSpell' ? a.sacrificeLand : undefined;
    const payNormally = a.type === 'CastSpell' && !!a.payNormally;
    const weftFree = a.type === 'CastSpell' && !payNormally && weftCards.has(a.card) && !a.alternative && !a.x;
    const card = s.cards[a.card]!;
    const flashback = !isAbility && !castGroup && !permissionSource && card.zone==='graveyard' && card.owner===player && !(card.castPermission?.player===player && card.castPermission.turn===s.turnNumber) ? s.cardDefs[card.defId]!.flashback : undefined;
    const kicks = a.type === 'CastSpell' ? (a.kicks ?? 0) : 0;
    const kicked = kicks === 0 ? '' : kicks === 1 ? ', kicked' : `, kicked ${kicks} times`;
    // Offspring: "You may pay an additional [cost] as you cast this spell."
    const offspringCost = a.type === 'CastSpell' && a.offspring ? s.cardDefs[card.defId]!.offspring : undefined;
    const offspring = offspringCost ? `, paying offspring ${offspringCost}` : '';
    // Gift: which opponent the gift is promised to.
    const giftTo = a.type === 'CastSpell' ? a.gift : undefined;
    const giftKind = giftTo ? s.cardDefs[card.defId]!.gift : undefined;
    const gift = giftTo && giftKind ? `, promising ${giftTo} a gift (${GIFT_NAMES[giftKind]})` : '';
    // "Sacrifice X creatures" (Immoral Bargain, Plumb the Forbidden): X is how many are sacrificed.
    const sacX = !isAbility && !!s.cardDefs[card.defId]!.additionalCost?.sacrificeX;
    const detail = `${x !== undefined ? (sacX ? `, sacrificing ${x} creature${plural(x)}` : ` with X = ${x}`) : ''}${lifeForB ? `, paying ${2 * lifeForB} life for {B}` : ''}${phyrexianDetail}${kicked}${offspring}${gift}${helped}${escalateNames}${castGroup ? ' (Mug: one spell from this mill)' : ''}${freeCastSource ? ` without paying its mana cost (${s.cardDefs[s.cards[freeCastSource]!.defId]!.name}, once this turn)` : ''}${weftFree ? ' without paying its mana cost (Weftwalking)' : ''}${payNormally ? ', paying its mana cost' : ''}${permissionSource ? ` (using ${s.cardDefs[s.cards[permissionSource]!.defId]!.name}${permanentType ? `, as its ${permanentType}` : ''}${sacrificeLand ? `, sacrificing ${s.cardDefs[s.cards[sacrificeLand]!.defId]!.name}` : ''})` : ''}`;
    const key = isAbility
      ? `${a.card}#${a.ability}${a.mode !== undefined ? `#m${a.mode}` : ''}${x !== undefined ? `#x${x}` : ''}${a.counterKind ? `#ck${a.counterKind}` : ''}${phyrexianKey}`
      : `${a.card}${faceDown ? '#fd' : ''}${adventure ? '#adventure' : ''}${alternative ? '#alt' : ''}${x !== undefined ? `#x${x}` : ''}${convoked ? `#c${convoked}` : ''}${delved ? `#d${delved}` : ''}${improvised ? `#i${improvised}` : ''}${permissionSource ? `#g${permissionSource}` : ''}${permanentType ? `#t${permanentType}` : ''}${sacrificeLand ? `#s${sacrificeLand}` : ''}${castGroup ? `#m${castGroup}` : ''}${freeCastSource ? `#f${freeCastSource}` : ''}${payNormally ? '#pay' : ''}${kicks ? `#k${kicks}` : ''}${offspringCost ? '#o' : ''}${giftTo ? `#gift${giftTo}` : ''}${lifeForB ? `#l${lifeForB}` : ''}${phyrexianKey}`;
    let play = grouped.get(key);
    if (!play) {
      const def = currentDefinition(s,s.cards[a.card]!);
      play = isAbility
        ? {
            card: a.card,
            kind: 'ability',
            ability: a.ability,
            // "Choose one —" (Umezawa's Jitte): each mode is its own entry.
            label: activatedText(activatedMode(activatedAbilities(def)[a.ability]!, a.mode)),
            ...(x !== undefined || a.counterKind || phyrexianDetail ? { detail: `${x !== undefined ? ` with X = ${x}` : ''}${a.counterKind ? `, removing a ${a.counterKind} counter` : ''}${phyrexianDetail}` } : {}),
            choices: [],
          }
        : {
            // A prepare spell is cast from its prepared creature.
            card: s.cards[a.card]!.prepareSpellOf?.card ?? a.card,
            kind: 'spell',
            // Alternative costs get their own entry: "Pay 4 life for", "Overload".
            label: `${
              s.cards[a.card]!.prepareSpellOf
                ? `Cast ${def.name} (${def.manaCost}, prepared)`
                : faceDown
                ? s.cardDefs[card.defId]!.morph
                  ? 'Cast face down as a 2/2 ({3}, morph)'
                  : 'Cast face down as a 2/2 with ward {2} ({3}, disguise)'
                : adventure
                ? `Cast Adventure: ${def.adventure!.name} (${def.adventure!.manaCost})`
                : alternative
                ? def.alternativeCost!.label
                : castGroup
                  ? 'Cast using Mug'
                : flashback
                  ? 'Flashback (' + flashback + ')'
                : s.cards[a.card]!.zone === 'hand'
                  ? 'Cast'
                  : `Cast from ${s.cards[a.card]!.zone}`
            }`,
            ...(detail ? { detail } : {}),
            choices: [],
          };
      grouped.set(key, play);
      plays.push(play);
    }
    play.choices.push(choice);
  };
  for (const o of spellOptions(s, player)) add(o);
  for (const o of abilityOptions(s, player)) add(o);
  // Foretell (a special action): pay {2}, exile it face down, cast it on a later turn.
  for (const id of s.players[player]!.hand) {
    const c = s.cards[id]!;
    const def = currentDefinition(s,c);
    if (!def.foretell || s.activePlayer !== player) continue;
    const taps = planTaps(s, player, FORETELL_COST);
    if (!taps) continue;
    const action: Action = { type: 'Foretell', player, card: id };
    plays.push({ card: id, kind: 'ability', label: `Foretell ({2}; cast later for ${def.foretell})`, choices: [{ taps: tapActions(player, taps), action, targets: [] }] });
  }
  // Suspend (a special action): any time you could cast the card, pay its suspend cost and exile it with time counters.
  for (const id of s.players[player]!.hand) {
    const c = s.cards[id]!;
    const def = currentDefinition(s, c);
    if (!def.suspend) continue;
    const sorcery = !def.types.includes('instant') && !def.keywords?.includes('Flash');
    if (sorcery && (s.activePlayer !== player || (s.step !== 'main1' && s.step !== 'main2') || s.stack.length > 0)) continue;
    const taps = planTaps(s, player, parseManaCost(def.suspend.cost));
    if (!taps) continue;
    const action: Action = { type: 'Suspend', player, card: id };
    plays.push({ card: id, kind: 'ability', label: `Suspend ${def.suspend.count} (${def.suspend.cost})`, choices: [{ taps: tapActions(player, taps), action, targets: [] }] });
  }
  return plays;
}
