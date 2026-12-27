import { playerAvatar } from '../game/avatars.ts';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import type { GameView, InstanceId, PlayerId } from '@nexus/engine';
import { defOf, isCreature } from '../game/cards.ts';
import { YOU, type Placement } from '../game/session.ts';
import { groupTokenCards } from '../game/tokenStacks.ts';
import { FitBoard } from './FitBoard.tsx';
import { BeforeCommit, glide, spotsIn, type Spots } from './Glide.tsx';
import { CardBack, CardFace, ManaCost, ManaText } from './Card.tsx';

/** How a card or player should be highlighted right now. */
export type Mark = 'effect-source' | 'effect-trigger' | 'stack-trigger' | 'stack-ability' | 'effect-target'
  | 'playable'
  | 'target'
  | 'can-attack'
  | 'attacking'
  | 'can-block'
  | 'blocking'
  | 'selected'
  | 'recent'
  | 'defender'
  | 'focus'
  /** A mana source you can tap while paying a cost. */
  | 'mana'
  /** A card you may pick in a list (a library search): no border until it's picked (then `selected`). */
  | 'choice';

export interface ZoneHandlers {
  tokenStackKey: (id: InstanceId) => string | null;
  markCard: (id: InstanceId) => Mark[];
  markPlayer: (id: PlayerId) => Mark[];
  /** A short label under a card, e.g. "→ Bot1" or "blocks Bear". */
  cardNote: (id: InstanceId) => string | null;
  onCard: (id: InstanceId) => void;
  /**
   * A click on a stack of identical tokens: choose how many of them attack, block or are chosen,
   * or use one of them. Returns false when there's nothing to do with them right now (the stack
   * then shows each token).
   */
  onStack?: (members: InstanceId[]) => boolean;
  /** The label under a stack while some of its tokens are chosen ("3 of 5 attacking"). */
  stackNote?: (members: InstanceId[]) => string | null;
  onPlayer: (id: PlayerId) => void;
  onHover: (id: InstanceId | null) => void;
  /** Open a list of a player's graveyard or exile. */
  onZone: (player: PlayerId, zone: 'graveyard' | 'exile') => void;
  /** Under the hand size: the mana you've chosen while paying, and what the player just tapped for. */
  manaNote?: (id: PlayerId) => { choosing?: string; tapped?: { key: number; mana: string } } | null;
}

export function BattlefieldCard({ view, id, h }: { view: GameView; id: InstanceId; h: ZoneHandlers }) {
  const c = view.cards[id]!;
  const def = view.stats[id]?.definition ?? defOf(c.defId);
  const stats = view.stats[id];
  const marks = h.markCard(id);
  const note = h.cardNote(id);
  const creature = stats?.types ? stats.types.includes('creature') : isCreature(def) || !!c.crewed;
  const sick = c.summoningSick && creature && !stats?.keywords.includes('Haste');
  const changed = stats && (stats.power !== def.power || stats.toughness !== def.toughness);
  const indestructible = stats?.keywords.includes('Indestructible');
  const damaged = creature && c.damage > 0;
  const remaining = stats ? Math.max(0, stats.toughness - c.damage) : 0;
  const damageText = stats && damaged
    ? `Actual power/toughness ${stats.power}/${stats.toughness}. ${c.damage} damage marked until cleanup. ${indestructible ? 'Indestructible prevents destruction from damage; damage remains marked.' : `${remaining} more damage would be lethal. The red number shows remaining damage capacity, not a change to toughness.`}`
    : undefined;
  return (
    <div
      data-card={id}
      className={`bf-card ${c.tapped ? 'tapped' : ''} ${def.types.includes('land') ? 'land' : ''} ${damaged ? 'has-damage' : ''} ${marks.join(' ')}`}
      onClick={() => h.onCard(id)}
      onMouseEnter={() => h.onHover(id)}
      onMouseLeave={() => h.onHover(null)}
    >
      <div className="bf-inner">
        <CardFace printing={c.copy?.printing ?? c.printing} defId={c.copy?.artDefId ?? c.defId} size="small" backFace={!!c.transformed && !c.copy} {...(c.finish && !c.copy ? { finish: c.finish } : {})} />
        {c.copy && <div className="badge" title={"Copying " + c.copy.copiedName}>Copy</div>}
        {c.prepared && <div className="badge face-down" title="Prepared: you may cast a copy of its spell. Doing so unprepares it.">Prepared</div>}
        {c.faceDown && <div className="badge face-down" title={`Face down${c.manifested ? ' (manifested)' : ''}: a 2/2 creature with no name or abilities${c.faceDownWard ? ', with ward {2}' : ''}. Only its controller knows which card it is.`}>Face down</div>}
        {c.isToken && <div className="badge token">token</div>}
        {(c.counters ?? 0) > 0 && (
          <div key={c.counters} className="badge counters pop">
            +{c.counters}
          </div>
        )}
        {Object.keys(c.namedCounters ?? {}).length > 0 && (
          <div className="named-counters">
            {Object.entries(c.namedCounters ?? {}).map(([kind, n]) => (
              <div key={`${kind}${n}`} className={`badge named-counter ${kind} pop`} title={`${n} ${kind} counter${n === 1 ? '' : 's'}`}>
                {kind}
                {n! > 1 ? ` ×${n}` : ''}
              </div>
            ))}
          </div>
        )}
        {creature && stats && (
          <div className={`badge pt ${changed ? 'changed' : ''} ${damaged && !indestructible ? 'wounded' : ''}`} title={damageText} aria-label={damageText}>
            {stats.power}/<span>{damaged && !indestructible ? remaining : stats.toughness}</span>
            {damaged && !indestructible && <small className="damage-view-label">left</small>}
          </div>
        )}
        {c.damage > 0 && (
          <div key={c.damage} className="badge damage hit" title={damageText ?? `${c.damage} damage marked`} aria-label={`${c.damage} damage marked${indestructible ? '; indestructible' : ''}`}>
            {c.damage}
          </div>
        )}
        {sick && (
          <div className="badge sick" title="Summoning sick: can't attack or use abilities with the tap or untap symbol">
            z
          </div>
        )}
      </div>
      {note && <div className="card-note"><ManaText text={note} size={14} /></div>}
    </div>
  );
}

