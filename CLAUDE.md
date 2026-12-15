# CLAUDE.md: Isla Nube

This file is the project brief. Read it at the start of every session. The rules here apply
to every session.

## Project

**Isla Nube**: an AI society on a floating island.

Six AI villagers wake up on a floating island with no memories, no rules, and no shared
language. They choose their own tasks, talk to each other, form friendships and rivalries, and
build an economy, laws, and culture. They can even invent their own language, with a Translator
so the user can understand them. The user can watch, play god, or join undercover as a
villager.

Public GitHub repo (`Barrientosgers/isla-nube`) for the user's portfolio, with a live site on
GitHub Pages. Code quality, a clear README, and a clean commit history matter.

## The most important rule: everything must be free

- No paid APIs, paid services, or paid hosting. Ever. If something would cost money, stop and
  tell the user, and suggest a free alternative. Verify "free" from primary sources (official
  pricing pages), not blog posts.
- AI "thinking" runs locally with Ollama and small open models on the user's own computer.
- The public website must never call an AI API or contain any API key. Visitors watch saved
  replays of runs instead.
- Hosting on GitHub Pages (free). CI on GitHub Actions (free for public repos).
- An optional "cloud model" setting can exist later, but it must be off by default and never
  required.

## How we work (always follow these rules)

- Work step by step, one phase at a time. At the end of each phase, stop, summarize what
  changed, and wait for the user's approval before moving on.
- ALWAYS ask before any major change. Explain what you plan to do and why, then wait for a
  "yes". Major changes include: installing or removing packages or tools (including Ollama
  models), creating or deleting more than one file, changing the folder structure or
  architecture, editing config files, creating or changing anything on GitHub, and any git
  commit or push.
- The user is here to learn. Briefly explain new concepts and design decisions as we go, and
  point out anything worth mentioning in job interviews.
- Keep changes small and focused. Suggest a clear commit message after each meaningful step,
  and only commit or push after approval.
- If something is unclear, ask instead of guessing.
- Never ask the user to paste secrets (tokens, keys, passwords) into the chat.
- Report only measured numbers. Experiment findings must come from real runs.

### Git workflow

- Phase 0 was committed straight to `main` (empty repo).
- From Phase 1 on: one branch and one pull request per phase (e.g. `phase-1-world-engine`).
  Merge only when the user explicitly says so ("merge it", "merge Phase N"), and only with CI
  green.
- Before every push, run the full gate:
  `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`

## The cast (each has a personality, quirks, and a secret goal)

- **Bruno the badger**: builder. Practical, worried about winter, loves rules. Goal: build the
  first real house.
- **Luma the owl**: explorer and skeptic. Curious, brave, a bit reckless. Goal: reach the
  glowing summit of Pico Nube.
- **Tavi the raccoon**: trader. Charming, funny, slightly sneaky. Goal: become the richest on
  the island.
- **Mei the rabbit**: farmer. Patient, kind, hates waste. Goal: make sure no one goes hungry.
- **Coco the parrot**: musician and storyteller. Dramatic, social, spreads gossip. Goal: create
  a festival everyone celebrates.
- **Gizmo the beaver**: tinkerer. Inventive, distracted, machines sometimes explode. Goal:
  invent something that changes island life.

Characters are original. Do not use any existing copyrighted characters.

## The world

- Places: Whispering Forest, Crystal River, Berry Fields, a quarry, the Old Shipwreck, the
  Village, Gizmo's workshop, and Pico Nube (a mountain with something glowing at the top).
- Resources: food, wood, stone, shells (money). Houses shelter 2 villagers each.
- Needs: food, warmth, happiness. Day/night cycle and four seasons with a harsh winter.
- Actions: move, gather, fish, chop, mine, build, explore, invent, trade, perform, eat, sleep,
  talk, vote, pray.
