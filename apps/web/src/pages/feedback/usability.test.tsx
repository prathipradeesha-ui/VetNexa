import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { demoOwner, mockApi, renderRoute, signedOut } from '../../test/render';

const signedInAdmin = { status: 200, body: { user: { ...demoOwner, role: 'ADMIN' } } };

describe('usability survey', () => {
  it('sends ten answers, the tester and device, and shows a thank-you', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': signedOut,
      'POST /api/usability': { status: 201, body: { message: 'Thank you' } },
    });
    renderRoute('/feedback');

    await screen.findByRole('heading', { name: /How easy was VetNexa to use/ });
    // Sending too early names what is missing.
    await userEvent.click(screen.getByRole('button', { name: 'Send my answers' }));
    expect(screen.getByText('Please answer statement 1.')).toBeInTheDocument();

    const statements = screen.getAllByRole('group').filter((g) => g.className === 'sus-item');
    expect(statements).toHaveLength(10);
    for (const statement of statements) {
      await userEvent.click(within(statement).getByRole('radio', { name: 'Agree' }));
    }
    await userEvent.click(screen.getByRole('radio', { name: 'Rescuer' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Phone' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Emergency help' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /I agree that my anonymous/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Send my answers' }));

    expect(await screen.findByRole('heading', { name: 'Thank you' })).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/usability')!;
    expect(JSON.parse(String(init!.body))).toMatchObject({
      answers: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      role: 'RESCUER',
      device: 'PHONE',
      features: ['emergency'],
      consent: true,
    });
  });

  it('shows administrators the average score with its grade and the comments', async () => {
    mockApi({
      'GET /api/auth/session': signedInAdmin,
      'GET /api/usability/summary': {
        status: 200,
        body: {
          summary: {
            responses: 6,
            meanScore: 78.3,
            medianScore: 80,
            grade: 'Good',
            questionMeans: [4.2, 1.8, 4.3, 1.5, 4, 2, 4.4, 1.7, 4.1, 1.9],
            byRole: { RESCUER: { responses: 4, meanScore: 80 } },
            byDevice: { PHONE: { responses: 6, meanScore: 78.3 } },
            features: { emergency: 5 },
            comments: [
              {
                comment: 'Map was very useful',
                role: 'RESCUER',
                score: 85,
                createdAt: '2026-12-12T08:00:00Z',
              },
            ],
          },
        },
      },
    });
    renderRoute('/dashboard/admin/usability');

    expect(await screen.findByText('78.3')).toBeInTheDocument();
    expect(screen.getByText(/Good · the published average is about 68/)).toBeInTheDocument();
    expect(screen.getByText('Map was very useful')).toBeInTheDocument();
    expect(screen.getByText('Rescuer: 80 (4)')).toBeInTheDocument();
  });
});
