import assert from "node:assert/strict";
import { test } from "node:test";
import { compareEvidence, diagnose } from "../src/diagnosis.mjs";

function report(mode, evidence, extra = {}) {
  return { schemaVersion: 1, mode, capture: "example.rdc", limitations: [], evidence, ...extra };
}

const black = [0, 0, 0, 1];
const white = [1, 1, 1, 1];
const red = [1, 0, 0, 1];
function modification(eventId, before, after, options = {}) {
  return { eventId, fragmentIndex: 0, before, shader: after, after, passed: true, failures: [], ...options };
}

function only(result, code, confidence = "confirmed") {
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].code, code);
  assert.equal(result.findings[0].confidence, confidence);
  return result.findings[0].evidence;
}

test("identifies exact JSON-safe non-finite channel values without claiming origin", () => {
  const history = [modification(7, black, white, { shader: ["NaN", "Infinity", "-Infinity", 1] })];
  const result = diagnose(report("pixel", { history }));
  assert.deepEqual(only(result, "pixel-non-finite"), { eventId: 7, fragmentIndex: 0, channels: [
    { field: "shader", index: 0, value: "NaN" },
    { field: "shader", index: 1, value: "Infinity" },
    { field: "shader", index: 2, value: "-Infinity" },
  ] });
});

test("uses an explicit depth rejection flag, never an unchanged color by itself", () => {
  const history = [
    modification(7, black, black),
    modification(8, black, black, { passed: false, failures: ["shaderDiscarded"] }),
    modification(9, black, black, { passed: false, failures: ["depthTestFailed"] }),
  ];
  assert.equal(only(diagnose(report("pixel", { history })), "pixel-depth-rejected").eventId, 9);
});

test("links a selected passing modification to a later passing overwrite in replay order", () => {
  const history = [
    modification(7, black, black, { passed: false, failures: ["shaderDiscarded"] }),
    modification(7, [], red, { fragmentIndex: 1 }),
    modification(8, red, red),
    modification(9, red, white),
  ];
  const trace = report("pixel", { history });
  assert.deepEqual(only(diagnose(trace, { eventId: 7 }), "pixel-overwrite"), {
    eventId: 7, laterEventId: 9, selectedAfter: red, laterBefore: red, laterAfter: white,
  });
  assert.deepEqual(diagnose(trace).findings, []);
  assert.deepEqual(diagnose(report("pixel", { history, historyComplete: false }), { eventId: 7 }).findings, []);
  const unlinked = report("pixel", { history: [...history.slice(0, 2), modification(9, black, white)] });
  assert.deepEqual(diagnose(unlinked, { eventId: 7 }).findings, []);
  const noPassEvidence = report("pixel", { history: [...history.slice(0, 2), { ...history[3], passed: undefined }] });
  assert.deepEqual(diagnose(noPassEvidence, { eventId: 7 }).findings, []);
});

test("draw and resource report wrong binding only for an unambiguous row and known ID", () => {
  const entry = { kind: "readOnly", stage: "Pixel", slot: 0, arrayElement: 0, resourceId: "ResourceId::0012" };
  const draw = report("draw", { event: { eventId: 2 }, pipeline: { bindings: [entry], bindingsComplete: true } });
  const options = { eventId: 2, expectedResourceId: "13", binding: "pixel:0" };
  assert.deepEqual(only(diagnose(draw, options), "wrong-binding"), {
    eventId: 2, binding: entry, expectedResourceId: "13",
  });
  assert.deepEqual(diagnose(draw, { ...options, expectedResourceId: "12" }).findings, []);
  assert.deepEqual(diagnose(draw, { ...options, eventId: 3 }).findings, []);
  const resource = report("resource", {
    resource: { resourceId: entry.resourceId }, usages: [], bindingEventId: 2,
    bindings: [entry, { ...entry, kind: "readWrite" }], bindingsComplete: true,
  });
  assert.deepEqual(diagnose(resource, options).findings, []);
  const selector = { stage: "Pixel", kind: "readOnly", slot: 0, arrayElement: 0 };
  assert.equal(only(diagnose(resource, { ...options, binding: selector }), "wrong-binding").eventId, 2);
  const unknown = report("resource", { bindingEventId: 2, bindings: [{ ...entry, resourceId: null }], bindingsComplete: true });
  assert.deepEqual(diagnose(unknown, options).findings, []);
  const colorTarget = { kind: "colorTarget", slot: 0, resourceId: "ResourceId::12" };
  const renderTargetDraw = report("draw", { event: { eventId: 2 }, pipeline: { bindings: [entry, colorTarget], bindingsComplete: true } });
  assert.deepEqual(only(diagnose(renderTargetDraw, { ...options, binding: "colorTarget:0" }),
    "wrong-binding").binding, colorTarget);
  assert.deepEqual(only(diagnose(renderTargetDraw, { ...options, binding: "colorTarget" }),
    "wrong-binding").binding, colorTarget);
  assert.deepEqual(diagnose(report("draw", { event: { eventId: 2 },
    pipeline: { bindings: [entry], bindingsComplete: false } }), options).findings, []);
});

