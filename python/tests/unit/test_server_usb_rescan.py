import asyncio
import json
import threading
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from sketchatone.cli.server import StrummerWebSocketServer, TabletClient


def server():
    instance = StrummerWebSocketServer.__new__(StrummerWebSocketServer)
    instance._usb_rescan_in_progress = False
    instance._tablet_reader_thread = None
    instance.dev_mode = True
    instance.tablet_client = None
    instance.keyboard_button_states = {'key:1': True}
    instance.keyboard_listener = MagicMock()
    instance.keyboard_listener.rescan.side_effect = lambda reset: (
        reset() or 'Listening on 1 keyboard/numpad device(s).'
    )
    instance._get_midi_devices_data = MagicMock(return_value={'inputPorts': [], 'outputPorts': []})
    return instance


def scan(instance, request_id='scan-1'):
    websocket = SimpleNamespace(send=AsyncMock())
    asyncio.run(instance._handle_client_message(
        websocket, json.dumps({'type': 'rescan-usb-devices', 'requestId': request_id}),
    ))
    messages = [json.loads(call.args[0]) for call in websocket.send.call_args_list]
    return messages[-1]['data'], messages


def test_scans_keyboard_and_refreshes_midi_without_musical_release_actions():
    instance = server()
    instance.actions = MagicMock()
    instance.backend = MagicMock()
    instance.midi_input = MagicMock()
    result, messages = scan(instance)
    assert result['success']
    assert result['requestId'] == 'scan-1'
    assert instance.keyboard_button_states == {}
    assert messages[0]['type'] == 'midi-devices'
    assert 'connections unchanged' in result['message']
    instance.backend.disconnect.assert_not_called()
    instance.midi_input.disconnect.assert_not_called()
    instance.actions.handle_button_event.assert_not_called()
    assert not instance._usb_rescan_in_progress


def test_partial_failure_still_refreshes_other_devices():
    instance = server()
    instance.keyboard_listener.rescan.side_effect = PermissionError('Permission denied')
    result, messages = scan(instance)
    assert not result['success']
    assert 'Permission denied' in result['message']
    assert messages[0]['type'] == 'midi-devices'
    assert not instance._usb_rescan_in_progress


def test_overlapping_scan_is_rejected():
    instance = server()
    entered, release = threading.Event(), threading.Event()

    def keyboard(reset):
        entered.set()
        assert release.wait(2)
        reset()
        return 'Keyboard restarted.'

    instance.keyboard_listener.rescan.side_effect = keyboard

    async def run():
        first = SimpleNamespace(send=AsyncMock())
        second = SimpleNamespace(send=AsyncMock())
        pending = asyncio.create_task(instance._handle_rescan_usb_devices(first, {'requestId': 'first'}))
        try:
            assert await asyncio.to_thread(entered.wait, 1)
            await instance._handle_rescan_usb_devices(second, {'requestId': 'second'})
            result = json.loads(second.send.call_args.args[0])['data']
            assert not result['success']
            assert 'already in progress' in result['message']
            assert instance.keyboard_listener.rescan.call_count == 1
        finally:
            release.set()
            await pending

    asyncio.run(run())


@pytest.mark.parametrize('connected,running', [(True, False), (False, True)])
def test_does_not_duplicate_active_tablet_readers(connected, running):
    instance = server()
    instance.dev_mode = False
    instance.tablet_client = MagicMock() if connected else None
    instance._tablet_reader_thread = MagicMock()
    instance._tablet_reader_thread.is_alive.return_value = running
    instance._start_tablet_reader = MagicMock()
    result, _ = scan(instance)
    assert result['success']
    instance._start_tablet_reader.assert_not_called()


@pytest.mark.parametrize('found,error', [(True, None), (False, None), (False, OSError('USB access denied'))])
def test_manual_tablet_scan_restarts_exited_worker_without_enabling_polling(monkeypatch, found, error):
    instance = server()
    instance.dev_mode = False
    instance.poll_ms = None
    instance.is_running = True
    instance._perf = SimpleNamespace(enabled=False)
    instance.broadcast_status = MagicMock()
    instance.broadcast_config = MagicMock()
    client = MagicMock()
    client.start.side_effect = lambda **kwargs: setattr(instance, 'is_running', False)
    discover = MagicMock(return_value=client if found else None, side_effect=error)
    monkeypatch.setattr(TabletClient, 'discover', discover)
    result, _ = scan(instance)
    instance._tablet_reader_thread.join(timeout=1)
    assert not instance._tablet_reader_thread.is_alive()
    assert discover.call_count == 1
    assert instance.poll_ms is None
    assert result['success'] == (error is None)
    assert ('Tablet connected.' if found else 'USB access denied' if error else 'No tablet found.') in result['message']


@pytest.mark.parametrize('request_id', [None, '', 1, 'a' * 129])
def test_invalid_request_does_not_rescan(request_id):
    instance = server()
    result, _ = scan(instance, request_id)
    assert not result['success']
    instance.keyboard_listener.rescan.assert_not_called()
