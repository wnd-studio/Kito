// Conta do Kito e sincronização com o app do celular.
// O PC é a fonte: a conta é criada no Kito para Windows e o celular entra com e-mail e senha.
// O celular troca com o PC o mesmo formato de dados do backup do Kito Mobile (version 1).
import http from 'node:http';
import os from 'node:os';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { dbPath } from './core.mjs';
import './hub.mjs';
import { standardExpenseCategory, standardIncomeCategory, categoryInfo, resolveCategoryName } from './bank-insights.mjs';

let handle = null;
function D() {
  if (handle) return handle;
  handle = new DatabaseSync(dbPath);
  handle.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS sync_account (id INTEGER PRIMARY KEY CHECK(id=1), email TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sync_tokens (token_hash TEXT PRIMARY KEY, device TEXT NOT NULL, created_at TEXT NOT NULL, last_seen TEXT NOT NULL);`);
  return handle;
}

export class SyncError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const ISO = () => new Date().toISOString();
const sha = value => createHash('sha256').update(value).digest('hex');
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isObj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const txt = (value, max) => String(value ?? '').trim().slice(0, max);

// ---------- conta ----------
const passwordHash = (password, salt) => scryptSync(String(password), salt, 64).toString('hex');

export function syncAccount() {
  const row = D().prepare('SELECT email, created_at FROM sync_account WHERE id=1').get();
  if (!row) return null;
  return { email: row.email, createdAt: row.created_at, devices: D().prepare('SELECT COUNT(*) AS n FROM sync_tokens').get().n };
}

export function createSyncAccount({ email, password }) {
  const mail = txt(email, 254).toLowerCase();
  if (!EMAIL.test(mail)) throw new SyncError('Informe um e-mail válido.');
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new SyncError('A senha precisa ter de 8 a 200 caracteres.');
  const salt = randomBytes(16).toString('hex');
  D().exec('BEGIN IMMEDIATE');
  try {
    D().prepare('DELETE FROM sync_account').run();
    D().prepare('DELETE FROM sync_tokens').run();
    D().prepare('INSERT INTO sync_account(id,email,salt,hash,created_at) VALUES(1,?,?,?,?)').run(mail, salt, passwordHash(password, salt), ISO());
    D().exec('COMMIT');
  } catch (error) { D().exec('ROLLBACK'); throw error; }
  return syncAccount();
}

export function removeSyncAccount() {
  D().prepare('DELETE FROM sync_account').run();
  D().prepare('DELETE FROM sync_tokens').run();
}

const failures = new Map();
function throttle(key) {
  const now = Date.now();
  const entry = (failures.get(key) || []).filter(time => now - time < 60000);
  failures.set(key, entry);
  if (entry.length >= 8) throw new SyncError('Muitas tentativas. Aguarde um minuto.', 429);
  return () => { entry.push(Date.now()); };
}

export function syncLogin({ email, password, device }, ip = 'local') {
  const account = D().prepare('SELECT * FROM sync_account WHERE id=1').get();
  if (!account) throw new SyncError('Esta conta ainda não foi criada no Kito para Windows.', 404);
  const fail = throttle(ip);
  const expected = Buffer.from(account.hash, 'hex');
  const given = Buffer.from(passwordHash(String(password ?? '').slice(0, 200), account.salt), 'hex');
  const ok = txt(email, 254).toLowerCase() === account.email && timingSafeEqual(expected, given);
  if (!ok) { fail(); throw new SyncError('E-mail ou senha incorretos.', 401); }
  const token = randomBytes(32).toString('base64url');
  D().prepare('INSERT INTO sync_tokens(token_hash,device,created_at,last_seen) VALUES(?,?,?,?)').run(sha(token), txt(device, 60) || 'Celular', ISO(), ISO());
  return { token, email: account.email };
}

export function syncTokenValid(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return false;
  const row = D().prepare('SELECT token_hash FROM sync_tokens WHERE token_hash=?').get(sha(token));
  if (!row) return false;
  D().prepare('UPDATE sync_tokens SET last_seen=? WHERE token_hash=?').run(ISO(), row.token_hash);
  return true;
}
export function syncLogout(token) { D().prepare('DELETE FROM sync_tokens WHERE token_hash=?').run(sha(token)); }

// ---------- dados ----------
const pref = (key, fallback) => {
  const row = D().prepare('SELECT value FROM hub_preferences WHERE key=?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
};
const setPref = (key, value) => D().prepare('INSERT INTO hub_preferences(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
const standardCategory = row => {
  const name = row.type === 'income' ? standardIncomeCategory(row.category, row.description) : standardExpenseCategory(row.category, row.description);
  return categoryInfo(name).name;
};

export function snapshot() {
  const tasks = D().prepare('SELECT * FROM hub_tasks ORDER BY id').all()
    .map(r => ({ id: r.id, title: r.title, due_on: r.due_date || '', done: !!r.done, created_at: r.created_at }));
  const routines = D().prepare('SELECT * FROM hub_routines ORDER BY id').all()
    .map(r => ({ id: r.id, title: r.title, time: r.time, created_at: r.created_at }));
  const routineDays = {};
  for (const r of D().prepare('SELECT routine_id, day FROM hub_routine_days').all()) routineDays[`${r.day}:${r.routine_id}`] = true;
  const transactions = D().prepare('SELECT * FROM (SELECT * FROM hub_transactions ORDER BY occurred_on DESC, id DESC LIMIT 5000) ORDER BY id').all()
    .map(r => ({ id: r.id, title: r.description, type: r.type, category: standardCategory(r), amount_cents: r.amount_cents, occurred_on: r.occurred_on, created_at: r.created_at }));
  const bills = D().prepare('SELECT * FROM finance_bills ORDER BY id').all()
    .map(r => ({ id: r.id, title: r.description, amount_cents: r.amount_cents, due_on: r.due_on, repeat: !!r.repeat_monthly, created_at: r.created_at }));
  const billPayments = {};
  for (const r of D().prepare('SELECT bill_id, month FROM finance_bill_payments').all()) billPayments[`${r.month}:${r.bill_id}`] = true;
  const items = D().prepare("SELECT * FROM hub_space_items WHERE kind IN ('check','link') ORDER BY id").all();
  const spaces = D().prepare('SELECT * FROM hub_spaces ORDER BY id').all().map(r => ({
    id: r.id, title: r.title, note: r.description, created_at: r.created_at,
    items: items.filter(i => i.space_id === r.id && i.kind === 'check').map(i => ({ text: i.title, done: !!i.done })),
    links: items.filter(i => i.space_id === r.id && i.kind === 'link').map(i => ({ title: i.title, url: i.url }))
  }));
  const shortcuts = D().prepare('SELECT * FROM hub_shortcuts ORDER BY id').all()
    .map(r => ({ id: r.id, title: r.label, url: r.url, created_at: r.created_at }));
  const jobs = pref('mobile_jobs', []);
  const settings = pref('mobile_settings', { appearance: 'auto', accent: 'kito' });
  const all = [tasks, routines, transactions, bills, spaces, shortcuts, jobs];
  const nextId = 1 + Math.max(0, ...all.flat().map(entry => Number(entry.id) || 0));
  return { version: 1, nextId, tasks, routines, transactions, bills, jobs, spaces, shortcuts, routineDays, billPayments, settings };
}
export const snapshotHash = data => sha(JSON.stringify(data));

// Valida o que veio do celular antes de tocar no banco.
function clean(input) {
  if (!isObj(input) || input.version !== 1) throw new SyncError('Dados incompatíveis.');
  const list = (key, max = 10000) => {
    const value = input[key] ?? [];
    if (!Array.isArray(value) || value.length > max) throw new SyncError(`Dados inválidos em ${key}.`);
    const seen = new Set();
    return value.map(entry => {
      if (!isObj(entry) || !Number.isSafeInteger(entry.id) || entry.id < 1 || seen.has(entry.id)) throw new SyncError('Identificador inválido.');
      seen.add(entry.id);
      return entry;
    });
  };
  const need = (value, max, label) => { const s = txt(value, max); if (!s) throw new SyncError(`${label} obrigatório.`); return s; };
  const day = (value, label, required) => {
    if (!value && !required) return null;
    if (typeof value !== 'string' || !DATE.test(value)) throw new SyncError(`${label} inválida.`);
    return value;
  };
  const cents = value => {
    if (!Number.isSafeInteger(value) || value <= 0 || value > 100000000000) throw new SyncError('Valor inválido.');
    return value;
  };
  const url = value => {
    const u = new URL(String(value).trim());
    if (!['http:', 'https:'].includes(u.protocol)) throw new SyncError('Link inválido.');
    return u.href.slice(0, 2000);
  };
  const flags = (value, pattern) => Object.keys(isObj(value) ? value : {}).filter(key => value[key] === true && pattern.test(key));
  const out = {
    tasks: list('tasks').map(e => ({ id: e.id, title: need(e.title, 200, 'Título'), due: day(e.due_on, 'Data'), done: e.done === true })),
    routines: list('routines').map(e => ({ id: e.id, title: need(e.title, 200, 'Atividade'), time: typeof e.time === 'string' && TIME.test(e.time) ? e.time : '' })),
    transactions: list('transactions').map(e => {
      if (!['income', 'expense'].includes(e.type)) throw new SyncError('Tipo inválido.');
      return { id: e.id, title: need(e.title, 200, 'Título'), type: e.type, category: txt(e.category, 90), amount: cents(e.amount_cents), on: day(e.occurred_on, 'Data', true) };
    }),
    bills: list('bills').map(e => ({ id: e.id, title: need(e.title, 200, 'Título'), amount: cents(e.amount_cents), due: day(e.due_on, 'Vencimento', true), repeat: e.repeat === true })),
    spaces: list('spaces').map(e => {
      if (!Array.isArray(e.items ?? []) || (e.items ?? []).length > 200 || !Array.isArray(e.links ?? []) || (e.links ?? []).length > 50) throw new SyncError('Espaço inválido.');
      return { id: e.id, title: need(e.title, 100, 'Nome do espaço'), note: txt(e.note, 800),
        items: (e.items ?? []).map(i => ({ text: need(i?.text, 150, 'Item'), done: i?.done === true })),
        links: (e.links ?? []).map(l => ({ title: txt(l?.title, 100), url: url(l?.url) })) };
    }),
    shortcuts: list('shortcuts').map(e => ({ id: e.id, title: need(e.title, 200, 'Título'), url: url(e.url) })),
    jobs: list('jobs', 2000).map(e => ({ id: e.id, title: txt(e.title, 200), company: txt(e.company, 200), url: e.url ? url(e.url) : '',
      status: ['saved', 'applied', 'interview', 'accepted', 'rejected'].includes(e.status) ? e.status : 'saved',
      match_score: Number.isInteger(e.match_score) && e.match_score >= 0 && e.match_score <= 100 ? e.match_score : null,
      match_reason: txt(e.match_reason, 200), created_at: txt(e.created_at, 40) })),
    routineDays: flags(input.routineDays, /^\d{4}-\d{2}-\d{2}:\d{1,15}$/),
    billPayments: flags(input.billPayments, /^\d{4}-\d{2}:\d{1,15}$/),
    settings: isObj(input.settings) ? { appearance: ['auto', 'light', 'dark'].includes(input.settings.appearance) ? input.settings.appearance : 'auto',
      accent: ['kito', 'blue', 'purple', 'orange', 'graphite'].includes(input.settings.accent) ? input.settings.accent : 'kito' } : { appearance: 'auto', accent: 'kito' }
  };
  return out;
}

// Grava no banco do Kito. Registros do PC que o celular não conhece (notas, prioridade...) são preservados.
function apply(input) {
  const c = clean(input);
  const now = ISO();
  D().exec('BEGIN IMMEDIATE');
  try {
    const ids = table => new Set(D().prepare(`SELECT id FROM ${table}`).all().map(r => r.id));
    const prune = (table, keep, restrict) => {
      for (const id of ids(table)) if (!keep.has(id) && (!restrict || restrict.has(id))) D().prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
    };

    let have = ids('hub_tasks');
    for (const t of c.tasks) {
      if (have.has(t.id)) D().prepare('UPDATE hub_tasks SET title=?, due_date=?, completed_at=CASE WHEN ?=1 AND done=0 THEN ? WHEN ?=0 THEN NULL ELSE completed_at END, done=? WHERE id=?')
        .run(t.title, t.due, t.done ? 1 : 0, now, t.done ? 1 : 0, t.done ? 1 : 0, t.id);
      else D().prepare('INSERT INTO hub_tasks(id,title,due_date,done,completed_at,created_at) VALUES(?,?,?,?,?,?)').run(t.id, t.title, t.due, t.done ? 1 : 0, t.done ? now : null, now);
    }
    prune('hub_tasks', new Set(c.tasks.map(t => t.id)));

    have = ids('hub_routines');
    for (const r of c.routines) {
      if (have.has(r.id)) D().prepare('UPDATE hub_routines SET title=?, time=? WHERE id=?').run(r.title, r.time, r.id);
      else D().prepare('INSERT INTO hub_routines(id,title,time,created_at) VALUES(?,?,?,?)').run(r.id, r.title, r.time, now);
    }
    prune('hub_routines', new Set(c.routines.map(r => r.id)));
    const wantedDays = new Set(c.routineDays.map(key => { const [d, id] = [key.slice(0, 10), Number(key.slice(11))]; return `${d}:${id}`; }));
    const knownRoutines = ids('hub_routines');
    for (const row of D().prepare('SELECT routine_id, day FROM hub_routine_days').all()) {
      if (!wantedDays.has(`${row.day}:${row.routine_id}`)) D().prepare('DELETE FROM hub_routine_days WHERE routine_id=? AND day=?').run(row.routine_id, row.day);
    }
    for (const key of wantedDays) {
      const id = Number(key.slice(11));
      if (knownRoutines.has(id)) D().prepare('INSERT OR IGNORE INTO hub_routine_days(routine_id,day,completed_at) VALUES(?,?,?)').run(id, key.slice(0, 10), now);
    }

    have = ids('hub_transactions');
    const visible = new Set(D().prepare('SELECT id FROM hub_transactions ORDER BY occurred_on DESC, id DESC LIMIT 5000').all().map(r => r.id));
    for (const t of c.transactions) {
      const resolved = resolveCategoryName(t.category) || t.category || 'Geral';
      if (have.has(t.id)) {
        const old = D().prepare('SELECT * FROM hub_transactions WHERE id=?').get(t.id);
        const category = standardCategory(old) === resolved ? old.category : resolved;
        D().prepare('UPDATE hub_transactions SET description=?, type=?, amount_cents=?, category=?, occurred_on=? WHERE id=?').run(t.title, t.type, t.amount, category, t.on, t.id);
      } else D().prepare('INSERT INTO hub_transactions(id,description,type,amount_cents,category,occurred_on,created_at) VALUES(?,?,?,?,?,?,?)').run(t.id, t.title, t.type, t.amount, resolved, t.on, now);
    }
    prune('hub_transactions', new Set(c.transactions.map(t => t.id)), visible);

    have = ids('finance_bills');
    for (const b of c.bills) {
      if (have.has(b.id)) D().prepare('UPDATE finance_bills SET description=?, amount_cents=?, due_on=?, repeat_monthly=? WHERE id=?').run(b.title, b.amount, b.due, b.repeat ? 1 : 0, b.id);
      else D().prepare('INSERT INTO finance_bills(id,description,amount_cents,due_on,repeat_monthly,created_at) VALUES(?,?,?,?,?,?)').run(b.id, b.title, b.amount, b.due, b.repeat ? 1 : 0, now);
    }
    prune('finance_bills', new Set(c.bills.map(b => b.id)));
    const wantedPaid = new Set(c.billPayments);
    const knownBills = ids('finance_bills');
    for (const row of D().prepare('SELECT bill_id, month FROM finance_bill_payments').all()) {
      if (!wantedPaid.has(`${row.month}:${row.bill_id}`)) D().prepare('DELETE FROM finance_bill_payments WHERE bill_id=? AND month=?').run(row.bill_id, row.month);
    }
    for (const key of wantedPaid) {
      const id = Number(key.slice(8));
      if (knownBills.has(id)) D().prepare('INSERT OR IGNORE INTO finance_bill_payments(bill_id,month,paid_at) VALUES(?,?,?)').run(id, key.slice(0, 7), now);
    }

    have = ids('hub_spaces');
    for (const s of c.spaces) {
      if (have.has(s.id)) D().prepare('UPDATE hub_spaces SET title=?, description=? WHERE id=?').run(s.title, s.note, s.id);
      else D().prepare('INSERT INTO hub_spaces(id,title,description,created_at) VALUES(?,?,?,?)').run(s.id, s.title, s.note, now);
      D().prepare("DELETE FROM hub_space_items WHERE space_id=? AND kind IN ('check','link')").run(s.id);
      for (const i of s.items) D().prepare("INSERT INTO hub_space_items(space_id,kind,title,done,created_at) VALUES(?,'check',?,?,?)").run(s.id, i.text, i.done ? 1 : 0, now);
      for (const l of s.links) D().prepare("INSERT INTO hub_space_items(space_id,kind,title,url,created_at) VALUES(?,'link',?,?,?)").run(s.id, l.title || l.url, l.url, now);
    }
    prune('hub_spaces', new Set(c.spaces.map(s => s.id)));

    have = ids('hub_shortcuts');
    const urls = new Map(D().prepare('SELECT id, url FROM hub_shortcuts').all().map(r => [r.url, r.id]));
    for (const s of c.shortcuts) {
      if (have.has(s.id)) {
        if (urls.get(s.url) && urls.get(s.url) !== s.id) continue;
        D().prepare('UPDATE hub_shortcuts SET label=?, url=? WHERE id=?').run(s.title, s.url, s.id);
      } else if (!urls.has(s.url)) D().prepare('INSERT INTO hub_shortcuts(id,label,url,created_at) VALUES(?,?,?,?)').run(s.id, s.title, s.url, now);
    }
    prune('hub_shortcuts', new Set(c.shortcuts.map(s => s.id)));

    setPref('mobile_jobs', c.jobs);
    setPref('mobile_settings', c.settings);
    D().exec('COMMIT');
  } catch (error) { D().exec('ROLLBACK'); throw error; }
}

// Os dois lados mudaram desde a última troca: nada é apagado, só o que é novo no celular entra no PC.
export function mergeInto(server, client) {
  const merged = structuredClone(server);
  let next = server.nextId;
  const remap = new Map();
  const key = {
    tasks: e => `${e.title}|${e.due_on}`, routines: e => `${e.title}|${e.time}`,
    transactions: e => `${e.title}|${e.type}|${e.amount_cents}|${e.occurred_on}`,
    bills: e => `${e.title}|${e.amount_cents}|${e.due_on}`, spaces: e => e.title,
    shortcuts: e => e.url, jobs: e => `${e.title}|${e.company}`
  };
  for (const table of Object.keys(key)) {
    const known = new Set(merged[table].map(key[table]));
    const serverIds = new Set(server[table].map(e => e.id));
    for (const entry of client[table] || []) {
      if (known.has(key[table](entry))) continue;
      const copy = { ...entry, id: serverIds.has(entry.id) ? next++ : entry.id };
      remap.set(`${table}:${entry.id}`, copy.id);
      merged[table].push(copy);
      known.add(key[table](entry));
      next = Math.max(next, copy.id + 1);
    }
  }
  for (const flag of Object.keys(client.routineDays || {})) {
    const id = remap.get(`routines:${flag.slice(11)}`) ?? Number(flag.slice(11));
    if (merged.routines.some(r => r.id === id)) merged.routineDays[`${flag.slice(0, 10)}:${id}`] = true;
  }
  for (const flag of Object.keys(client.billPayments || {})) {
    const id = remap.get(`bills:${flag.slice(8)}`) ?? Number(flag.slice(8));
    if (merged.bills.some(b => b.id === id)) merged.billPayments[`${flag.slice(0, 7)}:${id}`] = true;
  }
  merged.settings = client.settings || merged.settings;
  merged.nextId = next;
  return merged;
}

// base: impressão digital dos dados do PC na última troca com este celular (null na primeira).
export function syncExchange({ base = null, dirty = false, data = null } = {}) {
  const current = snapshot();
  const hash = snapshotHash(current);
  if (!dirty) {
    if (base && base === hash) return { unchanged: true, hash };
    return { hash, data: current };
  }
  if (!isObj(data)) throw new SyncError('Dados do celular ausentes.');
  clean(data);
  const pcChanged = !base || base !== hash;
  apply(pcChanged ? mergeInto(current, data) : data);
  const result = snapshot();
  return { hash: snapshotHash(result), data: result, merged: pcChanged };
}

// ---------- servidor na rede local ----------
export function lanAddresses() {
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) if (item.family === 'IPv4' && !item.internal) found.push(item.address);
  }
  return found;
}

let listener = null;
export const syncPort = () => Number(process.env.VAGAS_SYNC_PORT ?? 4518);

const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600', 'Access-Control-Allow-Private-Network': 'true'
};
function reply(res, code, body) {
  res.writeHead(code, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}
async function readBody(req, limit = 8_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new SyncError('Dados grandes demais.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new SyncError('Requisição inválida.'); }
}

export function handleSync(req, res) {
  return (async () => {
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
      const path = new URL(req.url, 'http://x').pathname;
      const account = syncAccount();
      if (req.method === 'GET' && path === '/ping') return reply(res, 200, { kito: true, account: Boolean(account) });
      if (!account) return reply(res, 404, { error: 'Conta não criada no Kito para Windows.' });
      if (req.method === 'POST' && path === '/login') {
        const body = await readBody(req, 10_000);
        return reply(res, 200, syncLogin(body, req.socket.remoteAddress || 'rede'));
      }
      const auth = String(req.headers.authorization || '');
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      if (!syncTokenValid(token)) return reply(res, 401, { error: 'Sessão expirada. Entre novamente.' });
      if (req.method === 'POST' && path === '/sync') return reply(res, 200, syncExchange(await readBody(req)));
      if (req.method === 'POST' && path === '/logout') { syncLogout(token); return reply(res, 200, { ok: true }); }
      return reply(res, 404, { error: 'Rota não encontrada.' });
    } catch (error) {
      if (error instanceof SyncError) return reply(res, error.status, { error: error.message });
      console.error('Kito: erro na sincronização', error);
      return reply(res, 500, { error: 'Erro interno na sincronização.' });
    }
  })();
}

export function startSyncServer() {
  if (listener || !syncAccount()) return Promise.resolve(listener ? listener.address().port : null);
  return new Promise(resolve => {
    const server = http.createServer(handleSync);
    server.once('error', error => { console.error('Kito: sincronização indisponível', error.message); resolve(null); });
    server.listen(syncPort(), '0.0.0.0', () => { listener = server; server.unref?.(); resolve(server.address().port); });
  });
}
export function stopSyncServer() {
  const server = listener;
  listener = null;
  if (server) server.close();
}
export const syncListening = () => Boolean(listener);
export function closeSync() { stopSyncServer(); handle?.close(); handle = null; }
