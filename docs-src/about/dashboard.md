---
title: Web Dashboard
description: Configure and monitor Sketchatone in real-time with the web interface
---

# Web Dashboard

The Sketchatone web dashboard provides a visual interface for configuring and monitoring your tablet in real-time. Musical settings generally take effect immediately. Server ports require a restart, and device networking uses a separate explicit Apply action.

## Accessing the Dashboard

### macOS App

The macOS app automatically opens the dashboard in your browser when launched.

**Default URL:** `http://localhost:8080`

### From Source (Development)

Start the server:

```bash
python -m sketchatone.cli.server
```

Then open your browser to `http://localhost:8080`

### Mock Preview (UI Design)

Run `npm run dev` from the repository root and open
`http://localhost:3000/?mock=1` to preview Perform without a backend or tablet.
Use `/panels?mock=1` for the original panel dashboard.
Mock mode supplies animated tablet and strum data, sample configuration, and
major, minor, and jazz chord-mode layouts with a labeled 3x3 keypad. Configuration
and network edits remain in memory and reset on reload.

### Perform, Strum, System, Controls, and Chords Views

Open `/perform` on the same server to show a separate, panel-free chord view
with a dedicated Sketchatone header and Perform/Strum/System/Controls/Chords/Panels navigation.
Each navigation link has a matching route: `/perform`,
`/strum-settings`, `/system`, `/actions`, and `/chords`. All five support direct loading,
reload, and browser back/forward; unused navigation placeholders are removed.
The original dashboard panels remain available at `/panels`, including direct
loading, reload, and browser back/forward. The Panels navigation entry opens that
view, and its Perform link returns to the new views without reconnecting. Switching sections
preserves the Perform chord layout.
Desktop route links use a quiet text treatment, with the current route emphasized.
Compact headers show the current section in a labeled menu, such as **System ▾**,
beside the theme button rather than repeating it beneath the logo.
Strum at `/strum-settings` contains Velocity, Duration, Pitch Bend, and
Settings tabs. These reuse the original curve visualizers and settings forms,
including their existing configuration update handlers. The curve selectors
are explicitly labeled "Note velocity controlled by", "Note duration controlled by",
and "Pitch bend controlled by". Settings combines the
main mode/strumming controls and a separate Strum Release section below them,
with an enable/disable button and two-column release fields. Only the combined
content scrolls; navigation remains fixed. Choosing Slide in the Settings
Mode picker replaces strum-specific fields with slide pressure, pitch-bend, and
conditional pressure-modulation/CC controls. MIDI Channel and Reverse Direction
remain available in both modes, and each mode retains its configured values.
MIDI Channel and Reverse Direction sit at the top, with Mode underneath, followed by a generously
spaced divider and the mode-specific fields, without an additional visible group heading.
Tab selection is remembered while switching
sections. Only settings content scrolls; the tabs, header, and footer stay fixed.
Open `/system` directly or choose System in the navigation for MIDI, Networking,
and Diagnostics tabs. MIDI is the default tab, combining device selection,
refresh, passthrough, and loopback warnings with a MIDI Input section showing
live notes, connection status, source, and input mode. Device connections appear
above the input monitor in one scrollable view. Networking contains the existing
status, Wi-Fi/hotspot/USB and optional Bluetooth settings, Form/JSON editor, and explicitly confirmed
Apply workflow. Switching tabs preserves networking drafts without applying them.
Diagnostics replaces the former top-level Test section, with Pad, Stylus, and
Events views selected using Spectrum underline tabs. Pad reuses the original
tablet/string visualizer and X/Y/button readouts; Stylus reuses the stylus
tilt/pressure visualizer and readouts; Events reuses the live event display.
All three receive the existing connection's live data, and mock events are
identified as mock. The selected diagnostic view is remembered when switching
System tabs. Both levels of tabs, the header, and footer stay fixed; only System
content scrolls.
**Rescan USB Devices**, beside Diagnostics in the System tab toolbar (wrapping
below the tabs on narrow screens), restarts enabled
keyboard/numpad listeners and checks for a disconnected tablet. Use it after
unplugging and reconnecting a USB number pad; no reboot is needed. The button
shows scan progress and results, and prevents overlapping requests. Held-key
state is cleared without triggering musical release actions. Tablet keyboard
interfaces remain excluded to avoid duplicate express-key events.
The rescan also refreshes the MIDI device list, but does not reopen MIDI
connections or change saved selections. Use the MIDI device controls to
reconnect a MIDI port. No new automatic device polling is enabled; existing
tablet polling settings are unchanged. In mock mode, no hardware is scanned.
The separate `/test`, `/midi`, and `/network` routes have been removed.
The original MIDI and Network Settings panels remain available at `/panels`.
Shared navigation preserves the WebSocket or Bluetooth connection, theme preference, and
query parameters, including `?mock=1`. Browser back/forward and direct loading
work with both servers. Only tab content scrolls; tabs, header, and footer stay fixed.
When the backend is disconnected, top-level navigation is dimmed and disabled,
including the compact section menu. The new views show a connection message,
WebSocket server URL field, and Connect button in the body instead of their
interactive content. Enter a URL and click Connect or press Enter. The footer
keeps its status information and paging controls, marking backend-dependent
statuses unavailable while disconnected. Reconnecting restores the current view
and enables navigation.
On page load, the app checks once for a WebSocket server on the page's hostname:
HTTP uses `ws://<host>:8081`, and HTTPS uses `wss://<host>:8082`. While checking,
the body shows a connection-check message. If the attempt fails or takes more
than five seconds, the URL field appears without further automatic startup
retries. Manual connection controls and reconnection after a successful connection
remain available. This startup check also runs when opening `/panels` directly.
Supported browsers on a trusted HTTPS page also offer **Connect Bluetooth**.
Enable BLE on the Python Linux server in **System > Networking** first,
then disconnect the WebSocket and choose the Bluetooth
device. No OS pairing, pairing mode, or Wi-Fi connection is needed for BLE access
once enabled. Bluetooth is open: any nearby device can read live data and use all
dashboard controls, including network and service administration. There is no
password, and BLE link encryption is not required. Disable it when not needed.
In the new views, click the footer's backend connection status to
disconnect and choose another transport. Wi-Fi remains available, and the phone can retain cellular internet.
Safari does not support Web Bluetooth; unsupported browsers do not show the
button. Bluetooth carries control and live visualizations, not the web page
itself. Reloading still needs access to whichever HTTPS host serves the app.
Bluetooth reconnects to the selected device after a dropped link; Disconnect
cancels retries, and transport errors appear beside the connection controls.
Connection errors identify the failed step (device selection, GATT connection,
service/characteristic discovery, capability read, notification subscription, or
handshake), retain the original platform message, and suggest retrying or checking
browser permissions or the Pi's connection status. A platform message such as "Unsupported device" does not by
itself establish hardware incompatibility. The browser console retains the
original error for diagnosis.
After a successful Bluetooth handshake, the app remembers that device's browser
ID locally for the current origin. A later **Connect Bluetooth** click reconnects
to that permitted device, when the browser supports `getDevices()`, without
guessing between identical names. If saved permission is revoked, clear the site's
saved data to select a device again.
Browsers without `getDevices()` continue to use the chooser. There is no automatic
Bluetooth connection on page load. Failed choices do not replace the last
successful device. Connection errors include the selected device name/browser
ID, and the console logs that identity on success. IDs are browser/origin-specific,
not Bluetooth MAC addresses; changing host, port, profile, or clearing site data
can require selecting a device again.
Once connected from `/`, the
entry URL is replaced with `/perform`, preserving query parameters and avoiding
an extra browser-history entry. Explicit routes such as `/system` and `/panels`
stay on their requested view; a later disconnect does not change the route.
Controls opens the existing `/actions` URL with Actions, Groups, and Device Buttons
tabs, reusing the existing rule/group editors and button/key configuration and
detection handlers. Actions and Groups include Add and Back controls.
Chords at `/chords` contains **Progressions** and **Harmonics**, with Progressions
selected by default. These reuse the existing chord progression and harmonic list
editors and configuration handlers. Switching tabs or moving between Controls and
Chords preserves open editor drafts and selected tabs. Saved chord lists update
the same configuration used by action/group selectors and Perform.
The original dashboard panels remain available.
Actions presents button, group, and startup rules as readable summaries with
their targets, triggers, parameters, and live activity indicators. A quiet,
right-aligned Add Action button includes a plus icon. Quiet edit
and delete controls replace boxed icon buttons. Its editor pairs target type
and trigger, gives long input/action/name fields full width, and groups numeric,
text, and selection parameters behind a clear Parameters legend. Editing keeps
the rule's target type fixed; existing handlers and configuration shapes remain
unchanged.
Groups shows input counts and numbered membership summaries. The editor uses a
full-width name field and compact Spectrum checkboxes, with the selected input
order visible before saving. Existing bindings remain editable even when an
input is unavailable, and cancelling leaves the saved group unchanged.
Device Buttons uses a compact Start/Stop detection toolbar with server-reported
listening status. Tablet buttons and keyboard keys have separate labeled lists,
inline name editing, and individual delete controls. The lists stack on phones
and sit side by side with a 24px gutter on wider screens. Clearing an entire list
requires confirmation; name changes use the existing configuration handler.
Progressions replaces the button wall with Root, Quality, and Extension
pickers and an Add control. A compact saved-progression toolbar and adjacent
name/Save controls leave more space for the ordered, individually removable
chords. Save, update, rename, load, and delete use the existing configuration;
overwriting another saved progression requires confirmation.
Harmonics manages the existing `strummer.chordModes` lists rather than
fixed-note progressions. Select a list or choose New, set its name, and expand
Add a chord to choose a root-relative degree, accidental, quality, and compatible
extension. Optional labels and note spelling sit in a second disclosure.
Move chords up/down or remove them to set the playing order. Update changes
the selected list; Save as creates a copy and keeps the original name and
references intact. Overwriting another list and deleting a list require
confirmation. Lists used by the current or starting harmonic mode, and the final
remaining list, cannot be deleted. Saved changes feed the existing action
selectors and Perform configuration without changing the JSON schema.
Only the selected tab's content scrolls; the view navigation, header, and footer stay fixed.
On screens up to 800px wide, route navigation uses the labeled section menu to the
right of the theme button, keeping the smaller branded header on one row. The menu closes when
you select a section, click outside it, or press Escape. Escape returns focus to the
menu button. Desktop keeps inline links with real URLs, including support for
opening a route in a new tab. Ordinary navigation preserves the existing connection.
Sub-navigation uses Spectrum Tabs with an underline indicator and keyboard
arrow-key focus movement; Enter or Space activates the focused tab. The same text
tabs remain visible on phones, tablets, and desktop instead of becoming a second
dropdown. Long tab sets scroll horizontally within the navigation strip, with
no arrow buttons or reserved side gutters, so tabs use the full available width.
Tabs keep their wider spacing, and the page itself does not scroll sideways.
Controls, Chords, and System fit at 320px; Strum fits at 390px and still scrolls at 320px
using touch, trackpad, or keyboard navigation. On mobile, the strip sits
directly below the header on a subtle separate
surface. Perform retains Harmonics/Progressions tabs with its layout menu on the
right. Selected views and unsaved drafts survive resizing, and the active tab
stays in view. Navigation remains outside scrolling content, with at least
48px-high touch targets.
This view uses Adobe Spectrum Web Components inside a locally scoped theme
with Spectrum's large touch scale. It follows the device's light/dark preference
by default, including changes while the view is open. The header's quiet
sun/moon icon button switches to light/dark respectively and saves the choice in
this browser's local storage (`sketchatone-performance-theme`). Once chosen,
the saved preference takes precedence over the device setting. The button's
tooltip and accessible label describe the theme it will switch to. This
preference is independent of the original dashboard's theme.
View tabs, layout buttons, and footer
carets use Spectrum controls and workflow icons. Route links use Spectrum theme tokens.
Primary controls retain at least
48px-high touch targets as an intentional on-stage usability exception to the
standard large-scale component heights. Selected and quiet controls use Spectrum's
unmodified states, not a forced blue palette. Root/progression selectors use
Spectrum Pickers with menu items; mobile layout and section menus use Spectrum
Action Menus, including their standard keyboard, focus, dismissal, and overlay
behavior. Menu positioning and elevation are owned by Spectrum, not custom popovers.
The domain-specific chord grid, strum visualization, and footer use scoped
Spectrum surface, content, typography, spacing, and corner tokens. Active chords
use Spectrum's neutral selected surface/content pair. The rest of
the dashboard keeps its existing components and theme; no backend changes are
required.
Response curves use thin, non-scaling strokes, subdued axes, normalized input
endpoints, and an outlined live-value marker. Their stroke weights stay constant
on phones and desktop rather than growing with the diagram. Pad and stylus
diagnostics use matching fine outlines, quieter pressure rings, and accent-colored
position/tilt markers. Diagrams have compact height limits without shrinking the
touch controls; the original dashboard's visual treatment is retained.

