import { createHmac } from 'node:crypto';
import { isoToColombo } from '@vetnexa/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryMailer } from '../src/lib/mailer';
import {
  cloudApiWhatsApp,
  WhatsAppError,
  type WhatsAppClient,
  type WhatsAppTemplateMessage,
} from '../src/lib/whatsapp';
import { MAX_ATTEMPTS, whatsAppOutbox } from '../src/modules/notifications/whatsapp';
import { createUser, resetDatabase, signedInAgent, testApp, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const colomboDay = (offset: number) =>
  isoToColombo(new Date(Date.now() + offset * 86_400_000).toISOString()).date;

type FakeWhatsApp = WhatsAppClient & { sent: WhatsAppTemplateMessage[] };

/**
 * A pretend WhatsApp client for tests only: it records what would be sent and answers like the
 * Cloud API does. The real app never uses it, so no test result stands for a real delivery.
 */
function fakeWhatsApp(
  answer: (message: WhatsAppTemplateMessage) => Promise<{ messageId: string }> = async () => ({
    messageId: `wamid.test-${Math.random().toString(36).slice(2)}`,
  }),
  configured = true,
): FakeWhatsApp {
  const sent: WhatsAppTemplateMessage[] = [];
  return {
    configured,
    sent,
    async sendTemplate(message) {
      sent.push(message);
      return answer(message);
    },
  };
}

async function setup(
  options: {
    optIn?: boolean;
    phone?: string | null;
    whatsapp?: FakeWhatsApp;
  } = {},
) {
  const mailer = memoryMailer();
  const whatsapp = options.whatsapp ?? fakeWhatsApp();
  const owner = await createUser('OWNER');
  await testPrisma.user.update({
    where: { id: owner.id },
    data: {
      firstName: 'Nimali',
      phone: options.phone === undefined ? '0771234567' : options.phone,
      whatsappNotifications: options.optIn ?? true,
    },
  });
  const vet = await createUser('VET', { verifiedVet: true });
  await testPrisma.user.update({
    where: { id: vet.id },
    data: { firstName: 'Ruwan', lastName: 'Senanayake' },
  });
  const pet = await testPrisma.pet.create({
    data: { ownerId: owner.id, name: 'Rocky', species: 'DOG' },
  });
  const deps = { mailer, whatsapp };
  return {
    mailer,
    whatsapp,
    owner,
    vet,
    pet,
    ownerAgent: await signedInAgent(owner.email, deps),
    vetAgent: await signedInAgent(vet.email, deps),
  };
}

async function bookAndConfirm(
  ctx: Awaited<ReturnType<typeof setup>>,
  confirm = true,
  time = '10:30',
) {
  const created = await ctx.ownerAgent
    .post('/api/consultations')
    .send({
      petId: ctx.pet.id,
      vetId: ctx.vet.id,
      type: 'IN_PERSON',
      date: colomboDay(3),
      time,
      reason: 'Limping on the right leg since yesterday.',
    })
    .expect(201);
  const id = created.body.consultation.id as string;
  if (confirm) {
    await ctx.vetAgent
      .patch(`/api/consultations/${id}/status`)
      .send({ status: 'CONFIRMED' })
      .expect(200);
  }
  return id;
}

const messagesFor = (consultationId: string) =>
  testPrisma.whatsAppMessage.findMany({ where: { consultationId }, orderBy: { createdAt: 'asc' } });

describe('WhatsApp opt-in', () => {
  it('is off by default and can be switched on and off on its own', async () => {
    const owner = await createUser('OWNER');
    const agent = await signedInAgent(owner.email);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.whatsappNotifications).toBe(false);

    const on = await agent
      .put('/api/auth/me/notifications')
      .send({ whatsappNotifications: true })
      .expect(200);
    expect(on.body.user).toMatchObject({ whatsappNotifications: true, emailNotifications: true });

    const emailOff = await agent
      .put('/api/auth/me/notifications')
      .send({ emailNotifications: false })
      .expect(200);
    expect(emailOff.body.user).toMatchObject({
      whatsappNotifications: true,
      emailNotifications: false,
    });

    await agent.put('/api/auth/me/notifications').send({}).expect(422);
  });
});

