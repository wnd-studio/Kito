import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Usa a cópia de verdade do PC, para uma mudança de coluna no banco quebrar aqui.
const folder = mkdtempSync(join(tmpdir(), 'kito-do-pc-'));
process.env.VAGAS_DB_PATH = join(folder, 'vagas.sqlite');
const { DatabaseSync } = await import('node:sqlite');
const { exportData } = await import('../cloud-backup.mjs');
const { snapshot } = await import('../sync.mjs');
const { fromComputer } = await import('../mobile/src/from-computer.js');
const { normalizeData } = await import('../mobile/src/model.js');
test.after(() => { try { rmSync(folder, { recursive: true, force: true }); } catch {} });

test('celular recebe da cópia do PC o mesmo que receberia pela rede Wi-Fi', () => {
  const db = new DatabaseSync(process.env.VAGAS_DB_PATH);
  const now = new Date().toISOString();
  const add = (table, row) => db.prepare(`INSERT INTO ${table}(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => '?')})`).run(...Object.values(row));
  add('hub_tasks', { title: 'Pagar luz', due_date: '2026-12-20', done: 0, created_at: now });
  add('hub_routines', { title: 'Alongar', time: '08:00', created_at: now });
  add('hub_routine_days', { routine_id: 1, day: '2026-12-13', completed_at: now });
  add('hub_transactions', { type: 'expense', description: 'Mercado', category: 'Alimentação', amount_cents: 1234, occurred_on: '2026-12-10', created_at: now });
  add('finance_bills', { description: 'Internet', amount_cents: 9990, due_on: '2026-12-15', repeat_monthly: 1, created_at: now });
  add('hub_spaces', { title: 'Casa', description: 'nota', created_at: now });
  add('hub_space_items', { space_id: 1, kind: 'check', title: 'Trocar lâmpada', url: '', done: 1, created_at: now });
  add('hub_shortcuts', { label: 'Banco', url: 'https://exemplo.com/', created_at: now });
  db.close();
  const phone = normalizeData(fromComputer(exportData()));
  assert.deepEqual(phone, normalizeData(snapshot()));
  assert.equal(phone.tasks[0].title, 'Pagar luz');
  assert.equal(phone.nextId, 2);
  assert.throws(() => fromComputer({ format: 'outro' }), /formato/);
});
