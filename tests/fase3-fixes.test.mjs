import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'kito-fase3-'));
process.env.VAGAS_DB_PATH = join(folder, 'test.sqlite');
process.env.KITO_RESUME_DIR = join(folder, 'curriculos');
mkdirSync(process.env.KITO_RESUME_DIR, { recursive: true });
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
after(() => { hub.closeHub(); core.close(); rmSync(folder, { recursive: true, force: true }); });

const verified = { status: 'verified', checked_at: new Date().toISOString(), notes: 'Anúncio aberto e título confirmado na página.' };

test('currículo legado fora da pasta não trava a edição, mas continua bloqueado na aprovação', () => {
  const { id } = core.ingest({ company: 'Estúdio', title: 'Editor', source_url: 'https://exemplo.com/vaga-legado',
    channel: 'email', recipient: 'rh@exemplo.com', subject: 'Candidatura', cover_letter: 'Olá', verification: verified });
  const outside = join(folder, 'cv-antigo.pdf');
  writeFileSync(outside, 'pdf');
  // Simula um registro criado antes da pasta dedicada.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const raw = new DatabaseSync(process.env.VAGAS_DB_PATH);
  raw.prepare('UPDATE opportunities SET resume_path=? WHERE id=?').run(outside, id);
  raw.close();
  const edited = core.edit(id, { cover_letter: 'Olá, tudo bem?', resume_path: outside, confirm_recipient: true });
  assert.equal(edited.resume_path, outside);
  assert.equal(edited.cover_letter, 'Olá, tudo bem?');
  assert.throws(() => core.edit(id, { resume_path: join(folder, 'outro.pdf') }), /Currículo|pasta/);
  assert.throws(() => core.decide(id, 'approved'), /pasta|Currículo/);
});

test('destaques da triagem são gravados como JSON limpo', () => {
  const { id } = core.ingest({ company: 'Agência', title: 'Motion designer', source_url: 'https://exemplo.com/vaga-destaques',
    match_highlights: { highlights: ['Cargo cita motion', 42, ''], matched_keywords: ['motion'] }, verification: verified });
  const stored = JSON.parse(core.get(id).match_highlights);
  assert.deepEqual(stored, { highlights: ['Cargo cita motion'], matched_keywords: ['motion'] });
  const { id: plain } = core.ingest({ company: 'Agência', title: 'Editor', source_url: 'https://exemplo.com/vaga-sem-destaques' });
  assert.equal(core.get(plain).match_highlights, '');
});

test('atalho repetido devolve mensagem clara', () => {
  hub.addShortcut({ label: 'Portfólio', url: 'https://exemplo.com/portfolio' });
  assert.throws(() => hub.addShortcut({ label: 'De novo', url: 'https://exemplo.com/portfolio' }), /Esse atalho já existe/);
});

test('overview devolve os lançamentos do mês unificados e o total mensal das recorrências', () => {
  hub.addTransaction({ description: 'Mercado', type: 'expense', amount_cents: 12345, category: 'Alimentação', occurred_on: '2026-11-03' });
  hub.addTransaction({ description: 'Salário', type: 'income', amount_cents: 500000, category: 'Salário', occurred_on: '2026-11-05' });
  hub.addTransaction({ description: 'Mês passado', type: 'expense', amount_cents: 999, category: 'Outras', occurred_on: '2026-10-28' });
  const overview = hub.getFinanceOverview('2026-11', { now: new Date('2026-11-20T12:00:00') });
  assert.equal(overview.transactions.length, 2);
  assert.deepEqual(overview.transactions.map(row => row.description), ['Salário', 'Mercado']);
  const market = overview.transactions.find(row => row.description === 'Mercado');
  assert.equal(market.source, 'manual');
  assert.equal(market.amountCents, 12345);
  assert.equal(market.category, 'Alimentação');
  assert.equal(market.icon, 'food');
  assert.ok(Number.isInteger(market.id));
  assert.equal(typeof overview.recurring.monthlyCents, 'number');
});

test('overview sem mês usa o mês local', () => {
  const now = new Date();
  const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  assert.equal(hub.getFinanceOverview().month, expected);
});
