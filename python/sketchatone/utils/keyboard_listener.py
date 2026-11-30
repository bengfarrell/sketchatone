"""
Keyboard Listener for Server-Side Input

System-level keyboard listener that works with systemd services.
Uses evdev on Linux or pynput on macOS for global keyboard capture.
Requires root/sudo permissions or accessibility permissions on macOS.

Emits raw normalized key characters; the server maps ``key:<char>`` to buttons.

On Linux, many drawing tablets (Huion, XP-Pen, Wacom, …) expose their
express-key buttons through a USB HID *keyboard* interface in addition
to the aux HID report. The kernel binds usbhid to that interface and
synthesises ``EV_KEY`` events, so without filtering those events would
land in the same stream as a real keyboard. ``tablet_vid_pids`` lets
this listener identify (and skip) those tablet interfaces so the
tablet's hidraw aux path is the sole source of express-key events -
keeping the ``code:<int>`` tablet-button IDs identical to macOS.
"""

import os
import threading
import platform
import select
from typing import Callable, Optional, Set, Tuple


class KeyboardListener:
    """
    System-level keyboard listener that emits raw key press/release events.

    - On Linux: Uses evdev to read from /dev/input/event* (requires root).
      Every keyboard-capable device is opened on its own thread. When
      ``tablet_vid_pids`` is provided, each device's USB parent VID/PID
      is looked up via sysfs; devices whose parent matches are skipped
      entirely so the tablet's hidraw aux reader is the sole source of
      express-key events (matching the macOS code space).
    - On macOS: Uses pynput for global keyboard hooks (requires accessibility permissions or root)
    - On Windows: Uses pynput (not tested)
    """

    def __init__(
        self,
        enabled: bool,
        on_key_press: Callable[[str], None],
        on_key_release: Callable[[str], None],
        tablet_vid_pids: Optional[Set[Tuple[int, int]]] = None,
    ):
        self.enabled = enabled
        self.on_key_press = on_key_press
        self.on_key_release = on_key_release
        self.tablet_vid_pids: Set[Tuple[int, int]] = set(tablet_vid_pids or ())
        self.running = False
        self.listener = None
        self.system = platform.system()
        self._linux_stop = threading.Event()
        self._linux_threads = []
        self._linux_devices = []
        self._start_error = None
        self._lifecycle_lock = threading.RLock()

    def start(self) -> None:
        with self._lifecycle_lock:
            self._start()

    def _start(self) -> None:
        if not self.enabled or self.running:
            return
        if self._linux_threads or self.listener is not None:
            self._stop()

        self.running = True
        self._start_error = None
        self._linux_stop = threading.Event()

        if self.system == "Linux":
            self._start_linux()
        elif self.system == "Darwin":
            self._start_macos()
        else:
            print(f'[Keyboard] Warning: Platform {self.system} not fully tested')
            self._start_macos()

    def stop(self) -> None:
        with self._lifecycle_lock:
            self._stop()

    def _stop(self) -> None:
        self.running = False
        self._linux_stop.set()
        for thread in self._linux_threads:
            thread.join(timeout=1)
            if thread.is_alive():
                raise RuntimeError('Keyboard reader did not stop; refusing to start duplicate readers')
        self._linux_threads.clear()
        self._linux_devices.clear()

        if self.listener:
            self.listener.stop()
            self.listener.join(timeout=1)
            if self.listener.is_alive():
                raise RuntimeError('Keyboard listener did not stop')
            self.listener = None

    def rescan(self, on_reset: Optional[Callable[[], None]] = None) -> str:
        with self._lifecycle_lock:
            if not self.enabled:
                return 'Keyboard input is disabled.'
            self.stop()
            if on_reset:
                on_reset()
            self.start()
            if self._start_error:
                raise RuntimeError(self._start_error)
            if self.system == "Linux":
                return f'Listening on {len(self._linux_devices)} keyboard/numpad device(s).'
            return 'Global keyboard listener restarted.'

    def _start_linux(self) -> None:
        try:
            import evdev
            from evdev import InputDevice, ecodes

            errors = []
            print('[Keyboard] Note: Requires root/sudo permissions')
            for path in evdev.list_devices():
                device = None
                retained = False
                try:
                    device = InputDevice(path)
                    keys = device.capabilities().get(ecodes.EV_KEY, [])
                    if not any(key in keys for key in (ecodes.KEY_A, ecodes.KEY_1, ecodes.KEY_KP1)):
                        continue
                    if _resolve_usb_vid_pid(path) in self.tablet_vid_pids:
                        print(f'[Keyboard] Skipping tablet keyboard interface (handled via aux HID): {path}')
                        continue
                    thread = threading.Thread(
                        target=self._linux_listen_loop,
                        args=(device, self._linux_stop),
                        daemon=True,
                    )
                    thread.start()
                    self._linux_threads.append(thread)
                    self._linux_devices.append(device)
                    retained = True
                    print(f'[Keyboard] Listening on (keyboard): {device.name} ({path})')
                except OSError as e:
                    errors.append(f'{path}: {e}')
                finally:
                    if device is not None and not retained:
                        device.close()
            if errors:
                raise OSError('; '.join(errors))
            if not self._linux_devices:
                print('[Keyboard] No keyboard devices found')

        except ImportError:
            self._start_error = 'evdev is not installed. Install it with: pip install evdev'
            print('[Keyboard] ERROR: evdev not installed')
            print('[Keyboard] Install with: pip install evdev')
        except PermissionError as e:
            self._start_error = f'Permission denied: {e}'
            print(f'[Keyboard] ERROR: Permission denied - {e}')
            print('[Keyboard] Run with sudo or add user to input group:')
            print('[Keyboard]   sudo usermod -a -G input $USER')
        except Exception as e:
            self._start_error = str(e)
            print(f'[Keyboard] ERROR: {e}')

    def _linux_listen_loop(self, keyboard, stop_event: threading.Event) -> None:
        from evdev import categorize, ecodes

        try:
            while not stop_event.is_set():
                if not select.select([keyboard], [], [], 0.1)[0]:
                    continue
                try:
                    events = list(keyboard.read())
                except BlockingIOError:
                    continue
                for event in events:
                    if stop_event.is_set():
                        break
                    if event.type != ecodes.EV_KEY:
                        continue
                    key_event = categorize(event)
                    keycode = key_event.keycode
                    if isinstance(keycode, list):
                        keycode = keycode[0] if keycode else ''
                    char = self._normalize_evdev_keycode(keycode)
                    if not char:
                        continue
                    if key_event.keystate == key_event.key_down:
                        self.on_key_press(char)
                    elif key_event.keystate == key_event.key_up:
                        self.on_key_release(char)
        except Exception as e:
            if not stop_event.is_set():
                print(f'[Keyboard] Error in listen loop: {e}')
        finally:
            keyboard.close()

    @staticmethod
    def _normalize_evdev_keycode(keycode: str) -> str:
        if not keycode:
            return ''
        name = keycode.lower()
        if name.startswith('key_'):
            name = name[4:]
        if name.startswith('kp_'):
            name = name[3:]
        elif name.startswith('kp'):
            name = name[2:]
        return name

    def _start_macos(self) -> None:
        try:
            from pynput import keyboard

            print('[Keyboard] Listener enabled')

            def _extract(key) -> Optional[str]:
                char = None
                if hasattr(key, 'char') and key.char:
                    char = key.char
                elif hasattr(key, 'name'):
                    char = key.name
                if not char:
                    return None
                return char.lower()

            def on_press(key):
                try:
                    char = _extract(key)
                    if char:
                        self.on_key_press(char)
                except Exception:
                    pass

            def on_release(key):
                try:
                    char = _extract(key)
                    if char:
                        self.on_key_release(char)
                except Exception:
                    pass

            self.listener = keyboard.Listener(on_press=on_press, on_release=on_release)
            self.listener.start()

        except ImportError:
            self._start_error = 'pynput is not installed. Install it with: pip install pynput'
            print('[Keyboard] ERROR: pynput not installed')
            print('[Keyboard] Install with: pip install pynput')
        except Exception as e:
            self._start_error = str(e)
            print(f'[Keyboard] ERROR: {e}')
            print('[Keyboard] On macOS, you may need to:')
            print('[Keyboard]   1. Grant Accessibility permissions in System Preferences')
            print('[Keyboard]   2. Or run with sudo')

    def update_config(self, enabled: bool) -> None:
        with self._lifecycle_lock:
            was_enabled = self.enabled
            self.enabled = enabled
            if not was_enabled and enabled:
                self.start()
            elif was_enabled and not enabled:
                self.stop()



