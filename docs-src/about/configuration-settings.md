---
title: How to Configure
description: Understanding Sketchatone's configuration files and settings
---

# How to Configure

This document describes Sketchatone's configuration system and all available settings.

## MIDI Channel Indexing

**Important:** MIDI channels use the standard **1-16** numbering (matching MIDI hardware) in all user-facing interfaces:

- **CLI arguments** (e.g., `--channel`): Use **1-16**
- **Configuration files** (JSON): Use **1-16**
- **CLI display output**: Shows **1-16**

Example: To use MIDI channel 1, specify `--channel 1` in CLI, or set `"midi_channel": 1` in config files.

*Note: Internally, the code uses 0-15 (MIDI protocol), but this conversion is handled automatically.*

## Configuration Methods

Sketchatone can be configured via the **[Web Dashboard](/about/dashboard/)** (live, visual interface) or **JSON configuration files** (version-controlled, headless). Changes made in the dashboard apply immediately, while JSON file changes require a restart.

### Editing the full configuration in the web dashboard

In the dashboard's configuration controls, select the **pencil (Edit configuration)**
to open the full-page editor in place of the dashboard, toolbar and panels.
The **Filename** field is at the top. Choose **Save filename** to rename the current
file separately from applying JSON; a confirmed rename preserves your JSON draft.
**Back to dashboard** returns to the normal view and asks before discarding unsaved
JSON or filename edits. Navigation and editing are blocked while Apply or rename
is pending. New, Import and Export remain available on the normal dashboard.
The textarea contains the current full configuration, not tablet device definitions.
Every input is checked for JSON syntax and supported structure, including nested
types, arrays, known fields, enums and common numeric ranges. Errors appear inline;
invalid drafts are never sent to the server.

**Apply** sends one complete replacement to the backend server.
The server validates again using its configuration loader, refreshes musical settings,
notes, action rules, pitch/harmonic context, MIDI routing and throttle, and autosaves
the currently loaded file. Omitted settings reset to server defaults; this is not a
merge. MIDI backend/JACK options, message delay, device selection and listening ports
require a server restart. Apply reports success or failure explicitly; write failures
leave the running configuration unchanged.

Incoming broadcasts do not overwrite your draft. If another client changes the
configuration, or a different file is loaded/renamed externally, Apply is blocked to prevent
overwriting newer state or the wrong file. Copy any edits you want to keep and choose
**Reset to current**, then reapply them. A lost connection or acknowledgement timeout
means the outcome is unknown: reconnect and inspect/reset to the current configuration
before retrying. Older servers without editor support disable Apply. Mock previews
apply in memory only and do not save a file. This editor is web-only, not part of
the native Kivy UI.

Filename saving reports confirmed success or explicit server errors when supported.
Existing servers confirm a rename via the updated configuration broadcast; if no
confirmation arrives, the editor reports an unknown outcome after a timeout rather
than assuming it succeeded. Reconnect and inspect the current filename before retrying.

The WebSocket protocol uses `apply-config` with `requestId`, `configName`,
`baseConfig` (the original snapshot) and `config` (the replacement). It returns
`apply-config-result` with `data: {requestId, success, message?, error?}`.
The server rejects stale base snapshots and file identity mismatches. Existing
path-based `update-config` controls are unchanged.

---

## Configuration Files

Sketchatone uses two types of configuration files:

### 1. Tablet Configuration

Defines how to read HID data from your graphics tablet. These files are typically provided in `public/configs/` and matched automatically based on USB vendor/product IDs.

**Example:** `xp-pen-deco-640.json`

```json
{
  "name": "XP Pen Deco 640",
  "vendorId": "0x28bd",
  "productId": "0x2904",
  "capabilities": {
    "hasPressure": true,
    "pressureLevels": 16384,
    "hasTilt": true
  },
  "byteCodeMappings": { ... }
}
```

### 2. Strummer Configuration

Defines musical settings, parameter mappings, and MIDI backend options.

**Example:** `strummer-config.json`

```json
{
  "strumming": {
    "chord": "Am",
    "midi_channel": 1
  },
  "note_velocity": {
    "control": "pressure",
    "min": 0,
    "max": 127
  },
  "midi": {
    "midi_output_backend": "rtmidi",
    "midi_output_id": 2
  }
}
```

