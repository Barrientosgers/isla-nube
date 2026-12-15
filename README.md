# Isla Nube

[![CI](https://github.com/Barrientosgers/isla-nube/actions/workflows/ci.yml/badge.svg)](https://github.com/Barrientosgers/isla-nube/actions/workflows/ci.yml)

**An AI society on a floating island.** Six villagers wake up with no memories, no rules and no
shared language. They choose their own tasks, trade, build, talk, and invent words. A small AI
model that runs on a laptop gives them voices, and a simulation engine keeps everything honest.

**Watch it live: https://barrientosgers.github.io/isla-nube/** (saved replays, free, no AI calls)

![Replay of Isla Nube: speech bubbles over the island, then the camera follows Coco](docs/demo.png)

_A replay at 5× speed, then the camera follows Coco. The villagers' words in this run were written
by a local model, `llama3.2:3b`._

## The cast

| Villager         | Role                  | Secret goal                               |
| ---------------- | --------------------- | ----------------------------------------- |
| Bruno the badger | Builder               | Build the first real house                |
| Luma the owl     | Explorer, skeptic     | Reach the glowing summit of Pico Nube     |
| Tavi the raccoon | Trader                | Become the richest on the island          |
| Mei the rabbit   | Farmer                | Make sure no one goes hungry              |
| Coco the parrot  | Musician, storyteller | Create a festival everyone celebrates     |
| Gizmo the beaver | Tinkerer              | Invent something that changes island life |

They live between a forest, a river, berry fields, a quarry, a shipwreck, a village and a mountain
with something glowing at the top. There is a day and night cycle, four seasons with a harsh
winter, and random storms, droughts and strangers.

## What you can do

- **Visitors** (the public site) watch recorded islands: scrub the timeline, change speed, follow
  one villager with the camera, click anyone to read their needs, thoughts and secret goal, and
  open the island's newspaper, relationship web, history book and conversations.
- **The owner** (a local build) runs a live island and can whisper to villagers, start events,
  perform miracles, give prophecies, join as an ordinary newcomer and later reveal themselves. The
  villagers decide for themselves whether to believe. See the [safety design](#safety-and-oversight).
- **Island language** is a switch on any island. The villagers speak invented words, and a
  Translator learns them by listening, with a confidence score for each word.

## How the AI works

```mermaid
flowchart LR
    Rules["RuleBrain<br/>every routine hour"] -->|actions| Engine
    Model["Local model via Ollama<br/>talk, plans, diaries"] -->|proposals| Check{"Engine<br/>validates"}
    Check --> Engine["World engine<br/>pure TypeScript, seeded"]
    Engine -->|world and log| Views["Map and dashboards"]
    Engine -->|one frame per hour| Recorder --> File["Replay file"]
    File --> Player["Replay player"] --> Views
```

- **Rules decide what villagers do each hour.** The model is a coprocessor that never blocks the
  island: it writes what is said aloud, a morning plan (a focus chosen from a fixed menu) and a
  nightly diary. Its answers are applied at the start of the next hour, and with no answer the
  rules carry on.
- **The engine is the source of truth.** A brain only proposes. The engine checks every action, so
  nothing the model writes can create resources or change the world.
- **Memory** is the diary: a short reflection each night, kept as part of what the villager
  remembers.
- **Language is made by code, not by the model.** A small model cannot invent a language and use it
  consistently, so the words come from the island's seed and the model's sentences are turned into
  them.
- **Without Ollama** everything still works: the app detects it and uses the rules.

## Free by design

- No paid API, service or hosting. Thinking runs locally with [Ollama](https://ollama.com) and
  `llama3.2:3b` (or `1b`), which Ollama's pricing page lists as free and unlimited locally.
- The public site is static files on GitHub Pages. It never calls an AI service and contains no
  keys. CI runs on GitHub Actions, free for public repositories.

## Safety and oversight

- **Bounded model.** A cap of 40 calls per island day, pause and step controls, and a log of every
  call. Model text is length-limited and shown as plain text only.
- **Untrusted input.** Whispers, typed messages, saves and replay files are checked before the
  engine sees them.
- **Owner features are not shipped to the public.** Hiding a button is not security on a static
  site, so `npm run build` fails if any file outside an allowlist, or any function the owner acts
  through, is in the public bundle ([`scripts/viewer-only.ts`](scripts/viewer-only.ts)).
- **Replays cannot hold the owner's actions.** Recordings are made from fresh islands by a command
  that cannot whisper, perform miracles or join, and a replay containing any such trace is refused
  when it is written and when it is loaded.
- **Everything is a log.** The dashboards, newspaper and replays are pure functions of the world
  and its event log.

## What we measured

Full details, with the command to reproduce them, are on the
[findings page](https://barrientosgers.github.io/isla-nube/findings.html). Highlights from
100 seeds each, rules only:

- A forced five-day summer drought left the average food need unchanged but raised collapses from
  hunger from 29 to 61.
- A Creator who sends lightning every fourth day left only 6 of 100 islands with all three houses.
- The Translator's guesses were right 84% of the time after a week and 87% after a year, checked
  against a dictionary it never sees.
- Nobody ever came to dislike anybody. That is a gap in the simulation, not a feature.

With the local model, on an 8 GB MacBook Air with an Apple M2:

- One sentence in a prompt decided whether a villager believed a whisper: 2 of 30 tries with one
  wording, 29 of 30 with another.
- A seven-day run made 115 model calls and all were used. In earlier measured runs a call took a
  median of 2.1 to 3.1 seconds.
- The model invents people ("Salty Pete") and gets facts wrong, which is why code picks the facts
  and the model only words them.

## Architecture

```text
src/
  engine/       world, rules, seeded RNG, actions, events, language   (pure TypeScript)
  brains/       RuleBrain, the Ollama client, prompts, coprocessor
  sim/          live controller and the data behind each dashboard
  render/       canvas drawing and the camera
  replay/       replay format, recorder, player, gallery
  storage/      versioned saves in IndexedDB
  ui/           React components
  experiments/  the experiments behind the findings page
scripts/        sim, record, experiments, and the public-build check
```

- The engine has no browser or Node APIs. A second TypeScript config and a lint rule enforce it,
  and all randomness comes from a seeded generator, so a seed always replays the same island.
- The world is plain JSON, which is what makes saves, catch-up after time away, and replays simple.
- One codebase, two builds: `npm run dev` is the owner's, `npm run build` is the public viewer.

## Run it

You need Node 26.

```bash
npm install
npm run dev                                  # your own island, with saves and owner tools
npm test                                     # 539 tests
npm run build                                # the public viewer, with the allowlist check
npm run sim -- --seed 42 --days 28           # an island year in the terminal
npm run record -- --seed 42 --days 7         # record a replay (add --ai for the local model)
npm run experiments                          # rerun the experiments, rewrite the findings page
```

For local AI, install Ollama, run `ollama pull llama3.2:3b`, and switch on Local AI in the owner
build. It runs at half speed so the model can keep up.

## Roadmap

- Replays of islands the owner played, with the owner's actions redacted
- Lasting grudges and rivalries; today friendships only grow
- A Node runner so an island can live on an old computer or Raspberry Pi
- Two villages with separate languages that meet
- An optional cloud model, off by default and never required

## License

[MIT](LICENSE)
