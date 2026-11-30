import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const packageName = '@feng0531/dsh-rdc';
const required = new Map([
  ['pixel-non-finite', 'pixel'],
  ['pixel-depth-rejected', 'pixel'],
  ['pixel-overwrite', 'pixel'],
  ['wrong-binding', 'draw'],
  ['normal', 'pixel'],
]);
const intermediate = 'intermediate-read-not-observed';
const contrast = 'business-nan-contrast';
const modes = new Map([...required, [intermediate, 'frame'], [contrast, 'pixel']]);
const pixelKeys = ['resourceId', 'x', 'y', 'mip', 'slice', 'sample'];
const schema = [
  'Set DSH_RDC_GPU_FIXTURES to a runner-local UTF-8 manifest JSON file:',
  '{"schemaVersion":1,"vendor":"AMD","cases":[{"id":"clean-pixel","expect":"normal",',
  '  "input":{"capture":"captures/clean.rdc","mode":"pixel","eventId":42,"x":4,"y":5}}]}',
  'Use vendor AMD or NVIDIA per runner. Provide unique ids and at least one case per expect:',
  '  pixel-non-finite, pixel-depth-rejected, pixel-overwrite, wrong-binding, normal.',
  'Capture paths must be relative to the manifest directory and resolve to non-empty local .rdc files inside it.',
  'All pixel cases require x, y and eventId. For pixel-overwrite, include later replay via resourceId',
  '  without an endpoint, or via throughEventId greater than eventId. For wrong-binding, use mode draw',
  '  with eventId, expectedResourceId and a structured binding selector such as {"kind":"colorTarget","slot":0}.',
  'Optional intermediate-read-not-observed uses mode frame and resourceId; expects a suspected finding.',
  'Optional business-nan-contrast requires explicit pixel resourceId, eventId, x, y, mip, slice, sample;',
  '  set throughEventId equal to eventId, and add contrast: {captureSha256, fragmentIndex, field, index}.',
  '  Match the contrast fingerprint from an AMD NaN pass and an NVIDIA finite pass of the same capture point.',
  'The normal case must observe a passing finite color write at the selected event, with no confirmed',
  '  or suspected findings. Cases accept the same selection fields as the public replay API; vendor is',
  '  set by the runner. Point each vendor at real, trusted captures with capture-local event/resource IDs.',
].join('\n');
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value, keys) => record(value) && Object.keys(value).every(key => keys.includes(key));
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const coordinate = (value) => Number.isSafeInteger(value) && value >= 0;
const inside = (root, path) => {
  const rel = relative(root, path);
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
};
const finiteColor = (color) => Array.isArray(color) && color.length > 0 && color.every(Number.isFinite);

const normalizedResourceId = (value) => typeof value === 'string' && /^(?:ResourceId::)?[0-9]{1,20}$/.test(value)
  ? value.replace(/^ResourceId::/, '').replace(/^0+/, '') || undefined : undefined;

function validateContrast(id, input, target) {
  assert.ok(onlyKeys(input, ['capture', 'mode', ...pixelKeys, 'eventId', 'throughEventId']),
    `${id}: contrast requires an explicit pixel target (no binding inference)`);
  assert.ok(normalizedResourceId(input.resourceId), `${id}: contrast requires a numeric resourceId`);
  assert.ok(['mip', 'slice', 'sample'].every(key => coordinate(input[key])),
    `${id}: contrast requires explicit mip, slice and sample`);
  assert.equal(input.throughEventId, input.eventId, `${id}: contrast replay must end at the selected event`);
  assert.ok(onlyKeys(target, ['captureSha256', 'fragmentIndex', 'field', 'index']) &&
    typeof target.captureSha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(target.captureSha256) &&
    coordinate(target.fragmentIndex) && ['before', 'shader', 'after'].includes(target.field) &&
    coordinate(target.index) && target.index < 4, `${id}: invalid contrast selector`);
  return { ...target, captureSha256: target.captureSha256.toLowerCase() };
}

