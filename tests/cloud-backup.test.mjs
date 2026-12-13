import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const folder = mkdtempSync(join(tmpdir(), 'kito-backup-'));
process.env.VAGAS_DB_PATH = join(folder, 'vagas.sqlite');
process.env.KITO_RESUME_DIR = join(folder, 'curriculos');
const { createCloudBackup, exportData, importData, isEmpty } = await import('../cloud-backup.mjs');
const { createCloudAuth } = await import('../cloud.mjs');
const { deriveKey, isSealed, open } = await import('../public/vault.js');

const PASS = 'senha-de-teste';
const memoryVault = value => { const box = { value, read: () => box.value, write: next => { box.value = next; } }; return box; };
// Aparelho que já tem a senha da cópia (poucas iterações só para o teste ser rápido).
const unlocked = { userId: 'user-1', ...(await deriveKey(PASS, undefined, 1000)) };
const ready = options => createCloudBackup({ vault: memoryVault(unlocked), ...options });
const content = server => open(server.row.data, unlocked);

const db = new DatabaseSync(process.env.VAGAS_DB_PATH);
db.exec('PRAGMA busy_timeout=5000');
const count = table => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const forgetState = () => db.exec("DELETE FROM hub_preferences WHERE key='cloud_backup_state'");
const wipe = () => db.exec('DELETE FROM sync_account; DELETE FROM sync_tokens; DELETE FROM bank_items; DELETE FROM bank_accounts; DELETE FROM bank_transactions; DELETE FROM hub_tasks; DELETE FROM opportunities;');
const seed = () => db.exec(`
  INSERT INTO bank_items(id,institution,status) VALUES('item-1','Banco Teste','UPDATED');
  INSERT INTO bank_accounts(id,item_id,name,type,balance_cents,updated_at) VALUES('acc-1','item-1','Conta','BANK',1000,'2026-01-01');
  INSERT INTO bank_transactions(id,account_id,description,amount_cents,occurred_on,type,updated_at) VALUES('tx-1','acc-1','Mercado',-500,'2026-01-02','DEBIT','2026-01-02');
  INSERT INTO hub_tasks(title,created_at) VALUES('Tarefa','2026-01-01');
  INSERT INTO opportunities(id,company,title,source,source_url,application_url,channel,status,resume_path,created_at,updated_at,decided_at)
    VALUES('op-1','Acme','Designer','teste','https://exemplo.test/1','https://exemplo.test/1','email','approved','C:/curriculo.pdf','2026-01-01','2026-01-01','2026-01-01');
`);

// Servidor falso: uma linha por usuário, com a mesma regra de revisão do PostgREST.
function fakeServer() {
  const server = { row: null, missing: false, calls: [] };
  server.fetch = async (url, { method = 'GET', body } = {}) => {
    const query = new URL(url).searchParams;
    server.calls.push(method);
    const reply = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (server.missing) return reply(404, { code: 'PGRST205' });
    if (method === 'GET') return reply(200, server.row ? [{ ...structuredClone(server.row), format: server.row.data?.format, salt: server.row.data?.salt }] : []);
    if (method === 'DELETE') { server.row = null; return reply(200, []); }
    const sent = JSON.parse(body);
    if (method === 'POST') {
      if (server.row) return reply(409, {});
      server.row = sent;
      return reply(201, [{ rev: sent.rev }]);
    }
    if (!server.row || query.get('rev') !== `eq.${server.row.rev}`) return reply(200, []);
    Object.assign(server.row, sent);
    return reply(200, [{ rev: sent.rev }]);
  };
  return server;
}
const user = { id: 'user-1', email: 'a@exemplo.test' };
const auth = { status: () => ({ user }), accessToken: async () => 'token' };

