# Decisions

## 2026-10-20: Real MTG terms; PRD Section 12 dropped

The PRD (v2.0) asked for original names for every card, zone and rule, plus a
lint that bans MTG terminology. The project's real goal is playing Magic,
starting with the Final Fantasy cards, so:

- Code and UI use real terms: tapped, mana, library, graveyard, exile,
  battlefield, commander, and so on. The banned-term lint was removed.
- The repo stays private and the project non-commercial.
- Card rules text and images are not committed. Card definitions describe
  behavior as data, and display text is generated from that data. Fetching
  oracle text from Scryfall into a gitignored cache is an option for later.
  (Superseded on 2026-10-21, below.)

## 2026-10-21: Browser board; real card images and text

- The graphical client is a browser app (`packages/client`) because it runs
  the TypeScript engine directly. The application remains browser-based.
- To preserve the engine boundary, the client never reaches into engine internals.
  It works from the same JSON a networked client would get: the player's
  `GameView`, legal actions, and filtered events. Decisions go back as
  `Action` objects. An online browser client can get the same data from a server.
- This is a personal, non-commercial project, so the client shows real card
  images and Oracle text. `npm run scryfall` saves each real card's Scryfall
  image links and Oracle text to `packages/cards/data/scryfall.json`; images
  load from Scryfall's servers and are never stored in the repo. If an image
  can't load, the board draws a card frame instead.

## 2026-10-21: The Starter Kits are the testbed

Games use the exact Final Fantasy Starter Kit decklists. Placeholder
"Testbed" cards are gone. Kit cards that aren't fully built are defined
with `notBuilt: true`: creatures play as their real body and printed
keywords, and noncreature cards can't be cast yet. A card is "implemented"
in `fin-starter-kits.json` only when it is fully built.

## 2026-10-20: First card target is the FIN Starter Kits

Two 60-card decks with about 47 distinct cards and no double-faced cards.
The four Commander precons need far more (transform, Sagas, many continuous
effects), so they come after. See [starter-kits.md](starter-kits.md).

## Engine choices

- **TypeScript monorepo, npm workspaces.** Node runs the `.ts` files directly
  (type stripping), so there is no build step for tools and tests.
- **Pure engine.** `applyAction` copies the state, applies one action, runs
  state-based actions, and returns new state plus events. The same seed, decks
  and action list always reproduce the same game.
- **N players everywhere.** Per-player data lives in maps keyed by player id,
  and every rule is tested with 2, 3 and 4 players.
- **Card characteristics are kept while the state is only read (2026-12-23).**
  `readOnly(s, fn)` (`engine/src/querycache.ts`) keeps each card's current
  definition and characteristics for state `s` while `fn` runs and drops them
  when it returns. Legal actions, each AI decision and the state-based checks
  of toughness and attachments run inside it, which made games about 3-4
  times faster with every move the same. Nothing may change `s` inside it;
  `NEXUS_VERIFY_QUERY_CACHE=1` works every kept answer out again, compares
  them, and checks the state is unchanged afterwards.

## 2026-10-21: Triggered abilities (K1)

- Cards list `triggers` in JSON: an event (`when`), an optional filter on what
  it happened to (`what`), effects, and flags for "one or more", "only once
  each turn", "you may" and optional costs. Absent `what` means the card itself.
- After every action the engine scans that action's events for triggers,
  queues them in APNAP order, and puts them on the stack when a player would
  next receive priority, after state-based actions (rule 117.5).
- Targets are chosen when a trigger goes on the stack. With exactly one legal
  choice the engine picks it; otherwise the game waits on a `chooseTargets`
  decision. "You may" and optional costs are a `decide` decision when the
  ability resolves; the player can tap lands for mana while deciding.

## 2026-10-21: Both Starter Kits complete (K2-K6)

- One characteristics layer (`engine/src/characteristics.ts`) computes power,
  toughness, keywords and subtypes from the card, static abilities
  (including Equipment), "until end of turn" effects and +1/+1 counters.
  Combat, state-based actions, the AI and the board all read it; the
  browser gets the results in `GameView.stats`.
- Cards are described with a small set of building blocks in JSON:
  effects with counted amounts and filters, triggers, activated abilities,
  statics, equip, flashback, landcycling, modes and cost reductions.
  Every kit card is built from these; there is no per-card code.
- Spells and abilities resolve step by step and can pause for a choice
  (surveil), stored in `GameState.resolving`.
- Tokens are defined in `packages/cards/data/tokens.json` using the exact
  token printing each card lists on Scryfall. `npm run scryfall` checks
  that every token a card makes is defined. Tokens that leave the
  battlefield go to a `void` zone (they cease to exist).

## 2026-10-21: Commander format and the precons

- Commander is a FormatConfig (`COMMANDER`), not a separate code path. The
  command zone is a real zone; commander tax and commander damage live on
  the player.
- The precon card data is generated from MTGJSON by
  `scripts/import-precons.ts`, which recognizes common card text (mana
  abilities, conditional "enters tapped", cycling...) and marks the rest
  `notBuilt`. Hand-written abilities for those cards go into fic.json as
  they're built (re-running the importer would overwrite them, so after C2
  starts, the importer should merge rather than replace).

## Cleanup and maximum hand size (2026-10-23)

The active player chooses discards down to seven during cleanup (514.1), with
no discard required while controlling Thought Vessel. Having more than seven
cards during the turn is legal. The choice does not use the stack. Damage
removal and end-of-turn effects finish together afterwards (514.2), including
damage on phased-out permanents. If cleanup produces state-based actions or
triggers, players receive priority and another cleanup follows once the stack
is empty and everyone passes (514.3a). A death-trigger draw during cleanup can
therefore require another discard. Hand counts show the current limit; cleanup
choices keep opponents' hand identities hidden.

## Known rules simplifications (to revisit)


