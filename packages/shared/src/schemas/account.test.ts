import { describe, expect, it } from 'vitest';
import {
  accountDetailsSchema,
  changeEmailSchema,
  changePasswordSchema,
  vetDetailsSchema,
} from './account';

describe('accountDetailsSchema', () => {
  it('trims names and turns blank optional fields into nothing', () => {
    expect(
      accountDetailsSchema.parse({
        firstName: ' Nimali ',
        lastName: 'Perera',
        phone: '',
        city: ' ',
      }),
    ).toEqual({ firstName: 'Nimali', lastName: 'Perera', phone: undefined, city: undefined });
  });

  it('checks the mobile number', () => {
    const result = accountDetailsSchema.safeParse({
      firstName: 'A',
      lastName: 'B',
      phone: '12345',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['phone']);
  });
});

describe('changeEmailSchema', () => {
  it('lower-cases the new email and needs the current password', () => {
    expect(changeEmailSchema.parse({ email: 'New@Example.com', currentPassword: 'x' }).email).toBe(
      'new@example.com',
    );
    expect(
      changeEmailSchema.safeParse({ email: 'new@example.com', currentPassword: '' }).success,
    ).toBe(false);
  });
});

describe('changePasswordSchema', () => {
  const valid = {
    currentPassword: 'Old12345',
    newPassword: 'New12345',
    confirmPassword: 'New12345',
  };

  it('accepts a strong new password that is typed twice', () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a mismatch, a weak password and reusing the current one', () => {
    const mismatch = changePasswordSchema.safeParse({ ...valid, confirmPassword: 'Other123' });
    expect(mismatch.error?.issues[0]?.path).toEqual(['confirmPassword']);

    expect(
      changePasswordSchema.safeParse({ ...valid, newPassword: 'short', confirmPassword: 'short' })
        .success,
    ).toBe(false);

    const same = changePasswordSchema.safeParse({
      currentPassword: 'Same1234',
      newPassword: 'Same1234',
      confirmPassword: 'Same1234',
    });
    expect(same.error?.issues[0]?.path).toEqual(['newPassword']);
  });
});

describe('vetDetailsSchema', () => {
  it('reads years from a form field and allows blanks', () => {
    expect(
      vetDetailsSchema.parse({ specialization: 'Surgery', yearsExperience: '7', bio: '' }),
    ).toEqual({ specialization: 'Surgery', yearsExperience: 7, bio: undefined });
    expect(vetDetailsSchema.parse({ yearsExperience: '' }).yearsExperience).toBeUndefined();
  });

  it('rejects impossible years', () => {
    expect(vetDetailsSchema.safeParse({ yearsExperience: '2.5' }).success).toBe(false);
    expect(vetDetailsSchema.safeParse({ yearsExperience: 99 }).success).toBe(false);
  });
});