test('envia, não repete sem mudança, e restaura num banco vazio sem provocar envio', async () => {
  const server = fakeServer();
  const backup = ready({ auth, fetchImpl: server.fetch });
  assert.equal(isEmpty(), true);
  await backup.sync();
  assert.equal(server.row, null, 'instalação nova não cria cópia vazia');
  seed();
  const sent = await backup.sync();
  assert.equal(server.row.rev, 1);
  assert.deepEqual(sent.counts, { accounts: 1, transactions: 1, jobs: 1, resumes: 0, tasks: 1 });
  const calls = server.calls.length;
  await backup.sync();
  assert.equal(server.calls.length, calls, 'sem mudança não chama o servidor');

  wipe();
  forgetState();
  const restored = await backup.sync();
  assert.equal(restored.restored, true);
  assert.equal(count('bank_transactions'), 1);
  const job = db.prepare("SELECT status, resume_path, notified_at FROM opportunities WHERE id='op-1'").get();
  assert.equal(job.status, 'pending_review', 'aprovada volta para revisão');
  assert.equal(job.resume_path, '');
  assert.ok(job.notified_at, 'não reenvia aviso de vaga');
  assert.ok(readdirSync(join(folder, 'backups')).length, 'guarda cópia local antes de restaurar');
});

test('outro computador gravou: não sobrescreve e espera a escolha', async () => {
  const server = fakeServer();
  const backup = ready({ auth, fetchImpl: server.fetch });
  forgetState();
  await backup.sync();
  server.row.rev = 7;
  server.row.device = 'Outro PC';
  db.exec("INSERT INTO hub_tasks(title,created_at) VALUES('Nova','2026-01-03')");
  const status = await backup.sync();
  assert.equal(status.conflict.device, 'Outro PC');
  assert.equal(server.row.rev, 7);
  await backup.sync();
  assert.equal(server.row.rev, 7, 'continua esperando');
  const kept = await backup.sync('local');
  assert.equal(kept.conflict, null);
  assert.equal(server.row.rev, 8);
});

test('conta sem a tabela mostra o motivo; importação inválida não apaga nada', async () => {
  const server = fakeServer();
  server.missing = true;
  forgetState();
  const status = await ready({ auth, fetchImpl: server.fetch }).sync();
  assert.match(status.error, /ainda não está preparada/);
  const before = count('bank_transactions');
  assert.throws(() => importData({ format: 'outro' }));
  const broken = exportData();
  broken.tables.bank_transactions.push({ ...broken.tables.bank_transactions[0] });
  assert.throws(() => importData(broken));
  assert.equal(count('bank_transactions'), before);
});

test('só uma renovação de token por vez, gravada antes de usar', async () => {
  const jwt = exp => `a.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.c`;
  let session = { access_token: jwt(0), refresh_token: 'r1', user };
  let requests = 0;
  const fresh = jwt(Math.floor(Date.now() / 1000) + 3600);
  const cloud = createCloudAuth({
    readSession: () => session, writeSession: value => { session = value; }, openBrowser: () => {},
    fetchImpl: async () => { requests++; return { ok: true, json: async () => ({ access_token: fresh, refresh_token: 'r2', user }) }; }
  });
  const tokens = await Promise.all([cloud.accessToken(), cloud.accessToken()]);
  assert.deepEqual(tokens, [fresh, fresh]);
  assert.equal(requests, 1);
  assert.equal(session.refresh_token, 'r2');
  assert.equal(await cloud.accessToken(), fresh);
  assert.equal(requests, 1);
});

const memory = initial => {
  const box = { value: initial, writes: 0 };
  box.read = () => box.value;
  box.write = value => { box.value = value; box.writes++; };
  return box;
};
const full = () => ({
  pluggy: memory({ clientId: 'cliente-teste', clientSecret: 'segredo-pluggy' }),
  groq: memory('segredo-groq'),
  gmail: memory({ clientId: 'gmail-cliente', clientSecret: 'segredo-gmail', refreshToken: 'segredo-refresh', email: 'a@exemplo.test' }),
  prefs: memory({ 'kito.appearance': 'dark' }),
  startup: memory(true)
});
const blank = () => ({ pluggy: memory(null), groq: memory(null), gmail: memory({}), prefs: memory({}), startup: memory(false) });

