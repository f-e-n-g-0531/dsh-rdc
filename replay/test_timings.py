from types import SimpleNamespace as S
import unittest
from unittest.mock import patch

from replay import worker
from replay import test_worker, test_scan


class TimingTests(unittest.TestCase):
    def test_pixel_separates_switch_readback_and_decode(self):
        replay, report, _ = test_worker.ReplayTests().fixture({"targetEventId": 5, "eventId": 7, "x": 2, "y": 1})
        with patch.object(worker, "perf_counter_ns", side_effect=[0, 1_000_000, 2_000_000, 4_000_000,
                                                                 5_000_000, 9_000_000, 10_000_000, 15_000_000]):
            replay.pixel()
        self.assertEqual(report["timings"], {"eventSwitch": {"calls": 2, "ms": 3.0},
                                             "readback": {"calls": 1, "ms": 4.0},
                                             "decode": {"calls": 1, "ms": 5.0}})

    def test_scan_reports_actual_invocations_not_skipped_targets(self):
        fixture = test_scan.ScanTests()
        replay = fixture.fixture({}, textures=[test_scan.texture(mips=2)])
        test_scan.scan.scan(replay)
        self.assertEqual({key: row["calls"] for key, row in replay.timings.phases.items()},
                         {"eventSwitch": 1, "readback": 2, "decode": 2})
        replay = fixture.fixture({}, data=lambda *_: b"bad")
        test_scan.scan.scan(replay)
        self.assertEqual({key: row["calls"] for key, row in replay.timings.phases.items()},
                         {"eventSwitch": 1, "readback": 1})

    def test_embedded_runtime_has_no_separate_init_observation(self):
        replay, _, _ = test_worker.ReplayTests().fixture({}, supported=False)
        replay.controller.Shutdown = lambda: None
        cap = S(OpenFile=lambda *_: 0, LocalReplaySupport=lambda: 1,
                OpenCapture=lambda *_: (0, replay.controller), Shutdown=lambda: None)
        rd = S(OpenCaptureFile=lambda: cap, ReplayOptions=S, ResultCode=S(Succeeded=0),
               ReplaySupport=S(Unsupported=0), InitialiseReplay=lambda *_: None,
               ShutdownReplay=lambda: None, GlobalEnvironment=S)
        with patch.object(worker, "validate"), patch.object(worker, "load_module", return_value=rd):
            for embedded, expected in [(False, {"open", "replayInit"}), (True, {"open"})]:
                report = {"evidence": {}, "limitations": []}
                worker.collect({"mode": "pixel", "capture": "example.rdc"}, report, rd if embedded else None)
                self.assertEqual(set(report["timings"]), expected)
                self.assertTrue(all(row["calls"] == 1 and row["ms"] >= 0 for row in report["timings"].values()))
