import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData, normalizeData, parseCents, money, safeUrl, billForMonth, totals, newEntry,
  monthSummary, monthHistory, shiftMonth, categoryMeta, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../src/model.js';

test('backup antigo (sem categoria e com tema antigo) continua válido e é migrado', () => {
  const legacy = {version: 1, nextId: 3, tasks: [], routines: [], bills: [], jobs: [], spaces: [], shortcuts: [],
    transactions: [{id: 1, title: 'Mercado', type: 'expense', amount_cents: 5000, occurred_on: '2026-11-02'},
      {id: 2, title: 'Salário', type: 'income', amount_cents: 300000, occurred_on: '2026-11-05'}],
    routineDays: {}, billPayments: {}, settings: {theme: 'midnight'}};
  const restored = normalizeData(legacy);
  assert.equal(restored.transactions[0].category, 'Outras');
  assert.equal(restored.transactions[1].category, 'Outras entradas');
  assert.deepEqual(restored.settings, {appearance: 'dark', accent: 'blue'});
  assert.deepEqual(normalizeData({...legacy, settings: {theme: 'original'}}).settings, {appearance: 'auto', accent: 'kito'});
  assert.deepEqual(normalizeData({...legacy, settings: {theme: 'light'}}).settings, {appearance: 'light', accent: 'kito'});
  assert.deepEqual(normalizeData({...legacy, settings: {theme: 'graphite'}}).settings, {appearance: 'dark', accent: 'graphite'});
  assert.deepEqual(normalizeData({...legacy, settings: undefined}).settings, {appearance: 'auto', accent: 'kito'});
});

test('categoria e ajustes inválidos no backup voltam ao padrão seguro', () => {
  const state = {...initialData(), transactions: [
    {id: 1, title: 'A', type: 'expense', amount_cents: 100, occurred_on: '2026-11-01', category: '<img src=x onerror=1>'},
    {id: 2, title: 'B', type: 'income', amount_cents: 100, occurred_on: '2026-11-01', category: 'Alimentação'},
    {id: 3, title: 'C', type: 'expense', amount_cents: 100, occurred_on: '2026-11-01', category: 'Moradia'}],
    settings: {appearance: '"><script>', accent: 'javascript:'}};
  const restored = normalizeData(state);
  assert.equal(restored.transactions[0].category, 'Outras');
  assert.equal(restored.transactions[1].category, 'Outras entradas', 'categoria de despesa não vale para entrada');
  assert.equal(restored.transactions[2].category, 'Moradia');
  assert.deepEqual(restored.settings, {appearance: 'auto', accent: 'kito'});
});

test('categorias compartilham nomes, ícones e cores com o desktop', () => {
  assert.deepEqual(categoryMeta('expense', 'Alimentação'), {name: 'Alimentação', icon: 'food', tone: 'orange', color: '#FF9500'});
  assert.equal(categoryMeta('income', 'Salário').icon, 'income-salary');
  assert.equal(categoryMeta('expense', 'inexistente').name, 'Outras');
  assert.equal(EXPENSE_CATEGORIES.length, 11);
  assert.equal(INCOME_CATEGORIES.length, 5);
});

