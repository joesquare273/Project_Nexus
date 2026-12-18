// Permanents sliding to their new places. When a card arrives, leaves, taps,
// joins a token stack or is dragged out of its row, the rest of the battlefield
// is laid out again at once; without help every other card would jump. So just
// before React changes the page, the board notes where each card is drawn
// (BeforeCommit), and afterwards each card that moved starts from there and
// glides to its new spot (a "FLIP" animation). Only the transform changes, so
// the browser doesn't lay the board out again on every frame.

import { Component } from 'react';
import { reduceMotion } from './boardEls.ts';

/** Where a card is drawn on screen, in viewport pixels. */
export interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}
export type Spots = Map<string, Spot>;

/** How long a card takes to slide to its new place. */
export const GLIDE_MS = 320;
const GLIDE_EASING = 'cubic-bezier(0.25, 0.8, 0.25, 1)';

/**
 * Calls `read` in every commit it is part of, before React changes the page,
 * so `read` sees where everything is drawn just before (part-way through a
 * glide included). Renders nothing.
 */
export class BeforeCommit extends Component<{ read: () => void }> {
  override getSnapshotBeforeUpdate(): null {
    this.props.read();
    return null;
  }
  // React wants this next to getSnapshotBeforeUpdate.
  override componentDidUpdate(): void {}
  override render(): null {
    return null;
  }
}

/** Which elements glide, and how. */
export interface GlideOptions {
  /** The data attribute naming each element: `card` (data-card, the default) or `stack-item`. */
  key?: string;
  /** Whether an element that changed size resizes smoothly (the board); false only moves it (the hand, the stack panel). */
  resize?: boolean;
  /**
   * Measure where each element is within `root` rather than on the screen
   * (spotsIn with `relative`), so a root that glides itself (the stack inside
   * the life totals) doesn't move its elements a second time.
   */
  relative?: boolean;
}

/**
 * Where each element inside `root` is drawn right now, by its data-`key` (a
 * card id by default), on the screen or, `relative`, within `root`. One that
 * isn't drawn has no spot.
 */
export function spotsIn(root: Element | null, key = 'card', relative = false): Spots {
  const spots: Spots = new Map();
  if (!root) return spots;
  const at = relative ? root.getBoundingClientRect() : { left: 0, top: 0 };
  root.querySelectorAll<HTMLElement>(`[data-${key}]`).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) spots.set(el.getAttribute(`data-${key}`)!, { left: r.left - at.left, top: r.top - at.top, width: r.width, height: r.height });
  });
  return spots;
}

/**
 * How far, in screen pixels, a card now laid out at `to` is moved back to be
 * drawn where it was (`from`), and how much it is scaled; null when it hasn't
 * visibly moved.
 */
export function glideDelta(from: Spot, to: Spot, resize = true): { dx: number; dy: number; s: number } | null {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) return null;
  if (resize && Math.abs(from.width / from.height - to.width / to.height) < 0.02) {
    // The same shape (moved, or the row's cards grew or shrank): its center glides and it resizes smoothly.
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = from.width / to.width;
    return Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.01 ? null : { dx, dy, s };
  }
  // Tapped or untapped: its picture hangs from the top-left corner, so that corner glides;
  // the card turning sideways is its own transition (.bf-inner). Without resizing (the hand,
  // a stack entry whose text now wraps) the corner glides too, so growing in place never moves it.
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  return Math.abs(dx) < 1 && Math.abs(dy) < 1 ? null : { dx, dy, s: 1 };
}

