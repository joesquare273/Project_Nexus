import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  COLORS,
  abilityOptions,
  activatedAbilities,
  attackTax,
  attackTaxFor,
  canAttack,
  canAttackPlayer,
  playableZone,
  choiceProblem,
  cardsToBottom,
  freeMulligans,
  formatManaCost,
  getLegalActions,
  completeRequiredAttacks,
  manaAbilityActions,
  MANA_TYPES,
  parseManaCost,
  manaChoices,
  manaAbilityAmount,
  paidManaTimes,
  convokeCost,
  convokeAssignments,
  type CardDefinition,
  type CardInstance,
  spellOptions,
  spellDefinition,
  triggerSpec,
  triggerCostMaxX,
  triggerManaCost,
  queuedTriggerSpec,
  targetSlotEffects,
  actionDivision,
  type Action,
  type EffectSpec,
  type GameState,
  type ManaCost,
  type GameView,
  type InstanceId,
  abilitySpec,
  decisionMaker,
  type ManaType,
  type PlayerId,
  type Target,
  type CounterRemoval,
} from '@nexus/engine';
import { paymentChoices, planTaps, tapActions } from '@nexus/bots';
import { activatedText, cardName, modeText, stepName, targetDescription, triggerText } from '@nexus/bots/narrate';
import { defOf, scryfallOf } from '../game/cards.ts';
import { YOU, applyAll, type CardPlay, type GameSession, type PlayChoice } from '../game/session.ts';
import { groupTokenCards, tokenStackKey } from '../game/tokenStacks.ts';
import { addDamagePick, canAddMode, modesKey, convokeWayLabel, countersLeft, damagePicksAction, damagePicksProblem, defaultDamagePicks, keepUnits, LONG_OPTION_LIST, matchingOptions, needsOffBoardPanel, playWithX, toggleKeep, withCasualty, withChosenCreatures, withForageCards, withConvokePays, withCounterRemovals, withKeptMana } from '../game/choices.ts';
import { CenterHub, seatColor } from './LifeTotals.tsx';
import { PHASE_GROUPS, moveChip, priorityLabel, stepState, turnBanner } from '../game/turnSteps.ts';
import { CardFace, ManaText } from './Card.tsx';
import { ColorKey, useColorKey } from './ColorKey.tsx';
import { Coach } from './Coach.tsx';
import { CardFlights } from './Flights.tsx';
import { BeforeCommit, glide, spotsIn, type Spots } from './Glide.tsx';
import { Impacts } from './Impacts.tsx';
import { CombatLines } from './CombatLines.tsx';
import { RewardScreen } from './RewardScreen.tsx';
import type { Lesson } from '../tutorial/lesson.ts';
import { currentTip } from '../tutorial/tips.ts';
import { GameLog, Inspector } from './Sidebar.tsx';
import { CardList, ExileList, Hand, OpponentZone, PlayerHeader, restrictedTitle, YourZone, type Mark, type ZoneHandlers } from './Zones.tsx';

/** How long a triggering card stays in the middle of the table. */
const SPOTLIGHT_MS = 2000;
/** How long a cast spell stays on screen before it has faded (user, 2026-11-10). */
const CAST_SHOW_MS = 4000;
/** How long the banner as a turn starts stays on screen. */
const TURN_BANNER_MS = 1600;

const sameTarget = (a: Target, b: Target) => JSON.stringify(a) === JSON.stringify(b);

/** Choosing targets one at a time from a list of complete target lists. */
interface Targeting {
  title: string;
  /** The actions to take for each complete choice. */
  choices: Action[][];
  /** The targets of each choice, parallel to `choices`. */
  targets: Target[][];
  chosen: Target[];
  /** What each target slot asks for, in order ("target Equipment you control"). */
  slots?: string[];
  /**
   * Each slot's legal choices, when there were too many combinations to list
   * (Twinflame, Aether Gale on a big board): any choice per slot may be picked,
   * the same object only once, and `choices[0]` is the play they go with.
   */
  slotOptions?: Target[][];
}

/** A small menu in the prompt bar: which ability, or which mode. */
interface Menu {
  /** `repeat`: a mode can be chosen more than once (counts instead of checkboxes); `pawprints`: each mode's {P}, `budget` the most {P}. */
  modes?: { labels: string[]; keys: string[]; choose: (key: string) => void; repeat?: boolean; pawprints?: number[]; budget?: number };
  title: string;
  options: { label: string; pick: () => void }[];
}

type ManaTap = Extract<Action, { type: 'ActivateManaAbility' }>;

/**
 * Something you've chosen that costs mana, waiting while you pick the mana
 * to pay with: the sources you click are only marked (`taps`, in order) and
 * can be unmarked; nothing is tapped until you confirm, then the taps and
 * the action go together (user, 2026-11-10: no automatic payment).
 */
interface Paying {
  title: string;
  action: Action;
  /** The cost as shown ("{2}{R}"). */
  cost: string;
  taps: ManaTap[];
  /** Floating mana you chose to keep rather than spend on this (rule 601.2h). */
  keep?: Partial<Record<ManaType, number>>;
}

/** The mana one marked or offered mana ability adds: "{G}{G}", or a chosen mix ("{U}{U}{R}": Vivi Ornitier). */
function tapManaText(s: GameState, t: ManaTap): string {
  if (t.mix) return t.mix.map((m) => `{${m}}`).join('');
  const c = s.cards[t.card]!;
  return `{${t.mana}}`.repeat(t.output === undefined && !t.grantedBy && !t.tapCreature ? manaAbilityAmount(c, defOf(c.defId), s) : 1);
}

/** A paid mana ability's menu line: "Pay {1}: add {U}{R}", or just "Add {C}{C}" when it costs no mana (repeated "for each": Elementalist's Palette, Uthros). */
function paidManaLabel(s: GameState, c: CardInstance, def: CardDefinition, output: number, payWith: number): string {
  const ability = def.manaAbility!;
  const cost = ability.paid!.costs[payWith] ?? '{0}';
  const made = (ability.paid!.outputs[output] ?? '').repeat(paidManaTimes(s, c));
  // Lilypad Village: "Spend this mana only to cast a creature spell." Secluded Courtyard: only for the type it chose.
  const title = ability.paidRestricted ? restrictedTitle(ability.paidRestricted, c.chosenOption) : undefined;
  const only = title ? ` (${title.charAt(0).toLowerCase()}${title.slice(1)})` : '';
  return cost === '{0}' ? `Add ${made}${only}` : `Pay ${cost}: add ${made}${only}`;
}

/** What an action costs right now, e.g. "{3}{R}" (commander tax and discounts included), as the engine lists it. */
function costText(s: GameState, action: Extract<Action, { type: 'CastSpell' | 'ActivateAbility' }>): string {
  const key = JSON.stringify(action);
  const options = action.type === 'CastSpell' ? spellOptions(s, action.player) : abilityOptions(s, action.player);
  const option = options.find((o) => JSON.stringify(o.action) === key);
  if (option) return formatManaCost(option.cost);
  const base = costBeforeConvoke(s, action);
  if (base) {
    const helped = action.type !== 'CastSpell' || !action.convoke?.length ? base
      : action.convokePays ? convokeAssignments(s, base, action.convoke.map((id) => s.cards[id]!)).find((w) => JSON.stringify(w.pays) === JSON.stringify(action.convokePays))?.rest ?? null
      : convokeCost(s, base, action.convoke.map((id) => s.cards[id]!));
    if (helped) return formatManaCost(helped);
  }
  return defOf(s.cards[action.card]!.defId).manaCost ?? '';
}

/**
 * The cost of the same play without convoke, from the engine's list: when the player chose other creatures for
 * convoke or escalate than the listed ones (or what they pay for), or an X past the listed ones (up to `xMax`):
 * each X adds the same as from the second-largest listed X to the largest.
 */
function costBeforeConvoke(s: GameState, action: Extract<Action, { type: 'CastSpell' | 'ActivateAbility' }>): ManaCost | undefined {
  const options = action.type === 'CastSpell' ? spellOptions(s, action.player) : abilityOptions(s, action.player);
  const strip = (a: Action) => {
    const { convoke: _c, convokePool: _cp, convokePays: _cpay, tapCreatures: _t, tapCreaturesPool: _tp, casualty: _cas, casualtyPool: _casp, x: _x, xMax: _xm, ...rest } = a as Extract<Action, { type: 'CastSpell' }> & { xMax?: number };
    return JSON.stringify(rest);
  };
  const same = strip(action);
  const peers = options.filter((o) => o.action.type === action.type && !(o.action.type === 'CastSpell' && o.action.convoke?.length) && strip(o.action) === same);
  let base = peers.find((o) => 'x' in o.action && o.action.x === action.x)?.cost;
  if (!base && action.x !== undefined) {
    const xOf = (o: (typeof peers)[number]) => ('x' in o.action ? o.action.x : undefined) ?? -1;
    const top = [...peers].sort((a, b) => xOf(b) - xOf(a))[0];
    const below = top && peers.find((o) => xOf(o) === xOf(top) - 1);
    if (top && below) base = { ...top.cost, generic: top.cost.generic + (top.cost.generic - below.cost.generic) * (action.x - xOf(top)) };
  }
  if (!base && action.x === undefined) base = peers[0]?.cost;
  return base;
}

/**
 * The texts of a modal spell's or ability's modes: its Oracle text bullets
 * when it has them, otherwise what each mode does, from its effects
 * (Inspirit: "put your choice of a +1/+1 counter or two charge counters").
 */
function modeLabels(defId: string, modes: readonly (readonly EffectSpec[])[] | undefined): string[] {
  // The Seasons' modes are "{P} — ..." lines.
  const bullets = (scryfallOf(defId)?.oracleText ?? '').split('\n').filter((l) => l.startsWith('•') || /^(\{P\})+ — /.test(l));
  return (modes ?? []).map((m, i) => bullets[i]?.replace(/^•\s*/, '') ?? (modeText(m) || `Mode ${i + 1}`));
}

