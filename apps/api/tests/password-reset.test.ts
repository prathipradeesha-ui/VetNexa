import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env';
import { runSetPassword } from '../src/modules/auth/set-password-command';
import { createSessionToken, SESSION_COOKIE } from '../src/modules/auth/session';
import { createUser, resetDatabase, signedInAgent, testApp, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const NEW_PASSWORD = 'Brand9New';
const TEMPORARY = /^([A-Z][a-z][2-9][a-z]-){2}[A-Z][a-z][2-9][a-z]$/;

const phoneCheck = {
  identityCheck: 'PHONE_CALLBACK',
  note: 'Rang 0771234567 on file; confirmed pet names and city.',
  identityConfirmed: true,
};
const inPersonCheck = {
  identityCheck: 'IN_PERSON',
  note: 'Came to the office; national ID matched the account name.',
  identityConfirmed: true,
};

async function ownerWithPhone() {
  const user = await createUser('OWNER');
  return testPrisma.user.update({ where: { id: user.id }, data: { phone: '0771234567' } });
}

async function adminAgent() {
  const admin = await createUser('ADMIN');
  return { admin, agent: await signedInAgent(admin.email) };
}

/** Resets the user's password as an admin and signs in with the temporary one. */
async function signedInWithTemporaryPassword() {
  const { agent: admin } = await adminAgent();
  const user = await ownerWithPhone();
  const res = await admin
    .post(`/api/admin/users/${user.id}/temporary-password`)
    .send(phoneCheck)
    .expect(200);
  const temporary: string = res.body.temporaryPassword;
  const agent = request.agent(testApp());
  const login = await agent
    .post('/api/auth/login')
    .send({ email: user.email, password: temporary })
    .expect(200);
  expect(login.body.user.mustChangePassword).toBe(true);
  return { user, agent, temporary };
}

const cookieFor = (token: string) => `${SESSION_COOKIE}=${token}`;

describe('admin temporary password: identity check first', () => {
  it('refuses to issue one without a recorded identity check', async () => {
    const { agent } = await adminAgent();
    const user = await ownerWithPhone();
    const url = `/api/admin/users/${user.id}/temporary-password`;

    await agent.post(url).send({}).expect(422);
    await agent
      .post(url)
      .send({ ...phoneCheck, identityConfirmed: false })
      .expect(422);
    await agent
      .post(url)
      .send({ ...phoneCheck, note: 'ok' })
      .expect(422);
    // The command-line method is not something an admin can claim through the API.
    await agent
      .post(url)
      .send({ ...phoneCheck, identityCheck: 'COMMAND_LINE' })
      .expect(422);

    const unchanged = await testPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(unchanged.mustChangePassword).toBe(false);
    expect(unchanged.sessionVersion).toBe(0);
    expect(await testPrisma.passwordReset.count()).toBe(0);
  });

  it('only accepts a call-back when the account has a mobile number to call', async () => {
    const { agent } = await adminAgent();
    const noPhone = await createUser('OWNER');
    const res = await agent
      .post(`/api/admin/users/${noPhone.id}/temporary-password`)
      .send(phoneCheck)
      .expect(422);
    expect(res.body.error.details[0].field).toBe('identityCheck');

    await agent
      .post(`/api/admin/users/${noPhone.id}/temporary-password`)
      .send(inPersonCheck)
      .expect(200);
  });

  it('logs who issued it, how identity was checked and the note, never the password', async () => {
    const { admin, agent } = await adminAgent();
    const user = await ownerWithPhone();
    const res = await agent
      .post(`/api/admin/users/${user.id}/temporary-password`)
      .send(phoneCheck)
      .expect(200);
    expect(res.body.temporaryPassword).toMatch(TEMPORARY);
    expect(res.headers['cache-control']).toBe('no-store');

    const [log] = await testPrisma.passwordReset.findMany();
    expect(log).toMatchObject({
      userId: user.id,
      adminId: admin.id,
      identityCheck: 'PHONE_CALLBACK',
      note: phoneCheck.note,
    });
    expect(JSON.stringify(log)).not.toContain(res.body.temporaryPassword);
  });

  it('is for administrators only, and not for admin accounts or yourself', async () => {
    const { admin, agent } = await adminAgent();
    const otherAdmin = await createUser('ADMIN');
    const owner = await ownerWithPhone();
    const ownerAgent = await signedInAgent(owner.email);

    await ownerAgent
      .post(`/api/admin/users/${owner.id}/temporary-password`)
      .send(phoneCheck)
      .expect(403);
    await agent
      .post(`/api/admin/users/${admin.id}/temporary-password`)
      .send(inPersonCheck)
      .expect(403);
    await agent
      .post(`/api/admin/users/${otherAdmin.id}/temporary-password`)
      .send(inPersonCheck)
      .expect(403);
    await agent.post('/api/admin/users/nobody/temporary-password').send(inPersonCheck).expect(404);
  });
});

describe('sessions end on a reset or password change, even in the same second', () => {
  it('ends a session made moments before an admin reset', async () => {
    const { agent: admin } = await adminAgent();
    const user = await ownerWithPhone();
    const before = await signedInAgent(user.email); // same second as the reset below
    await before.get('/api/pets').expect(200);

    await admin.post(`/api/admin/users/${user.id}/temporary-password`).send(phoneCheck).expect(200);

    await before.get('/api/auth/me').expect(401);
    await before.get('/api/pets').expect(401);
  });

  it('refuses old, older-format and made-up session tokens after a reset', async () => {
    const { user } = await signedInWithTemporaryPassword();
    const app = testApp();
    const version = (await testPrisma.user.findUniqueOrThrow({ where: { id: user.id } }))
      .sessionVersion;
    expect(version).toBe(1);

    // A token from before the reset (version 0).
    const old = createSessionToken({ sub: user.id, role: 'OWNER', sv: 0 });
    await request(app).get('/api/auth/me').set('Cookie', cookieFor(old)).expect(401);

    // A token from before session versions existed (no "sv" at all).
    const legacy = jwt.sign({ sub: user.id, role: 'OWNER' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer: 'vetnexa-api',
    });
    await request(app).get('/api/auth/me').set('Cookie', cookieFor(legacy)).expect(401);

    // A version from the future is not accepted either: it must match exactly.
    const future = createSessionToken({ sub: user.id, role: 'OWNER', sv: version + 5 });
    await request(app).get('/api/auth/me').set('Cookie', cookieFor(future)).expect(401);
  });

  it('ends every other session when the user changes their own password', async () => {
    const user = await createUser('OWNER');
    const laptop = await signedInAgent(user.email);
    const phone = await signedInAgent(user.email);
    const tablet = await signedInAgent(user.email);

    await laptop
      .put('/api/auth/me/password')
      .send({
        currentPassword: 'Password123',
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
      .expect(200);

    await laptop.get('/api/pets').expect(200);
    await phone.get('/api/pets').expect(401);
    await tablet.get('/api/pets').expect(401);
  });
});

describe('a temporary password unlocks nothing but choosing a new one', () => {
  it('blocks protected API routes when the website is bypassed', async () => {
    const { agent } = await signedInWithTemporaryPassword();

    const blocked: [method: 'get' | 'post' | 'patch' | 'put', url: string, body?: object][] = [
      ['get', '/api/pets'],
      ['post', '/api/pets', { name: 'Coco', species: 'DOG' }],
      ['get', '/api/consultations'],
      ['get', '/api/reminders'],
      ['get', '/api/assessments'],
      ['get', '/api/adoption/applications/mine'],
      ['get', '/api/rescue'],
      ['patch', '/api/auth/me', { firstName: 'A', lastName: 'B' }],
      ['put', '/api/auth/me/email', { email: 'new@test.vetnexa.lk', currentPassword: 'x' }],
    ];
    for (const [method, url, body] of blocked) {
      const res = await agent[method](url).send(body ?? {});
      expect(res.status, `${method.toUpperCase()} ${url}`).toBe(403);
      expect(res.body.error.code, `${method.toUpperCase()} ${url}`).toBe(
        'PASSWORD_CHANGE_REQUIRED',
      );
    }
  });

  it('allows reading the account, public pages, signing out and changing the password', async () => {
    const { agent, temporary } = await signedInWithTemporaryPassword();

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.mustChangePassword).toBe(true);
    await agent.get('/api/clinics').expect(200); // public pages still work

    const changed = await agent
      .put('/api/auth/me/password')
      .send({
        currentPassword: temporary,
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
      .expect(200);
    expect(changed.body.user.mustChangePassword).toBe(false);

    // Now everything opens up again, with the fresh session from the password change.
    await agent.get('/api/pets').expect(200);
    await agent.patch('/api/auth/me').send({ firstName: 'Nimali', lastName: 'P' }).expect(200);

    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('lets a user with a temporary password sign out', async () => {
    const { agent } = await signedInWithTemporaryPassword();
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });
});

describe('set-password command', () => {
  it('explains itself and refuses unclear input', async () => {
    const help = await runSetPassword(testPrisma, ['--help']);
    expect(help.exitCode).toBe(0);
    expect(help.output.join('\n')).toMatch(/^Usage: set-password <email>/);

    expect((await runSetPassword(testPrisma, [])).exitCode).toBe(2);
    expect((await runSetPassword(testPrisma, ['not-an-email'])).exitCode).toBe(2);
    expect((await runSetPassword(testPrisma, ['a@test.vetnexa.lk', '--force'])).exitCode).toBe(2);
    expect((await runSetPassword(testPrisma, ['a@test.vetnexa.lk', '--note'])).exitCode).toBe(2);

    const missing = await runSetPassword(testPrisma, ['nobody@test.vetnexa.lk']);
    expect(missing).toEqual({ exitCode: 1, output: ['No account uses nobody@test.vetnexa.lk.'] });
  });

  it('never accepts a password typed on the command line', async () => {
    const user = await createUser('OWNER');
    const result = await runSetPassword(testPrisma, [user.email, 'MyChosen123']);
    expect(result.exitCode).toBe(2);
    expect(result.output[0]).toMatch(/Passwords are never typed on the command line/);
    const unchanged = await testPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(unchanged.sessionVersion).toBe(0);
  });

  it('works exactly like an admin reset: temporary, logged, sessions ended', async () => {
    const user = await createUser('OWNER');
    const session = await signedInAgent(user.email);

    const result = await runSetPassword(testPrisma, [
      user.email.toUpperCase(),
      '--note',
      'Demo account password forgotten before the viva.',
    ]);
    expect(result.exitCode).toBe(0);
    const temporary = result.output[0]!.split(': ')[1]!;
    expect(temporary).toMatch(TEMPORARY);

    await session.get('/api/auth/me').expect(401);
    const [log] = await testPrisma.passwordReset.findMany();
    expect(log).toMatchObject({
      userId: user.id,
      adminId: null,
      identityCheck: 'COMMAND_LINE',
      note: 'Demo account password forgotten before the viva.',
    });

    const agent = request.agent(testApp());
    const login = await agent
      .post('/api/auth/login')
      .send({ email: user.email, password: temporary })
      .expect(200);
    expect(login.body.user.mustChangePassword).toBe(true);
    await agent.get('/api/pets').expect(403);
  });

  it('warns when the account is suspended', async () => {
    const user = await createUser('OWNER', { suspended: true });
    const result = await runSetPassword(testPrisma, [user.email]);
    expect(result.exitCode).toBe(0);
    expect(result.output.at(-1)).toMatch(/suspended/);
  });
});
