/**
 * StepProgress — onboarding step indicator.
 *
 * Mirrors the Figma "Progress Bar" instance (node 3778:2988): a row of equal-width
 * pill segments, filled up to the current step. Composed from the DS `Box` atom only
 * (no raw values except layout structurals — segment height).
 *
 * Reused across onboarding steps (screen 1 = step 1 filled, screen 2 = step 2, …).
 *
 * Known deviation (logged): the Figma active segment uses product/7 (#019aff); the DS
 * has no semantic token for it, so we use `accent` (product/9 #2977ff) — a slightly
 * deeper blue. See PROJECT-LOG + SCREEN-VERIFICATION-CHECKLIST.
 */
import React from 'react';
import { Box } from '@hatch/ui';

export type StepProgressProps = {
  /** Total number of steps in the flow. */
  totalSteps: number;
  /** 1-based index of the current step; segments 1..currentStep render filled. */
  currentStep: number;
};

export function StepProgress({ totalSteps, currentStep }: StepProgressProps) {
  return (
    <Box
      flexDirection="row"
      alignItems="center"
      gap={3}
      paddingHorizontal={4}
      paddingVertical={2}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: totalSteps, now: currentStep }}
    >
      {Array.from({ length: totalSteps }, (_, i) => (
        <Box
          key={i}
          flex={1}
          height={8}
          borderRadius="full"
          backgroundColor={i < currentStep ? 'accent' : 'surfaceHover'}
        />
      ))}
    </Box>
  );
}

export default StepProgress;
