/**
 * Development seed data for VetNexa.
 *
 * Creates a realistic set of users, pets, clinics, health records, consultations,
 * rescue reports and adoption listings so every dashboard has meaningful content.
 * All people and animals are fictional. The clinics are real Sri Lankan veterinary clinics,
 * listed with their public details only: no demo vets, consultations or reviews are linked to them.
 *
 * Run with: npm run db:seed -w @vetnexa/api   (wipes existing data first)
 *
 * Every demo account gets the password in the SEED_DEMO_PASSWORD environment variable. No
 * password is stored in the repository, and the seed refuses to run without one or in
 * production. The password is never printed.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { addDemoAnimals, addDemoPhotos } from '../src/lib/demo-photos';
import { createPrismaClient } from '../src/lib/prisma';

const prisma = createPrismaClient();

/** At least 12 characters with lower case, upper case and a number. */
const STRONG_ENOUGH = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12,128}$/;

/** The demo password from the environment, or a clear error. Never logged. */
function demoPassword(): string {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('The demo seed wipes the database, so it never runs with NODE_ENV=production.');
  }
  const password = process.env['SEED_DEMO_PASSWORD'] ?? '';
  if (!STRONG_ENOUGH.test(password)) {
    throw new Error(
      'Set SEED_DEMO_PASSWORD (at least 12 characters, with upper and lower case letters and a ' +
        'number) before seeding. Every demo account gets this password.',
    );
  }
  return password;
}

// Dates are relative to "today" so reminders and upcoming appointments always look current.
const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (days: number, hour = 10) => {
  const date = new Date(Date.now() + days * DAY);
  date.setHours(hour, 0, 0, 0);
  return date;
};
const yearsAgo = (years: number, months = 0) =>
  new Date(Date.now() - (years * 365 + months * 30) * DAY);

async function clearDatabase() {
  // Delete children before parents so foreign keys are never violated.
  await prisma.contactMessage.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.adoptionApplication.deleteMany();
  await prisma.adoptionListing.deleteMany();
  await prisma.rescueReport.deleteMany();
  await prisma.review.deleteMany();
  await prisma.consultation.deleteMany();
  await prisma.woundAssessment.deleteMany();
  await prisma.healthRecord.deleteMany();
  await prisma.pet.deleteMany();
  await prisma.vetProfile.deleteMany();
  await prisma.clinic.deleteMany();
  await prisma.user.deleteMany();
}

const weekdayHours = (open: string, close: string, saturday?: string, sunday?: string) => ({
  mon: `${open}-${close}`,
  tue: `${open}-${close}`,
  wed: `${open}-${close}`,
  thu: `${open}-${close}`,
  fri: `${open}-${close}`,
  sat: saturday ?? `${open}-${close}`,
  sun: sunday ?? 'Closed',
});
const allDay = weekdayHours('00:00', '23:59', '00:00-23:59', '00:00-23:59');
/** The same hours every day except the weekend days given; "09:00-13:00, 16:00-20:00" has a break. */
const daily = (hours: string, except: Partial<Record<'sat' | 'sun', string>> = {}) => ({
  mon: hours,
  tue: hours,
  wed: hours,
  thu: hours,
  fri: hours,
  sat: hours,
  sun: hours,
  ...except,
});

