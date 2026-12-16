import asyncio
import json
import struct
from unittest.mock import AsyncMock, Mock

import pytest

from sketchatone.networking import NetworkConfigStore
from sketchatone.networking.ble import (
    BLESession, BluetoothManager, MAX_MESSAGE, Reassembler, fragment,
)


@pytest.mark.parametrize("size", [20, 244, 512])
def test_json_fragmentation_utf8_and_large_transfer(size):
    message = json.dumps({"type": "upload-config", "data": "é" * 10000}, ensure_ascii=False)
    receiver = Reassembler()
    frames = list(fragment(message, 65535, size))
    assert all(len(frame) <= size for frame in frames)
    results = [receiver.feed(frame) for frame in frames]
    assert [value for value in results if value is not None] == [message]


def test_sequence_wrap_supports_one_mib_at_minimum_mtu():
    message = '{"data":"' + "x" * (MAX_MESSAGE - 11) + '"}'
    assert len(message.encode()) == MAX_MESSAGE
    receiver = Reassembler()
    result = None
    for frame in fragment(message, 7):
        result = receiver.feed(frame)
    assert result == message


@pytest.mark.parametrize("frame", [
    b"", struct.pack("<BBHH", 2, 3, 0, 0),
    struct.pack("<BBHH", 1, 7, 0, 0),
    struct.pack("<BBHH", 1, 3, 0, 1),
    struct.pack("<BBHH", 1, 2, 0, 0),
    struct.pack("<BBHH", 1, 3, 0, 0) + b"\xff",
    struct.pack("<BBHH", 1, 3, 0, 0) + b"[]",
])
def test_explicit_error_resets_decoder(frame):
    receiver = Reassembler()
    with pytest.raises((ValueError, UnicodeError)):
        receiver.feed(frame)
    assert receiver.feed(next(fragment('{"ok":true}', 1))) == '{"ok":true}'


def test_inactivity_timeout_and_interleaving_and_sequence_rejection():
    now = [0]
    receiver = Reassembler(clock=lambda: now[0])
    frames = list(fragment(json.dumps({"data": "x" * 100}), 1))
    for frame in frames:
        now[0] += 9
        receiver.feed(frame)
    assert receiver.message_id is None  # total duration >10s is valid
    receiver.feed(frames[0])
    now[0] += 11
    with pytest.raises(ValueError, match="timed out"):
        receiver.feed(frames[1])
    receiver.feed(frames[0])
    with pytest.raises(ValueError, match="interleave"):
        receiver.feed(next(fragment("{}", 2)))
    receiver.feed(frames[0])
    with pytest.raises(ValueError, match="sequence"):
        receiver.feed(frames[2])


def test_message_limit_resets_state():
    with pytest.raises(ValueError, match="1 MiB"):
        list(fragment("x" * (MAX_MESSAGE + 1), 0))
    receiver = Reassembler()
    receiver.feed(struct.pack("<BBHH", 1, 1, 0, 0))
    receiver.payload = bytearray(MAX_MESSAGE)
    with pytest.raises(ValueError, match="1 MiB"):
        receiver.feed(struct.pack("<BBHH", 1, 2, 0, 1) + b"x")
    assert receiver.message_id is None


def test_optional_config_defaults_validation_and_preservation(tmp_path):
    store = NetworkConfigStore(tmp_path / "network.json")
    assert store.public_config()["bluetooth"] == {"enabled": False}
    store.save({"bluetooth": {"enabled": True}})
    assert not store.config["enabled"]
    store.save({"usb": {"enabled": True}})
    assert store.config["bluetooth"]["enabled"]
    assert NetworkConfigStore(store.path).public_config()["bluetooth"]["enabled"]
    for invalid in [None, [], {"enabled": 1}, {"enabled": "true"}]:
        with pytest.raises(ValueError, match="bluetooth"):
            store.save({"bluetooth": invalid})
    assert store.config["bluetooth"]["enabled"]
    path = tmp_path / "legacy.json"
    path.write_text('{"enabled":false}')
    assert not NetworkConfigStore(path).config["bluetooth"]["enabled"]


