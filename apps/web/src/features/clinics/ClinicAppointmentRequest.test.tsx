import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { mockApi, signedOut } from '../../test/render';
import {
  appointmentMessage,
  ClinicAppointmentRequest,
  mobileNumber,
} from './ClinicAppointmentRequest';

const show = (phone: string) => {
  mockApi({ 'GET /api/auth/session': signedOut });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ClinicAppointmentRequest name="Zootopia Vets" phone={phone} />
    </QueryClientProvider>,
  );
};

describe('requesting an appointment from a clinic', () => {
  it('recognises Sri Lankan mobile numbers, which can receive WhatsApp and SMS', () => {
    expect(mobileNumber('0701011761')).toEqual({
      local: '0701011761',
      international: '94701011761',
    });
    expect(mobileNumber('+94 77 345 7238')).toEqual({
      local: '0773457238',
      international: '94773457238',
    });
    expect(mobileNumber('0112879494')).toBeNull(); // Colombo landline
  });

  it('writes the message in plain words', () => {
    expect(
      appointmentMessage('Zootopia Vets', {
        species: 'cat',
        petName: 'Luna',
        reason: 'Vaccination',
        day: '',
        time: 'evening',
        name: 'Nimali',
      }),
    ).toBe(
      [
        'Hello Zootopia Vets,',
        'I would like to book an appointment for my cat, Luna.',
        'Reason: Vaccination',
        'Preferred time: any day this week, evening.',
        'My name is Nimali.',
        'Please let me know a suitable time. (Sent from VetNexa)',
      ].join('\n'),
    );
  });

  it('offers WhatsApp, SMS and a call with the message filled in for a mobile number', async () => {
    show('0701011761');
    expect(screen.queryByRole('link', { name: /Send on WhatsApp/ })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Reason'), 'Limping on the back leg');
    const whatsapp = screen.getByRole('link', { name: /Send on WhatsApp/ });
    expect(whatsapp.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/94701011761\?text=/);
    expect(decodeURIComponent(whatsapp.getAttribute('href')!)).toContain(
      'Reason: Limping on the back leg',
    );
    expect(screen.getByRole('link', { name: /Send as SMS/ }).getAttribute('href')).toMatch(
      /^sms:0701011761\?&body=/,
    );
    expect(screen.getByRole('link', { name: /Call 0701011761/ })).toHaveAttribute(
      'href',
      'tel:0701011761',
    );
  });

  it('offers only a call (and copying) for a landline', async () => {
    show('0112879494');
    await userEvent.type(screen.getByLabelText('Reason'), 'Skin problem');
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call 0112879494/ })).toBeInTheDocument();
    expect(screen.getByText(/has a landline/)).toBeInTheDocument();
  });
});