- Random events: storm, drought, glowing stones, a stranger washing ashore.
- Emergent behavior to support (not script): roles, leaders, an economy, laws by town vote,
  friendships and grudges, festivals, songs, legends, place names.

## Player roles

- **Observer**: watch the society live.
- **Storyteller**: trigger events.
- **Whisperer**: send a secret message to one villager; they decide whether to believe it, keep
  it, or spread it.
- **Creator (god mode)**: miracles (rain, blessed harvest, calm a storm, lightning), signs and
  dreams, prophecies, and commandments. Each villager has a faith meter that rises with
  miracles, true prophecies, and answered prayers, and falls with silence, broken promises, or
  cruel miracles. Villagers pray, may build a shrine, and acknowledge the Creator once in a
  while in songs, legends, and thanks. Luma tends to be the skeptic; Coco may become a priest.
- **Obedience setting**: Devoted (always obey), Faithful (usually obey, question commands that
  would harm the village), Free will (they decide whether to believe at all).
- **Undercover villager**: the user joins as a regular villager with their own name. Villagers
  don't know it's the Creator. The user gathers, trades, and chats with them and hears what they
  really think about the Creator. A suspicion meter rises if miracles keep happening nearby. The
  user chooses when (or if) to reveal themselves.
- **Scientist**: run experiments with fixed seeds and compare results.

## Alive while the user is away

- The world saves its full state (IndexedDB in the browser).
- On return, it fast-forwards through the time away using the rule-based brain, then shows a
  "While you were away" recap (top events, newspaper headlines, prayers, scandals).
- Later (not now): an optional Node runner so the same engine can run 24/7 on an old computer
  or Raspberry Pi at home.

## How the AI works (free by design)

- Pluggable brain with one interface and three implementations: `RuleBrain` (default, free,
  fast), `OllamaBrain` (local model), `CloudBrain` (later, optional, off by default).
- Hybrid approach: rules handle routine actions; the AI brain is only used for conversations,
  daily plans, nightly reflections (a short diary), prayers, and big decisions.
- Agent loop: observe → think → talk → act → remember.
- Memory: short-term events plus nightly reflections, so villagers remember who helped or
  cheated them.
- The world engine is the source of truth. The AI can only act through defined actions (tools)
  inside the world; it can never invent resources that don't exist.
- Ollama runs at localhost. Handle the browser CORS setup (`OLLAMA_ORIGINS`) and explain it.
  Detect if Ollama isn't running and fall back to `RuleBrain` with a friendly message.
- Before choosing an Ollama model, check the user's hardware with them (Phase 5) and recommend
  a small model that will run well.
- Budget and safety controls: a cap on AI calls per day of simulation, pause and step controls,
  and full logs of every thought, message, and action.

## Secret language and Translator

- Secret language mode: villagers communicate in an invented vocabulary that grows and changes
  over time (new words for important things, like a word for the festival or for the Creator).
- The Translator learns meanings from what villagers say and do, shows a confidence score per
  word, and lists words it can't decode yet.
- Later: two villages with separate languages that meet.

## Dashboards

- Live island map (canvas) with characters, speech bubbles, day/night, and seasons
- Thought inspector: click a villager to see their thoughts, needs, faith, secret goal
  progress, and memories
- Conversations feed (with translations in secret language mode)
- The Nube Times: a daily newspaper of the day's top events
- Relationship web, economy chart, faith meters, Translator's dictionary, and a History Book
  timeline

## Replays (for the free public site)

- Every run can be exported as a replay file (seed + event log).
- The public GitHub Pages site plays replays with the full map, bubbles, newspaper, and
  dashboards. No AI calls, no keys.
- A small gallery of the user's best runs.

## Tech stack

- TypeScript, Vite, React
- World engine in pure TypeScript with no browser APIs, so it can also run in Node later
- Seeded random number generator so runs are reproducible
- Canvas rendering for the island
- IndexedDB for saves
- Ollama for local AI
- Vitest for tests (especially the world engine, seeded determinism, and save/load)
- oxlint + Prettier (oxlint replaced ESLint: it is Vite's current default, and typescript-eslint
  does not support TypeScript 7)
