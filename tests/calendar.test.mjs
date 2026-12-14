import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-calendar-'));
process.env.VAGAS_DB_PATH = join(folder, 'calendar.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
const { automationTick, dueEvents } = await import('../automation.mjs');
const { exportData, importData } = await import('../cloud-backup.mjs');
const agenda = globalThis.kitoAgenda;
after(() => {
  hub.closeHub();
  core.close();
  try { rmSync(folder, { recursive: true, force: true }); } catch { /* a cópia mantém uma conexão aberta */ }
});

const days = (event, from, to) => agenda.eventDays(event, from, to);

test('repetição semanal cai no dia certo, atravessando mês e ano', () => {
  // 14/12/2026 é segunda-feira.
  const therapy = { date: '2026-12-14', repeat: 'weekly', weekdays: '' };
  assert.deepEqual(days(therapy, '2026-12-01', '2027-01-10'), ['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']);
  assert.ok(days(therapy, '2026-12-01', '2027-01-10').every(day => agenda.weekday(day) === 1));
  assert.deepEqual(days({ ...therapy, weekdays: '1,3' }, '2026-12-14', '2026-12-20'), ['2026-12-14', '2026-12-16']);
  assert.equal(agenda.repeatLabel(therapy), 'Toda segunda');
  assert.equal(agenda.repeatLabel({ ...therapy, weekdays: '1,3,5' }), 'Toda segunda, quarta e sexta');
  assert.equal(agenda.repeatLabel({ ...therapy, weekdays: '6' }), 'Todo sábado');
});

test('mensal no dia 31 e anual em 29/02 usam o último dia do mês', () => {
  assert.deepEqual(days({ date: '2027-01-31', repeat: 'monthly' }, '2027-01-01', '2027-04-30'),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(days({ date: '2028-02-29', repeat: 'yearly' }, '2028-01-01', '2030-12-31'),
    ['2028-02-29', '2029-02-28', '2030-02-28']);
  assert.deepEqual(days({ date: '2026-12-14', repeat: 'none' }, '2027-01-01', '2027-01-31'), []);
  const grid = agenda.monthGrid('2026-12');
  assert.equal(grid.length % 7, 0);
  assert.equal(agenda.weekday(grid[0]), 0);
  assert.ok(grid.includes('2026-12-01') && grid.includes('2026-12-31'));
});

test('compromisso: valida, grava, edita e exclui', () => {
  const valid = { title: 'Terapia', date: '2026-12-14', time: '15:00', repeat: 'weekly', color: 'purple', remind_min: '30' };
  for (const bad of [{ title: '' }, { date: '2026-02-31' }, { time: '25:00' }, { end_time: '14:00' }, { remind_min: '7' }])
    assert.throws(() => hub.addEvent({ ...valid, ...bad }), `${JSON.stringify(bad)}`);
  const { id } = hub.addEvent({ ...valid, weekdays: ['3', '1', '1', '9'] });
  let [saved] = hub.listEvents();
  assert.equal(saved.weekdays, '1,3');
  assert.equal(saved.remind_min, 30);
  hub.editEvent(id, { ...valid, weekdays: [], end_time: '16:00' });
  [saved] = hub.listEvents();
  assert.equal(saved.weekdays, '');
  assert.equal(saved.end_time, '16:00');
  assert.equal(hub.getHub('2026-12-14').events.length, 1);
  assert.equal(hub.eventsBetween('2026-12-21', '2026-12-21').length, 1);
  assert.throws(() => hub.skipEvent(id, { day: '2026-12-22' }), 'terça não tem');
  hub.skipEvent(id, { day: '2026-12-21' });
  assert.deepEqual(hub.eventsBetween('2026-12-14', '2026-12-28').map(e => e.day), ['2026-12-14', '2026-12-28']);
  hub.editEvent(id, { ...valid, weekdays: [], end_time: '16:00' });
  assert.equal(hub.eventsBetween('2026-12-21', '2026-12-21').length, 0, 'editar não traz o dia de volta');
  hub.deleteEvent(id);
  assert.equal(hub.listEvents().length, 0);
});

test('aviso sai com antecedência, uma vez por dia, e de novo na semana seguinte', async () => {
  hub.addEvent({ title: 'Terapia', date: '2026-12-14', time: '15:00', repeat: 'weekly', remind_min: 30 });
  hub.setAutomation({ daily_search: false, follow_up_reminders: false });
  const shown = [];
  const tick = (day, hour, minute) => automationTick({ now: new Date(2026, 11, day, hour, minute), notify: item => shown.push(item) });
  await tick(14, 14, 29);
  assert.equal(shown.length, 0);
  await tick(14, 14, 30);
  await tick(14, 14, 45);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].view, 'calendar');
  await tick(15, 14, 30); // terça não tem
  assert.equal(shown.length, 1);
  await tick(21, 14, 30);
  assert.equal(shown.length, 2);
  const birthday = [{ id: 9, time: '', remind_min: 0 }];
  assert.equal(dueEvents(new Date(2026, 11, 14, 8, 59), birthday).length, 0);
  assert.equal(dueEvents(new Date(2026, 11, 14, 9, 0), birthday).length, 1);
  assert.equal(dueEvents(new Date(2026, 11, 14, 15, 0), [{ id: 8, time: '15:00', remind_min: -1 }]).length, 0);
});

test('os compromissos vão na cópia da conta e voltam', () => {
  const copy = exportData();
  assert.equal(copy.tables.hub_events.length, 1);
  for (const event of hub.listEvents()) hub.deleteEvent(event.id);
  importData(copy);
  assert.equal(hub.listEvents()[0].title, 'Terapia');
});

test('cópia feita antes do calendário ainda restaura e não apaga compromissos', () => {
  hub.addTask({ title: 'Da cópia antiga' });
  const old = exportData();
  delete old.tables.hub_events;
  importData(old);
  assert.equal(hub.getHub('2026-12-14').tasks[0].title, 'Da cópia antiga');
  assert.equal(hub.listEvents().length, 1);
});
