import { useRef, useState } from 'react';
import { TileLayer } from 'react-leaflet';

/** Failed map pictures (with none loaded) before the map says it could not load. */
export const FAILED_TILES_BEFORE_NOTICE = 3;

/**
 * The OpenStreetMap picture layer used by every VetNexa map. When the pictures cannot be loaded
 * (no internet, or the free map service is busy), the map would otherwise stay blank with no
 * explanation, so a short note says so and that the rest of the page still works.
 */
export function OsmTiles() {
  const loaded = useRef(0);
  const failed = useRef(0);
  const [broken, setBroken] = useState(false);

  return (
    <>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
        eventHandlers={{
          tileload: () => {
            loaded.current += 1;
            setBroken(false);
          },
          tileerror: () => {
            failed.current += 1;
            if (loaded.current === 0 && failed.current >= FAILED_TILES_BEFORE_NOTICE) {
              setBroken(true);
            }
          },
        }}
      />
      {broken && (
        <p className="map-tiles-failed" role="status">
          The map pictures could not be loaded, so the map may look blank. Check your internet
          connection. Everything else on this page still works.
        </p>
      )}
    </>
  );
}
