/**
 * Adds the extra demo dogs and cats and the real demo photos to an existing database, without
 * wiping anything. Missing demo animals are created, and only demo ads that have no photo yet
 * get photos, so it is safe to run again.
 *
 *   npm run demo:photos -w @vetnexa/api                  (development, with tsx)
 *   docker compose exec api node dist/add-demo-photos.js   (Docker)
 *
 * Run it from the apps/api folder (the Docker command already does): photos are read from
 * ./demo-photos.
 */
import path from 'node:path';
import { addDemoAnimals, addDemoPhotos } from '../lib/demo-photos';
import { createPrismaClient } from '../lib/prisma';
import { objectStore } from '../lib/storage';

async function main() {
  const prisma = createPrismaClient();
  try {
    await objectStore().ready();
    const added = await addDemoAnimals(prisma);
    if (added.length) console.warn(`Added demo animals: ${added.join(', ')}`);
    const updated = await addDemoPhotos(prisma, path.resolve('demo-photos'));
    console.warn(
      updated.length
        ? `Added photos to: ${updated.join(', ')}`
        : 'Nothing to do: the demo ads already have photos (or are not in this database).',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
