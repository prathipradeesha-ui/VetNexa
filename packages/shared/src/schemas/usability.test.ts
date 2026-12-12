import { describe, expect, it } from 'vitest';
import { susGrade, susScore, usabilityResponseSchema } from './usability';

describe('System Usability Scale', () => {
  it('scores ten answers from 0 to 100', () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(() => susScore([3, 3])).toThrow();
  });

  it('names the grade in plain words', () => {
    expect(susGrade(90)).toBe('Excellent');
    expect(susGrade(72.5)).toBe('Good');
    expect(susGrade(68)).toBe('OK');
    expect(susGrade(30)).toBe('Poor');
  });

  it('needs all ten answers and consent', () => {
    const base = { answers: Array(10).fill(3), role: 'OWNER', device: 'PHONE', consent: true };
    expect(usabilityResponseSchema.safeParse(base).success).toBe(true);
    expect(usabilityResponseSchema.safeParse({ ...base, answers: [3] }).success).toBe(false);
    expect(usabilityResponseSchema.safeParse({ ...base, consent: false }).success).toBe(false);
  });
});
