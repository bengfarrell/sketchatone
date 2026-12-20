# Sketchatone

🎸 Transform your drawing tablet into an expressive MIDI instrument

Sketchatone converts drawing tablet input into expressive MIDI output, enabling musicians to use tablets as MIDI controllers with strumming, pitch bend, velocity control, and chord progressions.

## Features

- **Strumming Detection**: Natural strum gestures detected from tablet pen movement
- **Pressure-Sensitive Velocity**: Pen pressure controls note velocity and expression
- **Pitch Bend Control**: Y-axis position controls pitch bend for expressive playing
- **Configurable Chords**: Support for various chord types and progressions
- **MIDI Output**: Works with any MIDI-compatible software or hardware
- **WebSocket Server**: Real-time event streaming for web-based interfaces
- **Cross-Platform**: Supports macOS, Linux (including Raspberry Pi), and Windows

## Installation

### macOS
Download the latest `sketchatone-osx-<version>.zip` from releases, extract, and run `Sketchatone.app`

### Linux / Raspberry Pi
```bash
# With install-sketchatone.sh alongside sketchatone-<version>-pi-bundle.tar.gz:
sudo ./install-sketchatone.sh

# Or include the optional native display UI:
sudo ./install-sketchatone.sh --with-ui --appliance

# After installation, select option 6 for OLED installation and I2C setup:
sudo sketchatone-configure

# Run
sketchatone
```

#### Optional Raspberry Pi Setup

The initial appliance target is **64-bit Raspberry Pi OS Lite Bookworm with its
stock Python 3.11**. Newer stock Python versions are accepted by the installer,
but are not a substitute for confirming compatibility on that OS release.
Use Raspberry Pi Imager to set a username, hostname, initial Wi-Fi, and SSH.
Internet access is required during installation.

The packages share one private virtual environment using `/usr/bin/python3`:
`/opt/sketchatone/venv`. They do not replace Python
or install dependencies into the OS-managed Python environment. Required
dependency failures stop installation and display the underlying error.

For a dedicated headless Pi, run the guided appliance profile after installation:

```bash
sudo sketchatone-configure --appliance
```

It selects always-on startup and offers USB MIDI gadget and boot trimming.
Fresh packaged installs already use always-on startup and enable Wi-Fi fallback.
They import saved autoconnecting personal/open Wi-Fi networks from NetworkManager,
preferring the active network. If none connect, join **Sketchatone** with the
public default password **sketchatone**, then open `http://192.168.50.1`
(when HTTP uses port 80). Change this password in **System > Networking**.
NetworkManager is installed by the package and enabled during fresh provisioning.
Existing `/etc/sketchatone/network.json` files and startup modes are preserved on
upgrades; explicitly disabled networking stays disabled. Configure additional
Wi-Fi networks and USB tethering in the dashboard.
Setup changes are confirmed before applying.
Boot changes require a later reboot. Phone tethering permissions and MIDI output
selection remain device-specific.

After installation, run the interactive configuration menu to enable optional features (USB MIDI gadget mode, autostart behavior, boot-time trimming, OLED display):

```bash
sudo sketchatone-configure
```

Configuration steps return to the menu without rebooting. Complete the steps
you need, then select **5) Reboot** and confirm. Quitting does not reboot.
The native UI menu likewise defers setup reboots and offers **3) Reboot**.
Standalone setup helpers retain their own optional reboot prompts.

The optional **native UI add-on** shares the core backend, presets, and networking.
It adds Kivy/display dependencies only when selected; installing it does not
automatically enable local-display autostart. Configure it with its standalone
menu:

```bash
sudo sketchatone-ui-configure
```

The packaged `sketchatone-ui` connects to the existing backend service rather
than starting a second MIDI/tablet process. UI autostart requires always-on
backend mode; removing the UI leaves the headless service and presets intact.

#### Optional SSD1306 OLED Status Display

A **128x64 SSD1306 I2C OLED** can show the current chord, octave control,
harmonic root and configured chord label in chord mode, tablet connection,
and the Pi's first non-loopback, non-link-local IPv4 address.
It is a separate, read-only client of the existing backend, not the Kivy UI:
it does not open the tablet, create MIDI ports, or change presets.
OLED dependencies are optional and are not installed with the core or UI add-on.

With the Pi unplugged, wire GND to physical pin 6, VCC to 3.3V pin 1,
SCL to pin 5, and SDA to pin 3. Enable I2C through
`sudo raspi-config` (Interface Options -> I2C), reboot, and confirm the address
with `sudo i2cdetect -y 1` (`sudo apt install i2c-tools` if needed).
The usual address is `0x3c`; use `--address 0x3D` if your scan shows `3d`.
The client uses bus 1 and supports `--rotate 2` for an upside-down display.

For a packaged Pi install, run the configuration menu:

```bash
sudo sketchatone-configure
```

