/**
 * A Pixels d20 that is not there: navigator.bluetooth is replaced by a chooser that picks it at once and a GATT server
 * that speaks the Pixels protocol – it answers "who are you?" with its identity (current firmware, in chunks) and
 * sends a RollState when the test rolls it. `window.smartDie` plays the die: roll(faceIndex), drop().
 */
export function fakePixelsDie() {
  const SERVICE = 'a6b90001-7a5a-43f2-a962-350c8edc9b5b';
  const NOTIFY = 'a6b90002-7a5a-43f2-a962-350c8edc9b5b';
  const WRITE = 'a6b90003-7a5a-43f2-a962-350c8edc9b5b';
  const name = [...new TextEncoder().encode('Crit'), 0];
  // IAmADie: id 2, then the chunks – version, die info (type d20, 20 LEDs), design, name, settings, status.
  const identity = [
    2,
    ...[15, 1, 2, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1],
    ...[9, 0xef, 0xbe, 0xad, 0xde, 1, 7, 20, 2],
    1,
    1 + name.length,
    ...name,
    ...[13, ...new Array<number>(12).fill(0)],
    // Status: battery 87 %, not charging, on a face, face index 0.
    ...[5, 87, 0, 5, 0],
  ];

  const notify = new EventTarget() as EventTarget & {
    value?: DataView;
    startNotifications(): Promise<unknown>;
  };
  const send = (bytes: number[]) => {
    notify.value = new DataView(Uint8Array.from(bytes).buffer);
    notify.dispatchEvent(new Event('characteristicvaluechanged'));
  };
  notify.startNotifications = async () => notify;
  const write = {
    async writeValueWithResponse(value: Uint8Array) {
      if (value[0] === 1) setTimeout(() => send(identity), 20);
    },
  };
  const service = {
    async getCharacteristic(uuid: string) {
      if (uuid === NOTIFY) return notify;
      if (uuid === WRITE) return write;
      throw new DOMException('No characteristic', 'NotFoundError');
    },
  };
  const device = new EventTarget() as EventTarget & {
    id: string;
    name: string;
    gatt: unknown;
  };
  const gatt = {
    connected: false,
    async connect() {
      gatt.connected = true;
      return gatt;
    },
    disconnect() {
      gatt.connected = false;
    },
    async getPrimaryService(uuid: string) {
      if (uuid === SERVICE) return service;
      throw new DOMException('No service', 'NotFoundError');
    },
  };
  Object.assign(device, { id: 'fake-pixel-1', name: 'Pixel', gatt });

  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      async getAvailability() {
        return true;
      },
      async requestDevice() {
        return device;
      },
    },
  });
  Object.assign(window, {
    smartDie: {
      roll(faceIndex: number) {
        send([3, 3, faceIndex]);
        send([3, 1, faceIndex]);
      },
      drop() {
        gatt.connected = false;
        device.dispatchEvent(new Event('gattserverdisconnected'));
      },
    },
  });
}

declare global {
  interface Window {
    smartDie: { roll(faceIndex: number): void; drop(): void };
  }
}
