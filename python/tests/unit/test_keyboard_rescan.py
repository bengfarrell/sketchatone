import socket
import sys
import threading
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from sketchatone.utils.keyboard_listener import KeyboardListener


@pytest.fixture
def devices(monkeypatch):
    ecodes = SimpleNamespace(EV_KEY=1, KEY_A=30, KEY_1=2, KEY_KP1=79)
    available = {'/dev/input/event1': [ecodes.KEY_KP1]}
    opened = []

    class Device:
        def __init__(self, path):
            self.path = path
            self.name = path
            self.socket, self.writer = socket.socketpair()
            self.closed = threading.Event()
            self.keys = available[path]
            opened.append(self)

        def capabilities(self):
            return {ecodes.EV_KEY: self.keys}

        def fileno(self):
            return self.socket.fileno()

        def read(self):
            data = self.socket.recv(16)
            if not data:
                raise OSError('Device disconnected')
            return [SimpleNamespace(
                type=ecodes.EV_KEY, keycode='KEY_KP1',
                keystate=1 if value == ord('d') else 0, key_down=1, key_up=0,
            ) for value in data]

        def close(self):
            self.socket.close()
            self.closed.set()

    enumeration = MagicMock(side_effect=lambda: list(available))
    monkeypatch.setitem(sys.modules, 'evdev', SimpleNamespace(
        InputDevice=Device, list_devices=enumeration, ecodes=ecodes,
        categorize=lambda event: event,
    ))
    monkeypatch.setattr('sketchatone.utils.keyboard_listener.platform.system', lambda: 'Linux')
    monkeypatch.setattr('sketchatone.utils.keyboard_listener._resolve_usb_vid_pid',
                        lambda path: (0x256C, 0x006D) if path.endswith('3') else None)
    yield available, opened, enumeration, ecodes
    for device in opened:
        device.close()
        device.writer.close()


def test_unplug_replug_and_repeated_rescan_restore_keys_without_duplicate_readers(devices):
    available, opened, enumeration, ecodes = devices
    pressed = {}
    events = []
    received = threading.Event()
    release = MagicMock()

    def press(key):
        if not pressed.get(key):
            pressed[key] = True
            events.append(key)
            received.set()

    listener = KeyboardListener(True, press, release)
    try:
        listener.start()
        first = opened[-1]
        first.writer.send(b'd')
        assert received.wait(1)
        assert events == ['1']
        first.writer.close()
        assert first.closed.wait(1)
        assert pressed == {'1': True}
        available.clear()
        available['/dev/input/event9'] = [ecodes.KEY_KP1]
        old_threads = list(listener._linux_threads)
        assert '1 keyboard/numpad' in listener.rescan(pressed.clear)
        assert pressed == {}
        assert all(not thread.is_alive() for thread in old_threads)
        received.clear()
        opened[-1].writer.send(b'd')
        assert received.wait(1)
        assert events == ['1', '1']
        previous = opened[-1]
        assert '1 keyboard/numpad' in listener.rescan(pressed.clear)
        assert previous.closed.is_set()
        received.clear()
        opened[-1].writer.send(b'd')
        assert received.wait(1)
        assert events == ['1', '1', '1']
        assert len(listener._linux_threads) == 1
        assert enumeration.call_count == 3
        release.assert_not_called()
    finally:
        listener.stop()
    assert all(device.closed.is_set() for device in opened)


def test_closes_non_keyboards_and_excludes_tablet_keyboard_interfaces(devices):
    available, opened, enumeration, ecodes = devices
    available['/dev/input/event2'] = [99]
    available['/dev/input/event3'] = [ecodes.KEY_A]
    listener = KeyboardListener(True, MagicMock(), MagicMock(), {(0x256C, 0x006D)})
    try:
        assert '1 keyboard/numpad' in listener.rescan()
        assert [device.path for device in listener._linux_devices] == ['/dev/input/event1']
        assert all(device.closed.is_set() for device in opened if not device.path.endswith('1'))
        listener.start()
        assert enumeration.call_count == 1
    finally:
        listener.stop()


def test_rescan_reports_permissions_and_preserves_disabled_keyboard_input(devices, monkeypatch):
    enumeration = devices[2]
    monkeypatch.setattr(sys.modules['evdev'], 'InputDevice',
                        MagicMock(side_effect=PermissionError('input group access required')))
    listener = KeyboardListener(False, MagicMock(), MagicMock())
    assert listener.rescan() == 'Keyboard input is disabled.'
    enumeration.assert_not_called()
    listener.enabled = True
    with pytest.raises(RuntimeError, match='input group access required'):
        listener.rescan()
    listener.stop()


def test_failed_shutdown_refuses_to_start_duplicate_readers(devices):
    listener = KeyboardListener(True, MagicMock(), MagicMock())
    blocked = MagicMock()
    blocked.is_alive.return_value = True
    listener._linux_threads.append(blocked)
    with pytest.raises(RuntimeError, match='duplicate readers'):
        listener.rescan()
    with pytest.raises(RuntimeError, match='duplicate readers'):
        listener.start()
    devices[2].assert_not_called()
    blocked.is_alive.return_value = False
    listener.stop()
