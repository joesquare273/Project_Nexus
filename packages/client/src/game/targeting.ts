import type { GameEvent, GameState, Target } from '@nexus/engine';
import { cardName } from '@nexus/bots/narrate';
export interface TargetNotice { source: string; controller: string; sourceCard: string; targets: Target[]; labels: string[]; /** A triggered ability: its card is outlined in red and labelled "Trigger" (shown even with no targets). */ trigger?: boolean; /** An attack or block: the board's combat lines show it for as long as combat lasts, so no passing arc. */ combat?: boolean }
/** Keep public names readable even after a target leaves the battlefield. */
export function targetNotice(s: GameState, source: string, controller: string, targets: Target[], trigger = false): TargetNotice | null {
 const actual = targets.filter(t => t.kind !== 'none');
 if (!actual.length && !trigger) return null;
 const labels = actual.map(t => {
  if (t.kind === 'player') return t.player;
  if (t.kind === 'card') return (s.cards[t.card]?.controller ?? s.cards[t.card]?.owner ?? '?') + ' · ' + cardName(s,t.card);
  if (t.kind === 'ability') {
   const item = s.stack.find(i => i.id === t.ability);
   return item ? item.controller + ' · ' + cardName(s,item.kind === 'spell' ? item.card : item.source) + ' (ability)' : 'Stack ability';
  }
  return '';
 });
 return { source:cardName(s,source), controller, sourceCard:source, targets:structuredClone(actual), labels, ...(trigger ? { trigger: true } : {}) };
}
export function eventTargetNotices(s: GameState, events: GameEvent[]): TargetNotice[] {
 return events.flatMap(e => {
  if (e.type === 'AttackDeclared' || e.type === 'BlockDeclared') {
   const source = e.type === 'AttackDeclared' ? e.attacker : e.blocker;
   const target: Target = e.type === 'AttackDeclared' ? { kind:'player', player:e.defendingPlayer } : { kind:'card', card:e.attacker };
   const n = targetNotice(s,source,s.cards[source]!.controller,[target]);
   if (n) { n.source += e.type === 'AttackDeclared' ? ' attacks' : ' blocks'; n.combat = true; }
   return n ? [n] : [];
  }
  if (e.type !== 'SpellCast' && e.type !== 'AbilityActivated' && e.type !== 'AbilityTriggered') return [];
  const n = targetNotice(s,e.card,e.type === 'SpellCast' ? e.player : e.controller,e.targets,e.type === 'AbilityTriggered');
  if (n && e.type === 'AbilityTriggered') n.source += ' triggers';
  return n ? [n] : [];
 });
}
