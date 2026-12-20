---
title: Changelog
description: Release notes and version history
---

# Changelog

## v0.4.1

### Raspberry Pi Installation and Appliance Setup

- **OLED setup from the configuration menu**: Configure OLED through numbered option 4 in `sketchatone-configure`; the unified bundle installer retains its matching optional package without installing display dependencies. `--with-oled` remains supported for scripted installs
- **Guided OLED setup**: The OLED menu installs/enables the optional add-on, explicitly confirms I2C enablement through `raspi-config`, and reports when a reboot is needed without rebooting automatically. Disable and status/journal options manage only the OLED service
- **Deferred configuration reboots**: USB MIDI gadget and native UI setup defer reboot prompts when launched from configuration menus, so multiple steps can be completed in one session. Reboot is the last numbered option in both menus and requires confirmation; quitting never reboots. Standalone helpers retain their existing optional reboot prompts
- **Focused configuration menu**: Remove the informational Device networking entry and native UI launcher from the main menu. OLED is option 4 and Reboot is option 5; networking remains in System > Networking, and native UI configuration remains available through `sudo sketchatone-ui-configure`
- **Numeric keypad group order**: tiny fix for buttons 8 and 9 which were swapped in the default.json configuration file

## v0.4.0

### Dashboard Views

- **Matching navigation routes**: Perform, Strum, System, Controls, Chords, and Panels open `/perform`, `/strum-settings`, `/system`, `/actions`, `/chords`, and `/panels`. The top-level Strum label is shortened from Strum Settings without changing its URL. Both servers support direct loading, reload, and browser history; missing assets still return 404. The legacy panel dashboard moves from `/` to `/panels`, and navigation preserves the shared connection and query parameters, including `?mock=1`
- **One-shot same-host startup**: On page load, check once for `ws://<page-host>:8081` over HTTP or `wss://<page-host>:8082` over HTTPS, including direct loads of `/panels`. Failed checks or a five-second timeout reveal manual connection controls without further automatic startup retries. Successful connections retain normal reconnection behavior
- **Connection-first entry route**: Once connected from `/` or `/index.html`, replace the entry URL with `/perform` while preserving query parameters and the URL fragment, without adding a browser-history entry. Explicit routes stay on their requested view; later disconnects do not change the route
- **Disconnected onboarding**: Top-level links and the compact navigation menu are dimmed and disabled while disconnected. The new views show a connection message, WebSocket URL field, and Connect button in the body, with Enter-key connection support. Interactive content returns when connected; the footer retains its statuses and paging rather than becoming a connection form
- **Independent Perform view**: A panel-free chord view renders the first configured chord-mode or chord-progression group in its saved button order, with list, two-column, and three-column layouts and live input/action highlights. Harmonics/Progressions switching and progression selection update the selected group through the backend's configuration API; fixed progressions wrap across its buttons and preserve octave overrides
- **Live Perform controls**: Chord buttons respond to mouse, touch, and keyboard activation alongside physical buttons and keys, using the same configured actions on both Python and Node.js servers. Root, progression, and harmonic-mode controls update the system and reapply the last selected chord immediately, including its brief action highlight. A numeric octave display with decrement/increment buttons transposes the system from octave 0 through 8 while preserving semitone offsets and progression octave overrides
- **System-aware appearance**: The new views follow the device's light/dark preference until the user chooses a saved override with the header's sun/moon button. Their locally scoped Spectrum theme and saved preference are independent of the legacy panel dashboard; storage failures are reported without disabling theme changes
- **Live connection footer**: Show backend connection, page host, MIDI output/input, tablet connection, and active configuration. Responsive layouts expand from two to four to six status items with paging on narrower screens; long values retain full tooltips, and backend-dependent statuses become unavailable after disconnecting
- **System route**: `/system` contains MIDI, Networking, and Diagnostics tabs. MIDI combines device connections and the live input monitor/input-mode control in one scrollable view, preserving existing handlers and configuration. Networking retains its explicitly confirmed Apply workflow. Diagnostics replaces the top-level Test section with Pad, Stylus, and Events views; both levels of tabs stay fixed while content scrolls. The separate `/test`, `/midi`, and `/network` routes have been removed
- **Manual USB rescan**: Rescan USB Devices is available above every System tab, with progress, completion, and error feedback. Restart enabled keyboard/numpad listeners after unplugging and reconnecting a device, check disconnected tablets, and refresh the MIDI device list without reopening MIDI connections or changing saved selections. Prevent duplicate readers and overlapping scans, clear stale held-key state without triggering release actions, and retain tablet keyboard-interface filtering. No new automatic device polling is enabled; existing tablet polling settings are unchanged
- **Controls section**: The former top-level Actions section is now Controls, retaining `/actions`. It groups Actions, Groups, and Device Buttons behind tabs, preserving unsaved drafts across tabs and reusing existing configuration handlers with fixed tab controls
- **Chords section**: New top-level Chords navigation at `/chords` contains Progressions and Harmonics, moved out of Controls to shorten both tab rows. Existing editors, saved configuration, and shared Perform/action lists are unchanged; drafts and selected tabs survive switching between Controls and Chords
- **Harmonic chord lists**: A compact editor manages the existing root-relative chord modes with degree, accidental, quality, compatible extension, optional label/spelling, and ordered chord controls. Update edits a list; Save as copies it without breaking references. Overwrite/delete require confirmation, and current/starting modes and the final list are protected from deletion
- **Default harmonic configuration fix**: Convert all 45 positions in `public/configs/default.json` across major, minor, jazz, blues, and power modes to numeric degree, explicit alteration, named quality, extension, and display label. Preserve slot order and labels, explicitly encode minor-scale alterations and secondary dominants, and prevent the new resolver from treating the bundled chords as unassigned
- **Compact device inputs**: Device Buttons uses a minimal Spectrum detection toolbar, server-reported listening status, and labeled tablet-button/key lists with inline naming and individual delete controls. Lists stack on phones and use a 24px gutter on wider screens; clearing a list requires confirmation. Existing detection and configuration handlers are unchanged
- **Clearer Groups**: Group summaries show input counts and numbered membership with quiet edit/delete controls. A full-width name field and compact Spectrum checkbox grid replace the cramped editor; selection order is explicit and existing unavailable inputs remain editable. Both Spectrum and original group editors support Up/Down controls and drag-and-drop handles with insertion indicators for reordering inputs; Save applies the draft and Cancel discards it
- **Refined Actions**: Readable rule summaries distinguish button, group, and startup mappings while preserving activity feedback. The mobile editor pairs short fields, gives long selectors and names full width, and groups parameters with 24px column gutters and 48px controls, without changing targets, triggers, action serialization, or the original dashboard
- **Minimal progression editor**: Chord Progressions replaces its button wall with Root, Quality, and Extension pickers, a compact library/name toolbar, and removable sequence chips. Mobile controls avoid horizontal scrolling while preserving create, edit, rename, load, and delete behavior; overwriting another saved progression requires confirmation
- **Spectrum controls throughout the new views**: Reused editors and settings forms opt into Spectrum buttons, pickers, text/number fields, checkboxes, switches, labels, feedback, workflow icons, and confirmation dialogs. The original dashboard retains its legacy presentation; live handlers, numeric units, networking staging, and draft preservation are unchanged
- **Compact navigation hierarchy**: Top-level routes use quiet desktop links and a labeled current-section menu on mobile. View switching uses Spectrum underline text tabs at every size. The shorter header and fixed, 48px-minimum navigation preserve space for content without losing drafts or the shared connection
- **Scrollable mobile subnavigation**: Text tabs replace secondary dropdowns in the strip below the header, with wider spacing between items. Scroll arrows and reserved side gutters are removed to give labels the full width. Controls, Chords, and System fit on narrow phones; Strum retains contained touch/trackpad and keyboard scrolling where needed. Active tabs stay visible when resizing, and unsaved drafts are preserved
- **Consistent mobile Perform navigation**: Harmonics/Progressions remains an underline tab pair on phone-sized screens, matching desktop and retaining the separate layout control and configuration-acknowledged mode changes
- **Perform layout correction**: Root and progression controls remain below the full-width chord mappings, outside the scrolling mapping panel, on both mobile and desktop
- **Cleaner curve settings**: Note Velocity, Note Duration, and Pitch Bend omit redundant label/control metadata beneath their graphs in Strum Settings, retaining field labels and the original dashboard presentation
- **Mobile curve layout**: Strum Settings reserves space for Picker focus rings to prevent horizontal scrolling and trims diagram whitespace and form gaps so the three curve views fit ordinary phone heights. Short screens retain vertical scrolling rather than clipping controls or shrinking touch targets
- **Combined strum Settings**: Strum Settings and Strum Release are combined into a single Settings tab, alongside Velocity, Duration, and Pitch Bend. Shorter curve tabs retain explicit "Note velocity controlled by", "Note duration controlled by", and "Pitch bend controlled by" selector labels. Release controls appear below the main settings with their own heading and enable/disable button, reusing existing configuration handlers
- **Two-column mobile strum controls**: The Settings tab pairs its main fields on mobile and its release fields in two columns. Settings forms reserve space for Picker focus rings to avoid horizontal scrolling while preserving the original dashboard layout
- **Mode-specific strum controls**: Selecting Slide in the Settings Mode picker reveals the existing slide and conditional modulation/CC controls in place of strum-specific fields, retaining MIDI Channel, Reverse Direction, saved values, and the mobile two-column layout
- **Clearly grouped common settings**: MIDI Channel and Reverse Direction sit above Mode, followed by a divider with extra vertical breathing room and the selected mode's controls, without a visible group heading. Standard 48px Spectrum fields preserve touch targets and keep the grouped mobile layout compact
- **Consistent column separation**: Two-column controls throughout the new views use a 24px horizontal gap for clearer visual grouping, without changing vertical spacing or the original dashboard layout
- **Refined live strum rail**: Perform's fixed-height visualizer uses a quiet Spectrum surface, clear note labels and positive pluck feedback, and an accent-colored hollow-hover/filled-contact indicator that responds to pressure. Edge-safe positioning and reduced-motion support preserve the compact mobile layout and existing live data behavior
- **Lighter diagrams**: Velocity, duration, and pitch-bend response curves use thin, non-scaling strokes, quieter axes, normalized input labels, and outlined live markers. Pad and stylus diagnostics share fine outlines and accent feedback, with compact diagram heights and no changes to touch controls or the original dashboard styling
- **Constant-response curve fix**: Equal minimum and maximum output values now render a finite flat curve and live marker instead of dividing by zero
- **Functional mock Perform preview**: Mock previews include major, minor, and jazz layouts with a labeled 3x3 keypad and use the real Actions engine for chord selection, root/mode/progression changes, and pitch transposition. USB rescan feedback explicitly identifies the preview without claiming to scan hardware

