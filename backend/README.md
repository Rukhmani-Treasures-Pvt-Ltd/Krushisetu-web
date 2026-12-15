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

**On a phone or another computer on the same Wi-Fi:** open the **Network** address that `npm run dev` prints (e.g. `http://192.168.1.21:5173`). The React app calls `/api` and loads `/media` on its own address, and Vite passes them on to Django at `127.0.0.1:8000` (see `frontend/vite.config.js`), so Django itself stays private to this computer. With `DJANGO_DEBUG=True`, Django accepts this computer's network addresses as hosts. The first time, Windows may ask to allow Node.js through the firewall: allow it on **Private** networks only.

## Sign-up and login API (`accounts` app)

Farmers and buyers have no password: they sign up and log in with their mobile number and a one-time code (OTP). Staff sign in to the admin panel with email and password. Every endpoint except these needs `Authorization: Bearer <access token>`.

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /api/auth/otp/send/` | `phone`, `purpose` (`signup` or `login`) | `expiresIn`, `resendIn` (and `demoCode` in debug mode) |
| `POST /api/auth/otp/verify/` | `phone`, `purpose`, `code` | sign-up: `verificationToken`; login: `access`, `refresh`, `user` |
| `POST /api/auth/signup/` | `verificationToken`, `role` (`farmer`/`buyer`), `name`, `state`, `district`, optional `location`, `taluka`, `village`, `language` | `access`, `refresh`, `user` |
| `GET` / `PATCH /api/auth/me/` | `name`, `location`, `state`, `district`, `taluka`, `village`, `language` | the user (also `photo` and, for buyers, `contactCredits`) |
| `PUT` / `DELETE /api/auth/me/photo/` | multipart `photo` | sets or removes the profile photo (resized to 400 px) |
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
| `GET /api/listings/` | anyone | active listings. `?q=` (every word must match; local names such as kanda/प्याज/कांदा find onion, Hindi/Marathi category names work, and when nothing matches a typo is fixed: the response then has `search.correctedTo`; if still nothing matches, Algorithm 8 (`listings/nothing_found.py`) shows listings matching any of the words, else the same category nearest first, and `search` gets `noExactMatch: true`, `fallback` (`any`\|`related`\|null), `relatedTo` (categories) and `requirement` (`{category, variety}` for a pre-filled "Post a requirement"); a search no active listing matches at all is counted in `SearchGap` for buyers and visitors, once per viewer per 10 minutes), `?category=` (Explore group such as `grains`, or a sell category), `?delivery=1`, `?sort=newest\|price-low\|price-high\|best` (best = score out of 100 from match, nearness to the signed-in viewer, freshness, quality and popularity, plus the Smart Boost bonus for boosted listings, placed at most 3 per 12 results, 1 per farmer per 12 and never two in a row; a listing the bonus placed has `sponsored: true`. Newest and price sorts ignore boosts), `?page=`, `?pageSize=` (max 100) |
| `GET /api/listings/<id>/` | anyone | an active listing; the owner also sees their hidden, rejected or sold ones |
| `POST /api/listings/<id>/view/` | anyone | counts a view (not the owner, not the same person again within 6 hours). Send `{from: "sponsored"}` when it was opened from a sponsored card: it then also counts as a click on the boost |
| `GET /api/listings/mine/` | farmer | own listings, every status except deleted |
| `POST /api/listings/` | farmer | multipart: the sell form fields + `newPhotos` (1–5 files) |
| `PATCH /api/listings/<id>/` | owner | multipart: any fields; photos with `newPhotos` + `photoOrder` (JSON list of existing photo ids and `"new"`) |
| `DELETE /api/listings/<id>/` | owner | soft delete: hidden everywhere, kept for history |
| `GET /api/listings/price-hint/` | farmer | `?category=&variety=&unit=` -> `{count, low, high, average}` per unit |
| `POST /api/listings/<id>/boost/` | owner | `{plan: quick\|day\|weekend}`. Test mode: no payment yet. A running boost is extended from its end time. `400 boost_too_long` when it would end more than 7 days ahead (`BOOST_MAX_DAYS_AHEAD`), `400 boost_same_crop` when the farmer already has a running boost on the same crop. Each continuous boost is one `BoostRun`: extending keeps it, a boost after the last one ended starts a new one. The owner sees its report in `boost` (`shown`, `opened`, `clickRate`, `averagePlace`, `views`, `unlocks`, `tips`) and, after it ends, in `lastBoost` |
| `GET /api/listings/<id>/boost-preview/` | owner | where the listing would be placed for a buyer in its own district searching its crop: `placeWithout`, `placeWith`, `total`, `bonus`, `maxBonus`, `factors {relevance, price, quality}`, `market {average, count, unit, percentAbove}`, `tips`. `400 listing_not_active`, `400 no_preview` |
| `GET /api/listings/suggest/?q=` | anyone | search suggestions while typing (Algorithm 7, `listings/suggest.py`): `{suggestions: [{kind, key, text, count, query, category?}]}`, up to 6. Crops in any spelling or language, Explore categories, places and variety words, most listings first; a signed-in buyer's crops first. From an in-memory trie rebuilt every 10 minutes per worker. 1200 requests/hour per IP |
| `GET /api/listings/sponsored/` | anyone | Sponsored rows: running boosts with a bonus above 0, one per farmer, ordered by score + bonus for this viewer and turned by one place every hour. `?category=`, `?limit=` (1–24, default 8). Returns `{results, rotatesAt}` |
| `GET /api/listings/<id>/boost-report/` | owner | `{current, history, tips}`: the running boost and up to 10 past ones, each with `startedAt`, `endsAt`, `plan`, `hoursPaid`, `shown`, `opened`, `clickRate`, `averagePlace`, `views`, `unlocks`, `running`. Tip `low_clicks` after 100+ impressions with under 1% opened |
| `GET /api/listings/<id>/buyers/` | owner | buyers who got the number from this listing: name, district, state, photo, `contactedAt`. Never their phone number |

- The farmer's phone number is never in a listing response.
- Photos must be JPEG, PNG or WebP, under 5 MB. The server re-saves each one as a JPEG of at most 1280 px, which also strips GPS data from the camera.
- In development, Django serves the photos from `backend/media/` (gitignored). Production needs cloud storage or the web server to serve them.
- New listings go live straight away. Staff can hide or reject them in Django admin (**Crop listings**). When a farmer edits a rejected listing, it goes live again.
- Errors: `photo_count`, `photo_invalid`, `photo_too_large`, `listing_not_active`.
- **Boost impressions** (Algorithm 4, `listings/impressions.py`): a boosted listing counts as shown when the server sends it with its bonus on a Best match page or in a Sponsored row, once per viewer per 30 minutes, never for its owner. The counts wait in Redis; reports add them live. **Production:** move them into the database every 5 minutes with cron: `*/5 * * * * python manage.py flush_boost_counts`. Details: `docs/Smart-Boost-Algorithm.md`, section 20.

Run the tests with `python manage.py test listings`.

## Buyer API (`buyers` app)

| Endpoint | Who | What |
|---|---|---|
| `GET /api/buyer/packs/` | anyone | contact packs and prices (`CONTACT_PACKS` in settings), plus `testMode` |
| `POST /api/buyer/packs/<id>/buy/` | buyer | adds the pack's credits. Only while `PAYMENTS_TEST_MODE` is on |
| `POST /api/listings/<id>/unlock/` | buyer | the farmer's number. Costs 1 credit; for the next 15 days (`CONTACT_VISIBLE_DAYS`) all that farmer's listings are free. After that the number is hidden and unlocking again costs another credit. `402 no_credits` when the balance is 0 |
| `GET /api/buyer/contacts/` | buyer | numbers unlocked in the last 15 days (each has `expiresAt`), kept even if the listing or farmer is removed |
| `GET /api/buyer/saved/` | signed in | `{ids, listings}`: saved ids, newest first, and the saved listings that are still active |
| `PUT` / `DELETE /api/buyer/saved/<listingId>/` | signed in | save / unsave |
| `GET /api/buyer/interests/` | buyer | what was learned: `{personalise, items: [{key, score}], categories: [{key, score}]}`, the top 6 crops and top 4 categories, strongest first |
| `PATCH /api/buyer/interests/` | buyer | `{personalise: true\|false}`: turn learning on or off. Off also deletes what was learned. `400 invalid` if not a boolean |
| `DELETE /api/buyer/interests/` | buyer | forget what was learned (learning stays on) |
| `GET /api/buyer/recommendations/?limit=8` | buyer | "Recommended for you": `{results, basedOn: {items, categories}}`. Listings of the buyer's crops and categories, ranked 0.6 × interest + 0.4 × best-match score, at most 2 per farmer and 3 per crop, topped up with the best listings near the buyer. Each result has `because` (`item:onion`, `cat:vegetables` or `popular`). Never includes unlocked listings or a Smart Boost bonus |

- **Credit balance:** stored as `User.contact_credits` and changed only through `buyers/credits.py`. Each change locks the buyer's row and writes a **Credit history** entry.
- **Admin:** a Super Admin changes credits on the buyer's page in the admin panel (**Adjust Credits**), or in Django admin under **Buyers → Credit history → Add**, with a reason.
- **Phone numbers:** a farmer's number is only ever sent to a buyer who unlocked it, and only for 15 days after the unlock. Expired unlocks are kept for the admin panel's connection history. The farmer's own listings include `contacts`, the number of buyers who got the number from that listing.
- **Buyer interests** (Algorithm 5, `buyers/interests.py`): for signed-in buyers with `User.personalise` on (the default), searches (page 1, the same search once per 10 minutes), opened listings, saves, unlocks and requirements add 1 / 2 / 4 / 6 / 8 points to that crop, and half to its category. Points halve every 14 days, worked out when read, so there is no job to schedule. At most 50 keys are kept per buyer. Recording never fails a request. Buyers see and control it in Profile → Settings. Details: `docs/Buyer-Interest-Algorithm.md`. The home page's "Recommended for you" row (Algorithm 6, `buyers/recommend.py`) is built on it: `docs/Recommendation-Algorithm.md`.
- **Production:** set `PAYMENTS_TEST_MODE=False`. Pack purchases and boosts are then refused until module 4 (payments) is connected.

Run the tests with `python manage.py test buyers`.

## Buyer requirements API (`requirements` app)

Buyers post what they need; farmers send offers. Farmers never see the buyer's number.

| Endpoint | Who | What |
|---|---|---|
| `POST /api/requirements/` | buyer | `{category, variety, quantity, unit, price?, neededBy, state, district, note?}`. Live at once. `409 too_many_open` past `MAX_OPEN_REQUIREMENTS` (10) open ones; 30 a day (`requirement_post` throttle) |
| `GET /api/requirements/?category=&state=&district=&q=` | farmer | open requirements (needed-by date not passed): the farmer's own crops first, then their district, then newest |
| `GET /api/requirements/mine/` | buyer | the buyer's requirements with offer counts |
| `GET /api/requirements/offers/` | farmer | requirements the farmer sent an offer to |
| `GET /api/requirements/<id>/` | buyer (owner) / farmer | the owner also gets every active offer; a farmer gets `myOffer`. Hidden ones are 404 for farmers |
| `PATCH /api/requirements/<id>/` | buyer (owner) | change fields, or `{status: open\|closed}`. `409 hidden` when staff hid it, `409 date_passed` to reopen with an old date |
| `PUT` / `DELETE /api/requirements/<id>/offer/` | farmer | send or change `{price, quantity, listingId?, message?}` (one per farmer) / withdraw |
| `POST /api/requirements/<id>/offers/<offerId>/unlock/` | buyer (owner) | the offering farmer's number, same rules as a listing unlock: 1 credit, free while already visible (15 days), `402 no_credits` |

- **Expiry:** a requirement leaves the farmers' list the day after its needed-by date (shown as `expired`). The buyer can change the date to put it live again.
- **Staff** can hide a requirement with a reason; the buyer sees the reason and cannot reopen it.

Run the tests with `python manage.py test requirements`.

## Places API (`places` app)

The district → taluka → village drop-downs (sign-up, profile, buyer requirements) read India's places
from the government's Local Government Directory (LGD, https://lgdirectory.gov.in). Load them once,
and again whenever you want the latest list:

```
python manage.py load_places          # downloads ~8 MB, replaces every place (about a minute)
```

It uses the daily LGD copies at https://ramseraph.github.io/opendata/lgd/ and needs `pyarrow`
(in requirements.txt). `--dir FOLDER` loads already-downloaded `.parquet` files instead.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/places/districts/?state=` | anyone | districts of a state |
| `GET /api/places/talukas/?state=&district=` | anyone | talukas (sub-districts) of a district |
| `GET /api/places/villages/?state=&district=&taluka=` | anyone | villages of a taluka, with `local` (the name in the state's language, e.g. Marathi) |

Each returns `{results: [{name, local}]}`, cached by browsers for a day. Accounts still store names as
text, so a place that is not in the list (or a state with no data loaded) can be typed in.

Run the tests with `python manage.py test places`.

## Admin panel API (`adminpanel` app)

Used by the React admin panel (`/admin`). Every endpoint needs a **staff** account (signed in with `POST /api/auth/admin/login/`); the ones marked *Super Admin* also need `is_superuser`. Unlike the public API these responses include phone numbers.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/admin/stats/` | staff | dashboard totals, today, the last 30 days per day, top crops and districts |
| `GET /api/admin/search/?q=` | staff | up to 6 farmers/buyers and 6 listings (header search) |
| `GET /api/admin/users/?role=&status=&q=` | staff | farmers and buyers with listing, unlock and credit counts |
| `GET /api/admin/users/<id>/` | staff | one user with their listings, unlocks, credit history, requirements or offers, and staff activity |
| `POST` / `DELETE /api/admin/users/<id>/block/` | Super Admin | block `{reason}` (signs them out everywhere; OTP login refused) / unblock |
| `POST /api/admin/users/<id>/credits/` | Super Admin | `{change, note}`: add or remove a buyer's contact credits |
| `GET /api/admin/listings/?status=&owner=&q=` | staff | every listing, including ones farmers deleted |
| `GET /api/admin/listings/<id>/` | staff | one listing with the buyers who unlocked from it and staff activity |
| `POST /api/admin/listings/status/` | staff | `{ids, status, reason}`: make live, hide, mark sold, reject (reason required) or delete. Deleted listings are skipped |
| `GET /api/admin/requirements/?status=open\|expired\|closed\|hidden&buyer=&q=` | staff | every buyer requirement with offer and unlock counts |
| `GET /api/admin/requirements/<id>/` | staff | one requirement with every offer (withdrawn too), numbers unlocked from it and staff activity |
| `POST /api/admin/requirements/status/` | staff | `{ids, status: open\|closed\|hidden, reason}`: reopen, close or hide (reason required) |
| `GET /api/admin/unlocks/`, `GET /api/admin/credits/` | staff | connections and credit history |
| `GET /api/admin/plans/` | staff | contact packs and boost plans from settings, with how many were bought |
| `GET /api/admin/staff/` | staff | staff accounts |
| `POST /api/admin/staff/`, `PATCH /api/admin/staff/<id>/` | Super Admin | add `{name, email, phone, password, isSuperuser}` / change name, role, password or active. Not your own account |
| `GET /api/admin/activity/` | staff | recent staff actions |
| `GET /api/admin/search-gaps/` | staff | "Searched, Not Listed" (Algorithm 8): searches no active listing matched, last searched first: `{text, items, searches, nowListed, firstSearchedAt, lastSearchedAt}`. `nowListed` = active listings of its crops now (null when no crop was recognised) |

- **Activity log:** every block, credit change, listing or requirement status change and staff change is saved with who did it (`adminpanel.Activity`, read-only in Django admin).
- **Lists** are paged: `?page=` and `?pageSize=` (up to 500).
- **Listings go live at once.** Staff hide or reject them afterwards; a farmer who edits a rejected listing puts it live again.

Run the tests with `python manage.py test adminpanel`.

## Layout

```
backend/
  config/      project settings, root URLs
  core/        health check, photo checking/resizing (core/photos.py)
  accounts/    users, OTP sign-up / login, tokens (see above)
  listings/    crop listings and their photos (see above)
  buyers/      contact credits, unlocked numbers, saved listings (see above)
  requirements/ buyer requirements and farmers' offers (see above)
  places/      districts, talukas and villages of India (see above)
  adminpanel/  admin panel API and staff activity log (see above)
  media/       uploaded photos (development only, not committed)
  scripts/     setup-wsl-services.sh
  .env         local secrets (not committed)
```
