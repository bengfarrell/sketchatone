"""
Tests for the Strummer WebSocket Server.

Tests for the StrummerWebSocketServer class including:
- camelCase to snake_case conversion
- Path-based config updates
- Status message format
- Throttle message handling
- Event bus functionality
"""

import pytest
import json
import asyncio
from unittest.mock import Mock, MagicMock, patch, AsyncMock
from dataclasses import dataclass
from typing import Optional, Dict, Any

# Import the server module components
from sketchatone.cli.server import (
    StrummerEventBus,
    TabletEventData,
    StrumEventData,
    CombinedEventData,
    StrummerWebSocketServer,
    _normalize_midi_port_name,
    main,
)
from sketchatone.models import MidiStrummerConfig


class TestServerCliPorts:
    @pytest.mark.parametrize('options, config_port, expected', [
        ([], None, None),
        (['--ws-port', '8081'], None, 8081),
        (['--config', 'config.json'], 9081, 9081),
        (['--config', 'config.json'], None, None),
        (['--config', 'config.json', '--ws-port', '8081'], 9081, 8081),
    ])
    def test_ws_port_resolution(self, options, config_port, expected):
        config = MidiStrummerConfig()
        config.server.ws_port = config_port

        with patch('sys.argv', ['server', *options]), \
                patch('sketchatone.cli.server.MidiStrummerConfig.from_json_file', return_value=config), \
                patch('sketchatone.cli.server.StrummerWebSocketServer') as server_class, \
                patch('sketchatone.cli.server.signal.signal'):
            server_class.return_value.run_server = AsyncMock()
            main()

        assert server_class.call_args.kwargs['ws_port'] == expected

    @pytest.mark.parametrize('options, config_port, expected', [
        ([], None, 8082),
        (['--wss-port', '9082'], None, 9082),
        (['--config', 'config.json'], 8444, 8444),
        (['--config', 'config.json'], None, None),
        (['--config', 'config.json', '--wss-port', '9082'], 8444, 9082),
    ])
    def test_wss_port_resolution(self, options, config_port, expected):
        config = MidiStrummerConfig()
        config.server.wss_port = config_port

        with patch('sys.argv', ['server', *options]), \
                patch('sketchatone.cli.server.MidiStrummerConfig.from_json_file', return_value=config), \
                patch('sketchatone.cli.server.StrummerWebSocketServer') as server_class, \
                patch('sketchatone.cli.server.signal.signal'):
            server_class.return_value.run_server = AsyncMock()
            main()

        assert server_class.call_args.kwargs['wss_port'] == expected

    @pytest.mark.parametrize('options, config_ports, expected', [
        ([], None, (None, 443)),
        (['--http-port', '3000', '--https-port', '3443'], None, (3000, 3443)),
        (['--no-http', '--no-https'], None, (None, None)),
        ([], (8080, 8443), (8080, 8443)),
        ([], (None, None), (None, None)),
        (['--http-port', '3000', '--https-port', '3443'], (8080, 8443), (3000, 3443)),
        (['--no-http', '--no-https'], (8080, 8443), (None, None)),
    ])
    def test_port_resolution(self, options, config_ports, expected):
        config = MidiStrummerConfig()
        if config_ports is not None:
            config.server.http_port, config.server.https_port = config_ports
            options = ['--config', 'config.json', *options]

        with patch('sys.argv', ['server', *options]), \
                patch('sketchatone.cli.server.MidiStrummerConfig.from_json_file', return_value=config), \
                patch('sketchatone.cli.server.StrummerWebSocketServer') as server_class, \
                patch('sketchatone.cli.server.signal.signal'):
            server_class.return_value.run_server = AsyncMock()
            main()

        assert server_class.call_args.kwargs['http_port'] == expected[0]
        assert server_class.call_args.kwargs['https_port'] == expected[1]