### Raspberry Pi Installation and Appliance Setup

- **Unified release bundle**: One Pi bundle and installer replace the separate web and native UI release variants. Install the headless core by default, select `--with-ui` for the native display add-on or `--with-oled` for the OLED add-on, and use `--appliance` for guided appliance setup. Display options can be combined
- **Shared Python runtime**: Core and UI packages share `/opt/sketchatone/venv`, built with the OS's Python 3.11 or newer. The initial appliance target is 64-bit Raspberry Pi OS Lite Bookworm; installation leaves OS-managed Python packages untouched and stops on required dependency failures
- **Fresh dashboard assets and preserved presets**: Core packaging rebuilds the web dashboard before creating the package. Locally edited presets are preserved across upgrades, and legacy standalone UI presets are backed up separately
- **Same-version and OLED upgrades**: The bundle installer reinstalls selected same-version packages so refreshed files reach the Pi. An already-installed OLED add-on is automatically included in upgrades even without `--with-oled`, while preserving its enabled/disabled startup choice
- **Guided appliance profile**: `sudo sketchatone-configure --appliance` configures always-on startup and offers USB MIDI gadget mode, boot trimming, and optional native UI autostart. Existing OS networking and `/etc/sketchatone/network.json` are preserved; setup changes require confirmation and boot changes defer reboot
- **Tablet device setup fixes**: Device permissions and USB-triggered startup rules now use the bundled OpenTabletDriver definitions while retaining custom legacy definitions. USB MIDI gadget setup writes the correct camelCase MIDI configuration keys and supports `--yes` and `--no-reboot`
- **Fresh-install Wi-Fi recovery**: Pi packages install NetworkManager, enable managed Wi-Fi and always-on startup, and import saved autoconnecting personal/open networks, preferring the active one. If none connect, the device provides `Sketchatone` Wi-Fi with public default password `sketchatone` and dashboard address `192.168.50.1` on port 80. Change the password in System > Networking. Existing settings and startup modes are preserved on upgrades, including disabled management

