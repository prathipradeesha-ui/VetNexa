import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { mockApi, renderRoute, signedOut } from '../../test/render';
import { resetAddressLookup } from '../../lib/pinPicker';

/** Confirm is enabled once the map reports a street-level zoom. */
async function confirmWhenReady(button: HTMLElement) {
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

// Leaflet draws on a real screen, which the test browser does not have. The live map's input
// (the user's position and the clinics) is checked here; the drawing is checked in a browser.
vi.mock('../../components/maps/LiveMap', () => ({
  LiveMap: ({
    position,
    clinics,
  }: {
    position: { lat: number; lng: number };
    clinics: { name: string }[];
  }) => (
    <div data-testid="live-map">
      {position.lat},{position.lng}: {clinics.map((c) => c.name).join(', ')}
    </div>
  ),
}));

const facets = { cities: ['Colombo', 'Kandy'], services: ['Emergency care'] };
const clinic = (id: string, name: string, lat: number, lng: number) => ({
  id,
  slug: id,
  name,
  addressLine: '1 Main Street',
  city: 'Colombo',
  district: 'Colombo',
  latitude: lat,
  longitude: lng,
  phone: `011${id.padStart(7, '0')}`,
  services: ['Emergency care'],
  hasEmergency: true,
  isOpen24Hours: true,
  isOpenNow: true,
  averageRating: 4.5,
  reviewCount: 2,
  imageUrl: null,
});
// Far clinic first in the API's order; the user's location must put the close one first.
const far = clinic('1', 'Kandy Night Vet', 7.29, 80.63);
const near = clinic('2', 'Colombo 24h Animal Hospital', 6.91, 79.86);

const assessment = {
  species: 'DOG',
  status: 'ASSESSED',
  predictedClass: 'puncture_wound',
  confidence: 0.8,
  severity: 'MODERATE',
  referToVet: true,
  escalated: false,
  probabilities: { puncture_wound: 0.8 },
  summary: 'The photo most likely shows a puncture wound, such as a bite.',
  guidance: 'Contact a veterinarian within 24 hours.',
  modelVersion: 'test',
  demoModel: true,
  answers: null,
  symptoms: null,
  triage: 'CONSULT',
  triageDetails: null,
  skinCheck: null,
  disclaimer: 'This is a preliminary, AI-generated assessment. It is not a diagnosis.',
};

const baseApi = {
  'GET /api/auth/session': signedOut,
  'GET /api/emergency/status': {
    status: 200,
    body: { available: true, demoModel: true, modelVersion: 'test' },
  },
  'GET /api/clinics': {
    status: 200,
    body: { clinics: [far, near], total: 2, facets },
  },
};

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => {} }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('emergency page without an account', () => {
  it('sorts emergency clinics by distance and offers a call button', async () => {
    mockApi(baseApi);
    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        watchPosition: (ok: PositionCallback) => {
          ok({ coords: { latitude: 6.9, longitude: 79.85, accuracy: 12 } } as GeolocationPosition);
          return 1;
        },
        clearWatch: vi.fn(),
      },
    });
    renderRoute('/emergency');

    const section = (await screen.findByRole('heading', { name: /Nearest vet clinics/ })).closest(
      'section',
    )!;
    await within(section).findAllByText('Kandy Night Vet');
    // No button to press: the nearest clinic is found as the page opens.

    const call = await within(section).findByRole('link', { name: /Call Colombo 24h/ });
    expect(call).toHaveAttribute('href', `tel:${near.phone}`);
    const list = section.querySelector('.emergency-clinic-list')!;
    const names = [...list.querySelectorAll('strong')].map((item) => item.textContent);
    expect(names).toEqual(['Colombo 24h Animal Hospital', 'Kandy Night Vet']);
    expect(within(section).getByText(/Live location on/)).toBeInTheDocument();
    expect(within(section).getByTestId('live-map')).toHaveTextContent(
      '6.9,79.85: Colombo 24h Animal Hospital, Kandy Night Vet',
    );
    expect(within(section).getByRole('button', { name: /Stop live location/ })).toBeInTheDocument();
  });

  it('checks a wound without an account and says nothing was saved', async () => {
    const fetchMock = mockApi({
      ...baseApi,
      'POST /api/emergency/assess': { status: 200, body: { assessment, stored: false } },
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Check a wound with your camera/ })
    ).closest('section')!;
    await userEvent.click(within(section).getByRole('button', { name: 'Check wound now' }));
    expect(within(section).getByText('Please choose dog or cat')).toBeInTheDocument();

    await userEvent.click(within(section).getByRole('radio', { name: 'Dog' }));
    await userEvent.upload(
      within(section).getByLabelText(/Photo of the wound or skin/),
      new File(['jpeg'], 'wound.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(within(section).getByRole('button', { name: 'Check wound now' }));

    expect(await within(section).findByText(assessment.summary)).toBeInTheDocument();
    expect(within(section).getByText('Veterinary consultation recommended')).toBeInTheDocument();
    expect(section).toHaveTextContent('This result was not saved');
    // First aid until the vet, and no box to tick before checking.
    expect(
      within(section).getByRole('region', { name: 'First aid until you reach the vet' }),
    ).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: /Create a free account/ })).toHaveAttribute(
      'href',
      '/register',
    );
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/emergency/assess')!;
    const form = init!.body as FormData;
    expect(form.get('species')).toBe('DOG');
    expect(form.get('photo')).toBeInstanceOf(File);
  });

  it('asks follow-up questions chosen from the result and checks again with the answers', async () => {
    let calls = 0;
    const fetchMock = mockApi({
      ...baseApi,
      'POST /api/emergency/assess': () => {
        calls += 1;
        return {
          status: 200,
          body: {
            assessment:
              calls === 1
                ? assessment
                : { ...assessment, triage: 'ROUTINE', summary: 'Looks like a minor skin problem.' },
            stored: false,
          },
        };
      },
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Check a wound with your camera/ })
    ).closest('section')!;
    await userEvent.click(within(section).getByRole('radio', { name: 'Dog' }));
    await userEvent.upload(
      within(section).getByLabelText(/Photo of the wound or skin/),
      new File(['jpeg'], 'wound.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(within(section).getByRole('button', { name: 'Check wound now' }));

    // Nothing was described, so the result asks about wound and skin signs.
    const followUp = await within(section).findByRole('form', {
      name: 'Help us refine this result',
    });
    expect(followUp).toHaveTextContent('nothing was described');
    await userEvent.click(
      within(followUp).getByRole('checkbox', { name: 'Scratching or itching' }),
    );
    await userEvent.click(
      within(followUp).getByRole('button', { name: /Check again with these answers/ }),
    );

    expect(
      await within(section).findByText('Looks like a minor skin problem.'),
    ).toBeInTheDocument();
    expect(within(section).getByRole('status', { name: '' })).toHaveTextContent(
      'Updated with your extra answers.',
    );
    const posts = fetchMock.mock.calls.filter(([url]) => url === '/api/emergency/assess');
    expect(posts).toHaveLength(2);
    const second = posts[1]![1]!.body as FormData;
    expect(second.get('photo')).toBeInstanceOf(File);
    expect(JSON.parse(String(second.get('answers'))).signs).toEqual(['itching']);
  });

  it('shows an urgent result without a wound type when the photo could not be assessed', async () => {
    mockApi({
      ...baseApi,
      'GET /api/clinics': { status: 200, body: { clinics: [far, near], total: 2, facets } },
      'POST /api/emergency/assess': {
        status: 200,
        body: {
          assessment: {
            ...assessment,
            predictedClass: null,
            confidence: null,
            probabilities: {},
            severity: 'SEVERE',
            triage: 'URGENT',
            summary: 'Emergency signs were reported.',
            guidance: 'Go to a clinic now. The photo was not used for this result: too blurry.',
          },
          stored: false,
        },
      },
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Check a wound with your camera/ })
    ).closest('section')!;
    await userEvent.click(within(section).getByRole('radio', { name: 'Dog' }));
    await userEvent.upload(
      within(section).getByLabelText(/Photo of the wound or skin/),
      new File(['jpeg'], 'wound.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(within(section).getByRole('button', { name: 'Check wound now' }));

    expect(await within(section).findByText('Emergency signs were reported.')).toBeInTheDocument();
    expect(within(section).getByText('Urgent veterinary attention')).toBeInTheDocument();
    expect(section).toHaveTextContent('The photo was not used for this result');
    expect(section).not.toHaveTextContent('Photo model match');
    expect(section).not.toHaveTextContent('NaN');
  });

  /** Runs a guest check whose result says how much the photo counted (its triage weight). */
  async function checkWithPhotoWeight(photoWeight: number) {
    const photo = {
      risk: 0.47,
      level: 'CONSULT',
      reliability: photoWeight > 0 ? 0.78 : 0,
      weight: photoWeight,
      notes: [],
    };
    const answers = { risk: 0.49, level: 'CONSULT', reliability: 0.14, weight: 1 - photoWeight };
    mockApi({
      ...baseApi,
      'GET /api/clinics': { status: 200, body: { clinics: [far, near], total: 2, facets } },
      'POST /api/emergency/assess': {
        status: 200,
        body: {
          assessment: {
            ...assessment,
            confidence: 0.35,
            triageDetails: {
              outcome: 'CONSULT',
              label: 'Veterinary consultation recommended',
              combinedRisk: 0.48,
              reliability: 0.8,
              inputs: [
                { source: 'image', ...photo },
                { source: 'symptoms', ...answers, notes: [] },
              ],
              overrides: [],
              fusion: 'reliability',
            },
          },
          stored: false,
        },
      },
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Check a wound with your camera/ })
    ).closest('section')!;
    await userEvent.click(within(section).getByRole('radio', { name: 'Dog' }));
    await userEvent.upload(
      within(section).getByLabelText(/Photo of the wound or skin/),
      new File(['jpeg'], 'wound.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(within(section).getByRole('button', { name: 'Check wound now' }));
    expect(await within(section).findByText(assessment.summary)).toBeInTheDocument();
    return section;
  }

  it('hides the photo confidence when the photo was assessed but set aside', async () => {
    const section = await checkWithPhotoWeight(0);
    expect(section).not.toHaveTextContent('Photo model match');
    expect(section).toHaveTextContent('set aside');
    expect(section).not.toHaveTextContent('Looks most like');
  });

  it('shows the photo confidence when the photo counted towards the result', async () => {
    const section = await checkWithPhotoWeight(0.44);
    expect(within(section).getByText(/Photo model match: weak match/)).toHaveTextContent(
      /not a\s+chance or a diagnosis/,
    );
    expect(section).toHaveTextContent('counted for 44%');
  });

  it('shows the nearest clinic with directions right on an urgent result, without an account', async () => {
    mockApi({
      ...baseApi,
      'GET /api/clinics': {
        status: 200,
        body: { clinics: [far, near], total: 2, facets },
      },
      'POST /api/emergency/assess': {
        status: 200,
        body: {
          assessment: { ...assessment, triage: 'URGENT', severity: 'SEVERE' },
          stored: false,
        },
      },
    });
    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        watchPosition: (ok: PositionCallback) => {
          ok({ coords: { latitude: 6.9, longitude: 79.85, accuracy: 10 } } as GeolocationPosition);
          return 1;
        },
        clearWatch: vi.fn(),
      },
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Check a wound with your camera/ })
    ).closest('section')!;
    await userEvent.click(within(section).getByRole('radio', { name: 'Dog' }));
    await userEvent.upload(
      within(section).getByLabelText(/Photo of the wound or skin/),
      new File(['jpeg'], 'wound.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(within(section).getByRole('button', { name: 'Check wound now' }));

    const finder = (
      await within(section).findByRole('heading', { name: /Get to a vet now/ })
    ).closest('section')!;
    const nearest = await within(finder).findByRole('region', { name: /Nearest to you/ });
    expect(within(nearest).getByRole('link', { name: near.name })).toBeVisible();
    expect(within(nearest).getByRole('link', { name: /Call/ })).toHaveAttribute(
      'href',
      `tel:${near.phone}`,
    );
    expect(within(nearest).getByRole('link', { name: /Directions/ })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps/dir/'),
    );
  });

  it('reports an animal without an account and shows a reference number', async () => {
    const fetchMock = mockApi({
      ...baseApi,
      'POST /api/emergency/rescue': {
        status: 201,
        body: { report: { reference: 'AB12CD34', createdAt: '2026-11-21T10:00:00Z' } },
      },
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Report an animal in need/ })
    ).closest('section')!;
    const form = within(section);
    await userEvent.selectOptions(form.getByLabelText('Animal'), 'CAT');
    await userEvent.type(form.getByLabelText('Short title'), 'Kitten trapped in a drain');
    await userEvent.type(
      form.getByLabelText('What did you see?'),
      'A small kitten is crying in the drain and cannot climb out.',
    );
    await userEvent.type(form.getByLabelText('Where exactly?'), 'Galle Road, post office');
    await userEvent.type(form.getByLabelText('Town or city'), 'Moratuwa');
    await userEvent.type(form.getByLabelText('Your name'), 'Kamal');
    await userEvent.type(form.getByLabelText('Your phone number'), '0771234567');
    await userEvent.click(form.getByRole('button', { name: 'Send report' }));

    expect(await form.findByText('AB12CD34')).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/emergency/rescue')!;
    expect(JSON.parse(String(init!.body))).toMatchObject({
      species: 'CAT',
      reporterName: 'Kamal',
      contactPhone: '0771234567',
      urgency: 'HIGH',
    });
  });
  it('marks the animal on the map, shows the address privately and sends the confirmed spot', async () => {
    resetAddressLookup();
    const fetchMock = mockApi({
      ...baseApi,
      'GET https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=7.293210&lon=80.638550':
        { status: 200, body: { display_name: 'Queens Hotel, Dalada Veediya, Kandy, Sri Lanka' } },
      'POST /api/emergency/rescue': {
        status: 201,
        body: { report: { reference: 'AB12CD34', createdAt: '2026-11-21T10:00:00Z' } },
      },
    });
    // A phone that already allowed location for this site, reporting from Kandy.
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: async () => ({ state: 'granted' }) },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (ok: PositionCallback) => {
          setTimeout(() =>
            ok({
              coords: { latitude: 7.29321, longitude: 80.63855, accuracy: 9 },
              timestamp: Date.now(),
            } as GeolocationPosition),
          );
          return 5;
        },
        clearWatch: vi.fn(),
      },
    });
    onTestFinished(() => {
      // @ts-expect-error: jsdom has no geolocation of its own.
      delete navigator.geolocation;
      // @ts-expect-error: nor a permissions API.
      delete navigator.permissions;
    });
    renderRoute('/emergency');

    const section = (
      await screen.findByRole('heading', { name: /Report an animal in need/ })
    ).closest('section')!;
    const form = within(section);
    await userEvent.click(form.getByRole('button', { name: /Mark the location on a map/ }));
    expect(await form.findByText(/accurate to about 9 m/)).toBeInTheDocument();
    await confirmWhenReady(form.getByRole('button', { name: /Confirm this location/ }));
    expect(await form.findByText(/Nearest address: Queens Hotel/)).toBeVisible();
    // The exact address is not copied into "Where exactly?", which every rescuer can read.
    expect(form.getByLabelText('Where exactly?')).toHaveValue('');
    expect(form.getByText(/All rescuers can read this/)).toBeVisible();
    await userEvent.type(form.getByLabelText('Where exactly?'), 'Near the lake road');

    await userEvent.selectOptions(form.getByLabelText('Animal'), 'DOG');
    await userEvent.type(form.getByLabelText('Short title'), 'Test only: limping dog');
    await userEvent.type(
      form.getByLabelText('What did you see?'),
      'Test data only, a limping dog.',
    );
    await userEvent.type(form.getByLabelText('Town or city'), 'Kandy');
    await userEvent.type(form.getByLabelText('Your name'), 'Test');
    await userEvent.type(form.getByLabelText('Your phone number'), '0771234567');
    await userEvent.click(form.getByRole('button', { name: 'Send report' }));

    expect(await form.findByText('AB12CD34')).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/emergency/rescue')!;
    expect(JSON.parse(String(init!.body))).toMatchObject({
      latitude: 7.29321,
      longitude: 80.63855,
      locationText: 'Near the lake road',
    });
  });
});

