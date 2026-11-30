import { constants } from 'node:fs';
import { lstat, open, opendir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, parse } from 'node:path';
import { performance } from 'node:perf_hooks';

const MAX_MS = 2000;
const MAX_ENTRIES = 1024;
const MAX_PAIRS = 64;
const MAX_DEPTH = 8;
const MAX_PATH = 4096;
const MAX_DIRECTORY_BYTES = 4 * 1024 * 1024;
const MAX_DEBUG_ENTRIES = 64;
const Msf7 = Buffer.from('Microsoft C/C++ MSF 7.00\r\n\x1aDS\0\0\0', 'ascii');
const LIMIT = Symbol('PDB scan limit');
const INVALID = Symbol('missing or unsupported identity');
const windows = process.platform === 'win32';
const pdbName = /[.]pdb$/i;
const peName = /[.](?:dll|exe)$/i;

function safeName(name) {
  return name !== '.' && name !== '..' && !/[\\/:\p{Cc}]/u.test(name) && (!windows || (
    !/[. ]$/.test(name) && !/[<>"|?*]/.test(name) &&
    !/^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:[.]|$)/i.test(name)));
}

function pathParts(path) {
  if (typeof path !== 'string' || path.length > MAX_PATH || !isAbsolute(path)) return null;
  // Do not accept UNC/device namespaces or reinterpret dot components around links.
  if (windows ? !/^[a-z]:[\\/]/i.test(path) : path.startsWith('//')) return null;
  const { root } = parse(path);
  const parts = path.slice(root.length).split(windows ? /[\\/]+/ : '/').filter(Boolean);
  return parts.every(safeName) ? { root, parts } : null;
}

function requireValid(condition) {
  if (!condition) throw INVALID;
}

const u16 = (bytes, at) => bytes.readUInt16LE(at);
const u32 = (bytes, at) => bytes.readUInt32LE(at);
const blockCount = (length, blockSize) => Math.ceil(length / blockSize);
const stem = name => name.slice(0, -4).toLowerCase();
const close = handle => handle.close().catch(() => {});

async function pdbIdentity(read, fileSize) {
  const header = await read(0, 56);
  requireValid(header.subarray(0, 32).equals(Msf7));
  const blockSize = u32(header, 32);
  const numBlocks = u32(header, 40);
  const dirBytes = u32(header, 44);
  const mapBlock = u32(header, 52);
  requireValid(blockSize >= 512 && blockSize <= 32768 && (blockSize & (blockSize - 1)) === 0);
  requireValid(numBlocks * blockSize <= fileSize && dirBytes >= 12 && dirBytes <= MAX_DIRECTORY_BYTES);
  const dirBlocks = blockCount(dirBytes, blockSize);
  requireValid(mapBlock >= 3 && mapBlock < numBlocks && dirBlocks * 4 <= blockSize);
  const map = await read(mapBlock * blockSize, dirBlocks * 4);
  const directory = Buffer.alloc(dirBytes);
  const used = new Set([mapBlock]);
  for (let i = 0; i < dirBlocks; ++i) {
    const block = u32(map, i * 4);
    requireValid(block >= 3 && block < numBlocks && !used.has(block));
    used.add(block);
    const at = i * blockSize;
    (await read(block * blockSize, Math.min(blockSize, dirBytes - at))).copy(directory, at);
  }
  const streamCount = u32(directory, 0);
  requireValid(streamCount >= 2 && streamCount <= Math.floor((dirBytes - 4) / 4));
  const firstSize = u32(directory, 4);
  const infoSize = u32(directory, 8);
  const firstBlocks = firstSize === 0xffffffff ? 0 : blockCount(firstSize, blockSize);
  const infoAt = 4 + (streamCount + firstBlocks) * 4;
  requireValid(infoSize >= 28 && infoSize !== 0xffffffff && infoAt + blockCount(infoSize, blockSize) * 4 <= dirBytes);
  const infoBlock = u32(directory, infoAt);
  for (let i = 0; i < blockCount(infoSize, blockSize); ++i) {
    const block = u32(directory, infoAt + i * 4);
    requireValid(block >= 3 && block < numBlocks && !used.has(block));
    used.add(block);
  }
  const info = await read(infoBlock * blockSize, 28);
  // LE GUID bytes have the same representation in both formats; no text conversion is needed.
  return { guid: info.subarray(12, 28), age: u32(info, 8) };
}

