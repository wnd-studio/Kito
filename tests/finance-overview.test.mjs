import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { financeOverview, standardExpenseCategory, standardIncomeCategory, categoryCatalog, resolveCategoryName } from '../bank-insights.mjs';

const folder = mkdtempSync(join(tmpdir(), 'wnd-finance-'));
process.env.VAGAS_DB_PATH = join(folder, 'test.sqlite');
const core = await import('../core.mjs');
const hub = await import('../hub.mjs');
after(() => {
  hub.closeHub();
  core.close();
  rmSync(folder, { recursive: true, force: true });
});

const bankRow = (id, date, amount, description, overrides = {}) => ({
  id, occurred_on: date, amount_cents: amount, description,
  account_id: 'bank-a', account_name: 'Conta corrente', account_type: 'BANK',
  currency: 'BRL', status: 'POSTED', category: '', ...overrides
});
const manualRow = (id, date, type, amount, description, category = 'Geral') =>
  ({ id, occurred_on: date, type, amount_cents: amount, description, category });

const manual = [
  manualRow(1, '2026-11-05', 'income', 500000, 'Pagamento mensal', 'Salário'),
  manualRow(2, '2026-11-06', 'expense', 150000, 'Aluguel', 'casa'),
  manualRow(3, '2026-11-08', 'expense', 40000, 'Mercado do mês'),
  manualRow(4, '2026-10-05', 'income', 400000, 'Pagamento mensal', 'Salário'),
  manualRow(5, '2026-10-06', 'expense', 100000, 'Aluguel', 'Moradia')
];
const bank = [
  bankRow('salary', '2026-11-10', 20000, 'Salario empresa'),
  bankRow('netflix', '2026-11-15', -3990, 'Netflix'),
  bankRow('ifood', '2026-11-12', 5000, 'iFood pedido', { account_type: 'CREDIT', account_id: 'card' }),
  bankRow('refund', '2026-11-13', 1000, 'Estorno iFood'),
  bankRow('own-out', '2026-11-18', -10000, 'PIX enviado'),
  bankRow('own-in', '2026-11-18', 10000, 'PIX recebido', { account_id: 'bank-b' }),
  bankRow('card-payment', '2026-11-17', -50000, 'Pagamento de fatura do cartão')
];
const now = new Date(2026, 10, 20, 12);

test('visão unificada soma manual e banco, sem transferências internas nem fatura', () => {
  const overview = financeOverview({ month: '2026-11', manual, bank, now,
    budgets: [{ category: 'Alimentação', limit_cents: 40000 }] });
  assert.equal(overview.totals.incomeCents, 520000);
  assert.equal(overview.totals.expenseCents, 197990);
  assert.equal(overview.totals.netCents, 322010);
  assert.deepEqual(overview.totals.bySource.manual, { incomeCents: 500000, expenseCents: 190000, count: 3 });
  assert.deepEqual(overview.totals.bySource.bank, { incomeCents: 20000, expenseCents: 7990, count: 4 });
  assert.equal(overview.sources.bank.excludedTransfers, 2);

  assert.deepEqual(overview.categories.map(c => [c.name, c.amountCents, c.icon]), [
    ['Moradia', 150000, 'home'], ['Alimentação', 44000, 'food'], ['Entretenimento', 3990, 'entertainment']
  ]);
  assert.equal(overview.categories[0].percent, 75.8);
  assert.equal(overview.categories[1].count, 2);
  assert.equal(overview.categories[1].budgetCents, 40000);
  assert.deepEqual(overview.incomeSources.map(s => [s.name, s.amountCents, s.percent, s.icon]), [['Salário', 520000, 100, 'income-salary']]);
  assert.equal(overview.topDestinations[0].name, 'Aluguel');
  assert.equal(overview.topDestinations[0].icon, 'home');

  assert.equal(overview.budgets[0].status, 'over');
  assert.equal(overview.budgets[0].spentCents, 44000);
  assert.equal(overview.budgets[0].remainingCents, -4000);
});

