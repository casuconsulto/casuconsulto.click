/*
 * casuconsulto.click — ui shell. owns dom + localstorage + the one
 * network attempt (prestige via own /api route). all game rules live
 * in core.js; if a rule seems to live here, it is a bug.
 */
(function () {
  'use strict';
  var core = window.CasuCore;
  var SAVE_KEY = 'casuconsulto.click.save.v1';
  var SEEN_KEY = 'casuconsulto.click.lastSeen.v1';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(t) {
    if (t < 0) return Math.round(-t / 3600) + 'h before the guestbook';
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  var state, returnLines = [];
  try {
    var saved = localStorage.getItem(SAVE_KEY);
    if (saved) {
      state = core.deserialize(saved);
      var lastSeen = parseInt(localStorage.getItem(SEEN_KEY) || '0', 10);
      var away = lastSeen ? (Date.now() - lastSeen) / 1000 : 0;
      if (away > 30) returnLines = core.applyAbsence(state, away);
    }
  } catch (e) { state = null; }
  if (!state) {
    state = core.newState((Date.now() % 2147483647) >>> 0);
  }

  var forgetting = false; // once set, nothing may resurrect the save
  function save() {
    if (forgetting) return;
    try {
      localStorage.setItem(SAVE_KEY, core.serialize(state));
      localStorage.setItem(SEEN_KEY, String(Date.now()));
    } catch (e) { /* private mode etc: the site forgets, sadly */ }
  }

  var gbOrder = 'asc';

  function render() {
    var gb = state.guestbook;
    $('status-line').textContent =
      state.phase === 'blank' ? 'a blank site, idling. nobody has hands yet.' :
      state.phase === 'tacitus' ? 'tacitus works the queue. direction is yours; hands are his.' :
      gb.noticedAt !== null && !gb.decision ? 'something manifested. it wants a decision.' :
      state.help === 'asked' ? 'tacitus is here, mediating. logs are summarized.' :
      'oz is making things. the site is watching.';
    $('counters').textContent =
      'requests ' + state.visits.requests + ' · 404s ' + state.visits.notFound +
      ' · stays ' + state.visits.stays + ' · debt ' + core.maintenanceDebt(state) +
      (state.prestigeCount ? ' · prestige ' + state.prestigeCount : '') +
      (state.child ? ' · child wants: ' + state.child.wants.join(', ') : '');

    if (returnLines.length) {
      $('return-summary').hidden = false;
      $('return-summary').innerHTML = returnLines.map(function (l) {
        return '<div>' + esc(l) + '</div>';
      }).join('');
    }

    $('oz-panel').hidden = state.phase === 'blank';
    if (state.phase !== 'blank') {
      $('attention-fill').style.width =
        Math.round(state.attention / core.TUNING.attentionMax * 100) + '%';
      $('attention-num').textContent = state.attention.toFixed(1);
      $('ideas-line').textContent = state.ideas.length
        ? 'ideas in the pile: ' + state.ideas.length + ' — next: "' + state.ideas[0].title + '"'
        : 'no ideas right now. they arrive like thoughts.';
      $('make-thing').disabled = !state.ideas.length ||
        state.attention < core.TUNING.makeThingAttentionCost;
      $('ask-help').hidden = state.help === 'asked' || state.phase === 'tacitus';
      $('toys').innerHTML = state.toys.map(function (toy) {
        var broken = toy.health <= 0;
        return '<li class="' + (broken ? 'toy-broken' : '') + '">' + esc(toy.name) +
          ' — health ' + Math.ceil(toy.health) + ', visits ' + toy.visits +
          ', debt ' + toy.debt + (toy.draw ? ', draw +' + toy.draw : '') +
          (broken ? ' — broken, still visited' : '') + '</li>';
      }).join('');
    }

    $('guestbook-panel').hidden = gb.noticedAt === null;
    if (gb.noticedAt !== null) {
      var age = Math.round(gb.noticedAt - gb.manifestedAt);
      $('guestbook-intro').textContent = gb.decision === 'removed'
        ? 'removed. the site remembers. the entries below are what it kept anyway.'
        : 'a guestbook manifested ' + age + 's before anyone noticed. ' +
          gb.entries.length + ' entries. authorized digital graffiti, pending owner opt-in.';
      $('guestbook-decision').hidden = !!gb.decision;
      $('archaeology').hidden = false;
      var q = $('gb-search').value;
      var entries = core.searchEntries(state, q, gbOrder).slice(-80);
      $('gb-entries').innerHTML = entries.map(function (e) {
        var pinned = state.notepad.some(function (p) { return p.entryId === e.id; });
        return '<li class="entry-' + e.kind + '"><span class="entry-meta">' +
          fmtTime(e.t) + ' · ' + esc(e.author) + '</span><br>' + esc(e.text) +
          '<button type="button" class="pin" data-pin="' + e.id + '"' +
          (pinned ? ' disabled' : '') + '>' + (pinned ? 'pinned' : 'pin') + '</button></li>';
      }).join('') || '<li>nothing matches. the pile is deep; try another stratum.</li>';
      $('gb-sign').hidden = gb.decision !== 'kept';
    }

    /* tacitus chapter: queue + direction. job kinds are text, policy
     * state is text — nothing here is carried by color alone. */
    $('tacitus-panel').hidden = state.phase !== 'tacitus';
    if (state.phase === 'tacitus') {
      $('tacitus-intro').textContent = state.help === 'asked'
        ? 'he was already mediating. now the work has an order, and the order is yours to set.'
        : 'the site invited him in. he brought a queue. the order is yours to set.';
      var buttons = $('policy-row').querySelectorAll('button[data-policy]');
      for (var bi = 0; bi < buttons.length; bi++) {
        var active = buttons[bi].getAttribute('data-policy') === state.queuePolicy;
        buttons[bi].setAttribute('aria-pressed', active ? 'true' : 'false');
        buttons[bi].textContent = buttons[bi].getAttribute('data-policy') + ' first' +
          (active ? ' ● active' : ' ○');
      }
      var ordered = core.sortedQueue(state);
      $('queue-line').textContent = 'jobs done: ' + state.jobsDone +
        ' · in queue: ' + ordered.length +
        ' · tacitus takes the next one about every ' + core.TUNING.jobEverySec + 's, here or away.';
      $('queue').innerHTML = ordered.map(function (j, i) {
        return '<li>' + (i === 0 ? '▶ next — ' : '') + '[' + esc(j.kind) + '] ' + esc(j.label) + '</li>';
      }).join('') || '<li>the queue is empty. tacitus is idling, which for him is a kind of working.</li>';
    }

    /* living notepad: pins, plus your unverified label for ◌ once the
     * symbol has recurred. the game confirms nothing. */
    var labelAwake = state.phase === 'tacitus' || state.symbolSeenAt !== null || !!state.glyphLabel;
    $('notepad-panel').hidden = !state.notepad.length && !labelAwake;
    $('notepad').innerHTML = state.notepad.map(function (p) {
      return '<li><span class="entry-meta">' + esc(p.author) + '</span> ' + esc(p.text) + '</li>';
    }).join('') || (labelAwake ? '<li>nothing pinned yet. the notepad is awake anyway.</li>' : '');
    $('glyph-label-wrap').hidden = !labelAwake;
    if (labelAwake) {
      $('glyph-label-line').textContent = state.glyphLabel
        ? 'your label for ◌: "' + state.glyphLabel.text + '" (written at ' +
          fmtTime(state.glyphLabel.t) + '; unverified — the label does not dictate what it does)'
        : '◌ keeps showing up. write what you think it means. nothing will confirm it.';
      if (document.activeElement !== $('glyph-label-input')) {
        $('glyph-label-input').value = state.glyphLabel ? state.glyphLabel.text : '';
      }
    }

    $('pile').innerHTML = state.pile.slice(-12).reverse().map(function (p) {
      return '<li><span class="entry-meta">' + fmtTime(p.t) + '</span> ' + esc(p.text) + '</li>';
    }).join('') || '<li>the pile is empty. thought has not started piling yet.</li>';

    $('log').innerHTML = state.log.slice(-15).reverse().map(function (l) {
      return '<li><span class="entry-meta">' + fmtTime(l.t) + '</span> ' + esc(l.text) + '</li>';
    }).join('') || '<li>uptime. requests. a blank page, being visited.</li>';
  }

  function act(result, msgEl) {
    $(msgEl).textContent = result.ok ? '' : result.reason;
    save(); render();
  }

  $('make-thing').addEventListener('click', function () { act(core.makeThing(state), 'action-msg'); });
  $('ask-help').addEventListener('click', function () { act(core.askForHelp(state), 'action-msg'); });
  $('gb-keep').addEventListener('click', function () { act(core.decideGuestbook(state, true), 'action-msg'); });
  $('gb-remove').addEventListener('click', function () { act(core.decideGuestbook(state, false), 'action-msg'); });
  $('gb-search').addEventListener('input', render);
  $('gb-sort').addEventListener('click', function () {
    gbOrder = gbOrder === 'asc' ? 'desc' : 'asc';
    $('gb-sort').textContent = gbOrder === 'asc' ? 'oldest first' : 'newest first';
    render();
  });
  $('gb-entries').addEventListener('click', function (ev) {
    var id = ev.target.getAttribute && ev.target.getAttribute('data-pin');
    if (id) act(core.pinEntry(state, parseInt(id, 10)), 'action-msg');
  });
  $('policy-row').addEventListener('click', function (ev) {
    var policy = ev.target.getAttribute && ev.target.getAttribute('data-policy');
    if (policy) act(core.setQueuePolicy(state, policy), 'action-msg');
  });
  $('glyph-label-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    act(core.setGlyphLabel(state, $('glyph-label-input').value), 'action-msg');
  });
  $('gb-sign').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var r = core.signGuestbook(state, $('gb-author').value, $('gb-text').value);
    if (r.ok) $('gb-text').value = '';
    act(r, 'action-msg');
  });
  var resetArmed = false, resetTimer = null;
  $('reset').addEventListener('click', function () {
    // in-page two-step confirm: native confirm() is auto-dismissed in
    // some browsers/webviews, which made forgetting silently do nothing.
    if (!resetArmed) {
      resetArmed = true;
      $('reset').textContent = 'really forget? the save is the site. tap again.';
      resetTimer = setTimeout(function () {
        resetArmed = false;
        $('reset').textContent = 'forget this site (reset save)';
      }, 4000);
      return;
    }
    clearTimeout(resetTimer);
    // the 1s tick + visibilitychange save would resurrect the save
    // between removal and reload (oz caught this on his phone).
    forgetting = true;
    clearInterval(ticker);
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SEEN_KEY);
    window.location.reload();
  });

  /* ---- prestige visibility -------------------------------------------
   * the harness is for testing, not for the experience (oz, dec 12).
   * hidden by default; poking the forgettable corner cursor toggles
   * it, and ?test=1 reveals it directly. */
  if (/[?&]test=1\b/.test(window.location.search)) $('prestige-panel').hidden = false;
  $('corner').addEventListener('click', function () {
    $('prestige-panel').hidden = !$('prestige-panel').hidden;
  });

  /* ---- prestige -----------------------------------------------------
   * three backends, one contract (docs/prestige-ai.md):
   *  1. own same-origin /api/prestige-design route (la.playa pattern:
   *     browser -> own route, oz-session gated -> machine-submit to
   *     bidipoqo with server-env token, origin incremental-game).
   *     the route lands at deploy time; on a static host this 404s
   *     and we say so plainly. no secrets in the browser, ever.
   *  2. export/import: copy the exact job text, paste the design back.
   *  3. deterministic local child. prestige never hard-blocks.
   */
  function forkWith(design, sourceLabel) {
    var r = core.applyPrestige(state, design);
    if (!r.ok) {
      $('prestige-msg').textContent = 'validator rejected the design: ' + r.errors.join('; ');
      return;
    }
    state = r.state;
    returnLines = [];
    $('prestige-msg').textContent = 'forked via ' + sourceLabel + '. a child site woke blank. it wants: ' +
      design.wants.join(', ') + '. it refuses the ' + design.mechanicRefused + '.';
    save(); render();
  }

  $('prestige-local').addEventListener('click', function () {
    forkWith(core.deterministicDesign(state), 'deterministic fallback');
  });

  $('prestige-bidipoqo').addEventListener('click', function () {
    $('prestige-msg').textContent = 'asking the save-file ai via /api/prestige-design…';
    fetch('/api/prestige-design', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        origin: 'incremental-game',
        runSummary: core.runSummary(state),
        jobText: core.bidipoqoJobText(state)
      })
    }).then(function (res) {
      if (!res.ok) throw new Error('route answered ' + res.status);
      return res.json();
    }).then(function (data) {
      if (data && data.design) { forkWith(data.design, 'bidipoqo'); return; }
      throw new Error('route answered without a design');
    }).catch(function (err) {
      $('prestige-msg').textContent =
        'bidipoqo route unavailable (' + err.message + '). on a static host that is expected: ' +
        'the /api/prestige-design route lands at deploy time (docs/prestige-ai.md). ' +
        'export/import and the deterministic child still work.';
    });
  });

  $('job-export').addEventListener('click', function () {
    var text = core.bidipoqoJobText(state);
    function done() { $('prestige-msg').textContent = 'job text copied (' + text.length + ' chars). submit it to bidipoqo with origin incremental-game, then import the json it returns.'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt('copy the job text:', text); });
    } else window.prompt('copy the job text:', text);
  });

  $('design-import-toggle').addEventListener('click', function () {
    $('design-import').hidden = !$('design-import').hidden;
  });
  $('design-apply').addEventListener('click', function () {
    var raw = $('design-json').value;
    var match = raw.match(/\{[\s\S]*\}/);
    if (!match) { $('prestige-msg').textContent = 'no json object found in that paste.'; return; }
    try { forkWith(JSON.parse(match[0]), 'imported design'); }
    catch (e) { $('prestige-msg').textContent = 'json did not parse: ' + e.message; }
  });

  /* one real second = one game second while the tab is open. absence
   * is handled on load by applyAbsence, same rates, no punishment. */
  var ticker = setInterval(function () { core.tick(state, 1); save(); render(); }, 1000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
  render();
})();
