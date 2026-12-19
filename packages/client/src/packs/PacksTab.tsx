// The Packs tab: choose a set and a booster, tear it open, flip through
// the cards (the best one waits at the back), see what was new, and browse
// the collection. Packs cost Aether Shards: the game server opens them and
// adds the cards to your account's collection (packs/collection.ts).

import { useEffect, useMemo, useRef, useState } from 'react';
import { finishLook, otherFace, type BoosterCard, type BoosterSet, type OtherFace, type Pack, type PackKind, type Pull } from '@nexus/cards/boosters';
import { CardShine } from '../components/Card.tsx';
import { ECONOMY } from '@nexus/server/economy';
import { accessToken, showShards, ShardIcon } from '../account/AccountBar.tsx';
import { DecksView } from './DecksView.tsx';
import { bestLook, BLC_PRECON_CARDS, browse, finishChips, finishText, FRC_PRECON_CARDS, isUnbuilt, PRECON_CARDS, SOC_PRECON_CARDS, SETS, SORTS, type BinderSet, type Show, type SortBy } from './browse.ts';
import { addPack, buyPacks, fetchCollection, owned, type Collection } from './collection.ts';
import { sound, soundOn, setSoundOn } from './sound.ts';
import { CardPreview } from './CardPreview.tsx';
import './packs.css';

type Boosters = typeof import('@nexus/cards/boosters');

/** Photos of the real packs (packages/client/public/packs). Until they're there, the drawn pack shows. */
const PACK_PHOTOS: Record<BoosterSet, Record<PackKind, string>> = {
  fin: { play: '/packs/ff-play-booster.png', collector: '/packs/ff-collector-booster.png' },
  eoe: { play: '/packs/eoe-play-booster.png', collector: '/packs/eoe-collector-booster.png' },
  fra: { play: '/packs/fra-play-booster.png', collector: '/packs/fra-collector-booster.png' },
  sos: { play: '/packs/sos-play-booster.png', collector: '/packs/sos-collector-booster.png' },
  blb: { play: '/packs/blb-play-booster.png', collector: '/packs/blb-collector-booster.png' },
};

/** Each set's name on the shop's set choice and on the drawn pack. */
const SET_NAMES: Record<BoosterSet, { name: string; brand: string }> = {
  fin: { name: 'Final Fantasy', brand: 'FINAL FANTASY' },
  eoe: { name: 'Edge of Eternities', brand: 'EDGE OF ETERNITIES' },
  fra: { name: 'Reality Fracture', brand: 'REALITY FRACTURE' },
  sos: { name: 'Secrets of Strixhaven', brand: 'SECRETS OF STRIXHAVEN' },
  blb: { name: 'Bloomburrow', brand: 'BLOOMBURROW' },
};

const PRICES: Record<PackKind, number> = { play: ECONOMY.playBoosterPrice, collector: ECONOMY.collectorBoosterPrice };

type PackInfo = { kind: PackKind; title: string; blurb: string; art: string; ready: boolean };

