'use client';

import { useSyncExternalStore, type CSSProperties } from 'react';

import { objectUrl } from '@/lib/objectUrl';
import { useReducedMotion } from '@/lib/useMotion';
import { useTheme } from '@/appearance/useTheme';
import { theme, type ThemeDefinition } from '@/appearance/themes';
import {
  listCustomSkins,
  subscribeCustomSkins,
  worldSkin,
  type SkinMotion,
} from '@/appearance/worldSkins';
import { useAppState } from '@/state/AppState';

/**
 * The background components a theme can draw behind the page (appearance/themes.ts `layer`). Only the active theme's is
 * mounted; a heavier one can be swapped for a lazily loaded component here without touching anything else.
 */
const LAYERS: Record<
  NonNullable<ThemeDefinition['layer']>,
  (props: LayerProps) => React.ReactNode
> = {
  aurora: AuroraLayer,
};

/**
 * `extreme`: the skin is turned all the way up and motion is welcome, so its layer brings more: more sparks, embers and
 * motes, falling leaves, two more tentacles and an eye that opens, a tumbleweed. With motion reduced it brings nothing.
 */
interface LayerProps {
  readonly extreme: boolean;
}

/**
 * The motion of a world skin (appearance/worldSkins.ts `motion`): sparks over a forge, moonlit motes, rising embers,
 * tentacles from the deep, dust in a sunbeam. Styled in themes/world.css; all of it holds still under reduced motion.
 */
const SKIN_LAYERS: Record<SkinMotion, (props: LayerProps) => React.ReactNode> =
  {
    forge: ForgeLayer,
    moon: MoonLayer,
    embers: EmberLayer,
    abyss: AbyssLayer,
    dust: DustLayer,
    tide: TideLayer,
    heat: HeatLayer,
    rain: RainLayer,
    stars: StarsLayer,
  };

/**
 * The layer behind the content, for what the page background cannot draw: the grain when it is on, and the theme's
 * own background component if it has one, or the world skin's motion while a skin is on (the skin replaces the
 * theme's look). The light and pattern (--ambient, --pattern) are painted on the page background itself
 * (globals.css). This layer is fixed and composited, which costs every frame something, so it is mounted only when
 * there is something to show. While the tab is hidden, anything moving in it is paused outright rather than left to
 * the browser's throttling.
 */
export function Ambient() {
  const hidden = usePageHidden();
  const { palette, grain, skin, extreme } = useTheme();
  const reduced = useReducedMotion();
  // A skin made on the device is known once the app has loaded it: render again then.
  useSyncExternalStore(subscribeCustomSkins, listCustomSkins, listCustomSkins);
  const { customSkins } = useAppState();
  const world = worldSkin(skin);
  const own = customSkins.find((record) => record.id === world?.id);
  const layer = world ? undefined : theme(palette).layer;
  const Layer = world?.motion
    ? SKIN_LAYERS[world.motion]
    : layer && LAYERS[layer];
  if (!Layer && !grain && !own?.image) return null;
  return (
    <div
      className="ambient print:hidden"
      aria-hidden="true"
      data-paused={hidden || undefined}
    >
      {own?.image && <SkinImage image={own.image} scrim={own.scrim} />}
      {Layer && <Layer extreme={!!world && extreme && !reduced} />}
    </div>
  );
}

/**
 * A skin's own background image, behind everything, under a scrim of the page colour thick enough for the text over
 * it (appearance/skinColours.ts minScrim). Kept on the device: an object URL of the Blob from IndexedDB.
 */
function SkinImage({ image, scrim }: { image: Blob; scrim: number }) {
  return (
    <div
      className="ambient-layer skin-image"
      data-testid="skin-image"
      style={
        {
          '--skin-image': `url("${objectUrl(image)}")`,
          '--skin-scrim': scrim,
        } as CSSProperties
      }
    />
  );
}

/** Aurora's mesh: three soft discs of light that drift (themes/aurora.css). */
function AuroraLayer() {
  return (
    <div className="ambient-layer">
      <div className="aurora aurora-1" />
      <div className="aurora aurora-2" />
      <div className="aurora aurora-3" />
    </div>
  );
}