### Device Networking

- **Bluetooth radio restoration**: Clear Bluetooth software blocks automatically before enabled BLE startup without unblocking Wi-Fi. Include `rfkill` in Pi packages, preserve unrelated boot trimming, and report restoration failures in Networking status and server logs
- **Open BLE access**: Remove pre-pairing, trusted-device, and authenticated-encryption requirements so Android Chrome can connect without OS Settings, a Pi pairing agent, or Wi-Fi setup for each client. Bluetooth still defaults off and accepts one connected peer per adapter. Nearby devices can access all dashboard commands without a password or required BLE link encryption; see the configuration documentation for access details. Runtime status shows concise connection messages. Restart the updated Pi backend to replace the old GATT policy; changing only the web build is insufficient
- **Optional BLE dashboard transport**: Enable Bluetooth independently of Wi-Fi/USB in System > Networking on the Python Linux backend. Supported secure-context browsers offer Connect Bluetooth using capability detection rather than Safari/user-agent exclusion. Preserve existing dashboard commands, live events, and Wi-Fi/WebSocket recovery; negotiate ATT frame size, bound queues, detect incomplete transfers, and reconnect to the selected device. Bluetooth starts independently of MIDI/tablet processing, and its status/errors are reported in Networking. Safari/iPhone remains unsupported; the web app itself still requires an accessible trusted HTTPS host
- **Network dashboard panel**: Configure an ordered Wi-Fi list, per-network connection timeout, password-protected fallback hotspot, and independent USB phone tethering. Includes form and JSON editing, connection status, and explicit confirmation before applying changes
- **NetworkManager integration**: The Python server accepts `--network-config PATH`; the packaged service uses `/etc/sketchatone/network.json`. Fresh Pi installs provision Wi-Fi recovery automatically; source/manual launches remain opt-in. Linux NetworkManager and suitable permissions are required
- **Separate private settings**: Network credentials are stored in a restricted device file, redacted from browser responses, and excluded from musical presets and exports. Revision checks reject stale edits, and concurrent applies are blocked
- **Connection recovery**: Wi-Fi failures fall back to the configured hotspot. A stable hotspot remains available until an explicit apply/retry rather than periodically disconnecting users to scan; USB tethering can coexist with Wi-Fi
- **Dashboard reconnection**: Network settings are saved and acknowledged before the transition starts. The browser extends its reconnect window during changes that may disconnect it; users may need to join the new network and reopen the Pi's address
- **Backend scope**: Managed networking is Python-only on Linux. The Node.js server explicitly reports it as unsupported. These controls do not add user authentication and are intended for trusted networks

