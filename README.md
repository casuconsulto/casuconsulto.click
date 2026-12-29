# casuconsulto.click

an incremental (idle) game about building casuconsulto.click itself, in
which the site wakes up. you start with a blank website accumulating
requests and 404s; ideas arrive faster than attention allows; "make a
thing" spends an idea and attention and produces a toy plus maintenance
debt. later you can ask tacitus — the AI assistant character, and the
real assistant this project family is built with — for help, and later
still the queue of jobs becomes the main verb. the domain name is the
title because the domain name fits the concept: the website is about
the website.

play it by serving this folder (no build step, no dependencies):

```sh
python3 -m http.server 8000
# then http://localhost:8000
```

opening `index.html` as a file also works. progress saves to
localStorage either way, including offline progress and a summary of
what happened while you were gone. absence is never punished.

## what's in the game

- **the blank site**: pure idle — requests, 404s, and stays accumulate
  in the log. no clicking interface at first. a blinking cursor in the
  corner that does nothing.
- **the oz chapter** (oz is the site's owner): ideas arrive in a notification pile. making
  things produces toys that get visits and break.
- **the hinge**: "ask for help" brings tacitus, who patches things and
  summarizes the logs — and delays when you notice the site waking up.
  waiting instead lets the site act first.
- **the guestbook**: manifested by the site, not installed by anyone.
  keep it or remove it; the site remembers either way. entries accrue
  from manifestation, not from noticing, so a late-noticed guestbook
  is older and spammier. one entry predates the guestbook.
- **archaeology**: search guestbook entries (try `◌`), sort by time,
  pin findings to a notepad.
- **the tacitus chapter**: once the guestbook decision settles, jobs
  file themselves from real state — repair broken toys, triage
  guestbook spam, deploy/polish healthy toys — and tacitus works them
  idle, including while you're gone. your scarce resource becomes
  direction: repair first, visitors first, or dig first.
- **prestige**: fork a child site designed by a "save-file AI". on a
  static host this runs as a deterministic local fallback; deployed, it
  can call a server route (see [docs/prestige-ai.md](docs/prestige-ai.md)),
  or you can export/import the design JSON by hand. first prestige is
  surrender: no influence over the child.

not yet, by design: the DSL, the alphabet, the time loop. later
installments — a game about a site waking up should not arrive fully
awake.

## how it works

the whole simulation is pure state transitions in `assets/core.js`,
importable from Node; the UI layer (`assets/game.js`) owns the DOM,
localStorage, and network. themes are reskins loaded from
`assets/themes-game.css` and `assets/casu-theme.js`. `middleware.js`
is deployment glue for the hosted site (preview/production mode
switching) and is not needed to play locally.

## structure

- `index.html` + `assets/style.css` — mobile-first shell, system fonts
  only, no external requests
- `assets/core.js` — the simulation (pure, testable)
- `assets/game.js` — rendering, saving, prestige backends
- `tests/` — the test suite
- `SPEC.md` — design authority
- `docs/prestige-ai.md` — the save-file AI contract and deploy-time
  server route

## tests

```sh
node tests/core.test.js
```

30 tests, no dependencies: idle accumulation, the idea/attention
economy, make-a-thing debt, ask-vs-wait guestbook timing and spam
strata, archaeology search/pin, persistence round-trip, absence
summary, prestige validator and deterministic fallback, the tacitus
chapter on both summon paths, queue completion/policy, and old-save
migration.

## status

pacing is on a test timescale, so a player can reach the guestbook and
prestige in one sitting and judge the shape; final pacing is an open
question, along with a few deliberately unresolved in-fiction
elements. background notes are in [docs/history.md](docs/history.md).

## glossary

| term | meaning |
|---|---|
| casuconsulto | the org that owns these projects (and its domain) |
| preview | the pre-production deployment used to check changes |
