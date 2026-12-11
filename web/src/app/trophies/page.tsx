'use client';

import { FeatureGate } from '@/components/settings/Features';
import { Cabinet } from '@/components/trophies/Cabinet';

export default function TrophiesPage() {
  return (
    <FeatureGate feature="trophies">
      <Cabinet />
    </FeatureGate>
  );
}