## Configuration Presets

You can create multiple JSON configuration files for different use cases and switch between them:

### Use Cases for Multiple Configurations

**Song-Specific Settings:**
```
configs/
  ballad.json       # Slow, expressive, wide pitch bend
  rock.json         # Fast, aggressive, minimal bend
  jazz.json         # Complex chords, note repeater
  drums.json        # Strum release for percussive hits
```

**Instrument-Specific Settings:**
```
configs/
  piano.json        # Velocity-sensitive, no pitch bend
  strings.json      # Pitch bend on Y-axis, legato
  synth-lead.json   # Aggressive bend, short notes
```

### Switching Configurations

**Via Dashboard:**
1. Click "Load Configuration"
2. Select JSON file
3. Settings apply immediately

**Via Command Line:**
```bash
python -m sketchatone.cli.server -c configs/ballad.json
```

**Via File System (Raspberry Pi):**
```bash
# Copy preset to active config location
cp /opt/sketchatone/configs/presets/rock.json /opt/sketchatone/configs/config.json
sudo systemctl restart sketchatone
```

### Creating Presets

1. **Configure in dashboard** - Adjust all settings visually
2. **Export configuration** - Click "Export Configuration" button
3. **Save with descriptive name** - e.g., `my-song-verse.json`
4. **Version control** - Commit to git for tracking changes

---

## Configuration Sections

| Section | Purpose |
|---------|---------|
| `strumming` | Core strummer settings (chord, notes, channel) |
| `note_velocity` | Velocity parameter mapping |
| `note_duration` | Duration parameter mapping |
| `pitch_bend` | Pitch bend parameter mapping |
| `strum_release` | Release trigger settings (drum sounds on pen lift) |
| `action_rules` | Button-to-action mappings (stylus & tablet buttons) |
| `pitch` | Shared starting offset and default octave |
| `harmonicContext` | Chord-mode starting root and mode |
| `chordProgressions` | Chord progressions (required for progression actions) |
| `chordModes` | Positional chord-mode layouts (required for chord-mode actions) |
| `keyboard` | Keyboard input mappings (optional) |
| `midi` | MIDI backend settings (ports, backend selection, JACK config) |
| `server` | Server settings (HTTP/HTTPS/WS/WSS ports) |

---

# Configuration Settings Reference

## Parameter Mappings

Parameter mappings control how tablet inputs (pressure, tilt, position) map to musical parameters.

### Common Structure

All parameter mappings (`note_duration`, `pitch_bend`, `note_velocity`) share this structure:

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `min` | number | 0.0 | Minimum output value |
| `max` | number | 1.0 | Maximum output value |
| `multiplier` | number | 1.0 | Scale factor applied to output |
| `curve` | number | 1.0 | Response curve (1.0=linear, >1=exponential) |
| `spread` | string | "direct" | How input maps to output range |
| `control` | string | "none" | Input source |
| `default` | number | 0.5 | Value when control is "none" |

### Control Sources

| Value | Description |
|-------|-------------|
| `"pressure"` | Pen pressure (0-1) |
| `"tiltX"` | Pen tilt X axis |
| `"tiltY"` | Pen tilt Y axis |
| `"tiltXY"` | Combined tilt magnitude |
| `"xaxis"` | X position (normalized 0-1) |
| `"yaxis"` | Y position (normalized 0-1) |
| `"velocity"` | Movement velocity |
| `"none"` | No control (use default value) |

### Spread Types

| Value | Description |
|-------|-------------|
| `"direct"` | Linear: 0→min, 1→max |
| `"inverse"` | Inverse: 0→max, 1→min |
| `"central"` | Central: 0.5→center, edges→min/max |
| `"none"` | No spread, use default |

---

## strumming

Core strumming configuration.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `pressure_threshold` | number | 0.1 | Minimum pressure to trigger strum |
| `pressure_buffer_size` | number | 10 | Number of pressure samples to buffer before triggering the initial note (see below) |
| `midi_channel` | number\|null | null | MIDI channel (1-16), null for channel 1 (default) |
| `initial_notes` | string[] | ["C4","E4","G4"] | List of note strings |
| `chord` | string\|null | null | Chord notation (e.g., "Am", "Gmaj7") |
| `upper_note_spread` | number | 3 | Notes to add above chord |
| `lower_note_spread` | number | 3 | Notes to add below chord |
| `invert_x` | boolean | false | Invert X axis for left-handed use |

