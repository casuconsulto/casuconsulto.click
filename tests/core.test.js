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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
