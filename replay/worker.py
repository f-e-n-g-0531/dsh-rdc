"""Local RenderDoc replay worker. stdin and stdout each carry one UTF-8 JSON record."""

import contextlib
import heapq
import importlib
import itertools
import json
import math
import os
from pathlib import Path
import re
import sys
from time import perf_counter_ns


MODES = {"pixel", "draw", "resource", "frame", "scan", "trace"}
VENDORS = {"AMD": "AMD", "INTEL": "Intel", "NVIDIA": "nVidia", "ARM": "ARM",
           "BROADCOM": "Broadcom", "IMAGINATION": "Imagination", "QUALCOMM": "Qualcomm",
           "VERISILICON": "Verisilicon", "SOFTWARE": "Software", "SAMSUNG": "Samsung"}
STAGES = ("Vertex", "Hull", "Domain", "Geometry", "Pixel", "Compute", "Task", "Mesh",
          "RayGen", "Intersection", "AnyHit", "ClosestHit", "Miss", "Callable")
KINDS = ("colorTarget", "depthTarget", "readOnly", "readWrite", "constantBuffer")
ACTION_FLAGS = ("Clear", "Drawcall", "Dispatch", "CmdList", "SetMarker", "PushMarker",
                "PopMarker", "Present", "MultiAction", "Copy", "Resolve", "GenMips",
                "PassBoundary", "Indexed", "Instanced", "Auto", "Indirect", "ClearColor",
                "ClearDepthStencil", "BeginPass", "EndPass", "CommandBufferBoundary",
                "MeshDispatch", "RayDispatch", "BuildAS")
PIXEL_FAILURES = ("sampleMasked", "backfaceCulled", "depthClipped", "depthBoundsFailed",
                  "viewClipped", "scissorClipped", "shaderDiscarded", "depthTestFailed",
                  "stencilTestFailed", "predicationSkipped")
RESOURCE_ID = re.compile(r"(?:ResourceId::)?([0-9]{1,20})", re.IGNORECASE)
UINT_MAX = 0xfffffffe
MAX_PRESENT_WRITES = 16
PRESENT_TRANSFER_USAGES = {"Copy": "Copy", "CopyDst": "Copy",
                           "Resolve": "Resolve", "ResolveDst": "Resolve"}
PRESENT_WRITE_USAGES = {"ColorTarget", "DepthStencilTarget", "GenMips", "Clear", "Discard", "CPUWrite"} | {
    f"{stage}_RWResource" for stage in ("VS", "HS", "DS", "GS", "PS", "CS", "TS", "MS", "All")
}


class ReplayError(Exception):
    pass


class ReplayTimings:
    """Fixed phase aggregates. Count invocations, never store per-event samples."""
    def __init__(self, report):
        self.phases = report.setdefault("timings", {})

    @contextlib.contextmanager
    def phase(self, name):
        start = perf_counter_ns()
        try:
            yield
        finally:
            elapsed = perf_counter_ns() - start
            row = self.phases.setdefault(name, {"calls": 0, "ms": 0.0})
            row["calls"] += 1
            row["ms"] += elapsed / 1_000_000

    def call(self, name, operation, *args):
        with self.phase(name):
            return operation(*args)


def clipped(value, length=120):
    text = str(value)
    return text if len(text) <= length else text[:length - 1] + "…"


def enum_name(value):
    return getattr(value, "name", None) or clipped(value).rsplit(".", 1)[-1]


def scalar(value):
    if isinstance(value, float) and not math.isfinite(value):
        return "NaN" if math.isnan(value) else "Infinity" if value > 0 else "-Infinity"
    return value


def resource_number(value):
    if not isinstance(value, str):
        raise ReplayError("Resource IDs must be decimal strings or ResourceId::<decimal>.")
    match = RESOURCE_ID.fullmatch(value.strip())
    if not match or not 0 < int(match[1]) < 2**64:
        raise ReplayError("Invalid RenderDoc resource ID.")
    return int(match[1])


def resource_text(value):
    if value is None:
        return None
    number = int(value)  # The RenderDoc Python ResourceId binding exposes nb_int.
    return f"ResourceId::{number}" if number else None


def uint(value, label, minimum=0):
    if type(value) is not int or not minimum <= value <= UINT_MAX:
        raise ReplayError(f"{label} must be an integer in {minimum}..{UINT_MAX}.")
    return value