describe('WhatsApp consultation messages', () => {
  it('sends the owner a confirmation to their registered number when the vet confirms', async () => {
    const ctx = await setup();
    const id = await bookAndConfirm(ctx);

    await vi.waitFor(async () => expect((await messagesFor(id))[0]?.status).toBe('SENT'));
    const [message] = await messagesFor(id);
    expect(message).toMatchObject({
      kind: 'CONFIRMED',
      toPhone: '94771234567',
      templateName: 'vetnexa_consultation_confirmed',
      attempts: 1,
    });
    expect(message!.providerMessageId).toMatch(/^wamid\./);
    expect(ctx.whatsapp.sent).toHaveLength(1);
    expect(ctx.whatsapp.sent[0]).toMatchObject({ to: '94771234567', language: 'en' });
    expect(ctx.whatsapp.sent[0]!.params.slice(0, 4)).toEqual([
      'Nimali',
      'Rocky',
      'visit in person',
      'Dr Ruwan Senanayake',
    ]);
    expect(ctx.whatsapp.sent[0]!.params[4]).toContain('10:30 am');

    // Both people see the status; "sent" never claims the message reached the phone.
    const seen = await ctx.ownerAgent.get(`/api/consultations/${id}`).expect(200);
    expect(seen.body.consultation.whatsapp).toEqual([
      expect.objectContaining({ kind: 'CONFIRMED', status: 'SENT', detail: null }),
    ]);
    // The email to the owner still goes out as before.
    await vi.waitFor(() =>
      expect(ctx.mailer.sent.some((mail) => mail.subject.startsWith('Confirmed:'))).toBe(true),
    );
  });

  it('sends nothing on WhatsApp to an owner who has not switched it on', async () => {
    const ctx = await setup({ optIn: false });
    const id = await bookAndConfirm(ctx);
    await vi.waitFor(() => expect(ctx.mailer.sent).toHaveLength(2));
    expect(await messagesFor(id)).toEqual([]);
    expect(ctx.whatsapp.sent).toEqual([]);
  });

  it('records the message as not sent when there is no valid mobile number', async () => {
    const ctx = await setup({ phone: null });
    const id = await bookAndConfirm(ctx);
    await vi.waitFor(async () => expect(await messagesFor(id)).toHaveLength(1));
    expect((await messagesFor(id))[0]).toMatchObject({
      status: 'SKIPPED',
      errorMessage: 'There is no valid Sri Lankan mobile number on the owner’s account.',
    });
    expect(ctx.whatsapp.sent).toEqual([]);
  });

  it('records the message as not sent when WhatsApp is not set up on the server', async () => {
    const ctx = await setup({ whatsapp: fakeWhatsApp(undefined, false) });
    const id = await bookAndConfirm(ctx);
    await vi.waitFor(async () => expect(await messagesFor(id)).toHaveLength(1));
    expect((await messagesFor(id))[0]).toMatchObject({
      status: 'SKIPPED',
      errorMessage: 'WhatsApp messages are not set up on this server.',
    });
  });

  it('tells the owner when the vet cancels, and confirms it when the owner cancels', async () => {
    const ctx = await setup();
    const byVet = await bookAndConfirm(ctx);
    await ctx.vetAgent
      .patch(`/api/consultations/${byVet}/status`)
      .send({ status: 'CANCELLED', note: 'The clinic is closed that day.' })
      .expect(200);
    await vi.waitFor(async () => expect(await messagesFor(byVet)).toHaveLength(2));
    await vi.waitFor(async () => expect((await messagesFor(byVet))[1]!.status).toBe('SENT'));
    const vetCancelled = (await messagesFor(byVet))[1]!;
    expect(vetCancelled.kind).toBe('CANCELLED');
    expect((vetCancelled.params as string[]).at(-1)).toBe('the veterinarian');

    const byOwner = await bookAndConfirm(ctx, false);
    await ctx.ownerAgent
      .patch(`/api/consultations/${byOwner}/status`)
      .send({ status: 'CANCELLED' })
      .expect(200);
    await vi.waitFor(async () => expect(await messagesFor(byOwner)).toHaveLength(1));
    expect(((await messagesFor(byOwner))[0]!.params as string[]).at(-1)).toBe('you');
  });
});

