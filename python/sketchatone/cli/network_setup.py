"""Initialize packaged Pi networking without overwriting existing settings."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import subprocess
import sys
from typing import Any

from ..networking import NetworkConfigStore


NETWORK_CONFIG = "/etc/sketchatone/network.json"
DEFAULT_HOTSPOT_PASSWORD = "sketchatone"


def _nmcli(*arguments: str) -> str:
    try:
        result = subprocess.run(
            ["nmcli", "--escape", "no", *arguments],
            check=True, capture_output=True, text=True, timeout=10,
            env={**os.environ, "LC_ALL": "C"},
        )
    except subprocess.CalledProcessError as error:
        # Do not include command output: profile queries can contain credentials.
        raise RuntimeError("Could not read saved Wi-Fi settings from NetworkManager.") from error
    return result.stdout.removesuffix("\n")


def saved_wifi_networks(interface: str) -> list[dict[str, Any]]:
    """Import autoconnecting personal/open networks, preferring the active one."""
    active = set(_nmcli("--get-values", "UUID", "connection", "show", "--active").splitlines())
    profiles = _nmcli("--terse", "--fields", "UUID,TYPE", "connection", "show")
    candidates = []
    for profile in profiles.splitlines():
        connection_uuid, kind = profile.split(":", 1)
        if kind not in ("wifi", "802-11-wireless"):
            continue

        def field(name: str, *, secret: bool = False) -> str:
            arguments = ["--get-values", name, "connection", "show", "uuid", connection_uuid]
            if secret:
                arguments.insert(0, "--show-secrets")
            return _nmcli(*arguments)

        bound_interface = field("connection.interface-name")
        if bound_interface and bound_interface != interface:
            continue
        if field("connection.autoconnect") != "yes":
            continue
        if field("802-11-wireless.mode") not in ("", "infrastructure"):
            continue
        key_management = field("802-11-wireless-security.key-mgmt")
        if key_management not in ("", "wpa-psk"):
            print(
                f"Warning: Wi-Fi profile {connection_uuid} uses unsupported security; "
                "it was not imported into Sketchatone.",
                file=sys.stderr,
            )
            continue
        password = field("802-11-wireless-security.psk", secret=True) if key_management else None
        if key_management and not password:
            raise ValueError(
                f"Wi-Fi profile {connection_uuid} has no saved password; "
                "save its password in NetworkManager before provisioning."
            )
        network = {
            "id": connection_uuid,
            "ssid": field("802-11-wireless.ssid"),
            "hidden": field("802-11-wireless.hidden") == "yes",
            "password": password,
        }
        priority = int(field("connection.autoconnect-priority"))
        candidates.append((connection_uuid not in active, -priority, connection_uuid, network))
    candidates.sort(key=lambda candidate: candidate[:3])
    return [candidate[3] for candidate in candidates]


def initialize_networking(store: NetworkConfigStore) -> bool:
    """Create private defaults once; explicit disabled/custom settings win."""
    if Path(store.path).exists():
        return False
    store.save({
        "enabled": True,
        "wifi": {
            "networks": saved_wifi_networks("wlan0"),
            "hotspot": {"password": DEFAULT_HOTSPOT_PASSWORD},
        },
    })
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--network-config", default=NETWORK_CONFIG)
    args = parser.parse_args()
    if sys.platform != "linux" or os.geteuid() != 0:
        print("Run network setup as root on Linux.", file=sys.stderr)
        return 1
    store = NetworkConfigStore(args.network_config)
    try:
        created = initialize_networking(store)
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired) as error:
        print(f"Network setup failed: {error}", file=sys.stderr)
        return 1
    if created:
        count = len(store.public_config()["wifi"]["networks"])
        print(f"Created {store.path}; imported {count} Wi-Fi networks.")
        print("Fallback Wi-Fi: Sketchatone; default password: " + DEFAULT_HOTSPOT_PASSWORD)
        print("Dashboard: http://192.168.50.1 (when HTTP uses port 80).")
        print("Change the public default password in System > Networking before use on untrusted networks.")
    else:
        print(f"Existing {store.path} preserved.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
