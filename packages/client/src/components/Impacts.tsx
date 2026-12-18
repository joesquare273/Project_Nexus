// What just happened, shown where it happened: damage, life gained or lost and
// counters float up from the card or player they landed on, and a line runs
// from a spell or ability to its targets so nobody has to guess where an
// effect came from (friend's playtest notes; Hodent: signs and feedback).

import { useLayoutEffect, useRef, useState } from 'react';
import type { Target } from '@nexus/engine';
import type { Impact } from '../game/session.ts';
import type { TargetNotice } from '../game/targeting.ts';
import { center, lungeOffset } from '../game/combat.ts';
import { cardEl, HIT_MS, LUNGE_MS, playerEl, reduceMotion, strikeEl, visibleBox } from './boardEls.ts';

const FLOAT_MS = 1700;
const LINK_MS = 2600;
/** At most this many numbers from one batch (a board wipe shouldn't fill the screen). */
const MAX_FLOATS = 16;

const targetEl = (t: Target) => (t.kind === 'card' ? cardEl(t.card) : t.kind === 'player' ? playerEl(t.player) : null);

/**
 * Combat damage lands: each creature that dealt it lunges at what it hit and springs back
 * (one lunge per creature, toward its first target; first and regular damage steps each get theirs).
 * A creature the damage destroyed still lunges and is still hit: its stand-in waits where it was (strikeEl).
 */
