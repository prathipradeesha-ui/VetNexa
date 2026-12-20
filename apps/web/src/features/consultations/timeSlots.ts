import { BOOKING_HOURS } from '@vetnexa/shared';

/** Half-hour slots from 08:00 to 19:30. */
export function timeSlots() {
  const slots: string[] = [];
  for (let minutes = 8 * 60; ; minutes += 30) {
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${minutes % 60 ? '30' : '00'}`;
    slots.push(time);
    if (time === BOOKING_HOURS.last) return slots;
  }
}

/** "14:30" → "2:30 pm". */
export const slotLabel = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h! < 12 ? 'am' : 'pm'}`;
};
