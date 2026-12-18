import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoOwner, mockApi, renderRoute } from '../../test/render';

const signedInOwner = { status: 200, body: { user: demoOwner } };
const available = { status: 200, body: { available: true, demoModel: true, modelVersion: 'v1' } };

const pet = (id: string, name: string, species: string) => ({
  id,
  name,
  species,
  breed: null,
  sex: 'MALE',
  dateOfBirth: null,
  weightKg: null,
  color: null,
  microchipId: null,
  isNeutered: false,
  photoUrl: null,
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  recordCount: 0,
  nextDue: null,
});

const result = {
  id: 'a-1',
  pet: { id: 'pet-1', name: 'Bruno', species: 'DOG' },
  imageUrl: '/api/assessments/a-1/photo',
  status: 'ASSESSED',
  predictedClass: 'laceration',
  confidence: 0.81,
  severity: 'MODERATE',
  referToVet: true,
  escalated: false,
  probabilities: {
    laceration: 0.81,
    abrasion: 0.1,
    puncture_wound: 0.05,
    abscess_or_infection: 0.03,
    healthy_skin: 0.01,
  },
  summary: 'The photo most likely shows a cut (laceration).',
  guidance: 'Contact a veterinarian within 24 hours.',
  modelVersion: 'wound-resnet18-test',
  demoModel: true,
  ownerNotes: null,
  triage: 'CONSULT',
  triageDetails: {
    outcome: 'CONSULT',
    label: 'Veterinary consultation recommended',
    combinedRisk: 0.48,
    reliability: 0.93,
    inputs: [
      {
        source: 'image',
        risk: 0.47,
        level: 'CONSULT',
        reliability: 0.78,
        weight: 0.44,
        notes: [],
        quality: 1,
        familiarity: 0.92,
        certainty: 0.7,
        topClass: 'laceration',
      },
      {
        source: 'symptoms',
        risk: 0.49,
        level: 'CONSULT',
        reliability: 1,
        weight: 0.56,
        notes: [],
      },
    ],
    overrides: ['Photos showing a cut (laceration) always need a veterinarian.'],
    fusion: 'reliability',
  },
  skinCheck: null,
  followUps: [] as object[],
  disclaimer: 'This is a preliminary, AI-generated assessment. It is not a diagnosis.',
  createdAt: '2026-11-21T09:30:00.000Z',
};

/** Two clinics the live position is measured against; the position comes from the device. */
const urgentClinic = (
  id: string,
  name: string,
  lat: number,
  lng: number,
  phone: string,
  isOpenNow = true,
) => ({
  id,
  slug: id,
  name,
  addressLine: '1 Main Street',
  city: 'Town',
  district: 'District',
  latitude: lat,
  longitude: lng,
  phone,
  services: ['Emergency care'],
  hasEmergency: true,
  isOpen24Hours: false,
  isOpenNow,
  averageRating: 0,
  reviewCount: 0,
  imageUrl: null,
});
const clinicsNearby = {
  status: 200,
  body: {
    clinics: [
      urgentClinic('far', 'Far Away Vets', 7.29, 80.63, '0811111111'),
      urgentClinic('close', 'Close By Animal Hospital', 6.91, 79.86, '0112222222'),
    ],
    total: 2,
    facets: { cities: [], services: [] },
  },
};
/** A phone whose GPS reports this position as soon as location is allowed. */
const phoneAt = (latitude: number, longitude: number) =>
  vi.stubGlobal('navigator', {
    ...navigator,
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    onLine: true,
    geolocation: {
      watchPosition: (ok: PositionCallback) => {
        ok({ coords: { latitude, longitude, accuracy: 10 } } as GeolocationPosition);
        return 1;
      },
      clearWatch: vi.fn(),
    },
  });

