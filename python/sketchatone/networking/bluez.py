"""BlueZ D-Bus GATT implementation. Imported only after BLE is enabled."""

import asyncio
import json
import logging
import struct

from dbus_next import BusType, Variant, DBusError, Message, MessageType
from dbus_next.aio import MessageBus
from dbus_next.constants import PropertyAccess
from dbus_next.service import ServiceInterface, dbus_property, method

from .ble import BLESession, Reassembler, SERVICE_UUID, RX_UUID, TX_UUID, OPEN_ACCESS_MESSAGE

LOG = logging.getLogger(__name__)
ROOT = "/com/sketchatone/ble"
SERVICE = ROOT + "/service0"
RX = SERVICE + "/rx"
TX = SERVICE + "/tx"
ADVERTISEMENT = ROOT + "/advertisement0"


class Application(ServiceInterface):
    def __init__(self, backend):
        super().__init__("org.freedesktop.DBus.ObjectManager")
        self.backend = backend

    @method()
    def GetManagedObjects(self) -> "a{oa{sa{sv}}}":
        return {
            path: {interface.name: {
                name: Variant(signature, value)
                for name, (signature, value) in properties.items()
            }}
            for path, interface, properties in self.backend.gatt_objects()
        }


class Service(ServiceInterface):
    def __init__(self):
        super().__init__("org.bluez.GattService1")

    @dbus_property(access=PropertyAccess.READ)
    def UUID(self) -> "s":
        return SERVICE_UUID

    @dbus_property(access=PropertyAccess.READ)
    def Primary(self) -> "b":
        return True

    @dbus_property(access=PropertyAccess.READ)
    def Includes(self) -> "ao":
        return []


class Characteristic(ServiceInterface):
    def __init__(self, backend, rx):
        super().__init__("org.bluez.GattCharacteristic1")
        self.backend = backend
        self.rx = rx
        self.value = b""

    @dbus_property(access=PropertyAccess.READ)
    def UUID(self) -> "s":
        return RX_UUID if self.rx else TX_UUID

    @dbus_property(access=PropertyAccess.READ)
    def Service(self) -> "o":
        return SERVICE

    @dbus_property(access=PropertyAccess.READ)
    def Flags(self) -> "as":
        return ["read", "write"] if self.rx else ["notify"]

    @dbus_property(access=PropertyAccess.READ)
    def Value(self) -> "ay":
        return self.value

    @dbus_property(access=PropertyAccess.READ)
    def Notifying(self) -> "b":
        return not self.rx and self.backend.notifying

    @method()
    async def ReadValue(self, options: "a{sv}") -> "ay":
        if not self.rx:
            raise DBusError("org.bluez.Error.NotPermitted", "TX is notification-only")
        device = options.get("device")
        if not device:
            raise DBusError("org.bluez.Error.NotAuthorized", "BLE read requires a device identity")
        if options.get("offset", Variant("q", 0)).value:
            raise DBusError("org.bluez.Error.InvalidOffset", "BLE RX negotiation has no offsets")
        await self.backend.require_peer(device.value)
        size = self.backend.negotiate(options.get("mtu"))
        return struct.pack("<H", size)

    @method()
    async def WriteValue(self, value: "ay", options: "a{sv}"):
        if not self.rx:
            raise DBusError("org.bluez.Error.NotPermitted", "TX is notification-only")
        try:
            if options.get("offset", Variant("q", 0)).value != 0:
                raise ValueError("BLE long/offset writes are not supported")
            if options.get("type", Variant("s", "request")).value != "request":
                raise ValueError("BLE RX requires write-with-response")
            device = options.get("device")
            if not device:
                raise ValueError("BLE write requires a device identity")
            await self.backend.require_peer(device.value)
            self.backend.receive(value, device.value, options.get("mtu"))
        except ValueError as error:
            self.backend.reassembler.reset()
            LOG.warning("BLE RX rejected: %s", error)
            raise DBusError("org.bluez.Error.Failed", str(error))

    @method()
    async def StartNotify(self):
        if self.rx:
            raise DBusError("org.bluez.Error.NotSupported", "RX cannot notify")
        await self.backend.subscribe()

    @method()
    def StopNotify(self):
        if not self.rx:
            self.backend.disconnect("BLE notifications stopped")


class Advertisement(ServiceInterface):
    def __init__(self, backend):
        super().__init__("org.bluez.LEAdvertisement1")
        self.backend = backend

    @dbus_property(access=PropertyAccess.READ)
    def Type(self) -> "s":
        return "peripheral"

    @dbus_property(access=PropertyAccess.READ)
    def ServiceUUIDs(self) -> "as":
        return [SERVICE_UUID]

    @dbus_property(access=PropertyAccess.READ)
    def LocalName(self) -> "s":
        return "Sketchatone"

    @method()
    def Release(self):
        if not self.backend.stopping:
            self.backend.failure = "BlueZ released the Bluetooth advertisement"
            self.backend.finished.set()


