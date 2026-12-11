'use client';

import { useCallback, useEffect, useRef } from 'react';

import { LEVEL, trayTilt, type OrientationReading, type Tilt } from './tilt';

/** iOS asks before a page may read the motion sensors; elsewhere there is nothing to ask. */
type PermissionRequest = () => Promise<'granted' | 'denied'>;

function permissionRequest(): PermissionRequest | undefined {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window))
    return undefined;
  const request = (
    DeviceOrientationEvent as unknown as {
      requestPermission?: PermissionRequest;
    }
  ).requestPermission;
  return typeof request === 'function'
    ? () => request.call(DeviceOrientationEvent)
    : undefined;
}

/** Whether this browser reports how the device is held at all. */
export function tiltSupported(): boolean {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

/**
 * Asks for the motion sensors where the browser wants that (iOS); call it from a tap. True when the tilt may be read.
 */
export function requestTilt(): boolean | Promise<boolean> {
  const request = permissionRequest();
  // Nothing to ask: answered at once, so a switch flips with the tap itself.
  if (!request) return tiltSupported();
  return request().then(
    (answer) => answer === 'granted',
    // Not from a tap, or refused outright.
    () => false,
  );
}

/**
 * Follows how the device is held while `enabled`; the returned function gives the tray's tilt right now, for the next
 * throw. Level without a sensor reading. On iOS the permission, once given, is asked again silently on the first tap
 * after a reload, as the browser requires.
 */
export function useTrayTilt(enabled: boolean): () => Tilt | undefined {
  const reading = useRef<OrientationReading | null>(null);
  const on = useRef(enabled);
  useEffect(() => {
    on.current = enabled;
  });

  useEffect(() => {
    if (!enabled || !tiltSupported()) return;
    const listen = (event: DeviceOrientationEvent) => {
      reading.current = { beta: event.beta, gamma: event.gamma };
    };
    window.addEventListener('deviceorientation', listen);
    const request = permissionRequest();
    const ask = () => void request?.().catch(() => undefined);
    if (request)
      window.addEventListener('pointerdown', ask, {
        once: true,
        capture: true,
      });
    return () => {
      window.removeEventListener('deviceorientation', listen);
      window.removeEventListener('pointerdown', ask, { capture: true });
      reading.current = null;
    };
  }, [enabled]);

  return useCallback(() => {
    if (!on.current) return undefined;
    if (!reading.current) return LEVEL;
    const angle =
      typeof screen !== 'undefined' ? (screen.orientation?.angle ?? 0) : 0;
    return trayTilt(reading.current, angle);
  }, []);
}