async def test_session_queue_preserves_strums_buttons_controls_and_coalesces_motion():
    session = BLESession("peer", AsyncMock())
    try:
        async def send(**data):
            await session.send(json.dumps({"type": "tablet-data", **data}))
        await send(x=1, buttons=0)
        await send(x=2, buttons=0)
        await send(x=3, buttons=0)
        assert len(session.pending) == 2
        await send(x=4, buttons=1)
        await send(x=5, buttons=1, strum={"notes": [60]})
        await send(x=6, buttons=1)
        await session.send('{"type":"config"}')
        queued = [json.loads(item[0]) for item in session.pending]
        assert [item.get("x") for item in queued] == [1, 4, 5, None]
        assert queued[2]["strum"]
        session.MAX_PENDING = len(session.pending)
        with pytest.raises(ConnectionError, match="overflow"):
            await session.send('{"type":"action-event"}')
        assert session.closed
    finally:
        session.close()
        await session.wait_closed()


async def test_session_writer_order_framing_and_iterator():
    frames = []
    async def notify(frame):
        frames.append(frame)
    session = BLESession("peer", notify, frame_size=512)
    await session.send('{"type":"config","data":"first"}')
    await session.send('{"type":"status"}')
    session.receive('{"type":"get-config"}')
    assert await session.__anext__() == '{"type":"get-config"}'
    await asyncio.sleep(.05)
    receiver = Reassembler()
    assert [receiver.feed(frame) for frame in frames] == [
        '{"type":"config","data":"first"}', '{"type":"status"}',
    ]
    session.close()
    await session.wait_closed()
    with pytest.raises(StopAsyncIteration):
        await session.__anext__()


async def test_auxiliary_and_keyboard_button_transitions_never_coalesce():
    session = BLESession("peer", AsyncMock())
    try:
        for aux, keys, state in [([], [], "hover"), ([1], [], "hover"),
                                 ([], [], "hover"), ([], ["A"], "hover"),
                                 ([], [], "hover"), ([], [], "contact")]:
            await session.send(json.dumps({
                "type": "tablet-data", "auxCodes": aux, "pressedKeys": keys, "state": state,
            }))
        assert len(session.pending) == 6
        assert not any(item[1] for item in session.pending)
    finally:
        session.close()
        await session.wait_closed()


async def test_real_server_client_lifecycle_dispatch_and_initial_snapshots():
    from sketchatone.cli.server import StrummerWebSocketServer
    server = StrummerWebSocketServer.__new__(StrummerWebSocketServer)
    server.clients = set()
    server.event_bus = Mock()
    server._get_config_data = Mock(return_value={"name": "saved"})
    server._resolve_device_name = Mock(return_value=None)
    server.tablet_client = None
    server._send_midi_input_status = AsyncMock()
    server.detecting_device_buttons = False
    sent = []

    async def notify(frame):
        sent.append(frame)

    session = BLESession("peer", notify, frame_size=512)
    handler = asyncio.create_task(server._handle_client(session))
    await asyncio.sleep(.08)
    session.receive('{"type":"set-throttle","throttleMs":42}')
    session.receive('{"type":"get-network-status"}')
    await asyncio.sleep(.03)
    server.event_bus.set_throttle.assert_called_once_with(42)
    server.event_bus.resume.assert_called_once()
    assert session in server.clients
    receiver = Reassembler()
    types = [json.loads(message)["type"] for frame in sent
             if (message := receiver.feed(frame)) is not None]
    assert types[:5] == ["config", "status", "button-detection-state",
                         "network-settings", "network-status"]
    assert types[-1] == "network-status"
    session.close()
    await handler
    await session.wait_closed()
    assert not server.clients
    server.event_bus.pause.assert_called_once()


