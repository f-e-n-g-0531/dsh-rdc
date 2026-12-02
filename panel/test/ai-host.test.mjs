import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDiagnosisHost } from '../ai-host.mjs';

const available = !!process.env.DSH_INSTALL_DIR && (!process.env.DSH_INSTALL_DIR.includes('.asar') || !!process.versions.electron);
const options = { skip: !available && 'Requires DSH runtime; use Electron in Node mode on Desktop' };

async function fixture(t, dispatch) {
  const dir = await mkdtemp(join(tmpdir(), 'rdc-ai-host-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const journal = join(dir, 'rdc-ai-diagnosis');
  const selection = { provider: 'fixture', model: 'first' };
  const load = async id => (await readFile(join(journal, `${id}.jsonl`), 'utf8')).trim().split('\n').map(JSON.parse);
  const host = createDiagnosisHost({
    profileContext: { dir }, agentDefaultModel: { currentSelection: () => selection },
    llm: { async prepareCall(route) {
      return { config: { ...route, reasoningEffort: 'high' }, adapterDefaults: {}, async *stream(input) {
        await dispatch(input, await load(input.sessionId));
        yield { type: 'text-delta', index: 0, text: 'NaN/Inf DX12' };
        yield { type: 'finish', reason: { kind: 'stop' } };
      } };
    } },
  });
  return { journal, host, selection, load };
}

test('pins route and durably records exact detached request boundaries before dispatch', options, async t => {
  const seen = [];
  const { host, selection, load } = await fixture(t, (input, rows) => {
    const latest = rows.at(-1);
    assert.ok(Object.isFrozen(input));
    assert.equal(latest.kind, 'request');
    assert.deepEqual(latest.events[0].data.header.config, { provider: 'fixture', model: 'first', maxTokens: 4096, reasoningEffort: 'high' });
    const system = rows.find(row => row.kind === 'request').events[1].data.message;
    assert.deepEqual(input.messages, [system, latest.events.at(-1).data]);
    seen.push(input.messages[1].content[0].text);
  });
  const run = await host.createRecord();
  await run.record({ index: 8, kind: 'evidence', status: 'running', action: { mode: 'trace', capture: 'private.rdc' } });
  const first = ' RenderDoc / 回放 NaN/Inf ';
  assert.equal(await run.generate(first), 'NaN/Inf DX12');
  selection.model = 'changed';
  assert.equal(await run.generate('next', { signal: new AbortController().signal }), 'NaN/Inf DX12');
  await run.saveConclusion('NaN/Inf DX12');
  const rows = await load(run.id);
  assert.deepEqual(seen, [first, 'next']);
  assert.equal(rows[0].header.cwd, undefined);
  assert.ok(!JSON.stringify(rows).includes('private.rdc'));
  assert.equal(rows.at(-1).text, 'NaN/Inf DX12');
});

test('rejects paths, cancelled requests and missing journals before dispatch', options, async t => {
  const { host, journal } = await fixture(t, () => assert.fail('Unexpected dispatch'));
  const run = await host.createRecord();
  await assert.rejects(run.generate('C:/capture/demo.rdc'), { code: 'AI_INPUT' });
  await assert.rejects(run.generate('hint: /home/private'), { code: 'AI_INPUT' });
  assert.throws(() => run.saveConclusion('C:/capture'), { code: 'AI_INPUT' });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(run.generate('clean prompt', controller.signal), { name: 'AbortError' });
  await rm(join(journal, `${run.id}.jsonl`));
  await assert.rejects(run.generate('clean prompt'), { code: 'AI_RECORD' });
  assert.deepEqual(await readdir(journal), []);
});

test('records local steps even when no default model is configured', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rdc-ai-no-model-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const host = createDiagnosisHost({ profileContext: { dir } }, {
    runtime: async () => ({ Session: { create: id => ({ header: { id } }) } }),
  });
  const run = await host.createRecord();
  await run.record({ index: 1, kind: 'evidence', status: 'completed', action: { mode: 'frame' } });
  await assert.rejects(run.generate('clean prompt'), { code: 'AI_MODEL' });
  await run.saveConclusion('本机证据已保留。');
  const log = await readFile(join(dir, 'rdc-ai-diagnosis', `${run.id}.jsonl`), 'utf8');
  assert.deepEqual(log.trim().split('\n').map(line => JSON.parse(line).kind), ['rdc-ai-diagnosis', 'step', 'conclusion']);
});

test('rejects redirected journal storage', options, async t => {
  const { host, journal } = await fixture(t);
  const outside = await mkdtemp(join(tmpdir(), 'rdc-ai-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await symlink(outside, journal, 'junction');
  await assert.rejects(host.createRecord(), { code: 'AI_RECORD' });
  assert.deepEqual(await readdir(outside), []);
});
