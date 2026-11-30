import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTroubleshootingPrompt } from '../troubleshooting-prompt.mjs';

test('includes actual check results and pixel stages without paths, model prose, or image bytes', () => {
  const prompt = buildTroubleshootingPrompt({ paths: { pdb: 'D:/Symbol Dir', shaderCache: 'D:/cache.7z' },
    captureCallstacks: 'absent',
    localInputs: { pdb: { state: 'checked', matchedPairs: 0, partial: true }, shaderCache: { state: 'encrypted' } },
    result: { verdict: { status: 'supported', anomaly: { kind: 'NaN', source: 'after' }, eventId: 42 },
      text: 'do not copy model prose', visual: { base64: 'do not copy image' },
      steps: [{ index: 1, kind: 'evidence', action: { mode: 'pixel' }, status: 'completed',
        evidence: { resourceId: 'ResourceId::24', x: 0, y: 1, history: { items: [{ eventId: 42, before: [0], shader: [0], after: ['NaN'] }] } } }] },
  });
  for (const text of ['抓帧未录制调用栈', '"before"', '"shader"', '"after"'])
    assert.ok(prompt.includes(text), text);
  assert.doesNotMatch(prompt, /do not copy|D:\/|PDB|Shader Cache|matchedPairs|encrypted/);
});

test('bound shader display requires exact anomaly event and resource and is not called a function', () => {
  const result = { verdict: { status: 'supported', anomaly: { kind: 'NaN' }, eventId: 42, targetResourceId: 'ResourceId::24' } };
  const targetVisual = { kind: 'target', eventId: 42, resourceId: 'ResourceId::24', pixelShader: { resourceId: 'ResourceId::17', name: 'c3/gamma' } };
  assert.match(buildTroubleshootingPrompt({ result, targetVisual }), /c3\/gamma/);
  assert.doesNotMatch(buildTroubleshootingPrompt({ result, targetVisual: { ...targetVisual, eventId: 43 } }), /c3\/gamma/);
});

test('preserves every collected step in the local follow-up text', () => {
  const result = { verdict: { status: 'inconclusive' }, steps: Array.from({ length: 15 }, (_, i) => ({
    kind: 'evidence', index: i + 1, action: { mode: 'draw', eventId: i + 101 }, status: 'failed',
  })) };
  const prompt = buildTroubleshootingPrompt({ result });
  assert.match(prompt, /"step": 15/);
  assert.match(prompt, /"requestedEvent": 115/);
});

test('no valid diagnosis has no prompt; unresolved diagnosis does not become a confirmed anomaly', () => {
  assert.equal(buildTroubleshootingPrompt({ result: {} }), null);
  assert.equal(buildTroubleshootingPrompt({ result: { verdict: { status: 'supported' } } }), null);
  const prompt = buildTroubleshootingPrompt({ result: { verdict: { status: 'inconclusive' } } });
  assert.match(prompt, /不等于没有故障/);
  assert.doesNotMatch(prompt, /已测得异常信号/);
});
