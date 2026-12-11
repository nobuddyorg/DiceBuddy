import {
  encodeWhoAreYou,
  faceValue,
  faceValues,
  parseMessage,
  PIXELS_LEGACY_UUIDS,
  PIXELS_UUIDS,
  type DieType,
  type Identity,
} from './pixels';
import type {
  BluetoothDeviceLike,
  GattCharacteristic,
  GattServer,
  SmartDieAdapter,
  SmartDieListener,
  SmartDieVendor,
} from './vendor';

/** How long a die gets to say who it is after "who are you?". */
const IDENTIFY_TIMEOUT_MS = 5_000;

/**
 * Pixels dice: the protocol is published (https://github.com/GameWithPixels/.github/blob/main/doc/CommunicationsProtocol.md)
 * and the vendor's own libraries are MIT-licensed (https://github.com/GameWithPixels/pixels-js), so an independent
 * implementation is allowed. Connect, subscribe to the notify characteristic, ask "who are you?", then every RollState
 * "rolled" is a roll; BatteryLevel arrives by itself.
 */
export const pixelsVendor: SmartDieVendor = {
  id: 'pixels',
  name: 'Pixels',
  filters: [
    { services: [PIXELS_UUIDS.service] },
    { services: [PIXELS_LEGACY_UUIDS.service] },
  ],
  optionalServices: [],
  // The chooser only offered dice that advertise a Pixels service.
  matches: () => true,
  adapter: (device, listener) => new PixelsAdapter(device, listener),
};

class PixelsAdapter implements SmartDieAdapter {
  private dieType: DieType = 'unknown';
  private notify?: GattCharacteristic;
  private leaving = false;
  private identified?: (identity: Identity) => void;

  constructor(
    private readonly device: BluetoothDeviceLike,
    private readonly listener: SmartDieListener,
  ) {
    device.addEventListener('gattserverdisconnected', () => {
      if (!this.leaving) listener.disconnected();
    });
  }

  async connect() {
    this.leaving = false;
    const gatt = this.device.gatt as GattServer;
    const server = await gatt.connect();
    // Current firmware first; dice not yet updated use the older service of the protocol document.
    const uuids = await server
      .getPrimaryService(PIXELS_UUIDS.service)
      .then((service) => ({ service, ids: PIXELS_UUIDS }))
      .catch(async () => ({
        service: await server.getPrimaryService(PIXELS_LEGACY_UUIDS.service),
        ids: PIXELS_LEGACY_UUIDS,
      }));
    const notify = await uuids.service.getCharacteristic(uuids.ids.notify);
    const write = await uuids.service.getCharacteristic(uuids.ids.write);
    this.notify?.removeEventListener(
      'characteristicvaluechanged',
      this.onValue,
    );
    this.notify = notify;
    notify.addEventListener('characteristicvaluechanged', this.onValue);
    await notify.startNotifications();
    const identity = await new Promise<Identity>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('identify timeout')),
        IDENTIFY_TIMEOUT_MS,
      );
      this.identified = (found) => {
        clearTimeout(timer);
        resolve(found);
      };
      const bytes = encodeWhoAreYou();
      (write.writeValueWithResponse
        ? write.writeValueWithResponse(bytes)
        : write.writeValue(bytes)
      ).catch(reject);
    });
    this.dieType = identity.dieType;
    return {
      name: identity.name ?? this.device.name,
      values: faceValues(identity.dieType),
      battery: { level: identity.batteryLevel, charging: identity.charging },
    };
  }

  disconnect() {
    this.leaving = true;
    this.notify?.removeEventListener(
      'characteristicvaluechanged',
      this.onValue,
    );
    this.notify = undefined;
    if (this.device.gatt?.connected) this.device.gatt.disconnect();
  }

  private readonly onValue = (event: Event) => {
    const view = (event.target as GattCharacteristic).value;
    if (!view) return;
    const message = parseMessage(
      new Uint8Array(view.buffer, view.byteOffset, view.byteLength),
    );
    if (message?.type === 'iAmADie') {
      this.identified?.(message);
      this.identified = undefined;
    } else if (message?.type === 'batteryLevel') {
      this.listener.battery({
        level: message.level,
        charging: message.charging,
      });
    } else if (message?.type === 'rollState' && message.state === 'rolled') {
      const value = faceValue(this.dieType, message.faceIndex);
      if (value !== undefined) this.listener.roll(value);
    }
  };
}
