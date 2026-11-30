import unittest
from enum import IntEnum
from types import SimpleNamespace as S
from unittest.mock import Mock, call

from replay.remote import RemoteReplayError, open_remote, validate_remote


class ResultCode(IntEnum):
    Succeeded = 0
    NetworkRemoteBusy = 1
    FileNotFound = 2


class RemoteReplayTests(unittest.TestCase):
    def setUp(self):
        self.endpoint = "replay.example.test:39920"
        self.capture = r"D:\Captured Frames\已批准.RDC"
        self.opts = object()
        self.ctrl = object()  # Deliberately has no Shutdown method.
        self.calls = Mock()
        self.server = S(OpenCapture=self.calls.open, CloseCapture=self.calls.close,
                        ShutdownConnection=self.calls.disconnect)
        self.rd = S(CreateRemoteServerConnection=self.calls.connect, ResultCode=ResultCode,
                    RemoteServer=S(NoPreference=0xffffffff))
        self.calls.connect.return_value = S(code=ResultCode.Succeeded), self.server
        self.calls.open.return_value = S(code=ResultCode.Succeeded), self.ctrl

    def open(self):
        return open_remote(self.rd, self.endpoint, self.capture, self.opts)

    def test_open_passes_exact_values_and_uses_server_owned_cleanup(self):
        with self.open() as controller:
            self.assertIs(controller, self.ctrl)
            self.calls.use(controller)
        self.assertEqual(self.calls.mock_calls, [call.connect(self.endpoint),
                         call.open(0xffffffff, self.capture, self.opts, None),
                         call.use(self.ctrl), call.close(self.ctrl), call.disconnect()])

    def test_connection_failure_does_not_attempt_capture_open(self):
        status = S(code=ResultCode.NetworkRemoteBusy, Message=Mock(return_value=self.endpoint))
        self.calls.connect.return_value = status, None
        with self.assertRaisesRegex(RemoteReplayError, "NetworkRemoteBusy") as caught:
            with self.open():
                self.fail("failed connection must not yield a controller")
        self.assertNotIn(self.endpoint, str(caught.exception))
        status.Message.assert_not_called()
        self.assertEqual(self.calls.mock_calls, [call.connect(self.endpoint)])

    def test_failed_open_disconnects_without_closing_missing_controller(self):
        self.calls.open.return_value = S(code=ResultCode.FileNotFound), None
        with self.assertRaisesRegex(RemoteReplayError, "FileNotFound"):
            with self.open():
                self.fail("failed open must not yield a controller")
        self.assertEqual(self.calls.mock_calls, [call.connect(self.endpoint),
                         call.open(0xffffffff, self.capture, self.opts, None), call.disconnect()])

    def test_success_without_controller_is_rejected_and_disconnects(self):
        self.calls.open.return_value = S(code=ResultCode.Succeeded), None
        with self.assertRaisesRegex(RemoteReplayError, "missing handle"):
            with self.open():
                self.fail("missing controller must not be yielded")
        self.calls.close.assert_not_called()
        self.calls.disconnect.assert_called_once_with()

    def test_open_exception_disconnects_and_public_error_omits_path(self):
        self.calls.open.side_effect = RuntimeError(self.capture)
        with self.assertRaisesRegex(RemoteReplayError, "Could not open the remote capture") as caught:
            with self.open():
                self.fail("failed open must not yield a controller")
        self.assertNotIn(self.capture, str(caught.exception))
        self.calls.close.assert_not_called()
        self.calls.disconnect.assert_called_once_with()

    def test_replay_exception_still_closes_and_disconnects(self):
        with self.assertRaisesRegex(RuntimeError, "replay failed"):
            with self.open():
                raise RuntimeError("replay failed")
        self.assertEqual(self.calls.mock_calls[-2:], [call.close(self.ctrl), call.disconnect()])

    def test_close_exception_still_disconnects(self):
        self.calls.close.side_effect = RuntimeError("close failed")
        with self.assertRaisesRegex(RemoteReplayError, "Could not close"):
            with self.open():
                pass
        self.assertEqual(self.calls.mock_calls[-2:], [call.close(self.ctrl), call.disconnect()])

    def test_missing_module_api_is_rejected_before_connect(self):
        del self.rd.RemoteServer
        with self.assertRaisesRegex(RemoteReplayError, "lacks the remote replay API"):
            with self.open():
                self.fail("missing API must not yield a controller")
        self.calls.connect.assert_not_called()

    def test_invalid_endpoints_are_rejected_before_connection(self):
        for endpoint in (None, "", "localhost ", "ipc://localhost:99", "host:0", "host:65536",
                         "host:1m", "host:", "[::1]:39920", "user:secret@host", "host/share",
                         "host\n", "host\x00", "host..lan", "-host", "host-", "h" * 64):
            with self.subTest(endpoint=endpoint):
                self.endpoint = endpoint
                with self.assertRaisesRegex(RemoteReplayError, r"host\[:port\]"):
                    with self.open():
                        self.fail("invalid config must not yield a controller")
        self.calls.connect.assert_not_called()

    def test_invalid_captures_are_rejected_before_connection(self):
        for capture in (None, "capture.rdc", "C:capture.rdc", r"\captures\a.rdc", "/captures/a.rdc",
                        r"\\host\share\a.rdc", r"\\.\C:\a.rdc", r"\\?\C:\a.rdc", "C:/a.rdc/",
                        "C:/a.rdc:other", "C:/a/*.rdc", "C:/a/../b.rdc", "C:/a/./b.rdc",
                        "C:/NUL.rdc", "C:/COM¹/a.rdc", "C:/a /f.rdc", "C:/a//b.rdc",
                        "C:/abc.txt", "C:/a\x00.rdc", "C:/a\r.rdc"):
            with self.subTest(capture=capture):
                self.capture = capture
                with self.assertRaisesRegex(RemoteReplayError, "absolute Windows drive path"):
                    with self.open():
                        self.fail("invalid config must not yield a controller")
        self.calls.connect.assert_not_called()

    def test_valid_syntax_does_not_touch_network_or_filesystem(self):
        validate_remote("localhost", "C:/unlikely nonexistent directory/approved.rdc")
        validate_remote("192.0.2.1:65535", self.capture)
        self.assertEqual(self.calls.mock_calls, [])
