import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { saveImage } from './uploads';

/**
 * Real photos for the demo adoption ads (free licences; credits in demo-photos/CREDITS.md).
 * The first photo of each animal becomes the main photo; the rest are extra gallery photos.
 */
export const DEMO_PHOTOS: Record<string, string[]> = {
  Coco: ['coco.webp', 'coco-2.webp'],
  Shadow: ['shadow.webp'],
  Sudu: ['sudu.webp'],
  'Pepper and Salt': ['pepper-and-salt.webp', 'pepper-and-salt-2.webp'],
  Tiger: ['tiger.webp'],
  Bella: ['bella.webp'],
  Kalu: ['kalu.webp'],
  Rani: ['rani.webp'],
  Bruno: ['bruno.webp'],
  Max: ['max.webp'],
  Luna: ['luna.webp'],
  Patches: ['patches.webp', 'patches-2.webp'],
  Snowy: ['snowy.webp'],
  Ginger: ['ginger.webp'],
};

/** The demo rescuers from prisma/seed.ts. Ads by anyone else are never touched. */
export const DEMO_RESCUER_EMAILS = [
  'rescue@helpingpaws.example.com',
  'hillcountry.rescue@example.com',
];

const HELPING_PAWS = 'rescue@helpingpaws.example.com';
const HILL_COUNTRY = 'hillcountry.rescue@example.com';

/** More dogs and cats looking for a home, added to the demo rescues. All are fictional. */
export const DEMO_EXTRA_ANIMALS: (Omit<Prisma.AdoptionListingCreateManyInput, 'rescuerId'> & {
  rescuerEmail: string;
})[] = [
  {
    rescuerEmail: HELPING_PAWS,
    name: 'Kalu',
    species: 'DOG',
    breed: 'Sri Lankan Mixed Breed',
    sex: 'MALE',
    ageGroup: 'BABY',
    approxAgeMonths: 3,
    size: 'Small',
    city: 'Colombo',
    description:
      'Kalu was found alone near a market in Pettah. A brave little puppy who loves to play and follow people around.',
    healthSummary: 'First vaccination and deworming done.',
    vaccination: 'STARTED',
    isNeutered: false,
    goodWithChildren: true,
    goodWithPets: true,
  },
  {
    rescuerEmail: HILL_COUNTRY,
    name: 'Rani',
    species: 'DOG',
    breed: 'Sri Lankan Mixed Breed',
    sex: 'FEMALE',
    ageGroup: 'ADULT',
    approxAgeMonths: 36,
    size: 'Medium',
    city: 'Kandy',
    description:
      'Rani is a gentle mother dog who raised her puppies on the street. Her puppies have found homes; now it is her turn.',
    healthSummary: 'Vaccinated and spayed after her puppies were weaned.',
    vaccination: 'COMPLETE',
    isNeutered: true,
    goodWithChildren: true,
    goodWithPets: true,
  },
  {
    rescuerEmail: HELPING_PAWS,
    name: 'Bruno',
    species: 'DOG',
    breed: 'Boxer and Labrador mix',
    sex: 'MALE',
    ageGroup: 'ADULT',
    approxAgeMonths: 30,
    size: 'Large',
    city: 'Colombo',
    description:
      'Bruno is a loyal, easy-going dog who enjoys long walks and lying at your feet. Needs a home with a garden.',
    healthSummary: 'Vaccinated and neutered. Healthy.',
    vaccination: 'COMPLETE',
    isNeutered: true,
    goodWithChildren: true,
    goodWithPets: false,
  },
  {
    rescuerEmail: HILL_COUNTRY,
    name: 'Max',
    species: 'DOG',
    breed: 'German Shepherd mix',
    sex: 'MALE',
    ageGroup: 'BABY',
    approxAgeMonths: 4,
    size: 'Medium',
    city: 'Kandy',
    description:
      'Max is a clever, happy puppy who is already learning to sit. He will need daily exercise and training.',
    healthSummary: 'First vaccination done. Second due next month.',
    vaccination: 'STARTED',
    isNeutered: false,
    goodWithChildren: true,
    goodWithPets: true,
  },
  {
    rescuerEmail: HELPING_PAWS,
    name: 'Luna',
    species: 'CAT',
    breed: 'Tabby',
    sex: 'FEMALE',
    ageGroup: 'YOUNG',
    approxAgeMonths: 10,
    size: 'Small',
    city: 'Colombo',
    description:
      'Luna has striking blue eyes and a soft, calm nature. She likes quiet corners and gentle strokes.',
    healthSummary: 'Vaccinated and spayed.',
    vaccination: 'COMPLETE',
    isNeutered: true,
    goodWithChildren: true,
    goodWithPets: true,
  },
  {
    rescuerEmail: HILL_COUNTRY,
    name: 'Patches',
    species: 'CAT',
    breed: 'Domestic Shorthair',
    sex: 'MALE',
    ageGroup: 'BABY',
    approxAgeMonths: 2,
    size: 'Small',
    city: 'Kandy',
    description:
      'Patches is a curious black-and-white kitten who explores everything. Litter trained and very chatty.',
    healthSummary: 'Dewormed. First vaccination due soon.',
    vaccination: 'NOT_STARTED',
    isNeutered: false,
    goodWithChildren: true,
    goodWithPets: true,
  },
  {
    rescuerEmail: HELPING_PAWS,
    name: 'Snowy',
    species: 'CAT',
    breed: 'Domestic Shorthair',
    sex: 'FEMALE',
    ageGroup: 'BABY',
    approxAgeMonths: 3,
    size: 'Small',
    city: 'Colombo',
    description:
      'Snowy is a tiny white kitten with grey patches. She is shy at first but loves to cuddle once she knows you.',
    healthSummary: 'First vaccination done.',
    vaccination: 'STARTED',
    isNeutered: false,
    goodWithChildren: true,
    goodWithPets: null,
  },
  {
    rescuerEmail: HILL_COUNTRY,
    name: 'Ginger',
    species: 'CAT',
    breed: 'Red Tabby',
    sex: 'MALE',
    ageGroup: 'ADULT',
    approxAgeMonths: 48,
    size: 'Medium',
    city: 'Kandy',
    description:
      'Ginger is a relaxed outdoor cat who now prefers a warm windowsill. Friendly with people, unsure of dogs.',
    healthSummary: 'Vaccinated and neutered. FIV negative.',
    vaccination: 'COMPLETE',
    isNeutered: true,
    goodWithChildren: true,
    goodWithPets: false,
  },
];

