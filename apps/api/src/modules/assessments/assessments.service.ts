import {
  ASSESSABLE_SPECIES,
  ASSESSMENT_DISCLAIMER,
  type AssessmentRequest,
  type AssessmentServiceStatus,
  type SymptomAnswers,
  SEVERITY_TO_TRIAGE,
  type SymptomEvidence,
  type OpenWoundCheck,
  type SkinCheck,
  type TriageDetails,
  type FollowUpCreate,
  type FollowUpUpdate,
  type GuestAssessmentResult,
  type WoundAssessmentResult,
  type WoundFollowUp,
} from '@vetnexa/shared';
import type {
  Pet,
  PrismaClient,
  WoundAssessment,
  WoundFollowUp as WoundFollowUpRow,
} from '../../generated/prisma/client';
import type { AiClient } from '../../lib/ai-client';
import { HttpError } from '../../lib/http-error';
import { deleteUpload, keyFromUrl, saveImage } from '../../lib/uploads';
import { isAnswersResultWithoutPhoto, toUnsavedResult } from './unsaved-result';

type AssessmentWithPet = WoundAssessment & {
  pet: Pick<Pet, 'id' | 'name' | 'species'>;
  followUps?: WoundFollowUpRow[];
};

const withPet = {
  pet: { select: { id: true, name: true, species: true } },
  followUps: { orderBy: { dueAt: 'asc' } },
} as const;

type FollowUpWithPet = WoundFollowUpRow & {
  assessment: { pet: Pick<Pet, 'id' | 'name'> };
};

const followUpWithPet = {
  assessment: { select: { pet: { select: { id: true, name: true } } } },
} as const;

