import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { collectEvidence } from '../src/replay.mjs';
import { summarizeTimings } from '../scripts/replay-baseline.mjs';

test('host timing schema from a mocked RenderDoc subprocess', async t => {
  const python = process.platform === "win32" ? "python" : "python3";
  if (spawnSync(python, ["--version"]).status !== 0) return t.skip("Python unavailable");
  const workspace = await mkdtemp(join(tmpdir(), "dsh-rdc-timings-"));
  const directory = process.env.DSH_RDC_RENDERDOC_DIR;
  try {
    process.env.DSH_RDC_RENDERDOC_DIR = workspace;
    await writeFile(join(workspace, "mock.rdc"), "not a real capture");
    await writeFile(join(workspace, "renderdoc.py"), [
      "from types import SimpleNamespace as S",
      "from time import sleep",
      "GlobalEnvironment = ReplayOptions = S",
      "ResultCode = S(Succeeded=0)",
      "ReplaySupport = S(Unsupported=0)",
      "GetVersionString = lambda: '1.40'",
      "InitialiseReplay = lambda *_: sleep(0.01)",
      "ShutdownReplay = lambda: None",
      "ctrl = S(Shutdown=lambda: None, GetAPIProperties=lambda: S(vendor='AMD', pipelineType='D3D12', localRenderer='D3D12', degraded=False, pixelHistory=False))",
      "OpenCaptureFile = lambda: S(Shutdown=lambda: None, OpenFile=lambda *_: 0, LocalReplaySupport=lambda: 1, OpenCapture=lambda *_: (0, ctrl))",
    ].join("\n"));
    const report = await collectEvidence({ capture: "mock.rdc", mode: "pixel", x: 0, y: 0, eventId: 7 },
      { workspace, python });
    const { schemaVersion, transport, host, phases, versions } = report.timings;
    assert.equal(schemaVersion, 1);
    assert.equal(transport, "python");
    assert.deepEqual(Object.keys(phases).sort(), ["open", "replayInit"]);
    assert.ok(phases.replayInit.ms > 0 && phases.replayInit.calls === 1);
    assert.ok(phases.open.ms >= 0 && phases.open.calls === 1);
    assert.ok(host.processMs >= phases.replayInit.ms && host.totalMs >= host.processMs);
    assert.ok(host.reportDecodeMs >= 0);
    assert.equal(versions.renderdoc, "1.40");
    assert.match(versions.python, /^\d+\.\d+\.\d+$/);
    assert.equal(report.timingVersions, undefined);
  } finally {
    if (directory === undefined) delete process.env.DSH_RDC_RENDERDOC_DIR;
    else process.env.DSH_RDC_RENDERDOC_DIR = directory;
    await rm(workspace, { recursive: true, force: true });
  }
});

test('baseline preserves absent phase counts and computes medians', () => {
  const entry = (totalMs, phases) => ({ schemaVersion: 1, transport: "python", phases,
    host: { totalMs, processMs: totalMs - 1, reportDecodeMs: 0.1 } });
  const first = entry(3, { readback: { ms: 1.5, calls: 1 } });
  const second = entry(5, {});
  const summary = summarizeTimings([first, second]);
  assert.deepEqual(summary.host.totalMs, { samples: 2, min: 3, median: 4, max: 5 });
  assert.deepEqual(summary.phases, { readback: { ms: { samples: 1, min: 1.5, median: 1.5, max: 1.5 },
    calls: { samples: 1, min: 1, median: 1, max: 1 } } });
  assert.throws(() => summarizeTimings([first, { ...second, transport: "qrenderdoc" }]), /transport changed/);
});
