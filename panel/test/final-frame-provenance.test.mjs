import test from 'node:test';
import assert from 'node:assert/strict';
import { runDiagnosis } from '../ai-diagnosis.mjs';

const id = n => `ResourceId::${n}`;
const report = (mode, evidence = {}) => ({ schemaVersion: 1, mode, evidence });
const present = (writes, metadata = {}) => report('frame', { finalPresent: {
  eventId: 100, resourceId: id(1), writes, writesComplete: true, ...metadata,
} });
const write = (eventId, usage, source) => ({ eventId, usage, ...(source && { sourceResourceId: id(source) }) });
const transfer = (eventId, source, destination) => report('draw', { event: {
  eventId, flags: ['Copy'], copySource: id(source), copyDestination: id(destination),
}, pipeline: {} });
const draw = (eventId, output, inputs) => report('draw', {
  event: { eventId, flags: ['Drawcall'], outputs: [id(output)] },
  pipeline: { bindingsComplete: true, bindings: inputs.map(([resource, slot, mip = 0]) => ({ kind: 'readOnly', stage: 'Pixel',
    staticallyUnused: false, resourceId: id(resource), slot, firstMip: mip, firstSlice: 0,
  })) },
});
const usage = (resourceId, usages, usagesComplete = true) => report('resource', { resource: { resourceId, texture: {} }, usages, usagesComplete });
const snapshot = ({ eventId, resourceId }, kind) => report('scan', { scan: { targetsScanned: 1,
  coverage: { scope: 'explicitSnapshot', complete: true },
  targets: [{ eventId, resourceId, mip: 0, slice: 0, sample: 0, status: 'scanned', nonFinite: kind && { [kind]: 1 } }],
  candidates: kind ? [{ eventId, resourceId, mip: 0, slice: 0, sample: 0, x: 2, y: 3, kind }] : [],
} });
async function diagnose(collect, symptom) {
  const calls = [];
  let finalPayload;
  const result = await runDiagnosis({
    symptom,
    async generate(prompt) {
      finalPayload = JSON.parse(prompt.split('\n').at(-1));
      assert.ok(finalPayload.coverage, 'grounded final-frame route must not request planning');
      return JSON.stringify({ text: 'Measured evidence', verdict: { headline: 'Gaps', finding: 'Missing mappings', status: 'inconclusive' } });
    },
    async collect(action) { calls.push(action); return collect(action); },
  });
  assert.deepEqual(result.provenance, finalPayload.provenance);
  return { ...result, calls };
}

test('follows Present through a copy, a shader input and a prior compute writer without remapping the user pixel', async () => {
  const { calls, provenance } = await diagnose(action => {
    const { mode, eventId, resourceId } = action;
    if (mode === 'frame') return present([write(99, 'CopyDst', 2)]);
    if (mode === 'pixel') return report('pixel', { resourceId, x: 7, y: 8, mip: 0, slice: 0, sample: 0,
      historyComplete: true, history: [{ eventId: 99, passed: true, before: ['-Infinity'], after: ['NaN'] }],
    });
    if (mode === 'draw' && eventId === 90) return draw(90, 2, [[3, 5, 2]]);
    if (mode === 'draw' && eventId === 80) return report('draw', { event: { eventId, flags: ['Dispatch'] },
      pipeline: { bindingsComplete: true, bindings: [{ kind: 'readWrite', stage: 'Compute', staticallyUnused: false, resourceId: id(3) }] },
    });
    if (mode === 'draw' && eventId === 94) return transfer(94, 2, 19);
    if (mode === 'resource') return resourceId === id(2)
      ? usage(resourceId, [write(90, 'ColorTarget'), write(94, 'Copy'), write(99, 'Copy')])
      : usage(resourceId, [write(90, 'PS_Resource'), write(80, 'CS_RWResource'), write(95, 'Clear')]);
    if (mode === 'scan') return snapshot(action, resourceId === id(2) && eventId === 99 ? 'Infinity' : undefined);
    throw new Error(`Unexpected action ${JSON.stringify(action)}`);
  }, '像素 (7, 8) 的 shader 异常');
  assert.deepEqual(calls.filter(action => action.mode === 'pixel').map(action => action.resourceId), [id(1)]);
  assert.deepEqual(provenance.edges.map(({ kind, from, to }) => [kind, from.eventId, from.resourceId, to.eventId, to.resourceId]), [
    ['presentWriter', 100, id(1), 99, id(1)], ['transferSource', 99, id(1), 99, id(2)],
    ['priorWriter', 99, id(2), 90, id(2)], ['shaderInput', 90, id(2), 90, id(3)], ['priorWriter', 90, id(3), 80, id(3)],
  ]);
  assert.ok(provenance.edges[2].evidenceSteps.some(n => calls[n - 1].eventId === 94));
  assert.deepEqual(provenance.edges[3].binding, { stage: 'Pixel', slot: 5, firstMip: 2, firstSlice: 0 });
  assert.ok(!calls.some(action => action.mode === 'scan' && action.eventId === 90 && action.resourceId === id(3)));
  assert.deepEqual(provenance.observations.map(({ role, kind, resourceId, source }) => [role, kind, resourceId, source]), [
    ['output', 'NaN', id(1), 'pixelAfter'], ['input', 'Infinity', id(2), 'scanTarget'], ['input', 'Infinity', id(2), 'scanCandidate'],
  ]);
  assert.deepEqual(provenance.observations.map(({ x, y }) => [x, y]), [[7, 8], [undefined, undefined], [2, 3]]);
  assert.deepEqual(provenance.gaps.map(gap => [gap.code, gap.resourceId]), [['inputViewNotScanned', id(3)]]);
});

