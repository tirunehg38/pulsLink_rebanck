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
`supabaseAdmin` from `server/src/config/supabaseAdmin.js` with CommonJS `require`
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
