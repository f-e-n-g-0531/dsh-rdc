import test from 'node:test';
import assert from 'node:assert/strict';
import { runDiagnosis } from '../ai-diagnosis.mjs';

const report = (mode, evidence = {}, extra = {}) => ({
  schemaVersion: 1, mode, evidence, limitations: [], ...extra,
});
const data = prompt => JSON.parse(prompt.split('\n').at(-1));
const finalText = '没有足够证据确认根因。';
const isFinal = prompt => Object.hasOwn(data(prompt), 'coverage');
const finish = { finish: true };
const final = verdict => ({ text: finalText, verdict: {
  headline: '证据不足', finding: finalText, status: 'inconclusive', ...verdict,
} });

test('continues past six grounded replays, bounds prompts and keeps the complete ordered journal', async () => {
  const events = Array.from({ length: 16 }, (_, index) => ({ eventId: 765 + index, flags: ['Drawcall'] }));
  const calls = [];
  const records = [];
  const signal = new AbortController().signal;
  const result = await runDiagnosis({
    signal, symptom: '像素为黑色',
    async generate(prompt, options) {
      const payload = data(prompt);
      assert.equal(options.signal, signal);
      assert.ok(prompt.length < 45_000);
      assert.equal(payload.symptom, '像素为黑色');
      assert.equal(payload.replayAttempts.length + payload.omittedReplayAttempts, calls.length);
      if (isFinal(prompt)) {
        assert.deepEqual(records.at(-1), { index: 19, kind: 'final', status: 'running' });
        assert.equal(payload.coverage.completedSteps.total, 18);
        assert.ok(payload.omittedReplayAttempts > 0);
        assert.ok(payload.replayAttempts.some(step => step.index === 1));
        return JSON.stringify(final({ status: 'supported', evidenceStep: 1, eventId: 765 }));
      }
      if (!calls.length) return JSON.stringify({ mode: 'scan' });
      if (calls.length === 1) return JSON.stringify({ mode: 'frame' });
      const row = events[calls.length - 2];
      return JSON.stringify(row ? { mode: 'draw', eventId: row.eventId } : { mode: 'draw', eventId: 765 });
    },
    async collect(action, options) {
      assert.equal(options.signal, signal);
      calls.push(action);
      assert.deepEqual(records.at(-1), { kind: 'evidence', index: calls.length, status: 'running', action });
      if (action.mode === 'scan') return report('scan', { scan: { candidates: [
        { eventId: 765, kind: 'NaN', resourceId: '42', x: 0, y: 0 },
      ] } });
      if (action.mode === 'frame') return report('frame', { actions: events });
      return report('draw', { event: { eventId: action.eventId }, pipeline: {} });
    },
    async record(step) { records.push(step); },
  });
  assert.equal(result.text, finalText);
  assert.equal(result.verdict.status, 'supported');
  assert.equal(calls.length, 18);
  assert.equal(records.length, 38);
  assert.deepEqual(result.steps, records.filter((_, index) => index % 2 === 1));
  assert.deepEqual(result.coverage.completedSteps, Array.from({ length: 18 }, (_, index) => index + 1));
  assert.equal(result.coverage.stopReason, 'repeatedSelector');
  assert.ok(!Object.hasOwn(result.coverage, 'budget'));
});

test('blocks equivalent selectors before replay, regardless of key order or native defaults', async () => {
  const original = { mode: 'pixel', x: 0, y: 1, resourceId: '0042', throughEventId: 8 };
  const alias = { sample: 0, slice: 0, mip: 0, eventId: 7, throughEventId: 8,
    resourceId: 'ResourceId::42', y: 1, x: 0, mode: 'pixel' };
  let attempts = 0;
  const result = await runDiagnosis({
    symptom: '画面异常',
    generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : attempts ? alias : original),
    collect: async () => {
      attempts++;
      return report('pixel', { resourceId: '42', x: 0, y: 1, history: [{ eventId: 8, passed: true }] });
    },
  });
  assert.equal(attempts, 1);
  assert.equal(result.coverage.stopReason, 'repeatedSelector');
});

