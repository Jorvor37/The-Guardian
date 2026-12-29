const base = 'http://127.0.0.1:3000';
const email = 'guardian.functional@example.test';
const password = 'FunctionalPilot2026!';
const checks = [];
async function post(path, data) {
  return fetch(base + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
}
function record(name, response, passed) {
  checks.push({name, status: response.status, passed});
}
(async () => {
  const home = await fetch(base);
  record('Home page', home, home.ok && (await home.text()).includes('<app-root'));
  const registration = await post('/api/Users', {email, password, passwordRepeat: password});
  record('New test account', registration, registration.status === 201);
  const valid = await post('/rest/user/login', {email, password});
  const body = await valid.json();
  record('Correct credentials', valid, valid.ok && !!body.authentication?.token && body.authentication?.umail === email);
  const wrong = await post('/rest/user/login', {email, password: 'IncorrectPassword'});
  record('Incorrect password', wrong, wrong.status === 401 && !(await wrong.text()).includes('"token"'));
  const unknown = await post('/rest/user/login', {email: 'unregistered@example.test', password});
  record('Unknown account', unknown, unknown.status === 401 && !(await unknown.text()).includes('"token"'));
  console.log(JSON.stringify(checks));
})().catch(error => {console.error(error.message); process.exitCode = 1;});
