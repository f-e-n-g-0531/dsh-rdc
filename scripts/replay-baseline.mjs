import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { release } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { verifyCase, loadFixtures } from './ci/test-gpu.mjs';
import { collectEvidence } from '../src/replay.mjs';
import { diagnose } from '../src/diagnosis.mjs';

const phases = ['replayInit', 'open', 'eventSwitch', 'readback', 'decode'];
const host = ['totalMs', 'processMs', 'reportDecodeMs'];

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { samples: sorted.length, min: sorted[0], median, max: sorted.at(-1) };
}

export function summarizeTimings(runs) {
  const [first] = runs;
  assert.ok(first?.schemaVersion === 1, "Replay did not return timing schema v1");
  assert.ok(runs.every(run => run?.schemaVersion === 1 && run.transport === first.transport),
    "Replay timing schema or transport changed between samples");
  const result = { transport: first.transport, host: {}, phases: {} };
  for (const key of host) result.host[key] = stats(runs.map(run => run.host[key]));
  for (const key of phases) {
    const observed = runs.map(run => run.phases[key]).filter(Boolean);
    if (observed.length) {
      result.phases[key] = { ms: stats(observed.map(phase => phase.ms)),
        calls: stats(observed.map(phase => phase.calls)) };
    }
  }
  return result;
}

async function captureDigest(workspace, capture) {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(resolve(workspace, capture))) hash.update(bytes);
  return hash.digest("hex");
}

async function main([vendor, requestedRuns = "3", ...ids]) {
  assert.ok(["AMD", "NVIDIA"].includes(vendor),
    "Usage: node scripts/replay-baseline.mjs <AMD|NVIDIA> [runs=3] [case-id ...]");
  assert.match(requestedRuns, /^[1-5]$/, "Runs per case must be an integer from 1 to 5");
  assert.ok(ids.length <= 4 && new Set(ids).size === ids.length, "Pass at most four unique case IDs");
  const manifest = process.env.DSH_RDC_GPU_FIXTURES;
  assert.ok(manifest, "Baseline not run: set DSH_RDC_GPU_FIXTURES to a trusted local GPU fixture manifest");
  const { workspace, cases } = await loadFixtures(manifest, vendor);
  const selected = ids.length ? ids.map(id => {
    const match = cases.find(item => item.id === id);
    assert.ok(match, "Requested case ID is not present in the manifest");
    return match;
  }) : ["normal", "wrong-binding"].map(expect => cases.find(item => item.expect === expect));
  const rows = [];
  for (const [index, fixture] of selected.entries()) {
    const { capture, ...selection } = fixture.input;
    const sha256 = await captureDigest(workspace, capture);
    if (fixture.contrast) assert.equal(sha256, fixture.contrast.captureSha256, "Contrast capture digest mismatch");
    const runs = [];
    const expectedEvidenceMs = [];
    let firstAdapter;
    for (let i = 0; i < Number(requestedRuns); i++) {
      const start = performance.now();
      const report = await collectEvidence(fixture.input, { workspace });
      verifyCase(fixture, report, diagnose, vendor);
      expectedEvidenceMs.push(performance.now() - start);
      assert.ok(report.timings?.phases.open, "Replay did not measure capture open");
      if (selection.mode === "pixel") assert.ok(report.timings.phases.readback && report.timings.phases.decode,
        "Verified pixel replay did not return readback and decode measurements");
      const { api, localRenderer } = report.adapter;
      const adapter = { api, localRenderer };
      if (firstAdapter) assert.deepEqual(adapter, firstAdapter, "Replay adapter properties changed between samples");
      firstAdapter = adapter;
      if (runs.length) assert.deepEqual(report.timings.versions, runs[0].versions, "Replay versions changed between samples");
      runs.push(report.timings);
    }
    assert.equal(await captureDigest(workspace, capture), sha256, "Capture bytes changed during the baseline");
    const workloadSha256 = createHash("sha256").update(JSON.stringify([sha256, fixture.expect,
      Object.entries(selection).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) =>
        [key, key === "binding" && typeof value === "object" ? Object.entries(value).sort(([a], [b]) => a.localeCompare(b)) : value]),
      fixture.contrast ?? null])).digest("hex");
    rows.push({ case: index + 1, mode: selection.mode, expect: fixture.expect, captureSha256: sha256,
      workloadSha256, adapter: firstAdapter, versions: runs[0].versions, runs, expectedEvidenceMs,
      summary: { ...summarizeTimings(runs), expectedEvidenceMs: stats(expectedEvidenceMs) } });
  }
  process.stdout.write(JSON.stringify({ schemaVersion: 1, vendor, platform: process.platform, arch: process.arch,
    osRelease: release(), node: process.version, runsPerCase: Number(requestedRuns), cases: rows }, null, 2) + "\n");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
