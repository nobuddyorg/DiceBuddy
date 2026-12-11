/**
 * The small part of Web Bluetooth (https://webbluetoothcg.github.io/web-bluetooth/, MDN "Web Bluetooth API") smart
 * dice need, typed here: TypeScript's DOM library does not include it yet.
 */
export interface BluetoothScanFilter {
  readonly services?: readonly string[];
  readonly namePrefix?: string;
}

export interface GattCharacteristic extends EventTarget {
  readonly value?: DataView;
  startNotifications(): Promise<GattCharacteristic>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValue(value: BufferSource): Promise<void>;
}

export interface GattService {
  getCharacteristic(uuid: string): Promise<GattCharacteristic>;
}

export interface GattServer {
  readonly connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<GattService>;
}

export interface BluetoothDeviceLike extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: GattServer;
}

export interface BluetoothLike {
  requestDevice(options: {
    filters: readonly BluetoothScanFilter[];
    optionalServices?: readonly string[];
  }): Promise<BluetoothDeviceLike>;
  getAvailability?(): Promise<boolean>;
}

/** What a die tells once connected: the values it shows (none for a type this app cannot count) and its battery. */
export interface SmartDieInfo {
  readonly name?: string;
  readonly values?: readonly number[];
  readonly battery?: Battery;
}

export interface Battery {
  /** 0–100. */
  readonly level: number;
  readonly charging: boolean;
}

/** What a connected die reports: a finished roll with the value on top, a new battery reading, a lost connection. */
export interface SmartDieListener {
  roll(value: number): void;
  battery(battery: Battery): void;
  disconnected(): void;
}

/** One die, connected through its vendor's protocol. `connect` also reconnects after the link was lost. */
export interface SmartDieAdapter {
  connect(): Promise<SmartDieInfo>;
  disconnect(): void;
}

/**
 * A maker of smart dice whose protocol is published under terms that allow an independent implementation: what the
 * browser's chooser is asked to show, and how one of its dice is talked to.
 */
export interface SmartDieVendor {
  readonly id: string;
  readonly name: string;
  readonly filters: readonly BluetoothScanFilter[];
  readonly optionalServices: readonly string[];
  /** Whether a device the chooser returned is one of this maker's (the chooser shows every vendor's dice at once). */
  matches(device: BluetoothDeviceLike): boolean;
  adapter(
    device: BluetoothDeviceLike,
    listener: SmartDieListener,
  ): SmartDieAdapter;
}
