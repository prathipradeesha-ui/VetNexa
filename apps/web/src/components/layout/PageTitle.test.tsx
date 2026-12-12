import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderRoute, signedOut } from '../../test/render';
import { titleFor } from './PageTitle';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('page titles', () => {
  it('gives each page its own tab title', () => {
    expect(titleFor('/')).toBe('VetNexa – Rescue, adoption and care for dogs and cats');
    expect(titleFor('/adopt')).toBe('Adopt a dog or cat – VetNexa');
    expect(titleFor('/adopt/abc123')).toBe('Adopt this animal – VetNexa');
    // Rescuers look after rescued animals, not pets.
    expect(titleFor('/dashboard/pets', 'RESCUER')).toBe('Animals in my care – VetNexa');
    expect(titleFor('/dashboard/pets', 'OWNER')).toBe('My pets – VetNexa');
    expect(titleFor('/adopt/rescues/r1')).toBe('Rescue profile – VetNexa');
    expect(titleFor('/dashboard/pets/new')).toBe('Add a pet – VetNexa');
    expect(titleFor('/dashboard/pets/p1')).toBe('Pet profile – VetNexa');
    expect(titleFor('/no-such-page')).toBe('Page not found – VetNexa');
  });

  it('updates the tab title when a page opens', async () => {
    mockApi({ 'GET /api/auth/session': signedOut });
    renderRoute('/photo-credits');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Thank you to the photographers' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Photo credits – VetNexa'));
  });
});