describe('rescheduling', () => {
  it('lets the vet move the appointment and tells the owner by email and WhatsApp', async () => {
    const ctx = await setup();
    const id = await bookAndConfirm(ctx);
    const moved = await ctx.vetAgent
      .patch(`/api/consultations/${id}/schedule`)
      .send({ date: colomboDay(4), time: '15:00' })
      .expect(200);
    expect(moved.body.consultation.status).toBe('CONFIRMED');
    expect(isoToColombo(moved.body.consultation.scheduledAt)).toEqual({
      date: colomboDay(4),
      time: '15:00',
    });

    await vi.waitFor(async () => expect(await messagesFor(id)).toHaveLength(2));
    await vi.waitFor(async () => expect((await messagesFor(id))[1]!.status).toBe('SENT'));
    const rescheduled = (await messagesFor(id))[1]!;
    expect(rescheduled).toMatchObject({
      kind: 'RESCHEDULED',
      templateName: 'vetnexa_consultation_rescheduled',
    });
    expect((rescheduled.params as string[])[3]).toContain('3:00 pm');
    await vi.waitFor(() =>
      expect(ctx.mailer.sent.find((mail) => mail.subject.startsWith('New time:'))).toBeDefined(),
    );
    const email = ctx.mailer.sent.find((mail) => mail.subject.startsWith('New time:'))!;
    expect(email.to).toBe(ctx.owner.email);
    expect(email.text).toContain('Before:');
  });

  it('keeps the booking rules: vets only, a different time, and no clash', async () => {
    const ctx = await setup();
    const id = await bookAndConfirm(ctx);
    const current = isoToColombo(
      (
        await testPrisma.consultation.findUniqueOrThrow({ where: { id } })
      ).scheduledAt.toISOString(),
    );

    await ctx.ownerAgent
      .patch(`/api/consultations/${id}/schedule`)
      .send({ date: colomboDay(4), time: '15:00' })
      .expect(403);
    await ctx.vetAgent.patch(`/api/consultations/${id}/schedule`).send(current).expect(422);
    await ctx.vetAgent
      .patch(`/api/consultations/${id}/schedule`)
      .send({ date: colomboDay(4), time: '21:00' })
      .expect(422);

    const other = await bookAndConfirm(ctx, true, '12:00');
    await ctx.vetAgent
      .patch(`/api/consultations/${other}/schedule`)
      .send({ date: colomboDay(5), time: '09:00' })
      .expect(200);
    const clash = await ctx.vetAgent
      .patch(`/api/consultations/${id}/schedule`)
      .send({ date: colomboDay(5), time: '09:00' })
      .expect(409);
    expect(clash.body.error.message).toMatch(/already have an appointment/);

    await ctx.vetAgent
      .patch(`/api/consultations/${id}/status`)
      .send({ status: 'CANCELLED' })
      .expect(200);
    await ctx.vetAgent
      .patch(`/api/consultations/${id}/schedule`)
      .send({ date: colomboDay(6), time: '09:00' })
      .expect(409);
  });
});

