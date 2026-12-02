"""Bounded diagnostics over raw RenderDoc post-event texture snapshots."""

from collections import Counter, defaultdict
from itertools import islice
import math
import struct


DEFAULT_EVENTS = 32
DEFAULT_TARGETS = 32
MAX_EVENTS = 128
MAX_TARGETS = 128
MAX_TEXTURES = 1024
MAX_USAGE_ROWS = 100_000
MAX_EVENT_LOOKUP_ROWS = 100_000
MAX_READBACK_BYTES = 64 * 1024 * 1024
MAX_CANDIDATES = 32

WRITE_USAGES = {"Clear", "ColorTarget", "DepthStencilTarget", "GenMips", "Resolve",
                "ResolveDst", "Copy", "CopyDst", "CPUWrite"} | {
                    f"{stage}_RWResource" for stage in
                    ("VS", "HS", "DS", "GS", "PS", "CS", "TS", "MS", "All")}


def validate_scan(query):
    """Validate the scan-specific limits; normal worker validation handles the selectors."""
    for name, maximum in (("maxEvents", MAX_EVENTS), ("maxTargets", MAX_TARGETS)):
        if name in query and (type(query[name]) is not int or not 1 <= query[name] <= maximum):
            raise ValueError(f"{name} must be an integer in 1..{maximum}.")


def _name(value):
    return getattr(value, "name", None) or str(value).rsplit(".", 1)[-1]


def _event_lookup(controller, requested):
    """Check action and API event IDs; do not let replay select an unrelated event."""
    stack = [iter(controller.GetRootActions())]
    seen = 0
    while stack:
        action = next(stack[-1], None)
        if action is None:
            stack.pop()
            continue
        seen += 1
        if seen > MAX_EVENT_LOOKUP_ROWS:
            return None
        if int(action.eventId) == requested:
            return True
        for event in getattr(action, "events", ()):
            seen += 1
            if seen > MAX_EVENT_LOOKUP_ROWS:
                return None
            if int(event.eventId) == requested:
                return True
        stack.append(iter(action.children))
    return False


def _discover(replay, resource, event, issues):
    # Bound Python enumeration and retained metadata. Native lists are supplied whole.
    textures = replay.controller.GetTextures()
    replay.check_fatal()
    if resource is None:
        if len(textures) > MAX_TEXTURES:
            issues.add("maxTextures")
        textures = list(islice(textures, MAX_TEXTURES))
    else:
        number = int(resource.split("::")[-1])
        texture = next((t for t in textures if int(t.resourceId) == number), None)
        if texture is None:
            issues.add("resourceNotTexture")
            return {}
        textures = [texture]
    if resource is not None and event is not None:
        found = _event_lookup(replay.controller, event)
        replay.check_fatal()
        if not found:
            issues.add("maxEventLookupRows" if found is None else "eventNotFound")
            return {}
        return {event: [(textures[0], [])]}

    by_event = defaultdict(list)
    remaining = MAX_USAGE_ROWS
    for texture in textures:
        usages = replay.controller.GetUsage(texture.resourceId)
        replay.check_fatal()
        matches = defaultdict(set)
        for usage in islice(usages, remaining):
            eid, kind = int(usage.eventId), _name(usage.usage)
            if eid > 0 and (event is None or eid == event) and kind in WRITE_USAGES:
                matches[eid].add(kind)
        for eid, kinds in matches.items():
            by_event[eid].append((texture, sorted(kinds)))
        if len(usages) > remaining:
            issues.add("maxUsageRows")
            break
        remaining -= len(usages)
    return by_event


def _subresources(texture):
    fmt = texture.format
    count, size = int(fmt.compCount), int(fmt.compByteWidth)
    if (_name(fmt.type) != "Regular" or _name(fmt.compType) != "Float" or
            size not in (2, 4) or not 1 <= count <= 4):
        yield None, None, None, None, None, "unsupportedFormat"
        return
    if int(texture.dimension) not in (1, 2) or int(texture.msSamp) != 1:
        yield None, None, None, None, None, "unsupportedTextureLayout"
        return
    width, height, mips, layers = (int(getattr(texture, key)) for key in
                                    ("width", "height", "mips", "arraysize"))
    if min(width, height, mips, layers) < 1:
        yield None, None, None, None, None, "invalidTextureLayout"
        return
    channels = ("BGRA" if getattr(fmt, "BGRAOrder", lambda: False)() else "RGBA")[:count]
    decoder = struct.Struct("<" + ("e" if size == 2 else "f") * count)
    for mip in range(mips):
        w, h = max(1, width >> mip), max(1, height >> mip)
        for layer in range(layers):
            yield mip, layer, w, h, (channels, decoder), None