async def test_client_cleanup_even_if_initial_snapshot_fails():
    from sketchatone.cli.server import StrummerWebSocketServer
    server = StrummerWebSocketServer.__new__(StrummerWebSocketServer)
    server.clients = set()
    server.event_bus = Mock()
    server._send_initial_client_state = AsyncMock(side_effect=ConnectionError("gone"))
    session = Mock(remote_address=("ble", "peer"))
    await server._handle_client(session)
    assert not server.clients
    server.event_bus.pause.assert_called_once()


async def test_lifecycle_nonblocking_failure_persists_and_wifi_independent(tmp_path, monkeypatch):
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"bluetooth": {"enabled": True}})
    callback = AsyncMock()
    manager = BluetoothManager(store, AsyncMock(), callback)
    monkeypatch.setattr("sketchatone.networking.ble.bluetooth_support",
                        lambda: (False, "Missing BlueZ dependency"))
    await manager.apply()
    assert manager.status["mode"] == "starting"
    assert manager.status["message"] == "Bluetooth client not connected."
    await manager.task
    assert manager.status["mode"] == "error"
    assert manager.status["enabled"]
    assert manager.status["error"] == "Missing BlueZ dependency"
    assert store.config["bluetooth"]["enabled"]
    assert not store.config["enabled"]
    await manager.stop()


@pytest.mark.parametrize("trim_available", [False, True])
async def test_lifecycle_unblocks_before_backend_start_and_shutdown_cleans_backend(
        tmp_path, monkeypatch, trim_available):
    pytest.importorskip("dbus_next")
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"bluetooth": {"enabled": True}})
    manager = BluetoothManager(store, AsyncMock(), AsyncMock())
    backend = Mock()
    starting = asyncio.Event()
    process = Mock(returncode=0, communicate=AsyncMock(return_value=(b"", b"")))
    spawn = AsyncMock(return_value=process)

    async def start():
        assert spawn.call_args.args == ("/usr/sbin/rfkill", "unblock", "bluetooth")
        process.communicate.assert_awaited()
        starting.set()
        await asyncio.Future()

    backend.start = start
    backend.stop = AsyncMock()
    monkeypatch.setattr("sketchatone.networking.ble.bluetooth_support", lambda: (True, None))
    monkeypatch.setattr("sketchatone.networking.ble.shutil.which", lambda command: {
        "rfkill": "/usr/sbin/rfkill",
        "sketchatone-boot-trim": "/usr/bin/trim" if trim_available else None,
    }.get(command))
    monkeypatch.setattr("sketchatone.networking.ble.asyncio.create_subprocess_exec", spawn)
    monkeypatch.setattr("sketchatone.networking.bluez.BlueZBackend", lambda *args: backend)
    await manager.apply()
    await asyncio.wait_for(starting.wait(), .1)
    assert [call.args for call in spawn.call_args_list] == (
        [("/usr/bin/trim", "--restore-bluetooth")] if trim_available else []
    ) + [("/usr/sbin/rfkill", "unblock", "bluetooth")]
    assert not manager.task.done()
    await manager.stop()
    backend.stop.assert_awaited_once()


async def test_disabled_bluetooth_does_not_unblock_radios(tmp_path, monkeypatch):
    manager = BluetoothManager(NetworkConfigStore(tmp_path / "network.json"),
                               AsyncMock(), AsyncMock())
    spawn = AsyncMock()
    monkeypatch.setattr("sketchatone.networking.ble.asyncio.create_subprocess_exec", spawn)
    await manager.apply()
    spawn.assert_not_awaited()
    assert manager.task is None