const PACKS: Record<BoosterSet, PackInfo[]> = {
 fin: [
  {
    kind: 'play',
    title: 'Play Booster',
    blurb: '14 cards and a token or art card. One rare or mythic, one foil, and a chance at Through the Ages.',
    art: "Cloud, Planet's Champion",
    ready: true,
  },
  {
    kind: 'collector',
    title: 'Collector Booster',
    blurb: '15 cards and a foil token: 8+ foils, extended art, borderless showcases, Through the Ages and chase Chocobos.',
    art: 'Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel',
    ready: true,
  },
],
  eoe: [
    {
      kind: 'play',
      title: 'Play Booster',
      blurb: '14 cards and a double-sided token. One rare or mythic, one foil, a Stellar Sights land in 1 of 8 packs, and a chance at Special Guests.',
      art: 'Sothera, the Supervoid',
      ready: true,
    },
    {
      kind: 'collector',
      title: 'Collector Booster',
      blurb: '15 cards and an art card or foil token: 10+ foils, a Stellar Sights land in every pack, extended art, borderless, Japan Showcase and galaxy foils.',
      art: 'Tezzeret, Cruel Captain',
      ready: true,
    },
  ],
  fra: [
    {
      kind: 'play',
      title: 'Play Booster',
      blurb: '14 cards and a token or counter card. Three echoed pairs cards (two from the same pair), one rare or mythic, one foil, and a chance at Special Guests.',
      art: 'Jace, Reality Sculptor',
      ready: true,
    },
    {
      kind: 'collector',
      title: 'Collector Booster',
      blurb: '15 cards and a foil token or art card: 11+ foils, a foil echoed pair, braintwister and Commander cards, shattered mirror, Japan Showcase and the serialized Bloodline Recollector.',
      art: 'Emrakul, the Exigent Doom',
      ready: true,
    },
  ],
  sos: [
    {
      kind: 'play',
      title: 'Play Booster',
      blurb: '14 cards: one rare or mythic, a wildcard, one foil, a Mystical Archive card in every pack, and a chance at Special Guests.',
      art: 'Lorehold, the Historian',
      ready: true,
    },
    {
      kind: 'collector',
      title: 'Collector Booster',
      blurb: '15 cards: 10+ foils, three Mystical Archive cards, Booster Fun rares and mythics, and a Commander card.',
      art: 'Quandrix, the Proof',
      ready: true,
    },
  ],
  blb: [
    {
      kind: 'play',
      title: 'Play Booster',
      blurb: '14 cards: one rare or mythic (sometimes a showcase), a wildcard, one foil, a land that is foil in 1 of 5 packs, and a chance at Special Guests.',
      art: 'Mabel, Heir to Cragflame',
      ready: true,
    },
    {
      kind: 'collector',
      title: 'Collector Booster',
      blurb: '15 cards: 12+ foils, three Booster Fun rares or mythics (one foil, sometimes a Special Guest), a foil rare or mythic, and a Commander card.',
      art: 'Maha, Its Feathers Night',
      ready: true,
    },
  ],
};

/** The Magic card back, from Scryfall's image servers. */
const CARD_BACK = 'https://backs.scryfall.io/large/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg';

/** One opened pack and which of its pulls were new printings. */
interface Opened {
  pack: Pack;
  fresh: boolean[];
}

type View = { kind: 'shop' } | { kind: 'open'; opened: Opened[]; index: number } | { kind: 'summary'; opened: Opened[] } | { kind: 'collection' } | { kind: 'decks' };

export type PacksSection = 'packs' | 'collection' | 'decks';

const viewFor = (section: PacksSection): View => (section === 'collection' ? { kind: 'collection' } : section === 'decks' ? { kind: 'decks' } : { kind: 'shop' });