def binding_selector(value):
    if isinstance(value, str):
        head, colon, tail = value.strip().partition(":")
        key = "kind" if head.lower() in {kind.lower() for kind in KINDS} else "stage"
        value = {key: head}
        if colon:
            if not re.fullmatch(r"[0-9]{1,10}", tail):
                raise ReplayError("Invalid binding slot.")
            value["slot"] = int(tail)
    if not isinstance(value, dict) or not value or value.keys() - {"kind", "stage", "slot", "arrayElement"}:
        raise ReplayError("Binding must use KIND[:SLOT], STAGE:SLOT, or a selector object.")
    result = {}
    for key, item in value.items():
        if key in ("slot", "arrayElement"):
            result[key] = uint(item, f"binding.{key}")
            continue
        allowed = KINDS if key == "kind" else STAGES
        aliases = {"fragment": "Pixel", "tess_control": "Hull", "tess_eval": "Domain",
                   "amplification": "Task"} if key == "stage" else {}
        item = aliases.get(item.lower(), item) if isinstance(item, str) else ""
        match = next((name for name in allowed if name.lower() == item.lower()), None)
        if match is None:
            raise ReplayError(f"Unknown binding {key}.")
        result[key] = match
    return result


def validate(query):
    if not isinstance(query, dict) or not isinstance(query.get("mode"), str) or query["mode"] not in MODES:
        raise ReplayError("Expected JSON object with a supported replay mode.")
    capture = query.get("capture")
    if not isinstance(capture, str) or not capture or len(capture) > 4096:
        raise ReplayError("Expected an existing local .rdc path.")
    target = query.get("replayTarget", "local")
    if target == "remote":
        if capture != "[operator-configured remote capture]":
            raise ReplayError("Remote replay must use the operator-configured capture.")
    elif target == "local":
        path = Path(capture)
        if path.suffix.lower() != ".rdc" or not path.is_file():
            raise ReplayError("Expected an existing regular .rdc file.")
    else:
        raise ReplayError("Unknown replay target.")
    for key in ("x", "y", "mip", "slice", "sample", "eventId", "targetEventId", "expectedEventId"):
        if key in query:
            uint(query[key], key, 1 if key.endswith("EventId") or key == "eventId" else 0)
    for key in ("resourceId", "expectedResourceId"):
        if key in query:
            resource_number(query[key])
    if "binding" in query:
        binding_selector(query["binding"])
    if "vendor" in query and (not isinstance(query["vendor"], str) or query["vendor"].upper() not in VENDORS):
        raise ReplayError("Unknown replay vendor.")
    mode = query["mode"]
    if "actionName" in query or "actionOffset" in query:
        if mode != "frame":
            raise ReplayError("Action lookup is only available in frame mode.")
        if "actionOffset" in query:
            uint(query["actionOffset"], "actionOffset")
        if "actionName" in query:
            term = query["actionName"]
            if not isinstance(term, str) or not term.strip() or len(term) > 120:
                raise ReplayError("Invalid action name filter.")
    if mode == "trace":
        if not {"eventId", "x", "y"} <= query.keys():
            raise ReplayError("Trace requires eventId, x and y.")
        if "primitive" in query:
            uint(query["primitive"], "primitive")
    if mode == "scan":
        if __package__:
            from .scan import validate_scan
        else:
            from scan import validate_scan
        validate_scan(query)
    if mode == "draw" and "eventId" not in query:
        raise ReplayError("Draw replay requires eventId.")
    if mode == "resource" and "resourceId" not in query and "eventId" not in query:
        raise ReplayError("Resource replay requires resourceId or eventId.")
    if mode == "pixel" and not {"x", "y"} <= query.keys():
        raise ReplayError("Pixel replay requires x and y.")
    if mode == "pixel" and not {"resourceId", "targetEventId", "eventId"} & query.keys():
        raise ReplayError("Pixel replay requires resourceId or a target event.")


def load_module(stack):
    directory = os.environ.get("DSH_RDC_RENDERDOC_DIR")
    if directory:
        path = Path(directory).resolve()
        if not path.is_dir():
            raise ReplayError("DSH_RDC_RENDERDOC_DIR is not a directory.")
        if hasattr(os, "add_dll_directory"):
            stack.enter_context(os.add_dll_directory(str(path)))
        sys.path.insert(0, str(path))
        stack.callback(sys.path.remove, str(path))
    try:
        return importlib.import_module("renderdoc")
    except (ImportError, OSError) as exc:
        raise ReplayError("Cannot import RenderDoc. Provide its local Python module for this Python ABI "
                          "with PYTHONPATH or DSH_RDC_RENDERDOC_DIR: " + clipped(exc, 300)) from exc


def status_ok(rd, status):
    return getattr(status, "code", status) == rd.ResultCode.Succeeded


def walk_actions(roots):
    stack = [iter(roots)]
    while stack:
        action = next(stack[-1], None)
        if action is None:
            stack.pop()
            continue
        yield action, len(stack) - 1
        stack.append(iter(action.children))


