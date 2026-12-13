import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Toda a integração usa um Gmail simulado e um banco temporário.
// Nenhuma requisição externa ou candidatura real é enviada.
const folder = mkdtempSync(join(tmpdir(), 'wnd-central-mail-'));
process.env.VAGAS_DB_PATH = join(folder, 'test.sqlite');
process.env.VAGAS_PORT = '0';
process.env.KITO_RESUME_DIR = join(folder, 'curriculos');

const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
const { server, serverReady, setGmailService, sessionToken } = await import('../server.mjs');
const base = await serverReady;
const nativeFetch = globalThis.fetch;
const fetch = (url, options = {}) => nativeFetch(url, { ...options, headers: { 'x-kito-session': sessionToken, ...(options.headers || {}) } });
const response = await fetch(base);
const html = await response.text();
const csrf = html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
assert.ok(csrf);

const fake = {
  account: 'test-user@example.com',
  authorized: false,
  failVerify: false,
  mode: 'confirmed',
  alertMode: 'confirmed',
  sends: 0,
  alertSends: 0,
  sent: null,
  sentByMessageId: new Map(),
  status() {
    return { configured: true, authorized: this.authorized,
      connected: this.authorized && !this.failVerify, email: this.account, expectedEmail: this.account };
  },
  async verifyConnection() {
    if (this.failVerify) throw Error('Gmail temporariamente indisponível');
    return true;
  },
  async request(path, options) {
    assert.equal(path, '/messages/send');
    assert.equal(options.method, 'POST');
    const raw = Buffer.from(options.body.raw, 'base64url').toString('utf8');
    const isAlert = raw.includes(`To: ${this.account}\r\n`);
    if (isAlert) this.alertSends++;
    else this.sends++;
    if ((isAlert ? this.alertMode : this.mode) === 'reject') {
      const error = Error('Destinatário recusado pelo Gmail');
      error.status = 400;
      throw error;
    }
    const messageId = raw.match(/^Message-ID: (.+)$/m)?.[1]?.trim();
    assert.ok(messageId, 'Toda candidatura precisa de um Message-ID próprio');
    this.sent = isAlert ? {id:`alert${this.alertSends}mock`,threadId:`alertthread${this.alertSends}mock`}
      : { id: `sent${this.sends}mock`, threadId: `thread${this.sends}mock` };
    this.sentByMessageId.set(messageId, this.sent);
    if ((isAlert ? this.alertMode : this.mode) === 'ambiguous') throw Error('Conexão encerrada após envio');
    return this.sent;
  },
  async findSentByMessageId(messageId) { return this.sentByMessageId.get(messageId) || null; },
  async getThread(id) {
    const sent = [...this.sentByMessageId.values()].find(message => message.threadId === id);
    return { id, messages: [{ id: sent?.id || '', from: this.account }] };
  }
};
setGmailService(fake);

const post = async (path, data = {}) => {
  const res = await fetch(base + path, { method: 'POST', headers: {
    Origin: base, 'Content-Type': 'application/json', 'x-csrf-token': csrf
  }, body: JSON.stringify(data) });
  return { status: res.status, body: await res.json() };
};

let jobNumber = 0;
function newJob(channel = 'email', { confirm = true } = {}) {
  const index = ++jobNumber;
  const id = core.ingest({
    company: `Empresa de Teste ${index}`, title: 'Motion Designer',
    source_url: `https://example.org/careers/${index}`, application_url: `https://example.org/apply/${index}`,
    channel, recipient: 'rh@example.org', subject: 'Candidatura Motion Designer',
    cover_letter: 'Olá, envio minha candidatura à vaga de Motion Designer.',
    verification: { status: 'verified', checked_at: new Date().toISOString(), notes: 'Fonte de teste simulada.' }
  }).id;
  // O usuário confirma o destinatário importado antes de aprovar o envio.
  if (channel === 'email' && confirm) core.edit(id, { confirm_recipient: true });
  return id;
}

after(async () => {
  await new Promise(resolve => server.close(resolve));
  hub.closeHub();
  core.close();
  rmSync(folder, { recursive: true, force: true });
});

test('nunca envia uma candidatura sem aprovação individual', async () => {
  const id = newJob();
  fake.authorized = true;
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(core.get(id).status, 'pending_review');
  assert.equal(fake.sends, 0);
});