test('ends when a distinct grounded query returns the same measured rows', async () => {
  const calls = [];
  let plans = 0;
  const result = await runDiagnosis({
    symptom: '画面异常',
    generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : [
      { mode: 'pixel', resourceId: '42', x: 1, y: 2, throughEventId: 8 },
      { mode: 'pixel', resourceId: '42', x: 1, y: 2 },
    ][plans++]),
    collect: async action => {
      calls.push(action);
      return action.mode === 'scan' ? report('scan') : report('pixel', { resourceId: '42', x: 1, y: 2,
        throughEventId: action.throughEventId, history: [{ eventId: 8, after: [0, 0, 0, 1] }] });
    },
  });
  assert.equal(plans, 2);
  assert.deepEqual(calls.map(action => action.mode), ['pixel', 'pixel', 'scan']); // One distinct host inventory fallback.
  assert.equal(result.coverage.stopReason, 'noNewEvidence');
  assert.deepEqual(result.coverage.completedSteps, [1, 2, 3]);
  assert.deepEqual(result.coverage.unavailableSteps, [3]);
});

test('rejects unrestricted requests, invalid selectors and a premature finish before collecting', async () => {
  const invalid = [
    { finish: true }, [], null, 1,
    { mode: 'scan', capture: 'C:/secret.rdc' }, { mode: 'scan', replayTarget: 'remote' },
    { mode: 'scan', access: 'admin' }, { mode: 'scan', baseline: {} },
    { mode: 'scan', maxTargets: 33 }, { mode: 'scan', maxEvents: 0 }, { mode: 'scan', maxEvents: '2' },
    { mode: '__proto__' }, { mode: 'toString' }, { mode: 'status' },
    { mode: 'frame', actionName: 'secret text' }, { mode: 'draw', eventId: '1' },
    { mode: 'draw', eventId: 0 }, { mode: 'draw', eventId: 1.5 }, { mode: 'draw', eventId: 0xffffffff },
    { mode: 'resource', resourceId: 'ResourceId::18446744073709551616' }, { mode: 'resource', resourceId: '0' },
    { mode: 'resource', resourceId: 81 }, { mode: 'resource', resourceId: '123\n' },
    { mode: 'resource' }, { mode: 'pixel', x: 1, y: 1 },
    { mode: 'pixel', x: 1, y: -1, eventId: 1 }, { mode: 'trace', eventId: 1, x: 1 },
    { mode: 'trace', eventId: 1, x: 1, y: 2, primitive: null }, { mode: 'frame', finish: true },
  ];
  for (const plan of invalid) {
    let work = 0;
    await assert.rejects(runDiagnosis({
      symptom: '画面异常',
      generate: async () => JSON.stringify(plan),
      collect: async () => { work++; }, record: async () => { work++; },
    }), { code: 'AI_PLAN' }, JSON.stringify(plan));
    assert.equal(work, 0);
  }
});

test('projects only verified structure, omits path-bearing symptoms and never leaks raw replay errors', async () => {
  const secret = 'C:\\secret-path\\capture-secret.rdc';
  const hidden = 'untrusted-string-from-capture';
  const records = [];
  const replay = [
    report('frame'),
    report('scan', { scan: { candidates: [{ kind: 'NaN', eventId: 8, resourceId: '42', x: 1, y: 2 }] } }),
    report('draw', { event: { eventId: 8, name: hidden, outputs: ['ResourceId::42', secret], flags: [hidden, 'Drawcall'] },
      pipeline: { bindings: [{ kind: 'colorTarget', resourceId: 'ResourceId::42', name: hidden }] } },
    { capture: secret, limitations: [hidden], adapter: { api: hidden } }),
    report('trace', { trace: { requested: { eventId: 8 }, status: 'complete', statesExamined: 4, complete: true, firstSignal: { stepIndex: 3, instruction: 25,
      classification: 'floatingPointNaNOrInf', source: { file: secret }, disassembly: hidden, opcode: hidden } } }),
  ];
  const outputs = [
    { mode: 'draw', eventId: 8 }, { mode: 'trace', eventId: 8, x: 1, y: 2 },
    { mode: 'resource', resourceId: '42' },
  ];
  const result = await runDiagnosis({
    symptom: `请查看 ${secret}`,
    async generate(prompt) {
      assert.ok(!prompt.includes(hidden) && !prompt.includes(secret) && !prompt.includes("capture-secret"));
      assert.equal(data(prompt).symptom, '');
      return JSON.stringify(isFinal(prompt) ? final() : outputs.shift() ?? finish);
    },
    async collect(action) {
      if (replay.length) return replay.shift();
      if (action.mode === 'scan') throw Object.assign(new Error(secret), { code: 'REPLAY_RESOURCE' });
      throw Object.assign(new Error(secret), { code: hidden });
    },
    async record(step) { records.push(step); },
  });
  assert.equal(result.steps[4].status, 'failed');
  assert.equal(result.steps[4].errorCode, undefined);
  assert.equal(result.steps.find(step => step.errorCode)?.errorCode, 'REPLAY_RESOURCE');
  assert.equal(result.steps[2].evidence.limitationCount, 1);
  assert.deepEqual(result.steps[2].evidence.event, { eventId: 8, flags: ['Drawcall'], outputs: ['ResourceId::42'] });
  assert.deepEqual(result.steps[3].evidence.trace.firstSignal, { stepIndex: 3, instruction: 25, classification: 'floatingPointNaNOrInf' });
  for (const value of [records, result]) assert.doesNotMatch(JSON.stringify(value), /capture-secret|untrusted-string/);
});

