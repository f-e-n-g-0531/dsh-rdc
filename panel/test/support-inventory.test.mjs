import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectSupportPath } from '../support-inventory.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'rdc-support-inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

const empty = state => ({ state, matched: 0, files: [], visited: 0, skipped: 0, truncated: false });

test('recurses into nested directories and returns only relative PDB metadata', async t => {
  const root = await fixture(t);
  const nested = join(root, 'nested', 'deeper');
  await mkdir(nested, { recursive: true });
  await mkdir(join(root, 'not-a-file.pdb'));
  await writeFile(join(root, 'main.pdb'), 'abc');
  await writeFile(join(nested, 'engine.PDB'), '12345');
  await writeFile(join(nested, 'notes.txt'), 'not an inventory candidate');
  assert.deepEqual(await inspectSupportPath(root, 'pdb'), {
    state: 'ok', matched: 2, files: [{ path: 'main.pdb', size: 3 }, { path: 'nested/deeper/engine.PDB', size: 5 }],
    visited: 6, skipped: 0, truncated: false,
  });
});

test('only inventories supported shader cache names without parsing data', async t => {
  const root = await fixture(t);
  const nested = join(root, 'nested');
  await mkdir(nested);
  const archive = join(root, 'broken.ZIP');
  await writeFile(archive, 'not an archive');
  await writeFile(join(nested, 'unread.7z'), 'not an archive either');
  await writeFile(join(nested, 'renderer.shadercache'), 'fake cache');
  await writeFile(join(nested, 'driver.cache'), 'fake cache');
  await writeFile(join(nested, 'engine.pdb'), 'not a cache');
  const detail = await inspectSupportPath(root, 'shaderCache');
  assert.equal(detail.matched, 4);
  assert.deepEqual(detail.files.map(x => x.path), ['broken.ZIP', 'nested/driver.cache', 'nested/renderer.shadercache', 'nested/unread.7z']);
  assert.deepEqual(await inspectSupportPath(archive, 'shaderCache'), {
    ...empty('ok'), matched: 1, visited: 1, files: [{ path: 'broken.ZIP', size: 14 }],
  });
  assert.deepEqual(await inspectSupportPath(join(nested, 'driver.cache'), 'shaderCache'), empty('unavailable'));
});

test('keeps unset and unavailable distinct from a valid empty inventory', async t => {
  const root = await fixture(t);
  const path = join(root, 'engine.pdb');
  assert.deepEqual(await inspectSupportPath(undefined, 'pdb'), empty('unset'));
  assert.deepEqual(await inspectSupportPath('  ', 'pdb'), empty('unset'));
  assert.deepEqual(await inspectSupportPath(path, 'pdb'), empty('unavailable'));
  assert.deepEqual(await inspectSupportPath('relative.pdb', 'pdb'), empty('unavailable'));
  assert.deepEqual(await inspectSupportPath('\\\\host\\share\\engine.pdb', 'pdb'), empty('unavailable'));
  assert.deepEqual(await inspectSupportPath(root, 'other'), empty('unavailable'));
  assert.deepEqual(await inspectSupportPath(root, 'pdb'), empty('ok'));
  await writeFile(path, 'fake PDB');
  assert.deepEqual(await inspectSupportPath(path, 'shaderCache'), empty('unavailable'));
  assert.deepEqual(await inspectSupportPath(path, 'pdb'), {
    ...empty('ok'), matched: 1, visited: 1, files: [{ path: 'engine.pdb', size: 8 }],
  });
});

test('skips a linked descendant and rejects linked roots and ancestors', async t => {
  const base = await fixture(t);
  const root = join(base, 'search');
  const linked = join(root, 'redirect');
  const other = join(base, 'other');
  await mkdir(root);
  await mkdir(other);
  await writeFile(join(other, 'do-not-enumerate.pdb'), 'not in scope');
  await writeFile(join(root, 'own.pdb'), 'in scope');
  await symlink(other, linked, process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual(await inspectSupportPath(root, 'pdb'), {
    ...empty('ok'), matched: 1, visited: 2, skipped: 1, files: [{ path: 'own.pdb', size: 8 }],
  });
  assert.deepEqual(await inspectSupportPath(linked, 'pdb'), empty('unavailable'));
  assert.deepEqual(await inspectSupportPath(join(linked, 'do-not-enumerate.pdb'), 'pdb'), empty('unavailable'));
});

test('reports partial results at the preview and depth caps', async t => {
  const root = await fixture(t);
  await Promise.all(Array.from({ length: 72 }, (_, i) => writeFile(join(root, `p${i}.pdb`), '')));
  const deep = join(root, ...Array.from({ length: 9 }, (_, i) => `d${i}`));
  await mkdir(deep, { recursive: true });
  await writeFile(join(deep, 'beyond-depth.pdb'), '');
  const result = await inspectSupportPath(root, 'pdb');
  assert.equal(result.state, 'ok');
  assert.equal(result.matched, 72);
  assert.equal(result.files.length, 64);
  assert.equal(result.visited, 81);
  assert.equal(result.skipped, 1);
  assert.equal(result.truncated, true);
});

test('caps directory work even without matching files', async t => {
  const root = await fixture(t);
  for (let i = 0; i < 1030; i += 64) {
    await Promise.all(Array.from({ length: Math.min(64, 1030 - i) }, (_, n) => writeFile(join(root, `other-${i + n}.txt`), '')));
  }
  assert.deepEqual(await inspectSupportPath(root, 'pdb'), { ...empty('ok'), visited: 1024, truncated: true });
});

test('aborts before or during inventory rather than returning success', async t => {
  const root = await fixture(t);
  const before = AbortSignal.abort();
  await assert.rejects(inspectSupportPath(root, 'pdb', { signal: before }), { name: 'AbortError' });
  const controller = new AbortController();
  const work = inspectSupportPath(root, 'pdb', { signal: controller.signal });
  controller.abort();
  await assert.rejects(work, { name: 'AbortError' });
});

test('wall-clock timer bounds a scan waiting on a native request', async t => {
  const root = await fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const work = inspectSupportPath(root, 'pdb');
  t.mock.timers.tick(2000);
  assert.deepEqual(await work, { ...empty('unavailable'), truncated: true });
});
