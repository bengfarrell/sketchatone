"""Optional BlueZ transport, sharing the WebSocket JSON command dispatcher.

Access is intentionally open when enabled: no pairing, trusted-device check,
password, or link encryption is required. Nearby clients can read live data
and issue every dashboard command, including network and service administration.
One subscribed peer per adapter is supported. Disabled by default.

Wire v1: service/RX/TX UUIDs below; RX is read/write-with-response,
TX notify. Read RX to obtain a two-byte little-endian safe ATT frame
size (20 fallback, at most 512), subscribe TX, then write {"type":"ble-hello"}.
Each JSON message uses <BBHH> version=1, START=1/END=2 flags, uint16 message ID
and uint16 sequence (starts zero, wraps at 65536), followed by UTF-8 bytes.
Messages cannot interleave; maximum 1 MiB, incomplete messages expire after
10 seconds of inactivity. Write errors reset reassembly and return a D-Bus
error; an already-open session also receives timeout errors as ble-error.
Control messages are bounded FIFO, telemetry coalesces only unchanged-button
motion. ATT notifications have no application-level delivery acknowledgement.
"""

from __future__ import annotations

import asyncio
from collections import deque
import importlib.util
import json
import logging
import platform
import re
import shutil
import struct
import time

SERVICE_UUID = "9f4c0001-6d8a-4f5c-9b2e-3a7d8c1e5f60"
RX_UUID = "9f4c0002-6d8a-4f5c-9b2e-3a7d8c1e5f60"
TX_UUID = "9f4c0003-6d8a-4f5c-9b2e-3a7d8c1e5f60"
MAX_MESSAGE = 1024 * 1024
STALE_SECONDS = 10
LOG = logging.getLogger(__name__)
OPEN_ACCESS_MESSAGE = (
    "Open Bluetooth access: no pairing or password is required. "
    "Nearby devices can read live data and control all dashboard settings, "
    "including networking and service controls. BLE link encryption is not required."
)


def bluetooth_support():
    """Capability, not current radio state (missing hardware remains configurable)."""
    if platform.system() != "Linux":
        return False, "Bluetooth hosting requires Python on Linux with BlueZ."
    if importlib.util.find_spec("dbus_next") is None:
        return False, "Install sketchatone[bluetooth] and BlueZ to enable Bluetooth."
    if shutil.which("bluetoothctl") is None:
        return False, "Install BlueZ (bluetoothctl) and enable bluetooth.service."
    return True, None


def fragment(message, message_id, frame_size=20):
    payload = message.encode("utf-8")
    if len(payload) > MAX_MESSAGE:
        raise ValueError("BLE message exceeds 1 MiB")
    size = max(20, min(512, frame_size)) - 6
    for sequence, offset in enumerate(range(0, max(1, len(payload)), size)):
        chunk = payload[offset:offset + size]
        flags = (1 if sequence == 0 else 0) | (2 if offset + size >= len(payload) else 0)
        yield struct.pack("<BBHH", 1, flags, message_id, sequence & 0xffff) + chunk


class Reassembler:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.reset()

    def reset(self):
        self.message_id = None
        self.sequence = 0
        self.payload = bytearray()
        self.updated = 0

    def expire(self):
        if self.message_id is not None and self.clock() - self.updated >= STALE_SECONDS:
            self.reset()
            return True
        return False

    def feed(self, frame):
        try:
            if self.expire():
                raise ValueError("BLE incomplete message timed out; start a new message")
            if len(frame) < 6 or len(frame) > 512:
                raise ValueError("BLE frame must be 6-512 bytes")
            version, flags, message_id, sequence = struct.unpack("<BBHH", frame[:6])
            if version != 1 or flags & ~3:
                raise ValueError("BLE frame version or flags invalid")
            if flags & 1:
                if self.message_id is not None or sequence != 0:
                    raise ValueError("BLE messages cannot interleave; START sequence must be zero")
                self.message_id = message_id
            if self.message_id != message_id or self.sequence != sequence:
                raise ValueError("BLE message ID or sequence discontinuity")
            self.payload.extend(frame[6:])
            if len(self.payload) > MAX_MESSAGE:
                raise ValueError("BLE message exceeds 1 MiB")
            self.sequence = (self.sequence + 1) & 0xffff
            self.updated = self.clock()
            if flags & 2:
                message = self.payload.decode("utf-8")
                parsed = json.loads(message)
                if not isinstance(parsed, dict):
                    raise ValueError("BLE JSON message must be an object")
                self.reset()
                return message
        except (ValueError, UnicodeError, struct.error):
            self.reset()
            raise
        return None


