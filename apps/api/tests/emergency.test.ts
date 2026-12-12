import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiAssessment, AiClient } from '../src/lib/ai-client';
import { createUser, resetDatabase, signedInAgent, testApp, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const assessed: AiAssessment = {
  status: 'ASSESSED',
  predictedClass: 'puncture_wound',
  confidence: 0.77,
  severity: 'MODERATE',
  referToVet: true,
  escalated: false,
  summary: 'The photo most likely shows a puncture wound, such as a bite.',
  guidance: 'Contact a veterinarian within 24 hours.',
  probabilities: { puncture_wound: 0.77, laceration: 0.23 },
  modelVersion: 'test',
  demoModel: true,
  disclaimer: 'Not a diagnosis.',
  quality: { ok: true, problems: [] },
  symptoms: null,
  triage: null,
  ood: null,
};

function fakeAi(answer: Partial<AiAssessment> = {}) {
  return {
    assess: vi.fn(async () => ({ ...assessed, ...answer })),
    health: vi.fn(),
    chat: vi.fn(),
  } satisfies AiClient;
}

const photo = () =>
  sharp({ create: { width: 400, height: 300, channels: 3, background: '#a86b5c' } })
    .jpeg()
    .toBuffer();

const guestReport = {
  species: 'CAT',
  title: 'Kitten trapped in a drain',
  description: 'A small kitten is crying inside the roadside drain and cannot climb out.',
  locationText: 'Galle Road, opposite the post office',
  city: 'Moratuwa',
  urgency: 'HIGH',
  reporterName: 'Kamal',
  contactPhone: '0771234567',
  latitude: 6.773456,
  longitude: 79.882345,
};

describe('emergency wound check without an account', () => {
  it('assesses a photo with symptom answers and stores nothing', async () => {
    const ai = fakeAi();
    const res = await request(testApp({ aiClient: ai }))
      .post('/api/emergency/assess')
      .field('species', 'CAT')
      .field('answers', JSON.stringify({ cause: 'bite_fight', redFlags: [] }))
      .attach('photo', await photo(), 'bite.jpg')
      .expect(200);

    expect(ai.assess).toHaveBeenCalledWith(
      expect.any(Buffer),
      'image/jpeg',
      expect.objectContaining({ species: 'cat', cause: 'bite_fight' }),
    );
    expect(res.body.stored).toBe(false);
    expect(res.body.assessment).toMatchObject({
      species: 'CAT',
      severity: 'MODERATE',
      referToVet: true,
      answers: expect.objectContaining({ cause: 'bite_fight' }),
    });
    // Without triage details from the AI service, the outcome follows the severity.
    expect(res.body.assessment).toMatchObject({
      triage: 'CONSULT',
      triageDetails: null,
      skinCheck: null,
    });
    expect(res.body.assessment).not.toHaveProperty('imageUrl');
    expect(await testPrisma.woundAssessment.count()).toBe(0);
  });

  it('accepts only dogs and cats and requires a photo', async () => {
    const app = testApp({ aiClient: fakeAi() });
    const bird = await request(app)
      .post('/api/emergency/assess')
      .field('species', 'BIRD')
      .attach('photo', await photo(), 'bird.jpg')
      .expect(422);
    expect(bird.body.error.details[0].field).toBe('species');
    await request(app).post('/api/emergency/assess').field('species', 'DOG').expect(422);
  });

  it('asks for a better photo when the quality check fails', async () => {
    const ai = fakeAi({
      status: 'REJECTED_QUALITY',
      predictedClass: null,
      confidence: null,
      quality: { ok: false, problems: ['The photo is blurry.'] },
    });
    const res = await request(testApp({ aiClient: ai }))
      .post('/api/emergency/assess')
      .field('species', 'DOG')
      .attach('photo', await photo(), 'blurry.jpg')
      .expect(422);
    expect(res.body.error).toMatchObject({ code: 'PHOTO_QUALITY' });
  });

  // What the AI service returns for a photo that failed the quality checks when emergency signs
  // were reported: an urgent triage, but no wound type or confidence.
  const urgentWithoutPhoto: Partial<AiAssessment> = {
    status: 'ASSESSED',
    predictedClass: null,
    confidence: null,
    severity: 'SEVERE',
    referToVet: true,
    summary: 'Emergency signs were reported.',
    guidance: 'Contact or go to a veterinary clinic now. The photo was not used: too blurry.',
    probabilities: {},
    quality: { ok: false, problems: ['The photo is blurry.'] },
    symptoms: {
      species: 'dog',
      redFlags: [{ id: 'heavy_bleeding', label: 'Bleeding that does not stop' }],
      risk: 0,
      level: 'urgent',
      rules: [],
      completeness: 0,
      missing: [],
      questionnaireVersion: 'test',
    } as never,
    triage: {
      outcome: 'URGENT',
      label: 'Urgent veterinary attention',
      combinedRisk: null,
      reliability: 0,
      inputs: [],
      overrides: ['Emergency signs were reported, so the result is urgent.'],
      fusion: 'reliability',
    },
  };

  it('returns the urgent result when emergency signs were reported with a blurry photo', async () => {
    const res = await request(testApp({ aiClient: fakeAi(urgentWithoutPhoto) }))
      .post('/api/emergency/assess')
      .field('species', 'DOG')
      .field('answers', JSON.stringify({ redFlags: ['heavy_bleeding'] }))
      .attach('photo', await photo(), 'blurry.jpg')
      .expect(200);
    expect(res.body.stored).toBe(false);
    expect(res.body.assessment).toMatchObject({
      triage: 'URGENT',
      severity: 'SEVERE',
      referToVet: true,
      // Nothing is invented for a photo that was not assessed.
      predictedClass: null,
      confidence: null,
      probabilities: {},
      symptoms: { redFlags: [{ id: 'heavy_bleeding' }] },
    });
    expect(res.body.assessment.guidance).toContain('The photo was not used');
  });

  it('also returns it when the AI marks the photo as rejected but the triage is urgent', async () => {
    const ai = fakeAi({ ...urgentWithoutPhoto, status: 'REJECTED_QUALITY' });
    const res = await request(testApp({ aiClient: ai }))
      .post('/api/emergency/assess')
      .field('species', 'DOG')
      .field('answers', JSON.stringify({ redFlags: ['heavy_bleeding'] }))
      .attach('photo', await photo(), 'blurry.jpg')
      .expect(200);
    expect(res.body.assessment).toMatchObject({ triage: 'URGENT', status: 'UNCERTAIN' });
  });

  it('returns a "see a vet" result from the answers when the photo is blurry', async () => {
    const ai = fakeAi({
      ...urgentWithoutPhoto,
      severity: 'MODERATE',
      summary: 'The photo was not used, so this result is based only on your answers.',
      guidance: 'The photo was not used for this result: The photo is blurry.',
      symptoms: { ...urgentWithoutPhoto.symptoms, redFlags: [], level: 'consult' } as never,
      triage: { ...urgentWithoutPhoto.triage!, outcome: 'CONSULT', overrides: [] },
    });
    const res = await request(testApp({ aiClient: ai }))
      .post('/api/emergency/assess')
      .field('species', 'DOG')
      .field('answers', JSON.stringify({ cause: 'bite_fight' }))
      .attach('photo', await photo(), 'blurry.jpg')
      .expect(200);
    expect(res.body.stored).toBe(false);
    expect(res.body.assessment).toMatchObject({ triage: 'CONSULT', predictedClass: null });
  });

  it('still reports a broken AI answer without emergency signs as unavailable', async () => {
    const ai = fakeAi({ predictedClass: null, confidence: null });
    await request(testApp({ aiClient: ai }))
      .post('/api/emergency/assess')
      .field('species', 'DOG')
      .attach('photo', await photo(), 'wound.jpg')
      .expect(503);
  });
});

describe('emergency rescue report without an account', () => {
  it('creates a report that rescuers can see, with the phone only for the one who takes it on', async () => {
    const res = await request(testApp())
      .post('/api/emergency/rescue')
      .send(guestReport)
      .expect(201);
    expect(res.body.report.reference).toMatch(/^[A-Z0-9]{8}$/);

    const rescuer = await createUser('RESCUER');
    const agent = await signedInAgent(rescuer.email);
    const board = (await agent.get('/api/rescue').expect(200)).body.reports;
    expect(board).toHaveLength(1);
    expect(board[0]).toMatchObject({
      title: 'Kitten trapped in a drain',
      reporter: { name: 'Kamal (no account)', phone: null, isGuest: true, isMe: false },
    });

    const taken = await agent.post(`/api/rescue/${board[0].id}/take-on`).expect(200);
    expect(taken.body.report.reporter.phone).toBe('0771234567');
  });

  it('keeps a wound check attached to the report so rescuers know how urgent it is', async () => {
    await request(testApp())
      .post('/api/emergency/rescue')
      .send({
        ...guestReport,
        woundCheckTriage: 'URGENT',
        woundCheckSummary: 'Urgent veterinary attention. Possible problem: heavily bleeding wound.',
      })
      .expect(201);

    const rescuer = await createUser('RESCUER');
    const agent = await signedInAgent(rescuer.email);
    const [report] = (await agent.get('/api/rescue').expect(200)).body.reports;
    expect(report.woundCheck).toEqual({
      triage: 'URGENT',
      summary: 'Urgent veterinary attention. Possible problem: heavily bleeding wound.',
    });

    // Without a check there is nothing attached, and an unknown outcome is refused.
    await request(testApp())
      .post('/api/emergency/rescue')
      .send({ ...guestReport, woundCheckTriage: 'FINE' })
      .expect(422);
  });

  it('requires a name and a phone so rescuers can call back', async () => {
    const { reporterName: _name, contactPhone: _phone, ...withoutContact } = guestReport;
    const res = await request(testApp()).post('/api/emergency/rescue').send(withoutContact);
    expect(res.status).toBe(422);
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['reporterName', 'contactPhone']));
  });

  it('rejects positions outside Sri Lanka', async () => {
    const res = await request(testApp())
      .post('/api/emergency/rescue')
      .send({ ...guestReport, latitude: 51.5, longitude: -0.12 })
      .expect(422);
    expect(res.body.error.details[0].field).toBe('latitude');
  });
});

