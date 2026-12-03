import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageLoader } from '../../components/ui/PageLoader';
import { StarRating } from '../../components/ui/Stars';
import { AdminHeader, formatDay } from '../admin/AdminBits';
import {
  useModerateRescueReview,
  useReportedRescueReviews,
  type ReportedRescueReview,
} from './useRescues';
import '../admin/admin.css';

function ReviewItem({ review }: { review: ReportedRescueReview }) {
  const moderate = useModerateRescueReview();
  const hidden = review.status === 'REJECTED';
  return (
    <li className={`admin-item${hidden ? ' admin-row--muted' : ''}`}>
      <div className="admin-item__head">
        <div>
          <strong>
            <Link to={`/adopt/rescues/${review.rescue.id}`}>{review.rescue.name}</Link>
          </strong>
          <span className="admin-sub">
            {review.author.name} ({review.author.email}) · {formatDay(review.createdAt)}
          </span>
        </div>
        <span className={hidden ? 'badge badge--neutral' : 'badge badge--warning'}>
          {hidden
            ? 'Hidden'
            : `Reported ${review.reportCount} time${review.reportCount === 1 ? '' : 's'}`}
        </span>
      </div>
      <StarRating value={review.rating} />
      {review.title && <p className="admin-item__title">{review.title}</p>}
      <p className="pre-line">{review.comment}</p>
      {review.reasons.length > 0 && (
        <ul className="admin-sub">
          {review.reasons.map((reason, index) => (
            <li key={index}>Reason given: “{reason}”</li>
          ))}
        </ul>
      )}
      <div className="admin-actions">
        {!hidden && (
          <Button
            size="sm"
            variant="secondary"
            loading={moderate.isPending && moderate.variables?.status === 'REJECTED'}
            loadingText="Saving…"
            onClick={() => moderate.mutate({ id: review.id, status: 'REJECTED' })}
          >
            Hide review
          </Button>
        )}
        <Button
          size="sm"
          variant={hidden ? 'primary' : 'secondary'}
          loading={moderate.isPending && moderate.variables?.status === 'APPROVED'}
          loadingText="Saving…"
          onClick={() => moderate.mutate({ id: review.id, status: 'APPROVED' })}
        >
          {hidden ? 'Show again' : 'Keep and clear reports'}
        </Button>
        {moderate.isError && <Alert tone="error">{moderate.error.message}</Alert>}
      </div>
    </li>
  );
}

/** Admin: rescue reviews that people reported, and ones already hidden. */
export function AdminRescueReviewsPage() {
  const reviews = useReportedRescueReviews();

  return (
    <>
      <AdminHeader
        title="Rescue reviews"
        intro="Reviews of rescues appear straight away. Anyone can report one; check reported reviews here and hide those that are abusive, spam or untrue."
      />
      <div className="card">
        {reviews.isPending && <PageLoader label="Loading reviews…" />}
        {reviews.isError && <Alert tone="error">{reviews.error.message}</Alert>}
        {reviews.isSuccess && reviews.data.length === 0 && (
          <div className="empty-state">
            <p>No reported or hidden rescue reviews.</p>
          </div>
        )}
        {reviews.isSuccess && reviews.data.length > 0 && (
          <ul className="admin-list">
            {reviews.data.map((review) => (
              <ReviewItem key={review.id} review={review} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
