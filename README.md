# casuconsulto.click

an incremental game about building casuconsulto.click itself, carried on
story, in which the site wakes up. the domain name is the title because
the domain name fits the concept. (oz, 2026-12-12)

design authority: [SPEC.md](SPEC.md). prestige ai contract:
[docs/prestige-ai.md](docs/prestige-ai.md).

## play it

no build step, no dependencies. serve the folder and open it:

```
python3 -m http.server 8000
# then http://localhost:8000
```

(opening `index.html` as a file also works; localstorage save included.)

## what's in the first slice

- a blank site, pure idle: requests, 404s, stays accumulating in the
  log. no clicking interface. a blinking cursor in the corner that
  does nothing, from the first second.
- the oz chapter: ideas arrive in the notification pile faster than
  attention allows. "make a thing" spends an idea and attention,
  produces a toy and maintenance debt. toys get visits and break.
- the hinge: "ask for help" brings tacitus, who patches things and
  summarizes the logs — and delays when you notice the site waking
  up. waiting lets the site act first.
- the guestbook: manifested by the site, not installed by anyone.
  keep it (owner opt-in to authorized digital graffiti) or remove it;
  the site remembers either way. entries accrue from manifestation,
  not from noticing, so a late-noticed guestbook is older and
  spammier. one entry predates the guestbook. nobody explains this.
- archaeology: search entries (try `◌`), sort by time, pin to the
  notepad. ignoring the spam is valid.
- persistence in localstorage, offline progress, return summary.
  absence is never punished.
- prestige test harness: fork a child site designed by the save-file
  ai — deterministic local child, bidipoqo via own `/api` route
  (lands at deploy), or export/import the design json by hand.
  first prestige is surrender: no influence.

not yet, by design: the dsl, the alphabet, the time loop. later
installments. that's the point.

## tests

```
node tests/core.test.js
```

18 tests, no deps: idle accumulation, idea/attention economy,
make-a-thing debt, ask-vs-wait guestbook timing and spam strata,
archaeology search/pin, persistence round-trip, absence summary,
prestige validator accept/reject, deterministic fallback, bidipoqo
job-text cap, child fork carry-over.

## layout

- `index.html` + `assets/style.css` — mobile-first shell, lowercase,
  system fonts only, no external anything.
- `assets/core.js` — the whole simulation as pure state transitions.
  importable from node; the ui owns dom/storage/network.
- `assets/game.js` — rendering, localstorage, prestige backends.
- `tests/` — the suite above. it lives in the repo, per standing rule.
- `docs/prestige-ai.md` — save-file ai contract and the deploy-time
  server route.

pacing is on a test timescale so oz can reach the guestbook and
prestige in one sitting and judge the shape. final pacing is an open
question, along with the forgettable element's identity (cursor is a
placeholder), the signature's form (parked), and friction/traction.
