# Isla Nube

An AI society on a floating island.

Six AI villagers wake up on a floating island with no memories, no rules and no shared
language. They choose their own tasks, talk to each other, form friendships and rivalries,
and build an economy, laws and a culture. You can watch, play god, or join them undercover.

**Live:** https://barrientosgers.github.io/isla-nube/ (runs in your browser, free, no AI calls)

**Status:** in development. Phases 0-9 are done: the world engine, the island on screen, saves
and "While you were away", the dashboards, villagers that talk, plan and keep diaries through a
local AI model, whispers, god mode, living undercover as a newcomer, and a secret island language
with a Translator that learns it by listening. Turn the language on in the Words tab. The AI, god
mode and the newcomer are for the owner's local build only. A full README with a demo, the cast,
architecture and findings is coming.

## Free by design

- AI "thinking" runs locally with [Ollama](https://ollama.com) and small open models.
- The public site runs on simple rules, never calls an AI API and contains no keys. Saved
  replays of AI runs are planned.
- Hosting on GitHub Pages and CI on GitHub Actions, both free for public repos.

## Development

```bash
npm install
npm run dev        # start the dev server
npm test           # run tests
npm run lint       # lint
npm run typecheck  # type-check (app, engine, config)
npm run build      # production build
npm run sim -- --seed 42 --days 28   # run an island year in the terminal (no browser)
```

## License

[MIT](LICENSE)
