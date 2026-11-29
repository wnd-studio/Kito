import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-automation-'));
process.env.VAGAS_DB_PATH = join(folder, 'automation.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
const { automationTick, dailySearchDue, dueReminders, localDay } = await import('../automation.mjs');
after(() => {
  hub.closeHub();
  core.close();
  rmSync(folder, { recursive: true, force: true });
});

// Datas no fuso local do computador, como o aplicativo usa.
const at = (hour, minute = 0, day = 20) => new Date(2026, 10, day, hour, minute, 0);
const settings = { daily_search: true, search_time: '07:00', routine_reminders: true };

test('busca diária só vale a partir do horário, uma vez por dia, com nova tentativa após falha', () => {
  assert.equal(dailySearchDue(at(6, 59), settings, {}), false);
  assert.equal(dailySearchDue(at(7, 0), settings, {}), true);
  assert.equal(dailySearchDue(at(15, 0), settings, {}), true, 'PC desligado às 7h: busca ao abrir');
  assert.equal(dailySearchDue(at(9, 0), settings, { last_search_day: localDay(at(7)) }), false);
  assert.equal(dailySearchDue(at(9, 0, 21), settings, { last_search_day: localDay(at(7)) }), true);
  assert.equal(dailySearchDue(at(7, 10), settings, { last_search_attempt_at: at(7, 0).toISOString() }), false);
  assert.equal(dailySearchDue(at(7, 31), settings, { last_search_attempt_at: at(7, 0).toISOString() }), true);
  assert.equal(dailySearchDue(at(9, 0), { ...settings, daily_search: false }, {}), false);
});

test('lembrete aparece na hora, some após 1 h, ignora feitas e já avisadas', () => {
  const routines = [
    { id: 1, title: 'Ração dos cachorros', time: '08:00', done: 0 },
    { id: 2, title: 'Caminhada', time: '08:00', done: 1 },
    { id: 3, title: 'Leitura', time: '', done: 0 },
    { id: 4, title: 'Remédio', time: '08:30', done: 0 }
  ];
  assert.deepEqual(dueReminders(at(7, 59), routines).map(r => r.id), []);
  assert.deepEqual(dueReminders(at(8, 0), routines).map(r => r.id), [1]);
  assert.deepEqual(dueReminders(at(8, 45), routines, [1]).map(r => r.id), [4]);
  assert.deepEqual(dueReminders(at(9, 0), routines).map(r => r.id), [4], 'janela de 1 h encerrada para 08:00');
});

test('ciclo completo: lembra a rotina uma vez e busca vagas uma vez por dia', async () => {
  const { id } = hub.addRoutine({ title: 'Ração dos cachorros', time: '07:00' });
  const notes = [];
  let searches = 0;
  const search = async options => {
    searches++;
    assert.equal(options.trigger, 'auto');
    return { added: 3, found: 40, source: 'Himalayas' };
  };
  const pending = [{ id: 'a', title: 'Motion Designer', company: 'Studio' }, { id: 'b', title: 'Video Editor', company: 'Clip' }, { id: 'c', title: 'Animador', company: 'Toon' }];
  const marked = [];
  const deps = { notify: note => notes.push(note), search, pendingJobs: () => pending, markJobsNotified: jobId => marked.push(jobId) };

  const first = await automationTick({ now: at(7, 2), ...deps });
  assert.equal(first.reminders, 1);
  assert.equal(first.search.added, 3);
  assert.deepEqual(notes.map(note => note.kind), ['routine', 'jobs']);
  assert.equal(notes[0].title, 'Hora de: Ração dos cachorros');
  assert.equal(notes[1].title, '3 vagas novas chegaram');
  assert.match(notes[1].body, /Motion Designer \(Studio\) · Video Editor \(Clip\) e mais 1/);
  assert.deepEqual(marked, ['a', 'b', 'c'], 'um aviso resumido substitui os avisos por vaga');

  await automationTick({ now: at(7, 30), ...deps });
  assert.equal(notes.length, 2, 'reabrir ou repetir o ciclo não repete avisos');
  assert.equal(searches, 1);
  assert.equal(hub.getHub(localDay(at(7))).automation.last_search.added, 3);

  // Marcada como feita no dia seguinte: sem lembrete.
  hub.routineDay(id, localDay(at(7, 0, 21)), true);
  const next = await automationTick({ now: at(7, 5, 21), ...deps });
  assert.equal(next.reminders, 0);
  assert.equal(searches, 2);
});

test('falta de palavras-chave pausa o dia; falha de rede tenta de novo', async () => {
  const notes = [];
  const configFail = async () => { throw Object.assign(Error('Defina áreas e palavras-chave'), { code: 'config' }); };
  const result = await automationTick({ now: at(8, 0, 22), notify: n => notes.push(n), search: configFail });
  assert.equal(result.search.status, 'config');
  assert.equal(notes.length, 0, 'sem aviso insistente; a tela de vagas mostra o motivo');
  const again = await automationTick({ now: at(9, 0, 22), search: async () => { throw Error('não deveria buscar'); } });
  assert.equal(again.search, null);

  const networkFail = async () => { throw Error('Nenhuma fonte de vagas respondeu.'); };
  const failed = await automationTick({ now: at(7, 0, 23), search: networkFail });
  assert.equal(failed.search.status, 'error');
  let retried = false;
  await automationTick({ now: at(7, 10, 23), search: async () => { retried = true; return { added: 0 }; } });
  assert.equal(retried, false, 'espera 30 min');
  await automationTick({ now: at(7, 31, 23), search: async () => { retried = true; return { added: 0, found: 5 }; } });
  assert.equal(retried, true);
});

test('configuração é validada e respeita desligar', async () => {
  assert.throws(() => hub.setAutomation({ search_time: '7h' }), /Horário/);
  assert.throws(() => hub.setAutomation({ daily_search: 'sim' }), /verdadeiro ou falso/);
  assert.deepEqual(hub.setAutomation({ search_time: '06:30', routine_reminders: false }),
    { daily_search: true, search_time: '06:30', routine_reminders: false, follow_up_reminders: true });
  hub.setAutomation({ daily_search: false });
  hub.addRoutine({ title: 'Água', time: '08:00' });
  let searched = false;
  const result = await automationTick({ now: at(8, 0, 25), search: async () => { searched = true; return { added: 0 }; } });
  assert.equal(searched, false);
  assert.equal(result.reminders, 0);
});