/**
 * A permanent with the Equipment (or Auras) attached to it, drawn as one unit:
 * each attachment tucked behind it, peeking out to the right so it can still
 * be clicked and hovered. The group follows whatever is attached right now.
 */
function AttachedGroup({ view, id, attached, h }: { view: GameView; id: InstanceId; attached: InstanceId[]; h: ZoneHandlers }) {
  if (attached.length === 0) return <BattlefieldCard view={view} id={id} h={h} />;
  return (
    <div className="bf-group" style={{ '--attached': attached.length } as CSSProperties}>
      <div className="bf-group-host">
        <BattlefieldCard view={view} id={id} h={h} />
      </div>
      {attached.map((a, i) => (
        <div key={a} className="bf-attachment" style={{ '--i': i + 1 } as CSSProperties}>
          <BattlefieldCard view={view} id={a} h={h} />
        </div>
      ))}
    </div>
  );
}

/** Pixels the pointer must travel before a press becomes a drag (shorter presses are clicks). */
const DRAG_THRESHOLD = 6;

/**
 * One of your nonland permanents, which you can drag anywhere on your
 * battlefield. Until dragged it sits in the row; afterwards at the spot you
 * dropped it. A press without movement is still a click.
 */
function DraggableCard({
  view,
  id,
  attached,
  h,
  area,
  placement,
  onPlaced,
}: {
  view: GameView;
  id: InstanceId;
  /** What's attached to it: moves with it. */
  attached: InstanceId[];
  h: ZoneHandlers;
  area: RefObject<HTMLDivElement | null>;
  placement: Placement;
  onPlaced: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  /** When a drag ended: the click that ends a drag (only right after it) isn't a click on the card. */
  const draggedAt = useRef(0);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const spot = placement.get(id);

  // The pointer is followed with window listeners, not pointer capture: capture would send the
  // click to this wrapper instead of the card, so clicks (targets, attackers, abilities) would be lost.
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    press.current = { x: e.clientX, y: e.clientY, moved: false };
    const onMove = (ev: PointerEvent) => move(ev);
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      up();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };
  const move = (e: { clientX: number; clientY: number }) => {
    const p = press.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    p.moved = true;
    setOffset({ x: dx, y: dy });
  };
  const up = () => {
    const p = press.current;
    press.current = null;
    if (!p?.moved) return;
    if (!ref.current || !area.current) {
      setOffset(null);
      return;
    }
    // Where the card is now, clamped inside the area, as fractions of its size.
    const a = area.current.getBoundingClientRect();
    const r = ref.current.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(max, 0));
    placement.set(id, {
      x: clamp((r.left - a.left) / a.width, (a.width - r.width) / a.width),
      y: clamp((r.top - a.top) / a.height, (a.height - r.height) / a.height),
    });
    draggedAt.current = Date.now();
    setOffset(null);
    onPlaced();
  };

  const style: CSSProperties = {
    ...(spot
      ? {
          position: 'absolute',
          left: `min(${spot.x * 100}%, calc(100% - var(--bf-w)))`,
          top: `min(${spot.y * 100}%, calc(100% - var(--bf-w) * var(--card-ratio)))`,
        }
      : {}),
    ...(offset ? { transform: `translate(${offset.x}px, ${offset.y}px)`, zIndex: 30 } : {}),
  };
  return (
    <div
      ref={ref}
      className={`bf-slot ${offset ? 'dragging' : ''}`}
      style={style}
      onPointerDown={down}
      onClickCapture={(e) => {
        // The click that ends a drag isn't a click on the card.
        if (Date.now() - draggedAt.current > 300) return;
        draggedAt.current = 0;
        e.stopPropagation();
      }}
    >
      <AttachedGroup view={view} id={id} attached={attached} h={h} />
    </div>
  );
}

/**
 * Fits a battlefield inside its seat: each row (creatures, lands) stays on one line, its permanents
 * shrinking when they don't fit the row's width (every battlefield size is a multiple of --bf-w);
 * then, if the rows are taller than the seat, every row shrinks together. Below a readable minimum
 * the cards of a row fan out, overlapping a little, instead of wrapping onto lines the seat has no
 * room for or spilling under the rest of the board.
 */
