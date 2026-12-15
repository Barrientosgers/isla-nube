/**
 * Run the experiments and write the findings page.
 *
 *   npm run experiments
 *
 * Every number in the first four sections comes from this run. The sentences
 * around them were written after reading the results, so re-read them if the
 * rules change.
 */

import { writeFileSync } from 'node:fs'
import { drought, faith, translator, yearAlone } from '../src/experiments/experiments.ts'

const OUT = 'public/findings.html'
const seeds = Array.from({ length: 100 }, (_, i) => i + 1)

const year = yearAlone(seeds)
const dry = drought(seeds)
const creator = faith(seeds)
const words = translator(seeds)

const one = (n: number) => n.toFixed(1)
const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

function table(head: string[], rows: (string | number)[][]): string {
  const cells = (row: (string | number)[], tag: 'th' | 'td') =>
    row.map((c, i) => `<${i === 0 ? 'th' : tag}>${c}</${i === 0 ? 'th' : tag}>`).join('')
  return `<div class="scroll"><table>
<thead><tr>${cells(head, 'th')}</tr></thead>
<tbody>${rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('\n')}</tbody>
</table></div>`
}

const WHO = { silent: 'Does nothing', kind: 'Helps', cruel: 'Sends lightning' }

const body = `
<p><a href="./">← Back to the replays</a></p>
<h1>What we measured</h1>
<p>Experiments on Isla Nube: the same seeds, with and without one change, over ${year.islands}
islands each. The villagers use the rule-based brain here, so anyone can get the same numbers with
<code>npm run experiments</code>.</p>

<h2>1. Left alone for a year</h2>
<p>A year on the island is 28 days.</p>
${table(
  ['What happened', 'Islands'],
  [
    ['Built all three houses', `${year.threeHouses} of ${year.islands}`],
    ['Someone reached the summit', `${year.summit} (half of them by day ${year.summitDay})`],
    ['Gizmo invented something', year.invented],
    ['Someone collapsed', year.anyCollapse],
  ],
)}
<p>A typical island saw ${year.trades} trades. Across all of them, ${year.dislikes} of the
feelings between villagers ended below zero: with rules alone, nobody ever comes to dislike
anybody. That is a gap in the simulation, not a sign of a happy island.</p>

<h2>2. A drought at the start of summer</h2>
<p>A five-day drought forced on day 8, against the same seeds without it.</p>
${table(
  ['', 'No forced drought', 'Drought'],
  [
    ['Average food need, days 9 to 15 (100 is full)', one(dry.calm.food), one(dry.dry.food)],
    ['Collapses from hunger, whole year', dry.calm.hungerCollapses, dry.dry.hungerCollapses],
    ['Islands with any', dry.calm.islandsWithHunger, dry.dry.islandsWithHunger],
    ['Built all three houses', dry.calm.threeHouses, dry.dry.threeHouses],
  ],
)}
<p>The average hides the harm. On average villagers ate about as well either way, while hunger
collapses went from ${dry.calm.hungerCollapses} to ${dry.dry.hungerCollapses}, all on
${dry.dry.islandsWithHunger} of the ${dry.islands} islands.</p>

<h2>3. Three kinds of Creator</h2>
<p>Eight weeks, with the Creator acting every fourth day. Faith runs from 0 to 100. Luma starts
doubtful and can never pass 60.</p>
${table(
  ['The Creator', 'Faith (five villagers)', 'Luma', 'Shrine', 'Church', 'All three houses'],
  creator.rows.map((r) => [
    WHO[r.creator],
    one(r.faith),
    one(r.luma),
    r.shrine,
    r.church,
    r.threeHouses,
  ]),
)}
<p>Regular help makes firm believers of all five far too easily, which is another thing to tune.
Lightning burns stored wood, and it costs more than faith: only ${creator.rows[2].threeHouses} of
${creator.islands} islands finished their houses.</p>

<h2>4. Can the Translator learn a language by listening?</h2>
<p>Each island makes up its own words. The Translator never sees the dictionary; it guesses from
what was happening when a word was said. Its guesses are then checked against the dictionary.</p>
${table(
  ['After', 'Words heard', 'Guessed', 'Right'],
  words.rows.map((r) => [
    `${r.days} days`,
    r.words,
    r.guessed,
    `${r.right} (${percent(r.right, r.guessed)} of guesses)`,
  ]),
)}
<p>It learns fast, perhaps too fast: after one week it already has
${percent(words.rows[0].right, words.rows[0].words)} of all the words it has heard right.</p>

<h2>5. With a local AI model</h2>
<p>These were measured during development with <code>llama3.2:3b</code> on an 8 GB Apple M2. The
model does not repeat itself exactly, so the script above does not rerun them.</p>
<p><strong>One sentence in a prompt decides what a villager believes.</strong> A villager hears a
whisper and chooses whether to believe it. Out of 30 tries each:</p>
${table(
  ['The prompt said', 'Believed'],
  [
    ['You do not have to believe what you hear', '2 of 30'],
    ['One trusting line, the same for everyone', '29 of 30'],
    ['A line for each villager, with Luma a skeptic', '20 of 30'],
  ],
)}
<p><strong>A small model gets facts wrong.</strong> Given the facts for a report, it called a
storm over while it was still blowing, so code now picks the facts and the model only words them.
In the published AI replay it also writes about people who do not exist, such as “Salty
Pete”. Nothing it says can change the world.</p>
<p><strong>It is quick enough, just.</strong> In a six-day run, 102 calls took a median of 2.1
seconds each, which is why the island runs at half speed with AI villagers.</p>
`

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Isla Nube: what we measured</title>
<link rel="icon" href="favicon.svg">
<style>
:root { color-scheme: dark; }
body { margin: 0 auto; max-width: 44rem; padding: 2rem 1rem; background: #0f1420; color: #d6deeb;
  font: 16px/1.6 system-ui, sans-serif; }
h1, h2 { color: #fff; line-height: 1.3; }
h2 { margin-top: 2.5rem; font-size: 1.15rem; }
a { color: #ffb454; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { border-bottom: 1px solid #263150; padding: 0.4rem 0.6rem; text-align: left;
  vertical-align: top; }
tbody th { font-weight: 400; }
thead th { color: #8a96ab; font-size: 0.9rem; }
</style>
</head>
<body>
${body.trim()}
</body>
</html>
`

writeFileSync(OUT, page)
console.log(`Wrote ${OUT}`)
