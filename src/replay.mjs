import { spawn } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { embeddedReplay } from './embedded.mjs';

const worker = fileURLToPath(new URL('../replay/worker.py', import.meta.url));
const limit = 1024 * 1024;
const seconds = 75;
const timingPhases = ['replayInit', 'open', 'eventSwitch', 'readback', 'decode'];

function observedPhases(value, processMs) {
  const phases = {};
  for (const name of timingPhases) {
    const row = value?.[name];
    if (Number.isSafeInteger(row?.calls) && row.calls > 0 && row.calls <= 128
      && Number.isFinite(row.ms) && row.ms >= 0 && row.ms <= processMs) {
      phases[name] = { calls: row.calls, ms: row.ms };
    }
  }
  return phases;
}
export const replayModes = Object.freeze(['pixel', 'draw', 'resource', 'frame', 'scan', 'trace']);
const modes = new Set(replayModes);

function checkNumber(input, key, minimum = 0) {
  if (input[key] === undefined) return;
  if (!Number.isSafeInteger(input[key]) || input[key] < minimum || input[key] > 0xfffffffe) {
    throw new Error(`${key} must be an integer between ${minimum} and 4294967294`);
  }
}

export async function prepareRequest(input, { workspace = process.cwd() } = {}) {
  if (!modes.has(input.mode)) throw new Error('Unknown RDC diagnosis mode');
  const remote = input.replayTarget === 'remote';
  if (input.replayTarget !== undefined && !['local', 'remote'].includes(input.replayTarget)) throw new Error('Invalid replay target');
  const root = await realpath(workspace);
  let capture;
  if (remote) {
    if (input.capture !== undefined) throw new Error('Remote replay only accepts the operator-configured capture; omit capture');
    if (!process.env.DSH_RDC_REMOTE_HOST || !process.env.DSH_RDC_REMOTE_CAPTURE) throw new Error('No operator-configured remote replay host and capture');
    capture = '[operator-configured remote capture]';
  } else {
    if (typeof input.capture !== 'string' || input.capture.length > 4096 || !/\.rdc$/i.test(input.capture)) throw new Error('Expected a local .rdc capture');
    const assertInside = (path) => {
      const rel = relative(root, path);
      if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) || !/\.rdc$/i.test(path)
        || (process.platform === 'win32' && rel.includes(':'))) {
        throw new Error('Capture must resolve to an .rdc file inside the current workspace');
      }
    };
    const requested = resolve(root, input.capture);
    assertInside(requested);
    capture = await realpath(requested);
    assertInside(capture);
    if (!(await stat(capture)).isFile()) throw new Error('Expected a regular capture file');
  }
  for (const k of ['x', 'y', 'mip', 'slice', 'sample']) checkNumber(input, k);
  for (const k of ['eventId', 'throughEventId', 'expectedEventId']) checkNumber(input, k, 1);
  if (input.mode === 'pixel' && (input.x === undefined || input.y === undefined)) throw new Error('Pixel tracing requires x and y');
  if (input.mode === 'draw' && input.eventId === undefined) throw new Error('Draw tracing requires eventId');
  if (input.mode === 'resource' && input.resourceId === undefined && input.eventId === undefined) {
    throw new Error('Resource tracing requires resourceId or eventId');
  }
  if (input.mode === 'pixel' && input.resourceId === undefined && input.eventId === undefined && input.throughEventId === undefined) {
    throw new Error('Pixel tracing requires a resourceId or a render-target eventId');
  }
  if (input.vendor !== undefined && !['AMD', 'NVIDIA', 'INTEL'].includes(input.vendor)) throw new Error('Unsupported replay vendor');
  for (const k of ['resourceId', 'expectedResourceId']) {
    if (input[k] !== undefined && (typeof input[k] !== 'string' || !/^(?:ResourceId::)?[0-9]{1,20}$/.test(input[k]))) {
      throw new Error(`Invalid ${k}; use a numeric RenderDoc resource ID`);
    }
  }
  const binding = input.binding;
  if (binding !== undefined) {
    if (typeof binding === 'string') {
      if (!/^[A-Za-z]+(?::[0-9]{1,9})?$/.test(binding)) throw new Error('Invalid binding selector');
    } else {
      const keys = ['kind', 'stage', 'slot', 'arrayElement'];
      if (!binding || typeof binding !== 'object' || Array.isArray(binding) || !Object.keys(binding).length
        || !Object.keys(binding).every(key => keys.includes(key))) throw new Error('Invalid binding selector');
      if (binding.kind !== undefined && !['colorTarget', 'depthTarget', 'readOnly', 'readWrite', 'constantBuffer'].includes(binding.kind)) {
        throw new Error('Invalid binding kind');
      }
      if (binding.stage !== undefined && (typeof binding.stage !== 'string' || !/^[A-Za-z]{1,32}$/.test(binding.stage))) throw new Error('Invalid binding stage');
      checkNumber(binding, 'slot');
      checkNumber(binding, 'arrayElement');
    }
  }
  const selection = {};
  for (const k of ['x', 'y', 'mip', 'slice', 'sample', 'eventId', 'throughEventId', 'resourceId', 'vendor', 'expectedResourceId', 'binding']) {
    if (input[k] !== undefined) selection[k] = input[k];
  }
  const query = { capture, mode: input.mode, ...selection };
  if (remote) query.replayTarget = 'remote';
  if (input.mode === 'trace') {
    if ([input.eventId, input.x, input.y].some(value => value === undefined)) throw new Error('Trace requires eventId, x and y');
    checkNumber(input, 'primitive');
    query.primitive = input.primitive;
  }
  if (input.mode === 'scan') {
    for (const key of ['maxEvents', 'maxTargets']) {
      checkNumber(input, key, 1);
      if (input[key] > 128) throw new Error(`${key} must be at most 128`);
      query[key] = input[key];
    }
  }
  if (input.mode === 'frame' && input.expectedEventId !== undefined) query.expectedEventId = input.expectedEventId;
  if (input.actionName !== undefined || input.actionOffset !== undefined) {
    if (input.mode !== 'frame') throw new Error('Action lookup is only available in frame mode');
    if (input.actionName !== undefined && (typeof input.actionName !== 'string' || !input.actionName.trim() || input.actionName.length > 120)) {
      throw new Error('actionName must be a non-empty string of at most 120 characters');
    }
    checkNumber(input, 'actionOffset');
    query.actionName = input.actionName;
    query.actionOffset = input.actionOffset;
  }
  if (input.mode === 'pixel') {
    query.targetEventId = input.eventId;
    query.eventId = input.throughEventId;
    query.targetEventId ??= input.resourceId === undefined ? input.throughEventId : undefined;
  }
  return { root, query, selection };
}

