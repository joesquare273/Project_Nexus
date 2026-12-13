// Invariants that must hold after every action in any game. Used by the
// fuzz tests and the long fuzz script (PRD 16).

import { currentDefinition, MANA_TYPES, type GameState, type InstanceId } from '@nexus/engine';
import { visibleCards } from '../../engine/src/redact.ts';

/** Returns a list of broken invariants. Empty means the state is consistent. */
export function checkInvariants(s: GameState): string[] {
  const problems: string[] = [];
  if (s.monarch && s.players[s.monarch]?.eliminated) problems.push('an eliminated player is still monarch');
  const seen = new Map<string, number>();
  const note = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);

  for (const pid of s.turnOrder) {
    const p = s.players[pid]!;
    for (const zone of ['library', 'hand', 'battlefield', 'graveyard', 'exile', 'command'] as const) {
      for (const id of p[zone]) {
        note(id);
        const c = s.cards[id];
        if (!c) problems.push(`${pid}.${zone} lists unknown card ${id}`);
        else if (c.zone !== zone || c.owner !== pid) problems.push(`${id} listed in ${pid}.${zone} but is ${c.owner}.${c.zone}`);
      }
    }
    for (const id of p.phasedOut ?? []) {
      note(id);
      const c = s.cards[id];
      if (!c?.phasedOut || c.zone !== 'battlefield' || c.owner !== pid) problems.push(`${id} listed as phased out for ${pid} but isn't`);
    }
    for (const t of MANA_TYPES) if (p.manaPool[t] < 0) problems.push(`${pid} has negative ${t} mana`);
    for (const t of MANA_TYPES) {
      if ((p.creatureScryMana ?? []).filter(unit => unit.mana === t).length > p.manaPool[t]) problems.push(`${pid} has more scry riders than ${t} mana`);
    }
    if (!Number.isInteger(p.life)) problems.push(`${pid} life is ${p.life}`);
    if (p.eliminated && (p.battlefield.length > 0 || (p.phasedOut?.length ?? 0) > 0)) problems.push(`eliminated ${pid} still has permanents`);
  }
  // A player asked to choose among cards must be able to see them, on the local board and online (Satyr Wayfinder once showed an empty list).
  const p = s.pending;
  const shown: InstanceId[] =
    p.kind === 'chooseCards' ? [...p.cards, ...(p.looked ?? [])]
    : p.kind === 'surveil' || p.kind === 'exileTop' || p.kind === 'commanderZone' ? [p.card]
    : p.kind === 'chooseLegend' ? p.cards
    : [];
  // (The local board's view.ts uses the same rule as redact.ts; eoc-cards.test.ts checks both for Satyr Wayfinder.)
  if (shown.length && 'player' in p && s.players[p.player]) {
    const visible = visibleCards(s, p.player);
    for (const id of shown) {
      if (s.cards[id] && !visible.has(id)) problems.push(`${p.player} must choose among ${id} (${s.cards[id]!.defId}, ${s.cards[id]!.zone}) but can't see it (${p.kind}${p.kind === 'chooseCards' ? ' ' + p.purpose : ''})`);
    }
  }
  for (const item of s.stack) {
    if (item.kind === 'ability') {
      if (!item.rule && !s.cards[item.source]) problems.push(`ability ${item.id} has unknown source ${item.source}`);
      if (s.players[item.controller]!.eliminated) problems.push(`ability ${item.id} belongs to an eliminated player`);
      continue;
    }
    note(item.card);
    if (s.cards[item.card]?.zone !== 'stack') problems.push(`stack item ${item.id} card is not on the stack`);
  }
  const resolving = s.resolving?.item;
  if (resolving?.kind === 'spell') {
    note(resolving.card);
    if (s.cards[resolving.card]?.zone !== 'stack') problems.push(`resolving spell ${resolving.id} card is not on the stack`);
  }
  for (const t of s.triggerQueue) {
    if (s.players[t.controller]!.eliminated) problems.push(`queued trigger from ${t.source} belongs to an eliminated player`);
  }
  if (s.pending.kind === 'priority' && s.triggerQueue.length > 0 && !s.triggersHeld) problems.push('priority given with triggers still queued');
  if (s.pending.kind === 'decide' && s.stack.at(-1)?.id !== s.pending.item) problems.push('deciding on an ability not on top');
  if (s.pending.kind === 'chooseDefender' && (!s.resolving || !s.combat)) problems.push('choosing a defender without a resolving effect and combat');
  if (s.pending.kind === 'surveil' && !s.resolving) problems.push('surveilling with nothing resolving');
  if (s.pending.kind === 'priority' && s.resolving) problems.push('priority given while something is still resolving');
  if (s.pending.kind === 'mulligan' || s.pending.kind === 'bottomCards') {
    if (s.turnNumber !== 1 || s.step !== 'untap') problems.push('mulligans after the first turn started');
    if (s.stack.length > 0 || s.triggerQueue.length > 0) problems.push('spells or triggers during mulligans');
  }
  if (s.pending.kind === 'bottomCards' && s.pending.count > s.players[s.pending.player]!.hand.length) {
    problems.push(`asked to bottom ${s.pending.count} cards from a smaller hand`);
  }
  for (const pid of s.turnOrder) {
    const p = s.players[pid]!;
    for (const t of MANA_TYPES) if (p.equipmentMana[t] < 0) problems.push(`${pid} has negative Equipment-only ${t} mana`);
    for (const t of MANA_TYPES) if (p.noncreatureSpellMana[t] < 0) problems.push(`${pid} has negative noncreature-only ${t} mana`);
  }
  for (const c of Object.values(s.cards)) {
    const n = seen.get(c.id) ?? 0;
    // Tokens that left the battlefield, and copies of spells that left the stack (rule 707.10a), ceased to exist and aren't in any zone.
    if (c.zone === 'void') {
      if (!c.isToken && !c.spellCopy) problems.push(`card ${c.id} is in the void; only tokens and spell copies cease to exist`);
      if (n !== 0) problems.push(`${c.id} ceased to exist but is still listed`);
      continue;
    }
    if (n !== 1) problems.push(`${c.id} appears in ${n} zones`);
    if (c.isToken && c.zone !== 'battlefield') problems.push(`token ${c.id} is in ${c.zone}`);
    // Animate Dead enchants a creature card in a graveyard until its "when this Aura enters" trigger returns it.
    const host = c.attachedTo ? s.cards[c.attachedTo] : undefined;
    const graveyardHost = c.zone === 'battlefield' && host?.zone === 'graveyard' && !c.enchantsReturned && !!currentDefinition(s, c).enchantGraveyardCreature;
    if (c.attachedTo && host?.zone !== 'battlefield' && !graveyardHost) problems.push(`${c.id} is attached to something off the battlefield`);
    if ((c.counters ?? 0) < 0) problems.push(`${c.id} has negative counters`);
    for (const [kind, n] of Object.entries(c.namedCounters ?? {})) if (!(n > 0)) problems.push(`${c.id} has ${n} ${kind} counters`);
    // Suspend: time counters stay on a card in exile (rule 702.62a).
    if (c.namedCounters && c.zone !== 'battlefield' && Object.entries(c.namedCounters).some(([kind, n]) => n > 0 && !(kind === 'time' && c.zone === 'exile'))) problems.push(`${c.id} has counters off the battlefield`);
    if (c.damage < 0) problems.push(`${c.id} has negative damage`);
    if (c.zone !== 'battlefield' && (c.tapped || c.damage > 0)) problems.push(`${c.id} carries battlefield state in ${c.zone}`);
  }
  if (s.pending.kind !== 'gameOver' && s.players[s.pending.player]!.eliminated) {
    problems.push(`waiting on eliminated player ${s.pending.player}`);
  }
  // An active player who left the game: their turn goes on without them (rule 800.4), but nothing of theirs stays.
  if (s.pending.kind !== 'gameOver' && s.players[s.activePlayer]!.eliminated) {
    if (s.step === 'untap') problems.push(`turn of eliminated player ${s.activePlayer} began`);
    for (const c of Object.values(s.cards)) if (c.zone === 'battlefield' && (c.controller === s.activePlayer || c.owner === s.activePlayer)) problems.push(`${c.id} of eliminated active player ${s.activePlayer} is on the battlefield`);
  }
  return problems;
}
