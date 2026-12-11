// The dice board's canvas: balls that are real rolls fall through a peg field into the bins of their totals and stack
// into a histogram, under the exact distribution's outline. React owns the controls; this owns the pixels and the clock.

import {
  boardBin,
  pegPath,
  slotPosition,
  type BoardModel,
} from '@/engine/board';
import { seededSource } from '@/engine/random';

export type BoardSpeed = 'slow' | 'medium' | 'fast';

export interface BoardStats {
  /** Rolls that have landed in a bin. */
  readonly rolls: number;
  /** Landed rolls per bin. */
  readonly counts: readonly number[];
  readonly last?: number;
  /** Rolls still to fall. */
  readonly pending: number;
  /** Nothing is moving any more: the figures are final until the next drop. */
  readonly settled: boolean;
}

/** From this many at once, a drop goes straight into the bars, with a few of its paths flashing through the pegs. */
export const BATCH_FROM = 1000;
/** More balls than this in the air or waiting and the rest are batched too, so a phone keeps up. */
const MAX_ANIMATED = 400;

const SPEED = {
  // Time per peg row (ms, at most), time between drops (ms), and a factor for the fall into the bin.
  slow: { row: 150, spawn: 260, fall: 1.5 },
  medium: { row: 80, spawn: 85, fall: 1 },
  fast: { row: 34, spawn: 24, fall: 0.55 },
} as const satisfies Record<BoardSpeed, unknown>;

/** The board's layout for a width: everything in CSS pixels, derived from the width and the number of rows alone. */
export interface Geometry {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly slot: number;
  readonly rows: number;
  /** y of the top peg row. */
  readonly top: number;
  readonly rowGap: number;
  /** y below the last peg row, where the balls leave the field. */
  readonly exit: number;
  /** y where the bins' walls begin. */
  readonly binTop: number;
  /** The bins' floor. */
  readonly base: number;
  readonly ballR: number;
  readonly pegR: number;
}

/** A height that suits the width: tall enough on a phone for pegs and bars, not taller than a laptop screen wants. */
export function boardHeight(width: number): number {
  return Math.round(Math.min(500, Math.max(340, width * 0.72)));
}

export function boardGeometry(width: number, rows: number): Geometry {
  const height = boardHeight(width);
  const pad = 10;
  const bins = rows + 1;
  const slot = (width - 2 * pad) / bins;
  const base = height - 22;
  const ballR = Math.min(6.5, Math.max(2, slot * 0.26));
  const top = pad + Math.min(40, Math.max(24, slot * 1.4));
  const available = base - top;
  // A triangle of pegs as wide as the board, squeezed flatter when many rows would crowd out the bars.
  const field = rows === 0 ? 0 : Math.min(rows * slot * 0.87, available * 0.46);
  const rowGap = rows === 0 ? 0 : field / rows;
  const pegR = Math.min(2.6, Math.max(1, Math.min(slot, rowGap || slot) * 0.1));
  const exit = top + field;
  const binTop = exit + Math.max(8, ballR * 2);
  return {
    width,
    height,
    left: pad,
    slot,
    rows,
    top,
    rowGap,
    exit,
    binTop,
    base,
    ballR,
    pegR,
  };
}

interface Palette {
  readonly card: string;
  readonly muted: string;
  readonly border: string;
  readonly control: string;
  readonly peg: string;
  readonly accent: string;
  readonly accentHover: string;
  readonly expected: string;
  /** The lighter of the theme's foreground and background: the glint on a ball in either theme. */
  readonly light: string;
  readonly text: string;
  readonly font: string;
}

type Rgb = readonly [number, number, number];

/** A colour's red, green and blue (0–255), from the forms a browser hands back; undefined for any other form. */
export function rgbOf(colour: string): Rgb | undefined {
  const hex = colour.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits =
      hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
    return [0, 2, 4].map((at) =>
      parseInt(digits.slice(at, at + 2), 16),
    ) as unknown as Rgb;
  }
  const rgb = colour.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3]];
  const srgb = colour.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (srgb)
    return [srgb[1], srgb[2], srgb[3]].map((channel) =>
      Math.round(+channel * 255),
    ) as unknown as Rgb;
  return undefined;
}

