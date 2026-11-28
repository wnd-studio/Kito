export const APPEARANCES = ['auto', 'light', 'dark'];
export const ACCENTS = ['kito', 'blue', 'purple', 'orange', 'graphite'];
// Temas da primeira versão do Kito Mobile, convertidos para aparência + destaque (mesma regra do desktop).
const LEGACY_THEMES = {original: ['auto', 'kito'], light: ['light', 'kito'], midnight: ['dark', 'blue'], graphite: ['dark', 'graphite']};

// Mesmos nomes, ícones e cores das categorias do Kito para Windows (bank-insights.mjs).
export const EXPENSE_CATEGORIES = [
  {name: 'Alimentação', icon: 'food', tone: 'orange', color: '#FF9500'},
  {name: 'Moradia', icon: 'home', tone: 'blue', color: '#007AFF'},
  {name: 'Transporte', icon: 'transport', tone: 'teal', color: '#30B0C7'},
  {name: 'Saúde', icon: 'health', tone: 'red', color: '#FF3B30'},
  {name: 'Educação', icon: 'education', tone: 'yellow', color: '#FFCC00'},
  {name: 'Compras', icon: 'shopping', tone: 'pink', color: '#FF2D55'},
  {name: 'Assinaturas e serviços', icon: 'subscriptions', tone: 'indigo', color: '#5856D6'},
  {name: 'Entretenimento', icon: 'entertainment', tone: 'purple', color: '#AF52DE'},
  {name: 'Tributos e taxas', icon: 'taxes', tone: 'brown', color: '#A2845E'},
  {name: 'Transferências', icon: 'transfer', tone: 'gray', color: '#8E8E93'},
  {name: 'Outras', icon: 'other', tone: 'gray', color: '#8E8E93'}
];
export const INCOME_CATEGORIES = [
  {name: 'Salário', icon: 'income-salary', tone: 'green', color: '#34C759'},
  {name: 'Freelance', icon: 'income-freelance', tone: 'mint', color: '#00C7BE'},
  {name: 'Reembolsos', icon: 'income-refund', tone: 'cyan', color: '#32ADE6'},
  {name: 'Investimentos', icon: 'income-investment', tone: 'indigo', color: '#5856D6'},
  {name: 'Outras entradas', icon: 'income-other', tone: 'green', color: '#34C759'}
];
export const DEFAULT_CATEGORY = {expense: 'Outras', income: 'Outras entradas'};
const categoryList = type => type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
export function categoryMeta(type, name) {
  const list = categoryList(type);
  return list.find(entry => entry.name === name) || list.find(entry => entry.name === DEFAULT_CATEGORY[type]);
}

export const initialData = () => ({
  version: 1,
  nextId: 1,
  tasks: [], routines: [], transactions: [], bills: [], jobs: [], spaces: [], shortcuts: [],
  routineDays: {}, billPayments: {}, settings: {appearance: 'auto', accent: 'kito'}
});

