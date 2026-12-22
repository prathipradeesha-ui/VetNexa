<p align="center"><img src="brand/logo-stacked.svg" alt="VetNexa" width="220"></p>

# VetNexa

[![CI](https://github.com/prathipradeesha-ui/VetNexa/actions/workflows/ci.yml/badge.svg)](https://github.com/prathipradeesha-ui/VetNexa/actions/workflows/ci.yml)

**Animal welfare and AI-assisted healthcare platform for dogs and cats.**

VetNexa is built mainly for **animal rescuers and animal welfare organisations**, and for **dogs and cats only**. Rescuers take on reports of injured or abandoned animals from the public, list rescued animals for free adoption, choose their new homes and build a rescue profile that adopters can review. Anyone who finds a hurt animal can get emergency help and an early, AI-supported indication of whether a wound needs veterinary attention, without an account. Pet owners, adopters, veterinarians and clinics use the same platform: owners keep their pets' health records organised, find nearby clinics and book consultations with verified vets.

> **AI safety notice:** VetNexa's wound assessment is a decision-support prototype. It does not diagnose and is not a substitute for examination by a qualified veterinarian.

## Main modules

- Rescue reporting with a privacy-safe map, and free adoption: ads with up to five photos,
  rescue profiles with star ratings and reviews (reported reviews are checked by an admin)
- **Emergency mode without an account**: photo first (one tap opens the camera), danger signs,
  then the result with first aid and the nearest clinics on a map of the user's position, with
  its real accuracy shown.
  The check is not stored; a rescue report can carry its result.
- AI wound and skin assessment for dogs and cats: a photo model trained on real dog and cat
  photos that checks for an open wound, an advisory skin-condition model, a symptom questionnaire and red flags, combined by reliability-weighted triage. The
  result shows the possible problem, first aid until the vet, and **follow-up questions chosen
  from what the photo check found**, which run the check again with the extra answers
- Free OpenStreetMap map (no key needed) with the user's live position, accuracy circle and
  clinic pins; Google Maps is used automatically when a key is set
- **Exact spot on a map** in the clinic finder and rescue reports: a centre pin the person
  moves into place, with the device's real accuracy shown; it can only be confirmed once the
  map is zoomed in to street level
- Clinic discovery with Google Maps: real Sri Lankan clinics, "near me" sorting plus a map of
  every vet clinic around the user, directions and call buttons, reviews
- Veterinary portal and consultations, with **email notifications** for requests,
  confirmations, cancellations and the vet's notes, and **care reminder emails** before
  vaccinations or other care are due (each person can turn emails off); optional **WhatsApp
  messages** to pet owners when a vet confirms, moves or cancels a consultation, and a reminder
  the day before, with delivery status (see `docs/whatsapp-notifications.md`)
- **Request an appointment from any listed clinic** by WhatsApp, SMS or a call, with the message
  written for you
- **Usability survey** (System Usability Scale) at `/feedback`, with results for administrators;
  see [usability testing](docs/usability-testing.md)
- Pet owner accounts and pet profiles
- Health records (vaccinations, treatments, medical history)
- AI pet-care assistant, on its own page and as a floating chat in the corner of every page
- Admin dashboard, including temporary passwords for users who forgot theirs
- My account: change details, sign-in email and password (other devices are signed out);
  vets add their specialisation, experience and a short introduction
- **Installable app**: add VetNexa to a phone's home screen; emergency help keeps working
  without a connection

## Technology

| Area      | Technology                             |
| --------- | -------------------------------------- |
| Front end | React, TypeScript, Vite                |
| Back end  | Node.js, Express, TypeScript           |
| Database  | MySQL with Prisma ORM                  |
| AI        | Python, PyTorch, OpenCV                |
| Testing   | Vitest, Supertest, pytest              |
| Quality   | ESLint, Prettier                       |
| DevOps    | Docker, Docker Compose, GitHub Actions |

## Running with Docker (whole platform)

Requirements: Docker Desktop.

**One command (any computer, any folder).** When the trained models are already in
`services/ai/models` (as in the complete project copy), run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\first-run.ps1    # Windows
```

```bash
bash scripts/first-run.sh                                       # Linux or macOS
```

The first run creates `.env` with new random passwords, builds and starts every service, loads
the demo data and writes the demo sign-ins to `DEMO-LOGINS.txt` (about 20–40 minutes, most of it downloading). Later runs
just start VetNexa again; the data is kept.

**Step by step:**

```bash
cp .env.example .env                                  # then set JWT_SECRET and the passwords
scripts/get-models.sh                                 # the trained AI models (about 125 MB)
docker compose up -d --build                          # build and start all the services
docker compose run --rm migrate npm run db:seed       # optional: demo data (development only)
```

On Windows PowerShell, use `.\scripts\get-models.ps1` instead of `scripts/get-models.sh`.

Open http://localhost:8080 (change `WEB_PORT` in `.env` if the port is taken). The API and AI
service are not published on the host; Nginx in the `web` container forwards `/api` and
`/uploads` to the API.

### AI models

The trained models are too large for git, so they are published as `vetnexa-models.tar.gz`
on the repository's GitHub release page. `scripts/get-models.sh` (or `get-models.ps1`)
downloads that archive, checks every file against its SHA-256 checksum and places the files in
`services/ai/models/`, which is mounted read-only into the AI container. Without them the site
still works, and the photo check says it is not available. To publish a new set,
`scripts/package-models.sh` builds the archive and its checksums from the models in use.

If the photo check says it is not available after the computer restarts, Docker may have
started the AI container before the project folder was ready. Restart it with
`docker compose restart ai`.

| Container | Image                        | Role                                                 |
| --------- | ---------------------------- | ---------------------------------------------------- |
| `web`     | Nginx 1.28 + Vite build      | Website, security headers, proxy to the API          |
| `api`     | Node.js 24 (bundled Express) | REST API, runs as a non-root user, uploads in volume |
| `migrate` | API build stage              | Applies Prisma migrations once, then exits           |
| `ai`      | Python 3.11 + CPU PyTorch    | Wound assessment and pet-care assistant (internal)   |
| `db`      | MySQL 8.4                    | Database, data in the `db-data` volume               |
| `minio`   | MinIO (built from source)    | Object storage for uploaded photos (private bucket)  |

## Photo storage (MinIO)

In Docker, uploaded photos are stored in **MinIO**, an S3-compatible object store, as proposed
in the project. The API creates a private bucket on start-up and streams photos to the browser,
so the bucket is never exposed and photo links (`/uploads/…`) look the same as before. For local
development the API keeps using the `apps/api/uploads` folder (`STORAGE_DRIVER=local`).

- MinIO stopped publishing community container images, so `infra/minio/Dockerfile` builds a
  pinned release (`RELEASE.2025-10-15T17-29-55Z`) from MinIO's official source code. The first
  build takes a few minutes.
- Move photos saved before MinIO into the bucket (safe to repeat, `--dry-run` to preview):
  `docker compose exec api node dist/migrate-uploads.js`.
- The MinIO console is available on <http://localhost:9001> (loopback only) with
  `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` from `.env`.

## Google Maps

Maps work without any setup using Google's keyless embed, which shows one place at a time,
with "Directions" links that open Google Maps. For the full interactive map (all clinics or
reports as pins, info windows and your location), create a browser API key:

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable
   **Maps JavaScript API** (billing must be enabled; Google gives a free monthly allowance).
2. Under **APIs & Services → Credentials**, create an **API key** and restrict it to
   **HTTP referrers** (for example `http://localhost:5173/*` and your domain) and to the Maps
   JavaScript API.
3. Put it in `apps/web/.env.local` as `VITE_GOOGLE_MAPS_API_KEY=…` for development, or in the
   root `.env` as `GOOGLE_MAPS_API_KEY=…` for Docker, and rebuild the web app.

The clinic and emergency pages ask for the user's location as they open and keep it live
(`watchPosition`): the nearest clinic and the list re-sort as the user moves (GPS wobble under
25 m and rough readings soon after a good GPS fix are ignored), and watching stops when the user
turns it off or leaves the page. The location is never sent to the VetNexa server, except as part
of a rescue report.

Without an API key, the map is Google's free keyless embed searching for vet clinics around the
user, with the user drawn as a blue dot in the right place (the embed cannot add pins of its
own); tapping it opens Google Maps. With a key, it is a full interactive Google map with the
user, the search radius and VetNexa's clinics. When the device cannot give a location (location
blocked, or a computer that cannot find itself), the user's town is estimated from their internet
connection (ipwho.is, then ipapi.co), and people can also type a place (OpenStreetMap's free
Nominatim search). These services see only the visitor's internet address or the words typed.

## Installing the app on a phone

VetNexa is a progressive web app, so it can be installed without an app store:

- **Android (Chrome or Edge):** tap **Install app** on the card at the bottom of the page, or
  open the browser menu and choose **Install app**.
- **iPhone and iPad (Safari):** tap **Share**, then **Add to Home Screen**.
- **Windows and macOS (Chrome or Edge):** use the install icon in the address bar.

Pressing and holding the app icon gives shortcuts to Emergency help, Find a clinic and a new
wound check. Installing needs HTTPS (or `localhost`), and the service worker is only used in
production builds, so `npm run dev` always loads fresh files.

### Emergency help with or without internet

Once VetNexa has been opened, the emergency page works online and offline:

| Feature                       | Online                          | Offline                                                                 |
| ----------------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| Emergency clinics             | Live list, map, near-me sorting | List saved on the phone (with its date); call and near-me still work    |
| Wound check                   | Photo and symptom check         | Danger-sign check on the phone: any sign means "go to a vet now"        |
| First-aid guides              | Yes                             | Yes (built from the assistant's emergency articles)                     |
| Report an animal in need      | Sent straight away              | Kept on the phone and sent automatically when the connection comes back |
| Other pages (records, adopt…) | Yes                             | Offline page with wound first aid and a link to emergency help          |

The photo check stays online only: the model runs on the server and is not used without it.
Nothing private is saved for offline use. Health records, wound photos and account details
always come from the server; the only things kept on the phone are the public clinic list and,
until it is sent, a rescue report the person wrote themselves.

### Opening VetNexa on a phone on the same Wi-Fi

`scripts/vetnexa.ps1 phone` opens a secure address (`https://<laptop address>:8443`) for phones on
the same Wi-Fi, through an optional Caddy service with a certificate made on the laptop. Nothing
goes through the internet. The phone must trust that certificate once; the
[laptop guide](docs/laptop-guide.md) (section 12) gives the steps for Android and iPhone and how
to remove it afterwards. Plain `http://<laptop address>:8088` is not enough on a phone: browsers
drop the secure sign-in cookie and block the location on pages that are not secure.

### Sharing a demo link (free, from this computer)

For a viva or a supervisor meeting, the Docker stack can be shared through a free Cloudflare
quick tunnel. It gives a public HTTPS address, so phones can install the app. The link works
only while this computer is on and running VetNexa, and it changes every time the tunnel starts.

```powershell
docker compose up -d
& "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:8088
```

The `https://….trycloudflare.com` address printed by the second command is the link to share;
press Ctrl+C to stop sharing. [`scripts/share-link.ps1`](scripts/share-link.ps1) does all of this
in one step: it starts Docker and VetNexa if needed, opens the link, copies it and opens it in the
browser (`powershell -ExecutionPolicy Bypass -File scripts\share-link.ps1`, or a desktop
shortcut to it). Closing its window stops sharing. Before sharing, give the demo accounts a private password: the
seed password above is public on GitHub. Nginx reads the visitor's real address from
Cloudflare, so each visitor gets their own rate limits.

## Development setup

Requirements: Node.js 24 (20 or newer), Docker Desktop, and Python 3.11 for the AI service.
The [setup guide](docs/setup-guide.md) covers every step, all settings and common problems.

```bash
npm install                                  # install all workspaces
docker compose up -d db                      # start MySQL on port 3307
cp apps/api/.env.example apps/api/.env       # local configuration
npm run db:migrate -w @vetnexa/api           # create the tables
npm run db:seed -w @vetnexa/api              # load demo data
npm run dev -w @vetnexa/api                  # terminal 1: API on http://localhost:4100
npm run dev -w @vetnexa/web                  # terminal 2: website on http://localhost:5173
```

Open http://localhost:5173 for the website. The API health check is at http://localhost:4100/api/health.

### Local ports

| Service        | Port |
| -------------- | ---- |
| Website (Vite) | 5173 |
| API            | 4100 |
| MySQL (Docker) | 3307 |

API tests use a separate `vetnexa_test` database, which is created and migrated automatically when you run `npm test`.

Useful commands: `npm run lint`, `npm run typecheck`, `npm test`, `npm run db:studio -w @vetnexa/api` (browse the database).

### Demo accounts

No password is stored in the repository. Before seeding, put a password of your own in
`SEED_DEMO_PASSWORD` (in `.env`, at least 12 characters with upper and lower case letters and a
number); every demo account gets it. The seed refuses to run without it or with
`NODE_ENV=production`, and never prints it. Development use only.

If you can no longer sign in to a demo account (for example after giving it a private password
before sharing, see "Sharing a demo link"), give it a temporary password from the server:

```powershell
docker compose exec api node dist/set-password.js admin@vetnexa.lk
```

It prints a random temporary password once. Sign in with it and VetNexa asks you to choose your
own before anything else works. Every other session for that account is signed out, and the
reset is logged. Passwords are never typed on the command line, because they would stay in the
shell history. Add `--note "<reason>"` to record why, or `--help` for details. (Without Docker:
`npm run set-password -w @vetnexa/api -- admin@vetnexa.lk`.)

For other people's forgotten passwords, an administrator uses **Administration → Users →
Temporary password**, after checking who is asking (see the
[user guide](docs/user-guide.md#10-administrators)).

| Role          | Email                          |
| ------------- | ------------------------------ |
| Administrator | admin@vetnexa.lk               |
| Pet owner     | nimali.perera@example.com      |
| Veterinarian  | dr.ruwan@example.com           |
| Veterinarian  | dr.anjali@example.com          |
| Veterinarian  | dr.shalini@example.com         |
| Rescuer       | rescue@helpingpaws.example.com |
| Rescuer       | hillcountry.rescue@example.com |
| Rescuer       | new.rescuer@example.com        |

Every seeded veterinarian and rescuer is already verified or approved, so none is waiting for
approval. To show the approval step, register a new veterinarian or rescuer, then approve them as
the administrator.

## Continuous integration

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push to
`main` and every pull request:

| Job                         | Checks                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| Web, API and shared package | Prettier, ESLint, type-check, all Vitest suites (API tests against MySQL 8.4), production builds |
| AI service                  | ruff lint and format, pytest (CPU-only PyTorch)                                                  |
| Docker images               | Compose file validation, API, web, MinIO and AI image builds with layer caching                  |

Dependabot ([`.github/dependabot.yml`](.github/dependabot.yml)) proposes weekly updates for npm,
pip, GitHub Actions and Docker base images; each update must pass CI before it is merged.

## Project status

All 26 planned stages are complete (see the [project plan](docs/project-plan.md) and the
[development history](docs/development-history.md)). The poster's multimodal triage, safety
rules and evaluation method are built and tested; U-Net wound localisation (with Dice and IoU),
veterinary review and usability testing were not carried out, for the reasons in
[poster alignment](docs/poster-alignment.md). Owners can also plan follow-up
check-ins after a wound check, on the web and in the installed mobile app. The photo model in
use is trained on real dog and cat photos (168 with an open wound, 533 without). In grouped
5-fold cross-validation it found 81 % of open wounds (95 % interval 74–86 %) and correctly
cleared 88 % of the other photos. Most wound photos are community photos checked by the
project, not by a veterinarian, so it is shown as a research prototype (details in the
[dataset audit](docs/dataset-audit-and-skin-models.md), sections 5f–5g). The triage evaluation
in the [AI evaluation report](docs/ai-evaluation-report.md) was run with the earlier
drawing-based model and simulated answers, and has not yet been repeated with this model. The
advisory skin check is trained on 767 of the 841 collected real dog and cat photos (macro-F1
0.62 on held-out photos). Still to do before real use:

- have a veterinarian confirm the wound photo labels, and test the model on new clinic photos
  (PetWound and a partner clinic have been asked), after ethics approval;
- repeat the triage evaluation with the live photo model;
- veterinary review of the symptom rules, the knowledge base and the triage thresholds;
- usability testing with rescuers, owners and vets;
- the deployment steps in the [security review](docs/security-accessibility-review.md)
  (HTTPS, secrets, ending sessions on sign-out).

## Documentation

**Guides**

- [User guide](docs/user-guide.md) – how to use VetNexa, with screenshots
- [Setup guide](docs/setup-guide.md) – install, run, test and deploy
- [Running VetNexa on this laptop](docs/laptop-guide.md) – start, stop, restart and check it day to day
- [AI evaluation report](docs/ai-evaluation-report.md) – final results of the wound assessment

**Reference**

- [Architecture](docs/architecture.md)
- [API reference](docs/api.md)
- [Project plan](docs/project-plan.md)
- [Development history (commits for each stage)](docs/development-history.md)
- [Brand guidelines](docs/brand-guidelines.md)
- [AI wound assessment – model card](docs/ai-model.md)
- [Real-photo dataset, audit and skin models](docs/dataset-audit-and-skin-models.md)
- [Usability testing](docs/usability-testing.md)
- [AI service setup](services/ai/README.md)
- [Pet-care assistant](docs/assistant.md)
- [Triage evaluation](docs/evaluation.md)
- [Alignment with the project poster](docs/poster-alignment.md)
- [Security and accessibility review](docs/security-accessibility-review.md)

## Project owner

**Pradeesha Baskaran** – developer
Contact: 0785503592
