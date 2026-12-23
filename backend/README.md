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

Farmers and buyers have no password: they sign up and log in with their mobile number and a one-time code (OTP), or with Google once their number is verified. Staff sign in to the admin panel with email and password. Every endpoint except these needs `Authorization: Bearer <access token>`.

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /api/auth/otp/send/` | `phone`, `purpose` (`signup`, `login` or `google`) | `expiresIn`, `resendIn` (and `demoCode` in debug mode) |
| `POST /api/auth/otp/verify/` | `phone`, `purpose`, `code` (and `googleToken` for `google`) | sign-up: `verificationToken`; login: `access`, `refresh`, `user`; google: tokens if the number has an account (now linked), else `verificationToken` and `name` |
| `POST /api/auth/signup/` | `verificationToken`, `role` (`farmer`/`buyer`), `name`, `state`, `district`, optional `location`, `taluka`, `village`, `language` | `access`, `refresh`, `user` |
| `GET` / `PATCH /api/auth/me/` | `name`, `location`, `state`, `district`, `taluka`, `village`, `language` | the user (also `photo` and, for buyers, `contactCredits`) |
| `PUT` / `DELETE /api/auth/me/photo/` | multipart `photo` | sets or removes the profile photo (resized to 400 px) |
| `GET /api/auth/config/` | - | `googleClientId` (null when Google sign-in is not set up) |
| `POST /api/auth/google/` | `credential` (the ID token from Google's button) | linked account: `access`, `refresh`, `user`; otherwise `googleToken`, `email`, `name` |
| `POST` / `DELETE /api/auth/me/google/` | `credential` | links or unlinks a Google account for the signed-in farmer or buyer; returns the user (`googleEmail`) |
| `POST /api/auth/token/refresh/` | `refresh` | new `access` and `refresh` (the old refresh token stops working) |
| `POST /api/auth/logout/` | `refresh` | logs out (the refresh token is blacklisted) |
| `POST /api/auth/admin/login/` | `email`, `password` | tokens + staff member (`name`, `email`, `isSuperuser`) |
| `GET /api/auth/admin/me/` | - (staff token) | the signed-in staff member; 403 for farmer/buyer tokens |

Errors the app shows to people come back as `{"code": "...", "detail": "..."}`:

- **Account:** `phone_registered`, `account_not_found`, `account_inactive`.
- **OTP:** `otp_wrong` (with `attemptsLeft`), `otp_expired`, `otp_too_many_attempts`, `otp_cooldown` (with `retryAfter`), `otp_send_limit`.
- **Sign-in:** `verification_expired`, `invalid_credentials`.
- **Google:** `google_invalid`, `google_expired`, `google_email_unverified`, `google_linked`, `google_staff`, `google_unavailable` and `google_not_configured` (both 503).

Form field errors use DRF's usual `{"field": ["message"]}`.

OTP rules are in `config/settings.py`:
- 6-digit code, valid for 5 minutes.
- 5 tries per code.
- A new code at most every 30 seconds, and 5 codes per number per hour.

Codes are kept in Redis as hashes. SMS is not connected yet: `accounts.sms.ConsoleSmsBackend` prints each message in the `runserver` terminal. To use a real provider, write a backend class with `send(phone, text)` and set `SMS_BACKEND`. Indian SMS needs DLT-registered templates.

**Sign in with Google** (`accounts/google.py`):
- The website shows Google's button and sends its ID token to `/api/auth/google/`. The server checks the RS256 signature against Google's public keys (cached in Redis for as long as Google allows), and also `aud` (our client ID), `iss`, the expiry and that the email is verified.
- The first time, the person verifies their mobile number once (OTP with purpose `google`), because buyers and farmers contact each other by phone. A number that already has an account is linked to the Google account and signs in. A new number goes on to the normal sign-up form, and the new account is linked. After that, Google signs them in with no SMS.
- One Google account links to one KrushiSetu account (`User.google_id`, unique). Staff can't use it. Blocked accounts can't sign in with Google either.
- **Setup:**
  1. In Google Cloud Console, go to **APIs & Services → OAuth consent screen**. Add the app name, logo, and the links to the privacy policy and terms.
  2. Under **Credentials → Create credentials → OAuth client ID**, choose **Web application**. Add `http://localhost:5173` and the live `https://` address under **Authorized JavaScript origins**.
  3. Put the client ID in `.env` as `GOOGLE_CLIENT_ID`, then restart Django. Google does not allow plain-http addresses other than localhost, so the button doesn't work on `http://192.168.x.x:5173`.

