import { ArrowLeft, Globe, HandHeart, HeartHandshake, MapPin, Phone, Settings } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { PageLoader } from '../../components/ui/PageLoader';
import { StarRating } from '../../components/ui/Stars';
import { ListingLocation, ListingPhoto, ListingStatusBadge, listingSummary } from './ListingBits';
import { RescueReviewSection } from './RescueBits';
import { useRescue, type RescueDetail } from './useRescues';
import '../clinics/clinics.css';
import './adoption.css';
import './rescues.css';

const monthYear = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

/** Public page for a rescue: who they are, animals they are rehoming, and reviews. */
export function RescueProfilePage() {
  const { id = '' } = useParams();
  const rescue = useRescue(id);

  return (
    <div className="container clinic-detail">
      <Link to="/adopt" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> All dogs and cats
      </Link>
      {rescue.isPending && <PageLoader label="Loading…" />}
      {rescue.isError && <Alert tone="error">{rescue.error.message}</Alert>}
      {rescue.isSuccess && <RescueProfile rescue={rescue.data} />}
    </div>
  );
}

function RescueProfile({ rescue }: { rescue: RescueDetail }) {
  return (
    <div className="rescue-page">
      <header className="card rescue-hero">
        <div className="rescue-hero__title">
          <span className="badge badge--info">
            <HandHeart size={12} aria-hidden="true" /> Rescue
          </span>
          <h1>{rescue.name}</h1>
          {rescue.reviewCount > 0 ? (
            <a href="#reviews" className="rescue-link__rating">
              <StarRating value={rescue.averageRating} />
              <span>
                {rescue.averageRating.toFixed(1)} · {rescue.reviewCount} review
                {rescue.reviewCount === 1 ? '' : 's'}
              </span>
            </a>
          ) : (
            <span className="muted">No reviews yet</span>
          )}
        </div>

        <ul className="rescue-stats" aria-label="About this rescue">
          <li>
            <strong>{rescue.rehomedCount}</strong>
            <span>animal{rescue.rehomedCount === 1 ? '' : 's'} rehomed on VetNexa</span>
          </li>
          <li>
            <strong>{rescue.listings.length}</strong>
            <span>looking for a home now</span>
          </li>
          <li>
            <strong>{monthYear.format(new Date(rescue.memberSince))}</strong>
            <span>on VetNexa since</span>
          </li>
        </ul>

        {rescue.about && <p className="pre-line">{rescue.about}</p>}
        <ul className="rescue-contact">
          {rescue.city && (
            <li>
              <MapPin size={15} aria-hidden="true" /> {rescue.city}
            </li>
          )}
          {rescue.phone && (
            <li>
              <Phone size={15} aria-hidden="true" />{' '}
              <a href={`tel:${rescue.phone}`}>{rescue.phone}</a>
            </li>
          )}
          {rescue.website && (
            <li>
              <Globe size={15} aria-hidden="true" />{' '}
              <a href={rescue.website} target="_blank" rel="noopener noreferrer nofollow">
                {rescue.website.replace(/^https?:\/\//, '')}
              </a>
            </li>
          )}
        </ul>
        {rescue.isMe && (
          <Link to="/dashboard/rescue-profile" className="btn btn--secondary btn--sm">
            <Settings size={16} aria-hidden="true" /> Edit rescue profile
          </Link>
        )}
      </header>

      <section aria-labelledby="animals-heading">
        <h2 id="animals-heading">Animals looking for a home</h2>
        {rescue.listings.length === 0 ? (
          <div className="card empty-state">
            <HeartHandshake size={28} aria-hidden="true" />
            <p>No animals listed right now.</p>
          </div>
        ) : (
          <ul className="adopt-grid">
            {rescue.listings.map((listing) => (
              <li key={listing.id}>
                <article className="card adopt-card">
                  <ListingPhoto listing={listing} />
                  <div className="adopt-card__body">
                    <div className="adopt-card__title">
                      <h3>
                        <Link to={`/adopt/${listing.id}`}>{listing.name}</Link>
                      </h3>
                      <ListingStatusBadge status={listing.status} />
                    </div>
                    <p className="muted adopt-card__summary">{listingSummary(listing)}</p>
                    <ListingLocation city={listing.city} />
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RescueReviewSection rescue={rescue} />
    </div>
  );
}