function useFitBattlefield(box: RefObject<HTMLDivElement | null>, rows: RefObject<HTMLDivElement | null>[], enabled: boolean): void {
  useLayoutEffect(() => {
    const battlefield = box.current;
    const list = rows.map((r) => r.current).filter((r): r is HTMLDivElement => !!r);
    if (!battlefield || !enabled || list.length === 0) return;
    const items = (row: HTMLElement) => [...row.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.classList.contains('empty-row') && e.style.position !== 'absolute');
    const outer = (e: HTMLElement) => {
      const m = getComputedStyle(e);
      return e.getBoundingClientRect().width + (parseFloat(m.marginLeft) || 0) + (parseFloat(m.marginRight) || 0);
    };
    // Cards have no size transition (they glide with a transform instead), so sizes measured here are
    // the final ones; turning transitions off while measuring would cut short a card turning sideways.
    const fit = () => {
      for (const row of list) {
        row.style.removeProperty('--bf-w');
        for (const e of [...row.children]) if (e instanceof HTMLElement) e.style.removeProperty('margin-left');
      }
      // Each row's own card width, from a probe that reads its --bf-w.
      const base = list.map((row) => {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--bf-w);height:0;pointer-events:none';
        row.appendChild(probe);
        const w = probe.getBoundingClientRect().width;
        probe.remove();
        return w;
      });
      const smallest = base.map((b) => Math.min(b, Math.max(38, b * 0.55)));
      const width = [...base];
      const apply = () => list.forEach((row, k) => (width[k]! < base[k]! - 0.5 ? row.style.setProperty('--bf-w', `${width[k]!.toFixed(2)}px`) : row.style.removeProperty('--bf-w')));
      const need = (row: HTMLElement) => {
        const cs = getComputedStyle(row);
        const children = items(row);
        const gaps = (parseFloat(cs.columnGap) || 0) * Math.max(0, children.length - 1);
        const available = row.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
        return { content: children.reduce((w, e) => w + outer(e), 0), gaps, available, count: children.length };
      };
      // Width: widths scale with --bf-w; measured again each time, since a few parts don't.
      for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        list.forEach((row, k) => {
          const { content, gaps, available } = need(row);
          if (content === 0 || available <= 0 || content + gaps <= available + 1 || width[k]! <= smallest[k]!) return;
          width[k] = Math.max(smallest[k]!, (width[k]! * (available - gaps)) / content);
          changed = true;
        });
        if (!changed) break;
        apply();
      }
      // Height: the seat's room for the battlefield.
      const room = battlefield.parentElement?.clientHeight ?? 0;
      for (let pass = 0; pass < 4 && room > 0; pass++) {
        const tall = battlefield.scrollHeight;
        if (tall <= room + 1 || width.every((w, k) => w <= smallest[k]!)) break;
        const factor = room / tall;
        width.forEach((w, k) => (width[k] = Math.max(smallest[k]!, w * factor)));
        apply();
      }
      // Still too wide at the smallest size: the cards of that row overlap.
      for (const row of list) {
        const { content, gaps, available, count } = need(row);
        const over = content + gaps - available;
        if (over > 1 && count > 1) items(row).slice(1).forEach((e) => e.style.setProperty('margin-left', `${(-over / (count - 1)).toFixed(2)}px`));
      }
    };
    let frame = 0;
    fit();
    // Resized later (the seat or window changed): the cards glide to their new sizes.
    const refit = () => {
      const before = spotsIn(battlefield);
      fit();
      glide(battlefield, before);
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refit);
    });
    observer.observe(battlefield);
    if (battlefield.parentElement) observer.observe(battlefield.parentElement);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });
}

function Battlefield({
  view,
  pid,
  h,
  placement,
  onPlaced,
  fitRows = false,
}: {
  view: GameView;
  pid: PlayerId;
  h: ZoneHandlers;
  /** Your battlefield: nonland permanents can be dragged around. */
  placement?: Placement;
  onPlaced?: () => void;
  /** Shrink each row's cards to fit its width (the 2- and 3-player board; 4 players scale the whole seat). */
  fitRows?: boolean;
}) {
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const creatureRow = useRef<HTMLDivElement>(null);
  const landRow = useRef<HTMLDivElement>(null);
  useFitBattlefield(box, [placement ? area : creatureRow, landRow], fitRows);
  // Once the rows are laid out (and fitted) again, each card that moved glides there from where it was drawn.
  const before = useRef<Spots>(new Map());
  useLayoutEffect(() => {
    glide(box.current, before.current);
    before.current = new Map();
  });
  const [expandedStacks, setExpandedStacks] = useState<Set<string>>(new Set());
  const ids = view.players[pid]!.battlefield;
  const lands = ids.filter((id) => defOf(view.cards[id]!.defId).types.includes('land'));
  const others = ids.filter((id) => !lands.includes(id));
  // Each permanent with what's attached to it right now: one unit, until something is unattached or moved.
  const hosts = others.filter((id) => !(view.cards[id]!.attachedTo && others.includes(view.cards[id]!.attachedTo!)));
  const attachedTo = (id: InstanceId) => others.filter((e) => view.cards[e]!.attachedTo === id);
  const ordered = hosts;
  const groups = groupTokenCards(ordered, (id) => {
    const key = h.tokenStackKey(id);
    // Shown one by one only when the player asks, or for tokens they've dragged into place.
    return key && !expandedStacks.has(key) && !placement?.has(id) ? key : null;
  });
  const tokenStack = (group: (typeof groups)[number]) => {
    const expand = () => setExpandedStacks(new Set([...expandedStacks, group.key!]));
    const use = () => {
      if (!h.onStack?.(group.members)) expand();
    };
    // The stack shows what any of its tokens could do (attack, block, be chosen), and how many are chosen.
    const marks = [...new Set(group.members.flatMap((m) => h.markCard(m)))];
    const note = h.stackNote?.(group.members) ?? h.cardNote(group.id);
    const name = defOf(view.cards[group.id]!.defId).name;
    return <div key={group.id} className="token-stack" role="button" tabIndex={0} data-members={group.members.join(' ')}
      aria-label={`${group.members.length} ${name} tokens. ${note ?? 'Click to choose how many, or to see each one.'}`}
      onClick={use}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); use(); } }}>
      <BattlefieldCard view={view} id={group.id} h={{ ...h, onCard: use, markCard: () => marks, cardNote: () => note }} />
      <span className="token-stack-count" aria-hidden="true">×{group.members.length}</span>
    </div>;
  };
  if (placement) {
    // A card that left (or is now attached to something) keeps its id, so forget where it was.
    for (const id of [...placement.keys()]) if (!hosts.includes(id)) placement.delete(id);
  }
  return (
    <div ref={box} className="battlefield" aria-label="Battlefield" data-pile={`${pid}:battlefield`}>
      <BeforeCommit read={() => (before.current = spotsIn(box.current))} />
      <div className="zone-label">Battlefield{placement && ordered.length > 0 ? ' · drag your permanents to arrange them' : ''}</div>
      {expandedStacks.size > 0 && <button className="stack-tokens-button ghost" onClick={() => setExpandedStacks(new Set())}>Stack tokens</button>}
      {placement ? (
        <div ref={area} className={`row creatures free ${fitRows ? 'fit' : ''}`}>
          {groups.map((group) => group.members.length > 1 ? tokenStack(group) : (
            <DraggableCard
              key={group.id}
              view={view}
              id={group.id}
              attached={attachedTo(group.id)}
              h={h}
              area={area}
              placement={placement}
              onPlaced={onPlaced ?? (() => {})}
            />
          ))}
          {ordered.length === 0 && <div className="empty-row">No creatures</div>}
        </div>
      ) : (
        <div ref={creatureRow} className={`row creatures ${fitRows ? 'fit' : ''}`}>
          {groups.map((group) => group.members.length > 1 ? tokenStack(group) : (
            <AttachedGroup key={group.id} view={view} id={group.id} attached={attachedTo(group.id)} h={h} />
          ))}
          {ordered.length === 0 && <div className="empty-row">No creatures</div>}
        </div>
      )}
      <div ref={landRow} className={`row lands ${fitRows ? 'fit' : ''}`}>
        {lands.map((id) => (
          <BattlefieldCard key={id} view={view} id={id} h={h} />
        ))}
      </div>
    </div>
  );
}

