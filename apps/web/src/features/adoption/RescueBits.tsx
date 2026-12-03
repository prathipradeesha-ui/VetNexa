import { zodResolver } from '@hookform/resolvers/zod';
import { reviewSchema, type ReviewData, type ReviewInput } from '@vetnexa/shared';
import { Flag, HandHeart, MessageSquarePlus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextField } from '../../components/ui/FormField';
import { StarInput, StarRating } from '../../components/ui/Stars';
import { applyServerErrors, hasFieldErrors } from '../../lib/form-errors';
import { useCurrentUser } from '../auth/useAuth';
import {
  useReportRescueReview,
  useSaveRescueReview,
  type RescueDetail,
  type RescueReview,
  type RescueSummary,
} from './useRescues';
import './rescues.css';

const reviewDate = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

/** "Rescue" badge, rescue name and star rating, linking to the rescue's page. */
export function RescueLink({ rescue }: { rescue?: RescueSummary | null }) {
  if (!rescue) return null; // ads posted by admins, or older data, show as before
  return (
    <Link to={`/adopt/rescues/${rescue.id}`} className="rescue-link">
      <span className="badge badge--info">
        <HandHeart size={12} aria-hidden="true" /> Rescue
      </span>
      <span className="rescue-link__name">{rescue.name}</span>
      {rescue.reviewCount > 0 ? (
        <span className="rescue-link__rating">
          <StarRating value={rescue.averageRating} size={13} />
          <span className="muted">({rescue.reviewCount})</span>
        </span>
      ) : (
        <span className="muted rescue-link__rating">No reviews yet</span>
      )}
    </Link>
  );
}

