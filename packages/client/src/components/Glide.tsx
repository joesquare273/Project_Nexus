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

/** Where each card inside `root` is drawn right now, by card id. A card that isn't drawn (a hidden zone) has no spot. */
export function spotsIn(root: Element | null): Spots {
  const spots: Spots = new Map();
  root?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) spots.set(el.dataset.card!, { left: r.left, top: r.top, width: r.width, height: r.height });
  });
  return spots;
}

/**
 * The transform that draws a card now laid out at `to` back where it was
 * drawn (`from`), or null when it hasn't visibly moved. `scale` is how much
 * the board around it is scaled (a 4-player seat shrinks to fit), since a
 * transform moves the card in its own, unscaled pixels.
 */
export function glideFrom(from: Spot, to: Spot, scale = 1): string | null {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0 || scale <= 0) return null;
  const px = (n: number) => `${(n / scale).toFixed(1)}px`;
  if (Math.abs(from.width / from.height - to.width / to.height) < 0.02) {
    // The same shape (moved, or the row's cards grew or shrank): its center glides and it resizes smoothly.
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = from.width / to.width;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.01) return null;
    return `translate(${px(dx)}, ${px(dy)})${Math.abs(s - 1) < 0.01 ? '' : ` scale(${s.toFixed(4)})`}`;
  }
  // Tapped or untapped: its picture hangs from the top-left corner, so that corner glides;
  // the card turning sideways is its own transition (.bf-inner).
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
  return `translate(${px(dx)}, ${px(dy)})`;
}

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
export function glide(root: HTMLElement | null, before: Spots): void {
  if (!root) return;
  const els = [...root.querySelectorAll<HTMLElement>('[data-card]')];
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
  const scale = root.offsetWidth > 0 ? box.width / root.offsetWidth : 1;
  const moves: { el: HTMLElement; transform: string; to: Spot; time: number; delay: number }[] = [];
  const wait = Math.max(0, Math.round(heldUntil - performance.now()));
  for (const el of els) {
    const fresh = !known.has(el);
    known.add(el);
    const from = before.get(el.dataset.card!);
    if (!from) continue;
    if (fresh) for (const a of el.getAnimations?.() ?? []) if ((a as CSSAnimation).animationName === 'arrive') a.cancel();
    if (still || typeof el.animate !== 'function') continue;
    const r = el.getBoundingClientRect();
    const to = { left: r.left, top: r.top, width: r.width, height: r.height };
    const was = running.get(el);
    if (was && near(was.run.to, to)) {
      moves.push({ el, transform: was.run.transform, to, time: was.time, delay: was.run.delay });
      continue;
    }
    const transform = glideFrom(from, to, scale);
    if (transform) moves.push({ el, transform, to, time: 0, delay: wait });
  }
  for (const { el, transform, to, time, delay } of moves) {
    // While the board holds, the card waits where it was drawn (the first frame fills the wait).
    const animation = el.animate([{ transform }, { transform: 'none' }], { duration: GLIDE_MS, easing: GLIDE_EASING, delay, fill: 'backwards' });
    if (time > 0) animation.currentTime = time;
    const run = { animation, transform, to, delay };
    gliding.set(el, run);
    animation.onfinish = () => {
      if (gliding.get(el) === run) gliding.delete(el);
    };
  }
}
