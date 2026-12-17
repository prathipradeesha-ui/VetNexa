# Running VetNexa on this laptop

This guide is for running VetNexa day to day on the laptop it is installed on, without any
development tools open. Everything runs in Docker; you only need **Docker Desktop** and
**PowerShell**. For a first installation on a new computer, use the [setup guide](setup-guide.md).

## 1. Which copy of VetNexa is the real one

There is one active copy of VetNexa. It lives inside WSL (the Linux system that Docker uses):

```text
\\wsl.localhost\Ubuntu\home\student\projects\VetNexa
```

(In a WSL terminal the same folder is `~/projects/VetNexa`.)

- **Always start, stop and rebuild VetNexa from this folder.** The helper script below does this
  for you, and refuses to run from anywhere else.
- `C:\Users\LOQ\Projects\VetNexa` is an **older copy** kept only as a backup. Do not run Docker
  commands there: it uses the same Docker project name, so `docker compose up --build` from that
  folder would replace the running VetNexa with old code.
- `PawCare-AI` and the `pawcare` folders are **different projects**. They do not share
  VetNexa's data, but while they run they use memory. Stop them from Docker Desktop when you
  do not need them.

## 2. The helper script

Every command in this guide uses one script, `scripts/vetnexa.ps1`. Open **PowerShell** (Start
menu → type "PowerShell") and paste a command. Each one is a single line.

| You want to…                                  | Command word |
| --------------------------------------------- | ------------ |
| Start VetNexa                                 | `start`      |
| See whether it is running                     | `status`     |
| Read the logs                                 | `logs`       |
| Stop it (keeps all data)                      | `stop`       |
| Stop and start again                          | `restart`    |
| Rebuild after changing the code (keeps data)  | `rebuild`    |
| Count saved records and photos                | `check-data` |
| Open a secure address for phones (section 12) | `phone`      |
| Close the phone address                       | `phone-off`  |

No command in the script deletes data. It never removes Docker volumes, where the database and
photos are kept.

## 3. Check that Docker Desktop and WSL are ready

Docker Desktop does **not** start by itself when the laptop starts. The `start` command opens it
for you if it is closed, or you can open **Docker Desktop** from the Start menu and wait until it
says it is running.

To check WSL (the line `Ubuntu` should say `Running` or `Stopped`, version `2`):

```powershell
wsl -l -v
```

