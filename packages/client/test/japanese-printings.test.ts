// Japanese Mystical Archive printings keep their Japanese image; the preview shows their English text.

import { describe, expect, it } from 'vitest';
import { BOOSTER_CARDS } from '@nexus/cards/boosters';
import { englishText } from '../src/packs/CardPreview.tsx';

describe('Japanese printings', () => {
  const soa = BOOSTER_CARDS.filter((c) => c.set === 'soa');

  it('SOA 66-195 are the Japanese Mystical Archive printings; 1-65 are English', () => {
    const ja = soa.filter((c) => c.lang === 'ja').map((c) => Number(c.number));
    expect(ja.length).toBe(130);
    expect([Math.min(...ja), Math.max(...ja)]).toEqual([66, 195]);
    expect(soa.filter((c) => Number(c.number) <= 65).every((c) => c.lang === undefined)).toBe(true);
  });

  it('a Japanese printing gets its English name, type line and rules text; an English one gets none', () => {
    const jaGrace = soa.find((c) => c.name === "Angel's Grace" && c.lang === 'ja')!;
    const enGrace = soa.find((c) => c.name === "Angel's Grace" && !c.lang)!;
    const text = englishText(jaGrace)!;
    expect(text.name).toBe("Angel's Grace");
    expect(text.typeLine).toBe('Instant');
    expect(text.text).toMatch(/can't lose the game this turn/);
    // The image stays the Japanese one.
    expect(jaGrace.images[0]!.large).not.toBe(enGrace.images[0]!.large);
    expect(englishText(enGrace)).toBeNull();
  });
});
