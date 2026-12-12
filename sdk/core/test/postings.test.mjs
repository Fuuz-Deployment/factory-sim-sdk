/* Production postings: every N units of a counter, a message with context; the request / ack handshake. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../src/engine.mjs';
import { fakeClock, APP } from './lib.mjs';

const tag = (id, dataType, extra = {}) => ({ id, dataType, generator: { type: 'manual', value: dataType === 'string' ? '' : 0 }, ...extra });
const base = () => ({
  device: { name: 'BOTTLER-01', updateMs: 100 },
  tags: [
    tag('Bottles', 'uint32'),
    tag('Sku', 'string', { generator: { type: 'manual', value: 'ACME 750ML' } }),
    tag('Lot', 'string', { generator: { type: 'manual', value: 'L-2611' } }),
    tag('Post_Qty', 'uint32'), tag('Post_Cases', 'uint32'), tag('Post_Sku', 'string'), tag('Post_Seq', 'uint32'),
    tag('Post_Request', 'bool'), tag('Post_Ack', 'bool', { writable: true }), tag('Post_EveryN', 'uint32', { writable: true })
  ]
});
const posting = (extra = {}) => ({
  id: 'CaseLabel', name: 'Case label', counter: 'Bottles', everyN: 24,
  fields: [
    { name: 'Quantity', expr: 'qty', tag: 'Post_Qty' },
    { name: 'Cases', expr: 'floor(qty / 12)', tag: 'Post_Cases' },
    { name: 'Sku', expr: 'Sku', tag: 'Post_Sku' },
    { name: 'Lot', expr: 'Lot' }
  ],
  seq: 'Post_Seq',
  ...extra
});
const make = (postings = [posting()]) => {
  const clock = fakeClock();
  const sim = new Simulator({ ...base(), postings }, { app: APP, clock });
  sim.advance(100);                           /* the first tick: the postings start counting from here */
  const events = [];
  sim.on('posting', e => events.push(e));
  return { sim, events, set: v => { sim.write('Bottles', v, 'ui'); sim.advance(100); } };
};

test('posts every N units with the context fields, and mirrors them into tags', () => {
  const { sim, events, set } = make();
  set(23);
  assert.equal(events.filter(e => e.op === 'posted').length, 0);
  set(24);
  const posted = events.filter(e => e.op === 'posted');
  assert.equal(posted.length, 1);
  const m = posted[0].message;
  assert.equal(m.type, 'PostProduction');
  assert.equal(m.device, 'BOTTLER-01');
  assert.equal(m.seq, 1);
  assert.equal(m.qty, 24);
  assert.equal(m.count, 24);
  assert.deepEqual(m.context, { Quantity: 24, Cases: 2, Sku: 'ACME 750ML', Lot: 'L-2611' });
  assert.equal(sim.get('Post_Qty').value, 24);
  assert.equal(sim.get('Post_Cases').value, 2);
  assert.equal(sim.get('Post_Sku').value, 'ACME 750ML');
  assert.equal(sim.get('Post_Seq').value, 1);
  /* a jump of three postings' worth posts three times, each with qty N */
  set(24 + 72 + 5);
  assert.deepEqual(events.filter(e => e.op === 'posted').map(e => [e.message.seq, e.message.qty, e.message.count]), [[1, 24, 24], [2, 24, 48], [3, 24, 72], [4, 24, 96]]);
  assert.equal(sim.postings.view('CaseLabel').sinceLast, 5);
});

test('a counter that starts high (a model mid-shift) does not post on the first tick', () => {
  const clock = fakeClock();
  const cfg = { ...base(), postings: [posting()] };
  cfg.tags[0].generator = { type: 'manual', value: 18432 };
  const sim = new Simulator(cfg, { app: APP, clock });
  const events = [];
  sim.on('posting', e => events.push(e));
  sim.advance(500);
  assert.equal(events.length, 0);
  assert.equal(sim.postings.view('CaseLabel').sinceLast, 0);
  sim.write('Bottles', 18432 + 24, 'ui');
  sim.advance(100);
  assert.equal(events.length, 1);
  assert.equal(events[0].message.qty, 24);
});

test('a counter reset restarts the count; disabled postings do not post', () => {
  const { sim, events, set } = make();
  set(20);
  set(3);               /* new job: counter reset */
  set(26);              /* 23 since the reset: not yet */
  assert.equal(events.length, 0);
  set(27);
  assert.equal(events.length, 1);
  assert.equal(events[0].message.count, 27);
  sim.setPostings([posting({ enabled: false })]);
  set(100);
  assert.equal(events.filter(e => e.op === 'posted').length, 1);
});

