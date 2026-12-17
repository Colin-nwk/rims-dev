// Load test: staff signing in to the portal and opening their pages.
// Run against a STAGING copy only. See scripts/loadtest/README.md.
//
//   k6 run -e BASE_URL=https://staging-api.example.com/api/v1 \
//          -e CSV=./loadtest-staff.csv -e PEAK_LOGINS_PER_SEC=20 staff-login.k6.js

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '');
const PEAK = Number(__ENV.PEAK_LOGINS_PER_SEC || 10);
const RAMP = __ENV.RAMP || '2m';
const HOLD = __ENV.HOLD || '5m';

const staff = new SharedArray('staff', () =>
  open(__ENV.CSV || './loadtest-staff.csv')
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(','))
    .filter((cols) => cols.length >= 2 && cols[0])
    .map(([serviceNo, password]) => ({ serviceNo, password })),
);

const throttled = new Counter('throttled_429');
const serverErrors = new Counter('server_errors_5xx');
const loginDuration = new Trend('login_duration', true);

// 4xx answers such as 403 (no permission for a page) are normal app behaviour, not failures.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 428 }, { min: 430, max: 499 }));

export const options = {
  scenarios: {
    staff_sign_in: {
      executor: 'ramping-arrival-rate',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: Math.max(50, PEAK * 10),
      maxVUs: Math.max(200, PEAK * 40),
      stages: [
        { target: PEAK, duration: RAMP },
        { target: PEAK, duration: HOLD },
        { target: 0, duration: '1m' },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
    login_duration: ['p(95)<1500'],
    throttled_429: ['count<1'],
    server_errors_5xx: ['count<1'],
  },
};

function track(response) {
  if (response.status === 429) throttled.add(1);
  if (response.status >= 500) serverErrors.add(1);
  return response;
}

export default function () {
  const account = staff[exec.scenario.iterationInTest % staff.length];
  const jsonHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };

  let token;
  let staffId;

  group('login', () => {
    const response = track(
      http.post(`${BASE_URL}/staff/login`, JSON.stringify({ service_no: account.serviceNo, password: account.password }), {
        headers: jsonHeaders,
        tags: { name: 'POST /staff/login' },
      }),
    );
    loginDuration.add(response.timings.duration);

    const ok = check(response, { 'login 200': (r) => r.status === 200 });
    if (ok) {
      token = response.json('data.access_token');
      staffId = response.json('data.user.id');
    }
  });

  if (!token) {
    return;
  }

  const auth = { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } };
  sleep(1 + Math.random() * 2);

  group('portal pages', () => {
    const responses = http.batch([
      ['GET', `${BASE_URL}/auth/session`, null, { ...auth, tags: { name: 'GET /auth/session' } }],
      ['GET', `${BASE_URL}/dashboard`, null, { ...auth, tags: { name: 'GET /dashboard' } }],
      ['GET', `${BASE_URL}/generic-data`, null, { ...auth, tags: { name: 'GET /generic-data' } }],
    ]);
    responses.forEach(track);
    check(responses[0], { 'session 200': (r) => r.status === 200 });
  });

  sleep(2 + Math.random() * 3);

  group('profile', () => {
    track(http.get(`${BASE_URL}/staff/${staffId}`, { ...auth, tags: { name: 'GET /staff/{id}' } }));
    track(http.get(`${BASE_URL}/staff-documents`, { ...auth, tags: { name: 'GET /staff-documents' } }));
    track(http.get(`${BASE_URL}/staff-education`, { ...auth, tags: { name: 'GET /staff-education' } }));
  });

  sleep(2 + Math.random() * 3);

  track(http.post(`${BASE_URL}/logout`, null, { ...auth, tags: { name: 'POST /logout' } }));
}