test('computador novo recebe tudo: chaves, Gmail, currículo, ajustes e conta da rede local', async () => {
  const server = fakeServer();
  const resume = join(process.env.KITO_RESUME_DIR, 'curriculo.pdf');
  wipe();
  db.exec('DELETE FROM sync_account; DELETE FROM sync_tokens');
  seed();
  db.prepare("UPDATE opportunities SET resume_path=? WHERE id='op-1'").run(resume);
  writeFileSync(resume, 'conteudo do curriculo');
  db.exec("INSERT INTO sync_account(id,email,salt,hash,created_at) VALUES(1,'a@exemplo.test','sal','hash','2026-01-01')");
  const origin = full();
  const first = ready({ auth, fetchImpl: server.fetch, secrets: origin });
  forgetState();
  const sent = await first.sync();
  assert.equal(sent.counts.resumes, 1);
  const state = db.prepare("SELECT value FROM hub_preferences WHERE key='cloud_backup_state'").get().value;
  assert.ok(!(state + JSON.stringify(first.status())).includes('segredo'));

  wipe();
  db.exec('DELETE FROM sync_account');
  rmSync(resume);
  forgetState();
  const target = blank();
  const restored = await ready({ auth, fetchImpl: server.fetch, secrets: target }).sync();
  assert.equal(restored.restored, true);
  for (const name of Object.keys(origin)) assert.deepEqual(target[name].value, origin[name].value, name);
  assert.equal(readFileSync(resume, 'utf8'), 'conteudo do curriculo');
  assert.equal(db.prepare("SELECT resume_path FROM opportunities WHERE id='op-1'").get().resume_path, resume);
  assert.equal(count('sync_account'), 1);
  assert.equal(count('bank_transactions'), 1);
  const core = await import('../core.mjs');
  assert.equal(core.queue().length, 0, 'nada fica na fila de envio');
  assert.equal(core.notifications().length, 0, 'nenhum aviso é reenviado');
});

test('não troca sozinho o que já existe, ignora arquivo perigoso e tira da cópia o que foi apagado', async () => {
  const server = fakeServer();
  const secrets = full();
  const backup = ready({ auth, fetchImpl: server.fetch, secrets });
  forgetState();
  await backup.sync();
  // Cópia antiga (sem cifra) com nomes perigosos: ainda é lida, mas ignora os arquivos.
  server.row.data = await content(server);
  server.row.data.files.push({ name: '../fora.pdf', data: 'eA==' }, { name: 'virus.exe', data: 'eA==' });
  wipe();
  forgetState();
  const other = full();
  other.pluggy.value = { clientId: 'outro', clientSecret: 'outro' };
  await ready({ auth, fetchImpl: server.fetch, secrets: other }).sync();
  assert.equal(other.pluggy.writes, 0);
  assert.equal(existsSync(join(folder, 'fora.pdf')), false);
  assert.equal(existsSync(join(process.env.KITO_RESUME_DIR, 'virus.exe')), false);

  secrets.gmail.value = {};
  secrets.pluggy.value = null;
  forgetState();
  await backup.sync('local');
  assert.equal((await content(server)).secrets.gmail, undefined);
  assert.equal((await content(server)).secrets.pluggy, undefined);
});

