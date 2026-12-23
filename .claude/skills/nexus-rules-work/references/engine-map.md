# Engine map

Where things live in `packages/engine/src`, and the patterns to reuse. Line
numbers drift, so grep for the names.

## Contents
- Choices (cards, options)
- Triggers: reflexive and delayed, granted
- Legal-only choice pools
- Cast and play permissions
- Mana abilities
- Amounts and counts
- Counters
- Redaction
- Client and terminal labels
- Read-only queries (speed)
- AI

## Choices

- **Choosing cards:** push a `CardChoice` onto `r.choiceQueue`:
  `{player, purpose, cards, min, max, ...}`.
  - Each `purpose` is resolved in `stack.ts`, in the chooseCards resolution
    (grep `purpose === '`).
  - Each purpose needs a client label in `client/src/components/Game.tsx`
    (grep `purpose === '` there too).
  - Each purpose needs an AI answer in `bots/src/ai.ts` `chooseCardsToPick`.
- **Choosing an option:** use `chooseOption` with `forResolution`
  (`counterKind`, `topOrBottom`, …), handled in `chooseResolutionOption` in
  `stack.ts`.
- **"Choose one per round" effects:** the queue-a-round pattern. Proliferate
  uses `queueProliferate(ctx, r, pid, rounds, front)`.

## Triggers

- **Reflexive ("when you do") and delayed ("at the next end step") triggers:**
  push onto `s.triggerQueue`:
  ```ts
  { source, ability: -1, controller, sourceZone, sourceObject, spec: { when: 'Reflexive', effects: [...] }, subject?, defender? }
  ```
  - They go on the stack, so players can respond.
  - `sourceObject` is the source's `zoneChanges`. Compare it when resolving,
    so a permanent that left and came back is a new object and is ignored.
  - Examples: `EndStepLeave` (blitz, unearth, warp) and `ReboundCast`, pushed
    from `turn.ts`.
- **"When you next cast …" triggers:** push onto `s.delayedTriggers`
  `{source, sourceObject, controller, turn, next: true, spec}`, checked by the
  trigger code when spells are cast.
- **Reflexive conditions:**
  - `ifRevealed` and `ifCountersPut` on `ReflexiveTrigger`.
  - `oncePerTurnWhenCast` on a trigger.

- **Granting a trigger until end of turn:** use the `GrantTrigger` effect
  (for example a `DealtDamage` trigger, as Kain does). `{of:'damageDealt'}`
  is "that many".
- **The source dies at the same moment:** `stabilize` (`sba.ts`) runs
  state-based actions before `detectTriggers`, and `moveCard` drops a leaving
  creature's temporary effects. A granted trigger on a creature that dies from
  the same damage is lost, unless it's copied onto the event first (Galuf's
  granted dies trigger, and granted "combat damage to a player" triggers, do
  this).

## Legal-only choice pools

- An action can carry a list of choices that appears only in legal actions,
  such as `costPool` (Group Project, escape). The engine ignores it on
  submitted actions. The client lets the player pick from it, and the AI sends
  the default.
- Use this pattern when the engine already accepts any choice but the legal
  list fixes one, as escalate and convoke do.

## Cast and play permissions

- `castPermission { immediate, ignoreTiming, free, asCopy, onceMark, ownerLosesLife }`.
- `dropImmediatePermissions` (`engine.ts`) removes immediate permissions once the
  player does anything else. It also applies `GameState.deferredOwnerLoss`.
- `finishResolving` gives the controller of an item that grants an immediate
  cast priority first (`holdsImmediateCast`).
- Lands: `landPlayNow(c, player)` in `legal.ts`.

## Mana abilities (rule 605: no stack)

Mana abilities are defined in `CardDefinition.produces` plus `manaAbility`
(types.ts). The legal actions are `ActivateManaAbility`, listed by
`manaAbilities()` in `legal.ts` and performed by `activateManaAbility` in
`stack.ts`.

- `paid: {costs, outputs}`: "{1}, {T}: Add {U}{R}". Use cost `{0}` for a
  second {T} ability with fixed output.
  - `paidRestricted` limits what the mana can be spent on.
  - `paidTimes` (an Amount) is the "for each" count.
  - `paidStationLevel` gates it on charge counters.
  - `paidNextSpell` adds a "when you next cast" delayed trigger.
  - `paidManaTimes(s, c)` in `typerules.ts` gives the multiplier, or 0 when the
    ability is unusable.
- Extra costs that pick another object (`sacrificeLand`, `exileFromGraveyard`,
  `tapAnother`) put that object in the action's `sacrifice` field.
- An `activated` ability whose only effect is `AddMana` is **not** a mana
  ability: it uses the stack. Move it to `manaAbility` instead.
- Restricted mana goes into `restrictedMana[restriction]`.

## Amounts and counts

- `amountOf(s, amount, player, source)` and `countOf(...)`, both in
  `characteristics.ts`.
- `{of: '...'}` amounts refer back to the resolving spell. Add new ones to
  `cards/src/validate.ts`.

## Counters

- `countersOf(c, kind)` and `allCounters(c)` read counters.
- `addCounters(ctx, id, n, by, kind)` and `removeCounters(ctx, id, kind, n)`
  change them.
- `counterKindChoices` (`stack.ts`) offers the choice of counter kind to remove.

## Redaction

- `engine/src/redact.ts` is an allowlist. Every new state field needs an entry.
- Use `copy` for plain data, and `refs` for anything holding instance ids,
  which are aliased per player.

## Client and terminal labels

- `client/src/components/Game.tsx` holds the mana menu (`paidManaLabel`),
  the choice prompts and the mode labels.
- `bots/src/human.ts` is the terminal client.
- `bots/src/narrate.ts` holds effect and trigger text, used by both.

## Read-only queries (speed)

- `engine/src/querycache.ts` `readOnly(s, fn)`: inside it, `currentDefinition`
  and `characteristics` answers are kept per card for state `s`. Used by
  `getLegalActions`, the AI's decision and the SBA toughness and attachment
  checks (sba.ts).
  - Never change `s` inside `readOnly`. Read first, then act after it returns
    (sba.ts collects ids, then moves the cards).
  - To check a change, play games with `NEXUS_VERIFY_QUERY_CACHE=1`: it
    recomputes each kept answer and throws on a stale one or a changed state.

## AI

- `bots/src/ai.ts`: action scoring, choice answers, and planeswalker attacks
  (`PLANESWALKER_ATTACK_CHANCE`).
- `bots/src/mana.ts`: `manaSources`, `paidManaSources` and `planTaps`.
  - Restricted mana and sources that need a chosen object are never tapped
    automatically.
