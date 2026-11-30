import stat
import subprocess
from unittest.mock import AsyncMock, Mock

import pytest

from sketchatone.cli import network_setup
from sketchatone.networking import NetworkConfigStore, NetworkManager
from sketchatone.networking.manager import NetworkCommandError


def mock_profiles(monkeypatch, profiles, active=()):
    def nmcli(*arguments):
        if arguments == ("--get-values", "UUID", "connection", "show", "--active"):
            return "\n".join(active)
        if arguments == ("--terse", "--fields", "UUID,TYPE", "connection", "show"):
            return "\n".join(f"{key}:{value.get('type', 'wifi')}"
                             for key, value in profiles.items())
        name = arguments[arguments.index("--get-values") + 1]
        profile = profiles[arguments[-1]]
        if name.endswith(".psk"):
            assert "--show-secrets" in arguments
        return profile.get(name, {
            "connection.interface-name": "",
            "connection.autoconnect": "yes",
            "connection.autoconnect-priority": "0",
            "802-11-wireless.mode": "infrastructure",
            "802-11-wireless.hidden": "no",
            "802-11-wireless-security.key-mgmt": "wpa-psk",
            "802-11-wireless-security.psk": "saved-password",
        }.get(name, ""))
    monkeypatch.setattr(network_setup, "_nmcli", nmcli)


def test_fresh_config_imports_active_wifi_and_enables_private_fallback(tmp_path, monkeypatch):
    mock_profiles(monkeypatch, {
        "phone": {"802-11-wireless.ssid": "Phone", "connection.autoconnect-priority": "100"},
        "home": {
            "type": "802-11-wireless",
            "802-11-wireless.ssid": " Home:Wi-Fi\\ ",
            "802-11-wireless.hidden": "yes",
        },
    }, active=["home"])
    store = NetworkConfigStore(tmp_path / "network.json")

    assert network_setup.initialize_networking(store)
    config = store.load()
    assert config["enabled"] and config["wifi"]["enabled"]
    assert config["wifi"]["interface"] == "wlan0"
    assert [network["id"] for network in config["wifi"]["networks"]] == ["home", "phone"]
    assert config["wifi"]["networks"][0]["ssid"] == " Home:Wi-Fi\\ "
    assert config["wifi"]["networks"][0]["hidden"]
    assert config["wifi"]["networks"][0]["password"] == "saved-password"
    assert config["wifi"]["hotspot"] == {
        "ssid": "Sketchatone", "password": "sketchatone", "address": "192.168.50.1/24",
    }
    assert not config["usb"]["enabled"]
    assert stat.S_IMODE((tmp_path / "network.json").stat().st_mode) == 0o600
    assert "saved-password" not in repr(store.public_config())
    assert "password" not in store.public_config()["wifi"]["hotspot"]


@pytest.mark.parametrize("enabled", [False, True])
def test_existing_config_preserved_without_querying_os(tmp_path, monkeypatch, enabled):
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"enabled": enabled, "wifi": {"hotspot": {"password": "custom-password"}}})
    original = (tmp_path / "network.json").read_bytes()
    query = Mock(side_effect=AssertionError("Existing settings must not be imported again"))
    monkeypatch.setattr(network_setup, "_nmcli", query)

    assert not network_setup.initialize_networking(store)
    assert (tmp_path / "network.json").read_bytes() == original
    query.assert_not_called()


def test_import_skips_ineligible_profiles_and_warns_on_unsupported_security(monkeypatch, capsys):
    mock_profiles(monkeypatch, {
        "ethernet": {"type": "802-3-ethernet"},
        "other-interface": {"connection.interface-name": "wlan1"},
        "manual": {"connection.autoconnect": "no"},
        "ap": {"802-11-wireless.mode": "ap"},
        "enterprise": {"802-11-wireless-security.key-mgmt": "wpa-eap"},
        "open": {"802-11-wireless-security.key-mgmt": "", "802-11-wireless.ssid": "Open"},
    })
    assert network_setup.saved_wifi_networks("wlan0") == [{
        "id": "open", "ssid": "Open", "hidden": False, "password": None,
    }]
    assert "enterprise uses unsupported security" in capsys.readouterr().err