Run the tests with `python manage.py test accounts`.

## Crop listings API (`listings` app)

| Endpoint | Who | What |
|---|---|---|
| `GET /api/listings/` | anyone | active listings. `?q=` (every word must match; local names such as kanda/प्याज/कांदा find onion, Hindi/Marathi category names work, and when nothing matches a typo is fixed: the response then has `search.correctedTo`; if still nothing matches, Algorithm 8 (`listings/nothing_found.py`) shows listings matching any of the words, else the same category nearest first, and `search` gets `noExactMatch: true`, `fallback` (`any`\|`related`\|null), `relatedTo` (categories) and `requirement` (`{category, variety}` for a pre-filled "Post a requirement"); a search no active listing matches at all is counted in `SearchGap` for buyers and visitors, once per viewer per 10 minutes), `?category=` (Explore group such as `grains`, or a sell category), `?delivery=1`, `?sort=newest\|price-low\|price-high\|best` (best = score out of 100 from match, nearness to the signed-in viewer, freshness, quality and popularity, plus the Smart Boost bonus for boosted listings, placed at most 3 per 12 results, 1 per farmer per 12 and never two in a row; a listing the bonus placed has `sponsored: true`. Newest and price sorts ignore boosts), `?page=`, `?pageSize=` (max 100) |
| `GET /api/listings/<id>/` | anyone | an active listing; the owner also sees their hidden, rejected or sold ones |
| `POST /api/listings/<id>/view/` | anyone | counts a view (not the owner, not the same person again within 6 hours). Send `{from: "sponsored"}` when it was opened from a sponsored card: it then also counts as a click on the boost |
| `GET /api/listings/mine/` | farmer | own listings, every status except deleted |
| `POST /api/listings/` | farmer | multipart: the sell form fields + `newPhotos` (1–5 files). See "Listing price and place" below |
| `PATCH /api/listings/<id>/` | owner | multipart: any fields; photos with `newPhotos` + `photoOrder` (JSON list of existing photo ids and `"new"`) |
| `DELETE /api/listings/<id>/` | owner | soft delete: hidden everywhere, kept for history |
| `GET /api/listings/price-hint/` | farmer | `?category=&variety=&unit=` -> `{count, low, high, average}` per `unit` (the price unit). Weight units are compared with weight prices only, piece/dozen with piece prices only |
| `POST /api/listings/<id>/boost/` | owner | `{plan: quick\|day\|weekend}`. Test-mode shortcut only (the website pays through `/api/payments/`, see below); it runs the whole payment on the simulator and records a test payment. A running boost is extended from its end time. `400 boost_too_long` when it would end more than 7 days ahead (`BOOST_MAX_DAYS_AHEAD`), `400 boost_same_crop` when the farmer already has a running boost on the same crop. Each continuous boost is one `BoostRun`: extending keeps it, a boost after the last one ended starts a new one. The owner sees its report in `boost` (`shown`, `opened`, `clickRate`, `averagePlace`, `views`, `unlocks`, `tips`) and, after it ends, in `lastBoost` |
| `GET /api/listings/<id>/boost-preview/` | owner | where the listing would be placed for a buyer in its own district searching its crop: `placeWithout`, `placeWith`, `total`, `bonus`, `maxBonus`, `factors {relevance, price, quality}`, `market {average, count, unit, percentAbove}`, `tips`. `400 listing_not_active`, `400 no_preview` |
| `GET /api/listings/suggest/?q=` | anyone | search suggestions while typing (Algorithm 7, `listings/suggest.py`): `{suggestions: [{kind, key, text, count, query, category?}]}`, up to 6. Crops in any spelling or language, Explore categories, places and variety words, most listings first; a signed-in buyer's crops first. From an in-memory trie rebuilt every 10 minutes per worker. 1200 requests/hour per IP |
| `GET /api/listings/sponsored/` | anyone | Sponsored rows: running boosts with a bonus above 0, one per farmer, ordered by score + bonus for this viewer and turned by one place every hour. `?category=`, `?limit=` (1–24, default 8). Returns `{results, rotatesAt}` |
| `GET /api/listings/<id>/boost-report/` | owner | `{current, history, tips}`: the running boost and up to 10 past ones, each with `startedAt`, `endsAt`, `plan`, `hoursPaid`, `shown`, `opened`, `clickRate`, `averagePlace`, `views`, `unlocks`, `running`. Tip `low_clicks` after 100+ impressions with under 1% opened |
| `GET /api/listings/<id>/buyers/` | owner | buyers who got the number from this listing: name, district, state, photo, `contactedAt`. Never their phone number |