class BLESession:
    """Nonblocking, bounded WebSocket-compatible session.

    Pending motion can coalesce only when button state is unchanged and there
    is no strum. All commands, strums, and button transitions remain FIFO.
    """

    MAX_PENDING = 128
    MAX_PENDING_BYTES = 2 * MAX_MESSAGE

    def __init__(self, remote_address, notify, frame_size=20, on_close=None):
        self.remote_address = ("ble", remote_address)
        self.notify = notify
        self.frame_size = frame_size
        self.on_close = on_close
        self.incoming = asyncio.Queue(maxsize=64)
        self.pending = deque()
        self.pending_bytes = 0
        self.wake = asyncio.Event()
        self.closed = False
        self.message_id = 0
        self.writer = asyncio.create_task(self._write())
        self.last_buttons = object()

    def __aiter__(self):
        return self

    async def __anext__(self):
        message = await self.incoming.get()
        if message is None:
            raise StopAsyncIteration
        return message

    def receive(self, message):
        if self.closed:
            raise ValueError("BLE session is closed")
        try:
            self.incoming.put_nowait(message)
        except asyncio.QueueFull:
            self.close("BLE incoming command queue overflow")
            raise ValueError("BLE incoming command queue overflow")

    async def send(self, message):
        if self.closed:
            raise ConnectionError("BLE session is closed")
        size = len(message.encode("utf-8"))
        if size > MAX_MESSAGE:
            self.close("BLE outgoing message exceeds 1 MiB")
            raise ConnectionError("BLE outgoing message exceeds 1 MiB")
        data = json.loads(message)
        telemetry = False
        if data.get("type") == "tablet-data" and data.get("strum") is None:
            # Include every button-bearing field; absence and empty differ.
            buttons = self._buttons(data)
            telemetry = buttons == self.last_buttons
            self.last_buttons = buttons
        if telemetry and self.pending and self.pending[-1][1]:
            previous, _ = self.pending.pop()
            self.pending_bytes -= len(previous.encode("utf-8"))
        if not telemetry:
            self.pending = deque(item for item in self.pending if not item[1])
            self.pending_bytes = sum(len(item[0].encode("utf-8")) for item in self.pending)
        if len(self.pending) >= self.MAX_PENDING or self.pending_bytes + size > self.MAX_PENDING_BYTES:
            self.close("BLE outgoing queue overflow; disconnecting slow client")
            raise ConnectionError("BLE outgoing queue overflow")
        self.pending.append((message, telemetry))
        self.pending_bytes += size
        self.wake.set()

    @staticmethod
    def _buttons(data):
        found = []

        def visit(value, path=""):
            if isinstance(value, dict):
                for key, child in value.items():
                    if "button" in key.lower() or key in ("auxCodes", "pressedKeys", "state"):
                        found.append((path + key, child))
                    else:
                        visit(child, path + key + ".")
        visit(data)
        return json.dumps(found, sort_keys=True)

    async def _write(self):
        try:
            while not self.closed:
                await self.wake.wait()
                while self.pending and not self.closed:
                    message, _ = self.pending.popleft()
                    self.pending_bytes -= len(message.encode("utf-8"))
                    for frame in fragment(message, self.message_id, self.frame_size):
                        await self.notify(frame)
                        # BlueZ's property signal isn't an ATT delivery acknowledgement.
                        # Pace chunks and yield, keeping the instrument responsive.
                        await asyncio.sleep(0.01)
                    self.message_id = (self.message_id + 1) & 0xffff
                self.wake.clear()
        except asyncio.CancelledError:
            pass
        except Exception:
            LOG.exception("BLE notification writer failed")
            self.close("BLE notification writer failed")

    def close(self, reason="BLE disconnected"):
        if self.closed:
            return
        self.closed = True
        LOG.warning("%s (%s)", reason, self.remote_address)
        self.pending.clear()
        self.pending_bytes = 0
        while not self.incoming.empty():
            self.incoming.get_nowait()
        self.incoming.put_nowait(None)
        if self.writer is not asyncio.current_task():
            self.writer.cancel()
        if self.on_close:
            self.on_close(reason)

    async def wait_closed(self):
        await asyncio.gather(self.writer, return_exceptions=True)