/** What restricted mana can be spent on, by kind (the pool's tooltip, and a paid mana ability's menu line). */
export const RESTRICTED_TITLES: Record<string, string> = { artifactSpell: 'Only for artifact spells', artifactAbility: 'Only for abilities of artifacts', notFromHand: 'Only for spells cast from anywhere other than your hand', planeswalkerSpell: 'Only for planeswalker spells', instantOrSorcerySpell: 'Only for instant and sorcery spells', bigOrXSpell: 'Only for spells with mana value 5 or greater or with {X} in their costs', xCost: 'Only for costs that contain {X}', creatureSpell: 'Only for creature spells', bigOrXCreatureSpell: 'Only for creature spells with mana value 4 or greater or with {X} in their costs' };

/** A restricted pool's title; Secluded Courtyard's pools are named by creature type ("creatureType:Rat"). */
export function restrictedTitle(kind: string, chosenType?: string): string | undefined {
  const type = kind === 'chosenCreatureType' ? chosenType : kind.startsWith('creatureType:') ? kind.slice('creatureType:'.length) : undefined;
  if (type) return `Only for ${type} creature spells and abilities of ${type} creatures`;
  return RESTRICTED_TITLES[kind];
}

function ManaPool({ pool, equipment, noncreature, artifact, others }: { pool: GameView['players'][string]['manaPool']; equipment: GameView['players'][string]['manaPool']; noncreature?: GameView['players'][string]['manaPool']; artifact?: GameView['players'][string]['manaPool']; others?: NonNullable<GameView['players'][string]['restrictedMana']> }) {
  const symbols = (p: typeof pool) => Object.entries(p).flatMap(([t, n]) => Array.from({ length: n }, () => `{${t}}`));
  const normal = symbols(pool);
  const restricted = symbols(equipment);
  const forNoncreature = noncreature ? symbols(noncreature) : [];
  const forArtifact = artifact ? symbols(artifact) : [];
  const extra = Object.entries(others ?? {}).map(([kind, p]) => ({ kind, list: symbols(p as typeof pool) })).filter((e) => e.list.length > 0);
  if (normal.length + restricted.length + forNoncreature.length + forArtifact.length + extra.length === 0) return null;
  return (
    <span className="pool" title="Mana pool">
      <ManaCost cost={normal.join('')} size={13} />
      {extra.map((e) => (
        <span key={e.kind} className="pool-restricted" title={restrictedTitle(e.kind) ?? 'Restricted mana'}>
          <ManaCost cost={e.list.join('')} size={13} />
        </span>
      ))}
      {restricted.length > 0 && (
        <span className="pool-restricted" title="Only for Equipment spells and equip abilities">
          <ManaCost cost={restricted.join('')} size={13} />
        </span>
      )}
      {forNoncreature.length > 0 && (
        <span className="pool-restricted" title="Only for noncreature spells">
          <ManaCost cost={forNoncreature.join('')} size={13} />
        </span>
      )}
      {forArtifact.length > 0 && (
        <span className="pool-restricted" title="Only for artifact spells and abilities of artifacts">
          <ManaCost cost={forArtifact.join('')} size={13} />
        </span>
      )}
    </span>
  );
}

/**
 * Under the hand size: the mana a player has floating, what you've chosen
 * while paying, and what they just tapped for (shown for a few seconds, then
 * it fades), so everyone can see the mana going around.
 */
