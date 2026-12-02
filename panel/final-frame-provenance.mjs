// Construct only from projected replay facts. Edges point upstream, never from matching coordinates.
const MAX_DEPTH = 3;
const MAX_INPUTS = 3;
const MAX_REPLAYS = 20;
const MAX_OBSERVATIONS = 24;
const MAX_UINT = 0xfffffffe;
const items = group => group?.items ?? [];
const eventIdValid = id => Number.isSafeInteger(id) && id > 0 && id <= MAX_UINT;
const compareNumber = (a, b) => (a ?? -1) - (b ?? -1);
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const nonFinite = ['NaN', 'Infinity', '-Infinity'];
const point = (eventId, resourceId) => ({ eventId, resourceId });
const transferFlag = usage => ['Copy', 'CopyDst'].includes(usage) ? 'Copy' :
  ['Resolve', 'ResolveDst'].includes(usage) ? 'Resolve' : undefined;
const graphicsWriter = usage => ['ColorTarget', 'DepthStencilTarget'].includes(usage);
const boundaryUsage = usage => ['Clear', 'Discard', 'CPUWrite', 'GenMips', 'StreamOut', 'ASBuild', 'ASCopy'].includes(usage);
const writeUsage = usage => !!usage && (boundaryUsage(usage) || graphicsWriter(usage) ||
  transferFlag(usage) || usage.endsWith('_RWResource'));
const subresource = row => Object.fromEntries(['mip', 'slice', 'sample'].filter(key =>
  Number.isSafeInteger(row[key]) && row[key] >= 0).map(key => [key, row[key]]));

