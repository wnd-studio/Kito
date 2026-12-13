// Analisa exclusivamente transações já importadas para o SQLite local.
export const BANK_CATEGORIES = [
  'Alimentação', 'Entretenimento', 'Assinaturas e serviços', 'Moradia',
  'Transporte', 'Saúde', 'Educação', 'Compras', 'Tributos e taxas', 'Outras'
];

const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const categoryRules = [
  ['Alimentação', /ifood|rappi|uber\s*eats|restaurante|lanchonete|pizzaria|padaria|cafeteria|supermercado|hipermercado|mercadinho|atacadao|assai|carrefour|pao de acucar|comida|aliment|food|grocer|restaurant|delivery|burger|acougue/],
  ['Entretenimento', /netflix|spotify|disney\+?|hbo|max\.com|prime\s*video|youtube\s*premium|steam|epic\s*games|playstation|xbox|cinema|ingresso|twitch|entertain|music\s*streaming|video\s*streaming|streaming|games|jogos/],
  ['Assinaturas e serviços', /adobe|creative\s*cloud|figma|canva|google\s*one|icloud|dropbox|microsoft\s*365|office\s*365|chatgpt|openai|github|notion|assinatura|subscription|digital\s*services|software|saas/],
  ['Moradia', /aluguel|condominio|energia|equatorial|eletrobras|saneamento|conta de agua|internet|provedor|fibra|vivo|claro|tim\b|oi\s*movel|housing|utilities|electric|water\s*bill|rent|telecom/],
  ['Transporte', /uber(?!\s*eats)|99pop|99\s*app|taxi|ride.hailing|combustivel|gasolina|posto|estacionamento|passagem|transporte|transport|mobility|fuel|metro|onibus/],
  ['Saúde', /farmacia|drogaria|hospital|clinica|dentista|medic|saude|health|pharmacy|insurance|laboratorio/],
  ['Educação', /faculdade|universidade|udemy|alura|escola|curso|educa|college|tuition/],
  ['Compras', /mercado\s*livre|mercadopago\s*loja|shopee|amazon(?!\s*prime\s*video)|magalu|magazine\s*luiza|lojas|shopping|ecommerce|retail/],
  ['Tributos e taxas', /imposto|taxa|tarifa|juros|tribut|fee|interest|tax\b|iof\b/]
];

const transferPattern = /(?:^|\b)(?:transferencia|transfer|ted\b|doc\b|pix\s+(?:enviado|recebido|para|de|transferencia)|resgate\s+de\s+investimento|aplicacao\s+em\s+investimento|pagamento\s+(?:de\s+)?fatura|pagto\s+(?:de\s+)?cartao|fatura\s+(?:do\s+)?cartao|credit\s+card\s+payment)(?:\b|$)/;
// Lojas e prestadores com identidade reconhecível mesmo quando o banco muda a descrição.
const subscriptionMerchants = [
  ['Spotify', /\bspotify\b/],
  ['Netflix', /\bnetflix\b/],
  ['Adobe', /\badobe\b|creative\s*cloud/],
  ['OpenAI / ChatGPT', /\bopenai\b|\bchatgpt\b/],
  ['Disney+', /\bdisney\b/],
  ['Prime Video', /prime\s*video/],
  ['YouTube Premium', /youtube\s*premium/],
  ['HBO Max', /\bhbo\b/],
  ['Figma', /\bfigma\b/],
  ['Canva', /\bcanva\b/],
  ['Google One', /google\s*one/],
  ['iCloud', /\bicloud\b/],
  ['Dropbox', /\bdropbox\b/],
  ['Microsoft 365', /microsoft\s*365|office\s*365/],
  ['GitHub', /\bgithub\b/],
  ['Notion', /\bnotion\b/]
];
const internalMovementPattern = /entre\s+(?:minhas\s+)?contas|mesma\s+titularidade|resgate\s+de\s+investimento|aplicacao\s+em\s+investimento/;
const refundPattern = /estorno|reembolso|devolucao|refund|chargeback/;

