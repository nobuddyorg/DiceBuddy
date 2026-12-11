// Tilt the tray: how the phone is held tilts the 3D table before a throw. Pure: from an orientation reading to the
// camera's direction, within limits that keep every top face readable.

import type { Vec3 } from './vec';

/** The camera's elevation over the table when the tray is level. */
// Steep enough that every top face, which carries the result, faces the viewer more than its neighbours do (a d20's
// tilt 42°, so above 69°); shallow enough to show the dice as solids.
export const CAMERA_ELEVATION = (76 * Math.PI) / 180;

/** How far the tray tilts at most: sideways about the vertical, and towards or away from the viewer. */
export const MAX_SIDE_TILT = (14 * Math.PI) / 180;
export const MAX_FORWARD_TILT = (6 * Math.PI) / 180;

/** The phone's pitch when it is held as one usually holds it to roll: the tray is level there. */
export const RESTING_PITCH = 40;
/** The degrees of turn the full tilt takes. */
export const TILT_RANGE = 30;

/** How far the tray is tilted: each from −1 to 1, 0 being level. */
export interface Tilt {
  readonly side: number;
  readonly forward: number;
}

export const LEVEL: Tilt = { side: 0, forward: 0 };

/** A `deviceorientation` reading, in degrees: front-to-back (beta) and left-to-right (gamma); null without a sensor. */
export interface OrientationReading {
  readonly beta: number | null;
  readonly gamma: number | null;
}

const clamp = (value: number) => Math.min(1, Math.max(-1, value));

/**
 * The tilt of the tray for a reading, with the screen turned by `screenAngle` degrees (screen.orientation.angle): the
 * table leans the way the screen is tilted, whichever way round the phone is held. A missing reading is level.
 */
export function trayTilt(
  reading: OrientationReading,
  screenAngle: number,
): Tilt {
  if (reading.beta === null || reading.gamma === null) return LEVEL;
  // In the device's own frame: its right edge going down is +gamma; its top going down, away from the viewer, is less
  // pitch than the resting one.
  const right = reading.gamma;
  const away = RESTING_PITCH - reading.beta;
  const turn = (((Math.round(screenAngle / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  // The screen's right and up, in the device's frame, for each quarter turn.
  const [side, forward] = [
    [right, away],
    // Landscape, turned left: the screen's right is the device's top, its top the device's left edge.
    [away, -right],
    [-right, -away],
    [-away, right],
  ][turn];
  return {
    side: clamp(side / TILT_RANGE),
    forward: clamp(forward / TILT_RANGE),
  };
}

/** The direction from the table's centre to the camera, a unit vector, for a tilt (level when left out). */
export function cameraDirection(tilt: Tilt = LEVEL): Vec3 {
  const azimuth = clamp(tilt.side) * MAX_SIDE_TILT;
  const elevation = CAMERA_ELEVATION + clamp(tilt.forward) * MAX_FORWARD_TILT;
  return [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  ];
}
