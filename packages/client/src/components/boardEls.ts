// Finding a card or player on the board, for the overlays that point at them
// (damage numbers, target arcs, combat lines). A token shown in a stack with
// identical tokens has no card of its own on screen, so it's found by its stack.

import type { InstanceId, PlayerId } from '@nexus/engine';

export const cardEl = (id: InstanceId): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`) ??
  document.querySelector<HTMLElement>(`[data-members~="${CSS.escape(id)}"] .bf-card`);

export const playerEl = (pid: PlayerId): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-player="${CSS.escape(pid)}"] .avatar`) ??
  document.querySelector<HTMLElement>(`[data-player="${CSS.escape(pid)}"]`);

/** On screen and drawn (a card in a closed pile or a hidden hand has no box). */
export const visibleBox = (el: Element | null): DOMRect | null => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? r : null;
};

export const reduceMotion = (): boolean => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