export async function loadFixtures(manifestPath, vendor) {
  try {
    const manifestFile = await realpath(manifestPath);
    const workspace = dirname(manifestFile);
    const raw = await readFile(manifestFile, 'utf8');
    const manifest = JSON.parse(raw.replace(/^\uFEFF/, ''));
    assert.ok(onlyKeys(manifest, ['schemaVersion', 'vendor', 'cases']), 'Invalid manifest object');
    assert.equal(manifest.schemaVersion, 1, 'Unsupported fixture schema version');
    assert.equal(manifest.vendor, vendor, `Manifest vendor must match the ${vendor} runner`);
    assert.ok(Array.isArray(manifest.cases) && manifest.cases.length > 0, 'No GPU cases configured');
    const ids = new Set();
    const covered = new Set();
    const cases = [];
    for (const [index, value] of manifest.cases.entries()) {
      const at = `cases[${index}]`;
      assert.ok(onlyKeys(value, ['id', 'expect', 'input', ...(value?.expect === contrast ? ['contrast'] : [])]),
        `${at}: invalid case object`);
      const { id, expect, input } = value;
      assert.ok(typeof id === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(id), `${at}: invalid case id`);
      assert.ok(!ids.has(id), `${id}: duplicate case id`);
      assert.ok(modes.has(expect), `${id}: unsupported expected result`);
      assert.ok(onlyKeys(input, ['capture', 'mode', 'x', 'y', 'eventId', 'throughEventId', 'mip', 'slice',
        'sample', 'resourceId', 'expectedResourceId', 'binding']), `${id}: invalid replay input keys`);
      assert.equal(input.mode, modes.get(expect), `${id}: incorrect mode for ${expect}`);
      assert.ok(typeof input.capture === 'string' && /\.rdc$/i.test(input.capture) &&
        !isAbsolute(input.capture) && !/^[A-Za-z]:/.test(input.capture), `${id}: capture must be a relative .rdc path`);
      const capture = await realpath(resolve(workspace, input.capture));
      assert.ok(inside(workspace, capture) && /\.rdc$/i.test(capture), `${id}: capture resolves outside the bundle or not to a .rdc path`);
      const metadata = await stat(capture);
      assert.ok(metadata.isFile() && metadata.size > 0, `${id}: capture must be a non-empty regular file`);
      if (expect === intermediate) {
        assert.equal(typeof input.resourceId, 'string', `${id}: frame resourceId is required`);
      } else {
        assert.ok(positive(input.eventId), `${id}: eventId is required`);
      }
      if (input.mode === 'pixel') {
        assert.ok(coordinate(input.x) && coordinate(input.y), `${id}: x and y are required`);
      }
      if (expect === 'pixel-overwrite') {
        assert.ok(input.throughEventId > input.eventId ||
          (input.throughEventId === undefined && input.resourceId !== undefined),
        `${id}: overwrite replay must extend beyond the selected event`);
      }
      if (expect === 'wrong-binding') {
        assert.ok(typeof input.expectedResourceId === 'string' && record(input.binding) && coordinate(input.binding.slot),
          `${id}: wrong-binding needs expectedResourceId and a structured binding with slot`);
      }
      ids.add(id);
      covered.add(expect);
      const point = expect === contrast ? validateContrast(id, input, value.contrast) : undefined;
      cases.push({ id, expect, input: { ...input, capture: relative(workspace, capture), vendor },
        ...(point ? { contrast: point } : {}) });
    }
    const missing = [...required.keys()].filter(expect => !covered.has(expect));
    assert.ok(missing.length === 0, `Missing required fixture cases: ${missing.join(', ')}`);
    return { workspace, cases };
  } catch (error) {
    throw new Error(`Invalid GPU fixture bundle: ${error.message}\n${schema}`);
  }
}

async function loadCandidate(candidateHash) {
  assert.match(candidateHash, /^[a-f0-9]{128}$/i, 'Expected the supplied tarball SHA-512 digest');
  const project = dirname(fileURLToPath(import.meta.url));
  const packageRoot = join(project, 'node_modules', ...packageName.split('/'));
  assert.equal(await realpath(packageRoot), packageRoot, 'Candidate package must be installed locally, not linked');
  const lock = JSON.parse(await readFile(join(project, 'package-lock.json'), 'utf8'));
  const locked = lock.packages?.[`node_modules/${packageName}`];
  assert.equal(locked?.resolved, 'file:candidate.tgz', 'npm did not install the supplied candidate tarball');
  const integrity = 'sha512-' + Buffer.from(candidateHash, 'hex').toString('base64');
  assert.equal(locked.integrity, integrity, 'Installed candidate integrity does not match -PackagePath');
  for (const subpath of ['replay', 'diagnosis']) {
    const url = import.meta.resolve(`${packageName}/${subpath}`);
    const target = await realpath(fileURLToPath(url));
    assert.ok(inside(packageRoot, target), `Public ${subpath} export resolves outside the installed candidate`);
  }
  const { collectEvidence } = await import('@feng0531/dsh-rdc/replay');
  const { diagnose } = await import('@feng0531/dsh-rdc/diagnosis');
  assert.equal(typeof collectEvidence, 'function', 'Public replay export lacks collectEvidence');
  assert.equal(typeof diagnose, 'function', 'Public diagnosis export lacks diagnose');
  return { collectEvidence, diagnose };
}