const photo = () => new File(['fake-jpeg'], 'wound.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  // jsdom has no object URLs; the preview only needs a string.
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => {} }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('wound check history', () => {
  it('lists earlier results with severity and a demo-model label', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments': { status: 200, body: { assessments: [result] } },
      'GET /api/assessments/status': available,
    });
    renderRoute('/dashboard/assessments');

    const row = (await screen.findByText('Bruno')).closest('a')!;
    expect(row).toHaveAttribute('href', '/dashboard/assessments/a-1');
    expect(
      within(row).getByText('Photo model: Cut (laceration) · moderate match'),
    ).toBeInTheDocument();
    expect(within(row).getByText('See a vet')).toBeInTheDocument();
    expect(within(row).getByText('Demo model')).toBeInTheDocument();
    expect(screen.getByText(/Emergency\?/)).toBeInTheDocument();
  });

  it('never shows a wound type or confidence for a photo that was not used or was uncertain', async () => {
    const [photo, answers] = result.triageDetails.inputs;
    const setAside = {
      ...result,
      id: 'a-2',
      triageDetails: {
        ...result.triageDetails,
        inputs: [
          { ...photo, reliability: 0, weight: 0 },
          { ...answers, weight: 1 },
        ],
      },
    };
    const unsure = { ...result, id: 'a-3', status: 'UNCERTAIN', triage: 'UNABLE' };
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments': { status: 200, body: { assessments: [setAside, unsure] } },
      'GET /api/assessments/status': available,
    });
    renderRoute('/dashboard/assessments');

    expect(
      await screen.findByText('Photo set aside · result from your answers'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Photo model not confident enough to name a wound type'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/laceration/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/81%/)).not.toBeInTheDocument();
  });

  it('explains when the AI service is unavailable', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments': { status: 200, body: { assessments: [] } },
      'GET /api/assessments/status': {
        status: 200,
        body: { available: false, demoModel: false, modelVersion: null },
      },
    });
    renderRoute('/dashboard/assessments');
    expect(await screen.findByText('Wound check is not available right now')).toBeInTheDocument();
  });
});