/** A colour with an alpha, for gradients and glows. A colour in a form not understood stays as it is. */
export function withAlpha(colour: string, alpha: number): string {
  const rgb = rgbOf(colour);
  return rgb ? `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]} / ${alpha})` : colour;
}

function luminance(colour: string): number {
  const rgb = rgbOf(colour);
  return rgb ? 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] : 0;
}

/** The theme tokens, resolved by the browser (so a theme can define them any way CSS allows). */
function readPalette(element: HTMLElement): Palette {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  element.appendChild(probe);
  const read = (token: string) => {
    probe.style.color = `var(--${token})`;
    return getComputedStyle(probe).color;
  };
  const foreground = read('foreground');
  const background = read('background');
  const palette: Palette = {
    card: read('card'),
    muted: read('muted'),
    border: read('border'),
    control: read('control-border'),
    peg: read('muted-foreground'),
    accent: read('accent'),
    accentHover: read('accent-hover'),
    expected: read('chart-expected'),
    light:
      luminance(foreground) > luminance(background) ? foreground : background,
    text: read('muted-foreground'),
    font: getComputedStyle(element).fontFamily || 'sans-serif',
  };
  probe.remove();
  return palette;
}

interface Ball {
  readonly bin: number;
  readonly total: number;
  readonly path: readonly number[];
  readonly rowTime: number;
  readonly fallTime: number;
  age: number;
  /** The last peg row whose peg was lit, so each peg lights once per ball. */
  lit: number;
  readonly trail: { x: number; y: number }[];
}

interface Streak {
  readonly path: readonly number[];
  readonly bin: number;
  age: number;
}

interface Splash {
  readonly bin: number;
  age: number;
}

const STREAK_LIFE = 520;
/** Positions a falling ball's trail keeps, the ball's own included. */
const TRAIL = 4;
const SPLASH_LIFE = 380;

export interface BoardOptions {
  /** One roll of the pool: its total. */
  readonly roll: () => number;
  readonly onStats: (stats: BoardStats) => void;
}