test('resumo do mês mostra para onde foi o dinheiro e compara com o anterior', () => {
  const state = initialData();
  newEntry(state, 'transactions', {title: 'Aluguel', type: 'expense', amount_cents: 150000, occurred_on: '2026-11-05', category: 'Moradia'});
  newEntry(state, 'transactions', {title: 'Mercado', type: 'expense', amount_cents: 30000, occurred_on: '2026-11-08', category: 'Alimentação'});
  newEntry(state, 'transactions', {title: 'Feira', type: 'expense', amount_cents: 20000, occurred_on: '2026-11-09', category: 'Alimentação'});
  newEntry(state, 'transactions', {title: 'Salário', type: 'income', amount_cents: 400000, occurred_on: '2026-11-01', category: 'Salário'});
  newEntry(state, 'transactions', {title: 'Salário', type: 'income', amount_cents: 320000, occurred_on: '2026-10-01', category: 'Salário'});
  newEntry(state, 'transactions', {title: 'Aluguel', type: 'expense', amount_cents: 160000, occurred_on: '2026-10-05', category: 'Moradia'});
  const summary = monthSummary(state, '2026-11');
  assert.equal(summary.income, 400000);
  assert.equal(summary.expense, 200000);
  assert.equal(summary.net, 200000);
  assert.equal(summary.previousMonth, '2026-10');
  assert.equal(summary.incomeChange, 25);
  assert.equal(summary.expenseChange, 25);
  assert.deepEqual(summary.categories.map(item => [item.name, item.amount_cents, item.percent, item.count]),
    [['Moradia', 150000, 75, 1], ['Alimentação', 50000, 25, 2]]);
  assert.equal(summary.incomeSources[0].name, 'Salário');
  const empty = monthSummary(state, '2026-09');
  assert.equal(empty.expense, 0);
  assert.equal(empty.incomeChange, null);
  assert.deepEqual(empty.categories, []);
});

test('navegação entre meses e histórico de 6 meses', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  const state = initialData();
  newEntry(state, 'transactions', {title: 'X', type: 'expense', amount_cents: 1000, occurred_on: '2026-07-10'});
  const history = monthHistory(state, '2026-11', 6);
  assert.deepEqual(history.map(entry => entry.month), ['2026-06','2026-07','2026-08','2026-09','2026-10','2026-11']);
  assert.equal(history[1].expense, 1000);
});

