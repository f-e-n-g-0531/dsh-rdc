import { execFile } from 'node:child_process';
import { lstat, opendir, realpath } from 'node:fs/promises';
import { delimiter, dirname, isAbsolute, join, parse, relative, sep } from 'node:path';
import { performance } from 'node:perf_hooks';

const WINDOWS = process.platform === 'win32';
const LIMIT_MS = 4000;
const MAX_ARCHIVES = 8;
const MAX_ENTRIES = 256;
const MAX_DEPTH = 4;
const MAX_OUTPUT = 1024 * 1024;
const STOP = Symbol('shader cache listing deadline');
const ARCHIVE = /\.(7z|zip)$/i;
const SHADER = /\.(?:shader|shadercache|cso|dxbc|dxil|spv|spirv|metallib|hlsl|glsl|vert|frag|comp|vs|ps|cs|gs|hs|ds)$/i;
const HEADER_ENCRYPTED = /(?:^|\r?\n)ERROR: [^\r\n]* : Cannot open encrypted archive\. Wrong password\?(?:\r?\n|$)/i;

function pathParts(path) {
  if (typeof path !== 'string' || !path || path.length > 4096 || !isAbsolute(path) || /[\p{Cc}]/u.test(path)) return null;
  if (WINDOWS ? !/^[a-z]:[\\/][^:]*$/i.test(path) : path.startsWith('//')) return null;
  const { root } = parse(path);
  const parts = path.slice(root.length).split(WINDOWS ? /[\\/]+/ : /\/+/).filter(Boolean);
  if (parts.some(part => part === '.' || part === '..' || (WINDOWS && (
    /[<>:"|?*]/.test(part) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part)
  )))) return null;
  return { root, parts };
}

function inside(root, path) {
  const rel = relative(root, path);
  return !rel || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

async function findLister(cacheRoot, read) {
  let paths = (process.env.PATH ?? process.env.Path ?? '').split(delimiter);
  if (WINDOWS) {
    // Launch Scoop's actual binary, not its shim: cancelling a shim can leave 7z running.
    const scoopPaths = [process.env.SCOOP, process.env.SCOOP_GLOBAL,
      process.env.USERPROFILE && join(process.env.USERPROFILE, 'scoop'),
      process.env.ProgramData && join(process.env.ProgramData, 'scoop')].filter(Boolean)
      .map(path => join(path, 'apps', '7zip', 'current'));
    const standardPaths = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
      .filter(Boolean).map(path => join(path, '7-Zip'));
    paths = [...new Set([...standardPaths, ...scoopPaths, ...paths.map(path => {
      if (!/[\\/]shims[\\/]?$/i.test(path)) return path;
      return join(path, '..', 'apps', '7zip', 'current');
    })])];
  }
  const names = WINDOWS ? ['7z.exe', '7zz.exe', '7za.exe'] : ['7zz', '7z', '7za'];
  for (const dir of paths.slice(0, 128)) {
    if (!pathParts(dir) || inside(cacheRoot, dir) || relative(process.cwd(), dir) === '') continue;
    for (const name of names) {
      try {
        const exe = await read(() => realpath(join(dir, name)));
        if (!pathParts(exe) || inside(cacheRoot, exe) || inside(process.cwd(), exe)) continue;
        if ((await read(() => lstat(exe))).isFile()) return exe;
      } catch (error) {
        if (error === STOP) throw error;
      }
    }
  }
  return null;
}

function listArchive(exe, path, format, timeout, signal) {
  const args = ['l', `-t${format}`, '-slt', '-sccUTF-8', '-spd', '-pDSH-metadata-probe-only', '--', path];
  return new Promise(resolve => {
    const cwd = dirname(exe);
    const child = execFile(exe, args, { cwd, signal, timeout, maxBuffer: MAX_OUTPUT, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          if (error.killed || error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') resolve({ state: 'unavailable' });
          else if (error.code === 2 && HEADER_ENCRYPTED.test(stderr)) resolve({ state: 'encrypted' });
          else resolve({ state: typeof error.code === 'number' ? 'unsupported' : 'unavailable' });
          return;
        }
        const separator = /(?:^|\n)----------\r?\n/.exec(stdout);
        if (!separator) return resolve({ state: 'unsupported' });
        const listing = stdout.slice(separator.index + separator[0].length);
        let count = 0;
        for (const block of listing.split(/\r?\n\r?\n/)) {
          const entry = /^Path = ([^\r\n]+)(?:\r?\n|$)/.exec(block)?.[1];
          if (!entry || !SHADER.test(entry)) continue;
          if (/^(?:Folder = \+|Attributes = D|Attributes = .*\bl[rwx-]{9}\b|Symbolic Link = |Hard Link = )/im.test(block)) continue;
          ++count;
        }
        resolve({ state: 'checked', count });
      });
    child.stdin?.end();
  });
}

/** Read only archive headers. This is an aggregate count of recognizable shader-related member
 * names, not a claim about their contents, a particular variant, or applicability to a capture. */
export async function inspectShaderCache(path, { signal } = {}) {
  signal?.throwIfAborted();
  const result = { state: 'unavailable', partial: false, archives: 0, shaderEntries: 0 };
  if (path == null || (typeof path === 'string' && !path.trim())) return { ...result, state: 'unset' };
  const input = pathParts(path);
  if (!input) return result;

  const deadline = performance.now() + LIMIT_MS;
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  const timer = setTimeout(() => controller.abort(STOP), LIMIT_MS);
  signal?.addEventListener('abort', abort, { once: true });
  const stop = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true }));
  stop.catch(() => {});
  const check = () => {
    controller.signal.throwIfAborted();
    const remaining = Math.ceil(deadline - performance.now());
    if (remaining <= 0) throw STOP;
    return remaining;
  };
  const read = operation => { check(); return Promise.race([operation(), stop]); };
  const outcomes = new Set();
  let visited = 0;
  let lister;
  let cacheRoot;
  const list = async (target, info) => {
    const format = ARCHIVE.exec(target)?.[1].toLowerCase();
    if (!format) return;
    if (result.archives >= MAX_ARCHIVES) { result.partial = true; return; }
    ++result.archives;
    if (lister === undefined) lister = await findLister(cacheRoot, read);
    if (!lister) { outcomes.add('unavailable'); return; }
    const current = await read(() => lstat(target));
    const actual = await read(() => realpath(target));
    if (!current.isFile() || current.dev !== info.dev || current.ino !== info.ino || relative(actual, target) !== '') {
      outcomes.add('unavailable');
      return;
    }
    const item = await read(() => listArchive(lister, target, format, check(), controller.signal));
    outcomes.add(item.state);
    result.shaderEntries += item.count ?? 0;
    if (item.state === 'encrypted') result.encryptedArchives = (result.encryptedArchives ?? 0) + 1;
  };
  const scan = async (target, depth) => {
    if (relative(await read(() => realpath(target)), target) !== '') {
      result.partial = true;
      return;
    }
    const dir = await read(() => opendir(target, { bufferSize: 1 }).then(handle => {
      if (controller.signal.aborted) void handle.close().catch(() => {});
      return handle;
    }));
    try {
      for (;;) {
        const entry = await read(() => dir.read());
        if (!entry) break;
        if (++visited > MAX_ENTRIES || result.archives >= MAX_ARCHIVES) { result.partial = true; return; }
        if (!entry.isDirectory() && !(entry.isFile() && ARCHIVE.test(entry.name))) continue;
        const child = join(target, entry.name);
        if (!pathParts(child)) { result.partial = true; continue; }
        try {
          const info = await read(() => lstat(child));
          if (info.isDirectory() && entry.isDirectory()) {
            if (depth === MAX_DEPTH) result.partial = true;
            else await scan(child, depth + 1);
          } else if (info.isFile() && entry.isFile()) await list(child, info);
          else result.partial = true;
        } catch (error) {
          check();
          result.partial = true;
        }
      }
    } finally {
      await Promise.race([dir.close().catch(() => {}), stop]).catch(() => {});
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
      cacheRoot = target;
      await scan(target, 0);
    } else if (info.isFile()) {
      if (!ARCHIVE.test(target)) return { ...result, state: 'unsupported' };
      cacheRoot = dirname(target);
      await list(target, info);
    } else return result;
  } catch (error) {
    signal?.throwIfAborted();
    result.partial = error === STOP || result.archives > 0;
    outcomes.add('unavailable');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
  if (outcomes.has('checked')) result.state = 'checked';
  else if (outcomes.has('encrypted')) result.state = 'encrypted';
  else if (outcomes.has('unavailable')) result.state = 'unavailable';
  else result.state = 'unsupported';
  result.partial ||= outcomes.has('unavailable') && result.archives > 0 || outcomes.size > 1 || result.state === 'encrypted';
  return result;
}
