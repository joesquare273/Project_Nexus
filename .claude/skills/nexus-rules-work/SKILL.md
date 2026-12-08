---
name: nexus-rules-work
description: How to change Project Nexus's MTG engine safely, from first look to a pushed commit on main. Use it whenever you build or fix cards (precons, set groups, notBuilt cards), remove a rules simplification from docs/decisions.md, change how a mechanic works in packages/engine, or add a choice, trigger or mana ability. Also use it when the user says "proceed" to continue a card group or simplification part in this repo, even if they don't name the skill.
---

# Project Nexus: engine and card work

This repo is a personal MTG engine. The user reviews one commit at a time: they
say "proceed", you do one group of work (one card group or one "rules
simplifications, part N"), commit it to `main`, push, report, and stop. The
reason is that they work across two computers and want to check each step, so a
pushed, green `main` after every part is the product, not just the code.

CLAUDE.md has the ground rules. This skill is the working method.

## 1. Pick and scope the work

- Sync first: `git pull -q origin main`. The other computer may have pushed.
- Simplifications: the rows are in the tables in `docs/decisions.md`
  (`| Topic | What the engine does | What the rules say |`). Choose rows that
  share a mechanism so one engine change fixes several cards. Example: part 12
  fixed five "add mana" cards with one paid-mana-ability path.
- Card groups: the roadmap docs (`docs/commander.md`, `docs/strixhaven.md`,
  `docs/reality-fracture.md`) list the groups and their status.
- Read the Oracle text from the cache, never the API. Never call api.scryfall.com.
  ```bash
  python3 -c "import json;d=json.load(open('packages/cards/data/scryfall.json'));print(d['<card-id>']['oracleText'])"
  ```
- Build what the card says. "Any number" means any number, and a "may" stays
  optional. If the engine can't do something yet, say so and record it as a
  row in `docs/decisions.md` rather than quietly simplifying.
- While investigating you'll often find a wider rules gap next to the one you
  were asked about (for example, printed "whenever this is dealt damage"
  triggers firing once per damage source instead of once per event). Fix only
  what this part covers. Name the wider gap in the report as a choice for the
  user, so one commit stays one reviewable step.

## 2. Find how the engine already does it

Before adding a field or an effect, look for an existing one. The engine has
hundreds, and reusing one keeps the AI, client and redaction working for free.
`references/engine-map.md` maps where each kind of thing lives: choices,
reflexive and delayed triggers, cast permissions, mana abilities, amounts,
redaction and the client labels. Read it when you touch one of those areas.

Card definitions are one JSON object per line in `packages/cards/data/*.json`.
The same file also holds Scryfall print records, which have `"images"`. A card
id can be in a different file than you'd guess (Brass Infiniscope is in
`sos-set.json`), so find it with:
```bash
grep -l '{"id":"<card-id>"' packages/cards/data/*.json
```

Edit card lines with `scripts/edit_card.py`, not by hand. It keeps the
one-line format, indentation and trailing comma, and it fails if the id isn't
there exactly once.

## 3. Change the engine, then everything that depends on it

An engine change usually has a tail. Check each of these:

- **Types:** a new field goes in `packages/engine/src/types.ts` with a doc
  comment quoting the card text it's for.
- **Redaction:** every new `GameState`, `PlayerState` or `CardInstance` field
  gets a classification in `engine/src/redact.ts` (`copy`, `refs`, …).
  Hidden-information tests depend on it, and online play leaks without it.
  New instance ids inside actions or events are aliased per player
  automatically. Still add an online check (`playerUpdate` → `resolveAction`)
  when a legal action gains a new list of ids.
- **Card validation:** a new `{of: ...}` amount goes in `cards/src/validate.ts`.
- **Narration:** new effects need text in `bots/src/narrate.ts`.
- **Legal actions:** `engine/src/legal.ts` lists the actions. The AI and the
  client both read from it.
