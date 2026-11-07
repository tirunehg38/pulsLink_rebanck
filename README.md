# PulseLink

## Supabase setup

Copy `server/.env.example` to `server/.env` and `client/.env.example` to
`client/.env.local`, then replace the example values with keys from your
Supabase project's Settings > API Keys. Existing local credentials are already
configured; do not overwrite them when updating the project.

Use the same project URL in both files. The browser uses a publishable key
(`sb_publishable_...`); the server uses a secret key (`sb_secret_...`). Never put
a secret key in a `VITE_` variable: Vite includes those values in browser code.
Local environment files are ignored by Git. Set the same variables in your
deployment environment; server environment variables take precedence over `.env`.

Run `npm run dev:server` and `npm run dev:client` in separate terminals.
`CLIENT_ORIGIN` on the server must match the browser's origin (locally,
`http://localhost:5173`). Restart the relevant dev server after changing its
environment file.

The server initializes and validates its admin client at startup. Import
`supabaseAdmin` from `server/src/config/supabaseAdmin.js` with ES module `import`
in server code. Browser code can import `supabase` from
`client/src/lib/supabase.js`. The starter screen does not yet use that client.

Before adding tables or authentication flows, configure Row Level Security and
policies for browser access, and set the Auth Site URL and allowed redirect URLs
in the Supabase dashboard. Local configuration checks do not verify hosted keys,
schema, policies, or dashboard settings.

Validation: `npm run build --prefix client` and `npm run lint --prefix client`.
# pulsLink_rebanck
# pulsLink_rebanck


## Emergency dispatch

Apply `server/migrations/001_emergency_dispatch.sql` using the Supabase SQL editor
before running the server. This baseline defines the schema and RPC signatures;
review it against existing tables first (`CREATE TABLE IF NOT EXISTS` does not
upgrade existing columns). PostGIS must be installed in `public`, or its types
and functions must be schema-qualified for your installation. Seed profiles,
hospitals, stock and donors; locations are WGS84 geography points. Phone numbers
must be unique E.164 values. Urgency accepts low, medium, high or critical.

Configure the server-only environment variables in `server/.env.example`.
Client API requests use `Authorization: Bearer <supabase_access_token>`.
`POST /api/alerts` requires hospital_staff or admin; requestedBy comes from the
verified user, and staff dispatches always use their assigned hospital. Admins
supply hospitalId in the body. `POST /api/alerts/:alertId/accept` requires a donor
and resolves the donor from the authenticated profile (body: `{ etaMinutes }`).
The inbound SMS endpoint still requires the server-only `SMS_WEBHOOK_TOKEN`;
provider adapters must validate provider signatures before forwarding requests.

Apply `server/migrations/003_auth_rbac.sql` after the baseline to add roles,
staff assignments, the phone alias and hospital verification state. It is an
additive upgrade for the checked-in baseline; review it against an existing
hosted schema first. Profile IDs must match Supabase Auth user IDs. Provision
profiles and assign privileged roles/staff memberships through trusted admin
tooling. Existing seeded profiles are not automatically Auth accounts.

`PUT /api/hospitals/:id/stock` accepts `{ bloodType, unitsAvailable }` for the
assigned staff hospital or any hospital for admins. `POST /api/hospitals` accepts
`{ name, latitude, longitude }`, and `PATCH /api/hospitals/:id/verify` marks a
hospital verified; both require admin. Donors can update their own location with
`PATCH /api/donors/me/location` (`{ latitude, longitude }`), update availability
with `PATCH /api/donors/me/availability` (`{ available: boolean }`), and retrieve
response history with `GET /api/donors/me/history`. These routes resolve donors
by `donors.profile_id = req.user.id`, using the existing schema relationship.

Inbound replies use `YES <alert UUID> [ETA minutes]` or
`ACCEPT <alert UUID> [ETA minutes]` (optional `REF` prefix before the UUID).
Omitted ETA is recorded as 0. SMS instructions contain the alert UUID.

The server polls a durable SMS outbox five seconds after each completed pass.
Queue failures back off for 5, 10, 20, 40, then 60 seconds, resetting after a
successful pass. Missing outbox tables or RPCs produce one migration warning
and are checked once a minute until recovery. Gateway acceptance
creates a `sent` log; it does not prove handset delivery. Jobs retry up to ten
times; monitor failed jobs and requeue after resolving the provider issue.
Delivery is at least once: a crash after provider acceptance but before logging
can cause a duplicate. Mock mode performs no delivery and is blocked in production.
The worker must run continuously; an ephemeral deployment needs a separate worker
calling `drainSmsQueue`. Acceptance queues resolution messages transactionally,
including recipients whose initial SMS may still be in flight.

