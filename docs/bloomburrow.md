# Bloomburrow (BLB)

Bloomburrow (released 2024-08-02; the user's next set, 2026-12-18) is a main
set of 281 cards (BLB 1-261 and its 20 basic lands, 262-281; 282+ are
showcase, borderless and other variants), imported with
`node packages/cards/scripts/import-sets.ts blb` into
`packages/cards/data/blb-set.json`. `npm run scryfall` caches its card data
and images. Cards not built yet are `notBuilt`: they show everywhere with
their real images but can't be played.

The same import defines the cards that come in its packs and aren't in the
main set:

- **Special Guests SPG 54-63** (one Play Booster in about 67): Swords to
  Plowshares (already defined, so 9 new), Ledger Shredder, Rat Colony,
  Relentless Rats, Kindred Charge, Sylvan Tutor, Toski, Bearer of Secrets,
  Frogmite, Sword of Fire and Ice and Secluded Courtyard.
- **Bloomburrow Commander BLC 1-104**: the Commander decks' new cards (1-40)
  and the Commander cards in Collector Boosters (one in each): the four face
  commanders (borderless, 1-4 and 101-104), extended-art printings of the
  other new cards (41-72) and 28 borderless reprints (73-100). Eighteen of those reprints weren't defined
  yet (added with the packs, 2026-12-19): Karn, the Great Creator; Jace, the
  Mind Sculptor; Narset, Parter of Veils; Ink-Eyes, Servant of Oni; Liliana
  of the Dark Realms; Marrow-Gnawer; Ant Queen; Birds of Paradise;
  Chatterfang, Squirrel General; Nissa, Who Shakes the World; Squirrel Mob;
  Derevi, Empyrial Tactician; Kwain, Itinerant Meddler; Kykar, Wind's Fury;
  Teferi, Time Raveler; Domri, Anarch of Bolas; Garruk, Cursed Huntsman; and
  Tamiyo, Field Researcher.

321 new definitions in all (254 from the main set; its basics and reprints
were defined already). Six were built automatically: Brightblade Stoat,
Shrike Force, Quaketusk Boar, Galewind Moose, Three Tree Rootweaver and Birds
of Paradise. The token kinds the rest make are in `pending-tokens.json`, each
with its exact printing.

## Steps

1. **The main set imported** (2026-12-18, this file).
2. **Packs** (2026-12-19, [below](#packs-2026-12-19)): Play and Collector
   Boosters, the Packs tab, the Collection's Bloomburrow binder, and
   Bloomburrow drafts.
3. **Commander decks** (2026-12-19, [below](#commander-decks-imported-2026-12-19)):
   the four decks with their exact lists, sold in the Store; each becomes a
   free starter once all its cards are built.

4. **The cards, in groups** (below), then the decks' cards.

## Commander decks (imported 2026-12-19)

The four decks, imported with
`node packages/cards/scripts/import-precons.ts blc` into
`packages/cards/data/blc.json` (133 cards no other file defines; 7 built
automatically: Temple of Abandon, the Talismans of Impulse and Resilience,
Forgotten Cave, Tranquil Thicket, Barren Moor and Ornithopter of Paradise)
and `blc-precons.json` (the exact decklists, from MTGJSON). The decks' new
cards (BLC 1-40) and the reprints the Collector Boosters also hold are in
`blb-set.json` already, so they aren't defined twice. `npm run scryfall`
cached their data, images and each deck's own printings (129 reprint
printings in `precon-printings.json`). Each commander is its borderless
printing (BLC 1-4).

| Deck | Commander | Colors | Built |
|---|---|---|---|
| Animated Army | Bello, Bard of the Brambles | RG | 70/100 |
| Family Matters | Zinnia, Valley's Voice | URW | 75/100 |
| Peace Offering | Ms. Bumbleflower | GWU | 67/100 |
| Squirreled Away | Hazel of the Rootbloom | BG | 69/100 |

(Built counts as of BLC2, 2027-01-01: BLB5 part 1's Cache Grab and Honored
Dreyleader are in Squirreled Away; BLB8b part 1's Plumecreed Escort is in
Family Matters; BLB9's Toski, Bearer of Secrets is in Squirreled Away (BLB9's
count missed it); none of BLB4's, BLB5 part 2's, BLB7's, BLB8a's, BLB8b part
2's, BLB8c's, BLB8d's, BLB8e's or BLB8f's cards are in the decks; BLB6's Pyreswipe Hawk, Trailtracker Scout, Teapot Slinger and
Wandertale Mentor are in Animated Army. BLC1's 22 lands and mana artifacts
added 9 cards to Animated Army, 6 to Family Matters and 5 each to Peace
Offering and Squirreled Away. BLC2's 23 enters-and-leaves cards added 1 to
Animated Army, 13 to Family Matters, 2 to Peace Offering and 7 to Squirreled
Away.
Peace Offering holds six Gift cards: Wear Down, Peerless Recycling, Jolly
Gerbils and Long River's Pull from BLB3 part 1, which that part's count
missed, and Perch Protection and Octomancer.)

181 of the decks' 309 distinct cards still need building: 126 in `blc.json`
and 55 in `blb-set.json` (the decks' new cards and the Bloomburrow cards they
reprint). Only three of them are in more than one deck. By what the
importer saw they need: triggers (65), static abilities (51), activated
abilities (41), spell effects (20), Treasure (6), and a few each of landfall,
alliance, Auras, cycling, Food, X costs and others; the 55 from `blb-set.json`
are counted as "abilities".

The decks are sold in the Store's Bloomburrow tab (precon price, saved as a
deck) and shown in the Collection's Bloomburrow tab ("Commander decks"). Each
joins the free starter choice once all of its cards are built
(`preconFullyBuilt`), as the Strixhaven decks did.

## Packs (2026-12-19)

The Packs tab sells Bloomburrow Play and Collector Boosters (`set: 'blb'`,
the usual prices). Like Strixhaven's, they open from MTGJSON's print sheets:
`node packages/cards/scripts/mtgjson-boosters.ts blb` saves the weighted pack
layouts and the sheets (each card by Scryfall id and weight) to
`data/blb-boosters.json`, and `BLB_POSITIONS` in `cards/src/boosters.ts` puts
the sheets in reveal order. The test checks that every layout fills the
positions card for card and that every sheet card has a printing in
`booster-cards.json`.

- **Play Booster, 14 cards:** 6 commons; a common, or a Special Guest (SPG
  54-63) in 15 of 1000 packs; 3 uncommons; a wildcard (any rarity, showcases
  included); a rare or mythic (a Booster Fun showcase, BLB 282-342, about 22%
  of the time); a basic land, foil in 1 of 5 packs; and a foil of any rarity.
- **Collector Booster, 15 cards:** 5 foil commons, 4 foil uncommons, a foil
  basic land, a foil rare or mythic, 2 Booster Fun rares or mythics (BLB
  282-368 or a borderless Commander reprint, BLC 73-92), a foil Booster Fun
  rare or mythic (also the foil Special Guests and BLC 73-104), and a
  Commander card (BLC 1-4, 41-72 and 97-100; in 2 of 71 packs, a foil
  extended-art secondary commander, BLC 41-44).

MTGJSON's packs have no token or art card, so none is added. The Pack odds
screen labels the showcase printings "Booster Fun" and the BLC printings
"Commander". The pack fronts show Mabel, Heir to Cragflame and Maha, Its
Feathers Night until the user adds photos (`public/packs/blb-play-booster.png`,
`blb-collector-booster.png`, and `blb-showcase.jpg` for the backdrop).

Bloomburrow is in `DRAFT_SETS` (`cards/src/draftSets.ts`), so a draft event
can use its Play Boosters; the draft test deals and drafts six packs a seat.

## Mechanics the engine needs

None of these was in the engine at import (Threshold and Food were).
Offspring is in since BLB2 (2026-12-21), Gift since BLB3 (2026-12-21: a
card, a Food, a tapped Fish or a Treasure in part 1; an extra turn and an
Octopus in part 2), Valiant since BLB4 (2026-12-22), Forage since BLB5
(2026-12-22, in two parts), Expend since BLB6 (2026-12-22), and the Season
pawprints since BLB7 (2026-12-23).

- **Gift** (23 cards in the set, 2 more in the Commander decks): as you
  cast the spell, you may promise an opponent a gift (a card, a Food, a
  tapped 1/1 Fish, a Treasure, an 8/8 Octopus or an extra turn). If you do,
  they get it before the spell's other effects (or when the permanent
  enters), and the spell's "if the gift was promised" part happens too.
  Built in BLB3 ([part 1](#blb3-gift-part-1-built-2026-12-21),
  [part 2](#blb3-gift-part-2-built-2026-12-21)).
- **Offspring {cost}** (17 in the set, 3 more in the Commander decks): an
  optional additional cost; when the creature enters, if it was paid, create
  a 1/1 token copy of it. Built in BLB2 ([below](#blb2-offspring-built-2026-12-21)).
- **Valiant** (9): "Whenever this creature becomes the target of a spell or
  ability you control for the first time each turn". Built in BLB4
  ([below](#blb4-valiant-built-2026-12-22)).
- **Forage** (7) and **Food** (10): forage is to exile three cards from your
  graveyard or sacrifice a Food (a cost or an effect). Built in BLB5
  ([part 1](#blb5-forage-and-food-part-1-built-2026-12-22),
  [part 2](#blb5-forage-and-food-part-2-built-2026-12-22)).
- **Expend 4 / 8** (10, 2 more in the Commander decks with expend 6 and 8):
  "whenever you expend N": you expend 4 as you spend your fourth total mana
  to cast spells during a turn. Built in BLB6
  ([below](#blb6-expend-built-2026-12-22)).
- **Season pawprints** (5): "Choose up to five {P} worth of modes. You may
  choose the same mode more than once." Each mode costs one to three {P}.
  Built in BLB7 ([below](#blb7-threshold-and-the-seasons-built-2026-12-23)).
- **Threshold** (7): seven or more cards in your graveyard (already in the
  engine; BLB7 built the set's seven threshold cards).

The ten animal two-color decks give the rest of the set its themes: Birds
(WU fliers), Bats (WB life), Rats (UB threshold), Otters (UR noncreature
spells), Lizards (BR opponents losing life), Raccoons (RG expend), Squirrels
(BG forage), Rabbits (GW tokens), Mice (RW valiant) and Frogs (GU returning
creatures).

## Card groups

Grouped by shared mechanic first, so one engine change finishes several cards.

| Group | Cards | Count |
|---|---|---|
| BLB1 | Lands: the five Villages, Fountainport, Hidden Grotto, Three Tree City, Uncharted Haven | 9 (done 2026-12-20) |
| BLB2 | Offspring: 15 of the set's 17 (Flowerfoot Swordmaster waits for valiant, Bushy Bodyguard for forage), plus the decks' Steelburr Champion, Agate Instigator and Prosperous Bandit | 18 (done 2026-12-21) |
| BLB3 | Gift, in two parts: 19 cards in part 1; Starfall Invocation, Kitnap, Coiling Rebirth and Cruelclaw's Heist in part 2, with the decks' Perch Protection and Octomancer (gifts of an extra turn and an Octopus) | 25 (done 2026-12-21) |
| BLB4 | Valiant: the set's nine valiant cards, Flowerfoot Swordmaster (offspring and valiant) among them | 9 (done 2026-12-22) |
| BLB5 | Forage and Food, in two parts: forage itself and 13 cards in part 1 (Bushy Bodyguard among them); Sugar-Coat, Ygra, Eater of All, Scavenger's Talent, Osteomancer Adept and Bonecache Overseer in part 2 | 18 (done 2026-12-22) |
| BLB6 | Expend: the set's ten expend cards, plus the decks' Pyreswipe Hawk and Trailtracker Scout | 12 (done 2026-12-22) |
| BLB7 | Threshold and the Season pawprint spells | 12 (done 2026-12-23) |
| BLB8a-f | The rest by color: white 22 (BLB8a, done 2026-12-23), blue 28 (BLB8b, done 2026-12-23: 22 in part 1, then Dour Port-Mage, Eluge, Long River Lurker, Mockingbird, Portent of Calamity and Wishing Well in part 2), black 24 (BLB8c, done 2026-12-23), red 25 (BLB8d, done 2026-12-25: 19 in part 1, then Artist's Talent; Blacksmith's Talent; Dragonhawk, Fate's Tempest; Reptilian Recruiter; Sunspine Lynx; and Valley Flamecaller in part 2), green 21 (BLB8e, done 2026-12-26: 17 in part 1, then For the Common Good, Innkeeper's Talent, Keen-Eyed Curator and Mistbreath Elder in part 2), multicolor and colorless 33 (BLB8f, done 2026-12-27: 19 in part 1, then Baylen, Clement, Gev, Helga, Kastral, Vren, Zoraline, Heirloom Epic and Tangle Tumbler in part 2, and Alania, Glarb, Hugs, The Infamous Cruelclaw and Ral in part 3) | 153 (done 2026-12-27) |
| BLB9 | The Special Guests (SPG 55-63): Ledger Shredder, Rat Colony, Relentless Rats, Kindred Charge, Sylvan Tutor, Toski, Frogmite, Sword of Fire and Ice, Secluded Courtyard | 9 (done 2026-12-27) |
| BLC | The Commander decks' cards: 181 distinct at import (126 in `blc.json`, 55 in `blb-set.json`), grouped by mechanic once the set's groups are done; 178 after BLB2 built three of them, 172 after BLB3 built six more (four in part 1, Perch Protection and Octomancer in part 2), 170 after BLB5 part 1 built Cache Grab and Honored Dreyleader, 166 after BLB6 built Pyreswipe Hawk, Trailtracker Scout, Teapot Slinger and Wandertale Mentor (BLB7's and BLB8a's cards aren't in the decks), 165 after BLB8b part 1 built Plumecreed Escort (BLB8b part 2's and BLB8c's cards aren't in the decks), 164 after BLB9 built Toski; then grouped by mechanic as BLC1-BLC7 (below), 142 after BLC1, 119 after BLC2 | 119 |

The Commander decks' cards, by mechanic (planned 2026-12-31, 164 cards):

| Group | Cards | Count |
|---|---|---|
| BLC1 | Lands and mana artifacts: Copperline Gorge, Razorverge Thicket, Seachrome Coast, Golgari Rot Farm, Gruul Turf, Jungle Hollow, the Thriving Bluff, Grove, Heath and Isle, Castle Ardenvale, Raging Ravine, Tainted Wood, Swarmyard, Mosswort Bridge, the Boros, Golgari and Gruul Signets, Thran Dynamo, Hedron Archive, Burnished Hart, Bootlegger's Stash | 22 (done 2026-12-31) |
| BLC2 | Enters and leaves the battlefield: Aether Channeler, Blade Splicer, Circuit Mender, Cloudblazer, Inspiring Overseer, Spirited Companion, Sphinx of Enlightenment, Hanged Executioner, Siege-Gang Commander, Chittering Witch, Thopter Engineer, Coiling Oracle, Loyal Warhound, Prosperous Innkeeper, Deep Forest Hermit, Restoration Angel, Plaguecrafter, Skyfisher Spider, Spine of Ish Sah, End-Raze Forerunners, Nested Shambler, Inferno Titan, Shield Broker | 23 (done 2027-01-01) |
| BLC3 | Instants and sorceries: Aetherize, Broken Wings, Generous Gift, Maelstrom Pulse, Decree of Pain, Starstorm, Dusk // Dawn, Time Wipe, Saw in Half, Stolen by the Fae, Storm of Souls, Chart a Course, Explore, Rowdy Research, Riot Control, Intellectual Offering, Tempt with Discovery, Realm-Cloaked Giant, Illusionist's Gambit, Calamity of Cinders, Tempt with Bunnies, Rootcast Apprenticeship, Swarmyard Massacre, Chatterstorm | 24 |
| BLC4 | Tokens and Squirrels: The Odd Acorn Gang, Academy Manufactor, Chatterfang, Chitterspitter, Squirrel Nest, Squirrel Sovereign, Second Harvest, Idol of Oblivion, Nadier's Nightblade, Ogre Slumlord, Poison-Tip Archer, Ravenous Squirrel, Junk Winder, Tireless Provisioner, Maskwood Nexus, Esika's Chariot, Helm of the Host, Arasta of the Endless Web, Wolfwillow Haven, Scurry of Squirrels | 20 |
| BLC5 | Power, attacks and big creatures: Garruk's Packleader, Garruk's Uprising, Goreclaw, Ghalta, Gratuitous Violence, Berserkers' Onslaught, Unnatural Growth, Warstorm Surge, Grumgully, Kodama of the East Tree, Lotus Cobra, Primeval Bounty, Etali, Sunbird's Invocation, Rain of Riches, Outpost Siege, Grothama, Kalonian Hydra, Managorger Hydra, Llanowar Loamspeaker, Greater Good, Beastmaster Ascension | 22 |
| BLC6 | Cards in hand, drawing and alliance: Body of Knowledge, Psychosis Crawler, Hoofprints of the Stag, Jolrael, Rites of Flourishing, Ghirapur Orrery, Triskaidekaphile, Tenuous Truce, Selvala, Illusory Ambusher, Faeburrow Elder, Rishkar, Simic Ascendancy, Spore Frog, Baird, Boss's Chauffeur, Devilish Valet, Rose Room Treasurer, Combat Celebrant, Jazal Goldmane, Bident of Thassa | 21 |
| BLC7 | The decks' Bloomburrow cards (the four commanders, the Classes and the new cards): Alchemist's Talent, Fisher's Talent, Fortune Teller's Talent, Gourmand's Talent, Wizard Class, Bello, Zinnia, Ms. Bumbleflower, Hazel, Arthur, Bloodroot Apothecary, Brightcap Badger, Communal Brewing, Domri, Echoing Assault, Evercoat Ursine, Garruk, Cursed Huntsman, Hazel's Brewmaster, Insatiable Frugivore, Jacked Rabbit, Kwain, Moonstone Eulogist, Mr. Foxglove, Murmuration, Pollywog Prodigy, Rapid Augmenter, Rolling Hamsphere, Sword of the Squeak, Tamiyo, Field Researcher, Thickest in the Thicket, Twenty-Toed Toad, Wildsear | 32 |

Groups this big are built in parts where needed.

Counts are the cards not built yet (2026-12-18; BLB2, BLB4 and BLB5 recounted
2026-12-21, when Flowerfoot Swordmaster and Bushy Bodyguard moved out of BLB2).
BLB8a-f recounted 2026-12-24: Flamecache Gecko (red, with {B} in its color
identity) had been counted under both red and multicolor, so the group is 153
cards, not 154.

## BLB1: lands (built 2026-12-20)

- **The Villages** (Lilypad, Lupinflower, Mudflat, Oakhollow, Rockface):
  {T}: Add {C}, or {T}: Add their color, which can be spent only to cast a
  creature spell. That mana goes to its own pool (`ManaRestriction`
  `'creatureSpell'`), shown in the mana pool as "Only for creature spells";
  the land's menu says so too. The computer uses it for creature spells
  (`forCreatureSpell` in the tap planner) and never for anything else.
  - Lilypad: {U}, {T}: Surveil 2, only if a Bird, Frog, Otter, or Rat entered
    the battlefield under your control this turn. Each player keeps the
    subtypes of the permanents that entered under their control this turn
    (`PlayerState.enteredSubtypes`; a changeling counts as every creature
    type), so the creature can be gone since (`ifSubtypeEnteredThisTurn`).
  - Lupinflower: {1}{W}, {T}, sacrifice it: look at the top six, you may
    reveal a Bat, Bird, Mouse, or Rabbit card and put it into your hand; the
    rest go on the bottom in a random order.
  - Mudflat: {1}{B}, {T}, sacrifice it: return target Bat, Lizard, Rat, or
    Squirrel card from your graveyard to your hand.
  - Oakhollow: {G}, {T}: a +1/+1 counter on each Frog, Rabbit, Raccoon, or
    Squirrel you control that entered this turn.
  - Rockface: {R}, {T}: target Lizard, Mouse, Otter, or Raccoon you control
    gets +1/+0 and gains haste until end of turn; only as a sorcery.
- **Fountainport**: {T}: Add {C}; {2}, {T}, sacrifice a token: draw a card;
  {3}, {T}, pay 1 life: a 1/1 blue Fish token; {4}, {T}: a Treasure token
  (the Bloomburrow printings, `fish-token-blb` and `treasure-token-blb`).
- **Hidden Grotto**: surveil 1 when it enters; {T}: Add {C}; {1}, {T}: one
  mana of any color.
- **Three Tree City** (legendary): as it enters, choose a creature type;
  {T}: Add {C}; {2}, {T}: choose a color and add that much of it, one for each
  creature of the chosen type you control (changelings count). With none, the
  ability isn't offered (it would add no mana; decisions.md).
- **Uncharted Haven**: enters tapped; as it enters, choose a color; it taps
  for that color.

Tests: `packages/bots/test/blb-set-cards.test.ts`.

## BLB2: Offspring (built 2026-12-21)

**Offspring {cost}** (rule 702.175) is a field on the card (`offspring`). The
board offers the card twice, once as usual and once "paying offspring
{cost}" (the extra mana added to its cost), and the computer pays it when it
can afford it. The spell remembers it was paid (`offspringPaid`; a copy of
the spell keeps it, rule 707.10), and so does the creature. The engine adds
the triggered ability: "when this creature enters, if its offspring cost was
paid, create a 1/1 token copy of it" (an intervening if, `ifOffspringPaid`).
The token copies the creature as it is when the trigger resolves, or, if it
has left the battlefield, as it last existed there (rule 608.2h,
`copyLastKnown`). The token's own spell wasn't paid for, so it makes no
token of its own, but its other abilities work (its enters triggers too).
Each card's printed 1/1 token (`offspringToken`, for example TBLB 2 for
Intrepid Rabbit) is the image the token shows.

The 18 cards:

- **Intrepid Rabbit** {1}: when it enters, target creature you control gets
  +1/+1 until end of turn.
- **Warren Warleader** {2}: whenever you attack, choose one: a 1/1 white
  Rabbit token (TBLB 3) that's tapped and attacking (with more than one
  opponent you choose which; `attackingChosenDefender`), or attacking
  creatures you control get +1/+1 until end of turn.
- **Finch Formation** {3}: flying; when it enters, target creature you
  control gains flying until end of turn.
- **Splash Lasher** {1}{U}: when it enters, tap up to one target creature
  and put a stun counter on it.
- **Thundertrap Trainer** {4}: when it enters, look at the top four; you may
  reveal a noncreature, nonland card and put it into your hand; the rest go on
  the bottom in a random order.
- **Darkstar Augur** {B}: flying; at the beginning of your upkeep, reveal
  the top card, put it into your hand, and lose life equal to its mana value.
- **Iridescent Vinelasher** {2}: landfall, 1 damage to target opponent.
- **Starscape Cleric** {2}{B}: flying, can't block; whenever you gain life,
  each opponent loses 1 life.
- **Thornplate Intimidator** {3}: when it enters, target opponent loses 3
  life unless they sacrifice a nonland permanent of their choice or discard a
  card. They choose (a new effect, `LoseLifeUnlessSacrificeOrDiscard`, with
  the choice `forResolution: 'punisher'`); what they can't do isn't offered,
  and with neither they simply lose the life.
- **Coruscation Mage** {2}: whenever you cast a noncreature spell, 1 damage
  to each opponent.
- **Manifold Mouse** {2}: at the beginning of combat on your turn, target
  Mouse you control gains your choice of double strike or trample until end of
  turn.
- **Steampath Charger** {2}: when it dies, 1 damage to target player.
- **Pawpatch Recruit** {2}: trample; whenever a creature you control becomes
  the target of a spell or ability an opponent controls, a +1/+1 counter on
  target creature you control other than that creature (a new filter,
  `notSubject`).
- **Rust-Shield Rampager** {2}: can't be blocked by creatures with power 2 or
  less.
- **Tender Wildguide** {2}: {T}: one mana of any color; {T}: a +1/+1 counter
  on it.
- **Steelburr Champion** {1}{W} (Commander decks): vigilance; whenever an
  opponent casts a noncreature spell, a +1/+1 counter on it.
- **Agate Instigator** {1}{R} (Commander decks): whenever another creature
  you control enters, 1 damage to each opponent (its own offspring counts).
- **Prosperous Bandit** {1} (Commander decks): first strike; whenever it
  deals combat damage to a player, that many tapped Treasure tokens.

Flowerfoot Swordmaster (offspring and valiant) is in BLB4 and Bushy
Bodyguard (offspring and forage) in BLB5, with their other mechanic.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB2: Offspring).

## BLB3: Gift, part 1 (built 2026-12-21)

**Gift** (rule 702.174) is a field on the card (`gift`: `card`, `food`,
`tappedFish` or `treasure`, with the token in `giftToken`). The board offers
the card once without a gift and once for each opponent still in the game,
"promising P2 a gift (a Food)". The spell remembers who it was promised to
(`gift`; a copy of the spell keeps the promise and gives the gift again,
rule 707.10).

- An instant or sorcery gives the gift as it resolves, before its other
  effects (rule 702.174). When the promise changes what the spell does, the
  card's `giftEffects` are its effects instead, so its targets follow the
  promise as it's cast (rule 601.2c), as `kickedEffects` do for kicker.
- A permanent remembers the promise (`giftTo`) and gets the triggered
  ability "when it enters, if the gift was promised, the opponent gets the
  gift" (`ifGiftPromised`). If the permanent has left the battlefield by the
  time that trigger resolves, the gift is still given (rule 603.10,
  `lastSourceGiftTo`). Its own "if the gift was promised" abilities use the
  same condition.
- The gift: the opponent draws a card, or creates a Food (TBLB 27, new), a
  tapped 1/1 blue Fish (TBLB 7) or a Treasure (TBLB 29). An opponent who has
  left the game gets nothing. Each gift is a `GiftGiven` event, and Jolly
  Gerbils triggers on it ("whenever you give a gift").
- The computer promises a gift when what the promise adds is worth more than
  what the opponent gets (a card most).

The 19 cards:

- **Crumb and Get It** {W} (Food): target creature you control gets +2/+2;
  promised, it also gains indestructible.
- **Dawn's Truce** {1}{W} (card): you and permanents you control gain
  hexproof until end of turn; promised, your permanents also gain
  indestructible. Player hexproof is new (`GainHexproofThisTurn`, the
  player's `hexproofTurn`): your opponents' spells and abilities can't
  target you this turn.
- **Dewdrop Cure** {2}{W} (card): up to two creature cards with mana value 2
  or less from your graveyard to the battlefield; promised, up to three.
- **Jolly Gerbils** {1}{W}: whenever you give a gift, draw a card.
- **Parting Gust** {W}{W} (tapped Fish): exile target nontoken creature;
  not promised, it returns under its owner's control with a +1/+1 counter at
  the beginning of the next end step (`returnCounters`).
- **Into the Flood Maw** {U} (tapped Fish): return target creature an
  opponent controls to its owner's hand; promised, any nonland permanent an
  opponent controls instead.
- **Long River's Pull** {U}{U} (card): counter target creature spell;
  promised, any spell instead.
- **Mind Spiral** {4}{U} (tapped Fish): target player draws three cards;
  promised, also tap target creature an opponent controls and put a stun
  counter on it.
- **Consumed by Greed** {1}{B}{B} (card): target opponent sacrifices a
  creature with the greatest power among theirs; promised, also return target
  creature card from your graveyard to your hand.
- **Nocturnal Hunger** {2}{B} (Food): destroy target creature; not promised,
  you lose 2 life.
- **Blooming Blast** {1}{R} (Treasure): 2 damage to target creature;
  promised, also 3 damage to that creature's controller.
- **Sazacap's Brew** {1}{R} (tapped Fish): as an additional cost, discard a
  card; target player draws two cards; promised, also target creature you
  control gets +2/+0.
- **Valley Rally** {2}{R} (Food): creatures you control get +2/+0; promised,
  also target creature you control gains first strike.
- **Wildfire Howl** {1}{R}{R} (card): 2 damage to each creature; promised,
  1 damage to any target and 2 to each creature.
- **Longstalk Brawl** {G} (tapped Fish): target creature you control fights
  target creature you don't control; promised, yours gets a +1/+1 counter
  first.
- **Peerless Recycling** {1}{G} (card): target permanent card from your
  graveyard to your hand; promised, two.
- **Scrapshooter** {1}{G}{G} (card): reach; when it enters, if the gift was
  promised, destroy target artifact or enchantment an opponent controls.
- **Wear Down** {1}{G} (card): destroy target artifact or enchantment;
  promised, two of them instead.
- **Starforged Sword** {4} (tapped Fish): when it enters, if the gift was
  promised, attach it to target creature you control; equipped creature gets
  +3/+3 and loses flying; equip {3}.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB3: Gift).

## BLB3: Gift, part 2 (built 2026-12-21)

Two more gifts and the last six Gift cards (four from the set, two new cards
from the Peace Offering deck).

- **An extra turn** (`gift: 'extraTurn'`): the opponent takes an extra turn
  after this one. The normal turn order then goes on from the player whose
  turn it was (`normalTurnOf`, rule 500.7), so the opponent also takes their
  own turn next. Before this, the order went on from whoever took the extra
  turn, which skipped a turn when the extra turn wasn't your own.
- **An Octopus** (`gift: 'octopus'`): the opponent creates an 8/8 blue
  Octopus (TBLC 14, new).
- "If the gift was promised" or "wasn't promised" on one instruction of an
  ability (`if: 'giftPromised'` / `'giftNotPromised'`): Kitnap's stun
  counters.
- **"You control enchanted creature"** (`controlAffected` on an Aura's
  static ability): you control the creature as soon as the Aura is attached,
  before its enters trigger. Control goes back when the Aura leaves the
  battlefield, phases out or is no longer attached to it, and moves with the
  Aura if someone else gains control of the Aura. Tractor Beam now works the
  same way (it used to take control when its enters trigger resolved).

The six cards:

- **Starfall Invocation** {3}{W}{W} (card): destroy all creatures; promised,
  you choose a creature card put into your graveyard this way (one you own,
  not a token) and return it under your control (`ReturnDestroyedThisWay`
  with a filter; it now skips tokens, which also fixes Zero Point Ballad).
- **Kitnap** {2}{U}{U} (card), Aura: when it enters, tap the enchanted
  creature; not promised, put three stun counters on it. You control the
  enchanted creature.
- **Coiling Rebirth** {3}{B}{B} (card): return target creature card from
  your graveyard to the battlefield; promised and not legendary, also create
  a 1/1 token copy of it.
- **Cruelclaw's Heist** {B}{B} (card): target opponent reveals their hand;
  you choose a nonland card and exile it (`exileChosen`); promised, you may
  cast it for as long as it stays exiled, spending mana as though it were
  mana of any type (`castWhileExiled`).
- **Perch Protection** {4}{W}{W} (extra turn): create four 2/2 blue flying
  Birds (TBLC 11, new); promised, all your permanents phase out (lands and
  the new Birds too, `phaseOutLands`), and until your next turn your life
  total can't change and you have protection from everything. Exile it.
- **Octomancer** {3}{G}{U} (Octopus), 3/3: at the beginning of each end
  step, create a token copy of target creature token that entered the
  battlefield this turn.

The computer puts an Aura that takes control (or holds a creature down) on
an opponent's creature, and a helpful one on its own. It counts an extra turn
or an Octopus as a big gift, and promises Kitnap's gift, since sparing the
creature three stun counters is worth more than the opponent's card.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB3: Gift, part 2).

## BLB4: Valiant (built 2026-12-22)

**Valiant** is an ability word for "whenever this creature becomes the target
of a spell or ability you control for the first time each turn". It's the
engine's "becomes the target" trigger (`BecomesTarget`, as ward uses) with
`byYou` and `firstTimeEachTurn`:

- Each permanent records whose spells and abilities have targeted it this
  turn (`targetedThisTurn`), as each spell is cast or ability is activated or
  put on the stack. Valiant triggers only if none of its controller's had
  targeted it yet this turn. An opponent's spell doesn't trigger it and
  doesn't use up yours; a spell with it as two of its targets counts once.
- A creature that leaves the battlefield and comes back is a new object
  (rule 400.7), so it can trigger again that turn.
- Its effects on "it" happen only to the same object (`sameObject`).

The nine cards:

- **Flowerfoot Swordmaster** {W}, 1/2, offspring {2}: Mice you control get
  +1/+0 until end of turn. Its offspring copy has valiant too and shows its
  own printed token (TBLB 1, new).
- **Mouse Trapper** {2}{W}, 3/2, flash: tap target creature an opponent
  controls.
- **Nettle Guard** {1}{W}, 3/1: it gets +0/+2 until end of turn; {1},
  sacrifice it: destroy target artifact or enchantment.
- **Whiskervale Forerunner** {3}{W}, 3/4: look at the top five cards; you
  may reveal a creature card with mana value 3 or less. On your turn you may
  put it onto the battlefield; otherwise (or on another player's turn) it
  goes into your hand. The rest go on the bottom in a random order
  (`lookBattlefieldIfYourTurn`, then the existing "onto the battlefield, or
  into your hand" choice).
- **Emberheart Challenger** {1}{R}, 2/2, haste, prowess: exile the top card
  of your library; you may play it until end of turn.
- **Heartfire Hero** {R}, 1/1: a +1/+1 counter on it; when it dies, it deals
  damage equal to its power (as it last existed) to each opponent.
- **Whiskerquill Scribe** {1}{R}, 2/2: you may discard a card; if you do,
  draw a card.
- **Seedglaive Mentor** {1}{R}{W}, 3/2, vigilance, haste: a +1/+1 counter on
  it.
- **Veteran Guardmouse** {3}{R/W}, 3/4: it gets +1/+0 and first strike until
  end of turn; scry 1. Its hybrid cost was left out at import (the engine
  couldn't pay hybrid mana then); it's {3}{R/W} now, from the card.

Not exact yet (docs/decisions.md): a copy of a spell that targets the
creature doesn't make it "become the target", so valiant (and ward) don't
trigger on copies.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB4: Valiant).

## BLB5: Forage and Food, part 1 (built 2026-12-22)

**Forage** (rule 701.61) is "exile three cards from your graveyard or
sacrifice a Food". It's one helper (`engine/src/forage.ts`) used two ways:

- **As an effect** ("you may forage"): the `Forage` effect asks for the
  cards (choice purpose `forage`): a Food you control, or exactly three cards
  from your graveyard, or none when it's optional. Anything else is refused.
  With no Food and fewer than three cards, nothing is asked. "If you do" and
  "when you do" read that choice, as for other "you may" costs.
- **As a cost**: an activated ability's `cost.forage`, a spell's
  `additionalCost.forage` (with `orMana` for "forage or pay {B}"), and a paid
  mana ability's `paidForage`. The legal actions list one way per Food and
  one for three graveyard cards; that one carries the whole graveyard as
  `costPool`, so any three can be chosen (as escape does).
- Foraging makes a `Foraged` event, and "whenever you forage" is the
  `YouForage` trigger.

The 13 cards:

- **Feed the Cycle** {1}{B} instant: as an additional cost, forage or pay
  {B}; destroy target creature or planeswalker.
- **Bushy Bodyguard** {1}{G}, 2/1, offspring {2}: when it enters, you may
  forage; if you do, two +1/+1 counters on it. Its offspring copy shows its
  own printed token (TBLB 20, new).
- **Curious Forager** {2}{G}, 3/2: when it enters, you may forage; when you
  do, return target permanent card from your graveyard to your hand (a
  reflexive trigger, so the target is chosen after foraging).
- **Thornvault Forager** {1}{G}, 2/2: {T}: add {G}; {T}, forage: add two
  mana in any combination of colors; {3}{G}, {T}: search your library for a
  Squirrel card, reveal it, put it into your hand.
- **Treetop Sentries** {3}{G}, 2/4, reach: when it enters, you may forage;
  if you do, draw a card.
- **Camellia, the Seedmiser** {1}{B}{G}, 3/3 legendary, menace: other
  Squirrels you control have menace; whenever you sacrifice one or more Foods,
  create a 1/1 green Squirrel (TBLB 23, new); {2}, forage: a +1/+1 counter on
  each other Squirrel you control.
- **Corpseberry Cultivator** {1}{B/G}{B/G}, 2/3: at the beginning of combat
  on your turn, you may forage; whenever you forage (by any effect or cost),
  a +1/+1 counter on it. Its hybrid cost was left out at import; it's read
  from the card now.
- **Savor** {1}{B} instant: target creature gets -2/-2 until end of turn;
  create a Food.
- **Cache Grab** {1}{G} instant: mill four; you may put a permanent card
  milled this way into your hand; if you control a Squirrel or put a Squirrel
  card into your hand this way, create a Food (`ifControlOrChoseSubtype`).
- **Honored Dreyleader** {2}{G}, 1/1, trample: enters with a +1/+1 counter
  for each other Squirrel and/or Food you control; whenever another Squirrel
  or Food you control enters, a +1/+1 counter on it.
- **Pawpatch Formation** {1}{G} instant: destroy target creature with
  flying, or target enchantment, or draw a card and create a Food.
- **Vinereap Mentor** {B}{G}, 3/2: a Food when it enters and when it dies.
- **Bumbleflower's Sharepot** {2} artifact: a Food when it enters; {5},
  {T}, sacrifice it: destroy target nonland permanent (sorcery speed).

On the board, a forage cost opens a menu: sacrifice a Food (identical Food
tokens show once), exile three cards from your graveyard (picked one at a
time), or, for Feed the Cycle, pay {B}. Thornvault's forage mana is a choice
in its mana menu. The computer forages with its three least useful graveyard
cards before it gives up a Food. It doesn't use Thornvault's forage mana
ability when it pays for spells (it taps it for {G}).

Also fixed: Pawpatch Formation, Sureshot Sower and Konstrari Charm read
"target creature with flying" as any creature (their filter used a field the
engine ignores); card validation now refuses that field.

Part 2 built the other five (below).

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB5, part 1: Forage and Food).

## BLB5: Forage and Food, part 2 (built 2026-12-22)

Five cards that needed more rules:

- **Bonecache Overseer** {B}, 1/1 Squirrel Warlock: {T}, pay 1 life: draw a
  card, activated only if three or more cards left your graveyard this turn
  or you've sacrificed a Food this turn. Every way out of the graveyard
  counts (exile, hand, library, the battlefield, a spell cast from it); each
  player's count is `cardsLeftGraveyard` (per turn) and a sacrificed Food
  sets `sacrificedFoodTurn` (the ability's `ifCardsLeftGraveyardOrFoodSacrificed`).
- **Scavenger's Talent** {B} Class: whenever one or more creatures you
  control die, a Food (once each turn). Level 2 ({1}{B}): whenever you
  sacrifice a permanent, target player mills two. Level 3 ({2}{B}): at your
  end step, you may sacrifice three other nonland permanents; if you do,
  return a creature card from your graveyard to the battlefield with a
  finality counter. The sacrifice is exactly three or none (an optional
  `Sacrifice` with `exactly`), and nothing is asked with fewer than three;
  the creature can be one just sacrificed.
- **Osteomancer Adept** {1}{B}, 2/2 deathtouch: {T}: until end of turn, you
  may cast creature spells from your graveyard by foraging in addition to
  their other costs; one cast this way enters with a finality counter
  (`ForageCastFromGraveyard`, the player's `forageCastTurn`, and a cast
  action's `forageCast`). Its mana cost is still paid, and its timing rules
  still apply.
- **Ygra, Eater of All** {3}{B}{G}, 6/6 legendary: ward—sacrifice a Food
  (Emrakul's ward-sacrifice with a filter). Other creatures, every player's,
  are Food artifacts in addition to their other types and have "{2}, {T},
  Sacrifice this permanent: You gain 3 life" (the static
  `otherCreaturesAreFoodArtifacts`, applied after the other type effects).
  Whenever a Food is put into a graveyard from the battlefield (a token, or a
  creature that was a Food), two +1/+1 counters on Ygra.
- **Sugar-Coat** {2}{U} Aura, flash, enchant creature or Food: the
  enchanted permanent is a colorless Food artifact with "{2}, {T}, Sacrifice
  this artifact: You gain 3 life" and loses all other card types and
  abilities (the ability it gives has the Aura's timestamp, so it survives
  the loss).

A permanent leaving the battlefield now keeps its definition as it last
existed whenever its subtypes differ from its card's (a creature that was a
Food because of Ygra or Sugar-Coat, or an Insect from Darksteel Mutation):
"whenever a Food is put into a graveyard" sees the Food, and its own
leave-the-battlefield abilities are the ones it had then.

On the board, a creature card that can be cast by foraging opens the forage
menu (sacrifice a Food, or exile three graveyard cards one at a time), with
"Cast it without foraging" when another permission also allows it. The
computer pays Scavenger's Talent's level 3 only with spare tokens and only
for a creature card worth more; it doesn't sacrifice its creatures for 3
life because Ygra gives them a Food's ability.

Not exact yet: a creature card whose own additional or alternative cost
chooses cards (a sacrifice, discard or behold) can't be cast by foraging with
Osteomancer Adept (docs/decisions.md).

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB5, part 2).

## BLB6: Expend (built 2026-12-22)

Expend counts the mana a player spends to cast spells each turn (on any
turn, theirs or not). "Whenever you expend N" triggers as that total reaches
N: once each turn, on the spell whose mana takes it from below N to N or
more. A single spell can pass several thresholds (an eight-mana spell
triggers both of Muerra's abilities). Mana spent on abilities doesn't count,
and neither do copies or spells cast without paying mana. The engine keeps
the total in the player's `manaSpentOnSpellsThisTurn` (cleared as each turn
starts); a `SpellCast` event carries `spentBefore`, and a trigger is
`{ when: 'YouExpend', expend: N }`.

The cards:

- **Wandertale Mentor** {R}{G}, 2/2: expend 4, a +1/+1 counter on it.
  {T}: Add {R} or {G}.
- **Roughshod Duo** {2}{R}, 3/2 trample: expend 4, target creature you
  control gets +1/+1 and trample until end of turn.
- **Teapot Slinger** {3}{R}, 3/4 menace: expend 4, 2 damage to each
  opponent.
- **Bakersbane Duo** {1}{G}, 2/2: enters with a Food; expend 4, +1/+1 until
  end of turn.
- **Bark-Knuckle Boxer** {1}{G}, 3/2: expend 4, indestructible until end of
  turn.
- **Brambleguard Veteran** {1}{G}{G}, 3/4: expend 4, Raccoons you control
  get +1/+1 and vigilance until end of turn.
- **Junkblade Bruiser** {3}{R/G}{R/G}, 4/5 trample: expend 4, +2/+1 until
  end of turn. (Its imported data had no mana cost; it now has the printed
  one.)
- **Byway Barterer** {2}{R}, 3/3 menace: expend 4, you may discard your hand
  and draw two cards (an empty hand can be discarded too). The computer does
  it only when its hand holds two cards or fewer.
- **Hoarder's Overflow** {1}{R} enchantment: a stash counter as it enters
  and on expend 4. {1}{R}, Sacrifice it: discard your hand, then draw a card
  for each stash counter it had. An ability that counts its source's counters
  now uses the counters the source had as it left the battlefield (rule
  608.2h), so the sacrifice doesn't lose them. 'stash' is a new counter kind.
- **Muerra, Trash Tactician** {1}{R}{G}, 2/4 legendary: at the beginning of
  your first main phase, add {R} or {G} for each Raccoon you control (Muerra
  included), each mana chosen separately. Expend 4: gain 3 life. Expend 8:
  exile the top two cards of your library; until the end of your next turn,
  you may play them.
- **Pyreswipe Hawk** (BLC) {3}{R}{R}, 4/4 flying, haste: when it attacks,
  +X/+0, X the greatest mana value among artifacts you control. Expend 6:
  gain control of up to one target artifact for as long as you control the
  Hawk.
- **Trailtracker Scout** (BLC) {1}{G}, 1/3: {T}: Add one mana of any color.
  Expend 8: return up to one target permanent card from your graveyard to
  your hand.

Found on the way: Craterclaw Colossus and Aerid Konstrari (Reality Fracture)
gave "+X/+0, X the number of artifacts you control" in a form the engine
didn't read (their power showed as text). Both now use the engine's amount
form, and card validation rejects the old one.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB6) and
`packages/bots/test/fra-cards.test.ts` (Craterclaw Colossus, Aerid
Konstrari).

## BLB7: Threshold and the Seasons (built 2026-12-23)

**The Seasons.** "Choose up to five {P} worth of modes. You may choose the
same mode more than once" (rule 700.2h). A card's `chooseModes` now takes
`pawprints`, the {P} cost of each mode (1, 2 and 3 for every Season), and
`max` is then the {P} total (5). The legal casts list every way to spend up
to five {P}, at least one mode: 15 of them for costs 1, 2 and 3 (five {P}
once, or {P}{P}{P} with {P}{P}, and so on). A choice over five {P} is
rejected. The chosen modes happen in printed order, so a repeated mode runs
back to back, each with its own targets.

On the board, a mode that may be chosen more than once shows a −/count/+
row instead of a checkbox, with "N of 5 {P} chosen" above. This also fixes
Moment of Reckoning (Strixhaven), whose repeated modes the board couldn't
pick before (the engine already took them).

- **Season of the Burrow** {3}{W}{W}: {P} a 1/1 Rabbit; {P}{P} exile target
  nonland permanent, its controller draws a card; {P}{P}{P} return target
  permanent card with mana value 3 or less from your graveyard to the
  battlefield with an indestructible counter.
- **Season of Weaving** {4}{U}{U}: {P} draw a card; {P}{P} choose an
  artifact or creature you control (as it resolves, not targeted) and create
  a token copy of it; {P}{P}{P} return each nonland, nontoken permanent to
  its owner's hand.
- **Season of Loss** {3}{B}{B}: {P} each player sacrifices a creature of
  their choice; {P}{P} draw a card for each creature that died under your
  control this turn (one sacrificed by the first mode counts); {P}{P}{P} each
  opponent loses life equal to the creature cards in your graveyard.
- **Season of the Bold** {3}{R}{R}: {P} a tapped Treasure; {P}{P} exile the
  top two cards of your library, playable until the end of your next turn;
  {P}{P}{P} until the end of your next turn, whenever you cast a spell, 2
  damage to up to one target creature. That delayed trigger is new: a
  `CreateDelayedTrigger` with `throughYourNextTurn` lasts through its
  controller's next turn and ends at that turn's cleanup.
- **Season of Gathering** {4}{G}{G}: {P} put a +1/+1 counter on a creature
  you control (chosen as it resolves) and it gains vigilance and trample
  until end of turn; {P}{P} choose artifact or enchantment, then destroy all
  permanents of that type; {P}{P}{P} draw cards equal to the greatest power
  among creatures you control. New: the `ChooseCardType` effect (the choice
  is the resolving spell's `chosenCardType`) and Destroy's
  `ofChosenCardType`. The computer picks the type whose permanents cost its
  opponents more.

**Threshold** (seven or more cards in your graveyard):

- **Mindwhisker** {2}{U}, 3/2: at the beginning of your upkeep, surveil 1.
  Threshold: creatures your opponents control get -1/-0.
- **Nightwhorl Hermit** {2}{U}, 1/4 vigilance. Threshold: +1/+0 and can't be
  blocked.
- **Shoreline Looter** {1}{U}, 1/1, can't be blocked. Whenever it deals
  combat damage to a player, draw a card, then discard a card unless you have
  threshold.
- **Thought-Shucker** {1}{U}, 1/3: {1}{U}: a +1/+1 counter on it and draw a
  card; only with threshold, and only once. New: an activated ability's
  `onlyOnce` ("activate only once": once for as long as the permanent
  stays, like exhaust).
- **Persistent Marshstalker** {1}{B}, 3/1: +1/+0 for each other Rat you
  control. Threshold: whenever you attack with one or more Rats, you may pay
  {2}{B} to return it from your graveyard tapped and attacking.
- **Mind Drill Assailant** {2}{U/B}{U/B}, 2/5. Threshold: +3/+0.
  {2}{U/B}: surveil 1. (Its imported data had no mana cost and couldn't be
  cast; it now has the printed one.)
- **Tidecaller Mentor** {1}{U}{B}, 3/3 menace: when it enters with
  threshold, return up to one target nonland permanent to its owner's hand.

Not exact yet: the threshold condition on Tidecaller Mentor's and Persistent
Marshstalker's triggers is checked when they trigger, not again as they
resolve (rule 603.4). That is the engine-wide "Intervening 'if' checked again
on resolution" row in `docs/decisions.md`.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB7) and
`packages/client/test/mode-choice.test.ts` (the board's mode picker).

## BLB8a: white (built 2026-12-23)

The set's 22 remaining white cards. (The white Commander-deck cards, Jacked
Rabbit, Murmuration and Tempt with Bunnies, wait for the BLC groups.)

New in the engine:

- "When this Class becomes level N" (rule 716.2a): gaining a level records
  a `ClassLevelGained` event, and a trigger `{ when: 'ClassLevelGained',
  classLevel: N }` on the Class answers it.
- The count `OpponentsWithMoreLife`, for Beza's "if an opponent has more life
  than you" (lands, creatures and cards in hand were already counted).
- The static condition `lostLifeThisTurn` ("as long as you've lost life this
  turn").
- The trigger condition `ifGainedOrLostLifeThisTurn`.
- The filter `manaValueLessThanSubject` ("with lesser mana value" than the
  creature that died).
- The effect condition `ifPreviousTargetPowerAtMost`, which reads an exiled
  creature's last known power ("if that creature had power 2 or less").
- `returnCounter` on Exile with `returnAtNextEndStep`: the kind of counter it
  comes back with (a flying counter).
- The Wall token (0/4 defender, tblb 4).

The cards:

- **Beza, the Bounding Spring** {2}{W}{W}, 4/5 legendary: as it enters, a
  Treasure if an opponent controls more lands than you, 4 life if an opponent
  has more life, two 1/1 Fish if an opponent controls more creatures (Beza
  counts itself), and a card if an opponent has more cards in hand. Each is
  checked as that part happens.
- **Brave-Kin Duo** {W}, 1/1: {1}, {T}: target creature gets +1/+1 until end
  of turn, as a sorcery.
- **Builder's Talent** {1}{W} Class: a 0/4 Wall as it enters. Level 2 ({W}):
  whenever one or more noncreature, nonland permanents you control enter, a
  +1/+1 counter on target creature you control. Level 3 ({4}{W}): as it
  becomes level 3, return target noncreature, nonland permanent card from
  your graveyard to the battlefield.
- **Caretaker's Talent** {2}{W} Class: whenever one or more tokens you
  control enter, draw a card (once each turn). Level 2 ({W}): as it becomes
  level 2, a token copy of target token you control. Level 3 ({3}{W}):
  creature tokens you control get +2/+2.
- **Carrot Cake** {1}{W} Food: a Rabbit and scry 1 as it enters and again
  when you sacrifice it. {2}, {T}, Sacrifice it: gain 3 life.
- **Driftgloom Coyote** {3}{W}{W}, 3/4: as it enters, exile target creature
  an opponent controls until the Coyote leaves; a +1/+1 counter on the Coyote
  if that creature had power 2 or less.
- **Essence Channeler** {1}{W}, 2/1: flying and vigilance as long as you've
  lost life this turn; a +1/+1 counter whenever you gain life; when it dies,
  its counters go on target creature you control.
- **Feather of Flight** {1}{W} Aura with flash: draw a card as it enters;
  enchanted creature gets +1/+0 and has flying.
- **Harvestrite Host** {2}{W}, 3/3: whenever it or another Rabbit you
  control enters, target creature you control gets +1/+0 until end of turn;
  the second time this resolves in a turn, draw a card too.
- **Jackdaw Savior** {2}{W}, 3/1 flying: whenever it or another creature you
  control with flying dies, return another target creature card with lesser
  mana value from your graveyard to the battlefield.
- **Lifecreed Duo** {1}{W}, 1/2 flying: 1 life whenever another creature you
  control enters.
- **Mabel's Mettle** {1}{W} instant: target creature gets +2/+2 and up to one
  other target creature gets +1/+1 until end of turn.
- **Pileated Provisioner** {4}{W}, 3/4 flying: as it enters, a +1/+1 counter
  on target creature you control without flying.
- **Rabbit Response** {2}{W}{W} instant: creatures you control get +2/+1
  until end of turn; scry 2 if you control a Rabbit.
- **Salvation Swan** {3}{W}, 3/3 flash, flying: whenever it or another Bird
  you control enters, exile up to one target creature you control without
  flying; it returns under its owner's control at the beginning of the next
  end step with a flying counter.
- **Seasoned Warrenguard** {W}, 1/2: +2/+0 until end of turn when it attacks
  while you control a token.
- **Sonar Strike** {1}{W} instant: 4 damage to target attacking, blocking or
  tapped creature; 3 life if you control a Bat.
- **Star Charter** {3}{W}, 3/1 flying: at the beginning of your end step, if
  you gained or lost life this turn, look at the top four cards; you may
  reveal a creature card with power 3 or less and put it into your hand; the
  rest go on the bottom in a random order.
- **Thistledown Players** {2}{W}, 3/3: when it attacks, untap target nonland
  permanent.
- **Valley Questcaller** {1}{W}, 2/3: other Rabbits, Bats, Birds and Mice you
  control get +1/+1; whenever one or more of them enter, scry 1.
- **Warren Elder** {1}{W}, 2/2: {3}{W}: creatures you control get +1/+1
  until end of turn.
- **Wax-Wane Witness** {3}{W}, 2/4 flying, vigilance: +1/+0 until end of turn
  whenever you gain or lose life during your turn.

Not exact yet: Salvation Swan's creature returns as the end step begins,
without using the stack, and gets its flying counter just after it enters
(the engine does the same for Ennis and Parting Gust). Recorded in
`docs/decisions.md`.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB8a).

## BLB8b: blue (built 2026-12-23)

The set's 28 remaining blue cards, in two parts. Part 1 is the 22 below;
part 2 is the six that need more new engine work: Dour Port-Mage ("leave
the battlefield without dying"), Eluge, the Shoreless Sea (flood counters,
and a cost reduction of {U} or {1}), Long River Lurker ("whenever that
creature deals combat damage this turn"), Mockingbird (a copy limited by the
mana spent), Portent of Calamity (one card of each card type) and Wishing
Well (a coin counter, then a free cast of that mana value).

New in the engine for part 1:

- The static `cantBeBlockedByPowerAtLeast` ("can't be blocked by creatures
  with power 2 or greater").
- The static `yourNoncreatureSpellsHaveFlash` ("you may cast noncreature
  spells as though they had flash").
- `LoseAllAbilities` and `SetBasePT` with `untilYourNextTurn`
  (`CardInstance.lostAbilitiesUntilTurnOf`, cleared as that player's turn
  begins).
- The cost reduction `ifTargetsAttackingOrTappedCreature`.
- `entersTappedUnless.yourTurn` ("enters tapped if it's not your turn").
- The activation condition `ifSourcePowerAtLeast` ("activate only if
  Kitsa's power is 3 or greater").
- The trigger condition `ifAnotherCreatureEnteredThisTurn`, from a count of
  creatures that entered under each player's control this turn
  (`PlayerState.creaturesEntered`).
- `amountIfYouControl`: an amount that changes if you control something ("if
  you control a Bird, ... {4} instead").
- The Otter token (1/1 blue and red, prowess, tblb 25).

The cards:

- **Azure Beastbinder** {1}{U}, 1/3 vigilance: can't be blocked by creatures
  with power 2 or greater. When it attacks, up to one target artifact,
  creature or planeswalker an opponent controls loses all abilities until
  your next turn; a creature also has base power and toughness 2/2 until
  then.
- **Bellowing Crier** {1}{U}, 2/1: draw a card, then discard a card, as it
  enters.
- **Calamitous Tide** {4}{U}{U} sorcery: up to two target creatures return to
  their owners' hands; draw two cards, then discard a card.
- **Daring Waverider** {4}{U}{U}, 4/4: as it enters, you may cast target
  instant or sorcery card with mana value 4 or less from your graveyard for
  free; it's exiled instead of going to the graveyard.
- **Dazzling Denial** {1}{U} instant: counter target spell unless its
  controller pays {2}, or {4} if you control a Bird.
- **Dire Downdraft** {3}{U} instant: {1} less if it targets an attacking or
  tapped creature; the creature's owner puts it on the top or bottom of
  their library.
- **Eddymurk Crab** {5}{U}{U}, 5/5 flash: {1} less for each instant and
  sorcery card in your graveyard; enters tapped if it's not your turn; taps
  up to two target creatures as it enters.
- **Gossip's Talent** {1}{U} Class: surveil 1 whenever a creature you control
  enters. Level 2 ({1}{U}): whenever you attack, target attacking creature
  with power 3 or less can't be blocked this turn. Level 3 ({3}{U}): whenever
  a creature you control deals combat damage to a player, you may exile it,
  then return it under its owner's control.
- **Kitsa, Otterball Elite** {1}{U}, 1/3 vigilance, prowess: {T}: draw a
  card, then discard a card. {2}, {T}: copy target instant or sorcery spell
  you control (new targets allowed), only while Kitsa's power is 3 or
  greater.
- **Knightfisher** {3}{U}{U}, 4/5 flying: a 1/1 Fish whenever another nontoken
  Bird you control enters.
- **Lightshell Duo** {3}{U}, 3/4 prowess: surveil 2 as it enters.
- **Otterball Antics** {1}{U} sorcery: a 1/1 Otter with prowess, with a +1/+1
  counter if the spell wasn't cast from your hand. Flashback {3}{U}.
- **Pearl of Wisdom** {2}{U} sorcery: {1} less if you control an Otter; draw
  two cards.
- **Plumecreed Escort** {1}{U}, 2/1 flash, flying: target creature you control
  gains hexproof until end of turn as it enters.
- **Run Away Together** {1}{U} instant: two target creatures controlled by
  different players return to their owners' hands.
- **Shore Up** {U} instant: target creature you control gets +1/+1 and
  hexproof until end of turn; untap it.
- **Skyskipper Duo** {4}{U}, 3/3 flying: as it enters, exile up to one other
  target creature you control; it returns at the beginning of the next end
  step.
- **Spellgyre** {2}{U}{U} instant: counter target spell, or surveil 2, then
  draw two cards.
- **Splash Portal** {U} sorcery: exile target creature you control, then
  return it; draw a card if it's a Bird, Frog, Otter or Rat.
- **Stormchaser's Talent** {U} Class: a 1/1 Otter with prowess as it enters.
  Level 2 ({3}{U}): as it becomes level 2, return target instant or sorcery
  card from your graveyard to your hand. Level 3 ({5}{U}): an Otter whenever
  you cast an instant or sorcery spell.
- **Valley Floodcaller** {2}{U}, 2/2 flash: you may cast noncreature spells as
  though they had flash; whenever you cast a noncreature spell, Birds, Frogs,
  Otters and Rats you control get +1/+1 until end of turn and untap.
- **Waterspout Warden** {2}{U}, 3/2: gains flying until end of turn when it
  attacks, if another creature entered the battlefield under your control
  this turn.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB8b part 1).

### BLB8b part 2 (built 2026-12-23)

New in the engine for part 2:

- The trigger field `leavesNotTo` ("leave the battlefield without dying":
  not to a graveyard).
- Flood and coin counters. `AddCounters` with `subtypeWhileCounter`: the
  land is an Island in addition to its other types for as long as it has a
  flood counter on it (`CardInstance.subtypesWhileCounter`, with the
  effect's own timestamp; redacted as `copy`). An Island taps for {U}.
- The count `LandsYouControlWithFloodCounters`, and two `spellCostReduction`
  fields: `firstInstantOrSorcery` and `colorOrGeneric` (each reduction takes
  off a {U}, or {1} once the cost has no {U} left).
- Delayed triggers that follow a kept target remember its object
  (`subjectObject`), so a creature that became a new object (rule 400.7)
  isn't "that creature" anymore. Damage events always carry the source's
  object as it dealt the damage. A one-or-more delayed trigger triggers once
  per event ("whenever that creature deals combat damage" once per combat
  damage step, however many creatures it dealt damage to).
- `entersAsCopyManaValueAtMostSpent` and `entersAsCopyExcept` for the enter-
  as-copy rule (rule 707.9b: the exceptions are part of the copy).
- `LookAtTopPutMatching` with `lookTo: 'exile'` and
  `castOneFreeIfExiledAtLeast`, reusing Atraxa's one-card-per-type choice and
  Abstract Performance's "cast one free, the rest into your hand" step.
- The filter `manaValueEqualsSourceCounters` (its source's counters, or its
  last counters if it has left the battlefield: rule 608.2h).

The cards:

- **Dour Port-Mage** {1}{U}, 1/3: whenever one or more other creatures you
  control leave the battlefield without dying, draw a card (once for
  creatures leaving together). {1}{U}, {T}: return another target creature
  you control to its owner's hand.
- **Eluge, the Shoreless Sea** {1}{U}{U}{U}, legendary 0/0: power and
  toughness equal to the number of Islands you control. Whenever it enters
  or attacks, put a flood counter on target land, which is an Island in
  addition to its other types while it has one. The first instant or
  sorcery spell you cast each turn costs {U} (or {1}) less for each land you
  control with a flood counter on it.
- **Long River Lurker** {2}{U}, 2/3, ward {1}: other Frogs you control have
  ward {1}. As it enters, target creature you control can't be blocked this
  turn; whenever that creature deals combat damage this turn, you may exile
  it, then return it under its owner's control.
- **Mockingbird** {X}{U}, 1/1 flying: you may have it enter as a copy of any
  creature on the battlefield with mana value up to the mana spent to cast
  it, except it's a Bird in addition to its other types and has flying.
- **Portent of Calamity** {X}{U} sorcery: reveal the top X cards; for each
  card type, you may exile one card of that type from among them, and the
  rest go into your graveyard. With four or more exiled, you may cast a
  spell from among them without paying its mana cost; the rest of the
  exiled cards go into your hand.
- **Wishing Well** {3}{U} artifact: {T}: put a coin counter on it, as a
  sorcery. When you do, you may cast target instant or sorcery card with
  mana value equal to its coin counters from your graveyard without paying
  its mana cost; it's exiled instead of going to your graveyard.

Not exact: Eluge's reduction takes off {U} symbols and then generic mana,
not hybrid or Phyrexian {U} symbols (docs/decisions.md).

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB8b part 2).

## BLB8c: black (built 2026-12-23)

The set's 24 remaining black cards: the 23 mono-black ones and Wick, the
Whorled Mind (black, with {U}{B}{R} in its ability). None of them are in the
Commander decks.

New in the engine:

- Counts: `CreatureCardsYouOwnInExileAndGraveyard` (face-down exiled cards
  have no characteristics, so they don't count), `OpponentsWithOneOrFewerCardsInHand`
  and `BlightCountersOnThis` (its last known counters once it has left the
  battlefield: rule 608.2h). Blight counters.
- The trigger condition `ifActivePlayerHandAtMost` ("if that player has one
  or fewer cards in hand").
- Effect fields: `exileInstead` on `Sacrifice` and `Discard` ("exiles an
  enchantment they control", "exiles a card from their hand"; the choice
  carries it too), `ifPreviousTargetLostLifeThisTurn` (true, or false for
  "otherwise"), `ifYouControlNone`, `ifMilled` on `ReflexiveTrigger` ("mill
  three cards. When you do", counted as the cards are milled), and `repeat`
  on `LoseLifeUnlessSacrificeOrDiscard` ("for each blight counter on it,
  each opponent loses 4 life unless..."). Each repetition is its own choice,
  one player at a time, and a player with nothing to give up just loses the
  life.
- The static `baseToughness` (base toughness only, in layer 7b with the
  other base power and toughness effects, ordered by timestamp).
- The cost reduction `perSacrificedX` ("{1} less for each permanent
  sacrificed this way" with `additionalCost.sacrificeX`).
- `ChooseCounterRecipients` with `exactly` (exactly one Snail).
- The Snail token (TBLB 14).

The cards:

- **Agate-Blade Assassin** {1}{B}, 1/3: whenever it attacks, defending
  player loses 1 life and you gain 1 life.
- **Bandit's Talent** {1}{B} Class: as it enters, each opponent discards two
  cards unless they discard a nonland card. Level 2 ({B}): at the beginning
  of each opponent's upkeep, if that player has one or fewer cards in hand,
  they lose 2 life. Level 3 ({3}{B}): at the beginning of your draw step,
  draw a card for each opponent with one or fewer cards in hand.
- **Bonebind Orator** {1}{B}, 2/2: {3}{B}, exile it from your graveyard:
  return another target creature card from your graveyard to your hand.
- **Daggerfang Duo** {2}{B}, 3/2 deathtouch: as it enters, you may mill two.
- **Diresight** {2}{B} sorcery: surveil 2, draw two, lose 2 life.
- **Downwind Ambusher** {3}{B}, 4/2 flash: as it enters, choose one: target
  creature an opponent controls gets -1/-1, or destroy target creature an
  opponent controls that was dealt damage this turn.
- **Early Winter** {4}{B} instant: exile target creature, or target opponent
  exiles an enchantment they control.
- **Fell** {1}{B} sorcery: destroy target creature.
- **Glidedive Duo** {4}{B}, 3/3 flying: as it enters, each opponent loses 2
  life and you gain 2.
- **Hazel's Nocturne** {3}{B} instant: return up to two target creature cards
  from your graveyard to your hand; each opponent loses 2 life and you gain 2.
- **Huskburster Swarm** {7}{B}, 6/6 menace, deathtouch: {1} less for each
  creature card you own in exile and in your graveyard.
- **Maha, Its Feathers Night** {3}{B}{B}, legendary 6/5 flying, trample, ward
  (discard a card): creatures your opponents control have base toughness 1
  (counters and pumps still apply on top).
- **Moonstone Harbinger** {2}{B}, 1/3 flying, deathtouch: whenever you gain
  or lose life during your turn, Bats you control get +1/+0 and gain
  deathtouch until end of turn; once each turn.
- **Psychic Whorl** {2}{B} sorcery: target opponent discards two cards; then
  surveil 2 if you control a Rat.
- **Ravine Raider** {B}, 1/1 menace: {1}{B}: +1/+1 until end of turn.
- **Rottenmouth Viper** {5}{B}, 6/6: as an additional cost you may sacrifice
  any number of nonland permanents, and it costs {1} less for each. Whenever
  it enters or attacks, put a blight counter on it; then for each blight
  counter on it, each opponent loses 4 life unless they sacrifice a nonland
  permanent or discard a card.
- **Ruthless Negotiation** {B} sorcery: target opponent exiles a card from
  their hand; cast from a graveyard, you also draw a card. Flashback {4}{B}.
- **Scales of Shale** {2}{B} instant, affinity for Lizards: target creature
  gets +2/+0 and gains lifelink and indestructible until end of turn.
- **Sinister Monolith** {3}{B} artifact: at the beginning of combat on your
  turn, each opponent loses 1 life and you gain 1. {T}, pay 2 life,
  sacrifice it: draw two, as a sorcery.
- **Starlit Soothsayer** {2}{B}, 2/2 flying: at your end step, if you gained
  or lost life this turn, surveil 1.
- **Thought-Stalker Warlock** {2}{B}, 2/2 menace: as it enters, choose target
  opponent. If they lost life this turn, they reveal their hand, you choose a
  nonland card from it and they discard it; otherwise they discard a card.
- **Valley Rotcaller** {1}{B}, 1/3 menace: whenever it attacks, each opponent
  loses X life and you gain X, X the number of other Squirrels, Bats,
  Lizards and Rats you control.
- **Wick, the Whorled Mind** {3}{B}, legendary 2/4: whenever it or another
  Rat you control enters, create a 1/1 black Snail if you don't control a
  Snail; otherwise put a +1/+1 counter on a Snail you control. {U}{B}{R},
  sacrifice a Snail: it deals damage equal to the Snail's power to each
  opponent, then you draw that many cards.
- **Wick's Patrol** {4}{B}{B}, 5/3: as it enters, mill three. When you do,
  target creature an opponent controls gets -X/-X until end of turn, X the
  greatest mana value among cards in your graveyard.

Not exact: Bandit's Talent's level 2 "if that player has one or fewer cards
in hand" is checked when it triggers, not again as it resolves (the
engine-wide intervening-"if" row in docs/decisions.md).

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB8c, 22 tests).

## BLB8d: red, part 1 (built 2026-12-24)

19 of the set's 25 red cards: 18 mono-red ones and Flamecache Gecko (red,
with {B} in its ability). None of them are in the Commander decks. Part 2 is
the six left (Artist's Talent; Blacksmith's Talent; Dragonhawk, Fate's
Tempest; Reptilian Recruiter; Sunspine Lynx; Valley Flamecaller), which
need damage-increase statics, "players can't gain life" and "damage can't be
prevented", a Sword token and a Class that attaches Equipment.

New in the engine:

- "If an opponent lost life this turn" in three places, all read from each
  living opponent's life lost this turn (`opponentLostLifeThisTurn` in
  `state.ts`): the activation condition `ifOpponentLostLifeThisTurn` (Hired
  Claw), the intervening trigger condition of the same name (Flamecache
  Gecko), and the card field `entersWithCountersIf: 'opponentLostLifeThisTurn'`
  (Frilled Sparkshooter; checked as it enters, by `entryCounters`, for cards,
  tokens and copies alike).
- A token copy made from the source's last known information (offspring's
  path, now also Stormsplitter's) keeps "exile that token at the beginning of
  the next end step"; it had been dropped on that path.
- Narration: one-color mana ("add {R}", "add {B}{R}", and "until end of turn,
  you don't lose this mana"), "+X/+0 where X is this creature's power", "a
  noncreature or Otter spell", "their second spell each turn", "one or more
  Lizards you control", "discard a card" in activation costs, "Activate only
  as a sorcery", Festival of Embers' two statics and Frilled Sparkshooter's
  counter.

The cards:

- **Agate Assault** {2}{R} sorcery: choose one. 4 damage to target creature,
  and if it would die this turn it's exiled instead; or exile target artifact.
- **Alania's Pathmaker** {3}{R}, 4/2 Otter Wizard: when it enters, exile the
  top card of your library; you may play it until the end of your next turn.
- **Brambleguard Captain** {3}{R}, 2/3 Mouse Soldier: at the beginning of
  combat on your turn, target creature you control gets +X/+0 until end of
  turn, X this creature's power as the ability resolves.
- **Brazen Collector** {1}{R}, 2/1 first strike Raccoon Rogue: whenever it
  attacks, add {R}; the mana stays until end of turn.
- **Conduct Electricity** {4}{R} instant: 6 damage to target creature and 2
  to up to one target creature token.
- **Festival of Embers** {4}{R} enchantment: during your turn you may cast
  instant and sorcery spells from your graveyard by paying 1 life more; cards
  and tokens that would go to your graveyard from anywhere are exiled instead;
  {1}{R}: sacrifice it.
- **Frilled Sparkshooter** {3}{R}, 3/3 reach, menace Lizard Archer: enters
  with a +1/+1 counter if an opponent lost life this turn.
- **Harnesser of Storms** {2}{R}, 1/4 Otter Wizard: once each turn, when you
  cast a noncreature or Otter spell, you may exile the top card of your
  library and play it this turn.
- **Hearthborn Battler** {2}{R}, 2/3 haste Lizard Warlock: whenever a player
  casts their second spell each turn, 2 damage to target opponent.
- **Hired Claw** {R}, 1/2 Lizard Mercenary: whenever you attack with one or
  more Lizards, 1 damage to target opponent; {1}{R}: a +1/+1 counter on it,
  only if an opponent lost life this turn and only once each turn.
- **Kindlespark Duo** {2}{R}, 1/3 Lizard Otter: {T}: 1 damage to target
  opponent; whenever you cast a noncreature spell, untap it.
- **Might of the Meek** {R} instant: target creature gains trample, and gets
  +1/+0 too if you control a Mouse, until end of turn; draw a card.
- **Playful Shove** {1}{R} sorcery: 1 damage to any target; draw a card.
- **Rabid Gnaw** {1}{R} instant: target creature you control gets +1/+0 until
  end of turn, then deals damage equal to its power to target creature you
  don't control.
- **Raccoon Rallier** {1}{R}, 2/2 Raccoon Bard: {T}: target creature you
  control gains haste until end of turn, as a sorcery.
- **Stormsplitter** {3}{R}, 1/4 haste Otter Wizard: whenever you cast an
  instant or sorcery spell, create a token copy of it (as it last existed, if
  it has left), exiled at the beginning of the next end step.
- **Take Out the Trash** {1}{R} instant: 3 damage to target creature or
  planeswalker; if you control a Raccoon, you may discard a card, and if you
  do, draw a card.
- **War Squeak** {R} Aura: when it enters, target creature an opponent
  controls can't block this turn; the enchanted creature gets +1/+1 and has
  haste.
- **Flamecache Gecko** {1}{R}, 2/2 Lizard Warlock: when it enters, if an
  opponent lost life this turn, add {B}{R}; {1}{R}, discard a card: draw a
  card.

Nothing in this part is simplified.

Tests: `packages/bots/test/blb-set-cards.test.ts` (BLB8d part 1, 18 tests).

## BLB8d: red, part 2 (built 2026-12-25)

The last six red cards. None of them are in the Commander decks.

New in the engine:

- **Damage increases**: the static `damagePlus` ("it deals that much damage
  plus N instead"), with `sources` (a filter on the source), `noncombat` and
  `toOpponents` (an opponent or a permanent an opponent controls). It applies
  to sources its controller controls, after every doubling (Trance Kuja,
  Stagger); see docs/decisions.md. Tomik, Izzet Sparkmage's own field
  (`noncombatDamageToOpponentsPlusOne`) became `damagePlus` too.
- **"Players can't gain life"** (`playersCantGainLife`) and **"Damage can't
  be prevented"** (`damageCantBePrevented`, any damage, beside the existing
  combat-only field) as statics of a permanent.
- **"Damage to each player equal to the number of ... that player
  controls"** (`perPlayerMatching` on DealDamage).
- **"Attach target Equipment you control to up to one target creature you
  control"**: ChooseTarget for the Equipment, then Attach with
  `attachPreviousTarget`; the Equipment is read from its own target slot.
- **"For each of those cards that are still exiled"**: ExileTopCardToPlay
  records the cards it exiles (`exiledTopToPlay`, with their objects), a
  delayed trigger with `keepExiledToPlay` keeps them, and the amount
  `stillExiledThisWay` counts those still in exile as the same objects.
- **"If that creature's power is 2 or less or if you control another
  Lizard"** (`orIfYouControl` beside `ifPreviousTargetPowerAtMost`).
- Two bugs found on the way:
  - an "each matching" static with "during your turn" applied on every turn
    (Memorial Team Leader's +1/+0 to your other creatures stayed on during
    opponents' turns); it now checks the turn;
  - a delayed trigger that waits until it fires (`untilFires`: Mana Sculpt's
    "at the beginning of your next main phase") was dropped at the end of the
    turn it was made; cast on an opponent's turn, Mana Sculpt's mana never
    came. Such triggers now wait.
- Narration: the new statics (with their Class level), a Class's abilities
  in level order, "nonbasic lands", "equipped creatures you control", "during
  your turn", the Recruiter's one condition for its three effects, "at the
  beginning of your next end step" and "exile the top X cards, where X is".
- The Sword token (`sword-token-blb`, TBLB 28) is in `tokens.json`.

The cards:

- **Artist's Talent** {1}{R} Class: whenever you cast a noncreature spell,
  you may discard a card; if you do, draw a card. Level 2 ({2}{R}):
  noncreature spells you cast cost {1} less. Level 3 ({2}{R}): noncombat
  damage your sources would deal to an opponent or a permanent an opponent
  controls is that much plus 2.
- **Blacksmith's Talent** {R} Class: when it enters, create a Sword
  (Equipment, "Equipped creature gets +1/+1", equip {2}). Level 2 ({2}{R}):
  at the beginning of combat on your turn, attach target Equipment you
  control to up to one target creature you control. Level 3 ({3}{R}): during
  your turn, equipped creatures you control have double strike and haste.
- **Dragonhawk, Fate's Tempest** {3}{R}{R}, 5/5 flying legendary Bird
  Dragon: whenever it enters or attacks, exile the top X cards of your
  library, X the number of creatures you control with power 4 or greater
  (Dragonhawk counts itself); you may play them until your next end step. At
  the beginning of your next end step, 2 damage to each opponent for each of
  those cards still in exile.
- **Reptilian Recruiter** {3}{R}{R}, 4/2 trample Lizard Warrior: when it
  enters, choose target creature. If its power is 2 or less, or you control
  another Lizard, gain control of it until end of turn, untap it, and it
  gains haste until end of turn.
- **Sunspine Lynx** {2}{R}{R}, 5/4 Elemental Cat: players can't gain life;
  damage can't be prevented; when it enters, it deals damage to each player
  equal to the number of nonbasic lands that player controls.
- **Valley Flamecaller** {2}{R}, 3/3 Lizard Warlock: Lizards, Mice, Otters
  and Raccoons you control deal 1 more damage to permanents and players.

Simplified: the order of damage replacement effects isn't asked (rule
616.1); docs/decisions.md, "2026-12-25: The order of damage increases".

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8d part 2: red" (12
tests, with Memorial Team Leader's and Mana Sculpt's fixes) and "BLB8d part
2: card text".

## BLB8e: green, part 1 (built 2026-12-26)

17 of the set's 21 green cards. None of them are in the Commander decks.
For the Common Good, Innkeeper's Talent, Keen-Eyed Curator and Mistbreath
Elder are part 2.

New in the engine:

- **"With toughness greater than its power"** (the filter
  `toughnessGreaterThanPower`, layered: it reads the creature's current
  power and toughness).
- **"Look at the top card. If it's a land card, you may put it onto the
  battlefield tapped. Otherwise, put it into your hand"**: PutTopCardIfLand
  gains `elseToHand`.
- **"Look at" stays private**: the look told every player which card it was
  (an event everyone received). Now only its controller learns it
  (`lookedAt` on the CardRevealed event, dropped for everyone else in
  `filterEventsFor`); otherwise Fecund Greenshell would have shown opponents
  the card it puts into your hand. This fixes Explorer's Scope too, whose
  non-land card stays on top. Summon: Esper Maduin's chapter I says "reveal",
  so it keeps showing the card to everyone (`revealTop` on its effect).
- **Supply counters** (Stocking the Pantry).
- **"Damage equal to twice its power"**: the amount's `times` (and `plus`)
  now also applies when a creature deals damage equal to its power as the
  spell resolves (Polliwallop); it was ignored there.
- Narration: "reveal ... until you reveal a land card ... in a random
  order", "As long as you control a token" and "ten or more lands", "if that
  creature is a token", "When this enters and when you sacrifice it",
  "target creature you control deals damage equal to (twice) its power to
  target creature you don't control", "+X/+X, where X is the number of
  creatures you control", "Whenever you put one or more +1/+1 counters on a
  creature you control", "return all land cards from your graveyard", and
  "Otherwise, put it into your hand".

The cards:

- **Clifftop Lookout** {2}{G}, 1/2 reach Frog Scout: when it enters, reveal
  cards from the top of your library until you reveal a land card; put it
  onto the battlefield tapped and the rest on the bottom in a random order.
- **Druid of the Spade** {2}{G}, 2/3 Rabbit Druid: as long as you control a
  token, it gets +2/+0 and has trample.
- **Fecund Greenshell** {3}{G}{G}, 4/6 reach Turtle: as long as you control
  ten or more lands, creatures you control get +2/+2. Whenever it or another
  creature you control with toughness greater than its power enters, look at
  the top card of your library; if it's a land card, you may put it onto the
  battlefield tapped, otherwise put it into your hand.
- **Hazardroot Herbalist** {2}{G}, 1/4 Rabbit Druid: whenever you attack,
  target creature you control gets +1/+0 until end of turn; if it's a token,
  it also gains deathtouch until end of turn.
- **Heaped Harvest** {2}{G} Food artifact: when it enters and when you
  sacrifice it, you may search your library for a basic land card, put it
  onto the battlefield tapped, then shuffle. {2}, {T}, sacrifice it: you gain
  3 life.
- **High Stride** {G} instant: target creature gets +1/+3 and gains reach
  until end of turn. Untap it.
- **Hivespine Wolverine** {3}{G}{G}, 5/4 Badger: when it enters, choose one:
  a +1/+1 counter on target creature you control; it fights target creature
  token; or destroy target artifact or enchantment.
- **Hunter's Talent** {1}{G} Class: when it enters, target creature you
  control deals damage equal to its power to target creature you don't
  control. Level 2 ({1}{G}): whenever you attack, target attacking creature
  gets +1/+0 and gains trample until end of turn. Level 3 ({3}{G}): at the
  beginning of your end step, if you control a creature with power 4 or
  greater, draw a card.
- **Lumra, Bellow of the Woods** {4}{G}{G}, legendary Elemental Bear with
  vigilance and reach: its power and toughness are each the number of lands
  you control; when it enters, mill four cards, then return all land cards
  from your graveyard to the battlefield tapped.
- **Overprotect** {1}{G} instant: target creature you control gets +3/+3 and
  gains trample, hexproof and indestructible until end of turn.
- **Polliwallop** {3}{G} instant: costs {1} less for each Frog you control;
  target creature you control deals damage equal to twice its power to target
  creature you don't control.
- **Stickytongue Sentinel** {2}{G}, 3/3 reach Frog Warrior: when it enters,
  return up to one other target permanent you control to its owner's hand.
- **Stocking the Pantry** {G} enchantment: whenever you put one or more
  +1/+1 counters on a creature you control, put a supply counter on it. {2},
  remove a supply counter from it: draw a card.
- **Sunshower Druid** {G}, 0/2 Frog Druid: when it enters, put a +1/+1
  counter on target creature and you gain 1 life.
- **Three Tree Scribe** {1}{G}, 2/3 Frog Druid: whenever it or another
  creature you control leaves the battlefield without dying, put a +1/+1
  counter on target creature you control.
- **Treeguard Duo** {3}{G}, 3/4 Frog Rabbit: when it enters, until end of
  turn, target creature you control gains vigilance and gets +X/+X, X the
  number of creatures you control.
- **Valley Mightcaller** {G}, 1/1 trample Frog Warrior: whenever another
  Frog, Rabbit, Raccoon or Squirrel you control enters, put a +1/+1 counter
  on it.

Nothing in this part is simplified.

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8e part 1: green" (18
tests: one per card, and one that an opponent's update doesn't name the card
Fecund Greenshell looks at) and "BLB8e part 1: card text".

## BLB8e: green, part 2 (built 2026-12-26)

The last four green cards. None of them are in the Commander decks. The
green cards are done.

New in the engine:

- **"If you would put one or more counters on a permanent or player, put
  twice that many"** (the static `doubleCountersYouPut`, Innkeeper's
  Talent): counters its controller puts on any permanent, any kind, and
  poison counters on players. Counters a permanent enters with are put by
  its controller unless the effect says otherwise (rule 122.6a), so they're
  doubled too. Poison now goes through one helper (`givePoison` in
  `state.ts`) for infect, toxic, "that player gets N poison counters" and
  proliferate; the player putting them is the source's controller (the
  proliferating player for proliferate).
- **Statics with a count condition** (`ifCount` on a static, as triggers and
  effects already had) and the count `CardTypesAmongCardsExiledWithThis`
  (the cards exiled with this permanent's current object, by their printed
  card types).
- Narration: "Create X tokens that are copies of ...", "until your next
  turn" on granted keywords, "You gain 1 life for each token you control",
  "Permanents you control with counters on them have ward {1}", the
  doubler, the Curator's condition, "return another creature you control to
  its owner's hand" and "Otherwise, ..." (which also makes The Gitrog
  Monster, Pulsar Squadron Ace, Terrapact Intimidator and Command Bridge
  read as two branches rather than both).

The cards:

- **For the Common Good** {X}{X}{G} sorcery: create X tokens that are copies
  of target token you control. Then tokens you control gain indestructible
  until your next turn. You gain 1 life for each token you control.
- **Innkeeper's Talent** {1}{G} Class: at the beginning of combat on your
  turn, put a +1/+1 counter on target creature you control. Level 2 ({G}):
  permanents you control with counters on them have ward {1}. Level 3
  ({3}{G}): counters you'd put on a permanent or player are doubled.
- **Keen-Eyed Curator** {G}{G}, 3/3 Raccoon Scout: {1}: exile target card
  from a graveyard. As long as there are four or more card types among cards
  exiled with it, it gets +4/+4 and has trample.
- **Mistbreath Elder** {G}, 2/2 Frog Warrior: at the beginning of your
  upkeep, return another creature you control to its owner's hand (chosen
  as it resolves, not targeted); if you do, put a +1/+1 counter on it.
  Otherwise, you may return it to its owner's hand.

Simplified: Innkeeper's Talent doubles after any "that many plus one"
effect, without asking the order (rule 616.1); docs/decisions.md,
"2026-12-26: Innkeeper's Talent's doubling".

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8e part 2: green" (7
tests) and "BLB8e part 2: card text".

## BLB8f: multicolor and colorless, part 1 (built 2026-12-26)

19 of the set's 33 multicolor and colorless cards: the five uncommon
Mentors, the six cards with hybrid costs, and the ones that mostly needed
pieces the engine already had. None of them are in the Commander decks.
Part 2 takes the cards whose costs tap tokens or creatures (Baylen, Tangle
Tumbler, Heirloom Epic) with Gev, Kastral, Zoraline, Clement, Helga and
Vren; part 3 takes Alania, Glarb, Hugs, The Infamous Cruelclaw and Ral.

The six hybrid cards had no mana cost in the import (the engine couldn't pay
hybrid mana then); their costs are read from the cards: Cindering Cutthroat
{2}{B/R}, Head of the Homestead {3}{G/W}{G/W}, Moonrise Cleric
{1}{W/B}{W/B}, Pond Prophet {G/U}{G/U}, Seedpod Squire {3}{W/U} and Tempest
Angler {1}{U/R}{U/R}.

New in the engine:

- **A paid mana ability without {T}** (Three Tree Mascot's "{1}: Add one
  mana of any color. Activate only once each turn"): `noTap` with `paid`.
  It can be used tapped or summoning sick, once each turn
  (`oncePerTurn`, also on paid abilities now), and the computer's mana
  planner uses it to fix colors. The listing of paid mana actions moved into
  one helper (`paidManaActions` in `legal.ts`).
- **"Exile the top two cards of your library. Choose one of them. Until end
  of turn, you may play that card"** (Fireglass Mentor):
  `ExileTopCardToPlay` with `chooseOneToPlay`, and the choice
  `playOneExiled`. The other card stays in exile.
- **"If you lost life this turn"** as a trigger condition
  (`ifYouLostLifeThisTurn`); with `ifYouGainedLifeThisTurn`, "if you gained
  and lost life this turn" (Lunar Convocation).
- Two tokens from their exact printings: the 1/1 black Bat with flying
  (TBLB 10) and Cragflame (TBLB 26), a legendary Equipment.
- Narration: characteristic-defining power and toughness ("*/* This
  creature's power and toughness are each equal to the number of creatures
  you control"), "with a +1/+1 counter on it" after exile-and-return, "If
  you control that creature", "if creatures you control have total power 10
  or greater", "each other creature you control that's a token or a
  Rabbit", Fountainport Bell's search ("you may search your library for a
  basic land card"; filters now name their supertypes), Fireglass Mentor's
  choice, and "if you gained life / lost life / gained and lost life this
  turn" on triggers.

The cards:

- **Barkform Harvester** {3}, 2/3 artifact creature, changeling, reach:
  {2}: put target card from your graveyard on the bottom of your library.
- **Burrowguard Mentor** {G}{W}, */* Rabbit Soldier, trample: its power and
  toughness are each equal to the number of creatures you control.
- **Cindering Cutthroat** {2}{B/R}, 3/2 Lizard Assassin: enters with a
  +1/+1 counter if an opponent lost life this turn; {1}{B/R}: menace until
  end of turn.
- **Dreamdew Entrancer** {2}{G}{U}, 3/4 Frog Wizard, reach: when it enters,
  tap up to one target creature and put three stun counters on it; if you
  control that creature, draw two cards.
- **Finneas, Ace Archer** {G}{W}, 2/2, reach, vigilance: whenever it
  attacks, put a +1/+1 counter on each other creature you control that's a
  token or a Rabbit; then if creatures you control have total power 10 or
  greater, draw a card.
- **Fireglass Mentor** {B}{R}, 2/1 Lizard Warlock: at the beginning of your
  second main phase, if an opponent lost life this turn, exile the top two
  cards of your library, choose one, and you may play it until end of turn.
- **Fountainport Bell** {1} artifact: when it enters, you may search your
  library for a basic land card, reveal it, then shuffle and put it on top;
  {1}, sacrifice it: draw a card.
- **Head of the Homestead** {3}{G/W}{G/W}, 3/2 Rabbit Citizen: when it
  enters, create two 1/1 white Rabbit tokens.
- **Lilysplash Mentor** {2}{G}{U}, 4/4 Frog Druid, reach: {1}{G}{U}:
  exile another target creature you control, then return it with a +1/+1
  counter on it; activate only as a sorcery.
- **Lunar Convocation** {W}{B} enchantment: at the beginning of your end
  step, if you gained life this turn, each opponent loses 1 life; at the
  beginning of your end step, if you gained and lost life this turn, create
  a 1/1 black Bat with flying; {1}{B}, pay 2 life: draw a card.
- **Mabel, Heir to Cragflame** {1}{R}{W}, 3/3 Mouse Soldier: other Mice you
  control get +1/+1; when it enters, create Cragflame, a legendary Equipment
  token: equipped creature gets +1/+1 and has vigilance, trample and haste;
  equip {2}.
- **Moonrise Cleric** {1}{W/B}{W/B}, 2/3 Bat Cleric, flying: whenever it
  attacks, you gain 1 life.
- **Plumecreed Mentor** {1}{W}{U}, 2/3 Bird Scout, flying: whenever it or
  another creature you control with flying enters, put a +1/+1 counter on
  target creature you control without flying.
- **Pond Prophet** {G/U}{G/U}, 1/1 Frog Advisor: when it enters, draw a
  card.
- **Seedpod Squire** {3}{W/U}, 3/3 Bird Scout, flying: whenever it attacks,
  target creature you control without flying gets +1/+1 until end of turn.
- **Short Bow** {2} Equipment: equipped creature gets +1/+1 and has reach
  and vigilance; equip {1}.
- **Starseer Mentor** {3}{W}{B}, 3/5 Bat Warlock, flying, vigilance: at the
  beginning of your end step, if you gained or lost life this turn, target
  opponent loses 3 life unless they sacrifice a nonland permanent of their
  choice or discard a card.
- **Tempest Angler** {1}{U/R}{U/R}, 2/2 Otter Wizard: whenever you cast a
  noncreature spell, put a +1/+1 counter on it.
- **Three Tree Mascot** {2}, 2/1 artifact creature, changeling: {1}: add one
  mana of any color; activate only once each turn.

Nothing in this part is simplified.

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8f part 1:
multicolor and colorless" (18 tests) and "BLB8f part 1: card text".

## BLB8f: multicolor and colorless, part 2 (built 2026-12-26)

Nine more of the multicolor and colorless cards: the ones whose costs tap
tokens or creatures (Baylen, Tangle Tumbler, Heirloom Epic) and six
legends. None of them are in the Commander decks. Part 3 takes Alania,
Glarb, Hugs, The Infamous Cruelclaw and Ral.

New in the engine:

- **Tapping several permanents for mana** (Baylen's "Tap two untapped
  tokens you control: Add one mana of any color"): `manaAbility.tapPermanents`
  (`filter`, `count`), a mana ability without {T}. The tokens are the
  action's `costCards`; the legal action lists the first two and every
  untapped token in `costPool`, and any two may be sent. Summoning sickness
  doesn't matter, and Baylen itself stays untapped. On the board, choosing
  Baylen asks which tokens (identical tokens ask "how many"), then the color.
  The computer doesn't tap tokens for it on its own; it does use Baylen's
  other two abilities, which tap three and four tokens (the existing
  `tapUntapped` cost, now also in the ability text).
- **Tapping creatures rather than paying mana** (Heirloom Epic's "For each
  mana in this ability's activation cost, you may tap an untapped creature
  you control rather than pay that mana"): `cost.tapCreaturesForMana`. Each
  creature in `costCards` pays {1}; the legal actions list each count of
  creatures (none, one, up to four) with `costPool`, and any creatures of
  that count may be sent. Summoning-sick creatures can be tapped. The board
  asks how many creatures to tap, then which ones.
- **Putting a card from your hand or graveyard with a counter** (Kastral):
  `PutFromHand` with `alsoFromGraveyard` and `counters`/`counter`; the cards
  enter with them (the choice's `extraCounters`). `alsoFromGraveyard` no
  longer makes the cards enter tapped: Worldsoul's Rage says
  `entersTapped` itself now.
- **Counts:** `OpponentsWhoLostLifeThisTurn` (Gev) and
  `CreaturesExiledUnderOpponentsControlThisTurn` (Vren), from the new
  per-turn `creaturesExiledThisTurn` (creatures put into exile from the
  battlefield, tokens too, by their controller).
- **Mana restriction `bigOrXCreatureSpell`** (Helga): creature spells with
  mana value 4 or greater or with {X} in their mana costs.
- The computer's mana planner uses creature-spell-only mana that other
  permanents grant (Clement's Frogs) when it pays for a creature spell.

The cards:

- **Baylen, the Haymaker** {R}{G}{W}, 4/3 legendary Rabbit Warrior: tap two
  untapped tokens you control: add one mana of any color. Tap three: draw a
  card. Tap four: put three +1/+1 counters on Baylen; it gains trample until
  end of turn.
- **Clement, the Worrywort** {1}{G}{U}, 3/3 legendary Frog Druid, vigilance:
  whenever Clement or another creature you control enters, return up to one
  target creature you control with lesser mana value than it to its owner's
  hand. Frogs you control have "{T}: Add {G} or {U}. Spend this mana only to
  cast a creature spell."
- **Gev, Scaled Scorch** {B}{R}, 3/2 legendary Lizard Mercenary: ward—pay 2
  life. Other creatures you control enter with an additional +1/+1 counter
  for each opponent who lost life this turn. Whenever you cast a Lizard
  spell, Gev deals 1 damage to target opponent.
- **Helga, Skittish Seer** {G}{W}{U}, 1/3 legendary Frog Druid: whenever you
  cast a creature spell with mana value 4 or greater, draw a card, gain 1
  life and put a +1/+1 counter on Helga. {T}: add X mana of any one color,
  where X is Helga's power, only for creature spells with mana value 4 or
  greater or with {X} in their mana costs.
- **Kastral, the Windcrested** {3}{W}{U}, 4/5 legendary Bird Scout, flying:
  whenever one or more Birds you control deal combat damage to a player
  (once for each player), choose one: you may put a Bird creature card from
  your hand or graveyard onto the battlefield with a finality counter; or a
  +1/+1 counter on each Bird you control; or draw a card.
- **Vren, the Relentless** {2}{U}{B}, 3/4 legendary Rat Rogue: ward {2}. If
  a creature an opponent controls would die, exile it instead. At the
  beginning of each end step, create X 1/1 black Rat tokens with "This token
  gets +1/+1 for each other Rat you control", where X is the number of
  creatures exiled under your opponents' control this turn (`rat-token-vren`,
  TBLB 13).
- **Zoraline, Cosmos Caller** {1}{W}{B}, 3/3 legendary Bat Cleric, flying,
  vigilance: whenever a Bat you control attacks, gain 1 life. Whenever
  Zoraline enters or attacks, you may pay {W}{B} and 2 life; when you do,
  return target nonland permanent card with mana value 3 or less from your
  graveyard to the battlefield with a finality counter.
- **Heirloom Epic** {1} artifact Book: {4}, {T}: draw a card, tapping
  creatures you control rather than paying mana; only as a sorcery.
- **Tangle Tumbler** {3} artifact Vehicle 6/6, vigilance: {3}, {T}: put a
  +1/+1 counter on target creature. Tap two untapped tokens you control: it
  becomes an artifact creature until end of turn.

Nothing in this part is simplified.

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8f part 2:
multicolor and colorless" (14 tests, an online check of the new pools among
them) and "BLB8f part 2: card text".

## BLB8f: multicolor and colorless, part 3 (built 2026-12-27)

The last five multicolor cards. With them the main set (BLB 1-281) is fully
built; the Special Guests (BLB9) and the Commander decks' cards are left.
None of the five are in the Commander decks.

New in the engine:

- **The kinds of spells cast this turn** (Alania): `PlayerState.spellKindsThisTurn`
  records each spell a player casts, with its card types and subtypes as it
  was cast (redacted as `refs`, cleared each turn). The SpellCast condition
  `ifFirstOfKindThisTurn` lists kinds (a type or a subtype); the spell must be
  the first of one of them its caster cast this turn. `otherThanSource` leaves
  out spells that were this card, so casting Alania itself doesn't use up
  "the first Otter spell".
- **Casting by discarding a card rather than paying its mana cost** (The
  Infamous Cruelclaw): `ExileUntilFound` with `castByDiscarding` gives the
  found card a free, immediate cast permission with `discardCost: 1`. The
  discarded card goes last in the action's `costCards`, after any the spell's
  own costs take; the legal actions offer each other card in your hand. X is
  0, as with any cast without paying the mana cost. With no card in hand it
  can't be cast. On the board, choosing it asks which card to discard, and
  the exiled card says so.
- **Storm from an emblem** (Ral's −10): an emblem's `yourInstantsAndSorceriesHave`
  gives its owner's instant and sorcery spells the keyword, as Prismari's
  static ability does.
- Narration: amounts of `{of: 'x'}` read "X" (they read "the number of
  permanents destroyed this way"); Cruelclaw's "exile cards from the top of
  your library until you exile a nonland card"; the look-at-the-top and
  play-from-the-top statics (Glarb, and Augur of Autumn, Oracle of Mul Daya,
  Mm'menon and Traveling Chocobo, which didn't show them before); "you may
  play an additional land on each of your turns".

The cards:

- **Alania, Divergent Storm** {3}{U}{R}, 3/5 legendary Otter Wizard: whenever
  you cast a spell, if it's the first instant spell, the first sorcery spell,
  or the first Otter spell other than Alania you've cast this turn, you may
  have target opponent draw a card. If you do, copy that spell (a copied
  Otter creature spell becomes a token). You may choose new targets for the
  copy.
- **Glarb, Calamity's Augur** {B}{G}{U}, 2/4 legendary Frog Wizard Noble,
  deathtouch: you may look at the top card of your library any time, and play
  lands and cast spells with mana value 4 or greater from there. {T}:
  Surveil 2.
- **Hugs, Grisly Guardian** {X}{R}{R}{G}{G}, 5/5 legendary Badger Warrior,
  trample: when Hugs enters, exile the top X cards of your library; until the
  end of your next turn, you may play them. You may play an additional land
  on each of your turns.
- **The Infamous Cruelclaw** {1}{B}{R}, 3/3 legendary Weasel Mercenary,
  menace: whenever it deals combat damage to a player, exile cards from the
  top of your library until you exile a nonland card. You may cast that card
  by discarding a card rather than paying its mana cost. The other exiled
  cards stay in exile.
- **Ral, Crackling Wit** {2}{U}{R}, legendary planeswalker, loyalty 4:
  whenever you cast a noncreature spell, put a loyalty counter on Ral. +1:
  create a 1/1 blue and red Otter creature token with prowess (TBLB 25). −3:
  draw three cards, then discard two cards. −10: draw three cards; you get an
  emblem with "Instant and sorcery spells you cast have storm."

Nothing in this part is simplified.

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB8f part 3: the last
multicolor cards" (10 tests, an online check of Cruelclaw's discard among
them) and "BLB8f part 3: card text".

## BLB9: the Special Guests (built 2026-12-27)

The nine Special Guests that Bloomburrow's Play Boosters can hold (SPG 55-63).
With them every card in the set's packs is built; the Commander decks' cards
are left. Toski is in Squirreled Away; the other eight aren't in the
Commander decks (corrected 2026-12-31).

New in the engine:

- **Mana only for one creature type** (Secluded Courtyard): the mana
  ability's restriction `chosenCreatureType` sends the mana to a pool named for
  the type the land chose as it entered (`restrictedMana['creatureType:Rat']`).
  A creature spell can spend it if it has that type (a changeling has every
  type), and so can an activated ability of a creature source of that type
  (a creature card's abilities from your hand too). The computer's mana planner
  uses it for those (`creatureTypes`), and the board names the pool "Only for
  Rat creature spells and abilities of Rat creatures".
- **"As this enters, choose a creature type" offers every creature type**
  (rule 205.3m), not only the types of cards in public zones (and Human when
  there were none). The list is fixed and alphabetical, so it reveals nothing.
  This also fixes Three Tree City and Patchwork Banner, which couldn't name a
  type not yet in play. On the board a list this long gets a search box, with
  your own creature types as quick picks; the terminal takes a name or a
  number; the computer names the type most of its own creature cards have.
- **"Attacks each combat if able"** as a card's own ability
  (`attacksEachCombat`, Toski): an attack requirement like a `mustAttack`
  effect's, and the board shows it.
- **Token copies of each creature of the chosen type** (Kindred Charge):
  `CreateTokenCopy` with `ofChosenCreatureType` copies only the permanents of
  the type chosen earlier in the resolution. `GrantKeywords` with
  `indefinitely` grants a keyword with no duration ("Those tokens gain haste").
- **Connive by last known information** (Ledger Shredder, rule 701.50c): a
  creature that left the battlefield before its "this creature connives"
  resolves still connives; its controller draws and discards, with no counter.
- Narration: "Whenever equipped creature" (or "enchanted creature" on an Aura)
  for Equipment and Aura triggers, which read "this or another permanent"
  (Sword of Truth and Justice, Angelic Destiny and others); "+1/+1 for each
  other creature on the battlefield named Relentless Rats"; "this creature
  attacks each combat if able"; Kindred Charge's copies.

The cards:

- **Ledger Shredder** {1}{U}, 1/3 Bird Advisor, flying: whenever a player
  casts their second spell each turn, it connives.
- **Rat Colony** {1}{B}, 2/1 Rat: +1/+0 for each other Rat you control. A deck
  can have any number of cards named Rat Colony.
- **Relentless Rats** {1}{B}{B}, 2/2 Rat: +1/+1 for each other creature on the
  battlefield named Relentless Rats (any player's). Any number in a deck.
- **Kindred Charge** {4}{R}{R} sorcery: choose a creature type. For each
  creature you control of that type, create a token that's a copy of it. They
  gain haste; exile them at the beginning of the next end step.
- **Sylvan Tutor** {G} sorcery: search your library for a creature card,
  reveal it, then shuffle and put it on top.
- **Toski, Bearer of Secrets** {3}{G}, 1/1 legendary Squirrel: can't be
  countered; indestructible; attacks each combat if able; whenever a creature
  you control deals combat damage to a player, draw a card.
- **Frogmite** {4}, 2/2 artifact Frog: affinity for artifacts.
- **Sword of Fire and Ice** {3} Equipment: equipped creature gets +2/+2 and
  has protection from red and from blue. Whenever it deals combat damage to a
  player, the Sword deals 2 damage to any target and you draw a card. Equip {2}.
- **Secluded Courtyard** land: as it enters, choose a creature type. {T}: Add
  {C}. {T}: Add one mana of any color, only for creature spells of the chosen
  type and abilities of creature sources of that type.

Nothing in this part is simplified. Kindred Charge's own "choose a creature
type" (the effect, as for Kindred Judgment) still lists the types among
creatures on the battlefield and "Another type"; any other type would copy
nothing, so the choice loses nothing.

Tests: `packages/bots/test/blb-set-cards.test.ts`, "BLB9: the Special
Guests" (15 tests) and "BLB9: card text"; `packages/client/test/option-search.test.ts`
(the search box's matches).

## BLC1: the decks' lands and mana artifacts (built 2026-12-31)

The first Commander group: the four decks' 22 lands and mana artifacts.
Animated Army gained 9 of them, Family Matters 6, and Peace Offering and
Squirreled Away 5 each.

New in the engine:

- **Regeneration** (rule 701.19, Swarmyard): the `Regenerate` effect gives
  each target a regeneration shield (`regenerationShields`). The next time it
  would be destroyed this turn, by an effect or by lethal damage, it is
  instead tapped, all damage is removed from it, and it is removed from
  combat (a `Regenerated` event: "Test Squirrel regenerates"). Shields end in
  the cleanup step. The inspector shows "Regeneration shield (this turn)",
  and a token with one leaves its stack. The computer uses Swarmyard when a
  destroy spell or lethal damage is coming, the same way it uses an
  "indestructible until end of turn" effect.
- **"It can't be regenerated"** (`noRegenerate` on `Destroy`): Putrefy, Snuff
  Out, Rapid Hybridization, Pongify, Winds of Rath and both of Damn's modes
  ignore regeneration shields, which they couldn't do before the engine had
  them.
- **Fast lands**: `entersTappedUnless.otherLandsAtMost` ("unless you control
  two or fewer other lands").
- **Thriving lands**: `chooseColorOtherThan` with `chooseColorAsEnters` ("As
  it enters, choose a color other than red. {T}: Add {R} or one mana of the
  chosen color"). The land's own color isn't offered or accepted; the board
  says which color is fixed, and the computer picks its cards' main other
  color.
- **Mana only while you control something** (Tainted Wood):
  `manaAbility.colorsIfControls` adds {B} or {G} while you control a Swamp.
- **What a land "could produce"** (rule 106.7, for Exotic Orchard, Reflecting
  Pool and Fellwar Stone) now includes its paid mana abilities' output (a
  karoo's {B}{G}, a filter land's) and Tainted Wood's conditional colors.
- **"Lands you control have '...'"** (Bootlegger's Stash): `grantsActivated`
  on an `EachMatching` static gives each matching permanent the activated
  abilities, by timestamp like the Aura and Equipment grants. The computer
  makes those Treasures only in an end step, when the lands' mana would
  otherwise go unused.
- The 1/1 white Human token Castle Ardenvale makes (`human-token-blc`, TBLC 6)
  is in `tokens.json` and the Scryfall cache.
- Narration: fast lands and Castle Ardenvale's "enters tapped unless", the
  Thriving lands' color choice, "return a land you control to its owner's
  hand" (also Zell Dincht's), granted activated abilities, "regenerate ...",
  and "It/They can't be regenerated".

The cards:

- **Copperline Gorge**, **Razorverge Thicket**, **Seachrome Coast**: enter
  tapped unless you control two or fewer other lands; {T}: Add one of two
  colors.
- **Golgari Rot Farm**, **Gruul Turf**: enter tapped; when they enter, return
  a land you control (the karoo itself is allowed) to its owner's hand;
  {T}: Add {B}{G} or {R}{G}.
- **Jungle Hollow**: enters tapped; you gain 1 life; {T}: Add {B} or {G}.
- **Thriving Bluff**, **Grove**, **Heath**, **Isle**: enter tapped; choose a
  color other than the land's own; {T}: Add the land's color or the chosen
  one.
- **Castle Ardenvale**: enters tapped unless you control a Plains; {T}: Add
  {W}; {2}{W}{W}, {T}: Create a 1/1 white Human.
- **Raging Ravine**: enters tapped; {T}: Add {R} or {G}; {2}{R}{G}: until end
  of turn, a 3/3 red and green Elemental creature with "Whenever this
  creature attacks, put a +1/+1 counter on it". It's still a land, and its
  counters stay.
- **Tainted Wood**: {T}: Add {C}; {T}: Add {B} or {G} only if you control a
  Swamp.
- **Swarmyard**: {T}: Add {C}; {T}: Regenerate target Insect, Rat, Spider, or
  Squirrel.
- **Mosswort Bridge**: hideaway 4; enters tapped; {T}: Add {G}; {G}, {T}: you
  may play the exiled card without paying its mana cost if creatures you
  control have total power 10 or greater.
- **Boros**, **Golgari** and **Gruul Signet**: {1}, {T}: Add two colors.
- **Thran Dynamo**: {T}: Add {C}{C}{C}.
- **Hedron Archive**: {T}: Add {C}{C}; {2}, {T}, sacrifice it: draw two cards.
- **Burnished Hart**: 2/2 artifact Elk; {3}, sacrifice it: search for up to
  two basic lands, put them onto the battlefield tapped, then shuffle.
- **Bootlegger's Stash**: lands you control have "{T}: Create a Treasure
  token."

Simplified (recorded in docs/decisions.md): a permanent with both a shield
counter and a regeneration shield uses the regeneration shield first; the
rules let its controller choose the order (rule 616.1).

Tests: `packages/bots/test/blc-cards.test.ts`, "BLC1: lands", "BLC1:
Swarmyard and regeneration", "BLC1: mana artifacts" and "BLC1: card text"
(21 tests).

## BLC2: the decks' enters and leaves the battlefield cards (built 2027-01-01)

The second Commander group: 22 creatures and one artifact whose abilities
happen as they enter or leave the battlefield. Family Matters gained 13 of
them, Squirreled Away 7, Peace Offering 2 and Animated Army 1.

New in the engine:

- **Vanishing** (rule 702.63, Deep Forest Hermit): `vanishing: N` on a card.
  It enters with N time counters; at the beginning of your upkeep, if it has
  a time counter, one comes off (an intervening "if", the new trigger
  condition `ifSourceHasCounter`); when the last one comes off, by vanishing
  or anything else, it's sacrificed. The last-time-counter trigger suspend
  already used now also works on the battlefield.
- **"Each player who can't discards a card"** (`orDiscard` on `Sacrifice`,
  Plaguecrafter): a player with no creature or planeswalker discards a card
  instead. Everyone chooses in turn order, and it all happens at once.
- **Control for as long as a counter stays** (`whileCounter` on
  `GainControl`, Shield Broker): the stolen creature goes back once its
  shield counter is gone (damage or destruction removes it), whatever happens
  to the Broker. With no shield counter on it, control doesn't change at all.
- **A flicker that returns the card under your control** (`underYourControl`
  on `ExileAndReturn`, Restoration Angel): a creature you control but don't
  own comes back as yours, a new object.
- **Coiling Oracle's reveal** (`orToHand` on `RevealTopLandOrDraw`): a land
  goes onto the battlefield untapped, and anything else is put into your
  hand, which isn't a draw.
- Six tokens from the decks' own printings are in `tokens.json` and the
  Scryfall cache: the 1/1 white Bird with flying (TBLC 3), the 3/3 Phyrexian
  Golem artifact (TBLC 38), the 1/1 white Spirit with flying (TBLC 9), the 1/1
  red Goblin (TBLC 21), the 1/1 black Rat (TBLC 19) and the 1/1 Thopter
  artifact with flying (TBLC 39).
- Narration: divided damage reads "3 damage divided as you choose among one,
  two, or three targets" (Inferno Titan; Fury and Magma Opus read "any number
  of"); "target non-Angel creature you control", "under your control", "target
  noncommander creature", "for as long as it has a shield counter on it",
  "Each player who can't discards a card", "a basic Plains card", "if an
  opponent controls more lands than you", "When this is put into a graveyard
  from the battlefield", "other creatures you control get", "create X tapped
  squirrel tokens, where X is this creature's power", "Artifact creatures you
  control have haste" (also Alibou's and Cyberdrive Awakener's "other
  artifact creatures") and Vanishing. "You may you gain" is now "you may
  gain".

The cards:

- **Aether Channeler**: as it enters, choose one: a 1/1 white Bird with
  flying; return another target nonland permanent to its owner's hand; or
  draw a card.
- **Blade Splicer**: a 3/3 Phyrexian Golem artifact creature; Golems you
  control have first strike.
- **Circuit Mender**: gain 2 life as it enters; draw a card as it leaves.
- **Cloudblazer** (gain 2, draw 2), **Inspiring Overseer** (gain 1, draw 1),
  **Spirited Companion** (draw 1).
- **Sphinx of Enlightenment**: target opponent draws a card and you draw
  three.
- **Hanged Executioner**: a 1/1 white Spirit with flying; {3}{W}, exile it:
  exile target creature.
- **Siege-Gang Commander**: three 1/1 red Goblins; {1}{R}, sacrifice a
  Goblin: 2 damage to any target.
- **Chittering Witch**: a 1/1 black Rat for each opponent; {1}{B}, sacrifice
  a creature: target creature gets -2/-2 until end of turn.
- **Thopter Engineer**: a 1/1 Thopter artifact with flying; artifact
  creatures you control have haste.
- **Coiling Oracle**: reveal the top card; a land goes onto the battlefield,
  anything else into your hand.
- **Loyal Warhound**: if an opponent controls more lands than you, a basic
  Plains from your library onto the battlefield tapped.
- **Prosperous Innkeeper**: a Treasure; you gain 1 life whenever another
  creature you control enters.
- **Deep Forest Hermit**: vanishing 3; four 1/1 green Squirrels; Squirrels
  you control get +1/+1.
- **Restoration Angel**: flash, flying; you may exile target non-Angel
  creature you control, then return it under your control.
- **Plaguecrafter**: each player sacrifices a creature or planeswalker; each
  player who can't discards a card.
- **Skyfisher Spider**: reach; you may sacrifice another creature, and when
  you do, destroy target nonland permanent; when it dies, you may gain 1 life
  for each creature card in your graveyard, and if you do, exile it.
- **Spine of Ish Sah**: destroy target permanent; when it's put into a
  graveyard from the battlefield, it returns to its owner's hand.
- **End-Raze Forerunners**: vigilance, trample, haste; other creatures you
  control get +2/+2 and gain vigilance and trample until end of turn.
- **Nested Shambler**: when it dies, X tapped 1/1 green Squirrels, X its power
  as it last existed.
- **Inferno Titan**: {R}: +1/+0; as it enters and whenever it attacks, 3
  damage divided among one, two, or three targets.
- **Shield Broker**: a shield counter on target noncommander creature an
  opponent controls, and you control it for as long as it has a shield
  counter.

Tests: `packages/bots/test/blc-cards.test.ts`, "BLC2: enters-the-battlefield
creatures", "BLC2: vanishing, flicker and control", "BLC2: sacrifice, destroy
and leave the battlefield" and "BLC2: card text" (27 tests).
