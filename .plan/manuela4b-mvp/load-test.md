# Load check (todo P12.5) — 2026-11-10

Staging, web on 4 cluster workers (D23), 50 virtual users: 25 officers cycling dashboard → directory → reports and 25 residents on `/home`, 3–7 s between page views, compressed responses.

## Runs

| Where k6 ran | Arrival | Dashboard p50 | p90 | p95 | Errors |
| --- | --- | --- | --- | --- | --- |
| Inside the Hetzner datacenter (temporary Coolify app) | ramp to 50 users over 30 s | 0.30 s | 0.38 s | **0.41 s** | 0 |
| Inside the datacenter | all 50 users in the same second | 0.31 s | 0.42 s | 3.1 s | 0 |
| From the Philippines (laptop) | all 50 users in the same second | 1.06 s | 1.64 s | 3.8 s | 0 |

- The target (dashboard p95 under 1 s, no errors) is met when users arrive over 30 seconds.
- When all 25 officers open the dashboard in the same second, the first wave queues on the database for about 3 s. After that, responses stay under 0.6 s.
- From the Philippines, about 0.25 s of round trip plus the transfer adds roughly 0.7 s to every page. Hosting production nearer the Philippines removes most of that (see P1.1).

## Summary of the passing run

```text
█ THRESHOLDS 

    http_req_duration{page:dashboard}
    ✓ 'p(95)<1000' p(95)=413.2ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.00%


  █ TOTAL RESULTS 

    checks_total.......: 1627    8.239214/s
    checks_succeeded...: 100.00% 1627 out of 1627
    checks_failed......: 0.00%   0 out of 1627

    ✓ home 200
    ✓ dashboard 200
    ✓ directory 200
    ✓ reports 200

    HTTP
    http_req_duration..............: avg=266.49ms med=265.62ms p(90)=353.88ms p(95)=392.36ms max=577.06ms
      { expected_response:true }...: avg=266.49ms med=265.62ms p(90)=353.88ms p(95)=392.36ms max=577.06ms
      { page:dashboard }...........: avg=315.28ms med=303.79ms p(90)=383.15ms p(95)=413.2ms  max=577.06ms
    http_req_failed................: 0.00%  0 out of 1629
    http_reqs......................: 1629   8.249342/s

    EXECUTION
    iteration_duration.............: avg=7.84s    med=5.77s    p(90)=16.38s   p(95)=17.5s    max=21.21s  
    iterations.....................: 1083   5.484369/s
    vus............................: 1      min=0         max=50
    vus_max........................: 50     min=50        max=50

    NETWORK
    data_received..................: 77 MB  392 kB/s
    data_sent......................: 1.1 MB 5.3 kB/s
```

## Script

The image is built from the Dockerfile below as a temporary Coolify application with no domain, then deleted. The logins come from runtime variables (`SB_URL`, `WEB`, `ANON`, `OFFICER_EMAIL`, `OFFICER_PW`, `RESIDENT_EMAIL`, `RESIDENT_PW`). Never put their values in this file.

```dockerfile
# syntax=docker/dockerfile:1.7
# Temporary in-datacenter load test for todo P12.5. Runs once, prints the summary, then idles.
FROM grafana/k6:latest
COPY <<'EOF' /load.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import encoding from 'k6/encoding';

const SB = __ENV.SB_URL;
const WEB = __ENV.WEB;
const COOKIE = 'sb-api-manuela4b-auth-token';

function login(email, password) {
  const r = http.post(`${SB}/auth/v1/token?grant_type=password`, JSON.stringify({ email, password }), {
    headers: { apikey: __ENV.ANON, 'Content-Type': 'application/json' },
  });
  if (r.status !== 200) throw new Error(`login ${email}: ${r.status}`);
  const value = 'base64-' + encoding.b64encode(r.body, 'rawurl');
  if (value.length <= 3180) return `${COOKIE}=${value}`;
  const parts = [];
  for (let i = 0; i * 3180 < value.length; i++) parts.push(`${COOKIE}.${i}=${value.slice(i * 3180, (i + 1) * 3180)}`);
  return parts.join('; ');
}

export const options = {
  scenarios: {
    officers: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '30s', target: 25 }, { duration: '2m30s', target: 25 }], exec: 'officer' },
    residents: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '30s', target: 25 }, { duration: '2m30s', target: 25 }], exec: 'resident' },
  },
  thresholds: {
    'http_req_duration{page:dashboard}': ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export function setup() {
  return { officer: login(__ENV.OFFICER_EMAIL, __ENV.OFFICER_PW), resident: login(__ENV.RESIDENT_EMAIL, __ENV.RESIDENT_PW) };
}

const get = (path, cookie, page) => {
  const r = http.get(`${WEB}${path}`, { headers: { Cookie: cookie, 'Accept-Encoding': 'gzip, br' }, redirects: 0, tags: { page } });
  check(r, { [`${page} 200`]: (x) => x.status === 200 });
  sleep(3 + Math.random() * 4);
};

export function officer(s) {
  get('/admin', s.officer, 'dashboard');
  get('/admin/homeowners', s.officer, 'directory');
  get('/admin/reports', s.officer, 'reports');
}

export function resident(s) {
  get('/home', s.resident, 'home');
}
EOF
ENTRYPOINT ["sh", "-c", "k6 run --quiet /load.js; echo LOADTEST-DONE; sleep 86400"]
```