export function Game({
  session,
  onQuit,
  onContinue,
  lesson,
  onLessonDone,
}: {
  session: GameSession;
  onQuit: () => void;
  /** After the game: Continue on the reward screen (Home, or back to the draft); onQuit otherwise. */
  onContinue?: () => void;
  /** Play this guided lesson on the board. */
  lesson?: Lesson;
  /** After the lesson: start the practice game. */
  onLessonDone?: () => void;
}) {
  const [lessonStep, setLessonStep] = useState(0);
  /** After the game: the reward screen is hidden to look at the final board. */
  const [boardOnly, setBoardOnly] = useState(false);
  const [dismissedTips, setDismissedTips] = useState<Set<string>>(new Set());
  const [tipsOn, setTipsOn] = useState(true);
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const [hovered, setHovered] = useState<InstanceId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [targeting, setTargeting] = useState<Targeting | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [paying, setPaying] = useState<Paying | null>(null);
  /** A card whose ability just triggered, shown large in the middle of the table for a moment. */
  const [spotlight, setSpotlight] = useState<{ key: number; card: InstanceId } | null>(null);
  /** The spell just cast, shown for 4 seconds, then it fades (a newer cast replaces it). */
  const [castShown, setCastShown] = useState<GameSession['casts'][number] | null>(null);
  /** The cast a newer one just replaced, fading out as the new one comes in. */
  const [castGone, setCastGone] = useState<GameSession['casts'][number] | null>(null);
  const castsSeen = useRef(session.casts.length);
  /** The banner as a turn starts ("Your turn", "Bot2's turn"), for a moment. */
  const [banner, setBanner] = useState<{ key: number; title: string; sub: string; yours: boolean; color: string } | null>(null);
  const turnSeen = useRef(session.state.turnNumber);
  const spotlighted = useRef(0);
  const [zoneView, setZoneView] = useState<{ player: PlayerId; zone: 'graveyard' | 'exile' } | null>(null);
  const [attackers, setAttackers] = useState<Map<InstanceId, PlayerId>>(new Map());
  // Attacking a planeswalker: the one chosen as the target for the next attackers, and which attackers go for which.
  const [targetPw, setTargetPw] = useState<InstanceId | null>(null);
  const [attackPw, setAttackPw] = useState<Map<InstanceId, InstanceId>>(new Map());
  const [defender, setDefender] = useState<PlayerId>(session.opponents[0]!);
  const [blocks, setBlocks] = useState<Map<InstanceId, InstanceId>>(new Map());
  const [pickedAttacker, setPickedAttacker] = useState<InstanceId | null>(null);
  const [busy, setBusy] = useState(false);
  const fourPlayers = session.opponents.length === 3;
  const [logOpen, setLogOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useColorKey();
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const notice = session.targetHistory[0];
  const timer = useRef<number | undefined>(undefined);

  const s = session.state;
  const view: GameView = session.view();
  const pending = s.pending;
  // The player whose decisions you make now: you, or the player you control this turn (rule 722).
  const ME = session.actor();
  const yourMove = pending.kind !== 'gameOver' && session.decidesNow() && !busy;

  const showError = (message: string) => {
    setError(message);
    window.setTimeout(() => setError(null), 3500);
  };

  /** Runs bots and automatic passes until the game needs you (or the game ends). */
  const run = useCallback(() => {
    window.clearTimeout(timer.current);
    if (pausedRef.current) { setBusy(false); refresh(); return; }
    for (let i = 0; i < 400; i++) {
      const step = session.advance();
      if (step === 'you' || step === 'over') {
        setBusy(false);
        refresh();
        return;
      }
      if (step === 'bot') {
        setBusy(true);
        refresh();
        timer.current = window.setTimeout(run, session.presentationDelayMs);
        return;
      }
    }
    // Many quiet steps in a row: let the screen update, then carry on.
    refresh();
    timer.current = window.setTimeout(run, 0);
  }, [session, refresh]);

  useEffect(() => {
    run();
    return () => window.clearTimeout(timer.current);
  }, [run]);

  // Online: the other player moved, or the server answered.
  useEffect(
    () =>
      session.subscribe((err) => {
        if (err) showError(err);
        run();
      }),
    [session, run],
  );

  // Show each triggering card for 2 seconds, one after another. If many trigger at once, only
  // the last few are shown so the spotlight doesn't fall far behind the game.
  useEffect(() => {
    if (spotlight) return;
    const queue = session.triggered;
    if (spotlighted.current < queue.length - 3) spotlighted.current = queue.length - 3;
    const next = queue[spotlighted.current];
    if (!next) return;
    spotlighted.current += 1;
    setSpotlight(next);
  });
  useEffect(() => {
    if (!spotlight) return;
    const t = window.setTimeout(() => setSpotlight(null), SPOTLIGHT_MS);
    return () => window.clearTimeout(t);
  }, [spotlight]);
  useEffect(() => {
    if (session.casts.length === castsSeen.current) return;
    castsSeen.current = session.casts.length;
    setCastGone(castShown);
    setCastShown(session.casts.at(-1) ?? null);
  });
  // The table's fixed pieces (the life totals, headers, hands of card backs, piles: data-glide) glide when the
  // layout around them changes (a taller prompt squeezes the seats), as the cards do, instead of jumping.
  const table = useRef<HTMLElement>(null);
  const tableBefore = useRef<Spots>(new Map());
  useLayoutEffect(() => {
    glide(table.current, tableBefore.current, { key: 'glide', resize: false });
    tableBefore.current = new Map();
  });
  useEffect(() => {
    if (!castGone) return;
    const t = window.setTimeout(() => setCastGone(null), 300);
    return () => window.clearTimeout(t);
  }, [castGone]);
  useEffect(() => {
    if (!castShown) return;
    const t = window.setTimeout(() => setCastShown(null), CAST_SHOW_MS);
    return () => window.clearTimeout(t);
  }, [castShown]);
  // A new turn: its banner, for a moment (not for the turn the board opened on).
  useEffect(() => {
    if (s.turnNumber === turnSeen.current) return;
    turnSeen.current = s.turnNumber;
    if (s.pending.kind === 'gameOver') return;
    const controlledBy = (s.turnControl ?? []).find((t) => t.turn === s.turnNumber && t.player === s.activePlayer)?.by ?? null;
    setBanner({ key: s.turnNumber, ...turnBanner({ active: s.activePlayer, you: YOU, turn: s.turnNumber, controlledBy }), yours: s.activePlayer === YOU, color: seatColor(view, s.activePlayer) });
  });
  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => setBanner(null), TURN_BANNER_MS);
    return () => window.clearTimeout(t);
  }, [banner]);
  // Your move: the browser tab says so too (another tab or window may be in front).
  useEffect(() => {
    const base = 'Project Nexus';
    document.title = yourMove ? `● Your move · ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [yourMove]);

  // Any change of decision clears half-made selections.
  // Two card choices in a row (Expressive Iteration: one for your hand, then one for the bottom) are different decisions too.
  const choiceKey = pending.kind === 'chooseCards' ? `${pending.purpose}:${pending.cards.join(',')}` : pending.kind === 'chooseCopyTargets' ? `copy:${pending.copy}` : '';
  const decisionKey = `${s.turnNumber}|${s.step}|${pending.kind}|${choiceKey}|${s.stack.length}|${s.triggerQueue.length}|${s.nextId}|${s.combat?.damageStep ?? ''}`;
  const [bottomPicks, setBottomPicks] = useState<InstanceId[]>([]);
  useEffect(() => {
    setBottomPicks([]);
    setTargeting(null);
    setMenu(null);
    setPaying(null);
    session.holdPriority = false;
    // Creatures that must attack (goaded, "attacks each combat if able") start selected, aimed at a player they may attack.
    let required = new Map<InstanceId, PlayerId>();
    if (pending.kind === 'declareAttackers' && pending.player === YOU) {
      try { required = new Map(completeRequiredAttacks(s, YOU, []).flatMap((a) => (s.players[a.defender] ? [[a.attacker, a.defender] as [InstanceId, PlayerId]] : []))); } catch { /* keep the empty selection */ }
    }
    setAttackers(required);
    setTargetPw(null);
    setAttackPw(new Map());
    setBlocks(new Map());
    setPickedAttacker(null);
  }, [decisionKey]);

  const step = lesson?.steps[lessonStep];
  const submit = (actions: Action[]) => {
    if (step) {
      // Only the move this step teaches (mana taps are always fine).
      const main = actions.filter((a) => a.type !== 'ActivateManaAbility').at(-1);
      if (main && !step.allows?.(main, s)) {
        showError(step.hint ?? 'Read the coach panel, then press Next.');
        return;
      }
    }
    const err = session.submit(actions);
    if (err) {
      showError(err);
      refresh();
      return;
    }
    setError(null);
    if (session.presentationDelayMs && !pausedRef.current) {
      setBusy(true); refresh(); window.clearTimeout(timer.current);
      timer.current = window.setTimeout(run, session.presentationDelayMs);
    } else run();
  };

  useEffect(() => {
    if (step?.done?.(s)) setLessonStep((i) => i + 1);
  });

  const plays = useMemo(
    () => (yourMove && pending.kind === 'priority' ? session.plays() : []),
    // `s` changes with every action, which is when the plays change.
    [session, yourMove, pending.kind, s],
  );
  const playsFor = (id: InstanceId) => plays.filter((p) => p.card === id);
  const legal = useMemo(() => (yourMove ? session.legal() : []), [session, yourMove, s]);

  // Trigger targets are chosen the same way as spell targets.
  const triggerTargeting: Targeting | null = useMemo(() => {
    if (!yourMove || (pending.kind !== 'chooseTargets' && pending.kind !== 'chooseCopyTargets')) return null;
    const choices = legal.filter((a): a is Extract<Action, { type: 'ChooseTargets' }> => a.type === 'ChooseTargets');
    if (pending.kind === 'chooseCopyTargets') {
      return {
        title: pending.change ? `${cardName(s, pending.source)}: choose its new target` : `${cardName(s, pending.source)}: choose targets for the copy (pick the same ones to keep them)`,
        choices: choices.map((a) => [a]),
        targets: choices.map((a) => a.targets),
        chosen: [],
        ...(choices[0] ? { slots: targetSlotEffects(s, choices[0]).map(targetDescription) } : {}),
      };
    }
    const t = s.triggerQueue[0]!;
    const open = choices.find((a) => a.targetSlots);
    return {
      title: `${cardName(s, t.source)}: ${triggerText(queuedTriggerSpec(s, t))}`,
      choices: open ? [[open]] : choices.map((a) => [a]),
      targets: choices.map((a) => a.targets),
      chosen: [],
      ...(choices[0] ? { slots: targetSlotEffects(s, choices[0]).map(targetDescription) } : {}),
      ...(open?.targetSlots ? { slotOptions: open.targetSlots } : {}),
    };
  }, [yourMove, pending, legal, s]);
  const activeTargeting = targeting ?? triggerTargeting;
  const [triggerChosen, setTriggerChosen] = useState<Target[]>([]);
  // Targets are picked, then confirmed: a misclick doesn't go through (which of `choices` the picks make up).
  const [confirmingTargets, setConfirmingTargets] = useState<number | null>(null);
  useEffect(() => {
    setTriggerChosen([]);
    setConfirmingTargets(null);
  }, [decisionKey]);
  useEffect(() => {
    if (!targeting) setConfirmingTargets(null);
  }, [targeting]);
  const chosen = targeting ? targeting.chosen : triggerChosen;

  const remaining = activeTargeting
    ? activeTargeting.targets.map((ts, i) => ({ ts, i })).filter(({ ts }) => chosen.every((c, j) => sameTarget(c, ts[j]!)))
    : [];
  const nextOptions: Target[] = [];
  const slotOptions = activeTargeting?.slotOptions;
  if (slotOptions) {
    // Slot by slot: anything legal for this slot that isn't already picked (a "none" may repeat).
    for (const t of slotOptions[chosen.length] ?? []) if (t.kind === 'none' || !chosen.some((c) => sameTarget(c, t))) nextOptions.push(t);
  } else for (const { ts } of remaining) {
    const t = ts[chosen.length];
    if (t && !nextOptions.some((o) => sameTarget(o, t))) nextOptions.push(t);
  }
  // Targets that aren't on the battlefield (cards in graveyards) are picked from a list.
  const offBoardOptions = nextOptions
    .filter((t): t is Extract<Target, { kind: 'card' }> => t.kind === 'card' && s.cards[t.card]?.zone !== 'battlefield')
    .map((t) => t.card);

  const pickTarget = (t: Target) => {
    if (!activeTargeting || confirmingTargets !== null) return;
    const next = [...chosen, t];
    const done = activeTargeting.slotOptions
      ? (next.length === activeTargeting.slotOptions.length ? { i: 0 } : undefined)
      : remaining.find(({ ts }) => ts.length === next.length && ts.every((x, j) => sameTarget(x, next[j]!)));
    if (targeting) setTargeting({ ...targeting, chosen: next });
    else setTriggerChosen(next);
    // Every target is picked: show them and wait for Confirm.
    if (done) setConfirmingTargets(done.i);
  };
  const confirmTargets = () => {
    if (!activeTargeting || confirmingTargets === null) return;
    const listed = activeTargeting.choices[confirmingTargets]!;
    const picked = chosen;
    // The picked targets go on the play (they may be a combination that wasn't listed).
    const { targetSlots: _slots, ...base } = listed.at(-1)! as Action & { targetSlots?: unknown };
    const action = ('targets' in base ? { ...base, targets: picked } : base) as Action;
    setConfirmingTargets(null);
    const forSpell = !!targeting;
    setTargeting(null);
    const go = (division?: number[]) => {
      const final = (division ? { ...action, division } : action) as Action;
      const actions = [...listed.slice(0, -1), final];
      // A spell or ability you're playing still needs paying for; a trigger's targets are just submitted.
      if (forSpell && 'card' in final) pay({ taps: actions.slice(0, -1), action: final, targets: picked }, `${cardName(s, final.card)}${picked.some((x) => x.kind !== 'none') ? ` → ${picked.filter((x) => x.kind !== 'none').map((x) => targetLabel(view, x)).join(', ')}` : ''}`);
      else submit(actions);
    };
    // "Divided as you choose among any number of targets" (Fury, Magma Opus, Grove's Bounty): the split is announced
    // with the targets (rules 601.2d, 603.3d), one target at a time; the last gets what's left.
    const div = actionDivision(s, action);
    if (!div || div.slots.length < 2 || div.total <= div.slots.length) { go(); return; }
    const what = div.counters ? '+1/+1 counters' : 'damage';
    const name = 'card' in action ? cardName(s, action.card) : s.triggerQueue[0] ? cardName(s, s.triggerQueue[0].source) : 'Divide';
    const pickNext = (given: number[]) => {
      const left = div.total - given.reduce((a, b) => a + b, 0);
      const slotsLeft = div.slots.length - given.length;
      if (slotsLeft <= 1) {
        const amounts = [...given, left];
        const division = picked.map((_, i) => (div.slots.includes(i) ? amounts[div.slots.indexOf(i)]! : 0));
        setMenu(null);
        go(division);
        return;
      }
      const most = left - (slotsLeft - 1);
      const target = picked[div.slots[given.length]!]!;
      setMenu({
        title: `${name}: how much ${what} to ${targetLabel(view, target)}? (${left} of ${div.total} left to divide)`,
        options: Array.from({ length: most }, (_, i) => most - i).map((n) => ({ label: String(n), pick: () => pickNext([...given, n]) })),
      });
    };
    pickNext([]);
  };
  const changeTargets = () => {
    setConfirmingTargets(null);
    if (targeting) setTargeting({ ...targeting, chosen: [] });
    else setTriggerChosen([]);
  };

  /**
   * Pays for a chosen play: a spell or ability with a mana cost waits while
   * you pick the mana to pay with and confirm it (always, even when floating
   * mana covers it). Free ones go at once.
   */
  const pay = (choice: PlayChoice, title: string) => {
    const { action } = choice;
    if (action.type !== 'CastSpell' && action.type !== 'ActivateAbility') {
      // Foretell and suspend: their lands are tapped with them.
      submit([...choice.taps, action]);
      return;
    }
    const cost = costText(s, action);
    if (!/[1-9WUBRGCSX]/.test(cost.replace(/\{0\}/g, ''))) {
      submit([action]);
      return;
    }
    startPaying({ title, action, cost, taps: [] });
  };

  const startPaying = (p: Paying) => {
    session.holdPriority = true;
    setPaying(p);
  };

  const stopPaying = () => {
    setPaying(null);
    session.holdPriority = false;
  };

  /** The game as it would be after the marked taps (they aren't made until you confirm). */
  const planned = paying ? applyAll(s, paying.taps) : null;
  const planState = planned && !('error' in planned) ? planned.state : s;
  /** The payment as it goes to the engine: with the floating mana you're keeping. */
  const payingAction = paying ? withKeptMana(paying.action, paying.keep ?? {}, planState.players[ME]!.manaPool) as Action : null;
  const canConfirm = !!paying && session.canSubmit([...paying.taps, payingAction!]);

  /** Marks a mana ability to use for the payment. */
  const markTap = (tap: ManaTap) => {
    if (!paying) return;
    setPaying({ ...paying, taps: [...paying.taps, tap] });
  };

  /** Unmarks a source's taps (and any later ones that only worked because of them). */
  const unmarkSource = (id: InstanceId) => {
    if (!paying) return;
    const kept: ManaTap[] = [];
    for (const t of paying.taps) {
      if (t.card === id || t.tapCreature === id || t.sacrifice === id) continue;
      if (!('error' in applyAll(s, [...kept, t]))) kept.push(t);
    }
    setPaying({ ...paying, taps: kept });
  };

  /** Tapping a source for mana outside a payment: it floats until the step ends. */
  const tapForMana = (tap: ManaTap) => {
    const err = session.submit([tap]);
    if (err) {
      showError(err);
      refresh();
      return;
    }
    run();
  };

  /** Offer each legal mana ability, including a Relic's choice of creature to tap. While paying, choosing one marks it. */
  const useManaSource = (id: InstanceId) => {
    const actions = (paying ? manaAbilityActions(planState, ME) : getLegalActions(s)).filter((a): a is ManaTap => a.type === 'ActivateManaAbility' && a.card === id
      && !(paying?.action.type === 'CastSpell' && [...(paying.action.tapCreatures ?? []), ...(paying.action.convoke ?? [])].some((t) => t === id || t === a.sacrifice || t === a.tapCreature)));
    if (actions.length === 0) return showError(paying ? 'That source has no mana left to give for this.' : 'That source can’t make mana right now.');
    const def = defOf(s.cards[id]!.defId);
    const go = (a: ManaTap) => {
      setMenu(null);
      if (paying) markTap(a);
      else tapForMana(a);
    };
    // A paid mana ability ("{1}, {T}: Add {U}{B}"): you choose which floating mana pays its cost (rule 601.2h).
    const choose = (a: ManaTap) => {
      const cost = a.output !== undefined ? def.manaAbility?.paid?.costs[a.payWith ?? 0] : undefined;
      const pool = (paying ? planState : s).players[ME]!.manaPool;
      const ways = cost ? paymentChoices(pool, parseManaCost(cost)) : [];
      if (ways.length < 2) return go(a);
      const symbols = (m: Partial<Record<ManaType, number>>) => MANA_TYPES.flatMap((t) => Array.from({ length: m[t] ?? 0 }, () => `{${t}}`)).join('');
      setMenu({
        title: `${cardName(s, id)}: pay ${cost} with which mana?`,
        options: ways.map((spent, i) => ({
          label: `Spend ${symbols(spent)}`,
          // The first way is the engine's own; any other keeps the rest floating.
          pick: () => go(i === 0 ? a : { ...a, keepMana: Object.fromEntries(MANA_TYPES.filter((t) => pool[t] - (spent[t] ?? 0) > 0).map((t) => [t, pool[t] - (spent[t] ?? 0)])) }),
        })),
      });
    };
    // Thornvault Forager: "{T}, Forage: Add two mana in any combination of colors": how to forage, then which mana.
    const foraging = actions.filter((a) => !!a.costCards?.length);
    const forageMenu = () => {
      const colors = (costCards: InstanceId[], from: ManaTap[]) => setMenu({
        title: `${cardName(s, id)}: add which mana?`,
        options: from.map((a) => ({ label: paidManaLabel(s, s.cards[id]!, def, a.output!, a.payWith ?? 0), pick: () => choose({ ...a, costCards }) })),
      });
      const triple = foraging.filter((a) => a.costCards!.length === 3);
      const pickNext = (chosen: InstanceId[]) => {
        if (chosen.length >= 3) { colors(chosen, triple); return; }
        setMenu({
          title: `${cardName(s, id)}: forage. Exile which card from your graveyard? (${chosen.length + 1} of 3)`,
          options: (triple[0]?.costPool ?? []).filter((k) => !chosen.includes(k)).map((k) => ({ label: cardName(s, k), pick: () => pickNext([...chosen, k]) })),
        });
      };
      const foods = [...new Set(foraging.filter((a) => a.costCards!.length === 1).map((a) => a.costCards![0]!))];
      setMenu({
        title: `${cardName(s, id)}: forage (exile three cards from your graveyard or sacrifice a Food)`,
        options: [
          ...groupTokenCards(foods, (k) => tokenStackKey(s, k)).map((g) => ({
            label: `Sacrifice ${cardName(s, g.id)}${g.members.length > 1 ? ` (${g.members.length})` : ''}`,
            pick: () => colors([g.members[0]!], foraging.filter((a) => a.costCards!.length === 1 && a.costCards![0] === g.members[0])),
          })),
          ...(triple.length ? [{ label: 'Exile three cards from your graveyard', pick: () => pickNext([]) }] : []),
        ],
      });
    };
    // Baylen, the Haymaker: "Tap two untapped tokens you control": which ones (identical tokens ask "how many"), then the color.
    const tapping = def.manaAbility?.tapPermanents;
    if (tapping) {
      const pool = actions[0]!.costPool ?? actions[0]!.costCards ?? [];
      const what = tapping.filter.token ? 'token' : 'permanent';
      const colors = (costCards: InstanceId[]) => setMenu({
        title: `${cardName(s, id)}: add which mana?`,
        options: actions.map((a) => ({ label: `Add {${a.mana}}`, pick: () => go({ ...a, costCards }) })),
      });
      const pickNext = (chosen: InstanceId[]) => {
        if (chosen.length >= tapping.count) { colors(chosen); return; }
        setMenu({
          title: `${cardName(s, id)}: tap which ${what}? (${chosen.length + 1} of ${tapping.count})`,
          options: groupTokenCards(pool.filter((k) => !chosen.includes(k)), (k) => tokenStackKey(s, k)).map((g) => ({
            label: g.members.length > 1 ? `${cardName(s, g.id)} (${g.members.length})` : cardName(s, g.id),
            pick: () => {
              const most = Math.min(g.members.length, tapping.count - chosen.length);
              if (most <= 1) { pickNext([...chosen, g.members[0]!]); return; }
              setMenu({
                title: `${cardName(s, id)}: tap how many ${cardName(s, g.id)}?`,
                options: Array.from({ length: most }, (_, i) => i + 1).map((n) => ({ label: String(n), pick: () => pickNext([...chosen, ...g.members.slice(0, n)]) })),
              });
            },
          })),
        });
      };
      // Only as many as it needs: nothing to choose.
      if (pool.length <= tapping.count) colors(pool.slice(0, tapping.count));
      else pickNext([]);
      return;
    }
    if (actions.length === 1) return choose(actions[0]!);
    setMenu({
      title: `${cardName(s, id)}: add which mana?`,
      options: [
        ...(foraging.length ? [{ label: 'Forage: add two mana in any combination of colors', pick: forageMenu }] : []),
        ...actions.filter((a) => !a.tapCreature && !a.costCards?.length).map((a) => ({
          label: a.output !== undefined ? paidManaLabel(s, s.cards[id]!, def, a.output, a.payWith ?? 0)
            : a.sacrifice && def.manaAbility?.tapAnother ? `Tap ${cardName(s, a.sacrifice)}: add {${a.mana}}`
            : a.sacrifice && def.manaAbility?.exileFromGraveyard ? `Exile ${cardName(s, a.sacrifice)} from your graveyard: add ${tapManaText(s, a)}`
            : a.sacrifice ? `Sacrifice ${cardName(s, a.sacrifice)}: add ${tapManaText(s, a)}`
            : `Add ${tapManaText(s, a)}${a.grantedBy ? ` via ${cardName(s, a.grantedBy)}` : ''}`,
          pick: () => choose(a),
        })),
        ...[...new Set(actions.flatMap((a) => a.tapCreature ? [a.tapCreature] : []))].map((creature) => ({
          label: `Tap ${cardName(s, creature)} for mana`,
          pick: () => setMenu({
            title: `Tap ${cardName(s, creature)}: choose a color`,
            options: actions.filter((a) => a.tapCreature === creature).map((a) => ({
              label: `Add {${a.mana}}`, pick: () => choose(a),
            })),
          }),
        })),
      ],
    });
  };

  /** Taps the marked sources and makes the play, all at once. */
  const confirmPayment = () => {
    if (!paying || !payingAction) return;
    const actions = [...paying.taps, payingAction];
    stopPaying();
    submit(actions);
  };

  /**
   * Starts doing one play: choose its mode or modes if there's a choice, then
   * targets if needed. `modeKey` is the chosen modes joined with "+".
   */
  const startPlay = (play: CardPlay, modeKey?: string, costKey?: string, countKey?: number) => {
    const first = play.choices[0]?.action;
    const def = spellDefinition(defOf(s.cards[play.card]!.defId), first?.type === 'CastSpell' && first.adventure);
    const keyOf = (c: PlayChoice) => c.modes?.join('+');
    const keys = [...new Set(play.choices.map(keyOf).filter((k): k is string => k !== undefined))];
    if (modeKey === undefined && keys.length > 1) {
      const labels = modeLabels(def.id, def.modes);
      const how = def.chooseModes
        ? def.chooseModes.pawprints
          ? `choose up to ${def.chooseModes.max} {P} worth of modes (the same mode more than once if you like)`
          : def.chooseModes.maxWithCommander !== undefined && keys.some((k) => k.includes('+'))
          ? 'choose one, or both (you control a commander)'
          : def.chooseModes.min === def.chooseModes.max
          ? `choose ${def.chooseModes.min}`
          : `choose ${def.chooseModes.min} or more`
        : 'choose one';
      setMenu({
        title: `${def.name}: ${how}`,
        ...(def.chooseModes
          ? { modes: { labels, keys, choose: (key: string) => startPlay(play, key), ...(def.chooseModes.repeat ? { repeat: true } : {}), ...(def.chooseModes.pawprints ? { pawprints: def.chooseModes.pawprints, budget: def.chooseModes.max } : {}) } }
          : {}),
        options: def.chooseModes ? [] : keys.map((k) => ({
          label: k
            .split('+')
            .map((m) => labels[Number(m)] ?? `Mode ${Number(m) + 1}`)
            .join(' + '),
          pick: () => startPlay(play, k),
        })),
      });
      return;
    }
    // Escalate, then convoke: choose which creatures to tap (identical tokens ask "how many").
    const inMode = play.choices.filter((c) => modeKey === undefined || keyOf(c) === modeKey);
    const casts = inMode.map((c) => c.action).filter((a): a is Extract<Action, { type: 'CastSpell' }> => a.type === 'CastSpell');
    const escalating = casts.find((a) => !!a.tapCreaturesPool && !!a.tapCreatures);
    const convoking = escalating ? undefined : casts.find((a) => !!a.convokePool && !!a.convoke?.length);
    const choosing = escalating
      ? { field: 'tapCreatures' as const, pool: escalating.tapCreaturesPool!, need: escalating.tapCreatures!.length, verb: 'tap which creature to escalate' }
      : convoking ? { field: 'convoke' as const, pool: convoking.convokePool!, need: convoking.convoke!.length, verb: 'convoke with which creature' } : undefined;
    if (choosing) {
      const { field, pool, need, verb } = choosing;
      const finish = (chosen: InstanceId[]) => startPlay({ ...play, choices: withChosenCreatures(inMode, chosen, field) }, modeKey);
      const pickNext = (chosen: InstanceId[]) => {
        if (chosen.length >= need) { finish(chosen); return; }
        const left = pool.filter((id) => !chosen.includes(id));
        setMenu({
          title: `${def.name}: ${verb}? (${chosen.length + 1} of ${need})`,
          options: groupTokenCards(left, (id) => tokenStackKey(s, id)).map((g) => ({
            label: g.members.length > 1 ? `${cardName(s, g.id)} (${g.members.length})` : cardName(s, g.id),
            pick: () => {
              const most = Math.min(g.members.length, need - chosen.length);
              if (most <= 1) { pickNext([...chosen, g.members[0]!]); return; }
              setMenu({
                title: `${def.name}: tap how many ${cardName(s, g.id)}?`,
                options: Array.from({ length: most }, (_, i) => i + 1).map((n) => ({ label: String(n), pick: () => pickNext([...chosen, ...g.members.slice(0, n)]) })),
              });
            },
          })),
        });
      };
      pickNext([]);
      return;
    }
    // Convoke (rule 702.51a): the player says what each creature pays for, when there's more than one way.
    const assigning = casts.find((a) => !!a.convoke?.length && !a.convokePool && !a.convokePays);
    const base = assigning && costBeforeConvoke(s, assigning);
    const ways = assigning && base ? convokeAssignments(s, base, assigning.convoke!.map((id) => s.cards[id]!)) : [];
    if (assigning && ways.length > 1) {
      const chosen = assigning.convoke!;
      setMenu({
        title: `${def.name}: what do the convoking creatures pay for?`,
        options: ways.map((w, i) => ({
          label: convokeWayLabel(chosen.map((id) => cardName(s, id)), w.pays, formatManaCost(w.rest)),
          // The planned mana taps were for the first way (colored symbols first); another way leaves other mana to pay.
          pick: () => startPlay({ ...play, choices: withConvokePays(play.choices, chosen, w.pays, i > 0) }, modeKey, costKey, countKey),
        })),
      });
      return;
    }
    // A discard or sacrifice cost: choose which card pays it.
    const costOf = (c: PlayChoice) => JSON.stringify('costCards' in c.action ? (c.action.costCards ?? []) : []);
    const forMode = play.choices.filter((c) => modeKey === undefined || keyOf(c) === modeKey);
    const costKeys = [...new Set(forMode.map(costOf))];
    // Forage (rule 701.61: Feed the Cycle, Camellia): sacrifice a Food, or exile three graveyard cards chosen one at a
    // time (any three: the engine checks them), or pay the mana instead.
    // Osteomancer Adept: a creature card cast from the graveyard by foraging.
    const forageCast = forMode.some((c) => c.action.type === 'CastSpell' && !!c.action.forageCast);
    const forageCost = play.kind === 'ability' ? !!activatedAbilities(def)[play.ability ?? -1]?.cost.forage : !!def.additionalCost?.forage || forageCast;
    const forageTriple = forMode.map((c) => c.action).find((a): a is Extract<Action, { type: 'CastSpell' | 'ActivateAbility' }> => (a.type === 'CastSpell' || a.type === 'ActivateAbility') && !!a.costPool && a.costCards?.length === 3);
    if (costKey === undefined && forageCost) {
      const ways = costKeys.map((k) => JSON.parse(k) as InstanceId[]);
      const pickNext = (chosen: InstanceId[]) => {
        if (chosen.length >= 3) { startPlay(play, modeKey, JSON.stringify(chosen)); return; }
        setMenu({
          title: `${def.name}: forage. Exile which card from your graveyard? (${chosen.length + 1} of 3)`,
          options: forageTriple!.costPool!.filter((id) => !chosen.includes(id)).map((id) => ({ label: cardName(s, id), pick: () => pickNext([...chosen, id]) })),
        });
      };
      setMenu({
        title: `${def.name}: forage (exile three cards from your graveyard or sacrifice a Food)`,
        options: [
          ...groupTokenCards(ways.filter((w) => w.length === 1).map((w) => w[0]!), (id) => tokenStackKey(s, id)).map((g) => ({
            label: `Sacrifice ${cardName(s, g.id)}${g.members.length > 1 ? ` (${g.members.length})` : ''}`,
            pick: () => startPlay(play, modeKey, JSON.stringify([g.members[0]!])),
          })),
          ...(forageTriple ? [{ label: 'Exile three cards from your graveyard', pick: () => pickNext([]) }] : []),
          // Without foraging: the "or pay" mana instead, or another way to cast it from the graveyard (Muldrotha).
          ...(ways.some((w) => w.length === 0) ? [{ label: def.additionalCost?.orMana ? `Pay ${def.additionalCost.orMana} instead` : 'Cast it without foraging', pick: () => startPlay(play, modeKey, '[]') }] : []),
        ],
      });
      return;
    }
    // Escape: exile any other cards from your graveyard, chosen one at a time (the engine checks the set).
    const pooled = forageCost ? undefined : forMode.map((c) => c.action).find((a): a is Extract<Action, { type: 'CastSpell' }> => a.type === 'CastSpell' && !!a.costPool);
    if (costKey === undefined && pooled?.costPool) {
      const need = pooled.costCards?.length ?? 0;
      // What happens to the chosen cards: Group Project taps creatures, sacrifice-X sacrifices them, escape and Stoneglider exile.
      const fromGraveyard = s.cards[pooled.card]?.zone === 'graveyard';
      const verb = def.flashbackTapCreatures && fromGraveyard ? 'tap which creature' : def.additionalCost?.sacrificeX ? `sacrifice which ${def.additionalCost.sacrificeX.types?.length === 1 && def.additionalCost.sacrificeX.types[0] === 'creature' ? 'creature' : 'permanent'}` : 'exile which card from your graveyard';
      const pickNext = (chosen: InstanceId[]) => {
        if (chosen.length >= need) { startPlay(play, modeKey, JSON.stringify(chosen)); return; }
        setMenu({
          title: `${def.name}: ${verb}? (${chosen.length + 1} of ${need})`,
          options: pooled.costPool!.filter((id) => !chosen.includes(id)).map((id) => ({ label: cardName(s, id), pick: () => pickNext([...chosen, id]) })),
        });
      };
      // Soaring Stoneglider: exile the cards, or pay the mana instead.
      if (costKeys.includes('[]') && def.additionalCost?.orMana) {
        setMenu({
          title: `${def.name}: pay its additional cost`,
          options: [
            { label: `Exile ${need} cards from your graveyard`, pick: () => pickNext([]) },
            { label: `Pay ${def.additionalCost.orMana} instead`, pick: () => startPlay(play, modeKey, '[]') },
          ],
        });
        return;
      }
      pickNext([]);
      return;
    }
    // Heirloom Epic: "you may tap an untapped creature you control rather than pay that mana": how many, then which
    // (identical tokens ask "how many"; any of the legal action's `costPool` may be tapped).
    const tapForMana = play.kind === 'ability' && !!activatedAbilities(def)[play.ability ?? -1]?.cost.tapCreaturesForMana;
    if (costKey === undefined && tapForMana && costKeys.length > 1) {
      const pool = forMode.map((c) => c.action).find((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && !!a.costPool)?.costPool;
      const counts = costKeys.map((k) => (JSON.parse(k) as InstanceId[]).length);
      const pickNext = (chosen: InstanceId[], need: number) => {
        if (chosen.length >= need) { startPlay(play, modeKey, JSON.stringify(chosen)); return; }
        setMenu({
          title: `${def.name}: tap which creature? (${chosen.length + 1} of ${need})`,
          options: groupTokenCards(pool!.filter((k) => !chosen.includes(k)), (k) => tokenStackKey(s, k)).map((g) => ({
            label: g.members.length > 1 ? `${cardName(s, g.id)} (${g.members.length})` : cardName(s, g.id),
            pick: () => {
              const most = Math.min(g.members.length, need - chosen.length);
              if (most <= 1) { pickNext([...chosen, g.members[0]!], need); return; }
              setMenu({
                title: `${def.name}: tap how many ${cardName(s, g.id)}?`,
                options: Array.from({ length: most }, (_, i) => i + 1).map((n) => ({ label: String(n), pick: () => pickNext([...chosen, ...g.members.slice(0, n)], need) })),
              });
            },
          })),
        });
      };
      setMenu({
        title: `${def.name}: tap creatures you control rather than pay {1} each?`,
        options: costKeys.map((k, i) => ({
          label: counts[i] === 0 ? 'Pay all the mana' : `Tap ${counts[i]} creature${counts[i] === 1 ? '' : 's'}`,
          pick: () => (counts[i] === 0 || !pool ? startPlay(play, modeKey, k) : pickNext([], counts[i]!)),
        })),
      });
      return;
    }
    if (costKey === undefined && costKeys.length > 1) {
      const ability = play.kind === 'ability' ? activatedAbilities(def)[play.ability ?? -1] : undefined;
      const spellSacrifice = play.kind !== 'ability' && (!!def.additionalCost?.sacrifice || !!def.kickerSacrifice);
      const cost = ability?.cost;
      // Daze and Force of Will: their alternative costs return a permanent or exile a card from your hand.
      const viaAlternative = forMode.some((c) => c.action.type === 'CastSpell' && !!c.action.alternative);
      const verb = viaAlternative && def.alternativeCost?.returnToHand ? 'return to your hand'
        : viaAlternative && def.alternativeCost?.exileFromHand ? 'exile from your hand'
        : cost?.crew !== undefined ? 'tap to crew with'
        : cost?.station ? 'tap to station with'
        : cost?.tapUntapped ? 'tap'
        : cost?.exileGraveyard ? 'exile from your graveyard'
        : cost?.returnToHand || cost?.returnUnblockedAttacker || (def.kickerReturnsToHand && spellSacrifice) ? 'return to your hand'
        : cost?.removeCounter?.from ? 'remove counters from'
        : cost?.sacrifice || spellSacrifice ? 'sacrifice'
        : 'discard';
      // No sacrifice: paying the mana instead ("or pay {2}"), or not kicking.
      const none = def.additionalCost?.orMana ? `Pay ${def.additionalCost.orMana} instead` : def.kickerSacrifice ? 'Don’t kick it' : 'None';
      // The Infamous Cruelclaw: "by discarding a card rather than paying its mana cost".
      const byDiscarding = play.kind !== 'ability' && !!s.cards[play.card]?.castPermission?.discardCost;
      setMenu({
        title: byDiscarding && verb === 'discard' ? `${def.name}: discard which card rather than pay its mana cost?` : `${def.name}: ${verb} which card?`,
        options: costKeys.map((k) => ({
          label: (JSON.parse(k) as InstanceId[]).map((id) => cardName(s, id)).join(', ') || none,
          pick: () => startPlay(play, modeKey, k),
        })),
      });
      return;
    }
    const chosenCost = costKey !== undefined ? (JSON.parse(costKey) as InstanceId[]) : undefined;
    const forCost = forageCost && chosenCost?.length === 3
      // Every target choice that forages from the graveyard, with the three cards chosen.
      ? withForageCards(forMode, chosenCost)
      : pooled?.costPool && costKey !== undefined && costKey !== '[]'
      ? forMode.map((c) => (c.action.type === 'CastSpell' ? { ...c, action: { ...c.action, costCards: JSON.parse(costKey) as InstanceId[] } } : c))
      // Heirloom Epic: the way that taps as many creatures, with the ones chosen.
      : tapForMana && costKey !== undefined && costKey !== '[]'
      ? forMode.filter((c) => (JSON.parse(costOf(c)) as InstanceId[]).length === (JSON.parse(costKey) as InstanceId[]).length).map((c) => (c.action.type === 'ActivateAbility' ? { ...c, action: { ...c.action, costCards: JSON.parse(costKey) as InstanceId[] } } : c))
      : forMode.filter((c) => costKey === undefined || costOf(c) === costKey);
    // Casualty (Silverquill, rule 702.153a): "As you cast that spell, you may sacrifice a creature with power N or greater";
    // if you do, the spell's own trigger copies it. Identical tokens show once; choosing the stack sacrifices one of them.
    const casualtyCast = forCost.map((c) => c.action).find((a): a is Extract<Action, { type: 'CastSpell' }> => a.type === 'CastSpell' && !!a.casualtyPool);
    if (casualtyCast) {
      const finish = (chosen: InstanceId | null) => startPlay({ ...play, choices: withCasualty(play.choices, chosen) }, modeKey, costKey, countKey);
      setMenu({
        title: `${def.name}: casualty. You may sacrifice a creature as you cast it; if you do, it’s copied.`,
        options: [
          { label: 'Don’t sacrifice', pick: () => finish(null) },
          ...groupTokenCards(casualtyCast.casualtyPool!, (id) => tokenStackKey(s, id)).map((g) => ({
            label: `Sacrifice ${cardName(s, g.id)}${g.members.length > 1 ? ` (${g.members.length})` : ''}`,
            pick: () => finish(g.members[0]!),
          })),
        ],
      });
      return;
    }
    // "Remove X counters" (Moxite Refinery), "remove three counters from among" (Tekuthal): which counters (rule 118.3).
    const removing = forCost.map((c) => c.action).find((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && !!a.counterPool && !!a.counterRemovals);
    if (removing) {
      const pool = removing.counterPool!, need = removing.counterRemovals!.length;
      const finish = (chosen: CounterRemoval[]) => startPlay({ ...play, choices: withCounterRemovals(play.choices, chosen) }, modeKey, costKey, countKey);
      const pickNext = (chosen: CounterRemoval[]) => {
        const left = countersLeft(pool, chosen);
        // Done, or only one kind on one permanent left: the rest come from it.
        if (chosen.length >= need || left.length === 1) {
          finish([...chosen, ...Array.from({ length: Math.max(0, need - chosen.length) }, () => ({ card: left[0]!.card, kind: left[0]!.kind }))]);
          return;
        }
        setMenu({
          title: `${def.name}: remove which counters? (${chosen.length} of ${need} chosen)`,
          options: left.map((e) => ({
            label: `${e.kind} counter${e.count === 1 ? '' : 's'} on ${cardName(s, e.card)} (${e.count})`,
            pick: () => {
              const most = Math.min(e.count, need - chosen.length);
              const take = (n: number) => pickNext([...chosen, ...Array.from({ length: n }, () => ({ card: e.card, kind: e.kind }))]);
              if (most <= 1) { take(1); return; }
              setMenu({
                title: `${def.name}: remove how many ${e.kind} counters from ${cardName(s, e.card)}?`,
                options: Array.from({ length: most }, (_, i) => most - i).map((n) => ({ label: String(n), pick: () => take(n) })),
              });
            },
          })),
        });
      };
      pickNext([]);
      return;
    }
    // "Any number of target creatures" (Twinflame): how many targets first.
    const counts = [...new Set(forCost.map((c) => c.targets.length))].sort((a, b) => a - b);
    if (countKey === undefined && counts.length > 1 && [...(def.effects ?? []), ...(def.modes ?? []).flat()].some((e) => e.anyNumberOfTargets)) {
      setMenu({
        title: `${def.name}: how many targets?`,
        options: counts.map((n) => ({ label: n === 1 ? '1 target' : `${n} targets`, pick: () => startPlay(play, modeKey, costKey, n) })),
      });
      return;
    }
    setMenu(null);
    const choices = forCost.filter((c) => countKey === undefined || c.targets.length === countKey);
    const only = choices.length === 1 ? choices[0]! : null;
    if (only && only.targets.length === 0) {
      pay(only, play.kind === 'ability' ? `${def.name}: ${play.label}` : def.name);
      return;
    }
    const open = choices.find((c) => c.action.type === 'CastSpell' && c.action.targetSlots)?.action;
    setTargeting({
      title: `${play.kind === 'ability' ? play.label : def.name}: choose a target`,
      choices: open ? [[...choices.find((c) => c.action === open)!.taps, open]] : choices.map((c) => [...c.taps, c.action]),
      targets: choices.map((c) => c.targets),
      chosen: [],
      ...(choices[0] ? { slots: targetSlotEffects(s, choices[0].action).map(targetDescription) } : {}),
      ...(open?.type === 'CastSpell' && open.targetSlots ? { slotOptions: open.targetSlots } : {}),
    });
  };

  /** Clicking a card you can do something with. */
  const usePlays = (id: InstanceId, cardPlays: CardPlay[]) => {
    if (cardPlays.length === 1) return startPlay(cardPlays[0]!);
    const def = defOf(s.cards[id]!.defId);
    const labelOf = (p: CardPlay) => p.kind === 'spell' ? (p.choices[0]?.action.type === 'CastSpell' && p.choices[0].action.adventure ? `${p.label}${p.detail ?? ''}` : `${p.label} ${def.name.split(' // ')[0]}${p.detail ?? ''}`) : p.kind === 'land' && p.label === 'Play' ? `Play ${def.name}` : `${p.label}${p.detail ?? ''}`;
    setMenu({
      title: def.name,
      options: cardPlays.flatMap((p) => {
        const entry = { label: labelOf(p), pick: () => startPlay(p) };
        // {X} past 12: only the largest X is listed (with `xMax`); offer the values in between too.
        const top = p.choices.map((c) => c.action).find((a): a is Extract<Action, { type: 'CastSpell' | 'ActivateAbility' }> => (a.type === 'CastSpell' || a.type === 'ActivateAbility') && a.xMax !== undefined);
        if (!top?.xMax) return [entry];
        const xMax = top.xMax;
        const listedBelow = cardPlays.flatMap((q) => q.choices.map((c) => c.action))
          .filter((a): a is Extract<Action, { type: 'CastSpell' | 'ActivateAbility' }> => (a.type === top.type) && a.x !== undefined && a.x < xMax && (a.type !== 'ActivateAbility' || (top.type === 'ActivateAbility' && a.ability === top.ability)))
          .map((a) => a.x!);
        const from = (listedBelow.length ? Math.max(...listedBelow) : -1) + 1;
        if (from >= xMax) return [entry];
        const withX = (n: number) => playWithX(p, xMax, n);
        return [{
          label: `${labelOf(p).replace(`X = ${xMax}`, `X = ${from} to ${xMax - 1}`)}…`,
          pick: () => setMenu({
            title: `${def.name}: choose X`,
            options: Array.from({ length: xMax - from }, (_, i) => xMax - 1 - i).map((n) => ({ label: `X = ${n}`, pick: () => startPlay(withX(n)) })),
          }),
        }, entry];
      }),
    });
  };

  // Combat helpers.
  // From the engine's rules rather than the legal list, which leaves out attacks you haven't added the mana for yet (Propaganda).
  const canAttackIds = new Set(
    pending.kind === 'declareAttackers' && yourMove
      ? s.players[ME]!.battlefield.filter((id) => canAttack(s, s.cards[id]!, ME))
      : [],
  );
  const canBlockIds = new Set(
    pending.kind === 'declareBlockers' && yourMove
      ? legal.flatMap((a) => (a.type === 'DeclareBlockers' ? a.blocks.map((x) => x.blocker) : []))
      : [],
  );
  const attacksOnYou = (view.combat?.attacks ?? []).filter((a) => a.defender === ME).map((a) => a.attacker);
  // The players the one you're deciding for can attack: everyone else still in (you too, while you control someone).
  const livingOpponents = s.turnOrder.filter((p) => p !== ME && !view.players[p]!.eliminated);
  const currentDefender = livingOpponents.includes(defender) ? defender : livingOpponents[0]!;
  const playable = new Set(plays.map((p) => p.card));
  // Your untapped mana sources, while you could tap them.
  // While paying: the sources that could still be marked, and the ones already marked (to unmark).
  const markedIds = new Set(paying ? paying.taps.map((t) => t.card) : []);
  // Creatures chosen to escalate or convoke are tapped by the spell itself, so they can't also be tapped for mana.
  const escalateTapped = new Set(paying?.action.type === 'CastSpell' ? [...(paying.action.tapCreatures ?? []), ...(paying.action.convoke ?? [])] : []);
  const manaIds = new Set(
    paying
      ? manaAbilityActions(planState, ME).map((a) => (a as ManaTap).card).filter((id) => !escalateTapped.has(id))
      : yourMove && pending.kind === 'priority'
        ? getLegalActions(s).filter((a) => a.type === 'ActivateManaAbility').map((a) => a.card)
        : [],
  );
  // Cards castable from outside your hand appear next to it; commanders stay in the command zone by your name.
  const libraryTop = view.players[ME]!.libraryTop;
  const elsewhere = [...new Set([...playable, ...(libraryTop ? [libraryTop] : [])])].filter((id) => {
    const z = s.cards[id]!.zone;
    return z !== 'hand' && z !== 'battlefield' && z !== 'command';
  });

  const bottoming = yourMove && pending.kind === 'bottomCards' ? pending.count : 0;
  // Choosing cards to discard, sacrifice or keep: the cards on offer glow and toggle when clicked.
  const choosing = yourMove && pending.kind === 'chooseCards' ? pending : null;
  // Each stack item's number (1 resolves first), so the card an ability comes from can show it.
  const stackItems = [...(view.resolving ? [view.resolving] : []), ...[...view.stack].reverse()];
  const stackNumbers = new Map<InstanceId, { n: number[]; trigger: boolean }>();
  stackItems.forEach((item, i) => {
    if (item.kind !== 'ability' || item.rule) return;
    const e = stackNumbers.get(item.source) ?? { n: [], trigger: false };
    e.n.push(i + 1);
    if (item.from === 'trigger') e.trigger = true;
    stackNumbers.set(item.source, e);
  });
  const h: ZoneHandlers = {
    tokenStackKey: (id) => notice?.sourceCard === id || notice?.targets.some(t => t.kind === 'card' && t.card === id) ? id : tokenStackKey(s, id),
    markCard: (id) => {
      const marks: Mark[] = [];
      if (bottoming && s.cards[id]?.zone === 'hand') marks.push(bottomPicks.includes(id) ? 'selected' : 'target');
      if (choosing?.cards.includes(id)) {
        // In a list (library, graveyard, exile) only the picked cards get a border; on the board and in hand the offered cards glow.
        const inList = !['hand', 'battlefield', 'command'].includes(s.cards[id]?.zone ?? '');
        marks.push(bottomPicks.includes(id) ? 'selected' : inList ? 'choice' : 'target');
      }
      if (playable.has(id) && !activeTargeting && !menu && !paying) marks.push('playable');
      if (paying && markedIds.has(id)) marks.push('selected');
      else if (paying && !menu && manaIds.has(id)) marks.push('mana');
      if (nextOptions.some((t) => t.kind === 'card' && t.card === id) || legendChoices.includes(id)) marks.push('target');
      if (activeTargeting && chosen.some((t) => t.kind === 'card' && t.card === id)) marks.push('selected');
      if (canAttackIds.has(id)) marks.push(attackers.has(id) ? 'attacking' : 'can-attack');
      if (pending.kind === 'declareAttackers' && yourMove && id === targetPw) marks.push('defender');
      if (view.combat?.attacks.some((a) => a.attacker === id)) marks.push('attacking');
      if (canBlockIds.has(id)) marks.push(blocks.has(id) ? 'blocking' : 'can-block');
      if (view.combat?.blocks.some((b) => b.blocker === id)) marks.push('blocking');
      if (pickedAttacker === id) marks.push('selected');
      if (step?.focus(s).includes(id)) marks.push('focus');
      const onStack = stackNumbers.get(id);
      if (onStack) marks.push(onStack.trigger ? 'stack-trigger' : 'stack-ability');
      else if (notice?.sourceCard === id) marks.push(notice.trigger ? 'effect-trigger' : 'effect-source');
      if (notice?.targets.some(t => t.kind === 'card' && t.card === id)) marks.push('effect-target');
      if (session.recent.has(id)) marks.push('recent');
      return marks;
    },
    markPlayer: (pid) => {
      const marks: Mark[] = [];
      if (notice?.targets.some(t => t.kind === 'player' && t.player === pid)) marks.push('effect-target');
      if (nextOptions.some((t) => t.kind === 'player' && t.player === pid)) marks.push('target');
      if (activeTargeting && chosen.some((t) => t.kind === 'player' && t.player === pid)) marks.push('effect-target');
      if (pending.kind === 'declareAttackers' && yourMove && pid === currentDefender && livingOpponents.length > 1) {
        marks.push('defender');
      }
      return marks;
    },
    manaNote: (pid) => {
      const choosing = pid === ME && paying ? paying.taps.map((t) => tapManaText(s, t)).join('') : '';
      const tapped = session.manaTapped[pid];
      return { ...(choosing ? { choosing } : {}), ...(tapped ? { tapped } : {}) };
    },
    cardNote: (id) => {
      // Paying: the mana a chosen source will make ("+{R}").
      if (paying && markedIds.has(id)) {
        const mine = paying.taps.filter((t) => t.card === id);
        return `+${mine.map((t) => tapManaText(s, t)).join('')}`;
      }
      if (bottomPicks.includes(id)) return choosing ? 'Chosen' : `Bottom ${bottomPicks.indexOf(id) + 1}`;
      const planned = attackers.get(id);
      if (planned && attackPw.has(id)) return `→ ${cardName(s, attackPw.get(id)!)}`;
      if (planned) return livingOpponents.length > 1 ? `→ ${planned}` : 'Attacking';
      const attack = view.combat?.attacks.find((a) => a.attacker === id);
      if (attack?.planeswalker && s.cards[attack.planeswalker]) return `→ ${cardName(s, attack.planeswalker)}`;
      if (attack) return `→ ${attack.defender === YOU ? 'You' : attack.defender}`;
      const blocking = blocks.get(id) ?? view.combat?.blocks.find((b) => b.blocker === id)?.attacker;
      if (blocking) return `Blocks ${cardName(s, blocking)}`;
      if (notice?.targets.some(t => t.kind === 'card' && t.card === id)) return 'TARGET';
      const onStack = stackNumbers.get(id);
      if (onStack) return onStack.n.join(' · ');
      const attachedTo = view.cards[id]?.attachedTo;
      if (attachedTo) return `⚔ ${cardName(s, attachedTo)}`;
      if (defOf(view.cards[id]!.defId).crew !== undefined) return view.cards[id]!.crewed ? 'Crewed until end of turn' : `Crew ${defOf(view.cards[id]!.defId).crew}`;
      const st = view.stats[id];
      if (st?.types && !st.types.includes('creature') && defOf(view.cards[id]!.defId).types.includes('creature')) return 'Not a creature';
      if (st?.cantBeBlocked) return "Can't be blocked";
      if (st?.goadedBy?.length) return 'Goaded by ' + st.goadedBy.join(', ');
      if (st?.mustBeBlocked) return 'Must be blocked';
      return null;
    },
    onCard: (id) => {
      if (!yourMove) return;
      // Paying: clicks choose and unchoose mana sources, nothing else.
      if (paying) {
        if (menu) return;
        // A marked source: click again to unmark it (Pentad Prism-like sources that can give more ask first).
        if (markedIds.has(id) && !manaIds.has(id)) return unmarkSource(id);
        if (markedIds.has(id)) {
          return setMenu({ title: `${cardName(s, id)}`, options: [
            { label: 'Use it again', pick: () => { setMenu(null); useManaSource(id); } },
            { label: 'Unmark it', pick: () => { setMenu(null); unmarkSource(id); } },
          ] });
        }
        return manaIds.has(id) ? useManaSource(id) : undefined;
      }
      if (legendChoices.includes(id)) return submit([{ type: 'ChooseLegend', player: ME, keep: id }]);
      if (choosing?.cards.includes(id)) {
        if (bottomPicks.includes(id)) setBottomPicks(bottomPicks.filter((x) => x !== id));
        // At the most it allows: a choice of one switches to the new card; a larger one ignores the extra click.
        else if (bottomPicks.length >= choosing.max) { if (choosing.max === 1) setBottomPicks([id]); }
        else setBottomPicks([...bottomPicks, id]);
        return;
      }
      if (bottoming && s.cards[id]?.zone === 'hand') {
        if (bottomPicks.includes(id)) setBottomPicks(bottomPicks.filter((x) => x !== id));
        else if (bottomPicks.length < bottoming) setBottomPicks([...bottomPicks, id]);
        return;
      }
      const option = nextOptions.find((t) => t.kind === 'card' && t.card === id);
      if (option) return pickTarget(option);
      if (activeTargeting || menu) return;
      const cardPlays = playsFor(id);
      if (cardPlays.length > 0) return usePlays(id, cardPlays);
      // Tapping a land (or other mana source) on its own floats the mana until the step ends.
      if (manaIds.has(id)) return useManaSource(id);
      // Declaring attackers: click an opponent's planeswalker to send the next attackers at it (again to go back to the player).
      if (pending.kind === 'declareAttackers' && yourMove && s.cards[id] && livingOpponents.includes(s.cards[id]!.controller) && s.cards[id]!.zone === 'battlefield' && defOf(s.cards[id]!.defId).types.includes('planeswalker')) {
        if (targetPw === id) setTargetPw(null);
        else {
          setTargetPw(id);
          setDefender(s.cards[id]!.controller);
        }
        return;
      }
      if (pending.kind === 'declareAttackers' && canAttackIds.has(id)) {
        const next = new Map(attackers);
        const nextPw = new Map(attackPw);
        const pw = targetPw && s.cards[targetPw]?.zone === 'battlefield' && s.cards[targetPw]!.controller === currentDefender ? targetPw : null;
        if (next.has(id)) {
          next.delete(id);
          nextPw.delete(id);
        } else if (canAttackPlayer(s, s.cards[id]!, currentDefender)) {
          next.set(id, currentDefender);
          if (pw) nextPw.set(id, pw);
        } else return showError(`This creature can't attack ${currentDefender === YOU ? 'you' : currentDefender}.`);
        setAttackers(next);
        setAttackPw(nextPw);
        return;
      }
      if (pending.kind === 'declareBlockers') {
        if (attacksOnYou.includes(id)) return setPickedAttacker(pickedAttacker === id ? null : id);
        if (canBlockIds.has(id)) {
          const next = new Map(blocks);
          if (next.has(id)) next.delete(id);
          else if (pickedAttacker) next.set(id, pickedAttacker);
          else if (attacksOnYou.length === 1) next.set(id, attacksOnYou[0]!);
          else return showError('Click an attacking creature first, then the creature that blocks it.');
          setBlocks(next);
        }
      }
    },
    onStack: (members) => {
      if (!yourMove || members.length === 0) return false;
      const name = cardName(s, members[0]!);
      // "How many?": 0 to `max`, then `apply` sets exactly that many of the stack's tokens.
      const howMany = (title: string, max: number, current: number, apply: (n: number) => void) => {
        if (max <= 0) return false;
        if (max === 1) {
          apply(current > 0 ? 0 : 1);
          return true;
        }
        setMenu({
          title,
          options: Array.from({ length: max + 1 }, (_, n) => max - n).map((n) => ({
            label: n === 0 ? 'None' : n === max ? `All ${n}` : `${n}`,
            pick: () => {
              setMenu(null);
              apply(n);
            },
          })),
        });
        return true;
      };
      // Paying: each click taps one more of them for mana (or unmarks one).
      if (paying) {
        if (menu) return true;
        const source = members.find((m) => manaIds.has(m) && !markedIds.has(m));
        if (source) {
          useManaSource(source);
          return true;
        }
        const marked = members.find((m) => markedIds.has(m));
        if (marked) unmarkSource(marked);
        return true;
      }
      if (choosing) {
        const offered = members.filter((m) => choosing.cards.includes(m));
        if (offered.length > 0) {
          const others = bottomPicks.filter((m) => !offered.includes(m));
          const max = Math.min(offered.length, Math.max(0, choosing.max - others.length));
          return howMany(`How many ${name}?`, max, offered.filter((m) => bottomPicks.includes(m)).length, (n) => setBottomPicks([...others, ...offered.slice(0, n)]));
        }
      }
      // A target: one of them, each click choosing another.
      const option = nextOptions.find((t) => t.kind === 'card' && members.includes(t.card) && !chosen.some((c) => c.kind === 'card' && c.card === t.card));
      if (option) {
        pickTarget(option);
        return true;
      }
      if (activeTargeting || menu) return true;
      if (pending.kind === 'declareAttackers' && members.some((m) => canAttackIds.has(m))) {
        const able = members.filter((m) => canAttackIds.has(m) && canAttackPlayer(s, s.cards[m]!, currentDefender));
        if (able.length === 0) {
          showError('A vow prevents these creatures from attacking that opponent.');
          return true;
        }
        const pw = targetPw && s.cards[targetPw]?.zone === 'battlefield' && s.cards[targetPw]!.controller === currentDefender ? targetPw : null;
        return howMany(`How many ${name} attack ${pw ? cardName(s, pw) : currentDefender === YOU ? 'you' : currentDefender}?`, able.length, able.filter((m) => attackers.has(m)).length, (n) => {
          const next = new Map(attackers);
          const nextPw = new Map(attackPw);
          for (const m of members) {
            next.delete(m);
            nextPw.delete(m);
          }
          for (const m of able.slice(0, n)) {
            next.set(m, currentDefender);
            if (pw) nextPw.set(m, pw);
          }
          setAttackers(next);
          setAttackPw(nextPw);
        });
      }
      if (pending.kind === 'declareBlockers') {
        // Attacking tokens: choose one of them to block.
        const attacking = members.find((m) => attacksOnYou.includes(m));
        if (attacking) {
          setPickedAttacker(pickedAttacker && members.includes(pickedAttacker) ? null : attacking);
          return true;
        }
        const able = members.filter((m) => canBlockIds.has(m));
        if (able.length > 0) {
          const attacker = pickedAttacker ?? (attacksOnYou.length === 1 ? attacksOnYou[0]! : null);
          if (!attacker) {
            showError('Click an attacking creature first, then the creatures that block it.');
            return true;
          }
          // Tokens already blocking another attacker keep doing so.
          const free = able.filter((m) => !blocks.has(m) || blocks.get(m) === attacker);
          return howMany(`How many ${name} block ${cardName(s, attacker)}?`, free.length, free.filter((m) => blocks.get(m) === attacker).length, (n) => {
            const next = new Map(blocks);
            for (const m of free) next.delete(m);
            for (const m of free.slice(0, n)) next.set(m, attacker);
            setBlocks(next);
          });
        }
      }
      // An ability, or tapping for mana: one of them.
      const withPlays = members.find((m) => playsFor(m).length > 0);
      if (withPlays) {
        usePlays(withPlays, playsFor(withPlays));
        return true;
      }
      const source = members.find((m) => manaIds.has(m));
      if (source) {
        useManaSource(source);
        return true;
      }
      return false;
    },
    stackNote: (members) => {
      const of = (n: number, what: string) => (n > 0 ? `${n} of ${members.length} ${what}` : null);
      return (
        of(members.filter((m) => attackers.has(m)).length, 'attacking') ??
        of(members.filter((m) => blocks.has(m)).length, 'blocking') ??
        of(members.filter((m) => bottomPicks.includes(m)).length, 'chosen') ??
        of(members.filter((m) => markedIds.has(m)).length, 'tapped for mana')
      );
    },
    onPlayer: (pid) => {
      if (!yourMove) return;
      const option = nextOptions.find((t) => t.kind === 'player' && t.player === pid);
      if (option) return pickTarget(option);
      if (pending.kind === 'declareAttackers' && pid !== ME && livingOpponents.includes(pid)) {
        setDefender(pid);
        setTargetPw(null);
      }
    },
    onHover: setHovered,
    onZone: (player, zone) => setZoneView({ player, zone }),
  };

  const surveilCard = (pending.kind === 'surveil' || pending.kind === 'exileTop') && pending.player === ME ? pending.card : null;

  // The coach panel: the lesson step, the end of the lesson, or a practice-game tip.
  let coach: ReactNode = null;
  if (lesson) {
    if (step) {
      coach = (
        <Coach
          title={step.title}
          text={step.text}
          progress={`Step ${lessonStep + 1} of ${lesson.steps.length}`}
          actions={step.done ? [] : [{ label: 'Next', onClick: () => setLessonStep((i) => i + 1), primary: true }]}
        />
      );
    } else {
      coach = (
        <Coach
          title={s.winner === YOU ? 'You won!' : 'Lesson complete'}
          text={
            "That's the core of the game: play a land each turn, cast spells with its mana, and attack. " +
            'Next, play a real game from the very start, with a random hand against the AI. Tips will pop up as new situations come up.'
          }
          actions={[
            { label: 'Back to menu', onClick: onQuit },
            ...(onLessonDone ? [{ label: 'Play a practice game', onClick: onLessonDone, primary: true }] : []),
          ]}
        />
      );
    }
  } else if (session.options.coaching && tipsOn) {
    const canPlayLand = plays.some((p) => p.kind === 'land');
    const tip = currentTip(s, dismissedTips, canPlayLand, plays.some((p) => p.kind !== 'land'));
    if (tip) {
      coach = (
        <Coach
          title={tip.title}
          text={tip.text}
          actions={[
            { label: 'Hide tips', onClick: () => setTipsOn(false) },
            { label: 'Got it', onClick: () => setDismissedTips(new Set([...dismissedTips, tip.id])), primary: true },
          ]}
        />
      );
    }
  }
  const legendChoices = yourMove && pending.kind === 'chooseLegend' ? pending.cards : [];
  // What just happened and to whom: in the phase bar (a row of its own only in the four-player layout).
  // Its place is kept from the start, so the first target never pushes the table around.
  const noticeBar = !notice ? (
          <section className="target-notice empty" aria-label="Targeting activity">
            <p className="target-notice-empty">Who targets what shows here</p>
          </section>
  ) : (
          <section className="target-notice" aria-label="Targeting activity">
            <details>
              <summary><span className={notice.trigger ? 'source-label trigger' : 'source-label'}>{notice.controller} · {notice.source}</span>{notice.labels.length > 0 && <> → <strong>{notice.labels.join(' + ')}</strong></>}</summary>
              <small>Most recent action · blue = where it came from · violet = trigger · orange = target (Key: all colors)</small>
              {session.targetHistory.slice(1).map((n, i) => <div key={i}>{n.controller} · {n.source}{n.labels.length ? ` → ${n.labels.join(' + ')}` : ''}</div>)}
            </details>
          </section>
  );
  const hub = (
    <CenterHub
      view={view}
      top={session.opponents.slice(0, 2)}
      bottom={[YOU, ...session.opponents.slice(2)]}
      stack={<StackView view={view} onHover={setHovered} h={h} choosingElsewhere={(choosing !== null && !view.stack.some((it) => it.kind === 'spell' && choosing.cards.includes(it.card))) || (nextOptions.length > 0 && !nextOptions.some((t) => t.kind === 'ability' || (t.kind === 'card' && view.stack.some((it) => it.kind === 'spell' && it.card === t.card))))} describe={(item) => { try { const spec = abilitySpec(s, item as never); return 'when' in spec ? triggerText(spec) : activatedText(spec); } catch { return ''; } }} abilityTargets={nextOptions.flatMap(t => t.kind === 'ability' ? [t.ability] : [])} onAbility={ability => { const t = nextOptions.find(t => t.kind === 'ability' && t.ability === ability); if (t) pickTarget(t); }} />}
    />
  );

  return (
    <div className={`game ${fourPlayers ? 'four-players' : ''} ${logOpen ? 'log-open' : ''}`}>
      <main className="table" ref={table}>
        <BeforeCommit read={() => (tableBefore.current = spotsIn(table.current, 'glide'))} />
        <div className={`opponents n${session.opponents.length}`}>
          {session.opponents.map((pid, i) => (
            <OpponentZone
              key={pid}
              view={view}
              pid={pid}
              h={h}
              fit={fourPlayers}
              // 3 and 4 players: top left and top right seats keep their commander in their bottom corner, the bottom right seat in its top right corner (yours stays top left).
              commandCorner={session.opponents.length >= 2 ? (['bottom-left', 'bottom-right', 'top-right'] as const)[i] ?? 'top-left' : 'top-left'}
            />
          ))}
        </div>
        <div className="midline">
          <div className="mid-side left"><PhaseTrack view={view} session={session} onChange={refresh} yourMove={yourMove} /></div>
          {/* Two and three players: the life totals sit in the middle of the table, on the phase bar. */}
          {!fourPlayers && <div className="hub-slot">{hub}</div>}
          <div className="mid-side right">
          <button
            className="pause-button ghost"
            aria-pressed={paused}
            title={paused ? 'Resume the computer players' : 'Pause the computer players'}
            onClick={() => {
              pausedRef.current = !pausedRef.current;
              setPaused(pausedRef.current);
              window.clearTimeout(timer.current);
              setBusy(false);
              if (!pausedRef.current) run();
            }}
          >
            <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span><span className="wide-only">{paused ? ' Resume' : ' Pause'}</span>
          </button>
          <button className="key-toggle" aria-expanded={keyOpen} title="What the colors mean" onClick={() => setKeyOpen(!keyOpen)}>Key</button>
          <button className="log-toggle" aria-expanded={logOpen} onClick={() => setLogOpen(!logOpen)}>{logOpen ? 'Hide log' : 'Log'}</button>
          {!fourPlayers && noticeBar}
          <Settings session={session} onChange={refresh} onQuit={onQuit} />
          </div>
        </div>
        {fourPlayers && hub}
        {fourPlayers && noticeBar}
        <YourZone fit={fourPlayers} view={view} h={h} placement={session.placement} onPlaced={refresh} />
        <PromptBar
          // A fresh prompt for each new decision of yours, so it can draw the eye (see .prompt.yours).
          key={yourMove ? decisionKey : 'waiting'}
          session={session}
          view={view}
          yourMove={yourMove}
          busy={busy}
          targeting={activeTargeting}
          menu={menu}
          chosen={chosen}
          paying={paying}
          planState={planState}
          canConfirm={canConfirm}
          onConfirmPayment={confirmPayment}
          onClearPayment={() => paying && setPaying({ ...paying, taps: [], keep: {} })}
          onToggleKeep={(mana, kept) => paying && setPaying({ ...paying, keep: toggleKeep(paying.keep ?? {}, mana, kept) })}
          onPay={(title, action, cost) => startPaying({ title, action, cost, taps: [] })}
          confirmingTargets={confirmingTargets !== null}
          onConfirmTargets={confirmTargets}
          onChangeTargets={changeTargets}
          canSkipTarget={nextOptions.some((t) => t.kind === 'none')}
          onSkipTarget={() => pickTarget({ kind: 'none' })}
          onCancel={() => {
            stopPaying();
            setTargeting(null);
            setMenu(null);
            setTriggerChosen([]);
          }}
          attackers={attackers}
          attackPw={attackPw}
          targetPw={targetPw}
          canAttackIds={canAttackIds}
          currentDefender={currentDefender}
          blocks={blocks}
          submit={submit}
          setAttackers={setAttackers}
          bottomPicks={bottomPicks}
          setBottomPicks={setBottomPicks}
        />
        <div className={`you-bar ${view.players[YOU]!.eliminated ? 'eliminated' : ''}`}>
          <Hand view={view} h={h} elsewhere={elsewhere} pid={ME} />
        </div>
        {error && <div className="toast"><ManaText text={error} size={15} /></div>}
        {[castGone, castShown].map((cast, i) => cast && (
          <div key={cast.key} className={`cast-show${i === 0 ? ' leaving' : ''}`} aria-live={i === 0 ? undefined : 'polite'} aria-hidden={i === 0 || undefined}>
            <div className="cast-show-label">{cast.player === YOU ? 'You cast' : `${cast.player} casts`}</div>
            <div className="cast-show-card">
              <CardFace printing={cast.printing} defId={cast.defId} size="large" />
            </div>
          </div>
        ))}
        {banner && (
          <div key={banner.key} className={`turn-banner ${banner.yours ? 'yours' : ''}`} style={{ '--seat': banner.color } as CSSProperties} role="status">
            <div className="turn-banner-title">{banner.title}</div>
            <div className="turn-banner-sub">{banner.sub}</div>
          </div>
        )}
        {spotlight && view.cards[spotlight.card] && (
          <div key={spotlight.key} className="spotlight" aria-live="polite">
            <div className="spotlight-label">{cardName(s, spotlight.card)} triggers</div>
            <div className="spotlight-card">
              <CardFace printing={view.cards[spotlight.card]!.printing} defId={view.cards[spotlight.card]!.defId} size="large" />
            </div>
          </div>
        )}
        {coach}
      </main>
      <CardFlights moves={session.moves} />
      <CombatLines
        combat={view.combat}
        planned={{
          attacks: pending.kind === 'declareAttackers' && yourMove ? [...attackers].map(([attacker, defender]) => ({ attacker, defender, ...(attackPw.has(attacker) ? { planeswalker: attackPw.get(attacker)! } : {}) })) : [],
          blocks: pending.kind === 'declareBlockers' && yourMove ? [...blocks].map(([blocker, attacker]) => ({ blocker, attacker })) : [],
        }}
      />
      <Impacts impacts={session.impacts} notices={session.targetHistory} />
      <Inspector view={view} hovering={!!hovered} id={hovered ?? (spotlight && view.cards[spotlight.card] ? spotlight.card : null) ?? surveilCard} />
      {keyOpen && <ColorKey onClose={() => setKeyOpen(false)} />}
      {logOpen && (
        <aside className="sidebar" aria-label="Game log">
          <div className="sidebar-head">
            <strong>Game log</strong>
            <button onClick={() => setLogOpen(false)} aria-label="Close the game log">✕</button>
          </div>
          <GameLog entries={session.log} />
        </aside>
      )}
      {/* "Look at the top seven cards of your library": the cards on offer. */}
      {choosing?.purpose === 'fateBottom' && (
        <CardList view={view} title="Coin of Fate: choose the card for the bottom of its owner's library" ids={choosing.cards} h={h}
          actions={<button className="primary" disabled={!!choiceProblem(s, choosing, bottomPicks)} onClick={() => submit([{ type: 'ChooseCards', player: ME, cards: bottomPicks }])}>Put on bottom</button>}
        />
      )}
      {(choosing?.purpose === 'search' || choosing?.purpose === 'digLands') && (
        <CardList
          view={view}
          title={
            choosing.purpose === 'search'
              ? choosing.searchTo === 'exileFaceDown'
                ? `Search their library: choose a card to exile face down; you may play it while it stays exiled (${bottomPicks.length} chosen)`
                : `Search your library: choose up to ${choosing.max} (${bottomPicks.length} chosen)`
              : `Choose any lands to put onto the battlefield tapped (${bottomPicks.length} chosen)`
          }
          ids={choosing.cards}
          h={h}
          actions={
            <button className="primary" disabled={!!choiceProblem(s, choosing, bottomPicks)} onClick={() => submit([{ type: 'ChooseCards', player: ME, cards: bottomPicks }])}>
              {choosing.purpose === 'search' ? (bottomPicks.length ? 'Take these' : 'Find nothing') : 'Done'}
            </button>
          }
        />
      )}
      {/* Grief: the opponent's revealed hand, to choose the card they discard. */}
      {choosing?.purpose === 'discard' && choosing.cards.some((id) => view.cards[id]?.owner !== ME) && (
        <CardList
          view={view}
          title={
            choosing.exileChosen
              ? `Their revealed hand: choose ${choosing.min} to exile${choosing.castWhileExiled ? ' (you may cast it while it stays exiled, with mana of any type)' : ''} (${bottomPicks.length} chosen)`
              : `Their revealed hand: choose ${choosing.min} for them to discard (${bottomPicks.length} chosen)`
          }
          ids={choosing.cards}
          h={h}
          actions={
            <button className="primary" disabled={!!choiceProblem(s, choosing, bottomPicks)} onClick={() => submit([{ type: 'ChooseCards', player: ME, cards: bottomPicks }])}>
              {choosing.exileChosen ? 'Exile' : 'Discard'}
            </button>
          }
        />
      )}
      {choosing?.purpose === 'hand' && (
        <CardList
          view={view}
          title={`${choosing.cards.every((id) => s.cards[id]?.zone === 'graveyard') ? 'Your graveyard' : 'Top of your library'}: choose ${choosing.min} for your hand (${bottomPicks.length} chosen)`}
          ids={choosing.cards}
          h={h}
          actions={
            <button
              className="primary"
              disabled={!!choiceProblem(s, choosing, bottomPicks)}
              onClick={() => submit([{ type: 'ChooseCards', player: ME, cards: bottomPicks }])}
            >
              Put into your hand
            </button>
          }
        />
      )}
      {choosing?.purpose === 'lookTop' && (
        <CardList
          view={view}
          title={`Top of your library: you may choose ${choosing.max > 1 ? 'any of' : 'one of'} ${choosing.cards.length} matching card${choosing.cards.length === 1 ? '' : 's'} to ${choosing.lookTo === 'exile' ? 'exile' : 'put'} ${choosing.lookTo === 'exile' ? (choosing.castOneFreeIfExiledAtLeast !== undefined ? `(with ${choosing.castOneFreeIfExiledAtLeast} or more, you may cast one free; the rest go into your hand)` : '(then into your hand)') : choosing.lookTo === 'battlefield' ? 'onto the battlefield' : choosing.lookTo === 'landsToBattlefield' ? 'lands onto the battlefield tapped, the rest into your hand' : choosing.battlefieldIfYourTurn && s.activePlayer === ME ? 'onto the battlefield or into your hand (you choose next)' : 'into your hand'} (${bottomPicks.length} chosen)`}
          ids={choosing.looked ?? choosing.cards}
          h={h}
          actions={
            <button
              className="primary"
              disabled={!!choiceProblem(s, choosing, bottomPicks)}
              onClick={() => submit([{ type: 'ChooseCards', player: ME, cards: bottomPicks }])}
            >
              {bottomPicks.length ? (choosing.lookTo === 'exile' ? 'Exile them' : choosing.lookTo === 'battlefield' ? 'Put onto the battlefield' : choosing.lookTo === 'landsToBattlefield' || (choosing.battlefieldIfYourTurn && s.activePlayer === ME) ? 'Take them' : 'Put into your hand') : 'Take nothing'}
            </button>
          }
        />
      )}
      {/* Any other choice among cards that aren't on the board (Expressive Iteration's three, manifest dread, hideaway): show them to click; the prompt below confirms. */}
      {choosing && needsOffBoardPanel(s.cards, choosing) && (
        <CardList
          view={view}
          title={`${choosing.cards.every((id) => s.cards[id]?.zone === 'exile') ? 'Exiled cards' : 'From your library'}: choose ${choosing.min === choosing.max ? choosing.min : `up to ${choosing.max}`} (${bottomPicks.length} chosen)`}
          ids={choosing.looked ?? choosing.cards}
          h={h}
          // The prompt bar is behind the list: confirm here.
          actions={
            <button className="primary" disabled={!!choiceProblem(s, choosing, bottomPicks)} onClick={() => submit([{ type: 'ChooseCards', player: ME, cards: bottomPicks }])}>
              {bottomPicks.length ? 'Confirm' : 'Choose none'}
            </button>
          }
        />
      )}
      {offBoardOptions.length > 0 && (
        <CardList view={view} title={activeTargeting?.title ?? 'Choose a target'} ids={offBoardOptions} h={h} />
      )}
      {surveilCard && view.cards[surveilCard] && (
        <div className="surveil-card">
          <div className="surveil-label">Top of your library</div>
          <CardFace printing={view.cards[surveilCard]!.printing} defId={view.cards[surveilCard]!.defId} size="normal" />
        </div>
      )}
      {zoneView?.zone === 'exile' && (
        <ExileList
          view={view}
          pid={zoneView.player}
          h={h}
          castable={new Set(view.players[zoneView.player]!.exile.filter((id) => s.cards[id] && playableZone(s, ME, s.cards[id]!) === 'exile'))}
          onClose={() => setZoneView(null)}
        />
      )}
      {zoneView?.zone === 'graveyard' && (
        <CardList
          view={view}
          title={`${zoneView.player === YOU ? 'Your' : `${zoneView.player}'s`} ${zoneView.zone}`}
          ids={[...view.players[zoneView.player]![zoneView.zone]].reverse()}
          h={h}
          onClose={() => setZoneView(null)}
        />
      )}
      {pending.kind === 'gameOver' && !lesson && !boardOnly && (
        <RewardScreen
          result={s.winner === YOU ? 'win' : s.winner ? 'loss' : 'draw'}
          winner={s.winner ?? null}
          turn={s.turnNumber}
          rewards={session.rewards}
          earnsRewards={session.earnsRewards}
          continueLabel={session.draftGame ? 'Back to the draft' : 'Continue'}
          onContinue={onContinue ?? onQuit}
          onViewBoard={() => setBoardOnly(true)}
        />
      )}
      {pending.kind === 'gameOver' && !lesson && boardOnly && (
        <button className="primary show-results" onClick={() => setBoardOnly(false)}>
          Show the results
        </button>
      )}
    </div>
  );
}