function sameIdentity(first, second) {
  return first.age === second.age && first.guid.equals(second.guid);
}

async function peIdentity(read, fileSize) {
  const dos = await read(0, 64);
  requireValid(u16(dos, 0) === 0x5a4d);
  const peAt = u32(dos, 60);
  requireValid(peAt >= 64);
  const coff = await read(peAt, 24);
  requireValid(u32(coff, 0) === 0x4550);
  const sectionCount = u16(coff, 6);
  const optSize = u16(coff, 20);
  requireValid(sectionCount <= 96 && optSize >= 2 && optSize <= 4096);
  const optional = await read(peAt + 24, optSize);
  const magic = u16(optional, 0);
  const directories = magic === 0x10b ? 96 : magic === 0x20b ? 112 : 0;
  requireValid(directories && optSize >= directories + 7 * 8 && u32(optional, directories - 4) >= 7);
  const debugRva = u32(optional, directories + 6 * 8);
  const debugBytes = u32(optional, directories + 6 * 8 + 4);
  const headerBytes = u32(optional, 60);
  requireValid(debugRva && debugBytes && debugBytes % 28 === 0 && debugBytes <= MAX_DEBUG_ENTRIES * 28);
  const sections = await read(peAt + 24 + optSize, sectionCount * 40);
  const rvaToOffset = (rva, length) => {
    let found = rva + length <= headerBytes ? rva : null;
    for (let at = 0; at < sections.length; at += 40) {
      const delta = rva - u32(sections, at + 12);
      const rawSize = u32(sections, at + 16);
      if (delta < 0 || delta + length > rawSize) continue;
      requireValid(found === null); // overlapping mappings are ambiguous
      found = u32(sections, at + 20) + delta;
    }
    requireValid(found !== null);
    return found;
  };
  const debug = await read(rvaToOffset(debugRva, debugBytes), debugBytes);
  let identity = null;
  for (let at = 0; at < debugBytes; at += 28) {
    if (u32(debug, at + 12) !== 2) continue; // IMAGE_DEBUG_TYPE_CODEVIEW
    const size = u32(debug, at + 16);
    const dataRva = u32(debug, at + 20);
    const dataAt = u32(debug, at + 24);
    requireValid(dataAt && size >= 4 && dataAt + size <= fileSize);
    if (dataRva) requireValid(rvaToOffset(dataRva, size) === dataAt);
    if ((await read(dataAt, 4)).toString('ascii') !== 'RSDS') continue;
    requireValid(size >= 25);
    const rsds = await read(dataAt + 4, 20); // do not read the encoded PDB path
    const next = { guid: rsds.subarray(0, 16), age: u32(rsds, 16) };
    requireValid(!identity || sameIdentity(identity, next));
    identity = next;
  }
  requireValid(identity);
  return identity;
}