/** Opening packs, the collection, or decks: the menu's Shop, Collection and Decks pages share the loaded card data. */
export function PacksTab({ section = 'packs', onSection }: { section?: PacksSection; onSection?: (section: PacksSection) => void }) {
  const [mod, setMod] = useState<Boosters | null>(null);
  const [failed, setFailed] = useState(false);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>(viewFor(section));
  useEffect(() => setView(viewFor(section)), [section]);
  const [odds, setOdds] = useState<PackKind | null>(null);
  /** The set whose boosters the shop shows. */
  const [set, setSet] = useState<BoosterSet>('fin');
  const [preview, setPreview] = useState<BoosterCard | null>(null);
  const [muted, setMuted] = useState(!soundOn());

  useEffect(() => {
    import('@nexus/cards/boosters').then(setMod, () => setFailed(true));
    // Load the card back early so the first face-down card never shows an empty side.
    new Image().src = CARD_BACK;
    accessToken()
      .then((token) => (token ? fetchCollection(token) : Promise.reject(new Error('Sign in first.'))))
      .then(setCollection, (e: Error) => setProblem(e.message === 'Failed to fetch' ? 'Could not reach the game server. Is it running (npm run server)?' : e.message));
  }, []);

  const open = async (kind: PackKind, count: 1 | 10 = 1, from: BoosterSet = set) => {
    if (!collection || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const token = await accessToken();
      if (!token) throw new Error('Sign in first.');
      const { packs, balance } = await buyPacks(token, kind, count, from);
      showShards(balance);
      // Each pack's NEW badges count the packs opened before it.
      let next = collection;
      const opened = packs.map((pack) => {
        const r = addPack(next, pack);
        next = r.collection;
        return { pack, fresh: r.fresh };
      });
      setCollection(next);
      setView({ kind: 'open', opened, index: 0 });
    } catch (e) {
      setProblem(e instanceof Error && e.message !== 'Failed to fetch' ? e.message : 'Could not reach the game server.');
      setView({ kind: 'shop' });
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <p className="packs-loading">The pack data couldn't be loaded.</p>;
  if (!collection && problem) return <p className="packs-loading">{problem}</p>;
  if (!mod || !collection) return <p className="packs-loading">Shuffling the print sheets…</p>;

  // While packs are open, their own set's art stays behind them.
  const shownSet: BoosterSet = view.kind === 'open' || view.kind === 'summary' ? (view.opened[0]?.pack.set ?? 'fin') : set;
  return (
    <div className={`packs ${section === 'packs' ? `with-showcase set-${shownSet}` : ''}`}>
      {section === 'packs' && <div className="set-showcase" aria-hidden="true" />}
      {section === 'packs' && (
        <div className="packs-bar">
          <button
            className="packs-mute ghost"
            aria-pressed={!muted}
            title={muted ? 'Sound off' : 'Sound on'}
            onClick={() => {
              setSoundOn(muted);
              setMuted(!muted);
            }}
          >
            {muted ? '🔇 Sound off' : '🔊 Sound on'}
          </button>
        </div>
      )}

      {problem && view.kind === 'shop' && <p className="account-error">{problem}</p>}
      {view.kind === 'shop' && (
        <div className="pack-sets" role="tablist" aria-label="Set">
          {(Object.keys(SET_NAMES) as BoosterSet[]).map((code) => (
            <button key={code} role="tab" aria-selected={set === code} className={set === code ? 'chosen' : ''} onClick={() => setSet(code)}>
              {SET_NAMES[code].name}
            </button>
          ))}
        </div>
      )}
      {view.kind === 'shop' && <Shop mod={mod} set={set} busy={busy} onOpen={(k, n) => void open(k, n)} onOdds={setOdds} />}
      {view.kind === 'open' && (
        <>
          {view.opened.length > 1 && (
            <div className="pack-queue">
              <span>
                Pack {view.index + 1} of {view.opened.length}
              </span>
              <button onClick={() => setView({ kind: 'summary', opened: view.opened })}>Skip to summary</button>
            </div>
          )}
          <Opening
            key={view.index}
            pack={view.opened[view.index]!.pack}
            fresh={view.opened[view.index]!.fresh}
            art={packArt(mod, view.opened[view.index]!.pack.set ?? 'fin', view.opened[view.index]!.pack.kind)}
            onDone={() => setView(view.index + 1 < view.opened.length ? { ...view, index: view.index + 1 } : { kind: 'summary', opened: view.opened })}
          />
        </>
      )}
      {view.kind === 'summary' && (
        <Summary
          opened={view.opened}
          onPreview={setPreview}
          onAgain={() => void open(view.opened[0]!.pack.kind, 1, view.opened[0]!.pack.set ?? 'fin')}
          onCollection={() => (onSection ? onSection('collection') : setView({ kind: 'collection' }))}
          onShop={() => setView({ kind: 'shop' })}
        />
      )}
      {view.kind === 'collection' && <Binder mod={mod} collection={collection} onPreview={setPreview} />}
      {view.kind === 'decks' && <DecksView mod={mod} collection={collection} onPreview={setPreview} />}

      {odds && <Odds mod={mod} set={set} kind={odds} onClose={() => setOdds(null)} />}
      {preview && <CardPreview card={preview} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Choosing a pack
// ---------------------------------------------------------------------------

function Shop({ mod, set, busy, onOpen, onOdds }: { mod: Boosters; set: BoosterSet; busy: boolean; onOpen: (k: PackKind, count: 1 | 10) => void; onOdds: (k: PackKind) => void }) {
  return (
    <div className="pack-shop">
      {PACKS[set].map((p) => {
        const art = packArt(mod, set, p.kind);
        return (
          <div key={p.kind} className={`pack-tile ${p.ready ? '' : 'soon'}`}>
            <PackArt set={set} kind={p.kind} art={art} />
            <h3>{p.title}</h3>
            <p>{p.blurb}</p>
            <div className="pack-tile-buttons">
              {p.ready ? (
                <>
                  <button className="primary buy-pack" disabled={busy} aria-label={`Buy and open 1 ${p.title} for ${PRICES[p.kind]} Aether Shards`} onClick={() => onOpen(p.kind, 1)}>
                    <span className="buy-pack-count">1 pack</span>
                    <span className="buy-pack-price"><ShardIcon size={14} /> {PRICES[p.kind].toLocaleString()}</span>
                  </button>
                  <button className="buy-pack" disabled={busy} title="Ten packs and one more free" aria-label={`Buy and open 10 ${p.title}s plus 1 free for ${(PRICES[p.kind] * 10).toLocaleString()} Aether Shards`} onClick={() => onOpen(p.kind, 10)}>
                    <span className="buy-pack-count">10 + 1 pack</span>
                    <span className="buy-pack-price"><ShardIcon size={14} /> {(PRICES[p.kind] * 10).toLocaleString()}</span>
                  </button>
                  <button className="ghost pack-odds" onClick={() => onOdds(p.kind)}>Pack odds</button>
                </>
              ) : (
                <span className="tag">Coming next</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The artwork on a pack's front (never a card from inside it). */
function packArt(mod: Boosters, set: BoosterSet, kind: PackKind): BoosterCard | undefined {
  const name = PACKS[set].find((p) => p.kind === kind)!.art;
  return mod.BOOSTER_CARDS.find((c) => c.name === name && c.set === set);
}

function PackArt({ set, kind, art, glow = 0, tear = 0 }: { set: BoosterSet; kind: PackKind; art: BoosterCard | undefined; glow?: number; tear?: number }) {
  const [photo, setPhoto] = useState(true);
  if (photo) {
    return (
      <div className={`pack-art pack-photo pack-${kind} glow-${glow}`} style={{ ['--tear' as string]: tear }}>
        <img src={PACK_PHOTOS[set][kind]} alt={`${SET_NAMES[set].brand} ${kind === 'play' ? 'Play' : 'Collector'} Booster`} draggable={false} onError={() => setPhoto(false)} />
        <div className="pack-seam" />
      </div>
    );
  }
  return (
    <div className={`pack-art pack-${kind} glow-${glow}`} style={{ ['--tear' as string]: tear }}>
      <div className="pack-crimp top" />
      <div className="pack-window">{art && <img src={art.images[0]!.artCrop} alt="" draggable={false} />}</div>
      <div className="pack-label">
        <span className="pack-brand">{SET_NAMES[set].brand}</span>
        <span className="pack-kind">{kind === 'play' ? 'Play Booster' : 'Collector Booster'}</span>
      </div>
      <div className="pack-crimp bottom" />
      <div className="pack-seam" />
    </div>
  );
}

function Odds({ mod, set, kind, onClose }: { mod: Boosters; set: BoosterSet; kind: PackKind; onClose: () => void }) {
  const odds = useMemo(() => mod.setPackOdds(set, kind), [mod, set, kind]);
  return (
    <div className="packs-modal" role="dialog" aria-label="Pack odds" onClick={onClose}>
      <div className="packs-modal-body" onClick={(e) => e.stopPropagation()}>
        <h3>
          {SET_NAMES[set].name} {kind === 'play' ? 'Play Booster' : 'Collector Booster'} odds
        </h3>
        {odds.map((s, i) => (
          <div key={i} className="odds-slot">
            <div className="odds-slot-name">
              {s.count > 1 ? `${s.count} × ` : ''}
              {s.slot}
            </div>
            <table>
              <tbody>
                {s.outcomes.map((x) => (
                  <tr key={x.label}>
                    <td>{x.label}</td>
                    <td className="odds-cards">{x.cards} cards</td>
                    <td className="odds-pct">{x.percent < 1 ? x.percent.toFixed(2) : x.percent.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <p className="fineprint">
          {set === 'sos' || set === 'blb' ? (
            <>
              Odds follow the set's print sheets as MTGJSON lists them: each pack is one of a few layouts, chosen by weight, and each card by its weight on its sheet. A pack never has the same card twice from one sheet.
            </>
          ) : set === 'fra' ? (
            <>
              Odds follow Wizards of the Coast's "Collecting Reality Fracture" article. Where it says "less than 1%", those outcomes share what the slot's other odds leave over. Two of the three echoed pairs cards are always the two halves of one pair. Japan Showcase cards are in English here.
            </>
          ) : set === 'eoe' ? (
            <>
              Odds follow Wizards of the Coast's "Collecting Edge of Eternities" article. Where it says "less than 1%", those outcomes share what the slot's other odds leave over. Japan Showcase cards are in English here.
            </>
          ) : (
            <>
              Odds follow Wizards of the Coast's published Final Fantasy booster odds. Scene Box cards aren't in real boosters; they're added here at small odds.
              {kind === 'collector' && ' At most one of the three Booster Fun rare slots is foil.'}
            </>
          )}
        </p>
        <button className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tearing it open and revealing the cards
// ---------------------------------------------------------------------------

/** The best cards go to the back, so the reveal builds up to them. */
function revealOrder(pack: Pack): number[] {
  return pack.cards.map((_, i) => i).sort((a, b) => pack.cards[a]!.hype - pack.cards[b]!.hype || a - b);
}

function Opening({ pack, fresh, art, onDone }: { pack: Pack; fresh: boolean[]; art: BoosterCard | undefined; onDone: () => void }) {
  const [torn, setTorn] = useState(false);
  const [tear, setTear] = useState(0);
  const [step, setStep] = useState(0);
  const [faceUp, setFaceUp] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** A double-faced card turned to its back, or a meld card showing its melded card. */
  const [backSide, setBackSide] = useState(false);
  const [turned, setTurned] = useState(false);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const order = useMemo(() => revealOrder(pack), [pack]);
  const best = Math.max(...pack.cards.map((c) => c.hype));
  const current = pack.cards[order[step]!]!;
  const special = current.hype >= 1;
  const shown = !special || faceUp;
  const other = useMemo(() => otherFace(current.card), [current]);
  const flip = () => {
    if (!shown || !other || leaving) return;
    setBackSide((b) => !b);
    setTurned(true);
    sound('flip');
  };

  const rip = () => {
    if (torn) return;
    setTear(1);
    sound('tear');
    window.setTimeout(() => setTorn(true), 380);
  };

  const advance = () => {
    if (!torn) return rip();
    if (leaving) return;
    if (!shown) {
      setFaceUp(true);
      sound(current.hype >= 2 ? 'chime' : 'flip');
      return;
    }
    if (step === order.length - 1) return onDone();
    setLeaving(true);
    sound('flip');
    window.setTimeout(() => {
      setLeaving(false);
      setFaceUp(false);
      setBackSide(false);
      setTurned(false);
      setStep((n) => n + 1);
    }, 220);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        advance();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        flip();
      } else if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  if (!torn) {
    return (
      <div className={`pack-stage sealed hype-${best}`}>
        <div
          className="pack-tear-zone"
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            drag.current = { x: e.clientX, width: r.width };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const t = Math.max(0, Math.min(1, (e.clientX - drag.current.x) / (drag.current.width * 0.8)));
            setTear(t);
            if (t >= 1) {
              drag.current = null;
              rip();
            }
          }}
          onPointerUp={() => {
            drag.current = null;
            if (tear < 1) setTear(0);
          }}
        >
          <PackArt set={pack.set ?? 'fin'} kind={pack.kind} art={art} glow={best} tear={tear} />
        </div>
        <p className="pack-hint">Drag across the top of the pack to tear it open, or press Space.</p>
        <button onClick={rip}>Tear open</button>
      </div>
    );
  }

  return (
    <div className={`pack-stage reveal hype-${shown ? current.hype : 0}`}>
      <div className="reveal-count">
        {step + 1} / {order.length}
      </div>
      <button className="reveal-pile" onClick={advance} aria-label={shown ? 'Next card' : 'Turn the card over'}>
        {order.slice(step + 1, step + 4).map((i, k) => (
          <div key={i} className="reveal-under" style={{ ['--k' as string]: k + 1 }} />
        ))}
        <div className={`reveal-card ${leaving ? 'leaving' : ''} ${shown ? 'up' : 'down'} rarity-${current.card.rarity}`} key={order[step]}>
          <div className="reveal-face">
            <PullImage pull={current} side={backSide && other ? other : undefined} turned={turned} />
            {other && shown && (
              <span
                className={`reveal-flip ${backSide ? 'on' : ''}`}
                role="button"
                tabIndex={-1}
                title={other.meld ? 'Show the melded card (F)' : 'Turn it over (F)'}
                onClick={(e) => {
                  e.stopPropagation();
                  flip();
                }}
              >
                ⟲
              </span>
            )}
          </div>
          <div className="reveal-back">
            <img src={CARD_BACK} alt="" draggable={false} />
          </div>
        </div>
      </button>
      <div className="reveal-caption" aria-live="polite">
        {shown ? (
          <>
            <strong>{backSide && other ? other.name : current.card.name.split(' // ')[0]}</strong>
            <span>
              {current.slot}
              {fresh[order[step]!] && <span className="new-badge">NEW</span>}
            </span>
            {other && <span className="reveal-side">{sideNote(current.card, other, backSide)}</span>}
          </>
        ) : (
          <span>Something special… click to turn it over.</span>
        )}
      </div>
      <div className="reveal-buttons">
        {shown && other && (
          <button onClick={flip}>{backSide ? 'Show the front' : other.meld ? 'Show the melded card' : 'Show the back'}</button>
        )}
        <button className="primary" onClick={advance}>
          {!shown ? 'Turn over' : step === order.length - 1 ? 'See the pack' : 'Next card'}
        </button>
        <button onClick={onDone}>Skip</button>
      </div>
    </div>
  );
}

/** What the caption says about a card's other side. */
function sideNote(card: BoosterCard, other: OtherFace, back: boolean): string {
  const front = card.name.split(' // ')[0]!;
  if (other.meld) return back ? `Melded from ${front} and ${other.meld.partner}` : `Melds with ${other.meld.partner} into ${other.name}`;
  return back ? `Back face of ${front}` : 'Double-faced card: press F or ⟲ to see the back';
}

/** A pulled card's image; `side` shows its back face or melded card instead. */
function PullImage({ pull, size = 'normal', side, turned = false }: { pull: Pull; size?: 'small' | 'normal'; side?: OtherFace; turned?: boolean }) {
  return (
    <div className={`pull-image finish-${pull.finish} ${pull.stamped ? 'stamped' : ''}`}>
      <img key={side ? 'back' : 'front'} className={turned ? 'side-turn' : undefined} src={side ? side.image[size] : pull.card.images[0]![size]} alt={side ? side.name : pull.card.name} draggable={false} />
      {finishLook(pull.card, pull.finish) && <CardShine finish={finishLook(pull.card, pull.finish)!} />}
      {pull.stamped && <div className="pull-stamp">✦</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// After the pack
// ---------------------------------------------------------------------------

function Summary({
  opened,
  onPreview,
  onAgain,
  onCollection,
  onShop,
}: {
  opened: Opened[];
  onPreview: (c: BoosterCard | null) => void;
  onAgain: () => void;
  onCollection: () => void;
  onShop: () => void;
}) {
  const name = opened[0]!.pack.kind === 'play' ? 'Play Booster' : 'Collector Booster';
  const newCount = opened.reduce((n, o) => n + o.fresh.filter(Boolean).length, 0);
  return (
    <div className="pack-summary">
      <h2>{opened.length === 1 ? `Your ${name}` : `Your ${opened.length} ${name}s`}</h2>
      {opened.length > 1 && <p className="fineprint">{newCount} new {newCount === 1 ? 'card' : 'cards'} for your collection.</p>}
      {opened.map(({ pack, fresh }, n) => (
        <div key={n} className="summary-pack">
          {opened.length > 1 && <h3>Pack {n + 1}</h3>}
          <div className="summary-grid">
            {revealOrder(pack).map((i) => {
              const p = pack.cards[i]!;
              return (
                <div key={i} className={`summary-card hype-${p.hype}`} onMouseEnter={() => onPreview(p.card)} onMouseLeave={() => onPreview(null)}>
                  <PullImage pull={p} />
                  {fresh[i] && <span className="new-badge">NEW</span>}
                  <span className="summary-slot">{p.finish === 'nonfoil' || p.slot.toLowerCase().includes(p.finish) ? p.slot : `${p.slot} (${p.finish})`}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="summary-buttons">
        <button className="primary big" onClick={onAgain}>
          Open another
        </button>
        <button className="big" onClick={onCollection}>
          Collection
        </button>
        <button className="big" onClick={onShop}>
          Back to packs
        </button>
      </div>
    </div>
  );
}

type Group = { name: string; test: (c: BoosterCard) => boolean; precons?: true; secretLair?: true };
const n = (c: BoosterCard) => parseInt(c.number, 10);

const GROUPS: Group[] = [
  { name: 'Main set', test: (c) => c.set === 'fin' && !!c.booster },
  { name: 'Booster Fun', test: (c) => c.set === 'fin' && !c.booster && !c.promoTypes?.includes('starterdeck') },
  { name: 'Through the Ages', test: (c) => c.set === 'fca' },
  {
    name: 'Commander Booster Fun',
    test: (c) => c.set === 'fic' && ((parseInt(c.number, 10) >= 101 && parseInt(c.number, 10) <= 219) || (parseInt(c.number, 10) >= 466 && parseInt(c.number, 10) <= 482)) && !c.promoTypes?.includes('buyabox'),
  },
  { name: 'Commander decks', test: () => true, precons: true },
  { name: 'Secret Lair', test: () => true, secretLair: true },
  { name: 'Scene Box', test: (c) => c.set === 'afic' || (c.set === 'fic' && parseInt(c.number, 10) >= 442 && parseInt(c.number, 10) <= 465) },
  { name: 'Tokens and art cards', test: (c) => c.set === 'tfin' || c.set === 'afin' },
];

/** Edge of Eternities, sheet by sheet (cards/src/boosters.ts). */
const EOE_GROUPS: Group[] = [
  { name: 'Main set', test: (c) => c.set === 'eoe' && n(c) <= 276 },
  { name: 'Booster Fun', test: (c) => c.set === 'eoe' && n(c) >= 277 && n(c) <= 392 },
  { name: 'Stellar Sights', test: (c) => c.set === 'eos' },
  { name: 'Commander Booster Fun', test: (c) => c.set === 'eoc' && ((n(c) >= 1 && n(c) <= 4) || (n(c) >= 25 && n(c) <= 44)) },
  { name: 'Special Guests', test: (c) => c.set === 'spg' && n(c) >= 119 && n(c) <= 128 },
  { name: 'Secret Lair', test: () => true, secretLair: true },
  { name: 'Tokens and art cards', test: (c) => c.set === 'teoe' || c.set === 'aeoe' },
];
/** Reality Fracture, sheet by sheet (cards/src/boosters.ts), and its Commander deck. */
const FRA_GROUPS: Group[] = [
  { name: 'Main set', test: (c) => c.set === 'fra' && n(c) <= 290 },
  { name: 'Booster Fun', test: (c) => c.set === 'fra' && n(c) >= 291 && n(c) <= 431 },
  { name: 'Shattered mirror facet foils', test: (c) => c.set === 'fra' && n(c) >= 449 && n(c) <= 461 },
  // Sold in the Store (the Secret Lair Bundle's borderless foils, FRA 438-448).
  { name: 'Secret Lair Bundle', test: (c) => c.set === 'fra' && n(c) >= 438 && n(c) <= 448 },
  { name: 'Commander Booster Fun', test: (c) => c.set === 'frc' && ((n(c) >= 1 && n(c) <= 2) || (n(c) >= 88 && n(c) <= 103)) },
  { name: 'Commander deck', test: () => true, precons: true },
  { name: 'Special Guests', test: (c) => c.set === 'spg' && n(c) >= 159 && n(c) <= 168 },
  { name: 'Tokens and art cards', test: (c) => c.set === 'tfra' || c.set === 'afra' },
];
/** Secrets of Strixhaven, sheet by sheet (data/sos-boosters.json). */
const SOS_GROUPS: Group[] = [
  { name: 'Main set', test: (c) => c.set === 'sos' && n(c) <= 281 },
  { name: 'Booster Fun', test: (c) => c.set === 'sos' && n(c) >= 282 },
  { name: 'Mystical Archive', test: (c) => c.set === 'soa' },
  // The Commander cards in Collector Boosters (SOC 1-10 and 61-108).
  { name: 'Commander cards', test: (c) => c.set === 'soc' && (n(c) <= 10 || (n(c) >= 61 && n(c) <= 108)) },
  { name: 'Commander decks', test: () => true, precons: true },
  { name: 'Special Guests', test: (c) => c.set === 'spg' && n(c) >= 149 && n(c) <= 158 },
  { name: 'Tokens and art cards', test: (c) => c.set === 'tsos' || c.set === 'asos' },
];
/** Bloomburrow, sheet by sheet (data/blb-boosters.json). */
const BLB_GROUPS: Group[] = [
  { name: 'Main set', test: (c) => c.set === 'blb' && n(c) <= 281 },
  { name: 'Booster Fun', test: (c) => c.set === 'blb' && n(c) >= 282 },
  // The Commander cards in Collector Boosters (BLC 1-4 and 41-104).
  { name: 'Commander cards', test: (c) => c.set === 'blc' && (n(c) <= 4 || (n(c) >= 41 && n(c) <= 104)) },
  { name: 'Commander decks', test: () => true, precons: true },
  { name: 'Special Guests', test: (c) => c.set === 'spg' && n(c) >= 54 && n(c) <= 63 },
  { name: 'Tokens and art cards', test: (c) => c.set === 'tblb' || c.set === 'ablb' },
];
const GROUPS_BY_SET: Record<BinderSet, Group[]> = { fin: GROUPS, eoe: EOE_GROUPS, fra: FRA_GROUPS, sos: SOS_GROUPS, blb: BLB_GROUPS };

const SHOWS: { show: Show; label: string }[] = [
  { show: 'all', label: 'All' },
  { show: 'owned', label: 'Owned' },
  { show: 'unowned', label: 'Unowned' },
];

function Binder({ mod, collection, onPreview }: { mod: Boosters; collection: Collection; onPreview: (c: BoosterCard | null) => void }) {
  const [binderSet, setBinderSet] = useState<BinderSet>('fin');
  const [group, setGroup] = useState(0);
  const [show, setShow] = useState<Show>('all');
  const [sort, setSort] = useState<SortBy>('number');
  const groups = GROUPS_BY_SET[binderSet];
  const g = groups[group] ?? groups[0]!;
  const cards = useMemo(
    () => (g.precons ? (binderSet === 'fra' ? FRC_PRECON_CARDS : binderSet === 'sos' ? SOC_PRECON_CARDS : binderSet === 'blb' ? BLC_PRECON_CARDS : PRECON_CARDS) : g.secretLair ? mod.SECRET_LAIR_CARDS.filter((c) => c.series === binderSet) : mod.BOOSTER_CARDS.filter(g.test)),
    [mod, g, binderSet],
  );
  const have = cards.filter((c) => owned(collection, c.id) > 0).length;
  const shown = useMemo(() => browse(cards, collection, show, sort), [cards, collection, show, sort]);
  return (
    <div className="binder">
      <div className="binder-head">
        <div className="binder-sets" role="tablist" aria-label="Sets">
          {SETS.map((set) => (
            <button
              key={set.name}
              role="tab"
              aria-selected={binderSet === set.code}
              className={!set.ready ? 'soon' : binderSet === set.code ? 'chosen' : ''}
              disabled={!set.ready}
              title={set.ready ? undefined : 'Coming soon'}
              onClick={() => {
                setBinderSet(set.code);
                setGroup(0);
              }}
            >
              {set.name}
              {!set.ready && <span className="tag">Coming soon</span>}
            </button>
          ))}
        </div>
        <div className="binder-groups">
          {groups.map((x, i) => (
            <button key={x.name} className={i === group ? 'chosen' : ''} onClick={() => setGroup(i)}>
              {x.name}
            </button>
          ))}
        </div>
        <div className="binder-stats">
          <span>
            {have} / {cards.length} collected
          </span>
          <progress value={have} max={cards.length} />
          <div className="binder-show" role="radiogroup" aria-label="Show">
            {SHOWS.map((x) => (
              <button key={x.show} role="radio" aria-checked={show === x.show} className={show === x.show ? 'chosen' : ''} onClick={() => setShow(x.show)}>
                {x.label}
              </button>
            ))}
          </div>
          <label>
            Sort{' '}
            <select value={sort} onChange={(e) => setSort(e.target.value as SortBy)}>
              {SORTS.map((x) => (
                <option key={x.by} value={x.by}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="binder-grid">
        {shown.map((c) => {
          const n = collection.cards[c.id] ?? {};
          const total = owned(collection, c.id);
          return (
            <div
              key={c.id}
              className={`binder-card ${total ? 'have' : 'missing'}`}
              title={total ? `${c.name}: ${finishText(collection, c)}` : `${c.name}: not owned`}
              onMouseEnter={() => total && onPreview(c)}
              onMouseLeave={() => onPreview(null)}
            >
              <img src={c.images[0]!.small} alt={c.name} loading="lazy" />
              {bestLook(collection, c) && <CardShine finish={bestLook(collection, c)!} />}
              {total > 0 && (
                <span className="finish-chips">
                  {finishChips(collection, c).map((chip) => (
                    <span key={chip.finish} className={`finish-chip chip-${chip.look ?? 'nonfoil'}`} title={`${chip.count} ${chip.name}`}>
                      {chip.look ? '✦' : ''}
                      {chip.count}
                    </span>
                  ))}
                </span>
              )}
              <span className="binder-number">#{c.number}</span>
              {isUnbuilt(c) && <span className="binder-unbuilt" title="Not built yet: it can't be used in games until its abilities are built.">Not built</span>}
            </div>
          );
        })}
        {shown.length === 0 && <p className="fineprint">{show === 'unowned' ? 'You have every card in this group!' : 'No cards from this group yet. Open some packs!'}</p>}
      </div>
    </div>
  );
}
