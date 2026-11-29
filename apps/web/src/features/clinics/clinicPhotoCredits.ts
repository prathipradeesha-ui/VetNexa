/**
 * Credits for the clinic photos in public/clinic-photos (see CREDITS.csv there). The demo clinics are
 * fictional, so each shows a freely licensed photo of a real veterinary clinic room from Wikimedia
 * Commons, labelled as an example photo and credited as its licence requires.
 */
export interface ClinicPhotoCredit {
  alt: string;
  author: string;
  licence: string;
  page: string;
}

export const CLINIC_PHOTO_CREDITS: Record<string, ClinicPhotoCredit> = {
  '/clinic-photos/harbourview-animal-hospital-colombo.webp': {
    alt: 'Operating theatre at a veterinary hospital',
    author: 'USDAgov',
    licence: 'Public domain',
    page: 'https://commons.wikimedia.org/wiki/File:Navajo_Tech_U_Education_and_Research_for_Animal_Care_and_Human_Health_(20190909-OPPE-LSC-0772).jpg',
  },
  '/clinic-photos/green-paws-veterinary-clinic-nugegoda.webp': {
    alt: 'Consultation room with an examination table',
    author: 'Ktkvtsh',
    licence: 'CC BY 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Delta_Animal_Hospital_02.jpg',
  },
  '/clinic-photos/hillside-pet-care-centre-kandy.webp': {
    alt: 'A dog waiting for a check-up in an examination room',
    author: 'Ildar Sagdejev (Specious)',
    licence: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:2008-12-01_White_GSD_at_the_vet.jpg',
  },
  '/clinic-photos/southern-coast-veterinary-hospital-galle.webp': {
    alt: 'Surgery room with anaesthesia equipment',
    author: 'USDAgov',
    licence: 'Public domain',
    page: 'https://commons.wikimedia.org/wiki/File:Navajo_Tech_U_Education_and_Research_for_Animal_Care_and_Human_Health_(20190909-OPPE-LSC-0645).jpg',
  },
  '/clinic-photos/lagoon-side-animal-clinic-negombo.webp': {
    alt: 'Procedure room with a padded table and examination light',
    author: 'Veterinarian Pet Alliance',
    licence: 'CC BY 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Procedure_room_at_a_veterinary_clinic_in_Newark,_New_Jersey.jpg',
  },
  '/clinic-photos/northern-star-veterinary-centre-jaffna.webp': {
    alt: 'Treatment room in a veterinary hospital',
    author: 'Ariel Palmon',
    licence: 'CC BY-SA 3.0',
    page: 'https://commons.wikimedia.org/wiki/File:Veterinary_analyzed_Room.jpg',
  },
  '/clinic-photos/wayamba-pet-hospital-kurunegala.webp': {
    alt: 'Surgery room with monitoring equipment',
    author: 'USFWS Mountain-Prairie',
    licence: 'CC BY 2.0',
    page: 'https://commons.wikimedia.org/wiki/File:Interns_visit_the_NBFFCC_(7699987492).jpg',
  },
  '/clinic-photos/kelani-cat-dog-clinic-kiribathgoda.webp': {
    alt: 'A pet carrier in a clean examination room',
    author: 'Fowler&fowler',
    licence: 'CC BY-SA 3.0',
    page: 'https://commons.wikimedia.org/wiki/File:AwaitingDischarge.jpg',
  },
};
