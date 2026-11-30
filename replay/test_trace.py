import json
import unittest
from types import SimpleNamespace as Obj
from unittest.mock import Mock, patch

if __package__:
    from . import trace as trace_module
else:
    import trace as trace_module


FLAG = 16
UNSPECIFIED = 0xFFFFFFFF


def state(step, next_instruction, flags=0):
    return Obj(stepIndex=step, nextInstruction=next_instruction, flags=flags)


def location(instruction, disassembly_line, file_index=0, source_line=31):
    return Obj(instruction=instruction, lineInfo=Obj(disassemblyLine=disassembly_line, fileIndex=file_index,
                                                    lineStart=source_line, lineEnd=32, colStart=4, colEnd=8))


class TraceTests(unittest.TestCase):
    def replay(self, batches=(), **query):
        controller = Mock()
        debug_trace = Obj(debugger=object(), instInfo=[location(i, i + 2) for i in range(4)])
        controller.DebugPixel.return_value = debug_trace
        controller.ContinueDebug.side_effect = [*batches, []]
        controller.DisassembleShader.return_value = "ps_5_0\n    0: mov r0, v0\n    1: div r0, v0, r0\n"
        pipe = controller.GetPipelineState.return_value
        pipe.GetShaderReflection.return_value = Obj(debugInfo=Obj(files=[Obj(filename="capture.hlsl")]))
        rd = Obj(GraphicsAPI=Obj(D3D11=1), ShaderStage=Obj(Pixel=4), ActionFlags=Obj(Drawcall=2),
                 ShaderEvents=Obj(GeneratedNanOrInf=FLAG),
                 DebugPixelInputs=lambda: Obj(sample=UNSPECIFIED, primitive=UNSPECIFIED, view=UNSPECIFIED))
        replay = Obj(rd=rd, controller=controller, props=Obj(pipelineType=1, shaderDebugging=True),
                     query={"eventId": 17, "x": 1, "y": 3, **query}, evidence={}, limits=[],
                     action=Mock(return_value=Obj(flags=2)), event=Mock(), check_fatal=Mock())
        return replay, debug_trace

    def test_first_float_flag_uses_preceding_pc_across_batches(self):
        replay, dbg = self.replay(([state(0, 0), state(1, 1)], [state(2, 3, FLAG), state(3, 0, FLAG)]),
                                  primitive=7, sample=0)
        trace_module.trace(replay)
        result = replay.evidence["trace"]
        self.assertEqual(result["requested"], {"eventId": 17, "x": 1, "y": 3, "primitive": 7, "sample": 0})
        self.assertEqual(result["status"], "complete")
        self.assertTrue(result["complete"])
        self.assertEqual(result["statesExamined"], 4)
        first = result["firstObservedNaNOrInf"]
        self.assertEqual(first, result["firstSignal"])
        self.assertEqual(first, {"stepIndex": 2, "instruction": 1, "nextInstruction": 3,
                                 "flag": "GeneratedNanOrInf", "disassemblyLine": 3, "opcode": "div",
                                 "disassembly": "1: div r0, v0, r0", "classification": "floatingPointNaNOrInf",
                                 "source": {"file": "capture.hlsl", "lineStart": 31, "lineEnd": 32,
                                            "colStart": 4, "colEnd": 8}, "earlierSignalUnresolved": False})
        json.dumps(replay.evidence, allow_nan=False)
        self.assertEqual(replay.controller.DebugPixel.call_args.args[:2], (1, 3))
        inputs = replay.controller.DebugPixel.call_args.args[2]
        self.assertEqual((inputs.primitive, inputs.sample, inputs.view), (7, 0, UNSPECIFIED))
        self.assertTrue(any("not verified identities" in limit for limit in replay.limits))
        replay.event.assert_called_once_with(17)
        self.assertTrue(all(call.args == (dbg.debugger,) for call in replay.controller.ContinueDebug.call_args_list))
        replay.controller.FreeTrace.assert_called_once_with(dbg)

    def test_unsigned_divide_signal_is_not_float_anomaly(self):
        replay, _ = self.replay(([state(0, 0), state(1, 1, FLAG), state(2, 2, FLAG)],))
        replay.controller.DisassembleShader.return_value = "ps_5_0\n   0: udiv r0, r1, r2, r3\n   1: div r0, r1, r2"
        trace_module.trace(replay)
        row = replay.evidence["trace"]
        self.assertEqual(row["firstSignal"]["classification"], "unsignedIntegerDivideByZero")
        self.assertEqual(row["firstObservedNaNOrInf"]["stepIndex"], 2)
        self.assertFalse(row["firstObservedNaNOrInf"]["earlierSignalUnresolved"])

    def test_unmatched_line_cannot_classify_an_earlier_flag(self):
        replay, dbg = self.replay(([state(0, 0), state(1, 1, FLAG), state(2, 2, FLAG)],))
        dbg.instInfo[0].lineInfo.disassemblyLine = 3  # actually numbered 1, not 0
        dbg.instInfo[1].lineInfo.fileIndex = -1
        trace_module.trace(replay)
        evidence = replay.evidence["trace"]
        self.assertEqual(evidence["firstSignal"]["classification"], "unresolved")
        first = evidence["firstObservedNaNOrInf"]
        self.assertTrue(first["earlierSignalUnresolved"])
        self.assertNotIn("source", first)
        self.assertTrue(any("could not be classified" in limit for limit in replay.limits))
        self.assertTrue(any("No embedded shader source" in limit for limit in replay.limits))

    def test_unresolved_signal_after_unsigned_division_is_still_reported(self):
        replay, _ = self.replay(([state(0, 0), state(1, 1, FLAG), state(2, 2, FLAG)],))
        replay.controller.DisassembleShader.return_value = "ps_5_0\n   0: udiv r0, r1, r2, r3"
        trace_module.trace(replay)
        evidence = replay.evidence["trace"]
        self.assertEqual(evidence["firstSignal"]["classification"], "unsignedIntegerDivideByZero")
        self.assertIsNone(evidence["firstObservedNaNOrInf"])
        self.assertTrue(any("could not be classified" in limit for limit in replay.limits))

    def test_no_signals_keeps_selector_defaults_and_skips_disassembly(self):
        replay, dbg = self.replay(([state(0, 0), state(1, 1)],))
        trace_module.trace(replay)
        inputs = replay.controller.DebugPixel.call_args.args[2]
        self.assertEqual((inputs.primitive, inputs.sample, inputs.view), (UNSPECIFIED,) * 3)
        self.assertTrue(replay.evidence["trace"]["complete"])
        self.assertIsNone(replay.evidence["trace"]["firstObservedNaNOrInf"])
        replay.controller.DisassembleShader.assert_not_called()
        replay.controller.FreeTrace.assert_called_once_with(dbg)

    def test_unavailable_paths_never_report_clean_trace(self):
        for modify in (lambda r: setattr(r.props, "pipelineType", 2),
                       lambda r: setattr(r.props, "shaderDebugging", False),
                       lambda r: setattr(r.rd, "DebugPixelInputs", None),
                       lambda r: setattr(r.action, "return_value", Obj(flags=0)),
                       lambda r: setattr(r.action, "return_value", None)):
            with self.subTest(modify=modify):
                replay, _ = self.replay()
                modify(replay)
                trace_module.trace(replay)
                self.assertEqual(replay.evidence["trace"]["status"], "unavailable")
                self.assertFalse(replay.evidence["trace"]["complete"])
                self.assertTrue(replay.limits)
                replay.controller.DebugPixel.assert_not_called()

    def test_invalid_and_empty_traces(self):
        for case in ("null", "no-debugger", "no-states", "initial-only"):
            with self.subTest(case=case):
                replay, dbg = self.replay(([state(0, 0)],) if case == "initial-only" else ())
                if case == "no-debugger":
                    dbg.debugger = None
                elif case == "null":
                    replay.controller.DebugPixel.return_value = None
                trace_module.trace(replay)
                self.assertEqual(replay.evidence["trace"]["status"], "unavailable")
                self.assertFalse(replay.evidence["trace"]["complete"])
                if case == "null":
                    replay.controller.FreeTrace.assert_not_called()
                else:
                    replay.controller.FreeTrace.assert_called_once_with(dbg)

    def test_state_and_continue_call_budgets(self):
        for budget in ("MAX_STATES", "MAX_BATCHES"):
            with self.subTest(budget=budget), patch.object(trace_module, budget, 1):
                replay, dbg = self.replay(([state(0, 0), state(1, 1, FLAG)], [state(2, 2, FLAG)]))
                trace_module.trace(replay)
                row = replay.evidence["trace"]
                self.assertEqual(row["status"], "truncated")
                self.assertFalse(row["complete"])
                self.assertEqual(row["statesExamined"], 1 if budget == "MAX_STATES" else 2)
                replay.controller.ContinueDebug.assert_called_once_with(dbg.debugger)
                replay.controller.FreeTrace.assert_called_once_with(dbg)

    def test_trace_freed_when_replay_fails(self):
        for check_fatal in (False, True):
            with self.subTest(check_fatal=check_fatal):
                replay, dbg = self.replay()
                target = replay.check_fatal if check_fatal else replay.controller.ContinueDebug
                target.side_effect = RuntimeError("test replay error")
                with self.assertRaisesRegex(RuntimeError, "test replay error"):
                    trace_module.trace(replay)
                replay.controller.FreeTrace.assert_called_once_with(dbg)


if __name__ == "__main__":
    unittest.main()