Tier 1 identifies stock within 15 km and records the requested transfer as
fulfilled; it does not reserve inventory or execute transport. Acceptance closes
the entire alert on the first eligible donor, including multi-unit requests, as
specified. It records today's donation date at acceptance, rather than clinical
confirmation. Spatial matching enforces availability and the 90-day cooldown;
it is not a clinical eligibility assessment.

Run `npm test --prefix server`. These local tests cover compatibility, route
loading, authentication and validation. Database migration, spatial results,
transaction rollback, concurrent acceptance and live gateway delivery require
integration testing against a configured Supabase project before deployment.

## Real-Time Socket.io & Extended API Lifecycle

Apply `server/migrations/006_alert_lifecycle_and_confirmation.sql` and
`server/migrations/007_profiles_and_staff_management.sql` in your Supabase SQL editor.

### Real-Time Socket.io Events
Clients connect via Socket.io to the server. Rooms available:
- `hospital:<hospitalId>` (joins via `socket.emit('join:hospital', hospitalId)`)
- `alert:<alertId>` (joins via `socket.emit('join:alert', alertId)`)
- `donor:<donorId>` (joins via `socket.emit('join:donor', donorId)`)

Broadcasted events:
- `alert:created` — Emitted when a new emergency alert is dispatched.
- `alert:accepted` — Emitted when a donor accepts an alert with ETA.
- `alert:cancelled` — Emitted when an alert is cancelled.
- `alert:fulfilled` — Emitted when an alert has all requested units fulfilled.
- `stock:updated` — Emitted when hospital inventory is updated or reserved.
- `donation:confirmed` — Emitted upon clinical verification at the hospital.
- `donor:no_show` — Emitted when an accepted donor fails to show up.

### New API Endpoints
- **Hospitals:**
  - `GET /api/hospitals`: Public list with optional spatial query (`?lat=&lng=&radius=&verified=true`).
  - `GET /api/hospitals/:id`: Hospital profile with current blood stock breakdown.
  - `PATCH /api/hospitals/:id`: Update hospital name/coordinates (assigned staff or admin).
- **Alert Lifecycle:**
  - `GET /api/alerts`: List alerts with filtering (`?hospitalId=&status=&urgency=&active=true`).
  - `GET /api/alerts/:alertId`: View full alert details including donor responses and ETAs.
  - `PATCH /api/alerts/:alertId/cancel`: Cancel an active alert and cancel pending outbox SMS.
- **Clinical Confirmation:**
  - `POST /api/alerts/:alertId/confirm-donation`: Hospital staff verifies physical donation (`{ donorId, unitsDonated }`), applying 90-day cooldown and incrementing inventory.
  - `POST /api/alerts/:alertId/no-show`: Mark donor no-show (`{ donorId, reason }`), restoring availability and reopening alert if needed.
- **Profiles & Admin:**
  - `GET /api/profiles/me`: View authenticated user profile with donor or staff assignment.
  - `PATCH /api/profiles/me`: Update name or E.164 phone number.
  - `GET /api/admin/staff`: List hospital staff members (admin only).
  - `POST /api/admin/staff`: Assign user as staff to a hospital (admin only).
  - `DELETE /api/admin/staff/:userId`: Remove hospital staff assignment (admin only).


## Authentication, Safe Profile Provisioning & RBAC Architecture

Apply `server/migrations/008_auth_provisioning.sql` in your Supabase SQL editor. This additive migration:
- Reconciles existing seed profiles with `auth.users` before enforcing the foreign key constraint.
- Drops the `NOT NULL` restriction on `profiles.phone_number` to allow signup before donor onboarding.
- Creates `public.staff_invitations` and `public.auth_audit_logs` with strict Row-Level Security.
- Installs the scoped `SECURITY DEFINER` trigger `handle_new_user()` on `auth.users` insert, creating a `public.profiles` entry with `role = 'donor'` while rejecting any client-supplied role metadata.

