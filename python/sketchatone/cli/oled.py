"""Launch the optional OLED client without starting a backend."""

from __future__ import annotations

import argparse
import asyncio
import logging
import signal

from sketchatone.ui.bridge import validate_connect_url


def _connect_url(value: str) -> str:
    try:
        return validate_connect_url(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(str(exc)) from exc


def _address(value: str) -> int:
    try:
        address = int(value, 0)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Use an I2C address such as 0x3C") from exc
    if not 0x08 <= address <= 0x77:
        raise argparse.ArgumentTypeError("I2C address must be between 0x08 and 0x77")
    return address


def _bus(value: str) -> int:
    try:
        bus = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("I2C bus must be a non-negative integer") from exc
    if bus < 0:
        raise argparse.ArgumentTypeError("I2C bus must be a non-negative integer")
    return bus


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Sketchatone 128x64 SSD1306 OLED status client")
    parser.add_argument("--connect", type=_connect_url, default="ws://127.0.0.1:8081",
                        help="Existing backend WebSocket URL (default: ws://127.0.0.1:8081)")
    parser.add_argument("--bus", type=_bus, default=1, help="I2C bus (default: 1)")
    parser.add_argument("--address", type=_address, default=0x3C,
                        help="I2C address (default: 0x3C)")
    parser.add_argument("--rotate", type=int, choices=(0, 2), default=0,
                        help="Rotation: 0 normal, 2 upside down")
    return parser


async def _run(device, url: str) -> None:
    from sketchatone.oled import run_display

    loop = asyncio.get_running_loop()
    task = asyncio.current_task()
    for signum in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(signum, task.cancel)
    try:
        await run_display(device, url)
    finally:
        for signum in (signal.SIGINT, signal.SIGTERM):
            loop.remove_signal_handler(signum)


def main(argv=None) -> int:
    args = build_arg_parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    try:
        from luma.core.error import Error as OLEDError
        from luma.core.interface.serial import i2c
        from luma.oled.device import ssd1306
    except ImportError as exc:
        logging.error("OLED dependencies missing (%s); install sketchatone[oled]", exc)
        return 1
    device = None
    result = 0
    try:
        device = ssd1306(i2c(port=args.bus, address=args.address),
                         width=128, height=64, rotate=args.rotate)
        asyncio.run(_run(device, args.connect))
    except (asyncio.CancelledError, KeyboardInterrupt):
        pass
    except (OSError, RuntimeError, OLEDError) as exc:
        logging.error("OLED failed: %s. Check wiring, I2C enablement and i2c group access.", exc)
        result = 1
    finally:
        if device is not None:
            try:
                device.cleanup()
            except (OSError, OLEDError) as exc:
                logging.error("Could not clear OLED on exit: %s", exc)
                result = 1
    return result


if __name__ == "__main__":
    raise SystemExit(main())