export function classifyBankTransaction(transaction) {
  const description = normalize(transaction.description);
  const original = normalize(transaction.category);
  const combined = `${description} ${original}`;
  if (transaction.category_override && BANK_CATEGORIES.includes(transaction.category_override)) return transaction.category_override;
  if (/\b(?:iof|juros|tarifa)\b/.test(description)) return 'Tributos e taxas';
  // A identificação de comerciantes tem prioridade sobre descrições genéricas do Pix.
  const matched = categoryRules.find(([, pattern]) => pattern.test(combined));
  if (matched) return matched[0];
  if (transferPattern.test(combined) || /^(pix|ted|doc)\b/.test(description) || /transfer|investment|investimento|credit card payment/.test(original)) return 'Transferências';
  return 'Outras';
}

export function transactionKind(transaction) {
  if (transaction.currency !== 'BRL' || !['BANK', 'CREDIT'].includes(transaction.account_type) ||
      /pending|scheduled|processing|cancel|rejected/i.test(transaction.status || '')) return 'ignored';
  const description = normalize(transaction.description);
  const sourceCategory = normalize(transaction.category);
  if (/(pagamento|pagto|pgt|payment|quitacao).{0,15}(fatura|cartao|credit card)|(fatura|cartao).{0,15}(pagamento|pagto|payment)/.test(description) ||
      /card.payment|bill.payment/.test(normalize(transaction.type)) ||
      /credit card payment/.test(sourceCategory)) return 'transfer';
  if (internalMovementPattern.test(description) || /same person transfer|mesma titularidade|between own accounts/.test(sourceCategory)) return 'transfer';
  if (transaction.account_type === 'BANK') {
    if (transaction.amount_cents > 0 && refundPattern.test(description)) return 'refund';
    return transaction.amount_cents < 0 ? 'expense' : transaction.amount_cents > 0 ? 'income' : 'ignored';
  }
  return transaction.amount_cents > 0 ? 'expense' : transaction.amount_cents < 0 ? 'refund' : 'ignored';
}

// Só confirma transferências entre bancos próprios quando existem as duas pontas importadas.
export function matchedInternalTransfers(transactions) {
  const eligible = transactions.filter(t => t.account_type === 'BANK' &&
    transactionKind(t) !== 'ignored' && transactionKind(t) !== 'transfer' &&
    classifyBankTransaction(t) === 'Transferências');
  const byAmount = new Map();
  for (const t of eligible) {
    const amount = Math.abs(t.amount_cents);
    if (!byAmount.has(amount)) byAmount.set(amount, []);
    byAmount.get(amount).push(t);
  }
  const matched = new Set();
  for (const group of byAmount.values()) {
    for (const t of group) {
      if (matched.has(t.id)) continue;
      const other = group.find(candidate => !matched.has(candidate.id) && candidate.id !== t.id &&
        candidate.account_id !== t.account_id && candidate.amount_cents === -t.amount_cents &&
        Math.abs(Date.parse(candidate.occurred_on) - Date.parse(t.occurred_on)) <= 2 * 86400000);
      if (other) { matched.add(t.id); matched.add(other.id); }
    }
  }
  return matched;
}