### Listing price and place

- `quantity` + `unit` say how much there is; `price` + `priceUnit` say what the price is for. They are chosen separately: 50 `quintal` at ₹30 per `kg` is fine. Units: `quintal`, `kg`, `ton`, `piece`, `dozen`. Without `priceUnit` the price is for the quantity unit.
- Weight prices are kept per quintal in `pricePerQuintal`, piece and dozen prices per piece in `pricePerPiece` (only one of the two is set; both are read-only). Price sorts put weight prices first, then piece prices.
- The place is `state`, `district` and an optional `taluka`. `location` is made from them ("Taluka, District, State") and is read-only: the farmer's village is never on a listing. On create, missing place fields come from the farmer's profile; on edit, from the listing. A new district clears the taluka unless one is sent.

- The farmer's phone number is never in a listing response.
- Photos can be JPEG, PNG, WebP, AVIF, GIF, BMP, TIFF or HEIC/HEIF (through `pillow-heif`), under 5 MB (`core/photos.py`). The browser shrinks them to WebP first where it can; formats it can't open are sent as they are. The server converts every photo to a WebP of at most 1280 px and keeps only that file. The uploaded file is never saved, and re-saving strips the camera's EXIF data, including GPS. The same applies to profile photos and blog covers.
- Photos saved before the WebP change: `python manage.py convert_photos_to_webp` converts them (listing, profile and cover photos) and deletes the old files; `--dry-run` only lists them. Files that are already WebP are skipped, so it is safe to run again (for example once on the live server).
- In development, Django serves the photos from `backend/media/` (gitignored). Production needs cloud storage or the web server to serve them.
- New listings go live straight away. Staff can hide or reject them in Django admin (**Crop listings**). When a farmer edits a rejected listing, it goes live again.
- Errors: `photo_count`, `photo_invalid`, `photo_too_large`, `listing_not_active`.
- **Boost impressions** (Algorithm 4, `listings/impressions.py`): a boosted listing counts as shown when the server sends it with its bonus on a Best match page or in a Sponsored row, once per viewer per 30 minutes, never for its owner. The counts wait in Redis; reports add them live. **Production:** move them into the database every 5 minutes with cron: `*/5 * * * * python manage.py flush_boost_counts`. Details: `docs/Smart-Boost-Algorithm.md`, section 20.

Run the tests with `python manage.py test listings`.

## Buyer API (`buyers` app)

| Endpoint | Who | What |
|---|---|---|
| `GET /api/buyer/packs/` | anyone | contact packs and prices (`CONTACT_PACKS` in settings), plus `testMode` |
| `POST /api/buyer/packs/<id>/buy/` | buyer | test-mode shortcut: pays on the simulator in one step and adds the pack's credits (a test payment). Only while the simulator is on; the website pays through `/api/payments/` |
| `POST /api/listings/<id>/unlock/` | buyer | the farmer's number for **this listing only**. Costs 1 credit; for the next 15 days (`CONTACT_VISIBLE_DAYS`) this listing shows the number and the farmer's name for free. The same farmer's other listings stay locked and are unlocked separately (1 credit each). After 15 days the number is hidden and unlocking again costs another credit. `402 no_credits` when the balance is 0 |
| `GET /api/buyer/contacts/` | buyer | numbers unlocked in the last 15 days, one row per unlocked listing or offer (`listingId`, `requirementId`, `expiresAt`), kept even if the listing or farmer is removed |
| `GET /api/buyer/saved/` | signed in | `{ids, listings}`: saved ids, newest first, and the saved listings that are still active |
| `PUT` / `DELETE /api/buyer/saved/<listingId>/` | signed in | save / unsave |
| `GET /api/buyer/interests/` | buyer | what was learned: `{personalise, items: [{key, score}], categories: [{key, score}]}`, the top 6 crops and top 4 categories, strongest first |
| `PATCH /api/buyer/interests/` | buyer | `{personalise: true\|false}`: turn learning on or off. Off also deletes what was learned. `400 invalid` if not a boolean |
| `DELETE /api/buyer/interests/` | buyer | forget what was learned (learning stays on) |
| `GET /api/buyer/recommendations/?limit=8` | buyer | "Recommended for you": `{results, basedOn: {items, categories}}`. Listings of the buyer's crops and categories, ranked 0.6 × interest + 0.4 × best-match score, at most 2 per farmer and 3 per crop, topped up with the best listings near the buyer. Each result has `because` (`item:onion`, `cat:vegetables` or `popular`). Never includes unlocked listings or a Smart Boost bonus |

