const array = (value) => Array.isArray(value) ? value : [];
const hasId = (id) => Number.isSafeInteger(id) && id > 0;
const selectionOf = (report) => report?.selection ?? report?.evidence?.selection ?? {};
function resourceId(id) {
  if (typeof id !== "string") return undefined;
  const match = /^(?:ResourceId::)?([0-9]{1,20})$/i.exec(id);
  if (!match) return undefined;
  const decimal = match[1].replace(/^0+/, "");
  return decimal || undefined;
}

function collector(report, baseline) {
  const findings = [];
  const limitations = new Set([...array(report?.limitations), ...array(baseline?.limitations)]);
  return {
    add(code, confidence, message, evidence) {
      findings.push({ code, confidence, message, evidence });
    },
    limit(message) { limitations.add(message); },
    result() { return { findings, limitations: [...limitations] }; },
  };
}

// Use the replay order, not a sort by event ID: one draw may contribute many fragments.
function inspectPixel(section, options, out) {
  const history = array(section?.history);
  const target = options.eventId;
  const rows = target === undefined ? history : history.filter((row) => row?.eventId === target);
  if (rows.length === 0) {
    out.limit(target === undefined ? "No pixel history rows were available." :
      `No pixel history row was observed for event ${target}.`);
  }
  for (const row of rows) {
    if (!hasId(row?.eventId)) continue;
    const location = { eventId: row.eventId };
    if (Number.isSafeInteger(row.fragmentIndex)) location.fragmentIndex = row.fragmentIndex;
    const channels = [];
    for (const field of ["before", "shader", "after"]) {
      array(row[field]).forEach((value, index) => {
        if ((typeof value === "number" && !Number.isFinite(value)) ||
          value === "NaN" || value === "Infinity" || value === "-Infinity") {
          channels.push({ field, index, value: String(value) });
        }
      });
    }
    if (channels.length) out.add("pixel-non-finite", "confirmed",
      "Pixel history contains non-finite channel values; their origin is not established.",
      { ...location, channels });
    const failures = array(row.failures);
    if (row.passed !== true && failures.includes("depthTestFailed")) {
      out.add("pixel-depth-rejected", "confirmed",
        "Replay reports that this pixel modification failed the depth test.",
        { ...location, failures });
    }
  }
  if (!hasId(target) || section?.historyComplete === false) return;
  const events = [];
  for (const row of history) {
    const last = events.at(-1);
    if (last && last.eventId === row?.eventId) {
      last.after = row.after;
      last.passed ||= isPassingModification(row);
    } else {
      events.push({ eventId: row?.eventId, before: row?.before, after: row?.after,
        passed: isPassingModification(row) });
    }
  }
  // RenderDoc exposes the pre-value only on the first fragment of a draw.
  const index = events.findIndex((event) => event.eventId === target);
  if (index < 0 || index !== events.findLastIndex((event) => event.eventId === target)) return;
  const selected = events[index];
  if (!selected.passed || !comparableColors(selected.before, selected.after) ||
    sameColor(selected.before, selected.after)) return;
  for (const later of events.slice(index + 1)) {
    if (!hasId(later.eventId) || later.eventId <= target || !sameColor(selected.after, later.before) ||
      !comparableColors(later.before, later.after)) break;
    if (sameColor(later.before, later.after)) continue;
    if (later.passed) {
      out.add("pixel-overwrite", "confirmed",
        "A later event with a passing modification changed the target value left by the selected event; this is not necessarily an error.",
        { eventId: target, laterEventId: later.eventId, selectedAfter: selected.after,
          laterBefore: later.before, laterAfter: later.after });
    }
    break;
  }
}

function isPassingModification(row) {
  return row?.passed === true && Array.isArray(row.failures) && row.failures.length === 0;
}

function comparableColors(a, b, isChannel = Number.isFinite) {
  return Array.isArray(a) && Array.isArray(b) && a.length > 0 && a.length === b.length &&
    [...a].every(isChannel) && [...b].every(isChannel);
}