/** Rating summary, the viewer's own review form, and the list of reviews for a rescue. */
export function RescueReviewSection({ rescue }: { rescue: RescueDetail }) {
  const { data: user } = useCurrentUser();
  const location = useLocation();
  const [editing, setEditing] = useState(false);
  const maxCount = Math.max(1, ...rescue.ratingDistribution.map((row) => row.count));

  return (
    <section className="card" id="reviews" aria-labelledby="reviews-heading">
      <h2 id="reviews-heading">Reviews</h2>

      {rescue.reviewCount > 0 && (
        <div className="rating-summary">
          <div className="rating-summary__score">
            <strong>{rescue.averageRating.toFixed(1)}</strong>
            <StarRating value={rescue.averageRating} size={18} />
            <span className="muted">
              {rescue.reviewCount} review{rescue.reviewCount === 1 ? '' : 's'}
            </span>
          </div>
          <ul className="rating-bars" aria-label="Rating breakdown">
            {rescue.ratingDistribution.map((row) => (
              <li key={row.stars}>
                <span>{row.stars} ★</span>
                <span className="rating-bars__track" aria-hidden="true">
                  <span style={{ width: `${(row.count / maxCount) * 100}%` }} />
                </span>
                <span className="sr-only">
                  {row.stars} stars: {row.count} review{row.count === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true">{row.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!user && (
        <p className="review-prompt">
          <MessageSquarePlus size={18} aria-hidden="true" />
          <span>
            Adopted from or worked with this rescue?{' '}
            <Link to="/login" state={{ from: location.pathname }}>
              Sign in
            </Link>{' '}
            to share your experience.
          </span>
        </p>
      )}
      {rescue.isMe && (
        <p className="muted review-prompt">
          This is your rescue page. Reviews come from the people you have helped.
        </p>
      )}
      {rescue.canReview && (rescue.myReview === null || editing) && (
        <RescueReviewForm
          rescueId={rescue.id}
          existing={rescue.myReview}
          onDone={() => setEditing(false)}
        />
      )}
      {rescue.canReview && rescue.myReview && !editing && (
        <div className="review-prompt review-prompt--mine">
          <span>
            You reviewed this rescue ({rescue.myReview.rating} stars).
            {rescue.myReview.status === 'REJECTED' &&
              ' An administrator has hidden your review from the page.'}
          </span>
          <button
            type="button"
            className="link-button link-button--primary"
            onClick={() => setEditing(true)}
          >
            Edit your review
          </button>
        </div>
      )}

      {rescue.reviews.length === 0 ? (
        <p className="muted">No reviews yet.</p>
      ) : (
        <ul className="review-list">
          {rescue.reviews.map((review) => (
            <ReviewItem key={review.id} review={review} signedIn={Boolean(user)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewItem({ review, signedIn }: { review: RescueReview; signedIn: boolean }) {
  const report = useReportRescueReview();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const reported = review.reportedByMe || report.isSuccess;
  const reasonId = `report-reason-${review.id}`;

  return (
    <li className="review">
      <div className="review__header">
        <StarRating value={review.rating} size={15} />
        {review.title && <strong>{review.title}</strong>}
      </div>
      <p>{review.comment}</p>
      <span className="review__meta">
        {review.author}
        {review.isMine && ' (you)'} · {reviewDate.format(new Date(review.createdAt))}
      </span>
      {signedIn && !review.isMine && (
        <div className="review-report">
          {reported ? (
            <span className="muted">Reported. An administrator will check it.</span>
          ) : open ? (
            <form
              className="review-report__form"
              onSubmit={(event) => {
                event.preventDefault();
                report.mutate({ reviewId: review.id, reason: reason.trim() || undefined });
              }}
            >
              <label htmlFor={reasonId} className="sr-only">
                Why are you reporting this review?
              </label>
              <input
                id={reasonId}
                className="input"
                maxLength={300}
                placeholder="Why? e.g. untrue, abusive or spam (optional)"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <Button type="submit" size="sm" variant="secondary" loading={report.isPending}>
                Send report
              </Button>
              <button type="button" className="link-button" onClick={() => setOpen(false)}>
                Cancel
              </button>
              {report.isError && <Alert tone="error">{report.error.message}</Alert>}
            </form>
          ) : (
            <button type="button" className="link-button" onClick={() => setOpen(true)}>
              <Flag size={13} aria-hidden="true" /> Report
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function RescueReviewForm({
  rescueId,
  existing,
  onDone,
}: {
  rescueId: string;
  existing: RescueDetail['myReview'];
  onDone: () => void;
}) {
  const { save, remove } = useSaveRescueReview(rescueId);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ReviewInput, unknown, ReviewData>({
    resolver: zodResolver(reviewSchema),
    defaultValues: {
      rating: existing?.rating,
      title: existing?.title ?? '',
      comment: existing?.comment ?? '',
    },
  });

  const onSubmit = (data: ReviewData) =>
    save.mutate(data, {
      onSuccess: onDone,
      onError: (error) => applyServerErrors(error, setError),
    });

  return (
    <form className="review-form" onSubmit={handleSubmit(onSubmit)} noValidate>
      <h3>{existing ? 'Edit your review' : 'Write a review'}</h3>
      {save.isError && !hasFieldErrors(save.error) && (
        <Alert tone="error">{save.error.message}</Alert>
      )}
      <Controller
        control={control}
        name="rating"
        render={({ field, fieldState }) => (
          <StarInput
            value={field.value === undefined ? undefined : Number(field.value)}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      <TextField
        label="Headline"
        optional
        placeholder="e.g. Kind, honest and helpful"
        error={errors.title?.message}
        {...register('title')}
      />
      <FieldWrapper id="rescue-review-comment" label="Your review" error={errors.comment?.message}>
        <textarea
          id="rescue-review-comment"
          className="textarea"
          rows={4}
          placeholder="How did the rescue treat you and the animal? Other families will find this helpful."
          aria-invalid={errors.comment ? true : undefined}
          {...register('comment')}
        />
      </FieldWrapper>
      <div className="form-actions">
        {existing && (
          <>
            <button
              type="button"
              className="link-button"
              onClick={() => remove.mutate(undefined, { onSuccess: onDone })}
              disabled={remove.isPending}
            >
              Delete review
            </button>
            <Button variant="secondary" onClick={onDone}>
              Cancel
            </Button>
          </>
        )}
        <Button type="submit" loading={save.isPending} loadingText="Posting…">
          {existing ? 'Update review' : 'Post review'}
        </Button>
      </div>
    </form>
  );
}