test('aprovação offline fica na fila e envia uma única vez quando o Gmail retorna', async () => {
  fake.authorized = false;
  const id = newJob();
  const approved = await post(`/api/opportunities/${id}/approve`);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.item.status, 'approved');
  assert.equal((await (await fetch(base + '/api/mail/status')).json()).pending, 1);
  assert.equal(fake.sends, 0);

  fake.authorized = true;
  fake.failVerify = true;
  const idWithError = newJob();
  const deferred = await post(`/api/opportunities/${idWithError}/approve`);
  assert.equal(deferred.status, 200);
  assert.equal(deferred.body.item.status, 'approved');
  assert.match(deferred.body.message, /aguardando o Gmail/);
  assert.equal(fake.sends, 0);

  fake.failVerify = false;
  const result = await post('/api/mail/sync');
  assert.equal(result.status, 200);
  assert.equal(core.get(id).status, 'submitted');
  assert.equal(core.get(idWithError).status, 'submitted');
  assert.equal(fake.sends, 2);
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(fake.sends, 2);
});

test('aprovação com Gmail disponível envia imediatamente e formulário mantém link externo', async () => {
  const emailId = newJob();
  const before = fake.sends;
  const email = await post(`/api/opportunities/${emailId}/approve`);
  assert.equal(email.status, 200);
  assert.equal(email.body.item.status, 'submitted');
  assert.equal(fake.sends, before + 1);

  const formId = newJob('form');
  const form = await post(`/api/opportunities/${formId}/approve`);
  assert.equal(form.status, 200);
  assert.equal(form.body.item.status, 'needs_action');
  assert.equal(fake.sends, before + 1);
});

test('resposta ambígua é conciliada por Message-ID sem duplicar envio', async () => {
  fake.mode = 'ambiguous';
  const id = newJob();
  const before = fake.sends;
  const result = await post(`/api/opportunities/${id}/approve`);
  assert.equal(result.status, 200);
  assert.equal(result.body.item.status, 'submitting');
  assert.equal(fake.sends, before + 1);

  fake.mode = 'confirmed';
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(core.get(id).status, 'submitted');
  assert.equal(fake.sends, before + 1);
});

test('concilia duas mensagens incertas por seus próprios IDs, sem reenviar', async () => {
  fake.mode = 'ambiguous';
  const firstId = newJob();
  const secondId = newJob();
  const before = fake.sends;
  await post(`/api/opportunities/${firstId}/approve`);
  await post(`/api/opportunities/${secondId}/approve`);
  assert.equal(core.get(firstId).status, 'submitting');
  assert.equal(core.get(secondId).status, 'submitting');
  assert.notEqual(core.get(firstId).outgoing_message_id, core.get(secondId).outgoing_message_id);
  fake.mode = 'confirmed';
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(core.get(firstId).status, 'submitted');
  assert.equal(core.get(secondId).status, 'submitted');
  assert.equal(fake.sends, before + 2);
});

test('envio incerto sem correspondência permanece reservado e nunca é repetido', async () => {
  fake.mode = 'ambiguous';
  const id = newJob();
  await post(`/api/opportunities/${id}/approve`);
  assert.equal(core.get(id).status, 'submitting');
  fake.sentByMessageId.delete(core.get(id).outgoing_message_id);
  const before = fake.sends;
  fake.mode = 'confirmed';
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(core.get(id).status, 'submitting');
  assert.equal(fake.sends, before);
});

test('erro permanente do Gmail informa falha sem reenviar automaticamente', async () => {
  fake.mode = 'reject';
  const id = newJob();
  const result = await post(`/api/opportunities/${id}/approve`);
  assert.equal(result.status, 200);
  assert.equal(result.body.item.status, 'failed');
  assert.match(result.body.message, /recusou o envio/i);
  const before = fake.sends;
  fake.mode = 'confirmed';
  await post('/api/mail/sync');
  assert.equal(core.get(id).status, 'failed');
  assert.equal(fake.sends, before);
});

test('destinatário importado exige confirmação explícita pela API antes do envio', async () => {
  fake.mode = 'confirmed';
  fake.authorized = true;
  const id = newJob('email', { confirm: false });
  const before = fake.sends;
  const listed = (await (await fetch(base + '/api/opportunities')).json());
  const item = listed.items.find(entry => entry.id === id);
  assert.equal(item.requires_recipient_confirmation, true);
  assert.equal(item.recipient_confirmed, false);
  assert.equal(item.resume_name, '');
  assert.ok(listed.resume_folder.endsWith('curriculos'));
  const blocked = await post(`/api/opportunities/${id}/approve`);
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.error, /Confirme o destinatário/);
  assert.equal(fake.sends, before);
  const confirmed = await post(`/api/opportunities/${id}/edit`, { confirm_recipient: true });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.item.recipient_confirmed, true);
  assert.equal(confirmed.body.item.requires_recipient_confirmation, false);
  const approved = await post(`/api/opportunities/${id}/approve`);
  assert.equal(approved.body.item.status, 'submitted');
  assert.equal(fake.sends, before + 1);
});

