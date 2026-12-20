import axe from 'axe-core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoOwner, mockApi, renderRoute } from '../../test/render';

afterEach(() => {
  vi.unstubAllGlobals();
});

const me = (user: object) => ({ status: 200, body: { user } });

const sentBody = (fetchMock: ReturnType<typeof mockApi>, url: string) => {
  const call = fetchMock.mock.calls.find(
    ([u, init]) => u === url && (init?.method ?? 'GET') !== 'GET',
  );
  return call ? JSON.parse(String(call[1]!.body)) : undefined;
};

const vetUser = {
  ...demoOwner,
  id: 'v1',
  role: 'VET',
  vetProfile: {
    licenseNumber: 'SLVC-1234',
    specialization: null,
    yearsExperience: null,
    bio: null,
    clinicId: null,
    isVerified: true,
  },
};

describe('My account page', () => {
  it('saves name, phone and town and is accessible', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': me(demoOwner),
      'PATCH /api/auth/me': me({ ...demoOwner, city: 'Kandy' }),
    });
    renderRoute('/dashboard/account');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My account' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Professional profile' })).not.toBeInTheDocument();

    const details = screen.getByRole('form', { name: 'Your details' });
    const city = within(details).getByLabelText(/Town or city/);
    await userEvent.clear(city);
    await userEvent.type(city, 'Kandy');
    await userEvent.click(within(details).getByRole('button', { name: 'Save details' }));

    expect(await screen.findByText('Your details have been saved.')).toBeInTheDocument();
    expect(sentBody(fetchMock, '/api/auth/me')).toEqual({
      firstName: 'Nimali',
      lastName: 'Perera',
      phone: '0771234567',
      city: 'Kandy',
    });

    const result = await axe.run(document.body, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it('turns emails about consultations and reminders off and on', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': me(demoOwner),
      'PUT /api/auth/me/notifications': me({ ...demoOwner, emailNotifications: false }),
    });
    renderRoute('/dashboard/account');

    const toggle = await screen.findByRole('checkbox', { name: /Email me about consultations/ });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);

    expect(await screen.findByText(/Emails are off/)).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
    expect(sentBody(fetchMock, '/api/auth/me/notifications')).toEqual({
      emailNotifications: false,
    });
  });

  it('lets an owner switch WhatsApp messages on, off by default', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': me(demoOwner),
      'PUT /api/auth/me/notifications': me({ ...demoOwner, whatsappNotifications: true }),
    });
    renderRoute('/dashboard/account');

    const toggle = await screen.findByRole('checkbox', { name: /Send me WhatsApp messages/ });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/Messages go to 0771234567/)).toBeInTheDocument();
    await userEvent.click(toggle);

    expect(await screen.findByText('WhatsApp messages are on.')).toBeInTheDocument();
    expect(toggle).toBeChecked();
    expect(sentBody(fetchMock, '/api/auth/me/notifications')).toEqual({
      whatsappNotifications: true,
    });
  });

  it('asks for a mobile number before WhatsApp messages can reach the owner', async () => {
    mockApi({ 'GET /api/auth/session': me({ ...demoOwner, phone: null }) });
    renderRoute('/dashboard/account');
    expect(await screen.findByText(/Add a Sri Lankan mobile number/)).toBeInTheDocument();
  });

  it('does not offer WhatsApp messages to vets', async () => {
    mockApi({ 'GET /api/auth/session': me(vetUser) });
    renderRoute('/dashboard/account');
    await screen.findByRole('heading', { name: 'Professional profile' });
    expect(
      screen.queryByRole('checkbox', { name: /Send me WhatsApp messages/ }),
    ).not.toBeInTheDocument();
  });

  it('shows a wrong current password next to the field', async () => {
    mockApi({
      'GET /api/auth/session': me(demoOwner),
      'PUT /api/auth/me/password': {
        status: 422,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Your current password is not correct',
            details: [
              { field: 'currentPassword', message: 'Your current password is not correct' },
            ],
          },
        },
      },
    });
    renderRoute('/dashboard/account');

    const form = await screen.findByRole('form', { name: 'Change password' });
    await userEvent.type(within(form).getByLabelText('Current password'), 'Wrong1234');
    await userEvent.type(within(form).getByLabelText('New password'), 'Brand9New');
    await userEvent.type(within(form).getByLabelText('Type the new password again'), 'Brand9New');
    await userEvent.click(within(form).getByRole('button', { name: 'Change password' }));

    expect(
      await within(form).findByText('Your current password is not correct'),
    ).toBeInTheDocument();
  }, 15_000);

  it('asks for a new password first after a temporary one', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': me({ ...demoOwner, mustChangePassword: true }),
      'PUT /api/auth/me/password': me({ ...demoOwner, mustChangePassword: false }),
    });
    renderRoute('/dashboard/account');

    expect(await screen.findByText(/signed in with a temporary password/)).toBeInTheDocument();
    const forms = screen.getAllByRole('form');
    // Only the password form: the API refuses the others until the password is changed.
    expect(forms).toHaveLength(1);
    expect(forms[0]).toHaveAccessibleName('Choose your own password');

    await userEvent.type(within(forms[0]!).getByLabelText('Temporary password'), 'Kp7m-Rx4t-Qa9w');
    await userEvent.type(within(forms[0]!).getByLabelText('New password'), 'Brand9New');
    await userEvent.type(
      within(forms[0]!).getByLabelText('Type the new password again'),
      'Brand9New',
    );
    await userEvent.click(within(forms[0]!).getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText(/Your password has been changed/)).toBeInTheDocument();
    expect(screen.queryByText(/signed in with a temporary password/)).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Your details' })).toBeInTheDocument();
    expect(sentBody(fetchMock, '/api/auth/me/password')).toEqual({
      currentPassword: 'Kp7m-Rx4t-Qa9w',
      newPassword: 'Brand9New',
      confirmPassword: 'Brand9New',
    });
  }, 15_000);

  it('lets a vet write a bio and set their experience', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': me(vetUser),
      'PUT /api/auth/me/vet-details': me(vetUser),
    });
    renderRoute('/dashboard/account');

    const form = await screen.findByRole('form', { name: 'Professional profile' });
    expect(within(form).getByText('SLVC-1234')).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText(/Specialisation/), 'Surgery');
    await userEvent.type(within(form).getByLabelText(/Years of experience/), '8');
    await userEvent.type(within(form).getByLabelText(/About you/), 'I love cats.');
    await userEvent.click(within(form).getByRole('button', { name: 'Save professional profile' }));

    expect(
      await screen.findByText('Your professional profile has been saved.'),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, '/api/auth/me/vet-details')).toEqual({
      specialization: 'Surgery',
      yearsExperience: 8,
      bio: 'I love cats.',
    });
  });

  it('sends someone with a temporary password to My account after signing in', async () => {
    mockApi({
      'GET /api/auth/session': {
        status: 401,
        body: { error: { code: 'UNAUTHORIZED', message: 'Please sign in to continue' } },
      },
      'POST /api/auth/login': me({ ...demoOwner, mustChangePassword: true }),
    });
    const { router } = renderRoute('/login');

    await userEvent.type(await screen.findByLabelText('Email address'), demoOwner.email);
    await userEvent.type(screen.getByLabelText('Password'), 'Kp7m-Rx4t-Qa9w');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/account'));
  });
});

