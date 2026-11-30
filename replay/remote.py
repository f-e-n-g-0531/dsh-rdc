"""Replay a pre-existing capture on an operator-approved RenderDoc server."""

from contextlib import ExitStack, contextmanager
from pathlib import PureWindowsPath
import re


_HOST_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_PORT = re.compile(r"[0-9]{1,5}")
_DRIVE_ROOT = re.compile(r"[A-Za-z]:[/\\]")
_INVALID_WINDOWS_CHARS = frozenset('<>:"|?*')
_RESERVED_WINDOWS_NAME = re.compile(r"CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³]")
_STATUS_NAME = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,79}")


class RemoteReplayError(Exception):
    """Remote replay configuration or lifecycle failure."""


def validate_remote(endpoint, capture):
    """Validate operator-supplied values without resolving a hostname or probing a file."""
    if not isinstance(endpoint, str) or len(endpoint) > 260:
        raise RemoteReplayError("Expected an operator-configured RenderDoc host[:port].")
    host, colon, port = endpoint.partition(":")
    if (len(host) > 253 or not all(_HOST_LABEL.fullmatch(label) for label in host.split("."))
            or (colon and (not _PORT.fullmatch(port) or not 1 <= int(port) <= 65535))):
        raise RemoteReplayError("Expected an operator-configured RenderDoc host[:port].")

    if (not isinstance(capture, str) or len(capture) > 4096 or not _DRIVE_ROOT.match(capture)
            or any(not char.isprintable() or char in _INVALID_WINDOWS_CHARS for char in capture[3:])):
        raise RemoteReplayError("Expected an operator-configured absolute Windows drive path to a remote .rdc file.")
    parts = re.split(r"[/\\]", capture[3:])
    if (any(not part or part.endswith((".", " "))
            or _RESERVED_WINDOWS_NAME.fullmatch(part.partition(".")[0].rstrip(" ").upper()) for part in parts)
            or PureWindowsPath(parts[-1]).suffix.lower() != ".rdc"):
        raise RemoteReplayError("Expected an operator-configured absolute Windows drive path to a remote .rdc file.")


def _call(message, method, *args):
    try:
        return method(*args)
    except Exception as exc:
        raise RemoteReplayError(message) from exc


def _require_result(status, succeeded, handle, message):
    code = getattr(status, "code", status)
    if code != succeeded:
        # The server can provide freeform result details; do not relay those to the caller.
        name = getattr(code, "name", None)
        if isinstance(name, str) and _STATUS_NAME.fullmatch(name):
            message += f" ({name})"
        raise RemoteReplayError(message + ".")
    if handle is None:
        raise RemoteReplayError(message + " (missing handle).")


@contextmanager
def open_remote(rd, endpoint, capture, opts):
    """Yield a controller from an already-running trusted RenderDoc server.

    The caller owns global replay initialization and operator authorization. Only
    use an isolated trusted server: RenderDoc TCP does not authenticate peers.
    The capture must already exist on that server. No transfer, enumeration,
    launch, or server shutdown is performed.
    """
    validate_remote(endpoint, capture)
    try:
        connect = rd.CreateRemoteServerConnection
        proxy = rd.RemoteServer.NoPreference
        succeeded = rd.ResultCode.Succeeded
    except AttributeError as exc:
        raise RemoteReplayError("This RenderDoc Python module lacks the remote replay API.") from exc
    with ExitStack() as stack:
        status, server = _call("Could not connect to the RenderDoc remote server.", connect, endpoint)
        if server is not None:
            stack.callback(_call, "Could not disconnect from the RenderDoc remote server.", server.ShutdownConnection)
        _require_result(status, succeeded, server, "Could not connect to the RenderDoc remote server")
        status, controller = _call("Could not open the remote capture in RenderDoc.", server.OpenCapture,
                                   proxy, capture, opts, None)
        if controller is not None:
            # RemoteServer owns the proxy lifecycle, not ReplayController.Shutdown.
            stack.callback(_call, "Could not close the remote capture in RenderDoc.", server.CloseCapture, controller)
        _require_result(status, succeeded, controller, "Could not open the remote capture in RenderDoc")
        yield controller
