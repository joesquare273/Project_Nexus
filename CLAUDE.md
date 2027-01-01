# Project Nexus: notes for Claude

A personal, non-commercial Magic: The Gathering engine for 2–4 player games
(Commander pods later). The user works on more than one computer and syncs
through GitHub (joesquare273/Project_Nexus), so keep important context in
this repo, not only in local memory.

## Ground rules from the user

- **Work directly on `main`. No branches, no pull requests.** Commit to
  `main` and push it to GitHub yourself (user decision 2026-11-04: Claude
  pushes `main` directly; no `claude/...` branches). **Stop after each commit
  and report the hash; the user says "proceed" before the next group or
  implementation step.** On the user's computers, `git pull origin main`
  brings the work down.
  Before reporting each commit, refresh account usage and include purchased credits,
  remaining allowance, and available reset credits. Continue building the
  remaining precon cards in groups; prefer shared-mechanic batches when possible.
  Keep hand card sizes unchanged; battlefield cards may be larger. AI turns
  should unfold visibly, including automatic resolutions.
  See docs/commander.md for progress.
  Continue with the remaining precon cards.
  Frontend work does not replace the card-completion roadmap.
  Before starting on a computer, sync so it has the other computer's work. Keep
  `main` passing `npm run check`.
- **The Final Fantasy Starter Kits are the testbed.** Every game uses the
  exact Red-White and Blue-Black kit decklists. Don't add placeholder cards
  or filler from other sets. All kit cards are built (2026-10-21); a new
  card that isn't fully built yet can be marked `notBuilt: true`: it shows
  everywhere with its real image (packs, collection, drafts, decks, marked
  "Not built") but can't be cast or played, creatures and lands included
  (user decision 2026-10-29). A set can open for packs and collecting once
  its cards and images are imported, before every card is built.