test('constrains dense reports and explicitly marks locally omitted list rows', async () => {
  const item = {
    eventId: 4294967294, fragmentIndex: 4294967294, before: Array(4).fill(Number.MAX_VALUE),
    after: Array(4).fill(Number.MAX_VALUE), shader: Array(4).fill(Number.MAX_VALUE),
    failures: ['sampleMasked', 'backfaceCulled', 'depthClipped', 'depthBoundsFailed', 'viewClipped', 'scissorClipped',
      'shaderDiscarded', 'depthTestFailed', 'stencilTestFailed', 'predicationSkipped'], directShaderWrite: true, passed: false,
  };
  const result = await runDiagnosis({
    symptom: '画面异常',
    async generate(prompt) {
      assert.ok(prompt.length < 45_000);
      return JSON.stringify(isFinal(prompt) ? final() : { mode: 'pixel', x: 0, y: 0, eventId: 1 });
    },
    async collect() { return report('pixel', { history: Array(1024).fill(item), historyComplete: true }); },
  });
  const { history } = result.steps[0].evidence;
  assert.ok(history.items.length > 1 && history.items.length < 20);
  assert.equal(history.total, 1024);
  assert.equal(history.omitted, 1024 - history.items.length);
});

test('settles cancellation after collection without issuing the next request or leaking cancellation reasons', async () => {
  const controller = new AbortController();
  const seen = [];
  let calls = 0;
  await assert.rejects(runDiagnosis({
    signal: controller.signal,
    generate: async () => { calls++; return '{"mode":"scan"}'; },
    collect: async () => { controller.abort(new Error('secret cancellation')); return report('scan'); },
    record: async step => { seen.push(step.status); },
  }), error => error.code === 'AI_CANCELLED' && !error.message.includes('secret'));
  assert.equal(calls, 0);
  assert.deepEqual(seen, ['running', 'cancelled']);
});

test('settles final model failures and does not forward rejected output or error text', async () => {
  const seen = [];
  let calls = 0;
  const result = await runDiagnosis({
    symptom: '画面异常',
    async generate() {
      if (++calls === 1) return '{"mode":"scan"}';
      throw new Error('secret provider response');
    },
    collect: async () => report('scan'),
    record: async step => { seen.push(step); },
  });
  assert.equal(result.conclusionStatus, 'modelUnavailable');
  assert.equal(result.steps[0].status, 'completed');
  assert.doesNotMatch(JSON.stringify(result), /secret/);
  assert.deepEqual(seen.at(-1), { index: 2, kind: 'final', status: 'failed' });
});