- **Credit balance:** stored as `User.contact_credits` and changed only through `buyers/credits.py`. Each change locks the buyer's row and writes a **Credit history** entry.
- **Admin:** a Super Admin changes credits on the buyer's page in the admin panel (**Adjust Credits**), or in Django admin under **Buyers → Credit history → Add**, with a reason.
- **Phone numbers and names:** a farmer's number is only ever sent to a buyer who unlocked it, and only for 15 days after the unlock. The farmer's name on a listing (`seller.name`) follows the same rule per listing: shown to the owner, staff, and a buyer whose unlock of that listing is still visible; `null` for everyone else. Expired unlocks are kept for the admin panel's connection history. The farmer's own listings include `contacts`, the number of buyers who got the number from that listing.
- **Buyer interests** (Algorithm 5, `buyers/interests.py`): for signed-in buyers with `User.personalise` on (the default), searches (page 1, the same search once per 10 minutes), opened listings, saves, unlocks and requirements add 1 / 2 / 4 / 6 / 8 points to that crop, and half to its category. Points halve every 14 days, worked out when read, so there is no job to schedule. At most 50 keys are kept per buyer. Recording never fails a request. Buyers see and control it in Profile → Settings. Details: `docs/Buyer-Interest-Algorithm.md`. The home page's "Recommended for you" row (Algorithm 6, `buyers/recommend.py`) is built on it: `docs/Recommendation-Algorithm.md`.
- **Paying:** packs and boosts are paid through the payments app (below). The credit history links each pack entry to its payment; a refund adds a `refund` entry.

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
| `POST /api/requirements/<id>/offers/<offerId>/unlock/` | buyer (owner) | the offering farmer's number, same rules as a listing unlock: 1 credit, free while this offer (or the listing it is for) is already unlocked (15 days), `402 no_credits` |

- **Expiry:** a requirement leaves the farmers' list the day after its needed-by date (shown as `expired`). The buyer can change the date to put it live again.
- **Staff** can hide a requirement with a reason; the buyer sees the reason and cannot reopen it.

Run the tests with `python manage.py test requirements`.

## Notifications API (`notifications` app)

In-app notifications for farmers, buyers and staff (full description: `docs/Notifications-Module.md`). Each one is a `kind` plus its facts (`data`); the app writes the sentence in the reader's language.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/notifications/?unread=1&page=&pageSize=` | any signed-in account | own notifications, newest first (20 a page, up to 100): `{count, unread, results: [{id, kind, data, link, read, createdAt}]}` |
| `GET /api/notifications/unread/` | any signed-in account | `{unread}`; the app asks every minute, and due reminders and staff messages are made here |
| `PATCH /api/notifications/<id>/` | owner | `{read: true\|false}` |
| `DELETE /api/notifications/<id>/` | owner | hides it (a deleted reminder is not made again) |
| `POST /api/notifications/read-all/` | any signed-in account | marks all read |

