/* casuconsulto.click core tests — node, no deps. run: node tests/core.test.js
 * a failing test here is a spec claim being broken; fix the core or
 * argue with the spec, never quietly weaken the test. */
'use strict';
const assert = require('assert');
const core = require('../assets/core.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok - ' + name); }
  catch (e) { failed++; console.log('FAIL - ' + name + '\n  ' + e.message); }
}
function fresh() { return core.newState(343); }
function toOz(s) { core.tick(s, 120); assert.strictEqual(s.phase, 'oz'); return s; }
function toGuestbookNoticed(s) {
  toOz(s);
  while (s.guestbook.noticedAt === null && s.t < 1000) core.tick(s, 1);
  assert.ok(s.guestbook.noticedAt !== null, 'guestbook noticed');
  return s;
}

test('blank site idles: visits accumulate, no clicking interface', () => {
  const s = fresh();
  core.tick(s, 20);
  assert.ok(s.visits.requests > 0, 'requests accumulate');
  assert.strictEqual(core.makeThing(s).ok, false, 'no hands in blank phase');
});

test('oz chapter opens and ideas arrive in the pile', () => {
  const s = toOz(fresh());
  assert.ok(s.ozChapterAt !== null);
  core.tick(s, core.TUNING.ideaEverySec * 3);
  assert.ok(s.ideas.length >= 2, 'ideas arrive');
  assert.ok(s.pile.some(p => p.kind === 'idea'), 'ideas land in notification pile');
});

test('attention caps bursts and refills slowly', () => {
  const s = toOz(fresh());
  core.tick(s, 200);
  s.attention = core.TUNING.attentionMax;
  let made = 0;
  while (core.makeThing(s).ok) made++;
  assert.ok(made >= 1 && made <= 3, 'burst capped by attention, made ' + made);
  const before = s.attention;
  core.tick(s, 60);
  assert.ok(s.attention > before, 'attention refills');
});

test('make a thing spends idea+attention, produces toy + debt', () => {
  const s = toOz(fresh());
  core.tick(s, 60);
  const ideasBefore = s.ideas.length, attBefore = s.attention;
  const r = core.makeThing(s);
  assert.ok(r.ok);
  assert.strictEqual(s.ideas.length, ideasBefore - 1);
  assert.strictEqual(s.attention, attBefore - core.TUNING.makeThingAttentionCost);
  assert.ok(r.toy.debt >= 1);
  assert.strictEqual(core.maintenanceDebt(s), r.toy.debt);
  assert.ok(s.pile.some(p => p.kind === 'idea-made'), 'spent idea marked made in the pile');
  const def = core.IDEAS.find(d => d.title === r.toy.fromIdea);
  assert.ok(def && r.toy.name.startsWith(def.toy), 'toy correlates with its idea');
});

test('toys get visits and slowly break', () => {
  const s = toOz(fresh());
  core.tick(s, 60);
  const toy = core.makeThing(s).toy;
  core.tick(s, 600);
  assert.ok(toy.visits > 0, 'toy gets visits');
  assert.strictEqual(toy.health, 0, 'toy breaks unattended');
  assert.ok(s.stats.broken >= 1);
});

test('log keeps breathing after oz arrives', () => {
  const s = toOz(fresh());
  core.tick(s, 60);
  core.makeThing(s);
  const before = s.log.length;
  core.tick(s, 180);
  assert.ok(s.log.length > before + 3, 'ambient visitor lines keep landing');
});

test('waiting: site manifests guestbook, noticed immediately, near-empty', () => {
  const s = toGuestbookNoticed(fresh());
  assert.strictEqual(s.help, 'waited');
  assert.strictEqual(s.guestbook.noticedAt, s.guestbook.manifestedAt);
  const bots = s.guestbook.entries.filter(e => e.kind === 'bot').length;
  assert.ok(bots <= 2, 'near-empty when noticed at once, bots=' + bots);
});

test('asking first: tacitus mediates, noticing delayed, guestbook spammier', () => {
  const asked = toOz(fresh());
  assert.ok(core.askForHelp(asked).ok);
  core.tick(asked, core.TUNING.guestbookManifestAfterOzSec + core.TUNING.mediationDelaySec + 10);
  assert.ok(asked.guestbook.noticedAt > asked.guestbook.manifestedAt, 'noticing delayed');
  const waited = toGuestbookNoticed(fresh());
  const askedBots = asked.guestbook.entries.filter(e => e.kind === 'bot').length;
  const waitedBots = waited.guestbook.entries.filter(e => e.kind === 'bot').length;
  assert.ok(askedBots > waitedBots + 3, `asked=${askedBots} waited=${waitedBots}`);
});