test('keeps evidence for invalid final JSON and unsupported verdict formats', async () => {
  for (const response of ['not JSON private-path', '{"text":"private-path"}',
    '{"text":"private-path","verdict":{"headline":"x","finding":"x","status":"unexpected"}}']) {
    let calls = 0; const journal = [];
    const result = await runDiagnosis({
      symptom: '画面异常',
      generate: async () => ['{"mode":"scan"}', response][calls++],
      collect: async () => report('scan'), record: async step => journal.push(step),
    });
    assert.equal(calls, 2);
    assert.equal(result.conclusionStatus, 'invalidFormat');
    assert.equal(result.verdict.status, 'inconclusive');
    assert.equal(result.coverage.attempted, 1);
    assert.equal(result.steps[0].status, 'completed');
    assert.equal(result.steps.at(-1).status, 'failed');
    assert.deepEqual(journal.at(-1), result.steps.at(-1));
    assert.ok(!JSON.stringify(result).includes('private-path'));
  }
});

test('first-pass local checks reach the final model only as bounded facts', async () => {
  let calls = 0;
  await runDiagnosis({ symptom: '画面异常', localInputs: { pdb: { state: 'checked', matchedPairs: 4, checkedPairs: 5, path: 'PRIVATE_PATH' },
    shaderCache: { state: 'encrypted', archives: 1, secret: 'PRIVATE_CONTENT' }, captureCallstacks: 'absent' },
    collect: async () => report('scan'), generate: async prompt => {
      assert.doesNotMatch(prompt, /PRIVATE_/);
      assert.deepEqual(data(prompt).localInputs, { pdb: { state: 'checked', matchedPairs: 4, checkedPairs: 5 },
        shaderCache: { state: 'encrypted', archives: 1 }, captureCallstacks: 'absent' });
      return ['{"mode":"scan"}',
        '{"text":"no result","verdict":{"headline":"none","finding":"not localized","status":"inconclusive"}}'][calls++];
    } });
  assert.equal(calls, 2);
});

test('does not dispatch replay when the preceding audit record fails', async () => {
  let collected = false;
  await assert.rejects(runDiagnosis({
    generate: async () => '{"mode":"frame"}',
    collect: async () => { collected = true; },
    record: async () => { throw new Error('secret journal path'); },
  }), error => error.code === 'AI_RECORD' && !error.message.includes('secret'));
  assert.equal(collected, false);
});

test('honors a specific symptom EID first and probes past a nominal draw and clean snapshot', async () => {
  const calls = [];
  const result = await runDiagnosis({
    symptom: 'EID 1760 的目标输出看起来异常',
    generate: async prompt => {
      assert.match(prompt, /before、shader、after/);
      assert.deepEqual(data(prompt).replayAttempts[0].action, { mode: 'draw', eventId: 1760 });
      return JSON.stringify(isFinal(prompt) ? final({ headline: '已观察到目标绑定', finding: '尚未定位像素异常。',
        status: 'observed', eventId: 1760, shaderResourceId: '00042', targetResourceId: '78', evidenceStep: 1 }) : finish);
    },
    collect: async action => {
      calls.push(action);
      switch (action.mode) {
        case 'draw': return report('draw', { event: { eventId: 1760 }, pipeline: {
          shaders: { Pixel: '42' }, bindings: [{ kind: 'colorTarget', resourceId: '78' }],
          blend: { alphaToCoverage: false, independentBlend: true, source: 'untrusted', targets: [
            { slot: 0, writeMask: 7, blendEnabled: false, logicOperationEnabled: true, source: 'untrusted' },
            { slot: -1, writeMask: 16, blendEnabled: 'true' },
          ] },
        } });
        case 'scan': return report('scan', { scan: { targetsScanned: 1, targets: [{ status: 'scanned', eventId: 1760,
          resourceId: '78', nonFinite: { NaN: 0, Infinity: 0 }, allColorChannelsZero: true }],
          coverage: { scope: 'explicitSnapshot', complete: true } } });
        case 'resource': return report('resource', { resource: { resourceId: '78' }, usagesComplete: false,
          usages: [{ eventId: 1760, usage: 'ColorTarget' }, { eventId: 1810, usage: 'PS_Resource' },
            { eventId: 1811, usage: 'private-name' }] });
      }
    },
  });
  assert.deepEqual(calls.map(a => [a.mode, a.eventId, a.resourceId]), [
    ['draw', 1760, undefined], ['scan', 1760, 'ResourceId::78'], ['resource', undefined, 'ResourceId::78'],
  ]);
  assert.deepEqual(result.verdict, { headline: '已观察到目标绑定', finding: '尚未定位像素异常。', status: 'observed',
    eventId: 1760, shaderResourceId: 'ResourceId::42', targetResourceId: 'ResourceId::78', evidenceStep: 1 });
  assert.deepEqual(result.steps[0].evidence.pipeline.blend, { alphaToCoverage: false, independentBlend: true,
    targets: { total: 2, omitted: 0, items: [{ slot: 0, writeMask: 7, blendEnabled: false, logicOperationEnabled: true }, {}] } });
  assert.deepEqual(result.steps[2].evidence.usages.items, [
    { eventId: 1760, usage: 'ColorTarget' }, { eventId: 1810, usage: 'PS_Resource' }, { eventId: 1811 },
  ]);
  assert.deepEqual(result.coverage, { attempted: 3, completedSteps: [1, 2, 3], failedSteps: [],
    timeoutSteps: [], finalPresentKnown: false, finalChainChecked: false,
    unavailableSteps: [], limitedSteps: [3], anomalySteps: [], stopReason: 'groundedFollowUpExhausted' });
});