function sameColor(a, b) {
  return comparableColors(a, b) && a.every((channel, index) => channel === b[index]);
}

function bindingSelector(binding) {
  if (typeof binding === "string") {
    const match = /^([a-z][a-z0-9_]*)(?::([0-9]{1,10}))?$/i.exec(binding);
    if (match) {
      const [, prefix, slot] = match;
      const kind = ["colorTarget", "depthTarget", "readOnly", "readWrite", "constantBuffer"]
        .find((key) => key.toLowerCase() === prefix?.toLowerCase());
      binding = { ...(kind === undefined ? { stage: prefix } : { kind }),
        ...(slot === undefined ? {} : { slot: Number(slot) }) };
    }
  } else if (typeof binding === "number") {
    binding = { slot: binding };
  }
  if (!binding || typeof binding !== "object" || Array.isArray(binding) || !Object.keys(binding).length ||
    !Object.keys(binding).every((key) => ["kind", "stage", "slot", "arrayElement"].includes(key)) ||
    (binding.stage !== undefined && typeof binding.stage !== "string") ||
    ![binding.slot, binding.arrayElement].every((n) => n === undefined || (Number.isSafeInteger(n) && n >= 0))) {
    return undefined;
  }
  const aliases = new Map([["fragment", "Pixel"], ["tess_control", "Hull"],
    ["tess_eval", "Domain"], ["amplification", "Task"]]);
  return { ...binding, stage: aliases.get(binding.stage?.toLowerCase()) ?? binding.stage };
}

function inspectBindings(bindings, complete, bindingEventId, options, out) {
  if (options.expectedResourceId === undefined) return;
  const selector = bindingSelector(options.binding);
  const expectedId = resourceId(options.expectedResourceId);
  if (!selector || expectedId === undefined) {
    out.limit("A valid binding selector and expected resource ID are required to check a binding.");
    return;
  }
  if (hasId(options.eventId) && bindingEventId !== options.eventId) {
    out.limit("Binding evidence could not be attributed to the requested event.");
    return;
  }
  if (complete !== true) {
    out.limit("Binding evidence is incomplete; selector uniqueness could not be established.");
    return;
  }
  const matches = array(bindings).filter((row) => row && (selector.slot === undefined || row.slot === selector.slot) &&
    (selector.stage === undefined || (typeof row.stage === "string" && row.stage.toLowerCase() === selector.stage.toLowerCase())) &&
    (selector.kind === undefined || row.kind === selector.kind) &&
    (selector.arrayElement === undefined || row.arrayElement === selector.arrayElement));
  if (matches.length !== 1 || resourceId(matches[0].resourceId) === undefined) {
    out.limit("The requested binding is absent, ambiguous, or has no confirmed resource ID.");
    return;
  }
  const observed = matches[0];
  if (resourceId(observed.resourceId) !== expectedId) {
    out.add("wrong-binding", "confirmed", "The observed binding does not match the explicitly expected resource ID.",
      { ...(hasId(bindingEventId) ? { eventId: bindingEventId } : {}),
        binding: observed, expectedResourceId: options.expectedResourceId });
  }
}

function inspectDraw(event, out) {
  const flags = array(event?.flags);
  if (!hasId(event?.eventId) || !flags.includes("Drawcall") ||
    ["Indirect", "Auto", "MultiAction", "MeshDispatch"].some((flag) => flags.includes(flag))) return;
  const counts = {};
  if (event.numIndices === 0) counts.numIndices = 0;
  if (flags.includes("Instanced") && event.numInstances === 0) counts.numInstances = 0;
  if (Object.keys(counts).length !== 0) {
    out.add("draw-zero-count", "confirmed", "Replay reports a zero work count for this direct draw.",
      { eventId: event.eventId, flags, counts });
  }
}

const WRITE_USAGES = new Set(["Write", "ColorTarget", "CopyDst", "ResolveDst"]);
const READ_USAGES = new Set(["Read", "CopySrc", "ResolveSrc", "InputTarget", "VertexBuffer",
  "IndexBuffer", "Indirect", "ShadingRateImage"]);

