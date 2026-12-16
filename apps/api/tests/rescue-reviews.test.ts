import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createUser, resetDatabase, signedInAgent, testApp, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const listing = {
  name: 'Coco',
  species: 'DOG',
  sex: 'FEMALE',
  ageGroup: 'YOUNG',
  city: 'Colombo',
  description: 'A playful, affectionate young dog who loves car rides and belly rubs.',
  vaccination: 'COMPLETE',
  isNeutered: true,
  goodWithChildren: 'yes',
  goodWithPets: '',
};

const profile = {
  orgName: 'Paws of Colombo',
  about: 'A small volunteer group rescuing street dogs and cats in Colombo.',
  phone: '0771234567',
  website: 'https://paws.example.lk',
  city: 'Colombo',
};

const review = { rating: 5, title: 'Lovely people', comment: 'They helped us settle Coco in.' };

async function people() {
  const rescuerUser = await createUser('RESCUER');
  const ownerUser = await createUser('OWNER');
  const otherUser = await createUser('OWNER');
  const adminUser = await createUser('ADMIN');
  return {
    rescuerId: rescuerUser.id,
    rescuer: await signedInAgent(rescuerUser.email),
    owner: await signedInAgent(ownerUser.email),
    other: await signedInAgent(otherUser.email),
    admin: await signedInAgent(adminUser.email),
  };
}

describe('rescue profiles', () => {
  it('shows a public rescue page with its animals, using the rescuer’s name until a profile is saved', async () => {
    const { rescuer, rescuerId } = await people();
    await rescuer.post('/api/adoption/listings').send(listing).expect(201);

    const before = await request(testApp()).get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(before.body.rescue).toMatchObject({
      id: rescuerId,
      name: 'Test R.',
      about: null,
      reviewCount: 0,
      rehomedCount: 0,
      canReview: false,
    });
    expect(before.body.rescue.listings).toHaveLength(1);

    expect((await rescuer.get('/api/adoption/rescue-profile').expect(200)).body.profile).toBeNull();
    await rescuer.put('/api/adoption/rescue-profile').send(profile).expect(200);
    expect((await rescuer.get('/api/adoption/rescue-profile').expect(200)).body.profile).toEqual(
      profile,
    );

    const after = await request(testApp()).get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(after.body.rescue).toMatchObject({ name: 'Paws of Colombo', phone: '0771234567' });
  });

  it('lets only rescuers edit a rescue profile, and checks the fields', async () => {
    const { rescuer, owner, admin } = await people();
    await request(testApp()).put('/api/adoption/rescue-profile').send(profile).expect(401);
    await owner.put('/api/adoption/rescue-profile').send(profile).expect(403);
    await admin.put('/api/adoption/rescue-profile').send(profile).expect(403);
    await rescuer
      .put('/api/adoption/rescue-profile')
      .send({ ...profile, orgName: '', website: 'not a site' })
      .expect(422);
  });

  it('only has pages for active rescuers', async () => {
    const { owner } = await people();
    const ownerUser = await createUser('OWNER');
    const suspended = await createUser('RESCUER', { suspended: true });
    await owner.get(`/api/adoption/rescues/${ownerUser.id}`).expect(404);
    await owner.get(`/api/adoption/rescues/${suspended.id}`).expect(404);
  });

  it('adds the rescue name and rating to ads, and leaves the old fields as they were', async () => {
    const { rescuer, rescuerId, owner } = await people();
    const created = await rescuer.post('/api/adoption/listings').send(listing).expect(201);
    await owner.put(`/api/adoption/rescues/${rescuerId}/reviews/mine`).send(review).expect(200);

    const browse = await request(testApp()).get('/api/adoption/listings').expect(200);
    expect(browse.body.listings[0]).toMatchObject({
      name: 'Coco',
      rescuer: 'Test R.',
      rescue: { id: rescuerId, name: 'Test R.', averageRating: 5, reviewCount: 1 },
    });

    const detail = await owner.get(`/api/adoption/listings/${created.body.listing.id}`);
    expect(detail.body.listing).toMatchObject({
      canApply: true,
      rescue: { id: rescuerId, reviewCount: 1 },
    });
  });

  it('shows no rescue link on ads posted by an admin', async () => {
    const { admin } = await people();
    await admin.post('/api/adoption/listings').send(listing).expect(201);
    const browse = await request(testApp()).get('/api/adoption/listings').expect(200);
    expect(browse.body.listings[0].rescue).toBeNull();
  });
});

