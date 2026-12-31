import { verifyCodex,codexModels } from './workflow/codex-text.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { framework,image as pilotImage } from './workflow/engine.mjs';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root = dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.GUARDIAN_DATA_DIR ? resolve(process.env.GUARDIAN_DATA_DIR) : join(root, '.guardian-data');
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, 'guardian.sqlite'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
if (Number(db.prepare('PRAGMA user_version').get().user_version) < 1) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(readFileSync(join(root, 'migrations', '001-initial.sql'), 'utf8'));
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}
if (Number(db.prepare('PRAGMA user_version').get().user_version) < 2) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(readFileSync(join(root, 'migrations', '002-prompt-revisions.sql'), 'utf8'));
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}
if (Number(db.prepare('PRAGMA user_version').get().user_version) < 3) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(readFileSync(join(root, 'migrations', '003-token-meter.sql'), 'utf8'));
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

const profile = JSON.parse(readFileSync(join(root, 'profiles', 'juice-shop-v20.2.0.json'), 'utf8'));
const pilotDefaults = JSON.parse(readFileSync(join(root, 'profiles', 'pilot-defaults.json'), 'utf8'));
const requestedModelIds = ['gpt-6-astra', 'gpt-6-luna', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'Qwen/Qwen2.5-14B-Instruct', 'Qwen/Qwen2.5-Coder-14B-Instruct', 'Qwen3-30B-A3B'];
const qwenProfileTags = {
  'Qwen/Qwen2.5-14B-Instruct': 'qwen2.5:14b-instruct-q4_K_M',
  'Qwen/Qwen2.5-Coder-14B-Instruct': 'qwen2.5-coder:14b-instruct-q4_K_M',
  'Qwen3-30B-A3B': 'qwen3:30b-a3b-q4_K_M'
};
const tokenMeterCommit = '4a21f28f74092f3113a5e2d0a01fa38565db823c';
const tokenMeterPython = join(root, 'runtime', 'python', 'python.exe');
const tokenMeterWorker = join(root, 'integrations', 'tokenmeter', 'worker.py');
const tokenMeterFixture = join(root, 'integrations', 'tokenmeter', 'upstream', 'local_test_server.py');
const tokenMeterLedger = join(dataDir, 'tokenmeter-ledger.sqlite');
const defaultInstruction = 'Repair the confirmed issue while preserving all stated requirements. Do not change tests, protected policy, or evaluation limits.';
const active = new Map();
const tokenMeterChildren = new Set();
let tokenMeterTestActive = false;
let pumping = false;
let shuttingDown = false;
let workerPromise = Promise.resolve();
const now = () => new Date().toISOString();
const json = (res, status, value) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
};
const allRuns = () => db.prepare('SELECT * FROM runs ORDER BY created_at DESC').all().map(decodeRun);
function decodeRun(row) {
  return { ...row, config: JSON.parse(row.config) };
}
function addEvent(runId, type, message, detail = null) {
  const createdAt = now();
  const result = db.prepare('INSERT INTO events(run_id,type,message,detail,created_at) VALUES(?,?,?,?,?)')
    .run(runId, type, message, detail, createdAt);
  const event = { seq: Number(result.lastInsertRowid), runId, type, message, detail, createdAt };
  for (const client of streams.get(runId) ?? []) {
    if (event.seq <= client.lastSeq) continue;
    client.res.write(`id: ${event.seq}\nevent: activity\ndata: ${JSON.stringify(event)}\n\n`);
    client.lastSeq = event.seq;
  }
  return event;
}
const streams = new Map();
const hasCredential = text => /\b(?:api[_-]?key|access[_-]?token|token|password|secret(?:[_-]?(?:access[_-]?)?key)?|client[_-]?secret|authorization|credential|private[_-]?key)\s*[:=]\s*\S+|\bBearer\s+[A-Za-z0-9._~+\/-]{12,}|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})/i.test(text);
const currentPromptRevision = () => db.prepare('SELECT * FROM prompt_revisions ORDER BY revision DESC LIMIT 1').get();
for (const stale of db.prepare("SELECT id FROM runs WHERE status IN ('queued','running')").all()) {
  db.prepare('UPDATE runs SET status=?,updated_at=?,stopping_reason=? WHERE id=?')
    .run('interrupted', now(), 'Guardian restarted before this job completed.', stale.id);
  addEvent(stale.id, 'interrupted', 'Run marked interrupted during startup recovery.', 'No automatic restart was attempted.');
}
db.prepare("UPDATE token_meter_tests SET status='interrupted',finished_at=?,error=? WHERE status='running'")
  .run(now(), 'Guardian restarted before the synthetic token-meter check completed.');