- **Made on events** (`notifications/send.py`, called from the views): offers (buyer), a number taken (farmer, only a paid unlock; they learn the buyer's district only), a new requirement (up to 50 farmers who sell the crop, nearest first; else farmers in the buyer's district with the same category), staff changes to a listing, requirement or credits, and staff alerts for sign-ups, listings, requirements, packs and boosts.
- **Made when the user opens the app** (`catch_up`, at most once a minute per user, no scheduler): boost ends within `BOOST_REMIND_HOURS` or ended (last 3 days), requirement ends today or tomorrow, and staff messages (last 30 days). Each has a `key`, unique per user, so it is made once.
- Never breaks the action that caused it (own savepoint; errors are logged). Notifications older than 90 days are deleted.

Run the tests with `python manage.py test notifications`.

## Help and support API (`support` app)

Help tickets: a farmer or buyer asks a question, staff answer in the admin panel (full description: `docs/Support-Module.md`).

| Endpoint | Who | What |
|---|---|---|
| `GET /api/support/tickets/?show=active\|done&page=` | farmer, buyer | own tickets, latest activity first (20 a page): `{id, topic, subject, status, waitingOn, createdAt, updatedAt, last}` |
| `POST /api/support/tickets/` | farmer, buyer | `{topic, subject (5–120), message (10–2000)}` → 201 with the conversation. `409 too_many_open` at 5 open tickets |
| `GET /api/support/tickets/<id>/` | owner | the ticket and its messages `[{id, kind: user\|staff\|event, by, text, at}]` (internal notes left out) |
| `POST /api/support/tickets/<id>/messages/` | owner | `{text}`; reopens a resolved ticket. `409 ticket_closed` on a closed one |
| `POST /api/support/tickets/<id>/close/` | owner | the problem is solved |

- **Status:** `open` → `in_progress` (first staff reply) → `resolved` → `closed` (by the user, by staff, or by itself 7 days after `resolved`, checked when a ticket list opens; no scheduler). `waitingOn` says whose turn it is.
- Status changes are saved in the conversation as event codes (`status:resolved`, `reopened`, `auto_closed`, …) that the app translates. Priority and assignment lines and notes are staff only.
- **Notifications:** `ticket_reply` and `ticket_status` for the user; `new_ticket` (all staff), `ticket_message` (the assignee, or all staff) and `ticket_assigned` for staff.
- Rate limits per user: `support_ticket` 10 a day, `support_message` 60 an hour. Payment tickets start at high priority.

Run the tests with `python manage.py test support`.

## Blog and FAQ API (`content` app)

Blog posts and FAQs that staff write in the admin panel and everyone reads on the website (full description: `docs/Content-Module.md`).

| Endpoint | Who | What |
|---|---|---|
| `GET /api/content/articles/?category=&language=&page=` | anyone | published posts, newest first (12 a page): `{id, slug, title, excerpt, category, language, cover, author, publishDate, readMinutes}` |
| `GET /api/content/articles/<slug>/` | anyone | one published post with `body` (Markdown) and `related` (3 from its category). Counts one view per reader per day. Drafts and scheduled posts: 404 |
| `GET /api/content/faqs/?category=` | anyone | active FAQs in category order, then position: `{id, category, text: {en, hi?, mr?: {question, answer}}}` |
| `GET /api/content/faqs/?q=` | anyone | up to 5 FAQs that answer the question, best first, each with `score` (0–1) |
| `POST /api/content/faqs/<id>/vote/` | anyone | `{helpful: true\|false}`: "Was this helpful?" |

- **Status:** posts are stored as `draft` or `published` with a `publish_date`. A published post with a future date shows as **scheduled** and appears on the website on that day (`Article.live()`; no scheduler).
- **FAQ search** (`content/search.py`): words in the question score 3, words only in the answer score 1, prefixes of 4+ letters match ("listing" ~ "listings"), common English/Hindi/Marathi words are ignored, and the best language version counts.
- Covers are checked and resized like listing photos (longest side 1600 px) into `media/content/`.
- Rate limit: `faq_vote` 30 an hour per reader.

Run the tests with `python manage.py test content`.

## Analytics and reports (`analytics` app)

The admin **Analytics** screens and **Reports**, worked out from the live database (full description: `docs/Analytics-Module.md`). The endpoints are listed under the admin panel API below.

