import type {
  AccountDetailsData,
  ChangeEmailData,
  ChangePasswordInput,
  VetDetailsData,
} from '@vetnexa/shared';
import type { PrismaClient } from '../../generated/prisma/client';
import { HttpError } from '../../lib/http-error';
import { hashPassword, verifyPassword } from './password';
import { toPublicUser } from './user.serializer';

const wrongPassword = () =>
  HttpError.validation(
    [{ field: 'currentPassword', message: 'Your current password is not correct' }],
    'Your current password is not correct',
  );

/** "My account": a signed-in user changing their own details, email and password. */
export function accountService(prisma: PrismaClient) {
  const load = async (userId: string) => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { vetProfile: true },
    });
    if (!user) throw HttpError.unauthorized();
    return user;
  };

  return {
    async updateDetails(userId: string, data: AccountDetailsData) {
      const user = await prisma.user.update({
        where: { id: userId },
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone ?? null,
          city: data.city ?? null,
        },
        include: { vetProfile: true },
      });
      return toPublicUser(user);
    },

    async changeEmail(userId: string, data: ChangeEmailData) {
      const user = await load(userId);
      if (!(await verifyPassword(data.currentPassword, user.passwordHash))) throw wrongPassword();
      if (data.email === user.email) return toPublicUser(user);

      const taken = await prisma.user.findUnique({ where: { email: data.email } });
      if (taken) throw HttpError.conflict('An account with this email already exists', 'email');

      const updated = await prisma.user.update({
        where: { id: userId },
        data: { email: data.email },
        include: { vetProfile: true },
      });
      return toPublicUser(updated);
    },

    /**
     * Sets a new password. Raising sessionVersion ends every session for this account,
     * however recent; the route then gives this browser a fresh one.
     */
    async changePassword(userId: string, data: ChangePasswordInput) {
      const user = await load(userId);
      if (!(await verifyPassword(data.currentPassword, user.passwordHash))) throw wrongPassword();

      const updated = await prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: await hashPassword(data.newPassword),
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          sessionVersion: { increment: 1 },
        },
        include: { vetProfile: true },
      });
      return toPublicUser(updated);
    },

    /** A vet's public details. The licence number is not editable: an admin verified it. */
    async updateVetDetails(userId: string, data: VetDetailsData) {
      const user = await load(userId);
      if (!user.vetProfile) throw HttpError.forbidden('Only veterinarians have these details');
      const updated = await prisma.user.update({
        where: { id: userId },
        data: {
          vetProfile: {
            update: {
              specialization: data.specialization ?? null,
              yearsExperience: data.yearsExperience ?? null,
              bio: data.bio ?? null,
            },
          },
        },
        include: { vetProfile: true },
      });
      return toPublicUser(updated);
    },
  };
}