const arrays = ['tasks', 'routines', 'transactions', 'bills', 'jobs', 'spaces', 'shortcuts'];
export const JOB_STATUSES = ['saved', 'applied', 'interview', 'accepted', 'rejected'];
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Um backup pode vir de qualquer lugar. Cada registro é reconstruído só com campos
// conhecidos e validados, para que nada chegue à interface sem o formato esperado.
function text(value, max, label, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) throw Error(`${label} obrigatório no backup.`);
    return '';
  }
  if (typeof value !== 'string') throw Error(`${label} inválido no backup.`);
  const result = value.trim().slice(0, max);
  if (required && !result) throw Error(`${label} obrigatório no backup.`);
  return result;
}
function date(value, label, required = false) {
  if ((value === undefined || value === null || value === '') && !required) return '';
  if (typeof value !== 'string' || !DATE.test(value)) throw Error(`${label} inválida no backup.`);
  return value;
}
function cents(value) {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 100000000000) throw Error('Valor inválido no backup.');
  return value;
}
function optionalUrl(value, label) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 2000) throw Error(`${label} inválido no backup.`);
  try { return safeUrl(value); } catch { throw Error(`${label} inválido no backup.`); }
}
const base = entry => ({ id: entry.id, created_at: typeof entry.created_at === 'string' ? entry.created_at.slice(0, 40) : '' });
const sanitizers = {
  tasks: entry => ({ ...base(entry), title: text(entry.title, 200, 'Título', true), due_on: date(entry.due_on, 'Data'), done: entry.done === true }),
  routines: entry => ({ ...base(entry), title: text(entry.title, 200, 'Título', true),
    time: typeof entry.time === 'string' && TIME.test(entry.time) ? entry.time : '' }),
  transactions: entry => {
    if (!['income', 'expense'].includes(entry.type)) throw Error('Tipo de movimentação inválido no backup.');
    // Categoria é opcional (backups antigos não têm). Só nomes conhecidos para o tipo são mantidos.
    const category = typeof entry.category === 'string' && categoryList(entry.type).some(item => item.name === entry.category)
      ? entry.category : DEFAULT_CATEGORY[entry.type];
    return { ...base(entry), title: text(entry.title, 200, 'Título', true), type: entry.type, category,
      amount_cents: cents(entry.amount_cents), occurred_on: date(entry.occurred_on, 'Data', true) };
  },
  bills: entry => ({ ...base(entry), title: text(entry.title, 200, 'Título', true), amount_cents: cents(entry.amount_cents),
    due_on: date(entry.due_on, 'Vencimento', true), repeat: entry.repeat === true }),
  jobs: entry => {
    const status = entry.status ?? 'saved';
    if (!JOB_STATUSES.includes(status)) throw Error('Situação de vaga inválida no backup.');
    // Aderência e motivo são opcionais: backups antigos não têm esses campos.
    const score = entry.match_score;
    if (score !== undefined && score !== null && score !== '' && (!Number.isInteger(score) || score < 0 || score > 100)) {
      throw Error('Aderência inválida no backup.');
    }
    return { ...base(entry), title: text(entry.title, 200, 'Título', true), company: text(entry.company, 200, 'Empresa'),
      url: optionalUrl(entry.url, 'Link da vaga'), status,
      match_score: Number.isInteger(score) ? score : null,
      match_reason: text(entry.match_reason, 200, 'Motivo') };
  },
  spaces: entry => {
    if (entry.items !== undefined && (!Array.isArray(entry.items) || entry.items.length > 200)) throw Error('Checklist inválido no backup.');
    if (entry.links !== undefined && (!Array.isArray(entry.links) || entry.links.length > 50)) throw Error('Links inválidos no backup.');
    return { ...base(entry), title: text(entry.title, 200, 'Título', true), note: text(entry.note, 4000, 'Nota'),
      items: (entry.items || []).map(item => {
        if (!isPlainObject(item)) throw Error('Checklist inválido no backup.');
        return { text: text(item.text, 150, 'Item', true), done: item.done === true };
      }),
      links: (entry.links || []).map(link => {
        if (!isPlainObject(link)) throw Error('Links inválidos no backup.');
        const url = optionalUrl(link.url, 'Link');
        if (!url) throw Error('Link inválido no backup.');
        return { title: text(link.title, 100, 'Nome do link') || url, url };
      }) };
  },
  shortcuts: entry => {
    const url = optionalUrl(entry.url, 'Link do atalho');
    if (!url) throw Error('Link do atalho inválido no backup.');
    return { ...base(entry), title: text(entry.title, 200, 'Título', true), url };
  }
};
function flags(input, pattern) {
  if (!isPlainObject(input)) return {};
  const result = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === true && pattern.test(key)) result[key] = true;
  }
  return result;
}

export function normalizeData(input) {
  if (!isPlainObject(input) || input.version !== 1) throw Error('Backup incompatível.');
  const data = initialData();
  data.nextId = Number.isSafeInteger(input.nextId) && input.nextId > 0 ? input.nextId : 1;
  for (const key of arrays) {
    if (!Array.isArray(input[key]) || input[key].length > 10000) throw Error(`Dados inválidos em ${key}.`);
    const seen = new Set();
    data[key] = input[key].map(entry => {
      if (!isPlainObject(entry) || !Number.isSafeInteger(entry.id) || entry.id < 1) throw Error('Identificador inválido.');
      if (seen.has(entry.id)) throw Error('Identificador repetido no backup.');
      seen.add(entry.id);
      data.nextId = Math.max(data.nextId, entry.id + 1);
      return sanitizers[key](entry);
    });
  }
  data.routineDays = flags(input.routineDays, /^\d{4}-\d{2}-\d{2}:\d{1,15}$/);
  data.billPayments = flags(input.billPayments, /^\d{4}-\d{2}:\d{1,15}$/);
  data.settings = normalizeSettings(input.settings);
  return data;
}

