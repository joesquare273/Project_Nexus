import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { GLIDE_MS, alongOwnAxes, glide, glideDelta, glideFrom, holdBoard, spotsIn, type Spot } from '../src/components/Glide.tsx';

const spot = (left: number, top: number, width = 60, height = 84): Spot => ({ left, top, width, height });

describe('battlefield glide: where a moved card starts from', () => {
  it('slides a card that moved along its row back from where it was', () => {
    expect(glideFrom(spot(100, 50), spot(140, 50))).toBe('translate(-40.0px, 0.0px)');
    expect(glideFrom(spot(100, 50), spot(100, 140))).toBe('translate(0.0px, -90.0px)');
  });
  it("leaves a card that didn't move", () => {
    expect(glideFrom(spot(100, 50), spot(100, 50))).toBeNull();
    expect(glideFrom(spot(100, 50), spot(100.4, 50.3))).toBeNull();
  });
  it('resizes smoothly when the row shrinks its cards, around their centers', () => {
    // 60x84 at (100, 50) now drawn 30x42 at (200, 50): centers (130, 92) and (215, 71).
    expect(glideFrom(spot(100, 50), spot(200, 50, 30, 42))).toBe('translate(-85.0px, 21.0px) scale(2.0000)');
  });
  it('keeps a card that tapped in place: its turn is its own transition', () => {
    // Untapped 60x84, tapped 84x84 from the same corner.
    expect(glideFrom(spot(100, 50), spot(100, 50, 84, 84))).toBeNull();
    // Tapped while the row moved it: the corner glides, with no stretching.
    expect(glideFrom(spot(100, 50), spot(124, 50, 84, 84))).toBe('translate(-24.0px, 0.0px)');
  });
  it('moves in the card’s own pixels when the board around it is scaled to fit', () => {
    expect(glideFrom(spot(100, 50), spot(140, 50), 0.5)).toBe('translate(-80.0px, 0.0px)');
  });
  it('ignores cards that are not drawn', () => {
    expect(glideFrom(spot(0, 0, 0, 0), spot(140, 50))).toBeNull();
    expect(glideFrom(spot(100, 50), spot(0, 0, 0, 0))).toBeNull();
  });
  it('only moves, without resizing, where sizes are not part of the glide (the hand, the stack)', () => {
    expect(glideDelta(spot(100, 50), spot(200, 50, 30, 42), false)).toEqual({ dx: -100, dy: 0, s: 1 });
    expect(glideDelta(spot(100, 50), spot(100, 50, 62, 86.8), false)).toBeNull();
  });
});

describe('hand glide: a tilted card moves along its own axes', () => {
  it('leaves the move as it is for a card that is not turned', () => {
    expect(alongOwnAxes(10, -4, null)).toEqual({ x: 10, y: -4 });
    expect(alongOwnAxes(10, -4, { a: 1, b: 0, c: 0, d: 1 })).toEqual({ x: 10, y: -4 });
  });
  it('turns the move back for a card turned a quarter (and a small tilt round-trips)', () => {
    // rotate(90deg): the card's own x axis points down the screen.
    const quarter = alongOwnAxes(10, 0, { a: 0, b: 1, c: -1, d: 0 });
    expect(quarter.x).toBeCloseTo(0);
    expect(quarter.y).toBeCloseTo(-10);
    const t = (4 * Math.PI) / 180, own = { a: Math.cos(t), b: Math.sin(t), c: -Math.sin(t), d: Math.cos(t) };
    const { x, y } = alongOwnAxes(-60, 8, own);
    expect(own.a * x + own.c * y).toBeCloseTo(-60);
    expect(own.b * x + own.d * y).toBeCloseTo(8);
  });
});

