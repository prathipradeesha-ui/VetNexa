import axe from 'axe-core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoOwner, mockApi, renderRoute, signedOut } from '../../test/render';

afterEach(() => {
  vi.unstubAllGlobals();
});

const rescuerUser = {
  ...demoOwner,
  id: 'r1',
  firstName: 'Dilan',
  fullName: 'Dilan G',
  role: 'RESCUER',
};
const adminUser = { ...demoOwner, id: 'a1', role: 'ADMIN' };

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
  photoUrl: null,
  status: 'AVAILABLE',
  createdAt: '2026-11-01T00:00:00.000Z',
  rescuer: 'Dilan G.',
};

const rescue = {
  id: 'r1',
  name: 'Paws of Colombo',
  about: 'Volunteers rescuing street dogs and cats.',
  phone: '0771234567',
  website: 'https://paws.example.lk',
  city: 'Colombo',
  memberSince: '2026-01-10T00:00:00.000Z',
  rehomedCount: 12,
  averageRating: 4.5,
  reviewCount: 2,
  ratingDistribution: [
    { stars: 5, count: 1 },
    { stars: 4, count: 1 },
    { stars: 3, count: 0 },
    { stars: 2, count: 0 },
    { stars: 1, count: 0 },
  ],
  listings: [coco],
  reviews: [
    {
      id: 'rv1',
      rating: 5,
      title: 'So caring',
      comment: 'They checked on Coco after she came home.',
      createdAt: '2026-11-20T00:00:00.000Z',
      author: 'Kasun S.',
      isMine: false,
      reportedByMe: false,
    },
  ],
  myReview: null,
  isMe: false,
  canReview: false,
};

describe('rescues in the Adopt tab', () => {
  it('shows the rescue badge, name and rating on adoption cards', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/adoption/listings': {
        status: 200,
        body: {
          listings: [
            {
              ...coco,
              rescue: { id: 'r1', name: 'Paws of Colombo', averageRating: 4.5, reviewCount: 2 },
            },
          ],
          cities: ['Colombo'],
        },
      },
    });
    renderRoute('/adopt');

    const link = await screen.findByRole('link', { name: /Paws of Colombo/ });
    expect(link).toHaveAttribute('href', '/adopt/rescues/r1');
    expect(within(link).getByText('Rescue')).toBeInTheDocument();
    expect(within(link).getByRole('img', { name: '4.5 out of 5 stars' })).toBeInTheDocument();
  });

  it('shows a public rescue page with animals and reviews, and no WCAG problems', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/adoption/rescues/r1': { status: 200, body: { rescue } },
    });
    renderRoute('/adopt/rescues/r1');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Paws of Colombo' }),
    ).toBeInTheDocument();
    expect(screen.getByText('animals rehomed on VetNexa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Coco' })).toHaveAttribute('href', '/adopt/l1');
    expect(screen.getByRole('link', { name: '0771234567' })).toHaveAttribute(
      'href',
      'tel:0771234567',
    );
    const reviews = within(screen.getByRole('region', { name: 'Reviews' }));
    expect(reviews.getByText('They checked on Coco after she came home.')).toBeInTheDocument();
    expect(reviews.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(reviews.queryByRole('button', { name: /Report/ })).not.toBeInTheDocument();

    const result = await axe.run(document.body, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it('lets a signed-in user post a review', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: demoOwner } },
      'GET /api/adoption/rescues/r1': {
        status: 200,
        body: { rescue: { ...rescue, canReview: true } },
      },
      'PUT /api/adoption/rescues/r1/reviews/mine': {
        status: 200,
        body: { review: { id: 'rv9', rating: 4, title: null, comment: 'Kind and honest people.' } },
      },
    });
    renderRoute('/adopt/rescues/r1');

    await userEvent.click(await screen.findByRole('button', { name: 'Post review' }));
    expect(await screen.findByText('Please choose a star rating')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: '4 stars, Very good' }));
    await userEvent.type(screen.getByLabelText('Your review'), 'Kind and honest people.');
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
      expect(JSON.parse(call![1]!.body as string)).toEqual({
        rating: 4,
        comment: 'Kind and honest people.',
      });
    });
  });

  it('lets a signed-in user report a review with a reason', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: demoOwner } },
      'GET /api/adoption/rescues/r1': {
        status: 200,
        body: { rescue: { ...rescue, canReview: true } },
      },
      'POST /api/adoption/rescue-reviews/rv1/report': { status: 204 },
    });
    renderRoute('/adopt/rescues/r1');

    await userEvent.click(await screen.findByRole('button', { name: 'Report' }));
    await userEvent.type(screen.getByLabelText('Why are you reporting this review?'), 'Spam');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));

    expect(
      await screen.findByText(/Reported\. An administrator will check it/),
    ).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(call![1]!.body as string)).toEqual({ reason: 'Spam' });
  });

  it('does not offer a review form to the rescue on its own page', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: rescuerUser } },
      'GET /api/adoption/rescues/r1': { status: 200, body: { rescue: { ...rescue, isMe: true } } },
    });
    renderRoute('/adopt/rescues/r1');

    expect(await screen.findByRole('link', { name: 'Edit rescue profile' })).toHaveAttribute(
      'href',
      '/dashboard/rescue-profile',
    );
    expect(screen.queryByRole('button', { name: 'Post review' })).not.toBeInTheDocument();
    expect(screen.getByText(/This is your rescue page/)).toBeInTheDocument();
  });

  it('lets a rescuer save their rescue profile', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: rescuerUser } },
      'GET /api/adoption/rescue-profile': { status: 200, body: { profile: null } },
      'PUT /api/adoption/rescue-profile': {
        status: 200,
        body: {
          profile: {
            orgName: 'Paws of Colombo',
            about: null,
            phone: null,
            website: null,
            city: null,
          },
        },
      },
    });
    renderRoute('/dashboard/rescue-profile');

    await userEvent.type(
      await screen.findByLabelText('Rescue or organisation name'),
      'Paws of Colombo',
    );
    await userEvent.type(screen.getByLabelText(/Website or social page/), 'paws');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText(/Enter a full web address/)).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText(/Website or social page/));
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Your rescue profile has been saved.')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(call![1]!.body as string)).toEqual({ orgName: 'Paws of Colombo' });
  });

  it('lets an admin hide a reported rescue review', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: adminUser } },
      'GET /api/adoption/rescue-reviews/reported': {
        status: 200,
        body: {
          reviews: [
            {
              id: 'rv1',
              rating: 1,
              title: null,
              comment: 'Terrible people, avoid.',
              status: 'APPROVED',
              createdAt: '2026-11-20T00:00:00.000Z',
              author: { name: 'Kasun S.', email: 'kasun@example.com' },
              rescue: { id: 'r1', name: 'Paws of Colombo' },
              reportCount: 2,
              reasons: ['Never adopted from them'],
            },
          ],
        },
      },
      'PATCH /api/adoption/rescue-reviews/rv1': {
        status: 200,
        body: { review: { id: 'rv1', status: 'REJECTED' } },
      },
    });
    renderRoute('/dashboard/admin/rescue-reviews');

    expect(await screen.findByText('Reported 2 times')).toBeInTheDocument();
    expect(screen.getByText(/Never adopted from them/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rescue reviews' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide review' }));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
      expect(JSON.parse(call![1]!.body as string)).toEqual({ status: 'REJECTED' });
    });
  });
});