Choose **4) OLED status display**, then **1) Install / enable OLED**.
After confirmation, this installs the optional `sketchatone-oled` add-on,
its I2C tools and Python dependencies, enables I2C through `raspi-config` when
needed, and enables `sketchatone-oled.service` at boot. If the I2C bus is available,
it also starts the service immediately; otherwise it tells you to reboot when
ready using **5) Reboot** in the main menu. Setup never reboots automatically.
It also offers disable and status
options. An absent display causes logged errors and service retries.
Stop any manually launched OLED program before enabling the service.
The release installer retains the matching add-on package locally for this menu,
without installing OLED dependencies or enabling the display by default.
On older installs without a retained package, re-run the updated release bundle
installer without extra flags before using the OLED menu.
`--with-oled` remains supported for scripted installation, but requires I2C to
already be enabled; it does not change GPIO/boot configuration.
An already-installed OLED add-on is included in subsequent upgrades with its
enabled/disabled startup choice preserved.
The installer reinstalls same-version builds so newly packaged files reach the Pi.

The packaged `sketchatone-oled` launcher reads the backend's WebSocket port from
`/opt/sketchatone/configs/config.json` (default 8081). Override the endpoint with
`SKETCHATONE_OLED_URL` or `--connect ws://HOST:PORT`. The shipped systemd service
runs as root, matching the core service, and does not depend on a login account.
Existing local units in `/etc/systemd/system` override the shipped unit and are
not overwritten; a manually created OLED unit will continue using its own settings.

For a source install, run `python -m pip install -e '.[oled]'` from `python/`
inside your virtual environment, then `sketchatone-oled`.
For manual execution as a non-root user on the Pi, use
`sudo usermod -aG i2c "$USER"`, then log out and reconnect.
The backend must already be running with WebSocket access. Direct
`python -m sketchatone.cli.oled` launches default to `ws://127.0.0.1:8081`;
use `--connect` for a different endpoint.
Do not run the standalone OLED test script at the same time as this client.

The display shows four status rows (no preset filename) and updates at most
four times per second, only when content changes;
long text is truncated to fit. Chords are inferred from the current string notes
using the shared chord interval definitions, including the live pitch offset.
The octave matches the Perform view's Octave control, including transposition
and any fixed-progression octave override, rather than the lowest spread note.
For the first configured harmonic group in chord-mode, the top rows look like:

```text
vi: Am
Oct:4 Root:C
Tablet: connected
IP: 192.168.50.1
```

Chord labels come directly from each chord-mode entry's `display` field.
Case, custom text, and notation such as `vi`, `VIm`, or `V/V` are preserved;
the OLED does not generate numerals or append chord-quality suffixes.
A missing or blank `display` leaves the plain chord readout without inventing
a label. Transposition changes the chord and root but keeps the configured label.
The latest chord-mode selection disambiguates equivalent pitch sets when
available; otherwise recognition remains bass-first. Inversions are retained
when they agree with the selected chord. Unmatched sets retain the plain chord
or notes readout. Outside chord mode, the root/configured label are omitted.
The IP address refreshes every ten seconds without requiring
internet access or enabling Sketchatone network management.
Backend outages clear stale status and show a reconnect message; the client
automatically reconnects. Hardware/access errors are logged and exit nonzero.

For backend startup without a tablet, choose **always-on** in
`sudo sketchatone-configure`, or use the installer's `--appliance` profile.
The OLED service does not change the backend's startup mode; it reconnects until
the backend becomes available.
Inspect errors with `journalctl -u sketchatone-oled.service -e`.
To disable it, use `sudo systemctl disable --now sketchatone-oled.service`.
Re-enable it with `sudo systemctl enable --now sketchatone-oled.service`.
To remove the add-on, use `sudo apt remove sketchatone-oled`; this disables its
service without stopping the core backend or removing the shared environment.
OLED startup is independent of the native UI autostart setting.
Stopping it clears the OLED; stopping it does not stop the backend.

#### Headless Networking and Recovery

The Python web server can manage Wi-Fi through Linux NetworkManager. This is
**enabled on fresh packaged Pi installs**; source/manual launches remain opt-in.
The packaged webapp service uses `/etc/sketchatone/network.json`, separate from
musical presets. Fresh provisioning creates this private file and imports saved
autoconnecting WPA/WPA2 personal and open Wi-Fi networks for `wlan0`.
Unsupported security profiles are reported and not imported; profiles with
missing saved passwords stop provisioning with an error. Existing OS profiles
are not edited. Open **System > Networking** to configure and explicitly apply:

- An ordered list of Wi-Fi networks to try, each with a connection timeout.
- A password-protected fallback hotspot if none connect.
- Independent USB phone tethering, which can coexist with Wi-Fi.
- Optional Bluetooth (BLE) dashboard control alongside Wi-Fi, on the Python Linux
  backend. Enable it in **System > Networking**; it defaults off and is independent
  of Wi-Fi/USB management.

For source/manual launches, opt in to the settings file explicitly:

```bash
sudo python3 -m sketchatone.cli.server -c public/configs/default.json \
  --poll 2000 --network-config /etc/sketchatone/network.json
```

