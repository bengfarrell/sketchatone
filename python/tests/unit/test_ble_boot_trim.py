import json
from pathlib import Path
import shlex
import subprocess
import sys

import pytest

ROOT = Path(__file__).resolve().parents[3]


def run_trim(tmp_path, command, enabled=True, fail_service=False):
    source = (ROOT / "install-scripts/setup-pi-boot-trim.sh").read_text()
    source = source.split('case "${1:---install}"', 1)[0]
    if sys.platform == "darwin":
        source = source.replace("sed -i ", "sed -i '' ")
    config = tmp_path / "network.json"
    config.write_text(json.dumps({"bluetooth": {"enabled": enabled}}))
    script = "\n".join([
        f"export SKETCHATONE_BOOT_DIR={shlex.quote(str(tmp_path))}",
        f"export SKETCHATONE_NETWORK_CONFIG={shlex.quote(str(config))}",
        f"export SKETCHATONE_RUN_DIR={shlex.quote(str(tmp_path / 'run'))}",
        source,
        "check_root() { :; }",
        'systemctl() { echo "systemctl $*"; ' +
        ('return 1;' if fail_service else
         'if [ "$1" = list-unit-files ]; then echo "$3 enabled"; fi; return 0;') + ' }',
        command,
    ])
    return subprocess.run(["bash"], input=script, text=True, capture_output=True)


def write_boot_config(tmp_path, disabled=True):
    (tmp_path / "config.txt").write_text(
        "unrelated=1\n# >>> Sketchatone boot-trim >>>\n"
        "disable_splash=1\nboot_delay=0\n"
        + ("dtoverlay=disable-bt\n" if disabled else "")
        + "# <<< Sketchatone boot-trim <<<\n"
    )


def test_restore_bluetooth_only_preserves_other_trim_and_requires_reboot(tmp_path):
    write_boot_config(tmp_path)
    result = run_trim(tmp_path, "restore_bluetooth")
    assert result.returncode == 10, result.stdout + result.stderr
    config = (tmp_path / "config.txt").read_text()
    assert "disable-bt" not in config
    assert "disable_splash=1" in config and "boot_delay=0" in config and "unrelated=1" in config
    assert "unmask bluetooth.service" in result.stdout
    assert "unmask hciuart.service" in result.stdout
    assert "enable bluetooth.service" in result.stdout
    assert "ModemManager" not in result.stdout
    # A service restart before reboot must continue surfacing reboot-required.
    assert run_trim(tmp_path, "restore_bluetooth").returncode == 10


def test_trim_preserves_enabled_bluetooth_firmware_and_services(tmp_path):
    write_boot_config(tmp_path, disabled=False)
    result = run_trim(tmp_path, "load_bluetooth_setting; mask_services; patch_config_txt")
    assert result.returncode == 0, result.stdout + result.stderr
    assert "disable-bt" not in (tmp_path / "config.txt").read_text()
    assert "mask bluetooth.service" not in result.stdout
    assert "mask hciuart.service" not in result.stdout
    assert "mask ModemManager.service" in result.stdout


def test_trim_default_can_disable_bluetooth(tmp_path):
    write_boot_config(tmp_path, disabled=False)
    result = run_trim(tmp_path, "load_bluetooth_setting; mask_services; patch_config_txt",
                      enabled=False)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "dtoverlay=disable-bt" in (tmp_path / "config.txt").read_text()
    assert "mask bluetooth.service" in result.stdout


def test_restore_failures_are_not_silent(tmp_path):
    write_boot_config(tmp_path, disabled=False)
    result = run_trim(tmp_path, "restore_bluetooth", fail_service=True)
    assert result.returncode != 0


def test_restore_failures_are_not_hidden_by_conditional_invocation(tmp_path):
    write_boot_config(tmp_path, disabled=False)
    result = run_trim(tmp_path, 'restore_bluetooth || [ "$?" -eq 10 ]', fail_service=True)
    assert result.returncode != 0


def test_restore_never_edits_unmanaged_overlay(tmp_path):
    write_boot_config(tmp_path, disabled=False)
    config = tmp_path / "config.txt"
    config.write_text("dtoverlay=disable-bt\n" + config.read_text())
    result = run_trim(tmp_path, "restore_bluetooth")
    assert result.returncode == 10
    assert config.read_text().startswith("dtoverlay=disable-bt\n")


def test_pi_package_includes_optional_runtime_without_mac_dependency():
    source = (ROOT / "install-scripts/create-deb.sh").read_text()
    assert "bluez (>= 5.66)" in source
    depends = next(line for line in source.splitlines() if line.startswith("Depends:"))
    assert "rfkill" in depends.split(": ", 1)[1].split(", ")
    assert "'/opt/sketchatone/python[bluetooth]'" in source
    manifest = (ROOT / "python/pyproject.toml").read_text()
    assert '"dbus-next>=0.2.3; sys_platform == \'linux\'"' in manifest
