# Krushisetu backend

Django + Django REST Framework API, with PostgreSQL for data and Redis for caching.

| Part       | Version | Runs on                          |
| ---------- | ------- | -------------------------------- |
| Python     | 3.15    | Windows (`backend/.venv`)        |
| Django     | 6.1     | Windows                          |
| DRF        | 3.18    | Windows                          |
| PostgreSQL | 18      | WSL Ubuntu, `localhost:5432`     |
| Redis      | 8       | WSL Ubuntu, `localhost:6379`     |

WSL forwards `localhost`, so Django on Windows reaches both services as if they were local. Use `DB_HOST=127.0.0.1` in `.env`: WSL does not forward IPv6, so `localhost` first waits 5 seconds on `::1` for every new database connection.

## First-time setup

1. **Python packages** (from `backend/` in PowerShell):

   ```powershell
   py -3.15 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

2. **Settings:** copy `.env.example` to `.env` and replace both `change-me` values with long random strings.

3. **PostgreSQL and Redis:** open an **Ubuntu** terminal and run:

   ```bash
   sudo bash /mnt/c/Users/Pranav/Documents/GitHub/Krushisetu-web/backend/scripts/setup-wsl-services.sh
   ```

   This installs both services, starts them at WSL boot, and creates the database user and database named in `.env`.

4. **Database tables** (back in PowerShell, in `backend/`):

   ```powershell
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py createsuperuser
   ```

   The superuser is a staff account. It asks for a mobile number, name, email and password. Sign in to the Django admin site with the email (or the mobile number) and the password.

## Every day

1. Open an Ubuntu terminal and leave it open. WSL shuts down when nothing is using it, and PostgreSQL and Redis stop with it.
2. Start the API:

   ```powershell
   .\.venv\Scripts\Activate.ps1
   python manage.py runserver
   ```

3. Check http://localhost:8000/api/health/. It should report `"database": "ok"` and `"cache": "ok"`.

The admin site is at http://localhost:8000/admin/. The React app (http://localhost:5173) is allowed to call the API through CORS.

## Sign-up and login API (`accounts` app)

Farmers and buyers have no password: they sign up and log in with their mobile number and a one-time code (OTP). Staff sign in to the admin panel with email and password. Every endpoint except these needs `Authorization: Bearer <access token>`.

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /api/auth/otp/send/` | `phone`, `purpose` (`signup` or `login`) | `expiresIn`, `resendIn` (and `demoCode` in debug mode) |
| `POST /api/auth/otp/verify/` | `phone`, `purpose`, `code` | sign-up: `verificationToken`; login: `access`, `refresh`, `user` |
| `POST /api/auth/signup/` | `verificationToken`, `role` (`farmer`/`buyer`), `name`, `state`, `district`, optional `location`, `taluka`, `village`, `language` | `access`, `refresh`, `user` |
| `GET` / `PATCH /api/auth/me/` | `name`, `location`, `state`, `district`, `taluka`, `village`, `language` | the user |
| `POST /api/auth/token/refresh/` | `refresh` | new `access` and `refresh` (the old refresh token stops working) |
| `POST /api/auth/logout/` | `refresh` | logs out (the refresh token is blacklisted) |
| `POST /api/auth/admin/login/` | `email`, `password` | tokens + staff member (`name`, `email`, `isSuperuser`) |
| `GET /api/auth/admin/me/` | - (staff token) | the signed-in staff member; 403 for farmer/buyer tokens |

Errors the app shows to people come back as `{"code": "...", "detail": "..."}`:

- **Account:** `phone_registered`, `account_not_found`, `account_inactive`.
- **OTP:** `otp_wrong` (with `attemptsLeft`), `otp_expired`, `otp_too_many_attempts`, `otp_cooldown` (with `retryAfter`), `otp_send_limit`.
- **Sign-in:** `verification_expired`, `invalid_credentials`.

Form field errors use DRF's usual `{"field": ["message"]}`.

OTP rules are in `config/settings.py`:
- 6-digit code, valid for 5 minutes.
- 5 tries per code.
- A new code at most every 30 seconds, and 5 codes per number per hour.

Codes are kept in Redis as hashes. SMS is not connected yet: `accounts.sms.ConsoleSmsBackend` prints each message in the `runserver` terminal. To use a real provider, write a backend class with `send(phone, text)` and set `SMS_BACKEND`. Indian SMS needs DLT-registered templates.

Run the tests with `python manage.py test accounts`.

## Crop listings API (`listings` app)

| Endpoint | Who | What |
|---|---|---|
| `GET /api/listings/` | anyone | active listings, boosted first. `?q=`, `?category=` (Explore group such as `grains`, or a sell category), `?delivery=1`, `?sort=newest\|price-low\|price-high`, `?page=`, `?pageSize=` (max 100) |
| `GET /api/listings/<id>/` | anyone | an active listing; the owner also sees their hidden, rejected or sold ones |
| `POST /api/listings/<id>/view/` | anyone | counts a view (not the owner, not the same person again within 6 hours) |
| `GET /api/listings/mine/` | farmer | own listings, every status except deleted |
| `POST /api/listings/` | farmer | multipart: the sell form fields + `newPhotos` (1–5 files) |
| `PATCH /api/listings/<id>/` | owner | multipart: any fields; photos with `newPhotos` + `photoOrder` (JSON list of existing photo ids and `"new"`) |
| `DELETE /api/listings/<id>/` | owner | soft delete: hidden everywhere, kept for history |
| `GET /api/listings/price-hint/` | farmer | `?category=&variety=&unit=` -> `{count, low, high, average}` per unit |
| `POST /api/listings/<id>/boost/` | owner | `{plan: quick\|day\|weekend}`. Test mode: no payment yet |

- The farmer's phone number is never in a listing response.
- Photos must be JPEG, PNG or WebP, under 5 MB. The server re-saves each one as a JPEG of at most 1280 px, which also strips GPS data from the camera.
- In development, Django serves the photos from `backend/media/` (gitignored). Production needs cloud storage or the web server to serve them.
- New listings go live straight away. Staff can hide or reject them in Django admin (**Crop listings**). When a farmer edits a rejected listing, it goes live again.
- Errors: `photo_count`, `photo_invalid`, `photo_too_large`, `listing_not_active`.

Run the tests with `python manage.py test listings`.

## Layout

```
backend/
  config/      project settings, root URLs
  core/        health check
  accounts/    users, OTP sign-up / login, tokens (see above)
  listings/    crop listings and their photos (see above)
  media/       uploaded photos (development only, not committed)
  scripts/     setup-wsl-services.sh
  .env         local secrets (not committed)
```