### Native UI and Service Lifecycle

- **Attach to an existing backend**: `sketchatone-ui --connect ws://HOST:PORT` (or `wss://`) connects without starting or stopping a backend process. Attach mode retries service outages with backoff and does not replay edits made while disconnected; standalone source launches remain supported
- **Shared-service UI add-on**: The packaged native UI connects to the core service using its configured WebSocket port, with `SKETCHATONE_UI_URL` or `--connect` overrides. It shares presets and backend state instead of launching a second MIDI/tablet process
- **Explicit display autostart**: Installing the UI does not enable display autostart. Enabling it requires always-on backend mode; migration updates only existing managed launchers, and removal leaves the core service, device rules, and presets intact
- **Shared display endpoint resolution**: Packaged UI and OLED launchers share a validated local WebSocket-port resolver for `/opt/sketchatone/configs/config.json`, with a missing-config fallback to port 8081 and explicit `--connect` or environment-variable overrides. Invalid service configuration is reported rather than silently ignored

### Optional OLED Status Display

- **Read-only SSD1306 client**: `sketchatone-oled` drives a 128x64 I2C OLED independently of Kivy, showing the current chord with live pitch offset, tablet connection, and the Pi's first eligible IPv4 address. It attaches to the existing backend without opening the tablet, creating MIDI ports, or changing presets; ambiguous chords use a bass-first interpretation and unrecognized pitch sets show their notes
- **OLED harmonic context**: Four status rows retain tablet/IP information while adding the Perform view's octave control value. Chord mode also shows the transposed harmonic root and the chord entry's configured `display` label verbatim, without generated numerals or appended quality suffixes; live chord selections disambiguate equivalent pitch sets. Missing/blank labels retain the plain chord readout. Fixed-progression octave overrides and transposition are reflected without treating lower-spread notes as the octave control
- **Bounded refresh and recovery**: Changed screen content redraws at most four times per second, and the IP address refreshes every ten seconds without internet access or managed networking. Backend outages clear stale musical/device state and reconnect with backoff. Hardware/access errors are logged and exit nonzero; shutdown clears the display without stopping the backend
- **Optional hardware dependencies**: OLED support uses the separate Python `[oled]` extra; core and native UI installs do not require it. I2C must already be enabled. CLI options configure the backend URL, bus, address, and normal/upside-down rotation; defaults are bus 1 and address `0x3C`. Wiring, permissions, installation, and troubleshooting are documented in the README
- **Independent OLED service**: `--with-oled` installs the exact-version `sketchatone-oled` add-on into the shared core environment and enables its root-run systemd service immediately and at boot on first installation. Existing local service overrides and later startup choices are preserved. Removal disables only the OLED service, leaving the core backend and shared environment intact; OLED startup is independent of native UI autostart

### Server Defaults and Documentation