NetworkManager must already be installed and running, and the process needs
permission to manage system connections. The Pi package installs NetworkManager
and enables it when provisioning a fresh install; manual launches must arrange
these prerequisites themselves.

Fresh installs select **always-on** for networking and dashboard access from
boot, even without a tablet. Upgrades preserve the existing startup mode.
USB-triggered mode only runs the manager while the Sketchatone service is running.
To enable recovery on an older installation with no network settings file:

```bash
sudo systemctl enable --now NetworkManager
sudo /opt/sketchatone/venv/bin/python -m sketchatone.cli.network_setup
sudo sketchatone-setup --mode always-on
sudo systemctl restart sketchatone
```

Install the networking prerequisites first if missing:
`sudo apt install network-manager dnsmasq-base wpasupplicant iptables`.
The setup command never overwrites an
existing file; enable/configure existing disabled settings in the Network panel.

Network changes can disconnect the browser. Join the selected Wi-Fi network or
the fallback hotspot and reopen the Pi's address. The default fallback address is
`http://192.168.50.1` when HTTP uses port 80. Hotspot mode stays available until
an explicit apply/retry; it does not periodically evict connected users to scan.
The fresh-install SSID/password are **Sketchatone / sketchatone**. This password
is public, not a private credential: replace it before using untrusted networks.
With no saved networks, the hotspot is started immediately.

USB tethering uses a **data-capable cable from the Pi's USB-A host port to the
phone**, not the Pi's USB MIDI gadget port. Enable USB tethering on Android, or
Personal Hotspot and trust/pair the Pi on iPhone. iPhone support additionally
requires the OS's `ipheth`, `usbmuxd`, and `libimobiledevice` support. Phone/carrier
restrictions and dashboard access from the tethering phone need device-specific
confirmation. The Pi may charge the phone, increasing power draw.

For wireless control without occupying your phone's Wi-Fi connection, enable BLE
and select Sketchatone using **Connect Bluetooth** in the web app. No OS pairing,
Pi pairing mode, trust command, or existing Wi-Fi connection is required to
establish BLE access once enabled. One connected peer per adapter is supported.
**Bluetooth access is open:** no password or BLE link encryption is required.
Any nearby device can read live data and use all dashboard controls, including
network configuration and service administration. HTTPS protects loading the
web app, not the BLE link. Disable Bluetooth when not needed.
The Pi package includes BlueZ, `rfkill`, and the Python Bluetooth extra; source
Linux installs need BlueZ, `rfkill`, and
`python -m pip install -e '.[bluetooth]'` from `python/`.
A supported browser on a trusted HTTPS page
(such as Android Chrome) offers **Connect Bluetooth** after disconnecting the
WebSocket. Safari/iPhone does not support Web Bluetooth. BLE carries dashboard
commands and live visualizations, not HTML or audio: load the web app from an
accessible HTTPS host first. An already loaded page can keep working after
leaving Wi-Fi, but reloading a Pi-hosted page still needs access to the Pi.
Bluetooth starts independently of the instrument, and errors appear in Networking
status. Enabled Bluetooth startup clears software radio blocks automatically.
Restoring Bluetooth hardware disabled by boot trimming requires a reboot;
the remaining boot optimizations and Wi-Fi recovery are retained.

Use network administration only on trusted networks. Passwords are stored in a
restricted device file and are not returned to browsers or included in musical
preset exports. Dashboard networking controls do not add user authentication.

### From Source
```bash
npm install
npm run build
cd python
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip setuptools
pip install -e .
python -m sketchatone.cli.server
```

Python is the primary backend for desktop and appliance use. Node.js and npm
are needed to build the web dashboard from source, not to run a packaged install.
See the [CLI reference](docs-src/about/python-cli.md) for manual launch options.

## Usage

Launch the application and connect your drawing tablet. The server will automatically detect your tablet and start streaming MIDI events.

For detailed documentation, visit the [Sketchatone Documentation](https://github.com/bengfarrell/sketchatone).

## License

**Sketchatone** is licensed under the [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License (CC BY-NC-SA 4.0)](https://creativecommons.org/licenses/by-nc-sa/4.0/).

### What This Means

✅ **Free for non-commercial use** - Personal projects, education, research, and open source projects
✅ **Modify and share** - You can adapt and redistribute the code
✅ **Attribution required** - Give credit to the original author
✅ **Share-alike** - Derivatives must use the same license

❌ **Commercial use requires permission** - Contact for commercial licensing

### Commercial Licensing

If you'd like to use Sketchatone in a commercial product or service, please contact:

**Ben Farrell**
📧 ben@benfarrell.com

Commercial licenses are available for businesses and commercial applications.

## Contributing

Contributions are welcome! Please note that any contributions will be licensed under the same CC BY-NC-SA 4.0 license.

## Author

**Ben Farrell**
📧 ben@benfarrell.com

---

Copyright © 2026 Ben Farrell
