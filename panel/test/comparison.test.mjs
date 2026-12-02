import assert from 'node:assert/strict';
import test from 'node:test';
import { createReplayUi } from '../replay-ui.mjs';

const leftPath = 'D:/left/current.rdc';
const rightPath = 'D:/right/reference.rdc';
const point = { x: 13, y: 7, mip: 2, slice: 1, sample: 3 };
const defaultSelection = { eventId: 9, resourceId: '11', comparisonEventId: 62, comparisonResourceId: 'ResourceId::101', ...point };

function evidence(args, history = [{ eventId: args.eventId, fragmentIndex: 0 }], extra = {}) {
  return { adapter: { vendor: 'AMD', api: 'D3D11' }, limitations: [], evidence: {
    resourceId: args.resourceId, throughEventId: args.throughEventId, ...point, history, historyComplete: true, ...extra,
  } };
}

async function fixture(collectEvidence = evidence, { paths = [leftPath, rightPath] } = {}) {
  const calls = [];
  const diagnoses = [];
  const identities = new Map([[leftPath, 'left'], [rightPath, 'right']]);
  const owner = () => ({ principal: { kind: 'owner' }, interactions: 'answer', signal: new AbortController().signal });
  const peer = owner();
  const control = new AbortController();
  const ui = createReplayUi({
    platform: 'win32', getSaved: () => '', candidates: () => ['qrenderdoc.exe'], lookupExecutable: async path => path,
    pick: async kind => { assert.equal(kind, 'capture'); return paths.shift() ?? null; },
    verifyCapture: async path => {
      if (!identities.has(path)) throw new Error('private filesystem path');
      return { path, replayRoot: path.slice(0, path.lastIndexOf('/')), identity: identities.get(path) };
    },
    getBackend: () => ({ prepareRequest: () => {}, collectEvidence(args, options) {
      calls.push({ args, options }); return collectEvidence(args, options, identities);
    } }),
    diagnose: async (...args) => diagnoses.push(args),
  });
  const run = (action, args = {}, caller = peer) => ui.dispatch(action, args, control.signal, caller);
  const select = async () => {
    const left = await run('pickCapture');
    const right = await run('pickComparisonCapture');
    return { captureId: left.id, comparisonCaptureId: right.id, ...defaultSelection };
  };
  return { calls, diagnoses, identities, owner, control, run, select, ui };
}

test('replays separate capture-local selectors at one shared point and returns exact event fragments', async () => {
  const f = await fixture(args => evidence(args, [
    { eventId: args.eventId - 1, before: [999] },
    { eventId: args.eventId, fragmentIndex: 0, before: [0], shader: [1], after: [2], failures: [], passed: true },
    { eventId: args.eventId, fragmentIndex: 1, before: [], shader: [], after: [2], failures: ['DepthTestFailed'], passed: false },
  ]));
  const args = await f.select();
  assert.equal(f.calls.length, 0);
  const result = await f.run('comparePixels', args);
  assert.deepEqual(result.point, point);
  assert.deepEqual(f.calls.map(call => call.args), [
    { mode: 'pixel', capture: leftPath, replayTarget: 'local', resourceId: 'ResourceId::11', eventId: 9, throughEventId: 9, ...point },
    { mode: 'pixel', capture: rightPath, replayTarget: 'local', resourceId: 'ResourceId::101', eventId: 62, throughEventId: 62, ...point },
  ]);
  assert.deepEqual(f.calls.map(call => call.options.workspace), ['D:/left', 'D:/right']);
  assert.equal(f.diagnoses.length, 0);
  assert.equal(result.left.eventId, 9);
  assert.equal(result.right.eventId, 62);
  assert.deepEqual(result.left.rows[0], { fragmentIndex: 0, before: [0], shader: [1], after: [2], failures: [], passed: true });
  assert.deepEqual(result.right.rows[1], { fragmentIndex: 1, before: [], shader: [], after: [2], failures: ['DepthTestFailed'], passed: false });
  assert.equal(result.left.rows.length, 2);
});

