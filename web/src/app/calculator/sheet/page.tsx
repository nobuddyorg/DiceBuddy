'use client';

import { CheatSheet } from '@/components/calculator/CheatSheet';
import { FeatureGate } from '@/components/settings/Features';

/** Calculator → Cheat sheet: a page of its own so it prints without the Calculator around it. */
export default function CheatSheetPage() {
  return (
    <FeatureGate feature="cheatSheets">
      <CheatSheet />
    </FeatureGate>
  );
}
