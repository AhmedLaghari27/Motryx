import { POLL_SPEEDS } from '@/core/obd/polling/pollConfig';
import { HELP_TOPICS } from '@/features/settings/helpContent';
import { PRIVACY_ITEMS } from '@/features/settings/privacyContent';
import { APP_VERSION } from '@/features/settings/appInfo';

describe('settings content', () => {
  it('keeps every polling preset within safe limits and ordered', () => {
    for (const p of Object.values(POLL_SPEEDS)) {
      expect(p.fast).toBeGreaterThanOrEqual(150);
      expect(p.fast).toBeLessThan(p.normal);
      expect(p.normal).toBeLessThan(p.slow);
    }
    expect(POLL_SPEEDS.gentle.fast).toBeGreaterThan(POLL_SPEEDS.normal.fast);
    expect(POLL_SPEEDS.fast.fast).toBeLessThan(POLL_SPEEDS.normal.fast);
  });
  it('has help and privacy text with unique ids and a version', () => {
    expect(new Set(HELP_TOPICS.map((t) => t.id)).size).toBe(HELP_TOPICS.length);
    expect(HELP_TOPICS.every((t) => t.steps.length > 0)).toBe(true);
    expect(PRIVACY_ITEMS.length).toBeGreaterThan(3);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});
