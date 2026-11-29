import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-onboarding-'));
process.env.VAGAS_DB_PATH = join(folder, 'onboarding.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
after(() => {
  hub.closeHub();
  core.close();
  rmSync(folder, { recursive: true, force: true });
});

const answers = {
  name: 'Ana Souza',
  job: { keywords: 'motion, editor de vídeo', localities: 'Recife', remote_only: false, exclude_senior: true, portfolio_url: 'https://ana.example', profile_summary: 'Motion designer.' },
  routines: [{ title: 'Ração dos cachorros', time: '08:00' }, { title: 'Estudar', time: '' }],
  automation: { daily_search: true, search_time: '06:30', routine_reminders: true }
};

test('instalação nova pede a entrevista; respostas inválidas não gravam nada', () => {
  assert.deepEqual(hub.getProfile(), { name: '', onboarded: false });
  assert.throws(() => hub.completeOnboarding({ ...answers, routines: [{ title: 'Água', time: '25:00' }] }), /Horário inválido/);
  assert.throws(() => hub.completeOnboarding({ ...answers, job: { ...answers.job, portfolio_url: 'ftp://x' } }), /portfólio/);
  assert.throws(() => hub.completeOnboarding({ ...answers, automation: { search_time: '7h' } }), /Horário da busca/);
  assert.equal(hub.getProfile().onboarded, false);
  assert.equal(hub.routinesForDay('2026-11-29').length, 0);
});

test('concluir grava perfil, preferências, rotina e automação de uma vez', () => {
  const result = hub.completeOnboarding(answers);
  assert.deepEqual(result.profile, { name: 'Ana Souza', onboarded: true });
  assert.equal(result.routines_added, 2);
  const prefs = hub.getJobPreferences();
  assert.equal(prefs.keywords, 'motion, editor de vídeo');
  assert.equal(prefs.localities, 'Recife');
  assert.equal(prefs.portfolio_url, 'https://ana.example/');
  assert.equal(hub.getAutomation().search_time, '06:30');
  assert.equal(hub.getHub('2026-11-29').profile.name, 'Ana Souza');
});

test('refazer não duplica atividades e pular só marca como visto', () => {
  const again = hub.completeOnboarding({ ...answers, routines: [{ title: 'ração dos cachorros', time: '09:00' }, { title: 'Exercício', time: '18:00' }] });
  assert.equal(again.routines_added, 1);
  assert.deepEqual(hub.routinesForDay('2026-11-29').map(r => r.title).sort(), ['Estudar', 'Exercício', 'Ração dos cachorros']);
  hub.completeOnboarding({ skip: true, name: '' });
  assert.deepEqual(hub.getProfile(), { name: '', onboarded: true });
  assert.equal(hub.getJobPreferences().keywords, 'motion, editor de vídeo', 'pular não apaga preferências');
});