@pytest.mark.parametrize("failure,expected", [
    ("missing", "Install rfkill"),
    ("permission", "Permission denied"),
    ("exit", "rfkill exited with status 1"),
    ("timeout", "Timed out clearing the Bluetooth software block"),
])
async def test_radio_unblock_failures_are_reported_without_starting_backend(
        tmp_path, monkeypatch, caplog, failure, expected):
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"bluetooth": {"enabled": True}})
    manager = BluetoothManager(store, AsyncMock(), AsyncMock())
    process = Mock(
        returncode=None if failure == "timeout" else 1,
        communicate=AsyncMock(
            return_value=(b"", b"Permission denied" if failure == "permission" else b""),
            side_effect=asyncio.TimeoutError if failure == "timeout" else None,
        ),
        wait=AsyncMock(),
    )
    spawn = AsyncMock(return_value=process)
    monkeypatch.setattr("sketchatone.networking.ble.bluetooth_support", lambda: (True, None))
    monkeypatch.setattr("sketchatone.networking.ble.shutil.which", lambda command:
                        "/usr/sbin/rfkill" if command == "rfkill" and failure != "missing" else None)
    monkeypatch.setattr("sketchatone.networking.ble.asyncio.create_subprocess_exec", spawn)
    await manager.apply()
    await manager.task
    assert manager.status["mode"] == "error"
    assert expected in manager.status["error"]
    assert expected in caplog.text
    assert manager.backend is None
    assert store.config["bluetooth"]["enabled"]
    if failure == "missing":
        spawn.assert_not_awaited()
    elif failure == "timeout":
        process.kill.assert_called_once()
        process.wait.assert_awaited_once()
    await manager.stop()


async def test_radio_unblock_process_cleaned_up_when_bluetooth_disabled(tmp_path, monkeypatch):
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"bluetooth": {"enabled": True}})
    manager = BluetoothManager(store, AsyncMock(), AsyncMock())
    started = asyncio.Event()

    async def communicate():
        started.set()
        await asyncio.Future()

    process = Mock(returncode=None, communicate=communicate, wait=AsyncMock())
    monkeypatch.setattr("sketchatone.networking.ble.bluetooth_support", lambda: (True, None))
    monkeypatch.setattr("sketchatone.networking.ble.shutil.which", lambda command:
                        "/usr/sbin/rfkill" if command == "rfkill" else None)
    monkeypatch.setattr("sketchatone.networking.ble.asyncio.create_subprocess_exec",
                        AsyncMock(return_value=process))
    await manager.apply()
    await asyncio.wait_for(started.wait(), .1)
    store.save({"bluetooth": {"enabled": False}})
    await manager.apply()
    process.kill.assert_called_once()
    process.wait.assert_awaited_once()
    assert manager.status["mode"] == "disabled"
    assert manager.backend is None


async def test_lifecycle_boot_restoration_surfaces_reboot(tmp_path, monkeypatch):
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"bluetooth": {"enabled": True}})
    manager = BluetoothManager(store, AsyncMock(), AsyncMock())
    process = Mock(returncode=10, communicate=AsyncMock(return_value=(b"reboot", b"")))
    monkeypatch.setattr("sketchatone.networking.ble.bluetooth_support", lambda: (True, None))
    monkeypatch.setattr("sketchatone.networking.ble.shutil.which", lambda _: "/usr/bin/trim")
    spawn = AsyncMock(return_value=process)
    monkeypatch.setattr("sketchatone.networking.ble.asyncio.create_subprocess_exec", spawn)
    await manager.apply()
    await manager.task
    assert manager.status["mode"] == "reboot-required"
    assert manager.status["enabled"] and manager.status["rebootRequired"]
    assert spawn.call_args.args == ("/usr/bin/trim", "--restore-bluetooth")
    assert manager.backend is None
    assert store.config["bluetooth"]["enabled"]
    await manager.stop()