function inspectIntermediateUsage(section, out) {
  const id = section?.resource?.resourceId;
  const usages = section?.usages;
  if (resourceId(id) === undefined || section.usagesComplete !== true || !Array.isArray(usages) ||
    !usages.every((row) => hasId(row?.eventId) && typeof row.usage === "string")) return;
  let firstWrite;
  for (const row of usages) {
    if (WRITE_USAGES.has(row.usage) && (!firstWrite || row.eventId < firstWrite.eventId)) firstWrite = row;
  }
  if (!firstWrite) return;
  const later = usages.filter((row) => row.eventId > firstWrite.eventId);
  if (later.some((row) => READ_USAGES.has(row.usage) ||
    /^(?:VS|HS|DS|GS|PS|CS|MS|TS|AS|All)_(?:Resource|Constants)$/.test(row.usage))) return;
  const unknownOrMixedUsages = [...new Set(later.filter((row) => !WRITE_USAGES.has(row.usage))
    .map((row) => row.usage))];
  out.add("intermediate-read-not-observed", "suspected",
    "No recognized read was observed after the recorded write in this resource usage trace. This does not establish whether it was composited.",
    { resourceId: id, writeEventId: firstWrite.eventId, writeUsage: firstWrite.usage,
      laterUsageCount: later.length, unknownOrMixedUsages });
}

function inspectFrame(section, options, out) {
  inspectIntermediateUsage(section, out);
  if (options.expectedEventId === undefined) return;
  const target = options.expectedEventId;
  if (!hasId(target)) {
    out.limit("A positive integer event ID is required to check frame action presence.");
    return;
  }
  const actions = section?.actions;
  if (!Array.isArray(actions)) {
    out.limit("No frame action inventory was available to check the expected event.");
    return;
  }
  const lookup = section.expectedActionLookup;
  if (actions.some((row) => row?.eventId === target) || (lookup?.eventId === target && lookup.present === true)) return;
  if ((lookup?.eventId === target && lookup.present === false) ||
    (section.actionsComplete === true && actions.every((row) => hasId(row?.eventId)))) {
    out.add("expected-event-missing", "confirmed",
      "The explicitly expected event ID is absent from the complete frame action inventory, not necessarily from the API call stream.",
      { expectedEventId: target, actionCount: section.actionCount ?? actions.length });
  } else {
    out.add("expected-event-missing", "insufficient",
      "The expected event ID was not observed, but action inventory completeness was not established.",
      { expectedEventId: target, observedActionCount: actions.length });
  }
}

export function diagnose(report, options = {}) {
  const out = collector(report);
  if (report?.schemaVersion !== 1) {
    out.limit("Unsupported or missing inspection report schema version.");
    return out.result();
  }
  const evidence = report.evidence ?? {};
  const selection = selectionOf(report);
  switch (report.mode) {
    case "pixel":
      inspectPixel(evidence.pixel ?? evidence, options, out);
      break;
    case "draw": {
      const draw = evidence.draw ?? evidence;
      inspectDraw(draw.event, out);
      inspectBindings(draw.pipeline?.bindings ?? draw.bindings, draw.pipeline?.bindingsComplete ?? draw.bindingsComplete,
        draw.event?.eventId ?? selection.eventId, options, out);
      break;
    }
    case "resource": {
      const resource = evidence.resource && typeof evidence.resource === "object" &&
        !Array.isArray(evidence.usages) && ("usages" in evidence.resource || "bindings" in evidence.resource)
        ? evidence.resource : evidence;
      inspectBindings(resource.bindings, resource.bindingsComplete, resource.bindingEventId ?? selection.eventId, options, out);
      break;
    }
    case "frame":
      inspectFrame(evidence.frame ?? evidence, options, out);
      break;
    default:
      out.limit("Unsupported or missing inspection mode.");
  }
  return out.result();
}

