// Rules simplifications, part 8: proliferate is the player's choice, and
// "you may cast target card from your graveyard" happens right away.
import { describe, expect, it } from 'vitest';
import { actionDivision, AliasBook, applyAction, characteristics, convokeAssignments, currentDefinition, definitionSubtypes, getLegalActions, hasKeyword, isEveryCreatureType, manaValue, matchesObject, objectManaValue, parseManaCost, playerUpdate, powerOf, resolveAction, toughnessOf, viewFor, visibleCards, type Action, type GameEvent, type GameState, type Target } from '@nexus/engine';
import { basicAi, proliferatePicks } from '../src/ai.ts';
import { planTaps, tapActions } from '../src/mana.ts';
import { playableCards } from '../src/index.ts';
import { activatedText, describe as describeEvent, rulesSummary, triggerText } from '../src/narrate.ts';
import { CARD_DEFS, SCRYFALL, validateCardDefinition } from '@nexus/cards';
import { act, actWithEvents, cast, fight, goTo, mana, newGame, put, rejected, settle } from './kit-helpers.ts';
import { moveCard } from '../../engine/src/state.ts';

describe('rules simplifications, part 8', () => {
  it('Torrential Gearhulk on an opponent’s turn: you may cast the instant right away, and only then', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    s = goTo(s, 'end');
    s = goTo(s, 'main1');
    expect(s.activePlayer).toBe('P2');
    const bolt = put(s, 'P1', 'lightning-bolt', 'graveyard');
    const gearhulk = put(s, 'P1', 'torrential-gearhulk', 'hand');
    s.players.P1!.manaPool = { W: 0, U: 2, B: 0, R: 0, G: 0, C: 4 };
    // P2 passes; P1 flashes in the Gearhulk.
    s = act(s, { type: 'PassPriority', player: 'P2' });
    s = act(s, { type: 'CastSpell', player: 'P1', card: gearhulk, targets: [] });
    s = settle(s, { accept: true, targets: (opts) => opts.find((t) => t[0]?.kind === 'card' && t[0].card === bolt)! }).state;
    expect(s.cards[bolt]!.castPermission).toMatchObject({ player: 'P1', free: true, immediate: true });
    // P1 is offered the free cast now.
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P1' });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === bolt)).toBe(true);
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] })).state;
    expect(s.players.P2!.life).toBe(17);
    expect(s.cards[bolt]!.zone).toBe('exile');
  });

  it('Proliferate twice (Tekuthal): two choices, the second after the first is applied', () => {
    let s = newGame();
    put(s, 'P1', 'tekuthal-inquiry-dominus');
    const rat = put(s, 'P1', 'undercity-dire-rat', 'battlefield', { counters: 1 });
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { U: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] });
    for (let i = 0; i < 6 && s.pending.kind !== 'chooseCards'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    expect(s.pending).toMatchObject({ purpose: 'proliferate', proliferateRounds: 2 });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [rat] });
    expect(s.cards[rat]!.counters).toBe(2);
    expect(s.pending).toMatchObject({ purpose: 'proliferate', proliferateRounds: 1 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(s.cards[rat]!.counters).toBe(2);
  });
});

describe('rules simplifications, part 9: "you may cast/play it" right away', () => {
  const rigWith = (hiddenId: string) => {
    const s = newGame();
    const rig = put(s, 'P1', 'fight-rigging');
    const hidden = put(s, 'P1', hiddenId, 'exile');
    s.cards[hidden]!.linkedExile = { source: rig, sourceObject: s.cards[rig]!.zoneChanges ?? 0, lookers: ['P1'] };
    const big = put(s, 'P1', 'undercity-dire-rat', 'battlefield', { counters: 6 }); // 8/8 with the trigger's counter
    return { s, hidden, big };
  };

  it('Fight Rigging: a land found may be played at the beginning of combat (using the turn’s land play)', () => {
    let { s, hidden } = rigWith('forest');
    s = goTo(s, 'beginCombat');
    expect(s.cards[hidden]!.castPermission).toMatchObject({ player: 'P1', free: true, immediate: true, ignoreTiming: true });
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P1' });
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === hidden)).toBe(true);
    s = act(s, { type: 'PlayLand', player: 'P1', card: hidden });
    expect(s.cards[hidden]!.zone).toBe('battlefield');
    expect(s.players.P1!.landsPlayedThisTurn).toBe(1);
  });

  it('Fight Rigging: with the land play used, the land can’t be played; passing ends the chance', () => {
    let { s, hidden } = rigWith('forest');
    s.players.P1!.landsPlayedThisTurn = 1;
    s = goTo(s, 'beginCombat');
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand' && a.card === hidden)).toBe(false);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.cards[hidden]!.castPermission).toBeUndefined();
  });

  it('Strago and Relm: the found card may be cast right away, ignoring timing', () => {
    const s = newGame();
    const strago = put(s, 'P1', 'strago-and-relm');
    const bolt = put(s, 'P2', 'lightning-bolt', 'library');
    s.players.P2!.library = [bolt, ...s.players.P2!.library.filter((id) => id !== bolt)];
    mana(s, 'P1', { R: 1, C: 2 });
    const t = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: strago, ability: 0, targets: [{ kind: 'player', player: 'P2' }] })).state;
    expect(t.cards[bolt]!.castPermission).toMatchObject({ player: 'P1', free: true, immediate: true, ignoreTiming: true });
  });

  it('Emet-Selch: declining to cast keeps the once-each-turn for a later trigger', () => {
    let s = newGame();
    const emet = put(s, 'P1', 'emet-selch-of-the-third-seat');
    const path = put(s, 'P1', 'path-to-exile', 'graveyard');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] })).state;
    expect(s.cards[path]!.castPermission).toMatchObject({ immediate: true });
    s = act(s, { type: 'PassPriority', player: 'P1' }); // not cast
    expect(s.cards[path]!.castPermission).toBeUndefined();
    expect(s.triggeredThisTurn).not.toContain(`${emet}#0`);
    // The opponent loses life again: it triggers again.
    const shock = put(s, 'P1', 'lightning-bolt', 'hand');
    // P2 passes too; when P1 next has priority (an instant: any step), Bolt again.
    for (let i = 0; i < 6 && !(s.pending.kind === 'priority' && s.pending.player === 'P1'); i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    mana(s, 'P1', { R: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: shock, targets: [{ kind: 'player', player: 'P2' }] })).state;
    expect(s.cards[path]!.castPermission).toMatchObject({ immediate: true });
  });
});

describe('rules simplifications, part 10: Kefka, Blue Mage’s Cane, multikicker', () => {
  it('Kefka: the owners lose life after you’re done casting, not as each spell is cast', () => {
    let s = newGame();
    put(s, 'P1', 'kefka-dancing-mad');
    const spell = put(s, 'P2', 'harmonize', 'graveyard');
    s = goTo(s, 'end');
    expect(s.cards[spell]!.castPermission).toMatchObject({ immediate: true, ownerLosesLife: true });
    const life = s.players.P2!.life;
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] });
    // Cast, but P1 hasn't finished: no life lost yet.
    expect(s.players.P2!.life).toBe(life);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.players.P2!.life).toBe(life - 4);
  });

  it('Blue Mage’s Cane: the copy is cast right away; the card stays in exile, and the chance ends after', () => {
    let s = newGame();
    const cane = put(s, 'P1', 'blue-mages-cane', 'hand');
    mana(s, 'P1', { U: 1, C: 2 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: cane, targets: [] })).state;
    const hero = s.cards[cane]!.attachedTo!;
    const spell = put(s, 'P2', 'harmonize', 'graveyard');
    s.cards[hero]!.summoningSick = false;
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: hero, defender: 'P2' }] }), {
      targets: (options) => options.find((o) => o[0]?.kind === 'card' && o[0].card === spell)!,
    }).state;
    expect(s.cards[spell]!.castPermission).toMatchObject({ immediate: true, asCopy: true, manaCost: '{3}' });
    // Not cast: passing ends the chance.
    const declined = act(s, { type: 'PassPriority', player: 'P1' });
    expect(declined.cards[spell]!.castPermission).toBeUndefined();
    mana(s, 'P1', { C: 3 });
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] })).state;
    expect(s.cards[spell]!.zone).toBe('exile');
  });

  it('Multikicker: as many times as your mana could pay (more than six)', () => {
    const s = newGame();
    const chalice = put(s, 'P1', 'everflowing-chalice', 'hand');
    mana(s, 'P1', { C: 16 });
    const kicks = getLegalActions(s).flatMap((a) => (a.type === 'CastSpell' && a.card === chalice ? [a.kicks ?? 0] : []));
    expect(Math.max(...kicks)).toBe(8);
  });
});

describe('rules simplifications, part 11: delayed triggers use the stack', () => {
  it('Yuna, Grand Summoner: casting the next creature spell triggers; the counters come from that trigger', () => {
    let s = newGame();
    const yuna = put(s, 'P1', 'yuna-grand-summoner');
    const rat = put(s, 'P1', 'undercity-dire-rat', 'hand');
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: yuna, mana: 'B' });
    mana(s, 'P1', { C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: rat, targets: [] });
    // The trigger waits above the creature spell.
    expect(s.stack.map((i) => i.kind)).toEqual(['spell', 'ability']);
    expect(s.stack[1]).toMatchObject({ kind: 'ability', source: yuna });
    s = settle(s).state;
    expect(s.cards[rat]!.counters).toBe(2);
  });

  it('Blitz/unearth: the end step trigger goes on the stack and does nothing to a new object', () => {
    for (const flicker of [false, true]) {
      let s = newGame();
      const rat = put(s, 'P1', 'undercity-dire-rat');
      s.cards[rat]!.blitzed = true;
      s = goTo(s, 'main2');
      // Into the end step: the trigger is put on the stack.
      for (let i = 0; i < 4 && s.step !== 'end'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
      expect(s.step).toBe('end');
      expect(s.stack).toHaveLength(1);
      expect(s.stack[0]).toMatchObject({ kind: 'ability', source: rat });
      // In response, it leaves and returns (a new object): the sacrifice does nothing.
      if (flicker) s.cards[rat]!.zoneChanges = (s.cards[rat]!.zoneChanges ?? 0) + 2;
      s = settle(s).state;
      expect(s.cards[rat]!.zone).toBe(flicker ? 'battlefield' : 'graveyard');
    }
  });
});

describe('rules simplifications, part 12: "add mana" abilities are mana abilities', () => {
  it('Ferrous Lake: {1}, {T}: Add {U}{R} without the stack, and the computer can plan with it', async () => {
    const { manaAbilityActions } = await import('@nexus/engine');
    const { planTaps } = await import('../src/mana.ts');
    let s = newGame();
    const lake = put(s, 'P1', 'ferrous-lake');
    const waste = put(s, 'P1', 'wastes');
    s = goTo(s, 'main1');
    expect(planTaps(s, 'P1', '{U}{R}')?.map((t) => t.card)).toEqual([waste, lake]);
    mana(s, 'P1', { C: 1 });
    expect(manaAbilityActions(s, 'P1').some((a) => a.type === 'ActivateManaAbility' && a.card === lake && a.output === 0)).toBe(true);
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: lake, mana: 'U', output: 0, payWith: 0 });
    expect([s.stack.length, s.players.P1!.manaPool.C, s.players.P1!.manaPool.U, s.players.P1!.manaPool.R, s.cards[lake]!.tapped]).toEqual([0, 0, 1, 1, true]);
  });
});

describe('rules simplifications, part 14: Requiem Monolith’s granted ability uses the stack', () => {
  const grant = (s: GameState, monolith: string, creature: string, takeOne: boolean) => {
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: monolith, ability: 0, targets: [{ kind: 'card', card: creature }] }).state;
    const chooser = s.pending.kind === 'chooseCards' ? s.pending.player : 'P1';
    return act(s, { type: 'ChooseCards', player: chooser, cards: takeOne ? [monolith] : [] });
  };

  it('the trigger goes on the stack under the creature’s controller, who draws', () => {
    let s = newGame();
    const monolith = put(s, 'P1', 'requiem-monolith');
    const theirs = put(s, 'P2', 'icecave-crasher');
    s = goTo(s, 'main1');
    const [hand1, hand2, life2] = [s.players.P1!.hand.length, s.players.P2!.hand.length, s.players.P2!.life];
    expect(s.pending.kind).toBe('priority');
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: monolith, ability: 0, targets: [{ kind: 'card', card: theirs }] }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'mark' });
    s = act(s, { type: 'ChooseCards', player: 'P2', cards: [monolith] });
    expect(s.stack.map((i) => i.controller)).toEqual(['P2']);
    expect(s.players.P2!.hand.length).toBe(hand2);
    s = settle(s).state;
    expect([s.players.P2!.hand.length, s.players.P2!.life, s.players.P1!.hand.length]).toEqual([hand2 + 1, life2 - 1, hand1]);
  });

  it('lethal damage still triggers it', () => {
    let s = newGame();
    const monolith = put(s, 'P1', 'requiem-monolith');
    const bear = put(s, 'P1', 'icecave-crasher');
    s.cards[bear]!.damage = 3;
    s = goTo(s, 'main1');
    const hand = s.players.P1!.hand.length;
    s = grant(s, monolith, bear, true);
    expect([s.cards[bear]!.zone, s.stack.length]).toEqual(['graveyard', 1]);
    s = settle(s).state;
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('combat damage from two blockers is one event: one trigger for the total, and it ends with the turn', () => {
    let s = newGame();
    const monolith = put(s, 'P1', 'requiem-monolith');
    const bear = put(s, 'P1', 'icecave-crasher');
    s.cards[bear]!.summoningSick = false;
    const rats = [put(s, 'P2', 'rank-rat'), put(s, 'P2', 'rank-rat')];
    s = goTo(s, 'main1');
    s = settle(grant(s, monolith, bear, false)).state;
    const [hand, life] = [s.players.P1!.hand.length, s.players.P1!.life];
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: bear, defender: 'P2' }] });
    for (let i = 0; i < 10 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, getLegalActions(s).find((a) => a.type === 'PassPriority') ?? getLegalActions(s)[0]!);
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: rats.map((blocker) => ({ blocker, attacker: bear })) });
    for (let i = 0; i < 20 && s.cards[bear]!.damage === 0; i++) s = act(s, getLegalActions(s).find((a) => a.type === 'PassPriority') ?? getLegalActions(s)[0]!);
    expect(s.cards[bear]!.damage).toBe(2);
    expect(s.stack.filter((i) => i.controller === 'P1' && 'amount' in i && i.amount === 2)).toHaveLength(1);
    s = settle(s).state;
    expect([s.players.P1!.hand.length, s.players.P1!.life]).toEqual([hand + 2, life - 2]);
    // Next turn the creature no longer has the ability.
    s = settle(goTo(s, 'end')).state;
    s = settle(goTo(s, 'main1')).state;
    expect(s.temporaryEffects.some((e) => e.affected === bear && e.trigger)).toBe(false);
  });

  it('the stack and card text read "Whenever this creature is dealt damage … that many"', async () => {
    const { activatedText } = await import('../src/narrate.ts');
    const { CARD_DEFS } = await import('@nexus/cards');
    const text = activatedText(CARD_DEFS['requiem-monolith']!.activated![0]!);
    expect(text).toContain('Whenever this creature is dealt damage');
    expect(text).toContain('that many');
    expect(text).not.toContain('permanents destroyed');
  });
});

describe('rules simplifications, part 15: escalate taps the creatures you choose', () => {
  type Cast = Extract<Action, { type: 'CastSpell' }>;
  const effortCasts = (s: GameState, effort: string, extra: number) => getLegalActions(s)
    .filter((a): a is Cast => a.type === 'CastSpell' && a.card === effort && (a.modes?.length ?? 1) === extra + 1);
  const setup = () => {
    const s = newGame();
    const big = put(s, 'P2', 'barret-wallace');
    const effort = put(s, 'P1', 'collective-effort', 'hand');
    return { s, big, effort };
  };

  it('any untapped creature you control can pay, summoning-sick and mana creatures too; the engine still checks', () => {
    let { s, big, effort } = setup();
    const elf = put(s, 'P1', 'elvish-mystic');
    const fresh = put(s, 'P1', 'coeurl');
    s = goTo(s, 'main1');
    s.cards[fresh]!.summoningSick = true;
    const theirs = put(s, 'P2', 'coeurl');
    const tapped = put(s, 'P1', 'undercity-dire-rat', 'battlefield', { tapped: true } as never);
    mana(s, 'P1', { W: 2, C: 1 });
    const two = effortCasts(s, effort, 1)[0]!;
    // The default leaves the mana creature for paying; the pool has both.
    expect([two.tapCreatures, [...two.tapCreaturesPool!].sort()]).toEqual([[fresh], [elf, fresh].sort()]);
    // With only a mana creature untapped, escalate is offered now (it used to skip mana creatures).
    const only = setup();
    put(only.s, 'P1', 'elvish-mystic');
    only.s = goTo(only.s, 'main1');
    mana(only.s, 'P1', { W: 2, C: 1 });
    expect(effortCasts(only.s, only.effort, 1).length).toBeGreaterThan(0);
    const base: Cast = { type: 'CastSpell', player: 'P1', card: effort, modes: [0, 2], targets: [{ kind: 'card', card: big }, { kind: 'player', player: 'P1' }] };
    for (const bad of [[theirs], [tapped], [elf, elf], [elf, fresh]]) expect(rejected(s, { ...base, tapCreatures: bad })).toMatch(/escalate/i);
    s = cast(s, { ...base, tapCreatures: [elf] }).state;
    expect([s.cards[elf]!.tapped, s.cards[fresh]!.tapped, s.cards[big]!.zone]).toEqual([true, false, 'graveyard']);
  });

  it('no choice, no pool', () => {
    let { s, effort } = setup();
    put(s, 'P1', 'coeurl');
    s = goTo(s, 'main1');
    mana(s, 'P1', { W: 2, C: 1 });
    const two = effortCasts(s, effort, 1)[0]!;
    expect([two.tapCreatures?.length, two.tapCreaturesPool]).toEqual([1, undefined]);
    expect(effortCasts(s, effort, 0).every((a) => !a.tapCreatures && !a.tapCreaturesPool)).toBe(true);
  });

  it('the computer taps a creature that couldn’t attack this turn first', async () => {
    const { basicAi } = await import('../src/ai.ts');
    let { s, effort } = setup();
    const ready = put(s, 'P1', 'coeurl');
    const sick = put(s, 'P1', 'coeurl');
    s = goTo(s, 'main1');
    s.cards[ready]!.summoningSick = false;
    s.cards[sick]!.summoningSick = true;
    mana(s, 'P1', { W: 2, C: 4 });
    const ai = basicAi(1);
    let chose: Cast | undefined;
    for (let i = 0; i < 6 && !chose; i++) {
      const a = ai(s, getLegalActions(s));
      if (a.type === 'CastSpell' && a.card === effort) chose = a;
      else s = act(s, a);
    }
    expect(chose).toBeTruthy();
    expect([chose!.modes, chose!.tapCreatures]).toEqual([[0, 2], [sick]]);
    expect(applyAction(s, chose!).ok).toBe(true);
  });

  it('online: the pool is aliased, and a chosen alias maps back', async () => {
    const { AliasBook, playerUpdate, resolveAction } = await import('@nexus/engine');
    let { s, big, effort } = setup();
    const mine = [put(s, 'P1', 'coeurl'), put(s, 'P1', 'coeurl')];
    s = goTo(s, 'main1');
    mana(s, 'P1', { W: 2, C: 1 });
    let n = 0;
    const book = new AliasBook(() => `alias${n++}`);
    const update = playerUpdate(s, 'P1', book);
    const listed = update.legal.find((a): a is Cast => a.type === 'CastSpell' && !!a.tapCreaturesPool)!;
    expect(listed.tapCreaturesPool!.some((id) => mine.includes(id))).toBe(false);
    const chosen = resolveAction({ ...listed, tapCreatures: [listed.tapCreaturesPool![1]!] }, book) as Cast;
    expect(mine).toContain(chosen.tapCreatures![0]);
    expect(applyAction(s, chosen).ok).toBe(true);
    void big;
  });
});

describe('rules simplifications, part 16: convoke with the creatures you choose', () => {
  type Cast = Extract<Action, { type: 'CastSpell' }>;

  it('a two-color creature covers whichever color is needed, and the assignment fits the mana you have', async () => {
    const { convokeCost } = await import('@nexus/engine');
    const s = newGame();
    const lyse = s.cards[put(s, 'P1', 'lyse-hext')]!; // white and blue
    const cat = s.cards[put(s, 'P1', 'coeurl')]!; // white
    const wu = { generic: 0, W: 1, U: 1 };
    // First-fit would spend Lyse on {W} and leave the Coeurl nothing to pay for.
    expect(convokeCost(s, wu, [lyse, cat])).toEqual({ generic: 0, W: 0, U: 0 });
    // With only {W} in the pool, Lyse pays the {U}.
    expect(convokeCost(s, wu, [lyse], (rest) => !rest.U)).toEqual({ generic: 0, W: 1, U: 0 });
  });

  it('Vote Out: any untapped creatures can convoke, mana creatures too, and the player picks which', () => {
    let s = newGame();
    const vote = put(s, 'P1', 'vote-out', 'hand');
    const cats = [put(s, 'P1', 'coeurl'), put(s, 'P1', 'coeurl')];
    const elf = put(s, 'P1', 'elvish-mystic');
    const victim = put(s, 'P2', 'coeurl');
    const theirs = put(s, 'P2', 'coeurl');
    s = goTo(s, 'main1');
    mana(s, 'P1', { B: 1, C: 2 });
    const casts = getLegalActions(s).filter((a): a is Cast => a.type === 'CastSpell' && a.card === vote && a.targets?.[0]?.kind === 'card' && a.targets[0].card === victim);
    const one = casts.find((a) => a.convoke?.length === 1)!;
    // The listed default keeps the mana creature for mana; the pool offers it.
    expect([one.convoke, [...one.convokePool!].sort()]).toEqual([[cats[0]], [...cats, elf].sort()]);
    // All three can convoke now (it used to leave out the mana creature).
    expect(casts.some((a) => a.convoke?.length === 3)).toBe(true);
    const base: Cast = { type: 'CastSpell', player: 'P1', card: vote, targets: [{ kind: 'card', card: victim }] };
    expect(rejected(s, { ...base, convoke: [theirs] })).toMatch(/convoke/i);
    s = cast(s, { ...base, convoke: [elf] }).state;
    expect([s.cards[elf]!.tapped, ...cats.map((c) => s.cards[c]!.tapped), s.cards[victim]!.zone]).toEqual([true, false, false, 'graveyard']);
  });
});

describe('rules simplifications, part 17: {X} has no cap of 12', () => {
  type Cast = Extract<Action, { type: 'CastSpell' }>;

  it('Stroke of Genius with 20 mana: X up to 17; the legal list shows 0-12 and 17 (with xMax), and any X in between can be cast', () => {
    let s = newGame();
    const stroke = put(s, 'P1', 'stroke-of-genius', 'hand');
    for (let i = 0; i < 25; i++) put(s, 'P1', 'island', 'library');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 1, C: 19 });
    const atMe = getLegalActions(s).filter((a): a is Cast => a.type === 'CastSpell' && a.card === stroke && a.targets?.[0]?.kind === 'player' && a.targets[0].player === 'P1');
    expect(atMe.map((a) => a.x)).toEqual([...Array.from({ length: 13 }, (_, i) => i), 17]);
    expect(atMe.filter((a) => a.xMax !== undefined).map((a) => [a.x, a.xMax])).toEqual([[17, 17]]);
    const hand = s.players.P1!.hand.length;
    s = cast(s, { type: 'CastSpell', player: 'P1', card: stroke, x: 15, targets: [{ kind: 'player', player: 'P1' }] }).state;
    expect([s.players.P1!.hand.length, s.players.P1!.manaPool.C]).toEqual([hand - 1 + 15, 2]);
  });

  it('Plumb the Forbidden: sacrifice more than 12 creatures', () => {
    let s = newGame();
    const plumb = put(s, 'P1', 'plumb-the-forbidden', 'hand');
    for (let i = 0; i < 14; i++) put(s, 'P1', 'coeurl');
    s = goTo(s, 'main1');
    mana(s, 'P1', { B: 1, C: 1 });
    const xs = getLegalActions(s).filter((a): a is Cast => a.type === 'CastSpell' && a.card === plumb).map((a) => a.x);
    expect(Math.max(...xs.map((x) => x ?? 0))).toBe(14);
  });
});

describe('rules simplifications, part 18: combat damage dealt at once is one event for damage triggers', () => {
  type Item = GameState['stack'][number];
  const pass = (s: GameState) => act(s, getLegalActions(s).find((a) => a.type === 'PassPriority') ?? getLegalActions(s)[0]!);
  const fromSource = (s: GameState, source: string) => s.stack.filter((i: Item) => i.kind === 'ability' && i.source === source);
  /** P1's attacker blocked by P2's blockers; stops once combat damage has been dealt (or the first-strike damage). */
  function combat(s: GameState, attacker: string, blockers: string[]): GameState {
    s.cards[attacker]!.summoningSick = false;
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });
    for (let i = 0; i < 10 && s.pending.kind !== 'declareBlockers'; i++) s = pass(s);
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: blockers.map((blocker) => ({ blocker, attacker })) });
    for (let i = 0; i < 20 && s.step !== 'combatDamage'; i++) s = pass(s);
    // Two blockers: the attacking player divides the damage (part 20); the default split.
    while (s.pending.kind === 'assignCombatDamage') s = act(s, getLegalActions(s)[0]!);
    return s;
  }

  it('Hexhaven Invigorator blocked by two creatures triggers once, for the total', () => {
    let s = newGame();
    const beast = put(s, 'P1', 'hexhaven-invigorator');
    const lands = [put(s, 'P1', 'forest', 'library'), put(s, 'P1', 'forest', 'library'), put(s, 'P1', 'forest', 'library')];
    const rats = [put(s, 'P2', 'rank-rat'), put(s, 'P2', 'rank-rat')];
    s = combat(s, beast, rats);
    expect(s.cards[beast]!.damage).toBe(2);
    const triggers = fromSource(s, beast);
    expect(triggers).toHaveLength(1);
    expect(triggers[0]!.kind === 'ability' && triggers[0]!.amount).toBe(2);
    s = settle(s).state;
    expect(lands.filter((id) => s.cards[id]!.zone === 'battlefield')).toHaveLength(2);
  });

  it('first-strike damage and regular damage are two events: two triggers', () => {
    let s = newGame();
    const beast = put(s, 'P1', 'hexhaven-invigorator');
    const page = put(s, 'P2', 'honorbound-page-forums-favor');
    const rat = put(s, 'P2', 'rank-rat');
    s = combat(s, beast, [page, rat]);
    expect(s.cards[beast]!.damage).toBe(3);
    expect(fromSource(s, beast).map((i) => i.kind === 'ability' && i.amount)).toEqual([3]);
    for (let i = 0; i < 20 && s.cards[beast]!.damage === 3; i++) s = pass(s);
    expect(s.cards[beast]!.damage).toBe(4);
    expect(fromSource(s, beast).map((i) => i.kind === 'ability' && i.amount)).toEqual([1]);
  });

  it('Cecil trampling over a blocker triggers once: "you lose that much life" for all of it', () => {
    let s = newGame();
    const cecil = put(s, 'P1', 'cecil-dark-knight-cecil-redeemed-paladin');
    s.temporaryEffects.push({ source: cecil, affected: cecil, keywords: ['Trample'] });
    const rat = put(s, 'P2', 'rank-rat');
    const life = s.players.P1!.life;
    s = combat(s, cecil, [rat]);
    for (let i = 0; i < 5 && s.players.P2!.life === 20 && s.pending.kind !== 'priority'; i++) s = act(s, getLegalActions(s)[0]!);
    const triggers = fromSource(s, cecil);
    expect(triggers).toHaveLength(1);
    expect(triggers[0]!.kind === 'ability' && triggers[0]!.amount).toBe(2);
    s = settle(s).state;
    expect(s.players.P1!.life).toBe(life - 2);
  });
});

describe('rules simplifications, part 19: Moonlit Meditation asks "you may"', () => {
  type Option = Extract<GameState['pending'], { kind: 'chooseOption' }>;
  /** Passes until Moonlit Meditation asks, or the stack is empty. */
  const untilAsked = (s: GameState) => {
    for (let i = 0; i < 12 && s.stack.length > 0 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };
  const tokens = (s: GameState) => s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken).map((id) => currentDefinition(s, s.cards[id]!).name);
  function setup(players = 2) {
    let s = newGame(players);
    const aura = put(s, 'P1', 'moonlit-meditation', 'hand');
    const host = put(s, 'P1', 'icecave-crasher');
    const knight = put(s, 'P1', 'knight-luminary', 'hand');
    const captain = put(s, 'P1', 'honored-knight-captain', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { U: 1, C: 2 });
    s = untilAsked(cast(s, { type: 'CastSpell', player: 'P1', card: aura, targets: [{ kind: 'card', card: host }] }).state);
    expect(s.cards[aura]!.attachedTo).toBe(host);
    mana(s, 'P1', { W: 3, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: knight }));
    return { s, aura, captain };
  }

  it('the first tokens of the turn: its controller is asked, and declining creates them as usual', () => {
    let { s, aura, captain } = setup();
    expect(s.pending.kind).toBe('chooseOption');
    const asked = s.pending as Option;
    expect([asked.player, asked.options, asked.firstTokens]).toEqual(['P1', ['Copies of Icecave Crasher', 'Human Soldier as usual'], { auras: [aura], turn: s.turnNumber }]);
    expect(getLegalActions(s).map((a) => a.type === 'ChooseOption' && a.option)).toEqual(asked.options);
    // Nothing of the action that creates them has happened yet: the Knight's trigger is still on the stack.
    expect(tokens(s)).toEqual([]);
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P1', option: 'Human Soldier as usual' }));
    expect(tokens(s)).toEqual(['Human Soldier']);
    // Only the first time each turn: the Captain's token is a Human Soldier, without asking.
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: captain }));
    expect(s.pending.kind).toBe('priority');
    expect(tokens(s)).toEqual(['Human Soldier', 'Human Soldier']);
    // "Each turn": on P1's next turn it asks again.
    const another = put(s, 'P1', 'knight-luminary', 'hand');
    s = goTo(goTo(goTo(goTo(s, 'end'), 'main1'), 'end'), 'main1');
    expect(s.activePlayer).toBe('P1');
    mana(s, 'P1', { W: 1, C: 3 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: another }));
    expect(s.pending.kind === 'chooseOption' && s.pending.firstTokens?.turn).toBe(s.turnNumber);
  });

  it('accepting creates copies of the enchanted permanent; the opponent sees the question, never the held action', () => {
    let { s } = setup();
    const update = playerUpdate(s, 'P2', new AliasBook((() => { let n = 0; return () => `a${n++}`; })()));
    expect(JSON.stringify(update)).not.toContain('replayAfterChoice');
    expect(update.view.pending.kind).toBe('chooseOption');
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P1', option: 'Copies of Icecave Crasher' }));
    expect(tokens(s)).toEqual(['Icecave Crasher']);
    expect(s.replayAfterChoice).toBeUndefined();
  });

  it('a player who leaves while it asks: the game goes back to before that action, and it asks again', () => {
    let { s } = setup(3);
    expect(s.pending.kind).toBe('chooseOption');
    s = act(s, { type: 'Concede', player: 'P3' });
    expect(s.players.P3!.eliminated).toBe(true);
    expect([s.pending.kind, s.replayAfterChoice]).toEqual(['priority', undefined]);
    expect(tokens(s)).toEqual([]);
    s = untilAsked(s);
    expect(s.pending.kind === 'chooseOption' && s.pending.firstTokens).toBeTruthy();
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P1', option: 'Copies of Icecave Crasher' }));
    expect(tokens(s)).toEqual(['Icecave Crasher']);
  });
});

describe('rules simplifications, part 20: the attacking player divides combat damage', () => {
  type Assign = Extract<Action, { type: 'AssignCombatDamage' }>;
  type Asked = Extract<GameState['pending'], { kind: 'assignCombatDamage' }>;
  const pass = (s: GameState) => act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
  /** P1's attacker blocked by P2's blockers, up to the damage step (where the division is asked). */
  function blocked(attackerId: string, blockerIds: string[], players = 2) {
    let s = newGame(players);
    const attacker = put(s, 'P1', attackerId);
    s.cards[attacker]!.summoningSick = false;
    const blockers = blockerIds.map((id) => put(s, 'P2', id));
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });
    for (let i = 0; i < 10 && s.pending.kind !== 'declareBlockers'; i++) s = pass(s);
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: blockers.map((blocker) => ({ blocker, attacker })) });
    for (let i = 0; i < 10 && s.pending.kind === 'declareBlockers'; i++) s = act(s, { type: 'DeclareBlockers', player: (s.pending as { player: string }).player, blocks: [] });
    for (let i = 0; i < 10 && s.pending.kind === 'priority' && s.step !== 'combatDamage'; i++) s = pass(s);
    return { s, attacker, blockers };
  }

  it('two blockers: asked, with lethal for each; any split goes, not only lethal damage in order', () => {
    const { s, attacker, blockers } = blocked('beast-token-eoc', ['rank-rat', 'rank-rat']);
    const asked = s.pending as Asked;
    expect([asked.kind, asked.player, asked.attacker, asked.amount, asked.blockers, asked.lethal, asked.defender]).toEqual(['assignCombatDamage', 'P1', attacker, 4, blockers, [1, 1], undefined]);
    // Listed: the default split.
    expect(getLegalActions(s)).toEqual([{ type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [1, 3] }]);
    // All 4 to the second Rat: the first one lives.
    const t = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [0, 4] });
    expect([t.cards[blockers[0]!]!.zone, t.cards[blockers[1]!]!.zone]).toEqual(['battlefield', 'graveyard']);
    expect(t.pending.kind).toBe('priority');
    expect(rejected(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [1, 2] })).toContain('Assign all 4');
    expect(rejected(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [1, 1], toDefender: 2 })).toContain('trample');
    expect(rejected(s, { type: 'AssignCombatDamage', player: 'P2', attacker, amounts: [2, 2] })).toBeTruthy();
  });

  it('trample: past the blockers only once each has lethal damage, and more than lethal may stay on them', () => {
    const { s, attacker, blockers } = blocked('beast-token-fra', ['rank-rat']);
    const asked = s.pending as Asked;
    expect([asked.kind, asked.lethal, asked.defender]).toEqual(['assignCombatDamage', [1], { kind: 'player', player: 'P2' }]);
    expect((getLegalActions(s)[0] as Assign)).toMatchObject({ amounts: [1], toDefender: 3 });
    expect(rejected(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [0], toDefender: 4 })).toContain('lethal');
    const life = s.players.P2!.life;
    const all = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [4], toDefender: 0 });
    expect([all.players.P2!.life, all.cards[blockers[0]!]!.zone]).toEqual([life, 'graveyard']);
    const past = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [1], toDefender: 3 });
    expect(past.players.P2!.life).toBe(life - 3);
  });

  it('one blocker without trample: all of it to that blocker, without asking', () => {
    const { s, blockers } = blocked('beast-token-eoc', ['rank-rat']);
    expect(s.pending.kind).toBe('priority');
    expect(s.cards[blockers[0]!]!.zone).toBe('graveyard');
  });

  it('online: the attacking player gets the question and its default with aliases, and the answer resolves', () => {
    const { s, attacker, blockers } = blocked('beast-token-eoc', ['rank-rat', 'rank-rat']);
    let n = 0;
    const book = new AliasBook(() => `a${n++}`);
    const update = playerUpdate(s, 'P1', book);
    const listed = update.legal[0] as Assign;
    expect(listed.attacker).not.toBe(attacker);
    expect(update.view.pending.kind).toBe('assignCombatDamage');
    const t = act(s, resolveAction({ ...listed, amounts: [4, 0] }, book));
    expect([t.cards[blockers[0]!]!.zone, t.cards[blockers[1]!]!.zone]).toEqual(['graveyard', 'battlefield']);
    expect(playerUpdate(s, 'P2', new AliasBook(() => `b${n++}`)).legal).toEqual([]);
  });

  it('two blocked attackers: asked one after the other, each split kept for its own attacker', () => {
    let s = newGame();
    const [a, b] = [put(s, 'P1', 'beast-token-eoc'), put(s, 'P1', 'beast-token-eoc')];
    for (const id of [a, b]) s.cards[id]!.summoningSick = false;
    const rats = [put(s, 'P2', 'rank-rat'), put(s, 'P2', 'rank-rat'), put(s, 'P2', 'rank-rat'), put(s, 'P2', 'rank-rat')];
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: a, defender: 'P2' }, { attacker: b, defender: 'P2' }] });
    for (let i = 0; i < 10 && s.pending.kind !== 'declareBlockers'; i++) s = pass(s);
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: rats[0]!, attacker: a }, { blocker: rats[1]!, attacker: a }, { blocker: rats[2]!, attacker: b }, { blocker: rats[3]!, attacker: b }] });
    for (let i = 0; i < 10 && s.pending.kind === 'priority' && s.step !== 'combatDamage'; i++) s = pass(s);
    expect(s.pending.kind === 'assignCombatDamage' && s.pending.attacker).toBe(a);
    s = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker: a, amounts: [4, 0] });
    // Nothing is dealt until every attacker's damage is divided.
    expect(rats.map((r) => s.cards[r]!.zone)).toEqual(['battlefield', 'battlefield', 'battlefield', 'battlefield']);
    expect(s.pending.kind === 'assignCombatDamage' && s.pending.attacker).toBe(b);
    s = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker: b, amounts: [0, 4] });
    expect(rats.map((r) => s.cards[r]!.zone)).toEqual(['graveyard', 'battlefield', 'battlefield', 'graveyard']);
  });

  it('double strike: divided again in the regular damage step, for the blockers and damage left then', () => {
    let s = newGame();
    const attacker = put(s, 'P1', 'beast-token-eoc');
    s.cards[attacker]!.summoningSick = false;
    s.temporaryEffects.push({ source: attacker, affected: attacker, keywords: ['DoubleStrike'] });
    const rats = [put(s, 'P2', 'rank-rat', 'battlefield', { counters: 2 }), put(s, 'P2', 'rank-rat', 'battlefield', { counters: 2 }), put(s, 'P2', 'rank-rat', 'battlefield', { counters: 2 })];
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });
    for (let i = 0; i < 10 && s.pending.kind !== 'declareBlockers'; i++) s = pass(s);
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: rats.map((blocker) => ({ blocker, attacker })) });
    for (let i = 0; i < 10 && s.pending.kind === 'priority' && s.step !== 'combatDamage'; i++) s = pass(s);
    expect([s.combat?.damageStep, (s.pending as Asked).lethal]).toEqual(['first', [3, 3, 3]]);
    s = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [3, 1, 0] });
    expect(s.cards[rats[0]!]!.zone).toBe('graveyard');
    for (let i = 0; i < 10 && s.pending.kind === 'priority'; i++) s = pass(s);
    const again = s.pending as Asked;
    expect([s.combat?.damageStep, again.kind, again.blockers, again.lethal]).toEqual(['regular', 'assignCombatDamage', [rats[1], rats[2]], [2, 3]]);
    s = act(s, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [1, 3] });
    expect(rats.map((r) => s.cards[r]!.zone)).toEqual(['graveyard', 'battlefield', 'graveyard']);
  });

  it('a player who leaves during the division: it is asked again for what is left, then the damage is dealt', () => {
    const { s, attacker, blockers } = blocked('beast-token-eoc', ['rank-rat', 'rank-rat'], 3);
    expect(s.pending.kind).toBe('assignCombatDamage');
    let t = act(s, { type: 'Concede', player: 'P3' });
    expect(t.pending.kind === 'assignCombatDamage' && t.pending.blockers).toEqual(blockers);
    t = act(t, { type: 'AssignCombatDamage', player: 'P1', attacker, amounts: [2, 2] });
    expect(blockers.map((b) => t.cards[b]!.zone)).toEqual(['graveyard', 'graveyard']);
  });
});

describe('rules simplifications, part 21: "one or more" triggers once per event', () => {
  type Item = GameState['stack'][number];
  const fromSource = (s: GameState, source: string) => s.stack.filter((i: Item) => i.kind === 'ability' && i.source === source);

  it('The Gitrog Monster: Quintorius’s +1 discards a land, then mills one: two events, two draws', () => {
    let s = newGame();
    const gitrog = put(s, 'P1', 'the-gitrog-monster');
    const q = put(s, 'P1', 'quintorius-history-chaser', 'battlefield', { namedCounters: { loyalty: 5 } });
    const forest = put(s, 'P1', 'forest', 'hand');
    const hand = s.players.P1!.hand.length;
    s = act(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === q && (a as { ability: number }).ability === 0)!);
    for (let i = 0; i < 6 && s.pending.kind !== 'chooseCards'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [forest] });
    // The discarded Forest and the milled Island went to the graveyard in separate events (rule 603.2c).
    expect(s.cards[forest]!.zone).toBe('graveyard');
    expect(fromSource(s, gitrog)).toHaveLength(2);
    s = settle(s).state;
    expect(s.players.P1!.hand.length).toBe(hand - 1 + 2 + 2);
  });

  it('Subterranean Tremors: an artifact destroyed by the spell doesn’t see the creatures its damage kills afterward', () => {
    let s = newGame();
    put(s, 'P1', 'cauldron-of-essence');
    put(s, 'P1', 'bastion-of-remembrance');
    const plunderer = put(s, 'P1', 'pitiless-plunderer');
    const rat = put(s, 'P1', 'rank-rat');
    const st = put(s, 'P1', 'subterranean-tremors', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: st, x: 4, targets: [] }).state;
    expect([s.cards[plunderer]!.zone, s.cards[rat]!.zone]).toEqual(['graveyard', 'graveyard']);
    // Cauldron of Essence was destroyed before the creatures died (state-based actions after the spell), so it
    // doesn't trigger (rule 603.10a); Bastion of Remembrance triggers for both.
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([22, 18]);
    // Pitiless Plunderer died at the same time as the Rat, so it saw the Rat die: one Treasure.
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.defId === 'treasure-token')).toHaveLength(1);
  });

  it('Rite of Replication kicked: five Greenhouse Propagators enter at once and each sees the other four (rule 603.6a)', () => {
    let s = newGame();
    const cat = put(s, 'P1', 'greenhouse-propagator');
    const rite = put(s, 'P1', 'rite-of-replication', 'hand');
    mana(s, 'P1', { U: 2, C: 7 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: rite, kicks: 1, targets: [{ kind: 'card', card: cat }] }).state;
    expect(s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken && s.cards[id]!.defId === 'greenhouse-propagator')).toHaveLength(5);
    // The original sees five creatures enter; each token sees the other four.
    expect(s.players.P1!.life).toBe(20 + 5 + 5 * 4);
  });
});

describe('rules simplifications, part 22: ward is a triggered ability', () => {
  type Item = GameState['stack'][number];
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const toChoice = (s: GameState) => {
    for (let i = 0; i < 12 && s.pending.kind !== 'chooseCards'; i++) s = settle(s.pending.kind === 'priority' ? act(s, { type: 'PassPriority', player: s.pending.player }) : s).state;
    return s;
  };

  it('Thornfist Striker: the Bolt is cast without its ward; the trigger counters it unless P2 pays {1}, tapping a land while asked', async () => {
    const { manaAbilityActions } = await import('@nexus/engine');
    let s = newGame();
    const striker = put(s, 'P1', 'thornfist-striker');
    const mountain = put(s, 'P2', 'mountain');
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [card(striker)] });
    // The ward trigger goes on the stack above the Bolt, under P1's control (rule 702.21a).
    expect(s.stack.map((i: Item) => i.kind)).toEqual(['spell', 'ability']);
    expect(s.stack[1]).toMatchObject({ controller: 'P1', source: striker, targetedBy: { kind: 'spell', card: bolt } });
    s = toChoice(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'payToAvoidCounter', payGeneric: 1 });
    expect(rejected(s, { type: 'ChooseCards', player: 'P2', cards: [striker] })).toMatch(/Tap mana/);
    s = act(s, manaAbilityActions(s, 'P2').find((a) => a.type === 'ActivateManaAbility' && a.card === mountain)!);
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [striker] })).state;
    expect([s.cards[mountain]!.tapped, s.cards[striker]!.zone]).toEqual([true, 'graveyard']);
  });

  it('two instances of ward trigger separately (rule 702.21b): Kappa Cannoneer’s ward {4} and Bronze Guardian’s ward {2}', () => {
    let s = newGame();
    put(s, 'P1', 'bronze-guardian');
    const kappa = put(s, 'P1', 'kappa-cannoneer');
    const path = put(s, 'P2', 'path-to-exile', 'hand');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { W: 1, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: path, targets: [card(kappa)] });
    if (s.pending.kind === 'orderTriggers') s = act(s, getLegalActions(s)[0]!);
    expect(s.stack.filter((i: Item) => i.kind === 'ability' && i.source === kappa)).toHaveLength(2);
    s = settle(s).state;
    // P2 pays the {2} but not the {4}: Path to Exile is countered anyway.
    const asked: number[] = [];
    while (s.pending.kind === 'chooseCards' && s.pending.purpose === 'payToAvoidCounter') {
      const amount = s.pending.payGeneric!;
      asked.push(amount);
      s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: amount === 2 ? [kappa] : [] })).state;
    }
    expect(asked.sort()).toEqual([2, 4]);
    expect([s.cards[path]!.zone, s.cards[kappa]!.zone]).toEqual(['graveyard', 'battlefield']);
  });

  it('an activated ability is countered too: Coeurl tapping a ward creature without paying', () => {
    let s = newGame();
    const coeurl = put(s, 'P1', 'coeurl');
    const dragon = put(s, 'P2', 'hraesvelgr-of-the-first-brood');
    mana(s, 'P1', { W: 1, C: 1 });
    s = act(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === coeurl && a.targets?.[0]?.kind === 'card' && a.targets[0].card === dragon)!);
    s = toChoice(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'payToAvoidCounter', payGeneric: 2, wardTarget: { kind: 'ability' } });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([s.cards[coeurl]!.tapped, s.cards[dragon]!.tapped, s.stack.length]).toEqual([true, false, 0]);
  });

  it('the computer targets a ward creature only when it can also pay the ward, and then pays it', async () => {
    const { basicAi } = await import('../src/ai.ts');
    let s = newGame();
    s = goTo(s, 'end');
    s = goTo(s, 'main1');
    expect(s.activePlayer).toBe('P2');
    const striker = put(s, 'P1', 'thornfist-striker');
    // No land to play: the only mana is what's in the pool.
    for (const id of s.players.P2!.hand) s.cards[id]!.zone = 'library';
    s.players.P2!.library.push(...s.players.P2!.hand);
    s.players.P2!.hand = [];
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    const ai = basicAi(1);
    const boltChoice = (u: GameState) => {
      for (let i = 0; i < 4; i++) {
        const a = ai(u, getLegalActions(u));
        if (a.type === 'CastSpell' && a.card === bolt) return { a, u };
        if (a.type === 'PassPriority') return { a: undefined, u };
        u = act(u, a);
      }
      return { a: undefined, u };
    };
    // {R} only: the Striker's ward {1} couldn't be paid, so the Bolt doesn't go at it.
    const poor = structuredClone(s);
    mana(poor, 'P2', { R: 1 });
    const first = boltChoice(poor).a;
    expect(first?.targets?.some((t) => t.kind === 'card' && t.card === striker) ?? false).toBe(false);
    // {R} and one more: it bolts the Striker and pays the ward.
    mana(s, 'P2', { R: 1, C: 1 });
    const { a, u } = boltChoice(s);
    expect(a?.targets).toEqual([card(striker)]);
    let t = act(u, a!);
    for (let i = 0; i < 12 && s.cards[striker]!.zone === 'battlefield' && t.cards[striker]!.zone === 'battlefield' && (t.pending.kind !== 'priority' || t.stack.length > 0); i++) {
      t = act(t, ai(t, getLegalActions(t)));
    }
    expect(t.cards[striker]!.zone).toBe('graveyard');
  });

  it('Harmonic Prodigy makes a Wizard’s ward trigger an additional time (Fractal Tender)', () => {
    let s = newGame();
    put(s, 'P1', 'harmonic-prodigy');
    const tender = put(s, 'P1', 'fractal-tender');
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [card(tender)] });
    if (s.pending.kind === 'orderTriggers') s = act(s, getLegalActions(s)[0]!);
    expect(s.stack.filter((i: Item) => i.kind === 'ability' && i.source === tender)).toHaveLength(2);
  });

  it('Subtlety can choose a planeswalker spell (Tezzeret, Cruel Captain), not only a creature spell', () => {
    let s = newGame();
    const subtlety = put(s, 'P1', 'subtlety', 'hand');
    const tezzeret = put(s, 'P2', 'tezzeret-cruel-captain', 'hand');
    s.activePlayer = 'P2';
    s.pending = { kind: 'priority', player: 'P2' } as GameState['pending'];
    mana(s, 'P2', { C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: tezzeret });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    mana(s, 'P1', { U: 2, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: subtlety });
    s = settle(s, { targets: (o) => o.find((t) => t[0]?.kind === 'card' && t[0].card === tezzeret)! }).state;
    expect(s.pending.kind === 'chooseCards' && s.pending.player).toBe('P2');
    s = act(s, { type: 'ChooseCards', player: 'P2', cards: [] }); // not chosen: the top
    expect(s.cards[tezzeret]!.zone).toBe('library');
    expect(s.players.P2!.library[0]).toBe(tezzeret);
  });
});

describe('rules simplifications, part 23: abilities are gained and lost in timestamp order', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  // `put` skips moveCard, so each permanent gets its timestamp here, in the order it's put.
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const has = (s: GameState, id: string, k: Parameters<typeof hasKeyword>[2]) => hasKeyword(s, s.cards[id]!, k);

  it('Colossus Hammer’s "loses flying" and Academic Ascent’s "gains flying" apply in timestamp order (rule 613.7)', () => {
    let s = newGame();
    const bird = put(s, 'P1', 'bird-token-eoc', 'battlefield', { isToken: true, ...stamp(s) });
    put(s, 'P1', 'colossus-hammer', 'battlefield', { attachedTo: bird, ...stamp(s) });
    expect(has(s, bird, 'Flying')).toBe(false);
    const ascent = put(s, 'P1', 'academic-ascent', 'hand');
    mana(s, 'P1', { W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ascent, targets: [card(bird)] }).state;
    // The later effect wins: it flies, and gets +12/+12.
    expect([has(s, bird, 'Flying'), powerOf(s, s.cards[bird]!)]).toEqual([true, 14]);
    // A second Hammer attached after the spell takes flying away again.
    put(s, 'P1', 'colossus-hammer', 'battlefield', { attachedTo: bird, ...stamp(s) });
    expect(has(s, bird, 'Flying')).toBe(false);
  });

  it('Observed Stasis removes what older effects gave the creature (Hofri’s trample and haste, Fallen Ideal’s flying and ability), not what newer ones give', () => {
    const s = newGame();
    put(s, 'P2', 'hofri-ghostforge', 'battlefield', stamp(s));
    const spirit = put(s, 'P2', 'spirit-token-sos', 'battlefield', { isToken: true, ...stamp(s) });
    put(s, 'P2', 'fallen-ideal', 'battlefield', { attachedTo: spirit, ...stamp(s) });
    expect([has(s, spirit, 'Trample'), has(s, spirit, 'Haste'), has(s, spirit, 'Flying')]).toEqual([true, true, true]);
    expect(currentDefinition(s, s.cards[spirit]!).activated).toHaveLength(1);
    put(s, 'P1', 'observed-stasis', 'battlefield', { attachedTo: spirit, ...stamp(s) });
    expect([has(s, spirit, 'Trample'), has(s, spirit, 'Haste'), has(s, spirit, 'Flying')]).toEqual([false, false, false]);
    expect(currentDefinition(s, s.cards[spirit]!).activated ?? []).toHaveLength(0);
    // Hofri's +1/+1 isn't an ability (layer 7c), so it stays.
    expect(powerOf(s, s.cards[spirit]!)).toBe(3);
    // A Fallen Ideal attached afterward gives flying and its ability again.
    put(s, 'P2', 'fallen-ideal', 'battlefield', { attachedTo: spirit, ...stamp(s) });
    expect(has(s, spirit, 'Flying')).toBe(true);
    expect(currentDefinition(s, s.cards[spirit]!).activated).toHaveLength(1);
  });

  it('Flourishing Grapple: until end of turn it loses Hofri’s trample, but a flying spell cast afterward still applies', () => {
    let s = newGame();
    put(s, 'P2', 'hofri-ghostforge', 'battlefield', stamp(s));
    const spirit = put(s, 'P2', 'spirit-token-sos', 'battlefield', { isToken: true, ...stamp(s) });
    const insect = put(s, 'P1', 'insect-token-eoc', 'battlefield', { isToken: true, ...stamp(s) });
    const grapple = put(s, 'P1', 'flourishing-grapple', 'hand');
    const ascent = put(s, 'P1', 'academic-ascent', 'hand');
    mana(s, 'P1', { G: 1, W: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: grapple, targets: [card(insect), card(spirit)] }).state;
    expect([has(s, spirit, 'Trample'), s.cards[spirit]!.damage]).toEqual([false, 1]);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ascent, targets: [card(spirit)] }).state;
    expect([has(s, spirit, 'Flying'), has(s, spirit, 'Trample')]).toEqual([true, false]);
  });

  it('keyword counters have timestamps (rule 613.7c): Colossus Hammer removes an older flying counter’s flying; proliferating restamps it', () => {
    let s = newGame();
    const spirit = put(s, 'P1', 'spirit-token-sos', 'battlefield', { isToken: true, namedCounters: { flying: 1 }, ...stamp(s) });
    expect(has(s, spirit, 'Flying')).toBe(true);
    put(s, 'P1', 'colossus-hammer', 'battlefield', { attachedTo: spirit, ...stamp(s) });
    expect(has(s, spirit, 'Flying')).toBe(false);
    const gambit = put(s, 'P1', 'tezzerets-gambit', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: gambit }).state;
    if (s.pending.kind === 'chooseCards' && s.pending.purpose === 'proliferate') s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [spirit] })).state;
    expect(s.cards[spirit]!.namedCounters?.flying).toBe(2);
    expect(has(s, spirit, 'Flying')).toBe(true);
  });
});

describe('rules simplifications, part 24: how a permanent entered', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const RAT = 'undercity-dire-rat';

  it('Flayer of the Hatebound: a creature returned from your graveyard triggers it; one cast from your graveyard (warp) or taken from an opponent’s graveyard doesn’t', () => {
    let s = newGame();
    put(s, 'P1', 'flayer-of-the-hatebound');
    const culler = put(s, 'P1', 'timeline-culler', 'graveyard');
    const mine = put(s, 'P1', RAT, 'graveyard');
    const theirs = put(s, 'P2', RAT, 'graveyard');
    let asked = 0;
    const count = { targets: (o: { kind: string; player?: string }[][]) => { asked++; return (o.find((t) => t[0]?.kind === 'player' && t[0].player === 'P2') ?? o[0]!) as never; } };
    // Cast from the graveyard with warp: it didn't enter from the graveyard.
    mana(s, 'P1', { B: 1 });
    const warp = getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === culler)!;
    s = cast(s, warp, count).state;
    expect([s.cards[culler]!.zone, asked]).toEqual(['battlefield', 0]);
    // Reanimate on an opponent's creature card: not from your graveyard.
    const first = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: first, targets: [card(theirs)] }, count).state;
    expect([s.cards[theirs]!.zone, s.cards[theirs]!.controller, asked]).toEqual(['battlefield', 'P1', 0]);
    // From your own graveyard: it deals damage equal to its power.
    const second = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: second, targets: [card(mine)] }, count).state;
    expect([s.cards[mine]!.zone, asked, s.players.P2!.life]).toEqual(['battlefield', 1, 20 - s.cardDefs[RAT]!.power!]);
  });

  it('Sin, Unending Cataclysm returned by Reanimate still removes counters as it enters, and gets twice that many', () => {
    let s = newGame();
    const sin = put(s, 'P1', 'sin-unending-cataclysm', 'graveyard');
    const a = put(s, 'P2', RAT, 'battlefield', { counters: 2 });
    const b = put(s, 'P1', RAT, 'battlefield', { namedCounters: { shield: 1 } });
    put(s, 'P1', RAT);
    const reanimate = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: reanimate, targets: [card(sin)] }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'removeCountersOnEntry', enteringCard: { card: sin } });
    expect(s.pending.kind === 'chooseCards' && [...s.pending.cards].sort()).toEqual([a, b].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [a, b] })).state;
    expect([s.cards[sin]!.zone, s.cards[sin]!.counters, s.cards[a]!.counters ?? 0, s.cards[b]!.namedCounters]).toEqual(['battlefield', 6, 0, undefined]);
    // The rest of Reanimate still happens: lose life equal to Sin's mana value.
    expect(s.players.P1!.life).toBe(20 - 7);
  });

  it('Sin returned with no counters anywhere: no question, and it enters with none', () => {
    let s = newGame();
    const sin = put(s, 'P1', 'sin-unending-cataclysm', 'graveyard');
    const reanimate = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: reanimate, targets: [card(sin)] }).state;
    expect([s.pending.kind, s.cards[sin]!.zone, s.cards[sin]!.counters ?? 0]).toEqual(['priority', 'battlefield', 0]);
  });
});

describe('rules simplifications, part 25: "as this enters" choices however it enters', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const reanimate = (s: GameState, target: string) => {
    const spell = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)] }).state;
  };

  it('Altered Ego returned by Reanimate enters as a copy; the copy’s "when this enters" and Bogwater Lumaret trigger once it’s chosen', () => {
    let s = newGame();
    const ego = put(s, 'P1', 'altered-ego', 'graveyard');
    const orysa = put(s, 'P2', 'orysa-tide-choreographer');
    put(s, 'P1', 'bogwater-lumaret');
    for (let i = 0; i < 4; i++) put(s, 'P1', 'plains', 'library');
    const hand = s.players.P1!.hand.length;
    s = reanimate(s, ego);
    // It's on the battlefield (a 0/0 that hasn't died), waiting for the choice; nothing has triggered yet.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'copyOnEntry', enteringCard: { card: ego } });
    expect([s.cards[ego]!.zone, s.resolving?.item.kind, s.players.P1!.life]).toEqual(['battlefield', 'spell', 20]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [orysa] })).state;
    expect(currentDefinition(s, s.cards[ego]!).name).toBe('Orysa, Tide Choreographer');
    // Orysa's copy draws two; Bogwater Lumaret gains 1; Reanimate loses 4 (Altered Ego's mana value in the graveyard).
    expect([s.cards[ego]!.zone, s.players.P1!.hand.length, s.players.P1!.life]).toEqual(['battlefield', hand + 2, 20 - 4 + 1]);
  });

  it('Phyrexian Metamorph returned by Reanimate may copy an artifact', () => {
    let s = newGame();
    const metamorph = put(s, 'P1', 'phyrexian-metamorph', 'graveyard');
    const hammer = put(s, 'P2', 'colossus-hammer');
    s = reanimate(s, metamorph);
    expect(s.pending.kind === 'chooseCards' && s.pending.cards).toContain(hammer);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [hammer] })).state;
    const d = currentDefinition(s, s.cards[metamorph]!);
    expect([s.cards[metamorph]!.zone, d.name, d.types.includes('artifact')]).toEqual(['battlefield', 'Colossus Hammer', true]);
  });

  it('Mycoloth returned by Reanimate devours: two creatures sacrificed, four +1/+1 counters', () => {
    let s = newGame();
    const mycoloth = put(s, 'P1', 'mycoloth', 'graveyard');
    const food = [put(s, 'P1', 'spirit-token-sos', 'battlefield', { isToken: true }), put(s, 'P1', 'spirit-token-sos', 'battlefield', { isToken: true })];
    s = reanimate(s, mycoloth);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'devourOnEntry', counterCount: 2 });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: food })).state;
    expect([s.cards[mycoloth]!.counters, food.map((id) => s.cards[id]!.zone)]).toEqual([4, ['void', 'void']]);
  });
});

describe('rules simplifications, part 26: a copy’s own "as this enters" abilities', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const choose = (s: GameState, cards: string[]) => act(s, { type: 'ChooseCards', player: 'P1', cards });
  const castEgo = (s: GameState) => {
    const ego = put(s, 'P1', 'altered-ego', 'hand');
    mana(s, 'P1', { C: 2, G: 1, U: 1 });
    return { s: cast(s, { type: 'CastSpell', player: 'P1', card: ego, targets: [], x: 0 }).state, ego };
  };
  const spirit = (s: GameState) => put(s, 'P1', 'spirit-token-sos', 'battlefield', { isToken: true });

  it('Altered Ego cast as a copy of Mycoloth devours, and may devour the Mycoloth it copied', () => {
    const s0 = newGame();
    const mycoloth = put(s0, 'P1', 'mycoloth');
    const token = spirit(s0);
    let { s, ego } = castEgo(s0);
    s = choose(s, [mycoloth]);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'devourOnEntry', counterCount: 2 });
    expect(s.pending.kind === 'chooseCards' && [...s.pending.cards].sort()).toEqual([mycoloth, token].sort());
    s = settle(choose(s, [mycoloth, token])).state;
    // Two creatures devoured, two counters each; it stays a copy of the Mycoloth it sacrificed.
    expect([s.cards[ego]!.zone, currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.counters, s.cards[mycoloth]!.zone]).toEqual(['battlefield', 'Mycoloth', 4, 'graveyard']);
  });

  it('Altered Ego returned by Reanimate as a copy of Mycoloth devours before anything sees it enter', () => {
    let s = newGame();
    const ego = put(s, 'P1', 'altered-ego', 'graveyard');
    const mycoloth = put(s, 'P2', 'mycoloth');
    const token = spirit(s);
    const lumaret = put(s, 'P1', 'bogwater-lumaret');
    const spell = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(ego)] }).state;
    s = choose(s, [mycoloth]);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'devourOnEntry', counterCount: 2, enteringCard: { card: ego } });
    expect(s.pending.kind === 'chooseCards' && [...s.pending.cards].sort()).toEqual([token, lumaret].sort());
    expect(s.players.P1!.life).toBe(20);
    s = settle(choose(s, [token])).state;
    // Two counters; Bogwater Lumaret gains 1 once it has entered; Reanimate loses Altered Ego's own 4.
    expect([currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.counters, s.cards[token]!.zone, s.players.P1!.life]).toEqual(['Mycoloth', 2, 'void', 20 - 4 + 1]);
  });

  it('a copy of a creature that "enters with two +1/+1 counters" gets them: Altered Ego copying Rampant Rejuvenator survives as a 2/2', () => {
    const s0 = newGame();
    const rejuvenator = put(s0, 'P2', 'rampant-rejuvenator', 'battlefield', { counters: 2 });
    let { s, ego } = castEgo(s0);
    s = settle(choose(s, [rejuvenator])).state;
    expect([s.cards[ego]!.zone, currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.counters, powerOf(s, s.cards[ego]!)]).toEqual(['battlefield', 'Rampant Rejuvenator', 2, 2]);
  });
});

describe('rules simplifications, part 27: a turn whose player left goes on', () => {
  it('the others’ "at the beginning of each end step" abilities still trigger (Archfiend of Despair)', () => {
    let s = newGame(3);
    put(s, 'P2', 'archfiend-of-despair');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P3' }] }).state;
    expect(s.players.P3!.life).toBe(17);
    s = act(s, { type: 'Concede', player: 'P1' });
    expect([s.activePlayer, s.pending.kind === 'priority' && s.pending.player]).toEqual(['P1', 'P2']);
    for (let guard = 0; guard < 40 && !(s.step === 'end' && s.stack.length > 0); guard++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    s = settle(s).state;
    // P3 lost 3 this turn, so loses 3 more.
    expect([s.activePlayer, s.players.P3!.life]).toEqual(['P1', 14]);
  });
});

describe('rules simplifications, part 27: copy tokens copy what a permanent is copying, and face-down status (verified)', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const rite = (s: GameState, target: string) => {
    const spell = put(s, 'P1', 'rite-of-replication', 'hand');
    mana(s, 'P1', { C: 2, U: 2 });
    return settle(cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)] }).state).state;
  };

  it('a token copy of an Altered Ego that copied Solemn Simulacrum is a Solemn Simulacrum, without the counters, and its "when this enters" triggers', () => {
    let s = newGame();
    const ego = put(s, 'P1', 'altered-ego', 'hand');
    const solemn = put(s, 'P2', 'solemn-simulacrum');
    mana(s, 'P1', { C: 3, G: 1, U: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: ego, targets: [], x: 1 }).state;
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [solemn] })).state;
    expect([currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.counters]).toEqual(['Solemn Simulacrum', 1]);
    const spell = put(s, 'P1', 'rite-of-replication', 'hand');
    mana(s, 'P1', { C: 2, U: 2 });
    const played = cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(ego)] });
    s = played.state;
    const token = Object.values(s.cards).find((c) => c.isToken && c.zone === 'battlefield')!;
    // The copy effect is copied (rule 707.3), the counter isn't; the token's own "when this enters" triggers.
    expect([currentDefinition(s, token).name, token.counters ?? 0]).toEqual(['Solemn Simulacrum', 0]);
    expect(played.events.some((e) => e.type === 'AbilityTriggered' && e.card === token.id)).toBe(true);
  });

  it('a token copy of a face-down creature is a nameless 2/2 with no abilities (rule 707.2)', () => {
    let s = newGame();
    const hidden = put(s, 'P1', 'orysa-tide-choreographer', 'battlefield', { faceDown: true });
    s = rite(s, hidden);
    const token = Object.values(s.cards).find((c) => c.isToken && c.zone === 'battlefield')!;
    const d = currentDefinition(s, token);
    expect([d.name, d.power, d.toughness, d.triggers?.length ?? 0, token.faceDown ?? false]).toEqual([currentDefinition(s, s.cards[hidden]!).name, 2, 2, 0, false]);
  });
});

describe('rules simplifications, part 28: "each player" choices are made in turn, then done together (rule 101.4)', () => {
  const RAT = 'undercity-dire-rat';
  const choose = (s: GameState, player: string, cards: string[]) => applyAction(s, { type: 'ChooseCards', player, cards });

  it('Deadly Brew in a 3-player game: each player chooses in turn order, and nothing is sacrificed until the last has chosen', () => {
    let s = newGame(3);
    const mine = [put(s, 'P1', RAT), put(s, 'P1', RAT)];
    const p2 = [put(s, 'P2', RAT), put(s, 'P2', RAT)];
    const p3 = [put(s, 'P3', RAT), put(s, 'P3', RAT)];
    const brew = put(s, 'P1', 'deadly-brew', 'hand');
    mana(s, 'P1', { B: 1, G: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: brew, targets: [] }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'sacrifice' });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [mine[0]!] });
    // P2 chooses next, knowing P1's choice (rule 101.4b); P1's creature is still on the battlefield.
    expect([s.pending.kind === 'chooseCards' && s.pending.player, s.cards[mine[0]!]!.zone]).toEqual(['P2', 'battlefield']);
    s = act(s, { type: 'ChooseCards', player: 'P2', cards: [p2[1]!] });
    expect([s.pending.kind === 'chooseCards' && s.pending.player, s.cards[mine[0]!]!.zone, s.cards[p2[1]!]!.zone]).toEqual(['P3', 'battlefield', 'battlefield']);
    const last = choose(s, 'P3', [p3[0]!]);
    if (!last.ok) throw new Error(last.error);
    // All three are sacrificed at once, by the last choice.
    const sacrificed = last.events.filter((e) => e.type === 'CardMoved' && e.sacrificed).map((e) => (e as { card: string }).card);
    expect(sacrificed.sort()).toEqual([mine[0]!, p2[1]!, p3[0]!].sort());
    s = settle(last.state).state;
    expect([mine, p2, p3].map((ids) => ids.map((id) => s.cards[id]!.zone === 'battlefield'))).toEqual([[false, true], [true, false], [false, true]]);
  });

  it('Pox Plague: a card chosen to discard stays in its hand, hidden, until everyone has chosen; then they’re discarded together', () => {
    let s = newGame(2);
    s.players.P1!.hand = [];
    s.players.P2!.hand = [];
    const p1Hand = [put(s, 'P1', RAT, 'hand'), put(s, 'P1', RAT, 'hand')];
    const p2Hand = [put(s, 'P2', RAT, 'hand'), put(s, 'P2', RAT, 'hand')];
    const pox = put(s, 'P1', 'pox-plague', 'hand');
    mana(s, 'P1', { B: 5 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: pox, targets: [] }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'discard', min: 1, max: 1 });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [p1Hand[0]!] });
    expect([s.pending.kind === 'chooseCards' && s.pending.player, s.cards[p1Hand[0]!]!.zone]).toEqual(['P2', 'hand']);
    // P2 can't tell which card P1 chose (rule 101.4a).
    const seen = JSON.stringify(playerUpdate(s, 'P2', new AliasBook((() => { let n = 0; return () => `a${n++}`; })())));
    expect(seen).not.toContain(`"${p1Hand[0]}"`);
    const last = choose(s, 'P2', [p2Hand[1]!]);
    if (!last.ok) throw new Error(last.error);
    expect([s.cards[p1Hand[0]!]!.zone, last.state.cards[p1Hand[0]!]!.zone, last.state.cards[p2Hand[1]!]!.zone]).toEqual(['hand', 'graveyard', 'graveyard']);
  });
});

describe('rules simplifications, part 29: each creature connives in turn (rule 701.50)', () => {
  const RAT = 'undercity-dire-rat';
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const choose = (s: GameState, cards: string[]) => {
    if (s.pending.kind !== 'chooseCards') throw new Error(`expected a card choice, not ${s.pending.kind}`);
    return act(s, { type: 'ChooseCards', player: s.pending.player, cards });
  };
  const scheme = (s: GameState, target: string, convoke: string[]) => {
    const spell = put(s, 'P1', 'lethal-scheme', 'hand');
    mana(s, 'P1', { B: 1, C: 3 - convoke.length });
    return settle(act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)], convoke })).state;
  };

  it('Lethal Scheme convoked by two creatures: you choose which connives first; each draws, discards, and gets its own counter', () => {
    let s = newGame();
    const [a, b] = [put(s, 'P1', RAT), put(s, 'P1', RAT)];
    const victim = put(s, 'P2', RAT);
    s.players.P1!.hand = [];
    const land = put(s, 'P1', 'swamp', 'library');
    const spell = put(s, 'P1', 'coeurl', 'library'); // on top: drawn first
    s = scheme(s, victim, [a, b]);
    expect(s.cards[victim]!.zone).toBe('graveyard');
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'conniveOrder', cards: [a, b] });
    s = choose(s, [b]);
    // B connives: one card drawn, one discarded. A nonland card: B's counter.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'discard', min: 1, max: 1, conniver: { card: b } });
    expect(s.players.P1!.hand).toEqual([spell]);
    s = choose(s, [spell]);
    // Then A: no order to choose with one left. It draws the land and discards it: no counter.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'discard', conniver: { card: a } });
    s = settle(choose(s, [land])).state;
    expect([s.cards[a]!.counters ?? 0, s.cards[b]!.counters ?? 0, s.players.P1!.hand.length]).toEqual([0, 1, 0]);
  });

  it('a creature that convoked it and has left the battlefield still connives: you draw and discard, with no counter', () => {
    let s = newGame();
    const rat = put(s, 'P1', RAT);
    s.players.P1!.hand = [];
    const drawn = put(s, 'P1', 'coeurl', 'library');
    // Lethal Scheme destroys the rat that convoked it.
    s = scheme(s, rat, [rat]);
    expect([s.cards[rat]!.zone, s.pending]).toMatchObject(['graveyard', { kind: 'chooseCards', purpose: 'discard', conniver: { card: rat } }]);
    s = settle(choose(s, [drawn])).state;
    expect([s.cards[drawn]!.zone, s.cards[rat]!.counters ?? 0]).toEqual(['graveyard', 0]);
  });

  it('Lethal Scheme can destroy a planeswalker ("target creature or planeswalker")', () => {
    let s = newGame();
    const walker = put(s, 'P2', 'tezzeret-cruel-captain', 'battlefield', { namedCounters: { loyalty: 4 } });
    const rat = put(s, 'P1', RAT);
    s.players.P1!.hand = [];
    put(s, 'P1', 'swamp', 'library');
    s = scheme(s, walker, [rat]);
    expect(s.cards[walker]!.zone).toBe('graveyard');
  });
});

describe('rules simplifications, part 30: myriad (rule 702.116)', () => {
  const tokens = (s: GameState) => s.players.P1!.battlefield.filter((id) => s.cards[id]!.isToken);
  const equipped = (s: GameState, blades = 1) => {
    const body = put(s, 'P1', 'hill-gigas');
    for (let i = 0; i < blades; i++) put(s, 'P1', 'blade-of-selves', 'battlefield', { attachedTo: body });
    return body;
  };
  /** Declares the attack and passes until the next myriad question (or until the stack is empty). */
  const attack = (s: GameState, attacks: { attacker: string; defender: string }[]) => {
    s = goTo(s, 'declareAttackers');
    return untilMyriad(act(s, { type: 'DeclareAttackers', player: 'P1', attacks }));
  };
  const untilMyriad = (s: GameState) => {
    for (let i = 0; i < 50; i++) {
      if (s.pending.kind === 'chooseOption' && s.pending.forResolution === 'myriad') return s;
      if (s.pending.kind === 'orderTriggers') { s = act(s, getLegalActions(s)[0]!); continue; }
      if (s.pending.kind !== 'priority' || s.stack.length === 0) return s;
      s = act(s, { type: 'PassPriority', player: s.pending.player });
    }
    throw new Error('stuck');
  };
  const answer = (s: GameState, option: string) => untilMyriad(act(s, { type: 'ChooseOption', player: 'P1', option }));

  it('Blade of Selves gives the equipped creature myriad: a separate "you may" for each other opponent, in turn order', () => {
    let s = newGame(4);
    const body = equipped(s);
    expect(hasKeyword(s, s.cards[body]!, 'Myriad')).toBe(true);
    s = attack(s, [{ attacker: body, defender: 'P3' }]);
    // The trigger is the creature's own (its source), and it asks about P2, then P4.
    expect(s.pending).toMatchObject({ kind: 'chooseOption', card: body, options: ['No token', 'Attack the player'], myriad: { opponent: 'P2' } });
    s = answer(s, 'No token');
    expect(s.pending).toMatchObject({ kind: 'chooseOption', myriad: { opponent: 'P4' } });
    s = answer(s, 'Attack the player');
    expect(tokens(s)).toHaveLength(1);
    expect(s.combat!.attacks.filter((a) => a.attacker !== body)).toEqual([{ attacker: tokens(s)[0], defender: 'P4' }]);
    expect(s.cards[tokens(s)[0]!]!.tapped).toBe(true);
  });

  it('a token can attack a planeswalker that opponent controls', () => {
    let s = newGame(3);
    const body = equipped(s);
    const walker = put(s, 'P2', 'tezzeret-cruel-captain', 'battlefield', { namedCounters: { loyalty: 9 } });
    s = attack(s, [{ attacker: body, defender: 'P3' }]);
    expect(s.pending).toMatchObject({ options: ['No token', 'Attack the player', 'Attack Tezzeret, Cruel Captain'], myriad: { opponent: 'P2', planeswalkers: [walker] } });
    s = answer(s, 'Attack Tezzeret, Cruel Captain');
    const [token] = tokens(s);
    expect(s.combat!.attacks.find((a) => a.attacker === token)).toEqual({ attacker: token, defender: 'P2', planeswalker: walker });
  });

  it('"exile the tokens at end of combat" is a delayed trigger that uses the stack', () => {
    let s = newGame(3);
    const body = equipped(s);
    s = attack(s, [{ attacker: body, defender: 'P2' }]);
    s = answer(s, 'Attack the player');
    const [token] = tokens(s);
    while (s.step !== 'endCombat') {
      if (s.pending.kind === 'declareBlockers') s = act(s, { type: 'DeclareBlockers', player: s.pending.player, blocks: [] });
      else if (s.pending.kind === 'priority') s = act(s, { type: 'PassPriority', player: s.pending.player });
      else s = act(s, getLegalActions(s)[0]!);
    }
    // The trigger waits on the stack: the token is still there, and players get priority first.
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: body });
    expect(s.cards[token!]!.zone).toBe('battlefield');
    s = settle(s).state;
    expect(tokens(s)).toEqual([]);
    expect(s.cards[body]!.zone).toBe('battlefield');
  });

  it('each instance of myriad triggers separately (two Blades of Selves: two tokens for each other opponent)', () => {
    let s = newGame(3);
    const body = equipped(s, 2);
    s = attack(s, [{ attacker: body, defender: 'P2' }]);
    s = answer(s, 'Attack the player');
    expect(s.pending).toMatchObject({ kind: 'chooseOption', myriad: { opponent: 'P3' } });
    s = answer(s, 'Attack the player');
    expect(s.combat!.attacks.filter((a) => a.attacker !== body).map((a) => a.defender)).toEqual(['P3', 'P3']);
  });

  it('a creature that loses all abilities after it was equipped has no myriad', () => {
    let s = newGame(3);
    const body = equipped(s);
    Object.assign(s.cards[body]!, { lostAbilities: true, lostAbilitiesTimestamp: 1e9 });
    s = attack(s, [{ attacker: body, defender: 'P2' }]);
    expect([s.pending.kind, tokens(s)]).toEqual(['priority', []]);
  });

  it('if its controller leaves the game while choosing, the trigger is gone and the game goes on', () => {
    let s = newGame(3);
    const body = equipped(s);
    s = attack(s, [{ attacker: body, defender: 'P2' }]);
    s = act(s, { type: 'Concede', player: 'P1' });
    expect([s.resolving, s.pending.kind === 'chooseOption']).toEqual([null, false]);
    expect(getLegalActions(s).length).toBeGreaterThan(0);
  });

  it('a computer player always makes the token', async () => {
    const { basicAi } = await import('../src/ai.ts');
    let s = newGame(3);
    const body = equipped(s);
    s = attack(s, [{ attacker: body, defender: 'P2' }]);
    const choice = basicAi(1)(s, getLegalActions(s));
    expect(choice).toEqual({ type: 'ChooseOption', player: 'P1', option: 'Attack the player' });
  });
});

describe('rules simplifications, part 31: decayed uses the stack (rule 702.147a); mulligans are in mulligan.test.ts', () => {
  const toEndCombat = (s: GameState) => {
    while (s.step !== 'endCombat') {
      if (s.pending.kind === 'declareBlockers') s = act(s, { type: 'DeclareBlockers', player: s.pending.player, blocks: [] });
      else if (s.pending.kind === 'priority') s = act(s, { type: 'PassPriority', player: s.pending.player });
      else s = act(s, getLegalActions(s)[0]!);
    }
    return s;
  };

  it('"When this creature attacks, sacrifice it at end of combat": a trigger, then a delayed trigger on the stack', () => {
    let s = newGame();
    const zombie = put(s, 'P1', 'zombie-decayed-token-soc', 'battlefield', { isToken: true });
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: zombie, defender: 'P2' }] });
    // The attack trigger is on the stack.
    expect(s.stack.map((i) => i.kind === 'ability' && i.source)).toEqual([zombie]);
    s = settle(s).state;
    s = toEndCombat(s);
    // At end of combat, the delayed trigger waits on the stack: players can respond before it's sacrificed.
    expect([s.stack.length, s.cards[zombie]!.zone]).toEqual([1, 'battlefield']);
    s = settle(s).state;
    expect(s.cards[zombie]!.zone).not.toBe('battlefield');
  });

  it('a decayed creature that left combat and returned as a new object is not sacrificed', () => {
    let s = newGame();
    const zombie = put(s, 'P1', 'zombie-decayed-token-soc', 'battlefield', { isToken: true });
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: zombie, defender: 'P2' }] })).state;
    // The zombie's delayed trigger only sacrifices that same object.
    s.cards[zombie]!.zoneChanges = (s.cards[zombie]!.zoneChanges ?? 0) + 1;
    s = settle(toEndCombat(s)).state;
    expect(s.cards[zombie]!.zone).toBe('battlefield');
  });
});

describe('rules simplifications, part 32: the player says what each convoking creature pays for (rule 702.51a)', () => {
  const RAT = 'undercity-dire-rat';
  const scheme = (s: GameState, convoke: string[], convokePays?: ('B' | 'generic' | 'R')[]): Action => {
    const spell = put(s, 'P1', 'lethal-scheme', 'hand');
    const victim = put(s, 'P2', RAT);
    return { type: 'CastSpell', player: 'P1', card: spell, targets: [{ kind: 'card', card: victim }], convoke, ...(convokePays ? { convokePays } : {}) };
  };

  it('a black creature can pay for {B} or for {1}; the choice decides what mana is left over', () => {
    // Lethal Scheme costs {2}{B}{B}; with {B}{B}{C}{C} in the pool, the rat paying {B} leaves {B} floating, paying {1} leaves {C}.
    for (const [pay, left] of [['B', { B: 1, C: 0 }], ['generic', { B: 0, C: 1 }]] as const) {
      let s = newGame();
      s = goTo(s, 'main1');
      const rat = put(s, 'P1', RAT);
      const action = scheme(s, [rat], [pay]);
      mana(s, 'P1', { B: 2, C: 2 });
      s = act(s, action);
      expect([s.cards[rat]!.tapped, s.players.P1!.manaPool.B, s.players.P1!.manaPool.C]).toEqual([true, left.B, left.C]);
    }
  });

  it('the assignment must fit: a creature pays only for its own color or {1}, one each', () => {
    const s = goTo(newGame(), 'main1');
    const [a, b] = [put(s, 'P1', RAT), put(s, 'P1', RAT)];
    const red = scheme(s, [a], ['R']);
    mana(s, 'P1', { B: 2, C: 2 });
    expect(rejected(s, red)).toMatch(/isn't red/);
    expect(rejected(s, { ...red, convokePays: ['B', 'B'] } as Action)).toMatch(/each convoking creature/);
    // {2}{B}{B} has only two generic mana: a third creature can't pay {1}.
    const c = put(s, 'P1', RAT);
    expect(rejected(s, { ...red, convoke: [a, b, c], convokePays: ['generic', 'generic', 'generic'] } as Action)).toMatch(/no generic mana left/);
  });

  it('the ways to pay: one rat for {2}{B}{B} has two, two rats have three', () => {
    const s = newGame();
    const [a, b] = [put(s, 'P1', RAT), put(s, 'P1', RAT)];
    const cost = parseManaCost('{2}{B}{B}');
    expect(convokeAssignments(s, cost, [s.cards[a]!]).map((w) => w.pays)).toEqual([['B'], ['generic']]);
    expect(convokeAssignments(s, cost, [s.cards[a]!, s.cards[b]!]).map((w) => w.pays)).toEqual([['B', 'B'], ['B', 'generic'], ['generic', 'generic']]);
  });

  it('without an assignment the engine still picks one the pool can pay', () => {
    let s = goTo(newGame(), 'main1');
    const rat = put(s, 'P1', RAT);
    const action = scheme(s, [rat]);
    mana(s, 'P1', { B: 2, C: 1 });
    s = act(s, action);
    expect(s.stack).toHaveLength(1);
  });

  it('online: the assignment reaches the engine through the player\'s aliases', () => {
    let s = goTo(newGame(), 'main1');
    const rat = put(s, 'P1', RAT);
    const action = scheme(s, [rat], ['generic']);
    mana(s, 'P1', { B: 2, C: 2 });
    let n = 0;
    const book = new AliasBook(() => `z${++n}x${n * 7}`);
    playerUpdate(s, 'P1', book);
    const { card, targets, convoke } = action as Extract<Action, { type: 'CastSpell' }>;
    const aliased = { ...action, card: book.alias(card), targets: (targets ?? []).map((t) => (t.kind === 'card' ? { ...t, card: book.alias(t.card) } : t)), convoke: convoke!.map((id) => book.alias(id)) } as Action;
    const r = applyAction(s, resolveAction(aliased, book));
    expect(r.ok).toBe(true);
    if (r.ok) expect([r.state.players.P1!.manaPool.B, r.state.players.P1!.manaPool.C]).toEqual([0, 1]);
  });
});

describe('rules simplifications, part 33: myriad from last known information (608.2h); Espers to Magicite targets in exile (603.12)', () => {
  const RAT = 'undercity-dire-rat';
  const tokens = (s: GameState, p = 'P1') => s.players[p]!.battlefield.filter((id) => s.cards[id]!.isToken);
  const passUntil = (s: GameState, done: (s: GameState) => boolean) => {
    for (let i = 0; i < 50 && !done(s); i++) {
      if (s.pending.kind === 'priority') s = act(s, { type: 'PassPriority', player: s.pending.player });
      else if (s.pending.kind === 'declareBlockers') s = act(s, { type: 'DeclareBlockers', player: s.pending.player, blocks: [] });
      else s = act(s, getLegalActions(s)[0]!);
    }
    return s;
  };
  const myriadAsked = (s: GameState) => s.pending.kind === 'chooseOption' && s.pending.forResolution === 'myriad';

  it('myriad: a creature killed in response still makes its tokens, copying it as it last existed (a copy of a Rat)', () => {
    let s = newGame(3);
    // Hill Gigas copying Undercity Dire Rat, with Blade of Selves (myriad).
    const body = put(s, 'P1', 'hill-gigas', 'battlefield', { copy: { definition: s.cardDefs[RAT]!, artDefId: RAT, copiedName: 'Undercity Dire Rat' } });
    put(s, 'P1', 'blade-of-selves', 'battlefield', { attachedTo: body });
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: body, defender: 'P2' }] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: body });
    // P2 answers the trigger with Lightning Bolt on the attacking Rat.
    s = act(s, { type: 'PassPriority', player: 'P1' });
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    mana(s, 'P2', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [{ kind: 'card', card: body }] });
    s = passUntil(s, myriadAsked);
    expect(s.cards[body]!.zone).toBe('graveyard');
    expect(s.pending).toMatchObject({ kind: 'chooseOption', myriad: { opponent: 'P3' } });
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'Attack the player' });
    // (The Rat's own dies trigger made a Treasure too.)
    const token = s.combat!.attacks.find((a) => a.attacker !== body)?.attacker;
    expect(currentDefinition(s, s.cards[token!]!).name).toBe('Undercity Dire Rat');
    // Myriad came from the Blade, so the copy doesn't have it.
    expect(hasKeyword(s, s.cards[token!]!, 'Myriad')).toBe(false);
    expect(s.combat!.attacks.find((a) => a.attacker === token)).toEqual({ attacker: token, defender: 'P3' });
    // "Exile the tokens at end of combat" still happens.
    s = passUntil(s, (x) => x.step === 'endCombat' && x.stack.length === 0);
    expect(s.cards[token!]!.zone).not.toBe('battlefield');
  });

  it('myriad: a creature still on the battlefield is copied as it is now', () => {
    let s = newGame(3);
    const body = put(s, 'P1', 'hill-gigas');
    put(s, 'P1', 'blade-of-selves', 'battlefield', { attachedTo: body });
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: body, defender: 'P2' }] });
    s = passUntil(s, myriadAsked);
    expect(s.stack.find((i) => i.kind === 'ability' && 'lastSourceCopy' in i)).toBeUndefined();
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'Attack the player' });
    expect(tokens(s).map((id) => currentDefinition(s, s.cards[id]!).name)).toEqual(['Hill Gigas']);
  });

  /** Espers to Magicite cast and resolved, up to its reflexive trigger's targets. */
  const espersCast = (s: GameState) => {
    const espers = put(s, 'P1', 'espers-to-magicite', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: espers, targets: [] });
    return passUntil(s, (x) => x.pending.kind !== 'priority' || x.stack.length === 0);
  };
  const targetChoices = (s: GameState) => getLegalActions(s).flatMap((a) => (a.type === 'ChooseTargets' ? [a.targets] : []));

  it('Espers to Magicite: the reflexive trigger targets a creature card exiled this way as it goes on the stack', () => {
    let s = goTo(newGame(3), 'main1');
    const rat = put(s, 'P2', RAT, 'graveyard');
    const gigas = put(s, 'P3', 'hill-gigas', 'graveyard');
    put(s, 'P2', 'lightning-bolt', 'graveyard');
    // A creature card that was already in exile wasn't exiled this way.
    put(s, 'P2', 'kefka-dancing-mad', 'exile');
    s = espersCast(s);
    expect(s.pending).toMatchObject({ kind: 'chooseTargets', player: 'P1' });
    expect(targetChoices(s)).toEqual([[{ kind: 'card', card: rat }], [{ kind: 'card', card: gigas }], [{ kind: 'none' }]]);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'card', card: gigas }] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', targets: [{ kind: 'card', card: gigas }] });
    s = settle(s).state;
    const [token] = tokens(s);
    expect(currentDefinition(s, s.cards[token!]!)).toMatchObject({ name: 'Hill Gigas', types: ['artifact'] });
  });

  it('Espers to Magicite: if the target leaves exile before the trigger resolves, there is no token', () => {
    let s = goTo(newGame(), 'main1');
    const rat = put(s, 'P2', RAT, 'graveyard');
    s = espersCast(s);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'card', card: rat }] });
    // The Rat goes back to the graveyard: a new object, no longer the target.
    const c = s.cards[rat]!;
    s.players.P2!.exile = s.players.P2!.exile.filter((id) => id !== rat);
    s.players.P2!.graveyard.push(rat);
    Object.assign(c, { zone: 'graveyard', zoneChanges: (c.zoneChanges ?? 0) + 1 });
    s = settle(s).state;
    expect(tokens(s)).toEqual([]);
  });

  it('Espers to Magicite: a computer player targets the best creature card', async () => {
    const { basicAi } = await import('../src/ai.ts');
    let s = goTo(newGame(), 'main1');
    put(s, 'P2', RAT, 'graveyard');
    const gigas = put(s, 'P2', 'hill-gigas', 'graveyard');
    s = espersCast(s);
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'card', card: gigas }] });
  });

  it('Espers to Magicite online: the exiled target reaches the engine through the player\'s aliases', () => {
    let s = goTo(newGame(), 'main1');
    const rat = put(s, 'P2', RAT, 'graveyard');
    s = espersCast(s);
    let n = 0;
    const book = new AliasBook(() => `z${++n}x${n * 7}`);
    playerUpdate(s, 'P1', book);
    const aliased: Action = { type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'card', card: book.alias(rat) }] };
    expect(book.alias(rat)).not.toBe(rat);
    const r = applyAction(s, resolveAction(aliased, book));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.stack.at(-1)).toMatchObject({ kind: 'ability', targets: [{ kind: 'card', card: rat }] });
  });
});

describe('rules simplifications, part 34: The Dominion Bracelet gives the creature its ability; a computer controller decides in its own interest (rule 722)', () => {
  const BRACELET = 'the-dominion-bracelet';
  /** P2's first main phase (P1 went first). */
  const p2Main = (n = 2) => goTo(goTo(goTo(newGame(n), 'main1'), 'end'), 'main1');
  /** P1 controls P2's turn, as after The Dominion Bracelet. */
  const p1Controls = (s: GameState) => {
    s.turnControl = [{ player: 'P2', by: 'P1', turn: s.turnNumber }];
    return s;
  };

  it('the equipped creature’s controller activates it, and its cost exiles the Bracelet, even someone else’s', () => {
    let s = p2Main();
    expect(s.activePlayer).toBe('P2');
    // P2 controls the creature; P1's Bracelet is attached to it.
    const crasher = put(s, 'P2', 'icecave-crasher');
    const bracelet = put(s, 'P1', BRACELET, 'battlefield', { attachedTo: crasher });
    expect(currentDefinition(s, s.cards[crasher]!).activated?.[0]).toMatchObject({ cost: { mana: '{15}', exileGranter: true }, grantedBy: bracelet, sorcerySpeed: true });
    // {15} less 5 (the Crasher's power with the Bracelet's +1/+1).
    mana(s, 'P2', { C: 10 });
    const activate: Action = { type: 'ActivateAbility', player: 'P2', card: crasher, ability: 0, targets: [{ kind: 'player', player: 'P1' }] };
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility' && a.card === crasher)).toBe(true);
    s = act(s, activate);
    expect([s.cards[bracelet]!.zone, s.cards[crasher]!.zone]).toEqual(['exile', 'battlefield']);
    s = settle(s).state;
    expect(s.turnControl).toEqual([{ player: 'P1', by: 'P2' }]);
  });

  it('online: the ability on the stack doesn’t show the Bracelet’s real id to other players', () => {
    let s = goTo(newGame(), 'main1');
    const crasher = put(s, 'P1', 'icecave-crasher');
    const bracelet = put(s, 'P1', BRACELET, 'battlefield', { attachedTo: crasher });
    mana(s, 'P1', { C: 10 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: crasher, ability: 0, targets: [{ kind: 'player', player: 'P2' }] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', activatedSpec: { grantedBy: bracelet } });
    let n = 0;
    const update = playerUpdate(s, 'P2', new AliasBook(() => `z${++n}x${n * 7}`));
    expect(JSON.stringify(update)).not.toContain(`"${bracelet}"`);
  });

  it('a computer controlling your turn uses your removal on your own creature, not on its own', async () => {
    const { basicAi } = await import('../src/ai.ts');
    const s = p1Controls(p2Main());
    const theirs = put(s, 'P2', 'undercity-dire-rat');
    put(s, 'P1', 'undercity-dire-rat');
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    mana(s, 'P2', { R: 1 });
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'CastSpell', player: 'P2', card: bolt, targets: [{ kind: 'card', card: theirs }] });
  });

  it('a computer controlling your turn plays no land and casts no creature for you', async () => {
    const { basicAi } = await import('../src/ai.ts');
    const s = p1Controls(p2Main());
    put(s, 'P2', 'forest', 'hand');
    put(s, 'P2', 'hill-gigas', 'hand');
    mana(s, 'P2', { R: 2, C: 4 });
    expect(getLegalActions(s).some((a) => a.type === 'PlayLand')).toBe(true);
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'PassPriority', player: 'P2' });
  });

  it('a computer controlling your turn attacks its other opponents with everything, never itself', async () => {
    const { basicAi } = await import('../src/ai.ts');
    for (const n of [2, 3]) {
      let s = p2Main(n);
      const a = put(s, 'P2', 'undercity-dire-rat');
      const b = put(s, 'P2', 'hill-gigas');
      s = p1Controls(goTo(s, 'declareAttackers'));
      expect(s.pending).toMatchObject({ kind: 'declareAttackers', player: 'P2' });
      const attacks = n === 2 ? [] : [{ attacker: a, defender: 'P3' }, { attacker: b, defender: 'P3' }];
      expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'DeclareAttackers', player: 'P2', attacks });
    }
  });

  it('a computer controlling your turn discards your best card to hand size', async () => {
    const { basicAi } = await import('../src/ai.ts');
    let s = p1Controls(p2Main());
    s.players.P2!.hand = [];
    const gigas = put(s, 'P2', 'hill-gigas', 'hand');
    for (let i = 0; i < 7; i++) put(s, 'P2', 'island', 'hand');
    for (let i = 0; i < 50 && s.pending.kind !== 'chooseCards'; i++) {
      if (s.pending.kind === 'declareAttackers') s = act(s, { type: 'DeclareAttackers', player: 'P2', attacks: [] });
      else s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    }
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'handSize' });
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'ChooseCards', player: 'P2', cards: [gigas] });
  });

  it('a computer that controls nobody plays its own turn as before', async () => {
    const { basicAi } = await import('../src/ai.ts');
    const s = p2Main();
    put(s, 'P2', 'forest', 'hand');
    expect(basicAi(1)(s, getLegalActions(s))).toMatchObject({ type: 'PlayLand', player: 'P2' });
  });
});

describe('rules simplifications, part 35: phasing (rule 702.26)', () => {
  const RAT = 'undercity-dire-rat';
  const GEAR = 'blade-of-selves';
  /** Casts Clever Concealment for `player`: "Any number of target nonland permanents you control phase out." */
  const conceal = (s: GameState, player: string, targets: string[]) => {
    const spell = put(s, player, 'clever-concealment', 'hand');
    mana(s, player, { W: 2, C: 2 });
    return act(s, { type: 'CastSpell', player, card: spell, targets: targets.map((card) => ({ kind: 'card', card })) });
  };
  /** Passes priority until the stack is empty. */
  const resolve = (s: GameState) => {
    for (let i = 0; i < 20 && s.stack.length > 0 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };

  it('a blocker that phases out leaves combat; the creature it blocked stays blocked and deals no damage', () => {
    let s = newGame();
    const attacker = put(s, 'P1', RAT);
    const blocker = put(s, 'P2', RAT);
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });
    for (let i = 0; i < 10 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker, attacker }] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = resolve(conceal(s, 'P2', [blocker]));
    expect(s.cards[blocker]!.phasedOut).toBe(true);
    expect(s.combat!.blocks).toEqual([]);
    expect(s.combat!.attacks.map((a) => a.attacker)).toEqual([attacker]);
    expect(s.combat!.blockedAttackers).toContain(attacker);
    s = goTo(s, 'endCombat');
    expect(s.players.P2!.life).toBe(20);
  });

  it('an attacked planeswalker that phases out is no longer attacked: its attacker still attacks, but deals no damage', () => {
    let s = newGame();
    const attacker = put(s, 'P1', RAT);
    const walker = put(s, 'P2', 'tezzeret-cruel-captain', 'battlefield', { namedCounters: { loyalty: 9 } });
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2', planeswalker: walker }] });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = resolve(conceal(s, 'P2', [walker]));
    expect(s.combat!.planeswalkersRemoved).toEqual([walker]);
    expect(s.combat!.attacks.map((a) => a.attacker)).toEqual([attacker]);
    s = goTo(s, 'endCombat');
    expect([s.players.P2!.life, s.cards[walker]!.namedCounters?.loyalty]).toEqual([20, 9]);
  });

  it('Equipment phases out with the creature it’s attached to and phases in only with it, whoever controls it (702.26g)', () => {
    let s = goTo(newGame(), 'main1');
    // P1's Equipment on P2's creature.
    const creature = put(s, 'P2', RAT);
    const gear = put(s, 'P1', GEAR, 'battlefield', { attachedTo: creature });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = resolve(conceal(s, 'P2', [creature]));
    expect([s.cards[creature]!.phasedOut, s.cards[gear]!.phasedOut, s.cards[gear]!.phasedOutWith]).toEqual([true, true, creature]);
    // P2's untap step: the creature phases in, and the Equipment with it, still attached.
    s = goTo(goTo(s, 'end'), 'main1');
    expect(s.activePlayer).toBe('P2');
    expect([s.cards[creature]!.phasedOut, s.cards[gear]!.phasedOut, s.cards[gear]!.attachedTo]).toEqual([undefined, undefined, creature]);
  });

  it('Equipment chosen along with its creature phases out indirectly, with it (702.26h)', () => {
    let s = goTo(newGame(), 'main1');
    const creature = put(s, 'P1', RAT);
    const gear = put(s, 'P1', GEAR, 'battlefield', { attachedTo: creature });
    s = resolve(conceal(s, 'P1', [gear, creature]));
    expect([s.cards[creature]!.phasedOutWith, s.cards[gear]!.phasedOutWith]).toEqual([undefined, creature]);
    s = goTo(goTo(goTo(goTo(s, 'end'), 'main1'), 'end'), 'main1');
    expect(s.activePlayer).toBe('P1');
    expect([s.cards[creature]!.phasedOut, s.cards[gear]!.phasedOut, s.cards[gear]!.attachedTo]).toEqual([undefined, undefined, creature]);
  });

  it('Teferi’s Reproach phases out the nonland permanents the player controls, including one they don’t own', () => {
    let s = goTo(newGame(), 'main1');
    const borrowed = put(s, 'P1', RAT, 'battlefield', { controller: 'P2' });
    const own = put(s, 'P2', RAT);
    const land = put(s, 'P2', 'forest');
    const mine = put(s, 'P1', RAT);
    const spell = put(s, 'P1', 'teferis-reproach', 'hand');
    mana(s, 'P1', { W: 1, C: 2 });
    s = resolve(act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [{ kind: 'player', player: 'P2' }] }));
    expect([borrowed, own, land, mine].map((id) => !!s.cards[id]!.phasedOut)).toEqual([true, true, false, false]);
  });

  it('"for as long as you control" effects end when their source phases out, and stay ended (702.26f)', () => {
    let s = goTo(newGame(), 'main1');
    // Yuffie took P2's artifact; Thancred Waters gave Yuffie indestructible.
    const yuffie = put(s, 'P1', 'yuffie-materia-hunter');
    const thancred = put(s, 'P1', 'thancred-waters');
    const taken = put(s, 'P2', GEAR, 'battlefield', { controller: 'P1', controlWhile: { source: yuffie, sourceObject: 0, controller: 'P1', previous: 'P2' } });
    s.temporaryEffects.push({ source: thancred, affected: yuffie, keywords: ['Indestructible'], whileControlledBy: 'P1' });
    expect([s.cards[taken]!.controller, hasKeyword(s, s.cards[yuffie]!, 'Indestructible')]).toEqual(['P1', true]);
    s = resolve(conceal(s, 'P1', [thancred]));
    expect(hasKeyword(s, s.cards[yuffie]!, 'Indestructible')).toBe(false);
    s = resolve(conceal(s, 'P1', [yuffie]));
    expect(s.cards[taken]!.controller).toBe('P2');
    // Back on P1's next turn, both have phased in; the effects don't come back.
    s = goTo(goTo(goTo(goTo(s, 'end'), 'main1'), 'end'), 'main1');
    expect([s.cards[yuffie]!.phasedOut, s.cards[thancred]!.phasedOut]).toEqual([undefined, undefined]);
    expect([s.cards[taken]!.controller, hasKeyword(s, s.cards[yuffie]!, 'Indestructible')]).toEqual(['P2', false]);
  });
});

describe('rules simplifications, part 36: abilities from becoming a creature, and a new timestamp in each zone (rule 613.7)', () => {
  const RAT = 'undercity-dire-rat';
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const has = (s: GameState, id: string, k: Parameters<typeof hasKeyword>[2]) => hasKeyword(s, s.cards[id]!, k);
  const resolve = (s: GameState) => {
    for (let i = 0; i < 20 && s.stack.length > 0 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };
  /** Animates the land once, then activates it again and leaves that activation on the stack. */
  const animateTwice = (s: GameState, land: string, cost: Parameters<typeof mana>[2]) => {
    mana(s, 'P1', cost);
    s = resolve(act(s, { type: 'ActivateAbility', player: 'P1', card: land, ability: 0 }));
    mana(s, 'P1', cost);
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: land, ability: 0 });
    expect(s.stack).toHaveLength(1);
    return s;
  };

  it('Restless Anchorage: Observed Stasis removes the flying of an older animation; an animation that resolves afterward has flying (layer 6 in timestamp order)', () => {
    let s = newGame();
    const anchorage = put(s, 'P1', 'restless-anchorage', 'battlefield', stamp(s));
    s = animateTwice(s, anchorage, { W: 1, U: 1, C: 1 });
    expect(has(s, anchorage, 'Flying')).toBe(true);
    // In response, Observed Stasis enchants it: it loses all abilities, flying from the first animation included.
    put(s, 'P2', 'observed-stasis', 'battlefield', { attachedTo: anchorage, ...stamp(s) });
    expect(has(s, anchorage, 'Flying')).toBe(false);
    expect(currentDefinition(s, s.cards[anchorage]!).activated ?? []).toHaveLength(0);
    // The second activation resolves anyway (rule 113.7a): it's newer than the Aura, so the Bird has flying.
    s = resolve(s);
    expect(has(s, anchorage, 'Flying')).toBe(true);
    // Its own printed abilities stay lost.
    expect(currentDefinition(s, s.cards[anchorage]!).activated ?? []).toHaveLength(0);
    expect(currentDefinition(s, s.cards[anchorage]!).triggers ?? []).toHaveLength(0);
  });

  it('Colossus Hammer’s "loses flying" removes an older animation’s flying, not a newer one’s', () => {
    let s = newGame();
    const anchorage = put(s, 'P1', 'restless-anchorage', 'battlefield', stamp(s));
    s = animateTwice(s, anchorage, { W: 1, U: 1, C: 1 });
    put(s, 'P1', 'colossus-hammer', 'battlefield', { attachedTo: anchorage, ...stamp(s) });
    expect(has(s, anchorage, 'Flying')).toBe(false);
    s = resolve(s);
    expect(has(s, anchorage, 'Flying')).toBe(true);
  });

  it('Restless Spire: "during your turn, this creature has first strike" from a newer animation still works under Observed Stasis (rule 613.7a)', () => {
    let s = newGame();
    const spire = put(s, 'P1', 'restless-spire', 'battlefield', stamp(s));
    s = animateTwice(s, spire, { U: 1, R: 1 });
    put(s, 'P2', 'observed-stasis', 'battlefield', { attachedTo: spire, ...stamp(s) });
    expect(has(s, spire, 'FirstStrike')).toBe(false);
    s = resolve(s);
    expect(has(s, spire, 'FirstStrike')).toBe(true);
    // Still only during its controller's turn.
    const theirs = { ...s, activePlayer: 'P2' };
    expect(hasKeyword(theirs, theirs.cards[spire]!, 'FirstStrike')).toBe(false);
  });

  it('Great Hall of the Biblioplex: a triggered ability it gets from becoming a creature after losing all abilities triggers', () => {
    let s = newGame();
    const hall = put(s, 'P1', 'great-hall-of-the-biblioplex', 'battlefield', stamp(s));
    mana(s, 'P1', { C: 5 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: hall, ability: 0 });
    // It loses all abilities until end of turn while the activation waits (as Flourishing Grapple does to a creature).
    const c = s.cards[hall]!;
    c.lostAbilitiesTurn = s.turnNumber;
    c.lostAbilitiesTimestamp = (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1);
    s = resolve(s);
    expect(currentDefinition(s, s.cards[hall]!).triggers).toHaveLength(1);
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'player', player: 'P2' }] }).state;
    expect(powerOf(s, s.cards[hall]!)).toBe(3);
    // An animation older than the loss gives nothing.
    let t = newGame();
    const old = put(t, 'P1', 'great-hall-of-the-biblioplex', 'battlefield', stamp(t));
    mana(t, 'P1', { C: 5 });
    t = resolve(act(t, { type: 'ActivateAbility', player: 'P1', card: old, ability: 0 }));
    t.cards[old]!.lostAbilitiesTurn = t.turnNumber;
    t.cards[old]!.lostAbilitiesTimestamp = (t.effectTimestamp = (t.effectTimestamp ?? 0) + 1);
    expect(currentDefinition(t, t.cards[old]!).triggers ?? []).toHaveLength(0);
  });

  it('Anger gets a new timestamp as it goes to the graveyard (rule 613.7d): a creature that lost all abilities before then has haste', () => {
    let s = newGame();
    put(s, 'P1', 'mountain', 'battlefield', stamp(s));
    const anger = put(s, 'P1', 'anger', 'battlefield', stamp(s));
    const rat = put(s, 'P1', RAT, 'battlefield', { summoningSick: true, ...stamp(s) });
    put(s, 'P2', 'observed-stasis', 'battlefield', { attachedTo: rat, ...stamp(s) });
    expect(has(s, rat, 'Haste')).toBe(false);
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'card', card: anger }] }).state;
    expect(s.cards[anger]!.zone).toBe('graveyard');
    expect(has(s, rat, 'Haste')).toBe(true);
  });

  it('Anger already in the graveyard: Observed Stasis attached afterward removes its haste', () => {
    let s = newGame();
    put(s, 'P1', 'mountain', 'battlefield', stamp(s));
    const anger = put(s, 'P1', 'anger', 'battlefield', stamp(s));
    const rat = put(s, 'P1', RAT, 'battlefield', { summoningSick: true, ...stamp(s) });
    const other = put(s, 'P1', RAT, 'battlefield', { summoningSick: true, ...stamp(s) });
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'card', card: anger }] }).state;
    expect(has(s, rat, 'Haste')).toBe(true);
    put(s, 'P2', 'observed-stasis', 'battlefield', { attachedTo: rat, ...stamp(s) });
    expect([has(s, rat, 'Haste'), has(s, other, 'Haste')]).toEqual([false, true]);
  });
});

describe('rules simplifications, part 37: "becomes a creature" effects in timestamp order for types, colors and base power and toughness (rule 613.7)', () => {
  const RAT = 'undercity-dire-rat';
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const characteristicsPT = (s: GameState, id: string) => [powerOf(s, s.cards[id]!), toughnessOf(s, s.cards[id]!)];
  const look = (s: GameState, id: string) => {
    const d = currentDefinition(s, s.cards[id]!);
    return { pt: characteristicsPT(s, id), types: [...d.types].sort(), subtypes: [...(d.subtypes ?? [])].sort(), colors: [...(d.colors ?? [])].sort() };
  };
  const resolve = (s: GameState) => {
    for (let i = 0; i < 20 && s.stack.length > 0 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };
  const fractalize = (s: GameState, target: string, x: number) => {
    const spell = put(s, 'P1', 'fractalize', 'hand');
    mana(s, 'P1', { U: 1, C: x });
    return cast(s, { type: 'CastSpell', player: 'P1', card: spell, x, targets: [card(target)] }).state;
  };

  it('Darksteel Mutation over an older Restless Anchorage animation: a 0/1 Insect artifact creature; an animation that resolves afterward makes it a 2/3 Bird again, still an artifact', () => {
    let s = newGame();
    const anchorage = put(s, 'P1', 'restless-anchorage', 'battlefield', stamp(s));
    mana(s, 'P1', { W: 1, U: 1, C: 1 });
    s = resolve(act(s, { type: 'ActivateAbility', player: 'P1', card: anchorage, ability: 0 }));
    mana(s, 'P1', { W: 1, U: 1, C: 1 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: anchorage, ability: 0 });
    put(s, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: anchorage, ...stamp(s) });
    expect(look(s, anchorage)).toEqual({ pt: [0, 1], types: ['artifact', 'creature'], subtypes: ['Insect'], colors: ['U', 'W'] });
    expect([hasKeyword(s, s.cards[anchorage]!, 'Flying'), hasKeyword(s, s.cards[anchorage]!, 'Indestructible')]).toEqual([false, true]);
    // The second activation resolves (rule 113.7a): it's newer, so it's a 2/3 Bird again, with flying. The land type
    // Darksteel Mutation removed stays removed ("It's still a land" keeps the types it has then: rule 205.1b).
    s = resolve(s);
    expect(look(s, anchorage)).toEqual({ pt: [2, 3], types: ['artifact', 'creature'], subtypes: ['Bird', 'Insect'], colors: ['U', 'W'] });
    expect([hasKeyword(s, s.cards[anchorage]!, 'Flying'), hasKeyword(s, s.cards[anchorage]!, 'Indestructible')]).toEqual([true, true]);
  });

  it('Fractalize after Wrecking Ball Arm: X+1/X+1; Wrecking Ball Arm attached after Fractalize: 7/7', () => {
    let s = newGame();
    const rat = put(s, 'P1', RAT, 'battlefield', stamp(s));
    put(s, 'P1', 'wrecking-ball-arm', 'battlefield', { attachedTo: rat, ...stamp(s) });
    expect(characteristicsPT(s, rat)).toEqual([7, 7]);
    s = fractalize(s, rat, 2);
    expect(characteristicsPT(s, rat)).toEqual([3, 3]);
    let t = newGame();
    const other = put(t, 'P1', RAT, 'battlefield', stamp(t));
    t = fractalize(t, other, 2);
    put(t, 'P1', 'wrecking-ball-arm', 'battlefield', { attachedTo: other, ...stamp(t) });
    expect(characteristicsPT(t, other)).toEqual([7, 7]);
  });

  it('Fractalize after Eye of Nidhogg: a green and blue Fractal with flying and deathtouch; Eye of Nidhogg after Fractalize: a black 4/2 Dragon', () => {
    let s = newGame();
    const rat = put(s, 'P2', RAT, 'battlefield', stamp(s));
    put(s, 'P1', 'eye-of-nidhogg', 'battlefield', { attachedTo: rat, ...stamp(s) });
    expect(look(s, rat)).toMatchObject({ pt: [4, 2], subtypes: ['Dragon'], colors: ['B'] });
    s = fractalize(s, rat, 3);
    expect(look(s, rat)).toMatchObject({ pt: [4, 4], subtypes: ['Fractal'], colors: ['G', 'U'] });
    expect([hasKeyword(s, s.cards[rat]!, 'Flying'), hasKeyword(s, s.cards[rat]!, 'Deathtouch')]).toEqual([true, true]);
    let t = newGame();
    const other = put(t, 'P2', RAT, 'battlefield', stamp(t));
    t = fractalize(t, other, 3);
    put(t, 'P1', 'eye-of-nidhogg', 'battlefield', { attachedTo: other, ...stamp(t) });
    expect(look(t, other)).toMatchObject({ pt: [4, 2], subtypes: ['Dragon'], colors: ['B'] });
  });

  it('Puppet Crafting and Fractalize: whichever is newer sets the base power and toughness and creature types', () => {
    let s = newGame();
    const golem = put(s, 'P1', 'golem-3-3-token-eoc', 'battlefield', { isToken: true, ...stamp(s) });
    put(s, 'P1', 'puppet-crafting', 'battlefield', { attachedTo: golem, ...stamp(s) });
    expect(look(s, golem)).toMatchObject({ pt: [5, 5], subtypes: ['Construct', 'Golem'] });
    s = fractalize(s, golem, 1);
    expect(look(s, golem)).toMatchObject({ pt: [2, 2], subtypes: ['Fractal'] });
    let t = newGame();
    const other = put(t, 'P1', 'golem-3-3-token-eoc', 'battlefield', { isToken: true, ...stamp(t) });
    t = fractalize(t, other, 1);
    put(t, 'P1', 'puppet-crafting', 'battlefield', { attachedTo: other, ...stamp(t) });
    expect(look(t, other)).toMatchObject({ pt: [5, 5], subtypes: ['Construct', 'Fractal'] });
  });
});

describe('rules simplifications, part 38: dependency order (rule 613.8); crewing and added subtypes in timestamp order', () => {
  const RAT = 'undercity-dire-rat';
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const subtypes = (s: GameState, id: string) => [...(currentDefinition(s, s.cards[id]!).subtypes ?? [])].sort();
  const FOOD_ABILITY = (s: GameState, id: string) => (currentDefinition(s, s.cards[id]!).activated ?? []).some((a) => a.cost.sacrificeThis);

  it('Ragost and Darksteel Mutation: the creature it makes an artifact is a Food whatever the order; an older Ragost’s ability is lost, a newer one’s isn’t', () => {
    let s = newGame();
    const ragost = put(s, 'P1', 'ragost-deft-gastronaut', 'battlefield', stamp(s));
    const rat = put(s, 'P1', RAT, 'battlefield', stamp(s));
    put(s, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: rat, ...stamp(s) });
    expect(currentDefinition(s, s.cards[rat]!).types.sort()).toEqual(['artifact', 'creature']);
    expect(subtypes(s, rat)).toEqual(['Food', 'Insect']);
    // Darksteel Mutation's "loses all other abilities" is newer than Ragost: no "{2}, {T}, Sacrifice this artifact".
    expect(FOOD_ABILITY(s, rat)).toBe(false);
    // It's a Food, so Ragost can sacrifice it.
    mana(s, 'P1', { C: 1 });
    const foe = s.players.P2!.life;
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: ragost, ability: 0, costCards: [rat] }).state;
    expect([s.cards[rat]!.zone, s.players.P2!.life]).toEqual(['graveyard', foe - 3]);

    // Ragost enters after the Aura: the Food ability is newer than "loses all abilities".
    let t = newGame();
    const other = put(t, 'P1', RAT, 'battlefield', stamp(t));
    put(t, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: other, ...stamp(t) });
    put(t, 'P1', 'ragost-deft-gastronaut', 'battlefield', stamp(t));
    expect(subtypes(t, other)).toEqual(['Food', 'Insect']);
    expect(FOOD_ABILITY(t, other)).toBe(true);
    mana(t, 'P1', { C: 2 });
    const life = t.players.P1!.life;
    const ability = (currentDefinition(t, t.cards[other]!).activated ?? []).findIndex((a) => a.cost.sacrificeThis);
    t = cast(t, { type: 'ActivateAbility', player: 'P1', card: other, ability }).state;
    expect([t.cards[other]!.zone, t.players.P1!.life]).toEqual(['graveyard', life + 3]);
  });

  it('Darksteel Mutation on a crewed Phantom Train: an Insect artifact creature that’s still a Vehicle (rule 205.3d)', () => {
    let s = newGame();
    const train = put(s, 'P1', 'phantom-train', 'battlefield', stamp(s));
    const fodder = put(s, 'P1', RAT, 'battlefield', stamp(s));
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: train, ability: 0, costCards: [fodder] }).state;
    expect(subtypes(s, train)).toEqual(['Spirit', 'Vehicle']);
    put(s, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: train, ...stamp(s) });
    expect(subtypes(s, train)).toEqual(['Insect', 'Vehicle']);
    expect([powerOf(s, s.cards[train]!), toughnessOf(s, s.cards[train]!)]).toEqual([1, 2]);
  });

  it('Phantom Train under Eye of Nidhogg: an older Spirit is replaced by Dragon; it becomes a Spirit again when its ability resolves afterward', () => {
    let s = newGame();
    const train = put(s, 'P1', 'phantom-train', 'battlefield', stamp(s));
    const fodder = put(s, 'P1', RAT, 'battlefield', stamp(s));
    const more = put(s, 'P1', RAT, 'battlefield', stamp(s));
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: train, ability: 0, costCards: [fodder] }).state;
    put(s, 'P2', 'eye-of-nidhogg', 'battlefield', { attachedTo: train, ...stamp(s) });
    expect(subtypes(s, train)).toEqual(['Dragon', 'Vehicle']);
    expect([powerOf(s, s.cards[train]!), toughnessOf(s, s.cards[train]!)]).toEqual([5, 3]);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: train, ability: 0, costCards: [more] }).state;
    expect(subtypes(s, train)).toEqual(['Dragon', 'Spirit', 'Vehicle']);
    expect([powerOf(s, s.cards[train]!), toughnessOf(s, s.cards[train]!)]).toEqual([6, 4]);
  });
});

describe('rules simplifications, part 39: "cast it right away" (cascade, Jodah, Herald of Amity, Paradigm)', () => {
  const RAT = 'rank-rat';
  /** Passes priority while an ability is on top of the stack. */
  const resolveAbilities = (s: GameState) => {
    for (let i = 0; i < 8 && s.stack.at(-1)?.kind === 'ability' && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };
  const canCast = (s: GameState, id: string) => getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === id);

  it('cascade: a found card that isn’t cast goes on the bottom with the rest, in a random order (rule 702.85a)', () => {
    let s = newGame();
    s.players.P1!.library = [];
    const bottom = put(s, 'P1', 'island', 'library');
    const rat = put(s, 'P1', RAT, 'library');
    const big = put(s, 'P1', 'hungry-graffalon', 'library');
    const land = put(s, 'P1', 'mountain', 'library');
    const throes = put(s, 'P1', 'throes-of-chaos', 'hand');
    mana(s, 'P1', { R: 1, C: 3 });
    s = resolveAbilities(act(s, { type: 'CastSpell', player: 'P1', card: throes }));
    expect(s.cards[rat]!.castPermission).toMatchObject({ free: true, immediate: true, orBottom: 2 });
    // P1 passes instead of casting it.
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.cards[rat]!.zone).toBe('library');
    const library = s.players.P1!.library;
    expect(library[0]).toBe(bottom);
    expect(library.slice(-3).sort()).toEqual([big, land, rat].sort());
  });

  it('Jodah: the legendary card not cast goes on the bottom with the others', () => {
    let s = newGame();
    put(s, 'P1', 'jodah-the-unifier');
    s.players.P1!.library = [];
    const island = put(s, 'P1', 'island', 'library');
    const ragavan = put(s, 'P1', 'ragavan-nimble-pilferer', 'library');
    const garnet = put(s, 'P1', 'garnet-princess-of-alexandria', 'hand');
    mana(s, 'P1', { G: 1, W: 1 });
    s = resolveAbilities(act(s, { type: 'CastSpell', player: 'P1', card: garnet }));
    expect(s.cards[ragavan]!.castPermission).toMatchObject({ immediate: true, orBottom: 0 });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.players.P1!.library).toEqual([island, ragavan]);
  });

  it('Herald of Amity: an Aura chosen but not cast goes on the bottom with the other seven', () => {
    let s = newGame();
    s.players.P1!.library = [];
    for (let i = 0; i < 7; i++) put(s, 'P1', 'island', 'library');
    const mantle = put(s, 'P1', 'spirit-mantle', 'library');
    const herald = put(s, 'P1', 'herald-of-amity', 'hand');
    mana(s, 'P1', { W: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: herald });
    for (let i = 0; i < 10 && !(s.pending.kind === 'chooseCards' && s.pending.purpose === 'castFree'); i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [mantle] });
    expect(s.cards[mantle]!.castPermission).toMatchObject({ free: true, immediate: true, orBottom: 7 });
    expect(s.players.P1!.library).toHaveLength(7);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect([s.cards[mantle]!.zone, s.players.P1!.library.length, s.players.P1!.library.includes(mantle)]).toEqual(['library', 8, true]);
  });

  it('Paradigm: a trigger at the beginning of your first main phase; the copy can be cast only as it resolves', () => {
    let s = newGame();
    put(s, 'P1', RAT);
    const lesson = put(s, 'P1', 'germination-practicum', 'hand');
    mana(s, 'P1', { G: 2, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: lesson }).state;
    s = goTo(goTo(goTo(s, 'end'), 'main1'), 'end');
    s = goTo(s, 'draw');
    expect(s.activePlayer).toBe('P1');
    for (let i = 0; i < 6 && s.step !== 'main1'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    // The trigger is on the stack: the copy can't be cast yet, and an opponent could respond.
    expect(s.stack).toHaveLength(1);
    expect(s.stack[0]).toMatchObject({ kind: 'ability', source: lesson });
    expect(canCast(s, lesson)).toBe(false);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect(s.stack).toHaveLength(0);
    expect(canCast(s, lesson)).toBe(true);
    // Passing instead ends the chance for this turn.
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(canCast(s, lesson)).toBe(false);
    s = goTo(s, 'main2');
    expect(canCast(s, lesson)).toBe(false);
    expect(s.cards[lesson]!.zone).toBe('exile');
  });
});

describe('rules simplifications, part 40: choices the engine made for the player', () => {
  const passUntil = (s: GameState, done: (s: GameState) => boolean) => {
    for (let i = 0; i < 20 && !done(s); i++) {
      if (s.pending.kind === 'decide') s = act(s, { type: 'Decide', player: s.pending.player, accept: true });
      else if (s.pending.kind === 'priority') s = act(s, { type: 'PassPriority', player: s.pending.player });
      else break;
    }
    return s;
  };

  it('Demonstrate with three players: the caster chooses which opponent also copies it', () => {
    let s = newGame(3);
    const rat = put(s, 'P1', 'rank-rat');
    const theirs2 = put(s, 'P2', 'hungry-graffalon');
    const theirs3 = put(s, 'P3', 'hungry-graffalon');
    const rep = put(s, 'P1', 'replication-technique', 'hand');
    mana(s, 'P1', { U: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: rep, targets: [{ kind: 'card', card: rat }] });
    s = passUntil(s, (x) => x.pending.kind === 'chooseOpponent');
    expect(s.pending).toMatchObject({ kind: 'chooseOpponent', player: 'P1', purpose: 'demonstrate' });
    expect((s.pending as { opponents: string[] }).opponents.sort()).toEqual(['P2', 'P3']);
    // Not the next player in turn order: P3.
    s = act(s, { type: 'ChooseOpponent', player: 'P1', opponent: 'P3' });
    s = settle(s, { copyTargets: (options) => options.find((t) => t[0]?.kind === 'card' && s.cards[t[0].card]?.controller === (s.pending as { player: string }).player) ?? options[0]! }).state;
    const copiesOf = (id: string, who: string) => Object.values(s.cards).filter((c) => c.zone === 'battlefield' && c.controller === who && c.defId === s.cards[id]!.defId).length;
    expect(copiesOf(rat, 'P1')).toBe(3);
    expect(copiesOf(theirs3, 'P3')).toBe(2);
    expect(copiesOf(theirs2, 'P2')).toBe(1);
  });

  it('Demonstrate with two players needs no choice; the computer gives the copy to the opponent with the least life', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    put(s, 'P2', 'hungry-graffalon');
    const rep = put(s, 'P1', 'replication-technique', 'hand');
    mana(s, 'P1', { U: 1, C: 4 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: rep, targets: [{ kind: 'card', card: rat }] });
    s = passUntil(s, (x) => x.pending.kind === 'chooseOpponent' || x.stack.length === 0);
    expect(s.pending.kind).not.toBe('chooseOpponent');
    let t = newGame(4);
    const rat4 = put(t, 'P1', 'rank-rat');
    const rep4 = put(t, 'P1', 'replication-technique', 'hand');
    mana(t, 'P1', { U: 1, C: 4 });
    t.players.P3!.life = 6;
    t = act(t, { type: 'CastSpell', player: 'P1', card: rep4, targets: [{ kind: 'card', card: rat4 }] });
    t = passUntil(t, (x) => x.pending.kind === 'chooseOpponent');
    expect(basicAi(1)(t, getLegalActions(t))).toEqual({ type: 'ChooseOpponent', player: 'P1', opponent: 'P3' });
  });

  it('Temporal Extortion: the caster may pay half their life to counter their own spell', () => {
    let s = newGame();
    s.players.P1!.life = 15;
    const extortion = put(s, 'P1', 'temporal-extortion', 'hand');
    mana(s, 'P1', { B: 4 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: extortion })).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'payHalfLife', player: 'P1' });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [extortion] })).state;
    expect(s.players.P1!.life).toBe(7);
    expect(s.cards[extortion]!.zone).toBe('graveyard');
    expect(s.extraTurns ?? []).toEqual([]);
    // Nobody else is asked once someone pays.
    expect(s.pending.kind === 'chooseCards' && s.pending.purpose === 'payHalfLife').toBe(false);
  });

  it('Temporal Extortion: the computer never pays to counter its own spell, even with plenty of life', () => {
    let s = newGame();
    const extortion = put(s, 'P1', 'temporal-extortion', 'hand');
    mana(s, 'P1', { B: 4 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: extortion })).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'payHalfLife', player: 'P1' });
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'ChooseCards', player: 'P1', cards: [] });
  });

  it('Sword of Truth and Justice: "a creature you control" is chosen on resolution, not targeted', () => {
    let s = newGame();
    const bear = put(s, 'P1', 'rank-rat');
    const other = put(s, 'P1', 'hungry-graffalon');
    const sword = put(s, 'P1', 'sword-of-truth-and-justice');
    s.cards[sword]!.attachedTo = bear;
    s = fight(s, [{ attacker: bear, defender: 'P2' }]).state;
    expect(s.resolving?.item.targets ?? []).toEqual([]);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1' });
    expect((s.pending as { cards: string[] }).cards.sort()).toEqual([bear, other].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [other] })).state;
    expect(s.cards[other]!.counters).toBeGreaterThanOrEqual(1);
  });

  it('Grief with three players: the opponent reveals their whole hand, lands too, to every player', () => {
    let s = newGame(3);
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    const island = put(s, 'P2', 'island', 'hand');
    const grief = put(s, 'P1', 'grief', 'hand');
    mana(s, 'P1', { B: 2, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: grief });
    s = settle(s, { targets: (options) => options.find((t) => t[0]?.kind === 'player' && t[0].player === 'P2')! }).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'discard', player: 'P1', cards: [bolt] });
    // P3 isn't choosing, but sees the whole hand while P1 chooses.
    const seen = visibleCards(s, 'P3');
    expect([seen.has(bolt), seen.has(island)]).toEqual([true, true]);
    const update = playerUpdate(s, 'P3', new AliasBook((() => { let n = 0; return () => `a${n++}`; })()));
    const handDefs = update.state.players.P2!.hand.map((id) => update.state.cards[id]?.defId);
    expect(handDefs.sort()).toEqual(['island', 'lightning-bolt']);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bolt] })).state;
    expect(s.cards[bolt]!.zone).toBe('graveyard');
  });
});

describe('rules simplifications, part 41: proliferate chooses players; you choose the counters a cost removes', () => {
  /** Casts Tezzeret's Gambit ("draw two cards, then proliferate") and passes until the proliferate choice. */
  const gambit = (s: GameState) => {
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { U: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] });
    for (let i = 0; i < 6 && s.pending.kind !== 'chooseCards'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    return s;
  };

  it('Proliferate offers players with poison counters, you included, alongside the permanents', () => {
    let s = newGame(3);
    s.players.P1!.poison = 2;
    s.players.P2!.poison = 3;
    s.players.P3!.poison = 1;
    const rat = put(s, 'P1', 'undercity-dire-rat', 'battlefield', { counters: 1 });
    s = gambit(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'proliferate', player: 'P1' });
    expect((s.pending as { cards: string[] }).cards.sort()).toEqual([rat, 'P1', 'P2', 'P3'].sort());
    // Only P3 and the Rat: P2 isn't given another, and you may add to your own.
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [rat, 'P3', 'P1'] })).state;
    expect([s.players.P1!.poison, s.players.P2!.poison, s.players.P3!.poison]).toEqual([3, 3, 2]);
    expect(s.cards[rat]!.counters).toBe(2);
  });

  it('Proliferate with only players to choose from still asks, and choosing none adds nothing', () => {
    let s = newGame();
    s.players.P2!.poison = 4;
    s = gambit(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'proliferate', cards: ['P2'] });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect(s.players.P2!.poison).toBe(4);
  });

  it('the computer proliferates opponents with poison, never itself', () => {
    const s = newGame(3);
    s.players.P1!.poison = 5;
    s.players.P2!.poison = 1;
    expect(proliferatePicks(s, 'P1', ['P1', 'P2'])).toEqual(['P2']);
  });

  it('Moxite Refinery: you choose which kinds of counters "remove X counters" takes', () => {
    let s = newGame();
    const refinery = put(s, 'P1', 'moxite-refinery');
    const cat = put(s, 'P1', 'coeurl', 'battlefield', { counters: 2, namedCounters: { shield: 1 } });
    const gavel = put(s, 'P1', 'gavel-of-the-righteous');
    mana(s, 'P1', { C: 2 });
    const listed = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === refinery && a.costCards?.[0] === cat && a.x === 2 && a.targets?.[0]?.kind === 'card' && a.targets[0].card === gavel);
    expect(listed).toMatchObject({ counterRemovals: [{ card: cat, kind: '+1/+1' }, { card: cat, kind: '+1/+1' }] });
    expect(listed?.type === 'ActivateAbility' && listed.counterPool?.map((e) => [e.kind, e.count])).toEqual([['+1/+1', 2], ['shield', 1]]);
    // Not three of one kind when only two are there.
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: refinery, ability: 0, costCards: [cat], x: 2, targets: [{ kind: 'card', card: gavel }], counterRemovals: [{ card: cat, kind: 'shield' }, { card: cat, kind: 'shield' }] })).toMatch(/aren't that many shield/);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: refinery, ability: 0, costCards: [cat], x: 2, targets: [{ kind: 'card', card: gavel }], counterRemovals: [{ card: cat, kind: 'shield' }, { card: cat, kind: '+1/+1' }] }).state;
    expect([s.cards[cat]!.counters ?? 0, s.cards[cat]!.namedCounters?.shield ?? 0]).toEqual([1, 0]);
    expect(s.cards[gavel]!.namedCounters?.charge).toBe(2);
  });

  it('Tekuthal: you choose which of your other permanents the three counters come from', () => {
    let s = newGame();
    const tek = put(s, 'P1', 'tekuthal-inquiry-dominus');
    const cat = put(s, 'P1', 'coeurl', 'battlefield', { counters: 2 });
    const rock = put(s, 'P1', 'sol-ring', 'battlefield', { namedCounters: { charge: 3 } });
    mana(s, 'P1', { U: 2, C: 1 });
    const listed = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === tek);
    expect(listed?.type === 'ActivateAbility' && listed.counterPool?.map((e) => [e.card, e.kind, e.count])).toEqual([[cat, '+1/+1', 2], [rock, 'charge', 3]]);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: tek, ability: 0, counterRemovals: [{ card: rock, kind: 'charge' }, { card: rock, kind: 'charge' }, { card: rock, kind: 'charge' }] }).state;
    expect([s.cards[cat]!.counters, s.cards[rock]!.namedCounters?.charge ?? 0]).toEqual([2, 0]);
    expect(s.cards[tek]!.namedCounters?.indestructible).toBe(1);
  });

  it('online: the counter pool is aliased, and the chosen counters map back', () => {
    const s = newGame();
    const tek = put(s, 'P1', 'tekuthal-inquiry-dominus');
    const cat = put(s, 'P1', 'coeurl', 'battlefield', { counters: 2 });
    const rock = put(s, 'P1', 'sol-ring', 'battlefield', { namedCounters: { charge: 3 } });
    mana(s, 'P1', { U: 2, C: 1 });
    let n = 0;
    const book = new AliasBook(() => `alias${n++}`);
    const listed = playerUpdate(s, 'P1', book).legal.find((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && !!a.counterPool)!;
    expect(listed.counterPool!.some((e) => e.card === cat || e.card === rock)).toBe(false);
    const aliasOfRock = listed.counterPool!.find((e) => e.kind === 'charge')!.card;
    const chosen = resolveAction({ ...listed, counterPool: undefined, counterRemovals: [0, 1, 2].map(() => ({ card: aliasOfRock, kind: 'charge' as const })) }, book) as Extract<Action, { type: 'ActivateAbility' }>;
    expect(chosen.card).toBe(tek);
    expect(chosen.counterRemovals!.every((e) => e.card === rock)).toBe(true);
    const r = applyAction(s, chosen);
    expect(r.ok && (r.state.cards[rock]!.namedCounters?.charge ?? 0)).toBe(0);
  });

  it('Tekuthal: a counter from Tekuthal itself or an opponent\'s permanent can\'t pay', () => {
    const s = newGame();
    const tek = put(s, 'P1', 'tekuthal-inquiry-dominus', 'battlefield', { counters: 3 });
    const cat = put(s, 'P1', 'coeurl', 'battlefield', { counters: 3 });
    const theirs = put(s, 'P2', 'coeurl', 'battlefield', { counters: 3 });
    mana(s, 'P1', { U: 2, C: 1 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: tek, ability: 0, counterRemovals: [{ card: tek, kind: '+1/+1' }, { card: cat, kind: '+1/+1' }, { card: cat, kind: '+1/+1' }] })).toMatch(/aren't that many/);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: tek, ability: 0, counterRemovals: [{ card: theirs, kind: '+1/+1' }, { card: cat, kind: '+1/+1' }, { card: cat, kind: '+1/+1' }] })).toMatch(/aren't that many/);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: tek, ability: 0, counterRemovals: [{ card: cat, kind: '+1/+1' }] })).toMatch(/Choose 3 counters/);
  });
});

describe('rules simplifications, part 42: divided damage and counters are announced with the targets', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const none = { kind: 'none' } as const;
  /** Hard-cast Fury; its enters trigger is waiting for targets. */
  const furyEnters = (s: GameState): GameState => {
    const fury = put(s, 'P1', 'fury', 'hand');
    mana(s, 'P1', { R: 2, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: fury });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect(s.pending).toMatchObject({ kind: 'chooseTargets', player: 'P1' });
    return s;
  };

  it('Fury: the split goes on the stack with the trigger (rule 603.3d), and each target gets its share', () => {
    let s = newGame();
    const gigas = put(s, 'P2', 'hill-gigas');
    const cat = put(s, 'P2', 'coeurl');
    s = furyEnters(s);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(gigas), card(cat), none, none], division: [3, 1, 0, 0] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', division: [3, 1, 0, 0] });
    expect(s.pending.kind).toBe('priority'); // nothing more is asked as it resolves
    s = settle(s).state;
    expect([s.cards[gigas]!.damage, s.cards[cat]!.damage]).toEqual([3, 1]);
    expect([s.cards[gigas]!.zone, s.cards[cat]!.zone]).toEqual(['battlefield', 'battlefield']);
  });

  it('Fury: a split that doesn\'t give each target at least 1, or doesn\'t add up to 4, is refused', () => {
    let s = newGame();
    const a = put(s, 'P2', 'coeurl');
    const b = put(s, 'P2', 'coeurl');
    s = furyEnters(s);
    const choose = (division: number[]) => rejected(s, { type: 'ChooseTargets', player: 'P1', targets: [card(a), card(b), none, none], division });
    // What the browser asks about: the two targeted slots, 4 damage.
    expect(actionDivision(s, { type: 'ChooseTargets', player: 'P1', targets: [card(a), card(b), none, none] })).toEqual({ slots: [0, 1], total: 4, counters: false });
    expect(choose([2, 1, 0, 0])).toMatch(/Divide exactly 4/);
    expect(choose([4, 0, 0, 0])).toMatch(/at least 1/);
    expect(choose([2, 1, 1, 0])).toMatch(/at least 1/); // the third slot has no target
    expect(choose([2, 2])).toMatch(/one amount for each target/);
    expect(choose([2.5, 1.5, 0, 0])).toMatch(/whole amounts/);
    expect(s.stack.length).toBe(0);
  });

  it('Fury: without a split, 1 each and then enough to destroy each creature in turn', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    const cat = put(s, 'P2', 'coeurl');
    const gigas = put(s, 'P2', 'hill-gigas');
    s = furyEnters(s);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(rat), card(cat), card(gigas), none] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', division: [1, 2, 1, 0] });
    s = settle(s).state;
    expect([s.cards[rat]!.zone, s.cards[cat]!.zone, s.cards[gigas]!.damage]).toEqual(['graveyard', 'graveyard', 1]);
  });

  it('Fury: a target gone by resolution loses its share; it isn\'t given to the others (rule 608.2b)', () => {
    let s = newGame();
    const cat = put(s, 'P2', 'coeurl');
    const gigas = put(s, 'P2', 'hill-gigas');
    s = furyEnters(s);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(cat), card(gigas), none, none], division: [1, 3, 0, 0] });
    // P2 answers with Lightning Bolt on the Coeurl.
    s = act(s, { type: 'PassPriority', player: 'P1' });
    const bolt = put(s, 'P2', 'lightning-bolt', 'hand');
    mana(s, 'P2', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [card(cat)] });
    s = settle(s).state;
    expect(s.cards[cat]!.zone).toBe('graveyard');
    // The Gigas gets its 3, not 4: it survives.
    expect([s.cards[gigas]!.zone, s.cards[gigas]!.damage]).toEqual(['battlefield', 3]);
  });

  it('Magma Opus: the split is part of casting it; the two "tap" targets get none, and the default sends the rest to the player', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    const land1 = put(s, 'P2', 'mountain');
    const land2 = put(s, 'P2', 'island');
    const opus = put(s, 'P1', 'magma-opus', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 6 });
    const targets = [card(rat), { kind: 'player' as const, player: 'P2' }, none, none, card(land1), card(land2)];
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: opus, targets, division: [1, 2, 0, 0, 1, 0] })).toMatch(/at least 1/);
    s = act(s, { type: 'CastSpell', player: 'P1', card: opus, targets });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'spell', division: [1, 3, 0, 0, 0, 0] });
    s = settle(s).state;
    expect([s.cards[rat]!.zone, s.players.P2!.life]).toEqual(['graveyard', 17]);
  });

  it('Magma Opus: a copy keeps the split (rule 707.10); the Rat\'s share from the original is lost once it\'s gone', () => {
    let s = newGame();
    const rat = put(s, 'P2', 'rank-rat');
    const land1 = put(s, 'P2', 'mountain');
    const land2 = put(s, 'P2', 'island');
    const rootha = put(s, 'P1', 'rootha-mercurial-artist');
    const opus = put(s, 'P1', 'magma-opus', 'hand');
    mana(s, 'P1', { U: 1, R: 1, C: 6 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: opus, targets: [card(rat), { kind: 'player', player: 'P2' }, none, none, card(land1), card(land2)], division: [1, 3, 0, 0, 0, 0] });
    mana(s, 'P1', { C: 2 });
    s = act(s, getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === rootha)!);
    s = settle(s).state;
    expect(s.cards[rat]!.zone).toBe('graveyard');
    expect(s.players.P2!.life).toBe(14); // 3 from the copy, 3 from the original
  });

  it('Grove\'s Bounty: X +1/+1 counters are distributed as it\'s cast; without a split they\'re spread evenly', () => {
    let s = newGame();
    const otter = put(s, 'P1', 'elusive-otter-groves-bounty', 'hand');
    const a = put(s, 'P1', 'rank-rat');
    const b = put(s, 'P1', 'rank-rat');
    mana(s, 'P1', { G: 1, C: 3 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: otter, adventure: true, x: 3, targets: [card(a), card(b)], division: [1, 1] })).toMatch(/Divide exactly 3/);
    s = act(s, { type: 'CastSpell', player: 'P1', card: otter, adventure: true, x: 3, targets: [card(a), card(b)] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'spell', division: [2, 1] });
    s = settle(s).state;
    expect([s.cards[a]!.counters, s.cards[b]!.counters]).toEqual([2, 1]);
  });

  it('online: the opponent sees the split on the stack', () => {
    let s = newGame();
    const a = put(s, 'P2', 'coeurl');
    const b = put(s, 'P2', 'coeurl');
    s = furyEnters(s);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(a), card(b), none, none], division: [3, 1, 0, 0] });
    let n = 0;
    const book = new AliasBook(() => `alias${n++}`);
    const top = playerUpdate(s, 'P2', book).view.stack.at(-1)!;
    expect(top.division).toEqual([3, 1, 0, 0]);
    expect(top.targets.some((t) => t.kind === 'card' && (t.card === a || t.card === b))).toBe(false); // still aliased
  });
});

describe('rules simplifications, part 43: "enters with" and "enters tapped" however a permanent enters, and on copies', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const choose = (s: GameState, cards: string[]) => act(s, { type: 'ChooseCards', player: 'P1', cards });
  const reanimate = (s: GameState, target: string) => {
    const spell = put(s, 'P1', 'reanimate', 'hand');
    mana(s, 'P1', { B: 1 });
    return cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)] }).state;
  };
  const rite = (s: GameState, target: string) => {
    const spell = put(s, 'P1', 'rite-of-replication', 'hand');
    mana(s, 'P1', { C: 2, U: 2 });
    const next = settle(cast(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [card(target)] }).state).state;
    return { s: next, token: Object.values(next.cards).find((c) => c.isToken && c.zone === 'battlefield' && c.copy?.copiedName === currentDefinition(next, next.cards[target]!).name)! };
  };
  const castEgo = (s: GameState, x: number) => {
    const ego = put(s, 'P1', 'altered-ego', 'hand');
    mana(s, 'P1', { C: 2 + x, G: 1, U: 1 });
    return { s: cast(s, { type: 'CastSpell', player: 'P1', card: ego, targets: [], x }).state, ego };
  };

  it('Slumbering Trudge put onto the battlefield without being cast: X is 0, so it enters tapped with three stun counters', () => {
    let s = newGame();
    const trudge = put(s, 'P1', 'slumbering-trudge', 'graveyard');
    s = settle(reanimate(s, trudge)).state;
    expect([s.cards[trudge]!.zone, s.cards[trudge]!.tapped, s.cards[trudge]!.namedCounters?.stun]).toEqual(['battlefield', true, 3]);
  });

  it('a token copy of Slumbering Trudge enters tapped with three stun counters too', () => {
    const s0 = newGame();
    const trudge = put(s0, 'P2', 'slumbering-trudge');
    const { token } = rite(s0, trudge);
    expect([token.tapped, token.namedCounters?.stun]).toEqual([true, 3]);
  });

  it('Centaur Vinecrasher returned from the graveyard counts the land cards in all graveyards; a token copy of Luxknight Breacher counts the others you control', () => {
    let s = newGame();
    const vinecrasher = put(s, 'P1', 'centaur-vinecrasher', 'graveyard');
    put(s, 'P1', 'forest', 'graveyard');
    put(s, 'P2', 'mountain', 'graveyard');
    s = settle(reanimate(s, vinecrasher)).state;
    expect([s.cards[vinecrasher]!.zone, s.cards[vinecrasher]!.counters]).toEqual(['battlefield', 2]);
    const breacher = put(s, 'P1', 'luxknight-breacher');
    const { token } = rite(s, breacher);
    // The Breacher and the Vinecrasher.
    expect(token.counters).toBe(2);
  });

  it('Altered Ego cast with X = 1 as a copy of Slumbering Trudge: X is the spell’s X (rule 107.3m), so two stun counters, tapped, and its own +1/+1 counter', () => {
    const s0 = newGame();
    const trudge = put(s0, 'P2', 'slumbering-trudge');
    let { s, ego } = castEgo(s0, 1);
    s = settle(choose(s, [trudge])).state;
    const e = s.cards[ego]!;
    expect([currentDefinition(s, e).name, e.tapped, e.namedCounters?.stun, e.counters]).toEqual(['Slumbering Trudge', true, 2, 1]);
  });

  it('Altered Ego returned by Reanimate as a copy of Slumbering Trudge: X is 0, three stun counters, tapped', () => {
    let s = newGame();
    const ego = put(s, 'P1', 'altered-ego', 'graveyard');
    const trudge = put(s, 'P2', 'slumbering-trudge');
    s = settle(choose(reanimate(s, ego), [trudge])).state;
    const e = s.cards[ego]!;
    expect([e.zone, currentDefinition(s, e).name, e.tapped, e.namedCounters?.stun, e.counters ?? 0]).toEqual(['battlefield', 'Slumbering Trudge', true, 3, 0]);
  });

  it('Altered Ego cast with X = 2 as a copy of Goldvein Hydra gets the hydra’s X counters as well as its own: four', () => {
    const s0 = newGame();
    const hydra = put(s0, 'P2', 'goldvein-hydra', 'battlefield', { counters: 3 });
    let { s, ego } = castEgo(s0, 2);
    s = settle(choose(s, [hydra])).state;
    expect([s.cards[ego]!.zone, currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.counters]).toEqual(['battlefield', 'Goldvein Hydra', 4]);
  });

  it('a copy of a creature that enters tapped enters tapped: Altered Ego copying Tonberry', () => {
    const s0 = newGame();
    const tonberry = put(s0, 'P2', 'tonberry');
    let { s, ego } = castEgo(s0, 0);
    s = settle(choose(s, [tonberry])).state;
    expect([currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.tapped, s.cards[ego]!.namedCounters?.stun]).toEqual(['Tonberry', true, 1]);
  });

  it('a copy of a Saga creature gets its lore counter and chapter I triggers: Altered Ego copying Summon: Choco/Mog', () => {
    const s0 = newGame();
    const saga = put(s0, 'P2', 'summon-choco-mog', 'battlefield', { namedCounters: { lore: 2 } });
    const bear = put(s0, 'P1', 'spirit-token-sos', 'battlefield', { isToken: true });
    let { s, ego } = castEgo(s0, 0);
    s = settle(choose(s, [saga])).state;
    expect([currentDefinition(s, s.cards[ego]!).name, s.cards[ego]!.namedCounters?.lore]).toEqual(['Summon: Choco/Mog', 1]);
    // Chapter I resolved: "other creatures you control get +1/+0 until end of turn".
    expect(powerOf(s, s.cards[bear]!)).toBe(powerOf(s0, s0.cards[bear]!) + 1);
  });

  it('a copy of a creature that enters prepared is prepared, with the copied card’s spell: Altered Ego copying Adventurous Eater', () => {
    const s0 = newGame();
    const eater = put(s0, 'P2', 'adventurous-eater-have-a-bite');
    let { s, ego } = castEgo(s0, 0);
    s = settle(choose(s, [eater])).state;
    expect(s.cards[ego]!.prepared).toBe(true);
    const spell = Object.values(s.cards).find((c) => c.prepareSpellOf?.card === ego)!;
    expect([spell.zone, spell.defId]).toEqual(['exile', 'adventurous-eater-have-a-bite']);
    // You may cast a copy of Have a Bite.
    mana(s, 'P1', { B: 1 });
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P1' });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === spell.id)).toBe(true);
  });
});

describe('rules simplifications, part 44: choices made at the right moment', () => {
  type Option = Extract<GameState['pending'], { kind: 'chooseOption' }>;
  type Choose = Extract<GameState['pending'], { kind: 'chooseCards' }>;
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const stun = (s: GameState, id: string) => s.cards[id]!.namedCounters?.stun ?? 0;
  const untilAsked = (s: GameState) => {
    for (let i = 0; i < 12 && s.stack.length > 0 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };

  it('Tester of the Tangential: the computer pays {X} only with another creature to move the counters onto, then targets its own', () => {
    let s = newGame();
    const tester = put(s, 'P1', 'tester-of-the-tangential', 'battlefield', { counters: 2 });
    put(s, 'P2', 'rank-rat');
    for (const _ of [0, 1]) put(s, 'P1', 'island');
    const ai = basicAi(1);
    let alone = s;
    for (let i = 0; i < 20 && alone.pending.kind !== 'decide'; i++) alone = act(alone, { type: 'PassPriority', player: (alone.pending as { player: string }).player });
    expect(alone.pending.kind).toBe('decide');
    // Only the opponent's Rat could get them: it declines.
    expect(ai(alone, getLegalActions(alone))).toEqual({ type: 'Decide', player: 'P1', accept: false });
    const rat = put(s, 'P1', 'rank-rat');
    for (let i = 0; i < 20 && s.pending.kind !== 'decide'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    for (let i = 0; i < 8 && s.cards[rat]!.counters === undefined; i++) s = act(s, ai(s, getLegalActions(s)));
    expect([s.cards[tester]!.counters ?? 0, s.cards[rat]!.counters]).toEqual([0, 2]);
  });

  it('Aerith Rescue Mission: the stun counter goes on the tapped creature its caster chooses as it resolves', () => {
    let s = newGame();
    const foes = [put(s, 'P2', 'coeurl'), put(s, 'P2', 'coeurl'), put(s, 'P2', 'rank-rat')];
    const spell = put(s, 'P1', 'aerith-rescue-mission', 'hand');
    mana(s, 'P1', { W: 1, C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, mode: 1, targets: foes.map(card) } as Action).state;
    expect(foes.map((id) => s.cards[id]!.tapped)).toEqual([true, true, true]);
    const asked = s.pending as Choose;
    expect([asked.kind, asked.purpose, asked.cards, asked.min, asked.max, asked.counter]).toEqual(['chooseCards', 'addCounters', foes, 1, 1, 'stun']);
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: [foes[0]!, foes[1]!] })).toBeTruthy();
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [foes[1]!] })).state;
    expect(foes.map((id) => stun(s, id))).toEqual([0, 1, 0]);
  });

  it('Aerith Rescue Mission: a target that became illegal can’t get the counter; with one left, it gets it without asking', () => {
    let s = newGame();
    const foes = [put(s, 'P2', 'rank-rat'), put(s, 'P2', 'coeurl')];
    const spell = put(s, 'P1', 'aerith-rescue-mission', 'hand');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { W: 1, R: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, mode: 1, targets: [...foes.map(card), { kind: 'none' }] } as Action);
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [card(foes[0]!)] })).state;
    expect(s.cards[foes[0]!]!.zone).toBe('graveyard');
    expect(s.pending.kind).toBe('priority');
    expect([s.cards[foes[1]!]!.tapped, stun(s, foes[1]!)]).toEqual([true, 1]);
  });

  it('the computer puts Aerith’s stun counter on the opponent’s best creature', () => {
    let s = newGame();
    const mine = put(s, 'P1', 'coeurl');
    const small = put(s, 'P2', 'rank-rat');
    const big = put(s, 'P2', 'coeurl');
    const spell = put(s, 'P1', 'aerith-rescue-mission', 'hand');
    mana(s, 'P1', { W: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, mode: 1, targets: [card(mine), card(small), card(big)] } as Action);
    s = untilAsked(s);
    expect((s.pending as Choose).purpose).toBe('addCounters');
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'ChooseCards', player: 'P1', cards: [big] });
  });

  /** P1 and P3 each control a Darkness Crystal; P2's creatures are one damage from dying and P1 casts Poison the Waters. */
  function crystals(victims = 1) {
    let s = newGame(3);
    const ours = put(s, 'P1', 'the-darkness-crystal');
    const theirs = put(s, 'P3', 'the-darkness-crystal');
    const dying = Array.from({ length: victims }, () => put(s, 'P2', 'coeurl'));
    for (const id of dying) s.cards[id]!.damage = toughnessOf(s, s.cards[id]!) - 1;
    const wipe = put(s, 'P1', 'poison-the-waters', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: wipe, mode: 0 } as Action));
    return { s, ours, theirs, dying };
  }

  it('The Darkness Crystal, two of them: the dying creature’s controller chooses which exiles it, and that one’s controller gains 2', () => {
    let { s, ours, theirs, dying } = crystals();
    const asked = s.pending as Option;
    expect([asked.kind, asked.player, asked.card, asked.options, asked.darkness?.crystals]).toEqual(['chooseOption', 'P2', dying[0], ['The Darkness Crystal (P1)', 'The Darkness Crystal (P3)'], [ours, theirs]]);
    // Nothing has happened yet: the creature is still on the battlefield.
    expect(s.cards[dying[0]!]!.zone).toBe('battlefield');
    expect(rejected(s, { type: 'ChooseOption', player: 'P1', option: 'The Darkness Crystal (P1)' })).toBeTruthy();
    // The other players see the question, never the held action.
    const update = playerUpdate(s, 'P1', new AliasBook((() => { let n = 0; return () => `a${n++}`; })()));
    expect(JSON.stringify(update)).not.toContain('replayAfterChoice');
    expect(update.view.pending.kind).toBe('chooseOption');
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P2', option: 'The Darkness Crystal (P3)' }));
    expect([s.cards[dying[0]!]!.zone, s.cards[dying[0]!]!.exiledWith?.source]).toEqual(['exile', theirs]);
    expect([s.players.P1!.life, s.players.P3!.life]).toEqual([20, 22]);
    expect([s.replayAfterChoice, s.darknessChoices]).toEqual([undefined, undefined]);
  });

  it('The Darkness Crystal, two of them: each creature dying at once gets its own choice', () => {
    let { s, ours, theirs, dying } = crystals(2);
    expect((s.pending as Option).card).toBe(dying[0]);
    s = act(s, { type: 'ChooseOption', player: 'P2', option: 'The Darkness Crystal (P1)' });
    expect((s.pending as Option).card).toBe(dying[1]);
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P2', option: 'The Darkness Crystal (P3)' }));
    expect(dying.map((id) => s.cards[id]!.exiledWith?.source)).toEqual([ours, theirs]);
    expect([s.players.P1!.life, s.players.P3!.life]).toEqual([22, 22]);
  });

  it('The Darkness Crystal, two of them: the computer gives the 2 life to the opponent with the most', () => {
    let { s, theirs } = crystals();
    s.players.P1!.life = 6;
    s.players.P3!.life = 30;
    const choice = basicAi(1)(s, getLegalActions(s));
    expect(choice).toEqual({ type: 'ChooseOption', player: 'P2', option: 'The Darkness Crystal (P3)' });
    s = untilAsked(act(s, choice));
    expect(s.players.P3!.life).toBe(32);
    expect(Object.values(s.cards).some((c) => c.exiledWith?.source === theirs)).toBe(true);
  });
});

describe('rules simplifications, part 45: which "exile it instead" applies, a Darkness Crystal or another', () => {
  type Option = Extract<GameState['pending'], { kind: 'chooseOption' }>;
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const untilAsked = (s: GameState) => {
    for (let i = 0; i < 12 && s.stack.length > 0 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };
  /** P1 controls a Darkness Crystal; P2's Coeurl (with `extra`) is one damage from dying and P1 casts Poison the Waters. */
  function dying(extra: Parameters<typeof put>[4] = {}, before?: (s: GameState) => void, players = 2) {
    let s = newGame(players);
    const crystal = put(s, 'P1', 'the-darkness-crystal');
    const victim = put(s, 'P2', 'coeurl', 'battlefield', extra);
    before?.(s);
    s.cards[victim]!.damage = toughnessOf(s, s.cards[victim]!) - 1;
    const wipe = put(s, 'P1', 'poison-the-waters', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: wipe, mode: 0 } as Action));
    return { s, crystal, victim };
  }

  it('a finality counter and an opponent’s Darkness Crystal: the creature’s controller chooses; the counter exiles it with no life gained', () => {
    let { s, crystal, victim } = dying({ namedCounters: { finality: 1 } });
    const asked = s.pending as Option;
    expect([asked.kind, asked.player, asked.card, asked.options, asked.darkness?.crystals]).toEqual(['chooseOption', 'P2', victim, ['Its finality counter: exile it', 'The Darkness Crystal (P1)'], [null, crystal]]);
    expect(s.cards[victim]!.zone).toBe('battlefield');
    const played = actWithEvents(s, { type: 'ChooseOption', player: 'P2', option: 'Its finality counter: exile it' });
    s = untilAsked(played.state);
    expect([s.cards[victim]!.zone, s.cards[victim]!.exiledWith, s.players.P1!.life]).toEqual(['exile', undefined, 20]);
    // It didn't die: no "dies" event.
    expect(played.events.some((e) => e.type === 'CreatureDied')).toBe(false);
    expect(s.darknessChoices).toBeUndefined();
  });

  it('choosing the Crystal instead: exiled with it, and its controller gains 2', () => {
    let { s, crystal, victim } = dying({ namedCounters: { finality: 1 } });
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P2', option: 'The Darkness Crystal (P1)' }));
    expect([s.cards[victim]!.zone, s.cards[victim]!.exiledWith?.source, s.players.P1!.life]).toEqual(['exile', crystal, 22]);
  });

  it('the computer picks the plain exile over the Crystal', () => {
    const { s } = dying({ namedCounters: { finality: 1 } });
    expect(basicAi(1)(s, getLegalActions(s))).toEqual({ type: 'ChooseOption', player: 'P2', option: 'Its finality counter: exile it' });
  });

  it('unearth, Hades, and Garruk, Veiled Butcher are offered too, by name', () => {
    expect((dying({ unearthed: true }).s.pending as Option).options).toEqual(['Unearth: exile it', 'The Darkness Crystal (P1)']);
    const hades = dying({}, (s) => { put(s, 'P2', 'emet-selch-unsundered-hades-sorcerer-of-eld', 'battlefield', { transformed: true }); });
    expect((hades.s.pending as Option).options).toEqual(['Hades, Sorcerer of Eld: exile it', 'The Darkness Crystal (P1)']);
    const garruk = dying({}, (s) => { put(s, 'P3', 'garruk-veiled-butcher', 'battlefield', { namedCounters: { loyalty: 5 } }); }, 3);
    expect((garruk.s.pending as Option).options).toEqual(['Garruk, Veiled Butcher: exile it', 'The Darkness Crystal (P1)']);
    let s = garruk.s;
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P2', option: 'Garruk, Veiled Butcher: exile it' }));
    expect([s.cards[garruk.victim]!.zone, s.players.P1!.life]).toEqual(['exile', 20]);
  });

  it('a spell’s "if it would die this turn, exile it instead" is offered by the spell’s name', () => {
    let s = newGame();
    put(s, 'P2', 'the-darkness-crystal');
    const victim = put(s, 'P1', 'rank-rat');
    const burn = put(s, 'P1', 'essence-burn', 'hand');
    mana(s, 'P1', { R: 2, C: 4 });
    s = untilAsked(act(s, { type: 'CastSpell', player: 'P1', card: burn, targets: [card(victim)] }));
    expect(s.pending.kind).toBe('chooseOption');
    expect((s.pending as Option).options).toEqual(['Essence Burn: exile it', 'The Darkness Crystal (P2)']);
    s = untilAsked(act(s, { type: 'ChooseOption', player: 'P1', option: 'Essence Burn: exile it' }));
    expect([s.cards[victim]!.zone, s.players.P2!.life]).toEqual(['exile', 20]);
  });

  it('only one "exile it instead", or several that are all plain: nothing to choose', () => {
    // Hades and a finality counter both just exile it.
    let s = newGame();
    put(s, 'P2', 'emet-selch-unsundered-hades-sorcerer-of-eld', 'battlefield', { transformed: true });
    const victim = put(s, 'P2', 'coeurl', 'battlefield', { namedCounters: { finality: 1 } });
    s.cards[victim]!.damage = toughnessOf(s, s.cards[victim]!) - 1;
    const wipe = put(s, 'P1', 'poison-the-waters', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: wipe, mode: 0 } as Action).state;
    expect([s.pending.kind, s.cards[victim]!.zone]).toEqual(['priority', 'exile']);
  });

  it('Hades: cards milled into exile aren’t counted as put into a graveyard from a library', () => {
    let s = newGame();
    put(s, 'P1', 'emet-selch-unsundered-hades-sorcerer-of-eld', 'battlefield', { transformed: true });
    const top = s.players.P1!.library.slice(0, 3);
    const freeze = put(s, 'P1', 'brain-freeze', 'hand');
    mana(s, 'P1', { U: 1, C: 1 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: freeze, targets: [{ kind: 'player', player: 'P1' }] }).state;
    expect(top.map((id) => s.cards[id]!.zone)).toEqual(['exile', 'exile', 'exile']);
    expect(s.players.P1!.libraryToGraveyard).toBeUndefined();
  });
});

describe('rules simplifications, part 46: triggers with the right timing', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const pass = (s: GameState) => act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
  const aimAt = (id: string) => ({ targets: (o: { kind: string; card?: string }[][]) => o.find((t) => t[0]?.card === id) ?? o[0]! }) as never;

  it('Stensian Sanguinist: "deals combat damage to a player this combat" ends with that combat phase', () => {
    let s = newGame();
    const sang = put(s, 'P1', 'stensian-sanguinist-exsanguinate');
    const first = put(s, 'P1', 'rank-rat');
    const later = put(s, 'P1', 'coeurl');
    const foe = put(s, 'P2', 'coeurl');
    s.extraCombats = 1;
    // First combat: the Rat attacks; the Coeurl that stays home gets deathtouch and the "this combat" trigger.
    s = fight(s, [{ attacker: first, defender: 'P2' }], {}, aimAt(later)).state;
    expect(s.delayedTriggers?.some((d) => d.thisCombat && d.subject === later)).toBe(true);
    expect(s.cards[sang]!.prepared).toBeFalsy();
    // Second combat: that Coeurl connects, but it's another combat (this one's trigger targets P2's creature).
    s = fight(s, [{ attacker: later, defender: 'P2' }], {}, aimAt(foe)).state;
    expect(s.players.P2!.life).toBeLessThan(19);
    expect(s.cards[sang]!.prepared).toBeFalsy();
    s = goTo(s, 'main2');
    expect(s.delayedTriggers?.some((d) => d.thisCombat) ?? false).toBe(false);
  });

  it('Choreographed Sparks: a token copy made during the end step keeps haste and is sacrificed at the next end step', () => {
    let s = newGame();
    s = goTo(s, 'end');
    const flier = put(s, 'P1', 'illvoi-galeblade', 'hand');
    const sparks = put(s, 'P1', 'choreographed-sparks', 'hand');
    mana(s, 'P1', { U: 1, R: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: flier, targets: [] });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: sparks, modes: [1], targets: [card(flier)] } as Action)).state;
    const token = Object.values(s.cards).find((c) => c.isToken && c.zone === 'battlefield' && c.defId === 'illvoi-galeblade')!;
    expect(token).toBeDefined();
    // Into the opponent's turn: still there, still hasty (not "until end of turn").
    s = goTo(s, 'main1');
    expect(s.activePlayer).toBe('P2');
    expect([s.cards[token.id]!.zone, hasKeyword(s, s.cards[token.id]!, 'Haste')]).toEqual(['battlefield', true]);
    // "At the beginning of the end step": the next one, P2's.
    s = settle(goTo(s, 'end')).state;
    expect(s.cards[token.id]?.zone ?? 'gone').not.toBe('battlefield');
  });

  it('Animate Dead enters attached to the creature card in the graveyard; its trigger returns it', () => {
    let s = newGame();
    const dead = put(s, 'P2', 'killian-ink-duelist', 'graveyard');
    const animate = put(s, 'P1', 'animate-dead', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: animate, targets: [card(dead)] });
    for (let i = 0; i < 4 && s.stack.some((x) => x.kind === 'spell'); i++) s = pass(s);
    // The Aura is on the battlefield, enchanting the card in the graveyard; "when this Aura enters" waits on the stack.
    expect([s.cards[animate]!.zone, s.cards[animate]!.attachedTo, s.cards[dead]!.zone]).toEqual(['battlefield', dead, 'graveyard']);
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: animate });
    s = settle(s).state;
    expect([s.cards[dead]!.zone, s.cards[dead]!.controller, s.cards[animate]!.attachedTo, powerOf(s, s.cards[dead]!)]).toEqual(['battlefield', 'P1', dead, 1]);
    // It enchants only that creature now: when it dies, the Aura goes too (not "enchant creature card in a graveyard").
    s.cards[dead]!.damage = 99;
    s = settle(pass(s)).state;
    expect([s.cards[dead]!.zone, s.cards[animate]!.zone]).toEqual(['graveyard', 'graveyard']);
  });

  it('Animate Dead: exiling the card in response to its trigger leaves nothing to return, and the Aura goes to the graveyard', () => {
    let s = newGame();
    const dead = put(s, 'P2', 'killian-ink-duelist', 'graveyard');
    const pot = put(s, 'P2', 'magic-pot', 'battlefield', { summoningSick: false });
    const animate = put(s, 'P1', 'animate-dead', 'hand');
    mana(s, 'P1', { B: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: animate, targets: [card(dead)] });
    for (let i = 0; i < 4 && s.stack.some((x) => x.kind === 'spell'); i++) s = pass(s);
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: animate });
    s = pass(s);
    expect(s.pending).toMatchObject({ kind: 'priority', player: 'P2' });
    mana(s, 'P2', { C: 2 });
    const exile = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === pot && JSON.stringify(a.targets) === JSON.stringify([card(dead)]))!;
    expect(exile).toBeDefined();
    s = settle(act(s, exile)).state;
    expect([s.cards[dead]!.zone, s.cards[animate]!.zone]).toEqual(['exile', 'graveyard']);
    expect(Object.values(s.cards).some((c) => c.zone === 'battlefield' && c.controller === 'P1' && c.defId === 'killian-ink-duelist')).toBe(false);
  });
});

describe('rules simplifications, part 47: Gilgamesh’s Samurai, annihilator and spells that can’t be copied', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });
  const pass = (s: GameState) => act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
  const passUntilChoice = (s: GameState) => {
    for (let i = 0; i < 6 && s.pending.kind === 'priority' && s.stack.length; i++) s = pass(s);
    return s;
  };

  it('Gilgamesh: "you may attach one of them to a Samurai you control" is a reflexive trigger, and any Samurai you control can get it', () => {
    let s = newGame();
    const gear = [put(s, 'P1', 'colossus-hammer', 'library'), put(s, 'P1', 'excalibur-ii', 'library')];
    const auron = put(s, 'P1', 'auron-venerated-guardian');
    const theirs = put(s, 'P2', 'auron-venerated-guardian');
    const gilgamesh = put(s, 'P1', 'gilgamesh-master-at-arms', 'hand');
    mana(s, 'P1', { R: 2, C: 4 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: gilgamesh })).state;
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: gear });
    // Both Equipment are on the battlefield; "when you put one or more Equipment onto the battlefield this way" waits on the stack.
    expect(gear.map((id) => s.cards[id]!.zone)).toEqual(['battlefield', 'battlefield']);
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: gilgamesh });
    expect(gear.map((id) => s.cards[id]!.attachedTo ?? null)).toEqual([null, null]);
    s = passUntilChoice(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'attachOneOf', min: 0, max: 1 });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [gear[1]!] });
    // Two Samurai of P1's to choose from (not P2's).
    expect(s.pending.kind === 'chooseCards' && [s.pending.purpose, [...s.pending.cards].sort()]).toEqual(['auraHost', [auron, gilgamesh].sort()]);
    expect(s.pending.kind === 'chooseCards' && s.pending.cards).not.toContain(theirs);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [auron] });
    expect([s.cards[gear[1]!]!.attachedTo, s.cards[gear[0]!]!.attachedTo ?? null]).toEqual([auron, null]);
  });

  it('Gilgamesh: an Equipment that left the battlefield before the trigger resolves isn’t one of them', () => {
    let s = newGame();
    const gear = [put(s, 'P1', 'colossus-hammer', 'library'), put(s, 'P1', 'excalibur-ii', 'library')];
    const gilgamesh = put(s, 'P1', 'gilgamesh-master-at-arms', 'hand');
    mana(s, 'P1', { R: 2, C: 4 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: gilgamesh })).state;
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: gear });
    // In response, the Hammer is bounced and put back: a new object.
    s.players.P1!.battlefield = s.players.P1!.battlefield.filter((id) => id !== gear[0]);
    s.players.P1!.hand.push(gear[0]!);
    Object.assign(s.cards[gear[0]!]!, { zone: 'hand', zoneChanges: (s.cards[gear[0]!]!.zoneChanges ?? 0) + 1 });
    s = passUntilChoice(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'attachOneOf', cards: [gear[1]] });
    // Gilgamesh is the only Samurai: the chosen Equipment goes onto him.
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [gear[1]!] });
    expect(s.cards[gear[1]!]!.attachedTo).toBe(gilgamesh);
  });

  it('Eldrazi Conscription: annihilator 2 is the enchanted creature’s own attack trigger', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    const aura = put(s, 'P1', 'eldrazi-conscription', 'battlefield', { attachedTo: rat });
    put(s, 'P2', 'plains');
    put(s, 'P2', 'plains');
    put(s, 'P2', 'plains');
    expect(currentDefinition(s, s.cards[rat]!).triggers?.filter((t) => t.when === 'Attacks')).toHaveLength(1);
    expect(currentDefinition(s, s.cards[aura]!).triggers ?? []).toEqual([]);
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] });
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: rat });
    s = passUntilChoice(s);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'sacrifice', min: 2, max: 2 });
  });

  it('a creature that loses all abilities after it was enchanted has no annihilator', () => {
    let s = newGame();
    const rat = put(s, 'P1', 'rank-rat');
    put(s, 'P1', 'eldrazi-conscription', 'battlefield', { attachedTo: rat });
    const lands = [put(s, 'P2', 'plains'), put(s, 'P2', 'plains')];
    Object.assign(s.cards[rat]!, { lostAbilities: true, lostAbilitiesTimestamp: 1e9 });
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: rat, defender: 'P2' }] });
    expect(s.stack).toEqual([]);
    expect(lands.map((id) => s.cards[id]!.zone)).toEqual(['battlefield', 'battlefield']);
    // The +10/+10 isn't an ability of the creature: it still applies.
    expect(powerOf(s, s.cards[rat]!)).toBe(11);
  });

  it('Choreographed Sparks can’t be copied by storm (Prismari): its storm trigger makes no copy', () => {
    let s = newGame();
    put(s, 'P1', 'prismari-the-inspiration');
    const first = put(s, 'P1', 'lightning-bolt', 'hand');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    const sparks = put(s, 'P1', 'choreographed-sparks', 'hand');
    const P2 = { kind: 'player' as const, player: 'P2' };
    mana(s, 'P1', { R: 4 });
    // The first Bolt (storm 0): 3 damage.
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: first, targets: [P2] })).state;
    expect(s.players.P2!.life).toBe(17);
    // The second Bolt (storm 1), and Sparks copying it in response (storm 2, but Sparks can't be copied).
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] });
    s = act(s, { type: 'CastSpell', player: 'P1', card: sparks, modes: [0], targets: [card(bolt)] } as Action);
    expect(s.stack.some((x) => x.kind === 'ability' && x.subject === sparks)).toBe(true);
    s = settle(s).state;
    expect(Object.values(s.cards).filter((c) => c.spellCopy && c.defId === 'choreographed-sparks')).toEqual([]);
    // The second Bolt, its storm copy and Sparks' one copy of it: 9 more (two Sparks copies would have made it 15).
    expect(s.players.P2!.life).toBe(8);
  });
});

describe('rules simplifications, part 48: casualty paid as you cast, and miracle as the card’s own trigger', () => {
  type Cast = Extract<Action, { type: 'CastSpell' }>;
  const P2 = { kind: 'player' as const, player: 'P2' };
  const boltCasts = (s: GameState, bolt: string) => getLegalActions(s).filter((a): a is Cast => a.type === 'CastSpell' && a.card === bolt);
  const passUntil = (s: GameState, done: (s: GameState) => boolean) => {
    for (let i = 0; i < 100 && !done(s); i++) {
      const p = s.pending;
      if (p.kind === 'priority') s = act(s, { type: 'PassPriority', player: p.player });
      else if (p.kind === 'declareAttackers') s = act(s, { type: 'DeclareAttackers', player: p.player, attacks: [] });
      else if (p.kind === 'declareBlockers') s = act(s, { type: 'DeclareBlockers', player: p.player, blocks: [] });
      else if (p.kind === 'decide') s = act(s, { type: 'Decide', player: p.player, accept: false });
      else throw new Error(`stuck on ${p.kind}`);
    }
    return s;
  };

  it('casualty: the creature is sacrificed as the spell is cast, and the spell’s own trigger copies it', () => {
    let s = newGame();
    put(s, 'P1', 'silverquill-the-disputant');
    const rat = put(s, 'P1', 'rank-rat');
    const kobolds = put(s, 'P1', 'kobolds-of-kher-keep-token');
    const theirs = put(s, 'P2', 'rank-rat');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1 });
    // Any creature you control with power 1 or greater (not the 0/1 Kobolds, not P2's Rat).
    const pool = boltCasts(s, bolt)[0]!.casualtyPool!;
    expect(pool).toContain(rat);
    expect(pool).not.toContain(kobolds);
    expect(pool).not.toContain(theirs);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2], casualty: kobolds })).toMatch(/casualty 1/);
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2], casualty: rat });
    // Paid as part of casting: gone before anyone gets priority; the copy trigger is the Bolt's own, above it.
    expect(s.cards[rat]!.zone).toBe('graveyard');
    expect(s.stack.map((x) => [x.kind, x.kind === 'ability' ? x.source : x.card])).toEqual([['spell', bolt], ['ability', bolt]]);
    s = settle(s).state;
    expect(s.players.P2!.life).toBe(14);
  });

  it('casualty: without a sacrifice, there is no trigger and no copy', () => {
    let s = newGame();
    put(s, 'P1', 'silverquill-the-disputant');
    const rat = put(s, 'P1', 'rank-rat');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [P2] });
    expect(s.stack.map((x) => x.kind)).toEqual(['spell']);
    s = settle(s).state;
    expect([s.cards[rat]!.zone, s.players.P2!.life]).toEqual(['battlefield', 17]);
  });

  it('casualty: the computer sacrifices a small token for a copy, not Silverquill', () => {
    let s = newGame();
    put(s, 'P1', 'silverquill-the-disputant');
    const token = put(s, 'P1', 'rank-rat', 'battlefield', { isToken: true });
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1 });
    const ai = basicAi(1);
    let chose: Cast | undefined;
    for (let i = 0; i < 6 && !chose; i++) {
      const a = ai(s, getLegalActions(s));
      if (a.type === 'CastSpell' && a.card === bolt) chose = a;
      else s = act(s, a);
    }
    expect(chose?.casualty).toBe(token);
    expect(applyAction(s, chose!).ok).toBe(true);
  });

  it('casualty online: the pool is aliased, and a chosen alias maps back', () => {
    let s = newGame();
    put(s, 'P1', 'silverquill-the-disputant');
    const rat = put(s, 'P1', 'rank-rat');
    s = goTo(s, 'main1');
    put(s, 'P1', 'lightning-bolt', 'hand');
    mana(s, 'P1', { R: 1 });
    let n = 0;
    const book = new AliasBook(() => `alias${n++}`);
    const listed = playerUpdate(s, 'P1', book).legal.find((a): a is Cast => a.type === 'CastSpell' && !!a.casualtyPool)!;
    expect(listed.casualtyPool!.includes(rat)).toBe(false);
    const ratAlias = listed.casualtyPool!.find((id) => book.real(id) === rat)!;
    const chosen = resolveAction({ ...listed, casualty: ratAlias }, book) as Cast;
    expect(chosen.casualty).toBe(rat);
    const r = applyAction(s, chosen);
    expect(r.ok && r.state.cards[rat]!.zone).toBe('graveyard');
  });

  it('miracle: the player chooses to reveal the first card drawn; its own trigger then lets them cast it for {2}', () => {
    let s = newGame();
    put(s, 'P2', 'lorehold-the-historian');
    const bolt = put(s, 'P2', 'lightning-bolt', 'library');
    s = passUntil(s, (x) => x.pending.kind === 'chooseOption');
    // Asked before the action that draws it (leaving the upkeep), which is applied again with the answer.
    expect([s.activePlayer, s.step]).toEqual(['P2', 'upkeep']);
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P2', card: bolt, miracle: { cost: '{2}' } });
    // The other player sees neither the card nor the question's options.
    let n = 0;
    const seen = playerUpdate(s, 'P1', new AliasBook(() => `a${n++}`)).state.pending as { options: string[]; miracle?: unknown };
    expect([seen.options, seen.miracle]).toEqual([[], undefined]);
    s = act(s, { type: 'ChooseOption', player: 'P2', option: (s.pending as { options: string[] }).options[0]! });
    expect(s.step).toBe('draw');
    // Revealed; the trigger's source is the card itself, in hand.
    expect(s.cards[bolt]!.revealedInHand).toBe(true);
    expect(s.stack.at(-1)).toMatchObject({ kind: 'ability', source: bolt, sourceZone: 'hand', subject: bolt });
    s = passUntil(s, (x) => x.pending.kind === 'decide');
    s = act(s, { type: 'Decide', player: 'P2', accept: true });
    expect(s.cards[bolt]!.castPermission?.manaCost).toBe('{2}');
    mana(s, 'P2', { C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P2', card: bolt, targets: [{ kind: 'player', player: 'P1' }] }).state;
    expect(s.players.P1!.life).toBe(17);
  });

  it('miracle: a card not revealed as it’s drawn has no trigger and stays hidden', () => {
    let s = newGame();
    put(s, 'P2', 'lorehold-the-historian');
    const bolt = put(s, 'P2', 'lightning-bolt', 'library');
    s = passUntil(s, (x) => x.pending.kind === 'chooseOption');
    s = act(s, { type: 'ChooseOption', player: 'P2', option: (s.pending as { options: string[] }).options[1]! });
    expect([s.step, s.cards[bolt]!.zone, s.cards[bolt]!.revealedInHand ?? false, s.stack.length]).toEqual(['draw', 'hand', false, 0]);
    s = settle(s).state;
    expect(s.cards[bolt]!.castPermission).toBeUndefined();
  });

  it('miracle: only the first card drawn in a turn', () => {
    let s = newGame();
    put(s, 'P1', 'lorehold-the-historian');
    const rat = put(s, 'P1', 'rank-rat');
    const big = put(s, 'P1', 'splatter-technique', 'library');
    s = goTo(s, 'main1');
    s.players.P1!.cardsDrawnThisTurn = 1;
    const ores = put(s, 'P1', 'oracles-restoration', 'hand');
    mana(s, 'P1', { G: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: ores, targets: [{ kind: 'card', card: rat }] });
    s = passUntil(s, (x) => x.cards[big]!.zone === 'hand');
    expect([s.pending.kind, s.stack.length, s.cards[big]!.revealedInHand ?? false]).toEqual(['priority', 0, false]);
  });
});

describe('rules simplifications, part 49: Library of Leng’s replacement and Deflecting Palm’s sources', () => {
  const pass = (s: GameState) => act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
  const answerLeng = (s: GameState, top: boolean): Action => ({ type: 'ChooseOption', player: (s.pending as { player: string }).player, option: top ? 'On top of your library' : 'Into your graveyard' });

  it('Library of Leng: asked as an effect discards each card; put on top, the cards never reach the graveyard and are still discarded', () => {
    let s = newGame();
    put(s, 'P1', 'library-of-leng');
    s = goTo(s, 'main1');
    s.players.P1!.hand = [];
    const looting = put(s, 'P1', 'faithless-looting', 'hand');
    const [a, b] = s.players.P1!.library.slice(0, 2) as [string, string];
    mana(s, 'P1', { R: 1 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: looting, targets: [] })));
    // "Then discard two cards": the two drawn.
    if (s.pending.kind === 'chooseCards') s = act(s, { type: 'ChooseCards', player: 'P1', cards: [a, b] });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: a, leng: {}, options: ['Into your graveyard', 'On top of your library'] });
    s = act(s, answerLeng(s, true));
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: b, leng: {} });
    const done = actWithEvents(s, answerLeng(s, true));
    s = done.state;
    // Both are discarded (the discard triggers see them), and neither moves to the graveyard on the way.
    expect(done.events.filter((e) => e.type === 'Discarded').map((e) => (e as { card: string }).card)).toEqual([a, b]);
    expect(done.events.some((e) => e.type === 'CardMoved' && (e.card === a || e.card === b) && e.to === 'graveyard')).toBe(false);
    // Both went on top at once: P1 arranges them (rule 401.4). The first chosen goes under the other.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'topOrder' });
    expect([...(s.pending as { cards: string[] }).cards].sort()).toEqual([a, b].sort());
    const r = actWithEvents(s, { type: 'ChooseCards', player: 'P1', cards: [a] });
    s = r.state;
    expect(s.players.P1!.library.slice(0, 2)).toEqual([b, a]);
    expect(s.players.P1!.graveyard).toEqual([looting]);
    expect(s.players.P1!.discardedThisTurn).toMatchObject({ count: 2 });
    expect(s.lengChoices).toBeUndefined();
  });

  it('Library of Leng: each discarded card is its own choice, and one put into the graveyard goes there', () => {
    let s = newGame();
    put(s, 'P1', 'library-of-leng');
    s = goTo(s, 'main1');
    s.players.P1!.hand = [];
    const looting = put(s, 'P1', 'faithless-looting', 'hand');
    const [a, b] = s.players.P1!.library.slice(0, 2) as [string, string];
    const below = s.players.P1!.library[2];
    mana(s, 'P1', { R: 1 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: looting, targets: [] })));
    if (s.pending.kind === 'chooseCards') s = act(s, { type: 'ChooseCards', player: 'P1', cards: [a, b] });
    s = act(s, answerLeng(s, false));
    s = act(s, answerLeng(s, true));
    // Only one card went on top: nothing to arrange.
    expect(s.pending).toMatchObject({ kind: 'priority' });
    expect([s.cards[a]!.zone, s.players.P1!.library[0], s.players.P1!.library[1]]).toEqual(['graveyard', b, below]);
  });

  it('Library of Leng: a discard paid as a cost isn’t replaced (an activated ability’s cost and an additional cost)', () => {
    let s = newGame();
    put(s, 'P1', 'library-of-leng');
    const golem = put(s, 'P1', 'mindless-automaton', 'battlefield', { counters: 2 });
    s = goTo(s, 'main1');
    const fodder = put(s, 'P1', 'giant-growth', 'hand');
    const fodder2 = put(s, 'P1', 'lightning-bolt', 'hand');
    const score = put(s, 'P1', 'big-score', 'hand');
    mana(s, 'P1', { R: 1, C: 4 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: golem, ability: 0, costCards: [fodder] });
    expect([s.cards[fodder]!.zone, s.pending.kind]).toEqual(['graveyard', 'priority']);
    s = settle(s).state;
    s = act(s, { type: 'CastSpell', player: 'P1', card: score, targets: [], costCards: [fodder2] });
    expect([s.cards[fodder2]!.zone, s.pending.kind]).toEqual(['graveyard', 'priority']);
  });

  it('Library of Leng: the computer keeps a big spell on top, and the other players never learn which card it was', () => {
    let s = newGame();
    put(s, 'P1', 'library-of-leng');
    s = goTo(s, 'main1');
    s.players.P1!.hand = [];
    const big = put(s, 'P1', 'eldrazi-conscription', 'hand');
    const smallpox = put(s, 'P1', 'smallpox', 'hand');
    mana(s, 'P1', { B: 2 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: smallpox, targets: [] })));
    for (let i = 0; i < 8 && s.pending.kind === 'chooseCards'; i++) {
      const p = s.pending as { player: string; cards: string[]; min: number };
      s = act(s, { type: 'ChooseCards', player: p.player, cards: p.cards.slice(0, p.min) });
    }
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: big, leng: {} });
    const answer = basicAi(1)(s, getLegalActions(s));
    expect(answer).toEqual(answerLeng(s, true));
    const r = actWithEvents(s, answer);
    s = r.state;
    expect(s.players.P1!.library[0]).toBe(big);
    // Discarded, but put into a hidden zone: P2 sees the discard, not the card.
    expect(visibleCards(s, 'P2').has(big)).toBe(false);
    let n = 0;
    const update = playerUpdate(s, 'P2', new AliasBook(() => `a${n++}`), r.events);
    expect(update.events.some((e) => e.type === 'Discarded' && e.player === 'P1')).toBe(true);
    expect(JSON.stringify(update)).not.toContain('eldrazi-conscription');
  });

  it('Deflecting Palm: the source can be a card in a graveyard (a dies trigger’s damage), dealt back to its last controller', () => {
    let s = newGame();
    const juri = put(s, 'P2', 'juri-master-of-the-revue', 'battlefield', { counters: 2 });
    const palm = put(s, 'P1', 'deflecting-palm', 'hand');
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 2, W: 1 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: bolt, targets: [{ kind: 'card', card: juri }] })));
    // Juri dies; its trigger targets P1.
    expect(s.cards[juri]!.zone).toBe('graveyard');
    if (s.pending.kind === 'chooseTargets') s = act(s, { type: 'ChooseTargets', player: 'P2', targets: [{ kind: 'player', player: 'P1' }] });
    expect(s.stack.map((x) => (x.kind === 'ability' ? x.source : x.card))).toEqual([juri]);
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: palm, targets: [] })));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'damageSource' });
    expect((s.pending as { cards: string[] }).cards).toContain(juri);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [juri] })).state;
    // Juri's 3 damage (its last known power) is prevented and dealt to P2, who controlled it.
    expect([s.players.P1!.life, s.players.P2!.life]).toEqual([20, 17]);
  });
});

describe('rules simplifications, part 50: Choreographed Sparks’ copy and the computer foretelling', () => {
  const card = (id: string) => ({ kind: 'card' as const, card: id });

  it('Choreographed Sparks: haste and the end-step sacrifice aren’t copiable, so a copy of the token has neither', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    const flier = put(s, 'P1', 'illvoi-galeblade', 'hand');
    const sparks = put(s, 'P1', 'choreographed-sparks', 'hand');
    const rite = put(s, 'P1', 'rite-of-replication', 'hand');
    mana(s, 'P1', { U: 3, R: 2, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: flier, targets: [] });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: sparks, modes: [1], targets: [card(flier)] } as Action)).state;
    const token = Object.values(s.cards).find((c) => c.isToken && c.zone === 'battlefield' && c.defId === 'illvoi-galeblade')!;
    expect(hasKeyword(s, token, 'Haste')).toBe(true);
    // Its copiable values are the creature spell's (rule 707.10): no haste, no end-step trigger.
    expect(currentDefinition(s, token).keywords ?? []).not.toContain('Haste');
    expect(currentDefinition(s, token).triggers?.some((t) => t.when === 'EndStep') ?? false).toBe(false);
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: rite, targets: [card(token.id)] })).state;
    const copy = Object.values(s.cards).find((c) => c.isToken && c.zone === 'battlefield' && c.defId === 'illvoi-galeblade' && c.id !== token.id)!;
    expect(copy).toBeDefined();
    expect(hasKeyword(s, copy, 'Haste')).toBe(false);
    // At the end step only the Sparks token is sacrificed.
    s = settle(goTo(s, 'end')).state;
    expect([s.cards[token.id]?.zone ?? 'gone', s.cards[copy.id]!.zone]).toEqual([expect.not.stringMatching(/^battlefield$/), 'battlefield']);
  });

  it('the computer foretells a card in its second main phase when it has nothing better to do, then casts it from exile', () => {
    let s = newGame();
    s.players.P1!.hand = [];
    for (let i = 0; i < 5; i++) put(s, 'P1', 'forest');
    put(s, 'P1', 'rank-rat');
    const blessing = put(s, 'P1', 'lifestreams-blessing', 'hand');
    s = goTo(s, 'main2');
    const ai = basicAi(1);
    for (let i = 0; i < 6 && s.pending.kind === 'priority' && s.step === 'main2'; i++) {
      const a = ai(s, getLegalActions(s));
      if (a.type === 'PassPriority') break;
      s = act(s, a);
    }
    expect([s.cards[blessing]!.zone, s.cards[blessing]!.foretoldTurn]).toEqual(['exile', s.turnNumber]);
    // A later turn of P1's: it casts it from exile for {4}{G}, gaining twice X life (X = the Rat's power, 1).
    s = goTo(goTo(goTo(goTo(s, 'end'), 'main1'), 'end'), 'main1');
    expect(s.activePlayer).toBe('P1');
    const life = s.players.P1!.life;
    for (let i = 0; i < 12 && s.cards[blessing]!.zone === 'exile'; i++) {
      const p = s.pending;
      if (p.kind !== 'priority' || p.player !== 'P1') break;
      s = act(s, ai(s, getLegalActions(s)));
    }
    s = settle(s).state;
    expect([s.cards[blessing]!.zone, s.players.P1!.life - life]).toEqual(['graveyard', 2]);
  });
});

describe('rules simplifications, part 51: Auras put onto the battlefield, and any X for Tester of the Tangential', () => {
  const pass = (s: GameState) => act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
  const choose = (s: GameState, cards: string[]) => act(s, { type: 'ChooseCards', player: (s.pending as { player: string }).player, cards });
  const sorted = (ids: readonly string[]) => [...ids].sort();

  it('Animate Dead put onto the battlefield from your hand enchants a creature card in a graveyard, then returns it', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    s.players.P1!.hand = [];
    const mim = put(s, 'P1', 'mind-into-matter', 'hand');
    const animate = put(s, 'P1', 'animate-dead', 'hand');
    const theirs = put(s, 'P2', 'slumbering-trudge', 'graveyard');
    const mine = put(s, 'P1', 'rank-rat', 'graveyard');
    put(s, 'P2', 'rank-rat');
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: mim, x: 2, targets: [] })));
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'battlefield' });
    expect((s.pending as { cards: string[] }).cards).toContain(animate);
    s = choose(s, [animate]);
    // "Enchant creature card in a graveyard" (rule 303.4f): either graveyard's creature cards, not the Rat on the battlefield.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'auraHost', attachCard: animate });
    expect(sorted((s.pending as { cards: string[] }).cards)).toEqual(sorted([mine, theirs]));
    s = choose(s, [theirs]);
    expect([s.cards[animate]!.zone, s.cards[animate]!.attachedTo]).toEqual(['battlefield', theirs]);
    // Its "when this Aura enters" trigger returns the card under P1's control, still enchanted.
    s = settle(s).state;
    expect([s.cards[theirs]!.zone, s.cards[theirs]!.controller, s.cards[animate]!.attachedTo]).toEqual(['battlefield', 'P1', theirs]);
  });

  it('an Aura with nothing it could enchant stays in your hand; the computer picks the best creature card for Animate Dead', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    s.players.P1!.hand = [];
    const mim = put(s, 'P1', 'mind-into-matter', 'hand');
    const animate = put(s, 'P1', 'animate-dead', 'hand');
    mana(s, 'P1', { G: 1, U: 1, C: 2 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: mim, x: 2, targets: [] })));
    s = settle(choose(s, [animate])).state;
    expect(s.cards[animate]!.zone).toBe('hand');
    // With creature cards around, the computer takes the biggest.
    const small = put(s, 'P1', 'rank-rat', 'graveyard');
    const big = put(s, 'P2', 'slumbering-trudge', 'graveyard');
    s.pending = { kind: 'chooseCards', player: 'P1', purpose: 'auraHost', cards: [small, big], min: 1, max: 1, attachCard: animate } as GameState['pending'];
    const pick = basicAi(1)(s, [{ type: 'ChooseCards', player: 'P1', cards: [small] }, { type: 'ChooseCards', player: 'P1', cards: [big] }]);
    expect(pick).toEqual({ type: 'ChooseCards', player: 'P1', cards: [big] });
  });

  it('Chaos Warp: a revealed Aura chooses what it enchants as it enters', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    const rat = put(s, 'P2', 'rank-rat');
    const chorale = put(s, 'P2', 'chorale-of-the-void', 'battlefield', { attachedTo: rat });
    const warp = put(s, 'P1', 'chaos-warp', 'hand');
    s.players.P2!.library = [];
    mana(s, 'P1', { R: 1, C: 2 });
    s = pass(pass(act(s, { type: 'CastSpell', player: 'P1', card: warp, targets: [{ kind: 'card', card: chorale }] })));
    // Shuffled into P2's (empty) library, revealed, and put back: P2 chooses a creature they control for it.
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'auraHost', cards: [rat], attachCard: chorale });
    s = settle(choose(s, [rat])).state;
    expect([s.cards[chorale]!.zone, s.cards[chorale]!.attachedTo]).toEqual(['battlefield', rat]);
  });

  it('Tester of the Tangential: any X may be paid, 0 included or more than its counters', () => {
    let s = newGame();
    const tester = put(s, 'P1', 'tester-of-the-tangential', 'battlefield', { counters: 1 });
    const rat = put(s, 'P1', 'rank-rat');
    const lands = [put(s, 'P1', 'island'), put(s, 'P1', 'island'), put(s, 'P1', 'island')];
    for (let i = 0; i < 20 && s.pending.kind !== 'decide'; i++) s = pass(s);
    const xs = (st: GameState) => getLegalActions(st).filter((a) => a.type === 'Decide' && a.accept).map((a) => (a as { x?: number }).x);
    // X = 0 costs nothing: always listed.
    expect(xs(s)).toEqual([0]);
    for (const l of lands) s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: l, mana: 'U' });
    expect(xs(s)).toEqual([0, 1, 2, 3]);
    expect(rejected(s, { type: 'Decide', player: 'P1', accept: true, x: 4 })).toMatch(/mana/);
    s = act(s, { type: 'Decide', player: 'P1', accept: true, x: 3 });
    // The reflexive trigger's only legal target is the Rat.
    s = settle(s).state;
    // Only the one counter it has moves.
    expect([s.cards[tester]!.counters ?? 0, s.cards[rat]!.counters, s.players.P1!.manaPool.U]).toEqual([0, 1, 0]);
  });
});

describe('rules simplifications, part 52: Vivi Ornitier’s mana ability, and back faces with no mana cost', () => {
  const offersFor = (s: GameState, id: string) =>
    getLegalActions(s).filter((a) => a.type === 'ActivateManaAbility' && a.card === id).map((a) => (a as { mix?: string[] }).mix);

  it('Vivi’s {0}: one mana ability offer for each mix of {U} and {R}, nothing at power 0, and no stack', () => {
    let s = newGame();
    const vivi = put(s, 'P1', 'vivi-ornitier');
    // X is 0: the ability would add nothing, so it isn't offered.
    expect(offersFor(s, vivi)).toEqual([]);
    s.cards[vivi]!.counters = 3;
    expect(offersFor(s, vivi)).toEqual([['U', 'U', 'U'], ['U', 'U', 'R'], ['U', 'R', 'R'], ['R', 'R', 'R']]);
    // Any order of the same mana is accepted.
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: vivi, mana: 'R', mix: ['R', 'U', 'R'] });
    expect([s.stack.length, s.players.P1!.manaPool.U, s.players.P1!.manaPool.R]).toEqual([0, 1, 2]);
    expect(offersFor(s, vivi)).toEqual([]);
  });

  it('the computer pays with Vivi’s mana: one activation makes the mix a cost needs, and its spare mana pays generic', () => {
    let s = newGame();
    const vivi = put(s, 'P1', 'vivi-ornitier', 'battlefield', { counters: 3 });
    const taps = planTaps(s, 'P1', '{1}{U}{R}');
    expect(taps).toEqual([{ card: vivi, mana: 'U', mix: ['U', 'R', 'U'] }]);
    for (const a of tapActions('P1', taps!)) s = act(s, a);
    expect([s.players.P1!.manaPool.U, s.players.P1!.manaPool.R]).toEqual([2, 1]);
    // Three mana is all it makes.
    const t = newGame();
    put(t, 'P1', 'vivi-ornitier', 'battlefield', { counters: 3 });
    expect(planTaps(t, 'P1', '{1}{U}{U}{R}')).toBeNull();
    expect(planTaps(t, 'P1', '{U}{U}{U}')).toEqual([expect.objectContaining({ mana: 'U' })]);
  });

  it('a transformed permanent has no mana cost but its front face’s mana value; a melded one has both front faces’', () => {
    const s = newGame();
    const beast = put(s, 'P1', 'vincent-valentine-galian-beast', 'battlefield', { transformed: true });
    expect(currentDefinition(s, s.cards[beast]!)).toMatchObject({ name: 'Galian Beast' });
    expect(currentDefinition(s, s.cards[beast]!).manaCost).toBeUndefined();
    expect(objectManaValue(s, s.cards[beast]!)).toBe(4);
    // The board shows the back face, with no mana cost.
    const shown = viewFor(s, 'P2').stats[beast]!.definition!;
    expect([shown.name, shown.manaCost]).toEqual(['Galian Beast', undefined]);
    // Ragnarok, Divine Deliverance: Fang and Vanille melded into one permanent.
    const fang = put(s, 'P1', 'fang-fearless-lcie', 'battlefield', { transformed: true });
    const vanille = put(s, 'P1', 'vanille-cheerful-lcie', 'exile');
    s.players.P1!.exile = s.players.P1!.exile.filter((id) => id !== vanille);
    s.cards[vanille]!.zone = 'void';
    s.cards[fang]!.meldedWith = vanille;
    const fronts = manaValue(parseManaCost(s.cardDefs['fang-fearless-lcie']!.manaCost)) + manaValue(parseManaCost(s.cardDefs['vanille-cheerful-lcie']!.manaCost));
    expect(fronts).toBe(7);
    expect(currentDefinition(s, s.cards[fang]!)).toMatchObject({ name: 'Ragnarok, Divine Deliverance' });
    expect(currentDefinition(s, s.cards[fang]!).manaCost).toBeUndefined();
    expect(objectManaValue(s, s.cards[fang]!)).toBe(7);
  });

  it('a permanent copying a back face has mana value 0 (Altered Ego as Galian Beast)', () => {
    let s = newGame();
    const beast = put(s, 'P2', 'vincent-valentine-galian-beast', 'battlefield', { transformed: true });
    const ego = put(s, 'P1', 'altered-ego', 'hand');
    s.step = 'main1';
    s.pending = { kind: 'priority', player: 'P1', passes: 0 };
    mana(s, 'P1', { C: 2, G: 1, U: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: ego, targets: [], x: 0 })).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'copyOnEntry' });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [beast] });
    expect(currentDefinition(s, s.cards[ego]!).name).toBe('Galian Beast');
    expect(objectManaValue(s, s.cards[ego]!)).toBe(0);
    expect(objectManaValue(s, s.cards[beast]!)).toBe(4);
  });

  it('devotion counts mana costs as they are now: a transformed Clive adds no red', () => {
    const s = newGame();
    const purphoros = put(s, 'P1', 'purphoros-god-of-the-forge');
    put(s, 'P1', 'summon-esper-ramuh');
    const clive = put(s, 'P1', 'clive-ifrits-dominant-ifrit-warden-of-inferno', 'battlefield', { transformed: true });
    // {3}{R} and {2}{R}{R}: three red. Ifrit has no mana cost.
    expect(currentDefinition(s, s.cards[purphoros]!).types).not.toContain('creature');
    s.cards[clive]!.transformed = false;
    // Clive's {4}{R}{R} makes five.
    expect(currentDefinition(s, s.cards[purphoros]!).types).toContain('creature');
  });
});

describe('rules simplifications, part 53: Umezawa’s Jitte’s “choose one”, and the computer’s paid mana abilities', () => {
  const jitteOn = (s: GameState, charge: number) => {
    const body = put(s, 'P1', 'hill-gigas');
    const gear = put(s, 'P1', 'umezawas-jitte', 'battlefield', { attachedTo: body, namedCounters: { charge } });
    return { body, gear };
  };

  it('Jitte has one activated ability with three modes, chosen as it’s activated', () => {
    let s = newGame();
    const { body, gear } = jitteOn(s, 2);
    const rat = put(s, 'P2', 'rank-rat');
    const abilities = currentDefinition(s, s.cards[gear]!).activated!;
    expect(abilities).toHaveLength(1);
    expect(abilities[0]!.modes).toHaveLength(3);
    // One legal action per mode (the -1/-1 mode once per creature it can target), all the same ability.
    const offers = getLegalActions(s).filter((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && a.card === gear && a.ability === 0);
    expect([...new Set(offers.map((a) => a.mode))]).toEqual([0, 1, 2]);
    expect(offers.filter((a) => a.mode === 1).map((a) => a.targets?.[0])).toEqual(expect.arrayContaining([{ kind: 'card', card: rat }, { kind: 'card', card: body }]));
    // The mode is required, and only for a modal ability.
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: gear, ability: 0 })).toMatch(/Choose a mode/);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: gear, ability: 0, mode: 3 })).toMatch(/Choose a mode/);
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: gear, ability: 1, mode: 0, targets: [{ kind: 'card', card: body }] })).toMatch(/no modes/);
    // On the stack it's the chosen mode; it resolves as that mode.
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: gear, ability: 0, mode: 1, targets: [{ kind: 'card', card: rat }] });
    expect(s.cards[gear]!.namedCounters?.charge).toBe(1);
    s = settle(s).state;
    expect(s.cards[rat]!.zone).toBe('graveyard');
    s = settle(act(s, { type: 'ActivateAbility', player: 'P1', card: gear, ability: 0, mode: 2 })).state;
    expect(s.players.P1!.life).toBe(22);
  });

  it('the terminal and board list each mode as its own choice, under the one ability', () => {
    const s = newGame();
    const { gear } = jitteOn(s, 1);
    const labels = playableCards(s, 'P1').filter((p) => p.card === gear && p.ability === 0).map((p) => p.label);
    expect(labels).toEqual([
      'remove a charge counter from this: Choose one — equipped creature gets +2/+2 until end of turn',
      'remove a charge counter from this: Choose one — target creature gets -1/-1 until end of turn',
      'remove a charge counter from this: Choose one — you gain 2 life',
    ]);
  });

  it('the computer chains three paid mana abilities: one Island pays a Signet, whose mana pays the next', () => {
    let s = newGame();
    const island = put(s, 'P1', 'island');
    const signets = ['azorius-signet', 'dimir-signet', 'rakdos-signet'].map((id) => put(s, 'P1', id));
    // {W}{U}{B}{R} takes all three, in an order that works (the engine spends {C}, then W, U, B, R, G on a {1}):
    // Island's {U} → Dimir ({U}{B}); that {U} → Rakdos ({B}{R}); a {B} → Azorius ({W}{U}).
    // (The planner used to stop at two.)
    const taps = planTaps(s, 'P1', '{W}{U}{B}{R}');
    expect(taps).not.toBeNull();
    expect(taps![0]!.card).toBe(island);
    expect(new Set(taps!.map((t) => t.card))).toEqual(new Set([island, ...signets]));
    for (const a of tapActions('P1', taps!)) s = act(s, a);
    const pool = s.players.P1!.manaPool;
    expect([pool.W, pool.U, pool.B, pool.R]).toEqual([1, 1, 1, 1]);
  });

  it('with many paid mana abilities and a cost they can’t pay, the planner gives up quickly', () => {
    const s = newGame();
    for (const id of ['fire-lit-thicket', 'graven-cairns', 'rugged-prairie', 'sunken-ruins', 'mystic-gate', 'fetid-heath', 'flooded-grove', 'twilight-mire']) put(s, 'P1', id);
    for (const id of ['azorius-signet', 'dimir-signet', 'izzet-signet', 'rakdos-signet']) put(s, 'P1', id);
    const started = Date.now();
    expect(planTaps(s, 'P1', '{W}{W}{U}{U}{B}{B}{R}{R}{G}{G}{5}')).toBeNull();
    expect(Date.now() - started).toBeLessThan(5000);
    // What they can pay, they do: eight lands' {C} and four Signets' two mana for one each.
    expect(planTaps(s, 'P1', '{W}{U}{B}{R}{G}{3}')).not.toBeNull();
  });
});

describe('rules simplifications, part 54: you choose which floating mana pays a cost', () => {
  const withPool = (s: GameState, pool: Partial<Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>>) => {
    s.players.P1!.manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...pool };
    return s;
  };
  const poolOf = (s: GameState) => ({ ...s.players.P1!.manaPool });

  it('casting a spell: the mana you keep floating stays, the rest pays', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    const stone = put(s, 'P1', 'mind-stone', 'hand');
    // Without a choice the engine spends {W} then {U} on {2}; keeping the {W} spends {U} and {R}.
    s = act(withPool(s, { W: 1, U: 1, R: 1 }), { type: 'CastSpell', player: 'P1', card: stone, keepMana: { W: 1 } });
    expect(poolOf(s)).toMatchObject({ W: 1, U: 0, R: 0 });
    const other = put(s, 'P1', 'mind-stone', 'hand');
    s = settle(s).state;
    const t = act(withPool(s, { W: 1, U: 1, R: 1 }), { type: 'CastSpell', player: 'P1', card: other });
    expect(poolOf(t)).toMatchObject({ W: 0, U: 0, R: 1 });
  });

  it('keeping too much, mana you don’t have, or a malformed amount is refused', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    const stone = put(s, 'P1', 'mind-stone', 'hand');
    withPool(s, { W: 1, U: 1, R: 1 });
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: stone, keepMana: { W: 1, U: 1 } })).toMatch(/aren’t keeping doesn’t pay/);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: stone, keepMana: { B: 1 } })).toMatch(/don't have 1 \{B\}/);
    for (const bad of [{ W: -1 }, { W: 1.5 }, { X: 1 }, [1]] as unknown as Partial<Record<'W', number>>[]) {
      expect(rejected(s, { type: 'CastSpell', player: 'P1', card: stone, keepMana: bad })).toMatch(/amounts of/);
    }
  });

  it('a paid mana ability: the kept mana stays floating', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    const signet = put(s, 'P1', 'dimir-signet');
    // Dimir Signet's {1} paid with the {U}, keeping the {W}: {W}{U}{B} left.
    s = act(withPool(s, { W: 1, U: 1 }), { type: 'ActivateManaAbility', player: 'P1', card: signet, mana: 'U', output: 0, payWith: 0, keepMana: { W: 1 } });
    expect(poolOf(s)).toMatchObject({ W: 1, U: 1, B: 1 });
  });

  it('the computer chooses too: its paid mana abilities keep the mana it still needs', () => {
    let s = newGame();
    const island = put(s, 'P1', 'island');
    const signets = ['azorius-signet', 'dimir-signet', 'rakdos-signet'].map((id) => put(s, 'P1', id));
    // {W}{B}{B}{R}: Island's {U} → Azorius ({W}{U}); that {U} (keeping the {W}) → Dimir; its {U} → Rakdos.
    // With the engine's own order the {W} paid for Dimir, so this couldn't be paid before.
    const taps = planTaps(s, 'P1', '{W}{B}{B}{R}');
    expect(taps).not.toBeNull();
    expect(new Set(taps!.map((t) => t.card))).toEqual(new Set([island, ...signets]));
    expect(taps!.some((t) => t.keepMana?.W === 1)).toBe(true);
    for (const a of tapActions('P1', taps!)) s = act(s, a);
    const pool = s.players.P1!.manaPool;
    expect([pool.W, pool.B, pool.R]).toEqual([1, 2, 1]);
  });
});

describe('rules simplifications, part 55: the Kindred card type, and changeling', () => {
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const types = (s: GameState, id: string) => definitionSubtypes(currentDefinition(s, s.cards[id]!));

  it('Eldrazi Conscription is a Kindred Enchantment — Eldrazi Aura: two card types for Tarmogoyf, and an Eldrazi', () => {
    const s = newGame();
    const goyf = put(s, 'P2', 'tarmogoyf', 'battlefield');
    const aura = put(s, 'P1', 'eldrazi-conscription', 'graveyard');
    expect(currentDefinition(s, s.cards[aura]!).types).toEqual(['kindred', 'enchantment']);
    expect(matchesObject(s, { subtypes: ['Eldrazi'] }, s.cards[aura]!, { controller: 'P1' })).toBe(true);
    // Kindred and enchantment are two card types among cards in all graveyards.
    expect([powerOf(s, s.cards[goyf]!), toughnessOf(s, s.cards[goyf]!)]).toEqual([2, 3]);
    // On the battlefield it's a Kindred Aura, not a creature, and the view shows its whole type line.
    const rat = put(s, 'P1', 'rank-rat');
    const onField = put(s, 'P1', 'eldrazi-conscription', 'battlefield', { attachedTo: rat });
    expect(viewFor(s, 'P1').stats[onField]).toMatchObject({ types: ['kindred', 'enchantment'], subtypes: ['Eldrazi', 'Aura'] });
    expect(matchesObject(s, { types: ['creature'] }, s.cards[onField]!, { controller: 'P1' })).toBe(false);
    expect(powerOf(s, s.cards[rat]!)).toBeGreaterThanOrEqual(10);
  });

  it('Formless Genesis is a Kindred Sorcery with changeling: every creature type in the hand and the graveyard', () => {
    const s = newGame();
    const genesis = put(s, 'P1', 'formless-genesis', 'hand');
    expect(currentDefinition(s, s.cards[genesis]!).types).toEqual(['kindred', 'sorcery']);
    expect(isEveryCreatureType(currentDefinition(s, s.cards[genesis]!))).toBe(true);
    expect(types(s, genesis)).toEqual(expect.arrayContaining(['Shapeshifter', 'Dragon', 'Elf', 'Eldrazi']));
    // Only creature types: it isn't an Aura or a Forest.
    expect(types(s, genesis)).not.toContain('Forest');
    for (const zone of ['hand', 'graveyard', 'exile'] as const) {
      s.cards[genesis]!.zone = zone;
      expect(matchesObject(s, { subtypes: ['Dragon'] }, s.cards[genesis]!, { controller: 'P1' })).toBe(true);
    }
    // A card without changeling isn't every creature type.
    const bolt = put(s, 'P1', 'lightning-bolt', 'hand');
    expect(matchesObject(s, { subtypes: ['Dragon'] }, s.cards[bolt]!, { controller: 'P1' })).toBe(false);
  });

  it('its Shapeshifter token has changeling; the type line keeps “Shapeshifter”', () => {
    let s = newGame();
    const genesis = put(s, 'P1', 'formless-genesis', 'hand');
    for (let i = 0; i < 2; i++) put(s, 'P1', 'forest', 'graveyard');
    mana(s, 'P1', { G: 1, C: 2 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: genesis }).state;
    const token = s.players.P1!.battlefield.find((id) => s.cards[id]!.defId === 'shapeshifter-token-eoc')!;
    expect([hasKeyword(s, s.cards[token]!, 'Changeling'), hasKeyword(s, s.cards[token]!, 'Deathtouch')]).toEqual([true, true]);
    expect(matchesObject(s, { types: ['creature'], subtypes: ['Goblin'] }, s.cards[token]!, { controller: 'P1' })).toBe(true);
    expect(matchesObject(s, { types: ['creature'], nonSubtypes: ['Human'] }, s.cards[token]!, { controller: 'P1' })).toBe(false);
    const shown = viewFor(s, 'P2').stats[token]!;
    expect(shown.subtypes).toEqual(['Shapeshifter']);
    expect(shown.keywords).toContain('Changeling');
  });

  it('an effect that sets its creature types overrides changeling; losing all abilities doesn’t (layer 4 before layer 6)', () => {
    const s = newGame();
    const stasised = put(s, 'P2', 'shapeshifter-token-eoc', 'battlefield', { isToken: true, tokenSize: 2, ...stamp(s) });
    put(s, 'P1', 'observed-stasis', 'battlefield', { attachedTo: stasised, ...stamp(s) });
    expect(hasKeyword(s, s.cards[stasised]!, 'Changeling')).toBe(false);
    expect(hasKeyword(s, s.cards[stasised]!, 'Deathtouch')).toBe(false);
    expect(types(s, stasised)).toEqual(expect.arrayContaining(['Shapeshifter', 'Elf', 'Zombie']));
    // Darksteel Mutation: "is an Insect artifact creature ... and it loses all other ... creature types".
    const mutated = put(s, 'P2', 'shapeshifter-token-eoc', 'battlefield', { isToken: true, tokenSize: 2, ...stamp(s) });
    put(s, 'P1', 'darksteel-mutation', 'battlefield', { attachedTo: mutated, ...stamp(s) });
    expect(types(s, mutated)).toEqual(['Insect']);
    expect(matchesObject(s, { subtypes: ['Elf'] }, s.cards[mutated]!, { controller: 'P2' })).toBe(false);
  });

  it('card data: kindred needs another card type, and only the layers set “every creature type”', () => {
    const genesis = CARD_DEFS['formless-genesis']!;
    expect(validateCardDefinition(genesis)).toEqual([]);
    expect(validateCardDefinition({ ...genesis, types: ['kindred'] }).join()).toMatch(/another card type/);
    expect(validateCardDefinition({ ...genesis, everyCreatureType: true }).join()).toMatch(/Changeling keyword/);
    expect(validateCardDefinition({ ...genesis, subtypes: ['Aura'] }).join()).toMatch(/not a kindred or sorcery subtype/);
  });
});

describe('rules simplifications, part 56: “any number of target” permanents and cards are targets', () => {
  const card = (id: string): Target => ({ kind: 'card', card: id });
  const pass = (s: GameState) => { while (s.pending.kind === 'priority') s = act(s, { type: 'PassPriority', player: s.pending.player }); return s; };

  it('Armory Automaton: the Equipment are chosen as the trigger goes on the stack; you may still decline; no Equipment, no question', () => {
    let s = newGame();
    const sword = put(s, 'P1', 'buster-sword');
    const knife = put(s, 'P2', 'thiefs-knife');
    const armory = put(s, 'P1', 'armory-automaton', 'hand');
    mana(s, 'P1', { C: 3 });
    s = pass(act(s, { type: 'CastSpell', player: 'P1', card: armory }));
    expect(s.pending.kind).toBe('chooseTargets');
    const offered = getLegalActions(s).flatMap((a) => (a.type === 'ChooseTargets' ? a.targets : []));
    expect(offered).toEqual(expect.arrayContaining([card(sword), card(knife)]));
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(sword), card(knife)] });
    expect(s.stack.at(-1)?.targets).toEqual([card(sword), card(knife)]);
    // The Knife leaves before it resolves: the Sword is still attached.
    s.cards[knife]!.zone = 'graveyard';
    s.players.P2!.battlefield = s.players.P2!.battlefield.filter((id) => id !== knife);
    s.players.P2!.graveyard.push(knife);
    s = pass(s);
    expect(s.pending).toMatchObject({ kind: 'decide', player: 'P1' });
    s = settle(s, { accept: true }).state;
    expect(s.cards[sword]!.attachedTo).toBe(armory);
    // Declining the "you may" attaches nothing, even with targets chosen.
    const axe = put(s, 'P1', 'thiefs-knife');
    s = goTo(s, 'declareAttackers');
    s.cards[armory]!.summoningSick = false;
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: armory, defender: 'P2' }] });
    s = settle(s, { accept: false, targets: (opts) => opts.find((ts) => ts.some((t) => t.kind === 'card' && t.card === axe))! }).state;
    expect(s.cards[axe]!.attachedTo).toBeUndefined();
  });

  it('Armory Automaton with no Equipment anywhere: the trigger resolves without asking', () => {
    let s = newGame();
    const armory = put(s, 'P1', 'armory-automaton', 'hand');
    mana(s, 'P1', { C: 3 });
    s = pass(act(s, { type: 'CastSpell', player: 'P1', card: armory }));
    if (s.pending.kind === 'chooseTargets') s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [] });
    s = pass(s);
    expect(s.pending.kind).not.toBe('decide');
    expect(s.stack).toHaveLength(0);
  });

  it('Guardian of Faith: phasing out the creature an opponent’s removal targets makes it fizzle; the computer does that, and nothing else', () => {
    let s = newGame();
    s = goTo(s, 'main1');
    const rat = put(s, 'P1', 'rank-rat');
    const other = put(s, 'P1', 'coeurl');
    const grasp = put(s, 'P2', 'infernal-grasp', 'hand');
    const guardian = put(s, 'P1', 'guardian-of-faith', 'hand');
    // P1 passes; P2 casts Infernal Grasp on the Rat in P1's main phase.
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { B: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P2', card: grasp, targets: [card(rat)] });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    mana(s, 'P1', { W: 2, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: guardian });
    s = pass(s);
    expect(s.pending.kind).toBe('chooseTargets');
    const choice = basicAi(1)(s, getLegalActions(s));
    expect(choice.type === 'ChooseTargets' && choice.targets.filter((t) => t.kind === 'card')).toEqual([card(rat)]);
    s = settle(act(s, choice)).state;
    expect(s.cards[rat]!.phasedOut).toBe(true);
    expect(s.cards[other]!.phasedOut).toBeFalsy();
    expect([s.cards[rat]!.zone, s.cards[grasp]!.zone]).toEqual(['battlefield', 'graveyard']);
  });

  it('Deepglow Skate and Perpetual Timepiece read as printed; the computer keeps its Timepiece while its library is full', () => {
    const skate = CARD_DEFS['deepglow-skate']!;
    expect(rulesSummary(skate)).toContain('double the number of each kind of counter on any number of target permanents');
    const piece = CARD_DEFS['perpetual-timepiece']!;
    expect(activatedText(piece.activated![1]!)).toContain('shuffle any number of target cards from your graveyard into your library');
    let s = newGame();
    s = goTo(s, 'main1');
    const timepiece = put(s, 'P1', 'perpetual-timepiece');
    put(s, 'P1', 'rank-rat', 'graveyard');
    mana(s, 'P1', { C: 2 });
    const legal = getLegalActions(s);
    expect(legal.some((a) => a.type === 'ActivateAbility' && a.card === timepiece && a.ability === 1)).toBe(true);
    const choice = basicAi(1)(s, legal);
    expect(choice.type === 'ActivateAbility' && choice.card === timepiece && choice.ability === 1).toBe(false);
  });
});

describe('rules simplifications, part 57: targets under a total mana value cap, and “up to that many” reflexive targets', () => {
  const none: Target = { kind: 'none' };
  const card = (id: string): Target => ({ kind: 'card', card: id });
  const chosen = (ts: readonly Target[]) => ts.flatMap((t) => (t.kind === 'card' ? [t.card] : []));
  const targetLists = (s: GameState) => getLegalActions(s).flatMap((a) => (a.type === 'ChooseTargets' ? [a.targets] : []));
  /** Passes priority (nobody attacks or blocks) until `kind` is pending. */
  const until = (s: GameState, kind: GameState['pending']['kind']): GameState => {
    for (let i = 0; i < 300 && s.pending.kind !== kind; i++) {
      const p = s.pending;
      if (p.kind === 'declareAttackers') s = act(s, { type: 'DeclareAttackers', player: p.player, attacks: [] });
      else if (p.kind === 'declareBlockers') s = act(s, { type: 'DeclareBlockers', player: p.player, blocks: [] });
      else if (p.kind === 'priority') s = act(s, { type: 'PassPriority', player: p.player });
      else throw new Error(`stuck at ${p.kind}`);
    }
    expect(s.pending.kind).toBe(kind);
    return s;
  };

  it('Scout for Survivors targets up to three creature cards with total mana value 3 or less, and each returns with a +1/+1 counter', () => {
    let s = newGame();
    const scout = put(s, 'P1', 'scout-for-survivors', 'hand');
    const [a, b, c] = [put(s, 'P1', 'starport-security', 'graveyard'), put(s, 'P1', 'starport-security', 'graveyard'), put(s, 'P1', 'starport-security', 'graveyard')];
    const cat = put(s, 'P1', 'coeurl', 'graveyard');
    const theirs = put(s, 'P2', 'starport-security', 'graveyard');
    s = goTo(s, 'main1');
    mana(s, 'P1', { W: 1, C: 2 });
    const casts = getLegalActions(s).flatMap((x) => (x.type === 'CastSpell' && x.card === scout ? [x.targets ?? []] : []));
    expect(casts.length).toBeGreaterThan(0);
    expect(casts.every((ts) => ts.length === 3 && chosen(ts).reduce((n, id) => n + objectManaValue(s, s.cards[id]!), 0) <= 3)).toBe(true);
    expect(casts.some((ts) => chosen(ts).includes(theirs))).toBe(false);
    expect(casts.some((ts) => [a, b, c].every((id) => chosen(ts).includes(id)))).toBe(true);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: scout, targets: [card(a), card(b), card(cat)] })).toMatch(/total mana value/);
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: scout, targets: [card(a), card(a), none] })).toBeTruthy();
    s = act(s, { type: 'CastSpell', player: 'P1', card: scout, targets: [card(cat), card(a), none] });
    // A target gone by the time it resolves: the other one still returns.
    moveCard({ s, ev: [] }, cat, 'exile');
    s = settle(s).state;
    expect([s.cards[a]!.zone, s.cards[a]!.counters, s.cards[cat]!.zone, s.cards[b]!.zone]).toEqual(['battlefield', 1, 'exile', 'graveyard']);
    expect(rulesSummary(CARD_DEFS['scout-for-survivors']!)).toContain('Return up to three target creature cards with total mana value 3 or less from your graveyard to the battlefield with a +1/+1 counter on each of them');
  });

  it("Phoenix, Warden of Fire's chapter III targets any number of your creature cards with total mana value 6 or less as it triggers", () => {
    let s = newGame();
    const phoenix = put(s, 'P1', 'joshua-phoenixs-dominant-phoenix-warden-of-fire', 'battlefield', { transformed: true, namedCounters: { lore: 2 } });
    const big = put(s, 'P1', 'clive-ifrits-dominant-ifrit-warden-of-inferno', 'graveyard');
    const cat = put(s, 'P1', 'coeurl', 'graveyard');
    const tiny = put(s, 'P1', 'coeurl', 'graveyard');
    const theirs = put(s, 'P2', 'coeurl', 'graveyard');
    s = until(s, 'chooseTargets');
    const lists = targetLists(s);
    // One "up to one" slot per creature card it could target: your three.
    expect(lists.every((ts) => ts.length === 3)).toBe(true);
    expect(lists.some((ts) => chosen(ts).includes(theirs))).toBe(false);
    expect(lists.some((ts) => chosen(ts).includes(big) && chosen(ts).length > 1)).toBe(false);
    expect(lists.some((ts) => chosen(ts).length === 2 && chosen(ts).includes(cat) && chosen(ts).includes(tiny))).toBe(true);
    expect(rejected(s, { type: 'ChooseTargets', player: 'P1', targets: [card(big), card(cat), none] })).toMatch(/total mana value/);
    s = settle(act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(cat), card(tiny), none] })).state;
    expect([s.cards[cat]!.zone, s.cards[tiny]!.zone, s.cards[big]!.zone]).toEqual(['battlefield', 'battlefield', 'graveyard']);
    expect(s.cards[phoenix]!.zone === 'battlefield' || s.players.P1!.battlefield.some((id) => s.cards[id]!.defId === 'joshua-phoenixs-dominant-phoenix-warden-of-fire')).toBe(true);
  });

  it('Loamcrafter Faun: one land discarded gives up to one target; none discarded gives no reflexive trigger', () => {
    let s = newGame();
    const faun = put(s, 'P1', 'loamcrafter-faun', 'hand');
    const land = put(s, 'P1', 'forest', 'hand');
    const ring = put(s, 'P1', 'sol-ring', 'graveyard');
    const cat = put(s, 'P1', 'coeurl', 'graveyard');
    put(s, 'P1', 'forest', 'graveyard');
    mana(s, 'P1', { G: 1, C: 2 });
    s = until(act(s, { type: 'CastSpell', player: 'P1', card: faun }), 'chooseCards');
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [land] });
    expect(s.pending.kind).toBe('chooseTargets');
    expect(targetLists(s).every((ts) => ts.length === 1)).toBe(true);
    expect(rejected(s, { type: 'ChooseTargets', player: 'P1', targets: [card(ring), card(cat)] })).toBeTruthy();
    s = settle(act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(cat)] })).state;
    expect([s.cards[cat]!.zone, s.cards[ring]!.zone, s.cards[land]!.zone]).toEqual(['hand', 'graveyard', 'graveyard']);

    let t = newGame();
    const faun2 = put(t, 'P1', 'loamcrafter-faun', 'hand');
    put(t, 'P1', 'forest', 'hand');
    const ring2 = put(t, 'P1', 'sol-ring', 'graveyard');
    mana(t, 'P1', { G: 1, C: 2 });
    t = until(act(t, { type: 'CastSpell', player: 'P1', card: faun2 }), 'chooseCards');
    t = act(t, { type: 'ChooseCards', player: 'P1', cards: [] });
    expect(t.pending.kind).toBe('priority');
    expect([t.stack.length, t.triggerQueue.length, t.cards[ring2]!.zone]).toEqual([0, 0, 'graveyard']);
    expect(rulesSummary(CARD_DEFS['loamcrafter-faun']!)).toContain('When this enters, discard any number of land cards and when you do, return up to that many target nonland permanent cards from your graveyard to your hand');
  });

  it('Seasoned Cryomancer: up to one target per nonland card discarded; a target gone by resolution doesn’t move its stun counter', () => {
    let s = newGame();
    const [bear1, bear2] = [put(s, 'P2', 'coeurl'), put(s, 'P2', 'coeurl')];
    const cryo = put(s, 'P1', 'seasoned-cryomancer', 'hand');
    const spells = [put(s, 'P1', 'unsummon', 'hand'), put(s, 'P1', 'unsummon', 'hand')];
    mana(s, 'P1', { U: 2, C: 1 });
    s = until(act(s, { type: 'CastSpell', player: 'P1', card: cryo }), 'chooseCards');
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: spells });
    expect(s.pending.kind).toBe('chooseTargets');
    expect(targetLists(s).every((ts) => ts.length === 2)).toBe(true);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [card(bear2), card(bear1)] });
    // The second target leaves first: its tap and stun counter don't go to the first one again.
    moveCard({ s, ev: [] }, bear1, 'hand');
    s = settle(s).state;
    expect([s.cards[bear2]!.tapped, s.cards[bear2]!.namedCounters?.stun, s.cards[bear1]!.zone]).toEqual([true, 1, 'hand']);
    expect(rulesSummary(CARD_DEFS['seasoned-cryomancer']!)).toContain('when you do, tap up to that many target creatures and put a stun counter on each of them');
  });

  it('the computer taps and stuns an opponent’s creature with Seasoned Cryomancer, not its own', () => {
    let s = newGame();
    const mine = put(s, 'P1', 'coeurl');
    const theirs = put(s, 'P2', 'coeurl');
    const cryo = put(s, 'P1', 'seasoned-cryomancer', 'hand');
    const spell = put(s, 'P1', 'unsummon', 'hand');
    const land = put(s, 'P1', 'plains', 'hand');
    mana(s, 'P1', { U: 2, C: 1 });
    s = until(act(s, { type: 'CastSpell', player: 'P1', card: cryo }), 'chooseCards');
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [spell, land] });
    expect(s.pending.kind).toBe('chooseTargets');
    const choice = basicAi(1)(s, getLegalActions(s));
    expect(choice.type === 'ChooseTargets' && chosen(choice.targets)).toEqual([theirs]);
    expect(mine).toBeDefined();
  });
});

describe('rules simplifications, part 58: “you may” as lands enter, and Sphinx’s Approach', () => {
  const option = (s: GameState, i: number): Action => {
    if (s.pending.kind !== 'chooseOption') throw new Error(`no option pending (${s.pending.kind})`);
    return { type: 'ChooseOption', player: s.pending.player, option: s.pending.options[i]! };
  };
  /** Casts `spell` and lets both players pass, so it resolves up to its first choice. */
  const resolveTo = (s: GameState, spell: string): GameState => {
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell });
    for (let i = 0; i < 6 && s.pending.kind === 'priority' && s.stack.length > 0; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    return s;
  };

  it('a shock land put onto the battlefield by Nature’s Lore asks whether to pay 2 life', () => {
    const setup = () => {
      const s = newGame();
      const lore = put(s, 'P1', 'natures-lore', 'hand');
      const pool = put(s, 'P1', 'breeding-pool', 'library');
      mana(s, 'P1', { G: 1, C: 1 });
      return { s: resolveTo(s, lore), pool };
    };
    let { s, pool } = setup();
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'search' });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool] });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: pool, options: ['Pay 2 life', 'Don’t pay (it enters tapped)'] });
    // The player choosing sees the land (it's still in their library); the opponent doesn't yet.
    expect([visibleCards(s, 'P1').has(pool), visibleCards(s, 'P2').has(pool)]).toEqual([true, false]);
    expect(s.cards[pool]!.zone).toBe('library');
    s = settle(act(s, option(s, 0))).state;
    expect([s.cards[pool]!.zone, s.cards[pool]!.tapped, s.players.P1!.life]).toEqual(['battlefield', false, 18]);

    ({ s, pool } = setup());
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool] });
    s = settle(act(s, option(s, 1))).state;
    expect([s.cards[pool]!.zone, s.cards[pool]!.tapped, s.players.P1!.life]).toEqual(['battlefield', true, 20]);

    // Not enough life to pay: no question, and it enters tapped.
    ({ s, pool } = setup());
    s.players.P1!.life = 1;
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool] });
    expect(s.pending.kind).not.toBe('chooseOption');
    s = settle(s).state;
    expect([s.cards[pool]!.tapped, s.players.P1!.life]).toEqual([true, 1]);
  });

  it('Skyshroud Claim with two shock lands asks for each one', () => {
    let s = newGame();
    const claim = put(s, 'P1', 'skyshroud-claim', 'hand');
    const pool = put(s, 'P1', 'breeding-pool', 'library');
    const ground = put(s, 'P1', 'stomping-ground', 'library');
    mana(s, 'P1', { G: 1, C: 3 });
    s = resolveTo(s, claim);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool, ground] });
    const first = s.pending.kind === 'chooseOption' ? s.pending.card : undefined;
    s = act(s, option(s, 0));
    expect(s.pending.kind === 'chooseOption' && s.pending.card).toBe(first === pool ? ground : pool);
    s = settle(act(s, option(s, 1))).state;
    const paid = first === pool ? pool : ground;
    const other = paid === pool ? ground : pool;
    expect([s.cards[paid]!.tapped, s.cards[other]!.tapped, s.cards[paid]!.zone, s.cards[other]!.zone, s.players.P1!.life]).toEqual([false, true, 'battlefield', 'battlefield', 18]);
  });

  it('a snarl or a behold land put onto the battlefield from your hand asks whether to reveal or behold', () => {
    const setup = (land: string, extra: string) => {
      const s = newGame();
      // Eureka Moment draws these two first.
      put(s, 'P1', 'swamp', 'library');
      put(s, 'P1', 'swamp', 'library');
      const eureka = put(s, 'P1', 'eureka-moment', 'hand');
      const id = put(s, 'P1', land, 'hand');
      put(s, 'P1', extra, 'hand');
      mana(s, 'P1', { G: 1, U: 1, C: 2 });
      let t = resolveTo(s, eureka);
      expect(t.pending.kind).toBe('chooseCards');
      t = act(t, { type: 'ChooseCards', player: 'P1', cards: [id] });
      return { s: t, id };
    };
    let { s, id } = setup('frostboil-snarl', 'island');
    expect(s.pending).toMatchObject({ kind: 'chooseOption', options: ['Reveal an Island or Mountain card', 'Don’t reveal (it enters tapped)'] });
    s = settle(act(s, option(s, 1))).state;
    expect([s.cards[id]!.zone, s.cards[id]!.tapped]).toEqual(['battlefield', true]);
    ({ s, id } = setup('frostboil-snarl', 'island'));
    s = settle(act(s, option(s, 0))).state;
    expect([s.cards[id]!.zone, s.cards[id]!.tapped]).toEqual(['battlefield', false]);

    ({ s, id } = setup('theorists-sanctum', 'jace-reality-sculptor'));
    expect(s.pending).toMatchObject({ kind: 'chooseOption', options: ['Behold a Jace', 'Don’t behold (it enters tapped)'] });
    s = settle(act(s, option(s, 1))).state;
    expect(s.cards[id]!.tapped).toBe(true);

    // Nothing to reveal: no question, and it enters tapped.
    ({ s, id } = setup('frostboil-snarl', 'swamp'));
    expect(s.pending.kind).not.toBe('chooseOption');
    s = settle(s).state;
    expect([s.cards[id]!.zone, s.cards[id]!.tapped]).toEqual(['battlefield', true]);
  });

  it('a land put onto the battlefield tapped, or played, isn’t asked about', () => {
    // Explorer's Scope-like effects that put it tapped: the search for a tapped land (Farseek finds shock lands).
    let s = newGame();
    const farseek = put(s, 'P1', 'farseek', 'hand');
    const pool = put(s, 'P1', 'breeding-pool', 'library');
    mana(s, 'P1', { G: 1, C: 1 });
    s = resolveTo(s, farseek);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool] });
    expect(s.pending.kind).not.toBe('chooseOption');
    s = settle(s).state;
    expect([s.cards[pool]!.zone, s.cards[pool]!.tapped, s.players.P1!.life]).toEqual(['battlefield', true, 20]);

    let t = newGame();
    const ground = put(t, 'P1', 'stomping-ground', 'hand');
    t = act(t, { type: 'PlayLand', player: 'P1', card: ground, reveal: true });
    expect([t.pending.kind, t.cards[ground]!.tapped, t.players.P1!.life]).toEqual(['priority', false, 18]);
  });

  it('Sphinx’s Approach: you may exile it and four named cards to search; none, or exactly four of your choice', () => {
    const setup = (copies: number) => {
      const s = newGame();
      const yard = Array.from({ length: copies }, () => put(s, 'P1', 'sphinxs-approach', 'graveyard'));
      const sphinx = put(s, 'P1', 'sphinx-of-false-conclusions', 'library');
      put(s, 'P1', 'island', 'library');
      put(s, 'P1', 'island', 'library');
      const spell = put(s, 'P1', 'sphinxs-approach', 'hand');
      mana(s, 'P1', { U: 2, C: 1 });
      return { s: resolveTo(s, spell), yard, sphinx, spell };
    };
    let { s, yard, sphinx, spell } = setup(5);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'exileNamedToSearch', min: 0, max: 4 });
    const lists = getLegalActions(s).flatMap((a) => (a.type === 'ChooseCards' ? [a.cards] : []));
    expect(lists.every((c) => c.length === 0 || c.length === 4)).toBe(true);
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: yard.slice(0, 2) })).toMatch(/4 of them or none/);
    // The computer exiles them: a Sphinx is in its library.
    const ai = basicAi(1)(s, getLegalActions(s));
    expect(ai.type === 'ChooseCards' && ai.cards.length).toBe(4);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: yard.slice(1) });
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [sphinx] })).state;
    expect([s.cards[sphinx]!.zone, s.cards[spell]!.zone, s.cards[yard[0]!]!.zone, ...yard.slice(1).map((id) => s.cards[id]!.zone)]).toEqual(['battlefield', 'exile', 'graveyard', 'exile', 'exile', 'exile', 'exile']);

    // Declining: nothing is exiled and there's no search.
    ({ s, yard, sphinx, spell } = setup(4));
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([s.cards[sphinx]!.zone, s.cards[spell]!.zone, ...yard.map((id) => s.cards[id]!.zone)]).toEqual(['library', 'graveyard', 'graveyard', 'graveyard', 'graveyard', 'graveyard']);
  });

  it('the computer pays for a shock land on its own turn with life to spare, and always reveals', () => {
    let s = newGame();
    const lore = put(s, 'P1', 'natures-lore', 'hand');
    const pool = put(s, 'P1', 'breeding-pool', 'library');
    mana(s, 'P1', { G: 1, C: 1 });
    s = act(resolveTo(s, lore), { type: 'ChooseCards', player: 'P1', cards: [pool] });
    const pay = basicAi(1)(s, getLegalActions(s));
    expect(pay).toEqual(option(s, 0));
    s.players.P1!.life = 6;
    expect(basicAi(1)(s, getLegalActions(s))).toEqual(option(s, 1));
  });
});

describe('rules simplifications, part 59: “must be blocked if able” obeyed as far as possible, and Shark Typhoon’s cycle trigger', () => {
  /** "Must be blocked this turn if able" until end of turn (as Magitek Scythe gives it). */
  const mustBlock = (s: GameState, id: string) => { s.temporaryEffects.push({ source: id, affected: id, flags: ['mustBeBlocked'] }); };
  /** P1 attacks P2 with these, and P2 is to declare blockers. */
  const attack = (s: GameState, attackers: string[]): GameState => {
    s = goTo(s, 'declareAttackers');
    s = settle(act(s, { type: 'DeclareAttackers', player: 'P1', attacks: attackers.map((attacker) => ({ attacker, defender: 'P2' })) })).state;
    for (let i = 0; i < 6 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    expect(s.pending).toEqual({ kind: 'declareBlockers', player: 'P2' });
    return s;
  };
  const declare = (blocks: { blocker: string; attacker: string }[]): Action => ({ type: 'DeclareBlockers', player: 'P2', blocks });

  it('a creature that could block the Masamune’s creature must block it rather than another attacker', () => {
    let s = newGame();
    const masamune = put(s, 'P1', 'coeurl');
    put(s, 'P1', 'the-masamune', 'battlefield', { attachedTo: masamune });
    const other = put(s, 'P1', 'coeurl');
    const guard = put(s, 'P2', 'coeurl');
    s = attack(s, [masamune, other]);
    // Before: blocking the other attacker was fine, since no creature was left free to block it.
    expect(rejected(s, declare([{ blocker: guard, attacker: other }]))).toMatch(/must be blocked if able/);
    expect(rejected(s, declare([]))).toMatch(/must be blocked if able/);
    const listed = getLegalActions(s).filter((a) => a.type === 'DeclareBlockers');
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every((a) => a.type === 'DeclareBlockers' && a.blocks.some((b) => b.blocker === guard && b.attacker === masamune))).toBe(true);
    // The computer meets it too, and the board shows it.
    const ai = basicAi(1)(s, getLegalActions(s));
    expect(ai.type === 'DeclareBlockers' && ai.blocks.some((b) => b.attacker === masamune)).toBe(true);
    expect(JSON.stringify(viewFor(s, 'P2'))).toContain('"mustBeBlocked":true');
    s = act(s, declare([{ blocker: guard, attacker: masamune }]));
    expect(s.combat!.blocks).toEqual([{ blocker: guard, attacker: masamune }]);
  });

  it('with two such attackers, the blocks must meet as many requirements as any declaration could', () => {
    let s = newGame();
    const ground = put(s, 'P1', 'coeurl');
    put(s, 'P1', 'the-masamune', 'battlefield', { attachedTo: ground });
    const flier = put(s, 'P1', 'steelswarm-operator');
    const walker = put(s, 'P2', 'coeurl'); // can block only the ground creature
    const reacher = put(s, 'P2', 'lashwhip-predator'); // reach: can block either
    s = attack(s, [ground, flier]);
    mustBlock(s, flier);
    expect(rejected(s, declare([{ blocker: reacher, attacker: ground }]))).toMatch(/2 of the creatures that must be blocked can be, and this blocks 1/);
    expect(rejected(s, declare([{ blocker: reacher, attacker: flier }]))).toMatch(/must be blocked if able/);
    expect(rejected(s, declare([{ blocker: walker, attacker: ground }, { blocker: reacher, attacker: ground }]))).toMatch(/must be blocked if able/);
    expect(getLegalActions(s).every((a) => a.type !== 'DeclareBlockers' || a.blocks.length === 2)).toBe(true);
    s = act(s, declare([{ blocker: walker, attacker: ground }, { blocker: reacher, attacker: flier }]));
    expect(s.combat!.blocks).toHaveLength(2);
  });

  it('a menace creature that must be blocked takes two blockers away from another attacker', () => {
    let s = newGame();
    const sergeant = put(s, 'P1', 'lightning-security-sergeant'); // menace
    const other = put(s, 'P1', 'coeurl');
    const [c1, c2] = [put(s, 'P2', 'coeurl'), put(s, 'P2', 'coeurl')];
    s = attack(s, [sergeant, other]);
    mustBlock(s, sergeant);
    expect(rejected(s, declare([{ blocker: c1, attacker: other }]))).toMatch(/must be blocked if able/);
    s = act(s, declare([{ blocker: c1, attacker: sergeant }, { blocker: c2, attacker: sergeant }]));
    expect(s.combat!.blocks).toHaveLength(2);

    // With only one creature, it can't be blocked at all, so that creature may block the other attacker.
    let t = newGame();
    const sergeant2 = put(t, 'P1', 'lightning-security-sergeant');
    const other2 = put(t, 'P1', 'coeurl');
    const lone = put(t, 'P2', 'coeurl');
    t = attack(t, [sergeant2, other2]);
    mustBlock(t, sergeant2);
    t = act(t, declare([{ blocker: lone, attacker: other2 }]));
    expect(t.combat!.blocks).toHaveLength(1);
  });

  it('Shark Typhoon: cycling it triggers on its own, above the cycling ability, so the Shark comes before the draw', () => {
    let s = newGame();
    const typhoon = put(s, 'P1', 'shark-typhoon', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    const cycle = getLegalActions(s).find((a) => a.type === 'ActivateAbility' && a.card === typhoon && a.x === 2)!;
    expect(cycle).toBeDefined();
    s = act(s, cycle);
    expect(s.stack).toHaveLength(2);
    const top = s.stack.at(-1)!;
    expect(top.kind === 'ability' && top.from === 'trigger' && top.spec?.when).toBe('Cycled');
    expect(top.kind === 'ability' && top.spec ? triggerText(top.spec) : '').toMatch(/^When you cycle this card, create/);
    const sharks = (t: GameState) => t.players.P1!.battlefield.map((id) => t.cards[id]!).filter((c) => c.defId === 'shark-token-frc');
    s = act(act(s, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
    expect([sharks(s).length, s.players.P1!.hand.length, s.stack.length]).toEqual([1, 0, 1]);
    expect([powerOf(s, sharks(s)[0]!), toughnessOf(s, sharks(s)[0]!)]).toEqual([2, 2]);
    s = act(act(s, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
    expect([s.players.P1!.hand.length, s.stack.length]).toEqual([1, 0]);
    // Card data can't hold a "Cycled" trigger of its own: it goes in cyclingEffects.
    expect(validateCardDefinition({ ...CARD_DEFS['shark-typhoon']!, triggers: [{ when: 'Cycled', effects: [{ effect: 'DrawCards', amount: 1, target: 'You' }] }] }).join()).toMatch(/cyclingEffects/);
  });
});

describe('rules simplifications, part 60: Fact or Fiction lets you choose the opponent', () => {
  function castFactOrFiction(s: GameState): { s: GameState; fof: string; top: string[] } {
    const fof = put(s, 'P1', 'fact-or-fiction', 'hand');
    const top = ['despark', 'plains', 'island', 'brainsurge', 'sunfall'].reverse().map((id) => put(s, 'P1', id, 'library')).reverse();
    mana(s, 'P1', { U: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: fof });
    for (const p of ['P1', 'P2', 'P3']) s = act(s, { type: 'PassPriority', player: p });
    return { s, fof, top };
  }

  it('with two opponents, its controller chooses which one separates the revealed cards', () => {
    let { s, fof, top } = castFactOrFiction(newGame(3));
    expect(s.pending).toMatchObject({ kind: 'chooseOpponent', player: 'P1', opponents: ['P2', 'P3'], purpose: 'separate' });
    expect(getLegalActions(s).map((a) => a.type === 'ChooseOpponent' && a.opponent)).toEqual(['P2', 'P3']);
    expect(rejected(s, { type: 'ChooseOpponent', player: 'P1', opponent: 'P1' })).toMatch(/living opponent/);
    // P3, not the next opponent in turn order, splits them: Despark alone.
    s = act(s, { type: 'ChooseOpponent', player: 'P1', opponent: 'P3' });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P3', purpose: 'separatePiles', pileOwner: 'P1' });
    s = act(s, { type: 'ChooseCards', player: 'P3', cards: [top[0]!] });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'choosePile' });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [top[0]!] });
    expect(s.cards[top[0]!]!.zone).toBe('hand');
    for (const id of top.slice(1)) expect(s.cards[id]!.zone).toBe('graveyard');
    expect(s.cards[fof]!.zone).toBe('graveyard');
    expect(s.resolving).toBeFalsy();
  });

  it('the computer chooses an opponent too, and with one opponent there is nothing to choose', () => {
    let { s, top } = castFactOrFiction(newGame(3));
    const choice = basicAi(1)(s, getLegalActions(s));
    expect(choice).toMatchObject({ type: 'ChooseOpponent', player: 'P1' });
    s = act(s, choice);
    const splitter = (choice as Extract<Action, { type: 'ChooseOpponent' }>).opponent;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: splitter, purpose: 'separatePiles' });
    const ai = basicAi(1);
    for (let i = 0; i < 5 && s.resolving; i++) s = act(s, ai(s, getLegalActions(s)));
    expect(s.resolving).toBeFalsy();
    expect(top.filter((id) => s.cards[id]!.zone === 'hand').length + top.filter((id) => s.cards[id]!.zone === 'graveyard').length).toBe(5);

    let t = newGame();
    const fof = put(t, 'P1', 'fact-or-fiction', 'hand');
    for (let i = 0; i < 5; i++) put(t, 'P1', 'island', 'library');
    mana(t, 'P1', { U: 1, C: 3 });
    t = act(t, { type: 'CastSpell', player: 'P1', card: fof });
    t = act(act(t, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
    expect(t.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'separatePiles' });
  });

  it("online, only the caster is asked, and their choice comes back as the engine's action", () => {
    const { s } = castFactOrFiction(newGame(3));
    let n = 0;
    const book = new AliasBook(() => `a${n++}`);
    const update = playerUpdate(s, 'P1', book);
    expect(update.legal.filter((a) => a.type === 'ChooseOpponent')).toHaveLength(2);
    expect(playerUpdate(s, 'P2', new AliasBook(() => `b${n++}`)).legal).toEqual([]);
    const sent = update.legal.find((a) => a.type === 'ChooseOpponent' && a.opponent === 'P3')!;
    expect(resolveAction(sent, book)).toEqual({ type: 'ChooseOpponent', player: 'P1', opponent: 'P3' });
    const after = applyAction(s, resolveAction(sent, book));
    expect(after.ok && after.state.pending).toMatchObject({ kind: 'chooseCards', player: 'P3', purpose: 'separatePiles' });
  });
});

describe("rules simplifications, part 61: Inspirit's counters chosen as it resolves, and the Gingerbrute's mana cost", () => {
  const charge = (s: GameState, id: string) => s.cards[id]!.namedCounters?.charge ?? 0;
  function inspiritTrigger(target: string, s: GameState): GameState {
    s = goTo(s, 'main1');
    for (let i = 0; i < 4 && s.pending.kind === 'priority'; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    expect([s.step, s.pending.kind]).toEqual(['beginCombat', 'chooseTargets']);
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'card', card: target }] });
    // The trigger is on the stack with its target and no choice of counters yet.
    expect(s.stack).toHaveLength(1);
    expect(s.pending.kind).toBe('priority');
    return s;
  }

  it('the trigger goes on the stack with only its target; its controller chooses the counters as it resolves', () => {
    let s = newGame();
    put(s, 'P1', 'inspirit-flagship-vessel', 'battlefield', { namedCounters: { charge: 1 } });
    const brute = put(s, 'P1', 'gingerbrute-token-frc');
    s = inspiritTrigger(brute, s);
    const top = s.stack[0]!;
    expect(top.kind === 'ability' && top.spec ? triggerText(top.spec) : '').toMatch(/put your choice of a \+1\/\+1 counter or 2 charge counters on up to one other target artifact/);
    s = act(act(s, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', options: ['A +1/+1 counter', 'Two charge counters'], forResolution: 'counterChoice', onto: brute });
    expect(getLegalActions(s).map((a) => a.type === 'ChooseOption' && a.option)).toEqual(['A +1/+1 counter', 'Two charge counters']);
    expect(rejected(s, { type: 'ChooseOption', player: 'P1', option: 'Three charge counters' })).toMatch(/Choose one of/);
    s = act(s, { type: 'ChooseOption', player: 'P1', option: 'A +1/+1 counter' });
    expect([s.cards[brute]!.counters ?? 0, charge(s, brute), s.stack.length, s.pending.kind]).toEqual([1, 0, 0, 'priority']);
    expect(powerOf(s, s.cards[brute]!)).toBe(2);
  });

  it('with its target gone, or no target chosen, there is nothing to choose', () => {
    let s = newGame();
    put(s, 'P1', 'inspirit-flagship-vessel', 'battlefield', { namedCounters: { charge: 1 } });
    const brute = put(s, 'P1', 'gingerbrute-token-frc');
    s = inspiritTrigger(brute, s);
    moveCard({ s, ev: [] }, brute, 'exile');
    s = act(act(s, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
    expect([s.stack.length, s.pending.kind]).toEqual([0, 'priority']);

    let t = newGame();
    put(t, 'P1', 'inspirit-flagship-vessel', 'battlefield', { namedCounters: { charge: 1 } });
    t = goTo(t, 'beginCombat');
    // No other artifact: the trigger has no target ("up to one"), and resolves with nothing to choose.
    t = settle(t).state;
    expect(t.pending.kind).not.toBe('chooseOption');
  });

  it('the computer puts charge counters on a Spacecraft and a +1/+1 counter on an artifact creature', () => {
    const ai = basicAi(1);
    for (const [id, want] of [['uthros-research-craft', 'Two charge counters'], ['gingerbrute-token-frc', 'A +1/+1 counter']] as const) {
      let s = newGame();
      put(s, 'P1', 'inspirit-flagship-vessel', 'battlefield', { namedCounters: { charge: 1 } });
      const target = put(s, 'P1', id);
      s = inspiritTrigger(target, s);
      s = act(act(s, { type: 'PassPriority', player: 'P1' }), { type: 'PassPriority', player: 'P2' });
      expect(ai(s, getLegalActions(s))).toEqual({ type: 'ChooseOption', player: 'P1', option: want });
    }
    expect(validateCardDefinition({ ...CARD_DEFS['inspirit-flagship-vessel']!, triggers: [{ when: 'BeginCombat', effects: [{ effect: 'DrawCards', amount: 1, target: 'You', orCounters: { counter: 'charge', amount: 2 } }] }] }).join()).toMatch(/only for AddCounters/);
    expect(validateCardDefinition({ ...CARD_DEFS['inspirit-flagship-vessel']!, triggers: [{ when: 'BeginCombat', effects: [{ effect: 'AddCounters', amount: 1, target: 'TargetPermanent', orCounters: { amount: 1 } }] }] }).join()).toMatch(/must differ/);
  });

  it("the Gingerbrute token's mana cost is {1}: mana value 1, still colorless", () => {
    const s = newGame();
    const brute = put(s, 'P1', 'gingerbrute-token-frc');
    expect(CARD_DEFS['gingerbrute-token-frc']!.manaCost).toBe('{1}');
    expect(objectManaValue(s, s.cards[brute]!)).toBe(1);
    expect(matchesObject(s, { types: ['artifact'], manaValueAtMost: 0 }, s.cards[brute]!, { controller: 'P1' })).toBe(false);
    expect(matchesObject(s, { types: ['artifact'], manaValueAtMost: 1 }, s.cards[brute]!, { controller: 'P1' })).toBe(true);
    expect(currentDefinition(s, s.cards[brute]!).colors).toEqual([]);
    expect(validateCardDefinition(CARD_DEFS['gingerbrute-token-frc']!)).toEqual([]);
  });
});

describe('rules simplifications, part 62: revealed cards are seen by everyone (Satyr Wayfinder, Atraxa, Oracle of Mul Daya)', () => {
  it('Satyr Wayfinder reveals the top four: every player sees them while its controller chooses, and the log names them', () => {
    let s = newGame(3);
    const satyr = put(s, 'P1', 'satyr-wayfinder', 'hand');
    const top = ['coeurl', 'forest', 'coeurl', 'island'].map((id) => put(s, 'P1', id, 'library')).reverse();
    const deeper = s.players.P1!.library[4]!;
    mana(s, 'P1', { G: 1, C: 1 });
    const { state, events } = actWithEvents(s, { type: 'CastSpell', player: 'P1', card: satyr });
    s = state;
    // The cast resolves through settle-free passes: the enter trigger asks P1 to choose.
    let all = [...events];
    for (let i = 0; i < 8 && s.pending.kind === 'priority'; i++) {
      const next = actWithEvents(s, { type: 'PassPriority', player: s.pending.player });
      s = next.state;
      all = [...all, ...next.events];
    }
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'lookTop', revealed: true });
    expect(all.filter((e) => e.type === 'CardRevealed').map((e) => e.type === 'CardRevealed' && e.card)).toEqual(top);
    for (const viewer of ['P2', 'P3']) {
      expect(top.every((id) => visibleCards(s, viewer).has(id))).toBe(true);
      expect(top.every((id) => viewFor(s, viewer).cards[id])).toBe(true);
      expect(visibleCards(s, viewer).has(deeper)).toBe(false);
    }
    // Online, the other players get the reveals with the cards' names, and the log says what was revealed.
    let n = 0;
    const theirs = playerUpdate(s, 'P2', new AliasBook(() => `a${n++}`), all);
    const shown = theirs.events.filter((e) => e.type === 'CardRevealed');
    expect(shown.map((e) => e.type === 'CardRevealed' && e.defId)).toEqual(['island', 'coeurl', 'forest', 'coeurl']);
    expect(describeEvent(s, all.find((e) => e.type === 'CardRevealed')!, 'P2')).toBe('  P1 reveals Island.');
    expect(describeEvent(s, all.find((e) => e.type === 'CardRevealed')!, 'P1')).toBe('  You reveal Island.');
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [top[0]!] });
    expect(s.cards[top[0]!]!.zone).toBe('hand');
    // Revealed on its way into the hand, the land stays known there (part 64: across the whole resolution).
    expect(visibleCards(s, 'P2').has(top[0]!)).toBe(true);
    expect(viewFor(s, 'P3').players.P1!.revealedHand).toEqual([top[0]!]);
    expect(triggerText(CARD_DEFS['satyr-wayfinder']!.triggers![0]!)).toMatch(/reveal the top 4 cards of your library; you may put one land into your hand, and the rest into your graveyard/);
  });

  it('Atraxa reveals the top ten as it enters', () => {
    let s = newGame();
    const atraxa = put(s, 'P1', 'atraxa-grand-unifier', 'hand');
    mana(s, 'P1', { G: 1, W: 1, U: 1, B: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: atraxa });
    let revealed = 0;
    for (let i = 0; i < 8 && s.pending.kind === 'priority'; i++) {
      const next = actWithEvents(s, { type: 'PassPriority', player: s.pending.player });
      s = next.state;
      revealed += next.events.filter((e) => e.type === 'CardRevealed').length;
    }
    expect(revealed).toBe(10);
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', revealed: true });
  });

  it("Oracle of Mul Daya: its controller's library top is revealed to everyone, and only the top", () => {
    let s = newGame(3);
    const second = put(s, 'P1', 'island', 'library');
    const top = put(s, 'P1', 'forest', 'library');
    expect(visibleCards(s, 'P2').has(top)).toBe(false);
    expect(viewFor(s, 'P2').players.P1!.revealedTop).toBeUndefined();
    const oracle = put(s, 'P1', 'oracle-of-mul-daya');
    for (const viewer of ['P1', 'P2', 'P3']) {
      expect(visibleCards(s, viewer).has(top)).toBe(true);
      expect(visibleCards(s, viewer).has(second)).toBe(false);
      expect(viewFor(s, viewer).players.P1!.revealedTop).toBe(top);
      expect(viewFor(s, viewer).cards[top]).toBeDefined();
    }
    // Its controller still sees it as the card they may play.
    expect(viewFor(s, 'P1').players.P1!.libraryTop).toBe(top);
    // Online, the other players get it by alias, with its name.
    let n = 0;
    const theirs = playerUpdate(s, 'P2', new AliasBook(() => `a${n++}`));
    const alias = theirs.view.players.P1!.revealedTop!;
    expect(alias).toBeDefined();
    expect(alias).not.toBe(top);
    expect(theirs.state.cards[alias]!.defId).toBe('forest');
    // Playing the top card reveals the next one.
    s = act(s, { type: 'PlayLand', player: 'P1', card: top });
    expect(viewFor(s, 'P3').players.P1!.revealedTop).toBe(second);
    // Without the Oracle, it's hidden again.
    moveCard({ s, ev: [] }, oracle, 'graveyard');
    expect(visibleCards(s, 'P2').has(second)).toBe(false);
    expect(viewFor(s, 'P2').players.P1!.revealedTop).toBeUndefined();
    expect(validateCardDefinition({ id: 'x', name: 'x', types: ['sorcery'], manaCost: '{1}', effects: [{ effect: 'DrawCards', amount: 1, target: 'You', revealTop: true }] }).join()).toMatch(/revealTop is only for LookAtTopPutMatching and PutTopCardIfLand/);
  });
});

describe('rules simplifications, part 63: "you may reveal a card from among them and put it into your hand"', () => {
  it('Commune with Beavers: only the card taken is revealed, to every player, and the log names it', () => {
    let s = newGame(3);
    const bolt = put(s, 'P1', 'lightning-bolt', 'library');
    const ring = put(s, 'P1', 'sol-ring', 'library');
    const bolt2 = put(s, 'P1', 'lightning-bolt', 'library');
    const spell = put(s, 'P1', 'commune-with-beavers', 'hand');
    mana(s, 'P1', { G: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: spell })).state;
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'lookTop', cards: [ring], revealTaken: true });
    // Only looked at so far: the other players don't see the three cards.
    expect([bolt, ring, bolt2].some((id) => visibleCards(s, 'P2').has(id))).toBe(false);
    const { state, events } = actWithEvents(s, { type: 'ChooseCards', player: 'P1', cards: [ring] });
    expect(events.filter((e) => e.type === 'CardRevealed').map((e) => e.type === 'CardRevealed' && e.card)).toEqual([ring]);
    let n = 0;
    const theirs = playerUpdate(state, 'P3', new AliasBook(() => `a${n++}`), events);
    expect(theirs.events.filter((e) => e.type === 'CardRevealed').map((e) => e.type === 'CardRevealed' && e.defId)).toEqual(['sol-ring']);
    expect(describeEvent(state, events.find((e) => e.type === 'CardRevealed')!, 'P3')).toBe('  P1 reveals Sol Ring.');
    expect(state.cards[ring]!.zone).toBe('hand');
    expect(viewFor(state, 'P2').players.P1!.revealedHand).toEqual([ring]);
    expect(triggerText({ when: 'EntersBattlefield', effects: CARD_DEFS['commune-with-beavers']!.effects! })).toMatch(/you may reveal and put one/);
  });

  it("taking nothing reveals nothing; Zimone's Experiment reveals both cards it takes", () => {
    let s = newGame();
    put(s, 'P1', 'sol-ring', 'library');
    const spell = put(s, 'P1', 'commune-with-beavers', 'hand');
    mana(s, 'P1', { G: 1 });
    s = settle(act(s, { type: 'CastSpell', player: 'P1', card: spell })).state;
    expect(actWithEvents(s, { type: 'ChooseCards', player: 'P1', cards: [] }).events.some((e) => e.type === 'CardRevealed')).toBe(false);

    let t = newGame();
    const land = put(t, 'P1', 'forest', 'library');
    const beast = put(t, 'P1', 'rank-rat', 'library');
    const ze = put(t, 'P1', 'zimones-experiment', 'hand');
    mana(t, 'P1', { G: 1, C: 3 });
    t = settle(act(t, { type: 'CastSpell', player: 'P1', card: ze, targets: [] })).state;
    const taken = actWithEvents(t, { type: 'ChooseCards', player: 'P1', cards: [land, beast] });
    expect(taken.events.filter((e) => e.type === 'CardRevealed').map((e) => e.type === 'CardRevealed' && e.card)).toEqual([land, beast]);
    expect([taken.state.cards[land]!.zone, taken.state.cards[beast]!.zone]).toEqual(['battlefield', 'hand']);
  });

  it('card data: every look-at effect that reveals says so, as its Oracle text does', () => {
    const problems: string[] = [];
    for (const c of Object.values(CARD_DEFS)) {
      if (c.notBuilt) continue;
      const looks: { revealTop?: boolean; revealTaken?: boolean }[] = [];
      const stack: unknown[] = [c];
      while (stack.length) {
        const x = stack.pop();
        if (Array.isArray(x)) stack.push(...x);
        else if (x && typeof x === 'object') {
          if ((x as { effect?: string }).effect === 'LookAtTopPutMatching') looks.push(x as { revealTop?: boolean; revealTaken?: boolean });
          stack.push(...Object.values(x));
        }
      }
      if (looks.length !== 1) continue;
      const text = SCRYFALL[c.id]?.oracleText ?? '';
      const top = /\breveal the top\b/i.test(text);
      const taken = /\blook at the top\b[^\n]*\byou may reveal\b/i.test(text);
      if (!!looks[0]!.revealTop !== top) problems.push(`${c.id}: revealTop should be ${top}`);
      if (!!looks[0]!.revealTaken !== taken) problems.push(`${c.id}: revealTaken should be ${taken}`);
    }
    expect(problems).toEqual([]);
  });
});

describe('rules simplifications, part 64: "search your library for a card, reveal it" reveals it', () => {
  const revealedIn = (events: readonly GameEvent[]) => events.flatMap((e) => (e.type === 'CardRevealed' ? [e.card] : []));

  it('Ranger-Captain of Eos reveals the creature card it finds to every player', () => {
    let s = newGame(3);
    const one = put(s, 'P1', 'magitek-infantry', 'library');
    put(s, 'P1', 'magitek-infantry', 'library');
    const captain = put(s, 'P1', 'ranger-captain-of-eos', 'hand');
    mana(s, 'P1', { W: 2, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: captain });
    for (let i = 0; i < 12 && s.pending.kind !== 'chooseCards'; i++) {
      const p = s.pending;
      if (p.kind === 'priority') s = act(s, { type: 'PassPriority', player: p.player });
      else if (p.kind === 'decide') s = act(s, { type: 'Decide', player: p.player, accept: true });
      else s = act(s, getLegalActions(s)[0]!);
    }
    expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P1', purpose: 'search', revealTaken: true });
    // The search itself is private.
    expect(visibleCards(s, 'P2').has(one)).toBe(false);
    const { state, events } = actWithEvents(s, { type: 'ChooseCards', player: 'P1', cards: [one] });
    expect(revealedIn(events)).toEqual([one]);
    let n = 0;
    const theirs = playerUpdate(state, 'P3', new AliasBook(() => `a${n++}`), events);
    expect(theirs.events.filter((e) => e.type === 'CardRevealed').map((e) => e.type === 'CardRevealed' && e.defId)).toEqual(['magitek-infantry']);
    expect(describeEvent(state, events.find((e) => e.type === 'CardRevealed')!, 'P2')).toBe('  P1 reveals Magitek Infantry.');
    // Revealed on its way into P1's hand, it stays known to everyone there (shown face up), until it leaves.
    expect(state.cards[one]!.zone).toBe('hand');
    expect(visibleCards(state, 'P2').has(one)).toBe(true);
    expect(viewFor(state, 'P2').players.P1!.revealedHand).toEqual([one]);
  });

  it("landcycling reveals the land it finds; Cultivate reveals both; a search that doesn't say so reveals nothing", () => {
    let s = newGame();
    put(s, 'P1', 'plains', 'library');
    const barrens = put(s, 'P1', 'ash-barrens', 'hand');
    mana(s, 'P1', { C: 1 });
    const cycled = cast(s, { type: 'ActivateAbility', player: 'P1', card: barrens, ability: 0, targets: [] });
    expect(revealedIn(cycled.events).map((id) => cycled.state.cards[id]!.defId)).toEqual(['plains']);

    let t = newGame();
    put(t, 'P1', 'forest', 'library');
    put(t, 'P1', 'plains', 'library');
    const cultivate = put(t, 'P1', 'cultivate', 'hand');
    mana(t, 'P1', { G: 1, C: 2 });
    const grown = cast(t, { type: 'CastSpell', player: 'P1', card: cultivate });
    expect(revealedIn(grown.events)).toHaveLength(2);

    // Evolving Wilds' search (onto the battlefield, no "reveal") has no reveal event.
    let u = newGame();
    put(u, 'P1', 'forest', 'library');
    const wilds = put(u, 'P1', 'evolving-wilds');
    const cracked = cast(u, { type: 'ActivateAbility', player: 'P1', card: wilds, ability: 0, targets: [] });
    expect(revealedIn(cracked.events)).toEqual([]);
    expect(validateCardDefinition({ id: 'x', name: 'x', types: ['sorcery'], manaCost: '{1}', effects: [{ effect: 'DrawCards', amount: 1, target: 'You', revealFound: true }] }).join()).toMatch(/revealFound is only for/);
  });

  it('card data: every search that reveals says so, as its Oracle text does', () => {
    const problems: string[] = [];
    for (const c of Object.values(CARD_DEFS)) {
      if (c.notBuilt) continue;
      const searches: { effect: string; revealFound?: boolean }[] = [];
      const stack: unknown[] = [c];
      while (stack.length) {
        const x = stack.pop();
        if (Array.isArray(x)) stack.push(...x);
        else if (x && typeof x === 'object') {
          const e = (x as { effect?: string }).effect;
          if (e === 'SearchLibraryToHand' || e === 'SearchLibraryToBattlefield' || e === 'SearchLibraryToTop') searches.push(x as { effect: string; revealFound?: boolean });
          stack.push(...Object.values(x));
        }
      }
      if (searches.length === 0) continue;
      // Without the landcycling reminder text, which the engine reveals on its own.
      const text = (SCRYFALL[c.id]?.oracleText ?? '').replace(/\([^)]*\)/g, '');
      const reveals = text.split(/(?<=\.)\s/).some((sentence) => /search (your|their) library\b/i.test(sentence) && /\breveal (it|them|those cards|that card)\b/i.test(sentence));
      const flagged = searches.filter((e) => e.revealFound).length;
      if (reveals && flagged !== searches.length) problems.push(`${c.id}: ${searches.length - flagged} search(es) without revealFound`);
      if (!reveals && flagged > 0) problems.push(`${c.id}: revealFound but its text doesn't reveal`);
    }
    expect(problems).toEqual([]);
  });
});

describe('rules simplifications, part 65: Phyrexian mana may be paid with life even with the mana there', () => {
  it("Tezzeret's Gambit: with {U} in the pool, you may still pay 2 life for {U/P} and keep the blue mana", () => {
    let s = newGame();
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    const life = s.players.P1!.life;
    mana(s, 'P1', { U: 1, C: 3 });
    const casts = getLegalActions(s).filter((a): a is Extract<Action, { type: 'CastSpell' }> => a.type === 'CastSpell' && a.card === spell);
    expect(casts.map((a) => a.lifeForPhyrexian ?? null)).toEqual([null, { U: 1 }]);
    // The menu offers both ways.
    const plays = playableCards(s, 'P1').filter((p) => p.card === spell);
    expect(plays.map((p) => p.detail ?? '')).toEqual(['', ', paying 2 life for {U}']);
    s = cast(s, { type: 'CastSpell', player: 'P1', card: spell, lifeForPhyrexian: { U: 1 } }).state;
    expect(s.players.P1!.life).toBe(life - 2);
    expect(s.players.P1!.manaPool.U).toBe(1);
    expect(s.players.P1!.manaPool.C).toBe(0);
    // Without the choice, the mana pays it as before.
    const again = put(s, 'P1', 'tezzerets-gambit', 'hand');
    mana(s, 'P1', { C: 3 });
    s = cast(s, { type: 'CastSpell', player: 'P1', card: again }).state;
    expect(s.players.P1!.life).toBe(life - 2);
    expect(s.players.P1!.manaPool.U).toBe(0);
  });

  it('only as many symbols as the cost has, of its colors, with the life to pay', () => {
    const s = newGame();
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    mana(s, 'P1', { U: 2, B: 1, C: 3 });
    for (const lifeForPhyrexian of [{ U: 2 }, { W: 1 }, { U: -1 }, { U: 0.5 }] as Record<string, number>[]) {
      expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, lifeForPhyrexian })).toMatch(/Phyrexian/);
    }
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, lifeForPhyrexian: { B: 1 } as Record<string, number> })).toBeTruthy();
    s.players.P1!.life = 1;
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, lifeForPhyrexian: { U: 1 } })).toMatch(/Phyrexian/);
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === spell && a.lifeForPhyrexian)).toBe(false);
    // Choosing 0 means the mana pays: with no blue, that can't be done.
    s.players.P1!.life = 20;
    s.players.P1!.manaPool.U = 0;
    expect(rejected(s, { type: 'CastSpell', player: 'P1', card: spell, lifeForPhyrexian: { U: 0 } })).toBeTruthy();
  });

  it("Tekuthal's {1}{U/P}{U/P}: pay 2 or 4 life even with the blue mana there", () => {
    for (const k of [1, 2] as const) {
      let s = newGame();
      const tek = put(s, 'P1', 'tekuthal-inquiry-dominus');
      put(s, 'P1', 'coeurl', 'battlefield', { counters: 3 });
      const life = s.players.P1!.life;
      mana(s, 'P1', { U: 2, C: 1 });
      const ways = getLegalActions(s).filter((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && a.card === tek);
      expect(ways.map((a) => a.lifeForPhyrexian ?? null)).toEqual([null, { U: 1 }, { U: 2 }]);
      expect(playableCards(s, 'P1').filter((p) => p.card === tek && p.kind === 'ability').map((p) => p.detail ?? '')).toEqual(['', ', paying 2 life for {U}', ', paying 4 life for {U}']);
      s = cast(s, { type: 'ActivateAbility', player: 'P1', card: tek, ability: 0, lifeForPhyrexian: { U: k } }).state;
      expect(s.players.P1!.life).toBe(life - 2 * k);
      expect(s.players.P1!.manaPool.U).toBe(k);
      expect(s.cards[tek]!.namedCounters?.indestructible).toBe(1);
    }
  });
});

describe('rules simplifications, part 66: dredge replaces any draw', () => {
  /** Casts P1's spell and passes priority around until it resolves (or someone is asked something). */
  const castAndPass = (s: GameState, action: Action) => {
    s = act(s, action);
    for (const pid of s.turnOrder) s = act(s, { type: 'PassPriority', player: pid });
    return s;
  };
  const dredgeAsk = (s: GameState) => (s.pending.kind === 'chooseCards' && s.pending.purpose === 'dredge' ? { player: s.pending.player, cards: s.pending.cards } : null);

  it("Tezzeret's Gambit: dredge instead of the first draw; the second is drawn", () => {
    let s = newGame();
    const salvage = put(s, 'P1', 'dakmor-salvage', 'graveyard');
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    const top = s.players.P1!.library.slice(0, 3);
    const [hand, drawn] = [s.players.P1!.hand.length, s.players.P1!.cardsDrawnThisTurn ?? 0];
    s = castAndPass(s, { type: 'CastSpell', player: 'P1', card: spell });
    // Asked before the first card is drawn: the spell is still on the stack.
    expect(dredgeAsk(s)).toEqual({ player: 'P1', cards: [salvage] });
    expect(s.stack.length).toBe(1);
    expect(basicAi(1)(s, getLegalActions(s))?.type).toBe('ChooseCards');
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [salvage] })).state;
    expect(s.cards[salvage]!.zone).toBe('hand');
    expect(top.map((id) => s.cards[id]!.zone)).toEqual(['graveyard', 'graveyard', 'hand']);
    expect(s.players.P1!.hand.length).toBe(hand - 1 + 2);
    expect(s.players.P1!.cardsDrawnThisTurn ?? 0).toBe(drawn + 1);
    expect([s.replayAfterChoice, s.dredgeChoices]).toEqual([undefined, undefined]);
  });

  it('drawing the first card asks again for the second, while the card is still there', () => {
    let s = newGame();
    const salvage = put(s, 'P1', 'dakmor-salvage', 'graveyard');
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    const top = s.players.P1!.library.slice(0, 3);
    s = castAndPass(s, { type: 'CastSpell', player: 'P1', card: spell });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [] });
    expect(dredgeAsk(s)).toEqual({ player: 'P1', cards: [salvage] });
    expect(rejected(s, { type: 'ChooseCards', player: 'P2', cards: [] })).toMatch(/not choosing/);
    expect(rejected(s, { type: 'ChooseCards', player: 'P1', cards: [top[0]!] })).toMatch(/one card to dredge/);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [salvage] })).state;
    expect([s.cards[salvage]!.zone, ...top.map((id) => s.cards[id]!.zone)]).toEqual(['hand', 'hand', 'graveyard', 'graveyard']);
  });

  it('dredge 2 needs two cards in the library (rule 702.52b)', () => {
    let s = newGame();
    const salvage = put(s, 'P1', 'dakmor-salvage', 'graveyard');
    const spell = put(s, 'P1', 'tezzerets-gambit', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    for (const id of s.players.P1!.library.slice(2)) s.cards[id]!.zone = 'exile';
    s.players.P1!.exile.push(...s.players.P1!.library.slice(2));
    s.players.P1!.library = s.players.P1!.library.slice(0, 2);
    const [a, b] = s.players.P1!.library;
    s = castAndPass(s, { type: 'CastSpell', player: 'P1', card: spell });
    expect(dredgeAsk(s)).toEqual({ player: 'P1', cards: [salvage] });
    // Drawing the first leaves one card: the second draw isn't asked about.
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [] })).state;
    expect([s.cards[a!]!.zone, s.cards[b!]!.zone, s.cards[salvage]!.zone]).toEqual(['hand', 'hand', 'graveyard']);
  });

  it("another player's draw from your spell (Deep Analysis): they choose; the caster never sees the held action", () => {
    let s = newGame();
    const salvage = put(s, 'P2', 'dakmor-salvage', 'graveyard');
    const spell = put(s, 'P1', 'deep-analysis', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    const hand = s.players.P2!.hand.length;
    s = castAndPass(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [{ kind: 'player', player: 'P2' }] });
    expect(dredgeAsk(s)).toEqual({ player: 'P2', cards: [salvage] });
    const update = playerUpdate(s, 'P1', new AliasBook((() => { let n = 0; return () => `a${n++}`; })()));
    expect(JSON.stringify(update)).not.toContain('replayAfterChoice');
    expect(update.view.pending.kind).toBe('chooseCards');
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [salvage] })).state;
    expect(s.cards[salvage]!.zone).toBe('hand');
    expect(s.players.P2!.hand.length).toBe(hand + 2);
    expect(s.cards[spell]!.zone).toBe('graveyard');
  });

  it('a player who leaves while it asks: the game goes back to before that action, and it asks again', () => {
    let s = newGame(3);
    const salvage = put(s, 'P2', 'dakmor-salvage', 'graveyard');
    const spell = put(s, 'P1', 'deep-analysis', 'hand');
    mana(s, 'P1', { U: 1, C: 3 });
    s = castAndPass(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [{ kind: 'player', player: 'P2' }] });
    expect(dredgeAsk(s)).toEqual({ player: 'P2', cards: [salvage] });
    s = act(s, { type: 'Concede', player: 'P3' });
    expect([s.pending.kind, s.replayAfterChoice, s.stack.length]).toEqual(['priority', undefined, 1]);
    while (s.pending.kind === 'priority' && s.stack.length > 0) s = act(s, { type: 'PassPriority', player: s.pending.player });
    expect(dredgeAsk(s)).toEqual({ player: 'P2', cards: [salvage] });
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [salvage] })).state;
    expect(s.cards[salvage]!.zone).toBe('hand');
  });
});

describe('rules simplifications, part 67: Soul of Windgrace chooses its land card as the ability resolves', () => {
  const soulTriggers = () => CARD_DEFS['soul-of-windgrace']!.triggers!;
  const choiceOf = (s: GameState) => (s.pending.kind === 'chooseCards' && s.pending.purpose === 'battlefield' ? s.pending : null);

  it('the enter trigger targets nothing; as it resolves, any land card in any graveyard may be chosen, even one put there in response', () => {
    let s = newGame();
    const soul = put(s, 'P1', 'soul-of-windgrace', 'hand');
    const mine = put(s, 'P1', 'forest', 'graveyard');
    put(s, 'P2', 'sol-ring', 'graveyard');
    mana(s, 'P1', { B: 1, R: 1, G: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: soul });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    // On the stack with no target.
    const top = s.stack.at(-1)!;
    expect(top.kind).toBe('ability');
    expect(top.targets).toEqual([]);
    expect(top.kind === 'ability' && top.spec ? triggerText(top.spec) : '').toMatch(/you may put a land card from a graveyard onto the battlefield tapped under your control/);
    // A land card that reaches a graveyard after the trigger went on the stack can still be chosen.
    const late = put(s, 'P2', 'mountain', 'graveyard');
    s = act(s, { type: 'PassPriority', player: s.pending.kind === 'priority' ? s.pending.player : 'P1' });
    while (s.pending.kind === 'priority' && s.stack.length) s = act(s, { type: 'PassPriority', player: s.pending.player });
    const choice = choiceOf(s);
    expect(choice && [choice.player, [...choice.cards].sort(), choice.min, choice.max, choice.enterTapped]).toEqual(['P1', [mine, late].sort(), 0, 1, true]);
    // "You may": choosing none puts nothing onto the battlefield.
    const none = act(s, { type: 'ChooseCards', player: 'P1', cards: [] });
    expect([none.cards[mine]!.zone, none.cards[late]!.zone]).toEqual(['graveyard', 'graveyard']);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [late] })).state;
    expect([s.cards[late]!.zone, s.cards[late]!.controller, s.cards[late]!.tapped, s.cards[late]!.owner]).toEqual(['battlefield', 'P1', true, 'P2']);
  });

  it('the attack trigger asks the same way; with no land card in any graveyard, nothing is asked', () => {
    let s = newGame();
    const soul = put(s, 'P1', 'soul-of-windgrace');
    s.cards[soul]!.summoningSick = false;
    s = goTo(s, 'declareAttackers');
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: soul, defender: 'P2' }] });
    while (s.pending.kind === 'priority' && s.stack.length) s = act(s, { type: 'PassPriority', player: s.pending.player });
    expect(choiceOf(s)).toBeNull();
    expect(s.cards[soul]!.zone).toBe('battlefield');
    expect(soulTriggers().map((t) => t.when)).toEqual(['EntersBattlefield', 'Attacks']);
    expect(soulTriggers().every((t) => t.effects.every((e) => e.chooseOnResolution && e.fromAnyGraveyard && e.target === 'You'))).toBe(true);
  });

  it('card validation: chooseOnResolution and fromAnyGraveyard only where they apply', () => {
    const base = { id: 'x', name: 'x', types: ['sorcery'] as const, manaCost: '{1}' };
    expect(validateCardDefinition({ ...base, types: ['sorcery'], effects: [{ effect: 'DrawCards', amount: 1, target: 'You', chooseOnResolution: true }] }).join()).toMatch(/chooseOnResolution is only for/);
    expect(validateCardDefinition({ ...base, types: ['sorcery'], effects: [{ effect: 'ReturnToBattlefield', target: 'You', chooseOnResolution: true, filter: { types: ['land'] } }] }).join()).toMatch(/needs target You, underYourControl/);
    expect(validateCardDefinition({ ...base, types: ['sorcery'], effects: [{ effect: 'ReturnToBattlefield', target: 'TargetCardInGraveyard', fromAnyGraveyard: true }] }).join()).toMatch(/fromAnyGraveyard is only for/);
    expect(validateCardDefinition(CARD_DEFS['soul-of-windgrace']!)).toEqual([]);
  });
});

describe('a player leaving while a land asks "pay 2 life / reveal" as it enters', () => {
  /** P1 casts Nature's Lore in a three-player game, finds Breeding Pool and is asked whether to pay 2 life. */
  const setup = () => {
    let s = newGame(3);
    const lore = put(s, 'P1', 'natures-lore', 'hand');
    const pool = put(s, 'P1', 'breeding-pool', 'library');
    mana(s, 'P1', { G: 1, C: 1 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: lore });
    for (let i = 0; i < 6 && s.pending.kind === 'priority' && s.stack.length > 0; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool] });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: pool });
    return { s, pool };
  };

  it('another player leaves: the game goes back to before that action, and it asks again', () => {
    let { s, pool } = setup();
    s = act(s, { type: 'Concede', player: 'P3' });
    expect(s.players.P3!.eliminated).toBe(true);
    expect([s.pending.kind, s.pending.kind === 'chooseCards' && s.pending.purpose, s.replayAfterChoice, s.landEntryChoices]).toEqual(['chooseCards', 'search', undefined, undefined]);
    expect(s.cards[pool]!.zone).toBe('library');
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [pool] });
    expect(s.pending).toMatchObject({ kind: 'chooseOption', player: 'P1', card: pool });
    s = settle(act(s, { type: 'ChooseOption', player: 'P1', option: 'Pay 2 life' })).state;
    expect([s.cards[pool]!.zone, s.cards[pool]!.tapped, s.players.P1!.life]).toEqual(['battlefield', false, 18]);
  });

  it('the player being asked leaves: the game doesn’t wait on them', () => {
    let { s } = setup();
    s = act(s, { type: 'Concede', player: 'P1' });
    expect(s.players.P1!.eliminated).toBe(true);
    expect(s.replayAfterChoice).toBeUndefined();
    expect('player' in s.pending && s.pending.player).not.toBe('P1');
    expect(s.pending.kind).toBe('priority');
    // The game goes on.
    s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    expect(s.pending.kind).not.toBe('gameOver');
  });
});

describe('rules simplifications, part 69: The Mycosynth Gardens targets only an artifact with mana value X', () => {
  const setup = () => {
    const s = newGame();
    const gardens = put(s, 'P1', 'the-mycosynth-gardens');
    const ring = put(s, 'P1', 'sol-ring');
    const stone = put(s, 'P1', 'mind-stone');
    const sphere = put(s, 'P1', 'commanders-sphere');
    return { s, gardens, ring, stone, sphere };
  };
  const activations = (s: GameState, gardens: string) =>
    getLegalActions(s).filter((a): a is Extract<Action, { type: 'ActivateAbility' }> => a.type === 'ActivateAbility' && a.card === gardens);

  it('the legal actions pair each X with the artifacts of that mana value', () => {
    const { s, gardens, ring, stone, sphere } = setup();
    mana(s, 'P1', { C: 3 });
    const pairs = activations(s, gardens).map((a) => [a.x, (a.targets ?? []).map((t) => (t.kind === 'card' ? t.card : '?'))]);
    expect(pairs).toEqual([[1, [ring]], [2, [stone]], [3, [sphere]]]);
  });

  it('activating checks the target against X; the matching artifact is copied', () => {
    let { s, gardens, ring, stone } = setup();
    mana(s, 'P1', { C: 2 });
    expect(rejected(s, { type: 'ActivateAbility', player: 'P1', card: gardens, ability: 0, x: 2, targets: [{ kind: 'card', card: ring }] })).toMatch(/target/i);
    expect(s.players.P1!.manaPool.C).toBe(2);
    s = cast(s, { type: 'ActivateAbility', player: 'P1', card: gardens, ability: 0, x: 2, targets: [{ kind: 'card', card: stone }] }).state;
    expect(currentDefinition(s, s.cards[gardens]!).name).toBe('Mind Stone');
  });

  it('a target whose mana value is no longer X when it resolves: the ability does nothing (rule 608.2b)', () => {
    let { s, gardens, stone } = setup();
    mana(s, 'P1', { C: 2 });
    s = act(s, { type: 'ActivateAbility', player: 'P1', card: gardens, ability: 0, x: 2, targets: [{ kind: 'card', card: stone }] });
    // Its mana value changes in response (as a copy effect would make it): same object, mana value 3.
    s.cards[stone]!.defId = 'commanders-sphere';
    expect(s.cards[stone]!.zone).toBe('battlefield');
    s = settle(s).state;
    expect(currentDefinition(s, s.cards[gardens]!).name).toBe('The Mycosynth Gardens');
    expect(CARD_DEFS['the-mycosynth-gardens']!.activated![0]!.effects[0]!.filter?.manaValueIsX).toBe(true);
  });
});

describe('rules simplifications, part 71: Conspiracy Theorist chooses which card; Braids can sacrifice a planeswalker', () => {
  /** Passes priority until a card choice or a "you may" is asked. */
  const untilAsked = (s: GameState): GameState => {
    for (let i = 0; i < 30 && s.pending.kind !== 'chooseCards' && s.pending.kind !== 'decide'; i++) s = act(s, getLegalActions(s).find((a) => a.type === 'PassPriority') ?? getLegalActions(s)[0]!);
    return s;
  };
  /** P1 controls Conspiracy Theorist and casts Faithless Looting, discarding these two cards. */
  const looting = (cards: (s: GameState) => [string, string]) => {
    let s = newGame();
    put(s, 'P1', 'conspiracy-theorist', 'battlefield', { summoningSick: false });
    const loot = put(s, 'P1', 'faithless-looting', 'hand');
    const [a, b] = cards(s);
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1 });
    s = act(s, getLegalActions(s).find((x) => x.type === 'CastSpell' && x.card === loot)!);
    s = untilAsked(s);
    expect(s.pending.kind === 'chooseCards' && s.pending.purpose).toBe('discard');
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [a, b] });
    s = untilAsked(s);
    // "You may exile one of them": yes.
    expect(s.pending.kind).toBe('decide');
    s = act(s, { type: 'Decide', player: 'P1', accept: true });
    return { s, a, b };
  };

  it('with two nonland cards discarded, the player chooses which one to exile and may cast it this turn', () => {
    let { s, a: bolt, b: bontu } = looting((s) => [put(s, 'P1', 'lightning-bolt', 'hand'), put(s, 'P1', 'god-eternal-bontu', 'hand')]);
    const p = s.pending;
    expect(p.kind === 'chooseCards' && [p.purpose, [...p.cards].sort(), p.min, p.max, p.exileToPlayThisTurn]).toEqual(['exileFromGraveyard', [bolt, bontu].sort(), 1, 1, { castOnly: true }]);
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [bolt] })).state;
    expect([s.cards[bolt]!.zone, s.cards[bontu]!.zone]).toEqual(['exile', 'graveyard']);
    expect(s.cards[bolt]!.playableFromExile).toMatchObject({ player: 'P1', castOnly: true, untilTurn: s.turnNumber });
    mana(s, 'P1', { R: 1 });
    expect(getLegalActions(s).some((x) => x.type === 'CastSpell' && x.card === bolt)).toBe(true);
  });

  it('with one nonland card among the discards, it is exiled with no choice; the computer picks its best card', () => {
    let { s, a: forest, b: bolt } = looting((s) => [put(s, 'P1', 'forest', 'hand'), put(s, 'P1', 'lightning-bolt', 'hand')]);
    s = settle(s).state;
    expect([s.cards[forest]!.zone, s.cards[bolt]!.zone]).toEqual(['graveyard', 'exile']);
    const two = looting((s) => [put(s, 'P1', 'lightning-bolt', 'hand'), put(s, 'P1', 'god-eternal-bontu', 'hand')]);
    const pick = basicAi(1)(two.s, getLegalActions(two.s));
    expect(pick).toMatchObject({ type: 'ChooseCards', cards: [two.b] });
    expect(triggerText(CARD_DEFS['conspiracy-theorist']!.triggers![1]!)).toContain('you choose one if there are several); you may cast it this turn');
  });

  it('a land discarded alone doesn’t trigger Conspiracy Theorist; Titanbones in the graveyard ignores other discards', () => {
    let s = newGame();
    put(s, 'P1', 'conspiracy-theorist', 'battlefield', { summoningSick: false });
    const bones = put(s, 'P1', 'titanbones-towering-heart', 'graveyard');
    const loot = put(s, 'P1', 'faithless-looting', 'hand');
    const [f1, f2] = [put(s, 'P1', 'forest', 'hand'), put(s, 'P1', 'forest', 'hand')];
    s = goTo(s, 'main1');
    mana(s, 'P1', { R: 1 });
    const life = s.players.P1!.life;
    s = untilAsked(act(s, getLegalActions(s).find((x) => x.type === 'CastSpell' && x.card === loot)!));
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [f1, f2] });
    expect(s.stack.filter((i) => i.kind === 'ability')).toEqual([]);
    s = settle(s).state;
    expect([s.cards[f1]!.zone, s.cards[f2]!.zone, s.cards[bones]!.zone, s.players.P1!.life]).toEqual(['graveyard', 'graveyard', 'graveyard', life]);
  });

  it('Braids, Arisen Nightmare can sacrifice a planeswalker; an opponent may answer with one', () => {
    let s = newGame();
    put(s, 'P1', 'braids-arisen-nightmare');
    const tezzeret = put(s, 'P1', 'tezzeret-cruel-captain', 'battlefield', { namedCounters: { loyalty: 4 } });
    const theirs = put(s, 'P2', 'tezzeret-cruel-captain', 'battlefield', { namedCounters: { loyalty: 4 } });
    s = goTo(s, 'end');
    s = untilAsked(s);
    expect(s.pending.kind === 'chooseCards' && s.pending.cards).toContain(tezzeret);
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [tezzeret] });
    s = untilAsked(s);
    expect(s.pending.kind === 'chooseCards' && [s.pending.player, s.pending.cards]).toEqual(['P2', [theirs]]);
    const life = s.players.P2!.life;
    s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: [theirs] })).state;
    expect([s.cards[tezzeret]!.zone, s.cards[theirs]!.zone, s.players.P2!.life]).toEqual(['graveyard', 'graveyard', life]);
  });
});

describe('rules simplifications, part 72: melee is a keyword (Depthshaker Titan, Tifa)', () => {
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const ready = { summoningSick: false };
  const attack = (s: GameState, attacks: { attacker: string; defender: string }[]) => act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks });
  const triggersFrom = (s: GameState, id: string) => s.stack.filter((i) => i.kind === 'ability' && i.source === id).length;

  it('Depthshaker Titan gives each artifact creature you control melee: the creature’s own trigger, +1/+1 per opponent attacked', () => {
    let s = newGame(3);
    const titan = put(s, 'P1', 'depthshaker-titan', 'battlefield', { ...ready, ...stamp(s) });
    const colossus = put(s, 'P1', 'bygone-colossus', 'battlefield', { ...ready, ...stamp(s) });
    const cat = put(s, 'P1', 'coeurl', 'battlefield', ready);
    expect([hasKeyword(s, s.cards[titan]!, 'Melee'), hasKeyword(s, s.cards[colossus]!, 'Melee'), hasKeyword(s, s.cards[cat]!, 'Melee')]).toEqual([true, true, false]);
    expect(viewFor(s, 'P1').stats[colossus]!.keywords).toContain('Melee');
    const catPower = powerOf(s, s.cards[cat]!);
    s = attack(s, [{ attacker: colossus, defender: 'P2' }, { attacker: cat, defender: 'P3' }]);
    // Only the attacking artifact creature's melee triggers; Titan stayed home and has no trigger of its own.
    expect([triggersFrom(s, colossus), triggersFrom(s, titan), triggersFrom(s, cat)]).toEqual([1, 0, 0]);
    s = settle(s).state;
    expect([powerOf(s, s.cards[colossus]!), toughnessOf(s, s.cards[colossus]!), powerOf(s, s.cards[cat]!)]).toEqual([11, 11, catPower]);
  });

  it('two Titans give two instances of melee, and each triggers', () => {
    let s = newGame();
    put(s, 'P1', 'depthshaker-titan', 'battlefield', { ...ready, ...stamp(s) });
    put(s, 'P1', 'depthshaker-titan', 'battlefield', { ...ready, ...stamp(s) });
    const colossus = put(s, 'P1', 'bygone-colossus', 'battlefield', { ...ready, ...stamp(s) });
    expect(characteristics(s, s.cards[colossus]!).melee).toBe(2);
    s = attack(s, [{ attacker: colossus, defender: 'P2' }]);
    expect(triggersFrom(s, colossus)).toBe(2);
    s = settle(s).state;
    expect(powerOf(s, s.cards[colossus]!)).toBe(11);
  });

  it('a creature that loses all its abilities after Titan’s grant has no melee and gets no bonus', () => {
    let s = newGame();
    put(s, 'P1', 'depthshaker-titan', 'battlefield', { ...ready, ...stamp(s) });
    const colossus = put(s, 'P1', 'bygone-colossus', 'battlefield', { ...ready, ...stamp(s) });
    put(s, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: colossus, ...stamp(s) });
    expect([hasKeyword(s, s.cards[colossus]!, 'Melee'), hasKeyword(s, s.cards[colossus]!, 'Indestructible')]).toEqual([false, true]);
    s = attack(s, [{ attacker: colossus, defender: 'P2' }]);
    expect(triggersFrom(s, colossus)).toBe(0);
    s = settle(s).state;
    expect(powerOf(s, s.cards[colossus]!)).toBe(0);
  });

  it('Tifa’s melee and Depthshaker Titan’s grant are the keyword in the card data, narrated as melee', () => {
    const tifa = CARD_DEFS['tifa-martial-artist']!;
    expect([tifa.keywords, tifa.triggers!.map((t) => t.when)]).toEqual([['Melee'], ['CombatDamageToPlayer']]);
    expect(rulesSummary(tifa)).toMatch(/^4\/4 Melee\. /);
    expect(CARD_DEFS['depthshaker-titan']!.statics![0]!.keywords).toEqual(['Melee', 'Trample', 'Haste']);
    expect(CARD_DEFS['depthshaker-titan']!.triggers!.map((t) => t.when)).toEqual(['EntersBattlefield']);
  });
});

describe('rules simplifications, part 73: layer dependencies (rule 613.8)', () => {
  const stamp = (s: GameState) => ({ enteredTimestamp: (s.effectTimestamp = (s.effectTimestamp ?? 0) + 1) });
  const keywordsOf = (s: GameState, id: string) => [...characteristics(s, s.cards[id]!).keywords];
  const layered = (errors: string[]) => errors.filter((e) => e.includes('layer dependency'));

  it('card validation rejects a static ability, emblem or defined power that reads power, toughness or abilities', () => {
    const liege = CARD_DEFS['balefire-liege']!;
    const withStatic = (st: object) => validateCardDefinition({ ...liege, statics: [st] });
    expect(layered(withStatic({ affects: 'EachMatching', filter: { types: ['creature'], withKeywords: ['Flying'] }, power: 1, toughness: 1 }))).toHaveLength(1);
    expect(layered(withStatic({ affects: 'EachMatching', filter: { types: ['creature'], anyOf: [{ powerAtMost: 2 }] }, keywords: ['Flying'] }))).toHaveLength(1);
    expect(layered(withStatic({ affects: 'Self', power: 1, toughness: 0, ifYouControlAtLeast: { filter: { types: ['creature'], powerAtLeast: 4 }, atLeast: 1 } }))).toHaveLength(1);
    expect(layered(withStatic({ affects: 'Self', power: { count: ['TotalPowerOfCreaturesYouControl'] }, toughness: 0 }))).toHaveLength(1);
    expect(layered(validateCardDefinition({ ...liege, statics: undefined, powerFromCount: 'GreatestPowerAmongYourCreatures' }))).toHaveLength(1);
    // "Each creature loses all abilities" or "is an artifact" on every matching permanent isn't built: rejected too.
    expect(withStatic({ affects: 'EachMatching', filter: { types: ['creature'] }, losesAllAbilities: true }).some((e) => e.includes('loses all abilities'))).toBe(true);
    expect(withStatic({ affects: 'EachMatching', filter: { types: ['creature'] }, setCardTypes: ['artifact', 'creature'] }).some((e) => e.includes('loses all abilities'))).toBe(true);
    const elspeth = CARD_DEFS['elspeth-suns-champion']!;
    const emblem = structuredClone(elspeth);
    emblem.activated![2]!.effects[0]!.emblemStatic!.filter = { types: ['creature'], controller: 'You', withoutKeywords: ['Flying'] };
    expect(layered(validateCardDefinition(emblem))).toHaveLength(1);
    // Every card here passes: none of them asks for what its own layer changes.
    expect(Object.values(CARD_DEFS).flatMap((d) => layered(validateCardDefinition(d)))).toEqual([]);
  });

  it('Darksteel Mutation on Depthshaker Titan: the Titan’s grant is gone, whichever timestamp is newer', () => {
    for (const mutationFirst of [false, true]) {
      const s = newGame();
      const titan = put(s, 'P1', 'depthshaker-titan', 'battlefield', mutationFirst ? {} : stamp(s));
      const colossus = put(s, 'P1', 'bygone-colossus', 'battlefield', stamp(s));
      put(s, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: titan, ...stamp(s) });
      // The Titan's static ability depends on the Mutation's "loses all other abilities" (it changes whether the
      // grant exists), so the Mutation applies first even when the Titan is newer.
      if (mutationFirst) s.cards[titan]!.enteredTimestamp = stamp(s).enteredTimestamp;
      expect(keywordsOf(s, colossus)).toEqual([]);
      expect(keywordsOf(s, titan)).toEqual(['Indestructible']);
    }
  });

  it('Darksteel Mutation on Ragost: your artifacts stay Foods with his ability (rule 613.6); Ragost is a Food without it', () => {
    let s = newGame();
    const ragost = put(s, 'P1', 'ragost-deft-gastronaut', 'battlefield', stamp(s));
    const ring = put(s, 'P1', 'sol-ring', 'battlefield', stamp(s));
    put(s, 'P2', 'darksteel-mutation', 'battlefield', { attachedTo: ragost, ...stamp(s) });
    s = goTo(s, 'main1');
    const eat = (id: string) => (currentDefinition(s, s.cards[id]!).activated ?? []).some((a) => a.cost.sacrificeThis && a.effects.some((e) => e.effect === 'GainLife'));
    // Ragost's effect started in layer 4 (Foods), so it keeps applying in layer 6 though he loses the ability.
    expect([currentDefinition(s, s.cards[ring]!).subtypes, eat(ring)]).toEqual([['Food'], true]);
    // The Mutation made Ragost an artifact first (Ragost's effect depends on it), so he's a Food too; the newer
    // "loses all other abilities" takes the ability Ragost gave him.
    expect([currentDefinition(s, s.cards[ragost]!).types, [...currentDefinition(s, s.cards[ragost]!).subtypes!].sort(), eat(ragost)]).toEqual([['artifact', 'creature'], ['Food', 'Insect'], false]);
  });

  it('Observed Stasis on a Spacecraft at 8+: still an artifact creature with its power and toughness (rule 613.6), but none of its abilities', () => {
    const s = newGame();
    const ship = put(s, 'P1', 'entropic-battlecruiser', 'battlefield', { namedCounters: { charge: 8 }, ...stamp(s) } as never);
    expect(keywordsOf(s, ship).sort()).toEqual(['Deathtouch', 'Flying']);
    put(s, 'P2', 'observed-stasis', 'battlefield', { attachedTo: ship, ...stamp(s) });
    const def = currentDefinition(s, s.cards[ship]!);
    expect([def.types, powerOf(s, s.cards[ship]!), toughnessOf(s, s.cards[ship]!), keywordsOf(s, ship), def.triggers ?? []]).toEqual([['artifact', 'creature'], 3, 10, [], []]);
  });
});

describe('rules simplifications, part 74: the computer sacrifices for Braids and Bontu', () => {
  /** Passes priority until a card choice is pending. */
  const toChoice = (s: GameState): GameState => {
    for (let i = 0; i < 30 && s.pending.kind !== 'chooseCards'; i++) s = act(s, getLegalActions(s).find((a) => a.type === 'PassPriority') ?? getLegalActions(s)[0]!);
    if (s.pending.kind !== 'chooseCards') throw new Error(`no choice pending (${s.pending.kind})`);
    return s;
  };
  const aiPick = (s: GameState): string[] => {
    const a = basicAi(1)(s, getLegalActions(s));
    if (a.type !== 'ChooseCards') throw new Error(`expected a card choice, got ${a.type}`);
    return a.cards;
  };
  const token = { isToken: true };

  it('Braids: the computer sacrifices a spare token of a type its opponent can’t answer, then drains and draws', () => {
    let s = newGame();
    put(s, 'P1', 'braids-arisen-nightmare');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'swamp');
    const soldier = put(s, 'P1', 'soldier-token-frc', 'battlefield', token);
    const treasure = put(s, 'P1', 'treasure-token-fra', 'battlefield', token);
    put(s, 'P2', 'forest');
    put(s, 'P2', 'coeurl');
    s = toChoice(goTo(s, 'end'));
    // P2 has creatures and lands but no artifact: the Treasure can't be answered.
    expect(aiPick(s)).toEqual([treasure]);
    const [life, hand] = [s.players.P2!.life, s.players.P1!.hand.length];
    s = act(s, { type: 'ChooseCards', player: 'P1', cards: [treasure] });
    s = settle(s).state;
    expect(s.cards[treasure]!.zone).not.toBe('battlefield');
    expect(s.cards[soldier]!.zone).toBe('battlefield');
    expect(s.players.P2!.life).toBe(life - 2);
    expect(s.players.P1!.hand.length).toBe(hand + 1);
  });

  it('Braids: with nothing to spare (four lands, a real creature) the computer sacrifices nothing; a sixth land is spare', () => {
    let s = newGame();
    const braids = put(s, 'P1', 'braids-arisen-nightmare');
    for (let i = 0; i < 4; i++) put(s, 'P1', 'swamp');
    put(s, 'P1', 'coeurl');
    s = toChoice(goTo(s, 'end'));
    expect(aiPick(s)).toEqual([]);
    let t = newGame();
    put(t, 'P1', 'braids-arisen-nightmare');
    const six = [0, 1, 2, 3, 4, 5].map(() => put(t, 'P1', 'swamp'));
    t.cards[six[3]!]!.tapped = true;
    t = toChoice(goTo(t, 'end'));
    // One land beyond the fifth, the tapped one first; never Braids herself.
    const picked = aiPick(t);
    expect(picked).toEqual([six[3]]);
    expect(picked).not.toContain(braids);
  });

  it('answering an opponent’s Braids: a spare permanent if there is one, else take the 2 life loss unless life is low', () => {
    const setup = (p2: (s: GameState) => void, life = 20) => {
      let s = newGame();
      put(s, 'P1', 'braids-arisen-nightmare');
      put(s, 'P1', 'soldier-token-frc', 'battlefield', token);
      p2(s);
      s.players.P2!.life = life;
      s = toChoice(goTo(s, 'end'));
      s = act(s, { type: 'ChooseCards', player: 'P1', cards: s.pending.kind === 'chooseCards' ? s.pending.cards.filter((id) => s.cards[id]!.isToken) : [] });
      return toChoice(s);
    };
    // P2 has a 1/1 token: it sacrifices that.
    let p2token = '';
    let s = setup((s) => { p2token = put(s, 'P2', 'soldier-token-frc', 'battlefield', token); put(s, 'P2', 'coeurl'); });
    expect(s.pending.kind === 'chooseCards' && s.pending.player).toBe('P2');
    expect(aiPick(s)).toEqual([p2token]);
    // Only a real creature: keep it and lose 2 life at 20 life...
    s = setup((s) => { put(s, 'P2', 'coeurl'); });
    expect(aiPick(s)).toEqual([]);
    // ...but at 6 life, losing 2 would leave 4: sacrifice the cheapest.
    let bear = '';
    s = setup((s) => { bear = put(s, 'P2', 'coeurl'); }, 6);
    expect(aiPick(s)).toEqual([bear]);
  });

  it('God-Eternal Bontu: the computer sacrifices its spare tokens and surplus lands and draws that many', () => {
    let s = newGame();
    const bontu = put(s, 'P1', 'god-eternal-bontu', 'hand');
    const lands = [0, 1, 2, 3, 4, 5, 6].map(() => put(s, 'P1', 'swamp'));
    const treasure = put(s, 'P1', 'treasure-token-fra', 'battlefield', token);
    const soldier = put(s, 'P1', 'soldier-token-frc', 'battlefield', token);
    const bear = put(s, 'P1', 'coeurl');
    const ring = put(s, 'P1', 'sol-ring');
    mana(s, 'P1', { B: 2, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: bontu });
    s = toChoice(s);
    const picked = aiPick(s);
    // Both tokens and two of the seven lands; never the Coeurl, the Sol Ring or Bontu.
    expect(picked).toHaveLength(4);
    expect(picked).toEqual(expect.arrayContaining([treasure, soldier]));
    expect(picked.filter((id) => lands.includes(id))).toHaveLength(2);
    expect(picked).not.toContain(bear);
    expect(picked).not.toContain(ring);
    const hand = s.players.P1!.hand.length;
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: picked })).state;
    expect(s.players.P1!.hand.length).toBe(hand + 4);
    // Nothing spare: nothing sacrificed.
    let t = newGame();
    const again = put(t, 'P1', 'god-eternal-bontu', 'hand');
    for (let i = 0; i < 5; i++) put(t, 'P1', 'swamp');
    put(t, 'P1', 'coeurl');
    mana(t, 'P1', { B: 2, C: 3 });
    t = toChoice(act(t, { type: 'CastSpell', player: 'P1', card: again }));
    expect(aiPick(t)).toEqual([]);
  });
});

describe('rules simplifications, part 75: the computer weighs "you may sacrifice ... if you do"', () => {
  /** Passes priority (declaring no blockers) until `done`. */
  const until = (s: GameState, done: (s: GameState) => boolean): GameState => {
    for (let i = 0; i < 60 && !done(s); i++) {
      const p = s.pending;
      const legal = getLegalActions(s);
      s = act(s, p.kind === 'declareBlockers' ? { type: 'DeclareBlockers', player: p.player, blocks: [] } : legal.find((a) => a.type === 'PassPriority') ?? legal[0]!);
    }
    if (!done(s)) throw new Error(`stuck at ${s.pending.kind}`);
    return s;
  };
  const choosing = (s: GameState) => s.pending.kind === 'chooseCards';
  const deciding = (s: GameState) => s.pending.kind === 'decide';
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const token = { isToken: true };
  const attack = (s: GameState, attacker: string) => act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });

  it('Swarm Culler: a spare Treasure for a card, never a real creature', () => {
    for (const withTreasure of [true, false]) {
      let s = newGame();
      const culler = put(s, 'P1', 'swarm-culler');
      put(s, 'P1', 'coeurl');
      const treasure = withTreasure ? put(s, 'P1', 'treasure-token', 'battlefield', token) : undefined;
      s = until(attack(s, culler), choosing);
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P1', cards: treasure ? [treasure] : [] });
    }
  });

  it('Springbloom Druid: a land for two basic lands even with only two lands (the tapped one), but not with no basic land left to find', () => {
    for (const basicsLeft of [true, false]) {
      let s = newGame();
      const druid = put(s, 'P1', 'springbloom-druid', 'hand');
      put(s, 'P1', 'forest');
      const tapped = put(s, 'P1', 'forest', 'battlefield', { tapped: true });
      const p1 = s.players.P1!;
      p1.library = p1.library.filter((id) => !s.cardDefs[s.cards[id]!.defId]!.supertypes?.includes('Basic'));
      if (basicsLeft) for (let i = 0; i < 2; i++) put(s, 'P1', 'forest', 'library');
      mana(s, 'P1', { G: 1, C: 2 });
      s = until(cast(s, { type: 'CastSpell', player: 'P1', card: druid }).state, choosing);
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P1', cards: basicsLeft ? [tapped] : [] });
    }
  });

  it('Namazu Trader: says yes to its "you may" with a Treasure to spare and sacrifices it; no with only a real creature', () => {
    for (const withTreasure of [true, false]) {
      let s = newGame();
      const trader = put(s, 'P1', 'namazu-trader');
      const bear = put(s, 'P1', 'coeurl');
      const treasure = withTreasure ? put(s, 'P1', 'treasure-token', 'battlefield', token) : undefined;
      s = until(attack(s, trader), deciding);
      expect(ai(s)).toEqual({ type: 'Decide', player: 'P1', accept: withTreasure });
      if (!treasure) continue;
      s = until(act(s, ai(s)), choosing);
      expect(s.pending.kind === 'chooseCards' && s.pending.cards).toEqual(expect.arrayContaining([bear, treasure]));
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P1', cards: [treasure] });
    }
  });

  it('The Falcon: sacrifices itself only for a creature card worth it (it can come back by itself)', () => {
    for (const graveyard of [false, true]) {
      let s = newGame();
      const ship = put(s, 'P1', 'the-falcon-airship-restored', 'battlefield', { crewed: true });
      if (graveyard) put(s, 'P1', 'the-gitrog-monster', 'graveyard');
      s = until(attack(s, ship), deciding);
      expect(ai(s)).toEqual({ type: 'Decide', player: 'P1', accept: graveyard });
    }
  });

  it('Lithobraking: sacrifices the Lander when 2 damage to each creature costs the opponent more; not to wipe its own board', () => {
    for (const mine of [false, true]) {
      let s = newGame();
      const litho = put(s, 'P1', 'lithobraking', 'hand');
      for (let i = 0; i < 2; i++) put(s, mine ? 'P1' : 'P2', 'coeurl');
      s = goTo(s, 'main1');
      mana(s, 'P1', { R: 1, C: 2 });
      s = until(cast(s, { type: 'CastSpell', player: 'P1', card: litho }).state, choosing);
      const offered = s.pending.kind === 'chooseCards' ? s.pending.cards : [];
      expect(offered).toHaveLength(1);
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P1', cards: mine ? [] : [...offered] });
    }
  });

  it('Fandaniel: an opponent sacrifices its cheapest nontoken creature only when the life loss is worth more', () => {
    for (const spells of [1, 3]) {
      let s = newGame();
      put(s, 'P1', 'fandaniel-telophoroi-ascian');
      for (let i = 0; i < spells; i++) put(s, 'P1', 'tear-asunder', 'graveyard');
      const bear = put(s, 'P2', 'coeurl');
      put(s, 'P2', 'soldier-token-frc', 'battlefield', token);
      s = until(goTo(s, 'end'), choosing);
      // 2 life (one instant) keeps the 2/2; 6 life (three) is worth it.
      expect(s.pending.kind === 'chooseCards' && s.pending.cards).toEqual([bear]);
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P2', cards: spells === 3 ? [bear] : [] });
    }
  });

  it('Way of the Deathbringer: a 2/2 for a 4/4 trampling Beast, but not a 6/6', () => {
    for (const big of [false, true]) {
      let s = newGame();
      put(s, 'P1', 'way-of-the-deathbringer');
      const elspeth = put(s, 'P1', 'elspeth-suns-champion', 'battlefield', { namedCounters: { loyalty: 4 } });
      const fodder = put(s, 'P1', big ? 'the-gitrog-monster' : 'coeurl');
      // Elspeth's fourth ability is the one Way of the Deathbringer gives her.
      s = until(act(s, { type: 'ActivateAbility', player: 'P1', card: elspeth, ability: 3, targets: [] }), choosing);
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P1', cards: big ? [] : [fodder] });
    }
  });

  it('Witherbloom Charm: a spare Treasure for two cards; not a land while it has only three', () => {
    for (const withTreasure of [true, false]) {
      let s = newGame();
      const charm = put(s, 'P1', 'witherbloom-charm', 'hand');
      for (let i = 0; i < 3; i++) put(s, 'P1', 'swamp');
      const treasure = withTreasure ? put(s, 'P1', 'treasure-token', 'battlefield', token) : undefined;
      mana(s, 'P1', { B: 1, G: 1 });
      s = until(act(s, { type: 'CastSpell', player: 'P1', card: charm, mode: 0, targets: [] }), choosing);
      expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P1', cards: treasure ? [treasure] : [] });
    }
  });

  it('The Gitrog Monster: with only two lands the computer sacrifices one to keep it', () => {
    let s = newGame();
    const gitrog = put(s, 'P1', 'the-gitrog-monster');
    const lands = [put(s, 'P1', 'swamp'), put(s, 'P1', 'forest')];
    s.turnNumber = 2;
    s = until(goTo(s, 'upkeep'), choosing);
    const pick = ai(s);
    expect(pick.type === 'ChooseCards' && pick.cards).toHaveLength(1);
    expect(lands).toContain(pick.type === 'ChooseCards' ? pick.cards[0] : '');
    expect(s.cards[gitrog]!.zone).toBe('battlefield');
  });
});

describe('rules simplifications, part 76: the computer gives up what costs it least', () => {
  /** Passes priority (declaring no blockers, declining "you may") until `done`. */
  const until = (s: GameState, done: (s: GameState) => boolean): GameState => {
    for (let i = 0; i < 60 && !done(s); i++) {
      const p = s.pending;
      const legal = getLegalActions(s);
      s = act(s, p.kind === 'declareBlockers' ? { type: 'DeclareBlockers', player: p.player, blocks: [] } : p.kind === 'decide' ? { type: 'Decide', player: p.player, accept: false } : legal.find((a) => a.type === 'PassPriority') ?? legal[0]!);
    }
    if (!done(s)) throw new Error(`stuck at ${s.pending.kind}`);
    return s;
  };
  const choosing = (s: GameState) => s.pending.kind === 'chooseCards';
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const token = { isToken: true };
  /** Moves a player's hand to the library so the computer has nothing else to do. */
  const emptyHand = (s: GameState, player: 'P1' | 'P2') => {
    const p = s.players[player]!;
    for (const id of p.hand) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand);
    p.hand = [];
  };
  /** P1, with no creature, casts Social Snub: P2 (the computer) chooses what to sacrifice. */
  const snub = (setup: (s: GameState) => void) => {
    let s = newGame();
    const spell = put(s, 'P1', 'social-snub', 'hand');
    setup(s);
    s = goTo(s, 'main1');
    mana(s, 'P1', { W: 1, B: 1, C: 1 });
    s = until(act(s, { type: 'CastSpell', player: 'P1', card: spell }), choosing);
    expect(s.pending.kind === 'chooseCards' && s.pending.player).toBe('P2');
    return s;
  };

  it('a forced sacrifice: a token before a nontoken of its size, a 2/2 before a mana elf, a creature under an opponent’s Aura first', () => {
    let soldier = '', bear = '', trader = '';
    let s = snub((s) => { put(s, 'P2', 'elvish-mystic'); soldier = put(s, 'P2', 'soldier-token-frc', 'battlefield', token); bear = put(s, 'P2', 'coeurl'); });
    expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P2', cards: [soldier] });
    // The 1/1 Elvish Mystic is the smaller creature, but it's a mana source.
    s = snub((s) => { put(s, 'P2', 'elvish-mystic'); bear = put(s, 'P2', 'coeurl'); });
    expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P2', cards: [bear] });
    // A 3/4 that lost its abilities and can't attack or block is worth less than the 2/2.
    s = snub((s) => { bear = put(s, 'P2', 'coeurl'); trader = put(s, 'P2', 'namazu-trader'); put(s, 'P1', 'observed-stasis', 'battlefield', { attachedTo: trader }); });
    expect(ai(s)).toEqual({ type: 'ChooseCards', player: 'P2', cards: [trader] });
  });

  it('Zuran Orb: no land for 2 life at 20 life; at 8 life with seven lands, only the two beyond the fifth', () => {
    for (const [life, lands, expected] of [[20, 4, 0], [8, 7, 2]] as const) {
      let s = newGame();
      put(s, 'P1', 'zuran-orb');
      for (let i = 0; i < lands; i++) put(s, 'P1', 'swamp');
      s.players.P1!.life = life;
      s = goTo(s, 'main1');
      emptyHand(s, 'P1');
      let sacrificed = 0;
      for (let i = 0; i < 12 && s.pending.kind === 'priority' && s.pending.player === 'P1'; i++) {
        const a = ai(s);
        if (a.type === 'PassPriority' && s.stack.length === 0) break;
        if (a.type === 'ActivateAbility') sacrificed++;
        s = act(s, a);
      }
      expect(sacrificed).toBe(expected);
    }
  });

  it('Sylvan Safekeeper: no shroud for nothing; a land to save its creature from an opponent’s removal', () => {
    let s = newGame();
    put(s, 'P1', 'sylvan-safekeeper');
    for (let i = 0; i < 4; i++) put(s, 'P1', 'swamp');
    const bear = put(s, 'P1', 'coeurl');
    s = goTo(s, 'main1');
    emptyHand(s, 'P1');
    expect(getLegalActions(s).some((a) => a.type === 'ActivateAbility')).toBe(true);
    expect(ai(s).type).not.toBe('ActivateAbility');
    const tear = put(s, 'P2', 'tear-asunder', 'hand');
    mana(s, 'P2', { G: 1, B: 1, C: 2 });
    s.pending = { kind: 'priority', player: 'P2', passes: 0 };
    s = act(s, { type: 'CastSpell', player: 'P2', card: tear, kicks: 1, targets: [{ kind: 'card', card: bear }] });
    s = act(s, { type: 'PassPriority', player: 'P2' });
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
    expect(ai(s)).toMatchObject({ type: 'ActivateAbility', targets: [{ kind: 'card', card: bear }] });
  });

  it('Deadly Dispute: the computer pays with a 1/1 token, not its Sol Ring', () => {
    let s = newGame();
    const dispute = put(s, 'P1', 'deadly-dispute', 'hand');
    put(s, 'P1', 'sol-ring');
    const soldier = put(s, 'P1', 'soldier-token-frc', 'battlefield', token);
    s = goTo(s, 'main1');
    emptyHand(s, 'P1');
    s.players.P1!.hand = [dispute];
    s.cards[dispute]!.zone = 'hand';
    s.players.P1!.library = s.players.P1!.library.filter((id) => id !== dispute);
    mana(s, 'P1', { B: 1, C: 1 });
    expect(ai(s)).toMatchObject({ type: 'CastSpell', card: dispute, costCards: [soldier] });
  });
});

describe('rules simplifications, part 77: the computer saves pump spells for when they matter', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const target = (id: string) => ({ kind: 'card' as const, card: id });
  /** Moves a player's hand to the library, keeping `keep`. */
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  /** P1 attacks with `attacker`; P2 declares `blocks`; returns the state with P1 (the active player) to act. */
  const blocked = (s: GameState, attacker: string, blocks: { blocker: string; attacker: string }[]) => {
    s = act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });
    for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
    return act(s, { type: 'DeclareBlockers', player: 'P2', blocks });
  };

  it('Giant Growth stays in hand in the main phase with nothing at stake', () => {
    let s = newGame();
    const growth = put(s, 'P1', 'giant-growth', 'hand');
    put(s, 'P1', 'coeurl');
    s = goTo(s, 'main1');
    handOnly(s, 'P1', [growth]);
    mana(s, 'P1', { G: 1 });
    expect(getLegalActions(s).some((a) => a.type === 'CastSpell' && a.card === growth)).toBe(true);
    expect(ai(s)).toEqual({ type: 'PassPriority', player: 'P1' });
  });

  it('after blocks: on its blocked 2/2 to beat a 4/4 (not its bigger creature out of combat), and on an unblocked attacker for the extra damage', () => {
    let s = newGame();
    const growth = put(s, 'P1', 'giant-growth', 'hand');
    const bear = put(s, 'P1', 'coeurl');
    put(s, 'P1', 'fungal-colossus');
    const wall = put(s, 'P2', 'gigastorm-titan');
    handOnly(s, 'P1', [growth]);
    s = blocked(s, bear, [{ blocker: wall, attacker: bear }]);
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
    mana(s, 'P1', { G: 1 });
    expect(ai(s)).toEqual({ type: 'CastSpell', player: 'P1', card: growth, targets: [target(bear)] });
    // Unblocked: 3 more damage is worth a little at 20 life, and everything at 5 (it's lethal).
    for (const life of [20, 5]) {
      let t = newGame();
      const g = put(t, 'P1', 'giant-growth', 'hand');
      const b = put(t, 'P1', 'coeurl');
      handOnly(t, 'P1', [g]);
      t.players.P2!.life = life;
      t = blocked(t, b, []);
      mana(t, 'P1', { G: 1 });
      expect(ai(t)).toEqual({ type: 'CastSpell', player: 'P1', card: g, targets: [target(b)] });
    }
  });

  it('blocking: the computer pumps its blocker once the attacker would kill it, and saves its creature from Lightning Bolt (not its bigger one)', () => {
    let s = newGame();
    const growth = put(s, 'P2', 'giant-growth', 'hand');
    const bear = put(s, 'P2', 'coeurl');
    put(s, 'P2', 'fungal-colossus', 'battlefield', { tapped: true });
    const trader = put(s, 'P1', 'gigastorm-titan');
    handOnly(s, 'P2', [growth]);
    s = blocked(s, trader, [{ blocker: bear, attacker: trader }]);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P2');
    mana(s, 'P2', { G: 1 });
    expect(ai(s)).toEqual({ type: 'CastSpell', player: 'P2', card: growth, targets: [target(bear)] });
    // Out of combat: Lightning Bolt at its Coeurl.
    let t = newGame();
    const g = put(t, 'P2', 'giant-growth', 'hand');
    const b = put(t, 'P2', 'coeurl');
    put(t, 'P2', 'fungal-colossus');
    handOnly(t, 'P2', [g]);
    const bolt = put(t, 'P1', 'lightning-bolt', 'hand');
    t = goTo(t, 'main1');
    mana(t, 'P1', { R: 1 });
    t = act(t, { type: 'CastSpell', player: 'P1', card: bolt, targets: [target(b)] });
    t = act(t, { type: 'PassPriority', player: 'P1' });
    expect(t.pending.kind === 'priority' && t.pending.player).toBe('P2');
    mana(t, 'P2', { G: 1 });
    expect(ai(t)).toEqual({ type: 'CastSpell', player: 'P2', card: g, targets: [target(b)] });
  });
});

describe('rules simplifications, part 78: the computer weighs evasion before blocks and trample after', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const target = (id: string) => ({ kind: 'card' as const, card: id });
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  const attack = (s: GameState, attacker: string) => act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });

  it('Rogue’s Passage: "can’t be blocked" for an attacker the opponent could block (and kill); not when nothing could block it, nor in the main phase', () => {
    for (const blocker of [true, false]) {
      let s = newGame();
      const passage = put(s, 'P1', 'rogues-passage');
      const bear = put(s, 'P1', 'coeurl');
      if (blocker) put(s, 'P2', 'coeurl');
      handOnly(s, 'P1', []);
      s = goTo(s, 'main1');
      mana(s, 'P1', { C: 4 });
      expect(ai(s).type).not.toBe('ActivateAbility');
      s = attack(s, bear);
      expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
      mana(s, 'P1', { C: 4 });
      const a = ai(s);
      if (blocker) expect(a).toMatchObject({ type: 'ActivateAbility', card: passage, targets: [target(bear)] });
      else expect(a.type).not.toBe('ActivateAbility');
    }
  });

  it('Academic Ascent before blocks: flying past a ground blocker; held when the blocker has reach', () => {
    for (const reach of [false, true]) {
      let s = newGame();
      const ascent = put(s, 'P1', 'academic-ascent', 'hand');
      const bear = put(s, 'P1', 'coeurl');
      put(s, 'P2', reach ? 'lashwhip-predator' : 'gigastorm-titan');
      handOnly(s, 'P1', [ascent]);
      s = attack(s, bear);
      mana(s, 'P1', { W: 1, C: 1 });
      const a = ai(s);
      if (reach) expect(a).toEqual({ type: 'PassPriority', player: 'P1' });
      else expect(a).toEqual({ type: 'CastSpell', player: 'P1', card: ascent, targets: [target(bear)] });
    }
  });

  it('Blitzball Shot after blocks: trample past a chump blocker for lethal, where Giant Growth adds nothing', () => {
    let s = newGame();
    const shot = put(s, 'P1', 'blitzball-shot', 'hand');
    const growth = put(s, 'P1', 'giant-growth', 'hand');
    const bear = put(s, 'P1', 'coeurl');
    const chump = put(s, 'P2', 'soldier-token-frc', 'battlefield', { isToken: true });
    handOnly(s, 'P1', [shot, growth]);
    s.players.P2!.life = 4;
    s = attack(s, bear);
    for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
    s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: chump, attacker: bear }] });
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
    mana(s, 'P1', { G: 1, C: 1 });
    // The Coeurl kills the 1/1 and survives anyway; 5 trample damage less 1 for the blocker is 4: lethal.
    expect(ai(s)).toEqual({ type: 'CastSpell', player: 'P1', card: shot, targets: [target(bear)] });
  });
});

describe('rules simplifications, part 79: the computer gives its blockers what they need before blocks, and counts first strike', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const target = (id: string) => ({ kind: 'card' as const, card: id });
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  /** P1 attacks P2 with `attackers`, then passes priority to P2. */
  const attack = (s: GameState, attackers: string[]) => {
    s = act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks: attackers.map((attacker) => ({ attacker, defender: 'P2' })) });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P2');
    return s;
  };
  /** Passes priority (resolving anything on the stack) until P2 declares blockers. */
  const toBlocks = (s: GameState) => {
    for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
    expect(s.pending.kind).toBe('declareBlockers');
    return s;
  };

  it('Rig for War before blocks: reach and first strike let the Coeurl block a flyer and survive; against a ground attacker it waits for blocks', () => {
    // A 2/2 flyer: only the spell lets the Coeurl block it, and first strike kills it first.
    let s = newGame();
    const rig = put(s, 'P2', 'rig-for-war', 'hand');
    const coeurl = put(s, 'P2', 'coeurl');
    const bird = put(s, 'P1', 'bird-token-eoc', 'battlefield', { isToken: true });
    handOnly(s, 'P2', [rig]);
    s = attack(s, [bird]);
    mana(s, 'P2', { R: 1, C: 1 });
    const cast = ai(s);
    expect(cast).toEqual({ type: 'CastSpell', player: 'P2', card: rig, targets: [target(coeurl)] });
    s = toBlocks(act(s, cast));
    expect(ai(s)).toEqual({ type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: coeurl, attacker: bird }] });

    // A 2/2 on the ground: the Coeurl blocks it anyway, so the spell waits until it has.
    s = newGame();
    const rig2 = put(s, 'P2', 'rig-for-war', 'hand');
    const coeurl2 = put(s, 'P2', 'coeurl');
    const theirs = put(s, 'P1', 'coeurl');
    handOnly(s, 'P2', [rig2]);
    s = attack(s, [theirs]);
    mana(s, 'P2', { R: 1, C: 1 });
    expect(ai(s)).toEqual({ type: 'PassPriority', player: 'P2' });
    s = toBlocks(s);
    const blocks = ai(s);
    expect(blocks).toEqual({ type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: coeurl2, attacker: theirs }] });
    s = act(s, blocks);
    s = act(s, { type: 'PassPriority', player: 'P1' });
    mana(s, 'P2', { R: 1, C: 1 });
    expect(ai(s)).toEqual({ type: 'CastSpell', player: 'P2', card: rig2, targets: [target(coeurl2)] });
  });

  it('Tethermage’s Advantage untaps a tapped Coeurl so it can block a lethal attacker; held when the Coeurl could block anyway', () => {
    for (const tapped of [true, false]) {
      let s = newGame();
      const advantage = put(s, 'P2', 'tethermages-advantage', 'hand');
      const coeurl = put(s, 'P2', 'coeurl');
      const bird = put(s, 'P1', 'bird-token-eoc', 'battlefield', { isToken: true });
      const titan = put(s, 'P1', 'gigastorm-titan');
      handOnly(s, 'P2', [advantage]);
      s.players.P2!.life = 3;
      // Tapped, the Coeurl can't block: the 4/4 is lethal. Untapped, it blocks the 4/4 and takes 2 from the flyer.
      s = attack(s, tapped ? [titan] : [titan, bird]);
      if (tapped) s.cards[coeurl]!.tapped = true;
      mana(s, 'P2', { G: 1 });
      const a = ai(s);
      if (tapped) expect(a).toEqual({ type: 'CastSpell', player: 'P2', card: advantage, targets: [target(coeurl)] });
      else expect(a.type).toBe('PassPriority');
    }
  });

  it('blocks count first strike: a 3/3 doesn’t trade itself away against a 3/3 first striker, unless the damage would be lethal', () => {
    for (const life of [20, 3]) {
      let s = newGame();
      const page = put(s, 'P1', 'honorbound-page-forums-favor');
      const beast = put(s, 'P2', 'beast-3-3-token-eoc', 'battlefield', { isToken: true });
      handOnly(s, 'P2', []);
      s.players.P2!.life = life;
      s = toBlocks(attack(s, [page]));
      expect(ai(s)).toEqual({ type: 'DeclareBlockers', player: 'P2', blocks: life === 20 ? [] : [{ blocker: beast, attacker: page }] });
    }
  });
});

describe('rules simplifications, part 80: the computer blocks and attacks counting on a trick in hand', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const target = (id: string) => ({ kind: 'card' as const, card: id });
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  /** The computer's next action, after tapping its lands for mana. */
  const aiCast = (s: GameState) => {
    let a = ai(s);
    for (let i = 0; i < 5 && a.type === 'ActivateManaAbility'; i++) {
      s = act(s, a);
      a = ai(s);
    }
    return { s, a };
  };
  /** P1 attacks P2 with `attackers`, then passes priority to P2. */
  const attack = (s: GameState, attackers: string[]) => {
    s = act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks: attackers.map((attacker) => ({ attacker, defender: 'P2' })) });
    s = act(s, { type: 'PassPriority', player: 'P1' });
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P2');
    return s;
  };
  const toBlocks = (s: GameState) => {
    for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
    expect(s.pending.kind).toBe('declareBlockers');
    return s;
  };

  it('Giant Growth in hand with a Forest: the Coeurl blocks a 4/4 and the spell is cast after blocks, not before; no block without the mana', () => {
    for (const forest of [true, false]) {
      let s = newGame();
      const growth = put(s, 'P2', 'giant-growth', 'hand');
      const coeurl = put(s, 'P2', 'coeurl');
      if (forest) put(s, 'P2', 'forest');
      const titan = put(s, 'P1', 'gigastorm-titan');
      handOnly(s, 'P2', [growth]);
      s = attack(s, [titan]);
      expect(ai(s)).toEqual({ type: 'PassPriority', player: 'P2' });
      s = toBlocks(s);
      const blocks = ai(s);
      expect(blocks).toEqual({ type: 'DeclareBlockers', player: 'P2', blocks: forest ? [{ blocker: coeurl, attacker: titan }] : [] });
      if (!forest) continue;
      s = act(act(s, blocks), { type: 'PassPriority', player: 'P1' });
      const cast = aiCast(s);
      expect(cast.a).toEqual({ type: 'CastSpell', player: 'P2', card: growth, targets: [target(coeurl)] });
    }
  });

  it('attacks count first strike and a trick in hand: a 3/3 stays home from a 3/3 first striker, and attacks with Giant Growth and a Forest', () => {
    for (const trick of [false, true]) {
      let s = newGame();
      const growth = put(s, 'P1', 'giant-growth', 'hand');
      const beast = put(s, 'P1', 'beast-3-3-token-eoc', 'battlefield', { isToken: true });
      if (trick) put(s, 'P1', 'forest');
      const page = put(s, 'P2', 'honorbound-page-forums-favor');
      handOnly(s, 'P1', trick ? [growth] : []);
      s = goTo(s, 'declareAttackers');
      expect(s.pending.kind).toBe('declareAttackers');
      const attacks = ai(s);
      expect(attacks).toEqual({ type: 'DeclareAttackers', player: 'P1', attacks: trick ? [{ attacker: beast, defender: 'P2' }] : [] });
      if (!trick) continue;
      // Blocked by the first striker: Giant Growth makes the 3/3 a 6/6 that survives its 3 first-strike damage.
      s = act(s, attacks);
      for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
      s = act(s, { type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: page, attacker: beast }] });
      expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
      expect(aiCast(s).a).toEqual({ type: 'CastSpell', player: 'P1', card: growth, targets: [target(beast)] });
    }
  });
});

describe('rules simplifications, part 81: the computer keeps mana open for the trick its attack counts on', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  /** The computer's next action, after tapping its lands for mana. */
  const aiCast = (s: GameState) => {
    let a = ai(s);
    for (let i = 0; i < 5 && a.type === 'ActivateManaAbility'; i++) {
      s = act(s, a);
      a = ai(s);
    }
    return { s, a };
  };

  it('Giant Growth for the attack: Goobbue Gardener waits until after combat with two Forests, and is cast first with three (leaving a Forest open)', () => {
    for (const forests of [2, 3]) {
      let s = newGame();
      const growth = put(s, 'P1', 'giant-growth', 'hand');
      const gardener = put(s, 'P1', 'goobbue-gardener', 'hand');
      const beast = put(s, 'P1', 'beast-3-3-token-eoc', 'battlefield', { isToken: true });
      const lands = Array.from({ length: forests }, () => put(s, 'P1', 'forest'));
      put(s, 'P2', 'honorbound-page-forums-favor');
      handOnly(s, 'P1', [growth, gardener]);
      s = goTo(s, 'main1');
      const cast = aiCast(s);
      if (forests === 2) {
        // Both Forests are needed for the Gardener, and one for Giant Growth: it waits, and the 3/3 attacks.
        expect(cast.a).toEqual({ type: 'PassPriority', player: 'P1' });
        s = goTo(s, 'declareAttackers');
        expect(ai(s)).toEqual({ type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: beast, defender: 'P2' }] });
      } else {
        expect(cast.a).toMatchObject({ type: 'CastSpell', player: 'P1', card: gardener });
        expect(lands.filter((id) => !cast.s.cards[id]!.tapped)).toHaveLength(1);
      }
    }
  });
});

describe('rules simplifications, part 82: the computer leaves mana up for a blocking trick', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  /** The computer's next action, after tapping its lands for mana. */
  const aiCast = (s: GameState) => {
    let a = ai(s);
    for (let i = 0; i < 5 && a.type === 'ActivateManaAbility'; i++) {
      s = act(s, a);
      a = ai(s);
    }
    return { s, a };
  };

  it('after its combat: Goobbue Gardener waits while the opponent’s 4/4 could attack into the Coeurl and Giant Growth; cast when nothing would attack', () => {
    for (const titan of [true, false]) {
      let s = newGame();
      const growth = put(s, 'P1', 'giant-growth', 'hand');
      const gardener = put(s, 'P1', 'goobbue-gardener', 'hand');
      put(s, 'P1', 'coeurl');
      put(s, 'P1', 'forest');
      put(s, 'P1', 'forest');
      if (titan) put(s, 'P2', 'gigastorm-titan');
      handOnly(s, 'P1', [growth, gardener]);
      s = goTo(s, 'main2');
      const a = aiCast(s).a;
      if (titan) expect(a).toEqual({ type: 'PassPriority', player: 'P1' });
      else expect(a).toMatchObject({ type: 'CastSpell', player: 'P1', card: gardener });
    }
  });

  it('on the opponent’s turn: the flash Guardian Augmenter waits before their attack, and the Coeurl blocks the 4/4 counting on Giant Growth; with a fourth Forest it is cast', () => {
    for (const forests of [3, 4]) {
      let s = newGame();
      const growth = put(s, 'P1', 'giant-growth', 'hand');
      const augmenter = put(s, 'P1', 'guardian-augmenter', 'hand');
      const coeurl = put(s, 'P1', 'coeurl');
      for (let i = 0; i < forests; i++) put(s, 'P1', 'forest');
      const titan = put(s, 'P2', 'gigastorm-titan');
      s = goTo(goTo(s, 'end'), 'main1');
      expect(s.activePlayer).toBe('P2');
      handOnly(s, 'P1', [growth, augmenter]);
      handOnly(s, 'P2', []);
      s = act(s, { type: 'PassPriority', player: 'P2' });
      expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
      const a = aiCast(s).a;
      if (forests === 4) {
        expect(a).toMatchObject({ type: 'CastSpell', player: 'P1', card: augmenter });
        continue;
      }
      expect(a).toEqual({ type: 'PassPriority', player: 'P1' });
      // Their 4/4 attacks: still held before blocks, then the Coeurl blocks it.
      s = goTo(act(s, a), 'declareAttackers');
      s = act(s, { type: 'DeclareAttackers', player: 'P2', attacks: [{ attacker: titan, defender: 'P1' }] });
      s = act(s, { type: 'PassPriority', player: 'P2' });
      expect(ai(s)).toEqual({ type: 'PassPriority', player: 'P1' });
      for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
      expect(ai(s)).toEqual({ type: 'DeclareBlockers', player: 'P1', blocks: [{ blocker: coeurl, attacker: titan }] });
    }
  });
});

describe('rules simplifications, part 83: the computer allows for the opponent’s possible trick', () => {
  const ai = (s: GameState) => basicAi(1)(s, getLegalActions(s));
  const handOnly = (s: GameState, player: 'P1' | 'P2', keep: string[]) => {
    const p = s.players[player]!;
    for (const id of p.hand) if (!keep.includes(id)) s.cards[id]!.zone = 'library';
    p.library.push(...p.hand.filter((id) => !keep.includes(id)));
    p.hand = [...keep];
  };
  const toBlocks = (s: GameState, attacker: string) => {
    s = act(goTo(s, 'declareAttackers'), { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker, defender: 'P2' }] });
    for (let i = 0; i < 20 && s.pending.kind !== 'declareBlockers'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: 'P1' | 'P2' }).player });
    expect(s.pending.kind).toBe('declareBlockers');
    return s;
  };

  it('a 4/4 stays home from a 3/9 while the opponent has a Forest open and a card in hand (one more point would kill it); it attacks when their hand is empty', () => {
    for (const cards of [1, 0]) {
      let s = newGame();
      const titan = put(s, 'P1', 'gigastorm-titan');
      put(s, 'P2', 'yargle-goliath-of-otaria');
      put(s, 'P2', 'forest');
      const card = put(s, 'P2', 'lightning-bolt', 'hand');
      handOnly(s, 'P1', []);
      handOnly(s, 'P2', cards ? [card] : []);
      s = goTo(s, 'declareAttackers');
      expect(ai(s)).toEqual({ type: 'DeclareAttackers', player: 'P1', attacks: cards ? [] : [{ attacker: titan, defender: 'P2' }] });
    }
  });

  it('blocking a 2/2 while its controller has mana open: the 3/9 that survives a pump blocks, not the 3/3 that only just would; with no mana open, the first one', () => {
    for (const open of [true, false]) {
      let s = newGame();
      const coeurl = put(s, 'P1', 'coeurl');
      if (open) put(s, 'P1', 'forest');
      handOnly(s, 'P1', [put(s, 'P1', 'lightning-bolt', 'hand')]);
      const beast = put(s, 'P2', 'beast-3-3-token-eoc', 'battlefield', { isToken: true });
      const yargle = put(s, 'P2', 'yargle-goliath-of-otaria');
      handOnly(s, 'P2', []);
      s = toBlocks(s, coeurl);
      expect(ai(s)).toEqual({ type: 'DeclareBlockers', player: 'P2', blocks: [{ blocker: open ? yargle : beast, attacker: coeurl }] });
    }
  });

  it('Giant Growth: no block counting on it when the 4/4’s controller has mana open (a pump of theirs would beat ours)', () => {
    for (const open of [true, false]) {
      let s = newGame();
      const titan = put(s, 'P1', 'gigastorm-titan');
      if (open) put(s, 'P1', 'forest');
      handOnly(s, 'P1', [put(s, 'P1', 'lightning-bolt', 'hand')]);
      const growth = put(s, 'P2', 'giant-growth', 'hand');
      const coeurl = put(s, 'P2', 'coeurl');
      put(s, 'P2', 'forest');
      handOnly(s, 'P2', [growth]);
      s = toBlocks(s, titan);
      expect(ai(s)).toEqual({ type: 'DeclareBlockers', player: 'P2', blocks: open ? [] : [{ blocker: coeurl, attacker: titan }] });
    }
  });
});

describe('rules simplifications, part 83 (found by the drafted-deck games): cards of a player who has left the game', () => {
  it('an Island of theirs exiled "you may play it this turn" can’t be played once they’re eliminated (rule 800.4a)', () => {
    let s = goTo(newGame(3), 'main1');
    const forest = put(s, 'P1', 'forest');
    const island = put(s, 'P2', 'island', 'exile');
    s.cards[island]!.playableFromExile = { player: 'P1', source: forest, untilTurn: s.turnNumber };
    const play: Action = { type: 'PlayLand', player: 'P1', card: island };
    expect(getLegalActions(s)).toContainEqual(play);
    // P2 drops to 0 life; the state-based actions after P1's next action eliminate them.
    s.players.P2!.life = 0;
    s = act(s, { type: 'ActivateManaAbility', player: 'P1', card: forest, mana: 'G' });
    expect(s.players.P2!.eliminated).toBe(true);
    expect(s.pending.kind === 'priority' && s.pending.player).toBe('P1');
    expect(getLegalActions(s)).not.toContainEqual(play);
    rejected(s, play);
    expect(s.players.P2!.battlefield).toEqual([]);
  });
});
