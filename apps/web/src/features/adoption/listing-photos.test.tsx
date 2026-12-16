import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoOwner, mockApi, renderRoute, signedOut } from '../../test/render';

afterEach(() => {
  vi.unstubAllGlobals();
});

const rescuerUser = { ...demoOwner, id: 'r1', role: 'RESCUER' };

const coco = {
  id: 'l1',
  name: 'Coco',
  species: 'DOG',
  breed: 'Mixed breed',
  sex: 'FEMALE',
  ageGroup: 'YOUNG',
  approxAgeMonths: 10,
  size: 'Medium',
  city: 'Colombo',
  description: 'A playful young dog who loves car rides.',
  healthSummary: null,
  vaccination: 'COMPLETE',
  isNeutered: true,
  goodWithChildren: true,
  goodWithPets: null,
  photoUrl: '/uploads/adoption/main.webp',
  status: 'AVAILABLE',
  createdAt: '2026-11-01T00:00:00.000Z',
  rescuer: 'Dilan G.',
  rescue: null,
  isMine: false,
  myApplication: null,
  canApply: false,
};

describe('adoption ad photos', () => {
  it('shows extra photos as a gallery you can switch between', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/adoption/listings/l1': {
        status: 200,
        body: {
          listing: {
            ...coco,
            photos: [
              { id: 'p1', url: '/uploads/adoption/two.webp' },
              { id: 'p2', url: '/uploads/adoption/three.webp' },
            ],
          },
        },
      },
    });
    renderRoute('/adopt/l1');

    const big = await screen.findByRole('img', { name: 'Photo 1 of 3 of Coco' });
    expect(big).toHaveAttribute('src', '/uploads/adoption/main.webp');
    await userEvent.click(screen.getByRole('button', { name: 'Show photo 3 of 3' }));
    expect(screen.getByRole('img', { name: 'Photo 3 of 3 of Coco' })).toHaveAttribute(
      'src',
      '/uploads/adoption/three.webp',
    );
    expect(screen.getByRole('button', { name: 'Show photo 3 of 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows a single photo exactly as before when there are no extras', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/adoption/listings/l1': { status: 200, body: { listing: coco } },
    });
    renderRoute('/adopt/l1');

    expect(await screen.findByRole('img', { name: 'Photo of Coco' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show photo/ })).not.toBeInTheDocument();
  });

  it('lets the rescuer remove an extra photo, and stops at 5 photos', async () => {
    const photos = [1, 2, 3, 4].map((n) => ({ id: `p${n}`, url: `/uploads/adoption/${n}.webp` }));
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: rescuerUser } },
      'GET /api/adoption/listings/l1/applications': {
        status: 200,
        body: { listing: coco, applications: [] },
      },
      'GET /api/adoption/listings/l1': {
        status: 200,
        body: { listing: { ...coco, isMine: true, photos } },
      },
      'DELETE /api/adoption/listings/l1/photos/p2': {
        status: 200,
        body: { photos: photos.filter((p) => p.id !== 'p2') },
      },
    });
    renderRoute('/dashboard/listings/l1');

    expect(await screen.findByRole('heading', { name: 'More photos' })).toBeInTheDocument();
    expect(screen.getByText(/most photos allowed \(5\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove extra photo 2' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true),
    );
  });
});
