// Card audit: every built card's targets and choices compared with its Oracle
// text, and every card grouped by the engine features it uses. Writes
// docs/card-audit-generated.md. Run: node packages/cards/scripts/card-audit.ts
// The flags are heuristics (counts of "target" and "you may"); docs/card-audit.md
// records which ones are real and which are false positives.
import fs from 'fs';
const { CARD_DEFS } = await import('../src/index.ts');
// The engine's own list of target kinds chosen as a spell is cast or an ability is put on the stack.
const { CHOSEN_TARGET_KINDS } = await import('@nexus/engine');
const CHOSEN: readonly string[] = CHOSEN_TARGET_KINDS;
const sf = JSON.parse(fs.readFileSync(new URL('../data/scryfall.json', import.meta.url), 'utf8'));
const byId: Record<string, any> = sf.cards ?? sf;
const byName = new Map<string, any>(); for (const x of Object.values(byId) as any[]) byName.set(x.name, x);
const flags: { tooManyTargets: string[]; missingTargets: string[]; optionalFirst: string[]; youMayNotOptional: string[] } = { tooManyTargets: [], missingTargets: [], optionalFirst: [], youMayNotOptional: [] };
const effectGroups: Record<string, Set<string>> = {};
// "Target" in a rule about targeting rather than a target being chosen: "you may choose new targets for the copy",
// "costs {2} less if it targets a tapped creature", "equip abilities that target Cloud", "spells you cast that target a
// creature", "for each target beyond the first", "each mode must target a different player", "becomes the target of",
// "change the target of target spell with a single target", "each copy targets a different one".
const NOT_A_TARGET = /\bnew targets?\b|\bchange the target\b|\ba single target\b|\bcould target\b|\bcopy targets\b|\bif (it|that spell) targets\b|\b(spells?|abilities|ability)( you (cast|activate))? that targets?\b|\bthat targets?\b|\bit targets\b|\beach target beyond\b|\bmust target\b|\bwould target\b|\bbecomes? the target\b|\btargets? (you|it|this)\b|\bcan't be the target\b/gi;
// Effects that put their own targeted reflexive trigger on the stack (Espers to Magicite's "when you do, choose up to
// one target creature card exiled this way").
const OWN_REFLEXIVE_TARGETS: Record<string, number> = { ExileGraveyardsCopyCreature: 1 };
// "You may" built into the mechanism: the choice it asks can take nothing (look at the top cards and take none; reveal
// two from outside the game or none; Sphinx's Approach's four or none; stop revealing; no token model; no counter; leave
// the Aura or Equipment where it is; no Saga's lore counter; Rhystic Study's "you may draw"), or it's a mana ability.
// Reviewed by hand (docs/card-audit.md, 2026-12-15).
const OPTIONAL_EFFECTS = new Set(['LookAtTopPutMatching', 'RevealFromOutsideGame', 'ExileNamedToSearch', 'RevealTopLoseLifeRepeat', 'OtherTokensBecomeCopy', 'ChooseCounterRecipients', 'AttachSubjectToCreatedToken', 'LifeForColorlessThisTurn', 'AttachAllEquipment', 'MayAttachEquipmentToPreviousTarget', 'DigForLands', 'RemoveLoreFromSagas', 'DrawUnlessPays']);
const optionalEffect = (e: any) => OPTIONAL_EFFECTS.has(e.effect) || (e.effect === 'Discard' && e.wholeHand) || (e.effect === 'RevealUntil' && e.mayBattlefieldElseHand);
// Card-level "you may": "as this land enters, you may pay 2 life / reveal / behold" (asked as it enters), an
// alternative cost or an optional additional cost (chosen as it's cast), replacement effects that ask as they apply
// (Library of Leng, Moonlit Meditation), and K'rrik's life for {B} (chosen as you pay).
const optionalCard = (c: any) =>
  !!(c.entersTappedUnless?.payLife || c.entersTappedUnless?.revealSubtypes || c.entersTappedUnless?.beholdSubtype || c.alternativeCost || c.additionalCost?.sacrificeX) ||
  !!c.statics?.some((st: any) => st.discardToLibraryTopInstead || st.firstTokensBecomeCopies || st.payLifeForBlack);