test('uses frame then a bounded scan without a final target and will not draw an arbitrary EID', async () => {
  const calls = [];
  const result = await runDiagnosis({
    generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : { mode: 'draw', eventId: 42 }),
    collect: async action => {
      calls.push(action);
      return report('scan', { scan: { targetsScanned: 1, coverage: { scope: 'recordedTextureWrites', complete: true } } });
    },
  });
  assert.deepEqual(calls, [{ mode: 'frame' }, { mode: 'scan', maxEvents: 32, maxTargets: 32 }]);
  assert.deepEqual(result.coverage.anomalySteps, []);
  assert.equal(result.verdict.status, 'inconclusive');
});

test('uses typed pixel evidence, not an echoed cutoff, to endorse a supported finding', async () => {
  for (const eventId of [4, 5]) {
    const calls = [];
    const result = await runDiagnosis({
      symptom: '画面异常',
      generate: async prompt => JSON.stringify(isFinal(prompt)
        ? final({ eventId, evidenceStep: 2, targetResourceId: '9', status: 'supported' })
        : calls.length === 0 ? { mode: 'scan' } : finish),
      collect: async action => {
        calls.push(action);
        if (action.mode === 'scan' && action.eventId === undefined) return report('scan', { scan: { candidates: [{ kind: 'NaN', eventId: 5,
          x: 1, y: 2, mip: 1, slice: 3, sample: 0, resourceId: '9' }] } });
        if (action.mode === 'pixel') return report('pixel', { throughEventId: 5, resourceId: '9',
          history: [{ eventId: 4, after: ['NaN'] }] });
        return report(action.mode);
      },
    });
    assert.deepEqual(calls[1], { mode: 'pixel', x: 1, y: 2, throughEventId: 5, mip: 1, slice: 3, sample: 0, resourceId: 'ResourceId::9' });
    assert.deepEqual(result.coverage.anomalySteps, [1, 2]);
    if (eventId === 5) {
      assert.equal(result.verdict.status, 'inconclusive');
      assert.deepEqual(Object.keys(result.verdict).sort(), ['finding', 'headline', 'status']);
    } else {
      assert.deepEqual(result.verdict.anomaly, { kind: 'NaN', source: 'after' });
      assert.equal(result.verdict.status, 'supported');
      assert.equal(result.verdict.eventId, 4);
    }
  }
});