- **Most numbers come from existing tables** (users, listings, requirements, offers, unlocks, credit entries, boosts, tickets, articles, FAQs). Each screen compares the last 7 / 30 / 90 days with the same number of days before, with one SQL aggregate per number and one grouped query per chart.
- **Three things are counted from 16 December 2026 on**, because they were not stored before:
  - **Active users:** `analytics.middleware.ActiveDayMiddleware` (last in `MIDDLEWARE`). After a successful `/api/` request by a signed-in farmer or buyer, it writes one `ActiveDay(user, day, role)` row per person per day. Staff, guests and failed requests are not counted.
  - **Searches** and **searches that found nothing:** counted in the listing list view (search text, page 1, not staff).
  - **Listing views:** counted with `Listing.views` in `POST /api/listings/<id>/view/`.
  The last two are `DailyCount(day, name, count)` rows: three a day, whatever the traffic.
- **Recording never fails a request:** `analytics/track.py` logs errors and moves on.
- **Revenue** is real payments for packs and boosts less refunds (`payments.Payment`). Test payments add ₹0 and are shown as a separate "test value".
- **Saved reports** (`SavedReport`) are shared by all staff. Only the saver or a Super Admin can change or delete one.

Run the tests with `python manage.py test analytics`.

## Payments (`payments` app)

Buyers pay for contact packs and farmers for boosts through **Razorpay** (full description: `docs/Payments-Module.md`). Until the keys are added, a built-in **simulator** runs the same steps (orders, signed replies, refunds) with no money, and the website shows its own **Test checkout** window.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/payments/config/` | anyone | `{gateway, testMode, available, keyId, packs, boostPlans}` with prices from settings |
| `POST /api/payments/orders/` | farmer or buyer | `{kind: pack\|boost, item, listingId?}`: checks the rules, makes a gateway order for the server's price, `201 {payment, checkout}`. `403 buyers_only`, `404 not_your_listing` / `unknown_item`, `400` boost rules, `503 payments_unavailable`, `502` gateway error. 30 per hour per user |
| `POST /api/payments/verify/` | farmer or buyer | `{orderId, paymentId, signature}` from the checkout. The HMAC-SHA256 signature is checked, then the credits or boost are given once: `{payment, credits}`, or `400 bad_signature` |
| `POST /api/payments/orders/<orderId>/cancel/` | farmer or buyer | `{reason}`: the window was closed or the payment declined (only a waiting payment changes) |
| `GET /api/payments/orders/<orderId>/` | farmer or buyer | one of my payments; a waiting one is checked with the gateway (at most every 20 s) |
| `GET /api/payments/mine/` | farmer or buyer | my last 50 payments |
| `POST /api/payments/simulator/pay/` | farmer or buyer | `{orderId, outcome: success\|failure}`: the Test checkout's buttons (simulator orders only) |
| `POST /api/payments/webhook/` | Razorpay | `payment.captured`, `order.paid` (amount must match) and `payment.failed`, signed with `X-Razorpay-Signature` |

- **Settings** (`.env`): `PAYMENT_GATEWAY=simulator\|razorpay` (default: `simulator` while `PAYMENTS_TEST_MODE`/`DEBUG`, else `razorpay`), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Prices: `CONTACT_PACKS`, `BOOST_PLANS` (hours) and `BOOST_PRICES` (₹) in `config/settings.py`.
- **Going live:** set the three Razorpay values, then add a webhook in the Razorpay dashboard to `https://<domain>/api/payments/webhook/` with the events `payment.captured`, `order.paid` and `payment.failed`. `manage.py check` warns (`payments.W001`–`W003`) about the simulator on a live site, Razorpay without keys, or an unknown gateway.
- **Exactly once:** the checkout reply, the webhook and staff checks may all report one payment; it is locked and given once. A boost that can no longer be given (listing hidden while paying) is refunded automatically.
- **Refunds** (Super Admin, admin panel): the whole amount goes back; unused pack credits, or the boost hours left, are taken back; the user is notified (`payment_refunded`) and the activity log records it.
- Razorpay is called with the standard library (`urllib`); no package is needed.

