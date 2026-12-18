// The table holds still: the pieces around the cards keep their place or glide, never jump.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COMMANDER, createGame, viewFor } from '@nexus/engine';
import { CARD_DEFS, FIN_PRECONS, preconDeck } from '@nexus/cards';
import { CenterHub } from '../src/components/LifeTotals.tsx';
import { OpponentHand, PlayerHeader, type ZoneHandlers } from '../src/components/Zones.tsx';

const game = () =>
  createGame({ format: COMMANDER, cardDefs: CARD_DEFS, players: ['You', 'Bot1', 'Bot2', 'Bot3'].map((id, i) => ({ id, ...preconDeck(FIN_PRECONS[i]!.name) })), seed: 1 }).state;
const h = { markPlayer: () => [], markCard: () => [], onPlayer: () => {}, onHover: () => {}, manaNote: () => null } as unknown as ZoneHandlers;
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const rule = (selector: string) =>
  [...css.matchAll(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]!).join(';');

describe('the table holds still', () => {
  it('marks the pieces that glide when the layout around them changes: the life totals, headers, hands of backs', () => {
    const view = viewFor(game(), 'You');
    expect(renderToStaticMarkup(createElement(CenterHub, { view, top: ['Bot1', 'Bot2'], bottom: ['You', 'Bot3'], stack: null }))).toContain('data-glide="hub"');
    expect(renderToStaticMarkup(createElement(PlayerHeader, { view, pid: 'Bot1', h }))).toContain('data-glide="header:Bot1"');
    expect(renderToStaticMarkup(createElement(OpponentHand, { view, pid: 'Bot1', h }))).toContain('data-glide="Bot1:hand"');
  });
  it('keeps the mana line in a header before any mana, so the header never grows mid-game', () => {
    const view = viewFor(game(), 'You');
    expect(renderToStaticMarkup(createElement(PlayerHeader, { view, pid: 'Bot2', h }))).toContain('<div class="mana-line"></div>');
  });
  it('keeps the targeting bar’s place before anything targets, quietly', () => {
    expect(rule('.target-notice.empty')).toMatch(/opacity/);
    expect(rule('.target-notice-empty')).toMatch(/line-height:\s*1\.6/);
  });
  it('keeps the four-player phase bar’s buttons to the right, where text changes don’t move them', () => {
    expect(rule('.four-players .midline .pause-button')).toMatch(/margin-left:\s*auto/);
    expect(rule('.four-players .midline .game-settings')).toMatch(/margin-left:\s*0/);
  });
});