export function normalizeSettings(input) {
  const settings = isPlainObject(input) ? input : {};
  const legacy = typeof settings.theme === 'string' && Object.hasOwn(LEGACY_THEMES, settings.theme) ? LEGACY_THEMES[settings.theme] : null;
  return {
    appearance: APPEARANCES.includes(settings.appearance) ? settings.appearance : legacy?.[0] || 'auto',
    accent: ACCENTS.includes(settings.accent) ? settings.accent : legacy?.[1] || 'kito'
  };
}

export function shiftMonth(selected, delta) {
  const [year, mon] = selected.split('-').map(Number);
  const date = new Date(year, mon - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// Resumo de um mês: totais, comparação com o anterior e para onde foi o dinheiro.
export function monthSummary(data, selected = month()) {
  const current = totals(data, selected);
  const previousMonth = shiftMonth(selected, -1);
  const previous = totals(data, previousMonth);
  const group = type => {
    const map = new Map();
    let total = 0;
    for (const transaction of data.transactions) {
      if (transaction.type !== type || transaction.occurred_on.slice(0, 7) !== selected) continue;
      const meta = categoryMeta(type, transaction.category);
      const entry = map.get(meta.name) || {...meta, amount_cents: 0, count: 0};
      entry.amount_cents += transaction.amount_cents;
      entry.count += 1;
      total += transaction.amount_cents;
      map.set(meta.name, entry);
    }
    return [...map.values()].sort((a, b) => b.amount_cents - a.amount_cents)
      .map(entry => ({...entry, percent: total ? Math.round(entry.amount_cents / total * 1000) / 10 : 0}));
  };
  const change = (now, before) => before ? Math.round((now - before) / before * 1000) / 10 : null;
  const hasPrevious = data.transactions.some(transaction => transaction.occurred_on.slice(0, 7) === previousMonth);
  return {
    month: selected, previousMonth,
    income: current.income, expense: current.expense, net: current.income - current.expense,
    previous: {...previous, net: previous.income - previous.expense, hasData: hasPrevious},
    incomeChange: hasPrevious ? change(current.income, previous.income) : null,
    expenseChange: hasPrevious ? change(current.expense, previous.expense) : null,
    categories: group('expense'), incomeSources: group('income')
  };
}

export function monthHistory(data, selected = month(), count = 6) {
  return Array.from({length: count}, (_, index) => {
    const key = shiftMonth(selected, index - count + 1);
    return {month: key, ...totals(data, key)};
  });
}

export const today = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const month = (date = new Date()) => today(date).slice(0, 7);
export const money = cents => new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'}).format((Number(cents) || 0) / 100);
export function parseCents(value) {
  const raw = String(value).trim().replace(/\s/g, '').replace(/R\$/gi, '');
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  const number = Number(normalized);
  const cents = Math.round(number * 100);
  if (!raw || !Number.isFinite(number) || !Number.isSafeInteger(cents) || cents <= 0 || cents > 100000000000) throw Error('Informe um valor positivo válido.');
  return cents;
}
export function safeUrl(value) {
  const url = new URL(String(value).trim());
  if (!['https:', 'http:'].includes(url.protocol)) throw Error('Informe um link HTTP ou HTTPS.');
  return url.href;
}
export function billForMonth(bill, selected = month()) {
  if (bill.repeat && bill.due_on.slice(0, 7) <= selected) {
    const [year, mon] = selected.split('-').map(Number);
    const last = new Date(year, mon, 0).getDate();
    return {...bill, due_on: `${selected}-${String(Math.min(Number(bill.due_on.slice(8)), last)).padStart(2, '0')}`};
  }
  return bill.due_on.slice(0, 7) === selected ? bill : null;
}
export function totals(data, selected = month()) {
  return data.transactions.reduce((s, transaction) => {
    if (transaction.occurred_on.slice(0, 7) === selected) s[transaction.type] += transaction.amount_cents;
    return s;
  }, {income: 0, expense: 0});
}
export function newEntry(data, type, values) {
  if (!arrays.includes(type)) throw Error('Tipo inválido.');
  const entry = {id: data.nextId++, created_at: new Date().toISOString(), ...values};
  data[type].unshift(entry);
  return entry;
}