Run the tests with `python manage.py test payments`.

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
| `GET /api/admin/broadcasts/` | staff | messages sent to users, newest first: `{title, message, audience, state, district, reach, delivered, sentBy, sentAt}` (`delivered` = users who have opened the app since) |
| `POST /api/admin/broadcasts/` | staff | `{title (60), message (300), audience: all\|farmer\|buyer, state?, district?}`: each matching user gets it in the app the next time they open it (within 30 days). A district needs its state |
| `GET /api/admin/broadcasts/reach/?audience=&state=&district=` | staff | `{reach}`: active users a message would be for |
| `GET /api/admin/support/tickets/` | staff | every help ticket, latest activity first: `{id, topic, subject, status, priority, waitingOn, user, assignee, replies, createdAt, updatedAt, resolvedAt, closedAt, last}` |
| `GET /api/admin/support/tickets/<id>/` | staff | the ticket, the user's details, `otherTickets` and every message (with `internal`) |
| `PATCH /api/admin/support/tickets/<id>/` | staff | any of `{status, priority, assigneeId (active staff, or null)}`; the user is told when it is resolved or closed |
| `POST /api/admin/support/tickets/<id>/messages/` | staff | `{text, note?, resolve?}`: a reply (takes an unassigned ticket; `resolve` also resolves it) or an internal note |
| `GET /api/admin/support/summary/` | staff | `{needsReply, open, inProgress, highOpen, unassigned, mine, resolved, closed}`; `needsReply` is the sidebar badge |
| `GET /api/admin/content/articles/` | staff | every post (drafts and scheduled too), last changed first: `{id, title, slug, excerpt, content, category, language, status: draft\|scheduled\|published, publishedAt, author, image, views, createdAt, updatedAt, updatedBy}` |
| `POST /api/admin/content/articles/`, `PATCH/DELETE …/<id>/` | staff | `{title, slug?, excerpt?, content, category, language?, status, publishedAt?, author?}`. Scheduled needs a date after today; published without a date = today. `PATCH` changes only the fields sent |
| `POST/DELETE /api/admin/content/articles/<id>/cover/` | staff | set the cover (`multipart image`) / remove it |
| `GET/POST /api/admin/content/faqs/`, `GET/PATCH/DELETE …/<id>/` | staff | FAQs with optional `questionHi/answerHi/questionMr/answerMr` (both halves or neither), `status: active\|inactive`, `position`, and the votes `helpfulYes`, `helpfulNo` |
| `GET /api/admin/analytics/<screen>/?days=7\|30\|90` | staff | one Analytics screen: `overview`, `users`, `crops`, `requirements`, `connections`, `revenue`, `plans` (packs and boosts), `performance`. Starts with `window: {days, step, start, buckets}`; numbers are `{current, previous}` pairs and per-bucket lists |
| `GET /api/admin/reports/<source>/?range=today\|7d\|30d\|90d\|month\|all` | staff | flat report rows, newest first (up to 5,000): `users`, `crops`, `requirements`, `connections`, `credits`, `revenue`, `boosts`. `{range, rows, truncated, testMode}` |
| `GET /api/admin/reports/summary/?range=` | staff | rows per report in the period (default 30 days) |
| `GET/POST /api/admin/reports/saved/`, `PATCH/DELETE …/<id>/` | staff | saved reports `{name, kind: report\|custom, source, config: {range, group, columns, status}}`. Anyone on staff can read them; only the saver or a Super Admin can change or delete them |
| `GET /api/admin/payments/?status=&kind=&test=&user=&q=` | staff | every payment, newest first, paged; `status` also takes `abandoned` (waiting over 30 minutes) |
| `GET /api/admin/payments/summary/?days=30` | staff | `{received, refunded, net, packs, boosts, testValue, paid, failed, abandoned, refunds, gateway, testMode, available, webhook}` |
| `GET /api/admin/payments/<id>/` | staff | one payment with its credit entries |
| `POST /api/admin/payments/<id>/check/` | staff | ask the gateway what happened to the order (confirms a payment the browser never reported) |
| `POST /api/admin/payments/<id>/refund/` | Super Admin | `{note}` (3–200 characters): refund a paid payment. `409 not_refundable` otherwise |
| `GET /api/admin/search-gaps/` | staff | "Searched, Not Listed" (Algorithm 8): searches no active listing matched, last searched first: `{text, items, searches, nowListed, firstSearchedAt, lastSearchedAt}`. `nowListed` = active listings of its crops now (null when no crop was recognised) |

