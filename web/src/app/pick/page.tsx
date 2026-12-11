'use client';

import { Picker } from '@/components/pick/Picker';
import { FeatureGate } from '@/components/settings/Features';

export default function PickPage() {
  return (
    <FeatureGate feature="startPlayer">
      <Picker />
    </FeatureGate>
  );
}
