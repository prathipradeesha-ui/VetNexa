import {
  consultationOutcomeSchema,
  consultationRequestSchema,
  consultationRescheduleSchema,
  consultationStatusSchema,
  type ConsultationOutcomeData,
  type ConsultationRequestData,
  type ConsultationRescheduleData,
  type ConsultationStatusData,
} from '@vetnexa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client';
import { PRIVATE_CACHE, sendUpload } from '../../lib/uploads';
import { authenticate, authorize, currentUser, requireVerifiedVet } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import type { ConsultationNotifier } from '../notifications/notifier';
import { consultationsService, type ListView } from './consultations.service';

const idParams = z.object({ id: z.string().min(1).max(40) });
const listQuery = z.object({
  view: z.enum(['upcoming', 'requests', 'past', 'all']).default('upcoming'),
});

/**
 * /api/consultations – shared by owners, rescuers (for animals in their care) and verified vets.
 * Each user only ever sees consultations they take part in.
 *   GET   /                  my consultations (?view=upcoming|requests|past|all)
 *   POST  /                  owner requests a consultation
 *   GET   /:id               one consultation
 *   PATCH /:id/status        confirm (vet) or cancel (vet or owner)
 *   PATCH /:id/schedule      vet moves it to a new date and time
 *   POST  /:id/complete      vet records the outcome
 */
export function consultationsRouter(prisma: PrismaClient, notify?: ConsultationNotifier) {
  const router = Router();
  const service = consultationsService(prisma, notify);
  const idOf = (locals: Record<string, unknown>) =>
    (locals['params'] as z.infer<typeof idParams>).id;
  router.use(authenticate(prisma), authorize('OWNER', 'RESCUER', 'VET'), requireVerifiedVet);

  router.get('/', validate(listQuery, 'query'), async (req, res) => {
    const { view } = res.locals['query'] as { view: ListView };
    res.json({ consultations: await service.list(currentUser(req), view) });
  });

  router.post(
    '/',
    authorize('OWNER', 'RESCUER'),
    validate(consultationRequestSchema),
    async (req, res) => {
      const data = res.locals['body'] as ConsultationRequestData;
      res.status(201).json({ consultation: await service.request(currentUser(req), data) });
    },
  );

  router.get('/:id', validate(idParams, 'params'), async (req, res) => {
    res.json({ consultation: await service.get(currentUser(req), idOf(res.locals)) });
  });

  router.patch(
    '/:id/status',
    validate(idParams, 'params'),
    validate(consultationStatusSchema),
    async (req, res) => {
      const change = res.locals['body'] as ConsultationStatusData;
      res.json({
        consultation: await service.setStatus(currentUser(req), idOf(res.locals), change),
      });
    },
  );

  router.patch(
    '/:id/schedule',
    authorize('VET'),
    validate(idParams, 'params'),
    validate(consultationRescheduleSchema),
    async (req, res) => {
      const data = res.locals['body'] as ConsultationRescheduleData;
      res.json({
        consultation: await service.reschedule(currentUser(req), idOf(res.locals), data),
      });
    },
  );

  router.post(
    '/:id/complete',
    authorize('VET'),
    validate(idParams, 'params'),
    validate(consultationOutcomeSchema),
    async (req, res) => {
      const outcome = res.locals['body'] as ConsultationOutcomeData;
      res.json({
        consultation: await service.complete(currentUser(req), idOf(res.locals), outcome),
      });
    },
  );

  return router;
}

/**
 * /api/vet – the veterinary portal (verified vets only).
 *   GET /summary            dashboard numbers and today's schedule
 *   GET /patients/:petId    a patient's profile and history (needs a consultation with it)
 *   GET /patients/:petId/wound-checks/:assessmentId/photo   a wound photo from that history
 */
export function vetPortalRouter(prisma: PrismaClient) {
  const router = Router();
  const service = consultationsService(prisma);
  router.use(authenticate(prisma), authorize('VET'), requireVerifiedVet);

  router.get('/summary', async (req, res) => {
    res.json(await service.vetSummary(currentUser(req)));
  });

  router.get(
    '/patients/:petId',
    validate(z.object({ petId: z.string().min(1).max(40) }), 'params'),
    async (req, res) => {
      const { petId } = res.locals['params'] as { petId: string };
      res.json({ patient: await service.patient(currentUser(req), petId) });
    },
  );

  router.get(
    '/patients/:petId/wound-checks/:assessmentId/photo',
    validate(
      z.object({ petId: z.string().min(1).max(40), assessmentId: z.string().min(1).max(40) }),
      'params',
    ),
    async (req, res, next) => {
      const { petId, assessmentId } = res.locals['params'] as {
        petId: string;
        assessmentId: string;
      };
      const key = await service.woundPhotoKey(currentUser(req), petId, assessmentId);
      await sendUpload(key, res, next, PRIVATE_CACHE);
    },
  );

  return router;
}

/** GET /api/vets – verified veterinarians that owners can book. */
export function vetsRouter(prisma: PrismaClient) {
  const router = Router();
  const service = consultationsService(prisma);
  router.get('/', authenticate(prisma), async (_req, res) => {
    res.json({ vets: await service.bookableVets() });
  });
  return router;
}