def bounded(items, maximum, label, limits):
    rows = list(itertools.islice(items, maximum + 1))
    complete = len(rows) <= maximum
    if not complete:
        limits.append(f"{label} truncated to {maximum} rows in replay order.")
        rows.pop()
    return rows, complete


def texture_row(texture):
    return {"width": int(texture.width), "height": int(texture.height), "depth": int(texture.depth),
            "dimension": int(texture.dimension), "mips": int(texture.mips),
            "arraySize": int(texture.arraysize), "samples": int(texture.msSamp),
            "format": clipped(texture.format.Name()), "type": enum_name(texture.type)}


def resource_row(resource):
    return {"resourceId": resource_text(resource.resourceId), "name": clipped(resource.name),
            "type": enum_name(resource.type), "autogeneratedName": bool(resource.autogeneratedName)}


def usage_row(usage):
    row = {"eventId": int(usage.eventId), "usage": enum_name(usage.usage)}
    # EventUsage in RenderDoc 1.47 has no view; keep it only if the API supplies it.
    if hasattr(usage, "view"):
        row["viewId"] = resource_text(usage.view)
    return row


def descriptor_row(desc, **row):
    return {**row, "resourceId": resource_text(desc.resource), "viewId": resource_text(desc.view),
            "firstMip": int(desc.firstMip), "firstSlice": int(desc.firstSlice)}


def target_rows(pipe):
    for slot, desc in enumerate(pipe.GetOutputTargets()):
        yield descriptor_row(desc, kind="colorTarget", slot=slot, slotSource="targetOrdinal")
    yield descriptor_row(pipe.GetDepthTarget(), kind="depthTarget")


def shader_bindings(rd, pipe, limits):
    methods = [(kind, getattr(pipe, method, None)) for kind, method in
               (("readOnly", "GetReadOnlyResources"), ("readWrite", "GetReadWriteResources"),
                ("constantBuffer", "GetConstantBlocks"))]
    try:
        for stage in STAGES:
            stage_value = getattr(rd.ShaderStage, stage, None)
            if stage_value is None or not resource_text(pipe.GetShader(stage_value)):
                continue
            for kind, method in methods:
                if method is None:
                    raise AttributeError(f"missing descriptor API for {kind}")
                for used in method(stage_value, False):
                    access = used.access
                    row = descriptor_row(used.descriptor, kind=kind, stage=stage,
                                         staticallyUnused=bool(access.staticallyUnused))
                    if int(access.index) != 0xffff:
                        row.update(slot=int(access.index), arrayElement=int(access.arrayElement),
                                   slotSource="shaderReflectionIndex")
                    else:
                        row.update(slotSource="directDescriptorAccess",
                                   descriptorStoreId=resource_text(access.descriptorStore),
                                   descriptorByteOffset=int(access.byteOffset))
                    yield row
    except (AttributeError, TypeError) as exc:
        limits.append("Shader descriptor enumeration unavailable or partial: " + clipped(exc))


def pixel_value(value, color_type, components, depth, shader=False):
    if not value.IsValid() or (not depth and (not color_type or not components)):
        return []
    if depth:
        return [scalar(float(value.depth))] if not math.isfinite(value.depth) or value.depth >= 0 else []
    values = getattr(value.col, color_type)
    # RenderDoc shows shader alpha even for targets with fewer than four channels.
    indices = list(range(components))
    if shader and components < 4:
        indices.append(3)
    return [scalar(values[i]) for i in indices]


def pixel_row(mod, color_type, components, depth):
    fragment = int(mod.fragIndex)
    row = {"eventId": int(mod.eventId), "fragmentIndex": fragment,
           "before": pixel_value(mod.preMod, color_type, components, depth) if fragment == 0 else [],
           "shader": pixel_value(mod.shaderOut, color_type, components, depth, shader=True),
           "after": pixel_value(mod.postMod, color_type, components, depth),
           "failures": [name for name in PIXEL_FAILURES if bool(getattr(mod, name, False))],
           "directShaderWrite": bool(mod.directShaderWrite), "unboundPS": bool(mod.unboundPS)}
    if hasattr(mod, "Passed"):
        row["passed"] = bool(mod.Passed())
    return row


