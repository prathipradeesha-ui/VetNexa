import '../pages.css';

const BY_SA_4 = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const BY_SA_2 = { name: 'CC BY-SA 2.0', url: 'https://creativecommons.org/licenses/by-sa/2.0/' };
const BY_3 = { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' };
const BY_2 = { name: 'CC BY 2.0', url: 'https://creativecommons.org/licenses/by/2.0/' };
const CC0 = {
  name: 'CC0 (public domain)',
  url: 'https://creativecommons.org/publicdomain/zero/1.0/',
};

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;

/** Same list as apps/api/demo-photos/CREDITS.md. Keep the two in step. */
const credits = [
  {
    animal: 'Coco',
    author: 'Jakub Hałun',
    licence: BY_SA_4,
    file: '20160327_pies_nierasowy_3693.jpg',
  },
  {
    animal: 'Coco',
    author: 'Jakub Hałun',
    licence: BY_SA_4,
    file: '20160327_pies_nierasowy_3691.jpg',
  },
  {
    animal: 'Shadow',
    author: 'Timberfinch',
    licence: BY_SA_4,
    file: 'Black_domestic_shorthair_cat.jpg',
  },
  {
    animal: 'Sudu',
    author: 'Minilenami',
    licence: BY_SA_4,
    file: 'Stray_dog_at_Little_Adams_Peak_Sri_Lanka_2025.jpg',
  },
  {
    animal: 'Pepper and Salt',
    author: 'Andrea Kirkby',
    licence: BY_SA_2,
    file: 'Two_kittens_looking_at_the_lens_(Flickr).jpg',
  },
  {
    animal: 'Pepper and Salt',
    author: 'Andrea Kirkby',
    licence: BY_SA_2,
    file: 'Two_kittens_looking_away_(Flickr).jpg',
  },
  {
    animal: 'Tiger',
    author: 'Marek Ślusarczyk (Tupungato)',
    licence: BY_3,
    file: '009_Sleepy_senior_dog_-_old_mixed_breed_dog_in_Cuba.jpg',
  },
  {
    animal: 'Bella',
    author: 'Bruce Tonge',
    licence: BY_SA_2,
    file: 'Labrador_golden_retriever_mix.jpg',
  },
  { animal: 'Kalu', author: 'Sathiyamaran Praveen', licence: BY_SA_4, file: 'Black_Puppy.jpg' },
  { animal: 'Rani', author: 'Yumeshan Lakshitha', licence: BY_SA_4, file: 'Thank_you_Look.jpg' },
  { animal: 'Bruno', author: 'Alulo', licence: CC0, file: 'Boxer_and_Labrador_Mix.jpg' },
  {
    animal: 'Max',
    author: 'Marilyn Peddle',
    licence: BY_2,
    file: '01_puppy_portrait_Kim_8_weeks.jpg',
  },
  {
    animal: 'Luna',
    author: 'AdinaVoicu',
    licence: CC0,
    file: 'Tabby_cat_with_blue_eyes-3336579.jpg',
  },
  {
    animal: 'Patches',
    author: 'Obandoeño12345',
    licence: BY_SA_4,
    file: 'Black_and_white_kitten_portraits_in_the_Philippines_01.jpg',
  },
  {
    animal: 'Patches',
    author: 'Obandoeño12345',
    licence: BY_SA_4,
    file: 'Black_and_white_kitten_portraits_in_the_Philippines_02.jpg',
  },
  { animal: 'Snowy', author: 'Anbarasu Thiraviyam', licence: BY_SA_4, file: 'Kitten_10.jpg' },
  { animal: 'Ginger', author: 'Etaped', licence: BY_SA_4, file: 'Cautious_Tabby_Red_Cat.jpg' },
  {
    animal: 'About page photo (dog at Sigiriya)',
    author: 'Abishek Palraj',
    licence: BY_SA_4,
    file: 'Sigiriya_is_not_only_for_humans_to_admire.jpg',
  },
];

/** Credits for the free-licence photos used on the demo adoption ads. */
export function PhotoCreditsPage() {
  return (
    <>
      <section className="page-hero">
        <div className="container">
          <span className="eyebrow">Photo credits</span>
          <h1>Thank you to the photographers</h1>
          <p className="lead">
            The dogs and cats in our demonstration adoption ads are shown with real photos shared
            under free licences on Wikimedia Commons. Each photo was resized and converted to WebP;
            nothing else was changed. The animals’ names and stories are fictional. The photos of
            Sudu, Luna, Kalu, Rani and Pepper and Salt also appear on the home page, and the dog at
            Sigiriya appears on the About page.
          </p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <div className="card credits-table-wrap">
            <table className="credits-table">
              <caption className="sr-only">
                Photo credits for the demonstration adoption ads
              </caption>
              <thead>
                <tr>
                  <th scope="col">Animal</th>
                  <th scope="col">Photographer</th>
                  <th scope="col">Licence</th>
                  <th scope="col">Original photo</th>
                </tr>
              </thead>
              <tbody>
                {credits.map((credit) => (
                  <tr key={credit.file}>
                    <td data-label="Animal">{credit.animal}</td>
                    <td data-label="Photographer">{credit.author}</td>
                    <td data-label="Licence">
                      <a href={credit.licence.url} target="_blank" rel="noopener noreferrer">
                        {credit.licence.name}
                      </a>
                    </td>
                    <td data-label="Original photo">
                      <a href={commons(credit.file)} target="_blank" rel="noopener noreferrer">
                        {credit.file.replace(/_/g, ' ')}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
