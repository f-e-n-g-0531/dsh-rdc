import { lstat, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { homedir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { inspectSupportPath } from './support-inventory.mjs';
import { buildTroubleshootingPrompt } from './troubleshooting-prompt.mjs';

export const CAPS = Object.freeze({ maxEvents: 32, maxTargets: 32 });
const text = value => typeof value === 'string' && value.length > 0 && value.length <= 4096 && !value.includes('\0');
function denied(code, message) { throw Object.assign(new Error(message), { code }); }
const local = path => text(path) && /^[a-z]:[\\/]/i.test(path) && !path.slice(2).includes(':');

export async function executablePath(path) {
  if (!local(path) || basename(path).toLowerCase() !== 'qrenderdoc.exe') return null;
  try {
    const canonical = await realpath(path);
    if (!local(canonical) || basename(canonical).toLowerCase() !== 'qrenderdoc.exe') return null;
    if ((await stat(canonical)).isFile() && (await stat(join(dirname(canonical), 'renderdoc.dll'))).isFile()) return canonical;
  } catch { /* unavailable candidate */ }
  return null;
}

export function detectionCandidates(env = process.env) {
  const candidates = [env.DSH_RDC_QRENDERDOC];
  const path = (env.PATH ?? '').split(';').slice(0, 128).map(p => p.trim().replace(/^"|"$/g, ''));
  const scoopRoots = [env.SCOOP, env.SCOOP_GLOBAL, join(homedir(), 'scoop'),
    ...path.filter(p => local(p) && basename(p).toLowerCase() === 'shims').map(dirname)];
  for (const root of [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(local)) {
    candidates.push(join(root, 'RenderDoc', 'qrenderdoc.exe'));
  }
  for (const root of scoopRoots.filter(local)) candidates.push(join(root, 'apps', 'renderdoc', 'current', 'qrenderdoc.exe'));
  for (const dir of path.filter(local)) candidates.push(join(dir, 'qrenderdoc.exe'));
  return [...new Set(candidates.filter(local))];
}

async function executableStatus(saved, lookup, candidates) {
  if (saved) {
    const path = await lookup(saved);
    return path ? { state: 'configured', path } : { state: 'invalid', path: saved };
  }
  for (const candidate of candidates()) {
    const path = await lookup(candidate);
    if (path) return { state: 'detected', path };
  }
  return { state: 'missing' };
}


function assertPayload(action, args) {
  const fields = { status: [], progress: [], pickCapture: [], pickExecutable: [], pickPath: ['kind'], clearPath: ['kind'], checkPath: ['kind'], inputImage: ['captureId', 'runId', 'stepIndex', 'bindingIndex'], scan: ['captureId'], diagnose: ['captureId', 'symptom'],
    pixel: ['captureId', 'scanId', 'row'], trace: ['captureId', 'scanId', 'row'], pickComparisonCapture: [],
    comparePixels: ['captureId', 'comparisonCaptureId', 'eventId', 'resourceId', 'comparisonEventId',
      'comparisonResourceId', ...PIXEL_POINT] };
  if (!Object.hasOwn(fields, action) || !args || typeof args !== 'object' || Array.isArray(args) ||
    Object.keys(args).some(k => !fields[action].includes(k))) {
    denied('REQUEST', 'Unsupported RDC diagnostics request.');
  }
}

export async function selectedSupportPath(path, kind) {
  const formats = kind === 'pdbFile' ? /[.]pdb$/i : kind === 'shaderCacheFile' ? /[.](?:7z|zip)$/i : null;
  try {
    if (!local(path)) throw new Error();
    const canonical = await realpath(path);
    if (!local(canonical)) throw new Error();
    for (let entry = path; ; entry = dirname(entry)) {
      if ((await lstat(entry)).isSymbolicLink()) throw new Error();
      if (dirname(entry) === entry) break;
    }
    const info = await stat(canonical);
    if (formats ? !info.isFile() || !formats.test(canonical) : !info.isDirectory()) throw new Error();
    return canonical;
  } catch { denied('SETTINGS_PATH', 'Select an existing folder or a supported local file.'); }
}

async function fileIdentity(path) {
  const info = await stat(path, { bigint: true });
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
}

// The native picker, not RPC input, chooses the exact local capture.
export async function selectedCapture(path, prepare) {
  if (!local(path) || !/\.rdc$/i.test(path)) denied('CAPTURE', 'Select a local .rdc file.');
  const canonical = await realpath(path);
  if (!local(canonical) || !/\.rdc$/i.test(canonical)) denied('CAPTURE', 'Select a local .rdc file.');
  const replayRoot = dirname(canonical);
  await prepare({ mode: 'scan', capture: canonical }, { workspace: replayRoot });
  return { path: canonical, replayRoot, identity: await fileIdentity(canonical) };
}

// A bound shader, normal pipeline state, or a black intermediate is not visual fault evidence.
export function measuredVisualTarget(result) {
  const { status, eventId, targetResourceId, evidenceStep } = result.verdict ?? {};
  if (status !== 'supported' || !Number.isInteger(eventId) || eventId < 1 ||
      typeof targetResourceId !== 'string' || !/^ResourceId::[1-9][0-9]{0,19}$/.test(targetResourceId)) return null;
  const step = result.steps?.find(row => row.index === evidenceStep && row.status === 'completed');
  const ev = step?.evidence;
  const nonFinite = value => ['NaN', 'Infinity', '-Infinity'].includes(value);
  const base = row => row.mip === 0 && row.slice === 0 && row.sample === 0;
  // AI evidence lists wrap retained rows in { total, omitted, items }.
  const items = list => Array.isArray(list?.items) ? list.items : [];
  const scanHit = step?.action?.mode === 'scan' && items(ev?.scan?.targets).some(row =>
    row?.status === 'scanned' && row.eventId === eventId && row.resourceId === targetResourceId && base(row) &&
    Object.entries(row.nonFinite ?? {}).some(([kind, count]) => nonFinite(kind) && Number.isInteger(count) && count > 0));
  const pixelHit = step?.action?.mode === 'pixel' && ev?.resourceId === targetResourceId && base(ev) &&
    items(ev.history).some(row => row?.eventId === eventId && Array.isArray(row.after) && row.after.some(nonFinite));
  return scanHit || pixelHit ? { eventId, resourceId: targetResourceId } : null;
}

function projection(report, action) {
  const { adapter, limitations, evidence } = report;
  if (action === 'scan' && evidence.scan) return { adapter, limitations, scan: evidence.scan };
  if (action === 'pixel' && Array.isArray(evidence.history)) {
    return { adapter, limitations, history: evidence.history, historyComplete: evidence.historyComplete === true };
  }
  if (action === 'trace' && evidence.trace) return { adapter, limitations, trace: evidence.trace };
  denied('RESULT', 'The installed replay backend returned unexpected evidence.');
}

const PIXEL_POINT = ['x', 'y', 'mip', 'slice', 'sample'];
const validUint = (value, min = 0) => Number.isSafeInteger(value) && value >= min && value <= 0xfffffffe;
const resourceNumber = /^(?:ResourceId::)?([1-9][0-9]{0,19})$/;
function comparisonSelection(eventId, resourceId) {
  const number = typeof resourceId === 'string' && resourceNumber.exec(resourceId)?.[1];
  if (!validUint(eventId, 1) || !number || BigInt(number) > 0xffffffffffffffffn) {
    denied('COMPARISON_INPUT', 'Each capture requires its own EID and RenderDoc resource ID.');
  }
  return { eventId, resourceId: `ResourceId::${number}` };
}

function sameCapture(left, right) {
  return left.path.toLowerCase() === right.path.toLowerCase() || left.identity === right.identity;
}

function comparisonEvidence(report, selection, point) {
  const { adapter, limitations, evidence } = report ?? {};
  const context = { ...selection, adapter, limitations };
  const { eventId, resourceId } = selection;
  if (!Array.isArray(evidence?.history) || evidence.resourceId !== resourceId || evidence.throughEventId !== eventId ||
      PIXEL_POINT.some(key => evidence[key] !== point[key])) return { ...context, status: 'selectionUnavailable' };
  // Earlier writes belong to the history query, not the requested event. Do not align fragments across captures.
  const rows = evidence.history.filter(row => row?.eventId === eventId);
  const historyComplete = evidence.historyComplete === true;
  if (!rows.length) return { ...context, historyComplete, status: 'eventUnavailable' };
  const cap = 64;
  return { ...context, status: 'observed', historyComplete, omittedRows: Math.max(0, rows.length - cap),
    rows: rows.slice(0, cap).map(({ fragmentIndex, before, shader, after, failures, passed }) =>
      ({ fragmentIndex, before, shader, after, failures, passed })),
  };
}

const inventoryKey = path => createHash('sha256').update(path).digest('hex');
const inventoryKinds = ['pdb', 'shaderCache'];
function cachedInventory(raw, path) {
  if (!path || typeof raw !== 'string' || raw.length > 65_536) return undefined;
  try {
    const { key, checkedAt, result } = JSON.parse(raw);
    if (key !== inventoryKey(path) || !Number.isSafeInteger(checkedAt) || checkedAt <= 0 ||
        result?.state !== 'ok' || !Array.isArray(result.files) || result.files.length > 64 ||
        !result.files.every(row => typeof row?.path === 'string' && row.path.length <= 512 &&
          row.path.split('/').every(part => part && part !== '..' && part !== '.') && !/[:\\]/.test(row.path)) ||
        ![result.matched, result.visited, result.skipped].every(n => Number.isSafeInteger(n) && n >= 0) ||
        typeof result.truncated !== 'boolean') return undefined;
    return { state: 'ok', files: result.files.map(({ path }) => ({ path })), matched: result.matched,
      visited: result.visited, skipped: result.skipped, truncated: result.truncated, checkedAt };
  } catch { return undefined; }
}

export function createReplayUi({ getBackend, getSaved, save, pick, diagnose, exportVisual, inspectLocalInputs, getPaths = () => ({}), savePath, readInventory, saveInventory, inspectPath = inspectSupportPath, validatePath = selectedSupportPath, platform = process.platform,
  lookupExecutable = executablePath, candidates = detectionCandidates, verifyCapture = selectedCapture }) {
  const shutdown = new AbortController();
  let work;
  let capture;
  let comparisonCapture;
  let scan;
  let investigation;
  let inputEvidence;

  async function dispatch(action, args, signal, peer) {
    if (peer?.principal?.kind !== 'owner' || peer.interactions !== 'answer') {
      denied('OWNER', 'This action is available only in the local owner interface.');
    }
    assertPayload(action, args);
    if (platform !== 'win32') denied('PLATFORM', 'This RDC panel requires Windows.');
    const combined = AbortSignal.any([signal, shutdown.signal, peer.signal]);
    combined.throwIfAborted();
    // Read-only status must remain available while a picker or replay is settling.
    if (action === 'status') {
      await getBackend();
      const renderDoc = await executableStatus(getSaved(), lookupExecutable, candidates);
      const paths = getPaths();
      const response = { renderDoc, paths };
      if (readInventory) response.inventories = Object.fromEntries(inventoryKinds.flatMap(kind => {
        const snapshot = cachedInventory(readInventory(kind), paths[kind]);
        return snapshot ? [[kind, snapshot]] : [];
      }));
      return response;
    }
    if (action === 'progress') return investigation?.peer === peer ? investigation.step : null;
    if (work) denied('BUSY', 'The previous operation is still finishing. Try again shortly.');
    const job = run(action, args, combined, peer);
    work = job;
    try { return await job; }
    finally { if (work === job) work = undefined; }
  }

  async function run(action, args, signal, peer) {
    if (action === 'checkPath') {
      const { kind } = args;
      if (!['pdb', 'shaderCache'].includes(kind)) denied('REQUEST', 'Unsupported symbol setting.');
      const path = getPaths()[kind] || '';
      const result = await inspectPath(path, kind, { signal });
      signal.throwIfAborted();
      if (!path || !saveInventory) return result;
      if (getPaths()[kind] !== path) denied('SETTINGS_PATH', 'The configured path changed during the check.');
      const checkedAt = Date.now();
      const stored = result.state === 'ok' ? JSON.stringify({ key: inventoryKey(path), checkedAt, result }) : '';
      try { await saveInventory(kind, stored); }
      catch { return { ...result, checkedAt, saveFailed: true }; }
      return { ...result, checkedAt };
    }
    if (capture && capture.peer !== peer) capture = scan = inputEvidence = undefined;
    if (comparisonCapture && comparisonCapture.peer !== peer) comparisonCapture = undefined;
    if (action === 'pickPath' || action === 'clearPath') {
      const kind = args.kind;
      const key = kind === 'pdbFile' ? 'pdb' : kind === 'shaderCacheFile' ? 'shaderCache' : kind;
      if (!['pdb', 'shaderCache'].includes(key) || (action === 'clearPath' && key !== kind)) denied('REQUEST', 'Unsupported symbol setting.');
      if (!savePath) denied('SAVE', 'Plugin settings cannot be saved in this profile.');
      let value = '';
      if (action === 'pickPath') {
        const choice = await pick(kind, undefined, signal);
        if (choice === null) return null;
        value = await validatePath(choice, kind);
      }
      signal.throwIfAborted();
      await savePath(key, value);
      return getPaths();
    }
    const backend = await getBackend();
    const status = () => executableStatus(getSaved(), lookupExecutable, candidates);
    if (action === 'pickExecutable') {
      const path = await pick('executable', undefined, signal);
      if (path === null) return null;
      const validated = await lookupExecutable(path);
      if (!validated) denied('EXECUTABLE', 'Select an installed local qrenderdoc.exe.');
      signal.throwIfAborted();
      await save(validated);
      inputEvidence = undefined;
      return { state: 'configured', path: validated };
    }
    if (action === 'pickCapture' || action === 'pickComparisonCapture') {
      const comparing = action === 'pickComparisonCapture';
      const current = comparing ? comparisonCapture ?? capture : capture;
      const path = await pick('capture', current ? dirname(current.path) : undefined, signal);
      if (path === null) return null;
      const checked = await verifyCapture(path, backend.prepareRequest);
      signal.throwIfAborted();
      const selected = { ...checked, id: randomUUID(), peer };
      if (comparing) {
        if (capture && sameCapture(selected, capture)) denied('COMPARISON_SAME', 'Choose a different capture for side B.');
        comparisonCapture = selected;
      } else {
        capture = selected;
        scan = inputEvidence = undefined;
      }
      return { id: selected.id, path: selected.path };
    }
    if (action === 'comparePixels') {
      if (!capture || capture.id !== args.captureId || !comparisonCapture || comparisonCapture.id !== args.comparisonCaptureId) {
        denied('COMPARISON_CAPTURE', 'Select both captures again.');
      }
      if (sameCapture(capture, comparisonCapture)) denied('COMPARISON_SAME', 'Choose two different captures.');
      const point = Object.fromEntries(PIXEL_POINT.map(key => [key, args[key]]));
      if (!PIXEL_POINT.every(key => validUint(point[key]))) {
        denied('COMPARISON_INPUT', 'Specify a shared integer X, Y, mip, slice and sample.');
      }
      const selectionA = comparisonSelection(args.eventId, args.resourceId);
      const selectionB = comparisonSelection(args.comparisonEventId, args.comparisonResourceId);
      const renderDoc = await status();
      if (!['configured', 'detected'].includes(renderDoc.state)) denied('NO_RENDERDOC', 'Choose an installed qrenderdoc.exe first.');
      const selectedA = capture;
      const selectedB = comparisonCapture;
      const stillSelected = async selected => {
        signal.throwIfAborted();
        try {
          const checked = await verifyCapture(selected.path, backend.prepareRequest);
          signal.throwIfAborted();
          if (checked.path === selected.path && checked.identity === selected.identity) return true;
        } catch { signal.throwIfAborted(); }
        if (capture === selected) capture = scan = inputEvidence = undefined;
        if (comparisonCapture === selected) comparisonCapture = undefined;
        return false;
      };
      const replay = async (selected, selection) => {
        if (!await stillSelected(selected)) return { ...selection, status: 'captureUnavailable' };
        try {
          const report = await backend.collectEvidence({ mode: 'pixel', capture: selected.path, replayTarget: 'local',
            ...selection, throughEventId: selection.eventId, ...point },
          { workspace: selected.replayRoot, qrenderdoc: renderDoc.path, signal });
          signal.throwIfAborted();
          return comparisonEvidence(report, selection, point);
        } catch (error) {
          signal.throwIfAborted();
          const timedOut = error?.code === 'REPLAY_TIMEOUT' || /timed out/i.test(error?.message ?? '');
          return { ...selection, status: timedOut ? 'replayTimeout' : 'replayUnavailable' };
        }
      };
      // Keep the same serialized local replay lane as the other panel operations.
      let left = await replay(selectedA, selectionA);
      if (left.status !== 'captureUnavailable' && !await stillSelected(selectedA)) {
        left = { ...selectionA, status: 'captureUnavailable' };
      }
      let right = await replay(selectedB, selectionB);
      if (right.status !== 'captureUnavailable' && !await stillSelected(selectedB)) {
        right = { ...selectionB, status: 'captureUnavailable' };
      }
      if (left.status !== 'captureUnavailable' && !await stillSelected(selectedA)) {
        left = { ...selectionA, status: 'captureUnavailable' };
      }
      return { point, left, right };
    }
    if (!capture || capture.id !== args.captureId) denied('CAPTURE', 'Select the capture again.');
    const checked = await verifyCapture(capture.path, backend.prepareRequest);
    if (checked.path !== capture.path || checked.identity !== capture.identity) {
      capture = scan = undefined;
      denied('CHANGED', 'The capture has changed. Select it again.');
    }
    const renderDoc = await status();
    if (!['configured', 'detected'].includes(renderDoc.state)) denied('NO_RENDERDOC', 'Choose an installed qrenderdoc.exe first.');
    if (action === 'inputImage') {
      if (!exportVisual || !inputEvidence || inputEvidence.runId !== args.runId || inputEvidence.captureId !== capture.id ||
          inputEvidence.peer !== peer || inputEvidence.renderDoc !== renderDoc.path || !Number.isInteger(args.stepIndex) || !Number.isInteger(args.bindingIndex) || args.bindingIndex < 0) {
        denied('RESULT', 'Run AI diagnosis again before viewing input textures.');
      }
      const step = inputEvidence.steps.find(row => row.index === args.stepIndex && row.status === 'completed');
      const ev = step?.evidence;
      const eventId = step?.action?.mode === 'draw' ? ev?.event?.eventId :
        step?.action?.mode === 'resource' ? ev?.bindingEventId : undefined;
      const binding = (ev?.pipeline?.bindings ?? ev?.bindings)?.items?.[args.bindingIndex];
      if (!Number.isInteger(eventId) || eventId <= 0 || binding?.kind !== 'readOnly' || binding.staticallyUnused === true ||
          typeof binding.resourceId !== 'string' || typeof binding.stage !== 'string' || binding.firstMip !== 0 || binding.firstSlice !== 0) return null;
      let image;
      try {
        image = await exportVisual({ capture: capture.path, qrenderdoc: renderDoc.path, signal, eventId,
          inputBinding: { stage: binding.stage, resourceId: binding.resourceId, mip: 0, slice: 0 } });
      } catch { signal.throwIfAborted(); return null; }
      const after = await verifyCapture(capture.path, backend.prepareRequest);
      if (after.path !== capture.path || after.identity !== capture.identity) {
        capture = scan = inputEvidence = undefined;
        denied('CHANGED', 'The capture changed during replay. Select it again.');
      }
      signal.throwIfAborted();
      return image?.eventId === eventId && image.resourceId === binding.resourceId ? { ...image, kind: 'input' } : null;
    }
    if (action === 'diagnose') {
      inputEvidence = undefined;
      if (args.symptom !== undefined && (typeof args.symptom !== 'string' || args.symptom.length > 400)) {
        denied('REQUEST', 'Describe the symptom in at most 400 characters.');
      }
      if (!diagnose) denied('AI_UNAVAILABLE', 'AI diagnostics is not configured.');
      const selected = capture;
      const bounded = signal;
      const assertSelected = async () => {
        bounded.throwIfAborted();
        const value = await verifyCapture(selected.path, backend.prepareRequest);
        if (value.path !== selected.path || value.identity !== selected.identity) {
          capture = scan = undefined;
          denied('CHANGED', 'The capture changed. Select it again.');
        }
      };
      const collect = async options => {
        await assertSelected();
        let value;
        try {
          value = await backend.collectEvidence({ ...options, capture: selected.path, replayTarget: 'local' },
            { workspace: selected.replayRoot, qrenderdoc: renderDoc.path, signal: bounded });
        } catch (err) {
          bounded.throwIfAborted();
          const code = err?.code === 'REPLAY_TIMEOUT' || /timed out/i.test(err?.message ?? '') ? 'REPLAY_TIMEOUT' :
            options.mode === 'resource' ? 'REPLAY_RESOURCE' : 'REPLAY_FAILED';
          denied(code, 'The replay evidence query did not complete.');
        }
        await assertSelected();
        return value;
      };
      const description = args.symptom ?? '';
      if (/(?:[a-z]:[\\/]|\\\\|file:\/\/|(?:^|\s)\/(?:[^\s/]+\/)+)/i.test(description) ||
          description.toLowerCase().includes(basename(selected.path).toLowerCase())) {
        denied('REQUEST', 'Describe the symptom without local paths or capture filenames.');
      }
      const active = { peer, step: null };
      investigation = active;
      try {
        let localInputs;
        if (inspectLocalInputs) {
          active.step = { status: 'running', mode: 'localInputs' };
          localInputs = await inspectLocalInputs({ paths: getPaths(), capture: selected.path, qrenderdoc: renderDoc.path, signal: bounded });
          await assertSelected();
        }
        const result = await diagnose({ symptom: description, signal: bounded, collect, localInputs,
          onStep: step => { active.step = { index: step.index, status: step.status, mode: step.action?.mode }; } });
        let visual = null;
        let targetVisual = null;
        if (exportVisual && !bounded.aborted) {
          await assertSelected();
          active.step = { status: 'running', mode: 'screenshot' };
          const opts = { capture: selected.path, qrenderdoc: renderDoc.path, signal: bounded };
          const safeExport = async request => {
            try { return await exportVisual(request); } catch { return null; }
          };
          const frame = await safeExport(opts);
          if (frame) visual = { ...frame, kind: 'final' };
          signal.throwIfAborted();
          if (!bounded.aborted) {
            await assertSelected();
            const target = measuredVisualTarget(result);
            if (target) {
              const shot = await safeExport({ ...opts, ...target });
              if (shot?.eventId === target.eventId && shot.resourceId === target.resourceId) {
                targetVisual = { ...shot, kind: 'target' };
              }
            }
          }
          signal.throwIfAborted();
          if (!bounded.aborted) await assertSelected();
        }
        const runId = randomUUID();
        inputEvidence = { runId, captureId: selected.id, peer, renderDoc: renderDoc.path, steps: result.steps ?? [] };
        const troubleshootingPrompt = buildTroubleshootingPrompt({ result, captureCallstacks: localInputs?.captureCallstacks, targetVisual });
        return { ...result, visual, targetVisual, runId, troubleshootingPrompt, localInputs };
      } finally { if (investigation === active) investigation = undefined; }
    }
    const request = { mode: action, capture: capture.path, replayTarget: 'local' };
    if (action === 'scan') {
      Object.assign(request, CAPS);
      scan = undefined;
    } else {
      if (!scan || scan.id !== args.scanId || scan.renderDoc !== renderDoc.path || !Number.isInteger(args.row) || args.row < 0) {
        denied('RESULT', 'Run the scan again before inspecting a candidate.');
      }
      const row = scan.candidates[args.row];
      if (!row) denied('RESULT', 'The selected scan candidate is unavailable.');
      const { eventId, x, y, sample, resourceId, mip, slice } = row;
      if (action === 'trace' && scan.api !== 'D3D11') denied('TRACE', 'Shader trace is supported only for D3D11 replay.');
      Object.assign(request, { eventId, x, y, sample }, action === 'pixel' ? { throughEventId: eventId, resourceId, mip, slice } : {});
    }
    signal.throwIfAborted();
    const value = projection(await backend.collectEvidence(request, { workspace: capture.replayRoot, qrenderdoc: renderDoc.path, signal }), action);
    const after = await verifyCapture(capture.path, backend.prepareRequest);
    if (after.path !== capture.path || after.identity !== capture.identity) {
      capture = scan = undefined;
      denied('CHANGED', 'The capture changed during replay. Select it again.');
    }
    signal.throwIfAborted();
    if (action === 'scan') {
      scan = { id: randomUUID(), renderDoc: renderDoc.path, api: value.adapter?.api, candidates: value.scan.candidates };
      value.id = scan.id;
    }
    return value;
  }

  return { dispatch, async dispose() { shutdown.abort(); await work?.catch(() => {}); capture = comparisonCapture = scan = inputEvidence = undefined; } };
}