class TestHttpRequests:
    @pytest.mark.parametrize('path', [
        '/generate_204', '/gen_204', '/connecttest.txt', '/success.txt',
        '/generate_204?check=1',
    ])
    async def test_connectivity_checks_are_not_intercepted(self, tmp_path, path):
        response = await self._request(tmp_path, path)

        assert response.startswith(b'HTTP/1.1 404 Not Found\r\n')

    @pytest.mark.parametrize('path', [
        '/', '/index.html', '/?version=1', '/perform', '/perform?mock=1',
        '/strum-settings', '/strum-settings?mock=1',
        '/system', '/system?mock=1', '/actions', '/actions?mock=1',
        '/chords', '/chords?mock=1',
        '/panels', '/panels?mock=1',
    ])
    async def test_dashboard_files_are_still_served(self, tmp_path, path):
        (tmp_path / 'index.html').write_text('<html>Sketchatone</html>')

        response = await self._request(tmp_path, path)

        assert response.startswith(b'HTTP/1.1 200 OK\r\n')
        assert response.endswith(b'<html>Sketchatone</html>')

    @pytest.mark.parametrize('path', ['/missing.js', '/perform/missing.js', '/test', '/test?mock=1', '/test/missing.js', '/strum-settings/missing.js', '/system/missing.js', '/midi', '/midi?mock=1', '/network', '/network?mock=1', '/actions/missing.js', '/chords/missing.js', '/panels/missing.js', '/performance', '/unknown'])
    async def test_missing_files_are_not_replaced_with_dashboard(self, tmp_path, path):
        (tmp_path / 'index.html').write_text('<html>Sketchatone</html>')

        response = await self._request(tmp_path, path)

        assert response.startswith(b'HTTP/1.1 404 Not Found\r\n')

    async def test_connectivity_check_obeys_method_handling(self, tmp_path):
        response = await self._request(tmp_path, '/generate_204', method='POST')

        assert response.startswith(b'HTTP/1.1 405 Method Not Allowed\r\n')

    @staticmethod
    async def _request(public_dir, path, method='GET'):
        server = StrummerWebSocketServer.__new__(StrummerWebSocketServer)
        server.public_dir = str(public_dir)
        reader = asyncio.StreamReader()
        reader.feed_data(f'{method} {path} HTTP/1.1\r\nHost: localhost\r\n\r\n'.encode())
        reader.feed_eof()
        writer = Mock()
        writer.get_extra_info.return_value = None
        writer.drain = AsyncMock()
        writer.wait_closed = AsyncMock()

        await server._handle_http_request(reader, writer)

        writer.close.assert_called_once()
        writer.wait_closed.assert_awaited_once()
        return b''.join(call.args[0] for call in writer.write.call_args_list)


class TestCamelToSnakeConversion:
    """Test camelCase to snake_case conversion."""

    @staticmethod
    def _camel_to_snake(name: str) -> str:
        """Convert camelCase to snake_case (copied from server for testing)"""
        import re
        s1 = re.sub('(.)([A-Z][a-z]+)', r'\1_\2', name)
        return re.sub('([a-z0-9])([A-Z])', r'\1_\2', s1).lower()

    def test_simple_camel_case(self):
        """Test simple camelCase conversion."""
        assert self._camel_to_snake('upperNoteSpread') == 'upper_note_spread'
        assert self._camel_to_snake('lowerNoteSpread') == 'lower_note_spread'
        assert self._camel_to_snake('midiChannel') == 'midi_channel'

    def test_single_word(self):
        """Test single word (no conversion needed)."""
        assert self._camel_to_snake('chord') == 'chord'
        assert self._camel_to_snake('notes') == 'notes'

    def test_already_snake_case(self):
        """Test already snake_case strings."""
        assert self._camel_to_snake('upper_note_spread') == 'upper_note_spread'
        assert self._camel_to_snake('midi_channel') == 'midi_channel'

    def test_multiple_capitals(self):
        """Test strings with multiple consecutive capitals."""
        assert self._camel_to_snake('initialNotes') == 'initial_notes'
        assert self._camel_to_snake('pressureThreshold') == 'pressure_threshold'

    def test_acronyms(self):
        """Test strings with acronyms."""
        assert self._camel_to_snake('midiID') == 'midi_id'
        assert self._camel_to_snake('httpPort') == 'http_port'
        assert self._camel_to_snake('wsPort') == 'ws_port'

    def test_numbers(self):
        """Test strings with numbers."""
        assert self._camel_to_snake('note1') == 'note1'
        assert self._camel_to_snake('channel10') == 'channel10'


