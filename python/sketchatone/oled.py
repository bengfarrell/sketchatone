"""Read-only status display for an optional SSD1306 OLED."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import subprocess
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from sketchatone.models.chord_mode import (
    chord_mode_prefers_flat, chord_mode_semitones, resolve_chord_mode_entry,
)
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


def describe_mode_chord(
    notes: List[Tuple[str, int]],
    root: str,
    entries: List[Any],
    selected_index: Optional[int] = None,
    pitch_offset: int = 0,
) -> Optional[Tuple[Optional[str], str]]:
    """Match chord entries while preserving their authored display labels."""
    pitches = {Note.index_of_notation(name) for name, _ in notes}
    if not pitches:
        return None
    inferred = describe_notes(notes).partition(": ")[2].partition("/")[0]
    matches = []
    for index, raw_entry in enumerate(entries):
        entry = resolve_chord_mode_entry(raw_entry)
        if entry is None:
            continue
        root_index = (Note.index_of_notation(root) + chord_mode_semitones(entry)) % 12
        chord_root = Note.notation_at_index(
            root_index, chord_mode_prefers_flat(entry, root),
        )
        chord = chord_root + entry["chordSuffix"]
        intervals = Note.chord_intervals[entry["chordSuffix"] or "maj"]
        expected = {(root_index + interval) % 12 for interval in intervals}
        if pitches != expected:
            continue
        display_label = raw_entry.get("display")
        sounding_root = Note.notation_at_index(
            (root_index + pitch_offset) % 12, prefer_flat="b" in chord_root,
        )
        label = sounding_root + entry["chordSuffix"]
        matches.append((index != selected_index, chord != inferred, display_label, label))
    if not matches:
        return None
    match = min(matches, key=lambda candidate: candidate[:2])
    return match[2], match[3]


def display_context(data: Dict[str, Any]) -> Tuple[int, Optional[str], List[Any]]:
    """Resolve the same first harmonic group and octave control as Perform."""
    config = data.get("config", {})
    if not isinstance(config, dict):
        raise ValueError("Invalid display configuration")
    strummer = config.get("strummer", {})
    if not isinstance(strummer, dict):
        raise ValueError("Invalid strummer configuration")
    pitch = strummer.get("pitch", {})
    harmonic = strummer.get("harmonicContext", {})
    rules = strummer.get("actionRules", {})
    if not all(isinstance(value, dict) for value in (pitch, harmonic, rules)):
        raise ValueError("Invalid harmonic display configuration")
    octave = pitch.get("startingOctave", 4)
    if type(octave) is not int or not 0 <= octave <= 8:
        raise ValueError("Invalid octave control value")
    groups = rules.get("groups", [])
    group_rules = rules.get("groupRules", [])
    if (not isinstance(groups, list) or not isinstance(group_rules, list)
            or not all(isinstance(group, dict) for group in groups)
            or not all(isinstance(rule, dict) and isinstance(rule.get("action"), dict)
                       and isinstance(rule.get("groupId"), str)
                       for rule in group_rules)):
        raise ValueError("Invalid harmonic group configuration")
    group_ids = {group.get("id") for group in groups if isinstance(group.get("id"), str)}
    for rule in group_rules:
        action = rule["action"]
        if (rule.get("groupId") not in group_ids
                or action.get("type") not in ("chord-mode", "chord-progression")):
            continue
        if action["type"] == "chord-progression":
            octave = action.get("octave", octave)
            if type(octave) is not int or not 0 <= octave <= 8:
                raise ValueError("Invalid progression octave")
            break
        root = harmonic.get("startingRoot", "C")
        if not isinstance(root, str) or Note.index_of_notation(root) < 0:
            raise ValueError("Invalid harmonic root")
        mode = data.get("harmonicContextMode", harmonic.get("startingMode", "major"))
        modes = strummer.get("chordModes", {})
        if not isinstance(mode, str) or not isinstance(modes, dict):
            raise ValueError("Invalid chord mode configuration")
        entries = modes.get(mode, [])
        if not isinstance(entries, list):
            raise ValueError("Invalid chord mode entries")
        return octave, root, entries
    return octave, None, []


@dataclass
class OLEDState:
    backend_connected: bool = False
    tablet_connected: bool = False
    chord: str = "Chord: --"
    pitch_offset: int = 0
    ip: str = "IP: checking..."
    octave: int = 4
    root: Optional[str] = None
    mode_entries: List[Any] = field(default_factory=list)
    notes: List[Tuple[str, int]] = field(default_factory=list)
    selected_index: Optional[int] = None

    def disconnect(self) -> None:
        self.backend_connected = False
        self.tablet_connected = False
        self.chord = "Chord: --"
        self.pitch_offset = 0
        self.octave = 4
        self.root = None
        self.mode_entries = []
        self.notes = []
        self.selected_index = None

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
            context = display_context(data) if kind == "config" else None
            self.chord = describe_notes(notes, offset)
            self.pitch_offset = offset
            self.notes = notes
            if context is not None:
                if self.mode_entries != context[2] or context[1] is None:
                    old_entry = new_entry = None
                    if (context[1] is not None and self.selected_index is not None
                            and self.selected_index < min(len(self.mode_entries), len(context[2]))):
                        old_entry = resolve_chord_mode_entry(self.mode_entries[self.selected_index])
                        new_entry = resolve_chord_mode_entry(context[2][self.selected_index])
                    if old_entry is not None and new_entry is not None:
                        old_entry.pop("display")
                        new_entry.pop("display")
                    if old_entry is None or new_entry is None or old_entry != new_entry:
                        self.selected_index = None
                self.octave, self.root, self.mode_entries = context
        elif kind == "action-event" and message.get("action") == "set-chord-from-mode":
            params = message.get("params")
            if (not isinstance(params, list) or not params or type(params[0]) is not int
                    or params[0] < 0
                    or (self.mode_entries and params[0] >= len(self.mode_entries))):
                raise ValueError("Invalid chord mode selection")
            self.selected_index = params[0]

    def lines(self) -> Tuple[str, ...]:
        if not self.backend_connected:
            return ("Sketchatone", "Backend offline", "Reconnecting...", self.ip)
        tablet = "Tablet: connected" if self.tablet_connected else "Tablet: waiting"
        root_index = Note.index_of_notation(self.root) if self.root is not None else 0
        octave = self.octave + (root_index + self.pitch_offset) // 12
        context = f"Oct:{octave}"
        chord = self.chord
        if self.root is not None:
            root = Note.notation_at_index(
                (root_index + self.pitch_offset) % 12, prefer_flat="b" in self.root,
            )
            context += f" Root:{root}"
            mode_chord = describe_mode_chord(
                self.notes, self.root, self.mode_entries, self.selected_index, self.pitch_offset,
            )
            if mode_chord is not None:
                display_label, name = mode_chord
                inferred, separator, bass = self.chord.partition(": ")[2].partition("/")
                if separator and inferred == name:
                    name += f"/{bass}"
                chord = f"{display_label}: {name}" if display_label else f"Chord: {name}"
        return (chord, context, tablet, self.ip)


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
