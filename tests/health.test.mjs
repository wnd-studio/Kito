import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-health-'));
process.env.VAGAS_DB_PATH = join(folder, 'health.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
after(() => { hub.closeHub(); core.close(); rmSync(folder, { recursive: true, force: true }); });

const day = '2026-03-10';

test('saúde começa vazia, sem dados inventados', () => {
  assert.deepEqual(hub.getHealth(day), { height_cm: null, weights: [], meals: [], sleep: null, nights: [] });
});

test('medidas: uma pesagem por dia e limites realistas', () => {
  hub.setHealthMeasures({ day, height_cm: 175, weight_g: 78000 });
  hub.setHealthMeasures({ day, height_cm: 175, weight_g: 77500 });
  assert.equal(hub.getHealth(day).height_cm, 175);
  assert.deepEqual(hub.getHealth(day).weights.map(w => ({ ...w })), [{ day, grams: 77500 }]);
  assert.throws(() => hub.setHealthMeasures({ day, height_cm: 40, weight_g: 70000 }), /altura/);
  assert.throws(() => hub.setHealthMeasures({ day, height_cm: 175, weight_g: 5000 }), /peso/);
  assert.throws(() => hub.setHealthMeasures({ day: '2999-01-01', height_cm: 175, weight_g: 70000 }), /Data/);
});

test('refeições aparecem no dia, em ordem de horário, e podem ser removidas', () => {
  hub.addHealthMeal({ day, time: '12:30', title: 'Almoço' });
  const { id } = hub.addHealthMeal({ day, time: '07:00', title: 'Café' });
  assert.deepEqual(hub.getHealth(day).meals.map(m => m.title), ['Café', 'Almoço']);
  hub.deleteHealthMeal(id);
  assert.deepEqual(hub.getHealth(day).meals.map(m => m.title), ['Almoço']);
  assert.throws(() => hub.addHealthMeal({ day, time: '25:00', title: 'x' }), /Horário/);
  assert.throws(() => hub.addHealthMeal({ day, time: '10:00', title: '  ' }));
});

test('sono atravessa a meia-noite e recusa horários iguais', () => {
  hub.setHealthSleep({ day, bed: '23:00', wake: '06:20' });
  assert.deepEqual({ ...hub.getHealth(day).sleep }, { day, bed: '23:00', wake: '06:20' });
  assert.throws(() => hub.setHealthSleep({ day, bed: '08:00', wake: '08:00' }), /iguais/);
  hub.setHealthSleep({ day: '2026-03-01', bed: '22:00', wake: '06:00' });
  assert.deepEqual(hub.getHealth(day).nights.map(n => n.day), [day], 'só os últimos sete dias');
});

test('o módulo Saúde pode ser ocultado', () => {
  assert.equal(hub.setModules({ health: false }).health, false);
  assert.equal(hub.setModules({}).health, true);
});
