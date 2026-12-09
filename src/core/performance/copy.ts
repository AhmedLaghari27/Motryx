import type { Blocker } from './arming';
import { STOPPED_FIXES } from './arming';
import type { CancelReason, InvalidReason } from './machine';
import { startRule, type TestDef } from './tests';

export const SAFETY_TEXT =
  'Run tests only on a closed course where it’s legal. Never use your phone while driving.';
export const BRAKING_TEXT =
  'Braking tests are hard on the car and on you. Check that the area is clear and be ready to stop safely. Use a passenger to operate the phone.';
export const SAFETY_CONFIRM =
  'I am on a closed course where this is legal, and I am not driving while using this phone.';

/** "100–200 km/h" starts from "100 km/h"; "60–130 mph" from "60 mph". */
function startSpeedText(test: TestDef): string {
  const match = /^(\d+)–\d+ (km\/h|mph)$/.exec(test.label);
  return match ? `${match[1]} ${match[2]}` : 'the start speed';
}

export function blockerText(blocker: Blocker, test: TestDef, stoppedFixes: number): string {
  switch (blocker) {
    case 'safety':
      return 'Confirm the closed-course statement.';
    case 'no-fix':
      return 'Waiting for a live GPS fix.';
    case 'quality':
      return 'GPS quality must be Good or Fair. Move to open sky and wait.';
    case 'approximate':
      return 'Turn on precise location for Motryx in system settings. Approximate location cannot time runs.';
    case 'not-stopped':
      return `Stop the car completely. Waiting for a steady stop (${Math.min(stoppedFixes, STOPPED_FIXES)} of ${STOPPED_FIXES} fixes).`;
    case 'too-fast':
      return `Slow down. This test starts from ${startSpeedText(test)}, so the car must be below that.`;
  }
}

export function startInstruction(test: TestDef): string {
  switch (startRule(test)) {
    case 'standing':
      return 'Stay stopped. After the countdown, launch whenever you are ready.';
    case 'rolling':
      return 'Be below the start speed. After the countdown, accelerate through it.';
    case 'braking':
      return 'After the countdown, reach the start speed, then brake. Timing starts as you slow through it.';
  }
}

export const CANCEL_TEXT: Record<CancelReason, string> = {
  user: 'You cancelled the run.',
  gps: 'The run was cancelled because GPS quality dropped.',
  moved: 'The run was cancelled because the car moved before the start.',
  permission: 'The run was cancelled because location access was turned off.',
};

export const INVALID_TEXT: Record<InvalidReason, string> = {
  interrupted: 'The run is invalid: the app was interrupted. Start a new run when ready.',
  'signal-lost': 'The run is invalid: the GPS signal was lost.',
  'low-quality': 'The run is invalid: GPS quality dropped during the run.',
  'permission-revoked': 'The run is invalid: location access was turned off.',
};
