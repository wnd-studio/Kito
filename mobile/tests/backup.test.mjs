import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudBackup } from '../src/backup.js';

const memory = () => { const map = new Map(); return { get: async key => map.get(key), set: async (key, value) => { map.set(key, value); } }; };
const auth = { user: () => ({ id: 'u1' }), accessToken: async () => 't' };
function fakeServer() {
  const server = { row: null };
  server.fetch = async (url, { method = 'GET', body } = {}) => {
    const reply = data => ({ ok: true, status: 200, json: async () => data });
    if (method === 'GET') return reply(server.row ? [{ ...structuredClone(server.row), format: server.row.data.format, salt: server.row.data.salt }] : []);
    const sent = JSON.parse(body);
    if (method === 'POST') { server.row = sent; return reply([{ rev: sent.rev }]); }
    if (new URL(url).searchParams.get('rev') !== `eq.${server.row.rev}`) return reply([]);
    Object.assign(server.row, sent);
    return reply([{ rev: sent.rev }]);
  };
  return server;
}
const empty = () => ({ tasks: [], routines: [], transactions: [], bills: [], jobs: [], spaces: [], shortcuts: [] });

test('celular: envia, restaura num aparelho vazio e não sobrescreve o que outro salvou', async () => {
  const server = fakeServer();
  let first = { ...empty(), tasks: [{ id: 1 }] };
  const one = createCloudBackup({ auth, iterations: 1000, storage: memory(), getData: () => first, applyData: async value => { first = value; }, fetchImpl: server.fetch });
  assert.equal((await one.sync(), one.status().locked), 'create');
  assert.equal(server.row, null, 'sem senha nada sobe');
  await one.setPassphrase('senha-de-teste');
  assert.ok(!JSON.stringify(server.row.data).includes('tasks'), 'sobe cifrado');
  assert.equal(server.row.rev, 1);

  let second = empty();
  const two = createCloudBackup({ auth, iterations: 1000, storage: memory(), getData: () => second, applyData: async value => { second = value; }, fetchImpl: server.fetch });
  await assert.rejects(two.setPassphrase('senha-errada'), /incorreta/);
  await two.setPassphrase('senha-de-teste');
  assert.equal(second.tasks.length, 1);

  second.tasks.push({ id: 2 });
  await two.sync();
  assert.equal(server.row.rev, 2);
  first.tasks.push({ id: 3 });
  const status = await one.sync();
  assert.ok(status.conflict);
  assert.equal(server.row.rev, 2);
  await one.sync('cloud');
  assert.deepEqual(first.tasks.map(task => task.id), [1, 2]);
});

test('celular: traz a cópia do computador com a senha dela, sem mexer na linha do PC', async () => {
  const { deriveKey, seal } = await import('../../public/vault.js');
  const pc = { format: 'kito-desktop', version: 1, tables: { hub_tasks: [{ id: 3, title: 'Do PC', done: 0 }] } };
  const data = await seal(pc, await deriveKey('senha-do-pc-1', undefined, 1000));
  const calls = [];
  let phone = empty();
  const backup = createCloudBackup({ auth, iterations: 1000, storage: memory(), getData: () => phone, applyData: async value => { phone = value; },
    fetchImpl: async (url, { method = 'GET' } = {}) => { calls.push(`${method} ${url}`); return { ok: true, status: 200, json: async () => [{ data }] }; } });
  await assert.rejects(backup.pullComputer('senha-errada'), /incorreta/);
  assert.equal(phone.tasks.length, 0);
  await backup.pullComputer('senha-do-pc-1');
  assert.equal(phone.tasks[0].title, 'Do PC');
  assert.ok(calls.every(call => call.startsWith('GET ') && call.includes('kind=eq.desktop')));
});
