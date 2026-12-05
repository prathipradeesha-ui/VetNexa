import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createUser,
  resetDatabase,
  signedInAgent,
  testApp,
  testPrisma,
  TEST_PASSWORD,
} from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const NEW_PASSWORD = 'Brand9New';

describe('my account', () => {
  it('updates name, phone and town', async () => {
    const user = await createUser('OWNER');
    const agent = await signedInAgent(user.email);

    const res = await agent
      .patch('/api/auth/me')
      .send({ firstName: ' Nimali ', lastName: 'Perera', phone: '0771234567', city: 'Kandy' })
      .expect(200);
    expect(res.body.user).toMatchObject({
      fullName: 'Nimali Perera',
      phone: '0771234567',
      city: 'Kandy',
      mustChangePassword: false,
    });
    expect(res.body.user.passwordHash).toBeUndefined();

    await agent.patch('/api/auth/me').send({ firstName: '', lastName: 'P' }).expect(422);
    await request(testApp())
      .patch('/api/auth/me')
      .send({ firstName: 'A', lastName: 'B' })
      .expect(401);
  });

  it('changes the sign-in email only with the right password, and never to a taken one', async () => {
    const user = await createUser('OWNER');
    const other = await createUser('OWNER');
    const agent = await signedInAgent(user.email);

    const wrong = await agent
      .put('/api/auth/me/email')
      .send({ email: 'new@test.vetnexa.lk', currentPassword: 'Wrong1234' })
      .expect(422);
    expect(wrong.body.error.details[0].field).toBe('currentPassword');

    const taken = await agent
      .put('/api/auth/me/email')
      .send({ email: other.email, currentPassword: TEST_PASSWORD })
      .expect(409);
    expect(taken.body.error.details[0].field).toBe('email');

    const ok = await agent
      .put('/api/auth/me/email')
      .send({ email: 'New@Test.VetNexa.lk', currentPassword: TEST_PASSWORD })
      .expect(200);
    expect(ok.body.user.email).toBe('new@test.vetnexa.lk');

    await request(testApp())
      .post('/api/auth/login')
      .send({ email: 'new@test.vetnexa.lk', password: TEST_PASSWORD })
      .expect(200);
  });

  it('changes the password, keeps this browser signed in and signs out other devices', async () => {
    const user = await createUser('OWNER');
    // Both sessions start in the same second as the change below: they must still end.
    const laptop = await signedInAgent(user.email);
    const phone = await signedInAgent(user.email);

    await laptop
      .put('/api/auth/me/password')
      .send({
        currentPassword: 'Wrong1234',
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
      .expect(422);

    await laptop
      .put('/api/auth/me/password')
      .send({
        currentPassword: TEST_PASSWORD,
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
      .expect(200);

    await laptop.get('/api/auth/me').expect(200); // given a fresh session
    await phone.get('/api/auth/me').expect(401); // the old session no longer works

    const app = testApp();
    await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: NEW_PASSWORD })
      .expect(200);
  });

  it('lets a vet edit their bio and shows it on the clinic page', async () => {
    const clinic = await testPrisma.clinic.create({
      data: {
        name: 'Harbour Vets',
        slug: 'harbour-vets',
        addressLine: '1 Main Street',
        city: 'Colombo',
        district: 'Colombo',
        phone: '0112345678',
        services: [],
        openingHours: {},
      },
    });
    const vet = await createUser('VET', { verifiedVet: true });
    await testPrisma.vetProfile.update({
      where: { userId: vet.id },
      data: { clinicId: clinic.id },
    });
    const agent = await signedInAgent(vet.email);

    const res = await agent
      .put('/api/auth/me/vet-details')
      .send({ specialization: 'Surgery', yearsExperience: '8', bio: 'I love working with cats.' })
      .expect(200);
    expect(res.body.user.vetProfile).toMatchObject({
      specialization: 'Surgery',
      yearsExperience: 8,
      bio: 'I love working with cats.',
    });

    const page = await request(testApp()).get('/api/clinics/harbour-vets').expect(200);
    expect(page.body.clinic.vets[0]).toMatchObject({ bio: 'I love working with cats.' });

    const owner = await signedInAgent((await createUser('OWNER')).email);
    await owner.put('/api/auth/me/vet-details').send({ bio: 'Not a vet' }).expect(403);
  });
});