- **Accurate initial tablet status**: The Python server's first status message reports whether a tablet client is actually attached, rather than treating a running backend as a connected tablet
- **Secure no-config defaults**: Python server launches without a config default to HTTPS on port 443 and WSS on port 8082, with HTTP and WS disabled unless explicitly enabled. Configured ports remain respected, and explicit `--ws-port` values take precedence
- **Removed connectivity-check responses**: The Python HTTP server no longer returns special success responses for phone connectivity-check endpoints. HTTPS is documented as encrypted dashboard access, not captive portal support
- **Runtime guidance**: Documentation now identifies Python as the primary desktop and appliance backend. Node.js remains a manually launched alternative for shared musical behavior and diagnostics, not the appliance runtime

### Regression Coverage

- **Dashboard and configuration coverage**: Add unit and browser coverage for routing/history, one-shot startup and manual fallback, navigation gating, footer paging, themes, responsive keyboard/touch navigation, editor drafts and confirmations, shared configuration updates, and all 45 default harmonic positions
- **Live controls and device recovery coverage**: Add unit and browser coverage for group arrows and drag-and-drop, live Perform controls and octave bounds, shared button-trigger transport, and System rescan feedback across screen sizes. Python and Node.js tests cover rescan lifecycle, duplicate-reader prevention, stale-key cleanup, partial failures, and preservation of MIDI connections; Linux unplug/replug recovery is exercised with simulated input devices
- **OLED and installer coverage**: Add in-memory display and real local WebSocket tests for chord/status updates, transposition, reconnect recovery, rendering, and shutdown, plus package/launcher tests for optional OLED selection, shared endpoint resolution, same-version upgrades, startup preservation, removal, and dependency failures

---

## v0.3.0

### Installation
- **Dropped choice of MIDI backend from install**: Given there was only one option needed to support Zynthian (the Jack backend), remove the installation choice
- **Interactive post-install menus**: `sudo sketchatone-configure` and `sudo sketchatone-ui-configure` cover autostart mode, USB MIDI gadget, and boot-time trimming in one place, replacing the need to run individual helper scripts
- **Removed blankslate dependency**: Python implementation now uses the bundled OpenTabletDriver-based tablet layer directly — no separate package install required

### Raspberry Pi Native UI (Kivy)

- **Native appliance UI**: New fullscreen Kivy dashboard designed for the 800×480 DSI touchscreen on Raspberry Pi 4. Replaces the Chromium kiosk workflow with a purpose-built native app
- **Subprocess bridge architecture**: The strummer server runs in its own Python process with its own GIL, connected to the UI over a local WebSocket. Kivy's render loop can no longer steal CPU from the HID reader thread
- **`sketchatone-ui` package**: New `.deb` installer (`create-deb-ui.sh`) for the native UI variant, separate from the headless server `.deb`
- **Hot reload for development**: Pass `--hot-reload` to rebuild the widget tree in place on save (via Kaki) while keeping the bridge, WebSocket, and HID reader alive across reloads
- **tty1 direct launch**: Boots straight to the dashboard via SDL2's kmsdrm backend — no Wayland compositor, saving ~6 s of boot time on Pi 4
- **Removed Chromium kiosk mode**: Superseded by the native UI

### Performance (Raspberry Pi)

