import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const folder = mkdtempSync(join(tmpdir(), 'wnd-finance-api-'));
const port = await new Promise((resolvePort, reject) => {
  const sock = createServer(); sock.once('error', reject);
  sock.listen(0, '127.0.0.1', () => { const chosen = sock.address().port; sock.close(() => resolvePort(chosen)); });
});
const root = resolve(import.meta.dirname, '..');
const session = 'teste-financas-kito-0123456789abcdefghijklmn';
// Envia o segredo de sessão em todas as chamadas, como o aplicativo Windows.
const nativeFetch = globalThis.fetch;
const fetch = (url, options = {}) => nativeFetch(url, { ...options, headers: { 'x-kito-session': session, ...(options.headers || {}) } });
const app = spawn(process.execPath, ['server.mjs'], {
  cwd: root, windowsHide: true,
  env: { ...process.env, VAGAS_DB_PATH: join(folder, 'test.sqlite'), VAGAS_PORT: String(port), PLUGGY_CLIENT_ID: '', PLUGGY_CLIENT_SECRET: '',
    KITO_SESSION_TOKEN: session }
});
const base = `http://127.0.0.1:${port}`;
let logs = '';
app.stdout.on('data', d => logs += d.toString());
app.stderr.on('data', d => logs += d.toString());
for (let i = 0; i < 100; i++) {
  if (app.exitCode !== null) throw Error('Servidor encerrou: ' + logs);
  try { if ((await fetch(base)).ok) break; } catch {}
  await delay(60);
}
const csrf = (await (await fetch(base)).text()).match(/name="csrf-token" content="([^"]+)"/)?.[1];
assert.ok(csrf);
const post = (path, data = {}, headers = {}) => fetch(base + path, { method: 'POST', headers: {
  'Content-Type': 'application/json', Origin: base, 'x-csrf-token': csrf, ...headers
}, body: JSON.stringify(data) });

after(async () => {
  if (app.exitCode === null) {
    app.kill();
    await Promise.race([new Promise(r => app.once('exit', r)), delay(4000)]);
  }
  rmSync(folder, { recursive: true, force: true });
});

test('API de visão financeira valida o mês e reflete edição de lançamentos', async () => {
  assert.equal((await fetch(`${base}/api/finance/overview?month=2026-13`)).status, 400);
  const empty = await (await fetch(`${base}/api/finance/overview?month=2026-11`)).json();
  assert.equal(empty.month, '2026-11');
  assert.equal(empty.totals.expenseCents, 0);
  assert.ok(empty.catalog.expense.length > 5);
  assert.equal((await fetch(`${base}/api/finance/overview`)).status, 200);

  const created = await (await post('/api/transactions', { description: 'Mercado', type: 'expense', amount_cents: 8000, category: 'food', occurred_on: '2026-11-10' })).json();
  assert.ok(created.id);
  const transaction = { description: 'Supermercado', type: 'expense', amount_cents: 9000, category: 'Alimentação', occurred_on: '2026-11-11' };
  assert.equal((await post(`/api/transactions/${created.id}/edit`, transaction, { 'x-csrf-token': 'wrong' })).status, 403);
  assert.equal((await post(`/api/transactions/${created.id}/edit`, transaction, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await post(`/api/transactions/${created.id}/edit`, { ...transaction, amount_cents: -1 })).status, 400);
  const edited = await (await post(`/api/transactions/${created.id}/edit`, transaction)).json();
  assert.equal(edited.transaction.amount_cents, 9000);
  assert.equal(edited.transaction.category_icon, 'food');

  const overview = await (await fetch(`${base}/api/finance/overview?month=2026-11`)).json();
  assert.equal(overview.totals.expenseCents, 9000);
  assert.equal(overview.categories[0].name, 'Alimentação');
  assert.equal(overview.sources.bank.configured, false);
});

test('orçamentos exigem CSRF, validam categoria e aparecem na visão do mês', async () => {
  assert.equal((await post('/api/finance/budgets', { category: 'Alimentação', limit_cents: 10000 }, { 'x-csrf-token': 'wrong' })).status, 403);
  assert.equal((await post('/api/finance/budgets', { category: 'Inexistente', limit_cents: 10000 })).status, 400);
  assert.equal((await post('/api/finance/budgets', { category: 'Alimentação', limit_cents: 0 })).status, 400);
  const saved = await (await post('/api/finance/budgets', { category: 'food', limit_cents: 10000 })).json();
  assert.deepEqual(saved.budget, { category: 'Alimentação', limit_cents: 10000 });
  const list = await (await fetch(`${base}/api/finance/budgets`)).json();
  assert.equal(list.budgets[0].category, 'Alimentação');
  const overview = await (await fetch(`${base}/api/finance/overview?month=2026-11`)).json();
  assert.equal(overview.budgets[0].spentCents, 9000);
  assert.equal(overview.budgets[0].status, 'warning');
  assert.equal((await post('/api/finance/budgets/remove', { category: 'Alimentação' }, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await post('/api/finance/budgets/remove', { category: 'Alimentação' })).status, 200);
  assert.equal((await (await fetch(`${base}/api/finance/budgets`)).json()).budgets.length, 0);
});