function merchantName(description) {
  return normalize(description)
    .replace(/\b(?:pix|compra|debito|credito|cartao|pagamento|pagto|automatico|recorrente|online|visa|mastercard|elo|estabelecimento)\b/g, ' ')
    .replace(/\b(?:\d{2}\/\d{2}(?:\/\d{2,4})?|\d{4,}|[0-9a-f]{8,})\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function recurringMerchant(transaction) {
  const description = normalize(transaction.description);
  // Tributos, estornos e outras cobranças acessórias não são assinaturas separadas.
  if (/\b(?:iof|juros|tarifa|taxa|estorno|reembolso)\b/.test(description)) return null;
  const known = subscriptionMerchants.find(([, pattern]) => pattern.test(description));
  if (known) return { key: `subscription:${known[0]}`, merchant: known[0], known: true };
  const merchant = merchantName(transaction.description);
  if (merchant.length < 4) return null;
  return { key: `account:${transaction.account_id}:${merchant}`, merchant: transaction.description, known: false };
}

function nextMonth(date, offset = 1) {
  const [year, month, day] = date.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const lastDay = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10);
}

export function bankInsights(transactions, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Mês inválido.');
  let incomeCents = 0;
  let expenseCents = 0;
  const spending = new Map();
  const recurringCandidates = new Map();
  let importedThisMonth = 0;
  const internalTransfers = matchedInternalTransfers(transactions);

  for (const transaction of transactions) {
    const kind = transactionKind(transaction);
    if (kind === 'ignored' || kind === 'transfer' || internalTransfers.has(transaction.id)) continue;
    const category = classifyBankTransaction(transaction);
    const amount = Math.abs(transaction.amount_cents);
    if (transaction.occurred_on?.slice(0, 7) === month) {
      importedThisMonth++;
      if (kind === 'income') incomeCents += amount;
      if (kind === 'expense') {
        expenseCents += amount;
        spending.set(category, (spending.get(category) || 0) + amount);
      }
      if (kind === 'refund') {
        expenseCents -= amount;
        spending.set(category, (spending.get(category) || 0) - amount);
      }
    }
    if (kind !== 'expense' || category === 'Transferências' || transaction.occurred_on > `${month}-31`) continue;
    const identity = recurringMerchant(transaction);
    if (!identity) continue;
    if (!recurringCandidates.has(identity.key)) recurringCandidates.set(identity.key, { identity, payments: [] });
    recurringCandidates.get(identity.key).payments.push({ ...transaction, category, amount });
  }

  const recurring = [];
  for (const { identity, payments: entries } of recurringCandidates.values()) {
    const payments = [...entries].sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
    const months = new Set(payments.map(row => row.occurred_on.slice(0, 7)));
    if (months.size !== payments.length || months.size < 2) continue;
    const latest = payments.at(-1);
    if (!identity.known && payments.length < 3) continue;
    const recent = payments.slice(-Math.min(payments.length, 4));
    const intervals = recent.slice(1).map((payment, index) => {
      const previous = recent[index];
      const days = (Date.parse(`${payment.occurred_on}T12:00:00Z`) - Date.parse(`${previous.occurred_on}T12:00:00Z`)) / 86400000;
      const difference = Math.abs(payment.amount - previous.amount);
      return { days, similarAmount: difference <= Math.max(1500, Math.round(previous.amount * .3)) };
    });
    // Serviços reconhecidos podem falhar um mês, mudar o texto ou trocar o cartão.
    // Para outros comerciantes, exigimos três parcelas mensais com valores semelhantes.
    if (identity.known ? intervals.at(-1).days < 17 || intervals.at(-1).days > 95 :
      !intervals.every(({ days, similarAmount }) => days >= 25 && days <= 37 && similarAmount)) continue;
    let offset = 1;
    let nextDue = nextMonth(latest.occurred_on, offset);
    // Cobranças antigas demais não aparecem como compromissos atuais.
    if ((Date.parse(`${month}-01T12:00:00Z`) - Date.parse(`${latest.occurred_on}T12:00:00Z`)) > 80 * 86400000) continue;
    while (nextDue.slice(0, 7) < month) nextDue = nextMonth(latest.occurred_on, ++offset);
    const paidThisMonth = latest.occurred_on.slice(0, 7) === month;
    const estimatedCents = intervals.every(({ similarAmount }) => similarAmount)
      ? Math.round(recent.reduce((sum, entry) => sum + entry.amount, 0) / recent.length)
      : latest.amount;
    recurring.push({
      merchant: identity.merchant, category: latest.category, estimatedCents,
      nextDue, paidThisMonth, occurrences: payments.length,
      accountName: latest.account_name, accountId: latest.account_id,
      confidence: payments.length >= 3 ? 'moderate' : 'initial'
    });
  }
  recurring.sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.merchant.localeCompare(b.merchant));
  const dueCents = recurring.filter(entry => !entry.paidThisMonth && entry.nextDue.slice(0, 7) === month)
    .reduce((sum, entry) => sum + entry.estimatedCents, 0);
  return {
    month, incomeCents, expenseCents, netCents: incomeCents - expenseCents,
    estimatedDueCents: dueCents, importedThisMonth,
    excludedTransfers: internalTransfers.size,
    categories: [...spending].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1])
      .map(([name, amountCents]) => ({ name, amountCents })),
    recurring
  };
}

// ---------------------------------------------------------------------------
// Visão financeira unificada (lançamentos manuais + bancos importados).
// Funções puras: recebem linhas já lidas do SQLite e não acessam a rede.

export const INCOME_CATEGORIES = ['Salário', 'Freelance', 'Reembolsos', 'Investimentos', 'Outras entradas'];