class TestSetConfigValue:
    """Test path-based config value setting."""

    def setup_method(self):
        """Set up test fixtures."""
        self.config = MidiStrummerConfig()

    @staticmethod
    def _camel_to_snake(name: str) -> str:
        """Convert camelCase to snake_case"""
        import re
        s1 = re.sub('(.)([A-Z][a-z]+)', r'\1_\2', name)
        return re.sub('([a-z0-9])([A-Z])', r'\1_\2', s1).lower()

    def _set_config_value(self, path: str, value: Any) -> None:
        """Set a config value using dot-notation path (copied from server)."""
        parts = path.split('.')
        current = self.config

        for i, part in enumerate(parts[:-1]):
            snake_part = self._camel_to_snake(part)
            if hasattr(current, snake_part):
                current = getattr(current, snake_part)
            elif hasattr(current, part):
                current = getattr(current, part)
            elif isinstance(current, dict) and part in current:
                current = current[part]
            elif isinstance(current, dict) and snake_part in current:
                current = current[snake_part]
            else:
                raise ValueError(f"Invalid path: {path} (failed at '{part}')")

        last_part = parts[-1]
        snake_last = self._camel_to_snake(last_part)

        if hasattr(current, snake_last):
            setattr(current, snake_last, value)
        elif hasattr(current, last_part):
            setattr(current, last_part, value)
        elif isinstance(current, dict):
            if snake_last in current:
                current[snake_last] = value
            else:
                current[last_part] = value
        else:
            raise ValueError(f"Cannot set value at path: {path}")

    def test_set_upper_note_spread(self):
        """Test setting upperNoteSpread via path."""
        self._set_config_value('strummer.strumming.upperNoteSpread', 5)
        assert self.config.strummer.strumming.upper_note_spread == 5

    def test_set_lower_note_spread(self):
        """Test setting lowerNoteSpread via path."""
        self._set_config_value('strummer.strumming.lowerNoteSpread', 2)
        assert self.config.strummer.strumming.lower_note_spread == 2

    def test_set_chord(self):
        """Test setting chord via path."""
        self._set_config_value('strummer.strumming.chord', 'Am')
        assert self.config.strummer.strumming.chord == 'Am'

    def test_set_pressure_threshold(self):
        """Test setting pressureThreshold via path."""
        self._set_config_value('strummer.strumming.pressureThreshold', 0.2)
        assert self.config.strummer.strumming.pressure_threshold == 0.2

    def test_set_midi_channel(self):
        """Test setting midiChannel via path."""
        self._set_config_value('strummer.strumming.midiChannel', 5)
        assert self.config.strummer.strumming.midi_channel == 5

    def test_set_initial_notes(self):
        """Test setting initialNotes via path."""
        self._set_config_value('strummer.strumming.initialNotes', ['A3', 'C4', 'E4'])
        assert self.config.strummer.strumming.initial_notes == ['A3', 'C4', 'E4']

    def test_set_note_duration_control(self):
        """Test setting note duration control via path."""
        self._set_config_value('strummer.noteDuration.control', 'pressure')
        assert self.config.strummer.note_duration.control == 'pressure'

    # Note: strummer.transpose is now managed by Actions class, not config

    def test_invalid_path_raises_error(self):
        """Test that invalid path raises ValueError."""
        with pytest.raises(ValueError, match="Invalid path"):
            self._set_config_value('strummer.invalid.path', 'value')

    def test_snake_case_path(self):
        """Test that snake_case paths also work."""
        self._set_config_value('strummer.strumming.upper_note_spread', 4)
        assert self.config.strummer.strumming.upper_note_spread == 4


class TestStrummerEventBus:
    """Test the StrummerEventBus class."""

    def test_default_throttle(self):
        """Test default throttle value."""
        bus = StrummerEventBus()
        assert bus.throttle_ms == 150

    def test_custom_throttle(self):
        """Test custom throttle value."""
        bus = StrummerEventBus(throttle_ms=200)
        assert bus.throttle_ms == 200

    def test_set_throttle(self):
        """Test setting throttle value."""
        bus = StrummerEventBus()
        bus.set_throttle(300)
        assert bus.throttle_ms == 300

    def test_emit_tablet_event(self):
        """Test emitting tablet event."""
        bus = StrummerEventBus()
        event = TabletEventData(
            x=0.5, y=0.5, pressure=0.3,
            tiltX=0, tiltY=0, tiltXY=0,
            primaryButtonPressed=False,
            secondaryButtonPressed=False,
            state='contact'
        )
        bus.emit_tablet_event(event)
        # Event should be buffered
        assert bus._buffer.tablet == event
        assert bus._has_new_data is True

    def test_emit_strum_event(self):
        """Test emitting strum event."""
        bus = StrummerEventBus()
        event = StrumEventData(
            type='strum',
            notes=[],
            velocity=100,
            x=0.5,
            pressure=0.3
        )
        bus.emit_strum_event(event)
        # Event should be buffered
        assert bus._buffer.strum == event
        assert bus._has_new_data is True

    def test_on_combined_event(self):
        """Test registering combined event listener."""
        bus = StrummerEventBus()
        callback = Mock()
        bus.on_combined_event(callback)
        assert callback in bus._listeners

    def test_off_combined_event(self):
        """Test unregistering combined event listener."""
        bus = StrummerEventBus()
        callback = Mock()
        bus.on_combined_event(callback)
        bus.off_combined_event(callback)
        assert callback not in bus._listeners

    def test_pause_resume(self):
        """Test pause and resume functionality."""
        bus = StrummerEventBus()
        assert bus._paused is False
        bus.pause()
        assert bus._paused is True
        bus.resume()
        assert bus._paused is False


