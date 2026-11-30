"""Bounded, single-invocation D3D11 pixel shader diagnostics via RenderDoc."""

import re


MAX_STATES = 4096
MAX_BATCHES = 64
MAX_DISASSEMBLY_CHARS = 2 * 1024 * 1024
MAX_TEXT = 240
DXBC_INSTRUCTION = re.compile(r"\s*([0-9]+):\s+([a-zA-Z][a-zA-Z0-9_]*)(?=\s|$)")


def _clip(text):
    return text if len(text) <= MAX_TEXT else text[:MAX_TEXT - 1] + "…"


class _Locations:
    def __init__(self, controller, debug_trace, pixel_stage):
        self.controller = controller
        self.debug_trace = debug_trace
        self.pixel_stage = pixel_stage
        self.files = []
        self.lines = None
        self.info = None

    def _load(self):
        self.lines = []
        self.info = self.debug_trace.instInfo
        pipe = self.controller.GetPipelineState()
        reflection = pipe.GetShaderReflection(self.pixel_stage)
        if reflection is None:
            return
        self.files = reflection.debugInfo.files
        disassembly = self.controller.DisassembleShader(pipe.GetGraphicsPipelineObject(), reflection, "")
        # Bound Python scanning, not the native binding’s return allocation.
        if len(disassembly) > MAX_DISASSEMBLY_CHARS:
            disassembly = disassembly[:MAX_DISASSEMBLY_CHARS]
            disassembly = disassembly.rpartition("\n")[0]
        self.lines = disassembly.split("\n")

    def find(self, instruction):
        if instruction is None:
            return {}
        if self.lines is None:
            self._load()
        # D3D11 DXBC FillTraceLineInfo writes one mapping per instruction in v1.47.
        # Require an exact match rather than attributing another instruction’s disassembly to this step.
        if not 0 <= instruction < len(self.info):
            return {}
        entry = self.info[instruction]
        if int(entry.instruction) != instruction:
            return {}
        info = entry.lineInfo
        loc = {}
        line = int(info.disassemblyLine)
        if line > 0:
            loc["disassemblyLine"] = line
            if line <= len(self.lines):
                text = self.lines[line - 1].strip()
                match = DXBC_INSTRUCTION.match(text)
                if match and match[1] == str(instruction):
                    loc.update(opcode=match[2].lower(), disassembly=_clip(text))
        index, start = int(info.fileIndex), int(info.lineStart)
        if 0 <= index < len(self.files) and start > 0:
            filename = self.files[index].filename
            if filename:
                source = {"file": _clip(filename), "lineStart": start}
                for key in ("lineEnd", "colStart", "colEnd"):
                    value = int(getattr(info, key))
                    if value > 0:
                        source[key] = value
                loc["source"] = source
        return loc


def _scan(replay, debug_trace, row, event_flag):
    locations = _Locations(replay.controller, debug_trace, replay.rd.ShaderStage.Pixel)
    previous_instruction = None
    missing_classification = False
    for _ in range(MAX_BATCHES):
        states = replay.controller.ContinueDebug(debug_trace.debugger)
        replay.check_fatal()
        if not states:
            if row["statesExamined"] > 1:
                row["status"], row["complete"] = "complete", True
            else:
                replay.limits.append("RenderDoc returned no executed pixel shader instructions.")
            return
        for state in states:
            if row["statesExamined"] >= MAX_STATES:
                break
            row["statesExamined"] += 1
            step = int(state.stepIndex)
            next_instruction = int(state.nextInstruction)
            if step > 0 and int(state.flags) & event_flag and row["firstObservedNaNOrInf"] is None:
                signal = {"stepIndex": step, "instruction": previous_instruction,
                          "nextInstruction": next_instruction, "flag": "GeneratedNanOrInf"}
                signal.update(locations.find(previous_instruction))
                opcode = signal.get("opcode")
                if not opcode:
                    signal["classification"] = "unresolved"
                    if not missing_classification:
                        replay.limits.append("At least one RenderDoc flag could not be classified from exact "
                                             "DXBC disassembly.")
                        missing_classification = True
                elif opcode == "udiv":
                    # DXBC also raises this flag for integer unsigned division by zero.
                    signal["classification"] = "unsignedIntegerDivideByZero"
                else:
                    signal["classification"] = "floatingPointNaNOrInf"
                    row["firstObservedNaNOrInf"] = signal
                    row["firstObservedNaNOrInf"]["earlierSignalUnresolved"] = missing_classification
                if row["firstSignal"] is None:
                    row["firstSignal"] = signal
            previous_instruction = next_instruction
        if row["statesExamined"] >= MAX_STATES:
            break
    row["status"] = "truncated"
    replay.limits.append(f"Pixel shader trace stopped at the budget of {MAX_STATES} states "
                         f"or {MAX_BATCHES} ContinueDebug calls; later states were not examined.")


def trace(replay):
    """Populate evidence.trace for one draw/event and pixel; worker validates the query."""
    rd, controller, query = replay.rd, replay.controller, replay.query
    selection = {key: query[key] for key in ("eventId", "x", "y", "primitive", "sample") if key in query}
    row = {"requested": selection, "status": "unavailable", "complete": False, "statesExamined": 0,
           "firstSignal": None, "firstObservedNaNOrInf": None}
    replay.evidence["trace"] = row
    if replay.props.pipelineType != getattr(getattr(rd, "GraphicsAPI", None), "D3D11", None):
        replay.limits.append("Pixel shader trace is currently supported only for D3D11 replay.")
        return
    if not getattr(replay.props, "shaderDebugging", False):
        replay.limits.append("RenderDoc reports that shader debugging is unavailable for this replay.")
        return
    if not (callable(getattr(rd, "DebugPixelInputs", None)) and
            all(callable(getattr(controller, name, None)) for name in ("DebugPixel", "ContinueDebug", "FreeTrace")) and
            getattr(getattr(rd, "ShaderEvents", None), "GeneratedNanOrInf", None) is not None):
        replay.limits.append("Required RenderDoc pixel debugging bindings are unavailable.")
        return
    action = replay.action(selection["eventId"])
    if action is None or not int(action.flags) & int(rd.ActionFlags.Drawcall):
        replay.limits.append("Pixel shader trace requires an existing draw event.")
        return
    replay.event(selection["eventId"])
    inputs = rd.DebugPixelInputs()
    for key in ("primitive", "sample"):
        if key in selection:
            setattr(inputs, key, selection[key])
    replay.limits.append("RenderDoc debugs one selected pixel invocation. D3D11 may fall back to another "
                         "fragment or sample, so requested selectors are not verified identities.")
    replay.limits.append("The scan checks RenderDoc’s per-step flags, not all shader values or GPU writes. "
                         "A flagged float operation is an observation, not the original cause.")
    debug_trace = controller.DebugPixel(selection["x"], selection["y"], inputs)
    try:
        replay.check_fatal()
        if debug_trace is None or debug_trace.debugger is None:
            replay.limits.append("RenderDoc could not debug this pixel invocation (no usable trace).")
            return
        _scan(replay, debug_trace, row, int(rd.ShaderEvents.GeneratedNanOrInf))
    finally:
        if debug_trace is not None:
            controller.FreeTrace(debug_trace)
    observed = row["firstObservedNaNOrInf"]
    if observed is not None and "source" not in observed:
        replay.limits.append("No embedded shader source location was available for the observed operation.")
