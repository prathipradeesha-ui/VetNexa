import type { PrismaClient } from '../../generated/prisma/client';
import { HttpError } from '../../lib/http-error';
import { deleteUpload, saveImage } from '../../lib/uploads';
import type { AuthUser } from '../../types/express';

/** The main photo plus up to 4 extra photos: 5 photos per ad in all. */
export const MAX_EXTRA_PHOTOS = 4;

export interface ListingPhoto {
  id: string;
  url: string;
}

/**
 * Extra photos for adoption ads. The main photo is still uploaded with
 * PUT /listings/:id/photo as before; these appear after it on the ad page.
 */
export function listingPhotosService(prisma: PrismaClient) {
  /** A listing the rescuer manages; other rescuers' listings are "not found". */
  async function findOwnListing(rescuer: AuthUser, id: string) {
    const listing = await prisma.adoptionListing.findFirst({
      where: { id, ...(rescuer.role === 'ADMIN' ? {} : { rescuerId: rescuer.id }) },
      select: { id: true, photoUrl: true },
    });
    if (!listing) throw HttpError.notFound('Listing not found');
    return listing;
  }

  async function list(listingId: string): Promise<ListingPhoto[]> {
    return prisma.adoptionListingPhoto.findMany({
      where: { listingId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, url: true },
    });
  }

  return {
    list,

    /** Adds an extra photo. If the ad has no main photo yet, this one becomes the main photo. */
    async add(rescuer: AuthUser, listingId: string, image: Buffer) {
      const listing = await findOwnListing(rescuer, listingId);
      if (listing.photoUrl) {
        const count = await prisma.adoptionListingPhoto.count({ where: { listingId } });
        if (count >= MAX_EXTRA_PHOTOS) {
          throw HttpError.conflict(
            `An ad can have up to ${MAX_EXTRA_PHOTOS + 1} photos. Remove one to add another.`,
          );
        }
      }
      // Same size and format as the main photo, so all photos in the gallery match.
      const url = await saveImage(image, { folder: 'adoption', size: 1000 });
      if (listing.photoUrl) {
        await prisma.adoptionListingPhoto.create({ data: { listingId, url } });
      } else {
        await prisma.adoptionListing.update({ where: { id: listingId }, data: { photoUrl: url } });
      }
      return { photoUrl: listing.photoUrl ?? url, photos: await list(listingId) };
    },

    async remove(rescuer: AuthUser, listingId: string, photoId: string) {
      await findOwnListing(rescuer, listingId);
      const photo = await prisma.adoptionListingPhoto.findFirst({
        where: { id: photoId, listingId },
      });
      if (!photo) throw HttpError.notFound('Photo not found');
      await prisma.adoptionListingPhoto.delete({ where: { id: photoId } });
      await deleteUpload(photo.url);
      return { photos: await list(listingId) };
    },
  };
}
