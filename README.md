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