function verifyContrast({ input, contrast: point }, report, findings, vendor) {
  const pixel = report.evidence?.pixel ?? report.evidence;
  assert.ok(pixel?.historyComplete === true && Array.isArray(pixel.history),
    'Contrast requires complete pixel history');
  assert.ok(pixel.throughEventId === input.throughEventId && pixelKeys.every(key => key === 'resourceId'
    ? normalizedResourceId(pixel.resourceId) === normalizedResourceId(input.resourceId)
    : pixel[key] === input[key]), 'Replay evidence does not match the contrast pixel selection');
  const atPoint = row => row?.eventId === input.eventId && row.fragmentIndex === point.fragmentIndex;
  const rows = pixel.history.filter(atPoint);
  assert.ok(rows.length === 1, 'Contrast requires one unambiguous history row at the selected event and fragment');
  const values = rows[0][point.field];
  assert.ok(Array.isArray(values) && Object.hasOwn(values, point.index), 'Contrast channel was not observed');
  const value = values[point.index];
  const diagnosesChannel = (finding, predicate) => finding.code === 'pixel-non-finite' &&
    finding.confidence === 'confirmed' && atPoint(finding.evidence) && Array.isArray(finding.evidence.channels) &&
    finding.evidence.channels.some(channel => channel?.field === point.field && channel.index === point.index &&
      predicate(channel.value));
  if (vendor === 'AMD') {
    assert.ok(value === 'NaN', 'AMD contrast requires observed NaN at the selected channel');
    assert.ok(findings.some(finding => diagnosesChannel(finding, value => value === 'NaN')),
      'AMD contrast requires a confirmed NaN diagnosis at the selected channel');
  } else {
    assert.ok(Number.isFinite(value), 'NVIDIA contrast requires an observed finite number at the selected channel');
    assert.ok(!findings.some(finding => diagnosesChannel(finding, () => true)),
      'NVIDIA contrast must not diagnose the selected finite channel as non-finite');
  }
}

export function verifyCase(testCase, report, diagnose, vendor) {
  const { expect, input } = testCase;
  assert.equal(report.adapter?.vendor, vendor,
    `Observed replay adapter must be ${vendor}; got ${JSON.stringify(report.adapter?.vendor) ?? "no adapter vendor"}`);
  assert.equal(report.adapter?.degraded, false, 'Expected non-degraded replay for GPU verification');
  const { findings, limitations } = diagnose(report, input);
  assert.ok(Array.isArray(findings) && Array.isArray(limitations), 'Invalid diagnosis result');
  assert.ok(findings.every(finding => typeof finding?.code === "string" &&
    ['confirmed', 'suspected', 'insufficient'].includes(finding.confidence)), 'Invalid finding schema');
  if (expect === contrast) return verifyContrast(testCase, report, findings, vendor);
  const summary = findings.map(({ code, confidence }) => `${code}:${confidence}`).join(', ') || 'none';
  const details = `findings: ${summary}; limitations: ${limitations.join('; ') || 'none'}`;
  if (expect === 'normal') {
    assert.ok(findings.every(finding => finding.confidence === 'insufficient'), `Expected a clean diagnosis; ${details}`);
    const pixel = report.evidence?.pixel ?? report.evidence;
    assert.equal(pixel?.historyComplete, true, `Normal pixel requires complete history; ${details}`);
    assert.ok(Array.isArray(pixel?.history) && pixel.history.some(row =>
      row?.eventId === input.eventId && row.passed === true && Array.isArray(row.failures) && row.failures.length === 0 &&
      finiteColor(row.before) && finiteColor(row.after) && row.before.length === row.after.length &&
      row.after.some((channel, index) => channel !== row.before[index])),
    `Normal pixel requires an observed passing finite color write at event ${input.eventId}; ${details}`);
  } else {
    const confidence = expect === intermediate ? 'suspected' : 'confirmed';
    assert.ok(findings.some(finding => finding.code === expect && finding.confidence === confidence),
      `Expected ${confidence} ${expect}; ${details}`);
  }
}

export async function contrastFingerprint(testCase, workspace, candidateHash) {
  const { input, contrast: point } = testCase;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(workspace, input.capture))) hash.update(chunk);
  const digest = hash.digest('hex');
  assert.ok(digest === point.captureSha256, 'Contrast capture SHA-256 does not match its manifest');
  // Vendor, local filename and case ID do not identify the cross-runner replay point.
  return createHash('sha256').update(JSON.stringify([contrast, candidateHash.toLowerCase(), digest,
    normalizedResourceId(input.resourceId), input.x, input.y, input.mip, input.slice, input.sample, input.eventId,
    point.fragmentIndex, point.field, point.index])).digest('hex');
}

async function main() {
  const [vendor, manifestPath, candidateHash] = process.argv.slice(2);
  assert.ok(vendor === 'AMD' || vendor === 'NVIDIA', 'Expected an AMD or NVIDIA runner');
  assert.ok(manifestPath, schema);
  const { workspace, cases } = await loadFixtures(manifestPath, vendor);
  const { collectEvidence, diagnose } = await loadCandidate(candidateHash);
  let failed = 0;
  for (const testCase of cases) {
    try {
      const pair = testCase.contrast ? await contrastFingerprint(testCase, workspace, candidateHash) : undefined;
      const report = await collectEvidence(testCase.input, { workspace });
      verifyCase(testCase, report, diagnose, vendor);
      const measured = vendor === 'AMD' ? 'NaN' : 'finite';
      const comparison = pair ? ` contrast-pair=${pair} observed=${measured}` : '';
      process.stdout.write(`PASS ${vendor} ${testCase.id} (${testCase.expect})${comparison}\n`);
    } catch (error) {
      failed++;
      process.stderr.write(`FAIL ${vendor} ${testCase.id} (${testCase.expect}): ${error.message}\n`);
    }
  }
  assert.equal(failed, 0, `${failed} of ${cases.length} ${vendor} GPU fixture cases failed`);
  process.stdout.write(`Verified ${cases.length} ${vendor} fixture cases with the supplied candidate tarball.\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
