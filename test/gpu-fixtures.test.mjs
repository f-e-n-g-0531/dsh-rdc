import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { contrastFingerprint, loadFixtures, verifyCase } from '../scripts/ci/test-gpu.mjs';
import { diagnose } from '../src/diagnosis.mjs';

const point = { resourceId: '123', x: 1, y: 2, mip: 0, slice: 0, sample: 0, throughEventId: 8 };
const input = { capture: 'test.rdc', mode: 'pixel', ...point, eventId: 8 };
const bytes = 'unit test placeholder, not a GPU capture';
const captureSha256 = createHash('sha256').update(bytes).digest('hex');
const contrast = { fragmentIndex: 1, field: 'shader', index: 1, captureSha256 };
const testCase = { id: 'contrast', expect: 'business-nan-contrast', input, contrast };

function report(vendor, shader, overrides = {}) {
  return { schemaVersion: 1, mode: 'pixel', adapter: { vendor, degraded: false }, limitations: [], evidence: {
    ...point, resourceId: 'ResourceId::123', historyComplete: true,
    history: [{ eventId: input.eventId, fragmentIndex: contrast.fragmentIndex, shader }], ...overrides,
  } };
}

test('AMD requires the exact NaN observation and confirmed finding', () => {
  const observed = report('AMD', [0, 'NaN']);
  assert.doesNotThrow(() => verifyCase(testCase, observed, diagnose, 'AMD'));
  for (const shader of [[0, 'Infinity'], ['NaN', 0], [0, 0]]) {
    assert.throws(() => verifyCase(testCase, report('AMD', shader), diagnose, 'AMD'), /requires observed NaN/);
  }
  const wrongFragment = () => {
    const result = diagnose(observed, input);
    result.findings[0].evidence.fragmentIndex++;
    return result;
  };
  assert.throws(() => verifyCase(testCase, observed, wrongFragment, 'AMD'), /confirmed NaN diagnosis/);
  assert.throws(() => verifyCase(testCase, observed, diagnose, 'NVIDIA'), /Observed replay adapter/);
});

test('NVIDIA must observe a finite number at the same complete pixel history point', () => {
  assert.doesNotThrow(() => verifyCase(testCase, report('NVIDIA', ['NaN', 0]), diagnose, 'NVIDIA'));
  for (const value of ['NaN', 'Infinity', '0', null]) {
    assert.throws(() => verifyCase(testCase, report('NVIDIA', [0, value]), diagnose, 'NVIDIA'), /finite number/);
  }
  assert.throws(() => verifyCase(testCase, report('NVIDIA', []), diagnose, 'NVIDIA'), /was not observed/);
  const wrongEvent = { history: [{ eventId: 7, fragmentIndex: 1, shader: [0, 0] }] };
  for (const invalid of [{ history: [] }, wrongEvent, { x: 0 }, { historyComplete: false }]) {
    assert.throws(() => verifyCase(testCase, report('NVIDIA', [0, 0], invalid), diagnose, 'NVIDIA'), /Contrast|contrast/);
  }
});

test('optional contrast leaves mandatory cases in force and binds bytes, candidate and location', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-rdc-gpu-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const manifest = join(dir, 'manifest.json');
  await writeFile(join(dir, input.capture), bytes);
  await writeFile(join(dir, 'copy.rdc'), bytes);
  const pixel = ['pixel-non-finite', 'pixel-depth-rejected', 'pixel-overwrite', 'normal'].map(expect => ({
    id: expect, expect, input: { ...input, throughEventId: 9 },
  }));
  const draw = { id: 'binding', expect: 'wrong-binding', input: { capture: input.capture, mode: 'draw',
    eventId: 8, expectedResourceId: '123', binding: { kind: 'colorTarget', slot: 0 } } };
  const required = [...pixel, draw];
  const save = (vendor, cases) => writeFile(manifest, JSON.stringify({ schemaVersion: 1, vendor, cases }));
  await save('AMD', required);
  assert.equal((await loadFixtures(manifest, 'AMD')).cases.length, 5);
  await save('AMD', [...required.slice(1), testCase]);
  await assert.rejects(loadFixtures(manifest, 'AMD'), /Missing required fixture cases: pixel-non-finite/);
  await save('AMD', [...required, { ...testCase, input: { ...input, mip: undefined } }]);
  await assert.rejects(loadFixtures(manifest, 'AMD'), /requires explicit mip/);
  await save('AMD', [...required, testCase]);
  const amd = (await loadFixtures(manifest, 'AMD')).cases.at(-1);
  await save('NVIDIA', [...required, { ...testCase, id: 'copy', input: { ...input, capture: 'copy.rdc' } }]);
  const nvidia = (await loadFixtures(manifest, 'NVIDIA')).cases.at(-1);
  const candidate = '1'.repeat(128);
  const pair = await contrastFingerprint(amd, dir, candidate);
  assert.equal(pair, await contrastFingerprint(nvidia, dir, candidate));
  assert.notEqual(pair, await contrastFingerprint(nvidia, dir, '2'.repeat(128)));
  assert.notEqual(pair, await contrastFingerprint({ ...nvidia, input: { ...nvidia.input, x: 5 } }, dir, candidate));
  await writeFile(join(dir, 'copy.rdc'), 'different');
  await assert.rejects(contrastFingerprint(nvidia, dir, candidate), /SHA-256 does not match/);
});
