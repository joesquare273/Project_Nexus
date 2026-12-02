// The large card shown while hovering a card in the Packs, Collection, Draft and deckbuilder screens.
// A Japanese printing (the Secrets of Strixhaven Mystical Archive) keeps its Japanese image and gets
// its English name, type line and rules text beside it (user, 2026-12-02).

import { CARD_DEFS, CARD_IDS_BY_NAME } from '@nexus/cards';
import { otherFace, type BoosterCard } from '@nexus/cards/boosters';
import { rulesText, scryfallOf, typeLine } from '../game/cards.ts';
import { ManaCost, ManaText } from '../components/Card.tsx';

/** The English text for a printing that isn't in English, or null for an English one. */
export function englishText(card: BoosterCard): { name: string; manaCost?: string; typeLine: string; text: string } | null {
  if (!card.lang || card.lang === 'en') return null;
  const id = CARD_IDS_BY_NAME[card.name];
  const def = id ? CARD_DEFS[id] : undefined;
  if (!def) return { name: card.name, typeLine: card.typeLine, text: '' };
  return { name: def.name, ...(def.manaCost ? { manaCost: def.manaCost } : {}), typeLine: scryfallOf(def.id)?.typeLine ?? typeLine(def), text: rulesText(def) };
}

export function CardPreview({ card }: { card: BoosterCard }) {
  const back = otherFace(card)?.image.large ?? card.images[1]?.large;
  const english = englishText(card);
  return (
    <div className="packs-preview" aria-hidden="true">
      <img src={card.images[0]!.large} alt="" />
      {back && <img src={back} alt="" />}
      {english && (
        <div className="preview-english" lang="en">
          <div className="preview-english-title"><strong>{english.name}</strong> <ManaCost cost={english.manaCost} /></div>
          <div className="preview-english-type">{english.typeLine}</div>
          {english.text && <p className="preview-english-rules"><ManaText text={english.text} size={14} /></p>}
          <div className="preview-english-note">Japanese printing · English text</div>
        </div>
      )}
    </div>
  );
}