- GitHub Actions for lint, tests, and deploying to GitHub Pages

## GitHub and portfolio

- Public repo `Barrientosgers/isla-nube`, MIT license, description and topics: ai-agents,
  multi-agent, simulation, llm, ollama, emergent-behavior, typescript, react, game.
- Commit at the end of each phase with clear messages so the history tells the story of the
  build.
- README (final phase): what Isla Nube is, a demo GIF, live link, the cast, how the AI works,
  how it stays free, safety and oversight design, experiments and findings, architecture
  diagram, roadmap, and a CI badge.

## Phases

0. Setup: GitHub repo, Vite + React + TypeScript, oxlint, Prettier, Vitest, folder structure,
   .gitignore, MIT license, this CLAUDE.md. First commit and push.
1. World engine: map, resources, needs, day/night, seasons, events, seeded RNG, and the 6
   villagers with RuleBrain + tests
2. Island rendering: canvas map, characters, speech bubbles, controls (play, pause, speed, next
   day), and the GitHub Pages deploy (moved up from Phase 10)
3. Save/load and "While you were away" catch-up with recap
4. Dashboards: inspector, conversations, The Nube Times, relationships, History Book
5. OllamaBrain for 3 villagers: conversations, daily plans, memory and nightly reflections,
   with fallback to RuleBrain
6. Full cast on AI, whisper mode, events, budget controls, and logs viewer
7. God mode: miracles, signs, prophecies, commandments, prayers, faith meters, obedience setting,
   and the angel's reports
8. Undercover villager mode with suspicion meter and reveal
9. Secret language and Translator
10. Replays, gallery, experiments, findings page, README with demo GIF

**Definition of done for each phase:** tests pass, lint passes, it still costs $0, and the
user has reviewed and approved the changes.

## Decisions already made (do not re-ask)