test('guestbook keep/remove is retroactive opt-in, remembered', () => {
  const s = toGuestbookNoticed(fresh());
  assert.ok(core.decideGuestbook(s, false).ok);
  assert.strictEqual(s.stats.removedGuestbook, true);
  assert.strictEqual(core.decideGuestbook(s, true).ok, false, 'decision sticks');
  const s2 = toGuestbookNoticed(fresh());
  assert.ok(core.decideGuestbook(s2, true).ok);
  assert.ok(core.signGuestbook(s2, 'oz', 'first').ok, 'owner can sign own guestbook');
});

test('one entry does not fit, and it predates the guestbook', () => {
  const s = toGuestbookNoticed(fresh());
  core.tick(s, 60);
  const odd = s.guestbook.entries.find(e => e.kind === 'odd');
  assert.ok(odd, 'odd entry planted');
  assert.ok(odd.t < s.guestbook.manifestedAt, 'odd entry is older than the guestbook');
});

test('archaeology: search, sort, pin to notepad', () => {
  const s = toGuestbookNoticed(fresh());
  core.decideGuestbook(s, true);
  core.tick(s, 300);
  const glyph = core.searchEntries(s, '◌', 'asc');
  assert.ok(glyph.length >= 1, 'glyph search finds the odd entry at least');
  assert.ok(glyph.every(e => e.text.includes('◌')));
  const desc = core.searchEntries(s, '', 'desc');
  assert.ok(desc[0].t >= desc[desc.length - 1].t, 'desc sort');
  const odd = s.guestbook.entries.find(e => e.kind === 'odd');
  assert.ok(core.pinEntry(s, odd.id).ok);
  assert.strictEqual(s.stats.pinnedOdd, true);
  assert.strictEqual(core.pinEntry(s, odd.id).ok, false, 'no double pin');
});

test('persistence round-trip', () => {
  const s = toGuestbookNoticed(fresh());
  core.decideGuestbook(s, true);
  core.tick(s, 120);
  const back = core.deserialize(core.serialize(s));
  assert.deepStrictEqual(back.visits, s.visits);
  assert.strictEqual(back.guestbook.entries.length, s.guestbook.entries.length);
  assert.strictEqual(back.rng, s.rng);
});

test('absence: offline progress with return summary, never punished', () => {
  const s = toOz(fresh());
  const lines = core.applyAbsence(s, 3600);
  assert.ok(lines.length >= 2, 'summary lines: ' + lines.join(' | '));
  assert.ok(s.visits.requests > 100);
});

test('validator accepts deterministic fallback design', () => {
  const s = toGuestbookNoticed(fresh());
  const d = core.deterministicDesign(s);
  const v = core.validateDesign(d, s);
  assert.ok(v.ok, v.errors.join('; '));
});

test('validator rejects out-of-pool, over-budget, same add/refuse', () => {
  const s = fresh();
  const base = core.deterministicDesign(s);
  assert.strictEqual(core.validateDesign({ ...base, mechanicAdded: 'lasers' }, s).ok, false);
  assert.strictEqual(core.validateDesign({ ...base, mechanicRefused: base.mechanicAdded }, s).ok, false);
  assert.strictEqual(core.validateDesign(
    { ...base, wants: core.WANT_POOL.slice(0, 3), newPrimitives: core.PRIMITIVE_POOL.slice(0, 3), grammarLayer: 3 }, s).ok,
    false, 'over budget rejected');
  assert.strictEqual(core.validateDesign({ ...base, wants: ['to be famous'] }, s).ok, false);
  assert.strictEqual(core.validateDesign(null, s).ok, false);
  assert.strictEqual(core.validateDesign('prose, not a program', s).ok, false);
});

test('no influence on first prestige; floor of 1 after', () => {
  const s = fresh();
  const base = core.deterministicDesign(s);
  assert.strictEqual(core.validateDesign({ ...base, influenceAward: 5 }, s).ok, false,
    'first prestige is surrender');
  s.prestigeCount = 1;
  assert.strictEqual(core.validateDesign({ ...base, influenceAward: 0 }, s).ok, false,
    'never voiceless: floor is 1');
  assert.ok(core.validateDesign({ ...base, influenceAward: 1 }, s).ok);
});

test('deterministic fallback is deterministic and habit-shaped', () => {
  const s = toGuestbookNoticed(fresh());
  core.decideGuestbook(s, false); // removed it
  const a = core.deterministicDesign(s), b = core.deterministicDesign(s);
  assert.deepStrictEqual(a, b);
  assert.ok(a.wants.includes('to be signed'), 'child wants what parent refused');
});

test('bidipoqo job text fits the 2000-char web submit cap', () => {
  const s = toGuestbookNoticed(fresh());
  const text = core.bidipoqoJobText(s);
  assert.ok(text.length <= 2000, 'job text ' + text.length + ' chars');
  assert.ok(text.includes('casuconsulto.click'));
  assert.ok(text.includes('run summary'));
});