describe('rescue reviews', () => {
  it('lets a signed-in user write, edit and delete one review, and updates the rating', async () => {
    const { rescuerId, owner, other } = await people();
    const url = `/api/adoption/rescues/${rescuerId}/reviews/mine`;

    await owner.put(url).send(review).expect(200);
    await owner
      .put(url)
      .send({ ...review, rating: 3 })
      .expect(200); // edits, no duplicate
    await other
      .put(url)
      .send({ ...review, rating: 5 })
      .expect(200);

    const page = await owner.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(page.body.rescue).toMatchObject({
      averageRating: 4,
      reviewCount: 2,
      canReview: true,
      myReview: { rating: 3 },
    });
    expect(page.body.rescue.reviews.filter((r: { isMine: boolean }) => r.isMine)).toHaveLength(1);
    expect(page.body.rescue.ratingDistribution).toContainEqual({ stars: 3, count: 1 });

    await owner.delete(url).expect(204);
    await owner.delete(url).expect(404);
    const after = await owner.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(after.body.rescue).toMatchObject({ reviewCount: 1, myReview: null });
  });

  it('needs a sign-in, a real rescue and a valid review, and a rescue cannot review itself', async () => {
    const { rescuer, rescuerId, owner } = await people();
    const ownerUser = await createUser('OWNER');
    await request(testApp())
      .put(`/api/adoption/rescues/${rescuerId}/reviews/mine`)
      .send(review)
      .expect(401);
    await rescuer.put(`/api/adoption/rescues/${rescuerId}/reviews/mine`).send(review).expect(403);
    await owner.put(`/api/adoption/rescues/${ownerUser.id}/reviews/mine`).send(review).expect(404);
    await owner
      .put(`/api/adoption/rescues/${rescuerId}/reviews/mine`)
      .send({ rating: 9, comment: 'short' })
      .expect(422);

    const page = await rescuer.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(page.body.rescue).toMatchObject({ isMe: true, canReview: false });
  });

  it('lets people report a review and an admin hide it or keep it', async () => {
    const { rescuer, rescuerId, owner, other, admin } = await people();
    await owner.put(`/api/adoption/rescues/${rescuerId}/reviews/mine`).send(review).expect(200);
    const page = await rescuer.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    const reviewId = page.body.rescue.reviews[0].id;
    const reportUrl = `/api/adoption/rescue-reviews/${reviewId}/report`;

    await request(testApp()).post(reportUrl).send({}).expect(401);
    await owner.post(reportUrl).send({}).expect(400); // not your own review
    await rescuer.post(reportUrl).send({ reason: 'This never happened' }).expect(204);
    await rescuer.post(reportUrl).send({}).expect(204); // a second report is ignored
    await other.post(reportUrl).send({}).expect(204);

    const seen = await rescuer.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(seen.body.rescue.reviews[0].reportedByMe).toBe(true);

    await rescuer.get('/api/adoption/rescue-reviews/reported').expect(403);
    const reported = await admin.get('/api/adoption/rescue-reviews/reported').expect(200);
    expect(reported.body.reviews).toHaveLength(1);
    expect(reported.body.reviews[0]).toMatchObject({
      id: reviewId,
      reportCount: 2,
      reasons: ['This never happened'],
      status: 'APPROVED',
    });

    // Hidden reviews leave the page and the rating; editing does not bring them back.
    await owner
      .patch(`/api/adoption/rescue-reviews/${reviewId}`)
      .send({ status: 'REJECTED' })
      .expect(403);
    await admin
      .patch(`/api/adoption/rescue-reviews/${reviewId}`)
      .send({ status: 'REJECTED' })
      .expect(200);
    await owner.put(`/api/adoption/rescues/${rescuerId}/reviews/mine`).send(review).expect(200);
    const hidden = await owner.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(hidden.body.rescue).toMatchObject({ reviewCount: 0, reviews: [] });
    expect(hidden.body.rescue.myReview.status).toBe('REJECTED');

    // Keeping it shows it again and clears its reports.
    await admin
      .patch(`/api/adoption/rescue-reviews/${reviewId}`)
      .send({ status: 'APPROVED' })
      .expect(200);
    expect((await admin.get('/api/adoption/rescue-reviews/reported')).body.reviews).toHaveLength(0);
    const shown = await owner.get(`/api/adoption/rescues/${rescuerId}`).expect(200);
    expect(shown.body.rescue.reviewCount).toBe(1);
  });

  it('keeps rescue reviews apart from clinic reviews', async () => {
    const { rescuerId, owner } = await people();
    await owner.put(`/api/adoption/rescues/${rescuerId}/reviews/mine`).send(review).expect(200);
    expect(await testPrisma.review.count()).toBe(0);
    expect(await testPrisma.rescueReview.count()).toBe(1);
  });
});