The new routes also use Spectrum Buttons, Action Buttons, Pickers, Text Fields,
Number Fields, Checkboxes, Switches, Field Labels, and Help Text inside their
reused editors and settings panels. Labels are associated with their controls;
button-based choices support keyboard activation, and pickers use Spectrum's
standard overlays rather than custom dropdowns. Numeric values retain their
original units, limits, and optional-empty semantics. Form controls use the
large-scale XL size for touch interaction without overriding their internal styles.
Networking Apply and progression delete, clear, and overwrite confirmation use
Spectrum modal dialogs with focus restoration. Network changes remain staged,
and blank passwords still preserve saved credentials. Shared editor components
opt into Spectrum only in the new routes; the original dashboard keeps its
legacy controls. Musical graphs, chord tiles, diagnostic readouts, and connection
status displays remain domain-specific visualizations with Spectrum theme tokens.

The footer shows the backend connection, server IP/hostname used by the browser,
tablet connection, MIDI output and input connections, and current configuration.
Entries stay in a single row, centered in equal-width columns with labels above
their values. Screens below 768px show two items at a time; screens from 768px
show up to four, and screens from 1200px show all six. Left/right carets paginate
when needed and disappear when everything fits. Related pairs stay together:
connection and IP/host, MIDI out and MIDI in, then tablet and config.
Long values are truncated rather than wrapped, with their full text in tooltips.
Mock preview is explicitly labeled, and device connections are shown as
unavailable when the backend disconnects.
This view automatically connects to the backend and remains visible even if the
Chord Mode panel is hidden in the full dashboard. The original Chord Mode panel
is unchanged in the full dashboard at `/panels`.