### Pressure Buffer Size

The `pressure_buffer_size` setting controls how many pressure samples are collected before the first note of a strum fires. The velocity of that note is based on the **peak pressure** seen during the buffer window.

A larger buffer gives the pressure sensor more time to register the full force of a pen strike, resulting in more accurate and louder velocity on taps and initial strum contact. However, it also introduces a small amount of latency before the first note sounds (each sample is roughly 10ms at typical tablet report rates).

If the pen is lifted before the buffer fills (a quick tap), the note fires immediately on release using the peak pressure from whatever samples were collected. This means quick taps are never silently dropped regardless of buffer size.

| Buffer Size | Approx. Latency | Best For |
|-------------|-----------------|----------|
| 2-5 | ~20-50ms | Minimal latency, lower initial velocity |
| 10 (default) | ~100ms | Good balance of responsiveness and velocity |
| 15-40 | ~150-400ms | Maximum velocity accuracy, noticeable latency |

---

## strum_release

Strum release feature - triggers a MIDI note when pen is lifted.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `active` | boolean | false | Whether strum release is enabled |
| `midi_note` | number | 38 | MIDI note to send on release (38 = snare) |
| `midi_channel` | number\|null | null | MIDI channel (null = same as strumming) |
| `max_duration` | number | 0.25 | Maximum duration of release note (seconds) |
| `velocity_multiplier` | number | 1.0 | Scale factor for release velocity |

**Use case:** Trigger drum sounds (e.g., snare) when lifting the pen after a strum.

---

## action_rules

Button-to-action mapping configuration. Maps tablet buttons and stylus buttons to actions.

### Structure

| Property | Type | Description |
|----------|------|-------------|
| `button_names` | object | Human-readable names for buttons |
| `rules` | array | Individual button-to-action mappings |
| `groups` | array | Button groups (collections of buttons) |
| `group_rules` | array | Actions assigned to button groups |
| `startup_rules` | array | Actions that execute on startup |

### Button IDs

| Button ID | Description |
|-----------|-------------|
| `button:primary` | Primary stylus button |
| `button:secondary` | Secondary stylus button |
| `button:1` through `button:N` | Tablet hardware buttons |

### Action Rule Format

```json
{
  "id": "unique-id",
  "name": "Human Readable Name",
  "button": "button:primary",
  "action": "toggle-transpose",
  "trigger": "press"
}
```

### Available Actions

| Action | Description | Parameters |
|--------|-------------|------------|
| `toggle-transpose` | Toggle shared pitch offset between 0 and semitones | `semitones` (number, default: 12) |
| `toggle-repeater` | Toggle note repeater on/off | `pressureMultiplier` (number), `frequencyMultiplier` (number) |
| `transpose` | Add semitones to shared pitch offset (cumulative) | `semitones` (number) |
| `set-chord` | Set chord | Chord notation string |
| `set-strum-notes` | Set specific notes | Array of note strings |

**Note:** Transpose and repeater state is managed entirely by the Actions system. The `note_repeater` and `transpose` config sections that may appear in older config files are **ignored** by the CLI/server. Use `action_rules` to configure these features instead. Transpose is now a shared pitch offset — see `pitch` and `harmonicContext` below.

### Group Rule Format

Used for chord progressions and chord modes bound to a group of buttons:

```json
{
  "id": "chord-progression-rule",
  "name": "C Major Pop Progression",
  "group_id": "chord-buttons",
  "trigger": "press",
  "action": {
    "type": "chord-progression",
    "progression": "c-major-pop"
  }
}
```

| Group Action Type | Properties |
|-------------------|------------|
| `chord-progression` | `progression` (string, required), `octave` (number, optional — defaults to `pitch.startingOctave`) |
| `chord-mode` | None — root, mode, and octave are resolved from `harmonicContext` and `pitch` at press time |

See **[Action Rules](/about/action-rules/)** for complete action documentation.

---

## chordProgressions

Define chord progressions that can be used in action rules. **Required** if using chord progression actions.