test('reports partial and same-event writes as gaps and stops at prior clear rather than substituting older draws', async () => {
  const { calls, provenance } = await diagnose(action => {
    const { mode, eventId, resourceId } = action;
    if (mode === 'frame') return present([write(99, 'ColorTarget')]);
    if (mode === 'draw') return draw(99, 1, [[3, 2], [4, 1], [2, 0]]);
    if (mode === 'scan') return snapshot(action);
    if (resourceId === id(2)) return usage(resourceId, [write(80, 'ColorTarget')], false);
    if (resourceId === id(4)) return usage(resourceId, [write(99, 'PS_RWResource'), write(70, 'ColorTarget')]);
    return usage(resourceId, [write(80, 'ColorTarget'), write(90, 'Clear')]);
  });
  assert.deepEqual(provenance.gaps.map(gap => [gap.code, gap.resourceId]), [
    ['usageIncomplete', id(2)], ['sameEventWrite', id(4)], ['writerBoundary', id(3)],
  ]);
  assert.deepEqual(calls.filter(action => action.mode === 'scan').map(({ eventId, resourceId }) => [eventId, resourceId]), [
    [99, id(1)], [99, id(3)], [90, id(3)],
  ]);
  assert.deepEqual(provenance.nodes.map(({ eventId, usage }) => [eventId, usage]), [[99, 'ColorTarget'], [90, 'Clear']]);
});

test('does not guess a writer when latest Present rows are truncated or ambiguous', async () => {
  for (const [items, metadata, code] of [
    [[write(99, 'ColorTarget')], { writesComplete: false, latestWriteComplete: false }, 'latestPresentWriterUnverified'],
    [[write(99, 'ColorTarget'), write(99, 'Clear')], {}, 'ambiguousPresentWriter'],
    [Array.from({ length: 17 }, () => write(99, 'ColorTarget')), {}, 'latestPresentWriterUnverified'],
    [[write(99, 'ColorTarget'), write(99, 'unknown usage')], {}, 'latestPresentWriterUnverified'],
  ]) {
    const { calls, provenance } = await diagnose(() => present(items, metadata));
    assert.deepEqual(calls, [{ mode: 'frame' }]);
    assert.deepEqual(provenance.edges, []);
    assert.ok(provenance.gaps.some(item => item.code === code));
  }
});

test('bounds grounded replay work even when all writer branches fan out', async () => {
  const callsByResource = new Map();
  const { calls, provenance } = await diagnose(action => {
    const { mode, eventId, resourceId } = action;
    if (mode === 'frame') return present([write(99, 'ColorTarget')]);
    if (mode === 'draw') {
      const output = eventId === 99 ? 1 : Number(callsByResource.get(eventId).split('::')[1]);
      return draw(eventId, output, [1, 2, 3, 4].map(slot => [output * 10 + slot, slot]));
    }
    if (mode === 'scan') return snapshot(action);
    const producer = 98 - callsByResource.size;
    callsByResource.set(producer, resourceId);
    return usage(resourceId, [write(producer, 'ColorTarget')]);
  });
  assert.equal(calls.length, 21);
  assert.ok(provenance.gaps.some(item => item.code === 'replayLimit'));
  assert.ok(provenance.gaps.some(item => item.code === 'inputLimit'));
  assert.ok(new Set(calls.map(action => JSON.stringify(action))).size === calls.length);
});