/** A particle's place and pace, as custom properties world.css animates with: across (%), duration, delay, drift. */
type Particle = readonly [
  x: number,
  seconds: number,
  delay: number,
  drift: number,
];

function particleStyle([x, seconds, delay, drift]: Particle): CSSProperties {
  return {
    '--x': `${x}%`,
    '--s': `${seconds}s`,
    '--t': `${-delay}s`,
    '--drift': `${drift}px`,
  } as CSSProperties;
}

// Fixed, not random: the same on every render, and spread so no two rise together.
const SPARKS: readonly Particle[] = [
  [8, 6.1, 0.4, 18],
  [17, 7.3, 3.1, -12],
  [26, 5.4, 1.7, 22],
  [38, 8.2, 5.2, -20],
  [47, 6.6, 2.4, 10],
  [55, 7.9, 0.9, -16],
  [63, 5.8, 4.3, 24],
  [72, 6.9, 2.9, -8],
  [81, 7.6, 1.2, 14],
  [91, 6.3, 3.8, -22],
];

const EMBERS: readonly Particle[] = [
  ...SPARKS,
  [4, 9.1, 6.2, 30],
  [21, 8.4, 7.4, -26],
  [33, 9.6, 2.2, 34],
  [59, 8.8, 6.9, -30],
  [77, 9.3, 4.9, 28],
  [95, 8.1, 5.6, -34],
];

// Turned all the way up: as many again, in the gaps between the others.
const MORE_SPARKS: readonly Particle[] = [
  [12, 5.6, 2.1, -18],
  [30, 6.8, 4.6, 16],
  [43, 7.1, 0.3, -24],
  [51, 5.9, 3.5, 20],
  [67, 7.4, 1.4, -14],
  [76, 6.2, 5.8, 26],
  [86, 5.3, 2.6, -20],
  [98, 7.7, 4.1, 12],
];

// Leaves falling through the moonlight: slow, each on its own drift.
const LEAVES: readonly Particle[] = [
  [6, 21, 3, 60],
  [28, 25, 14, -50],
  [46, 19, 8, 70],
  [70, 27, 18, -64],
  [90, 23, 5, -40],
];

const MOTES: readonly Particle[] = [
  [12, 19, 2, 40],
  [24, 23, 11, -36],
  [37, 17, 6, 30],
  [52, 26, 15, -42],
  [66, 21, 3, 38],
  [79, 18, 9, -30],
  [88, 24, 13, 34],
];

/** Dwarf: the forge's glow breathing at the foot of the page, and sparks flying up from it. */
function ForgeLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-forge">
      <div className="forge-glow" />
      {(extreme ? [...SPARKS, ...MORE_SPARKS] : SPARKS).map((spark) => (
        <span key={spark[0]} className="spark" style={particleStyle(spark)} />
      ))}
    </div>
  );
}

/** Dragon: embers drifting up on the heat, more of them and slower than a forge's sparks. */
function EmberLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-embers">
      <div className="forge-glow" />
      {(extreme ? [...EMBERS, ...MORE_SPARKS] : EMBERS).map((ember) => (
        <span key={ember[0]} className="spark" style={particleStyle(ember)} />
      ))}
    </div>
  );
}

/** Elven: the moon's halo, slowly brightening and dimming, and motes of light drifting like fireflies. */
function MoonLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-moon">
      <div className="moon-halo" />
      {MOTES.map((mote) => (
        <span key={mote[0]} className="mote" style={particleStyle(mote)} />
      ))}
      {extreme &&
        LEAVES.map((leaf) => (
          <span key={leaf[0]} className="leaf" style={particleStyle(leaf)} />
        ))}
    </div>
  );
}

