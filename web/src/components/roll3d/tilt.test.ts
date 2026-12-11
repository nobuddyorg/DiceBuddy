import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  CAMERA_ELEVATION,
  cameraDirection,
  LEVEL,
  MAX_FORWARD_TILT,
  MAX_SIDE_TILT,
  RESTING_PITCH,
  TILT_RANGE,
  trayTilt,
} from './tilt';

const held = (beta: number, gamma: number) => ({ beta, gamma });

describe('the tray tilt from how the phone is held', () => {
  it('is level as a phone is usually held to roll, and without a sensor', () => {
    expect(trayTilt(held(RESTING_PITCH, 0), 0)).toEqual({
      side: 0,
      forward: 0,
    });
    expect(trayTilt({ beta: null, gamma: 10 }, 0)).toBe(LEVEL);
    expect(trayTilt({ beta: 10, gamma: null }, 0)).toBe(LEVEL);
    expect(LEVEL).toEqual({ side: 0, forward: 0 });
  });

  it('leans with the phone held upright: right edge down leans right, top down leans away', () => {
    const half = TILT_RANGE / 2;
    expect(trayTilt(held(RESTING_PITCH, half), 0)).toEqual({
      side: 0.5,
      forward: 0,
    });
    expect(trayTilt(held(RESTING_PITCH - half, 0), 0)).toEqual({
      side: 0,
      forward: 0.5,
    });
    expect(trayTilt(held(RESTING_PITCH + half, -half), 0)).toEqual({
      side: -0.5,
      forward: -0.5,
    });
  });

  it('follows the screen when the phone is turned', () => {
    const half = TILT_RANGE / 2;
    // Right edge of the device down, top of the device down.
    const reading = held(RESTING_PITCH - half / 2, half);
    expect(trayTilt(reading, 0)).toEqual({ side: 0.5, forward: 0.25 });
    // Landscape, turned left: the device's top is the screen's right.
    expect(trayTilt(reading, 90)).toEqual({ side: 0.25, forward: -0.5 });
    expect(trayTilt(reading, 180)).toEqual({ side: -0.5, forward: -0.25 });
    expect(trayTilt(reading, 270)).toEqual({ side: -0.25, forward: 0.5 });
    // Other ways of saying the same turns.
    expect(trayTilt(reading, -90)).toEqual(trayTilt(reading, 270));
    expect(trayTilt(reading, 360)).toEqual(trayTilt(reading, 0));
    expect(trayTilt(reading, 450)).toEqual(trayTilt(reading, 90));
    expect(trayTilt(reading, 89)).toEqual(trayTilt(reading, 90));
  });

  it('never leans further than the full tilt', () => {
    expect(trayTilt(held(-90, 90), 0)).toEqual({ side: 1, forward: 1 });
    expect(trayTilt(held(180, -90), 0)).toEqual({ side: -1, forward: -1 });
    fc.assert(
      fc.property(
        fc.double({ min: -180, max: 180, noNaN: true }),
        fc.double({ min: -90, max: 90, noNaN: true }),
        fc.integer({ min: -720, max: 720 }),
        (beta, gamma, angle) => {
          const tilt = trayTilt(held(beta, gamma), angle);
          return Math.abs(tilt.side) <= 1 && Math.abs(tilt.forward) <= 1;
        },
      ),
    );
  });
});

describe('the camera over a tilted tray', () => {
  const elevation = ([x, y, z]: readonly number[]) =>
    Math.atan2(y, Math.hypot(x, z));
  const azimuth = ([x, , z]: readonly number[]) => Math.atan2(x, z);

  it('leans at most 14° sideways and 6° up or down, from 76° over the table', () => {
    const degrees = (radians: number) => (radians * 180) / Math.PI;
    expect(degrees(MAX_SIDE_TILT)).toBeCloseTo(14, 12);
    expect(degrees(MAX_FORWARD_TILT)).toBeCloseTo(6, 12);
    expect(degrees(CAMERA_ELEVATION)).toBeCloseTo(76, 12);
  });

  it('looks down at the level tray from straight in front', () => {
    const level = cameraDirection();
    expect(level[0]).toBe(0);
    expect(level[1]).toBeCloseTo(Math.sin(CAMERA_ELEVATION), 12);
    expect(level[2]).toBeCloseTo(Math.cos(CAMERA_ELEVATION), 12);
    expect(cameraDirection(LEVEL)).toEqual(level);
  });

  it('swings sideways and up or down with the tilt, by at most its limits', () => {
    const full = cameraDirection({ side: 1, forward: 1 });
    expect(azimuth(full)).toBeCloseTo(MAX_SIDE_TILT, 12);
    expect(elevation(full)).toBeCloseTo(
      CAMERA_ELEVATION + MAX_FORWARD_TILT,
      12,
    );
    const other = cameraDirection({ side: -0.5, forward: -1 });
    expect(azimuth(other)).toBeCloseTo(-MAX_SIDE_TILT / 2, 12);
    expect(elevation(other)).toBeCloseTo(
      CAMERA_ELEVATION - MAX_FORWARD_TILT,
      12,
    );
    const beyond = cameraDirection({ side: 3, forward: -3 });
    expect(azimuth(beyond)).toBeCloseTo(MAX_SIDE_TILT, 12);
    expect(elevation(beyond)).toBeCloseTo(
      CAMERA_ELEVATION - MAX_FORWARD_TILT,
      12,
    );
  });

  it('is always a unit vector steep enough to read every top face (over 69°)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -2, max: 2, noNaN: true }),
        fc.double({ min: -2, max: 2, noNaN: true }),
        (side, forward) => {
          const direction = cameraDirection({ side, forward });
          return (
            Math.abs(Math.hypot(...direction) - 1) < 1e-12 &&
            elevation(direction) > (69 * Math.PI) / 180
          );
        },
      ),
    );
  });
});
