import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addDemoAnimals,
  addDemoPhotos,
  DEMO_EXTRA_ANIMALS,
  DEMO_PHOTOS,
} from '../src/lib/demo-photos';
import { createUser, resetDatabase, testPrisma } from './helpers';

beforeEach(resetDatabase);
afterAll(() => testPrisma.$disconnect());

const dir = fileURLToPath(new URL('../demo-photos', import.meta.url));

const ad = (rescuerId: string, name: string, photoUrl: string | null = null) =>
  testPrisma.adoptionListing.create({
    data: {
      rescuerId,
      name,
      species: 'DOG',
      ageGroup: 'YOUNG',
      city: 'Colombo',
      description: 'A friendly dog looking for a home.',
      photoUrl,
    },
  });

describe('demo adoption photos', () => {
  it('adds the main and extra photos to demo ads that have no photo, only once', async () => {
    const demo = await createUser('RESCUER');
    await testPrisma.user.update({
      where: { id: demo.id },
      data: { email: 'rescue@helpingpaws.example.com' },
    });
    const coco = await ad(demo.id, 'Coco');
    const tiger = await ad(demo.id, 'Tiger', '/uploads/adoption/rescuer-own-photo.webp');
    const other = await ad((await createUser('RESCUER')).id, 'Coco'); // not a demo rescuer

    expect(await addDemoPhotos(testPrisma, dir)).toEqual(['Coco']);

    const after = await testPrisma.adoptionListing.findUniqueOrThrow({
      where: { id: coco.id },
      include: { extraPhotos: true },
    });
    expect(after.photoUrl).toMatch(/^\/uploads\/adoption\/.+\.webp$/);
    expect(after.extraPhotos).toHaveLength(1);
    // A photo the rescuer uploaded is never replaced, and other rescuers' ads are untouched.
    expect(
      (await testPrisma.adoptionListing.findUniqueOrThrow({ where: { id: tiger.id } })).photoUrl,
    ).toBe('/uploads/adoption/rescuer-own-photo.webp');
    expect(
      (await testPrisma.adoptionListing.findUniqueOrThrow({ where: { id: other.id } })).photoUrl,
    ).toBeNull();

    // Running it again changes nothing.
    expect(await addDemoPhotos(testPrisma, dir)).toEqual([]);
    expect(await testPrisma.adoptionListingPhoto.count()).toBe(1);
  });

  it('has a photo file for every demo animal', () => {
    for (const animal of DEMO_EXTRA_ANIMALS) expect(DEMO_PHOTOS[animal.name]).toBeDefined();
    for (const file of Object.values(DEMO_PHOTOS).flat()) {
      expect(existsSync(path.join(dir, file)), file).toBe(true);
    }
  });

  it('adds the extra dogs and cats to the demo rescues once, with photos', async () => {
    const helping = await createUser('RESCUER');
    const kandy = await createUser('RESCUER');
    await testPrisma.user.update({
      where: { id: helping.id },
      data: { email: 'rescue@helpingpaws.example.com' },
    });
    await testPrisma.user.update({
      where: { id: kandy.id },
      data: { email: 'hillcountry.rescue@example.com' },
    });
    await ad(helping.id, 'Kalu'); // already there: not added again

    const added = await addDemoAnimals(testPrisma);
    expect(added).toHaveLength(DEMO_EXTRA_ANIMALS.length - 1);
    expect(added).not.toContain('Kalu');
    expect(await addDemoAnimals(testPrisma)).toEqual([]);

    await addDemoPhotos(testPrisma, dir);
    const withoutPhoto = await testPrisma.adoptionListing.count({ where: { photoUrl: null } });
    expect(withoutPhoto).toBe(0);
  });
});
