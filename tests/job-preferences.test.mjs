import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateJobPreferences, resolveJobPreferences, DEFAULT_JOB_PREFERENCES, LEGACY_JOB_PREFERENCES,
  JOB_SOURCE_IDS, DEFAULT_REMOTE_ELIGIBILITY } from '../job-preferences.mjs';
import { assessJob } from '../job-match.mjs';

test('preferências salvas em versões anteriores continuam válidas e sem campos novos', () => {
  const stored = { keywords: 'UX, produto', excluded_terms: 'telemarketing', localities: 'Recife, Brasil',
    remote_only: true, exclude_senior: true, exclude_unpaid: true, min_score: 75 };
  assert.deepEqual(validateJobPreferences(stored), stored);
  assert.deepEqual(validateJobPreferences(LEGACY_JOB_PREFERENCES), LEGACY_JOB_PREFERENCES);
  const resolved = resolveJobPreferences(stored);
  assert.equal(resolved.portfolio_url, '');
  assert.equal(resolved.profile_summary, '');
  assert.equal(resolved.remote_eligibility, DEFAULT_REMOTE_ELIGIBILITY);
  assert.deepEqual([...resolved.sources], [...JOB_SOURCE_IDS]);
});

test('campos opcionais são validados e normalizados', () => {
  const base = { ...DEFAULT_JOB_PREFERENCES };
  const saved = validateJobPreferences({ ...base, portfolio_url: ' https://meu.portfolio.dev ', profile_summary: '  Designer júnior. ',
    remote_eligibility: 'Brasil,  LATAM', sources: ['jobicy', 'remotive'] });
  assert.equal(saved.portfolio_url, 'https://meu.portfolio.dev/');
  assert.equal(saved.profile_summary, 'Designer júnior.');
  assert.equal(saved.remote_eligibility, 'Brasil, LATAM');
  assert.deepEqual(saved.sources, ['remotive', 'jobicy']);
  for (const invalid of [{ portfolio_url: 'javascript:alert(1)' }, { portfolio_url: 'http://localhost:3000' },
    { sources: ['linkedin'] }, { sources: 'remotive' }, { profile_summary: 'x'.repeat(1201) }, { remote_eligibility: 7 }]) {
    assert.throws(() => validateJobPreferences({ ...base, ...invalid }), Error, JSON.stringify(invalid));
  }
  assert.equal(validateJobPreferences({ ...base, portfolio_url: '' }).portfolio_url, '');
});

test('avaliação explica por que a vaga combina', () => {
  const at = new Date('2026-11-20T12:00:00Z');
  const item = { company: 'Studio', title: 'Junior Motion Designer', source: 'Teste', source_url: 'https://example.com/1',
    application_url: 'https://example.com/1', location: 'Remoto · Worldwide', contract_type: 'Full time',
    compensation: 'US$ 2.000/mês', requirements: 'After Effects e Premiere.', description: 'Animação para redes.',
    match_reason: 'Pendente', cover_letter: 'Olá', posted_at: '2026-11-19T12:00:00Z',
    verification: { status: 'verified', checked_at: at.toISOString(), notes: 'Página pública aberta e título confirmado.' } };
  const result = assessJob(item, at, { ...DEFAULT_JOB_PREFERENCES, keywords: 'motion, after effects, ux' });
  assert.equal(result.accepted, true);
  assert.deepEqual(result.matched_keywords, ['motion', 'after effects']);
  assert.ok(result.highlights.includes('Cargo cita motion'));
  assert.ok(result.highlights.includes('Trabalho remoto'));
  assert.ok(result.highlights.includes('Remuneração informada'));
  assert.ok(result.highlights.includes('Publicada nos últimos 3 dias'));
  assert.equal(result.score, Object.values(result.breakdown).reduce((a, b) => a + b, 0));
  const rejected = assessJob({ ...item, title: 'Motion Designer', description: 'Vaga de telemarketing.' }, at,
    { ...DEFAULT_JOB_PREFERENCES, keywords: 'motion', excluded_terms: 'telemarketing' });
  assert.equal(rejected.accepted, false);
  assert.match(rejected.reason, /telemarketing/);
  assert.deepEqual(rejected.highlights, []);
});

test('fontes novas entram ligadas para quem já tinha escolhido fontes, sem religar as desligadas', async () => {
  const { upgradeSources, JOB_SOURCE_IDS } = await import('../job-preferences.mjs');
  const old = { sources: ['remotive', 'jobicy'] };
  const upgraded = upgradeSources(old);
  assert.deepEqual(upgraded.sources, ['remotive', 'jobicy', 'himalayas', 'weworkremotely', 'workingnomads', 'remotar']);
  assert.deepEqual(upgraded.known_sources, [...JOB_SOURCE_IDS]);
  assert.equal(upgradeSources({ sources: ['remotive'], known_sources: [...JOB_SOURCE_IDS] }), null, 'escolha atual é respeitada');
  assert.equal(upgradeSources({ keywords: 'x' }), null, 'sem lista salva, todas as fontes já valem');
});