test('downgrades mismatched roles, unrelated steps, false event lookups, and failed replays', async () => {
  const replays = [
    report('frame', { expectedActionLookup: { eventId: 99, present: false },
      actions: [7, 8, 9].map(eventId => ({ eventId, flags: ['Drawcall'] })) }),
    report('draw', { event: { eventId: 7 }, pipeline: { shaders: { Pixel: '80' }, bindings: [
      { kind: 'readOnly', resourceId: '81' }, { kind: 'colorTarget', resourceId: '82', viewId: '83' },
    ] } }),
    report('draw', { event: { eventId: 8 }, pipeline: { shaders: { Pixel: '85' }, bindings: [
      { kind: 'colorTarget', resourceId: '84' },
    ] } }),
    report('draw', { event: { eventId: 9 }, pipeline: {} }, { error: { message: 'replay failed' } }),
  ];
  const invalid = [
    { eventId: 99 }, { eventId: 7, shaderResourceId: '82' }, { eventId: 7, targetResourceId: '81' },
    { eventId: 7, targetResourceId: '83' }, { eventId: 7, targetResourceId: '84' },
    { eventId: 7, evidenceStep: 3 }, { eventId: 9, evidenceStep: 4 }, { evidenceStep: 5 },
    { status: 'supported', evidenceStep: 1 }, { status: 'supported' },
  ];
  for (const fields of invalid) {
    const answers = [{ mode: 'frame', expectedEventId: 99 }, { mode: 'draw', eventId: 7 },
      { mode: 'draw', eventId: 8 }, { mode: 'draw', eventId: 9 }, { finish: true },
    ];
    let index = 0;
    const result = await runDiagnosis({
      symptom: '画面有问题',
      generate: async prompt => JSON.stringify(isFinal(prompt) ? { ...final(fields), text: 'unsupported assertion' } : answers.shift() ?? finish),
      collect: async action => replays[index++] ?? report(action.mode),
    });
    assert.deepEqual(result.steps.slice(0, 4).map(step => step.action.mode), ['frame', 'draw', 'draw', 'draw']);
    assert.deepEqual(Object.keys(result.verdict).sort(), ['finding', 'headline', 'status'], JSON.stringify(fields));
    assert.equal(result.verdict.status, 'inconclusive');
    assert.doesNotMatch(result.text, /unsupported assertion/);
  }
});

test('falls back to bounded scan when inventory has no verified EID', async () => {
  const calls = [];
  const answers = [final()];
  const result = await runDiagnosis({
    generate: async () => JSON.stringify(answers.shift()),
    collect: async action => {
      calls.push(action);
      return action.mode === 'frame'
        ? report('frame', { expectedActionLookup: { eventId: 71, present: false } })
        : report('scan', { scan: { coverage: { complete: false } } });
    },
  });
  assert.deepEqual(calls, [{ mode: 'frame' }, { mode: 'scan', maxEvents: 32, maxTargets: 32 }]);
  assert.equal(result.verdict.status, 'inconclusive');
});

test('widens a clean but event-capped scan before concluding that the probe is exhausted', async () => {
  const calls = [];
  const result = await runDiagnosis({
    symptom: '画面异常',
    generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : calls.length === 0
      ? { mode: 'scan', maxEvents: 1 } : finish),
    collect: async action => {
      calls.push(action);
      return report('scan', { scan: { targetsScanned: 1, coverage: { complete: action.maxEvents === 32,
        reasons: action.maxEvents === 1 ? ['maxEvents', 'private-name'] : [] } } });
    },
  });
  assert.deepEqual(calls.map(action => action.maxEvents), [1, 32]);
  assert.deepEqual(result.coverage.limitedSteps, [1]);
  assert.deepEqual(result.steps[0].evidence.scan.coverage.reasons, ['maxEvents']);
  assert.deepEqual(result.coverage.anomalySteps, []);
});

test('checks the requested EID when an exact draw is unavailable, never substituting an early draw', async () => {
  const calls = [];
  const result = await runDiagnosis({
    symptom: '事件编号：1760 可能异常',
    generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : finish),
    collect: async action => {
      calls.push(action);
      if (action.mode === 'draw') return report('draw', {}, { error: { code: 'REPLAY_TIMEOUT', message: 'private' } });
      if (action.mode === 'frame') return report('frame', { actions: [{ eventId: 9, flags: ['Drawcall'] }],
        expectedActionLookup: { eventId: 1760, present: false } });
      return report('scan', { scan: { targetsScanned: 0, coverage: { complete: false, reasons: ['noTargets'] } } });
    },
  });
  assert.deepEqual(calls, [{ mode: 'draw', eventId: 1760 }, { mode: 'frame', expectedEventId: 1760 }]);
  assert.equal(result.steps[0].errorCode, 'REPLAY_TIMEOUT');
  assert.deepEqual(result.coverage.failedSteps, [1]);
  assert.deepEqual(result.coverage.timeoutSteps, [1]);
  assert.deepEqual(result.coverage.unavailableSteps, []);
  assert.equal(result.verdict.status, 'inconclusive');
});