Starting in v0.3.0, chord progressions are no longer hardcoded. All progressions must be defined in the configuration file. The `public/configs/default.json` includes standard progressions (pop, jazz, blues, gospel, etc.) that you can copy or customize.

### Format

```json
{
  "chordProgressions": {
    "progression-name": ["Chord1", "Chord2", "Chord3", ...],
    "another-progression": ["Am", "F", "C", "G"]
  }
}
```

### Example

```json
{
  "chordProgressions": {
    "my-song-verse": ["Am", "F", "C", "G"],
    "my-song-chorus": ["C", "G", "Am", "F"],
    "my-jazz-tune": ["Cmaj7", "Am7", "Dm7", "G7"],
    "c-major-pop": ["C", "G", "Am", "F"],
    "blues-e": ["E7", "A7", "B7"]
  }
}
```

### Usage

Reference custom progressions by name in action rules:

```json
{
  "action_rules": {
    "group_rules": [
      {
        "id": "verse-progression",
        "name": "Verse",
        "group_id": "chord-buttons",
        "trigger": "press",
        "action": {
          "type": "chord-progression",
          "progression": "my-song-verse"
        }
      }
    ]
  }
}
```

**Notes:**
- Progression names can be any string
- Each progression is an array of chord notation strings
- See **[Chords & Progressions](/about/chords-and-progressions/)** for supported chord notation
- If no progressions are defined and you use chord progression actions, those actions will fail
- The default config file (`public/configs/default.json`) includes standard progressions you can use as a reference

---

## pitch

Shared starting values for the runtime pitch state. Every chord-setting action applies the current offset at MIDI output and uses the default octave when it doesn't supply its own.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `startingOffset` | number | `0` | Initial transpose offset (semitones). Mutated by `transpose` and `toggle-transpose`. |
| `startingOctave` | number | `4` | Default octave for chord-setting actions (`chord-progression`, `chord-mode`, `set-chord`). |

```json
{
  "strummer": {
    "pitch": {
      "startingOffset": 0,
      "startingOctave": 4
    }
  }
}
```

---

## harmonicContext

Starting values for the chord-mode harmonic context. Consumed by `chord-mode` group actions; other action types ignore it.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `startingRoot` | string | `"C"` | Tonal root. Use `#` for sharps (`"F#"`) and `b` for flats (`"Bb"`) — a flat root selects flat-preferred spelling for the resulting chord names. |
| `startingMode` | string | `"major"` | Name of a mode defined in `chordModes`. |

```json
{
  "strummer": {
    "harmonicContext": {
      "startingRoot": "C",
      "startingMode": "major"
    }
  }
}
```

---

## chordModes

Positional chord-mode layouts. Each mode is an array of 9 entries, one per button, with numeric `degree`, semitone `alteration`, named `quality`, `extension`, and optional `display` label. Required if any group rule uses `type: "chord-mode"`. See **[Chord Modes](/about/chord-modes/)** for the full schema and layout conventions.

```json
{
  "strummer": {
    "chordModes": {
      "major": [
        { "degree": "vi",   "quality": "m"   },
        { "degree": "ii",   "quality": "m"   },
        { "degree": "V/V",  "quality": "7"   },
        { "degree": "IV",   "quality": ""    },
        { "degree": "I",    "quality": ""    },
        { "degree": "bVII", "quality": ""    },
        { "degree": "iii",  "quality": "m"   },
        { "degree": "V",    "quality": ""    },
        { "degree": "vii",  "quality": "dim" }
      ]
    }
  }
}
```

---

## keyboard

Keyboard input configuration for testing without physical tablet hardware. Maps computer keyboard keys to tablet button actions.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `enabled` | boolean | false | Whether keyboard input is enabled |

When enabled, computer keyboard keys emit `key:<char>` events (e.g. `key:1`, `key:q`) that can be used as triggers in `action_rules`. This lets you map keyboard keys to chord changes or other actions without physical tablet hardware.

### Platform Notes

- **macOS**: Requires Accessibility permissions or sudo
- **Linux**: Requires root or input group membership
- **Windows**: Should work without special permissions

### Use Cases

- **Testing without tablet**: Develop and test action rules without physical hardware
- **Hardware-free demos**: Show Sketchatone functionality without tablet
- **Development mode**: Combined with `--dev-mode` flag to run entirely without tablet

