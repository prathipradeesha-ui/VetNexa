import { ExternalLink } from 'lucide-react';
import { nearbyVetsEmbedUrl, nearbyVetsUrl, snapToGrid, type LatLng } from '../../lib/maps';

/**
 * Every vet clinic Google Maps knows around the user, wherever they are. VetNexa only lists
 * clinics whose details have been checked, so this map fills the gaps between them. The
 * position goes from the browser straight to Google; it is never sent to the VetNexa server.
 */
export function NearbyVetsMap({
  position,
  height = 360,
  headingLevel: Heading = 'h2',
}: {
  position: LatLng;
  height?: number;
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <section className="nearby-vets" aria-labelledby="nearby-vets-title">
      <Heading id="nearby-vets-title" className="nearby-vets__title">
        All vet clinics near you
      </Heading>
      <p className="field__hint">
        From Google Maps, around where you are now. Phone ahead to check the clinic is open and can
        see your pet.
      </p>
      <figure className="map-embed">
        <iframe
          title="Google Maps: vet clinics near you"
          src={nearbyVetsEmbedUrl(snapToGrid(position))}
          style={{ height }}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
        <figcaption>
          <span>Tap a red pin for the clinic's phone number and directions.</span>
          <a href={nearbyVetsUrl(position)} target="_blank" rel="noreferrer">
            <ExternalLink size={14} aria-hidden="true" /> Open in Google Maps
          </a>
        </figcaption>
      </figure>
    </section>
  );
}