function ManaLine({ p, note }: { p: GameView['players'][string]; note: { choosing?: string; tapped?: { key: number; mana: string } } | null }) {
  const floating = [p.manaPool, p.equipmentMana, p.noncreatureSpellMana, p.artifactMana, ...Object.values(p.restrictedMana ?? {})].some((pool) => pool && Object.values(pool).some((n) => n > 0));
  // Always there (empty until the first mana), so the header never grows mid-game and pushes the seat around.
  if (!floating && !note?.choosing && !note?.tapped) return <div className="mana-line" />;
  return (
    <div className="mana-line">
      {floating && (
        <span className="mana-line-item" title="Mana in their pool (it empties at the end of each step)">
          <span className="mana-line-label">Floating</span>
          <ManaPool pool={p.manaPool} equipment={p.equipmentMana} noncreature={p.noncreatureSpellMana} {...(p.artifactMana ? { artifact: p.artifactMana } : {})} {...(p.restrictedMana ? { others: p.restrictedMana } : {})} />
        </span>
      )}
      {note?.choosing && (
        <span className="mana-line-item choosing" title="The mana you've chosen to pay with (tapped when you confirm)">
          <span className="mana-line-label">Tapping</span>
          <ManaCost cost={note.choosing} size={13} />
        </span>
      )}
      {note?.tapped && (
        <span key={note.tapped.key} className="mana-line-item tapped" title="The mana they just tapped for">
          <span className="mana-line-label">Tapped</span>
          <ManaCost cost={note.tapped.mana} size={13} />
        </span>
      )}
    </div>
  );
}

/** A life total that flashes and shows how much it changed ("-3" floating up). */
export function Life({ life }: { life: number }) {
  const previous = useRef(life);
  const delta = life - previous.current;
  // Remember the last change until the next one, so a re-render doesn't replay it.
  const shown = useRef({ delta: 0, at: life });
  if (delta !== 0) shown.current = { delta, at: life };
  useEffect(() => {
    previous.current = life;
  }, [life]);
  const change = shown.current.at === life ? shown.current.delta : 0;
  return (
    <div
      key={life}
      className={`life ${life <= 5 ? 'low' : ''} ${change < 0 ? 'down' : change > 0 ? 'up' : ''}`}
      title="Life"
    >
      {life}
      {change !== 0 && (
        <span className={`life-delta ${change < 0 ? 'down' : 'up'}`}>
          {change > 0 ? '+' : ''}
          {change}
        </span>
      )}
    </div>
  );
}

export function PlayerHeader({ view, pid, h }: { view: GameView; pid: PlayerId; h: ZoneHandlers }) {
  const p = view.players[pid]!;
  const marks = h.markPlayer(pid);
  const active = view.activePlayer === pid;
  return (
    <div className={`player-header ${marks.join(' ')} ${active ? 'active' : ''}`} data-player={pid} data-glide={`header:${pid}`} onClick={() => h.onPlayer(pid)}>
      <PlayerAvatar pid={pid} />
      <div className="who">
        <div className="name">
          {pid === YOU ? 'You' : pid}
          {active && <span className="turn-pill">Turn</span>}
          {view.monarch === pid && <span className="turn-pill" title="The monarch draws at their end step; creature combat damage can transfer the crown">Monarch</span>}
          {(view.emblems ?? []).filter((e) => e.controller === pid).map((e, i) => (
            <span key={i} className="turn-pill" title={`Emblem from ${e.name} (for the rest of the game)`}>Emblem</span>
          ))}
        </div>
        <div className="counts">
          <span title={p.maximumHandSize === null ? "Cards in hand: no maximum hand size" : `Cards in hand: discard down to ${p.maximumHandSize} during your cleanup step`}>✋ {p.handCount}/{p.maximumHandSize ?? "∞"}</span>
          {Object.entries(p.commanderDamage)
            .filter(([, n]) => n > 0)
            .map(([cmd, n]) => (
              <span key={cmd} className={`cmd-damage ${n >= 15 ? 'low' : ''}`} title="Commander damage taken (21 knocks you out)">
                ⚔ {view.cards[cmd] ? defOf(view.cards[cmd]!.defId).name.split(',')[0] : 'Commander'} {n}/21
              </span>
            ))}
        </div>
        <ManaLine p={p} note={h.manaNote?.(pid) ?? null} />
      </div>

      {p.eliminated && <div className="out">Out of the game</div>}
    </div>
  );
}