Choose **List**, **2 columns**, or **3 columns** to arrange the chord tiles.
These right-aligned controls use icons with accessible labels and tooltips,
rather than visible text. Desktop shows all three buttons; screens up to 640px
wide show the current layout icon, which opens an icon-only menu. Selecting a
layout, clicking outside, pressing Escape, or resizing closes the menu.
The layout menu retains icon-only List / 2 columns / 3 columns items with accessible labels.
The selection is preserved when resizing between mobile and desktop.
These layout changes only affect the current browser view. Tiles follow the
button order in the group's config JSON, with each trigger key shown
in the upper-right corner. Only the chord list/grid scrolls; navigation,
layout/mode controls, and the root/progression controls stay fixed. The chord
area also supports keyboard scrolling when focused. The live strum indicator
stays immediately above the footer.
Its quiet inset Spectrum surface keeps the same compact height, with clear note
labels and green feedback for the last plucked string. The accent-colored stylus
indicator is hollow when hovering and filled on contact, with its size reflecting
pressure. It stays within the rail at either edge and respects reduced-motion preferences.

The left-aligned **Harmonics / Progressions** tabs select the chord mode,
using the same underline styling as the other views, with layout controls on the right.
**Harmonics** uses the group's `chord-mode` action: chords follow the
configured harmonic root and active mode. This label is used instead of
"diatonic" because custom and jazz layouts can include chromatic chords.
These tabs replace the Relative chords checkbox; there is no separate
Harmonic Chords / Chord Progression dropdown. The view uses the first chord-mode or
chord-progression group rule in config order and keeps using that same group
when its mode changes. Other groups remain configurable in the full dashboard.
Select **Progressions** to switch the group action to `chord-progression`,
automatically selecting the first non-empty progression in config order.
The progression name below the chord grid is a dropdown that lets you choose a
different progression; there is no duplicate picker next to the mode buttons.
In relative mode, the controls below the grid include the root dropdown
and chord-mode buttons underneath it. Choosing a root or a major/minor/jazz/custom
mode updates the backend and saved harmonic context, and reapplies the selected
chord (or the first mapped chord if none has been selected).
Both modes include an **Octave** numeric display with **-** and **+** buttons.
Enter an octave from 0 to 8, or use the buttons to transpose the system by whole
octaves. The display follows hardware transposition too, and existing semitone
transposition and progression octave overrides are preserved.
The performance view omits explanatory paragraphs to leave more room for chords;
preview and disabled-control explanations are available as tooltips. Missing
configuration and connection status messages remain visible.
Fixed chords use that progression's chord roots, not the harmonic root; global
transposition still applies. When there are more buttons than progression
chords, the progression repeats, matching the Python backend's index wrapping.