### Supabase Environment Configuration
Configure separate development and production projects in Supabase:
- **Authentication:** Enable Email/Password authentication.
- **Email Confirmation:** Enforce "Confirm email" for user registration.
- **Site URL & Redirects:**
  - Site URL: Production URL or `http://localhost:5173`
  - Allowed Redirect URLs:
    - `http://localhost:5173/auth/callback`
    - `http://localhost:5173/reset-password`
    - `https://<production-domain>/auth/callback`
    - `https://<production-domain>/reset-password`
- **Custom SMTP:** Configure custom SMTP provider (e.g., SendGrid, Resend, Amazon SES) for production confirmation, invitation, and recovery emails.
- **Port Alignment:** The client and server both default to port `5000` (`VITE_SERVER_URL=http://localhost:5000`, `PORT=5000`).

### Administrator Bootstrap
Bootstrap the initial administrator using the trusted server script:
```bash
cd server
npm run bootstrap:admin <admin-email> [password] [fullName]
# Example:
npm run bootstrap:admin admin@pulselink.org SecurePass2026! "PulseLink Lead Admin"
```
This script checks existing auth users, creates the account if needed, elevates the profile to `admin`, and writes an entry to `auth_audit_logs`.

### Protected Navigation & Role Access
| Role | Default Route | Permitted Scope |
|---|---|---|
| Donor | `/donor` | View personal cooldown window, donation log, update location/availability, and accept incoming emergency alerts. Redirects to `/onboarding/donor` if blood type is unconfigured. |
| Hospital Staff | `/hospital` | Assigned hospital command dashboard, 8-group blood matrix, emergency dispatches, and clinical arrival verification. If unassigned, redirected to `/access-denied`. |
| Admin | `/admin` | Hospital directory management, staff assignments, administrative staff invitations (`POST /api/admin/staff/invite`), and cross-facility command telemetry. |

### Staff Invitations Flow
1. Admin enters clinician email, full name, assigned hospital, and role in `/admin` or sends `POST /api/admin/staff/invite`.
2. Supabase Admin API dispatches an invitation email; the server stores the pending assignment in `staff_invitations` and records an audit log.
3. The invitee clicks the invitation link, sets their password on `/reset-password`, and signs in.
4. On `/api/profiles/me`, the server detects the pending invitation, applies the atomic hospital assignment via `assign_hospital_staff`, marks the invitation as accepted, and updates `auth_audit_logs`.

### Real-Time Socket.IO Authorization
WebSocket connections authenticate via Supabase Auth JWT token (`auth: { token }` or Bearer header):
- Hospital staff can only subscribe to their own facility room (`hospital:<assignedHospitalId>`). Unauthorized joins are rejected with `subscription:denied`.
- Donors can only subscribe to their own private room (`donor:<ownDonorId>`).
- Sensitive event broadcasts (e.g. `donor:no_show`, `stock:updated`, `donation:confirmed`) are scoped strictly to authorized facility, alert, and admin rooms.

### Donor portal pages

Apply `server/migrations/009_donor_portal.sql` after migrations 001–008 in the
Supabase SQL editor, then restart the API. This migration adds donor-owned
appointments, screening submissions, preferences, and account deletion requests.
It also adds an atomic booking RPC and enforces location and SMS opt-outs. The
migration is additive; do not rerun the destructive baseline migration on an
existing database.

The donor portal uses a shared layout with these React Router URLs:

| Page | URL |
| --- | --- |
| Overview | `/donor` |
| Emergency Alerts | `/donor/emergency` |
| Appointments | `/donor/appointments` |
| Find Hospitals | `/donor/hospitals` |
| Donation History | `/donor/history` |
| Health Screening | `/donor/health` |
| My Profile | `/donor/profile` |
| Settings | `/donor/settings` |

All pages use authenticated API records, without sample donor records. Emergency
requests are limited to dispatch matches for the current donor. Donation totals
and downloadable text certificates come only from hospital-confirmed responses.
Bookings record a donor's intended visit to a verified hospital; one upcoming
booking per donor is allowed, and a booking cannot precede their recovery date.
There is no hospital capacity or operating-hours calendar yet.

Screening answers are saved as pending staff review and never automatically
clear a donor. SMS opt-outs suppress queued and newly queued messages. Email
preferences are stored for a future email delivery integration. Account deletion
requests are stored for administrative review; they do not delete accounts
automatically. Location opt-out clears stored matching coordinates. Password
reset uses Supabase Auth and its configured redirect allowlist.

For production hosting, serve the client entry point for `/donor/*` paths so
page refreshes and direct links resolve through React Router.