def test_missing_saved_password_fails_without_creating_config(tmp_path, monkeypatch):
    mock_profiles(monkeypatch, {"home": {"802-11-wireless-security.psk": ""}})
    with pytest.raises(ValueError, match="no saved password"):
        network_setup.initialize_networking(NetworkConfigStore(tmp_path / "network.json"))
    assert not (tmp_path / "network.json").exists()


def test_nmcli_query_preserves_values_and_never_reports_secret_output(monkeypatch):
    run = Mock(return_value=subprocess.CompletedProcess([], 0, stdout=" leading:slash\\ \n"))
    monkeypatch.setattr(network_setup.subprocess, "run", run)
    assert network_setup._nmcli("--get-values", "field") == " leading:slash\\ "
    assert run.call_args.args[0] == ["nmcli", "--escape", "no", "--get-values", "field"]
    run.side_effect = subprocess.CalledProcessError(1, ["nmcli"], stderr="private-password")
    with pytest.raises(RuntimeError) as error:
        network_setup._nmcli("--get-values", "field")
    assert "private-password" not in str(error.value)


@pytest.mark.parametrize("networks", [[], [{"id": "home", "ssid": "Home", "password": "home-password"}]])
async def test_provisioned_defaults_activate_hotspot_when_wifi_unavailable(
    tmp_path, monkeypatch, networks,
):
    monkeypatch.setattr(network_setup, "saved_wifi_networks", lambda _: networks)
    store = NetworkConfigStore(tmp_path / "network.json")
    network_setup.initialize_networking(store)
    manager = NetworkManager(store)
    manager._active_config = store.load()
    monkeypatch.setattr(manager, "_snapshot_active_connections", AsyncMock(return_value=[]))
    attempts = []

    async def activate(contents, prefix, interface, **kwargs):
        attempts.append(prefix)
        if prefix.startswith("sketchnet-wifi"):
            raise NetworkCommandError("Saved network unavailable")
        assert "mode=ap" in contents
        assert "psk=sketchatone" in contents
        assert "method=shared" in contents
        return "hotspot-uuid"

    monkeypatch.setattr(manager, "_install_and_activate", activate)
    success = AsyncMock()
    monkeypatch.setattr(manager, "_connection_succeeded", success)
    await manager._apply_configuration(store.load(), reconnect=False)

    assert attempts == (["sketchnet-wifi-home"] if networks else []) + ["sketchnet-hotspot"]
    assert success.call_args.args[:3] == ("hotspot", "wlan0", "hotspot-uuid")


def test_cli_reports_provisioning_errors_without_success(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(network_setup.sys, "platform", "linux")
    monkeypatch.setattr(network_setup.os, "geteuid", lambda: 0)
    monkeypatch.setattr(network_setup.sys, "argv", [
        "network_setup", "--network-config", str(tmp_path / "network.json"),
    ])
    monkeypatch.setattr(network_setup, "_nmcli", Mock(side_effect=RuntimeError("NetworkManager unavailable")))
    assert network_setup.main() == 1
    output = capsys.readouterr()
    assert "Network setup failed" in output.err
    assert "Created" not in output.out
    assert not (tmp_path / "network.json").exists()


def test_cli_reports_default_access_and_preserves_later_edits(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(network_setup.sys, "platform", "linux")
    monkeypatch.setattr(network_setup.os, "geteuid", lambda: 0)
    monkeypatch.setattr(network_setup.sys, "argv", [
        "network_setup", "--network-config", str(tmp_path / "network.json"),
    ])
    mock_profiles(monkeypatch, {})
    assert network_setup.main() == 0
    output = capsys.readouterr().out
    assert "Fallback Wi-Fi: Sketchatone; default password: sketchatone" in output
    assert "http://192.168.50.1" in output
    assert "Change the public default password" in output
    NetworkConfigStore(tmp_path / "network.json").save({"enabled": False})
    assert network_setup.main() == 0
    assert "preserved" in capsys.readouterr().out
    assert not NetworkConfigStore(tmp_path / "network.json").load()["enabled"]