test('comparação com mês anterior, médias, histórico e série diária', () => {
  const overview = financeOverview({ month: '2026-11', manual, bank, now });
  assert.equal(overview.previousMonth, '2026-10');
  assert.equal(overview.nextMonth, '2026-12');
  assert.equal(overview.comparison.incomeChangeCents, 120000);
  assert.equal(overview.comparison.incomeChangePercent, 30);
  assert.equal(overview.comparison.expenseChangePercent, 98);
  assert.deepEqual(overview.averages.last3, { months: 1, incomeCents: 400000, expenseCents: 100000, netCents: 300000 });
  assert.equal(overview.history.length, 6);
  assert.deepEqual(overview.history.at(-1), { month: '2026-11', incomeCents: 520000, expenseCents: 197990, netCents: 322010, hasData: true });
  assert.equal(overview.history.at(-2).expenseCents, 100000);
  assert.equal(overview.history[0].month, '2026-06');
  assert.equal(overview.history[0].hasData, false);
  assert.equal(overview.daily.length, 30);
  assert.equal(overview.daily[4].incomeCents, 500000);
  assert.equal(overview.daily.at(-1).balanceCents, 322010);
  assert.equal(overview.daily[19].future, false);
  assert.equal(overview.daily[20].future, true);
  assert.equal(overview.totals.savingsRate, 61.9);
});

test('mês sem dados retorna zeros e comparação nula', () => {
  const overview = financeOverview({ month: '2025-01', manual, bank, now });
  assert.equal(overview.totals.incomeCents, 0);
  assert.equal(overview.totals.expenseCents, 0);
  assert.equal(overview.totals.savingsRate, null);
  assert.deepEqual(overview.categories, []);
  assert.equal(overview.comparison.incomeChangePercent, null);
  assert.equal(overview.averages.last6, null);
  assert.equal(overview.daily.length, 31);
  assert.throws(() => financeOverview({ month: '2026-13' }), /Mês inválido/);
  assert.throws(() => financeOverview({ month: 'novembro' }), /Mês inválido/);
});

test('lançamento manual igual a uma despesa bancária é sinalizado como possível duplicado', () => {
  const overview = financeOverview({ month: '2026-11', now,
    manual: [manualRow(9, '2026-11-15', 'expense', 3990, 'Netflix', 'Entretenimento')], bank: [bankRow('n', '2026-11-16', -3990, 'Netflix')] });
  assert.equal(overview.sources.possibleDuplicates, 1);
});

test('categorias livres antigas são mapeadas para categorias padrão', () => {
  assert.equal(standardExpenseCategory('casa', 'Conta'), 'Moradia');
  assert.equal(standardExpenseCategory('Geral', 'Mercado do mês'), 'Alimentação');
  assert.equal(standardExpenseCategory('Uber', ''), 'Transporte');
  assert.equal(standardExpenseCategory('farmácia', ''), 'Saúde');
  assert.equal(standardExpenseCategory('Geral', 'Coisa qualquer'), 'Outras');
  assert.equal(standardExpenseCategory('food', ''), 'Alimentação');
  assert.equal(standardIncomeCategory('Trabalho', 'Projeto freelance'), 'Freelance');
  assert.equal(standardIncomeCategory('', 'Holerite novembro'), 'Salário');
  assert.equal(standardIncomeCategory('Geral', 'Reembolso viagem'), 'Reembolsos');
  assert.equal(standardIncomeCategory('', 'Rendimento CDB'), 'Investimentos');
  assert.equal(standardIncomeCategory('', 'Presente'), 'Outras entradas');
  assert.equal(resolveCategoryName('income-salary'), 'Salário');
  assert.equal(resolveCategoryName('alimentacao'), 'Alimentação');
  const catalog = categoryCatalog();
  assert.ok(catalog.expense.every(entry => entry.icon && entry.color && entry.kind === 'expense'));
  assert.ok(catalog.income.every(entry => entry.icon.startsWith('income-')));
});

