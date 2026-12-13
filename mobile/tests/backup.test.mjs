import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudBackup } from '../src/backup.js';

const memory = () => { const map = new Map(); return { get: async key => map.get(key), set: async (key, value) => { map.set(key, value); } }; };
const auth = { user: () => ({ id: 'u1' }), accessToken: async () => 't' };
function fakeServer() {
  const server = { row: null };
  server.fetch = async (url, { method = 'GET', body } = {}) => {
    const reply = data => ({ ok: true, status: 200, json: async () => data });
    if (method === 'GET') return reply(server.row ? [structuredClone(server.row)] : []);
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
  const one = createCloudBackup({ auth, storage: memory(), getData: () => first, applyData: async value => { first = value; }, fetchImpl: server.fetch });
  await one.sync();
  assert.equal(server.row.rev, 1);

  let second = empty();
  const two = createCloudBackup({ auth, storage: memory(), getData: () => second, applyData: async value => { second = value; }, fetchImpl: server.fetch });
  await two.sync();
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
