import {
  accountDetailsSchema,
  changeEmailSchema,
  changePasswordSchema,
  loginSchema,
  notificationSettingsSchema,
  type NotificationSettingsData,
  registerSchema,
  vetDetailsSchema,
} from '@vetnexa/shared';
import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client';
import { HttpError } from '../../lib/http-error';
import { authenticate, authorize, currentUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { accountService } from './account.service';
import { authService } from './auth.service';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from './session';
import { toPublicUser, type PublicUser } from './user.serializer';

/**
 * /api/auth
 *   POST /register  create an account and sign in
 *   POST /login     sign in with email and password
 *   POST /logout    clear the session cookie
 *   GET  /me        the signed-in user's profile
 *   GET  /session   the signed-in user, or { user: null } for a visitor (never an error)
 *
 * "My account" (signed in):
 *   PATCH /me              name, phone and town
 *   PUT   /me/email        new sign-in email (needs the current password)
 *   PUT   /me/password     new password (needs the current one; signs out other devices)
 *   PUT   /me/notifications  turn emails about consultations and reminders on or off
 *
 * With a temporary password only GET /me, PUT /me/password and POST /logout work; every
 * other protected route in the API answers 403 PASSWORD_CHANGE_REQUIRED.
 *   PUT   /me/vet-details  a vet's specialisation, experience and bio
 */
export function authRouter(prisma: PrismaClient, loginLimiter: RequestHandler) {
  const router = Router();
  const service = authService(prisma);
  const account = accountService(prisma);

  /** Sets the session cookie, stamped with the account's current session version. */
  const startSession = async (res: Parameters<RequestHandler>[1], user: PublicUser) => {
    const { sessionVersion } = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { sessionVersion: true },
    });
    res.cookie(
      SESSION_COOKIE,
      createSessionToken({ sub: user.id, role: user.role, sv: sessionVersion }),
      sessionCookieOptions(),
    );
  };

  // The only protected routes an account with a temporary password may use.
  const allowPending = authenticate(prisma, { allowPendingPasswordChange: true });

  router.post('/register', loginLimiter, validate(registerSchema), async (_req, res) => {
    const user = await service.register(res.locals['body']);
    await startSession(res, user);
    res.status(201).json({ user });
  });

  router.post('/login', loginLimiter, validate(loginSchema), async (_req, res) => {
    const user = await service.login(res.locals['body']);
    await startSession(res, user);
    res.json({ user });
  });

  router.post('/logout', (_req, res) => {
    const { maxAge: _maxAge, ...options } = sessionCookieOptions();
    res.clearCookie(SESSION_COOKIE, options);
    res.status(204).end();
  });

  router.get('/me', allowPending, async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: currentUser(req).id },
      include: { vetProfile: true },
    });
    if (!user) throw HttpError.unauthorized();
    res.json({ user: toPublicUser(user) });
  });

  // The web app asks this on every page. A visitor is a normal answer, not an error, so it
  // never shows up as a failed request in the browser.
  router.get('/session', (req, res, next) => {
    // Never cached: it must change as soon as someone signs in or out.
    res.set('Cache-Control', 'no-store');
    allowPending(req, res, (error?: unknown) => {
      if (error || !req.user) {
        res.json({ user: null });
        return;
      }
      prisma.user
        .findUnique({ where: { id: req.user.id }, include: { vetProfile: true } })
        .then((user) => res.json({ user: user ? toPublicUser(user) : null }))
        .catch(next);
    });
  });

  // ── My account ──

  router.patch('/me', authenticate(prisma), validate(accountDetailsSchema), async (req, res) => {
    res.json({ user: await account.updateDetails(currentUser(req).id, res.locals['body']) });
  });

  // These two check the current password, so they share the login rate limit.
  router.put(
    '/me/email',
    loginLimiter,
    authenticate(prisma),
    validate(changeEmailSchema),
    async (req, res) => {
      res.json({ user: await account.changeEmail(currentUser(req).id, res.locals['body']) });
    },
  );

  router.put(
    '/me/password',
    loginLimiter,
    allowPending,
    validate(changePasswordSchema),
    async (req, res) => {
      const user = await account.changePassword(currentUser(req).id, res.locals['body']);
      await startSession(res, user); // every older session, this one included, has ended
      res.json({ user });
    },
  );

  router.put(
    '/me/notifications',
    authenticate(prisma),
    validate(notificationSettingsSchema),
    async (req, res) => {
      const { emailNotifications, whatsappNotifications } = res.locals[
        'body'
      ] as NotificationSettingsData;
      const user = await prisma.user.update({
        where: { id: currentUser(req).id },
        data: {
          ...(emailNotifications !== undefined && { emailNotifications }),
          ...(whatsappNotifications !== undefined && { whatsappNotifications }),
        },
        include: { vetProfile: true },
      });
      res.json({ user: toPublicUser(user) });
    },
  );

  router.put(
    '/me/vet-details',
    authenticate(prisma),
    authorize('VET'),
    validate(vetDetailsSchema),
    async (req, res) => {
      res.json({ user: await account.updateVetDetails(currentUser(req).id, res.locals['body']) });
    },
  );

  return router;
}