- **Activity log:** every block, credit change, listing or requirement status change, staff change and payment refund is saved with who did it (`adminpanel.Activity`, read-only in Django admin).
- **Lists** are paged: `?page=` and `?pageSize=` (up to 500).
- **Listings go live at once.** Staff hide or reject them afterwards; a farmer who edits a rejected listing puts it live again.

Run the tests with `python manage.py test adminpanel`.

## Security

- **Who sees what.** Every endpoint needs a signed-in user unless it says otherwise. A record is always looked up together with its owner (`pk=..., owner=request.user`), so changing an id in the URL gives `404`. Farmers, buyers and staff each reach only their own endpoints; Super Admin actions (block, credits, refunds, staff) need a Super Admin. `accounts/tests/test_access_control.py` tries all of this as an attacker would.
- **Phone numbers** leave the server only through a paid unlock (`buyers.ContactSerializer`). Listings and requirements never contain a phone number or the farmer's village.
- **Sign-in.** Login codes: 6 digits, 5 minutes, 5 tries per code, 5 codes per number per hour, plus per-IP limits. Staff passwords: 5 wrong passwords lock that email for 15 minutes (`ADMIN_LOGIN_MAX_FAILURES`), whatever the IP. Tokens: 30-minute access, 30-day refresh, rotated and blacklisted; a blocked account is signed out at once.
- **Rate limits.** Each sensitive endpoint has its own limit (`DEFAULT_THROTTLE_RATES`), and every endpoint has a safety net of 3000 requests/hour per IP and 6000/hour per account.
- **Live site** (`DJANGO_DEBUG=False`): https only (redirect, secure cookies, HSTS), `X-Frame-Options: DENY`, no-sniff, strict referrer; Django's `/admin/` is off unless `DJANGO_ADMIN_URL` is set. See `.env.example`. Startup checks refuse to start when the API would return login codes (`accounts.E001`) and warn while codes only go to the console (`accounts.W001`) or payments are on the simulator (`payments.W001`).
- **Tests** use Redis database 15, so `cache.clear()` in tests never empties the running site's cache.

## Live site

The live site runs in Docker on one server, described in `docker-compose.prod.yml` (in the main folder):

| Container | What it does |
| --- | --- |
| `web` | Caddy: HTTPS certificates, the built React app, uploaded photos, and `/api` passed on to `backend`. The only one reachable from the internet |
| `backend` | Django with gunicorn (3 workers of 4 threads) |
| `migrate` | runs once per start: `manage.py check`, then `manage.py migrate` |
| `scheduler` | `flush_boost_counts` every 5 minutes, `flushexpiredtokens` once a day |
| `db`, `redis` | PostgreSQL 18 and Redis 8, on a network without internet access |

Setting up the server, updates, going back, backups and restores: **`docs/Server-Guide.md`** (scripts in `deploy/`). On the server, in the main folder:

```bash
cp .env.production.example .env && chmod 600 .env   # then fill it in
bash deploy/deploy.sh                                          # build and start; again for every update
docker compose exec backend python manage.py load_places       # first time only
docker compose exec backend python manage.py createsuperuser   # first time only
docker compose logs -f backend                                 # errors of the live site
```

- **Data** is in the Docker volumes `db_data`, `media`, `redis_data` and `caddy_data`. `docker compose down` keeps them; `docker compose down -v` **deletes them all**.
- **Django's `/admin/`** is not reachable on the live site, whatever `DJANGO_ADMIN_URL` says: `web` passes only `/api` on.
- **A new outside service in the browser** (a script, a frame, an API) must be added to the `Content-Security-Policy` in `frontend/Caddyfile`, or the browser blocks it.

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
  notifications/ in-app notifications and staff messages (see above)
  support/     help tickets: questions from farmers and buyers, staff replies (see above)
  content/     blog posts and FAQs, FAQ search (see above)
  analytics/   analytics screens, reports, saved reports; active-day and daily-count tracking (see above)
  payments/    Razorpay checkout and the test simulator, refunds (see above)
  media/       uploaded photos (development only, not committed)
  scripts/     setup-wsl-services.sh
  Dockerfile   image of the live site's API (see Live site)
  .env         local secrets (not committed)
```