Switching relative/fixed behavior or selecting a progression updates and saves
the selected group rule through the existing config API. Other rules, button
order, and trigger settings are preserved. A progression's explicit octave
override is retained when changing progressions or toggling back and forth in
the same view. These changes apply to the configured hardware/keyboard inputs;
tiles can also be clicked, tapped, or activated with Enter/Space to trigger the
same configured action as the corresponding hardware button or key. Root, mode,
and progression changes reapply the selected chord without changing input order
or trigger settings. Unassigned tiles and backend-dependent controls are disabled
when unavailable or disconnected.

For design work, use `http://localhost:3000/perform?mock=1`. Browser back and
forward navigation updates the view without replacing the dashboard connection.

### Raspberry Pi / Zynthian

If you've enabled the web server in your config:

```json
{
  "server": {
    "http_port": 80,
    "ws_port": 8081
  }
}
```

Access from another device on your network: `http://<pi-hostname>` (or `http://<pi-ip-address>`)

**Note:** For minimal resource usage, you can disable the dashboard by setting ports to `null`.

---

## Dashboard Features

### Device Networking

The **Network** panel is independent of musical presets. With the Python server
started using `--network-config PATH`, it exposes device-level JSON and form
controls for NetworkManager management:

- Add, remove, and reorder Wi-Fi networks. The first successful connection wins;
  internet access is not required.
