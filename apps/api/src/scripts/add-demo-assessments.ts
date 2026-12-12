/**
 * Adds demonstration wound checks with REAL photos to the demo owner's account, without wiping
 * anything. Each check goes through the normal assessment service and the live AI service, so the
 * stored result is exactly what VetNexa produces for that photo and those answers.
 * Photos and credits: demo-photos/wound-checks (see demo-photos/CREDITS.md).
 *
 *   npm run demo:assessments -w @vetnexa/api                      (development, with tsx)
 *   docker compose exec api node dist/add-demo-assessments.js     (Docker)
 *
 * Safe to run again: each demo check carries a note naming its case, and a case that is already
 * there is skipped.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { assessmentRequestSchema } from '@vetnexa/shared';
import type { Species } from '../generated/prisma/client';
import { httpAiClient } from '../lib/ai-client';
import { createPrismaClient } from '../lib/prisma';
import { objectStore } from '../lib/storage';
import { assessmentsService } from '../modules/assessments/assessments.service';

const OWNER_EMAIL = 'nimali.perera@example.com';

interface DemoCase {
  photo: string;
  answers?: Record<string, unknown>;
}

const DEMO_PETS: { name: string; species: Species; breed: string; cases: DemoCase[] }[] = [
  {
    name: 'Max',
    species: 'DOG',
    breed: 'Mixed breed',
    cases: [
      {
        // Emergency sign reported: always urgent.
        photo: 'max-neck-wound.jpg',
        answers: {
          redFlags: ['heavy_bleeding'],
          bodyLocation: 'neck',
          duration: 'under_24h',
          cause: 'none_noticed',
          signs: ['open_wound', 'bleeding', 'swelling'],
          appetite: 'less',
          energy: 'lower',
          pain: 'severe',
        },
      },
      {
        // Small fresh cut with mild pain: routine care at home.
        photo: 'max-thigh-patch.jpg',
        answers: {
          bodyLocation: 'back_leg',
          duration: 'under_24h',
          cause: 'sharp_object',
          signs: ['open_wound'],
          appetite: 'normal',
          energy: 'normal',
          pain: 'mild',
        },
      },
    ],
  },
  {
    name: 'Misty',
    species: 'CAT',
    breed: 'Domestic shorthair',
    cases: [
      {
        // Swelling and pus: a vet should see it.
        photo: 'misty-face-injury.jpg',
        answers: {
          bodyLocation: 'head_face',
          duration: '1_3_days',
          cause: 'bite_fight',
          signs: ['open_wound', 'swelling', 'pus'],
          appetite: 'less',
          energy: 'lower',
          pain: 'mild',
        },
      },
      {
        // Photo only, no answers: not enough reliable evidence.
        photo: 'misty-neck-wound.jpg',
      },
      {
        // Skin signs: the advisory skin check runs.
        photo: 'misty-mange.jpg',
        answers: {
          bodyLocation: 'head_face',
          duration: 'over_week',
          cause: 'none_noticed',
          signs: ['itching', 'hair_loss', 'scabs'],
          appetite: 'normal',
          energy: 'normal',
          pain: 'none',
        },
      },
    ],
  },
];

async function main() {
  const prisma = createPrismaClient();
  try {
    await objectStore().ready();
    const owner = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } });
    if (!owner) {
      console.warn(`The demo owner ${OWNER_EMAIL} is not in this database; nothing to do.`);
      return;
    }
    const service = assessmentsService(prisma, httpAiClient());
    for (const demo of DEMO_PETS) {
      let pet = await prisma.pet.findFirst({ where: { ownerId: owner.id, name: demo.name } });
      pet ??= await prisma.pet.create({
        data: {
          ownerId: owner.id,
          name: demo.name,
          species: demo.species,
          breed: demo.breed,
          notes: 'Demonstration pet for the wound check (real photos, see CREDITS.md).',
        },
      });
      for (const item of demo.cases) {
        const note = `Demo case: ${item.photo}`;
        const existing = await prisma.woundAssessment.count({
          where: { petId: pet.id, ownerNotes: note },
        });
        if (existing > 0) {
          console.warn(`${demo.name}: ${item.photo} already added; skipped.`);
          continue;
        }
        const buffer = await readFile(path.resolve('demo-photos', 'wound-checks', item.photo));
        // The same validation as a form sent from the app.
        const data = assessmentRequestSchema.parse({
          petId: pet.id,
          ownerNotes: note,
          answers: item.answers ? JSON.stringify(item.answers) : undefined,
        });
        const { stored, assessment } = await service.create(owner.id, data, {
          buffer,
          mimetype: 'image/jpeg',
        });
        console.warn(
          `${demo.name}: ${item.photo} -> ${assessment.triage}${stored ? '' : ' (not stored)'}`,
        );
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
