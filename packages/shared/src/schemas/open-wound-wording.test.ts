import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  OPEN_WOUND_UNSURE_FROM,
  openWoundUnsure,
  PHOTO_NOT_CONFIRMED_MARKERS,
  type OpenWoundCheck,
} from './assessment';

const ai = (file: string) =>
  readFileSync(new URL(`../../../../services/ai/vetnexa_ai/${file}`, import.meta.url), 'utf8');

const check = (status: OpenWoundCheck['status'], probability: number | null): OpenWoundCheck => ({
  status,
  probability,
  threshold: 0.5,
  advice: '',
  modelVersion: 'open-wound-test',
  validated: false,
});

describe('open-wound wording shared with the AI service', () => {
  it('uses the same "could not tell" band as the AI service', () => {
    const match = ai('config.py').match(/^OPEN_WOUND_UNSURE_FROM = ([0-9.]+)$/m);
    expect(Number(match?.[1])).toBe(OPEN_WOUND_UNSURE_FROM);
  });

  it('recognises both notes the AI service writes for a wound it could not confirm', () => {
    const triage = ai('triage.py').replace(/"\s+"/g, '').toLowerCase();
    expect(triage).toContain(PHOTO_NOT_CONFIRMED_MARKERS[0]);
    expect(triage).toContain(PHOTO_NOT_CONFIRMED_MARKERS[1]);
    expect(triage).not.toContain('no open wound was clearly seen');
  });
});

describe('openWoundUnsure', () => {
  it('is true only for a "not confirmed" score close to the threshold', () => {
    expect(openWoundUnsure(check('NOT_SEEN', 0.3562))).toBe(true);
    expect(openWoundUnsure(check('NOT_SEEN', 0.4908))).toBe(true);
    expect(openWoundUnsure(check('NOT_SEEN', 0.3))).toBe(true);
    expect(openWoundUnsure(check('NOT_SEEN', 0.29))).toBe(false);
    expect(openWoundUnsure(check('NOT_SEEN', 0.07))).toBe(false);
    expect(openWoundUnsure(check('OPEN_WOUND', 0.9))).toBe(false);
    expect(openWoundUnsure(check('UNFAMILIAR', null))).toBe(false);
    expect(openWoundUnsure(null)).toBe(false);
  });
});