def _resolve_usb_vid_pid(event_path: str) -> Optional[Tuple[int, int]]:
    """Walk sysfs from an evdev node up to its parent USB device and
    return ``(vendor_id, product_id)`` as ints, or ``None`` if the
    device isn't backed by USB or sysfs isn't readable.

    ``event_path`` is an ``/dev/input/eventN`` path. The corresponding
    sysfs entry is ``/sys/class/input/eventN/device``; every ancestor
    directory is checked for ``idVendor`` + ``idProduct`` files, which
    exist on the USB device node.
    """
    name = os.path.basename(event_path)
    sysfs = os.path.realpath(f'/sys/class/input/{name}/device')
    for _ in range(8):  # bounded walk; USB node is usually 3-5 levels up
        vid_file = os.path.join(sysfs, 'idVendor')
        pid_file = os.path.join(sysfs, 'idProduct')
        if os.path.isfile(vid_file) and os.path.isfile(pid_file):
            try:
                with open(vid_file, 'r') as f:
                    vid = int(f.read().strip(), 16)
                with open(pid_file, 'r') as f:
                    pid = int(f.read().strip(), 16)
                return (vid, pid)
            except (OSError, ValueError):
                return None
        parent = os.path.dirname(sysfs)
        if parent == sysfs or parent in ('', '/'):
            return None
        sysfs = parent
    return None
