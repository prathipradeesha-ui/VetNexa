import {
  rescueProfileSchema,
  rescueReviewReportSchema,
  reviewModerationSchema,
  reviewSchema,
  type RescueProfileData,
  type RescueReviewReportData,
  type ReviewData,
} from '@vetnexa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client';
import { authenticate, authorize, currentUser, optionalAuthenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rescuesService } from './rescues.service';

const idParams = z.object({ id: z.string().min(1).max(40) });

/**
 * Rescue profiles and reviews, mounted inside /api/adoption.
 *   GET    /rescues/:id                    public rescue page (+ my review when signed in)
 *   PUT    /rescues/:id/reviews/mine       write or update my review (any signed-in user but the rescue)
 *   DELETE /rescues/:id/reviews/mine       delete my review
 *   GET    /rescue-profile                 rescuer: my profile for the edit form
 *   PUT    /rescue-profile                 rescuer: save my profile
 *   POST   /rescue-reviews/:id/report      signed-in user flags a review
 *   GET    /rescue-reviews/reported        admin: reported and hidden reviews
 *   PATCH  /rescue-reviews/:id             admin: hide (REJECTED) or keep (APPROVED, clears reports)
 */
export function rescuesRouter(prisma: PrismaClient) {
  const router = Router();
  const service = rescuesService(prisma);
  const idOf = (locals: Record<string, unknown>) => (locals['params'] as { id: string }).id;
  const signedIn = authenticate(prisma);
  const rescuerOnly = [signedIn, authorize('RESCUER')];
  const adminOnly = [signedIn, authorize('ADMIN')];

  router.get(
    '/rescues/:id',
    validate(idParams, 'params'),
    optionalAuthenticate(prisma),
    async (req, res) => {
      res.json({ rescue: await service.profile(idOf(res.locals), req.user) });
    },
  );

  router.put(
    '/rescues/:id/reviews/mine',
    signedIn,
    validate(idParams, 'params'),
    validate(reviewSchema),
    async (req, res) => {
      const data = res.locals['body'] as ReviewData;
      res.json({ review: await service.saveReview(currentUser(req), idOf(res.locals), data) });
    },
  );

  router.delete(
    '/rescues/:id/reviews/mine',
    signedIn,
    validate(idParams, 'params'),
    async (req, res) => {
      await service.deleteMyReview(currentUser(req), idOf(res.locals));
      res.status(204).end();
    },
  );

  router.get('/rescue-profile', ...rescuerOnly, async (req, res) => {
    res.json({ profile: await service.myProfile(currentUser(req)) });
  });

  router.put('/rescue-profile', ...rescuerOnly, validate(rescueProfileSchema), async (req, res) => {
    const data = res.locals['body'] as RescueProfileData;
    res.json({ profile: await service.saveMyProfile(currentUser(req), data) });
  });

  router.get('/rescue-reviews/reported', ...adminOnly, async (_req, res) => {
    res.json({ reviews: await service.reported() });
  });

  router.post(
    '/rescue-reviews/:id/report',
    signedIn,
    validate(idParams, 'params'),
    validate(rescueReviewReportSchema),
    async (req, res) => {
      const { reason } = res.locals['body'] as RescueReviewReportData;
      await service.report(currentUser(req), idOf(res.locals), reason);
      res.status(204).end();
    },
  );

  router.patch(
    '/rescue-reviews/:id',
    ...adminOnly,
    validate(idParams, 'params'),
    validate(reviewModerationSchema),
    async (req, res) => {
      const { status } = res.locals['body'] as z.infer<typeof reviewModerationSchema>;
      res.json({ review: await service.moderate(idOf(res.locals), status) });
    },
  );

  return router;
}