export async function collectEvidence(input, options = {}) {
  const start = performance.now();
  const signal = options.signal;
  signal?.throwIfAborted();
  const { root, query, selection } = await prepareRequest(input, options);
  signal?.throwIfAborted();
  const python = options.python ?? process.env.DSH_RDC_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const embedded = options.qrenderdoc ?? (options.python === undefined ? process.env.DSH_RDC_QRENDERDOC : undefined);
  const payload = embedded ? await embeddedReplay(embedded, root, query, { signal, seconds, limit })
    : await pythonReplay(python, root, query, signal);
  const decodeStart = performance.now();
  const report = decodeReport(payload.bytes.toString("utf8"), payload.code, query, payload.detail);
  const reportDecodeMs = performance.now() - decodeStart;
  const phases = observedPhases(report.timings, payload.processMs);
  const { timingVersions, ...evidenceReport } = report;
  const versions = {};
  for (const key of ["python", "renderdoc"]) {
    if (typeof timingVersions?.[key] === "string" && /^[0-9][A-Za-z0-9.+_-]{0,63}$/.test(timingVersions[key])) {
      versions[key] = timingVersions[key];
    }
  }
  const selected = { ...selection, ...report.selection };
  return { ...evidenceReport, selection: selected, timings: {
    schemaVersion: 1,
    transport: embedded ? "qrenderdoc" : "python",
    host: { totalMs: performance.now() - start, processMs: payload.processMs, reportDecodeMs },
    phases,
    versions,
  } };
}

function pythonReplay(python, root, query, signal) {
  return new Promise((accept, reject) => {
    const processStart = performance.now();
    const child = spawn(python, ["-B", "-X", "utf8", worker], {
      cwd: root, windowsHide: true, shell: false, stdio: ["pipe", "pipe", "pipe"],
    });
    const out = [];
    const err = [];
    let bytes = 0;
    let errBytes = 0;
    let failure;
    const stop = (error) => {
      if (failure) return;
      failure = error;
      child.kill("SIGKILL");
    };
    const abort = () => stop(signal.reason ?? new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(() => stop(Object.assign(new Error(`RenderDoc replay timed out after ${seconds} seconds`), { code: 'REPLAY_TIMEOUT' })), seconds * 1000);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    child.on("error", (error) => { failure ??= new Error(`Cannot launch configured Python: ${error.message}`); });
    child.stdin.on("error", (error) => { if (error.code !== "EPIPE") stop(error); });
    child.stdout.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > limit) stop(new Error("RenderDoc replay evidence exceeded 1 MiB"));
      else out.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      if (errBytes >= 8192) return;
      err.push(chunk.subarray(0, 8192 - errBytes));
      errBytes += chunk.length;
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (failure) return reject(failure);
      const processMs = performance.now() - processStart;
      accept({ code, processMs, bytes: Buffer.concat(out), detail: Buffer.concat(err).toString("utf8").trim() });
    });
    child.stdin.end(JSON.stringify(query) + "\n");
  });
}

function decodeReport(raw, code, query, detail = "") {
  let value;
  try { value = JSON.parse(raw); } catch {
    throw new Error(`RenderDoc produced no valid JSON (exit ${code})${detail ? ": " + detail : ""}`);
  }
  if (code !== 0 || value?.error) {
    const message = typeof value?.error === "string" ? value.error : value?.error?.message;
    throw new Error(message || detail || `RenderDoc failed (exit ${code})`);
  }
  if (value?.schemaVersion !== 1 || value.mode !== query.mode || !Array.isArray(value.limitations)
    || !value.evidence || typeof value.evidence !== "object" || Array.isArray(value.evidence)) {
    throw new Error("Unexpected RenderDoc evidence schema");
  }
  return value;
}
