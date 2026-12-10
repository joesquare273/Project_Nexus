// Rules simplifications, part 7: reflexive "when you do" triggers (Auron,
// Espers to Magicite), Good King Mog XII choosing its token, Clever
// Concealment's "any number", and Partner with's "target player".
import { describe, expect, it } from 'vitest';
import { currentDefinition, getLegalActions, type GameState } from '@nexus/engine';
import { act, card, goTo, mana, newGame, put, settle } from './kit-helpers.ts';

const tokens = (s: GameState) => Object.values(s.cards).filter((c) => c.isToken && c.zone === 'battlefield').map((c) => c.id);

describe('rules simplifications, part 7', () => {
  it('Auron: the counter goes on first, then a reflexive trigger targets a creature with less power than Auron has now', () => {
    let s = newGame();
    const auron = put(s, 'P1', 'auron-venerated-guardian'); // 2/5, 3/6 with the counter
    const two = put(s, 'P2', 'undercity-dire-rat'); // power 2: not less than 2, but less than 3
    s = goTo(s, 'declareAttackers', { accept: false });
    s = act(s, { type: 'DeclareAttackers', player: 'P1', attacks: [{ attacker: auron, defender: 'P2' }] });
    // Resolve the attack trigger only: the reflexive trigger then asks for its target.
    for (let i = 0; i < 10 && s.pending.kind === 'priority' && s.cards[auron]!.counters === undefined; i++) s = act(s, { type: 'PassPriority', player: s.pending.player });
    expect(s.cards[auron]!.counters).toBe(1);
    s = settle(s, { targets: (opts) => opts.find((t) => t[0]?.kind === 'card' && t[0].card === two)! }).state;
    expect(s.cards[two]!.zone).toBe('exile');
  });

  it('Espers to Magicite: the copy comes from a reflexive trigger that uses the stack', () => {
    let s = newGame();
    const creature = put(s, 'P2', 'undercity-dire-rat', 'graveyard');
    const espers = put(s, 'P1', 'espers-to-magicite', 'hand');
    mana(s, 'P1', { B: 1, C: 3 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: espers, targets: [] });
    for (let i = 0; i < 4 && s.cards[espers]!.zone === 'stack'; i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    expect(s.cards[creature]!.zone).toBe('exile');
    // The spell has resolved; the trigger's target is chosen as it goes on the stack (part 33), then players may respond.
    expect(s.pending).toMatchObject({ kind: 'chooseTargets', player: 'P1' });
    s = act(s, { type: 'ChooseTargets', player: 'P1', targets: [{ kind: 'card', card: creature }] });
    expect(s.stack).toHaveLength(1);
    expect(s.stack[0]!.kind).toBe('ability');
    expect(s.stack[0]!.targets).toEqual([{ kind: 'card', card: creature }]);
    s = settle(s).state;
    expect(tokens(s)).toHaveLength(1);
  });

  it('Good King Mog XII: the token to copy is chosen as the trigger resolves, not targeted', () => {
    let s = newGame();
    const mog = put(s, 'P1', 'summon-good-king-mog-xii', 'battlefield', { namedCounters: { lore: 2 } });
    const moogle = put(s, 'P1', 'moogle-token', 'battlefield', { isToken: true });
    const treasure = put(s, 'P1', 'treasure-token', 'battlefield', { isToken: true });
    s.delayedTriggers = [{ source: mog, sourceObject: s.cards[mog]!.zoneChanges ?? 0, controller: 'P1', turn: s.turnNumber, spec: s.cardDefs['summon-good-king-mog-xii']!.triggers![1]!.effects[0]!.trigger! }];
    const spell = put(s, 'P1', 'harmonize', 'hand');
    for (let i = 0; i < 3; i++) put(s, 'P1', 'island', 'library');
    mana(s, 'P1', { G: 2, C: 2 });
    s = act(s, { type: 'CastSpell', player: 'P1', card: spell, targets: [] });
    // No target was asked for the trigger.
    expect(s.pending.kind).not.toBe('chooseTargets');
    for (let i = 0; i < 10 && !(s.pending.kind === 'chooseCards' && s.pending.purpose === 'copyToken'); i++) s = act(s, { type: 'PassPriority', player: (s.pending as { player: string }).player });
    expect(s.pending).toMatchObject({ kind: 'chooseCards', purpose: 'copyToken', min: 1, max: 1 });
    expect((s.pending as { cards: string[] }).cards.sort()).toEqual([moogle, treasure].sort());
    s = settle(act(s, { type: 'ChooseCards', player: 'P1', cards: [treasure] })).state;
    expect(tokens(s).filter((id) => currentDefinition(s, s.cards[id]!).name === 'Treasure')).toHaveLength(2);
    expect(tokens(s).filter((id) => currentDefinition(s, s.cards[id]!).name === 'Moogle')).toHaveLength(1);
  });

  it('Clever Concealment: any number of your nonland permanents phase out (more than six)', () => {
    let s = newGame();
    const mine = Array.from({ length: 8 }, () => put(s, 'P1', 'undercity-dire-rat'));
    const spell = put(s, 'P1', 'clever-concealment', 'hand');
    mana(s, 'P1', { W: 2, C: 2 });
    const all = getLegalActions(s).find((a) => a.type === 'CastSpell' && a.card === spell && (a.targets?.length ?? 0) === 8 && !a.convoke?.length);
    expect(all).toBeTruthy();
    s = settle(act(s, all!)).state;
    expect(mine.every((id) => s.cards[id]!.phasedOut)).toBe(true);
  });

  it('Partner with: the target player searches their own library and may take the partner', () => {
    for (const take of [true, false]) {
      let s = newGame();
      const theirs = put(s, 'P2', 'alisaie-leveilleur', 'library');
      const alphinaud = put(s, 'P1', 'alphinaud-leveilleur', 'hand');
      mana(s, 'P1', { U: 1, C: 3 });
      s = act(s, { type: 'CastSpell', player: 'P1', card: alphinaud, targets: [] });
      // Resolve the spell, target P2 with the trigger, and resolve it (up to the search).
      for (let i = 0; i < 12 && s.pending.kind !== 'chooseCards'; i++) {
        const p = s.pending as { kind: string; player: string };
        s = act(s, p.kind === 'chooseTargets' ? { type: 'ChooseTargets', player: p.player, targets: [{ kind: 'player', player: 'P2' }] } : { type: 'PassPriority', player: p.player });
      }
      expect(s.pending).toMatchObject({ kind: 'chooseCards', player: 'P2', purpose: 'search', cards: [theirs], min: 0 });
      s = settle(act(s, { type: 'ChooseCards', player: 'P2', cards: take ? [theirs] : [] })).state;
      expect(s.cards[theirs]!.zone).toBe(take ? 'hand' : 'library');
    }
  });
});