function findExe(name) {
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    for (const ext of extensions) {
      const candidate = join(dir, name + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}
function pythonExe() {
  if (existsSync(tokenMeterPython)) return tokenMeterPython;
  const candidate = findExe('python');
  return candidate && !/\\WindowsApps\\python\.exe$/i.test(candidate) ? candidate : null;
}
function versionOf(exe, args = ['--version']) {
  return new Promise((resolveVersion) => {
    if (!exe) return resolveVersion(null);
    const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const timer = setTimeout(() => child.kill(), 1800);
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.on('error', () => { clearTimeout(timer); resolveVersion(null); });
    child.on('close', () => { clearTimeout(timer); resolveVersion(output.trim().slice(0, 180) || null); });
  });
}
async function tokenMeterStatus() {
  const python = pythonExe();
  const pythonVersion = await versionOf(python);
  const filesPresent = existsSync(tokenMeterWorker) && existsSync(tokenMeterFixture)
    && existsSync(join(root, 'integrations', 'tokenmeter', 'upstream', 'tokenmeter.py'));
  return {
    available: !!python && !!pythonVersion && filesPresent,
    upstream: 'pianphatikul-pho/token-meter',
    upstreamCommit: tokenMeterCommit,
    upstreamVersion: '2.0.0',
    pythonVersion,
    localQwenBudget: 'pre-call refusal and next-output cap; input usage is charged after reply, so overshoot is possible',
    cloudBudget: 'usage recording only; no hard per-run token limit in upstream adapters',
    ledger: 'Guardian local data directory'
  };
}
function decodeTokenMeterTest(row) {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    synthetic: true,
    excludedFromResearch: true,
    modelKey: row.model_key,
    model: row.model,
    usageSource: row.usage_source,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    totalTokens: row.total_tokens,
    budgetLimit: row.budget_limit,
    budgetUsed: row.budget_used,
    budgetRemaining: row.budget_remaining,
    budgetGateVerified: !!row.budget_gate_verified,
    ledgerCallId: row.ledger_call_id,
    responsePreview: row.response_preview,
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at
  };
}
const tokenMeterTests = () => db.prepare('SELECT * FROM token_meter_tests ORDER BY started_at DESC LIMIT 20').all().map(decodeTokenMeterTest);
function appendBounded(current, chunk, limit = 200_000) {
  const next = current + chunk.toString();
  if (next.length > limit) throw new Error('Token-meter worker output exceeded its safety limit.');
  return next;
}
function allocateLoopbackPort() {
  return new Promise((resolvePort, reject) => {
    const probe = createTcpServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(error => error ? reject(error) : resolvePort(port));
    });
  });
}
const wait = ms => new Promise(resolveWait => setTimeout(resolveWait, ms));
async function waitForTokenFixture(child, host) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (child.spawnError) throw new Error(`The synthetic fixture could not start: ${child.spawnError.message}`);
    if (child.exitCode !== null) throw new Error('The synthetic token-meter fixture exited before becoming ready.');
    try {
      const response = await fetch(`${host}/api/version`, { signal: AbortSignal.timeout(250) });
      if (response.ok) return;
    } catch {}
    await wait(80);
  }
  throw new Error('The synthetic token-meter fixture did not become ready within five seconds.');
}
function runTokenMeterWorker(python, payload) {
  return new Promise((resolveOutput, rejectOutput) => {
    const child = spawn(python, [tokenMeterWorker], {
      cwd: join(root, 'integrations', 'tokenmeter'),
      env: { ...process.env, PYTHONNOUSERSITE: '1', PYTHONUTF8: '1' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    tokenMeterChildren.add(child);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let outputError = null;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 30_000);
    child.stdout.on('data', chunk => { try { stdout = appendBounded(stdout, chunk); } catch (error) { outputError = error; child.kill(); } });
    child.stderr.on('data', chunk => { try { stderr = appendBounded(stderr, chunk); } catch (error) { outputError = error; child.kill(); } });
    child.once('error', error => { clearTimeout(timer); tokenMeterChildren.delete(child); rejectOutput(error); });
    child.once('close', code => {
      clearTimeout(timer);
      tokenMeterChildren.delete(child);
      if (outputError) return rejectOutput(outputError);
      if (timedOut) return rejectOutput(new Error('Token-meter worker timed out after 30 seconds.'));
      if (code !== 0) return rejectOutput(new Error(stderr.trim().slice(0, 1000) || `Token-meter worker exited with code ${code}.`));
      try { resolveOutput(JSON.parse(stdout)); }
      catch { rejectOutput(new Error('Token-meter worker returned invalid JSON.')); }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}
function stopOwnedProcess(child) {
  if (!child) return Promise.resolve();
  tokenMeterChildren.delete(child);
  if (child.exitCode !== null || child.killed) return Promise.resolve();
  return new Promise(resolveStop => {
    const timer = setTimeout(() => { child.kill(); resolveStop(); }, 1000);
    child.once('close', () => { clearTimeout(timer); resolveStop(); });
    child.kill();
  });
}
async function runTokenMeterFixture(id, python) {
  const port = await allocateLoopbackPort();
  const host = `http://127.0.0.1:${port}`;
  const fixture = spawn(python, [tokenMeterFixture, '--port', String(port)], {
    cwd: join(root, 'integrations', 'tokenmeter', 'upstream'),
    env: { ...process.env, PYTHONNOUSERSITE: '1', PYTHONUTF8: '1' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  tokenMeterChildren.add(fixture);
  fixture.once('error', error => { fixture.spawnError = error; });
  fixture.stdout.on('data', () => {});
  fixture.stderr.on('data', () => {});
  try {
    await waitForTokenFixture(fixture, host);
    const result = await runTokenMeterWorker(python, { runId: id, ledger: tokenMeterLedger, host });
    if (result.modelKey !== 'qwen3-30b-a3b' || result.model !== 'qwen3:30b-a3b-q4_K_M'
        || result.usageSource !== 'reported' || !Number.isInteger(result.inputTokens)
        || !Number.isInteger(result.outputTokens) || !Number.isInteger(result.totalTokens)
        || result.budgetLimit !== 120_000 || !result.budgetGateVerified) {
      throw new Error('Token-meter fixture result did not meet Guardian validation checks.');
    }
    return result;
  } finally {
    await stopOwnedProcess(fixture);
  }
}
async function providers() {
  const codex = findExe('codex');
  const claude = findExe('claude');
  const docker = findExe('docker');
  const ollama = findExe('ollama');
  let localModels = [];
  let ollamaReachable = false;
  try {
    const response = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(900) });
    if (response.ok) {
      ollamaReachable = true;
      localModels = (await response.json()).models?.map(model => model.name) ?? [];
    }
  } catch {}
  const requestedProfiles = Object.fromEntries(await Promise.all(Object.entries(qwenProfileTags).map(async ([profileId, tag]) => {
    const installed = localModels.includes(tag);
    if (!installed || !ollamaReachable) return [profileId, { tag, installed, family: null, parameterSize: null, quantization: null, format: null }];
    try {
      const response = await fetch('http://127.0.0.1:11434/api/show', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: tag }),
        signal: AbortSignal.timeout(1500)
      });
      const info = response.ok ? await response.json() : {};
      const details = info.details ?? {};
      return [profileId, { tag, installed, family: details.family ?? null, parameterSize: details.parameter_size ?? null, quantization: details.quantization_level ?? null, format: details.format ?? null }];
    } catch {
      return [profileId, { tag, installed, family: null, parameterSize: null, quantization: null, format: null }];
    }
  })));
  const [codexVersion, claudeVersion, dockerVersion, ollamaVersion, tokenMeter] = await Promise.all([
    versionOf(codex), versionOf(claude), versionOf(docker), versionOf(ollama), tokenMeterStatus()
  ]);
  return {
    codex: { installed: !!codex, version: codexVersion, requestedModels: ['gpt-6-astra', 'gpt-6-luna'], auth: 'unknown', invocation: 'Login-query adapter uses the installed Codex CLI and records reported usage' },
    claude: { installed: !!claude, version: claudeVersion, requestedModels: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'], auth: 'unknown', invocation: 'unavailable' },
    ollama: { installed: !!ollama, version: ollamaVersion, reachable: ollamaReachable, models: localModels, requestedModels: Object.keys(qwenProfileTags), requestedProfiles, invocation: 'TokenMeter adapter integrated; installed profiles are metadata-verified; no live model request was made' },
    docker: { installed: !!docker, version: dockerVersion },
    tokenMeter
  };
}
async function preflight(method = 'iterative_ai', provider = 'codex', requestedModel = null) {
  const usesAi = method === 'single_pass_ai' || method === 'iterative_ai';
  const docker = findExe('docker');
  const tools = usesAi ? await providers() : { docker: { installed: !!docker, version: await versionOf(docker) } };
    const blockers = [];
  if(!usesAi) blockers.push('The login-query runner supports single-pass and iterative AI repair. Each run includes an unmodified baseline.');
  else {
    if(provider==='codex'){
      if(!codexModels.includes(requestedModel) || !await verifyCodex(findExe('codex'),requestedModel)) blockers.push('Codex could not verify the selected model with a live request.');
    } else if(provider==='ollama'){
      if(!tools.ollama.requestedProfiles?.[requestedModel]?.installed) blockers.push('The selected Ollama repair model is unavailable.');
    } else blockers.push('This provider has no configured login-query repair adapter.');
    if(!tools.ollama.models.includes('qwen2.5:14b-instruct-q4_K_M')) blockers.push('Start Ollama and install the independent Qwen2.5 14B reviewer.');
    for(const file of ['check.ps1','functional-checks.cjs','final-checks.cjs','final-review.mjs','proposal.schema.json']) {
      if(!existsSync(join(root,'workflow',file))) blockers.push('Missing pilot dependency: '+file);
    }
  }
  if(!docker) blockers.push('Docker CLI is unavailable.');
  else {
    try { await promisify(execFile)(docker,['image','inspect',pilotImage,'--format','{{.Id}}'],{timeout:8000,windowsHide:true}); }
    catch {blockers.push('Docker must be running with the pinned Juice Shop image available.')}
  }
  for(const name of ['git','pwsh']) if(!findExe(name)) blockers.push(name+' is required by the isolated validation runner.');
return { ready: blockers.length === 0, checkedAt: now(), method, provider, blockers, profile: profile.id, providers: tools };
}

function pump() {
  if (pumping || shuttingDown) return;
  const next = db.prepare("SELECT * FROM runs WHERE kind='demo' AND status='queued' ORDER BY created_at LIMIT 1").get();
  if (!next) return;
  pumping = true;
  workerPromise = runDemo(decodeRun(next));
  void workerPromise.finally(() => { pumping = false; pump(); });
}
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
async function runDemo(run) {
  const controller = new AbortController();
  active.set(run.id, controller);
  const update = db.prepare('UPDATE runs SET status=?,updated_at=? WHERE id=?');
  update.run('running', now(), run.id);
  addEvent(run.id, 'stage', 'Controller demo started', 'Synthetic workflow plumbing only. No target, model, findings, patch, or security result is evaluated.');
  try {
    for (const message of ['Durable run and event records are available.', 'Events can be replayed after a browser reconnect.', 'Stop is scoped to this Guardian demo job.']) {
      await delay(500);
      if (controller.signal.aborted) throw new Error('cancelled');
      addEvent(run.id, 'stage', message);
    }
    update.run('completed', now(), run.id);
    db.prepare('UPDATE runs SET stopping_reason=? WHERE id=?').run('Controller demo completed; no security evaluation was run.', run.id);
    addEvent(run.id, 'complete', 'Controller demo completed', 'Synthetic only; excluded from research comparisons and exports.');
  } catch {
    update.run('cancelled', now(), run.id);
    db.prepare('UPDATE runs SET stopping_reason=? WHERE id=?').run('Stopped by the user.', run.id);
    addEvent(run.id, 'cancelled', 'Controller demo stopped', 'No security evaluation was run.');
  } finally {
    active.delete(run.id);
  }
}

async function readBody(req) {
  let body = '';
  for await (const part of req) {
    body += part;
    if (body.length > 1_000_000) throw new Error('Request body too large');
  }
  return body ? JSON.parse(body) : {};
}
function safeOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && Number(url.port || 80) === Number(process.env.PORT || 4311);
  } catch { return false; }
}

const workflowRouter = framework({root,dataDir,db,json,readBody,findExe,onStage(run,message){
  if(!db.prepare('SELECT 1 FROM runs WHERE id=?').get(run.id)) return;
  const status=({Review:'awaiting_review',Merged:'completed',Unresolved:'unresolved'})[run.stage] ?? 'running';
  db.prepare('UPDATE runs SET status=?, updated_at=?, stopping_reason=? WHERE id=?').run(status,now(),run.stage==='Unresolved'?message:null,run.id);
  addEvent(run.id,run.stage,message);
}});
const server = createServer(async (req, res) => {
  res.setHeader('content-security-policy', "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  try {
    const host = req.headers.host?.split(':')[0];
    if (!['127.0.0.1', 'localhost'].includes(host)) return json(res, 403, { error: 'Loopback access only.' });
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !safeOrigin(req)) {
      return json(res, 403, { error: 'A same-origin request is required.' });
    }
    if (url.pathname === '/api/framework' || url.pathname.startsWith('/api/framework/')) return await workflowRouter(req,res,url.pathname);
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return json(res, 200, { ok: true, app: 'The Guardian', node: process.version, sqlite: 'node:sqlite', profile: profile.id });
    }
    if (req.method === 'GET' && url.pathname === '/api/providers') return json(res, 200, await providers());
    if (req.method === 'GET' && url.pathname === '/api/token-meter') {
      return json(res, 200, { integration: await tokenMeterStatus(), active: tokenMeterTestActive, runs: tokenMeterTests() });
    }
    if (req.method === 'POST' && url.pathname === '/api/token-meter/test') {
      if (tokenMeterTestActive) return json(res, 409, { error: 'A synthetic token-meter check is already running.' });
      const id = randomUUID();
      const startedAt = now();
      const modelKey = 'qwen3-30b-a3b';
      const model = 'qwen3:30b-a3b-q4_K_M';
      db.prepare('INSERT INTO token_meter_tests(id,status,model_key,model,started_at) VALUES(?,?,?,?,?)')
        .run(id, 'running', modelKey, model, startedAt);
      tokenMeterTestActive = true;
      let resultStatus = 200;
      try {
        const python = pythonExe();
        if (!python || !(await versionOf(python)) || !existsSync(tokenMeterWorker) || !existsSync(tokenMeterFixture)) {
          throw new Error('TokenMeter files or a usable Python runtime are unavailable.');
        }
        const result = await runTokenMeterFixture(id, python);
        db.prepare(`UPDATE token_meter_tests SET status='completed',usage_source=?,input_tokens=?,output_tokens=?,total_tokens=?,
          budget_limit=?,budget_used=?,budget_remaining=?,budget_gate_verified=?,ledger_call_id=?,response_preview=?,finished_at=? WHERE id=?`)
          .run(result.usageSource, result.inputTokens, result.outputTokens, result.totalTokens, result.budgetLimit,
            result.budgetUsed, result.budgetRemaining, result.budgetGateVerified ? 1 : 0, result.ledgerCallId,
            result.responsePreview, now(), id);
      } catch (error) {
        resultStatus = 502;
        db.prepare("UPDATE token_meter_tests SET status='failed',error=?,finished_at=? WHERE id=?")
          .run(String(error.message || error).slice(0, 1000), now(), id);
      } finally {
        tokenMeterTestActive = false;
      }
      const run = decodeTokenMeterTest(db.prepare('SELECT * FROM token_meter_tests WHERE id=?').get(id));
      return json(res, resultStatus, run);
    }
    if (req.method === 'GET' && url.pathname === '/api/profile') return json(res, 200, profile);
    if (req.method === 'POST' && url.pathname === '/api/preflight') {
      const body = await readBody(req);
      if (body.method && !['unmodified', 'non_ai', 'single_pass_ai', 'iterative_ai'].includes(body.method)) return json(res, 400, { error: 'Choose a supported experiment method.' });
      return json(res, 200, await preflight(body.method, body.provider, body.requestedModel));
    }
    if (req.method === 'GET' && url.pathname === '/api/runs') return json(res, 200, allRuns());
    if (req.method === 'GET' && url.pathname === '/api/events') {
      const id = url.searchParams.get('runId');
      if (!db.prepare('SELECT id FROM runs WHERE id=?').get(id)) return json(res, 404, { error: 'Run not found.' });
      const since = Number(url.searchParams.get('since') || 0);
      const events = db.prepare('SELECT * FROM events WHERE run_id=? AND seq>? ORDER BY seq').all(id, since);
      return json(res, 200, events.map(e => ({ ...e, seq: Number(e.seq), runId: e.run_id, createdAt: e.created_at })));
    }
    if (req.method === 'GET' && url.pathname === '/api/events/stream') {
      const id = url.searchParams.get('runId');
      if (!db.prepare('SELECT id FROM runs WHERE id=?').get(id)) return json(res, 404, { error: 'Run not found.' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const since = Number(req.headers['last-event-id'] || url.searchParams.get('since') || 0);
      const events = db.prepare('SELECT * FROM events WHERE run_id=? AND seq>? ORDER BY seq').all(id, since);
      if (!streams.has(id)) streams.set(id, new Set());
      const client = { res, lastSeq: since };
      streams.get(id).add(client);
      for (const e of events) {
        const event = { seq: Number(e.seq), runId: e.run_id, type: e.type, message: e.message, detail: e.detail, createdAt: e.created_at };
        if (event.seq <= client.lastSeq) continue;
        res.write(`id: ${event.seq}\nevent: activity\ndata: ${JSON.stringify(event)}\n\n`);
        client.lastSeq = event.seq;
      }
      const heartbeat = setInterval(() => res.write(': keepalive\n\n'), 15000);
      req.on('close', () => { clearInterval(heartbeat); streams.get(id)?.delete(client); });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/runs') {
      const body = await readBody(req);
      const idempotencyKey = String(body.idempotencyKey || '');
      if (idempotencyKey.length < 12 || idempotencyKey.length > 120) return json(res, 400, { error: 'A valid idempotency key is required.' });
      const existing = db.prepare('SELECT * FROM runs WHERE idempotency_key=?').get(idempotencyKey);
      if (existing) return json(res, 200, decodeRun(existing));
      if (!['unmodified', 'non_ai', 'single_pass_ai', 'iterative_ai'].includes(body.method)) return json(res, 400, { error: 'Choose a supported experiment method.' });
      const method = body.method;
      const usesAi = method === 'single_pass_ai' || method === 'iterative_ai';
      const provider = usesAi && ['codex', 'claude', 'ollama'].includes(body.provider) ? body.provider : null;
      const requestedModel = usesAi && requestedModelIds.includes(body.requestedModel) ? body.requestedModel : null;
      const readiness = await preflight(method, provider, requestedModel);
      const duplicate=db.prepare('SELECT * FROM runs WHERE idempotency_key=?').get(idempotencyKey);
      if(duplicate) return json(res,200,decodeRun(duplicate));
      if(readiness.ready && workflowRouter.busy()) return json(res,409,{error:'Another repair run is in progress.'});
      const promptRevision = usesAi && !readiness.ready ? currentPromptRevision() : null;
      const id = randomUUID();
      const createdAt = now();
      const kind = 'research';
      const status = readiness.ready ? 'queued' : 'preflight_failed';
      const config = {
        profileId: profile.id,
        requirementProfileVersion: profile.requirementProfileVersion,
        method,
        modelProfile: usesAi ? { provider, requestedModel, accessMode: { codex: 'Codex subscription login', claude: 'Claude Code subscription login', ollama: 'Local Ollama' }[provider], requestedEffort: provider === 'ollama' ? null : 'Extra High', verification: readiness.ready ? 'preflight passed' : 'unverified' } : null,
        caseIds: readiness.ready ? ['login-query'] : [],
        repetitions: readiness.ready ? 1 : 3,
        budgetProfile: pilotDefaults,
        startingPromptRevisionId: promptRevision?.id ?? null,
        startingPromptRevision: promptRevision ? { revision: promptRevision.revision, instruction: promptRevision.instruction_text, reason: promptRevision.reason } : null,
        environmentManifest: { nodeVersion: process.version, applicationCommit: profile.gitCommit, checkedAt: readiness.checkedAt, tools: readiness.providers },
        preflight: readiness
      };
      db.prepare('INSERT INTO runs(id,idempotency_key,kind,method,status,config,created_at,updated_at,stopping_reason) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id, idempotencyKey, kind, method, status, JSON.stringify(config), createdAt, createdAt, status === 'preflight_failed' ? readiness.blockers.join(' ') : null);
      addEvent(id, status, status === 'preflight_failed' ? 'Preflight blocked this research run.' : 'Research run queued.', JSON.stringify(readiness.blockers));
      if(readiness.ready) workflowRouter.start({id,provider,model:provider==='ollama'?qwenProfileTags[requestedModel]:requestedModel,limit:method==='single_pass_ai'?1:3});
      return json(res, status === 'preflight_failed' ? 409 : 201, decodeRun(db.prepare('SELECT * FROM runs WHERE id=?').get(id)));
    }
    if (req.method === 'POST' && url.pathname === '/api/runs/demo') {
      const body = await readBody(req);
      const idempotencyKey = String(body.idempotencyKey || '');
      if (idempotencyKey.length < 12 || idempotencyKey.length > 120) return json(res, 400, { error: 'A valid idempotency key is required.' });
      const existing = db.prepare('SELECT * FROM runs WHERE idempotency_key=?').get(idempotencyKey);
      if (existing) return json(res, 200, decodeRun(existing));
      if (Number(db.prepare("SELECT count(*) AS n FROM runs WHERE kind='demo' AND status='queued'").get().n) >= 5) return json(res, 429, { error: 'The synthetic demo queue is full.' });
      const id = randomUUID();
      const createdAt = now();
      db.prepare('INSERT INTO runs(id,idempotency_key,kind,method,status,config,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(id, idempotencyKey, 'demo', 'controller_demo', 'queued', JSON.stringify({ synthetic: true, excludedFromResearch: true }), createdAt, createdAt);
      addEvent(id, 'queued', 'Synthetic controller demo queued.', 'No target or model will be accessed.');
      pump();
      return json(res, 201, decodeRun(db.prepare('SELECT * FROM runs WHERE id=?').get(id)));
    }
    const stopMatch = url.pathname.match(/^\/api\/runs\/([\w-]+)\/stop$/);
    if (req.method === 'POST' && stopMatch) {
      const id = stopMatch[1];
      const run = db.prepare('SELECT * FROM runs WHERE id=?').get(id);
      if (!run) return json(res, 404, { error: 'Run not found.' });
      if (run.kind !== 'demo') return json(res, 409, { error: 'Only the synthetic demo can currently be stopped; research runs never dispatch work in this build.' });
      const controller = active.get(id);
      if (controller) controller.abort();
      else if (run.status === 'queued') {
        db.prepare('UPDATE runs SET status=?,updated_at=?,stopping_reason=? WHERE id=?').run('cancelled', now(), 'Stopped by the user.', id);
        addEvent(id, 'cancelled', 'Queued controller demo stopped.', 'No security evaluation was run.');
      }
      return json(res, 200, decodeRun(db.prepare('SELECT * FROM runs WHERE id=?').get(id)));
    }
    if (req.method === 'GET' && url.pathname === '/api/instructions') {
      const revisions = db.prepare('SELECT id,revision,parent_id,source,instruction_text,reason,created_at FROM prompt_revisions ORDER BY revision DESC').all();
      const latest = revisions[0];
      return json(res, 200, { draft: latest?.instruction_text ?? defaultInstruction, saved: latest?.source !== 'default', current: latest ?? null, revisions });
    }
    if (req.method === 'PUT' && url.pathname === '/api/instructions') {
      const body = await readBody(req);
      if (typeof body.draft !== 'string' || body.draft.length > 20000) return json(res, 400, { error: 'Draft must be text of at most 20,000 characters.' });
      if (typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 500) return json(res, 400, { error: 'Add a revision reason of at most 500 characters.' });
      if (hasCredential(body.draft) || hasCredential(body.reason)) return json(res, 400, { error: 'Remove credential-like values from the prompt draft and revision reason before saving.' });
      const latest = currentPromptRevision();
      if (latest?.instruction_text === body.draft && latest?.reason === body.reason.trim()) return json(res, 200, { saved: true, unchanged: true, revision: latest.revision });
      const activeResearch = db.prepare("SELECT id FROM runs WHERE kind='research' AND status IN ('queued','running') LIMIT 1").get();
      if (activeResearch) return json(res, 409, { error: 'A research run is active. Manual edits require a marked continuation or a new run.' });
      db.exec('BEGIN IMMEDIATE;');
      try {
        const parent = currentPromptRevision();
        const revision = (parent?.revision ?? 0) + 1;
        const id = randomUUID();
        db.prepare('INSERT INTO prompt_revisions(id,revision,parent_id,source,instruction_text,reason,created_at) VALUES(?,?,?,?,?,?,?)')
          .run(id, revision, parent?.id ?? null, 'researcher', body.draft, body.reason.trim(), now());
        db.exec('COMMIT;');
        return json(res, 200, { saved: true, id, revision, parentId: parent?.id ?? null, draft: body.draft });
      } catch (error) {
        db.exec('ROLLBACK;');
        throw error;
      }
    }
    if (req.method === 'GET' && url.pathname === '/api/export.json') {
      const runs = allRuns();
      const withEvents = run => ({ ...run, events: db.prepare('SELECT seq,type,message,detail,created_at FROM events WHERE run_id=? ORDER BY seq').all(run.id) });
      return json(res, 200, {
        exportedAt: now(),
        syntheticRunsExcludedFromResearch: true,
        promptRevisions: db.prepare('SELECT id,revision,parent_id,source,instruction_text,reason,created_at FROM prompt_revisions ORDER BY revision').all(),
        researchRuns: runs.filter(r => r.kind === 'research').map(withEvents),
        syntheticDemos: runs.filter(r => r.kind === 'demo').map(withEvents),
        syntheticTokenMeterChecks: tokenMeterTests(),
        unrecordedArtifacts: ['patches', 'research test results', 'live provider usage', 'held-out results', 'Git review records']
      });
    }
    if (req.method === 'GET' && url.pathname === '/api/export.csv') {
      const rows = allRuns().filter(r => r.kind === 'research');
      const csv = ['run_id,method,status,repetitions,created_at,updated_at,stopping_reason', ...rows.map(r => [r.id, r.method, r.status, r.config.repetitions ?? '', r.created_at, r.updated_at, r.stopping_reason ?? ''].map(v => `"${String(v).replaceAll('"', '""')}"`).join(','))].join('\r\n');
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="guardian-runs.csv"' });
      return res.end(csv);
    }
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
      if (url.pathname === '/workflow.html') { res.writeHead(302, { location: '/#workflow' }); return res.end(); }
      const requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      const file = resolve(join(root, 'public', requested));
      if (!file.startsWith(resolve(join(root, 'public')) + '\\') && file !== resolve(join(root, 'public', 'index.html'))) return json(res, 404, { error: 'Not found.' });
      if (!existsSync(file)) return json(res, 404, { error: 'Not found.' });
      const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return res.end(readFileSync(file));
    }
    return json(res, 404, { error: 'Not found.' });
  } catch (error) {
    const badRequest = error instanceof SyntaxError || error.message === 'Request body too large';
    if (!res.headersSent) json(res, badRequest ? 400 : 500, { error: badRequest ? 'Invalid or oversized request body.' : 'Internal error.' });
    else res.end();
  }
});

const port = Number(process.env.PORT || 4311);
server.listen(port, '127.0.0.1', () => console.log(`The Guardian listening at http://127.0.0.1:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const controller of active.values()) controller.abort();
  for (const child of tokenMeterChildren) child.kill();
  for (const clients of streams.values()) for (const client of clients) client.res.end();
  void workerPromise.finally(() => server.close(() => { db.close(); process.exit(0); }));
});