test('everyNTag lets a client change N live', () => {
  const { sim, events, set } = make([posting({ everyNTag: 'Post_EveryN' })]);
  sim.write('Post_EveryN', 10, 'client');
  set(10);
  assert.equal(events.length, 1);
  assert.equal(events[0].message.qty, 10);
  sim.write('Post_EveryN', 0, 'client');     /* 0 = fall back to everyN (24) */
  set(30);
  assert.equal(events.length, 1);
  set(34);
  assert.equal(events.length, 2);
});

test('handshake: request rises, the client acks, request and ack drop, the next waiting posting follows', () => {
  const { sim, events, set } = make([posting({ request: 'Post_Request', ack: 'Post_Ack' })]);
  set(48);                                    /* two postings: one presented, one queued */
  assert.equal(sim.get('Post_Request').value, true);
  assert.equal(sim.get('Post_Seq').value, 1);
  assert.deepEqual(sim.postings.view('CaseLabel'), { id: 'CaseLabel', enabled: true, count: 48, sinceLast: 0, everyN: 24, seq: 2, waiting: 1, queued: 1, fieldErrors: 0 });
  sim.write('Post_Ack', true, 'client');
  sim.advance(50);
  assert.equal(sim.get('Post_Request').value, false);
  assert.equal(sim.get('Post_Ack').value, false);
  assert.deepEqual(events.filter(e => e.op === 'acked').map(e => e.message.seq), [1]);
  sim.advance(50);                            /* the next one, after request was low for a tick */
  assert.equal(sim.get('Post_Request').value, true);
  assert.equal(sim.get('Post_Seq').value, 2);
  assert.equal(sim.postings.history.find(h => h.seq === 1).state, 'acked');
  assert.equal(sim.postings.history.find(h => h.seq === 2).state, 'waiting');
  sim.ackPosting('CaseLabel');                /* the UI's Acknowledge button */
  sim.advance(100);
  assert.equal(sim.get('Post_Request').value, false);
  assert.throws(() => sim.ackPosting('CaseLabel'), /nothing waiting/);
});

test('Post now posts the units since the last posting; refuses when there are none', () => {
  const { sim, set } = make();
  set(10);
  const m = sim.postNow('CaseLabel');
  assert.equal(m.qty, 10);
  assert.equal(m.source, 'manual');
  assert.throws(() => sim.postNow('CaseLabel'), e => e.status === 409);
  set(34);
  assert.equal(sim.postings.history[0].qty, 24);
  assert.equal(sim.postings.history[0].count, 34);
});

test('validation: bad definitions are refused with readable messages; tags in use cannot be removed or broken', () => {
  const { sim } = make();
  const bad = p => { try { sim.setPostings([p]); return null; } catch (e) { assert.equal(e.status, 400); return e.message; } };
  assert.match(bad(posting({ counter: 'Nope' })), /counter: no tag Nope/);
  assert.match(bad(posting({ counter: 'Sku' })), /not a numeric scalar tag/);
  assert.match(bad(posting({ everyN: 0 })), /everyN must be/);
  assert.match(bad(posting({ request: 'Post_Request' })), /request and ack go together/);
  assert.match(bad(posting({ request: 'Post_Qty', ack: 'Post_Ack' })), /must be a bool tag/);
  assert.match(bad(posting({ request: 'Post_Request', ack: 'Post_Request' })), /different tags|must be writable/);
  assert.match(bad(posting({ fields: [{ name: 'Qty', expr: 'qty +' }] })), /fields\[0\] Qty/);
  assert.match(bad(posting({ fields: [{ name: 'Qty', expr: 'qty' }, { name: 'Qty', expr: 'qty' }] })), /duplicate name/);
  assert.match(bad(posting({ fields: [{ name: '9x', expr: 'qty' }] })), /name must be/);
  assert.equal(bad(posting()), null);
  assert.throws(() => sim.removeTag('Post_Qty'), e => e.status === 409 && /production posting CaseLabel/.test(e.message));
  sim.setPostings([posting({ request: 'Post_Request', ack: 'Post_Ack' })]);
  assert.throws(() => sim.updateTag('Post_Ack', { writable: false }), e => e.status === 400 && /breaks a production posting/.test(e.message));
  /* replacing the tag set drops postings whose tags are gone, rather than refusing the import */
  const r = sim.importTags([{ id: 'Other', dataType: 'uint32' }], 'replace');
  assert.equal(sim.cfg.postings.length, 0);
  assert.ok(r.droppedReferences >= 1);
});

test('postings persist in the exported config and reload', () => {
  const { sim } = make();
  const cfg = sim.exportConfig();
  assert.equal(cfg.postings[0].id, 'CaseLabel');
  const again = new Simulator(cfg, { app: APP, clock: fakeClock() });
  assert.equal(again.postingsView().defined[0].everyN, 24);
});