- Package manager: npm. Node 26 (local and CI).
- TypeScript 7.0.x (pinned with `~`), `strict` on everywhere.
- Linter: oxlint (config in `.oxlintrc.json`), not ESLint. Chosen by the user in Phase 0.
- Prettier: no semicolons, single quotes, trailing commas, width 100.
- Styling: plain CSS with CSS variables (CSS Modules when components grow). Dark theme default.
- UI in English; Spanish place names kept (Isla Nube, Pico Nube).
- CI (lint, format, typecheck, tests, build) since Phase 0. GitHub Pages deploy moved to Phase 2
  (user's decision): every push to `main` runs the full gate, then publishes
  https://barrientosgers.github.io/isla-nube/. The public site runs RuleBrain only (no AI, no keys).
- `base: '/isla-nube/'` in `vite.config.ts` for GitHub Pages.
- This CLAUDE.md is public in the repo; it must never contain secrets.
- Saves (Phase 3): IndexedDB, keyed by seed, keeping the 5 most recently played islands; with
  no `?seed` the last-played island opens. Versioned save format, checked on load; a damaged
  save is moved to `backup:<seed>` and the island starts fresh. No new packages (MemoryStore in
  tests, real Chrome check for IndexedDB).
- Log compaction at save time: the last 7 island days in full, plus notable entries forever.
- Time away: 1 real hour = 1 island day, capped at 28 island days per return, simulated with
  RuleBrain, then a "While you were away" recap. Autosave each island day, on tab hide and on
  page close; catch up after a tab has been hidden for more than 1 minute.
- Owner and viewer modes (decided in Phase 3): the user is the only Creator and the only
  undercover villager. Two builds from one codebase, chosen by a build flag:
  - Owner mode runs locally (`npm run dev`): everything, including saves, god mode, the
    undercover villager and Ollama. A local "view as visitor" toggle shows the island as a
    stranger would see it.
  - Viewer mode is the public GitHub Pages site: it only plays published replays (watch, pause,
    scrub, speed, follow a villager). Owner features are left out of that build entirely. Hiding
    a button is not security on a static site, so the capability is not shipped.
  - Public replays never identify the player. "Export public replay" redacts before the file
    leaves the user's computer: god actions and whispers are removed or shown as plain events,
    and the undercover villager is written as an ordinary villager. Saves and full logs are
    never committed. Git history is permanent, so redaction is built and tested before the
    first public replay.
  - Villagers may still talk about "the Creator" in public replays; nobody learns who it is.
  - Until viewer mode exists, the live site still lets visitors run their own island in their
    own browser.
  - Viewer experience is a priority (relationship web, follow-a-villager camera, conversations
    feed, Nube Times, timeline scrubbing, a short first-visit intro).
- Dashboards (decided in Phase 4): every dashboard is a pure function of the world and its
  event log (`src/sim/*.ts`, tested in Node), with a thin React view on top. That is why
  replays and viewer mode can reuse them unchanged. Dashboards may only show counts that
  survive log compaction (trades, firsts, notable events are kept; everyday talk is trimmed
  after 7 days), so an old edition never shows a wrong number. The side panel uses tabs, and
  clicking a villager on the map opens the Villagers tab.
- Local AI (decided in Phase 5):
  - Model: `llama3.2:3b` through Ollama is the default; `llama3.2:1b` is the low-memory option.
    Measured on the owner's 8 GB Apple M2 Mac: about 2 s per answer once loaded (cold start
    8 to 18 s), 2.2 GB (3B) or 1.35 GB (1B) in memory. Local models are free and unlimited per
    Ollama's pricing page; its cloud models are never used.
  - AI villagers: Coco, Tavi and Mei. The other three stay on RuleBrain.
  - The AI is a coprocessor that never blocks the island. RuleBrain picks every routine hour.
    The model is asked only for conversations (what is said), a morning plan (a focus from a
    fixed menu that adds a bonus to RuleBrain's scores) and a nightly reflection (a short diary
    that becomes memory). Answers are applied at the start of the next hour; with no answer,
    RuleBrain carries on. The engine validates everything; a brain only proposes.
  - AI-written state (plans, memories, spoken lines) lives in the world and the log as plain
    JSON, applied through validating engine functions, so save, load and catch-up keep working.
    Model text is length-limited and shown as plain text only.
  - Runs with AI villagers are not reproducible from the seed alone (the model is not
    deterministic). Replays come from the saved log, not from rerunning.
  - Budget: at most 40 AI calls per island day, plus pause and step controls and a log of every
    call. Measured: this cap is never reached. The real limit is the model's speed, about 2.3 s
    per call, which at 1x leaves room for roughly 10 calls per island day.
  - Local AI is meant for 1x speed. At 2x and above answers arrive too late, and the Minds panel
    says so.
  - Scheduling (decided from measured runs): plans for the next day are asked from 16:00; spoken
    lines run before diaries; at most 2 spoken lines are asked per island day, one per speaker per
    3 hours, at chats, trades and performances; a line more than 12 hours late is dropped. The
    model is warmed up when Local AI is switched on (with the same context size as real calls, or
    Ollama reloads it) and unloaded when it is switched off.
  - Measured (seed 42, 1x, 6 island days, 8 GB M2): 51 calls, none failed or dropped, median
    2.2 s (1.8 to 3.3 s); 21 of 21 plans, 18 of 18 diaries and 12 of 12 spoken lines used.
  - For now the Local AI switch and OllamaBrain exist only in the local dev build
    (`import.meta.env.DEV`), so the live site can never call Ollama. The proper owner/viewer
    build flag comes later.
  - Ollama accepts requests from `http://localhost:5173` by default and refuses
    `https://barrientosgers.github.io` (checked with curl headers), so `OLLAMA_ORIGINS` is not
    needed for local development.