| Area | Engine today | Real rule |
|---|---|---|
| First strike | Fixed 2026-10-24: separate first-strike and normal damage steps, state-based actions and priority between them | Rule 510.4 |
| Damage assignment | Fixed 2026-12-08: a creature blocked by two or more creatures, or a trampler with more than lethal damage for its blocker, has its damage divided by its controller (`assignCombatDamage`): any split among the blockers, and with trample past them once each has lethal damage. The computer kills the most valuable blockers it can | The attacking player divides damage |
| Mulligans | Fixed 2026-12-09: London mulligan, first one free in multiplayer (103.5c), in rounds as rule 103.5 says: the starting player declares keep or mulligan, then each other player still deciding in turn order; then everyone who declared a mulligan takes it at once (all hands shuffled away, then all new hands drawn), and each puts one card per mulligan so far on the bottom right after the new draw. Players who mulliganed declare again, until no one does | Everyone decides, then all mulligans happen at once, repeating (103.5). The PRD's "one free redo" would also make the first one free in duels; the engine follows the official rule |
| Active player leaves | Fixed 2026-12-09: their turn goes on to its end without them. Their permanents, spells and abilities leave with them; everyone else's spells and abilities stay on the stack and resolve. Whenever the active player would get priority, the next player in turn order does; nobody draws, attacks or discards to hand size for them; "at the beginning of the end step" abilities of the others still trigger; then the next player's turn begins | Rule 800.4 is more nuanced |
| Elimination mid-round | Fixed 2026-12-09: priority continues from where it was. If the player who left had priority, the next player in turn order gets it (rule 800.4a); passes already made by players still in the game still count, so the spell resolves once everyone left has passed in succession (rule 117.4) | Priority continues from where it was |
| Mana | Mana abilities need priority or a pending cost decision. {X}, hybrid and Phyrexian costs are supported (verified 2026-12-07) | All supported |
| Order of simultaneous triggers | Fixed 2026-11-03: you click your triggers in the order they should resolve | The controller chooses the order (rule 603.3b) |
| "One or more" batches | Fixed 2026-12-08: once per simultaneous event (rule 603.2c). Each step of a resolving spell or ability, each round of state-based actions, each turn step and each combat damage step is its own event, so Quintorius, History Chaser's +1 (discard a land, then mill one) triggers The Gitrog Monster twice. Two approximations remain: costs paid and the spell cast in one action are one event, and two instructions of the same kind in a row ("create a token, then create a token") count as one | One batch per simultaneous event |
| Leaves-the-battlefield look-back | Fixed 2026-12-08: a permanent sees a death or a departure only if it left in that same event or later (Cauldron of Essence destroyed by Subterranean Tremors doesn't see the creatures its damage kills afterward). Permanents entering at the same time also see each other enter (rule 603.6a) | Only things that left at the same time (rule 603.10a) |
| Beatrix, Loyal General | Fixed 2026-12-07: you choose any number of your Equipment to attach (none skips it) | Any subset |
| Layers | Type/color and base P/T setters use timestamps; counters and P/T modifiers apply after base setters. Partly fixed 2026-12-09: abilities gained and lost (layer 6) apply in timestamp order too (see "Losing keywords" and "Loses all abilities"). Fixed 2026-12-10: abilities a permanent gets from becoming a creature ("a 2/3 Bird creature with flying", Restless Spire's first strike, Great Hall's trigger) have that effect's timestamp (rule 613.7a), so only a newer "loses all abilities" or "loses flying" removes them; a card gets a new timestamp in every zone it enters (rule 613.7d), so Anger's haste from the graveyard dates from when it got there. Fixed 2026-12-10 too: "becomes a creature" effects (BecomeCreature, Fractalize, Puppet Crafting) apply their types, colors and base power and toughness in timestamp order with the static effects that set them (Darksteel Mutation, Eye of Nidhogg, Wrecking Ball Arm, Aettir and Priwen), so the newer one wins in each layer. Fixed 2026-12-10 too: crewing and subtypes added "in addition to its other types" (Phantom Train, Jenova, Xu-Ifit, amass) have their effect's timestamp; and dependency order (rule 613.8) where the cards here have it: in layer 4, card types apply before subtypes, so "is a Dragon" works on a Vehicle that became a creature later; Ragost's "artifacts you control are Foods" applies after the effects that make something an artifact (Darksteel Mutation); "loses all abilities" removes a permanent's own static abilities before they'd apply. An object keeps only the subtypes of the card types it still has (rule 205.3d): a Vehicle under Darksteel Mutation stays a Vehicle. Verified 2026-12-17 (rules simplifications, part 73): every pair of effects in the same layer that the cards here can form was checked; each is in timestamp or dependency order, and effects that started in an earlier layer keep applying after their ability is lost (rule 613.6). See "2026-12-17: Layer dependencies". There's still no general dependency algorithm: card validation rejects a static ability, emblem or defined power/toughness that reads power, toughness or abilities (the dependencies it can't order), so a new card can't bring one in unnoticed | Full dependency and layer/timestamp order, including ability removal (rule 613) |
| Sacrifice the greatest power (Crackling Doom) | Fixed 2026-12-07: on a tie the player chooses among the tied creatures | The player chooses among the tied creatures |
| Path to Exile | Fixed (verified 2026-12-07): the exiled creature's controller may search, or take nothing | Searching is optional ("may") |
| Explorer's Scope | Fixed 2026-11-04: you may put the land onto the battlefield; it stays on top if you don't | Optional ("you may") |
| Armory Automaton | Fixed 2026-11-04: any number of Equipment, anyone's. Fixed 2026-12-15: they're targets (`anyNumberOfTargets`), chosen as the trigger goes on the stack, and you may still decline as it resolves | Any number of target Equipment, other players' too |
| "Any number of target" chosen as it resolves (Depthshaker Titan, Deepglow Skate, Guardian of Faith, Perpetual Timepiece) | Fixed 2026-12-15: targets (`anyNumberOfTargets`), chosen as the ability goes on the stack, so hexproof, ward and "becomes the target" apply and a target that's gone is skipped. Deepglow Skate doubles every kind of counter on each target, anyone's (the engine used to choose, as for Proliferate) | Targets (rule 115.1) |
| Targets under a cap, chosen as it resolves (Phoenix, Warden of Fire's chapter III, Scout for Survivors: total mana value; Loamcrafter Faun, Seasoned Cryomancer: "up to that many" in a reflexive trigger) | Fixed 2026-12-15: targets, chosen as the spell is cast or the ability goes on the stack. A group's `groupManaValueAtMost` caps its targets' total mana value; a reflexive trigger's `repeatSlots` gives it that many "up to one" targets, fixed as it's created, and none means it doesn't trigger. A follow-up on a target that's gone (a stun counter) isn't put on another | Targets, chosen as the ability goes on the stack |
| "As this land enters, you may pay 2 life / reveal / behold" when a spell or ability puts the land onto the battlefield (shock lands, snarls, the reveal lands, Theorist's Sanctum) | Fixed 2026-12-15: asked then, by the player it enters under (`chooseOption` with `landEntry`, the action applied again with the answer). Not asked when it can't pay or reveal, or when it enters tapped or untapped anyway. It used to reveal whenever it could, and shock lands always entered tapped | The player chooses as it enters (rule 614.12) |
| Sphinx's Approach | Fixed 2026-12-15: you choose to exile this spell and exactly four cards named Sphinx's Approach (which four, with more), or none; only then you search | "You may exile ... If you do, search" |
| "Must be blocked if able" (Magitek Scythe, The Masamune) | Fixed 2026-12-15: the blocks must meet as many of these requirements as any legal declaration could, so a creature blocking another attacker may have to block this one instead (the engine works out the most with a matching over the possible blockers, `requiredBlocks`). It used to ask only that enough creatures left over didn't block it | Maximize the requirements obeyed without breaking a restriction (rule 509.1c) |
| "When you cycle this card" (Shark Typhoon) | Fixed 2026-12-15: its own triggered ability, put on the stack above the cycling ability, so it resolves before the draw and even if the cycling ability is countered; X is the X paid for cycling. It used to resolve together with the draw | A triggered ability that triggers on cycling (rule 702.29d) |
| Who separates Fact or Fiction's cards (multiplayer) | Fixed 2026-12-16: with more than one opponent, the spell's controller chooses which opponent separates the revealed cards (a `chooseOpponent` step, purpose `separate`); the computer picks the next opponent in turn order. It used to be the next opponent in turn order, with no choice | "An opponent separates those cards into two piles": the spell's controller chooses the opponent as it resolves |
| Inspirit, Flagship Vessel's "your choice of a +1/+1 counter or two charge counters" | Fixed 2026-12-16: the trigger goes on the stack with only its target; as it resolves, its controller chooses the counters (AddCounters `orCounters`, a `chooseOption` with `forResolution: 'counterChoice'`). It used to be a mode chosen as the trigger went on the stack | The choice is made as the ability resolves (rule 608.2d) |
| The Gingerbrute token's mana cost | Fixed 2026-12-16: "This token's mana cost is {1}": the token has that mana cost (mana value 1). Card validation now allows a token's mana cost, and a card-data test checks each token's against its Oracle text. It used to have none (mana value 0) | The effect that creates a token can give it a mana cost (rule 111.3) |
| "Reveal the top N cards of your library" (Satyr Wayfinder, Atraxa, Grand Unifier) | Fixed 2026-12-16: the cards are revealed (LookAtTopPutMatching `revealTop`): a reveal event for each, and every player sees them while their controller chooses (the choice's `revealed`). They used to be looked at by their controller only | Revealed cards are shown to all players (rule 701.16a) |
| "Play with the top card of your library revealed" (Oracle of Mul Daya) | Fixed 2026-12-16: every player sees its controller's library top (`revealLibraryTop`; the view's `revealedTop`, face up on the library pile). It used to be seen by its controller only | The top card is revealed to all players for as long as the ability applies |
| "Look at the top N cards... you may reveal a land card from among them and put it into your hand" (Ashe, Commune with Beavers, Follow the Lumarets, Paradox Surveyor, Pulsar Squadron Ace, Quandrix Apprentice, Catch a Fish, Zimone's Experiment) | Fixed 2026-12-16: the cards taken are revealed to every player as they're taken (LookAtTopPutMatching `revealTaken`, the lookTop choice's `revealTaken`); the others stay seen by their controller only. A card-data test checks every look-at card's reveal flags against its Oracle text. They used to go to hand unrevealed | The revealed card is shown to all players (rule 701.16a) |
| "Search your library for a card, reveal it" (Land Tax, Cultivate, Ranger-Captain of Eos, Loyal Tutor, Dina's Guidance, World Map and the other searches that say so; landcycling) | Fixed 2026-12-16: the cards found are revealed to every player (`revealFound` on SearchLibraryToHand, ToBattlefield and ToTop; landcycling always), and like any card revealed on its way into a hand they stay known there, even when the reveal came earlier in the same resolution (Satyr Wayfinder, Fact or Fiction: `Resolving.revealed`). A card-data test checks every search's `revealFound` against its Oracle text. They used to be found unrevealed | The found card is shown to all players (rule 701.16a; typecycling, rule 702.29e) |
| Paying {W/P}, {U/P}, {R/P} and {G/P} with life (Tezzeret's Gambit, Phyrexian Metamorph, Tekuthal, Inquiry Dominus) | Fixed 2026-12-16: the player may pay 2 life for any of these symbols even with the mana there (CastSpell and ActivateAbility `lifeForPhyrexian`, one legal way per count, only with the life to pay), as {B/P} already could (`lifeForB`). Without a choice, life pays only for what the mana can't cover. It used to pay life only where the mana fell short | Each Phyrexian symbol is paid with one mana of its color or 2 life, the player's choice (rule 107.4f) |
| Dredge (Dakmor Salvage) | Fixed 2026-12-16: offered before each card the player would draw, from spells and abilities as well as the draw step (`DredgeQuestion`: a `chooseCards` choice, purpose `dredge`, then the action is applied again with the answer), one draw at a time, only with at least N cards in the library. It used to be offered for the draw step's draw only | "If you would draw a card, you may mill N cards instead" applies to any draw (rule 702.52a, b) |
| Soul of Windgrace's "put a land card from a graveyard onto the battlefield" | Fixed 2026-12-16: its enter and attack triggers target nothing; as one resolves, its controller chooses a land card from any graveyard, or none (ReturnToBattlefield `chooseOnResolution`, `fromAnyGraveyard`). It used to target the card when the trigger went on the stack | Not targeted: the card is chosen on resolution (rule 115.1, 608.2c) |
| The Mycosynth Gardens' "target nontoken artifact you control with mana value X" | Fixed 2026-12-16: only an artifact with mana value X can be targeted, X being chosen first (the target filter's `manaValueIsX`; the legal actions list targets for each X, and activation checks them with X). It used to accept any nontoken artifact you control and check the mana value only as the ability resolved | X is announced before targets are chosen, and a target must meet its requirements then and on resolution (rules 601.2b-c, 602.2b, 608.2b) |
| Depthshaker Titan's "each artifact creature you control has melee" | Fixed 2026-12-17: melee is a keyword (`Melee`). Titan gives it to each artifact creature you control (itself included) as a layer 6 ability, so the creatures show it, a creature that loses all its abilities afterwards loses it, and each instance is the creature's own trigger (two Titans, two triggers; `Characteristics.melee` counts them). Tifa, Martial Artist has the keyword too. Before, Titan had one attack trigger of its own for any artifact creature you control | The creatures have the melee keyword, a triggered ability of each creature (rules 702.121a, 613.1f) |
| Conspiracy Theorist's "exile one of them" | Fixed 2026-12-17: only nonland discards trigger it, and as it resolves (if you take the "may") you choose which of the discarded nonland cards still in your graveyard to exile, to cast this turn (an `exileFromGraveyard` choice with `exileToPlayThisTurn`; with one card there's nothing to choose). Before, it took the first card of the batch, and a discard trigger's card filter was ignored, so a land discarded alone triggered it too | You choose one of the nonland cards you discarded, as the ability resolves |
| Braids, Arisen Nightmare's sacrifice | Fixed 2026-12-17: you may sacrifice an artifact, creature, enchantment, land or planeswalker, and an opponent may answer with any permanent that shares a card type with it. Before, planeswalkers were left out | "an artifact, creature, enchantment, land, or planeswalker"; each opponent may sacrifice any permanent that shares a card type with it |
| Discard triggers with a card filter (Conspiracy Theorist, Titanbones) | Fixed 2026-12-17: "whenever you discard one or more nonland cards" and "when you discard this card" look at the discarded card. Before, the filter was ignored: Conspiracy Theorist triggered on lands, and Titanbones in your graveyard gained you 3 life whenever you discarded any card | A trigger condition names the cards it watches (rule 603.2) |
| Losing keywords | Fixed 2026-12-09: "loses flying" (Colossus Hammer) and grants apply in timestamp order, so a flying effect that starts later (Academic Ascent) still gives flying. Until-end-of-turn effects, emblems and keyword counters have timestamps; a keyword counter's is when that kind was last put on (proliferating restamps it, rule 613.7c). Turning face up or down and transforming give a permanent a new timestamp (rules 613.7f-g) | Layer 6 timestamp order (rule 613) |
| Proliferate | Fixed 2026-12-07 for permanents, and 2026-12-11 for players: you choose any number of permanents and players with counters (poison is the only kind players get here), yourself included, and each gets another counter of each kind it has. The computer adds to opponents' poison, never its own | You choose any permanents and players (rule 701.27) |
| Counter kinds | Verified 2026-12-07: +1/+1, -1/-1, shield, stun, flying, indestructible, page, soul, lore, charge, vow, cell, finality, story, point, blight, hatchling, loyalty, time, study and growth | Many more kinds (rule 122) |
| "Move a counter" (Rikku, Nesting Grounds) | Fixed 2026-12-07: with several kinds on the permanent, the player chooses which (a `counterKind` option) | The player chooses |
| "Remove a counter" costs (O'aka, Scholar) | Fixed 2026-12-07 for "remove a counter": each kind is its own activation option (ActivateAbility `counterKind`). Fixed 2026-12-11 for "remove X counters" (Moxite Refinery) and "remove counters from among" your permanents (Tekuthal): you choose which counters (ActivateAbility `counterRemovals`; the legal action lists every counter there in `counterPool`, and the browser asks one kind at a time). An action without the field takes the least useful kinds first, which is what the computer does | The player chooses |
| Rikku's Steal | Fixed 2026-12-07: any creature an opponent controls can be the first target (with no counters, nothing moves) | Any creature an opponent controls is a legal target |
| Scholar of New Horizons | Fixed 2026-12-07: the Plains goes to your hand, then (if an opponent controls more lands) you may put it onto the battlefield tapped | Optional ("you may") |
| Yuna, Grand Summoner's mana | Fixed 2026-12-07: casting the next creature spell this turn triggers (on the stack above the spell); two activations make one trigger for the total | A delayed triggered ability |
| Demolition Field | Fixed (verified 2026-12-07): each search is a choice that may take nothing | Each search is optional ("may") |
| Computer players' mana with paid mana abilities | Fixed 2026-12-14 (part 53): their planner chains any number of them in any order (Island → Signet → Signet → Signet), each one's cost paid from plain taps or earlier mana; it tries each board state once, so a hopeless cost gives up quickly. It still prefers plain taps when they can pay (players choose their own mana: there is no auto-pay) | Any combination |
| Which mana pays a cost | Fixed 2026-12-15 (part 54): the player chooses. Any action that pays mana can carry `keepMana`, the floating mana to keep; the rest pays (when nothing is kept, colorless first, then W, U, B, R, G). The board's payment bar shows the floating mana as chips: click one to keep it. A paid mana ability (Signet, filter land) asks which mana pays its cost when there's a choice. The computer chooses too, for its paid mana abilities. The terminal client still pays the default way | The player chooses which mana to spend (rule 601.2h) |
| Partner with (Alphinaud, Alisaie) | Fixed 2026-12-07: the trigger targets a player, who searches their own library and may take the partner | Any target player may |
| Cut a Deal | Fixed 2026-12-07: you draw one card for each opponent who actually drew | One for each opponent who actually drew |
| Yuna's Whistle | Fixed 2026-12-07: a reflexive trigger once a creature card is revealed chooses the creature (none revealed: no trigger) | It's chosen when the card is revealed (a reflexive trigger) |
| Explore | Fixed 2026-12-07: you may put the revealed nonland card into your graveyard, or leave it on top | The player may put it into the graveyard |
| Reflexive "when you do" triggers (Auron) | Fixed 2026-12-07: once the counter is put, a reflexive trigger targets the creature (with less power than Auron has then) | Chosen when the reflexive trigger happens |
| Summon: Valefor | Fixed 2026-12-07: on a tie each opponent chooses which of their creatures returns | Each opponent chooses |
| Lifestream's Blessing | Fixed 2026-12-07: X is recorded as the spell is cast (`greatestPowerAsCast`) | As it was cast |
| Foretell and the AI | Fixed 2026-12-14 (part 50): with nothing better to do in its second main phase, the computer pays {2} and foretells its most expensive foretell card (tapping for it first), then casts it from exile on a later turn | The AI could foretell to save mana later |
| Tataru Taru | Fixed 2026-12-07: the target opponent chooses whether to draw (a `mayDraw` choice) | They may choose not to |
| "Enters from your graveyard" (Flayer of the Hatebound) | Fixed 2026-12-09: only creatures put onto the battlefield from your own graveyard (`fromYourGraveyard`); one cast from it (Timeline Culler's warp) or taken from an opponent's graveyard (Reanimate) doesn't count. Celes's "entered from a graveyard or was cast from a graveyard" still counts both | Only creatures put onto the battlefield from it |
| Planeswalkers | Fixed: planeswalkers are a card type with loyalty abilities, can be attacked and targeted | Rule 306 |
| Copy tokens | Verified 2026-12-09: a token copy takes the copiable values (rule 707.2): a copy of an Altered Ego that's copying Solemn Simulacrum is a Solemn Simulacrum (without the counters, and its "when this enters" triggers); a copy of a face-down creature is a nameless 2/2 with no abilities | Also copy other copy effects and face-down status (rule 707) |
| Library search | Fixed 2026-10-30: the player chooses which matching card | The player chooses which matching card |
| "Search for up to N cards" | Fixed 2026-10-30: the player may take fewer, or none | The player may take fewer |
| Choices in "each player" effects | Fixed 2026-12-09: players still choose one at a time in turn order from the active player, seeing the earlier choices (rule 101.4b), but now nothing happens until the last of them has chosen; then it's all done at once, as one event (rule 101.4). Cards chosen from a hand stay there, hidden from the others, until then (rule 101.4a). This covers each player discarding, sacrificing, keeping some and sacrificing the rest, putting a card from their hand onto the battlefield, and "destroy one of each player's" chosen by the caster (Deadly Brew, Pox Plague, Tragic Arrogance, Ultimate Magic: Meteor). Still approximate: a few other "each player" choices (a tie for "greatest power", each player returning a card from a graveyard) still happen as each player chooses | Simultaneous, in APNAP order (rule 101.4) |
| {X} costs | Fixed 2026-12-08: any X the caster's mana could pay. The legal list holds X = 0-12 and the largest X, which carries `xMax`; the browser offers every X in between ("X = 13 to N…"). Sacrifice X, loyalty X and "remove X counters" go up to what's there. The computer and the terminal client choose among the listed values | Any X |
| Ward | Fixed 2026-12-08: each instance of ward is its own triggered ability (`CounterUnlessPaysWard`, made by the engine) when the permanent becomes the target of an opponent's spell or ability, triggered abilities included. It counters that spell or ability unless its controller pays: mana (they may tap mana while asked), life (Raubahn's life equal to its power; with too little life it's countered), or a card at random (Alpharael; with an empty hand it's countered). Sunset Saboteur's "Ward—Discard a card" lets the player choose the card. A spell that can't be countered isn't asked. Harmonic Prodigy makes a Wizard's ward trigger an additional time. Still approximate: a spell copy given new targets doesn't trigger ward | A triggered ability that counters the spell or ability unless its controller pays (rule 702.21) |
| Devour and "you may have it enter as a copy" put onto the battlefield without being cast (Mycoloth, Ribtruss Roaster, Famished Worldsire; Cursed Mirror, Altered Ego, Phyrexian Metamorph) | Fixed 2026-12-09: also when the card is put onto the battlefield while a spell or ability resolves (Reanimate, a token copy). Its controller chooses what it copies, or what it devours, before that spell or ability goes on, and nothing sees it enter until the choice is made: a 0/0 Altered Ego isn't put into the graveyard first, and a copy's own "when this enters" triggers. Reanimate's life loss uses the card's own mana value from the graveyard. A copy's own devour, Sin's "as it enters" and "enters with N counters" apply too, cast or not (2026-12-09, part 26): Altered Ego copying Mycoloth devours (and may devour the Mycoloth it copied; it stays a copy), and one copying Rampant Rejuvenator gets its two counters. Fixed 2026-12-11 (part 43): the copied card's other entering rules apply to the copy too, cast or not: enters tapped (Tonberry), enters prepared (with the copied card's spell), a Saga's lore counter (chapter I triggers), a planeswalker's loyalty, and the counters that depend on how it was cast, with X, the mana and colors spent and the kicks of the spell that became it (rule 107.3m: Altered Ego cast with X = 2 copying Goldvein Hydra gets four counters) or 0 when it wasn't cast (Slumbering Trudge's three stun counters). Still approximate: a copy of a card with its own "enter as a copy" ability (Phyrexian Metamorph copying a Cursed Mirror that isn't copying anything) doesn't get to copy again; and a held permanent that entered together with others (one effect returning several) counts as entering a moment after them, so a "one or more" ability can trigger for it separately | They apply however it enters (rule 614.1c); a copy's own "as this enters" abilities apply too (rule 707.5) |
| Convoke | Fixed 2026-12-10: the player chooses the creatures (any untapped ones, mana creatures too) and, when there's more than one way, what each pays for: one mana of one of its colors, or {1} ("what do the convoking creatures pay for?" in the browser, `convokePays` in the action). Computer players and the terminal client let the engine assign them (colored symbols first, in a way the pool can finish) | The player assigns each creature (rule 702.51) |
| Connive with several creatures (Lethal Scheme) | Fixed 2026-12-09: each creature that convoked it connives in turn: you choose which goes next, it draws a card and discards a card, and a nonland discard puts a +1/+1 counter on that creature only; one that has left the battlefield (Lethal Scheme destroyed it) still connives, its controller drawing and discarding with no counter. Lethal Scheme also targets a creature or planeswalker now, as printed | Each creature connives in turn (rule 701.50) |
| "Any number of target" permanents (Clever Concealment) | Fixed 2026-12-07: any number (`anyNumberOfTargets`) | Any number |
| Phased-out permanents | Fixed 2026-12-10: a permanent that phases out is removed from combat at once (an attacker it was blocked by or blocking stays blocked; an attacked planeswalker that phases out leaves its attackers attacking nothing, rule 506.4c). Auras and Equipment attached to it phase out indirectly and phase in only with it, whoever controls them; one that would phase out directly and indirectly at once (chosen along with its creature) phases out indirectly. "For as long as you control [it]" effects end when it phases out and don't come back (Yuffie's control, Thancred's indestructible). The board shows phased-out permanents in a "Phased out" pile beside the battlefield (a display choice). Still simplified: an Aura or Equipment that phased out directly phases in attached to the same card even if that card left and came back as a new object (rule 702.26i says unattached) | Rule 702.26 |
| Blitz and unearth "at the beginning of the next end step" | Fixed 2026-12-07: a delayed trigger on the stack (`EndStepLeave`), also for warp and other "exile, return or sacrifice it at the next end step"; it does nothing to a new object | A delayed triggered ability |
| Exiled cards returned "at the beginning of the next end step" (Ennis, Conciliator's Duelist, Parting Gust, Salvation Swan) | Not yet: the card returns as the end step begins, without using the stack, so no one can respond; a counter it returns "with" (Parting Gust's +1/+1, Salvation Swan's flying counter; BLB8a, 2026-12-23) is put on just after it enters rather than as it enters | A delayed triggered ability that uses the stack (rule 603.7); the permanent enters with the counter (rule 122.6) |
| Myriad (Blade of Selves) | Fixed 2026-12-09: myriad is a keyword. Blade of Selves gives it to the equipped creature, and Muddle's copy has it; each instance triggers separately. For each opponent other than the defending player, in turn order, you choose: no token, a token attacking that player, or one attacking a planeswalker they control. The tokens are created together, and "exile the tokens at end of combat" is a delayed trigger that uses the stack. Fixed 2026-12-10: if the creature has left the battlefield before the trigger resolves, the tokens are still made, copying it as it last existed there (rule 608.2h) | The equipped creature has myriad; a "you may" for each opponent; "exile the tokens at end of combat" is a delayed triggered ability (rule 702.116) |
| Decayed's "sacrifice it at end of combat" | Fixed 2026-12-09: decayed's "when this creature attacks" is a trigger that uses the stack, and it creates a delayed trigger that sacrifices the creature (if it's still the same object) at end of combat, also on the stack. Kavaron Harrier's "sacrifice that token at end of combat" is a delayed trigger too | A delayed triggered ability (rule 702.147a) |
| Rebound | Fixed 2026-12-07: an upkeep trigger; the card can be cast free only as it resolves (`ReboundCast`) | Only while the upkeep trigger resolves (rule 702.88) |
| "You may cast target card from your graveyard" (Torrential Gearhulk, Emet-Selch, Seifer) | Fixed 2026-12-07: right away, ignoring timing; the controller gets priority first (even on another player's turn), and doing anything else ends the chance | Cast while the ability resolves, ignoring timing (rule 608.2g) |
| "You may cast that card without paying its mana cost" from exile (Strago and Relm, Kefka, Fight Rigging, Clive's Hideaway) | Fixed 2026-12-07: right away, ignoring timing, with the controller acting first; a land found by Fight Rigging or Clive's Hideaway may be played outside a main phase if a land play is left | Cast while the ability resolves (rule 608.2g) |
| Summon: Esper Valigarmanda's chapter I | Fixed 2026-12-07: the Saga's controller chooses the card from each graveyard that has more than one | The Saga's controller chooses |
| Espers to Magicite's "choose up to one target creature card exiled this way" | Fixed 2026-12-10: the reflexive trigger targets up to one creature card exiled this way as it's put on the stack; if that card has left exile by the time it resolves, there's no token | A reflexive triggered ability with a target (rule 603.12) |
| Good King Mog XII's "a copy of a non-Saga token you control" | Fixed 2026-12-07: chosen as the trigger resolves, without targeting | Chosen as the ability resolves, without targeting |
| Station mana abilities (Uthros, Evendo, The Eternity Elevator's 20+) and Gene Pollinator | Fixed 2026-12-08: mana abilities (`manaAbility.paid` with `paidStationLevel` and `paidTimes`; Gene Pollinator's `tapAnother`). An ability that would add no mana (Uthros with no artifacts) isn't offered | Mana abilities: no stack, usable while paying a cost (rule 605) |
| Requiem Monolith's granted ability | Fixed 2026-12-08: a triggered ability granted until end of turn (`GrantTrigger`, `DealtDamage`) that uses the stack, under the creature's controller; it triggers on any damage, lethal damage too, and combat damage dealt at once triggers it once for the total | A triggered ability that uses the stack |
| Printed "is dealt damage" and "deals damage" triggers in combat (Hexhaven Invigorator, Pain for All, Sleep Magic, Cryoshatter, Cecil) | Fixed 2026-12-08: combat damage dealt at once is one event, so a creature blocked by (or blocking) several triggers once for the total, and Cecil trampling over a blocker triggers once; first-strike and regular damage are two events | Combat damage is dealt simultaneously, as one event (rules 510.2, 603.2c) |
| Weftwalking | Fixed 2026-12-07: the first spell may be cast free or for its mana cost (two cast options) | The player may choose to pay instead (rule 118.9) |
| Moonlit Meditation | Fixed 2026-12-08: the first time you would create tokens each turn, you're asked: copies of the enchanted permanent, or the tokens as usual (with two such Auras, which one applies). The question comes before the action that creates them, which is then applied again with the answer; if a player leaves while it's open, the game goes back to before that action | "You may": the player chooses |
| Steelswarm Operator's {U}{U} | Fixed 2026-12-08: a mana ability (no stack, usable while paying a cost) | A mana ability (rule 605) |
| Activated abilities that add mana: Ferrous Lake, Troyan, Brass Infiniscope, Elementalist's Palette's {C} | Fixed 2026-12-08: mana abilities (`manaAbility.paid`; Palette's (`paidTimes`) is offered only with charge counters, Infiniscope's delayed draw is made with the mana) | Mana abilities (rule 605) |
| Three Tree City's "{2}, {T}: Choose a color. Add an amount of mana of that color equal to the number of creatures you control of the chosen type" with none of that type | Not offered then, since it would add no mana (the same as Uthros with no artifacts, `paidTimes`) | It can still be activated: pay {2} and tap it for no mana (nothing in the game cares yet) |
| Warren Warleader's Rabbit "that's tapped and attacking" | Its controller chooses which opponent it attacks (every opponent is a defending player, rules 508.4 and 802.2); a planeswalker or battle isn't offered | The controller may choose an opponent, a planeswalker an opponent controls, or a battle an opponent protects (rule 508.4) |
| Colorstorm Stallion, Leitmotif Composer, Scouring Swarm: "create a token that's a copy of it" | Made only while the creature is still on the battlefield as the ability resolves | Made from its last known information if it has left (rule 608.2h), as offspring (BLB2) and myriad already do |
| A copy of a spell that targets a permanent (ward, valiant) | The permanent doesn't "become the target" of the copy: ward and valiant trigger only on spells cast and abilities activated or triggered | A copy's targets make each object it targets become the target of a spell (rules 115.1, 707.10), so ward and valiant trigger on it |
| "You control enchanted creature" (Kitnap, Tractor Beam) | Control changes when the Aura is attached and changes back when the Aura leaves, phases out or is no longer attached; it moves to a new controller of the Aura. If another control effect takes the creature meanwhile and then ends, the creature goes back to whoever controlled it before that effect | A layer-2 continuous effect (rule 613.1b): among the control effects that still apply, the one with the latest timestamp wins (rule 613.7) |
| Wildfire Howl with its gift promised: "1 damage to any target and 2 damage to each creature" | Dealt as two instructions in a row, the 1 damage first: a creature it targets is dealt damage twice, so a "whenever it's dealt damage" ability can trigger twice | One instruction: all of that damage is dealt at the same time, as one event |
| The Dominion Bracelet | Fixed 2026-12-10: the equipped creature has the ability; its controller activates it, the cost exiles the Bracelet (whoever controls it), and "this creature's power" is the creature's. A computer player that controls your turn decides in its own interest: it plays no land and casts no permanent spell for you, uses your spells and abilities only where that helps it (your removal on your own creatures), attacks its other opponents with everything (never itself), declines your "you may" abilities, and has you discard, sacrifice or lose your best cards and get your worst. Still simplified: for the less common choices (colors, modes, the order of cards, combat damage among blockers), it chooses as you would | The equipped creature has the ability; the controller makes decisions in their own interest (rule 722) |
| Blue Mage's Cane's copy | Fixed 2026-12-07: cast right away as the trigger resolves, as a copy (the card stays in exile); the exiled card stands in for the copy object | A copy is cast while the ability resolves (rules 707.12, 608.2g) |
| Sin's "as it enters, remove all counters" | Fixed 2026-12-09: also when Sin is put onto the battlefield while a spell or ability resolves (Reanimate, a token copy): its controller chooses before that spell or ability goes on, and Sin gets twice that many +1/+1 counters. Nothing sees Sin enter until the choice is made, so "whenever a creature enters" abilities see it with its counters (2026-12-09, part 25) | Also when it enters another way (rule 614.1c) |
| "Loses all abilities" (Observed Stasis) | Fixed 2026-12-09: it also removes abilities other permanents and effects gave it before then: keywords (Hofri's trample and haste), Fallen Ideal's activated ability, granted mana abilities, "until end of turn" triggers and the "Way of the ..." planeswalker abilities. Newer ones still apply. For Observed Stasis, Infinite Coursework, Darksteel Mutation (which keeps its own indestructible), Flourishing Grapple and Xu-Ifit's Skeletons | Also removes abilities granted earlier by timestamp (rule 613.1f) |
| Kefka's life loss | Fixed 2026-12-07: owed as each spell is cast, lost once you're done casting (your next other action, such as passing) | After all the spells are cast |
| Dig Through Time | Fixed 2026-12-07: you put the rest on the bottom one at a time, in the order you choose | Any order |
| "Put the rest on the bottom of your library in any order" (Flow State and other look-at-the-top cards) | Fixed 2026-12-07 for every built card that says "any order" (Dig Through Time, Stock Up, Flow State, Experimental Augury, Commune with Beavers, Quandrix Apprentice, Proteus Staff): a `bottomOrder` choice, one card at a time. Cards that say "random order" stay random | The player chooses the order |
| Emet-Selch's "once each turn" | Fixed 2026-12-07: used up only when a spell is cast this way (`oncePerTurnWhenCast`); declining keeps it for a later trigger | Counts whenever you cast a spell this way |
| Multikicker | Fixed 2026-12-07: offered as many times as your mana could pay (12 for a multikicker with no mana cost) | Any number of times |
| Escalate | Fixed 2026-12-08: the player chooses any untapped creatures they control (summoning-sick and mana creatures too); the legal action lists them in `tapCreaturesPool`, and the browser asks "tap which creature to escalate?". The terminal client uses the listed default | The player chooses which creatures |
| Blade Beam (Cloud's Limit Break) | Verified 2026-12-07: four slots, each with a different controller, cover every possible choice (at most four players) | Any number, each with a different controller |
| Intervening "if" on step and other early-matched triggers (Land Tax, echo, Sothera, Intermediate Chirography) | Fixed 2026-12-19 (user report): conditions about the game ("if an opponent controls more lands than you", echo still due, class level, "if a player controls no creatures", "if a modified creature died this turn", "if it was cast", "during your turn" and others) are checked for every kind of trigger (`conditionsHold` in `triggers.ts`). Step triggers and several events returned before those checks, so Land Tax searched at every upkeep, paid echo asked again each upkeep, Sothera sacrificed itself with creatures on every side, and Intermediate Chirography's level 2 and 3 abilities worked at level 1 | The condition is checked when the ability would trigger (rule 603.4) |
| Intervening "if" checked again on resolution | Not yet: the condition is checked only when the ability triggers. If it stops being true before the ability resolves (an opponent's extra land destroyed in response to Land Tax's trigger), the ability still resolves. The same goes for threshold triggers (Tidecaller Mentor, Persistent Marshstalker; BLB7, 2026-12-23) and Bandit's Talent's level 2 ("if that player has one or fewer cards in hand"; BLB8c, 2026-12-23) | Checked again on resolution; if false, the ability does nothing (rule 603.4) |
| Eluge, the Shoreless Sea's "costs {U} (or {1}) less" (2026-12-23) | Each reduction takes off one {U} symbol of the spell's cost, or {1} of generic mana once no {U} symbol is left; a hybrid ({U/R}) or Phyrexian ({U/P}) symbol isn't reduced | The {U} reduction can also apply to a hybrid or Phyrexian symbol that {U} could pay |

## 2026-10-23: Floating mana with delayed cast triggers

Path of Ancestry mana carries a per-unit scry rider through pool payment.
Mana clears at step boundaries, and spending a unit consumes its rider even
when no scry is earned. Creature types are checked after casting, using the
current visible commander and the spell on the stack.

The existing automatic payment system still selects mana types. Within the
same type, scry-bearing mana is spent first, including on noncreature spells
and activated abilities. Since 2026-12-15 the player chooses which kinds of
floating mana pay (`keepMana`, part 54); choosing between two units of the
same kind (scry-bearing or not) is still not a separate control.

## Monarch and exile-cost identity (2026-10-23)

The monarch is a player designation, not a card instance. Rule-trigger stack
items carry a captured specification and an explicit monarch rule tag, with
`@monarch` as a serialization key only. Jailer return tracking belongs to the
exiled object and ends on a future opponent monarch transition. Coin of Fate
tracks both card ID and object identity for cards exiled as costs, preventing
an object that left and reentered exile from being returned by the old ability.

## Linked returns and attachment restrictions (2026-10-23)

ReturnToBattlefield can reference an earlier chosen target with
`attachToReturnedTarget`. The resolution records returned object identities,
so only a creature returned by this resolution can receive those attachments.
Aura `enchant` filters govern attachment, without targeting. Illegal Auras stay
in the graveyard; Equipment still returns unattached. All effects finish before
state-based actions check the returned permanents. Cast spells record chosen
card zone-change identities; omitted optional targets do not count as legal
targets when deciding whether a targeted spell fails to resolve.

## Crew and reflexive triggers (2026-10-23)

Crew is an activated cost paid by tapping other creatures; current signed power
is checked and summoning sickness does not prevent paying that cost. The
resolved animation changes effective battlefield types until cleanup, while
preserving printed rules identity. A departure records last battlefield types
for death triggers. Falcon's sacrifice queues a captured reflexive trigger; its
targets are chosen after the sacrifice and it can be countered independently.

## Physical printings and public commander identity (2026-10-23)

Deck printing assignments are parallel to deck card IDs and shuffled together.
They are presentation metadata on each card instance, retained through zone
changes, and never change rules identity or legality. Alternate commander
selection swaps the associated printing as well as the ID. Artwork lookup uses
set/collector number when provided; a missing exact print falls back to a drawn
card rather than silently showing another printing. Hidden-card flights do not
include printing metadata. Public commander IDs/names are available separately
from hidden card views for damage history, without revealing library positions.

## Opening-hand resource plans (2026-10-24)

Opening keep/bottom decisions are shared by basic and random opponents. The
policy scores possible London keep subsets, favoring three lands and early
mana access. Two-land exceptions need a cheap curve or a castable ramp plan.
The mana planner evaluates colors and conditional sources on a hypothetical
untapped board. Land searches use unordered remaining deck composition; draw
positions and opposing hidden cards are excluded. This estimates availability
and does not simulate every intervening turn. Requirements soften for small
hands, with legal engine mulligan limits controlling the final fallback.
Normal in-game discard choices continue using their separate evaluator.

## Tifa and combat-event identity (2026-10-24)

Melee (a keyword since 2026-12-17, rules simplifications part 72: each instance
is the creature's own trigger) counts opponents recorded at attack declaration for the current combat,
including attackers/opponents that later leave. Entering attacking does not add
a declared opponent. A source-object check prevents an old melee trigger from
boosting a returned Tifa. One-or-more combat-damage triggers group by damaged
player within a damage step. Damage events snapshot source power, toughness,
types, counters and controller before simultaneous assignments are applied.
Trigger filters therefore retain the correct source information after deaths
or changes caused by simultaneous damage.

First-strike and normal combat damage have distinct priority windows. The
combat retains object identities of initial first/double strikers; gaining or
losing first/double strike between steps follows normal-damage eligibility.
First-combat-only extra combat effects also check the active player against
the ability controller. Tifa untaps in later combats but adds phases only
during the first combat of her controller's turn. Attack AI rewards a new safe
defender when melee is present, after its lethal and defensive priorities.

## Changing creature status, goad and targeted mana (2026-10-24)

Type and color changes are evaluated in cardface.ts from the printed static
abilities and attachment timestamps; power/toughness and keywords remain in
characteristics.ts. Creature subtype replacements preserve subtypes associated
with other types. The creature vocabulary is copied from the cached type list.
This supports Eye of Nidhogg and Triad, without claiming a full layer-dependency
engine. Keyword removal ordering remains a documented simplification.
(Updated 2026-12-10: keyword removal is in timestamp order, and the dependency
cases the cards here have are handled; see the Layers row.)
The per-state source index invalidates on battlefield size, timestamps, and
definition-map changes; controller, attachment and graveyard conditions are
read live. Future copy mechanics must also invalidate it when changing which
objects supply these static abilities.

Goad is an attack requirement rather than a prohibition. The declaration
validator compares attainable free defender choices and maximizes requirements;
it never obliges payment of Propaganda or another attack cost. Legal-action
samples and AI complete obligatory attacks through the same helper. A blocked
attacker remembers that status even after its blocker leaves combat.

Targeted AddMana effects use ordinary activated abilities and a resolving
ChooseMana prompt controlled by the player adding the mana. They cannot be used
inside payment as mana abilities. Mill costs are paid at activation; countering
an ability does not refund them. This is separate from Millikin's immediate,
non-targeted mana ability.

Triad's mana recipient chooses the color, including when the recipient differs
from the activating player. This was cross-checked against the
[XMage implementation](https://github.com/magefree/mage/blob/master/Mage.Sets/src/mage/cards/t/TheWarringTriad.java).
A recipient conceding during the choice skips the mana and resumes resolution.

## Shared one-spell allowances (2026-10-24)

GameState.castGroups stores a controller, turn, source and exact card-object
references for an allowance shared among several cards. A successful cast
consumes the group; a rejected action leaves it intact. Cleanup expires it.
This models Locke's Mug without overwriting flashback, Edgar or card-specific
permissions. CastSpell.castGroup explicitly selects the group; when omitted,
another available permission is preferred before a group fallback is used.
The human play helper labels and groups these choices separately.

A stack item records whether the spell was actually cast using flashback.
The card merely having flashback does not cause exile when another permission
was used. Cost calculation receives the chosen route and the casting player,
so borrowed spells use their caster's reductions, ward payments and resources.

## 2026-10-28: A 128-bit random number generator

The engine's generator was mulberry32, with one 32-bit word of state. The
code is public, so a player who knows their opening hand could try all 2^32
seeds until one deals that hand, and then know every library and future
shuffle. It is now **sfc32** (`engine/src/rng.ts`), with four 32-bit words
(128 bits) of state in `GameState.rngState`:

- It stays pure and deterministic: `nextRandom` returns the value and the
  next state without changing its input, so the same seed and actions always
  replay the same game, including after a JSON round trip.
- A seed is either an integer (tests, local games, the fuzzer), expanded
  into four words with splitmix32, or four 32-bit words. Each seed is mixed
  with 16 warm-up rounds.
- **Online games must seed from 16 bytes of `crypto.randomBytes`** (via
  `seedFromBytes`), never `Math.random` or a small integer.
- `rngState` is never sent to players.

This changed every seeded game: the same integer seed now deals different
cards than before. Tests that need a particular random outcome set
`rngState` from `seedToState`.

## 2026-10-28: Online play

- **packages/server**: one Node process using the `ws` package hosts many
  rooms. It will later be deployed as one Render free web service that also
  serves the built client (the server already serves `packages/client/dist`
  when it exists). Accounts come later through Supabase Auth with Discord
  login; only the server will talk to the database.
- **The server is the only authority.** It holds the real GameState and runs
  the engine. Players join with a guest name and a room code; the game starts
  when two players have joined and each has picked a Starter Kit (RW or UB).
- **Messages** are defined once, in `packages/server/src/protocol.ts`, and
  shared by the client and server. Every incoming message is checked with zod.
  Actions carry a sequence number (a repeat is a duplicate) and the game
  version they were chosen against (an older one is stale). Wrong-player,
  out-of-turn and illegal actions get an `error` message, never a crash.
  Engine error texts are rewritten so they never quote a real card id.
- Moves are sent as **all-or-nothing batches** of actions (tapping lands
  and casting a spell is one change, as on the local board): the server tries
  the whole batch on a copy and applies it as one version, or none of it.
- **In the browser**, `OnlineSession` gives the board the same interface as a
  local game. The board calls its player "You", so incoming data renames your
  seat to "You" and the other seat to their guest name; outgoing actions are
  renamed back only in player fields (`player`, `opponent`, `defender`).
- **What a player receives** (engine/src/redact.ts, next to view.ts): their
  `GameView`, their legal actions, their filtered events, and a *redacted
  state*: the board reads more than `GameView` today (costs, attack checks,
  choice checks), so it gets a copy of the state with only what that player
  may see. The copy is built from an allowlist: every field of the game, its
  players and its cards is classified (copy, rewrite references, or drop),
  and TypeScript fails the build if a new field isn't classified. The view is
  built from the redacted state, so both follow the same rules.
- **Card identities can't be tracked.** Real card ids are never sent (they
  follow library order after the shuffle and survive zone changes). Each
  player has an AliasBook of random aliases for the cards they can see; a
  card that goes where they can't see it (a library, another player's hand,
  face down into exile) loses its alias, and gets a new one if it comes back.
  Hidden cards are anonymous placeholders, numbered afresh in every message,
  with no definition. Commanders keep one alias: their identity is public.
- **Private looks** are covered: surveil and scry, Urianger's look, choices
  among library cards (hideaway, "look at the top N"), Summoning Materia's
  library top, foretold and other face-down exile, and pending choices inside
  `resolving`.
- **Known limit:** object-change counters (`zoneChanges` and the
  `...Object` numbers that refer to them) are sent as they are. They can
  show how many times a visible card has changed zones (for example that it
  was in a mulliganed hand), but never what a hidden card is.
- **Option B, a possible later cleanup:** make the board read only
  `GameView` plus a few server-computed extras (playable cards and costs,
  attack and choice checks), so no state copy is sent at all. It would
  shrink messages (a starting update is about 24 KB, mostly placeholder
  library cards) but rewrites much of the board, which the tutorial and
  local games also use.

## 2026-11-10: Choosing your own mana; cast spells shown; mana under the hand size (user)

- **No automatic payment.** Casting a spell or activating an ability with a
  mana cost (and "you may pay" costs, attack taxes, "counter it unless you
  pay") opens a payment: clicking a land or other mana source only marks it
  (a "+{R}" label, and "Tapping" under your hand size); clicking it again
  unmarks it (a source that could give more asks first). **Confirm** is
  enabled once the marked mana and any floating mana pay the whole cost, and
  then the taps and the play go to the engine (or the server) as one batch;
  **Clear** unmarks everything; **Cancel** leaves everything untapped.
  Confirm is always required for a mana cost, even when floating mana covers
  it. The "Tap mana automatically" setting and the Auto-pay button are gone.
  Tapping a land outside a payment still floats its mana. Computer players
  plan their own mana as before.
- **Cast spells:** no card flies to or from the stack any more. A cast spell
  is shown at the left of the table for 4 seconds, then it fades ("You cast",
  "Bot1 casts"); a newer cast replaces it.
- **Mana under the hand size:** each player's floating mana, the mana you've
  chosen while paying, and what a player just tapped for (shown for 4
  seconds, then it fades).

## 2026-11-06: Reconnecting, and the server log (user report)

Commander and draft games sometimes showed "disconnected from server" and
then waited forever. Causes found and fixed:

- The browser never reconnected: a dropped WebSocket left the board waiting
  for the answer to its last move. `OnlineConnection` (client
  `game/online.ts`) now reconnects with backoff (about 80 seconds in all,
  sooner when the network comes back), sends a rejoin message first
  (`tableJoin` / `eventJoin` with a fresh sign-in token; the server already
  gave the seat back and resent the game), drops moves queued for the game
  as it was, and the session takes the resent game as the truth (it stops
  waiting even if the lost move was never answered). The board says
  "Connection lost. Reconnecting..." and "Reconnected.".
- No heartbeat: the server now pings every connection every 20 seconds
  (keeps idle connections open through proxies; one that misses a ping is
  closed, and the browser reconnects).
- Bots could stall a game or crash the server: a bot move the engine
  rejected stopped the bot loop silently, and an error thrown in a bot's
  timer was uncaught (the whole process, and every game, went down).
  `botMove` (server `hostedGame.ts`, used by tables and draft events) logs
  the problem and plays the first legal action the engine accepts (passing
  first), or concedes for the bot if nothing works; every server timer
  catches and logs its errors; `npm run server` logs uncaught errors and
  keeps running.
- The server log (`server/src/log.ts`): one JSON line per connection,
  disconnect (close code, how long it lasted, the table or event), rejoin,
  refused move, message error and bot problem, in the terminal and in
  `logs/server.log` (git ignores it). Entries older than 30 days are deleted
  (at startup and daily; user, 2026-11-06). The latest 500 are at
  `GET /api/debug/log`, from the server's own computer only. The browser
  keeps the last 100 connection entries from the last 30 days
  (localStorage, `nexusConnectionLog()` in the console).

Still lost on a server restart: games live in the server's memory, so a
restarted server has no table to rejoin (the board then says the
connection was lost).

## 2026-11-02: The Crystals

- The Earth Crystal's doubling is applied after "that many plus one"
  effects (Hardened Scales), the order that gives the creature's controller
  more counters; the real rules let that player choose the order.
- The Water Crystal's "mill four more" applies to the Mill effect, not to
  mill paid as a cost.
- Fixed 2026-12-12 (part 44): with two Darkness Crystals controlled by
  different opponents, the dying creature's controller chooses which one
  exiles it (rule 616.1), asked before the action that kills it, which is
  then applied again with the answer (`chooseOption` with `darkness`,
  `GameState.darknessChoices`). Fixed 2026-12-13 (part 45): a Crystal with
  another "exile it instead" (Hades, a finality counter, unearth, Garruk,
  Veiled Butcher, a spell's "if it would die this turn, exile it instead") is
  also the creature's controller's choice. Several that only exile it are
  applied without asking, since the result is the same.

## 2026-11-02: Gilgamesh's attachment (fixed 2026-12-13)

- Was: Gilgamesh, Master-at-Arms could attach one of the Equipment it put
  onto the battlefield only to itself, not to another Samurai you control,
  and the attachment happened as part of the look-at-the-top-six effect.
- Fixed 2026-12-13 (rules simplifications, part 47): "When you put one or
  more Equipment onto the battlefield this way, you may attach one of them
  to a Samurai you control" is a reflexive trigger that goes on the stack.
  As it resolves you choose one of those Equipment (only ones still on the
  battlefield as the same object) and then any Samurai you control.

## 2026-11-03: Menu structure and saved onboarding

- The menu is five pages (Home, Play, Collection, Decks, Shop) under a top
  bar, so a new player sees the lesson first and never has to find their
  collection or decks inside the Packs page.
- First-time help (tour, lesson) is account state, stored by the server in
  `profiles.onboarding` (jsonb of known step names only); browsers never
  write it directly.

## 2026-11-02: Sacrifice costs; Aerith Rescue Mission

- Spell sacrifice costs are paid while casting, with the other costs (rule
  601.2h); the sacrificed permanent is chosen with the cast (`costCards`).
- Fixed 2026-12-12 (part 44): Aerith Rescue Mission's "put a stun counter
  on one of them" is chosen as the spell resolves, from its targets that are
  still legal (AddCounters `onOneOfGroup`); with one left, it gets the
  counter without asking.

## 2026-11-02: Meld (Fang and Vanille)

- A melded permanent is one object made of two cards (rule 712.4). The
  engine keeps it as the card whose definition has the melded card as its
  `backFace` (Fang), put onto the battlefield transformed; the other card
  (Vanille) is held outside every zone (`void`) and linked by `meldedWith`
  (never sent to players). When the melded permanent leaves the
  battlefield, both cards go to the same zone, front face up.
- Mana value of the melded permanent is the total of the fronts (rule
  712.8g). Fixed 2026-12-14 (part 52): it has no mana cost, as the real
  card has none (the `meld.manaCost` stand-in is gone); `objectManaValue`
  adds the two front faces' mana values, and the card inspector shows the
  melded card's name and Oracle text with no cost.
- Ragnarok, Divine Deliverance's Scryfall entry in `scryfall.json` was
  added by hand (2026-11-02, Scryfall was unreachable): the image links and
  id come from the booster data; its Oracle text was typed in.
  `npm run scryfall -- --refresh` replaces it with Scryfall's (the script
  now fetches melded cards' printings).
- On the board, a melded permanent shows the melded card's image, matching
  the half's printing (Fang #381 melds into #381b). A deck card whose variant
  printing has no Scryfall entry shows its pack printing's image (it used
  to fall back to a drawn frame); an unknown printing still draws a frame.
- Packs: a double-faced card can be turned over during the reveal (button,
  the corner ⟲ or F), and a meld card shows the card it melds into.

## 2026-10-29: The Final Fantasy set for sealed

- The main set (FIN 1-309) and Through the Ages (FCA 1-64) are imported from
  MTGJSON by `cards/scripts/import-sets.ts` into `data/fin-set.json`, with
  the same recognizer as the precons (`scripts/recognize.ts`, now shared).
  Cards already defined elsewhere keep their definitions; cards built by hand
  in fin-set.json survive a re-import.
- A meld card is named by its own face ("Fang, Fearless l'Cie"), as on
  Scryfall and the card, not "Face // Melded result" as in MTGJSON.
- **Uncastable cards:** a printed cost with mana the engine can't pay yet
  (Phyrexian or hybrid; only K'rrik, Son of Yawgmoth so far) leaves the card
  without a `manaCost` and marks it `uncastable`: it can't be cast at all,
  rather than being given a made-up cost.
- Double-faced cards show their front face's image from Scryfall (the back face where a permanent is transformed, or in a pack reveal once turned over).

## 2026-10-29: Accounts and the shard ledger (E1)

- Accounts are Supabase Auth with Discord login. The browser holds only the
  public anon key; the game server holds the service role key (from `.env`)
  and is the only writer.
- Balances live in `profiles.shards` (never negative). Every change goes
  through `apply_shards(user, amount, kind, ref)`, which locks the player's
  row, records a `shard_ledger` row with the balance after, and does nothing
  for a (user, kind, ref) it has seen: retries can't pay or charge twice.
  The welcome grant is `ensure_profile`, with the fixed ref "welcome".
- Row-level security lets players read only their own rows; the functions
  can't be called from browsers.
- Tests use `MemoryAccounts`, which follows the same rules; the SQL itself
  is checked when it runs in Supabase.

## 2026-10-29: Booster drafts

- `cards/src/draft.ts` is plain JSON state, ready for the server: packs,
  per-seat lock-ins and picks. A player locks in a card from the pack in
  front of them; packs move only when every player has locked in, all
  together, one seat clockwise. A player's view holds their pack and picks,
  and whether the others have locked in, never what they chose.
- Drafts use real Play Boosters only (`openPack(..., { officialOnly: true })`):
  the Packs tab's own additions (Scene Box cards, surge foil tokens) are
  marked `unofficial` and left out. Tokens and art cards aren't drafted.
- Ragnarok, Divine Deliverance (Fang and Vanille's melded result, "99b") is
  a Scryfall printing but never a pack card; it's removed from every print
  sheet. The main set has 109 uncommons, as Wizards lists.
- **Limited** is a FormatConfig (`LIMITED`): 40 to 60 cards, 20 life, 2-4
  players; 99 copies stands for "no limit" so the format stays JSON. A deck is
  pool cards (by draft uid) plus basic-land counts.
- **Deckbuilding time:** 20 minutes. When it runs out, basic lands (split by
  the deck's colored symbols) fill the deck to 40, and it's locked in.
- Draft and deck tools read a card's colors with `cardColors`: its color
  identity, or its mana-cost colors for the hand-written Starter Kit cards,
  which have no color identity.
- The AI drafter favors rarer cards and cards the engine can fully play,
  avoids unbuilt spells (they can't be cast), and settles into its two most
  picked colors after five picks.

## 2026-10-29: Cards that aren't built yet

- User decision: a card marked `notBuilt` shows everywhere with its real
  image (packs, the collection, drafts, the deckbuilder, saved decks),
  marked "Not built", but can't be used in games: it can't be cast or
  played, creatures and lands included. (Before, unbuilt creatures played as
  their body and keywords.)
- A deck may still hold unbuilt cards; the deckbuilder and the Decks view say
  how many can't be used. The AI drafter values them low and leaves them
  out of its decks.
- So a set can open for packs and collecting once its cards and images are
  imported, without waiting for every card to be built.

## 2026-10-30: Library searches are choices

- "Search your library for ..." (to the hand or the battlefield, Path to
  Exile's search, landcycling) offers the searcher every matching card and
  lets them take up to the number allowed, or none (rule 701.19b); the
  library is shuffled afterwards. Only the searcher sees the cards. Before,
  the engine took the first matches itself.

## 2026-10-30: Store cards (simplifications)

- **Vivi Ornitier's {0} mana ability**: Fixed 2026-12-14 (part 52): a real
  mana ability (rule 605) that doesn't use the stack and adds X mana in any
  mix of {U} and {R} (`manaAbility.anyCombination`, the action's `mix`; one
  offer per mix). It's offered only during your turn, once each turn
  (`yourTurnOnly`, `oncePerTurn`), and not at all while X is 0. The
  computer's mana planner uses it too, with its spare mana paying generic.
- **Snapcaster Mage** uses the engine's "may cast it from your graveyard
  this turn, then exile it" permission, which is what flashback until end
  of turn does (paying the card's mana cost).
- **Finality counters** exile a permanent instead of putting it into a
  graveyard from the battlefield (rule 122.1h).
- **Umezawa's Jitte's "choose one"**: Fixed 2026-12-14 (part 53): one
  modal activated ability (`ActivatedSpec.modes`), the mode chosen as it's
  activated (the action's `mode`, rule 602.2b); each mode is its own entry in
  the card's menu.
- **Sword of Truth and Justice:** fixed 2026-12-10 (checked; it already
  worked this way): "a creature you control" is chosen as the trigger
  resolves, not targeted, so hexproof or protection doesn't stop it.
- **Fury's divided damage:** fixed 2026-12-11: the split is announced with
  the targets as the trigger goes on the stack (rule 603.3d), each target
  getting at least 1, and shown on the stack. Magma Opus's damage and Grove's
  Bounty's +1/+1 counters are divided as they're cast (rule 601.2d). A target
  that's gone or no longer legal loses its share; nobody gets it instead
  (rule 608.2b). A copy keeps the split. When no split is given (the
  computer, or a target chosen automatically), it's 1 each, then enough to
  destroy each creature or planeswalker in turn and the rest to the first
  player targeted; counters are spread evenly.
- **Grief:** fixed 2026-12-10: the opponent reveals their whole hand, lands
  included, to every player, and those cards stay known while they're in that
  hand (the engine's rule for revealed cards in a hand). The same goes for
  every "reveals their hand. You choose a ... card from it" card: Temporal
  Intervention, Poison the Waters, Solve for Disappointment, Null Summoner,
  Stinging Vitriol and Render Speechless.
- **Subtlety** can choose a creature spell or a planeswalker spell (fixed
  2026-12-08; it used to take creature spells only).
- **Converge** counts the mana the engine's payment actually used; with a
  floating pool it spends new colors on generic mana first.
- **Temporal Extortion:** fixed 2026-12-10: any player may pay half their
  life, the caster included; each is asked in turn order from the active
  player (rule 101.4) until one pays. The computer never pays to counter its
  own spell.
- **Protection from a color** (rule 702.16) covers damage, blocking,
  targeting, and Auras and Equipment of that color. Protection from creatures
  (Spirit Mantle), from multicolored, from creature types and from a chosen
  card type are built too; protection from everything isn't (no built card
  has it).

## 2026-10-29: Transforming double-faced cards

- A transforming card's definition has a `backFace` (rule 712); a
  permanent with `transformed` set uses it as its copiable values. The
  back face has no mana cost but keeps the front's mana value (712.8e;
  since 2026-12-14 a copy of a back face has mana value 0, and devotion
  counts no symbols for it) and takes its colors from
  its color indicator. The `Transform` effect turns it over; a returned
  card can enter `transformed` ("return it ... transformed").
- Anywhere but the battlefield a double-faced card is front face up, so the
  flag clears when it leaves (712.14); its "dies" triggers still use the
  back face it had (last known information).
- A copy of a double-faced permanent doesn't transform (the effect does
  nothing), and the board shows the back image from Scryfall's `/back/`
  path.
- "Exile it, then return it to the battlefield transformed" is the
  `ExileAndReturn` effect (a new object; front face up without
  `transformed`). A card that enters transformed uses its back face's
  "as this enters" rules, so a Saga back face gets its lore counter.
- Transforming lands are built (Balamb Garden). "When this transforms into
  ..." abilities are built as part of the ability that transforms it
  (Black Chocobo's land search, Ultimecia's extra turn), not as triggers of
  their own. Modal double-faced cards are a different layout and aren't in
  the Final Fantasy set.

## Spell copies (2026-11-03)

Copies of spells (Ether, Summon: G.F. Cerberus) keep the original's
targets, modes and X; rule 707.10c lets the controller choose new targets,
which is now offered (pending `chooseCopyTargets`). A copy is a card object
flagged `spellCopy` that goes to the void when it leaves the stack (rule
707.10a). Ether's mana
ability uses the stack (it also sets up the copy), unlike real mana
abilities.

## Ordering simultaneous triggers and holding priority (2026-11-03, user request)

- **Trigger order (rule 603.3b).** When several of one player's abilities
  trigger at the same time, they go on the stack in APNAP order, and each
  player orders their own. Players (`PlayerSetup.ordersTriggers`: the board
  for "You", the server for human seats) get an `orderTriggers` choice and
  answer with `OrderTriggers` (the order they should resolve, first to
  last). Bots and tests keep the order the triggers were found in, which is
  also the first legal action ("Keep this order"). Identical triggers (same
  card and ability) aren't asked about. Targets and modes are still chosen
  as each one goes on the stack, after ordering.
- **Holding priority (rule 117.3c).** The engine always gives priority back
  to the player who cast a spell or activated an ability. The board used to
  pass it for you whenever your own spell was on top; with "Hold priority"
  (a button next to Pass, and a setting) it waits, so you can add more to
  the stack before anyone can respond, then pass yourself.

## 2026-11-12: Credits and the fan content notice

Project Nexus stays free and non-commercial, with no real-money purchases; Aether Shards can't be bought. Every page carries the notice suggested by Wizards of the Coast's Fan Content Policy and links a credits page naming Wizards of the Coast, Square Enix, the card artists (with the menu-art crops by name), Scryfall and the font licenses. Music stays out until there are tracks with clear licenses (see docs/audio.md). This lowers the risk; it isn't a license.

## 2026-11-20: Choosing a land card name (Petrified Hamlet)

"When this land enters, choose a land card name" is made as the land enters
(like a Siege's "as this enters" choice), not as a trigger on the stack. The
options are the basic lands and the land cards in public zones (battlefield,
graveyards, exile, command zone): everyone sees the options, so cards in
hands and libraries aren't offered, even the chooser's own. The real card can
name any land in Magic; one that isn't in the game would do nothing yet.

## 2026-11-23: Computer opponents' decks are chosen at random

User request: the AI bots play randomly chosen decks. In Commander (local
games and online tables), each bot gets a different precon chosen at random
from the ones whose every card is built (`randomPrecons`, `preconFullyBuilt`
in packages/cards), never the one you're playing; the Final Fantasy,
Edge of Eternities and Reality Fracture precons today, and the Strixhaven
decks once their cards are built. In 60-card games with your own deck, each
bot gets one of the two Starter Kits at random. The Starter Kit practice game
and the tutorial keep their fixed decks. Local games choose from the game's
seed (a separate stream); online tables from crypto.randomBytes.

## 2026-11-23: Paradigm's copy

Paradigm says "you may cast a copy of it from exile without paying its mana
cost at the beginning of each of your first main phases": a trigger, with the
copy cast as it resolves. Fixed 2026-12-10: that's how it works now (a
`ParadigmCast` trigger for each paradigm card as your first main phase
begins; players can respond to it, and the copy can be cast only as it
resolves, at any timing). Before, the card got a permission that lasted the
turn at sorcery timing. The card stays in exile. Copies of a Paradigm spell
aren't recorded again.

## 2026-11-24: Demonstrate and cascade (simplifications)

- **Demonstrate:** fixed 2026-12-10: after you copy the spell, you choose the
  opponent who also copies it (in a two-player game there's only one), then
  each copy's controller may choose new targets. The computer gives the copy
  to the opponent with the least life.
- **Cascade:** fixed 2026-12-10: a found card you don't cast goes on the
  bottom of your library with the rest, in a random order (rule 702.85a), as
  it does for Jodah. Discover puts it into your hand. Creative Technique's
  own text exiles the card ("Exile that card and put the rest on the
  bottom"), so one you don't cast stays in exile, as it should.
- **Strive (Twinflame):** no longer simplified (user, 2026-11-24: stay true
  to the card text). "Any number of target creatures" takes every count from
  zero up to the creatures you control; see below.

## 2026-11-24: Any number of targets, and choosing targets slot by slot

- An effect with `anyNumberOfTargets` stands for one target slot per target
  the caster chooses (`spellEffects` takes the target count; the stack item
  keeps it as the length of its targets).
- Legal actions list at most 96 target combinations per way of casting. When
  there are more (Twinflame, Aether Gale on a big board), those actions also
  carry `targetSlots`, each slot's legal choices; the browser then lets the
  player pick any legal combination slot by slot (the engine checks it). The
  computer opponents still choose from the listed combinations.

## 2026-11-24: Myriad (known simplification)

- Myriad (rule 702.116) is a keyword with its own triggered ability (fixed
  2026-12-09: a "you may" for each opponent, planeswalkers too, and a delayed
  trigger for the exile; 2026-12-10: tokens from last known information when
  the creature has left the battlefield). See the Myriad row of the
  simplifications table.

## 2026-11-25: Opal Palace's mana (payment choice)

- Checked 2026-12-14 (part 50). Players choose which lands and other
  sources to tap for each payment (see "Choosing your own mana" above), but
  mana already floating in the pool is spent by type without asking which
  unit pays. Opal Palace's mana is tracked: casting a commander spends it
  first, and anything else spends other mana of that type first. That's
  what its controller would choose: the only difference between the units is
  the commander's counters, and the mana empties at the end of the step. The
  one choice it takes away is which of two partner commanders cast in the
  same step gets a single floating Opal mana (the first one cast does);
  tapping Opal Palace while paying for the other one sends it there.

## 2026-11-25: Regeneration (fixed 2026-12-31)

Fixed 2026-12-31 (Bloomburrow Commander group BLC1, Swarmyard): regeneration
shields (rule 701.19a). The next time a permanent with one would be destroyed
this turn, by an effect or by lethal damage, it's tapped, all damage is
removed from it, and it's removed from combat instead; shields end in the
cleanup step. "Can't be regenerated" (`noRegenerate`) is built on Winds of
Rath, Damn (both modes), Pongify, Putrefy, Rapid Hybridization and Snuff Out.

One simplification remains: a permanent with both a shield counter and a
regeneration shield uses the regeneration shield first. Both replace the
destruction, so its controller should choose which applies (rule 616.1);
the regeneration shield ends this turn anyway, so using it first is nearly
always the better choice. Where it isn't (an attacker the regeneration would
remove from combat), the player isn't asked.

## 2026-11-25: Eldrazi Conscription's annihilator (annihilator fixed 2026-12-13, Kindred 2026-12-15)

Annihilator fixed 2026-12-13 (rules simplifications, part 47): "has
annihilator 2" gives the enchanted creature the keyword's own triggered
ability (rule 702.86a: "whenever this creature attacks, defending player
sacrifices two permanents"); the creature is its source, and a creature that
loses all abilities after it was enchanted doesn't have it (StaticSpec
`annihilator`). It used to be the Aura's trigger. Kindred fixed 2026-12-15
(rules simplifications, part 55): the engine has the Kindred card type (rule
308), so the card is a Kindred Enchantment — Eldrazi Aura: an Eldrazi for
effects that look for one, and two card types for Tarmogoyf and similar
counts. No built card has annihilator printed on a creature yet.

## 2026-11-25: Herald of Amity's free Aura

Herald of Amity exiles the top eight cards and lets you cast an Aura from
among them free. The choice gives a "cast it right now" permission, and the
other seven go on the bottom at once. Fixed 2026-12-10: if you choose an Aura
and then don't cast it, it goes on the bottom with the rest too, in a random
place among them (`orBottom` on the permission).

## 2026-11-26: Animate Dead's return (fixed 2026-12-13, part 46)

Animate Dead's Oracle text returns the creature with a triggered ability
("When this Aura enters, if it's on the battlefield, ..."). Fixed: the Aura
enters attached to the creature card in the graveyard ("enchant creature card
in a graveyard"), and its trigger (`ReturnEnchantedCard`) returns the card
under your control and attaches the Aura. Players can respond in between: if
the card leaves the graveyard, the Aura goes to the graveyard and nothing
returns. Once the card is back, the Aura enchants only that creature
(`enchantsReturned`). Fixed 2026-12-14 (part 51): an Animate Dead put onto
the battlefield without being cast chooses a creature card in any graveyard
to enchant (rule 303.4f), and its trigger returns it; with none, it stays
where it was. Putting a permanent from your hand (Mind into Matter,
Anticausal Vestige), Chaos Warp's revealed card and a library search onto
the battlefield now let any Aura choose what it enchants that way too (they
used to leave it unattached, so it went to the graveyard).

## 2026-11-26: Battles and player counters (Final Act)

The engine has no battle cards (none of the imported sets has one), so
Final Act's "Destroy all battles" mode can be chosen but never finds
anything. Its "Each opponent loses all counters" removes poison counters,
the only counters a player can have here; energy, experience and other
player counters aren't in the engine yet.

## 2026-11-27: Stensian Sanguinist's "this combat" (fixed 2026-12-13, part 46)

Stensian Sanguinist's delayed trigger ("whenever that creature deals combat
damage to a player this combat") now ends with the combat phase it was made in
(`thisCombat`): damage in a later combat that turn doesn't prepare it.

## 2026-11-30: Choreographed Sparks (simplifications)

"This spell can't be copied" (checked 2026-12-13, part 47): every way the
engine copies a spell goes through the CopySpell effect or Mirrorwing
Dragon's copies, and both check it. That covers storm (Prismari's granted
storm), casualty (Silverquill's), replicate, demonstrate and "copy the next
instant or sorcery" effects; a test checks Sparks' storm trigger makes no copy. The creature token copy's "At the beginning of
the end step, sacrifice this token" and its haste are its own abilities (fixed
2026-12-13, part 46): a copy that resolves after an end step has begun keeps
haste and is sacrificed at the next end step. Fixed 2026-12-14 (part 50):
"the copy gains" them is an effect of the resolved spell that carries over to
the token (rule 400.7a; TemporaryEffect `indefinite`), not part of its
copiable values, so something copying the token (Rite of Replication) gets
neither. They last as long as the token stays on the battlefield, whoever
controls it.

## 2026-12-01: Slumbering Trudge put onto the battlefield (fixed 2026-12-11)

Slumbering Trudge gets its 3 − X stun counters (and enters tapped) when it
resolves as a spell. Fixed 2026-12-11 (rules simplifications, part 43): put
onto the battlefield without being cast (Reanimate, a token copy), X is 0 and
it enters tapped with three stun counters. The same goes for every "enters
with" rule that depends on how the permanent was cast (X counters, converge,
sunburst, multikicker, mana spent): 0 when it wasn't cast; and "enters with a
counter for each …" (Centaur Vinecrasher, Luxknight Breacher) counts however
it enters.

## 2026-12-02: Tester of the Tangential's target (fixed 2026-12-12, part 44)

Tester of the Tangential's "you may pay {X}. When you do, move X +1/+1
counters from this creature onto another target creature" is a reflexive
trigger: the target is chosen after paying. Fixed: X is chosen and paid as
the beginning-of-combat trigger resolves, then a reflexive trigger targets
another creature and moves X counters (the X paid, fixed as it's created).
Fixed 2026-12-14 (part 51): any X may be paid, 0 included, as far as the
mana goes (rule 107.3a); the board offers a button for each X it can pay and
highlights the counters it has. X past its counters moves only what it has
when the reflexive trigger resolves.

## 2026-12-02: Miracle and casualty from the Elder Dragons (fixed 2026-12-13)

Was: Lorehold's miracle was a trigger of Lorehold on the first card you drew
each turn, and Silverquill's casualty was a trigger after the spell was cast
(sacrifice a creature, then copy the spell).

Fixed 2026-12-13 (rules simplifications, part 48):
- Casualty (rule 702.153a) is an optional additional cost: as you cast an
  instant or sorcery, you may sacrifice a creature you control with power 1
  or greater (CastSpell `casualty`; legal actions list `casualtyPool`). It's
  gone before anyone can respond, and the spell's own "when you cast this
  spell, if a casualty cost was paid for it, copy it" trigger copies it.
  Two instances of casualty would each be paid separately (rule 702.153b);
  the engine gives one choice (the smallest N). Checked 2026-12-14 (part
  51): no card here can give a player two instances. Silverquill is the only
  source, it's legendary, and nothing makes a nonlegendary copy, so this
  can't come up until such a card is built.
- Miracle (rule 702.94a): as the first card you draw each turn is drawn, if
  it's an instant or sorcery and you control Lorehold, you choose whether to
  reveal it (asked mid-action, the action then applied again with the
  answer, like the Darkness Crystal question). Revealed, it stays known to
  every player while in your hand, and the card's own trigger ("you may cast
  it by paying {2}") goes on the stack; not revealed, nothing happens and
  nobody else learns what it was. Other players don't see the question's
  options, only that the player is deciding something.

## 2026-12-04: Library of Leng and Deflecting Palm (simplifications)

Fixed 2026-12-14 (rules simplifications, part 49). Library of Leng's
"discard it, but you may put it on top of your library instead of into your
graveyard" is now a replacement (rule 614.1a): as an effect makes its
controller discard a card, they're asked first, and a card put on top never
reaches the graveyard (it is still discarded, so "whenever you discard"
triggers see it, and nobody else learns which card it was). Cards put on top
together are arranged by their owner. Discards paid as costs (additional
costs, activated abilities' costs, ward, a triggered ability's "pay ... and
discard") aren't replaced, as the card's rulings say. Deflecting Palm's
"source of your choice" (rule 609.7a) now also offers objects a spell or
ability on the stack refers to (an ability's source in a graveyard, such as
a dies trigger's creature, and card targets) and the sources of waiting
delayed triggers; damage is dealt back to a source's last controller, or
its owner (rule 108.4a). Still not offered: an emblem (no engine object), or
a source that isn't referred to anywhere yet.

## 2026-12-11: Running games survive restarts

- **What's saved:** every Commander or 60-card table whose game has started,
  and every draft event once its draft has started, with their games
  (`server/src/live.ts`, table `live_sessions`, migration
  `20261211120000_live_sessions.sql`). Lobbies aren't saved: a lobby ends
  when its host's connection goes anyway. Starter Kit rooms aren't saved
  either (a room ends when a player leaves).
- **When:** a moment (3 seconds) after a change, changes in between saved
  together; at once when a table's game starts or ends and when a draft
  event changes phase (the draft starts, deckbuilding, play, the end); and
  everything as the server shuts down (SIGTERM from a
  deploy or Render's sleep, or Ctrl+C), before the connections close with
  code 1012 so browsers reconnect. A server that stops without warning loses
  at most the last few seconds.
- **Loading:** a server loads a table or event when a player rejoins its code,
  which the browser does on its own after a drop. A save keeps the game state
  without its card definitions (every server has them: `CARD_DEFS`), each
  player's card aliases (`AliasBook.toJSON`), versions and sequence numbers,
  so the board carries on as if nothing happened. Bots are new ones (their
  memory of grudges starts over). An event's clocks (picks, deckbuilding,
  sideboarding) stop while no server runs it.
- **Two servers at once:** during a deploy, Render runs the old and the new
  server side by side. Each save is held by the server running it for 90
  seconds, renewed every 30; a server lets go as it shuts down. Another server
  loads a save only once it's let go or its hold ran out, waiting up to 20
  seconds before answering "moving" (try again). A save from a server that
  no longer holds it is refused.
- **Cleanup:** a save is deleted when its table or event ends; saves nobody
  holds that haven't changed for three days are dropped at startup.
- **Draft entries:** at startup, entries are refunded only for events that
  aren't saved (lost, or dropped after three days); a saved event goes on
  when its players come back.
- Saves hold hidden information (hands, libraries): only the server reads
  them (no row-level policies; the functions are revoked from players).
- **"Your games" (2026-12-11):** the Home page lists your tables and draft
  events that are still running, so you can go back after a long break
  without the code (`GET /api/live`, `components/RunningGames.tsx`). Each
  save also names the accounts seated at it (`players`) and carries a short
  `summary` (phase, seat names, format or set, turn or round, and the seats
  it waits on), written by the server (`summary()` in `tables.ts` and
  `events.ts`; migration `20261211180000_live_session_players.sql`), so the
  list doesn't load whole games. The server lists what's running in its
  memory and what's saved but not loaded since a restart. A player gets only
  what every seat can see: the others' names, the phase, the turn or round,
  and whether it waits on them (a decision in their game, a pick, or their
  deck to finish); never accounts or cards. Lobbies aren't listed. Rejoin
  takes a table player to their seat without choosing a deck; a draft
  player to the event page. The six-argument `save_live_session` stays for
  a server from before this change during the deploy; it can be dropped in
  a later migration.

## 2026-12-17: Layer dependencies (rule 613.8)

An effect depends on another in the same layer if applying the other would
change whether it exists, what it applies to, or what it does; it then applies
after the other, whatever the timestamps (rule 613.8). Rules simplifications
part 73 checked every same-layer pair the cards here can form:

| Layer | Effects here | Pairs and their order |
|---|---|---|
| 4 (types) | Darksteel Mutation, "becomes a creature", crewing, station, Purphoros, impending, The Warring Triad, Ultima's blight, Equipment and added subtypes, Eye of Nidhogg, Sugar-Coat, Ygra, Ragost | Card types before subtypes (dependency, part 38); Ygra ("other creatures are Food artifacts") after anything that makes a permanent a creature or stops it being one (Sugar-Coat), and Ragost after anything that makes a permanent an artifact, Ygra included (dependency, part 38 and BLB5); the rest in timestamp order. No "each permanent is a ..." static exists here except Ragost's and Ygra's, and card validation keeps type and color setters, subtype additions and "loses all abilities" off EachMatching statics |
| 5 (colors) | Eye of Nidhogg, "becomes a creature" colors | Timestamp order; nothing reads colors to decide what a color effect applies to |
| 6 (abilities) | Keywords and abilities statics, Equipment and emblems give; Colossus Hammer's "loses flying"; "loses all abilities" (Darksteel Mutation, Observed Stasis, Infinite Coursework, Xu-Ifit, blight, Sugar-Coat); Anger; Ragost's, Ygra's and Sugar-Coat's granted abilities | A permanent's own static abilities depend on "loses all abilities" on it, so they're gone before they'd apply (Depthshaker Titan under Darksteel Mutation gives nothing, whichever is newer); gains and losses otherwise in timestamp order. No filter here reads keywords |
| 7a-7c (power and toughness) | Defined power, base setters (Darksteel Mutation, Wrecking Ball Arm, Eye of Nidhogg, Aettir and Priwen, "becomes"), modifications and counters | Defined power first, base setters in timestamp order, then modifications. No filter or count here reads power or toughness to decide a power/toughness effect |

Rule 613.6 (an effect that started in an earlier layer keeps applying in later
ones, even if its ability is removed) shows up with these cards too:
Darksteel Mutation on Ragost leaves your artifacts Foods with his "{2}, {T},
Sacrifice this artifact" ability (Ragost himself, now an artifact, is a Food
but loses the ability to the newer Mutation); Observed Stasis on a Spacecraft
at its station level leaves it an artifact creature with its power and
toughness.

What isn't built is a general algorithm that finds dependencies for any card.
The engine works characteristics out one permanent at a time, so a static
ability whose filter or amount read power, toughness or abilities would ask
for its own result. Card validation (`packages/cards/src/validate.ts`,
`LAYERED_FILTER_KEYS` and `LAYERED_COUNTS`) rejects those: an EachMatching
filter, an `ifYouControlAtLeast` filter, a static's power or toughness amount,
an emblem's static ability, and a defined power or toughness
(`powerFromCount`, `ptPlusCounts`). A new card that needs one needs its order
built first.

## 2027-01-01: Plaguecrafter's discard (known simplification)

Plaguecrafter says "Each player sacrifices a creature or planeswalker of
their choice. Each player who can't discards a card." The engine asks every
player in turn order, then performs the sacrifices and the discards at the
same time; by the card's text the discards come just after the sacrifices.
The same players discard either way (whoever controls no creature or
planeswalker as it resolves), and every trigger from both waits until the
ability has resolved, so nothing a player sees changes.

## 2026-12-26: Innkeeper's Talent's doubling (known simplification)

Innkeeper's Talent's level 3 doubles the counters its controller puts on a
permanent or player. When "that many plus one" effects (Hardened Scales) and
doublings (The Earth Crystal, Loading Zone, Innkeeper's Talent) apply to the
same counters, the permanent's controller chooses their order (rule 616.1).
The engine doesn't ask: it adds first and doubles after, the order that
gives more counters, as it already did for The Earth Crystal.

Who puts the counters: the player whose spell or ability puts them; for
counters a permanent enters with, its controller (rule 122.6a); for poison
counters from infect or toxic damage, the source's controller; for
proliferate, the player who proliferates.

## 2026-12-25: The order of damage increases (known simplification)

When several replacement effects change the same damage, the player being
dealt damage (or the damaged permanent's controller) chooses their order
(rule 616.1). The engine doesn't ask: it doubles first (Trance Kuja, Stagger)
and adds "that much damage plus N" (Valley Flamecaller, Artist's Talent,
Tomik, Izzet Sparkmage) after every doubling, the order that deals the least
damage, which that player would almost always choose. Damage redirection
(Ancient Adamantoise) comes before both, and prevention after.

## 2026-12-22: Osteomancer Adept's forage casting (known simplification)

Osteomancer Adept lets you cast creature spells from your graveyard "by
foraging in addition to paying their other costs". The engine lets a player
choose the forage cards as the spell's one list of cost cards, so a creature
card whose own costs also choose cards (an additional sacrifice, discard,
behold or forage cost, kicker that sacrifices, or an alternative cost that
discards or returns or exiles cards from your hand) can't be cast this way
yet: the cast is refused with "…'s own costs can't be paid along with
foraging yet", and such ways aren't offered. Creature cards with only mana
and other costs (offspring, gift, X) can. Of the built creatures, Soaring
Stoneglider (an additional cost that exiles two graveyard cards or discards)
can't be cast by foraging for now; with an alternative cost that chooses
cards, only that way is held back (Solitude can still be cast by foraging
for its mana cost).
