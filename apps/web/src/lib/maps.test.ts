import { describe, expect, it } from 'vitest';
import { isBetterFix, type LiveFix } from './maps';

// Mattakkuliya, Colombo. 0.0001 degrees of latitude is about 11 m.
const fix = (accuracyM: number, at: number, dLat = 0): LiveFix => ({
  position: { lat: 6.9737 + dLat, lng: 79.8706 },
  accuracyM,
  at,
});

describe('choosing between GPS readings', () => {
  it('takes a clearly more accurate reading, even if it barely moved', () => {
    // A rough Wi-Fi estimate first, then the GPS fix a few metres away.
    expect(isBetterFix(fix(1800, 0), fix(12, 2_000, 0.0001))).toBe(true);
  });

  it('ignores a much rougher reading soon after a good GPS fix', () => {
    // The phone briefly falls back to the mobile network, 2 km away.
    expect(isBetterFix(fix(10, 0), fix(2000, 5_000, 0.018))).toBe(false);
  });

  it('accepts a rough reading once the good fix is old, so it cannot get stuck', () => {
    expect(isBetterFix(fix(10, 0), fix(2000, 31_000, 0.018))).toBe(true);
  });

  it('ignores GPS wobble but follows a real move', () => {
    expect(isBetterFix(fix(10, 0), fix(10, 1_000, 0.0001))).toBe(false); // about 11 m
    expect(isBetterFix(fix(10, 0), fix(10, 1_000, 0.0005))).toBe(true); // about 55 m
  });
});