class TestStatusMessageFormat:
    """Test status message format matches Node.js server."""

    @pytest.mark.asyncio
    @pytest.mark.parametrize('running, attached', [
        (True, False),
        (False, False),
        (True, True),
    ])
    async def test_initial_status_uses_attached_tablet(self, running, attached):
        server = StrummerWebSocketServer.__new__(StrummerWebSocketServer)
        server.clients = set()
        server.event_bus = Mock()
        server.is_running = running
        server.tablet_client = Mock() if attached else None
        if attached:
            server.tablet_client.capabilities.name = 'Test Tablet'
        server.detecting_device_buttons = False
        server._get_config_data = Mock(return_value={})
        server._send_midi_input_status = AsyncMock()
        websocket = MagicMock()
        websocket.send = AsyncMock()
        websocket.__aiter__.return_value = []

        await server._handle_client(websocket)

        messages = [json.loads(call.args[0]) for call in websocket.send.call_args_list]
        status = next(message for message in messages if message['type'] == 'status')
        assert status['deviceConnected'] is attached
        assert status['status'] == ('connected' if attached else 'disconnected')
        assert status['message'] == (
            'Test Tablet connected' if attached else 'Waiting for tablet...'
        )

    def test_connected_status_format(self):
        """Test connected status message format."""
        import time
        connected = True
        device_name = 'Test Tablet'
        status_str = 'connected' if connected else 'disconnected'
        message_text = f'Tablet {"connected" if connected else "disconnected"}'
        if device_name:
            message_text = f'{device_name} {status_str}'

        message = {
            'type': 'status',
            'status': status_str,
            'deviceConnected': connected,
            'message': message_text,
            'timestamp': int(time.time() * 1000)
        }

        # Verify format matches Node.js
        assert message['type'] == 'status'
        assert message['status'] == 'connected'
        assert message['deviceConnected'] is True
        assert 'Test Tablet' in message['message']
        assert isinstance(message['timestamp'], int)

    def test_disconnected_status_format(self):
        """Test disconnected status message format."""
        import time
        connected = False
        device_name = None
        status_str = 'connected' if connected else 'disconnected'
        message_text = 'Tablet connected' if connected else 'Waiting for tablet...'

        message = {
            'type': 'status',
            'status': status_str,
            'deviceConnected': connected,
            'message': message_text,
            'timestamp': int(time.time() * 1000)
        }

        # Verify format matches Node.js
        assert message['type'] == 'status'
        assert message['status'] == 'disconnected'
        assert message['deviceConnected'] is False
        assert message['message'] == 'Waiting for tablet...'
        assert isinstance(message['timestamp'], int)


class TestSetThrottleMessageFormat:
    """Test set-throttle message handling."""

    def test_throttle_ms_format(self):
        """Test that throttleMs format is accepted (webapp format)."""
        bus = StrummerEventBus()
        data = {'type': 'set-throttle', 'throttleMs': 200}

        # Simulate message handling
        throttle = data.get('throttleMs', data.get('throttle', 150))
        bus.set_throttle(throttle)

        assert bus.throttle_ms == 200

    def test_throttle_legacy_format(self):
        """Test that throttle format is accepted (legacy format)."""
        bus = StrummerEventBus()
        data = {'type': 'set-throttle', 'throttle': 250}

        # Simulate message handling
        throttle = data.get('throttleMs', data.get('throttle', 150))
        bus.set_throttle(throttle)

        assert bus.throttle_ms == 250

    def test_throttle_default_fallback(self):
        """Test default fallback when neither format is present."""
        bus = StrummerEventBus()
        data = {'type': 'set-throttle'}

        # Simulate message handling
        throttle = data.get('throttleMs', data.get('throttle', 150))
        bus.set_throttle(throttle)

        assert bus.throttle_ms == 150