// Chaves de ícone e tons estáveis para a interface. As cores seguem a paleta de sistema da Apple.
export const CATEGORY_META = Object.freeze({
  'Alimentação': { key: 'food', kind: 'expense', tone: 'orange', color: '#FF9500' },
  'Entretenimento': { key: 'entertainment', kind: 'expense', tone: 'purple', color: '#AF52DE' },
  'Assinaturas e serviços': { key: 'subscriptions', kind: 'expense', tone: 'indigo', color: '#5856D6' },
  'Moradia': { key: 'home', kind: 'expense', tone: 'blue', color: '#007AFF' },
  'Transporte': { key: 'transport', kind: 'expense', tone: 'teal', color: '#30B0C7' },
  'Saúde': { key: 'health', kind: 'expense', tone: 'red', color: '#FF3B30' },
  'Educação': { key: 'education', kind: 'expense', tone: 'yellow', color: '#FFCC00' },
  'Compras': { key: 'shopping', kind: 'expense', tone: 'pink', color: '#FF2D55' },
  'Tributos e taxas': { key: 'taxes', kind: 'expense', tone: 'brown', color: '#A2845E' },
  'Transferências': { key: 'transfer', kind: 'expense', tone: 'gray', color: '#8E8E93' },
  'Outras': { key: 'other', kind: 'expense', tone: 'gray', color: '#8E8E93' },
  'Salário': { key: 'income-salary', kind: 'income', tone: 'green', color: '#34C759' },
  'Freelance': { key: 'income-freelance', kind: 'income', tone: 'mint', color: '#00C7BE' },
  'Reembolsos': { key: 'income-refund', kind: 'income', tone: 'cyan', color: '#32ADE6' },
  'Investimentos': { key: 'income-investment', kind: 'income', tone: 'indigo', color: '#5856D6' },
  'Outras entradas': { key: 'income-other', kind: 'income', tone: 'green', color: '#34C759' }
});

export const EXPENSE_CATEGORIES = [...BANK_CATEGORIES.filter(name => name !== 'Outras'), 'Transferências', 'Outras'];

export function categoryInfo(name) {
  const known = Boolean(CATEGORY_META[name]);
  const meta = known ? CATEGORY_META[name] : CATEGORY_META['Outras'];
  return { name: known ? name : 'Outras', icon: meta.key, tone: meta.tone, color: meta.color, kind: meta.kind };
}

export function categoryCatalog() {
  return {
    expense: EXPENSE_CATEGORIES.map(categoryInfo),
    income: INCOME_CATEGORIES.map(categoryInfo)
  };
}

// Aceita o nome em português ou a chave do ícone ('food', 'income-salary').
export function resolveCategoryName(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (CATEGORY_META[text]) return text;
  const byKey = Object.entries(CATEGORY_META).find(([, meta]) => meta.key === text);
  if (byKey) return byKey[0];
  const folded = normalize(text);
  return Object.keys(CATEGORY_META).find(name => normalize(name) === folded) || null;
}

const manualExpenseSynonyms = [
  ['Alimentação', /mercado|feira|lanche|almoco|jantar|cafe|refeicao|comida|aliment|padaria|ifood|restaurante|acougue|hortifruti/],
  ['Moradia', /aluguel|condominio|\bluz\b|energia|\bagua\b|\bgas\b|internet|\bcasa\b|moradia|iptu|reforma/],
  ['Transporte', /\buber\b|\b99\b|onibus|metro|gasolina|combustivel|estacionamento|\bcarro\b|\bmoto\b|transporte|passagem|pedagio/],
  ['Saúde', /farmacia|remedio|medic|consulta|exame|dentista|academia|saude|terapia/],
  ['Educação', /curso|faculdade|escola|livro|educa|\baula\b/],
  ['Compras', /roupa|calcado|tenis|\bloja\b|compras?\b|presente|eletronico|shopping/],
  ['Entretenimento', /lazer|cinema|\bshow\b|\bjogos?\b|games|\bbar\b|festa|viagem|passeio|entretenimento/],
  ['Assinaturas e serviços', /assinatura|streaming|software|aplicativo|servicos?\b/],
  ['Tributos e taxas', /imposto|\btaxa|tarifa|juros|multa|\biof\b|\bdas\b|\binss\b/],
  ['Transferências', /transferencia|pix para|\bted\b|\bdoc\b/]
];