class CaptureReplay:
    def __init__(self, rd, controller, query, report):
        self.rd = rd
        self.controller = controller
        self.query = query
        self.evidence = report["evidence"]
        self.limits = report["limitations"]
        self.timings = ReplayTimings(report)
        self.props = controller.GetAPIProperties()
        observed = enum_name(self.props.vendor).upper() if hasattr(self.props, "vendor") else "UNKNOWN"
        adapter = {"api": enum_name(self.props.pipelineType),
                   "localRenderer": enum_name(self.props.localRenderer),
                   "degraded": bool(self.props.degraded)}
        # APIProperties.vendor is the active GPU; never copy the requested vendor into this field.
        if observed in VENDORS:
            adapter["vendor"] = observed
        if "vendor" in query:
            requested = query["vendor"].upper()
            adapter["requestedVendor"] = requested
            if observed != requested:
                self.limits.append(f"Requested {requested} replay; effective vendor is "
                                   f"{adapter.get('vendor', 'not reported by RenderDoc')}.")
        if adapter["degraded"]:
            self.limits.append("RenderDoc reports degraded replay; capture behavior may differ.")
        report["adapter"] = adapter

    def check_fatal(self):
        getter = getattr(self.controller, "GetFatalErrorStatus", None)
        if getter:
            status = getter()
            if not status_ok(self.rd, status):
                raise ReplayError("RenderDoc reported a fatal replay error: " + clipped(status, 300))

    def actions(self):
        return walk_actions(self.controller.GetRootActions())

    def action(self, event):
        return next((a for a, _ in self.actions() if a.eventId == event), None)

    def set_frame_event(self, event):
        self.timings.call("eventSwitch", self.controller.SetFrameEvent, event, True)
        self.check_fatal()

    def event(self, event):
        action = self.action(event)
        if action is None:
            self.limits.append(f"Event {event} is not a RenderDoc action; no pipeline was selected.")
            return None
        self.set_frame_event(event)
        return action

    def action_row(self, action, structured):
        # ActionFlags is a bitmask. Reflect the defined one-bit names instead of stringifying combinations.
        bits = int(action.flags)
        flags = []
        seen = 0
        for name in ACTION_FLAGS:
            bit = int(getattr(self.rd.ActionFlags, name, 0))
            if bit and bit & (bit - 1) == 0 and bits & bit and not seen & bit:
                flags.append(name)
                seen |= bit
        row = {"eventId": int(action.eventId), "name": clipped(action.GetName(structured)),
               "flags": flags, "flagsMask": bits,
               "outputs": [resource_text(output) for output in action.outputs],
               "depthOutput": resource_text(action.depthOut)}
        for field in ("copySource", "copyDestination"):
            resource = resource_text(getattr(action, field))
            if resource is not None:
                row[field] = resource
        return row

    def bindings(self, pipe):
        before = len(self.limits)
        items = itertools.chain(target_rows(pipe), shader_bindings(self.rd, pipe, self.limits))
        rows, complete = bounded(items, 256, "Bindings", self.limits)
        return rows, complete and len(self.limits) == before

    def frame(self):
        structured = self.controller.GetStructuredFile()
        actions = ({**self.action_row(a, structured), "depth": depth} for a, depth in self.actions())
        term = self.query.get("actionName", "").strip().casefold()
        offset = self.query.get("actionOffset", 0)
        if term:
            actions = (row for row in actions if term in row["name"].casefold())
        rows, complete = bounded(itertools.islice(actions, offset, None), 32, "Action page", self.limits)
        self.evidence.update(actions=rows, actionsComplete=complete and not term and offset == 0,
                             actionOffset=offset, actionNameFilter=term,
                             nextActionOffset=None if complete else offset + len(rows))
        total = 0
        expected = self.query.get("expectedEventId")
        expected_present = False
        present_flag = int(getattr(self.rd.ActionFlags, "Present", 0))
        final_present = None
        for action, _ in self.actions():
            total += 1
            expected_present |= expected == action.eventId
            if (int(action.flags) & present_flag and action.eventId > 0
                    and (final_present is None or action.eventId > final_present.eventId)):
                final_present = action
        self.evidence["actionCount"] = total
        if final_present is not None:
            if resource_text(final_present.copyDestination) is not None:
                self.evidence["finalPresent"] = self.present_evidence(final_present)
            else:
                self.limits.append("Final Present action did not identify a destination resource.")
        if expected is not None:
            self.evidence["expectedActionLookup"] = {"eventId": expected, "present": expected_present}
        resources, complete = bounded(map(resource_row, self.controller.GetResources()),
                                      32, "Resources", self.limits)
        self.evidence.update(resources=resources, resourcesComplete=complete)
        self.limits.append("Actions summarize RenderDoc actions, not every API call in the capture.")
        if "resourceId" in self.query:
            self.resource_usage(self.query["resourceId"])

    def present_evidence(self, present):
        event_id = int(present.eventId)
        destination = present.copyDestination  # Present actions carry the actual swapchain image here.
        resource_id = resource_text(destination)
        usages = self.controller.GetUsage(destination)
        self.check_fatal()

        def prior_usages():
            for usage in usages:
                eid = int(usage.eventId)
                if 0 < eid < event_id:
                    yield eid, enum_name(usage.usage)

        transfers = {eid for eid, kind in prior_usages() if kind in PRESENT_TRANSFER_USAGES}
        producers = {}
        if transfers:
            copy_flags = {name: int(getattr(self.rd.ActionFlags, name, 0))
                          for name in ("Copy", "Resolve")}
            for action, _ in self.actions():
                eid = int(action.eventId)
                if eid not in transfers or resource_text(action.copyDestination) != resource_id:
                    continue
                for name, bit in copy_flags.items():
                    if int(action.flags) & bit:
                        producers[eid, name] = resource_text(action.copySource)

        def write_usages():
            for eid, kind in prior_usages():
                if (kind in PRESENT_WRITE_USAGES or kind in ("CopyDst", "ResolveDst")
                        or (eid, kind) in producers):
                    yield eid, kind

        latest = heapq.nlargest(MAX_PRESENT_WRITES + 1, write_usages())
        complete = len(latest) <= MAX_PRESENT_WRITES
        if not complete:
            self.limits.append(f"Final Present writes truncated to {MAX_PRESENT_WRITES} latest rows.")
        writes = []
        for eid, kind in latest[:MAX_PRESENT_WRITES]:
            row = {"eventId": eid, "usage": kind}
            source = producers.get((eid, PRESENT_TRANSFER_USAGES.get(kind)))
            if source is not None and source != resource_id:
                row["sourceResourceId"] = source
            writes.append(row)
        result = {"eventId": event_id, "resourceId": resource_id,
                  "writes": writes, "writesComplete": complete}
        if not complete:
            # If the extra row has the same EID as the first, more rows for that event were cut.
            result["latestWriteComplete"] = latest[MAX_PRESENT_WRITES][0] < latest[0][0]
        return result

    def graphics_state(self):
        api = enum_name(self.props.pipelineType)
        getter = {"D3D11": "GetD3D11PipelineState", "D3D12": "GetD3D12PipelineState",
                  "Vulkan": "GetVulkanPipelineState", "OpenGL": "GetGLPipelineState"}.get(api, "")
        state = None
        try:
            state = getattr(self.controller, getter)()
            if api in ("D3D11", "D3D12"):
                depth = stencil = state.outputMerger.depthStencilState
                raster = state.rasterizer.state
            elif api == "Vulkan":
                depth = stencil = state.depthStencil
                raster = state.rasterizer
            else:
                depth, stencil = state.depthState, state.stencilState
                raster = state.rasterizer.state
            depth_fields = {"testEnabled": bool(depth.depthTestEnable if api == "Vulkan" else depth.depthEnable),
                            "writesEnabled": bool(depth.depthWriteEnable if api == "Vulkan" else depth.depthWrites),
                            "function": enum_name(depth.depthFunction)}
            raster_fields = {"cullMode": enum_name(raster.cullMode),
                             "fillMode": enum_name(raster.fillMode), "frontCCW": bool(raster.frontCCW)}
            for output, candidates in (("depthClip", ("depthClip", "depthClipEnable")),
                                       ("depthClamp", ("depthClamp", "depthClampEnable")),
                                       ("discard", ("rasterizerDiscardEnable",)),
                                       ("scissorEnabled", ("scissorEnable",))):
                for field in candidates:
                    if hasattr(raster, field):
                        raster_fields[output] = bool(getattr(raster, field))
                        break
            stencil_fields = {"testEnabled": bool(stencil.stencilTestEnable if api == "Vulkan"
                                                   else stencil.stencilEnable)}
            for side in ("frontFace", "backFace"):
                face = getattr(stencil, side)
                stencil_fields[side] = {field: enum_name(getattr(face, field)) for field in
                                        ("function", "failOperation", "depthFailOperation", "passOperation")}
                stencil_fields[side].update({field: int(getattr(face, field)) for field in
                                             ("reference", "compareMask", "writeMask")})
            result = {"depth": depth_fields, "stencil": stencil_fields, "raster": raster_fields}
        except (AttributeError, TypeError) as exc:
            self.limits.append(f"Depth/stencil/raster state unavailable for {api}: " + clipped(exc))
            result = {}
        try:
            if api == "Vulkan":
                pairs = state.viewportScissor.viewportScissors
                viewport, scissor = (pairs[0].vp, pairs[0].scissor) if pairs else (None, None)
            else:
                viewports, scissors = state.rasterizer.viewports, state.rasterizer.scissors
                viewport = viewports[0] if viewports else None
                scissor = scissors[0] if scissors else None
            if viewport is not None:
                result["viewport0"] = {key: scalar(getattr(viewport, key)) for key in
                                       ("x", "y", "width", "height", "minDepth", "maxDepth", "enabled")}
            if scissor is not None:
                result["scissor0"] = {key: getattr(scissor, key) for key in
                                      ("x", "y", "width", "height", "enabled")}
        except (AttributeError, TypeError) as exc:
            self.limits.append("Viewport/scissor state unavailable: " + clipped(exc))
        if api == "D3D11":
            try:
                blend = state.outputMerger.blendState
                independent = bool(blend.independentBlend)
                blends = blend.blends
                # Without independent blending, D3D11 applies slot 0 to every slot.
                targets = blends if independent or not blends else [blends[0]] * len(blends)
                result["blend"] = {
                    "alphaToCoverage": bool(blend.alphaToCoverage),
                    "independentBlend": independent,
                    "targets": [{"slot": slot, "blendEnabled": bool(target.enabled),
                                 "writeMask": int(target.writeMask),
                                 "logicOperationEnabled": bool(target.logicOperationEnabled)}
                                for slot, target in enumerate(targets)],
                }
            except (AttributeError, TypeError) as exc:
                self.limits.append("Blend state unavailable for D3D11: " + clipped(exc))
        return result

    def draw(self):
        action = self.event(self.query["eventId"])
        if action is None:
            return
        event = self.action_row(action, self.controller.GetStructuredFile())
        for key in ("numIndices", "numInstances", "baseVertex", "indexOffset", "vertexOffset",
                    "instanceOffset", "drawIndex"):
            event[key] = int(getattr(action, key))
        event["dispatchDimension"] = list(action.dispatchDimension)
        pipe = self.controller.GetPipelineState()
        bindings, complete = self.bindings(pipe)
        shaders = {}
        for stage in STAGES:
            stage_value = getattr(self.rd.ShaderStage, stage, None)
            if stage_value is not None:
                shader = resource_text(pipe.GetShader(stage_value))
                if shader is not None:
                    shaders[stage] = shader
        self.evidence.update(event=event, pipeline={"bindings": bindings, "bindingsComplete": complete,
                                                   "shaders": shaders})
        if "Drawcall" in event["flags"] or "MeshDispatch" in event["flags"]:
            self.evidence["pipeline"].update(self.graphics_state())
        if "MeshDispatch" in event["flags"]:
            stage = "MeshOut"
        elif "Drawcall" in event["flags"]:
            stage = "VSOut"
        else:
            self.limits.append("This action is not a draw or mesh dispatch; post-vertex mesh was not queried.")
            return
        stage_value = getattr(self.rd.MeshDataStage, stage, None)
        if stage_value is None:
            self.limits.append(f"RenderDoc does not expose {stage} for this replay module.")
            return
        mesh = self.controller.GetPostVSData(0, 0, stage_value)
        vertex_id = resource_text(mesh.vertexResourceId)
        status = clipped(mesh.status)
        if not vertex_id or status:
            self.limits.append(f"Post-stage mesh unavailable for {stage}, instance 0, view 0"
                               + (f": {status}" if status else "."))
            return
        self.evidence["mesh"] = {"stage": stage, "instance": 0, "view": 0, "vertexResourceId": vertex_id,
                                 "indexResourceId": resource_text(mesh.indexResourceId),
                                 "topology": enum_name(mesh.topology), "numIndices": int(mesh.numIndices),
                                 "vertexByteStride": int(mesh.vertexByteStride),
                                 "indexByteStride": int(mesh.indexByteStride)}
        self.limits.append("Mesh evidence describes replay output for instance 0 and view 0; no mesh bytes were read.")

    def resource(self):
        self.evidence["usages"] = []
        resource = self.query.get("resourceId")
        if "eventId" in self.query and self.event(self.query["eventId"]) is not None:
            bindings, complete = self.bindings(self.controller.GetPipelineState())
            self.evidence.update(bindings=bindings, bindingsComplete=complete,
                                 bindingEventId=self.query["eventId"])
            if "binding" in self.query:
                selector = binding_selector(self.query["binding"])
                matches = [index for index, row in enumerate(bindings)
                           if all(row.get(k) == v for k, v in selector.items())]
                self.evidence["bindingMatches"] = matches
                if not complete or len(matches) != 1:
                    self.limits.append("Binding selector did not uniquely identify a binding in complete evidence.")
                elif resource is None:
                    resource = bindings[matches[0]]["resourceId"]
        if resource is None:
            self.limits.append("No resource ID selected; usage history was not queried.")
            return
        self.resource_usage(resource)

    def resource_usage(self, resource):
        number = resource_number(resource)
        desc = next((res for res in self.controller.GetResources() if int(res.resourceId) == number), None)
        if desc is None:
            self.limits.append(f"ResourceId::{number} is not in RenderDoc capture resources.")
            return
        row = resource_row(desc)
        texture = self.find_texture(number)
        if texture is not None:
            row["texture"] = texture_row(texture)
        buffer = next((res for res in self.controller.GetBuffers() if int(res.resourceId) == number), None)
        if buffer is not None:
            row["buffer"] = {"length": int(buffer.length), "creationFlags": int(buffer.creationFlags)}
        usages = map(usage_row, self.controller.GetUsage(desc.resourceId))
        entries, complete = bounded(usages, 1024, "Resource usages", self.limits)
        self.evidence.update(resource=row, usages=entries, usagesComplete=complete)

    def find_texture(self, number):
        return next((tex for tex in self.controller.GetTextures() if int(tex.resourceId) == number), None)

    def pixel(self):
        self.evidence["history"] = []
        if not self.props.pixelHistory:
            self.limits.append("RenderDoc reports pixel history unsupported for this replay API/device.")
            return
        resource = self.query.get("resourceId")
        target_event = self.query.get("targetEventId", self.query.get("eventId"))
        if resource is None:
            if self.event(target_event) is None:
                return
            targets = [row for row in target_rows(self.controller.GetPipelineState()) if row["resourceId"]]
            if "binding" in self.query:
                selector = binding_selector(self.query["binding"])
                targets = [row for row in targets if all(row.get(k) == v for k, v in selector.items())]
            self.evidence.update(targetEventId=target_event, targetCandidates=targets[:32])
            target_views = {(row["resourceId"], row["firstMip"], row["firstSlice"]) for row in targets}
            if len(target_views) != 1:
                self.limits.append("Target event does not resolve to one render-target view; specify resourceId "
                                   "or an unambiguous color/depth binding.")
                return
            resource, inferred_mip, inferred_slice = target_views.pop()
        else:
            inferred_mip = inferred_slice = 0
        texture = self.find_texture(resource_number(resource))
        if texture is None:
            self.limits.append("The selected resource is not a RenderDoc texture.")
            return
        mip = self.query.get("mip", inferred_mip)
        layer = self.query.get("slice", inferred_slice)
        sample = self.query.get("sample", 0)
        x, y = self.query["x"], self.query["y"]
        if mip >= texture.mips:
            raise ReplayError("Selected mip does not exist in the texture.")
        slices = max(1, texture.depth >> mip) if texture.dimension == 3 else texture.arraysize
        if layer >= slices or sample >= texture.msSamp or x >= max(1, texture.width >> mip) or y >= max(1, texture.height >> mip):
            raise ReplayError("Selected pixel coordinate, slice, or sample is outside the texture subresource.")
        self.evidence.update(resourceId=resource_text(texture.resourceId), texture=texture_row(texture),
                             x=x, y=y, mip=mip, slice=layer, sample=sample)
        cutoff = self.query.get("eventId")
        usages = self.controller.GetUsage(texture.resourceId)
        # PixelHistory considers resource usages at or before the controller's current event.
        # Select a recorded usage event instead of relying on RenderDoc's default event number.
        final_usage = max((usage.eventId for usage in usages if cutoff is None or usage.eventId <= cutoff),
                          default=0)
        if cutoff is not None:
            self.evidence["throughEventId"] = cutoff
        if final_usage:
            self.set_frame_event(final_usage)
            sub = self.rd.Subresource(mip, layer, sample)
            history = self.timings.call("readback", self.controller.PixelHistory,
                                        texture.resourceId, x, y, sub, self.rd.CompType.Typeless)
        else:
            history = []
        comp = enum_name(texture.format.compType)
        texture_flags = int(getattr(texture, "creationFlags", 0))
        depth_flag = int(getattr(getattr(self.rd, "TextureCategory", None), "DepthTarget", 0))
        fmt_type = enum_name(getattr(texture.format, "type", None))
        depth = comp == "Depth" or bool(texture_flags & depth_flag) or fmt_type in ("D16S8", "D24S8", "D32S8", "S8")
        color_type = {"UInt": "uintValue", "SInt": "intValue"}.get(comp, "floatValue")
        if comp == "Typeless" and not depth:
            color_type = None
            self.limits.append("Color values are unavailable: the capture texture has a typeless format "
                               "and no typed interpretation is selected.")
        components = min(4, max(0, int(texture.format.compCount)))
        self.evidence["valueKind"] = "depth" if depth else "color"
        if depth:
            self.limits.append("Depth history arrays contain one depth component; stencil values are not emitted.")
        rows = (pixel_row(mod, color_type, components, depth) for mod in history
                if cutoff is None or mod.eventId <= cutoff)
        if final_usage:
            entries, complete = self.timings.call("decode", bounded, rows, 1024, "Pixel history", self.limits)
        else:
            entries, complete = bounded(rows, 1024, "Pixel history", self.limits)
        self.evidence.update(history=entries, historyComplete=complete)
        if not entries:
            self.limits.append("RenderDoc did not report pixel modifications for this selection; "
                               "an empty history does not prove that no writes occurred.")