/**
 * Adds the extra demo animals to the demo rescues, skipping any that already exist (by name),
 * so running it twice changes nothing. Returns the names added.
 */
export async function addDemoAnimals(prisma: PrismaClient) {
  const rescuers = await prisma.user.findMany({
    where: { email: { in: [HELPING_PAWS, HILL_COUNTRY] }, role: 'RESCUER' },
    select: { id: true, email: true },
  });
  const rescuerId = new Map(rescuers.map((user) => [user.email, user.id]));
  const existing = await prisma.adoptionListing.findMany({
    where: { rescuerId: { in: rescuers.map((user) => user.id) } },
    select: { name: true },
  });
  const taken = new Set(existing.map((listing) => listing.name));

  const added: string[] = [];
  for (const { rescuerEmail, ...animal } of DEMO_EXTRA_ANIMALS) {
    const id = rescuerId.get(rescuerEmail);
    if (!id || taken.has(animal.name)) continue;
    await prisma.adoptionListing.create({ data: { ...animal, rescuerId: id } });
    added.push(animal.name);
  }
  return added;
}

/**
 * Gives each demo adoption ad its real photos, but only if the ad has no photo yet, so photos
 * a rescuer uploaded are never replaced and running it twice changes nothing.
 * `dir` is the demo-photos folder.
 */
export async function addDemoPhotos(prisma: PrismaClient, dir: string) {
  const listings = await prisma.adoptionListing.findMany({
    where: {
      name: { in: Object.keys(DEMO_PHOTOS) },
      photoUrl: null,
      rescuer: { email: { in: DEMO_RESCUER_EMAILS } },
    },
    select: { id: true, name: true, _count: { select: { extraPhotos: true } } },
  });

  const updated: string[] = [];
  for (const listing of listings) {
    const [main, ...extras] = DEMO_PHOTOS[listing.name] ?? [];
    if (!main) continue;
    const save = async (file: string) =>
      saveImage(await readFile(path.join(dir, file)), { folder: 'adoption', size: 1000 });

    await prisma.adoptionListing.update({
      where: { id: listing.id },
      data: { photoUrl: await save(main) },
    });
    if (listing._count.extraPhotos === 0) {
      for (const file of extras) {
        await prisma.adoptionListingPhoto.create({
          data: { listingId: listing.id, url: await save(file) },
        });
      }
    }
    updated.push(listing.name);
  }
  return updated;
}