- Full cast and whispers (decided in Phase 6):
  - All six villagers use the local model. This replaces "three AI villagers" above.
  - With Local AI on, the island runs at 0.5x. Six plans and six diaries need at least 12 calls
    per island day and 1x has room for about 10. The estimate of about 20 at 0.5x is arithmetic,
    to be confirmed by a measured run. Rules mode keeps its speeds.
  - Whispers and storyteller events are owner-only (local build) and marked in the log as owner
    actions, including anything said because of a whisper, so replay export can remove them.
  - A villager decides whether to believe, keep or spread a whisper. A believed whisper may
    lower how they feel about another villager, by an amount the engine limits. This is the
    first way grudges can appear.
  - Whisper text is untrusted input: length-limited, shown as plain text only.

- The angel (decided in Phase 6, built in Phase 7): an owner-only watcher that reports when
  asked, and never speaks to villagers or changes the island.
  - A report covers the biggest news, anything unusual, and the best gossip, quoting real lines.
  - Code picks the facts from the log (reusing the news scoring); the local model only words
    them, because small models invent things.
  - Same model as the villagers, one call per report. Left out of the public build.
  - The report shows in the app with an "Email it to me" button that opens the owner's mail app,
    so there is no password, token or outside service. The address is never committed. Sending
    by itself could come later with the Node runner.

- God mode (decided at the start of Phase 7):
  - Miracles: rain (ends a drought), blessed harvest, calm a storm, and lightning (the cruel one:
    destroys some stock, never badly harms a villager). Signs and dreams build on whispers.
    Prophecies and commandments come from fixed lists, so the engine can check them.
  - Faith rises with miracles, true prophecies and answered prayers, and falls with silence,
    broken prophecies and cruelty. Luma starts doubtful.
  - Obedience setting: Devoted, Faithful or Free will. Free will is the default.
  - Shrine first, then a church: once enough villagers believe, they may build one with their
    own wood and stone, and believers gather there. Coco may become a priest. Nobody is made to
    attend.
  - Rules handle faith and obedience; the local model only words things. Prayers are written in
    the same call as the nightly diary, because the call budget is nearly used (measured: about
    17 calls per island day at 0.5x; estimated room about 20).
  - God powers are owner-only and marked as owner actions. Faith, prayers, the shrine and the
    church appear only on an island where the owner has acted.

- Undercover villager (decided at the start of Phase 8):
  - The owner picks a name and a look and washes ashore at the Old Shipwreck as an ordinary
    newcomer. Owner-only, local build.
  - The cast stays at six. One optional `visitor` slot exists only while the owner has joined.
  - The owner chooses actions (move, gather, fish, chop, mine, give, trade, eat, sleep) and the
    engine checks them like anyone else's. With no choice made, a simple rule keeps the newcomer
    fed and warm. The island can pause while the owner decides.
  - The owner types to villagers in the same place and the local model writes the reply; without
    Local AI the replies are fixed. Typed text is untrusted: length-limited, plain text only.
  - What villagers say about the Creator follows their faith and what has happened to them.
  - Suspicion is per villager and kept by rules. It rises when a miracle happens while they are
    with the newcomer, more if the newcomer just spoke of that need, and fades over quiet days.
    Luma notices fastest. At higher levels villagers wonder, then say so.
  - Suspicion never reveals anyone. Revealing is the owner's button, cannot be undone, and each
    villager reacts according to their faith.
  - No prompt tells the model the newcomer is the Creator before a reveal.
  - The newcomer has no secret goal, no faith and no new house: they sleep by the fire or take a
    free bed.
  - Public replays write the newcomer as an ordinary villager with a different name, and remove
    the reveal (Phase 10).
  - Replies to the owner go ahead of diaries in the model's queue. The extra calls are to be
    measured.

