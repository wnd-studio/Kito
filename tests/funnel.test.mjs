import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-funnel-'));
process.env.VAGAS_DB_PATH = join(folder, 'funnel.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
const { followUpDraft, looksEnglish } = await import('../application-prep.mjs');
const { automationTick } = await import('../automation.mjs');
after(() => {
  hub.closeHub();
  core.close();
  rmSync(folder, { recursive: true, force: true });
});

let counter = 0;
function approvedForm(changes = {}) {
  const n = ++counter;
  const { id } = core.ingest({
    company: `Studio ${n}`, title: 'Motion Designer', source: 'Teste', source_url: `https://example.com/vaga-${n}`,
    channel: 'form', cover_letter: 'Olá', requirements: 'After Effects',
    verification: { status: 'verified', checked_at: new Date().toISOString(), notes: 'Conferida no anúncio original.' }, ...changes
  });
  core.decide(id, 'approved');
  core.transition(id, 'needs_action', 'Inscrição externa autorizada.');
  return id;
}

test('"Já me candidatei" só vale para vaga aprovada de formulário', () => {
  const { id: pending } = core.ingest({ company: 'Pendente', title: 'Editor', source_url: 'https://example.com/pendente', channel: 'form',
    verification: { status: 'verified', checked_at: new Date().toISOString(), notes: 'Conferida no anúncio original.' } });
  assert.throws(() => core.markApplied(pending), /aprovadas/);
  const id = approvedForm();
  const item = core.markApplied(id);
  assert.equal(item.status, 'submitted');
  assert.equal(item.stage, '');
  assert.ok(Date.parse(item.follow_up_at) > Date.now() + 6 * 86400000, 'cobrança sugerida em 7 dias');
  assert.throws(() => core.markApplied(id), /aprovadas/);
});

test('etapas do funil, cobrança, adiamento e contagem', () => {
  const id = approvedForm();
  core.markApplied(id);
  assert.throws(() => core.setStage(id, 'contratado'), /Etapa inválida/);
  core.setStage(id, 'interview');
  assert.equal(core.followUpDueAt(core.get(id)), null, 'em entrevista não há cobrança');
  core.setStage(id, '');
  core.recordFollowUp(id, 'elsewhere');
  assert.equal(core.get(id).follow_ups, 1);
  core.snoozeFollowUp(id, 3);
  assert.throws(() => core.snoozeFollowUp(id, 0), /entre 1 e 30/);
  core.recordFollowUp(id, 'elsewhere');
  assert.equal(core.followUpDueAt(core.get(id)), null, 'depois de 2 cobranças o Kito para de sugerir');
  const funnel = core.funnelStats();
  assert.equal(funnel.submitted, 2);
  assert.equal(funnel.waiting, 2);
});

test('cobrança vencida gera um aviso por dia, a partir das 9h', async () => {
  const id = approvedForm({ company: 'Atrasada' });
  core.markApplied(id);
  const later = new Date(Date.now() + 8 * 86400000);
  later.setHours(10, 0, 0, 0);
  assert.ok(core.dueFollowUps(later).some(item => item.id === id));
  const early = new Date(later); early.setHours(8, 0, 0, 0);
  const notes = [];
  await automationTick({ now: early, notify: n => notes.push(n), search: async () => ({ added: 0 }) });
  assert.equal(notes.filter(n => n.kind === 'follow_up').length, 0, 'antes das 9h não avisa');
  await automationTick({ now: later, notify: n => notes.push(n), search: async () => ({ added: 0 }) });
  const followUps = notes.filter(n => n.kind === 'follow_up');
  assert.equal(followUps.length, 1);
  assert.match(followUps[0].title, /candidaturas sem resposta|Hora de cobrar/);
  await automationTick({ now: new Date(later.getTime() + 3600000), notify: n => notes.push(n), search: async () => ({ added: 0 }) });
  assert.equal(notes.filter(n => n.kind === 'follow_up').length, 1, 'não repete no mesmo dia');
});

test('resposta do recrutador no Gmail move para "respondeu"', () => {
  const id = approvedForm({ company: 'Responde' });
  core.markApplied(id);
  core.linkMail(id, 'thread123', 'msg-sent');
  assert.equal(core.markMailReplyNotified(id, 'msg-reply'), true);
  assert.equal(core.get(id).stage, 'replied');
  assert.equal(core.followUpDueAt(core.get(id)), null);
});

test('rascunho de cobrança em português ou inglês conforme o anúncio', () => {
  const pt = followUpDraft({ company: 'Pixel', title: 'Editor de vídeo', description: 'Vaga para editor com experiência em vídeos para a nossa equipe.', submitted_at: '2026-11-20T12:00:00Z' }, { name: 'Ana' });
  assert.equal(pt.language, 'pt');
  assert.match(pt.body, /vaga de Editor de vídeo no dia 20 de novembro/);
  assert.match(pt.body, /Atenciosamente,\nAna$/);
  const en = followUpDraft({ company: 'Pixel', title: 'Motion Designer', description: 'You will work with our team and the brand. Your experience with After Effects and the design team are key for you.' });
  assert.equal(en.language, 'en');
  assert.match(en.subject, /^Following up/);
  assert.equal(looksEnglish('Vaga para designer com experiência'), false);
});

test('apresentação com lembrete entre colchetes não é aprovada', () => {
  const { id } = core.ingest({
    company: 'Lacuna', title: 'Motion Designer', source: 'Teste', source_url: 'https://example.com/lacuna', channel: 'form',
    cover_letter: 'Olá. [Descreva aqui sua experiência relacionada à vaga.]', requirements: 'After Effects',
    verification: { status: 'verified', checked_at: new Date().toISOString(), notes: 'Conferida no anúncio original.' }
  });
  assert.throws(() => core.decide(id, 'approved'), /colchetes/);
  core.decide(id, 'rejected');
});