**Example:**
```json
{
  "keyboard": {
    "enabled": true
  },
  "action_rules": {
    "rules": [
      { "trigger": "key:1", "on": "press", "action": { "type": "chord", "chord": "Am" } },
      { "trigger": "key:2", "on": "press", "action": { "type": "chord", "chord": "C" } },
      { "trigger": "key:3", "on": "press", "action": { "type": "chord", "chord": "G" } },
      { "trigger": "key:4", "on": "press", "action": { "type": "chord", "chord": "F" } }
    ]
  }
}
```

With this configuration, pressing keys `1`–`4` on your computer keyboard switches chords directly via `action_rules`.

---

## midi

MIDI backend configuration.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `midi_output_backend` | string | "rtmidi" | Backend: "rtmidi" (ALSA) or "jack" |
| `midi_output_id` | number\|string\|null | null | Output port (index or name) |
| `midi_input_id` | number\|string\|array\|null | null | Input port (index, name, or array of ports) |
| `midi_input_exclude` | string[] | [...] | Port name patterns to exclude from input |
| `jack_client_name` | string | "sketchatone" | JACK client name |
| `jack_auto_connect` | string\|null | "chain0" | JACK auto-connect target |
| `default_note_duration` | number | 1.5 | Default note duration (seconds) |
| `midi_inter_message_delay` | number | 0 | Delay between MIDI messages (seconds) |

### midi_output_backend

Selects which MIDI system to use:

- **`"rtmidi"`** (default): Uses ALSA on Linux, CoreMIDI on macOS, Windows MIDI on Windows. Best for general use.
- **`"jack"`**: Uses JACK Audio Connection Kit. Required for Zynthian and other JACK-based systems. Only available in Python server.

### midi_output_id and midi_input_id

MIDI port selection supports multiple formats:

- **`null`** (default): Auto-select first available port for output; auto-connect all ports for input
- **Port index** (number): `0`, `1`, `2`, etc.
- **Port name** (string): Full or partial port name, e.g., `"USB MIDI"`, `"IAC Driver"`
- **Array of ports** (input only): `[0, 2]` or `["Keyboard 1", "Keyboard 2"]` to connect multiple input devices
- **Empty array** (input only): `[]` explicitly disables MIDI input

### jack_client_name

Name used when registering with JACK Audio Connection Kit. Default is `"sketchatone"`.

**Example:**
```json
"midi": {
  "midi_output_backend": "jack",
  "jack_client_name": "my-strummer"
}
```

### jack_auto_connect

JACK auto-connect mode determines how Sketchatone connects to other JACK clients:

- **`"chain0"`** (default): Auto-connect to first available MIDI device in JACK graph
- **`null`**: Disable auto-connect (manually connect via JACK patchbay)
- **Port name**: Connect to specific JACK port, e.g., `"ZynMidiRouter:midi_in"`

**Note:** Only used when `midi_output_backend` is `"jack"`.

### MIDI Device Detection

After connecting or disconnecting a MIDI device:

- **Via Dashboard:** Click the "Refresh Devices" button to update the device list
- **Via CLI:** Restart the server to detect new devices

### midi_inter_message_delay

Adds a delay (in seconds) between consecutive MIDI messages to prevent buffer overflow on some hardware synthesizers during rapid strumming.

**When to use:**
- Set to `0.002` (2ms) if notes stick or sustain indefinitely during busy strumming on Raspberry Pi with direct USB connections
- Set to `0.02` (20ms) for particularly slow hardware synths
- Particularly useful with direct USB MIDI connections to hardware synths with slow CPUs (e.g., Roland Juno DS on Raspberry Pi)
- Works with both RtMidi (ALSA) and JACK backends

**Example:**
```json
"midi": {
  "midi_inter_message_delay": 0.002
}
```

**Note:** This adds latency to MIDI output. Only use if experiencing stuck notes.

---

## server