const glideTransform = (x: number, y: number, s: number) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${Math.abs(s - 1) < 0.01 ? '' : ` scale(${s.toFixed(4)})`}`;

/**
 * The transform that draws a card now laid out at `to` back where it was
 * drawn (`from`), or null when it hasn't visibly moved. `scale` is how much
 * the board around it is scaled (a 4-player seat shrinks to fit), since a
 * transform moves the card in its own, unscaled pixels.
 */
export function glideFrom(from: Spot, to: Spot, scale = 1): string | null {
  const d = scale > 0 ? glideDelta(from, to) : null;
  return d && glideTransform(d.dx / scale, d.dy / scale, d.s);
}

/**
 * A glide is added after the element's own transform (a hand card's tilt, a
 * lifted card), so it moves along the element's own axes: this turns a move
 * on screen into one along them.
 */
export function alongOwnAxes(x: number, y: number, own: { a: number; b: number; c: number; d: number } | null): { x: number; y: number } {
  if (!own) return { x, y };
  const det = own.a * own.d - own.b * own.c;
  if (Math.abs(det) < 1e-6) return { x, y };
  return { x: (own.d * x - own.c * y) / det, y: (own.a * y - own.b * x) / det };
}
const ownTransform = (el: HTMLElement) => {
  const t = typeof getComputedStyle === 'function' ? getComputedStyle(el).transform : 'none';
  return t && t !== 'none' && typeof DOMMatrixReadOnly === 'function' ? new DOMMatrixReadOnly(t) : null;
};

/** A card's glide while it runs: where it started from (as a transform), the spot it is heading for, and how long it waited. */
interface Run {
  animation: Animation;
  transform: string;
  to: Spot;
  delay: number;
}
/** Until when the board holds still (performance.now() time): a card destroyed by damage is still shown where it was. */
let heldUntil = 0;

/**
 * Cards that move in the next `ms` wait in place before gliding: a creature
 * destroyed in combat stays in its spot until its hit lands (Flights), and the
 * rest of its row closes the gap only as it leaves.
 */
export function holdBoard(ms: number): void {
  heldUntil = Math.max(heldUntil, performance.now() + ms);
}
/** Each card's glide while it runs, so the next change starts from where the card is drawn and not from its end. */
const gliding = new WeakMap<HTMLElement, Run>();
/** Card elements already on the board: one drawn again (now in a group or a stack) doesn't arrive a second time. */
const known = new WeakSet<HTMLElement>();

const near = (a: Spot, b: Spot) =>
  Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/**
 * After the board changed: each card in `root` that was drawn somewhere else
 * just before (`before`, from spotsIn) glides from there to its new spot. A
 * card still gliding towards the same spot carries on without starting over.
 * Cards that weren't there before (arriving, flying in) are left to their own
 * animations.
 */
export function glide(root: HTMLElement | null, before: Spots, options: GlideOptions = {}): void {
  if (!root) return;
  const key = options.key ?? 'card';
  const els = [...root.querySelectorAll<HTMLElement>(`[data-${key}]`)];
  // Where each card is laid out now, without the glide it may still be on.
  const running = new Map<HTMLElement, { run: Run; time: number }>();
  for (const el of els) {
    const run = gliding.get(el);
    if (!run) continue;
    running.set(el, { run, time: Number(run.animation.currentTime ?? 0) });
    run.animation.cancel();
    gliding.delete(el);
  }
  const still = reduceMotion();
  const box = root.getBoundingClientRect();
  const at = options.relative ? box : { left: 0, top: 0 };
  const scale = root.offsetWidth > 0 ? box.width / root.offsetWidth : 1;
  const moves: { el: HTMLElement; transform: string; to: Spot; time: number; delay: number }[] = [];
  const wait = Math.max(0, Math.round(heldUntil - performance.now()));
  for (const el of els) {
    const fresh = !known.has(el);
    known.add(el);
    const from = before.get(el.getAttribute(`data-${key}`)!);
    if (!from) continue;
    if (fresh) for (const a of el.getAnimations?.() ?? []) if ((a as CSSAnimation).animationName === 'arrive') a.cancel();
    if (still || typeof el.animate !== 'function') continue;
    const r = el.getBoundingClientRect();
    const to = { left: r.left - at.left, top: r.top - at.top, width: r.width, height: r.height };
    const was = running.get(el);
    if (was && near(was.run.to, to)) {
      moves.push({ el, transform: was.run.transform, to, time: was.time, delay: was.run.delay });
      continue;
    }
    const d = scale > 0 ? glideDelta(from, to, options.resize ?? true) : null;
    if (!d) continue;
    const { x, y } = alongOwnAxes(d.dx / scale, d.dy / scale, ownTransform(el));
    moves.push({ el, transform: glideTransform(x, y, d.s), to, time: 0, delay: wait });
  }
  for (const { el, transform, to, time, delay } of moves) {
    // While the board holds, the card waits where it was drawn (the first frame fills the wait).
    // Added to the element's own transform (a hand card's tilt), which it keeps throughout.
    const animation = el.animate([{ transform }, { transform: 'none' }], { duration: GLIDE_MS, easing: GLIDE_EASING, delay, fill: 'backwards', composite: 'add' });
    if (time > 0) animation.currentTime = time;
    const run = { animation, transform, to, delay };
    gliding.set(el, run);
    animation.onfinish = () => {
      if (gliding.get(el) === run) gliding.delete(el);
    };
  }
}