@pytest.mark.parametrize("returncode", [10, 1])
async def test_boot_restoration_reports_external_overlay_stdout_diagnostics(
        tmp_path, monkeypatch, caplog, returncode):
    import logging
    store = NetworkConfigStore(tmp_path / "network.json")
    store.save({"bluetooth": {"enabled": True}})
    manager = BluetoothManager(store, AsyncMock(), AsyncMock())
    diagnostic = (
        "Bluetooth restoration requires reboot. "
        "Any disable-bt outside the managed block must be removed manually."
    )
    process = Mock(returncode=returncode, communicate=AsyncMock(return_value=(
        ("\x1b[1;33m[WARNING]\x1b[0m " + diagnostic + "\n").encode(), b"",
    )))
    monkeypatch.setattr("sketchatone.networking.ble.bluetooth_support", lambda: (True, None))
    monkeypatch.setattr("sketchatone.networking.ble.shutil.which", lambda _: "/usr/bin/trim")
    monkeypatch.setattr("sketchatone.networking.ble.asyncio.create_subprocess_exec",
                        AsyncMock(return_value=process))
    caplog.set_level(logging.INFO, logger="sketchatone.networking.ble")
    await manager.apply()
    await manager.task
    assert diagnostic in manager.status["message"]
    assert "\x1b" not in manager.status["message"]
    assert "firmware restored" not in manager.status["message"]
    assert diagnostic in caplog.text
    assert "\x1b" not in caplog.text
    if returncode == 10:
        assert manager.status["mode"] == "reboot-required"
        assert manager.status["rebootRequired"]
    else:
        assert manager.status["mode"] == "error"
        assert diagnostic in manager.status["error"]
    await manager.stop()

@pytest.fixture
def backend():
    pytest.importorskip("dbus_next")
    from sketchatone.networking.bluez import BlueZBackend
    instance = BlueZBackend(AsyncMock(), AsyncMock())
    instance.require_peer = AsyncMock()
    return instance


async def test_open_negotiated_rx_read(backend):
    from dbus_next import Variant
    from dbus_next.service import ServiceInterface
    # Invoke original coroutine rather than dbus-next's export wrapper.
    method = next(item for item in ServiceInterface._get_methods(backend.rx)
                  if item.name == "ReadValue")
    for mtu, expected in [(23, 20), (247, 244), (517, 512)]:
        result = await method.fn(backend.rx, {
            "device": Variant("o", "/peer"), "mtu": Variant("q", mtu),
        })
        assert struct.unpack("<H", result)[0] == expected
        assert backend.frame_size == expected
    assert backend.rx.Flags == ["read", "write"]
    assert backend.tx.Flags == ["notify"]
    backend.require_peer.assert_awaited()


async def test_hello_gates_initial_snapshots_and_reuses_all_dispatch(backend):
    from dbus_next import Variant
    backend.negotiate(Variant("q", 247))
    backend.notifying = True
    backend.peer = "/peer"
    backend.notify = AsyncMock()
    calls = []

    async def handler(session):
        await session.send('{"type":"config"}')
        async for message in session:
            calls.append(json.loads(message)["type"])

    backend.handle_client = handler
    assert backend.session is None
    with pytest.raises(ValueError, match="ble-hello"):
        for frame in fragment('{"type":"get-network-settings"}', 1):
            backend.receive(frame, "/peer")
    for frame in fragment('{"type":"ble-hello"}', 2):
        backend.receive(frame, "/peer")
    session = backend.session
    assert session.frame_size == 244
    for command in ["restart-service", "apply-config", "apply-network-settings",
                    "set-throttle", "get-midi-devices", "trigger-button"]:
        for frame in fragment(json.dumps({"type": command}), 3):
            backend.receive(frame, "/peer")
    await asyncio.sleep(.03)
    assert calls == ["restart-service", "apply-config", "apply-network-settings",
                     "set-throttle", "get-midi-devices", "trigger-button"]
    assert backend.notify.await_count
    await backend.stop()
    assert session.closed
    assert not backend.notifying