Server configuration.

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `device` | string | "devices" | Device config directory path |
| `http_port` | number\|null | null | HTTP server port (null = disabled) |
| `https_port` | number\|null | null | HTTPS server port (null = disabled) |
| `ws_port` | number\|null | null | WebSocket server port (null = disabled) |
| `wss_port` | number\|null | null | Secure WebSocket port (null = disabled) |
| `ws_message_throttle` | number | 150 | WebSocket throttle interval (ms) |
| `device_finding_poll_interval` | number\|null | null | Device poll interval (ms) |

### HTTPS and WSS Support

HTTPS and secure WebSocket (WSS) provide encrypted access to the web dashboard and its live connection. They do not provide internet connectivity or control whether a phone uses Wi-Fi or cellular data.

**HTTPS Configuration:**
```json
{
  "server": {
    "http_port": 3000,
    "https_port": 443,
    "ws_port": 8081,
    "wss_port": 8082
  }
}
```

**SSL Certificates:**
- Self-signed certificates are automatically generated on first run
- Stored in `~/.sketchatone/ssl/` (user install) or `/opt/sketchatone/ssl/` (system install)
- Valid for 10 years
- Browser warnings are expected (self-signed)

**Local-only networks:**
Sketchatone serves application files without intercepting operating-system connectivity checks or reporting that an isolated network has internet access. Whether a phone keeps cellular internet active alongside a local Wi-Fi connection depends on the phone and its network settings.

**Use Cases:**
- **Raspberry Pi WiFi Hotspot**: Access the dashboard over a hotspot configured by the operating system
- **Development**: Use HTTP/WS only (simpler, no certificate warnings)
- **Encrypted access**: Use HTTPS/WSS when secure browser connections are needed

**Note:**
- Setting ports to `null` disables that server
- HTTPS can use port 443 or a custom port; self-signed certificates require browser trust regardless of port
- WSS requires a separate port from WS (both can run simultaneously)

## Device networking (separate file)

Networking is not a `server` or musical-preset property. The Python web server
reads it only when started with `--network-config PATH`; the packaged webapp
service uses `/etc/sketchatone/network.json`. The file may initially be absent:
source/manual launches default to management off when it is absent. Fresh Pi
package installs create it with management enabled, import saved autoconnecting
WPA/WPA2 personal/open Wi-Fi networks, and select always-on startup. The active
network is first, followed by descending NetworkManager autoconnect priority.
The fallback defaults are SSID **Sketchatone**, public password **sketchatone**,
and address `192.168.50.1/24`. Change the password in **System > Networking**.
An empty list starts the hotspot immediately. Upgrades preserve existing files
and startup choices, including disabled management.

Example device configuration:

```json
{
  "enabled": true,
  "wifi": {
    "enabled": true,
    "interface": "wlan0",
    "connectionTimeout": 15,
    "reconnectGrace": 10,
    "networks": [
      {
        "id": "home",
        "ssid": "Home WiFi",
        "hidden": false,
        "password": "replace-with-home-password"
      },
      {
        "id": "phone",
        "ssid": "My Phone",
        "hidden": false,
        "password": "replace-with-phone-hotspot-password"
      }
    ],
    "hotspot": {
      "ssid": "Sketchatone",
      "password": "replace-with-device-password",
      "address": "192.168.50.1/24"
    }
  },
  "usb": {
    "enabled": true
  },
  "bluetooth": {
    "enabled": false
  }
}
```

List order defines priority. Each Wi-Fi connection attempt has a bounded timeout.
Success means obtaining a usable IP address, not proving internet connectivity.
If all configured networks fail, the manager activates its own hotspot. A lost
Wi-Fi connection gets a reconnect grace period before trying the list again.
Fallback hotspot mode stays stable until explicitly reapplied; it does not
repeatedly disconnect clients to search for networks.

USB tethering is independent of Wi-Fi selection. It manages only USB-backed
Ethernet interfaces, not the Pi's USB MIDI gadget. Phone permissions and tethering
must be enabled on the phone. It does not guarantee dashboard reachability from
every phone model.

### Optional Bluetooth dashboard connection

`bluetooth.enabled` defaults to `false` and is independent of the top-level
`enabled` switch (which manages Wi-Fi/USB). Enable it in **System > Networking**
and explicitly Apply. Wi-Fi, hotspot recovery, and WebSockets remain available.
These settings stay in the private device file, not musical presets.