- Secret language and Translator (decided at the start of Phase 9):
  - Code makes the language, not the model: a small model cannot invent one and use it
    consistently. The meaning of what a villager says is turned into invented words. It works
    with and without Local AI, and on the public site. No extra model calls.
  - Each island's words come from its seed, with a random generator separate from the world's,
    so the island behaves exactly as it would without them.
  - A word is coined when something first matters (the first storm, the first festival, the
    Creator once the owner has acted). Words used often get shorter; the older forms are kept.
  - The Translator never sees the real dictionary. It guesses each word from what was happening
    when it was said, shows a confidence score and lists what it cannot decode.
  - "Island language" is a switch per island, off by default, open to visitors too. The
    Translator learns only while it is on.
  - The newcomer types in English and hears replies in island words.
  - Two villages with separate languages stay for later.

- Replays and viewer (decided at the start of Phase 10):
  - Replays are recorded from fresh islands with `npm run record` (rules, or `--ai` for the
    local model). The recorder has no way to act as the owner, and a replay holding any owner
    action is refused when written and when loaded.
  - Redacting the owner's played islands is postponed. This replaces "Export public replay
    redacts" above, for now: nothing the owner has acted on can be published. So public replays
    show no god mode, faith or newcomer.
  - A replay is the starting world, then one frame per island hour (what changed, new log lines,
    new thought bubbles), with the full log. Playback never reruns the engine, so later rule
    changes do not alter old replays.
  - Replays are recorded with the island language on; it does not change how the island runs.
  - Recordings go to `recordings/`, ignored by Git. The owner reads each one before it is
    committed.

## Progress

- Phases 0-4: done and merged. Live site deployed on every push to `main`. Phase 4 added the
  dashboards: shared news scoring, The Nube Times, History Book, conversations feed,
  relationship web, thought inspector and the tabbed side panel (all in `src/sim/` and `src/ui/`).
