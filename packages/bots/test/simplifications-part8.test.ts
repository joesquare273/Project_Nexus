// Rules simplifications, part 8: proliferate is the player's choice, and
// "you may cast target card from your graveyard" happens right away.
import { describe, expect, it } from 'vitest';
import { getLegalActions, type GameState } from '@nexus/engine';
import { act, cast, goTo, mana, newGame, put, settle } from './kit-helpers.ts';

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
