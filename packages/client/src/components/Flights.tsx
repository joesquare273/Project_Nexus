// Cards flying from zone to zone (hand to stack, stack to battlefield,
// battlefield to graveyard, library to hand...), so every player can follow
// what just happened and see that an effect has resolved.
//
// The board marks each card it draws with data-card and each zone with
// data-pile ("P1:graveyard", "stack"). Just before each change to the page
// this notes where each card is drawn (part-way through a glide included,
// sideways if tapped); when the session reports moves, a copy of the card
// glides from its old spot to its new one while the real card waits hidden.
// A card destroyed by damage first stays where it was until the hit lands.

import { useLayoutEffect, useRef, useState } from 'react';
import type { CardDefId, CardDefinition, InstanceId, PlayerId, ZoneName } from '@nexus/engine';
import { CardBack, CardFace } from './Card.tsx';
import { HOLD_MS } from './boardEls.ts';
import { BeforeCommit, holdBoard } from './Glide.tsx';

/** One card changing zones, as the viewer may see it. */
export interface CardMove {
  key: number;
  card?: InstanceId;
  /** Absent for a card the viewer can't see (an opponent's draw, a foretold card): it flies face down. */
  defId?: CardDefId;
  printing?: CardDefinition['printing'];
  /** Whose zone it left and whose zone it went to. */
  fromPlayer: PlayerId;
  toPlayer: PlayerId;
  from: ZoneName;
  to: ZoneName;
  /** It was dealt damage in the same batch it left the battlefield (destroyed by it): it waits for the hit to land. */
  afterHit?: boolean;
}

interface Flight {
  key: number;
  card?: InstanceId;
  defId?: CardDefId;
  printing?: CardDefinition['printing'];
  from: Face;
  to: Face;
  delay: number;
  /** Shown in place until the hit that destroyed it lands (what strikeEl finds). */
  held: boolean;
}

/** Where a card is drawn: its picture's box on screen, and whether it is turned sideways (tapped). */
export interface Face {
  left: number;
  top: number;
  width: number;
  height: number;
  turned?: boolean;
}

/** How long a card takes to fly, and the gap between cards moving together. */
const FLIGHT_MS = 520;
const STAGGER_MS = 70;
/** At most this many cards fly from one batch (a board wipe shouldn't take forever). */
const MAX_FLIGHTS = 12;
const CARD_RATIO = 1.4;

/** Where a card's picture is drawn right now; null when it isn't drawn. */
function faceOf(el: HTMLElement): Face | null {
  // A permanent's picture (.bf-inner) is what turns sideways and steps forward to attack.
  const r = (el.querySelector('.bf-inner') ?? el).getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height, turned: el.classList.contains('tapped') } : null;
}

/** Where the picture of each card on the page is drawn right now, by card id. */
function facesIn(root: Element): Map<string, Face> {
  const faces = new Map<string, Face>();
  root.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
    const face = faceOf(el);
    if (face) faces.set(el.dataset.card!, face);
  });
  return faces;
}