test('abrir conversa não marca como lida; POST /read marca', async () => {
  fake.mode = 'confirmed';
  fake.authorized = true;
  const id = newJob();
  await post(`/api/opportunities/${id}/approve`);
  const link = core.mailLinks().find(entry => entry.opportunity_id === id);
  assert.ok(link);
  assert.equal(core.markMailReplyNotified(id, 'reply123mock'), true);
  const unread = async () => (await (await fetch(base + '/api/mail/status')).json()).linked.find(entry => entry.opportunityId === id).unread;
  assert.equal(await unread(), true);
  const opened = await fetch(`${base}/api/mail/threads/${link.thread_id}`);
  assert.equal(opened.status, 200);
  assert.equal(typeof (await opened.json()).thread.replyTo, 'string');
  assert.equal(await unread(), true, 'GET não pode ter efeito colateral');
  const read = await post(`/api/mail/threads/${link.thread_id}/read`);
  assert.equal(read.status, 200);
  assert.equal(read.body.acknowledged, true);
  assert.equal(await unread(), false);
  assert.equal((await post('/api/mail/threads/naovinculada1/read')).body.acknowledged, false);
});

test('cada vaga verificada gera um único aviso para o próprio e-mail sem candidatura', async () => {
  fake.authorized = true;
  const id = newJob('form');
  const before = fake.alertSends;
  const sentBefore = fake.sends;
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(fake.alertSends, before + 1);
  assert.equal(fake.sends, sentBefore);
  assert.ok(core.get(id).notified_at);
  assert.equal((await post('/api/mail/sync')).status, 200);
  assert.equal(fake.alertSends, before + 1);
});

test('aviso incerto é conciliado pelo Message-ID antes de qualquer reenvio', async () => {
  fake.authorized = true;
  fake.alertMode = 'ambiguous';
  const id = newJob('form');
  const before = fake.alertSends;
  await post('/api/mail/sync');
  assert.equal(fake.alertSends, before + 1);
  assert.equal(core.get(id).notified_at, null);
  assert.ok(core.unresolvedJobAlerts().some(alert => alert.opportunity_id === id));
  fake.alertMode = 'confirmed';
  await post('/api/mail/sync');
  assert.equal(fake.alertSends, before + 1);
  assert.ok(core.get(id).notified_at);
});

test('aviso recusado pelo Gmail registra a falha sem novas tentativas', async () => {
  fake.authorized = true;
  fake.alertMode = 'reject';
  const id = newJob('form');
  const before = fake.alertSends;
  await post('/api/mail/sync');
  assert.equal(fake.alertSends, before + 1);
  assert.equal(core.get(id).notified_at, null);
  fake.alertMode = 'confirmed';
  await post('/api/mail/sync');
  assert.equal(fake.alertSends, before + 1);
  assert.ok(core.jobAlertStats().failed >= 1);
});

test('sem Gmail configurado, a pessoa envia pelo próprio e-mail e nada sai sozinho', async () => {
  const id = newJob();
  const sendsBefore = fake.sends;
  setGmailService(null);
  const approved = await post(`/api/opportunities/${id}/approve`);
  assert.equal(approved.body.item.status, 'needs_action');
  setGmailService(fake);
  fake.authorized = true;
  await post('/api/mail/sync');
  assert.equal(fake.sends, sendsBefore, 'conectar o Gmail depois não dispara o que foi autorizado para envio manual');
  const done = await post(`/api/opportunities/${id}/applied`);
  assert.equal(done.body.item.status, 'submitted');
  assert.match(done.body.item.submission_ref, /seu e-mail/);
});

test('aprovada na fila pode ir pelo próprio e-mail; envio já reservado não', async () => {
  const sendsBefore = fake.sends;
  fake.authorized = false;
  const queued = newJob();
  await post(`/api/opportunities/${queued}/approve`);
  assert.equal((await post(`/api/opportunities/${queued}/manual`)).body.item.status, 'needs_action');
  const claimed = newJob();
  await post(`/api/opportunities/${claimed}/approve`);
  core.claimSubmission(claimed, `<wnd.${claimed}.0123456789abcdef@wnd.net.br>`);
  assert.notEqual((await post(`/api/opportunities/${claimed}/manual`)).status, 200);
  assert.notEqual((await post(`/api/opportunities/${claimed}/applied`)).status, 200);
  core.transition(claimed, 'needs_action', 'teste');
  assert.notEqual((await post(`/api/opportunities/${claimed}/applied`)).status, 200, 'envio incerto não é marcado à mão');
  const listed = (await (await fetch(base + '/api/opportunities')).json()).items;
  assert.equal(listed.find(item => item.id === claimed).manual_mail, false, 'sem mensagem pronta para envio já tentado');
  assert.equal(listed.find(item => item.id === queued).manual_mail, true);
  fake.authorized = true;
  await post('/api/mail/sync');
  assert.equal(fake.sends, sendsBefore);
});
