import assert from 'node:assert/strict';
import test from 'node:test';
import { runDiagnosis } from '../ai-diagnosis.mjs';

const emptyFrame = { mode: 'frame', schemaVersion: 1, limitations: [], evidence: { actions: [] } };

test('a failed first model request starts bounded local frame evidence without retrying the provider', async () => {
  const actions = [];
  let requests = 0;
  const result = await runDiagnosis({
    symptom: 'the output looks wrong',
    async generate() { requests++; throw new Error('private provider diagnostics'); },
    async collect(action) {
      actions.push(action.mode);
      return action.mode === 'frame' ? emptyFrame : { ...emptyFrame, mode: action.mode, evidence: {} };
    },
  });
  assert.equal(requests, 1);
  assert.equal(actions[0], 'frame');
  assert.equal(result.conclusionStatus, 'modelUnavailable');
  assert.equal(result.verdict.status, 'inconclusive');
  assert.ok(result.coverage.completedSteps.includes(1));
  assert.doesNotMatch(JSON.stringify(result), /private provider/);
});

test('a model failure after a local probe preserves the evidence and sanitized final status', async () => {
  const journal = [];
  const result = await runDiagnosis({
    async generate() { throw new Error('C:\\private\\provider.log'); },
    async collect() { return emptyFrame; },
    record(step) { journal.push(step); },
  });
  assert.equal(result.conclusionStatus, 'modelUnavailable');
  assert.deepEqual(result.steps.filter(step => step.kind === 'evidence' && step.status === 'completed'),
    journal.filter(step => step.kind === 'evidence' && step.status === 'completed'));
  assert.equal(result.steps.at(-1).kind, 'final');
  assert.equal(result.steps.at(-1).status, 'failed');
  assert.doesNotMatch(JSON.stringify(result), /provider[.]log/);
});

test('malformed planning after a probe preserves evidence, and timing stays local', async () => {
  const prompts = [];
  const result = await runDiagnosis({
    symptom: 'unexpected output',
    async generate(prompt) { prompts.push(prompt); return prompts.length === 1 ? '{"mode":"frame"}' : 'invalid model text'; },
    async collect(action) { return { ...emptyFrame, mode: action.mode,
      evidence: action.mode === 'frame' ? { actions: [{ eventId: 1, flags: ['Drawcall'] }] } : {},
      timings: { schemaVersion: 1, host: { totalMs: 30 }, phases: { open: { ms: 20, calls: 1 } } },
    }; },
  });
  assert.equal(prompts.length, 2);
  assert.equal(result.conclusionStatus, 'invalidFormat');
  assert.equal(result.steps[0].timings.phases.open.ms, 20);
  assert.doesNotMatch(prompts[1], /totalMs|timings/);
  assert.doesNotMatch(JSON.stringify(result), /invalid model text/);
});

test('model journal failures still fail closed rather than becoming a provider fallback', async () => {
  let collected = false;
  await assert.rejects(runDiagnosis({
    symptom: 'unexpected output',
    async generate() { throw Object.assign(new Error('private journal detail'), { code: 'AI_RECORD' }); },
    async collect() { collected = true; return emptyFrame; },
  }), error => error.code === 'AI_RECORD' && !error.message.includes('private'));
  assert.equal(collected, false);
});
