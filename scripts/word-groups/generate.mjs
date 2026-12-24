// Writes new Word Groups puzzles with Claude and keeps only those that pass every check.
//   node scripts/word-groups/generate.mjs              top up public/word-groups/puzzles.json
//   node scripts/word-groups/generate.mjs --samples 3  print puzzles without saving them
//   node scripts/word-groups/generate.mjs --queue      print how many days in a row are queued
// Needs ANTHROPIC_API_KEY (not for --queue). See "Maintain Word Groups" in the README.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { melbourneDate, shuffle, allWords, validatePuzzles } from '../../public/word-groups/engine.mjs';
import { addDays, missingDates, problems, queuedDays, sameGrouping, toPuzzle } from './checks.mjs';

const BANK = new URL('../../public/word-groups/puzzles.json', import.meta.url);
export const LIMITS = { target: 14, refill: 10, puzzles: 7, attempts: 16, usd: 4, solvers: 3 };
const WRITER = 'claude-opus-5-6', SOLVER = 'claude-sonnet-5-6';
const PRICE = { [WRITER]: [4, 20], [SOLVER]: [2, 10] }; // US$ per million tokens in and out, to stop a run that costs too much

const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = items => ({ type: 'array', items });
const text = { type: 'string' };
const GROUPS = obj({ groups: list(obj({ title: text, words: list(text) })) });
const AUDIT = obj({ problems: list(obj({
  kind: { type: 'string', enum: ['second_solution', 'wrong_fact', 'unsuitable', 'weak_fit'] }, detail: text })) });

const KINDS = [
  'words that go before or after the same word, titled like "___ BOARD" or "FIRE ___"',
  'close synonyms, all the same part of speech',
  'members of a well-known set (nature, food, sport, music, geography, science, the home)',
  'things that share a property or a use, e.g. "Things with handles"',
  'words with a second meaning, where the group uses the less obvious one',
  'something familiar to Australians, but gettable by players elsewhere',
  'parts of a familiar object, place or activity',
  'words linked to a film, book, game or story almost everyone knows',
];

const writePrompt = (kinds, avoid) => `Write one original puzzle for a daily word game. Players see 16 shuffled words and must sort them into four hidden groups of four.

Rules:
- Four groups, each with a short title (under 50 characters) and exactly four words. All 16 words are different.
- Exactly one way to split the 16 words into the four groups. Before answering, test every word against the other three titles. If two words could swap, or a fifth word fits a group and the puzzle could still be completed, change it.
- Include two or three tempting false leads: words that seem to belong together, or in another group, until the rest is worked out.
- Every word must fit its title plainly and factually. Nothing obscure: a typical adult should know all 16 words.
- Single words where possible, 14 characters at most, letters only. No word may appear in any title.
- Australian spelling. Family-friendly: no swearing, sex, drugs, violence, tragedies, politics, or living people in a poor light.
- Do not copy a published puzzle.
- Order the groups from easiest to hardest.

Use these kinds of group, one each:
${kinds.map(k => '- ' + k).join('\n')}

Do not use these recent titles or close variations of them:
${avoid.titles.join('; ') || '(none)'}

Do not use these recent words:
${avoid.words.join(', ') || '(none)'}`;

const solvePrompt = words => `Sort these 16 words into four groups of four. Each group shares a link, such as a category, a shared meaning, or a word that goes before or after all four. Every word belongs to exactly one group. Give each group a short title and copy the words exactly as shown.

${words.join(', ')}`;

const auditPrompt = p => `You are the last check on a daily word puzzle before it is published with nobody else reading it. Players sort 16 shuffled words into these four groups:

${p.groups.map(g => `${g.title}: ${g.words.join(', ')}`).join('\n')}

Look for:
- second_solution: a different complete split of all 16 words into four fair groups of four, including swapping words between groups. A word that merely looks like it fits elsewhere is a fair false lead, not a problem, if the remaining words then can't be completed.
- wrong_fact: a word that doesn't truly belong under its title, a misspelling, or a phrase nobody says.
- unsuitable: anything not suitable for a family audience.
- weak_fit: a word or link so obscure or loose that a typical adult would feel cheated.

List each real problem with a short explanation. Return an empty list if the puzzle is fair.`;

// Calls Claude for JSON and adds up what the run has cost. Any unusable reply returns null, so that candidate is dropped.
export async function claude() {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const { jsonSchemaOutputFormat } = await import('@anthropic-ai/sdk/helpers/json-schema');
  const client = new Anthropic();
  const ask = async (model, prompt, schema) => {
    const r = await client.messages.create({
      model, max_tokens: 16000, messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'medium', format: jsonSchemaOutputFormat(schema) },
    });
    ask.usd += (r.usage.input_tokens * PRICE[model][0] + r.usage.output_tokens * PRICE[model][1]) / 1e6;
    if (r.stop_reason !== 'end_turn') return null;
    try { return JSON.parse(r.content.filter(b => b.type === 'text').at(-1).text); } catch { return null; }
  };
  ask.usd = 0;
  return ask;
}

