# Project Nexus: frontend and rules review

Date: October 23, 2026. This is an initial source-code and reference review. A live browser layout and interaction review is still required before implementing the frontend stage.

## Agreed direction

An arcane fantasy gaming table: dark carved stone, engraved gold, restrained crystal light, fine rune details, and magical spell feedback. Keep the artwork and interaction language distinct from the reference games. Use readable typography for rules and numbers, with a fantasy display face reserved for headings. The battlefield, cards, and current decision should remain the visual focus.

The user requested a pause after each commit and will say **proceed** after pushing. The current casting-card commit is separate from this future frontend work.

## What is already present

- The stylesheet uses dark green felt colors, gold buttons, system typography, and compact battlefield cards. This is a useful functional base; the theme can gain more fantasy character and stronger visual hierarchy.
- The board already has a phase display, stack, target selection, mana payment state, attack and block selections, card inspection, and graveyard/exile views.
- Phase indicators are rendered as spans. The keyboard handler found in the game component closes the context menu with Escape; broader gameplay shortcuts need an audit and implementation.
- CardFlights already animates zone changes, uses face-down artwork for hidden information, caps large batches at 12 flights, and respects reduced-motion preferences. It currently uses a 520 ms flight with 70 ms staggering. Preserve these safeguards while improving the presentation.
- The code has separate menu, payment, targeting, and combat selections. The redesign should make the current decision obvious and keep these controls in predictable locations.

## Reference findings and design inferences

| Reference | Verified reference material | Proposed application to Nexus |
|---|---|---|
| Hearthstone | Blizzard presents a fantasy card-game world with hero identities and PC/mobile/tablet play. This review has not yet evaluated its live game interface. | A cohesive fantasy setting, tactile card emphasis, and clear player identities. Inspect gameplay footage/screens before making detailed interaction comparisons. |
| MTG Arena | Wizards documents manual and automatic mana payment, full control, tap/drag combat selection, expanded card inspection, and hand expansion/tucking. Its auto-tap discussion emphasizes showing mana choices when they affect outcomes. | A clear priority indicator, optional automation with visible payment review, easy attack/block selection, and reliable card inspection. |
| Dueling Nexus | Its official manual-mode announcement describes compact context menus and visual initiation/resolution of chains. | Compact card action menus and an easily read stack. Nexus menus should expose the MTG engine's legal actions. |

These applications are design proposals, not claims that the games share the same rules or that Nexus already implements them.

