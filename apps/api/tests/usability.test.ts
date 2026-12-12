import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createUser, resetDatabase, signedInAgent, testApp, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const survey = (answers: number[], extra: Record<string, unknown> = {}) => ({
  answers,
  role: 'RESCUER',
  device: 'PHONE',
  features: ['emergency', 'rescue'],
  comments: 'The photo check was quick.',
  consent: true,
  ...extra,
});

describe('usability survey', () => {
  it('stores a response with its SUS score, without needing an account', async () => {
    // Best possible answers: agree with odd statements, disagree with even ones.
    await request(testApp())
      .post('/api/usability')
      .send(survey([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]))
      .expect(201);
    const [row] = await testPrisma.usabilityResponse.findMany();
    expect(row).toMatchObject({ role: 'RESCUER', device: 'PHONE', score: 100, userId: null });
  });

  it('refuses incomplete answers or no consent', async () => {
    await request(testApp())
      .post('/api/usability')
      .send(survey([5, 1, 5]))
      .expect(422);
    await request(testApp())
      .post('/api/usability')
      .send(survey([3, 3, 3, 3, 3, 3, 3, 3, 3, 3], { consent: false }))
      .expect(422);
    expect(await testPrisma.usabilityResponse.count()).toBe(0);
  });

  it('gives administrators the average score, grade, per-statement means and comments', async () => {
    const app = testApp();
    await request(app)
      .post('/api/usability')
      .send(survey([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]));
    await request(app)
      .post('/api/usability')
      .send(
        survey([3, 3, 3, 3, 3, 3, 3, 3, 3, 3], { role: 'OWNER', device: 'COMPUTER', comments: '' }),
      );

    const admin = await createUser('ADMIN');
    const res = await (await signedInAgent(admin.email)).get('/api/usability/summary').expect(200);
    expect(res.body.summary).toMatchObject({
      responses: 2,
      meanScore: 75, // (100 + 50) / 2
      medianScore: 75,
      grade: 'Good',
      byRole: { RESCUER: { responses: 1, meanScore: 100 }, OWNER: { responses: 1, meanScore: 50 } },
      byDevice: { PHONE: { responses: 1, meanScore: 100 } },
      features: { emergency: 2, rescue: 2 },
    });
    expect(res.body.summary.questionMeans[0]).toBe(4);
    expect(res.body.summary.comments).toEqual([
      expect.objectContaining({
        comment: 'The photo check was quick.',
        role: 'RESCUER',
        score: 100,
      }),
    ]);
  });

  it('keeps the results for administrators only', async () => {
    const owner = await createUser('OWNER');
    await (await signedInAgent(owner.email)).get('/api/usability/summary').expect(403);
    await request(testApp()).get('/api/usability/summary').expect(401);
  });
});