/** Western: a slanting beam of afternoon light with dust turning in it. */
function DustLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-dust">
      <div className="dust-beam" />
      {MOTES.map((mote) => (
        <span key={mote[0]} className="mote" style={particleStyle(mote)} />
      ))}
      {extreme && (
        <div className="tumbleweed">
          <svg viewBox="0 0 40 40">
            <path d="M20 3a17 17 0 1 0 .1 0M8 12c8 4 18 2 26 8M6 24c10-4 20 2 28-2M14 5c2 10-2 20 4 32M26 6c-4 10 2 20-4 31M5 17c9 1 15 9 30 5" />
          </svg>
        </div>
      )}
    </div>
  );
}

// Sand blowing across the page, low and fast: here `x` is the height of a grain's path (% from the top), `drift` how
// far it rises or falls on the way.
const GRAINS: readonly Particle[] = [
  [58, 9.4, 1.2, -14],
  [64, 11.8, 6.3, 10],
  [71, 8.6, 3.7, -8],
  [77, 12.4, 9.1, 16],
  [83, 10.2, 0.4, -12],
  [88, 9.8, 7.6, 6],
  [93, 11.1, 4.8, -10],
];

// Turned all the way up: a gust's worth more, higher up the page too.
const MORE_GRAINS: readonly Particle[] = [
  [42, 7.9, 2.6, 18],
  [50, 8.8, 5.4, -16],
  [61, 7.3, 8.2, 12],
  [68, 9.1, 1.9, -20],
  [74, 7.7, 6.9, 14],
  [86, 8.3, 3.3, -6],
];

/** Desert: the sun's glare breathing high on the page, the air wavering with heat over the sand, grains blown across. */
function HeatLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-heat">
      <div className="sun-glare" />
      <div className="heat-haze" />
      {(extreme ? [...GRAINS, ...MORE_GRAINS] : GRAINS).map((grain) => (
        <span key={grain[0]} className="grain" style={particleStyle(grain)} />
      ))}
      {extreme && <div className="sand-gust" />}
    </div>
  );
}

/** One tentacle, its base at the bottom of the box: a tapering curl with a row of suckers. */
function Tentacle() {
  return (
    <svg viewBox="0 0 120 400" preserveAspectRatio="xMidYMax meet">
      <path
        className="tentacle-body"
        d="M40 400C36 300 70 250 52 170 40 115 50 60 82 48c18-6 26 14 12 24-8 6-16-2-10-8-8 6-22 28-18 76 4 60 26 120 14 260z"
      />
      <g className="tentacle-suckers">
        <circle cx="72" cy="350" r="5" />
        <circle cx="69" cy="300" r="4.6" />
        <circle cx="68" cy="252" r="4.2" />
        <circle cx="64" cy="208" r="3.8" />
        <circle cx="61" cy="168" r="3.3" />
        <circle cx="62" cy="128" r="2.8" />
        <circle cx="70" cy="92" r="2.2" />
      </g>
    </svg>
  );
}

/**
 * Cosmic horror: tentacles reaching up from below the page, each swaying to its own uneven rhythm so they never fall
 * into step, over a glow from the deep that swells and ebbs.
 */
function AbyssLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-abyss">
      <div className="abyss-glow" />
      <div className="tentacle tentacle-a">
        <Tentacle />
      </div>
      <div className="tentacle tentacle-b">
        <Tentacle />
      </div>
      <div className="tentacle tentacle-c">
        <Tentacle />
      </div>
      {extreme && (
        <>
          <div className="tentacle tentacle-d">
            <Tentacle />
          </div>
          <div className="tentacle tentacle-e">
            <Tentacle />
          </div>
          <div className="abyss-eye">
            <svg viewBox="0 0 120 60">
              <path
                className="abyss-eye-lid"
                d="M4 30C30 2 90 2 116 30 90 58 30 58 4 30z"
              />
              <ellipse
                className="abyss-eye-pupil"
                cx="60"
                cy="30"
                rx="7"
                ry="20"
              />
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

// Bubbles rising from the deep: small and quick, or large and slow, each wobbling its own way.
const BUBBLES: readonly Particle[] = [
  [7, 14, 2, 14],
  [19, 11, 8, -10],
  [31, 16, 5, 12],
  [44, 12, 11, -14],
  [58, 15, 1, 10],
  [69, 10, 6, -12],
  [82, 13, 9, 16],
  [93, 17, 4, -10],
];

// Turned all the way up: as many again, in the gaps between the others.
const MORE_BUBBLES: readonly Particle[] = [
  [13, 12, 6, -12],
  [25, 15, 1, 10],
  [38, 10, 9, -16],
  [51, 13, 4, 14],
  [63, 16, 10, -10],
  [76, 11, 3, 12],
  [88, 14, 7, -14],
  [97, 12, 12, 10],
];

/** One small fish, nose to the right. */
function Fish({ x, y }: { x: number; y: number }) {
  return (
    <path
      transform={`translate(${x} ${y})`}
      d="M0 0c6-6 16-6 22 0-6 6-16 6-22 0zM0 0l-7-5v10z"
    />
  );
}

/**
 * Ocean: light falling through the water from above in slow, swaying shafts, and bubbles rising through it. Turned all
 * the way up, more bubbles, and now and then a small school of fish crossing the page.
 */
function TideLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-tide">
      <div className="tide-ray tide-ray-a" />
      <div className="tide-ray tide-ray-b" />
      <div className="tide-ray tide-ray-c" />
      {(extreme ? [...BUBBLES, ...MORE_BUBBLES] : BUBBLES).map((bubble) => (
        <span
          key={bubble[0]}
          className="bubble"
          style={particleStyle(bubble)}
        />
      ))}
      {extreme && (
        <div className="fish-school">
          <svg viewBox="0 0 120 60">
            <Fish x={12} y={20} />
            <Fish x={44} y={12} />
            <Fish x={40} y={36} />
            <Fish x={76} y={24} />
            <Fish x={92} y={44} />
          </svg>
        </div>
      )}
    </div>
  );
}

// Rain falling through the neon: quick, thin and slanting a little, each drop on its own pace.
const RAIN: readonly Particle[] = [
  [3, 1.9, 0.3, -40],
  [11, 2.3, 1.4, -46],
  [19, 1.7, 0.8, -36],
  [27, 2.1, 1.9, -44],
  [36, 1.8, 0.5, -38],
  [44, 2.4, 1.1, -48],
  [53, 2, 1.7, -42],
  [61, 1.6, 0.2, -34],
  [70, 2.2, 1.3, -46],
  [78, 1.9, 0.9, -40],
  [87, 2.3, 1.6, -44],
  [95, 1.7, 0.6, -36],
];

// Turned all the way up: as many again, in the gaps between the others.
const MORE_RAIN: readonly Particle[] = [
  [7, 2.2, 1.2, -44],
  [15, 1.8, 0.4, -38],
  [23, 2.4, 1.8, -48],
  [32, 1.9, 0.7, -40],
  [40, 2.1, 1.5, -42],
  [49, 1.7, 0.1, -36],
  [57, 2.3, 1, -46],
  [66, 1.8, 1.6, -38],
  [74, 2, 0.5, -42],
  [83, 2.4, 1.3, -48],
  [91, 1.6, 0.9, -34],
  [99, 2.2, 1.7, -44],
];

/**
 * Cyberpunk: a neon sign's glow over the page that flickers now and then (gently: a slight dip in brightness, never a
 * flash), a scan line sweeping slowly down the screen, and rain. Turned all the way up: twice the rain, and a cyan
 * sign answering the pink one.
 */
function RainLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-rain">
      <div className="neon-sign" />
      {extreme && <div className="neon-sign neon-sign-cyan" />}
      <div className="scan-line" />
      {(extreme ? [...RAIN, ...MORE_RAIN] : RAIN).map((drop) => (
        <span key={drop[0]} className="raindrop" style={particleStyle(drop)} />
      ))}
    </div>
  );
}

/** A star's place and twinkle, as custom properties world.css animates with: across and down (%), period, delay. */
type Star = readonly [x: number, y: number, seconds: number, delay: number];

function starStyle([x, y, seconds, delay]: Star): CSSProperties {
  return {
    '--x': `${x}%`,
    '--y': `${y}%`,
    '--s': `${seconds}s`,
    '--t': `${-delay}s`,
  } as CSSProperties;
}