const isEffectList = (v: unknown): v is any[] => Array.isArray(v) && v.length > 0 && v.every((e) => e && typeof e === 'object' && typeof e.effect === 'string');
let total = 0;
for (const c of Object.values(CARD_DEFS) as any[]) {
  if (c.notBuilt || c.token || c.uncastable) continue;
  const sc = byId[c.id] ?? byName.get(c.name);
  if (!sc) continue;
  total++;
  // Oracle without reminder text.
  const oracle: string = (sc.oracleText ?? '').replace(/\([^)]*\)/g, '');
  const set = c.printing?.set ?? '?';
  const label = `${c.name} (${set})`;
  // Every list of effects anywhere on the card: spells, triggered and activated abilities, their modes, saga chapters,
  // prepare and adventure spells, kicked effects, reflexive and delayed triggers, abilities granted by statics or
  // effects, emblems, and the abilities of tokens it creates ("a Munitions token with 'when this token leaves ...'").
  // [where, effects, the ability holding them, alternative set]: lists in one alternative set are counted once, as
  // the largest (see below).
  const abilities: [string, any[], any, string | undefined][] = [];
  const tokensSeen = new Set<string>();
  // A created token's abilities count only when the card quotes them ("a Munitions token with 'When this token ...'").
  const quotesToken = /\b(with|has|have) "/.test(oracle);
  // Modes whose bullets don't say "target" share one target phrase the data repeats in each mode (Vincent's Limit
  // Break's tiers, Inspirit's "your choice of a +1/+1 counter or two charge counters on up to one other target artifact").
  const targetBullets = oracle.split('\n').some((l) => (l.startsWith('•') || l.startsWith('+ ')) && /\btargets?\b/i.test(l));
  const targetSig = (list: any[]) => JSON.stringify(list.filter((e) => CHOSEN.includes(e.target)).map((e) => [e.target, e.filter ?? {}]));
  const walk = (v: any, where: string, holder: any, alt?: string) => {
    if (!v || typeof v !== 'object') return;
    if (isEffectList(v)) {
      abilities.push([where, v, holder, alt]);
      for (const e of v) {
        if (quotesToken && e.effect === 'CreateToken' && typeof e.token === 'string' && !tokensSeen.has(e.token) && CARD_DEFS[e.token]) {
          tokensSeen.add(e.token);
          const t = CARD_DEFS[e.token]!;
          walk({ triggers: t.triggers, activated: t.activated, statics: t.statics }, `${where} token ${e.token}`, t);
        }
      }
      v.forEach((e, i) => walk(e, `${where} ${i}`, holder, alt));
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where} ${i}`, holder, alt)); return; }
    // A triggered or activated ability, spell, mode set or granted ability holds what's under it.
    const own = ['when', 'cost', 'effects', 'modes', 'optional', 'loyalty'].some((k) => k in v) ? v : holder;
    if (v.statics) for (const st of v.statics) for (const k of Object.keys(st)) if (k !== 'affects' && k !== 'filter') (effectGroups[`static:${k}`] ??= new Set()).add(label);
    const modesShareTarget = !targetBullets && Array.isArray(v.modes) && v.modes.length > 1 && v.modes.every(isEffectList);
    // Burst Lightning: "deals 2 damage to any target. If this spell was kicked, it deals 4 damage instead" (one target);
    // Tear Asunder's kicked "target nonland permanent" is a second one.
    const kickShares = isEffectList(v.effects) && isEffectList(v.kickedEffects) && targetSig(v.effects) === targetSig(v.kickedEffects);
    for (const [k, x] of Object.entries(v)) {
      if (!x || typeof x !== 'object') continue;
      const at = where ? `${where} ${k}` : k;
      if (k === 'modes' && modesShareTarget) (x as any[]).forEach((m, i) => walk(m, `${at} ${i}`, own, `${at}`));
      else if ((k === 'effects' || k === 'kickedEffects') && kickShares) walk(x, at, own, `${where} kicker`);
      // Gift: its effects are the spell's own plus more ("if the gift was promised, also ..."), one set of target
      // phrases; with "instead" the gift's are phrases of their own (Wear Down's "instead destroy two target ...").
      else if ((k === 'effects' || k === 'giftEffects') && isEffectList(v.giftEffects) && !/\binstead\b/i.test(oracle)) walk(x, at, own, `${where} gift`);
      else walk(x, at, own, alt);
    }
  };
  walk(c, '', c);
  let chosenTotal = 0, optionalAny = false;
  const altCounts = new Map<string, number>();
  for (const [where, effects, holder, alt] of abilities) {
    for (const e of effects) (effectGroups[e.effect] ??= new Set()).add(label);
    if (holder.when) (effectGroups[`trigger:${holder.when}`] ??= new Set()).add(label);
    const chosen = effects.map((e: any, i: number) => ({ e, i })).filter(({ e }: any) => CHOSEN.includes(e.target));
    // A group is one "target" phrase ("up to one target nonland card of each card type") unless its effects differ:
    // "move a counter from target creature onto a second target creature" is two phrases in one group.
    const groups = new Set(chosen.map(({ e, i }: any) => (e.group ? `${e.group}|${e.effect}|${e.target}` : `#${i}`)));
    const n = groups.size + effects.reduce((m: number, e: any) => m + (OWN_REFLEXIVE_TARGETS[e.effect] ?? 0), 0);
    if (alt) altCounts.set(alt, Math.max(altCounts.get(alt) ?? 0, n));
    else chosenTotal += n;
    if (holder.optional || effects.some((e: any) => e.optional || e.upTo || e.anyNumber || e.upToChoice || optionalEffect(e)) || holder.cost) optionalAny = true;
    const first = chosen.findIndex(({ e }: any) => !e.upTo);
    if (first > 0) flags.optionalFirst.push(`${label} — ${where.trim()}`);
  }
  for (const n of altCounts.values()) chosenTotal += n;
  if (c.chooseModes || c.modes || optionalCard(c)) optionalAny = true;
  const words = (oracle.match(/\btargets?\b/gi) ?? []).length - (oracle.match(NOT_A_TARGET) ?? []).length;
  if (chosenTotal > words && !/for each opponent/i.test(oracle)) flags.tooManyTargets.push(`${label} — asks ${chosenTotal}, text says "target" ${words}x`);
  if (words > chosenTotal) flags.missingTargets.push(`${label} — text says "target" ${words}x, asks ${chosenTotal}`);
  if (/\byou may\b/i.test(oracle) && !optionalAny && !/you may (play|cast|look|spend|have)|you may activate|you may choose new targets/i.test(oracle)) flags.youMayNotOptional.push(label);
}
const lines: string[] = [`# Card audit: ${total} built cards\n`];
for (const [k, v] of Object.entries(flags)) lines.push(`## ${k} (${v.length})\n${v.map((x) => `- ${x}`).join('\n')}\n`);
lines.push('## Cards grouped by engine feature\n');
for (const [k, v] of Object.entries(effectGroups).sort((a, b) => b[1].size - a[1].size)) lines.push(`- **${k}** (${v.size}): ${[...v].sort().join(', ')}`);
fs.writeFileSync(new URL('../../../docs/card-audit-generated.md', import.meta.url), lines.join('\n') + '\n');
for (const [k, v] of Object.entries(flags)) console.log(k, v.length);
console.log('total', total, 'feature groups', Object.keys(effectGroups).length);