- **The Commander precons are the next card target** (`docs/commander.md`):
  all four Final Fantasy precons are imported (`scripts/import-precons.ts`);
  build their cards step by step (C2-C5), keeping the exact decklists.
  The two Edge of Eternities precons (Counter Intelligence, World Shaper) are
  imported too (`import-precons.ts eoc`, data in `eoc.json` and
  `eoc-precons.json`): build their cards in groups next (user, 2026-11-04).
  The Edge of Eternities main set is imported for its packs
  (`import-sets.ts eoe`, `eoe-set.json`; 2026-11-05).
  Next set (user, 2026-11-16): **Reality Fracture**. Its one Commander precon,
  Multiverse Reforged (Jace, Multiverse Architect), is imported
  (`import-precons.ts frc`, `frc.json`, `frc-precons.json`); build its cards
  in groups R1-R5 (docs/commander.md; all built 2026-11-16).
  Reality Fracture is also its own main set (FRA, separate from the precon):
  imported 2026-11-16 (`import-sets.ts fra`, `fra-set.json`, cards 1-290);
  its packs and Collection tab are in (docs/packs.md); its cards were built in
  groups F1-F13 (docs/reality-fracture.md; all built 2026-11-20); its Secret
  Lair Bundle cards (FRA 438-448) are in the Store.
  Next set (user, 2026-11-20): **Secrets of Strixhaven** (SOS). Its main set
  is imported (`import-sets.ts sos`, `sos-set.json`, cards 1-281, plus the
  pack-only SOA/SPG/SOC cards); its packs are in (MTGJSON print sheets,
  `sos-boosters.json`); its five Commander decks are imported
  (`import-precons.ts soc`, `soc.json`, `soc-precons.json`; in the Store; each
  becomes a free starter once fully built: Lorehold Spirit and Prismari Artistry are (2026-11-24), Quandrix Unlimited (2026-11-25), Silverquill Influence (2026-11-26), and Witherbloom Pestilence (2026-11-27): all five are built); their cards and the main set's card groups are planned
  in docs/strixhaven.md. The main set (1-281) is fully built (2026-12-02, groups
  SOS1-SOS6k), and so are the pack-only SOA and SPG cards (2026-12-04, SOA1-SOA6).
  Next set (user, 2026-12-18): **Bloomburrow** (BLB). Its main set is imported
  (`import-sets.ts blb`, `blb-set.json`, cards 1-281, plus the pack-only
  Special Guests SPG 54-63 and the Commander cards BLC 1-104); its packs are
  in (MTGJSON print sheets, `blb-boosters.json`, 2026-12-19); its four
  Commander decks are imported (`import-precons.ts blc`, `blc.json`,
  `blc-precons.json`; in the Store; each becomes a free starter once fully
  built). Its card groups come next (docs/bloomburrow.md); BLB1, the nine
  lands, is built (2026-12-20), and BLB2, Offspring (18 cards), too (2026-12-21).
  BLB3, Gift, is built too (2026-12-21): part 1 (the mechanic and 19 cards)
  and part 2 (Starfall Invocation, Kitnap, Coiling Rebirth, Cruelclaw's
  Heist, Perch Protection and Octomancer). BLB4, Valiant (9 cards), is built
  (2026-12-22). BLB5, Forage and Food (18 cards), is built (2026-12-22):
  part 1 (forage and 13 cards) and part 2 (Sugar-Coat, Ygra, Scavenger's
  Talent, Osteomancer Adept, Bonecache Overseer). BLB6, Expend (12 cards,
  the decks' Pyreswipe Hawk and Trailtracker Scout among them), is built
  (2026-12-22). BLB7, Threshold and the Season pawprint spells (12 cards),
  is built (2026-12-23). BLB8a-f is the rest of the set by color: BLB8a,
  white (22 cards), is built (2026-12-23); BLB8b, blue (28), is built in two
  parts (2026-12-23). BLB8c, black (24), is built (2026-12-23). BLB8d, red
  (25), is built in two parts: part 1 (19 cards, 2026-12-24) and part 2
  (the last six, 2026-12-25). BLB8e, green (21), is built in two parts
  (2026-12-26): part 1 (17 cards) and part 2 (the last four). BLB8f,
  multicolor and colorless (33), is built in three parts: part 1 (19
  cards) and part 2 (nine cards) on 2026-12-26, and part 3 (the last
  five) on 2026-12-27. The main set (1-281) is fully built, and so is BLB9,
  the nine Special Guests (2026-12-27). The Commander decks' cards are
  planned in groups BLC1-BLC7 (docs/bloomburrow.md); BLC1, the decks' 22
  lands and mana artifacts, is built (2026-12-31), and so is BLC2, the 23
  enters-and-leaves-the-battlefield cards (2027-01-01).
- **The tutorial uses the Starter Kits** (`packages/client/src/tutorial/`);
  keep it working when engine behavior changes (its test walks the lesson).
- **Tokens come from Scryfall too**, matched by the exact token printing each
  card lists (`packages/cards/data/tokens.json`; `npm run scryfall` checks).
- **Real MTG names, rules text and card images are fine** (personal project).
  Images load from Scryfall's image servers and are never committed.
- **Scryfall API rate limits:** never call `api.scryfall.com` from the game.
  `npm run scryfall` caches card data in `packages/cards/data/scryfall.json`.
  See `docs/development-update.md`.
- **A graphical interface comes first.** The browser board (`packages/client`,
  `npm run dev`) is the main way to play; the terminal client is secondary.
  The application is browser-based; the client talks to the engine only
  through JSON (`GameView`, legal actions, events, `Action`).
- **Draft events (2026-10-29):** booster drafts with the whole Final Fantasy
  set for 2-4 players: six real Play Boosters each, choose a card and confirm
  it, and packs pass clockwise once everyone has locked in; then a 20-minute
  deckbuilder (40-60 cards, unlimited basics), Swiss best-of-3 matches, and
  players keep what they draft on their accounts. Roadmap S1-S4 in `docs/sealed.md`; the set's 320 imported
  cards (`data/fin-set.json`) are the next card target after the precons.
  Every set with imported boosters can be drafted (user, 2026-12-02): Final
  Fantasy, Edge of Eternities, Reality Fracture, Secrets of Strixhaven and
  Bloomburrow (`packages/cards/src/draftSets.ts`).
- **Computer opponents attack planeswalkers (user, 2026-12-02):** when an
  attacker's chosen opponent controls a planeswalker it can attack, it goes
  after it about 60% of the time (`bots/src/ai.ts`, PLANESWALKER_ATTACK_CHANCE).
- **Play modes (2026-11-04):** the Starter Kits are only for new players
  (the lesson and a practice game against the computer). Online play is a
  booster draft, Commander, or your own 60-card decks, not Starter Kit duels.
- **Online play (2026-10-28):** `packages/server` (Node + `ws`, many rooms in
  one process) is the only authority; message types live in
  `packages/server/src/protocol.ts` and are checked with zod. Each player gets
  only their own redacted state, view, legal actions and events
  (`engine/src/redact.ts`, an allowlist with per-player card aliases); keep its
  field classification and the hidden-information tests up to date when the
  engine changes. Seed online games from `crypto.randomBytes` only. Later:
  one Render web service serving the built client too, and Supabase Auth with
  Discord login (only the server talks to the database). See docs/decisions.md.
  Database changes go in `supabase/migrations/` as new timestamped SQL files
  (never edit an applied one); the Supabase GitHub integration applies them.
  Running tables and draft events are saved across restarts
  (`server/src/live.ts`, table `live_sessions`, 2026-12-11): when a table's,
  event's or hosted game's fields change, keep their saved shapes
  (`SavedTable`, `SavedEvent`, `SavedHostedGame`) in step, and keep their
  `summary()` (the Home page's "Your games", `GET /api/live`) free of hidden
  information.
- **Frontend direction (2026-10-23):** an arcane fantasy table, with inspiration
  from Hearthstone, MTG Arena and Dueling Nexus while keeping its own identity.
  Improve layout, controls and animations while following MTG rules. See
  `docs/frontend-roadmap.md`; audit the known rules simplifications rather than
  claiming the engine already implements every rule exactly.

- **Token display (user, 2026-11-19):** two or more tokens with the same name and power/toughness share one card with an upper-right count (same token, controller, keywords, tapped state and summoning sickness). A token with counters, damage, something attached, an effect of its own, or a blocker/blocked role shows on its own. Attacking, blocking, choosing (sacrifice, tap) asks "how many" from a stack; targets, abilities and mana use one token per click. Keep individual engine IDs and choices (`game/tokenStacks.ts`, `onStack` in Game.tsx).
- **Stay true to the card text (user, 2026-11-24):** build each card as its Oracle text says; don't cap or simplify a choice to keep lists short (Twinflame's "any number of target creatures" takes any number). Where the engine can't yet, say so and record it in docs/decisions.md.
- **Images the user supplies are theirs (user, 2026-12-01):** never edit,
  re-encode, crop, cut out or replace images the user adds under
  `packages/client/public/` (pack photos, showcase art, icons). Use them as
  they are; if one needs changing, ask the user.
- **Damage display:** show remaining damage capacity in red until cleanup, while preserving actual MTG toughness and prevention/indestructible behavior.

## Where things are

- `docs/development-update.md`: running log of progress and open issues.
  Add an entry for notable changes.
- `docs/starter-kits.md`: Starter Kit roadmap (K1–K6, done) and card status.
- `docs/commander.md`: Commander format and precon roadmap (C1–C5).
- `docs/reality-fracture.md`: the Reality Fracture main set's card groups (F1-F13).
- `docs/strixhaven.md`: Secrets of Strixhaven (import, packs, Commander, card groups).
- `docs/bloomburrow.md`: Bloomburrow (import, packs, Commander decks, card groups BLB1-BLB9).
- `docs/decisions.md`: design decisions and known rules simplifications.
- `docs/card-types.md`: card types and categories (permanent, nonpermanent,
  spell), the rules each brings, and whether they are built. Rules tied to a
  type or category live in the engine (`typerules.ts`), not on each card.
- `docs/card-audit.md`: the card audit (targets and choices against Oracle
  text) and its generated report grouping cards by engine feature;
  `node packages/cards/scripts/card-audit.ts` reruns it.
- `docs/packs.md`: the Packs tab (booster odds, card data, collection).
- `docs/sealed.md`: draft events and the Final Fantasy set roadmap (S1-S4).
- `docs/economy.md`: the Aether Shards currency plan (E1-E5): prices, rewards,
  quests, and the server-side rules that keep it safe. Crafting (fragments, the
  Craft tab) is there too.
- `docs/audio.md`: the sounds the game needs (the user is choosing and
  supplying them; build the sound system once they arrive).
- `packages/server`: online play (rooms, protocol, authority); `npm run server`.
- `HOW-TO-RUN.txt`: instructions for the user.

## Checks

`npm run check` (type-check plus tests) must pass. `npm run fuzz -- --games 1000`
runs in CI. Scenario tests cover 2, 3 and 4 players.