// Fixed, like the particles: scattered over the upper sky, each twinkling at its own pace.
const STARS: readonly Star[] = [
  [6, 12, 3.1, 0.4],
  [14, 34, 4.7, 2.2],
  [22, 8, 3.9, 1.1],
  [31, 22, 5.3, 3.4],
  [43, 6, 4.2, 0.7],
  [52, 28, 3.6, 2.9],
  [61, 14, 5.8, 1.6],
  [70, 38, 4.4, 4.1],
  [78, 9, 3.3, 2.5],
  [87, 24, 5.1, 0.2],
  [94, 44, 4.9, 3.7],
  [9, 52, 5.6, 1.9],
];

// The brighter ones, drawn as four-point sparkles.
const SPARKLES: readonly Star[] = [
  [18, 18, 6.2, 1.3],
  [57, 10, 7.4, 4.6],
  [83, 31, 6.8, 2.8],
];

// Turned all the way up: as many again, lower down the page.
const MORE_STARS: readonly Star[] = [
  [4, 66, 4.6, 2.4],
  [27, 48, 3.8, 0.9],
  [38, 58, 5.2, 3.1],
  [48, 44, 4.1, 1.7],
  [66, 54, 5.7, 0.5],
  [74, 64, 3.5, 2.6],
  [91, 60, 4.8, 4.4],
  [99, 16, 5.4, 1.2],
];

/** A point on a circle of radius `r` about (100, 100), at `turn` of a full turn from the top, to one decimal. */
function onCircle(r: number, turn: number): string {
  const angle = turn * Math.PI * 2;
  const x = 100 + Math.sin(angle) * r;
  const y = 100 - Math.cos(angle) * r;
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

/**
 * The rune circle's glyphs, between its two rings: a stroke across the band with a tick at its tip, alternately leaning
 * left and right, and a dot between every two. Worked out once, the same on every render.
 */
const RUNE_GLYPHS = Array.from({ length: 24 }, (_, index) => {
  const turn = index / 24;
  const lean = index % 2 === 0 ? 0.008 : -0.008;
  return `M${onCircle(78, turn)}L${onCircle(90, turn)}L${onCircle(84, turn + lean)}`;
}).join('');

/** A rune circle: two rings with glyphs between them, an eight-point star inside, and the spokes of an astrolabe. */
function RuneCircle() {
  return (
    <svg viewBox="0 0 200 200">
      <circle cx="100" cy="100" r="94" />
      <circle cx="100" cy="100" r="74" />
      <circle cx="100" cy="100" r="30" />
      <path d={RUNE_GLYPHS} />
      <path d="M100 26L152.3 152.3 26 100 152.3 47.7 100 174 47.7 47.7 174 100 47.7 152.3z" />
      <path d="M100 70V30M100 130v40M70 100H30M130 100h40" />
    </svg>
  );
}

/**
 * Arcane: a night sky over the tower. Stars twinkle, each at its own pace, the whole sky drifting slowly; a rune
 * circle turns, too slowly to notice from one moment to the next.
 */
function StarsLayer({ extreme }: LayerProps) {
  return (
    <div className="ambient-layer skin-layer skin-stars">
      <div className="star-glow" />
      <div className="rune-circle">
        <RuneCircle />
      </div>
      <div className="starfield">
        {(extreme ? [...STARS, ...MORE_STARS] : STARS).map((star) => (
          <span
            key={`${star[0]} ${star[1]}`}
            className="twinkle"
            style={starStyle(star)}
          />
        ))}
        {SPARKLES.map((star) => (
          <span
            key={`${star[0]} ${star[1]}`}
            className="twinkle sparkle"
            style={starStyle(star)}
          />
        ))}
      </div>
      {extreme && (
        <>
          <div className="rune-circle rune-circle-inner">
            <RuneCircle />
          </div>
          <span className="shooting-star" />
          <span className="shooting-star shooting-star-late" />
        </>
      )}
    </div>
  );
}

function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

function usePageHidden(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  );
}
