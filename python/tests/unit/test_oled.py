"""OLED tests use an in-memory screen and a real local WebSocket server."""

import asyncio
import builtins
import json
import subprocess
from unittest.mock import Mock

import pytest
import websockets

from sketchatone import oled
from sketchatone.cli import oled as cli


def config_message(name="default.json", notes=None, offset=0):
    if notes is None:
        notes = [
            {"notation": "C", "octave": 4},
            {"notation": "E", "octave": 4},
            {"notation": "G", "octave": 4},
        ]
    return {"type": "config", "data": {
        "currentConfigName": name, "notes": notes, "pitchOffset": offset,
    }}


@pytest.mark.parametrize("notes,expected", [
    ([], "Chord: --"),
    ([("C", 4), ("E", 4), ("G", 4), ("C", 5)], "Chord: C"),
    ([("A", 3), ("C", 4), ("E", 4)], "Chord: Am"),
    ([("E", 3), ("G", 3), ("C", 4)], "Chord: C/E"),
    ([("Bb", 3), ("D", 4), ("F", 4), ("A", 4)], "Chord: Bbmaj7"),
    ([("C", 4), ("E", 4), ("G", 4), ("Bb", 4), ("D", 5)], "Chord: C9"),
    ([("C", 4), ("C#", 4), ("E", 4)], "Notes: C C# E"),
    ([("G", 4)], "Notes: G"),
])
def test_describe_notes(notes, expected):
    assert oled.describe_notes(notes) == expected


def test_status_updates_chord_and_tablet_without_preset_row():
    state = oled.OLEDState(backend_connected=True, ip="IP: 192.168.1.12")
    state.apply_message(config_message("My preset.json"))
    state.apply_message({"type": "status", "deviceConnected": True})
    assert state.lines() == (
        "Chord: C", "Tablet: connected", "IP: 192.168.1.12",
    )
    state.apply_message({"type": "notes-changed", "notes": [
        {"notation": "D", "octave": 4},
        {"notation": "F", "octave": 4},
        {"notation": "A", "octave": 4},
    ]})
    assert state.chord == "Chord: Dm"
    state.apply_message({"type": "status", "deviceConnected": False})
    assert state.lines()[1] == "Tablet: waiting"
    state.apply_message(config_message("next.json", []))
    assert state.lines() == ("Chord: --", "Tablet: waiting", "IP: 192.168.1.12")


def test_transpose_is_retained_for_notes_changed_and_reset_on_reconnect():
    state = oled.OLEDState()
    state.apply_message(config_message(offset=2))
    assert state.chord == "Chord: D"
    state.apply_message({"type": "notes-changed", "notes": [
        {"notation": "A", "octave": 3},
        {"notation": "C", "octave": 4},
        {"notation": "E", "octave": 4},
    ]})
    assert state.chord == "Chord: Bm"
    state.disconnect()
    assert state.pitch_offset == 0


def test_disconnect_clears_stale_musical_state_but_keeps_ip():
    state = oled.OLEDState(backend_connected=True, ip="IP: 10.0.0.5")
    state.apply_message(config_message())
    state.apply_message({"type": "status", "deviceConnected": True})
    state.disconnect()
    assert state.lines() == (
        "Sketchatone", "Backend offline", "Reconnecting...", "IP: 10.0.0.5",
    )
    assert (state.chord, state.tablet_connected) == ("Chord: --", False)


@pytest.mark.parametrize("message", [
    None, [], {}, {"type": 1},
    {"type": "status", "deviceConnected": "false"},
    {"type": "config", "data": []},
    {"type": "notes-changed", "notes": None},
    {"type": "notes-changed", "notes": [{"notation": "H", "octave": 4}]},
    {"type": "notes-changed", "notes": [{"notation": [], "octave": 4}]},
    {"type": "notes-changed", "notes": [{"notation": "C", "octave": True}]},
    config_message(offset="2"),
])
def test_invalid_messages_do_not_corrupt_state(message):
    state = oled.OLEDState()
    state.apply_message(config_message())
    with pytest.raises(ValueError):
        state.apply_message(message)
    assert state.chord == "Chord: C"


def test_tablet_and_unrelated_events_do_not_change_screen():
    state = oled.OLEDState(backend_connected=True)
    before = state.lines()
    state.apply_message({"type": "tablet-data", "x": 0.5, "pressure": 1})
    state.apply_message({"type": "midi-input-status"})
    assert state.lines() == before


