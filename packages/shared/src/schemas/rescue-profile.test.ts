import { describe, expect, it } from 'vitest';
import { rescueProfileSchema, rescueReviewReportSchema } from './rescue-profile';

describe('rescueProfileSchema', () => {
  it('needs only the organisation name and turns blank fields into nothing', () => {
    expect(
      rescueProfileSchema.parse({
        orgName: '  Paws of Colombo ',
        about: '',
        phone: '',
        website: '',
        city: ' ',
      }),
    ).toEqual({ orgName: 'Paws of Colombo' });
  });

  it('checks the phone number and web address', () => {
    const result = rescueProfileSchema.safeParse({
      orgName: 'Paws',
      phone: '12345',
      website: 'paws dot lk',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(['phone', 'website']);
  });

  it('accepts a full profile', () => {
    expect(
      rescueProfileSchema.parse({
        orgName: 'Paws',
        phone: '0771234567',
        website: 'https://paws.example.lk',
      }).website,
    ).toBe('https://paws.example.lk');
  });
});

describe('rescueReviewReportSchema', () => {
  it('makes the reason optional', () => {
    expect(rescueReviewReportSchema.parse({})).toEqual({ reason: undefined });
  });
});