describe('rescue location privacy', () => {
  it('shows the exact spot only to the reporter, the assigned rescuer and admins', async () => {
    const owner = await createUser('OWNER');
    const reporter = await signedInAgent(owner.email);
    const created = await reporter
      .post('/api/rescue')
      .send({ ...guestReport, reporterName: undefined })
      .expect(201);
    const id = created.body.report.id;
    expect(created.body.report).toMatchObject({
      latitude: 6.773456,
      longitude: 79.882345,
      locationApproximate: false,
    });

    const rescuerUser = await createUser('RESCUER');
    const rescuer = await signedInAgent(rescuerUser.email);
    const before = (await rescuer.get(`/api/rescue/${id}`).expect(200)).body.report;
    expect(before).toMatchObject({ latitude: 6.77, longitude: 79.88, locationApproximate: true });

    await rescuer.post(`/api/rescue/${id}/take-on`).expect(200);
    const after = (await rescuer.get(`/api/rescue/${id}`).expect(200)).body.report;
    expect(after).toMatchObject({ latitude: 6.773456, locationApproximate: false });

    const admin = await signedInAgent((await createUser('ADMIN')).email);
    expect((await admin.get(`/api/rescue/${id}`).expect(200)).body.report.latitude).toBe(6.773456);
  });
});
