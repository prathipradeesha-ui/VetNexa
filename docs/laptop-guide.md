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

| You want to…                                 | Command word |
| -------------------------------------------- | ------------ |
| Start VetNexa                                | `start`      |
| See whether it is running                    | `status`     |
| Read the logs                                | `logs`       |
| Stop it (keeps all data)                     | `stop`       |
| Stop and start again                         | `restart`    |
| Rebuild after changing the code (keeps data) | `rebuild`    |
| Count saved records and photos               | `check-data` |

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

| Service   | What it does                                        |
| --------- | --------------------------------------------------- |
| `web`     | The website, and the door to the API                |
| `api`     | Accounts, pets, consultations, rescue, adoption     |
| `ai`      | Wound and skin checks, and the VetNexa assistant    |
| `db`      | The MySQL database                                  |
| `minio`   | Photo storage                                       |
| `mailpit` | A test mailbox for emails (<http://localhost:8026>) |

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
