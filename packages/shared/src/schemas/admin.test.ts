import { describe, expect, it } from 'vitest';
import { adminUserQuerySchema, clinicFormSchema, temporaryPasswordSchema } from './admin';

const hours = {
  mon: '08:00-20:00',
  tue: '08:00-20:00',
  wed: '08:00-20:00',
  thu: '08:00-20:00',
  fri: '08:00-20:00',
  sat: '00:00-23:59',
  sun: 'Closed',
};

const valid = {
  name: 'Kandy Lake Pet Clinic',
  addressLine: '12 Dalada Veediya',
  city: 'Kandy',
  district: 'Kandy',
  latitude: '',
  longitude: '80.6413',
  phone: '+94812234567',
  email: '',
  website: '',
  services: ['Vaccination', ' Surgery ', 'Vaccination'],
  openingHours: hours,
};

describe('clinicFormSchema', () => {
  it('cleans optional fields, coordinates and duplicate services', () => {
    const data = clinicFormSchema.parse(valid);
    expect(data).toMatchObject({
      latitude: undefined,
      longitude: 80.6413,
      email: undefined,
      website: undefined,
      services: ['Vaccination', 'Surgery'],
      hasEmergency: false,
    });
  });

  it('accepts hours with a break in the day', () => {
    const openingHours = {
      ...hours,
      mon: '09:30-13:30, 17:30-21:30',
      tue: '09:00-12:00,15:00-19:00',
    };
    expect(clinicFormSchema.safeParse({ ...valid, openingHours }).success).toBe(true);
  });

  it('rejects break hours that overlap or are out of order', () => {
    const result = clinicFormSchema.safeParse({
      ...valid,
      openingHours: { ...hours, mon: '09:00-14:00, 13:00-18:00', tue: '16:00-20:00, 09:00-12:00' },
    });
    const fields = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(fields).toEqual(['openingHours.mon', 'openingHours.tue']);
  });

  it('rejects bad hours, phone numbers, websites and coordinates outside Sri Lanka', () => {
    const result = clinicFormSchema.safeParse({
      ...valid,
      phone: '12345',
      website: 'ftp://example.lk',
      latitude: '51.5',
      openingHours: { ...hours, mon: '9-5', tue: '18:00-09:00' },
    });
    const fields = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(fields).toEqual(
      expect.arrayContaining([
        'phone',
        'website',
        'latitude',
        'openingHours.mon',
        'openingHours.tue',
      ]),
    );
  });
});

describe('adminUserQuerySchema', () => {
  it('treats empty filters as "any" and defaults to page 1', () => {
    expect(adminUserQuerySchema.parse({ q: ' ', role: '', status: '' })).toEqual({
      q: undefined,
      role: undefined,
      status: undefined,
      page: 1,
    });
  });
});

describe('temporaryPasswordSchema', () => {
  const valid = {
    identityCheck: 'PHONE_CALLBACK',
    note: 'Rang 0771234567 on file; she confirmed her pets’ names.',
    identityConfirmed: true,
  };

  it('accepts a recorded identity check', () => {
    expect(temporaryPasswordSchema.safeParse(valid).success).toBe(true);
  });

  it('refuses a reset without a method, a real note or the confirmation', () => {
    const noMethod = temporaryPasswordSchema.safeParse({ ...valid, identityCheck: undefined });
    expect(noMethod.error?.issues[0]?.path).toEqual(['identityCheck']);
    const command = temporaryPasswordSchema.safeParse({ ...valid, identityCheck: 'COMMAND_LINE' });
    expect(command.success).toBe(false); // the command line is not an option for admins
    expect(temporaryPasswordSchema.safeParse({ ...valid, note: 'ok' }).success).toBe(false);
    const unconfirmed = temporaryPasswordSchema.safeParse({ ...valid, identityConfirmed: false });
    expect(unconfirmed.error?.issues[0]?.path).toEqual(['identityConfirmed']);
  });
});