class BluetoothManager:
    """Schedule optional radio initialization independently of instrument startup."""

    def __init__(self, store, handle_client, on_status):
        self.store = store
        self.handle_client = handle_client
        self.on_status = on_status
        self.status = {"enabled": False, "mode": "disabled", "error": None,
                       "message": "Bluetooth is disabled."}
        self.task = None
        self.backend = None

    async def _status(self, **values):
        self.status.update(values)
        await self.on_status(self.status)

    async def apply(self):
        enabled = self.store.load()["bluetooth"]["enabled"]
        if enabled == self.status["enabled"] and (
                not enabled or (self.task and not self.task.done())):
            return
        await self.stop()
        await self._status(enabled=enabled, mode="starting" if enabled else "disabled",
                           error=None, message=OPEN_ACCESS_MESSAGE if enabled else "Bluetooth is disabled.")
        if enabled:
            self.task = asyncio.create_task(self._start())

    async def _unblock_radio(self):
        rfkill = shutil.which("rfkill")
        if not rfkill:
            raise RuntimeError("Install rfkill to clear Bluetooth software blocks.")
        process = await asyncio.create_subprocess_exec(
            rfkill, "unblock", "bluetooth", stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            try:
                stdout, stderr = await asyncio.wait_for(process.communicate(), 10)
            except asyncio.TimeoutError as error:
                raise RuntimeError("Timed out clearing the Bluetooth software block.") from error
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()
        if process.returncode:
            diagnostic = (stderr or stdout).decode(errors="replace").strip()
            raise RuntimeError("Failed to clear the Bluetooth software block: " +
                               (diagnostic or f"rfkill exited with status {process.returncode}"))
        LOG.info("Bluetooth software blocks cleared; hardware blocks are unchanged.")

    async def _start(self):
        try:
            supported, reason = bluetooth_support()
            if not supported:
                raise RuntimeError(reason)
            trim = shutil.which("sketchatone-boot-trim")
            if trim:
                process = await asyncio.create_subprocess_exec(
                    trim, "--restore-bluetooth", stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                try:
                    stdout, stderr = await asyncio.wait_for(process.communicate(), 30)
                except BaseException:
                    process.kill()
                    await process.wait()
                    raise
                stdout_text, stderr_text = [
                    re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", output.decode(errors="replace")).strip()
                    for output in (stdout, stderr)
                ]
                if stdout_text:
                    LOG.info("Bluetooth boot restoration: %s", stdout_text)
                if stderr_text:
                    LOG.warning("Bluetooth boot restoration: %s", stderr_text)
                diagnostics = "\n".join(text for text in (stdout_text, stderr_text) if text)
                if process.returncode not in (0, 10):
                    raise RuntimeError("Bluetooth boot restoration failed: " +
                                       (stderr_text or stdout_text or
                                        f"helper exited with status {process.returncode}"))
                if process.returncode == 10:
                    await self._status(mode="reboot-required", rebootRequired=True,
                                       message=diagnostics or
                                       "Bluetooth restoration requires reboot.",
                                       error=None)
                    return
            await self._unblock_radio()
            from .bluez import BlueZBackend
            self.backend = BlueZBackend(self.handle_client, self._status)
            await asyncio.wait_for(self.backend.start(), 30)
            await self.backend.wait()
            raise RuntimeError("BlueZ disconnected from the system bus")
        except asyncio.CancelledError:
            raise
        except Exception as error:
            LOG.exception("Bluetooth startup/runtime failed")
            await self._status(mode="error", error=str(error), message=str(error))
        finally:
            if self.backend:
                await self.backend.stop()
                self.backend = None

    async def stop(self):
        if self.task:
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
            self.task = None
        await self._status(enabled=False, mode="disabled", error=None, rebootRequired=False,
                           message="Bluetooth is disabled.")
