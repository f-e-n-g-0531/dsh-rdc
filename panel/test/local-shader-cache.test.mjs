import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectShaderCache } from '../local-shader-cache.mjs';

const summary = (state, archives = 0, shaderEntries = 0, partial = false) => ({ state, archives, shaderEntries, partial });
const win = process.platform === 'win32';

async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'rdc-local-cache-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  // Windows can provide TEMP as an 8.3 alias. Use the canonical fixture root
  // without relaxing the production check or the explicit junction test below.
  return realpath(root);
}

function sevenZip() {
  const installed = win ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
    .map(dir => join(dir, '7-Zip', '7z.exe')) : [];
  for (const candidate of [...installed, '7zz', '7z', '7za']) {
    try {
      execFileSync(candidate, ['i'], { timeout: 2000, stdio: 'ignore', windowsHide: true });
      return candidate;
    } catch {}
  }
  return null;
}

test('rejects unset, invalid, missing, unsupported and cancelled paths', async t => {
  const root = await temp(t);
  const file = join(root, 'name.shadercache');
  await writeFile(file, 'not an archive');
  assert.deepEqual(await inspectShaderCache('   '), summary('unset'));
  assert.deepEqual(await inspectShaderCache('relative.7z'), summary('unavailable'));
  assert.deepEqual(await inspectShaderCache(join(root, 'missing.7z')), summary('unavailable'));
  assert.deepEqual(await inspectShaderCache(file), summary('unsupported'));
  assert.deepEqual(await inspectShaderCache(win ? `${root}\..\missing.7z` : `${root}/../missing.7z`), summary('unavailable'));
  if (win) assert.deepEqual(await inspectShaderCache(`${file}:stream`), summary('unavailable'));
  await assert.rejects(inspectShaderCache(root, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('refuses linked folders before following them', async t => {
  const root = await temp(t);
  const directory = join(root, 'real');
  const link = join(root, 'alias');
  await mkdir(directory);
  await writeFile(join(directory, 'cache.7z'), 'not a real archive');
  try { await symlink(directory, link, win ? 'junction' : 'dir'); }
  catch (error) { if (error.code === 'EPERM') return t.skip('cannot make fixture links'); throw error; }
  assert.deepEqual(await inspectShaderCache(join(link, 'cache.7z')), summary('unavailable'));
  assert.deepEqual(await inspectShaderCache(link), summary('unavailable'));
});

test('lists real zip/7z metadata, not payloads or variants; recognizes hidden headers', async t => {
  const exe = sevenZip();
  if (!exe) return t.skip('7-Zip executable not installed');
  const root = await temp(t);
  const input = join(root, 'materials');
  const caches = join(root, 'caches');
  await mkdir(input);
  await mkdir(caches);
  await writeFile(join(input, 'material.cso'), 'arbitrary payload, not parsed');
  await writeFile(join(input, 'related.txt'), 'not a shader entry');
  await mkdir(join(input, 'folder.hlsl'));
  const create = (name, args) => {
    const target = join(caches, name);
    execFileSync(exe, ['a', ...args, target, 'material.cso', 'related.txt', 'folder.hlsl'], {
      cwd: input, stdio: 'ignore', windowsHide: true, timeout: 5000,
    });
    return target;
  };
  const zip = create('ordinary [cache].zip', ['-tzip']);
  const visible = create('payload-encrypted.7z', ['-t7z', '-pTest-only']);
  const hidden = create('header-encrypted.7z', ['-t7z', '-pTest-only', '-mhe=on']);
  const broken = join(caches, 'not-a-real-archive.7z');
  await writeFile(broken, 'a .7z suffix is not evidence');
  assert.deepEqual(await inspectShaderCache(zip), summary('checked', 1, 1));
  assert.deepEqual(await inspectShaderCache(visible), summary('checked', 1, 1));
  assert.deepEqual(await inspectShaderCache(hidden), { ...summary('encrypted', 1, 0, true), encryptedArchives: 1 });
  assert.deepEqual(await inspectShaderCache(broken), summary('unsupported', 1));
  assert.deepEqual(await inspectShaderCache(caches), { ...summary('checked', 4, 2, true), encryptedArchives: 1 });
});