class TestConfigMessageFormat:
    """Test config message format."""

    def test_config_data_format(self):
        """Test config data format matches Node.js."""
        from sketchatone.models.note import Note

        config = MidiStrummerConfig()
        notes = [Note.parse_notation('C4'), Note.parse_notation('E4'), Note.parse_notation('G4')]
        throttle_ms = 150

        config_data = {
            'throttleMs': throttle_ms,
            'notes': [
                {'notation': n.notation, 'octave': n.octave}
                for n in notes
            ],
            'config': config.to_dict()
        }

        message = {
            'type': 'config',
            'data': config_data
        }

        # Verify format
        assert message['type'] == 'config'
        assert 'data' in message
        assert message['data']['throttleMs'] == 150
        assert len(message['data']['notes']) == 3
        assert message['data']['notes'][0]['notation'] == 'C'
        assert message['data']['notes'][0]['octave'] == 4


class TestUpdateConfigMessageFormat:
    """Test update-config message handling."""

    def test_path_based_update_format(self):
        """Test path-based update format (webapp format)."""
        data = {
            'type': 'update-config',
            'path': 'strummer.strumming.upperNoteSpread',
            'value': 5
        }

        # Verify format
        assert data['type'] == 'update-config'
        assert data['path'] == 'strummer.strumming.upperNoteSpread'
        assert data['value'] == 5

    def test_legacy_config_update_format(self):
        """Test legacy full config update format."""
        data = {
            'type': 'update-config',
            'config': {
                'strumming': {
                    'chord': 'Am'
                }
            }
        }

        # Verify format
        assert data['type'] == 'update-config'
        assert 'config' in data
        assert data['config']['strumming']['chord'] == 'Am'


class TestTabletEventData:
    """Test TabletEventData dataclass."""

    def test_create_tablet_event(self):
        """Test creating TabletEventData."""
        event = TabletEventData(
            x=0.5, y=0.3, pressure=0.7,
            tiltX=10, tiltY=-5, tiltXY=11.18,
            primaryButtonPressed=True,
            secondaryButtonPressed=False,
            state='contact'
        )

        assert event.x == 0.5
        assert event.y == 0.3
        assert event.pressure == 0.7
        assert event.tiltX == 10
        assert event.tiltY == -5
        assert event.tiltXY == 11.18
        assert event.primaryButtonPressed is True
        assert event.secondaryButtonPressed is False
        assert event.state == 'contact'

    def test_tablet_event_states(self):
        """Test valid tablet event states."""
        for state in ['hover', 'contact', 'out-of-range']:
            event = TabletEventData(
                x=0.5, y=0.5, pressure=0.0,
                tiltX=0, tiltY=0, tiltXY=0,
                primaryButtonPressed=False,
                secondaryButtonPressed=False,
                state=state
            )
            assert event.state == state


class TestStrumEventData:
    """Test StrumEventData dataclass."""

    def test_create_strum_event(self):
        """Test creating StrumEventData."""
        event = StrumEventData(
            type='strum',
            notes=[],
            velocity=100,
            x=0.5,
            pressure=0.7
        )

        assert event.type == 'strum'
        assert event.velocity == 100
        assert event.x == 0.5
        assert event.pressure == 0.7

    def test_create_release_event(self):
        """Test creating release StrumEventData."""
        event = StrumEventData(
            type='release',
            notes=[],
            velocity=0,
            x=0.0,
            pressure=0.0
        )

        assert event.type == 'release'
        assert len(event.notes) == 0
        assert event.velocity == 0


class TestCombinedEventData:
    """Test CombinedEventData dataclass."""

    def test_create_combined_event_with_tablet_only(self):
        """Test creating CombinedEventData with tablet data only."""
        tablet = TabletEventData(
            x=0.5, y=0.5, pressure=0.3,
            tiltX=0, tiltY=0, tiltXY=0,
            primaryButtonPressed=False,
            secondaryButtonPressed=False,
            state='contact'
        )
        event = CombinedEventData(tablet=tablet, strum=None)

        assert event.tablet == tablet
        assert event.strum is None

    def test_create_combined_event_with_both(self):
        """Test creating CombinedEventData with both tablet and strum data."""
        tablet = TabletEventData(
            x=0.5, y=0.5, pressure=0.3,
            tiltX=0, tiltY=0, tiltXY=0,
            primaryButtonPressed=False,
            secondaryButtonPressed=False,
            state='contact'
        )
        strum = StrumEventData(
            type='strum',
            notes=[],
            velocity=100,
            x=0.5,
            pressure=0.3
        )
        event = CombinedEventData(tablet=tablet, strum=strum)

        assert event.tablet == tablet
        assert event.strum == strum


