# Load testing the staff portal

Measures how many staff can sign in and use the portal at once. **Never run this against production.** It creates accounts, logs thousands of people in, and is designed to push the server until it slows down.

## 1. Prepare a staging copy

Give staging the same Render plan, instance count and database size as production, or the numbers won't carry over. On staging, set:

```
RATE_LIMIT_AUTH_PER_IP=100000     # the load generator is one IP; don't let the limiter block it
BCRYPT_ROUNDS=10
```

Create test staff and their credentials file. Run this on the staging server, for example from the Render shell:

```
php artisan loadtest:seed-staff 5000
# -> storage/app/loadtest-staff.csv  (service_no,password)
```

Copy `loadtest-staff.csv` next to `staff-login.k6.js`.

## 2. Run

Install k6 (https://k6.io/docs/get-started/installation/), then:

```
k6 run -e BASE_URL=https://<staging-api>/api/v1 -e CSV=./loadtest-staff.csv \
       -e PEAK_LOGINS_PER_SEC=10 -e RAMP=2m -e HOLD=5m staff-login.k6.js
```

Each virtual staff member logs in, opens the dashboard and session data, views their profile, documents and qualifications, then logs out, with a few seconds of reading between steps.

Raise `PEAK_LOGINS_PER_SEC` step by step: 5, 10, 20, 40. As a guide, 40,000 staff signing in over one hour averages 11 per second, and launch peaks are usually 3 to 5 times the average.

## 3. Read the results

The run fails if any of these is breached:

| Metric | Limit | Meaning when it fails |
|---|---|---|
| `http_req_duration p(95)` | < 1 s | Pages are slow under this load |
| `login_duration p(95)` | < 1.5 s | Logins queue: PHP workers or CPU are saturated |
| `http_req_failed` | < 1% | Errors (403s and other expected 4xx are excluded) |
| `throttled_429` | 0 | The rate limiter blocked real-looking users |
| `server_errors_5xx` | 0 | Something broke: check the Render logs |

While it runs, watch:
- **Render logs** for `server reached pm.max_children`. The startup line `PHP-FPM max_children N` shows the pool size.
- **Render metrics** for CPU (logins are CPU-heavy) and memory.
- **MySQL** CPU and connections (`SHOW STATUS LIKE 'Threads_connected'`).

## 4. Try the switches

Change one at a time on staging and re-run at the same rate to see what each one buys:

| Variable | Try | Effect |
|---|---|---|
| `DB_PERSISTENT` | `true` | Reuses database connections instead of reconnecting on every request |
| `CACHE_STORE`, `CACHE_LIMITER_STORE`, `QUEUE_CONNECTION` | `redis` (with `REDIS_URL`) | Moves cache, rate-limit counters and the queue off MySQL |
| `RUN_QUEUE_WORKER` | `false` (plus a separate worker service) | Frees web CPU from background jobs |
| `PHP_FPM_MAX_CHILDREN` | a number | Overrides the automatic worker count |

## 5. Clean up

```
php artisan loadtest:seed-staff --delete
```

This removes every `LOADTEST…` staff account and its tokens.