describe('sending, retries and failures', () => {
  /** A consultation with one waiting message, written straight to the outbox. */
  async function queued(client: FakeWhatsApp) {
    const ctx = await setup({ whatsapp: client });
    const id = await bookAndConfirm(ctx, false);
    const outbox = whatsAppOutbox(testPrisma, client);
    await testPrisma.consultation.update({ where: { id }, data: { status: 'CONFIRMED' } });
    const message = await outbox.enqueue(id, 'CONFIRMED');
    return { outbox, message: message! };
  }

  it('tries again later after a temporary problem, then sends', async () => {
    let calls = 0;
    const client = fakeWhatsApp(async () => {
      calls += 1;
      if (calls === 1) throw new WhatsAppError('Rate limit hit', '130429', true);
      return { messageId: 'wamid.second-try' };
    });
    const { outbox, message } = await queued(client);
    const now = new Date();

    expect(await outbox.processDue(now)).toMatchObject({ retrying: 1, sent: 0 });
    let row = await testPrisma.whatsAppMessage.findUniqueOrThrow({ where: { id: message.id } });
    expect(row).toMatchObject({ status: 'QUEUED', attempts: 1, errorCode: '130429' });
    expect(row.errorMessage).toBe('Will try again: Rate limit hit');
    expect(row.nextAttemptAt.getTime()).toBe(now.getTime() + 60_000);

    // Not due yet: nothing happens.
    expect(await outbox.processDue(now)).toMatchObject({ sent: 0, retrying: 0 });
    expect(await outbox.processDue(new Date(now.getTime() + 61_000))).toMatchObject({ sent: 1 });
    row = await testPrisma.whatsAppMessage.findUniqueOrThrow({ where: { id: message.id } });
    expect(row).toMatchObject({
      status: 'SENT',
      attempts: 2,
      providerMessageId: 'wamid.second-try',
      errorMessage: null,
    });
  });

  it('marks a message as failed straight away when the problem will not pass', async () => {
    const client = fakeWhatsApp(async () => {
      throw new WhatsAppError('Recipient phone number not in allowed list', '131030', false);
    });
    const { outbox, message } = await queued(client);
    expect(await outbox.processDue()).toMatchObject({ failed: 1 });
    expect(
      await testPrisma.whatsAppMessage.findUniqueOrThrow({ where: { id: message.id } }),
    ).toMatchObject({
      status: 'FAILED',
      errorCode: '131030',
      errorMessage: 'Recipient phone number not in allowed list',
      providerMessageId: null,
    });
  });

  it(`gives up after ${MAX_ATTEMPTS} temporary failures`, async () => {
    const client = fakeWhatsApp(async () => {
      throw new WhatsAppError('Service unavailable', '131016', true);
    });
    const { outbox, message } = await queued(client);
    let now = Date.now();
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      await outbox.processDue(new Date(now));
      now += 2 * 60 * 60 * 1000;
    }
    expect(client.sent).toHaveLength(MAX_ATTEMPTS);
    expect(
      await testPrisma.whatsAppMessage.findUniqueOrThrow({ where: { id: message.id } }),
    ).toMatchObject({ status: 'FAILED', attempts: MAX_ATTEMPTS, errorCode: '131016' });
  });

  it('never sends the same message twice', async () => {
    const client = fakeWhatsApp();
    const { outbox, message } = await queued(client);
    expect(await outbox.enqueue(message.consultationId, 'CONFIRMED')).toBeNull();
    await Promise.all([outbox.processDue(), outbox.processDue()]);
    expect(client.sent).toHaveLength(1);
  });

  it('marks a message interrupted by a restart as failed instead of sending it again', async () => {
    const client = fakeWhatsApp();
    const { outbox, message } = await queued(client);
    const longAgo = new Date(Date.now() - 10 * 60 * 1000);
    await testPrisma.$executeRaw`UPDATE WhatsAppMessage SET status = 'SENDING', updatedAt = ${longAgo} WHERE id = ${message.id}`;
    expect(await outbox.recoverInterrupted()).toBe(1);
    expect(
      await testPrisma.whatsAppMessage.findUniqueOrThrow({ where: { id: message.id } }),
    ).toMatchObject({ status: 'FAILED', errorCode: 'INTERRUPTED' });
    await outbox.processDue();
    expect(client.sent).toEqual([]);
  });
});

