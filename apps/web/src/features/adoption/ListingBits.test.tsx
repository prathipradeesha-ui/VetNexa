import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ListingTraits } from './ListingBits';
import type { Listing } from './useAdoption';

const listing = (vaccination: Listing['vaccination']): Listing =>
  ({
    id: 'l-1',
    name: 'Max',
    vaccination,
    isNeutered: false,
    goodWithChildren: null,
    goodWithPets: null,
  }) as Listing;

describe('ListingTraits vaccination', () => {
  it('says a started course in words, apart from complete and not started', () => {
    const { rerender } = render(<ListingTraits listing={listing('STARTED')} />);
    expect(screen.getByText('Vaccinations started, course not finished')).toHaveClass(
      'trait--partial',
    );

    rerender(<ListingTraits listing={listing('COMPLETE')} />);
    expect(screen.getByText('Vaccinations complete for age')).toHaveClass('trait--yes');

    rerender(<ListingTraits listing={listing('NOT_STARTED')} />);
    expect(screen.getByText('Not vaccinated yet')).toHaveClass('trait--no');
  });
});