// One attempt at a puzzle for a date. Returns { puzzle } or { rejected: reason }.
export async function attempt(ask, date, bank, solvers = LIMITS.solvers) {
  const near = bank.filter(p => Math.abs(Date.parse(p.date) - Date.parse(date)) <= 60 * 86400000);
  const close = bank.filter(p => p.date >= addDays(date, -14) && p.date <= addDays(date, 14));
  const avoid = { titles: near.flatMap(p => p.groups.map(g => g.title)), words: close.flatMap(allWords) };
  const draft = await ask(WRITER, writePrompt(shuffle(KINDS).slice(0, 4), avoid), GROUPS);
  if (!draft) return { rejected: 'no usable draft' };
  const puzzle = toPuzzle(date, draft.groups);
  const bad = problems(puzzle, bank);
  if (bad.length) return { rejected: bad.join('; '), puzzle };
  for (let i = 0; i < solvers; i++) {
    const solved = await ask(SOLVER, solvePrompt(shuffle(allWords(puzzle))), GROUPS);
    if (!solved) return { rejected: 'a solver gave no usable answer', puzzle };
    if (!sameGrouping(puzzle, solved.groups)) return { rejected: 'a solver found a different grouping: ' + solved.groups.map(g => `${g.title} (${g.words.join(', ')})`).join('; '), puzzle };
  }
  const audit = await ask(WRITER, auditPrompt(puzzle), AUDIT);
  if (!audit || !Array.isArray(audit.problems)) return { rejected: 'the final check gave no usable answer', puzzle };
  if (audit.problems.length) return { rejected: audit.problems.map(p => `${p.kind}: ${p.detail}`).join('; '), puzzle };
  return { puzzle };
}

// Fills the given dates in order. onAccept runs after each puzzle, so a later failure loses nothing already accepted.
export async function fill(ask, dates, bank, { limits = LIMITS, onAccept = () => {}, log = console.log } = {}) {
  let all = bank.slice(), added = [], tries = 0;
  for (const date of dates.slice(0, limits.puzzles)) {
    for (;;) {
      if (tries >= limits.attempts || (ask.usd ?? 0) >= limits.usd) { log(`Stopping at this run's limit (${tries} drafts, US$${(ask.usd ?? 0).toFixed(2)}).`); return added; }
      tries++;
      const { puzzle, rejected } = await attempt(ask, date, all, limits.solvers);
      if (rejected) { log(`${date} rejected: ${rejected}`); continue; }
      all = validatePuzzles([...all, puzzle]);
      added.push(puzzle);
      log(`${date} accepted`);
      onAccept(puzzle, all);
      break;
    }
  }
  return added;
}

const show = p => p.groups.map(g => `${g.title}: ${g.words.join(', ')}`).join(' | ');
const summary = line => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n'); };

async function main(args) {
  const bank = validatePuzzles(JSON.parse(readFileSync(BANK, 'utf8'))), today = melbourneDate();
  if (args[0] === '--queue') { console.log(queuedDays(bank, today)); return; }
  const samples = args[0] === '--samples' ? Number(args[1] ?? 3) : 0;
  const dates = samples ? missingDates(bank, today, LIMITS.target + 60).slice(0, samples) : missingDates(bank, today, LIMITS.target);
  // Top up a few days at a time, so the site isn't redeployed every single day.
  const queued = queuedDays(bank, today), gaps = dates.some(d => d < today);
  if (!samples && !gaps && queued > LIMITS.refill) { console.log(`${queued} days queued, nothing to do.`); return; }
  if (!process.env.ANTHROPIC_API_KEY) throw Error('ANTHROPIC_API_KEY is not set in the repository secrets yet');
  const ask = await claude();
  const onAccept = (p, all) => {
    if (samples) console.log(`::notice title=Sample puzzle::${show(p)}`);
    else writeFileSync(BANK, JSON.stringify(all, null, 2) + '\n');
    summary(`- ${samples ? show(p) : p.date + ' added'}`);
  };
  try {
    const added = await fill(ask, dates, bank, { onAccept });
    console.log(`${added.length} of ${dates.length} missing days filled.`);
  } finally {
    console.log(`::notice title=Cost::About US$${ask.usd.toFixed(2)} at list prices`);
    summary(`\nCost: about US$${ask.usd.toFixed(2)} at list prices`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch(e => { console.log(`::error title=Word Groups::${String(e.message).split('\n')[0]}`); process.exitCode = 1; });
}
