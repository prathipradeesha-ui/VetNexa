import type { RescueProfileData, ReviewData } from '@vetnexa/shared';
import type { PrismaClient } from '../../generated/prisma/client';
import { HttpError } from '../../lib/http-error';
import type { AuthUser } from '../../types/express';
import { toListingResponse } from './adoption.service';

/** Reviewers are shown as "Nimali P." so their full name is not published. */
const shortName = (user: { firstName: string; lastName: string }) =>
  `${user.firstName} ${user.lastName.charAt(0)}.`;

const roundRating = (value: number | null) => Math.round((value ?? 0) * 10) / 10;

/** Rescue name shown in the Adopt tab: the organisation name, or the rescuer's short name. */
const rescueName = (user: {
  firstName: string;
  lastName: string;
  rescuerProfile: { orgName: string } | null;
}) => user.rescuerProfile?.orgName ?? shortName(user);

export interface RescueSummary {
  id: string;
  name: string;
  averageRating: number;
  reviewCount: number;
}

export function rescuesService(prisma: PrismaClient) {
  /** An active, approved rescuer; anyone else (including one waiting for approval) is "not found". */
  async function findRescuer(id: string) {
    const rescuer = await prisma.user.findFirst({
      where: { id, role: 'RESCUER', status: 'ACTIVE', rescuerVerifiedAt: { not: null } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        rescuerProfile: true,
      },
    });
    if (!rescuer) throw HttpError.notFound('Rescue not found');
    return rescuer;
  }

  return {
    /**
     * Name and star rating for each rescuer in the list, used on adoption cards and pages.
     * Listings posted by admins or suspended rescuers get no entry, so they show as before.
     */
    async summaries(rescuerIds: string[]): Promise<Map<string, RescueSummary>> {
      const ids = [...new Set(rescuerIds)];
      if (ids.length === 0) return new Map();
      const [users, ratings] = await Promise.all([
        prisma.user.findMany({
          where: { id: { in: ids }, role: 'RESCUER', status: 'ACTIVE' },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            rescuerProfile: { select: { orgName: true } },
          },
        }),
        prisma.rescueReview.groupBy({
          by: ['rescuerId'],
          where: { rescuerId: { in: ids }, status: 'APPROVED' },
          _avg: { rating: true },
          _count: { _all: true },
        }),
      ]);
      const ratingOf = new Map(ratings.map((row) => [row.rescuerId, row]));
      return new Map(
        users.map((user) => {
          const rating = ratingOf.get(user.id);
          return [
            user.id,
            {
              id: user.id,
              name: rescueName(user),
              averageRating: roundRating(rating?._avg.rating ?? null),
              reviewCount: rating?._count._all ?? 0,
            },
          ];
        }),
      );
    },

    /** Public rescue page: profile, animals listed now, rating breakdown and reviews. */
    async profile(id: string, viewer?: AuthUser) {
      const rescuer = await findRescuer(id);
      const approved = { rescuerId: id, status: 'APPROVED' as const };
      const [listings, rehomedCount, reviews, distribution, myReview] = await Promise.all([
        prisma.adoptionListing.findMany({
          where: { rescuerId: id, status: { in: ['AVAILABLE', 'PENDING'] } },
          orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        }),
        prisma.adoptionListing.count({ where: { rescuerId: id, status: 'ADOPTED' } }),
        prisma.rescueReview.findMany({
          where: approved,
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            author: { select: { firstName: true, lastName: true } },
            ...(viewer && {
              reports: { where: { reporterId: viewer.id }, select: { id: true } },
            }),
          },
        }),
        prisma.rescueReview.groupBy({
          by: ['rating'],
          where: approved,
          _count: { _all: true },
        }),
        viewer
          ? prisma.rescueReview.findUnique({
              where: { rescuerId_authorId: { rescuerId: id, authorId: viewer.id } },
              select: { rating: true, title: true, comment: true, status: true },
            })
          : null,
      ]);

      const counts = new Map(distribution.map((row) => [row.rating, row._count._all]));
      const reviewCount = distribution.reduce((sum, row) => sum + row._count._all, 0);
      const total = distribution.reduce((sum, row) => sum + row.rating * row._count._all, 0);
      const name = rescueName(rescuer);
      const profile = rescuer.rescuerProfile;

      return {
        id: rescuer.id,
        name,
        about: profile?.about ?? null,
        phone: profile?.phone ?? null,
        website: profile?.website ?? null,
        city: profile?.city ?? null,
        memberSince: rescuer.createdAt.toISOString(),
        rehomedCount,
        averageRating: reviewCount ? roundRating(total / reviewCount) : 0,
        reviewCount,
        ratingDistribution: [5, 4, 3, 2, 1].map((stars) => ({
          stars,
          count: counts.get(stars) ?? 0,
        })),
        listings: listings.map(toListingResponse),
        reviews: reviews.map((review) => ({
          id: review.id,
          rating: review.rating,
          title: review.title,
          comment: review.comment,
          createdAt: review.createdAt.toISOString(),
          author: shortName(review.author),
          isMine: review.authorId === viewer?.id,
          reportedByMe: 'reports' in review && review.reports.length > 0,
        })),
        myReview,
        isMe: viewer?.id === rescuer.id,
        // Any signed-in user may review a rescue, except the rescue itself.
        canReview: Boolean(viewer) && viewer?.id !== rescuer.id,
      };
    },

    /** The signed-in rescuer's own profile for the edit form (null before the first save). */
    async myProfile(rescuer: AuthUser) {
      const profile = await prisma.rescuerProfile.findUnique({ where: { userId: rescuer.id } });
      return profile
        ? {
            orgName: profile.orgName,
            about: profile.about,
            phone: profile.phone,
            website: profile.website,
            city: profile.city,
          }
        : null;
    },

    async saveMyProfile(rescuer: AuthUser, data: RescueProfileData) {
      const fields = {
        orgName: data.orgName,
        about: data.about ?? null,
        phone: data.phone ?? null,
        website: data.website ?? null,
        city: data.city ?? null,
      };
      const profile = await prisma.rescuerProfile.upsert({
        where: { userId: rescuer.id },
        create: { ...fields, userId: rescuer.id },
        update: fields,
      });
      return {
        orgName: profile.orgName,
        about: profile.about,
        phone: profile.phone,
        website: profile.website,
        city: profile.city,
      };
    },

    /** Write or update my review. A review an admin has hidden stays hidden when edited. */
    async saveReview(author: AuthUser, rescuerId: string, data: ReviewData) {
      await findRescuer(rescuerId);
      if (author.id === rescuerId) throw HttpError.forbidden('You cannot review your own rescue.');
      const fields = { rating: data.rating, title: data.title ?? null, comment: data.comment };
      return prisma.rescueReview.upsert({
        where: { rescuerId_authorId: { rescuerId, authorId: author.id } },
        create: { ...fields, rescuerId, authorId: author.id },
        update: fields,
        select: { id: true, rating: true, title: true, comment: true, status: true },
      });
    },

    async deleteMyReview(author: AuthUser, rescuerId: string) {
      const { count } = await prisma.rescueReview.deleteMany({
        where: { rescuerId, authorId: author.id },
      });
      if (count === 0) throw HttpError.notFound('You have not reviewed this rescue');
    },

    /** Flag a review for an admin. Reporting the same review twice is quietly accepted. */
    async report(reporter: AuthUser, reviewId: string, reason?: string) {
      const review = await prisma.rescueReview.findFirst({
        where: { id: reviewId, status: 'APPROVED' },
        select: { authorId: true },
      });
      if (!review) throw HttpError.notFound('Review not found');
      if (review.authorId === reporter.id) {
        throw HttpError.badRequest('You cannot report your own review.');
      }
      await prisma.rescueReviewReport.upsert({
        where: { reviewId_reporterId: { reviewId, reporterId: reporter.id } },
        create: { reviewId, reporterId: reporter.id, reason: reason ?? null },
        update: {},
      });
    },

    /** Admin: reviews that someone reported, plus reviews already hidden. Newest first. */
    async reported() {
      const reviews = await prisma.rescueReview.findMany({
        where: { OR: [{ reports: { some: {} } }, { status: 'REJECTED' }] },
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          author: { select: { firstName: true, lastName: true, email: true } },
          rescuer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              rescuerProfile: { select: { orgName: true } },
            },
          },
          reports: { orderBy: { createdAt: 'desc' }, select: { reason: true, createdAt: true } },
        },
      });
      return reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        title: review.title,
        comment: review.comment,
        status: review.status,
        createdAt: review.createdAt.toISOString(),
        author: { name: shortName(review.author), email: review.author.email },
        rescue: { id: review.rescuer.id, name: rescueName(review.rescuer) },
        reportCount: review.reports.length,
        reasons: review.reports.map((report) => report.reason).filter(Boolean),
      }));
    },

    /** Admin: hide a review, or keep it shown and clear its reports. */
    async moderate(reviewId: string, status: 'APPROVED' | 'REJECTED') {
      const review = await prisma.rescueReview.findUnique({ where: { id: reviewId } });
      if (!review) throw HttpError.notFound('Review not found');
      await prisma.$transaction(async (tx) => {
        await tx.rescueReview.update({ where: { id: reviewId }, data: { status } });
        if (status === 'APPROVED') {
          await tx.rescueReviewReport.deleteMany({ where: { reviewId } });
        }
      });
      return { id: reviewId, status };
    },
  };
}