function lunge(fresh: readonly Impact[]): void {
  if (reduceMotion()) return;
  const done = new Set<string>();
  for (const i of fresh) {
    if (!i.strike || done.has(i.strike)) continue;
    done.add(i.strike);
    const el = strikeEl(i.strike);
    const from = visibleBox(el);
    const to = visibleBox(i.card ? strikeEl(i.card) : i.player ? playerEl(i.player) : null);
    if (!el || !from || !to || typeof el.animate !== 'function') continue;
    // The board may be scaled to fit: move in the card's own pixels (a stand-in isn't scaled, but may be turned sideways).
    const scale = el.dataset.ghost ? 1 : el.offsetWidth > 0 ? from.width / el.offsetWidth : 1;
    const o = lungeOffset(center(from), center(to));
    const at = `${(o.x / scale).toFixed(1)}px ${(o.y / scale).toFixed(1)}px`;
    el.animate(
      // Speeding up into the hit, which lands exactly HIT_MS in (40% of the way), then easing back.
      [{ translate: '0 0', easing: 'cubic-bezier(0.4, 0, 0.9, 0.7)' }, { translate: at, offset: 0.4, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' }, { translate: '0 0' }],
      { duration: LUNGE_MS },
    );
  }
}

interface Float {
  key: number;
  kind: Impact['kind'];
  text: string;
  x: number;
  y: number;
  delay: number;
}

interface Link {
  key: number;
  from: { x: number; y: number };
  to: { x: number; y: number }[];
  trigger: boolean;
}

export function Impacts({ impacts, notices }: { impacts: readonly Impact[]; notices: readonly TargetNotice[] }) {
  // Impacts from before the board appeared don't show.
  const seen = useRef(impacts.length);
  const lastNotice = useRef(notices[0]);
  const nextLink = useRef(1);
  const [floats, setFloats] = useState<Float[]>([]);
  const [links, setLinks] = useState<Link[]>([]);

  useLayoutEffect(() => {
    const fresh = impacts.slice(seen.current);
    seen.current = impacts.length;
    // Shown once this change is drawn: by then a card the damage destroyed has its stand-in (Flights) to be hit.
    if (fresh.length > 0) requestAnimationFrame(() => show(fresh));

    // New spells, abilities, triggers, attacks and blocks with targets: a line from each to its targets.
    const end = notices.indexOf(lastNotice.current!);
    // Attacks and blocks have their own lines for the whole combat (CombatLines).
    const newer = (end === -1 ? notices.slice(0, 1) : notices.slice(0, end)).filter((n) => !n.combat).slice(0, 6);
    lastNotice.current = notices[0];
    const made: Link[] = [];
    for (const notice of newer) {
      const from = visibleBox(cardEl(notice.sourceCard));
      const to = notice.targets.map((t) => visibleBox(targetEl(t))).filter((r): r is DOMRect => !!r);
      if (!from || to.length === 0 || reduceMotion()) continue;
      made.push({
        key: nextLink.current++,
        from: { x: from.left + from.width / 2, y: from.top + from.height / 2 },
        to: to.map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })),
        trigger: !!notice.trigger,
      });
    }
    if (made.length > 0) {
      setLinks((l) => [...l.slice(-4), ...made]);
      window.setTimeout(() => setLinks((l) => l.filter((x) => !made.includes(x))), LINK_MS);
    }
  });

  /** Lunges, then the numbers and the red flash, each where it landed: combat damage when its lunge reaches it. */
  function show(fresh: readonly Impact[]) {
    lunge(fresh);
    // Damage (or life) to the same card or player in one batch shows as one total: two attackers hitting for 2 and 4 show -6.
    const merged: Impact[] = [];
    for (const i of fresh) {
      const same = i.kind !== 'counter' ? merged.find((m) => m.kind === i.kind && m.card === i.card && m.player === i.player) : undefined;
      if (same) same.text = `${i.kind === 'gain' ? '+' : '-'}${Math.abs(Number(same.text)) + Math.abs(Number(i.text))}`;
      else merged.push({ ...i });
    }
    const added: Float[] = [];
    const perSpot = new Map<string, number>();
    const contact = reduceMotion() ? 0 : HIT_MS;
    for (const i of merged.slice(-MAX_FLOATS)) {
      const el = i.card ? strikeEl(i.card) : i.player ? playerEl(i.player) : null;
      const r = visibleBox(el);
      if (!r || !el) continue;
      // Several numbers on one spot stack upward instead of overlapping.
      const spot = i.card ?? i.player ?? '';
      const n = perSpot.get(spot) ?? 0;
      perSpot.set(spot, n + 1);
      // Kept clear of the window's edges.
      const x = Math.min(window.innerWidth - 50, Math.max(50, r.left + r.width / 2));
      const y = Math.max(40, r.top + r.height / 2 - n * 34);
      const at = i.strike ? contact : 0;
      added.push({ key: i.key, kind: i.kind, text: i.text, x, y, delay: at + n * 250 });
      if (i.kind === 'damage' || i.kind === 'loss') {
        window.setTimeout(() => {
          el.classList.remove('impact-hit');
          void el.offsetWidth; // restart the animation
          el.classList.add('impact-hit');
          window.setTimeout(() => el.classList.remove('impact-hit'), 800);
        }, at);
      }
    }
    if (added.length > 0) {
      setFloats((f) => [...f, ...added]);
      const longest = Math.max(...added.map((a) => a.delay));
      window.setTimeout(() => setFloats((f) => f.filter((x) => !added.includes(x))), FLOAT_MS + 400 + longest);
    }
  }

  return (
    <div className="impacts" aria-hidden="true">
      {links.length > 0 && (
        <svg className="target-links" width="100%" height="100%">
          <defs>
            <marker id="target-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--target-line)" />
            </marker>
          </defs>
          {links.flatMap((l) =>
            l.to.map((t, i) => {
              // A gentle arc, so lines to several targets don't sit on top of each other.
              const mx = (l.from.x + t.x) / 2, my = (l.from.y + t.y) / 2 - 40 - i * 12;
              return <path key={`${l.key}-${i}`} className={`target-link ${l.trigger ? 'trigger' : ''}`} d={`M${l.from.x},${l.from.y} Q${mx},${my} ${t.x},${t.y}`} markerEnd="url(#target-arrow)" />;
            }),
          )}
        </svg>
      )}
      {floats.map((f) => (
        <span key={f.key} className={`impact-float ${f.kind}`} style={{ left: f.x, top: f.y, animationDelay: `${f.delay}ms` }}>
          {f.text}
        </span>
      ))}
    </div>
  );
}
