// Cópia dos dados do PC na conta (Supabase, tabela kito_backups; ver supabase/schema.sql).
// Uma cópia inteira por conta, com número de revisão: nunca sobrescreve em silêncio o que
// outro computador salvou. A chave do Pluggy vai junto (em data.secrets), protegida só pelo RLS:
// quem entra na conta consegue ler. Chaves do Groq e do Gmail e a senha da rede local não sobem.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { CLOUD_KEY, CLOUD_URL } from './cloud.mjs';
import { dbPath } from './core.mjs';
import './hub.mjs'; // garante o esquema antes de ler

// Ordem de gravação (pais antes dos filhos).
const TABLES = [
  'opportunities', 'events', 'runs', 'mail_links', 'job_alerts', 'dismissed_opportunities',
  'hub_tasks', 'hub_routines', 'hub_routine_days', 'hub_transactions', 'finance_bills',
  'finance_bill_payments', 'finance_budgets', 'hub_spaces', 'hub_space_items', 'hub_shortcuts',
  'hub_health_meals', 'hub_health_sleep', 'hub_health_weights', 'hub_preferences',
  'bank_items', 'bank_accounts', 'bank_transactions', 'bank_category_overrides'
];
// Contam como "tem dados do usuário"; o resto existe até numa instalação nova.
const USER_TABLES = TABLES.filter(name => !['events', 'runs', 'hub_preferences'].includes(name));
const LOCAL_PREFS = new Set(['automation_state', 'cloud_backup_state']);
const STATE_KEY = 'cloud_backup_state';