describe('temporary password: the website keeps the user on My account', () => {
  it('sends every other signed-in page to My account until the password is changed', async () => {
    mockApi({ 'GET /api/auth/session': me({ ...demoOwner, mustChangePassword: true }) });
    const { router } = renderRoute('/dashboard/pets');

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/account'));
    expect(
      await screen.findByRole('form', { name: 'Choose your own password' }),
    ).toBeInTheDocument();
  });
});

const kasun = (phone: string | null) => ({
  id: 'u1',
  email: 'u1@example.com',
  firstName: 'Kasun',
  lastName: 'Silva',
  phone,
  role: 'OWNER',
  status: 'ACTIVE',
  city: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  lastLoginAt: null,
  vetProfile: null,
  petCount: 1,
});

const usersPage = (phone: string | null) => ({
  'GET /api/auth/session': me({ ...demoOwner, id: 'admin-1', role: 'ADMIN' }),
  'GET /api/admin/users?page=1': {
    status: 200,
    body: { users: [kasun(phone)], page: 1, pageSize: 20, total: 1, pages: 1 },
  },
  'POST /api/admin/users/u1/temporary-password': {
    status: 200,
    body: { temporaryPassword: 'Kp7m-Rx4t-Qa9w' },
  },
});

describe('temporary password from an administrator', () => {
  it('is only issued after the admin records an identity check, and shown once', async () => {
    const fetchMock = mockApi(usersPage('0771234567'));
    renderRoute('/dashboard/admin/users');

    const row = (await screen.findByText('u1@example.com')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Temporary password' }));
    const form = within(row).getByRole('form', { name: 'Identity check for Kasun Silva' });
    expect(within(form).getByText('Mobile on the account: 0771234567')).toBeInTheDocument();

    // Nothing is sent until the check is recorded.
    await userEvent.click(within(form).getByRole('button', { name: 'Issue temporary password' }));
    expect(
      await within(form).findByText('Choose how you checked who they are'),
    ).toBeInTheDocument();
    expect(
      within(form).getByText('Confirm that you have checked their identity'),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, '/api/admin/users/u1/temporary-password')).toBeUndefined();

    await userEvent.click(within(form).getByLabelText(/called back the mobile number/));
    await userEvent.type(
      within(form).getByLabelText('What did you check?'),
      'Called the number on file; confirmed pet names.',
    );
    await userEvent.click(within(form).getByLabelText(/confirmed this person owns the account/));
    await userEvent.click(within(form).getByRole('button', { name: 'Issue temporary password' }));

    expect(await within(row).findByText('Kp7m-Rx4t-Qa9w')).toBeInTheDocument();
    expect(sentBody(fetchMock, '/api/admin/users/u1/temporary-password')).toEqual({
      identityCheck: 'PHONE_CALLBACK',
      note: 'Called the number on file; confirmed pet names.',
      identityConfirmed: true,
    });
    await userEvent.click(within(row).getByRole('button', { name: 'Done' }));
    expect(within(row).queryByText('Kp7m-Rx4t-Qa9w')).not.toBeInTheDocument();
  }, 15_000);

  it('cannot use a call-back when the account has no mobile number', async () => {
    mockApi(usersPage(null));
    renderRoute('/dashboard/admin/users');

    const row = (await screen.findByText('u1@example.com')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Temporary password' }));
    expect(within(row).getByLabelText(/called back the mobile number/)).toBeDisabled();
    expect(within(row).getByLabelText(/checked photo ID/)).toBeEnabled();
  });
});