test('supports only classified trace signals with actual examined states', async () => {
  for (const [classification, statesExamined, supported] of [
    ['unsignedIntegerDivideByZero', 2, true], ['floatingPointNaNOrInf', 2, true],
    ['unresolved', 2, false], ['floatingPointNaNOrInf', 0, false],
  ]) {
    const result = await runDiagnosis({
      symptom: '画面异常',
      generate: async prompt => JSON.stringify(isFinal(prompt)
        ? final({ evidenceStep: 1, status: 'supported', eventId: 8 })
        : data(prompt).replayAttempts.length ? finish : { mode: 'trace', eventId: 8, x: 0, y: 0 }),
      collect: async action => action.mode === 'trace' ? report('trace', { trace: {
        requested: { eventId: 8 }, status: 'truncated', complete: false, statesExamined,
        firstSignal: { classification, stepIndex: 1 },
      } }) : report(action.mode),
    });
    assert.equal(result.verdict.status, supported ? 'supported' : 'inconclusive');
    assert.deepEqual(result.coverage.anomalySteps, supported ? [1] : []);
    if (supported) assert.deepEqual(result.verdict.anomaly, { kind: classification, source: 'traceSignal' });
  }
});

test('starts at the verified final writer, skips unrelated events, then samples the active Pixel input', async () => {
  const calls = [], records = [];
  const exact = (eventId, resourceId) => ({ mode: 'scan', eventId, resourceId: `ResourceId::${resourceId}`, maxEvents: 1, maxTargets: 1 });
  const result = await runDiagnosis({
    generate: async prompt => {
      assert.doesNotMatch(prompt, /native-private/);
      return JSON.stringify(isFinal(prompt) ? final() : { mode: 'scan' }); // Cannot widen once the final resource is known.
    },
    async record(step) { records.push(step); },
    async collect(action) {
      calls.push(action);
      if (action.mode === 'frame') return report('frame', {
        actions: [{ eventId: 15, flags: ['Drawcall'] }],
        finalPresent: { eventId: 9702, resourceId: '841', writesComplete: true, name: 'native-private', writes: [
          { eventId: 19, usage: 'PS_Resource' }, { eventId: 12, usage: 'Clear' },
          { eventId: 9699, usage: 'ColorTarget', sourceResourceId: '99', name: 'native-private' },
          { eventId: 9702, usage: 'ColorTarget' },
        ] },
      });
      if (action.mode === 'draw') return report('draw', { event: { eventId: action.eventId, flags: ['Drawcall'], outputs: ['841'] },
        pipeline: { bindingsComplete: true, bindings: [
          { kind: 'readOnly', stage: 'Pixel', staticallyUnused: true, resourceId: '999' },
          { kind: 'readOnly', stage: 'Pixel', staticallyUnused: false, resourceId: '7206' },
        ] } });
      if (action.mode === 'resource') return report('resource', { resource: { resourceId: '7206', texture: { width: 1920 } },
        usagesComplete: true, usages: [{ eventId: 4729, usage: 'ColorTarget' }, { eventId: 9542, usage: 'Clear' },
          { eventId: 9680, usage: 'ColorTarget' }, { eventId: 9699, usage: 'PS_Resource' }] });
      if (action.resourceId === 'ResourceId::841') return report('scan', { scan: { targetsScanned: 0,
        coverage: { scope: 'explicitSnapshot', complete: false, reasons: ['unsupportedFormat'] } } });
      return report('scan', { scan: { targetsScanned: 1, texelsScanned: 2196480,
        coverage: { scope: 'explicitSnapshot', eventId: action.eventId, resourceId: '7206', complete: true } } });
    },
  });
  assert.deepEqual(calls, [{ mode: 'frame' }, { mode: 'draw', eventId: 9699 }, exact(9699, 841),
    { mode: 'resource', resourceId: 'ResourceId::7206' }, exact(9699, 7206),
    { mode: 'draw', eventId: 9680 }, exact(9680, 7206)]);
  assert.deepEqual(result.provenance.edges.map(edge => edge.kind), ['presentWriter', 'shaderInput', 'priorWriter']);
  assert.deepEqual(result.provenance.edges[2].evidenceSteps, [2, 4]);
  assert.deepEqual(result.steps, records.filter(step => step.status !== 'running'));
  assert.deepEqual(result.steps[0].evidence.finalPresent, { eventId: 9702, resourceId: 'ResourceId::841', writesComplete: false, latestWriteComplete: true,
    writes: { total: 4, omitted: 2, complete: false, items: [
      { eventId: 9699, usage: 'ColorTarget' }, { eventId: 12, usage: 'Clear' },
    ] } });
  assert.equal(result.coverage.finalPresentKnown, true);
  assert.equal(result.coverage.finalChainChecked, true);
  assert.deepEqual(result.coverage.unavailableSteps, [3]);
  assert.deepEqual(result.coverage.anomalySteps, []);
  assert.equal(result.verdict.status, 'inconclusive');
});