def collect(query, report, renderdoc=None):
    validate(query)
    timings = ReplayTimings(report)
    with contextlib.ExitStack() as stack:
        rd = renderdoc
        if rd is None:
            with timings.phase("replayInit"):
                rd = load_module(stack)
                rd.InitialiseReplay(rd.GlobalEnvironment(), [])
                stack.callback(rd.ShutdownReplay)
        # Version metadata is best effort; unsupported RenderDoc builds still replay.
        versions = {"python": ".".join(map(str, sys.version_info[:3]))}
        getter = getattr(rd, "GetVersionString", None)
        if getter:
            try:
                version = getter()
                if isinstance(version, str) and re.fullmatch(r"[0-9][A-Za-z0-9.+_-]{0,63}", version):
                    versions["renderdoc"] = version
            except Exception:
                pass
        report["timingVersions"] = versions
        opts = rd.ReplayOptions()
        if "vendor" in query:
            opts.forceGPUVendor = getattr(rd.GPUVendor, VENDORS[query["vendor"].upper()])
        if query.get("replayTarget") == "remote":
            if __package__:
                from .remote import open_remote, RemoteReplayError
            else:
                from remote import open_remote, RemoteReplayError
            if query["mode"] == "trace":
                raise ReplayError("Shader tracing currently requires local replay on the target hardware.")
            try:
                with timings.phase("open"):
                    ctrl = stack.enter_context(open_remote(rd, os.environ.get("DSH_RDC_REMOTE_HOST"),
                                                           os.environ.get("DSH_RDC_REMOTE_CAPTURE"), opts))
            except RemoteReplayError:
                raise ReplayError("Configured RenderDoc remote replay failed; check host, file and compatible versions.") from None
            report["replayTarget"] = "remote"
            report["limitations"].append("Remote replay uses an operator-provisioned capture; no file was uploaded.")
        else:
            with timings.phase("open"):
                cap = rd.OpenCaptureFile()
                stack.callback(cap.Shutdown)
                status = cap.OpenFile(query["capture"], "rdc", None)
                if not status_ok(rd, status):
                    raise ReplayError("RenderDoc could not open the capture: " + clipped(status, 300))
                if cap.LocalReplaySupport() == rd.ReplaySupport.Unsupported:
                    raise ReplayError("RenderDoc does not support local replay of this capture.")
                status, ctrl = cap.OpenCapture(opts, None)
                if not status_ok(rd, status) or ctrl is None:
                    raise ReplayError("RenderDoc could not start local replay: " + clipped(status, 300))
                stack.callback(ctrl.Shutdown)
            report["replayTarget"] = "local"
        replay = CaptureReplay(rd, ctrl, query, report)
        if query.get("replayTarget") == "remote" and "vendor" in query:
            adapter = report["adapter"]
            if adapter.get("vendor") != query["vendor"].upper() or adapter.get("degraded"):
                raise ReplayError("Remote replay did not verify the requested GPU vendor without degradation.")
        replay.check_fatal()
        if query["mode"] == "scan":
            if __package__:
                from .scan import scan
            else:
                from scan import scan
            scan(replay)
        elif query["mode"] == "trace":
            if __package__:
                from .trace import trace
            else:
                from trace import trace
            trace(replay)
        else:
            getattr(replay, query["mode"])()
        replay.check_fatal()


