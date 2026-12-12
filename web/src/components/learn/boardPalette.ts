// The dice board's colours: the theme's tokens as the browser resolves them, and a colour with an alpha for the glows.

export interface Palette {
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
    const channel = (at: number) => parseInt(digits.slice(at, at + 2), 16);
    return [channel(0), channel(2), channel(4)];
  }
  const rgb = colour.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3]];
  const srgb = colour.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (srgb) {
    const channel = (fraction: string) => Math.round(+fraction * 255);
    return [channel(srgb[1]), channel(srgb[2]), channel(srgb[3])];
  }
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
export function readPalette(element: HTMLElement): Palette {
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
