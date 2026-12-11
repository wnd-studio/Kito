import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-sync-'));
process.env.VAGAS_DB_PATH = join(folder, 'sync.sqlite');
process.env.VAGAS_SYNC_PORT = '0';
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
const sync = await import('../sync.mjs');
after(() => { sync.closeSync(); hub.closeHub(); core.close(); rmSync(folder, { recursive: true, force: true }); });

test('conta: valida e-mail e senha, e só entra com a senha certa', () => {
  assert.throws(() => sync.createSyncAccount({ email: 'xx', password: '12345678' }), /e-mail/);
  assert.throws(() => sync.createSyncAccount({ email: 'a@b.com', password: 'curta' }), /senha/);
  assert.throws(() => sync.syncLogin({ email: 'a@b.com', password: '12345678' }), /ainda não foi criada/);
  sync.createSyncAccount({ email: 'Eu@Exemplo.com', password: 'senha-segura-1' });
  assert.throws(() => sync.syncLogin({ email: 'eu@exemplo.com', password: 'errada-errada' }, 'ip1'), /incorretos/);
  const { token } = sync.syncLogin({ email: 'eu@exemplo.com', password: 'senha-segura-1', device: 'iPhone' }, 'ip1');
  assert.ok(sync.syncTokenValid(token));
  assert.equal(sync.syncTokenValid('x'.repeat(30)), false);
  sync.syncLogout(token);
  assert.equal(sync.syncTokenValid(token), false);
});

test('muitas tentativas erradas bloqueiam o login', () => {
  for (let i = 0; i < 8; i++) assert.throws(() => sync.syncLogin({ email: 'eu@exemplo.com', password: 'nao-e-essa' }, 'ip-brute'), /incorretos/);
  assert.throws(() => sync.syncLogin({ email: 'eu@exemplo.com', password: 'senha-segura-1' }, 'ip-brute'), /Muitas tentativas/);
});

test('celular novo recebe os dados do PC', () => {
  hub.addTask({ title: 'Pagar luz', due_date: '2026-03-20', notes: 'nota só do PC', priority: 'high' });
  hub.addRoutine({ title: 'Academia', time: '07:00' });
  hub.addTransaction({ description: 'Mercado', type: 'expense', amount_cents: 15000, category: 'Alimentação', occurred_on: '2026-03-10' });
  hub.addShortcut({ label: 'Kito', url: 'https://example.com/' });
  const result = sync.syncExchange({ base: null, dirty: false });
  assert.equal(result.data.tasks[0].title, 'Pagar luz');
  assert.equal(result.data.transactions[0].category, 'Alimentação');
  assert.equal(result.data.routines[0].time, '07:00');
  assert.equal(sync.syncExchange({ base: result.hash, dirty: false }).unchanged, true);
});

test('o que o celular muda vai para o PC e preserva campos que só o PC tem', () => {
  const first = sync.syncExchange({ base: null, dirty: false });
  const data = structuredClone(first.data);
  data.tasks[0].done = true;
  data.tasks.push({ id: data.nextId, title: 'Comprar pão', due_on: '', done: false, created_at: 'x' });
  data.nextId += 1;
  data.routineDays[`2026-03-10:${data.routines[0].id}`] = true;
  const result = sync.syncExchange({ base: first.hash, dirty: true, data });
  assert.equal(result.merged, false);
  const tasks = hub.getHub('2026-03-10').tasks;
  assert.equal(tasks.length, 2);
  const luz = tasks.find(t => t.title === 'Pagar luz');
  assert.equal(luz.done, 1);
  assert.equal(luz.notes, 'nota só do PC');
  assert.equal(luz.priority, 'high');
  assert.equal(hub.getHub('2026-03-10').routines[0].done, 1);
});

test('mudança nos dois lados une sem apagar nada e sem repetir', () => {
  const first = sync.syncExchange({ base: null, dirty: false });
  hub.addTask({ title: 'Só no PC', due_date: null });
  const data = structuredClone(first.data);
  data.tasks.push({ id: data.nextId, title: 'Só no celular', due_on: '', done: false, created_at: 'x' });
  const result = sync.syncExchange({ base: first.hash, dirty: true, data });
  assert.equal(result.merged, true);
  const titles = result.data.tasks.map(t => t.title);
  assert.ok(titles.includes('Só no PC') && titles.includes('Só no celular'));
  const again = sync.syncExchange({ base: result.hash, dirty: true, data: result.data });
  assert.equal(again.data.tasks.length, result.data.tasks.length);
});

test('apagar no celular apaga no PC quando o PC não mudou', () => {
  const first = sync.syncExchange({ base: null, dirty: false });
  const data = structuredClone(first.data);
  data.tasks = data.tasks.filter(t => t.title !== 'Comprar pão');
  sync.syncExchange({ base: first.hash, dirty: true, data });
  assert.ok(!hub.getHub('2026-03-10').tasks.some(t => t.title === 'Comprar pão'));
});

test('dados inválidos do celular são recusados', () => {
  const first = sync.syncExchange({ base: null, dirty: false });
  const data = structuredClone(first.data);
  data.transactions[0].amount_cents = -5;
  assert.throws(() => sync.syncExchange({ base: first.hash, dirty: true, data }), /Valor inválido/);
  assert.throws(() => sync.syncExchange({ base: first.hash, dirty: true, data: { version: 2 } }), /incompatíveis/);
});

test('servidor HTTP: ping, login, sync e token inválido', async () => {
  const port = await sync.startSyncServer();
  assert.ok(port);
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await (await fetch(`${base}/ping`)).json()).account, true);
  assert.equal((await fetch(`${base}/sync`, { method: 'POST', body: '{}' })).status, 401);
  const login = await (await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'eu@exemplo.com', password: 'senha-segura-1', device: 'Teste' }) })).json();
  assert.ok(login.token);
  const res = await fetch(`${base}/sync`, { method: 'POST', headers: { authorization: `Bearer ${login.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ dirty: false }) });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.version, 1);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});