describe('new wound check', () => {
  const setup = (extra: Record<string, unknown> = {}) =>
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/status': available,
      'GET /api/pets': { status: 200, body: { pets: [pet('pet-1', 'Bruno', 'DOG')] } },
      ...extra,
    } as Parameters<typeof mockApi>[0]);

  /** Answers the symptom step: a bite, 1–3 days, swelling, everything else "Not sure". */
  async function answerSymptoms() {
    await userEvent.click(
      await screen.findByRole('radio', { name: 'A bite or a fight with another animal' }),
    );
    await userEvent.click(screen.getByRole('radio', { name: '1–3 days' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Swelling' }));
  }

  it('asks for a pet first and shows red-flag emergencies at once', async () => {
    const fetchMock = setup();
    renderRoute('/dashboard/assessments/new');

    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(screen.getByText('Please choose which pet the photo is of')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Which pet?'), 'pet-1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /Difficulty breathing/ }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('This is an emergency');
    expect(within(alert).getByRole('link', { name: 'Find an emergency clinic' })).toHaveAttribute(
      'href',
      '/clinics?emergency=true',
    );
    expect(fetchMock).not.toHaveBeenCalledWith('/api/assessments', expect.anything());
  });

  it('requires a photo and the acknowledgement on the last step', async () => {
    setup();
    renderRoute('/dashboard/assessments/new?petId=pet-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Check wound' }));
    expect(screen.getByText('Please add a photo of the wound')).toBeInTheDocument();
    expect(
      screen.getByText('Please confirm you understand this is not a diagnosis'),
    ).toBeInTheDocument();
  });

  it('sends the photo with the symptom answers and opens the result', async () => {
    const fetchMock = setup({
      'POST /api/assessments': { status: 201, body: { assessment: result } },
    });
    const { router } = renderRoute('/dashboard/assessments/new?petId=pet-1');

    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await answerSymptoms();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.upload(await screen.findByLabelText('Photo of the wound'), photo());
    expect(screen.getByAltText('Chosen wound photo')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /I understand/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Check wound' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/assessments/a-1'));
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/assessments')!;
    const form = init!.body as FormData;
    expect(form.get('petId')).toBe('pet-1');
    expect(form.get('photo')).toBeInstanceOf(File);
    expect(JSON.parse(String(form.get('answers')))).toEqual({
      redFlags: [],
      bodyLocation: null,
      duration: '1_3_days',
      cause: 'bite_fight',
      appetite: null,
      energy: null,
      pain: null,
      signs: ['swelling'],
      notSure: [],
    });
  });

  it('keeps answers when going back and sends "Not sure" for signs when ticked', async () => {
    const fetchMock = setup({
      'POST /api/assessments': { status: 201, body: { assessment: result } },
    });
    renderRoute('/dashboard/assessments/new?petId=pet-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await answerSymptoms();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('radio', { name: '1–3 days' })).toBeChecked();

    const signs = screen.getByRole('group', { name: /What do you see/ });
    await userEvent.click(within(signs).getByRole('checkbox', { name: 'Not sure' }));
    expect(within(signs).getByRole('checkbox', { name: 'Swelling' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.upload(await screen.findByLabelText('Photo of the wound'), photo());
    await userEvent.click(screen.getByRole('checkbox', { name: /I understand/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Check wound' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/assessments', expect.anything()),
    );
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/assessments')!;
    expect(JSON.parse(String((init!.body as FormData).get('answers'))).signs).toBeNull();
  });

  it('shows photo-quality advice when the photo is rejected', async () => {
    setup({
      'POST /api/assessments': {
        status: 422,
        body: {
          error: {
            code: 'PHOTO_QUALITY',
            message: 'This photo cannot be assessed reliably',
            details: { problems: ['The photo is too dark. Use daylight or a bright room.'] },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/new?petId=pet-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.upload(await screen.findByLabelText('Photo of the wound'), photo());
    await userEvent.click(screen.getByRole('checkbox', { name: /I understand/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Check wound' }));

    expect(await screen.findByText('This photo cannot be assessed reliably')).toBeInTheDocument();
    expect(screen.getByText(/The photo is too dark/)).toBeInTheDocument();
  });

  it('shows an urgent result for emergency signs even when the photo could not be assessed', async () => {
    const urgent = {
      species: 'DOG',
      status: 'ASSESSED',
      predictedClass: null,
      confidence: null,
      severity: 'SEVERE',
      referToVet: true,
      escalated: false,
      probabilities: {},
      summary: 'Emergency signs were reported.',
      guidance:
        'You reported signs of an emergency. The photo was not used for this result: The photo is too dark.',
      modelVersion: 'wound-resnet18-test',
      demoModel: false,
      answers: null,
      symptoms: null,
      triage: 'URGENT',
      triageDetails: null,
      skinCheck: null,
      disclaimer: 'Not a diagnosis.',
    };
    setup({
      'POST /api/assessments': { status: 200, body: { assessment: urgent, stored: false } },
      'GET /api/clinics': clinicsNearby,
    });
    const { router } = renderRoute('/dashboard/assessments/new?petId=pet-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.upload(await screen.findByLabelText('Photo of the wound'), photo());
    await userEvent.click(screen.getByRole('checkbox', { name: /I understand/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Check wound' }));

    expect(await screen.findByText('Emergency signs were reported.')).toBeInTheDocument();
    expect(screen.getByText('Urgent veterinary attention')).toBeInTheDocument();
    expect(screen.getByText(/The photo was not used for this result/)).toBeInTheDocument();
    // No wound type or confidence is shown for a photo that was not assessed.
    expect(screen.queryByText(/confidence/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.getByText(/not saved/)).toBeInTheDocument();
    // There is no stored result to open, so the page stays on the check.
    expect(router.state.location.pathname).toBe('/dashboard/assessments/new');
  });
});

describe('wound check result', () => {
  it('explains how the symptom answers were used', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            answers: {
              redFlags: [],
              bodyLocation: 'paw',
              duration: '1_3_days',
              cause: 'bite_fight',
              signs: ['swelling'],
              appetite: null,
              energy: null,
              pain: null,
            },
            symptoms: {
              species: 'dog',
              redFlags: [],
              risk: 0.45,
              level: 'consult',
              rules: [
                { id: 'bite', weight: 0.35, reason: 'Bite wounds often hide deep damage.' },
                { id: 'swelling', weight: 0.15, reason: 'Swelling can mean infection.' },
              ],
              completeness: 4 / 7,
              missing: ['appetite', 'energy', 'pain'],
              questionnaireVersion: 'test',
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const heading = await screen.findByRole('heading', { name: /How your answers were used/ });
    const panel = heading.closest('section')!;
    expect(within(panel).getByText('Veterinary consultation recommended')).toBeInTheDocument();
    expect(within(panel).getByText('Bite wounds often hide deep damage.')).toBeInTheDocument();
    expect(within(panel).getByText('+35%')).toBeInTheDocument();
    expect(within(panel).getByText(/You answered 4 of 7 questions/)).toBeInTheDocument();
    expect(within(panel).getByText('Paw or toes')).toBeInTheDocument();
  });

  it('says when no symptom answers were given', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: { assessment: { ...result, answers: null, symptoms: null } },
      },
    });
    renderRoute('/dashboard/assessments/a-1');
    expect(await screen.findByText(/based on the photo only/)).toBeInTheDocument();
  });

  it('shows the nearest clinic from the live location on an urgent result, with directions', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: { assessment: { ...result, triage: 'URGENT', severity: 'SEVERE' } },
      },
      'GET /api/clinics': clinicsNearby,
    });
    phoneAt(6.9, 79.85); // wherever the phone is: here, about 1.6 km from "Close By"
    renderRoute('/dashboard/assessments/a-1');

    const finder = (await screen.findByRole('heading', { name: /Get to a vet now/ })).closest(
      'section',
    )!;
    const nearest = await within(finder).findByRole('region', { name: /Nearest to you/ });
    expect(within(nearest).getByRole('link', { name: 'Close By Animal Hospital' })).toBeVisible();
    expect(within(nearest).getByText('1.6 km away')).toBeInTheDocument();
    expect(within(nearest).getByRole('link', { name: /Call/ })).toHaveAttribute(
      'href',
      'tel:0112222222',
    );
    expect(within(nearest).getByRole('link', { name: /Directions/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=6.91%2C79.86',
    );
    expect(within(finder).getByText(/Live location on/)).toBeInTheDocument();
    // The map of the user's exact location and the clinics (drawn without any key).
    expect(
      await within(finder).findByRole('region', { name: /exact location/ }),
    ).toBeInTheDocument();
    expect(
      within(finder).getByRole('link', { name: /All vets near you in Google Maps/ }),
    ).toHaveAttribute('href', expect.stringContaining('@6.9,79.85'));
  });

  it('shows severity, confidence, guidance, referral and disclaimer', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': { status: 200, body: { assessment: result } },
    });
    renderRoute('/dashboard/assessments/a-1');

    expect(await screen.findByRole('heading', { name: result.summary })).toBeInTheDocument();
    // The model's score is given in words, never as a percentage that reads like a chance.
    const match = screen.getByText('Photo model match').closest('div')!;
    expect(match).toHaveTextContent('moderate match');
    expect(match).not.toHaveTextContent('%');
    expect(
      screen.getAllByText(/It is not the chance that your pet has this problem/)[0],
    ).toBeVisible();
    expect(screen.getByText(/Should be seen by a veterinarian/)).toBeInTheDocument();
    expect(screen.getByText('Veterinary consultation recommended')).toBeInTheDocument();
    const why = screen.getByRole('heading', { name: /Why this result/ }).closest('section')!;
    expect(within(why).getByText('counted for 44%')).toBeInTheDocument();
    expect(within(why).getByText('counted for 56%')).toBeInTheDocument();
    expect(within(why).getByText(/always need a veterinarian/)).toBeInTheDocument();
    expect(within(why).getAllByRole('meter', { name: 'Reliability' })[1]).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    expect(screen.getByText('Contact a veterinarian within 24 hours.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Find a clinic/ })).toHaveAttribute('href', '/clinics');
    expect(screen.queryByRole('heading', { name: /Get to a vet now/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Demonstration model/)).toBeInTheDocument();
    expect(screen.getByText(/It is not a diagnosis/)).toBeInTheDocument();
  });

  it('hides the model confidence when the photo counted for 0% of the result', async () => {
    const [photo, answers] = result.triageDetails.inputs;
    const setAside = {
      ...result,
      triageDetails: {
        ...result.triageDetails,
        inputs: [
          { ...photo, reliability: 0, weight: 0 },
          { ...answers, weight: 1 },
        ],
      },
    };
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': { status: 200, body: { assessment: setAside } },
    });
    renderRoute('/dashboard/assessments/a-1');

    expect(await screen.findByRole('heading', { name: result.summary })).toBeInTheDocument();
    expect(screen.queryByRole('meter', { name: /confidence/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Photo model match/)).not.toBeInTheDocument();
    const why = screen.getByRole('heading', { name: /Why this result/ }).closest('section')!;
    expect(within(why).getByText('set aside')).toBeInTheDocument();
    expect(within(why).queryByText(/Looks most like/)).not.toBeInTheDocument();
    // The left-out photo's wound-type percentages are not listed either.
    const saw = screen.getByText('What the photo model saw').closest('details')!;
    expect(within(saw).queryByRole('list')).not.toBeInTheDocument();
    expect(within(saw).getByText(/was checked but set aside/)).toBeInTheDocument();
  });

  it('explains that no open wound was seen without saying the photo was not used, and gives no risk score when unable', async () => {
    const [photo, answers] = result.triageDetails.inputs;
    const unable = {
      ...result,
      status: 'UNCERTAIN',
      triage: 'UNABLE',
      severity: 'UNCERTAIN',
      predictedClass: 'no_open_wound',
      summary: 'This could not be assessed safely.',
      demoModel: false,
      answers: {
        redFlags: [],
        bodyLocation: 'paw',
        duration: null,
        cause: null,
        appetite: null,
        energy: null,
        pain: null,
        signs: null,
        notSure: ['cause', 'signs'],
      },
      symptoms: {
        species: 'dog',
        redFlags: [],
        risk: 0,
        level: 'routine',
        rules: [],
        completeness: 1 / 7,
        missing: ['duration', 'cause', 'signs', 'appetite', 'energy', 'pain'],
        questionnaireVersion: '1',
      },
      triageDetails: {
        ...result.triageDetails,
        outcome: 'UNABLE',
        combinedRisk: 0,
        reliability: 0.14,
        inputs: [
          {
            ...photo,
            risk: 0.07,
            level: 'ROUTINE',
            reliability: 0,
            weight: 0,
            topClass: 'no_open_wound',
            notes: [
              'The photo was assessed and no open wound was clearly seen. The check can miss wounds, so this was not used to lower the urgency; it does not rule a wound out.',
            ],
          },
          { ...answers, risk: 0, level: 'ROUTINE', reliability: 0.14, weight: 1 },
        ],
        overrides: [],
      },
    };
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': { status: 200, body: { assessment: unable } },
    });
    renderRoute('/dashboard/assessments/a-1');

    const why = (await screen.findByRole('heading', { name: /Why this result/ })).closest(
      'section',
    )!;
    // Item 1: the photo was assessed; the negative result was not used to lower the urgency.
    expect(within(why).getByText('assessed, not used to lower urgency')).toBeInTheDocument();
    // An older saved result still uses the old note wording and is still recognised.
    expect(within(why).getByText(/could not confirm an open wound/)).toBeInTheDocument();
    expect(within(why).queryByText(/photo was not used/i)).not.toBeInTheDocument();
    // Item 2: no risk number that could read as "safe".
    expect(within(why).queryByText(/Combined risk/)).not.toBeInTheDocument();
    expect(within(why).getByText('No risk score is given')).toBeInTheDocument();
    expect(within(why).queryByRole('meter', { name: 'Risk' })).not.toBeInTheDocument();
    expect(within(why).getByText(/Risk not scored/)).toBeInTheDocument();
    // Item 3: "Not sure" and "not answered" are listed apart, and nothing says "routine".
    const evidence = screen
      .getByRole('heading', { name: /How your answers were used/ })
      .closest('section')!;
    expect(evidence).toHaveTextContent('Not sure: Do you know what caused it?; What do you see?');
    expect(evidence).toHaveTextContent('Not answered:');
    expect(evidence).toHaveTextContent(/not a sign that your pet is fine/);
    expect(within(evidence).queryByText('Routine care')).not.toBeInTheDocument();
    // Item 4: the skin check says why it did not run.
    const skin = screen.getByRole('heading', { name: /Skin check/ }).closest('section')!;
    expect(skin).toHaveTextContent('Not run');
    expect(skin).toHaveTextContent(/only when you report a skin sign/);
  });

  it('explains that a safety rule, not the combined risk, made the result urgent', async () => {
    const [photo, answers] = result.triageDetails.inputs;
    const urgent = {
      ...result,
      triage: 'URGENT',
      severity: 'SEVERE',
      summary: 'Emergency signs were reported.',
      triageDetails: {
        ...result.triageDetails,
        outcome: 'URGENT',
        combinedRisk: 0,
        inputs: [
          { ...photo, risk: 0, level: 'ROUTINE' },
          { ...answers, risk: 0, level: 'URGENT' },
        ],
        overrides: ['Emergency signs were reported, so the result is urgent.'],
      },
    };
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': { status: 200, body: { assessment: urgent } },
      'GET /api/clinics': clinicsNearby,
    });
    renderRoute('/dashboard/assessments/a-1');

    const why = (await screen.findByRole('heading', { name: /Why this result/ })).closest(
      'section',
    )!;
    expect(within(why).getByText(/Combined risk score/)).toHaveTextContent(
      /before the safety rule/,
    );
    expect(within(why).getByText('The outcome was set by a safety rule')).toBeInTheDocument();
    expect(
      within(why).getByText(/Emergency signs were reported, so the result is urgent/),
    ).toBeInTheDocument();
    // The answers card names the safety rule, and its score is labelled apart from it.
    expect(within(why).getByText(/because you reported emergency signs/)).toBeInTheDocument();
    expect(within(why).getByRole('meter', { name: 'Score from the other answers' })).toBeVisible();
  });

  it('does not show a confidence figure for an uncertain result', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            status: 'UNCERTAIN',
            severity: 'UNCERTAIN',
            triage: 'UNABLE',
            triageDetails: null,
            summary: 'The photo could not be assessed confidently.',
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    expect(await screen.findByText('Unable to assess')).toBeInTheDocument();
    expect(screen.getByText(/no breakdown is available/)).toBeInTheDocument();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    expect(screen.getByText(/We recommend a veterinarian/)).toBeInTheDocument();
  });

  it('names the possible problem from the answers and the skin check', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            answers: {
              redFlags: [],
              bodyLocation: 'head_face',
              duration: '1_3_days',
              cause: 'bite_fight',
              signs: ['swelling', 'pus'],
              appetite: null,
              energy: null,
              pain: null,
            },
            skinCheck: {
              status: 'SUGGESTED',
              condition: 'mange',
              label: 'Mange or scabies (mites)',
              confidence: 0.9,
              advice: 'The skin looks most like mange.',
              probabilities: { mange: 0.9, healthy: 0.1 },
              modelVersion: 'skin-test',
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const box = await screen.findByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Possible infected wound or abscess')).toBeInTheDocument();
    expect(within(box).getByText(/from what you described/)).toBeInTheDocument();
    expect(within(box).getByText('Mange or scabies (mites)')).toBeInTheDocument();
    expect(within(box).getByText(/not a diagnosis/)).toBeInTheDocument();
  });

  it('says plainly when the possible problem cannot be told', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: { assessment: { ...result, answers: null, skinCheck: null } },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const box = await screen.findByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText(/cannot tell what the problem is/)).toBeInTheDocument();
  });

  it('shows the advisory skin check without changing the triage', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            skinCheck: {
              status: 'SUGGESTED',
              condition: 'ringworm',
              label: 'Ringworm (fungal, contagious)',
              confidence: 0.74,
              advice: 'The skin looks most like ringworm.',
              probabilities: {
                ringworm: 0.74,
                healthy: 0.1,
                mange: 0.08,
                fungal_infection: 0.05,
                dermatitis: 0.03,
              },
              modelVersion: 'skin-efficientnetb0-test',
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const panel = (await screen.findByRole('heading', { name: /Skin check/ })).closest('section')!;
    expect(within(panel).getByText('Advisory')).toBeInTheDocument();
    expect(
      within(panel).getByText(/Ringworm \(fungal, contagious\) \(moderate match\)/),
    ).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/\d+%/);
    expect(within(panel).getByText(/It is not the chance/)).toBeInTheDocument();
    expect(within(panel).getByText(/does not change the advice above/)).toBeInTheDocument();
    expect(within(panel).queryByText(/Research prototype/)).not.toBeInTheDocument();
    expect(screen.getByText('Veterinary consultation recommended')).toBeInTheDocument();
  });

  it('lists no condition scores when the skin check is not sure', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            skinCheck: {
              status: 'UNSURE',
              condition: null,
              label: null,
              confidence: 0.9,
              advice: 'The photo did not show a clear skin condition.',
              // A "healthy skin" match is withheld when skin signs were reported.
              probabilities: {
                healthy: 0.9,
                ringworm: 0.04,
                mange: 0.03,
                fungal_infection: 0.02,
                dermatitis: 0.01,
              },
              modelVersion: 'skin-efficientnetb0-test',
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const panel = (await screen.findByRole('heading', { name: /Skin check/ })).closest('section')!;
    expect(within(panel).getByText('Not sure')).toBeInTheDocument();
    expect(within(panel).queryByText(/How the conditions compared/)).not.toBeInTheDocument();
    expect(within(panel).queryByText(/Healthy skin/)).not.toBeInTheDocument();
  });

  it('shows the advisory open-wound check without changing the triage', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            woundCheck: {
              status: 'OPEN_WOUND',
              probability: 0.86,
              threshold: 0.5,
              advice: 'The photo looks like it shows an open wound.',
              modelVersion: 'open-wound-efficientnetb0-test',
              validated: false,
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const panel = (await screen.findByRole('heading', { name: /Open-wound check/ })).closest(
      'section',
    )!;
    expect(within(panel).getByText('Advisory')).toBeInTheDocument();
    expect(
      within(panel).getByText(/Looks like an open wound \(strong match\)/),
    ).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/\d+%/);
    expect(within(panel).getByText(/does not change the advice above/)).toBeInTheDocument();
    expect(within(panel).getByText(/Research prototype/)).toBeInTheDocument();
    expect(screen.getByText('Veterinary consultation recommended')).toBeInTheDocument();
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Open wound')).toBeInTheDocument();
    expect(within(box).getByText(/open-wound check/)).toBeInTheDocument();
  });

  it('never shows a percentage when no open wound was seen', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            woundCheck: {
              status: 'NOT_SEEN',
              probability: 0.12,
              threshold: 0.5,
              advice: 'This does not rule one out.',
              modelVersion: 'open-wound-efficientnetb0-test',
              validated: false,
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const panel = (await screen.findByRole('heading', { name: /Open-wound check/ })).closest(
      'section',
    )!;
    expect(within(panel).getByText('Open wound not confirmed')).toBeInTheDocument();
    expect(within(panel).queryByText(/12%/)).not.toBeInTheDocument();
    expect(within(panel).getByText(/does not rule one out/)).toBeInTheDocument();
    // "No open wound seen" is never listed as a possible problem.
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).queryByText('Open wound')).not.toBeInTheDocument();
  });

  it('marks a skin model that has not passed external validation', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            skinCheck: {
              status: 'SUGGESTED',
              condition: 'mange',
              label: 'Mange or scabies (mites)',
              confidence: 0.8,
              advice: 'The skin looks most like mange or scabies (mites).',
              probabilities: { dog_mange_scabies: 0.8, dog_healthy_skin: 0.2 },
              modelVersion: 'skin-audited-test',
              validated: false,
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const panel = (await screen.findByRole('heading', { name: /Skin check/ })).closest('section')!;
    expect(within(panel).getByText(/Research prototype/)).toBeInTheDocument();
    expect(within(panel).getAllByText('Mange or scabies').length).toBeGreaterThan(0);
    expect(within(panel).queryByText(/Looks different from healthy skin/)).not.toBeInTheDocument();
  });

  it('adds a see-a-vet note when the photo looks unlike healthy skin', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': {
        status: 200,
        body: {
          assessment: {
            ...result,
            skinCheck: {
              status: 'UNSURE',
              condition: null,
              label: null,
              confidence: 0.4,
              advice: 'The check is not sure which skin condition this is.',
              probabilities: { ringworm: 0.4, healthy: 0.35, mange: 0.25 },
              modelVersion: 'skin-test',
              validated: false,
              abnormal: {
                flagged: true,
                score: 2500,
                threshold: 1991.63,
                advice:
                  'The photo looks different from typical healthy skin, so a vet should check it.',
              },
            },
          },
        },
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const panel = (await screen.findByRole('heading', { name: /Skin check/ })).closest('section')!;
    expect(within(panel).getByText(/Looks different from healthy skin/)).toBeInTheDocument();
    expect(within(panel).getByText(/a vet should check it/)).toBeInTheDocument();
  });

  it('hides the skin check when none was made', async () => {
    mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': { status: 200, body: { assessment: result } },
    });
    renderRoute('/dashboard/assessments/a-1');
    await screen.findByRole('heading', { name: result.summary });
    expect(screen.queryByRole('heading', { name: /Skin check/ })).not.toBeInTheDocument();
  });
});

