# KrushiSetu — Payments Module

**Status:** built and tested (16 December 2026).
**Covers:** paying for **contact packs** (buyers) and **listing boosts** (farmers) through **Razorpay**, with a built-in **test checkout** (simulator) that runs the same steps until the Razorpay keys are added at deployment. It also covers the payment history on the website, the admin **Payments** pages, refunds, and the revenue numbers in Analytics and Reports. This document explains the flow, the checks that keep it safe, the API, the screens and the code logic.
**Code:** backend app `backend/payments/` (`models.py`, `gateway.py`, `flow.py`, `views.py`, `admin_views.py`, `urls.py`, `checks.py`, `admin.py`, migration `0001_initial`). Boost rules moved to `listings/boosting.py`. Small changes in `buyers/models.py` (a `payment` link and the `refund` reason on credit entries), `notifications/` (the `payment_refunded` kind), `adminpanel/` (staff URLs, the refund activity, boost prices on Plans), `analytics/` (revenue from payments), `config/settings.py` and `config/urls.py`. Website: `lib/payments.js`, `components/TestCheckout.jsx`, `pages/PaymentsPage.jsx`, `i18n/payments.js`, `PlansPage.jsx`, `BoostPage.jsx`. Admin panel: `admin/lib/payments.js`, `admin/pages/payments/PaymentsList.jsx`, `PaymentDetail.jsx`.

---

## 1. Summary

Before this module, a "Buy" button added credits or a boost straight away for free ("test mode"), and online payment was "coming soon". Boost prices were written into the website, not the server.

Now:

| Who | Can |
|---|---|
| **Buyers** | pick a contact pack, pay in the checkout window, and get the credits as soon as the payment is confirmed |
| **Farmers** | pick a boost plan for a live listing, pay, and the listing is boosted |
| **Both** | see their **payment history** (`/payments`): paid, failed, cancelled and refunded payments, with the gateway's payment ID. They get a notification when a payment is refunded |
| **Staff** | see every payment (`/admin/payments`), with money received, refunds, failed and abandoned checkouts. They can open a payment and **check it with the gateway** |
| **Super Admins** | **refund** a payment. The unused credits of a pack, or the hours left of a boost, are taken back |

The website never decides a price. It sends only *what* is bought ("standard pack", "day boost for listing 19"). The server looks up the price in its settings, asks the gateway for an order of that amount, and gives the credits or the boost only after the gateway's **signature** proves the money was taken for that order.

Until the Razorpay keys are added, `PAYMENT_GATEWAY=simulator`. The server's simulator plays Razorpay's part. It makes orders, takes "payments" from a test window in the app, and signs them with the same HMAC rule. So every step, the signature check included, is already exercised. Every purchase in this mode is stored as a **test** payment and adds ₹0 to revenue.

---

## 2. The gateway — Razorpay, or the simulator

`gateway.get()` returns the gateway for new checkouts, chosen by `settings.PAYMENT_GATEWAY`:

| Setting | Gateway | Money | The window the user sees |
|---|---|---|---|
| `simulator` (default while `DEBUG`, or `PAYMENTS_TEST_MODE=true`) | `Simulator` | none (test payments) | KrushiSetu's own **Test checkout** dialog: Pay / Decline / Close |
| `razorpay` | `Razorpay` | real | Razorpay Checkout (UPI, cards, net banking, wallets), loaded from `checkout.razorpay.com` |

`Razorpay` talks to Razorpay's REST API with Python's standard library (`urllib`, basic auth with the key ID and secret, a 15-second timeout). No package needs to be installed.

| Method | Razorpay call | Simulator |
|---|---|---|
| `create_order(paise, receipt, notes)` | `POST /v1/orders` (INR, `payment_capture: 1`) | an `order_SIM…` id kept in the cache for 1 day |
| `order_payments(order_id)` | `GET /v1/orders/{id}/payments` | the test payments made on that order |
| `refund(payment_id, paise)` | `POST /v1/payments/{id}/refund` | an `rfnd_SIM…` id |
| `payment_ok(order, payment, signature)` | HMAC-SHA256 of `order|payment` with the key secret | the same rule, with the simulator's secret |
| `webhook_ok(body, signature)` | HMAC-SHA256 of the raw body with the webhook secret | the same rule |

