import json
import os

import renderdoc as rd


def select_action(controller, event_id):
    stack = [iter(controller.GetRootActions())]
    present = None
    while stack:
        action = next(stack[-1], None)
        if action is None:
            stack.pop()
            continue
        if action.eventId == event_id:
            return action
        if event_id is None and action.eventId > 0 and action.flags & rd.ActionFlags.Present:
            if present is None or action.eventId > present.eventId:
                present = action
        if action.children:
            stack.append(iter(action.children))
    return present


def select_texture(controller, action, resource_id):
    if resource_id is None:
        if action.flags & rd.ActionFlags.Present:
            resource_id = str(action.copyDestination)
        elif action.flags & rd.ActionFlags.Drawcall:
            targets = {str(binding.resource) for binding in controller.GetPipelineState().GetOutputTargets()
                       if binding.resource != rd.ResourceId.Null()}
            if len(targets) != 1:
                return None
            resource_id = next(iter(targets))
        else:
            return None
    return next((t for t in controller.GetTextures() if str(t.resourceId) == resource_id), None)


SHADER_STAGES = ("Vertex", "Hull", "Domain", "Geometry", "Pixel", "Compute", "Task", "Mesh",
                 "RayGen", "Intersection", "AnyHit", "ClosestHit", "Miss", "Callable")


def select_input_texture(controller, action, binding):
    # Do not use inherited pipeline bindings for markers, copies, or presents.
    stage_name = binding["stage"]
    graphics = rd.ActionFlags.Drawcall | getattr(rd.ActionFlags, "MeshDispatch", 0)
    if stage_name == "Compute":
        stage_action = rd.ActionFlags.Dispatch
    elif stage_name in SHADER_STAGES[8:]:
        stage_action = getattr(rd.ActionFlags, "RayDispatch", 0)
    elif stage_name in SHADER_STAGES[:8]:
        stage_action = graphics
    else:
        return None
    if not action.flags & stage_action:
        return None
    pipe = controller.GetPipelineState()
    stage = getattr(rd.ShaderStage, stage_name, None)
    resource_id = binding["resourceId"]
    try:
        if stage is None or not any(
                str(row.descriptor.resource) == resource_id
                and row.descriptor.firstMip == binding["mip"]
                and row.descriptor.firstSlice == binding["slice"]
                for row in pipe.GetReadOnlyResources(stage, False)):
            return None
        # Reject the entire resource when it also has a writable role. This is
        # deliberately conservative about disjoint views and API-specific aspects.
        targets = [*pipe.GetOutputTargets(), pipe.GetDepthTarget()]
        depth_resolve = getattr(pipe, "GetDepthResolveTarget", None)
        if depth_resolve is not None:
            targets.append(depth_resolve())
        if any(str(desc.resource) == resource_id for desc in targets):
            return None
        for name in SHADER_STAGES:
            writable_stage = getattr(rd.ShaderStage, name, None)
            if writable_stage is not None and any(
                    str(row.descriptor.resource) == resource_id
                    for row in pipe.GetReadWriteResources(writable_stage, False)):
                return None
    except (AttributeError, TypeError):
        # Older binding APIs without descriptor evidence cannot verify this preview.
        return None
    return next((t for t in controller.GetTextures() if str(t.resourceId) == resource_id), None)


def shader_at_action(controller, action):
    if not action.flags & rd.ActionFlags.Drawcall:
        return None
    try:
        shader = controller.GetPipelineState().GetShader(rd.ShaderStage.Pixel)
        if shader == rd.ResourceId.Null():
            return None
        resource = next((r for r in controller.GetResources() if r.resourceId == shader), None)
        name = resource.name[:160] if resource is not None else ""
        return {"resourceId": str(shader), "name": name}
    except Exception:
        # Optional local display metadata must not suppress a verified texture export.
        return None


def blend_at_action(controller, action, texture):
    if not action.flags & rd.ActionFlags.Drawcall:
        return None
    try:
        state = controller.GetD3D11PipelineState()
        if state is None:
            return None
        slots = [i for i, binding in enumerate(controller.GetPipelineState().GetOutputTargets())
                 if binding.resource == texture.resourceId and binding.firstMip == 0 and binding.firstSlice == 0]
        if len(slots) != 1:
            return None
        blend = state.outputMerger.blendState
        blend_slot = slots[0] if blend.independentBlend else 0
        return bool(blend.blends[blend_slot].enabled)
    except Exception:
        return None


