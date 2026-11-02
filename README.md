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
in the Supabase dashboard. There are no database migrations or access policies
in this repository yet; local configuration checks do not verify hosted keys,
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
`POST /api/alerts` and `POST /api/alerts/:alertId/accept` require
`Authorization: Bearer <DISPATCH_API_TOKEN>`. These are trusted backend endpoints;
user-facing clients need an authenticated backend that authorizes the hospital
or donor identity before calling them. The inbound endpoint requires the
separate `SMS_WEBHOOK_TOKEN`; live providers need a trusted adapter that validates
the provider signature, normalizes `{ from, text }`, and supplies that token.
Do not expose either token to clients. Unauthorized requests return 401.

Inbound replies use `YES <alert UUID> [ETA minutes]` or
`ACCEPT <alert UUID> [ETA minutes]` (optional `REF` prefix before the UUID).
Omitted ETA is recorded as 0. SMS instructions contain the alert UUID.

The server polls a durable SMS outbox every five seconds. Gateway acceptance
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