describe('wound follow-up check-ins', () => {
  const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toISOString();
  const followUp = {
    id: 'f-1',
    assessmentId: 'a-1',
    pet: { id: 'pet-1', name: 'Bruno' },
    dueAt: inTwoDays,
    progress: null,
    note: null,
    completedAt: null,
    createdAt: '2026-11-21T09:31:00.000Z',
  };

  it('plans a follow-up from the result', async () => {
    let planned = false;
    const fetchMock = mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': () => ({
        status: 200,
        body: { assessment: { ...result, followUps: planned ? [followUp] : [] } },
      }),
      'POST /api/assessments/a-1/follow-ups': () => {
        planned = true;
        return { status: 201, body: { followUp } };
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const card = (await screen.findByRole('heading', { name: /Follow-up check/ })).closest(
      'section',
    )!;
    await userEvent.click(within(card).getByRole('button', { name: 'In 2 days' }));

    expect(await within(card).findByText('Due in 2 days')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/follow-ups'))!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({ inDays: 2 });
  });

  it('records a worse wound and tells the owner to see a vet', async () => {
    let answered = false;
    const fetchMock = mockApi({
      'GET /api/auth/session': signedInOwner,
      'GET /api/assessments/a-1': () => ({
        status: 200,
        body: {
          assessment: {
            ...result,
            followUps: [
              answered
                ? { ...followUp, progress: 'WORSE', note: 'More swollen', completedAt: inTwoDays }
                : followUp,
            ],
          },
        },
      }),
      'PATCH /api/assessments/follow-ups/f-1': () => {
        answered = true;
        return { status: 200, body: { followUp: { ...followUp, progress: 'WORSE' } } };
      },
    });
    renderRoute('/dashboard/assessments/a-1');

    const card = (await screen.findByRole('heading', { name: /Follow-up check/ })).closest(
      'section',
    )!;
    await userEvent.click(within(card).getByRole('button', { name: 'Save how it looks' }));
    expect(within(card).getByText('Please choose how the wound looks now')).toBeInTheDocument();

    await userEvent.click(within(card).getByRole('radio', { name: 'Getting worse' }));
    await userEvent.type(within(card).getByLabelText(/Anything you noticed/), 'More swollen');
    await userEvent.click(within(card).getByRole('button', { name: 'Save how it looks' }));

    expect(await within(card).findByText('Please see a vet')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Find a clinic/ })).toHaveAttribute(
      'href',
      '/clinics',
    );
    expect(within(card).getByText('More swollen')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({ progress: 'WORSE', note: 'More swollen' });
  });
});
