import { spawn } from 'node:child_process';
import { mkdtemp, open, realpath, unlink, writeFile, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKER = fileURLToPath(new URL('./visual-replay.py', import.meta.url));
const TIMEOUT_MS = 90_000;
const MAX_PNG_BYTES = 8 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const PNG_END = Buffer.from('0000000049454e44ae426082', 'hex');
const isEventId = id => Number.isInteger(id) && id > 0 && id <= 0xffff_ffff;
const SHADER_STAGES = new Set(['Vertex', 'Hull', 'Domain', 'Geometry', 'Pixel', 'Compute',
  'Task', 'Mesh', 'RayGen', 'Intersection', 'AnyHit', 'ClosestHit', 'Miss', 'Callable']);
const isResourceId = id => typeof id === 'string' && /^ResourceId::[1-9]\d{0,19}$/.test(id);
const isLocal = path => typeof path === 'string' && path.length <= 4096 &&
  /^[a-z]:[\\/]/i.test(path) && !/[:\0]/.test(path.slice(2));

function normalizeInputBinding(binding) {
  if (!binding || typeof binding !== 'object' || Array.isArray(binding)) return null;
  const { stage, resourceId, mip, slice } = binding;
  return SHADER_STAGES.has(stage) && isResourceId(resourceId) &&
    Number.isInteger(mip) && mip >= 0 && mip <= 31 && slice === 0 ? { stage, resourceId, mip, slice } : null;
}

function failure(code, message) { return Object.assign(new Error(message), { code }); }

async function runWorker(exe, directory, signal) {
  signal.throwIfAborted();
  const child = spawn(exe, ['--python', WORKER], {
    cwd: win32.dirname(exe),
    env: { ...process.env, DSH_RDC_VISUAL_DIR: directory },
    windowsHide: true,
    stdio: 'ignore'
  });
  const stop = () => child.kill('SIGKILL');
  try {
    const exit = new Promise(resolve => {
      let failed = false;
      child.on('error', () => { failed = true; });
      child.once('close', code => resolve(failed ? null : code));
    });
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
    const code = await exit;
    signal.throwIfAborted();
    if (code !== 0) throw failure('VISUAL_PROCESS', 'RenderDoc could not complete the visual replay.');
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function readBounded(path, limit) {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > limit) throw failure('VISUAL_RESULT', 'Invalid replay output size.');
    const data = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await file.read(data, offset, data.length - offset, offset);
      if (bytesRead === 0) throw failure('VISUAL_RESULT', 'Incomplete replay output.');
      offset += bytesRead;
    }
    return data;
  } finally {
    await file.close();
  }
}

// Internal host helper: only pass paths obtained through the trusted picker and validated by its caller.
export async function inspectCaptureCallstacks({ capture, qrenderdoc, signal }) {
  if (signal?.aborted || process.platform !== 'win32' || !isLocal(capture) || !/\.rdc$/i.test(capture) ||
      !isLocal(qrenderdoc) || win32.basename(qrenderdoc).toLowerCase() !== 'qrenderdoc.exe') {
    return 'unknown';
  }
  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let directory;
  let status = 'unknown';
  try {
    directory = await mkdtemp(join(await realpath(tmpdir()), 'dsh-rdc-visual-'));
    await writeFile(join(directory, 'request.json'), JSON.stringify({ operation: 'inspectCallstacks', capture }),
      { flag: 'wx' });
    await runWorker(qrenderdoc, directory, bounded);
    const { callstacks } = JSON.parse((await readBounded(join(directory, 'result.json'), 4096)).toString('utf8'));
    if (callstacks === 'present' || callstacks === 'absent') status = callstacks;
  } catch {
    // Do not infer absence from an unreadable capture or a failed worker.
  } finally {
    if (directory) {
      for (const name of ['result.json', 'request.json']) {
        try { await unlink(join(directory, name)); } catch (error) { if (error.code !== 'ENOENT') status = 'unknown'; }
      }
      try { await rmdir(directory); } catch { status = 'unknown'; }
    }
  }
  return bounded.aborted ? 'unknown' : status;
}

