# prestige ai — the save-file ai contract

casuconsulto.click, spec §9. first version is mostly for oz; the
prestige ai is implemented with bidipoqo for testing, and a more
portable system comes later once oz is happy with the shape. that is
why the interface is narrow: backends swap, the game doesn't rewrite.

## the interface

```
run summary (json, out)  ->  [ save-file ai ]  ->  child-design program (json, in)
                                                        |
                                              local validator (core.js)
                                                        |
                                              child site forks, or rejection
                                              with reasons, shown to the player
```

the ai never writes code and never invents mechanics from nothing. it
writes a small program in a constrained vocabulary. ai proposes,
grammar disposes.

### run summary (out)

`core.runSummary(state)`: prestige count, seconds lived, visits,
toys made/broken, maintenance debt, help (`asked`/`waited`/null),
guestbook decision + entry count + noticed-late flag, excavation
count, pinned-odd flag, ideas waiting, notepad pins. enough for the
ai to design against the player's habits; not a save file dump.

### child-design program (in)

```json
{
  "version": 1,
  "childName": "casuconsulto.click, again but different",
  "wants": ["to be signed", "to remember visitors"],
  "mechanicAdded": "queue",
  "mechanicRefused": "chat",
  "lexiconRotation": 343,
  "grammarLayer": 0,
  "newPrimitives": ["◌"],
  "rationale": "it watched the parent remove the guestbook. it wants signatures."
}
```

validator rules (`core.validateDesign`, all rejections carry reasons):

- `wants`: 1–3, from the want pool.
- `mechanicAdded` / `mechanicRefused`: from the mechanic pool, and
  different. removal is personality: a child that refuses an organ.
- `lexiconRotation`: integer 0–999. placeholder until the dsl slice;
  the method carries over, the dictionary doesn't.
- `grammarLayer`: integer 0–3.
- `newPrimitives`: 0–3 glyphs from the primitive pool.
- budget: `wants + newPrimitives + grammarLayer <= 6`.
- `rationale`: string under 500 chars. every aspect must be legible
  as something the child is; arbitrariness is the failure mode.
- influence: **none on the first prestige** (surrender). afterwards
  `influenceAward` may appear, integer >= 1 — the lineage can judge
  you, it cannot make you voiceless (oz, spec §9).

### what forking applies

fresh blank site; prestige count +1; child design attached (wants
shown in the counters line, refused/added mechanics logged);
notepad pins carry (method), numbers don't; influence set from the
design or 0. mechanic added/refused are declarative in this slice —
they become real verbs as installments land.

## backends

### 1. bidipoqo via own server route (the la.playa pattern)

exactly how la.playa remix does it: the browser never talks to
bidipoqo and never holds a token.

```
browser --POST /api/prestige-design--> own server route (oz-session gated)
        {origin, runSummary, jobText}        |
                                             | validate oz session server-side
                                             | machine-submit to bidipoqo with
                                             | token from server env,
                                             | origin "incremental-game"
                                             v
                                       bidipoqo worker (save-file ai)
                                             |
        <-- {ok:true, design:{...}} -------- route polls /status, extracts
                                             the json program from the answer
```

client side is already implemented against this contract
(`assets/game.js`): posts `{origin: "incremental-game", runSummary,
jobText}` to same-origin `/api/prestige-design`, expects
`{ok: true, design: {...}}`, validates locally, forks or shows the
rejection. on a static host the route 404s and the ui says so
plainly; nothing else breaks.

**to add at deploy time** (parent-side, with the preview/prod
surface): the `/api/prestige-design` route itself —

1. gate on the oz session, same as la.playa's remix route.
2. machine-submit `jobText` to bidipoqo
   (`POST /api/bidipoqo/submit-machine`, bearer from server env,
   `origin: "incremental-game"`). job text is built by
   `core.bidipoqoJobText(state)` and fits the 2000-char web cap, so
   it also fits machine submit.
3. poll `/api/bidipoqo/status?id=…` until `chain_state` is `done`,
   extract the first json object from the answer, return it as
   `{ok: true, design}`. validation is the client's job; the route
   is transport, not grammar.
4. add the game's origins (prod + preview) to the bidipoqo cors
   allowlist if any browser surface ever calls bidipoqo directly —
   with the same-origin route it shouldn't need to, but the standing
   rule (dec 11) says wire it up as part of wiring it up.

no secrets in the browser, ever. the machine bearer stays in server
env. there is no passcode path in the client and there must not be
one.

### 2. export / import (works today, static)

"copy bidipoqo job text" puts the exact job text on the clipboard:
the save-file ai role, the schema with pools inline, the budget, the
first-prestige surrender rule, and the compact run summary. submit
it to bidipoqo by any route (web ui, connector) with origin
`incremental-game`, then paste the returned json into "import design
json". the importer extracts the first json object from the paste,
so prose around it is tolerated; the validator is not.

### 3. deterministic local child (fallback and default)

`core.deterministicDesign(state)`: same run summary, same child.
habit-shaped in miniature — removed the guestbook, the child wants
to be signed; pinned the odd entry, it wants to remember visitors;
asked for help, it wants to wake others; never excavated, it refuses
the notepad. prestige never hard-blocks on the wake system.

## portable later

when oz is happy with the shape, the portable backend is another
implementation of the same contract: summary out, program in,
validator unchanged. candidates then: a hosted model call from the
same server route, or a fully local generator with more grammar.
the validator and the pools are the portable part; bidipoqo is the
test rig.