The Python Linux backend uses the Pi 4's built-in BLE radio through BlueZ.
Bluetooth starts separately from the instrument; startup failures appear in
Networking status and server logs rather than preventing MIDI/tablet startup.
If appliance boot trimming disabled Bluetooth hardware, restoring it requires
a reboot. Only Bluetooth-specific trimming is restored.
Every enabled Bluetooth startup also runs `rfkill unblock bluetooth` before
powering on the adapter, clearing saved OS software blocks without unblocking
Wi-Fi. Hardware blocks cannot be overridden. Failure to clear a software block
is reported in Networking status and server logs; MIDI/tablet startup continues.

The dashboard offers **Connect Bluetooth** when the browser exposes Web Bluetooth
in a secure context. Use Android Chrome with trusted HTTPS, or localhost during
development. Safari/iPhone and browsers without the API do not show the option.
Browser capability, not the user-agent string, determines availability.
BLE access is intentionally open once enabled: no OS pairing, trusted-device
list, pairing agent, pairing window, or password is required. One connected
Bluetooth peer per Pi adapter is supported.

**Any nearby device can read live data and use all dashboard commands, including
network configuration and service administration. BLE link encryption is not
required, so data and commands may travel unencrypted.** Browser device permission
is not server authentication. HTTPS protects downloading the web app, not BLE
traffic. Disable Bluetooth when not needed. Application authentication/passwords
are not implemented.

The Pi package installs BlueZ (5.66 or newer), `rfkill`, and the Python Bluetooth extra.
For a source installation on Linux, install BlueZ, `rfkill`, and
`python -m pip install -e '.[bluetooth]'` from `python/` inside your virtual
environment. The service needs permission to access BlueZ's system D-Bus;
the packaged Pi service runs as root. Source installations also need permission
to change Bluetooth's rfkill state.

Enable BLE, reboot if Networking reports it is required, then tap **Connect
Bluetooth** in the web app and select Sketchatone. No terminal commands or OS
Bluetooth Settings are needed to pair a phone. Browser permission prompts still
apply. Wi-Fi is not needed to establish or reuse a BLE connection after enabling
the feature.

When upgrading an older paired-only BLE server, restart the updated Python
backend so BlueZ re-registers the open GATT characteristics. Updating only the
hosted web app does not change the Pi's pairing policy. Existing OS bonds do not
need to be removed; a never-paired phone can also connect.

BLE carries the existing dashboard commands and event messages, including live
tablet/strum visualizations. It does not carry audio, serve HTML, or replace the
Pi's local MIDI engine. Load the web app from a trusted HTTPS host reachable on
your phone before connecting. An already loaded page can continue over BLE after
leaving Wi-Fi, but reloading a Pi-hosted page still requires network access to
the Pi; offline caching is not provided.

Messages are fragmented according to the negotiated ATT payload size, with
ordered writes, bounded queues, and incomplete-transfer detection. Reconnection
uses the selected device without reopening the chooser; manually disconnecting
cancels retries. Visualization smoothness and added Bluetooth boot time must be
measured on the actual Pi/phone; neither a fixed frame rate nor latency is guaranteed.

### Wi-Fi/USB prerequisites

Linux NetworkManager must be installed and running. The Pi package installs it
and enables it during fresh provisioning; manual launches must arrange it.
Only Sketchatone's own connection profiles are created/updated. Explicitly connecting the selected
Wi-Fi interface can replace its current connection, so use a dedicated appliance
and keep a recovery route. Management off means no new connection attempts;
it does not uninstall or disable the operating system's network stack.

Network settings are applied at service startup or through the Network panel's
explicit Apply action. Direct file edits take effect on restart. When disabled,
the manager leaves networking alone. In USB-triggered autostart mode, management
only runs while the Sketchatone service is running; select always-on for boot-time
access without a tablet.

The settings file and temporary credential files use owner-only permissions.
Passwords supplied in JSON are plaintext secrets: do not commit or serve this
file. Browser responses redact passwords and report `passwordSet` instead.
Omitting a password preserves the stored credential for that network's stable
`id`; changing the `id` creates a distinct saved-network entry. The fallback
hotspot must have a valid password. Set a known hotspot password before relying
on it for headless recovery; replace the public fresh-install password before
using untrusted networks. Musical preset save/load/import/export never
contains this device configuration.