test('sem senha da cópia nada sobe; com senha, o servidor só vê dados cifrados', async () => {
  const server = fakeServer();
  const vault = memoryVault(null);
  const backup = createCloudBackup({ auth, fetchImpl: server.fetch, secrets: full(), vault, iterations: 1000 });
  wipe(); forgetState(); seed();
  assert.equal((await backup.sync()).locked, 'create');
  assert.equal((await backup.sync('local')).locked, 'create');
  assert.equal(server.row, null, 'nada foi enviado');
  await assert.rejects(backup.setPassphrase('curta'), /8 caracteres/);
  const done = await backup.setPassphrase(PASS);
  assert.equal(done.locked, '');
  assert.ok(isSealed(server.row.data));
  assert.ok(!/segredo|Mercado|Banco Teste/.test(JSON.stringify(server.row)), 'nada legível no servidor');

  // Computador novo: pede a senha, recusa a errada e só então traz os dados.
  wipe(); forgetState();
  const other = createCloudBackup({ auth, fetchImpl: server.fetch, secrets: blank(), vault: memoryVault(null), iterations: 1000 });
  assert.equal((await other.sync()).locked, 'unlock');
  await assert.rejects(other.setPassphrase('senha-errada'), /incorreta/);
  assert.equal(count('bank_transactions'), 0);
  assert.equal((await other.setPassphrase(PASS)).restored, true);
  assert.equal(count('bank_transactions'), 1);
});

test('cópia antiga sem cifra é regravada cifrada ao criar a senha', async () => {
  const server = fakeServer();
  wipe(); forgetState(); seed();
  server.row = { rev: 3, device: 'PC', data: exportData(), updated_at: '2026-01-01' };
  wipe();
  const backup = createCloudBackup({ auth, fetchImpl: server.fetch, vault: memoryVault(null), iterations: 1000 });
  assert.equal((await backup.sync()).locked, 'create', 'não baixa nem sobe sem senha');
  assert.equal(count('bank_transactions'), 0);
  assert.equal((await backup.setPassphrase(PASS)).restored, true);
  assert.ok(isSealed(server.row.data));
  assert.equal(server.row.rev, 4);
  assert.equal(count('bank_transactions'), 1);
});

test('dados antigos deste PC: criar a senha regrava a própria cópia cifrada', async () => {
  const server = fakeServer();
  wipe(); forgetState(); seed();
  const vault = memoryVault(null);
  const backup = createCloudBackup({ auth, fetchImpl: server.fetch, vault, iterations: 1000 });
  await backup.setPassphrase(PASS);
  server.row.data = await open(server.row.data, vault.value); // como estava antes da cifra
  vault.value = null;
  await backup.setPassphrase(PASS);
  assert.ok(isSealed(server.row.data));
  assert.equal(server.row.rev, 2);
});

test('senha trocada em outro computador pede a nova; esquecer apaga só a cópia', async () => {
  const server = fakeServer();
  wipe(); forgetState(); seed();
  const backup = ready({ auth, fetchImpl: server.fetch });
  await backup.sync();
  server.row.data.salt = 'b3V0cm8tc2FsdA==';
  server.row.rev = 9;
  db.exec("INSERT INTO hub_tasks(title,created_at) VALUES('Outra','2026-01-04')");
  await backup.sync();
  assert.ok((await backup.sync()).conflict, "espera a escolha");
  assert.equal(server.row.rev, 9, 'não sobrescreve');
  assert.equal((await backup.sync('local')).locked, 'unlock');
  assert.equal((await backup.reset()).locked, 'create');
  assert.equal(server.row, null);
  assert.ok(count('bank_transactions') > 0);
});

test('uma sincronização no meio da criação da senha não perde a chave', async () => {
  const server = fakeServer();
  wipe(); forgetState(); seed();
  const vault = memoryVault(null);
  const slow = async (...args) => { await new Promise(done => setTimeout(done, 20)); return server.fetch(...args); };
  const backup = createCloudBackup({ auth, fetchImpl: slow, vault, iterations: 1000 });
  const creating = backup.setPassphrase(PASS);
  await new Promise(done => setTimeout(done, 5));
  await Promise.all([creating, backup.sync()]);
  assert.equal(vault.value?.userId, 'user-1');
  assert.equal(backup.status().locked, '');
  assert.ok(isSealed(server.row.data));
});
