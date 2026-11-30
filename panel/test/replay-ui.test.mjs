import assert from 'node:assert/strict';
import test from 'node:test';
import { runDiagnosis } from '../ai-diagnosis.mjs';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CAPS, createReplayUi, detectionCandidates, selectedCapture, selectedSupportPath } from '../replay-ui.mjs';

function fixture(overrides = {}) {
  const path = 'D:\\captures\\cap.rdc';
  const qrenderdoc = 'C:\\Tools\\qrenderdoc.exe';
  const signal = new AbortController().signal;
  const owner = { principal: { kind: 'owner' }, interactions: 'answer', signal };
  const candidate = { eventId: 9, resourceId: 'ResourceId::10', x: 4, y: 7, mip: 2, slice: 1, sample: 0 };
  const calls = [];
  let saved = '';
  let identity = 'one';
  let selectedPath = path;
  const ui = createReplayUi({
    platform: 'win32', lookupExecutable: async value => value === qrenderdoc ? value : null,
    candidates: () => [qrenderdoc], getSaved: () => saved, save: async value => { saved = value; },
    getBackend: async () => ({
      prepareRequest: () => {},
      async collectEvidence(args, options) {
        calls.push({ args, options });
        const evidence = { scan: { candidates: [candidate] }, history: [], trace: { status: 'complete' } };
        return { adapter: { api: 'D3D11', vendor: 'AMD' }, limitations: [], evidence };
      },
    }),
    pick: async kind => kind === 'executable' ? qrenderdoc : selectedPath,
    verifyCapture: async value => ({ path: value, replayRoot: 'D:/captures', identity }),
    ...overrides,
  });
  return { ui, path, qrenderdoc, signal, owner, calls,
    run: (verb, args = {}, peer = owner) => ui.dispatch(verb, args, signal, peer),
    cancelPick: () => { selectedPath = null; }, markChanged: () => { identity = 'two'; },
    getSaved: () => saved };
}

test('isolates detection, picker cancellation, and durable configuration adapters', async () => {
  const f = fixture();
  assert.deepEqual(await f.run('status'), { renderDoc: { state: 'detected', path: f.qrenderdoc }, paths: {} });
  assert.equal(f.getSaved(), '');
  assert.deepEqual(await f.run('pickExecutable'), { state: 'configured', path: f.qrenderdoc });
  assert.equal(f.getSaved(), f.qrenderdoc);
  assert.equal((await f.run('status')).renderDoc.state, 'configured');
  f.cancelPick();
  assert.equal(await f.run('pickCapture'), null);
  assert.equal(f.calls.length, 0);
});

test('permits only the native-selected capture without a separate trust flag', async () => {
  const f = fixture();
  await assert.rejects(f.run('status', { sessionId: 's1' }), { code: 'REQUEST' });
  const capture = await f.run('pickCapture');
  assert.equal(f.calls.length, 0);
  await assert.rejects(f.run('scan', { captureId: 'not-selected' }), { code: 'CAPTURE' });
  await assert.rejects(f.run('scan', { captureId: capture.id, capture: 'unauthorized.rdc' }), { code: 'REQUEST' });
  await assert.rejects(f.run('scan', { captureId: capture.id, replayTarget: 'remote' }), { code: 'REQUEST' });
  const scan = await f.run('scan', { captureId: capture.id });
  assert.equal(scan.adapter.vendor, 'AMD');
  assert.deepEqual(f.calls[0].args, { mode: 'scan', capture: f.path, replayTarget: 'local', ...CAPS });
  assert.equal(f.calls[0].options.qrenderdoc, f.qrenderdoc);
  assert.equal(f.calls[0].options.workspace, 'D:/captures');
  const args = { captureId: capture.id, scanId: scan.id, row: 0 };
  await assert.rejects(f.run('pixel', { ...args, row: 1 }), { code: 'RESULT' });
  await assert.rejects(f.run('pixel', { ...args, x: 31 }), { code: 'REQUEST' });
  await f.run('pixel', args);
  await f.run('trace', args);
  assert.deepEqual(f.calls[1].args, {
    mode: 'pixel', replayTarget: 'local', capture: f.path, eventId: 9, throughEventId: 9, x: 4, y: 7,
    resourceId: 'ResourceId::10', mip: 2, slice: 1, sample: 0,
  });
  assert.deepEqual(f.calls[2].args, {
    mode: 'trace', replayTarget: 'local', capture: f.path, eventId: 9, x: 4, y: 7, sample: 0,
  });
});

