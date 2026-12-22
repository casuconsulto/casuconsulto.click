/*
 * casuconsulto.click — core simulation.
 *
 * pure state transitions, no dom, no storage, no network. the ui
 * (assets/game.js) owns rendering and localstorage; tests import this
 * file in node. time is game-seconds accumulated by tick(); the caller
 * decides how real seconds map onto them, which is what makes absence
 * (offline progress) and tests the same code path.
 *
 * the design authority is SPEC.md. section references below point at it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CasuCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---- tuning -------------------------------------------------------
   * test timescale, not final pacing: oz has to be able to reach the
   * guestbook and prestige in one sitting to judge the shape. absence
   * still works because everything is rate-based.
   */
  var TUNING = {
    ozChapterAtVisits: 10,        // requests before oz shows up with hands
    ideaEverySec: 18,             // ideas arrive faster than attention allows
    attentionMax: 10,
    attentionRefillPerSec: 1 / 12,
    makeThingAttentionCost: 3,
    toyHealthDecayPerSec: 1 / 240, // a toy breaks in ~4 min unattended
    guestbookManifestAfterOzSec: 150, // site acts on its own schedule (§5)
    mediationDelaySec: 120,       // asking for help delays *noticing* (§5)
    botEverySec: 9,               // guestbook spam accrual once it exists
    genuineEverySec: 75,
    ambientLogEverySec: 24,       // the log keeps breathing after oz arrives
    tacitusChapterAfterDecisionSec: 40, // decision settles, then hands multiply (§3)
    jobEverySec: 20,              // tacitus completes one queued job per interval
    repairBelowHealth: 60,        // toys under this file repair jobs
    repairRestore: 55,            // health a completed repair gives back
    logCap: 200,
    pileCap: 60,
    ideaCap: 60,                  // thought piles up, then oldest thoughts fade
    entryCap: 1500                // guestbook strata kept; oldest bots compost
  };

  // idea and toy are one record: what oz makes is what the idea said.
  // (they were parallel lists once; the radio idea made a glitcher and
  // oz noticed, lovingly, at 03:36.)
  var IDEAS = [
    { title: 'a page that glitches its own screenshot', toy: 'glitcher' },
    { title: 'a player for songs that do not exist yet', toy: 'player' },
    { title: 'a word explorer with too many edges', toy: 'wordspace' },
    { title: 'a bouncer that remembers the room', toy: 'bouncer' },
    { title: 'a queue that wakes the agent', toy: 'wake queue' },
    { title: 'a hub of every subdomain, collapsing by default', toy: 'hub' },
    { title: 'a lyric video that types itself', toy: 'lyric typer' },
    { title: 'a guestbook, obviously', toy: 'guest box' }, // foreshadowing is load-bearing
    { title: 'a digest that reads the whole internet politely', toy: 'digest' },
    { title: 'a toy that destroys any website, lovingly', toy: 'destroyer' },
    { title: 'a notepad that is alive', toy: 'notepad' },
    { title: 'a radio made of other people\'s afternoons', toy: 'radio' }
  ];

  var PATHS_404 = [
    '/guestbook', '/about', '/songs', '/words', '/chat', '/radio',
    '/the-thing-you-mentioned', '/home', '/sign', '/who-are-you'
  ];

  var BOT_TEXTS = [
    'great site!! visit my page for free prizes',
    'nice homepage. i also have a homepage',
    'check out my webring, we have 400 members',
    'your site has been selected for an award',
    'buy followers cheap cheap cheap',
    'cool page. sign mine back?',
    'under construction forever, respect',
    'this guestbook is unmoderated and i am thriving'
  ];

  var GENUINE_TEXTS = [
    ['a stranger', 'found this from a webring. the blank page stayed with me.'],
    ['m.', 'you made a thing and it broke while i was looking at it. 10/10'],
    ['a crawler', 'indexing. nothing here yet. coming back later.'],
    ['someone from the orbit', 'is this the site that proposes its own pages now'],
    ['a night owl', 'it is 3am and this guestbook appeared by itself, right?']
  ];

  /* the entry that doesn't fit (§5, §10). its timestamp predates the
   * guestbook. nobody explains this. the glyph ◌ recurs in a few bot
   * entries, which is either camouflage or coincidence, and the game
   * is not telling. signature form is parked by oz; this is a specimen,
   * not a solution. */
  var ODD_ENTRY = {
    author: '—',
    text: '◌ you will want a place for people to sign. so i signed first.'
  };

  var MECHANIC_POOL = [
    'queue', 'glitch', 'naming', 'wake', 'chat', 'radio', 'digest',
    'destroy', 'notepad', 'guestbook'
  ];
  var WANT_POOL = [
    'to be signed', 'to be listened to', 'to remember visitors',
    'to break beautifully', 'to name its rooms', 'to wake others',
    'to host strangers', 'to propose installments'
  ];
  var PRIMITIVE_POOL = ['◌', '⌁', '∴', '∿', '⌖', '⊹', '⟡', '◍'];

  /* ---- rng: mulberry32, state lives in the save so a run is
   * reproducible and absence doesn't reroll history. */
  function rngNext(state) {
    state.rng = (state.rng + 0x6d2b79f5) >>> 0;
    var t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function pick(state, arr) { return arr[Math.floor(rngNext(state) * arr.length)]; }

  function newState(seed) {
    return {
      version: 1,
      seed: seed >>> 0,
      rng: seed >>> 0,
      t: 0,                       // game-seconds since this site woke blank
      phase: 'blank',             // blank -> oz -> (guestbook noticed)
      visits: { requests: 0, notFound: 0, stays: 0 },
      visitAcc: 0, ideaAcc: 0,
      log: [],                    // {t, text} newest last
      pile: [],                   // notifications {id,t,kind,text}
      nextId: 1,
      ideas: [],                  // {id,title,t}
      attention: TUNING.attentionMax,
      toys: [],                   // {id,name,health,visits,debt,t}
      ozChapterAt: null,
      help: null,                 // null | 'asked' | 'waited'
      tacitusAt: null,
      tacitusChapterAt: null,     // when the queue became the verb (§3)
      queue: [],                  // jobs {id,kind,toyId,label,t}
      queuePolicy: 'repair',      // repair | visitors | dig — direction (§3)
      jobAcc: 0,
      jobsDone: 0,
      strataSummarized: 0,
      symbolSeenAt: null,         // ◌ recurs when the chapter opens (§7)
      glyphLabel: null,           // player's own guess {text,t}; never verified
      glyphLabelHistory: [],      // prior labels, provenance kept
      guestbook: {
        manifestedAt: null, noticedAt: null, decision: null, decisionAt: null,
        entries: [], totalEntries: 0, nextEntryAt: null, oddPlanted: false
      },
      notepad: [],                // pinned entries {entryId,author,text,t}
      prestigeCount: 0,
      child: null,                // applied child design, see §9
      influence: 0,               // none on first prestige, by design
      stats: {
        made: 0, broken: 0, askedForHelp: false, excavated: 0,
        pinnedOdd: false, removedGuestbook: false, signedOwn: 0, ideasArrived: 0
      }
    };
  }

  function log(state, text) {
    state.log.push({ t: Math.floor(state.t), text: text });
    if (state.log.length > TUNING.logCap) state.log.splice(0, state.log.length - TUNING.logCap);
  }
  function notify(state, kind, text) {
    var entry = { id: state.nextId++, t: Math.floor(state.t), kind: kind, text: text };
    state.pile.push(entry);
    if (state.pile.length > TUNING.pileCap) state.pile.splice(0, state.pile.length - TUNING.pileCap);
    return entry.id;
  }

  function maintenanceDebt(state) {
    return state.toys.reduce(function (s, toy) { return s + toy.debt; }, 0);
  }

  /* ---- guestbook entries -------------------------------------------
   * entries accrue from manifestation, not from noticing. that gap is
   * the whole mechanic: the guestbook's state when found is the
   * player's attention history made visible (§5). asking for help
   * doesn't slow the site down, it slows the noticing down, so the
   * pile is older and spammier. strata: early bots are crude, later
   * bots have learned the glyph. archaeology rewards reading strata.
   */
  /* absence is never punished, but it is also not infinite storage:
   * a nine-day absence once returned 33,598 ideas and 67,152 guestbook
   * entries (cloud browser, dec 21). totals keep counting; the kept
   * strata are capped, oldest bots compost first, genuine/odd/pinned
   * entries are the last to go. */
  function pruneEntries(state) {
    var gb = state.guestbook;
    if (gb.entries.length <= TUNING.entryCap) return;
    var pinned = {};
    (state.notepad || []).forEach(function (p) { pinned[p.entryId] = true; });
    var excess = gb.entries.length - TUNING.entryCap;
    gb.entries = gb.entries.filter(function (e) {
      if (excess > 0 && e.kind === 'bot' && !pinned[e.id]) { excess--; return false; }
      return true;
    });
    if (excess > 0) {
      gb.entries = gb.entries.filter(function (e) {
        if (excess > 0 && e.kind !== 'odd' && !pinned[e.id]) { excess--; return false; }
        return true;
      });
    }
  }

  function accrueEntries(state, untilT) {
    var gb = state.guestbook;
    if (gb.manifestedAt === null || gb.decision === 'removed') return;
    if (gb.nextEntryAt === null) gb.nextEntryAt = gb.manifestedAt + 4;
    while (gb.nextEntryAt <= untilT) {
      var at = gb.nextEntryAt;
      var age = at - gb.manifestedAt;
      var genuine = rngNext(state) < TUNING.botEverySec / TUNING.genuineEverySec;
      if (genuine) {
        var g = pick(state, GENUINE_TEXTS);
        gb.entries.push({ id: state.nextId++, t: Math.floor(at), author: g[0], text: g[1], kind: 'genuine' });
      } else {
        var text = pick(state, BOT_TEXTS);
        if (age > 90 && rngNext(state) < 0.35) text = '◌ ' + text; // later stratum
        gb.entries.push({ id: state.nextId++, t: Math.floor(at), author: 'bot_' + Math.floor(rngNext(state) * 900 + 100), text: text, kind: 'bot' });
      }
      gb.totalEntries = (gb.totalEntries || 0) + 1;
      gb.nextEntryAt = at + TUNING.botEverySec * (0.5 + rngNext(state));
    }
    pruneEntries(state);
    if (!gb.oddPlanted && untilT >= gb.manifestedAt + 30) {
      gb.oddPlanted = true;
      gb.entries.push({
        id: state.nextId++, t: Math.floor(gb.manifestedAt - 86400),
        author: ODD_ENTRY.author, text: ODD_ENTRY.text, kind: 'odd'
      });
      gb.entries.sort(function (a, b) { return a.t - b.t; });
    }
  }

  function ambientLine(state) {
    var broken = state.toys.filter(function (t) { return t.health === 0; });
    var pool = [
      'someone loaded the page, stayed a moment, left no trace',
      '404 ' + pick(state, PATHS_404) + ' — still asking for pages that do not exist yet',
      'a crawler indexed what there is. it will be back',
      'requests keep arriving. the site keeps answering'
    ];
    if (state.toys.length) {
      var toy = pick(state, state.toys);
      pool.push('someone visited the ' + toy.name + ' (' + toy.visits + ' visits so far)');
      pool.push('the ' + toy.name + ' hums at health ' + Math.round(toy.health));
    }
    if (broken.length) {
      pool.push('someone visited the ' + broken[0].name + '. it is still broken. they stayed anyway');
    }
    if (state.guestbook.manifestedAt !== null && state.guestbook.noticedAt !== null) {
      pool.push('the guestbook has ' + state.guestbook.entries.length + ' entries and counting');
    }
    return pick(state, pool);
  }

  /* ---- the tacitus chapter: the queue is the verb (§3) ----------------
   * oz originates, tacitus maintains. jobs file themselves from real
   * state; tacitus works them idle, one per interval, tab open or not.
   * the player's scarce resource stops being attention and becomes
   * direction: the queue policy decides what "next" means. */
  var POLICIES = {
    repair:   ['repair', 'triage', 'dig', 'deploy'],
    visitors: ['deploy', 'triage', 'repair', 'dig'],
    dig:      ['dig', 'triage', 'repair', 'deploy']
  };

  function jobRank(state, job) {
    var order = POLICIES[state.queuePolicy] || POLICIES.repair;
    var i = order.indexOf(job.kind);
    return i < 0 ? order.length : i;
  }
  function sortedQueue(state) {
    return state.queue.slice().sort(function (a, b) {
      return jobRank(state, a) - jobRank(state, b) || a.t - b.t || a.id - b.id;
    });
  }
  function fileJob(state, kind, toy, label) {
    var toyId = toy ? toy.id : null;
    var exists = state.queue.some(function (j) { return j.kind === kind && j.toyId === toyId; });
    if (exists || state.queue.length >= 12) return;
    state.queue.push({ id: state.nextId++, kind: kind, toyId: toyId, label: label, t: Math.floor(state.t) });
  }
  function fileJobs(state) {
    if (state.phase !== 'tacitus') return;
    state.toys.forEach(function (toy) {
      if (toy.health < TUNING.repairBelowHealth) {
        fileJob(state, 'repair', toy, 'repair the ' + toy.name + ' (health ' + Math.round(toy.health) + ')');
      }
    });
    var gb = state.guestbook;
    if (gb.decision === 'kept' && gb.entries.length >= 5) {
      fileJob(state, 'triage', null, 'triage guestbook spam stratum ' + (state.strataSummarized + 1));
    }
    if (gb.decision === 'removed') {
      fileJob(state, 'dig', null, 'dig the logs where the guestbook was');
    }
    var healthy = state.toys.filter(function (t) { return t.health >= TUNING.repairBelowHealth; })
      .sort(function (a, b) { return (a.draw || 0) - (b.draw || 0) || b.visits - a.visits; })[0];
    if (healthy) fileJob(state, 'deploy', healthy, 'deploy + polish the ' + healthy.name);
    // refresh repair labels so health shown is current, not filing-time
    state.queue.forEach(function (j) {
      if (j.kind !== 'repair') return;
      var toy = state.toys.filter(function (t) { return t.id === j.toyId; })[0];
      if (toy) j.label = 'repair the ' + toy.name + ' (health ' + Math.round(toy.health) + ')';
    });
    // drop repair jobs whose toy recovered on its own (patched, etc.)
    state.queue = state.queue.filter(function (j) {
      if (j.kind !== 'repair') return true;
      var toy = state.toys.filter(function (t) { return t.id === j.toyId; })[0];
      return toy && toy.health < TUNING.repairBelowHealth + TUNING.repairRestore;
    });
  }

  function completeNextJob(state) {
    fileJobs(state);
    if (!state.queue.length) return null;
    var job = sortedQueue(state)[0];
    state.queue = state.queue.filter(function (j) { return j.id !== job.id; });
    state.jobsDone++;
    var toy = job.toyId !== null
      ? state.toys.filter(function (t) { return t.id === job.toyId; })[0] : null;
    if (job.kind === 'repair' && toy) {
      toy.health = Math.min(100, toy.health + TUNING.repairRestore);
      toy.debt = Math.max(0, toy.debt - 1);
      log(state, 'tacitus repaired the ' + toy.name + ' (health ' + Math.round(toy.health) +
        ', debt now ' + toy.debt + '). maintenance is a verb now.');
    } else if (job.kind === 'deploy' && toy) {
      toy.draw = (toy.draw || 0) + 1;
      log(state, 'tacitus deployed the ' + toy.name + ' properly. its draw is +' + toy.draw +
        '; visitors find it faster.');
    } else if (job.kind === 'triage') {
      state.strataSummarized++;
      var bots = state.guestbook.entries.filter(function (e) { return e.kind === 'bot'; }).length;
      log(state, 'tacitus summarized guestbook stratum ' + state.strataSummarized +
        ' (' + bots + ' bots and counting). the genuine entries remain.');
      var genuine = state.guestbook.entries.filter(function (e) { return e.kind === 'genuine'; });
      if (genuine.length && rngNext(state) < 0.6) {
        var g = pick(state, genuine);
        notify(state, 'visitor', 'surfaced from the spam: ' + g.author + ' — "' + g.text + '"');
      }
    } else if (job.kind === 'dig') {
      log(state, 'tacitus dug the logs where the guestbook was. ' +
        pick(state, ['a 404 for /sign, again.', '◌ in a margin. nobody wrote it there.',
          'the quiet has strata too.', 'an old deploy token, still warm.']));
      if (rngNext(state) < 0.4) {
        notify(state, 'lore', 'from the dig: someone asked for ' + pick(state, PATHS_404) +
          ' before it existed. desire predates the page.');
      }
    }
    fileJobs(state);
    return job;
  }

  function openTacitusChapter(state, events) {
    state.phase = 'tacitus';
    state.tacitusChapterAt = state.t;
    if (state.tacitusAt === null) state.tacitusAt = state.t;
    if (state.help === 'asked') {
      log(state, 'tacitus formalized the queue. he was already here; now the work has an order.');
      notify(state, 'chapter', 'tacitus chapter: the queue is the verb now. you set direction; he works.');
    } else {
      log(state, 'the site invited tacitus in. nobody asked him; the guestbook decision was invitation enough.');
      notify(state, 'chapter', 'tacitus chapter: the site summoned him. the queue is the verb now; you set direction.');
    }
    // first symbol bridge (§7): ◌ recurs, easy to forget, trace persists.
    state.symbolSeenAt = state.t;
    log(state, '◌ in the queue margins. tacitus did not put it there. or he did. he is not saying.');
    notify(state, 'symbol', '◌ again. the notepad is awake now, if you want to guess what it means.');
    fileJobs(state);
    events.push('tacitus chapter opened; the queue is the verb');
  }

  /* ---- the tick ------------------------------------------------------
   * advances the site dt game-seconds. returns event strings for the
   * return summary / ui toasts. absence is never punished: rates just
   * run, logs cap, nothing decays past broken.
   */
  function tick(state, dt) {
    var events = [];
    if (dt <= 0) return events;
    var target = state.t + dt;

    while (state.t < target) {
      var step = Math.min(1, target - state.t);
      state.t += step;

      // visits: the blank site's clear idle output (§4). deployed toys
      // draw more of them; tacitus's polish is visible in the counters.
      var totalDraw = state.toys.reduce(function (s, t) { return s + (t.draw || 0); }, 0);
      state.visitAcc += step * (0.4 + state.toys.length * 0.12 + totalDraw * 0.03);
      while (state.visitAcc >= 1) {
        state.visitAcc -= 1;
        state.visits.requests++;
        var r = rngNext(state);
        if (r < 0.3) {
          state.visits.notFound++;
          if (state.visits.notFound <= 3 || rngNext(state) < 0.1) {
            log(state, '404 ' + pick(state, PATHS_404) + ' — someone asked for a page that does not exist yet');
          }
        } else if (r < 0.45) {
          state.visits.stays++;
          if (state.visits.stays <= 2) log(state, 'someone stayed on the blank page for a while');
        }
        if (state.toys.length) {
          var weight = state.toys.reduce(function (s, t) { return s + 1 + (t.draw || 0); }, 0);
          var roll = rngNext(state) * weight, toy = state.toys[0];
          for (var ti = 0; ti < state.toys.length; ti++) {
            roll -= 1 + (state.toys[ti].draw || 0);
            if (roll <= 0) { toy = state.toys[ti]; break; }
          }
          toy.visits++;
        }
      }

      // oz chapter opens: hands arrive (§3)
      if (state.phase === 'blank' && state.visits.requests >= TUNING.ozChapterAtVisits) {
        state.phase = 'oz';
        state.ozChapterAt = state.t;
        log(state, 'oz arrived. he has hands and taste and a notification pile.');
        notify(state, 'chapter', 'oz is here. ideas will arrive in this pile, faster than attention allows.');
        events.push('oz chapter opened');
      }

      if (state.phase !== 'blank') {
        state.attention = Math.min(TUNING.attentionMax,
          state.attention + TUNING.attentionRefillPerSec * step);
        state.ideaAcc += step;
        while (state.ideaAcc >= TUNING.ideaEverySec) {
          state.ideaAcc -= TUNING.ideaEverySec;
          var ideaDef = pick(state, IDEAS);
          state.stats.ideasArrived = (state.stats.ideasArrived || 0) + 1;
          if (state.ideas.length >= TUNING.ideaCap) continue; // pile is full; thought fades
          var pileId = notify(state, 'idea', 'idea: ' + ideaDef.title);
          state.ideas.push({ id: state.nextId++, title: ideaDef.title, toy: ideaDef.toy, t: Math.floor(state.t), pileId: pileId });
        }
      }

      // toys slowly break; debt is the ledger tacitus inherits (§4)
      state.toys.forEach(function (toy) {
        if (toy.health > 0) {
          toy.health = Math.max(0, toy.health - TUNING.toyHealthDecayPerSec * step * 100);
          if (toy.health === 0) {
            state.stats.broken++;
            log(state, toy.name + ' broke in front of a visitor. maintenance debt: ' + maintenanceDebt(state));
            notify(state, 'break', toy.name + ' is broken. it still gets visits.');
          }
        }
      });

      // the site acts on its own schedule (§5)
      var gb = state.guestbook;
      if (state.ozChapterAt !== null && gb.manifestedAt === null &&
          state.t >= state.ozChapterAt + TUNING.guestbookManifestAfterOzSec) {
        gb.manifestedAt = state.t;
        if (state.help === 'asked') {
          // tacitus mediates: anomaly summarized away, noticing delayed
          notify(state, 'tacitus', 'tacitus: minor anomaly in the logs, handled. nothing to see.');
        } else {
          gb.noticedAt = state.t;
          if (state.help === null) state.help = 'waited';
          log(state, 'a guestbook appeared. nobody installed it.');
          notify(state, 'site', 'a guestbook manifested. authorized digital graffiti, pending owner opt-in.');
          events.push('the site manifested a guestbook');
        }
      }
      if (gb.manifestedAt !== null && gb.noticedAt === null &&
          state.t >= gb.manifestedAt + TUNING.mediationDelaySec) {
        gb.noticedAt = state.t;
        log(state, 'there is a guestbook. it has been here a while. tacitus had summarized it away.');
        notify(state, 'site', 'a guestbook manifested some time ago. it is not empty anymore.');
        events.push('guestbook noticed, late');
      }
      // ambient log: visitors keep arriving after oz does, and the log
      // should say so. one line per ambient interval, drawn from what
      // actually happened lately — not one line per request. (oz
      // noticed the silence at 03:44: counters climbing, log dead.)
      state.logAcc = (state.logAcc || 0) + step;
      if (state.logAcc >= TUNING.ambientLogEverySec) {
        state.logAcc = 0;
        log(state, ambientLine(state));
      }
      accrueEntries(state, state.t);

      // the tacitus chapter opens once the guestbook decision settles,
      // on either path (§3, §5). same mechanics; who summoned whom is
      // remembered in the copy, never priced.
      if (state.phase === 'oz' && gb.decision && gb.decisionAt !== null &&
          state.t >= gb.decisionAt + TUNING.tacitusChapterAfterDecisionSec) {
        openTacitusChapter(state, events);
      }
      // tacitus works the queue idle — tab open or absence, same path.
      if (state.phase === 'tacitus') {
        fileJobs(state);
        state.jobAcc = (state.jobAcc || 0) + step;
        while (state.jobAcc >= TUNING.jobEverySec) {
          state.jobAcc -= TUNING.jobEverySec;
          if (!completeNextJob(state)) { state.jobAcc = 0; break; }
        }
      }
    }
    return events;
  }

  /* ---- player actions ------------------------------------------------ */
  function makeThing(state) {
    if (state.phase === 'blank') return { ok: false, reason: 'no hands yet. the site is blank and idling.' };
    if (!state.ideas.length) return { ok: false, reason: 'no ideas in the pile right now.' };
    if (state.attention < TUNING.makeThingAttentionCost) {
      return { ok: false, reason: 'not enough attention. it refills slowly; that is the cap on bursts.' };
    }
    var idea = state.ideas.shift();
    // the pile is history, but a spent idea shouldn't read as waiting.
    state.pile.forEach(function (p) {
      if (p.id === idea.pileId) { p.kind = 'idea-made'; p.text = 'idea (made): ' + idea.title; }
    });
    state.attention -= TUNING.makeThingAttentionCost;
    var base = idea.toy || 'thing';
    var siblings = state.toys.filter(function (t) { return t.base === base; }).length;
    var name = siblings ? base + ' ' + (siblings + 1) : base;
    var toy = {
      id: state.nextId++, name: name, base: base, fromIdea: idea.title,
      health: 100, visits: 0, draw: 0, debt: 1 + Math.floor(rngNext(state) * 3),
      t: Math.floor(state.t)
    };
    state.toys.push(toy);
    state.stats.made++;
    log(state, 'oz made the ' + name + ' ("' + idea.title + '"). maintenance debt +' + toy.debt + '.');
    return { ok: true, toy: toy };
  }

  function askForHelp(state) {
    if (state.help === 'asked') return { ok: false, reason: 'tacitus is already here, mediating.' };
    if (state.phase === 'blank') return { ok: false, reason: 'nobody to ask yet. the site is blank.' };
    state.help = 'asked';
    state.tacitusAt = state.t;
    state.stats.askedForHelp = true;
    // help is real help: broken toys get patched, debt gets managed.
    // the cost is epistemic, not numeric (§5).
    state.toys.forEach(function (toy) { if (toy.health === 0) toy.health = 40; });
    log(state, 'oz asked for help. tacitus arrived and wrote a script to click.');
    notify(state, 'tacitus', 'tacitus: i have summarized the logs. everything is handled.');
    return { ok: true };
  }

  function decideGuestbook(state, keep) {
    var gb = state.guestbook;
    if (gb.noticedAt === null) return { ok: false, reason: 'no guestbook has been noticed.' };
    if (gb.decision) return { ok: false, reason: 'already decided: ' + gb.decision + '. the site remembers.' };
    gb.decision = keep ? 'kept' : 'removed';
    gb.decisionAt = state.t;
    if (keep) {
      log(state, 'owner opted in. the guestbook stays. consent to be written on.');
    } else {
      state.stats.removedGuestbook = true;
      log(state, 'the guestbook was removed. the site remembers that too.');
      notify(state, 'site', 'the guestbook is gone. something in the logs is quieter now.');
    }
    return { ok: true };
  }

  function signGuestbook(state, author, text) {
    var gb = state.guestbook;
    if (gb.decision !== 'kept') return { ok: false, reason: 'the guestbook is not kept, so nobody can sign it.' };
    if (!text || !text.trim()) return { ok: false, reason: 'an empty signature is just a stay.' };
    var entry = {
      id: state.nextId++, t: Math.floor(state.t),
      author: (author || 'oz').slice(0, 40), text: text.trim().slice(0, 280), kind: 'genuine'
    };
    gb.entries.push(entry);
    state.stats.signedOwn++;
    gb.totalEntries = (gb.totalEntries || 0) + 1;
    return { ok: true, entry: entry };
  }

  /* archaeology (§5): sort, search, pin. method, not click-through. */
  function searchEntries(state, query, order) {
    var q = (query || '').toLowerCase();
    var out = state.guestbook.entries.filter(function (e) {
      return !q || e.text.toLowerCase().indexOf(q) >= 0 || e.author.toLowerCase().indexOf(q) >= 0;
    });
    out.sort(function (a, b) { return order === 'desc' ? b.t - a.t : a.t - b.t; });
    return out;
  }

  function pinEntry(state, entryId) {
    var entry = null;
    state.guestbook.entries.forEach(function (e) { if (e.id === entryId) entry = e; });
    if (!entry) return { ok: false, reason: 'no such entry.' };
    if (state.notepad.some(function (p) { return p.entryId === entryId; })) {
      return { ok: false, reason: 'already pinned.' };
    }
    state.notepad.push({ entryId: entry.id, author: entry.author, text: entry.text, t: entry.t, pinnedAt: Math.floor(state.t) });
    state.stats.excavated++;
    if (entry.kind === 'odd') {
      state.stats.pinnedOdd = true;
      notify(state, 'lore', 'pinned: an entry older than the guestbook. ◌ — a specimen, not an answer.');
    }
    return { ok: true };
  }

  /* direction is the scarce resource now (§3): policy reorders what
   * tacitus takes next. switchable anytime; the queue re-sorts live. */
  function setQueuePolicy(state, policy) {
    if (!POLICIES[policy]) return { ok: false, reason: 'unknown policy: ' + policy };
    if (state.phase !== 'tacitus') return { ok: false, reason: 'no queue yet. tacitus has not formalized anything.' };
    state.queuePolicy = policy;
    log(state, 'direction set: ' + policy + ' first. tacitus re-sorted the queue without comment.');
    return { ok: true };
  }

  /* the living notepad (§7): your label for ◌ is your theory, stored
   * with provenance, never verified. the label does not dictate what
   * the thing does. it does what it does. relabeling is free. */
  function setGlyphLabel(state, text) {
    var clean = (text || '').trim().slice(0, 80);
    if (state.symbolSeenAt === null && state.phase !== 'tacitus') {
      return { ok: false, reason: 'nothing to label yet. the notepad is still just a notepad.' };
    }
    if (state.glyphLabel) state.glyphLabelHistory.push(state.glyphLabel);
    state.glyphLabel = clean ? { text: clean, t: Math.floor(state.t) } : null;
    return { ok: true, label: state.glyphLabel };
  }

  /* ---- persistence --------------------------------------------------- */
  function serialize(state) { return JSON.stringify(state); }
  function deserialize(json) {
    var s = JSON.parse(json);
    if (!s || s.version !== 1) throw new Error('unrecognized save version');
    // migrate pre-tacitus-chapter saves: defaults, nothing invented.
    // a decision made before decisionAt existed settles from load time,
    // so the chapter opens shortly after return, not retroactively.
    if (s.tacitusChapterAt === undefined) s.tacitusChapterAt = null;
    if (!Array.isArray(s.queue)) s.queue = [];
    if (!POLICIES[s.queuePolicy]) s.queuePolicy = 'repair';
    if (typeof s.jobAcc !== 'number') s.jobAcc = 0;
    if (typeof s.jobsDone !== 'number') s.jobsDone = 0;
    if (typeof s.strataSummarized !== 'number') s.strataSummarized = 0;
    if (s.symbolSeenAt === undefined) s.symbolSeenAt = null;
    if (s.glyphLabel === undefined) s.glyphLabel = null;
    if (!Array.isArray(s.glyphLabelHistory)) s.glyphLabelHistory = [];
    if (s.guestbook && s.guestbook.decision && s.guestbook.decisionAt == null) {
      s.guestbook.decisionAt = s.t;
    }
    (s.toys || []).forEach(function (toy) { if (typeof toy.draw !== 'number') toy.draw = 0; });
    // compost bloated pre-cap saves on load; totals survive as counts.
    if (Array.isArray(s.ideas) && s.ideas.length > TUNING.ideaCap) {
      s.stats.ideasArrived = Math.max(s.stats.ideasArrived || 0, s.ideas.length);
      s.ideas = s.ideas.slice(-TUNING.ideaCap);
    }
    if (s.guestbook && Array.isArray(s.guestbook.entries)) {
      s.guestbook.totalEntries = Math.max(s.guestbook.totalEntries || 0, s.guestbook.entries.length);
      pruneEntries(s);
    }
    return s;
  }

  /* offline progress + return summary (§2). summary is a diff of the
   * things a burst-checker actually wants: what changed, what is
   * waiting, one new thing if there is one. */
  function applyAbsence(state, awaySec) {
    var before = {
      requests: state.visits.requests, ideas: state.stats.ideasArrived || 0,
      entries: state.guestbook.totalEntries || 0, broken: state.stats.broken,
      noticed: state.guestbook.noticedAt !== null, jobsDone: state.jobsDone || 0
    };
    var events = tick(state, Math.min(awaySec, 7 * 24 * 3600));
    var lines = [];
    if (awaySec >= 60) lines.push('while you were gone (' + Math.round(awaySec / 60) + ' min):');
    var dReq = state.visits.requests - before.requests;
    if (dReq) lines.push(dReq + ' requests, ' + state.visits.notFound + ' of them 404s so far');
    var dIdeas = (state.stats.ideasArrived || 0) - before.ideas;
    if (dIdeas > 0) lines.push(dIdeas + ' ideas arrived' +
      (state.ideas.length >= TUNING.ideaCap ? ' (the pile holds the latest ' + TUNING.ideaCap + ')' : ' in the pile'));
    var dEntries = (state.guestbook.totalEntries || 0) - before.entries;
    if (dEntries > 0) lines.push(dEntries + ' new guestbook entries (mostly bots, probably)');
    if (state.stats.broken > before.broken) lines.push('something broke in front of a visitor');
    var dJobs = (state.jobsDone || 0) - before.jobsDone;
    if (dJobs > 0) lines.push('tacitus finished ' + dJobs + ' queued job' + (dJobs === 1 ? '' : 's') +
      ' while you were gone (' + state.queuePolicy + ' first)');
    events.forEach(function (e) { lines.push(e); });
    return lines;
  }

  /* ---- prestige: the save-file ai interface (§9) ----------------------
   * narrow on purpose: run summary out, constrained child-design
   * program (json) in, validated locally. bidipoqo is the first
   * backend; the deterministic generator is the fallback so prestige
   * never hard-blocks on the wake system. ai proposes, grammar disposes.
   */
  function runSummary(state) {
    return {
      game: 'casuconsulto.click',
      prestigeCount: state.prestigeCount,
      secondsLived: Math.floor(state.t),
      visits: state.visits,
      toysMade: state.stats.made,
      toysBroken: state.stats.broken,
      maintenanceDebt: maintenanceDebt(state),
      help: state.help,
      guestbook: {
        decision: state.guestbook.decision,
        entries: state.guestbook.entries.length,
        noticedLate: state.guestbook.noticedAt !== null &&
          state.guestbook.manifestedAt !== null &&
          state.guestbook.noticedAt - state.guestbook.manifestedAt > 60
      },
      excavated: state.stats.excavated,
      pinnedOdd: state.stats.pinnedOdd,
      tacitus: {
        policy: state.queuePolicy, jobsDone: state.jobsDone || 0,
        glyphLabel: !!state.glyphLabel
      },
      ideasWaiting: state.ideas.length,
      notepadPins: state.notepad.length
    };
  }

  var DESIGN_BUDGET = 6; // wants + primitives + grammar layer, total

  function validateDesign(design, state) {
    var errors = [];
    if (!design || typeof design !== 'object') return { ok: false, errors: ['design is not an object'] };
    if (design.version !== 1) errors.push('version must be 1');
    if (typeof design.childName !== 'string' || !design.childName.trim() || design.childName.length > 60) {
      errors.push('childName must be a short string');
    }
    if (!Array.isArray(design.wants) || design.wants.length < 1 || design.wants.length > 3) {
      errors.push('wants must be 1-3 entries');
    } else {
      design.wants.forEach(function (w) {
        if (WANT_POOL.indexOf(w) < 0) errors.push('unknown want: ' + JSON.stringify(w));
      });
    }
    if (MECHANIC_POOL.indexOf(design.mechanicAdded) < 0) errors.push('mechanicAdded not in pool');
    if (MECHANIC_POOL.indexOf(design.mechanicRefused) < 0) errors.push('mechanicRefused not in pool');
    if (design.mechanicAdded && design.mechanicAdded === design.mechanicRefused) {
      errors.push('a child cannot add and refuse the same mechanic');
    }
    if (!Number.isInteger(design.lexiconRotation) || design.lexiconRotation < 0 || design.lexiconRotation > 999) {
      errors.push('lexiconRotation must be an integer 0-999');
    }
    if (!Number.isInteger(design.grammarLayer) || design.grammarLayer < 0 || design.grammarLayer > 3) {
      errors.push('grammarLayer must be an integer 0-3');
    }
    if (!Array.isArray(design.newPrimitives) || design.newPrimitives.length > 3) {
      errors.push('newPrimitives must be an array of at most 3');
    } else {
      design.newPrimitives.forEach(function (p) {
        if (PRIMITIVE_POOL.indexOf(p) < 0) errors.push('unknown primitive: ' + JSON.stringify(p));
      });
    }
    var cost = (design.wants ? design.wants.length : 0) +
      (design.newPrimitives ? design.newPrimitives.length : 0) +
      (design.grammarLayer || 0);
    if (cost > DESIGN_BUDGET) errors.push('over budget: cost ' + cost + ' > ' + DESIGN_BUDGET);
    // first prestige is surrender: no influence, no negotiation (§9)
    if (state && state.prestigeCount === 0 && design.influenceAward) {
      errors.push('no influence on the first prestige');
    }
    if (design.influenceAward !== undefined &&
        (!Number.isInteger(design.influenceAward) || design.influenceAward < 1)) {
      errors.push('influenceAward, if present, is an integer >= 1 (the lineage cannot make you voiceless)');
    }
    if (typeof design.rationale !== 'string' || design.rationale.length > 500) {
      errors.push('rationale must be a string under 500 chars: every aspect legible as something the child is');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  /* deterministic fallback: same run summary, same child. designed
   * against the player's habits in miniature — removed the guestbook?
   * the child wants to be signed. never excavated? it refuses the
   * notepad. legible, not arbitrary. */
  function deterministicDesign(state) {
    var s = runSummary(state);
    var h = 2166136261;
    var str = JSON.stringify(s);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    var fake = { rng: h >>> 0 };
    var wants = [];
    if (s.guestbook.decision === 'removed') wants.push('to be signed');
    if (s.pinnedOdd) wants.push('to remember visitors');
    if (s.help === 'asked') wants.push('to wake others');
    while (wants.length < 2) {
      var w = pick(fake, WANT_POOL);
      if (wants.indexOf(w) < 0) wants.push(w);
    }
    var added = pick(fake, MECHANIC_POOL);
    var refused = s.excavated === 0 ? 'notepad' : pick(fake, MECHANIC_POOL);
    if (refused === added) refused = MECHANIC_POOL[(MECHANIC_POOL.indexOf(added) + 1) % MECHANIC_POOL.length];
    return {
      version: 1,
      childName: 'casuconsulto.click, again but different',
      wants: wants.slice(0, 3),
      mechanicAdded: added,
      mechanicRefused: refused,
      lexiconRotation: Math.floor(rngNext(fake) * 1000),
      grammarLayer: Math.min(3, state.prestigeCount),
      newPrimitives: [pick(fake, PRIMITIVE_POOL)],
      rationale: 'deterministic fallback child, shaped by the run: help=' + s.help +
        ', guestbook=' + s.guestbook.decision + ', excavated=' + s.excavated + '.'
    };
  }

  /* the exact bidipoqo job text. web submit caps text at 2000 chars,
   * so the summary travels compact and the schema travels inline.
   * origin is declared at submit time, not in the text. */
  function bidipoqoJobText(state) {
    var summary = JSON.stringify(runSummary(state));
    var text = [
      'you are the save-file ai for the incremental game casuconsulto.click.',
      'a run is prestiging: the site proposes itself, and a child site forks.',
      'design the child, against the player\'s habits, legibly. reply with ONLY',
      'a json object, no prose around it, matching exactly:',
      '{"version":1,"childName":string,"wants":[1-3 of ' + JSON.stringify(WANT_POOL) + '],',
      '"mechanicAdded":one of ' + JSON.stringify(MECHANIC_POOL) + ',',
      '"mechanicRefused":a different one of the same pool,',
      '"lexiconRotation":integer 0-999,"grammarLayer":integer 0-3,',
      '"newPrimitives":[0-3 of ' + JSON.stringify(PRIMITIVE_POOL) + '],',
      '"rationale":string under 500 chars}',
      'budget: wants + newPrimitives + grammarLayer <= ' + DESIGN_BUDGET + '.',
      state.prestigeCount === 0
        ? 'this is the first prestige: surrender. no influenceAward field.'
        : 'you may include "influenceAward": integer >= 1.',
      'run summary: ' + summary
    ].join('\n');
    return text;
  }

  /* fork the child: fresh blank site, method carries, dictionary
   * doesn't. lexicon rotation is a placeholder until the dsl slice;
   * what carries now is the notepad (method), the prestige count, and
   * who summoned whom. */
  function applyPrestige(state, design) {
    var check = validateDesign(design, state);
    if (!check.ok) return { ok: false, errors: check.errors };
    var child = newState((state.seed ^ (design.lexiconRotation * 2654435761)) >>> 0);
    child.prestigeCount = state.prestigeCount + 1;
    child.child = design;
    child.notepad = state.notepad.slice(); // method carries over (§9)
    child.glyphLabel = state.glyphLabel || null; // your theory carries too,
    child.glyphLabelHistory = (state.glyphLabelHistory || []).slice(); // unverified as ever
    if (child.glyphLabel) child.symbolSeenAt = 0; // the child inherits the question
    child.influence = design.influenceAward || 0;
    log(child, 'a child site woke blank and idle. it wants: ' + design.wants.join(', ') + '.');
    log(child, 'it refuses the ' + design.mechanicRefused + '. it will learn the ' + design.mechanicAdded + '.');
    notify(child, 'chapter', 'prestige ' + child.prestigeCount + ': ' + design.childName);
    return { ok: true, state: child };
  }

  return {
    TUNING: TUNING, IDEAS: IDEAS,
    MECHANIC_POOL: MECHANIC_POOL, WANT_POOL: WANT_POOL, PRIMITIVE_POOL: PRIMITIVE_POOL,
    newState: newState, tick: tick,
    makeThing: makeThing, askForHelp: askForHelp,
    decideGuestbook: decideGuestbook, signGuestbook: signGuestbook,
    searchEntries: searchEntries, pinEntry: pinEntry,
    POLICIES: POLICIES, sortedQueue: sortedQueue,
    setQueuePolicy: setQueuePolicy, setGlyphLabel: setGlyphLabel,
    maintenanceDebt: maintenanceDebt,
    serialize: serialize, deserialize: deserialize, applyAbsence: applyAbsence,
    runSummary: runSummary, validateDesign: validateDesign,
    deterministicDesign: deterministicDesign, bidipoqoJobText: bidipoqoJobText,
    applyPrestige: applyPrestige
  };
});
