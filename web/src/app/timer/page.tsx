'use client';

import { FeatureGate } from '@/components/settings/Features';
import { TurnTimer } from '@/components/timer/TurnTimer';

export default function TimerPage() {
  return (
    <FeatureGate feature="turnTimer">
      <TurnTimer />
    </FeatureGate>
  );
}
