import { describe, expect, it, vi } from 'vitest';
import { StrummerWebSocketServer } from '../../src/cli/server.js';
import { MidiStrummerConfig } from '../../src/models/midi-strummer-config.js';
import { Actions } from '../../src/core/actions.js';
import { Strummer } from '../../src/core/strummer.js';
import { ActionRulesConfig } from '../../src/models/action-rules.js';

function server() {
  const config = new MidiStrummerConfig();
  config.strummer.actionRules = new ActionRulesConfig({
    groups: [{ id: 'chords', name: 'Chords', buttons: ['key:1', 'key:2'] }],
    groupRules: [{ id: 'chords-rule', groupId: 'chords', trigger: 'release', action: { type: 'chord-mode' } }],
  });
  config.strummer.chordModes = {
    major: [{ degree: 1, alteration: 0, quality: 'major', extension: 'none', display: 'I' }],
    minor: [{ degree: 1, alteration: 0, quality: 'minor', extension: 'none', display: 'i' }],
  };
  const strummer = new Strummer();
  const actions = new Actions({}, strummer, { pop: ['F', 'G'] }, config.strummer.chordModes);
  actions.setActionRulesConfig(config.strummer.actionRules);
  const instance = {
    config, strummer, actions, setupNotes: vi.fn(), persistConfigToFile: vi.fn(), broadcastConfig: vi.fn(),
  };
  Object.setPrototypeOf(instance, StrummerWebSocketServer.prototype);
  const call = (name: string, ...args: unknown[]) => Reflect.apply(
    Reflect.get(StrummerWebSocketServer.prototype, name), instance, args,
  );
  return { config, strummer, actions, call };
}

describe('Node performance controls', () => {
  it('executes web clicks using the same configured trigger and broadcasts the action', () => {
    const { strummer, actions, call } = server();
    const event = vi.fn();
    actions.on('action_executed', event);
    call('handleTriggerButton', { button: 'key:1', trigger: 'release' });
    expect(strummer.notes.map(note => note.notation)).toEqual(['C', 'E', 'G']);
    expect(event).toHaveBeenCalledWith(expect.objectContaining({
      action: 'set-chord-from-mode', button: 'key:1', trigger: 'release', ruleId: 'chords-rule',
    }));
  });

  it('updates runtime root, mode, pitch and progression through the configuration API', () => {
    const { config, strummer, actions, call } = server();
    call('handleConfigUpdate', 'strummer.harmonicContext', { startingRoot: 'G', startingMode: 'minor' });
    expect(actions.getHarmonicContext()).toMatchObject({ root: 'G', mode: 'minor' });
    call('handleConfigUpdate', 'strummer.pitch', { startingOctave: 4, startingOffset: 12 });
    expect(actions.getPitchOffset()).toBe(12);
    call('handleTriggerButton', { button: 'key:1', trigger: 'release' });
    expect(strummer.notes.map(note => note.notation)).toEqual(['G', 'A#', 'D']);
    call('handleConfigUpdate', 'strummer.actionRules', {
      ...config.strummer.actionRules.toDict(),
      groupRules: [{ id: 'chords-rule', groupId: 'chords', trigger: 'release',
        action: { type: 'chord-progression', progression: 'pop' } }],
    });
    call('handleTriggerButton', { button: 'key:2', trigger: 'release' });
    expect(strummer.notes.map(note => note.notation)).toEqual(['G', 'B', 'D']);
  });

  it.each([
    { button: 'key:missing', trigger: 'release' },
    { button: 'key:1', trigger: 'press' },
    { button: 'key:1', trigger: 'invalid' },
    { button: 1, trigger: 'release' },
  ])('reports invalid or unconfigured triggers without executing: %j', message => {
    const { actions, call } = server();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const event = vi.fn();
    actions.on('action_executed', event);
    call('handleTriggerButton', message);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Invalid or unconfigured'), message);
    expect(event).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