// Just enough of the page for glide(): card elements with a drawn box and the Web Animations calls it uses.
interface FakeAnimation {
  keyframes: { transform: string }[];
  options: KeyframeAnimationOptions;
  currentTime: number;
  cancelled: boolean;
  animationName?: string;
  cancel(): void;
  onfinish: (() => void) | null;
}
function fakeAnimation(keyframes: { transform: string }[], options: KeyframeAnimationOptions, animationName?: string): FakeAnimation {
  return { keyframes, options, currentTime: 0, cancelled: false, ...(animationName ? { animationName } : {}), cancel() { this.cancelled = true; }, onfinish: null };
}
function card(id: string, at: Spot, key = 'card') {
  const el = {
    attributes: { [`data-${key}`]: id } as Record<string, string>,
    getAttribute: (name: string) => el.attributes[name] ?? null,
    at,
    animations: [] as FakeAnimation[],
    getBoundingClientRect: () => el.at,
    getAnimations: () => el.animations.filter((a) => !a.cancelled),
    animate(keyframes: { transform: string }[], options: KeyframeAnimationOptions) {
      const a = fakeAnimation(keyframes, options);
      el.animations.push(a);
      return a;
    },
  };
  return el;
}
type FakeCard = ReturnType<typeof card>;
// Only the elements carrying the attribute the selector asks for ([data-card], [data-stack-item]).
const board = (cards: FakeCard[], scale = 1, at = { left: 0, top: 0 }) =>
  ({
    querySelectorAll: (selector: string) => cards.filter((c) => c.getAttribute(selector.slice(1, -1)) !== null),
    getBoundingClientRect: () => ({ ...at, width: 800 * scale }),
    offsetWidth: 800,
  }) as unknown as HTMLElement;
const glides = (c: FakeCard) => c.animations.filter((a) => !a.animationName);