export class BoardEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly host: HTMLElement;
  private options: BoardOptions;
  private model?: BoardModel;
  private labels: readonly string[] = [];
  private emptyText = '';
  private geometry: Geometry = boardGeometry(320, 0);
  private dpr = 1;
  private palette?: Palette;
  private speed: BoardSpeed = 'medium';
  private reducedMotion = false;

  private counts: number[] = [];
  private display: number[] = [];
  private flashes: number[] = [];
  private pegGlow = new Float32Array(0);
  private rolls = 0;
  private last?: number;
  private pending = 0;
  private batch = 0;
  private batchStep = 0;
  /** Time since the last ball left the hopper; infinite while none wait, so the next one goes at once. */
  private spawnClock = Number.POSITIVE_INFINITY;
  private balls: Ball[] = [];
  private streaks: Streak[] = [];
  private splashes: Splash[] = [];
  private unit = 0;

  private staticLayer?: HTMLCanvasElement;
  private ballSprite?: HTMLCanvasElement;
  private stackSprite?: HTMLCanvasElement;

  private frame: number | null = null;
  private lastTime: number | null = null;
  private lastEmit = 0;
  /** Only how the paths look: seeded, so the board looks the same every time; the rolls themselves are not. */
  private readonly cosmetic = seededSource(0x5eed);
  private readonly cleanups: (() => void)[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    host: HTMLElement,
    options: BoardOptions,
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2D canvas');
    this.canvas = canvas;
    this.context = context;
    this.host = host;
    this.options = options;

    const resize = new ResizeObserver((entries) => {
      const width = entries[0]?.contentBoxSize?.[0]?.inlineSize;
      if (width && Math.abs(width - this.geometry.width) > 0.5)
        this.layout(width);
    });
    resize.observe(host);
    this.cleanups.push(() => resize.disconnect());

    // The theme lands on <html data-theme>; its tokens are read again when it changes.
    const theme = new MutationObserver(() => {
      this.palette = undefined;
      this.rebuild();
    });
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    this.cleanups.push(() => theme.disconnect());

    // Hidden: no frames (most browsers stop them anyway); visible again: carry on where it stopped.
    const visibility = () => {
      if (document.hidden) this.stop();
      else this.wake();
    };
    document.addEventListener('visibilitychange', visibility);
    this.cleanups.push(() =>
      document.removeEventListener('visibilitychange', visibility),
    );

    this.layout(host.clientWidth || 320);
    this.watchPixelRatio();
  }

  setOptions(options: BoardOptions) {
    this.options = options;
  }

  /** A new pool: a new board, empty. */
  setModel(model: BoardModel, labels: readonly string[], emptyText: string) {
    const same = this.model === model;
    this.model = model;
    this.labels = labels;
    this.emptyText = emptyText;
    if (!same) {
      this.reset();
      this.geometry = boardGeometry(this.geometry.width, model.rows);
      this.pegGlow = new Float32Array(((model.rows + 1) * model.rows) / 2);
    }
    this.rebuild();
  }

  setSpeed(speed: BoardSpeed) {
    this.speed = speed;
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced) {
      // Whatever is still falling lands at once.
      for (const ball of this.balls) this.land(ball.bin, ball.total, false);
      this.balls = [];
      this.settleInstantly(this.pending + this.batch);
      this.pending = 0;
      this.batch = 0;
      this.streaks = [];
      this.splashes = [];
      this.pegGlow.fill(0);
      this.flashes.fill(0);
      this.display = [...this.counts];
      this.unit = this.targetUnit();
      this.draw();
      this.emit(true);
    }
  }

  /** Drops `count` more rolls. */
  drop(count: number) {
    if (!this.model) return;
    if (this.reducedMotion) {
      this.settleInstantly(count);
      this.display = [...this.counts];
      this.unit = this.targetUnit();
      this.draw();
      this.emit(true);
      return;
    }
    if (count >= BATCH_FROM) this.addBatch(count);
    else {
      const room = Math.max(0, MAX_ANIMATED - this.pending - this.balls.length);
      this.pending += Math.min(count, room);
      if (count > room) this.addBatch(count - room);
    }
    this.emit(false);
    this.wake();
  }

  reset() {
    const bins = this.model?.bins.length ?? 0;
    this.counts = new Array<number>(bins).fill(0);
    this.display = new Array<number>(bins).fill(0);
    this.flashes = new Array<number>(bins).fill(0);
    this.pegGlow.fill(0);
    this.rolls = 0;
    this.last = undefined;
    this.pending = 0;
    this.batch = 0;
    this.balls = [];
    this.streaks = [];
    this.splashes = [];
    this.unit = this.targetUnit();
    this.emit(true);
    this.draw();
  }

  destroy() {
    this.stop();
    for (const cleanup of this.cleanups) cleanup();
  }

  // ——— Layout and the parts drawn once ———

  private watchPixelRatio() {
    let remove: (() => void) | undefined;
    const update = () => {
      remove?.();
      const media = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
      media.addEventListener('change', update);
      remove = () => media.removeEventListener('change', update);
      if (devicePixelRatio !== this.dpr) this.layout(this.geometry.width);
    };
    update();
    this.cleanups.push(() => remove?.());
  }

  private layout(width: number) {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.geometry = boardGeometry(width, this.model?.rows ?? 0);
    const { height } = this.geometry;
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.height = `${height}px`;
    this.rebuild();
  }

  /** Redraws the layers that only change with the size, the theme or the pool. */
  private rebuild() {
    if (!this.palette) this.palette = readPalette(this.host);
    this.staticLayer = this.drawStatic();
    this.ballSprite = this.drawBallSprite(true);
    this.stackSprite = this.drawBallSprite(false);
    this.unit = this.targetUnit();
    this.draw();
  }

  private layer(width: number, height: number) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * this.dpr));
    canvas.height = Math.max(1, Math.round(height * this.dpr));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2D canvas');
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return { canvas, context };
  }

  private x(slots: number) {
    return this.geometry.left + slots * this.geometry.slot;
  }

  private pegY(row: number) {
    return this.geometry.top + row * this.geometry.rowGap;
  }

  private drawStatic(): HTMLCanvasElement {
    const g = this.geometry;
    const p = this.palette as Palette;
    const { canvas, context: c } = this.layer(g.width, g.height);

    // The board: a panel lit from above.
    const panel = c.createLinearGradient(0, 0, 0, g.height);
    panel.addColorStop(0, p.card);
    panel.addColorStop(1, p.muted);
    c.fillStyle = panel;
    c.beginPath();
    c.roundRect(0.5, 0.5, g.width - 1, g.height - 1, 14);
    c.fill();
    c.strokeStyle = p.border;
    c.lineWidth = 1;
    c.stroke();

    // A soft glow of the accent behind the peg field.
    const centre = this.x((g.rows + 1) / 2);
    const glow = c.createRadialGradient(
      centre,
      g.top,
      0,
      centre,
      g.top,
      Math.max(60, g.exit - g.top + 40),
    );
    glow.addColorStop(0, withAlpha(p.accent, 0.1));
    glow.addColorStop(1, withAlpha(p.accent, 0));
    c.fillStyle = glow;
    c.fillRect(0, 0, g.width, g.binTop);

    // The hopper the balls drop out of.
    const mouth = g.top - g.ballR * 2 - g.pegR - 6;
    const spread = Math.max(g.ballR * 5, 18);
    c.beginPath();
    c.moveTo(centre - spread, 6);
    c.lineTo(centre - g.ballR * 1.6, mouth);
    c.lineTo(centre + g.ballR * 1.6, mouth);
    c.lineTo(centre + spread, 6);
    c.fillStyle = withAlpha(p.accent, 0.08);
    c.fill();
    c.strokeStyle = p.control;
    c.lineWidth = 1.5;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.stroke();

    if (g.rows > 0) {
      // Rails along the triangle's sides, out to the walls of the outermost bins.
      c.strokeStyle = withAlpha(p.control, 0.45);
      c.lineWidth = 1;
      c.setLineDash([2, 4]);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(centre + side * (g.slot * 0.6 + g.pegR), g.top - g.rowGap);
        c.lineTo(
          centre + side * (((g.rows + 1) / 2) * g.slot),
          g.exit + g.rowGap * 0.3,
        );
        c.stroke();
      }
      c.setLineDash([]);

      // The pegs.
      c.fillStyle = p.peg;
      c.globalAlpha = 0.75;
      for (let row = 0; row < g.rows; row++) {
        const y = this.pegY(row);
        for (let peg = 0; peg <= row; peg++) {
          c.beginPath();
          c.arc(
            this.x(slotPosition(g.rows, row, peg)),
            y,
            g.pegR,
            0,
            Math.PI * 2,
          );
          c.fill();
        }
      }
      c.globalAlpha = 1;
    }

    // The bins: walls, and a floor.
    const bins = g.rows + 1;
    c.strokeStyle = p.border;
    c.lineWidth = 1;
    for (let wall = 0; wall <= bins; wall++) {
      const x = Math.round(this.x(wall)) + 0.5;
      c.beginPath();
      c.moveTo(x, g.binTop);
      c.lineTo(x, g.base);
      c.stroke();
    }
    c.strokeStyle = p.control;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(g.left, g.base + 0.75);
    c.lineTo(g.width - g.left, g.base + 0.75);
    c.stroke();

    // Every n-th bin's name under the floor, so that they fit.
    c.font = `500 11px ${p.font}`;
    c.fillStyle = p.text;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const longest = Math.max(
      1,
      ...this.labels.map((label) => c.measureText(label).width),
    );
    const every = Math.max(1, Math.ceil((longest + 8) / g.slot));
    // Centred on the middle bin, so the most likely totals are the ones named.
    const middle = Math.floor(this.labels.length / 2);
    this.labels.forEach((label, index) => {
      if ((index - middle) % every === 0)
        c.fillText(label, this.x(index + 0.5), g.height - 7);
    });
    return canvas;
  }

  /** A ball: the accent, a glint of light top left, and (for the falling ones) a faint halo. */
  private drawBallSprite(halo: boolean): HTMLCanvasElement {
    const r = this.geometry.ballR;
    const p = this.palette as Palette;
    const size = r * (halo ? 5 : 2) + 2;
    const { canvas, context: c } = this.layer(size, size);
    const m = size / 2;
    if (halo) {
      const aura = c.createRadialGradient(m, m, r * 0.6, m, m, r * 2.5);
      aura.addColorStop(0, withAlpha(p.accent, 0.35));
      aura.addColorStop(1, withAlpha(p.accent, 0));
      c.fillStyle = aura;
      c.fillRect(0, 0, size, size);
    }
    const body = c.createRadialGradient(
      m - r * 0.35,
      m - r * 0.4,
      r * 0.1,
      m,
      m,
      r,
    );
    body.addColorStop(0, p.light);
    body.addColorStop(0.28, p.accent);
    body.addColorStop(1, p.accentHover);
    c.fillStyle = body;
    c.beginPath();
    c.arc(m, m, r, 0, Math.PI * 2);
    c.fill();
    return canvas;
  }

  // ——— Rolling ———

  private rollOne(): { total: number; bin: number } | undefined {
    const model = this.model;
    if (!model) return undefined;
    const total = this.options.roll();
    const bin = boardBin(model, total);
    return bin < 0 ? undefined : { total, bin };
  }

  private random = () => this.cosmetic.nextUint32() / 2 ** 32;

  private land(bin: number, total: number, effects: boolean) {
    this.counts[bin]++;
    this.rolls++;
    this.last = total;
    if (effects) {
      this.display[bin] = Math.max(
        this.display[bin],
        this.counts[bin] - 0.0001,
      );
      this.flashes[bin] = 1;
      this.splashes.push({ bin, age: 0 });
    }
  }

  private settleInstantly(count: number) {
    for (let index = 0; index < count; index++) {
      const roll = this.rollOne();
      if (roll) this.land(roll.bin, roll.total, false);
    }
  }

  private addBatch(count: number) {
    this.batch += count;
    // About three quarters of a second, whatever the size.
    this.batchStep = Math.max(1, Math.ceil(this.batch / 45));
  }

  private spawn() {
    const roll = this.rollOne();
    if (!roll || !this.model) return;
    const speed = SPEED[this.speed];
    const rows = this.model.rows;
    const g = this.geometry;
    const fallDistance = Math.max(20, g.base - g.exit);
    this.balls.push({
      bin: roll.bin,
      total: roll.total,
      path: pegPath(roll.bin, rows, this.random),
      rowTime: Math.min(speed.row, (speed.row * 12) / Math.max(rows, 1)),
      fallTime: speed.fall * 340 * Math.sqrt(fallDistance / 200),
      age: 0,
      lit: -1,
      trail: [],
    });
  }

  // ——— The clock ———

  private wake() {
    if (this.frame !== null || document.hidden) return;
    this.lastTime = null;
    this.frame = requestAnimationFrame(this.tick);
  }

  private stop() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private tick = (time: number) => {
    this.frame = null;
    // Progress follows the clock, not the frame count, so a 120 Hz screen does not run twice as fast; a long gap
    // (a dropped frame, a tab switched back to) counts as one ordinary frame.
    const dt = this.lastTime === null ? 16 : Math.min(50, time - this.lastTime);
    this.lastTime = time;
    this.update(dt);
    this.draw();
    if (this.busy()) {
      if (time - this.lastEmit > 120) {
        this.lastEmit = time;
        this.emit(false);
      }
      this.frame = requestAnimationFrame(this.tick);
    } else this.emit(true);
  };

  private busy() {
    if (this.pending || this.batch || this.balls.length) return true;
    if (this.streaks.length || this.splashes.length) return true;
    if (this.flashes.some((flash) => flash > 0.01)) return true;
    if (this.pegGlow.some((glow) => glow > 0.01)) return true;
    if (Math.abs(this.unit - this.targetUnit()) > 0.002) return true;
    return this.display.some(
      (shown, index) => Math.abs(shown - this.counts[index]) > 0.01,
    );
  }

  private update(dt: number) {
    const g = this.geometry;
    const rows = g.rows;
    // New balls, faster while many are waiting: a drop of 100 rains rather than drips.
    if (this.pending > 0) {
      const interval = Math.max(
        6,
        SPEED[this.speed].spawn / Math.max(1, this.pending / 15),
      );
      this.spawnClock = Number.isFinite(this.spawnClock)
        ? this.spawnClock + dt
        : interval;
      while (this.pending > 0 && this.spawnClock >= interval) {
        this.spawnClock -= interval;
        this.pending--;
        this.spawn();
      }
    } else this.spawnClock = Number.POSITIVE_INFINITY;

    // A batch: straight into the bins, with a few of its paths lit up.
    if (this.batch > 0) {
      const step = Math.min(this.batch, this.batchStep);
      this.batch -= step;
      for (let index = 0; index < step; index++) {
        const roll = this.rollOne();
        if (!roll) continue;
        this.land(roll.bin, roll.total, false);
        if (index < 2) {
          this.streaks.push({
            path: pegPath(roll.bin, rows, this.random),
            bin: roll.bin,
            age: 0,
          });
          this.flashes[roll.bin] = Math.max(this.flashes[roll.bin], 0.6);
        }
      }
    }

    // The balls in the air.
    const landed: Ball[] = [];
    for (const ball of this.balls) {
      ball.age += dt;
      const entry = ball.rowTime * 1.4;
      const pegsDone = entry + rows * ball.rowTime;
      if (ball.age >= entry && ball.age < pegsDone) {
        const row = Math.floor((ball.age - entry) / ball.rowTime);
        if (row > ball.lit) {
          ball.lit = row;
          this.pegGlow[(row * (row + 1)) / 2 + ball.path[row]] = 1;
        }
      }
      if (ball.age >= pegsDone + ball.fallTime) landed.push(ball);
      else {
        ball.trail.push(this.ballPosition(ball));
        if (ball.trail.length > TRAIL) ball.trail.shift();
      }
    }
    if (landed.length) {
      this.balls = this.balls.filter((ball) => !landed.includes(ball));
      for (const ball of landed) this.land(ball.bin, ball.total, true);
    }

    // Everything that fades.
    const fade = (value: number, tau: number) => value * Math.exp(-dt / tau);
    for (let index = 0; index < this.pegGlow.length; index++)
      if (this.pegGlow[index] > 0)
        this.pegGlow[index] = fade(this.pegGlow[index], 160);
    this.flashes = this.flashes.map((flash) => fade(flash, 220));
    for (const streak of this.streaks) streak.age += dt;
    this.streaks = this.streaks.filter((streak) => streak.age < STREAK_LIFE);
    for (const splash of this.splashes) splash.age += dt;
    this.splashes = this.splashes.filter((splash) => splash.age < SPLASH_LIFE);

    // Bars grow towards their counts; the scale eases towards the one that fits.
    const ease = 1 - Math.exp(-dt / 90);
    this.display = this.display.map((shown, index) => {
      const target = this.counts[index];
      const next = shown + (target - shown) * ease;
      return Math.abs(target - next) < 0.01 ? target : next;
    });
    const unit = this.targetUnit();
    this.unit += (unit - this.unit) * (1 - Math.exp(-dt / 160));
    if (Math.abs(unit - this.unit) < 0.002) this.unit = unit;
  }

  /** Pixels per roll: a ball's height while the stacks fit, then whatever fits the tallest bar or expectation. */
  private targetUnit() {
    const g = this.geometry;
    const stack = g.ballR * 2 * 0.92;
    const model = this.model;
    if (!model || this.rolls === 0) return stack;
    let tallest = 0;
    for (let index = 0; index < this.counts.length; index++) {
      tallest = Math.max(
        tallest,
        this.counts[index],
        this.rolls * model.probabilities[index],
      );
    }
    return Math.min(stack, ((g.base - g.binTop) * 0.9) / tallest);
  }

  private ballPosition(ball: Ball): { x: number; y: number } {
    const g = this.geometry;
    const rows = g.rows;
    const contact = g.pegR + g.ballR;
    const entry = ball.rowTime * 1.4;
    const centre = this.x(slotPosition(rows, 0, 0));
    if (ball.age < entry) {
      // Out of the hopper onto the top peg.
      const u = ball.age / entry;
      const from = g.top - g.ballR * 2 - g.pegR - 8;
      return { x: centre, y: from + (g.top - contact - from) * u * u };
    }
    const inPegs = ball.age - entry;
    const row = Math.floor(inPegs / ball.rowTime);
    if (row < rows) {
      // From the top of peg `row` to the next row, with a little hop off the peg.
      const u = (inPegs - row * ball.rowTime) / ball.rowTime;
      const x0 = slotPosition(rows, row, ball.path[row]);
      const x1 = slotPosition(rows, row + 1, ball.path[row + 1]);
      const sideways = 1 - (1 - u) * (1 - u);
      const y0 = this.pegY(row) - contact;
      const y1 = this.pegY(row + 1) - contact;
      const hop = Math.min(g.rowGap * 0.5, g.slot * 0.35) * 4 * u * (1 - u);
      return {
        x: this.x(x0 + (x1 - x0) * sideways),
        y: y0 + (y1 - y0) * u * u - hop,
      };
    }
    // Free fall into the bin, onto its stack.
    const u = Math.min(1, (inPegs - rows * ball.rowTime) / ball.fallTime);
    const from = rows === 0 ? g.top - contact : this.pegY(rows) - contact;
    const to = g.base - this.display[ball.bin] * this.unit - g.ballR;
    return {
      x: this.x(ball.bin + 0.5),
      y: from + (Math.max(from, to) - from) * u * u,
    };
  }

  // ——— Drawing ———

  private draw() {
    const g = this.geometry;
    const p = this.palette;
    const c = this.context;
    if (!p || !this.staticLayer) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, g.width, g.height);
    c.drawImage(this.staticLayer, 0, 0, g.width, g.height);
    const model = this.model;
    if (!model) return;
    const bins = model.bins.length;
    const binHeight = g.base - g.binTop;

    // A bin that just caught a ball lights up.
    this.flashes.forEach((flash, bin) => {
      if (flash < 0.01) return;
      const light = c.createLinearGradient(0, g.binTop, 0, g.base);
      light.addColorStop(0, withAlpha(p.accent, 0));
      light.addColorStop(1, withAlpha(p.accent, 0.22 * flash));
      c.fillStyle = light;
      c.fillRect(this.x(bin) + 1, g.binTop, g.slot - 1, binHeight);
    });

    // The bars: stacked balls while each roll still gets a ball's height, then solid bars.
    const unit = this.unit;
    if (unit >= g.ballR * 1.5 && this.stackSprite) {
      const size = this.stackSprite.width / this.dpr;
      for (let bin = 0; bin < bins; bin++) {
        const stacked = Math.round(this.display[bin]);
        const x = this.x(bin + 0.5) - size / 2;
        for (let ball = 0; ball < stacked; ball++)
          c.drawImage(
            this.stackSprite,
            x,
            g.base - (ball + 0.5) * unit - size / 2,
            size,
            size,
          );
      }
    } else {
      const fill = c.createLinearGradient(0, g.binTop, 0, g.base);
      fill.addColorStop(0, withAlpha(p.accent, 0.95));
      fill.addColorStop(1, withAlpha(p.accent, 0.45));
      const width = Math.max(1, g.slot * 0.78);
      for (let bin = 0; bin < bins; bin++) {
        const height = this.display[bin] * unit;
        if (height <= 0.05) continue;
        const x = this.x(bin + 0.5) - width / 2;
        c.fillStyle = fill;
        c.beginPath();
        c.roundRect(x, g.base - height, width, height, [
          Math.min(3, width / 3),
          Math.min(3, width / 3),
          0,
          0,
        ]);
        c.fill();
        c.fillStyle = p.accentHover;
        c.fillRect(x, g.base - height, width, Math.min(2, height));
      }
    }

    // The exact distribution, as expected counts: the outline the bars close in on.
    if (this.rolls > 0) {
      const points = model.probabilities.map((probability, bin) => ({
        x: this.x(bin + 0.5),
        y: g.base - this.rolls * probability * unit,
      }));
      const trace = () => {
        c.beginPath();
        c.moveTo(points[0].x, points[0].y);
        for (let index = 1; index < points.length - 1; index++) {
          const mx = (points[index].x + points[index + 1].x) / 2;
          const my = (points[index].y + points[index + 1].y) / 2;
          c.quadraticCurveTo(points[index].x, points[index].y, mx, my);
        }
        const end = points[points.length - 1];
        c.lineTo(end.x, end.y);
      };
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.strokeStyle = withAlpha(p.card, 0.85);
      c.lineWidth = 5;
      trace();
      c.stroke();
      c.strokeStyle = p.expected;
      c.lineWidth = 2;
      trace();
      c.stroke();
      c.fillStyle = p.expected;
      if (g.slot >= 9)
        for (const point of points) {
          c.beginPath();
          c.arc(point.x, point.y, 2.2, 0, Math.PI * 2);
          c.fill();
        }
    } else if (this.emptyText) {
      c.font = `500 13px ${p.font}`;
      c.fillStyle = p.text;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(this.emptyText, g.width / 2, g.binTop + binHeight * 0.55);
    }

    // Pegs that were just hit glow.
    if (g.rows > 0) {
      for (let row = 0; row < g.rows; row++) {
        const y = this.pegY(row);
        for (let peg = 0; peg <= row; peg++) {
          const glow = this.pegGlow[(row * (row + 1)) / 2 + peg];
          if (glow < 0.02) continue;
          const x = this.x(slotPosition(g.rows, row, peg));
          c.fillStyle = withAlpha(p.accent, 0.25 * glow);
          c.beginPath();
          c.arc(x, y, g.pegR * 4, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = withAlpha(p.accent, glow);
          c.beginPath();
          c.arc(x, y, g.pegR * (1 + 0.8 * glow), 0, Math.PI * 2);
          c.fill();
        }
      }
    }

    // A batch's paths flash through the pegs.
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const streak of this.streaks) {
      const life = 1 - streak.age / STREAK_LIFE;
      c.strokeStyle = withAlpha(p.accent, 0.4 * life);
      c.lineWidth = Math.max(1, g.ballR * 0.6);
      c.beginPath();
      c.moveTo(this.x(slotPosition(g.rows, 0, 0)), g.top - g.ballR * 3);
      for (let row = 0; row <= g.rows; row++)
        c.lineTo(
          this.x(slotPosition(g.rows, row, streak.path[row])),
          this.pegY(row) - g.pegR,
        );
      c.lineTo(
        this.x(streak.bin + 0.5),
        g.base - this.display[streak.bin] * unit,
      );
      c.stroke();
    }

    // The balls in the air, each with a short trail.
    const sprite = this.ballSprite;
    if (sprite) {
      const size = sprite.width / this.dpr;
      // Fainter and thinner towards the tail, like a streak of motion.
      const trailStyles = Array.from({ length: TRAIL - 1 }, (_, index) => ({
        colour: withAlpha(p.accent, (0.3 * (index + 1)) / (TRAIL - 1)),
        width: g.ballR * (0.5 + (0.9 * (index + 1)) / (TRAIL - 1)),
      }));
      for (const ball of this.balls) {
        const trail = ball.trail;
        const offset = TRAIL - trail.length;
        for (let index = 1; index < trail.length; index++) {
          const style = trailStyles[offset + index - 1];
          c.strokeStyle = style.colour;
          c.lineWidth = style.width;
          c.beginPath();
          c.moveTo(trail[index - 1].x, trail[index - 1].y);
          c.lineTo(trail[index].x, trail[index].y);
          c.stroke();
        }
        const at = trail[trail.length - 1] ?? this.ballPosition(ball);
        c.drawImage(sprite, at.x - size / 2, at.y - size / 2, size, size);
      }
    }

    // Ripples where balls land.
    for (const splash of this.splashes) {
      const u = splash.age / SPLASH_LIFE;
      c.strokeStyle = withAlpha(p.accent, 0.6 * (1 - u));
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(
        this.x(splash.bin + 0.5),
        g.base - this.display[splash.bin] * unit,
        Math.min(g.slot * 0.45, g.ballR * 3.5) * (0.4 + u),
        g.ballR * (0.6 + 1.2 * u),
        0,
        0,
        Math.PI * 2,
      );
      c.stroke();
    }
  }

  private emit(settled: boolean) {
    this.options.onStats({
      rolls: this.rolls,
      counts: [...this.counts],
      last: this.last,
      pending: this.pending + this.batch + this.balls.length,
      settled: settled && !this.pending && !this.batch && !this.balls.length,
    });
  }
}
