// Who's fighting whom, for as long as combat lasts: a red line from each
// attacker to the player or planeswalker it attacks, and a teal line from each
// blocker to the attacker it blocks (faint once an attacker is blocked). Your
// own choices show as dashed lines while you pick. The lines follow the cards
// every frame, so they stay attached while cards tap, step forward or the
// board rescales, without re-rendering React. They fade in as attacks and
// blocks are declared, and fade out where they were when combat ends.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { combatLinks, edgePoint, center, type CombatLink, type PlannedCombat } from '../game/combat.ts';
import type { GameView } from '@nexus/engine';
import { cardEl, playerEl, visibleBox } from './boardEls.ts';

const endEl = (to: CombatLink['to']) => ('card' in to ? cardEl(to.card) : playerEl(to.player));
/** How long the lines of a combat that ended take to fade out. */
const FADE_MS = 350;

/** The path between two boxes, edge to edge, with a slight bend so crossing lines stay apart. */
function pathBetween(from: DOMRect, to: DOMRect, bend: number): string {
  const a = edgePoint(from, center(to), 2);
  const b = edgePoint(to, center(from), 6);
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 8) return '';
  const k = Math.min(36, len * 0.12) * bend;
  const mx = (a.x + b.x) / 2 - (dy / len) * k, my = (a.y + b.y) / 2 + (dx / len) * k;
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

export function CombatLines({ combat, planned }: { combat: GameView['combat']; planned?: PlannedCombat }) {
  const links = combatLinks(combat, planned);
  // The lines drawn at the last change, and those of a combat that just ended, fading where they were.
  const drawn = useRef<CombatLink[]>([]);
  const [fading, setFading] = useState<CombatLink[]>([]);
  const ended = links.length === 0 ? (fading.length > 0 ? fading : drawn.current.filter((l) => !l.planned)) : [];
  useLayoutEffect(() => {
    if (links.length > 0) {
      drawn.current = links;
      if (fading.length > 0) setFading([]);
      return;
    }
    const gone = drawn.current.filter((l) => !l.planned);
    drawn.current = [];
    if (gone.length > 0) setFading(gone);
  });
  useEffect(() => {
    if (fading.length === 0) return;
    const timer = window.setTimeout(() => setFading([]), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [fading]);
  const svg = useRef<SVGSVGElement>(null);
  const current = useRef(links);
  current.current = links;
  const signature = links.map((l) => `${l.key}${l.blocked ? '!' : ''}`).join(' ');

  useEffect(() => {
    if (!signature) return;
    let frame = 0;
    const draw = () => {
      const root = svg.current;
      if (root) {
        const byKey = new Map(current.current.map((l) => [l.key, l]));
        // Tokens in one stack attacking together share one card on screen: one line for them.
        const drawn = new Set<string>();
        root.querySelectorAll<SVGPathElement>('path[data-link]').forEach((path) => {
          const link = byKey.get(path.dataset.link!);
          const fromEl = link ? cardEl(link.from) : null;
          const toEl = link ? endEl(link.to) : null;
          const from = visibleBox(fromEl);
          const to = visibleBox(toEl);
          const pair = from && to ? `${from.left},${from.top}>${to.left},${to.top}` : '';
          let d = '';
          if (link && from && to && !drawn.has(pair)) {
            drawn.add(pair);
            d = pathBetween(from, to, link.kind === 'block' ? -1 : 1);
          }
          if (path.getAttribute('d') !== d) path.setAttribute('d', d);
        });
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [signature]);

  // A line that has ended keeps the same element, so it fades from where it was drawn.
  const shown = links.length > 0 ? links : ended;
  if (shown.length === 0) return null;
  return (
    <svg ref={svg} className="combat-lines" width="100%" height="100%" aria-hidden="true">
      <defs>
        <marker id="combat-arrow-attack" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--attack)" />
        </marker>
        <marker id="combat-arrow-block" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--block)" />
        </marker>
      </defs>
      {shown.map((l) => (
        <path
          key={l.key}
          data-link={l.key}
          className={`combat-line ${l.kind}${l.blocked ? ' blocked' : ''}${l.planned ? ' planned' : ''}${links.length === 0 ? ' ended' : ''}`}
          markerEnd={`url(#combat-arrow-${l.kind})`}
        />
      ))}
    </svg>
  );
}
