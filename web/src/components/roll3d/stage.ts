// The 3D table, loaded only when dice are first thrown (or the browser is idle): one three.js renderer for the page's
// life, its canvas moved to wherever dice are shown. It draws only while dice move; between throws it does nothing.

import type { Impact } from '@/feedback/sound';
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  FrontSide,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoColorSpace,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  Shape as Outline,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { roundedMesh } from './mesh';
import {
  columnsFor,
  flight,
  glow,
  impacts,
  layout,
  orientation,
  position,
  SETTLED,
  HOLD,
  TOTAL,
  type Flight,
} from './motion';
import { lowestExtent, restingQuaternion } from './orientation';
import type { Body, ThrowPlan } from './plan';
import { polyhedron, SLOTS, type Shape } from './shapes';
import {
  skinLook,
  tableLook,
  tensLook,
  skinMaterial,
  surfaceFactory,
  tinted,
  type SkinLook,
  type Theme,
} from './skins';
import { diceContext, forgetDiceContext } from './support';
import { paintContactShadow, paintFaces, paintTable } from './textures';
import { cameraDirection, type Tilt } from './tilt';
import type { Vec3 } from './vec';

export interface Look {
  /** A die material and a table from the registry (skins.ts): the visitor's choice, or a world skin's own. */
  readonly skin: string;
  readonly table: string;
  readonly theme: Theme;
  /** How the tray leans for this throw (tilt-the-tray); level when left out. */
  readonly tilt?: Tilt;
}

/** A touch-down, as the sound and vibration take it. */
export type Hit = Impact;

export interface Throw {
  /** Every touch-down, seconds from the start (onStart): for sound and vibration in step with the dice. */
  readonly hits: readonly Hit[];
  /** Jumps to the end: the dice vanish and the result shows. */
  skip(): void;
}

export interface ThrowEvents {
  /** The first frame is on screen: the hits are timed from here. */
  onStart?(): void;
  /** The last die has come to rest: the numbers can show, under the dice still held on screen. */
  onLanded?(): void;
  /** The dice have been held long enough: time for them to give way to the numbers. */
  onSettled?(): void;
  /** The animation is over; the canvas can go. */
  onDone?(): void;
  /** A frame of the throw has just been drawn into `canvas`: read it now (a roll clip), before the browser shows it. */
  onFrame?(canvas: HTMLCanvasElement): void;
  /** With `stay`: the dice are at rest and the picture holds, waiting for the tap. */
  onRest?(): void;
}

export interface ThrowOptions {
  /** The settled dice stay until a tap or a key (`skip`), instead of giving way after the hold. */
  readonly stay?: boolean;
}

/** A die's material: the landing glow drives its emissive intensity, where it has one. */
type DieMaterial = Material & { emissiveIntensity?: number };

const PAINT_CACHE = 24;

interface Paint {
  readonly colour: CanvasTexture;
  readonly surface: CanvasTexture;
  readonly labels: CanvasTexture;
}

interface Die {
  readonly body: Body;
  readonly mesh: Mesh<BufferGeometry, DieMaterial>;
  readonly contact: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly flight: Flight;
  readonly hull: readonly Vec3[];
  readonly rest: number;
  readonly shadow: number;
}

interface Run {
  readonly dice: readonly Die[];
  readonly table?: Object3D;
  readonly events: ThrowEvents;
  readonly host: HTMLElement;
  readonly cameraFrom: Vector3;
  readonly cameraTo: Vector3;
  readonly target: Vector3;
  landed: boolean;
  settled: boolean;
  frame: number;
}