describe('reminders', () => {
  async function confirmedSoon(hoursAhead: number) {
    const client = fakeWhatsApp();
    const ctx = await setup({ whatsapp: client });
    const consultation = await testPrisma.consultation.create({
      data: {
        petId: ctx.pet.id,
        ownerId: ctx.owner.id,
        vetId: ctx.vet.id,
        status: 'CONFIRMED',
        scheduledAt: new Date(Date.now() + hoursAhead * 60 * 60 * 1000),
        reason: 'Vaccination booster.',
      },
    });
    return { client, consultation, outbox: whatsAppOutbox(testPrisma, client) };
  }

  it('queues one reminder within 24 hours of a confirmed appointment and sends it', async () => {
    const { client, consultation, outbox } = await confirmedSoon(3);
    expect(await outbox.queueReminders()).toBe(1);
    expect(await outbox.queueReminders()).toBe(0);
    expect(await outbox.processDue()).toMatchObject({ sent: 1 });
    expect(client.sent[0]!.template).toBe('vetnexa_consultation_reminder');
    expect(await messagesFor(consultation.id)).toEqual([
      expect.objectContaining({ kind: 'REMINDER', status: 'SENT' }),
    ]);
  });

  it('waits until the appointment is within the reminder window', async () => {
    const { outbox } = await confirmedSoon(30);
    expect(await outbox.queueReminders()).toBe(0);
  });

  it('does not send a reminder for an appointment that was cancelled or moved', async () => {
    const { client, consultation, outbox } = await confirmedSoon(3);
    await outbox.queueReminders();
    await testPrisma.consultation.update({
      where: { id: consultation.id },
      data: { status: 'CANCELLED' },
    });
    expect(await outbox.processDue()).toMatchObject({ skipped: 1 });
    expect(client.sent).toEqual([]);
    expect((await messagesFor(consultation.id))[0]).toMatchObject({ status: 'SKIPPED' });
  });

  it('sends a new reminder for the new time after rescheduling', async () => {
    const { consultation, outbox } = await confirmedSoon(3);
    await outbox.queueReminders();
    await outbox.processDue();
    await testPrisma.consultation.update({
      where: { id: consultation.id },
      data: { scheduledAt: new Date(Date.now() + 5 * 60 * 60 * 1000) },
    });
    expect(await outbox.queueReminders()).toBe(1);
  });
});