@pytest.mark.parametrize("output,expected", [
    ("127.0.0.1 192.168.1.25 fe80::1\n", "IP: 192.168.1.25"),
    ("10.0.0.5 192.168.50.1\n", "IP: 10.0.0.5"),
    ("", "IP: no IPv4 address"),
    ("::1 fe80::1 169.254.1.1", "IP: no IPv4 address"),
])
def test_local_ip_without_internet(monkeypatch, output, expected):
    run = Mock(return_value=subprocess.CompletedProcess(["hostname", "-I"], 0, output))
    monkeypatch.setattr(oled.subprocess, "run", run)
    assert oled.local_ip_line() == expected
    run.assert_called_once_with(
        ["hostname", "-I"], capture_output=True, text=True, check=True, timeout=2,
    )


def test_ip_lookup_failure_is_logged(monkeypatch, caplog):
    monkeypatch.setattr(oled.subprocess, "run", Mock(side_effect=OSError("missing hostname")))
    assert oled.local_ip_line() == "IP: unavailable"
    assert "missing hostname" in caplog.text


class MemoryScreen:
    width = 128
    height = 64
    size = (128, 64)
    mode = "1"

    def __init__(self):
        self.frames = []

    def display(self, image):
        self.frames.append(image.copy())


def test_renderer_fits_three_status_rows_and_only_redraws_changes():
    pytest.importorskip("luma.core.render")
    image_chops = pytest.importorskip("PIL.ImageChops")
    screen = MemoryScreen()
    renderer = oled.OLEDRenderer(screen)
    lines = ("Chord: " + "Long chord " * 10, "Tablet: connected", "IP: 192.168.1.12")
    renderer.render(lines)
    renderer.render(lines)
    assert len(screen.frames) == 1
    frame = screen.frames[0]
    assert frame.size == (128, 64)
    for y in (0, 16, 32):
        assert frame.crop((0, y, 128, y + 16)).getbbox() is not None
    assert frame.crop((0, 48, 128, 64)).getbbox() is None
    renderer.render(("Chord: Dm", *lines[1:]))
    assert len(screen.frames) == 2
    assert image_chops.difference(frame, screen.frames[1]).getbbox()[3] <= 16


def test_renderer_clears_fourth_offline_row_after_reconnect():
    pytest.importorskip("luma.core.render")
    screen = MemoryScreen()
    renderer = oled.OLEDRenderer(screen)
    state = oled.OLEDState(ip="IP: 192.168.1.12")
    renderer.render(state.lines())
    assert screen.frames[-1].crop((0, 48, 128, 64)).getbbox() is not None
    state.backend_connected = True
    renderer.render(state.lines())
    assert screen.frames[-1].crop((0, 48, 128, 64)).getbbox() is None


def test_renderer_handles_non_ascii_and_control_characters():
    pytest.importorskip("luma.core.render")
    screen = MemoryScreen()
    oled.OLEDRenderer(screen).render(("Notes: Caf\u00e9\nTest", "Tablet: waiting", "IP: --"))
    assert screen.frames[0].getbbox() is not None


@pytest.mark.asyncio
async def test_real_websocket_messages_and_reconnect(caplog):
    state = oled.OLEDState()
    received = asyncio.Event()
    restored = asyncio.Event()
    release = asyncio.Event()
    connections = 0

    async def handler(websocket, *args):
        nonlocal connections
        connections += 1
        if connections == 1:
            await websocket.send("not JSON")
            await websocket.send(json.dumps(config_message()))
            await websocket.send(json.dumps({"type": "status", "deviceConnected": True}))
            received.set()
            await release.wait()
            await websocket.close()
        else:
            await websocket.send(json.dumps(config_message("restored.json", [
                {"notation": "D", "octave": 4},
                {"notation": "F", "octave": 4},
                {"notation": "A", "octave": 4},
            ])))
            restored.set()
            await websocket.wait_closed()

    async with websockets.serve(handler, "127.0.0.1", 0) as server:
        port = server.sockets[0].getsockname()[1]
        task = asyncio.create_task(oled.receive_status(state, f"ws://127.0.0.1:{port}"))
        try:
            await asyncio.wait_for(received.wait(), 2)
            await wait_until(lambda: state.tablet_connected)
            assert state.chord == "Chord: C"
            release.set()
            await wait_until(lambda: not state.backend_connected)
            assert state.chord == "Chord: --"
            await asyncio.wait_for(restored.wait(), 2)
            await wait_until(lambda: state.chord == "Chord: Dm")
            assert state.backend_connected
            assert not state.tablet_connected
        finally:
            release.set()
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
    assert "Invalid backend status message" in caplog.text


async def wait_until(predicate):
    async def wait():
        while not predicate():
            await asyncio.sleep(0.01)
    await asyncio.wait_for(wait(), 2)