// Mapeia o texto livre de categorias antigas para a categoria padrão mais próxima.
export function standardExpenseCategory(category, description = '') {
  const direct = resolveCategoryName(category);
  if (direct && CATEGORY_META[direct].kind === 'expense') return direct;
  const own = manualExpenseSynonyms.find(([, pattern]) => pattern.test(normalize(category)));
  if (own) return own[0];
  const text = normalize(`${category || ''} ${description || ''}`);
  const bank = categoryRules.find(([, pattern]) => pattern.test(text));
  if (bank) return bank[0];
  const synonym = manualExpenseSynonyms.find(([, pattern]) => pattern.test(text));
  return synonym ? synonym[0] : 'Outras';
}

export function standardIncomeCategory(category, description = '') {
  const direct = resolveCategoryName(category);
  if (direct && CATEGORY_META[direct].kind === 'income') return direct;
  const text = normalize(`${category || ''} ${description || ''}`);
  if (/salari|salary|holerite|folha de pagamento|pro.?labore|payroll/.test(text)) return 'Salário';
  if (/freela|freelance|projeto|cliente|\bjob\b|honorario|comissao|trabalho/.test(text)) return 'Freelance';
  if (refundPattern.test(text) || /cashback/.test(text)) return 'Reembolsos';
  if (/rendimento|dividendo|investimento|resgate|juros recebidos|\bcdb\b|tesouro|poupanca/.test(text)) return 'Investimentos';
  return 'Outras entradas';
}

export function monthOffset(month, offset) {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
}
const percentChange = (current, previous) =>
  previous ? Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10 : null;
const share = (value, total) => (total > 0 ? Math.round((value / total) * 1000) / 10 : 0);
const withoutKind = ({ kind, ...rest }) => rest;

// Normaliza cada fonte para movimentos com valor positivo e um tipo (entrada, saída ou estorno).
function unifiedMovements(manual, bank) {
  const movements = [];
  for (const row of manual) {
    if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.occurred_on || '')) continue;
    const income = row.type === 'income';
    movements.push({
      source: 'manual', date: row.occurred_on, amount: Math.abs(Number(row.amount_cents) || 0),
      kind: income ? 'income' : 'expense', description: row.description || '',
      category: income ? standardIncomeCategory(row.category, row.description) : standardExpenseCategory(row.category, row.description),
      merchant: row.description || '',
      id: row.id ?? null, categoryOriginal: row.category || '', type: row.type, imported: Boolean(row.import_batch)
    });
  }
  const internal = matchedInternalTransfers(bank);
  for (const row of bank) {
    const kind = transactionKind(row);
    if (kind === 'ignored' || kind === 'transfer' || internal.has(row.id)) continue;
    const description = normalize(row.description);
    movements.push({
      source: 'bank', date: row.occurred_on, amount: Math.abs(row.amount_cents), kind, description: row.description || '',
      category: kind === 'income' ? standardIncomeCategory('', row.description) : classifyBankTransaction(row),
      merchant: subscriptionMerchants.find(([, pattern]) => pattern.test(description))?.[0] || row.description || '',
      id: row.id ?? null, accountName: row.account_name || '', institution: row.institution || '',
      currency: row.currency || 'BRL', overridden: Boolean(row.category_override)
    });
  }
  return movements;
}

function monthTotals(movements, month) {
  const totals = { incomeCents: 0, expenseCents: 0, count: 0,
    bySource: { manual: { incomeCents: 0, expenseCents: 0, count: 0 }, bank: { incomeCents: 0, expenseCents: 0, count: 0 } } };
  for (const movement of movements) {
    if (movement.date.slice(0, 7) !== month) continue;
    const bucket = totals.bySource[movement.source];
    if (movement.kind === 'income') { totals.incomeCents += movement.amount; bucket.incomeCents += movement.amount; }
    else {
      const signed = movement.kind === 'refund' ? -movement.amount : movement.amount;
      totals.expenseCents += signed; bucket.expenseCents += signed;
    }
    totals.count++; bucket.count++;
  }
  totals.netCents = totals.incomeCents - totals.expenseCents;
  return totals;
}

function averageOf(entries) {
  const withData = entries.filter(entry => entry.count > 0);
  if (!withData.length) return null;
  const mean = key => Math.round(withData.reduce((total, entry) => total + entry[key], 0) / withData.length);
  return { months: withData.length, incomeCents: mean('incomeCents'), expenseCents: mean('expenseCents'), netCents: mean('netCents') };
}