- Configure the fallback hotspot and its address/password.
- Enable independent phone USB tethering.
- View management status and assigned interface addresses.

Edits stay in a local draft until **Apply networking** is confirmed. Switching
networks may disconnect the browser; join the new network or fallback hotspot
and reconnect to the Pi. A successful apply response means settings were saved
and the transition was accepted, not that a network connection has succeeded.
Reapplying retries the Wi-Fi list when currently in fallback hotspot mode.

Saved passwords are never returned to the browser. Leaving a password unchanged
preserves it; enter a replacement to change it. Network settings are not part of
config/preset import or export. The JSON view uses the same redacted draft.

Fresh packaged Pi installs enable management and always-on startup, importing
saved personal/open Wi-Fi networks. If none connect, join **Sketchatone** with
the public default password **sketchatone** and open `http://192.168.50.1`
(port 80). Replace that password here. Upgrades preserve existing settings;
source/manual launches with no network file still default to management off.
Unsupported platforms, a missing
NetworkManager installation, or a server without `--network-config` show an
availability explanation rather than modifying OS networking. These controls
require a trusted network; there is no separate dashboard login.

### 1. Live Tablet Monitoring

![Live tablet input visualization showing pen position, pressure, tilt, and button states](/img/dashboard-tablet-monitor.png)

The dashboard displays real-time tablet input:
- Pen position (X/Y coordinates)
- Pressure level
- Tilt angles (X/Y)
- Button states
- Strum events

This helps you understand how your tablet movements translate to MIDI output.

### 2. Strumming Configuration

![Strumming configuration panel with chord selection and settings](/img/dashboard-strumming-config.png)

Configure core strumming settings:
- **Chord Selection** - Choose from preset chords or enter custom notation
- **MIDI Channel** - Set output channel (0-15 or omni)
- **Pressure Threshold** - Adjust sensitivity
- **Note Spread** - Control octave range
- **Invert X** - Flip for left-handed use

Changes apply immediately as you strum.

### 3. Parameter Mappings

![Parameter mapping controls for velocity, duration, and pitch bend](/img/dashboard-parameter-mappings.png)

Map tablet inputs to musical parameters:

#### Note Velocity
- Control source (pressure, tilt, position, etc.)
- Min/max range
- Response curve
- Spread type

#### Note Duration
- Control source
- Duration range (seconds)
- Response curve

#### Pitch Bend
- Control source
- Bend range
- Response curve
- Central/direct/inverse spread

**Live Preview:** Adjust sliders and immediately hear the effect on your playing.

### 4. Action Rules (Button Configuration)

![Action rules configuration interface showing button mappings](/img/dashboard-action-rules.png)

Configure stylus and tablet buttons:
- **Visual Button Mapping** - See which buttons are available
- **Action Assignment** - Drag-and-drop or select actions
- **Trigger Types** - Choose press, release, or hold
- **Button Groups** - Create chord progression groups
- **Startup Rules** - Set initial state

### 5. Strum Release

![Strum release configuration panel](/img/dashboard-strum-release.png)

Configure drum sounds on pen lift:
- Enable/disable
- MIDI note selection
- Max duration threshold
- Velocity multiplier

### 6. MIDI Device Management

The dashboard provides tools for managing MIDI devices:

#### Viewing Available Devices

The MIDI configuration panel displays:
- **Available Output Ports** - MIDI devices you can send notes to
- **Available Input Ports** - MIDI keyboards for chord input
- **Currently Connected Ports** - Active connections

#### Refreshing Device List

After connecting or disconnecting MIDI devices:

1. Click the **"Refresh Devices"** button in the MIDI panel
2. The device list updates immediately
3. Select your new device from the dropdown

#### Changing MIDI Ports

**Note:** MIDI port selection and backend configuration require a restart to apply. Configure these settings via JSON files or command-line arguments.

**MIDI Settings (Requires Restart):**
- **Output Port** (`midi_output_id`) - MIDI device to send notes to
- **Input Port** (`midi_input_id`) - MIDI keyboard for chord input
- **Backend** (`midi_output_backend`) - `rtmidi` (default) or `jack` (Linux)
- **Inter-Message Delay** (`midi_inter_message_delay`) - Prevent stuck notes on slow hardware (e.g., 0.08 for Raspberry Pi)
- **JACK Settings** - Client name and auto-connect mode

**To change MIDI settings:**

1. **Via JSON file** - Edit `config.json` and restart:
   ```json
   {
     "midi": {
       "midi_output_backend": "rtmidi",
       "midi_output_id": 2,
       "midi_input_id": null,
       "midi_inter_message_delay": 0.08
     }
   }
   ```

2. **Via command-line arguments:**
   ```bash
   python -m sketchatone.cli.server --midi-port 2
   ```

See **[Configuration](/about/configuration-settings/#midi-settings)** for complete MIDI configuration reference.

---

## Configuration Presets

### Loading Configurations

![Configuration load/save interface](/img/dashboard-config-presets.png)

The dashboard allows you to load different JSON configuration files:

1. Click **"Load Configuration"**
2. Select a JSON file from your computer
3. Configuration applies immediately

**Use Cases:**
- Switch between songs with different settings
- Load performance presets
- Test different configurations quickly

### Saving Configurations

Save your current dashboard settings to a JSON file:

1. Configure settings in the dashboard
2. Click **"Export Configuration"**
3. Save the JSON file
4. Use it later or commit to version control

### Creating Presets

Create multiple configuration files for different scenarios:

**Example Presets:**
- `ballad.json` - Slow, expressive settings with wide pitch bend
- `rock.json` - Fast, aggressive settings with minimal bend
- `jazz.json` - Complex chords with note repeater
- `drums.json` - Strum release enabled for percussive hits

Switch between them instantly in the dashboard without restarting.

---

## Live Performance Features

### Real-Time Adjustments

During performance, you can adjust:
- Chord changes (via buttons or dashboard)
- Transpose on/off (via buttons)
- Note repeater on/off (via buttons)
- Parameter sensitivity (via dashboard)

### Visual Feedback

The dashboard shows:
- Current chord being played
- Active transpose/repeater state
- MIDI messages being sent
- Button press events
- Tablet input values

This helps you troubleshoot issues during soundcheck or performance.

---

## Headless Mode (No Dashboard)

For production use on Raspberry Pi or Zynthian, you can disable the dashboard entirely:

```json
{
  "server": {
    "http_port": null,
    "ws_port": null
  }
}
```

This minimizes resource usage. All configuration must be done via JSON files.

---

## Troubleshooting

### Dashboard Won't Load

**Check server is running:**
```bash
# Look for "HTTP server listening on port XX"
```

**Check firewall settings:**
- macOS: Allow incoming connections for the app
- Linux: Ensure the HTTP port is not blocked (port 80 on Raspberry Pi hotspot mode)

### Changes Don't Apply

**Refresh the page:**
- The dashboard maintains a WebSocket connection
- If disconnected, refresh to reconnect

**Check console for errors:**
- Open browser developer tools (F12)
- Look for WebSocket connection errors

### Can't See Tablet Input

**Verify tablet is connected:**
- Check USB connection
- Look for device detection messages in server logs

**Check device config:**
- Ensure your tablet has a matching config file
- See **[Configuration](/about/configuration-settings/)** for details

---

## See Also

- **[Configuration](/about/configuration-settings/)** - Complete JSON configuration reference
- **[Action Rules](/about/action-rules/)** - Button configuration details
- **[Troubleshooting](/about/troubleshooting/)** - Common issues and solutions
- **[Python CLI](/about/python-cli/)** - Server command-line options
