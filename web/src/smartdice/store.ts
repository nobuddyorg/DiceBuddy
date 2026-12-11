import { pixelsVendor } from './pixelsAdapter';
import type {
  Battery,
  BluetoothDeviceLike,
  BluetoothLike,
  SmartDieAdapter,
  SmartDieVendor,
} from './vendor';

/**
 * The makers whose dice can be connected. GoDice (Particula) is not among them: its API licence allows only personal,
 * non-commercial, non-public applications and forbids redistributing them (LICENSE.md of
 * https://github.com/ParticulaCode/GoDiceJavaScriptAPI), which a public app cannot honour.
 */
export const VENDORS: readonly SmartDieVendor[] = [pixelsVendor];

export type SmartDieStatus =
  'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface SmartDieState {
  /** The browser's id of the device: stable for this site, so a link to a named die can be kept. */
  readonly id: string;
  readonly name: string;
  readonly vendor: string;
  /** The values it shows; none for a type the app cannot count (a Fudge die, an unknown one). */
  readonly values?: readonly number[];
  readonly battery?: Battery;
  readonly status: SmartDieStatus;
}

export type ConnectOutcome = 'connected' | 'cancelled' | 'failed';

/** Waits before each try to get a lost die back; after the last one the die waits for a tap on Reconnect. */
const RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000];

interface Entry {
  state: SmartDieState;
  readonly adapter: SmartDieAdapter;
}

/**
 * The connected smart dice, kept outside React so they stay connected while one moves between pages. A component
 * subscribes to the list (useSyncExternalStore) and to the rolls.
 */
export class SmartDiceStore {
  private entries: Entry[] = [];
  private list: readonly SmartDieState[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly rollListeners = new Set<
    (die: SmartDieState, value: number) => void
  >();

  constructor(
    private readonly vendors: readonly SmartDieVendor[] = VENDORS,
    private readonly wait = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly snapshot = (): readonly SmartDieState[] => this.list;

  onRoll(listener: (die: SmartDieState, value: number) => void): () => void {
    this.rollListeners.add(listener);
    return () => void this.rollListeners.delete(listener);
  }

  /** Opens the browser's chooser (it must follow a tap) and connects the die picked there. */
  async connect(bluetooth: BluetoothLike): Promise<ConnectOutcome> {
    let device: BluetoothDeviceLike;
    try {
      device = await bluetooth.requestDevice({
        filters: this.vendors.flatMap((vendor) => vendor.filters),
        optionalServices: this.vendors.flatMap(
          (vendor) => vendor.optionalServices,
        ),
      });
    } catch (error) {
      // Chrome rejects with NotFoundError when the chooser is closed without a pick.
      return (error as { name?: string }).name === 'NotFoundError'
        ? 'cancelled'
        : 'failed';
    }
    const known = this.entries.find((entry) => entry.state.id === device.id);
    if (known) return this.reconnect(device.id);
    const vendor =
      this.vendors.find((candidate) => candidate.matches(device)) ??
      this.vendors[0];
    const id = device.id;
    const adapter = vendor.adapter(device, {
      roll: (value) => {
        const die = this.find(id);
        if (die) this.rollListeners.forEach((listener) => listener(die, value));
      },
      battery: (battery) => this.update(id, { battery }),
      disconnected: () => void this.recover(id),
    });
    this.entries = [
      ...this.entries,
      {
        adapter,
        state: {
          id,
          name: device.name ?? vendor.name,
          vendor: vendor.name,
          status: 'connecting',
        },
      },
    ];
    this.publish();
    return this.open(id);
  }

  /** Connects a known die again, after the link was lost. */
  async reconnect(id: string): Promise<ConnectOutcome> {
    if (!this.find(id)) return 'failed';
    this.update(id, { status: 'connecting' });
    return this.open(id);
  }

  /** Disconnects a die and forgets it. */
  disconnect(id: string): void {
    this.entries.find((entry) => entry.state.id === id)?.adapter.disconnect();
    this.entries = this.entries.filter((entry) => entry.state.id !== id);
    this.publish();
  }

  disconnectAll(): void {
    for (const entry of this.entries) entry.adapter.disconnect();
    this.entries = [];
    this.publish();
  }

  private async open(id: string): Promise<ConnectOutcome> {
    const entry = this.entries.find((candidate) => candidate.state.id === id);
    if (!entry) return 'failed';
    try {
      const info = await entry.adapter.connect();
      this.update(id, {
        status: 'connected',
        ...(info.name ? { name: info.name } : {}),
        ...(info.values ? { values: info.values } : {}),
        ...(info.battery ? { battery: info.battery } : {}),
      });
      return 'connected';
    } catch {
      entry.adapter.disconnect();
      this.update(id, { status: 'disconnected' });
      return 'failed';
    }
  }

  /** A die that dropped out (out of range, asleep) is tried again a few times before it waits for Reconnect. */
  private async recover(id: string): Promise<void> {
    this.update(id, { status: 'reconnecting' });
    for (const delay of RECONNECT_DELAYS_MS) {
      await this.wait(delay);
      // Disconnected on purpose meanwhile, or back already.
      if (this.find(id)?.status !== 'reconnecting') return;
      const entry = this.entries.find((candidate) => candidate.state.id === id);
      try {
        await entry?.adapter.connect();
        this.update(id, { status: 'connected' });
        return;
      } catch {
        // The next try, or the last one gave up.
      }
    }
    this.update(id, { status: 'disconnected' });
  }

  private find(id: string): SmartDieState | undefined {
    return this.entries.find((entry) => entry.state.id === id)?.state;
  }

  private update(id: string, change: Partial<SmartDieState>): void {
    this.entries = this.entries.map((entry) =>
      entry.state.id === id
        ? { ...entry, state: { ...entry.state, ...change } }
        : entry,
    );
    this.publish();
  }

  private publish(): void {
    this.list = this.entries.map((entry) => entry.state);
    this.listeners.forEach((listener) => listener());
  }
}

/** The dice of this visit. */
export const smartDice = new SmartDiceStore();
