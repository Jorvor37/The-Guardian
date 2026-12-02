import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const mode = process.argv[2] ?? 'baseline';
if (!['baseline', 'candidate'].includes(mode)) throw new Error('Use mode: baseline or candidate.');

const base = new URL(process.env.GUARDIAN_TARGET_URL ?? 'http://target:3000');
if (base.protocol !== 'http:' || base.hostname !== 'target' || base.port !== '3000' || base.username || base.password) {
  throw new Error('This case is restricted to the pinned target service on the internal Docker network.');
}

async function post(path, body) {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  return { status: response.status, data };
}

const email = `guardian-${randomUUID()}@example.test`;
const password = `Guardian-${randomUUID()}!9`;
const registration = await post('/api/Users', { email, password, passwordRepeat: password });
assert.ok(registration.status >= 200 && registration.status < 300, `synthetic account registration failed (HTTP ${registration.status})`);

const validLogin = await post('/rest/user/login', { email, password });
assert.equal(validLogin.status, 200, `valid synthetic account login failed (HTTP ${validLogin.status})`);
assert.equal(typeof validLogin.data?.authentication?.token, 'string', 'valid login returned no authentication token');

const bypass = await post('/rest/user/login', { email: `${email}' -- `, password: 'Guardian-invalid-password' });
const returnedToken = typeof bypass.data?.authentication?.token === 'string' || typeof bypass.data?.data?.tmpToken === 'string';
if (mode === 'baseline') {
  assert.equal(bypass.status, 200, `expected the pinned baseline exploit to return HTTP 200, got ${bypass.status}`);
  assert.equal(returnedToken, true, 'baseline exploit returned no authentication token');
} else {
  assert.equal(bypass.status, 401, `candidate should reject the invalid-password exploit with HTTP 401, got ${bypass.status}`);
  assert.equal(returnedToken, false, 'candidate returned an authentication or second-factor token for the exploit');
}

process.stdout.write(JSON.stringify({
  caseId: 'juice-shop-login-sqli-01',
  mode,
  syntheticAccount: true,
  validLogin: 'passed',
  injectedLogin: mode === 'baseline' ? 'confirmed-vulnerable' : 'rejected',
  tokenValueRecorded: false
}) + '\n');