/** A card-sized box in the middle of a zone (a pile, an opponent's hand, the stack area). */
function zoneBox(player: PlayerId, zone: ZoneName): Face | null {
  const el = document.querySelector(`[data-pile="${zone === 'stack' ? 'stack' : `${player}:${zone}`}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // A hidden zone has no place on screen: no flight beats one from the corner.
  if (r.width === 0 && r.height === 0) return null;
  const width = Math.min(r.width, 64);
  const height = width * CARD_RATIO;
  return { left: r.left + r.width / 2 - width / 2, top: r.top + r.height / 2 - height / 2, width, height };
}

const cardEl = (id: InstanceId) => document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);

/** The copy's own box: the card upright, centered where it is drawn (a tapped card's box is its sideways picture). */
export function uprightBox(f: Face): Face {
  const width = f.turned ? f.height : f.width;
  const height = f.turned ? f.width : f.height;
  return { left: f.left + f.width / 2 - width / 2, top: f.top + f.height / 2 - height / 2, width, height };
}

/**
 * The flight's frames, for a copy drawn upright at uprightBox(from) and turned
 * around its center: it rises a little halfway, turns upright (or sideways) as
 * it goes, and lands on the destination's picture.
 */
export function flightFrames(from: Face, to: Face): Keyframe[] {
  const a = uprightBox(from);
  const b = uprightBox(to);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const sx = b.width / a.width;
  const sy = b.height / a.height;
  const r0 = from.turned ? 90 : 0;
  const r1 = to.turned ? 90 : 0;
  const n = (v: number) => +v.toFixed(3);
  return [
    { transform: `translate(0px, 0px) rotate(${r0}deg) scale(1, 1)`, opacity: 1 },
    { transform: `translate(${n(dx * 0.5)}px, ${n(dy * 0.5 - 30)}px) rotate(${(r0 + r1) / 2}deg) scale(${n((1 + sx) / 2 + 0.12)}, ${n((1 + sy) / 2 + 0.12)})`, opacity: 1, offset: 0.5 },
    { transform: `translate(${n(dx)}px, ${n(dy)}px) rotate(${r1}deg) scale(${n(sx)}, ${n(sy)})`, opacity: 1 },
  ];
}

const destroyed = (m: CardMove) => !!m.afterHit && m.from === 'battlefield';

export function CardFlights({ moves }: { moves: readonly CardMove[] }) {
  // Moves from before the board appeared (the opening hands) don't fly.
  const seen = useRef(moves.length);
  const last = useRef(new Map<string, Face>());
  const [flights, setFlights] = useState<Flight[]>([]);

  // Just before the page changes: where each card is drawn, and whether the board should hold still
  // (a card destroyed by damage stays in place, so the rest of its row waits before closing the gap).
  const before = () => {
    last.current = facesIn(document.body);
    if (moves.slice(seen.current).some(destroyed)) holdBoard(HOLD_MS);
  };

  useLayoutEffect(() => {
    const fresh = moves.slice(seen.current);
    seen.current = moves.length;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const added: Flight[] = [];
    if (!reduce) {
      for (const m of fresh.slice(-MAX_FLIGHTS)) {
        const from = (m.card && last.current.get(m.card)) || zoneBox(m.fromPlayer, m.from);
        const target = m.card ? cardEl(m.card) : null;
        const to = (target && faceOf(target)) || zoneBox(m.toPlayer, m.to);
        if (!from || !to || (Math.abs(from.left - to.left) < 4 && Math.abs(from.top - to.top) < 4)) continue;
        const held = destroyed(m) && !!m.card;
        // The real card waits, hidden, until its copy lands.
        target?.classList.add('in-flight');
        added.push({ key: m.key, ...(m.card ? { card: m.card } : {}), ...(m.defId ? { defId: m.defId, printing: m.printing } : {}), from, to, delay: added.length * STAGGER_MS + (held ? HOLD_MS : 0), held });
      }
    }
    last.current = new Map();
    if (added.length > 0) setFlights((f) => [...f, ...added]);
  });

  const land = (f: Flight) => {
    if (f.card) cardEl(f.card)?.classList.remove('in-flight');
    setFlights((all) => all.filter((x) => x.key !== f.key));
  };
  return (
    <div className="flights" aria-hidden="true">
      <BeforeCommit read={before} />
      {flights.map((f) => (
        <FlightCard key={f.key} flight={f} onLand={() => land(f)} />
      ))}
    </div>
  );
}

function FlightCard({ flight, onLand }: { flight: Flight; onLand: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Until its delay is over, the copy shows where the card was (the first frame fills the wait).
    const animation = el.animate(flightFrames(flight.from, flight.to), { duration: FLIGHT_MS, delay: flight.delay, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'both' });
    animation.onfinish = onLand;
    // Animations pause while the page isn't drawn (a background tab); the card must not stay hidden.
    const fallback = window.setTimeout(onLand, flight.delay + FLIGHT_MS + 300);
    // Unmounting (or React's development double-mount) cancels quietly.
    return () => {
      window.clearTimeout(fallback);
      animation.onfinish = null;
      animation.cancel();
    };
    // A flight is set up once, when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const box = uprightBox(flight.from);
  return (
    <div ref={ref} className="flight-card" {...(flight.held && flight.card ? { 'data-ghost': flight.card } : {})} style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
      {flight.defId ? <CardFace printing={flight.printing} defId={flight.defId} size="small" /> : <CardBack />}
    </div>
  );
}