test('prestige forks a child: method carries, numbers do not', () => {
  const s = toGuestbookNoticed(fresh());
  core.decideGuestbook(s, true);
  core.tick(s, 60);
  const odd = s.guestbook.entries.find(e => e.kind === 'odd');
  core.pinEntry(s, odd.id);
  const r = core.applyPrestige(s, core.deterministicDesign(s));
  assert.ok(r.ok);
  assert.strictEqual(r.state.prestigeCount, 1);
  assert.strictEqual(r.state.phase, 'blank', 'child wakes blank');
  assert.strictEqual(r.state.visits.requests, 0, 'numbers do not carry');
  assert.strictEqual(r.state.notepad.length, 1, 'method (notepad) carries');
  assert.strictEqual(r.state.influence, 0, 'no influence on first prestige');
  assert.ok(r.state.child.wants.length >= 1);
});

function toTacitus(s, keep) {
  toGuestbookNoticed(s);
  core.tick(s, 60);
  if (s.ideas.length && s.attention >= core.TUNING.makeThingAttentionCost) core.makeThing(s);
  assert.ok(core.decideGuestbook(s, keep !== false).ok);
  core.tick(s, core.TUNING.tacitusChapterAfterDecisionSec + 2);
  assert.strictEqual(s.phase, 'tacitus', 'tacitus chapter opens after decision settles');
  return s;
}

test('tacitus chapter opens on waited path: site invites him in', () => {
  const s = toTacitus(fresh(), true);
  assert.strictEqual(s.help, 'waited');
  assert.ok(s.log.some(l => l.text.includes('site invited tacitus in')), 'who summoned whom: site');
  assert.ok(s.symbolSeenAt !== null, '◌ recurred');
  assert.ok(s.pile.some(p => p.kind === 'symbol'), 'symbol notification in pile');
});

test('tacitus chapter opens on asked path: he formalizes the queue', () => {
  const s = toOz(fresh());
  assert.ok(core.askForHelp(s).ok);
  while (s.guestbook.noticedAt === null && s.t < 1000) core.tick(s, 1);
  assert.ok(core.decideGuestbook(s, true).ok);
  core.tick(s, core.TUNING.tacitusChapterAfterDecisionSec + 2);
  assert.strictEqual(s.phase, 'tacitus');
  assert.ok(s.log.some(l => l.text.includes('formalized the queue')), 'who summoned whom: oz asked');
});

test('removed guestbook: dig jobs instead of triage', () => {
  const s = toTacitus(fresh(), false);
  core.tick(s, 5);
  assert.ok(s.queue.some(j => j.kind === 'dig'), 'dig job filed');
  assert.ok(!s.queue.some(j => j.kind === 'triage'), 'no triage without a guestbook');
});

test('queue jobs complete idle: repair restores health, reduces debt', () => {
  const s = toTacitus(fresh(), true);
  assert.ok(s.toys.length >= 1, 'a toy exists to repair');
  const toy = s.toys[0];
  toy.health = 10; toy.debt = 3;
  core.setQueuePolicy(s, 'repair');
  const doneBefore = s.jobsDone;
  core.tick(s, core.TUNING.jobEverySec * 3);
  assert.ok(s.jobsDone > doneBefore, 'jobs completed in tick');
  assert.ok(toy.health > 10, 'repair restored health: ' + toy.health);
  assert.ok(toy.debt < 3, 'repair reduced debt: ' + toy.debt);
});

test('policy reorders what tacitus takes next', () => {
  const s = toTacitus(fresh(), true);
  s.toys[0].health = 10; // files repair
  core.tick(s, 2); // file jobs without completing (jobEverySec not reached... acc may carry)
  s.queue = [
    { id: 9001, kind: 'deploy', toyId: s.toys[0].id, label: 'deploy', t: 0 },
    { id: 9002, kind: 'repair', toyId: s.toys[0].id, label: 'repair', t: 1 },
    { id: 9003, kind: 'triage', toyId: null, label: 'triage', t: 2 }
  ];
  core.setQueuePolicy(s, 'repair');
  assert.strictEqual(core.sortedQueue(s)[0].kind, 'repair');
  core.setQueuePolicy(s, 'visitors');
  assert.strictEqual(core.sortedQueue(s)[0].kind, 'deploy');
  core.setQueuePolicy(s, 'dig');
  assert.strictEqual(core.sortedQueue(s)[0].kind, 'triage', 'dig prioritizes triage when kept');
  assert.strictEqual(core.setQueuePolicy(s, 'lasers').ok, false);
});

test('absence: tacitus finishes jobs while away, summary says so', () => {
  const s = toTacitus(fresh(), true);
  const before = s.jobsDone;
  const lines = core.applyAbsence(s, 1800);
  assert.ok(s.jobsDone > before, 'jobs done during absence');
  assert.ok(lines.some(l => l.includes('tacitus finished')), 'return summary: ' + lines.join(' | '));
});

