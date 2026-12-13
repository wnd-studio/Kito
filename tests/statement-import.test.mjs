import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseStatement, parseAmount, isOwnMovement } from '../statement-import.mjs';

const folder = mkdtempSync(join(tmpdir(), 'kito-extrato-'));
process.env.VAGAS_DB_PATH = join(folder, 'k.sqlite');
const { importStatement, undoStatementImport, getFinanceOverview } = await import('../hub.mjs');
test.after(() => { try { rmSync(folder, { recursive: true, force: true }); } catch {} });

// OFX 1.x como os bancos brasileiros exportam: SGML sem fechar etiquetas, Windows-1252 e fuso na data.
const OFX = `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>123-4</BANKACCTFROM><BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261201120000[-3:BRT]
<TRNAMT>-45.90
<FITID>a1
<MEMO>Farmácia São João
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261205
<TRNAMT>2500,00
<FITID>a2
<MEMO>Salário
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261210
<TRNAMT>-800.00
<FITID>a3
<MEMO>Pagamento de fatura
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
const b64 = (text, encoding = 'latin1') => Buffer.from(text, encoding).toString('base64');

test('valores em formato brasileiro e americano', () => {
  assert.equal(parseAmount('R$ 1.234,56'), 123456);
  assert.equal(parseAmount('-1234.56'), -123456);
  assert.equal(parseAmount('1,234.56'), 123456);
  assert.equal(parseAmount('12,00 D'), -1200);
  assert.equal(parseAmount('1.500'), 150000);
  assert.equal(parseAmount(''), null);
});

test('OFX em latin-1: datas, acentos e sinais', () => {
  const { entries } = parseStatement(Buffer.from(OFX, 'latin1'));
  assert.deepEqual(entries.map(e => [e.date, e.cents, e.description]), [
    ['2026-12-01', -4590, 'Farmácia São João'], ['2026-12-05', 250000, 'Salário'], ['2026-12-10', -80000, 'Pagamento de fatura']]);
});

test('CSV do Inter com preâmbulo, ponto e vírgula e linha de saldo', () => {
  const csv = 'Extrato Conta Corrente\nConta;123\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n01/12/2026;Pix enviado;Padaria;-12,50;100,00\n02/12/2026;Saldo do dia;;100,00;100,00\n';
  const { entries } = parseStatement(Buffer.from(csv, 'utf8'));
  assert.deepEqual(entries.map(e => [e.date, e.cents, e.description]), [['2026-12-01', -1250, 'Pix enviado - Padaria']]);
});

test('pagamento de fatura não conta; compra no débito conta', () => {
  assert.equal(isOwnMovement('Pagamento efetuado: Fatura cartão Inter'), true);
  assert.equal(isOwnMovement('Aplicação RDB'), true);
  assert.equal(isOwnMovement('Pagamento cartão de débito Mercado'), false);
});

test('prévia não grava, importar de novo não repete e dá para desfazer', () => {
  const preview = importStatement({ content: b64(OFX) });
  assert.deepEqual([preview.fresh, preview.own, preview.duplicates, preview.batch], [2, 1, 0, undefined]);
  assert.equal(getFinanceOverview('2026-12').totals.expenseCents, 0);
  const saved = importStatement({ content: b64(OFX), commit: true });
  assert.ok(saved.batch);
  const totals = getFinanceOverview('2026-12').totals;
  assert.deepEqual([totals.incomeCents, totals.expenseCents], [250000, 4590]);
  assert.deepEqual([importStatement({ content: b64(OFX), commit: true }).fresh, getFinanceOverview('2026-12').totals.expenseCents], [0, 4590]);
  assert.equal(undoStatementImport(saved.batch).removed, 2);
  assert.equal(getFinanceOverview('2026-12').totals.expenseCents, 0);
});

test('fatura de cartão em CSV entra como gasto e dois cafés iguais contam duas vezes', () => {
  const csv = 'date,title,amount\n2026-11-03,Café,8.00\n2026-11-03,Café,8.00\n2026-11-10,Pagamento recebido,-500.00\n';
  const saved = importStatement({ content: b64(csv, 'utf8'), commit: true });
  assert.deepEqual([saved.fresh, saved.own, saved.expenseCents, saved.incomeCents], [2, 1, 1600, 0]);
});

test('arquivo que não é extrato é recusado', () => {
  assert.throws(() => importStatement({ content: b64('nada aqui', 'utf8') }), /Não encontrei/);
});

test('data futura fica de fora e o mesmo período em outro formato não duplica', () => {
  const ano = new Date().getFullYear() + 1;
  const futuro = importStatement({ content: b64(`Data,Descrição,Valor\n05/01/${ano},Parcela futura,-10.00\n`, 'utf8') });
  assert.deepEqual([futuro.fresh, futuro.future], [0, 1]);
  const primeiro = 'Data,Descrição,Valor\n03/02/2025,Padaria Pão,-12.34\n';
  importStatement({ content: b64(primeiro, 'utf8'), commit: true });
  const outro = 'Data,Descrição,Valor\n03/02/2025,PADARIA PAO LTDA,-12.34\n03/02/2025,Padaria outra compra,-12.34\n';
  const pulando = importStatement({ content: b64(outro, 'utf8') });
  assert.deepEqual([pulando.fresh, pulando.similar], [1, 1], 'só um dos dois iguais já existia');
  assert.equal(importStatement({ content: b64(outro, 'utf8'), skipSimilar: false }).fresh, 2);
  const mesmo = importStatement({ content: b64(primeiro, 'utf8') });
  assert.deepEqual([mesmo.duplicates, mesmo.similar], [1, 0], 'o mesmo arquivo continua sendo reconhecido');
});