class TestNormalizeMidiPortName:
    """Test the module-level MIDI port name normalizer used by loopback detection."""

    def test_strips_trailing_alsa_sequencer_suffix(self):
        assert _normalize_midi_port_name('Sketchatone:Sketchatone 128:0') == 'sketchatone:sketchatone'

    def test_matches_midi_through_pair(self):
        left = _normalize_midi_port_name('Midi Through:Midi Through Port-0 14:0')
        right = _normalize_midi_port_name('Midi Through:Midi Through Port-0')
        assert left == right

    def test_lowercases_and_collapses_whitespace(self):
        assert _normalize_midi_port_name('  My  Device  ') == 'my device'

    def test_empty_and_none(self):
        assert _normalize_midi_port_name('') == ''
        assert _normalize_midi_port_name(None) == ''  # type: ignore[arg-type]

    def test_no_suffix_is_unchanged(self):
        assert _normalize_midi_port_name('IAC Driver Bus 1') == 'iac driver bus 1'


class TestLoopbackDetection:
    """Exercise the loopback branch of _get_midi_devices_data.

    Uses a namespace stub instead of constructing StrummerWebSocketServer
    (whose __init__ starts wiring the strummer, HID, MIDI, etc.).
    """

    @staticmethod
    def _stub(output_name, input_ports, connected_input_ids, *,
              output_ports=None, is_virtual=False, exclude=()):
        from types import SimpleNamespace
        backend = SimpleNamespace(
            current_output_name=output_name,
            is_connected=output_name is not None,
            is_virtual_port=is_virtual,
            get_available_ports=lambda: [p['name'] for p in (output_ports or [{'id': 0, 'name': output_name}])],
        )
        midi_input = SimpleNamespace(
            is_connected=bool(connected_input_ids),
            connected_ports=[{'id': i, 'name': next(p['name'] for p in input_ports if p['id'] == i)}
                             for i in connected_input_ids],
            get_available_ports=lambda: list(input_ports),
        )
        cfg = SimpleNamespace(midi=SimpleNamespace(
            midi_input_exclude=list(exclude),
            midi_output_exclude=[],
            midi_passthrough=[],
        ))
        return SimpleNamespace(backend=backend, midi_input=midi_input, config=cfg)

    def _call(self, stub):
        return StrummerWebSocketServer._get_midi_devices_data(stub)

    def test_loopback_detected_when_input_name_matches_output(self):
        stub = self._stub(
            output_name='Sketchatone:Sketchatone 128:0',
            input_ports=[
                {'id': 0, 'name': 'Midi Through:Midi Through Port-0 14:0'},
                {'id': 1, 'name': 'Sketchatone:Sketchatone 128:0'},
            ],
            connected_input_ids=[0, 1],
        )
        data = self._call(stub)
        assert data['loopbackInputPortIds'] == [1]

    def test_no_loopback_when_names_differ(self):
        stub = self._stub(
            output_name='Sketchatone:Sketchatone 128:0',
            input_ports=[{'id': 0, 'name': 'IAC Driver Bus 1'}],
            connected_input_ids=[0],
        )
        data = self._call(stub)
        assert data['loopbackInputPortIds'] == []

    def test_no_loopback_when_matching_input_not_connected(self):
        stub = self._stub(
            output_name='Sketchatone:Sketchatone 128:0',
            input_ports=[{'id': 0, 'name': 'Sketchatone:Sketchatone 128:0'}],
            connected_input_ids=[],  # port exists but not connected
        )
        data = self._call(stub)
        assert data['loopbackInputPortIds'] == []

    def test_no_loopback_when_no_output(self):
        stub = self._stub(
            output_name=None,
            input_ports=[{'id': 0, 'name': 'Sketchatone'}],
            connected_input_ids=[0],
        )
        data = self._call(stub)
        assert data['loopbackInputPortIds'] == []