export function finalFrameProvenance(steps, userPixel, attempt) {
  const anchor = steps.find(step => step.evidence?.finalPresent);
  if (!anchor) return {};
  const present = anchor.evidence.finalPresent;
  const root = point(present.eventId, present.resourceId);
  const provenance = { present: { ...root, evidenceStep: anchor.index }, nodes: [], edges: [], observations: [], gaps: [] };
  let nextAction;
  const remaining = steps.length - anchor.index < MAX_REPLAYS;
  const replay = (plan, matches) => {
    const prior = steps.find(({ action }) => action.mode === plan.mode && matches(action));
    if (prior || nextAction || !remaining || !attempt) return prior;
    nextAction = attempt(plan);
  };
  const gap = (subject, code, evidenceStep) => {
    provenance.gaps.push({ code, ...subject, ...(evidenceStep !== undefined && { evidenceStep }) });
  };
  const unavailable = (subject, name, step, fallback) => {
    gap(subject, !step && !remaining ? 'replayLimit' : step?.errorCode === 'REPLAY_TIMEOUT' ? 'replayTimeout' : name,
      step?.index ?? fallback);
  };
  const edge = (from, to, kind, evidenceSteps, fields) => {
    provenance.edges.push({ from, to, kind, evidenceSteps: [...new Set(evidenceSteps)], ...fields });
  };
  const observe = (subject, role, kind, source, step, row, coordinates = false) => {
    const fields = subresource(row);
    if (coordinates && [row.x, row.y].every(value => Number.isSafeInteger(value) && value >= 0)) {
      fields.x = row.x; fields.y = row.y;
    }
    const value = { ...subject, role, kind, source, evidenceStep: step.index, ...fields };
    if (provenance.observations.some(existing => JSON.stringify(existing) === JSON.stringify(value))) return;
    if (provenance.observations.length < MAX_OBSERVATIONS) provenance.observations.push(value);
    else if (!provenance.gaps.some(item => item.code === 'observationLimit')) gap(subject, 'observationLimit', step.index);
  };
  const scan = (subject, role, evidenceStep) => {
    const { eventId, resourceId } = subject;
    const step = replay({ mode: 'scan', eventId, resourceId, maxEvents: 1, maxTargets: 1 }, action =>
      action.eventId === eventId && action.resourceId === resourceId);
    if (nextAction) return;
    const info = step?.evidence?.scan;
    const targets = items(info?.targets).filter(row => row.eventId === eventId && row.resourceId === resourceId && row.status === 'scanned');
    const candidates = items(info?.candidates).filter(row => row.eventId === eventId && row.resourceId === resourceId && nonFinite.includes(row.kind));
    for (const row of targets) for (const kind of nonFinite) {
      if (row.nonFinite?.[kind] > 0) observe(subject, role, kind, 'scanTarget', step, row);
    }
    const examples = new Set();
    for (const row of candidates) {
      const key = JSON.stringify([row.kind, subresource(row)]);
      if (examples.has(key)) continue;
      examples.add(key);
      observe(subject, role, row.kind, 'scanCandidate', step, row, true);
    }
    if (!targets.length || info.coverage?.complete !== true || info.targets?.omitted > 0) {
      const reason = targets.length || candidates.length ? 'snapshotLimited' : 'snapshotUnavailable';
      unavailable(subject, reason, step, evidenceStep);
    }
  };
  const pixel = (subject, evidenceStep) => {
    const { eventId, resourceId } = subject;
    const [x, y] = userPixel;
    const step = replay({ mode: 'pixel', resourceId, throughEventId: eventId, x, y }, action =>
      action.resourceId === resourceId && action.throughEventId === eventId && action.x === x && action.y === y &&
      ['mip', 'slice', 'sample'].every(key => (action[key] ?? 0) === 0));
    if (nextAction) return;
    const e = step?.evidence;
    const rows = e?.resourceId === resourceId && e.x === x && e.y === y &&
      ['mip', 'slice', 'sample'].every(key => e[key] === 0)
      ? items(e.history).filter(row => row.eventId === eventId && row.passed === true) : [];
    for (const row of rows) for (const kind of nonFinite) {
      if (row.after?.includes(kind)) observe(subject, 'output', kind, 'pixelAfter', step, e, true);
    }
    if (!rows.some(row => row.after?.length)) unavailable(subject, 'pixelUnavailable', step, evidenceStep);
    else if (e.historyComplete !== true || e.history?.omitted > 0) gap(subject, 'pixelLimited', step.index);
  };
  const visited = new Set();
  function traceInput(from, resourceId, kind, evidenceStep, depth, fields) {
    const input = point(from.eventId, resourceId);
    edge(from, input, kind, [evidenceStep], fields);
    // Readbacks are post-event samples of the input resource, not a sampled shader value or a mapped pixel.
    const step = replay({ mode: 'resource', resourceId }, action => action.resourceId === resourceId);
    if (nextAction) return;
    const e = step?.evidence;
    if (e?.resource?.resourceId !== resourceId) {
      unavailable(input, 'usageUnavailable', step, evidenceStep); return;
    }
    if (e.usagesComplete !== true || e.usages?.omitted !== 0 ||
        items(e.usages).some(row => !eventIdValid(row.eventId) || !row.usage)) {
      gap(input, 'usageIncomplete', step.index); return;
    }
    const uses = items(e.usages);
    const atConsumer = uses.filter(row => row.eventId === from.eventId && writeUsage(row.usage));
    if (atConsumer.some(row => !fields?.transfer || row.usage !== fields.transfer)) {
      gap(input, 'sameEventWrite', step.index); return;
    }
    // The bounded scan starts at mip 0 / slice 0 and cannot select a different view.
    if (e.resource.texture) {
      if (fields?.binding?.firstMip > 0 || fields?.binding?.firstSlice > 0) gap(input, 'inputViewNotScanned', evidenceStep);
      else scan(input, 'input', evidenceStep);
    } else gap(input, e.resource.buffer ? 'inputNotTexture' : 'inputTypeUnknown', step.index);
    if (nextAction) return;
    if (depth >= MAX_DEPTH) { gap(input, 'depthLimit', evidenceStep); return; }
    const writes = uses.filter(row => row.eventId < from.eventId && writeUsage(row.usage));
    const events = [...new Set(writes.map(row => row.eventId))].sort((a, b) => b - a);
    const skipped = [];
    for (const latest of events) {
      // A generic transfer usage can describe a read rather than a write. Require the action endpoints.
      const prior = point(latest, resourceId);
      const writer = chooseWriter(writes.filter(row => row.eventId === latest));
      if (!writer) { gap(input, 'ambiguousPriorWriter', step.index); return; }
      let writerEvidence = step.index;
      if (transferFlag(writer.usage) === writer.usage) {
        const transfer = replay({ mode: 'draw', eventId: latest }, action => action.eventId === latest);
        if (nextAction) return;
        const row = transfer?.evidence?.event;
        if (row?.eventId !== latest || !row.flags?.includes(writer.usage)) {
          unavailable(prior, 'transferDestinationUnverified', transfer, step.index); return;
        }
        if (row.copySource === resourceId && row.copyDestination && row.copyDestination !== resourceId) {
          skipped.push(transfer.index); continue;
        }
        if (row.copyDestination !== resourceId) { gap(prior, 'transferDestinationUnverified', transfer.index); return; }
        writerEvidence = transfer.index;
      }
      edge(input, prior, 'priorWriter', [evidenceStep, step.index, ...skipped, writerEvidence]);
      traceWrite(prior, writer, step.index, depth + 1, !!e.resource.texture);
      return;
    }
    gap(input, 'noRecordedPriorWriter', step.index);
  }
  function chooseWriter(rows) {
    const selected = rows.filter(row => !rows.some(other => transferFlag(other.usage) === row.usage &&
      other.usage !== row.usage));
    if (new Set(selected.map(row => row.usage)).size !== 1 ||
        new Set(rows.map(row => row.sourceResourceId).filter(Boolean)).size > 1) return;
    const row = selected[0];
    const source = rows.find(item => item.sourceResourceId)?.sourceResourceId;
    return source ? { ...row, sourceResourceId: source } : row;
  }
  function traceWrite(subject, row, evidenceStep, depth, texture = true) {
    if (provenance.nodes.length >= MAX_REPLAYS) { gap(subject, 'nodeLimit', evidenceStep); return; }
    const key = JSON.stringify(subject);
    if (visited.has(key)) return;
    visited.add(key);
    const { eventId, resourceId } = subject;
    const { usage } = row;
    const flag = transferFlag(usage);
    const stage = graphicsWriter(usage) || usage === 'PS_RWResource' ? 'Pixel' : usage === 'CS_RWResource' ? 'Compute' : undefined;
    const draw = ((flag && !row.sourceResourceId) || stage)
      ? replay({ mode: 'draw', eventId }, action => action.eventId === eventId) : undefined;
    if (nextAction) return;
    const e = draw?.evidence;
    const action = e?.event?.eventId === eventId ? e.event : undefined;
    const transferConfirmed = action?.flags?.includes(flag) && action.copyDestination === resourceId;
    if (flag && usage === flag && !row.sourceResourceId && !transferConfirmed) {
      unavailable(subject, 'transferDestinationUnverified', draw, evidenceStep); return;
    }
    provenance.nodes.push({ ...subject, usage, evidenceStep });
    if (depth === 0 && userPixel && usage !== 'Discard') pixel(subject, evidenceStep);
    if (nextAction) return;
    if (texture && usage !== 'Discard') scan(subject, 'output', evidenceStep);
    if (nextAction) return;
    if (boundaryUsage(usage)) { gap(subject, 'writerBoundary', evidenceStep); return; }
    if (flag) {
      const source = row.sourceResourceId ?? (transferConfirmed ? action.copySource : undefined);
      if (!source || source === resourceId) { unavailable(subject, 'transferSourceUnverified', draw, evidenceStep); return; }
      traceInput(subject, source, 'transferSource', row.sourceResourceId ? evidenceStep : draw.index, depth, { transfer: flag });
      return;
    }
    if (!stage) { gap(subject, 'writerStageUnsupported', evidenceStep); return; }
    const bindings = items(e?.pipeline?.bindings);
    const writesTarget = graphicsWriter(usage) ? (usage === 'ColorTarget' ? action?.outputs?.includes(resourceId) :
      action?.depthOutput === resourceId) || bindings.some(binding => binding.resourceId === resourceId &&
        binding.kind === (usage === 'ColorTarget' ? 'colorTarget' : 'depthTarget')) :
      bindings.some(binding => binding.resourceId === resourceId && binding.kind === 'readWrite' && binding.stage === stage &&
        binding.staticallyUnused === false);
    if (!action?.flags?.some(flag => stage === 'Compute' ? flag === 'Dispatch' : ['Drawcall', 'MeshDispatch'].includes(flag)) || !writesTarget) {
      unavailable(subject, 'writerBindingUnverified', draw, evidenceStep); return;
    }
    if (e.pipeline?.bindingsComplete !== true || e.pipeline?.bindings?.omitted !== 0) gap(subject, 'bindingsIncomplete', draw.index);
    const inputs = bindings.filter(binding => binding.kind === 'readOnly' && binding.stage === stage &&
      binding.staticallyUnused === false && binding.resourceId).sort((a, b) =>
      compareNumber(a.slot, b.slot) || compareNumber(a.arrayElement, b.arrayElement) || compareText(a.resourceId, b.resourceId) ||
      compareNumber(a.firstMip, b.firstMip) || compareNumber(a.firstSlice, b.firstSlice));
    const followed = new Set();
    for (const binding of inputs) {
      if (binding.resourceId === resourceId) { gap(subject, 'selfReadBinding', draw.index); continue; }
      if (followed.has(binding.resourceId)) continue;
      if (followed.size === MAX_INPUTS) { gap(subject, 'inputLimit', draw.index); break; }
      followed.add(binding.resourceId);
      const { slot, arrayElement, firstMip, firstSlice, viewId } = binding;
      const fields = { stage, slot, arrayElement, firstMip, firstSlice, viewId };
      traceInput(subject, binding.resourceId, 'shaderInput', draw.index, depth, {
        binding: Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)),
      });
      if (nextAction) return;
    }
  }

  if (present.writesComplete !== true) gap(root, 'presentWritesIncomplete', anchor.index);
  const newest = items(present.writes)[0];
  if (!newest) gap(root, 'noRecordedPresentWriter', anchor.index);
  else if (present.latestWriteComplete !== true && present.writesComplete !== true) {
    gap(root, 'latestPresentWriterUnverified', anchor.index);
  } else {
    const writer = chooseWriter(items(present.writes).filter(row => row.eventId === newest.eventId));
    if (!writer) gap(root, 'ambiguousPresentWriter', anchor.index);
    else {
      const destination = point(writer.eventId, root.resourceId);
      edge(root, destination, 'presentWriter', [anchor.index]);
      traceWrite(destination, writer, anchor.index, 0);
    }
  }
  return { provenance, nextAction };
}
