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
3. **Commander decks:** `import-precons.ts blc`, the four decks with their
   exact lists, sold in the Store; each becomes a free starter once all its
   cards are built.

| Deck | Commander | Colors |
|---|---|---|
| Animated Army | Bello, Bard of the Brambles | RG |
| Family Matters | Zinnia, Valley's Voice | URW |
| Peace Offering | Ms. Bumbleflower | GWU |
| Squirreled Away | Hazel of the Rootbloom | BG |

4. **The cards, in groups** (below), then the decks' cards.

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

None of these is in the engine yet (Threshold and Food are).

- **Gift** (23 cards): as you cast the spell, you may promise an opponent a
  gift (a card, a Food, a tapped 1/1 Fish or a Treasure). If you do, they get
  it before the spell's other effects (or when the permanent enters), and the
  spell's "if the gift was promised" part happens too.
- **Offspring {cost}** (17): an optional additional cost; when the creature
  enters, if it was paid, create a 1/1 token copy of it.
- **Valiant** (8): "Whenever this creature becomes the target of a spell or
  ability you control for the first time each turn".
- **Forage** (7) and **Food** (10): forage is to exile three cards from your
  graveyard or sacrifice a Food (a cost or an effect).
- **Expend 4 / 8** (10): "whenever you expend N": you expend 4 as you spend
  your fourth total mana to cast spells during a turn.
- **Season pawprints** (5): "Choose up to five {P} worth of modes. You may
  choose the same mode more than once." Each mode costs one to three {P}.
- **Threshold** (7): seven or more cards in your graveyard (already in the
  engine).

The ten animal two-color decks give the rest of the set its themes: Birds
(WU fliers), Bats (WB life), Rats (UB threshold), Otters (UR noncreature
spells), Lizards (BR opponents losing life), Raccoons (RG expend), Squirrels
(BG forage), Rabbits (GW tokens), Mice (RW valiant) and Frogs (GU returning
creatures).

## Card groups (planned)

Grouped by shared mechanic first, so one engine change finishes several cards.

| Group | Cards | Count |
|---|---|---|
| BLB1 | Lands: the five Villages, Fountainport, Hidden Grotto, Three Tree City, Uncharted Haven | 9 |
| BLB2 | Offspring | 17 |
| BLB3 | Gift (in two parts) | 23 |
| BLB4 | Valiant | 8 |
| BLB5 | Forage and Food | 17 |
| BLB6 | Expend | 10 |
| BLB7 | Threshold and the Season pawprint spells | 12 |
| BLB8a-f | The rest by color: white 22, blue 28, black 24, red 25, green 21, multicolor and colorless 34 | 154 |
| BLB9 | The Special Guests | 9 |
| BLC | The Commander decks' new cards (40) and the decks' other cards | |

Counts are the cards not built yet (2026-12-18).