- **GC tuning**: Raised cyclic GC thresholds (`10000, 500, 50` vs Python's default `700, 10, 10`) and added a cooperative idle scheduler that runs gen-0/gen-1 sweeps only during silence, preventing 100–300 ms GIL pauses from interrupting the HID reader during play
- **One-shot startup GC sweep**: Drains allocation from imports and config parsing before the first strum arrives, preventing a ~285 ms hitch on first play
- **15 fps Kivy render cap**: Default changed from Kivy's 60 fps to 15 fps, freeing significant CPU on the Pi for the audio path. Configurable via `--fps`
- **Single-panel event dispatch**: Only the currently visible dashboard panel receives high-frequency `tablet` and `strum` callbacks. Previously all panels were subscribed simultaneously, multiplying render work by the number of panels
- **`--shell` diagnostic mode**: Runs a blank 1 fps Kivy window alongside the server subprocess with no UI panels loaded, for isolating whether stutters come from Kivy rendering or the server/OS layer
- **Performance logging**: Set `SKETCHATONE_STRUM_PERF=1` to enable a per-30-second `[PERF]` summary covering tablet gap, HID read times, GC pauses, and strum path timings. See **[Performance](/about/performance/)** for details
- **USB autosuspend prevention**: udev rules now include per-tablet `power/autosuspend_delay_ms=-1` entries to prevent the kernel from suspending the HID device between strums

### OpenTabletDriver Integration

- **Bundled tablet definitions**: ~340 device definitions across 25+ manufacturers (Huion, XP-Pen, Wacom, Gaomon, Parblo, UGEE, and more) sourced from the OpenTabletDriver project, replacing the blankslate dependency
- **LGPL compliance**: LGPL v3 license text bundled alongside the configs; project `LICENSE` updated with a third-party notices section. See **[OpenTabletDriver](/about/open-tablet-driver/)**
- **Huion H640P support**: Added device config for the Huion Inspiroy H640P

### Bug Fixes

- **Pitch bend spurious PB=-1.0** (Python and Node.js): Fixed a bug where lifting the pen out of proximity caused the pitch bend to snap to -1.0. Pen `state="none"` (out-of-range) events now skip pitch bend processing in both `server.ts`, `midi-strummer.ts`, and the Python equivalents
- **Repeated button fire**: Buttons that are held down no longer repeatedly fire on every tablet event — only the initial press triggers the action
- **Chord change config saving**: Simple chord changes no longer trigger a full config file write, halving allocation cost per strum and reducing GC pressure

### Custom Chord Progressions

- **Visual chord progression creator** (Node.js/Dashboard): New UI component for creating and managing chord progressions with root note selection, accidentals, qualities, and extensions
- **Config-based progressions**: Both Node.js and Python now use configuration file for chord progressions instead of hardcoded presets
- **Removed hardcoded presets**: Chord progressions are now defined entirely in the config file (`chordProgressions` section), providing full flexibility for users
- **Default progressions included**: The default config file includes all standard progressions (pop, jazz, blues, gospel, etc.) previously hardcoded

### Chord Modes (Harmonic Layouts)

- **Positional keypad layouts** (`chordModes` config): New system for assigning each button a fixed **harmonic function** (Roman-numeral scale degree) rather than a specific chord, so the physical gesture for a progression stays the same across keys and songs. A separate transpose control determines the actual root. See **[Chord Modes](/about/chord-modes/)**
- **3×3 layout convention**: Tonic (I) at button 5, dominant (V) at button 8, so 8→5 is always tension-to-resolution regardless of key; I–V–vi–IV is always the 5→8→1→4 gesture
- **Bundled modes**: `major`, `minor`, and `jazz` layouts included in the default config, each defined as 9 `{ degree, quality }` entries (one per button)
- **Chord Mode Performance panel** (Node.js dashboard): New UI panel for playing/practicing with the current chord mode, plus a transpose control
- **Chord Mode Performance panel** (Python native UI): Mirror of the web panel — shows the active chord grid and highlights the last-pressed cell, fully live with transpose and mode changes
- **`cycle-chord-mode` action**: Assign any button or key to step forward or backward through all configured chord modes (`major → minor → jazz → …`). Direction is configurable (Next / Previous) in both the web and Python action editors
- **Mode strip in Chord Mode panels**: Both the web and Python chord mode panels now display a row of pills for every configured mode, with the currently active mode highlighted — so the player always knows what mode they are in and what's available
- **Shared harmonic context** (`strummer.harmonicContext` + `strummer.pitch`): Root, mode, and default octave are now centralized on the strummer config instead of being duplicated on each chord-mode group action. Multiple chord-mode or chord-progression groups share a single harmonic context, and `transpose` mutates the shared offset so every strummed note — chord mode, progression, or explicit chord — shifts consistently. See **[Action Rules → Pitch and Harmonic Context](/about/action-rules/#pitch-and-harmonic-context)**
- **Full parity**: Identical implementation in Python and Node.js

### Bug Fixes (Chord Mode / Action Rules)

- **Python chord mode panel transpose**: Transposing now correctly updates the chord mode panel — it reads the live `harmonicContextMode` runtime value from the server broadcast rather than the static `startingMode` from config
- **Python action editor missing keys**: Keyboard key entries (`key:X`) now appear in the button dropdown when adding or editing a single button action, matching the behaviour already present in the group button selector
- **Python chord mode panel button labels**: Fixed button labels in the chord mode performance grid — previously showed raw numpad indices; now shows the actual mapped button/key identifier (e.g. `7`, `numpad0`, `c`)
- **Web chord mode panel button labels**: Same fix — labels are now derived from the group's actual `buttons` array instead of a hardcoded numpad sequence
- **Safer configuration updates**: Config files are now written atomically while preserving existing permissions, ownership, and symlinks. Device button and key edits are converted to their typed config models and can be renamed, deleted, or cleared safely

### Keyboard Input Support

- **Computer keyboard as button controller**: Map computer keyboard keys to tablet button actions for testing and development without physical tablet hardware
- **Configurable key mappings**: Define keyboard-to-button mappings in config file (`keyboard.mappings` section)
- **Full parity**: Identical implementation in both Node.js and Python
- **Event simulation**: Keyboard events emit synthetic tablet events for full integration with action rules system

### HTTPS Support

- **HTTPS server**: HTTPS support alongside HTTP for encrypted web dashboard access (both Python and Node.js)
- **Self-signed certificates**: Automatic generation and storage of SSL certificates in `~/.sketchatone/ssl/` or `/opt/sketchatone/ssl/`
- **Secure WebSocket (WSS)**: WSS (WebSocket Secure) support on separate port for encrypted connections (both Python and Node.js)
- **Configuration**: New `https_port` and `wss_port` settings in server config

### Development Mode

- **Tablet-optional operation**: Run server without physical tablet connected using `--dev-mode` flag
- **Testing without hardware**: Test button actions, MIDI output, and keyboard input without tablet
- **Graceful degradation**: Server handles missing tablet device and continues running other features

### MIDI Improvements

- **MIDI Octave Standardization** (Critical Fix): Fixed critical MIDI octave calculation bug affecting all note output
  - **C4 = MIDI note 60** is now the immutable standard across the entire codebase (matching General MIDI specification)
  - Fixed Python implementation where C4 was incorrectly mapped to MIDI note 48 (one octave too low)
  - Fixed TypeScript implementation where middle C calculation was inconsistent
  - All chords, scales, and note calculations now use the correct octave mapping
  - Added comprehensive unit tests (643 tests total) to prevent future regressions
  - **Impact**: All MIDI output is now one octave higher than in previous versions. Users may need to adjust their configurations
- **Expanded MIDI Test Coverage**: Comprehensive test suite for MIDI configuration and channel routing
  - 24 unit tests per language (100% parity between TypeScript and Python)
  - Configuration option tests: channel assignment, dynamic channel switching, inter-message delay, device monitoring
  - Channel routing edge case tests: rapid channel switching, per-channel active note tracking, multi-channel scheduled notes
  - Mock backends updated to accept all `MidiBackendOptions` for consistent testing
- **MIDI Passthrough**: Forward MIDI messages from input devices directly to output devices in real-time, allowing a MIDI keyboard to control both Sketchatone and external devices (e.g., MPC One+) simultaneously
  - Full parity between Python and Node.js implementations
  - Supports both RtMidi and JACK backends (Python only has JACK)
  - Minimal latency - messages forwarded before note processing
  - Configure via UI toggle for each input device when output is connected
  - Hot-swapping support - automatically re-registers on device changes
- **ALSA Client Leak Fix** (Python): Fixed critical ALSA sequencer client leak in RtMidi backend that caused MIDI failure after ~100 port queries on Raspberry Pi
  - Added explicit cleanup with `try/finally` blocks and `.delete()` calls
  - Prevents "Cannot create RtMidi input object" errors during long-running sessions
- **Multiple input ports**: Support for connecting to multiple MIDI input ports simultaneously (array of port IDs)
- **Explicit input disable**: Empty array explicitly disables all MIDI inputs
- **Enhanced JACK support** (Python): Improved JACK MIDI input implementation
- **Better port exclusion**: Improved logic for excluding internal ports to prevent feedback loops
- **Scale-based MIDI input modes** (`midi.inputMode`): The strummer strings can now be driven from held MIDI notes in three new ways, in addition to the existing `direct` (held notes map 1:1 to strings). Selectable from the dashboard MIDI panel on both the Node.js web UI and the Kivy Pi UI. See **[Scales & MIDI-Driven Mode](/about/scales-and-midi-driven-mode/#midi-input-mode)**
  - `majorScale` — lowest held note is the root of a major scale
  - `minorScale` — lowest held note is the root of a natural minor scale
  - `autoScale` — 1 held note → neutral scale (`[1, 2, 4, 5]`); 2 held notes → major or minor scale inferred from the interval (minor 3rd → minor); 3+ notes → falls back to `direct`

### Server Management

- **Service restart support**: New "Restart Service" button in Server Settings panel to restart systemd service from UI
- **Server settings panel**: New dashboard panel for configuring MIDI backend and HTTP/HTTPS/WS/WSS ports
- **Runtime backend switching**: Change MIDI backend (ALSA/JACK) through UI (requires service restart)
- **Configuration UI**: All server-level settings now accessible through the dashboard

### Improved Shutdown

- **Better cleanup**: More reliable resource cleanup on shutdown in both Python and Node.js
- **Proper server termination**: HTTP, HTTPS, WebSocket, and WSS servers all shut down gracefully with timeouts
- **No hanging shutdowns**: Added 2-second timeouts to all server close operations to prevent process hangs
- **MIDI port cleanup**: Proper closing of MIDI connections
- **Keyboard listener cleanup**: Keyboard input handlers are properly removed on shutdown

### Configuration Changes

- **New `keyboard` section**: Optional configuration for keyboard input mappings
- **New `https_port` setting**: HTTPS server port for encrypted dashboard access (default: 443)
- **New `wss_port` setting**: Secure WebSocket port (default: 8082)
- **Allow new system config**: Add a service restart button which works for systemctl as we add UI config for HTTP(s) and web socket ports as well as MIDI backend (restart for these to take effect after saving)
- **Removed sample configs**: Consolidated to single `public/configs/default.json` with all settings
- **Add JSON editing and validation**: Config editor now supports JSON editing with validation and error reporting
### Breaking Changes

- **Chord progressions required in config**: Old configs without `chordProgressions` section will have no progressions available. Users must add chord progressions to their config files (see `public/configs/default.json` for examples)
- **Removed sample config files**: Users should use `public/configs/default.json` as a template
- **Removed choice of MIDI backend from install**: Given there was only one option needed to support Zynthian (the Jack backend), remove the installation choice and allow it to be configurable in UI (or JSON as always)
- **Group actions no longer carry `root`, `mode`, or `octave` for chord mode**: Existing `chord-mode` group rules with those fields will have them silently dropped on load. To preserve a non-default starting key, move the values to `strummer.harmonicContext.startingRoot` / `startingMode` and `strummer.pitch.startingOctave`. `chord-progression` group actions still accept an optional `octave` override; when omitted, it defaults to `strummer.pitch.startingOctave` (previously hardcoded `4`)

### Strumming Improvements

- **Parameter-mapping humanization**: Added optional curve-proportional randomization to mapped values. Noise is zero at the neutral centre, increases toward the range edges, and is disabled by default
- **Hover-to-mute strumming**: Added the opt-in `strumming.hoverMute` setting to send note-off when hovering over a ringing string
---

## v0.2.0

### Strumming Improvements

- **Configurable pressure buffer size** (`pressure_buffer_size`): Controls how many pressure samples are collected before the initial note fires. A larger buffer gives the pressure sensor more time to register strike force, producing louder and more consistent velocity on taps and initial strum contact. Configurable via the dashboard UI or config file (default: 10, range: 2-40).
- **Peak pressure velocity**: The initial note velocity is now based on the highest pressure seen during the buffer window, rather than the last sample. This prevents velocity from dropping on quick hard taps where pressure peaks early then declines.
- **Tap-on-release**: If the pen is lifted before the pressure buffer fills (a quick tap), the note fires immediately on release using the peak pressure from whatever samples were collected. Quick taps are never silently dropped regardless of buffer size.
- **Fixed tiltXY calculation** (Python): The combined tilt value used for note duration control now uses the correct magnitude formula (`sqrt(tiltX² + tiltY²)`) matching the Node.js implementation, instead of a simple average that produced shorter durations.

### Shutdown Fixes

- **Graceful shutdown reliability**: Fixed an issue where the process would hang on Ctrl+C or `systemctl stop`. The signal handler no longer calls blocking cleanup from the signal context — instead it cancels asyncio tasks and lets the event loop's `finally` block handle cleanup in the correct order.
- **WebSocket shutdown timeout**: Added 2-second timeouts to WebSocket client close and server `wait_closed()` calls to prevent hanging when clients disconnect uncleanly.
- **Note scheduler shutdown**: The `NoteScheduler` thread (`daemon=False`) is now explicitly stopped during shutdown, preventing the process from blocking on exit.
- **systemd `TimeoutStopSec`**: Added `TimeoutStopSec=10` to both ALSA and Zynthian service files so systemd force-kills after 10 seconds instead of the default 90.

### MIDI Device Management

- **Removed automatic device monitoring**: Background MIDI port scanning has been replaced with manual refresh via the dashboard UI. This eliminates race conditions and reduces system complexity.
- **Manual device refresh**: New "Refresh Devices" button in the dashboard for updating the MIDI device list.
- **Removed "omni mode"**: Removed Omnimode, or sending notes on all MIDI channels. There was some weird behavior on Python that made the strum sound bad, and it's not clear we actually need this feature anyway. It'll be a future improvement if we do
### Bug Fixes

- **MIDI channel off-by-one**: Standardized MIDI channels to be 0-indexed internally and 1-indexed in user-facing config files and UI.
- **XP Deco button handling**: Fixed button handling in Blankslate for the XP Deco tablet.
- **Removed button names feature**: Removed custom button naming from action rules configuration. Button labels now use system defaults.