@pytest.mark.asyncio
async def test_display_failure_stops_workers_instead_of_reconnecting(monkeypatch):
    cancelled = []

    async def worker(*args):
        try:
            await asyncio.Future()
        finally:
            cancelled.append(True)

    class BrokenRenderer:
        def __init__(self, device):
            pass

        def render(self, lines):
            raise OSError("I2C unplugged")

    monkeypatch.setattr(oled, "receive_status", worker)
    monkeypatch.setattr(oled, "refresh_ip", worker)
    monkeypatch.setattr(oled, "OLEDRenderer", BrokenRenderer)
    with pytest.raises(OSError, match="I2C unplugged"):
        await oled.run_display(object(), "ws://localhost:8081")
    assert len(cancelled) == 2


def test_cli_defaults_and_options():
    parser = cli.build_arg_parser()
    args = parser.parse_args([])
    assert (args.connect, args.bus, args.address, args.rotate) == (
        "ws://127.0.0.1:8081", 1, 0x3C, 0,
    )
    args = parser.parse_args(["--address", "0x3D", "--bus", "0", "--rotate", "2"])
    assert (args.address, args.bus, args.rotate) == (0x3D, 0, 2)


@pytest.mark.parametrize("args", [
    ["--connect", "http://localhost"], ["--connect", "ws://localhost:99999"],
    ["--address", "0x78"], ["--address", "0x00"], ["--address", "nope"],
    ["--bus", "-1"], ["--bus", "x"], ["--rotate", "1"],
])
def test_cli_rejects_invalid_options(args):
    with pytest.raises(SystemExit) as exc:
        cli.build_arg_parser().parse_args(args)
    assert exc.value.code == 2


def test_cli_reports_missing_device(monkeypatch, caplog):
    pytest.importorskip("luma.oled.device")
    error = pytest.importorskip("luma.core.error")
    serial = pytest.importorskip("luma.core.interface.serial")

    monkeypatch.setattr(serial, "i2c",
                        Mock(side_effect=error.DeviceNotFoundError("No OLED at 0x3c")))
    assert cli.main([]) == 1
    assert "No OLED at 0x3c" in caplog.text


def test_cli_reports_missing_optional_dependencies(monkeypatch, caplog):
    original_import = builtins.__import__

    def without_oled(name, *args, **kwargs):
        if name.startswith("luma"):
            raise ModuleNotFoundError("No module named 'luma'", name="luma")
        return original_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", without_oled)
    assert cli.main([]) == 1
    assert "install sketchatone[oled]" in caplog.text


def test_cli_cleans_up_on_sigterm_cancellation(monkeypatch):
    serial = pytest.importorskip("luma.core.interface.serial")
    devices = pytest.importorskip("luma.oled.device")

    device = Mock()
    monkeypatch.setattr(serial, "i2c", Mock())
    monkeypatch.setattr(devices, "ssd1306", Mock(return_value=device))

    async def cancelled(*args):
        raise asyncio.CancelledError()

    monkeypatch.setattr(cli, "_run", cancelled)
    assert cli.main([]) == 0
    device.cleanup.assert_called_once()


def test_cli_reports_cleanup_failure(monkeypatch, caplog):
    serial = pytest.importorskip("luma.core.interface.serial")
    devices = pytest.importorskip("luma.oled.device")

    device = Mock()
    device.cleanup.side_effect = OSError("I2C unavailable")
    monkeypatch.setattr(serial, "i2c", Mock())
    monkeypatch.setattr(devices, "ssd1306", Mock(return_value=device))

    async def cancelled(*args):
        raise asyncio.CancelledError()

    monkeypatch.setattr(cli, "_run", cancelled)
    assert cli.main([]) == 1
    assert "Could not clear OLED on exit" in caplog.text


@pytest.mark.asyncio
async def test_sigterm_cancels_display_and_removes_handlers(monkeypatch):
    running = asyncio.Event()
    cancelled = asyncio.Event()

    async def display(*args):
        try:
            running.set()
            await asyncio.Future()
        finally:
            cancelled.set()

    loop = asyncio.get_running_loop()
    handlers = {}
    removed = []
    monkeypatch.setattr(loop, "add_signal_handler",
                        lambda signum, callback: handlers.update({signum: callback}))
    monkeypatch.setattr(loop, "remove_signal_handler", removed.append)
    monkeypatch.setattr(oled, "run_display", display)
    task = asyncio.create_task(cli._run(object(), "ws://localhost:8081"))
    await asyncio.wait_for(running.wait(), 2)
    handlers[cli.signal.SIGTERM]()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert cancelled.is_set()
    assert set(removed) == {cli.signal.SIGINT, cli.signal.SIGTERM}
