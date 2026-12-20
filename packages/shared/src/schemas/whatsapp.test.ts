import { describe, expect, it } from 'vitest';
import { consultationRescheduleSchema, isoToColombo } from './consultation';
import { notificationSettingsSchema } from './account';
import { toWhatsAppNumber } from './whatsapp';

describe('toWhatsAppNumber', () => {
  it('turns Sri Lankan mobile numbers into the international form WhatsApp uses', () => {
    expect(toWhatsAppNumber('0771234567')).toBe('94771234567');
    expect(toWhatsAppNumber('+94771234567')).toBe('94771234567');
    expect(toWhatsAppNumber('077 123-4567')).toBe('94771234567');
  });

  it('never guesses a number', () => {
    for (const phone of [null, undefined, '', '0112812236', '077123456', '+447700900123']) {
      expect(toWhatsAppNumber(phone)).toBeNull();
    }
  });
});

describe('notificationSettingsSchema', () => {
  it('accepts email, WhatsApp or both, but not nothing', () => {
    expect(notificationSettingsSchema.safeParse({ emailNotifications: false }).success).toBe(true);
    expect(notificationSettingsSchema.safeParse({ whatsappNotifications: true }).success).toBe(
      true,
    );
    expect(notificationSettingsSchema.safeParse({}).success).toBe(false);
  });
});

describe('consultationRescheduleSchema', () => {
  const day = (offset: number) =>
    isoToColombo(new Date(Date.now() + offset * 86_400_000).toISOString()).date;

  it('uses the booking rules for the new date and time', () => {
    expect(consultationRescheduleSchema.safeParse({ date: day(3), time: '15:00' }).success).toBe(
      true,
    );
    expect(consultationRescheduleSchema.safeParse({ date: day(3), time: '21:00' }).success).toBe(
      false,
    );
    expect(consultationRescheduleSchema.safeParse({ date: day(90), time: '10:00' }).success).toBe(
      false,
    );
  });
});
