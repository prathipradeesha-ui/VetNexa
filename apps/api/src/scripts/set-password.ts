/**
 * Gives one account a new random temporary password, for the project owner working on the
 * server (for example a demo account whose password was forgotten). Run with --help for the
 * full description; the logic is in modules/auth/set-password-command.ts.
 *
 *   npm run set-password -w @vetnexa/api -- admin@vetnexa.lk                (development)
 *   docker compose exec api node dist/set-password.js admin@vetnexa.lk      (Docker)
 */
import { createPrismaClient } from '../lib/prisma';
import { runSetPassword } from '../modules/auth/set-password-command';

async function main() {
  const prisma = createPrismaClient();
  try {
    const { exitCode, output } = await runSetPassword(prisma, process.argv.slice(2));
    const print = exitCode === 0 ? console.warn : console.error;
    for (const line of output) print(line);
    process.exitCode = exitCode;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
