import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FAILED_TILES_BEFORE_NOTICE, OsmTiles } from './OsmTiles';

type Handlers = { tileload: () => void; tileerror: () => void };
let handlers: Handlers;

// Only the tile layer's load and error events matter here, so Leaflet itself is not needed.
vi.mock('react-leaflet', () => ({
  TileLayer: (props: { eventHandlers: Handlers }) => {
    handlers = props.eventHandlers;
    return null;
  },
}));

describe('OsmTiles', () => {
  it('says the map could not load when its pictures keep failing', () => {
    render(<OsmTiles />);
    act(() => {
      for (let i = 1; i < FAILED_TILES_BEFORE_NOTICE; i += 1) handlers.tileerror();
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => handlers.tileerror());
    expect(screen.getByRole('status')).toHaveTextContent(/could not be loaded/);
  });

  it('stays quiet when some pictures load and a few fail', () => {
    render(<OsmTiles />);
    act(() => {
      handlers.tileload();
      for (let i = 0; i < FAILED_TILES_BEFORE_NOTICE + 2; i += 1) handlers.tileerror();
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