describe('wound check attached to a rescue report', () => {
  it('offers the result to the report below and sends it with the report', async () => {
    const fetchMock = mockApi({
      ...baseApi,
      'POST /api/emergency/assess': {
        status: 200,
        body: {
          assessment: {
            ...assessment,
            triage: 'URGENT',
            answers: { redFlags: ['heavy_bleeding'], signs: null },
          },
          stored: false,
        },
      },
      'POST /api/emergency/rescue': {
        status: 201,
        body: { report: { reference: 'AB12CD34', createdAt: '2026-11-21T10:00:00Z' } },
      },
    });
    renderRoute('/emergency');

    const check = (
      await screen.findByRole('heading', { name: /Check a wound with your camera/ })
    ).closest('section')!;
    await userEvent.click(within(check).getByRole('radio', { name: 'Dog' }));
    await userEvent.upload(
      within(check).getByLabelText(/Photo of the wound or skin/),
      new File(['jpeg'], 'wound.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(within(check).getByRole('button', { name: 'Check wound now' }));
    expect(
      await within(check).findByRole('link', { name: /Not your pet\? Report it to rescuers/ }),
    ).toHaveAttribute('href', '#report-title');

    const report = within(
      screen.getByRole('heading', { name: /Report an animal in need/ }).closest('section')!,
    );
    const attach = report.getByRole('checkbox', { name: /Attach my wound check/ });
    expect(attach).toBeChecked();
    expect(attach.closest('label')).toHaveTextContent(
      'Urgent veterinary attention. Possible problem: heavily bleeding wound',
    );

    await userEvent.selectOptions(report.getByLabelText('Animal'), 'DOG');
    await userEvent.type(report.getByLabelText('Short title'), 'Injured dog near the bus stop');
    await userEvent.type(
      report.getByLabelText('What did you see?'),
      'A dog with a bleeding leg is lying near the bus stop.',
    );
    await userEvent.type(report.getByLabelText('Where exactly?'), 'Main Street bus stop');
    await userEvent.type(report.getByLabelText('Town or city'), 'Kandy');
    await userEvent.type(report.getByLabelText('Your name'), 'Kamal');
    await userEvent.type(report.getByLabelText('Your phone number'), '0771234567');
    await userEvent.click(report.getByRole('button', { name: 'Send report' }));

    expect(await report.findByText('AB12CD34')).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/emergency/rescue')!;
    const body = JSON.parse(String(init!.body));
    expect(body.woundCheckTriage).toBe('URGENT');
    expect(body.woundCheckSummary).toContain('Possible problem: heavily bleeding wound');
  });
});

describe('floating pet-care assistant', () => {
  it('opens from the corner, answers, and closes with Escape', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'POST /api/chat': {
        status: 200,
        body: {
          reply: {
            kind: 'smalltalk',
            text: 'Hello! I can answer general questions about dogs and cats.',
            emergency: null,
            article: null,
            related: [],
            suggestions: [],
            actions: [],
            score: null,
            disclaimer: 'General information only, not veterinary advice.',
          },
          saved: false,
        },
      },
    });
    renderRoute('/about');

    const launcher = await screen.findByRole('button', { name: 'Ask VetNexa' });
    await userEvent.click(launcher);
    const panel = await screen.findByRole('dialog', { name: /Ask VetNexa/ });
    await userEvent.type(await within(panel).findByLabelText('Your question'), 'hello{Enter}');
    expect(await within(panel).findByText(/I can answer general questions/)).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Ask VetNexa' })).toHaveFocus();
  });

  it('is not shown on the full assistant page', async () => {
    mockApi({ 'GET /api/auth/session': signedOut });
    renderRoute('/assistant');
    await screen.findByRole('heading', { name: 'Ask VetNexa', level: 1 });
    expect(screen.queryByRole('button', { name: 'Ask VetNexa' })).not.toBeInTheDocument();
  });
});