class BlueZBackend:
    def __init__(self, handle_client, on_status):
        self.handle_client = handle_client
        self.on_status = on_status
        self.bus = None
        self.adapter = None
        self.objects = {}
        self.devices = {}
        self.session = None
        self.peer = None
        self.notifying = False
        self.reassembler = Reassembler()
        self.tasks = set()
        self.exports = []
        self.registered_app = False
        self.registered_advertisement = False
        self.stopping = False
        self.finished = asyncio.Event()
        self.failure = None
        self.frame_size = 20
        self.service = Service()
        self.rx = Characteristic(self, True)
        self.tx = Characteristic(self, False)

    def gatt_objects(self):
        return [
            (SERVICE, self.service, {"UUID": ("s", SERVICE_UUID),
                                    "Primary": ("b", True), "Includes": ("ao", [])}),
            (RX, self.rx, {"UUID": ("s", RX_UUID), "Service": ("o", SERVICE),
                          "Flags": ("as", self.rx.Flags)}),
            (TX, self.tx, {"UUID": ("s", TX_UUID), "Service": ("o", SERVICE),
                          "Flags": ("as", self.tx.Flags), "Value": ("ay", self.tx.value),
                          "Notifying": ("b", self.notifying)}),
        ]

    def spawn(self, coroutine):
        task = asyncio.create_task(coroutine)
        self.tasks.add(task)

        def done(completed):
            self.tasks.discard(completed)
            if not completed.cancelled() and completed.exception():
                LOG.error("BLE task failed", exc_info=(
                    type(completed.exception()), completed.exception(),
                    completed.exception().__traceback__,
                ))
                self.failure = "Bluetooth client/session task failed"
                self.finished.set()
        task.add_done_callback(done)
        return task

    async def proxy(self, path, interface):
        introspection = await self.bus.introspect("org.bluez", path)
        return self.bus.get_proxy_object("org.bluez", path, introspection).get_interface(interface)

    async def start(self):
        self.bus = await MessageBus(bus_type=BusType.SYSTEM).connect()
        self.object_manager = await self.proxy("/", "org.freedesktop.DBus.ObjectManager")
        self.objects = await self.object_manager.call_get_managed_objects()
        adapters = [
            path for path, interfaces in self.objects.items()
            if "org.bluez.GattManager1" in interfaces and
            "org.bluez.LEAdvertisingManager1" in interfaces
        ]
        if not adapters:
            raise RuntimeError("No BlueZ LE peripheral adapter. Check rfkill, Pi firmware and reboot.")
        self.adapter = sorted(adapters)[0]
        properties = await self.proxy(self.adapter, "org.freedesktop.DBus.Properties")
        await properties.call_set("org.bluez.Adapter1", "Powered", Variant("b", True))
        self.gatt_manager = await self.proxy(self.adapter, "org.bluez.GattManager1")
        self.ad_manager = await self.proxy(self.adapter, "org.bluez.LEAdvertisingManager1")
        for path, interface in [
            (ROOT, Application(self)), (SERVICE, self.service), (RX, self.rx),
            (TX, self.tx), (ADVERTISEMENT, Advertisement(self)),
        ]:
            self.bus.export(path, interface)
            self.exports.append(path)
        # Raw signal matching also observes devices created after advertising.
        rule = "type='signal',sender='org.bluez'"
        reply = await self.bus.call(Message(
            destination="org.freedesktop.DBus", path="/org/freedesktop/DBus",
            interface="org.freedesktop.DBus", member="AddMatch", signature="s", body=[rule],
        ))
        if reply.message_type == MessageType.ERROR:
            raise RuntimeError("Could not subscribe to BlueZ lifecycle signals")
        self.bus.add_message_handler(self._signal)
        await self._refresh_devices()
        await self.gatt_manager.call_register_application(ROOT, {})
        self.registered_app = True
        await self.ad_manager.call_register_advertisement(ADVERTISEMENT, {})
        self.registered_advertisement = True
        self.spawn(self._expiry())
        self.spawn(self._bus_disconnect())
        await self.on_status(mode="advertising", error=None, message=OPEN_ACCESS_MESSAGE)

    async def _refresh_devices(self):
        objects = await self.object_manager.call_get_managed_objects()
        self.devices = {
            path: interfaces["org.bluez.Device1"] for path, interfaces in objects.items()
            if path.startswith(self.adapter + "/") and "org.bluez.Device1" in interfaces
        }

    def connected(self):
        return [path for path, props in self.devices.items()
                if props.get("Connected", Variant("b", False)).value]

    async def require_peer(self, device):
        """Check connection ownership, not pairing or authorization."""
        await self._refresh_devices()
        if self.connected() != [device]:
            raise DBusError("org.bluez.Error.NotAuthorized",
                            "Exactly one connected BLE client is required.")
        if self.peer and self.peer != device:
            raise DBusError("org.bluez.Error.NotAuthorized", "Another BLE client owns this session")

    async def subscribe(self):
        await self._refresh_devices()
        connected = self.connected()
        if len(connected) != 1:
            raise DBusError("org.bluez.Error.NotAuthorized", "Only one connected BLE client is supported")
        await self.require_peer(connected[0])
        self.peer = connected[0]
        self.notifying = True
        self.tx.emit_properties_changed({"Notifying": True})

    def receive(self, value, device, mtu=None):
        if not self.notifying or self.peer != device:
            raise ValueError("Subscribe to TX notifications before writing ble-hello")
        message = self.reassembler.feed(value)
        if message is None:
            return
        parsed = json.loads(message)
        if self.session is None:
            if parsed.get("type") != "ble-hello":
                raise ValueError("First BLE message must be ble-hello after subscribing to TX")
            size = self.negotiate(mtu) if mtu else self.frame_size
            self.session = BLESession(device, self.notify, size, self._session_closed)
            self.spawn(self._serve(self.session))
        elif parsed.get("type") != "ble-hello":
            self.session.receive(message)

    def negotiate(self, mtu):
        self.frame_size = max(20, min(512, int(mtu.value) - 3)) if mtu else 20
        if self.session:
            self.session.frame_size = self.frame_size
        return self.frame_size

    async def _serve(self, session):
        try:
            await self.on_status(mode="connected", error=None,
                                 message="Bluetooth client connected. " + OPEN_ACCESS_MESSAGE)
            await self.handle_client(session)
        finally:
            session.close()
            await session.wait_closed()

    async def notify(self, frame):
        if not self.notifying or not self.peer or self.connected() != [self.peer]:
            raise ConnectionError("BLE client disconnected or another client connected")
        self.tx.value = frame
        self.tx.emit_properties_changed({"Value": frame})

    def _session_closed(self, reason):
        self.disconnect(reason)

    def disconnect(self, reason):
        session = self.session
        peer = self.peer
        self.session = None
        self.peer = None
        self.notifying = False
        self.reassembler.reset()
        self.frame_size = 20
        self.tx.emit_properties_changed({"Notifying": False})
        if session:
            session.close(reason)
        if not self.stopping:
            if peer and self.bus:
                self.spawn(self._disconnect_peer(peer))
            self.spawn(self.on_status(mode="advertising", error=None, message=OPEN_ACCESS_MESSAGE))

    async def _disconnect_peer(self, peer):
        try:
            async def disconnect():
                device = await self.proxy(peer, "org.bluez.Device1")
                await device.call_disconnect()
            await asyncio.wait_for(disconnect(), 3)
        except Exception as error:
            LOG.warning("Could not disconnect BLE device %s: %s", peer, error)

    def _signal(self, message):
        if message.message_type != MessageType.SIGNAL:
            return
        if message.member == "PropertiesChanged" and message.interface == "org.freedesktop.DBus.Properties":
            interface, changed, invalidated = message.body
            if interface == "org.bluez.Device1" and message.path.startswith(self.adapter + "/"):
                self.devices.setdefault(message.path, {}).update(changed)
                if invalidated:
                    self.spawn(self._refresh_devices())
                if self.peer and self.connected() != [self.peer]:
                    self.disconnect("BLE peer disconnected or multiple peers connected")
            elif interface == "org.bluez.Adapter1" and message.path == self.adapter:
                if "Powered" in changed and not changed["Powered"].value:
                    self.failure = "Bluetooth adapter powered off"
                    self.finished.set()
        elif message.member == "InterfacesAdded":
            path, interfaces = message.body
            if path.startswith(self.adapter + "/") and "org.bluez.Device1" in interfaces:
                self.devices[path] = interfaces["org.bluez.Device1"]
                if self.peer and self.connected() != [self.peer]:
                    self.disconnect("Multiple BLE peers connected")
        elif message.member == "InterfacesRemoved":
            path, interfaces = message.body
            self.devices.pop(path, None)
            if path == self.peer:
                self.disconnect("BLE device removed")
            if path == self.adapter:
                self.failure = "Bluetooth adapter removed"
                self.finished.set()

    async def _expiry(self):
        while True:
            await asyncio.sleep(1)
            if self.reassembler.expire():
                LOG.warning("BLE incomplete message timed out")
                if self.session:
                    await self.session.send(json.dumps({
                        "type": "ble-error", "error": "Incomplete BLE message timed out; resend from START",
                    }))

    async def _bus_disconnect(self):
        await self.bus.wait_for_disconnect()
        self.finished.set()

    async def wait(self):
        await self.finished.wait()
        if self.failure:
            raise RuntimeError(self.failure)

    async def stop(self):
        self.stopping = True
        session = self.session
        peer = self.peer
        self.disconnect("Bluetooth stopped")
        if peer and self.bus:
            await self._disconnect_peer(peer)
        if session:
            await session.wait_closed()
        for task in list(self.tasks):
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        for registered, manager, method_name, path in [
            (self.registered_advertisement, getattr(self, "ad_manager", None),
             "call_unregister_advertisement", ADVERTISEMENT),
            (self.registered_app, getattr(self, "gatt_manager", None),
             "call_unregister_application", ROOT),
        ]:
            if registered:
                try:
                    await asyncio.wait_for(getattr(manager, method_name)(path), 3)
                except Exception:
                    LOG.exception("Failed to unregister BLE resource %s", path)
        if self.bus:
            self.bus.remove_message_handler(self._signal)
            for path in reversed(self.exports):
                self.bus.unexport(path)
            self.bus.disconnect()
            self.bus = None