def export(controller, request, png_path):
    binding = request.get("inputBinding")
    if binding is not None and (request["eventId"] is None or request["resourceId"] is not None):
        return None
    action = select_action(controller, request["eventId"])
    if action is None:
        return None
    controller.SetFrameEvent(action.eventId, True)
    mip = 0
    if binding is None:
        texture = select_texture(controller, action, request["resourceId"])
    else:
        mip = binding["mip"]
        if type(mip) is not int or not 0 <= mip <= 31 or type(binding["slice"]) is not int or binding["slice"] != 0:
            return None
        texture = select_input_texture(controller, action, binding)
        if texture is None or mip >= texture.mips or texture.msSamp != 1:
            return None
    # Do not silently choose a layer from an array, cube, or volume.
    if (texture is None or texture.dimension != 2 or texture.depth != 1 or texture.arraysize != 1
            or texture.width < 1 or texture.height < 1):
        return None
    width, height = max(1, texture.width >> mip), max(1, texture.height >> mip)
    if width > 4096 or height > 4096 or width * height > 8_388_608:
        return None
    save = rd.TextureSave()
    save.resourceId = texture.resourceId
    save.destType = rd.FileType.PNG
    save.mip = mip
    if binding is not None:
        save.slice.sliceIndex = 0
        save.sample.sampleIndex = 0
    if controller.SaveTexture(save, png_path).code != rd.ResultCode.Succeeded:
        return None
    if os.path.getsize(png_path) > request["maxBytes"]:
        return None
    props = controller.GetAPIProperties()
    metadata = {"eventId": action.eventId, "resourceId": str(texture.resourceId),
                "adapter": {"vendor": props.vendor.name, "api": props.pipelineType.name}}
    if binding is not None:
        # This is a storage subresource preview, not evidence of a sampled texel,
        # sampler state, or shader value. Keep verification identity private to the bridge.
        metadata["inputBinding"] = {"stage": binding["stage"], "resourceId": str(texture.resourceId),
                                    "mip": mip, "slice": save.slice.sliceIndex}
    shader = shader_at_action(controller, action)
    if shader is not None:
        metadata["pixelShader"] = shader
    if binding is None and props.pipelineType == rd.GraphicsAPI.D3D11:
        blend = blend_at_action(controller, action, texture)
        if blend is not None:
            metadata["blendEnabled"] = blend
    return metadata


def replay(request, png_path):
    capture = rd.OpenCaptureFile()
    try:
        if capture.OpenFile(request["capture"], "rdc", None).code != rd.ResultCode.Succeeded:
            return {"error": "OPEN_CAPTURE"}
        result, controller = capture.OpenCapture(rd.ReplayOptions(), None)
        if result.code != rd.ResultCode.Succeeded or controller is None:
            return {"error": "OPEN_REPLAY"}
        try:
            return {"visual": export(controller, request, png_path)}
        finally:
            controller.Shutdown()
    finally:
        capture.Shutdown()


def inspect_callstacks(request):
    capture = rd.OpenCaptureFile()
    try:
        if capture.OpenFile(request["capture"], "rdc", None).code != rd.ResultCode.Succeeded:
            return {"callstacks": "unknown"}
        # Only inspect capture metadata; do not replay or initialize symbol resolution.
        return {"callstacks": "present" if capture.HasCallstacks() else "absent"}
    finally:
        capture.Shutdown()


def main():
    directory = os.environ["DSH_RDC_VISUAL_DIR"]
    try:
        with open(os.path.join(directory, "request.json"), encoding="utf-8") as stream:
            request = json.load(stream)
        if request.get("operation") == "inspectCallstacks":
            result = inspect_callstacks(request)
        else:
            result = replay(request, os.path.join(directory, "visual.png"))
    except Exception:
        result = {"error": "EXPORT"}
    with open(os.path.join(directory, "result.json"), "x", encoding="utf-8") as stream:
        json.dump(result, stream, ensure_ascii=True)


main()
# --python recognizes SystemExit and skips bringing up the main capture UI.
raise SystemExit
