import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:net';

const root = fileURLToPath(new URL('..', import.meta.url));
const dataDir = mkdtempSync(join(tmpdir(), 'guardian-smoke-'));
const freeServer = createServer();
const port = await new Promise((resolvePort, reject) => {
  freeServer.once('error', reject);
  freeServer.listen(0, '127.0.0.1', () => {
    const address = freeServer.address();
    freeServer.close(() => resolvePort(address.port));
  });
});
const base = `http://127.0.0.1:${port}`;
const origin = base;
let child;
let stdout = '';
let stderr = '';

function startServer() {
  child = spawn(process.execPath, ['--experimental-sqlite', join(root, 'server.mjs')], {
    cwd: root,
    env: { ...process.env, PORT: String(port), GUARDIAN_DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
}
async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
  }
  throw new Error(`Guardian did not start.\n${stdout}\n${stderr}`);
}
async function request(path, method = 'GET', body) {
  return fetch(`${base}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { origin } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
}
async function stopProcess() {
  if (!child || child.exitCode !== null) return;
  const closed = new Promise(resolveClose => child.once('close', resolveClose));
  child.kill();
  await closed;
}

try {
  startServer();
  await waitForServer();
  assert.equal((await (await request('/api/health')).json()).ok, true, 'health endpoint responds');

  const tokenMeterStatus = await (await request('/api/token-meter')).json();
  assert.equal(tokenMeterStatus.integration.available, true, 'bundled Python and TokenMeter integration are available');
  assert.equal(tokenMeterStatus.integration.upstreamCommit, '4a21f28f74092f3113a5e2d0a01fa38565db823c');
  const tokenMeterResponse = await request('/api/token-meter/test', 'POST', {});
  assert.equal(tokenMeterResponse.status, 200, 'synthetic token-meter pipeline completes');
  const tokenMeterRun = await tokenMeterResponse.json();
  assert.equal(tokenMeterRun.status, 'completed');
  assert.equal(tokenMeterRun.synthetic, true, 'fixture usage is explicitly synthetic');
  assert.equal(tokenMeterRun.excludedFromResearch, true, 'fixture check is excluded from research runs');
  assert.equal(tokenMeterRun.modelKey, 'qwen3-30b-a3b');
  assert.equal(tokenMeterRun.usageSource, 'reported', 'the fixture returns provider-shaped usage');
  assert.ok(tokenMeterRun.totalTokens > 0, 'fixture reports a nonzero synthetic total');
  assert.equal(tokenMeterRun.budgetLimit, 120000);
  assert.equal(tokenMeterRun.budgetGateVerified, true, 'exhausted budget is refused before another model request');
  const tokenMeterHistory = await (await request('/api/token-meter')).json();
  assert.equal(tokenMeterHistory.runs[0].id, tokenMeterRun.id, 'synthetic meter result persists in Guardian history');

  const readinessResponse = await request('/api/preflight', 'POST', { method: 'unmodified', provider: 'codex' });
  const readiness = await readinessResponse.json();
  assert.equal(readiness.ready, false, 'unmodified run remains blocked without test infrastructure');
  assert.ok(!readiness.blockers.some(item => item.includes('token limiter')), 'unmodified mode does not require provider token controls');
  assert.deepEqual(Object.keys(readiness.providers), ['docker'], 'baseline preflight does not probe AI providers');

  const draftValue = 'Keep the fixed requirements and explain evidence.';
  const savedDraft = await request('/api/instructions', 'PUT', { draft: draftValue, reason: 'Clarify evidence requirements.' });
  assert.equal(savedDraft.status, 200);
  const draftState = await (await request('/api/instructions')).json();
  assert.equal(draftState.draft, draftValue, 'prompt draft persists');
  assert.equal(draftState.current.revision, 2, 'prompt draft is versioned');
  assert.equal(draftState.current.reason, 'Clarify evidence requirements.', 'revision reason is recorded');
  const unsafePrompt = await request('/api/instructions', 'PUT', { draft: 'Use api_key=secret-value', reason: 'test' });
  assert.equal(unsafePrompt.status, 400, 'credential-like prompt content is rejected');

  const key = 'research-idempotency-key-001';
  const body = { method: 'iterative_ai', provider: 'claude', requestedModel: 'claude-opus-5-5', idempotencyKey: key };
  const first = await request('/api/runs', 'POST', body);
  const firstRun = await first.json();
  assert.equal(first.status, 409, 'research run records a truthful preflight failure');
  const repeated = await request('/api/runs', 'POST', body);
  const repeatedRun = await repeated.json();
  assert.equal(repeatedRun.id, firstRun.id, 'repeated start request returns the same durable run');
  assert.equal((await (await request('/api/runs')).json()).length, 1, 'repeated request did not duplicate the run');
  const activeDb = new DatabaseSync(join(dataDir, 'guardian.sqlite'));
  activeDb.prepare("UPDATE runs SET status='running' WHERE id=?").run(firstRun.id);
  activeDb.close();
  const blockedEdit = await request('/api/instructions', 'PUT', { draft: 'Manual change during active work.', reason: 'Must require a continuation.' });
  assert.equal(blockedEdit.status, 409, 'manual prompt changes are blocked during an active research run');
  const resetDb = new DatabaseSync(join(dataDir, 'guardian.sqlite'));
  resetDb.prepare("UPDATE runs SET status='preflight_failed' WHERE id=?").run(firstRun.id);
  resetDb.close();

  const demoKey = 'controller-demo-idempotency-001';
  const demoResponse = await request('/api/runs/demo', 'POST', { idempotencyKey: demoKey });
  const demo = await demoResponse.json();
  assert.equal(demoResponse.status, 201);
  let completed;
  for (let i = 0; i < 50; i++) {
    const runs = await (await request('/api/runs')).json();
    completed = runs.find(run => run.id === demo.id);
    if (completed.status === 'completed') break;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
  }
  assert.equal(completed.status, 'completed', 'synthetic controller job finishes');
  assert.match(completed.stopping_reason, /no security evaluation/i);
  const replay = await (await request(`/api/events?runId=${demo.id}&since=0`)).json();
  assert.ok(replay.some(event => event.type === 'complete'), 'ordered event history replays from the beginning');
  assert.ok(replay.every((event, index) => index === 0 || event.seq > replay[index - 1].seq), 'event sequence is increasing');
  const streamResponse = await request(`/api/events/stream?runId=${demo.id}&since=0`);
  const streamReader = streamResponse.body.getReader();
  const streamFirst = await streamReader.read();
  assert.match(new TextDecoder().decode(streamFirst.value), /event: activity/, 'SSE replays stored events');
  await streamReader.cancel();

  const duplicateDemo = await request('/api/runs/demo', 'POST', { idempotencyKey: demoKey });
  assert.equal((await duplicateDemo.json()).id, demo.id, 'repeated demo start is idempotent');
  const cancellable = await (await request('/api/runs/demo', 'POST', { idempotencyKey: 'controller-demo-stop-test-001' })).json();
  await request(`/api/runs/${cancellable.id}/stop`, 'POST', {});
  let stopped;
  for (let i = 0; i < 30; i++) {
    stopped = (await (await request('/api/runs')).json()).find(run => run.id === cancellable.id);
    if (stopped.status === 'cancelled') break;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
  }
  assert.equal(stopped.status, 'cancelled', 'Stop cancels the Guardian-owned demo worker');
  const crossOrigin = await fetch(`${base}/api/instructions`, { method: 'PUT', headers: { origin: 'https://example.invalid', 'content-type': 'application/json' }, body: JSON.stringify({ draft: 'bad' }) });
  assert.equal(crossOrigin.status, 403, 'cross-origin state change is rejected');
  const exportData = await (await request('/api/export.json')).json();
  assert.equal(exportData.researchRuns.length, 1, 'research export contains only research run');
  assert.equal(exportData.syntheticDemos.length, 2, 'synthetic demos are exported separately');
  assert.equal(exportData.syntheticTokenMeterChecks.length, 1, 'fixture checks export separately from research runs');
  assert.ok(exportData.researchRuns[0].events.some(event => event.type === 'preflight_failed'), 'research export includes durable event history');
  assert.ok(exportData.unrecordedArtifacts.includes('research test results'), 'export labels unrecorded research evidence');
  assert.equal(exportData.promptRevisions.length, 2, 'prompt history is included in JSON export');
  assert.equal(exportData.researchRuns[0].config.startingPromptRevision.revision, 2, 'run stores its exact starting prompt version');
  assert.equal(exportData.researchRuns[0].config.startingPromptRevision.instruction, draftValue, 'run freezes the exact starting instruction text');

  const db = new DatabaseSync(join(dataDir, 'guardian.sqlite'));
  db.prepare("UPDATE runs SET status='running' WHERE id=?").run(demo.id);
  db.close();
  await stopProcess();
  startServer();
  await waitForServer();
  const recovered = (await (await request('/api/runs')).json()).find(run => run.id === demo.id);
  assert.equal(recovered.status, 'interrupted', 'startup recovery marks unfinished work interrupted');
  assert.ok((await (await request(`/api/events?runId=${demo.id}`)).json()).some(event => event.type === 'interrupted'), 'recovery is written to event log');

  console.log('Guardian smoke checks passed.');
} finally {
  await stopProcess();
  const safeTemp = resolve(tmpdir());
  const target = resolve(dataDir);
  if (target.startsWith(safeTemp + '\\') || target.startsWith(safeTemp + '/')) rmSync(target, { recursive: true, force: true });
}