test('fails closed for non-owner or noninteractive callers and changed files', async () => {
  const f = fixture();
  const guests = [{ principal: { kind: 'guest' }, interactions: 'answer' }, { principal: { kind: 'owner' }, interactions: 'none' }];
  for (const guest of guests) await assert.rejects(f.run('pickCapture', {}, guest), { code: 'OWNER' });
  const capture = await f.run('pickCapture');
  f.markChanged();
  await assert.rejects(f.run('scan', { captureId: capture.id }), { code: 'CHANGED' });
  assert.equal(f.calls.length, 0);
});

test('allows only one native operation and disposal waits for cancellation', async () => {
  let entered;
  const opened = new Promise(resolve => { entered = resolve; });
  const f = fixture({
    pick: (_kind, _dir, signal) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      entered();
    }),
  });
  const choosing = f.run('pickCapture');
  await opened;
  assert.equal((await f.run('status')).renderDoc.state, 'detected');
  await assert.rejects(f.run('pickExecutable'), { code: 'BUSY' });
  const finished = assert.rejects(choosing, { name: 'AbortError' });
  await f.ui.dispose();
  await finished;
  await assert.rejects(f.run('status'), { name: 'AbortError' });
});

test('validates the exact local capture relative to its own directory', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rdc-picker-'));
  try {
    const capture = join(root, 'example.rdc');
    await writeFile(capture, 'test');
    const canonical = await realpath(capture);
    const result = await selectedCapture(capture, async (query, opts) => {
      assert.equal(query.capture, canonical);
      assert.equal(opts.workspace, await realpath(root));
    });
    assert.equal(result.path, canonical);
    await assert.rejects(selectedCapture(join(root, 'other.txt'), () => assert.fail()), { code: 'CAPTURE' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('AI is explicit, rejects pasted paths, and reuses only the selected local capture', async () => {
  let calls = 0;
  const f = fixture({ diagnose: async ({ collect, symptom }) => {
    calls++; assert.equal(symptom, 'NaN');
    const result = await collect({ mode: 'scan', capture: 'elsewhere.rdc', replayTarget: 'remote' });
    assert.ok(result.evidence.scan);
    return { text: 'result', steps: [] };
  } });
  await f.run('status');
  const capture = await f.run('pickCapture');
  assert.equal(calls, 0);
  await assert.rejects(f.run('diagnose', { captureId: capture.id, symptom: 'D:/private/capture.rdc' }), { code: 'REQUEST' });
  assert.equal(calls, 0);
  assert.equal((await f.run('diagnose', { captureId: capture.id, symptom: 'NaN' })).text, 'result');
  assert.equal(f.calls[0].args.capture, f.path);
  assert.equal(f.calls[0].args.replayTarget, 'local');
});

test('model-driven investigation exposes owner-only progress then returns a result', async () => {
  let release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const pending = new Promise(resolve => { release = resolve; });
  const answers = ['{"mode":"scan","maxEvents":1,"maxTargets":1}', '{"finish":true}', '{"text":"证据不足","verdict":{"headline":"证据不足","finding":"尚未定位异常","status":"inconclusive"}}'];
  const f = fixture({ diagnose: ({ onStep, ...input }) => runDiagnosis({ ...input,
    generate: async prompt => prompt.includes('Return one JSON object {') ? answers.at(-1) : (answers.length > 1 ? answers.shift() : '{"finish":true}'), record: async step => {
      onStep(step); if (step.index === 1 && step.status === 'running') { started(); await pending; }
    },
  }) });
  const cap = await f.run('pickCapture');
  const run = f.run('diagnose', { captureId: cap.id });
  await ready;
  try {
    assert.deepEqual(await f.run('progress'), { index: 1, status: 'running', mode: 'frame' });
    assert.equal(await f.run('progress', {}, { ...f.owner }), null);
    assert.equal((await f.run('status')).renderDoc.state, 'detected');
  } finally { release(); }
  assert.equal((await run).text, '证据不足');
  assert.equal(await f.run('progress'), null);
});

test('final screenshot is primary and only measured anomalies get an intermediate screenshot', async () => {
  const requests = [];
  const f = fixture({
    diagnose: async input => {
      assert.equal(Object.hasOwn(input, 'visual'), false);
      return { text: 'output', verdict: { status: 'supported', eventId: 17, targetResourceId: 'ResourceId::24', evidenceStep: 1 },
        steps: [{ index: 1, status: 'completed', action: { mode: 'pixel' }, evidence: { resourceId: 'ResourceId::24',
          mip: 0, slice: 0, sample: 0, history: { total: 1, omitted: 0, items: [{ eventId: 17, after: ['NaN'] }] } } }] };
    },
    exportVisual: async request => {
      requests.push(request); assert.equal(request.capture, f.path);
      return { mime: 'image/png', base64: 'AAAA', eventId: request.eventId ?? 99, resourceId: request.resourceId ?? 'ResourceId::40' };
    },
  });
  const cap = await f.run('pickCapture');
  const result = await f.run('diagnose', { captureId: cap.id });
  assert.equal(result.visual.kind, 'final');
  assert.equal(result.visual.eventId, 99);
  assert.equal(result.targetVisual.kind, 'target');
  assert.equal(result.targetVisual.eventId, 17);
  assert.equal(requests[0].eventId, undefined);
});

test('uses projected scan targets and ignores malformed evidence without losing the report', async () => {
  const row = { status: 'scanned', eventId: 42, resourceId: 'ResourceId::24', mip: 0, slice: 0, sample: 0, nonFinite: { NaN: 1 } };
  let targets = { total: 2, omitted: 1, items: [row] };
  const f = fixture({
    diagnose: async () => ({ text: 'scan result', verdict: { status: 'supported', eventId: 42, targetResourceId: 'ResourceId::24', evidenceStep: 1 },
      steps: [{ index: 1, status: 'completed', action: { mode: 'scan' }, evidence: { scan: { targets } } }] }),
    exportVisual: async request => ({ eventId: request.eventId ?? 99, resourceId: request.resourceId ?? 'ResourceId::40' }),
  });
  const cap = await f.run('pickCapture');
  const run = () => f.run('diagnose', { captureId: cap.id });
  assert.equal((await run()).targetVisual.eventId, 42);
  targets = { total: 2, omitted: 1, items: {} };
  const value = await run();
  assert.equal(value.targetVisual, null);
  assert.equal(value.visual.eventId, 99);
  assert.equal(value.text, 'scan result');
});

test('observed pipeline state alone does not select an intermediate screenshot', async () => {
  const f = fixture({
    diagnose: async () => ({ text: 'state only', verdict: { status: 'supported', eventId: 42, targetResourceId: 'ResourceId::24', evidenceStep: 1 },
      steps: [{ index: 1, status: 'completed', action: { mode: 'draw' }, evidence: {} }] }),
    exportVisual: async request => { assert.equal(request.eventId, undefined); return null; },
  });
  const cap = await f.run('pickCapture');
  assert.equal((await f.run('diagnose', { captureId: cap.id })).targetVisual, null);
});

test('symbol settings use the native picker and store only the validated selection', async () => {
  const paths = { pdb: '', shaderCache: '' }; let selection = 'cache.zip';
  const f = fixture({ getPaths: () => ({ ...paths }), savePath: async (k, v) => { paths[k] = v; },
    pick: async kind => { assert.equal(kind, 'shaderCacheFile'); return selection; },
    validatePath: async (value, kind) => { assert.equal(kind, 'shaderCacheFile'); return 'local:' + value; } });
  await assert.rejects(f.run('pickPath', { kind: 'pdb', path: 'injected' }), { code: 'REQUEST' });
  await assert.rejects(f.run('clearPath', { kind: 'pdbFile' }), { code: 'REQUEST' });
  assert.equal((await f.run('pickPath', { kind: 'shaderCacheFile' })).shaderCache, 'local:cache.zip');
  selection = null; assert.equal(await f.run('pickPath', { kind: 'shaderCacheFile' }), null);
  assert.equal((await f.run('status')).paths.shaderCache, 'local:cache.zip');
  assert.equal((await f.run('clearPath', { kind: 'shaderCache' })).shaderCache, '');
  assert.equal(f.calls.length, 0);
});

test('validates real symbol file types without opening their contents', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rdc-settings-'));
  try {
    const pdb = join(root, 'engine.pdb');
    const cache = join(root, 'shaders.7z');
    await writeFile(pdb, 'not parsed'); await writeFile(cache, 'not opened');
    assert.equal(await selectedSupportPath(pdb, 'pdbFile'), await realpath(pdb));
    assert.equal(await selectedSupportPath(cache, 'shaderCacheFile'), await realpath(cache));
    assert.equal(await selectedSupportPath(root, 'pdb'), await realpath(root));
    await assert.rejects(selectedSupportPath(cache, 'pdbFile'), { code: 'SETTINGS_PATH' });
    await assert.rejects(selectedSupportPath(pdb, 'shaderCache'), { code: 'SETTINGS_PATH' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('recursive check can only inspect a saved category and does not resolve the replay backend', async () => {
  let count = 0;
  const f = fixture({ getPaths: () => ({ pdb: 'D:/symbols' }), getBackend: () => assert.fail('unneeded'),
    inspectPath: async (path, kind, { signal }) => {
      assert.equal(path, 'D:/symbols'); assert.equal(kind, 'pdb'); signal.throwIfAborted(); count++;
      return { state: 'ok', matched: 1, files: [{ path: 'a/b.pdb' }], visited: 2, skipped: 0, truncated: false };
    },
  });
  await assert.rejects(f.run('checkPath', { kind: 'pdb', path: 'D:/other' }), { code: 'REQUEST' });
  await assert.rejects(f.run('checkPath', { kind: 'other' }), { code: 'REQUEST' });
  assert.equal((await f.run('checkPath', { kind: 'pdb' })).matched, 1);
  assert.equal(count, 1);
});

test('input image uses the exact observed binding from the active diagnosis', async () => {
  const requests = [];
  const f = fixture({ diagnose: async args => {
    assert.equal(Object.hasOwn(args, 'exportVisual'), false);
    return { text: 'draw', steps: [{ index: 1, status: 'completed', action: { mode: 'draw', eventId: 42 },
      evidence: { event: { eventId: 42 }, pipeline: { bindings: { items: [
        { kind: 'constantBuffer', resourceId: 'ResourceId::1' },
        { kind: 'readOnly', stage: 'Pixel', resourceId: 'ResourceId::2', firstMip: 0, firstSlice: 0 },
      ] } } } }] };
  }, exportVisual: async args => {
    requests.push(args);
    return args.inputBinding ? { eventId: args.eventId, resourceId: args.inputBinding.resourceId } : null;
  } });
  const cap = await f.run('pickCapture');
  const result = await f.run('diagnose', { captureId: cap.id });
  const input = { captureId: cap.id, runId: result.runId, stepIndex: 1 };
  assert.equal(requests.length, 1);
  assert.equal(await f.run('inputImage', { ...input, bindingIndex: 0 }), null);
  await assert.rejects(f.run('inputImage', { ...input, bindingIndex: 1, resourceId: 'ResourceId::3' }), { code: 'REQUEST' });
  await assert.rejects(f.run('inputImage', { ...input, bindingIndex: 1, runId: 'other' }), { code: 'RESULT' });
  assert.equal((await f.run('inputImage', { ...input, bindingIndex: 1 })).kind, 'input');
  assert.deepEqual(requests[1].inputBinding, { stage: 'Pixel', resourceId: 'ResourceId::2', mip: 0, slice: 0 });
  assert.equal(requests.length, 2);
});

test('restores only matching locally saved scan snapshots without rescanning', async () => {
  const snapshots = {}; const paths = { pdb: 'D:/symbols', shaderCache: 'D:/cache' }; let runs = 0;
  const make = () => fixture({ getPaths: () => paths, readInventory: key => snapshots[key],
    saveInventory: async (key, value) => { snapshots[key] = value; },
    inspectPath: async () => { runs++; return { state: 'ok', files: [{ path: 'a/engine.pdb' }], matched: 1, visited: 2, skipped: 0, truncated: false }; },
  });
  const result = await make().run('checkPath', { kind: 'pdb' });
  assert.ok(result.checkedAt);
  assert.deepEqual((await make().run('status')).inventories, { pdb: result });
  assert.equal(runs, 1);
  paths.pdb = 'D:/other';
  assert.deepEqual((await make().run('status')).inventories, {});
  assert.equal(runs, 1);
  paths.pdb = 'D:/symbols';
  const failed = fixture({ getPaths: () => paths, readInventory: key => snapshots[key],
    saveInventory: async (key, value) => { snapshots[key] = value; },
    inspectPath: async () => ({ state: 'unavailable' }), });
  assert.equal((await failed.run('checkPath', { kind: 'pdb' })).state, 'unavailable');
  assert.deepEqual((await make().run('status')).inventories, {});
});

test('diagnostic checks local inputs before the model-driven report', async () => {
  let checked = false; const facts = { pdb: { state: 'checked', matchedPairs: 1 } };
  const f = fixture({ getPaths: () => ({ pdb: 'D:/symbols' }),
    inspectLocalInputs: async ({ paths }) => { assert.equal(paths.pdb, 'D:/symbols'); checked = true; return facts; },
    diagnose: async ({ localInputs }) => { assert.ok(checked); assert.equal(localInputs, facts); return { steps: [] }; },
  });
  const cap = await f.run('pickCapture');
  assert.deepEqual((await f.run('diagnose', { captureId: cap.id })).localInputs, facts);
});

test('native timeout stays a typed failure and does not cancel the diagnosis', async () => {
  let nativeCalls = 0;
  const f = fixture({
    getBackend: async () => ({ prepareRequest: async () => ({}), collectEvidence: async () => {
      if (++nativeCalls === 1) throw Object.assign(new Error('private native detail'), { code: 'REPLAY_TIMEOUT' });
      return { evidence: { recovered: true } };
    } }),
    diagnose: async ({ collect, signal }) => {
      await assert.rejects(collect({ mode: 'scan' }), error => error.code === 'REPLAY_TIMEOUT' && !error.message.includes('private'));
      assert.equal(signal.aborted, false);
      assert.ok((await collect({ mode: 'draw', eventId: 1 })).evidence.recovered);
      return { steps: [] };
    },
  });
  const cap = await f.run('pickCapture');
  await f.run('diagnose', { captureId: cap.id });
  assert.equal(nativeCalls, 2);
});

test('discovers RenderDoc under configured Scoop and PATH shim roots', { skip: process.platform !== 'win32' }, () => {
  const all = detectionCandidates({ PATH: 'D:\\CustomApps\\shims;C:\\Tools', SCOOP: 'D:\\OtherScoop' });
  for (const path of ['D:\\CustomApps\\apps\\renderdoc\\current\\qrenderdoc.exe',
    'D:\\OtherScoop\\apps\\renderdoc\\current\\qrenderdoc.exe', 'C:\\Tools\\qrenderdoc.exe']) assert.ok(all.includes(path));
});
