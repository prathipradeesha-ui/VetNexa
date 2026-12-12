import {
  susGrade,
  susScore,
  usabilityResponseSchema,
  type UsabilityResponseData,
  type UsabilitySummary,
} from '@vetnexa/shared';
import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { readSessionToken, SESSION_COOKIE } from '../auth/session';

/**
 * Usability survey (System Usability Scale).
 *   POST /api/usability        anyone sends one survey (rate limited)
 *   GET  /api/usability/summary administrators: scores, averages and comments
 */
export function usabilityRouter(prisma: PrismaClient, limiter: RequestHandler) {
  const router = Router();

  router.post('/', limiter, validate(usabilityResponseSchema), async (req, res) => {
    const data = res.locals['body'] as UsabilityResponseData;
    const session = readSessionToken(req.cookies?.[SESSION_COOKIE]);
    const score = susScore(data.answers);
    await prisma.usabilityResponse.create({
      data: {
        role: data.role,
        device: data.device,
        answers: data.answers,
        score,
        features: data.features,
        comments: data.comments ?? null,
        userId: session?.sub ?? null,
      },
    });
    res.status(201).json({ message: 'Thank you for helping us improve VetNexa.' });
  });

  router.get('/summary', authenticate(prisma), authorize('ADMIN'), async (_req, res) => {
    const rows = await prisma.usabilityResponse.findMany({ orderBy: { createdAt: 'desc' } });
    const scores = rows.map((row) => row.score);
    const mean = (values: number[]) =>
      values.length
        ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
        : null;
    const sorted = [...scores].sort((a, b) => a - b);
    const median = sorted.length
      ? sorted.length % 2
        ? sorted[(sorted.length - 1) / 2]!
        : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2
      : null;

    const groupBy = (key: 'role' | 'device') => {
      const groups: Record<string, number[]> = {};
      for (const row of rows) (groups[row[key]] ??= []).push(row.score);
      return Object.fromEntries(
        Object.entries(groups).map(([name, values]) => [
          name,
          { responses: values.length, meanScore: mean(values)! },
        ]),
      );
    };
    const features: Record<string, number> = {};
    for (const row of rows) {
      for (const feature of row.features as string[])
        features[feature] = (features[feature] ?? 0) + 1;
    }
    const meanScore = mean(scores);
    const summary: UsabilitySummary = {
      responses: rows.length,
      meanScore,
      medianScore: median,
      grade: meanScore === null ? null : susGrade(meanScore),
      questionMeans: Array.from({ length: 10 }, (_, index) =>
        mean(rows.map((row) => (row.answers as number[])[index]!)),
      ),
      byRole: groupBy('role'),
      byDevice: groupBy('device'),
      features,
      comments: rows
        .filter((row) => row.comments)
        .slice(0, 50)
        .map((row) => ({
          comment: row.comments!,
          role: row.role,
          score: row.score,
          createdAt: row.createdAt.toISOString(),
        })),
    };
    res.json({ summary });
  });

  return router;
}