function pixelTail(report) {
  const pixel = report.evidence?.pixel ?? report.evidence;
  if (pixel?.historyComplete === false || array(report.limitations).some((item) =>
    typeof item === "string" && /truncat|only the first|capped|\blimit(?:ed|ing)?\b/i.test(item))) return undefined;
  return array(pixel?.history).at(-1)?.after;
}

// Compare measured, like-for-like fields. Event and resource IDs are capture-local.
export function compareEvidence(current, baseline) {
  const out = collector(current, baseline);
  if (current?.schemaVersion !== 1 || baseline?.schemaVersion !== 1 || current.mode !== baseline.mode) {
    out.limit("Baseline comparison requires two version-1 reports of the same inspection mode.");
    return out.result();
  }
  const differences = [];
  let compared = 0;
  function compareScalar(field, actual, expected) {
    if ((typeof actual === "string" && typeof expected === "string") ||
      (Number.isFinite(actual) && Number.isFinite(expected)) ||
      (typeof actual === "boolean" && typeof expected === "boolean")) {
      compared++;
      if (actual !== expected) differences.push({ field, current: actual, baseline: expected });
    }
  }
  const a = current.evidence;
  const b = baseline.evidence;
  switch (current.mode) {
    case "pixel": {
      const sa = { ...selectionOf(current), ...(a?.pixel ?? a) };
      const sb = { ...selectionOf(baseline), ...(b?.pixel ?? b) };
      const bounded = (s) => hasId(s.throughEventId);
      if (!["x", "y"].every((k) => Number.isSafeInteger(sa[k]) && sa[k] >= 0 && sa[k] === sb[k]) ||
        !["mip", "slice", "sample"].every((k) => sa[k] === sb[k]) || bounded(sa) !== bounded(sb)) {
        out.limit("Pixel comparison requires matching coordinates/subresources and either two full histories or two selected event endpoints.");
        break;
      }
      const actual = pixelTail(current);
      const expected = pixelTail(baseline);
      const isChannel = (value) => Number.isFinite(value) ||
        value === "NaN" || value === "Infinity" || value === "-Infinity";
      if (comparableColors(actual, expected, isChannel)) {
        compared++;
        if (actual.some((value, index) => value !== expected[index])) {
          differences.push({ field: "lastObservedAfter", current: actual, baseline: expected });
        }
      }
      break;
    }
    case "draw": {
      const da = a?.draw ?? a;
      const db = b?.draw ?? b;
      for (const field of ["numIndices", "numInstances", "baseVertex", "indexOffset", "vertexOffset", "instanceOffset"]) {
        compareScalar(`event.${field}`, da?.event?.[field], db?.event?.[field]);
      }
      compareScalar("mesh.topology", da?.mesh?.topology, db?.mesh?.topology);
      break;
    }
    case "resource": {
      const ra = a?.resource?.resource ?? a?.resource;
      const rb = b?.resource?.resource ?? b?.resource;
      compareScalar("resource.type", ra?.type, rb?.type);
      for (const field of ["width", "height", "depth", "dimension", "mips", "arraySize", "samples", "format", "type"]) {
        compareScalar(`resource.texture.${field}`, ra?.texture?.[field], rb?.texture?.[field]);
      }
      compareScalar("resource.buffer.length", ra?.buffer?.length, rb?.buffer?.length);
      break;
    }
    case "frame": {
      const fa = a?.frame ?? a;
      const fb = b?.frame ?? b;
      const count = (frame) => Number.isSafeInteger(frame?.actionCount) ? frame.actionCount :
        frame?.actionsComplete === true && Array.isArray(frame.actions) ? frame.actions.length : undefined;
      compareScalar("actionCount", count(fa), count(fb));
      break;
    }
  }
  if (!compared) out.limit("No comparable measurements were available for the baseline check.");
  if (differences.length) {
    out.add("baseline-difference", "confirmed",
      "The selected comparison measurements differ; the difference alone does not establish a regression or its cause.",
      { mode: current.mode, differences });
  }
  return out.result();
}
