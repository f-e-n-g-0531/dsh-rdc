import { lstat, opendir } from 'node:fs/promises';
import { isAbsolute, join, parse, sep } from 'node:path';
import { performance } from 'node:perf_hooks';

const MAX_ENTRIES = 1024;
const MAX_DEPTH = 8;
const MAX_FILES = 64;
const MAX_MS = 2000;
const MAX_PATH = 4096;
const MAX_DISPLAY_PATH = 512;
const TIME_LIMIT = Symbol('support inventory time limit');
const PDB = /[.]pdb$/i;
const CACHE_ARCHIVE = /[.](?:zip|7z)$/i;
const CACHE_FILE = /[.](?:zip|7z|shadercache|cache)$/i;
const UNSAFE_NAME = /[\\:\p{Cc}]/u;

function pathParts(path) {
  if (typeof path !== 'string' || path.length > MAX_PATH || path.includes('\0') || !isAbsolute(path)) return null;
  // Reject network/device paths, alternate streams, and drive-relative Windows paths.
  if (process.platform === 'win32' ? !/^[a-z]:[\\/][^:]*$/i.test(path) : path.startsWith('//')) return null;
  const { root } = parse(path);
  const parts = path.slice(root.length).split(process.platform === 'win32' ? /[\\/]+/ : '/').filter(Boolean);
  // Do not normalize dot components across possible links.
  if (parts.some(part => part === '.' || part === '..' ||
    (process.platform === 'win32' && /[. ]$/.test(part)))) return null;
  return { root, parts };
}

function close(dir) {
  return dir.close().catch(() => {});
}

/** Inspect saved support paths by filename and metadata only; never open a file.
 * visited counts directory entries examined (or one eligible single file); skipped counts
 * linked, special, unreadable, unsafe-name and over-depth entries, not nonmatching files.
 * truncated signals a work or preview limit. matched can exceed files.length.
 */
export async function inspectSupportPath(path, kind, { signal } = {}) {
  signal?.throwIfAborted();
  const result = { state: 'unavailable', matched: 0, files: [], visited: 0, skipped: 0, truncated: false };
  if (path == null || (typeof path === 'string' && path.trim() === '')) {
    return { ...result, state: 'unset' };
  }
  const input = pathParts(path);
  if (!input || (kind !== 'pdb' && kind !== 'shaderCache')) return result;

  const deadline = performance.now() + MAX_MS;
  let stopped = false;
  let rejectStop;
  const stop = new Promise((_, reject) => { rejectStop = reject; });
  stop.catch(() => {});
  const abort = () => { stopped = true; rejectStop(signal.reason); };
  const timer = setTimeout(() => { stopped = true; rejectStop(TIME_LIMIT); }, MAX_MS);
  signal?.addEventListener('abort', abort, { once: true });
  const checkpoint = () => {
    signal?.throwIfAborted();
    if (stopped || performance.now() >= deadline) throw TIME_LIMIT;
  };
  const read = async operation => {
    checkpoint();
    return Promise.race([operation(), stop]);
  };
  const record = (relative, size) => {
    ++result.matched;
    if (result.files.length < MAX_FILES && relative.length <= MAX_DISPLAY_PATH) {
      result.files.push({ path: relative, size });
    } else result.truncated = true;
  };
  const scan = async (directory, relative, depth) => {
    const dir = await read(() => opendir(directory, { bufferSize: 1 }).then(handle => {
      // An uncancellable native open may settle after the caller has stopped waiting.
      if (stopped) void close(handle);
      return handle;
    }));
    try {
      if (depth === 0) result.state = 'ok';
      while (true) {
        const entry = await read(() => dir.read());
        if (!entry) return true;
        if (result.visited >= MAX_ENTRIES) {
          result.truncated = true;
          return false;
        }
        ++result.visited;
        if (UNSAFE_NAME.test(entry.name) || entry.isSymbolicLink()) {
          ++result.skipped;
          continue;
        }
        if (entry.isDirectory() && depth >= MAX_DEPTH) {
          ++result.skipped;
          result.truncated = true;
          continue;
        }
        const candidateFile = entry.isFile() && (kind === 'pdb' ? PDB : CACHE_FILE).test(entry.name);
        if (!entry.isDirectory() && !candidateFile) {
          if (!entry.isFile()) ++result.skipped;
          continue;
        }
        const child = join(directory, entry.name);
        const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
        try {
          const info = await read(() => lstat(child));
          if (entry.isDirectory() && info.isDirectory()) {
            if (!(await scan(child, childRelative, depth + 1))) return false;
          } else if (candidateFile && info.isFile()) {
            record(childRelative, info.size);
          } else ++result.skipped;
        } catch (error) {
          checkpoint();
          ++result.skipped;
        }
      }
    } finally {
      // Do not wait indefinitely on a close queued behind a pending native read.
      await Promise.race([close(dir), stop]).catch(() => {});
    }
  };

  try {
    let target = input.root;
    let info = await read(() => lstat(target));
    for (const part of input.parts) {
      if (!info.isDirectory()) return result;
      target = join(target, part);
      info = await read(() => lstat(target));
    }
    if (info.isDirectory()) {
      await scan(target, '', 0);
    } else if (info.isFile()) {
      const name = input.parts.at(-1);
      if (name && !UNSAFE_NAME.test(name) && (kind === 'pdb' ? PDB : CACHE_ARCHIVE).test(name)) {
        result.state = 'ok';
        result.visited = 1;
        record(name, info.size);
      }
    }
    checkpoint();
  } catch (error) {
    signal?.throwIfAborted();
    if (error === TIME_LIMIT) result.truncated = true;
    else if (result.state === 'ok') ++result.skipped;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
  result.files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return result;
}
