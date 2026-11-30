import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectPdb } from '../local-pdb.mjs';

const guid = Buffer.from('785634123412785690abcdef01234567', 'hex');
const otherGuid = Buffer.from('785634123412785690abcdef01234568', 'hex');
const summary = (state, matchedPairs = 0, checkedPairs = 0, partial = false) => ({
  state, matchedPairs, checkedPairs, partial,
});

function pdb({ age = 7, id = guid } = {}) {
  const block = 512;
  const bytes = Buffer.alloc(7 * block);
  Buffer.from('Microsoft C/C++ MSF 7.00\r\n\x1aDS\0\0\0', 'ascii').copy(bytes);
  [block, 1, 7, 520, 0, 3].forEach((value, index) => bytes.writeUInt32LE(value, 32 + index * 4));
  bytes.writeUInt32LE(5, 3 * block); // stream-directory block map
  bytes.writeUInt32LE(4, 3 * block + 4); // non-contiguous order
  bytes.writeUInt32LE(127, 5 * block);
  bytes.writeUInt32LE(1, 5 * block + 4); // stream 0 uses one block
  bytes.writeUInt32LE(28, 5 * block + 8); // Info stream
  bytes.writeUInt32LE(0, 4 * block); // unused stream 0 block number
  bytes.writeUInt32LE(6, 4 * block + 4); // Info block on next directory page
  bytes.writeUInt32LE(20000404, 6 * block);
  bytes.writeUInt32LE(age, 6 * block + 8);
  id.copy(bytes, 6 * block + 12);
  return bytes;
}

function pe({ age = 7, id = guid, plus = true } = {}) {
  const bytes = Buffer.alloc(1024);
  bytes.write('MZ', 0);
  bytes.writeUInt32LE(128, 60);
  bytes.write('PE\0\0', 128);
  bytes.writeUInt16LE(1, 134);
  const opt = 152;
  const optSize = plus ? 240 : 224;
  bytes.writeUInt16LE(optSize, 148);
  bytes.writeUInt16LE(plus ? 0x20b : 0x10b, opt);
  bytes.writeUInt32LE(512, opt + 60);
  const dirs = opt + (plus ? 112 : 96);
  bytes.writeUInt32LE(16, dirs - 4);
  bytes.writeUInt32LE(4096, dirs + 48);
  bytes.writeUInt32LE(28, dirs + 52);
  const section = opt + optSize;
  bytes.writeUInt32LE(512, section + 8);
  bytes.writeUInt32LE(4096, section + 12);
  bytes.writeUInt32LE(512, section + 16);
  bytes.writeUInt32LE(512, section + 20);
  bytes.writeUInt32LE(2, 524);
  bytes.writeUInt32LE(128, 528);
  bytes.writeUInt32LE(4224, 532);
  bytes.writeUInt32LE(640, 536);
  bytes.write('RSDS', 640);
  id.copy(bytes, 644);
  bytes.writeUInt32LE(age, 660);
  bytes.write('private/not-the-local-name.pdb', 664);
  return bytes;
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'rdc-local-pdb-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('compares both GUID and age for same-directory, case-insensitive DLL/EXE candidates', async t => {
  const root = await fixture(t);
  const child = join(root, 'nested');
  await mkdir(child);
  await writeFile(join(child, 'Engine.PDB'), pdb());
  await writeFile(join(child, 'engine.DlL'), pe());
  await writeFile(join(child, 'engine.exe'), pe({ age: 8, plus: false }));
  await writeFile(join(child, 'different.dll'), pe());
  await writeFile(join(root, 'engine.dll'), pe());
  await writeFile(join(root, 'game.dll'), pe({ id: otherGuid }));
  await writeFile(join(root, 'game.pdb'), pdb());
  assert.deepEqual(await inspectPdb(root), summary('checked', 1, 3));
  assert.deepEqual(await inspectPdb(join(child, 'Engine.PDB')), summary('checked', 1, 2));
});

test('reports unattested or malformed candidates as partial, not as checked or matched', async t => {
  const root = await fixture(t);
  const noIdentity = pe();
  noIdentity.write('NB10', 640);
  const inconsistent = pe();
  inconsistent.writeUInt32LE(700, 536);
  const badPdb = pdb();
  badPdb.writeUInt32LE(99, 4 * 512 + 4);
  await writeFile(join(root, 'legacy.pdb'), pdb());
  await writeFile(join(root, 'legacy.dll'), noIdentity);
  await writeFile(join(root, 'legacy.exe'), inconsistent);
  await writeFile(join(root, 'bad.pdb'), badPdb);
  await writeFile(join(root, 'bad.dll'), pe());
  assert.deepEqual(await inspectPdb(root), summary('checked', 0, 0, true));
});

test('unavailable/unset roots, empty scope and cancellation have distinct results', async t => {
  const root = await fixture(t);
  assert.deepEqual(await inspectPdb('  '), summary('unset'));
  assert.deepEqual(await inspectPdb(join(root, 'absent')), summary('unavailable'));
  assert.deepEqual(await inspectPdb('relative.pdb'), summary('unavailable'));
  assert.deepEqual(await inspectPdb(`${root}/../`), summary('unavailable'));
  assert.deepEqual(await inspectPdb(root), summary('checked'));
  const cancelled = new Error('cancelled');
  await assert.rejects(inspectPdb(root, { signal: AbortSignal.abort(cancelled) }), error => error === cancelled);
});

test('marks a scan partial when the recursion bound prevents comparisons', async t => {
  const root = await fixture(t);
  let child = root;
  for (let depth = 0; depth < 9; ++depth) {
    child = join(child, 'next');
    await mkdir(child);
  }
  await writeFile(join(child, 'engine.pdb'), pdb());
  await writeFile(join(child, 'engine.dll'), pe());
  assert.deepEqual(await inspectPdb(root), summary('checked', 0, 0, true));
  assert.deepEqual(await inspectPdb(child), summary('checked', 1, 1));
});

test('does not follow a directory junction in a selected path or recursive scan', async t => {
  const root = await fixture(t);
  const target = await fixture(t);
  const linked = join(root, 'linked');
  await writeFile(join(target, 'engine.pdb'), pdb());
  await writeFile(join(target, 'engine.dll'), pe());
  try {
    await symlink(target, linked, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
    t.skip('test environment does not support creating directory links');
    return;
  }
  assert.deepEqual(await inspectPdb(linked), summary('unavailable'));
  assert.deepEqual(await inspectPdb(join(linked, 'engine.pdb')), summary('unavailable'));
  assert.deepEqual(await inspectPdb(root), summary('checked', 0, 0, true));
});