test('estado inicial e restauração preservam os registros', () => {
  const state = initialData();
  newEntry(state, 'tasks', {title:'Concluir projeto', done:false});
  state.routineDays['2026-11-20:1'] = true;
  const restored = normalizeData(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.tasks[0].title, 'Concluir projeto');
  assert.equal(restored.nextId, 2);
  assert.equal(restored.routineDays['2026-11-20:1'], true);
  newEntry(restored,'tasks',{title:'Próxima',done:false});
  assert.equal(restored.tasks[0].id, 2);
});
test('backup inválido é rejeitado', () => {
  assert.throws(() => normalizeData({version:2}), /incompatível/);
  assert.throws(() => normalizeData({...initialData(), tasks:'inválido'}), /inválidos/);
  assert.throws(() => normalizeData({...initialData(), tasks:[{id:0}]}), /Identificador/);
});
test('valores em reais e centavos são convertidos sem perda monetária', () => {
  assert.equal(parseCents('R$ 1.234,56'), 123456);
  assert.equal(parseCents('12.99'), 1299);
  assert.equal(parseCents('0,01'), 1);
  assert.equal(money(123456), 'R$ 1.234,56');
  assert.throws(() => parseCents('0,00'));
  assert.throws(() => parseCents('-50'));
  assert.throws(() => parseCents('coisa'));
});
test('backup malicioso é rejeitado ou higienizado antes de chegar à interface', () => {
  const good = {...initialData(), nextId: 9,
    transactions: [{id: 1, title: 'Salário', type: 'income', amount_cents: 500000, occurred_on: '2026-11-05', extra: '<img src=x onerror=alert(1)>'}],
    jobs: [{id: 2, title: 'Designer', company: 'Estúdio', url: 'https://example.com/vaga', status: 'applied'}],
    spaces: [{id: 3, title: 'Projeto', note: 'Notas', items: [{text: 'Item', done: true}], links: [{title: 'Site', url: 'https://example.com'}]}],
    shortcuts: [{id: 4, title: 'Portal', url: 'https://example.com'}],
    routineDays: {'2026-11-20:1': true, '<script>': true, '2026-11-21:2': 'sim'},
    billPayments: {'2026-11:3': true, 'x': true}};
  const restored = normalizeData(good);
  assert.equal(restored.transactions[0].extra, undefined);
  assert.deepEqual(restored.routineDays, {'2026-11-20:1': true});
  assert.deepEqual(restored.billPayments, {'2026-11:3': true});
  assert.equal(restored.nextId, 9);
  const withTransaction = transaction => ({...initialData(), transactions: [{id: 1, title: 'X', type: 'expense', amount_cents: 100, occurred_on: '2026-11-01', ...transaction}]});
  assert.throws(() => normalizeData(withTransaction({type: 'x" onmouseover="alert(1)'})), /Tipo de movimentação/);
  assert.throws(() => normalizeData(withTransaction({amount_cents: '100'})), /Valor inválido/);
  assert.throws(() => normalizeData(withTransaction({occurred_on: '2026-13-01'})), /Data inválida/);
  assert.throws(() => normalizeData(withTransaction({title: {toString: 'x'}})), /Título inválido/);
  assert.throws(() => normalizeData({...initialData(), jobs: [{id: 1, title: 'Vaga', url: 'javascript:alert(1)'}]}), /Link da vaga/);
  assert.throws(() => normalizeData({...initialData(), jobs: [{id: 1, title: 'Vaga', status: '<b>'}]}), /Situação/);
  assert.throws(() => normalizeData({...initialData(), shortcuts: [{id: 1, title: 'A', url: 'file:///etc/passwd'}]}), /atalho/);
  assert.throws(() => normalizeData({...initialData(), spaces: [{id: 1, title: 'A', links: [{url: 'data:text/html,x'}]}]}), /Link/);
  assert.throws(() => normalizeData({...initialData(), tasks: [{id: 1, title: 'A'}, {id: 1, title: 'B'}]}), /repetido/);
  assert.equal(normalizeData({...initialData(), routines: [{id: 1, title: 'Correr', time: '25:99'}]}).routines[0].time, '');
});
test('links limitados a HTTP e HTTPS', () => {
  assert.equal(safeUrl('https://example.com/vaga'), 'https://example.com/vaga');
  assert.throws(() => safeUrl('javascript:alert(1)'));
  assert.throws(() => safeUrl('file:///etc/passwd'));
});
test('conta mensal adapta o dia ao último dia do mês', () => {
  const bill = {id:5, title:'Aluguel', due_on:'2026-01-31', repeat:true};
  assert.equal(billForMonth(bill,'2026-02').due_on, '2026-02-28');
  assert.equal(billForMonth(bill,'2026-03').due_on, '2026-03-31');
  assert.equal(billForMonth(bill,'2025-12'), null);
});
test('saldo mensal contabiliza entradas e saídas do mês correto', () => {
  const state = initialData();
  newEntry(state,'transactions',{occurred_on:'2026-11-20',type:'income',amount_cents:50000});
  newEntry(state,'transactions',{occurred_on:'2026-11-19',type:'expense',amount_cents:1050});
  newEntry(state,'transactions',{occurred_on:'2026-10-01',type:'expense',amount_cents:9999});
  assert.deepEqual(totals(state,'2026-11'),{income:50000,expense:1050});
});
test('vagas aceitam aderência e motivo opcionais sem quebrar backups antigos', () => {
  const base = {...initialData(), nextId: 4};
  const antigo = normalizeData({...base, jobs:[{id:1, title:'Designer', status:'applied'}]});
  assert.equal(antigo.jobs[0].match_score, null);
  assert.equal(antigo.jobs[0].match_reason, '');
  const novo = normalizeData({...base, jobs:[{id:2, title:'Motion', status:'saved', match_score:82, match_reason:'Remoto e After Effects'}]});
  assert.equal(novo.jobs[0].match_score, 82);
  assert.equal(novo.jobs[0].match_reason, 'Remoto e After Effects');
  assert.throws(() => normalizeData({...base, jobs:[{id:3, title:'X', status:'saved', match_score:101}]}), /Aderência/);
  assert.throws(() => normalizeData({...base, jobs:[{id:3, title:'X', status:'saved', match_score:'90'}]}), /Aderência/);
});
