import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { validateJsonSchemaValue } from '@deepseek-ai/dsh-tools';
import { prepareRequest } from '../src/replay.mjs';
import { apply } from '../index.mjs';

async function workspace(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-rdc-paths-'));
  try {
    const root = join(dir, 'workspace');
    await mkdir(root);
    await writeFile(join(root, '示例.rdc'), 'fixture is never replayed here');
    await writeFile(join(dir, 'outside.rdc'), 'outside');
    await fn(root);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
test('pixel focus, explicit cutoff and workspace confinement are independent', async () => {
  await workspace(async root => {
    const input = { capture: '示例.rdc', mode: 'pixel', x: 0, y: 0, eventId: 12 };
    const full = await prepareRequest(input, { workspace: root });
    assert.equal(full.query.targetEventId, 12);
    assert.equal(full.query.eventId, undefined);
    const clipped = await prepareRequest({ ...input, throughEventId: 24 }, { workspace: root });
    assert.equal(clipped.query.eventId, 24);
    await assert.rejects(prepareRequest({ ...input, capture: '../outside.rdc' }, { workspace: root }), /inside the current workspace/);
    await assert.rejects(prepareRequest({ ...input, x: -1 }, { workspace: root }), /x must be an integer/);
    await assert.rejects(prepareRequest({ ...input, resourceId: 'foo' }, { workspace: root }), /Invalid resourceId/);
    const binding = { kind: 'readOnly', stage: 'Pixel', slot: 1 };
    const resource = await prepareRequest({ ...input, mode: 'resource', binding }, { workspace: root });
    assert.deepEqual(resource.query.binding, binding);
  });
});

test('advanced dispatch bounds scanning and does not accept a caller remote path', async () => {
  await workspace(async root => {
    const capture = '示例.rdc';
    await assert.rejects(prepareRequest({ mode: 'scan', capture, maxEvents: 129 }, { workspace: root }), /at most 128/);
    await assert.rejects(prepareRequest({ mode: 'trace', capture, x: 0, y: 0 }, { workspace: root }), /requires eventId/);
    const trace = await prepareRequest({ mode: 'trace', capture, eventId: 2, x: 0, y: 0, primitive: 0 }, { workspace: root });
    assert.equal(trace.query.primitive, 0);
    await assert.rejects(prepareRequest({ mode: 'pixel', replayTarget: 'remote', capture }, { workspace: root }), /operator-configured/);
  });
});

test('tool supports structured bindings and rejects replay before exiting DSH confinement', async () => {
  let tool;
  apply({ tools: { register(definition) { tool = definition; } }, get(name) {
    if (name === 'sandboxPolicy') return { resolve: () => ({ mode: 'workspace-write' }) };
    if (name === 'workingDirectory') return { ensure() { assert.fail('Must not resolve workspace in denied mode'); } };
  } });
  const args = { mode: 'resource', capture: 'capture.rdc', eventId: 5,
    binding: { kind: 'readOnly', stage: 'Pixel', slot: 1 }, baseline: { capture: 'normal.rdc', eventId: 9 } };
  assert.deepEqual(validateJsonSchemaValue(tool.parameters, args, ''), []);
  await assert.rejects(tool.execute(args, { agent: { session: {} }, signal: new AbortController().signal }), /unavailable in this DSH sandbox mode/);
  assert.equal((await tool.execute({ mode: 'status' }, {})).schemaVersion, 1);
});
