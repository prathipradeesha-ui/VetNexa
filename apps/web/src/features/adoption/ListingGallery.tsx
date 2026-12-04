import { X } from 'lucide-react';
import { useState } from 'react';
import { PhotoPicker } from '../../components/ui/PhotoPicker';
import { ListingPhoto } from './ListingBits';
import { useListingPhotoActions, type ListingDetail } from './useAdoption';
import './adoption.css';

/** Up to 4 extra photos after the main one: 5 photos per ad in all. */
export const MAX_EXTRA_PHOTOS = 4;

/**
 * The ad's photos: the selected one large, with small pictures underneath to switch.
 * Ads with only the main photo (or none) look exactly as before.
 */
export function ListingGallery({ listing }: { listing: ListingDetail }) {
  const all = [
    ...(listing.photoUrl ? [{ id: 'main', url: listing.photoUrl }] : []),
    ...(listing.photos ?? []),
  ];
  const [selectedId, setSelectedId] = useState('main');
  const selected = all.find((photo) => photo.id === selectedId) ?? all[0];

  if (all.length <= 1 || !selected) {
    return <ListingPhoto listing={listing} className="listing-photo--large" />;
  }
  return (
    <div className="listing-gallery">
      <img
        src={selected.url}
        alt={`Photo ${all.indexOf(selected) + 1} of ${all.length} of ${listing.name}`}
        className="listing-photo listing-photo--large"
      />
      <ul className="listing-gallery__thumbs" aria-label={`More photos of ${listing.name}`}>
        {all.map((photo, index) => (
          <li key={photo.id}>
            <button
              type="button"
              className="listing-gallery__thumb"
              aria-pressed={photo.id === selected.id}
              aria-label={`Show photo ${index + 1} of ${all.length}`}
              onClick={() => setSelectedId(photo.id)}
            >
              <img src={photo.url} alt="" loading="lazy" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Rescuer: add or remove the extra photos of their ad. */
export function ExtraPhotosManager({ listing }: { listing: ListingDetail }) {
  const { add, remove } = useListingPhotoActions(listing.id);
  const photos = listing.photos ?? [];
  const full = photos.length >= MAX_EXTRA_PHOTOS;

  return (
    <section className="card extra-photos" aria-labelledby="extra-photos-heading">
      <h2 id="extra-photos-heading">More photos</h2>
      <p className="muted">
        Add up to {MAX_EXTRA_PHOTOS} more photos so families can see {listing.name} from different
        sides. The main photo above shows first.
      </p>
      {photos.length > 0 && (
        <ul className="extra-photos__list">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <img src={photo.url} alt={`Extra photo ${index + 1} of ${listing.name}`} />
              <button
                type="button"
                className="extra-photos__remove"
                aria-label={`Remove extra photo ${index + 1}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(photo.id)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {full ? (
        <p className="muted">This ad has the most photos allowed (5). Remove one to add another.</p>
      ) : (
        <PhotoPicker
          label={`Add another photo of ${listing.name}`}
          hasPhoto={false}
          uploading={add.isPending}
          onUpload={(file, onError) => add.mutate(file, { onError: (e) => onError(e.message) })}
        />
      )}
    </section>
  );
}
