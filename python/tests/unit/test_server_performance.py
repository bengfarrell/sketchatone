import asyncio
import json
from unittest.mock import MagicMock

import pytest

from sketchatone.cli.server import StrummerWebSocketServer
from sketchatone.models import MidiStrummerConfig
from sketchatone.models.action_rules import ActionRulesConfig
from sketchatone.strummer.actions import Actions
from sketchatone.strummer.strummer import Strummer


def make_server():
    server = StrummerWebSocketServer.__new__(StrummerWebSocketServer)
    server.config = MidiStrummerConfig()
    server.config.strummer.strumming.lower_note_spread = 0
    server.config.strummer.strumming.upper_note_spread = 0
    server.config.strummer.action_rules = ActionRulesConfig.from_dict({
        'groups': [{'id': 'chords', 'name': 'Chords', 'buttons': ['key:1', 'key:2']}],
        'groupRules': [{'id': 'chord-rule', 'groupId': 'chords', 'trigger': 'hold',
                        'action': {'type': 'chord-mode'}}],
    })
    server.config.strummer.chord_modes = {
        'major': [{'degree': 1, 'alteration': 0, 'quality': 'major', 'extension': 'none', 'display': 'I'}],
        'minor': [{'degree': 1, 'alteration': 0, 'quality': 'minor', 'extension': 'none', 'display': 'i'}],
    }
    server.strummer = Strummer()
    server.actions = Actions(server.config, server.strummer,
                             chord_progressions={'pop': ['F', 'G']},
                             chord_modes=server.config.strummer.chord_modes)
    server.actions.set_action_rules_config(server.config.strummer.action_rules)
    server._persist_config_to_file = MagicMock()
    server.broadcast_config = MagicMock()
    return server


def message(server, data):
    asyncio.run(server._handle_client_message(MagicMock(), json.dumps(data)))


def test_web_click_executes_configured_action_and_broadcasts_feedback():
    server = make_server()
    events = []
    listener = events.append
    server.actions.on('action_executed', listener)
    message(server, {'type': 'trigger-button', 'button': 'key:1', 'trigger': 'hold'})
    assert [note.notation for note in server.strummer.notes] == ['C', 'E', 'G']
    assert events[0]['button'] == 'key:1'
    assert events[0]['trigger'] == 'hold'
    assert events[0]['rule_id'] == 'chord-rule'


def test_root_mode_pitch_and_progression_updates_change_runtime_state():
    server = make_server()
    message(server, {'type': 'update-config', 'path': 'strummer.harmonicContext',
                     'value': {'startingRoot': 'G', 'startingMode': 'minor'}})
    message(server, {'type': 'update-config', 'path': 'strummer.pitch',
                     'value': {'startingOctave': 4, 'startingOffset': 12}})
    assert server.actions.get_pitch_offset() == 12
    message(server, {'type': 'trigger-button', 'button': 'key:1', 'trigger': 'hold'})
    assert [note.notation for note in server.strummer.notes] == ['G', 'A#', 'D']
    message(server, {'type': 'update-config', 'path': 'strummer.actionRules', 'value': {
        'groups': [{'id': 'chords', 'name': 'Chords', 'buttons': ['key:1', 'key:2']}],
        'groupRules': [{'id': 'chord-rule', 'groupId': 'chords', 'trigger': 'hold',
                        'action': {'type': 'chord-progression', 'progression': 'pop'}}],
    }})
    message(server, {'type': 'trigger-button', 'button': 'key:2', 'trigger': 'hold'})
    assert [note.notation for note in server.strummer.notes] == ['G', 'B', 'D']
    assert server._persist_config_to_file.call_count == 3


@pytest.mark.parametrize('button,trigger', [
    ('key:missing', 'hold'), ('key:1', 'press'), ('key:1', 'invalid'), (1, 'hold'),
])
def test_invalid_web_triggers_are_reported_without_executing(button, trigger, capsys):
    server = make_server()
    events = []
    listener = events.append
    server.actions.on('action_executed', listener)
    message(server, {'type': 'trigger-button', 'button': button, 'trigger': trigger})
    assert events == []
    assert 'Invalid or unconfigured button trigger' in capsys.readouterr().out
