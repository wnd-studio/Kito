// Converte a cópia do Kito para Windows (tabelas) no formato do celular.
// Os mesmos campos da sincronização pela rede Wi-Fi (sync.mjs); contas bancárias não vão.
import { categoryInfo, standardExpenseCategory, standardIncomeCategory } from '../../bank-insights.mjs';

const WEB = /^https?:\/\//i;

export function fromComputer(copy) {
  if (copy?.format !== 'kito-desktop' || copy.version !== 1 || !copy.tables) throw Error('A cópia do computador está em um formato que esta versão não conhece.');
  const rows = name => (Array.isArray(copy.tables[name]) ? copy.tables[name] : []);
  const pref = (key, fallback) => {
    try { return JSON.parse(rows('hub_preferences').find(row => row.key === key)?.value ?? '') ?? fallback; }
    catch { return fallback; }
  };
  const category = row => categoryInfo((row.type === 'income' ? standardIncomeCategory : standardExpenseCategory)(row.category, row.description)).name;
  const flags = (name, key) => Object.fromEntries(rows(name).map(row => [key(row), true]));
  const items = rows('hub_space_items');
  const data = {
    version: 1,
    tasks: rows('hub_tasks').map(r => ({ id: r.id, title: r.title, due_on: r.due_date || '', done: !!r.done, created_at: r.created_at })),
    routines: rows('hub_routines').map(r => ({ id: r.id, title: r.title, time: r.time, created_at: r.created_at })),
    transactions: rows('hub_transactions').filter(r => r.amount_cents > 0)
      .map(r => ({ id: r.id, title: r.description, type: r.type, category: category(r), amount_cents: r.amount_cents, occurred_on: r.occurred_on, created_at: r.created_at })),
    bills: rows('finance_bills').map(r => ({ id: r.id, title: r.description, amount_cents: r.amount_cents, due_on: r.due_on, repeat: !!r.repeat_monthly, created_at: r.created_at })),
    jobs: pref('mobile_jobs', []),
    spaces: rows('hub_spaces').map(space => {
      const own = items.filter(item => item.space_id === space.id);
      return {
        id: space.id, title: space.title, note: space.description, created_at: space.created_at,
        items: own.filter(item => item.kind === 'check').map(item => ({ text: item.title, done: !!item.done })),
        links: own.filter(item => item.kind === 'link' && WEB.test(item.url)).map(item => ({ title: item.title, url: item.url }))
      };
    }),
    shortcuts: rows('hub_shortcuts').filter(r => WEB.test(r.url)).map(r => ({ id: r.id, title: r.label, url: r.url, created_at: r.created_at })),
    routineDays: flags('hub_routine_days', r => `${r.day}:${r.routine_id}`),
    billPayments: flags('finance_bill_payments', r => `${r.month}:${r.bill_id}`),
    settings: pref('mobile_settings', { appearance: 'auto', accent: 'kito' })
  };
  const all = [data.tasks, data.routines, data.transactions, data.bills, data.jobs, data.spaces, data.shortcuts];
  data.nextId = 1 + Math.max(0, ...all.flat().map(entry => Number(entry.id) || 0));
  return data;
}