The simulator's secret is made from `SECRET_KEY`, so nobody can sign a test payment without the server. A payment remembers the gateway it was made with (`Payment.gateway`), so refunds and checks always go to the right one, even after the setting changes.

**System checks** (`manage.py check`, `payments/checks.py`) warn before anything is given away by mistake:

| Warning | When |
|---|---|
| `payments.W001` | the simulator is on while `DEBUG` is off: packs and boosts would be free on a live site |
| `payments.W002` | `razorpay` is chosen but the key ID or secret is missing: nobody can pay |
| `payments.W003` | `PAYMENT_GATEWAY` is neither `razorpay` nor `simulator` |

---

## 3. The data — `payments.Payment`

One row per checkout started, kept for good, also after the account is deleted.

| Field | Meaning |
|---|---|
| `user` | who pays (`SET_NULL`). `user_name` and `user_phone` are copied, so the record survives a deleted account |
| `kind`, `item` | `pack` + `starter`/`standard`/`premium`, or `boost` + `quick`/`day`/`weekend` |
| `listing`, `listing_title` | the boosted listing (`SET_NULL`) and its title at the time |
| `amount` | rupees, from the server's settings (`amount_paise` = × 100 for the gateway) |
| `gateway`, `test` | `razorpay` or `simulator`; `test` is true for simulator payments |
| `order_id` (unique), `payment_id` | the gateway's order and payment |
| `status` | `created` → `paid` or `failed`; `paid` → `refunded` |
| `confirmed_by` | `checkout` (the browser's signed reply), `webhook` or `check` |
| `result`, `fulfilled_at` | what was given (`{credits, balance}` or `{hours, until}`) and when |
| `failure_reason` | the gateway's reason, or "Checkout closed" |
| `refund_id`, `refund_note`, `refund_result`, `refunded_by`, `refunded_by_name`, `refunded_at` | the refund and what it took back (`{credits}` or `{hours}`) |
| `created_at`, `paid_at`, `updated_at` | times |

Indexes: `(user, -created_at)` for a user's history, `(status, -created_at)` for the admin tabs.

**Shown status.** A `created` payment older than 30 minutes is shown as **abandoned**. The website shows a `failed` payment whose reason is "Checkout closed" as **cancelled**, and so does the admin panel.

Each credit entry made by a payment points back to it (`CreditEntry.payment`). Refunds add a `refund` entry with a negative change, so a buyer's credit history always adds up.

---

## 4. Paying — order, checkout, verify

1. **Order.** The website sends `POST /api/payments/orders/ {kind, item, listingId?}`. `flow.start()`:
   - looks up the price (`404 unknown_item` for an unknown pack or plan);
   - checks the role (only buyers buy packs, `403 buyers_only`), and for a boost, that the listing is the farmer's own (`404 not_your_listing`);
   - checks the boost rules **before** taking money (`listing_not_active`, `boost_too_long`, `boost_same_crop`, from `listings/boosting.py`);
   - checks the gateway can take payments (`503 payments_unavailable`);
   - asks the gateway for an order of exactly that amount (`502` if the gateway refuses or cannot be reached);
   - saves a `created` Payment.

   The reply has what the checkout window needs: key ID, order ID, amount in paise, currency, a description, and the user's name and mobile number to pre-fill. At most 30 orders per user per hour (throttle `payment_order`).
2. **Checkout.** The website opens Razorpay's window, or the Test checkout dialog for the simulator. The user pays, or a payment is declined (the window stays open to try again), or the window is closed.
3. **Verify.** A successful window returns `razorpay_order_id`, `razorpay_payment_id` and `razorpay_signature`. The website sends them to `POST /api/payments/verify/`. The server recomputes the signature with its secret. A wrong signature gives `400 bad_signature` and nothing is given. A right one leads to `flow.confirm()` (section 5).
4. **Closed or declined.** The website sends `POST /api/payments/orders/{order}/cancel/ {reason}`. Only a payment still `created` becomes `failed`. If a later try in the same window went through, the payment is already paid and stays paid.
5. **Lost reply.** If the browser closes after paying, or the verify request fails, the website shows "We are confirming your payment". The webhook or a check (section 6) confirms it.

---

## 5. Giving what was bought, exactly once — `flow.confirm()`

The checkout reply, the webhook and a staff check can all report the same payment, sometimes at the same moment. `confirm()` makes sure the purchase is given once:

1. Lock the payment row (`SELECT … FOR UPDATE`) inside a transaction.
2. Already `paid` or `refunded`: return it unchanged. Any later report is a no-op.
3. Otherwise mark it `paid` (payment ID, time, who confirmed it), then **give** it inside a savepoint:
   - **pack:** `change_credits(+contacts, reason=pack, payment=…)`. The buyer row is locked, so two packs at once still add up;
   - **boost:** `boosting.apply()` locks the listing, checks the rules again, and extends the running boost or starts a new one.
4. If the boost can no longer be given (the listing was hidden or deleted while the farmer was paying), the savepoint is rolled back and the payment is **refunded automatically** ("Refunded automatically: Only live listings can be boosted."). The farmer is notified. Money is never kept for nothing.
5. Staff get the usual "pack bought" or "boost bought" notification.

A `failed` payment can still become `paid`. Razorpay lets the user try again in the same window, and money taken later must count.

---

## 6. When the browser never reports back — webhook and check

**Webhook** (`POST /api/payments/webhook/`, no sign-in). Razorpay sends events signed with the webhook secret (`X-Razorpay-Signature` over the raw body).

| Event | Action |
|---|---|
| `payment.captured`, `order.paid` | if the amount equals the order's amount: `confirm(…, 'webhook')`. A different amount is logged and ignored |
| `payment.failed` | `fail()`: only a payment still waiting changes |
| a bad signature | `400`, nothing happens |
| an unknown order or event | `200` and ignored, so Razorpay does not keep retrying |

**Check** (`flow.check()`). This asks the gateway for the order's payments and confirms the first `captured` or `authorized` one with the right amount, or records the last failure. It runs:
- when the user opens a waiting payment (`GET /api/payments/orders/{order}/`), at most once every 20 seconds per payment;
- when staff press **Check with Gateway** on a waiting, failed or abandoned payment.

---

## 7. Refunds — `flow.refund()`

Only Super Admins can refund, and only a `paid` payment (`409 not_refundable` otherwise). A reason of 3–200 characters is required and is kept in the activity log.

1. Lock the payment. Ask the gateway to refund the **whole amount** (Razorpay refunds to the way the user paid; a test payment moves no money).
2. Take back what is left of the purchase:
   - **pack:** the smaller of the pack's credits and the buyer's current balance. Credits already spent on unlocked numbers are not taken back, and the balance never goes below 0;
   - **boost:** the plan's hours from the end of the boost, never before now. A boost that already ended loses nothing.
3. Mark it `refunded` with the refund ID, note, time, who did it, and what was taken back.
4. Notify the buyer or farmer ("Refund of ₹89 (test payment) — Your boost for Nashik Red Onion was refunded and has ended.") and log `payment_refunded` in the activity log.

---

## 8. Prices

All prices live in the backend settings. The website reads them from `GET /api/payments/config/` and only shows them.

| Setting | Value |
|---|---|
| `CONTACT_PACKS` | Starter ₹100 · 1 contact, Standard ₹1,599 · 20 contacts, Premium ₹1,999 · 30 contacts |
| `BOOST_PLANS` (hours) | Quick 15, Day 30, Weekend 72 |
| `BOOST_PRICES` (₹) | Quick 49, Day 89, Weekend 199 (moved here from the website) |

---

## 9. API

**Website** (`/api/payments/`, a signed-in farmer or buyer unless noted):

| Method and path | What it does |
|---|---|
| `GET config/` (anyone) | `{gateway, testMode, available, keyId, packs, boostPlans}` with prices |
| `POST orders/ {kind, item, listingId?}` | starts a checkout: `201 {payment, checkout}` |
| `POST verify/ {orderId, paymentId, signature}` | the checkout's reply: `{payment, credits}`, or `400 bad_signature` |
| `POST orders/{order}/cancel/ {reason}` | the window was closed or the payment declined |
| `GET orders/{order}/` | one of my payments (checked with the gateway if still waiting) |
| `GET mine/` | my last 50 payments |
| `POST simulator/pay/ {orderId, outcome}` | the Test checkout's Pay or Decline (simulator orders only, `404` otherwise) |
| `POST webhook/` (Razorpay) | payment events, signed |

**Admin** (`/api/admin/`, staff):

| Method and path | What it does |
|---|---|
| `GET payments/?status=&kind=&test=&user=&q=` | every payment, newest first, paged. `status` also takes `abandoned` |
| `GET payments/summary/?days=30` | received, refunded, net, from packs, from boosts, test value, failed, abandoned, refunds, gateway state |
| `GET payments/{id}/` | one payment with its credit entries |
| `POST payments/{id}/check/` | ask the gateway again |
| `POST payments/{id}/refund/ {note}` | Super Admin only |

The old shortcuts `POST /api/buyer/packs/{id}/buy/` and `POST /api/listings/{id}/boost/` still work, but only in test mode (`403 test_mode_off` otherwise). They now run the whole flow on the simulator in one step (`flow.quick_buy()`), so they also create test payments. They are kept for tests and dev tools; the website uses the checkout.

---

## 10. Website

- **`lib/payments.js`**:
  - `usePaymentConfig()` gives prices and gateway state;
  - `pay(purchase, {label})` runs the whole flow and resolves with `paid`, `refunded`, `failed`, `cancelled` or `pending`;
  - `paymentMessage()` turns that result into a sentence in the reader's language;
  - `useMyPayments()` loads the history.
- **Razorpay window.** The script is loaded only when someone pays. A declined try keeps the window open, and closing it reports the last decline. If the script cannot load (no network, a blocker), the user is told so.
- **Test checkout** (`components/TestCheckout.jsx`). It is shown in place of Razorpay while the simulator is on. It shows a "Test mode" badge, what is bought, the amount and the order ID, with **Pay**, **Decline payment** and **Close**. It behaves like Razorpay's window: Escape or a click outside closes it.
- **Contact Plans** (`/plans`) and **Boost Plans** (`/boost`). The pay buttons are disabled when payment is not available. A note says "Test payments: no money is taken…" or "Pay securely with UPI, card or net banking through Razorpay". Boost plans and prices come from the server. After paying, buyers can open their payment history.
- **Payments** (`/payments`, from the account menu and the profile). Shows what was bought, the time, the amount, the status, the test label, the reason for a failure, the refund date and the gateway payment ID.
- **Notifications.** There is a new `payment_refunded` kind with its own icon.
- All new text is in **English, Hindi and Marathi**. The old "payments are not connected yet" lines were removed.

---

## 11. Admin panel

- **Payments** (new sidebar group: All, Paid, Failed, Abandoned, Refunded).
  - Cards: Net Revenue (received and refunded), From Packs (with the test value), From Boosts, and Not Completed (failed and abandoned).
  - A note says when the test checkout is on, when Razorpay keys are missing, or when there is no webhook secret.
  - Tabs: All, Paid, Waiting, Failed, Cancelled, Abandoned, Refunded. Search by name, mobile, order or payment ID, or listing; filters for type, real or test, payer; CSV export.
- **Payment details.**
  - Amount, status, what was given and the gateway.
  - Every ID and time, who or what confirmed it, the payer and the boosted listing.
  - For packs, the credit changes it made.
  - **Check with Gateway** for payments that are not completed. **Refund** for Super Admins, with a required reason; staff see "Only a Super Admin can refund a payment".
- **Plans & Pricing** shows boost prices from the server. The "comes with the payments module" notes are gone.
- **Transactions** has a **Refunds** tab, the new `Pack refunded` reason and a link to Payments.

---

## 12. Analytics and reports

- The **Revenue** screen now counts **real payments for packs and boosts, less refunds**:
  - Cards: Net Revenue (refunds and all-time in the hint), From Boosts (packs in the hint), Packs Bought (paying buyers in the hint), and Test Value or Credits Sold.
  - The trend chart has Packs and Boosts lines, plus Refunds and Test value when there are any.
  - Money is dated by `paid_at`, refunds by `refunded_at`.
- **Test value** is the amount of test payments, plus test packs bought before payments were recorded (at list price), so older dev data still shows.
- The **Revenue report** now lists payments (packs and boosts) instead of pack credit entries:
  - columns: payer, type, item, listing, amount, refunded, net, test, gateway payment ID, paid at, status;
  - groups: type, item, user type, district, status, month;
  - total: **Net Revenue** (test payments count ₹0).
  - Its link opens the payment. The Credit History report knows the new `refund` reason.

---

## 13. Going live (at deployment)

1. Create a Razorpay account, finish KYC, and make **live** API keys (or test keys to try Razorpay's own test cards first).
2. Set in `backend/.env`: `PAYMENT_GATEWAY=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`. Never commit them.
3. In the Razorpay dashboard, add a webhook to `https://<your-domain>/api/payments/webhook/` with the events **payment.captured**, **order.paid** and **payment.failed**. Put its secret in `RAZORPAY_WEBHOOK_SECRET`.
4. Run `manage.py check`: no `payments.W00x` warning should be left. The admin Payments page should show no yellow or red note.
5. Make one small real payment and refund it from the admin panel.

Test payments made before go-live stay in the history, labelled **Test**, and never count as revenue.

---

## 14. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| Signature check | HMAC-SHA256, compared with `hmac.compare_digest` (constant time) | O(length of the message) |
| Giving once | a row lock (`SELECT … FOR UPDATE`) and a status check: a small **state machine** `created → paid/failed → refunded`, where only allowed moves happen | 1 locked read and 1–4 writes |
| Auto-refund | a **savepoint**: the boost is rolled back alone; the payment row is kept | — |
| Credits | the existing locked balance update with a ledger row (`CreditEntry`) | 2 writes |
| Boost extend / take back | locked listing row; the end time is moved by the plan's hours, never before now | 2–3 writes |
| Simulator | orders as small objects in the cache (Redis), 1-day expiry | O(1) per call |
| Payment history | index `(user, -created_at)`, 50 rows | 1 query |
| Admin list | index `(status, -created_at)`, paged, `select_related(user)` | 2 queries per page |
| Summary | one aggregate `SELECT` with filtered `SUM`/`COUNT` | 1 query |
| Waiting-payment check | at most once every 20 s per payment (by `updated_at`) | 1 gateway call |

---

## 15. Edge cases

| Case | What happens |
|---|---|
| The website sends a different price | ignored; the price comes from settings |
| A buyer tries to boost, a farmer to buy a pack | `404 not_your_listing` / `403 buyers_only` |
| Staff or a guest start a checkout | `403` / `401` |
| A boost that breaks the rules (hidden listing, over 7 days ahead, same crop already boosted) | refused before paying |
| The listing is hidden while the farmer is paying | the payment is confirmed, then refunded at once, and the farmer is told |
| The listing or account is deleted before the payment arrives | refunded automatically |
| A forged or reused signature, or a signature for another payment | `400 bad_signature`, nothing given |
| Another user's order ID | `404` |
| The checkout reply and the webhook both arrive | given once |
| `payment.captured` and `order.paid` both arrive | given once |
| A webhook with the wrong amount | logged and ignored |
| A declined try, then a successful one in the same window | paid |
| The window is closed after paying | stays paid |
| The browser closes after paying | the webhook, or the next look at the payment, confirms it |
| A test order older than a day | `order_expired`: start again |
| Razorpay is down or refuses | `502` with Razorpay's message; no Payment is made for a failed order |
| Razorpay chosen without keys | `503 payments_unavailable`; pay buttons disabled; red note in the admin panel |
| A refund after the buyer used some credits | only the unused ones are taken back |
| A refund after the boost ended | the money goes back; no hours are taken |
| Refunding twice | `409 not_refundable` |
| Staff (not Super Admin) try to refund | `403` |
| 31 orders in an hour | `429`, "Too many payment attempts" |
| The account is deleted later | the payment stays, with the copied name and number |

---

## 16. Tests

`backend/payments/tests/test_payments.py`: **26 tests**, all passing. They use an in-memory cache. Razorpay is never called: `urllib.request.urlopen` is replaced by a fake that records the request.

**Simulator flow:**
1. The config gives prices from the settings.
2. The price always comes from the server; the amount is in paise for the gateway; name and phone are copied.
3. Who can buy what (unknown item, farmer buying a pack, buyer boosting, staff, guest).
4. Paying for a pack gives the credits **once**, also when the reply, the same reply again and the webhook all arrive. Staff are notified.
5. A wrong signature, or a signature for another payment, gives nothing.
6. Only my own orders (verify, pay, look, cancel).
7. A declined try then a retry; closing after paying keeps it paid.
8. A closed browser is caught up by checking the gateway (at most every 20 s).
9. Abandoned checkouts are shown as abandoned.

**Boosts:**
10. Paying for a boost: 30 hours, a boost run, staff notified.
11. Boost rules before paying (same crop, hidden listing, over 7 days, unknown plan).
12. A boost that cannot be given any more is refunded at once and the farmer is told.

**Refunds and admin:**
13. Refunding a pack takes back only the unused credits. Super Admins only, a reason is needed, an activity log entry and a notification are made, and refunding twice gives 409.
14. Refunding a boost ends it early.
15. Only paid payments can be refunded.
16. Admin list, filters, search, detail with credit entries, the summary, and no access for buyers.
17. A staff check confirms a paid order.
18. A deleted account keeps its payment.
19. The test-mode shortcuts also record payments and are refused when test mode is off.

**Razorpay (faked):**
20. An order is made on Razorpay with basic auth, INR and paise. The simulator's Pay is refused for Razorpay orders.
21. The checkout signature is checked with the key secret.
22. The webhook confirms a payment the browser never reported. It rejects a bad signature, ignores a wrong amount, and gives once for both events.
23. The webhook marks failed payments.
24. No keys means no checkout (503).
25. Razorpay errors are passed on (502 with Razorpay's message), and no Payment is left.

**Settings:**
26. The system checks warn about the simulator on a live site and about Razorpay without keys.

**Other tests:**
- `analytics/tests/test_analytics.py` gained a test: revenue is real payments for packs and boosts, less refunds; abandoned checkouts and test payments add nothing; the Revenue report lists payments.
- The pack, boost, notification and analytics tests that use the test-mode shortcuts pass unchanged.

**Full backend suite: 291 tests.** The only failures are the 4 known ones, which have nothing to do with this module:
- `adminpanel/tests/test_admin_api.py` (2);
- `listings/tests/test_impressions.py` (2).

`manage.py check` is clean. Frontend: `oxlint` clean, `vite build` OK.

**Browser check.** It used the production build on a temporary server, with a temporary Super Admin, staff member, buyer, farmer and listing, all removed afterwards. **26/26 checks passed**, with no page errors.

- **Buyer:**
  - The test note and the Test checkout with the amount and pack.
  - Decline keeps the window open; closing it says "Payment failed… No money was taken."
  - Escape cancels.
  - Pay adds 20 credits (also on the server).
  - The history shows Paid, Cancelled and Failed with the reason; also in Hindi, and the checkout in Marathi at phone width.
- **Farmer:** boost prices from the server; the checkout names the listing; paying boosts it for 30 hours.
- **Admin:**
  - The list shows all payments and the test-checkout note.
  - Staff see no Refund button.
  - The pack's detail shows +20 credits.
  - A Super Admin refunds the boost: the reason is asked for, the notice and status change, 30 hours are taken back and the listing is no longer boosted.
  - Plans shows boost prices; Revenue analytics shows net revenue, boosts and test value; the Revenue report lists the refunded boost and the pack.
- **Notification:** the farmer gets "Refund of ₹89 (test payment)".

---

## 17. Limits and next steps

- **Whole refunds only.** A refund gives back the full amount. Partial refunds (for example, only the unused credits) could be added later with the same gateway call and a smaller amount.
- **The gateway call is inside the refund's transaction.** If Razorpay refunds but saving then fails (very rare), the payment stays `paid` while the money went back. The refund ID is in Razorpay's dashboard, and a second refund is refused by Razorpay.
- **Prices are edited in settings**, not in the admin panel. An editable price table would need history, so old payments keep their price. They already do, because each payment stores its amount.
- **No invoices or GST receipts yet.** Razorpay sends its own receipt by email or SMS when the user gives them. A tax invoice (GSTIN, invoice numbers) is a separate step when the business is registered.
- **Abandoned checkouts are only shown**, never closed in the gateway. Razorpay orders expire on their own.
- **Real Razorpay is tested with a fake** in the test suite. The first real payment should be made with Razorpay test keys before switching to live keys (section 13).

---

## 18. Source — `backend/payments/flow.py` (giving once)

```python
def confirm(payment, payment_id, by):
    problem = None
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        if payment.status in (Payment.Status.PAID, Payment.Status.REFUNDED):
            return payment
        payment.payment_id, payment.status, payment.paid_at, payment.confirmed_by = payment_id, Payment.Status.PAID, timezone.now(), by
        payment.failure_reason = ''
        try:
            with transaction.atomic():
                payment.result = give(payment)
                payment.fulfilled_at = timezone.now()
        except boosting.BoostError as error:
            problem = error
        payment.save()
    if problem:
        return refund(payment, None, f'Refunded automatically: {problem.message}')
    tell_staff(payment)
    return payment
```

### The signature — `backend/payments/gateway.py`

```python
def sign(secret, message):
    """Razorpay's signature: hex HMAC-SHA256 of the message with the secret."""
    data = message if isinstance(message, bytes) else message.encode()
    return hmac.new(secret.encode(), data, hashlib.sha256).hexdigest()


def same(expected, given):
    return isinstance(given, str) and hmac.compare_digest(expected, given)

    # Razorpay.payment_ok
    return bool(self.key_secret) and same(sign(self.key_secret, f'{order_id}|{payment_id}'), signature)
```

### Refund — taking back what is left

```python
        taken = {}
        if payment.fulfilled_at and payment.kind == Payment.Kind.PACK and payment.user_id:
            user = locked_user(payment.user_id)
            credits = min(payment.result.get('credits', 0), user.contact_credits)
            if credits:
                change_credits(user.pk, -credits, CreditEntry.Reason.REFUND, payment=payment, note=f'Refund of the {payment.item} pack'[:200])
            taken = {'credits': credits}
        elif payment.fulfilled_at and payment.kind == Payment.Kind.BOOST and payment.listing_id:
            taken = {'hours': boosting.take_back(payment.listing_id, payment.result.get('hours', 0))}
```
