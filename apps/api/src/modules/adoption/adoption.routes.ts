import {
  adoptionApplicationSchema,
  adoptionListingSchema,
  AGE_GROUPS,
  applicationDecisionSchema,
  listingStatusSchema,
  SPECIES,
  type AdoptionApplicationData,
  type AdoptionListingData,
  type ApplicationDecisionData,
} from '@vetnexa/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client';
import {
  authenticate,
  authorize,
  currentUser,
  optionalAuthenticate,
  requireVerifiedRescuer,
} from '../../middleware/auth';
import { singleImage } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import { adoptionService, type ListingFilters } from './adoption.service';
import { rescuesRouter } from './rescues.routes';
import { listingPhotosService } from './listing-photos.service';
import { rescuesService } from './rescues.service';

const idParams = z.object({ id: z.string().min(1).max(40) });
const photoParams = idParams.extend({ photoId: z.string().min(1).max(40) });
const browseQuery = z.object({
  species: z.enum(SPECIES).optional(),
  ageGroup: z.enum(AGE_GROUPS).optional(),
  city: z.string().trim().max(80).optional(),
  goodWithChildren: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

/**
 * /api/adoption
 *   GET   /listings                     public browsing with filters
 *   GET   /listings/mine                rescuer's own listings with open application counts
 *   GET   /listings/:id                 public detail (+ my application when signed in)
 *   POST  /listings                     rescuer creates a listing
 *   PUT   /listings/:id                 rescuer updates their listing
 *   PATCH /listings/:id/status          withdraw / make available again
 *   PUT   /listings/:id/photo           listing photo (the main photo)
 *   POST  /listings/:id/photos          rescuer adds an extra photo (up to 5 photos in all)
 *   DELETE /listings/:id/photos/:photoId rescuer removes an extra photo
 *   GET   /listings/:id/applications    rescuer reviews applications
 *   POST  /listings/:id/applications    owner applies (rate limited)
 *   GET   /applications/mine            owner's applications
 *   POST  /applications/:id/withdraw    owner withdraws
 *   PATCH /applications/:id/decision    rescuer: under review / approve / reject
 *   (rescue profiles and reviews: see rescues.routes.ts)
 *
 * Browse and detail responses also carry `rescue`: the rescue's id, name and star rating.
 */
export function adoptionRouter(prisma: PrismaClient, applyLimiter: RequestHandler) {
  const router = Router();
  const service = adoptionService(prisma);
  const rescues = rescuesService(prisma);
  const photos = listingPhotosService(prisma);
  const idOf = (locals: Record<string, unknown>) => (locals['params'] as { id: string }).id;
  // Only approved rescuers (and administrators) manage adoption ads and applications.
  const rescuerOnly = [authenticate(prisma), authorize('RESCUER', 'ADMIN'), requireVerifiedRescuer];
  const ownerOnly = [authenticate(prisma), authorize('OWNER')];

  /** Maps listing id to the rescuer who posted it. */
  async function listingRescuerIds(listingIds: string[]) {
    const rows = await prisma.adoptionListing.findMany({
      where: { id: { in: listingIds } },
      select: { id: true, rescuerId: true },
    });
    return new Map(rows.map((row) => [row.id, row.rescuerId]));
  }

  router.use(rescuesRouter(prisma));

  router.get('/listings', validate(browseQuery, 'query'), async (_req, res) => {
    const result = await service.browse(res.locals['query'] as ListingFilters);
    const ids = await listingRescuerIds(result.listings.map((listing) => listing.id));
    const summaries = await rescues.summaries([...ids.values()]);
    res.json({
      ...result,
      listings: result.listings.map((listing) => ({
        ...listing,
        rescue: summaries.get(ids.get(listing.id) ?? '') ?? null,
      })),
    });
  });

  router.get('/listings/mine', ...rescuerOnly, async (req, res) => {
    res.json({ listings: await service.mine(currentUser(req)) });
  });

  router.get(
    '/listings/:id',
    validate(idParams, 'params'),
    optionalAuthenticate(prisma),
    async (req, res) => {
      const listing = await service.detail(idOf(res.locals), req.user);
      const ids = await listingRescuerIds([listing.id]);
      const [summaries, extraPhotos] = await Promise.all([
        rescues.summaries([...ids.values()]),
        photos.list(listing.id),
      ]);
      res.json({
        listing: {
          ...listing,
          rescue: summaries.get(ids.get(listing.id) ?? '') ?? null,
          photos: extraPhotos,
        },
      });
    },
  );

  router.post('/listings', ...rescuerOnly, validate(adoptionListingSchema), async (req, res) => {
    const listing = await service.create(
      currentUser(req),
      res.locals['body'] as AdoptionListingData,
    );
    res.status(201).json({ listing });
  });

  router.put(
    '/listings/:id',
    ...rescuerOnly,
    validate(idParams, 'params'),
    validate(adoptionListingSchema),
    async (req, res) => {
      const data = res.locals['body'] as AdoptionListingData;
      res.json({ listing: await service.update(currentUser(req), idOf(res.locals), data) });
    },
  );

  router.patch(
    '/listings/:id/status',
    ...rescuerOnly,
    validate(idParams, 'params'),
    validate(listingStatusSchema),
    async (req, res) => {
      const { status } = res.locals['body'] as z.infer<typeof listingStatusSchema>;
      res.json({ listing: await service.setStatus(currentUser(req), idOf(res.locals), status) });
    },
  );

  router.put(
    '/listings/:id/photo',
    ...rescuerOnly,
    validate(idParams, 'params'),
    singleImage('photo'),
    async (req, res) => {
      res.json({
        listing: await service.setPhoto(currentUser(req), idOf(res.locals), req.file!.buffer),
      });
    },
  );

  router.post(
    '/listings/:id/photos',
    ...rescuerOnly,
    validate(idParams, 'params'),
    singleImage('photo'),
    async (req, res) => {
      res.status(201).json(await photos.add(currentUser(req), idOf(res.locals), req.file!.buffer));
    },
  );

  router.delete(
    '/listings/:id/photos/:photoId',
    ...rescuerOnly,
    validate(photoParams, 'params'),
    async (req, res) => {
      const { id, photoId } = res.locals['params'] as z.infer<typeof photoParams>;
      res.json(await photos.remove(currentUser(req), id, photoId));
    },
  );

  router.get(
    '/listings/:id/applications',
    ...rescuerOnly,
    validate(idParams, 'params'),
    async (req, res) => {
      res.json(await service.applicationsFor(currentUser(req), idOf(res.locals)));
    },
  );

  router.post(
    '/listings/:id/applications',
    ...ownerOnly,
    applyLimiter,
    validate(idParams, 'params'),
    validate(adoptionApplicationSchema),
    async (req, res) => {
      const data = res.locals['body'] as AdoptionApplicationData;
      res
        .status(201)
        .json({ application: await service.apply(currentUser(req), idOf(res.locals), data) });
    },
  );

  router.get('/applications/mine', ...ownerOnly, async (req, res) => {
    res.json({ applications: await service.myApplications(currentUser(req)) });
  });

  router.post(
    '/applications/:id/withdraw',
    ...ownerOnly,
    validate(idParams, 'params'),
    async (req, res) => {
      await service.withdraw(currentUser(req), idOf(res.locals));
      res.status(204).end();
    },
  );

  router.patch(
    '/applications/:id/decision',
    ...rescuerOnly,
    validate(idParams, 'params'),
    validate(applicationDecisionSchema),
    async (req, res) => {
      const decision = res.locals['body'] as ApplicationDecisionData;
      res.json(await service.decide(currentUser(req), idOf(res.locals), decision));
    },
  );

  return router;
}