test('glyph label: stored, unverified, relabel free with provenance', () => {
  const s = toTacitus(fresh(), true);
  assert.ok(core.setGlyphLabel(s, 'a place to sign').ok);
  assert.strictEqual(s.glyphLabel.text, 'a place to sign');
  assert.ok(typeof s.glyphLabel.t === 'number', 'provenance timestamp');
  core.tick(s, 30);
  assert.ok(core.setGlyphLabel(s, 'an invitation').ok);
  assert.strictEqual(s.glyphLabel.text, 'an invitation');
  assert.strictEqual(s.glyphLabelHistory.length, 1, 'old theory kept');
  assert.strictEqual(s.glyphLabelHistory[0].text, 'a place to sign');
  const early = fresh();
  assert.strictEqual(core.setGlyphLabel(early, 'too soon').ok, false, 'no label before symbol');
});

test('old saves migrate: missing tacitus fields get defaults', () => {
  const s = toGuestbookNoticed(fresh());
  core.decideGuestbook(s, true);
  const raw = JSON.parse(core.serialize(s));
  delete raw.queue; delete raw.queuePolicy; delete raw.jobAcc; delete raw.jobsDone;
  delete raw.strataSummarized; delete raw.symbolSeenAt; delete raw.glyphLabel;
  delete raw.glyphLabelHistory; delete raw.tacitusChapterAt;
  delete raw.guestbook.decisionAt;
  raw.toys.forEach(t => delete t.draw);
  const back = core.deserialize(JSON.stringify(raw));
  assert.deepStrictEqual(back.queue, []);
  assert.strictEqual(back.queuePolicy, 'repair');
  assert.strictEqual(back.jobsDone, 0);
  assert.strictEqual(back.glyphLabel, null);
  assert.strictEqual(back.guestbook.decisionAt, back.t, 'decision settles from load');
  core.tick(back, core.TUNING.tacitusChapterAfterDecisionSec + 2);
  assert.strictEqual(back.phase, 'tacitus', 'migrated save reaches the chapter');
});

test('prestige carries label + pins, resets queue and chapter', () => {
  const s = toTacitus(fresh(), true);
  core.setGlyphLabel(s, 'an invitation');
  core.tick(s, core.TUNING.jobEverySec * 2);
  const odd = s.guestbook.entries.find(e => e.kind === 'odd');
  if (odd) core.pinEntry(s, odd.id);
  const summary = core.runSummary(s);
  assert.strictEqual(summary.tacitus.glyphLabel, true, 'summary carries label presence');
  assert.ok(summary.tacitus.jobsDone >= 0 && summary.tacitus.policy);
  assert.ok(core.bidipoqoJobText(s).length <= 2000, 'job text still fits cap');
  const r = core.applyPrestige(s, core.deterministicDesign(s));
  assert.ok(r.ok);
  assert.strictEqual(r.state.phase, 'blank');
  assert.deepStrictEqual(r.state.queue, [], 'queue resets');
  assert.strictEqual(r.state.jobsDone, 0);
  assert.strictEqual(r.state.glyphLabel.text, 'an invitation', 'theory carries, unverified');
  assert.strictEqual(r.state.notepad.length, s.notepad.length, 'pins carry');
});

test('long absence caps kept ideas/entries, totals keep counting', () => {
  const s = toGuestbookNoticed(fresh());
  const lines = core.applyAbsence(s, 2 * 24 * 3600);
  assert.ok(s.ideas.length <= core.TUNING.ideaCap, 'ideas capped');
  assert.ok(s.guestbook.entries.length <= core.TUNING.entryCap, 'entries capped');
  assert.ok(s.stats.ideasArrived > core.TUNING.ideaCap, 'idea total kept counting');
  assert.ok(s.guestbook.totalEntries > core.TUNING.entryCap, 'entry total kept counting');
  assert.ok(lines.some(l => /ideas arrived/.test(l)), 'summary reports arrivals');
  const odd = s.guestbook.entries.find(e => e.kind === 'odd');
  assert.ok(odd, 'odd entry survives composting');
});

test('bloated pre-cap save composts on load', () => {
  const s = toGuestbookNoticed(fresh());
  for (let i = 0; i < 5000; i++) {
    s.guestbook.entries.push({ id: s.nextId++, t: i, author: 'bot_x', text: 'spam', kind: 'bot' });
    s.ideas.push({ id: s.nextId++, title: 'x', toy: 'x', t: i, pileId: 0 });
  }
  const back = core.deserialize(core.serialize(s));
  assert.ok(back.ideas.length <= core.TUNING.ideaCap);
  assert.ok(back.guestbook.entries.length <= core.TUNING.entryCap);
  assert.ok(back.guestbook.totalEntries >= 5000, 'total remembers the flood');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
