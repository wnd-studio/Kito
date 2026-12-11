import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LEGACY_JOB_PREFERENCES, DEFAULT_JOB_PREFERENCES } from '../job-preferences.mjs';

const folder = mkdtempSync(join(tmpdir(), 'kito-search-'));
process.env.VAGAS_DB_PATH = join(folder, 'search.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
const { searchJobs, resetSearchThrottle } = await import('../job-search.mjs');
after(() => {
  hub.closeHub();
  core.close();
  rmSync(folder, { recursive: true, force: true });
});
beforeEach(() => resetSearchThrottle());

const at = new Date('2026-11-20T12:00:00Z');
const only = (...sources) => ({ ...LEGACY_JOB_PREFERENCES, sources });
const json = body => ({ ok: true, status: 200, json: async () => body });
const page = title => ({ ok: true, status: 200, text: async () => `<html><h1>${title}</h1></html>` });

const remotiveJob = (id, changes = {}) => ({
  title: 'Motion &amp; Video Designer', company_name: 'Creative Studio',
  candidate_required_location: 'Worldwide',
  description: '<p>After Effects, Premiere e animação de vídeos.</p>',
  url: `https://remotive.com/remote-jobs/design/motion-${id}`,
  job_type: 'full_time', publication_date: '2026-11-19T10:00:00', ...changes
});

// Roteia as chamadas: APIs devolvem JSON e páginas de anúncio devolvem o título.
function router({ remotive = [], arbeitnow = [], remoteok = [], jobicy = [], himalayas = [], wwr = '', nomads = [], remotar = [], pages = {}, statuses = {}, failures = {} } = {}) {
  const calls = [];
  const fetchImpl = async (raw, options) => {
    const url = String(raw);
    calls.push({ url, options });
    for (const [key, response] of Object.entries(failures)) if (url.includes(key)) return response;
    if (url.startsWith('https://remotive.com/api/')) return json({ jobs: remotive });
    if (url.startsWith('https://www.arbeitnow.com/api/')) return json({ data: arbeitnow, links: { next: null } });
    if (url === 'https://remoteok.com/api') return json([{ legal: 'API Terms' }, ...remoteok]);
    if (url.startsWith('https://jobicy.com/api/')) return json({ jobs: jobicy });
    if (url.startsWith('https://himalayas.app/jobs/api')) return json({ jobs: typeof himalayas === 'function' ? himalayas(url) : himalayas });
    if (url === 'https://weworkremotely.com/remote-jobs.rss') return { ok: true, status: 200, text: async () => wwr };
    if (url === 'https://www.workingnomads.com/api/exposed_jobs/') return json(nomads);
    if (url.startsWith('https://api.remotar.com.br/jobs?')) return json({ data: remotar });
    if (url in statuses) return { ok: statuses[url] >= 200 && statuses[url] < 300, status: statuses[url], text: async () => '<div id="app"></div>' };
    if (url in pages) return page(pages[url]);
    return { ok: false, status: 404, text: async () => 'removido' };
  };
  return { fetchImpl, calls };
}

test('verifica título com entidade HTML, grava vaga e rejeita duplicata', async () => {
  const job = remotiveJob('valid');
  const { fetchImpl, calls } = router({ remotive: [job], pages: { [job.url]: 'Motion &amp; Video Designer' } });
  const first = await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  assert.equal(first.added, 1);
  assert.equal(first.source, 'Remotive');
  assert.deepEqual(first.sources.map(source => [source.id, source.added]), [['remotive', 1]]);
  assert.ok(calls.every(call => call.options.headers['User-Agent'] === 'Kito-Desktop'));
  const second = await searchJobs({ fetchImpl, at, preferences: only('remotive'), minIntervalMs: 0 });
  assert.equal(second.added, 0);
  assert.equal(second.duplicates, 1);
  const records = core.list();
  assert.equal(records.length, 1);
  assert.equal(records[0].status, 'pending_review');
  assert.equal(records[0].channel, 'form');
  assert.ok(records[0].verified_at);
  assert.match(records[0].match_reason, /Cargo cita/);
  assert.ok(Number.isInteger(records[0].match_score));
});

test('exclui anúncios inativos, links de outro domínio e localizações restritas', async () => {
  const removed = remotiveJob('removed', { company_name: 'Gone Co' });
  const values = [removed, remotiveJob('unsafe', { title: 'Motion Editor', url: 'https://example.net/job' }),
    remotiveJob('canada', { title: 'Motion Animator', candidate_required_location: 'Canada Only' })];
  const { fetchImpl } = router({ remotive: values, pages: { [removed.url]: 'This job has been removed' } });
  const result = await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  assert.equal(result.added, 0);
  assert.equal(result.excluded, 3);
  assert.equal(core.list().length, 1);
});

test('falha em todas as fontes registra execução com erro sem criar vagas', async () => {
  const fetchImpl = async () => ({ ok: false, status: 503 });
  await assert.rejects(searchJobs({ fetchImpl, at, preferences: only('remotive', 'jobicy') }), /HTTP 503/);
  assert.equal(core.recentRuns()[0].status, 'failed');
  assert.equal(core.list().length, 1);
});

test('cada fonte é adaptada e uma falha não derruba as demais', async () => {
  const arbeit = { title: 'Junior Motion Designer', company_name: 'Berlin Motion', url: 'https://www.arbeitnow.com/jobs/companies/bm/motion-1',
    location: 'Worldwide', remote: true, job_types: ['Full Time'], tags: ['Design'], description: '<p>Animação</p>', created_at: 1795600000 };
  const remoteok = { id: '77', position: 'Video Editor', company: 'Clipper', url: 'https://remoteOK.com/remote-jobs/video-editor-77',
    location: 'LATAM', tags: ['video'], salary_min: 30000, salary_max: 42000, description: 'Edição de vídeo em Premiere.', date: '2026-11-19T05:00:00+00:00' };
  const jobicy = { id: 9, jobTitle: 'Graphic Designer (Illustrator)', companyName: 'Ink Co', url: 'https://jobicy.com/jobs/9-graphic-designer',
    jobGeo: 'Anywhere', jobType: ['Full-Time'], jobLevel: 'Midweight', jobIndustry: ['Design & Multimedia'],
    jobDescription: '<p>Illustrator e Photoshop.</p>', pubDate: '2026-11-19T18:00:00+00:00', salaryMin: 2000, salaryMax: 3000, salaryCurrency: 'USD', salaryPeriod: 'monthly' };
  const { fetchImpl } = router({
    arbeitnow: [arbeit], remoteok: [remoteok], jobicy: [jobicy],
    pages: { [arbeit.url]: arbeit.title, 'https://remoteok.com/remote-jobs/video-editor-77': 'Video Editor', [jobicy.url]: jobicy.jobTitle },
    failures: { 'remotive.com/api': { ok: true, status: 200, json: async () => { throw SyntaxError('bad'); } } }
  });
  const result = await searchJobs({ fetchImpl, at, preferences: only('remotive', 'arbeitnow', 'remoteok', 'jobicy') });
  const byId = Object.fromEntries(result.sources.map(source => [source.id, source]));
  assert.match(byId.remotive.error, /dados inválidos/);
  assert.equal(byId.arbeitnow.added, 1);
  assert.equal(byId.remoteok.added, 1);
  assert.equal(byId.jobicy.added, 1);
  assert.equal(result.added, 3);
  assert.equal(result.source, 'Arbeitnow, Remote OK, Jobicy');
  const imported = core.list().find(item => item.source === 'Remote OK');
  assert.equal(imported.compensation, 'US$ 30.000–42.000/ano');
  assert.equal(imported.location, 'Remoto · LATAM');
  assert.match(core.recentRuns()[0].notes, /Remotive: A fonte retornou dados inválidos/);
});

test('mesma vaga em duas fontes entra uma única vez', async () => {
  const a = remotiveJob('cross', { title: 'Motion Lead Artist', company_name: 'Twin Studio' });
  const b = { id: 9001, jobTitle: 'Motion Lead Artist', companyName: 'Twin Studio', url: 'https://jobicy.com/jobs/9001-animation',
    jobGeo: 'Worldwide', jobType: ['Full-Time'], jobDescription: 'Animação 2D.', pubDate: '2026-11-19T10:00:00Z' };
  const { fetchImpl } = router({ remotive: [a], jobicy: [b], pages: { [a.url]: a.title, [b.url]: b.jobTitle } });
  const result = await searchJobs({ fetchImpl, at, preferences: { ...only('remotive', 'jobicy'), exclude_senior: false } });
  assert.equal(result.added, 1);
  assert.equal(result.duplicates, 1);
});

test('vaga presencial fora da região e remota restrita a outro país não são abertas', async () => {
  const onsite = { title: 'Motion Designer', company_name: 'Munich Media', url: 'https://www.arbeitnow.com/jobs/companies/mm/motion-2',
    location: 'Munich', remote: false, job_types: [], tags: [], description: 'Motion', created_at: 1795600000 };
  const usOnly = { id: '88', position: 'Motion Designer', company: 'US Corp', url: 'https://remoteok.com/remote-jobs/motion-88',
    location: 'US Only', tags: [], description: 'Motion', date: '2026-11-19T05:00:00+00:00' };
  const { fetchImpl, calls } = router({ arbeitnow: [onsite], remoteok: [usOnly],
    pages: { [onsite.url]: onsite.title, [usOnly.url]: usOnly.position } });
  const result = await searchJobs({ fetchImpl, at, preferences: only('arbeitnow', 'remoteok') });
  assert.equal(result.added, 0);
  assert.equal(result.excluded, 2);
  assert.ok(!calls.some(call => call.url === onsite.url || call.url === usOnly.url));
});

test('anúncio antigo ou com página divergente não é importado', async () => {
  const old = remotiveJob('old', { title: 'Motion Artist', publication_date: '2026-08-01T10:00:00' });
  const mismatch = remotiveJob('mismatch', { title: 'Video Editor Pro' });
  const { fetchImpl } = router({ remotive: [old, mismatch], pages: { [old.url]: 'Motion Artist', [mismatch.url]: 'Outra vaga' } });
  const result = await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  assert.equal(result.added, 0);
  assert.equal(result.excluded, 2);
});

test('exige palavras-chave e respeita intervalo mínimo entre consultas', async () => {
  const { fetchImpl } = router();
  await assert.rejects(searchJobs({ fetchImpl, at, preferences: DEFAULT_JOB_PREFERENCES }), /palavras-chave/);
  await assert.rejects(searchJobs({ fetchImpl, at, preferences: { ...LEGACY_JOB_PREFERENCES, sources: [] } }), /fonte/);
  await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  const soon = await searchJobs({ fetchImpl, at: new Date(at.getTime() + 60000), preferences: only('remotive') });
  assert.equal(soon.sources[0].skipped, true);
});

test('falha de uma fonte libera nova tentativa em pouco tempo e destaques ficam em campo próprio', async () => {
  const job = remotiveJob('retry', { company_name: 'Retry Studio' });
  const failing = router({ remotive: [job], failures: { 'remotive.com/api/': { ok: false, status: 503, json: async () => ({}) } } });
  await assert.rejects(searchJobs({ fetchImpl: failing.fetchImpl, at, preferences: only('remotive') }), /Nenhuma fonte/);
  const working = router({ remotive: [job], pages: { [job.url]: 'Motion &amp; Video Designer' } });
  const soon = new Date(at.getTime() + 61_000);
  const retry = await searchJobs({ fetchImpl: working.fetchImpl, at: soon, preferences: only('remotive') });
  assert.equal(retry.sources[0].skipped, false);
  assert.equal(retry.added, 1);
  const again = await searchJobs({ fetchImpl: working.fetchImpl, at: new Date(soon.getTime() + 61_000), preferences: only('remotive') });
  assert.equal(again.sources[0].skipped, true, 'após sucesso, o intervalo normal da fonte volta a valer');
  const saved = core.list().find(row => row.source_url === job.url);
  const stored = JSON.parse(saved.match_highlights);
  assert.ok(stored.highlights.some(item => /Cargo cita/.test(item)));
  assert.ok(stored.matched_keywords.length > 0);
});

const himalayasJob = (slug, changes = {}) => ({
  title: 'Motion Designer', companyName: 'Northern Lights', employmentType: 'Full Time', seniority: ['Mid-level'],
  locationRestrictions: ['Brazil', 'Argentina'], categories: ['Motion-Designer'], parentCategories: ['Design'],
  description: '<p>After Effects e animação.</p>', pubDate: 1795600000, minSalary: 30000, maxSalary: 40000, currency: 'USD', salaryPeriod: 'annual',
  guid: `https://himalayas.app/companies/nl/jobs/${slug}`, applicationLink: `https://himalayas.app/companies/nl/jobs/${slug}?utm_source=api`,
  ...changes
});

test('Himalayas busca por palavra-chave e aceita a listagem oficial quando a página bloqueia leitura', async () => {
  const brazil = himalayasJob('motion-br');
  const usOnly = himalayasJob('motion-us', { companyName: 'US Motion', locationRestrictions: ['United States'] });
  const removed = himalayasJob('motion-gone', { companyName: 'Gone Studio' });
  const { fetchImpl, calls } = router({
    himalayas: url => url.includes('q=motion') ? [brazil, usOnly, removed] : [],
    statuses: { [brazil.guid]: 403, [removed.guid]: 404 }
  });
  const prefs = { ...LEGACY_JOB_PREFERENCES, keywords: 'motion, editor de vídeo, design', sources: ['himalayas'] };
  const result = await searchJobs({ fetchImpl, at, preferences: prefs });
  const queries = calls.filter(call => call.url.startsWith('https://himalayas.app/jobs/api/search')).map(call => decodeURIComponent(new URL(call.url).searchParams.get('q')));
  assert.deepEqual(queries, ['motion', 'editor de vídeo', 'design', 'motion designer', 'video editor']);
  assert.equal(result.added, 1, 'só a vaga aberta ao Brasil; a removida (404) não entra');
  const saved = core.list().find(item => item.company === 'Northern Lights');
  assert.equal(saved.source_url, brazil.guid, 'link sem utm');
  assert.equal(saved.location, 'Remoto · Brazil, Argentina');
  assert.equal(saved.compensation, 'US$ 30.000–40.000/ano');
  assert.match(saved.verification_notes || JSON.stringify(saved), /listagem oficial de Himalayas/);
  assert.ok(!core.list().some(item => item.company === 'Gone Studio' || item.company === 'US Motion'));
});

test('We Work Remotely: lê o RSS, separa empresa do cargo e confirma pela página', async () => {
  const link = 'https://weworkremotely.com/remote-jobs/pixel-co-video-editor';
  const wwr = `<?xml version="1.0"?><rss version="2.0"><channel>
    <item><title>Pixel Co: Video Editor</title><region>Anywhere in the World</region><type>Full-Time</type>
      <category>Design</category><skills>Premiere, Video</skills>
      <description>&lt;p&gt;Edição de vídeo &amp;amp; motion.&lt;/p&gt;</description>
      <pubDate>Thu, 19 Nov 2026 10:00:00 +0000</pubDate><link>${link}</link></item>
    <item><title>Bank: Accountant</title><region>USA Only</region><link>https://weworkremotely.com/remote-jobs/bank-accountant</link></item>
  </channel></rss>`;
  const { fetchImpl } = router({ wwr, pages: { [link]: 'Video Editor' } });
  const result = await searchJobs({ fetchImpl, at, preferences: only('weworkremotely') });
  assert.equal(result.added, 1);
  const saved = core.list().find(item => item.source_url === link);
  assert.equal(saved.company, 'Pixel Co');
  assert.equal(saved.title, 'Video Editor');
  assert.match(saved.description, /Edição de vídeo & motion/);
});

test('sinônimos: "editor de vídeo" encontra Videomaker; Working Nomads redireciona e entra pela listagem', async () => {
  const url = 'https://www.workingnomads.com/job/go/5001/';
  const nomads = [
    { url, title: 'Videomaker', company_name: 'Reels Lab', category_name: 'Design', tags: 'video,social', location: 'Brazil', pub_date: '2026-11-19T10:00:00-03:00', description: '<p>Vídeos curtos.</p>' },
    { url: 'https://www.workingnomads.com/job/go/5002/', title: 'Backend Engineer', company_name: 'Infra', category_name: 'Development', tags: 'go', location: 'Worldwide', pub_date: '2026-11-19T10:00:00Z', description: 'Go' }
  ];
  const { fetchImpl } = router({ nomads, statuses: { [url]: 302 } });
  const prefs = { ...LEGACY_JOB_PREFERENCES, keywords: 'editor de vídeo', sources: ['workingnomads'] };
  const result = await searchJobs({ fetchImpl, at, preferences: prefs });
  assert.equal(result.added, 1);
  const saved = core.list().find(item => item.company === 'Reels Lab');
  assert.match(saved.match_reason, /Cargo cita editor de vídeo/);
});

test('fonte sem apiEvidence continua exigindo o título na página', async () => {
  const job = remotiveJob('blocked', { title: 'Motion Generalist', company_name: 'Blocked Co' });
  const { fetchImpl } = router({ remotive: [job], statuses: { [job.url]: 403 } });
  const result = await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  assert.equal(result.added, 0);
});

test('busca simultânea é recusada sem consultar as fontes de novo', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const fetchImpl = async () => { await gate; return json({ jobs: [] }); };
  const first = searchJobs({ fetchImpl, at, preferences: only('remotive'), minIntervalMs: 0 });
  await assert.rejects(searchJobs({ fetchImpl, at, preferences: only('remotive'), minIntervalMs: 0 }), error => error.code === 'busy');
  release();
  await first;
});