async def test_backend_partial_start_cleanup_unregisters_and_unexports(backend):
    backend.bus = Mock()
    backend.gatt_manager = AsyncMock()
    backend.ad_manager = AsyncMock()
    backend.registered_app = True
    backend.exports = ["/root", "/root/service"]
    bus = backend.bus
    await backend.stop()
    backend.gatt_manager.call_unregister_application.assert_awaited_once()
    backend.ad_manager.call_unregister_advertisement.assert_not_awaited()
    assert bus.unexport.call_count == 2
    bus.disconnect.assert_called_once()


async def test_backend_exports_registers_advertises_and_cleans_up(backend, monkeypatch):
    from dbus_next import MessageType
    adapter = "/org/bluez/hci0"
    object_manager = Mock()
    object_manager.call_get_managed_objects = AsyncMock(return_value={
        adapter: {"org.bluez.GattManager1": {}, "org.bluez.LEAdvertisingManager1": {}},
    })
    gatt = AsyncMock()
    advertising = AsyncMock()
    properties = AsyncMock()
    interfaces = {
        "org.freedesktop.DBus.ObjectManager": object_manager,
        "org.freedesktop.DBus.Properties": properties,
        "org.bluez.GattManager1": gatt,
        "org.bluez.LEAdvertisingManager1": advertising,
    }

    async def proxy(path, interface):
        return interfaces[interface]

    backend.proxy = proxy
    bus = Mock()
    bus.call = AsyncMock(return_value=Mock(message_type=MessageType.METHOD_RETURN))
    async def wait_for_disconnect():
        await asyncio.Future()
    bus.wait_for_disconnect = wait_for_disconnect
    connection = Mock(connect=AsyncMock(return_value=bus))
    monkeypatch.setattr("sketchatone.networking.bluez.MessageBus", lambda **kwargs: connection)
    await backend.start()
    assert bus.export.call_count == 5
    assert backend.adapter == adapter
    gatt.call_register_application.assert_awaited_once()
    advertising.call_register_advertisement.assert_awaited_once()
    assert backend.on_status.call_args.kwargs["mode"] == "advertising"
    assert backend.on_status.call_args.kwargs["message"] == "Bluetooth client not connected."
    assert len(backend.gatt_objects()) == 3
    await backend.stop()
    advertising.call_unregister_advertisement.assert_awaited_once()
    gatt.call_unregister_application.assert_awaited_once()
    assert bus.unexport.call_count == 5
    assert not backend.tasks
    bus.disconnect.assert_called_once()


@pytest.mark.parametrize("paired,trusted", [(False, False), (False, True), (True, False), (True, True)])
async def test_backend_open_access_and_single_peer_enforced(backend, paired, trusted):
    from dbus_next import DBusError, Variant
    from sketchatone.networking.bluez import BlueZBackend
    backend.require_peer = BlueZBackend.require_peer.__get__(backend)
    backend._refresh_devices = AsyncMock()
    backend.devices = {"/peer": {
        "Connected": Variant("b", True), "Paired": Variant("b", paired),
        "Trusted": Variant("b", trusted),
    }}
    await backend.require_peer("/peer")
    backend.peer = "/other"
    with pytest.raises(DBusError):
        await backend.require_peer("/peer")
    backend.peer = None
    backend.devices["/other"] = {"Connected": Variant("b", True)}
    with pytest.raises(DBusError):
        await backend.require_peer("/peer")
    backend.devices.clear()
    with pytest.raises(DBusError):
        await backend.require_peer("/peer")