export function toFollowUpResponse(
  row: WoundFollowUpRow,
  pet: Pick<Pet, 'id' | 'name'>,
): WoundFollowUp {
  return {
    id: row.id,
    assessmentId: row.assessmentId,
    pet: { id: pet.id, name: pet.name },
    dueAt: row.dueAt.toISOString(),
    progress: row.progress,
    note: row.note,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Where the browser loads a wound photo. It is never the storage URL: wound photos are only
 * served to their owner, through the signed-in photo route.
 */
export const assessmentPhotoUrl = (id: string) => `/api/assessments/${id}/photo`;

export function toAssessmentResponse(row: AssessmentWithPet): WoundAssessmentResult {
  return {
    id: row.id,
    pet: row.pet,
    imageUrl: assessmentPhotoUrl(row.id),
    status: row.status,
    predictedClass: row.predictedClass,
    confidence: Number(row.confidence),
    severity: row.severity,
    referToVet: row.referToVet,
    escalated: row.escalated,
    probabilities: row.probabilities as Record<string, number>,
    summary: row.summary,
    guidance: row.guidance,
    modelVersion: row.modelVersion,
    demoModel: row.demoModel,
    ownerNotes: row.ownerNotes,
    answers: (row.answers as SymptomAnswers | null) ?? null,
    symptoms: (row.symptomEvidence as SymptomEvidence | null) ?? null,
    triage: row.triage ?? SEVERITY_TO_TRIAGE[row.severity],
    triageDetails: (row.triageDetails as TriageDetails | null) ?? null,
    skinCheck: (row.skinCheck as SkinCheck | null) ?? null,
    woundCheck: (row.woundCheck as OpenWoundCheck | null) ?? null,
    followUps: (row.followUps ?? []).map((f) => toFollowUpResponse(f, row.pet)),
    disclaimer: ASSESSMENT_DISCLAIMER,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
}

export function assessmentsService(prisma: PrismaClient, ai: AiClient) {
  /** Only the owner can see an assessment; anything else is reported as "not found". */
  async function findOwned(userId: string, id: string) {
    const row = await prisma.woundAssessment.findFirst({
      where: { id, userId },
      include: withPet,
    });
    if (!row) throw HttpError.notFound('Assessment not found');
    return row;
  }

  return {
    async status(): Promise<AssessmentServiceStatus> {
      try {
        const health = await ai.health();
        return {
          available: health.modelLoaded,
          demoModel: health.demoModel ?? false,
          modelVersion: health.modelVersion,
        };
      } catch {
        return { available: false, demoModel: false, modelVersion: null };
      }
    },

    async create(userId: string, data: AssessmentRequest, photo: UploadedPhoto) {
      const pet = await prisma.pet.findFirst({ where: { id: data.petId, ownerId: userId } });
      if (!pet) throw HttpError.notFound('Pet not found');
      if (!(ASSESSABLE_SPECIES as readonly string[]).includes(pet.species)) {
        const message = 'Wound assessment is only available for dogs and cats';
        throw HttpError.validation([{ field: 'petId', message }], message);
      }

      // The questionnaire is the second input; the pet's species comes from its profile.
      const answers = data.answers
        ? { ...data.answers, species: pet.species.toLowerCase() }
        : undefined;
      const result = await ai.assess(photo.buffer, photo.mimetype, answers);

      // When the photo could not be assessed but the answers alone point to a vet (emergency
      // signs, or "see a vet" / "urgent" answers), the answers-based result is shown. It is not
      // stored, because a stored check always has a wound type and confidence.
      if (isAnswersResultWithoutPhoto(result)) {
        const species = pet.species as GuestAssessmentResult['species'];
        const owner = (data.answers as GuestAssessmentResult['answers']) ?? null;
        const unsaved = toUnsavedResult(species, owner, result);
        return { stored: false as const, assessment: unsaved };
      }
      // A poor photo is not stored: the owner is told how to take a better one.
      if (result.status === 'REJECTED_QUALITY') {
        throw new HttpError(422, 'PHOTO_QUALITY', 'This photo cannot be assessed reliably', {
          problems: result.quality.problems,
        });
      }
      if (result.predictedClass === null || result.confidence === null) {
        throw HttpError.serviceUnavailable('The AI service returned an incomplete result');
      }

      // Stored re-encoded as WebP, which removes location data from phone photos.
      const imageUrl = await saveImage(photo.buffer, { folder: 'wounds', size: 1024 });
      const row = await prisma.woundAssessment.create({
        data: {
          petId: pet.id,
          userId,
          imageUrl,
          status: result.status,
          predictedClass: result.predictedClass,
          confidence: result.confidence,
          severity: result.severity,
          referToVet: result.referToVet,
          escalated: result.escalated,
          probabilities: result.probabilities,
          summary: result.summary.slice(0, 200),
          guidance: result.guidance,
          modelVersion: result.modelVersion.slice(0, 40),
          demoModel: result.demoModel,
          ownerNotes: data.ownerNotes ?? null,
          answers: data.answers ?? undefined,
          symptomEvidence: (result.symptoms ?? undefined) as object | undefined,
          triage: result.triage?.outcome ?? SEVERITY_TO_TRIAGE[result.severity],
          triageDetails: (result.triage ?? undefined) as object | undefined,
          skinCheck: (result.skinCheck ?? undefined) as object | undefined,
          woundCheck: (result.woundCheck ?? undefined) as object | undefined,
        },
        include: withPet,
      });
      return { stored: true as const, assessment: toAssessmentResponse(row) };
    },

    async list(userId: string, petId?: string) {
      const rows = await prisma.woundAssessment.findMany({
        where: { userId, ...(petId && { petId }) },
        orderBy: { createdAt: 'desc' },
        include: withPet,
        take: 100,
      });
      return rows.map(toAssessmentResponse);
    },

    async get(userId: string, id: string) {
      return toAssessmentResponse(await findOwned(userId, id));
    },

    /** The storage key of the owner's wound photo (404 for anyone else's check). */
    async photoKey(userId: string, id: string) {
      const row = await findOwned(userId, id);
      const key = keyFromUrl(row.imageUrl);
      if (!key) throw HttpError.notFound('File not found');
      return key;
    },

    async remove(userId: string, id: string) {
      const row = await findOwned(userId, id);
      await prisma.woundAssessment.delete({ where: { id: row.id } });
      await deleteUpload(row.imageUrl);
    },

    /** The owner's follow-ups: open ones first (soonest due), then the 20 most recent done. */
    async listFollowUps(userId: string): Promise<WoundFollowUp[]> {
      const [open, done] = await Promise.all([
        prisma.woundFollowUp.findMany({
          where: { userId, completedAt: null },
          orderBy: { dueAt: 'asc' },
          include: followUpWithPet,
        }),
        prisma.woundFollowUp.findMany({
          where: { userId, completedAt: { not: null } },
          orderBy: { completedAt: 'desc' },
          include: followUpWithPet,
          take: 20,
        }),
      ]);
      return [...open, ...done].map((f: FollowUpWithPet) =>
        toFollowUpResponse(f, f.assessment.pet),
      );
    },

    /** Plans a look at the wound again. Only one open follow-up per check. */
    async createFollowUp(userId: string, assessmentId: string, data: FollowUpCreate) {
      const assessment = await findOwned(userId, assessmentId);
      const open = await prisma.woundFollowUp.findFirst({
        where: { assessmentId, completedAt: null },
      });
      if (open) {
        throw HttpError.conflict('A follow-up is already planned for this wound check');
      }
      const dueAt = new Date(Date.now() + data.inDays * 24 * 60 * 60 * 1000);
      const row = await prisma.woundFollowUp.create({
        data: { assessmentId, userId, dueAt },
      });
      return toFollowUpResponse(row, assessment.pet);
    },

    /** Records how the wound looks now. A follow-up can be answered once. */
    async completeFollowUp(userId: string, id: string, data: FollowUpUpdate) {
      const row = await prisma.woundFollowUp.findFirst({
        where: { id, userId },
        include: followUpWithPet,
      });
      if (!row) throw HttpError.notFound('Follow-up not found');
      if (row.completedAt) throw HttpError.conflict('This follow-up has already been answered');
      const saved = await prisma.woundFollowUp.update({
        where: { id },
        data: { progress: data.progress, note: data.note ?? null, completedAt: new Date() },
      });
      return toFollowUpResponse(saved, row.assessment.pet);
    },

    async removeFollowUp(userId: string, id: string) {
      const { count } = await prisma.woundFollowUp.deleteMany({ where: { id, userId } });
      if (count === 0) throw HttpError.notFound('Follow-up not found');
    },
  };
}
