// Finding a card or player on the board, for the overlays that point at them
// (damage numbers, target arcs, combat lines). A token shown in a stack with
// identical tokens has no card of its own on screen, so it's found by its stack.

import type { InstanceId, PlayerId } from '@nexus/engine';

export const cardEl = (id: InstanceId): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`) ??
  document.querySelector<HTMLElement>(`[data-members~="${CSS.escape(id)}"] .bf-card`);

/**
 * A card that just left the battlefield but is still shown where it was: its
 * flying copy, holding in place until the hit that destroyed it has landed (Flights).
 */
export const ghostEl = (id: InstanceId): HTMLElement | null => document.querySelector<HTMLElement>(`[data-ghost="${CSS.escape(id)}"]`);

/** A card on the board, or its stand-in if it was just destroyed: what a lunge or a hit lands on. */
export const strikeEl = (id: InstanceId): HTMLElement | null => cardEl(id) ?? ghostEl(id);

/** Combat damage: each creature that dealt it lunges at what it hit, reaching it HIT_MS in; the damage shows then. */
export const LUNGE_MS = 420;
export const HIT_MS = Math.round(LUNGE_MS * 0.4);
/** A card destroyed by damage stays where it was this long (the hit lands, its number shows) before it leaves. */
export const HOLD_MS = HIT_MS + 520;

export const playerEl = (pid: PlayerId): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-player="${CSS.escape(pid)}"] .avatar`) ??
  document.querySelector<HTMLElement>(`[data-player="${CSS.escape(pid)}"]`);

/** On screen and drawn (a card in a closed pile or a hidden hand has no box). */
export const visibleBox = (el: Element | null): DOMRect | null => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? r : null;
};

export const reduceMotion = (): boolean => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