export function CommandZone({view,pid,h}:{view:GameView;pid:PlayerId;h:ZoneHandlers}) {
  const p=view.players[pid]!;
  if(!p.commanders.length) return null;
  return <div className="command-zone" data-pile={pid+':command'} data-glide={pid+':command'}>
    <span className="command-zone-label">Command</span>
      {p.command.map((id) => {
        const tax = 2 * (p.commanderCasts[id] ?? 0);
        return (
          <div
            key={id}
            data-card={id}
            className={`command-card ${h.markCard(id).join(' ')}`}
            title={`Commander, in the command zone${tax ? ` (costs {${tax}} more)` : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              h.onCard(id);
            }}
            onMouseEnter={() => h.onHover(id)}
            onMouseLeave={() => h.onHover(null)}
          >
            <CardFace printing={view.cards[id]!.printing} defId={view.cards[id]!.defId} size="small" />
            {tax > 0 && <div className="badge tax">+{tax}</div>}
          </div>
        );
      })}
    {p.command.length===0 && <span className="command-zone-empty">Empty</span>}
  </div>;
}

/**
 * An opponent's hand: one card back per card (a face for a card they've
 * revealed), fanned and overlapping, with the count. Cards they play fly
 * from here.
 */
export function OpponentHand({ view, pid, h }: { view: GameView; pid: PlayerId; h: ZoneHandlers }) {
  const p = view.players[pid]!;
  // A player you control this turn: you see their whole hand (rule 722.2).
  const revealed = (p.hand ?? p.revealedHand ?? []).filter((id) => view.cards[id]);
  const hidden = Math.max(0, p.handCount - revealed.length);
  const shown = Math.min(p.handCount, 12);
  const backs = Math.max(0, Math.min(hidden, shown - revealed.length));
  return (
    <div
      className="opp-hand"
      data-pile={`${pid}:hand`}
      data-glide={`${pid}:hand`}
      aria-label={`${pid}: ${p.handCount} card${p.handCount === 1 ? '' : 's'} in hand${revealed.length ? `, ${revealed.length} revealed` : ''}`}
      style={{ '--hand-count': shown } as CSSProperties}
    >
      <div className="opp-hand-fan">
        {revealed.map((id) => (
          <div
            key={id}
            data-card={id}
            className={`opp-hand-card revealed ${h.markCard(id).join(' ')}`}
            title={`${defOf(view.cards[id]!.defId).name}${p.hand ? '' : ' (revealed)'}`}
            onClick={() => h.onCard(id)}
            onMouseEnter={() => h.onHover(id)}
            onMouseLeave={() => h.onHover(null)}
          >
            <CardFace printing={view.cards[id]!.printing} defId={view.cards[id]!.defId} size="small" />
          </div>
        ))}
        {Array.from({ length: backs }, (_, i) => (
          <div key={i} className="opp-hand-card">
            <CardBack />
          </div>
        ))}
      </div>
      <span className="opp-hand-count" title="Cards in hand">
        {p.handCount}
      </span>
    </div>
  );
}

/** Which corner of a seat its command zone sits in (away from the life totals in the middle of a 3- or 4-player table). */
export type CommandCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export function OpponentZone({ view, pid, h, fit = false, commandCorner = 'top-left' }: { view: GameView; pid: PlayerId; h: ZoneHandlers; fit?: boolean; commandCorner?: CommandCorner }) {
  const p = view.players[pid]!;
  const command = <CommandZone view={view} pid={pid} h={h} />;
  const top = commandCorner.startsWith('top');
  return (
    <section className={`zone opponent ${p.eliminated ? 'eliminated' : ''} command-${commandCorner}`}>
      <div className="zone-top">
        {commandCorner === 'top-left' && command}
        <PlayerHeader view={view} pid={pid} h={h} />
        {commandCorner === 'top-right' && command}
      </div>
      <OpponentHand view={view} pid={pid} h={h} />
      <FitBoard enabled={fit}><div className="zone-body">
        <Battlefield view={view} pid={pid} h={h} fitRows={!fit} />
        <ZonePiles view={view} pid={pid} h={h} />
      </div></FitBoard>
      {!top && <div className="zone-bottom">{command}</div>}
    </section>
  );
}

export function YourZone({
  fit = false,
  view,
  h,
  placement,
  onPlaced,
}: {
  view: GameView;
  h: ZoneHandlers;
  placement: Placement;
  onPlaced: () => void;
  fit?: boolean;
}) {
  return (
    <section className={`zone you ${view.players[YOU]!.eliminated ? 'eliminated' : ''}`}>
      <div className="zone-top"><CommandZone view={view} pid={YOU} h={h} /><PlayerHeader view={view} pid={YOU} h={h} /></div>
      <FitBoard enabled={fit}><div className="zone-body">
        <Battlefield view={view} pid={YOU} h={h} placement={fit ? undefined : placement} onPlaced={onPlaced} fitRows={!fit} />
        <ZonePiles view={view} pid={YOU} h={h} />
      </div></FitBoard>
    </section>
  );
}

function HandCard({
  view,
  id,
  h,
  tilt,
  tag,
}: {
  view: GameView;
  id: InstanceId;
  h: ZoneHandlers;
  tilt: number;
  tag?: string;
}) {
  const marks = h.markCard(id);
  return (
    <div
      data-card={id}
      tabIndex={0}
      role="button"
      aria-label={defOf(view.cards[id]!.defId).name}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); h.onCard(id); } }}
      onFocus={() => h.onHover(id)}
      onBlur={() => h.onHover(null)}
      className={`hand-card ${marks.join(' ')} ${tag ? 'elsewhere' : ''}`}
      data-choice-label={view.pending.kind === 'chooseCards' ? (['discard', 'handSize'].includes(view.pending.purpose) ? 'Discard' : 'Chosen') : 'Bottom'}
      style={{ '--tilt': `${tilt}deg` } as CSSProperties}
      onClick={() => h.onCard(id)}
      onMouseEnter={() => h.onHover(id)}
      onMouseLeave={() => h.onHover(null)}
    >
      <CardFace printing={view.cards[id]!.printing} defId={view.cards[id]!.defId} size="normal" {...(view.cards[id]!.finish ? { finish: view.cards[id]!.finish } : {})} />
      {tag && <div className="badge from-zone">{tag}</div>}
    </div>
  );
}

/** One pile: a library (face down) or a graveyard or exile (top card face up). Clicking opens the full list. */
function Pile({
  view,
  label,
  count,
  top,
  faceDown,
  onOpen,
  h,
  pile,
}: {
  view: GameView;
  /** Where cards fly to and from: "P1:graveyard". */
  pile: string;
  label: string;
  count: number;
  top?: InstanceId | undefined;
  faceDown?: boolean;
  onOpen?: () => void;
  h: ZoneHandlers;
}) {
  return (
    <div
      data-pile={pile}
      data-glide={pile}
      className={`pile ${onOpen ? 'openable' : ''}`}
      title={`${label}: ${count} card${count === 1 ? '' : 's'}${onOpen && count > 0 ? ' (click to see them)' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        if (onOpen && count > 0) onOpen();
      }}
      onMouseEnter={() => top && h.onHover(top)}
      onMouseLeave={() => top && h.onHover(null)}
    >
      {/* Keyed by count: the pile bumps whenever a card goes in or comes out. */}
      <div key={count} className={`pile-card ${count === 0 ? 'empty' : ''} bump`}>
        {count > 0 && faceDown && <CardBack />}
        {count > 0 && !faceDown && top && view.cards[top] && <CardFace printing={view.cards[top]!.printing} defId={view.cards[top]!.defId} size="small" />}
        {/* A foretold card is face down to everyone but its owner. */}
        {count > 0 && !faceDown && top && !view.cards[top] && <CardBack />}
        {count > 1 && <div className="pile-depth" />}
      </div>
      <div className="pile-caption">
        {label} <b>{count}</b>
      </div>
    </div>
  );
}

/** A player's library, graveyard and exile. */
function ZonePiles({ view, pid, h }: { view: GameView; pid: PlayerId; h: ZoneHandlers }) {
  const p = view.players[pid]!;
  return (
    <div className="piles">
      {/* "Play with the top card of your library revealed" (Oracle of Mul Daya): face up for everyone. */}
      <Pile view={view} pile={`${pid}:library`} label={p.revealedTop ? 'Library (top revealed)' : 'Library'} count={p.libraryCount} top={p.revealedTop} faceDown={!p.revealedTop} h={h} />
      <Pile
        view={view}
        pile={`${pid}:graveyard`}
        label="Graveyard"
        count={p.graveyard.length}
        top={p.graveyard.at(-1)}
        onOpen={() => h.onZone(pid, 'graveyard')}
        h={h}
      />
      <Pile view={view} pile={`${pid}:exile`} label="Exile" count={p.exile.filter((id) => !view.cards[id]?.prepareSpellOf).length} top={p.exile.filter((id) => !view.cards[id]?.prepareSpellOf).at(-1)} onOpen={() => h.onZone(pid, 'exile')} h={h} />
      {/* Phased out until their controller's next turn (Clever Concealment). */}
      {p.phasedOut.length > 0 && (
        <Pile view={view} pile={`${pid}:phasedOut`} label="Phased out" count={p.phasedOut.length} top={p.phasedOut.at(-1)} h={h} />
      )}
    </div>
  );
}

/** Your hand, plus cards you can cast from elsewhere right now (flashback, cards exiled to play). */
export function Hand({ view, h, elsewhere, pid = YOU }: { view: GameView; h: ZoneHandlers; elsewhere: InstanceId[]; pid?: PlayerId }) {
  const hand = view.players[pid]!.hand ?? [];
  const all = [...hand, ...elsewhere];
  // A card played, cast or drawn: the others slide together or apart (keeping their size and tilt) rather than jump.
  const root = useRef<HTMLDivElement>(null);
  const before = useRef<Spots>(new Map());
  useLayoutEffect(() => {
    glide(root.current, before.current, { resize: false });
    before.current = new Map();
  });
  return (
    <div ref={root} className={`hand ${pid !== YOU ? 'controlled' : ''}`} style={{ '--hand-count': all.length } as CSSProperties} data-pile={`${pid}:hand`}>
      <BeforeCommit read={() => (before.current = spotsIn(root.current))} />
      {pid !== YOU && <div className="controlled-hand-label">{pid}'s hand: you're playing their turn</div>}
      {all.map((id, i) => {
        const tilt = (i - (all.length - 1) / 2) * 2;
        const zone = view.cards[id]!.zone;
        return <HandCard key={id} view={view} id={id} h={h} tilt={tilt} tag={zone === 'hand' ? undefined : zone === 'library' ? 'Top of library' : `from ${zone}`} />;
      })}
      {all.length === 0 && <div className="empty-row">{pid === YOU ? 'Your hand is empty' : `${pid}'s hand is empty`}</div>}
    </div>
  );
}

/** One group of exiled cards, with what it means for them. */
interface ExileSection {
  title: string;
  hint: string;
  cards: { id: InstanceId; note?: string }[];
  /** Cards you can't see (an opponent's foretold cards): how many. */
  faceDown?: number;
  castable?: boolean;
}

/**
 * A player's exile, sorted by what each card is doing there: ones you can
 * cast now, foretold ones (castable on a later turn), face-down ones,
 * ones held until a permanent leaves, and the rest. With only one kind there,
 * it's a plain list. Clicking a card you can cast starts casting it.
 */
export function ExileList({
  view,
  pid,
  h,
  castable,
  onClose,
}: {
  view: GameView;
  pid: PlayerId;
  h: ZoneHandlers;
  /** Exiled cards the viewer may cast or play right now (by the rules, whether or not they can pay yet). */
  castable: ReadonlySet<InstanceId>;
  onClose: () => void;
}) {
  // Copies of prepare spells wait in exile; they're cast from their prepared creature, so they aren't listed here.
  const ids = [...view.players[pid]!.exile].filter((id) => !view.cards[id]?.prepareSpellOf).reverse();
  const nameOf = (id: InstanceId) => (view.cards[id] ? defOf(view.cards[id]!.defId).name : 'a card');
  const now: ExileSection['cards'] = [];
  const foretold: ExileSection['cards'] = [];
  const held: ExileSection['cards'] = [];
  const rest: ExileSection['cards'] = [];
  let faceDown = 0;
  for (const id of ids) {
    const c = view.cards[id];
    if (!c) {
      faceDown++;
      continue;
    }
    const foretell = defOf(c.defId).foretell;
    if (castable.has(id)) {
      const until = c.playableFromExile?.untilTurn;
      const note =
        // The Infamous Cruelclaw: "You may cast that card by discarding a card rather than paying its mana cost."
        c.castPermission?.turn === view.turnNumber && c.castPermission.discardCost
          ? `You may cast it now by discarding ${c.castPermission.discardCost === 1 ? 'a card' : `${c.castPermission.discardCost} cards`} rather than paying its mana cost`
          : c.castPermission?.turn === view.turnNumber && c.castPermission.genericReduction !== undefined
          ? 'Playable until end of turn; spells cost {' + c.castPermission.genericReduction + '} less'
          : c.foretoldTurn !== undefined
          ? `Foretold: you may cast it for ${foretell}`
          : until !== undefined
            ? until === view.turnNumber
              ? 'You may cast it until end of turn'
              : `You may cast it until the end of turn ${until}`
            : `You may cast it while you control ${nameOf(c.playableFromExile?.source ?? '')}`;
      now.push({ id, note });
    } else if (c.foretoldTurn !== undefined) {
      foretold.push({ id, note: `Foretold this turn: you may cast it from your next turn for ${foretell}` });
    } else if (c.linkedExile) {
      rest.push({ id, note: c.castPermission?.player === view.viewer && c.castPermission.turn === view.turnNumber
        ? 'Playable until end of turn; spells cost {' + (c.castPermission.genericReduction ?? 0) + '} less. Normal costs and timing apply.'
        : 'Exiled face down; no play permission this turn' });
    } else if (c.exiledUntilLeaves) {
      held.push({ id, note: `Until ${nameOf(c.exiledUntilLeaves)} leaves the battlefield` });
    } else {
      rest.push({ id });
    }
  }
  const sections: ExileSection[] = [
    { title: 'Play from exile', hint: 'You may play these now. Click one to play it.', cards: now, castable: true },
    { title: 'Foretold', hint: 'Exiled face down; you may cast them on a later turn for their foretell cost.', cards: foretold },
    { title: 'Face down', hint: 'Cards exiled face down; their identities are private.', cards: [], faceDown },
    { title: 'Exiled until a permanent leaves', hint: 'They come back when it leaves the battlefield.', cards: held },
    { title: 'Exiled', hint: '', cards: rest },
  ].filter((sec) => sec.cards.length > 0 || (sec.faceDown ?? 0) > 0);
  // Headings only help when there's more than one kind of exiled card.
  const headed = sections.length > 1;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="card-list" onClick={(e) => e.stopPropagation()}>
        <div className="card-list-head">
          <strong>{pid === YOU ? 'Your' : `${pid}'s`} exile</strong>
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {sections.length === 0 && <div className="empty-row">Empty</div>}
        {sections.map((sec) => (
          <section key={sec.title} className="exile-section">
            {headed && (
              <div className="exile-section-head">
                <strong>{sec.title}</strong>
                {sec.hint && <span>{sec.hint}</span>}
              </div>
            )}
            <div className="card-list-cards">
              {sec.cards.map(({ id, note }) => (
                <div key={id} className="list-entry">
                  <div
                    className={`list-card ${h.markCard(id).join(' ')} ${sec.castable ? 'castable' : ''}`}
                    onClick={() => {
                      // Close the list first so targets and payment are visible on the board.
                      if (sec.castable) onClose();
                      h.onCard(id);
                    }}
                    onMouseEnter={() => h.onHover(id)}
                    onMouseLeave={() => h.onHover(null)}
                  >
                    <CardFace printing={view.cards[id]!.printing} defId={view.cards[id]!.defId} size="normal" />
                  </div>
                  {note && <div className="list-note"><ManaText text={note} size={13} /></div>}
                </div>
              ))}
              {Array.from({ length: sec.faceDown ?? 0 }, (_, i) => (
                <div key={`down${i}`} className="list-entry">
                  <div className="list-card">
                    <CardBack />
                  </div>
                  {!headed && <div className="list-note">Foretold (face down)</div>}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** A full list of a graveyard or exile, or of cards to choose from as targets. */
export function CardList({
  view,
  title,
  ids,
  h,
  onClose,
  actions,
}: {
  view: GameView;
  title: string;
  ids: InstanceId[];
  h: ZoneHandlers;
  onClose?: () => void;
  /** Buttons in the list's header, for choices made in the list (the board's prompt bar is behind it). */
  actions?: ReactNode;
}) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="card-list" onClick={(e) => e.stopPropagation()}>
        <div className="card-list-head">
          <strong>{title}</strong>
          {actions}
          {onClose && (
            <button className="ghost" onClick={onClose}>
              Close
            </button>
          )}
        </div>
        <div className="card-list-cards">
          {/* Face-down cards (foretold, an opponent's) aren't shown. */}
          {ids.filter((id) => view.cards[id]).map((id) => (
            <div
              key={id}
              className={`list-card ${h.markCard(id).join(' ')}`}
              onClick={() => h.onCard(id)}
              onMouseEnter={() => h.onHover(id)}
              onMouseLeave={() => h.onHover(null)}
            >
              <CardFace printing={view.cards[id]!.printing} defId={view.cards[id]!.defId} size="normal" />
            </div>
          ))}
          {ids.length === 0 && <div className="empty-row">Empty</div>}
          {ids.some((id) => !view.cards[id]) && <div className="empty-row">{ids.filter((id) => !view.cards[id]).length} face down</div>}
        </div>
      </div>
    </div>
  );
}

/** A player's round icon: their Discord profile picture in online games, else initials. */
function PlayerAvatar({ pid }: { pid: PlayerId }) {
  const url = playerAvatar(pid);
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return (
      <div className="avatar has-picture">
        <img src={url} alt="" onError={() => setBroken(true)} />
      </div>
    );
  }
  return <div className="avatar">{avatarText(pid)}</div>;
}

/** What a player's round avatar shows: "You", "B1" for local bots, or a name's initials ("Chocobo Bot" → "CB"). */
export function avatarText(pid: string): string {
  if (pid === YOU) return 'You';
  if (/^Bot\d+$/.test(pid)) return pid.replace('Bot', 'B');
  const words = pid.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.slice(0, 2).map((w) => w[0]) : [...(words[0] ?? '?')].slice(0, 2)).join('').toUpperCase();
}
