const $ = selector => document.querySelector(selector);
const state = { runs: [], selectedId: null, providers: null, profile: null, stream: null, events: [], toastTimer: null, tokenMeter: null };
const qwenProfileTags = {
  'Qwen/Qwen2.5-14B-Instruct': 'qwen2.5:14b-instruct-q4_K_M',
  'Qwen/Qwen2.5-Coder-14B-Instruct': 'qwen2.5-coder:14b-instruct-q4_K_M',
  'Qwen3-30B-A3B': 'qwen3:30b-a3b-q4_K_M'
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers }
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok && response.status !== 409) throw new Error(data?.error || `Request failed (${response.status})`);
  return { response, data };
}
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}
function dateTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
function statusClass(status) {
  if (['completed', 'ready'].includes(status)) return 'green-tag';
  if (['running', 'queued'].includes(status)) return 'warn-tag';
  return 'neutral';
}
function methodName(method) {
  return ({ unmodified: 'Unmodified baseline', non_ai: 'Non-AI repair', single_pass_ai: 'Single-pass AI repair', iterative_ai: 'Iterative AI repair', controller_demo: 'Controller demo' })[method] || method;
}
function setConnection(ok, text) {
  const node = $('#connection');
  node.textContent = text;
  node.className = `status-pill ${ok ? 'ready' : 'pending'}`;
}
function makeTag(text, className = 'neutral') {
  const tag = document.createElement('span');
  tag.className = `tag ${className}`;
  tag.textContent = text;
  return tag;
}
function renderProviders(data) {
  state.providers = data;
  const codex = data.codex;
  const claude = data.claude;
  const ollama = data.ollama;
  const [provider, modelId] = $('#model').value.split(':');
  for (const option of $('#model').querySelectorAll('option[value^="ollama:"]')) {
    const profileId = option.value.slice('ollama:'.length);
    const installed = ollama.requestedProfiles?.[profileId];
    const label = option.textContent.split(' · ')[0];
    const verified = installed?.installed && installed.quantization === 'Q4_K_M';
    option.disabled = !verified;
    option.textContent = `${label} · ${verified ? `${installed.parameterSize || 'size unreported'} ${installed.quantization}` : installed?.installed ? 'quantization unverified' : 'not installed'}`;
  }
  let modelText = 'Provider status is not verified.';
  if (provider === 'codex') modelText = codex.installed ? modelId+' · Installed Codex client. Readiness checks verify live access.' : 'Codex CLI unavailable.';
  if (provider === 'claude') modelText = claude.installed ? `${modelId}; Claude Code is installed, but authentication and model availability are unknown. Requested effort: Extra High, unverified.` : 'Claude Code is not installed or not on PATH.';
  if (provider === 'ollama') {
    const installed = ollama.requestedProfiles?.[modelId];
    modelText = !ollama.reachable ? 'Ollama service is unavailable.' : installed?.installed
      ? `${modelId} → ${installed.tag}; ${installed.family || 'family unreported'} ${installed.parameterSize || ''} ${installed.quantization || 'quantization unverified'}. Metadata verified; model remains unloaded until requested.`
      : `${qwenProfileTags[modelId] || modelId} is not installed. No model substitution is allowed.`;
  }
  $('#model-status').textContent = modelText;

  const providers = [
    { title: 'Codex CLI', data: codex, status: codex.installed ? 'Installed' : 'Unavailable', cls: codex.installed ? 'green-tag' : 'neutral', detail: `${codex.version || 'Version unavailable'}. Preflight probes the selected GPT model. ${codex.invocation}.` },
    { title: 'Claude Code', data: claude, status: claude.installed ? 'Installed' : 'Unavailable', cls: claude.installed ? 'green-tag' : 'neutral', detail: `${claude.version || 'Not found on PATH'}. Requested Claude profiles and subscription access were not verified.` },
    { title: 'Ollama', data: ollama, status: ollama.reachable ? 'Reachable' : ollama.installed ? 'Installed · offline' : 'Unavailable', cls: ollama.reachable ? 'green-tag' : 'neutral', detail: `${ollama.version || 'Version unavailable'}. Models seen: ${ollama.models.join(', ') || 'none'}. Requested Qwen profiles: ${Object.entries(ollama.requestedProfiles || {}).map(([id, model]) => `${id} → ${model.tag} (${model.installed ? model.quantization || 'metadata unavailable' : 'not installed'})`).join('; ') || 'none'}. ${ollama.invocation}.` },
    { title: 'Docker', data: data.docker, status: data.docker.installed ? 'Installed' : 'Unavailable', cls: data.docker.installed ? 'green-tag' : 'warn-tag', detail: data.docker.version || 'Not found on PATH; target isolation is unavailable.' },
    { title: 'TokenMeter', data: data.tokenMeter, status: data.tokenMeter.available ? `Integrated · v${data.tokenMeter.upstreamVersion}` : 'Unavailable', cls: data.tokenMeter.available ? 'green-tag' : 'warn-tag', detail: `${data.tokenMeter.pythonVersion || 'Python runtime unavailable'}. Pinned source ${data.tokenMeter.upstreamCommit}. ${data.tokenMeter.localQwenBudget}.` }
  ];
  const list = $('#provider-list');
  list.replaceChildren();
  for (const item of providers) {
    const card = document.createElement('div');
    card.className = 'provider-card';
    const head = document.createElement('div');
    head.className = 'provider-card-head';
    const title = document.createElement('strong');
    title.textContent = item.title;
    head.append(title, makeTag(item.status, item.cls));
    const detail = document.createElement('p');
    detail.textContent = item.detail;
    card.append(head, detail);
    list.append(card);
  }
}
function renderRuns() {
  const list = $('#run-list');
  list.replaceChildren();
  if (!state.runs.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-row';
    empty.textContent = 'No runs have been saved.';
    list.append(empty);
    return;
  }
  for (const run of state.runs) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'run-row';
    row.setAttribute('aria-label', `Select ${run.kind === 'demo' ? 'synthetic demo' : 'research'} run ${run.id}`);
    const title = document.createElement('strong');
    title.textContent = run.kind === 'demo' ? 'Synthetic controller demo' : methodName(run.method);
    const tag = makeTag(run.status.replaceAll('_', ' '), statusClass(run.status));
    const small = document.createElement('small');
    small.textContent = `${run.kind === 'demo' ? 'Excluded from research' : 'Research run'} · ${dateTime(run.created_at)}`;
    const id = document.createElement('code');
    id.textContent = run.id;
    row.append(title, tag, small, id);
    row.addEventListener('click', () => selectRun(run.id));
    list.append(row);
  }
}
function renderSelected() {
  const run = state.runs.find(item => item.id === state.selectedId);
  const box = $('#selected-run');
  if (!run) {
    box.className = 'selected-run empty-state';
    box.innerHTML = '<div class="empty-icon">◷</div><strong>No run selected</strong><span>Create a research run or run the controller demo to see persisted activity here.</span>';
    $('#active-status').textContent = 'No active run';
    $('#active-status').className = 'tag neutral';
    $('#memory-run').textContent = 'No run selected';
    return;
  }
  box.className = 'selected-run';
  box.replaceChildren();
  const card = document.createElement('div');
  card.className = 'selected-run-card';
  const title = document.createElement('div');
  title.className = 'run-title';
  const name = document.createElement('strong');
  name.textContent = run.kind === 'demo' ? 'Synthetic controller demo' : methodName(run.method);
  title.append(name, makeTag(run.status.replaceAll('_', ' '), statusClass(run.status)));
  const meta = document.createElement('div');
  meta.className = 'run-meta';
  meta.textContent = `Run ${run.id} · Created ${dateTime(run.created_at)} · ${run.kind === 'demo' ? 'No target or model used' : (run.config.caseIds?.join(', ') || 'No case selected')}`;
  card.append(title, meta);
  if(run.config.caseIds?.includes('login-query')){
    const link=document.createElement('a');link.href='#workflow';link.textContent='Open this repair run';link.onclick=()=>window.dispatchEvent(new CustomEvent('guardian-select-workflow',{detail:run.id}));card.append(link);
  }
  if (run.stopping_reason) {
    const reason = document.createElement('p');
    reason.className = 'helper';
    reason.textContent = run.stopping_reason;
    card.append(reason);
  }
  if (run.kind === 'demo' && ['queued', 'running'].includes(run.status)) {
    const stop = document.createElement('button');
    stop.className = 'button secondary';
    stop.textContent = 'Stop demo';
    stop.style.marginTop = '9px';
    stop.addEventListener('click', () => stopRun(run.id));
    card.append(stop);
  }
  box.append(card);
  $('#active-status').textContent = run.status.replaceAll('_', ' ');
  $('#active-status').className = `tag ${statusClass(run.status)}`;
  $('#memory-run').textContent = `${run.id.slice(0, 8)} · ${run.status.replaceAll('_', ' ')}`;
  const timeline = $('#memory-timeline');
  if (run.kind === 'research' && run.config.startingPromptRevision) {
    const revision = run.config.startingPromptRevision;
    timeline.className = 'timeline';
    timeline.replaceChildren();
    const note = document.createElement('div');
    note.className = 'activity-item';
    const title = document.createElement('strong');
    title.textContent = `Starting instruction version ${revision.revision} frozen in run config`;
    const description = document.createElement('p');
    description.textContent = `${revision.reason} No agent invocation was started because preflight failed.`;
    const prompt = document.createElement('pre');
    prompt.textContent = revision.instruction;
    note.append(title, description, prompt);
    timeline.append(note);
  } else {
    timeline.className = 'timeline empty-state';
    timeline.replaceChildren();
    const icon = document.createElement('div'); icon.className = 'empty-icon'; icon.textContent = '↻';
    const title = document.createElement('strong'); title.textContent = 'No agent revisions';
    const description = document.createElement('span'); description.textContent = 'Agent generated changes, development feedback, and case provenance require a real repair run.';
    timeline.append(icon, title, description);
  }

}
function renderEvents(events) {
  const list = $('#activity');
  list.replaceChildren();
  $('#activity-count').textContent = `${events.length} ${events.length === 1 ? 'event' : 'events'}`;
  if (!events.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-row';
    empty.textContent = 'No events have been recorded for this run.';
    list.append(empty);
    return;
  }
  for (const event of events) {
    const item = document.createElement('div');
    item.className = 'activity-item';
    item.dataset.seq = String(event.seq);
    const time = document.createElement('time');
    time.dateTime = event.createdAt || event.created_at;
    time.textContent = dateTime(time.dateTime);
    const title = document.createElement('strong');
    title.textContent = event.message;
    item.append(time, title);
    if (event.detail) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.className = 'text-button';
      summary.textContent = 'Technical detail';
      const text = document.createElement('p');
      text.textContent = event.detail;
      details.append(summary, text);
      item.append(details);
    }
    list.append(item);
  }
}
function renderDraftHistory(revisions) {
  const list = $('#draft-history');
  list.replaceChildren();
  if (!revisions?.length) {
    const empty = document.createElement('div');
    empty.className = 'draft-history-empty';
    empty.textContent = 'No draft versions recorded.';
    list.append(empty);
    return;
  }
  for (const revision of revisions) {
    const card = document.createElement('details');
    card.className = 'revision-card';
    const summary = document.createElement('summary');
    summary.textContent = `Version ${revision.revision} · ${revision.source}`;
    const metadata = document.createElement('small');
    metadata.textContent = `${dateTime(revision.created_at)} · ${revision.id}`;
    const reason = document.createElement('p');
    reason.textContent = revision.reason;
    const prompt = document.createElement('pre');
    prompt.textContent = revision.instruction_text;
    card.append(summary, metadata, reason, prompt);
    list.append(card);
  }
}
function showPreflight(result) {
  const area = $('#preflight-result');
  area.hidden = false;
  area.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = result?.ready ? 'Preflight ready' : 'Preflight blocked';
  area.append(title);
  const blockers = result?.blockers || ['Readiness details were not saved.'];
  const ul = document.createElement('ul');
  for (const blocker of blockers) {
    const li = document.createElement('li');
    li.textContent = blocker;
    ul.append(li);
  }
  area.append(ul);
  area.classList.toggle('ready',!!result?.ready);
}
async function loadRuns() {
  const { data } = await api('/api/runs');
  state.runs = data;
  renderRuns();
  renderSelected();
}
async function selectRun(id) {
  state.selectedId = id;
  localStorage.setItem('guardian-selected-run', id);
  renderRuns();
  renderSelected();
  if (state.stream) state.stream.close();
  const { data } = await api(`/api/events?runId=${encodeURIComponent(id)}`);
  state.events = data.map(event => ({ ...event, createdAt: event.created_at }));
  state.events.forEach(event => { event.seq = Number(event.seq); });
  renderEvents(state.events);
  const cursor = state.events.length ? state.events.at(-1).seq : 0;
  localStorage.setItem(`guardian-event-${id}`, String(cursor));
  state.stream = new EventSource(`/api/events/stream?runId=${encodeURIComponent(id)}&since=${cursor}`);
  state.stream.addEventListener('activity', event => {
    const payload = JSON.parse(event.data);
    if (state.selectedId !== id || state.events.some(saved => Number(saved.seq) === Number(payload.seq))) return;
    state.events.push(payload);
    localStorage.setItem(`guardian-event-${id}`, String(payload.seq));
    renderEvents(state.events);
    loadRuns().catch(() => {});
    if (['complete', 'cancelled', 'interrupted', 'preflight_failed'].includes(payload.type)) state.stream.close();
  });
}
async function startResearch() {
  const button = $('#start-research');
  button.disabled = true;
  button.textContent = 'Checking preflight…';
  try {
    const [provider, requestedModel] = $('#model').value.split(':');
    const { response, data } = await api('/api/runs', { method: 'POST', body: JSON.stringify({ method: $('#method').value, provider, requestedModel, idempotencyKey: crypto.randomUUID() }) });
    await loadRuns();
    if (!data.id) throw Error(data.error || 'Could not create run.');
    await selectRun(data.id);
    if (response.status === 409) {
      showPreflight(data.config.preflight);
      showToast('Run saved as a preflight failure. No agent work started.');
    } else {window.dispatchEvent(new CustomEvent('guardian-select-workflow',{detail:data.id}));location.hash='workflow';showToast('Repair run started.');}
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; button.textContent = 'Create research run'; }
}
async function runPreflight() {
  const button = $('#preflight');
  button.disabled = true;
  button.textContent = 'Checking…';
  try {
    const [provider, requestedModel] = $('#model').value.split(':');
    const { data } = await api('/api/preflight', { method: 'POST', body: JSON.stringify({ method: $('#method').value, provider, requestedModel }) });
    showPreflight(data);
    if (data.providers?.codex) renderProviders(data.providers);
    showToast(data.ready ? 'Readiness checks passed.' : `Blocked by ${data.blockers.length} prerequisite${data.blockers.length === 1 ? '' : 's'}.`);
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; button.textContent = 'Check research readiness'; }
}
async function startDemo() {
  const button = $('#start-demo');
  button.disabled = true;
  try {
    const { data } = await api('/api/runs/demo', { method: 'POST', body: JSON.stringify({ idempotencyKey: crypto.randomUUID() }) });
    await loadRuns();
    if (!data.id) throw Error(data.error || 'Could not create run.');
    await selectRun(data.id);
    showToast('Synthetic controller demo started.');
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
}
async function stopRun(id) {
  try {
    await api(`/api/runs/${encodeURIComponent(id)}/stop`, { method: 'POST', body: '{}' });
    await loadRuns();
    showToast('Stop requested for this Guardian demo.');
  } catch (error) { showToast(error.message); }
}
async function loadDraft() {
  const { data } = await api('/api/instructions');
  $('#instruction-draft').value = data.draft;
  renderDraftHistory(data.revisions);
  $('#draft-status').textContent = data.saved ? `Version ${data.current.revision} loaded from the local database.` : 'Default draft loaded; saving creates a version in the local database.';
}
async function saveDraft() {
  const draft = $('#instruction-draft').value;
  const reason = $('#draft-reason').value;
  try {
    const { data } = await api('/api/instructions', { method: 'PUT', body: JSON.stringify({ draft, reason }) });
    await loadDraft();
    $('#draft-reason').value = '';
    $('#draft-status').textContent = data.unchanged ? `Version ${data.revision} already contains these values.` : `Saved version ${data.revision} · ${dateTime(new Date().toISOString())}`;
    showToast(data.unchanged ? 'No new prompt version was needed.' : `Saved prompt version ${data.revision}. It was not sent to a model.`);
  } catch (error) { showToast(error.message); }
}
function download(name, content, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
async function exportJson() {
  const { data } = await api('/api/export.json');
  download('guardian-export.json', JSON.stringify(data, null, 2), 'application/json');
}
function exportCsv() { window.location.assign('/api/export.csv'); }
async function exportReport() {
  const { data } = await api('/api/export.json');
  const rows = data.researchRuns.map(run => `| ${run.id} | ${methodName(run.method)} | ${run.status} | ${dateTime(run.created_at)} | ${run.stopping_reason || '—'} |`);
  const details = data.researchRuns.flatMap(run => [
    '',
    `## ${methodName(run.method)} · ${run.id}`,
    '',
    `- Status: ${run.status}`,
    `- Repetitions requested: ${run.config.repetitions ?? 'unknown'}`,
    `- Stopping reason: ${run.stopping_reason || 'none recorded'}`,
    `- Events: ${run.events.length ? '' : 'No events recorded'}`,
    ...run.events.map(event => `  - ${dateTime(event.created_at)} · ${event.message}${event.detail ? ` — ${event.detail}` : ''}`)
  ]);
  const report = [
    '# The Guardian run report',
    '',
    `Exported: ${dateTime(data.exportedAt)}`,
    '',
    'Research runs only. Synthetic controller demos are excluded.',
    '',
    '| Run ID | Method | Status | Created | Stopping reason |',
    '|---|---|---|---|---|',
    ...(rows.length ? rows : ['| No research runs | — | — | — | No data |']),
    ...details,
    '',
    `Prompt revisions included in JSON export: ${data.promptRevisions.length}.`,
    `Unrecorded artifact types: ${data.unrecordedArtifacts.join(', ')}.`,
    '',
    'This report does not imply a security result when checks are missing or preflight failed.'
  ].join('\n');
  download('guardian-report.md', report, 'text/markdown');
}
async function loadProfile() {
  const { data } = await api('/api/profile');
  state.profile = data;
  const details = $('#profile-details');
  details.replaceChildren();
  for (const [label, value] of [
    ['Target', `${data.name} ${data.version}`],
    ['Git tag', data.gitTag],
    ['Pinned source', data.gitCommit],
    ['Container digest', 'Unavailable'],
    ['Environment', data.environmentStatus]
  ]) {
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value;
    details.append(dt, dd);
  }
  const requirements = $('#requirements');
  requirements.replaceChildren();
  for (const requirement of data.requirements) {
    const item = document.createElement('div'); item.className = 'requirement';
    const title = document.createElement('strong'); title.textContent = `${requirement.id} · ${requirement.title}`;
    item.append(title, makeTag(requirement.essential ? 'Essential' : 'Optional', requirement.essential ? 'warn-tag' : 'neutral'));
    const description = document.createElement('small'); description.textContent = `${requirement.expected} Status: ${requirement.status}.`;
    item.append(description);
    requirements.append(item);
  }
}
async function refreshProviders() {
  const { data } = await api('/api/providers');
  renderProviders(data);
}
function tokenMeterCard(run) {
  const card = document.createElement('div');
  card.className = 'provider-card';
  const head = document.createElement('div');
  head.className = 'provider-card-head';
  const title = document.createElement('strong');
  title.textContent = `${run.modelKey} · ${dateTime(run.startedAt)}`;
  head.append(title, makeTag(run.status, statusClass(run.status)));
  const detail = document.createElement('p');
  detail.textContent = run.status === 'completed'
    ? `Synthetic fixture usage: ${run.inputTokens.toLocaleString()} input + ${run.outputTokens.toLocaleString()} output = ${run.totalTokens.toLocaleString()} tokens; budget ${run.budgetUsed.toLocaleString()} / ${run.budgetLimit.toLocaleString()}, ${run.budgetRemaining.toLocaleString()} remaining. Pre-call refusal check: ${run.budgetGateVerified ? 'passed' : 'failed'}. Response: ${run.responsePreview || 'none'}.`
    : run.error || 'No usage was recorded.';
  card.append(head, detail);
  return card;
}
async function refreshTokenMeter() {
  const { data } = await api('/api/token-meter');
  state.tokenMeter = data;
  const integration = data.integration;
  const statusTag = $('#token-meter-status-tag');
  statusTag.textContent = integration.available ? `Integrated · v${integration.upstreamVersion}` : 'Unavailable';
  statusTag.className = `tag ${integration.available ? 'green-tag' : 'warn-tag'}`;
  $('#token-meter-status').textContent = integration.available
    ? `${integration.upstream} · ${integration.upstreamCommit} · ${integration.pythonVersion}. Ledger persists in Guardian local data.`
    : 'TokenMeter source files or a usable Python runtime are missing.';
  $('#token-meter-test').disabled = !integration.available || data.active;
  $('#token-meter-test').textContent = data.active ? 'Synthetic check running…' : 'Run synthetic end-to-end check';
  const latest = data.runs[0];
  const latestBox = $('#token-meter-latest');
  latestBox.hidden = !latest;
  latestBox.replaceChildren();
  if (latest) latestBox.append(tokenMeterCard(latest));
  const history = $('#token-meter-history');
  history.replaceChildren();
  if (!data.runs.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-row';
    empty.textContent = 'No token-meter fixture checks have been run.';
    history.append(empty);
    return;
  }
  for (const run of data.runs) history.append(tokenMeterCard(run));
}
async function runTokenMeterTest() {
  const button = $('#token-meter-test');
  button.disabled = true;
  button.textContent = 'Running local fixture…';
  try {
    const { data } = await api('/api/token-meter/test', { method: 'POST', body: '{}' });
    await refreshTokenMeter();
    showToast(data.status === 'completed' ? 'Synthetic TokenMeter pipeline completed; counts are fabricated.' : data.error || 'Synthetic TokenMeter pipeline failed.');
  } catch (error) {
    await refreshTokenMeter().catch(() => {});
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Run synthetic end-to-end check';
  }
}
function switchPage(page) {
  for (const name of ['overview', 'workflow', 'memory', 'system']) $(`#page-${name}`).hidden = name !== page;
  document.querySelectorAll('.nav').forEach(button => button.classList.toggle('active', button.dataset.page === page));
  $('#page-title').textContent = ({ overview: 'Experiment overview', workflow: 'Repair workflow', memory: 'Feedback loop & prompt memory', system: 'System & requirements' })[page];
}
async function init() {
  try {
    await api('/api/health');
    setConnection(true, 'Connected');
    await Promise.all([loadRuns(), loadProfile(), loadDraft(), refreshProviders(), refreshTokenMeter()]);
    const previous = localStorage.getItem('guardian-selected-run');
    if (previous && state.runs.some(run => run.id === previous)) await selectRun(previous);
  } catch (error) {
    setConnection(false, 'Backend unavailable');
    showToast(error.message);
  }
  setInterval(() => loadRuns().catch(() => setConnection(false, 'Reconnecting')), 2500);
}

document.querySelectorAll('.nav').forEach(button => button.addEventListener('click', () => { location.hash = button.dataset.page; }));
$('#method').addEventListener('change', () => { $('#preflight-result').hidden = true; });
$('#model').addEventListener('change', () => state.providers && renderProviders(state.providers));
$('#preflight').addEventListener('click', runPreflight);
$('#start-research').addEventListener('click', startResearch);
$('#start-demo').addEventListener('click', startDemo);
$('#save-draft').addEventListener('click', saveDraft);
$('#export-json').addEventListener('click', () => exportJson().catch(error => showToast(error.message)));
$('#export-csv').addEventListener('click', exportCsv);
$('#export-report').addEventListener('click', () => exportReport().catch(error => showToast(error.message)));
$('#refresh-providers').addEventListener('click', () => refreshProviders().catch(error => showToast(error.message)));
$('#token-meter-test').addEventListener('click', () => runTokenMeterTest().catch(error => showToast(error.message)));
window.addEventListener('beforeunload', () => state.stream?.close());
init();

function loadPageFromHash() {
  const page = location.hash.slice(1);
  switchPage(['workflow', 'memory', 'system'].includes(page) ? page : 'overview');
}
window.addEventListener('hashchange', loadPageFromHash);
loadPageFromHash();