test("zero recorded work count is conclusive only for direct draw actions", () => {
  const draw = (flags, counts) => report("draw", { event: { eventId: 5, flags, ...counts } });
  assert.deepEqual(only(diagnose(draw(["Drawcall", "Indexed"], { numIndices: 0 })),
    "draw-zero-count").counts, { numIndices: 0 });
  assert.deepEqual(only(diagnose(draw(["Drawcall", "Instanced"], { numIndices: 3, numInstances: 0 })),
    "draw-zero-count").counts, { numInstances: 0 });
  for (const flags of [["Drawcall", "Indirect"], ["Drawcall", "Auto"], ["Drawcall", "MultiAction"], ["Dispatch"]]) {
    assert.deepEqual(diagnose(draw(flags, { numIndices: 0, numInstances: 0 })).findings, []);
  }
  assert.deepEqual(diagnose(draw(["Drawcall"], { numIndices: 3, numInstances: 0 })).findings, []);
});

test("an absent expected frame action requires explicit completeness for confirmation", () => {
  const actions = [{ eventId: 5, name: "Geometry", flags: ["Drawcall"] }];
  const options = { expectedEventId: 6 };
  const evidence = only(diagnose(report("frame", { actions, actionsComplete: true }), options),
    "expected-event-missing");
  assert.deepEqual(evidence, { expectedEventId: 6, actionCount: 1 });
  const incomplete = report("frame", { actions, actionsComplete: false }, { limitations: ["Truncated action listing"] });
  const result = diagnose(incomplete, options);
  only(result, "expected-event-missing", "insufficient");
  assert.deepEqual(result.limitations, incomplete.limitations);
  assert.deepEqual(diagnose(incomplete, { expectedEventId: 5 }).findings, []);
  assert.deepEqual(diagnose(incomplete).findings, []);
});

test("intermediate read heuristic distinguishes observed reads from mixed or partial traces", () => {
  const resource = { resourceId: "ResourceId::2" };
  const write = { eventId: 8, usage: "ColorTarget" };
  const mixed = { eventId: 9, usage: "PS_RWResource" };
  const read = { eventId: 10, usage: "PS_Resource" };
  const trace = (usages, usagesComplete = true) => report("frame", { resource, usages, usagesComplete });
  assert.deepEqual(only(diagnose(trace([mixed, write])), "intermediate-read-not-observed", "suspected"), {
    resourceId: resource.resourceId, writeEventId: 8, writeUsage: "ColorTarget",
    laterUsageCount: 1, unknownOrMixedUsages: [mixed.usage],
  });
  assert.deepEqual(diagnose(trace([write, mixed, read])).findings, []);
  assert.deepEqual(diagnose(trace([write], false)).findings, []);
  assert.deepEqual(diagnose(trace([mixed])).findings, []);
});

test("baseline compares only like-for-like pixel endpoints and ignores capture-local IDs", () => {
  const selection = { x: 3, y: 8, mip: 0, slice: 0, sample: 0, resourceId: "ResourceId::12" };
  const pixel = (color, select = selection, extra) => report("pixel",
    { history: [modification(select.eventId ?? 9, black, color)] }, { selection: select, ...extra });
  const baseline = pixel(red, { ...selection, resourceId: "ResourceId::400", eventId: 17 });
  assert.deepEqual(compareEvidence(pixel(red), baseline), { findings: [], limitations: [] });
  const noExplicitResource = { ...selection, resourceId: undefined, eventId: 2 };
  assert.deepEqual(compareEvidence(pixel(red, noExplicitResource), baseline).limitations, []);
  const resolvedDifferentMip = report("pixel", { ...pixel(white).evidence, mip: 1 }, { selection });
  assert.deepEqual(compareEvidence(resolvedDifferentMip, baseline).findings, []);
  const evidence = only(compareEvidence(pixel(white), baseline), "baseline-difference");
  assert.deepEqual(evidence, { mode: "pixel", differences: [{ field: "lastObservedAfter", current: white, baseline: red }] });
  const nonFinite = ["NaN", 0, 0, 1];
  assert.deepEqual(only(compareEvidence(pixel(nonFinite), baseline), "baseline-difference")
    .differences[0].current, nonFinite);
  assert.deepEqual(compareEvidence(pixel(nonFinite), pixel(nonFinite)).findings, []);
  for (const current of [
    pixel(white, { ...selection, x: 4 }),
    pixel(white, { ...selection, throughEventId: 9 }),
    pixel(white, selection, { limitations: ["Pixel history truncated"] }),
    pixel(white, selection, { limitations: ["Pixel history reached the row limit"] }),
    report("pixel", { history: [modification(9, black, white)], historyComplete: false }, { selection }),
    pixel([], selection),
  ]) {
    const result = compareEvidence(current, baseline);
    assert.deepEqual(result.findings, []);
    assert.ok(result.limitations.length);
  }
});

test("baseline compares draw, resource and complete frame fields without claiming a regression", () => {
  const draw = (eventId, numIndices) => report("draw", { event: { eventId, numIndices, numInstances: 1 } });
  assert.deepEqual(compareEvidence(draw(4, 3), draw(7, 3)).findings, []);
  assert.equal(only(compareEvidence(draw(4, 6), draw(7, 3)), "baseline-difference").differences[0].field,
    "event.numIndices");
  const texture = (width) => report("resource", { resource: { type: "Texture", texture: { width } } });
  assert.equal(only(compareEvidence(texture(8), texture(4)), "baseline-difference").differences[0].field,
    "resource.texture.width");
  const frame = (ids, actionsComplete) => report("frame", { actions: ids.map((eventId) => ({ eventId })), actionsComplete });
  assert.equal(only(compareEvidence(frame([4, 8], true), frame([7], true)), "baseline-difference").differences[0].field,
    "actionCount");
  assert.deepEqual(compareEvidence(frame([4, 8], false), frame([7], true)).findings, []);
  assert.ok(compareEvidence(frame([4], true), texture(4)).limitations.length);
});