- **AI:** new choice purposes need handling in `bots/src/ai.ts`
  (`chooseCardsToPick`). New mana sources may need `bots/src/mana.ts`
  (`manaSources`, `paidManaSources`, `planTaps`).
- **Client:** labels for choices and menus live in
  `client/src/components/Game.tsx`. Hand card sizes stay unchanged.
  - A new "choose creatures or permanents" step must respect the token-stack
    rule in CLAUDE.md: identical tokens show once with a count and ask "how
    many" (`game/tokenStacks.ts`, `groupTokenCards`).
  - Small pure helpers go in `client/src/game/choices.ts`, with a test in
    `packages/client/test/`.
  - The terminal client (`bots/src/human.ts`) needs at least a readable label.
- **Tutorial:** if the change touches the Starter Kit cards or the general
  flow (casting, paying, combat), rerun
  `packages/client/test/lesson.test.ts`. The lesson must keep working.
- **Test helper:** `bots/test/kit-helpers.ts` `settle()` auto-answers common
  choices. If a new choice stalls older tests, teach `settle` to answer it
  rather than editing each test.

Run `npx tsc -b` after the change. It takes seconds and catches most of the
tail.

## 4. Tests

- Add tests for the new behavior. For simplification parts, add a
  `describe('rules simplifications, part N: ...')` block in
  `packages/bots/test/simplifications-part8.test.ts`. Card groups have their own
  test files (`soc-cards.test.ts`, `eoe-set-cards.test.ts`, …).
- When an older test expected the old, simplified behavior, change it to the
  correct rule and say so in the report. Never skip or disable a test to get
  green.
- Run only the touched files first, which is fast:
  ```bash
  npx vitest run packages/bots/test/<file>.test.ts 2>&1 | grep -E "×|FAIL|Tests |Expected|Received"
  ```
- Useful helpers in `kit-helpers.ts`: `newGame`, `put(s, player, id, zone?, extra?)`,
  `goTo(s, step)`, `mana(s, player, {...})`, `act`, `cast`, `settle`,
  `rejected`.

## 5. Docs

- `docs/decisions.md`: change each fixed row's second column to
  `Fixed YYYY-MM-DD: <what it does now>`. Keep the third column.
- `docs/development-update.md`: add an entry above the previous one. For
  simplification parts, put it above `### Rules simplifications, part N-1`.
  Say what changed, name the new fields, and list the tests.
- Card data changed? Rerun the card audit, which regenerates
  `docs/card-audit-generated.md`:
  ```bash
  node packages/cards/scripts/card-audit.ts
  ```

## 6. Check, commit, push, report, stop

The full check takes about 20-25 minutes and must end with `EXIT 0`.
`scripts/check.sh start` runs it in the background. `scripts/check.sh wait`
blocks for up to about 10 minutes, so repeat it until it prints the result.
While the check runs, use the time for a short fuzz run:
```bash
timeout 590 npm run fuzz -- --games 20 2>&1 | tail -2
```
That prints `0 failed` when it's clean.

Commit only after `EXIT 0`:
```bash
git add -A && git commit -q -m "<Rules simplifications part N: …>

Co-Authored-By: <the attribution lines from the session's system reminder>" && git push -q origin main && git log --oneline -1
```

Then report in plain words and stop:
- the hash;
- what now works per card, as the player sees it;
- what still isn't exact, and where it's recorded;
- the check and fuzz results;
- the account-usage line: you can't see purchased credits, allowance or
  reset credits, so say so;
- what you'd do next, and wait for "proceed".

## Things that have gone wrong before

- **Mana pool emptying:** the pool empties between steps, so add mana in
  tests after `goTo`.
- **Wrong player gets priority:** for an "immediately cast" permission,
  `holdsImmediateCast` gives the item's controller priority first.
- **Fake `ctx` in tests:** passing a fake `ctx` loses events. Pass the real one.
- **Card data in an unexpected file:** a card id can be in a different data
  file than you'd guess, so grep for it.
- **Not checking for "same object":** delayed effects must check the permanent
  is still the same object (`zoneChanges`) before acting on it.
