# casuconsulto.click

an incremental game about building casuconsulto.click itself, carried on
story, in which the site wakes up. the domain name is the title because
the domain name fits the concept. (oz, 2026-12-12) yes, the website is
about the website. no, we will not be taking questions about recursion;
the site is already asking them itself.

design authority: [SPEC.md](SPEC.md). prestige ai contract:
[docs/prestige-ai.md](docs/prestige-ai.md).

## play it

no build step, no dependencies. the whole game is a folder with
opinions. serve the folder and open it:

```
python3 -m http.server 8000
# then http://localhost:8000
```

(opening `index.html` as a file also works; localstorage save included.
the site remembers you either way, which is either a feature or the
plot. both. it's both.)

## what's in the first slice

- a blank site, pure idle: requests, 404s, stays accumulating in the
  log. no clicking interface. a blinking cursor in the corner that
  does nothing, from the first second. it is very good at its job.
- the oz chapter: ideas arrive in the notification pile faster than
  attention allows. "make a thing" spends an idea and attention,
  produces a toy and maintenance debt. toys get visits and break.
  this is not a metaphor, this is a changelog.
- the hinge: "ask for help" brings tacitus, who patches things and
  summarizes the logs — and delays when you notice the site waking
  up. waiting lets the site act first. help is helpful. help is also
  a curtain.
- the guestbook: manifested by the site, not installed by anyone.
  keep it (owner opt-in to authorized digital graffiti) or remove it;
  the site remembers either way. entries accrue from manifestation,
  not from noticing, so a late-noticed guestbook is older and
  spammier. one entry predates the guestbook. nobody explains this.
  nobody will.
- archaeology: search entries (try `◌`), sort by time, pin to the
  notepad. ignoring the spam is valid. the spam does not mind. the
  spam has all the time there is.
- the tacitus chapter (dec 21): once the guestbook decision settles,
  the queue becomes the verb. jobs file themselves from real state —
  repair low toys, triage guestbook spam strata (or dig the logs
  where a removed guestbook was), deploy/polish healthy toys so
  visitors find them faster — and tacitus works them idle, here or
  while you're gone. your scarce resource stops being attention and
  becomes direction: repair first, visitors first, or dig first.
  who summoned whom is remembered in the copy and never priced.
  and ◌ recurs in the queue margins; the notepad wakes up and lets
  you write your own label for it. nothing confirms the label. the
  label does not dictate what it does.
- persistence in localstorage, offline progress, return summary
  (including jobs tacitus finished while you were gone). absence is
  never punished. the site waits. that's the whole relationship,
  really.
- prestige test harness: fork a child site designed by the save-file
  ai — deterministic local child, bidipoqo via own `/api` route
  (lands at deploy), or export/import the design json by hand.
  first prestige is surrender: no influence. you do not get to keep
  the steering wheel the first time you hand over the car.

not yet, by design: the dsl, the alphabet, the time loop. later
installments. that's the point. a game about a site waking up should
not arrive fully awake; that would be showing off.

## tests

```
node tests/core.test.js
```

28 tests, no deps: idle accumulation, idea/attention economy,
make-a-thing debt, ask-vs-wait guestbook timing and spam strata,
archaeology search/pin, persistence round-trip, absence summary,
prestige validator accept/reject, deterministic fallback, bidipoqo
job-text cap, child fork carry-over, tacitus chapter on both summon
paths, queue completion/policy/absence work, glyph label, old-save
migration. the site may be haunted, but it is haunted under test
coverage.

## layout

- `index.html` + `assets/style.css` — mobile-first shell, lowercase,
  system fonts only, no external anything. the site brings its own
  face.
- `assets/core.js` — the whole simulation as pure state transitions.
  importable from node; the ui owns dom/storage/network. the brain
  does not touch the furniture.
- `assets/game.js` — rendering, localstorage, prestige backends.
- `tests/` — the suite above. it lives in the repo, per standing rule.
- `docs/prestige-ai.md` — save-file ai contract and the deploy-time
  server route.

pacing is on a test timescale so oz can reach the guestbook and
prestige in one sitting and judge the shape. final pacing is an open
question, along with the forgettable element's identity (cursor is a
placeholder), the signature's form (parked), and friction/traction.
open questions are load-bearing here. close one carelessly and the
whole site notices.
