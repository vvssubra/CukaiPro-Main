# Seed data — isolated QA only

**Stop: never seed or reset a hosted, shared, or production CukaiPro database.** The old
organization-wide cleanup was unsafe: it could also select real records. There is
no seed-delete procedure. Do not use previously copied reset commands.

## Prepare a disposable environment

1. Start a fresh, isolated local Supabase database with the complete CukaiPro
   schema, including the project's required base schema and migrations. The
   default local endpoints are `127.0.0.1:54321` (API) and `127.0.0.1:54322`
   (database). No port forwards, tunnels, proxies to hosted projects, production
   dumps, customer credentials, or connected payment/e-invoice services.
2. Start a fresh local Vite server at `http://127.0.0.1:3000` with
   `VITE_SUPABASE_URL=http://127.0.0.1:54321` and the local Supabase anon key.
   Shut down any prior app server first. Verify the browser is using the local API.
3. Create a fictional local QA account (e.g. `qa@example.com`) and a new, empty
   organization named exactly **CukaiPro QA Disposable**. Complete onboarding
   if needed using fictional data. Copy its exact UUID from the local UI or
   local database; do not select the newest organization by timestamp.
4. Use the local PostgreSQL client (`psql`). Check the local environment and
   enter only its password if prompted. From the repo root:

   ```bash
   bash scripts/seed-local-qa.sh --disposable-local <QA-organization-UUID>
   ```

   The runner fixes the connection to the local Supabase database. The SQL script
   requires explicit QA parameters, the exact disposable organization name and an
   empty tenant. It runs in one transaction; any failure rolls back. It never
   deletes records. Do not paste it into a hosted SQL Editor or bypass a guard.
   If base migrations are unavailable, stop and obtain a synthetic schema baseline,
   not production data. If accounting has already been initialized, create a fresh
   disposable environment rather than suppressing the guard.

## Verify and run local E2E

Review the dashboard, deductions, invoices, SST, EA forms, quotations, credit
notes and reports in the local app. Accounting fixtures are inserted only if
the accounting tables exist. All amounts and identifiers are fictional; never
submit them to LHDN, send invitations or messages, or make payments.

Authenticated Playwright tests are explicitly opt-in. With the fresh local
app already running, set the local-only variables (do not commit a password):

```bash
export E2E_QA_LOCAL=1
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000
export VITE_SUPABASE_URL=http://127.0.0.1:54321
export E2E_QA_ORG_ID=<QA-organization-UUID>
export E2E_LOGIN_EMAIL=qa@example.com
# Provide E2E_LOGIN_PASSWORD in your local shell.
npx playwright test tests/e2e/seed-data-features.spec.js --project=chromium
```

The authenticated suite checks configuration before login, blocks external
browser requests, and checks the active organization before a contact insert.
Only a single matching fictional contact payload for that tenant is permitted;
other write routes are blocked. A localhost frontend alone is not sufficient.
If the guards fail, stop rather than weakening them. For live smoke tests, limit
checks to public page availability/navigation without logging in, forms,
transactions, payments, or submissions.

## Reset / repeat

There is deliberately **no organization-scoped DELETE**. To start over, create a
brand-new empty disposable local QA environment (or new empty disposable tenant
in the isolated local instance). If the tenant has non-fixture data, leave it
untouched. Do not reset a shared instance, do not infer fixtures from a name or
organization ID, and do not apply a production backup to QA. If the old unsafe
reset was ever used on a live database, stop further writes and have the
database owner review audit/backup evidence and recovery options.