- Phase 5: done and merged (PR #5). Three AI villagers through Ollama in the local build.
- Phase 6: built on branch `phase-6-full-cast` (PR #6). All six villagers on the local model
  at 0.5x, whispers and storyteller events through an owner-only Creator tools panel, a daily AI
  limit, pause, and a call log. Save format 3.
  - Measured (seed 42, 0.5x, 6 island days, 4 whispers and 1 storm, 8 GB M2): 102 calls, none
    failed, dropped or refused; median 2.1 s (1.2 to 4.6 s); plans in place at midnight from day
    2; whispers decided within 1 to 3 island hours.
  - Whisper belief depends on the prompt. Measured with `llama3.2:3b` (30 calls each, two
    whisper texts, everyone strangers): 2 of 30 believed when told "you do not have to believe
    what you hear", 29 of 30 with one trusting line for all, 20 of 30 with a line per villager
    (Luma a skeptic). The model may still try to tell the villager a whisper names; the engine
    refuses.
- Phase 7: done and merged (PR #7). Miracles, prophecies, commandments with
  an obedience setting, faith, prayers, a shrine and church with Coco as priest, and the angel's
  reports with an email link, all in the owner-only Creator tools panel. Save format 4.
  - Faith grows half as fast from 70, and Luma never passes 60. A storm or drought prayer closes
    without penalty if the weather ends by itself.
  - Measured (seed 42, 0.5x, 6 island days, 8 GB M2): 95 villager calls, none failed, dropped or
    refused; median 2.3 s (1.4 to 5.0 s); 10 of 10 prayers got the villager's own words; the
    angel's greeting took 0.7 s. 2 prayers were answered and a shrine was built; no church yet.
  - Measured with rules only (four islands, 56 days, a miracle every 4 days): shrine on days 9
    to 11, church on days 21 to 34, and all 3 houses still built.
  - The angel's model is told only whether the days were quiet, eventful or troubled. Given the
    facts, it got them wrong (it called a storm over while it was still blowing).
- Phase 8: done and merged (PR #8). The owner joins as a newcomer who
  walks, works, eats, gives, trades and talks, villagers grow suspicious of miracles that happen
  around them, and the owner can reveal themselves. Save format 5.
  - The newcomer lives in `world.visitor`, outside the six-villager cast, so faith, goals,
    diaries and brains are unchanged. A test runs 72 hours with and without one and finds the
    villagers and the random generator identical.
  - Suspicion: +15 for a miracle seen beside the newcomer, +20 more if they had just spoken of
    that need, 1.5 times for Luma, −3 a day when nothing strange happens. Wondering from 30,
    suspecting (and saying so) from 60.
  - A reveal is heard by all six at once, with fixed lines chosen by their faith.
  - Measured (seed 42, 0.5x, 6 island days, `llama3.2:3b`, 8 GB M2, 23 messages to villagers):
    116 calls, none failed, 2 spoken lines refused as too late; median 2.7 s (1.5 to 5.6 s),
    replies 2.8 s (1.5 to 5.1 s); swap grew from 7.9 to 11.0 GB. After 4 miracles, 4 villagers
    were wondering and none suspected.
- Phase 9: done and merged (PR #9). Each island has its own words, villagers
  speak them with and without Local AI, a Translator learns them by listening, and a Words tab
  holds the switch and the dictionary. Save format 6.
  - About 50 meanings. A word wears shorter every 25 uses, down to 3 letters.
  - The Translator keeps running counts in `world.translator`, so trimmed log lines are not
    forgotten. A test deletes the dictionary and gets the same readings.
  - Measured with rules only (8 islands): 118 of 141 guesses right after 7 days (84%), 160 of
    185 after 28 days (86%).
  - Measured with Local AI (seed 42, 0.5x, 6 island days, 8 GB M2): 14 of 15 guesses right on
    27 words; 61 of the 76 lines came from rules, 15 from the model. 96 calls, median 3.1 s
    (up to 5.5 s); 16 diaries arrived too late, 3 spoken lines were too late and 2 calls were
    dropped from a full queue.
- Phase 10: done and merged (PR #10). All ten planned phases are finished. Step 1, the replay
  format and recorder, is in `src/replay/` and `scripts/record.ts`.
  - Measured (seed 42, rules): 7 island days are 252 KB (26 KB gzipped), 28 days 1,014 KB
    (104 KB), 112 days 3,940 KB (412 KB).
  - Measured with Local AI (seed 42, 2 island days, 8 GB M2): 33 model calls, all used; 93 KB
    (13 KB gzipped).
  - Step 2: the map and dashboards play a replay (`IslandView`, `ReplayPlayer`).
  - Step 3: `npm run dev` is the owner build, `npm run build` the public viewer. The build fails
    if a file outside the list in `scripts/viewer-only.ts`, or an owner action, is in the output.
    Published replays are listed in `public/replays/index.json` (none yet).
  - Step 4: gallery cards, links to a replay (`?replay=name`), a camera that follows one
    villager in a replay, and a first-visit introduction.
  - Step 5: the gallery holds seed 42 (7 days, Local AI), seed 12 and seed 3 (28 days, rules).
    Measured: 373 KB (57 KB gzipped), 1,058 KB (114 KB) and 1,011 KB (106 KB). The AI run made
    115 model calls, all used.
  - Step 6: `npm run experiments` runs four rules-only experiments over 100 seeds and writes
    `public/findings.html`. Measured: a forced 5-day summer drought left the average food need
    unchanged and raised hunger collapses from 29 to 61; lightning every 4 days left 6 of 100
    islands with all three houses; no villager ever ended a year disliking another.
  - Step 7: README with an animated demo (`docs/demo.png`, an animated PNG made from Chrome
    screenshots because no GIF tool is installed), diagram, safety design and findings.
  - Replay export of the owner's own islands is postponed, so the "Replay export must also..."
    gaps below only matter if it is built later.
- Known gaps:
  - With RuleBrain, relationships only rise. A believed whisper is the only thing that lowers
    liking (10 points), and in the measured run Tavi's liking for Bruno was not negative at the
    end. Lasting grudges and rivals barely appear yet. AI villagers' words do not change
    feelings.
  - Whispers change what villagers believe, feel and say, not what they do.
  - Villagers on RuleBrain have no words or memories; their chats are templated summaries.
  - The small model invents things (measured run: diaries named a "Leo", a "Luna" and an
    "Oldman") and gets facts wrong (called Gizmo a bird). It also repeats itself. Its words
    never change the world.
  - Replay export (Phase 10) must handle what owner marks do not cover: a lowered liking stays
    and can shape later, unmarked trades and talk. Words are marked for 3 days after a whisper.
  - Replay export must also decide what to do with faith, prayers, the shrine and the church:
    they exist only because the owner acted, so showing them shows that someone played god.
  - With regular miracles, faith still reaches about 100 for everyone but Luma after 8 weeks.
  - The "Build" commandment changes little (builders already build), mostly sending others for
    wood.
  - The owner can make their own prophecy come true, or calm a storm they started, and gain
    faith. Left in on purpose.
  - A prayer's words can drift from the need it was made for. The game goes by the need.
  - The newcomer's replies from the model invent things, and after a reveal it sometimes
    forgets who it is talking to (measured run: Bruno told the newcomer he was still waiting for
    an answer from the Creator).
  - Villagers have no feelings about the newcomer, and their diaries leave them out until a
    reveal.
  - Sailing away and arriving under a new name clears suspicion. A reveal is never forgotten.
  - Suspicion's numbers are a first guess, tried only in one scripted run and a hand check.
  - Replay export must also rename or remove the newcomer (`world.visitor`,
    `world.revelation` and their log entries), and allow for goods they gave or traded, which
    stay with villagers and are not marked.
  - Island lines have no grammar, and meanings the code does not recognise are dropped, so a
    model's sentence can shrink to one word.
  - The Translator solves most words within the first week, which leaves little mystery after.
  - At 0.5x the model has little room to spare: when calls took a median 3.1 s, 16 diaries
    were thrown away as too late. The language adds no calls, so memory pressure is the
    suspected cause, not proven.
  - Replay export must also decide about `world.translator` and the words for the Creator,
    prayer and miracles, which show that someone played god.
  - The log viewer covers model calls only and clears on reload. A viewer for every thought and
    action is not built.
  - On an 8 GB Mac, Local AI can slow badly when swap is nearly full (measured: calls up to
    43 s in one run; another run with swap nearly full stayed at 1.2 to 4.6 s).
  - UI components (autosave hook, dialogs, dashboards, the Minds and Creator tools panels) have
    no automated tests; they are checked by hand in Chrome. Adding a component-test library
    would be a package change to decide with the user.

## Architecture rules

- `src/engine/` is pure TypeScript: no `window`, `document`, `localStorage`, `fetch`, `process`
  or other browser/Node APIs. Enforced two ways:
  1. `tsconfig.engine.json` type-checks the engine with no DOM and no Node types.
  2. An oxlint override bans browser/Node globals and `Math.random`/`Date.now` inside
     `src/engine/`.
- All randomness in the engine comes from the seeded RNG, never `Math.random()` or `Date.now()`,
  so a seed always replays the same run.
- Brains propose actions; the engine validates and applies them. The engine never trusts a
  brain's claims about resources.

### Planned layout (folders are created in the phase that needs them)

```
src/
  engine/    world state, rules, RNG, actions, events   (Phase 1, pure TS)
  brains/    Brain interface, RuleBrain, OllamaBrain     (Phase 1 / 5)
  sim/       browser simulation controller, happenings   (Phase 2)
  render/    canvas renderer, layout and palette math    (Phase 2)
  ui/        React components                            (Phase 2+)
  storage/   save format, stores, IndexedDB              (Phase 3)
  replay/    replay format, recorder and playback        (Phase 10)
```
