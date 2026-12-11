'use client';

import { useEffect, useRef } from 'react';

import { useAppState } from '@/state/AppState';

import {
  OVERLAY_CHANNEL,
  parseOverlayMessage,
  rollMessage,
  type HiddenMessage,
  type RollMessage,
} from './protocol';

/**
 * The main window's side of the stream overlay: with the extra switched on, every new roll goes out on the channel as
 * it is made (a hidden one without its result), an uncovered one again in full, and an overlay that has just opened
 * gets the latest roll. Switched off, no channel is even opened. Nothing leaves the browser: a BroadcastChannel reaches
 * only pages of the same origin in the same browser.
 */
export function OverlayBroadcast() {
  const app = useAppState();
  const on =
    app.ready &&
    app.settings.features.streamOverlay &&
    typeof BroadcastChannel !== 'undefined';
  const last = app.lastRoll;
  const revealed = last !== undefined && app.revealed.has(last.id);
  const player = last?.playerId
    ? app.players.find((each) => each.id === last.playerId)?.name
    : undefined;
  const latest = useRef<RollMessage | HiddenMessage | undefined>(undefined);
  useEffect(() => {
    latest.current =
      on && last ? rollMessage(last, revealed, player) : undefined;
  }, [on, last, revealed, player]);
  const channel = useRef<BroadcastChannel | undefined>(undefined);

  useEffect(() => {
    if (!on) return;
    const opened = new BroadcastChannel(OVERLAY_CHANNEL);
    channel.current = opened;
    opened.onmessage = (event: MessageEvent) => {
      if (parseOverlayMessage(event.data)?.type === 'request' && latest.current)
        opened.postMessage(latest.current);
    };
    return () => {
      channel.current = undefined;
      opened.close();
    };
  }, [on]);

  // What was on screen when the channel opened is no news; a roll made, or uncovered, after that is.
  const sent = useRef<string | undefined>(undefined);
  const key = last && `${last.id}:${revealed}`;
  useEffect(() => {
    if (!on) {
      sent.current = undefined;
      return;
    }
    if (sent.current === undefined) {
      sent.current = key ?? '';
      return;
    }
    if (key === undefined || key === sent.current) return;
    sent.current = key;
    if (latest.current) channel.current?.postMessage(latest.current);
  }, [on, key]);

  return null;
}