test('requires independently supplied selectors, opaque peer-local captures and no caller replay override', async () => {
  const f = await fixture();
  const args = await f.select();
  for (const change of [{ comparisonEventId: undefined }, { eventId: 0 }, { comparisonResourceId: undefined },
    { resourceId: '18446744073709551616' }, { x: 4294967295 }, { mip: 1.5 }, { sample: undefined }]) {
    await assert.rejects(f.run('comparePixels', { ...args, ...change }), { code: 'COMPARISON_INPUT' });
  }
  await assert.rejects(f.run('comparePixels', { ...args, comparisonCaptureId: args.captureId }), { code: 'COMPARISON_CAPTURE' });
  await assert.rejects(f.run('comparePixels', { ...args, capture: 'D:/unselected.rdc' }), { code: 'REQUEST' });
  await assert.rejects(f.run('comparePixels', { ...args, replayTarget: 'remote' }), { code: 'REQUEST' });
  await assert.rejects(f.run('pickComparisonCapture', { capture: rightPath }), { code: 'REQUEST' });
  await assert.rejects(f.run('comparePixels', args, f.owner()), { code: 'COMPARISON_CAPTURE' });
  assert.equal(f.calls.length, 0);
});

test('rejects selecting one RDC for both sides while allowing equal numeric IDs in different files', async () => {
  const f = await fixture(args => evidence(args), { paths: [leftPath, leftPath, rightPath] });
  const left = await f.run('pickCapture');
  await assert.rejects(f.run('pickComparisonCapture'), { code: 'COMPARISON_SAME' });
  const right = await f.run('pickComparisonCapture');
  const args = { captureId: left.id, comparisonCaptureId: right.id, ...defaultSelection, comparisonEventId: 9, comparisonResourceId: '11' };
  const result = await f.run('comparePixels', args);
  assert.equal(result.left.status, 'observed');
  assert.equal(result.right.status, 'observed');
  assert.deepEqual(f.calls.map(call => call.args.capture), [leftPath, rightPath]);
});

test('retains the other side on a missing event or replay failure without exposing backend errors', async () => {
  const missing = await fixture(args => args.capture === leftPath ? evidence(args, [{ eventId: 8 }], { historyComplete: false }) : evidence(args));
  const result = await missing.run('comparePixels', await missing.select());
  assert.equal(result.left.status, 'eventUnavailable');
  assert.equal(result.left.historyComplete, false);
  assert.equal(result.right.status, 'observed');
  const error = await fixture(args => {
    if (args.capture === leftPath) throw Object.assign(new Error('private timeout data'), { code: 'REPLAY_TIMEOUT' });
    return evidence(args);
  });
  const partial = await error.run('comparePixels', await error.select());
  assert.equal(partial.left.status, 'replayTimeout');
  assert.equal(partial.right.status, 'observed');
  assert.doesNotMatch(JSON.stringify(partial), /private/);
});

test('rejects mismatched return evidence and bounds the number of displayed exact event fragments', async () => {
  const f = await fixture(args => args.capture === leftPath ? evidence(args, undefined, { resourceId: 'ResourceId::777' }) :
    evidence(args, Array.from({ length: 65 }, (_, fragmentIndex) => ({ eventId: args.eventId, fragmentIndex }))));
  const result = await f.run('comparePixels', await f.select());
  assert.equal(result.left.status, 'selectionUnavailable');
  assert.equal(result.right.status, 'observed');
  assert.equal(result.right.rows.length, 64);
  assert.equal(result.right.omittedRows, 1);
});

test('revalidates capture identity before replay and invalidates previously collected evidence when a file changes', async () => {
  const f = await fixture((args, _options, identities) => {
    if (args.capture === rightPath) identities.set(leftPath, 'new-left');
    return evidence(args);
  });
  const args = await f.select();
  const result = await f.run('comparePixels', args);
  assert.equal(result.left.status, 'captureUnavailable');
  assert.equal(result.right.status, 'observed');
  await assert.rejects(f.run('comparePixels', args), { code: 'COMPARISON_CAPTURE' });
  const missing = await fixture(args => evidence(args));
  const saved = await missing.select();
  missing.identities.delete(rightPath);
  const partial = await missing.run('comparePixels', saved);
  assert.deepEqual(missing.calls.map(call => call.args.capture), [leftPath]);
  assert.equal(partial.left.status, 'observed');
  assert.equal(partial.right.status, 'captureUnavailable');
  assert.doesNotMatch(JSON.stringify(partial), /private/);
});

test('cancellation during the first replay never starts the second replay', async () => {
  let started;
  const active = new Promise(resolve => { started = resolve; });
  const f = await fixture((_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    started();
  }));
  const args = await f.select();
  const pair = f.run('comparePixels', args);
  await active;
  const done = assert.rejects(pair, { name: 'AbortError' });
  await assert.rejects(f.run('pickCapture'), { code: 'BUSY' });
  f.control.abort();
  await done;
  assert.equal(f.calls.length, 1);
  await f.ui.dispose();
});