describe('delivery reports (webhook)', () => {
  const settings = { verifyToken: 'verify-token-for-tests', appSecret: 'app-secret-for-tests-123' };
  const sign = (body: string, secret = settings.appSecret) =>
    `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  const report = (id: string, status: string, extra: object = {}) =>
    JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        { changes: [{ value: { statuses: [{ id, status, timestamp: '1766300000', ...extra }] } }] },
      ],
    });

  async function sentMessage() {
    const client = fakeWhatsApp(async () => ({ messageId: 'wamid.delivery-test' }));
    const ctx = await setup({ whatsapp: client });
    const id = await bookAndConfirm(ctx);
    await vi.waitFor(async () => expect((await messagesFor(id))[0]?.status).toBe('SENT'));
    const app = testApp({ whatsapp: client, whatsappWebhook: settings });
    const post = (body: string, signature = sign(body)) =>
      request(app)
        .post('/api/webhooks/whatsapp')
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', signature)
        .send(body);
    return { id, app, post };
  }

  it('answers Meta’s webhook check only with the right verify token', async () => {
    const app = testApp({ whatsappWebhook: settings });
    const ok = await request(app)
      .get('/api/webhooks/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': settings.verifyToken,
        'hub.challenge': '1158201444',
      })
      .expect(200);
    expect(ok.text).toBe('1158201444');
    await request(app)
      .get('/api/webhooks/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'wrong-token-value',
        'hub.challenge': '1',
      })
      .expect(403);
  });

  it('moves a message to delivered and read, and never backwards', async () => {
    const { id, post } = await sentMessage();
    await post(report('wamid.delivery-test', 'delivered')).expect(200);
    expect((await messagesFor(id))[0]).toMatchObject({ status: 'DELIVERED' });
    expect((await messagesFor(id))[0]!.deliveredAt).toEqual(new Date(1766300000 * 1000));

    await post(report('wamid.delivery-test', 'read')).expect(200);
    await post(report('wamid.delivery-test', 'delivered')).expect(200); // arrives late
    expect((await messagesFor(id))[0]).toMatchObject({ status: 'READ' });
  });

  it('records a failed delivery with WhatsApp’s reason', async () => {
    const { id, post } = await sentMessage();
    await post(
      report('wamid.delivery-test', 'failed', {
        errors: [
          {
            code: 131026,
            title: 'Message undeliverable',
            error_data: { details: 'The number is not on WhatsApp.' },
          },
        ],
      }),
    ).expect(200);
    expect((await messagesFor(id))[0]).toMatchObject({
      status: 'FAILED',
      errorCode: '131026',
      errorMessage: 'The number is not on WhatsApp.',
    });
  });

  it('refuses reports without a valid signature, so nothing can be faked', async () => {
    const { id, post } = await sentMessage();
    const body = report('wamid.delivery-test', 'read');
    await post(body, sign(body, 'some-other-secret-value')).expect(401);
    await post(body, '').expect(401);
    expect((await messagesFor(id))[0]).toMatchObject({ status: 'SENT' });
  });

  it('refuses reports when the app secret is not set up', async () => {
    const app = testApp({ whatsappWebhook: {} });
    const body = report('wamid.x', 'read');
    await request(app)
      .post('/api/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sign(body))
      .send(body)
      .expect(503);
  });
});

describe('Cloud API client', () => {
  const settings = {
    enabled: true,
    version: 'v23.0',
    phoneNumberId: '123456789012345',
    accessToken: 'EAATESTTOKENVALUE1234567890',
  };
  const message = {
    to: '94771234567',
    template: 'vetnexa_consultation_reminder',
    language: 'en',
    params: ['Nimali', 'Rocky'],
  };
  const answer = (status: number, body: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it('sends the approved template to the Cloud API with the token in the header', async () => {
    const fetchImpl = answer(200, { messages: [{ id: 'wamid.abc' }] });
    const client = cloudApiWhatsApp(settings, fetchImpl as unknown as typeof fetch);
    expect(client.configured).toBe(true);
    expect(await client.sendTemplate(message)).toEqual({ messageId: 'wamid.abc' });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v23.0/123456789012345/messages');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(
      `Bearer ${settings.accessToken}`,
    );
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '94771234567',
      type: 'template',
      template: {
        name: 'vetnexa_consultation_reminder',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Nimali' },
              { type: 'text', text: 'Rocky' },
            ],
          },
        ],
      },
    });
  });

  it('tells temporary problems from permanent ones', async () => {
    const rateLimited = cloudApiWhatsApp(
      settings,
      answer(400, {
        error: { code: 130429, message: 'Rate limit hit' },
      }) as unknown as typeof fetch,
    );
    await expect(rateLimited.sendTemplate(message)).rejects.toMatchObject({
      code: '130429',
      retryable: true,
    });

    const notAllowed = cloudApiWhatsApp(
      settings,
      answer(400, {
        error: {
          code: 131030,
          message: '(#131030) Recipient phone number not in allowed list',
          error_data: { details: 'Recipient phone number not in allowed list' },
        },
      }) as unknown as typeof fetch,
    );
    await expect(notAllowed.sendTemplate(message)).rejects.toMatchObject({
      code: '131030',
      retryable: false,
      message: 'Recipient phone number not in allowed list',
    });

    const serverError = cloudApiWhatsApp(settings, answer(503, {}) as unknown as typeof fetch);
    await expect(serverError.sendTemplate(message)).rejects.toMatchObject({ retryable: true });

    const offline = cloudApiWhatsApp(settings, (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch);
    await expect(offline.sendTemplate(message)).rejects.toMatchObject({
      code: 'NETWORK',
      retryable: true,
    });
  });

  it('never puts the token into an error message', async () => {
    const leaky = cloudApiWhatsApp(
      settings,
      answer(401, {
        error: { code: 190, message: `Invalid OAuth access token ${settings.accessToken}` },
      }) as unknown as typeof fetch,
    );
    const error = (await leaky.sendTemplate(message).catch((e: unknown) => e)) as WhatsAppError;
    expect(error.message).not.toContain(settings.accessToken);
    expect(error).toMatchObject({ code: '190', retryable: false });
  });

  it('sends nothing when WhatsApp is not set up', async () => {
    const fetchImpl = vi.fn();
    const off = cloudApiWhatsApp(
      { ...settings, enabled: false },
      fetchImpl as unknown as typeof fetch,
    );
    expect(off.configured).toBe(false);
    await expect(off.sendTemplate(message)).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