// Real Sri Lankan veterinary clinics that treat dogs and cats. Names, addresses, phone numbers,
// hours and services are copied from each clinic's own website or its Google Maps listing
// (checked 29 November 2026); map positions come from Google Maps. Nothing is guessed: where a
// clinic publishes no services, only a general check-up is listed and the description says so.
// No reviews or vets are attached to these clinics: the demo people are fictional.
const clinicsData = [
  {
    name: 'Rover Veterinary Hospital',
    slug: 'rover-veterinary-hospital-battaramulla',
    description:
      'Veterinary hospital with separate floors for dogs and cats, appointment-based consultations and a 24-hour emergency and critical care unit with an on-site veterinarian.',
    addressLine: '123/4 Pannipitiya Road',
    city: 'Battaramulla',
    district: 'Colombo',
    latitude: 6.898844,
    longitude: 79.92333,
    phone: '0112076070',
    email: 'info@rovervet.lk',
    website: 'https://rovervet.lk',
    services: [
      'Emergency care',
      'ICU',
      'Surgery',
      'Diagnostics',
      'Laboratory',
      'Vaccination',
      'Grooming',
      'Boarding',
    ],
    openingHours: weekdayHours('08:00', '22:00', '08:00-22:00', '08:00-22:00'),
    hasEmergency: true,
    isOpen24Hours: false,
  },
  {
    name: 'Pet Pulse Animal Hospital',
    slug: 'pet-pulse-animal-hospital-battaramulla',
    description:
      'Animal hospital for dogs, cats and other pets, with 24/7 emergency and telephone support and a pick-up and drop-off service for small animals.',
    addressLine: '952 1/1 TC Gardens Road, Battaramulla - Pannipitiya Road',
    city: 'Battaramulla',
    district: 'Colombo',
    latitude: 6.899948,
    longitude: 79.921964,
    phone: '0112879494',
    email: 'welcome@petpulseanimalhospital.com',
    website: 'https://petpulseanimalhospital.com',
    services: [
      'Emergency care',
      'Vaccination',
      'Diagnostics',
      'Surgery',
      'Dental care',
      'Spay and neuter',
      'Senior pet care',
      'Microchipping',
    ],
    openingHours: weekdayHours('08:30', '21:00', '08:30-21:00', '08:30-21:00'),
    hasEmergency: true,
    isOpen24Hours: false,
  },
  {
    name: 'Royalpets Animal Hospital',
    slug: 'royalpets-animal-hospital-kandy',
    description:
      'Animal hospital for dogs and cats in Kandy, open 24/7 for emergency and critical care, with surgery, an ICU, X-ray, ultrasound and an in-house laboratory.',
    addressLine: '117/17/1/1 Anagarika Dharmapala Mawatha',
    city: 'Kandy',
    district: 'Kandy',
    latitude: 7.292727,
    longitude: 80.648812,
    phone: '0768873874',
    email: 'royalpetsclinic@gmail.com',
    website: 'https://royalpetsanimalhospital.com',
    services: [
      'Emergency care',
      'ICU',
      'Surgery',
      'Diagnostics',
      'Laboratory',
      'Vaccination',
      'Grooming',
      'Boarding',
    ],
    openingHours: allDay,
    hasEmergency: true,
    isOpen24Hours: true,
  },
  {
    name: 'Veterinary Teaching Hospital, University of Peradeniya',
    slug: 'veterinary-teaching-hospital-peradeniya',
    description:
      'Teaching hospital of the Faculty of Veterinary Medicine and Animal Science, with a 24-hour emergency and critical care service. Appointments are made through a referring veterinarian; please call before going.',
    addressLine: 'Faculty of Veterinary Medicine and Animal Science, University of Peradeniya',
    city: 'Peradeniya',
    district: 'Kandy',
    latitude: 7.263562,
    longitude: 80.595433,
    phone: '0812388664',
    email: 'head-vcs@vet.pdn.ac.lk',
    website: 'https://vet.pdn.ac.lk/vth/services.php',
    services: ['Emergency care', 'ICU', 'Surgery', 'Diagnostics', 'Laboratory', 'Vaccination'],
    openingHours: weekdayHours('08:00', '20:00', '08:00-20:00', '08:00-12:00'),
    hasEmergency: true,
    isOpen24Hours: false,
  },
  {
    name: 'The Veterinary Hospital Kurunegala (TVH)',
    slug: 'the-veterinary-hospital-kurunegala',
    description:
      'Veterinary hospital with an on-site laboratory, digital X-ray and ultrasound, and home visits. New cases are admitted until 9:00 PM.',
    addressLine: '114 Bauddhaloka Mawatha',
    city: 'Kurunegala',
    district: 'Kurunegala',
    latitude: 7.482845,
    longitude: 80.356431,
    phone: '0372223435',
    website: 'https://www.theveterinaryhospital.com',
    services: [
      'Surgery',
      'Diagnostics',
      'Laboratory',
      'Vaccination',
      'Dental care',
      'Home visits',
      'Grooming',
    ],
    openingHours: weekdayHours('08:00', '22:00', '08:00-22:00', '08:00-22:00'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'PetVet Clinic',
    slug: 'petvet-clinic-colombo-5',
    description:
      'Full-service veterinary hospital for dogs and cats with a 24-hour emergency service, surgery, laboratory, dental care and house visits.',
    addressLine: '98/4 Havelock Road, Colombo 05',
    city: 'Colombo',
    district: 'Colombo',
    latitude: 6.894473,
    longitude: 79.860288,
    phone: '0777738838',
    website: 'https://www.petvet.lk',
    services: [
      'Emergency care',
      'Surgery',
      'Laboratory',
      'Dental care',
      'Vaccination',
      'Home visits',
      'Grooming',
    ],
    openingHours: allDay,
    hasEmergency: true,
    isOpen24Hours: true,
  },
  {
    name: 'PetsVcare Animal Hospital',
    slug: 'petsvcare-animal-hospital-colombo-5',
    description:
      'Animal hospital with digital X-ray, ultrasound, a clinical laboratory, surgery, boarding and a mobile service. New cases are admitted until 9:00 PM.',
    addressLine: '506/7 Elvitigala Mawatha, Colombo 05',
    city: 'Colombo',
    district: 'Colombo',
    latitude: 6.893825,
    longitude: 79.876873,
    phone: '0773457238',
    email: 'info@petsvcare.lk',
    website: 'https://petsvcare.lk',
    services: [
      'Vaccination',
      'Surgery',
      'Diagnostics',
      'Laboratory',
      'Dental care',
      'Microchipping',
      'Grooming',
      'Boarding',
    ],
    openingHours: {
      mon: '08:00-22:00',
      tue: '08:00-22:00',
      wed: '08:00-22:00',
      thu: '09:00-22:00',
      fri: '08:00-22:00',
      sat: '09:00-22:00',
      sun: '08:00-22:00',
    },
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Sky Pet Animal Hospital',
    slug: 'sky-pet-animal-hospital-colombo-8',
    description:
      'Animal hospital in Borella. Its services are not published online, so please phone to ask before you go.',
    addressLine: '24 Gorakagaha Path, Colombo 08',
    city: 'Colombo',
    district: 'Colombo',
    latitude: 6.919997,
    longitude: 79.884905,
    phone: '0113144447',
    services: ['General check-up'],
    openingHours: weekdayHours('08:30', '20:00', '08:30-20:00', '08:30-20:00'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Zootopia Vets',
    slug: 'zootopia-vets-nugegoda',
    description:
      'Veterinary clinic for dogs and cats with surgery, dental care, diagnostics, ultrasound, cat boarding and home visits.',
    addressLine: '23/1B 2nd Lane, Mirihana Road',
    city: 'Nugegoda',
    district: 'Colombo',
    latitude: 6.871632,
    longitude: 79.898201,
    phone: '0701011761',
    email: 'zootopiavets@gmail.com',
    website: 'https://zootopiavets.lk',
    services: [
      'Vaccination',
      'Surgery',
      'Spay and neuter',
      'Dental care',
      'Diagnostics',
      'Grooming',
      'Boarding',
      'Home visits',
    ],
    openingHours: weekdayHours('09:00', '20:00', '09:00-20:00', '09:00-20:00'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Pet n Doc Wattala (Animal Hospital)',
    slug: 'pet-n-doc-wattala',
    description:
      'Animal hospital on Negombo Road, Wattala. Its services are not published online, so please phone to ask before you go.',
    addressLine: '163 Negombo Road',
    city: 'Wattala',
    district: 'Gampaha',
    latitude: 6.979893,
    longitude: 79.88846,
    phone: '0771999599',
    services: ['General check-up'],
    openingHours: {
      mon: '11:00-20:00',
      tue: '10:30-20:00',
      wed: '10:30-20:00',
      thu: '10:30-20:00',
      fri: '10:30-20:00',
      sat: '10:30-20:00',
      sun: '10:30-20:00',
    },
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'KR Pet Hospital',
    slug: 'kr-pet-hospital-wattala',
    description:
      'Pet hospital that takes emergency cases, with surgery, hospitalisation, a laboratory, a pharmacy and home visits.',
    addressLine: '82 Negombo Road',
    city: 'Wattala',
    district: 'Gampaha',
    latitude: 6.976353,
    longitude: 79.888547,
    phone: '0767640006',
    website: 'https://krpethospital.wordpress.com',
    services: [
      'Emergency care',
      'Vaccination',
      'Surgery',
      'Laboratory',
      'Grooming',
      'Boarding',
      'Home visits',
    ],
    openingHours: weekdayHours('08:00', '23:00', '08:00-23:00', '08:00-23:00'),
    hasEmergency: true,
    isOpen24Hours: false,
  },
  {
    name: 'Negombo Animal Hospital',
    slug: 'negombo-animal-hospital',
    description:
      'Animal hospital in Negombo, closed for a break in the afternoon. Its services are not published online, so please phone to ask before you go.',
    addressLine: '40/8 Canal Close, Negombo - Mirigama Road',
    city: 'Negombo',
    district: 'Gampaha',
    latitude: 7.214341,
    longitude: 79.850173,
    phone: '0312238355',
    services: ['General check-up'],
    openingHours: daily('09:30-13:30, 17:30-21:30', { sun: '09:00-14:30' }),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Lovely Pet Animal Care Clinic',
    slug: 'lovely-pet-animal-care-clinic-negombo',
    description:
      'Animal clinic in Negombo with morning and evening sessions. Its services are not published online, so please phone to ask before you go.',
    addressLine: '75 Weboda Road',
    city: 'Negombo',
    district: 'Gampaha',
    latitude: 7.206128,
    longitude: 79.858405,
    phone: '0773263039',
    services: ['General check-up'],
    openingHours: daily('08:30-12:30, 16:00-20:00', { sun: '08:30-12:30' }),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Bestpet Veterinary Hospital',
    slug: 'bestpet-veterinary-hospital-gampaha',
    description:
      'Veterinary hospital offering consultations, vaccination, a wide range of surgery, skin and allergy care and nutrition advice. Closed on Poya days.',
    addressLine: '266/10 Gunathilaka Mawatha',
    city: 'Gampaha',
    district: 'Gampaha',
    latitude: 7.089543,
    longitude: 80.000988,
    phone: '0777708292',
    website: 'https://bestpet.lk',
    services: [
      'Vaccination',
      'Surgery',
      'Spay and neuter',
      'Dermatology',
      'Dental care',
      'Nutrition advice',
    ],
    openingHours: weekdayHours('08:30', '20:30', '08:30-20:30', '08:30-20:30'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'UniVet Animal Clinic Gampaha',
    slug: 'univet-animal-clinic-gampaha',
    description:
      'Evening veterinary clinic, also open on weekend mornings. Its services are not published online, so please phone to ask before you go.',
    addressLine: 'Orutota Road',
    city: 'Gampaha',
    district: 'Gampaha',
    latitude: 7.080755,
    longitude: 79.987218,
    phone: '0713390040',
    services: ['General check-up'],
    openingHours: daily('17:30-20:30', {
      sat: '08:30-12:30, 17:30-20:30',
      sun: '08:30-12:30, 17:30-20:30',
    }),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Happy Avenue Animal Clinic',
    slug: 'happy-avenue-animal-clinic-udugampola',
    description:
      'Animal clinic in Udugampola, near Gampaha. Its services are not published online, so please phone to ask before you go.',
    addressLine: '139/5 Dombawala, Udugampola',
    city: 'Gampaha',
    district: 'Gampaha',
    latitude: 7.116605,
    longitude: 79.985049,
    phone: '0715655440',
    services: ['General check-up'],
    openingHours: weekdayHours('08:30', '20:30', '08:30-20:30', '08:30-20:30'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Best Care VetZone Animal Hospital',
    slug: 'best-care-vetzone-animal-hospital-kandy',
    description:
      'Animal hospital and pet shop in Kandy. Its services are not published online, so please phone to ask before you go.',
    addressLine: '25 George E De Silva Mawatha',
    city: 'Kandy',
    district: 'Kandy',
    latitude: 7.287652,
    longitude: 80.624002,
    phone: '0771784784',
    services: ['General check-up'],
    openingHours: weekdayHours('09:00', '20:00', '09:00-20:00', '09:00-20:00'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Pet Care Animal Hospital Kandy',
    slug: 'pet-care-animal-hospital-kandy',
    description:
      'Animal hospital in Tennekumbura, Kandy. Its services are not published online, so please phone to ask before you go.',
    addressLine: 'A26, Tennekumbura',
    city: 'Kandy',
    district: 'Kandy',
    latitude: 7.28478,
    longitude: 80.663043,
    phone: '0774952194',
    services: ['General check-up'],
    openingHours: weekdayHours('08:00', '20:30', '08:00-20:30', '08:00-20:30'),
    hasEmergency: false,
    isOpen24Hours: false,
  },
  {
    name: 'Kandy Pets Animal Hospital',
    slug: 'kandy-pets-animal-hospital',
    description:
      'Animal hospital on Katugastota Road, listed as open 24 hours. Its services are not published online, so please phone to ask before you go.',
    addressLine: '115 Katugastota Road',
    city: 'Kandy',
    district: 'Kandy',
    latitude: 7.306368,
    longitude: 80.634409,
    phone: '0778911491',
    services: ['General check-up'],
    openingHours: allDay,
    hasEmergency: false,
    isOpen24Hours: true,
  },
  {
    name: 'Kandy Vet Care',
    slug: 'kandy-vet-care-pilimathalawa',
    description:
      'Animal hospital in Pilimathalawa, closed for a break in the afternoon. Its services are not published online, so please phone to ask before you go.',
    addressLine: '97 Embilmeegama, Pilimathalawa',
    city: 'Kandy',
    district: 'Kandy',
    latitude: 7.265141,
    longitude: 80.563078,
    phone: '0778368345',
    services: ['General check-up'],
    openingHours: daily('08:00-12:00, 15:00-19:30', {
      sat: '09:00-12:00, 15:00-19:30',
      sun: '09:00-12:00, 15:00-19:30',
    }),
    hasEmergency: false,
    isOpen24Hours: false,
  },
];

async function main() {
  // Checked before anything is deleted, so a missing password leaves the database untouched.
  const passwordHash = await bcrypt.hash(demoPassword(), 12);
  console.warn('Seeding VetNexa database...');
  await clearDatabase();

  // ── Clinics ──
  await Promise.all(clinicsData.map((clinic) => prisma.clinic.create({ data: clinic })));

  // ── Users ──
  const admin = await prisma.user.create({
    data: {
      email: 'admin@vetnexa.lk',
      passwordHash,
      firstName: 'Pradeesha',
      lastName: 'Baskaran',
      phone: '0785503592',
      role: 'ADMIN',
      city: 'Colombo',
    },
  });

  const makeOwner = (
    firstName: string,
    lastName: string,
    email: string,
    phone: string,
    city: string,
  ) =>
    prisma.user.create({
      data: { email, passwordHash, firstName, lastName, phone, city, role: 'OWNER' },
    });
  const nimali = await makeOwner(
    'Nimali',
    'Perera',
    'nimali.perera@example.com',
    '0771234567',
    'Colombo',
  );
  const kasun = await makeOwner(
    'Kasun',
    'Jayawardena',
    'kasun.j@example.com',
    '0712345678',
    'Kandy',
  );
  const tharushi = await makeOwner(
    'Tharushi',
    'Fernando',
    'tharushi.f@example.com',
    '0769876543',
    'Negombo',
  );

  const makeVet = async (
    firstName: string,
    lastName: string,
    email: string,
    phone: string,
    city: string,
    profile: {
      licenseNumber: string;
      specialization: string;
      yearsExperience: number;
      bio: string;
      isVerified: boolean;
    },
  ) =>
    prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName,
        lastName,
        phone,
        city,
        role: 'VET',
        vetProfile: {
          create: { ...profile, verifiedAt: profile.isVerified ? daysFromNow(-120) : null },
        },
      },
    });
  const drAnjali = await makeVet(
    'Anjali',
    'Wickramasinghe',
    'dr.anjali@example.com',
    '0773456789',
    'Colombo',
    {
      licenseNumber: 'SLVC-2014-0457',
      specialization: 'Small animal surgery',
      yearsExperience: 11,
      bio: 'Graduate of the University of Peradeniya Faculty of Veterinary Medicine with a special interest in soft-tissue surgery and wound management.',
      isVerified: true,
    },
  );
  const drRuwan = await makeVet(
    'Ruwan',
    'Senanayake',
    'dr.ruwan@example.com',
    '0718765432',
    'Nugegoda',
    {
      licenseNumber: 'SLVC-2017-0812',
      specialization: 'Preventive care and nutrition',
      yearsExperience: 8,
      bio: 'Focuses on vaccination programmes, nutrition and long-term wellness plans for dogs and cats.',
      isVerified: true,
    },
  );
  await makeVet('Shalini', 'Rajendran', 'dr.shalini@example.com', '0754321987', 'Kandy', {
    licenseNumber: 'SLVC-2023-1290',
    specialization: 'Dermatology',
    yearsExperience: 2,
    bio: 'Recently qualified veterinarian with an interest in skin and allergy conditions.',
    isVerified: true,
  });

  const rescuerHelping = await prisma.user.create({
    data: {
      email: 'rescue@helpingpaws.example.com',
      passwordHash,
      firstName: 'Dilan',
      lastName: 'Gunasekara',
      phone: '0779988776',
      city: 'Colombo',
      role: 'RESCUER',
      rescuerVerifiedAt: new Date(),
    },
  });
  const rescuerKandy = await prisma.user.create({
    data: {
      email: 'hillcountry.rescue@example.com',
      passwordHash,
      firstName: 'Malsha',
      lastName: 'Herath',
      phone: '0716655443',
      city: 'Kandy',
      role: 'RESCUER',
      rescuerVerifiedAt: new Date(),
    },
  });
  // A newer volunteer group in Galle.
  await prisma.user.create({
    data: {
      email: 'new.rescuer@example.com',
      passwordHash,
      firstName: 'Kavindu',
      lastName: 'Rajapaksha',
      phone: '0751122334',
      city: 'Galle',
      role: 'RESCUER',
      rescuerVerifiedAt: new Date(),
      rescuerProfile: {
        create: {
          orgName: 'Galle Street Paws',
          about: 'Volunteer group feeding and rescuing street dogs around Galle.',
          city: 'Galle',
        },
      },
    },
  });

  // ── Pets ──
  const bruno = await prisma.pet.create({
    data: {
      ownerId: nimali.id,
      name: 'Bruno',
      species: 'DOG',
      breed: 'Labrador Retriever',
      sex: 'MALE',
      dateOfBirth: yearsAgo(4, 3),
      weightKg: 31.4,
      color: 'Golden',
      microchipId: '900164000123456',
      isNeutered: true,
      notes: 'Loves swimming. Mild chicken allergy.',
    },
  });
  const luna = await prisma.pet.create({
    data: {
      ownerId: nimali.id,
      name: 'Luna',
      species: 'CAT',
      breed: 'Domestic Shorthair',
      sex: 'FEMALE',
      dateOfBirth: yearsAgo(2, 1),
      weightKg: 3.8,
      color: 'Tabby',
      isNeutered: true,
    },
  });
  const rocky = await prisma.pet.create({
    data: {
      ownerId: kasun.id,
      name: 'Rocky',
      species: 'DOG',
      breed: 'Sri Lankan Mixed Breed',
      sex: 'MALE',
      dateOfBirth: yearsAgo(6),
      weightKg: 18.2,
      color: 'Brown and white',
      isNeutered: false,
      notes: 'Rescued from Peradeniya in 2021. Nervous around loud noises.',
    },
  });
  const kitty = await prisma.pet.create({
    data: {
      ownerId: kasun.id,
      name: 'Mimi',
      species: 'CAT',
      breed: 'Persian',
      sex: 'FEMALE',
      dateOfBirth: yearsAgo(8, 6),
      weightKg: 4.4,
      color: 'White',
      isNeutered: true,
      notes: 'Senior cat. Needs regular grooming and kidney checks.',
    },
  });
  const max = await prisma.pet.create({
    data: {
      ownerId: tharushi.id,
      name: 'Max',
      species: 'DOG',
      breed: 'German Shepherd',
      sex: 'MALE',
      dateOfBirth: yearsAgo(1, 4),
      weightKg: 27.0,
      color: 'Black and tan',
      microchipId: '900164000987654',
    },
  });

  // ── Health records ──
  await prisma.healthRecord.createMany({
    data: [
      {
        petId: bruno.id,
        type: 'VACCINATION',
        title: 'DHPPi + Leptospirosis booster',
        recordDate: daysFromNow(-340),
        nextDueDate: daysFromNow(25),
        vetName: 'Dr. Ruwan Senanayake',
        clinicName: 'Neighbourhood vet clinic',
        createdById: drRuwan.id,
      },
      {
        petId: bruno.id,
        type: 'VACCINATION',
        title: 'Anti-rabies vaccine',
        recordDate: daysFromNow(-200),
        nextDueDate: daysFromNow(165),
        vetName: 'Dr. Ruwan Senanayake',
        clinicName: 'Neighbourhood vet clinic',
        createdById: drRuwan.id,
      },
      {
        petId: bruno.id,
        type: 'ALLERGY',
        title: 'Chicken protein allergy',
        description:
          'Itchy skin and ear infections after chicken-based food. Switched to fish-based diet.',
        recordDate: daysFromNow(-500),
        createdById: nimali.id,
      },
      {
        petId: bruno.id,
        type: 'MEDICATION',
        title: 'Monthly tick and flea prevention',
        description: 'Fluralaner chewable, 1 tablet every 12 weeks.',
        recordDate: daysFromNow(-70),
        nextDueDate: daysFromNow(14),
        createdById: nimali.id,
      },
      {
        petId: bruno.id,
        type: 'TREATMENT',
        title: 'Paw pad laceration cleaned and dressed',
        description:
          'Small cut on left front pad from broken glass. Cleaned, dressed, antibiotics for 5 days. Healed well.',
        recordDate: daysFromNow(-45),
        vetName: 'Dr. Anjali Wickramasinghe',
        clinicName: 'Neighbourhood vet clinic',
        createdById: drAnjali.id,
      },
      {
        petId: luna.id,
        type: 'VACCINATION',
        title: 'Feline tricat (FVRCP)',
        recordDate: daysFromNow(-355),
        nextDueDate: daysFromNow(10),
        vetName: 'Dr. Ruwan Senanayake',
        clinicName: 'Neighbourhood vet clinic',
        createdById: drRuwan.id,
      },
      {
        petId: luna.id,
        type: 'SURGERY',
        title: 'Spay surgery',
        description: 'Routine ovariohysterectomy, uneventful recovery.',
        recordDate: daysFromNow(-600),
        vetName: 'Dr. Anjali Wickramasinghe',
        clinicName: 'Neighbourhood vet clinic',
        createdById: drAnjali.id,
      },
      {
        petId: rocky.id,
        type: 'VACCINATION',
        title: 'Anti-rabies vaccine',
        recordDate: daysFromNow(-390),
        nextDueDate: daysFromNow(-25),
        clinicName: 'Family vet in Kandy',
        createdById: kasun.id,
      },
      {
        petId: rocky.id,
        type: 'CHECKUP',
        title: 'Annual health check',
        description: 'Healthy weight. Mild tartar on back teeth – dental cleaning suggested.',
        recordDate: daysFromNow(-120),
        clinicName: 'Family vet in Kandy',
        createdById: kasun.id,
      },
      {
        petId: kitty.id,
        type: 'CHECKUP',
        title: 'Senior wellness blood panel',
        description: 'Kidney values slightly elevated. Recheck in 6 months, renal diet started.',
        recordDate: daysFromNow(-160),
        nextDueDate: daysFromNow(20),
        clinicName: 'Family vet in Kandy',
        createdById: kasun.id,
      },
      {
        petId: max.id,
        type: 'VACCINATION',
        title: 'Puppy vaccination – final dose',
        recordDate: daysFromNow(-300),
        nextDueDate: daysFromNow(65),
        clinicName: 'Family vet in Negombo',
        createdById: tharushi.id,
      },
      {
        petId: max.id,
        type: 'MEDICATION',
        title: 'Deworming',
        description: 'Broad-spectrum dewormer.',
        recordDate: daysFromNow(-80),
        nextDueDate: daysFromNow(10),
        createdById: tharushi.id,
      },
    ],
  });

  // ── Consultations ──
  await prisma.consultation.createMany({
    data: [
      {
        petId: bruno.id,
        ownerId: nimali.id,
        vetId: drRuwan.id,
        status: 'CONFIRMED',
        scheduledAt: daysFromNow(3, 16),
        reason: 'Annual vaccination booster and general check-up.',
      },
      {
        petId: luna.id,
        ownerId: nimali.id,
        vetId: drRuwan.id,
        type: 'VIDEO',
        status: 'REQUESTED',
        scheduledAt: daysFromNow(6, 18),
        reason: 'Reduced appetite for two days, otherwise active.',
      },
      {
        petId: bruno.id,
        ownerId: nimali.id,
        vetId: drAnjali.id,
        status: 'COMPLETED',
        scheduledAt: daysFromNow(-45, 11),
        reason: 'Bleeding cut on front paw after a walk.',
        diagnosis: 'Superficial laceration of left front paw pad, no foreign body.',
        treatment: 'Wound flushed and dressed. Amoxicillin-clavulanate for 5 days.',
        vetNotes: 'Owner to keep dressing dry and return if swelling appears.',
        followUpAt: daysFromNow(-38, 11),
      },
      {
        petId: max.id,
        ownerId: tharushi.id,
        vetId: drAnjali.id,
        status: 'CONFIRMED',
        scheduledAt: daysFromNow(1, 9),
        reason: 'Limping on right hind leg after playing.',
      },
      {
        petId: rocky.id,
        ownerId: kasun.id,
        vetId: drAnjali.id,
        status: 'CANCELLED',
        scheduledAt: daysFromNow(-10, 14),
        reason: 'Dental cleaning consultation.',
      },
    ],
  });

  // No AI wound assessments are seeded: every stored result must come from the model.

  // No reviews are seeded: the clinics are real, so only real visitors should review them.

  // ── Rescue reports ──
  await prisma.rescueReport.createMany({
    data: [
      {
        reporterId: tharushi.id,
        species: 'DOG',
        title: 'Injured puppy near bus stand',
        description:
          'Small brown puppy limping, appears to have a wound on the back leg. Staying under a parked tuk-tuk.',
        locationText: 'Negombo main bus stand, near the fruit stalls',
        city: 'Negombo',
        latitude: 7.2091,
        longitude: 79.8389,
        urgency: 'HIGH',
        status: 'OPEN',
        contactPhone: '0769876543',
      },
      {
        reporterId: nimali.id,
        assignedToId: rescuerHelping.id,
        species: 'CAT',
        title: 'Kittens abandoned in a box',
        description:
          'Three kittens, around 4 weeks old, left in a cardboard box beside the temple wall.',
        locationText: 'Behind Gangaramaya Temple car park',
        city: 'Colombo',
        latitude: 6.9167,
        longitude: 79.8565,
        urgency: 'CRITICAL',
        status: 'IN_PROGRESS',
      },
      {
        reporterId: kasun.id,
        assignedToId: rescuerKandy.id,
        species: 'DOG',
        title: 'Dog with skin infection',
        description: 'Adult female dog with severe hair loss and scratching, friendly with people.',
        locationText: 'Near Kandy Lake, Sangaraja Mawatha',
        city: 'Kandy',
        urgency: 'MEDIUM',
        status: 'RESCUED',
      },
      {
        reporterId: kasun.id,
        species: 'CAT',
        title: 'Injured kitten under a parked bus',
        description: 'Small tabby kitten limping on a front leg, hiding under buses and crying.',
        locationText: 'Peradeniya bus stand, near the ticket office',
        city: 'Kandy',
        urgency: 'HIGH',
        status: 'OPEN',
      },
    ],
  });

  // ── Adoption listings ──
  const listings = await Promise.all(
    [
      {
        rescuerId: rescuerHelping.id,
        name: 'Coco',
        species: 'DOG' as const,
        breed: 'Mixed breed',
        sex: 'FEMALE' as const,
        ageGroup: 'YOUNG' as const,
        approxAgeMonths: 10,
        size: 'Medium',
        city: 'Colombo',
        description:
          'Coco is a playful, affectionate young dog who loves car rides and belly rubs. Walks well on a lead.',
        healthSummary: 'Vaccinated, dewormed and spayed. Healthy.',
        vaccination: 'COMPLETE' as const,
        isNeutered: true,
        goodWithChildren: true,
        goodWithPets: true,
      },
      {
        rescuerId: rescuerHelping.id,
        name: 'Shadow',
        species: 'CAT' as const,
        breed: 'Domestic Shorthair',
        sex: 'MALE' as const,
        ageGroup: 'ADULT' as const,
        approxAgeMonths: 36,
        size: 'Small',
        city: 'Colombo',
        description:
          'A calm black cat who enjoys quiet homes and sunny windowsills. Litter trained.',
        healthSummary: 'Neutered and vaccinated. FIV negative.',
        vaccination: 'COMPLETE' as const,
        isNeutered: true,
        goodWithChildren: true,
        goodWithPets: false,
      },
      {
        rescuerId: rescuerKandy.id,
        name: 'Sudu',
        species: 'DOG' as const,
        breed: 'Sri Lankan Mixed Breed',
        sex: 'FEMALE' as const,
        ageGroup: 'ADULT' as const,
        approxAgeMonths: 48,
        size: 'Medium',
        city: 'Kandy',
        description:
          'Rescued from the streets near Kandy Lake. Gentle and loyal, recovering well from a skin condition.',
        healthSummary: 'Mange treatment completed, coat regrowing. Vaccinated.',
        vaccination: 'COMPLETE' as const,
        isNeutered: true,
        goodWithChildren: true,
        goodWithPets: true,
      },
      {
        rescuerId: rescuerKandy.id,
        name: 'Pepper and Salt',
        species: 'CAT' as const,
        breed: 'Mixed',
        sex: 'UNKNOWN' as const,
        ageGroup: 'BABY' as const,
        approxAgeMonths: 3,
        size: 'Small',
        city: 'Kandy',
        description:
          'Two inseparable kittens looking to be adopted together. Curious, playful and very social.',
        healthSummary: 'First vaccination done. Second due in 3 weeks.',
        vaccination: 'STARTED' as const,
        isNeutered: false,
        goodWithChildren: true,
        goodWithPets: true,
      },
      {
        rescuerId: rescuerHelping.id,
        name: 'Tiger',
        species: 'DOG' as const,
        breed: 'Mixed breed',
        sex: 'MALE' as const,
        ageGroup: 'SENIOR' as const,
        approxAgeMonths: 108,
        size: 'Large',
        city: 'Dehiwala',
        description:
          'Tiger is a dignified senior who loves slow walks and naps. Perfect for a quiet household.',
        healthSummary: 'Mild arthritis managed with supplements.',
        vaccination: 'COMPLETE' as const,
        isNeutered: true,
        goodWithChildren: true,
        goodWithPets: false,
      },
      {
        rescuerId: rescuerHelping.id,
        name: 'Bella',
        species: 'DOG' as const,
        breed: 'Labrador mix',
        sex: 'FEMALE' as const,
        ageGroup: 'YOUNG' as const,
        approxAgeMonths: 14,
        size: 'Large',
        city: 'Colombo',
        description: 'Energetic and smart. Already knows sit and stay.',
        healthSummary: 'Vaccinated and spayed.',
        vaccination: 'COMPLETE' as const,
        isNeutered: true,
        goodWithChildren: true,
        goodWithPets: true,
        status: 'ADOPTED' as const,
      },
    ].map((listing) => prisma.adoptionListing.create({ data: listing })),
  );
  const [coco, shadow] = listings;

  await prisma.adoptionApplication.createMany({
    data: [
      {
        listingId: coco!.id,
        applicantId: tharushi.id,
        message:
          'We have a large garden and Max would love a companion. I work from home three days a week.',
        homeType: 'House with garden',
        hasOtherPets: true,
        hasChildren: false,
        contactPhone: '0769876543',
        status: 'UNDER_REVIEW',
      },
      {
        listingId: shadow!.id,
        applicantId: kasun.id,
        message: 'Looking for a calm cat to keep Mimi company in her senior years.',
        homeType: 'House',
        hasOtherPets: true,
        hasChildren: true,
        contactPhone: '0712345678',
        status: 'SUBMITTED',
      },
    ],
  });
  await prisma.adoptionListing.update({ where: { id: coco!.id }, data: { status: 'PENDING' } });

  // More dogs and cats, and real photos for every adoption ad (credits in demo-photos/CREDITS.md).
  await addDemoAnimals(prisma);
  await addDemoPhotos(prisma, fileURLToPath(new URL('../demo-photos', import.meta.url)));

  // No chat history is seeded: every assistant answer must come from the knowledge base.

  const counts = {
    users: await prisma.user.count(),
    clinics: await prisma.clinic.count(),
    pets: await prisma.pet.count(),
    healthRecords: await prisma.healthRecord.count(),
    consultations: await prisma.consultation.count(),
    reviews: await prisma.review.count(),
    rescueReports: await prisma.rescueReport.count(),
    adoptionListings: await prisma.adoptionListing.count(),
  };
  console.warn('Seed complete:', counts);
  console.warn(
    `Admin login: ${admin.email} (every demo account uses the SEED_DEMO_PASSWORD you set)`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
