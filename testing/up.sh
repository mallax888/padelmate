#!/usr/bin/env bash
# Start a full local copy of PadelTech for testing: a fresh Postgres database built from every update file in
# supabase/migrations, the real PostgREST in front of it, a small stand-in for Supabase's login service, and the
# app itself (production build) on http://localhost:3000. Test data: testing/db/seed.sql.
#   testing/up.sh            rebuild the database and the app, then start everything
#   testing/up.sh --no-build reuse the last app build
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); T="$ROOT/testing"; PG=/usr/lib/postgresql/16/bin; DATA=/tmp/padelmate-pg; PORT=5434
PSQL="psql -h /tmp -p $PORT -U postgres -q -v ON_ERROR_STOP=1"

# 1. Database: a new one every time, so every run starts from the same data.
fuser -k 3001/tcp 54321/tcp 12111/tcp >/dev/null 2>&1 || true  # anything left from an earlier run
if [ -d "$DATA" ]; then su postgres -c "$PG/pg_ctl -D $DATA stop -m fast" >/dev/null 2>&1 || true; rm -rf "$DATA"; fi
mkdir -p "$DATA" && chown postgres "$DATA"
su postgres -c "$PG/initdb -D $DATA -A trust >/dev/null && $PG/pg_ctl -D $DATA -o '-p $PORT -k /tmp -c listen_addresses=localhost' -l $DATA/log start >/dev/null"
for i in $(seq 1 20); do $PSQL -c 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done
$PSQL -c "create database padel"; $PSQL -d padel -f "$T/db/shim.sql" >/dev/null
M="$ROOT/supabase/migrations"; apply() { $PSQL -d padel -f "$1" >/dev/null 2>&1 || { echo "Update failed: $(basename "$1")"; $PSQL -d padel -f "$1" 2>&1 | grep ERROR | head -3; exit 1; }; }
# 001 and 002 first, then the columns that were added by hand on the live database, then 018 (it documents tables
# that earlier files already refer to), then everything else in order.
apply "$M/001_initial_schema.sql"; apply "$M"/002_*.sql; $PSQL -d padel -f "$T/db/handmade.sql" >/dev/null 2>&1; apply "$M"/018_*.sql
for f in "$M"/0*.sql; do case $(basename "$f") in 001_*|002_*|018_*) ;; *) apply "$f";; esac; done
$PSQL -d padel -f "$T/db/seed.sql" >/dev/null || { echo "Test data failed to load"; exit 1; }
$PSQL -d padel -f "$T/db/extra-clubs.sql" >/dev/null || { echo "Extra clubs failed to load"; exit 1; }
echo "Database: $(ls "$M"/0*.sql | wc -l) updates applied, test data loaded"

# 2. PostgREST (downloaded once), the login stand-in and the Stripe Checkout stand-in.
if [ ! -x /tmp/postgrest ]; then curl -sSL https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz | tar xJ -C /tmp; fi
cat > /tmp/padelmate-pgrst.conf <<CONF
db-uri = "postgres://authenticator:pw@localhost:$PORT/padel"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "test-secret-test-secret-test-secret-123456"
server-port = 3001
db-max-rows = 1000
CONF
(setsid nohup /tmp/postgrest /tmp/padelmate-pgrst.conf > /tmp/padelmate-pgrst.log 2>&1 &)
(setsid nohup node "$T/stub.mjs" > /tmp/padelmate-stub.log 2>&1 &)
(setsid nohup node "$T/stripe-stub.mjs" > /tmp/padelmate-stripe.log 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null "http://localhost:54321/rest/v1/" && break; sleep 0.5; done

# 3. The app, pointed at the local copy.
eval "$(node "$T/keys.mjs")"
cat > "$ROOT/.env.local" <<ENV
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SERVICE
NEXT_PUBLIC_APP_URL=http://localhost:3000
STRIPE_SECRET_KEY=sk_test_dummy
STRIPE_API_HOST=localhost
STRIPE_API_PORT=12111
STRIPE_WEBHOOK_SECRET=whsec_test_padelmate
NEXT_PUBLIC_GOOGLE_SIGNIN=on
NEXT_PUBLIC_APPLE_SIGNIN=on
RESEND_API_KEY=re_dummy
SMS_PROVIDER=log
CRON_SECRET=cron_test_padelmate
PLATFORM_ADMIN_EMAILS=owner@test.nz
EMAIL_OUTBOX_DIR=/tmp/padelmate-outbox
OPEN_METEO_URL=http://127.0.0.1:54399
WEATHER_CACHE_SECONDS=0
ENV
fuser -k 3000/tcp >/dev/null 2>&1 || true
cd "$ROOT"
if [ "${1:-}" != "--no-build" ]; then npx next build > /tmp/padelmate-build.log 2>&1 || { tail -30 /tmp/padelmate-build.log; exit 1; }; fi
(setsid nohup npx next start -p 3000 > /tmp/padelmate-app.log 2>&1 &)
for i in $(seq 1 60); do curl -s -o /dev/null http://localhost:3000/auth/login && break; sleep 1; done
echo "App: http://localhost:3000  (logins: owner@ desk@ alice@ ben@ cara@test.nz, password pw12345678)"