def _measure(data, decoder, channels, row, evidence, black_examples):
    counts = {"NaN": 0, "Infinity": 0, "-Infinity": 0}
    black = True
    width = row["width"]
    identity = {key: row[key] for key in ("eventId", "resourceId", "mip", "slice", "sample")}
    candidates = evidence["candidates"]
    for pixel, values in enumerate(decoder.iter_unpack(data)):
        for channel, value in zip(channels, values):
            if value != 0.0 and channel != "A":
                black = False
            if math.isfinite(value):
                continue
            kind = "NaN" if math.isnan(value) else "Infinity" if value > 0 else "-Infinity"
            counts[kind] += 1
            if len(candidates) < MAX_CANDIDATES:
                candidates.append(dict(identity, kind=kind, x=pixel % width, y=pixel // width,
                                       channel=channel))
    row.update(nonFinite=counts, allColorChannelsZero=black)
    if black:
        evidence["blackTargets"] += 1
        if len(black_examples) < MAX_CANDIDATES:
            black_examples.append(dict(identity, kind="Black", x=0, y=0, channel=None))
    return sum(counts.values()) + int(black)


def scan(replay):
    """Write and return evidence.scan; aggregate limitations live in replay.limits.

    coverage describes the requested discovery scope, not all GPU writes. targets
    list complete measurements or skips at (eventId, resourceId, mip, slice, sample).
    candidates are bounded examples (non-finite first) in raw readback row order;
    counts are not capped.
    Black means exact zero in every available non-alpha channel of a measured
    subresource, not evidence of a black display or of root cause.
    """
    query = replay.query
    validate_scan(query)
    event, resource = query.get("eventId"), query.get("resourceId")
    max_events = query.get("maxEvents", DEFAULT_EVENTS)
    max_targets = query.get("maxTargets", DEFAULT_TARGETS)
    coverage = {"scope": "explicitSnapshot" if event is not None and resource is not None
                else "recordedTextureWrites", "eventId": event, "resourceId": resource,
                "maxEvents": max_events, "maxTargets": max_targets,
                "maxReadbackBytes": MAX_READBACK_BYTES, "complete": False, "reasons": []}
    evidence = {"coverage": coverage, "eventCount": 0, "eventsScanned": 0, "targetsScanned": 0,
                "eventsReplayed": 0, "targets": [], "candidates": [], "candidateCount": 0,
                "candidatesComplete": True, "skippedTargets": {}, "blackTargets": 0, "texelsScanned": 0}
    replay.evidence["scan"] = evidence
    issues = set()
    events = _discover(replay, resource, event, issues)
    event_ids = sorted(events)
    evidence["eventCount"] = len(event_ids)
    if not event_ids:
        issues.add("noTargets")
    if len(event_ids) > max_events:
        issues.add("maxEvents")
    skips = Counter()
    black_examples = []
    budget = MAX_READBACK_BYTES
    for eid in event_ids[:max_events]:
        selected = measured = False
        for texture, kinds in sorted(events[eid], key=lambda pair: int(pair[0].resourceId)):
            for mip, layer, width, height, layout, reason in _subresources(texture):
                if len(evidence["targets"]) == max_targets:
                    issues.add("maxTargets")
                    break
                row = {"eventId": eid, "resourceId": f"ResourceId::{int(texture.resourceId)}",
                       "mip": mip, "slice": layer, "sample": 0 if mip is not None else None,
                       "width": width, "height": height, "format": str(texture.format.Name())[:120],
                       "usages": kinds}
                evidence["targets"].append(row)
                if not reason:
                    channels, decoder = layout
                    expected = width * height * decoder.size
                    if expected > budget:
                        reason = "maxReadbackBytes"
                    else:
                        if not selected:
                            replay.set_frame_event(eid)
                            selected = True
                            evidence["eventsReplayed"] += 1
                        budget -= expected
                        sub = replay.rd.Subresource(mip, layer, 0)
                        data = replay.timings.call("readback", replay.controller.GetTextureData, texture.resourceId, sub)
                        replay.check_fatal()
                        if not isinstance(data, (bytes, bytearray)) or len(data) != expected:
                            reason = "unexpectedReadback"
                if reason:
                    row.update(status="skipped", reason=reason)
                    skips[reason] += 1
                    continue
                row["status"] = "scanned"
                evidence["candidateCount"] += replay.timings.call(
                    "decode", _measure, data, decoder, channels, row, evidence, black_examples)
                if not measured:
                    measured = True
                    evidence["eventsScanned"] += 1
                evidence["targetsScanned"] += 1
                evidence["texelsScanned"] += width * height
            if "maxTargets" in issues:
                break
        if "maxTargets" in issues:
            break
    issues.update(skips)
    coverage.update(complete=not issues, reasons=sorted(issues))
    candidates = evidence["candidates"]
    candidates.extend(black_examples[:MAX_CANDIDATES - len(candidates)])
    evidence["candidatesComplete"] = evidence["candidateCount"] == len(candidates)
    evidence["skippedTargets"] = dict(skips)
    if issues:
        replay.limits.append("Texture scan coverage is incomplete: " + ", ".join(sorted(issues)) + ".")
    if not evidence["candidatesComplete"]:
        replay.limits.append(f"Texture scan candidate examples are capped at {MAX_CANDIDATES}; counts cover measured data.")
    replay.limits.append("Texture scan measures post-event raw readback, not the written region, first writer, "
                         "or final displayed image; coordinates use readback row order.")
    return evidence