let reduced = false;
beforeEach(() => {
  reduced = false;
  (globalThis as { window?: unknown }).window = { matchMedia: () => ({ matches: reduced }) };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('battlefield glide: the board after a change', () => {
  it('glides each card that moved, and leaves a card that just arrived to its own animation', () => {
    const a = card('a', spot(80, 0)), b = card('b', spot(150, 0)), fresh = card('c', spot(10, 0));
    glide(board([a, b, fresh]), new Map([['a', spot(10, 0)], ['b', spot(150, 0)]]));
    expect(glides(a)).toHaveLength(1);
    expect(glides(a)[0]!.keyframes).toEqual([{ transform: 'translate(-70.0px, 0.0px)' }, { transform: 'none' }]);
    expect(glides(a)[0]!.options.duration).toBe(GLIDE_MS);
    expect(glides(b)).toHaveLength(0);
    expect(glides(fresh)).toHaveLength(0);
  });
  it('carries on, without starting over, when a card is still heading for the same spot', () => {
    const a = card('a', spot(80, 0));
    const root = board([a]);
    glide(root, new Map([['a', spot(10, 0)]]));
    const first = glides(a)[0]!;
    first.currentTime = 120;
    // A refit that changed nothing: the card is drawn part-way, at 40.
    glide(root, new Map([['a', spot(40, 0)]]));
    expect(first.cancelled).toBe(true);
    const next = glides(a).filter((x) => !x.cancelled);
    expect(next).toHaveLength(1);
    expect(next[0]!.keyframes[0]).toEqual({ transform: 'translate(-70.0px, 0.0px)' });
    expect(next[0]!.currentTime).toBe(120);
  });
  it('starts again from where the card is drawn when its spot changes mid-glide', () => {
    const a = card('a', spot(80, 0));
    const root = board([a]);
    glide(root, new Map([['a', spot(10, 0)]]));
    glides(a)[0]!.currentTime = 120;
    a.at = spot(200, 0);
    glide(root, new Map([['a', spot(40, 0)]]));
    const next = glides(a).filter((x) => !x.cancelled);
    expect(next).toHaveLength(1);
    expect(next[0]!.keyframes[0]).toEqual({ transform: 'translate(-160.0px, 0.0px)' });
    expect(next[0]!.currentTime).toBe(0);
  });
  it('does not replay the arrival of a card that was already there and is drawn again', () => {
    const arriving = card('new', spot(300, 0));
    arriving.animations.push(fakeAnimation([], {}, 'arrive'));
    const redrawn = card('old', spot(10, 0));
    redrawn.animations.push(fakeAnimation([], {}, 'arrive'));
    glide(board([arriving, redrawn]), new Map([['old', spot(10, 0)]]));
    expect(arriving.animations[0]!.cancelled).toBe(false);
    expect(redrawn.animations[0]!.cancelled).toBe(true);
  });
  // Last: the hold lasts a moment for every glide after it.
  it('waits in place while the board holds (a destroyed card is still shown), then glides', () => {
    holdBoard(400);
    const a = card('a', spot(80, 0));
    glide(board([a]), new Map([['a', spot(10, 0)]]));
    const wait = glides(a)[0]!.options;
    expect(wait.delay).toBeGreaterThan(300);
    expect(wait.delay).toBeLessThanOrEqual(400);
    expect(wait.fill).toBe('backwards');
  });
  it('glides the stack panel’s entries by their own attribute, moving them without resizing', () => {
    // The top entry resolved: the next one slides up into its place, and is now drawn taller (no stretching).
    const next = card('s2', spot(0, 40, 236, 70), 'stack-item'), spell = card('c9', spot(0, 40, 236, 70));
    glide(board([next, spell]), new Map([['s2', spot(0, 120, 236, 60)]]), { key: 'stack-item', resize: false });
    expect(glides(next)).toHaveLength(1);
    expect(glides(next)[0]!.keyframes[0]).toEqual({ transform: 'translate(0.0px, 80.0px)' });
    expect(glides(spell)).toHaveLength(0);
  });
  it('measures within the panel when asked, so entries don’t glide again as the whole panel glides', () => {
    // The life totals (and the stack under them) moved 22 px down; the entry stayed where it was in the panel.
    const item = card('s1', spot(10, 122, 236, 60), 'stack-item');
    const before = spotsIn(board([card('s1', spot(10, 100, 236, 60), 'stack-item')], 1, { left: 0, top: 0 }), 'stack-item', true);
    expect(before.get('s1')).toEqual(spot(10, 100, 236, 60));
    glide(board([item], 1, { left: 0, top: 22 }), before, { key: 'stack-item', resize: false, relative: true });
    expect(glides(item)).toHaveLength(0);
    // Measured on the screen, the same entry would have glided the 22 px a second time.
    glide(board([item], 1, { left: 0, top: 22 }), new Map([['s1', spot(10, 100, 236, 60)]]), { key: 'stack-item', resize: false });
    expect(glides(item)).toHaveLength(1);
  });
  it('moves nothing with reduced motion', () => {
    reduced = true;
    const a = card('a', spot(80, 0));
    glide(board([a]), new Map([['a', spot(10, 0)]]));
    expect(glides(a)).toHaveLength(0);
  });
});

describe('casting: the stack panel and the cast card', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const rule = (selector: string) => [...css.matchAll(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]!).join(';');
  it('hangs the stack below the life totals, so they stay put when it fills and empties', () => {
    expect(rule('.hub-stack')).toMatch(/position:\s*absolute/);
    expect(rule('.hub-stack')).toMatch(/top:\s*100%/);
  });
  it('plays an entry’s arrival once: becoming the top only changes its highlight', () => {
    expect(rule('.stack-item')).toMatch(/animation:\s*stack-arrive/);
    expect(rule('.stack-item.top')).not.toMatch(/animation/);
    expect(rule('.stack-item.leaving')).toMatch(/animation:\s*stack-leave/);
    expect(rule('.stack.emptying')).toMatch(/animation:\s*stack-out/);
  });
  it('fades out the cast card a newer cast replaces', () => {
    expect(rule('.cast-show.leaving')).toMatch(/animation:\s*cast-leave/);
  });
});