To check Docker (it prints Docker's details; an error means Docker Desktop is not running yet):

```powershell
wsl -d Ubuntu -e docker info --format "Docker {{.ServerVersion}} is running"
```

## 4. Start VetNexa

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 start
```

It starts Docker Desktop if needed, then every service in the right order: the database and
photo storage first, then the database update step, the API, and finally the website. It waits
until VetNexa answers and prints the address. Open it in a browser:

**<http://localhost:8088>**

The first start after the laptop boots can take one or two minutes, mostly for the AI service to
load its models.

## 5. Check that every service is healthy

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 status
```

Each service should say `(healthy)`, and the last line should say VetNexa is running.

| Service       | What it does                                                         |
| ------------- | -------------------------------------------------------------------- |
| `web`         | The website, and the door to the API                                 |
| `api`         | Accounts, pets, consultations, rescue, adoption                      |
| `ai`          | Wound and skin checks, and the VetNexa assistant                     |
| `db`          | The MySQL database                                                   |
| `minio`       | Photo storage                                                        |
| `phone-https` | The secure address for phones; only while `phone` is on (section 12) |
| `mailpit`     | A test mailbox for emails (<http://localhost:8026>)                  |

`migrate` is not listed while VetNexa runs: it updates the database at start-up, then stops.

## 6. Read the logs

All services (the last 100 lines of each):

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 logs
```

One service, for example the API (or `web`, `ai`, `db`, `minio`):

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 logs api
```

## 7. Stop VetNexa safely

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 stop
```

This stops every service. The database, photos, accounts and settings are all kept, and come
back exactly as they were at the next `start`. You can then close Docker Desktop or shut the
laptop down.

If you shut the laptop down without stopping VetNexa, nothing is lost either: the services start
again the next time Docker Desktop starts.

## 8. Restart VetNexa

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 restart
```

Use this if a page stops responding or after changing `.env`.

## 9. Rebuild after a code change

When the code in the WSL folder has changed (for example after `git pull`), rebuild so the
running services use it. Data is kept.

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 rebuild
```

To rebuild only one service, add its name, for example after a website-only change:

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 rebuild web
```

A full rebuild can take several minutes. A change to the database structure is applied
automatically by the `migrate` step when the API starts.

## 10. Check that data survives a restart

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 check-data
```

It counts users, pets, adoption listings, rescue reports, wound checks, consultations and stored
photos. Run it, then `restart`, then run it again: the numbers should be the same. The database
and photos are kept in Docker volumes (`vetnexa_db-data`, `vetnexa_minio-data` and
`vetnexa_uploads`), which stopping, restarting and rebuilding never remove.

## 11. If something goes wrong

| Problem                                        | What to do                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| "This is not the active copy of VetNexa"       | You ran the script from the old copy. Use the commands in this guide, which point to the WSL folder.       |
| "Docker Desktop did not start"                 | Open Docker Desktop from the Start menu, wait until it is running, and run `start` again.                  |
| `port is already allocated`                    | Another program uses port 8088, often another project in Docker. Stop it in Docker Desktop, then `start`.  |
| A service is not `(healthy)` after two minutes | Run `logs` with that service's name and read the last lines; then try `restart`.                           |
| The website shows an old version               | Reload the page once; the app updates itself on the next visit.                                            |
| The wound check says it is unavailable         | Run `logs ai`. The trained model files must be in `services/ai/models` (see the setup guide, section 2.3). |

**Never run `docker compose down -v`** or delete the `vetnexa_…` volumes in Docker Desktop: that
permanently deletes the database and every photo.

## 12. Open VetNexa on a phone

A phone on the **same Wi-Fi** as the laptop can use VetNexa through a secure (https) address.
Plain `http://<laptop address>:8088` opens on a phone but is not enough: browsers only keep the
sign-in cookie, share the location and install the app on secure pages, so signing in would fail.
The secure address is served by a small extra service (`phone-https`) that runs only when you ask
for it. Everything stays on your own network: nothing is sent to the internet.

### 12.1 Open the phone address

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 phone
```

It finds the laptop's current Wi-Fi address and prints two links, for example:

```text
First time only - trust the VetNexa certificate:   http://192.168.1.25:8444
Then open VetNexa:                                 https://192.168.1.25:8443
```

The numbers change from network to network. **Run `phone` again whenever the laptop joins a
different Wi-Fi**, and use the links it prints.

### 12.2 First time only: trust the VetNexa certificate on the phone

The secure address uses a certificate made on this laptop, so the phone must be told once to
trust it. Until then the phone shows a "not private" or "not secure" warning.

**Android** (menu names differ slightly between makers):

1. In Chrome, open the first link (`http://…:8444`). The file `vetnexa-local-certificate.crt`
   downloads.
2. Open **Settings**, search for **CA certificate**, and choose **Install a certificate → CA
   certificate** (often under Security → More security settings → Encryption & credentials).
3. Tap **Install anyway**, then choose the downloaded file.

**iPhone or iPad:**

1. In Safari, open the first link and tap **Allow** to download the profile.
2. Open **Settings → Profile Downloaded → Install**, and enter the phone's passcode.
3. Open **Settings → General → About → Certificate Trust Settings** and switch on
   **Caddy Local Authority**.

Then open the second link (`https://…:8443`). VetNexa loads without a warning, and signing in,
the location and "Add to Home screen" work as on the laptop.

The certificate is kept in the Docker volume `vetnexa_caddy-data`, so the phone only needs to
trust it once, even when the address changes.

**After the demonstration, remove the certificate from the phone**, because the phone trusts
anything this laptop's certificate authority signs:

- Android: Settings → search **User credentials** (or Trusted credentials → User) → remove
  **Caddy Local Authority**.
- iPhone: Settings → General → **VPN & Device Management** → the Caddy profile → **Remove Profile**.

### 12.3 Close the phone address

```powershell
powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 phone-off
```

VetNexa keeps running on the laptop. `stop` also closes the phone address, and `start` does not
reopen it: run `phone` when you need it.

### 12.4 If the phone cannot connect

| Problem                                             | What to do                                                                                                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The page does not load at all                       | Check that the phone is on the same Wi-Fi as the laptop, and run `phone` again to get the current address.                                                  |
| It still does not load on a college or public Wi-Fi | Many shared networks stop devices from reaching each other. Turn on the phone's hotspot, connect the laptop to it, run `phone` again and use the new links. |
| "Your connection is not private"                    | The certificate is not trusted yet (section 12.2), or the iPhone trust switch is still off.                                                                 |
| Windows asks whether to allow Docker on the network | Allow it for this network, otherwise phones cannot reach the laptop.                                                                                        |
| "Too many sign-in attempts"                         | Ten wrong passwords in 15 minutes can pause sign-in for every device, because Docker Desktop may show them all as one visitor. Wait 15 minutes.             |

Links inside VetNexa's test emails (in Mailpit) point to `localhost`, so open them on the laptop.

The free share link (`scripts/share-link.ps1`) is another way to reach VetNexa from any network,
but it depends on Cloudflare's free service, which has no guarantee of working at a given time.