def read_request(stream):
    raw = stream.readline(32769)
    if len(raw) > 32768:
        raise ReplayError("Replay request exceeds 32 KiB.")
    return json.loads(raw.decode("utf-8-sig"))


def execute_request(stream, renderdoc=None):
    report = {"schemaVersion": 1, "mode": None, "capture": None, "limitations": [], "evidence": {}}
    code = 0
    try:
        query = read_request(stream)
        if isinstance(query, dict):
            for key in ("mode", "capture"):
                if isinstance(query.get(key), str) and len(query[key]) <= 4096:
                    report[key] = query[key]
        with contextlib.redirect_stdout(sys.stderr):
            if renderdoc is None:
                collect(query, report)
            else:
                collect(query, report, renderdoc)
    except Exception as exc:
        report["error"] = {"message": clipped(exc, 500)}
        code = 1
    def encode():
        return json.dumps(report, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode(
            "utf-8", errors="backslashreplace") + b"\n"

    line = encode()
    if len(line) > 1024 * 1024:
        report["evidence"] = {}
        report["error"] = {"message": "Replay evidence exceeded the worker output limit."}
        line, code = encode(), 1
    return line, code


def main():
    line, code = execute_request(sys.stdin.buffer)
    sys.stdout.buffer.write(line)
    sys.stdout.buffer.flush()
    return code


if __name__ == "__main__":
    sys.exit(main())
