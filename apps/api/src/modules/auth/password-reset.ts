import type { IdentityCheck, PrismaClient } from '../../generated/prisma/client';
import { hashPassword, temporaryPassword } from './password';

export interface TemporaryPasswordRequest {
  userId: string;
  /** The administrator who issued it; null when it was set from the command line. */
  adminId: string | null;
  /** How the person's identity was checked before the password was issued. */
  identityCheck: IdentityCheck;
  /** What was checked, e.g. "Rang 0771234567 on file; confirmed pet names and city". */
  note: string;
}

/**
 * Gives an account a random temporary password, the one way passwords are reset in VetNexa
 * (by an admin or with the set-password command). In one transaction it:
 *
 * - stores only the bcrypt hash of the new password;
 * - raises sessionVersion, so every existing session for the account stops working;
 * - sets mustChangePassword, so the API allows nothing but choosing a new password;
 * - records who issued it and how identity was checked (never the password itself).
 *
 * Returns the password so it can be shown once.
 */
export async function issueTemporaryPassword(
  prisma: PrismaClient,
  request: TemporaryPasswordRequest,
): Promise<string> {
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: request.userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
    }),
    prisma.passwordReset.create({
      data: {
        userId: request.userId,
        adminId: request.adminId,
        identityCheck: request.identityCheck,
        note: request.note,
      },
    }),
  ]);
  return password;
}
