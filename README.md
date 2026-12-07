# BookMyVenue — Full MVP

Django REST API backend + Next.js/Tailwind frontend, three roles (User, Venue
Owner, Admin), JWT auth + Google Sign-In, venue approval workflow, location
search, image uploads, and Stripe payments (Checkout + Connect payouts).

**Everything below has been tested end-to-end** before packaging — including
the duplicate-username bug fix, Stripe endpoints degrading gracefully without
keys configured, and a real image upload.

## What's included

```
bookmyvenue/
├── backend/     Django + DRF API (SQLite by default, Postgres-ready)
└── frontend/    Next.js 16 + Tailwind, TypeScript
```

**Backend apps:**
- `accounts` — custom User + roles, JWT login, Google Sign-In
- `venues` — approval workflow, image uploads, nearby search
- `bookings` — unique-slot booking, accept/decline/cancel
- `payments` — Stripe Checkout, Stripe Connect payouts, webhook, disputes
- `core` — shared permission classes

**Frontend pages:**
`/`, `/login` (+ Google button), `/register`, `/register-owner`,
`/dashboard` (User), `/owner/dashboard` (Venue Owner), `/admin/dashboard` (Admin)

## 1. Open in VS Code

Unzip this folder, then **File → Open Folder** → select `bookmyvenue/`.

## 2. Run the backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate        # macOS/Linux
venv\Scripts\activate            # Windows

pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

API live at **http://localhost:8000**. SQLite by default, zero setup.

### Switching to Postgres

Edit `backend/.env`:
```
DB_ENGINE=postgres
DB_NAME=bookmyvenue
DB_USER=postgres
DB_PASSWORD=your_password
DB_HOST=localhost
DB_PORT=5432
```
Install the driver and re-migrate:
```bash
pip install psycopg2-binary
python manage.py migrate
```

### Creating an Admin user

Admins never self-register through the public API — by design, so no
random visitor can grant themselves platform-wide control. Instead, use the
`create_admin` management command:

```bash
python manage.py create_admin
```


It'll interactively prompt for username, email, and password (hidden input,
confirmed twice), validate uniqueness and password strength, and reject bad
input with clear errors instead of a raw crash.

For scripts/CI, skip the prompts:
```bash
python manage.py create_admin --username admin1 --email admin@bookmyvenue.com --password "YourStrongPassword123!" --noinput
```

This is separate from Django's own `is_staff`/`createsuperuser` — see
section 8 below on that distinction.

## 3. Run the frontend

```bash
cd frontend
npm install
npm run dev
```
Live at **http://localhost:3000**.

## 4. Try the core flow

1. `/register-owner` — create a Venue Owner account.
2. Log in as owner → **Add venue** → submit (starts `PENDING`).
3. Log in as your Admin user → `/admin/dashboard` → **Pending approval** → Approve.
4. `/register` — create a regular User account.
5. Log in as User → **Browse venues** → Book the approved venue.
6. Log in as Owner → **Bookings** → Accept it (moves to `AWAITING_PAYMENT`).
7. Log in as User → **My bookings** → **Pay now** (see section 6 for enabling Stripe).

Every role boundary is enforced server-side (DRF permission classes), not
just hidden in the UI.

## 5. Location: venue pinning + "search near me"

No paid Google Maps key needed — uses the browser's free Geolocation API +
a Haversine distance filter on the backend.

- **Owner** — "Add venue" tab → **"Use my current location"** button.
- **User** — Browse tab → **"Search near me"** button → calls
  `GET /api/v1/venues/public/nearby/?lat=<lat>&lng=<lng>&radius_km=25`.

**Upgrading to full Google Maps** (interactive pin-drop, address autocomplete)
is a drop-in frontend swap later — add a billed Maps JS API + Places key,
replace the lat/lng inputs with `@vis.gl/react-google-maps`. The backend
endpoint doesn't need to change.

## 6. Stripe payments

Wired in for both the User payment flow and Owner payouts. **Without keys
configured, every Stripe endpoint returns a clear `501` instead of crashing**
— the rest of the app works fully either way.

**To enable it:**
1. Get test keys from https://dashboard.stripe.com/test/apikeys
2. Add to `backend/.env`:
   ```
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_PUBLISHABLE_KEY=pk_test_...
   ```