function destinationKey(movement) {
  if (subscriptionMerchants.some(([name]) => name === movement.merchant)) return `known:${movement.merchant}`;
  return `${movement.source}:${merchantName(movement.merchant) || normalize(movement.merchant)}`;
}

export function financeOverview({ month, manual = [], bank = [], bills = null, budgets = [], bankStatus = null, now = new Date() }) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw Error('Mês inválido.');
  const movements = unifiedMovements(manual, bank);
  const current = monthTotals(movements, month);
  const previousMonth = monthOffset(month, -1);
  const previous = monthTotals(movements, previousMonth);
  const prior = [1, 2, 3, 4, 5, 6].map(offset => monthTotals(movements, monthOffset(month, -offset)));
  const inMonth = movements.filter(movement => movement.date.slice(0, 7) === month);

  const spending = new Map();
  for (const movement of inMonth) {
    if (movement.kind === 'income') continue;
    const entry = spending.get(movement.category) || { amountCents: 0, count: 0, manualCents: 0, bankCents: 0 };
    const signed = movement.kind === 'refund' ? -movement.amount : movement.amount;
    entry.amountCents += signed;
    entry[`${movement.source}Cents`] += signed;
    if (movement.kind === 'expense') entry.count++;
    spending.set(movement.category, entry);
  }
  const budgetMap = new Map(budgets.map(budget => [budget.category, budget.limit_cents]));
  const positive = [...spending].filter(([, entry]) => entry.amountCents > 0);
  const spendingTotal = positive.reduce((total, [, entry]) => total + entry.amountCents, 0);
  const categories = positive.sort((a, b) => b[1].amountCents - a[1].amountCents)
    .map(([name, entry]) => ({ ...withoutKind(categoryInfo(name)), amountCents: entry.amountCents, percent: share(entry.amountCents, spendingTotal),
      count: entry.count, manualCents: entry.manualCents, bankCents: entry.bankCents, budgetCents: budgetMap.get(name) ?? null }));

  const incomeGroups = new Map();
  for (const movement of inMonth) {
    if (movement.kind !== 'income') continue;
    const entry = incomeGroups.get(movement.category) || { amountCents: 0, count: 0, manualCents: 0, bankCents: 0 };
    entry.amountCents += movement.amount; entry.count++; entry[`${movement.source}Cents`] += movement.amount;
    incomeGroups.set(movement.category, entry);
  }
  const incomeSources = [...incomeGroups].sort((a, b) => b[1].amountCents - a[1].amountCents)
    .map(([name, entry]) => ({ ...withoutKind(categoryInfo(name)), ...entry, percent: share(entry.amountCents, current.incomeCents) }));

  const destinations = new Map();
  for (const movement of inMonth) {
    if (movement.kind === 'income') continue;
    const key = destinationKey(movement);
    const entry = destinations.get(key) || { name: (movement.merchant || 'Sem descrição').slice(0, 120), categoryName: movement.category,
      amountCents: 0, count: 0, source: movement.source, lastDate: movement.date };
    entry.amountCents += movement.kind === 'refund' ? -movement.amount : movement.amount;
    if (movement.kind === 'expense') entry.count++;
    if (movement.date > entry.lastDate) entry.lastDate = movement.date;
    destinations.set(key, entry);
  }
  const topDestinations = [...destinations.values()].filter(entry => entry.amountCents > 0)
    .sort((a, b) => b.amountCents - a.amountCents).slice(0, 8)
    .map(({ categoryName, ...entry }) => {
      const info = categoryInfo(categoryName);
      return { ...entry, category: info.name, icon: info.icon, tone: info.tone, color: info.color,
        percent: share(entry.amountCents, spendingTotal) };
    });

  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let running = 0;
  const daily = Array.from({ length: lastDay }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`;
    let income = 0;
    let expense = 0;
    for (const movement of inMonth) {
      if (movement.date !== date) continue;
      if (movement.kind === 'income') income += movement.amount;
      else expense += movement.kind === 'refund' ? -movement.amount : movement.amount;
    }
    running += income - expense;
    return { date, incomeCents: income, expenseCents: expense, balanceCents: running, future: date > todayKey };
  });

  const history = [5, 4, 3, 2, 1, 0].map(offset => {
    const key = monthOffset(month, -offset);
    const totals = offset === 0 ? current : offset === 1 ? previous : prior[offset - 1];
    return { month: key, incomeCents: totals.incomeCents, expenseCents: totals.expenseCents, netCents: totals.netCents, hasData: totals.count > 0 };
  });

  const budgetList = budgets.map(budget => {
    const spent = Math.max(0, spending.get(budget.category)?.amountCents || 0);
    const percent = budget.limit_cents > 0 ? Math.round((spent / budget.limit_cents) * 1000) / 10 : 0;
    return { ...withoutKind(categoryInfo(budget.category)), limitCents: budget.limit_cents, spentCents: spent,
      remainingCents: budget.limit_cents - spent, percent, status: percent >= 100 ? 'over' : percent >= 80 ? 'warning' : 'ok' };
  }).sort((a, b) => b.percent - a.percent);

  // Lançamento manual com mesmo valor e data próxima de uma despesa bancária pode estar duplicado.
  const bankExpenses = inMonth.filter(entry => entry.source === 'bank' && entry.kind === 'expense');
  const possibleDuplicates = inMonth.filter(entry => entry.source === 'manual' && entry.kind === 'expense' &&
    bankExpenses.some(other => other.amount === entry.amount &&
      Math.abs(Date.parse(`${other.date}T12:00:00Z`) - Date.parse(`${entry.date}T12:00:00Z`)) <= 86400000)).length;

  // Lançamentos do mês já unificados (manual + banco), sem limite artificial.
  const transactions = [...inMonth].sort((a, b) => b.date.localeCompare(a.date) ||
    (a.source === b.source ? String(b.id).localeCompare(String(a.id), 'en', { numeric: true }) : a.source.localeCompare(b.source)))
    .map(movement => {
      const info = categoryInfo(movement.category);
      return { id: movement.id, source: movement.source, date: movement.date, description: movement.description,
        amountCents: movement.amount, kind: movement.kind, category: info.name, icon: info.icon, tone: info.tone, color: info.color,
        ...(movement.source === 'manual'
          ? { type: movement.type, categoryOriginal: movement.categoryOriginal, imported: movement.imported }
          : { accountName: movement.accountName, institution: movement.institution, currency: movement.currency, overridden: movement.overridden }) };
    });
  const insights = bankInsights(bank, month);
  const monthlyRecurringCents = insights.recurring.reduce((total, entry) => total + (entry.estimatedCents || 0), 0);
  const billsData = bills || { month, bills: [], owedCents: 0, paidCents: 0 };
  return {
    month,
    previousMonth,
    nextMonth: monthOffset(month, 1),
    totals: {
      incomeCents: current.incomeCents, expenseCents: current.expenseCents, netCents: current.netCents, movements: current.count,
      savingsRate: current.incomeCents > 0 ? Math.round((current.netCents / current.incomeCents) * 1000) / 10 : null,
      bySource: current.bySource
    },
    comparison: {
      month: previousMonth, hasData: previous.count > 0,
      incomeCents: previous.incomeCents, expenseCents: previous.expenseCents, netCents: previous.netCents,
      incomeChangeCents: current.incomeCents - previous.incomeCents,
      expenseChangeCents: current.expenseCents - previous.expenseCents,
      netChangeCents: current.netCents - previous.netCents,
      incomeChangePercent: percentChange(current.incomeCents, previous.incomeCents),
      expenseChangePercent: percentChange(current.expenseCents, previous.expenseCents),
      netChangePercent: percentChange(current.netCents, previous.netCents)
    },
    averages: { last3: averageOf(prior.slice(0, 3)), last6: averageOf(prior) },
    categories,
    incomeSources,
    topDestinations,
    daily,
    history,
    budgets: budgetList,
    bills: billsData,
    recurring: { items: insights.recurring, estimatedDueCents: insights.estimatedDueCents, monthlyCents: monthlyRecurringCents },
    transactions,
    upcoming: {
      billsOwedCents: billsData.owedCents,
      recurringDueCents: insights.estimatedDueCents,
      totalCents: billsData.owedCents + insights.estimatedDueCents
    },
    sources: {
      manual: { ...current.bySource.manual },
      bank: { ...current.bySource.bank, excludedTransfers: insights.excludedTransfers, ...(bankStatus || {}) },
      possibleDuplicates
    },
    catalog: categoryCatalog()
  };
}