test('hub preserva texto antigo, edita lançamento, valida orçamento e gera a visão do mês', () => {
  const legacy = hub.addTransaction({ description: 'Aluguel', type: 'expense', amount_cents: 120000, category: 'casa', occurred_on: '2026-11-03' });
  const saved = hub.getHub('2026-11-03').transactions.find(tx => tx.id === legacy.id);
  assert.equal(saved.category, 'casa');
  assert.equal(saved.category_standard, 'Moradia');
  assert.equal(saved.category_icon, 'home');
  const income = hub.addTransaction({ description: 'Projeto', type: 'income', amount_cents: 300000, category: 'income-freelance', occurred_on: '2026-11-04' });
  assert.equal(hub.getHub('2026-11-04').transactions.find(tx => tx.id === income.id).category, 'Freelance');

  const edited = hub.editTransaction(legacy.id, { description: 'Aluguel novembro', type: 'expense', amount_cents: 125000, category: 'Moradia', occurred_on: '2026-11-05' });
  assert.equal(edited.transaction.amount_cents, 125000);
  assert.equal(edited.transaction.description, 'Aluguel novembro');
  assert.throws(() => hub.editTransaction(legacy.id, { description: 'X', type: 'expense', amount_cents: 0, occurred_on: '2026-11-05' }), /Valor inválido/);
  assert.throws(() => hub.editTransaction(legacy.id, { description: 'X', type: 'gift', amount_cents: 10, occurred_on: '2026-11-05' }), /Tipo inválido/);
  assert.throws(() => hub.editTransaction(99999, { description: 'X', type: 'expense', amount_cents: 10, occurred_on: '2026-11-05' }), /inexistente/);

  assert.throws(() => hub.setFinanceBudget({ category: 'Salário', limit_cents: 1000 }), /Categoria de despesa inválida/);
  assert.throws(() => hub.setFinanceBudget({ category: 'Moradia', limit_cents: -5 }), /Limite inválido/);
  assert.throws(() => hub.setFinanceBudget({ category: 'Moradia', limit_cents: 10.5 }), /Limite inválido/);
  assert.deepEqual(hub.setFinanceBudget({ category: 'home', limit_cents: 100000 }), { category: 'Moradia', limit_cents: 100000 });
  hub.setFinanceBudget({ category: 'Moradia', limit_cents: 200000 });
  assert.equal(hub.getFinanceBudgets().length, 1);
  assert.equal(hub.getFinanceBudgets()[0].icon, 'home');

  const overview = hub.getFinanceOverview('2026-11', { now: new Date(2026, 10, 20) });
  assert.equal(overview.totals.incomeCents, 300000);
  assert.equal(overview.totals.expenseCents, 125000);
  assert.equal(overview.budgets[0].status, 'ok');
  assert.equal(overview.budgets[0].percent, 62.5);
  assert.equal(overview.sources.bank.connected, 0);
  assert.equal(overview.sources.bank.stale, false);
  assert.ok(Array.isArray(overview.bills.bills));
  assert.throws(() => hub.getFinanceOverview('2026-00'), /Mês inválido/);

  hub.deleteFinanceBudget('Moradia');
  assert.equal(hub.getFinanceBudgets().length, 0);
  assert.throws(() => hub.deleteFinanceBudget('Moradia'), /inexistente/);
  hub.deleteTransaction(legacy.id);
  hub.deleteTransaction(income.id);
});

test('dados bancários sem sincronização aparecem como desatualizados', () => {
  const itemId = '0f0e0d0c-0b0a-4908-8706-050403020100';
  hub.addBankItem(itemId);
  const overview = hub.getFinanceOverview('2026-11');
  assert.equal(overview.sources.bank.connected, 1);
  assert.equal(overview.sources.bank.stale, true);
  assert.equal(overview.sources.bank.staleReason, 'never_synced');
  hub.removeBankItem(itemId);
});