/** Compare local PDBs to same-directory, same-stem PE candidates, not to a capture. */
export async function inspectPdb(path, { signal } = {}) {
  signal?.throwIfAborted();
  const result = { state: 'unavailable', matchedPairs: 0, checkedPairs: 0, partial: false };
  if (path == null || (typeof path === 'string' && path.trim() === '')) {
    return { ...result, state: 'unset' };
  }
  const input = pathParts(path);
  if (!input) return result;
  const deadline = performance.now() + MAX_MS;
  let stopped = false;
  let rejectStop;
  const stop = new Promise((_, reject) => { rejectStop = reject; });
  stop.catch(() => {});
  const abort = () => { stopped = true; rejectStop(signal.reason); };
  const timer = setTimeout(() => { stopped = true; rejectStop(LIMIT); }, MAX_MS);
  signal?.addEventListener('abort', abort, { once: true });
  const checkpoint = () => {
    signal?.throwIfAborted();
    if (stopped || performance.now() >= deadline) throw LIMIT;
  };
  const io = async (operation, cleanup) => {
    checkpoint();
    return Promise.race([operation().then(value => {
      if (stopped && cleanup) void cleanup(value);
      return value;
    }), stop]);
  };
  const release = handle => Promise.race([close(handle), stop]).catch(() => {});
  const stat = path => io(() => lstat(path, { bigint: true }));
  const sameFile = (first, second) => second.isFile() && first.dev === second.dev && first.ino === second.ino &&
    first.size === second.size && first.mtimeNs === second.mtimeNs && first.ctimeNs === second.ctimeNs;
  const identity = async (candidate, parser) => {
    const before = await stat(candidate);
    requireValid(before.isFile() && before.size <= BigInt(Number.MAX_SAFE_INTEGER));
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    const file = await io(() => open(candidate, flags), close);
    try {
      requireValid(sameFile(before, await io(() => file.stat({ bigint: true }))));
      requireValid(sameFile(before, await stat(candidate)));
      const size = Number(before.size);
      const read = async (position, length) => {
        requireValid(position >= 0 && length >= 0 && position + length <= size);
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await io(() => file.read(buffer, 0, length, position));
        requireValid(bytesRead === length);
        return buffer;
      };
      const result = await parser(read, size);
      requireValid(sameFile(before, await io(() => file.stat({ bigint: true }))));
      return result;
    } finally {
      await release(file);
    }
  };

  let entries = 0;
  let pairs = 0;
  const scan = async (directory, depth, onlyPdb) => {
    const before = await stat(directory);
    requireValid(before.isDirectory());
    const handle = await io(() => opendir(directory, { bufferSize: 1 }), close);
    const pdbs = onlyPdb ? [onlyPdb] : [];
    const binaries = new Map();
    const subdirs = [];
    try {
      const after = await stat(directory);
      requireValid(after.isDirectory() && before.dev === after.dev && before.ino === after.ino);
      result.state = 'checked';
      for (;;) {
        const entry = await io(() => handle.read());
        if (!entry) break;
        if (++entries > MAX_ENTRIES) { result.partial = true; break; }
        const { name } = entry;
        if (onlyPdb && (!peName.test(name) || stem(name) !== stem(onlyPdb))) continue;
        if (!safeName(name) || entry.isSymbolicLink()) { result.partial = true; continue; }
        if (entry.isDirectory() && !onlyPdb) {
          if (depth < MAX_DEPTH) subdirs.push(name);
          else result.partial = true;
        } else if (entry.isFile() && peName.test(name)) {
          const key = stem(name);
          if (!binaries.has(key)) binaries.set(key, []);
          binaries.get(key).push(name);
        } else if (!onlyPdb && entry.isFile() && pdbName.test(name)) {
          pdbs.push(name);
        } else if (!entry.isFile() && (peName.test(name) || pdbName.test(name))) result.partial = true;
      }
    } finally {
      await release(handle);
    }
    for (const name of pdbs) {
      const matches = binaries.get(stem(name));
      if (!matches) continue;
      let pdb;
      for (const match of matches) {
        checkpoint();
        if (++pairs > MAX_PAIRS) { result.partial = true; return false; }
        try {
          pdb ??= await identity(join(directory, name), pdbIdentity);
          const pe = await identity(join(directory, match), peIdentity);
          ++result.checkedPairs;
          if (sameIdentity(pdb, pe)) ++result.matchedPairs;
        } catch (error) {
          checkpoint();
          if (error === LIMIT) throw error;
          result.partial = true;
        }
      }
    }
    if (entries > MAX_ENTRIES) return false;
    for (const name of subdirs) {
      const child = join(directory, name);
      if (child.length > MAX_PATH) { result.partial = true; continue; }
      try {
        if (!(await scan(child, depth + 1))) return false;
      } catch (error) {
        checkpoint();
        if (error === LIMIT) throw error;
        result.partial = true;
      }
    }
    return true;
  };

  try {
    let target = input.root;
    let info = await stat(target);
    for (const part of input.parts) {
      if (!info.isDirectory()) return result;
      target = join(target, part);
      info = await stat(target);
    }
    if (info.isDirectory()) await scan(target, 0);
    else if (info.isFile() && pdbName.test(basename(target))) await scan(dirname(target), 0, basename(target));
    checkpoint();
  } catch (error) {
    signal?.throwIfAborted();
    if (error === LIMIT || result.state === 'checked') result.partial = true;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
  return result;
}