let handle;
const D = () => handle ||= (() => {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  return db;
})();
const exists = name => Boolean(D().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
const columns = name => D().prepare(`PRAGMA table_info(${name})`).all().map(column => column.name);

export function exportData() {
  const tables = {};
  for (const name of TABLES) {
    if (!exists(name)) continue;
    let rows = D().prepare(`SELECT * FROM ${name}`).all().map(row => ({ ...row }));
    if (name === 'hub_preferences') rows = rows.filter(row => !LOCAL_PREFS.has(row.key));
    tables[name] = rows;
  }
  return { format: 'kito-desktop', version: 1, tables };
}

export const isEmpty = () => USER_TABLES.every(name => !exists(name) || !D().prepare(`SELECT 1 FROM ${name} LIMIT 1`).get()) &&
  !/"onboarded":true/.test(D().prepare("SELECT value FROM hub_preferences WHERE key='profile'").get()?.value || '');

// Um registro restaurado nunca pode provocar envio neste computador.
function safeRow(table, row, now) {
  if (table !== 'opportunities') return row;
  const safe = { ...row, resume_path: '', notified_at: row.notified_at || now, desktop_notified_at: row.desktop_notified_at || now };
  if (safe.status === 'approved') Object.assign(safe, { status: 'pending_review', decided_at: null });
  return safe;
}

export function importData(data) {
  if (data?.format !== 'kito-desktop' || data.version !== 1 || !data.tables) throw Error('A cópia da conta está em um formato que esta versão não conhece.');
  const db = D(), now = new Date().toISOString();
  const present = TABLES.filter(name => exists(name) && Array.isArray(data.tables[name]));
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const name of [...present].reverse()) {
      if (name === 'hub_preferences') db.prepare("DELETE FROM hub_preferences WHERE key NOT IN ('automation_state','cloud_backup_state')").run();
      else db.exec(`DELETE FROM ${name}`);
    }
    for (const name of present) {
      const known = columns(name);
      for (const original of data.tables[name]) {
        if (name === 'hub_preferences' && LOCAL_PREFS.has(original.key)) continue;
        const row = safeRow(name, original, now);
        const keys = known.filter(key => key in row);
        if (!keys.length) continue;
        db.prepare(`INSERT INTO ${name}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`).run(...keys.map(key => row[key]));
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function localCopy() {
  const folder = join(dirname(dbPath), 'backups');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `antes-de-restaurar-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  if (!existsSync(file)) D().prepare('VACUUM INTO ?').run(file);
}

const readState = () => {
  try { return JSON.parse(D().prepare('SELECT value FROM hub_preferences WHERE key=?').get(STATE_KEY)?.value || '{}'); }
  catch { return {}; }
};
const writeState = state => D().prepare('INSERT INTO hub_preferences(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
  .run(STATE_KEY, JSON.stringify(state));

const counts = data => ({
  accounts: data.tables.bank_accounts?.length || 0,
  transactions: (data.tables.bank_transactions?.length || 0) + (data.tables.hub_transactions?.length || 0),
  jobs: data.tables.opportunities?.length || 0,
  tasks: data.tables.hub_tasks?.length || 0
});
const hashOf = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

const validPluggy = value => [value?.clientId, value?.clientSecret].every(text => typeof text === 'string' && text.length > 0 && text.length <= 500);

export function createCloudBackup({ auth, fetchImpl = fetch, device = hostname(), onRestore = () => {}, secrets = { read: () => null, write: () => {} } }) {
  let running = null;

  const snapshot = () => {
    const data = exportData();
    const pluggy = secrets.read();
    if (validPluggy(pluggy)) data.secrets = { pluggy: { clientId: pluggy.clientId, clientSecret: pluggy.clientSecret } };
    return data;
  };

  async function rest(query, { method = 'GET', body } = {}) {
    const token = await auth.accessToken();
    const response = await fetchImpl(`${CLOUD_URL}/rest/v1/kito_backups${query}`, {
      method,
      headers: {
        apikey: CLOUD_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
        ...(method === 'GET' ? {} : { Prefer: 'return=representation' })
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000)
    });
    const data = await response.json().catch(() => null);
    if (response.ok && Array.isArray(data)) return data;
    if (response.status === 409) return [];
    if (data?.code === 'PGRST205' || data?.code === '42P01') throw Error('A conta ainda não está preparada para guardar dados.');
    throw Error(data?.message || `O servidor da conta respondeu ${response.status}.`);
  }
  const mine = userId => `user_id=eq.${encodeURIComponent(userId)}&kind=eq.desktop`;
  const remoteHead = async userId => (await rest(`?${mine(userId)}&select=rev,device,updated_at`))[0] || null;

  function saved(userId, rev, data, extra = {}) {
    const state = { userId, rev, hash: hashOf(data), at: new Date().toISOString(), counts: counts(data), ...extra };
    writeState(state);
    return state;
  }
  function conflicted(userId, remote) {
    const state = { ...readState(), error: '', conflict: { userId, device: remote?.device || '', at: remote?.updated_at || '' } };
    writeState(state);
    return state;
  }

  // Envia com a revisão esperada; devolve false se outro aparelho gravou antes.
  async function upload(userId, expected, data) {
    const row = { rev: (expected || 0) + 1, device, data, updated_at: new Date().toISOString() };
    const rows = expected
      ? await rest(`?${mine(userId)}&rev=eq.${expected}&select=rev`, { method: 'PATCH', body: row })
      : await rest('?select=rev', { method: 'POST', body: { ...row, user_id: userId, kind: 'desktop' } });
    if (!rows.length) return false;
    saved(userId, row.rev, data);
    return true;
  }

  async function download(userId, replaceKey) {
    const row = (await rest(`?${mine(userId)}&select=rev,data`))[0];
    if (!row) throw Error('Não há cópia salva nesta conta.');
    localCopy();
    importData(row.data);
    const pluggy = row.data.secrets?.pluggy;
    // Sozinho, só preenche o que falta; a chave deste PC só é trocada a pedido.
    if (validPluggy(pluggy) && (replaceKey || !validPluggy(secrets.read()))) secrets.write({ clientId: pluggy.clientId, clientSecret: pluggy.clientSecret });
    saved(userId, row.rev, snapshot(), { restoredAt: new Date().toISOString() });
    onRestore();
  }

  async function run(choice) {
    const user = auth.status().user;
    if (!user) return { signedIn: false };
    try {
      const state = readState();
      const data = snapshot();
      if (choice === 'cloud') await download(user.id, true);
      else if (choice === 'local') {
        const remote = await remoteHead(user.id);
        if (!await upload(user.id, remote?.rev, data)) conflicted(user.id, await remoteHead(user.id));
      } else if (state.conflict?.userId === user.id) {
        // Espera a escolha do usuário.
      } else if (state.userId === user.id && state.rev) {
        if (state.hash === hashOf(data)) { if (state.error) writeState({ ...state, error: '' }); }
        else if (!await upload(user.id, state.rev, data)) conflicted(user.id, await remoteHead(user.id));
      } else {
        const remote = await remoteHead(user.id);
        if (remote && isEmpty()) { await download(user.id); return { ...status(), restored: true }; }
        // Cópia já existente, ou dados deste PC vindos de outra conta: o usuário decide.
        if (remote || (state.userId && state.userId !== user.id)) conflicted(user.id, remote);
        else if (!isEmpty() && !await upload(user.id, 0, data)) conflicted(user.id, await remoteHead(user.id));
      }
    } catch (error) {
      writeState({ ...readState(), error: error.message });
    }
    return { ...status(), restored: choice === 'cloud' && !readState().error };
  }

  function status() {
    const user = auth.status().user;
    if (!user) return { signedIn: false };
    const state = readState();
    const own = state.userId === user.id;
    return {
      signedIn: true,
      at: own ? state.at || '' : '',
      counts: own ? state.counts || null : null,
      error: state.error || '',
      conflict: state.conflict?.userId === user.id ? { device: state.conflict.device, at: state.conflict.at } : null
    };
  }

  // Uma cópia por vez; um pedido com escolha espera a que está em andamento.
  async function sync(choice) {
    while (running) { const current = running; await current.catch(() => {}); if (!choice) return status(); }
    running = run(choice).finally(() => { running = null; });
    return running;
  }

  return { sync, status };
}