test('records timeout gaps without substituting an unrelated older Present writer', async () => {
  for (const thrown of [false, true]) {
    const calls = [];
    const result = await runDiagnosis({
      generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : { mode: 'scan', eventId: 24, resourceId: '9' }),
      async collect(action) {
        calls.push(action);
        if (action.mode === 'frame') return report('frame', { finalPresent: { eventId: 25, resourceId: '9', writesComplete: true,
          writes: [{ eventId: 24, usage: 'ColorTarget' }, { eventId: 23, usage: 'ColorTarget' }] } });
        if (action.mode === 'draw') return report('draw', { event: { eventId: action.eventId, flags: ['Drawcall'],
          outputs: action.eventId === 24 ? ['8'] : ['9'] }, pipeline: {} });
        if (action.eventId === 24) {
          const error = Object.assign(new Error('private replay timeout'), { code: 'REPLAY_TIMEOUT' });
          if (thrown) throw error;
          return report('scan', {}, { error });
        }
        return report('scan', { scan: { targetsScanned: 1, coverage: { scope: 'explicitSnapshot', complete: true } } });
      },
    });
    assert.deepEqual(calls.map(a => [a.mode, a.eventId, a.maxEvents, a.maxTargets]), [
      ['frame'], ['draw', 24], ['scan', 24, 1, 1],
    ].map(row => [...row, ...Array(4 - row.length).fill(undefined)]));
    assert.deepEqual(result.coverage.completedSteps, [1, 2]);
    assert.ok(result.provenance.gaps.some(gap => gap.code === 'replayTimeout' && gap.evidenceStep === 3));
    assert.deepEqual(result.coverage.timeoutSteps, [3]);
    assert.deepEqual(result.coverage.failedSteps, [3]);
    assert.equal(result.coverage.finalPresentKnown, true);
    assert.equal(result.coverage.finalChainChecked, false); // A different/earlier draw does not confirm the latest producer.
    assert.doesNotMatch(JSON.stringify(result), /private replay timeout/);
  }
});

test('uses user pixel coordinates on the final output and does not mistake a transfer for a checked draw', async () => {
  const calls = [];
  const result = await runDiagnosis({
    symptom: '像素 (7, 8) 的 shader 结果异常',
    generate: async prompt => JSON.stringify(isFinal(prompt) ? final() : finish),
    collect: async action => {
      calls.push(action);
      return action.mode === 'frame' ? report('frame', { finalPresent: { eventId: 106, resourceId: '8', writesComplete: true,
        writes: [{ eventId: 105, usage: 'ResolveDst', sourceResourceId: '7' }] } }) : report(action.mode);
    },
  });
  assert.deepEqual(calls, [{ mode: 'frame' }, { mode: 'pixel', x: 7, y: 8, resourceId: 'ResourceId::8', throughEventId: 105 },
    { mode: 'scan', eventId: 105, resourceId: 'ResourceId::8', maxEvents: 1, maxTargets: 1 },
    { mode: 'resource', resourceId: 'ResourceId::7' }]);
  assert.deepEqual(result.provenance.edges.map(edge => edge.kind), ['presentWriter', 'transferSource']);
  assert.ok(result.provenance.gaps.some(gap => gap.code === 'usageUnavailable'));
  assert.equal(result.coverage.finalPresentKnown, true);
  assert.equal(result.coverage.finalChainChecked, false);
});
