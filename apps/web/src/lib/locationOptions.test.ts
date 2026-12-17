import { describe, expect, it } from 'vitest';
import { locationError, locationOptions } from './maps';

const error = (code: number) =>
  ({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError;

describe('finding the location offline', () => {
  it('asks for a fresh position quickly when online', () => {
    expect(locationOptions(true)).toEqual({
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: 0,
    });
  });

  it('gives GPS longer and accepts a recent position when offline', () => {
    const options = locationOptions(false);
    expect(options.timeout).toBe(60_000);
    expect(options.maximumAge).toBe(5 * 60_000);
  });

  it('explains that offline only GPS can find the phone, and the saved list still works', () => {
    expect(locationError(error(3), false)).toMatch(/No GPS signal yet/);
    expect(locationError(error(2), false)).toMatch(/saved clinic list and call buttons still work/);
    expect(locationError(error(3), true)).toMatch(/took too long/);
    expect(locationError(error(1), false)).toMatch(/permission was declined/);
  });
});