Sources: [Hearthstone](https://hearthstone.blizzard.com/en-us), [Arena controls and combat](https://magic.wizards.com/en/news/mtg-arena/mtg-arena-state-game-january-2021-01-21), [Arena mana payment review](https://magic.wizards.com/en/news/mtg-arena/mtg-arena-state-game-the-brothers-war), [Dueling Nexus manual-mode announcement](https://duelingnexus.com/blog/game-update-manual-mode-open-beta/).

## Proposed controls

1. A stable action area that clearly names the current decision: pass priority, select targets, pay costs, declare attackers, or assign blockers. Distinguish passing priority from advancing through a turn.
2. A visible priority owner and stack order, with inspectable spell/ability details and response windows. Full control and phase stops must preserve MTG timing.
3. Payment review showing mana colors and amounts, reserved artifacts/creatures, sacrifices, and cards being discarded or exiled. Allow cancellation before committing an action; do not offer a general undo after information is revealed.
4. Clear multiplayer combat links showing which opponent each creature attacks and which creature each blocker blocks. Confirm declarations after selection.
5. A pinnable inspection panel, usable keyboard focus, carefully scoped shortcuts, and touch-friendly card inspection and selection. Shortcuts must respect text entry and pending decisions.
6. Zone drawers with readable names, counts, counters, attachments, and visible selection progress. Use icons and labels as well as color to communicate state.

## Animation direction

- Casting: a short rune pulse and a card flight onto the stack when the corresponding engine event occurs.
- Resolution: move the card only after resolution; give entering permanents a restrained arrival effect.
- Combat: attacker/blocker links, brief movement, and damage/life feedback driven by the recorded combat events.
- Casting (2026-12-18): no card flies to or from the stack (user, 2026-11-10); the cast card rises in at the left of the table and fades as a newer cast replaces it; the stack hangs below the life totals (which no longer move), fades in and out, and a resolved entry fades where it was before the rest slide up; the hand closes gaps by gliding.
- A steady table (2026-12-18): the targeting bar and each header's mana line keep their place from the start; the life totals, headers, hands of backs and piles glide when the layout changes (`data-glide`); the four-player phase bar's buttons keep to the right.
- Combat contact (2026-12-18): lunges reach their target when the damage number and red flash appear; a creature destroyed by damage stays in place (sideways if tapped) until its hit lands, then leaves, and its row waits; combat lines fade in and out.
- Counters, triggers, and commander movement: small, readable indicators that explain the change.
- Board reflow: when permanents arrive, leave, tap or are rearranged, the others glide to their new places (transform only, `components/Glide.tsx`, 2026-12-18) rather than jumping.
- Keep hidden cards hidden throughout animation, provide reduced motion, avoid obscuring targets, and keep cosmetic effects from adding gameplay decisions or delaying priority unnecessarily.

## Rules audit required before claiming full MTG compliance

The repository's decisions document explicitly records simplifications. The most relevant to the requested controls are:

| Area | Current documented limitation | Rules reference |
|---|---|---|
| First strike/double strike | Fixed 2026-10-24: separate damage steps with priority between them; the phase track labels first-strike damage. | 510.3–510.4 |
| Cleanup | Fixed 2026-10-23: choose discards down to seven, respect Thought Vessel, and grant priority/repeat cleanup when state-based actions or triggers require it. | 514 |
| Ward | Fixed 2026-12-08: a triggered ability that counters the spell or ability unless its controller pays. | 702.21 |
| Proliferate | Fixed 2026-12-07 (permanents) and 2026-12-11 (players): the player chooses any permanents and players with counters. | 701, Proliferate |
| Simultaneous triggers | Fixed 2026-11-03: each player orders their own triggers (APNAP); identical triggers aren't asked about. | 603.3b |
| X values | Fixed 2026-12-08: any X the mana could pay; the browser offers the values past the listed ones. | 107.3 and the casting procedure |

These were backlog items from the repo; the rows are marked as they're fixed (checked 2026-12-11). docs/decisions.md lists what is still simplified. Recheck current Oracle text and the Comprehensive Rules for each implementation. The UI must not imply complete rules support while gaps listed in docs/decisions.md remain.

For the current casting group, improvise is governed by 702.126: artifacts pay generic portions of the determined total cost; improvise is neither an alternative cost nor an additional cost. Casting payment order is covered by 601.2f–601.2i. The new scenarios cover generic-only payment, summoning-sick artifact creatures, Treasure preservation, and preventing the same artifact from paying twice.

Authoritative source: [Wizards' rules page](https://magic.wizards.com/en/rules), linking to the [September 25, 2026 Comprehensive Rules](https://media.wizards.com/2026/downloads/MagicCompRules%2020260925.txt).

## Suggested implementation stages

1. Review the live board at desktop and small-window sizes; record layouts and interaction problems. Audit priority, combat damage steps, cleanup, and payment choices against the official rules.
2. Implement the fantasy visual foundation and board hierarchy with readable cards, visible zones, and accessible contrast.
3. Improve contextual controls, payment review, priority/phase controls, and combat selection alongside the engine corrections those controls require.
4. Add event-driven magical effects and validate normal and reduced-motion interaction paths.

Use reviewable commits and stop after each commit for the user's push/proceed checkpoint. Keep the remaining card roadmap visible throughout this frontend work.

## Priority controls checkpoint (October 23, 2026)

The board now has selectable priority stops, a priority-owner indicator, truthful
Pass priority labels, and full control that pauses even without playable cards.
This is client automation and interaction work; the engine-rules backlog above
remains open. After the user pushes this commit and says proceed, resume building
the remaining 34 precon cards in groups. Report usage/credits after each commit.

## 2026-10-23: battlefield scale and visible AI turns

Battlefield cards are larger, while hand sizes remain unchanged. Creature and land rows wrap without overlapping, player zones share vertical space, and crowded zones scroll. Opponent piles use a compact column. AI casts, abilities, combat, and automatic resolutions now pause visibly; Settings offers Normal, Slow, and Fast. Adventure choices name the selected half, and the stack identifies Adventure spells.

## 2026-10-23: targeting readability

Explicit controller/source → target callouts, persistent source/target highlights,
recent targeting history, combat participant labels and pause/resume playback are
built. Targeted actions/resolutions linger longer, with Normal/Slow/Fast retained.
Card progress is 300/320 distinct precon cards; 20 remain. Continue card batches
after the user pushes this checkpoint and says proceed.

Four-player layout: equal quadrants with You bottom left, collapsed game log,
fitted battlefields/piles and a compact hand that expands on hover/focus.
Expanded hand and log overlay the table; opponents keep their allotted space.

## 2026-10-23: printing identity and centralized player information

All four precons preserve physical printing choices independently of shared
engine card IDs. Command zones now sit in the upper-left of each seat. The
center life row opens incoming commander-damage details on click, grouped by
commander owner while retaining per-commander totals. Crowded fitted boards
reflow across the whole seat width before shrinking. See the printing audit
and development log for validation and the blocked visual-browser check.

## 2026-12-11: "Your games" on the Home page

The first piece of the deeper frontend work: the Home page lists your
running tables and draft events (the ones waiting on you first, in gold),
each with its seats, turn or round and when it last changed, and a Rejoin
button that takes you back to your seat. It works after a long break and
after a server restart (`GET /api/live`; docs/decisions.md, "Running games
survive restarts").

## 2026-12-11: whose move, where the turn is, whose turn starts

- A gold "YOUR MOVE" chip leads the prompt whenever the game waits on you;
  otherwise "Bot1's move" with thinking dots. The tab title says "● Your
  move" too.
- The phase bar groups the steps into the five phases, fades the steps done
  this turn and makes the current one glow; the active player has a seat
  color dot. Narrow two- and three-player tables drop the priority label
  (the chip says it) and then the turn number, so every step stays visible.
- A banner names whose turn starts, in their seat color, for 1.6 seconds.
- Next for the board: smoother motion as the computer's turns play out
  (attacks and blocks moving into place, damage landing), and a clearer
  combat view (done below).

## 2026-12-11: combat on the board

- Red lines from each attacker to the player or planeswalker it attacks,
  teal lines from each blocker to its attacker, for the whole combat; your
  own choices show dashed before you confirm. Blocked attackers' lines fade.
- Attackers step toward the middle of the table and blockers step up to
  meet them; when combat damage is dealt, each creature that dealt it lunges
  at what it hit.
- Not yet: dragging attackers onto a player (Arena-style); dividing an
  attacker's damage among several blockers is still done with buttons in
  the prompt bar, not on the cards.