3. For webhooks (booking confirmation + dispute tracking), install the
   [Stripe CLI](https://stripe.com/docs/stripe-cli) and run:
   ```bash
   stripe listen --forward-to localhost:8000/api/v1/payments/webhook/
   ```
   Copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET` in `.env`.

**How the flow works:**
- User books a venue → `PENDING`
- Owner accepts → `AWAITING_PAYMENT`
- User clicks **Pay now** → redirected to Stripe Checkout
- On success, Stripe's webhook fires → booking flips to `CONFIRMED`
- Owner can click **"Set up payouts"** in their dashboard header → Stripe
  Connect Express onboarding, so they can actually receive money later
- If a customer disputes a charge, it shows up automatically in
  **Admin → Disputes**

## 7. Redis & Django Q (caching + background tasks)

**Wired in, but requires zero extra setup to run** — Django Q defaults to
using the database itself as its task broker (no Redis needed), and the
cache falls back to in-memory automatically.

To turn on real Redis (recommended before production, optional for local dev):
1. Run Redis locally (`docker run -p 6379:6379 -d redis` is the easiest way).
2. Set in `backend/.env`:
   ```
   REDIS_URL=redis://localhost:6379/0
   ```
3. Restart the server — caching and the task queue automatically switch to Redis.

**To actually run the background worker** (needed for any async tasks you add later):
```bash
python manage.py qcluster
```
Nothing currently requires this running for the MVP to work — it's there
and ready for when you add things like "send confirmation email after
booking" or "process a batch of payouts nightly."

## 8. Viewing the database

- **Easiest — Django Admin**: create a superuser (`python manage.py createsuperuser`),
  visit `http://127.0.0.1:8000/admin/`. Note: this is Django's *own* staff
  login system, separate from your app's User/Owner/Admin roles — see the
  distinction below.
- **Visual DB browser**: [DB Browser for SQLite](https://sqlitebrowser.org/)
  (or `pgAdmin` if using Postgres), or the "SQLite Viewer" VS Code extension.
- **Command line**:
  ```bash
  python manage.py shell -c "from apps.accounts.models import User; [print(u.username, u.role) for u in User.objects.all()]"
  ```

**Two separate "admin" concepts, easy to confuse:**
- Django's `is_staff`/`is_superuser` → only controls access to the `/admin/`
  developer GUI. Not seen by real end users.
- Your app's `role='ADMIN'` field → the actual product role, used at
  `localhost:3000/login` → `/admin/dashboard`. This is what matters for the
  real app.

## 9. Google Sign-In (User accounts only)

1. [Google Cloud Console](https://console.cloud.google.com/) → **Credentials**
   → **Create Client → Web application**.
2. Authorized JavaScript origin: `http://localhost:3000`.
3. Copy the Client ID into both:
   - `backend/.env`: `GOOGLE_CLIENT_ID=...`
   - `frontend/.env.local`: `NEXT_PUBLIC_GOOGLE_CLIENT_ID=...`
4. Restart both servers. The button appears automatically; hidden if blank.

## What's real vs. what's next

**Real and tested right now:**
- JWT auth, all 3 registration/login flows, with proper duplicate
  username/email validation (no more raw 500 crashes)
- Google Sign-In for Users
- Venue approval workflow, owner-scoped CRUD
- **Image uploads** for venues (owner-only, tested with a real PNG)
- **Location pinning + "search near me"** (Haversine, no paid API needed)
- Booking flow with a DB-level unique-slot constraint
- **Stripe Checkout** for booking payment, **Stripe Connect** for owner
  payouts, **webhook** handling for payment confirmation + disputes —
  all gracefully disabled (clear 501, not a crash) until you add real keys
- **Redis + Django Q** wired in with automatic fallback (DB broker, in-memory
  cache) so nothing extra to install for local dev

**Still to wire up if you want it:**
- Full Google Maps UI (optional upgrade — see section 5)
- Email notifications (e.g. "your booking was accepted") — natural fit for
  a Django Q task once you add an email backend
- `drf-spectacular` for auto-generated API docs

## Troubleshooting

- **CORS errors**: confirm `backend/.env` has
  `CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000`.
- **401s that don't refresh**: check `localStorage` in DevTools for
  `access_token` / `refresh_token`.
- **"relation does not exist" on Postgres**: re-run `python manage.py migrate`
  after switching `DB_ENGINE`.
- **Stripe endpoints return 501**: expected until you add
  `STRIPE_SECRET_KEY` — see section 6.

---

## Phase 1 MVP (new, self-contained)

`mvp/` contains the Phase 1 MVP as a standalone Next.js + SQLite product: guest and owner
accounts, moderated venue listings, search filters, three-slot availability, booking requests with
double-booking protection, owner accept/decline, reviews and admin moderation.

It is independent of the legacy `backend/` (Django) and `frontend/` (Next.js) code above, which
is left untouched.

```bash
cd mvp
npm install
npm run dev
```

See [`mvp/README.md`](mvp/README.md) for the full walkthrough, demo accounts and data model.
