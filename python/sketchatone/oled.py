"""Read-only status display for an optional SSD1306 OLED."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import subprocess
from dataclasses import dataclass
from typing import Any, List, Tuple

from sketchatone.models.note import Note

logger = logging.getLogger(__name__)


def describe_notes(notes: List[Tuple[str, int]], pitch_offset: int = 0) -> str:
    """Recognize exact chord pitch sets, otherwise show the actual notes."""
    if not notes:
        return "Chord: --"
    if pitch_offset:
        transposed = []
        for name, octave in notes:
            pitch = Note.index_of_notation(name) + pitch_offset
            transposed.append((Note.notation_at_index(pitch % 12, prefer_flat="b" in name),
                               octave + pitch // 12))
        notes = transposed
    ordered = sorted(notes, key=lambda n: (n[1], Note.index_of_notation(n[0])))
    pitches = {Note.index_of_notation(name) for name, _ in ordered}
    bass = Note.index_of_notation(ordered[0][0])
    for name, _ in ordered:
        root = Note.index_of_notation(name)
        intervals = {(pitch - root) % 12 for pitch in pitches}
        for quality, chord_intervals in Note.chord_intervals.items():
            if intervals == {interval % 12 for interval in chord_intervals}:
                suffix = {"maj": "", "min": "m", "min7": "m7",
                          "min9": "m9", "min6": "m6"}.get(quality, quality)
                inversion = "/" + ordered[0][0] if root != bass else ""
                return f"Chord: {name}{suffix}{inversion}"
    names = list(dict.fromkeys(name for name, _ in ordered))
    return "Notes: " + " ".join(names)


@dataclass
class OLEDState:
    backend_connected: bool = False
    tablet_connected: bool = False
    chord: str = "Chord: --"
    pitch_offset: int = 0
    ip: str = "IP: checking..."

    def disconnect(self) -> None:
        self.backend_connected = False
        self.tablet_connected = False
        self.chord = "Chord: --"
        self.pitch_offset = 0

    def apply_message(self, message: Any) -> None:
        if not isinstance(message, dict) or not isinstance(message.get("type"), str):
            raise ValueError("Backend message must be an object with a string type")
        kind = message["type"]
        if kind == "status":
            connected = message.get("deviceConnected")
            if not isinstance(connected, bool):
                raise ValueError("Invalid tablet connection status")
            self.tablet_connected = connected
        elif kind in ("config", "notes-changed"):
            data = message.get("data") if kind == "config" else message
            if not isinstance(data, dict):
                raise ValueError("Invalid configuration payload")
            raw_notes = data.get("notes")
            if not isinstance(raw_notes, list):
                raise ValueError("Invalid notes payload")
            notes = []
            for note in raw_notes:
                if (not isinstance(note, dict)
                        or not isinstance(note.get("notation"), str)
                        or Note.index_of_notation(note["notation"]) < 0
                        or type(note.get("octave")) is not int):
                    raise ValueError("Invalid note in backend payload")
                notes.append((note["notation"], note["octave"]))
            offset = data.get("pitchOffset", 0) if kind == "config" else self.pitch_offset
            if type(offset) is not int:
                raise ValueError("Invalid pitch offset")
            self.chord = describe_notes(notes, offset)
            self.pitch_offset = offset

    def lines(self) -> Tuple[str, ...]:
        if not self.backend_connected:
            return ("Sketchatone", "Backend offline", "Reconnecting...", self.ip)
        tablet = "Tablet: connected" if self.tablet_connected else "Tablet: waiting"
        return (self.chord, tablet, self.ip)


def local_ip_line() -> str:
    """Read local interface addresses without depending on internet access."""
    try:
        result = subprocess.run(
            ["hostname", "-I"], capture_output=True, text=True, check=True, timeout=2,
        )
        addresses = [ipaddress.ip_address(value) for value in result.stdout.split()]
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        logger.warning("Cannot read Pi IP addresses: %s", exc)
        return "IP: unavailable"
    for address in addresses:
        if address.version == 4 and not address.is_loopback and not address.is_link_local:
            return f"IP: {address}"
    return "IP: no IPv4 address"


class OLEDRenderer:
    def __init__(self, device: Any) -> None:
        from PIL import ImageFont

        self.device = device
        self.font = ImageFont.load_default()
        self._last_lines = None

    def render(self, lines: Tuple[str, ...]) -> None:
        from luma.core.render import canvas

        if lines == self._last_lines:
            return
        with canvas(self.device) as draw:
            for y, line in zip((0, 16, 32, 48), lines):
                text = " ".join(line.split()).encode("ascii", "replace").decode("ascii")
                if draw.textbbox((0, 0), text, font=self.font)[2] > self.device.width:
                    while (text and draw.textbbox(
                            (0, 0), text + "...", font=self.font)[2] > self.device.width):
                        text = text[:-1]
                    text += "..."
                draw.text((0, y), text, font=self.font, fill="white")
        self._last_lines = lines


async def receive_status(state: OLEDState, url: str) -> None:
    import websockets
    from websockets.exceptions import ConnectionClosed, InvalidHandshake

    delay = 0.25
    while True:
        connected_at = None
        try:
            async with websockets.connect(url, open_timeout=2, close_timeout=1) as websocket:
                connected_at = asyncio.get_running_loop().time()
                state.backend_connected = True
                logger.info("Connected to Sketchatone backend")
                async for raw in websocket:
                    try:
                        state.apply_message(json.loads(raw))
                    except (ValueError, UnicodeDecodeError) as exc:
                        logger.warning("Invalid backend status message: %s", exc)
                logger.warning("Backend disconnected; reconnecting")
        except (OSError, asyncio.TimeoutError, ConnectionClosed, InvalidHandshake) as exc:
            logger.warning("Backend unavailable (%s); retrying", exc)
        finally:
            state.disconnect()
        if (connected_at is not None
                and asyncio.get_running_loop().time() - connected_at >= 10):
            delay = 0.25
        await asyncio.sleep(delay)
        delay = min(delay * 2, 5)


async def refresh_ip(state: OLEDState) -> None:
    while True:
        state.ip = await asyncio.get_running_loop().run_in_executor(None, local_ip_line)
        await asyncio.sleep(10)


async def display_status(renderer: OLEDRenderer, state: OLEDState) -> None:
    while True:
        # I2C writes run outside the receiver; tablet traffic never drives redraws.
        await asyncio.get_running_loop().run_in_executor(None, renderer.render, state.lines())
        await asyncio.sleep(0.25)


async def run_display(device: Any, url: str) -> None:
    state = OLEDState()
    renderer = OLEDRenderer(device)
    tasks = [
        asyncio.create_task(receive_status(state, url)),
        asyncio.create_task(refresh_ip(state)),
        asyncio.create_task(display_status(renderer, state)),
    ]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
