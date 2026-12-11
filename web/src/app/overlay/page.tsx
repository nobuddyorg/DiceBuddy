'use client';

import { StreamOverlay } from '@/components/overlay/StreamOverlay';

/** Not behind a feature switch: switched off, the main window sends nothing, and the page stays empty and clear. */
export default function OverlayPage() {
  return <StreamOverlay />;
}