/** The gear button on the board and its panel: game options, the seed, and the way back to the menu. */
function Settings({ session, onChange, onQuit }: { session: GameSession; onChange: () => void; onQuit: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Close on a click anywhere else, or Escape.
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="game-settings" ref={box}>
      <button className={`settings-button ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} title="Settings" aria-expanded={open}>
        ⚙
      </button>
      {open && (
        <div className="settings-panel" role="dialog" aria-label="Settings">
          <div className="settings-title">Settings</div>
          <p className="settings-help">Select a step on the turn track to pause for priority there on any player's turn. ◆ marks a selected stop.</p>
          <label title="Pause whenever you receive priority, even when you have no playable cards">
            <input
              type="checkbox"
              checked={session.stopEverywhere}
              onChange={(e) => {
                session.stopEverywhere = e.target.checked;
                onChange();
              }}
            />{' '}
            Full control: pause for priority
          </label>
          <label title="After you cast a spell or activate an ability, keep priority so you can add more before anyone responds, when you have an instant, flash spell or ability you can pay for (otherwise it passes for you)">
            <input
              type="checkbox"
              checked={session.keepPriority}
              onChange={(e) => {
                session.keepPriority = e.target.checked;
                onChange();
              }}
            />{' '}
            Hold priority after casting
          </label>
          <label>
            AI action speed
            <select aria-label="AI action speed" value={session.aiPace} onChange={(e) => { session.aiPace = e.target.value as typeof session.aiPace; onChange(); }}>
              <option value="normal">Normal — watch each action</option>
              <option value="slow">Slow — extra reading time</option>
              <option value="fast">Fast</option>
            </select>
          </label>
          <div className="settings-foot">
            <span className="seed">Seed {session.options.seed}</span>
            <button className="ghost" onClick={onQuit}>
              Back to menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PhaseTrack({ view, session, onChange, yourMove }: { view: GameView; session: GameSession; onChange: () => void; yourMove: boolean }) {
  const priority = priorityLabel({
    kind: view.pending.kind === 'gameOver' ? 'gameOver' : view.pending.kind === 'priority' ? 'priority' : 'decision',
    player: view.pending.kind === 'gameOver' ? null : view.pending.player,
    yourMove,
    you: YOU,
  });
  // While the game passes priority for you, the last label stays in place, faded out, so nothing shifts or flashes.
  const lastPriority = useRef(priority);
  if (priority) lastPriority.current = priority;
  const shown = priority ?? lastPriority.current;
  return (
    <div className="phases" role="group" aria-label="Turn steps and priority stops">
      {/* A turn whose player left the game goes on to its end without them (rule 800.4). */}
      {/* Where the bar is narrow, only the name shows (the turn number is in its tooltip and the turn banner). */}
      <span
        className={`phase-owner ${view.activePlayer === YOU ? 'yours' : ''}`}
        style={{ '--seat': seatColor(view, view.activePlayer) } as CSSProperties}
        title={`Turn ${view.turnNumber}: ${view.activePlayer === YOU ? 'your turn' : `${view.activePlayer}'s turn`}`}
      >
        <span className="owner-long">{view.activePlayer === YOU ? 'Your turn' : `${view.activePlayer}'s turn`}</span>
        <span className="owner-short" aria-hidden="true">{view.activePlayer === YOU ? 'You' : view.activePlayer}</span>
        {view.players[view.activePlayer]?.eliminated ? ' (left the game)' : ''}
      </span>
      {(session.state.turnControl ?? []).filter((t) => t.turn === session.state.turnNumber).map((t) => (
        <span key={t.player} className="turn-control" title="The Dominion Bracelet: this player makes every decision for the other this turn">
          {t.by === YOU ? 'You' : t.by} {t.by === YOU ? 'control' : 'controls'} {t.player === YOU ? 'you' : t.player} this turn
        </span>
      ))}
      {PHASE_GROUPS.map((group) => (
        <span key={group.phase} className={`phase-group ${group.steps.some(([step]) => step === view.step) ? 'current' : ''}`} role="group" aria-label={group.phase}>
        {group.steps.map(([step, label]) => (
        <button
          key={step}
          className={`phase ${stepState(step, view.step)} ${session.phaseStops.has(step) ? 'stop' : ''}`}
          aria-pressed={session.phaseStops.has(step)}
          aria-current={view.step === step ? 'step' : undefined}
          aria-label={`${label}: ${session.phaseStops.has(step) ? 'remove' : 'add'} priority stop`}
          title={`Pause when you receive priority in ${label}, on any player's turn. Click to ${session.phaseStops.has(step) ? 'remove' : 'add'} this stop.`}
          onClick={() => {
            if (session.phaseStops.has(step)) session.phaseStops.delete(step);
            else session.phaseStops.add(step);
            onChange();
          }}
        >
          {step === 'combatDamage' && view.step === step && view.combat?.damageStep === 'first' ? 'First-strike damage' : label}
          {session.phaseStops.has(step) && <span aria-hidden="true"> ◆</span>}
        </button>
        ))}
        </span>
      ))}
      <span className="turn-no">Turn {view.turnNumber}</span>
      <span className={`priority-owner ${priority?.yours ? 'yours' : ''} ${priority ? '' : 'idle'}`} aria-hidden={priority ? undefined : true}>
        {shown?.label ?? ''}
      </span>
    </div>
  );
}

/** How long an entry that left the stack (it resolved, or was countered) takes to fade out where it was. */
const STACK_LEAVE_MS = 320;
type StackEntry = GameView['stack'][number];

function StackView({ view, onHover, h, abilityTargets, onAbility, describe, choosingElsewhere }: { choosingElsewhere: boolean; view: GameView; onHover: (id: InstanceId | null) => void; h: ZoneHandlers; abilityTargets: string[]; onAbility: (id: string) => void; describe: (item: GameView['stack'][number]) => string }) {
  const items = [...(view.resolving ? [view.resolving] : []), ...[...view.stack].reverse()];
  // While you choose cards or targets the stack isn't part of, the panel shrinks to its header so it never covers a card you need to click.
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (!choosingElsewhere) setExpanded(false); }, [choosingElsewhere]);
  const texts = new Map(items.map((item) => [item.id, item.kind === 'ability' ? describe(item) : '']));
  // An entry that left the stack fades out where it was, drawn as it last was; then the ones below slide up.
  const last = useRef({ items, view, texts });
  const [leaving, setLeaving] = useState<{ item: StackEntry; view: GameView; text: string; order: number }[]>([]);
  // Worked out while rendering, so a resolved entry never leaves the page for a moment (and the ones below never move twice).
  const ids = items.map((item) => item.id).join(' ');
  const [shownIds, setShownIds] = useState(ids);
  if (shownIds !== ids) {
    setShownIds(ids);
    const now = new Set(items.map((item) => item.id));
    const was = last.current;
    const gone = was.items.flatMap((item, i) => (now.has(item.id) ? [] : [{ item, view: was.view, text: was.texts.get(item.id) ?? '', order: i }]));
    if (gone.length > 0) setLeaving((l) => [...l.filter((x) => !now.has(x.item.id)), ...gone]);
  }
  const panel = useRef<HTMLDivElement>(null);
  const before = useRef<Spots>(new Map());
  useLayoutEffect(() => {
    last.current = { items, view, texts };
    glide(panel.current, before.current, { key: 'stack-item', resize: false, relative: true });
    before.current = new Map();
  });
  useEffect(() => {
    if (leaving.length === 0) return;
    const t = window.setTimeout(() => setLeaving([]), STACK_LEAVE_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);
  if (items.length === 0 && leaving.length === 0) return null;
  const compact = choosingElsewhere && !expanded && items.length > 0;
  const entry = (item: StackEntry, i: number, at: GameView, text: string, gone: boolean) => {
    const cardId = item.kind === 'spell' ? item.card : item.source;
    const c = at.cards[cardId];
    return (
      <div
        key={item.id}
        data-stack-item={item.id}
        {...(item.kind === 'spell' && !gone ? { 'data-card': cardId } : {})}
        className={`stack-item ${i === 0 ? 'top' : ''} ${gone ? 'leaving' : item.kind === 'spell' ? h.markCard(cardId).join(' ') : abilityTargets.includes(item.id) ? 'target' : ''}`}
        onMouseEnter={() => onHover(cardId)}
        onMouseLeave={() => onHover(null)}
        // Abilities are targeted by stack-item identity, independently of their source.
        onClick={() => gone ? undefined : item.kind === 'spell' ? h.onCard(cardId) : onAbility(item.id)}
        role={!gone && item.kind === 'ability' && abilityTargets.includes(item.id) ? 'button' : undefined}
        tabIndex={!gone && item.kind === 'ability' && abilityTargets.includes(item.id) ? 0 : undefined}
        aria-hidden={gone || undefined}
        onKeyDown={e => { if (!gone && item.kind === 'ability' && abilityTargets.includes(item.id) && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onAbility(item.id); } }}
      >
        <div className={`stack-order ${item.kind === 'spell' ? 'spell' : item.from === 'trigger' ? 'trigger' : 'ability'}`} title={i === 0 ? (item === at.resolving ? 'Resolving now' : 'Resolves next') : undefined}>{i + 1}</div>
        {c && (
          <div className="stack-thumb">
            <CardFace printing={c.printing} defId={c.defId} size="small" />
          </div>
        )}
        <div>
          <div className="stack-name">
            {c ? (item.kind === 'spell' && item.adventure ? `${defOf(c.defId).adventure!.name} — Adventure` : defOf(c.defId).name.split(' // ')[0]) : (item.kind === 'ability' && item.rule === 'monarch' ? 'The monarch' : 'A card')}
            {item.kind === 'ability' && <em> — ability</em>}
            {item.kind === 'ability' && item.modes && <em> (mode{item.modes.length > 1 ? 's' : ''} {item.modes.map((i) => i + 1).join(' + ')})</em>}
            {item === at.resolving && <em> (resolving)</em>}
          </div>
          <div className="stack-meta">
            <span className={item.controller === YOU ? 'stack-who yours' : 'stack-who'}>{item.controller === YOU ? 'Yours' : item.controller}</span>
            {item.targets.some((t) => t.kind !== 'none') && <span className="stack-targets"> → {item.targets.flatMap((t, i) => (t.kind === 'none' ? [] : [targetLabel(at, t) + (item.division?.[i] ? ` (${item.division[i]})` : '')])).join(', ')}</span>}
          </div>
          {item.kind === 'ability' && text && <div className="stack-text"><ManaText text={text} size={13} /></div>}
          {item.kind === 'spell' && c && (item.modes || item.mode !== undefined) && <div className="stack-modes">
            {(item.modes ?? [item.mode!]).map(mode => <div key={mode}>• <ManaText text={modeLabels(c.defId, defOf(c.defId).modes)[mode] ?? ''} size={12} /></div>)}
          </div>}
        </div>
      </div>
    );
  };
  return (
    <div ref={panel} className={`stack${compact ? ' compact' : ''}${items.length === 0 ? ' emptying' : ''}`}>
      <BeforeCommit read={() => (before.current = spotsIn(panel.current, 'stack-item', true))} />
      <div className="stack-title">Stack <span className="stack-count">{items.length || leaving.length}</span><small>1 resolves first</small>
        {choosingElsewhere && items.length > 0 && <button className="stack-toggle ghost" onClick={() => setExpanded(!expanded)} title={compact ? 'Show the stack' : 'Shrink the stack so it does not cover the battlefield'}>{compact ? 'Show' : 'Hide'}</button>}
      </div>
      {compact && <div className="stack-compact-line">{items.map((item) => { const c = view.cards[item.kind === 'spell' ? item.card : item.source]; return c ? defOf(c.defId).name.split(' // ')[0] : 'A card'; }).join(' · ')}</div>}
      {/* One list, so an entry that leaves keeps its element (and its look) while it fades. */}
      {!compact && [...leaving.map((l) => entry(l.item, l.order, l.view, l.text, true)), ...items.map((item, i) => entry(item, i, view, texts.get(item.id) ?? '', false))]}
    </div>
  );
}

function targetLabel(view: GameView, t: Target): string {
  if (t.kind === 'none') return 'no target';
  if (t.kind === 'player') return t.player === YOU ? 'you' : t.player;
  if (t.kind === 'ability') {
    const item = view.stack.find(item => item.id === t.ability);
    return item?.kind === 'ability' && item.rule === 'monarch' ? 'The monarch ability' : item?.kind === 'ability' ? (view.cards[item.source] ? defOf(view.cards[item.source]!.defId).name : 'A card') + ' ability' : 'an ability';
  }
  const c = view.cards[t.card];
  return c ? defOf(c.defId).name : 'a card';
}

interface PromptProps {
  session: GameSession;
  view: GameView;
  yourMove: boolean;
  busy: boolean;
  targeting: Targeting | null;
  menu: Menu | null;
  paying: Paying | null;
  /** The game as it would be after the marked taps. */
  planState: GameState;
  canConfirm: boolean;
  onConfirmPayment: () => void;
  onClearPayment: () => void;
  /** Click a floating mana while paying: keep it (not spent on this), or spend it again. */
  onToggleKeep: (mana: ManaType, kept: boolean) => void;
  /** Start paying for something that costs mana outside casting (a "pay {1}" choice, an attack tax). */
  onPay: (title: string, action: Action, cost: string) => void;
  canSkipTarget: boolean;
  confirmingTargets: boolean;
  onConfirmTargets: () => void;
  onChangeTargets: () => void;
  onSkipTarget: () => void;
  chosen: Target[];
  onCancel: () => void;
  attackers: Map<InstanceId, PlayerId>;
  attackPw: Map<InstanceId, InstanceId>;
  targetPw: InstanceId | null;
  canAttackIds: Set<InstanceId>;
  currentDefender: PlayerId;
  blocks: Map<InstanceId, InstanceId>;
  submit: (actions: Action[]) => void;
  setAttackers: (m: Map<InstanceId, PlayerId>) => void;
  bottomPicks: InstanceId[];
  setBottomPicks: (ids: InstanceId[]) => void;
}

function PromptBar(p: PromptProps) {
  const [modePicks, setModePicks] = useState<number[]>([]);
  useEffect(() => setModePicks([]), [p.menu]);
  const s = p.session.state;
  const pending = s.pending;
  const ME = p.session.actor();
  /** Ordering your simultaneous triggers: the ones clicked so far, in resolve order. */
  const [orderPicks, setOrderPicks] = useState<number[]>([]);
  const orderKey = pending.kind === 'orderTriggers' ? `${s.turnNumber}:${s.triggerQueue.map((t) => t.source).join()}` : '';
  useEffect(() => setOrderPicks([]), [orderKey]);
  /** Dividing an attacker's combat damage: the split so far (blockers, then the defender with trample). */
  const damageKey = pending.kind === 'assignCombatDamage' ? `${s.turnNumber}:${s.combat?.damageStep ?? ''}:${pending.attacker}:${pending.blockers.join()}` : '';
  const [damagePicks, setDamagePicks] = useState<number[]>([]);
  useEffect(() => setDamagePicks(pending.kind === 'assignCombatDamage' ? defaultDamagePicks(pending) : []), [damageKey]);
  // A long "choose one" list (every creature type, as Secluded Courtyard enters): searched with a text box.
  const optionKey = pending.kind === 'chooseOption' ? `${s.turnNumber}:${pending.card}:${pending.options.length}` : '';
  const [optionQuery, setOptionQuery] = useState('');
  useEffect(() => setOptionQuery(''), [optionKey]);
  const longOptions = pending.kind === 'chooseOption' && pending.options.length > LONG_OPTION_LIST;
  let text: string;
  let buttons: { label: string; onClick: () => void; primary?: boolean; disabled?: boolean; title?: string }[] = [];

  if (pending.kind === 'gameOver') {
    text = 'Game over.';
  } else if (!p.yourMove) {
    text = pending.player === ME ? 'Preparing your next decision…' : `${pending.player} is thinking…`;
  } else if (p.menu) {
    text = `${p.menu.title}:`;
    const modeMenu = p.menu.modes;
    if (modeMenu) {
      const key = modesKey(modePicks);
      const paws = modeMenu.pawprints;
      text += paws ? ` ${modePicks.reduce((n, m) => n + (paws[m] ?? 0), 0)} of ${modeMenu.budget} {P} chosen.` : ` ${modePicks.length} selected.`;
      buttons = [
        ...(modeMenu.keys.includes(key) ? [{ label: 'Confirm modes', onClick: () => modeMenu.choose(key), primary: true }] : []),
        { label: 'Cancel', onClick: p.onCancel },
      ];
    } else buttons = [...p.menu.options.map((o) => ({ label: o.label, onClick: o.pick })), { label: 'Cancel', onClick: p.onCancel }];
  } else if (p.paying) {
    // The mana you'd have once the marked sources are tapped (floating mana included).
    const pl = p.planState.players[ME]!;
    const symbols = [pl.manaPool, pl.equipmentMana, pl.artifactMana ?? {}, pl.noncreatureSpellMana, ...Object.values(pl.restrictedMana ?? {})]
      .flatMap((pool) => Object.entries(pool ?? {}).flatMap(([m, n]) => Array.from({ length: n as number }, () => `{${m}}`)));
    // A long list (lots of floating mana) is shown as counts: 5 {W}, 4 {U}.
    const counts = new Map<string, number>();
    for (const m of symbols) counts.set(m, (counts.get(m) ?? 0) + 1);
    const ready = symbols.length > 12 ? [...counts].map(([m, n]) => `${n} ${m}`).join(', ') : symbols.join('');
    const kept = keepUnits(pl.manaPool, p.paying.keep ?? {}).filter((u) => u.kept).map((u) => `{${u.mana}}`).join('');
    text =
      `${p.paying.title}: pay ${p.paying.cost}. Click your lands and other mana sources to choose them (click again to unchoose). ` +
      (ready ? `Mana ready: ${ready}. ` : '') +
      (kept ? `Keeping ${kept} floating. ` : '') +
      (p.canConfirm ? 'Press Confirm to tap them and go ahead.' : kept ? 'The mana you aren’t keeping doesn’t pay it yet.' : 'Choose enough mana, then Confirm.');
    buttons = [
      { label: 'Cancel', onClick: p.onCancel },
      ...(p.paying.taps.length || kept ? [{ label: 'Clear', onClick: p.onClearPayment }] : []),
      { label: 'Confirm', onClick: p.onConfirmPayment, primary: true, disabled: !p.canConfirm },
    ];
  } else if (p.targeting && p.confirmingTargets) {
    const names = p.chosen.map((t) => targetLabel(p.view, t));
    text = `${p.targeting.title.replace(/: choose a target$/, '').replace(/\.$/, '')} → ${names.join(', ')}. Confirm, or change your target${names.length > 1 ? 's' : ''}.`;
    buttons = [
      ...(pending.kind === 'priority' ? [{ label: 'Cancel', onClick: p.onCancel }] : []),
      { label: names.length > 1 ? 'Change targets' : 'Change target', onClick: p.onChangeTargets },
      { label: 'Confirm', onClick: p.onConfirmTargets, primary: true },
    ];
  } else if (p.targeting) {
    const slots = p.targeting.slots ?? [];
    const slot = slots[p.chosen.length];
    // Say which target this is ("choose target Equipment you control, 1 of 2"), so clicks go to the right slot.
    text = slot
      ? `${p.targeting.title.replace(/: choose a target$/, '').replace(/\.$/, '')}: choose ${slot}${slots.length > 1 ? ` (${p.chosen.length + 1} of ${slots.length})` : ''}. Click a highlighted card, player, or stack ability.`
      : `${p.targeting.title.replace(/\.$/, '')}${p.chosen.length > 0 ? ` (target ${p.chosen.length + 1})` : ''}. Click a highlighted card, player, or stack ability.`;
    if (pending.kind === 'priority') buttons = [{ label: 'Cancel', onClick: p.onCancel }];
    // An "up to one" target can be left out.
    if (p.canSkipTarget) buttons = [...buttons, { label: 'No target', onClick: p.onSkipTarget }];
  } else if (pending.kind === 'mulligan') {
    const hand = s.players[ME]!.hand;
    const lands = hand.filter((id) => defOf(s.cards[id]!.defId).types.includes('land')).length;
    const bottom = cardsToBottom(s, pending.taken + 1);
    const canMulligan = bottom <= s.format.startingHandSize;
    const after = pending.taken > 0 ? ` after ${pending.taken} mulligan${pending.taken === 1 ? '' : 's'}` : '';
    // Rule 103.5: everyone declares in turn order, then all the mulligans happen at once.
    const others = (pending.mulliganing ?? []).filter((id) => id !== ME);
    const declared = others.length > 0 ? ` ${others.join(' and ')} will mulligan.` : '';
    text = `Your opening hand${after}: ${lands} land${lands === 1 ? '' : 's'}. Keep it, or mulligan for a new seven${
      canMulligan ? (bottom === 0 ? ' (your first mulligan is free)' : ` (then put ${bottom} on the bottom)`) : ''
    }?${declared} Mulligans happen once everyone has decided.`;
    buttons = [
      ...(canMulligan ? [{ label: 'Mulligan', onClick: () => p.submit([{ type: 'Mulligan', player: ME, keep: false }]) }] : []),
      { label: 'Keep', onClick: () => p.submit([{ type: 'Mulligan', player: ME, keep: true }]), primary: true },
    ];
  } else if (pending.kind === 'chooseCards') {
    const c = pending;
    const picks = p.bottomPicks;
    if (c.purpose === 'payToAvoidCounter' && c.wardTarget && !c.payGeneric) {
      // Ward—Pay N life, or Ward—Discard a card at random (rule 702.21).
      const what = c.wardTarget.kind === 'spell' ? cardName(s, c.wardTarget.card) : 'your ability';
      const life = c.payLife ?? 0;
      const can = (s.players[ME]?.life ?? 0) >= life && (!c.discardRandom || (s.players[ME]?.hand.length ?? 0) > 0);
      const pay = c.discardRandom ? 'discard a card at random' : `pay ${life} life`;
      text = `Ward on ${cardName(s, c.cards[0]!)}: ${pay}, or ${what} is countered.`;
      buttons = [
        ...(can ? [{ label: c.discardRandom ? 'Discard at random' : `Pay ${life} life`, onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [...c.cards] }]), primary: true }] : []),
        { label: 'Don’t pay', onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [] }]) },
      ];
    } else if (c.purpose === 'payToAvoidCounter') {
      const x = c.payGeneric ?? 0;
      const can = !!planTaps(s, ME, { generic: x });
      text = c.wardTarget
        ? `Ward on ${cardName(s, c.cards[0]!)}: pay {${x}}, or ${c.wardTarget.kind === 'spell' ? cardName(s, c.wardTarget.card) : 'your ability'} is countered.`
        : c.protectSubtype
        ? `${cardName(s, c.cards[0]!)}: pay {${x}}, or your creatures can't attack ${c.protectSubtype} planeswalkers ${c.protectFor} controls this turn.`
        : c.drawFor
        ? `Its controller draws a card from ${cardName(s, c.cards[0]!)} unless you pay {${x}}.`
        : `${cardName(s, c.cards[0]!)} will be countered unless you pay {${x}}.`;
      const payIt: Action = { type: 'ChooseCards', player: ME, cards: [...c.cards] };
      buttons = [
        ...(can ? [{ label: `Pay {${x}}`, onClick: () => (x > 0 ? p.onPay(`Pay {${x}}`, payIt, `{${x}}`) : p.submit([payIt])), primary: true }] : []),
        { label: can ? 'Don’t pay' : `Can’t pay {${x}}`, onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [] }]) },
      ];
    } else if (c.purpose === 'payHalfLife') {
      const half = Math.ceil((s.players[ME]?.life ?? 0) / 2);
      text = `Pay half your life (${half}) to counter ${cardName(s, c.cards[0]!)}?`;
      buttons = [
        { label: `Pay ${half} life`, onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [...c.cards] }]) },
        { label: 'Don’t pay', onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [] }]), primary: true },
      ];
    } else if (c.purpose === 'offerDraw' || c.purpose === 'library') {
      text = c.purpose === 'offerDraw' ? 'Let your opponent draw three cards, or have them mill three and deal their total mana value in damage to you?'
        : 'Put the targeted card on the top or bottom of your library?';
      buttons = [
        { label: c.purpose === 'offerDraw' ? 'Draw three' : 'Bottom', onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [...c.cards] }]) },
        { label: c.purpose === 'offerDraw' ? 'Mill and take damage' : 'Top', onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [] }]) },
      ];
    } else if (c.allOrNothing) {
      text = `Discard your whole hand (${c.cards.length} card${c.cards.length === 1 ? '' : 's'})?`;
      buttons = [
        { label: 'Keep my hand', onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [] }]) },
        { label: 'Discard my hand', onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [...c.cards] }]), primary: true },
      ];
    } else {
      // Thirst for Knowledge: "or one artifact card"; Bandit's Talent: "or one nonland card".
      const oneKind = c.orOneMatching ? [...(c.orOneMatching.types ?? []), ...(c.orOneMatching.nonTypes ?? []).map((t) => `non${t}`)].join(' or ') : '';
      const how = c.purpose === 'forage' ? 'the' : c.orOneMatching ? `${c.max} cards, or one ${oneKind} card instead,` : c.min === c.max ? `${c.min}` : c.min === 0 ? `up to ${c.max}` : `${c.min} to ${c.max}`;
      const verb =
        c.purpose === 'discard' || c.purpose === 'handSize'
          ? (c.purpose === 'handSize' ? 'to discard down to your maximum hand size'
            : c.conniver ? `to discard (in your hand) as ${cardName(s, c.conniver.card)} connives: a nonland card puts a +1/+1 counter on it`
            : c.exileInstead ? 'to exile from your hand'
            : 'to discard (in your hand)')
          : c.purpose === 'handToTop'
            ? 'from your hand to put on top of your library (the first one you click goes on top)'
          : c.purpose === 'wardSacrifice'
            ? `to sacrifice for ward: exactly ${c.max}, or none and your spell or ability is countered`
          : c.purpose === 'wardDiscard'
            ? 'to discard for ward (or none, and your spell or ability is countered)'
          : c.purpose === 'forage'
            ? `to forage: a Food you control, or three cards from your graveyard${c.min === 0 ? ' (or none, to not forage)' : ''}`
          : c.purpose === 'exileNamedToSearch'
            ? `to exile with this spell: exactly ${c.max}, then search your library for a Sphinx creature card to put onto the battlefield; or none`
          : c.purpose === 'revealOutside'
            ? 'from your sideboard to reveal: exactly two with different names, or none; an opponent chooses one to put into your hand'
          : c.purpose === 'pickOutside'
            ? 'of these revealed cards for its owner to put into their hand'
          : c.purpose === 'separatePiles'
            ? 'for the first pile (the rest form the second pile); the other player puts one pile into their hand and the other into their graveyard'
          : c.purpose === 'choosePile'
            ? `from the pile you want in your hand (pile 1: ${(c.piles?.[0] ?? []).map((id) => cardName(s, id)).join(', ') || 'empty'}; pile 2: ${(c.piles?.[1] ?? []).map((id) => cardName(s, id)).join(', ') || 'empty'}); choose nothing to take the empty pile`
          : c.purpose === 'sacrifice'
            ? 'to sacrifice'
          : c.purpose === 'exile'
            ? (c.exileLinkedTo ? `to exile with ${cardName(s, c.exileLinkedTo.source)} (you may cast it later)` : 'to exile')
          : c.purpose === 'graveyardInstead'
            ? (c.fromLibraryTop ? 'to put into your graveyard (explore; choose none to leave it on top of your library)' : 'to put into your graveyard instead (choose none to keep it in your hand)')
          : c.purpose === 'drawnThisTurn'
            ? 'drawn this turn: for each, you then pay 4 life or put it on top of your library'
          : c.purpose === 'payLifeToKeep'
            ? `to keep by paying ${c.lifeEach ?? 4} life each (the others go on top of your library)`
          : c.purpose === 'topOrder'
            ? 'to put on top of your library next: each goes above the ones before it, so the last one ends on top'
          : c.purpose === 'damageSource'
            ? 'as the source: the next damage it would deal to you this turn is prevented and dealt to its controller'
            : c.purpose === 'wheel'
              ? `to discard your hand and draw ${c.drawCount ?? 7} cards (or none to keep your hand)`
            : c.purpose === 'mayDraw'
              ? `to draw ${(c.drawCount ?? 1) === 1 ? 'a card' : `${c.drawCount} cards`} (click it), or choose none not to draw`
            : c.purpose === 'mark'
              ? 'for the ability (any number, or none)'
            : c.purpose === 'dredge'
              ? `to dredge instead of drawing (mill ${c.cards[0] ? (s.cardDefs[s.cards[c.cards[0]]!.defId]?.dredge ?? '') : ''} and return it to your hand), or none to draw`
            : c.purpose === 'discardOrSacrifice'
              ? 'to discard (in your hand) or sacrifice (on the battlefield)'
            : c.purpose === 'bounce'
              ? `to return to its owner’s hand${c.min === 0 ? ' (or none)' : ''}`
            : c.purpose === 'counter'
              ? 'creature to get a +1/+1 counter'
            : c.purpose === 'attachSource'
              ? 'creature to attach it to'
            : c.purpose === 'link'
              ? 'creature to choose'
            : c.purpose === 'auraHost'
              ? c.attachCard && s.cardDefs[s.cards[c.attachCard]?.defId ?? '']?.enchantGraveyardCreature
                ? `creature card in a graveyard for ${cardName(s, c.attachCard)} to enchant`
                : `permanent for ${c.attachCard ? cardName(s, c.attachCard) : 'it'} to ${c.min === 0 ? 'be attached to (or none)' : c.attachCard && s.cardDefs[s.cards[c.attachCard]?.defId ?? '']?.subtypes?.includes('Equipment') ? 'be attached to' : 'enchant'}`
            : c.purpose === 'battlefieldElseHand'
              ? 'to put onto the battlefield (choose none to put it into your hand)'
            : c.purpose === 'attachToTarget'
              ? `${c.cards.length === 1 ? cardName(s, c.cards[0]!) : 'Equipment'} to attach to ${c.attachHost ? cardName(s, c.attachHost) : 'that creature'}${c.unattachAtEndStep ? ' (it comes off at the next end step)' : ''}; choose none to skip`
            : c.purpose === 'counterUpTo'
              ? `to put a ${c.counter ?? '+1/+1'} counter on (${c.counterCount} left); choose none to stop`
            : c.purpose === 'castOrTreasure'
              ? 'to cast this turn (paying its costs), or none for a Treasure'
            : c.purpose === 'memories'
              ? (s.resolving?.item.controller === YOU ? 'to put into your hand' : 'to put on the bottom of the caster’s library')
            : c.purpose === 'castFree'
              ? 'to cast right now without paying its mana cost (or none)'
            : c.purpose === 'removeLore'
              ? 'Sagas to remove a lore counter from (this gets a +1/+1 counter for each)'
            : c.purpose === 'exileFromGraveyard' && c.exileToPlayThisTurn
              ? `from your graveyard to exile; you may ${c.exileToPlayThisTurn.castOnly ? 'cast' : 'play'} it this turn`
            : c.purpose === 'exileFromGraveyard'
              ? 'from your graveyard to exile (a cost)'
            : c.purpose === 'battlefield' && c.enterTapped && c.cards.every((id) => s.cards[id]?.zone === 'hand')
              ? 'to put onto the battlefield tapped (or none to keep it in your hand)'
            : c.purpose === 'battlefield'
              ? (c.cards.every((id) => s.cards[id]?.zone === 'graveyard') ? `from ${c.cards.every((id) => s.cards[id]?.owner === c.player) ? 'your graveyard' : 'a graveyard'} to put onto the battlefield${c.enterTapped ? ' tapped under your control' : ''}${c.maxTotalManaValue !== undefined ? ` (total mana value ${c.maxTotalManaValue} or less)` : ''}${c.min === 0 ? ' (or none)' : ''}` : 'to put onto the battlefield (in your hand)')
              : c.purpose === 'search'
                ? `to find in your library (${c.searchTo === 'hand' ? 'into your hand' : c.searchTo === 'top' ? 'on top after the shuffle' : c.searchTo === 'graveyard' ? 'into your graveyard' : 'onto the battlefield'}); then it's shuffled`
              : c.purpose === 'digLands'
                ? 'land cards to put onto the battlefield tapped; the rest go to your graveyard'
              : c.purpose === 'lookTop'
                ? `from the top of your library to ${c.lookTo === 'exile' ? 'exile' : 'put'} ${c.lookTo === 'exile' ? '(then into your hand, or one cast free)' : c.lookTo === 'battlefield' ? 'onto the battlefield' : c.lookTo === 'landsToBattlefield' ? 'lands onto the battlefield tapped, creatures into your hand' : c.battlefieldIfYourTurn && s.activePlayer === ME ? 'onto the battlefield or into your hand (you choose next)' : 'into your hand'} (or none); ${c.restOnTop ? 'the rest stay on top' : c.restToGraveyard ? 'the rest go into your graveyard' : c.restAnyOrder ? 'then you put the rest on the bottom in the order you choose' : 'the rest go on the bottom in a random order'}`
              : c.purpose === 'hand'
                ? (c.cards.every((id) => s.cards[id]?.zone === 'graveyard') ? 'from your graveyard to put into your hand' : c.restToGraveyard ? 'to put into your hand; the rest go into your graveyard' : 'to put into your hand; the rest go on the bottom of your library')
                : c.purpose === 'fateBottom' ? 'to put on the bottom of the caster’s library; the other returns to the battlefield tapped'
                  : c.purpose === 'reanimate' ? 'from the caster’s graveyard to return to the battlefield'
                  : c.purpose === 'addCounters' ? (c.max === 1 && c.min === 1 ? `to receive ${(c.counterCount ?? 1) === 1 ? 'a' : c.counterCount} ${c.counter ?? '+1/+1'} counter${(c.counterCount ?? 1) === 1 ? '' : 's'}` : `to receive a ${c.counter ?? '+1/+1'} counter each`)
                  : c.purpose === 'distributeCounter' ? `to receive one +1/+1 counter (${c.counterCount} remain to assign); choose none to finish`
                  : c.purpose === 'divideDamage' ? `${c.divideCounters ? 'to get a +1/+1 counter' : 'to be dealt 1 damage'} (${c.counterCount} left to divide)${c.min === 0 ? '; choose none to deal no damage' : ''}`
                  : c.purpose === 'copyOnEntry' ? 'for your entering creature to copy; choose none to have it enter as itself'
                  : c.purpose === 'attachToSource' ? 'to attach to the creature (an Equipment you control); choose none to skip'
                  : c.purpose === 'attachOneOf' ? `Equipment to attach to ${c.attachHosts?.length === 1 ? cardName(s, c.attachHosts[0]!) : 'a creature you control (chosen next)'}; choose none to skip`
                  : c.purpose === 'devourOnEntry' ? `to sacrifice (devour); the entering creature gets ${c.counterCount ?? 1} +1/+1 counter${(c.counterCount ?? 1) === 1 ? '' : 's'} for each`
                  : c.purpose === 'removeCountersOnEntry' ? 'to remove all counters from; the entering creature gets twice that many +1/+1 counters'
                  : c.purpose === 'copyToken' ? 'to create a token that’s a copy of it'
                  : c.purpose === 'proliferate' ? `to proliferate: each one you choose gets another counter of each kind it has${c.cards.some((id) => !s.cards[id] && s.players[id]) ? ' (players with poison counters are the buttons below)' : ''}${(c.proliferateRounds ?? 1) > 1 ? ` (${c.proliferateRounds} times in all)` : ''}; choose none to skip`
                  : c.purpose === 'giveToOpponent' ? `for ${c.recipient} to gain control of`
                  : c.purpose === 'amass' ? 'to amass onto (it gets the +1/+1 counters)'
                  : c.purpose === 'exiledToGraveyard' ? "to put into its owner's graveyard"
                  : c.purpose === 'shuffleIntoLibrary' ? 'to shuffle into your library'
                  : c.purpose === 'iterateHand' ? 'to put into your hand'
                  : c.purpose === 'playOneExiled' ? 'that you may play until end of turn (the other stays exiled)'
                  : c.purpose === 'castOneFree' ? 'to cast without paying its mana cost (or none); the rest go into your hand'
                  : c.purpose === 'denyCast' ? 'that the caster can’t cast; they may cast up to two of the others free'
                  : c.purpose === 'tokenModel' ? 'for each other token you control to become a copy of (or none)'
                  : c.purpose === 'bottomOrder' ? 'to put on the bottom of your library next (each one goes under the ones before; the last goes at the very bottom)'
                  : c.purpose === 'conniveOrder' ? 'to connive next: you draw a card, then discard a card; if it’s a nonland card, that creature gets a +1/+1 counter'
                  : c.purpose === 'iterateBottom' ? 'to put on the bottom of your library; the other is exiled, and you may play it this turn'
                  : c.purpose === 'copyCard' ? 'for it to become a copy of until end of turn (or none)'
                  : c.purpose === 'manifestDread' ? 'to manifest (put onto the battlefield face down as a 2/2); the other goes into your graveyard'
                  : c.purpose === 'hideaway' ? 'to exile face down (hideaway); the rest go on the bottom of your library in a random order'
                  : c.purpose === 'keepVow' ? 'to keep with a vow counter; the others are sacrificed'
                    : 'to keep; the others are sacrificed';
      const problem = choiceProblem(s, c, picks);
      text = `${c.purpose === 'handSize' ? 'Cleanup: ' : ''}Choose ${how} card${c.max === 1 ? '' : 's'} ${verb}. ${c.cards.filter((id) => !s.players[id]).every((id) => ['hand', 'battlefield', 'command'].includes(s.cards[id]?.zone ?? '')) ? 'Click the glowing cards' : 'Click a card to choose it, again to unchoose it'} (${picks.length} chosen)${problem && picks.length ? `: ${problem}` : '.'}`;
      buttons = [
        // Divided damage may go to a player (Magma Opus): one button each.
        ...(c.purpose === 'divideDamage' ? c.cards.filter((id) => !s.cards[id] && s.players[id]).map((pid) => ({ label: `1 damage to ${pid === ME ? 'you' : pid}`, onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: [pid] }]) })) : []),
        // Proliferate may choose players with counters: a button each to choose or unchoose them.
        ...(c.purpose === 'proliferate' ? c.cards.filter((id) => !s.cards[id] && s.players[id]).map((pid) => ({
          label: `${picks.includes(pid) ? '✓ ' : ''}${pid === ME ? 'You' : pid} (${s.players[pid]!.poison ?? 0} poison)`,
          onClick: () => p.setBottomPicks(picks.includes(pid) ? picks.filter((x) => x !== pid) : [...picks, pid]),
        })) : []),
        ...(picks.length > 0 ? [{ label: 'Clear', onClick: () => p.setBottomPicks([]) }] : []),
        ...(!problem
          ? [{ label: c.purpose === 'distributeCounter' ? (picks.length ? 'Assign counter' : 'Finish distributing') : c.purpose === 'divideDamage' ? (picks.length ? 'Assign 1 damage' : 'Deal no damage') : (picks.length ? 'Confirm' : 'Choose none'), onClick: () => p.submit([{ type: 'ChooseCards', player: ME, cards: picks }]), primary: true }]
          : []),
      ];
    }
  } else if (pending.kind === 'copyCreature') {
    text = cardName(s,pending.source) + ': become a copy of ' + cardName(s,pending.target) + (pending.effect.copyUntilEndOfTurn ? ' until end of turn?' : '?');
    buttons = getLegalActions(s).flatMap(action=>action.type==='CopyCreature' ? [{label:action.accept?'Become a copy':'Keep current form',onClick:()=>p.submit([action]),primary:action.accept}] : []);
  } else if (pending.kind === 'chooseOpponent') {
    text = pending.purpose === 'memories' ? 'Memories Returning: choose the opponent who takes turns choosing with you.'
      : pending.purpose === 'rival' ? 'Shinryu: choose an opponent. When they lose the game, you win.'
      : pending.purpose === 'piles' ? 'Abstract Performance: choose the opponent who picks a pile.'
      : pending.purpose === 'separate' ? 'Fact or Fiction: choose the opponent who separates the revealed cards into two piles.'
      : pending.purpose === 'deny' ? 'Plargg and Nassari: choose the opponent who picks the card you can’t cast.'
      : pending.purpose === 'demonstrate' ? 'Demonstrate: choose the opponent who also copies the spell.'
      : 'Choose the opponent who will decide which exiled card goes on the bottom of your library.';
    buttons = pending.opponents.filter(id => !s.players[id]!.eliminated).map(opponent => ({
      label: opponent, onClick: () => p.submit([{ type: 'ChooseOpponent', player: ME, opponent }]),
    }));
  } else if (pending.kind === 'chooseDefender') {
    text = cardName(s, pending.card) + ': choose which opponent it enters attacking.';
    buttons = pending.defenders.filter((id) => !s.players[id]!.eliminated).map((defender) => ({
      label: 'Attack ' + defender,
      onClick: () => p.submit([{ type: 'ChooseDefender', player: ME, defender }]),
      primary: true,
    }));
  } else if (pending.kind === 'chooseColor') {
    const names = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' } as const;
    // Thriving lands: "choose a color other than red ... Add {R} or one mana of the chosen color".
    const fixed = defOf(s.cards[pending.card]!.defId).chooseColorOtherThan;
    text = fixed
      ? `${cardName(s, pending.card)}: choose a color other than ${names[fixed].toLowerCase()} as it enters. It adds {${fixed}} or one mana of that color.`
      : `${cardName(s, pending.card)}: choose a color as it enters. It adds one mana of that color.`;
    const colors = p.session.legal().flatMap((a) => (a.type === 'ChooseColor' && a.player === ME ? [a.color] : []));
    buttons = colors.map((color) => ({ label: names[color], onClick: () => p.submit([{ type: 'ChooseColor', player: ME, color }]) }));
  } else if (pending.kind === 'chooseCardType') {
    text = `${cardName(s, pending.card)}: choose a card type as it enters.`;
    buttons = pending.options.map((cardType) => ({ label: cardType[0]!.toUpperCase() + cardType.slice(1), onClick: () => p.submit([{ type: 'ChooseCardType', player: ME, cardType }]) }));
  } else if (pending.kind === 'chooseOption') {
    text = pending.firstTokens
      ? `${cardName(s, pending.card)}: these are the first tokens you create this turn. You may create that many copies of the enchanted permanent instead.`
      : pending.leng
      ? `${cardName(s, pending.card)} is being discarded. Library of Leng: you may put it on top of your library instead of into your graveyard.`
      : pending.landEntry
      ? `${cardName(s, pending.card)} is being put onto the battlefield. As it enters, you may ${/^Pay /.test(pending.options[0] ?? '') ? 'pay the life' : 'reveal or behold the card'}; if you don’t, it enters tapped.`
      : pending.miracle
      ? `${cardName(s, pending.card)}: miracle ${pending.miracle.cost}. It’s the first card you drew this turn: you may reveal it, and then you may cast it for ${pending.miracle.cost}.`
      : pending.darkness
      ? `${cardName(s, pending.card)} would die, and more than one effect would exile it instead. Choose which one applies: a Darkness Crystal also gives its controller 2 life and can return it later.`
      : pending.forResolution === 'vote'
      ? `${cardName(s, pending.card)}: vote for ${pending.options.join(' or ')}.`
      : pending.forResolution === 'creatureType'
      ? `${cardName(s, pending.card)}: choose a creature type.`
      : pending.forResolution === 'cardType'
      ? `${cardName(s, pending.card)}: choose ${pending.options.map((o) => o.toLowerCase()).join(' or ')}. All permanents of that type are destroyed.`
      : pending.forResolution === 'keyword'
      ? `${cardName(s, pending.card)}: choose the ability it gains.`
      : pending.forResolution === 'myriad' && pending.myriad
      ? `${cardName(s, pending.card)}'s myriad: you may create a token copy of it, tapped and attacking ${pending.myriad.opponent}${s.players[pending.myriad.opponent]?.eliminated ? ' (left the game)' : ''} or a planeswalker they control. The tokens are exiled at end of combat.`
      : pending.forResolution === 'topOrBottom'
      ? `${cardName(s, pending.card)}: put ${pending.moving ? cardName(s, pending.moving) : 'it'} on the top or the bottom of your library.`
      : pending.forResolution === 'parity'
      ? `${cardName(s, pending.card)}: choose odd or even. Each creature with power of that quality returns to its owner's hand (zero is even).`
      : pending.forResolution === 'pile'
      ? `${cardName(s, pending.card)}: choose the pile that goes into its caster’s graveyard. They may cast a spell from the other pile free and keep the rest.`
      : pending.forResolution === 'counterKind'
      ? `${cardName(s, pending.card)}: choose which kind of counter to move from ${pending.moving ? cardName(s, pending.moving) : 'it'} onto ${pending.onto ? cardName(s, pending.onto) : 'the other permanent'}.`
      : pending.forResolution === 'counterChoice'
      ? `${cardName(s, pending.card)}: choose the counters to put on ${pending.onto ? cardName(s, pending.onto) : 'the target'}.`
      : pending.forResolution === 'punisher'
      ? `${cardName(s, pending.card)}: you lose ${pending.lifeLoss ?? 0} life unless you sacrifice a nonland permanent of your choice or discard a card. Choose one.`
      : pending.forResolution === 'revealAgain'
      ? `${cardName(s, pending.card)}: reveal the next card and put it into your hand, losing life equal to its mana value (you have ${s.players[ME]?.life ?? 0} life), or stop?`
      : pending.forResolution === 'exileMore'
      ? `${cardName(s, pending.card)}: exile the top card of your library, or stop? (Total mana value so far: ${s.resolving?.exiledAsChosen?.total ?? 0}; ${s.resolving?.exiledAsChosen?.limit ?? 13} or less lets you cast the spells free.)`
      : pending.options.length > 3
      ? `${cardName(s, pending.card)}: choose one as it enters.`
      : `${cardName(s, pending.card)}: choose ${pending.options.join(' or ')} as it enters.`;
    const myriadLabel = (option: string) => (pending.myriad && option === 'Attack the player' ? `Attack ${pending.myriad.opponent}` : option);
    // Before anything is typed, the creature types of your own cards in hand, on the battlefield and in your graveyard.
    const yours = longOptions ? ['hand', 'battlefield', 'graveyard'].flatMap((z) => s.players[ME]![z as 'hand']).map((id) => s.cards[id] && defOf(s.cards[id]!.defId))
      .filter((d) => !!d && d.types.includes('creature')).flatMap((d) => d!.subtypes ?? []) : [];
    if (longOptions) text = `${text} Type to search${yours.length ? ', or pick one of your creature types' : ''}.`;
    buttons = (longOptions ? matchingOptions(pending.options, optionQuery, yours) : pending.options).map((option) => ({ label: pending.forResolution === 'counterKind' ? `${option} counter` : myriadLabel(option), onClick: () => p.submit([{ type: 'ChooseOption', player: ME, option }]) }));
  } else if (pending.kind === 'orderTriggers') {
    // Rule 603.3b: click your triggers in the order they should resolve.
    const n = pending.count;
    const label = (i: number) => {
      const t = s.triggerQueue[i]!;
      return `${cardName(s, t.source)}: ${triggerText(queuedTriggerSpec(s, t))}`;
    };
    text = orderPicks.length
      ? `Resolve order so far: ${orderPicks.map((i, k) => `${k + 1}. ${cardName(s, s.triggerQueue[i]!.source)}`).join(' · ')}. Click the next one.`
      : `${n} of your abilities trigger at once. Click them in the order they should resolve, first to last (the last one goes on the stack first).`;
    const remaining = Array.from({ length: n }, (_, i) => i).filter((i) => !orderPicks.includes(i));
    const finish = (picks: number[]) => p.submit([{ type: 'OrderTriggers', player: ME, order: picks }]);
    buttons = [
      ...remaining.map((i) => ({
        label: `${orderPicks.length + 1}. ${label(i).slice(0, 90)}`,
        onClick: () => {
          const next = [...orderPicks, i];
          // The last one is decided by the others.
          if (next.length >= n - 1) finish([...next, ...remaining.filter((r) => r !== i)]);
          else setOrderPicks(next);
        },
      })),
      ...(orderPicks.length ? [{ label: 'Start over', onClick: () => setOrderPicks([]) }] : []),
      {
        label: 'Keep this order',
        onClick: () => {
          const first = getLegalActions(s).find((a) => a.type === 'OrderTriggers');
          if (first) p.submit([first]);
        },
        primary: true,
      },
    ];
  } else if (pending.kind === 'chooseModes') {
    const t = s.triggerQueue[0]!;
    const spec = queuedTriggerSpec(s, t);
    const labels = modeLabels(s.cards[t.source]!.defId, spec.modes);
    text = `${cardName(s, t.source)}: choose its modes before it goes on the stack.`;
    buttons = getLegalActions(s).flatMap((action) => action.type === 'ChooseModes'
      ? [{
          // "Choose two" (Craftwork Crusher) lists each pair; "both" for a commander's bonus mode.
          label: spec.chooseModes
            ? action.modes.map((m) => labels[m] ?? `Mode ${m + 1}`).join(' + ')
            : action.modes.length > 1 ? 'Both modes' : labels[action.modes[0]!] ?? `Mode ${action.modes[0]! + 1}`,
          onClick: () => p.submit([action]),
          primary: !spec.chooseModes && action.modes.length > 1,
        }]
      : []);
  } else if (pending.kind === 'bottomCards') {
    const n = pending.count;
    text = `Your new hand: click ${n} card${n === 1 ? '' : 's'} to put on the bottom of your library, one for each mulligan you've taken${freeMulligans(s) > 0 ? ' after the free one' : ''} (${p.bottomPicks.length}/${n} chosen). Then you decide again whether to keep.`;
    buttons = [
      ...(p.bottomPicks.length > 0 ? [{ label: 'Clear', onClick: () => p.setBottomPicks([]) }] : []),
      ...(p.bottomPicks.length === n
        ? [{ label: 'Put on bottom', onClick: () => p.submit([{ type: 'BottomCards', player: ME, cards: p.bottomPicks }]), primary: true }]
        : []),
    ];
  } else if (pending.kind === 'chooseLegend') {
    text = `Legend rule: you control more than one ${pending.name}. Click the one to keep; the others go to your graveyard.`;
  } else if (pending.kind === 'commanderZone') {
    text = `Your commander ${cardName(s, pending.card)} went to your ${pending.zone}. Move it to the command zone?`;
    buttons = [
      { label: `Leave it in your ${pending.zone}`, onClick: () => p.submit([{ type: 'CommanderZone', player: ME, toCommand: false }]) },
      { label: 'Command zone', onClick: () => p.submit([{ type: 'CommanderZone', player: ME, toCommand: true }]), primary: true },
    ];
  } else if (pending.kind === 'chooseMana') {
    text = 'Choose a color of mana to add.';
    buttons = (pending.options ?? COLORS).map(mana=>({label:'Add {' + mana + '}',onClick:()=>p.submit([{type:'ChooseMana',player:YOU,mana}])}));
  } else if (pending.kind === 'exileTop') {
    text = 'Draw Arcanum: exile ' + cardName(s, pending.card) + ' face down, or leave it on top?';
    buttons = [
      { label: 'Exile face down', onClick: () => p.submit([{ type: 'ExileTop', player: ME, exile: true }]), primary: true },
      { label: 'Keep on top', onClick: () => p.submit([{ type: 'ExileTop', player: ME, exile: false }]) },
    ];
  } else if (pending.kind === 'surveil') {
    const scrying = !!pending.scry;
    text = `${scrying ? 'Scry' : 'Surveil'}: keep ${cardName(s, pending.card)} on top of your library, or put it ${scrying ? 'on the bottom of your library' : 'into your graveyard'}?`;
    buttons = [
      { label: scrying ? 'Bottom of library' : 'Graveyard', onClick: () => p.submit([{ type: 'Surveil', player: ME, toGraveyard: true }]) },
      { label: 'Keep on top', onClick: () => p.submit([{ type: 'Surveil', player: ME, toGraveyard: false }]), primary: true },
    ];
  } else if (pending.kind === 'declareAttackers') {
    const goaded = Object.values(p.view.stats).some(st=>st.goadedBy?.length);
    const many = s.turnOrder.filter((o) => o !== ME && !p.view.players[o]!.eliminated).length > 1;
    text = `Declare attackers: click your creatures to attack${many ? ` ${p.currentDefender} (click an opponent to switch)` : ''}.`;
    if (p.targetPw && s.cards[p.targetPw]) text += ` The next attackers you choose go for ${cardName(s, p.targetPw)} (click it again to attack the player).`;
    else if (Object.values(s.cards).some((c) => c.zone === 'battlefield' && c.controller !== ME && defOf(c.defId).types.includes('planeswalker'))) text += ' Click an opponent’s planeswalker to attack it instead of the player.';
    if (goaded) text += ' Goaded creatures must attack and avoid their goader when able.';
    const all = new Map([...p.canAttackIds].filter((id) => canAttackPlayer(s, s.cards[id]!, p.attackers.get(id) ?? p.currentDefender)).map((id) => [id, p.attackers.get(id) ?? p.currentDefender]));
    const declare = (m: Map<InstanceId, PlayerId>) => {
      const attacks = [...m].map(([attacker, defender]) => ({ attacker, defender, ...(p.attackPw.has(attacker) ? { planeswalker: p.attackPw.get(attacker)! } : {}) }));
      // Propaganda and friends: choose the mana for the tax, then the declaration goes with the taps.
      const tax = attackTax(s, attacks);
      const declaration: Action = { type: 'DeclareAttackers', player: ME, attacks };
      if (tax > 0) p.onPay('Attack', declaration, `{${tax}}`);
      else p.submit([declaration]);
    };
    const taxed = p.session.opponents.filter((o) => !p.view.players[o]!.eliminated && attackTaxFor(s, o) > 0);
    if (taxed.length > 0) text += ` Attacking ${taxed.map((o) => `${o} costs {${attackTaxFor(s, o)}}`).join(', ')} for each creature.`;
    // Nils: creatures with counters cost {X} more each, X = their counters.
    const perCounter = p.session.opponents.filter((o) => !p.view.players[o]!.eliminated && [...p.canAttackIds].some((id) => attackTaxFor(s, o, s.cards[id]!) > attackTaxFor(s, o)));
    if (perCounter.length > 0) text += ` Attacking ${perCounter.join(', ')} with a creature that has counters costs {X} more, X = its counters.`;
    buttons = [
      { label: 'Select all', onClick: () => p.setAttackers(all) },
      { label: 'No attack', onClick: () => declare(new Map()) },
      {
        label: p.attackers.size > 0 ? `Attack with ${p.attackers.size}` : 'Attack',
        onClick: () => declare(p.attackers),
        primary: true,
      },
    ];
  } else if (pending.kind === 'assignCombatDamage') {
    // Rule 510.1c: divide the damage among the blockers as you choose; with trample, past them once each has lethal damage.
    const names = pending.blockers.map((id) => cardName(s, id));
    const label = (i: number) => (names.filter((n) => n === names[i]).length > 1 ? `${names[i]} #${names.slice(0, i + 1).filter((n) => n === names[i]).length}` : names[i]!);
    const defender = pending.defender?.kind === 'player' ? (pending.defender.player === ME ? 'you' : pending.defender.player) : pending.defender?.kind === 'card' ? cardName(s, pending.defender.card) : '';
    const picks = damagePicks.length === pending.blockers.length + (pending.defender ? 1 : 0) ? damagePicks : defaultDamagePicks(pending);
    const left = pending.amount - picks.reduce((a, b) => a + b, 0);
    const split = [...pending.blockers.map((_, i) => `${label(i)} ${picks[i]} (lethal ${pending.lethal[i]})`), ...(pending.defender ? [`${defender} ${picks.at(-1)}`] : [])].join(', ');
    text = `Divide ${cardName(s, pending.attacker)}'s ${pending.amount} combat damage: ${split}.${left > 0 ? ` ${left} left to assign.` : ''}${pending.defender ? ' Trample: damage goes past the blockers only once each has lethal damage.' : ''}`;
    const problem = damagePicksProblem(pending, picks);
    const allLethal = pending.blockers.every((_, i) => picks[i]! >= pending.lethal[i]!);
    buttons = [
      ...pending.blockers.map((_, i) => ({ label: `+1 to ${label(i)}`, disabled: left === 0, onClick: () => setDamagePicks(addDamagePick(pending, picks, i)) })),
      ...(pending.defender ? [{ label: `+1 to ${defender}`, disabled: left === 0 || !allLethal, onClick: () => setDamagePicks(addDamagePick(pending, picks, pending.blockers.length)) }] : []),
      { label: 'Clear', disabled: left === pending.amount, onClick: () => setDamagePicks(picks.map(() => 0)) },
      { label: 'Default split', onClick: () => setDamagePicks(defaultDamagePicks(pending)) },
      { label: 'Assign damage', primary: true, disabled: !!problem, ...(problem ? { title: problem } : {}), onClick: () => p.submit([damagePicksAction(pending, picks)]) },
    ];
  } else if (pending.kind === 'declareBlockers') {
    text = 'Declare blockers: click an attacker, then the creature that blocks it. Click a blocker again to undo.';
    const declare = (m: Map<InstanceId, InstanceId>) =>
      p.submit([{ type: 'DeclareBlockers', player: ME, blocks: [...m].map(([blocker, attacker]) => ({ blocker, attacker })) }]);
    buttons = [
      { label: 'No blocks', onClick: () => declare(new Map()) },
      { label: p.blocks.size > 0 ? `Block with ${p.blocks.size}` : 'Confirm blocks', onClick: () => declare(p.blocks), primary: true },
    ];
  } else if (pending.kind === 'decide') {
    const item = s.stack.at(-1)!;
    const spec = item.kind === 'ability' ? triggerSpec(s, item) : undefined;
    const source = item.kind === 'ability' ? item.source : item.card;
    text = `${cardName(s, source)}: ${spec ? triggerText(spec) : ''}`;
    const yes: Action = { type: 'Decide', player: ME, accept: true };
    const mana = spec?.cost?.mana;
    // "You may pay {X}" (Tester of the Tangential): any X, 0 included, as far as your mana goes; one button for each.
    // The useful X (the counters it has) is the highlighted one.
    const useful = mana && /\{X\}/.test(mana) && item.kind === 'ability' ? triggerCostMaxX(s, item) : 0;
    let affordable = 0;
    if (mana && /\{X\}/.test(mana)) while (affordable < 1000 && planTaps(s, ME, triggerManaCost(mana, affordable + 1))) affordable++;
    if (mana && /\{X\}/.test(mana)) buttons = [
      { label: 'No', onClick: () => p.submit([{ type: 'Decide', player: ME, accept: false }]) },
      ...Array.from({ length: affordable + 1 }, (_, x) => x).map((x) => ({
        label: `Pay {${x}}`,
        onClick: () => (x === 0
          ? p.submit([{ type: 'Decide', player: ME, accept: true, x: 0 }])
          : p.onPay(`${cardName(s, source)}: pay {${x}}`, { type: 'Decide', player: ME, accept: true, x } as Action, `{${x}}`)),
        primary: useful > 0 && x === Math.min(useful, affordable),
      })),
    ];
    else buttons = [
      { label: 'No', onClick: () => p.submit([{ type: 'Decide', player: ME, accept: false }]) },
      {
        label: spec?.cost ? 'Yes, pay' : 'Yes',
        // A mana cost: choose the mana to pay it with, then confirm.
        onClick: () => (mana && /[1-9WUBRGC]/.test(mana) ? p.onPay(`${cardName(s, source)}: pay`, yes, mana) : p.submit([yes])),
        primary: true,
      },
    ];
  } else {
    // Hold priority: keep it after casting, to add more before anyone responds (rule 117.3c).
    // Only offered when you could do something at instant speed and pay for it (rules 117.1a, 117.3c).
    const canHold = p.session.canHoldPriority();
    const holdButton = {
      label: p.session.keepPriority && canHold ? 'Holding priority ✓' : 'Hold priority',
      disabled: !canHold,
      title: canHold
        ? 'Keep priority after you cast or activate, to add more before anyone responds'
        : 'You have no instant, flash spell or ability you could use and pay for right now',
      onClick: () => {
        p.session.keepPriority = !p.session.keepPriority;
        setOrderPicks((x) => [...x]);
      },
    };
    const top = s.stack.at(-1);
    if (top) {
      const src = top.kind === 'spell' ? top.card : top.source;
      const whose = top.controller === YOU ? 'Your' : `${top.controller}'s`;
      text = `${whose} ${cardName(s, src)}${top.kind === 'ability' ? ' ability' : ''} is on the stack. Respond with a legal spell or ability. It resolves after everyone passes in succession.`;
      buttons = [...(canHold ? [holdButton] : []), { label: 'Pass priority', onClick: () => p.submit([{ type: 'PassPriority', player: ME }]), primary: true }];
    } else {
      const yours = s.activePlayer === YOU;
      const main = s.step === 'main1' || s.step === 'main2';
      text = s.activePlayer === ME && ME !== YOU && main
        ? `Playing ${ME}'s turn — ${stepName(s.step).toLowerCase()}: play a land, cast a spell, or use an ability from their hand and board. Glowing cards are playable.`
        : yours && main
        ? `${stepName(s.step)}: play a land, cast a spell, or use an ability. Glowing cards are playable.`
        : s.players[s.activePlayer]?.eliminated
        ? `${s.activePlayer} left the game; their turn goes on without them. ${stepName(s.step)}: cast a legal instant or use an ability.`
        : `${yours ? 'Your' : `${s.activePlayer}'s`} ${stepName(s.step).toLowerCase()}: cast a legal instant or use an ability.`;
      buttons = [...(canHold ? [holdButton] : []), { label: 'Pass priority', onClick: () => p.submit([{ type: 'PassPriority', player: ME }]), primary: true }];
    }
  }
  // Channel (Yavimaya Bloomsage): any time you could activate a mana ability this turn, 1 life for {C}.
  if (p.yourMove && !p.menu && p.session.legal().some((a) => a.type === 'PayLifeForMana' && a.player === ME)) {
    buttons = [{ label: 'Pay 1 life: add {C}', onClick: () => p.submit([{ type: 'PayLifeForMana', player: ME }]) }, ...buttons];
  }

  const chip = moveChip({ over: pending.kind === 'gameOver', yourMove: p.yourMove, decider: pending.kind === 'gameOver' ? null : decisionMaker(s, pending.player), actor: ME, you: YOU });
  return (
    <div className={`prompt ${p.yourMove ? 'yours' : ''} ${p.busy ? 'busy' : ''} ${p.menu ? 'modal-choice ability-menu' : pending.kind === 'chooseModes' || buttons.reduce((n, b) => n + b.label.length, 0) > 110 ? 'modal-choice' : ''}`}>
      {chip && (
        <span className={`prompt-chip ${chip.yours ? 'yours' : 'waiting'}`}>
          {chip.label}
          {!chip.yours && <span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span>}
        </span>
      )}
      <div className="prompt-text"><ManaText text={text} size={17} /></div>
      {/* Paying (rule 601.2h): you choose which floating mana pays; click one to keep it floating instead. */}
      {p.yourMove && p.paying && !p.menu && keepUnits(p.planState.players[ME]!.manaPool, p.paying.keep ?? {}).length > 0 && <div className="keep-mana" role="group" aria-label="Floating mana: click one to keep it">
        <span className="keep-mana-label">Floating mana (click to keep):</span>
        {keepUnits(p.planState.players[ME]!.manaPool, p.paying.keep ?? {}).map((u, i) => (
          <button key={`${i}:${u.mana}`} className={`keep-unit ${u.kept ? 'kept' : ''}`} aria-pressed={u.kept} onClick={() => p.onToggleKeep(u.mana, u.kept)} title={u.kept ? 'Kept floating: click to spend it' : 'Click to keep this mana floating'}>
            <ManaText text={`{${u.mana}}`} />
          </button>
        ))}
      </div>}
      {p.yourMove && p.menu?.modes && <fieldset className="mode-options">
        <legend>Choose modes</legend>
        {p.menu.modes.repeat
          // "You may choose the same mode more than once": a count for each mode.
          ? p.menu.modes.labels.map((label, index) => {
            const times = modePicks.filter((i) => i === index).length;
            return <div key={index} className="mode-repeat">
              <button aria-label={`One fewer: ${label}`} disabled={times === 0} onClick={() => setModePicks((picks) => { const at = picks.lastIndexOf(index); return picks.filter((_, i) => i !== at); })}>−</button>
              <span className="mode-count">{times}</span>
              <button aria-label={`One more: ${label}`} disabled={!canAddMode(p.menu!.modes!.keys, modePicks, index)} onClick={() => setModePicks((picks) => [...picks, index])}>+</button>
              <span><ManaText text={label} size={13} /></span>
            </div>;
          })
          : p.menu.modes.labels.map((label, index) => <label key={index}>
            <input type="checkbox" checked={modePicks.includes(index)} disabled={!p.menu!.modes!.keys.some(key => key.split('+').includes(String(index)))} onChange={e => setModePicks(picks => e.target.checked ? [...picks, index] : picks.filter(i => i !== index))} />
            <span>{label}</span>
          </label>)}
      </fieldset>}
      {p.yourMove && longOptions && <input className="option-search" type="search" aria-label="Search the options" placeholder="Search…" value={optionQuery} onChange={(e) => setOptionQuery(e.target.value)} />}
      <div className="prompt-buttons">
        {buttons.map((b, i) => (
          // Labels can repeat (two copies of the same trigger), so the key includes the position.
          <button key={`${i}:${b.label}`} className={b.primary ? 'primary' : ''} onClick={b.onClick} disabled={b.disabled} title={b.title}>
            <ManaText text={b.label} />
          </button>
        ))}
      </div>
    </div>
  );
}