async def test_unpaired_client_reads_subscribes_and_dispatches_without_agent(backend):
    from dbus_next import Variant
    from dbus_next.service import ServiceInterface
    from sketchatone.networking.bluez import BlueZBackend
    backend.require_peer = BlueZBackend.require_peer.__get__(backend)
    backend._refresh_devices = AsyncMock()
    # No Paired/Trusted properties or pairing agent are needed.
    backend.devices = {"/peer": {"Connected": Variant("b", True)}}
    backend.notify = AsyncMock()
    commands = []

    async def handler(session):
        async for message in session:
            commands.append(json.loads(message))

    backend.handle_client = handler
    methods = {item.name: item for item in ServiceInterface._get_methods(backend.rx)}
    options = {"device": Variant("o", "/peer"), "mtu": Variant("q", 247)}
    capabilities = await methods["ReadValue"].fn(backend.rx, options)
    assert struct.unpack("<H", capabilities)[0] == 244
    await backend.subscribe()
    for frame in fragment('{"type":"ble-hello"}', 1):
        await methods["WriteValue"].fn(backend.rx, frame, options)
    for frame in fragment('{"type":"get-network-settings"}', 2):
        await methods["WriteValue"].fn(backend.rx, frame, options)
    await asyncio.sleep(.01)
    assert commands == [{"type": "get-network-settings"}]
    assert backend.on_status.call_args.kwargs["mode"] == "connected"
    assert backend.on_status.call_args.kwargs["message"] == "Bluetooth client connected."
    await backend.stop()


async def test_disconnect_reports_concise_bluetooth_status(backend):
    backend.disconnect("BLE notifications stopped")
    await asyncio.sleep(0)
    backend.on_status.assert_awaited_once_with(
        mode="advertising", error=None, message="Bluetooth client not connected.",
    )
    await backend.stop()


@pytest.mark.parametrize("path", [
    "/org/bluez/hci1/dev_OTHER",
    "/org/bluez/hci01/dev_OTHER",
    "/org/bluez/hci0",
])
def test_device_signals_ignore_other_adapters(backend, path):
    from dbus_next import Message, MessageType, Variant
    backend.adapter = "/org/bluez/hci0"
    backend.peer = backend.adapter + "/dev_PEER"
    backend.devices = {backend.peer: {"Connected": Variant("b", True)}}
    backend.disconnect = Mock()
    backend._signal(Message(
        message_type=MessageType.SIGNAL, path=path,
        interface="org.freedesktop.DBus.Properties", member="PropertiesChanged",
        signature="sa{sv}as",
        body=["org.bluez.Device1", {"Connected": Variant("b", True)}, []],
    ))
    assert list(backend.devices) == [backend.peer]
    backend.disconnect.assert_not_called()


@pytest.mark.parametrize("property_name", ["Paired", "Trusted"])
async def test_open_peer_retained_when_pairing_or_trust_removed(backend, property_name):
    from dbus_next import Message, MessageType, Variant
    backend.adapter = "/org/bluez/hci0"
    backend.peer = backend.adapter + "/dev_PEER"
    backend.devices = {backend.peer: {
        name: Variant("b", True) for name in ("Connected", "Paired", "Trusted")
    }}
    session = Mock()
    backend.session = session
    backend.notifying = True
    backend._signal(Message(
        message_type=MessageType.SIGNAL, path=backend.peer,
        interface="org.freedesktop.DBus.Properties", member="PropertiesChanged",
        signature="sa{sv}as",
        body=["org.bluez.Device1", {property_name: Variant("b", False)}, []],
    ))
    session.close.assert_not_called()
    assert backend.peer is not None
    assert backend.session is session
    assert backend.notifying
    backend.session = None
    await backend.stop()


@pytest.mark.parametrize("property_name", ["Paired", "Trusted"])
def test_active_peer_retained_when_pairing_or_trust_stays_true(backend, property_name):
    from dbus_next import Message, MessageType, Variant
    backend.adapter = "/org/bluez/hci0"
    backend.peer = backend.adapter + "/dev_PEER"
    backend.devices = {backend.peer: {
        name: Variant("b", True) for name in ("Connected", "Paired", "Trusted")
    }}
    backend.disconnect = Mock()
    backend._signal(Message(
        message_type=MessageType.SIGNAL, path=backend.peer,
        interface="org.freedesktop.DBus.Properties", member="PropertiesChanged",
        signature="sa{sv}as",
        body=["org.bluez.Device1", {property_name: Variant("b", True)}, []],
    ))
    backend.disconnect.assert_not_called()