class Stage {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 1, 0.5, 120);
  private readonly key = new DirectionalLight(0xffffff, 1.7);
  private readonly catcher: Mesh<PlaneGeometry, ShadowMaterial>;
  private readonly contactTexture: CanvasTexture;
  private readonly contactGeometry = new PlaneGeometry(1, 1).rotateX(
    -Math.PI / 2,
  );
  private readonly geometries = new Map<
    Shape,
    { geometry: BufferGeometry; hull: Vec3[] }
  >();
  private readonly paints = new Map<string, Paint>();
  private readonly tableTextures = new Map<string, CanvasTexture>();
  private environment: Texture;
  private run: Run | null = null;
  private lost = false;
  private pixelRatio: number;

  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.renderer = new WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: true,
    });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setClearColor(0x000000, 0);
    // Neutral keeps ivory ivory and indigo indigo; the filmic curves shift hues.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    // Since r182 PCF is the soft one.
    this.renderer.shadowMap.type = PCFShadowMap;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
      forgetDiceContext();
      this.finish();
    });

    // Soft studio light from an environment, plus one key light for the shadows.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.9;

    this.key.position.set(-3.2, 10, 4.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.radius = 5;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    const box = this.key.shadow.camera;
    box.left = box.bottom = -9;
    box.right = box.top = 9;
    box.near = 1;
    box.far = 30;
    this.scene.add(this.key, this.key.target);

    this.catcher = new Mesh(
      new PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
      new ShadowMaterial(),
    );
    this.catcher.receiveShadow = true;
    this.catcher.position.y = -0.001;
    this.scene.add(this.catcher);
    this.contactTexture = new CanvasTexture(paintContactShadow());
  }

  get usable() {
    return !this.lost;
  }

  private shape(shape: Shape) {
    let entry = this.geometries.get(shape);
    if (!entry) {
      const data = roundedMesh(polyhedron(shape));
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        'position',
        new Float32BufferAttribute(data.positions, 3),
      );
      geometry.setAttribute(
        'normal',
        new Float32BufferAttribute(data.normals, 3),
      );
      geometry.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2));
      entry = { geometry, hull: [...data.hull] };
      this.geometries.set(shape, entry);
    }
    return entry;
  }

  /** The painted faces of a body in a look, kept for the next throw of the same dice. */
  private paint(body: Body, look: SkinLook): Paint {
    const key = JSON.stringify([
      body.shape,
      body.labels,
      body.pips,
      body.highlight,
      look,
    ]);
    const cached = this.paints.get(key);
    if (cached) {
      // Most recently used last.
      this.paints.delete(key);
      this.paints.set(key, cached);
      return cached;
    }
    const canvases = paintFaces(body, look);
    const anisotropy = Math.min(
      8,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    const texture = (canvas: HTMLCanvasElement, colour: boolean) => {
      const t = new CanvasTexture(canvas);
      t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
      t.anisotropy = anisotropy;
      return t;
    };
    const paint = {
      colour: texture(canvases.colour, true),
      surface: texture(canvases.surface, false),
      labels: texture(canvases.labels, false),
    };
    this.paints.set(key, paint);
    while (this.paints.size > PAINT_CACHE) {
      const [oldest, old] = this.paints.entries().next().value!;
      this.paints.delete(oldest);
      old.colour.dispose();
      old.surface.dispose();
      old.labels.dispose();
    }
    return paint;
  }

  private material(body: Body, look: Look): DieMaterial {
    const skin = tinted(
      body.tens
        ? tensLook(look.skin, look.theme)
        : skinLook(look.skin, look.theme),
      body.colour,
    );
    const paint = this.paint(body, skin);
    // A registered skin may bring its own material; the rest share the physical one below.
    const custom = skinMaterial(look.skin);
    if (custom) return custom(paint, skin);
    const glass = skin.transmission > 0;
    const material = new MeshPhysicalMaterial({
      map: paint.colour,
      roughnessMap: paint.surface,
      metalnessMap: paint.surface,
      roughness: 1,
      metalness: skin.metalness > 0 ? 1 : 0,
      clearcoat: skin.clearcoat,
      clearcoatRoughness: skin.clearcoatRoughness,
      sheen: skin.sheen,
      sheenRoughness: 0.5,
      sheenColor: new Color(0xffffff),
      transmission: skin.transmission,
      transmissionMap: glass ? paint.surface : null,
      thickness: glass ? 1.1 : 0,
      // Glass shows its far side, labels and all, refracted through the near one: three.js draws a double-sided
      // transmissive material's back faces into the transmission pass.
      side: glass ? DoubleSide : FrontSide,
      ior: 1.5,
      attenuationColor: new Color(skin.body),
      attenuationDistance: glass ? 3.5 : Infinity,
      emissive: new Color(skin.accent),
      emissiveMap: paint.labels,
      emissiveIntensity: 0,
      // The labels sit a hair below the surface, engraved.
      bumpMap: paint.labels,
      bumpScale: -0.9,
    });
    // The landing glow lights only the labels facing up, the ones that are read; a d4 is read at its top corners.
    if (body.shape !== 'd4') {
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance *= smoothstep( 0.9, 0.98, ( vec4( normal, 0.0 ) * viewMatrix ).y );`,
        );
      };
      material.customProgramCacheKey = () => 'dice-top-glow';
    }
    return material;
  }

  private tableTexture(colour: string, grain: number, stars?: string) {
    const key = `${colour}|${grain}|${stars}`;
    let texture = this.tableTextures.get(key);
    if (!texture) {
      texture = new CanvasTexture(paintTable(colour, grain, stars));
      texture.colorSpace = SRGBColorSpace;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.repeat.set(0.22, 0.22);
      this.tableTextures.set(key, texture);
    }
    return texture;
  }

  /** A mat with rounded corners and a soft bevelled edge, its top at y = 0. */
  private makeTable(
    look: Look,
    width: number,
    depth: number,
  ): Object3D | undefined {
    const table = tableLook(look.table, look.theme);
    this.catcher.material.opacity = table.shadow;
    // A registered surface may build itself; the standard ones are a mat, or nothing but the shadow catcher.
    const create = surfaceFactory(look.table);
    if (create) {
      this.catcher.visible = false;
      return create({ width, depth }, table);
    }
    this.catcher.visible = table.colour === undefined;
    if (table.colour === undefined) return undefined;
    const radius = 0.5;
    const outline = new Outline();
    const x = width / 2;
    const y = depth / 2;
    outline.moveTo(-x + radius, -y);
    outline.lineTo(x - radius, -y);
    outline.quadraticCurveTo(x, -y, x, -y + radius);
    outline.lineTo(x, y - radius);
    outline.quadraticCurveTo(x, y, x - radius, y);
    outline.lineTo(-x + radius, y);
    outline.quadraticCurveTo(-x, y, -x, y - radius);
    outline.lineTo(-x, -y + radius);
    outline.quadraticCurveTo(-x, -y, -x + radius, -y);
    const thickness = 0.08;
    const bevel = 0.05;
    const geometry = new ExtrudeGeometry(outline, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 10,
    }).rotateX(-Math.PI / 2);
    const mesh = new Mesh(
      geometry,
      new MeshStandardMaterial({
        map: this.tableTexture(table.colour, table.grain, table.stars),
        roughness: table.roughness,
        metalness: 0,
      }),
    );
    mesh.position.y = -(thickness + bevel);
    mesh.receiveShadow = true;
    return mesh;
  }

  private attach(host: HTMLElement) {
    const canvas = this.renderer.domElement;
    if (canvas.parentElement !== host) host.appendChild(canvas);
    this.resize(host);
  }

  private resize(host: HTMLElement) {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Where the camera must stand to see every point of `box` with a margin, and the dice no bigger than is pleasant. */
  private frame(
    points: readonly Vector3[],
    centre: Vector3,
    host: HTMLElement,
    tilt: Tilt | undefined,
  ): Vector3 {
    const direction = new Vector3(...cameraDirection(tilt));
    const fits = (distance: number) => {
      this.camera.position.copy(centre).addScaledVector(direction, distance);
      this.camera.lookAt(centre);
      this.camera.updateMatrixWorld();
      return points.every((p) => {
        const v = p.clone().project(this.camera);
        return Math.abs(v.x) <= 0.9 && Math.abs(v.y) <= 0.86;
      });
    };
    let low = 4;
    let high = 80;
    for (let i = 0; i < 24; i++) {
      const mid = (low + high) / 2;
      if (fits(mid)) high = mid;
      else low = mid;
    }
    // No die wider than about 120 CSS pixels, however big the screen.
    const pixelsPerUnit = (distance: number) =>
      host.clientHeight /
      (2 * distance * Math.tan((this.camera.fov * Math.PI) / 360));
    let distance = high;
    while (pixelsPerUnit(distance) * 1.5 > 125) distance *= 1.05;
    return centre.clone().addScaledVector(direction, distance);
  }

  /** Throws the plan's dice in `host`; with `still`, shows them at rest at once (the Settings preview). */
  throw(
    host: HTMLElement,
    plan: ThrowPlan,
    look: Look,
    events: ThrowEvents,
    still = false,
    options: ThrowOptions = {},
  ): Throw {
    this.finish();
    this.attach(host);
    const random = Math.random;
    const aspect = host.clientWidth / Math.max(1, host.clientHeight);
    const count = plan.bodies.length;
    const spots = layout(count, columnsFor(count, aspect), random);
    const skinShadow = (body: Body) =>
      (body.tens
        ? tensLook(look.skin, look.theme)
        : skinLook(look.skin, look.theme)
      ).shadow;

    const dice: Die[] = plan.bodies.map((body, index) => {
      const poly = polyhedron(body.shape);
      const { geometry, hull } = this.shape(body.shape);
      // A hidden roll's dice land any way at all: their labels are all '?'.
      const slot = body.slot ?? Math.floor(random() * SLOTS[body.shape]);
      const yaw = (random() - 0.5) * (body.shape === 'd4' ? 0.9 : 0.5);
      const rest = restingQuaternion(poly, slot, yaw);
      const mesh = new Mesh(geometry, this.material(body, look));
      const shadow = skinShadow(body);
      mesh.castShadow = shadow >= 1;
      mesh.receiveShadow = false;
      const contact = new Mesh(
        this.contactGeometry,
        new MeshBasicMaterial({
          map: this.contactTexture,
          color: 0x000000,
          transparent: true,
          depthWrite: false,
          opacity: 0,
        }),
      );
      contact.renderOrder = 1;
      this.scene.add(mesh, contact);
      return {
        body,
        mesh,
        contact,
        flight: flight(index, spots[index], rest, random),
        hull,
        rest: poly.inradius,
        shadow,
      };
    });

    // The table and the frame: everything from the dice's resting spots, with room around them.
    const xs = spots.map((s) => s[0]);
    const zs = spots.map((s) => s[2]);
    const width = Math.max(...xs) - Math.min(...xs) + 2.9;
    const depth = Math.max(...zs) - Math.min(...zs) + 2.7;
    const table = this.makeTable(
      look,
      Math.max(width, 5.6),
      Math.max(depth, 4.0),
    );
    if (table) this.scene.add(table);
    const target = new Vector3(0, 0, 0);
    const corners = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].flatMap(([sx, sz]) => [
      new Vector3(
        (sx * Math.max(width, 5.6)) / 2,
        0,
        (sz * Math.max(depth, 4.0)) / 2,
      ),
      new Vector3((sx * width) / 2, 1.2, (sz * depth) / 2),
    ]);
    const cameraTo = this.frame(corners, target, host, look.tilt);
    // The camera starts a little further out and higher, and eases in as the dice settle.
    const cameraFrom = target
      .clone()
      .add(cameraTo.clone().sub(target).multiplyScalar(1.12))
      .add(new Vector3(0.4, 0.6, 0));

    this.run = {
      dice,
      table,
      events,
      host,
      cameraFrom,
      cameraTo,
      target,
      landed: false,
      settled: false,
      frame: 0,
    };
    const run = this.run;
    if (still) {
      this.draw(run, TOTAL);
      return { hits: [], skip: () => undefined };
    }
    // The first frame compiles whatever the warm-up did not.
    this.draw(run, 0);
    let slow = 0;
    let last: number | undefined;
    // The throw's own clock: it advances by the frame time, at most a quarter second a frame, so a stall (a shader
    // compiling, the tab in the background) pauses the dice instead of skipping their landing, while a slow device
    // still lands them on time, in step with the sound that was scheduled at the start.
    let elapsed = 0;
    const tick = (now: number) => {
      if (this.run !== run) return;
      if (last === undefined) {
        // The first frame on screen: the throw starts now, with its sound.
        run.events.onStart?.();
      } else {
        const step = now - last;
        elapsed += Math.min(step, 250) / 1000;
        // A slow device draws fewer pixels rather than fewer frames.
        if (step > 30) slow++;
        if (slow === 6 && this.pixelRatio > 1.25) {
          this.pixelRatio = 1.25;
          this.resize(host);
        }
      }
      last = now;
      this.draw(run, elapsed);
      run.events.onFrame?.(this.renderer.domElement);
      if (!run.landed && elapsed >= SETTLED) {
        run.landed = true;
        run.events.onLanded?.();
      }
      if (options.stay) {
        // At rest and done glowing, the picture holds still: nothing more is drawn until the tap ends it (skip).
        if (elapsed < SETTLED + HOLD) run.frame = requestAnimationFrame(tick);
        else run.events.onRest?.();
        return;
      }
      if (!run.settled && elapsed >= SETTLED + HOLD) {
        run.settled = true;
        run.events.onSettled?.();
      }
      if (elapsed >= TOTAL) this.finish();
      else run.frame = requestAnimationFrame(tick);
    };
    run.frame = requestAnimationFrame(tick);
    // Each touch-down knows where it happens and on what, for the sound (feedback/sound.ts, playImpactSound).
    const reach = Math.max(1, ...dice.map((die) => Math.abs(die.flight.to[0])));
    const material = skinLook(look.skin, look.theme).finish;
    const hits = dice
      .flatMap((die) =>
        impacts(die.flight).map((hit) => ({
          ...hit,
          pan: die.flight.to[0] / reach,
          material,
        })),
      )
      .sort((a, b) => a.time - b.time);
    return {
      hits,
      skip: () => {
        if (this.run === run) this.finish();
      },
    };
  }

  private draw(run: Run, time: number) {
    for (const die of run.dice) {
      const f = die.flight;
      const done = time >= f.land + 0.2;
      const q = done ? f.rest : orientation(f, time);
      const p = done ? f.to : position(f, time);
      const lift = done ? die.rest : lowestExtent(die.hull, q);
      die.mesh.quaternion.set(q[0], q[1], q[2], q[3]);
      die.mesh.position.set(p[0], p[1] + lift, p[2]);
      die.mesh.material.emissiveIntensity = 0.85 * glow(time - f.land);
      // The contact shadow: dark and tight on the table, faint and wide in the air.
      const height = p[1];
      const near = Math.max(0, 1 - height / 2.2);
      die.contact.position.set(p[0], 0.002, p[2]);
      const size = 1.9 + height * 0.5;
      die.contact.scale.set(size, 1, size);
      die.contact.material.opacity =
        (die.shadow >= 1 ? 0.55 : 0.35) * near * near;
    }
    const ease = 1 - (1 - Math.min(time / 0.95, 1)) ** 3;
    this.camera.position.lerpVectors(run.cameraFrom, run.cameraTo, ease);
    this.camera.lookAt(run.target);
    this.renderer.render(this.scene, this.camera);
  }

  /** Ends the current throw and frees what it alone used; the page hears that it settled, if it had not yet. */
  private finish() {
    const run = this.run;
    if (!run) return;
    this.run = null;
    cancelAnimationFrame(run.frame);
    for (const die of run.dice) {
      this.scene.remove(die.mesh, die.contact);
      die.mesh.material.dispose();
      die.contact.material.dispose();
    }
    if (run.table) {
      this.scene.remove(run.table);
      // Its geometry and materials; textures are cached (the mat's) or the surface's own to keep.
      run.table.traverse((part) => {
        if (part instanceof Mesh) {
          (part.geometry as BufferGeometry).dispose();
          for (const material of [
            part.material as Material | Material[],
          ].flat())
            material.dispose();
        }
      });
    }
    if (!run.settled) run.events.onSettled?.();
    run.events.onDone?.();
  }

  /** Stops whatever is shown and hands the canvas back: nothing is drawn until the next throw. */
  release(host: HTMLElement) {
    if (this.run?.host === host) this.finish();
    const canvas = this.renderer.domElement;
    if (canvas.parentElement === host) host.removeChild(canvas);
  }

  /** Compiles the shaders of a look ahead of the first throw, so it starts without a stutter. */
  async warm(look: Look) {
    // Never at the cost of dice already in the air.
    if (this.run) return;
    // A still throw of a d6 and a percentile tens die off screen: every shader a throw in this look needs, shadows too.
    const plan: ThrowPlan = {
      bodies: [
        {
          shape: 'd6',
          labels: ['1', '2', '3', '4', '5', '6'],
          slot: 0,
          pips: true,
          highlight: [],
          tens: false,
        },
        {
          shape: 'd10',
          labels: Array.from({ length: 10 }, String),
          slot: 0,
          pips: false,
          highlight: [],
          tens: true,
        },
      ],
      omitted: 0,
      hidden: false,
    };
    const offscreen = document.createElement('div');
    this.throw(offscreen, plan, look, {}, true);
    const run = this.run;
    await this.renderer
      .compileAsync(this.scene, this.camera)
      .catch(() => undefined);
    // A real throw may have started meanwhile; it has the canvas then.
    if (this.run !== run) return;
    this.draw(run!, TOTAL);
    this.release(offscreen);
  }
}

let stage: Stage | null | undefined;

/** The one stage, or null where WebGL is unavailable. */
function theStage(): Stage | null {
  if (stage && !stage.usable) stage = null;
  if (stage === undefined || stage === null) {
    const context = diceContext();
    if (!context) return null;
    try {
      stage = new Stage(context.canvas, context.context);
    } catch {
      forgetDiceContext();
      return null;
    }
  }
  return stage;
}

/** Throws the dice of `plan` in `host`; null when there is no WebGL to do it with. */
export function throwDice(
  host: HTMLElement,
  plan: ThrowPlan,
  look: Look,
  events: ThrowEvents = {},
  options: ThrowOptions = {},
): Throw | null {
  return theStage()?.throw(host, plan, look, events, false, options) ?? null;
}

/** Shows the plan's dice at rest in `host`, drawn once. */
export function showDice(
  host: HTMLElement,
  plan: ThrowPlan,
  look: Look,
): boolean {
  const s = theStage();
  if (!s) return false;
  s.throw(host, plan, look, {}, true);
  return true;
}

/** Stops drawing in `host` and takes the canvas away. */
export function releaseDice(host: HTMLElement) {
  stage?.release(host);
}

/** Prepares the renderer and the look's shaders while the browser is idle. */
export async function warmUp(look: Look): Promise<boolean> {
  const s = theStage();
  if (!s) return false;
  await s.warm(look).catch(() => undefined);
  return true;
}
