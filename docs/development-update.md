# Development updates

A running log of progress, open issues and their workarounds. Newest first.
Longer-lived design choices go in [decisions.md](decisions.md).

## 2026-11-05

### The free starter: any set's precon

A new account picks any one of the Commander precons: Final Fantasy's four
or Edge of Eternities' two (user, 2026-11-05). The choice window shows each
one's set. The Store still sells each set's precons on its own tab.

Checked (user report): the Edge of Eternities decks' basic-land searches
(Cultivate, Evolving Wilds, Terramorphic Expanse, Fabled Passage, Harrow,
Roiling Regrowth, Springbloom Druid, Escape Tunnel, the Courtyards) all
offer basic lands only; Sprouting Goblin, Nature's Lore, Skyshroud Claim and
Farseek offer any land with the named basic land type, as their Oracle text
says.

### Bloomburrow Commander group BLC2: enters and leaves the battlefield (2027-01-01)

BLC2 builds the Commander decks' 23 cards whose abilities happen as they enter
or leave the battlefield: Aether Channeler, Blade Splicer, Circuit Mender,
Cloudblazer, Inspiring Overseer, Spirited Companion, Sphinx of Enlightenment,
Hanged Executioner, Siege-Gang Commander, Chittering Witch, Thopter Engineer,
Coiling Oracle, Loyal Warhound, Prosperous Innkeeper, Deep Forest Hermit,
Restoration Angel, Plaguecrafter, Skyfisher Spider, Spine of Ish Sah,
End-Raze Forerunners, Nested Shambler, Inferno Titan and Shield Broker. 119
cards are left; the decks stand at 70, 75, 67 and 69 of 100.

- Vanishing (rule 702.63): `CardDefinition.vanishing`, the time counters it
  enters with (`applyCastEntryRules`), and the two triggers the engine adds
  (cardface.ts): the upkeep one with the new intervening "if"
  `TriggerSpec.ifSourceHasCounter`, and the last-time-counter one, which now
  also fires on the battlefield (triggers.ts).
- `EffectSpec.orDiscard` on `Sacrifice` (Plaguecrafter): a player with nothing
  to sacrifice gets a discard choice, held with the others (rule 101.4).
- `EffectSpec.whileCounter` on `GainControl` and `controlWhile.counter`
  (Shield Broker): sba.ts ends the control once the counter is gone; no
  counter, no change of control. `controlWhile` stays `refs` in redact.ts (the
  counter name isn't a card id, so it's sent as is).
- `underYourControl` now works on `ExileAndReturn` (Restoration Angel), and
  `orToHand` on `RevealTopLandOrDraw` (Coiling Oracle).
- Six TBLC tokens moved from `pending-tokens.json` to `tokens.json` and the
  Scryfall cache: `bird-1-1-token-blc`, `phyrexian-golem-token-blc`,
  `spirit-token-blc`, `goblin-token-blc`, `rat-token-blc`,
  `thopter-token-blc`.
- Narration (narrate.ts): divided damage over a group of target slots ("among
  one, two, or three targets"), non-Angel and noncommander targets, "under
  your control", "for as long as it has a shield counter on it", Plaguecrafter's
  discard, "a basic Plains card", "if an opponent controls more lands than
  you", Spine of Ish Sah's "put into a graveyard from the battlefield", "other
  creatures you control get/gain" (and "each other creature" for counters),
  Nested Shambler's X, "artifact creatures you control have ...", Vanishing,
  and "you may gain" for an optional life-gain trigger.
- Tests: `packages/bots/test/blc-cards.test.ts`, four new BLC2 blocks (27
  tests).

### Bloomburrow Commander group BLC1: lands and mana artifacts (2026-12-31)

The Commander decks' 164 unbuilt cards are planned in seven groups by
mechanic, BLC1-BLC7 (docs/bloomburrow.md). BLC1 builds the 22 lands and mana
artifacts: Copperline Gorge, Razorverge Thicket, Seachrome Coast, Golgari Rot
Farm, Gruul Turf, Jungle Hollow, the four Thriving lands, Castle Ardenvale,
Raging Ravine, Tainted Wood, Swarmyard, Mosswort Bridge, the Boros, Golgari
and Gruul Signets, Thran Dynamo, Hedron Archive, Burnished Hart and
Bootlegger's Stash. 142 cards are left.

- Regeneration (rule 701.19): the `Regenerate` effect, regeneration shields
  on `CardInstance.regenerationShields` (redacted as `copy`, cleared at
  cleanup), used in `destroy()` for effects and lethal damage alike, and the
  `Regenerated` event. `EffectSpec.noRegenerate` ("can't be regenerated") on
  Putrefy, Snuff Out, Rapid Hybridization, Pongify, Winds of Rath and Damn
  (docs/decisions.md, "Regeneration", now fixed). The inspector shows the
  shield; a token with one leaves its stack. The computer scores a shield
  like "indestructible until end of turn", so it regenerates in answer to
  removal or lethal combat damage.
- `entersTappedUnless.otherLandsAtMost` (fast lands); `chooseColorOtherThan`
  (Thriving lands: the engine's `colorChoices` and the legal actions leave
  the land's own color out; the board and the computer follow them);
  `manaAbility.colorsIfControls` (Tainted Wood).
- "Could produce" (rule 106.7) for Exotic Orchard, Reflecting Pool and Fellwar
  Stone includes paid mana abilities' output and conditional colors. The R1
  test "Reflecting Pool makes any type a land you control could make" now
  expects {U} as well as {C} and {W} beside a Plains and Mystic Gate (its
  {W/U} filter ability; costs don't count).
- `grantsActivated` on `EachMatching` statics (Bootlegger's Stash: "Lands you
  control have '{T}: Create a Treasure token.'"). The computer uses a land's
  Treasure ability only in an end step.
- Token `human-token-blc` (TBLC 6), moved from `pending-tokens.json` into
  `tokens.json` and `scryfall.json`.
- Narration: fast lands', Castle Ardenvale's and the Thriving lands' entry
  text, "return a land you control" (Zell Dincht too), granted activated
  abilities, regeneration.
- Not done here (a wider gap): the computer never animates a land that can
  become a creature (Raging Ravine, and the earlier Restless lands) to attack
  or block.
- Tests: `packages/bots/test/blc-cards.test.ts` (21).

### Bloomburrow group BLB9: the nine Special Guests (2026-12-27)

Ledger Shredder, Rat Colony, Relentless Rats, Kindred Charge, Sylvan Tutor,
Toski, Bearer of Secrets, Frogmite, Sword of Fire and Ice and Secluded
Courtyard (SPG 55-63; docs/bloomburrow.md, "BLB9"). Every card in
Bloomburrow's packs is now built; the Commander decks' cards are next.

- Secluded Courtyard's mana restriction `chosenCreatureType`: pools named by
  creature type (`restrictedMana['creatureType:Rat']`) that creature spells and
  creature sources' abilities of that type can spend (`creatureTypeRestrictions`
  in stack.ts, used by the spell and ability payments and the legal actions);
  the computer's planner option `creatureTypes` (`restrictedTapOptions` in
  bots/src/mana.ts); the client's `restrictedTitle`.
- "As this enters, choose a creature type" offers all 360 creature types
  (sba.ts `ALL_CREATURE_TYPES`), not only those of cards in public zones. This
  fixes Three Tree City and Patchwork Banner, which couldn't name a type not
  yet in play. The board searches a list this long (`matchingOptions`,
  `LONG_OPTION_LIST` in client/src/game/choices.ts), the terminal takes a typed
  name, and the computer names its deck's most common creature type.
- `CardDefinition.attacksEachCombat` (Toski) joins the attack requirements;
  `EffectSpec.ofChosenCreatureType` and `indefinitely` (Kindred Charge); a
  creature that left before its "this creature connives" resolved still
  connives (rule 701.50c).
- Narration: Equipment and Aura triggers read "Whenever equipped (enchanted)
  creature ..." instead of "this or another permanent".

Tests: blb-set-cards.test.ts "BLB9: the Special Guests" (15) and "BLB9: card
text"; client option-search.test.ts (3).

### Bloomburrow group BLB8f part 3: the last five multicolor cards (2026-12-27)

Alania, Divergent Storm; Glarb, Calamity's Augur; Hugs, Grisly Guardian; The
Infamous Cruelclaw; Ral, Crackling Wit (docs/bloomburrow.md, "BLB8f:
multicolor and colorless, part 3"). None are in the Commander decks. The
Bloomburrow main set (1-281) is now fully built; BLB9, the Special Guests,
is next.

- `PlayerState.spellKindsThisTurn` (the spells cast this turn, with their
  types and subtypes; `refs`, cleared each turn) and the SpellCast condition
  `ifFirstOfKindThisTurn` with `otherThanSource` (Alania).
- `ExileUntilFound.castByDiscarding` and `castPermission.discardCost`
  (Cruelclaw): a free cast whose discard is the last of the action's
  `costCards`; the legal actions offer each other card in hand. The board's
  discard menu and the exiled card's note say "rather than paying its mana
  cost".
- Storm granted by an emblem (`grantedSpellKeywords` reads emblems; Ral's
  −10).
- Narration: `{of: 'x'}` amounts read "X"; "exile cards from the top of your
  library until you exile ..."; look-at-the-top and play-from-the-top
  statics; additional land drops; Alania's "you may have target opponent draw
  a card. If you do, copy that spell" and its first-of-a-kind condition; the
  storm emblem.
- Noticed, not changed: the "first legendary creature spell each turn" count
  (Serah Farron's discount) also counts legendary noncreature spells and
  skips legendary creature spells with {X} (`castSpell`, `stack.ts`).
- Tests: `blb-set-cards.test.ts`, "BLB8f part 3: the last multicolor cards"
  (10 tests) and "BLB8f part 3: card text".

### Bloomburrow group BLB8f part 2: nine multicolor and colorless cards (2026-12-26)

Baylen, the Haymaker; Clement, the Worrywort; Gev, Scaled Scorch; Helga,
Skittish Seer; Kastral, the Windcrested; Vren, the Relentless; Zoraline,
Cosmos Caller; Heirloom Epic; and Tangle Tumbler (docs/bloomburrow.md,
"BLB8f: multicolor and colorless, part 2"). None are in the Commander decks.

- `manaAbility.tapPermanents` (Baylen: "Tap two untapped tokens you control:
  Add one mana of any color"): the tokens are the action's `costCards`, any
  two of `costPool`; the board asks which tokens, then the color.
  `manaTapPermanentsPool` (typerules) lists them. The computer doesn't use it
  on its own.
- `cost.tapCreaturesForMana` (Heirloom Epic): each creature in `costCards`
  pays {1} of the ability's generic mana (`manaTapCreatureCandidates`); the
  legal actions list each count with `costPool`, and the board asks how many
  and which.
- `PutFromHand` takes `counters`/`counter` (Kastral's finality counter);
  `alsoFromGraveyard` no longer implies tapped (Worldsoul's Rage has
  `entersTapped` now).
- Counts `OpponentsWhoLostLifeThisTurn` and
  `CreaturesExiledUnderOpponentsControlThisTurn`, the latter from the new
  `GameState.creaturesExiledThisTurn` (redacted as `copy`, cleared each
  turn).
- Mana restriction `bigOrXCreatureSpell` (Helga), with its board title.
- The computer's planner uses granted creature-spell-only mana (Clement's
  Frogs) for creature spells.
- Token `rat-token-vren` (TBLB 13), moved from `pending-tokens.json` into
  `scryfall.json`.
- Narration: the "tap N untapped ... you control" cost, Heirloom Epic's
  rider, "this Vehicle becomes an artifact creature", ward—pay life, granted
  mana abilities, "enter with an additional +1/+1 counter for each",
  "If a creature an opponent controls would die, exile it instead", "creature
  spell with mana value N or greater", "lesser mana value" targets, and a
  paid trigger whose reflexive trigger says "When you do" itself.
- BLB8a-f: 5 left (part 3 of the multicolor and colorless cards).
- Tests: `blb-set-cards.test.ts`, "BLB8f part 2: multicolor and colorless"
  (14 tests) and "BLB8f part 2: card text".
  The mana-ability sweep (`mana-abilities.test.ts`) lists Baylen with the
  cards whose mana needs more than its setup (two untapped tokens).

### Bloomburrow group BLB8f part 1: 19 multicolor and colorless cards (2026-12-26)

The five Mentors (Burrowguard, Fireglass, Lilysplash, Plumecreed,
Starseer), the six hybrid-cost cards (Cindering Cutthroat, Head of the
Homestead, Moonrise Cleric, Pond Prophet, Seedpod Squire, Tempest Angler),
Dreamdew Entrancer, Finneas, Lunar Convocation, Mabel, Short Bow,
Fountainport Bell, Barkform Harvester and Three Tree Mascot
(docs/bloomburrow.md, "BLB8f: multicolor and colorless, part 1"). None are
in the Commander decks.

- The hybrid cards' costs, left out at import, are read from the cards.
- A paid mana ability with `noTap` (Three Tree Mascot): no tapping, usable
  tapped or summoning sick; `oncePerTurn` works on paid abilities
  (`paidManaTimes`). Paid mana actions are listed by one helper,
  `paidManaActions` in `legal.ts`; the computer's planner
  (`paidManaSources`) uses the ones without {T} even when tapped.
- `ExileTopCardToPlay` with `chooseOneToPlay` and the choice
  `playOneExiled` (Fireglass Mentor), with the computer's pick and the
  board's label.
- Trigger condition `ifYouLostLifeThisTurn` (Lunar Convocation's "gained
  and lost life").
- Tokens: `bat-token-blb` (TBLB 10) and `cragflame-token` (TBLB 26), moved
  from `pending-tokens.json` into `scryfall.json`.
- Narration: characteristic-defining P/T, exile-and-return counters, "if you
  control that creature", total power, "that's a token or a Rabbit",
  supertypes in filters ("basic land card"), Fountainport Bell's search,
  Fireglass Mentor, and the life conditions on triggers.
- BLB8a-f: 14 left (parts 2 and 3 of the multicolor and colorless cards).
- Tests: `blb-set-cards.test.ts`, "BLB8f part 1: multicolor and colorless"
  (18 tests) and "BLB8f part 1: card text".

### Bloomburrow group BLB8e part 2: the last four green cards (2026-12-26)

For the Common Good, Innkeeper's Talent, Keen-Eyed Curator and Mistbreath
Elder (docs/bloomburrow.md, "BLB8e: green, part 2"). None are in the
Commander decks. The green cards are done.

- Static `doubleCountersYouPut` (Innkeeper's Talent level 3):
  `countersYouPutMultiplier` in `state.ts`, applied in `addCounters` (after
  any "that many plus one") and in the new `givePoison`, which infect,
  toxic, GivePoison and proliferate now share. `addCounters` without a `by`
  counts as put by the permanent's controller (rule 122.6a).
- Static `ifCount` (a count condition) and the count
  `CardTypesAmongCardsExiledWithThis` (Keen-Eyed Curator); `validate.ts`
  checks both new static fields.
- Narration for all four, and "Otherwise, ..." for effects with
  `ifChose: 'none'`.
- decisions.md: "2026-12-26: Innkeeper's Talent's doubling".
- BLB8a-f: 33 left (the multicolor and colorless cards).
- Tests: `blb-set-cards.test.ts`, "BLB8e part 2: green" (7 tests) and
  "BLB8e part 2: card text".

### Bloomburrow group BLB8e part 1: 17 green cards (2026-12-26)

Clifftop Lookout, Druid of the Spade, Fecund Greenshell, Hazardroot
Herbalist, Heaped Harvest, High Stride, Hivespine Wolverine, Hunter's Talent,
Lumra, Bellow of the Woods, Overprotect, Polliwallop, Stickytongue Sentinel,
Stocking the Pantry, Sunshower Druid, Three Tree Scribe, Treeguard Duo and
Valley Mightcaller (docs/bloomburrow.md, "BLB8e: green, part 1"). None are in
the Commander decks. Part 2 is For the Common Good, Innkeeper's Talent,
Keen-Eyed Curator and Mistbreath Elder.

- Filter: `toughnessGreaterThanPower` (layered; `validate.ts` knows it).
- Effects: `elseToHand` on PutTopCardIfLand ("Otherwise, put it into your
  hand"); the `supply` counter.
- Fix: "damage equal to twice its power" ignored the amount's `times` (and
  `plus`) when a creature dealt damage equal to its power (Polliwallop dealt
  its creature's power once).
- Fix (hidden information): "look at the top card of your library" told
  every player which card it was. The CardRevealed event gains `lookedAt`,
  and `filterEventsFor` drops it for everyone but its player, in local and
  online games alike. Explorer's Scope gains this too; Summon: Esper Maduin's
  chapter I says "reveal", so its effect has `revealTop` and stays public
  (`validate.ts` allows `revealTop` on PutTopCardIfLand; the part 62 test of
  its message now expects the new wording). The game log reads "You look at
  ..." for a look.
- Narration: "reveal ... until you reveal a land card ... in a random order",
  "As long as you control a token / ten or more lands", "if that creature is
  a token", "When this enters and when you sacrifice it", "target creature
  you control deals damage equal to (twice) its power to target creature ...",
  "+X/+X, where X is the number of creatures you control", "Whenever you put
  one or more +1/+1 counters on a creature you control", "return all land
  cards from your graveyard", and the look's own filter and destination
  ("reveal the top card ... if it's a permanent card, put it into your hand").
- BLB8a-f: 37 left.
- Tests: `blb-set-cards.test.ts`, "BLB8e part 1: green" (18 tests, one of
  them the hidden-information check; it fails without the filter) and "BLB8e
  part 1: card text".

### Bloomburrow group BLB8d part 2: the last six red cards (2026-12-25)

Artist's Talent; Blacksmith's Talent; Dragonhawk, Fate's Tempest; Reptilian
Recruiter; Sunspine Lynx; Valley Flamecaller (docs/bloomburrow.md, "BLB8d:
red, part 2"). None are in the Commander decks. The red cards are done.

- Statics: `damagePlus` ({ amount, sources?, noncombat?, toOpponents? },
  applied after every doubling, `damagePlusFor` in `state.ts`; Tomik, Izzet
  Sparkmage's `noncombatDamageToOpponentsPlusOne` became one),
  `playersCantGainLife` and `damageCantBePrevented`.
- Effects: `perPlayerMatching` on DealDamage (Sunspine Lynx),
  `attachPreviousTarget` on Attach (Blacksmith's Talent: the Equipment is the
  target slot before the creature's), `orIfYouControl` beside
  `ifPreviousTargetPowerAtMost` (Reptilian Recruiter), and `keepExiledToPlay`
  on CreateDelayedTrigger with the amount `{ of: 'stillExiledThisWay' }`
  (Dragonhawk; ExileTopCardToPlay records `Resolving.exiledTopToPlay`).
  `validate.ts` knows the new amount. Redaction: both new id lists sit inside
  `resolving` and `delayedTriggers`, already rewritten per player.
- Fix: "each matching" statics with the `yourTurn` condition applied on every
  turn (Memorial Team Leader's +1/+0 stayed on during opponents' turns).
- Fix: `untilFires` delayed triggers were dropped at the end of the turn
  they were made (Mana Sculpt cast on an opponent's turn never added its
  mana); cleanup keeps them now.
- Sword token (TBLB 28) in `tokens.json` and the Scryfall cache.
- Narration for all of the above; a Class's abilities read in level order.
- decisions.md: "2026-12-25: The order of damage increases".
- BLB8a-f: 54 left.
- Tests: `blb-set-cards.test.ts`, "BLB8d part 2: red" (12 tests) and "BLB8d
  part 2: card text".

### The priority label shows yours only when you can act (2026-12-24)

User report: the phase bar's gold "You have priority" flashed about once a
second while the game moved on. The engine hands you priority at each step,
and the board passed it for you at once when you had nothing to do, but the
label lit up for every one of those moments (it followed `pending.player`).
It now follows the prompt's "Your move" (`yourMove`: the game is waiting on
you). While the game passes priority for you, the label fades out in place
(0.25 s, no layout shift); another player's priority or decision is still
named. `priorityLabel` in `client/src/game/turnSteps.ts`, used by
`PhaseTrack` in `Game.tsx`; tests in `client/test/turn-steps.test.ts`.
Checked on the dev board (`preview.html`, 2 players, 40 s of play): the gold
label was showing 21 times while the game wasn't waiting on you before, and
0 times now.

### Bloomburrow group BLB8d part 1: 19 red cards (2026-12-24)

19 of the set's 25 red cards (docs/bloomburrow.md, "BLB8d: red, part 1"):
Agate Assault, Alania's Pathmaker, Brambleguard Captain, Brazen Collector,
Conduct Electricity, Festival of Embers, Frilled Sparkshooter, Harnesser of
Storms, Hearthborn Battler, Hired Claw, Kindlespark Duo, Might of the Meek,
Playful Shove, Rabid Gnaw, Raccoon Rallier, Stormsplitter, Take Out the
Trash, War Squeak and Flamecache Gecko. None are in the Commander decks.

- "If an opponent lost life this turn": `opponentLostLifeThisTurn` in
  `state.ts`, used by the activation condition `ifOpponentLostLifeThisTurn`
  (Hired Claw), the intervening trigger condition of the same name
  (Flamecache Gecko) and the card field `entersWithCountersIf:
  'opponentLostLifeThisTurn'` (Frilled Sparkshooter; `entryCounters` applies
  it to cards, tokens and copies as they enter). `validate.ts` checks the new
  field.
- Fix: a token copy made from the source's last known information (the
  offspring path, also Stormsplitter's) now keeps `exileAtEndStep`.
- Narration: one-color mana ("add {R}", "add {B}{R}", mana kept until end of
  turn), "+X/+0 where X is this creature's power", "noncreature or Otter
  spell", "their second spell each turn", "one or more Lizards you control",
  "discard a card" costs, "Activate only as a sorcery", Festival of Embers'
  statics and Frilled Sparkshooter's counter. Other cards with those shapes
  read better too.
- The group table's BLB8a-f count is now 153 (Flamecache Gecko had been
  counted under red and multicolor); 60 are left.
- Tests: `blb-set-cards.test.ts`, "BLB8d part 1: red" (17 tests) and
  "BLB8d part 1: card text".

### Speed: faster games and a parallel check (2026-12-23)

Games had become about three times slower as the sets grew: the engine works
out each card's current characteristics from every static ability in play,
and legal actions, the AI and state-based actions asked for the same card's
characteristics thousands of times on one unchanged state.

- Engine: `readOnly(s, fn)` (`engine/src/querycache.ts`) keeps each card's
  `currentDefinition` and `characteristics` for state `s` while `fn` runs.
  `getLegalActions`, each AI decision (`basicAi`), trigger targets
  (`triggerTargetOptions`), possible attackers (`attackersFor`) and the
  state-based checks use it. State-based actions now check toughness,
  loyalty, attachments and Roles first and then act (rule 704.3), making a
  check again only after an earlier one changed something; the legend rule
  and the "as this enters, choose" checks skip permanents whose printed or
  copied card has no such rule.
- Every move is unchanged: 30 games compared with the code before (Starter
  Kits and the built Commander precons, 2-4 players, AI and random bots) play
  the same action by action. `NEXUS_VERIFY_QUERY_CACHE=1` recomputes every
  kept answer, compares it and checks the state is unchanged; 19 games played
  that way found nothing.
- Timing: those 30 games took 4,766 s before and 410 s now. A 111-turn
  3-player AI game took 2,045 s and now 33.5 s; one 4-player AI game alone,
  22.9 s and now about 5 s. `npm run check` takes about 8 minutes (465 s;
  about 77 minutes before) and `npm run fuzz -- --games 20` 83 s (453 s).
- Tests: the fuzz games are split into six files, `fuzz-{2,3,4}p-{random,ai}.test.ts`
  (shared code in `fuzz-games.ts`, the same 12 games and seeds each), so they
  run side by side instead of one after another; `fuzz.test.ts` keeps the
  replays and the AI-beats-random test. The draft and draft-event tests get
  explicit time limits (they passed vitest's default 5 seconds under load).

### Bloomburrow group BLB8c: the 24 black cards (2026-12-23)

The set's 23 remaining mono-black cards and Wick, the Whorled Mind are built
(docs/bloomburrow.md, BLB8c). None of them are in the Commander decks.

- Engine: the counts `CreatureCardsYouOwnInExileAndGraveyard` (not face-down
  exiled cards), `OpponentsWithOneOrFewerCardsInHand` and
  `BlightCountersOnThis` (last known counters once it has left); the trigger
  condition `ifActivePlayerHandAtMost`; the effect fields `exileInstead`
  (`Sacrifice` and `Discard`, and on the choice), `ifPreviousTargetLostLifeThisTurn`,
  `ifYouControlNone`, `ifMilled` (`ReflexiveTrigger`; the resolution counts
  `milledCount`) and `repeat` (`LoseLifeUnlessSacrificeOrDiscard`: a
  `punisherQueue` on the resolution asks one player and one repetition at a
  time); the static `baseToughness`, applied in layer 7b in timestamp order
  with the other base power/toughness effects; the cost reduction
  `perSacrificedX`; `ChooseCounterRecipients` with `exactly`; and the Snail
  token (TBLB 14).
- AI: Rottenmouth Viper's optional sacrifices count as a cost when it weighs
  the cast (as Plumb the Forbidden's do).
- Client: "or one nonland card instead" for Bandit's Talent's discard, "to
  exile from your hand" for Ruthless Negotiation, and "sacrifice which
  permanent" for a sacrifice that isn't only creatures.
- Narration (77 older cards' text improved too): "discards two cards unless
  they discard a nonland card" (Thirst for Knowledge too), "exiles a card
  from their hand", "exiles an enchantment they control", "reveals their
  hand, you choose a nonland card from it, and they discard that card"
  (Grief, Render Speechless, Null Summoner, Poison the Waters and others,
  which read "discards a card" before), "If they lost life this turn ...
  Otherwise ...", "if this spell was cast from a graveyard" (all flashback
  riders: Retrieve the Esper, The Final Days, Sevinne's Reclamation and
  more), "if you don't control a Snail", "At the beginning of each
  opponent's upkeep" (Lorehold, the Historian read "your upkeep"), "draw a
  card for each opponent who has one or fewer cards in hand", "-X/-X until
  end of turn, where X is ..." (Cloud of Darkness, Rinoa Heartilly and
  Moonshaker Cavalry read "+0/+0"), "X (the number of other Squirrels, Bats,
  Lizards, and Rats you control)" (Torgal, Choco, Alibou, The Ur-Sphinx read
  "that many"), "that was dealt damage this turn" (Qutrub Forayer), "Whenever
  you gain or lose life during your turn" (Wax-Wane Witness), "Whenever this
  enters or attacks" for triggers on `self` (Syr Vondam, Archon of Cruelty,
  Haliya and more), affinity ("for each Lizard you control"; Thought
  Monitor, Emry, Thrumming Hivepool, Tomik), Rottenmouth Viper's additional
  cost, base toughness, keywords joined with "and" ("lifelink and
  indestructible"), "another" and "an" for sacrifices ("sacrifice another
  creature", "sacrifices an enchantment"), counts by name ("cards in your
  graveyard", "the amount of life you gained this turn"), and ability
  costs that name what they sacrifice ("sacrifice a Snail", "sacrifice a
  Food", "sacrifice an artifact").
- Not exact: Bandit's Talent's level 2 condition isn't checked again on
  resolution (the existing intervening-"if" row in docs/decisions.md).
- Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8c: black" (21
  tests) and "BLB8c: card text".

### Bloomburrow group BLB8b part 2: the last six blue cards (2026-12-23)

Dour Port-Mage, Eluge, the Shoreless Sea, Long River Lurker, Mockingbird,
Portent of Calamity and Wishing Well are built, so all 28 of BLB8b's blue
cards are (docs/bloomburrow.md, BLB8b part 2).

- Engine: the trigger field `leavesNotTo` ("leave the battlefield without
  dying"); flood and coin counters; `AddCounters` with
  `subtypeWhileCounter` ("It's an Island in addition to its other types for
  as long as it has a flood counter on it": `CardInstance.subtypesWhileCounter`,
  redacted as `copy`, cleared on a zone change and part of last known
  information); the count `LandsYouControlWithFloodCounters` and the
  `spellCostReduction` fields `firstInstantOrSorcery` and `colorOrGeneric`
  (Eluge's {U}, or {1}); `entersAsCopyManaValueAtMostSpent` and
  `entersAsCopyExcept` (Mockingbird); `LookAtTopPutMatching` with
  `lookTo: 'exile'` and `castOneFreeIfExiledAtLeast` (Portent of Calamity,
  through Atraxa's one-per-type choice and Abstract Performance's
  `castOneFree`, now with a `castPool`); and the filter
  `manaValueEqualsSourceCounters` (Wishing Well, with last known counters if
  the Well has left).
- Delayed triggers that follow a kept target (`keepPreviousTarget` with
  `onlyKeptSubject`) now remember the target's object (`subjectObject`): a
  creature that left and came back is a new object and no longer triggers
  them (Long River Lurker; Stensian Sanguinist too). `DamageDealt` events
  always carry `sourceObject`, so a creature that dies in the same damage
  step still counts. A one-or-more delayed trigger triggers once per event.
- Client: the look-at-top panel says "exile" for Portent of Calamity.
- Narration: "leave the battlefield without dying", "Whenever that creature
  deals combat damage this turn", "Whenever this enters or attacks" for an
  enters ability and an attacks ability that do the same thing (Primeval
  Titan, Sun Titan and 12 more), "another target creature" for one target,
  "you may have this creature enter as a copy" (Altered Ego, Phyrexian
  Metamorph, Cursed Mirror), "other Frogs you control have ward {1}"
  (Bronze Guardian's artifacts too), count-based power and toughness
  (Harmonious Grovestrider, Multani, Cosmogoyf), and Atraxa's "for each card
  type, you may put a card of that type into your hand".
- Not exact: Eluge's reduction doesn't reduce hybrid or Phyrexian {U}
  symbols (docs/decisions.md).
- Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8b part 2: blue"
  (8 tests).

### Bloomburrow group BLB8b part 1: 22 blue cards (2026-12-23)

22 of the set's 28 remaining blue cards are built (docs/bloomburrow.md,
BLB8b). Part 2 is Dour Port-Mage, Eluge, Long River Lurker, Mockingbird,
Portent of Calamity and Wishing Well.

- Engine: the statics `cantBeBlockedByPowerAtLeast` (Azure Beastbinder) and
  `yourNoncreatureSpellsHaveFlash` (Valley Floodcaller); `LoseAllAbilities`
  and `SetBasePT` "until your next turn" (`CardInstance.lostAbilitiesUntilTurnOf`,
  redacted as `copy`); the cost reduction
  `ifTargetsAttackingOrTappedCreature` (Dire Downdraft);
  `entersTappedUnless.yourTurn` (Eddymurk Crab); the activation condition
  `ifSourcePowerAtLeast` (Kitsa); the trigger condition
  `ifAnotherCreatureEnteredThisTurn` with a per-player count of creatures
  that entered this turn (`PlayerState.creaturesEntered` and
  `creaturesEnteredTurn`, redacted as `copy`; Waterspout Warden); and the
  effect field `amountIfYouControl` (Dazzling Denial).
- Tokens: the Otter (1/1 blue and red, prowess, tblb 25).
- Card validation: the new cost-reduction condition.
- Narration: spell cost reductions ("This spell costs {1} less to cast if you
  control an Otter", "... for each instant and sorcery card in your
  graveyard", "... if it targets an attacking or tapped creature"); "This
  creature enters tapped if it's not your turn"; "can't be blocked by
  creatures with power 2 or greater (or less)"; "You may cast noncreature
  spells as though they had flash"; "until your next turn"; "pays {2}" with
  the mana symbol; "copy target instant or sorcery spell you control. You may
  choose new targets for the copy"; "Activate only if this creature's power
  is 3 or greater"; "their owners' hands"; "two target creatures controlled by
  different players"; "exile target creature you control, then return it to
  the battlefield under its owner's control" (no longer "(front face up)");
  "target creature's owner puts it on their choice of the top or bottom of
  their library"; "if it's a creature" and "if that creature is a Bird,
  Frog, Otter, or Rat"; "if this spell was cast from anywhere other than your
  hand"; "Whenever you attack" (without "with 1 or more creatures");
  "Whenever you cast an instant or sorcery spell"; "another nontoken Bird you
  control"; "attacking creature with power 3 or less"; "artifact, creature,
  or planeswalker"; "Birds, Frogs, Otters, and Rats you control ... Untap
  them"; "an Otter token" (a or an); and a noncreature permanent's "Whenever
  a creature you control enters" (not "this or another creature").

Tests: `blb-set-cards.test.ts` (BLB8b part 1, 20 tests).

### Bloomburrow group BLB8a: the white cards (2026-12-23)

The set's 22 remaining white cards are built (docs/bloomburrow.md, BLB8a).

- Engine: gaining a Class level records a `ClassLevelGained` event, and a
  `{ when: 'ClassLevelGained', classLevel: N }` trigger is "when this Class
  becomes level N" (Builder's Talent, Caretaker's Talent). New: the count
  `OpponentsWithMoreLife` (Beza), the static condition `lostLifeThisTurn`
  (Essence Channeler), the trigger condition `ifGainedOrLostLifeThisTurn`
  (Star Charter), the filter `manaValueLessThanSubject` (Jackdaw Savior), the
  effect condition `ifPreviousTargetPowerAtMost` with last known power
  (Driftgloom Coyote), and `returnCounter` for a card exiled until the next
  end step (`CardInstance.returnFromExileCounterKind`, redacted as `copy`;
  Salvation Swan's flying counter).
- Tokens: the Wall (0/4 defender, tblb 4).
- Card validation: a ClassLevelGained trigger needs `classLevel` (2 or
  more); `returnCounter` goes with `returnCounters`; the new static
  condition.
- Narration: "Level 2 —" before a Class's level abilities (Scavenger's
  Talent's test now expects it); "if an opponent controls more lands than
  you" and the other comparisons; "if that creature had power 2 or less"; "if
  this is the second time this ability has resolved this turn"; "if you
  control a Rabbit"; "while you control a token"; "during your turn"; "if you
  gained or lost life this turn"; "Whenever this creature or another Rabbit
  you control enters"; "up to one other target creature"; "target creature
  you control without flying"; "attacking, blocking, or tapped creature";
  "another target creature card with lesser mana value"; "tokens you
  control"; "Other Rabbits, Bats, Birds, and Mice you control"; static
  keywords ("has flying and vigilance", "enchanted creature gets +1/+0 and
  has flying"); and the end-step return with its counter.
- Not exact: an exiled card returned at the next end step comes back
  without using the stack and gets its counter after it enters (a new row
  in docs/decisions.md; Ennis and Parting Gust work the same way).

Tests: `blb-set-cards.test.ts` (BLB8a, 21 tests).

### Bloomburrow group BLB7: Threshold and the Seasons (2026-12-23)

The five Season pawprint spells and the set's seven threshold cards are
built (docs/bloomburrow.md, BLB7).

- Engine: `chooseModes.pawprints` gives each mode its {P} cost, and `max`
  is then the {P} total ("choose up to five {P} worth of modes", rule
  700.2h). `modeSpend` (stack.ts, exported) totals a choice; the legal casts
  and the cast check both use it, so the Seasons list 15 ways to choose and
  an over-budget choice is rejected.
- `ChooseCardType` (`cardTypes`, the answer in the resolving spell's
  `chosenCardType`) and Destroy's `ofChosenCardType`: Season of Gathering.
- `CreateDelayedTrigger` with `throughYourNextTurn`: the trigger lasts until
  the cleanup of its controller's next turn (Season of the Bold).
- `ActivatedSpec.onlyOnce`: "activate only once", recorded like exhaust, so
  a permanent that leaves and returns can activate it again
  (Thought-Shucker).
- A `chooseOne` AddCounters choice can mark its card for the next effect
  (`markPrevious`), so "put a +1/+1 counter on a creature you control. It
  gains vigilance and trample" reaches the chosen creature.
- Mind Drill Assailant's data had no mana cost (uncastable); it now has
  {2}{U/B}{U/B}.
- Card validation: pawprints need one cost of at least 1 per mode;
  ChooseCardType needs two or more types; `ofChosenCardType` and
  `throughYourNextTurn` only on the effects that read them.
- Board: a mode that may be chosen more than once gets a −/count/+ row, and
  the Seasons' prompt says "N of 5 {P} chosen" (`modesKey` and `canAddMode`
  in `game/choices.ts`, test `mode-choice.test.ts`). Moment of Reckoning's
  repeated modes can now be picked on the board too.
- Narration: the Seasons' "{P} — ..." modes; static "gets +N/+N", "creatures
  your opponents control get -1/-0", "can't be blocked" and "for each other
  Rat you control", with threshold's "as long as there are seven or more
  cards in your graveyard"; threshold on triggers and on Thought-Shucker's
  ability; "then discard a card unless ..."; "a tapped Treasure token"; "an
  indestructible counter"; "return each nonland nontoken permanent to its
  owner's hand"; "draw cards equal to the greatest power among creatures you
  control"; "draw a card for each creature that died under your control this
  turn"; "tapped and attacking".
- Computer: Season of Gathering's card type goes to whichever costs its
  opponents more.

Tests: `blb-set-cards.test.ts` (BLB7, 12 tests) and `mode-choice.test.ts`
(2 tests).

### Bloomburrow group BLB6: Expend (2026-12-22)

Expend is in, with the set's ten expend cards and the Commander decks'
Pyreswipe Hawk and Trailtracker Scout (docs/bloomburrow.md, BLB6).

- Engine: each player's `manaSpentOnSpellsThisTurn` adds up the mana
  actually spent casting spells (`payMana`'s total, so life paid for
  Phyrexian mana isn't counted), cleared as each turn starts. The
  `SpellCast` event carries `spentBefore`; a `YouExpend` trigger with
  `expend: N` fires when a spell takes the total from below N to N or more,
  so each threshold triggers once a turn and one big spell can pass several.
  Abilities, copies and free casts spend no mana on a spell.
- 'stash' counters (Hoarder's Overflow). `{ of: 'sourceCounters' }` reads
  the counters the source had as it left the battlefield when it's gone
  (rule 608.2h): Hoarder's Overflow is sacrificed to pay for its own draw.
- Junkblade Bruiser's data had no mana cost (so it was uncastable); it now
  has {3}{R/G}{R/G}.
- Craterclaw Colossus and Aerid Konstrari (Reality Fracture) put a count
  where the engine expected a number for "+X/+0" (the power read as text);
  both now use `amount` with `powerFromAmount`, and validation rejects a
  non-number `power` or `toughness` on `ModifyPT`.
- Narration: "Whenever you expend N"; "add {R} or {G} for each Raccoon you
  control"; "+X/+0 until end of turn, where X is ..."; "exile the top two
  cards of your library; until the end of your next turn, you may play
  them"; "gain control of ... for as long as you control this creature";
  "draw cards equal to the number of stash counters on this"; "target
  creature you control"; "all Raccoons you control".
- Computer: Byway Barterer's "you may discard your hand. If you do, draw two
  cards" only with two cards or fewer in hand; Hoarder's Overflow's ability
  is scored with its stash counters and the hand it throws away.

Tests: `blb-set-cards.test.ts` (BLB6, 9 tests: expend counting once a turn,
ability mana and {0} spells not counting, opponents' spells, the next turn,
several thresholds at once, and each card) and `fra-cards.test.ts`
(Craterclaw Colossus, Aerid Konstrari).

### Bloomburrow group BLB5, part 2: Bonecache Overseer, Scavenger's Talent, Osteomancer Adept, Ygra, Sugar-Coat (2026-12-22)

- Bonecache Overseer: each player's `cardsLeftGraveyard` ({turn, count},
  from every move out of a graveyard) and `sacrificedFoodTurn` (set when a
  Food is sacrificed) back the activated ability's new
  `ifCardsLeftGraveyardOrFoodSacrificed` condition.
- Scavenger's Talent (a Class): an optional `Sacrifice` with `exactly` asks
  for exactly that many or none (`noneOrMax`), and nothing when there are
  fewer; `ReturnToBattlefield` chosen on resolution now puts its `counters`
  (a finality counter here) on the returned creature.
- Osteomancer Adept: the effect `ForageCastFromGraveyard` sets the player's
  `forageCastTurn`; legal actions then offer creature cards in their
  graveyard as `CastSpell` with `forageCast`, one way per Food and one for
  three other graveyard cards (`costPool`). The cast pays forage as well as
  the mana cost and the creature enters with a finality counter. Creature
  cards whose own costs choose cards can't be cast this way yet
  (docs/decisions.md).
- Ygra, Eater of All: the static `otherCreaturesAreFoodArtifacts` (applied
  after the other card-type effects and before Ragost's, each Ygra's granted
  ability in timestamp order against "loses all abilities"); "Ward—Sacrifice
  a Food" is Emrakul's `CounterUnlessSacrifice` with a `filter` (and it now
  does nothing against a spell that can't be countered); "whenever a Food is
  put into a graveyard from the battlefield" is a `Dies` trigger on Foods.
- Sugar-Coat: the existing `setCardTypes`, `addSubtypes`, `setColors`,
  `losesAllAbilities` and `grantsActivated` statics, enchanting a creature or
  a Food.
- Last known information: a permanent leaving the battlefield keeps its
  `lastDefinition` whenever its subtypes differ from its card's (a creature
  that was a Food, a Darksteel Mutation Insect), not only for copies,
  transformed cards and added subtypes.
- Computer: it pays Scavenger's Talent's level 3 with spare tokens only for
  a creature card worth more than they are, and counts the creature it gives
  up for a "sacrifice this creature: gain life" ability (Ygra's grant).
- Board: a creature castable by foraging opens the forage menu, with "Cast it
  without foraging" when another permission also allows the cast.
- Card text: Bonecache's condition and Camellia's forage cost in ability
  text; ward "an opponent controls" and "sacrifices a Food"; "target player
  mills 2"; "whenever you sacrifice a permanent"; "sacrifice three other
  nonland permanents"; "with a finality counter on it"; "whenever a Food is
  put into a graveyard from the battlefield"; Ygra's and Sugar-Coat's
  statics.
- Tests (`blb-set-cards.test.ts`, "BLB5, part 2", 11 tests): each card, the
  level 3 choice (exactly three or none, nothing asked with fewer), forage
  casting by three cards and by a Food, the permission ending with the turn,
  the online alias round trip for the cast's graveyard pool, Ygra's ward
  paid and declined, and the computer's choices.

### Bloomburrow group BLB5, part 1: Forage and Food (2026-12-22)

- Forage (rule 701.61, "exile three cards from your graveyard or sacrifice a
  Food") is `engine/src/forage.ts`: `canForage`, `forageWays`,
  `forageProblem` and `payForage`. As an effect it's `Forage` with the
  `forage` card choice (a Food, exactly three graveyard cards, or none if
  optional); as a cost it's `cost.forage` (activated), `additionalCost.forage`
  (spells, with `orMana`) and `manaAbility.paidForage` (Thornvault Forager).
  Paying it makes a `Foraged` event; "whenever you forage" is the
  `YouForage` trigger.
- Legal actions list one way per Food and one for three graveyard cards,
  with the whole graveyard as `costPool` (now on `ActivateAbility` and
  `ActivateManaAbility` too, which also takes `costCards`).
- Built 13 cards: Feed the Cycle, Bushy Bodyguard (offspring token TBLB 20),
  Curious Forager, Thornvault Forager, Treetop Sentries, Camellia, the
  Seedmiser (Squirrel token TBLB 23), Corpseberry Cultivator (its hybrid cost
  {1}{B/G}{B/G}, missing since import, from the card), Savor, Cache Grab (new
  `ifControlOrChoseSubtype`), Honored Dreyleader, Pawpatch Formation,
  Vinereap Mentor and Bumbleflower's Sharepot.
- Board: a forage cost opens a menu (sacrifice a Food, exile three cards
  picked one at a time, or pay {B} for Feed the Cycle); Thornvault's forage
  mana is in its mana menu. The computer forages with its least useful
  graveyard cards first; it doesn't use Thornvault's forage mana to pay.
- Fixed: "target creature with flying" (Pawpatch Formation, Sureshot Sower,
  Konstrari Charm) used a filter field the engine ignores, so any creature
  could be targeted; it's `withKeywords` now, and validation refuses the old
  field. The Forage effect briefly sat between Surveil and Scry in the
  resolver's switch; it has its own case.
- Card text: forage effects and costs, "when you do", "whenever you
  sacrifice one or more Foods", "for each other Squirrel or Food you
  control", "from among the milled cards" and "target creature with flying".
- Tests (`blb-set-cards.test.ts`, "BLB5, part 1: Forage and Food", 15
  tests): the forage choice (a Food, three cards, refused mixes, declining,
  nothing to forage), each card, forage as an effect, a spell cost, an
  activated cost and a mana-ability cost, Corpseberry counting each of them,
  the online alias round trip for the cost pool, and the computer's choice.

### Bloomburrow group BLB4: Valiant (2026-12-22)

- Valiant ("whenever this creature becomes the target of a spell or ability
  you control for the first time each turn") is the existing `BecomesTarget`
  trigger with `byYou` and `firstTimeEachTurn` (now for BecomesTarget too).
  Each object records the players whose spells and abilities targeted it this
  turn (`CardInstance.targetedThisTurn`, set as the targeting events are
  scanned; cleared on a zone change).
- Built the 9 valiant cards: Flowerfoot Swordmaster (with its offspring
  token, TBLB 1),
  Mouse Trapper, Nettle Guard, Whiskervale Forerunner (new
  `lookBattlefieldIfYourTurn`: on your turn the revealed card may go onto
  the battlefield, through the `battlefieldElseHand` choice), Emberheart
  Challenger, Heartfire Hero, Whiskerquill Scribe, Seedglaive Mentor and
  Veteran Guardmouse (its hybrid cost {3}{R/W}, missing since import, read
  from the card).
- Card text: "Valiant — Whenever this creature becomes the target …", "all
  creatures you control get" (was "gets", Valley Rally too), "you may
  discard a card and if you do, draw a card", and "until end of turn, you
  may play it" for an exile-to-play that lasts this turn (Urza too).
- Not exact yet (decisions.md): a copy of a spell doesn't make what it
  targets "become the target" (ward and valiant).
- Tests (`blb-set-cards.test.ts`, "BLB4: Valiant", 10 tests): the first
  spell or ability each turn only, an opponent's not counting, the next turn
  and a new object triggering again, an ability on an opponent's turn, and
  each card (Whiskervale on your turn and an opponent's, Heartfire's death
  damage to two opponents, the hybrid cost).

### Bloomburrow group BLB3, part 2: Gift (2026-12-21)

- Two more gifts: an extra turn (`gift: 'extraTurn'`, added to
  `extraTurns`) and an 8/8 blue Octopus (`octopus`, TBLC 14). Kitnap's "if
  the gift wasn't promised" is a condition on one instruction (`if:
  'giftPromised' | 'giftNotPromised'`, which reads the spell's promise or the
  permanent's `giftTo`).
- Fixed: after an extra turn, the normal turn order went on from the player
  who took it, so an opponent given an extra turn lost their own next turn.
  It now goes on from the player whose turn came before the extra turns
  (`GameState.normalTurnOf`, rule 500.7).
- "You control enchanted creature" is an Aura static (`controlAffected`):
  control changes as the Aura is attached (`attach()` in state.ts) and the
  state-based check ends it when the Aura leaves, phases out or is no longer
  attached, or hands it to the Aura's new controller (`controlWhile.attached`).
  Tractor Beam uses it now instead of a GainControl on its enters trigger.
- Built 6 cards: Starfall Invocation (`ReturnDestroyedThisWay` with a filter,
  and no longer offering tokens, which also fixes Zero Point Ballad), Kitnap,
  Coiling Rebirth, Cruelclaw's Heist (`exileChosen`, `castWhileExiled` on a
  chooser-picks discard), and the Peace Offering deck's Perch Protection
  (`phaseOutLands`, Bird token TBLC 11) and Octomancer. Peace Offering is
  60/100 built (part 1 also built four of its cards, which its count
  missed).
- The computer scores an Aura by whose permanent it goes on (a harmful one on
  an opponent's, a helpful one on its own), and counts an extra turn or an
  Octopus as a big gift.
- Card summaries: token names lose their set suffix ("4 bird tokens"), an
  instruction's gift condition is shown, a gift spell says what the promise
  adds or does instead, "target creature spell" and "creature token that
  entered the battlefield this turn" read their filters, and an Aura reads
  "enchanted" where its data says EquippedCreature.
- Tests (`blb-set-cards.test.ts`, "BLB3: Gift, part 2", 10 tests): each
  card with and without the promise, Kitnap's control before its trigger and
  after the Aura leaves or changes controller, Tractor Beam's control as it
  enters, the extra turn's order in 2 and 3 players with Perch Protection's
  phasing and protection, Octomancer's targets, the card summaries, and the
  computer's Kitnap.

### Bloomburrow group BLB3, part 1: Gift (2026-12-21)

- Gift (rule 702.174) is in: a card's `gift` (`card`, `food`, `tappedFish`,
  `treasure`) and `giftToken`. Each opponent still in the game is a separate
  way to cast it (`CastSpell.gift`, the legal actions list one per opponent,
  labelled "promising P2 a gift (a Food)"); the spell keeps the promise
  (`SpellItem.gift`, copies too). An instant or sorcery gives the gift as it
  resolves, before its other effects (a `GiveGift` effect put in front); its
  `giftEffects` replace its effects when promised, so targets follow the
  promise. A permanent keeps `giftTo` and gets "when it enters, if the gift
  was promised" (`ifGiftPromised`, also for its own abilities), with
  `lastSourceGiftTo` when it has left. The `GiftGiven` event narrates the
  gift and triggers "whenever you give a gift" (`GiftGiven` trigger).
- Built 19 cards: Crumb and Get It, Dawn's Truce, Dewdrop Cure, Jolly
  Gerbils, Parting Gust, Into the Flood Maw, Long River's Pull, Mind Spiral,
  Consumed by Greed, Nocturnal Hunger, Blooming Blast, Sazacap's Brew, Valley
  Rally, Wildfire Howl, Longstalk Brawl, Peerless Recycling, Scrapshooter,
  Wear Down and Starforged Sword. Part 2 (an extra turn and an Octopus as
  gifts, and Kitnap's "if the gift wasn't promised") comes next.
- Also new: player hexproof until end of turn (Dawn's Truce,
  `GainHexproofThisTurn`, `PlayerState.hexproofTurn`), "return it with a
  +1/+1 counter" for an exile that returns at the next end step (Parting
  Gust, `returnCounters`, `CardInstance.returnFromExileCounters`), and the
  Food token TBLB 27 (`food-token-blb`).
- A permanent spell cast as a token copy (Uldaros Theorix's permission) now
  keeps its offspring payment and gift promise on the token.
- The computer promises a gift when what the promise adds outweighs what
  the opponent gets; for Scrapshooter, when there is an artifact or
  enchantment of an opponent's to destroy.
- The card audit treats a gift spell's two effect lists as alternatives
  unless its text says "instead". Card validation checks gift, giftToken and
  giftEffects.
- Known approximation (decisions.md): Wildfire Howl's promised 1 damage and
  2 damage are two instructions, not one.
- Tests (`blb-set-cards.test.ts`, "BLB3: Gift", 23 tests): the cast offered
  per opponent (none for an eliminated one, none for yourself), each kind of
  gift, the gift before the other effects, every card with and without the
  promise, a copy giving the gift again, Scrapshooter's gift after it left,
  player hexproof only against opponents and only this turn, Parting Gust's
  return with a counter, the board label and log line, and the computer's
  choice.

### Bloomburrow group BLB2: Offspring (2026-12-21)

- Built 18 cards with offspring: Intrepid Rabbit, Warren Warleader, Finch
  Formation, Splash Lasher, Thundertrap Trainer, Darkstar Augur, Iridescent
  Vinelasher, Starscape Cleric, Thornplate Intimidator, Coruscation Mage,
  Manifold Mouse, Steampath Charger, Pawpatch Recruit, Rust-Shield Rampager,
  Tender Wildguide, and the Commander decks' Steelburr Champion, Agate
  Instigator and Prosperous Bandit. The plan listed 17 set cards; Flowerfoot
  Swordmaster moved to BLB4 (valiant) and Bushy Bodyguard to BLB5 (forage).
  What each does is in `docs/bloomburrow.md` (BLB2).
- New in the engine:
  - Offspring (rule 702.175): `CardDefinition.offspring` (its cost) and
    `offspringToken` (the printed 1/1 token whose image the copy shows).
    `CastSpell.offspring` pays it (legal actions offer both ways; the board
    labels the second "paying offspring {cost}"); the spell and then the
    permanent keep `offspringPaid` (redaction: `copy`). The engine adds the
    trigger (`cardface.ts`, `TriggerSpec.ifOffspringPaid`): a
    `CreateTokenCopy` with `copyBasePT: [1, 1]` and `copyLastKnown`, which
    copies the creature as it last existed if it has left the battlefield
    (rule 608.2h).
  - `LoseLifeUnlessSacrificeOrDiscard` (Thornplate Intimidator): the target
    opponent chooses to sacrifice a nonland permanent, discard a card, or lose
    the life (`chooseOption` with `forResolution: 'punisher'` and
    `lifeLoss`); only what they can do is offered. The computer gives up its
    least valuable card or permanent unless the life is cheap.
  - `CreateToken.attackingChosenDefender` (Warren Warleader): the token
    enters tapped and attacking; with more than one opponent its controller
    chooses which (`chooseDefender`, `entered`).
  - `ObjectFilter.notSubject`: "other than that creature" (Pawpatch Recruit).
  - 19 tokens: each card's printed offspring token (with the mana cost it
    prints) and the Rabbit `rabbit-token-blb` (TBLB 3).
- Still simplified (decisions.md): Warren Warleader's attacking Rabbit attacks
  a player, not a planeswalker or battle. Colorstorm Stallion, Leitmotif
  Composer and Scouring Swarm (built earlier) still copy themselves only while
  on the battlefield; offspring uses last known information.
- Tests: `packages/bots/test/blb-set-cards.test.ts` (19 more, 33 in all, one
  with the computer paying offspring). `cards.test.ts` counts the offspring
  tokens among the tokens with a printed mana cost.

### Bloomburrow group BLB1: the nine lands (2026-12-20)

- Built: the five Villages (Lilypad, Lupinflower, Mudflat, Oakhollow,
  Rockface), Fountainport, Hidden Grotto, Three Tree City and Uncharted Haven.
  What each does is in `docs/bloomburrow.md` (BLB1).
- New in the engine:
  - `ManaRestriction` `'creatureSpell'`: "Spend this mana only to cast a
    creature spell". The mana goes to `restrictedMana.creatureSpell`, and a
    creature spell can spend it (`spellManaRestrictions`). The mana pool's
    tooltip and a land's "add which mana?" menu say "only for creature
    spells". The computer's tap planner takes `forCreatureSpell` and uses a
    Village's colored mana for creature spells only.
  - `PlayerState.enteredSubtypes`: the subtypes of the permanents that
    entered the battlefield under each player's control this turn (a
    changeling: every creature type). `ActivatedSpec.ifSubtypeEnteredThisTurn`
    uses it (Lilypad Village's "activate only if a Bird, Frog, Otter, or Rat
    entered the battlefield under your control this turn"). Redaction: `copy`.
  - Two tokens: `fish-token-blb` (1/1 blue Fish, tblb 7) and
    `treasure-token-blb` (tblb 29), with their cached printings.
- Still simplified (decisions.md): Three Tree City's {2}, {T} isn't offered
  when you control no creature of the chosen type (it would add no mana).
- Tests: `packages/bots/test/blb-set-cards.test.ts` (14, one with the computer casting a creature with Village mana). `mana-abilities.test.ts`
  lists Uncharted Haven with the lands that need a color chosen first.

### Land Tax and other "if" triggers (user report, 2026-12-19)

- Land Tax searched for basic lands at every one of your upkeeps, even when
  no opponent controlled more lands. Cause: in `triggersOn`
  (`engine/src/triggers.ts`), step triggers ("at the beginning of your
  upkeep / end step") and several events (life loss, draws, attacks...)
  return early, before the checks of conditions about the game, so those
  conditions were skipped for them.
- Fix: those conditions moved into `conditionsHold`, which every trigger
  passes through. The same cause also hit three other built cards, now right
  too: Karmic Guide's echo (after paying it, it asked again each upkeep, and
  declining sacrificed it), Sothera, the Supervoid (it sacrificed itself at
  your end step even when every player controlled a creature), and
  Intermediate Chirography (its level 2 and 3 abilities worked at level 1).
- Still simplified (decisions.md): an intervening "if" isn't checked again
  when the ability resolves.
- Tests: `soc-cards.test.ts` (Land Tax with equal lands, and with one of two
  opponents ahead in a three-player game; echo not asked again after paying;
  Intermediate Chirography at level 1) and `eoe-set-cards.test.ts` (Sothera
  stays while every player controls a creature).

### Bloomburrow: the four Commander decks imported (2026-12-19)

- `import-precons.ts blc` imports Animated Army (Bello, Bard of the
  Brambles), Family Matters (Zinnia, Valley's Voice), Peace Offering (Ms.
  Bumbleflower) and Squirreled Away (Hazel of the Rootbloom) from MTGJSON with
  their exact lists: `blc-precons.json` (`BLC_PRECONS`) and `blc.json`, the
  133 cards no other file defines (7 built automatically). 128 of the decks'
  309 distinct cards are built; the rest are `notBuilt`. Card data, images
  and each deck's printings cached.
- Store: a Bloomburrow tab sells the four decks (precon price, saved as a
  deck). Collection: the Bloomburrow tab has a "Commander decks" group. The
  free starter choice takes each deck once it's fully built.
- Tests: `cards/test/blc-precons.test.ts` (the four decks, 100 cards each,
  every printing cached, legal Commander decks, a game starts with Hazel's
  own printing); `server/test/collection.test.ts` (the Store's Bloomburrow
  tab; the decks aren't starters yet).
- `bots/test/mana-abilities.test.ts` now has a 60-second limit: it walks
  every built mana card, and with the seven new ones it passed vitest's
  default 5 seconds on a busy machine (5.4 s; about 2 s alone).

### Bloomburrow: packs, the Collection binder and drafts (2026-12-19)

- Play and Collector Boosters from MTGJSON's print sheets, as Strixhaven's:
  `mtgjson-boosters.ts blb` saves `data/blb-boosters.json`; `BLB_POSITIONS`
  and `BLB_BOOSTERS` in `cards/src/boosters.ts` open them
  (`openSetPack('blb', ...)`), and the Pack odds screen reads the same sheets.
  A Play Booster is 14 cards (a Special Guest in 15 of 1000, a foil land in 1
  of 5); a Collector Booster is 15 with 12+ foils, three Booster Fun rares or
  mythics and a Commander card. See docs/bloomburrow.md.
- `booster-data.ts` can now fetch only named searches and merge them into
  `booster-cards.json` (`npm run scryfall:boosters -- blb blc tblb ablb "spg
  cn>=54 cn<=63"`), so a new set doesn't refetch the others: 847 Bloomburrow
  printings added (4,672 in all).
- The Collector Boosters' Commander cards include 18 borderless reprints that
  weren't defined yet (Karn, the Great Creator, Jace, the Mind Sculptor,
  Teferi, Time Raveler and others): the import now takes BLC 1-104, so they
  show with their images, marked Not built. Birds of Paradise was built
  automatically (321 Bloomburrow definitions, 6 built).
- Packs tab: Bloomburrow in the set choice (drawn pack fronts with Mabel,
  Heir to Cragflame and Maha, Its Feathers Night until there are photos).
  Collection: a Bloomburrow tab (main set, Booster Fun, Commander cards,
  Special Guests, tokens and art cards). Drafts: Bloomburrow in `DRAFT_SETS`.
- Tests: `boosters.test.ts` ("Bloomburrow boosters": every layout fills the
  positions card for card, Play and Collector contents, odds add up to 100%)
  and `draft.test.ts` (a Bloomburrow draft of six packs a seat).

### Bloomburrow: the main set imported (2026-12-18)

- The user's next set. BLB 1-281 imported from MTGJSON (`import-sets.ts blb`
  -> `blb-set.json`), with the cards its packs add: the Special Guests SPG
  54-63 and the Commander decks' new cards BLC 1-40. 303 new definitions: 254
  from the main set (its basics and reprints were defined already), 9 Special
  Guests (Swords to Plowshares was defined already) and 40 Commander cards.
  Five were built automatically (Brightblade Stoat, Shrike Force, Quaketusk
  Boar, Galewind Moose, Three Tree Rootweaver); the rest are `notBuilt` for
  now. Card data and images cached; the 40 token kinds they make are in
  pending-tokens.json. The importer now also skips cards the Strixhaven
  Commander decks define (soc.json). Plan: docs/bloomburrow.md (packs, the
  four Commander decks, then the card groups BLB1-BLB9 by mechanic: Gift,
  Offspring, Valiant, Forage, Expend and the Season pawprint spells are new to
  the engine).

### A steady table: the life totals and seats no longer jump (2026-12-18)

The user asked to smooth the life totals in four-player games, which jumped
when the bar above the seats appeared. Watching four-player games (the
computer playing, and with you answering your own prompts) showed what moved
the table:

- **The targeting bar's first appearance.** "Who targets what" has a row of its
  own in four-player games, which appeared the first time anything targeted
  and then stayed: every seat jumped (the top ones 44 px, the bottom ones and
  the life totals 22 px). Its place is now kept from the start, with a quiet
  "Who targets what shows here" (`.target-notice.empty`). In two- and
  three-player games it sits in the phase bar, where it shows its place from
  the start too.
- **A header growing a line.** The mana line under a player's hand size
  ("Tapped", "Floating") appeared the first time they tapped mana and pushed
  their hand of card backs and piles 18 px down. It is now always there, empty
  until then (`ManaLine` in `Zones.tsx`).
- **Everything else glides.** The life totals, player headers, hands of card
  backs, piles and command zones carry `data-glide`, and the table glides them
  (`Game.tsx`: a `BeforeCommit` snapshot and `glide` with `key: 'glide'`)
  whenever the layout around them changes, as the cards already did: a taller
  prompt (the mulligan question) that squeezes the seats, for one. A
  four-player seat that rescales to fit its cards glides them too
  (`FitBoard`). The stack panel measures its entries within itself
  (`spotsIn`/`glide` with `relative`), so they don't glide a second time when
  the life totals carrying it glide.
- **The four-player phase bar's buttons** (Pause, Key, Log) stood halfway
  between the step names and the settings button, so they shifted every time
  the step or priority text changed length. They now keep to the right.

Checked in a browser (four players, seed 11). Before: the life totals and
every seat jumped once (22-44 px), each header's hand of backs once (18 px),
and, in a 90-second run, the phase bar's buttons 11 times and the piles of a
seat rescaling to fit its cards up to 20 times. Now, after the first two
seconds (the web font loading), none of them jump. Battlefield and hand jumps
stay at 0 for two and four players, and the stack still fades with no replays.

Tests: `packages/client/test/table-steady.test.ts` (the pieces marked to glide,
the mana line there from the start, the targeting bar's place and the phase
bar's buttons) and `board-glide.test.ts` (a glide measured within its panel
doesn't move an entry a second time).

### Smoother casting: the life totals stay put, the stack fades and slides (2026-12-18)

The user asked for smoother casting, after the board and combat work.
Watching games with the computer playing both sides (seed 11) showed what was
rough. Casting follows the user's decision of 2026-11-10: no card flies to or
from the stack, and the cast card is shown at the left of the table.

- **The life totals stayed still only while the stack was empty.** The life
  square and the stack panel were one column centered on the table, so the
  square jumped 65-116 px up whenever anything went on the stack, and back
  down when it emptied. The stack now hangs below the square (`.hub-stack`,
  absolutely placed), so the square never moves (0 moves in two- and
  four-player games).
- **The hand closed gaps by jumping.** Playing or casting a card made the
  cards right of it jump left (49 jumps in a minute, up to 48 px). The hand
  now glides like the battlefield (`Hand` in `Zones.tsx`, with `glide`). The
  glide is added after each card's tilt, and the move is turned onto the
  card's own axes (`alongOwnAxes`), so a tilted card slides straight. Now 0
  jumps.
- **The stack panel popped in and out, and its entries replayed.** The panel
  now fades in with the first spell and out with the last one (`.stack`,
  `.stack.emptying`). An entry that resolves or leaves gives a last glow and
  fades where it was; then the entries below slide up into place (`StackView`
  in `Game.tsx`: the leaving entries, worked out while rendering, plus `glide`
  with `key: 'stack-item'`). An entry's arrival plays once: it used to replay
  whenever an entry became or stopped being the top, since `.stack-item.top`
  had its own animation.
- **The cast card rises in.** It scales and rises into place, and when a
  newer cast replaces it, the old one fades out as the new one comes in.
- `glide()` takes options now (`key`, the data attribute naming each element;
  `resize`, false for the hand and the stack, which glide by their top-left
  corner and never stretch).

Checked in a browser: life-total square moves 0 (it moved on every cast);
hand jumps 0 (49); stack entries fade with no replays; battlefield jumps stay
0 for two and four players.

Tests: `packages/client/test/board-glide.test.ts`: glides without resizing,
a tilted card's move along its own axes, stack entries gliding by their own
attribute, and the stack and cast styles (the panel hanging below the life
totals, an entry's arrival not replaying, leaving and emptying fades, the
replaced cast card fading).

### Smoother combat: hits land, creatures that die are seen dying (2026-12-18)

The user asked for smoother combat. Watching games with the computer playing
both sides showed what was rough: when creatures traded or a blocker died,
both cards just vanished (no lunge, no damage numbers: everything looked the
cards up on the battlefield, where they no longer were), and on any hit the
number popped up as the attacker started its lunge, before it arrived.

- **A creature destroyed by damage stays until the hit lands.** The session
  marks a card that leaves the battlefield in the same batch it was dealt
  damage (`CardMove.afterHit`). Its flying copy (`Flights.tsx`) first waits
  where the card was for `HOLD_MS` (about 0.7 s), still sideways if it was
  tapped, then flies to the graveyard, turning upright on the way. The copy
  carries `data-ghost`, so `strikeEl` (`boardEls.ts`) finds it: the creature
  still lunges if it struck, and still takes its hit and its number. While it
  waits, the rest of the board holds too (`holdBoard` in `Glide.tsx`): its row
  closes the gap only as it leaves. The same goes for a creature a burn spell
  destroys.
- **Hits land on contact.** The lunge speeds up into its target and reaches it
  exactly `HIT_MS` (40% of `LUNGE_MS`, 168 ms) in, then eases back; combat
  damage numbers and the red flash on the card or player hit come at that
  moment. Impacts are shown just after the change is drawn, so a destroyed
  creature's stand-in is there to be hit.
- **Flights keep a card's look.** Copies are measured from the card's picture
  (`.bf-inner`), so a tapped card leaves sideways and an attacker from where it
  stepped forward; a copy turns around its center (`flightFrames`,
  `uprightBox`).
- **Combat lines fade.** Attack and block lines fade in as they're declared,
  and fade out where they were when combat ends or their creatures die,
  instead of popping in and out (`CombatLines.tsx`).

Checked in a browser (seed 11): a Rat attacking into Adelbert Steiner now
shows both lunging, both hit for 2 with the red flash 169 ms later, the Rat
still sideways, then both flying to their graveyards 1.2 s after the damage.
The jump count from the glide work stays at 0 for two and four players.

Tests: `packages/client/test/combat-motion.test.ts` (the hit and hold timings;
a tapped card's copy drawn upright, starting sideways and landing upright;
Lightning Bolt on Goobbue Gardener marks only the Gardener's move), and
`board-glide.test.ts` (glides wait while the board holds).

### Cards glide into place on the battlefield (2026-12-18)

The user asked for smoother movement on the board. Before, when a permanent
arrived, left, tapped, joined a token stack or had something attached, the
other cards in its row jumped to their new places, and a seat that rescaled
to fit made every card jump in size.

- **Glide** (`client/src/components/Glide.tsx`): just before React changes
  the page, a small class component (`BeforeCommit`, using
  getSnapshotBeforeUpdate) notes where each card is drawn (`spotsIn`). After
  the rows are laid out and fitted again, each card that moved starts from
  there and slides to its new spot in 320 ms (`glide`, a FLIP animation that
  changes only the transform). A card that keeps its shape glides from its
  center and resizes smoothly; a card that tapped or untapped glides from its
  top-left corner, since its turn sideways is its own transition
  (`glideFrom`). A card still gliding towards the same spot carries on
  rather than starting over, a card drawn again (now in a group or a stack)
  doesn't replay its arrival, and reduced motion turns it all off.
- Where it runs: each battlefield after every render, the row refit when a
  seat or the window resizes (`useFitBattlefield`), and the four-player
  seat's scaling (`FitBoard`).
- `.bf-card` no longer animates its width and margin (that made the browser
  lay out the board on every frame). The `fitting` class, which turned every
  transition off while the rows were measured, is gone too: it cut short any
  card turning sideways or stepping forward to attack whenever the board
  refitted, so lands snapped to tapped during the computer's turns.
- Card flights (`Flights.tsx`) now start from where a card was drawn just
  before the change (`BeforeCommit` again), not from where it was after the
  previous render, so a card leaving the battlefield mid-glide or after a
  refit flies from its real spot.

Measured in a browser with the computer playing both sides (seed 7, 60
seconds, counting battlefield cards whose picture moved more than 12 px in one
frame without an animation): two players went from 47 jumps (up to 95 px) to
0, and four players from 27 (up to 112 px) to 0.

Tests: `packages/client/test/board-glide.test.ts` (where a moved, resized,
tapped or scaled card starts from; gliding moved cards only; carrying on
towards the same spot; starting over when the spot changes; no second arrival;
reduced motion).

### Rules simplifications, part 83: the computer allows for the opponent's possible trick (2026-12-18)

Parts 77-82 taught the computer to use its own combat tricks. It still
judged every fight as if the opponent had none. It would attack a 4/4 into
a 3/9 when one point of pump would kill it, and pick any blocker that only
just won. It would also block counting on its own Giant Growth when the
attacker's Giant Growth would beat it, losing two cards for one.

Now (bots/src/ai.ts):

- `mayHaveTrick` asks whether a player could have a trick, from what
  everyone can see. They need a card in hand and an untapped mana source
  (`planTaps` for {1}). When their own turn comes before the fight, any
  land counts.
- `cautious` judges a fight with their creature one point bigger
  (`CAUTION`, +1/+1, through `withBuff`) when they may have a trick.
- **Attacking** (`planAttacks`): a blocker that, one point bigger, would
  kill our attacker and survive counts as stopping it. That holds unless a
  trick of ours still wins that fight.
- **Blocking** (`planBlocks`): among blockers that kill the attacker and
  survive, one that still would against a one-point pump comes first. The
  same goes for blockers that just survive. The block that counts on our
  own trick must still win against a pumped attacker. `blockReserve`'s
  check for keeping mana open uses the same test.
- It never looks at the opponent's hand: only its size and their mana.

Tests (simplifications-part8, part 83):
- A 4/4 stays home from a 3/9 while the opponent has a Forest open and a
  card in hand, and attacks when their hand is empty.
- Blocking a 2/2 whose controller has mana open, the 3/9 blocks rather than
  the 3/3 that only just survives. With no mana open, the first one does.
- No block counting on Giant Growth when the 4/4's controller has mana open.

All of them failed on the old code.

**Engine fix found on the way** (engine/src/stack.ts, legal.ts): in the
4-player drafted-deck game (`draft-games.test.ts`), the computer's new
choices led to an engine bug. P1 played an Island owned by P2 after P2 had
been eliminated: it was in exile with P1's "you may play it this turn"
permission. Rule 800.4a says everything a player owns leaves the game with
them. Now `playableZone` and `castGroupsFor` give nothing for a card whose
owner is eliminated, and neither does the "play that land now" path, so
nobody can play or cast it. Test: "cards of a player who has left the
game" (an exiled Island of theirs stops being playable once they're
eliminated). It failed without the fix.

Still open: their graveyard cards can still be targeted ("target creature
card from a graveyard"), since `targetOptions` lists every player's
graveyard.

### Rules simplifications, part 82: the computer leaves mana up for a blocking trick (2026-12-17)

Part 80 let the computer block counting on a pump in hand, but only if its
lands were still untapped on the opponent's turn. After its own combat it
spent what it could, and its lands stay tapped until its next untap step.
On the opponent's turn it would also spend the trick's mana on any
instant-speed play, such as a flash creature, before the attack came.

Now (bots/src/ai.ts):

- `blockReserve` finds the mana to keep for a blocking trick, worth the
  attacker it would kill:
  - **After our combat** (second main phase, end step), or **on an
    opponent's turn before attacks**: an opponent's creature that would
    attack us, by the same test `planAttacks` uses (none of our untapped
    creatures blocks it, kills it and survives). A trick in hand must let
    one of our untapped creatures block it, kill it and survive. The most
    valuable such creature counts. On their turn it must be able to attack
    now; after our combat, their creatures will untap first.
  - **Their attack declared, blocks not yet:** the trick block `planBlocks`
    would make.
- `Reserve` holds the sources to keep and what holding them is worth.
  `reserveFor` plans the trick's mana (not the pool, not the trick's
  target). Part 81's attack reserve uses it, worth everything.
- `bestPlay` keeps those sources untapped for options scored at or below
  that worth. A bigger play, such as a creature spell worth more than the
  attacker, may still use them.
- `castOptions`: the engine's `spellOptions` is worked out once per
  decision and shared by `bestPlay` and `combatTricks`. `combatTricks`
  skips the work when no instant-speed spell is in hand.

Tests (simplifications-part8, part 82):
- In its second main phase, with the opponent's 4/4 and its own Coeurl
  and Giant Growth, Goobbue Gardener waits. It's cast when the opponent
  has nothing to attack with.
- On the opponent's turn, the flash Guardian Augmenter waits through their
  main phase and their attack. The Coeurl then blocks the 4/4 counting on
  Giant Growth. With a fourth Forest the Augmenter is cast.

Both failed on the old code.

### Rules simplifications, part 81: the computer keeps mana open for the trick its attack counts on (2026-12-17)

Part 80 let an attack count on a pump in hand, but only with the mana still
open when attackers are declared. In its first main phase the computer
spent whatever it could, so a creature it cast there could use up the
trick's mana. Then the attack never happened.

Now (bots/src/ai.ts, bots/src/mana.ts):

- `planAttacks` is what `chooseAttacks` decides, plus the trick one of its
  attacks counts on (`Trick.option`: the spell's cost and the mana that may
  pay it).
- `trickReserve`, in our first main phase before combat: when the attacks
  we'd make count on a trick, these are the lands that pay for it. Mana
  already in the pool and creatures that will attack aren't used. A fixed
  roll keeps the bot's seeded random choices for the real attack.
- `bestPlay` takes that reserve, and `optionTapPlanner` keeps those
  sources untapped. A spell that can't be paid without them waits for the
  second main phase. A spell that can be paid with the other lands is
  still cast before combat.

Tests (simplifications-part8, part 81):
- With Giant Growth, Goobbue Gardener and a 3/3 facing a 3/3 first
  striker: with two Forests the Gardener waits and the 3/3 attacks. With
  three it is cast before combat, leaving a Forest open.

The two-Forest case failed on the old code.

### Rules simplifications, part 80: the computer blocks and attacks counting on a trick in hand (2026-12-17)

Part 77 taught the computer to cast a pump after blockers are declared,
when it wins a fight. But it only blocked or attacked when the fight was
already good without one. So a Coeurl never blocked a 4/4 planning to
Giant Growth it, and never attacked into a 3/3. The attack chooser also
still judged fights without first strike (part 79 fixed only blocks).

Now (bots/src/ai.ts):

- `combatTricks` lists the instant-speed pumps in hand that end this turn,
  from the engine's `spellOptions`. Each needs one target, one of our
  creatures, and the mana to cast it now (`planTaps`). Extra costs and
  tapping creatures are left out. Each is a `Trick`: its card, its target
  and its `TempBuff`. The list is reused within one decision and emptied
  at the start of each.
- **Blocking** (`planBlocks`, which `chooseBlocks` now calls): after the
  usual blocks and before chump blocks, there is one block that counts on a
  trick. A blocker that the trick lets kill an attacker nothing else
  stopped, and survive, blocks it; the most valuable such attacker first.
  The trick is cast once blocks are declared (part 77's `fightGain`).
  Before blocks, part 79's `blockingGain` treats that as the same block, so
  the trick waits.
- **Attacking** (`chooseAttacks`): "a blocker that kills it and survives"
  is judged with `combatOutcome`, so first strike counts. An attacker it
  stops can still attack when a trick in hand turns that fight around: one
  such attacker per combat. The trick's mana can't come from tapping
  attackers.

Tests (simplifications-part8, part 80):
- With Giant Growth and a Forest, the Coeurl waits before blocks, blocks a
  4/4, then casts it. Without the Forest it doesn't block.
- A 3/3 stays home from a 3/3 first striker. With Giant Growth and a Forest
  it attacks, and casts Giant Growth when it's blocked.

All of them failed on the old code.

### Rules simplifications, part 79: the computer gives its blockers what they need before blocks, and counts first strike (2026-12-17)

Part 78 left the defending side out. The computer never cast a pump before
blockers were declared on an opponent's attack. So it couldn't give its
creature reach (or flying) to block a flyer, or untap one to block. And its
block chooser judged fights without first strike: a first striker that
kills its attacker first was "a trade". It would also throw a 3/3 in front
of a 3/3 first striker, which kills it before it deals damage.

Now (bots/src/ai.ts):

- `combatOutcome` counts first strike both ways (rule 702.7b). A creature
  killed in the first-strike damage step deals no damage, whichever side it
  is on. A double striker's first hit alone counts for that step.
- `chooseBlocks` judges each block with `combatOutcome`, so it counts first
  strike, deathtouch and indestructible. It keeps the same order: kill it
  and survive, then a wall, then an even-or-cheaper trade, then chump
  blocks when the damage would be lethal.
- **Defending, before blockers are declared:** `blockingGain` asks how a
  buff on our creature changes the blocks we'd make. `withBuff` is a
  look-ahead copy of the game with the buff in its temporary effects (and
  the creature untapped for "Untap it"; `TempBuff.untap`). It runs
  `chooseBlocks` on both and weighs the blocks with `blocksWorth`. That
  counts creatures killed and lost, at their real worth, and the damage
  left unblocked (50 when lethal). When the blocks would be the same, the
  buff waits until blockers are declared, where part 77 already values it.

Tests (simplifications-part8, part 79):
- Rig for War on the Coeurl before blocks, so it blocks a 2/2 flyer and
  kills it first. Against a ground 2/2 it waits, the Coeurl blocks, and
  then it's cast.
- Tethermage's Advantage untaps a tapped Coeurl to block a lethal 4/4. It
  is held when the Coeurl could block anyway.
- A 3/3 doesn't block a 3/3 first striker at 20 life. It chump-blocks at 3.

All of them failed on the old code.

### Rules simplifications, part 78: the computer weighs evasion before blocks and trample after (2026-12-17)

Part 77 left two gaps in how the computer scores a buff that ends this turn:
evasion granted before blockers are declared, and trample's extra damage.
Granted keywords on a "PreviousTarget" effect (Blitzball Shot's trample,
Academic Ascent's flying) weren't counted either. Neither was "can't be
blocked" (GrantFlags), which still counted as the creature's full worth.

Now (bots/src/ai.ts):

- `TempBuff` gains `unblockable`. `tempBuff` reads GrantFlags
  `cantBeBlocked`, and adds up the later effects on the same creature
  (`alsoOnTarget`: ModifyPT, GrantKeywords, GrantFlags on PreviousTarget).
- `canBlockWith` asks the engine's `canBlock`, then applies what the buff
  adds: "can't be blocked", flying (unless the blocker has flying or reach),
  shadow, intimidate, islandwalk and nonbasic landwalk. Menace needs two
  blockers.
- **Attacking, before blockers are declared:** `evasionGain` counts an
  evasion grant only when the defender's untapped creatures could block the
  attacker now and couldn't with the grant. Then its damage gets through
  (`extraDamageGain`: half a point each, 50 when lethal), plus half its worth
  when one of those blockers would have killed it. A sorcery in the first
  main phase gets the same, against the opponent it helps most. This
  replaces part 77's flat +1 for flying, menace or trample.
- **After blocks, a blocked attacker:** trample's damage beyond lethal to
  its blockers (rule 702.19c; 1 per blocker with deathtouch) counts as
  extra damage to the player. It is weighed with the unblocked attackers'
  damage for lethal.

Tests (simplifications-part8, part 78):
- Rogue's Passage makes the Coeurl unblockable when the opponent has a 2/2
  to block it. It doesn't when nothing could block, or in the main phase.
- Academic Ascent flies the Coeurl over a 4/4, and is held against a
  blocker with reach.
- Blitzball Shot tramples 4 past a 1/1 chump blocker for lethal, where Giant
  Growth stays in hand.

All of them failed on the old code.

### Rules simplifications, part 77: the computer saves pump spells for when they matter (2026-12-17)

The computer scored a +N/+N or a keyword that ends this turn as its
creature's full worth, wherever and whenever it was. So it cast Giant Growth
at its first chance (upkeep, main phase, no combat), always on its biggest
creature. Firebreathing and "creatures you control get +1/+1 until end of
turn" counted for nothing.

Now (bots/src/ai.ts) a ModifyPT or GrantKeywords that ends this turn, on the
computer's own creature, scores what it changes right now (`tempBuffScore`):

- **Saving it from the stack:** damage, -X/-X or "destroy" from an
  opponent's spell or ability aimed at it (`aimedAt`), when the toughness or
  indestructible lets it survive. Example: Giant Growth in answer to
  Lightning Bolt.
- **Once blockers are declared:**
  - a blocked attacker or a blocker it saves, plus the creatures it lets it
    kill (`combatOutcome` divides its damage and counts first strike,
    double strike, deathtouch and indestructible);
  - for an unblocked attacker, half a point per extra damage, or 50 when
    that makes the hit lethal.
- **A sorcery-speed spell or ability in the first main phase:** a little for
  a creature that can attack, since it can't wait for blocks.
- **Otherwise:** -0.5, so the pump stays in hand. A free trigger's target
  gets 0.1 instead, so a free buff still lands on the computer's own
  creature.

The same applies to "This" (firebreathing) and to team pumps
(EachCreatureYouControl, or AllPermanents filtered to the computer's
creatures). Those add up the creatures it helps.

Not valued yet: evasion granted before blockers are declared (flying or
menace to get past blockers), and trample's extra damage.

Tests (simplifications-part8, part 77):
- Giant Growth stays in hand in the main phase.
- After blocks it goes on the 2/2 blocked by a 4/4, not on the bigger 5/5
  out of combat.
- It goes on an unblocked attacker at 20 life and at 5 (lethal).
- As the defender, the computer pumps its 2/2 blocker against a 4/4.
- It saves its 2/2 from Lightning Bolt, not the bigger creature.

All of them failed on the old code.

### Rules simplifications, part 76: the computer gives up what costs it least (2026-12-17)

When the computer had to sacrifice, it gave up its lowest-`value` permanent.
That counts a land as 1 and any noncreature as 2, so Sol Ring went before a
1/1 token, and a mana elf before a 2/2. Sacrifice costs on activated
abilities cost it nothing at all. With Zuran Orb it sacrificed all its lands
for 2 life each at 20 life, and Sylvan Safekeeper gave shroud a land at a
time with nothing aimed at its creatures.

Now (bots/src/ai.ts):

- `sacrificeCost` (part 75) also adds 0.5 for a nontoken creature, so a
  token of the same size goes first, and 2 for each of its controller's
  Auras on it. It halves the cost for a creature under an opponent's Aura
  (Observed Stasis, Pacifism) and for a permanent the computer doesn't own.
- `giveUpOrder` ranks permanents by that cost, then by `value`. It is used
  for a forced sacrifice ("each player sacrifices a creature"), for
  ward—sacrifice (paid with plenty to spare, as before, or now also when the
  cheapest are all spare), and for Eumidian Wastewaker's permanent.
- `sacrificedCost` charges a sacrifice cost in `scoreOption`. That covers a
  spell's (Deadly Dispute, kicker—sacrifice; this was `value` before) and
  now an activated ability's (Zuran Orb, Viscera Seer, Arcbound Ravager,
  Ahriman, Phantom Train). Sephiroth, Fallen Hero's return from the graveyard
  no longer counts its sacrificed creature twice.
- Shroud or hexproof granted to the computer's own creature (Sylvan
  Safekeeper) counts only when an opponent's spell or ability on the stack
  targets that creature, and never when it already has the keyword.

Tests (simplifications-part8, part 76): Social Snub makes the computer
sacrifice a 1/1 token rather than Elvish Mystic or a 2/2, the 2/2 rather
than Elvish Mystic, and a Namazu Trader under Observed Stasis rather than
the 2/2. Zuran Orb sacrifices no land at 20 life, and only the two lands
beyond the fifth at 8. Sylvan Safekeeper gives no shroud for nothing, and
sacrifices a land when Tear Asunder targets its Coeurl. Deadly Dispute is
paid with a 1/1 token, not Sol Ring.

### Rules simplifications, part 75: the computer weighs "you may sacrifice ... if you do" (2026-12-17)

Part 74 taught the computer Braids and Bontu. Every other "you may sacrifice
... if you do" card still got the old answer: sacrifice nothing (or a land,
when every choice was a land and it had three or more). A "you may" trigger
whose first step is the sacrifice (Namazu Trader, The Goose Mother, The
Falcon) was worse: the computer always said yes, then gave up its cheapest
permanent, even a real creature for Surveil 2, or The Falcon itself with no
creature card in its graveyard to return.

Now the computer weighs the payoff against what it gives up (bots/src/ai.ts):

- `sacrificeCost`: a spare permanent (part 74's `sparePermanents`: a
  noncreature token, a 1/1 creature token, a land beyond the fifth) costs
  little. A land costs 4 while the computer has three or fewer, else 2.5. A
  planeswalker costs 2 plus half its loyalty. Anything else costs what it's
  worth, plus 2 for a mana source. The cost is halved for a permanent that can
  return itself from the graveyard (The Falcon).
- `sacrificePayoff`: what each "if you do" effect is worth.

  | Effect | Worth |
  |---|---|
  | A card drawn | 2 |
  | Surveil | 0.5 a card |
  | +N/+0 | 0.75 a point |
  | A +1/+1 counter | 1 |
  | A creature token | its size, as for any creature |
  | A mana token, or a land found | 0.75 of a land |
  | Another permanent found (Entrust the Spark) | 4 |
  | A spell copied | 3 |
  | Playing the exiled card (Reno and Rude) | 2 |
  | Opponents' life lost | half the life, per opponent |
  | A card back from the graveyard | 3 to hand, or the card's worth to the battlefield |
  | Each opponent sacrificing (Winter) | their cheapest creature |
  | Lithobraking's 2 damage to each creature | what dies on their side less what dies on ours |
  | "Unless you sacrifice" keeping The Gitrog Monster | the Monster's worth |

  An effect it can't weigh keeps the old answer.
- `weighSacrifice` picks the permanent that nets the most (payoff less
  cost). For a "you may" sacrifice it sacrifices only if that's above zero.
  `sacrificeTriggerWorthIt` makes `decideOptional` say no to a "you may"
  trigger that isn't worth it. Once it has said yes, the sacrifice that
  follows uses the best pick.
- Fandaniel, Telophoroi Ascian: an opponent sacrifices its cheapest nontoken
  creature when the life loss would leave it at 4 or less, or when the loss
  is at least one and a half times what the creature is worth.
- Sephiroth, One-Winged Angel ("sacrifice any number, draw that many")
  follows Bontu's rule.

Tests (simplifications-part8, part 75): Swarm Culler sacrifices a Treasure,
not a 2/2. Springbloom Druid sacrifices the tapped land with only two lands,
but not with no basic land left to find. Namazu Trader says yes with a
Treasure and sacrifices it, and no with only a 2/2. The Falcon declines with
an empty graveyard and accepts with The Gitrog Monster there. Lithobraking
sacrifices the Lander when two of the opponent's 2/2s die, but not its own.
Fandaniel's opponent keeps a 2/2 against 2 life and sacrifices it against 6.
Way of the Deathbringer trades a 2/2 for the Beast, not a 6/6. Witherbloom
Charm sacrifices a Treasure, not one of three lands. The Gitrog Monster keeps
itself with two lands. All of them failed on the old code.

### Rules simplifications, part 74: the computer sacrifices for Braids and Bontu (2026-12-17)

The computer always answered "you may sacrifice" with the minimum, none, so
its Braids, Arisen Nightmare and God-Eternal Bontu did nothing. Now it
sacrifices what it can spare (`sparePermanents` in bots/src/ai.ts):
noncreature tokens (Treasure, Clue, Food), creature tokens no bigger than a
1/1, and lands beyond the fifth (basic and tapped ones first). It never
offers the source itself. `rewardedSacrifice` reads the resolving effects
(`effectsOf`, by shape, not by card name):

- **Its own Braids:** one spare permanent, picking the one whose card types
  the fewest opponents could answer with (a Treasure when no opponent has an
  artifact). With nothing spare it sacrifices nothing.
- **Answering an opponent's Braids:** a spare permanent if it has one;
  otherwise it takes the 2 life loss, unless that would leave it at 4 or
  less, when it sacrifices the cheapest permanent offered.
- **Bontu and Reprocess** ("sacrifice any number, then draw that many"):
  every spare permanent, never drawing more than its library holds less two.

Other "you may sacrifice ... if you do" cards (Comet Crawler, Selfcraft
Mechan, Swarm Culler, Way of the Deathbringer, ...) are unchanged: the
computer sacrifices nothing, except a land when every choice is a land and it
has three or more.

Tests (simplifications-part8, part 74): Braids sacrifices the Treasure an
opponent can't answer, drains 2 and draws; with four lands and a real
creature it sacrifices nothing, with six lands it gives up the tapped one;
answering Braids with a 1/1 token, declining at 20 life, sacrificing at 6;
Bontu sacrificing two tokens and two of seven lands (drawing four), and
nothing with only five lands and a creature.

### Rules simplifications, part 73: layer dependencies (2026-12-17)

The Layers row in docs/decisions.md said there was no general dependency
check (rule 613.8). This part checked every same-layer pair of effects the
cards here can form, layer by layer. The table is in docs/decisions.md under
"2026-12-17: Layer dependencies".

- **What was found:** each pair is already in timestamp or dependency order
  (most of it from part 38). Rule 613.6 cases behave as they should too. No
  engine change was needed.
- **The guard:** the engine has no general algorithm, and a static ability
  that read power, toughness or abilities would make the evaluation ask for
  itself without end. Card validation now rejects that wherever it would
  happen: EachMatching filters (it used to check only `powerAtLeast` and
  `toughnessAtLeast`), `ifYouControlAtLeast` filters, a static's power or
  toughness amount (`matching` filters and counts such as
  `TotalPowerOfCreaturesYouControl`), emblem static abilities (not validated
  before), and defined power or toughness (`powerFromCount`, `ptPlusCounts`).
  Every card here passes. It also rejects `setCardTypes` and
  `losesAllAbilities` on an EachMatching static ("each creature loses all
  abilities"), which the engine would have ignored.

Tests (simplifications-part8, part 73):
- the validator rejects each of those shapes, and every card here passes;
- Darksteel Mutation on Depthshaker Titan removes the Titan's grant whichever
  timestamp is newer;
- Darksteel Mutation on Ragost leaves your artifacts Foods with his ability,
  and Ragost a Food without it;
- Observed Stasis on Entropic Battlecruiser at 8 charge counters leaves an
  artifact creature 3/10 with no abilities.

### Rules simplifications, part 72: melee is a keyword (2026-12-17)

Depthshaker Titan says "each artifact creature you control has melee". It
was a trigger of the Titan's own; melee is now a real keyword.

- **Engine:** `Melee` joins the keywords (types.ts). `Characteristics`
  gains `melee`, the number of instances, counted through the layer 6 pass
  (printed, granted by statics, emblems and until-end-of-turn effects; "loses
  all abilities" and "loses melee" set it to 0). When a creature attacks,
  triggers.ts makes one melee trigger for each instance (rule 702.121b), as
  ward does: "it gets +1/+1 until end of turn for each opponent you attacked
  with a creature this combat", kept to the same object.
- **Cards:** Tifa, Martial Artist has the keyword in place of her attack
  trigger (her combat-damage trigger is now ability 0). Depthshaker Titan's
  static gives melee, trample and haste, and its separate attack trigger is
  gone. The creatures show melee on the board.
- **Computer:** its attack planning looks for the keyword (it used to look
  for the trigger).

Tests (simplifications-part8, part 72): Titan's grant (only the attacking
artifact creature triggers, +2/+2 against two opponents; a nonartifact
creature gets nothing); two Titans give two instances and two triggers; a
creature that loses all its abilities after the grant (Darksteel Mutation)
has no melee and gets no bonus; the card data and narration. Changed test:
tifa-audit counted Tifa's combat-damage trigger as ability 1; it's ability 0
now that melee is a keyword.

### Rules simplifications, part 71: Conspiracy Theorist chooses which card; Braids can sacrifice a planeswalker (2026-12-17)

Two of the gaps part 70 recorded, plus the bug behind the first one.

- **Discard triggers look at the discarded card.** The Discards trigger
  ignored its `what` filter (`engine/src/triggers.ts`). Conspiracy Theorist
  ("whenever you discard one or more nonland cards") triggered on lands, and
  Titanbones ("when you discard this card") in your graveyard gained you 3
  life whenever you discarded any card. Both now check the discarded card.
- **Conspiracy Theorist: "exile one of them."** With two or more of the
  discarded nonland cards still in your graveyard, you choose which one to
  exile as the trigger resolves (an `exileFromGraveyard` choice with the new
  `exileToPlayThisTurn` field, `{ castOnly: true }` here); it can be cast
  this turn. With one card there's no choice, as before. The computer
  exiles its most valuable card. The browser labels the choice "from your
  graveyard to exile; you may cast it this turn". The narration says "you
  choose one if there are several". Containment Construct uses the same
  effect with a single card, unchanged.
- **Braids, Arisen Nightmare** can sacrifice a planeswalker (its card data
  now lists planeswalker with the other four types), and an opponent may
  answer with one.

Tests (simplifications-part8, part 71): a choice between two discarded
nonland cards; one nonland card among the discards exiled with no choice,
and the computer's pick; two lands discarded trigger neither Conspiracy
Theorist nor Titanbones in the graveyard; Braids and an opponent sacrifice
planeswalkers.

### Rules simplifications, part 70: the roadmap docs' leftover notes (2026-12-16)

A sweep of the "simplification" and "waits" notes in docs/commander.md,
docs/strixhaven.md, docs/reality-fracture.md and docs/sealed.md. No engine
or card changes.

Corrected (already fixed or built; the notes now say when):
- commander.md: Cloud Key (built in E13), Horizon Explorer and Moxite
  Refinery (E16) and Evendo Brushrazer (E17) no longer "wait".
- reality-fracture.md: Hexhaven Dueling Arena was built in F4.
- strixhaven.md: paradigm's timing (fixed 2026-12-10), SOC3e's mana
  abilities (Brass Infiniscope, Elementalist's Palette; fixed 2026-12-08),
  Herald of Amity's uncast Aura (fixed 2026-12-10) and Animate Dead's return
  (fixed 2026-12-13, part 46).

Still real, now rows in docs/decisions.md (they weren't there):
- Depthshaker Titan gives melee as its own attack trigger, not the keyword
  on each artifact creature (the same bonus in nearly every game).
- Conspiracy Theorist exiles the first nonland card of the discarded batch;
  the player should choose one.
- Braids, Arisen Nightmare can't sacrifice a planeswalker, though its text
  names them (its filter lists artifact, creature, enchantment and land).

Also noted in docs/commander.md: the computer still never sacrifices for
Braids or God-Eternal Bontu (it takes the minimum, none). That's a limit of
the computer player, not a rules simplification. The sealed.md "waits" are
about players waiting in events, not cards.

### Rules simplifications, part 69: The Mycosynth Gardens targets only an artifact with mana value X (2026-12-16)

A simplification noted in docs/commander.md (E13) but missing from
docs/decisions.md; it's recorded there now, fixed.

- **Fixed: "{X}, {T}: This land becomes a copy of target nontoken artifact
  you control with mana value X".** X is chosen before the targets (rules
  602.2b, 601.2b-c), so only an artifact with that mana value can be
  targeted. The legal actions now pair each X with the artifacts of that
  mana value (X = 1 with Sol Ring, X = 2 with Mind Stone), and activating
  with another target is rejected. The card's target filter uses the
  existing `manaValueIsX` (Entrancing Melody's); `ifManaValueX`, which
  checked the mana value only as the ability resolved, is removed. If the
  target's mana value is no longer X when it resolves, the target is
  illegal and the ability does nothing (rule 608.2b).
- **Engine:** activating an ability now checks its targets with the X
  chosen for it (mana X, or "discard X" / "tap X" costs), and the legal
  actions list X-dependent targets for each X.
- **Text:** filters now say "nontoken" and "with mana value X" (or "X or
  less"), so the ability reads as printed.
- Tests (part 69 block in `simplifications-part8.test.ts`): the legal
  actions pair X with the right artifacts; a mismatched target is rejected
  and the matching one copied; a target whose mana value changes before it
  resolves does nothing. **Changed test:** the E13 Mycosynth Gardens test
  in `eoc-cards.test.ts` expected X = 2 aimed at Sol Ring to be allowed and
  do nothing; it now expects the activation to be rejected, as the rules
  say.

### Docs: Formless Genesis was already fixed (2026-12-16)

Planned as rules simplifications part 68, but there was nothing left to
build: part 55 (2026-12-15) already made Formless Genesis a Kindred Sorcery
— Shapeshifter with changeling and gave its Shapeshifter token changeling,
with tests. The E14 note in docs/commander.md still listed it as a
simplification; it's corrected. No code changed.

### Fix: a player leaving while a land asks "pay 2 life / reveal" (2026-12-16)

Found while building part 66. When a player left the game while someone was
answering "as this land enters, you may pay 2 life / reveal / behold" (a
shock land found by Nature's Lore, for example), the game didn't go back to
before that action as it does for the other questions asked before an
action (Moonlit Meditation, the Darkness Crystals, miracle, Library of Leng,
dredge). If the player being asked was the one who left, the game waited on
them. `repairPending` (sba.ts) now treats the land question like the
others. Tests (in `simplifications-part8.test.ts`): another player leaving
takes the game back to the search, which asks again; the player being asked
leaving no longer stalls the game.

### Rules simplifications, part 67: Soul of Windgrace chooses its land as the ability resolves (2026-12-16)

A simplification noted in docs/commander.md (E14) but missing from
docs/decisions.md; it's recorded there now, fixed.

- **Fixed: "you may put a land card from a graveyard onto the battlefield
  tapped under your control" doesn't target.** Soul of Windgrace's enter
  and attack triggers go on the stack with no target; as one resolves, its
  controller chooses a land card from any graveyard, or none. A land card
  put into a graveyard in response can be chosen. ReturnToBattlefield
  takes `chooseOnResolution` (until now only for CreateTokenCopy, Good
  King Mog XII) and the new `fromAnyGraveyard`; the choice is the usual
  "put onto the battlefield" one (`enterTapped`), and the computer takes
  the most valuable land. Card validation keeps both fields to where they
  apply. The board's prompt says "from a graveyard ... tapped under your
  control (or none)".
- The card audit no longer lists Soul of Windgrace under "too many
  targets".
- Tests (part 67 block in `simplifications-part8.test.ts`): the enter
  trigger has no target, offers both players' land cards (a nonland card
  isn't offered, a land put there in response is), "none" puts nothing
  onto the battlefield, and the land enters tapped under your control; the
  attack trigger asks nothing with no land card around; validation. The
  existing Soul of Windgrace test passes unchanged.

### Rules simplifications, part 66: dredge replaces any draw (2026-12-16)

A simplification noted in docs/commander.md (E17) but missing from
docs/decisions.md; it's recorded there now, fixed.

- **Fixed: dredge for every draw.** "If you would draw a card, you may mill
  N cards instead" (rule 702.52a) is now offered before each card a player
  would draw, from spells and abilities too (Tezzeret's Gambit, Deep
  Analysis targeting you), not only the draw step's draw. Each draw is
  asked about on its own (rule 121.2): turning it down for the first card
  of "draw two" asks again for the second, and dredging needs N cards in
  the library (rule 702.52b). Card: Dakmor Salvage.
- **How:** `drawCards` asks through the engine's existing "ask, then apply
  the action again" path, as miracle does: a `DredgeQuestion` becomes a
  `chooseCards` choice (purpose `dredge`) with `resume`; the answer goes in
  `GameState.dredgeChoices` (one per draw, in order; never sent to
  players) and the action is applied again. The draw step uses the same
  path. A player leaving while it asks takes the game back to before that
  action, as with the other questions. A game saved while waiting on the
  old draw-step choice still finishes it (`chooseDredge`).
- The test helper `settle` draws rather than dredges unless the test
  accepts.
- Tests (part 66 block in `simplifications-part8.test.ts`): dredging the
  first of Tezzeret's Gambit's two draws; drawing the first and dredging
  the second; no question when the library is too small; an opponent's
  draw from Deep Analysis, with the held action kept from the caster's
  view; a player leaving while it asks. The Dakmor Salvage draw-step test
  passes unchanged.

### Rules simplifications, part 65: Phyrexian mana paid with life by choice (2026-12-16)

A simplification noted in docs/commander.md (E11) but missing from
docs/decisions.md; it's recorded there now, fixed.

- **Fixed: {W/P}, {U/P}, {R/P} and {G/P} may be paid with 2 life even
  with the mana there** (rule 107.4f), as {B/P} already could (`lifeForB`).
  CastSpell and ActivateAbility take `lifeForPhyrexian` (how many of each
  color's symbols are paid with life; a color left out pays life only for
  what the mana can't cover, as before). The legal actions list one way
  per count (Tezzeret's Gambit: pay {U} or 2 life; Tekuthal's
  {1}{U/P}{U/P}: pay none, 2 or 4 life), only with the life to pay, and
  the menus say ", paying 2 life for {U}". The engine rejects more symbols
  than the cost has, other colors, and life the player doesn't have. The
  computer still prefers mana. Cards: Tezzeret's Gambit, Phyrexian
  Metamorph, Tekuthal, Inquiry Dominus.
- **Tekuthal's counters:** docs/commander.md still said the engine removes
  them one at a time from the permanent with the most. That was fixed in
  part 41 (2026-12-11, `counterRemovals`: the player chooses which); the
  note is updated.
- Tests (part 65 block in `simplifications-part8.test.ts`): Tezzeret's
  Gambit pays 2 life and keeps the {U}, and both ways show in the menu;
  too many symbols, other colors, negative or fractional counts, too little
  life and "0 life" without the mana are rejected; Tekuthal pays 2 or 4
  life with {U}{U} in the pool.

### Rules simplifications, part 64: "search your library for a card, reveal it" reveals it (2026-12-16)

An unrecorded simplification found while fixing part 63; it's in
docs/decisions.md now, fixed.

- **Fixed: searches that reveal.** "Search your library for a creature card,
  reveal it, put it into your hand": the cards found are revealed to every
  player. `revealFound` on SearchLibraryToHand, SearchLibraryToBattlefield
  and SearchLibraryToTop puts `revealTaken` on the search choice; the
  reveal is sent in one place for every choice with `revealTaken` (searches
  and part 63's look-at cards). 23 cards: Archaeomancer's Map, Call the
  Mountain Chocobo, Cloud, Cultivate, Delivery Moogle, Dina's Guidance,
  Environmental Scientist, Fblthp Knows the Way, From Father to Son, Land
  Tax, Loyal Tutor, Pia, Ranger-Captain of Eos, Sanar, Sazh Katzroy,
  Scholar of New Horizons, Scour for Scrap, Sprouting Goblin, Starfield
  Shepherd, Strixhaven Skycoach, Tezzeret, The Seriema and World Map.
  Landcycling always reveals (rule 702.29e). Searches that don't say so
  (Evolving Wilds) still don't.
- **A revealed card stays known in a hand across a resolution.** The engine
  already keeps a card revealed on its way into a hand face up to everyone
  while it's there (`revealedInHand`), but only when the reveal and the
  move came in the same action. Now `Resolving.revealed` remembers the
  library cards revealed while a spell or ability resolves, so Satyr
  Wayfinder's and Atraxa's cards, and Fact or Fiction's pile, stay known in
  the hand too. (Part 62's log said Satyr Wayfinder's land was hidden again;
  corrected.)
- Validation: `revealFound` only on those three search effects. Narration
  says "reveal it" for them.
- Tests: rules simplifications part 64 (3 tests: Ranger-Captain of Eos in a
  three-player game, online too, and the card face up in the hand;
  landcycling, Cultivate's two lands, and Evolving Wilds with no reveal; a
  card-data check that every search's `revealFound` matches its Oracle
  text, which also found Scholar of New Horizons and Delivery Moogle). Part
  62's Satyr Wayfinder test now expects the land to stay known in the hand,
  and part 63's checks Commune with Beavers' card does too.

### Rules simplifications, part 63: "you may reveal a card from among them" reveals it (2026-12-16)

An unrecorded simplification found while fixing part 62; it's in
docs/decisions.md now, fixed.

- **Fixed: "look at the top N cards of your library. You may reveal a land
  card from among them and put it into your hand"** (Ashe, Princess of
  Dalmasca; Commune with Beavers; Follow the Lumarets; Paradox Surveyor;
  Pulsar Squadron Ace; Quandrix Apprentice; Catch a Fish; Zimone's
  Experiment). The cards taken are revealed to every player as they're
  taken: LookAtTopPutMatching `revealTaken` puts `revealTaken` on the
  lookTop choice, and its handler sends a `CardRevealed` for each card
  chosen. The cards not taken stay seen by their controller only, and
  taking nothing reveals nothing. The game log names them (part 62).
- Card validation: `revealTop` and `revealTaken` only on
  LookAtTopPutMatching, and not both. The narration says "you may reveal
  and put".
- Tests: rules simplifications part 63 (3 tests: Commune with Beavers in a
  three-player game, online too; taking nothing, and Zimone's Experiment's
  two cards; a card-data check that every built LookAtTopPutMatching card
  has `revealTop`/`revealTaken` exactly when its Oracle text reveals).

### Rules simplifications, part 62: revealed cards are seen by everyone (2026-12-16)

Two more simplifications recorded only in docs/commander.md; they're in
docs/decisions.md now, fixed. Atraxa, Grand Unifier had the same one as
Satyr Wayfinder and is fixed with it.

- **Fixed: "reveal the top four cards of your library"** (Satyr Wayfinder;
  Atraxa's top ten). LookAtTopPutMatching `revealTop`: a `CardRevealed`
  event for each card, and the choice that follows has `revealed`, so
  every player sees the cards while their controller chooses (redact.ts
  `visibleCards` and the view's cards). The card taken into hand stays
  known there, face up to everyone (fixed in part 64; this line first said
  it was hidden again).
- **Fixed: "play with the top card of your library revealed"** (Oracle of
  Mul Daya). The card field `revealLibraryTop` (replacing its
  `lookAtLibraryTop`): `revealedLibraryTop` in typerules.ts; everyone's
  `visibleCards` include that top card; the player view's `revealedTop`
  (any viewer) shows it face up on the library pile ("Library (top
  revealed)"). The next top card is revealed as soon as it's on top.
- The game log now names revealed cards ("P1 reveals Island."), for every
  reveal; it used to skip them, so other players never read what was
  revealed (Fact or Fiction, Memories Returning, the snarls' reveal...).
- LookAtTopPutMatching's narration says "reveal" when it does, and where
  the rest go (the graveyard, staying on top, or the bottom).
- Tests: rules simplifications part 62 (3 tests: Satyr Wayfinder in a
  three-player game, online too; Atraxa's ten reveals; Oracle of Mul Daya
  for every viewer, online by alias, the next top revealed, hidden again
  without it). The Satyr Wayfinder test in eoc-cards expected the opponent
  not to see the four cards; it now expects them to.

### Rules simplifications, part 61: Inspirit's counters chosen as it resolves, and the Gingerbrute's mana cost (2026-12-16)

Two more simplifications recorded only in docs/commander.md; they're in
docs/decisions.md now, fixed. The commander.md note that explore keeps a
nonland card on top was out of date (fixed in part 4) and now says so.

- **Fixed: Inspirit, Flagship Vessel.** "Put your choice of a +1/+1 counter
  or two charge counters on up to one other target artifact": the trigger
  goes on the stack with only its target, and its controller chooses the
  counters as it resolves (rule 608.2d). Before, the choice was a mode made
  as the trigger went on the stack.
  - AddCounters `orCounters: { counter?, amount }`, the other choice; the
    choice is a `chooseOption` with `forResolution: 'counterChoice'`, the
    target in `onto` and the counters of each option in `counterChoices`
    ("A +1/+1 counter", "Two charge counters"). No target left, no choice.
  - Card validation: `orCounters` only on AddCounters with a fixed amount
    and one chosen target, and different from the first choice.
  - The computer puts charge counters on a Spacecraft or Planet (or an
    artifact that isn't a creature) and a +1/+1 counter on a creature.
  - Narration ("put your choice of a +1/+1 counter or 2 charge counters on
    up to one other target artifact"), board and terminal labels.
- **Fixed: the Gingerbrute token's mana cost.** "(This token's mana cost is
  {1}.)": the token now has that mana cost, so its mana value is 1, not 0.
  Card validation used to reject any token with a mana cost; it now allows
  one (without {X}), and a card-data test checks every token's mana cost
  against its Oracle text (only the Gingerbrute has one).
- Tests: rules simplifications part 61 (4 tests), the Inspirit test in
  eoc-cards (it was a mode; now the choice comes as it resolves), and the
  token mana-cost test in cards.test.ts.

### Rules simplifications, part 60: Fact or Fiction lets you choose the opponent (2026-12-16)

One more simplification recorded only in docs/commander.md; it's in
docs/decisions.md now, fixed.

- **Fixed: who separates Fact or Fiction's cards.** "An opponent separates
  those cards into two piles": with more than one opponent, the caster now
  chooses which one as it resolves (the five cards are revealed first). It
  used to be the next opponent in turn order.
  - The existing `chooseOpponent` step gets a new purpose, `separate`; the
    revealed cards wait in `Resolving.separating` (sent with aliased card
    references, like the rest of `resolving`). The opponents are listed
    from the next in turn order, and the computer takes the first.
  - With one opponent nothing changes: they separate the cards at once.
  - Labels in the browser board and the terminal client (the terminal also
    gets labels for Abstract Performance's and Plargg and Nassari's
    opponent choices, which used the Fate fallback text).
- Tests: rules simplifications part 60 (3 tests: the caster picks the
  second opponent, who separates the piles; the computer chooses and plays
  it out, and a two-player game skips the choice; online, only the caster
  is asked and the aliased action comes back as the engine's).

### Rules simplifications, part 59: "must be blocked if able" as far as possible, and Shark Typhoon's cycle trigger (2026-12-15)

Two simplifications found in engine comments, never recorded in
docs/decisions.md; both are there now, fixed.

- **Fixed: "must be blocked if able"** (Magitek Scythe, The Masamune). A
  blocking declaration must meet as many of these requirements as any legal
  declaration could (rule 509.1c). A creature blocking another attacker may
  have to block the one that must be blocked instead, and a menace creature
  that must be blocked can take two blockers away from another attacker.
  Before, it was enough that no creature left over could block it.
  - `requiredBlocks` (engine/src/combat.ts) finds the most requirements that
    can be met at once, with a matching over the possible blockers (each
    blocks one attacker; menace needs two).
  - The legal declarations all start from those blocks. The computer keeps
    its own blocks where they fit with them.
  - The board shows "Must be blocked" for The Masamune's creature too (it
    only showed Magitek Scythe's).
- **Fixed: Shark Typhoon's "when you cycle this card".** It's now its own
  triggered ability, put on the stack above the cycling ability, so the Shark
  comes before the draw, players can respond between them, and it resolves
  even if the cycling ability is countered. Its X is the X paid for cycling.
  The cycling ability is marked `cycling`; the trigger is `Cycled`, made by
  the engine from `cyclingEffects` (card data can't hold one of its own).
- **Tests:**
  - Part 59:
    - The Masamune's creature must be blocked instead of another attacker;
      the listed declarations, the computer and the board.
    - Two requirements and two blockers that can each block different ones.
    - A menace creature that must be blocked, with two blockers and with
      one.
    - Shark Typhoon's trigger above the cycling ability, its X, and the
      data check.

### Rules simplifications, part 58: "you may" as lands enter, and Sphinx's Approach (2026-12-15)

- **Fixed: lands put onto the battlefield by a spell or ability.** Shock
  lands ("you may pay 2 life"), snarls and the reveal lands ("you may reveal
  a ... card from your hand") and Theorist's Sanctum ("you may behold a
  Jace") now ask the player they enter under. Before, shock lands always
  entered tapped and the others revealed whenever they could. Examples:
  Nature's Lore or Skyshroud Claim finding Breeding Pool, Eureka Moment
  putting a snarl from your hand.
  - Not asked when you can't pay or reveal, when the effect puts the land
    onto the battlefield tapped (Farseek), or when it enters untapped anyway
    (Wandering Minstrel). Playing the land already asked.
  - The question stops the action, then applies it again with the answer,
    like Library of Leng and miracle (`LandEntryQuestion`, `chooseOption`
    with `landEntry`, `GameState.landEntryChoices`, the card's
    `entryReveal`). The player asked sees the land, even while it's still in
    their library; opponents don't until it enters.
- **Fixed: Sphinx's Approach.** "You may exile this spell and four cards
  named Sphinx's Approach": you choose exactly four (which ones, with more)
  or none (`exileNamedToSearch`), and only then search.
- **Computer players:** they always reveal; they pay 2 life for a shock land
  only on their own turn with 10 or more life; they exile for Sphinx's
  Approach when a Sphinx is left in their library.
- **Card audit:** the "you may" check knows the mechanisms that are optional
  by their choice; the rest of its 48 flags were read by hand and are listed in
  docs/card-audit.md. It now reports 0.
- **Tests:**
  - Part 58:
    - Nature's Lore with a shock land: pay, don't pay, and too little life.
    - Skyshroud Claim with two shock lands asks for each.
    - Eureka Moment with a snarl (reveal or not, nothing to reveal) and with
      Theorist's Sanctum.
    - Farseek and playing a land aren't asked.
    - Sphinx's Approach: four of your choice or none, and the computer's
      choice.
    - The computer's shock land payment.
  - Older test changed to the new rule: Sphinx's Approach.

### Rules simplifications, part 57: targets under a total mana value cap, and "up to that many" reflexive targets (2026-12-15)

- **Fixed: the last four cards that chose as they resolved.** Each now
  chooses targets as the spell is cast or the ability goes on the stack, so
  hexproof, ward and "becomes the target" apply and a target that's gone is
  skipped.
  - Scout for Survivors targets up to three creature cards in your
    graveyard with total mana value 3 or less. Each returns with a +1/+1
    counter.
  - Phoenix, Warden of Fire's chapter III targets any number of your
    creature cards with total mana value 6 or less.
  - Loamcrafter Faun: discard any number of land cards, and a reflexive
    trigger targets up to that many nonland permanent cards in your
    graveyard. Discarding none makes no trigger.
  - Seasoned Cryomancer: a reflexive trigger taps up to one target creature
    per nonland card discarded and puts a stun counter on each.
- **Engine:**
  - `groupManaValueAtMost` on a target group caps the total mana value of
    its targets. The legal-action list leaves out combinations over the cap,
    and a chosen set over it is rejected.
  - `repeatSlots` on a reflexive trigger's effect gives it that many "up to
    one" target slots, each followed by its `perAnyTarget` effects. The
    number is fixed as the trigger is created.
  - A follow-up on a target that's gone (Cryomancer's stun counter) is no
    longer put on the previous target instead.
  - The old resolve-time paths stay, for games saved mid-ability.
- **Narration:**
  - "When you do" reads the reflexive trigger's own effects; it used to say
    "return a target creature card" for every card.
  - Repeated "up to one" slots read together ("up to three target creature
    cards"), and follow-ups on them read "each of them".
  - Graveyard targets read "creature card", and a Discard filter reads
    "land cards".
  - A self-only enters trigger reads "When this enters" (it said "this or
    another").
- **Card audit:** "missing targets" is now 0.
- **Tests:**
  - Part 57:
    - Scout for Survivors: the cap, the listed choices, a target that left,
      and narration.
    - Phoenix's chapter III: the cap and the listed choices.
    - Loamcrafter Faun: one land gives one target, none gives no trigger.
    - Seasoned Cryomancer: a target that left keeps its stun counter off the
      other target.
    - The computer taps an opponent's creature, not its own.
  - Older tests changed to the targeting rule: Scout for Survivors, Phoenix,
    Loamcrafter Faun and Seasoned Cryomancer.

### Rules simplifications, part 56: "any number of target" objects are targets (2026-12-15)

- **The card audit reads the whole card.** Its "missing targets" check now
  looks inside modes, saga chapters, prepare and adventure spells, kicked
  effects, reflexive and delayed triggers, granted abilities, emblems and
  quoted token abilities. It uses the engine's `CHOSEN_TARGET_KINDS`, skips
  "target" in rules about targeting, counts "a second target" as its own,
  and counts a target repeated across alternatives once. 95 flags became 4.
  docs/card-audit.md has the details.
- **Fixed: the cards it found.** Five cards chose their "any number of
  target" objects as the ability resolved. They now use `anyNumberOfTargets`,
  so the objects are chosen as the ability goes on the stack. Hexproof, ward,
  protection and "becomes the target" now apply, and a target that's gone by
  then is skipped.
  - Armory Automaton targets any Equipment, anyone's. Its "you may" is still
    asked as the trigger resolves, but not when it has no targets.
  - Depthshaker Titan targets your noncreature artifacts.
  - Deepglow Skate targets any permanents and doubles every kind of counter
    on each. The engine used to choose for you, as for Proliferate.
  - Guardian of Faith targets your other creatures.
  - Perpetual Timepiece's exile ability targets cards in your graveyard.
- **Engine:**
  - `DoubleCounters` works on its targets.
  - `AttachToThis` also checks that its source is still the same object.
  - An optional trigger whose targets were all left out resolves without
    asking.
  - The old resolve-time paths stay, for games saved mid-ability.
- **Computer players:**
  - They take any Equipment.
  - They double good counters on their own permanents and bad ones on
    opponents'.
  - They phase out only creatures that an opponent's spell or ability
    targets.
  - They animate only token artifacts.
  - They shuffle the graveyard back only when their library has fewer than 10
    cards.
- **Still chosen as it resolves** (docs/decisions.md):
  - Phoenix, Warden of Fire's chapter III and Scout for Survivors (targets
    under a total mana value).
  - Loamcrafter Faun and Seasoned Cryomancer ("up to that many" in a
    reflexive trigger).
- **Tests:**
  - Part 56:
    - Armory Automaton: targets, a target that left, declining, and no
      question without Equipment.
    - Guardian of Faith saves a creature from removal (the computer too).
    - Deepglow Skate and Perpetual Timepiece narration, and the computer
      keeping its Timepiece.
  - Older tests changed to the targeting rule: Armory Automaton,
    Depthshaker Titan (two tests), Deepglow Skate and Perpetual Timepiece.

### Rules simplifications, part 55: the Kindred card type, and changeling (2026-12-15)

- **Kindred (rule 308):** `CARD_TYPES` has `kindred`. Its subtypes are
  creature types, and it never makes an object a creature. Eldrazi
  Conscription is now a Kindred Enchantment — Eldrazi Aura and Formless
  Genesis a Kindred Sorcery — Shapeshifter, as printed. Kindred counts as a
  card type wherever card types are counted (Tarmogoyf, "card types among
  cards in all graveyards", chosen cards' card types). Card validation
  accepts creature types on a kindred card and refuses a card whose only
  type is kindred.
- **Changeling (rule 702.73a):** the new `Changeling` keyword: "this object
  is every creature type", in every zone (Formless Genesis in your hand or
  graveyard is a Dragon; its Shapeshifter token is too). Only creatures and
  kindred objects get creature types (rule 205.3d). The engine has one place
  for it (`isEveryCreatureType`, `definitionSubtypes` and
  `definitionHasSubtype` in cardface.ts). Subtype filters, behold, "reveal a
  [type] card" lands, "if you control a [type]", Path of Ancestry's "shares a
  creature type" and the chosen cards' subtypes all use it.
- **Layers:** an effect that sets creature types overrides changeling
  (Darksteel Mutation's token is only an Insect). Losing all abilities
  doesn't, because changeling applied in layer 4 before the loss in layer 6
  (Observed Stasis). `CardDefinition.everyCreatureType` carries this through
  the layers; card data can't set it.
- **Board:** a changeling's type line keeps the types it has otherwise ("Token
  Creature — Shapeshifter") and lists Changeling with its keywords. The view
  doesn't list some 300 creature types.
- Tests (part 55): Eldrazi Conscription's types, Eldrazi subtype and Tarmogoyf
  count; Formless Genesis is every creature type in hand, graveyard and
  exile; the token has changeling and the short type line; Darksteel Mutation
  overrides changeling and Observed Stasis doesn't; card validation. Client:
  the Kindred type lines.

### Rules simplifications, part 54: you choose which floating mana pays a cost (2026-12-15)

- **The rule (601.2h):** the player chooses which mana in their pool pays a
  cost. Every action that pays mana (casting, activating, a paid mana
  ability, a "pay {X}" decision, an attack tax, ward's generic payment,
  foretell, suspend) can carry `keepMana`: the floating mana to keep. The
  cost is paid from the rest, and the action is refused when the rest can't
  pay it, when you'd keep mana you don't have, or when the amounts aren't
  whole numbers of {W}, {U}, {B}, {R}, {G} or {C}. With nothing kept the
  engine pays as before (colorless first, then W, U, B, R, G). The engine
  reads it in one place (`ctx.keepMana`, used by `payMana`).
- **Board:** while paying, the payment bar shows your floating mana (with
  what the marked sources will add) as chips; click one to keep it floating,
  click again to spend it ("Keeping {W} floating"). Clear resets it. A paid
  mana ability (Signet, filter land) with a choice asks "pay {1} with which
  mana?" and lists every way.
- **Computer:** its planner tries each way of paying a paid mana ability's
  cost, so Island → Azorius Signet → Dimir Signet → Rakdos Signet now pays
  {W}{B}{B}{R} by keeping the {W} (`paymentChoices`, shared with the board).
- The terminal client still pays the default way.
- Tests: `simplifications-part8.test.ts` (part 54: four tests),
  `client/test/keep-mana.test.ts` (four).

### Rules simplifications, part 53: Umezawa's Jitte's "choose one", and the computer's paid mana abilities (2026-12-14)

- **Modal activated abilities:** "Remove a charge counter from Umezawa's
  Jitte: Choose one —" is one ability with three modes
  (`ActivatedSpec.modes`; `effects` stays empty). The mode is chosen as it's
  activated (rule 602.2b): `ActivateAbility` has a `mode`, legal actions list
  each mode (with its own targets), and the engine rejects a missing mode or
  a mode on an ability that has none. The stack item keeps the chosen mode's
  effects. The board and terminal show each mode as its own entry
  ("remove a charge counter from this: Choose one — you gain 2 life"); the
  ability text now names "remove a counter" costs. Card validation checks
  modes.
- **The computer's paid mana abilities:** the mana planner chains any number
  of paid mana abilities (filter lands, Signets) in any order, each paid
  from plain taps, the pool or an earlier one's mana. It remembers the board
  states it has tried, so a cost it can't pay gives up quickly (a budget of
  600 states). It used to stop at two.
- **Recorded, not changed:** the engine chooses which floating mana pays a
  generic cost (colorless, then W, U, B, R, G); the rules let the player
  choose (rule 601.2h). A new row in `docs/decisions.md`.
- Tests: `simplifications-part8.test.ts` (part 53: four tests). The older
  Jitte tests (`fin-set-cards.test.ts`) used three separate abilities; they
  now use ability 0 with modes 0-2.

### Rules simplifications, part 52: Vivi Ornitier's mana ability, and back faces with no mana cost (2026-12-14)

- **Vivi Ornitier:** "{0}: Add X mana in any combination of {U} and/or {R}"
  is now a real mana ability (rule 605): no stack, the mana is there at once.
  Legal actions offer one choice per mix ({U}{U}, {U}{R}, {R}{R} at power 2);
  the action's new `mix` field says which. It's offered only during your turn
  (`manaAbility.yourTurnOnly`), once each turn, and not while X is 0
  (`anyCombination` marks the mix). The board's mana menu shows each mix.
- **The computer's mana planner** now uses all the mana a multi-mana source
  makes: Vivi's mix pays different colored symbols in one activation, and
  the spare mana of any "Add two or more" source pays generic (it used to be
  counted only for generic, so Vivi alone couldn't pay {1}{U}).
- **Back faces have no mana cost:** a transformed permanent's back face
  shows no mana cost but keeps its front face's mana value (rule 712.8e); a
  melded permanent's mana value is the total of both front faces' (712.8g,
  `objectManaValue`; Fang's `meld.manaCost` stand-in is gone); a permanent
  copying a back face has mana value 0. Reanimate-style "that card's mana
  value" and the chosen-cards totals now use the same rule.
- **Devotion** (Purphoros, Clive) counts the mana costs permanents have now:
  a copy counts what it copies, a back face counts nothing.
- **Card inspector:** a transformed or melded permanent shows its back face
  (name, its own Oracle text, no cost) instead of the front card; the view
  sends its `definition` as it does for copies.
- Tests: `simplifications-part8.test.ts` (part 52: five tests),
  `client/test/back-faces.test.ts` (two). The older Vivi tests
  (`fin-set-cards.test.ts`) expected one color per activation on the stack;
  they now expect mixes and no stack. The Ragnarok test expected the
  "{5}{B}{G}" stand-in cost; it now expects no cost and mana value 7.

### Rules simplifications, part 51: Auras put onto the battlefield, and any X for Tester of the Tangential (2026-12-14)

- **Animate Dead without being cast:** an Aura put onto the battlefield
  chooses what it enchants among what it could legally enchant (rule
  303.4f); for Animate Dead that's a creature card in any graveyard
  (`auraHosts`), and its "when this Aura enters" trigger returns it. The
  computer picks the best creature card.
- **More ways to put an Aura onto the battlefield:** putting a permanent
  from your hand (Mind into Matter, Anticausal Vestige), Chaos Warp's
  revealed card, and a library search now ask what an Aura enchants (they
  used to leave it unattached, so it went to the graveyard). With nothing it
  could enchant, it stays where it was.
- **Tester of the Tangential:** "you may pay {X}" takes any X, 0 included,
  limited only by mana (legal actions list each X the pool covers; the board
  shows a button for each X you can pay, highlighting the counters it has).
  The computer still pays as many as it has counters.
- **Casualty:** two instances can't happen with the cards built here
  (Silverquill is the only source and is legendary); recorded in
  `docs/decisions.md`.
- Tests: `simplifications-part8.test.ts` (part 51: four tests). The older
  Tester test (`sos-cards.test.ts`) expected X from 1 to its counters; it now
  expects X = 0 listed, and any X the pool covers.

### Rules simplifications, part 50: Choreographed Sparks' copy and the computer foretelling (2026-12-14)

- **Choreographed Sparks:** "The copy gains haste and 'At the beginning of
  the end step, sacrifice this token'" is now an effect on the token (a
  TemporaryEffect with the new `indefinite` duration: as long as it stays on
  the battlefield, under anyone's control), not part of its copiable values
  (rule 400.7a). A copy of the token (Rite of Replication) has neither.
  Granted "at the beginning of the end step" triggers now trigger like
  granted attack triggers (`triggers.ts`).
- **Foretell and the computer:** with nothing better to do in its second
  main phase, the computer pays {2} and foretells its most expensive
  foretell card (tapping for it first), then casts it from exile on a later
  turn, with the "if this spell was cast from exile" bonus (Ultimate Magic:
  Holy and Meteor, Lifestream's Blessing).
- **Opal Palace:** checked; `docs/decisions.md` now says what happens (you
  tap your own sources; floating Opal mana goes to a commander first).
- Tests: `simplifications-part8.test.ts` (part 50: two tests). The older
  Choreographed Sparks test (`sos-cards.test.ts`) looked for the end-step
  trigger in the token's definition; it now checks the granted effect.

### Rules simplifications, part 49: Library of Leng's replacement and Deflecting Palm's sources (2026-12-14)

- **Library of Leng:** "If an effect causes you to discard a card, discard
  it, but you may put it on top of your library instead of into your
  graveyard" is now asked as the card is discarded (`chooseOption` with
  `leng`; the action is applied again with the answer, saved in
  `GameState.lengChoices`, redacted as `drop`). A card put on top goes
  straight there: it never reaches the graveyard, the `Discarded` event still
  happens, and other players don't see which card it was. Two or more put on
  top at once are arranged by their owner (choice purpose `topOrder`, which
  replaces `libraryTopInstead`). `discard()` takes `asCost`: additional costs,
  activated abilities' costs, ward and a triggered ability's discard cost
  (EffectSpec `paidAsCost`, CardChoice `asCost`) aren't replaced. The AI puts
  a nonland card with mana value 3 or more on top, or a land while it has
  fewer than three.
- **Deflecting Palm:** "a source of your choice" also offers what a spell or
  ability on the stack refers to (an ability's source in a graveyard, card
  targets) and waiting delayed triggers' sources. The prevented damage is
  dealt back to the source's last controller, or its owner (rule 108.4a).
- Tests: `simplifications-part8.test.ts` (part 49: five tests, including
  the computer's answer and the card staying hidden online). The older
  Library of Leng test (`sos-cards.test.ts`) expected the card to reach the
  graveyard first; it now answers the question as the card is discarded. The
  test helper `settle` answers "into your graveyard" unless told to accept.

### Rules simplifications, part 48: casualty paid as you cast, and miracle as the card's own trigger (2026-12-13)

- **Casualty (Silverquill, the Disputant):** "Each instant and sorcery spell
  you cast has casualty 1" is now an optional additional cost paid while
  casting (StaticSpec `yourInstantsAndSorceriesHave.casualty`). The CastSpell
  action takes `casualty` (the creature sacrificed); legal actions list
  `casualtyPool` (creatures you control with enough power, not one the
  spell's own sacrifice cost uses). The spell records `casualtyPaid`, and
  its own cast trigger copies it. The board asks "casualty: you may
  sacrifice a creature" when casting (identical tokens show once); the AI
  sacrifices a small token or creature, never something valuable.
- **Miracle (Lorehold, the Historian):** "Each instant and sorcery card in
  your hand has miracle {2}" (StaticSpec
  `handInstantsAndSorceriesHaveMiracle`). As the first card of the turn is
  drawn, its owner chooses whether to reveal it (`chooseOption` with
  `miracle`, the action applied again with the answer, saved in
  `GameState.miracleChoices`, redacted as `drop`). Revealed, the card's own
  trigger goes on the stack ("you may cast it for {2}"). Other players see
  the question without its options. The AI reveals only when it can pay.
- Tests: `simplifications-part8.test.ts` (part 48: seven tests, including
  the online aliasing of the casualty pool and the hidden miracle question),
  `client/test/casualty-choice.test.ts`. The older Silverquill and Lorehold
  tests (`sos-cards.test.ts`) expected the old triggers; they now cast with
  `casualty` and answer the reveal question. The test helper `settle`
  reveals a miracle card unless told to decline.

### Rules simplifications, part 47: Gilgamesh's Samurai, annihilator and spells that can't be copied (2026-12-13)

- **Gilgamesh, Master-at-Arms:** "When you put one or more Equipment onto
  the battlefield this way, you may attach one of them to a Samurai you
  control" is now a reflexive trigger on the stack (new effect
  `AttachOneOfPut`, with the Equipment fixed as `equipmentPut`). As it
  resolves you choose one of those Equipment (choice purpose `attachOneOf`),
  then the Samurai, if you control more than one. The card data field
  `attachOneToThis` became `attachOneTo` (a filter: Samurai). The AI
  attaches its best Equipment.
- **Annihilator:** Eldrazi Conscription's "has annihilator 2" is the
  enchanted creature's own attack trigger (StaticSpec `annihilator` on an
  EquippedCreature static, added in `currentDefinition` like granted
  myriad), not the Aura's. A creature that loses all abilities after it was
  enchanted doesn't annihilate; the +10/+10 still applies.
- **"This spell can't be copied":** checked that every spell-copy path
  (storm, Silverquill's casualty, replicate, demonstrate, Ether's next
  spell, Mirrorwing)
  goes through a copy effect that checks it; the decisions note said storm
  wasn't covered, which was out of date.
- Tests: `simplifications-part8.test.ts` (part 47: five tests). The older
  Gilgamesh test (`fin-set-cards.test.ts`) expected the old immediate
  attach-to-himself choice; it now expects the reflexive trigger's choice.

### Rules simplifications, part 46: triggers with the right timing (2026-12-13)

- **Stensian Sanguinist:** "Whenever that creature deals combat damage to a
  player this combat" now ends with that combat phase. A delayed trigger
  can last "this combat" (`thisCombat` on CreateDelayedTrigger and on the
  delayed trigger); it's removed as the end of combat step ends.
- **Choreographed Sparks:** the token copy of a creature spell has haste and
  "At the beginning of the end step, sacrifice this token" as abilities of
  its own (its copy definition), rather than haste until end of turn and a
  one-time sacrifice. A copy made during an end step keeps haste through the
  next turn and is sacrificed at the next end step.
- **Animate Dead:** the Aura enters attached to the creature card in the
  graveyard, and its "When this Aura enters, if it's on the battlefield"
  trigger returns the card under your control and attaches the Aura (new
  effect `ReturnEnchantedCard`). Players can respond in between: exiling the
  card puts the Aura into the graveyard and nothing returns. Afterwards it
  enchants only that creature (`CardInstance.enchantsReturned`, redacted as
  `refs`), so it goes to the graveyard when the creature dies. The game's
  sanity checks (`bots/src/invariants.ts`) allow that one attachment to a
  card off the battlefield.
- Tests: `simplifications-part8.test.ts` (part 46: four tests). The older
  Choreographed Sparks test (`sos-cards.test.ts`) checked the old one-time
  sacrifice flag; it now checks the token's own haste and end-step trigger,
  and that it's sacrificed at the end step.

### Rules simplifications, part 45: which "exile it instead" applies (2026-12-13)

- When a Darkness Crystal and another effect would both exile a dying
  creature instead (a second Crystal, Hades, a finality counter, unearth,
  Garruk, Veiled Butcher, or a spell's "if it would die this turn, exile it
  instead" such as Essence Burn and Wilt in the Heat), the creature's
  controller chooses which applies (rule 616.1). Only the Crystal does more
  (2 life for its controller, and it can return the card later), so
  choosing another keeps both from the opponent. Each option is named after
  its source ("Its finality counter: exile it", "Hades, Sorcerer of Eld:
  exile it", "The Darkness Crystal (P1)"). The computer always picks the
  plain exile. Several effects that only exile it are applied without
  asking: the result is the same.
- One decision for every zone change (`exileInstead` in `state.ts`), used by
  `moveCard` and by `putIntoGraveyard`. A creature exiled instead no longer
  counts as dying anywhere: its "dies" event (narration, "when this creature
  dies" abilities granted until end of turn) is no longer sent when Hades, a
  finality counter or a Crystal exiles it.
- Hades: cards milled into exile no longer count as "put into a graveyard
  from a library this turn".
- The question is the Darkness Crystal question from part 44 (`chooseOption`
  with `darkness`); its options can now be null for "another effect" in
  `darkness.crystals` and `GameState.darknessChoices`, and the answer is keyed
  by the creature's object number before it moves.
- Tests: `simplifications-part8.test.ts` (part 45: seven tests).

### Rules simplifications, part 44: choices made at the right moment (2026-12-12)

- **Tester of the Tangential:** "you may pay {X}. When you do, move X +1/+1
  counters from this creature onto another target creature" is now a
  reflexive trigger. Nothing is targeted as the beginning-of-combat trigger
  goes on the stack; you choose X and pay as it resolves, then the "when you
  do" trigger targets another creature. Its X is the X paid, fixed as it's
  created (reflexive `{of: 'x'}` amounts). The computer pays only when it
  controls another creature, and now taps toward the largest X it can pay
  rather than settling for X = 1 after tapping one land.
- **Aerith Rescue Mission:** "Tap up to three target creatures. Put a stun
  counter on one of them." The caster chooses which as the spell resolves,
  from the targets still legal (new AddCounters field `onOneOfGroup`, the
  `addCounters` card choice); with one left it gets the counter without
  asking. The computer stuns the opponent's best creature.
- **The Darkness Crystal:** with two of them under different opponents, the
  dying creature's controller chooses which one exiles it (and whose
  controller gains 2 life), as rule 616.1 says. It's asked before the action
  that kills the creature, which is then applied again with the answer, like
  Moonlit Meditation's question (`chooseOption` with `darkness`; answers in
  the server-only `GameState.darknessChoices`, redacted as `drop`). Each
  creature dying at once gets its own question. The computer gives the life
  to the opponent with the most. Without anyone to ask, the first applies.
- The card audit (`card-audit.ts`) now counts the targets of a reflexive
  ("when you do") trigger, so Tester and 11 other cards with one (Auron, Yuna's
  Whistle, Weapons Vendor, …) are no longer listed as missing a target.
- Tests: `simplifications-part8.test.ts` (part 44: seven tests); the older
  Tester test (`sos-cards.test.ts`) and Aerith test (`fin-set-cards.test.ts`)
  expected the old simplified behavior (target before paying; stun on the
  first target) and now check the correct rule.

### Rules simplifications, part 43: "enters with" and "enters tapped" however a permanent enters, and on copies (2026-12-11)

- A permanent's "enters with" counters and "enters tapped" now apply however
  it enters (rule 614.1c), not only when it's cast:
  - **Slumbering Trudge** put onto the battlefield (Reanimate, a token copy
    from Rite of Replication) has X = 0, so it enters tapped with three stun
    counters.
  - **Centaur Vinecrasher** and **Luxknight Breacher** count the land cards
    in graveyards, or your other creatures and artifacts, however they enter,
    token copies included.
  - X counters (hydras, Hangarback Walker), converge, sunburst, multikicker
    and "mana spent to cast it" give nothing when the permanent wasn't cast,
    as before.
- A permanent that enters as a copy (Altered Ego, Phyrexian Metamorph,
  Cursed Mirror), cast or not, also gets the copied card's other entering
  rules (rule 707.5): enters tapped (a copy of Tonberry enters tapped with its
  stun counter), enters prepared (a copy of Adventurous Eater can cast a copy
  of Have a Bite), a Saga's lore counter (a copy of Summon: Choco/Mog starts
  at chapter I, which triggers), a planeswalker's loyalty, and the counters
  that depend on how it was cast. X is the spell's X when it was cast (rule
  107.3m): Altered Ego cast with X = 1 copying Slumbering Trudge gets one
  +1/+1 counter and two stun counters; with X = 2 copying Goldvein Hydra it
  gets four +1/+1 counters.
- A copy of a creature with a prepare spell becomes prepared with the copied
  card's spell (`becomePrepared` reads the copy).
- Code: `applyCastEntryRules` and `EntryCast` (`engine/src/state.ts`), used by
  `moveCard` (its new `cast` option), `createToken` (new `cast` argument) and
  `enterAsCopy` (`engine/src/stack.ts`, `entryCast(item)` for a resolving
  spell). The permanent spell's own X, converge, sunburst and multikicker
  lines moved into it.
- Still approximate (docs/decisions.md): a copy of a card with its own "enter
  as a copy" ability doesn't copy again.
- Tests (simplifications-part8, part 43): Slumbering Trudge reanimated and as
  a token copy; Centaur Vinecrasher reanimated and a token copy of Luxknight
  Breacher; Altered Ego copying Slumbering Trudge cast with X = 1 and
  reanimated, copying Goldvein Hydra with X = 2, Tonberry, Summon: Choco/Mog
  and Adventurous Eater.

### Combat on the board: who fights whom, stepping in, damage landing (2026-12-11)

- **Combat lines:** for as long as combat lasts, a red line runs from each
  attacker to the player or planeswalker it attacks (the dashes march toward
  the defender), and a teal line from each blocker to the attacker it
  blocks. Once an attacker is blocked its line to the player fades, so the
  fights read at a glance; an attacker whose planeswalker left combat
  attacks nothing and has no line (rule 506.4c). While you choose attackers
  or blockers, your choices show as thinner dashed lines before you confirm.
  The lines start and end at card edges and follow the cards every frame
  (tapping, stepping forward, a board scaled to fit), without re-rendering
  the board. Identical tokens in one stack share one line. The lines sit
  under the stack, menus and card previews, and never take clicks.
- **Stepping in:** attackers step toward the middle of the table and
  blockers step up to meet them (each seat steps toward the table's center;
  smaller steps with four players), replacing the fixed 8px lift. Your
  zone has 8px more room at its top (two and three players) so a creature
  stepping up isn't cut off.
- **Damage landing:** as combat damage is dealt, each creature that dealt
  it lunges at what it hit and springs back, together with the damage number
  and the hit card's shake. First-strike and regular damage each get their
  own lunge. Nothing moves with reduced motion.
- The attack and block declarations no longer also draw the passing orange
  arc (the combat lines replace it); the "Bot2 · Loamcrafter Faun attacks →
  You" notice is unchanged.
- Code: `game/combat.ts` (`combatLinks`, `edgePoint`, `lungeOffset`),
  `components/CombatLines.tsx`, `components/boardEls.ts` (finding a card,
  including a token inside a stack, `data-members`), `Impact.strike` in
  `game/session.ts` (combat damage's source; online games get it too), the
  lunge in `Impacts.tsx`, `TargetNotice.combat` in `game/targeting.ts`,
  styles at the end of `styles.css`.
- Tests: `client/test/combat-lines.test.ts` (lines for attacks on players and
  planeswalkers, blocks, blocked attackers, planeswalkers removed from
  combat, planned choices; line ends at card edges; the lunge's length) and
  `targeting.test.ts` (attack and block notices are marked as combat).
  Checked in the board preview at 1440px with two, three and four players.

### The board: whose move, where the turn is, whose turn starts (2026-12-11)

- **Your move:** the prompt bar starts with a gold **YOUR MOVE** chip
  whenever the game waits on you, with a warmer gold bar ("Your move for
  Bot1" while you control that player's turn, The Dominion Bracelet). While
  someone else decides, a quiet "Bot1's move" chip with thinking dots shows
  instead. The browser tab's title says "● Your move" too, for when another
  tab or window is in front.
- **The phase bar:** the steps sit in Magic's five phases (beginning, first
  main, combat, second main, ending; untap and cleanup have no priority),
  each phase a pill; the current phase is outlined in gold and the current
  step glows. Steps already done this turn fade. The active player's name
  has their seat's color dot (the same colors as the life totals). Steps
  are still the priority-stop buttons. Where the bar shares its row with the
  life totals (two and three players): below 1900px wide it leaves out "You
  have priority" (the prompt's chip says it), and below 1440px it shows only
  the player's name and leaves out the turn number (in the name's tooltip
  and the turn banner), so every step fits from 1280px up.
- **Turn banner:** as each turn starts, "Your turn" (gold) or "Bot2's turn"
  (in that seat's color) crosses the middle of the table for 1.6 seconds,
  with the turn number and who controls it if someone else does. It never
  takes clicks; with reduced motion it just appears and fades.
- Code: `game/turnSteps.ts` (`PHASE_GROUPS`, `stepState`, `moveChip`,
  `turnBanner`), `PhaseTrack` and `PromptBar` in `Game.tsx`, `seatColor`
  exported from `LifeTotals.tsx`, styles at the end of `styles.css`.
- Tests: `client/test/turn-steps.test.ts` (the five phases hold every step
  with priority in order; past, current and next steps; the chip's labels;
  the banner's labels). Checked in the board preview at 1280, 1366, 1440,
  1536, 1700, 1920 and 2560px with two, three and four players.

### "Your games" on the Home page (2026-12-11)

- The Home page lists your Commander and 60-card tables and your draft
  events that are still running, newest first, with the ones waiting on you
  at the top (gold): "Commander table C7KQ2MX · with Ann and Chocobo Bot ·
  Turn 7 · your move · last change 2 h ago". **Rejoin** takes you back to
  your seat in one click (no code to type, no deck to choose); **View** opens
  a finished one. It refreshes every 30 seconds and when you come back to
  the tab.
- Server: `GET /api/live` (signed in) answers `RunningGame[]`
  (`protocol.ts`) from `Lobby.runningGames`: the tables and events in the
  server's memory where you have a seat, plus saved ones not loaded since a
  restart. Only what every seat can see goes out (names, phase, turn or
  round, whether it waits on you); never accounts or cards.
- Saves: each save now also writes `players` (the accounts seated at it) and
  a `summary` (`LiveSummary` in `live.ts`, from `summary()` in `tables.ts` and
  `events.ts`); `LiveSaves.changed(code, item)` takes both. New migration
  `20261211180000_live_session_players.sql` adds the two columns (with a GIN
  index on `players`), fills them in for saves already there, and an
  eight-argument `save_live_session`. Tested on a local PostgreSQL 16: the
  fill-in, the new save, holds, the old six-argument save during a deploy,
  and players can't call it. `SavedTable` and `SavedEvent` keep `changedAt`
  so "last change" survives a restart. `HostedGame.status()` gives the turn
  and the seat a game waits on.
- Client: `components/RunningGames.tsx`, labels in `game/running.ts`;
  `TableMenu` takes a `rejoin` code (with "Try again" if the table is still
  moving to a new server); `eventLink.rejoin(code)`.
- Tests: `server/test/live.test.ts` "Your games" (a table for each player,
  nothing private in it, lobbies left out, the same list from the save after
  a restart, listed once after loading, finished; a draft mid-draft with a
  pick waiting, and from its save; `GET /api/live` for the signed-in player
  only); `client/test/running.test.ts` (the labels).

### Running games and draft events survive server restarts (2026-12-11)

- Until now tables and draft events lived only in the server's memory, so
  every deploy (or Render waking from sleep) lost them. Now each Commander or
  60-card table whose game has started, and each draft event once its draft
  has started, is saved in Supabase: a moment after each change, at once at
  turning points (a table's game starts or ends, an event changes phase), and
  all of them as the server shuts down (SIGTERM or Ctrl+C), before the
  connections close with code 1012.
- When a player rejoins (the browser does it on its own after a drop), the
  new server loads the table or event: the same game, version and card
  aliases, so the board carries on. An event's clocks stop while no server
  runs it.
- During a deploy the old and new servers overlap: each save is held by the
  server running it (a 90-second hold, renewed), so the new one loads it only
  after the old one lets go, waiting up to 20 seconds before answering
  "moving" (try again).
- New: `server/src/live.ts` (`LiveSaves`, `SupabaseLiveStore`,
  `MemoryLiveStore` for tests), migration
  `supabase/migrations/20261211120000_live_sessions.sql` (table
  `live_sessions` and its functions, server only), `AliasBook.toJSON` /
  `fromJSON` in the engine, `HostedGame.save()` and restoring from a save,
  `RunningServer.shutdown()`, error code `moving`. A save leaves out the card
  definitions (every server has them), so a game is about 90 KB, not 1 MB.
- Draft entries are refunded at startup only for events that aren't saved.
  Saves nobody holds that haven't changed for three days are dropped.
- Tests (`server/test/live.test.ts`): save timing; shutting down; two servers
  and holds; a game state's JSON round trip plays on the same; a table across
  a restart (same state, aliases and legal moves, then it plays on); a new
  server waiting for the old one; a server that died without letting go; a
  finished table's save deleted; a draft mid-pick (packs, picks, clock,
  entry kept) and mid-game; shutting down a real server (1012).

### Rules simplifications, part 42: divided damage and counters are announced with the targets (2026-12-11)

- Fury's "4 damage divided as you choose among any number of target
  creatures and/or planeswalkers" is now split as the trigger goes on the
  stack, with its targets (rule 603.3d), not one point at a time as it
  resolves. Magma Opus's 4 damage and Grove's Bounty's X +1/+1 counters are
  split as they're cast (rule 601.2d). Each target gets at least 1 and all of
  it is divided.
- New fields: `division` on CastSpell and ChooseTargets actions and on spell
  and ability stack items (one amount per target slot, 0 outside the split).
  `divisionOf`, `divisionProblem`, `defaultDivision` and `announceDivision` in
  `stack.ts`; `actionDivision` (exported) tells the browser what to ask.
- At resolution a target that's gone or no longer legal loses its share, and
  no one else gets it (rule 608.2b). A copy keeps the split (rule 707.10).
- Without a split (the computer, or targets chosen automatically): 1 each,
  then enough to destroy each creature or planeswalker in turn, the rest to
  the first player targeted; counters are spread evenly.
- Browser: after confirming the targets, a menu asks how much each target
  gets, one at a time (the last gets what's left). The stack shows each
  target's share, so opponents see it too.
- Older tests changed to the correct rule: Fury hard-cast
  (`fin-set-cards.test.ts`), Magma Opus and Grove's Bounty
  (`soc-cards.test.ts`) now give the split with the targets instead of
  answering a choice as it resolves.
- Tests (`simplifications-part8.test.ts`, part 42): Fury's split on the stack
  and applied; invalid splits refused; the default split; a removed target's
  share lost; Magma Opus's split with a player and its tap targets; a Rootha
  copy keeping the split; Grove's Bounty counters; the opponent's online view.

### Rules simplifications, part 41: proliferate chooses players; you choose the counters a cost removes (2026-12-11)

- Proliferate now lists the players with counters (poison) after the
  permanents, by player id, the same way Magma Opus's divided damage lists
  players. You may choose any of them, yourself included. Before, every
  opponent with poison got another automatically and yours never did. The
  browser shows each player as a button to choose or unchoose; the terminal
  lists them by name. The computer adds to opponents, never itself.
- "Remove X counters" (Moxite Refinery) and "remove three counters from
  among" (Tekuthal): you choose which counters. New ActivateAbility fields:
  - `counterRemovals`: one entry per counter (permanent and kind).
  - `counterPool`: only in legal actions; every counter that cost could take.
  The legal action carries the least useful counters as its default, which is
  what the computer uses; the browser asks which kind and how many, one kind
  at a time (`countersLeft`, `withCounterRemovals` in `game/choices.ts`).
  Before, the engine always chose.
- Online fix: the browser renames player ids to names in what the server
  sends, but only renamed `player`, `opponent` and `defender` back. A choice
  whose `cards` list a player (Magma Opus's damage, now proliferate) sent a
  name the server didn't know. `cards` is renamed back too now.
- `docs/frontend-roadmap.md`: the rules-audit table is up to date (Ward,
  proliferate, X values and trigger order are fixed).
- Tests: part 41 in `simplifications-part8.test.ts` (7 tests, one an online
  alias check) and `packages/client/test/counter-choices.test.ts` (3 tests).

### Rules simplifications, part 40: choices the engine made for the player (Demonstrate, Temporal Extortion, Grief, Sword of Truth and Justice) (2026-12-10)

- Demonstrate (rule 702.144a): after you copy the spell, you choose the
  opponent who also copies it (`chooseOpponent` with the new purpose
  `demonstrate`; `Resolving.demonstrate` holds the spell and your copies
  meanwhile). With one opponent there's nothing to choose. Then each copy's
  controller may choose new targets. Before, it was always the next opponent
  in turn order. The computer picks the opponent with the least life. Copy
  creation is one helper now (`copySpellFor`).
- Temporal Extortion: "any player may pay half their life" asks the caster
  too, each player in turn order from the active player until one pays.
  The computer never pays to counter its own spell. The older Temporal
  Extortion tests in `fin-set-cards.test.ts` now answer the caster's question
  first (they expected only opponents to be asked).
- "Target opponent reveals their hand. You choose a ... card from it": the
  whole hand, lands included, is revealed to every player (`CardRevealed`
  events, so the cards stay known while they're in that hand). Before, only
  the chooser saw the cards they could pick. This covers Grief, Temporal
  Intervention, Poison the Waters, Solve for Disappointment, Null Summoner,
  Stinging Vitriol and Render Speechless.
- Sword of Truth and Justice already chose "a creature you control" on
  resolution; the note in decisions.md was out of date. A test now covers it.
- Tests: part 40 in `simplifications-part8.test.ts` (6 tests).

### Rules simplifications, part 39: "cast it right away" (cascade, Jodah, Herald of Amity, Paradigm) (2026-12-10)

- A card you may cast right away but don't now goes where the card says:
  - Cascade and Jodah: a found card that isn't cast goes on the bottom with
    the rest, in a random place among them (rule 702.85a). New effect field
    `uncastToBottom`, on the cascade trigger and Jodah's data.
  - Herald of Amity: an Aura chosen but not cast goes on the bottom with the
    other seven.
  - The permission carries `orBottom`, the number of cards put on the bottom
    with it. Discover already sent its card to your hand (`orHand`).
  - Before, these cards stayed in exile.
- Creative Technique's card stays in exile, as its text says ("Exile that
  card and put the rest on the bottom"). The old note in decisions.md was
  wrong about it.
- Paradigm is now a trigger at the beginning of your first main phase (new
  effect `ParadigmCast`). Players can respond to it, and the copy can be cast
  only as it resolves, at any timing. Before, the card got a permission that
  lasted the turn at sorcery timing.
- Tests: part 39 in `simplifications-part8.test.ts` (4 tests).

### Rules simplifications, part 38: dependency order, and crewing and added subtypes in timestamp order (2026-12-10)

- Dependency order (rule 613.8), where the cards here have it:
  - Layer 4 applies card types before subtypes. Whether a permanent is a
    creature changes what "is a black Dragon" does to it. So Eye of Nidhogg
    makes Phantom Train a Dragon even when the Train became a creature again
    after the Aura (a newer crew effect).
  - Ragost's "Artifacts you control are Foods" applies after the effects that
    make something an artifact. So a creature under Darksteel Mutation is an
    Insect artifact creature Food whatever the order, and Ragost can
    sacrifice it. Before, it wasn't a Food.
  - Ragost's "{2}, {T}, Sacrifice this artifact: You gain 3 life" is in
    layer 6 in timestamp order. An older Ragost's ability is lost to Darksteel
    Mutation's "loses all other abilities"; a newer one's isn't. Before, it
    was always lost.
- Crewing ("becomes an artifact creature") and subtypes added "in addition
  to its other types" now have their effect's timestamp. That covers Phantom
  Train's Spirit, Jenova's Mutant, Xu-Ifit's Skeleton and amass. New fields:
  `crewedTimestamp` and `subtypeTimestamps` on the card.
  - Phantom Train under Eye of Nidhogg is a Dragon; when its ability resolves
    again, it's a Dragon Spirit.
- An object keeps only the subtypes of the card types it still has (rule
  205.3d). Darksteel Mutation on a crewed Phantom Train leaves an Insect
  artifact creature that's still a Vehicle; before, it lost Vehicle.
  - Ultima's blight counter removes only land types, as its text says.
  - The full artifact, enchantment and land subtype lists from
    `data/types.json` are in `subtypes.ts`.
- Still simplified (docs/decisions.md, Layers): there's no general
  dependency check, only these cases.
- Tests: part 38 in `simplifications-part8.test.ts` (3 tests).

### Rules simplifications, part 37: "becomes a creature" in timestamp order for types, colors and base power and toughness (2026-12-10)

- "Becomes a creature" effects now apply in timestamp order (rule 613.7)
  with the static effects that set the same things. Before, the animation
  always came first for types and colors and always lost for base power and
  toughness. The newer effect wins in each layer:
  - layer 4, types and creature types;
  - layer 5, colors;
  - layer 7b, base power and toughness.
- The effects covered are BecomeCreature (Restless lands, Fractalize, Excava,
  Dance of the Manse) and Puppet Crafting. The statics they're ordered
  against are Darksteel Mutation, Eye of Nidhogg, Wrecking Ball Arm and
  Aettir and Priwen.
  - Darksteel Mutation over an older Restless Anchorage animation: a 0/1
    Insect artifact creature. An activation that resolves afterward makes it
    a 2/3 Bird with flying. It stays an artifact and not a land, because
    "It's still a land" keeps only the types it has at that point.
  - Fractalize after Wrecking Ball Arm or Eye of Nidhogg: an X+1/X+1 green
    and blue Fractal. Eye of Nidhogg's flying and deathtouch stay. Either
    one attached after Fractalize wins instead.
  - Puppet Crafting and Fractalize: whichever is newer sets the base power
    and toughness and the creature types.
- In cardface.ts, `becomesCreatureEffects` gives each effect its timestamp:
  the animation's own (`Animation.timestamp`) or the Aura's. These join the
  timestamp-sorted type and color loop. `becomesCreatureTimestamp` dates the
  definition's base power and toughness for layer 7b in `characteristics()`.
  It's only looked up when something else sets base power and toughness.
- Still simplified (docs/decisions.md, Layers):
  - dependency order (rule 613.8);
  - a crewed Vehicle's "becomes an artifact creature", and subtypes added
    "in addition to its other types" (Jenova's Mutants, Phantom Train),
    apply before other type effects whatever their timestamps.
- Tests: part 37 in `simplifications-part8.test.ts` (4 tests).

### Rules simplifications, part 36: layer 6 timestamps for becoming a creature and for zone changes (2026-12-10)

- Abilities a permanent gets from becoming a creature now have that effect's
  timestamp (rule 613.7a), so layer 6 orders them against "loses all
  abilities" and "loses flying" (rules 613.1f, 613.7). Before, they were
  always lost. New `Animation.timestamp`, set by the engine when
  `BecomeCreature` (and Dance of the Manse's return) applies.
  - Restless Anchorage: an activation that resolves after Observed Stasis
    enchants it makes a Bird with flying; one that resolved before doesn't.
    Colossus Hammer's "loses flying" works the same way.
  - Restless Spire's "during your turn, this creature has first strike" and
    Great Hall of the Biblioplex's "whenever you cast an instant or sorcery
    spell" trigger work under an older "loses all abilities". The static
    uses the later of the land's and the effect's timestamps
    (`staticTimestamp` in cardface.ts).
  - Its own printed abilities stay lost.
- A card gets a new timestamp in every zone it enters (rule 613.7d), not only
  the battlefield. Anger's "creatures you control have haste" from the
  graveyard dates from when Anger got there, so a creature that lost all
  abilities before then has haste.
- Still simplified (docs/decisions.md, Layers): dependency order (rule
  613.8), and a "becomes a creature" effect's types and base power and
  toughness against static effects that set them (Darksteel Mutation).
- Tests: part 36 in `simplifications-part8.test.ts` (6 tests).

### Rules simplifications, part 35: phasing (2026-12-10)

- Rule 702.26 (read from the November 2026 Comprehensive Rules), for Guardian
  of Faith, Clever Concealment, Teferi's Reproach and Ripples of Potential:
  - A permanent that phases out is removed from combat at once (702.26b,
    506.4); before, that waited for the next state-based check. An attacked
    planeswalker that phases out (or leaves) is no longer attacked: its
    attackers still attack, but nothing, and deal no unblocked damage
    (506.4c). New `CombatState.planeswalkersRemoved`.
  - Auras and Equipment attached to it phase out indirectly (`phasedOutWith`
    on the card) and phase in only with it, even when another player controls
    them (702.26g). Before, they phased in on their own controller's untap
    step. One that would phase out directly and indirectly at once (Clever
    Concealment choosing a creature and its Equipment) phases out indirectly
    (702.26h, `phaseOutAll`, `Resolving.phasedOut`).
  - "For as long as you control [it]" effects end when it phases out and stay
    ended (702.26f): Yuffie's gained control and Thancred Waters'
    indestructible.
  - Teferi's Reproach phases out the nonland permanents the player controls,
    including any they don't own.
- Tests: the part 35 block in `simplifications-part8.test.ts` (6 tests).

### Rules simplifications, part 34: The Dominion Bracelet; a computer controller decides in its own interest (2026-12-10)

- The Dominion Bracelet: "Equipped creature ... has '{15}, Exile The Dominion
  Bracelet: You control target opponent during their next turn. This ability
  costs {X} less to activate, where X is this creature's power.'" The ability
  is now the creature's (the Bracelet gives it, like Fallen Ideal's), so the
  creature's controller activates it, and a creature that loses its abilities
  loses it. New cost `exileGranter` exiles the permanent that gives the
  ability (`grantedBy`, set on the granted ability). The count
  `EquippedCreaturePower` became `SourcePower` ("this creature's power");
  `ifAttached` is gone.
- Rule 722: a computer player that controls another player's turn now
  decides in its own interest, not as that player would (`asController` in
  `bots/src/ai.ts`). It plays no land and casts no permanent spell for them;
  it uses their spells and abilities only where that helps it, scoring
  targets from its own side (`scoreForController`), so their removal goes on
  their own creatures; it attacks its other opponents with all their
  creatures and never itself (in a two-player game, nobody); it declines
  their "you may" abilities and aims their triggers its own way; and when
  they choose cards, they lose their best and get their worst
  (`controlledCardPick`). The less common choices are still made as the
  controlled player would.
- The game loop (`playGame`, used by the fuzz runs) and the terminal client
  now ask the controlling player's bot, as the browser and the server
  already did.
- Tests: the part 34 block in `simplifications-part8.test.ts` (7 tests,
  including the online check that the ability on the stack doesn't show the
  Bracelet's real id). The Bracelet tests in `eoe-set-cards.test.ts`
  activated the ability on the Bracelet; they now activate it on the
  creature.

### Rules simplifications, part 33: myriad from last known information; Espers to Magicite targets in exile (2026-12-10)

- Myriad (rule 608.2h): when the creature leaves the battlefield before its
  myriad trigger resolves (killed in response), the tokens are still made,
  copying the creature as it last existed on the battlefield (including what
  it was copying). As the creature leaves, `moveCard` keeps its copiable
  values and look on its waiting myriad triggers (`lastSourceCopy` on
  `AbilityItem` and `QueuedTrigger`, a `SourceCopy`). A creature still on the
  battlefield is copied as it is now, as before. The end-of-combat exile
  still happens.
- Espers to Magicite (rule 603.12): "When you do, choose up to one target
  creature card exiled this way" now targets as the reflexive trigger is put
  on the stack, instead of a choice on resolution. New target kind
  `TargetCardExiledThisWay`, with the effect's `exiledThisWay` list (each card
  and the object it became in exile; it replaces `copyFrom`). A creature card
  that was already in exile isn't a choice. If the target has left exile when
  the trigger resolves, there's no token. The `artifactCopy` card choice is
  gone; the browser lists the exiled cards as targets, as for other off-board
  targets. Computer players target the best creature card.
- Tests: the part 33 block in `simplifications-part8.test.ts` (6 tests,
  including an online alias check). The Espers tests in
  `precon-copies.test.ts` and `simplifications-part7.test.ts` expected the
  old choice on resolution; they now choose the trigger's target.

### Rules simplifications, part 32: what each convoking creature pays for (2026-12-10)

- Convoke (rule 702.51a): "for each colored mana in this spell's total cost,
  you may tap an untapped creature of that color ... for each generic mana,
  ... an untapped creature." The player already chose the creatures; now they
  also choose what each pays for. In the browser, after the creatures are
  chosen (or when there's only one set), if there's more than one way it
  asks "what do the convoking creatures pay for?", listing each way as "Rat
  pays {B}; you pay {2}{B}". It matters for what mana you pay and what's
  left floating (a black creature paying {1} instead of {B} leaves a
  different color in the pool).
- How: `CastSpell` takes `convokePays` (one `ConvokePayment` per creature
  in `convoke`: 'W', 'U', 'B', 'R', 'G' or 'generic'). The engine checks that
  each creature is that color and that the symbol is still unpaid. Without
  it, the engine assigns them as before. `convokeAssignments` lists the
  different ways (by what's left to pay); the browser uses it, with
  `withConvokePays` and `convokeWayLabel` in `game/choices.ts`. Choosing
  another way than the first drops the planned mana taps, so the player pays
  by hand.
- Computer players and the terminal client still let the engine assign.
- Tests: simplifications-part8.test.ts, part 32 (both ways and the mana left
  over, wrong colors and counts refused, the list of ways, no assignment,
  online through aliases); escalate-choice.test.ts (the client helpers).

### Rules simplifications, part 31: mulligans in rounds, and decayed on the stack (2026-12-09)

- Mulligans follow rule 103.5 now. Players used to decide one at a time, each
  finishing (with every mulligan and the bottoming) before the next. Now it
  goes in rounds: the starting player declares keep or mulligan, then each
  other player still deciding, in turn order, seeing the earlier
  declarations. Once everyone has declared, everyone who chose to mulligan
  does it at once: all their hands are shuffled away, then all draw new
  sevens. Right after that draw, each puts one card on the bottom for each
  mulligan they've taken (the first is still free with three or more
  players); then those players declare again. Keeping no longer asks for
  bottom cards, since they went on the bottom with each new hand.
- How: `mulligan.ts` was rewritten. The `mulligan` pending carries
  `takenBy` (every player's mulligans so far) and `mulliganing` (who declared
  a mulligan this round); `bottomCards` carries `takenBy` and `nextRound`.
  New event `MulliganDeclared`; `HandKept` lost its `bottom` field. A player
  who concedes while declaring or bottoming is skipped. The browser shows
  who else will mulligan, and its bottoming prompt now says it's for the new
  hand; the computer judges a hand at the size it already is.
- Decayed (rule 702.147a): "When this creature attacks, sacrifice it at end
  of combat" is a triggered ability on the stack, and the sacrifice is a
  delayed trigger that also uses the stack, acting only on the same object.
  Kavaron Harrier's "Sacrifice that token at end of combat" is a delayed
  trigger too (`EndStepLeave` with `leaveCards` now sacrifices or exiles).
  Both used to happen as the end of combat step began. The
  `sacrificeAtEndOfCombat` card flag is gone.
- Tests: mulligan.test.ts (rewritten for the rounds: declarations first,
  two players mulliganing together, bottoming right after the draw,
  conceding while bottoming); simplifications-part8.test.ts, part 31
  (decayed's two triggers, the same-object check). The Kavaron Harrier test
  now expects the sacrifice trigger on the stack before the Robot goes.

### Rules simplifications, part 30: myriad (2026-12-09)

- Myriad is now a keyword (rule 702.116a) with the triggered ability it
  stands for, the way prowess is. Blade of Selves gives it to the equipped
  creature ("Equipped creature has myriad"), so the trigger is the
  creature's own, and a creature that loses all abilities after being
  equipped has no myriad. Muddle's copy has the keyword too. Each instance
  triggers separately (rule 702.116b): two Blades, two triggers.
- "For each opponent other than defending player, you may create a token
  ... tapped and attacking that player or a planeswalker they control": as
  it resolves, you're asked about each of those opponents in turn order
  ("No token", "Attack the player", or "Attack <planeswalker>"). The tokens
  are created together after the last answer. It used to be one "you may"
  for every opponent, with players only.
- "Exile the tokens at end of combat" is a delayed triggered ability now: it
  goes on the stack at the beginning of the end of combat step, and players
  get priority before it resolves. It used to happen as the step began. The
  `exileAtEndOfCombat` card flag is gone; the trigger's `EndStepLeave` effect
  lists the tokens (`leaveCards`, each with its zoneChanges).
- How: the `Myriad` effect keeps `Resolving.myriad` (the creature, the
  opponents still to ask, the answers so far) and asks with a `chooseOption`
  (`forResolution: 'myriad'`, `myriad: { opponent, planeswalkers }`). The
  browser labels it "<creature>'s myriad: you may create a token copy ...";
  computer players always make the token and send it at a planeswalker about
  60% of the time, as with declared attackers.
- Also fixed: a choice made while a spell or ability resolves (`chooseOption`
  with `forResolution`) no longer waits on a player who has left the game.
  If the spell or ability left with its controller, the game goes on; if the
  chooser left, it continues without them (the next voter votes).
- Still approximate (docs/decisions.md): if the creature has left the
  battlefield before the trigger resolves, no tokens are made. New row:
  decayed's "sacrifice it at end of combat" doesn't use the stack yet.
- Tests: simplifications-part8.test.ts, part 30 (a "you may" per opponent in
  turn order, attacking a planeswalker, the exile trigger on the stack, two
  Blades, losing all abilities, conceding mid-choice, the computer's choice);
  the Blade of Selves tests in fin-set-cards.test.ts still pass, with
  `settle()` answering the new choice.

### Rules simplifications, part 29: each creature connives in turn (2026-12-09)

- Lethal Scheme ("each creature that convoked it connives") used to draw
  one card per convoking creature, discard that many, and hand the counters
  out by the nonland cards discarded. Now each creature connives on its own,
  one at a time (rule 701.50): when more than one is left, the player who
  controls them chooses which goes next (rule 701.50e); that creature's
  controller draws a card, then discards a card, and only a nonland discard
  puts a +1/+1 counter on that creature.
- A creature that convoked it and has since left the battlefield (Lethal
  Scheme can destroy one of its own convokers) still connives: its last
  controller draws and discards, and there's no counter to put (rule
  701.50c). With an empty hand after the draw, nothing is discarded.
- Lethal Scheme's target was "target creature"; its Oracle text says
  "target creature or planeswalker", which it now is.
- How: casting records which object each convoking creature was
  (`SpellItem.convokedObjects`, its zoneChanges). Resolving keeps the ones
  still to connive in `Resolving.conniving`; a `conniveOrder` choice picks
  the next, and its discard is a one-card choice that carries `conniver`, so
  the board reads "as <creature> connives". The computer picks a creature
  still on the battlefield first.
- Tests: simplifications-part8.test.ts, part 29 (two convokers in the chosen
  order, a land discard with no counter, a destroyed convoker that still
  connives, a planeswalker target).

### Rules simplifications, part 28: "each player" choices, then all at once (2026-12-09)

- "Each player sacrifices a creature" (and discards, keeps some and
  sacrifices the rest, puts a card from their hand onto the battlefield, or
  has one of their permanents destroyed by the caster's choice) used to do
  each player's part as soon as they chose. Now players still choose one at
  a time in turn order, seeing the earlier choices (rule 101.4b), but
  nothing happens until the last of them has chosen; then it's all done at
  once, as one event (rule 101.4). So a "one or more creatures die" ability
  sees one event, and state-based actions don't run between the choices.
- Cards chosen from a hand stay there until then, so the other players can't
  see which ones were chosen (rule 101.4a; the held choices are under
  `resolving`, where an opponent's hand cards show as "?").
- How: `queueChoices` marks the choices of one effect for two or more
  players with `together` (the effect's number). Answering one stores it in
  `Resolving.heldChoices` (with each card's zoneChanges); `continueResolving`
  does them all once no more of that group are waiting, skipping a card that
  has since changed zones (its player left the game). The actions themselves
  moved into `applyEachPlayerChoice`.
- Still approximate (docs/decisions.md): a few other "each player" choices
  (a tie for "greatest power", each player returning a card from a
  graveyard) still happen as each player chooses.
- Tests (simplifications-part8, part 28): Deadly Brew in a 3-player game
  (nothing sacrificed until the last choice; all three together); Pox Plague
  (a chosen card stays in hand, hidden from the opponent, until both have
  chosen).

### Rules simplifications, part 27: when a player leaves the game (2026-12-09)

- When the active player left the game (conceded, or lost on their own
  turn), the rest of their turn used to be skipped, and every spell on the
  stack went to its owner's graveyard, other players' spells too. Now the
  turn goes on to its end without them (rule 800.4). Their permanents, spells
  and abilities leave with them; everyone else's stay on the stack and
  resolve. Whenever the active player would get priority, the next player in
  turn order does (`givePriority` passes over a player who left). Nobody
  draws, attacks or discards to hand size for them, and the others' "at the
  beginning of the end step" abilities still trigger. Then the next player's
  turn begins. `abandonTurn` is gone.
- When a player left while others were passing, the priority round used to
  start over with the active player. Now priority continues from where it
  was: if the player who left had priority, the next player in turn order
  gets it (rule 800.4a), and passes already made by players still in the game
  still count (rule 117.4). `repairPending` is told who just left.
- Decisions only the active player makes are skipped once they've left:
  declaring attackers (nobody attacks) and discarding to hand size (the
  cleanup step ends). Trigger order starts with the next player
  (`aliveFromActive`).
- The browser and the terminal client say "(left the game)" next to the
  turn's owner; the invariant check now allows a turn whose player left (and
  checks nothing of theirs stays on the battlefield).
- Copy tokens: the "copy the printed card" row was out of date. Token copies
  already take the copiable values (copy effects and face-down status
  included); now verified by tests.
- Tests: elimination.test.ts (the empty-library and "active player leaves"
  tests now expect the turn to go on; new: passes still count, the player
  with priority leaves, leaving while declaring attackers, leaving while
  discarding to hand size); simplifications-part8 part 27 (Archfiend of
  Despair still triggers at the end step of a turn whose player conceded;
  token copies of an Altered Ego copying Solemn Simulacrum, and of a
  face-down creature).

### Rules simplifications, part 26: a copy's own "as this enters" abilities (2026-12-09)

- A permanent that enters as a copy (Altered Ego, Cursed Mirror, Phyrexian
  Metamorph) now also gets the copied card's own "as this enters" and
  "enters with" abilities (rule 707.5), whether it was cast or put onto the
  battlefield: devour (Altered Ego copying Mycoloth devours, two counters for
  each creature), Sin's "remove all counters", and "enters with N counters"
  (Altered Ego copying Rampant Rejuvenator gets its two counters and survives).
- The copy effect is fixed as it's chosen: a spell's `entryCopy` now carries
  the copy (`copy`), so an Altered Ego may devour the Mycoloth it copied and
  stays a Mycoloth. `entryCopyEffect` builds it; `enterAsCopy` applies it and
  the copy's counters. Put onto the battlefield, the copy's choices come right
  after the copy choice (`queueCopiedEntryChoices`), and its entering stays
  held until they're made.
- Devour's counters now come from the choice's `counterCount` (the copy's
  devour N), not from the spell card.
- Still approximate (docs/decisions.md): the copied card's other entering
  rules (enters tapped, enters prepared, a Saga's lore counter, X counters,
  another "enter as a copy") don't apply to the copy.
- Tests (simplifications-part8, part 26): Altered Ego cast as a copy of
  Mycoloth devours its Mycoloth and a token for four counters; returned by
  Reanimate as a copy of Mycoloth it devours before Bogwater Lumaret sees it
  enter; a copy of Rampant Rejuvenator enters with two counters.

### Rules simplifications, part 25: "as this enters" however it enters (2026-12-09)

- Devour (Mycoloth, Ribtruss Roaster, Famished Worldsire) and "you may have
  it enter as a copy" (Altered Ego, Cursed Mirror, Phyrexian Metamorph) used
  to apply only when the card was cast. Now they also apply when the card is
  put onto the battlefield while a spell or ability resolves (Reanimate, a
  token copy), through the same step Sin uses (part 24): the choice comes
  before the rest of that spell or ability.
- Nothing sees such a permanent enter until its choice is made. Its
  `CardMoved` or `TokenCreated` event is marked `entryChoicePending` (skipped
  by trigger detection), and the last queued choice holds a copy of the event
  (`heldEntry`); once answered, an `EnteredWithChoice` event releases it. So a
  reanimated Altered Ego that copies Orysa draws two cards with Orysa's "when
  this enters", Bogwater Lumaret gains its 1 life afterwards, and Sin enters
  with its counters already on it.
- State-based actions leave a permanent alone while its "as this enters"
  choice is open, so a 0/0 Altered Ego or Phyrexian Metamorph isn't put into
  the graveyard before it copies anything.
- Reanimate's "lose life equal to that card's mana value" uses the card as it
  was in the graveyard (rule 608.2h): 4 for an Altered Ego copying a
  five-mana creature.
- Still approximate (docs/decisions.md): a copy of a creature with devour or
  Sin's ability doesn't then devour, cast or not; and a held permanent that
  entered together with others counts as a separate event for "one or more"
  abilities.
- Tests (simplifications-part8, part 25): Altered Ego returned by Reanimate
  copies Orysa (survives as a 0/0 until then; the triggers come after the
  choice; Reanimate loses 4); Phyrexian Metamorph returned copies Colossus
  Hammer; Mycoloth returned devours two tokens for four counters.

### Rules simplifications, part 24: how a permanent entered (2026-12-09)

- Flayer of the Hatebound's "enters from your graveyard" used to count
  creatures cast from a graveyard too. Now it counts only creatures put onto
  the battlefield from your own graveyard. A creature cast with warp from
  the graveyard (Timeline Culler) doesn't count, and neither does one taken
  from an opponent's graveyard (Reanimate). Celes's "entered from a
  graveyard or was cast from a graveyard" is unchanged.
- Sin, Unending Cataclysm's "as Sin enters, remove all counters from any
  number of artifacts, creatures, and enchantments" used to work only when
  Sin was cast. Now it also works when Sin is put onto the battlefield while
  a spell or ability resolves (Reanimate, a token copy). Its controller
  chooses before that spell or ability goes on (Reanimate's life loss comes
  after), and Sin gets twice that many +1/+1 counters. With no counters on
  anything, nothing is asked.
- Engine: a new trigger condition `fromYourGraveyard` (Flayer's data uses
  it; validate.ts checks it's on EntersBattlefield). `queueEntryChoices` in
  state.ts puts the `removeCountersOnEntry` choice, with the new
  `enteringCard`, first in the resolving spell or ability's choice queue
  when such a permanent enters or is created. The cast path is unchanged.
- Still approximate (decisions.md): in that case Sin is on the battlefield a
  moment before its counters. Devour (Mycoloth, Ribtruss Roaster, Famished
  Worldsire) and "enter as a copy" (Cursed Mirror, Altered Ego, Phyrexian
  Metamorph) still work only when the card is cast; that is now its own row.

Tests: part 24 in `simplifications-part8.test.ts` (Flayer with warp,
Reanimate on an opponent's creature and on your own; Sin returned by
Reanimate with counters to remove, and with none).

### Rules simplifications, part 23: abilities are gained and lost in timestamp order (2026-12-09)

- Layer 6 (rule 613.1f) now applies in timestamp order (rule 613.7). Before,
  "loses flying" always beat every grant, and "loses all abilities" only
  removed the creature's own printed abilities.
- Colossus Hammer's "loses flying" removes flying given earlier. A later
  effect still gives it: Academic Ascent cast on the equipped creature makes
  it fly.
- "Loses all abilities" (Observed Stasis, Infinite Coursework, Darksteel
  Mutation, Flourishing Grapple, Xu-Ifit's Skeletons) also removes abilities
  that other permanents and effects gave it before then. That covers Hofri's
  trample and haste, Fallen Ideal's flying and "Sacrifice a creature"
  ability, granted mana abilities, "until end of turn" triggers and the "Way
  of the ..." planeswalker abilities. A Fallen Ideal attached afterward still
  works. Power and toughness changes aren't abilities and stay.
- Keyword counters have timestamps (rule 613.7c): adding a counter of a kind
  gives every counter of that kind the new timestamp. A flying counter put on
  before the Hammer is overruled; proliferating it afterward brings flying
  back.
- Engine: `addTemporaryEffect(s, effect)` stamps every until-end-of-turn
  effect; emblems get a `timestamp`; `CardInstance.keywordCounterTimestamps`
  and `lostAbilitiesTimestamp` are new (both `copy` in redact.ts).
  `objectTimestamp(c)` is a permanent's timestamp (entered, or last
  attached), and `lostAllAbilitiesAt(s, c)` the latest "loses all
  abilities" on it; granted abilities older than that are skipped.
  `characteristics()` sorts its layer 6 effects by timestamp (losing before
  gaining within one effect, so Darksteel Mutation keeps its indestructible).
  Turning face up or down and transforming now store a new timestamp (rules
  613.7f-g).
- Still approximate (decisions.md, Layers row): no dependency order (rule
  613.8); abilities from becoming a creature are lost to "loses all
  abilities" whatever the order; a card working from a graveyard (Anger)
  keeps its battlefield timestamp.

Tests: part 23 in `simplifications-part8.test.ts` (Colossus Hammer and
Academic Ascent both ways; Observed Stasis with Hofri, Ghostforge and two
Fallen Ideals; Flourishing Grapple then Academic Ascent; a flying counter,
Colossus Hammer and Tezzeret's Gambit's proliferate).

### Rules simplifications, part 22: ward is a triggered ability (2026-12-08)

- Ward (rule 702.21) used to make an opponent's spell or activated ability
  cost more, and kept an opponent's triggered abilities from targeting the
  permanent at all. Now the spell or ability is cast or activated as usual,
  and each instance of ward triggers when the permanent becomes its target
  (triggered abilities included). The trigger is the ward permanent's
  controller's; as it resolves, it counters the spell or ability unless its
  controller pays.
- Paying: mana (the browser says "Ward on X: pay {2}, or your spell is
  countered", and you may tap lands while asked), life (Raubahn's life equal
  to its power, "Ward—Pay N life"; with less life than that, the spell is
  countered without asking), or a card at random (Alpharael; with an empty
  hand it's countered). Sunset Saboteur's "Ward—Discard a card" is now a
  chosen discard (its own printed trigger, as Gideon's is). A spell that
  can't be countered isn't asked. A permanent targeted twice by one spell
  triggers once (it became the target once).
- Two instances trigger separately (Kappa Cannoneer with Bronze Guardian's
  ward {2}: pay {4} and {2}, or it's countered). Harmonic Prodigy makes a
  Wizard's ward trigger an additional time (Fractal Tender).
- Engine: `wardInstances(s, card)` lists each instance (`Characteristics.wards`
  keeps each ward {N} apart), `triggers.ts` makes a `CounterUnlessPaysWard`
  trigger for each with `targetedBy`, and the pay step reuses the
  `payToAvoidCounter` choice (`wardTarget`, plus new `payLife` and
  `discardRandom`). The old extra-cost code (`wardCost`, `wardLife`,
  `payWardDiscards`) is gone.
- Computer players count a ward in what a target is worth: they leave a ward
  permanent alone when they couldn't pay (keeping 5 life), and pay when
  asked if they can.
- Tidied in decisions.md: Subtlety now takes planeswalker spells too (it took
  creature spells only); the notes on spell copies' new targets, protection
  from creatures, transforming lands and myriad were out of date.
- Still approximate: a spell copy given new targets doesn't trigger ward.

Tests: part 22 in `simplifications-part8.test.ts` (Thornfist Striker paid by
tapping a Mountain while asked; Hraesvelgr's ward countering an activated
ability; Kappa Cannoneer's two wards; the computer choosing and paying;
Harmonic Prodigy with Fractal Tender; Subtlety with Tezzeret, Cruel
Captain). Changed to the correct rule: the ward tests for Bronze Guardian
(precon keywords), Alpharael (EOE set), Raubahn and Ancient Adamantoise
(FIN set), Strife Scholar (SOS), Locke and morph.

### Rules simplifications, part 21: "one or more" triggers once per event (2026-12-08)

- A "one or more" ability (rule 603.2c) used to trigger once for everything
  that happened in one action. It now triggers once per simultaneous event.
  Each step of a resolving spell or ability is its own event (rule 608.2c),
  and so are each round of state-based actions (rule 704.3), each turn step
  and each combat damage step. Quintorius, History Chaser's +1 discards a
  land and later mills one, so The Gitrog Monster draws twice.
- Leaves-the-battlefield look-back (rule 603.10a): a permanent sees a death
  only if it left in that same event or later. Cauldron of Essence, destroyed
  by Subterranean Tremors' "destroy all artifacts", no longer sees the
  creatures that the spell's damage kills afterward. Pitiless Plunderer
  dying alongside another creature still sees it die.
- Permanents that enter at the same time see each other enter (rule
  603.6a). Five Greenhouse Propagator tokens from a kicked Rite of
  Replication each see the other four.
- Engine: `Ctx.events` lists where each event begins in `ctx.ev`. The
  engine marks a new event with `newEvent(ctx)` in the stack, state-based
  actions, turn steps and combat damage. `detectTriggers(ctx, events,
  offset)` groups "one or more" batches by event (`eventNumbers`). No game
  state changes, so redaction is unaffected.
- Still approximate (recorded in decisions.md): costs paid and the spell
  cast in one action are one event, and two instructions of the same kind
  in a row count as one.

Tests: part 21 in `simplifications-part8.test.ts` (The Gitrog Monster with
Quintorius; Subterranean Tremors with Cauldron of Essence, Bastion of
Remembrance and Pitiless Plunderer; kicked Rite of Replication on
Greenhouse Propagator). Each fails without the fix.

### Rules simplifications, part 20: the attacking player divides combat damage (2026-12-08)

- A creature blocked by two or more creatures, or a trampler with more than
  lethal damage for its blocker, no longer splits its damage automatically
  (lethal to each blocker in block order). Its controller divides it as they
  choose (rule 510.1c). With trample (rule 702.19b), damage goes to the
  player or planeswalker only once every blocker has been assigned lethal
  damage, and more than lethal may stay on the blockers.
- Engine: the new pending `assignCombatDamage` (attacker, blockers, lethal
  for each, amount, defender with trample) and the action
  `AssignCombatDamage` (`amounts`, `toDefender`). Answers are kept in
  `combat.assigned` until the step's damage is dealt; each damage step
  (first strike, regular) asks again. The legal action is the default split;
  any valid split is accepted (`damageAssignmentProblem`).
- A trampler whose planeswalker left now puts the rest on its blockers
  instead of losing it. If a player leaves while it asks, it asks again for
  the blockers that are left.
- Computer: kills the most valuable blockers it can, the rest past them with
  trample. Browser: "+1 to …" buttons from the default split, Clear,
  Default split, Assign damage. Terminal: type the amounts, or Enter for
  the default.

Tests: part 20 in `simplifications-part8.test.ts`.

### Rules simplifications, part 19: Moonlit Meditation's "you may" (2026-12-08)

- "The first time you would create one or more tokens each turn, you may
  instead create that many tokens that are copies of enchanted permanent":
  the player is now asked, instead of always getting copies. The options
  are "Copies of <permanent>" (one per such Aura, rule 616.1) and
  "<token> as usual". Every token of that first event follows the answer;
  later tokens that turn are created as usual, without asking.
- How: tokens are created in the middle of resolving, where the engine
  can't stop. So `createToken` throws `FirstTokensQuestion` (`state.ts`),
  and `applyAction` answers it by returning the state from before the
  action with a `chooseOption` pending (`firstTokens`: the Auras) and the
  action held in `GameState.replayAfterChoice`. The answer
  (`PlayerState.firstTokensChoice`, for the turn the tokens are created in)
  is recorded and the held action is applied again, which gives the same result up to the tokens. This works
  wherever tokens are created, in any player's action (the question often
  comes on an opponent's pass that resolves your spell).
- `replayAfterChoice` is never sent to players (redaction `drop`);
  `firstTokensChoice` is `refs`, since it holds the chosen Aura. If a player
  leaves while the question is open, the game goes back to before the held
  action (`repairPending`).
- The computer takes the copies; the browser shows the question with both
  options; the terminal client now lists the options of any named choice.

Tests: part 19 in `simplifications-part8.test.ts` (declining, accepting,
what the opponent is sent, a player conceding while it asks); the M21
Moonlit Meditation test in `eoe-set-cards.test.ts` still passes, with the
test helper `settle` answering "copies".

### Rules simplifications, part 18: combat damage is one event for damage triggers (2026-12-08)

- Printed "whenever this creature is dealt damage" triggers (Hexhaven
  Invigorator; on Auras, Pain for All, Sleep Magic and Cryoshatter) fired
  once per damage source in combat. Combat damage is dealt at once, as one
  event, so they now trigger once for the total: Hexhaven Invigorator
  blocked by two 1/1s searches for up to two lands, once.
- The same for "whenever this deals damage" (Cecil, Dark Knight): trampling
  over a blocker is one trigger, "you lose that much life" for all of it.
- First-strike and regular combat damage are separate events, so they
  still make two triggers. Noncombat damage is unchanged (each event
  triggers on its own).
- Engine: `occurrencesIn` in `engine/src/triggers.ts` merges a combat
  batch's `DealtDamage` occurrences per damaged permanent and `DealsDamage`
  occurrences per source, adding up the amounts. Requiem Monolith's granted
  ability already worked this way (part 14).

Tests: part 18 in `simplifications-part8.test.ts`.

### Rules simplifications, part 17: {X} has no cap of 12 (2026-12-08)

- {X} in spell and ability costs goes up to what the player's mana could
  pay (it stopped at 12). To keep the legal list short, X = 0-12 are listed
  one by one, plus the largest payable X, which carries `xMax` (on CastSpell
  and ActivateAbility legal actions): any X up to it may be submitted.
- Browser: the play menu adds "… with X = 13 to N-1…", which opens a list
  of those values (`playWithX` in `client/src/game/choices.ts`); the cost
  text works out an unlisted X from the listed ones. Ability plays now show
  their X in the menu (two X choices of one ability used to look the same).
- Sacrifice X (Plumb the Forbidden, Immoral Bargain), loyalty X and "remove
  X counters" go up to what's there.
- The computer and the terminal client choose among the listed values,
  which include the largest.

Tests: part 17 in `simplifications-part8.test.ts`;
`packages/client/test/escalate-choice.test.ts` (`playWithX`).

### Rules simplifications, part 16: convoke with the creatures you choose (2026-12-08)

- Convoke (Vote Out, Clever Concealment, Lethal Scheme, Return to the Ranks,
  Winter, Team Player): any untapped creatures you control can convoke,
  including mana creatures (the listed sets put creatures without mana
  abilities first). CastSpell legal actions carry `convokePool`; the browser
  asks "convoke with which creature? (1 of N)" after you choose how many,
  with identical tokens grouped ("how many"), and the chosen creatures can't
  also be marked for mana.
- `convokeCost` searches the assignments instead of first-fit, so a
  two-color creature covers whichever color is needed (first-fit refused,
  for example, a white-blue and a white creature for {W}{U}); when casting,
  it picks an assignment the mana in the pool can pay. The player still
  doesn't pick each creature's mana (recorded in docs/decisions.md).
- The browser's cost text now handles creatures chosen for convoke or
  escalate that differ from the listed ones (it used to fall back to the
  printed mana cost). Convoke and escalate can't use the same creature.
- Computer and terminal client: the listed creatures.

Tests: part 16 in `simplifications-part8.test.ts`;
`packages/client/test/escalate-choice.test.ts` (`withChosenCreatures`).

### Rules simplifications, part 15: escalate taps the creatures you choose (2026-12-08)

- Collective Effort's escalate ("Tap an untapped creature you control" for
  each extra mode): any untapped creatures you control can pay it, including
  summoning-sick creatures and creatures that make mana (escalate used not to
  be offered when only mana creatures were untapped). CastSpell legal
  actions carry `tapCreaturesPool`, every creature that could be chosen; the
  listed default puts creatures without mana abilities first.
- Browser: after the modes, "tap which creature to escalate? (1 of 2)";
  identical tokens show once with a count and ask how many. The chosen
  creatures can't also be marked for mana while paying (`withEscalateTaps`
  in `client/src/game/choices.ts`).
- Computer: taps creatures that can't make mana first, then ones that
  couldn't attack this turn, then the least valuable (`escalateTaps` in
  `bots/src/ai.ts`). Terminal client: uses the listed default and names it.

Tests: part 15 in `simplifications-part8.test.ts` (any creature, mana and
summoning-sick creatures, rejections, no pool without a choice, the
computer's choice, online aliasing); `packages/client/test/escalate-choice.test.ts`;
`precon-kicker.test.ts` now expects the pool and casts tapping the other
creature.

### Rules simplifications, part 14: Requiem Monolith's granted ability uses the stack (2026-12-08)

- Requiem Monolith grants a real triggered ability now ("Whenever this
  creature is dealt damage, you draw that many cards and lose that much
  life"): `GrantTrigger` with a `DealtDamage` trigger replaces the
  `damageDrawsAndDrains` flag. It goes on the stack under the creature's
  controller and triggers on any damage. `dealDamage` copies the granted
  triggers onto the `DamageDealt` event (`damagedTriggers`,
  `damagedController`, `damagedObject`), so lethal damage still triggers it,
  and `detectTriggers` makes one trigger for all the combat damage a creature
  is dealt at once (a double block draws the total once).
- Narration: "that many" for `{of: 'damageDealt'}` (this also fixes the text
  of Starwinder, Pain for All and Kain), and "Whenever this creature is dealt
  damage".
- Not changed here: printed "whenever this creature is dealt damage" triggers
  still trigger once per damage source in combat, not once for the total
  (fixed in part 18).

Tests: part 14 in `simplifications-part8.test.ts`; the M18 Requiem Monolith
test in `eoe-set-cards.test.ts` now expects the trigger on the stack first.

### Rules simplifications, part 13: station mana abilities and Gene Pollinator (2026-12-08)

- Uthros, Titanic Godcore and Evendo, Waking Haven (12+), and The Eternity
  Elevator (20+, X mana of one color) are mana abilities now:
  `manaAbility.paidStationLevel` gates them, and `paidTimes` (an Amount,
  replacing part 12's `paidPerCounter`) is the "for each" count. The engine
  helper `paidManaTimes` is shared by the engine, legal actions, the
  computer's mana planner and the client's menu.
- Gene Pollinator: "{T}, Tap an untapped permanent you control: Add one mana
  of any color" is a mana ability (`manaAbility.tapAnother`; the other
  permanent goes in the action's `sacrifice` field, as for Rubble Rouser's
  exiled card). The computer doesn't tap it automatically.

Tests: `eoe-set-cards.test.ts` (M13 Planets and Elevator, Gene Pollinator).

### Rules simplifications, part 12: "add mana" abilities are mana abilities (2026-12-08)

- Steelswarm Operator's {U}{U}, Ferrous Lake, Troyan, Brass Infiniscope and
  Elementalist's Palette's {C} are mana abilities now (`manaAbility.paid` with
  a {0} or {1} cost): they don't use the stack and can be used while paying a
  cost. New fields: `paidPerCounter` (Palette: {C} per charge counter, not
  offered with none) and `paidNextSpell` (Infiniscope's "when you next cast a
  spell with {X}" delayed trigger). The client shows "Add {C}{C}" for the
  ones with no mana cost. The computer can plan with Ferrous Lake and
  Infiniscope (the restricted ones are made by hand).

Tests: part 12 in `packages/bots/test/simplifications-part8.test.ts`, and the
card tests in `soc-cards.test.ts` and `eoe-set-cards.test.ts`.

### Rules simplifications, part 11: delayed triggers use the stack (2026-12-07)

- Warp, unearth, blitz, and "exile (return, sacrifice) it at the beginning of
  the next end step": a delayed trigger per permanent (`EndStepLeave`) that
  players can respond to; it does nothing if the permanent has become a new
  object.
- Rebound: an upkeep trigger (`ReboundCast`); the card can be cast free only
  as it resolves.
- Yuna, Grand Summoner: casting the next creature spell this turn triggers
  (SpellEntersWithCounters, above the spell); `nextCreatureCounters` now
  remembers its source, so it's redacted as `refs`.

Tests: `packages/bots/test/simplifications-part8.test.ts` and Transpose in
`precon-keywords.test.ts`.

### Rules simplifications, part 10: Kefka, Blue Mage's Cane, multikicker (2026-12-07)

- Kefka: "Then each player who owns a spell you cast this way loses life":
  owed as each is cast (`GameState.deferredOwnerLoss`, public), lost once the
  caster does anything else (dropImmediatePermissions).
- Blue Mage's Cane and Roving Actuator: "Copy it. You may cast the copy":
  right away, as a copy (`asCopy`), and the card stays in exile.
- Multikicker: offered as many times as your mana could pay (the cap of six
  is gone).
- Blade Beam: verified; its four slots with different controllers already
  cover every choice.

Tests: `packages/bots/test/simplifications-part8.test.ts`.

### Rules simplifications, part 9: casting from exile right away, Emet-Selch's once (2026-12-07)

- Strago and Relm, Kefka, Fight Rigging and Clive's Hideaway: "you may cast
  (or play) that card" happens right away, ignoring timing, not later in the
  turn. A land found this way may be played outside a main phase when a land
  play is left (`landPlayNow` in legal.ts; it still counts as the turn's land).
- Emet-Selch: "Do this only once each turn" is used up when a spell is cast
  this way (`oncePerTurnWhenCast` and the permission's `onceMark`), so
  declining keeps it for a later trigger. The trigger no longer asks yes/no
  first: casting or not is the choice.

Tests: `packages/bots/test/simplifications-part8.test.ts`.

### Rules simplifications, part 8: proliferate, casting from the graveyard right away (2026-12-07)

- Proliferate is a choice (`proliferate`): any number of permanents that have
  counters, each getting another counter of each kind it has (rule 701.27a).
  "Proliferate twice" (Tekuthal) asks twice, the second after the first is
  applied. Opponents with poison counters still get one automatically.
  Computer players choose their own permanents with helpful counters and
  opponents' with harmful ones (`proliferatePicks`).
- Torrential Gearhulk, Emet-Selch and Seifer: "you may cast target card from
  your graveyard" happens right away, ignoring timing (AllowCastFromGraveyard
  `castNow`), not later in the turn.
- Any "you may cast it now" permission: after the spell or ability resolves,
  its controller gets priority first, even on another player's turn.

Test: `packages/bots/test/simplifications-part8.test.ts`.

### Rules simplifications, part 7: targets chosen at the right time (2026-12-07)

- Auron: "put a +1/+1 counter on it. When you do, exile target creature...":
  a reflexive trigger (`ReflexiveTrigger` with `ifCountersPut`) targets the
  creature after the counter is on, comparing with Auron's power then. A
  reflexive trigger keeps the attack trigger's defending player.
- Espers to Magicite: the copy comes from a reflexive trigger that uses the
  stack (ExileGraveyardsCopyCreature `copyFrom`). The card is still chosen as
  it resolves, since cards in exile can't be targeted yet.
- Good King Mog XII: the token to copy is chosen as the trigger resolves, not
  targeted (CreateTokenCopy `chooseOnResolution`, a `copyToken` choice).
- Clever Concealment: any number of targets (it was up to six).
- Partner with (Alphinaud, Alisaie): the trigger targets a player, who
  searches their own library and may take the partner.

Test: `packages/bots/test/simplifications-part7.test.ts`.

### Rules simplifications, part 6: Lifestream's Blessing, Yuna's Whistle (2026-12-07)

- Lifestream's Blessing: X is the greatest power among your creatures as you
  cast it (recorded on the spell, amount `greatestPowerAsCast`), so removing
  the creature in response doesn't change it.
- Yuna's Whistle: no target as it's cast. Once a creature card is revealed, a
  reflexive trigger (`ReflexiveTrigger` with `ifRevealed`) chooses the
  creature to get X +1/+1 counters; with no creature card revealed, nothing
  triggers.

Tests: `packages/bots/test/precon-x.test.ts`.

### Rules simplifications, part 5: choosing the counter kind (2026-12-07)

- "Remove a counter" costs of any kind (O'aka, Scholar of New Horizons, and
  two Edge of Eternities cards): when the permanent has several kinds, each kind is
  its own activation option ("..., removing a stun counter"; ActivateAbility
  `counterKind`, least useful listed first). Activating without choosing is
  refused.
- "Move a counter" (Rikku's Steal, Nesting Grounds): with several kinds on
  the permanent, the player chooses which (a `chooseOption` with
  `forResolution: 'counterKind'`; the kind that helps the receiver's
  controller, or hurts an opponent, is listed first).
- Still engine-chosen: "remove X counters" of any kinds, and "remove counters
  from among" your permanents.

Tests: `packages/bots/test/precon-counter-kinds.test.ts`.

### Rules simplifications, part 4: Explore, Beatrix, Rikku, Cut a Deal (2026-12-07)

- Explore: a revealed nonland card may go into your graveyard (a
  `graveyardInstead` choice with `fromLibraryTop`), or stay on top.
- Beatrix, Loyal General: you choose any number of your Equipment to attach
  (an `attachToTarget` choice for all of them); choosing none skips it, so her
  separate yes/no prompt is gone.
- Rikku's Steal can target any creature an opponent controls, as printed,
  even one with no counters.
- Cut a Deal: you draw one card for each opponent who actually drew (an
  opponent with an empty library doesn't count).

Test: `packages/bots/test/simplifications-part4.test.ts`.

### Rules simplifications, part 3: "you may" and "target opponent may" (2026-12-07)

Optional effects the engine always did are now the player's choice:

- Tataru Taru: the target opponent chooses whether to draw (clicking Tataru, or
  choosing none). DrawCards `playerMay`.
- Weftwalking: the first spell may be cast free, or for its mana cost (each
  is its own option in the cast menu; CastSpell `payNormally`).
- Scholar of New Horizons: the Plains goes to your hand; if an opponent
  controls more lands, you may then put it onto the battlefield tapped.
- Demolition Field was already optional (its searches may take nothing).

Still simplified: Moonlit Meditation's "you may" (the engine can't stop in the
middle of creating tokens to ask; fixed in part 19). Test: `packages/bots/test/may-choices.test.ts`.

### Rules simplifications, part 2: ties and "a card from each graveyard" (2026-12-07)

Where an effect picks "the greatest" and two or more are tied, the player now
chooses instead of the engine taking the one that has been there longest:
Crackling Doom (each opponent chooses which tied creature to sacrifice) and
Summon: Valefor (each opponent chooses which tied creature returns). Summon:
Esper Valigarmanda's chapter I lets you choose the instant or sorcery from each
graveyard that has more than one, instead of the engine taking the one with the
greatest mana value; the chosen card stays linked to the Saga, so you may cast
it later. Test: `packages/bots/test/tie-choices.test.ts`.

### Rules simplifications, part 1: "in any order" and the table checked (2026-12-07)

The known-simplifications table in docs/decisions.md was checked against the
engine. Rows that were already fixed are marked so: planeswalkers, library
searches (you choose, and may take fewer), ordering your triggers, Path to
Exile's optional search, {X} from 0, hybrid and Phyrexian mana, counter kinds.

Fixed: "put the rest on the bottom of your library in any order" now lets you
choose the order. You put the cards on the bottom one at a time, each under
the ones before (a `bottomOrder` choice). This applies to the seven built cards
that say "any order": Dig Through Time, Stock Up, Flow State, Experimental
Augury, Commune with Beavers, Quandrix Apprentice and Proteus Staff (whose
choice goes to the creature's controller). Cards that say "random order" stay
random. Test: `packages/bots/test/bottom-order.test.ts`.

### Card-choice audit, part 4: the last six cards (2026-12-07)

Annul, Stolen Uniform, Terminal Criticism, Flourishing Grapple and Living End
(suspend) were clicked through with the board set up for them; all work.
Focus Fire (an attacking or blocking creature) is covered by the engine tests.
Fixed: target prompts with several colors or an "any of these types" filter
now read like the card ("target creature or planeswalker that's blue or red"
instead of "target blue red permanent"). Board preview: `&field=<ids>` puts
cards onto each opponent's battlefield, `&yours=<ids>` onto yours.

### Card-choice audit, part 3: counterspells and casting from the hand (2026-12-07)

The 29 cards the sweep couldn't cast (mostly counterspells, which need a spell
to target) and all 1,039 cards with choices were clicked through again, this
time cast from the hand as a player does, so every targeting screen is seen.
All pass. Fixed:

- Storm copies (Flusterstorm): after the first copy's target was picked, the
  second copy asked for a "target 2" that didn't exist, with nothing to click
  and no buttons. Each copy's choice now starts fresh.
- Paying mana: the prompt listed all your floating mana as "Chosen". It now
  says "Mana ready", and a long list is shown as counts (5 {W}, 4 {U}).
- Board preview: `&bait=1` casts a few spells first (something to counter or
  copy), and `&hold=1` leaves the picked card in your hand to cast by clicking.

### Card-choice audit, part 2: every card with a choice (2026-12-05)

The browser click-through now covers every built card that asks for a choice
(1,039 cards), not just samples. Fixed:

- Ordering simultaneous triggers: when two triggers had the same text (two
  Rank Rats entering at once), the buttons shared a key, stale buttons stayed
  on screen and clicking the second copy did nothing. Fixed; prompt buttons
  are now keyed by position too.
- Long choice lists (trigger ordering with several creatures) ran off the
  right side of the screen, hiding "Keep this order". When the buttons don't
  fit in one row, they wrap into a grid under the prompt and scroll if needed.
- Creatures that must attack (goaded by an Impetus or Redemption Arc,
  "attacks each combat if able") now start selected when you declare
  attackers, aimed at a player they may attack, instead of "No attack" being
  refused with a message that didn't say which creature.

### Card-choice audit: picking cards and choice screens (2026-12-04)

After Expressive Iteration's earlier problem, every built card (1,837, plus
their activated abilities) was played through an engine sweep where the
computer answers every decision, and 143 sample cards covering every kind of
choice were clicked through in the browser board. Fixed:

- The computer's choices for Brainstorm and Brainsurge ("put cards from your
  hand on top") picked nothing and were rejected; it now puts back its least
  useful cards.
- Library searches that need different names (Reach the Horizon) now respect
  that rule when the computer picks.
- In the browser, an "up to 1" card list let you select more than allowed,
  and the Confirm button then disappeared. Picks now stop at the maximum (a
  one-card list swaps to the newly clicked card).
- The stack panel could cover a battlefield card you had to click (Requiem
  Monolith chooses itself). While you choose cards or targets the stack isn't
  part of, the stack shrinks to a one-line header, with a Show button.
- Board preview: `&activate=N` puts the picked card on your battlefield and
  activates its ability N; `&stock=1` fills graveyards, battlefields and your
  hand so choices have cards to pick.

New test: `packages/bots/test/ai-card-choices.test.ts`.

### Secrets of Strixhaven SOA6: the pack-only cards are built (2026-12-04)

- Bring to Light, Deflecting Palm and the nine Special Guests (Archaeomancer, Murmuring Mystic, Grim Haruspex, Dualcaster Mage, Magus of the Library, Sylvan Library, Adrix and Nev, Codie, Library of Leng). Every Secrets of Strixhaven card is now built: the main set, the five Commander decks, and the pack-only Mystical Archive and Special Guests. Bring to Light's search, Deflecting Palm's source and Sylvan Library's choices were played through in the browser. docs/strixhaven.md.

### Secrets of Strixhaven SOA5: Mystical Archive, green (2026-12-04)

- The 12 green pack-only Mystical Archive cards: Awaken the Woods, Berserk, Crop Rotation, Giant Growth, Glimpse of Nature, Knockout Maneuver, Pick Your Poison, Royal Treatment (Royal Role), Shamanic Revelation, Shared Roots, Triumph of the Hordes (the infect keyword, new) and Veil of Summer. Crop Rotation's and Shared Roots' library searches were played through in the browser. 11 pack-only cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOA4: Mystical Archive, red (2026-12-04)

- The 10 red pack-only Mystical Archive cards: Brotherhood's End, Bulk Up, Burst Lightning, Crackle with Power, Empty the Warrens (storm), Jeska's Will, Monstrous Rage (the first Role token, with the rule that only a player's newest Role on a permanent stays), Pyretic Ritual, Return the Favor (copy a spell or ability, or change a single target) and Subterranean Tremors. 23 pack-only cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOA3: Mystical Archive, black (2026-12-04)

- The 11 black pack-only Mystical Archive cards: Ad Nauseam (reveal and pay life as often as you like), Bitter Triumph (discard a card or pay 3 life), Living End (no mana cost: only suspend), Stargaze, Vampiric Tutor, Dismember, Culling the Weak, Locust Spray, Sheoldred's Edict, Smallpox and Zombify. Vampiric Tutor, Stargaze and Ad Nauseam were played through in the browser. 33 pack-only cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOA2: Mystical Archive, blue; library choices fixed in the browser (2026-12-03)

- The 11 blue pack-only Mystical Archive cards: Brain Freeze and Flusterstorm (storm), Daze (return an Island instead of paying), Force of Will (1 life and a blue card), Deduce (Clue token), Pongify (Ape token), Preordain, Sleight of Hand, Stock Up, Disdainful Stroke and Spell Pierce. 44 pack-only cards left.
- Choosing cards from your library, played through in a browser (the board preview's new `?pick=<card id>` option casts a card for you and stops at its choice): the general library panel now has its own Confirm button (the prompt bar is behind the list), and a card picked in one choice no longer stays picked in the next (Expressive Iteration's second choice could not be confirmed). docs/strixhaven.md.

### Japanese Mystical Archive printings show English text (2026-12-02)

- The Japanese Mystical Archive printings (SOA 66-195) keep their Japanese images; their previews in Packs, Collection, decks and drafts now show the English name, type line and rules text beside the image (user request). Booster data marks non-English printings with `lang`. docs/packs.md.

### Secrets of Strixhaven SOA1: Mystical Archive, white (2026-12-02)

- The ten white pack-only Mystical Archive cards: Angel's Grace (split second; you can't lose this turn), Armageddon, Duty Beyond Death, Helping Hand, Hop to It, Repel Calamity, Reprieve (a spell back to its owner's hand), Requisition Raid (spree), Return to the Ranks and Winds of Abandon (overload). 55 pack-only cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6k: the Elder Dragons; the main set is built (2026-12-02)

- Lorehold (miracle {2} for your instants and sorceries), Prismari (storm, a new keyword), Quandrix (cascade for spells cast from your hand), Silverquill (casualty 1) and Witherbloom (affinity for creatures). The Secrets of Strixhaven main set (1-281) is fully built; the pack-only SOA and SPG cards are next. docs/strixhaven.md.

### Secrets of Strixhaven SOS6j: the last blue cards, Moment of Reckoning, Nita and Zaffai (2026-12-02)

- Fractalize, Hydro-Channeler, Mana Sculpt, Tester of the Tangential (pay {X} as a trigger resolves: one "Pay {X}" button per X), Moment of Reckoning (the same mode up to four times), Nita (cast an opponent's instant with mana of any type) and Zaffai (one free instant or sorcery from your hand each turn). Five main-set cards left: the Elder Dragons. docs/strixhaven.md.

### Drafts for every set; computer opponents attack planeswalkers (2026-12-02)

- Drafts can now use any set with imported boosters: Final Fantasy, Edge of Eternities, Reality Fracture and Secrets of Strixhaven. Each opens that set's real Play Boosters, without tokens and art cards (14 cards a pack). Secrets of Strixhaven still has cards that aren't built; they show marked "Not built" (docs/sealed.md).
- Computer opponents attack planeswalkers: once an attacker has chosen the opponent to attack, it goes after one of that opponent's planeswalkers about 60% of the time (the one with the least loyalty, not one the other attackers already finish off), when it may attack it. The bot's choices repeat with its seed. Test: `packages/bots/test/ai-planeswalker-attacks.test.ts`.

### User's pack images restored; bots crack fetch lands; Expressive Iteration's cards shown (2026-12-01)

- The Edge of Eternities and Reality Fracture pack photos (and the Reality Fracture showcase art) are back to the files the user supplied (commits 7bd658f and ef0fb9c). Two earlier Claude commits (c0687c7, 696cba7) had cut them out and re-encoded them, so each pull replaced the user's images. New rule in CLAUDE.md: images the user supplies are never edited or replaced.
- The computer now cracks fetch lands (Evolving Wilds, Fabled Passage and the others whose ability searches for a land and puts it onto the battlefield) while its library still has a land they can find; their ability had scored 0, so it was never used. Test: `packages/bots/test/ai-fetchlands.test.ts`.
- Expressive Iteration couldn't be finished in the browser: its three cards are in the library, and only some library choices (search, look at the top) had a panel showing their cards. Any choice among library or exile cards without its own panel (Expressive Iteration's two choices, manifest dread, hideaway and the like) now gets a card panel; the prompt below confirms (`packages/client/src/game/choices.ts`, test `off-board-choices.test.ts`).
- The Secrets of Strixhaven pack images (`packages/client/public/packs/sos-play-booster.png`, `sos-collector-booster.png`) aren't in the repository yet.

### Secrets of Strixhaven SOS6i: multicolor, part three (2026-12-01)

- 15 more multicolor main-set cards: Suspend Aggression (each owner may play their exiled card until the end of their next turn), Wilt in the Heat (cheaper after a card left your graveyard), Social Snub (copies itself), Vicious Rivalry, Visionary's Dance and more. 12 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6h: multicolor, part two (2026-12-01)

- 13 more multicolor main-set cards: Professor Dellian Fel (planeswalker with a life-drain emblem), Mind Roots (a discarded land onto your battlefield), Molten Note (damage equal to mana spent), Practiced Scrollsmith (cast a card from your graveyard until the end of your next turn), Resonating Lute, Render Speechless and more. 27 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6g: multicolor, part one (2026-12-01)

- 20 multicolor main-set cards (171-197): Aziza (tap exactly three creatures or none to copy a spell), Applied Geometry (a token copy that's also a 0/0 Fractal creature), Dina's Guidance (hand or graveyard), Borrowed Knowledge, Fix What's Broken, Killian's Confidence (returns from the graveyard for {W/B}) and more. 40 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6f: colorless (2026-12-01)

- All six colorless main-set cards: The Dawning Archaic (cheaper per instant and sorcery in your graveyard; casts one free when it attacks), Diary of Dreams, Mage Tower Referee (multicolored spells), Page, Loose Leaf (Grandeur), Potioner's Trove and Strixhaven Skycoach. 60 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6e: green (2026-12-01)

- All 16 green main-set cards: Zimone's Experiment (up to two creatures and lands: lands onto the battlefield tapped, creatures into your hand), Slumbering Trudge (3 − X stun counters), Comforting Counsel (growth counters), Emil, Burrog Barrage, Chelonian Tackle, Planar Engineering and more. 66 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6d: red (2026-11-30)

- All 17 red main-set cards: Choreographed Sparks (copy your spell; a creature copy is a hasty token sacrificed at end step), Rubble Rouser (exile a graveyard card for {R}, with a reflexive ping), Tablet of Discovery (mill a card you may play; {R}{R} for instants and sorceries), Impractical Joke (damage can't be prevented this turn), Heated Argument, Mica, Steal the Show and more. 82 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6c: black (2026-11-30)

- All 15 black main-set cards: Ral Zarek, Guest Lecturer (any number of target players discard; flip five coins and the opponent skips a turn per head), Pox Plague (halves of life, hand and permanents), End of the Hunt (exile the greatest mana value), Rabid Attack (any number of targets, each gaining a dies trigger), Arnyn, Postmortem Professor and Eternal Student (graveyard abilities) and more. 99 main-set cards left. docs/strixhaven.md.
- Engine: players can skip turns (rule 500.11), and "dies" trigger filters now see a creature's last-known power and toughness (a pumped 1/1 that died at 2/2 isn't "toughness 1 or less").

### Secrets of Strixhaven SOS6b: blue (2026-11-28)

- 16 of the 20 blue main-set cards: counters (Brush Off with a colored cost reduction, Essence Scatter), stun (Homesickness, Procrastinate, Rapier Wit), Mathemagics (2^X), Run Behind (owner chooses top or bottom), Wisdom of Ages (no maximum hand size), Orysa, Flow State, Fractal Anomaly and more. Fractalize, Hydro-Channeler, Mana Sculpt and Tester of the Tangential are still to do. 114 main-set cards left. docs/strixhaven.md.

### Secrets of Strixhaven SOS6a: white (2026-11-28)

- All 19 white main-set cards: removal (Ajani's Response, Erode, Harsh Annotation, Stand Up for Yourself), flashback (Antiquities on the Loose, Daydream, Dig Site Inventory, Group Project's tap-three-creatures flashback, Practiced Offense), Soaring Stoneglider's exile-two-or-pay cost, graveyard abilities (Stone Docent, Summoned Dromedary) and more. 130 main-set cards left. docs/strixhaven.md.
- docs/strixhaven.md's Silverquill and Witherbloom sections had been written at the top of the file; they're back in order after SOC4c.

### Strixhaven Commander SOC5e: Witherbloom Pestilence complete; all five decks built (2026-11-27)

- Priest of Forgotten Gods (any number of target players on an ability), Culling Ritual (each mana chosen separately), Deadly Brew, Stensian Sanguinist, Immoral Bargain and Plumb the Forbidden (sacrifice X creatures). Witherbloom Pestilence is the fifth complete Strixhaven deck; all five are free starter choices and bot decks. docs/strixhaven.md.
- Fix: a target group ("any number of target players") no longer accepts the same player twice.
- Fix (found by a fuzz run with all five Strixhaven decks): when a bot's attack included a Furygale Flocking token, the token could be sent at the wrong opponent; completing the attacks now sends it at the opponent it was made for.

### Strixhaven Commander SOC5d: Witherbloom Pestilence, part four (2026-11-26)

- Casualties of War, Final Act, Gorma, Nether Traitor (shadow), Gyome, Gilded Goose (sacrifice a Food for mana), Tendershoot Dryad (ascend) and Ominous Harvest (gravestorm). 6 Witherbloom cards left. docs/strixhaven.md.

### Strixhaven Commander SOC5c: Witherbloom Pestilence, part three (2026-11-26)

- Smothering Abomination, Merchant of Venom, Dina, Essence Brewer, Wight of the Reliquary, Ohran Frostfang, Creakwood Liege, Mycoloth and Ribtruss Roaster (devour), Eccentric Pestfinder, Woe Strider (escapes with counters) and Witherbloom Command. 13 Witherbloom cards left. docs/strixhaven.md.

### Strixhaven Commander SOC5b: Witherbloom Pestilence, part two (2026-11-26)

- Pests and lifegain: Feral Appetite, Blight Mound, Pest Rescuer (+1 life), Beledros Witherbloom, Trudge Garden, Veinwitch Coven, Defiling Daemogoth, Blossoming Bogbeast, Witch of the Moors; the Decayed keyword (Jadar's Zombies) and Bloodghast. 25 Witherbloom cards left. docs/strixhaven.md.

### Strixhaven Commander SOC5a: Witherbloom Pestilence, part one (2026-11-26)

- 17 Witherbloom cards: sacrifice outlets (Viscera Seer, Sakura-Tribe Elder, Yahenni, Dina, Soul Steeper), death triggers (Blood Artist, Zulaport Cutthroat, Moldervine Reclamation, Pawn of Ulamog, Haywire Mite), removal (Assassin's Trophy, Mortality Spear, Witherbloom Charm), Awakening Zone, Ophiomancer, Teacher's Pest and two lands. Mana abilities without {T} (Eldrazi Spawn) now work while tapped or summoning sick. 36 Witherbloom cards left. docs/strixhaven.md.
- The browser's message for a creature that can't attack the chosen player no longer blames a vow (it also covers "can't attack you" effects).

### Strixhaven Commander SOC4g: Silverquill Influence complete (2026-11-26)

- Bestow (Eidolon of Countless Battles), escape with a graveyard picker (Sentinel's Eyes), Animate Dead, Hateful Eidolon, replicate (Changing Loyalty) and granted activated abilities (Fallen Ideal). Silverquill Influence is the fourth complete Strixhaven deck: a free starter choice and a deck the bots can play. docs/strixhaven.md.

### Strixhaven Commander SOC4f: Silverquill Influence, part six (2026-11-25)

- Scriv (Contract Aura tokens), Eiganjo Dynastorian and Defacing Duskmage (prepared), Intermediate Chirography, Inkshield and Shadrix Silverquill (each mode targets a different player). 6 Silverquill cards left. docs/strixhaven.md.

### Strixhaven Commander SOC4e: Silverquill Influence, part five (2026-11-25)

- Auras put onto the battlefield without being cast now choose what they enchant as they enter (rule 303.4f), and stay where they were with nothing to enchant. Screams from Within, Ghoulish Impetus, Gift of Immortality, Forum Filibuster, Ajani's Chosen, Armored Skyhunter, Songbirds' Blessing and Herald of Amity. 12 Silverquill cards left. docs/strixhaven.md.

### Strixhaven Commander SOC4d: Silverquill Influence, part four (2026-11-25)

- Angelic Destiny, Sage's Reverie, Chains of Custody, Sheltered by Ghosts, Flickering Ward (protection from the chosen color), Darksteel Mutation (type-setting), Land Tax, Keen Duelist, Shielded by Faith and Pearl-Ear. 20 Silverquill cards left. docs/strixhaven.md.

### Strixhaven Commander SOC4c: Silverquill Influence, part three (2026-11-25)

- Combat Calligrapher, Eriette, Nils (attack tax per counter), Tomik, Firemane Commando and Breena: "can't attack you" restrictions, a per-creature attack tax (the browser's attack hint mentions it), and triggers for any player attacking one of your opponents. 30 Silverquill cards left. docs/strixhaven.md.

### Strixhaven Commander SOC4b: Silverquill Influence, part two (2026-11-25)

- The goad Auras (Coercive, Martial and Parasitic Impetus, Redemption Arc), Eldrazi Conscription, the commander Killian, Decisive Mentor (goad until your next turn), Archon of Sun's Grace and Doomwake Giant. 36 Silverquill cards left. docs/strixhaven.md.

### Strixhaven Commander SOC4a: Silverquill Influence, part one (2026-11-25)

- 14 Silverquill cards: removal (Fracture, Vanishing Verse, Anguished Unmaking, Winds of Rath), lands (Silverquill Campus, War Room, Arcane Lighthouse), Ghostly Prison and Aura support (Spirit Mantle with protection from creatures, Raffine's Guidance from the graveyard, Transcendent Envoy, Starfield Mystic, Kor Spiritdancer, Killian, Ink Duelist). 44 Silverquill cards left. docs/strixhaven.md.

### Strixhaven Commander SOC3f: Quandrix Unlimited complete (2026-11-25)

- A fuzz run with the three finished Strixhaven decks found that "counter it unless its controller pays" offered paying without the mana in the pool; the shared choice check now requires it (as the engine already did).
- Yavimaya Bloomsage (Channel: pay 1 life for {C}) and Opal Palace (commander mana that adds counters). Quandrix Unlimited is the third complete Strixhaven deck: a free starter choice and a deck the bots can play. docs/strixhaven.md.

### Fix: Buster Sword's free cast was passed away in the browser (2026-11-25)

- User report: Buster Sword didn't work in game. After its combat damage trigger you chose a spell to cast free, but the browser's automatic passing gave up priority in the combat damage step (it only stops on your turn in your main phases), which ends a "cast it right now" permission. The browser now always stops while you have one, which also covers Jodah, discover, cascade, Surge to Victory, Dance with Calamity and Plargg and Nassari. The prompt says "cast right now" instead of "this turn". Test: client/test/priority-stops.test.ts.

### Strixhaven Commander SOC3e: Quandrix Unlimited, part five (2026-11-25)

- Kinetic Ooze (any number of targets on a trigger), Primo, Zimone, All-Questioning, Unbound Flourishing, Brass Infiniscope and Elementalist's Palette. 2 Quandrix cards left. docs/strixhaven.md.

### Strixhaven Commander SOC3d: Quandrix Unlimited, part four (2026-11-25)

- Tanazir Quandrix, Oversimplify, Quandrix Command, Nexus Mentality, Elusive Otter (dividing counters) and Striding Shotcaller. 8 Quandrix cards left. docs/strixhaven.md.

### Strixhaven Commander SOC3c: Quandrix Unlimited, part three (2026-11-25)

- 10 cards: Troyan's restricted mana, Alchemist's Refuge's flash, Mana Bloom, Open the Way, Animist's Awakening, Zimone's Hypothesis and more. 14 Quandrix cards left. docs/strixhaven.md.

### Strixhaven Commander SOC3b: Quandrix Unlimited, part two (2026-11-24)

- The commander Zimone and the "first spell with {X} each turn" cards; Fractal makers; a copy of a permanent spell now becomes a token. 24 Quandrix cards left. docs/strixhaven.md.

### Strixhaven Commander SOC3a: Quandrix Unlimited, part one (2026-11-24)

- 23 cards: hydras and other {X} creatures, counter doublers, and {X} spells. 33 Quandrix cards left. docs/strixhaven.md.

### Strixhaven Commander SOC2i: Prismari Artistry complete (2026-11-24)

- Suspend (Rousing Refrain, with mana kept until end of turn), Abstract Performance's opponent-chosen piles, and Plargg and Nassari's denied card and two free casts. Prismari Artistry is the second complete Strixhaven deck: a free starter choice and a deck the bots can play. docs/strixhaven.md.

### Strixhaven Commander SOC2h: Magma Opus, Mirrorwing Dragon (2026-11-24)

- Divided damage can go to players and planeswalkers (Magma Opus; Fury's planeswalkers too). Mirrorwing Dragon copies a spell aimed at it for each other creature its caster controls. 3 Prismari cards left. docs/strixhaven.md.

### Strixhaven Commander SOC2g: Muddle, Surge to Victory, Dance with Calamity (2026-11-24)

- Muddle becomes a copy with myriad, Surge to Victory copies its exiled card on each combat hit, and Dance with Calamity exiles as many cards as you choose. 5 Prismari cards left. docs/strixhaven.md.

### Strixhaven Commander SOC2f: any number of targets; Brudiclad (2026-11-24)

- User request: stay true to the card text. Twinflame takes any number of targets (no cap); spells with more target combinations than the list holds let you pick each target in the browser. Brudiclad is built. 8 Prismari cards left. docs/strixhaven.md, docs/decisions.md.

### Strixhaven Commander SOC2e: Prismari Artistry, part five (2026-11-24)

- The deck's commander, Rootha, Mastering the Moment, plus Redoubled Stormsinger, Furygale Flocking and Twinflame (strive, up to four targets). 9 Prismari cards left. docs/strixhaven.md.

### Strixhaven Commander SOC2d: Prismari Artistry, part four (2026-11-24)

- 7 cards: trigger doubling for Harmonic Prodigy and Veyran, Goldspan Dragon's two-mana Treasures, Expressive Iteration, and two prepared creatures. 11 Prismari cards left. docs/strixhaven.md.

### Strixhaven Commander SOC2c: Prismari Artistry, part three (2026-11-24)

- 7 cards: demonstrate (a keyword), Rionya's and Determined Iteration's hasty token copies, Rootha and Thunderclap Drake copying spells, and Arcane Denial's draws at the next turn's upkeep. 18 Prismari cards left. docs/strixhaven.md, docs/decisions.md.

### Strixhaven Commander SOC2b: Prismari Artistry, part two (2026-11-24)

- 11 cards: cascade (a keyword, Throes of Chaos and Volcanic Torrent), creatures that react to instants and sorceries, Reality Shift's manifest for another player, Galazeth's instant-and-sorcery mana on artifacts, and Volcanic Salvo's cost by total power. 25 Prismari cards left. docs/strixhaven.md.

### Strixhaven Commander SOC2a: Prismari Artistry, part one (2026-11-24)

- 16 cards: lands, spells, and magecraft (a trigger on casting or copying an instant or sorcery). Mystic Sanctuary's enters-untapped condition, flashback with a life cost, and a tapped-lands count for Mana Geyser. 36 Prismari cards left. docs/strixhaven.md.

### Deck editor: choose a card's art from the collection or the deck (2026-11-24)

- User request. Each collection card with more than one owned art has an "N arts ▸" button (or right-click it) that opens the art picker, as clicking a card in the deck does. One click on an art uses it for every copy (or adds the card in that art); + and − now keep to the deck's copy limits (the picker's + could go past one copy in Commander before). docs/packs.md.

### Strixhaven Commander SOC1i: Lorehold Spirit complete (2026-11-24)

- Classes and council's dilemma voting in the engine; Advanced Reconstruction and Fateful Tempest. Lorehold Spirit is the first complete Strixhaven deck: a free starter choice, and a deck the bots can play. docs/strixhaven.md.

### Strixhaven Commander SOC1h: Lorehold Spirit, part eight (2026-11-23)

- Augusta, Spirit of Resilience, Serra Paragon. Two Lorehold cards left (a Class and a voting card). docs/strixhaven.md.

### Strixhaven Commander SOC1g: Lorehold Spirit, part seven (2026-11-23)

- Hofri, Guardian Scalelord (backup, granted attack triggers), Study Hall (commander scry mana). docs/strixhaven.md.

### Strixhaven Commander SOC1f: Lorehold Spirit, part six (2026-11-23)

- Bitterthorn (living weapon), Excava, Quintorius Loremaster. docs/strixhaven.md.

### Strixhaven Commander SOC1e: Lorehold Spirit, part five (2026-11-23)

- 4 cards. Fixed: a spell copy whose target became illegal now gets to pick the one legal target left (it used to fizzle). docs/strixhaven.md.

### Strixhaven Commander SOC1d: Lorehold Spirit, part four (2026-11-23)

- 5 cards; exile-from-library/graveyard triggers, playing discarded cards, shuffling chosen graveyard cards back. docs/strixhaven.md.

### Strixhaven Commander SOC1c: Lorehold Spirit, part three (2026-11-23)

- 5 cards including the commander, Quintorius, History Chaser. docs/strixhaven.md.

### Strixhaven Commander SOC1b: Lorehold Spirit, part two (2026-11-23)

- 12 cards; Echo and declined-cost effects on triggers. docs/strixhaven.md.

### Strixhaven Commander SOC1a: Lorehold Spirit, part one (2026-11-23)

- 16 of the deck's 53 unbuilt cards (lands, spells, sacrifice creatures). docs/strixhaven.md.

### Secrets of Strixhaven SOS5b: Paradigm (2026-11-23)

- The Paradigm mechanic and its 5 Lessons; see decisions.md for the timing. docs/strixhaven.md.
- The 4-player random-bot fuzz test passed its 10-minute limit (about 617 s alone; the same games took as long before these cards), so its limit is now 20 minutes.

### Secrets of Strixhaven SOS5a: Converge (2026-11-23)

- 9 Converge cards; every spell now records the colors spent to cast it. docs/strixhaven.md.

### Bots play randomly chosen decks (2026-11-23)

- User request. Commander bots get different fully built precons at random (any set); 60-card bots against your own deck get a random Starter Kit. See decisions.md.

### Secrets of Strixhaven SOS4b: Infusion (2026-11-21)

- 12 Infusion cards, with a "gained life this turn" static condition, a mana value filter for Moseo and a two-card look for Follow the Lumarets. docs/strixhaven.md.

### Secrets of Strixhaven SOS4a: Repartee (2026-11-21)

- 12 Repartee cards: a trigger condition for spells that target a creature, and exile until the next end step. docs/strixhaven.md.

### Secrets of Strixhaven SOS3b: Increment (2026-11-21)

- The Increment keyword and 8 of its 9 cards (Tester of the Tangential needs an {X} trigger cost). Opus now reuses the existing mana-spent condition. docs/strixhaven.md.

### Secrets of Strixhaven SOS3a: Opus (2026-11-21)

- 10 Opus creatures, with effect conditions on the triggering spell's mana spent. docs/strixhaven.md.

### Secrets of Strixhaven SOS2c: the last prepared cards (2026-11-21)

- 10 cards; every prepared card in the set is built. New: choosing a milled creature card for the battlefield, "if you've cast an instant or sorcery spell this turn", the Pest token. docs/strixhaven.md.

### Secrets of Strixhaven SOS2b: black and red prepared creatures (2026-11-20)

- 13 cards, with "Ward—Pay N life", "the first time you gain life each turn" and the Spirit token. docs/strixhaven.md.

### Secrets of Strixhaven SOS2a: white and blue prepared creatures (2026-11-20)

- 14 cards, with `TapOrUntap`, an opponents-with-more-cards count and three Strixhaven tokens. docs/strixhaven.md.

### Secrets of Strixhaven SOS1: lands (2026-11-20)

- The main set's 13 lands and the Commander decks' five Turbulent lands. New: mana restricted to instant and sorcery spells (Great Hall of the Biblioplex), animations with triggers, choosing a land card name (Petrified Hamlet; see decisions.md). docs/strixhaven.md.

### Secrets of Strixhaven Commander decks (2026-11-20)

- The five college decks imported (`import-precons.ts soc`): 222 new definitions, 39-44 of each deck's 100 cards built. Sold in the Store's new Secrets of Strixhaven tab and shown in the Collection; not a free starter until their cards are built. `Snow` joins the supertype list (Ohran Frostfang). Details: docs/strixhaven.md.

### Secrets of Strixhaven packs (2026-11-20)

- Play and Collector Boosters on the Packs tab and a Collection binder tab. They're drawn from MTGJSON's print sheets (`scripts/mtgjson-boosters.ts` -> `sos-boosters.json`; `openSheetPack`, `sheetPackOdds`), a general opener a later set can reuse. The cards packs can hold (Mystical Archive, Special Guests SPG 149-158, Commander cards SOC 1-108) are imported as `notBuilt` too. The importer now also skips cards the Store defines, and a card with no mana cost (Living End) is imported as uncastable.

### Secrets of Strixhaven: the main set imported (2026-11-20)

- The user's next set. SOS 1-281 imported from MTGJSON (`import-sets.ts sos` -> `sos-set.json`): 264 new definitions, 2 built automatically (Rearing Embermare, Noxious Newt), the rest `notBuilt` for now. Card data and images cached; the six token kinds its cards make are in pending-tokens.json. Plan: docs/strixhaven.md.

### Card audit with Reality Fracture; prowess as a keyword (2026-11-20)

- The card audit reran over all 1,456 built cards (docs/card-audit.md); nothing wrong in Reality Fracture. Six cards with prowess written as a trigger now use the Prowess keyword.

### Reality Fracture Secret Lair Bundle in the Store (2026-11-20)

- The Store's Reality Fracture tab sells the Secret Lair Bundle's eleven borderless foils (FRA 438-448): all together at the Secret Lair drop price (3,500), or each at the single price (1,000). The Collection binder has a Secret Lair Bundle group for them (docs/packs.md).

### Decks: rename and duplicate (2026-11-20)

- Each saved deck has Rename (a new name, up to 40 characters) and Duplicate (user request): Duplicate saves a copy straight away as "<name> (copy)" ("(copy 2)" and on when that's taken) and opens the copy in the deck editor, so changes go to the copy and the original stays as it was. The server already saves a deck without an id as a new one (up to 100 decks).

### Reality Fracture F13c: Emrakul, Jace's Machinations, Uldaros Theorix (2026-11-20)

- The last three Reality Fracture cards: every card of the set is built (docs/reality-fracture.md). New: Ward—Sacrifice three permanents, Emrakul's land mana while it's exiled, instant-speed Jace loyalty abilities, and Uldaros' copies cast within a mana value budget (permanents become tokens).

### Reality Fracture F13b: Garruk and Jace planeswalkers (2026-11-20)

- Four planeswalkers (docs/reality-fracture.md). New: exile instead of dying for opponents' creatures, delayed triggers until your next turn, draw-step triggers, and the Illusion token.

### Reality Fracture F13a: Ajani and Chandra planeswalkers (2026-11-20)

- Four planeswalkers (docs/reality-fracture.md; F13 is split in three). New: −X loyalty abilities, Chandra, Torch of Defiance's cast-or-damage, surveil returning a card, and the Ajani's Pridemate token.

### Reality Fracture F12c: multicolor and colorless legends (2026-11-20)

- The last 10 echoed-pairs legends (docs/reality-fracture.md). New: monocolored hybrid mana ({2/W}), Karn, Argent Defender's entry-trigger lock, Tam's proliferate count, and the Sculpture Treasure token.

### Reality Fracture F12b: green legends (2026-11-20)

- The 10 green echoed-pairs legends (docs/reality-fracture.md). New: Loot's mana for each different power, Ruric Thar's hexproof until it deals combat damage, domain, and the Mowu token.

### Reality Fracture F12a: red legends (2026-11-20)

- The 11 red echoed-pairs legends (docs/reality-fracture.md; F12 is split into red, green, and multicolor/colorless). New: Tomik's +1 noncombat damage and Jiang Yanggu's discard count. Fixed Konstrari Charm's and Gardenize's mana (`manaType`).
- The Reality Fracture booster page has its own pack photos and showcase art (`packages/client/public/packs/fra-*`; the white backgrounds cut away like the other sets').
- The fuzz suite's "basic AI beats a random bot" test (ten whole games), and later the replay test (a 3-player game played and replayed), get a 60-second limit: it took 5-6 seconds on a slower container, past vitest's default 5.

### Reality Fracture F11c: black legends (2026-11-20)

- The 11 black echoed-pairs legends (docs/reality-fracture.md). New: Ward—Discard a card as a real ward trigger (Gideon), exhaust (Liliana), threshold casting and activation, and Loot's negative power.

### Reality Fracture F11b: blue legends (2026-11-20)

- The 11 blue echoed-pairs legends (docs/reality-fracture.md). New: split second (Samut), "becomes the target" triggers, Fblthp's win, Tetsuko's unblockable small creatures, and the FRA Angel token.

### Reality Fracture F11a: white legends (2026-11-20)

- The 13 white echoed-pairs legends (docs/reality-fracture.md; F11 is split by color). New: Thalia's tax, Yuriko's combat lock, Tomik's one attacker per planeswalker, Ghalta's defender and toughness rules, planeswalker-only mana, and the FRA Thopter token.

### Reality Fracture F10b: multicolor and artifacts (2026-11-20)

- 18 cards, FRA 148-174 (docs/reality-fracture.md); Uldaros Theorix moved to F13. New: flashback with a discard, Warriors' Blades' equip discount, and Vindictive Triumph's steal.

### Reality Fracture F10a: multicolor (2026-11-20)

- 20 multicolor cards, FRA 121-147 (docs/reality-fracture.md; F10 is split in two). New: prowess, "choose two" triggers, Clash of Elements, Null Summoner's threshold casting, and the Lotus token.

### Reality Fracture F9: green (2026-11-20)

- 20 green cards (docs/reality-fracture.md), with Tarmogoyf, Omnipresence's free spells, losing all abilities until end of turn, keyword choices as abilities resolve, and Puppet Crafting's animation.

### Reality Fracture F8: red (2026-11-20)

- 20 red cards (docs/reality-fracture.md), with granted flashback, random discards, Draconic Visitor's Dragon replacement, noncombat-damage triggers and Face Yourself's token copies.

### Reality Fracture F7: black (2026-11-20)

- 17 black cards (docs/reality-fracture.md), with sideboards as cards outside the game for Extrapolate the Impossible (draft-event games pass the rest of the pool), sacrificing the greatest mana value, and "cards drawn this way".

### Reality Fracture F6: blue (2026-11-19)

- 13 blue cards (docs/reality-fracture.md), with behold costs, Sphinx's Approach's exile-to-search, and "if you've scried or surveilled this turn" (Surveillance Phantasm).

### Reality Fracture R3c: Akroma and morph (2026-11-16)

- Morph in the engine: a card with `morph` can be cast face down from hand for {3} at sorcery speed (its own play option, "Cast face down as a 2/2"), and becomes a nameless, colorless 2/2 creature with no abilities (`cardface.ts`, `FACE_DOWN_CARD`). Its controller turns it face up any time they could pay the morph cost, as a special action that doesn't use the stack (`TurnedFaceUp` event). It is turned face up wherever it goes other than the stack or battlefield.
- Hidden information: other players get `?facedown` instead of its card (state, `SpellCast` and `CardMoved` events), with no printing or finish; the browser board shows them a card back, and shows its controller the real card marked "Face down".
- Akroma, Angel of Fury (can't be countered; flying, trample, protection from white and blue; {R}: +1/+0; morph {3}{R}{R}{R}). Multiverse Reforged now has 79 of its 93 distinct cards built.

### Reality Fracture F5: white (2026-11-19)

- 19 white cards (docs/reality-fracture.md), with "choose a creature type" as a spell resolves (Kindred Judgment), Prophesied End's draw, and Enlightened Confidant's surveil.

### Token stacks: two or more, and "how many" (2026-11-19)

- Two or more tokens with the same name and power/toughness now share one card with a ×N count (before: six or more, and never tokens with keywords or abilities, so Treasures and flying Spirits didn't stack). They stack by token, controller, current power/toughness and keywords, tapped state and summoning sickness; attackers stack by whom they attack. A token with counters, damage, something attached or an effect of its own, and blockers and blocked attackers, show on their own.
- Clicking a stack while declaring attackers or blockers, or while choosing cards (sacrifice, tap, discard...), asks how many of them ("How many Soldier attack Bot1?": All 6, 5 ... None); the stack then reads "3 of 6 attacking". Targets, activated abilities and tapping for mana use one token per click. When there's nothing to do with a stack, a click shows each token (the "Stack tokens" button puts them back).
- The engine is unchanged: every token keeps its own id, and the choice becomes that many individual tokens in the action. The board preview takes `?tokens=N`.

### Crowded battlefields fit their seats (2026-11-19)

- With many permanents (a 1-on-1 Commander game), battlefield rows wrapped onto lines the seat had no room for, so cards spilled under the life totals and the next seat. Now, in 2- and 3-player games, each row (creatures, lands) stays on one line: its cards shrink to fit the row's width, then every row shrinks together if they're taller than the seat; only below a readable minimum (55% of the usual size) do a row's cards fan out with a small overlap, the one under the pointer on top (`useFitBattlefield` in `components/Zones.tsx`). Four-player games keep scaling the whole seat (`FitBoard`). Hand cards are unchanged.
- The board preview takes `?crowd=N` to put N more permanents on each battlefield (`/preview.html?players=2&crowd=14`).

### Reality Fracture F4: prepared (2026-11-16)

- The prepared mechanic and its 24 cards (docs/reality-fracture.md): a prepared creature's controller may cast a copy of its prepare spell, which unprepares it.

### Reality Fracture F3: planeswalkers you control have ... (2026-11-16)

- The ten "Way of the ..." enchantments, Sanctum Lurker, Avatar of Burgeoning Echoes and Kiora of Salt and Sand: loyalty abilities given to your planeswalkers, loyalty-activation triggers, and planeswalkers that survive at 0 loyalty.

### Reality Fracture F2: empower Jace (2026-11-16)

- 17 cards that empower Jace (docs/reality-fracture.md), with excess damage, "the next spell can't be countered" and loyalty-counter triggers in the engine.

### Reality Fracture F1: lands (2026-11-16)

- The main set's card roadmap is in docs/reality-fracture.md (groups F1-F13). F1 builds 19 lands: the Commons and Annexes ("unless you control a planeswalker"), the portal view lands ("unless you control two or more other lands"), Theorist's Sanctum (behold a Jace), Hall of Echoes (becomes a copy; the legend rule is off for you that turn), Roiling Canopy and Room of Refuge.

### Reality Fracture packs (2026-11-16)

- Play and Collector Boosters for Reality Fracture on the Packs tab (`set: 'fra'`), with Wizards' published odds slot by slot and the echoed pairs arriving as pairs; the Collection binder's Reality Fracture tab now holds the whole set (main set, Booster Fun, Commander Booster Fun, the precon, Special Guests, tokens and art cards). Details in docs/packs.md.
- New special foils named: facet foil and double rainbow foil (shown with the regular foil shine for now).

### Reality Fracture main set imported (2026-11-16)

- Reality Fracture (FRA, released 2026-10-02) is its own set, separate from the Multiverse Reforged precon. Its main set, collector numbers 1-290 with the basics (281-290; 291+ are borderless and other variants), is imported from MTGJSON: `node packages/cards/scripts/import-sets.ts fra` writes the 278 cards no other file defines to `data/fra-set.json` (2 built automatically, the vanilla Yargles; 276 `notBuilt`). Card data and images are cached (`npm run scryfall`), and the tokens its cards make are waiting in `pending-tokens.json`.
- A printed power can now be negative (Loot, the Anomaly is -2/4); toughness still can't.
- Next: its packs (Play and Collector Booster odds, print sheets, the server's `set`), its Collection tab, then building its cards in groups.

### Reality Fracture R5b: Jace and empower; Multiverse Reforged complete (2026-11-16)

- Jace, Multiverse Architect (loyalty 4; on each opponent's turn they may pay {2} or their creatures can't attack your Jaces that turn, `ProtectSubtypeUnlessPays` and `attackBans`; +1 draws two and puts a card from your hand on the bottom; −3 exiles your creature or planeswalker and reveals until a creature or planeswalker card onto the battlefield), Elspeth, Sun's Champion (static emblems: `CreateEmblem`, `emblemStatics`, shown as an "Emblem" marker by the player), Fatehold Charm and Plan for All Outcomes.
- Empower Jace N (`Empower`): loyalty counters on a Jace token you control, creating the blue Jace planeswalker token (tfra 5: −1 surveil 1, −3 draw a card) first if you have none. The `nthNoncreatureSpellThisTurn` trigger condition.
- The computer never pays Jace's {2}, since it attacks players rather than planeswalkers. Every card of Multiverse Reforged is now built.

### Reality Fracture R5a: four creatures (2026-11-16)

- Nissa, Leyline Tamer (landfall: draw, then the first time each turn reveal until a creature onto the battlefield), Dack Fayden, Helping Hand (reveal until one creature card per opponent, shuffle; goaded by you for the rest of the game, `goadedForever`; you choose which opponent gains control of each, a `giveToOpponent` card choice per opponent), Ob Nixilis, the Ascended (destroys tapped creatures your opponents control, life for each; an Angel at each end step after you gained life), Tamiyo, Upriser Crowned (you become the monarch; creatures that deal combat damage to you while you're the monarch are tapped and stunned).
- Engine: `RevealUntil` can find several cards (`untilCount`), put them onto the battlefield (`toBattlefield`) and shuffle afterwards; "one or more" triggers keep every object of the batch (`subjects`, target `TriggeringObjects`); `toYou` and `whileYouAreMonarch` trigger conditions. Angel token (tfrc 1).
- Dack Fayden: if fewer creature cards are revealed than you have opponents, the opponents earliest in turn order get them. Multiverse Reforged now has 89 of its 93 distinct cards built.

### Reality Fracture R4: artifacts and enchantments (2026-11-16)

- Skrelv's Hive (upkeep Mite; corrupted: your creatures with toxic have lifelink: a `corrupted` static condition and a `hasToxic` filter), Dreadhorde Invasion (the `Amass` effect: a 0/0 Zombie Army token if you have no Army, your choice of Army if you have several, and it becomes a Zombie too), Cursed Mirror (may enter as a copy of a creature until end of turn, with haste), Windcrag Siege ("as this enters, choose Mardu or Jeskai": a general `chooseOptionAsEnters` choice, a `ChooseOption` action and `ifChosenOption` on statics and triggers; Mardu doubles attack triggers like Isshin), Currency Converter (discarded cards exiled with it; {T} puts one into its owner's graveyard for a Treasure or a 2/2 Rogue), Proteus Staff (the creature's controller reveals until a creature card and puts it onto the battlefield).
- New tokens from Scryfall: Zombie Army, Goblin and Rogue (tfrc), Treasure (tfra).
- Proteus Staff: the revealed cards go on the bottom in a random order (the player chooses the order in paper), as for other "reveal until" cards. Multiverse Reforged now has 85 of its 93 distinct cards built.

### Face-down permanents, complete (2026-11-16)

- Morph and disguise (cast face down for {3}; disguise's face-down 2/2 also has ward {2}), manifest, cloak (manifest with ward {2}) and manifest dread (look at two, manifest one, the other to the graveyard; a `manifestDread` card choice).
- Turning face up is a special action (rule 116.2b): no stack, no "activated ability" triggers, and effects that stop activated abilities don't stop it. The cost is the morph or disguise cost, or a manifested creature card's mana cost. Effects `TurnFaceUp` and `TurnFaceDown`; a manifested instant or sorcery can't be turned face up (it is revealed instead). The `TurnedFaceUp` trigger ("when this is turned face up") and the `faceDown` object filter.
- Face-down characteristics are the copiable values (rule 707.2): a copy of a face-down permanent is a face-up nameless 2/2 (with ward if the original had it) showing nothing of the card, and token copies get the face-down id. A face-down permanent can't transform, and doesn't enter with the real card's counters, loyalty or lore.
- Hidden information: other players get `?facedown` or `?facedown-ward`; everything is revealed when it leaves the battlefield or stack, when its player leaves the game, and when the game ends (rule 708.10).

### Reality Fracture R3b: four creatures (2026-11-16)

- Serra's Emissary (protection from a chosen card type), The Ur-Sphinx (eminence cost reduction; mills each player and casts one of their spells free), Omnath, Locus of the Void (grows with unspent mana, which turns colorless instead of emptying) and Venser, Fervent Forger (copies an opponent's spell twice, or makes two hasty copies of their permanent). Multiverse Reforged now has 78 of its 93 distinct cards built. Akroma (morph) is R3c.

### Player requests (2026-11-16)

- A Requests page where players send the admin a subject, the cards involved and a description, and follow the status of their own requests. The Admin page has an Accounts tab and a Requests tab, where each request shows the account that sent it, can be set to not started, incomplete or complete, and can be deleted. Details in docs/economy.md, "Administration". Tests in `server/test/admin.test.ts`.

### Reality Fracture R3a: creatures (2026-11-16)

- Nine creatures: Avacyn, Angel of Horror, Archfiend of Despair, Darksteel Angel, Overlord of the Mistmoors (impending), Jhoira, Weatherlight Corsair, Niv-Mizzet, Ghost Counsel, Ginger, Queen of Sweets, Memnarch, the Warden and Archon of Cruelty, plus the Insect, Myr and Gingerbrute tokens. Multiverse Reforged now has 74 of its 93 distinct cards built.
- New engine pieces are listed under R3a in docs/commander.md. R3 is split: R3b has the five creatures that each need a larger rule (morph, protection from a card type, eminence, unspent mana, copies).

### Reality Fracture R2b: the harder spells (2026-11-16)

- Fact or Fiction (piles), Teferi's Reproach (a shielded player), Mass Polymorph and Synthetic Destiny (reveal until that many creatures), and Shark Typhoon (cycling with X), plus the Shark token. Multiverse Reforged now has 65 of its 93 distinct cards built.
- New choices `separatePiles` and `choosePile`, with prompts on the board and choices for the computer players (the best card alone; take the pile worth more). `PlayerState.shielded` is classified in redact.ts.

### Reality Fracture R2a: spells (2026-11-16)

- 10 cards: Despark, Brainsurge, Flawless Maneuver, Secure the Wastes, Martial Coup, Sunfall, Whirlwind of Thought, Occult Epiphany, Grand Crescendo and White Sun's Twilight, with five tokens (Soldier, Citizen, Spirit, Phyrexian Mite, Incubator). Multiverse Reforged now has 60 of its 93 distinct cards built.
- Engine: toxic and "can't block" on a definition, the `exiledThisWay` amount and the `notCreatedThisWay` filter. R2 is split: R2b has the five spells that need new choices; the two empower cards move to R5 with Jace.

### Reality Fracture R1: lands and mana (2026-11-16)

- 14 cards: the Azorius, Dimir, Izzet and Rakdos Signets, Reflecting Pool, Mystic Gate, the three Turbulent lands, Contaminated and Perilous Landscape, Kher Keep, Restless Anchorage and Restless Spire, plus the Kobolds of Kher Keep and Map tokens. Multiverse Reforged now has 50 of its 93 distinct cards built.
- Engine: lands that enter tapped unless opponents control eight or more lands (`entersTappedUnless.opponentsLands`), and land animation with colors, keywords and abilities (`Animation`: `colors`, `keywords`, `statics`).
- Tests: `packages/bots/test/frc-cards.test.ts`. `mana-abilities.test.ts` now skips Fellwar Stone (built at import), which needs an opponent's lands.

### Reality Fracture: the Multiverse Reforged precon imported (2026-11-16)

- The next set is Reality Fracture. Its only Commander deck, **Multiverse Reforged** (Jace, Multiverse Architect; white, blue, black and red), comes from MTGJSON (`import-precons.ts frc`): 60 new definitions in `frc.json` and the exact decklist in `frc-precons.json` (`FRC_PRECONS`, also in `ALL_PRECONS`). 40 of its 97 entries play already; the rest are `notBuilt` (groups R1-R5 in docs/commander.md).
- Card data and art are cached (`npm run scryfall`). Running the import scripts in a cloud session needs `NODE_USE_ENV_PROXY=1` for Node's fetch.
- Rule 903.3d: a card that says it "can be your commander" can be one (`canBeCommander` on the definition; Jace is a planeswalker).
- Store: a Reality Fracture tab with the precon (2,000, saved as a deck). It's a free starter choice, and the Collection has a Reality Fracture tab with its cards.
- Tests: `cards/test/frc-precons.test.ts` (100 cards, every printing cached, a legal Commander deck that starts games with its printings) and the Store and starter tests in `server/test/collection.test.ts`.

### Administration page (2026-11-16)

- An admin flag in the database (`profiles.is_admin`; the owner's account Solis is the admin) and an Admin page listing every account's Aether Shards and fragments. An admin can set or change anyone's shards; each change goes through the ledger and an `admin_actions` audit row with a note. See docs/economy.md, "Administration".
- Server: `/api/account` returns `admin`; `GET /api/admin/accounts`, `POST /api/admin/shards`; `AccountService.isAdmin`, `adminAccounts`, `adminActions`, `adminAdjustShards`. Tests: `server/test/admin.test.ts` (only admins; set, add, take away; once per request; never below zero; the ledger still matches).

### Credits and legal notice (2026-11-12)

- Every page ends with the notice that Wizards of the Coast's Fan Content Policy suggests ("Project Nexus is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. ..."), plus a line that nothing is sold for real money. The signed-out pages show it too.
- The footer's *Credits and legal* link opens a credits page (`#/credits`, `components/Credits.tsx`; inline on the signed-out pages). It covers:
  - Magic: The Gathering (Wizards of the Coast and Hasbro), FINAL FANTASY (Square Enix) and the card artists, with each menu-art crop listed by card and artist (from `ui-art.json`).
  - Scryfall (not endorsed by it), the fonts (SIL Open Font License) and the Victory and Defeat art.
  - That Aether Shards can't be bought and have no cash value, and a takedown line for rights holders.
- The policy page couldn't be opened from the development session (its host is blocked there), so its wording came from search results. The owner should read the current policy at company.wizards.com/en/legal/fancontentpolicy, including whether fan-made games are covered.

### Typefaces: Cinzel, Lora and Oswald (2026-11-12)

- Two fonts with a third for numbers, as the user asked. All three are under the SIL Open Font License and bundled with the app from npm (`@fontsource/*`, imported in `client/src/fonts.ts`), so nothing loads from another site.
  - **Cinzel** for titles and headers: page titles, the brand, section headers, card names.
  - **Lora** for rules and body text, buttons and prompts. Flavor text uses its italic.
  - **Oswald** for numbers: mana symbol digits, power and toughness, counters and badges, life totals, stack numbers, pile counts, reward amounts and the deckbuilder's counts.
- The three roles are CSS variables (`--font-display`, `--font-body`, `--font-numbers` in styles.css); the old Georgia headers use `--font-display`.
- Card names use **Grenze** (600), a condensed medieval serif. Measured on the game's 1,155 card names at the same size, 63% fit a small card's name bar against 17% for Cinzel (Marcellus 37%, Cormorant Garamond 53%, EB Garamond 50%). A long name also shrinks to fit its bar, down to 62% of the size (`FittedName` in Card.tsx), and is cut off with an ellipsis only below that. On a two-player board at 1440x900, 4 of 23 names are cut off, against 7 with Cinzel. This applies to the drawn card frames, which show when Scryfall's images can't load; the real card images carry their own printed names.
- Player names use bold Lora, because Cinzel's "1" reads as an "I" ("Bot1" looked like "BOTI"). Card names have no extra letter spacing, so more of each name fits.
- Checked at 1280x720 to 1920x1080 and on a phone: nothing on the board is covered.

### The reward screen after a game (2026-11-12)

- At the end of a game, a full reward screen replaces the small game-over box. It shows the result (Victory, Defeat or Draw, and the turn) and each reward line in turn, with the shard icon, the total counting up and your new balance. Quest progress is fetched fresh from the server.
- The server sends the rewards just after the game ends; the screen waits up to 6 seconds for them ("Adding up your rewards…"). A game that earns nothing says why: a practice game, or a game that ended before every player's second turn, or one you conceded.
- **Continue** goes to Home. After a draft game it's **Back to the draft**. **View the board** hides the screen to look at the final board, and *Show the results* brings it back. The lesson keeps its own ending.
- The user's Victory and Defeat art (`client/public/results/victory.webp`, `defeat.webp`) is the banner across the top of the screen, with a short zoom-in. A draw, or art that fails to load, shows the word instead.
- `components/RewardScreen.tsx`; `GameSession.earnsRewards` (true for server-run tables and draft games, false for local practice and Starter Kit duels) and `draftGame`; `Quests compact`. The board preview has `?over=win|loss|none` to see the screen.

### Rewards and crafting audit (2026-11-12)

- Checked the live database with read-only queries. No negative balances. Every account's balance equals its ledger, except the owner's test account (set by hand). Fragment balances equal the fragment ledger, per account.
- Found: draft entries whose event was lost to a server restart (events live in memory; every deploy restarts) kept the entry, with no prize and no refund. The server now refunds them at startup (`EventHub.refundLostEntries`, `AccountService.unsettledEntries`), once each. Test in `events.test.ts`.
- The Craft tab reloads fragments, cards and decks when the signed-in account changes. A test in `crafting.test.ts` checks that two accounts' fragments stay separate, even with the same request id.
- Quests per account: a test has two players share three games. Each counts only their own games and is paid their own quest once. The Home page's quest panel reloads when the signed-in account changes.
- No game had been recorded for rewards yet. The reward path has tests (`rewards.test.ts`); only server-run games pay (signed in, a saved deck, the AI opponent, no seed; or online tables and draft games).

### Sideboarding between draft games (2026-11-12)

- Before, the next game began as soon as the loser chose play or draw, so the winner had no time to sideboard. Now each game of an unfinished match is followed by a sideboarding window of up to three minutes. The match keeps `sideboardEndsAt` and `readyNext`; `readyForNextGame` and `expireSideboarding` are in `draftEvent.ts`; the server runs one timer per event. A timer that fires counts as its deadline, so a lagging clock can't make it reschedule forever.
- New message `eventReadyNext`. The match view shows `sideboardEndsAt` and `readyNext`.
- Draft page: the match panel offers *Sideboard* (the deckbuilder with a sideboard clock and a *Ready for game N* button) and *Ready for game N*, and shows when the opponent is ready. Every legal deck is saved as you go.
- Tests: `draftEvent.test.ts` (the window, readiness, the clock, a ready player's deck locked while the other sideboards) and `events.test.ts` (the message during a full event).

### Effects shown where they happen (2026-11-12)

From the friend's playtest notes (effects should be more apparent, and it shouldn't feel like guessing where they come from):
- A line with an arrow runs from each new spell, ability, attacker or blocker to its targets for about 2.5 seconds. It is orange, or violet for a trigger. Spells start from their card in the stack panel.
- Damage, life gained or lost, and counters pop up as large numbers on the card or player they hit. Damage to the same target in one batch shows as one total (two attackers for 2 and 4 show -6). The card or player that took damage shakes and glows red.
- The session collects `impacts` from DamageDealt, LifeChanged and CountersAdded events. These are public events, so online games show them too. `components/Impacts.tsx` draws the effects. Player headers carry `data-player`. Reduced-motion settings turn the arrows off.

### Commander Reinforcements Secret Lair: the last 10 cards (2026-11-12)

Every card in the game is now built (no `notBuilt` cards left in any set).
The Edge of Eternities Secret Lair drops sold in the Store:
- Featuring Deathburger: Ethersworn Canonist (static
  `oneNonartifactSpellEachTurn`, counted by the new player field
  `nonartifactSpellsThisTurn`, redacted as a copy), Goblin Engineer (new
  effect `SearchLibraryToGraveyard`), Dance of the Manse (`repeatX` targets
  with `manaValueAtMostX`, plus `becomesIfXAtLeast`, which makes the returned
  permanents 4/4 creatures when X is 6 or more), Arcbound Ravager (modular 1
  as an entry counter and a dies trigger that moves its +1/+1 counters), and
  Foundry Inspector.
- Alien Auroras: Reprocess, Aggressive Mining (static `cantPlayLands`),
  Sylvan Safekeeper, Crucible of Worlds and Zuran Orb.
- Engine fix: the X chosen for a spell now reaches its target checks, both
  when it's cast and as it resolves (`TargetContext.x`), so "each with mana
  value X or less" targets work for spells.
- Tests: `packages/bots/test/sld-reinforcements.test.ts`. The card audit flags
  Arcbound Ravager because its target appears only in modular's reminder text.

### Color key and one meaning per color (2026-11-12)

A readability pass after the friend's feedback and Hodent's "The Gamer's Brain":
- Each signal color now means one thing: green is playable or usable, gold is choose, orange is the target of what just happened, red is attacking or damage, and teal is blocking. On the stack, the number under a card is gold for a spell, violet for a triggered ability and blue for an activated ability. A dark teal badge marks turn control.
- Small text on the board (names, counts, piles, notes, phases) is larger.
- A color key (`components/ColorKey.tsx`) opens on a player's first game and from the Key button in the phase bar.
- Two- and three-player games keep the life-counter hub (seat-colored tiles; click one for its commander damage) and now show it in the middle of the table, on the phase bar, as four-player games already did. The phase bar splits around it.

### Nothing covered on the board (2026-11-12)

Applying Celia Hodent's "The Gamer's Brain" (GDC 2015) usability checklist:
- Card sizes follow the window height, so both battlefields (creatures and
  lands) fit between the phase bar and the prompt at 720-1080px; checked at
  1280x720, 1366x768, 1440x900 and 1920x1080 (2-4 players).
- The "who targeted what" line is in the phase bar instead of its own row;
  Pause is the ❚❚ icon on narrower screens and the log button says "Log".
- What was just cast or triggered shows on the right of your battlefield,
  sized to it, not over your seat, the phase bar or the prompt.
- The prompt glows once when a decision becomes yours; prompt text is
  shorter; "Hold priority" appears only when it can be used.
- Four players: cards grow to fill each seat (up to 1.6x; the hand keeps its
  size), and the lower-right seat's name is clear of the life totals.

### The Dominion Bracelet: controlling another player's turn (2026-11-12)

The last Edge of Eternities main set card: 261 of 261 built. The engine
has rule 722: `GameState.turnControl` and `decisionMaker(s, player)` say who
makes a player's decisions (their controller during the controlled turn),
and `controlledBy` the players someone controls. The controller sees what
the controlled player sees (`viewFor`, `visibleCards`). The local session
(`actor()`, `decidesNow()`), the online server (`hostedGame.ts` accepts the
controller's actions for that player and runs a bot that controls someone)
and the board follow it: while you control a player, their hand is where
yours usually is, a purple "You control Bot1 this turn" badge is in the
phase bar, and you can attack anyone else, yourself included. See
docs/decisions.md for the simplifications.

### Stack numbers on the board (2026-11-12)

A card whose ability is on the stack shows that ability's number
underneath (1 resolves first, as in the stack panel), with a matching
outline: red for a triggered ability, blue for an activated one. The stack
panel numbers its items the same way, gold for spells. Orange still marks
targets. This replaces the SOURCE / TRIGGER labels.

### Satyr Wayfinder showed nothing to pick (2026-11-12)

"Look at the top N cards; you may put a matching one into your hand"
(Satyr Wayfinder, Pulsar Squadron Ace, Famished Worldsire and the like)
opened an empty list: the board's view (`view.ts`) only revealed looked-at
library cards for some kinds of choice. It now shows the chooser the same
cards `redact.ts` does: the ones on offer and the others looked at with them.
The fuzz invariants now fail any game where a player must choose among
cards they can't see (`bots/src/invariants.ts`); a run over random decks of
every built card found no other case.

### Mana symbols everywhere (2026-11-12)

Text that mentions mana ("pay {2}{R}", rules text, the log, the stack,
menus, error messages, the lesson) draws the symbols instead of the braces.
Generic mana and X are a gray circle with the number or letter; the rest
use Scryfall's symbols, with a colored letter if one can't load.

### Easier to follow: a friend's first impressions (2026-11-12)

- **Targets are confirmed.** Picking the last target no longer goes
  through at once: the picks are outlined and the prompt offers Confirm,
  Change target and Cancel. A spell that costs mana then goes on to the
  mana step, whose title names the target ("Chaos Warp → Terra").
- **The card viewer opens beside the card you point at** (above a card in
  your hand), not at the right edge. A card the game shows on its own (a
  trigger) still uses the right edge.
- **The stack is a clear panel**: gold-bordered, numbered from the top
  ("Next", 2, 3), with a count, who controls each item, its targets, and
  for abilities what they do.
- **The game log is a drawer** opened with the "Game log" button in the
  phase bar, in every layout; it isn't a permanent column any more.
- **The computer plays slower** at the normal pace (about 40% longer
  pauses after spells, abilities, combat and new permanents); Settings
  still has slow and fast.
- **Larger type** in the prompt bar and its buttons, the phase bar, the
  log, the card viewer's rules text and the notes under cards; the
  "who targeted what" line is larger and brighter.

### Planeswalkers, and Tezzeret, Cruel Captain

The engine has planeswalkers: the card type, starting loyalty, loyalty
abilities (+N, 0, -N: one per planeswalker each turn, at sorcery speed),
damage that removes loyalty, the graveyard at 0 loyalty, "any target"
reaching them, and creatures attacking them instead of the player
(`Attack.planeswalker`; on the board, click an opponent's planeswalker
while declaring attackers). Tezzeret, Cruel Captain is built: 260 of 261.
The computer opponents use loyalty abilities like any other ability but
never attack a planeswalker yet.

### Edge of Eternities main set, group M21

Four more: 259 of 261 built; only Tezzeret, Cruel Captain (planeswalkers)
and The Dominion Bracelet (controlling another player's turn) remain. New:
general restricted mana (`ManaRestriction`, `PlayerState.restrictedMana`:
artifact spells only, abilities of artifacts only, spells from outside your
hand only) for Steelswarm Operator and Mmmenon; Moonlit Meditation replaces
the first tokens a player creates each turn (in `createToken`); Lightstall
Inquisitor's exiled cards are playable at a tax. The bots never tap the new
restricted sources.

### Edge of Eternities main set, group M20

Three more: 255 of 261 built. Devour land (a choice as the spell resolves,
like Sin's counters; the bots eat about half their lands), Ragost's Foods
(artifacts gain the subtype and the life ability in `currentDefinition`),
and Weftwalking (in `spellCost`: a player's first spell on their own turn
costs no mana unless they choose X or an alternative cost).

### Mana symbols under tapped lands

The note under a card you're tapping for mana ("+{R}") now draws the mana
symbols instead of the text in braces.

### Edge of Eternities main set, group M19

Three more: 252 of 261 built. Close Encounter's additional cost is a chosen
creature or warped exiled creature card (`costCards`, offered through the
legal actions); Terminal Velocity marks the permanent it puts onto the
battlefield (haste, end-step sacrifice, and a leave-the-battlefield trigger
queued by `moveCard`); Sothera exiles opponents' chosen creatures linked to
it and returns one after sacrificing itself.

### Edge of Eternities main set, group M18

Three more: 249 of 261 built. Tannuk, Steadfast Second grants warp to cards
in hand (`grantWarpInHand`, applied in `currentDefinition` for cards in hand
and on the stack; a card that already has an alternative cost keeps only
its own). Tapestry Warden's creatures deal combat damage and station with
toughness (`combatPowerOf`). Requiem Monolith's granted ability is applied
as the damage is dealt, without the stack.

### Edge of Eternities main set, group M17

Six more: 246 of 261 built. Zero Point Ballad (toughness X or less, and a
return of one creature destroyed this way), Mutinous Massacre (odd or even
mana value), Dyadrine (counters equal to the mana spent), Blade of the
Swarm (a new target: an exiled card with warp), Pinnacle Starcage and
Sunset Saboteur (its ward discard is random, like Alpharael's: see
docs/decisions.md).

### Edge of Eternities main set, group M16

Three more one-offs: 240 of 261 built. A returned card can lose its
abilities for as long as it stays (Xu-Ifit), a returned creature can enter
attacking the player the triggering creature attacked (Chorale of the
Void), and "tap X untapped artifacts" is a cost (Secluded Starforge).
"Sacrifice this" no longer asks you to pick the only option (Command Bridge).

### Edge of Eternities main set, group M15

Ten more cards: 237 of 261 built. An Aura's enchanted creature can deal
damage or fight (`damageSource: 'EquippedCreature'`), counters can be
removed again at the next end step, every spell can get affinity
(`spellCostReduction.perCount`), token copies can be legendary, and a
creature can be limited to one blocker.

### Edge of Eternities main set, group M14

Eight one-off designs: 227 of 261 built. Cards remember the mana spent to
cast them (Astelli Reclaimer), triggers can check the source's power as it
left (Syr Vondam), an opponent can make a choice for an ability (Terrapact
Intimidator), and a new effect sets life to half the starting total (The
Endstone).

### Edge of Eternities main set, group M13

14 more cards: 219 of 261 built. Three Planets and The Eternity Elevator
(their station mana abilities are ordinary activated abilities that use the
stack, see docs/decisions.md), the Munitions and Sliver tokens, amounts from
the permanent sacrificed as a cost (`sacrificedPower`, `sacrificedManaValue`),
`plus` on counted amounts, a `blocking` filter, and Unravel's
`drawIfUnderpaid`. Run `npm run scryfall` to fetch the two new token images.

### Edge of Eternities main set, group M12

Seven more cards: 205 of 261 built. New trigger event `Discards` (Entropic
Battlecruiser), a Blocks condition on the blocked creature (Skystinger),
"tap an untapped permanent you control" as a choice (Command Bridge), the
count `MulticoloredPermanentsYouControl`, statics that let creature spells
dodge counters and stop combat damage prevention (Frenzied Baloth), and
defender lifted after an artifact entered this turn (Mechan Shieldmate).

### Edge of Eternities main set, group M11

12 more cards: 198 of 261 built. Activated abilities can now cost less
conditionally (`costReduction` on an activated ability: per count, if you
control a matching permanent, or after a Spacecraft attacked this turn);
tokens can be sacrificed at end of combat (Kavaron Harrier); damage can be
doubled by the previous target's traits (Cut Propulsion); and the
`damagedThisTurn` filter also works as false (Faller's Faithful).

### Edge of Eternities main set, group M10

22 more cards: 186 of 261 built. The engine now reads hybrid mana ({U/R}:
either color, mana value 1; payment and the bots' tap planning try each
color), so Pinnacle Emissary is in. "Deals damage equal to its power" now
uses the creature's power as the damage is dealt (rule 608.2h), so a pump
earlier in the same spell counts (Diplomatic Relations). New effect condition
`ifYourTurn` (Zealous Display) and filter `warped` (Full Bore).

### Edge of Eternities main set, group M9

Nine more Lander, void and warp cards: Kav Landseeker's Lander is sacrificed
at the end step of its controller's next turn; Bioengineered Future counts
the lands that entered under your control this turn; Orbital Plunge checks
for excess damage; Divert Disaster gives a Lander when the tax is paid; and
Alpharael's ward makes opponents discard a card at random. 164 of 261 built.
Pinnacle Emissary waits for hybrid mana ({U/R} warp), which the engine
doesn't parse yet.

### Edge of Eternities main set, group M8

11 more warp cards, with token doubling (Exalted Sunborn), counter doubling
(Loading Zone) and an extra card on draws (Quantum Riddler): 155 of 261.

### Edge of Eternities main set, group M7

13 cards with conditional cost reductions, new counts, a conditional "can't
be blocked" and the Drone token: 144 of 261 built.

### Edge of Eternities main set, group M6

25 more spells and creatures: 131 of 261 built (half the set).

### Edge of Eternities main set, group M5: Spacecraft

18 Spacecraft with station and the first Planet: 106 of 261 built.

### Edge of Eternities main set, group M4: void and Landers

Void is built (a bonus if a nonland permanent left the battlefield this turn
or a spell was warped this turn), with 11 void cards and 12 Lander cards:
87 of 261 built.

### Edge of Eternities main set, group M3: warp

Warp is built: cast a card from your hand for its cheaper warp cost, it's
exiled at the next end step, and you can cast it from exile on a later turn
for its full cost. 17 warp cards: 64 of 261 built.

### Edge of Eternities main set, group M2

The five shock lands (pay 2 life as you play one, or it enters tapped), the
"second spell each turn" cards, and the Robot-token cards: 17 more, 47 of
261 built. The computer pays the 2 life only above 10 life.

### Edge of Eternities main set, group M1

The first 27 main-set cards (removal, tricks and creatures the engine
already had the pieces for): 30 of 261 built. See docs/sealed.md.

### Craft tab gems; a commander in a library online

The fragment gems use the user's gem art (`client/public/gems`). Found by
playing full Commander games as each seat's online board sees them: a
commander put into its owner's library couldn't be sent to the command zone
online (fixed; 14 further games ran clean).

### Reconnecting: no more stuck "Reconnecting to the game server"

After a dropped connection the board could stay on "Reconnecting to the
game server…" for ever: if the server refused the rejoin (the table gone
after a restart, a sign-in that expired while the computer slept), or if the
game never arrived after reconnecting. Now the sign-in is refreshed before
rejoining; if the game doesn't arrive within 12 seconds it reconnects again
(three tries); and a refused rejoin says why ("Couldn't get back into the
game: There is no table ...") and to reload and rejoin from the menu.

### Choose and confirm your own mana; cast spells shown for 4 seconds

No more Auto-pay: you click the lands and other mana sources to pay with
(click again to change your mind), then press Confirm, which taps them and
casts the spell in one go. The same goes for "you may pay" costs, attack
taxes and "counter it unless you pay". Cast spells no longer fly around the
board: the card appears at the side of the table for 4 seconds and fades.
Under each player's hand size: their floating mana, what you're choosing to
tap, and what they just tapped for. See docs/decisions.md (2026-11-10).

### Commander corners at 3- and 4-player tables

So the life totals in the middle stay clear, each seat's command zone sits
in its own corner: yours (bottom left) top left, the top-left seat's bottom
left, the top-right seat's bottom right, and the bottom-right seat's top
right (`OpponentZone` `commandCorner`). Two-player games are unchanged.

### Millikin online, the blank screen, and station wording

- Tapping Millikin ("{T}, Mill a card: Add {C}") while paying by hand in an
  online game put a hidden card into the graveyard on the board's own copy
  of the game, and drawing it crashed the board (a blank page). A mana
  ability that moves a hidden card now goes to the server at once (with any
  taps held before it); the board draws a hidden card as a card back rather
  than crashing; and if drawing the board ever fails, it shows "Something
  went wrong drawing the game" with "Try again" and "Back to the menu"
  instead of a blank page (logged in the browser's connection log).
- Every built card with a mana ability is now tested
  (`bots/test/mana-abilities.test.ts`): it can be tapped, it adds mana, and
  it works on an online board's copy (136 cards; only Millikin moved a
  hidden card).
- Cost choices say what they do: Inspirit's station asks "tap to station
  with which card?" (not "discard"), and the same for tapping, returning to
  hand and removing counters.

### Card choices in lists; mode labels

Choosing cards from a list (a library search, a graveyard) no longer makes
every card glow: the cards stay plain until you pick one, which gets the
highlighted border (on the board and in hand, offered cards still glow).
Modal abilities without bullet points in their Oracle text show what each
mode does instead of "Mode 1 / Mode 2" (Inspirit, Flagship Vessel: "Put a
+1/+1 counter on up to one other target artifact" / "Put 2 charge counters
on up to one other target artifact").

### Online games reconnect after a drop; a server log

A dropped connection in a Commander table, a game against the computer or a
draft event no longer leaves the board waiting on the server: it reconnects,
takes your seat back and carries on. The server pings connections every 20
seconds, bots that error or pick an illegal move no longer stall the game or
crash the server, and `logs/server.log` (30 days kept) records connections,
drops and errors. See docs/decisions.md (2026-11-06).

### Edge of Eternities precons complete (group E17)

Moraug, Fury of Akoum (extra combats that untap your creatures), Dakmor
Salvage (dredge, at the draw step), Evendo Brushrazer (sacrifice a land for
{R}{R}; cards exiled with it playable on turns you sacrificed a nontoken
permanent) and Eumidian Wastewaker (discard or sacrifice; encore). Counter
Intelligence and World Shaper are both 100/100: all 176 distinct cards are
built.

### Edge of Eternities group E16: Counter Intelligence complete

Long-Range Sensor (discover 4), Chrome Host Seedshark (incubate), Moxite
Refinery ("remove X counters") and Horizon Explorer (Lander tokens; lands you
control enter untapped, even from effects that say tapped). Counter
Intelligence 100/100; World Shaper 96/100 (Eumidian Wastewaker, Evendo
Brushrazer, Moraug and Dakmor Salvage left).

### Edge of Eternities group E15: sacrifice and X targets

Braids, Arisen Nightmare; God-Eternal Bontu; Loamcrafter Faun; Pest
Infestation; Worldsoul's Rage. New: "each opponent may sacrifice a permanent
that shares a card type", "for each opponent who doesn't", "sacrifice any
number", "up to X targets", "twice X", and lands from both hand and graveyard.
World Shaper 95/100, Counter Intelligence 97/100.

### Edge of Eternities group E14: World Shaper's removal, retrace and lands

Tear Asunder, Windgrace's Judgment, Binding the Old Gods, Myriad Landscape,
Soul of Windgrace and Formless Genesis. New: kicker that changes a spell's
target, retrace, "discard a land card" costs, searches for lands that share a
land type, and X/X tokens. World Shaper 90/100, Counter Intelligence 97/100.

### Craft tab: bulk dismantling

Dismantling now goes through a list on the right of the Craft tab: add
cards (and copies) from your collection, check the fragments you'll get and
the decks it affects, then dismantle them all at once. The server checks the
whole list and applies it in one transaction, or nothing if one card can't
go (new endpoint `/api/dismantle/batch`, migration `20261105120000_dismantle_batch.sql`).
On phones the list is a drawer along the bottom.

Sprouting Goblin (checked after a report): kicked, it finds "a land card with
a basic land type", so World Shaper's two-type lands (Canyon Slough, Cinder
Glade, Sheltered Thicket and the rest) are legal picks; lands without a basic
land type are not offered. Its test now checks both.

### Edge of Eternities group E13: Counter Intelligence's artifacts

Cloud Key, Gavel of the Righteous, Solar Array, Lux Artillery and The
Mycosynth Gardens. New: choosing a card type as a permanent enters, equipment
that equips by removing a counter, sunburst granted to other spells, and a
land that becomes a copy of an artifact. Counter Intelligence 97/100 (Moxite
Refinery, Long-Range Sensor and Chrome Host Seedshark left), World Shaper
84/100.

### Edge of Eternities group E12: land creatures

The Gitrog Monster, Multani, Centaur Vinecrasher, World Breaker and Augur of
Autumn. New: "put into a graveyard from anywhere" triggers, returning lands
as a cost, coven, and the computer keeping its Gitrog by sacrificing spare
lands. Counter Intelligence 92/100, World Shaper 84/100.

### Store: Edge of Eternities precons, and foil Secret Lairs

The Store's Edge of Eternities tab sells Counter Intelligence and World
Shaper (2,000 Aether Shards each, saved as a deck), and every Secret Lair
card is now sold foil: the Final Fantasy drops and singles, and the Commander
Reinforcements drops in galaxy foil only (docs/economy.md). The free starter
stays one of the four Final Fantasy precons.

### Edge of Eternities group E11: Phyrexian mana of every color

Tezzeret's Gambit, Phyrexian Metamorph and Tekuthal, Inquiry Dominus. New:
Phyrexian mana in every color (2 life when the mana isn't there), copying
artifacts as well as creatures, "proliferate twice instead", and "remove N
counters from among" costs. Counter Intelligence 92/100, World Shaper
79/100.

### Edge of Eternities group E10: any number of permanents, and X

Depthshaker Titan, Ripples of Potential and Gaze of Granite. New: choosing
any number of permanents as an ability resolves, then acting on them, and
"mana value X or less". Counter Intelligence 89/100, World Shaper 79/100.

### Edge of Eternities group E9: artifact creatures, counters and crimes

Five Counter Intelligence cards: Cyberdrive Awakener, Alibou, Threefold
Thunderhulk, Deepglow Skate and Patrolling Peacemaker. New: crimes, counter
doubling, and "becomes a creature until end of turn"; an animated permanent
that changes zones is no longer a creature. Counter Intelligence 87/100,
World Shaper 78/100.

### Edge of Eternities group E8: lands, graveyards and removal

Seven cards: Oracle of Mul Daya, Escape to the Wilds, Planetary
Annihilation, Soul-Guide Lantern, Eumidian Hatchery, Rakdos Charm and Fabled
Passage. Counter Intelligence 82/100, World Shaper 78/100.

### Edge of Eternities packs, and its Secret Lair in the Store

The booster page has a set choice: Edge of Eternities Play and Collector
Boosters, with Wizards' exact odds (docs/packs.md), the user's pack photos
(their white background made transparent) and the set's showcase art behind
the page. The server opens them (`set: 'eoe'`); the binder's Edge of
Eternities tab is open. Final Fantasy packs are unchanged (a test compares
them). The Store's Edge of Eternities tab sells the two Commander
Reinforcements Secret Lair drops (docs/economy.md), non-foil and galaxy foil.

### Edge of Eternities card data, for its packs

`booster-data.ts` now also saves the Edge of Eternities printings (EOE, EOS
Stellar Sights, EOC, TEOE, AEOE: 837 more, 2,100 in all), and
`import-sets.ts eoe` writes `eoe-set.json`, the main set's 261 cards no other
file defines (`notBuilt` but for 3). Each set import defers only to sets
imported before it, so rerunning the Final Fantasy import never drops a
reprint. The pack odds come next, from Wizards' article (magic.wizards.com
must be allowed in the cloud session's network settings).

### Final Fantasy showcase art behind the packs

The Shop's booster page and pack opening show the Final Fantasy showcase
art behind everything, blurred and darkened. The Edge of Eternities pack and
showcase images are in `public/packs/` too, for its packs page next.

### Edge of Eternities group E7: sunburst and mana from counters

Five Counter Intelligence artifacts: Pentad Prism, Etched Oracle,
Crystalline Crawler, Astral Cornucopia and Empowered Autogenerator. New:
sunburst, and mana abilities that remove a counter instead of tapping (they
work while tapped or summoning sick, and automatic payment uses them).
Playing the two Edge of Eternities decks against each other found the
computer answering Thirst for Knowledge's discard illegally; it now discards
an artifact card if it has one, otherwise two cards. Counter Intelligence 81/100, World Shaper 72/100.

### Edge of Eternities group E6: artifacts and cost reduction

Eight Counter Intelligence cards: Etherium Sculptor, Enthusiastic
Mechanaut, Thought Monitor, Universal Surveillance, Jhoira, Kappa Cannoneer,
Emry and Thirst for Knowledge. New: the "two cards, or one artifact card"
discard and a graveyard cast that doesn't exile the card. Counter
Intelligence 76/100, World Shaper 72/100.

### Edge of Eternities group E5: sacrifice payoffs and lands from the graveyard

Eight World Shaper cards: Juri, Mayhem Devil, Korvold, Mazirek, Szarel,
Groundskeeper, Aftermath Analyst and Satyr Wayfinder, all from existing
engine pieces. Counter Intelligence 68/100, World Shaper 72/100.

### Life-counter hub, and audio research

- The center hub is smaller and laid out like a life-counter app (such as
  Lotus): one colored panel per seat, meeting at a gold diamond in the
  middle, the active player outlined in gold. In Commander, clicking a panel
  turns the square into a map of the table: each other seat shows the
  commander damage its commander(s) dealt to that player (red from 15); click
  the player's own panel or Back to return. The stack sits just below the
  square.
- Sound: a first sound system (synthesized effects, a download script) was
  built and then removed at the user's request; the user is choosing the
  sounds instead. [audio.md](audio.md) lists the files the game needs.

## 2026-11-04

### Gameplay board: center hub, opponents' hands, flights from the hand

- **Center hub.** Life totals now sit in a square in the middle of the table,
  each player where they sit (top row, bottom row), with the stack between
  them (`CenterHub` in `components/LifeTotals.tsx`). A tile shows life,
  poison and the most commander damage from any one commander (⚔, red from
  15). In Commander, clicking a tile shows that player's commander damage
  from each commander in the hub itself, with a Back button; the full-screen
  pop-up is gone. In four-player games the hub sits where the four seats
  meet; in two- and three-player games it sits on the midline at the right.
- **Opponents' hands** show as a fan of card backs with the count, in every
  layout (four-player games hid them before). A card revealed from hand shows
  its face to everyone while it stays there: the engine marks
  `revealedInHand` when a `CardRevealed` event leaves a card in a hand,
  clears it when the card moves, and `PlayerView.revealedHand` lists them;
  `redact.ts` passes the card (aliased) to every player
  (`hidden-info.test.ts`).
- **Flights.** The stack used to sit in the midline's top-right corner, so
  spells flew to and from that corner; now they fly from the hand (yours, or
  the opponent's fan) to the stack in the center, then onto the board. A
  zone that isn't on screen no longer sends cards from the window's corner.
- **Board preview** for development: `npm run dev`, then
  `/preview.html?players=4&turns=8&seed=3` shows a Commander game the AI has
  played for every seat, with no sign-in (`src/preview.tsx`).

### Edge of Eternities group E4: counters and proliferate

Fourteen Counter Intelligence cards: the proliferate cards (Kilo, Surge
Conductor, Thrummingbird, Experimental Augury) and the counter artifacts (Lux
Cannon, Titan Forge, Coretapper, Golem Foundry, Steel Overseer, Insight
Engine, Mindless Automaton, Hangarback Walker, Darksteel Reactor). Counter
Intelligence 68/100, World Shaper 64/100.

### Menu art from all of Magic

The home tiles, the page headings (Play, Collection, Decks, Craft, Shop) and
the sign-in page now use art from cards anywhere in Magic, chosen for what
they show (user, 2026-11-04): Single Combat (play the computer), Friendly
Rivalry (play friends), Cogwork Librarian (draft), Booster Tutor (packs),
Hoarding Dragon (collection), The Deck of Many Things (decks), Kenku Artificer
(craft), Black Market Connections (Store), Teach by Example (learning).
`node packages/cards/scripts/ui-art.ts` looks each one up on Scryfall once
and saves its art crop and artist in `packages/cards/data/ui-art.json`
(`UI_ART`); the images load from Scryfall's image servers, and hovering one
names the card and artist. To change a picture, change its card in the
script and run it again. Final Fantasy art stays where it shows a Final
Fantasy deck (the Starter Kits, the precon commanders). Home also gets Craft
and Store tiles.

### Edge of Eternities group E3: removal, board wipes and lands

26 cards across both decks: spot removal (Infernal Grasp, Putrefy, Beast
Within, Swan Song), sweepers (Fumigate, Organic Extinction, Blasphemous Act,
Chain Reaction), returns from the graveyard (Splendid Reclamation, Wake the
Past), Skyshroud Claim, and fifteen lands (the Bridges, filter lands,
fetch-style lands, the Courtyards, Bojuka Bog, Buried Ruin, Karn's Bastion).
Counter Intelligence 55/100, World Shaper 64/100.

### Rewards in the browser; games against the computer on the server

"Vs. computer" Commander and 60-card games now run on the game server as a
table with your seat and bot seats (`hostBotGame`), so they earn match
rewards and count for quests; bots play the precons or the Starter Kits as
before, and "Show tips" still works. A random opponent or a chosen seed is a
local practice game (no rewards), as are the lesson and Starter Kit practice.
After a game the server's `rewards` message shows on the game-over screen
("You earned"), Home lists the quests with their progress and the one-time
rewards not yet earned, and finishing the lesson shows its reward. Tests:
`client/test/server-bot-game.test.ts`.

### Hold priority only when you can act

Rule 117.3c gives you priority back after you cast a spell or activate an
ability; holding it only matters if you can still cast or activate something
at instant speed and pay for it (rule 117.1a): an instant, a flash spell (or
one an effect lets you cast any time), or an activated ability that isn't
sorcery-speed. Mana abilities and land plays don't count (rule 605.3a: mana
abilities don't use the stack). The "Hold priority" button is now available
only then (`GameSession.canHoldPriority`), and with the setting on, the board
still passes for you when you have nothing you could use. The same rule holds
in every format, local or online. Test: `client/test/hold-priority.test.ts`.

### Fix: "Waiting for the server…" while paying by hand online

In online games (Commander and 60-card tables, draft games), paying for a
spell by tapping lands one at a time sent each tap to the server alone. The
check that casts the spell once the cost is covered ran before the server
answered, so it never passed and the spell was never cast; tapping again
before the answer said "Waiting for the server…". Now the taps happen on the
board at once (held in `OnlineSession`) and go to the server together with
the spell as one batch, the way automatic tapping already worked; if you stop
paying, the taps are sent on their own. Test: `client/test/online-paying.test.ts`.

### Rewards: match rewards, quests, first win, tutorial (server)

Built on the server and raised (user: friends need many cards): 75 for a game
against the computer (+50 for a win), 150 with friends (+100), daily quests
of 300 (play 3, win 1), weekly quests of 1,500 and 2,000 (play 15, win 7),
500 for the first win and for the lesson, 100 a day for signing in. Paid only
for games the server ran (tables and draft events), once per player per game.
See docs/economy.md (E2, E3). The browser summary and vs-computer games on
the server come next.

### Fix: "The deck uses cards you do not own." with a large collection

Supabase answers at most 1,000 rows per request, and the server read the
collection in one request, so a collection of more than 1,000 printing and
finish rows (four precons plus packs) came back cut short: Commander decks
were refused as using cards the player didn't own, and the Collection, Decks
and Craft tabs missed cards. `SupabaseAccounts.collection` now reads it page
by page (test in `server/test/accounts.test.ts`).

### Edge of Eternities group E2: lands sacrificed, and landfall

Eleven World Shaper cards (Hammer of Purphoros, Uurg, Sprouting Goblin, Baloth
Prime, Harrow, Roiling Regrowth, Springbloom Druid, Scouring Swarm, Rampaging
Baloths, Omnath, Titania) and their five tokens. World Shaper is at 49/100.
See docs/commander.md.

### Edge of Eternities group E1: station and the Spacecraft

Both commanders and the other two Spacecraft are built (Inspirit, Uthros
Research Craft, Hearthhull, Exploration Broodship): the Station ability, "N+"
abilities gated on charge counters (`stationLevel`), the creature threshold,
an extra land drop this turn, and casting from the graveyard by sacrificing a
land. Counter Intelligence is at 44/100 and World Shaper at 38/100. See
docs/commander.md.

### Edge of Eternities precons imported

The two Edge of Eternities Commander precons are imported from MTGJSON
(`node packages/cards/scripts/import-precons.ts eoc`): 143 new cards in
`eoc.json` (54 of 176 distinct cards play already; the rest are `notBuilt`)
and the decklists in `eoc-precons.json` (`EOC_PRECONS`). `npm run scryfall`
now also caches precon printings no card definition uses (reprints, the
EOE basic lands) in `precon-printings.json`. The importer leaves out card
types the engine doesn't have (Kindred) and lists them as needed. Legendary
Spacecraft can be commanders (rule 903.3). Roadmap in docs/commander.md.

In a cloud session, Node's built-in fetch needs `NODE_USE_ENV_PROXY=1` to go
through the session's proxy (for the import and Scryfall scripts).

### Craft tab: dismantling and crafting with fragments

Built from the user's spec (decisions: craft the regular non-foil printing of
FINAL FANTASY set and precon cards, nonbasic lands included; the last copy is
by card name; a foil dismantles for one more fragment; a saved deck's card
only warns; CSS gems for now). See docs/economy.md, "Crafting". Files:
`cards/src/crafting.ts` (which printings, by rarity), `server/src/economy.ts`
(`crafting`), `server/src/crafting.ts` (routes), `server/src/accounts.ts`
(`fragments`, `dismantle`, `craft` for Supabase and the in-memory store), the
migration `20261104180000_crafting.sql`, and `client/src/craft/` (the tab).
Tests: `server/test/crafting.test.ts` (every rarity, foils, ownership, last
copy, wrong fragments, unknown cards, repeated requests, restarts) and
`client/test/craft.test.ts`.

### Fix: "That deck could not be read." when saving an edited deck

Editing a saved deck copied the whole saved record, `updatedAt` included, and
the server's strict deck check rejects unknown fields. The client now sends
only the deck's own fields (`deckPayload` in `client/src/packs/collection.ts`).

### Recorded simplifications fixed; untested card parts tested

Every simplification recorded in docs/sealed.md and docs/card-audit.md was
reviewed. Fixed, each with a test (`bots/test/simplification-fixes.test.ts`,
`bots/test/partner.test.ts` and the card groups in `fin-set-cards.test.ts`):

- New engine pieces: activated abilities with {X} (`ActivateAbility.x`,
  `xMin`, `cantBeCopied`) and "discard X cards" costs (`cost.discardX`); copies
  of spells and abilities may get new targets (pending `chooseCopyTargets`,
  answered with `ChooseTargets`); choosing how many {B} to pay with life
  (`CastSpell.lifeForB`, for {B/P} and K'rrik); Muldrotha's type choice
  (`CastSpell.permanentType`); `chooseOpponent` with a `purpose` (Memories
  Returning, Shinryu); `chooseDefender` for a creature already put onto the
  battlefield attacking (Winota); "cast it now" permissions (`immediate`) that
  end when the player does anything else; DivideDamage `amongTargets` (Fury).
- Partner: `partner`/`partnerWith` on cards, `canPartner`, two commanders in
  `createGame` (`PlayerSetup.partner`), `validateCommander` with both colors,
  saved decks with a `partner` printing (server check, accounts, migration
  `20261104120000_deck_partner.sql`), and a Partner slot in the deck builder.
- Card fixes: Fury, Armory Automaton, Explorer's Scope, Ether (a mana
  ability), Summon: G.F. Cerberus, Gogo, Gix, K'rrik, Muldrotha, Memories
  Returning, Zenos/Shinryu, Winota, Quistis, Buster Sword, Vaan, Jodah,
  Mizzix's Mastery, Ultima (triggers kept for cleanup), blight, Quina, Phantom
  Train, Ragavan, Clive/Ifrit, Emet-Selch, Tymna, Weapons Vendor, Prishe's
  Wanderings, Town Greeter, Rhystic Study.
- Kept, with the reason in docs/card-audit.md: Phoenix's chapter III (too many
  target combinations), Mizzix's copy, Omega's three slots, Kinnan, Vial
  Smasher, Shinryu's win.

Card parts that had no test now do (`bots/test/untested-parts.test.ts`): Syr
Konrad leaving the graveyard, Bruse Tarl attacking, Golbez (surveil; four and
eight artifacts), Kinnan's {5}{G}{U}, Garnet's lifelink, Carpet of Flowers in
the second main phase, Strixhaven Stadium losing a point counter, poison by
proliferate, Kefka's entry, Najeela's extra combat, Sephiroth (both faces),
Summon: Alexander III, Cecil's back face, Esper Maduin II and III, Sin
attacking, Emet-Selch's loot, Bolas's Citadel, and the bot's castFree and
removeLore choices.

### Play page: Starter Kits for new players; online is draft, Commander or your 60-card decks

User rule (2026-11-04): the Starter Kits are only for new players trying the
game, and online play is a booster draft, Commander, or your own 60-card
decks. Vs. computer now offers "60-card decks" (your own constructed decks
against Starter Kit bots) and Commander, with a "New to Magic?" box for the
lesson and a Starter Kit practice game. Online tables take a `format`
(`commander` or `constructed`): 60-card tables check that you own the cards
and that the deck is legal (60+ cards, at most four of each), use 20 life
(`CONSTRUCTED_DUEL` for two seats, `FREE_FOR_ALL` for more), and their bots
play the Starter Kits. The Starter Kit duel by room code is gone from the
menu (OnlineMenu removed). The Online tab has more space between its choices.


### Card audit across every card

`packages/cards/scripts/card-audit.ts` checks all 704 built cards against
their Oracle text (too many or missing targets, optional targets first,
"you may" without an optional part) and groups every card by the engine
features it uses (`docs/card-audit-generated.md`); `docs/card-audit.md` has
the verdict for each flag. Fixed: Star of Extinction now destroys its target
land; Sword of Truth and Justice and Sidequest: Play Blitzball choose their
creature as they resolve (`ChoosePermanent` `counter` and `attachSource`).


### Target sequencing scan of the Final Fantasy cards

A scripted pass over every built fin, fic and fca card compared each
ability's targets with its Oracle text (how many times it says "target",
optional targets before required ones, and abilities with two or more
targets side by side with the printed order). Findings and fixes:

- Stolen Uniform asked for the Equipment before the creature; the card says
  "Choose target creature you control and target Equipment". Now creature
  first (AttachEquipmentTo `toTarget` points at it).
- Ambrosia Whiteheart ("you may return another permanent you control"),
  Zell Dincht ("return a land you control") and Zenos ("choose a creature an
  opponent controls") don't target: they now choose as the ability resolves
  (`ChoosePermanent` with `choiceThen` bounce or link).
- The browser's targeting prompt now says what each target is for
  ("choose target Equipment you control (1 of 2)"), from the new engine
  helper `targetSlotEffects`, so clicks go to the intended slot.

Everything else matched the printed order (Barret and Raubahn print the
optional Equipment target first; the prompt's "No target" button skips it).


### Every Final Fantasy set card built; Unexpected Request fixed

The last four set cards (all 320 now): Kuja and Trance Kuja (Wizard damage
doubled; the Wizard token is tfin 35, already used by Lindblum), Gogo
(copies an ability on the stack, X from 1 to 4), K'rrik (the engine now
parses {B/P}, and life can pay for {B}), and Gix (the creature's controller
decides whether to pay life and draw).

Unexpected Request had the Equipment as a first target, so in the browser
the first click (on the creature) went to the wrong slot. It now targets
only the creature; "you may attach an Equipment you control" is a choice as
it resolves (`MayAttachEquipmentToPreviousTarget`), and the Equipment comes
off at the beginning of the next end step (`unattachAtEndStep`).

## 2026-11-03

### Set cards, group 59: The Masamune, Ultima, Origin of Oblivion, Inalla

Three more set cards (316 of 320). Static abilities can depend on the
creature attacking and can make it "must be blocked"; dying-creature
triggers can trigger again (emblems too, which queued triggers now mark);
blight counters turn a land's mana into {C}; eminence triggers work from the
command zone; and costs can tap N untapped matching permanents.

### Set cards, group 58: Rydia, Ancient Adamantoise, Zenos

Three more set cards (313 of 320). Rydia returns a Saga paying X equal to
its mana value; Ancient Adamantoise takes the damage dealt to you and your
other permanents and never heals; Zenos remembers the creature he chose,
weakens every other creature, and becomes Shinryu when it leaves, winning
you the game if its controller loses. The "not built yet" test now uses
Gogo.

### Terra reviewed; Saga chapter fixes

A full pass over Terra, Magical Adept // Esper Terra against its Oracle text
found and fixed three engine problems that affect every Saga:

- A Saga token got its entry lore counter before it existed as far as
  triggers were concerned, so it skipped chapter I. The counter now comes
  after the token is created.
- Lore counters added at once (Esper Terra's "up to three") triggered an
  ability printed "II, III" only once. Each chapter passed now triggers
  (rule 714.2b).
- "Sacrifice it at the beginning of your next end step" now waits for your
  end step (`sacrificeAtEndStepOf`), not just the next one.

Esper Terra's "up to three lore counters" is now a choice made one counter
at a time (`counterUpTo`); the AI takes all three. New tests walk every face
and chapter of Terra.

### Set cards, group 57: Y'shtola Rhul, Mizzix's Mastery, Terra

Three more set cards (310 of 320). Y'shtola adds an extra end step after the
turn's first one; Mizzix's Mastery (and its overload) exiles instants and
sorceries from your graveyard to cast free; Terra is a transforming card
whose Saga back face copies your nonlegendary enchantments. Fix: "milled
this way" now works when returning a milled card to hand.

### Set cards, group 56: Muldrotha, Vaan, Firion

Three more set cards (307 of 320). Muldrotha casts one permanent spell of
each type (and plays one land) from your graveyard each turn; Vaan offers
"cast the exiled card or take a Treasure"; Firion's token copies of your
Equipment equip for {2} less and are sacrificed at the next upkeep.

### Set cards, group 55: Jodah, Emet-Selch, Memories Returning

Three more set cards (304 of 320). Jodah's cascade-like trigger exiles until
a cheaper legendary nonland card (cast free, ignoring timing) and puts the
rest on the bottom; Hades plays lands and casts spells from the graveyard on
your turn and exiles your cards instead of letting them reach your
graveyard; Memories Returning alternates picks between you and an opponent.

### Set cards, group 54: Summon: Brynhildr, Triple Triad, Sin

Three more set cards (301 of 320). Brynhildr's exiled card is playable only
on turns the Saga gets a lore counter, and its next creature spell gains
haste; Triple Triad exiles every player's top card each upkeep; Sin makes
tapped token copies of random permanent cards from your graveyard. The
"not built yet" test now uses Rydia.

### Set cards, group 53: Ultima, The Lunar Whale, Balamb Garden, Clive's Hideaway, Zanarkand

Five more set cards (298 of 320); every land in the set is now built, so the
"not built yet" test uses a stand-in unbuilt land. New: ending the turn
(Ultima), playing the library's top card after attacking (The Lunar Whale),
and a land that transforms into a Vehicle (Balamb Garden).

### Set cards, group 52: Ragavan, Bolas's Citadel, Yuriko

Three more set cards (293 of 320). New: dash (haste, back to hand at the
next end step), Bolas's Citadel paying life for spells from the top of the
library (legal actions skip them when the life isn't there), commander
ninjutsu from the command zone, and Yuriko's reveal that costs opponents
life.

### Set cards, group 51: Cargo Ship, Urza, Kinnan

Three more set cards with mana abilities (290 of 320) and the Construct token
(tbig 3). Players have an optional artifact-only mana pool (`artifactMana`,
also in the view and shown in the mana pool), Urza taps another artifact for
{U} through the same path as Relic of Legends (`tapOtherManaTypes`), and
Kinnan adds one more mana when you tap a nonland permanent for mana.

### Set cards, group 50: Yawgmoth, Fynn, Strixhaven Stadium

Three more set cards (287 of 320) and three counter kinds: -1/-1 counters
(they lower power and toughness and annihilate with +1/+1 counters), poison
counters on players (ten loses; the life totals show a poison count; the
public view carries `poison`), and point counters. Proliferate now adds
-1/-1 counters to opponents' permanents and poison to opponents who have it.

### Set cards, group 49: Carpet of Flowers, Ardyn, Balthier and Fran

Three more set cards (284 of 320). Triggers can share a once-each-turn mark
(`onceKey`), amounts can count what the previous target player controls,
Ardyn makes 5/5 black Demon copies of exiled creature cards, and Vehicles
remember which creatures crewed them this turn.

### Set cards, group 48: Garnet, Buster Sword, Chocobo Kick, Serah Farron

Four more set cards (281 of 320). Cast permissions can now cover a card in
hand (`fromHand`), kicker can return a permanent instead of sacrificing it,
effects can double when kicked, and players track legendary creature spells
cast each turn for Serah's discount.

### Set cards, group 47: Omega, Cecil, Isshin, Quistis Trepe, Esper Origins

Five more set cards (277 of 320). New: a "whenever this deals damage"
trigger, a half-starting-life condition, Isshin's doubled attack triggers,
casting a card from any graveyard with any type of mana (exiled after), a
sorcery that becomes a transformed Saga on the battlefield, and revealing
the top card into your hand if it matches a filter.

### Set cards, group 46: Venat, Crystal Fragments, Ultimecia, Sephiroth

Four more transforming set cards (272 of 320). New engine pieces: emblems
(a delayed trigger with `emblem: true` never ends), counting how many times
an ability resolved this turn, effects that last until your next turn
(`untilNextTurnOf`), preventing damage to your creatures for a turn, and
trigger costs that exile graveyard cards.

### Set cards, group 45: Kefka, Clive, Joshua, Najeela

Four more set cards, three of them transforming into Sagas or a new face
(268 of 320), and the Warrior token (tfrc 5). New: devotion to red,
"card types among cards discarded this way", life lost in the triggering
event, returning cards up to a total mana value, Warrior tokens entering
attacking, and "activate only during combat". The AI now picks valid sets
for one-per-type and total mana value choices.

### Set cards, group 44: Ignis, Jenova, The Wandering Minstrel, Winota, Atraxa

Five more set cards (264 of 320) and the Elemental token (tfin 21). Fix:
trigger filters on subtypes now use the last-known definition of a creature
that left the battlefield (they used its card in the graveyard). New:
look-at-the-top choices that enter tapped or attacking, one card per type,
`AddSubtypes`, `ifPreviousTargetIs`, `duringYourTurn`, and lands entering
untapped.

### Set cards, group 43: Sazh, Cid, Golbez, PuPu UFO, The Regalia

Five more set cards (259 of 320). Deck checks allow any number of a card
with `anyNumberInDeck` (Cid). Also new: AddCounters `thenDouble`, SetBasePT
from an amount, RevealUntil onto the battlefield tapped, and
`previousTargetPower` for a card in a graveyard or hand (its printed power).

### Set cards, group 42: Teferi, Varragoth, Bruse Tarl, Ishai, Vial Smasher

Five more set cards (254 of 320). Casting timing now goes through
`castsAtInstantSpeed` (stack.ts), which applies Teferi's two statics. New:
boast-style activation (`ifAttackedThisTurn`, tracked by `attackedTurn`, a
public field), `SearchLibraryToTop`, and the `RandomOpponent` target.

### Set cards, group 41: Syr Konrad, Rhystic Study, Kraum, Thrasios, Smuggler's Copter

Five more set cards (249 of 320). New engine pieces: a `PutIntoGraveyard`
trigger for cards put into a graveyard from anywhere but the battlefield, a
`Blocks` trigger, `DrawUnlessPays` (reuses the pay-or-not choice from
Syncopate, with `drawFor` on the choice) and `RevealTopLandOrDraw`.
Rhystic Study's draw isn't optional, and Partner isn't supported yet.

### Set cards, group 40: Giott, Nyxbloom Ancient, Noctis, Raubahn

- 244 of 320. Engine: castFromGraveyard `unlimited`, `payLife` and
  `finality` (Noctis), `wardLifeEqualsPower` (Raubahn), `tripleMana`
  (Nyxbloom Ancient).

### Set cards, group 39: the Town lands with Adventures

- Ishgard, Jidoor, Lindblum and Midgar (240 of 320): cast the Adventure,
  then play the land from exile later (or just play the land). Engine: the
  validator allows Adventures on lands, and Mill `halfLibrary`.

### Set cards, group 38: Lightning, Kain, Zodiark, Quina, Purphoros

- 236 of 320, with the Frog token (tfin 18). Engine: `Stagger`
  (`staggeredBy` on the player, public), giving control to the damaged
  player, sacrificing half your matching creatures, Quina's extra Frog,
  and Purphoros's devotion check.

### Set cards, group 37: Zell Dincht, Traxos, Tymna the Weaver, Torgal

- 231 of 320. Engine: the `OpponentsDealtCombatDamageThisTurn` count and
  `SubjectEntersWithCounters` (the triggering creature spell enters with
  extra +1/+1 counters).

### Set cards, group 36: Adeline, Absolute Virtue, Aettir and Priwen, Blitzball

- 227 of 320. Engine: `powerFromCount`, CreateToken `attackingEachOpponent`,
  `controllerProtectedFromOpponents` (damage and targeting), static
  `basePTFromLife`, and `ifOpponentHitByLegendary` on activated abilities
  (combat damage history now records legendary sources and their controller).

### Set cards, group 35: Venser, Brainstorm, Laboratory Maniac, Elixir, X-ATM092

- 223 of 320. Engine: "target spell or permanent" (`spellOrPermanent`;
  a spell returned to hand leaves the stack), `PutFromHandOnTop` (the board
  says the first card clicked goes on top), win instead of drawing from an
  empty library (`winOnEmptyDraw`), `ShuffleGraveyardIntoLibrary`, and
  "can't be blocked except by N or more creatures" (`minBlockers`).

### Set cards, group 34: Cryptic Command, Genji Glove, Godo, Matoya, Ranger-Captain

- 218 of 320. Engine: `ScryOrSurveil` trigger (a `ScryOrSurveilDone`
  event when a whole scry or surveil finishes), "can't cast noncreature
  spells this turn" (left out of the legal actions too), and
  `onlyFirstCombat` on any effect.

### Set cards, group 33: Random Encounter and Reno and Rude

- 213 of 320. Engine: `ShuffleLibrary`; cards remember what milled them
  (`milledBy`, for "milled this way"); creatures returned until the next
  end step go back to hand then (`returnToHandAtEndStep`, with haste); a
  damaged player's top card exiled with permission to play it granted only
  if you sacrificed (`AllowPlayExiledThisWay`), with any type of mana.

### Set cards, group 32: Zidane, Tantalus Thief and Stolen Uniform

- 211 of 320. Engine: the `OpponentGainsControlFromYou` trigger
  ("whenever an opponent gains control of a permanent from you"), with the
  previous controller on `ControlChanged` events.

### Set cards, group 31: Swallowed by Leviathan, The Final Days, Unexpected Request

- 209 of 320, with the Horror token (tfin 13). Engine: gain control until
  end of turn (`controlUntilEndOfTurn`, given back at cleanup) and
  Equipment attached until then (`unattachAtEndOfTurn`); both public.

### Set cards, group 30: Clash of the Eikons, Phantom Train, Syncopate

- 206 of 320. Engine: Fight with `damageSource: 'PreviousTarget'` ("target
  creature you control fights"), `RemoveCounters` (lore counters off a Saga
  don't trigger chapters), and `CounterUnlessPays` (a `payToAvoidCounter`
  choice for the spell's controller, who can tap mana while deciding; the
  board offers "Pay {X}" with automatic taps; bots pay when they can).
  Phantom Train's missing Trample keyword fixed in the import data.

### Set cards, group 29: Galuf's Final Act and Self-Destruct

- 203 of 320. Engine: GrantTrigger also grants "when this creature dies"
  (it triggers as the creature dies, using its last known power), DealDamage
  `damageItself`, and an effect whose damage comes from the previous
  target no longer replaces that target with its own.

### Set cards, group 28: Crossroads Village and Delivery Moogle

- 201 of 320. Engine: "as this enters, choose a color" (`chooseColor`
  pending and `ChooseColor` action, asked like the legend rule; the land
  then taps for that color only; bots pick the color their cards need;
  the board shows five color buttons), and searches that also look in your
  graveyard (`alsoGraveyard`).
- AI drafters settle into their two colors by about pick 10 (they spread
  too wide as more of the set became playable).

### Set cards, group 27: Town Greeter, Reach the Horizon, Ride the Shoopuf

- 199 of 320. Engine: LookAtTopPutMatching `restToGraveyard`,
  `ifChoseSubtype`, searches with `differentNames`, and `BecomeCreature`
  (a permanent that stays a creature: `animated`, public).

### Set cards, group 26: landfall, enters and attack triggers

- Ambrosia Whiteheart, Gladiolus Amicitia, Cloud of Darkness, Coral Sword,
  Qutrub Forayer, Rufus Shinra (Darkstar token) and Rinoa Heartilly
  (Angelo token): 196 of 320. Engine: `damagedThisTurn` filter (tracked
  as `damagedTurn`, public), `groupSameOwner` targets ("from a single
  graveyard"), `ifYouControlNone` trigger condition.

### Ordering triggers and holding priority

- Players order their simultaneous triggers (rule 603.3b): the board asks
  you to click them in resolve order ("Keep this order" for the default);
  bots keep the order found, and identical triggers aren't asked about.
  "Hold priority" (button by Pass, and a setting) keeps priority after you
  cast so you can add more before anyone responds. See docs/decisions.md.
  Tests: `bots/test/trigger-order.test.ts`.

### Set cards, group 25: Summon: Fenrir and Summon: Leviathan

- 189 of 320. Engine: `NextCreatureEntersWithCounters` (the Yuna, Grand
  Summoner rule as an effect) and the `ifYouControlGreatestPower` condition.

### Set cards, group 24: copying spells

- Ether and Summon: G.F. Cerberus (187 of 320). Engine: `CopySpell`
  (copies of the triggering spell with the same targets, modes and X),
  spell copies that vanish when they leave the stack, a `SpellCopied`
  event, and "when you next cast" delayed triggers (`next`). See
  docs/decisions.md for the simplifications.

### Set cards, group 23: Summon: Bahamut and Summon: Primal Odin

- 185 of 320. Engine: `LoseGame` ("that player loses the game") and the
  count `TotalManaValueOfYourOtherPermanents` (Mega Flare).

### New accounts start with 5,000 Aether Shards

- Welcome grant 4,000 plus the 1,000 welcome bonus (`economy.ts`), for
  new accounts only (user's choice); existing accounts keep their balance.
  The amount is passed to the database's `ensure_profile`, so no migration.

### Set cards, group 22: the last two Sidequests

- Sidequest: Catch a Fish // Cooking Campsite (with the Food token, tfin
  22) and Sidequest: Play Blitzball // World Champion, Celestial Weapon
  (183 of 320). Engine: LookAtTopPutMatching `restStayOnTop`, an
  `EndCombat` trigger, and combat damage dealt to each player this turn
  (`combatDamageThisTurn`, public: copied in redaction). Land back faces
  keep the front's mana value (rule 712.8e), so the validator allows it.

### Set cards, group 21: Auras that keep a permanent tapped

- Sleep Magic and Stuck in Summoner's Sanctum (181 of 320). Engine:
  static rules "doesn't untap during its controller's untap step" and
  "its activated abilities can't be activated" (mana abilities included,
  and left out of the legal actions), and a `DealtDamage` trigger
  ("when enchanted creature is dealt damage").

### Set cards, group 20: Sidequests and Stroke of Midnight

- Sidequest: Card Collection, Raise a Chocobo, Hunt the Mark, and Stroke
  of Midnight (179 of 320), built from the faces data the user fetched.
  The Human token (ttdc 5) added. Engine: creature deaths this turn by
  controller (`creatureDeathsByController`, copied in redaction: public
  information), counts `CardsInYourGraveyard` and
  `OpponentCreaturesDiedThisTurn`.

### Card data: double-faced cards' faces and pending tokens

- `npm run scryfall` now saves each face of a double-faced card (type line,
  text, mana cost, power/toughness, colors: `faces` in scryfall.json), and
  the printings of tokens that unbuilt cards make (`data/pending-tokens.json`).
  `npm run scryfall -- --faces` fetches only the double-faced cards saved
  before faces were kept. Offline, it warns and still checks tokens.
- **To run on your computer** (cloud sessions can't reach api.scryfall.com):
  `npm run scryfall -- --faces`, then commit `packages/cards/data/scryfall.json`
  and `packages/cards/data/pending-tokens.json`. That unblocks the
  Sidequests and Stroke of Midnight.

### Set cards, group 19, and what's waiting on card data

- Danitha Capashen, Paragon; Prishe's Wanderings; Weapons Vendor (175 of 320).
- Waiting on data: the five Sidequests need their back faces (power,
  toughness, types), and Stroke of Midnight its Human token printing. Neither
  is in the cached Scryfall data, and api.scryfall.com can't be reached from
  cloud sessions; fetch them on a computer that can.

### Set cards, group 18: Summon Saga creatures

- Summon: Knights of Round, Primal Garuda, Shiva, Anima, Esper Ramuh and
  Titan (172 of 320). Engine: the indestructible counter (a keyword
  counter, like flying). Tests play each Saga through its chapters.

### Set cards, group 17: Chocobo Birds

- Gysahl Greens, Call the Mountain Chocobo, Choco-Comet, Chocobo Racetrack
  and Summon: Fat Chocobo (166 of 320), with the green 2/2 Bird token
  (tfin 17, `chocobo-bird-token`; its Scryfall entry taken from the
  imported booster data, so no API call).

### Set cards, group 16: Tiered spells

- Ice Magic, Fire Magic, Thunder Magic, Restoration Magic, Tifa's Limit
  Break and Vincent's Limit Break (161 of 320 set cards built). Engine:
  ModifyPT `multiplyPT` (double/triple power and toughness), the
  `ShuffleIntoLibrary` effect, and the `returnToBattlefieldTappedIfDies`
  flag. Tests in `bots/test/fin-set-cards.test.ts`.
- AI drafters commit harder to their two colors once settled, and among
  cards that can't be played yet they take ones in their colors.

### Draft tournament, entry and prizes, loading screens, Discord pictures

- Draft events: four seats, semifinals then the final and the match for
  3rd; the bracket screen shows who moved up while a match waits for the
  other. Entry 600 Aether Shards (paid at the start, all or nobody);
  prizes 1,000/800/600/400 paid once at the end (`AccountService.applyShards`,
  ledger kinds `event_entry` and `event_prize`, already allowed by the
  database: no migration).
- Loading screens with a precheck (known cards, a readable game, card
  images) before Commander table and draft games, and while a draft starts.
- Players' Discord profile pictures in lobbies, the bracket and on the board.
- Checked in a browser: hosting with three bots charged 600, the draft,
  deckbuilding and the first semifinal game opened on the board.

### Draft events in the browser; the host picks the set

- Draft events need a set chosen by the host (`DRAFT_SETS`, Final Fantasy
  for now); it's kept on the event for prizes later.
- Play → Draft → *Draft event*: host or join, waiting room, the timed draft,
  deckbuilding, matches with play/draw, standings (`draft/EventPage.tsx`,
  `draft/eventLink.ts`). Type-checked and tested on the server side; the
  browser walk-through was cut short, so the full flow still needs a run in
  a real browser.

### Commander tables in the browser

- Play → Online has two formats: **Commander** (host or join a table of 2-4
  seats with players and bots, your own decks) and the Starter Kit duel.
  `components/TableMenu.tsx` (host/join form, seat steppers, waiting room),
  `components/CommanderDecks.tsx` (your Commander decks, shared with the
  Vs. computer page).
- `game/online.ts`: `OnlineSession` maps every seat (P1-P4) to its player's
  name, so the board works for Commander pods online.
- Player avatars show initials for long names ("Chocobo Bot" → CB).
- Checked in a browser with two signed-in players (a test server with
  in-memory accounts): host 2 players + 2 bots, join by code, start; both
  boards show the four-player game with only their own hand.

### Host or join: Commander tables and draft seats

- Commander tables on the server (`server/src/tables.ts`, games in
  `hostedGame.ts` for seats P1-P4): the host chooses how many seats are for
  players and how many for bots; others join with the table's code and pick
  one of their own saved Commander decks (checked on the server); bots play
  the precons. See docs/commander.md, "Online Commander tables".
- Draft events: the host sets player and bot seats the same way
  (`eventCreate {players, bots}`, `eventSettings`); the draft waits for every
  player seat.
- Protocol: seats are P1-P4 now (Starter Kit rooms and draft games still use
  P1 and P2); game updates' `names` list only the seats in the game.
- Tests: `server/test/tables.test.ts` (host and three bots to the end; two
  players and a bot with joining, deck checks, rejoining; seat rules) and
  the seat settings in `draftEvent.test.ts`.
- Next: the browser pages for hosting and joining (Commander, then draft).

### Draft picks timed (30 seconds) and smarter AI drafters

- Each draft pick has a 30-second clock on the server. A selected card is
  taken when time runs out; with nothing selected, the AI picks for you.
  New message `eventSelect`; the event view has `pickEndsAt` and `selected`.
- `cards/src/rating.ts`: a Limited rating for every card from what it does
  (stats for cost, keywords, removal, card draw, tokens, abilities). The AI
  drafters use it with color commitment after the first picks, and the AI
  deckbuilder picks the best color pair, a curve and about 14 creatures.
  Tests: `cards/test/rating.test.ts` (ratings in sensible order; bot decks
  legal, two colors at most, a real curve) and the pick clock in
  `server/test/draftEvent.test.ts`.

### Draft events, step S3b: the event server

- `packages/server/src/events.ts` (`EventHub`, one per server) runs draft
  events over the WebSocket: create, join or rejoin by code, start, pick,
  save a deck, Ready, play/draw; each player gets their own view after
  every change. Games for event matches are hosted on the server as
  ordinary P1/P2 online games; bot seats play there (one move every 450 ms
  against a player; bot-vs-bot in chunks). Drafted pools go to the players'
  collections when the draft ends.
- Protocol: the new event messages and the `event` view in `protocol.ts`;
  game updates carry the match and game number.
- Tests: `server/test/events.test.ts` (one player and a bot from creation
  to standings, the pool saved once, play/draw, sideboarding refused when
  illegal, rejoining; one player and three bots through three Swiss rounds;
  rules and errors, and each player seeing only their own pack).

### Commander and 60-card decks built separately; line endings

- The Decks page has two sections, **Commander decks** (100 cards) and
  **60-card decks**, each with its own New button; the editor's format is
  fixed by where you started (no format menu). 60-card decks take at most
  four of a card (basic lands unlimited), and the collection shows how many
  more can go in. Limited decks saved earlier stay listed in their own
  section.
- `.gitattributes` (`* text=auto eol=lf`): Git ignores CRLF/LF differences,
  so line endings rewritten on Windows no longer block merges.

### Draft events, step S3a: the event core

- `packages/server/src/draftEvent.ts` runs a draft event's rules on the
  server: seats (players or bots), the draft with bots picking at once, 20
  minutes of deckbuilding (decks in progress saved at any size; at time-out
  they're filled with basics to 40), Swiss rounds (`swiss.ts`: pairings
  without rematches, byes, standings with the usual tiebreakers),
  best-of-3 matches where the last game's loser chooses play or draw,
  sideboarding between games, and bot-vs-bot games played out with the
  basic AI. Games use the Limited format and each drafted card's printing.
- Engine: `GameSetup.firstPlayer` chooses who takes the first turn (random
  when absent).
- The server package now depends on `@nexus/bots` (to play bot seats).
- Tests: `server/test/draftEvent.test.ts` (a whole event with one player and
  three bots, play/draw choices, the deckbuilding timer, joining, a real
  bot-vs-bot game).

### Deck editor rebuilt around card pictures

- **Your collection** is a grid of card images (one per card, with "N arts"
  when you own several), split into Creatures, Planeswalkers, Instants,
  Sorceries, Artifacts, Enchantments and Lands; a card with several types
  goes by Creature first. Click to add a copy. Filters: search, color
  (mana symbols), type, and "Commander's colors only".
- **The deck** shows card images by the same sections, a mana curve, and
  basic lands as pictures with + and −. Click a deck card to choose its art.
- **Art (owned arts only, user decision):** the art picker shows every art
  and finish you own of that card as pictures; one click moves every copy
  to that art, or + and − set copies per art. Basic lands pick their art the
  same way.
- **Commander:** a commander slot with a picker of every legendary creature
  you own, in every art you own; the chosen art leads the deck (and the
  game takes the commander's finish from it). Commander decks take one copy
  of each card, up to 100 cards with the commander (basic lands may
  repeat); the collection shows only cards in the commander's colors (no
  way to turn that off), basic lands of other colors are hidden, and cards
  that fall outside after a commander change are listed with "Remove them".
- **Data fix:** the 41 Starter Kit cards and the basic lands and Towns had
  no `colorIdentity`, so they counted as colorless in Commander checks
  (deck building and the engine's deck validation). It is now in
  `fin.json` and `lands.json`, worked out by rule 903.4 (mana symbols in
  cost and rules text, color indicator, basic land types).
- Rules in `packages/client/src/packs/deckbuild.ts`, tested in
  `deckbuild.test.ts`. No server or database change: decks were already
  lists of owned printings.

### Menu, landing page, saved tutorial progress, calmer board

- **Navigation:** a top bar on every page: Home, Play, Collection, Decks,
  Shop (the account's shards and a menu with "Replay the tour" and "Sign
  out" on the right). Play holds Vs. computer, Online and Draft; Shop holds
  Booster packs and the Store. Collection and Decks are their own pages
  instead of views inside Packs. The page is in the address (`#/play/online`),
  so the browser's back button works.
- **Home:** for a player who hasn't finished the lesson, a "New to Magic?
  Start here" panel (Learn to play, Practice game with tips); afterwards a
  small refresher line. Tiles lead to every part of the app.
- **Landing page:** before signing in, a proper front page (what the app
  does, with card art) instead of a bare sign-in box.
- **Tutorial progress on the account:** the tour and the "Learn to play"
  lesson are saved per account (`profiles.onboarding`, migration
  `20261103120000_onboarding.sql`; `GET`/`POST /api/onboarding`), so they
  no longer come back in a private window or on another computer. A tour
  finished in this browser before is carried over once. If the server
  can't be reached, the tour doesn't start on its own.
- **Board:** each player's seat (avatar, hand, command zone) is a narrow
  column beside their battlefield instead of a row above it; zones lost
  their boxes; battlefield cards are bigger (132px, lands 76px; hand cards
  unchanged); highlights are thin rings that don't pulse; a targetable
  player gets a ring and a "Target" tag instead of a glowing box; the turn
  steps, pause button and life totals share one strip; the "targeted
  actions" bar only appears when there is one. Text in the strip, prompt and
  log is smaller.

### S4 group 15: affinity and a d20, 5 set cards

- Engine: affinity ("costs {1} less for each Town you control",
  `costReduction.perMatching`) and the same for activated abilities
  (`costReductionPerMatching`); "prevent all combat damage that would be
  dealt to this creature" (`preventCombatDamage`); each matching creature
  dealing damage equal to its power to a target (`EachMatchingDealsDamage`);
  rolling a die (`RollDie`, a `DieRolled` event, `{ of: 'dieRoll' }`).
- Travel the Overworld, Diamond Weapon, Bartz and Boko, Qiqirn Merchant and
  Ancient Copper Dragon, each with a test. 155 of 320 set cards are built.

### S4 group 14: the Crystals

- Engine: doubling +1/+1 counters on your creatures (`doubleCounters`,
  applied after "plus one" effects); opponents mill extra (`opponentsMillExtra`,
  for the Mill effect); "if a nontoken creature an opponent controls would
  die, exile it instead and gain 2 life", linking the card to the source
  (`exiledWith`, a new public card field) and a target kind for cards
  exiled with it (`TargetCardExiledWithSource`); token copies sacrificed at
  the next end step; "distribute two counters among one or two targets"
  (`elseFirstTarget`); a count of cards in your hand.
- The Fire, Water, Earth and Darkness Crystals, each with a test. 150 of
  320 set cards are built.

### S4 group 13: attacking alone, 5 set cards

- Engine: "whenever a creature you control attacks alone" (`alone` on an
  Attacks trigger); "whenever an opponent attacks with creatures, if two or
  more are attacking you" (`byOpponent`, `attackingYouAtLeast` on
  YouAttack); "choose one; if you control a commander, you may choose both"
  (`chooseModes.maxWithCommander`).
- Seifer Almasy, Squall, Kenrith, Mangara and Akroma's Will, each with a
  test. 146 of 320 set cards are built. The partner commanders (Bruse Tarl,
  Kraum, Ishai, Thrasios, Tymna, Vial Smasher) wait for partner in deck
  building.

### S4 group 12: impulse draw, spectacle, 6 set cards

- Engine: exiled cards you may play "until your next end step" (counted by
  each player's `endStepsBegun`, public) or "until the end of your next
  turn" (`playUntil`); spectacle (`alternativeCost.ifOpponentLostLife`);
  "if this creature didn't enter the battlefield this turn"
  (`ifNotEnteredThisTurn`); "can attack as though it didn't have defender"
  while it has a counter.
- Haste Magic, Opera Love Song, Light Up the Stage, Rydia's Return, Cactuar
  and Demon Wall, each with a test. Demon Wall's imported data was missing
  Defender; no other card was. 141 of 320 set cards are built.

### S4 group 11: lands and mana, 7 set cards

- Engine: each player's turns are counted (`turnsTaken`, public) for
  "enters tapped unless it's your first, second, or third turn"
  (`entersTappedUnless.yourTurnAtMost`); extra land drops (`additionalLands`
  static, `landDrops`); "sacrifice two artifacts" (`cost.sacrificeCount`);
  "if you win the flip" (`ifWonFlip`); `CommanderToHand`, which doesn't
  offer to send the commander straight back to the command zone.
- Capital City, Starting Town, Command Beacon, Chromatic Lantern, Azusa,
  The Gold Saucer and Eden, Seat of the Sanctum, each with a test. 135 of
  320 set cards are built. Crossroads Village waits for "as it enters,
  choose a color".

### S4 group 10: look at the top cards, revolt, coins, 6 set cards

- Engine: `LookAtTopPutMatching` (look at the top N; you may put one, or any
  number, matching a filter into your hand or onto the battlefield; the rest
  go on the bottom in a random order), shown on the board with every card
  looked at; revolt (`ifRevolt`, a permanent left the battlefield under your
  control this turn); `ifPreviousTargetManaValueAtMost`;
  `DestroyAttachedEquipment`; Edgar's Two-Headed Coin (`firstCoinFlipsHeads`).
  New player fields `permanentLeftTurn` and `coinHeadsTurn` are public in
  redaction; cards looked at during a choice are visible to that player.
- Commune with Beavers, Ashe, Gilgamesh, Light of Judgment, Fatal Push and
  Edgar, King of Figaro, each with a test. 128 of 320 set cards are built.

### S4 group 9: whenever you gain life, 8 set cards

- Engine: a `LifeGained` trigger ("whenever you gain life", once per
  life-gain event, lifelink included); "you gain twice that much life
  instead" (`doubleLifeGain` static, each copy doubling again); counts for
  charge counters on the source and life gained this turn.
- Aerith Gainsborough, Minwu, White Mage, Excalibur II, Hope Estheim, The
  Wind Crystal, Poison the Waters, Gaius van Baelsar and World Map, each with
  a test. 122 of 320 set cards are built.
- AI fix: when only some cards in hand may be discarded (Poison the Waters
  on yourself), the AI fills its choice from the allowed cards instead of
  coming up short (found by the random 4-player sealed games test).

### S4 group 8: flashback spells, 7 set cards

- Engine: "if this spell was cast from a graveyard" has an opposite
  (`if: 'notCastFromGraveyard'`); a chosen creature can deal damage to each
  other creature (`damageSource: 'PreviousTarget'`); looking at the top
  cards can bin the rest (`restToGraveyard`); a graveyard target can also
  be an exiled flashback card you own (`alsoExiledFlashback`); new effects
  `ExileTopOfLibrary` and `RevealTopToHandLoseLife`.
- Resentful Revelation, Sorceress's Schemes, Nibelheim Aflame, From Father
  to Son, Sandworm, Malboro and Dark Confidant, each with a test. 114 of 320
  set cards are built.

### S4 group 7: sacrifice as a cost, 8 set cards

- Engine: a spell's additional cost can be "sacrifice a [permanent]"
  (`additionalCost.sacrifice`, the permanent chosen with `costCards`), with
  `orMana` for "or pay {2}"; kicker can be a sacrifice (`kickerSacrifice`
  with `kicker: "{0}"`). Nothing to sacrifice means the spell can't be cast.
  A new target kind, `TargetSpellOrAbility`, for "counter target activated
  ability, triggered ability, or noncreature spell".
- Deadly Dispute, Diabolic Intent, Vayne's Treachery, Louisoix's Sacrifice,
  Namazu Trader, Moogle's Valor, Battle Menu and Aerith Rescue Mission,
  each with a test. 107 of 320 set cards are built.
- The board asks which permanent to sacrifice (or "Pay {2} instead" /
  "Don't kick it"); the AI counts what it would sacrifice against the spell.

### Meld: Fang, Fearless l'Cie and Vanille, Cheerful l'Cie; turning cards over in packs

- Meld (rule 701.42): Vanille's "at the beginning of your first main
  phase" trigger (new `FirstMain` event) lets you pay {3}{B}{G} to exile
  her and Fang and meld them into Ragnarok, Divine Deliverance (7/6,
  vigilance, menace, trample, reach, haste; when it dies, destroy target
  permanent and return a nonlegendary permanent card). You must own and
  control both. If Ragnarok leaves the battlefield, both cards go there.
- Fang draws a card and loses 1 life when cards leave your graveyard (once
  each turn); Vanille mills two, then returns a permanent card from your
  graveyard to your hand (new effect `ReturnFromGraveyardToHand`).
- The board shows Ragnarok's own art for the melded permanent, matching the
  Fang printing in the deck. Variant printings from packs now show their
  own art in games instead of a drawn frame.
- Packs: during the reveal, a double-faced card has a turn-over control
  (Show the back, the ⟲ corner, or F), and Fang and Vanille show Ragnarok
  with what they meld with. The hover preview shows Ragnarok too.
- Tests: six in `fin-set-cards.test.ts`, four in `boosters.test.ts`
  (including each variant printing's Ragnarok). 99 of 320 set cards built.

### S4 group 6: "as long as you control N or more", 9 set cards

- Engine: a static ability can apply only while you control a number of
  matching permanents (`ifYouControlAtLeast` on a static: a filter, with
  `other` for "another artifact", and a minimum). Phased-out permanents
  don't count.
- Gaelicat (two or more artifacts), Gigantoad and Scorpion Sentinel (seven
  or more lands), Magitek Infantry (another artifact; fetches another
  Magitek Infantry tapped), Gran Pulse Ochu, Sram, Senior Edificer,
  Primeval Titan, Captain Lannery Storm and Ring of the Lucii, each with a
  test in `fin-set-cards.test.ts`. 97 of 320 set cards are built.

## 2026-10-30

### Secret Lair card: Blade of Selves (myriad); every Store card is built

- Myriad (`Myriad` effect): when the equipped creature attacks, a token copy
  of it enters tapped and attacking each opponent other than the defending
  player. The copies are marked `exileAtEndOfCombat` (redacted as a copy) and
  exiled as the end of combat step begins. Equip {4}.
- With this, all 24 FINAL FANTASY Secret Lair printings and every Store-only
  card are built. Tests in `fin-set-cards.test.ts` cover 2, 3 and 4 players.

### Secret Lair cards: Temporal Extortion and Praetor's Grasp

- Extra turns (`extraTurns` on the game, redacted as a copy): the newest is
  taken first, before the normal next turn (rule 500.7).
- "When you cast this spell" triggers (`zone: 'stack'` on a SpellCast
  trigger). Temporal Extortion's asks each opponent in turn order whether to
  pay half their life, rounded up; the first who pays counters it.
- Praetor's Grasp searches an opponent's library (`libraryOf` on the search
  choice) and exiles the card face down; only you can see it, and you may
  play it for as long as it stays exiled (`playableFromExile.whileExiled`).

### Secret Lair cards: Prismatic Ending, Staff of the Storyteller, Forge Anew

- Converge: a spell records how many colors of mana were spent on it
  (`colorsSpent`); generic mana is paid with colors not spent yet when the
  pool allows. Prismatic Ending exiles only if the target's mana value fits.
- A `TokensCreated` trigger ("whenever you create one or more creature
  tokens") and story counters for Staff of the Storyteller; its Spirit token
  is the Secret Lair printing (sld 1341, `spirit-token-sld`).
- Forge Anew: during your turn equip abilities work at instant speed, and the
  first one each turn costs {0} (`equipActivatedTurn`, redacted as a copy).

### Secret Lair cards: the five Elemental Incarnations (evoke)

- Evoke: an alternative cost can exile a card of a color from your hand
  (`exileFromHand`, chosen with `costCards`); an evoked permanent is
  marked (`evoked`, redacted as a copy) and its `ifEvoked` trigger
  sacrifices it (`SacrificeIt`).
- Solitude exiles a creature (its controller gains life equal to its power);
  Subtlety puts a creature spell on the top or bottom of its owner's library;
  Grief makes an opponent discard the nonland card you choose (`Discard` with
  `chooser: 'You'`); Fury divides 4 damage (`DivideDamage`); Endurance puts a
  player's graveyard on the bottom of their library (`GraveyardToLibraryBottom`).
- The board prompts for divided damage and shows the opponent's revealed
  cards for Grief; the bots handle both choices.

### Secret Lair cards: Umezawa's Jitte and Sword of Truth and Justice

- Protection from a color is a keyword now (`ProtectionFromWhite` …
  `ProtectionFromGreen`): damage from sources of that color is prevented,
  and it can't be blocked by, targeted by, or enchanted or equipped by
  anything of that color.
- A new trigger, `CombatDamage`, for "whenever equipped creature deals combat
  damage" (to a creature or a player; once per damage step with `oneOrMore`).
- Umezawa's Jitte gets two charge counters each time; Sword of Truth and
  Justice gives +2/+2, protection from white and blue, and a +1/+1 counter
  then proliferate on combat damage to a player.

### Secret Lair cards: Silence and Toxic Deluge

- Silence: a new effect, `CantCastSpellsThisTurn`, marks each opponent
  (`cantCastTurn`, redacted as a copy) so they can't cast spells for the rest
  of the turn.
- Toxic Deluge: an additional cost of X life (`additionalCost.lifeX`), paid
  after the mana and refused when the caster has less life than X; ModifyPT
  can now subtract the amount (`subtractAmount`) for -X/-X.

### Starting balance 2,000 and a daily login reward

- Every account starts with 2,000 Aether Shards: the 1,000 welcome grant
  and a 1,000 welcome bonus, each paid once (accounts made before get the
  bonus on their next sign-in). Signing in also pays 50 shards once a day.
  New migration: `20261030180000_login_reward.sql` (the `login_reward`
  ledger kind).
- Planned with the rewards step (E2/E3): 250 for finishing the tutorial,
  100 for a first win, daily quests 100-200, weekly quests 300-500
  (docs/economy.md).

### Secret Lair cards: Gilded Lotus, Damn, Cyclonic Rift

- Built with tests (Damn and Cyclonic Rift with their overload costs).
- Still to build, each needing an engine feature first: Sword of Truth and
  Justice (protection), Umezawa's Jitte (combat damage to creatures as a
  trigger), Silence (can't cast spells this turn), Toxic Deluge (pay X
  life), Temporal Extortion (extra turns), Praetor's Grasp, Staff of the
  Storyteller, Blade of Selves (myriad), Forge Anew, Prismatic Ending
  (converge), and the five Elemental Incarnations (evoke).

### Commander games use your own decks

- The Play tab's Commander setup lists your saved Commander decks instead
  of the four precons (user rule: players only play decks they own); the
  AI opponents still play the precons. Start waits until you pick one.
- Saved decks start games: `gameDeck` turns one into card definitions with
  each card's printing and finish, the chosen basic land art, and the
  commander (tested in `packages/cards/test/decks.test.ts`), so owned foils
  shine in games.

### Precons in the Store

- The Store sells the four FINAL FANTASY Commander precons for 2,000 shards
  each: the 100 cards go to the collection and the deck is saved, ready to
  play, like the free starter. Buying one again adds more copies.
- Next (user requirement): Commander games use only decks the player owns;
  the precon picker goes away, and saved decks start games.

### FINAL FANTASY Secret Lairs in the Store

- Imported the 24 FINAL FANTASY Secret Lair printings from Scryfall
  (`scripts/import-secret-lairs.ts`, one request): the Game Over, Weapons
  and Grimoire drops with their bonus cards, plus the Elemental Incarnations
  and Gilded Lotus. The Store sells each drop (5 cards non-foil and the foil
  bonus) for 3,500 and every card on its own for 1,000; the Collection has a
  Secret Lair group.
- Built now: Day of Judgment, Star of Extinction (creatures only: the engine
  has no planeswalkers), Heroic Intervention and Feed the Swarm, with tests.
  Lightning Bolt and Colossus Hammer were already built.
- Still to build (marked Not built, collectable): Temporal Extortion, Toxic
  Deluge, Praetor's Grasp, Staff of the Storyteller, Blade of Selves,
  Umezawa's Jitte, Sword of Truth and Justice, Forge Anew, Prismatic Ending,
  Cyclonic Rift, Damn, Silence, Gilded Lotus, Solitude, Subtlety, Grief, Fury
  and Endurance.

### You choose what a library search finds; mana symbols on buttons

- Library searches (Cloud, landcycling, ramp spells, Path to Exile) let the
  searcher pick from every matching card, or find nothing; then the
  library is shuffled. The board lists the cards to choose from, only for
  the searcher. The AI takes its best matches; the test helper takes the
  first, as the engine used to.
- Choco's land choice also lists its cards, with its own prompt.
- Buttons and menus draw mana as symbols ("Add {G}" shows the green
  symbol) instead of text.

### Every Store card is built: Cloud, Traveling Chocobo, Choco

- Cloud, Midgar Mercenary; Traveling Chocobo; Choco, Seeker of Paradise,
  each with tests. All 25 Chocobo Track foils in the Store now work in
  games.
- Engine: "triggers an additional time" (`extraTriggers` statics: a
  permanent's own and its Equipment's triggers while equipped, or triggers
  caused by a matching permanent entering), playing lands and casting
  matching spells from the top of the library (`playFromLibraryTop`), the
  `DigForLands` effect, and a "number of matching permanents" amount.
- Next: the Final Fantasy Secret Lairs.

### Store cards built: Vivi, Yuna, A Realm Reborn, Stiltzkin, Snapcaster Mage

- Vivi Ornitier, Yuna, Hope of Spira, A Realm Reborn and Stiltzkin, Moogle
  Merchant are built; Snapcaster Mage gets its first definition
  (`data/store-cards.json`, for Store-only cards no set file defines), each
  with a test.
- Engine: finality counters; GainControl to a targeted player, with "if
  they do" (`if: 'controlChanged'`); "activate only during your turn";
  AddMana limited to some colors (`manaTypes`, shown as the only buttons);
  "other permanents you control have '{T}: Add ...'" (`grantsMana` on
  EachMatching statics).
- Still unbuilt in the Store: Cloud, Midgar Mercenary; Traveling Chocobo;
  Choco, Seeker of Paradise (they need "triggers an additional time" and
  casting from the top of the library). Then the Secret Lairs.

### Store: single Chocobo Track foils, a land bundle; art choices in decks

- Chocobo Track foils are Store-only now (taken out of Collector Boosters),
  sold one at a time: legendary creatures 1,200 shards, the others 800. The
  five Chocobo Track basic lands are one bundle for 500.
- Decks: any basic land printing you own one copy of can be used any number
  of times (pick it per land type, or the default art), and any card you
  own in several printings can switch art from the deck list.
- Next: build the 8 Store cards that aren't built yet (Cloud, Midgar
  Mercenary; Stiltzkin; A Realm Reborn; Traveling Chocobo; Choco; Vivi
  Ornitier; Yuna, Hope of Spira; Snapcaster Mage), then the Secret Lairs.

### S4 group 5: 18 more set cards

- Valkyrie Aerial Unit, Adventurer's Airship, Summon: Choco/Mog, Summon:
  G.F. Ifrit, Magic Damper, Loporrit Scout, Lunatic Pandora, Rook Turret,
  Lion Heart, Tifa Lockhart, Coliseum Behemoth, Locke Cole, Judge Magister
  Gabranth, Ice Flan, Loran of the Third Path, You're Not Alone, Tonberry
  and Tidus, Blitzball Star, each with a test. 81 of 320 set cards built.

### Store tab

- A new **Store** tab, divided by set: Final Fantasy sells every Chocobo
  Track foil printing (25, the Commander basic lands included); Edge of
  Eternities shows as Coming soon. Each item shows its gold shine, how
  many you own, and its price, or "Price coming soon" until the price is
  set in `economy.ts` (`storePrices`). Buying asks first; the server
  charges and adds the card together (`POST /api/store/buy`), recorded as
  `store_purchase` (new migration `20261030120000_store.sql`).
- The first sign-in tour has a Store step.

### Card finishes you can see

- The Collection marks every finish you own on each card (a chip per
  finish with its count, and the card shines in its best finish); the deck
  editor shows each pick's finish name and shine, and the deck list names
  foils. Shines: blue-white for foil, rainbow for surge foil, gold for
  Chocobo Track foil (also in the pack opening now).
- Games: the engine's setup takes each deck card's finish
  (`deckFinishes`), cards keep it (`finish`, public in redaction), and
  the board, hand and inspector show the shine. Only finishes the player
  owns come in (from saved decks, once those can start games).

### Buy 10 packs; cut-out pack images

- The Packs tab has "Buy 10 (+1 free)" for each booster: ten packs' price
  for eleven packs (the bulk bonus), charged and added to the collection in
  one server transaction (`POST /api/packs/open {kind, count: 10}`). The
  packs open one after another (Skip to summary jumps ahead), then one
  summary shows every pack with the NEW cards marked.
- The two pack photos had a white box around them. They're now cut out
  (the white background flood-filled away from the edges, so the packs' own
  white wrappers stay) and saved as transparent PNGs; the shadow follows the
  pack's outline.

### S4 group 4: 24 simple set cards

- Dark Ritual, Counterspell, Lightning Bolt, Dovin's Veto, Eject, Wall of
  Omens, Adventurer's Inn, Hecteyes, Blitzball Shot, Nature's Claim, Balamb
  T-Rexaur, Fight On!, Airship Crash, Dragoon's Wyvern, Magitek Armor,
  Ahriman, Jumbo Cactuar, Sazh's Chocobo, Sabotender, Instant Ramen, Magic
  Pot, Snow Villiers, Combat Tutorial and Auron's Inspiration, each with a
  test in fin-set-cards.test.ts. 63 of 320 set cards are built.
- Engine: the Defender keyword (can't attack, rule 702.3) and a
  `withKeywords` object filter ("creature with flying").

## 2026-10-29

### Cards that aren't built yet can't be used

- User decision: unbuilt cards keep their images everywhere but can't be
  cast or played, creatures and lands included. They're marked "Not built"
  in the Collection, the deck editor and the draft; the deckbuilder and the
  Decks view say how many cards in a deck can't be used. The AI drafter
  leaves them out of its decks.
- This lets a set open for packs and collecting before all its cards are
  built (CLAUDE.md, decisions.md).
- Answered: the draft system so far is local against AI drafters, with one
  game against an AI drafter's deck. Still to build: best-of-3 with
  sideboarding, Swiss pairings and standings (for bots too), online drafts
  run by the server (S3), and drafted cards saved to accounts.

### Transforming into Sagas; a Saga timing fix

- Dion // Bahamut, Jill // Shiva and Jecht // Braska's Final Aeon, each
  with tests. New: the `ExileAndReturn` effect, `moveCard` putting a card
  onto the battlefield transformed, and the Knight token (tfin 10).
- Fixed for every Saga: the state-based check sacrificed a Saga with its
  final lore counter before that chapter's ability was collected, so the
  chapter resolved after the Saga had already left. Now the Saga stays
  until the chapter ability leaves the stack (rule 714.4); a regression
  test is in precon-sagas.test.ts.

### Collection browser

- The Packs tab's Collection now has set tabs (Final Fantasy; Edge of
  Eternities greyed out as Coming soon), All / Owned / Unowned, and sorting
  by collector number, mana value, name, or color in WUBRG order
  (multicolor, colorless, then lands). A "Commander decks" group shows the
  precons' printings, so the free starter precon appears there. Hovering a
  card shows how many of each finish you own.

### Transforming: The Emperor of Palamecia and Exdeath

- The Emperor of Palamecia // The Lord Master of Hell and Exdeath // Neo
  Exdeath, each with tests.
- Engine: a second restricted mana pool, `noncreatureSpellMana` ("spend
  this mana only to cast a noncreature spell"), paid like the
  Equipment-only pool and shown beside it on the board; the AI's mana
  planner knows it. Also `ifSourceCountersAtLeast` on effects, the
  `PermanentCardsInYourGraveyard` count, and `ifCount` intervening-if
  conditions on triggers.
- Next after this group's commit: the collection browser (docs/packs.md).

### Transforming double-faced cards (S4 group 3)

- The engine can transform: a `backFace` on the card data, the
  `Transform` effect, returning a card transformed, and the board showing
  the back image (decisions.md has the rules details).
- First cards: Vincent Valentine // Galian Beast (may transform as he
  attacks; Galian Beast returns tapped, front face up, when it dies) and
  Garland // Chaos (returns from the graveyard transformed; Chaos goes to
  the bottom of its owner's library when it dies), each with tests.
- The card validator now checks back faces like cards.

### S4 group 2: mana spent on spells

- Shantotto (+X/+0 for the mana spent, a card at four or more), Tellah
  (a Hero each spell, two cards at four mana, sacrifice and that much
  damage at eight) and The Prima Vista (becomes a creature for a four-mana
  spell; crew 2), each with a test.
- Engine: spell-cast triggers carry the mana spent (`amount`), read with
  the `subjectManaSpent` amount; an effect can need
  `ifSubjectManaSpentAtLeast`.
- The engine has no transforming double-faced cards yet (rule 712); 27 set
  cards need them, so they're the next big group.

### S4 group 2 (noncreature spells), first seven

- Ultros, Obnoxious Octopus; Cornered by Black Mages; Blazing Bomb;
  Mysidian Elder; Prompto Argentum; Queen Brahne (prowess as a trigger);
  Black Waltz No. 3. All from existing engine features (the "if at least
  four mana was spent" condition, the Wizard token), each with a test.
- Still in this group: Shantotto, Tellah, Vivi Ornitier, The Prima Vista,
  The Emperor of Palamecia, Garland, Kuja and Lindblum (they need "mana
  spent" amounts, transforming or Vehicle animation).

### S4 group 1 done: all ten Job select Equipment

- Ninja's Blades (draw, discard, the damaged player loses life equal to the
  discarded card's mana value), Summoner's Grimoire, Dark Knight's
  Greatsword and Machinist's Arsenal finish the group; every one has a test
  in `packages/bots/test/fin-set-cards.test.ts`.
- Engine: `PutFromHand` can have a chosen enchantment card enter tapped and
  attacking (`enchantmentsEnterAttacking`); activated abilities can be
  limited to once each turn (`oncePerTurn`, tracked per object in
  `activatedTurns`, classified in redact.ts); `equipPayLife` makes an
  "Equip—Pay N life, once each turn" ability.
- Simplification: Summoner's Grimoire's enchantment attacks the player the
  equipped creature attacked (rule 506.3 lets its controller choose).

### S4 group 1: Job select Equipment (first six)

- Built Bard's Bow, Monk's Fist, Paladin's Arms (ward {1}) and Thief's
  Knife (draws when the equipped creature deals combat damage to a
  player), from the existing Job select pattern (Dragoon's Lance).
- Black Mage's Rod and Red Mage's Rapier: whenever you cast a noncreature
  spell, 1 damage to each opponent / +2/+0 until end of turn. Known
  simplification: the Rod's damage comes from the Equipment rather than
  the equipped creature, so that creature's lifelink or deathtouch doesn't
  apply to it.
- With these castable, the AI drafts differently; when a pool has fewer
  than 23 playable spells in its two colors, its deck runs more than 17
  lands (the test now allows that).

### First sign-in tour (E1c, part 2)

- After the free precon pick, a short tour points at the account bar and
  each menu tab (Play, Online, Draft, Packs), one step at a time, with
  Skip, Back and Next. It shows once per account in each browser
  (`nexus.tour.v1.<user id>` in local storage); the account bar's
  **Tour** button replays it.

### Free starter precon (E1c, part 1)

- A new account sees a window offering the four Final Fantasy Commander
  precons. The chosen one is granted once per account (`card_grants` ref
  `starter`, whichever precon): its 100 exact printings go into the
  collection and it's saved as a Commander deck. `GET /api/starter` says
  whether it's still to pick; `POST /api/starter {precon}` grants it, and
  a second claim (any precon) gets 409 and changes nothing.
- The Decks view now knows the precon printings, so the starter deck shows
  with its cards. The Packs tab's binder still lists the main set only.
- Next: the first sign-in guided tour.

### Limited decks are 40 to 60 cards

- Draft and sealed decks must have 40 to 60 cards (user rule, 2026-10-29):
  the engine's `LIMITED` format, the draft deckbuilder (which trims extra
  basic lands, then the last cards added, if time runs out over 60) and
  the saved-deck notes.

### Saved decks (E1b)

- The Packs tab has a **Decks** view: your account's saved decks (Limited
  40+, 60-card, Commander 100), each with a note on what it still needs to
  be legal. The editor builds from the cards in your collection (finish
  shown with ✦), plus any number of basic lands; Commander decks choose a
  legendary creature as commander. Saving goes to `/api/decks`, which
  checks you own the cards.
- Not yet: playing a game with a saved deck (games still use the Starter
  Kits, precons and draft decks), and drafted cards going to the account
  (that needs drafts on the server, S3).

### Packs cost shards and go to your account (E1b)

- The Packs tab's buttons say "Buy and open" with the price (100 Play,
  500 Collector). The server opens the pack, charges the shards and adds
  the cards to your collection together; the account bar updates. Without
  enough shards, nothing changes and the tab says how many you need.
- The Collection binder reads your account's collection, so it's the same
  on every computer. The old browser-only collection and its Reset button
  are gone.
- Opening packs needs the collections migration
  (`20261029120000_collections.sql`) on Supabase, which the GitHub
  integration applies when it's pushed.

### Economy step E1b (server): collections and saved decks

- New migration `supabase/migrations/20261029120000_collections.sql`: a
  `card_grants` record (each opened pack, draft or starter precon adds its
  cards once per reference) and a `decks` table. One function,
  `grant_cards`, adds cards to `owned_cards` and, when there's a price,
  pays the shards in the same transaction.
- Server API (sign-in required): `GET /api/collection`, `GET /api/decks`,
  `POST /api/decks` (new, or changed by id) and `DELETE /api/decks/<id>`.
  The server checks a deck against the player's collection before saving
  it (basic lands are free); legality (size, copies) is checked when a game
  starts, so unfinished decks can be saved. Players see only their own.
- Next: the browser side (collection view, deck list, packs and drafts
  saved to the account).

### Sign-in required; Discord names online; real pack images

- The app requires signing in with Discord: a sign-in page, no guest
  accounts. Online rooms use your Discord name from your sign-in (the server
  checks it with Supabase); the same account can't take both seats.
- The Packs tab shows the real Final Fantasy Play and Collector Booster
  packs (public/packs/ff-*.png, named by set for future sets). The shard
  balance uses the Aether Shard icon (public/icons/aether-shard.png).

### Economy step E1: accounts and Aether Shards balances

- Sign in with Discord (Supabase Auth): the menu's account bar shows your
  name and your Aether Shards. New players get the 1,000-shard welcome
  grant, once.
- The database schema is `supabase/migrations/20261029000000_accounts.sql`
  (profiles, a shard ledger, owned cards and packs). Players can read only
  their own rows; only the game server writes, through one function that
  changes a balance and records it in the ledger together, never below
  zero, and once per reference (so retries never pay twice).
- The server checks each sign-in with Supabase (`GET /api/account`); the
  browser never sends a balance. Settings live in `.env` (git ignores it;
  `.env.example` shows what goes in it). Without them, accounts are off and
  guest play works as before.
- Every economy value is in `packages/server/src/economy.ts`.
- Tests: the welcome grant once (also with retries at once), refused
  sign-ins, ignored client values, ledger references, no negative balances,
  and the bulk-bonus rule.

### Draft step S2b: the deckbuilder and Limited games

- After a draft, **Build your deck**: your 84 picks plus unlimited basic
  lands, at least 40 cards, with a 20-minute timer (5-minute warning; when
  time runs out, basics fill the deck to 40 and it's locked in). Filters by
  color and type, deck columns by mana value, a mana curve, colored-symbol
  counts, **Suggest lands**, **Auto-build**, and a warning for cards that
  can't be cast yet. **Ready**, then play against one of the AI drafters,
  whose deck is built from its own picks (two colors, 23 spells, 17 lands).
- New `LIMITED` format in the engine (40-card minimum, 20 life, 2-4
  players, no copy limit) and `cards/src/limited.ts` (deck checks, land
  suggestions, the AI's deck).
- The draft and your deck are kept in this browser, so you can return to
  them after a game.
- Fixed: the Starter Kit cards have no color identity in their definitions,
  so the draft AI and deck tools now fall back to a card's mana-cost colors
  (`cardColors`).
- Tests: deck rules, land suggestions and the AI's deck; drafted decks play
  Limited games at 2-4 players with every invariant checked.

### Draft step S2a: booster drafts against AI drafters

- New **Draft** tab: you and 1-3 AI drafters each open a Final Fantasy Play
  Booster, choose a card and press **Confirm pick** to lock it in; once all
  have locked in, the packs pass clockwise. Six packs each, 84 cards. Your
  picks are listed by color; cards the engine can't fully play yet are
  marked ("Plays as body only", "Can't be cast yet").
- Drafted packs are real Play Boosters (Wizards' contents, FIN and Through
  the Ages only). The Ragnarok meld result no longer appears in packs.
- Your drafted pool is saved in the browser for the deckbuilder (next step).

### Sealed step S1: the Final Fantasy set imported

- Every Final Fantasy main-set and Through the Ages card now has a
  definition: 320 new cards in `data/fin-set.json`
  (`node packages/cards/scripts/import-sets.ts`), 12 of them fully built on
  import, the rest `notBuilt` (creatures play as their body and keywords).
  Images and Oracle text are cached (`npm run scryfall`).
- The precon importer's card recognizer moved to `scripts/recognize.ts`,
  shared by both importers.
- New `uncastable` flag for costs the engine can't pay yet (K'rrik's
  Phyrexian mana).
- Tests: every set card is defined, K'rrik can't be cast, and random
  sealed-style decks (23 set cards, 17 basics) play 2-4 player games with
  every invariant checked.
- Roadmap and format decisions: [sealed.md](sealed.md).

## 2026-10-28

### Online play in the browser

- New **Online** tab on the menu: enter a guest name and a room code, pick
  a Starter Kit, wait for the other player, then play on the usual board.
  `npm run server` and `npm run dev` together; Vite forwards /ws to the
  server. Steps are in HOW-TO-RUN.txt (section 3).
- `OnlineSession` (client/src/game/online.ts) fills the board's session from
  server updates: the redacted state, the server's legal actions and the
  events. Your seat shows as "You" and the other player by their name.
- Moves go to the server as all-or-nothing batches (tapping lands and casting
  a spell is one change): if any action in a batch is illegal, none apply.
- Checked in the browser with two tabs: lobby, mulligans, lands, casting a
  creature with auto-pay, the opponent responding, hidden draws ("Alice drew
  a card"), and the other player leaving.

### Online play: server and redaction

- New `packages/server`: guest names and room codes, two players, Starter Kit
  decks, the server as the only authority. `npm run server` starts it on
  port 8787. The browser's Online mode comes in the next step.
- `engine/src/redact.ts` builds what each player may see from an allowlist,
  with per-player random card aliases and anonymous placeholders for hidden
  cards. See [decisions.md](decisions.md).
- Tests: joining rooms, a whole game between two scripted WebSocket clients,
  rejected messages (bad JSON or shape, not joined, room full, stale,
  duplicate, out of turn, wrong player, illegal), and hidden information:
  every message in fuzzed 2-4 player games with every Starter Kit and precon
  deck is checked for real card ids and hidden cards' definitions, plus
  targeted tests for foretell, face-down exile, surveil, hideaway, queued
  choices and Summoning Materia. Breaking the redaction on purpose makes them
  fail.

### 128-bit random number generator (before online play)

- The engine's generator is now sfc32 with 128 bits of state, replacing
  mulberry32 (32 bits), whose seed a player could brute-force from their
  opening hand. Still pure and deterministic; replays are unchanged in
  behavior and survive a JSON round trip. See [decisions.md](decisions.md).
- `seedFromBytes` turns 16 bytes from `crypto.randomBytes` into a seed for
  online games. Integer seeds still work for tests and local games, but
  deal different games than before.
- New tests: generator purity, 128-bit seeding, spread of values, and a
  128-bit-seeded game that replays identically through JSON.
- The new random sequences exposed an AI bug: it chose attackers with its
  own check and tried to attack with a creature that had Observed Stasis
  attached. It now uses the engine's `canAttack`; a regression test covers it.

## 2026-10-27

### Packs tab: Collector Boosters

- Collector Boosters open in the Packs tab: 15 cards and a foil token with
  Wizards' slot odds: 3 foil commons, 3 foil uncommons, two Booster Fun
  commons/uncommons, a foil basic, a foil rare, three Booster Fun rares
  (including the Commander set's extended-art and borderless cards, at most
  one foil), a Through the Ages card and a premium foil or surge foil rare
  with a tiny chance of a Traveling Chocobo. Scene Box cards are a foil
  outcome of the premium slot (about 3.8%). See [packs.md](packs.md).
- New binder group: Commander Booster Fun.

### Packs tab: Final Fantasy Play Boosters

- New **Packs** tab on the menu: open Final Fantasy Play Boosters, flip
  through the cards (best at the back, rares face down with a glow), see a
  summary with NEW badges, and browse a collection binder. Collecting only;
  decks are unchanged. See [packs.md](packs.md).
- `npm run scryfall:boosters` saves all 1,263 printings of FIN, FCA, FIC,
  TFIN, AFIN and AFIC (Scene Box art) to `booster-cards.json`; the game
  never calls the Scryfall API.
- Play Booster slots follow Wizards' published odds; Scene Box cards are
  added at small odds of our own. Collector Boosters come next.
- Pulls are saved in the browser's local storage.

### The last precon cards: Yuffie, Sin and Observed Stasis (320/320)

- Yuffie, Materia Hunter: ninjutsu ({1}{R}, return an unblocked attacker
  you control to hand, once blockers are declared): she enters tapped and
  attacking the same player. As she enters, gain control of target
  noncreature artifact for as long as you control her (it returns as soon
  as she leaves or changes control), then you may attach an Equipment you
  control to her.
- Sin, Unending Cataclysm: as it resolves, choose any number of artifacts,
  creatures and enchantments; all their counters are removed and Sin enters
  with twice that many +1/+1 counters. When it dies, its counters go on
  target creature you control and it's shuffled into its owner's library.
- Observed Stasis: Aura with flash for an opponent's creature. It removes
  the creature from combat and draws a card per tapped creature that
  creature's controller controls. The creature loses all abilities (a new
  layer-6 effect) and can't attack or block.
- Added 18 focused checks across 2, 3 and 4 players.
- Progress: **all 320 distinct precon cards built**; every precon deck is
  100/100.

### Copies: Espers to Magicite, Summon: Good King Mog XII, Blue Mage's Cane

- Espers to Magicite exiles each opponent's graveyard, then you may choose
  a creature card exiled this way for a token copy that's only an artifact
  (it loses the creature type, its creature subtypes and its power and
  toughness, and keeps its name, abilities and supertypes).
- Summon: Good King Mog XII (Saga IV): I makes two 1/2 Moogles with
  lifelink; II and III set up a delayed trigger for the turn ("whenever you
  cast a noncreature spell this turn, create a token that's a copy of a
  non-Saga token you control"); IV puts two +1/+1 counters on each other
  Moogle you control.
- Blue Mage's Cane: job select, +0/+2 and Wizard. When the equipped creature
  attacks, up to one instant or sorcery card from the defending player's
  graveyard is exiled and you may cast a copy of it for {3}, at any time
  that turn.
- Engine: real delayed triggered abilities (`delayedTriggers`, rule 603.7)
  that last until the end of the turn and work after their source leaves;
  cast permissions can carry a replacement cost.
- Added 15 focused checks across 2, 3 and 4 players.
- Progress: 317/320 distinct precon cards built; 3 remain.

### Casting exiled cards for free: Strago and Relm, Kefka, Esper Valigarmanda, Fight Rigging

- Strago and Relm: target opponent exiles from the top until an instant,
  sorcery or creature card; you may cast it free this turn. A creature cast
  this way gains haste and is sacrificed as the next end step begins.
- Kefka, Dancing Mad: indestructible during your turn. At your end step a
  random card from each opponent's graveyard is exiled; the spells among them
  can be cast free that turn at any time you have priority (sorceries too),
  and each one's owner loses life equal to its mana value as it's cast.
- Summon: Esper Valigarmanda (Saga IV): I exiles an instant or sorcery card
  from each graveyard (the engine takes the greatest mana value). II-IV add
  {R} per lore counter and allow one of the exiled cards to be cast, paying
  any colored symbol with mana of any type.
- Fight Rigging: hideaway 5 (a private choice; the rest go to the bottom in a
  random order). At beginning of combat on your turn, a +1/+1 counter on
  target creature you control; then with a power 7+ creature you may play the
  hidden card free.
- Engine: cast permissions can now ignore timing, mark a creature for the
  end-step sacrifice, and make the owner lose life; cast groups can allow
  mana of any type; AddMana can add a fixed type; new LoreCountersOnThis count.
- Added 15 focused checks across 2, 3 and 4 players.
- Progress: 314/320 distinct precon cards built; 6 remain.

## 2026-10-24

### Altered Ego

- Built Altered Ego: can't be countered, enters with X +1/+1 counters, and may
  enter as a copy of any creature on the battlefield (any controller). The
  choice is made as the spell resolves (rule 707.5), through a new `copyOnEntry`
  card choice; choosing none enters it as itself (0/0 plus X).
- The copy is applied as it enters, so the copied creature's entry triggers
  and the legend rule apply. Counters, damage, tapped status and other
  non-copiable state are not copied; a copied token's values don't make it a token.
- AI copies the most valuable creature. Browser and terminal show the choice.
- Added 13 focused checks across 2, 3 and 4 players.
- Progress: 310/320 distinct precon cards built; 10 remain. Counter Blitz is
  98/100.

### Gogo, Mysterious Mime and Kimahri, Valiant Guardian

- Built Gogo's optional beginning-of-combat copy, name exception and cleanup
  duration. A successful copy gives both creatures +2/+0, haste, and an
  attack-this-turn requirement. Tapped creatures and attack taxes remain
  subject to normal restrictions; neither player nor AI must pay a tax.
- Built Kimahri's targeted Ronso Rage: add a counter, tap an opponent's
  creature, then optionally copy it permanently while retaining its name,
  vigilance and Ronso Rage. An illegal target stops the entire ability; a
  departed source can still tap a valid target without changing a new object.
- Added shared copiable battlefield definitions. Copying excludes counters,
  damage, attachments, crew and other continuous effects, preserves physical
  ownership, control and commander status, and does not cause entry triggers.
  Temporary copies restore underlying permanent copies at cleanup. Existing
  token-copy spells now copy these values and name/ability exceptions too.
- Copied static, mana, activated and triggered abilities work through the
  engine and AI. Stack abilities retain their captured rules after the source
  changes form or leaves; copied death abilities use last-known definitions.
- Browser and terminal players can accept or decline copies. Battlefield
  art, inspector characteristics/rules, and status show the copied form.
- Fixed creature target filters ignoring controller/other restrictions and
  added target-object snapshots for abilities, including blink responses.
- Existing ward simplification remains: opposing triggered abilities cannot
  target ward permanents (see decisions.md). This is shared engine behavior,
  including Ronso Rage, rather than a new ward implementation.
- Added 66 focused rules, AI, multiplayer and browser checks, including
  phased-out sources and expiration while phased out.
- Validation: type-check, all 1,784 tests across 74 files in a sequential
  full-suite run, and browser production build pass. The existing large-bundle
  warning remains.
- Progress: 309/320 distinct precon cards built; 11 remain. Revival Trance
  is 96/100 and Counter Blitz is 97/100.

Rules reference: [Wizards FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes), Gogo, Mysterious Mime and Kimahri, Valiant Guardian.


### Locke, Treasure Hunter

- Built Locke's blocking restriction against creatures with greater current
  power. Existing blocks remain intact if powers change afterward.
- Mug mills one card from each living player, including its controller, and
  creates exactly one untapped Treasure if any land was milled. The cached
  Treasure printing matches Locke's related-token reference.
- Each trigger grants one shared casting allowance among those exact milled
  card objects. It expires at cleanup, survives Locke leaving or changing
  control, and is spent when a spell is successfully cast, even if countered.
  Moving a card away and back does not restore permission.
- Added explicit casting choices for Mug alongside flashback, Banon, Edgar and other
  permissions. Using another permission preserves Mug. Actual flashback use
  is recorded on the stack item, so casting a card with flashback through Mug
  does not incorrectly exile it. Normal timing, mana, alternative/additional
  costs and ownership apply; X choices now include zero.
- Added 65 focused rules and browser-session checks across two, three and
  four players, covering permissions, counters, card-object identity, costs,
  Adventure casts, Treasure funding and input-state purity.
- Validation: type-check, 1,718 tests across 72 files (broad regression and
  focused follow-ups), and browser production build pass. The large fuzz and
  Commander suites ran sequentially; the final Commander suite also passed
  after the casting-choice update. Existing large-bundle warning remains.
- Progress: 307/320 distinct precon cards built; 13 remain. Revival Trance
  is 95/100.

Rules reference: [Wizards FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes), Locke, Treasure Hunter.


### Eye of Nidhogg and The Warring Triad

- Built Eye of Nidhogg: the enchanted creature becomes a black Dragon with
  base power/toughness 4/2, flying, deathtouch and continuous goad. Other card
  types, their subtypes, supertypes, existing abilities and counters remain.
  Later base setters or subtype additions use their timestamps. Eye returns
  to its owner's hand after leaving the battlefield for a graveyard.
- Added normal Aura spell targets and attached entry. An Aura whose target
  becomes illegal goes directly to its graveyard without entering or firing
  a battlefield-to-graveyard trigger. Existing non-targeted Aura attachment
  during reanimation remains supported.
- Goad now requires eligible creatures to attack while maximizing defender
  requirements, accounts for multiple goaders and vows, and never forces
  payment of an attack tax. Sampled legal actions and AI attacks include
  obligatory attackers, including creatures controlled but not owned.
- Built The Warring Triad: it is a creature only at eight or more cards in
  its controller's graveyard while on the battlefield. Its targeted mana
  ability mills as a cost, uses the stack, and asks its recipient for a color
  on resolution. It cannot be used as an immediate mana ability when paying.
- Losing creature status or leaving the battlefield removes the object from
  combat permanently. An attacker remains blocked after its blocker leaves.
  Entry replacements use the intended controller, and death information is
  captured before the move changes graveyard counts.
- Battlefield P/T and inspector types reflect current creature status;
  goader labels and mana-color choices are exposed through the browser view.
- Added 85 focused rules and browser-session/rendering scenarios across
  two, three and four players. The mulligan fixture explicitly marks its
  test card unbuilt so future card completion does not invalidate that test.
- Validation: type-check, 1,653 tests across 70 files, and browser production
  build pass. The two four-player simulations that timed out concurrently
  passed serial reruns; all Commander game cases also passed again after the
  mana-recipient correction. Existing large-bundle warning remains.
- Progress: 306/320 distinct precon cards built; 14 remain. Revival Trance
  is 94/100 and Scions & Spellcraft is 97/100.

Rules reference: [Wizards FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes), Eye of Nidhogg and The Warring Triad.


### Urianger Augurelt

- Built Draw Arcanum with a private top-card preview and a choice to keep it
  or exile it face down. Exile identities stay private in player views,
  movement animations and hidden-zone events.
- Built Play Arcanum: linked cards may be played until end of turn, with
  spells costing two generic mana less. Normal timing, colored costs, land
  limits, X and additional costs still apply. Links remember source object
  identity across removal, blinking and control changes; resolved permission
  survives the source leaving. New exiles need another activation.
- Life gain triggers separately when its controller plays any land or casts
  any spell from exile, including other exile permissions. Added browser and
  terminal choices, exile notes, narration and AI decisions. AI avoids
  spending the tap on known cards it cannot currently play.
- Added 46 focused scenarios across two, three and four players. All 1,568
  tests across 68 files pass after serial reruns of the two simulation suites
  that timed out during the initial run. Type-check and browser production
  build pass; the existing large-bundle warning remains.
- Progress: 304/320 distinct precon cards built; 16 remain. Scions & Spellcraft
  is 96/100.

Rules reference: [Wizards FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes), Urianger Augurelt.


### Tifa, Martial Artist rules and combat audit

- Checked Tifa against Wizards' FINAL FANTASY release notes. Fixed her grouped
  combat-damage trigger to produce one trigger per damaged player, while
  grouping multiple qualifying creatures hitting the same player in that step.
  Each creature must have power at least seven individually; prevented or
  noncombat damage does not qualify. Tifa can stay home and still trigger.
- Melee now remembers distinct opponents at declaration even when attackers
  leave combat or the opponent concedes. Creatures entering attacking do not
  add to the count. Added an object-identity check so an old melee trigger
  cannot boost a Tifa that left and returned.
- Combat damage snapshots source information before applying simultaneous
  assignments, preserving trigger eligibility when creatures die or buffs
  disappear. First-strike/double-strike damage now has a priority window
  before normal damage. Power is checked anew in each step; Tifa can untap
  between the hits and create multiple extra combats during the first combat.
  Initial striker identities preserve correct eligibility if abilities change.
- Extra combats remain consecutive without an extra main phase. Later-combat
  hits still untap your creatures but add no new phases. Added an explicit
  controller-turn check for first-combat-only effects. The phase track labels
  first-strike damage and selection state resets between damage steps.
- AI spreads safe attacks for melee while preserving lethal-attack and
  defensive priorities. Added 50 Tifa scenarios and 15 separate first-strike
  priority cases across two, three and four players; adapted combat-test
  helpers to finish both steps when testing complete combat damage.
- Type-check, all 1,522 tests in 67 files (two workers, 210 seconds), and
  production build pass. Existing large-bundle warning remains. Card completion
  remains 303/320 distinct precon cards; 17 remain.

Rules reference: [Wizards' FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes), Tifa, Martial Artist.



### AI opening hands and London bottoming

- Basic and random opponents now share a resource-aware opening policy. They
  prefer three or four lands with accessible early plays or a commander plan.
  Two-land hands need multiple affordable early spells or castable mana support
  that enables a follow-up. Color-locked, flooded and very low-land hands are
  redrawn; taking two mulligans no longer forces an automatic keep.
- The existing mana planner checks colors, conditional sources, restricted
  mana and actual land-search targets. Land-search possibilities use the
  known remaining deck composition, deduplicated and sorted independently of
  draw order. Opposing hidden hands and future draw positions do not affect
  the decision. This is a conservative availability heuristic after sources
  untap, rather than a complete turn-by-turn game search.
- London decisions assess the cards that would remain after bottoming. The
  same evaluator selects bottom cards, protecting the land count, cheap plays
  and ramp plan; surplus lands or expensive spells are removed first where
  appropriate. Smaller hands relax the keep requirements to limit card loss,
  and the engine's legal mulligan limit is respected.
- Added 75 scenarios across two, three and four players covering both bots,
  land count, color access, mana rocks, land ramp, conditional/restricted mana,
  available commanders, paid/free mulligans, bottoming and hidden-information
  independence. A 20-seed four-player precon smoke check finished all 80 hands
  legally: 17 kept two lands, 34 kept three and 29 kept four; none kept fewer
  than two. This sample is a regression check, not a guarantee for every seed.
- Type-check, all 1,457 tests in 65 files (two workers, 248 seconds), and
  browser production build pass. Existing large-bundle warning remains.
- Card progress remains 303/320 distinct precon cards built; 17 remain.

## 2026-10-23

### Vehicles, exact printings and table readability

- Built Setzer, Wandering Gambler and The Falcon, Airship Restored. Crew taps
  other creatures with enough total current power as a cost; summoning-sick
  crew is allowed, the Vehicle remains subject to its own summoning sickness,
  and animation ends at cleanup or a zone change. Crew uses the stack and
  countering it does not refund costs. Creature-death triggers retain the
  Vehicle's last battlefield types. Bots crew for combat and avoid repeat loops.
- Added the exact tfic/8 Blackjack token printing from Scryfall. Setzer flips
  seeded, replayable coins for your Vehicle combat damage and creates two
  tapped Treasures on wins. Falcon sacrifices before choosing a graveyard
  target, using a separate reflexive trigger. Its graveyard ability returns
  it tapped and uncrewed; old abilities cannot affect a later card object.
- Audited all 400 cards in the four source decklists: 320 names, 339 exact
  printings. The decklists were correct; name-based artwork selection caused
  33 incorrect assignments across Arcane Signet, Sol Ring, Command Tower and
  basic-land variants. Added 19 alternate artwork records and per-instance
  printing metadata, preserved through shuffle, alternate commanders, zone
  changes, inspection, piles and card-flight animations. Rules IDs are shared.
  The read-only audit can recheck the current source downloads.
- Fixed crowded four-player seats shrinking their contents toward the left:
  fitting now reflows across the full quadrant width before reducing scale.
  Moved command zones into the upper-left corner of their respective seats.
  Life totals share a center row; clicking one opens commander damage grouped
  by original owner, with each commander tracked separately. Public commander
  identities remain available when the card is in a hidden zone, without
  revealing that zone's contents or position.
- Validation: type-check; all 1,382 tests in 64 files (two workers, 246 seconds);
  browser production build; exact-token check; and source-verified printing
  audit all pass. New coverage includes 57 Vehicle scenarios, nine printing
  tests and six client artwork/life-detail tests. The existing bundle-size
  warning remains. Visual browser QA was blocked: the isolated preview could
  not connect to the local test server through either localhost address.
- Progress: 303/320 distinct cards built; 17 remain. Limit Break 99/100,
  Revival Trance 93/100, Counter Blitz 96/100, Scions & Spellcraft 95/100.



### Unfinished Business and linked graveyard returns

- Built Unfinished Business with one mandatory creature target and up to two
  distinct Aura/Equipment targets from your own graveyard. Equipment returns
  unattached if the creature cannot return; illegal Auras remain in the graveyard.
  Entering attachments do not target the returned battlefield creature, so
  shroud/hexproof do not prevent attachment. Equip costs are not paid.
- Linked return effects retain the returned creature object identity. Spells
  snapshot targeted card identities, preventing a card that left and reentered
  its zone from being mistaken for the originally targeted object. Fixed omitted
  optional targets incorrectly keeping an otherwise fully illegal spell alive.
- Added Aura enchant-restriction metadata and shared attachment legality.
  Illegal/unattached Auras go to the graveyard during state-based actions;
  illegal Equipment attachments fall off. Observed Stasis and Eye of Nidhogg
  retain their unbuilt status: this batch adds their enchant restrictions only.
- Added 51 two-, three- and four-player scenarios covering optional/illegal
  targets, vanished targets, zone identity, attachment restrictions, shroud,
  creature Equipment, zero-toughness rescue, entry triggers, bot play and Aura
  state-based actions. Type-check, all 1,310 tests in 60 files (two workers,
  273 seconds), and browser production build pass. No UI interaction changed
  and no interactive browser playtest was performed. Existing bundle-size
  warning remains.
- Progress: 301/320 distinct precon cards built, 19 remaining. Limit Break
  99/100, Revival Trance 91/100, Counter Blitz 96/100, Scions & Spellcraft 95/100.

Rules reference: [Wizards' Wilds of Eldraine release notes](https://magic.wizards.com/en/news/feature/wilds-of-eldraine-release-notes), Unfinished Business.



### Monarch cards, readable targeting and four-player table

- Built Palace Jailer and Coin of Fate with shared monarch rules, combat-damage
  transfer, end-step draw and multiplayer succession. Jailer exile lasts until
  an opponent becomes monarch; Coin pays its exile/sacrifice costs before the
  chosen opponent decides which creature goes to the library bottom.
- Added 60 card/rules scenarios across two, three and four players, including
  countering, departed sources, changed controllers, departed exiled objects,
  commander movement and opponent concession. Bots and browser choices support
  both cards. The monarch badge and sourceless rule abilities are visible.
- Targeting now shows an explicit controller/source → target callout, blue source
  and orange target highlights, and eight recent targeting records. Combat
  attacks/blocks also appear. Playback can be paused/resumed; targeted actions
  and resolutions pause for 3.2 seconds at Normal speed (pace settings scale it).
  Name snapshots remain readable after cards leave play; hand contents are unchanged.
- Type-check and production build pass. Targeting/pacing tests pass (13 cases).
  Full regression: all 1,259 tests in 59 files passed (two workers, 229 seconds). The existing
  large-bundle warning remains. Interactive browser QA could not be completed:
  the in-app browser timed out and the native Chrome window became unavailable.
- Four-player games now use equal quadrants, with You at bottom left. The game
  log is collapsed by default and opens as an overlay. Battlefields and their
  piles scale to available space instead of scrolling. Your hand expands on
  hover/focus and contracts on mouse leave; it overlays your seat rather than
  resizing opponents. Automatic layout is used for your fitted battlefield.
  Browser verification was blocked when computer use could not confidently
  determine Chrome's URL; no visual verification is claimed. All 60 client tests
  passed again after the layout work, as did type-check and production build.
- Progress: 300/320 distinct cards built, 20 remaining. Limit Break 98/100,
  Revival Trance 91/100, Counter Blitz 96/100, Scions & Spellcraft 95/100.



### Path of Ancestry: floating mana and delayed scry

- Built the missing scry rider on Path of Ancestry. It still enters tapped
  and produces only colors in the commander's color identity; no commander
  or a colorless commander grants no mana.
- Each produced mana unit retains its source identity until spent or until
  mana pools empty. A qualifying creature cast creates an independent scry 1
  trigger above the spell. Multiple units create multiple scry 1 triggers.
  The rider survives the land leaving or changing control, and spending it
  on another spell or an activated cost consumes it without a scry.
- Commander types are checked after casting, including current battlefield
  subtype additions. A commander being cast can match itself. Hidden and
  phased-out commanders provide no creature types; either of two visible
  commanders can supply the shared type. Scry is a stack ability and can be
  countered independently of the creature spell.
- Corrected browser, terminal and practice-tip wording to distinguish scry
  (bottom of library) from surveil (graveyard), using the pending choice's
  existing scry indicator. Added narration for the mana rider.
- Added 45 scenarios across two, three and four players. Type-check, all
  1,196 tests in 57 files, and the browser production build passed. Full
  tests ran with two workers (109 seconds). The existing large-bundle warning
  remains. No manual browser playtest was performed.
- The automatic payment planner uses scry-bearing mana first within a type;
  individual floating mana-unit selection remains a documented simplification.

298 of 320 distinct precon cards are built; 22 remain. Limit Break is 98/100,
Revival Trance 89/100, Counter Blitz 96/100, Scions & Spellcraft 95/100.

Rules reference: [Wizards' Commander Masters release notes](https://magic.wizards.com/en/news/feature/commander-masters-release-notes), Path of Ancestry.

### Blitzball Stadium: support X and temporary combat triggers

- Built Blitzball Stadium's entry support X. Targets are chosen when the
  trigger goes on the stack, may include opponents' creatures, must differ,
  and can all be omitted. X zero works, and the captured trigger survives
  the Stadium leaving. Partial target loss preserves remaining legal targets.
- Go for the Goal! costs {3} and a tap, targets any creature, and grants
  unblockability plus its own combat-damage-to-player draw trigger until
  cleanup. The creature's controller draws, not the Stadium's controller.
- The shared engine can grant self combat-damage-to-player triggers for a
  turn and capture their specifications independently of the printed card.
  Each grant triggers separately. Noncombat damage does not trigger it.
- Draw counts distinct counter kinds at resolution, rather than the number
  of counters. Last known counter information survives the source leaving
  and returning as a new object, including lethal combat damage before
  triggers are placed. The draw ability uses the stack and can be countered.
- Browser and terminal narration describe the granted ability and support X;
  the existing target picker and X-cost controls handle the card.
- Added 36 scenarios across two, three and four players. Type-check and all
  1,151 tests in 56 files passed, including full-game fuzz regressions. The
  full suite completed with two workers (268 seconds); the initial default
  concurrency run was interrupted while producing no results. Production
  browser build passed with its existing large-bundle warning. No manual
  browser playtest was performed for this engine-focused step.

297 of 320 distinct precon cards are built; 23 remain. Limit Break is 97/100,
Revival Trance 88/100, Counter Blitz 95/100, Scions & Spellcraft 94/100.

Support rules reference: [Wizards' Oath of the Gatewatch release notes](https://magic.wizards.com/en/news/feature/oath-gatewatch-release-notes-2016-01-13). Card text is cached in `packages/cards/data/scryfall.json`.

### Browser-only application direction

- Confirmed the graphical application stays in `packages/client`, using the
  TypeScript engine through its existing JSON view/action boundary.
- Removed the proposed Godot migration from the README, project guidance,
  design decisions, historical browser note, and session comment.
- The untracked local `client-godot/` contains generated `.godot` data only.
  Its removal was requested, but automated deletion was blocked by execution
  policy; the folder still requires manual removal. Other local caches remain.
- No game behavior or card implementation changed. The latest card checkpoint
  remains 296 of 320 distinct precon cards built, with 24 remaining.
- Validation: `git diff --check` passed and a search of the tracked project
  guidance and session comment found no remaining Godot migration references.

### Adventure batch, larger battlefield cards, and readable AI turns

- Completed Hypnotic Sprite // Mesmeric Glare, Murderous Rider // Swift End,
  and Hildibrand Manderville // Gentleman's Rise together using a shared
  Adventure system. Each half has its own cost, timing, effects, and stack
  characteristics. Outside the stack, these remain creature cards.
- A successfully resolving Adventure exiles itself and permits its controller
  to cast the creature later. Countered or entirely illegal-target Adventures
  grant no such permission. Exile casts still require normal creature timing.
- Murderous Rider retains lifelink and returns to its owner's library bottom
  on death. Hildibrand buffs creature tokens and grants an Adventure-only
  graveyard cast through its controller's next turn, with object identity and
  cleanup expiration checks. Added its exact tfic/6 Zombie token.
- Cached Oracle text now includes both Adventure halves; the Scryfall refresh
  preserves this text. Mesmeric Glare respects stack mana value, including X.
  Swift End handles indestructible and illegal targets. Planeswalkers remain
  outside the engine's supported card types; no precon contains one.
- Enlarged battlefield cards to 112px on taller desktops, 94px on shorter
  desktops, with 80–92px opponent cards in pods. Hand card sizes are unchanged.
  Enlarged lands as well. Player zones share vertical space, wrap, and scroll;
  creature rows cannot shrink over lands. Opponent piles stay in a compact column.
- AI presentation now pauses about 1.8 seconds for spells, abilities, and
  resolutions, 1.6 seconds for combat, with shorter mana/land/draw pauses.
  Automatic passes that resolve spells or deal damage also render before
  continuing. Settings offers Normal, Slow, and Fast. Rules and priority
  decisions stay in the engine; presentation timers stay in the browser.
- Added 76 Adventure scenarios across 2/3/4 players, plus 10 pacing regressions.
  The full engine/data/client suite passed 1,105 tests before the pacing change;
  final client, card-data, and Adventure checks and production build were rerun.
  Browser playtested Adventure-to-creature casts, token buffs, four-player
  crowding, and the AI speed selector with no console errors.

296 of 320 distinct precon cards are built; 24 remain. Limit Break is 97/100,
Revival Trance 88/100, Counter Blitz 94/100, and Scions & Spellcraft 94/100.

Rules references: [Adventure and Eldraine release notes](https://magic.wizards.com/en/news/feature/throne-eldraine-release-notes-2019-09-20),
[Final Fantasy release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes).

### Sephiroth, Fallen Hero: cell counters and temporary base stats

- Built Jenova Cells: choose its creature target as the attack trigger goes on
  the stack, then separately choose whether to put a cell counter on it during
  resolution. Declining the counter still applies the remaining effect. An
  illegal sole target prevents the entire ability from resolving.
- Modified creatures you control when the effect resolves get base 7/5 until
  end of turn. It includes a creature just given a cell counter. The affected
  group is fixed: later modifications do not add creatures, and losing a
  modification does not remove the effect. Cell counters persist through
  cleanup and have no inherent power/toughness bonus.
- Added timestamp ordering for base-setting effects (layer 7b). Sephiroth
  overwrites an older Wrecking Ball Arm setting; attaching the Arm later can
  overwrite Sephiroth. Equipping it to the same creature does not reset its
  timestamp. Equipment bonuses, other additive effects and +1/+1 counters
  apply afterwards. Effects disappear when their affected creature changes zones.
- Modified checks now distinguish Equipment from Auras. Any Equipment or kind
  of counter qualifies; an attached Aura qualifies only if the creature's
  controller controls it. This prepares the filter for future Aura cards; it
  does not mark those unbuilt cards implemented.
- Built The Reunion from the graveyard at instant speed: pay {3} and sacrifice
  a modified creature you control as costs, then return Sephiroth tapped.
  Countering the ability does not refund costs. Activated abilities capture
  their source object identity, so exiling and returning the card to the
  graveyard in response cannot make the old ability return the new object.
- Browser and terminal counter prompts name cell counters and allow choosing
  none. AI can use Reunion and evaluate its sacrifice; optional cell counters
  on opponents' creatures can be declined. Generic counter badges and token
  separation already recognize the new counter kind.
- Sixty-six scenarios cover 2, 3 and 4 players, optional counters and targeting,
  counter persistence, additive stats, base-setting timestamps, affected groups,
  zones and identity, instant timing, sacrifice costs, counters and AI choices.
- Validation passed: type-check, all 1,029 tests in 53 files, and production
  build. The existing Vite large-bundle warning remains. Twelve Commander fuzz
  games (seeds 379-390) finished with no invariant failures or action-limit
  timeouts. Follow-up card/copy/token and data-validation checks also passed.
- Browser playtest: selected a Soldier as the attack-trigger target, passed
  priority, then chose and confirmed the cell counter. It became 7/5; a second
  Soldier with a +1/+1 counter and Behemoth Sledge became 10/8. No browser
  warnings/errors. Screenshot saved in this chat's outputs; temporary QA sources
  removed before the production build.
- Rules checked against [Wizards' FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes),
  Sephiroth and Red XIII: base-setting effects precede additive modifiers,
  and Equipment/counter/Aura control determine whether a creature is modified.

293 of 320 distinct precon cards are built; 27 remain. Limit Break is 97/100,
Revival Trance 88/100, Counter Blitz 94/100, Scions & Spellcraft 91/100.
Continue after the user's push/proceed checkpoint.

### Sublime Epiphany: five modes and individual ability targets

- Built all five modes: counter a spell, counter an activated/triggered ability,
  return a nonland permanent, copy your creature, and have a target player draw.
  Choose any nonempty subset once each for {4}{U}{U}. Effects run in printed
  order. Losing one target does not cancel the remaining legal modes; losing
  every target prevents resolution. Uncounterable spells remain on the stack.
- Added ability targets identified by their stack item, independently of the
  source permanent or its zone. Countering one removes only that ability:
  costs remain paid, its source remains where it is, and another ability from
  the same source still resolves. Mana abilities are unavailable as targets
  because they do not use the stack. Legal actions, AI scoring, narration and
  the browser target picker understand the new target kind.
- Stack abilities highlight as legal targets and can be selected by mouse,
  Enter or Space. Multimode spells now offer individual checkboxes and a
  confirmation button instead of listing every combination. Modes without
  available targets are disabled; confirmation requires a legal combination.
  Chosen spell modes remain visible on the scrollable stack during responses.
- Shared mana planning now caches equal costs, Equipment restrictions and
  excluded payment creatures within a single unchanged decision. Target scores
  and equivalent convoke/improvise payment choices are reused across mode/target
  combinations. Escalate-only creature scans are skipped for ordinary casts.
  Caches are recreated for each new decision.
- Forty-two scenarios cover 2, 3 and 4 players, all 31 mode combinations in
  each player count through both engine and human play enumeration, exact costs,
  target restrictions, printed order, copied creature entry triggers, partial/all invalidation, uncounterable spells,
  activated and triggered abilities, same-source ability identity, and AI.
- Full-game regression cases report each bot/player-count combination separately,
  preserving the two-minute budget per game, 30,000-action bound and invariant
  checks. The seeded four-player AI and random games finish without rule errors.
- Validation passed: type-check, all 963 tests in 52 files, and production
  build. The existing Vite large-bundle warning remains. Thirty Commander fuzz
  games (seeds 349-378) completed with no invariant failures or action-limit
  timeouts.
- Browser playtest: selected counter-spell, counter-ability and draw modes;
  targeted Ultimate Magic: Holy, Mind Stone's draw ability and yourself.
  Passing priority countered both stack objects and drew Island. Mind Stone's
  sacrifice cost stayed paid. The real board showed an empty stack and the
  drawn card. No browser warnings/errors. Mode picker and resolution screenshots
  are in this chat's outputs; temporary QA sources removed before the build.
- Rules checked against [Wizards' release notes for Sublime Epiphany](https://magic.wizards.com/en/news/feature/reality-fracture-release-notes):
  distinct modes, printed order, independent remaining targets and only
  activated/triggered abilities already on the stack (excluding mana abilities).

292 of 320 distinct precon cards are built; 28 remain. Limit Break is 96/100,
Revival Trance 88/100, Counter Blitz 94/100, Scions & Spellcraft 91/100.
Continue after the user's push/proceed checkpoint.

### Interceptor, Shadow's Hound: returning tapped and attacking

- Built Interceptor's printed menace, its menace grant to Assassins you control,
  and its graveyard trigger. Attacking with one or more legendary creatures
  produces one trigger, and returning the Hound requires paying {2}{B} on
  resolution. Other players' attacks and copies outside the graveyard do not
  trigger it. Leaving and reentering the graveyard makes it a new object that
  the original trigger cannot return.
- Added a non-target defending-player choice during resolution in multiplayer
  games. The Hound enters tapped and attacking the chosen opponent; another
  opponent may be chosen even if no original attacker attacks them. The choice
  yields no priority window. A conceded defender is removed from the options.
  Browser controls, terminal controls, legal actions and bots support it.
- Entering attacking emits its own event rather than AttackDeclared: it does
  not retrigger attack-declaration abilities or pay attack-declaration taxes.
  The chosen player can block normally, including Interceptor's menace
  requirement, and an unblocked Hound deals its four combat damage.
- Separated subtype additions (layer 4) from ability/stat evaluation so a static
  ability can safely filter by creature type. This includes granted types:
  Reaper's Scythe makes its equipped creature an Assassin before Interceptor
  checks whether that creature receives menace. Phasing, detachment and source
  removal update the bonus immediately.
- Fifty-one scenarios cover 2, 3 and 4 players, costs, optional payment, source
  zones and identity, original attacker removal, menace, damage, Propaganda,
  granted creature types, defender selection, invalid choices and concessions.
- Validation passed: type-check, all 918 tests in 51 files, and the production
  build. The existing Vite large-bundle warning remains. Thirty Commander fuzz
  games (seeds 319-348) completed with no invariant failures or action-limit
  timeouts.
- Browser playtest used the real Game UI in a prepared three-player position:
  Bugenhagen attacked Bot1; selected Attack Bot2 for Interceptor; passed priority
  through both defending players' blocker decisions. Bot1 lost one life, Bot2
  lost four, and the Hound appeared tapped with its Bot2 attack marker. No
  browser warnings/errors. Screenshots saved in this chat's outputs; temporary
  QA sources removed before the production build.
- Rules checked against [Wizards' FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes),
  Interceptor: choose what it attacks as it returns; entering attacking does
  not trigger abilities that require declaring an attacker. The current engine
  supports attacking players; planeswalker/battle combat remains outside its
  supported card types, as before.

291 of 320 distinct precon cards are built; 29 remain. Limit Break is 96/100,
Revival Trance 88/100, Counter Blitz 94/100, Scions & Spellcraft 90/100.
Continue after the user's push/proceed checkpoint.

### Summoning Materia: library casting and granted mana

- Built Summoning Materia: equip {2}, +2/+2 and vigilance for the equipped
  creature, and its separate tap ability for one green mana. The granted
  ability belongs to the creature and respects summoning sickness/haste. It
  does not inherit the creature's printed mana amount, delayed counter effect,
  or other mana extras. Mana menus distinguish a granted ability by its source.
- Its controller can privately look at the top card of their library at any
  time, including while unattached or without priority. While attached to a
  creature, it also permits casting creature spells from that top position.
  Normal costs and timing remain; artifact creatures, flash and X costs work.
  Noncreatures, lands, lower library cards and hand-only abilities are excluded.
- Added library casting to spell enumeration and spell provenance, and granted
  mana choices to the engine, shared auto-tapper/AI and browser payment flow.
  The same creature cannot be counted twice through multiple Equipment or its
  own mana abilities. Control, source removal, detachment and phasing are checked.
- Views expose only the owner's current permitted top card; opponents and
  spectators receive neither that card nor a top-card identity. The browser
  labels the preview Top of library, even when it cannot be cast. It is not
  counted as part of the hand. The next top appears after the atomic action
  finishes; casting/payment does not expose an intermediate top card.
- Forty-five scenarios cover 2, 3 and 4 players, equip and vigilance, visibility,
  costs/timing, mana, source/control changes, haste, phasing, bots, and library
  creature casting. Type-check, all 867 tests in 50 files, and production build
  passed. Existing Vite large-bundle warning remains. Thirty Commander fuzz games
  (289-318) finished with no invariant failures or action-limit timeouts.
- Browser playtest: saw Bugenhagen on top, selected it, tapped the equipped 3/3
  Soldier for green to finish payment, passed priority and resolved Bugenhagen.
  The next Island appeared in the library preview; hand remained empty. No
  browser console errors. Temporary QA sources were removed and a preview saved
  with this chat's outputs.
- Rules checked against [Wizards' FINAL FANTASY release notes](https://magic.wizards.com/en/news/feature/final-fantasy-release-notes),
  Summoning Materia: private access without priority, normal costs/timing, and
  waiting until a cast or activation finishes before inspecting a changed top.

290 of 320 distinct precon cards are built; 30 remain. Limit Break is 96/100,
Revival Trance 87/100, Counter Blitz 94/100, Scions & Spellcraft 90/100.
Continue after the user's push/proceed checkpoint.

### Reported hand-size bug: discard during cleanup

- Fixed the missing maximum-hand-size rule. A player may draw above seven
  during a turn, then must choose exactly the excess cards to discard during
  their own cleanup. No automatic truncation or opponent-turn discard. Thought
  Vessel now removes its controller's maximum while it is on the battlefield;
  tapping it does not disable the ability, but phasing out or leaving does.
- Cleanup discards are a turn-based action, with no response window. Damage
  removal and end-of-turn effects then finish together, including damage on
  phased-out permanents. State-based actions/triggers can give cleanup priority;
  another cleanup begins after everyone passes with an empty stack. Tested a
  Walking Ballista dying as its temporary toughness ends, Morbid Opportunist
  drawing an eighth card, and a second cleanup requiring one more discard.
- Reused the card-selection controls for explicit player choices and AI/terminal
  discards. Opponents see the count to discard without candidate hand identities.
  The hand counter shows count/limit (or infinity), with a cleanup tooltip.
  Selected hand cards say Discard, Chosen or Bottom according to the decision.
- Narrow screens now place the player header above a horizontal hand strip.
  Selecting from eleven cards no longer scrolls the entire table sideways.
- Thirty-six focused scenarios passed across 2, 3 and 4 players. Full check:
  type-check, all 822 tests in 49 files, and production build passed. The
  existing Vite large-bundle warning remains. Thirty Commander fuzz games
  (259-288) finished with no invariant failures or action-limit timeouts.
- Browser playtest: eleven cards prompted four discards; selecting four and
  confirming left seven in hand and four in the graveyard, then advanced the
  turn. Correct Discard badges and 7/7 display verified. No console errors.
  Temporary QA sources were removed; a result preview is in this chat's outputs.
- Rules checked against [Wizards' September 25, 2026 Comprehensive Rules](https://media.wizards.com/2026/downloads/MagicCompRules%2020260925.txt),
  402.2 and 514.1-514.3a. Removed the obsolete cleanup/hand-size backlog entries.

This checkpoint prioritizes the reported playtest bug. Card progress remains
289/320 complete, with 31 still to build after the next push/proceed checkpoint.

### Relic of Legends: mana costs that tap another creature

- Built both Relic of Legends abilities. Its ordinary tap ability makes one
  mana of any color. The separate ability taps an untapped legendary creature
  you control, makes one mana immediately, and does not use the stack or target
  that creature. The Relic can already be tapped; summoning sickness does not
  prevent the creature from paying this cost.
- Added an explicit creature payment to mana actions and a shared candidate
  check. Legendary creatures must be untapped, controlled, on the battlefield,
  and phased in. Ownership does not matter; phased-out mana sources are also
  excluded from ordinary mana menus and the auto-tapper.
- Shared AI/browser/terminal payment planning supports Relic payments, including
  paying a filter land first. Multiple Relics or a creature's own mana ability
  cannot spend the same creature twice. Creatures reserved for convoke,
  improvise, or escalation are excluded from automatic mana payments.
- Browser controls choose the creature first, then its mana color. Spent
  creatures disappear from the choices. Choice menus use a responsive grid;
  fixed the narrow-screen flex wrapping that pushed choices out of the prompt.
  The summoning-sickness tooltip now refers to tap/untap-symbol abilities,
  rather than saying the creature cannot be tapped at all.
- Forty-eight scenarios cover 2, 3 and 4 players. Final type-check, all 786
  tests in 48 files, and production build passed. The existing Vite large-bundle
  warning remains. Sixty Commander fuzz games (199-258) passed without invariant
  failures or action-limit timeouts; the final thirty followed the convoke fix.
- Browser playtest: a tapped Relic tapped summoning-sick Tifa for blue, removed
  her from the menu, then tapped Bugenhagen for red. No console errors. At the
  actual 319px viewport all five color buttons and Cancel fit within the screen.
  The desktop viewport override did not change the host's actual narrow view,
  so this playtest does not claim desktop-width visual verification. Override
  was reset and temporary QA sources removed. A chooser preview is in this
  chat's outputs.
- Rules checked against [Wizards' Dominaria United release notes](https://magic.wizards.com/en/news/feature/dominaria-united-release-notes-2022-08-26),
  Relic of Legends rulings, including using a newly controlled creature.

289 of 320 distinct precon cards are built; 31 remain. Limit Break is 95/100,
Revival Trance 87/100, Counter Blitz 94/100, Scions & Spellcraft 90/100.
Continue after the user's push/proceed checkpoint.

### Coveted Jewel: unblocked attackers and control changes

- Built Coveted Jewel's entry draw, tap for three mana of one chosen color,
  and unblocked-attacker trigger. The trigger waits until blockers have been
  declared, uses the stack before damage, and fires once for the attacking
  player even if several creatures are unblocked. Blocked attackers do not
  qualify, including ones that can trample through later.
- Resolution draws three for the captured attacking player, gives that player
  control of the Jewel, and untaps it. Changing control does not cause another
  entry trigger. Source removal does not stop the draw; a Jewel that leaves
  and returns is a new object and is neither stolen nor untapped by the old
  trigger. The attacking player's identity survives its creature leaving.
- Fixed mana-action enumeration and the shared auto-tapper to find controlled
  permanents across all owners' battlefield lists. The new controller can use
  acquired mana rocks immediately; their former controller cannot. Mana menus
  show the actual amount, such as {U}{U}{U} for the Jewel.
- Thirty-nine focused scenarios cover 2, 3 and 4 players. Full validation:
  type-check, all 738 tests in 47 files, and thirty Commander fuzz games
  (169-198) passed with no invariant failures or action-limit timeouts.
  Production build passed; the existing Vite large-bundle warning remains.
- Browser playtest: passed priority to resolve the trigger, saw three cards
  drawn and the Jewel change sides, then tapped it for three blue mana before
  damage. No browser console errors. Temporary QA sources were removed.
- Rules reference: [Wizards' Commander 2018 release notes](https://magic.wizards.com/en/news/feature/commander-2018-edition-release-notes-2018-07-27),
  Coveted Jewel rulings; Comprehensive Rules 509.3g (September 25, 2026).
  Current games are free-for-all with one active attacker controller;
  simultaneous-trigger ordering remains in the general rules backlog.

288 of 320 distinct precon cards are built; 32 remain. Limit Break is 95/100,
Revival Trance 87/100, Counter Blitz 94/100, Scions & Spellcraft 89/100.

### User-requested combat damage and token displays

Validation: type-check, all 699 tests, and production build passed. The existing
Vite large-bundle warning remains. Thirty Commander fuzz games passed (139-168).

- Normal creatures with marked damage show their remaining damage capacity in
  red with a "left" label; a separate badge shows damage marked. This changes
  the display, not actual toughness or lethal-damage calculations. The inspector
  now shows current actual power/toughness, including counters and effects,
  and explains marked damage. Indestructible creatures keep their actual P/T
  display and still show marked damage; indestructible is not damage prevention.
- The display uses damage actually recorded by the engine, so shield prevention
  or damage converted to counters does not reduce it. The red state lasts until
  damage is removed, normally cleanup. References checked: Comprehensive Rules
  120.3e, 120.6, 514.2 and 702.12b (September 25, 2026).
- Tokens: six or more identical plain tokens share a display card with a count
  at its upper right. Five or fewer remain individual. Modified tokens, tokens
  with keywords/abilities, counters, damage, attachments, combat roles, active
  continuous effects, or different readiness/ownership stay separate.
- Every token retains its engine ID. Click or keyboard-activate a stack to
  expand its members; "Stack tokens" groups eligible members again. Stacks
  unfold automatically for targeting, payments, and combat choices. Manually
  positioned tokens are preserved individually.
- Eighteen grouping scenarios cover 2, 3 and 4 players, the exact threshold,
  modified tokens, printed keywords/abilities, ownership/readiness, and the
  preservation of all individual engine objects and creature counts.
- Browser playtest: a 4/4 with 2 damage displayed 4/2 left; an indestructible
  4/4 with 7 marked retained 4/4; shield-prevented damage left a 2/2 unchanged.
  Cleanup restored the ordinary display and removed damage badges. A stack of
  eight Soldiers expanded, regrouped, unfolded during Program's recipient
  choice, and regrouped the remaining six after two gained counters. The token
  with a counter and the token granted flying stayed separate throughout.
- Temporary QA entries were removed after testing. Saved previews are in this
  chat's outputs. Browser logs only retained the earlier temporary QA file's
  hot-reload teardown error, with no new application runtime errors.

### Modal combat trigger: SOLDIER Military Program

- Built SOLDIER Military Program: choose one mode as its beginning-of-combat
  trigger goes on the stack, or choose both when you control a commander on
  the battlefield. A commander in the command zone does not qualify; an
  opponent's commander you control does. The selected modes remain fixed if
  the source or commander leaves before resolution, and resolve in printed order.
- Its counter mode chooses zero, one or two distinct Soldiers on resolution.
  It does not target. The Soldier token made by the first mode can be chosen;
  Cloud is a Soldier too. Hardened Scales applies once per recipient.
- Added modal-trigger decisions to the engine, browser, legal-action list,
  AI and terminal client. Selected modes are public on the stack. Illegal
  modes with unavailable mandatory targets are omitted; if no mode is legal,
  the trigger is removed. Concession repairs the pending decision.
- Thirty-three scenarios cover 2, 3 and 4 players, mode validation, response
  windows, controller/zone conditions, optional recipients, shroud, Scales,
  extra combats, source removal, legal modes, bots and public views.
- Checked Comprehensive Rules 603.3c and 700.2 against Wizards' September 25,
  2026 rules: modes are announced on placement and duplicates are not allowed.
- Browser playtest used a temporary prepared Commander position and the real
  board/session/engine. Selected both modes, then selected the new Soldier and
  Cloud: the board showed 2/2 and 5/5 respectively, each with one counter.
  No browser errors were reported. The QA entry files were removed afterwards.
  A screenshot is saved with this chat's outputs. Ordinary viewport capture
  timed out; full-page capture succeeded.

287 of 320 distinct precon cards are built; 33 remain. Limit Break is 95/100;
Revival Trance 87/100, Counter Blitz 94/100, Scions & Spellcraft 88/100.
Thirty Commander fuzz games (seeds 139-168) finished with zero invariant failures
or action-limit timeouts. The Starter Kit and tutorial remain in the full checks.
Continue with the remaining cards after the user's push/proceed checkpoint.

### Priority controls and the next card checkpoint

- Full control now pauses whenever you receive priority, even with no playable
  cards or while your own spell is on the stack. Previously the empty-play-list
  condition auto-passed before the full-control setting could take effect.
- Turn-track buttons toggle persistent priority stops for this game, on any
  player's turn; diamonds mark selected stops. They never jump to a step or
  skip another player's priority. Turn-based actions happen before the pause.
- The track distinguishes the active turn from the priority owner or decision
  maker. Main-phase and stack buttons now say "Pass priority" and explain
  consecutive passes; they no longer promise to end the turn or resolve a spell
  immediately. Tutorial tips use the same wording. Non-main steps no longer
  suggest that a land can be played there.
- Reference checked: Comprehensive Rules 117.3a-d and 117.4 (September 25, 2026),
  https://media.wizards.com/2026/downloads/MagicCompRules%2020260925.txt.
- Browser review: four-player Commander, upkeep/draw stops, full-control toggle,
  passing priority, settings and the priority owner at 1280x800 and 390x844.
  The narrow prompt wraps above its buttons. No browser console errors were
  reported. Four-player opponent panels remain cramped on phones and need a
  separate layout pass; this change improves the priority controls.
- Validation: type-check, all 648 tests, and production build passed. Vite still reports its existing large JavaScript bundle warning.
- Eighteen new session scenarios cover 2, 3 and 4 players: no-play pauses,
  both players' turns, stop removal, normal auto-passing, drawing before priority,
  each opponent's response window, and responding to your own spell.
- After this commit's push/proceed checkpoint, return to the remaining precon
  cards. Progress is still 286/320 built, 34 remaining. The frontend and known
  engine-rules backlog does not replace card completion.
- The user requested current purchased credits, remaining usage allowance and
  available reset credits after every commit; query them fresh rather than
  storing account balances in the repository.

### Arcane frontend foundation and commander artwork

- Added Poly Haven's CC0 Rock 01 diffuse texture locally (1K, 688,083 bytes),
  with source, download URL, and license recorded in
  `packages/client/public/textures/README.md`. No runtime texture-host dependency.
- Applied dark stone, blue crystal light, gold borders, and serif menu headings;
  rules text and numbers retain the readable interface font. Added keyboard
  focus outlines and a narrow-screen commander grid.
- Removed forced 16:9 cropping from deck and commander artwork. Images retain
  their natural ratio and cannot shrink inside flex layouts. Scoped commander
  image rules to the direct artwork child so mana symbols stay 12 by 12 pixels.
- Exposed commander selection with aria-pressed. No gameplay rules changed.
- Browser review: desktop and 390px-wide commander picker; all eight commanders'
  loaded artwork measured 182 by 133px against 626 by 457px source artwork on
  desktop (rounding only). At narrow width, Cloud/Tifa measured 163 by 119px.
  Started a Commander game with Tifa, kept a hand, played Mountain, checked
  settings and returned to the menu. No browser console errors were reported.
- Validation: type-check, all 630 tests, and production build passed. Vite still
  reports its existing large JavaScript bundle warning. The broader controls,
  animation, and MTG rules backlog remains in `frontend-roadmap.md`.

### Casting support: Banon and Inspiring Statuary

- Banon's Pray permission casts one eligible creature from your graveyard on
  each of your turns: it must have arrived there this turn from a zone other
  than the battlefield. Arrival history is recorded on zone changes. Normal
  casting costs and timing still apply. The permission is tracked per permanent,
  so Banon and Edgar can each grant a cast; the board labels which one is used.
- Banon's attack trigger offers its {1} plus discard cost, refuses acceptance
  without a card to discard, and asks which card to discard before drawing.
- Inspiring Statuary grants improvise to nonartifact spells. Untapped artifacts,
  including Statuary itself and summoning-sick artifact creatures, can each pay
  for one generic mana. Treasure can be tapped without being sacrificed.
- Improvise combines with the existing cost helpers without tapping a permanent
  twice. The board and bots reserve the chosen artifacts when planning mana,
  show improvise choices, and account for artifacts when offering X values.
- Thirty new scenarios cover 2, 3 and 4 players, independent graveyard permissions,
  mandatory cost payment, timing, generic-only improvise payment, and auto-tap.

286 of 320 distinct precon cards are built; 34 remain. Validation: type-check,
all 630 tests, and the browser production build passed. Thirty additional
Commander fuzz games (seeds 109-138) completed with no invariant failures or
action-limit timeouts.

### Requested frontend and rules work; commit checkpoint

The user wants an arcane fantasy presentation inspired by Hearthstone, MTG Arena,
and Dueling Nexus, with its own identity: dark stone, engraved gold, crystal light,
readable card art and controls, and event-driven magical effects. See
`frontend-roadmap.md` for the initial source/reference review and rules backlog.
The existing rules simplifications must be audited against Wizards' rules;
visual polish must preserve legal choices, hidden information, and priority.

After every commit, stop and report it. The user will push and then say
**proceed** before the next group or frontend implementation stage begins.

### Counter distribution and ability targets: three more precon cards

- Forgotten Ancient gets an optional +1/+1 counter for any player's spell.
  At upkeep, its controller may distribute any number of its counters among
  other creatures, including opponents' creatures. Choices are collected before
  counters move, with one placement per recipient so Hardened Scales applies
  once to that recipient's allocation. The board shows remaining counters;
  the bot prefers its own creatures.
- Estinien Varlineau gets a counter and temporary flying for your noncreature
  spells. Combat-damage history records distinct opponents damaged by Estinien
  or any Dragon. Its second-main-phase trigger draws and loses that much life.
  History resets each turn and distinguishes successive objects when a physical
  card leaves and returns.
- Professor Hojo discounts your first activated ability targeting your creature
  on your turn. Activations before Hojo enters still count toward that first
  ability. Becoming the target of an activated ability triggers its draw once
  each turn, including when an opponent activates the ability.
- Thirty-three new scenarios cover 2, 3 and 4 players, voluntary choices,
  batch counter placement, immutable input state, turn history, and Hojo's timing.

284 of 320 distinct precon cards are built; 36 remain. Validation: type-check,
all 600 tests, and the browser production build passed. Thirty additional
Commander fuzz games (seeds 79-108) completed with no invariant failures or
action-limit timeouts.

### Commander regression checks after the graveyard/library group

- Expanded Terra, Tidus, Y'shtola, Tifa and G'raha Tia's ability scenarios
  across 2, 3 and 4 players.
- Added 24 integration scenarios using the exact precon decklists: every
  printed and alternate commander is cast from the command zone, destroyed,
  returned to the command zone, checked for the additional {2} tax, and recast.
  Each checkpoint checks game-state invariants; all eight choices are built.
- The Detour scenario explicitly supplies Altered Ego's printed uncounterability
  as a fixture; Altered Ego's copy ability remains unbuilt.
- Validation: type-check and all 567 tests passed. Commander fuzz seeds 1-78
  completed with zero invariant failures and zero action-limit timeouts. The
  browser production build also passed after the engine and UI changes.

These checks cover the implemented commander paths, not every possible rules
interaction. The 39 remaining precon cards and the known simplifications in
`decisions.md` still need work before all four decks can be called complete.

### Graveyard and library choices: four more precon cards

- Rejoin the Fight mills three, then each opponent chooses a different creature
  card from the caster's graveyard, starting with the next opponent in turn order.
  The chosen cards return after every opponent has chosen; empty choices are skipped.
- Promise of Loyalty makes each player keep one creature with a vow counter and
  sacrifice the rest. That creature cannot attack the caster while the counter
  remains. Removing the last vow ends the restriction; moving or adding another
  vow does not transfer or restart it. The AI and board respect the restriction.
- Endless Detour targets a spell, nonland permanent, or graveyard card. Its owner
  chooses top or bottom of their library. Moving a spell this way does not counter it.
- Combustible Gearhulk's targeted opponent chooses whether the controller draws
  three or mills three and deals the milled cards' total mana value in damage.
- Browser controls and bot choices cover the new decisions. Eighteen scenarios
  cover 2, 3 and 4 players, including distinct selections, empty graveyards, vow
  removal, AI attacks, and moving an uncounterable spell off the stack.

281 of 320 distinct precon cards are built; 39 remain. Validation: type-check,
523 tests, browser production build, and 30 Commander fuzz games passed.

### Fix: phased-out Equipment and a dying creature

The Commander fuzz (seed 99, 4 players) found Equipment left attached to a
creature in the graveyard: Clever Concealment phased out only the
Equipment, and phased-out permanents aren't in the battlefield list, so
when the creature died nothing unattached them. Leaving the battlefield now
also unattaches phased-out attachments (they phase in unattached). Test in
`precon-equipment-2.test.ts`.

### Board: clicking your own permanents fixed; attachments move with their creature

- **Fixed:** clicking your own nonland permanents did nothing (choosing
  them as targets, e.g. for Rosa's trigger, picking attackers, using their
  abilities). Drag-and-drop captured the pointer as soon as you pressed, so
  the click went to the drag wrapper instead of the card. A drag now follows
  the pointer with window listeners, so clicks reach the card and fast drags
  still work. Checked with real mouse clicks in the browser.
- Equipment (and later Auras) attached to a creature are drawn with it as
  one unit, tucked behind and peeking out to the right, and move with it
  when you drag it. The grouping follows what's attached right now: re-equip
  it or have an effect move it and it joins the new creature; unattach it
  and it's its own card again.

### Equipment and one-offs (C2, step 15)

`npm run check` passed after pulling (492 tests). New engine pieces:

- **Base power and toughness** ("has base power and toughness 7/7", rule
  613.4b), applied before other changes; "can't be blocked by creatures with
  power 2 or less"; a second, cheaper equip ability for legendary creatures
  (`equipLegendary`).
- Abilities an Equipment grants: triggers on the Equipment can now target
  the equipped creature (`EquippedCreature`), and an EachMatching static
  ability can work only while it's attached (`conditions: ['attached']`)
  and leave out the equipped creature (`equippedBySource: false`, "other
  commanders you control").
- "Opponents can't cast spells during your turn" (Conqueror's Flail),
  colors among your permanents, artifacts your opponents control.
- "Whenever you draw your third card each turn" (`nthDrawThisTurn`). The
  engine now counts draws per turn, and opening hands no longer count toward
  the first turn.
- "Whenever an opponent activates an ability of an artifact they control"
  (`AbilityActivated`, mana abilities included) and "that player".
- "Exile this" as a cost, "Sacrifice a creature. If you do, ..."
  (`ifSacrificed`), an exiled card's mana value, and "until you exile another
  card with this" (Furious Rise).

10 precon cards built (`packages/bots/test/precon-equipment-2.test.ts`):
Wrecking Ball Arm, Conformer Shuriken, Conqueror's Flail, Dancer's Chakrams,
Astrologian's Planisphere, Phoenix Down, Yuna's Decision, Cait Sith,
Furious Rise and Avalanche of Sector 7. 277 of 320 distinct precon cards are
now built; 43 to go.

## 2026-10-22

### Extra costs and random choices (C2, step 14)

- **Kicker** and **multikicker**: `kicks` on the `CastSpell` action. Kicker
  is paid once ("Cast Rite of Replication, kicked"); multikicker is offered
  as many times as your mana could pay (at most 6). Spells check
  `if: 'kicked'` / `'notKicked'`, and a permanent can enter with a counter per
  kick (Everflowing Chalice's charge counters; its mana ability adds one {C}
  per counter).
- **Escalate** (Collective Effort): `tapCreatures` on the action, one
  untapped creature you control per mode beyond the first.
- **Tiered** (Cloud's Limit Break): each mode has its own extra mana cost
  (`modeCosts`).
- **"Choose one at random"** triggers (`randomModes`): the mode is picked
  with the game's seeded random numbers as the ability triggers, and only
  that mode's targets are chosen.
- **Fight**, "discard your hand", "each creature target player controls",
  effects that last "for as long as you control" the source, and a target
  filter for "mana value equal to that spell's mana value".

8 precon cards built (`packages/bots/test/precon-kicker.test.ts`): Rite of
Replication, Everflowing Chalice, Collective Effort, Cloud's Limit Break,
Umaro, Summon: Magus Sisters, Thancred Waters and Krile Baldesion. 267 of 320
distinct precon cards are now built; 53 to go.

### Keywords and casting from the graveyard (C2, step 13)

`npm run check` passed on this computer before starting (463 tests). New
engine pieces, each in MTG terms:

- **Ward {N}** (`ward` on a card, or a static ability granting it): an
  opponent's spell or activated ability that targets the permanent costs {N}
  more; an opponent's triggered ability can't target it.
- **Convoke** and **delve**: `convoke` / `delve` lists on the `CastSpell`
  action. Each convoking creature pays one mana of its color, or {1}; each
  delved card pays {1}. The legal list offers 1, 2, 3... creatures (not ones
  that make mana) or cards, and the board shows each as its own way to cast
  ("Cast, tapping 2 creatures (convoke)").
- **Phasing**: phased-out permanents leave the battlefield list (they're in
  `phasedOut` on the player, still `zone: 'battlefield'`) with their state,
  Equipment phases with its creature, and they phase in at their
  controller's next untap step. The board shows a "Phased out" pile.
- **Connive**, **look at the top N, put K into your hand** (a `chooseCards`
  with purpose `hand`; the chooser sees the cards, nobody else does).
- **Casting from the graveyard**: blitz (an alternative cost with a discard,
  haste, "when this dies, draw a card", sacrificed at the end step; Sabin can
  only be cast from the graveyard this way), Edgar's once-a-turn artifact
  casting (enters tapped), and a per-card permission (`castPermission`) for
  "you may cast target card from your graveyard" (free with Torrential
  Gearhulk; exiled afterwards). Spells cast from a graveyard can be cheaper
  (Emet-Selch).
- **Unearth** (an ability that works from the graveyard), **rebound** (exiled
  as it resolves when cast from hand; free to cast during your next turn),
  "pay N life" in activated-ability costs, "if this spell was cast from your
  hand", "whenever one or more opponents lose life", and counts of artifacts
  and the greatest mana value among them.

11 precon cards built (`packages/bots/test/precon-keywords.test.ts`):
Bronze Guardian, Hraesvelgr of the First Brood, Clever Concealment, Lethal
Scheme, Dig Through Time, Priest of Fell Rites, Sabin, Transpose, Edgar,
Emet-Selch of the Third Seat and Torrential Gearhulk. 259 of 320 distinct
precon cards are now built; 61 to go (mostly copies, Vehicles, Auras,
Adventures, ninjutsu, the monarch, escalate/kicker and one-offs). The
simplifications are listed in [decisions.md](decisions.md).

### Where the previous session stopped (2026-10-22)

Committed before the last full check finished, at the user's request. Last
results: the foretell batch passed both 300-game fuzz runs; `npm run check`
had one timeout in `packages/bots/test/fuzz.test.ts` (random bots, 64s
against a 60s limit) because random bots now have more choices. The limit
is now 180s; rerun `npm run check` first on the next computer. The card
flights and the sectioned exile list were checked in the browser only
briefly (the pane wasn't always drawing). Next card steps: the 72 unbuilt
precon cards are mostly copies, Vehicles, Auras, ward, convoke, delve,
ninjutsu, blitz, unearth, casting from the graveyard, and one-offs.

### Cards fly between zones

When a card changes zones (cast, resolved, died, exiled, drawn, bounced,
foretold) a copy of it flies from where it was to where it went, so players
can follow what happened and see effects resolve; the real card appears as
the copy lands. Hidden cards (an opponent's draws, foretold cards) fly face
down. The board marks cards with `data-card` and zones with `data-pile`;
`packages/client/src/components/Flights.tsx` does the rest. Respects
"reduce motion", and a timer reveals the card even if the page isn't being
drawn (a background tab).

### Foretell, and an exile list that explains itself (C2, step 12)

Foretell (rule 702.143): during your turn, pay {2} to exile a card from your
hand face down (the `Foretell` action; on the board it's a choice on the
card, "Foretell ({2}; cast later for ...)"). From your next turn on you can
cast it from exile for its foretell cost. A foretold card is hidden from
opponents (the view leaves it out; the pile shows a card back) and the log
only says that a card was foretold. Spells can check "if this spell was cast
from exile". Also new: "prevent all damage that would be dealt to you this
turn", "for each opponent, choose an artifact or land they control; destroy
it", and the greatest power among your creatures. The AI doesn't foretell yet
(it casts these cards normally).

Clicking an exile pile now sorts the cards by what they're doing there, in
MTG terms: "Cast from exile" (cards you may cast right now, with how long:
"until end of turn", "until the end of turn N", "while you control X"; click
one to cast it), "Foretold", face-down cards, cards exiled until a permanent
leaves (naming it), and "Exiled". Once a card's permission ends it is just
exiled. Headings only appear when more than one kind is there. "You may play
it until ..." now lasts through the end of that turn, not only that turn.

3 precon cards built (`packages/bots/test/precon-foretell.test.ts`): Ultimate
Magic: Holy, Ultimate Magic: Meteor and Lifestream's Blessing. 248 of 320
distinct precon cards are now built; 72 to go.

### Counterspells and attack taxes (C2, step 11)

Spells on the stack can now be targeted (`TargetSpell`) and countered
(`Counter`): a countered spell goes to its owner's graveyard, or exile if
it was cast with flashback, and "can't be countered" spells stay. On the
board, click the spell in the stack panel to target it; the AI counters an
opponent's spell when it scores well.

Attack taxes: "creatures can't attack you unless their controller pays {2}
for each" (Propaganda, and Summon: Yojimbo until your next turn). The tax is
paid as attackers are declared, so mana abilities work while declaring. The
board taps for it automatically and says what attacking each player costs;
the AI taps for it or leaves out attacks it can't pay for. Also new: "any
of" filters ("artifact, enchantment, or tapped creature") and tokens created
for the target player ("its controller creates two Treasure tokens").

3 precon cards built (`packages/bots/test/precon-interaction.test.ts`): An
Offer You Can't Refuse, Propaganda and Summon: Yojimbo. 245 of 320 distinct
precon cards are now built; 75 to go.

### Sagas (C2, step 10)

Sagas work (rule 714): a lore counter as one enters and as each of your
precombat main phases begins, a chapter ability for each chapter reached
(`when: 'Chapter'`, `chapters: [2, 3]`), and the Saga is sacrificed once its
final chapter has resolved (`saga`: the final chapter number). Proliferate
adds lore counters too. Lore counters show as a badge on the board. Also new:
"can't block this turn", and returning each opponent's creature with the
greatest mana value.

3 precon cards built (`packages/bots/test/precon-sagas.test.ts`): Summon:
Kujata, Summon: Ixion and Summon: Valefor (242 of 320 distinct precon cards
built; 78 to go). The other four Summons need more:
Yojimbo (an attack tax), Magus Sisters (random modes), Good King Mog XII (a
delayed copy trigger) and Esper Valigarmanda (casting exiled cards).

### Alternate commanders and one-offs (C2, step 9)

Both alternate commanders are built. Tifa, Martial Artist: melee, and when
creatures with power 7 or greater connect, untap your creatures and take an
additional combat phase (only after the first combat of the turn). G'raha
Tia: pay life equal to a noncreature spell's mana value for a Hero with that
many counters, once each turn once paid (declining keeps it available).

New engine pieces: extra combat phases, melee, triggered costs paid in life
equal to a spell's mana value, evolve, explore, "whenever a +1/+1 counter is
put on this", mana per counter, static abilities that work from the
graveyard (Anger), "creatures your opponents control enter tapped", "each
other opponent", every card in every graveyard, and "it deals that much
damage".

12 precon cards built (`precon-commanders.test.ts`,
`precon-oneoffs.test.ts`): Tifa, G'raha Tia, Stitcher's Supplier, Authority
of the Consuls, Rise of the Dark Realms, Shelinda, Auron, Gyre Sage, Fathom
Mage, Path of Discovery, Anger and Vincent. 239 of 320 distinct precon cards
are now built (Counter Blitz 83/100, Limit Break 79, Revival Trance 79,
Scions & Spellcraft 75); 81 to go.

### Choose your precon's commander

On the Commander setup screen, "Your commander" lists the cards in your
precon that can lead it: legendary creatures and legendary Vehicles whose
colors cover every card in the deck (rules 903.3, 903.5c). That's the
printed commander and the precon's other legend in all its colors: Tifa,
Celes, Yuna and G'raha Tia. The printed commander goes into the 99. In code: `preconCommanders(name)` and
`preconDeckWithCommander(name, commander)` in `@nexus/cards`
(`packages/bots/test/precon-commander-choice.test.ts`).

Also fixed: on the stack, a spell's mana value counts its X, once per X
symbol (rule 202.3e), so Exsanguinate with X = 1 is mana value 3 and
Y'shtola sees it. And the in-game Settings gear no longer shares its CSS
class with the setup screen's settings.

### X costs (C2, step 8)

Spells with {X} in their cost now work: `CastSpell` takes `x`, the legal
actions offer X from 1 up to what your untapped mana could pay (at most 12),
and the board lists each as "Cast with X = 3". A permanent remembers the X
it was cast with, so "enters with X counters" and "create X tokens" work.
Also new: "whenever you attack with four or more creatures", "you gain life
equal to the life lost this way", and revealing cards until a creature.

5 precon cards built (`packages/bots/test/precon-x.test.ts`): Walking
Ballista, Exsanguinate, Pull from Tomorrow, Champions from Beyond and Yuna's
Whistle. 227 of 320 distinct precon cards are now built (Counter Blitz 78/100,
Limit Break 77, Revival Trance 76, Scions & Spellcraft 73); 93 to go.

### Card draw and graveyard recursion (C2, step 7)

New engine pieces: "whenever one or more cards leave your graveyard",
"whenever you cast your second spell each turn", threshold and metalcraft
checks inside a spell, losing life equal to a card's mana value, "the second
spell you cast each turn costs {2} less", "Equipment spells cost {1} less",
equip {0} with metalcraft, partner-with searches by name, and the
"modified" and "historic" filters.

19 precon cards built (`packages/bots/test/precon-draw.test.ts`): Harmonize,
Night's Whisper, Secret Rendezvous, Cut a Deal, Into the Story, Baleful
Strix, Morbid Opportunist, Archmage Emeritus, Alphinaud and Alisaie
Leveilleur, Stitch Together, Reanimate, Cyan, Elena, Cid, Red XIII, Bastion
Protector, Dispatch and Puresteel Paladin. 222 of 320 distinct precon cards
are now built (Limit Break 77/100, Revival Trance 76, Counter Blitz 75,
Scions & Spellcraft 71); 98 to go.

### Mana: lands, rocks and ramp (C2, step 6)

Mana abilities can now cost mana: "{1}, {T}: Add {R}{G}" and the filter
lands' "{R/G}, {T}: Add {R}{R}, {R}{G}, or {G}{G}" (a hybrid cost is two ways
to pay). `ActivateManaAbility` takes an optional `output` and `payWith`.
Auto-pay (used by the AI and the board) works them in when plain taps aren't
enough: it taps something to pay the land's cost, activates it, then pays
the rest. On the board, clicking such a land offers "Pay {1}: add {R}{G}".
Also new: mana abilities that need five lands, pay life for colored mana
(Spire of Industry) or mill a card (Millikin), and "activate only if you
control a creature with power 4 or greater".

27 precon cards built (`packages/bots/test/precon-mana.test.ts`): Rampant
Growth, Farseek, Nature's Lore, Three Visits, Wayfarer's Bauble, Solemn
Simulacrum, Temple of the False God, Spire of Industry, Millikin, Thought
Vessel, Bonders' Enclave, Slayers' Stronghold, Demolition Field, the eight
"{1}, {T}: add two colors" lands and the six filter lands. 203 of 320
distinct precon cards are now built (Counter Blitz 75/100, Revival Trance
71, Limit Break 69, Scions & Spellcraft 65).

### End-step and upkeep triggers (C2, step 5)

The engine now tracks, each turn, life gained, cards leaving your graveyard,
noncreature spells cast and which permanents entered. Triggers can ask "if
you control a creature with power 7 or greater" (or twenty artifacts). Also
new: gaining control of permanents for good, "you win the game", exiling a
card from a graveyard, proliferating several times, "noncreature spells you
cast cost {1} less", "enters with an additional +1/+1 counter", and "each
opponent who lost life this turn". The board now shows a permanent on the
side of the player who controls it, not its owner. A player who loses has
their side of the table turned black and white, in shadow.

10 precon cards built (`packages/bots/test/precon-end-step.test.ts`):
Bugenhagen, Aerith, Hellkite Tyrant, Gau, Rogue's Passage, Summoner's
Sending, Papalymo Totolymo, Lyse Hext, Forge of Heroes and Tromell. 176 of
320 distinct precon cards are now built (Counter Blitz 68/100, Revival
Trance 61, Limit Break 59, Scions & Spellcraft 57).

### New tokens (C2, step 4)

Seven new tokens, each matched to its exact Scryfall printing in
`tokens.json`: Clue, Spirit, Squid, Bird, Wizard, Soldier and Human Soldier
(`npm run scryfall` cached them). New engine pieces: islandwalk,
"whenever you draw a card" / "whenever an opponent draws a card", "whenever
you sacrifice a Clue", "if you put a counter on a creature this turn",
+X/+0 from a count, tapped tokens, and "create a number of tokens equal to
..." that can be zero.

10 precon cards built (`packages/bots/test/precon-tokens.test.ts`): Pitiless
Plunderer, Lingering Souls, Bastion of Remembrance, Hermes, Circle of Power,
Tireless Tracker, Lord Jyscal Guado, Chasm Skulker, Heidegger and Tataru
Taru. 166 of 320 distinct precon cards are now built (Counter Blitz 65/100,
Revival Trance 59, Limit Break 56, Scions & Spellcraft 55).

### Board: arrange your permanents, pop-out card viewer

- Drag your nonland permanents anywhere on your battlefield; they stay where
  you drop them for the rest of the game (layout only, the engine never sees
  it). A short press is still a click.
- The card viewer pops out on the right edge only while you hover a card
  (or one triggers), so the sidebar is narrower and the board wider.
- "Stop at every step", "Tap mana automatically", the seed and the way back
  to the menu moved into Settings (the gear at the right of the phase track);
  the right sidebar is now just the game log.
- The hand no longer hangs off the bottom of the screen, and the board uses
  the visible viewport height, so the taskbar doesn't cover your cards.

### Other counter kinds (C2, step 3)

Permanents can now carry **shield, stun, flying, page and soul counters**
as well as +1/+1 counters, shown as small badges on the board:

- A shield counter is removed instead of the permanent being dealt damage
  or destroyed. A stun counter is removed instead of the permanent
  untapping. A flying counter gives flying.
- "Remove a counter" can be part of a cost (Tome of Legends, O'aka,
  Scholar of New Horizons), counters of any kind can be moved (Rikku,
  Nesting Grounds, Resourceful Defense), and proliferate adds every kind.
- Abilities can look back at a permanent as it left the battlefield: its
  counters, keywords and Equipment (Luminous Broodmoth, Zack Fair,
  Resourceful Defense, Yuna, undying). New "leaves the battlefield" trigger.
- Also: monstrosity, adapt, "your commander enters or attacks", "whenever
  an opponent attacks you", "damage becomes counters" (Gatta and Luzzu),
  mana of a type your lands could make, and Yuna's "next creature spell
  enters with two more counters".

16 precon cards built (`packages/bots/test/precon-counter-kinds.test.ts`):
Tome of Legends, Protection Magic, Lulu, Luminous Broodmoth, O'aka,
Scholar of New Horizons, Rikku, Nesting Grounds, Resourceful Defense, Zack
Fair, Maester Seymour, Incubation Druid, Reaper's Scythe, Yuna, Flayer of
the Hatebound, Gatta and Luzzu.

### Commanders: Terra, Tidus and Y'shtola

Three of the four precon commanders now play their full text
(`packages/bots/test/precon-commanders.test.ts`): Terra mills two and
flies at each combat, and can return a creature after combat damage; Tidus
moves a counter at combat and proliferates when creatures with counters
connect; Y'shtola drains for 2 on big noncreature spells and draws at end
steps after a player lost 4 or more life. 156 of 320 distinct precon cards
are now built (Counter Blitz 62/100, Revival Trance 58, Limit Break 55,
Scions & Spellcraft 50).

### "Up to N targets" and support (C2, step 2)

Targets can now be left out when a card says "up to": the board shows a
**No target** button, and "up to two target ..." can't pick the same thing
twice. Also new: searching for several cards ("up to two basic land
cards"), a dead creature's last power ("where X is this creature's power"),
counters you put on someone else's creature, "whenever this becomes
untapped", "return it to its owner's hand when it dies this turn",
intimidate, and putting a land from your hand onto the battlefield.

Fixes found by the Commander fuzz test along the way:

- The AI now finds its creatures by who controls them, not whose
  battlefield list they sit in, so it no longer tries to attack with a
  creature someone took from it.
- Cards in the graveyard of a player who has left the game can't be
  targeted (rule 800.4a).
- With many possible "up to" targets, the list of legal choices could come
  out empty; invalid combinations are now dropped while it is built.
- `node packages/bots/src/repro.ts --seed N --players P --format commander`
  replays one fuzz game and prints how it failed.

11 precon cards built (`packages/bots/test/precon-targets.test.ts`):
General Leo Cristophe, Angel of the Ruins, Sepulchral Primordial, Key to
the City, Generous Patron, Together Forever, Wakka, Rampant Rejuvenator,
Cultivate, Archaeomancer's Map and Barret (with the Rebel token). 137 of
320 distinct precon cards are now built (Revival Trance 56/100, Limit
Break 54, Counter Blitz 49, Scions & Spellcraft 47).

### Choosing cards: discard and sacrifice (C2, step 1)

Players now choose cards as spells and abilities resolve: which cards to
discard, which permanents to sacrifice, which to keep ("keep two creatures,
sacrifice the rest"), or whether to discard their whole hand. On the board
the cards on offer glow; click them and press Confirm. Discard and
sacrifice costs ("As an additional cost, discard a card", "Sacrifice a
creature:") ask which card when you cast or activate. Also new: end-step
triggers ("at the beginning of your end step", "each opponent's end step").

15 precon cards built (`packages/bots/test/precon-choices.test.ts`): Big
Score, Laughing Mad, Syphon Mind, Celes, Snort, Ruin Grinder, Mask of
Memory, Mog (with its Moogle token), High Market, Scavenger Grounds,
Professional Face-Breaker, Shadow, Archfiend of Depravity, Tragic
Arrogance and Fandaniel. 126 of 320 distinct precon cards are now built
(Limit Break 52/100, Revival Trance 52, Scions & Spellcraft 46, Counter
Blitz 45).

### Fix: triggers while paying for a spell

Sacrificing a Treasure for mana could set off a trigger (Al Bhed Salvagers)
that asked for a target in the middle of casting, so the cast failed.
Abilities that trigger from a mana ability now wait: if you then cast a
spell or activate an ability, they go on the stack after it, above it
(paying while casting, rule 601.2i). If you do anything else instead, such
as passing, they go on the stack first and you get priority back (rule
117.3c).

### The AI picks whom to attack

The AI used to attack only the opponent with the lowest life (on a tie,
whoever sits first, usually you) with everything. It now sizes up the
table: each opponent's board (power, evasion, double strike), mana, cards
in hand, life and commander damage dealt, plus a grudge against whoever has
attacked it. It goes for a kill when it has one, sends each attacker where
it gets through and matters most, and keeps blockers home when the biggest
threat could kill it next turn (`packages/bots/test/ai-threat.test.ts`).

### Board: choose which lands to tap, zone piles, animations, trigger spotlight

- **You choose which lands to tap.** After you pick a spell or ability (and
  its targets), your mana sources glow blue: click them to tap them, and a
  land that makes several colors asks which. It is cast once the mana is
  there. Auto-pay taps for you; "Tap mana automatically" on the right does
  that every time. The tutorial teaches it.
- **Library, graveyard and exile piles** beside each battlefield (click a
  graveyard or exile pile to see it all), with simple animations: cards
  slide in, damage and counters pop, piles bump, and life totals flash with
  the change floating up. They switch off when the computer is set to
  reduce motion.
- **Trigger spotlight:** when a card's ability triggers, the card shows
  large in the middle of the table for 2 seconds and in the card viewer.

These were built on the other computer's old branch and ported onto main;
that branch is kept locally as `backup/local-2026-10-21` and can be
deleted.

## Where things stand (end of 2026-10-21)

Read this first when picking the work up on another computer.

### Done so far

| Step | Where | Status |
|---|---|---|
| Starter Kits: every card (K1-K6), browser board, tutorial | `main` (PRs #1-#3) | Merged |
| Commander format and C1 mana cards | `main` (PR #3) | Merged |
| Mulligans (London, first one free in multiplayer) | `main` (PR #4) | Merged |
| C2 removal and board wipes: 24 cards | `main` (PR #4) | Merged |
| C2 Equipment: 16 cards, including Cloud, Ex-SOLDIER | `main` (PR #4) | Merged |
| C2 +1/+1 counters: 11 cards | branch `precon-counters` | Pushed, **no pull request yet** |

Precons fully built: Limit Break 49/100, Counter Blitz 45/100, Scions &
Spellcraft 43/100, Revival Trance 42/100 (111 of 320 distinct cards). Each
group's built and remaining cards are listed in [commander.md](commander.md)
under "C2 groups". Checks at the last commit: 305 tests pass; fuzz clean
(150 Commander and 300 Starter Kit games).

### Next steps, in order

Most of the 209 unbuilt cards wait on a few shared mechanics rather than on
card-by-card work:

1. **Choose cards: sacrifice and discard.** Done 2026-10-22 (15 cards; see
   above). Most of the other cards that mention discarding or sacrificing
   also need a later step (Sagas, X costs, rebound, convoke, crew...).
2. **"Up to N targets" and support.** Done 2026-10-22 (11 cards; see above).
   The rest of that list also needs Sagas, X costs, convoke or copies.
3. **Other counter kinds.** Done 2026-10-22 (16 cards; see above). Still
   waiting: lore counters (Sagas) and vow counters (Promise of Loyalty).
4. **New tokens.** Done 2026-10-22 (10 cards; see above). The other token
   makers wait on Sagas, X costs, counterspells, kicker, rebound, Vehicles
   or copies.
5. **End-step triggers.** Done 2026-10-22 (10 cards; see above). Still
   waiting on their own mechanics: Estinien (combat damage by Dragons),
   Kefka and Furious Rise (casting exiled cards), Sabin (blitz), Priest of
   Fell Rites (unearth), Hraesvelgr (ward), Gogo (copies).
6. **Mana: lands, rocks and ramp.** Done 2026-10-22 (27 cards; see above).
   Still waiting: Path of Ancestry (its scry rider), Relic of Legends
   (tapping a creature for mana), Everflowing Chalice (multikicker).
7. **Card draw and graveyard recursion.** Done 2026-10-22 (19 cards; see
   above).
8. **X costs.** Done 2026-10-22 (5 cards; see above). Blitzball Stadium
   (support X) and Altered Ego (copies) still wait.
9. Then Sagas, counterspells, evolve, Vehicles, ward, convoke and the
   remaining one-offs.

### Picking up on the other computer

Everything is on `main`; there are no other branches (2026-10-22: all work
was merged into `main` and every other branch deleted, here and on GitHub).
Work directly on `main` from now on.

```bash
git fetch origin --prune
git checkout main
git reset --hard origin/main
git branch | grep -v main | xargs -r git branch -D
npm install
npm run check
```

`git reset --hard` throws away uncommitted changes on that computer, and
the `git branch -D` line deletes its old local branches; everything worth
keeping is already on `main`. `npm run dev` starts the browser board.

## 2026-10-21

### Precon +1/+1 counters (C2, third group)

11 counter cards now work as printed (`packages/bots/test/precon-counters.test.ts`):
Hardened Scales, Duskshell Crawler, Sphere Grid, Bred for the Hunt,
Chocobo Knights, Inspiring Call, Grateful Apparition, Inexorable Tide,
Sunscorch Regent, Ardbert and Siegfried. New pieces:

- Static abilities can cover a group: "each creature you control with a
  +1/+1 counter on it has trample".
- Hardened Scales' "that many plus one" (also for proliferate and
  "enters with" counters).
- Proliferate. The engine picks your own permanents; choosing others is
  rarely right with only +1/+1 counters in the game.
- "Enters with N +1/+1 counters", "creatures with counters on them",
  "whenever you cast a white spell", and amounts like "twice the number of
  creature cards in your graveyard".

Counter Blitz (Tidus) is now 45/100 fully built.

### Precon Equipment (C2, second group)

16 Equipment-group cards now work as printed, including Limit Break's
commander, **Cloud, Ex-SOLDIER**: he attaches an Equipment to himself as he
enters, draws a card for each equipped attacker, and makes two Treasures at
power 7 or more. Tests: `packages/bots/test/precon-equipment.test.ts`.
New pieces:

- Keywords: hexproof, shroud (nobody can target it, even you) and nonbasic
  landwalk.
- "As long as equipped creature is legendary" (Champion's Helm, Hero's
  Heirloom) and "loses flying" (Colossus Hammer).
- Triggers remember what set them off ("attach this to it": Hero's Blade),
  and "whenever equipped creature dies" looks back at what was attached as
  it died (Skullclamp).
- Untap, "put a land from the top of your library onto the battlefield"
  (Explorer's Scope), and conditions like "if Cloud has power 7 or greater".
- The AI now uses the engine's own blocking rules, so it knows about new
  evasion like landwalk.

Limit Break is now 49/100 fully built.

### Precon removal (C2, first group)

24 removal spells and creatures from the Commander precons now work as
printed, each with a test against its Oracle text (`packages/bots/test/precon-removal.test.ts`).
New building blocks they use:

- "Destroy/exile all ..." with filters for color ("nonblack"), power,
  toughness and mana value thresholds, "with no counters", and non-subtypes
  ("non-Dragon").
- "Choose two" and "choose one or more" spells (Austere Command, Farewell):
  every allowed combination is a separate choice on the board.
- Alternative costs: pay 4 life (Snuff Out, if you control a Swamp) and
  overload (Vandalblast). They appear as their own entries: "Pay 4 life for
  Snuff Out", "Overload Vandalblast".
- Cost reduction per creature on the battlefield (Vanquish the Horde),
  exiling graveyards, "each opponent sacrifices their greatest-power
  creature" (Crackling Doom), Chaos Warp's shuffle-and-reveal, "life equal
  to its power" (Swords to Plowshares), "for each permanent destroyed this
  way" (Bane of Progress), and "tokens with the same name" (Legions to Ashes).
- The AI weighs board wipes: it casts one when the opponents lose more than
  it does, and holds it when it's ahead.
- The precon importer now keeps hand-built cards when re-run.

### Mulligans

Every real game (browser board, terminal, bots, fuzz tests) now starts with
London mulligans (rule 103.5): keep your seven, or shuffle them away and draw
a new seven; once you keep, put one card on the bottom for each mulligan. In
games with three or more players the first mulligan is free (103.5c). Players
decide in turn order, starting with whoever goes first.

- **Board:** the prompt shows how many lands are in the hand and what another
  mulligan costs. After keeping, click cards in your hand to choose what goes
  on the bottom (they lift with a "Bottom" label), then press "Put on
  bottom". The practice game has tips for both steps.
- **AI:** keeps 2-5 lands of 7, always keeps after two mulligans, and bottoms
  surplus lands or its most expensive spells. Across 360 test deals it kept
  about 81% of first hands.
- **Engine:** `createGame({ ..., mulligans: true })`. Off by default so tests
  can start straight at turn 1. Other players never learn which cards you drew
  or bottomed.

### Choices: where your commander goes, and playing a snarl tapped

- When your commander goes to a graveyard, exile, your hand or your library,
  you choose: the command zone, or leave it there (rule 903.9). The board
  asks with two buttons; the terminal asks y/n.
- Snarl lands (Furycalm Snarl and friends): if you have a matching land in
  hand you can reveal it to play the snarl untapped, or play it tapped
  anyway. Clicking one offers both. With nothing to reveal it enters tapped.

### Tutorial: "Learn to play" and a practice game with tips

The menu has a **Learn to play** lesson built on the Starter Kit cards: a
prepared position on your turn 3, with a coach panel that explains one idea
per step (lands and mana, casting an Equipment, Job select, targeting with an
instant, attacking) and only allows the move it's teaching. Winning leads to
a **practice game**: a fresh game from turn 1 with a random hand against the
AI, with tips that pop up as situations first come up (each dismissable).
The lesson lives in `packages/client/src/tutorial/` and is tested end to end.

### Started: the Final Fantasy Commander precons

All four precons (Limit Break, Revival Trance, Counter Blitz, Scions &
Spellcraft) are in the game with every card defined, and the Commander
format works: command zone, commander tax, commander damage, color
identity, 40 life. The first step, C1, built the mana cards Commander decks
rely on (Command Tower, Arcane Signet, Sol Ring, pain lands, checklands,
snarls, temples, Evolving Wilds...). 30-34 of each deck's 100 cards are
fully built; the rest play as "not built yet" for now. The roadmap is in
[commander.md](commander.md).

### Done: every Starter Kit card is built (K2-K6)

All 120 cards in the two Final Fantasy Starter Kits now work as printed,
with a test per card checking it against its Oracle text. Nothing is marked
"not built yet" anymore. Highlights:

- Tokens: Hero, Treasure (sacrifice for any color) and Robot Warrior, with
  their real Final Fantasy token art; Relm's Sketching makes token copies.
- Equipment: equip, Job select (a Hero token comes with each piece),
  Beatrix, Cloud's cheaper equip and Freya's Equipment-only mana.
- Graveyard: flashback, surveil, mill, Evil Reawakened, Plainscycling.
- Others: Coeurl, Suplex (choose a mode), Fate of the Sun-Cryst's cost
  reduction, White Auracite, Lightning playing cards from exile, and the
  legend rule: you choose which copy to keep (counters and Equipment can make
  one better than another).
- The browser board shows current power/toughness, counters, tokens and
  Equipment, lets you pick modes and abilities, cast from your graveyard or
  exile, look through graveyards, and surveil.

**Open issue: speed.** Every action copies the whole game state, which now
dominates the cost of bot games. Fuzz runs take about three times longer
than before. The board is unaffected (one action at a time). A
copy-on-write state would fix it.

### Tokens come from Scryfall too

Each card lists the exact tokens it makes on Scryfall, and many kinds share
a name, so tokens are matched by their Scryfall id, not by name.
`npm run scryfall` warns if a card makes a token that
`packages/cards/data/tokens.json` doesn't define.

### Card types decide which rules apply

Cards are categorized by type (land, creature, artifact, enchantment,
instant, sorcery) and by the broader groupings rules use: permanent,
nonpermanent and spell. The rules for each live in one engine module
(`typerules.ts`) instead of on each card. Permanents resolve onto the
battlefield, nonpermanents go to the graveyard after resolving, lands are
played rather than cast, and basic land types give their own mana. Trigger
filters can name categories ("nonland permanent").
[card-types.md](card-types.md) lists every type and category, the rules it
brings, and whether they're built. Subtypes are checked against Scryfall's
official lists (`packages/cards/data/types.json`) to catch typos.

### Decision: the Final Fantasy Starter Kits are the testbed

Every game (browser board, terminal, bots, fuzz tests) uses the exact
60-card Final Fantasy Starter Kit decklists, Red-White and Blue-Black. No
placeholder cards and no filler cards from other sets.

(Until K2-K6 were finished later the same day, cards whose abilities
weren't built yet were in the decks marked "not built yet":

- **Creatures** can be cast and fight with their real cost, power,
  toughness and printed keywords (Flying, Reach, Vigilance, Menace and so
  on). Their other abilities do nothing yet.
- **Noncreature cards** (Equipment, unbuilt instants and sorceries, White
  Auracite) can't be cast yet and stay in hand.
- The board shows a "not built yet" badge on these cards. As each roadmap
  step (K2–K6, see [starter-kits.md](starter-kits.md)) lands, its cards
  lose the badge and start working, with no deck changes needed.)

### Issue: Scryfall API rate limits

Card images and Oracle text come from Scryfall. Its API (`api.scryfall.com`)
has hard rate limits ([docs](https://scryfall.com/docs/api/rate-limits)):

| Endpoint | Limit |
|---|---|
| `/cards/search`, `/cards/named`, `/cards/collection` | 2 requests a second |
| Most other endpoints | 10 requests a second |
| Image and file servers (`*.scryfall.io`) | No limit |

Going over returns HTTP 429 and blocks the client for 30 seconds. Repeated
overages can get it banned, and ignoring a 429 isn't allowed. Scryfall also
asks that data be cached for at least 24 hours, and that large lookups use
its daily bulk data files instead of the API.

**Workaround in place:**

- The game never calls the API while you play. `npm run scryfall` looks cards
  up once and saves image links and Oracle text to
  `packages/cards/data/scryfall.json`, which is committed. The browser loads
  images straight from `cards.scryfall.io`, which has no limit.
- The script asks for 75 cards per request with `/cards/collection` (a
  whole Starter Kit is one request), waits 600 ms between requests, and
  only fetches cards not already saved. `--refresh` fetches everything again.
- On a 429 it waits out the 30-second lockout once, then stops instead of
  retrying.

**Still to do:**

- If an image fails to load (offline, or Scryfall is down), the browser
  board should fall back to the drawn card frame. Planned in the browser
  client work.
- Before adding Commander precons (hundreds of cards), switch the script to
  Scryfall's bulk data: download the daily `default_cards` file from
  `data.scryfall.io` (no rate limit) and read the needed cards locally.
- Optional, for offline play: a gitignored local image cache that the dev
  server fills on first use.

### Started: browser board

The terminal client is hard to play, so a graphical browser client
(`packages/client`) is in progress on the `browser-client` branch. See
[decisions.md](decisions.md).

### Done: K1 triggered abilities

Triggered abilities, target choices and "you may" decisions, plus Al Bhed
Salvagers, G'raha Tia, Shambling Cie'th and Ultimecia, Temporal Threat. On
the `k1-triggered-abilities` branch, not yet merged to `main`.
