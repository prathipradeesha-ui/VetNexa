import { isoToColombo } from '@vetnexa/shared';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryMailer } from '../src/lib/mailer';
import { sendCareReminders } from '../src/modules/notifications/notifier';
import { createUser, resetDatabase, signedInAgent, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const colomboDay = (offset: number) =>
  isoToColombo(new Date(Date.now() + offset * 86_400_000).toISOString()).date;

async function setup() {
  const mailer = memoryMailer();
  const owner = await createUser('OWNER');
  const vet = await createUser('VET', { verifiedVet: true });
  const pet = await testPrisma.pet.create({
    data: { ownerId: owner.id, name: 'Bruno', species: 'DOG' },
  });
  return {
    mailer,
    owner,
    vet,
    pet,
    ownerAgent: await signedInAgent(owner.email, { mailer }),
    vetAgent: await signedInAgent(vet.email, { mailer }),
  };
}

const booking = (petId: string, vetId: string) => ({
  petId,
  vetId,
  type: 'VIDEO',
  date: colomboDay(3),
  time: '16:00',
  reason: 'Itchy skin for two weeks.',
});

describe('consultation emails', () => {
  it('emails the vet a request, then the owner the confirmation with the video link', async () => {
    const { mailer, owner, vet, pet, ownerAgent, vetAgent } = await setup();

    const created = await ownerAgent.post('/api/consultations').send(booking(pet.id, vet.id));
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]).toMatchObject({
      to: vet.email,
      subject: 'New consultation request for Bruno',
    });
    expect(mailer.sent[0]!.text).toContain('Itchy skin for two weeks.');
    expect(mailer.sent[0]!.text).toContain(
      `/dashboard/consultations/${created.body.consultation.id}`,
    );

    await vetAgent
      .patch(`/api/consultations/${created.body.consultation.id}/status`)
      .send({ status: 'CONFIRMED', meetingUrl: 'https://meet.example.com/bruno' })
      .expect(200);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
    expect(mailer.sent[1]).toMatchObject({ to: owner.email });
    expect(mailer.sent[1]!.subject).toMatch(/^Confirmed: Bruno's consultation/);
    expect(mailer.sent[1]!.text).toContain('https://meet.example.com/bruno');
  });

  it('tells the vet when the owner cancels, with the reason', async () => {
    const { mailer, vet, pet, ownerAgent } = await setup();
    const created = await ownerAgent.post('/api/consultations').send(booking(pet.id, vet.id));
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));

    await ownerAgent
      .patch(`/api/consultations/${created.body.consultation.id}/status`)
      .send({ status: 'CANCELLED', note: 'Bruno is better now.' })
      .expect(200);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
    expect(mailer.sent[1]).toMatchObject({ to: vet.email });
    expect(mailer.sent[1]!.subject).toMatch(/^Cancelled: Bruno's consultation/);
    expect(mailer.sent[1]!.text).toContain('Reason given: Bruno is better now.');
  });

  it('sends nothing to someone who turned emails off', async () => {
    const { mailer, vet, pet, ownerAgent, vetAgent } = await setup();
    const res = await vetAgent
      .put('/api/auth/me/notifications')
      .send({ emailNotifications: false })
      .expect(200);
    expect(res.body.user.emailNotifications).toBe(false);

    await ownerAgent.post('/api/consultations').send(booking(pet.id, vet.id)).expect(201);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mailer.sent).toHaveLength(0);
  });
});

describe('care reminder emails', () => {
  it('emails what is due soon once, and not again for the same due date', async () => {
    const mailer = memoryMailer();
    const owner = await createUser('OWNER');
    const pet = await testPrisma.pet.create({
      data: { ownerId: owner.id, name: 'Luna', species: 'CAT' },
    });
    const today = new Date();
    await testPrisma.healthRecord.createMany({
      data: [
        {
          petId: pet.id,
          type: 'VACCINATION',
          title: 'Rabies vaccine',
          recordDate: new Date(today.getTime() - 360 * 86_400_000),
          nextDueDate: new Date(today.getTime() + 2 * 86_400_000),
        },
        {
          // Far in the future: not part of this email.
          petId: pet.id,
          type: 'MEDICATION',
          title: 'Deworming',
          recordDate: today,
          nextDueDate: new Date(today.getTime() + 40 * 86_400_000),
        },
      ],
    });

    expect(await sendCareReminders(testPrisma, mailer, today)).toBe(1);
    expect(mailer.sent[0]).toMatchObject({
      to: owner.email,
      subject: 'Reminder: Rabies vaccine for Luna',
    });
    expect(mailer.sent[0]!.text).toContain('Luna: Rabies vaccine, due in 2 days');
    expect(mailer.sent[0]!.text).not.toContain('Deworming');

    // The same due date is never emailed twice.
    expect(await sendCareReminders(testPrisma, mailer, today)).toBe(0);
    expect(mailer.sent).toHaveLength(1);
  });

  it('skips people who turned emails off', async () => {
    const mailer = memoryMailer();
    const owner = await createUser('OWNER');
    await testPrisma.user.update({ where: { id: owner.id }, data: { emailNotifications: false } });
    const pet = await testPrisma.pet.create({
      data: { ownerId: owner.id, name: 'Luna', species: 'CAT' },
    });
    await testPrisma.healthRecord.create({
      data: {
        petId: pet.id,
        type: 'VACCINATION',
        title: 'Rabies vaccine',
        recordDate: new Date(),
        nextDueDate: new Date(Date.now() + 86_400_000),
      },
    });
    expect(await sendCareReminders(testPrisma, mailer)).toBe(0);
  });
});
