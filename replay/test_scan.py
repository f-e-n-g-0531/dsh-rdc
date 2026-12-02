import json
import struct
from types import SimpleNamespace as S
import unittest
from unittest.mock import patch

from replay import scan
from replay.worker import CaptureReplay


def texture(resource=42, *, count=4, size=4, comp_type="Float", fmt_type="Regular",
            width=2, height=2, layers=1, mips=1, samples=1, dimension=2, bgra=False):
    return S(resourceId=resource, msSamp=samples, dimension=dimension, width=width, height=height,
             mips=mips, arraysize=layers, format=S(type=fmt_type, compType=comp_type, compCount=count,
                                                compByteWidth=size, Name=lambda: f"{count}x{size * 8}",
                                                BGRAOrder=lambda: bgra))


class ScanTests(unittest.TestCase):
    def fixture(self, query, *, textures=None, usages=None, data=None):
        textures = textures if textures is not None else [texture()]
        usages = usages if usages is not None else {42: [(7, "ColorTarget")]}
        self.events, self.reads = [], []
        self.event = None

        def set_event(event, force):
            self.assertTrue(force)
            self.event = event
            self.events.append(event)

        def read(resource, sub):
            self.reads.append((self.event, resource, sub))
            if data is not None:
                return data(self.event, resource, sub)
            t = next(t for t in textures if t.resourceId == resource)
            mip = sub[0]
            return bytes(max(1, t.width >> mip) * max(1, t.height >> mip) *
                         t.format.compCount * t.format.compByteWidth)

        ctrl = S(GetTextures=lambda: textures, SetFrameEvent=set_event, GetTextureData=read,
                 GetUsage=lambda resource: [S(eventId=eid, usage=kind) for eid, kind in usages.get(resource, [])],
                 GetRootActions=lambda: [S(eventId=7, children=[S(eventId=13, children=[], events=[])],
                                           events=[S(eventId=5)])])
        ctrl.GetAPIProperties = lambda: S(pipelineType="D3D12", localRenderer="D3D12", degraded=False)
        return CaptureReplay(S(Subresource=lambda *args: args), ctrl, query, {"evidence": {}, "limitations": []})

    def test_clear_and_write_outputs_and_read_only_exclusion(self):
        replay = self.fixture({}, textures=[texture(43), texture()], usages={
            42: [(8, "ColorTarget"), (5, "Clear"), (8, "PS_RWResource"), (6, "PS_Resource")],
            43: [(5, "CopyDst"), (8, "CopySrc"), (7, "ResolveDst")]})
        result = scan.scan(replay)
        self.assertIs(result, replay.evidence["scan"])
        self.assertEqual(self.events, [5, 7, 8])
        self.assertEqual(self.reads, [(5, 42, (0, 0, 0)), (5, 43, (0, 0, 0)),
                                      (7, 43, (0, 0, 0)), (8, 42, (0, 0, 0))])
        self.assertEqual([row["usages"] for row in result["targets"]],
                         [["Clear"], ["CopyDst"], ["ResolveDst"], ["ColorTarget", "PS_RWResource"]])
        self.assertEqual((result["eventsScanned"], result["targetsScanned"], result["texelsScanned"]), (3, 4, 16))
        self.assertTrue(result["coverage"]["complete"])

    def test_explicit_snapshot_non_action_event_and_ieee_values(self):
        tex = texture(size=2, bgra=True)
        data = struct.pack("<16e", *(0,) * 8, 0, -float("inf"), float("nan"), float("inf"), *(0,) * 4)
        replay = self.fixture({"eventId": 5, "resourceId": "ResourceId::42"}, textures=[tex], data=lambda *_: data)
        result = scan.scan(replay)
        self.assertEqual(self.events, [5])
        self.assertEqual(result["coverage"]["scope"], "explicitSnapshot")
        self.assertTrue(result["coverage"]["complete"])
        self.assertEqual([(c["x"], c["y"], c["channel"], c["kind"]) for c in result["candidates"]],
                         [(0, 1, "G", "-Infinity"), (0, 1, "R", "NaN"), (0, 1, "A", "Infinity")])
        self.assertEqual(result["targets"][0]["nonFinite"], {"NaN": 1, "Infinity": 1, "-Infinity": 1})
        self.assertFalse(result["targets"][0]["allColorChannelsZero"])
        json.dumps(replay.evidence, allow_nan=False)

    def test_black_exact_measured_rgb_ignores_alpha(self):
        data = struct.pack("<16f", *([-0.0, 0, 0, 1] * 4))
        replay = self.fixture({"eventId": 7}, data=lambda *_: data)
        result = scan.scan(replay)
        self.assertTrue(result["targets"][0]["allColorChannelsZero"])
        self.assertEqual(result["blackTargets"], 1)
        self.assertEqual(result["candidates"][0]["kind"], "Black")
        replay = self.fixture({"eventId": 7}, data=lambda *_: data[:-8] + struct.pack("<2f", 2**-149, 1))
        self.assertFalse(scan.scan(replay)["targets"][0]["allColorChannelsZero"])

    def test_exact_event_filter_and_resource_write_history(self):
        replay = self.fixture({"eventId": 13}, usages={42: [(5, "Clear"), (13, "ColorTarget")]})
        self.assertTrue(scan.scan(replay)["coverage"]["complete"])
        self.assertEqual(self.events, [13])
        replay = self.fixture({"resourceId": "43"}, textures=[texture(), texture(43)],
                              usages={42: [(5, "Clear")], 43: [(7, "CPUWrite")]})
        self.assertTrue(scan.scan(replay)["coverage"]["complete"])
        self.assertEqual(self.reads, [(7, 43, (0, 0, 0))])

    def test_mips_layers_and_limits(self):
        replay = self.fixture({"maxEvents": 1, "maxTargets": 3}, textures=[texture(mips=2, layers=2)],
                              usages={42: [(5, "Clear"), (7, "ColorTarget")]})
        result = scan.scan(replay)
        self.assertEqual(self.reads, [(5, 42, (0, 0, 0)), (5, 42, (0, 1, 0)), (5, 42, (1, 0, 0))])
        self.assertEqual(result["coverage"]["reasons"], ["maxEvents", "maxTargets"])
        self.assertFalse(result["coverage"]["complete"])
        self.assertEqual(result["texelsScanned"], 9)
        replay = self.fixture({"maxEvents": 1, "maxTargets": 4}, textures=[texture(mips=2, layers=2)])
        self.assertTrue(scan.scan(replay)["coverage"]["complete"])

    def test_skips_do_not_count_as_measurement(self):
        replay = self.fixture({}, textures=[texture(1, comp_type="UNorm"), texture(2, samples=4),
                                          texture(3, width=10000, height=10000), texture(4)],
                              usages={r: [(7, "Clear")] for r in range(1, 5)}, data=lambda *_: b"bad")
        result = scan.scan(replay)
        self.assertEqual(result["coverage"]["reasons"],
                         ["maxReadbackBytes", "unexpectedReadback", "unsupportedFormat", "unsupportedTextureLayout"])
        self.assertEqual(self.reads, [(7, 4, (0, 0, 0))])
        self.assertEqual(result["targetsScanned"], 0)
        self.assertEqual(result["eventsReplayed"], 1)
        self.assertEqual(result["eventsScanned"], 0)
        self.assertEqual(result["candidates"], [])
        self.assertEqual([row["status"] for row in result["targets"]], ["skipped"] * 4)

    def test_candidates_cap_does_not_truncate_measurement(self):
        replay = self.fixture({}, textures=[texture(count=1, width=40, height=1)],
                              data=lambda *_: struct.pack("<40f", *([float("nan")] * 40)))
        result = scan.scan(replay)
        self.assertTrue(result["coverage"]["complete"])
        self.assertFalse(result["candidatesComplete"])
        self.assertEqual((result["candidateCount"], len(result["candidates"])), (40, 32))
        self.assertEqual(result["targets"][0]["nonFinite"]["NaN"], 40)

    def test_black_candidates_do_not_hide_non_finite_examples(self):
        replay = self.fixture({"maxTargets": 34}, textures=[texture(count=1, width=1, height=1, layers=34)])
        replay.controller.GetTextureData = lambda _, sub: struct.pack("<f", float("inf") if sub[1] == 33 else 0)
        result = scan.scan(replay)
        self.assertEqual(result["blackTargets"], 33)
        self.assertEqual(result["candidates"][0]["kind"], "Infinity")
        self.assertEqual(result["candidates"][0]["slice"], 33)
        self.assertFalse(result["candidatesComplete"])

    def test_no_measurement_when_selection_missing(self):
        for query, usages, reason in [({"resourceId": "23"}, {}, "resourceNotTexture"),
                                      ({"resourceId": "42", "eventId": 16}, {}, "eventNotFound"),
                                      ({"eventId": 7}, {42: [(7, "PS_Resource")]}, "noTargets")]:
            with self.subTest(query=query):
                result = scan.scan(self.fixture(query, usages=usages))
                self.assertFalse(result["coverage"]["complete"])
                self.assertIn(reason, result["coverage"]["reasons"])
                self.assertEqual(self.events, [])

    def test_metadata_budget_propagates_without_claiming_completion(self):
        replay = self.fixture({}, usages={42: [(5, "Clear"), (7, "ColorTarget")]})
        with patch.object(scan, "MAX_USAGE_ROWS", 1):
            result = scan.scan(replay)
        self.assertEqual(result["coverage"]["reasons"], ["maxUsageRows"])
        self.assertEqual(self.events, [5])

    def test_invalid_max_limits(self):
        for key in ("maxEvents", "maxTargets"):
            for value in (True, False, 0, -1, 129, 1.0, "2", None):
                with self.subTest(key=key, value=value), self.assertRaisesRegex(ValueError, key):
                    scan.validate_scan({key: value})

    def test_fatal_readback_is_not_reported_as_a_success(self):
        replay = self.fixture({})

        def check_fatal():
            if self.reads:
                raise RuntimeError("fatal error")

        replay.check_fatal = check_fatal
        with self.assertRaisesRegex(RuntimeError, "fatal error"):
            scan.scan(replay)
        self.assertFalse(replay.evidence["scan"]["coverage"]["complete"])
