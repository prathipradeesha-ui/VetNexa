import request from 'supertest';
import sharp from 'sharp';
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

const photo = () =>
  sharp({ create: { width: 400, height: 300, channels: 3, background: '#c08a4a' } })
    .jpeg()
    .toBuffer();

async function setUp() {
  const rescuerUser = await createUser('RESCUER');
  const rescuer = await signedInAgent(rescuerUser.email);
  const other = await signedInAgent((await createUser('RESCUER')).email);
  const owner = await signedInAgent((await createUser('OWNER')).email);
  const created = await rescuer.post('/api/adoption/listings').send(listing).expect(201);
  return { rescuer, other, owner, id: created.body.listing.id as string };
}

// These tests resize real images, which can take more than the default 5 seconds when other
// test suites run at the same time.
describe('adoption ad photos', { timeout: 20_000 }, () => {
  it('makes the first photo the main photo, then adds up to 4 extras (5 in all)', async () => {
    const { rescuer, id } = await setUp();
    const url = `/api/adoption/listings/${id}/photos`;

    const first = await rescuer
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(201);
    expect(first.body.photoUrl).toMatch(/^\/uploads\/adoption\/.+\.webp$/);
    expect(first.body.photos).toEqual([]);

    for (let n = 1; n <= 4; n += 1) {
      const res = await rescuer
        .post(url)
        .attach('photo', await photo(), 'a.jpg')
        .expect(201);
      expect(res.body.photos).toHaveLength(n);
    }
    await rescuer
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(409);

    const detail = await request(testApp()).get(`/api/adoption/listings/${id}`).expect(200);
    expect(detail.body.listing.photoUrl).toBe(first.body.photoUrl);
    expect(detail.body.listing.photos).toHaveLength(4);
  });

  it('lets the rescue remove an extra photo', async () => {
    const { rescuer, id } = await setUp();
    const url = `/api/adoption/listings/${id}/photos`;
    await rescuer
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(201);
    const added = await rescuer
      .post(url)
      .attach('photo', await photo(), 'b.jpg')
      .expect(201);
    const photoId = added.body.photos[0].id;

    const removed = await rescuer.delete(`${url}/${photoId}`).expect(200);
    expect(removed.body.photos).toEqual([]);
    await rescuer.delete(`${url}/${photoId}`).expect(404);
  });

  it('only lets the ad’s own rescue add or remove photos', async () => {
    const { rescuer, other, owner, id } = await setUp();
    const url = `/api/adoption/listings/${id}/photos`;
    await rescuer
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(201);
    const added = await rescuer
      .post(url)
      .attach('photo', await photo(), 'b.jpg')
      .expect(201);
    const photoId = added.body.photos[0].id;

    await request(testApp())
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(401);
    await owner
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(403);
    await other
      .post(url)
      .attach('photo', await photo(), 'a.jpg')
      .expect(404);
    await other.delete(`${url}/${photoId}`).expect(404);
    await owner.delete(`${url}/${photoId}`).expect(403);
  });

  it('rejects files that are not images', async () => {
    const { rescuer, id } = await setUp();
    await rescuer
      .post(`/api/adoption/listings/${id}/photos`)
      .attach('photo', Buffer.from('not an image'), {
        filename: 'a.jpg',
        contentType: 'image/jpeg',
      })
      .expect(422);
  });

  it('keeps ads without extra photos working as before', async () => {
    const { id } = await setUp();
    const detail = await request(testApp()).get(`/api/adoption/listings/${id}`).expect(200);
    expect(detail.body.listing).toMatchObject({ name: 'Coco', photoUrl: null, photos: [] });
  });
});