test('diagnóstico conta motivos, guarda amostras da área do usuário e fica salvo na execução', async () => {
  const usOnly = remotiveJob('diag-us', { title: 'Motion Designer', company_name: 'US Studio', candidate_required_location: 'USA Only' });
  const offArea = remotiveJob('diag-off', { title: 'Accountant', company_name: 'Numbers' });
  const removed = remotiveJob('diag-gone', { title: 'Motion Artist', company_name: 'Gone' });
  const { fetchImpl } = router({ remotive: [usOnly, offArea, removed] });
  const result = await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  const reasons = Object.fromEntries(result.diagnostics.reasons.map(entry => [entry.reason, entry.count]));
  assert.equal(reasons['Cargo fora das suas áreas'], 1);
  assert.equal(reasons['Remota, mas não aceita candidatos do Brasil'], 1);
  assert.equal(reasons['Anúncio removido ou não confirmado'], 1);
  assert.deepEqual(result.diagnostics.samples.map(sample => sample.company).sort(), ['Gone', 'US Studio'], 'cargo fora da área não vira amostra');
  const stored = JSON.parse(core.recentRuns()[0].details);
  assert.equal(stored.diagnostics.reasons.length, 3);
  assert.equal(stored.trigger, 'manual');
});

test('Remotar: vaga brasileira entra pela página; promoção, banco de talentos e treino de IA ficam fora', async () => {
  const entry = (id, title, changes = {}) => ({ id, title, type: 'remote', company: { name: `Estúdio ${id}` },
    description: '<p>After Effects e Premiere.</p>', createdAt: '2026-11-19T10:00:00-03:00',
    jobTags: [{ tag: { name: '💼 PJ' } }], ...changes });
  const remotar = [entry(1, 'Motion Designer Remotar'), entry(2, 'Staff Software Engineer, App Promotion'),
    entry(3, 'Banco de Talentos - Motion Designer'), entry(4, 'AI Trainer - Animation Expert'),
    entry(5, 'Product Designer')];
  const link = 'https://remotar.com.br/job/1';
  const { fetchImpl } = router({ remotar, pages: { [link]: 'Motion Designer Remotar' } });
  const prefs = { ...LEGACY_JOB_PREFERENCES, keywords: 'motion, designer gráfico', sources: ['remotar'] };
  const result = await searchJobs({ fetchImpl, at, preferences: prefs });
  assert.equal(result.added, 1);
  const saved = core.list().find(item => item.source_url === link);
  assert.equal(saved.contract_type, 'PJ');
  assert.match(saved.match_reason, /Freelance ou contrato/);
});

test('vaga já registrada não ocupa o lugar de vaga nova da mesma empresa', async () => {
  const make = n => remotiveJob(`fila-${n}`, { title: `Motion Designer ${n}`, company_name: 'Fila Studio' });
  const jobs = [make('A'), make('B'), make('C')];
  const pages = Object.fromEntries(jobs.map(job => [job.url, job.title]));
  const { fetchImpl } = router({ remotive: jobs, pages });
  const first = await searchJobs({ fetchImpl, at, preferences: only('remotive') });
  const second = await searchJobs({ fetchImpl, at, preferences: only('remotive'), minIntervalMs: 0 });
  assert.deepEqual([first.added, second.added, second.duplicates], [2, 1, 2]);
});