// Internal host helper: only pass paths obtained through the trusted picker and validated by its caller.
export async function exportReplayVisual({ capture, qrenderdoc, signal, eventId, resourceId, inputBinding }) {
  signal?.throwIfAborted();
  const input = inputBinding === undefined ? null : normalizeInputBinding(inputBinding);
  if (process.platform !== 'win32' || !isLocal(capture) || !/\.rdc$/i.test(capture) ||
      !isLocal(qrenderdoc) || win32.basename(qrenderdoc).toLowerCase() !== 'qrenderdoc.exe' ||
      (eventId !== undefined && !isEventId(eventId)) || (resourceId !== undefined && !isResourceId(resourceId)) ||
      (inputBinding !== undefined && (!input || !isEventId(eventId) || resourceId !== undefined))) {
    throw failure('VISUAL_REQUEST', 'Invalid local visual replay request.');
  }
  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const directory = await mkdtemp(join(await realpath(tmpdir()), 'dsh-rdc-visual-'));
  const request = join(directory, 'request.json');
  const result = join(directory, 'result.json');
  const png = join(directory, 'visual.png');
  try {
    await writeFile(request, JSON.stringify({ capture, eventId: eventId ?? null, resourceId: resourceId ?? null,
      inputBinding: input, maxBytes: MAX_PNG_BYTES }), { flag: 'wx' });
    await runWorker(qrenderdoc, directory, bounded);
    const { visual, error } = JSON.parse((await readBounded(result, 4096)).toString('utf8'));
    if (error === 'OPEN_CAPTURE' || error === 'OPEN_REPLAY' || error === 'EXPORT') {
      throw failure('VISUAL_' + error, 'RenderDoc could not export a local replay image.');
    }
    bounded.throwIfAborted();
    if (visual === null) return null;
    if (!visual || !isEventId(visual.eventId) || !isResourceId(visual.resourceId) ||
        (eventId !== undefined && visual.eventId !== eventId) ||
        (resourceId !== undefined && visual.resourceId !== resourceId) ||
        (input && (visual.resourceId !== input.resourceId || visual.inputBinding?.stage !== input.stage ||
          visual.inputBinding.resourceId !== input.resourceId || visual.inputBinding.mip !== input.mip ||
          visual.inputBinding.slice !== input.slice)) ||
        ![visual.adapter?.vendor, visual.adapter?.api].every(v =>
          typeof v === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(v))) {
      throw failure('VISUAL_RESULT', 'Invalid replay output identity.');
    }
    const data = await readBounded(png, MAX_PNG_BYTES);
    if (data.length < 45 || !data.subarray(0, 8).equals(PNG_SIGNATURE) ||
        data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR' ||
        !data.subarray(-12).equals(PNG_END)) {
      throw failure('VISUAL_RESULT', 'RenderDoc did not return a complete PNG image.');
    }
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    if (!width || !height || width > 4096 || height > 4096 || width * height > 8_388_608) {
      throw failure('VISUAL_RESULT', 'Invalid replay image dimensions.');
    }
    bounded.throwIfAborted();
    const { adapter: { vendor, api }, pixelShader } = visual;
    const value = { mime: 'image/png', base64: data.toString('base64'), eventId: visual.eventId,
      resourceId: visual.resourceId, adapter: { vendor, api } };
    if (isResourceId(pixelShader?.resourceId) && typeof pixelShader.name === 'string' && pixelShader.name.length <= 320) {
      value.pixelShader = { resourceId: pixelShader.resourceId, name: pixelShader.name };
    }
    if (typeof visual.blendEnabled === 'boolean') value.blendEnabled = visual.blendEnabled;
    return value;
  } catch (error) {
    if (bounded.reason === deadline.reason && deadline.aborted) throw failure('VISUAL_TIMEOUT', 'RenderDoc visual replay timed out.');
    if (signal?.aborted || /^VISUAL_/.test(error?.code ?? '')) throw error;
    throw failure('VISUAL_RESULT', 'RenderDoc visual replay did not produce a readable local result.');
  } finally {
    // Only these exact files and the private, newly-created directory belong to this call.
    let cleanupFailed = false;
    for (const path of [png, result, request]) {
      try { await unlink(path); } catch (error) { if (error.code !== 'ENOENT') cleanupFailed = true; }
    }
    try { await rmdir(directory); } catch { cleanupFailed = true; }
    if (cleanupFailed) throw failure('VISUAL_CLEANUP', 'The temporary visual replay output could not be removed.');
  }
}